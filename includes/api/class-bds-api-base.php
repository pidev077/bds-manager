<?php
defined('ABSPATH') || exit;

abstract class BDS_API_Base {

    protected $namespace = BDS_API_NAMESPACE;
    protected $rest_base = '';

    protected function auth_check(): bool {
        return is_user_logged_in();
    }

    public function permission_callback(): bool {
        return $this->auth_check();
    }

    public function admin_permission(): bool {
        return BDS_Roles::is_admin();
    }

    public function manager_permission(): bool {
        return BDS_Roles::is_manager();
    }

    protected function paginate(WP_REST_Request $request, string $table, array $where_parts, array $values, string $extra_sql = '', string $select = '*'): WP_REST_Response {
        global $wpdb;

        $page     = max(1, (int) $request->get_param('page') ?: 1);
        $per_page = min(100, max(1, (int) $request->get_param('per_page') ?: 20));
        $offset   = ($page - 1) * $per_page;

        $where_sql = empty($where_parts) ? '' : 'WHERE ' . implode(' AND ', $where_parts);

        $count_sql = "SELECT COUNT(*) FROM {$wpdb->prefix}{$table} {$where_sql}";
        $total     = (int) (!empty($values) ? $wpdb->get_var($wpdb->prepare($count_sql, ...$values)) : $wpdb->get_var($count_sql));

        $data_sql  = "SELECT {$select} FROM {$wpdb->prefix}{$table} {$where_sql} {$extra_sql} LIMIT %d OFFSET %d";
        $query_values = array_merge($values, [$per_page, $offset]);
        $items     = !empty($query_values) ? $wpdb->get_results($wpdb->prepare($data_sql, ...$query_values)) : $wpdb->get_results($data_sql);

        $response = new WP_REST_Response($this->format_items($items));
        $response->header('X-WP-Total', $total);
        $response->header('X-WP-TotalPages', (int) ceil($total / $per_page));
        $response->header('X-WP-Page', $page);
        $response->header('X-WP-PerPage', $per_page);

        return $response;
    }

    protected function format_items(array $items): array {
        return array_map([$this, 'format_item'], $items);
    }

    protected function format_item($item): array {
        $data = (array) $item;
        foreach (['images', 'metadata', 'documents', 'documents_images'] as $key) {
            if (isset($data[$key]) && is_string($data[$key])) {
                $decoded = json_decode($data[$key], true);
                $data[$key] = is_array($decoded) ? $decoded : null;
            }
        }
        foreach (['id', 'customer_id', 'property_id', 'need_id', 'created_by', 'updated_by', 'assigned_to'] as $int_key) {
            if (isset($data[$int_key])) $data[$int_key] = (int) $data[$int_key];
        }
        return $data;
    }

    protected function enrich_with_user(array &$item, array $user_fields): void {
        foreach ($user_fields as $field => $label_field) {
            if (!empty($item[$field])) {
                $u = get_userdata((int) $item[$field]);
                $item[$label_field] = $u ? $u->display_name : '';
            }
        }
    }

    // Tách giá trị query param dạng "a,b,c" (sidebar Bộ lọc nâng cao gửi lên khi check nhiều ô) thành
    // mảng đã làm sạch. 1 giá trị đơn (từ bộ lọc nhanh) vẫn hoạt động bình thường. Dùng chung cho mọi
    // module có sidebar lọc nâng cao (xem add_in_where ngay dưới).
    protected function split_list($raw, bool $as_int = false): array {
        if ($raw === null || $raw === '') return [];
        $parts = explode(',', (string) $raw);
        $parts = $as_int ? array_map('intval', $parts) : array_map('sanitize_text_field', $parts);
        return array_values(array_filter($parts, fn($v) => $v !== '' && $v !== 0));
    }

    protected function add_in_where(array &$where, array &$vals, string $column, $raw, string $placeholder = '%s', bool $as_int = false): void {
        $list = $this->split_list($raw, $as_int);
        if (empty($list)) return;
        $placeholders = implode(',', array_fill(0, count($list), $placeholder));
        $where[] = "{$column} IN ({$placeholders})";
        $vals = array_merge($vals, $list);
    }

    // So sánh dữ liệu cũ ($existing, 1 dòng từ DB) với $data (các field vừa submit, đã sanitize) để
    // biết chính xác nhân viên vừa đổi field nào — dùng ghi kèm vào Nhật ký hoạt động (xem
    // BDS_Activity_Logger::log_update) để admin xem lại được giá trị cũ/mới, không cần bảng lịch sử
    // riêng. $wpdb trả mọi cột về string nên số phải so sánh dạng số, tránh báo sai lệch do khác kiểu
    // (VD 0 vs "0.00").
    protected function diff_changes($existing, array $data): array {
        $ignore = ['updated_by', 'updated_at', 'created_by', 'created_at', 'status_updated_at'];
        $changes = [];
        foreach ($data as $key => $new_value) {
            if (in_array($key, $ignore, true)) continue;
            $old_value = $existing->$key ?? null;
            $equal = (is_numeric($old_value) && is_numeric($new_value))
                ? (float) $old_value === (float) $new_value
                : (string) $old_value === (string) $new_value;
            if ($equal) continue;
            $changes[$key] = ['old' => $old_value, 'new' => $new_value];
        }
        return $changes;
    }

    protected function can_access_record($row): bool {
        $uid = get_current_user_id();
        if (BDS_Roles::is_admin($uid) || BDS_Roles::is_manager($uid)) return true;
        return (int) ($row->assigned_to ?? 0) === $uid || (int) ($row->created_by ?? 0) === $uid;
    }

    // SỬA/CẬP NHẬT bản ghi: chỉ admin, hoặc chính người phụ trách/người tạo. Quản lý KHÔNG sửa được bản ghi
    // của sale khác (chỉ xem — xem can_access_record) — quản lý sửa/cập nhật y như nhân viên.
    protected function can_edit_record($row): bool {
        $uid = get_current_user_id();
        if (BDS_Roles::is_admin($uid)) return true;
        return (int) ($row->assigned_to ?? 0) === $uid || (int) ($row->created_by ?? 0) === $uid;
    }

    // ── Khách hàng: KHÁCH CHUNG (scope = company, của công ty) / KHÁCH RIÊNG (scope = personal, của 1 sale) ──
    // Khách chung: mọi nhân viên XEM + THÊM NHẬT KÝ CHĂM SÓC được, nhưng SỬA thông tin khách chỉ admin.
    // Khách riêng: như cũ — người phụ trách/người tạo + admin sửa, quản lý xem.
    protected function get_customer_row(int $customer_id) {
        global $wpdb;
        return $wpdb->get_row($wpdb->prepare(
            "SELECT id, full_name, scope, assigned_to, created_by FROM {$wpdb->prefix}bds_customers WHERE id = %d",
            $customer_id
        ));
    }

    protected function is_company_customer($customer): bool {
        return ($customer->scope ?? 'personal') === 'company';
    }

    // Sửa thông tin khách.
    protected function can_edit_customer_row($customer): bool {
        if ($this->is_company_customer($customer)) return BDS_Roles::is_admin();
        return $this->can_edit_record($customer);
    }

    protected function can_edit_customer(int $customer_id): bool {
        $customer = $this->get_customer_row($customer_id);
        return $customer ? $this->can_edit_customer_row($customer) : false;
    }

    // Xem khách + nhật ký.
    protected function can_access_customer(int $customer_id): bool {
        $customer = $this->get_customer_row($customer_id);
        if (!$customer) return false;
        return $this->is_company_customer($customer) || $this->can_access_record($customer);
    }

    // Thêm nhật ký chăm sóc: khách chung ai cũng được, khách riêng chỉ người phụ trách/admin.
    protected function can_care_customer(int $customer_id): bool {
        $customer = $this->get_customer_row($customer_id);
        if (!$customer) return false;
        return $this->is_company_customer($customer) || $this->can_edit_record($customer);
    }

    protected function notify_admins(string $type, string $title, string $message, string $object_type = '', int $object_id = 0): void {
        $admins = get_users(['role__in' => ['administrator', BDS_Roles::ROLE_ADMIN], 'fields' => 'ID']);
        foreach ($admins as $uid) {
            if ((int) $uid !== get_current_user_id()) $this->send_notification((int) $uid, $type, $title, $message, $object_type, $object_id);
        }
    }

    protected function not_found(): WP_Error {
        return new WP_Error('not_found', 'Không tìm thấy dữ liệu', ['status' => 404]);
    }

    protected function forbidden(): WP_Error {
        return new WP_Error('forbidden', 'Không có quyền truy cập', ['status' => 403]);
    }

    protected function bad_request(string $msg): WP_Error {
        return new WP_Error('bad_request', $msg, ['status' => 400]);
    }

    protected function conflict(string $msg, array $extra = []): WP_Error {
        return new WP_Error('conflict', $msg, array_merge(['status' => 409], $extra));
    }

    protected function search_where(string $search, array $columns): array {
        if (empty($search)) return [[], []];
        $parts = [];
        $values = [];
        foreach ($columns as $col) {
            $parts[] = "{$col} LIKE %s";
            $values[] = '%' . $search . '%';
        }
        return ['(' . implode(' OR ', $parts) . ')', $values];
    }

    protected function send_notification(int $user_id, string $type, string $title, string $message, string $object_type = '', int $object_id = 0): void {
        global $wpdb;
        $wpdb->insert(
            $wpdb->prefix . 'bds_notifications',
            [
                'user_id'     => $user_id,
                'type'        => $type,
                'title'       => $title,
                'message'     => $message,
                'object_type' => $object_type,
                'object_id'   => $object_id,
                'created_at'  => current_time('mysql'),
            ],
            ['%d', '%s', '%s', '%s', '%s', '%d', '%s']
        );
    }

    protected function notify_all_users(string $type, string $title, string $message, string $object_type = '', int $object_id = 0): void {
        $users = get_users(['fields' => 'ID', 'number' => 500]);
        foreach ($users as $uid) {
            if ((int) $uid !== get_current_user_id()) {
                $this->send_notification((int) $uid, $type, $title, $message, $object_type, $object_id);
            }
        }
    }
}
