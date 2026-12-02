/**
 * Admin Users, IP Access Audit Logs & VietQR Transactions UI Test Suite
 * ----------------------------------------------------------------------
 * Verifies:
 * 1. CSS & Layout Anti-Slop: single-line nowrap guards on pills/buttons, toolbar padding,
 *    no dashed self-tag boxes, no italic placeholder labels, custom filter chevrons.
 * 2. User Directory Rendering: role badges, active/locked pills, multi-IP warning vs view-IP,
 *    current admin self-tag, pagination info, and empty state.
 * 3. IP Access Audit Logs: 24h unique IP & multi-IP alert badges, login/register pills,
 *    user filter chip flow, and XSS escaping.
 * 4. VietQR Transactions: revenue/pending KPI pills, transaction code chips, yearly/monthly plan
 *    localization, pending approve/reject buttons, processed state, and confirm modal delegation.
 * 5. Live i18n Synchronization: switching VI -> EN re-renders dynamic tables and badges cleanly.
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

const htmlSource = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8');
const componentsCssSource = fs.readFileSync(path.resolve(__dirname, '../css/components.css'), 'utf8');
const adminJsSource = fs.readFileSync(path.resolve(__dirname, '../js/admin.js'), 'utf8');
const i18nJsSource = fs.readFileSync(path.resolve(__dirname, '../js/i18n.js'), 'utf8');

class ClassList {
  constructor(initial = []) {
    this.values = new Set(initial);
  }
  add(v) { this.values.add(v); }
  remove(v) { this.values.delete(v); }
  contains(v) { return this.values.has(v); }
  toggle(v, force) {
    if (typeof force === 'boolean') {
      if (force) this.add(v); else this.remove(v);
    } else {
      if (this.contains(v)) this.remove(v); else this.add(v);
    }
  }
}

class MockElement {
  constructor(id, tagName = 'div', initialClasses = []) {
    this.id = id;
    this.tagName = tagName.toUpperCase();
    this.textContent = '';
    this._innerHTML = '';
    this.value = '';
    this.disabled = false;
    this.title = '';
    this.style = {};
    this.attributes = {};
    this.classList = new ClassList(initialClasses);
    this.listeners = {};
    this.children = [];
  }
  set innerHTML(val) {
    this._innerHTML = String(val);
    if (val === '') this.children = [];
  }
  get innerHTML() {
    return this._innerHTML;
  }
  appendChild(child) {
    this.children.push(child);
    this._innerHTML += `<${child.tagName.toLowerCase()}>${child.innerHTML}</${child.tagName.toLowerCase()}>`;
    return child;
  }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  getAttribute(k) { return this.attributes[k] !== undefined ? this.attributes[k] : null; }
  removeAttribute(k) { delete this.attributes[k]; }
  addEventListener(ev, fn) {
    this.listeners[ev] = this.listeners[ev] || [];
    this.listeners[ev].push(fn);
  }
  scrollIntoView() {}
}

function createEnv(lang = 'vi') {
  const store = {
    pdfl_token: 'admin_token_xyz',
    pdfl_user: JSON.stringify({ id: 9, email: 'admin@gmail.com', role: 'admin' }),
    pdfl_lang: lang,
  };
  const mockStorage = {
    getItem: (k) => (store[k] !== undefined ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };

  const i18nCtx = {
    window: {},
    document: {
      documentElement: {},
      querySelectorAll: () => [],
      querySelector: () => null,
      addEventListener: () => {},
      dispatchEvent: () => {},
      readyState: 'complete',
    },
    localStorage: mockStorage,
    CustomEvent: function (name, opts) { this.type = name; this.detail = opts?.detail; },
  };
  i18nCtx.window = i18nCtx;
  vm.runInNewContext(i18nJsSource, i18nCtx);
  i18nCtx.window.i18n.setLanguage(lang);

  const ids = [
    'adminSection', 'adminTabOverview', 'adminTabUsers', 'adminTabAccessLogs', 'adminTabTransactions', 'adminTabFeedbacks',
    'sideNavAdminOverview', 'sideNavAdminUsers', 'sideNavAdminAccessLogs', 'sideNavAdminTransactions', 'sideNavAdminFeedbacks',
    'adminUsersCountBadge', 'adminUsersTableBody', 'adminTableEmptyState', 'adminUsersTable',
    'adminPaginationInfo', 'adminCurrentPageBadge', 'btnAdminPrevPage', 'btnAdminNextPage',
    'adminUniqueIps24hBadge', 'adminMultiIpUsersBadge', 'adminTabMultiIpBadge',
    'adminTrafficSection', 'adminTrafficTotalCount', 'adminTrafficUniqueCount',
    'adminTrafficTotalSvg', 'adminTrafficTotalChart', 'adminTrafficTotalTooltip',
    'adminTrafficUniqueSvg', 'adminTrafficUniqueChart', 'adminTrafficUniqueTooltip',
    'adminAccessLogsCard', 'adminAccessLogsTableBody', 'adminAccessLogsEmpty', 'adminAccessLogsTable',
    'adminLogPaginationInfo', 'adminLogCurrentPageBadge', 'btnAdminLogPrevPage', 'btnAdminLogNextPage',
    'adminLogUserFilterChip', 'adminLogUserFilterLabel', 'btnClearLogUserFilter',
    'adminTxRevenueBadge', 'adminTxPendingBadge', 'adminTabPendingTxBadge',
    'adminTxChartTotal', 'adminTxRevenueSvg', 'adminTxRevenueChartStage', 'adminTxRevenueTooltip',
    'adminTxTableBody', 'adminTxTableEmpty', 'adminTxTable',
    'adminTxPaginationInfo', 'adminTxCurrentPageBadge', 'btnAdminTxPrevPage', 'btnAdminTxNextPage',
    'adminTabPendingFbBadge', 'adminFbPendingBadge', 'adminFbInProgressBadge', 'adminFbResolvedBadge', 'adminFbTotalBadge',
    'adminFbSearchInput', 'adminFbTopicFilter', 'adminFbStatusFilter',
    'adminFbTable', 'adminFbTableBody', 'adminFbTableEmpty', 'adminFbEmptyTitle', 'adminFbEmptyDesc',
    'adminFbPaginationInfo', 'adminFbCurrentPageBadge', 'btnAdminFbPrevPage', 'btnAdminFbNextPage',
    'adminFeedbackDetailModal', 'fbModalIdBadge', 'fbModalLoading', 'fbModalBodyContent',
    'fbDetailSenderName', 'fbDetailSenderEmail', 'fbDetailAccountMeta',
    'fbDetailTopicBadge', 'fbDetailStatusBadge', 'fbDetailCreatedAt', 'fbDetailUpdatedAt',
    'fbDetailMessage', 'fbDetailStatusSelect', 'fbDetailAdminNotes', 'fbDetailModalAlert',
    'adminFbUpdateForm', 'btnCloseAdminFbModal', 'btnCancelAdminFbModal', 'btnSaveAdminFbStatus',
    'adminConfirmModal', 'confirmModalTitle', 'confirmModalDesc', 'confirmModalTargetEmail',
    'confirmModalIconWrap', 'btnProceedAdminConfirm', 'btnCancelAdminConfirm',
  ];

  const elements = {};
  ids.forEach((id) => { elements[id] = new MockElement(id); });
  elements.adminFeedbackDetailModal.style.display = 'none';
  elements.adminConfirmModal.style.display = 'none';

  const toasts = [];
  const docListeners = {};
  const mockDocument = {
    getElementById: (id) => elements[id] || null,
    createElement: (tag) => new MockElement('', tag),
    querySelector: (sel) => (sel.startsWith('#') ? elements[sel.slice(1)] || null : null),
    querySelectorAll: () => [],
    addEventListener: (ev, fn) => {
      docListeners[ev] = docListeners[ev] || [];
      docListeners[ev].push(fn);
    },
    dispatchEvent: (ev) => {
      (docListeners[ev.type] || []).forEach((fn) => fn(ev));
    },
    readyState: 'complete',
  };

  const sandbox = {
    window: {
      location: { protocol: 'http:', port: '8000' },
      localStorage: mockStorage,
      sessionStorage: mockStorage,
      i18n: i18nCtx.window.i18n,
      showToast: (message, type) => { toasts.push({ message, type }); },
      scrollTo: () => {},
      pdfLinguaAuth: null,
      pdfLinguaAdmin: null,
    },
    document: mockDocument,
    localStorage: mockStorage,
    sessionStorage: mockStorage,
    fetch: async () => ({
      status: 200,
      ok: true,
      json: async () => ({ success: true, data: { items: [], total_count: 0, page: 1, total_pages: 1 } }),
    }),
    console: { log: () => {}, info: () => {}, warn: () => {}, error: () => {} },
    URLSearchParams: URLSearchParams,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
  };
  sandbox.window.window = sandbox.window;
  sandbox.window.document = mockDocument;

  vm.runInNewContext(adminJsSource, vm.createContext(sandbox));
  return { elements, admin: sandbox.window.pdfLinguaAdmin, i18n: i18nCtx.window.i18n, docListeners, sandbox, store, toasts };
}

let passed = 0;
let total = 0;
function test(name, fn) {
  total++;
  try {
    fn();
    console.log(`[PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`[FAIL] ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

console.log('================================================================');
console.log('Admin Users, IP Access Audit & VietQR Transactions UI Test Suite');
console.log('================================================================\n');

test('CSS Anti-Slop: Single-line nowrap rules and padded toolbars enforced', () => {
  assert(componentsCssSource.includes('.role-badge'), 'Missing .role-badge rule');
  const extractRule = (sel) => {
    const idx = componentsCssSource.indexOf(sel);
    assert(idx !== -1, `Missing CSS block for ${sel}`);
    const end = componentsCssSource.indexOf('}', idx);
    return componentsCssSource.slice(idx, end);
  };

  [
    '.role-badge {',
    '.status-pill {',
    '.btn-action {',
    '.tx-status-pill {',
    '.btn-tx-approve {',
    '.btn-tx-reject {',
    '.admin-log-action-pill {',
    '.admin-multi-ip-badge {',
    '.btn-view-ip {',
  ].forEach((sel) => {
    assert(extractRule(sel).includes('white-space: nowrap'), `${sel} must set white-space: nowrap`);
  });

  const toolbarRule = extractRule('.admin-toolbar {');
  assert(toolbarRule.includes('padding:'), '.admin-toolbar must define padding so controls stay inside card edges');

  const selfTagRule = extractRule('.admin-self-tag {');
  assert(!selfTagRule.includes('dashed'), '.admin-self-tag must not look like a dashed button box');

  const ipNoneRule = extractRule('.admin-ip-none {');
  assert(!ipNoneRule.includes('font-style: italic'), '.admin-ip-none must not use italic styling');

  const statusDotRule = extractRule('.status-dot {');
  assert(!statusDotRule.includes('animation:'), '.status-dot must stay calm without infinite pulsing');

  assert(!htmlSource.includes('<div class="table-title-group">\n                                    <div class="table-icon-pill">\n                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none"\n                                            stroke="currentColor" stroke-width="2" stroke-linecap="round"\n                                            stroke-linejoin="round">\n                                            <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>\n                                            <circle cx="8.5" cy="7" r="4"></circle>\n                                            <line x1="20" y1="8" x2="20" y2="14"></line>\n                                            <line x1="23" y1="11" x2="17" y2="11"></line>\n                                        </svg>\n                                    </div>\n                                    <div>\n                                        <h3 class="table-title" data-i18n="admin_table_title">Danh bạ Tài khoản Người\n                                            dùng</h3>\n                                        <p class="table-subtitle" data-i18n="admin_table_subtitle">Tra cứu, phân quyền\n                                            hạn và kiểm soát trạng thái hoạt động tài khoản</p>\n                                    </div>\n                                    <span class="table-count-badge'), 'Count badge should sit cleanly in right summary slot of header');
});

test('Users Directory: Renders roles, status pills, IP cells, self-tag, and count badge', () => {
  const env = createEnv('vi');
  env.admin.renderAdminUsersTable([
    {
      id: 9,
      email: 'admin@gmail.com',
      full_name: 'Quan Tri Vien',
      role: 'admin',
      is_active: true,
      document_count: 0,
      last_ip: '127.0.0.1',
      last_device: 'Edge / Windows',
      multi_ip_warning: false,
      created_at: '2026-11-04T06:50:00Z',
    },
    {
      id: 11,
      email: 'tam12@gmail.com',
      full_name: 'Tam',
      role: 'pro',
      is_active: true,
      document_count: 7,
      last_ip: '14.161.1.10',
      last_device: 'Chrome / macOS',
      multi_ip_warning: true,
      distinct_ip_count_24h: 4,
      created_at: '2026-11-13T06:04:00Z',
    },
    {
      id: 12,
      email: 'locked@example.com',
      full_name: null,
      role: 'free',
      is_active: false,
      document_count: 0,
      last_ip: null,
      created_at: '2026-10-30T08:18:00Z',
    },
  ]);

  const html = env.elements.adminUsersTableBody.innerHTML;
  assert(html.includes('role-badge admin'), 'Must render admin role badge');
  assert(html.includes('role-badge pro'), 'Must render pro role badge');
  assert(html.includes('role-badge free'), 'Must render free role badge');
  assert(html.includes('(Tài khoản hiện tại)'), 'Current admin row must show self tag');
  assert(html.includes('4 IP / 24h'), 'Multi-IP user must render warning badge');
  assert(html.includes('Xem IP'), 'Single-IP user must render view-IP button');
  assert(html.includes('Chưa ghi nhận'), 'User without IP must render muted fallback text');
  assert(html.includes('Chỉnh gói'), 'Active Pro user must show Edit Plan button');
  assert(!html.includes('Hạ Miễn phí'), 'Must not show old Hạ Miễn phí label');
  assert(!html.includes('Cấp Pro'), 'Must not show old Cấp Pro label');
  assert(html.includes('Mở khóa'), 'Locked user must show unlock button');
  assert(html.includes('</svg>Free</span>'), 'Free user badge in admin table must display Free');
  assert(!html.includes('Người dùng Free'), 'Admin user table must not display Người dùng Free');
});

test('Users Directory: Locked user only shows Unlock action and Plan Picker disables current plan', () => {
  const env = createEnv('vi');
  env.admin.renderAdminUsersTable([
    {
      id: 21,
      email: 'locked_pro@example.com',
      full_name: 'Locked Pro',
      role: 'pro',
      is_active: false,
      document_count: 2,
      last_ip: '127.0.0.1',
      last_device: 'Chrome / Windows',
      multi_ip_warning: false,
      created_at: '2026-11-04T06:50:00Z',
    },
  ]);

  const lockedHtml = env.elements.adminUsersTableBody.innerHTML;
  assert(lockedHtml.includes('data-action="unlock"'), 'Locked user must render unlock button');
  assert(!lockedHtml.includes('data-action="change-role"'), 'Locked user must not render Edit Plan button');
  assert(!lockedHtml.includes('data-action="lock"'), 'Locked user must not render lock button');

  const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert(indexHtml.includes('id="confirmModalPlanPicker"'), 'index.html must include confirmModalPlanPicker container');
  assert(env.i18n.t('admin_btn_edit_plan') === 'Chỉnh gói', 'VI admin_btn_edit_plan must be Chỉnh gói');
  assert(env.i18n.t('admin_plan_ultra') === 'Gói Ultra', 'VI admin_plan_ultra must exist');
});

test('Users Directory: Protects other admin rows from lock/demote and uses Plan Info column label', () => {
  const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert(indexHtml.includes('data-i18n="admin_th_role">Thông tin gói</th>'), 'User table header must be Thông tin gói');

  const env = createEnv('vi');
  assert.strictEqual(env.i18n.t('admin_th_role'), 'Thông tin gói', 'VI admin_th_role must be Thông tin gói');

  env.admin.renderAdminUsersTable([
    {
      id: 99,
      email: 'other_admin@gmail.com',
      full_name: 'Other Admin',
      role: 'admin',
      is_active: true,
      document_count: 0,
      last_ip: '127.0.0.1',
      last_device: 'Chrome / Windows',
      multi_ip_warning: false,
      created_at: '2026-11-04T06:50:00Z',
    },
  ]);

  const html = env.elements.adminUsersTableBody.innerHTML;
  assert(html.includes('(Quản trị viên)'), 'Other admin row must show protected admin tag');
  assert(!html.includes('data-action="lock"'), 'Other admin row must not render lock button');
  assert(!html.includes('data-action="change-role"'), 'Other admin row must not render change-role button');
});

test('Access Audit Logs: Renders badges, login/register pills, and filters by user safely', () => {
  const env = createEnv('vi');
  env.admin.renderAdminAccessLogs({
    unique_ips_24h: 3,
    multi_ip_users_count: 1,
    page: 1,
    total_pages: 2,
    total_count: 15,
    items: [
      {
        user_email: 'tam12@gmail.com',
        user_name: 'Tam <script>',
        ip_address: '10.0.0.5',
        device_summary: 'Chrome / Windows',
        action: 'register',
        created_at: '2026-11-26T03:00:00Z',
      },
      {
        user_email: 'admin@gmail.com',
        user_name: 'Admin',
        ip_address: '127.0.0.1',
        device_summary: 'Edge / Windows',
        action: 'login',
        created_at: '2026-11-26T04:00:00Z',
      },
    ],
  });

  assert.strictEqual(env.elements.adminUniqueIps24hBadge.textContent, 'IP khác nhau (24h): 3');
  assert.strictEqual(env.elements.adminMultiIpUsersBadge.textContent, 'Cảnh báo đa IP: 1');
  assert.strictEqual(env.elements.adminTabMultiIpBadge.textContent, '1');
  assert.strictEqual(env.elements.adminTabMultiIpBadge.style.display, 'inline-flex');
  assert.strictEqual(env.elements.adminLogPaginationInfo.textContent, 'Trang 1 / 2 (Tổng 15 lượt)');

  const html = env.elements.adminAccessLogsTableBody.innerHTML;
  assert(html.includes('&lt;script&gt;'), 'Must escape XSS payloads in user_name');
  assert(html.includes('admin-log-action-pill register'), 'Register log must use register pill');
  assert(html.includes('Đăng ký') && html.includes('Đăng nhập'), 'Must localize action labels');

  env.admin.switchAdminTab('users');
  assert.strictEqual(env.elements.adminTabUsers.style.display, 'block');
  assert.strictEqual(env.elements.adminTabAccessLogs.style.display, 'none');

  env.admin.filterLogsByUser(11, 'tam12@gmail.com');
  assert.strictEqual(env.elements.adminTabAccessLogs.style.display, 'block', 'filterLogsByUser must switch to dedicated access-logs tab');
  assert.strictEqual(env.elements.adminTabUsers.style.display, 'none', 'filterLogsByUser must hide users tab panel');
  assert.strictEqual(env.elements.sideNavAdminAccessLogs.classList.contains('active'), true, 'Access Logs sidebar item must become active');
  assert.strictEqual(env.elements.adminLogUserFilterChip.style.display, 'inline-flex');
  assert.strictEqual(env.elements.adminLogUserFilterLabel.textContent, 'Lọc: tam12@gmail.com');
});

test('VietQR Transactions: Renders summary KPIs, code chips, plan pills, and action buttons', () => {
  const env = createEnv('vi');
  env.admin.renderAdminTransactions({
    total_revenue_display: '448.000đ',
    pending_count: 2,
    page: 1,
    total_pages: 1,
    total_count: 2,
    items: [
      {
        transaction_code: 'SUB-11-66284-77',
        user_email: 'tam12@gmail.com',
        plan_name: 'Gói Pro Hàng Năm',
        amount_display: '399.000đ',
        payment_status: 'completed',
        created_at: '2026-11-14T04:31:38Z',
      },
      {
        transaction_code: 'SUB-11-87575-0F',
        user_email: 'tester@gmail.com',
        plan_name: 'Gói Pro Hàng Tháng',
        amount_display: '49.000đ',
        payment_status: 'pending',
        created_at: '2026-11-14T04:31:35Z',
      },
    ],
  });

  assert.strictEqual(env.elements.adminTxRevenueBadge.textContent, 'Doanh thu: 448.000đ');
  assert.strictEqual(env.elements.adminTxPendingBadge.textContent, 'Chờ duyệt: 2');
  assert.strictEqual(env.elements.adminTabPendingTxBadge.textContent, '2');
  assert.strictEqual(env.elements.adminTxPaginationInfo.textContent, 'Trang 1 / 1 (Tổng 2 giao dịch)');

  const html = env.elements.adminTxTableBody.innerHTML;
  assert(html.includes('tx-code-chip font-mono'), 'Transaction code must render inside styled chip');
  assert(html.includes('tx-plan-pill yearly'), 'Yearly plan must receive yearly accent pill class');
  assert(html.includes('Đã xử lý'), 'Completed transaction must render processed label');
  assert(html.includes('btn-tx-approve') && html.includes('Hoàn tất'), 'Pending transaction must render complete/approve CTA');
  assert(html.includes('btn-tx-reject') && html.includes('Từ chối'), 'Pending transaction must render reject CTA');

  // Verify Ultra monthly & yearly plans render as Ultra (not Pro)
  env.admin.renderAdminTransactions({
    total_revenue_vnd: 999000,
    total_revenue_display: '999.000đ',
    pending_count: 0,
    completed_count: 2,
    page: 1,
    total_pages: 1,
    total_count: 2,
    items: [
      {
        transaction_code: 'SUB-15-74734-4B',
        user_email: '1@gmail.com',
        plan_code: 'ultra_monthly',
        plan_name: 'Gói Ultra Hàng Tháng',
        amount_display: '99.000đ',
        payment_status: 'completed',
        created_at: '2026-12-02T13:58:32Z',
      },
      {
        transaction_code: 'SUB-15-99999-9A',
        user_email: '2@gmail.com',
        plan_code: 'ultra_yearly',
        plan_name: 'Gói Ultra Hàng Năm',
        amount_display: '900.000đ',
        payment_status: 'completed',
        created_at: '2026-12-02T14:00:00Z',
      },
    ],
  });
  const ultraHtml = env.elements.adminTxTableBody.innerHTML;
  assert(ultraHtml.includes('Gói Ultra Hàng Tháng'), 'Ultra monthly must display Gói Ultra Hàng Tháng');
  assert(ultraHtml.includes('Gói Ultra Hàng Năm'), 'Ultra yearly must display Gói Ultra Hàng Năm');
  assert(!ultraHtml.includes('Gói Pro Hàng Tháng'), 'Ultra monthly must never be mislabeled as Gói Pro Hàng Tháng');
  assert(ultraHtml.includes('tx-plan-pill ultra'), 'Ultra plan must receive ultra accent pill class');

  // Verify 14-day Revenue SVG Chart renders inside Transactions tab
  const todayStr = new Date().toISOString().slice(0, 10);
  env.admin.renderAdminTransactions({
    total_revenue_vnd: 999000,
    total_revenue_display: '999.000đ',
    pending_count: 0,
    completed_count: 2,
    page: 1,
    total_pages: 1,
    total_count: 2,
    revenue_chart: {
      window_days: 14,
      total_revenue_vnd: 999000,
      daily: [
        { date: '2026-12-01', revenue_vnd: 99000, transactions_count: 1 },
        { date: todayStr, revenue_vnd: 900000, transactions_count: 1 },
      ],
    },
    items: [],
  });
  assert.strictEqual(env.elements.adminTxChartTotal.textContent, '999.000đ');
  assert(env.elements.adminTxRevenueSvg.innerHTML.includes('traffic-line-path'), 'Revenue chart must render SVG polyline');
  assert(env.elements.adminTxRevenueSvg.innerHTML.includes('Doanh thu (VNĐ)'), 'Revenue chart must include VND Y-axis label');
});

test('i18n Live Switch: Changing VI -> EN updates Users, IP Logs, and VietQR tables cleanly', () => {
  const env = createEnv('vi');
  env.admin.renderAdminUsersTable([
    {
      id: 1,
      email: 'pro@example.com',
      full_name: 'Pro User',
      role: 'pro',
      is_active: true,
      document_count: 5,
      last_ip: null,
      created_at: '2026-11-01T00:00:00Z',
    },
  ]);
  env.admin.renderAdminAccessLogs({
    unique_ips_24h: 2,
    multi_ip_users_count: 0,
    page: 1,
    total_pages: 1,
    total_count: 1,
    items: [
      {
        user_email: 'pro@example.com',
        user_name: 'Pro User',
        ip_address: '1.2.3.4',
        device_summary: 'Chrome / Linux',
        action: 'login',
        created_at: '2026-11-26T00:00:00Z',
      },
    ],
  });
  env.admin.renderAdminTransactions({
    total_revenue_display: '49.000đ',
    pending_count: 1,
    page: 1,
    total_pages: 1,
    total_count: 2,
    items: [
      {
        transaction_code: 'SUB-01',
        user_email: 'pro@example.com',
        plan_name: 'Gói Pro Hàng Năm',
        amount_display: '399.000đ',
        payment_status: 'pending',
        created_at: '2026-11-26T00:00:00Z',
      },
      {
        transaction_code: 'SUB-02',
        user_email: 'done@example.com',
        plan_name: 'Gói Pro Hàng Tháng',
        amount_display: '49.000đ',
        payment_status: 'completed',
        created_at: '2026-11-25T00:00:00Z',
      },
    ],
  });

  env.i18n.setLanguage('en');
  (env.docListeners.languageChanged || []).forEach((fn) => fn({ type: 'languageChanged', detail: { lang: 'en' } }));

  assert(env.elements.adminUsersTableBody.innerHTML.includes('Not recorded'), 'Users table must re-render in English');
  assert(env.elements.adminUsersTableBody.innerHTML.includes('Edit Plan'), 'Role action button must switch to English');
  assert.strictEqual(env.elements.adminUniqueIps24hBadge.textContent, 'Distinct IPs (24h): 2');
  assert(env.elements.adminAccessLogsTableBody.innerHTML.includes('Login'), 'Access logs pill must switch to English');
  assert.strictEqual(env.elements.adminTxRevenueBadge.textContent, 'Revenue: 49.000đ');
  assert.strictEqual(env.elements.adminTxPendingBadge.textContent, 'Pending: 1');
  assert(env.elements.adminTxTableBody.innerHTML.includes('Pro Yearly Plan'), 'VietQR plan name must localize to English');
  assert(env.elements.adminTxTableBody.innerHTML.includes('Complete'), 'VietQR complete button must localize to English');
  assert(env.elements.adminTxTableBody.innerHTML.includes('Processed'), 'VietQR completed transaction status must localize to Processed');

  // Verify Revenue & Billing renamed labels in EN & VI and HTML fallback
  assert.strictEqual(env.i18n.t('admin_tab_transactions'), 'Revenue & Billing');
  assert.strictEqual(env.i18n.t('admin_tx_title'), 'Revenue & VietQR Transactions');
  assert(env.i18n.t('admin_tx_subtitle').includes('Pro / Ultra'), 'EN subtitle must cover Pro / Ultra');
  assert(env.i18n.t('admin_tx_empty_desc').includes('Pro / Ultra'), 'EN empty state must cover Pro / Ultra');

  env.i18n.setLanguage('vi');
  assert.strictEqual(env.i18n.t('admin_tab_transactions'), 'Doanh thu & Giao dịch');
  assert.strictEqual(env.i18n.t('admin_tx_title'), 'Quản lý Doanh thu & Giao dịch (VietQR)');
  assert(env.i18n.t('admin_tx_subtitle').includes('Pro / Ultra'), 'VI subtitle must cover Pro / Ultra');
  assert(env.i18n.t('admin_tx_empty_desc').includes('Pro / Ultra'), 'VI empty state must cover Pro / Ultra');
  assert(htmlSource.includes('data-i18n="admin_tab_transactions">Doanh thu &amp; Giao dịch</span>'), 'HTML sidebar fallback must use Doanh thu & Giao dịch');
  assert(htmlSource.includes('data-i18n="admin_tx_title">Quản lý Doanh thu &amp; Giao dịch (VietQR)</h3>'), 'HTML title fallback must use Quản lý Doanh thu & Giao dịch (VietQR)');
});

test('Traffic Graphs: Renders 14-day Total Visits & Distinct-IP Unique Visitors SVG series and i18n labels', () => {
  const env = createEnv('vi');
  const dailySeries = Array.from({ length: 14 }, (_, idx) => {
    const day = String(idx + 10).padStart(2, '0');
    return {
      date: `2026-11-${day}`,
      total_visits: idx === 13 ? 7 : idx % 3,
      unique_visitors: idx === 13 ? 3 : (idx % 3 > 0 ? 1 : 0),
    };
  });

  env.admin.renderAdminAccessLogs({
    unique_ips_24h: 3,
    multi_ip_users_count: 0,
    page: 1,
    total_pages: 1,
    total_count: 1,
    traffic: {
      window_days: 14,
      total_visits: 19,
      unique_visitors: 4,
      daily: dailySeries,
    },
    items: [],
  });

  assert.strictEqual(env.elements.adminTrafficTotalCount.textContent, '19 Lượt truy cập');
  assert.strictEqual(env.elements.adminTrafficUniqueCount.textContent, '4 IP khác nhau');
  assert.strictEqual(env.i18n.t('admin_traffic_unique_title'), 'Tổng số lượng khách truy cập');
  assert.strictEqual(env.i18n.t('admin_traffic_unique_yaxis'), 'Số IP');
  assert.strictEqual(env.i18n.t('admin_traffic_unique_series'), 'Khách');

  const totalSvg = env.elements.adminTrafficTotalSvg.innerHTML;
  const uniqueSvg = env.elements.adminTrafficUniqueSvg.innerHTML;
  assert(totalSvg.includes('class="traffic-line-path"'), 'Total visits SVG must render polyline path');
  assert(uniqueSvg.includes('class="traffic-line-path"'), 'Unique IP SVG must render polyline path');
  assert.strictEqual((uniqueSvg.match(/class="traffic-hit-zone"/g) || []).length, 14, 'Unique IP graph must render 14 interactive day zones');
  assert(uniqueSvg.includes('23/11'), 'Vietnamese locale must render DD/MM date ticks');

  env.i18n.setLanguage('en');
  (env.docListeners.languageChanged || []).forEach((fn) => fn({ type: 'languageChanged', detail: { lang: 'en' } }));

  assert.strictEqual(env.elements.adminTrafficTotalCount.textContent, '19 Visits');
  assert.strictEqual(env.elements.adminTrafficUniqueCount.textContent, '4 Distinct IPs');
  assert(env.elements.adminTrafficUniqueSvg.innerHTML.includes('11/23'), 'English locale must switch date ticks to MM/DD');

  // Fallback aggregation when backend omits `traffic`
  const nowIso = new Date().toISOString();
  env.admin.renderAdminAccessTraffic({
    items: [
      { ip_address: '10.0.0.1', created_at: nowIso },
      { ip_address: '10.0.0.1', created_at: nowIso },
      { ip_address: '10.0.0.2', created_at: nowIso },
    ],
  });
  assert.strictEqual(env.elements.adminTrafficTotalCount.textContent, '3 Visits');
  assert.strictEqual(env.elements.adminTrafficUniqueCount.textContent, '2 Distinct IPs');
});

test('Confirm Modal: Custom confirm button text for transaction approval and rejection', () => {
  const env = createEnv('vi');
  const proceedBtn = env.elements.btnProceedAdminConfirm;

  // 1. Transaction Approve
  env.admin.openConfirmModal({
    title: 'Hoàn tất xử lý giao dịch',
    desc: 'Xác nhận hoàn tất xử lý giao dịch?',
    email: 'user@example.com',
    actionType: 'warning',
    confirmBtnText: 'Hoàn tất',
    onConfirm: async () => {},
  });
  assert.strictEqual(proceedBtn.textContent, 'Hoàn tất', 'Approve modal confirm button must be Hoàn tất');

  // 2. Transaction Reject
  env.admin.openConfirmModal({
    title: 'Từ chối giao dịch thanh toán',
    desc: 'Bạn có chắc muốn từ chối giao dịch?',
    email: 'user@example.com',
    actionType: 'danger',
    confirmBtnText: 'Từ chối giao dịch',
    onConfirm: async () => {},
  });
  assert.strictEqual(proceedBtn.textContent, 'Từ chối giao dịch', 'Reject modal confirm button must be Từ chối giao dịch');

  // 3. Lock user default fallback
  env.admin.openConfirmModal({
    title: 'Khóa tài khoản',
    desc: 'Khóa tài khoản này?',
    email: 'user@example.com',
    actionType: 'danger',
    onConfirm: async () => {},
  });
  assert.strictEqual(proceedBtn.textContent, 'Khóa tài khoản này', 'Lock account modal should fall back to default lock button');
});

async function runAsyncTest(name, fn) {
  total++;
  try {
    await fn();
    console.log(`[PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`[FAIL] ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

test('Admin Feedback HTML & CSS: Tab, summary pills, filters, table, modal, nowrap, and theme color rules', () => {
  assert(htmlSource.includes('id="sideNavAdminFeedbacks"'), 'Missing #sideNavAdminFeedbacks in index.html');
  assert(htmlSource.includes('id="adminTabPendingFbBadge"'), 'Missing #adminTabPendingFbBadge in index.html');
  assert(htmlSource.includes('id="adminTabFeedbacks"'), 'Missing #adminTabFeedbacks in index.html');
  assert(htmlSource.includes('id="adminFbTable"'), 'Missing #adminFbTable in index.html');
  assert(htmlSource.includes('id="adminFeedbackDetailModal"'), 'Missing #adminFeedbackDetailModal in index.html');
  assert(
    htmlSource.includes('class="btn btn-gradient" id="btnSaveAdminFbStatus"'),
    '#btnSaveAdminFbStatus must use PDF-Lingua primary CTA class btn-gradient'
  );

  ['.fb-summary-pill {', '.fb-topic-pill {', '.fb-status-pill {', '.btn-fb-detail {'].forEach((sel) => {
    const idx = componentsCssSource.indexOf(sel);
    assert(idx !== -1, `Missing CSS selector ${sel}`);
    const block = componentsCssSource.slice(idx, componentsCssSource.indexOf('}', idx));
    assert(block.includes('white-space: nowrap'), `${sel} must enforce single-line nowrap`);
  });
  assert(componentsCssSource.includes('.admin-fb-meta-grid'), 'Missing .admin-fb-meta-grid in CSS');

  const fbCssStart = componentsCssSource.indexOf('.admin-fb-card {');
  const fbCssEnd = componentsCssSource.indexOf('.btn-tx-approve:focus-visible');
  assert(fbCssStart !== -1 && fbCssEnd > fbCssStart, 'Unable to isolate Admin Feedback CSS section');
  const fbCssBlock = componentsCssSource.slice(fbCssStart, fbCssEnd);

  ['#6366F1', '#4338CA', '#EEF2FF', '#C7D2FE', '#3730A3', '#4F46E5'].forEach((offThemeHex) => {
    assert(
      !fbCssBlock.toUpperCase().includes(offThemeHex),
      `Admin Feedback CSS must not contain off-theme indigo/violet color ${offThemeHex}`
    );
  });
  ['#E5322D', '#FFF1F0', '#C9201C', '#EFF6FF', '#1D4ED8', '#FFFBEB', '#B45309', '#ECFDF5', '#047857'].forEach((themeHex) => {
    assert(
      fbCssBlock.toUpperCase().includes(themeHex),
      `Admin Feedback CSS must include PDF-Lingua theme token ${themeHex}`
    );
  });
});

test('Admin Feedback Rendering: Summary badges, Guest/Role pills, XSS escaping, empty state, and VI->EN live switch', () => {
  const env = createEnv('vi');

  // 1. Empty state check
  env.admin.renderAdminFeedbacks({
    items: [],
    total_count: 0,
    page: 1,
    total_pages: 1,
    pending_count: 0,
    in_progress_count: 0,
    resolved_count: 0,
    rejected_count: 0,
  });
  assert.strictEqual(env.elements.adminFbTable.style.display, 'none');
  assert.strictEqual(env.elements.adminFbTableEmpty.style.display, 'block');
  assert.strictEqual(env.elements.adminTabPendingFbBadge.style.display, 'none');
  assert.strictEqual(env.elements.adminFbEmptyTitle.textContent, 'Chưa có phản hồi hoặc báo cáo lỗi nào');

  // 2. Populated list with XSS payload, Guest vs Pro sender, notes indicator
  env.admin.renderAdminFeedbacks({
    page: 1,
    total_pages: 2,
    total_count: 12,
    pending_count: 3,
    in_progress_count: 2,
    resolved_count: 6,
    rejected_count: 1,
    items: [
      {
        id: 40,
        user_id: 7,
        user_role: 'ultra',
        name: 'Người Dùng Ultra',
        email: 'ultra@example.com',
        topic: 'support',
        message_preview: 'Kiểm tra hiển thị nhãn gói Ultra trong bảng phản hồi.',
        status: 'pending',
        has_admin_notes: false,
        created_at: '2026-11-29T05:30:00Z',
      },
      {
        id: 41,
        user_id: 11,
        user_role: 'pro',
        name: 'Trần Thị Pro <img src=x onerror=alert(1)>',
        email: 'pro@example.com',
        topic: 'bug',
        message_preview: 'Lỗi OCR chữ mờ <script>evil()</script> ở trang 9...',
        status: 'in_progress',
        has_admin_notes: true,
        created_at: '2026-11-29T06:00:00Z',
      },
      {
        id: 42,
        user_id: null,
        user_role: null,
        name: 'Khách Góp Ý',
        email: 'guest@example.org',
        topic: 'feature',
        message_preview: 'Đề xuất bổ sung xuất song ngữ theo chương.',
        status: 'pending',
        has_admin_notes: false,
        created_at: '2026-11-29T07:00:00Z',
      },
      {
        id: 43,
        user_id: 5,
        user_role: 'free',
        name: 'Người Dùng Free',
        email: 'free@example.com',
        topic: 'other',
        message_preview: 'Phản hồi từ tài khoản gói miễn phí.',
        status: 'resolved',
        has_admin_notes: false,
        created_at: '2026-11-29T07:30:00Z',
      },
    ],
  });

  assert.strictEqual(env.elements.adminFbPendingBadge.textContent, 'Chờ xử lý: 3');
  assert.strictEqual(env.elements.adminFbInProgressBadge.textContent, 'Đang xử lý: 2');
  assert.strictEqual(env.elements.adminFbResolvedBadge.textContent, 'Đã giải quyết: 6');
  assert.strictEqual(env.elements.adminFbTotalBadge.textContent, '12 phản hồi');
  assert.strictEqual(env.elements.adminTabPendingFbBadge.textContent, '3');
  assert.strictEqual(env.elements.adminTabPendingFbBadge.style.display, 'inline-flex');
  assert.strictEqual(env.elements.adminFbPaginationInfo.textContent, 'Trang 1 / 2 (Tổng 12 phản hồi)');
  assert.strictEqual(env.elements.btnAdminFbPrevPage.disabled, true);
  assert.strictEqual(env.elements.btnAdminFbNextPage.disabled, false);

  const html = env.elements.adminFbTableBody.innerHTML;
  assert(html.includes('&lt;img src=x onerror=alert(1)&gt;'), 'Must escape XSS in sender name');
  assert(html.includes('&lt;script&gt;evil()&lt;/script&gt;'), 'Must escape XSS in message_preview');
  assert(
    html.includes('<span class="role-badge ultra">ULTRA</span>'),
    'Authenticated Ultra user must render Ultra badge instead of falling back to Free'
  );
  assert(html.includes('<span class="role-badge pro">PRO</span>'), 'Authenticated Pro user must render Pro badge');
  assert(
    html.includes('<span class="role-badge free">Người dùng Free</span>'),
    'Authenticated Free user must preserve Free badge'
  );
  assert(html.includes('fb-guest-badge') && html.includes('Khách'), 'Guest feedback must render Guest badge');
  assert(html.includes('fb-topic-pill bug') && html.includes('Báo lỗi OCR / Dịch'), 'Bug topic pill must render');
  assert(html.includes('fb-status-pill in_progress') && html.includes('Đang xử lý'), 'In-progress status pill must render');
  assert(html.includes('fb-notes-tag') && html.includes('Ghi chú'), 'Admin notes indicator must render when has_admin_notes=true');

  // Verify detail modal also renders ULTRA consistently for Ultra senders
  env.admin.renderFeedbackDetailModal({
    id: 40,
    user_id: 7,
    user_email: 'ultra@example.com',
    user_role: 'ultra',
    name: 'Người Dùng Ultra',
    email: 'ultra@example.com',
    topic: 'support',
    message: 'Kiểm tra hiển thị nhãn gói Ultra trong modal chi tiết.',
    status: 'pending',
    admin_notes: null,
    created_at: '2026-11-29T05:30:00Z',
    updated_at: '2026-11-29T05:30:00Z',
  });
  assert(
    env.elements.fbDetailAccountMeta.textContent.includes('ultra@example.com') &&
      env.elements.fbDetailAccountMeta.textContent.includes('(ULTRA)'),
    'Detail modal must display ULTRA role consistently with feedback list'
  );

  // 3. Switch tab to feedbacks and verify panel switching
  env.admin.switchAdminTab('feedbacks');
  assert.strictEqual(env.elements.adminTabFeedbacks.style.display, 'block');
  assert.strictEqual(env.elements.adminTabOverview.style.display, 'none');
  assert.strictEqual(env.elements.sideNavAdminFeedbacks.classList.contains('active'), true);

  // 4. Live switch VI -> EN
  env.i18n.setLanguage('en');
  (env.docListeners.languageChanged || []).forEach((fn) => fn({ type: 'languageChanged', detail: { lang: 'en' } }));

  assert.strictEqual(env.elements.adminFbPendingBadge.textContent, 'Pending: 3');
  assert.strictEqual(env.elements.adminFbInProgressBadge.textContent, 'In Progress: 2');
  assert.strictEqual(env.elements.adminFbResolvedBadge.textContent, 'Resolved: 6');
  assert.strictEqual(env.elements.adminFbTotalBadge.textContent, '12 feedbacks');
  const enHtml = env.elements.adminFbTableBody.innerHTML;
  assert(enHtml.includes('<span class="role-badge ultra">ULTRA</span>'), 'Ultra badge must remain ULTRA in English');
  assert(enHtml.includes('<span class="role-badge free">Free User</span>'), 'Free badge must localize to English');
  assert(enHtml.includes('OCR / Translation Bug'), 'Topic pill must localize to English');
  assert(enHtml.includes('In Progress'), 'Status pill must localize to English');
  assert(enHtml.includes('Guest'), 'Guest badge must localize to English');
  assert(enHtml.includes('Details'), 'Detail button must localize to English');
});

(async () => {
  await runAsyncTest('Admin Feedback API Integration: Search, Topic/Status filters, Detail Modal, and PATCH status update', async () => {
    const env = createEnv('vi');
    const requests = [];

    env.sandbox.fetch = async (url, init) => {
      requests.push({ url, init });
      if (url.includes('/api/admin/feedbacks/55/status') && init.method === 'PATCH') {
        const body = JSON.parse(init.body);
        return {
          status: 200,
          ok: true,
          json: async () => ({
            success: true,
            data: {
              id: 55,
              user_id: 11,
              user_email: 'member@example.com',
              user_role: 'pro',
              name: 'Lê Minh',
              email: 'leminh@example.com',
              topic: 'bug',
              message: 'Nội dung chi tiết lỗi xuất file song ngữ.',
              status: body.status,
              admin_notes: body.admin_notes,
              created_at: '2026-11-29T08:00:00Z',
              updated_at: '2026-11-29T09:00:00Z',
            },
          }),
        };
      }
      if (url.endsWith('/api/admin/feedbacks/55') && init.method === 'GET') {
        return {
          status: 200,
          ok: true,
          json: async () => ({
            success: true,
            data: {
              id: 55,
              user_id: 11,
              user_email: 'member@example.com',
              user_role: 'pro',
              name: 'Lê Minh',
              email: 'leminh@example.com',
              topic: 'bug',
              message: 'Nội dung chi tiết lỗi xuất file song ngữ.',
              status: 'pending',
              admin_notes: null,
              created_at: '2026-11-29T08:00:00Z',
              updated_at: '2026-11-29T08:00:00Z',
            },
          }),
        };
      }
      return {
        status: 200,
        ok: true,
        json: async () => ({
          success: true,
          data: {
            items: [
              {
                id: 55,
                user_id: 11,
                user_role: 'pro',
                name: 'Lê Minh',
                email: 'leminh@example.com',
                topic: 'bug',
                message_preview: 'Nội dung chi tiết lỗi xuất file song ngữ.',
                status: 'resolved',
                has_admin_notes: true,
                created_at: '2026-11-29T08:00:00Z',
              },
            ],
            total_count: 1,
            page: 1,
            total_pages: 1,
            pending_count: 0,
            in_progress_count: 0,
            resolved_count: 1,
            rejected_count: 0,
          },
        }),
      };
    };

    // 1. Trigger filter & search changes and verify query string + Authorization header
    env.elements.adminFbTopicFilter.value = 'bug';
    env.elements.adminFbTopicFilter.listeners['change'][0]({ target: env.elements.adminFbTopicFilter });
    env.elements.adminFbStatusFilter.value = 'pending';
    env.elements.adminFbStatusFilter.listeners['change'][0]({ target: env.elements.adminFbStatusFilter });
    env.elements.adminFbSearchInput.value = 'song ngữ';
    env.elements.adminFbSearchInput.listeners['input'][0]({ target: env.elements.adminFbSearchInput });

    const lastListCall = requests[requests.length - 1];
    assert(lastListCall.url.includes('/api/admin/feedbacks?'), 'Must query /api/admin/feedbacks');
    assert(lastListCall.url.includes('topic=bug'), 'Must include topic=bug query parameter');
    assert(lastListCall.url.includes('status=pending'), 'Must include status=pending query parameter');
    assert(lastListCall.url.includes('search=song+ng%E1%BB%AF'), 'Must include encoded search keyword');
    assert.strictEqual(lastListCall.init.headers.Authorization, 'Bearer admin_token_xyz');

    // 2. Open detail modal for #55
    const opened = await env.admin.openFeedbackDetailModal(55);
    assert.strictEqual(opened, true);
    assert.strictEqual(env.elements.adminFeedbackDetailModal.style.display, 'flex');
    assert.strictEqual(env.elements.fbModalIdBadge.textContent, '#55');
    assert.strictEqual(env.elements.fbDetailSenderName.textContent, 'Lê Minh');
    assert.strictEqual(env.elements.fbDetailMessage.textContent, 'Nội dung chi tiết lỗi xuất file song ngữ.');
    assert(env.elements.fbDetailAccountMeta.textContent.includes('member@example.com'));
    assert.strictEqual(env.elements.fbDetailStatusSelect.value, 'pending');

    // 3. Update status -> resolved with internal admin notes
    env.elements.fbDetailStatusSelect.value = 'resolved';
    env.elements.fbDetailAdminNotes.value = 'Đã khắc phục bộ định dạng bảng song ngữ.';
    const saved = await env.admin.saveFeedbackStatusUpdate({ preventDefault: () => {} });
    assert.strictEqual(saved, true);

    const patchCall = requests.find((r) => r.init.method === 'PATCH');
    assert(patchCall, 'Expected PATCH request to /api/admin/feedbacks/55/status');
    assert.deepStrictEqual(JSON.parse(patchCall.init.body), {
      status: 'resolved',
      admin_notes: 'Đã khắc phục bộ định dạng bảng song ngữ.',
    });
    assert.strictEqual(env.elements.adminFeedbackDetailModal.style.display, 'none', 'Modal closes after successful save');
    assert(env.toasts.some((t) => t.type === 'success'), 'Must display success toast on status update');
    assert.strictEqual(env.elements.adminTabPendingFbBadge.style.display, 'none', 'Pending badge hides when pending_count drops to 0');
  });

  await runAsyncTest('Admin Feedback Auth & Error Handling: Non-admin blocked, 403 closes view, and 500 PATCH preserves notes', async () => {
    const env = createEnv('vi');

    // 1. Non-admin stored user cannot open feedback detail modal
    env.store.pdfl_user = JSON.stringify({ id: 2, email: 'free@example.com', role: 'free' });
    const blocked = await env.admin.openFeedbackDetailModal(55);
    assert.strictEqual(blocked, false);
    assert(env.toasts.some((t) => t.type === 'error'));

    // Restore admin role
    env.store.pdfl_user = JSON.stringify({ id: 9, email: 'admin@gmail.com', role: 'admin' });
    env.elements.adminSection.style.display = 'block';

    // 2. Open modal then simulate 500 error on PATCH -> modal stays open and preserves typed notes
    env.sandbox.fetch = async (url, init) => {
      if (init.method === 'GET') {
        return {
          status: 200,
          ok: true,
          json: async () => ({
            success: true,
            data: {
              id: 77,
              user_id: null,
              name: 'Khách',
              email: 'guest@example.com',
              topic: 'support',
              message: 'Cần hỗ trợ hướng dẫn sử dụng.',
              status: 'pending',
              admin_notes: null,
              created_at: '2026-11-29T08:00:00Z',
              updated_at: '2026-11-29T08:00:00Z',
            },
          }),
        };
      }
      return {
        status: 500,
        ok: false,
        json: async () => ({
          success: false,
          error_code: 'DATABASE_ERROR',
          message: 'Lỗi cơ sở dữ liệu khi cập nhật trạng thái phản hồi.',
        }),
      };
    };

    await env.admin.openFeedbackDetailModal(77);
    assert.strictEqual(env.elements.fbDetailAccountMeta.textContent, 'Khách vãng lai (Chưa đăng nhập)');
    env.elements.fbDetailStatusSelect.value = 'in_progress';
    env.elements.fbDetailAdminNotes.value = 'Ghi chú quan trọng không được mất khi lỗi';

    const saveFailed = await env.admin.saveFeedbackStatusUpdate({ preventDefault: () => {} });
    assert.strictEqual(saveFailed, false);
    assert.strictEqual(env.elements.adminFeedbackDetailModal.style.display, 'flex', 'Modal must remain open on PATCH error');
    assert.strictEqual(env.elements.fbDetailAdminNotes.value, 'Ghi chú quan trọng không được mất khi lỗi');
    assert(env.elements.fbDetailModalAlert.classList.contains('alert-error') || env.elements.fbDetailModalAlert.className.includes('alert-error'));

    // Escape key closes modal when idle
    (env.docListeners.keydown || []).forEach((fn) => fn({ key: 'Escape' }));
    assert.strictEqual(env.elements.adminFeedbackDetailModal.style.display, 'none');

    // 3. 403 Forbidden on list fetch closes Admin Console
    env.sandbox.fetch = async () => ({
      status: 403,
      ok: false,
      json: async () => ({ success: false, error_code: 'FORBIDDEN', message: 'Forbidden' }),
    });
    await env.admin.fetchAdminFeedbacks(1);
    assert.strictEqual(env.elements.adminSection.style.display, 'none', 'Admin section closes on 403 response');
  });

  await runAsyncTest('End-to-End Frontend Flow: Contact form submit (Guest & Auth) -> shared store -> Admin Console moderation', async () => {
    const appJsSource = fs.readFileSync(path.resolve(__dirname, '../js/app.js'), 'utf8');
    const welcomeJsSource = fs.readFileSync(path.resolve(__dirname, '../js/welcome.js'), 'utf8');

    // Shared in-memory backend store simulating exact FastAPI contract
    const feedbackStore = [];
    let nextId = 1;

    function buildSharedBackendFetch(userDirectory) {
      return async (url, init = {}) => {
        const method = (init.method || 'GET').toUpperCase();
        const authHeader = (init.headers && (init.headers.Authorization || init.headers.authorization)) || '';
        const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
        const caller = token && userDirectory[token] ? userDirectory[token] : null;

        if (url.endsWith('/api/process/feedback') && method === 'POST') {
          const payload = JSON.parse(init.body || '{}');
          const rec = {
            id: nextId++,
            user_id: caller ? caller.id : null,
            user_email: caller ? caller.email : null,
            user_role: caller ? caller.role : null,
            name: payload.name,
            email: payload.email.toLowerCase(),
            topic: payload.topic,
            message: payload.message,
            status: 'pending',
            admin_notes: null,
            created_at: '2026-11-29T10:00:00Z',
            updated_at: '2026-11-29T10:00:00Z',
          };
          feedbackStore.unshift(rec);
          return {
            ok: true,
            status: 200,
            json: async () => ({ success: true, data: rec }),
          };
        }

        if (url.includes('/api/admin/feedbacks')) {
          if (!caller) return { ok: false, status: 401, json: async () => ({ success: false, error_code: 'NOT_AUTHENTICATED' }) };
          if (caller.role !== 'admin') return { ok: false, status: 403, json: async () => ({ success: false, error_code: 'FORBIDDEN' }) };

          const statusMatch = url.match(/\/api\/admin\/feedbacks\/(\d+)\/status$/);
          if (statusMatch && method === 'PATCH') {
            const id = parseInt(statusMatch[1], 10);
            const target = feedbackStore.find((f) => f.id === id);
            const body = JSON.parse(init.body || '{}');
            target.status = body.status;
            target.admin_notes = body.admin_notes ? body.admin_notes.trim() : null;
            return { ok: true, status: 200, json: async () => ({ success: true, data: target }) };
          }

          const detailMatch = url.match(/\/api\/admin\/feedbacks\/(\d+)$/);
          if (detailMatch && method === 'GET') {
            const id = parseInt(detailMatch[1], 10);
            const target = feedbackStore.find((f) => f.id === id);
            return { ok: true, status: 200, json: async () => ({ success: true, data: target }) };
          }

          const counts = { pending: 0, in_progress: 0, resolved: 0, rejected: 0 };
          feedbackStore.forEach((f) => { counts[f.status] = (counts[f.status] || 0) + 1; });
          const items = feedbackStore.map((f) => ({
            id: f.id,
            user_id: f.user_id,
            user_role: f.user_role,
            name: f.name,
            email: f.email,
            topic: f.topic,
            message_preview: f.message.slice(0, 140),
            status: f.status,
            has_admin_notes: Boolean(f.admin_notes),
            created_at: f.created_at,
            updated_at: f.updated_at,
          }));
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              data: {
                items,
                total_count: items.length,
                page: 1,
                limit: 10,
                total_pages: 1,
                pending_count: counts.pending,
                in_progress_count: counts.in_progress,
                resolved_count: counts.resolved,
                rejected_count: counts.rejected,
              },
            }),
          };
        }

        return { ok: true, status: 200, json: async () => ({ success: true, data: {} }) };
      };
    }

    const usersByToken = {
      pro_tok_1: { id: 21, email: 'pro_member@example.com', full_name: 'Nguyễn Pro', role: 'pro' },
      admin_token_xyz: { id: 9, email: 'admin@gmail.com', full_name: 'Admin', role: 'admin' },
    };
    const sharedFetch = buildSharedBackendFetch(usersByToken);

    // 1. Guest submits from Welcome page (rapid double submit creates strictly 1 record)
    const wlEls = {
      legalModalOverlay: new MockElement('legalModalOverlay'),
      feedbackForm: new MockElement('feedbackForm', 'form'),
      feedbackName: new MockElement('feedbackName', 'input'),
      feedbackEmail: new MockElement('feedbackEmail', 'input'),
      feedbackTopic: new MockElement('feedbackTopic', 'select'),
      feedbackMessage: new MockElement('feedbackMessage', 'textarea'),
      feedbackFormAlert: new MockElement('feedbackFormAlert'),
      btnSubmitFeedback: new MockElement('btnSubmitFeedback', 'button'),
      toastContainer: new MockElement('toastContainer'),
    };
    wlEls.legalModalOverlay.querySelector = () => null;
    wlEls.feedbackForm.reset = () => { wlEls.feedbackMessage.value = ''; };
    const wlDoc = {
      readyState: 'complete',
      documentElement: new MockElement('html'),
      body: new MockElement('body'),
      addEventListener: () => {},
      getElementById: (id) => wlEls[id] || null,
      querySelectorAll: () => [],
      createElement: (tag) => new MockElement('', tag),
    };
    const wlWin = {
      location: { protocol: 'http:', port: '8000', hostname: 'localhost' },
      innerWidth: 1280,
      scrollY: 0,
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      addEventListener: () => {},
      matchMedia: () => ({ matches: true }),
      document: wlDoc,
    };
    vm.runInNewContext(welcomeJsSource, vm.createContext({
      window: wlWin,
      document: wlDoc,
      localStorage: wlWin.localStorage,
      sessionStorage: wlWin.sessionStorage,
      navigator: {},
      fetch: sharedFetch,
      console,
      setTimeout: (fn) => fn(),
      clearTimeout: () => {},
    }));

    wlEls.feedbackName.value = 'Khách Welcome';
    wlEls.feedbackEmail.value = 'welcome_guest@example.org';
    wlEls.feedbackTopic.value = 'support';
    wlEls.feedbackMessage.value = 'Hỏi thông tin hỗ trợ định dạng bảng học thuật.';
    await Promise.all([
      wlWin.pdfLinguaFeedback.submitFeedbackForm({ preventDefault: () => {} }),
      wlWin.pdfLinguaFeedback.submitFeedbackForm({ preventDefault: () => {} }),
    ]);
    assert.strictEqual(feedbackStore.length, 1, 'Double click must only store 1 guest feedback');
    assert.strictEqual(feedbackStore[0].user_id, null);

    // 2. Logged-in Pro user submits bug report with HTML tag from index.html (app.js)
    const appStore = {
      pdfl_token: 'pro_tok_1',
      pdfl_user: JSON.stringify(usersByToken.pro_tok_1),
    };
    const appEls = {
      legalModalOverlay: new MockElement('legalModalOverlay'),
      feedbackForm: new MockElement('feedbackForm', 'form'),
      feedbackName: new MockElement('feedbackName', 'input'),
      feedbackEmail: new MockElement('feedbackEmail', 'input'),
      feedbackTopic: new MockElement('feedbackTopic', 'select'),
      feedbackMessage: new MockElement('feedbackMessage', 'textarea'),
      feedbackFormAlert: new MockElement('feedbackFormAlert'),
      btnSubmitFeedback: new MockElement('btnSubmitFeedback', 'button'),
    };
    appEls.legalModalOverlay.querySelector = () => null;
    appEls.legalModalOverlay.querySelectorAll = () => [];
    appEls.feedbackForm.reset = () => { appEls.feedbackMessage.value = ''; };
    const appListeners = {};
    const appDoc = {
      documentElement: new MockElement('html'),
      body: new MockElement('body'),
      addEventListener: (ev, fn) => { (appListeners[ev] = appListeners[ev] || []).push(fn); },
      getElementById: (id) => appEls[id] || null,
      querySelectorAll: () => [],
    };
    const appStorage = { getItem: (k) => appStore[k] || null, setItem: () => {}, removeItem: () => {} };
    const appWin = {
      location: { protocol: 'http:', port: '8000', hostname: 'localhost' },
      localStorage: appStorage,
      sessionStorage: { getItem: () => null },
      showToast: () => {},
      addEventListener: () => {},
      document: appDoc,
    };
    vm.runInNewContext(appJsSource, vm.createContext({
      window: appWin,
      document: appDoc,
      localStorage: appStorage,
      sessionStorage: appWin.sessionStorage,
      fetch: sharedFetch,
      console,
      setTimeout: (fn) => fn(),
      clearTimeout: () => {},
    }));
    (appListeners.DOMContentLoaded || []).forEach((fn) => fn());

    assert.strictEqual(appEls.feedbackName.value, 'Nguyễn Pro', 'Must auto-prefill Pro user name');
    assert.strictEqual(appEls.feedbackEmail.value, 'pro_member@example.com', 'Must auto-prefill Pro user email');
    appEls.feedbackTopic.value = 'bug';
    appEls.feedbackMessage.value = 'Lỗi thẻ <b>đậm</b> không khớp vị trí.';
    await appWin.pdfLinguaFeedback.submitFeedbackForm({ preventDefault: () => {} });
    assert.strictEqual(feedbackStore.length, 2);
    assert.strictEqual(feedbackStore[0].user_id, 21);

    // 3. Admin loads Feedback Console, inspects Pro user's bug report, and marks it resolved
    const adminEnv = createEnv('vi');
    adminEnv.sandbox.fetch = sharedFetch;
    await adminEnv.admin.fetchAdminFeedbacks(1);

    assert.strictEqual(adminEnv.elements.adminFbPendingBadge.textContent, 'Chờ xử lý: 2');
    assert(adminEnv.elements.adminFbTableBody.innerHTML.includes('&lt;b&gt;đậm&lt;/b&gt;'), 'Admin table must escape HTML tags');
    assert(adminEnv.elements.adminFbTableBody.innerHTML.includes('role-badge pro'));
    assert(adminEnv.elements.adminFbTableBody.innerHTML.includes('fb-guest-badge'));

    await adminEnv.admin.openFeedbackDetailModal(feedbackStore[0].id);
    assert.strictEqual(adminEnv.elements.fbDetailMessage.textContent, 'Lỗi thẻ <b>đậm</b> không khớp vị trí.');
    adminEnv.elements.fbDetailStatusSelect.value = 'resolved';
    adminEnv.elements.fbDetailAdminNotes.value = 'Đã đồng bộ thẻ định dạng in đậm.';
    await adminEnv.admin.saveFeedbackStatusUpdate({ preventDefault: () => {} });

    assert.strictEqual(adminEnv.elements.adminFbPendingBadge.textContent, 'Chờ xử lý: 1');
    assert.strictEqual(adminEnv.elements.adminFbResolvedBadge.textContent, 'Đã giải quyết: 1');
  });

  console.log('\n================================================================');
  console.log(`SUMMARY: ${passed}/${total} tests passed (${total - passed} failed).`);
  console.log('================================================================');
})();
