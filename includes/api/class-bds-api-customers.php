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
        register_rest_route($ns, '/customers/(?P<id>\d+)/claim', [
            ['methods' => 'POST', 'callback' => [$this, 'claim_item'], 'permission_callback' => [$this, 'permission_callback']],
        ]);
        register_rest_route($ns, '/customers/(?P<id>\d+)/release', [
            ['methods' => 'POST', 'callback' => [$this, 'release_item'], 'permission_callback' => [$this, 'permission_callback']],
        ]);
        register_rest_route($ns, '/customer-claims', [
            ['methods' => 'GET', 'callback' => [$this, 'get_claims'], 'permission_callback' => [$this, 'admin_permission']],
        ]);
        register_rest_route($ns, '/customer-claims/(?P<id>\d+)/(?P<decision>approve|reject)', [
            ['methods' => 'POST', 'callback' => [$this, 'decide_claim'], 'permission_callback' => [$this, 'admin_permission']],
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
            $where .= $wpdb->prepare(" AND (scope = 'company' OR assigned_to = %d OR created_by = %d)", $uid, $uid);
        }

        $zones = $wpdb->get_col("SELECT DISTINCT zone_preference FROM {$table} WHERE {$where} AND zone_preference != '' ORDER BY zone_preference ASC LIMIT 200");

        return new WP_REST_Response(['zone_preference' => $zones]);
    }

    protected function can_view_customer($customer): bool {
        $uid = get_current_user_id();
        if ($this->is_company_customer($customer)) return true; // khách chung: ai cũng xem được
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
            $where[] = "(scope = 'company' OR assigned_to = %d OR created_by = %d)";
            $vals[]  = $uid;
            $vals[]  = $uid;
        }

        // Tab phạm vi: company = khách chung công ty, personal = khách riêng (của mọi sale nếu admin/quản lý),
        // mine = khách riêng do chính mình phụ trách.
        $scope = sanitize_text_field($request->get_param('scope') ?? '');
        if ($scope === 'company') {
            $where[] = "scope = 'company'";
        } elseif ($scope === 'personal') {
            $where[] = "scope = 'personal'";
        } elseif ($scope === 'mine') {
            $where[] = "scope = 'personal' AND assigned_to = %d";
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

        $resp->set_data($this->attach_claim_info($data));
        return $resp;
    }

    // Kèm trạng thái "Xin nhận khách" cho từng khách chung: mình đã xin chưa, và (cho admin) đang có mấy yêu cầu chờ duyệt.
    private function attach_claim_info(array $items): array {
        global $wpdb;
        $ids = array_map(fn($i) => (int) $i['id'], array_filter($items, fn($i) => ($i['scope'] ?? '') === 'company'));
        $mine = []; $counts = [];
        if ($ids) {
            $ph = implode(',', array_fill(0, count($ids), '%d'));
            foreach ($wpdb->get_results($wpdb->prepare(
                "SELECT customer_id, requested_by FROM {$wpdb->prefix}bds_customer_claims WHERE status = 'pending' AND customer_id IN ({$ph})",
                ...$ids
            )) as $c) {
                $counts[(int) $c->customer_id] = ($counts[(int) $c->customer_id] ?? 0) + 1;
                if ((int) $c->requested_by === get_current_user_id()) $mine[(int) $c->customer_id] = true;
            }
        }
        foreach ($items as &$i) {
            $i['my_claim_pending']    = !empty($mine[(int) $i['id']]);
            $i['claim_pending_count'] = $counts[(int) $i['id']] ?? 0;
        }
        return $items;
    }

    // Sale xin nhận 1 khách chung về làm khách riêng → chờ admin duyệt.
    public function claim_item(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $customer = $this->get_customer_row((int) $request['id']);
        if (!$customer) return $this->not_found();
        if (!$this->is_company_customer($customer)) return $this->bad_request('Khách này không phải khách chung');
        $uid = get_current_user_id();
        $t = $wpdb->prefix . 'bds_customer_claims';
        $dup = $wpdb->get_var($wpdb->prepare("SELECT id FROM {$t} WHERE customer_id = %d AND requested_by = %d AND status = 'pending'", $customer->id, $uid));
        if ($dup) return $this->bad_request('Bạn đã gửi yêu cầu nhận khách này, đang chờ admin duyệt');

        $note = sanitize_textarea_field($request->get_param('note') ?? '');
        $wpdb->insert($t, ['customer_id' => $customer->id, 'requested_by' => $uid, 'note' => $note, 'status' => 'pending', 'created_at' => current_time('mysql')]);
        $claim_id = (int) $wpdb->insert_id;
        BDS_Activity_Logger::log('claim_customer', "Xin nhận khách chung: {$customer->full_name}", 'customer', (int) $customer->id, ['note' => $note]);

        $who = wp_get_current_user()->display_name;
        $this->notify_admins('customer_claim', 'Yêu cầu nhận khách', "{$who} xin nhận khách chung \"{$customer->full_name}\"" . ($note ? ": {$note}" : ''), 'customer_claim', $claim_id);
        return new WP_REST_Response(['id' => $claim_id, 'status' => 'pending'], 201);
    }

    // Trả khách riêng về kho khách chung (chính sale phụ trách hoặc admin).
    public function release_item(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $customer = $this->get_customer_row((int) $request['id']);
        if (!$customer) return $this->not_found();
        if ($this->is_company_customer($customer)) return $this->bad_request('Khách này đã là khách chung');
        if (!$this->can_edit_record($customer)) return $this->forbidden();

        $wpdb->update($wpdb->prefix . 'bds_customers', [
            'scope' => 'company', 'assigned_to' => 0,
            'updated_by' => get_current_user_id(), 'updated_at' => current_time('mysql'),
        ], ['id' => $customer->id]);
        $old = get_userdata((int) $customer->assigned_to);
        BDS_Activity_Logger::log_update('customer', (int) $customer->id, $customer->full_name, [
            'scope' => ['old' => 'personal', 'new' => 'company'],
            'assigned_to' => ['old' => $old ? $old->display_name : $customer->assigned_to, 'new' => '(kho chung)'],
        ]);
        $who = wp_get_current_user()->display_name;
        $this->notify_all_users('customer_released', 'Khách mới vào kho chung', "{$who} đã trả khách \"{$customer->full_name}\" về kho khách chung", 'customer', (int) $customer->id);
        return new WP_REST_Response(['id' => (int) $customer->id, 'scope' => 'company']);
    }

    public function get_claims(WP_REST_Request $request): WP_REST_Response {
        global $wpdb;
        $status = sanitize_text_field($request->get_param('status') ?? 'pending');
        $rows = $wpdb->get_results($wpdb->prepare(
            "SELECT cl.*, c.full_name AS customer_name, c.phone AS customer_phone, c.scope AS customer_scope
             FROM {$wpdb->prefix}bds_customer_claims cl
             LEFT JOIN {$wpdb->prefix}bds_customers c ON c.id = cl.customer_id
             WHERE cl.status = %s ORDER BY cl.created_at DESC LIMIT 200",
            $status
        ));
        $data = array_map(function ($r) {
            $item = (array) $r;
            foreach (['id', 'customer_id', 'requested_by', 'decided_by'] as $k) $item[$k] = (int) $item[$k];
            $this->enrich_with_user($item, ['requested_by' => 'requested_by_name', 'decided_by' => 'decided_by_name']);
            return $item;
        }, $rows);
        return new WP_REST_Response($data);
    }

    // Admin duyệt: khách thành khách riêng của người xin, các yêu cầu khác cho cùng khách tự bị từ chối.
    public function decide_claim(WP_REST_Request $request): WP_REST_Response|WP_Error {
        global $wpdb;
        $t = $wpdb->prefix . 'bds_customer_claims';
        $claim = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$t} WHERE id = %d", (int) $request['id']));
        if (!$claim) return $this->not_found();
        if ($claim->status !== 'pending') return $this->bad_request('Yêu cầu này đã được xử lý');
        $customer = $this->get_customer_row((int) $claim->customer_id);
        if (!$customer) return $this->not_found();

        $uid = get_current_user_id();
        $now = current_time('mysql');
        $approve = $request['decision'] === 'approve';
        if ($approve && !$this->is_company_customer($customer)) return $this->bad_request('Khách này không còn là khách chung');

        $wpdb->update($t, ['status' => $approve ? 'approved' : 'rejected', 'decided_by' => $uid, 'decided_at' => $now], ['id' => $claim->id]);
        $requester = get_userdata((int) $claim->requested_by);
        $rname = $requester ? $requester->display_name : '';

        if ($approve) {
            $wpdb->update($wpdb->prefix . 'bds_customers', [
                'scope' => 'personal', 'assigned_to' => (int) $claim->requested_by,
                'updated_by' => $uid, 'updated_at' => $now,
            ], ['id' => $customer->id]);
            BDS_Activity_Logger::log_update('customer', (int) $customer->id, $customer->full_name, [
                'scope' => ['old' => 'company', 'new' => 'personal'],
                'assigned_to' => ['old' => '(kho chung)', 'new' => $rname],
            ]);
            $this->send_notification((int) $claim->requested_by, 'customer_claim_approved', 'Đã duyệt nhận khách', "Khách \"{$customer->full_name}\" giờ là khách riêng của bạn", 'customer', (int) $customer->id);
            // Các yêu cầu khác cho cùng khách → từ chối + báo người xin
            $others = $wpdb->get_results($wpdb->prepare("SELECT id, requested_by FROM {$t} WHERE customer_id = %d AND status = 'pending'", $customer->id));
            foreach ($others as $o) {
                $wpdb->update($t, ['status' => 'rejected', 'decided_by' => $uid, 'decided_at' => $now], ['id' => $o->id]);
                $this->send_notification((int) $o->requested_by, 'customer_claim_rejected', 'Yêu cầu nhận khách bị từ chối', "Khách \"{$customer->full_name}\" đã được giao cho {$rname}", 'customer', (int) $customer->id);
            }
        } else {
            $this->send_notification((int) $claim->requested_by, 'customer_claim_rejected', 'Yêu cầu nhận khách bị từ chối', "Admin từ chối yêu cầu nhận khách \"{$customer->full_name}\" — khách vẫn là khách chung", 'customer', (int) $customer->id);
        }
        BDS_Activity_Logger::log($approve ? 'approve_customer_claim' : 'reject_customer_claim', ($approve ? 'Duyệt' : 'Từ chối') . " cho {$rname} nhận khách {$customer->full_name}", 'customer', (int) $customer->id);
        return new WP_REST_Response(['id' => (int) $claim->id, 'status' => $approve ? 'approved' : 'rejected']);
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
            'scope'               => 'personal',
            'assigned_to'         => $request->get_param('assigned_to') ? (int) $request->get_param('assigned_to') : $uid,
            'created_by'          => $uid,
            'updated_by'          => $uid,
            'created_at'          => current_time('mysql'),
            'updated_at'          => current_time('mysql'),
        ];

        // Chỉ admin được tạo thẳng khách chung (VD lead công ty). Sale tạo → luôn là khách riêng của mình.
        if (BDS_Roles::is_admin() && $request->get_param('scope') === 'company') {
            $data['scope'] = 'company';
            $data['assigned_to'] = 0;
        } elseif (!BDS_Roles::is_admin()) {
            $data['assigned_to'] = $uid;
        }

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
        // Khách chung: chỉ admin sửa thông tin (sale chỉ thêm nhật ký). Khách riêng: người phụ trách/admin.
        if (!$this->can_edit_customer_row($existing)) {
            return $this->is_company_customer($existing)
                ? new WP_Error('forbidden', 'Khách chung chỉ admin được sửa thông tin — bạn có thể thêm nhật ký chăm sóc hoặc xin nhận khách', ['status' => 403])
                : $this->forbidden();
        }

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
        // Chuyển giao khách (đổi người phụ trách / chung ↔ riêng): chỉ admin.
        if (BDS_Roles::is_admin()) {
            if ($request->has_param('scope') && in_array($request->get_param('scope'), ['company', 'personal'], true)) {
                $data['scope'] = $request->get_param('scope');
            }
            if ($request->has_param('assigned_to')) $data['assigned_to'] = (int) $request->get_param('assigned_to');
            if (($data['scope'] ?? $existing->scope) === 'company') $data['assigned_to'] = 0;
            if (($data['scope'] ?? '') === 'personal' && empty($data['assigned_to']) && !(int) $existing->assigned_to) {
                return $this->bad_request('Chọn sale phụ trách cho khách riêng');
            }
        }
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
