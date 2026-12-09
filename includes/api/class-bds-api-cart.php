<?php
defined('ABSPATH') || exit;

// Giỏ hàng là giỏ CÁ NHÂN của từng sale (tài khoản đang đăng nhập), không gắn với khách hàng:
// sale bấm "Thêm vào giỏ" ở Kho sản phẩm là căn vào thẳng giỏ của mình. Chủ giỏ = cột added_by.
// (Trước đây giỏ gắn theo customer_id — các dòng cũ vẫn giữ nguyên, giờ được tính là giỏ của người đã thêm,
// cùng 1 căn chỉ hiện 1 lần.)
class BDS_API_Cart extends BDS_API_Base {

    public function register_routes(): void {
        $ns = $this->namespace;
        register_rest_route($ns, '/cart', [
            ['methods' => 'GET',  'callback' => [$this, 'get_items'],   'permission_callback' => [$this, 'permission_callback']],
            ['methods' => 'POST', 'callback' => [$this, 'create_item'], 'permission_callback' => [$this, 'permission_callback']],
        ]);
        register_rest_route($ns, '/cart/property-ids', [
            ['methods' => 'GET', 'callback' => [$this, 'get_property_ids'], 'permission_callback' => [$this, 'permission_callback']],
        ]);
        // Bỏ 1 căn khỏi giỏ của chính mình theo id căn (trang giỏ hàng hiển thị theo căn, không theo dòng giỏ).
        register_rest_route($ns, '/cart/property/(?P<property_id>\d+)', [
            ['methods' => 'DELETE', 'callback' => [$this, 'delete_by_property'], 'permission_callback' => [$this, 'permission_callback']],
        ]);
        register_rest_route($ns, '/cart/(?P<id>\d+)', [
            ['methods' => 'DELETE', 'callback' => [$this, 'delete_item'], 'permission_callback' => [$this, 'permission_callback']],
        ]);
    }

    public function get_items(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $uid = get_current_user_id();
        $t = $wpdb->prefix . 'bds_cart_items';

        // Mỗi căn chỉ 1 dòng trong giỏ của 1 người (dòng cũ thời giỏ-theo-khách có thể trùng căn).
        $where = "ci.id IN (SELECT MIN(id) FROM {$t} WHERE added_by = %d GROUP BY property_id)";
        $vals  = [$uid];

        // Giỏ hàng bán và giỏ hàng cho thuê là 2 trang riêng (2 phân khúc sale khác nhau phụ trách),
        // cùng đọc từ bds_cart_items nhưng lọc theo listing_type của căn để tách dữ liệu hiển thị.
        $listing_type = sanitize_text_field($request->get_param('listing_type') ?? '');
        if ($listing_type === 'sale') {
            $where .= " AND p.listing_type IN ('sale','both')";
        } elseif ($listing_type === 'rent') {
            $where .= " AND p.listing_type IN ('rent','both')";
        }

        // Nhân viên bị giới hạn phân khúc thì dù có cố gọi API với listing_type khác cũng không thấy
        // được — AND thêm điều kiện phân khúc của chính nhân viên đó vào, độc lập với param FE gửi lên.
        $segment_where = BDS_Roles::segment_where_clause('p.listing_type');
        if ($segment_where !== '') {
            $where .= " AND {$segment_where}";
        }

        $rows = $wpdb->get_results($wpdb->prepare(
            "SELECT ci.id, ci.property_id, ci.added_by, ci.created_at,
                    p.code AS property_code, p.unit_number AS property_unit_number, p.title AS property_title,
                    p.price AS property_price, p.price_rent AS property_price_rent, p.listing_type AS property_listing_type,
                    p.project_name AS property_project, p.status AS property_status,
                    p.area_gross AS property_area_gross, p.bedrooms AS property_bedrooms, p.property_type AS property_type
             FROM {$t} ci
             INNER JOIN {$wpdb->prefix}bds_properties p ON p.id = ci.property_id
             WHERE {$where}
             ORDER BY ci.created_at DESC",
            ...$vals
        ));

        $data = array_map(function ($item) {
            $item = (array) $item;
            if (empty($item['property_code'])) $item['property_code'] = $item['property_unit_number'] ?? '';
            unset($item['property_unit_number']);
            foreach (['id', 'property_id', 'added_by'] as $k) {
                if (isset($item[$k])) $item[$k] = (int) $item[$k];
            }
            // $wpdb trả cột số dạng chuỗi (VD "0.00") — chuỗi đó là truthy trong JS nên phải ép về
            // float thật để "chưa có giá thuê" hiện đúng dấu "-" thay vì "0.00 đ/tháng".
            foreach (['property_price', 'property_price_rent', 'property_area_gross'] as $k) {
                if (isset($item[$k])) $item[$k] = (float) $item[$k];
            }
            return $item;
        }, $rows);

        return new WP_REST_Response($data);
    }

    // Danh sách id căn đang có trong giỏ của mình — để Kho sản phẩm tô icon giỏ hàng các căn đã thêm.
    public function get_property_ids(WP_REST_Request $request): WP_REST_Response {
        global $wpdb;
        $ids = $wpdb->get_col($wpdb->prepare(
            "SELECT DISTINCT property_id FROM {$wpdb->prefix}bds_cart_items WHERE added_by = %d",
            get_current_user_id()
        ));
        return new WP_REST_Response(array_map('intval', $ids));
    }

    public function create_item(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $uid = get_current_user_id();
        $t = $wpdb->prefix . 'bds_cart_items';
        $property_id = (int) ($request->get_param('property_id') ?? 0);
        if (!$property_id) return $this->bad_request('Thiếu property_id');

        $property = $wpdb->get_row($wpdb->prepare("SELECT id, code, title FROM {$wpdb->prefix}bds_properties WHERE id = %d", $property_id));
        if (!$property) return $this->not_found();

        $existing_id = (int) $wpdb->get_var($wpdb->prepare(
            "SELECT MIN(id) FROM {$t} WHERE added_by = %d AND property_id = %d",
            $uid, $property_id
        ));
        if ($existing_id) {
            return new WP_REST_Response(['id' => $existing_id, 'property_id' => $property_id, 'already' => true]);
        }

        // customer_id để NULL: giỏ cá nhân không gắn khách (UNIQUE(customer_id, property_id) bỏ qua NULL).
        $wpdb->insert($t, ['customer_id' => null, 'property_id' => $property_id, 'added_by' => $uid, 'created_at' => current_time('mysql')]);
        $id = (int) $wpdb->insert_id;
        if (!$id) return new WP_Error('db_error', 'Lỗi lưu dữ liệu', ['status' => 500]);

        BDS_Activity_Logger::log_create('cart_item', $id, trim(($property->code ?? '') . ' - ' . ($property->title ?? ''), ' -'));

        return new WP_REST_Response(['id' => $id, 'property_id' => $property_id, 'already' => false], 201);
    }

    public function delete_item(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $t = $wpdb->prefix . 'bds_cart_items';
        $id = (int) $request['id'];
        $existing = $wpdb->get_row($wpdb->prepare("SELECT id, property_id, added_by FROM {$t} WHERE id = %d", $id));
        if (!$existing) return $this->not_found();
        // Chỉ chủ giỏ mới được bỏ căn khỏi giỏ của mình.
        if ((int) $existing->added_by !== get_current_user_id()) return $this->forbidden();
        // Xoá luôn các dòng trùng căn cũ (thời giỏ-theo-khách) để căn biến mất hẳn khỏi giỏ.
        $wpdb->delete($t, ['added_by' => (int) $existing->added_by, 'property_id' => (int) $existing->property_id], ['%d', '%d']);
        BDS_Activity_Logger::log_delete('cart_item', $id);
        return new WP_REST_Response(['deleted' => true, 'id' => $id]);
    }

    public function delete_by_property(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $t   = $wpdb->prefix . 'bds_cart_items';
        $pid = (int) $request['property_id'];
        $uid = get_current_user_id();
        $first = $wpdb->get_var($wpdb->prepare("SELECT MIN(id) FROM {$t} WHERE added_by = %d AND property_id = %d", $uid, $pid));
        if (!$first) return $this->not_found();
        $wpdb->delete($t, ['added_by' => $uid, 'property_id' => $pid], ['%d', '%d']);
        BDS_Activity_Logger::log_delete('cart_item', (int) $first);
        return new WP_REST_Response(['deleted' => true, 'property_id' => $pid]);
    }
}
