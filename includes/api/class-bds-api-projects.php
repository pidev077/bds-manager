<?php
defined('ABSPATH') || exit;

class BDS_API_Projects extends BDS_API_Base {

    public function register_routes(): void {
        $ns = $this->namespace;
        register_rest_route($ns, '/projects', [
            ['methods' => 'GET',  'callback' => [$this, 'get_items'],   'permission_callback' => [$this, 'permission_callback']],
            ['methods' => 'POST', 'callback' => [$this, 'create_item'], 'permission_callback' => [$this, 'write_permission']],
        ]);
        register_rest_route($ns, '/projects/(?P<id>\d+)', [
            ['methods' => 'PUT',    'callback' => [$this, 'update_item'], 'permission_callback' => [$this, 'write_permission']],
            ['methods' => 'DELETE', 'callback' => [$this, 'delete_item'], 'permission_callback' => [$this, 'write_permission']],
        ]);
        register_rest_route($ns, '/projects/(?P<id>\d+)/images', [
            ['methods' => 'POST',   'callback' => [$this, 'upload_image'], 'permission_callback' => [$this, 'write_permission']],
            ['methods' => 'DELETE', 'callback' => [$this, 'delete_image'], 'permission_callback' => [$this, 'write_permission']],
        ]);
        // Chỉ đọc, không cần đăng nhập — dùng cho trang "Danh sách dự án" công khai bên theme bds-landing.
        register_rest_route($ns, '/projects/public', [
            ['methods' => 'GET', 'callback' => [$this, 'get_public_items'], 'permission_callback' => '__return_true'],
        ]);
    }

    public function write_permission(): bool {
        return $this->auth_check() && BDS_Roles::is_admin(); // thêm/sửa/xoá dữ liệu cấu hình: chỉ admin (quản lý chỉ xem)
    }

    private function format_project($item): array {
        $data = $this->format_item($item);
        $data['is_published'] = !empty($data['is_published']) ? true : false;
        return $data;
    }

    public function get_items(): WP_REST_Response {
        global $wpdb;
        $rows = $wpdb->get_results(
            "SELECT p.*,
                    (SELECT COUNT(*) FROM {$wpdb->prefix}bds_properties pr WHERE pr.project_name = p.name) AS property_count
             FROM {$wpdb->prefix}bds_projects p
             ORDER BY p.name ASC"
        );
        $data = array_map(function ($item) {
            $data = $this->format_project($item);
            $data['property_count'] = (int) $item->property_count;
            return $data;
        }, $rows);
        return new WP_REST_Response($data);
    }

    // Dữ liệu công khai cho theme: chỉ dự án đã bật "Hiển thị công khai", chỉ trả các trường cần cho
    // trang danh sách (không lộ created_at/id nội bộ không cần thiết, dù id vẫn giữ để tiện làm key).
    public function get_public_items(): WP_REST_Response {
        return new WP_REST_Response(self::get_public_projects());
    }

    public static function get_public_projects(): array {
        global $wpdb;
        $rows = $wpdb->get_results(
            "SELECT p.id, p.name, p.web_description, p.images, p.video_url,
                    (SELECT COUNT(*) FROM {$wpdb->prefix}bds_properties pr WHERE pr.project_name = p.name) AS property_count
             FROM {$wpdb->prefix}bds_projects p
             WHERE p.is_published = 1
             ORDER BY p.name ASC"
        );
        return array_map(function ($item) {
            $images = json_decode($item->images ?: '[]', true);
            return [
                'id'              => (int) $item->id,
                'name'            => $item->name,
                'web_description' => $item->web_description,
                'images'          => is_array($images) ? $images : [],
                'video_url'       => $item->video_url,
                'property_count'  => (int) $item->property_count,
            ];
        }, $rows);
    }

    private function sanitize_payload(WP_REST_Request $request): array {
        return [
            'web_description' => sanitize_textarea_field($request->get_param('web_description') ?? ''),
            'video_url'       => esc_url_raw($request->get_param('video_url') ?? ''),
            'is_published'    => $request->get_param('is_published') ? 1 : 0,
        ];
    }

    public function create_item(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $name = sanitize_text_field($request->get_param('name') ?? '');
        if ($name === '') return $this->bad_request('Tên dự án không được để trống');

        if ($wpdb->get_var($wpdb->prepare("SELECT id FROM {$wpdb->prefix}bds_projects WHERE name = %s", $name))) {
            return $this->bad_request('Dự án này đã tồn tại');
        }

        $payload = array_merge(['name' => $name, 'created_at' => current_time('mysql')], $this->sanitize_payload($request));
        $wpdb->insert($wpdb->prefix . 'bds_projects', $payload);
        if (!$wpdb->insert_id) return new WP_Error('db_error', 'Lỗi lưu dữ liệu', ['status' => 500]);

        $id = $wpdb->insert_id;
        BDS_Activity_Logger::log_create('project', $id, $name);

        $item = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}bds_projects WHERE id = %d", $id));
        $data = $this->format_project($item);
        $data['property_count'] = 0;
        return new WP_REST_Response($data, 201);
    }

    public function update_item(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $id = (int) $request['id'];
        $existing = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}bds_projects WHERE id = %d", $id));
        if (!$existing) return $this->not_found();

        $name = sanitize_text_field($request->get_param('name') ?? '');
        if ($name === '') return $this->bad_request('Tên dự án không được để trống');

        if ($name !== $existing->name && $wpdb->get_var($wpdb->prepare("SELECT id FROM {$wpdb->prefix}bds_projects WHERE name = %s", $name))) {
            return $this->bad_request('Dự án này đã tồn tại');
        }

        $payload = array_merge(['name' => $name], $this->sanitize_payload($request));
        $wpdb->update($wpdb->prefix . 'bds_projects', $payload, ['id' => $id]);

        // Giữ đồng bộ tên dự án trên các căn đang gắn với dự án cũ
        if ($name !== $existing->name) {
            $wpdb->update($wpdb->prefix . 'bds_properties', ['project_name' => $name], ['project_name' => $existing->name]);
        }

        BDS_Activity_Logger::log_update('project', $id, $name);

        $item = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}bds_projects WHERE id = %d", $id));
        return new WP_REST_Response($this->format_project($item));
    }

    public function upload_image(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $id = (int) $request['id'];
        $project = $wpdb->get_row($wpdb->prepare("SELECT id, images FROM {$wpdb->prefix}bds_projects WHERE id = %d", $id));
        if (!$project) return $this->not_found();

        $files = $request->get_file_params();
        if (empty($files['file'])) return $this->bad_request('Thiếu file ảnh');

        require_once ABSPATH . 'wp-admin/includes/file.php';
        $upload = wp_handle_upload($files['file'], [
            'test_form' => false,
            'mimes'     => ['jpg|jpeg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'gif' => 'image/gif'],
        ]);
        if (isset($upload['error'])) return new WP_Error('upload_error', $upload['error'], ['status' => 500]);

        $images   = json_decode($project->images ?: '[]', true);
        $images   = is_array($images) ? $images : [];
        $images[] = $upload['url'];

        $wpdb->update($wpdb->prefix . 'bds_projects', ['images' => wp_json_encode($images)], ['id' => $id]);

        $item = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}bds_projects WHERE id = %d", $id));
        return new WP_REST_Response($this->format_project($item), 201);
    }

    public function delete_image(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $id = (int) $request['id'];
        $project = $wpdb->get_row($wpdb->prepare("SELECT id, images FROM {$wpdb->prefix}bds_projects WHERE id = %d", $id));
        if (!$project) return $this->not_found();

        $url = esc_url_raw($request->get_param('url') ?? '');
        if (!$url) return $this->bad_request('Thiếu url ảnh cần xoá');

        $images = json_decode($project->images ?: '[]', true);
        $images = is_array($images) ? array_values(array_filter($images, fn($u) => $u !== $url)) : [];

        $wpdb->update($wpdb->prefix . 'bds_projects', ['images' => wp_json_encode($images)], ['id' => $id]);

        $item = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}bds_projects WHERE id = %d", $id));
        return new WP_REST_Response($this->format_project($item));
    }

    public function delete_item(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $id = (int) $request['id'];
        $existing = $wpdb->get_row($wpdb->prepare("SELECT id, name FROM {$wpdb->prefix}bds_projects WHERE id = %d", $id));
        if (!$existing) return $this->not_found();

        $wpdb->delete($wpdb->prefix . 'bds_projects', ['id' => $id], ['%d']);
        BDS_Activity_Logger::log_delete('project', $id, $existing->name);

        return new WP_REST_Response(['deleted' => true, 'id' => $id]);
    }
}
