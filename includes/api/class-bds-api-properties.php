<?php
defined('ABSPATH') || exit;

class BDS_API_Properties extends BDS_API_Base {

    protected $rest_base = 'properties';

    public function register_routes(): void {
        $ns = $this->namespace;
        register_rest_route($ns, '/properties', [
            ['methods' => 'GET',  'callback' => [$this, 'get_items'],  'permission_callback' => [$this, 'permission_callback']],
            ['methods' => 'POST', 'callback' => [$this, 'create_item'],'permission_callback' => [$this, 'permission_callback']],
        ]);
        register_rest_route($ns, '/properties/(?P<id>\d+)', [
            ['methods' => 'GET',    'callback' => [$this, 'get_item'],    'permission_callback' => [$this, 'permission_callback']],
            ['methods' => 'PUT',    'callback' => [$this, 'update_item'], 'permission_callback' => [$this, 'permission_callback']],
            ['methods' => 'DELETE', 'callback' => [$this, 'delete_item'], 'permission_callback' => [$this, 'permission_callback']],
        ]);
        register_rest_route($ns, '/properties/check-unit-number', [
            ['methods' => 'GET', 'callback' => [$this, 'check_unit_number'], 'permission_callback' => [$this, 'permission_callback']],
        ]);
        register_rest_route($ns, '/properties/filter-options', [
            ['methods' => 'GET', 'callback' => [$this, 'get_filter_options'], 'permission_callback' => [$this, 'permission_callback']],
        ]);
        register_rest_route($ns, '/properties/updated-today-counts', [
            ['methods' => 'GET', 'callback' => [$this, 'get_updated_today_counts'], 'permission_callback' => [$this, 'permission_callback']],
        ]);
        register_rest_route($ns, '/properties/mark-updated-seen', [
            ['methods' => 'POST', 'callback' => [$this, 'mark_updated_seen'], 'permission_callback' => [$this, 'permission_callback']],
        ]);
        register_rest_route($ns, '/properties/(?P<id>\d+)/similar', [
            ['methods' => 'GET', 'callback' => [$this, 'get_similar_items'], 'permission_callback' => [$this, 'permission_callback']],
        ]);
        register_rest_route($ns, '/properties/(?P<id>\d+)/description-history', [
            ['methods' => 'GET', 'callback' => [$this, 'get_description_history'], 'permission_callback' => [$this, 'permission_callback']],
        ]);
        register_rest_route($ns, '/properties/(?P<id>\d+)/price-history', [
            ['methods' => 'GET', 'callback' => [$this, 'get_price_history'], 'permission_callback' => [$this, 'permission_callback']],
        ]);
        register_rest_route($ns, '/properties/(?P<id>\d+)/same-owner', [
            ['methods' => 'GET', 'callback' => [$this, 'get_same_owner_items'], 'permission_callback' => [$this, 'permission_callback']],
        ]);
        register_rest_route($ns, '/properties/(?P<id>\d+)/images', [
            ['methods' => 'POST',   'callback' => [$this, 'upload_image'], 'permission_callback' => [$this, 'permission_callback']],
            ['methods' => 'DELETE', 'callback' => [$this, 'delete_image'], 'permission_callback' => [$this, 'permission_callback']],
        ]);
    }

    public function get_items(WP_REST_Request $request): WP_REST_Response {
        global $wpdb;

        $where = [];
        $vals  = [];

        $search = sanitize_text_field($request->get_param('search') ?? '');
        if ($search) {
            $where[] = '(title LIKE %s OR code LIKE %s OR project_name LIKE %s OR unit_number LIKE %s OR road LIKE %s)';
            $vals = array_merge($vals, ["%$search%", "%$search%", "%$search%", "%$search%", "%$search%"]);
        }

        // Mỗi field nhận 1 giá trị (từ các bộ lọc nhanh) hoặc nhiều giá trị cách nhau bởi dấu phẩy
        // (từ sidebar Bộ lọc nâng cao, check nhiều ô cùng lúc) — đều lọc theo IN (...) cho thống nhất.
        foreach (['status', 'project_name', 'property_type', 'fund_type', 'view_type', 'direction', 'balcony_direction', 'standard', 'tag', 'block', 'zone', 'road'] as $f) {
            $this->add_in_where($where, $vals, $f, $request->get_param($f));
        }
        $this->add_in_where($where, $vals, 'updated_by', $request->get_param('updated_by'), '%d', true);

        // "Bán"/"Cho thuê" là 2 tab lọc chính ở Kho sản phẩm — 1 căn "bán và cho thuê" (both) phải
        // xuất hiện ở cả 2 tab, nên lọc theo IN (...) chứ không phải so khớp tuyệt đối.
        $listing_type = sanitize_text_field($request->get_param('listing_type') ?? '');
        if ($listing_type === 'sale') {
            $where[] = "listing_type IN ('sale','both')";
        } elseif ($listing_type === 'rent') {
            $where[] = "listing_type IN ('rent','both')";
        } elseif ($listing_type === 'both') {
            $where[] = "listing_type = 'both'";
        }

        // Nhân viên bị giới hạn phân khúc (bán/cho thuê) chỉ thấy đúng phân khúc mình phụ trách,
        // bất kể tab nào đang chọn — admin/quản lý hoặc nhân viên phụ trách cả 2 mảng không bị ảnh hưởng.
        $segment_where = BDS_Roles::segment_where_clause('listing_type');
        if ($segment_where !== '') {
            $where[] = $segment_where;
        }

        // Trang Giỏ hàng dùng lại đúng bảng Kho sản phẩm, chỉ lấy các căn trong giỏ cá nhân của người đang đăng nhập.
        if ($request->get_param('in_cart')) {
            $where[] = "id IN (SELECT property_id FROM {$wpdb->prefix}bds_cart_items WHERE added_by = %d)";
            $vals[]  = get_current_user_id();
        }

        if ($request->get_param('created_today')) {
            $today = current_time('Y-m-d');
            $where[] = '(DATE(created_at) = %s OR DATE(updated_at) = %s)';
            $vals[]  = $today;
            $vals[]  = $today;
        }

        $this->add_room_count_where($where, $vals, 'bedrooms', $request->get_param('bedrooms'));
        $this->add_room_count_where($where, $vals, 'bathrooms', $request->get_param('bathrooms'));

        // Tab "Cho thuê" lọc giá theo cột price_rent (VNĐ/tháng), các tab còn lại lọc theo giá bán.
        $price_col = $listing_type === 'rent' ? 'price_rent' : 'price';
        if ($request->get_param('price_min') !== null && $request->get_param('price_min') !== '') {
            $where[] = "$price_col >= %f";
            $vals[]  = (float) $request->get_param('price_min');
        }
        if ($request->get_param('price_max') !== null && $request->get_param('price_max') !== '') {
            $where[] = "$price_col <= %f";
            $vals[]  = (float) $request->get_param('price_max');
        }
        if ($request->get_param('area_min') !== null && $request->get_param('area_min') !== '') {
            $where[] = 'area_gross >= %f';
            $vals[]  = (float) $request->get_param('area_min');
        }
        if ($request->get_param('area_max') !== null && $request->get_param('area_max') !== '') {
            $where[] = 'area_gross <= %f';
            $vals[]  = (float) $request->get_param('area_max');
        }

        // Ô tìm "chủ nhà" trên UI khớp cả tên lẫn 2 số điện thoại của chủ nhà
        $owner_phone = sanitize_text_field($request->get_param('owner_phone') ?? '');
        if ($owner_phone !== '') {
            $where[] = "id IN (SELECT property_id FROM {$wpdb->prefix}bds_property_owners WHERE owner_phone LIKE %s OR owner_phone_2 LIKE %s OR owner_name LIKE %s)";
            $vals[]  = "%$owner_phone%";
            $vals[]  = "%$owner_phone%";
            $vals[]  = "%$owner_phone%";
        }

        $contact_statuses = $this->split_list($request->get_param('contact_status'));
        if (!empty($contact_statuses)) {
            $placeholders = implode(',', array_fill(0, count($contact_statuses), '%s'));
            $where[] = "id IN (SELECT property_id FROM {$wpdb->prefix}bds_property_owners WHERE contact_status IN ({$placeholders}))";
            $vals = array_merge($vals, $contact_statuses);
        }

        // Mặc định sắp theo updated_at: căn vừa được nhân viên cập nhật đẩy lên đầu danh sách, căn cũ
        // không đụng tới vẫn còn nguyên bên dưới (không xóa/ẩn). Sắp theo "price" dùng lại $price_col
        // ở trên để tab Cho thuê sắp đúng theo giá thuê thay vì giá bán.
        $sort_param = in_array($request->get_param('sort'), ['price', 'area_gross', 'created_at', 'updated_at']) ? $request->get_param('sort') : 'updated_at';
        $sort  = $sort_param === 'price' ? $price_col : $sort_param;
        $order = strtoupper($request->get_param('order') ?? 'DESC') === 'ASC' ? 'ASC' : 'DESC';

        BDS_Activity_Logger::log_view('property');

        $resp = $this->paginate($request, 'bds_properties', $where, $vals, "ORDER BY {$sort} {$order}");
        $resp->set_data($this->attach_owner_info($resp->get_data()));
        return $resp;
    }

    // "Tòa"/"Phân khu"/"Đường" là 3 ô nhập tự do trên form (không phải select cố định như dự án),
    // nhưng lại lặp lại giữa nhiều căn cùng khu — sidebar Bộ lọc nâng cao cần danh sách giá trị đã
    // từng nhập để hiện dạng checkbox thay vì bắt gõ tay. Chỉ lấy trong phạm vi phân khúc nhân viên
    // được xem, giống hệt get_items, để không lộ tên tòa/đường thuộc phân khúc mình không phụ trách.
    public function get_filter_options(): WP_REST_Response {
        global $wpdb;
        $table = $wpdb->prefix . 'bds_properties';

        $where = '1=1';
        $segment_where = BDS_Roles::segment_where_clause('listing_type');
        if ($segment_where !== '') $where .= " AND {$segment_where}";

        $distinct = function (string $column) use ($wpdb, $table, $where): array {
            return $wpdb->get_col("SELECT DISTINCT {$column} FROM {$table} WHERE {$where} AND {$column} != '' ORDER BY {$column} ASC LIMIT 200");
        };

        return new WP_REST_Response([
            'block' => $distinct('block'),
            'zone'  => $distinct('zone'),
            'road'  => $distinct('road'),
        ]);
    }

    // Số nhỏ hiện cạnh tab "Bán"/"Cho thuê" — báo cho cả team biết có căn vừa được ai đó cập nhật
    // (kể cả tự tạo mới, vì lúc tạo updated_at = created_at) mà không cần mở từng căn ra xem. Đếm theo
    // mốc "lần cuối CHÍNH nhân viên này xem tab đó" (user meta, xem mark_updated_seen) chứ không phải
    // mốc chung cho cả hệ thống — mỗi người bấm vào tab nào thì số của riêng tab đó mới biến mất với
    // họ, người khác chưa xem vẫn thấy số như cũ. Chưa từng xem thì mặc định tính từ đầu ngày hôm nay.
    public function get_updated_today_counts(): WP_REST_Response {
        global $wpdb;
        $table = $wpdb->prefix . 'bds_properties';
        $uid = get_current_user_id();
        $today_start = current_time('Y-m-d') . ' 00:00:00';

        $sale_since = get_user_meta($uid, 'bds_properties_seen_sale_at', true) ?: $today_start;
        $rent_since = get_user_meta($uid, 'bds_properties_seen_rent_at', true) ?: $today_start;

        $segment_where = BDS_Roles::segment_where_clause('listing_type');
        $scope = $segment_where !== '' ? " AND {$segment_where}" : '';

        $sale = (int) $wpdb->get_var($wpdb->prepare(
            "SELECT COUNT(*) FROM {$table} WHERE listing_type IN ('sale','both') AND updated_at > %s{$scope}",
            $sale_since
        ));
        $rent = (int) $wpdb->get_var($wpdb->prepare(
            "SELECT COUNT(*) FROM {$table} WHERE listing_type IN ('rent','both') AND updated_at > %s{$scope}",
            $rent_since
        ));

        return new WP_REST_Response(['sale' => $sale, 'rent' => $rent]);
    }

    // Nhân viên bấm vào tab "Bán"/"Cho thuê" để xem thì coi như đã đọc — ghi lại thời điểm này (riêng
    // theo từng người) để get_updated_today_counts() không đếm lại những thay đổi họ đã xem rồi.
    public function mark_updated_seen(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $type = sanitize_text_field($request->get_param('listing_type') ?? '');
        if (!in_array($type, ['sale', 'rent'], true)) return $this->bad_request('listing_type không hợp lệ');

        update_user_meta(get_current_user_id(), "bds_properties_seen_{$type}_at", current_time('mysql'));
        return new WP_REST_Response(['ok' => true]);
    }

    // Nhà phố có thể có nhiều phòng ngủ/toilet hơn hẳn căn hộ, nên bộ lọc nâng cao có thêm mốc "N+"
    // (VD "6+") bên cạnh các số lẻ — khác add_in_where thông thường vì "N+" cần so sánh >= chứ không
    // khớp tuyệt đối. Gộp cả 2 dạng vào một cụm OR duy nhất.
    private function add_room_count_where(array &$where, array &$vals, string $column, $raw): void {
        if ($raw === null || $raw === '') return;

        $exact = [];
        $min_plus = null;
        foreach (explode(',', (string) $raw) as $part) {
            $part = trim($part);
            if ($part === '') continue;
            if (substr($part, -1) === '+') {
                $n = (int) substr($part, 0, -1);
                if ($n > 0 && ($min_plus === null || $n < $min_plus)) $min_plus = $n;
            } else {
                $n = (int) $part;
                if ($n > 0) $exact[] = $n;
            }
        }

        $clauses = [];
        if (!empty($exact)) {
            $placeholders = implode(',', array_fill(0, count($exact), '%d'));
            $clauses[] = "{$column} IN ({$placeholders})";
            $vals = array_merge($vals, $exact);
        }
        if ($min_plus !== null) {
            $clauses[] = "{$column} >= %d";
            $vals[] = $min_plus;
        }
        if (!empty($clauses)) {
            $where[] = '(' . implode(' OR ', $clauses) . ')';
        }
    }

    public function get_item(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $item = $wpdb->get_row($wpdb->prepare(
            "SELECT * FROM {$wpdb->prefix}bds_properties WHERE id = %d",
            (int) $request['id']
        ));
        if (!$item) return $this->not_found();
        if (BDS_Roles::is_outside_segment($item->listing_type)) return $this->forbidden();
        BDS_Activity_Logger::log_view('property', (int) $request['id']);
        $data = $this->attach_owner_info([$this->format_item($item)]);
        return new WP_REST_Response($data[0]);
    }

    // Gộp thông tin chủ nhà (bds_property_owners) thẳng vào từng dòng sản phẩm cho UI Kho sản phẩm,
    // thay vì bắt sale phải mở trang "Quản lý chủ nhà" riêng để xem/sửa.
    private function attach_owner_info(array $items): array {
        global $wpdb;
        if (empty($items)) return $items;

        $ids = array_column($items, 'id');
        $placeholders = implode(',', array_fill(0, count($ids), '%d'));
        $owners = $wpdb->get_results($wpdb->prepare(
            "SELECT * FROM {$wpdb->prefix}bds_property_owners WHERE property_id IN ({$placeholders}) ORDER BY id ASC",
            ...$ids
        ));

        $by_property = [];
        foreach ($owners as $o) {
            if (!isset($by_property[(int) $o->property_id])) $by_property[(int) $o->property_id] = $o;
        }

        // Chủ nhà đã được chuyển sang Kho khách hàng → kèm luôn thông tin khách hàng liên kết để form
        // Kho sản phẩm hiện đúng các trường khách hàng hiện tại (nguồn dữ liệu gốc vẫn là bds_customers).
        $customer_ids = array_values(array_unique(array_filter(array_map(fn($o) => (int) $o->customer_id, $by_property))));
        $customers = [];
        if ($customer_ids) {
            $cph = implode(',', array_fill(0, count($customer_ids), '%d'));
            foreach ($wpdb->get_results($wpdb->prepare(
                "SELECT * FROM {$wpdb->prefix}bds_customers WHERE id IN ({$cph})",
                ...$customer_ids
            )) as $c) {
                $customers[(int) $c->id] = $c;
            }
        }

        // Lần đổi giá gần nhất của từng căn (giá bán + giá thuê) — để bảng hiện giá cũ và tăng/giảm.
        $last_price = [];
        foreach ($wpdb->get_results($wpdb->prepare(
            "SELECT h.* FROM {$wpdb->prefix}bds_price_history h
             INNER JOIN (SELECT MAX(id) AS mid FROM {$wpdb->prefix}bds_price_history WHERE property_id IN ({$placeholders}) GROUP BY property_id, field) x ON x.mid = h.id",
            ...$ids
        )) as $h) {
            $last_price[(int) $h->property_id][$h->field] = $h;
        }

        // Lần sửa mô tả gần nhất của từng căn (ai sửa, lúc nào) — hiện ngay dưới ô Mô tả trên bảng.
        $last_desc = [];
        foreach ($wpdb->get_results($wpdb->prepare(
            "SELECT l.object_id, l.user_id, l.created_at FROM {$wpdb->prefix}bds_activity_logs l
             INNER JOIN (
                SELECT MAX(id) AS mid FROM {$wpdb->prefix}bds_activity_logs
                WHERE object_type = 'property' AND action = 'update_property' AND object_id IN ({$placeholders}) AND metadata LIKE %s
                GROUP BY object_id
             ) x ON x.mid = l.id",
            ...array_merge($ids, ['%"description"%'])
        )) as $d) {
            $last_desc[(int) $d->object_id] = $d;
        }

        foreach ($items as &$item) {
            $item = $this->cast_numeric_fields($item);
            $d = $last_desc[(int) $item['id']] ?? null;
            $du = $d ? get_userdata((int) $d->user_id) : null;
            $item['description_changed_at']      = $d->created_at ?? null;
            $item['description_changed_by_name'] = $du ? $du->display_name : '';
            foreach (['price', 'price_rent'] as $pf) {
                $h = $last_price[(int) $item['id']][$pf] ?? null;
                $item[$pf . '_prev']       = $h ? (float) $h->old_value : null;
                $item[$pf . '_changed_at'] = $h->changed_at ?? null;
                $u = $h && $h->changed_by ? get_userdata((int) $h->changed_by) : null;
                $item[$pf . '_changed_by_name'] = $u ? $u->display_name : '';
            }
            $o = $by_property[(int) $item['id']] ?? null;
            $c = $o && $o->customer_id ? ($customers[(int) $o->customer_id] ?? null) : null;
            // Khách hàng đã chuyển cho sale khác phụ trách → không lộ chi tiết khách đó qua Kho sản phẩm.
            if ($c && !$this->can_access_record($c)) $c = null;
            $item['owner_customer_id']      = $c ? (int) $c->id : null;
            $item['owner_customer_code']    = $c->code ?? '';
            $item['owner_customer_name']    = $c->full_name ?? '';
            foreach (self::CUSTOMER_SYNC_FIELDS as $f) {
                $item['cust_' . $f] = $c->$f ?? '';
            }
            $item['owner_id']               = $o ? (int) $o->id : null;
            $item['owner_name']             = $o->owner_name ?? '';
            $item['owner_phone']            = $o->owner_phone ?? '';
            $item['owner_phone_2']          = $o->owner_phone_2 ?? '';
            $item['owner_email']            = $o->owner_email ?? '';
            $item['contact_status']         = $o->contact_status ?? '';
            $item['owner_selling_price']    = $o ? (float) $o->selling_price : null;
            $item['owner_commission_rate']  = $o ? (float) $o->commission_rate : null;
            $item['owner_notes']            = $o->notes ?? '';
            $item['standard']               = $this->normalize_standard($item['standard'] ?? '');
            $this->enrich_with_user($item, ['updated_by' => 'updated_by_name']);
        }

        return $items;
    }

    // $wpdb trả mọi cột về dạng chuỗi (VD "0.00"), mà chuỗi "0.00" lại là truthy trong JS — khiến
    // frontend hiện nhầm giá 0 (chưa nhập) thành có giá trị. Ép các cột số về đúng kiểu float/int để
    // JSON trả về là số 0 thật (falsy), không phải chuỗi "0.00".
    private function cast_numeric_fields(array $item): array {
        foreach (['price', 'price_per_sqm', 'price_rent', 'area_gross', 'area_net', 'commission_sale_value', 'commission_rent_value'] as $f) {
            if (isset($item[$f])) $item[$f] = (float) $item[$f];
        }
        foreach (['bedrooms', 'bathrooms'] as $f) {
            if (isset($item[$f])) $item[$f] = (int) $item[$f];
        }
        if (isset($item['is_exclusive'])) $item['is_exclusive'] = (bool) $item['is_exclusive'];
        return $item;
    }

    // `standard` chỉ còn đúng 3 giá trị: raw/basic/full (Hoàn thiện phần thô/cơ bản/full nội thất).
    // Chuẩn hoá ngay khi đọc để mọi giá trị cũ/lạ (kể cả lỡ ghi thẳng qua API, không qua select) đều
    // quy về 1 trong 3 loại này — khớp với migration một lần BDS_Database::migrate_standards().
    private function normalize_standard(string $value): string {
        $v = trim(mb_strtolower($value));
        if ($v === '' || in_array($v, ['raw', 'basic', 'full'], true)) return $v;
        if (str_contains($v, 'thô')) return 'raw';
        if (str_contains($v, 'full') || str_contains($v, 'đầy đủ') || str_contains($v, 'cao cấp')) return 'full';
        return 'basic'; // gồm "hoàn thiện cơ bản" và mọi giá trị lạ khác
    }

    // Tạo mới hoặc cập nhật dòng bds_property_owners tương ứng khi form Kho sản phẩm gửi kèm field chủ nhà
    // (mỗi property chỉ giữ 1 chủ nhà - lấy dòng đầu tiên nếu có nhiều).
    private function upsert_owner(int $property_id, WP_REST_Request $request): void {
        global $wpdb;
        $this->customer_sync_result = null; // không để sót kết quả của request trước (controller dùng chung 1 instance)

        $owner_param_keys = ['owner_name', 'owner_phone', 'owner_phone_2', 'owner_email', 'contact_status', 'owner_selling_price', 'owner_commission_rate', 'owner_notes'];
        $has_owner_data = false;
        foreach ($owner_param_keys as $k) {
            if ($request->has_param($k)) { $has_owner_data = true; break; }
        }
        if (!$has_owner_data) return;

        $owner_name = $request->has_param('owner_name') ? sanitize_text_field($request->get_param('owner_name') ?? '') : null;

        $existing = $wpdb->get_row($wpdb->prepare(
            "SELECT id FROM {$wpdb->prefix}bds_property_owners WHERE property_id = %d ORDER BY id ASC LIMIT 1",
            $property_id
        ));

        if (!$existing && $owner_name === '') return; // không tạo dòng chủ nhà rỗng

        $data = [];
        if ($request->has_param('owner_name'))            $data['owner_name']      = $owner_name;
        if ($request->has_param('owner_phone'))            $data['owner_phone']     = sanitize_text_field($request->get_param('owner_phone') ?? '');
        if ($request->has_param('owner_phone_2'))          $data['owner_phone_2']   = sanitize_text_field($request->get_param('owner_phone_2') ?? '');
        if ($request->has_param('owner_email'))            $data['owner_email']     = sanitize_email($request->get_param('owner_email') ?? '');
        if ($request->has_param('contact_status'))         $data['contact_status']  = sanitize_text_field($request->get_param('contact_status') ?? '');
        if ($request->has_param('owner_selling_price'))     $data['selling_price']   = (float) $request->get_param('owner_selling_price');
        if ($request->has_param('owner_commission_rate'))   $data['commission_rate'] = (float) $request->get_param('owner_commission_rate');
        if ($request->has_param('owner_notes'))             $data['notes']           = sanitize_textarea_field($request->get_param('owner_notes') ?? '');
        $data['updated_at'] = current_time('mysql');

        if ($existing) {
            $wpdb->update($wpdb->prefix . 'bds_property_owners', $data, ['id' => $existing->id]);
            $owner_id = (int) $existing->id;
        } else {
            if (empty($data['owner_name'])) return; // bắt buộc có tên chủ nhà mới tạo dòng mới
            $data['property_id'] = $property_id;
            $data['assigned_to'] = get_current_user_id();
            $data['created_by']  = get_current_user_id();
            $data['created_at']  = current_time('mysql');
            $wpdb->insert($wpdb->prefix . 'bds_property_owners', $data);
            $owner_id = (int) $wpdb->insert_id;
        }

        if ($owner_id && rest_sanitize_boolean($request->get_param('sync_to_customer') ?? false)) {
            $this->sync_owner_to_customer($owner_id, $property_id, $request);
        }
    }

    // Các cột của bds_customers mà form Kho sản phẩm cho nhập kèm (gửi lên với tiền tố "cust_").
    private const CUSTOMER_SYNC_FIELDS = [
        'demand_type', 'customer_type', 'finance_type', 'classification', 'source_detail',
        'zone_preference', 'property_type_interest', 'area_interest', 'direction_interest',
    ];

    // Kết quả đồng bộ chủ nhà → khách hàng của request hiện tại, trả kèm response để UI báo cho sale.
    private ?array $customer_sync_result = null;

    // Chủ nhà là khách đầu tư (vừa bán vừa có thể mua tiếp) → đẩy luôn sang Kho khách hàng để khỏi nhập lại.
    // Thứ tự ưu tiên: đã liên kết sẵn → cập nhật khách đó; chưa liên kết nhưng SĐT đã có trong kho → liên kết
    // vào khách cũ (không tạo trùng); chưa có → tạo khách mới. Khách thuộc sale khác thì không đụng vào.
    private function sync_owner_to_customer(int $owner_id, int $property_id, WP_REST_Request $request): void {
        global $wpdb;
        $ct = $wpdb->prefix . 'bds_customers';
        $owner = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}bds_property_owners WHERE id = %d", $owner_id));
        if (!$owner || trim((string) $owner->owner_name) === '') return;

        $cust_fields = [];
        foreach (self::CUSTOMER_SYNC_FIELDS as $f) {
            if ($request->has_param('cust_' . $f)) $cust_fields[$f] = sanitize_text_field($request->get_param('cust_' . $f) ?? '');
        }
        $base = [
            'full_name' => $owner->owner_name,
            'phone'     => $owner->owner_phone,
            'email'     => $owner->owner_email,
        ];

        $customer = $owner->customer_id
            ? $wpdb->get_row($wpdb->prepare("SELECT * FROM {$ct} WHERE id = %d", $owner->customer_id))
            : null;
        $status = 'updated';

        if (!$customer) {
            $phones = array_values(array_filter([self::normalize_phone($owner->owner_phone), self::normalize_phone($owner->owner_phone_2)]));
            if ($phones) {
                $ph = implode(',', array_fill(0, count($phones), '%s'));
                $customer = $wpdb->get_row($wpdb->prepare(
                    "SELECT * FROM {$ct} WHERE REPLACE(REPLACE(REPLACE(REPLACE(phone, ' ', ''), '.', ''), '-', ''), '+84', '0') IN ({$ph}) ORDER BY id ASC LIMIT 1",
                    ...$phones
                ));
            }
            $status = $customer ? 'linked' : 'created';
        }

        // Trùng với KHÁCH CHUNG mà người lưu không phải admin: chỉ liên kết chủ nhà vào khách chung đó,
        // không sửa thông tin (khách chung chỉ admin sửa) — sale vẫn chăm sóc được vì khách chung ai cũng ghi nhật ký.
        if ($customer && $this->is_company_customer($customer) && !BDS_Roles::is_admin()) {
            if ((int) $owner->customer_id !== (int) $customer->id) {
                $wpdb->update($wpdb->prefix . 'bds_property_owners', ['customer_id' => (int) $customer->id], ['id' => $owner_id]);
            }
            $this->customer_sync_result = [
                'status'      => 'linked',
                'customer_id' => (int) $customer->id,
                'message'     => "SĐT chủ nhà trùng với khách chung của công ty ({$customer->full_name}) — đã liên kết, không sửa thông tin khách chung. Muốn nhận về làm khách riêng thì bấm \"Xin nhận\" bên CRM khách hàng.",
            ];
            return;
        }

        if ($customer && !$this->can_edit_record($customer)) {
            $this->customer_sync_result = [
                'status'  => 'conflict',
                'message' => "SĐT chủ nhà đã có trong Kho khách hàng ({$customer->full_name}) do sale khác phụ trách — chưa chuyển được, vui lòng báo quản lý.",
            ];
            return;
        }

        $uid = get_current_user_id();
        $now = current_time('mysql');

        if ($customer) {
            // Khách cũ (do liên kết qua SĐT): chỉ bổ sung ô còn trống, không ghi đè dữ liệu sale đã nhập bên kho khách hàng.
            // Khách đã liên kết từ trước: form đang hiện đúng dữ liệu khách đó nên cập nhật theo form.
            $data = [];
            foreach (array_merge($base, $cust_fields) as $f => $v) {
                if ($status === 'linked' && (string) ($customer->$f ?? '') !== '') continue;
                if ((string) $v === '' && array_key_exists($f, $base)) continue; // không xoá tên/SĐT/email bên khách hàng chỉ vì ô chủ nhà để trống
                if ((string) ($customer->$f ?? '') !== (string) $v) $data[$f] = $v;
            }
            if ($data) {
                $data['updated_by'] = $uid;
                $data['updated_at'] = $now;
                $wpdb->update($ct, $data, ['id' => $customer->id]);
                BDS_Activity_Logger::log_update('customer', (int) $customer->id, $customer->full_name);
            }
            $customer_id = (int) $customer->id;
        } else {
            $label = $wpdb->get_row($wpdb->prepare("SELECT code, title FROM {$wpdb->prefix}bds_properties WHERE id = %d", $property_id));
            $note_lines = ['Chủ nhà căn ' . trim(($label->code ?? '') . ' - ' . ($label->title ?? ''), ' -')];
            if ($owner->owner_phone_2) $note_lines[] = 'SĐT phụ: ' . $owner->owner_phone_2;
            if ($owner->notes) $note_lines[] = $owner->notes;

            $data = array_merge([
                'demand_type'         => 'buy',
                'deal_status'         => 'in_progress',
                'connection_status'   => $owner->contact_status === 'contacted' ? 'connected' : 'not_connected',
                'verification_status' => 'unverified',
                'source_detail'       => 'Chủ nhà ký gửi',
            ], array_filter($cust_fields, fn($v) => $v !== ''), $base, [
                'code'        => null,
                'notes'       => implode("\n", $note_lines),
                'assigned_to' => $uid,
                'created_by'  => $uid,
                'updated_by'  => $uid,
                'created_at'  => $now,
                'updated_at'  => $now,
            ]);
            $wpdb->insert($ct, $data);
            $customer_id = (int) $wpdb->insert_id;
            if (!$customer_id) {
                $this->customer_sync_result = ['status' => 'error', 'message' => 'Không tạo được khách hàng từ chủ nhà.'];
                return;
            }
            BDS_Activity_Logger::log_create('customer', $customer_id, $owner->owner_name);
        }

        if ((int) $owner->customer_id !== $customer_id) {
            $wpdb->update($wpdb->prefix . 'bds_property_owners', ['customer_id' => $customer_id], ['id' => $owner_id]);
        }

        $messages = [
            'created' => 'Đã tạo khách hàng mới trong Kho khách hàng từ thông tin chủ nhà.',
            'linked'  => 'SĐT chủ nhà đã có sẵn trong Kho khách hàng — đã liên kết vào khách đó (không tạo trùng).',
            'updated' => 'Đã cập nhật thông tin khách hàng liên kết.',
        ];
        $this->customer_sync_result = ['status' => $status, 'customer_id' => $customer_id, 'message' => $messages[$status]];
    }

    // So khớp SĐT bỏ qua khoảng trắng/dấu chấm/gạch và đầu +84 (khớp biểu thức REPLACE trong SQL ở trên).
    private static function normalize_phone(?string $phone): string {
        $p = str_replace([' ', '.', '-'], '', (string) $phone);
        if (str_starts_with($p, '+84')) $p = '0' . substr($p, 3);
        return $p;
    }

    public function create_item(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;

        $title = sanitize_text_field($request->get_param('title') ?? '');
        if (!$title) return $this->bad_request('Tiêu đề nhà bán không được để trống');

        $unit_number  = sanitize_text_field($request->get_param('unit_number') ?? '');
        $listing_type = sanitize_text_field($request->get_param('listing_type') ?? 'sale');

        $dup = $this->find_duplicate_unit_number($unit_number, $listing_type);
        if ($dup) return $this->bad_request($this->duplicate_unit_number_message($unit_number, $dup));

        $cross = $this->find_cross_type_property($unit_number, $listing_type);
        if ($cross) {
            $property = $this->attach_owner_info([$this->format_item($cross)])[0];
            return $this->conflict($this->cross_type_message($cross), ['mergeable' => true, 'property' => $property]);
        }

        $data = [
            // Mã tin không cho người dùng tự nhập — luôn tự sinh từ id sau khi insert (xem bên dưới)
            // để đảm bảo duy nhất tuyệt đối và luôn tăng dần như số thứ tự.
            'code'              => null,
            'title'             => $title,
            'project_name'      => sanitize_text_field($request->get_param('project_name') ?? ''),
            'block'             => sanitize_text_field($request->get_param('block') ?? ''),
            'zone'              => sanitize_text_field($request->get_param('zone') ?? ''),
            'floor'             => sanitize_text_field($request->get_param('floor') ?? ''),
            'unit_number'       => $unit_number,
            'area_gross'        => (float) ($request->get_param('area_gross') ?? 0),
            'area_net'          => (float) ($request->get_param('area_net') ?? 0),
            'bedrooms'          => (int) ($request->get_param('bedrooms') ?? 0),
            'bathrooms'         => (int) ($request->get_param('bathrooms') ?? 0),
            'direction'         => sanitize_text_field($request->get_param('direction') ?? ''),
            'balcony_direction' => sanitize_text_field($request->get_param('balcony_direction') ?? ''),
            'view_type'         => sanitize_text_field($request->get_param('view_type') ?? ''),
            'price'             => (float) ($request->get_param('price') ?? 0),
            'price_per_sqm'     => (float) ($request->get_param('price_per_sqm') ?? 0),
            'price_rent'        => (float) ($request->get_param('price_rent') ?? 0),
            'listing_type'      => $listing_type,
            'commission_sale_type'  => sanitize_text_field($request->get_param('commission_sale_type') ?? 'percent') === 'fixed' ? 'fixed' : 'percent',
            'commission_sale_value' => (float) ($request->get_param('commission_sale_value') ?? 0),
            'commission_rent_type'  => sanitize_text_field($request->get_param('commission_rent_type') ?? 'percent') === 'fixed' ? 'fixed' : 'percent',
            'commission_rent_value' => (float) ($request->get_param('commission_rent_value') ?? 0),
            'status'            => sanitize_text_field($request->get_param('status') ?? 'available'),
            'property_type'     => sanitize_text_field($request->get_param('property_type') ?? ''),
            'fund_type'         => sanitize_text_field($request->get_param('fund_type') ?? 'F0'),
            'component'         => sanitize_text_field($request->get_param('component') ?? ''),
            'standard'          => sanitize_text_field($request->get_param('standard') ?? ''),
            'road'              => sanitize_text_field($request->get_param('road') ?? ''),
            'dimensions'        => sanitize_text_field($request->get_param('dimensions') ?? ''),
            'tag'               => sanitize_text_field($request->get_param('tag') ?? ''),
            'legal_status'      => sanitize_text_field($request->get_param('legal_status') ?? ''),
            'is_exclusive'      => $request->get_param('is_exclusive') ? 1 : 0,
            'description'       => sanitize_textarea_field($request->get_param('description') ?? ''),
            'images'            => wp_json_encode($request->get_param('images') ?? []),
            'documents_images'  => wp_json_encode($request->get_param('documents_images') ?? []),
            'web_title'         => sanitize_text_field($request->get_param('web_title') ?? ''),
            'web_description'   => sanitize_textarea_field($request->get_param('web_description') ?? ''),
            'sale_contact'      => sanitize_text_field($request->get_param('sale_contact') ?? ''),
            'video_url'         => esc_url_raw($request->get_param('video_url') ?? ''),
            'created_by'        => get_current_user_id(),
            'updated_by'        => get_current_user_id(),
            'created_at'        => current_time('mysql'),
            'updated_at'        => current_time('mysql'),
        ];

        $wpdb->insert($wpdb->prefix . 'bds_properties', $data);
        if (!$wpdb->insert_id) return new WP_Error('db_error', 'Lỗi lưu dữ liệu', ['status' => 500]);

        $id = $wpdb->insert_id;
        $wpdb->update($wpdb->prefix . 'bds_properties', ['code' => $this->generate_code($id)], ['id' => $id]);
        BDS_Activity_Logger::log_create('property', $id, $title);

        $this->upsert_owner($id, $request);

        // Notify all users
        $this->notify_all_users('new_property', 'Nhà bán mới', "Nhà bán \"{$title}\" vừa được thêm vào hệ thống", 'property', $id);

        $item = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}bds_properties WHERE id = %d", $id));
        $this->notify_matching_needs($item, $title);

        $data = $this->attach_owner_info([$this->format_item($item)]);
        if ($this->customer_sync_result) $data[0]['customer_sync'] = $this->customer_sync_result;
        return new WP_REST_Response($data[0], 201);
    }

    // Mã tin không cho sửa tay — luôn là "BDS" + id đệm 5 chữ số (id đã tự tăng dần và duy nhất sẵn).
    private function generate_code(int $id): string {
        return 'BDS' . str_pad((string) $id, 5, '0', STR_PAD_LEFT);
    }

    private function notify_matching_needs(object $property, string $title): void {
        foreach (BDS_Need_Matcher::find_matching_needs($property) as $need) {
            if (empty($need->assigned_to)) continue;
            $this->send_notification(
                (int) $need->assigned_to,
                'need_match',
                'Có căn phù hợp với nhu cầu khách hàng',
                "Căn \"{$title}\" phù hợp với nhu cầu \"" . ($need->title ?: "NCD-{$need->id}") . '"',
                'need',
                (int) $need->id
            );
        }
    }

    // Phạm vi coi là "trùng thật" (chặn cứng, báo lỗi) — cùng phân khúc bán/cho thuê, hoặc đụng "both".
    // Trường hợp trùng mã căn nhưng khác phân khúc thuần (1 bên bán, 1 bên thuê) KHÔNG rơi vào đây —
    // đó là cùng 1 căn vật lý, được xử lý riêng ở find_cross_type_property() để gộp thành "both".
    private function unit_number_overlap_types(string $listing_type): array {
        if ($listing_type === 'sale') return ['sale', 'both'];
        if ($listing_type === 'rent') return ['rent', 'both'];
        return ['sale', 'rent', 'both'];
    }

    private function find_duplicate_unit_number(string $unit_number, string $listing_type, ?int $exclude_id = null): ?object {
        global $wpdb;
        if ($unit_number === '') return null;

        $overlap = $this->unit_number_overlap_types($listing_type);
        $placeholders = implode(',', array_fill(0, count($overlap), '%s'));
        $params = array_merge([$unit_number], $overlap);

        $sql = "SELECT id, title, code, listing_type FROM {$wpdb->prefix}bds_properties
                WHERE unit_number = %s AND listing_type IN ({$placeholders})";
        if ($exclude_id !== null) {
            $sql .= ' AND id != %d';
            $params[] = $exclude_id;
        }
        $sql .= ' LIMIT 1';

        $row = $wpdb->get_row($wpdb->prepare($sql, $params));
        return $row ?: null;
    }

    private function duplicate_unit_number_message(string $unit_number, object $dup): string {
        $label = $dup->code ? "{$dup->code} - {$dup->title}" : $dup->title;
        return "Mã căn \"{$unit_number}\" đã tồn tại (căn \"{$label}\"), vui lòng kiểm tra lại.";
    }

    // Cùng 1 mã căn nhưng 1 bên "bán" 1 bên "cho thuê" là cùng 1 căn vật lý, không phải 2 tin khác nhau
    // — không cho tạo dòng mới, thay vào đó trả về căn đang có để client mở form sửa, tự chuyển sang "both".
    private function find_cross_type_property(string $unit_number, string $listing_type, ?int $exclude_id = null): ?object {
        global $wpdb;
        if ($unit_number === '' || !in_array($listing_type, ['sale', 'rent'], true)) return null;
        $opposite = $listing_type === 'sale' ? 'rent' : 'sale';

        $sql = "SELECT * FROM {$wpdb->prefix}bds_properties WHERE unit_number = %s AND listing_type = %s";
        $params = [$unit_number, $opposite];
        if ($exclude_id !== null) {
            $sql .= ' AND id != %d';
            $params[] = $exclude_id;
        }
        $sql .= ' LIMIT 1';

        $row = $wpdb->get_row($wpdb->prepare($sql, $params));
        return $row ?: null;
    }

    private function cross_type_message(object $cross): string {
        $side = $cross->listing_type === 'sale' ? 'đang bán' : 'đang cho thuê';
        return "Mã căn này {$side} rồi — lưu sẽ tự động chuyển căn sang \"Bán và cho thuê\".";
    }

    public function check_unit_number(WP_REST_Request $request): WP_REST_Response {
        $unit_number  = sanitize_text_field($request->get_param('unit_number') ?? '');
        $listing_type = sanitize_text_field($request->get_param('listing_type') ?? 'sale');
        $exclude_id   = $request->get_param('exclude_id') !== null ? (int) $request->get_param('exclude_id') : null;

        $dup = $this->find_duplicate_unit_number($unit_number, $listing_type, $exclude_id);
        if ($dup) {
            return new WP_REST_Response([
                'duplicate' => true,
                'message'   => $this->duplicate_unit_number_message($unit_number, $dup),
                'property'  => ['id' => (int) $dup->id, 'title' => $dup->title, 'code' => $dup->code, 'listing_type' => $dup->listing_type],
            ]);
        }

        $cross = $this->find_cross_type_property($unit_number, $listing_type, $exclude_id);
        if ($cross) {
            return new WP_REST_Response([
                'duplicate' => false,
                'mergeable' => true,
                'message'   => $this->cross_type_message($cross),
                'property'  => ['id' => (int) $cross->id, 'title' => $cross->title, 'code' => $cross->code, 'listing_type' => $cross->listing_type],
            ]);
        }

        return new WP_REST_Response(['duplicate' => false]);
    }

    public function update_item(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $id = (int) $request['id'];

        $existing = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}bds_properties WHERE id = %d", $id));
        if (!$existing) return $this->not_found();

        $fields = ['title', 'project_name', 'block', 'zone', 'floor', 'unit_number', 'direction', 'balcony_direction', 'view_type', 'status', 'listing_type', 'property_type', 'fund_type', 'component', 'standard', 'road', 'dimensions', 'tag', 'legal_status', 'web_title', 'sale_contact'];
        $data = [];
        foreach ($fields as $f) {
            if ($request->has_param($f)) $data[$f] = sanitize_text_field($request->get_param($f) ?? '');
        }
        // Mã tin không cho sửa tay (xem generate_code) — bỏ qua tham số 'code' nếu client có gửi lên.
        foreach (['commission_sale_type', 'commission_rent_type'] as $f) {
            if ($request->has_param($f)) $data[$f] = sanitize_text_field($request->get_param($f)) === 'fixed' ? 'fixed' : 'percent';
        }
        foreach (['area_gross', 'area_net', 'price', 'price_per_sqm', 'price_rent', 'commission_sale_value', 'commission_rent_value'] as $f) {
            if ($request->has_param($f)) $data[$f] = (float) $request->get_param($f);
        }
        foreach (['bedrooms', 'bathrooms'] as $f) {
            if ($request->has_param($f)) $data[$f] = (int) $request->get_param($f);
        }
        if ($request->has_param('is_exclusive')) {
            $data['is_exclusive'] = $request->get_param('is_exclusive') ? 1 : 0;
        }
        // sanitize_text_field() cắt xuống dòng — description/web_description phải giữ nguyên xuống dòng nên
        // xử lý riêng bằng sanitize_textarea_field() thay vì gộp chung vào $fields ở trên.
        foreach (['description', 'web_description'] as $f) {
            if ($request->has_param($f)) $data[$f] = sanitize_textarea_field($request->get_param($f) ?? '');
        }
        if ($request->has_param('video_url')) {
            $data['video_url'] = esc_url_raw($request->get_param('video_url') ?? '');
        }
        if ($request->has_param('images')) {
            $data['images'] = wp_json_encode($request->get_param('images') ?? []);
        }
        if ($request->has_param('documents_images')) {
            $data['documents_images'] = wp_json_encode($request->get_param('documents_images') ?? []);
        }

        $check_unit_number  = $data['unit_number']  ?? $existing->unit_number;
        $check_listing_type = $data['listing_type'] ?? $existing->listing_type;
        $dup = $this->find_duplicate_unit_number($check_unit_number, $check_listing_type, $id);
        if ($dup) return $this->bad_request($this->duplicate_unit_number_message($check_unit_number, $dup));

        $cross = $this->find_cross_type_property($check_unit_number, $check_listing_type, $id);
        if ($cross) {
            $property = $this->attach_owner_info([$this->format_item($cross)])[0];
            return $this->conflict($this->cross_type_message($cross), ['mergeable' => true, 'property' => $property]);
        }

        $changes = $this->diff_changes($existing, $data);

        $data['updated_by'] = get_current_user_id();
        $data['updated_at'] = current_time('mysql');

        $wpdb->update($wpdb->prefix . 'bds_properties', $data, ['id' => $id]);
        BDS_Activity_Logger::log_update('property', $id, $existing->title, $changes);
        $this->record_price_history($id, $changes);

        $this->upsert_owner($id, $request);

        $item = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}bds_properties WHERE id = %d", $id));

        // Báo cho mọi người (trừ người sửa) biết căn nào vừa đổi gì — ghi rõ người sửa + giá cũ → mới, để
        // sale khác đọc thông báo là nắm được ngay, không phải mở căn ra dò.
        // Bấm lưu mà không đổi gì (và không đụng thông tin chủ nhà) thì không báo, tránh thông báo rỗng.
        if (!empty($changes) || $request->has_param('owner_name')) {
            $this->notify_all_users('updated_property', 'Cập nhật sản phẩm', $this->build_update_message($item, $changes), 'property', $id);
        }
        $this->notify_matching_needs($item, $item->title);

        $data = $this->attach_owner_info([$this->format_item($item)]);
        if ($this->customer_sync_result) $data[0]['customer_sync'] = $this->customer_sync_result;
        return new WP_REST_Response($data[0]);
    }

    private function build_update_message(object $item, array $changes): string {
        $user  = wp_get_current_user();
        $who   = $user && $user->exists() ? $user->display_name : 'Ai đó';
        $label = $item->unit_number ?: ($item->code ?: ('#' . $item->id));

        $money = function ($v): string {
            $v = (float) $v;
            if ($v <= 0) return '(trống)';
            if ($v >= 1e9) return rtrim(rtrim(number_format($v / 1e9, 4, ',', ''), '0'), ',') . ' tỷ';
            if ($v >= 1e6) return rtrim(rtrim(number_format($v / 1e6, 1, ',', ''), '0'), ',') . ' triệu';
            return number_format($v, 0, ',', '.') . ' đ';
        };
        $status_labels = ['available' => 'Đang bán/cho thuê', 'cancelled' => 'Ngưng bán/cho thuê', 'sold' => 'Đã bán/cho thuê'];

        $parts = [];
        if (isset($changes['price']))      $parts[] = 'Giá bán ' . $money($changes['price']['old']) . ' → ' . $money($changes['price']['new']);
        if (isset($changes['price_rent'])) $parts[] = 'Giá thuê ' . $money($changes['price_rent']['old']) . ' → ' . $money($changes['price_rent']['new']);
        if (isset($changes['status'])) {
            $parts[] = 'Trạng thái: ' . ($status_labels[$changes['status']['new']] ?? $changes['status']['new']);
        }
        if (isset($changes['description'])) $parts[] = 'Mô tả';
        // Các trường hay sửa nhanh trên bảng — ghi luôn giá trị mới cho người nhận đọc là hiểu.
        $value_labels = [
            'standard' => ['raw' => 'Hoàn thiện phần thô', 'basic' => 'Hoàn thiện cơ bản', 'full' => 'Hoàn thiện full nội thất'],
            'tag'      => ['normal' => 'Thường', 'exclusive' => 'Độc quyền'],
        ];
        $field_labels = ['block' => 'Tòa', 'zone' => 'Phân khu', 'road' => 'Đường', 'direction' => 'Hướng cửa', 'standard' => 'Nội thất', 'tag' => 'Phân loại'];
        foreach ($field_labels as $f => $field_label) {
            if (!isset($changes[$f])) continue;
            $new = (string) $changes[$f]['new'];
            $parts[] = $field_label . ': ' . ($new === '' ? '(trống)' : ($value_labels[$f][$new] ?? $new));
        }
        $others = count(array_diff(array_keys($changes), array_merge(['price', 'price_rent', 'price_per_sqm', 'status', 'description'], array_keys($field_labels))));
        if ($others) $parts[] = $parts ? "+{$others} thông tin khác" : "{$others} thông tin";

        $what = $parts ? ': ' . implode(' · ', $parts) : '';
        return "{$who} cập nhật căn {$label}{$what}";
    }

    public function get_similar_items(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $id = (int) $request['id'];

        $current = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}bds_properties WHERE id = %d", $id));
        if (!$current) return $this->not_found();

        $rows = $wpdb->get_results($wpdb->prepare(
            "SELECT *,
                    (project_name = %s AND project_name != '') AS same_project,
                    (property_type = %s AND property_type != '') AS same_type
             FROM {$wpdb->prefix}bds_properties
             WHERE id != %d
               AND status = 'available'
               AND (project_name = %s OR property_type = %s OR bedrooms = %d)
             ORDER BY same_project DESC, same_type DESC, ABS(price - %f) ASC
             LIMIT 6",
            $current->project_name, $current->property_type, $id,
            $current->project_name, $current->property_type, (int) $current->bedrooms,
            (float) $current->price
        ));

        $data = array_map(function ($item) {
            unset($item->same_project, $item->same_type);
            return $this->cast_numeric_fields($this->format_item($item));
        }, $rows);

        return new WP_REST_Response($data);
    }

    // Danh sách riêng các căn khác cùng chủ nhà (khác với "sản phẩm tương tự" — 1 chủ nhà có thể rao
    // nhiều căn không cùng dự án/loại hình, nên tách thành cột riêng thay vì gộp chung tiêu chí gợi ý).
    // Giá bán/giá thuê đổi → ghi 1 dòng lịch sử (cũ → mới, ai đổi, lúc nào) vào bds_price_history.
    private function record_price_history(int $property_id, array $changes): void {
        global $wpdb;
        foreach (['price', 'price_rent'] as $field) {
            if (!isset($changes[$field])) continue;
            $wpdb->insert($wpdb->prefix . 'bds_price_history', [
                'property_id' => $property_id,
                'field'       => $field,
                'old_value'   => (float) $changes[$field]['old'],
                'new_value'   => (float) $changes[$field]['new'],
                'changed_by'  => get_current_user_id(),
                'changed_at'  => current_time('mysql'),
            ]);
        }
    }

    // Các lần sửa mô tả (bản cũ → bản mới, ai sửa, lúc nào) — lấy từ Nhật ký hoạt động (log_update đã lưu
    // sẵn old/new của từng field), mở cho mọi nhân viên xem, không chỉ admin như trang Nhật ký hoạt động.
    public function get_description_history(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $id = (int) $request['id'];
        $rows = $wpdb->get_results($wpdb->prepare(
            "SELECT id, user_id, metadata, created_at FROM {$wpdb->prefix}bds_activity_logs
             WHERE object_type = 'property' AND object_id = %d AND action = 'update_property' AND metadata LIKE %s
             ORDER BY id DESC LIMIT 50",
            $id, '%"description"%'
        ));
        $data = [];
        foreach ($rows as $r) {
            $c = json_decode((string) $r->metadata, true)['changes']['description'] ?? null;
            if (!$c) continue;
            $u = get_userdata((int) $r->user_id);
            $data[] = [
                'id'         => (int) $r->id,
                'old_value'  => (string) ($c['old'] ?? ''),
                'new_value'  => (string) ($c['new'] ?? ''),
                'user_name'  => $u ? $u->display_name : '',
                'changed_at' => $r->created_at,
            ];
        }
        return new WP_REST_Response($data);
    }

    public function get_price_history(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $id = (int) $request['id'];
        $rows = $wpdb->get_results($wpdb->prepare(
            "SELECT * FROM {$wpdb->prefix}bds_price_history WHERE property_id = %d ORDER BY changed_at DESC, id DESC LIMIT 100",
            $id
        ));
        $data = array_map(function ($r) {
            $item = [
                'id' => (int) $r->id, 'field' => $r->field,
                'old_value' => (float) $r->old_value, 'new_value' => (float) $r->new_value,
                'changed_by' => (int) $r->changed_by, 'changed_at' => $r->changed_at,
            ];
            $this->enrich_with_user($item, ['changed_by' => 'changed_by_name']);
            return $item;
        }, $rows);
        return new WP_REST_Response($data);
    }

    public function get_same_owner_items(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $id = (int) $request['id'];

        $current = $wpdb->get_row($wpdb->prepare("SELECT id FROM {$wpdb->prefix}bds_properties WHERE id = %d", $id));
        if (!$current) return $this->not_found();

        $owner = $wpdb->get_row($wpdb->prepare(
            "SELECT owner_name FROM {$wpdb->prefix}bds_property_owners WHERE property_id = %d ORDER BY id ASC LIMIT 1",
            $id
        ));
        if (!$owner || $owner->owner_name === '') return new WP_REST_Response([]);

        $rows = $wpdb->get_results($wpdb->prepare(
            "SELECT p.* FROM {$wpdb->prefix}bds_properties p
             INNER JOIN {$wpdb->prefix}bds_property_owners o ON o.property_id = p.id
             WHERE o.owner_name = %s AND p.id != %d
             GROUP BY p.id
             ORDER BY p.created_at DESC
             LIMIT 10",
            $owner->owner_name, $id
        ));

        $data = array_map([$this, 'format_item'], $rows);
        $data = $this->attach_owner_info($data);

        return new WP_REST_Response($data);
    }

    // "property" = ảnh BĐS (cột images), "document" = ảnh giấy tờ/sổ (cột documents_images) — 1 cặp
    // endpoint dùng chung cho cả 2 loại ảnh, phân biệt qua tham số `type`.
    private function image_column(WP_REST_Request $request): string {
        return $request->get_param('type') === 'document' ? 'documents_images' : 'images';
    }

    public function upload_image(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $id = (int) $request['id'];
        $column = $this->image_column($request);

        $property = $wpdb->get_row($wpdb->prepare("SELECT id, {$column} FROM {$wpdb->prefix}bds_properties WHERE id = %d", $id));
        if (!$property) return $this->not_found();

        $files = $request->get_file_params();
        if (empty($files['file'])) return $this->bad_request('Thiếu file ảnh');

        require_once ABSPATH . 'wp-admin/includes/file.php';
        $upload = wp_handle_upload($files['file'], [
            'test_form' => false,
            'mimes'     => ['jpg|jpeg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'gif' => 'image/gif'],
        ]);
        if (isset($upload['error'])) return new WP_Error('upload_error', $upload['error'], ['status' => 500]);

        $images   = json_decode($property->$column ?: '[]', true);
        $images   = is_array($images) ? $images : [];
        $images[] = $upload['url'];

        $wpdb->update($wpdb->prefix . 'bds_properties', [
            $column      => wp_json_encode($images),
            'updated_by' => get_current_user_id(),
            'updated_at' => current_time('mysql'),
        ], ['id' => $id]);

        $item = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}bds_properties WHERE id = %d", $id));
        $data = $this->attach_owner_info([$this->format_item($item)]);
        return new WP_REST_Response($data[0], 201);
    }

    public function delete_image(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $id = (int) $request['id'];
        $column = $this->image_column($request);

        $property = $wpdb->get_row($wpdb->prepare("SELECT id, {$column} FROM {$wpdb->prefix}bds_properties WHERE id = %d", $id));
        if (!$property) return $this->not_found();

        $url = esc_url_raw($request->get_param('url') ?? '');
        if (!$url) return $this->bad_request('Thiếu url ảnh cần xoá');

        $images = json_decode($property->$column ?: '[]', true);
        $images = is_array($images) ? array_values(array_filter($images, fn($u) => $u !== $url)) : [];

        $wpdb->update($wpdb->prefix . 'bds_properties', [
            $column      => wp_json_encode($images),
            'updated_by' => get_current_user_id(),
            'updated_at' => current_time('mysql'),
        ], ['id' => $id]);

        $item = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}bds_properties WHERE id = %d", $id));
        $data = $this->attach_owner_info([$this->format_item($item)]);
        return new WP_REST_Response($data[0]);
    }

    public function delete_item(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $id = (int) $request['id'];

        $existing = $wpdb->get_row($wpdb->prepare("SELECT id, title FROM {$wpdb->prefix}bds_properties WHERE id = %d", $id));
        if (!$existing) return $this->not_found();

        if (!BDS_Roles::is_admin()) return $this->forbidden();

        $wpdb->delete($wpdb->prefix . 'bds_properties', ['id' => $id], ['%d']);
        $wpdb->delete($wpdb->prefix . 'bds_price_history', ['property_id' => $id], ['%d']);
        BDS_Activity_Logger::log_delete('property', $id, $existing->title);

        return new WP_REST_Response(['deleted' => true, 'id' => $id]);
    }
}
