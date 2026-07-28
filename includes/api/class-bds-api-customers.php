<?php
defined('ABSPATH') || exit;

class BDS_API_Customers extends BDS_API_Base {

    public function register_routes(): void {
        $ns = $this->namespace;
        register_rest_route($ns, '/customers', [
            ['methods' => 'GET',  'callback' => [$this, 'get_items'],   'permission_callback' => [$this, 'permission_callback']],
            ['methods' => 'POST', 'callback' => [$this, 'create_item'], 'permission_callback' => [$this, 'permission_callback']],
        ]);
        register_rest_route($ns, '/customers/(?P<id>\d+)', [
            ['methods' => 'GET',    'callback' => [$this, 'get_item'],    'permission_callback' => [$this, 'permission_callback']],
            ['methods' => 'PUT',    'callback' => [$this, 'update_item'], 'permission_callback' => [$this, 'permission_callback']],
            ['methods' => 'DELETE', 'callback' => [$this, 'delete_item'], 'permission_callback' => [$this, 'permission_callback']],
        ]);
        register_rest_route($ns, '/customers/filter-options', [
            ['methods' => 'GET', 'callback' => [$this, 'get_filter_options'], 'permission_callback' => [$this, 'permission_callback']],
        ]);
    }

    // "Phân khu quan tâm" là ô nhập tự do trên form (không phải select cố định) nhưng lặp lại giữa
    // nhiều khách cùng quan tâm 1 khu — sidebar Bộ lọc nâng cao cần danh sách giá trị đã từng nhập để
    // hiện dạng checkbox, giống hệt cách làm cho Tòa/Phân khu/Đường bên Kho sản phẩm. Chỉ lấy trong
    // phạm vi khách nhân viên được xem (giống get_items) để không lộ dữ liệu của người khác.
    public function get_filter_options(): WP_REST_Response {
        global $wpdb;
        $table = $wpdb->prefix . 'bds_customers';
        $uid   = get_current_user_id();

        $where = '1=1';
        if (!BDS_Roles::is_admin($uid) && !BDS_Roles::is_manager($uid)) {
            $where .= $wpdb->prepare(' AND (assigned_to = %d OR created_by = %d)', $uid, $uid);
        }

        $zones = $wpdb->get_col("SELECT DISTINCT zone_preference FROM {$table} WHERE {$where} AND zone_preference != '' ORDER BY zone_preference ASC LIMIT 200");

        return new WP_REST_Response(['zone_preference' => $zones]);
    }

    protected function can_view_customer($customer): bool {
        $uid = get_current_user_id();
        if (BDS_Roles::is_admin($uid)) return true;
        if (BDS_Roles::is_manager($uid)) return true;
        return (int) $customer->assigned_to === $uid || (int) $customer->created_by === $uid;
    }

    public function get_items(WP_REST_Request $request): WP_REST_Response {
        global $wpdb;
        $uid     = get_current_user_id();
        $where   = [];
        $vals    = [];
        $table   = $wpdb->prefix . 'bds_customers';

        if (!BDS_Roles::is_admin($uid) && !BDS_Roles::is_manager($uid)) {
            $where[] = '(assigned_to = %d OR created_by = %d)';
            $vals[]  = $uid;
            $vals[]  = $uid;
        }

        $search = sanitize_text_field($request->get_param('search') ?? '');
        if ($search) {
            $where[] = '(full_name LIKE %s OR phone LIKE %s OR email LIKE %s)';
            $vals    = array_merge($vals, ["%$search%", "%$search%", "%$search%"]);
        }

        // connection_status chỉ nhận 1 giá trị (điều khiển bởi tab đầu trang), các field còn lại nhận
        // nhiều giá trị cách nhau bởi dấu phẩy (sidebar Bộ lọc nâng cao, check nhiều ô cùng lúc).
        $connection_status = sanitize_text_field($request->get_param('connection_status') ?? '');
        if ($connection_status !== '') {
            $where[] = 'connection_status = %s';
            $vals[]  = $connection_status;
        }
        foreach (['classification', 'demand_type', 'customer_type', 'finance_type', 'deal_status', 'property_type_interest', 'direction_interest', 'zone_preference'] as $f) {
            $this->add_in_where($where, $vals, $f, $request->get_param($f));
        }
        $this->add_in_where($where, $vals, 'updated_by', $request->get_param('updated_by'), '%d', true);

        if ($request->get_param('tab') === 'referrer') {
            $where[] = 'referrer_id IS NOT NULL AND referrer_id > 0';
        }

        BDS_Activity_Logger::log_view('customer');

        // Khách vừa được nhân viên cập nhật đẩy lên đầu danh sách, khách cũ không đụng tới vẫn còn
        // nguyên bên dưới (không xóa/ẩn) — sort theo updated_at thay vì created_at.
        $resp = $this->paginate($request, 'bds_customers', $where, $vals, 'ORDER BY updated_at DESC');
        $data = $resp->get_data();

        // Enrich with assigned user name, người cập nhật gần nhất, và referrer name
        $data = array_map(function ($item) {
            if (!empty($item['assigned_to'])) {
                $u = get_userdata($item['assigned_to']);
                $item['assigned_to_name'] = $u ? $u->display_name : '';
            }
            if (!empty($item['updated_by'])) {
                $u = get_userdata($item['updated_by']);
                $item['updated_by_name'] = $u ? $u->display_name : '';
            }
            if (!empty($item['referrer_id'])) {
                global $wpdb;
                $ref = $wpdb->get_row($wpdb->prepare("SELECT full_name FROM {$wpdb->prefix}bds_customers WHERE id = %d", $item['referrer_id']));
                $item['referrer_name'] = $ref ? $ref->full_name : '';
            }
            return $item;
        }, $data);

        $resp->set_data($data);
        return $resp;
    }

    public function get_item(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $item = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}bds_customers WHERE id = %d", (int) $request['id']));
        if (!$item) return $this->not_found();
        if (!$this->can_view_customer($item)) return $this->forbidden();
        BDS_Activity_Logger::log_view('customer', (int) $request['id']);
        $data = $this->format_item($item);
        if (!empty($data['updated_by'])) {
            $u = get_userdata($data['updated_by']);
            $data['updated_by_name'] = $u ? $u->display_name : '';
        }
        return new WP_REST_Response($data);
    }

    public function create_item(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;

        $full_name = sanitize_text_field($request->get_param('full_name') ?? '');
        if (!$full_name) return $this->bad_request('Tên khách hàng không được để trống');

        $uid = get_current_user_id();
        $code = sanitize_text_field($request->get_param('code') ?? '');
        $data = [
            // code là UNIQUE KEY — để trống phải lưu NULL (không phải ''), xem cùng lý do ở Properties.
            'code'                => $code !== '' ? $code : null,
            'full_name'           => $full_name,
            'phone'               => sanitize_text_field($request->get_param('phone') ?? ''),
            'email'               => sanitize_email($request->get_param('email') ?? ''),
            'source_detail'       => sanitize_text_field($request->get_param('source_detail') ?? ''),
            'source_overview'     => sanitize_text_field($request->get_param('source_overview') ?? ''),
            'source_url'          => esc_url_raw($request->get_param('source_url') ?? ''),
            'vinclub_rank'        => sanitize_text_field($request->get_param('vinclub_rank') ?? ''),
            'connection_status'   => sanitize_text_field($request->get_param('connection_status') ?? 'not_connected'),
            'verification_status' => sanitize_text_field($request->get_param('verification_status') ?? 'unverified'),
            'classification'      => sanitize_text_field($request->get_param('classification') ?? ''),
            'consent_status'      => (int) ($request->get_param('consent_status') ?? 0),
            'referrer_id'         => (int) ($request->get_param('referrer_id') ?? 0) ?: null,
            'demand_type'            => sanitize_text_field($request->get_param('demand_type') ?? 'buy'),
            'customer_type'          => sanitize_text_field($request->get_param('customer_type') ?? ''),
            'finance_type'           => sanitize_text_field($request->get_param('finance_type') ?? ''),
            'zone_preference'        => sanitize_text_field($request->get_param('zone_preference') ?? ''),
            'deal_status'            => sanitize_text_field($request->get_param('deal_status') ?? 'in_progress'),
            'property_type_interest' => sanitize_text_field($request->get_param('property_type_interest') ?? ''),
            'area_interest'          => sanitize_text_field($request->get_param('area_interest') ?? ''),
            'direction_interest'     => sanitize_text_field($request->get_param('direction_interest') ?? ''),
            'notes'               => sanitize_textarea_field($request->get_param('notes') ?? ''),
            'assigned_to'         => $request->get_param('assigned_to') ? (int) $request->get_param('assigned_to') : $uid,
            'created_by'          => $uid,
            'updated_by'          => $uid,
            'created_at'          => current_time('mysql'),
            'updated_at'          => current_time('mysql'),
        ];

        $wpdb->insert($wpdb->prefix . 'bds_customers', $data);
        if (!$wpdb->insert_id) return new WP_Error('db_error', 'Lỗi lưu dữ liệu', ['status' => 500]);

        $id = $wpdb->insert_id;
        BDS_Activity_Logger::log_create('customer', $id, $full_name);

        $item = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}bds_customers WHERE id = %d", $id));
        return new WP_REST_Response($this->format_item($item), 201);
    }

    public function update_item(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $id = (int) $request['id'];

        $existing = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}bds_customers WHERE id = %d", $id));
        if (!$existing) return $this->not_found();
        if (!$this->can_view_customer($existing)) return $this->forbidden();

        $data = [];
        $str_fields = ['full_name', 'phone', 'source_detail', 'source_overview', 'vinclub_rank', 'connection_status', 'verification_status', 'classification', 'auto_classification', 'cdp_segment', 'notes',
            'demand_type', 'customer_type', 'finance_type', 'zone_preference', 'deal_status', 'property_type_interest', 'area_interest', 'direction_interest'];
        foreach ($str_fields as $f) {
            if ($request->has_param($f)) $data[$f] = sanitize_text_field($request->get_param($f) ?? '');
        }
        if ($request->has_param('code')) {
            // code là UNIQUE KEY — để trống phải lưu NULL, không lưu '' (xem create_item)
            $code = sanitize_text_field($request->get_param('code') ?? '');
            $data['code'] = $code !== '' ? $code : null;
        }
        if ($request->has_param('email')) $data['email'] = sanitize_email($request->get_param('email'));
        if ($request->has_param('source_url')) $data['source_url'] = esc_url_raw($request->get_param('source_url'));
        if ($request->has_param('consent_status')) $data['consent_status'] = (int) $request->get_param('consent_status');
        if ($request->has_param('assigned_to')) $data['assigned_to'] = (int) $request->get_param('assigned_to');
        if ($request->has_param('referrer_id')) $data['referrer_id'] = (int) $request->get_param('referrer_id') ?: null;
        $changes = $this->diff_changes($existing, $data);

        $data['updated_by'] = get_current_user_id();
        $data['updated_at'] = current_time('mysql');

        $wpdb->update($wpdb->prefix . 'bds_customers', $data, ['id' => $id]);
        BDS_Activity_Logger::log_update('customer', $id, $existing->full_name, $changes);

        $item = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}bds_customers WHERE id = %d", $id));
        return new WP_REST_Response($this->format_item($item));
    }

    public function delete_item(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $id = (int) $request['id'];

        $existing = $wpdb->get_row($wpdb->prepare("SELECT id, full_name, assigned_to, created_by FROM {$wpdb->prefix}bds_customers WHERE id = %d", $id));
        if (!$existing) return $this->not_found();
        if (!$this->can_view_customer($existing)) return $this->forbidden();
        if (!BDS_Roles::is_admin()) return $this->forbidden();

        $wpdb->delete($wpdb->prefix . 'bds_customers', ['id' => $id], ['%d']);
        BDS_Activity_Logger::log_delete('customer', $id, $existing->full_name);

        return new WP_REST_Response(['deleted' => true, 'id' => $id]);
    }
}
