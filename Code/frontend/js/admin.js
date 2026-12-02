/**
 * PDF-Lingua Admin Console Controller
 * --------------------------------------------
 * Handles:
 * - System Overview Statistics loading & card rendering
 * - User directory listing, real-time search, filtering, and pagination
 * - Account locking and unlocking lifecycle with immediate feedback
 * - High-impact action confirmation modal before dangerous operations
 */

(function () {
  'use strict';

  const API_BASE_URL = (window.location.protocol === 'file:' || (window.location.port && window.location.port !== '8000'))
    ? 'http://127.0.0.1:8000'
    : '';

  // ── State Management ────────────────────────────────────────────────────────
  let currentPage = 1;
  const currentLimit = 10;
  let currentSearch = '';
  let currentRole = 'all';
  let currentStatus = 'all';
  let totalPages = 1;
  let totalCount = 0;
  let isFetching = false;
  let searchDebounceTimer = null;
  let pendingConfirmAction = null;

  // Transaction table state
  let txPage = 1;
  let txTotalPages = 1;
  let txSearch = '';
  let txStatusFilter = 'all';
  let txSearchDebounceTimer = null;

  // Tabs & Access Logs state
  let activeAdminTab = 'overview';
  let logPage = 1;
  let logTotalPages = 1;
  let logSearch = '';
  let logMultiIpOnly = false;
  let logFilterUserId = null;
  let logFilterUserEmail = '';
  let logSearchDebounceTimer = null;

  // Cached payloads for instant re-render on language change
  let lastStatsData = null;
  let lastUsersItems = null;
  let lastAccessLogsData = null;
  let lastTransactionsData = null;
  let lastPromoCodesData = null;
  let lastFeedbacksData = null;
  let lastFeedbackDetailData = null;

  // Promo codes table & modal state
  let promoPage = 1;
  let promoTotalPages = 1;
  let promoSearch = '';
  let promoStatusFilter = 'all';
  let promoPlanFilter = 'all';
  let promoSearchDebounceTimer = null;
  let editingPromoId = null;
  let isSavingPromo = false;

  // Feedback moderation table & detail modal state
  let fbPage = 1;
  let fbTotalPages = 1;
  let fbSearch = '';
  let fbTopicFilter = 'all';
  let fbStatusFilter = 'all';
  let fbSearchDebounceTimer = null;
  let activeFeedbackId = null;
  let isSavingFeedbackStatus = false;

  // ── Helper Utilities ────────────────────────────────────────────────────────
  function t(key, fallback, params) {
    if (window.i18n && typeof window.i18n.t === 'function') {
      const translated = window.i18n.t(key, params);
      if (translated && translated !== key) return translated;
    }
    let result = fallback;
    if (params && typeof params === 'object') {
      Object.keys(params).forEach((paramKey) => {
        result = result.replace(new RegExp('\\{' + paramKey + '\\}', 'g'), params[paramKey]);
      });
    }
    return result;
  }

  function getLocale() {
    const lang = (window.i18n && typeof window.i18n.getLanguage === 'function')
      ? window.i18n.getLanguage()
      : 'vi';
    return lang === 'en' ? 'en-US' : 'vi-VN';
  }
  function getStoredToken() {
    if (window.pdfLinguaAuth && typeof window.pdfLinguaAuth.getStoredToken === 'function') {
      return window.pdfLinguaAuth.getStoredToken();
    }
    try {
      return localStorage.getItem('pdfl_token') || sessionStorage.getItem('pdfl_token');
    } catch (e) {
      return null;
    }
  }

  function getCurrentUser() {
    if (window.pdfLinguaAuth && typeof window.pdfLinguaAuth.getStoredUser === 'function') {
      return window.pdfLinguaAuth.getStoredUser();
    }
    try {
      const raw = localStorage.getItem('pdfl_user') || sessionStorage.getItem('pdfl_user');
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function formatBytes(bytes) {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  function formatDate(isoString) {
    if (!isoString) return '--';
    try {
      const d = new Date(isoString);
      if (isNaN(d.getTime())) return isoString;
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      const hours = String(d.getHours()).padStart(2, '0');
      const mins = String(d.getMinutes()).padStart(2, '0');
      return `${day}/${month}/${year} ${hours}:${mins}`;
    } catch (e) {
      return isoString;
    }
  }

  function notifyUser(message, type = 'info') {
    if (typeof window.showToast === 'function') {
      try {
        window.showToast(message, type);
        return;
      } catch (e) {}
    }
    // Fallback notification
    console.log(`[Admin Alert - ${type.toUpperCase()}] ${message}`);
  }

  // ── Navigation & View Switching ─────────────────────────────────────────────
  function openAdminView(initialTab) {
    if (
      typeof window !== 'undefined' &&
      window.pdfLinguaUploadNavGuard &&
      typeof window.pdfLinguaUploadNavGuard.guardNavigation === 'function' &&
      window.pdfLinguaUploadNavGuard.guardNavigation()
    ) {
      return;
    }
    if (
      typeof window !== 'undefined' &&
      window.pdfLinguaUploadLock &&
      typeof window.pdfLinguaUploadLock.isLocked === 'function' &&
      window.pdfLinguaUploadLock.isLocked()
    ) {
      return;
    }
    const user = getCurrentUser();
    if (!user || user.role !== 'admin') {
      const msg = (window.i18n && typeof window.i18n.t === 'function')
        ? window.i18n.t('admin_forbidden_toast')
        : 'Bạn không có quyền truy cập bảng quản trị.';
      notifyUser(msg, 'error');
      return;
    }

    const heroSection = document.getElementById('heroSection');
    const workspaceSection = document.getElementById('workspaceSection');
    const documentsSection = document.getElementById('documentsSection');
    const historySection = document.getElementById('historySection');
    const pricingSection = document.getElementById('pricingSection');
    const adminSection = document.getElementById('adminSection');

    if (heroSection) heroSection.style.display = 'none';
    if (workspaceSection) workspaceSection.style.display = 'none';
    if (documentsSection) documentsSection.style.display = 'none';
    if (historySection) historySection.style.display = 'none';
    if (pricingSection) pricingSection.style.display = 'none';
    if (adminSection) {
      adminSection.style.display = 'block';
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    // Close account modal if open
    if (window.pdfLinguaAuth && typeof window.pdfLinguaAuth.closeAccountModal === 'function') {
      window.pdfLinguaAuth.closeAccountModal();
    }

    // Switch to requested tab and load fresh data
    if (initialTab) {
      switchAdminTab(initialTab);
    } else {
      switchAdminTab(activeAdminTab || 'overview');
    }
    loadAllAdminData();
  }

  function closeAdminView() {
    const adminSection = document.getElementById('adminSection');
    if (adminSection) adminSection.style.display = 'none';

    // Return to previous view: workspace if document loaded, else hero
    const workspaceSection = document.getElementById('workspaceSection');
    const heroSection = document.getElementById('heroSection');
    const docNameDisplay = document.getElementById('docNameDisplay');

    if (workspaceSection && docNameDisplay && docNameDisplay.textContent.trim() !== '') {
      workspaceSection.style.display = 'block';
    } else if (heroSection) {
      heroSection.style.display = '';
    }
  }

  // ── API Fetch: Statistics ─────────────────────────────────────────
  async function fetchAdminStats() {
    const token = getStoredToken();
    if (!token) return;

    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/stats`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Accept': 'application/json',
        },
      });

      if (res.status === 200) {
        const json = await res.json();
        const stats = json.data;
        renderAdminStats(stats);
      } else if (res.status === 401 || res.status === 403) {
        notifyUser(t('admin_session_expired_toast', 'Phiên làm việc hết hạn hoặc bạn không có quyền Admin.'), 'error');
        closeAdminView();
      }
    } catch (err) {
      console.error('[PDF-Lingua Admin] Error loading stats:', err);
      notifyUser(t('admin_stats_conn_error', 'Không thể kết nối đến máy chủ để tải số liệu thống kê.'), 'error');
    }
  }

  function renderAdminStats(stats) {
    if (!stats) return;
    lastStatsData = stats;
    const locale = getLocale();

    const freeLabel = t('common_free', 'Miễn phí');
    const adminLabel = t('common_admin', 'Quản trị');
    const activeLabel = t('admin_status_active', 'Hoạt động');
    const lockedLabel = t('admin_status_locked', 'Đã khóa');
    const bytesLabel = t('admin_bytes_label', 'byte dữ liệu');
    const extractShort = t('admin_service_extract_short', 'Trích xuất');
    const translateShort = t('admin_service_translate_short', 'Dịch thuật');
    const summarizeShort = t('admin_service_summarize', 'Tóm tắt AI');
    const chatShort = t('admin_service_chat', 'Trợ lý AI Copilot');

    // Card 1: Users
    const elTotalUsers = document.getElementById('statTotalUsers');
    const elFreeUsers = document.getElementById('statFreeUsers');
    const elProUsers = document.getElementById('statProUsers');
    const elUltraUsers = document.getElementById('statUltraUsers');
    const elAdminUsers = document.getElementById('statAdminUsers');

    const total = stats.total_users || 0;
    const freeCount = stats.free_users || 0;
    const proCount = stats.pro_users || 0;
    const ultraCount = stats.ultra_users || 0;
    const adminCount = stats.admin_users || 0;

    if (elTotalUsers) elTotalUsers.textContent = total.toLocaleString(locale);
    if (elFreeUsers) elFreeUsers.textContent = `${freeLabel}: ${freeCount}`;
    if (elProUsers) elProUsers.textContent = `Pro: ${proCount}`;
    if (elUltraUsers) elUltraUsers.textContent = `Ultra: ${ultraCount}`;
    if (elAdminUsers) elAdminUsers.textContent = `${adminLabel}: ${adminCount}`;

    // Bento Distribution Bar segments
    const segFree = document.getElementById('distSegFree');
    const segPro = document.getElementById('distSegPro');
    const segUltra = document.getElementById('distSegUltra');
    const segAdmin = document.getElementById('distSegAdmin');
    if (segFree) segFree.title = t('admin_seg_free_title', 'Tài khoản Miễn phí');
    if (segPro) segPro.title = t('admin_seg_pro_title', 'Tài khoản Pro');
    if (segUltra) segUltra.title = t('admin_seg_ultra_title', 'Tài khoản Ultra');
    if (segAdmin) segAdmin.title = t('admin_seg_admin_title', 'Tài khoản Quản trị');

    if (total > 0) {
      const freePct = Math.round((freeCount / total) * 100);
      const proPct = Math.round((proCount / total) * 100);
      const ultraPct = Math.round((ultraCount / total) * 100);
      const adminPct = Math.round((adminCount / total) * 100);

      if (segFree) segFree.style.width = `${Math.max(freePct, freeCount > 0 ? 5 : 0)}%`;
      if (segPro) segPro.style.width = `${Math.max(proPct, proCount > 0 ? 5 : 0)}%`;
      if (segUltra) segUltra.style.width = `${Math.max(ultraPct, ultraCount > 0 ? 5 : 0)}%`;
      if (segAdmin) segAdmin.style.width = `${Math.max(adminPct, adminCount > 0 ? 5 : 0)}%`;
    } else {
      if (segFree) segFree.style.width = '0%';
      if (segPro) segPro.style.width = '0%';
      if (segUltra) segUltra.style.width = '0%';
      if (segAdmin) segAdmin.style.width = '0%';
    }

    // Card 2: Account Status
    const elActiveRatio = document.getElementById('statActiveRatio');
    const elActiveUsers = document.getElementById('statActiveUsers');
    const elLockedUsers = document.getElementById('statLockedUsers');

    const active = stats.active_users || 0;
    const ratio = total > 0 ? Math.round((active / total) * 100) : 100;

    if (elActiveRatio) elActiveRatio.textContent = `${ratio}%`;
    if (elActiveUsers) elActiveUsers.textContent = `${activeLabel}: ${active}`;
    if (elLockedUsers) elLockedUsers.textContent = `${lockedLabel}: ${stats.locked_users || 0}`;

    // Card 3: Documents
    const elTotalDocs = document.getElementById('statTotalDocs');
    if (elTotalDocs) elTotalDocs.textContent = (stats.total_documents || 0).toLocaleString(locale);

    // Card 4: Storage
    const elTotalStorage = document.getElementById('statTotalStorage');
    const elStorageRaw = document.getElementById('statStorageRaw');

    const bytes = stats.total_storage_bytes || 0;
    if (elTotalStorage) elTotalStorage.textContent = formatBytes(bytes);
    if (elStorageRaw) elStorageRaw.textContent = `${bytes.toLocaleString(locale)} ${bytesLabel}`;

    // Card 5: Service Usage Breakdown
    const services = stats.services || {};
    const extractCount = Number(services.extract_count) || 0;
    const translateCount = Number(services.translate_count) || 0;
    const summarizeCount = Number(services.summarize_count) || 0;
    const chatCount = Number(services.chat_count) || 0;
    const totalActions = Number(services.total_actions) || (extractCount + translateCount + summarizeCount + chatCount);

    const elServicesTotal = document.getElementById('statServicesTotal');
    if (elServicesTotal) {
      elServicesTotal.textContent = totalActions.toLocaleString(locale);
    }

    const elExtractCount = document.getElementById('statExtractCount');
    const elTranslateCount = document.getElementById('statTranslateCount');
    const elSummarizeCount = document.getElementById('statSummarizeCount');
    const elChatCount = document.getElementById('statChatCount');

    if (elExtractCount) elExtractCount.textContent = extractCount.toLocaleString(locale);
    if (elTranslateCount) elTranslateCount.textContent = translateCount.toLocaleString(locale);
    if (elSummarizeCount) elSummarizeCount.textContent = summarizeCount.toLocaleString(locale);
    if (elChatCount) elChatCount.textContent = chatCount.toLocaleString(locale);

    const elExtractPct = document.getElementById('statExtractPct');
    const elTranslatePct = document.getElementById('statTranslatePct');
    const elSummarizePct = document.getElementById('statSummarizePct');
    const elChatPct = document.getElementById('statChatPct');

    const segExtract = document.getElementById('distSegExtract');
    const segTranslate = document.getElementById('distSegTranslate');
    const segSummarize = document.getElementById('distSegSummarize');
    const segChat = document.getElementById('distSegChat');
    const servicesProgressBar = document.getElementById('statServicesDistBar');
    const emptyHint = document.getElementById('statServicesEmptyHint');

    if (totalActions > 0) {
      const rawExtractPct = (extractCount / totalActions) * 100;
      const rawTranslatePct = (translateCount / totalActions) * 100;
      const rawSummarizePct = (summarizeCount / totalActions) * 100;
      const rawChatPct = (chatCount / totalActions) * 100;

      const extractPct = Math.round(rawExtractPct);
      const translatePct = Math.round(rawTranslatePct);
      const summarizePct = Math.round(rawSummarizePct);
      const chatPct = Math.round(rawChatPct);

      if (elExtractPct) elExtractPct.textContent = `${extractPct}%`;
      if (elTranslatePct) elTranslatePct.textContent = `${translatePct}%`;
      if (elSummarizePct) elSummarizePct.textContent = `${summarizePct}%`;
      if (elChatPct) elChatPct.textContent = `${chatPct}%`;

      if (segExtract) {
        segExtract.style.width = `${rawExtractPct}%`;
        segExtract.title = t('admin_services_tooltip', `${extractShort}: ${extractCount.toLocaleString(locale)} lượt (${extractPct}%)`, {
          name: extractShort,
          count: extractCount.toLocaleString(locale),
          pct: extractPct,
        });
      }
      if (segTranslate) {
        segTranslate.style.width = `${rawTranslatePct}%`;
        segTranslate.title = t('admin_services_tooltip', `${translateShort}: ${translateCount.toLocaleString(locale)} lượt (${translatePct}%)`, {
          name: translateShort,
          count: translateCount.toLocaleString(locale),
          pct: translatePct,
        });
      }
      if (segSummarize) {
        segSummarize.style.width = `${rawSummarizePct}%`;
        segSummarize.title = t('admin_services_tooltip', `${summarizeShort}: ${summarizeCount.toLocaleString(locale)} lượt (${summarizePct}%)`, {
          name: summarizeShort,
          count: summarizeCount.toLocaleString(locale),
          pct: summarizePct,
        });
      }
      if (segChat) {
        segChat.style.width = `${rawChatPct}%`;
        segChat.title = t('admin_services_tooltip', `${chatShort}: ${chatCount.toLocaleString(locale)} lượt (${chatPct}%)`, {
          name: chatShort,
          count: chatCount.toLocaleString(locale),
          pct: chatPct,
        });
      }

      if (servicesProgressBar) {
        servicesProgressBar.setAttribute('aria-valuenow', '100');
      }
      if (emptyHint) emptyHint.style.display = 'none';
    } else {
      if (elExtractPct) elExtractPct.textContent = '0%';
      if (elTranslatePct) elTranslatePct.textContent = '0%';
      if (elSummarizePct) elSummarizePct.textContent = '0%';
      if (elChatPct) elChatPct.textContent = '0%';

      if (segExtract) {
        segExtract.style.width = '0%';
        segExtract.title = t('admin_services_tooltip', `${extractShort}: 0 lượt (0%)`, { name: extractShort, count: 0, pct: 0 });
      }
      if (segTranslate) {
        segTranslate.style.width = '0%';
        segTranslate.title = t('admin_services_tooltip', `${translateShort}: 0 lượt (0%)`, { name: translateShort, count: 0, pct: 0 });
      }
      if (segSummarize) {
        segSummarize.style.width = '0%';
        segSummarize.title = t('admin_services_tooltip', `${summarizeShort}: 0 lượt (0%)`, { name: summarizeShort, count: 0, pct: 0 });
      }
      if (segChat) {
        segChat.style.width = '0%';
        segChat.title = t('admin_services_tooltip', `${chatShort}: 0 lượt (0%)`, { name: chatShort, count: 0, pct: 0 });
      }

      if (servicesProgressBar) {
        servicesProgressBar.setAttribute('aria-valuenow', '0');
      }
      if (emptyHint) emptyHint.style.display = 'block';
    }
  }

  function renderSkeletonRows(count = 5) {
    return Array.from({ length: count }).map(() => `
      <tr class="admin-skeleton-row">
        <td><div class="skeleton-pill" style="width: 28px; height: 16px;"></div></td>
        <td>
          <div class="user-cell-meta">
            <div class="skeleton-circle" style="width: 38px; height: 38px;"></div>
            <div style="display: flex; flex-direction: column; gap: 6px;">
              <div class="skeleton-pill" style="width: 120px; height: 14px;"></div>
              <div class="skeleton-pill" style="width: 170px; height: 12px;"></div>
            </div>
          </div>
        </td>
        <td><div class="skeleton-pill" style="width: 72px; height: 22px; border-radius: 9999px;"></div></td>
        <td><div class="skeleton-pill" style="width: 80px; height: 22px; border-radius: 9999px;"></div></td>
        <td><div class="skeleton-pill" style="width: 44px; height: 16px;"></div></td>
        <td><div class="skeleton-pill" style="width: 110px; height: 14px;"></div></td>
        <td><div class="skeleton-pill" style="width: 110px; height: 14px;"></div></td>
        <td class="text-right"><div class="skeleton-pill" style="width: 130px; height: 26px; border-radius: 6px; margin-left: auto;"></div></td>
      </tr>
    `).join('');
  }

  // ── API Fetch: User Directory ─────────────────────────────────────
  async function fetchAdminUsers(targetPage = 1) {
    if (isFetching) return;
    const token = getStoredToken();
    if (!token) return;

    isFetching = true;
    currentPage = targetPage;

    const tbody = document.getElementById('adminUsersTableBody');
    if (tbody) {
      tbody.innerHTML = renderSkeletonRows(5);
    }

    try {
      const params = new URLSearchParams({
        page: String(currentPage),
        limit: String(currentLimit),
      });

      if (currentSearch && currentSearch.trim() !== '') {
        params.append('search', currentSearch.trim());
      }
      if (currentRole && currentRole !== 'all') {
        params.append('role', currentRole);
      }
      if (currentStatus && currentStatus !== 'all') {
        params.append('is_active', currentStatus);
      }

      const res = await fetch(`${API_BASE_URL}/api/admin/users?${params.toString()}`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Accept': 'application/json',
        },
      });

      if (res.status === 200) {
        const json = await res.json();
        const data = json.data;
        totalPages = data.total_pages || 1;
        totalCount = data.total_count || 0;
        renderAdminUsersTable(data.items || []);
        renderPaginationControls();
      } else if (res.status === 401 || res.status === 403) {
        notifyUser(t('admin_session_expired_toast', 'Phiên làm việc hết hạn hoặc bạn không có quyền Admin.'), 'error');
        closeAdminView();
      } else {
        notifyUser(t('admin_load_users_failed', 'Không thể tải danh sách người dùng.'), 'error');
      }
    } catch (err) {
      console.error('[PDF-Lingua Admin] Error loading user list:', err);
      notifyUser(t('admin_load_users_conn_error', 'Lỗi kết nối khi tải danh sách người dùng.'), 'error');
    } finally {
      isFetching = false;
    }
  }

  function renderAdminUsersTable(users) {
    lastUsersItems = users || [];
    const locale = getLocale();
    const tbody = document.getElementById('adminUsersTableBody');
    const emptyState = document.getElementById('adminTableEmptyState');
    const tableEl = document.getElementById('adminUsersTable');
    const countBadge = document.getElementById('adminUsersCountBadge');

    const accountsUnit = t('admin_accounts_count_unit', 'tài khoản');
    if (countBadge) {
      countBadge.textContent = `${totalCount.toLocaleString(locale)} ${accountsUnit}`;
    }

    if (!users || users.length === 0) {
      if (tbody) tbody.innerHTML = '';
      if (emptyState) emptyState.style.display = 'block';
      if (tableEl) tableEl.style.display = 'none';
      return;
    }

    if (emptyState) emptyState.style.display = 'none';
    if (tableEl) tableEl.style.display = 'table';

    const currentAdmin = getCurrentUser();
    const currentAdminId = currentAdmin ? currentAdmin.id : -1;

    const unnamedText = t('admin_unnamed_user', 'Chưa đặt tên');
    const adminText = t('common_admin', 'Quản trị');
    const activeText = t('admin_status_active', 'Hoạt động');
    const lockedText = t('admin_status_locked', 'Đã khóa');
    const btnLockText = t('admin_btn_lock', 'Khóa');
    const btnUnlockText = t('admin_btn_unlock', 'Mở khóa');
    const btnEditPlanText = t('admin_btn_edit_plan', 'Chỉnh gói');
    const selfAccountText = t('admin_self_account_tag', '(Tài khoản hiện tại)');
    const protectedAdminText = t('admin_protected_account_tag', '(Quản trị viên)');
    const ipNotRecordedText = t('admin_ip_not_recorded', 'Chưa ghi nhận');
    const unknownDeviceText = t('admin_unknown_device', 'Thiết bị chưa rõ');
    const ipBadgeTitle = t('admin_ip_badge_title', 'Nhấn để xem lịch sử IP');
    const viewIpText = t('admin_btn_view_ip', 'Xem IP');
    const viewIpTitle = t('admin_btn_view_ip_title', 'Xem lịch sử IP');
    const docUnitText = t('admin_doc_unit', 'tệp');

    let html = '';
    users.forEach((u) => {
      const isSelf = u.id === currentAdminId;
      const initial = (u.full_name ? u.full_name.charAt(0) : (u.email ? u.email.charAt(0) : 'U')).toUpperCase();
      const displayName = u.full_name ? escapeHtml(u.full_name) : `<em>${unnamedText}</em>`;
      const email = escapeHtml(u.email);

      // Role badge with sleek inline SVG
      let roleBadgeClass = 'role-badge free';
      let roleAvatarClass = 'role-avatar-free';
      let roleLabel = '<svg class="badge-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>Free';
      if (u.role === 'ultra') {
        roleBadgeClass = 'role-badge ultra';
        roleAvatarClass = 'role-avatar-ultra';
        roleLabel = '<svg class="badge-icon" width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M12 2L20.66 7V17L12 22L3.34 17V7L12 2ZM12 6.5L13.6 10.4L17.5 12L13.6 13.6L12 17.5L10.4 13.6L6.5 12L10.4 10.4L12 6.5Z"></path></svg>Ultra';
      } else if (u.role === 'pro') {
        roleBadgeClass = 'role-badge pro';
        roleAvatarClass = 'role-avatar-pro';
        roleLabel = '<svg class="badge-icon" width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5 2L4.5 13.5H11.5L10.5 22L19.5 10.5H12.5L13.5 2Z"></path></svg>Pro';
      } else if (u.role === 'admin') {
        roleBadgeClass = 'role-badge admin';
        roleAvatarClass = 'role-avatar-admin';
        roleLabel = `<svg class="badge-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>${adminText}`;
      }

      // Status pill with pulsing dot or locked icon
      const statusPillClass = u.is_active ? 'status-pill active' : 'status-pill locked';
      const statusLabel = u.is_active
        ? `<span class="status-dot"></span>${activeText}`
        : `<svg class="status-lock-icon" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>${lockedText}`;

      // Action buttons with tactile feedback and crisp SVG icons
      let actionButtons = '';
      if (isSelf) {
        actionButtons = `<span class="admin-self-tag">${selfAccountText}</span>`;
      } else if (u.role === 'admin') {
        actionButtons = `<span class="admin-self-tag">${protectedAdminText}</span>`;
      } else if (!u.is_active) {
        const unlockBtn = `<button type="button" class="btn-action btn-action-unlock" data-action="unlock" data-user-id="${u.id}" data-user-email="${email}"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 9.9-1"></path></svg> ${btnUnlockText}</button>`;
        actionButtons = `
          <div class="user-actions-group">
            ${unlockBtn}
          </div>
        `;
      } else {
        const lockBtn = `<button type="button" class="btn-action btn-action-lock" data-action="lock" data-user-id="${u.id}" data-user-email="${email}"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg> ${btnLockText}</button>`;
        const currentRole = escapeHtml((u.role || 'free').toLowerCase());
        const changeRoleBtn = `<button type="button" class="btn-action btn-action-role action-to-pro" data-action="change-role" data-user-id="${u.id}" data-user-email="${email}" data-current-role="${currentRole}"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg> ${btnEditPlanText}</button>`;

        actionButtons = `
          <div class="user-actions-group">
            ${changeRoleBtn}
            ${lockBtn}
          </div>
        `;
      }

      let ipCellHtml = `<span class="admin-ip-none">${ipNotRecordedText}</span>`;
      if (u.last_ip) {
        const safeIp = escapeHtml(u.last_ip);
        const safeDev = escapeHtml(u.last_device || unknownDeviceText);
        const warnBadge = u.multi_ip_warning
          ? `<button type="button" class="admin-multi-ip-badge font-mono" data-action="filter-ip" data-user-id="${u.id}" data-user-email="${email}" title="${ipBadgeTitle}">${u.distinct_ip_count_24h || 0} IP / 24h</button>`
          : `<button type="button" class="btn-view-ip" data-action="filter-ip" data-user-id="${u.id}" data-user-email="${email}" title="${viewIpTitle}">${viewIpText}</button>`;
        ipCellHtml = `
          <div class="admin-ip-cell">
            <div class="admin-ip-top">
              <span class="admin-ip-address font-mono">${safeIp}</span>
              ${warnBadge}
            </div>
            <div class="admin-ip-device">${safeDev}</div>
          </div>
        `;
      }

      html += `
        <tr>
          <td><span class="user-id-mono">#${u.id}</span></td>
          <td>
            <div class="user-cell-meta">
              <div class="user-cell-avatar ${roleAvatarClass}">${escapeHtml(initial)}</div>
              <div>
                <div class="user-cell-name">${displayName}</div>
                <div class="user-cell-email">${email}</div>
              </div>
            </div>
          </td>
          <td><span class="${roleBadgeClass}">${roleLabel}</span></td>
          <td><span class="${statusPillClass}">${statusLabel}</span></td>
          <td><span class="doc-count-mono">${u.document_count || 0}</span> <span class="doc-unit">${docUnitText}</span></td>
          <td>${ipCellHtml}</td>
          <td><span class="date-mono">${formatDate(u.created_at)}</span></td>
          <td class="text-right">${actionButtons}</td>
        </tr>
      `;
    });

    if (tbody) tbody.innerHTML = html;
  }

  function renderPaginationControls() {
    const btnPrev = document.getElementById('btnAdminPrevPage');
    const btnNext = document.getElementById('btnAdminNextPage');
    const pageBadge = document.getElementById('adminCurrentPageBadge');
    const pageInfo = document.getElementById('adminPaginationInfo');

    if (btnPrev) btnPrev.disabled = currentPage <= 1;
    if (btnNext) btnNext.disabled = currentPage >= totalPages;
    if (pageBadge) pageBadge.textContent = String(currentPage);
    if (pageInfo) {
      pageInfo.textContent = (window.i18n && typeof window.i18n.t === 'function')
        ? window.i18n.t('admin_pagination_info', { current: currentPage, total: totalPages, count: totalCount })
        : `Trang ${currentPage} / ${totalPages} (Tổng ${totalCount} tài khoản)`;
    }
  }

  // ── High-Impact Action Confirmation Modal ────────────────────────
  function openConfirmModal(config) {
    const modal = document.getElementById('adminConfirmModal');
    const titleEl = document.getElementById('confirmModalTitle');
    const descEl = document.getElementById('confirmModalDesc');
    const targetEmailEl = document.getElementById('confirmModalTargetEmail');
    const iconWrap = document.getElementById('confirmModalIconWrap');
    const proceedBtn = document.getElementById('btnProceedAdminConfirm');
    const planPickerEl = document.getElementById('confirmModalPlanPicker');

    if (!modal) return;

    if (titleEl) titleEl.textContent = config.title || t('admin_confirm_title', 'Xác nhận thao tác trọng yếu');
    if (descEl) descEl.textContent = config.desc || '';
    if (targetEmailEl) targetEmailEl.textContent = config.email || '';

    if (planPickerEl) {
      if (config.planPicker && Array.isArray(config.planPicker.options)) {
        const currentRole = (config.planPicker.currentRole || 'free').toLowerCase();
        const currentBadgeText = t('admin_plan_current_badge', 'Hiện tại');
        let selectedRole = config.planPicker.initialRole || '';
        planPickerEl.innerHTML = config.planPicker.options.map((opt) => {
          const isCurrent = opt.value === currentRole;
          const isSelected = !isCurrent && opt.value === selectedRole;
          const cls = `plan-pick-option${isCurrent ? ' is-current' : ''}${isSelected ? ' is-selected' : ''}`;
          const badge = isCurrent ? `<span class="plan-pick-badge">${escapeHtml(currentBadgeText)}</span>` : '';
          return `<button type="button" class="${cls}" data-plan-value="${escapeHtml(opt.value)}"${isCurrent ? ' disabled' : ''}><span>${escapeHtml(opt.label)}</span>${badge}</button>`;
        }).join('');
        planPickerEl.style.display = 'grid';

        planPickerEl.querySelectorAll('.plan-pick-option').forEach((optBtn) => {
          optBtn.addEventListener('click', () => {
            if (optBtn.disabled) return;
            const val = optBtn.getAttribute('data-plan-value');
            if (!val || val === currentRole) return;
            planPickerEl.querySelectorAll('.plan-pick-option').forEach((b) => b.classList.remove('is-selected'));
            optBtn.classList.add('is-selected');
            if (typeof config.planPicker.onSelect === 'function') {
              config.planPicker.onSelect(val);
            }
          });
        });
      } else {
        planPickerEl.innerHTML = '';
        planPickerEl.style.display = 'none';
      }
    }

    // Style adjustments based on severity
    if (config.actionType === 'danger') {
      if (iconWrap) {
        iconWrap.style.background = '#FEF2F2';
        iconWrap.style.borderColor = '#FEE2E2';
        iconWrap.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#E11D48" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line></svg>';
      }
      if (proceedBtn) {
        proceedBtn.className = 'btn btn-danger';
        proceedBtn.textContent = config.confirmBtnText || ((window.i18n && typeof window.i18n.t === 'function')
          ? window.i18n.t('admin_confirm_lock_btn')
          : 'Khóa tài khoản này');
      }
    } else if (config.actionType === 'success') {
      if (iconWrap) {
        iconWrap.style.background = '#ECFDF5';
        iconWrap.style.borderColor = '#A7F3D0';
        iconWrap.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#059669" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 9.9-1"></path></svg>';
      }
      if (proceedBtn) {
        proceedBtn.className = 'btn btn-gradient';
        proceedBtn.textContent = config.confirmBtnText || ((window.i18n && typeof window.i18n.t === 'function')
          ? window.i18n.t('admin_confirm_unlock_btn')
          : 'Mở khóa tài khoản');
      }
    } else {
      if (iconWrap) {
        iconWrap.style.background = '#FEF3C7';
        iconWrap.style.borderColor = '#FDE68A';
        iconWrap.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#D97706" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>';
      }
      if (proceedBtn) {
        proceedBtn.className = 'btn btn-gradient';
        proceedBtn.textContent = config.confirmBtnText || ((window.i18n && typeof window.i18n.t === 'function')
          ? window.i18n.t('admin_confirm_change_btn')
          : 'Xác nhận thay đổi');
      }
    }

    pendingConfirmAction = config.onConfirm;
    modal.style.display = 'flex';
  }

  function closeConfirmModal() {
    const modal = document.getElementById('adminConfirmModal');
    const planPickerEl = document.getElementById('confirmModalPlanPicker');
    if (planPickerEl) {
      planPickerEl.innerHTML = '';
      planPickerEl.style.display = 'none';
    }
    if (modal) modal.style.display = 'none';
    pendingConfirmAction = null;
  }

  // ── Action Handlers: Status & Role ──────────────────────
  async function executeStatusUpdate(userId, newActiveStatus, userEmail) {
    const token = getStoredToken();
    if (!token) return;

    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/users/${userId}/status`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({ is_active: newActiveStatus }),
      });

      const json = await res.json();
      if (res.status === 200) {
        const actionLabel = newActiveStatus
          ? ((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('admin_btn_unlock') : 'Mở khóa')
          : ((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('admin_btn_lock') : 'Khóa');
        const toastMsg = (window.i18n && typeof window.i18n.t === 'function')
          ? window.i18n.t('admin_toast_user_status_updated', { action: actionLabel, email: userEmail })
          : `${actionLabel} tài khoản ${userEmail} thành công!`;
        notifyUser(toastMsg, 'success');
        // Refresh table & stats
        fetchAdminUsers(currentPage);
        fetchAdminStats();
      } else {
        const errMsg = json.message || t('admin_action_failed', 'Thao tác không thành công.');
        notifyUser(errMsg, 'error');
      }
    } catch (err) {
      console.error('[PDF-Lingua Admin] Status update error:', err);
      notifyUser(t('admin_status_conn_error', 'Lỗi kết nối máy chủ khi cập nhật trạng thái.'), 'error');
    }
  }

  async function executeRoleUpdate(userId, newRole, userEmail) {
    const token = getStoredToken();
    if (!token) return;

    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({ role: newRole }),
      });

      const json = await res.json();
      if (res.status === 200) {
        const toastMsg = t('admin_toast_role_updated', `Đã cập nhật vai trò ${userEmail} thành ${newRole.toUpperCase()}!`, {
          email: userEmail,
          role: newRole.toUpperCase(),
        });
        notifyUser(toastMsg, 'success');
        // Refresh table & stats
        fetchAdminUsers(currentPage);
        fetchAdminStats();
      } else {
        const errMsg = json.message || t('admin_role_action_failed', 'Thao tác đổi quyền không thành công.');
        notifyUser(errMsg, 'error');
      }
    } catch (err) {
      console.error('[PDF-Lingua Admin] Role update error:', err);
      notifyUser(t('admin_role_conn_error', 'Lỗi kết nối máy chủ khi cập nhật vai trò.'), 'error');
    }
  }

  // ── Master Loader ───────────────────────────────────────────────────────────
  function switchAdminTab(tabName) {
    const validTabs = ['overview', 'users', 'access-logs', 'transactions', 'promo-codes', 'feedbacks'];
    const targetTab = validTabs.includes(tabName) ? tabName : 'overview';
    activeAdminTab = targetTab;

    const panelMap = {
      overview: document.getElementById('adminTabOverview'),
      users: document.getElementById('adminTabUsers'),
      'access-logs': document.getElementById('adminTabAccessLogs'),
      transactions: document.getElementById('adminTabTransactions'),
      'promo-codes': document.getElementById('adminTabPromoCodes'),
      feedbacks: document.getElementById('adminTabFeedbacks'),
    };
    const btnMap = {
      overview: document.getElementById('sideNavAdminOverview'),
      users: document.getElementById('sideNavAdminUsers'),
      'access-logs': document.getElementById('sideNavAdminAccessLogs'),
      transactions: document.getElementById('sideNavAdminTransactions'),
      'promo-codes': document.getElementById('sideNavAdminPromoCodes'),
      feedbacks: document.getElementById('sideNavAdminFeedbacks'),
    };

    validTabs.forEach((key) => {
      if (panelMap[key]) {
        panelMap[key].style.display = key === targetTab ? 'block' : 'none';
      }
      if (btnMap[key]) {
        const isActive = key === targetTab;
        btnMap[key].classList.toggle('active', isActive);
        if (isActive) {
          btnMap[key].setAttribute('aria-current', 'page');
        } else {
          btnMap[key].removeAttribute('aria-current');
        }
      }
    });

    if (window.PDFLinguaSidebar && typeof window.PDFLinguaSidebar.setActiveAdminSubmenu === 'function') {
      window.PDFLinguaSidebar.setActiveAdminSubmenu(targetTab);
    }
  }

  function loadAllAdminData() {
    fetchAdminStats();
    fetchAdminUsers(1);
    fetchAdminAccessLogs(1);
    fetchAdminTransactions(1);
    fetchAdminPromoCodes(1);
    fetchAdminFeedbacks(1);
  }

  // ── API Fetch & Actions: User Access & IP Audit Logs ───────────────────────
  async function fetchAdminAccessLogs(page = 1) {
    const token = getStoredToken();
    if (!token) return;

    logPage = page;
    const params = new URLSearchParams({
      page: String(logPage),
      limit: '10',
    });
    if (logSearch && logSearch.trim()) params.append('search', logSearch.trim());
    if (logMultiIpOnly) params.append('multi_ip_only', 'true');
    if (logFilterUserId) params.append('user_id', String(logFilterUserId));

    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/access-logs?${params.toString()}`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Accept': 'application/json',
        },
      });
      if (res.status === 200) {
        const json = await res.json();
        renderAdminAccessLogs(json.data);
      }
    } catch (err) {
      console.error('[PDF-Lingua Admin] Error loading access logs:', err);
    }
  }

  // ── 14-Day GitHub-Traffic-Style IP Graphs ──────────────────────────────────
  function normalizeAccessTraffic(data, windowDays = 14) {
    const incoming = data && data.traffic && Array.isArray(data.traffic.daily) ? data.traffic : null;
    if (incoming && incoming.daily.length > 0) {
      return {
        window_days: incoming.window_days || incoming.daily.length,
        total_visits: Number(incoming.total_visits) || 0,
        unique_visitors: Number(incoming.unique_visitors) || 0,
        daily: incoming.daily.map((pt) => ({
          date: String(pt.date || ''),
          total_visits: Math.max(0, Number(pt.total_visits) || 0),
          unique_visitors: Math.max(0, Number(pt.unique_visitors) || 0),
        })),
      };
    }

    // Fallback aggregation from logs array when backend omits `traffic`
    const todayUtc = new Date();
    const dailyMap = {};
    const overallIps = new Set();
    let totalVisits = 0;

    const items = (data && Array.isArray(data.items)) ? data.items : [];
    items.forEach((log) => {
      if (!log || !log.created_at) return;
      const d = new Date(log.created_at);
      if (Number.isNaN(d.getTime())) return;
      const dayKey = d.toISOString().slice(0, 10);
      if (!dailyMap[dayKey]) dailyMap[dayKey] = { total: 0, ips: new Set() };
      dailyMap[dayKey].total += 1;
      totalVisits += 1;
      const ip = String(log.ip_address || '').trim();
      if (ip) {
        dailyMap[dayKey].ips.add(ip);
        overallIps.add(ip);
      }
    });

    const daily = [];
    for (let offset = windowDays - 1; offset >= 0; offset--) {
      const dt = new Date(Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth(), todayUtc.getUTCDate() - offset));
      const key = dt.toISOString().slice(0, 10);
      const entry = dailyMap[key];
      daily.push({
        date: key,
        total_visits: entry ? entry.total : 0,
        unique_visitors: entry ? entry.ips.size : 0,
      });
    }

    return {
      window_days: windowDays,
      total_visits: totalVisits,
      unique_visitors: overallIps.size,
      daily,
    };
  }

  function formatTrafficShortDate(isoDate) {
    const parts = String(isoDate || '').split('-');
    if (parts.length !== 3) return isoDate || '';
    const lang = (window.i18n && typeof window.i18n.getLanguage === 'function')
      ? window.i18n.getLanguage()
      : 'vi';
    return lang === 'en' ? `${parts[1]}/${parts[2]}` : `${parts[2]}/${parts[1]}`;
  }

  function computeNiceAxisScale(maxValue) {
    const safeMax = Math.max(1, Number(maxValue) || 0);
    if (safeMax <= 4) {
      return { yMax: 4, ticks: [0, 1, 2, 3, 4] };
    }
    const rawStep = safeMax / 4;
    const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const fraction = rawStep / magnitude;
    let niceFraction = 10;
    if (fraction <= 1) niceFraction = 1;
    else if (fraction <= 2) niceFraction = 2;
    else if (fraction <= 5) niceFraction = 5;
    const step = Math.max(1, Math.ceil(niceFraction * magnitude));
    const yMax = step * 4;
    return { yMax, ticks: [0, step, step * 2, step * 3, yMax] };
  }

  function bindTrafficChartEvents(svgEl, stageEl, tooltipEl) {
    if (!svgEl || svgEl._trafficEventsBound) return;
    svgEl._trafficEventsBound = true;

    const showPoint = (idx) => {
      const state = svgEl._trafficState;
      if (!state || !state.coords[idx]) return;
      const pt = state.coords[idx];

      if (state.crosshair) {
        state.crosshair.setAttribute('x1', pt.x.toFixed(1));
        state.crosshair.setAttribute('x2', pt.x.toFixed(1));
        state.crosshair.style.display = 'block';
      }
      if (state.activeDot) {
        state.activeDot.setAttribute('cx', pt.x.toFixed(1));
        state.activeDot.setAttribute('cy', pt.y.toFixed(1));
        state.activeDot.style.display = 'block';
      }

      if (tooltipEl && stageEl) {
        tooltipEl.innerHTML = `
          <div class="traffic-tooltip-date">${escapeHtml(pt.label)}</div>
          <div class="traffic-tooltip-row">
            <span class="traffic-tooltip-label-wrap">
              <span class="traffic-legend-dot ${escapeHtml(state.dotClass)}"></span>
              <span>${escapeHtml(state.seriesLabel)}</span>
            </span>
            <span class="traffic-tooltip-val">${escapeHtml(String(pt.displayValue !== undefined ? pt.displayValue : pt.value))}</span>
          </div>
        `;
        tooltipEl.style.display = 'block';

        const pctX = pt.x / state.vbWidth;
        const pctY = pt.y / state.vbHeight;
        const placeLeft = pctX > 0.64;
        tooltipEl.style.left = placeLeft ? 'auto' : `calc(${(pctX * 100).toFixed(1)}% + 10px)`;
        tooltipEl.style.right = placeLeft ? `calc(${((1 - pctX) * 100).toFixed(1)}% + 10px)` : 'auto';
        tooltipEl.style.top = `max(6px, calc(${(pctY * 100).toFixed(1)}% - 36px))`;
      }
    };

    const hidePoint = () => {
      const state = svgEl._trafficState;
      if (state && state.crosshair) state.crosshair.style.display = 'none';
      if (state && state.activeDot) state.activeDot.style.display = 'none';
      if (tooltipEl) tooltipEl.style.display = 'none';
    };

    if (typeof svgEl.addEventListener === 'function') {
      svgEl.addEventListener('mousemove', (e) => {
        const target = e.target;
        const idxAttr = target && typeof target.getAttribute === 'function' ? target.getAttribute('data-pt-idx') : null;
        if (idxAttr !== null && idxAttr !== '') {
          showPoint(Number(idxAttr));
        }
      });
      svgEl.addEventListener('focusin', (e) => {
        const target = e.target;
        const idxAttr = target && typeof target.getAttribute === 'function' ? target.getAttribute('data-pt-idx') : null;
        if (idxAttr !== null && idxAttr !== '') {
          showPoint(Number(idxAttr));
        }
      });
      svgEl.addEventListener('mouseleave', hidePoint);
      svgEl.addEventListener('focusout', hidePoint);
    }
  }

  function renderSingleTrafficChart(opts) {
    const svgEl = document.getElementById(opts.svgId);
    const stageEl = document.getElementById(opts.stageId);
    const tooltipEl = document.getElementById(opts.tooltipId);
    if (!svgEl) return;

    const vbWidth = opts.vbWidth || 560;
    const vbHeight = 210;
    const padLeft = opts.padLeft || 48;
    const padRight = 14;
    const padTop = 16;
    const padBottom = 28;
    const plotW = vbWidth - padLeft - padRight;
    const plotH = vbHeight - padTop - padBottom;

    const points = opts.daily || [];
    const values = points.map((p) => Number(p[opts.valueKey]) || 0);
    const rawMax = values.length > 0 ? Math.max(...values) : 0;
    const { yMax, ticks } = computeNiceAxisScale(rawMax);
    const count = Math.max(1, points.length);

    const coords = points.map((p, idx) => {
      const x = count === 1 ? padLeft + plotW / 2 : padLeft + (idx / (count - 1)) * plotW;
      const val = Number(p[opts.valueKey]) || 0;
      const y = padTop + plotH - (val / yMax) * plotH;
      return {
        x,
        y,
        value: val,
        displayValue: typeof opts.formatValue === 'function' ? opts.formatValue(val, p) : String(val),
        label: formatTrafficShortDate(p.date),
      };
    });

    const gradId = `${opts.svgId}AreaGrad`;
    const gridRowsHtml = ticks.map((tickVal) => {
      const yPos = (padTop + plotH - (tickVal / yMax) * plotH).toFixed(1);
      const tickLabel = typeof opts.formatTick === 'function' ? opts.formatTick(tickVal) : String(tickVal);
      return `
        <line class="traffic-grid-line horizontal" x1="${padLeft}" y1="${yPos}" x2="${vbWidth - padRight}" y2="${yPos}" />
        <text class="traffic-axis-label" x="${padLeft - 8}" y="${Number(yPos) + 3.5}" text-anchor="end">${escapeHtml(tickLabel)}</text>
      `;
    }).join('');

    const gridColsHtml = coords.map((pt) => {
      const xPos = pt.x.toFixed(1);
      return `
        <line class="traffic-grid-line" x1="${xPos}" y1="${padTop}" x2="${xPos}" y2="${padTop + plotH}" opacity="0.65" />
        <text class="traffic-axis-label" x="${xPos}" y="${padTop + plotH + 16}" text-anchor="middle">${escapeHtml(pt.label)}</text>
      `;
    }).join('');

    const linePts = coords.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
    const areaPts = coords.length > 0
      ? `${coords[0].x.toFixed(1)},${(padTop + plotH).toFixed(1)} ${linePts} ${coords[coords.length - 1].x.toFixed(1)},${(padTop + plotH).toFixed(1)}`
      : '';

    const dotsHtml = coords.map((pt) => `
      <circle class="traffic-data-dot" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="2.5" fill="#FFFFFF" stroke="${opts.strokeColor}" stroke-width="1.8" />
    `).join('');

    const slotW = count > 1 ? plotW / (count - 1) : plotW;
    const hitZonesHtml = coords.map((pt, idx) => {
      const rx = Math.max(padLeft, pt.x - slotW / 2).toFixed(1);
      const rw = Math.min(slotW, vbWidth - padRight - Number(rx)).toFixed(1);
      return `<rect class="traffic-hit-zone" data-pt-idx="${idx}" x="${rx}" y="${padTop}" width="${Math.max(12, Number(rw)).toFixed(1)}" height="${plotH}" tabindex="0" aria-label="${escapeHtml(pt.label)}: ${pt.value}" />`;
    }).join('');

    const yAxisTitleX = 14;
    const yAxisTitleY = padTop + plotH / 2;

    svgEl.innerHTML = `
      <defs>
        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${opts.strokeColor}" stop-opacity="0.18" />
          <stop offset="100%" stop-color="${opts.strokeColor}" stop-opacity="0.01" />
        </linearGradient>
      </defs>
      <text class="traffic-yaxis-title" x="${yAxisTitleX}" y="${yAxisTitleY}" text-anchor="middle" transform="rotate(-90 ${yAxisTitleX} ${yAxisTitleY})">${escapeHtml(opts.yAxisLabel)}</text>
      ${gridRowsHtml}
      ${gridColsHtml}
      <line class="traffic-axis-line" x1="${padLeft}" y1="${padTop}" x2="${padLeft}" y2="${padTop + plotH}" />
      <line class="traffic-axis-line" x1="${padLeft}" y1="${padTop + plotH}" x2="${vbWidth - padRight}" y2="${padTop + plotH}" />
      ${areaPts ? `<polygon class="traffic-area-fill" points="${areaPts}" fill="url(#${gradId})" />` : ''}
      ${linePts ? `<polyline class="traffic-line-path" points="${linePts}" stroke="${opts.strokeColor}" />` : ''}
      ${dotsHtml}
      <line class="traffic-crosshair-line" id="${opts.svgId}Crosshair" x1="0" y1="${padTop}" x2="0" y2="${padTop + plotH}" style="display: none;" />
      <circle class="traffic-active-dot" id="${opts.svgId}ActiveDot" cx="0" cy="0" r="4.5" fill="${opts.strokeColor}" stroke="#FFFFFF" stroke-width="2" style="display: none; pointer-events: none;" />
      ${hitZonesHtml}
    `;

    svgEl._trafficState = {
      coords,
      vbWidth,
      vbHeight,
      dotClass: opts.dotClass,
      seriesLabel: opts.seriesLabel,
      crosshair: document.getElementById(`${opts.svgId}Crosshair`),
      activeDot: document.getElementById(`${opts.svgId}ActiveDot`),
    };
    if (tooltipEl) tooltipEl.style.display = 'none';
    bindTrafficChartEvents(svgEl, stageEl, tooltipEl);
  }

  function renderAdminAccessTraffic(data) {
    const traffic = normalizeAccessTraffic(data, 14);
    const totalEl = document.getElementById('adminTrafficTotalCount');
    const uniqueEl = document.getElementById('adminTrafficUniqueCount');

    if (totalEl) {
      totalEl.textContent = t('admin_traffic_total_count', `${traffic.total_visits} Lượt truy cập`, {
        count: traffic.total_visits,
      });
    }
    if (uniqueEl) {
      uniqueEl.textContent = t('admin_traffic_unique_count', `${traffic.unique_visitors} IP khác nhau`, {
        count: traffic.unique_visitors,
      });
    }

    renderSingleTrafficChart({
      svgId: 'adminTrafficTotalSvg',
      stageId: 'adminTrafficTotalChart',
      tooltipId: 'adminTrafficTotalTooltip',
      daily: traffic.daily,
      valueKey: 'total_visits',
      strokeColor: '#2563EB',
      dotClass: 'total',
      yAxisLabel: t('admin_traffic_total_yaxis', 'Lượt truy cập'),
      seriesLabel: t('admin_traffic_total_series', 'Tổng lượt'),
    });

    renderSingleTrafficChart({
      svgId: 'adminTrafficUniqueSvg',
      stageId: 'adminTrafficUniqueChart',
      tooltipId: 'adminTrafficUniqueTooltip',
      daily: traffic.daily,
      valueKey: 'unique_visitors',
      strokeColor: '#16A34A',
      dotClass: 'unique',
      yAxisLabel: t('admin_traffic_unique_yaxis', 'Số IP'),
      seriesLabel: t('admin_traffic_unique_series', 'Khách'),
    });
  }

  function renderAdminAccessLogs(data) {
    if (!data) return;
    lastAccessLogsData = data;
    renderAdminAccessTraffic(data);
    const locale = getLocale();

    const uniqueBadge = document.getElementById('adminUniqueIps24hBadge');
    const multiBadge = document.getElementById('adminMultiIpUsersBadge');
    const tabMultiBadge = document.getElementById('adminTabMultiIpBadge');
    const multiCount = data.multi_ip_users_count || 0;

    if (uniqueBadge) {
      uniqueBadge.textContent = t('admin_ip_unique_badge', `IP khác nhau (24h): ${data.unique_ips_24h || 0}`, {
        count: data.unique_ips_24h || 0,
      });
    }
    if (multiBadge) {
      multiBadge.textContent = t('admin_ip_multi_badge', `Cảnh báo đa IP: ${multiCount}`, {
        count: multiCount,
      });
    }
    if (tabMultiBadge) {
      tabMultiBadge.textContent = String(multiCount);
      tabMultiBadge.style.display = multiCount > 0 ? 'inline-flex' : 'none';
    }

    const tbody = document.getElementById('adminAccessLogsTableBody');
    const emptyEl = document.getElementById('adminAccessLogsEmpty');
    const tableEl = document.getElementById('adminAccessLogsTable');
    const pageInfo = document.getElementById('adminLogPaginationInfo');
    const pageBadge = document.getElementById('adminLogCurrentPageBadge');
    const prevBtn = document.getElementById('btnAdminLogPrevPage');
    const nextBtn = document.getElementById('btnAdminLogNextPage');

    logTotalPages = data.total_pages || 1;
    if (pageInfo) {
      pageInfo.textContent = t(
        'admin_ip_pagination_info',
        `Trang ${data.page || 1} / ${logTotalPages} (Tổng ${data.total_count || 0} lượt)`,
        { current: data.page || 1, total: logTotalPages, count: data.total_count || 0 }
      );
    }
    if (pageBadge) pageBadge.textContent = String(data.page || 1);
    if (prevBtn) prevBtn.disabled = (data.page || 1) <= 1;
    if (nextBtn) nextBtn.disabled = (data.page || 1) >= logTotalPages;

    if (!tbody) return;
    tbody.innerHTML = '';

    const items = data.items || [];
    if (items.length === 0) {
      if (tableEl) tableEl.style.display = 'none';
      if (emptyEl) emptyEl.style.display = 'block';
      return;
    }

    if (tableEl) tableEl.style.display = 'table';
    if (emptyEl) emptyEl.style.display = 'none';

    const unknownDevText = t('admin_unknown_device', 'Thiết bị chưa rõ');
    const registerActionText = t('admin_action_register', 'Đăng ký');
    const loginActionText = t('admin_action_login', 'Đăng nhập');

    items.forEach((log) => {
      const tr = document.createElement('tr');
      const safeEmail = escapeHtml(log.user_email || '');
      const safeName = log.user_name ? escapeHtml(log.user_name) : '';
      const initial = (log.user_name ? log.user_name.charAt(0) : (log.user_email ? log.user_email.charAt(0) : 'U')).toUpperCase();
      const safeIp = escapeHtml(log.ip_address || 'unknown');
      const safeDevice = escapeHtml(log.device_summary || unknownDevText);
      const actionCls = log.action === 'register' ? 'register' : 'login';
      const actionLabel = log.action === 'register' ? registerActionText : loginActionText;
      const dateStr = log.created_at ? new Date(log.created_at).toLocaleString(locale) : '-';

      tr.innerHTML = `
        <td>
          <div class="user-cell-meta">
            <div class="user-cell-avatar role-avatar-free">${escapeHtml(initial)}</div>
            <div>
              <div class="user-cell-name">${safeName || safeEmail}</div>
              <div class="user-cell-email">${safeEmail}</div>
            </div>
          </div>
        </td>
        <td><span class="admin-ip-address font-mono">${safeIp}</span></td>
        <td><span class="admin-ip-device">${safeDevice}</span></td>
        <td><span class="admin-log-action-pill ${actionCls}"><span class="tx-status-dot"></span>${actionLabel}</span></td>
        <td class="text-right"><span class="date-mono">${dateStr}</span></td>
      `;
      tbody.appendChild(tr);
    });
  }

  function filterLogsByUser(userId, email) {
    logFilterUserId = userId;
    logFilterUserEmail = email || `User #${userId}`;
    const chip = document.getElementById('adminLogUserFilterChip');
    const chipLabel = document.getElementById('adminLogUserFilterLabel');
    if (chip) chip.style.display = 'inline-flex';
    if (chipLabel) {
      chipLabel.textContent = t('admin_ip_filter_chip', `Lọc: ${logFilterUserEmail}`, { email: logFilterUserEmail });
    }
    switchAdminTab('access-logs');
    fetchAdminAccessLogs(1);
    const logsCard = document.getElementById('adminAccessLogsCard');
    if (logsCard && typeof logsCard.scrollIntoView === 'function') {
      logsCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function clearLogUserFilter() {
    logFilterUserId = null;
    logFilterUserEmail = '';
    const chip = document.getElementById('adminLogUserFilterChip');
    if (chip) chip.style.display = 'none';
    fetchAdminAccessLogs(1);
  }

  // ── API Fetch & Actions: VietQR Transactions ───────────────────────────────
  async function fetchAdminTransactions(page = 1) {
    const token = getStoredToken();
    if (!token) return;

    txPage = page;
    const params = new URLSearchParams({
      page: String(txPage),
      limit: String(currentLimit),
    });
    if (txSearch && txSearch.trim()) params.append('search', txSearch.trim());
    if (txStatusFilter && txStatusFilter !== 'all') params.append('status', txStatusFilter);

    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/transactions?${params.toString()}`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Accept': 'application/json',
        },
      });
      if (res.status === 200) {
        const json = await res.json();
        renderAdminTransactions(json.data);
      }
    } catch (err) {
      console.error('[PDF-Lingua Admin] Error loading transactions:', err);
    }
  }

  function formatVndCompact(amount) {
    const num = Number(amount) || 0;
    if (num >= 1000000) {
      const m = num / 1000000;
      return `${Number.isInteger(m) ? m : m.toFixed(1)}M`;
    }
    if (num >= 1000) {
      return `${Math.round(num / 1000)}k`;
    }
    return String(num);
  }

  function formatVndFull(amount) {
    return `${Math.round(Number(amount) || 0).toLocaleString('vi-VN')}đ`;
  }

  function renderAdminRevenueChart(chartData) {
    const rawDaily = (chartData && Array.isArray(chartData.daily) && chartData.daily.length > 0)
      ? chartData.daily
      : normalizeAccessTraffic(null, 14).daily.map((d) => ({ date: d.date, revenue_vnd: 0, transactions_count: 0 }));

    const totalEl = document.getElementById('adminTxChartTotal');
    const windowTotal = chartData && typeof chartData.total_revenue_vnd === 'number'
      ? chartData.total_revenue_vnd
      : rawDaily.reduce((sum, pt) => sum + (Number(pt.revenue_vnd) || 0), 0);
    if (totalEl) {
      totalEl.textContent = formatVndFull(windowTotal);
    }

    renderSingleTrafficChart({
      svgId: 'adminTxRevenueSvg',
      stageId: 'adminTxRevenueChartStage',
      tooltipId: 'adminTxRevenueTooltip',
      daily: rawDaily,
      valueKey: 'revenue_vnd',
      vbWidth: 840,
      padLeft: 56,
      strokeColor: '#10B981',
      dotClass: 'revenue',
      yAxisLabel: t('admin_tx_chart_yaxis', 'Doanh thu (VNĐ)'),
      seriesLabel: t('admin_tx_chart_series', 'Doanh thu'),
      formatTick: formatVndCompact,
      formatValue: (val) => formatVndFull(val),
    });
  }

  function renderAdminTransactions(data) {
    if (!data) return;
    lastTransactionsData = data;
    renderAdminRevenueChart(data.revenue_chart);
    const locale = getLocale();

    const revBadge = document.getElementById('adminTxRevenueBadge');
    const pendBadge = document.getElementById('adminTxPendingBadge');
    const tabPendingBadge = document.getElementById('adminTabPendingTxBadge');
    const pendingCnt = data.pending_count || 0;
    if (revBadge) {
      revBadge.textContent = t('admin_tx_revenue_badge', `Doanh thu: ${data.total_revenue_display || '0đ'}`, {
        amount: data.total_revenue_display || '0đ',
      });
    }
    if (pendBadge) {
      pendBadge.textContent = t('admin_tx_pending_badge', `Chờ duyệt: ${pendingCnt}`, {
        count: pendingCnt,
      });
    }
    if (tabPendingBadge) {
      tabPendingBadge.textContent = String(pendingCnt);
      tabPendingBadge.style.display = pendingCnt > 0 ? 'inline-flex' : 'none';
    }

    const tbody = document.getElementById('adminTxTableBody');
    const emptyEl = document.getElementById('adminTxTableEmpty');
    const tableEl = document.getElementById('adminTxTable');
    const pageInfo = document.getElementById('adminTxPaginationInfo');
    const pageBadge = document.getElementById('adminTxCurrentPageBadge');
    const prevBtn = document.getElementById('btnAdminTxPrevPage');
    const nextBtn = document.getElementById('btnAdminTxNextPage');

    txTotalPages = data.total_pages || 1;
    if (pageInfo) {
      pageInfo.textContent = t(
        'admin_tx_pagination_info',
        `Trang ${data.page || 1} / ${txTotalPages} (Tổng ${data.total_count || 0} giao dịch)`,
        { current: data.page || 1, total: txTotalPages, count: data.total_count || 0 }
      );
    }
    if (pageBadge) pageBadge.textContent = String(data.page || 1);
    if (prevBtn) prevBtn.disabled = (data.page || 1) <= 1;
    if (nextBtn) nextBtn.disabled = (data.page || 1) >= txTotalPages;

    if (!tbody) return;
    tbody.innerHTML = '';

    const items = data.items || [];
    if (items.length === 0) {
      if (tableEl) tableEl.style.display = 'none';
      if (emptyEl) emptyEl.style.display = 'block';
      return;
    }

    if (tableEl) tableEl.style.display = 'table';
    if (emptyEl) emptyEl.style.display = 'none';

    const statusMap = {
      pending: { label: t('admin_tx_status_pending', 'Chờ duyệt'), cls: 'pending' },
      completed: { label: t('admin_tx_status_completed', 'Đã xử lý'), cls: 'completed' },
      failed: { label: t('admin_tx_status_failed', 'Đã từ chối'), cls: 'failed' },
      expired: { label: t('admin_tx_status_expired', 'Hết hạn'), cls: 'expired' },
    };
    const processedText = t('admin_tx_processed', 'Đã xử lý');
    const approveBtnText = t('admin_tx_btn_approve', 'Hoàn tất');
    const rejectBtnText = t('admin_tx_btn_reject', 'Từ chối');

    items.forEach((tx) => {
      const tr = document.createElement('tr');
      const st = statusMap[tx.payment_status] || { label: tx.payment_status, cls: 'pending' };
      const dateStr = tx.created_at ? new Date(tx.created_at).toLocaleString(locale) : '-';
      const safeCode = escapeHtml(tx.transaction_code || '');
      const safeEmail = escapeHtml(tx.user_email || '');
      const rawPlan = String(tx.plan_name || '');
      const rawPlanCode = String(tx.plan_code || '').trim().toLowerCase();
      const isUltraPlan = rawPlanCode.startsWith('ultra') || /ultra/i.test(rawPlan);
      const isYearlyPlan = /năm|year/i.test(rawPlan) || rawPlanCode.endsWith('yearly') || String(tx.billing_cycle || '').toLowerCase() === 'yearly';
      const isMonthlyPlan = /tháng|month/i.test(rawPlan) || rawPlanCode.endsWith('monthly') || String(tx.billing_cycle || '').toLowerCase() === 'monthly';
      let localizedPlan = rawPlan;
      if (isUltraPlan) {
        localizedPlan = isYearlyPlan
          ? t('admin_tx_plan_ultra_yearly', rawPlan || 'Gói Ultra Hàng Năm')
          : (isMonthlyPlan ? t('admin_tx_plan_ultra_monthly', rawPlan || 'Gói Ultra Hàng Tháng') : (rawPlan || t('admin_plan_ultra', 'Gói Ultra')));
      } else if (isYearlyPlan) {
        localizedPlan = t('admin_tx_plan_yearly', rawPlan || 'Gói Pro Hàng Năm');
      } else if (isMonthlyPlan) {
        localizedPlan = t('admin_tx_plan_monthly', rawPlan || 'Gói Pro Hàng Tháng');
      }
      const safePlan = escapeHtml(localizedPlan);
      const planPillClasses = ['tx-plan-pill', isUltraPlan ? 'ultra' : '', isYearlyPlan ? 'yearly' : ''].filter(Boolean).join(' ');

      let actionsHtml = `<span class="admin-self-tag font-mono">${processedText}</span>`;
      if (tx.payment_status === 'pending') {
        actionsHtml = `
          <div class="user-actions-group">
            <button type="button" class="btn-tx-approve" data-tx-action="approve" data-tx-code="${safeCode}" data-tx-email="${safeEmail}">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
              ${approveBtnText}
            </button>
            <button type="button" class="btn-tx-reject" data-tx-action="reject" data-tx-code="${safeCode}" data-tx-email="${safeEmail}">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
              ${rejectBtnText}
            </button>
          </div>
        `;
      }

      const safePromoCode = tx.promo_code ? escapeHtml(tx.promo_code) : '';
      const hasPromoDiscount = Boolean(safePromoCode);
      const origAmtText = tx.original_amount_display && Number(tx.discount_amount_vnd || 0) > 0
        ? `<span class="tx-amount-orig font-mono">${escapeHtml(tx.original_amount_display)}</span>`
        : '';
      const amountCellHtml = hasPromoDiscount
        ? `<div class="tx-amount-cell"><span class="tx-amount-mono">${escapeHtml(tx.amount_display || '')}</span><div class="tx-promo-meta"><span class="tx-promo-chip font-mono">${safePromoCode}</span>${origAmtText}</div></div>`
        : `<span class="tx-amount-mono">${escapeHtml(tx.amount_display || '')}</span>`;

      tr.innerHTML = `
        <td><span class="tx-code-chip font-mono">${safeCode}</span></td>
        <td>
          <div class="user-cell-email">${safeEmail}</div>
        </td>
        <td><span class="${planPillClasses}">${safePlan}</span></td>
        <td>${amountCellHtml}</td>
        <td><span class="tx-status-pill ${st.cls}"><span class="tx-status-dot"></span>${st.label}</span></td>
        <td><span class="date-mono">${dateStr}</span></td>
        <td class="text-right">${actionsHtml}</td>
      `;
      tbody.appendChild(tr);
    });
  }

  async function executeApproveTransaction(transactionCode) {
    const token = getStoredToken();
    if (!token) return;

    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/transactions/${encodeURIComponent(transactionCode)}/approve`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Accept': 'application/json',
        },
      });
      const json = await res.json();
      if (res.ok) {
        notifyUser(json.message || t('admin_tx_approve_success', `Đã duyệt giao dịch ${transactionCode} thành công.`, { code: transactionCode }), 'success');
        loadAllAdminData();
      } else {
        notifyUser(json.message || t('admin_tx_approve_failed', 'Không thể duyệt giao dịch.'), 'error');
      }
    } catch (err) {
      notifyUser(t('admin_tx_approve_conn_error', 'Lỗi kết nối máy chủ khi duyệt giao dịch.'), 'error');
    }
  }

  async function executeRejectTransaction(transactionCode) {
    const token = getStoredToken();
    if (!token) return;

    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/transactions/${encodeURIComponent(transactionCode)}/reject`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Accept': 'application/json',
        },
      });
      const json = await res.json();
      if (res.ok) {
        notifyUser(json.message || t('admin_tx_reject_success', `Đã từ chối giao dịch ${transactionCode}.`, { code: transactionCode }), 'info');
        loadAllAdminData();
      } else {
        notifyUser(json.message || t('admin_tx_reject_failed', 'Không thể từ chối giao dịch.'), 'error');
      }
    } catch (err) {
      notifyUser(t('admin_tx_reject_conn_error', 'Lỗi kết nối máy chủ khi từ chối giao dịch.'), 'error');
    }
  }

  // ── API Fetch & Actions: Promo Codes & Discount Campaigns ──────────────────
  function formatPromoVnd(amount) {
    const num = Number(amount) || 0;
    return `${num.toLocaleString('vi-VN').replace(/,/g, '.')}đ`;
  }

  function toDateTimeLocalValue(isoStr) {
    if (!isoStr) return '';
    try {
      const d = new Date(isoStr);
      if (isNaN(d.getTime())) return '';
      const pad = (n) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    } catch (_e) {
      return '';
    }
  }

  function fromDateTimeLocalValue(localVal) {
    const trimmed = String(localVal || '').trim();
    if (!trimmed) return null;
    const d = new Date(trimmed);
    if (isNaN(d.getTime())) return null;
    return d.toISOString();
  }

  function getPromoPlanLabel(scope) {
    const key = String(scope || 'all').toLowerCase();
    const map = {
      all: t('admin_promo_plan_all', 'Tất cả gói dịch vụ'),
      pro: t('admin_promo_plan_pro', 'Gói Pro (Tháng & Năm)'),
      ultra: t('admin_promo_plan_ultra', 'Gói Ultra (Tháng & Năm)'),
      pro_monthly: t('admin_tx_plan_monthly', 'Gói Pro Hàng Tháng'),
      pro_yearly: t('admin_tx_plan_yearly', 'Gói Pro Hàng Năm'),
      ultra_monthly: t('admin_tx_plan_ultra_monthly', 'Gói Ultra Hàng Tháng'),
      ultra_yearly: t('admin_tx_plan_ultra_yearly', 'Gói Ultra Hàng Năm'),
    };
    return map[key] || scope || map.all;
  }

  function getPromoStatusMeta(effectiveStatus) {
    const key = String(effectiveStatus || 'active').toLowerCase();
    const map = {
      active: { label: t('admin_promo_status_active', 'Đang hoạt động'), cls: 'active' },
      scheduled: { label: t('admin_promo_status_scheduled', 'Sắp diễn ra'), cls: 'scheduled' },
      disabled: { label: t('admin_promo_status_disabled', 'Tạm ngưng'), cls: 'disabled' },
      expired: { label: t('admin_promo_status_expired', 'Hết hạn'), cls: 'expired' },
      exhausted: { label: t('admin_promo_status_exhausted', 'Hết lượt'), cls: 'exhausted' },
    };
    return map[key] || { label: key, cls: 'disabled' };
  }

  function setPromoModalAlert(message) {
    const alertEl = document.getElementById('promoFormModalAlert');
    if (!alertEl) return;
    if (!message) {
      alertEl.textContent = '';
      alertEl.style.display = 'none';
      return;
    }
    alertEl.textContent = message;
    alertEl.style.display = 'block';
  }

  function syncPromoMaxDiscountVisibility() {
    const typeEl = document.getElementById('promoFormDiscountType');
    const wrapEl = document.getElementById('promoFormMaxDiscountWrap');
    const valEl = document.getElementById('promoFormDiscountValue');
    const isPercent = !typeEl || typeEl.value === 'percent';
    if (wrapEl) {
      wrapEl.style.display = isPercent ? '' : 'none';
    }
    if (valEl) {
      valEl.placeholder = isPercent ? '20' : '20000';
      valEl.min = isPercent ? '1' : '1000';
      if (isPercent) {
        valEl.max = '100';
      } else if (typeof valEl.removeAttribute === 'function') {
        valEl.removeAttribute('max');
      }
    }
  }

  function renderAdminPromoLoading() {
    const tbody = document.getElementById('adminPromoTableBody');
    const tableEl = document.getElementById('adminPromoTable');
    const emptyEl = document.getElementById('adminPromoTableEmpty');
    if (!tbody) return;
    if (tableEl) tableEl.style.display = 'table';
    if (emptyEl) emptyEl.style.display = 'none';
    const loadingText = escapeHtml(t('admin_promo_loading', 'Đang tải danh sách mã giảm giá...'));
    tbody.innerHTML = `<tr><td colspan="7" class="text-center date-mono">${loadingText}</td></tr>`;
  }

  function renderAdminPromoLoadError(errorMsg) {
    const tbody = document.getElementById('adminPromoTableBody');
    const tableEl = document.getElementById('adminPromoTable');
    const emptyEl = document.getElementById('adminPromoTableEmpty');
    const emptyTitle = document.getElementById('adminPromoEmptyTitle');
    const emptyDesc = document.getElementById('adminPromoEmptyDesc');
    if (tbody) tbody.innerHTML = '';
    if (tableEl) tableEl.style.display = 'none';
    if (emptyEl) emptyEl.style.display = 'block';
    if (emptyTitle) {
      emptyTitle.textContent = t('admin_promo_load_error_title', 'Không thể tải danh sách mã giảm giá');
    }
    if (emptyDesc) {
      emptyDesc.textContent = errorMsg || t(
        'admin_promo_load_error_desc',
        'Đã xảy ra lỗi kết nối khi tải dữ liệu mã giảm giá. Vui lòng thử lại.'
      );
    }
  }

  async function fetchAdminPromoCodes(page = 1) {
    const token = getStoredToken();
    if (!token) return;

    promoPage = Math.max(1, page || 1);
    const params = new URLSearchParams({
      page: String(promoPage),
      limit: String(currentLimit),
    });
    if (promoSearch && promoSearch.trim()) params.append('search', promoSearch.trim());
    if (promoStatusFilter && promoStatusFilter !== 'all') params.append('status', promoStatusFilter);
    if (promoPlanFilter && promoPlanFilter !== 'all') params.append('applicable_plan', promoPlanFilter);

    if (!lastPromoCodesData) {
      renderAdminPromoLoading();
    }

    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/promo-codes?${params.toString()}`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Accept': 'application/json',
        },
      });
      if (res.status === 200) {
        const json = await res.json();
        renderAdminPromoCodes(json.data);
      } else if (res.status === 401 || res.status === 403) {
        notifyUser(t('admin_session_expired_toast', 'Phiên làm việc hết hạn hoặc bạn không có quyền Admin.'), 'error');
        closePromoCodeModal();
        closeAdminView();
      } else {
        let errJson = null;
        try { errJson = await res.json(); } catch (_e) {}
        const msg = (errJson && errJson.message) || t('admin_promo_load_error_title', 'Không thể tải danh sách mã giảm giá');
        renderAdminPromoLoadError(msg);
      }
    } catch (err) {
      console.error('[PDF-Lingua Admin] Error loading promo codes:', err);
      renderAdminPromoLoadError();
    }
  }

  function renderAdminPromoCodes(data) {
    if (!data) return;
    lastPromoCodesData = data;

    const activeCnt = Number(data.active_count) || 0;
    const inactiveCnt =
      (Number(data.disabled_count) || 0) +
      (Number(data.expired_count) || 0) +
      (Number(data.exhausted_count) || 0);
    const totalCnt = Number(data.total_count) || 0;

    const activeBadge = document.getElementById('adminPromoActiveBadge');
    const inactiveBadge = document.getElementById('adminPromoInactiveBadge');
    const totalBadge = document.getElementById('adminPromoTotalBadge');
    const tabBadge = document.getElementById('adminTabActivePromoBadge');

    if (activeBadge) {
      activeBadge.textContent = t('admin_promo_active_badge', `Hoạt động: ${activeCnt}`, { count: activeCnt });
    }
    if (inactiveBadge) {
      inactiveBadge.textContent = t('admin_promo_inactive_badge', `Tạm ngưng / Hết hạn: ${inactiveCnt}`, { count: inactiveCnt });
    }
    if (totalBadge) {
      totalBadge.textContent = t('admin_promo_total_badge', `${totalCnt} mã`, { count: totalCnt });
    }
    if (tabBadge) {
      tabBadge.textContent = String(activeCnt);
      tabBadge.style.display = activeCnt > 0 ? 'inline-flex' : 'none';
    }

    const tbody = document.getElementById('adminPromoTableBody');
    const emptyEl = document.getElementById('adminPromoTableEmpty');
    const emptyTitle = document.getElementById('adminPromoEmptyTitle');
    const emptyDesc = document.getElementById('adminPromoEmptyDesc');
    const tableEl = document.getElementById('adminPromoTable');
    const pageInfo = document.getElementById('adminPromoPaginationInfo');
    const pageBadge = document.getElementById('adminPromoCurrentPageBadge');
    const prevBtn = document.getElementById('btnAdminPromoPrevPage');
    const nextBtn = document.getElementById('btnAdminPromoNextPage');

    promoTotalPages = data.total_pages || 1;
    const currentPg = data.page || 1;
    if (pageInfo) {
      pageInfo.textContent = t(
        'admin_promo_pagination_info',
        `Trang ${currentPg} / ${promoTotalPages} (Tổng ${totalCnt} mã)`,
        { current: currentPg, total: promoTotalPages, count: totalCnt }
      );
    }
    if (pageBadge) pageBadge.textContent = String(currentPg);
    if (prevBtn) prevBtn.disabled = currentPg <= 1;
    if (nextBtn) nextBtn.disabled = currentPg >= promoTotalPages;

    if (!tbody) return;
    tbody.innerHTML = '';

    const items = data.items || [];
    if (items.length === 0) {
      if (tableEl) tableEl.style.display = 'none';
      if (emptyEl) emptyEl.style.display = 'block';
      if (emptyTitle) emptyTitle.textContent = t('admin_promo_empty_title', 'Chưa có mã giảm giá nào');
      if (emptyDesc) {
        emptyDesc.textContent = t(
          'admin_promo_empty_desc',
          'Bấm "Tạo mã giảm giá" để khởi tạo chiến dịch ưu đãi đầu tiên cho gói Pro / Ultra.'
        );
      }
      return;
    }

    if (tableEl) tableEl.style.display = 'table';
    if (emptyEl) emptyEl.style.display = 'none';

    const editLabel = escapeHtml(t('admin_promo_btn_edit', 'Sửa'));
    const disableLabel = escapeHtml(t('admin_promo_btn_disable', 'Tắt'));
    const enableLabel = escapeHtml(t('admin_promo_btn_enable', 'Bật'));
    const deleteLabel = escapeHtml(t('admin_promo_btn_delete', 'Xóa'));
    const unlimitedLabel = escapeHtml(t('admin_promo_unlimited', 'Không giới hạn'));
    const noExpiryLabel = escapeHtml(t('admin_promo_no_expiry', 'Không hết hạn'));

    items.forEach((promo) => {
      const tr = document.createElement('tr');
      const safeCode = escapeHtml(promo.code || '');
      const safeDesc = promo.description ? `<div class="promo-code-desc">${escapeHtml(promo.description)}</div>` : '';

      const isPercent = promo.discount_type === 'percent';
      const mainDiscount = isPercent
        ? `-${Number(promo.discount_value || 0)}%`
        : `-${formatPromoVnd(promo.discount_value || 0)}`;
      const capSub = isPercent && promo.max_discount_vnd
        ? `<div class="promo-sub-meta">${escapeHtml(t('admin_promo_max_cap', `Tối đa ${formatPromoVnd(promo.max_discount_vnd)}`, { amount: formatPromoVnd(promo.max_discount_vnd) }))}</div>`
        : '';

      const planScope = String(promo.applicable_plan || 'all').toLowerCase();
      const planCls = planScope.startsWith('ultra')
        ? 'tx-plan-pill ultra'
        : (planScope.startsWith('pro') ? 'tx-plan-pill yearly' : 'tx-plan-pill');
      const safePlanLabel = escapeHtml(getPromoPlanLabel(planScope));

      const usedCnt = Number(promo.used_count || 0);
      const usageTop = promo.max_uses !== null && promo.max_uses !== undefined
        ? `${usedCnt} / ${promo.max_uses}`
        : `${usedCnt} / ${unlimitedLabel}`;
      const perUserMeta = escapeHtml(
        t('admin_promo_per_user', `${promo.per_user_limit || 1} lượt/user`, { count: promo.per_user_limit || 1 })
      );

      let scheduleHtml = `<span class="date-mono">${noExpiryLabel}</span>`;
      if (promo.starts_at || promo.expires_at) {
        const parts = [];
        if (promo.starts_at) {
          parts.push(
            escapeHtml(t('admin_promo_schedule_from', `Từ ${formatDate(promo.starts_at)}`, { date: formatDate(promo.starts_at) }))
          );
        }
        if (promo.expires_at) {
          parts.push(
            escapeHtml(t('admin_promo_schedule_until', `Đến ${formatDate(promo.expires_at)}`, { date: formatDate(promo.expires_at) }))
          );
        }
        scheduleHtml = `<div class="promo-schedule-cell date-mono">${parts.join('<br>')}</div>`;
      }

      const stMeta = getPromoStatusMeta(promo.effective_status);
      const toggleText = promo.is_active ? disableLabel : enableLabel;
      const toggleNext = promo.is_active ? 'false' : 'true';

      tr.innerHTML = `
        <td>
          <div class="promo-code-cell">
            <span class="tx-code-chip font-mono">${safeCode}</span>
            ${safeDesc}
          </div>
        </td>
        <td>
          <div class="promo-discount-cell">
            <span class="tx-amount-mono">${escapeHtml(mainDiscount)}</span>
            ${capSub}
          </div>
        </td>
        <td><span class="${planCls}">${safePlanLabel}</span></td>
        <td>
          <div class="promo-usage-cell">
            <span class="font-mono">${usageTop}</span>
            <div class="promo-sub-meta">${perUserMeta}</div>
          </div>
        </td>
        <td>${scheduleHtml}</td>
        <td><span class="promo-status-pill ${stMeta.cls}"><span class="tx-status-dot"></span>${escapeHtml(stMeta.label)}</span></td>
        <td class="text-right">
          <div class="user-actions-group">
            <button type="button" class="btn-action btn-promo-edit" data-promo-action="edit" data-promo-id="${promo.id}">${editLabel}</button>
            <button type="button" class="btn-action btn-promo-toggle" data-promo-action="toggle" data-promo-id="${promo.id}" data-promo-next="${toggleNext}" data-promo-code="${safeCode}">${toggleText}</button>
            <button type="button" class="btn-tx-reject btn-promo-delete" data-promo-action="delete" data-promo-id="${promo.id}" data-promo-code="${safeCode}">${deleteLabel}</button>
          </div>
        </td>
      `;
      tbody.appendChild(tr);
    });
  }

  function openPromoCodeModal(promoItem = null) {
    const modal = document.getElementById('adminPromoCodeModal');
    if (!modal) return;

    const isEdit = Boolean(promoItem && promoItem.id);
    editingPromoId = isEdit ? Number(promoItem.id) : null;

    const titleEl = document.getElementById('adminPromoModalTitle');
    const codeBadgeEl = document.getElementById('adminPromoModalCodeBadge');
    const codeInput = document.getElementById('promoFormCode');
    const planInput = document.getElementById('promoFormApplicablePlan');
    const typeInput = document.getElementById('promoFormDiscountType');
    const valueInput = document.getElementById('promoFormDiscountValue');
    const maxDiscInput = document.getElementById('promoFormMaxDiscount');
    const maxUsesInput = document.getElementById('promoFormMaxUses');
    const perUserInput = document.getElementById('promoFormPerUserLimit');
    const startsInput = document.getElementById('promoFormStartsAt');
    const expiresInput = document.getElementById('promoFormExpiresAt');
    const descInput = document.getElementById('promoFormDescription');
    const activeInput = document.getElementById('promoFormIsActive');

    if (titleEl) {
      titleEl.textContent = isEdit
        ? t('admin_promo_modal_edit_title', 'Chỉnh sửa mã giảm giá')
        : t('admin_promo_modal_create_title', 'Tạo mã giảm giá mới');
    }
    if (codeBadgeEl) {
      if (isEdit && promoItem.code) {
        codeBadgeEl.textContent = promoItem.code;
        codeBadgeEl.style.display = 'inline-flex';
      } else {
        codeBadgeEl.textContent = '';
        codeBadgeEl.style.display = 'none';
      }
    }

    if (codeInput) {
      codeInput.value = isEdit ? (promoItem.code || '') : '';
      codeInput.disabled = isEdit;
    }
    if (planInput) planInput.value = isEdit ? (promoItem.applicable_plan || 'all') : 'all';
    if (typeInput) typeInput.value = isEdit ? (promoItem.discount_type || 'percent') : 'percent';
    if (valueInput) valueInput.value = isEdit && promoItem.discount_value !== undefined ? String(promoItem.discount_value) : '';
    if (maxDiscInput) maxDiscInput.value = isEdit && promoItem.max_discount_vnd ? String(promoItem.max_discount_vnd) : '';
    if (maxUsesInput) maxUsesInput.value = isEdit && promoItem.max_uses ? String(promoItem.max_uses) : '';
    if (perUserInput) perUserInput.value = isEdit && promoItem.per_user_limit ? String(promoItem.per_user_limit) : '1';
    if (startsInput) startsInput.value = isEdit ? toDateTimeLocalValue(promoItem.starts_at) : '';
    if (expiresInput) expiresInput.value = isEdit ? toDateTimeLocalValue(promoItem.expires_at) : '';
    if (descInput) descInput.value = isEdit && promoItem.description ? promoItem.description : '';
    if (activeInput) activeInput.checked = isEdit ? Boolean(promoItem.is_active) : true;

    syncPromoMaxDiscountVisibility();
    setPromoModalAlert('');
    modal.style.display = 'flex';
  }

  function closePromoCodeModal() {
    const modal = document.getElementById('adminPromoCodeModal');
    if (modal) modal.style.display = 'none';
    editingPromoId = null;
    setPromoModalAlert('');
  }

  async function savePromoCodeForm(event) {
    if (event && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    if (isSavingPromo) return;

    const token = getStoredToken();
    if (!token) return;

    const codeInput = document.getElementById('promoFormCode');
    const planInput = document.getElementById('promoFormApplicablePlan');
    const typeInput = document.getElementById('promoFormDiscountType');
    const valueInput = document.getElementById('promoFormDiscountValue');
    const maxDiscInput = document.getElementById('promoFormMaxDiscount');
    const maxUsesInput = document.getElementById('promoFormMaxUses');
    const perUserInput = document.getElementById('promoFormPerUserLimit');
    const startsInput = document.getElementById('promoFormStartsAt');
    const expiresInput = document.getElementById('promoFormExpiresAt');
    const descInput = document.getElementById('promoFormDescription');
    const activeInput = document.getElementById('promoFormIsActive');

    const normalizedCode = String(codeInput ? codeInput.value : '').trim().toUpperCase();
    const discountType = typeInput ? typeInput.value : 'percent';
    const discountValue = parseInt(valueInput ? valueInput.value : '', 10);
    const maxDiscountRaw = String(maxDiscInput ? maxDiscInput.value : '').trim();
    const maxUsesRaw = String(maxUsesInput ? maxUsesInput.value : '').trim();
    const perUserLimit = parseInt(perUserInput ? perUserInput.value : '1', 10) || 1;

    if (!editingPromoId && !/^[A-Z0-9_-]{3,50}$/.test(normalizedCode)) {
      setPromoModalAlert(
        t('admin_promo_validation_code', 'Vui lòng nhập mã giảm giá hợp lệ (3-50 ký tự chữ, số, _ hoặc -).')
      );
      return;
    }
    if (isNaN(discountValue) || discountValue < 1) {
      setPromoModalAlert(t('admin_promo_validation_value', 'Vui lòng nhập giá trị giảm hợp lệ.'));
      return;
    }

    const payload = {
      description: descInput && descInput.value.trim() ? descInput.value.trim() : null,
      discount_type: discountType,
      discount_value: discountValue,
      max_discount_vnd: discountType === 'percent' && maxDiscountRaw ? parseInt(maxDiscountRaw, 10) : null,
      applicable_plan: planInput ? planInput.value : 'all',
      max_uses: maxUsesRaw ? parseInt(maxUsesRaw, 10) : null,
      per_user_limit: perUserLimit,
      starts_at: fromDateTimeLocalValue(startsInput ? startsInput.value : ''),
      expires_at: fromDateTimeLocalValue(expiresInput ? expiresInput.value : ''),
      is_active: activeInput ? Boolean(activeInput.checked) : true,
    };

    const isEdit = Boolean(editingPromoId);
    if (!isEdit) {
      payload.code = normalizedCode;
    }

    const url = isEdit
      ? `${API_BASE_URL}/api/admin/promo-codes/${encodeURIComponent(editingPromoId)}`
      : `${API_BASE_URL}/api/admin/promo-codes`;
    const method = isEdit ? 'PATCH' : 'POST';

    const saveBtn = document.getElementById('btnSaveAdminPromo');
    const saveBtnText = document.getElementById('btnSaveAdminPromoText');
    isSavingPromo = true;
    setPromoModalAlert('');
    if (saveBtn) saveBtn.disabled = true;
    if (saveBtnText) saveBtnText.textContent = t('admin_promo_btn_saving', 'Đang lưu...');

    try {
      const res = await fetch(url, {
        method,
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json && json.success) {
        const savedCode = (json.data && json.data.code) || normalizedCode;
        closePromoCodeModal();
        notifyUser(
          isEdit
            ? t('admin_promo_save_success_update', `Đã cập nhật mã giảm giá ${savedCode} thành công.`, { code: savedCode })
            : t('admin_promo_save_success_create', `Đã tạo mã giảm giá ${savedCode} thành công.`, { code: savedCode }),
          'success'
        );
        await fetchAdminPromoCodes(isEdit ? promoPage : 1);
      } else {
        const detailMsg =
          (json && json.details && Array.isArray(json.details) && json.details[0] && json.details[0].message) ||
          (json && (json.message || json.detail)) ||
          t('admin_promo_save_failed', 'Không thể lưu mã giảm giá. Vui lòng kiểm tra lại thông tin.');
        setPromoModalAlert(detailMsg);
      }
    } catch (err) {
      console.error('[PDF-Lingua Admin] Error saving promo code:', err);
      setPromoModalAlert(t('admin_promo_save_conn_error', 'Lỗi kết nối máy chủ khi lưu mã giảm giá.'));
    } finally {
      isSavingPromo = false;
      if (saveBtn) saveBtn.disabled = false;
      if (saveBtnText) saveBtnText.textContent = t('admin_promo_btn_save', 'Lưu mã giảm giá');
    }
  }

  async function togglePromoCodeActive(promoId, nextActive, codeLabel) {
    const token = getStoredToken();
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/promo-codes/${encodeURIComponent(promoId)}`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({ is_active: Boolean(nextActive) }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json && json.success) {
        notifyUser(
          t('admin_promo_toggle_success', `Đã cập nhật trạng thái mã giảm giá ${codeLabel}.`, { code: codeLabel }),
          'success'
        );
        await fetchAdminPromoCodes(promoPage);
      } else {
        notifyUser((json && json.message) || t('admin_promo_toggle_failed', 'Không thể đổi trạng thái mã giảm giá.'), 'error');
      }
    } catch (err) {
      console.error('[PDF-Lingua Admin] Error toggling promo code:', err);
      notifyUser(t('admin_promo_toggle_failed', 'Không thể đổi trạng thái mã giảm giá.'), 'error');
    }
  }

  function confirmDeletePromoCode(promoId, codeLabel) {
    openConfirmModal({
      title: t('admin_promo_delete_confirm_title', 'Xóa mã giảm giá'),
      desc: t(
        'admin_promo_delete_confirm_desc',
        'Mã chưa có giao dịch sẽ bị xóa vĩnh viễn. Nếu mã đã phát sinh giao dịch, hệ thống sẽ tự động chuyển sang trạng thái tạm ngưng để bảo toàn lịch sử đối soát.'
      ),
      email: codeLabel,
      actionType: 'lock',
      confirmBtnText: t('admin_promo_delete_confirm_btn', 'Xác nhận xóa'),
      onConfirm: () => executeDeletePromoCode(promoId, codeLabel),
    });
  }

  async function executeDeletePromoCode(promoId, codeLabel) {
    const token = getStoredToken();
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/promo-codes/${encodeURIComponent(promoId)}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Accept': 'application/json',
        },
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json && json.success) {
        const wasDeactivated = json.data && json.data.action === 'deactivated';
        notifyUser(
          wasDeactivated
            ? t('admin_promo_deactivated_success', `Mã ${codeLabel} đã có giao dịch nên đã được chuyển sang trạng thái tạm ngưng.`, { code: codeLabel })
            : t('admin_promo_delete_success', `Đã xóa mã giảm giá ${codeLabel} thành công.`, { code: codeLabel }),
          'success'
        );
        await fetchAdminPromoCodes(promoPage);
      } else {
        notifyUser((json && json.message) || t('admin_promo_delete_failed', 'Không thể xóa mã giảm giá.'), 'error');
      }
    } catch (err) {
      console.error('[PDF-Lingua Admin] Error deleting promo code:', err);
      notifyUser(t('admin_promo_delete_conn_error', 'Lỗi kết nối máy chủ khi xóa mã giảm giá.'), 'error');
    }
  }

  // ── API Fetch & Actions: User Feedbacks & Bug Reports ──────────────────────
  function getFeedbackTopicMeta(topic) {
    const map = {
      bug: { label: t('admin_fb_topic_bug', 'Báo lỗi OCR / Dịch'), cls: 'bug' },
      feature: { label: t('admin_fb_topic_feature', 'Đề xuất tính năng'), cls: 'feature' },
      support: { label: t('admin_fb_topic_support', 'Hỗ trợ sử dụng'), cls: 'support' },
      other: { label: t('admin_fb_topic_other', 'Ý kiến khác'), cls: 'other' },
    };
    const key = String(topic || 'other').toLowerCase();
    return map[key] || { label: String(topic || 'other'), cls: 'other' };
  }

  function getFeedbackStatusMeta(status) {
    const map = {
      pending: { label: t('admin_fb_status_pending', 'Chờ xử lý'), cls: 'pending' },
      in_progress: { label: t('admin_fb_status_in_progress', 'Đang xử lý'), cls: 'in_progress' },
      resolved: { label: t('admin_fb_status_resolved', 'Đã giải quyết'), cls: 'resolved' },
      rejected: { label: t('admin_fb_status_rejected', 'Đã từ chối'), cls: 'rejected' },
    };
    const key = String(status || 'pending').toLowerCase();
    return map[key] || { label: String(status || 'pending'), cls: 'pending' };
  }

  function getRoleDisplayLabel(role) {
    const key = String(role || '').toLowerCase();
    if (key === 'admin') return t('common_admin', 'Quản trị');
    if (key === 'ultra') return 'ULTRA';
    if (key === 'pro') return 'PRO';
    if (key === 'free') return t('common_free', 'Miễn phí');
    return t('admin_fb_guest_label', 'Khách');
  }

  function renderAdminFeedbackLoading() {
    const tbody = document.getElementById('adminFbTableBody');
    const tableEl = document.getElementById('adminFbTable');
    const emptyEl = document.getElementById('adminFbTableEmpty');
    if (!tbody) return;
    if (tableEl) tableEl.style.display = 'table';
    if (emptyEl) emptyEl.style.display = 'none';
    const loadingText = escapeHtml(t('admin_fb_loading', 'Đang tải danh sách phản hồi...'));
    tbody.innerHTML = `<tr><td colspan="7" class="text-center date-mono">${loadingText}</td></tr>`;
  }

  function renderAdminFeedbackLoadError(errorMsg) {
    const tbody = document.getElementById('adminFbTableBody');
    const tableEl = document.getElementById('adminFbTable');
    const emptyEl = document.getElementById('adminFbTableEmpty');
    const emptyTitle = document.getElementById('adminFbEmptyTitle');
    const emptyDesc = document.getElementById('adminFbEmptyDesc');
    if (tbody) tbody.innerHTML = '';
    if (tableEl) tableEl.style.display = 'none';
    if (emptyEl) emptyEl.style.display = 'block';
    if (emptyTitle) {
      emptyTitle.textContent = t('admin_fb_load_error_title', 'Không thể tải danh sách phản hồi');
    }
    if (emptyDesc) {
      emptyDesc.textContent = errorMsg || t(
        'admin_fb_load_error_desc',
        'Đã xảy ra lỗi kết nối khi tải dữ liệu phản hồi. Vui lòng thử làm mới lại.'
      );
    }
  }

  async function fetchAdminFeedbacks(page = 1) {
    const token = getStoredToken();
    if (!token) return;

    fbPage = Math.max(1, page || 1);
    const params = new URLSearchParams({
      page: String(fbPage),
      limit: String(currentLimit),
    });
    if (fbSearch && fbSearch.trim()) params.append('search', fbSearch.trim());
    if (fbTopicFilter && fbTopicFilter !== 'all') params.append('topic', fbTopicFilter);
    if (fbStatusFilter && fbStatusFilter !== 'all') params.append('status', fbStatusFilter);

    if (!lastFeedbacksData) {
      renderAdminFeedbackLoading();
    }

    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/feedbacks?${params.toString()}`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Accept': 'application/json',
        },
      });
      if (res.status === 200) {
        const json = await res.json();
        renderAdminFeedbacks(json.data);
      } else if (res.status === 401 || res.status === 403) {
        notifyUser(t('admin_session_expired_toast', 'Phiên làm việc hết hạn hoặc bạn không có quyền Admin.'), 'error');
        closeFeedbackDetailModal(true);
        closeAdminView();
      } else {
        let errJson = null;
        try { errJson = await res.json(); } catch (_e) {}
        const msg = (errJson && errJson.message) || t('admin_fb_load_error_title', 'Không thể tải danh sách phản hồi');
        renderAdminFeedbackLoadError(msg);
        notifyUser(msg, 'error');
      }
    } catch (err) {
      console.error('[PDF-Lingua Admin] Error loading feedbacks:', err);
      const msg = t(
        'admin_fb_load_error_desc',
        'Đã xảy ra lỗi kết nối khi tải dữ liệu phản hồi. Vui lòng thử làm mới lại.'
      );
      renderAdminFeedbackLoadError(msg);
    }
  }

  function renderAdminFeedbacks(data) {
    if (!data) return;
    lastFeedbacksData = data;
    const locale = getLocale();

    const pendingCnt = data.pending_count || 0;
    const inProgCnt = data.in_progress_count || 0;
    const resolvedCnt = data.resolved_count || 0;
    const totalCnt = data.total_count || 0;

    const pendingBadge = document.getElementById('adminFbPendingBadge');
    const inProgBadge = document.getElementById('adminFbInProgressBadge');
    const resolvedBadge = document.getElementById('adminFbResolvedBadge');
    const totalBadge = document.getElementById('adminFbTotalBadge');
    const tabPendingBadge = document.getElementById('adminTabPendingFbBadge');

    if (pendingBadge) {
      pendingBadge.textContent = t('admin_fb_pending_badge', `Chờ xử lý: ${pendingCnt}`, { count: pendingCnt });
    }
    if (inProgBadge) {
      inProgBadge.textContent = t('admin_fb_in_progress_badge', `Đang xử lý: ${inProgCnt}`, { count: inProgCnt });
    }
    if (resolvedBadge) {
      resolvedBadge.textContent = t('admin_fb_resolved_badge', `Đã giải quyết: ${resolvedCnt}`, { count: resolvedCnt });
    }
    if (totalBadge) {
      totalBadge.textContent = t('admin_fb_total_badge', `${totalCnt} phản hồi`, { count: totalCnt });
    }
    if (tabPendingBadge) {
      tabPendingBadge.textContent = String(pendingCnt);
      tabPendingBadge.style.display = pendingCnt > 0 ? 'inline-flex' : 'none';
    }

    const tbody = document.getElementById('adminFbTableBody');
    const emptyEl = document.getElementById('adminFbTableEmpty');
    const emptyTitle = document.getElementById('adminFbEmptyTitle');
    const emptyDesc = document.getElementById('adminFbEmptyDesc');
    const tableEl = document.getElementById('adminFbTable');
    const pageInfo = document.getElementById('adminFbPaginationInfo');
    const pageBadge = document.getElementById('adminFbCurrentPageBadge');
    const prevBtn = document.getElementById('btnAdminFbPrevPage');
    const nextBtn = document.getElementById('btnAdminFbNextPage');

    fbTotalPages = data.total_pages || 1;
    const currentPageNum = data.page || 1;
    fbPage = currentPageNum;

    if (pageInfo) {
      pageInfo.textContent = t(
        'admin_fb_pagination_info',
        `Trang ${currentPageNum} / ${fbTotalPages} (Tổng ${totalCnt} phản hồi)`,
        { current: currentPageNum, total: fbTotalPages, count: totalCnt }
      );
    }
    if (pageBadge) pageBadge.textContent = String(currentPageNum);
    if (prevBtn) prevBtn.disabled = currentPageNum <= 1;
    if (nextBtn) nextBtn.disabled = currentPageNum >= fbTotalPages;

    if (!tbody) return;
    tbody.innerHTML = '';

    const items = data.items || [];
    if (items.length === 0) {
      if (tableEl) tableEl.style.display = 'none';
      if (emptyEl) emptyEl.style.display = 'block';
      const hasActiveFilters = Boolean(
        (fbSearch && fbSearch.trim()) ||
        (fbTopicFilter && fbTopicFilter !== 'all') ||
        (fbStatusFilter && fbStatusFilter !== 'all')
      );
      if (emptyTitle) {
        emptyTitle.textContent = hasActiveFilters
          ? t('admin_fb_empty_filtered_title', 'Không tìm thấy phản hồi phù hợp')
          : t('admin_fb_empty_title', 'Chưa có phản hồi hoặc báo cáo lỗi nào');
      }
      if (emptyDesc) {
        emptyDesc.textContent = hasActiveFilters
          ? t('admin_fb_empty_filtered_desc', 'Không có phản hồi nào khớp với từ khóa tìm kiếm hoặc bộ lọc chủ đề/trạng thái hiện tại.')
          : t('admin_fb_empty_desc', 'Các góp ý và báo cáo lỗi do người dùng gửi từ mục Liên hệ sẽ hiển thị tại đây để bạn theo dõi và xử lý.');
      }
      return;
    }

    if (tableEl) tableEl.style.display = 'table';
    if (emptyEl) emptyEl.style.display = 'none';

    const guestLabel = escapeHtml(t('admin_fb_guest_label', 'Khách'));
    const notesLabel = escapeHtml(t('admin_fb_has_notes', 'Ghi chú'));
    const detailBtnText = escapeHtml(t('admin_fb_btn_detail', 'Chi tiết'));

    items.forEach((fb) => {
      const tr = document.createElement('tr');
      const safeId = Number(fb.id) || 0;
      const safeName = escapeHtml(fb.name || '--');
      const safeEmail = escapeHtml(fb.email || '--');
      const safePreview = escapeHtml(fb.message_preview || fb.message || '');
      const topicMeta = getFeedbackTopicMeta(fb.topic);
      const statusMeta = getFeedbackStatusMeta(fb.status);
      const dateStr = fb.created_at ? new Date(fb.created_at).toLocaleString(locale) : '--';

      let senderBadgeHtml = `<span class="fb-guest-badge">${guestLabel}</span>`;
      if (fb.user_id && fb.user_role) {
        const roleKey = String(fb.user_role).toLowerCase();
        const safeRoleCls = ['free', 'pro', 'ultra', 'admin'].includes(roleKey) ? roleKey : 'free';
        senderBadgeHtml = `<span class="role-badge ${safeRoleCls}">${escapeHtml(getRoleDisplayLabel(safeRoleCls))}</span>`;
      }

      const notesChipHtml = fb.has_admin_notes
        ? `<span class="fb-notes-tag">${notesLabel}</span>`
        : '';

      tr.innerHTML = `
        <td><span class="user-id-mono">#${safeId}</span></td>
        <td>
          <div class="fb-sender-cell">
            <div class="fb-sender-top">
              <span class="user-cell-name">${safeName}</span>
              ${senderBadgeHtml}
            </div>
            <div class="user-cell-email">${safeEmail}</div>
          </div>
        </td>
        <td><span class="fb-topic-pill ${topicMeta.cls}">${escapeHtml(topicMeta.label)}</span></td>
        <td>
          <div class="fb-preview-wrap">
            <span class="fb-preview-text" title="${safePreview}">${safePreview}</span>
            ${notesChipHtml}
          </div>
        </td>
        <td><span class="fb-status-pill ${statusMeta.cls}"><span class="tx-status-dot"></span>${escapeHtml(statusMeta.label)}</span></td>
        <td><span class="date-mono">${escapeHtml(dateStr)}</span></td>
        <td class="text-right">
          <button type="button" class="btn-fb-detail" data-fb-action="detail" data-fb-id="${safeId}">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
            ${detailBtnText}
          </button>
        </td>
      `;
      tbody.appendChild(tr);
    });
  }

  function showFbDetailModalAlert(message, type) {
    const alertEl = document.getElementById('fbDetailModalAlert');
    if (!alertEl) return;
    if (!message) {
      alertEl.textContent = '';
      alertEl.className = 'form-alert';
      alertEl.style.display = 'none';
      return;
    }
    alertEl.className = type === 'error' ? 'form-alert alert-error' : 'form-alert alert-success';
    alertEl.textContent = message;
    alertEl.style.display = 'flex';
  }

  function renderFeedbackDetailModal(detail, opts = {}) {
    if (!detail) return;
    lastFeedbackDetailData = detail;
    const locale = getLocale();

    const idBadge = document.getElementById('fbModalIdBadge');
    const senderName = document.getElementById('fbDetailSenderName');
    const senderEmail = document.getElementById('fbDetailSenderEmail');
    const accountMeta = document.getElementById('fbDetailAccountMeta');
    const topicBadge = document.getElementById('fbDetailTopicBadge');
    const statusBadge = document.getElementById('fbDetailStatusBadge');
    const createdAt = document.getElementById('fbDetailCreatedAt');
    const updatedAt = document.getElementById('fbDetailUpdatedAt');
    const msgBox = document.getElementById('fbDetailMessage');
    const statusSelect = document.getElementById('fbDetailStatusSelect');
    const notesInput = document.getElementById('fbDetailAdminNotes');

    if (idBadge) idBadge.textContent = `#${detail.id || 0}`;
    if (senderName) senderName.textContent = detail.name || '--';
    if (senderEmail) senderEmail.textContent = detail.email || '--';

    if (accountMeta) {
      if (detail.user_id) {
        const linkedEmail = detail.user_email || detail.email || `#${detail.user_id}`;
        const roleName = getRoleDisplayLabel(detail.user_role || 'free');
        accountMeta.textContent = t(
          'admin_fb_account_linked',
          `Tài khoản: ${linkedEmail} (${roleName})`,
          { email: linkedEmail, role: roleName }
        );
      } else {
        accountMeta.textContent = t('admin_fb_account_guest', 'Khách vãng lai (Chưa đăng nhập)');
      }
    }

    const topicMeta = getFeedbackTopicMeta(detail.topic);
    if (topicBadge) {
      topicBadge.className = `fb-topic-pill ${topicMeta.cls}`;
      topicBadge.textContent = topicMeta.label;
    }

    const statusMeta = getFeedbackStatusMeta(detail.status);
    if (statusBadge) {
      statusBadge.className = `fb-status-pill ${statusMeta.cls}`;
      statusBadge.innerHTML = `<span class="tx-status-dot"></span>${escapeHtml(statusMeta.label)}`;
    }

    if (createdAt) {
      createdAt.textContent = detail.created_at ? new Date(detail.created_at).toLocaleString(locale) : '--';
    }
    if (updatedAt) {
      updatedAt.textContent = detail.updated_at ? new Date(detail.updated_at).toLocaleString(locale) : '--';
    }
    if (msgBox) {
      msgBox.textContent = detail.message || '';
    }

    if (!opts.preserveInputs) {
      if (statusSelect) {
        statusSelect.value = detail.status || 'pending';
      }
      if (notesInput) {
        notesInput.value = detail.admin_notes || '';
      }
    }
  }

  async function openFeedbackDetailModal(feedbackId) {
    const token = getStoredToken();
    const user = getCurrentUser();
    if (!token || !user || user.role !== 'admin') {
      notifyUser(t('admin_forbidden_toast', 'Bạn không có quyền truy cập bảng quản trị.'), 'error');
      return false;
    }

    const numId = parseInt(feedbackId, 10);
    if (!numId || isNaN(numId)) return false;

    activeFeedbackId = numId;
    showFbDetailModalAlert('', '');

    const modal = document.getElementById('adminFeedbackDetailModal');
    const loadingEl = document.getElementById('fbModalLoading');
    const contentEl = document.getElementById('fbModalBodyContent');
    const idBadge = document.getElementById('fbModalIdBadge');

    if (idBadge) idBadge.textContent = `#${numId}`;
    if (loadingEl) loadingEl.style.display = 'block';
    if (contentEl) contentEl.style.display = 'none';
    if (modal) modal.style.display = 'flex';

    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/feedbacks/${numId}`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Accept': 'application/json',
        },
      });

      if (res.status === 200) {
        const json = await res.json();
        if (loadingEl) loadingEl.style.display = 'none';
        if (contentEl) contentEl.style.display = 'block';
        renderFeedbackDetailModal(json.data);
        return true;
      }

      if (res.status === 401 || res.status === 403) {
        closeFeedbackDetailModal(true);
        closeAdminView();
        notifyUser(t('admin_session_expired_toast', 'Phiên làm việc hết hạn hoặc bạn không có quyền Admin.'), 'error');
        return false;
      }

      let errJson = null;
      try { errJson = await res.json(); } catch (_e) {}
      const errMsg = (errJson && errJson.message) || t('admin_fb_detail_failed', 'Không thể tải chi tiết phản hồi.');
      closeFeedbackDetailModal(true);
      notifyUser(errMsg, 'error');
      return false;
    } catch (err) {
      console.error('[PDF-Lingua Admin] Feedback detail error:', err);
      closeFeedbackDetailModal(true);
      notifyUser(t('admin_fb_detail_failed', 'Không thể tải chi tiết phản hồi.'), 'error');
      return false;
    }
  }

  function closeFeedbackDetailModal(force = false) {
    if (isSavingFeedbackStatus && !force) return;
    const modal = document.getElementById('adminFeedbackDetailModal');
    if (modal) modal.style.display = 'none';
    activeFeedbackId = null;
    lastFeedbackDetailData = null;
    showFbDetailModalAlert('', '');
  }

  async function saveFeedbackStatusUpdate(e) {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }
    if (!activeFeedbackId || isSavingFeedbackStatus) return false;

    const token = getStoredToken();
    const user = getCurrentUser();
    if (!token || !user || user.role !== 'admin') {
      notifyUser(t('admin_forbidden_toast', 'Bạn không có quyền truy cập bảng quản trị.'), 'error');
      return false;
    }

    const statusSelect = document.getElementById('fbDetailStatusSelect');
    const notesInput = document.getElementById('fbDetailAdminNotes');
    const btnSave = document.getElementById('btnSaveAdminFbStatus');

    const selectedStatus = statusSelect && statusSelect.value ? statusSelect.value.trim().toLowerCase() : 'pending';
    if (!['pending', 'in_progress', 'resolved', 'rejected'].includes(selectedStatus)) {
      const invalidMsg = t('admin_fb_update_failed', 'Không thể cập nhật trạng thái phản hồi.');
      showFbDetailModalAlert(invalidMsg, 'error');
      return false;
    }

    const notesVal = notesInput ? notesInput.value : '';
    showFbDetailModalAlert('', '');

    isSavingFeedbackStatus = true;
    if (btnSave) {
      btnSave.disabled = true;
      btnSave.innerHTML = `<span>${escapeHtml(t('admin_fb_saving', 'Đang lưu...'))}</span>`;
    }

    try {
      const targetId = activeFeedbackId;
      const res = await fetch(`${API_BASE_URL}/api/admin/feedbacks/${targetId}/status`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({
          status: selectedStatus,
          admin_notes: notesVal,
        }),
      });

      let json = null;
      try { json = await res.json(); } catch (_e) {}

      if (res.ok && json && json.success !== false) {
        if (json.data) {
          renderFeedbackDetailModal(json.data);
        }
        const okMsg = t(
          'admin_fb_update_success',
          `Đã cập nhật trạng thái phản hồi #${targetId} thành công.`,
          { id: targetId }
        );
        notifyUser(okMsg, 'success');
        isSavingFeedbackStatus = false;
        closeFeedbackDetailModal(true);
        await fetchAdminFeedbacks(fbPage);
        return true;
      }

      if (res.status === 401 || res.status === 403) {
        isSavingFeedbackStatus = false;
        closeFeedbackDetailModal(true);
        closeAdminView();
        notifyUser(t('admin_session_expired_toast', 'Phiên làm việc hết hạn hoặc bạn không có quyền Admin.'), 'error');
        return false;
      }

      const failMsg = (json && json.message) || t('admin_fb_update_failed', 'Không thể cập nhật trạng thái phản hồi.');
      showFbDetailModalAlert(failMsg, 'error');
      notifyUser(failMsg, 'error');
      return false;
    } catch (err) {
      console.error('[PDF-Lingua Admin] Feedback update error:', err);
      const netMsg = t('admin_fb_update_failed', 'Không thể cập nhật trạng thái phản hồi.');
      showFbDetailModalAlert(netMsg, 'error');
      notifyUser(netMsg, 'error');
      return false;
    } finally {
      isSavingFeedbackStatus = false;
      if (btnSave) {
        btnSave.disabled = false;
        btnSave.innerHTML = `<span data-i18n="admin_fb_btn_save">${escapeHtml(t('admin_fb_btn_save', 'Lưu cập nhật'))}</span>`;
      }
    }
  }

  // ── Event Bindings ──────────────────────────────────────────────────────────
  function initAdminEvents() {
    // 1. Navigation Buttons (Admin navigation handled via left sidebar #sideNavAdmin)
    const btnRefresh = document.getElementById('btnRefreshAdminData');
    if (btnRefresh) {
      btnRefresh.addEventListener('click', () => {
        btnRefresh.classList.add('loading');
        loadAllAdminData();
        setTimeout(() => btnRefresh.classList.remove('loading'), 600);
      });
    }

    // 2. Search Debounce
    const searchInput = document.getElementById('adminSearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => {
          currentSearch = e.target.value.trim();
          fetchAdminUsers(1);
        }, 300);
      });
    }

    // 3. Role & Status Filters
    const roleFilter = document.getElementById('adminRoleFilter');
    if (roleFilter) {
      roleFilter.addEventListener('change', (e) => {
        currentRole = e.target.value;
        fetchAdminUsers(1);
      });
    }

    const statusFilter = document.getElementById('adminStatusFilter');
    if (statusFilter) {
      statusFilter.addEventListener('change', (e) => {
        currentStatus = e.target.value;
        fetchAdminUsers(1);
      });
    }

    // 4. Pagination
    const btnPrev = document.getElementById('btnAdminPrevPage');
    if (btnPrev) {
      btnPrev.addEventListener('click', () => {
        if (currentPage > 1) {
          fetchAdminUsers(currentPage - 1);
        }
      });
    }

    const btnNext = document.getElementById('btnAdminNextPage');
    if (btnNext) {
      btnNext.addEventListener('click', () => {
        if (currentPage < totalPages) {
          fetchAdminUsers(currentPage + 1);
        }
      });
    }

    // 5. Table Action Delegation (Lock/Unlock/Role)
    const tableBody = document.getElementById('adminUsersTableBody');
    if (tableBody) {
      tableBody.addEventListener('click', (e) => {
        const btn = e.target.closest('.btn-action');
        if (!btn) return;

        const action = btn.getAttribute('data-action');
        const userId = parseInt(btn.getAttribute('data-user-id'), 10);
        const email = btn.getAttribute('data-user-email');

        if (!userId || isNaN(userId)) return;

        if (action === 'lock') {
          openConfirmModal({
            title: t('admin_confirm_lock_title', 'Khóa tài khoản người dùng'),
            desc: t(
              'admin_confirm_lock_desc',
              'Bạn có chắc chắn muốn KHÓA tài khoản này? Người dùng sẽ bị thu hồi quyền truy cập và bị từ chối mọi yêu cầu xử lý tài liệu ngay lập tức.'
            ),
            email: email,
            actionType: 'danger',
            onConfirm: async () => {
              await executeStatusUpdate(userId, false, email);
            },
          });
        } else if (action === 'unlock') {
          openConfirmModal({
            title: t('admin_confirm_unlock_title', 'Mở khóa tài khoản người dùng'),
            desc: t(
              'admin_confirm_unlock_desc',
              'Bạn có chắc chắn muốn MỞ KHÓA tài khoản này? Người dùng sẽ được phục hồi quyền đăng nhập và xử lý tài liệu.'
            ),
            email: email,
            actionType: 'success',
            onConfirm: async () => {
              await executeStatusUpdate(userId, true, email);
            },
          });
        } else if (action === 'change-role') {
          const currentRole = (btn.getAttribute('data-current-role') || 'free').toLowerCase();
          const planOptions = [
            { value: 'free', label: 'Free' },
            { value: 'pro', label: 'Pro' },
            { value: 'ultra', label: 'Ultra' },
          ];
          const firstAvailable = planOptions.find((p) => p.value !== currentRole);
          let selectedPlan = firstAvailable ? firstAvailable.value : 'pro';

          openConfirmModal({
            title: t('admin_confirm_plan_title', 'Chỉnh gói tài khoản'),
            desc: t(
              'admin_confirm_plan_desc',
              'Chọn gói dịch vụ mới cho tài khoản này (không thể chọn lại gói hiện tại):'
            ),
            email: email,
            actionType: 'warning',
            planPicker: {
              currentRole: currentRole,
              initialRole: selectedPlan,
              options: planOptions,
              onSelect: (val) => {
                selectedPlan = val;
              },
            },
            onConfirm: async () => {
              if (!selectedPlan || selectedPlan === currentRole) return;
              await executeRoleUpdate(userId, selectedPlan, email);
            },
          });
        } else if (action === 'filter-ip') {
          filterLogsByUser(userId, email);
        }
      });
    }

    // 6. Confirmation Modal Actions
    const btnCancelConfirm = document.getElementById('btnCancelAdminConfirm');
    if (btnCancelConfirm) {
      btnCancelConfirm.addEventListener('click', closeConfirmModal);
    }

    const btnProceedConfirm = document.getElementById('btnProceedAdminConfirm');
    if (btnProceedConfirm) {
      btnProceedConfirm.addEventListener('click', async () => {
        if (typeof pendingConfirmAction === 'function') {
          const action = pendingConfirmAction;
          closeConfirmModal();
          await action();
        } else {
          closeConfirmModal();
        }
      });
    }

    // Close confirm modal on backdrop click or ESC key
    const confirmModal = document.getElementById('adminConfirmModal');
    if (confirmModal) {
      confirmModal.addEventListener('click', (e) => {
        if (e.target === confirmModal) {
          closeConfirmModal();
        }
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const fbModal = document.getElementById('adminFeedbackDetailModal');
        if (fbModal && fbModal.style.display !== 'none') {
          closeFeedbackDetailModal();
          return;
        }
        const modal = document.getElementById('adminConfirmModal');
        if (modal && modal.style.display !== 'none') {
          closeConfirmModal();
        }
      }
    });

    // 7. VietQR Transaction Toolbar, Pagination & Action Delegation
    const txSearchInput = document.getElementById('adminTxSearchInput');
    if (txSearchInput) {
      txSearchInput.addEventListener('input', (e) => {
        txSearch = e.target.value;
        clearTimeout(txSearchDebounceTimer);
        txSearchDebounceTimer = setTimeout(() => fetchAdminTransactions(1), 350);
      });
    }

    const txStatusSelect = document.getElementById('adminTxStatusFilter');
    if (txStatusSelect) {
      txStatusSelect.addEventListener('change', (e) => {
        txStatusFilter = e.target.value;
        fetchAdminTransactions(1);
      });
    }

    const btnTxPrev = document.getElementById('btnAdminTxPrevPage');
    if (btnTxPrev) {
      btnTxPrev.addEventListener('click', () => {
        if (txPage > 1) fetchAdminTransactions(txPage - 1);
      });
    }

    const btnTxNext = document.getElementById('btnAdminTxNextPage');
    if (btnTxNext) {
      btnTxNext.addEventListener('click', () => {
        if (txPage < txTotalPages) fetchAdminTransactions(txPage + 1);
      });
    }

    const txTableBody = document.getElementById('adminTxTableBody');
    if (txTableBody) {
      txTableBody.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-tx-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-tx-action');
        const txCode = btn.getAttribute('data-tx-code');
        const email = btn.getAttribute('data-tx-email');
        if (!txCode) return;

        if (action === 'approve') {
          openConfirmModal({
            title: t('admin_confirm_tx_approve_title', 'Hoàn tất xử lý giao dịch'),
            desc: t(
              'admin_confirm_tx_approve_desc',
              `Xác nhận đã nhận chuyển khoản cho mã giao dịch "${txCode}" và hoàn tất xử lý kích hoạt gói cước?`,
              { code: txCode }
            ),
            email: email,
            actionType: 'warning',
            confirmBtnText: t('admin_confirm_tx_approve_btn', 'Hoàn tất'),
            onConfirm: async () => {
              await executeApproveTransaction(txCode);
            },
          });
        } else if (action === 'reject') {
          openConfirmModal({
            title: t('admin_confirm_tx_reject_title', 'Từ chối giao dịch thanh toán'),
            desc: t(
              'admin_confirm_tx_reject_desc',
              `Bạn có chắc muốn từ chối giao dịch "${txCode}"? Gói dịch vụ của người dùng (nếu có) sẽ tự động bị hủy.`,
              { code: txCode }
            ),
            email: email,
            actionType: 'danger',
            confirmBtnText: t('admin_confirm_tx_reject_btn', 'Từ chối giao dịch'),
            onConfirm: async () => {
              await executeRejectTransaction(txCode);
            },
          });
        }
      });
    }

    // 8. Access Logs Toolbar & Pagination
    const logSearchInput = document.getElementById('adminLogSearchInput');
    if (logSearchInput) {
      logSearchInput.addEventListener('input', (e) => {
        logSearch = e.target.value;
        clearTimeout(logSearchDebounceTimer);
        logSearchDebounceTimer = setTimeout(() => fetchAdminAccessLogs(1), 350);
      });
    }

    const logMultiSelect = document.getElementById('adminLogMultiIpFilter');
    if (logMultiSelect) {
      logMultiSelect.addEventListener('change', (e) => {
        logMultiIpOnly = e.target.value === 'true';
        fetchAdminAccessLogs(1);
      });
    }

    const btnClearLogChip = document.getElementById('btnClearLogUserFilter');
    if (btnClearLogChip) {
      btnClearLogChip.addEventListener('click', clearLogUserFilter);
    }

    const btnLogPrev = document.getElementById('btnAdminLogPrevPage');
    if (btnLogPrev) {
      btnLogPrev.addEventListener('click', () => {
        if (logPage > 1) fetchAdminAccessLogs(logPage - 1);
      });
    }

    const btnLogNext = document.getElementById('btnAdminLogNextPage');
    if (btnLogNext) {
      btnLogNext.addEventListener('click', () => {
        if (logPage < logTotalPages) fetchAdminAccessLogs(logPage + 1);
      });
    }

    // 9. User Feedbacks Toolbar, Pagination, Table Delegation & Detail Modal
    const fbSearchInput = document.getElementById('adminFbSearchInput');
    if (fbSearchInput) {
      fbSearchInput.addEventListener('input', (e) => {
        fbSearch = e.target.value;
        clearTimeout(fbSearchDebounceTimer);
        fbSearchDebounceTimer = setTimeout(() => fetchAdminFeedbacks(1), 300);
      });
    }

    const fbTopicSelect = document.getElementById('adminFbTopicFilter');
    if (fbTopicSelect) {
      fbTopicSelect.addEventListener('change', (e) => {
        fbTopicFilter = e.target.value;
        fetchAdminFeedbacks(1);
      });
    }

    const fbStatusSelect = document.getElementById('adminFbStatusFilter');
    if (fbStatusSelect) {
      fbStatusSelect.addEventListener('change', (e) => {
        fbStatusFilter = e.target.value;
        fetchAdminFeedbacks(1);
      });
    }

    const btnFbPrev = document.getElementById('btnAdminFbPrevPage');
    if (btnFbPrev) {
      btnFbPrev.addEventListener('click', () => {
        if (fbPage > 1) fetchAdminFeedbacks(fbPage - 1);
      });
    }

    const btnFbNext = document.getElementById('btnAdminFbNextPage');
    if (btnFbNext) {
      btnFbNext.addEventListener('click', () => {
        if (fbPage < fbTotalPages) fetchAdminFeedbacks(fbPage + 1);
      });
    }

    const fbTableBody = document.getElementById('adminFbTableBody');
    if (fbTableBody) {
      fbTableBody.addEventListener('click', (e) => {
        const btn = e.target && typeof e.target.closest === 'function'
          ? e.target.closest('button[data-fb-action="detail"]')
          : null;
        if (!btn) return;
        const fbId = btn.getAttribute('data-fb-id');
        if (fbId) {
          openFeedbackDetailModal(fbId);
        }
      });
    }

    const btnCloseFbModal = document.getElementById('btnCloseAdminFbModal');
    if (btnCloseFbModal) {
      btnCloseFbModal.addEventListener('click', () => closeFeedbackDetailModal());
    }

    const btnCancelFbModal = document.getElementById('btnCancelAdminFbModal');
    if (btnCancelFbModal) {
      btnCancelFbModal.addEventListener('click', () => closeFeedbackDetailModal());
    }

    const fbDetailModal = document.getElementById('adminFeedbackDetailModal');
    if (fbDetailModal) {
      fbDetailModal.addEventListener('click', (e) => {
        if (e.target === fbDetailModal) {
          closeFeedbackDetailModal();
        }
      });
    }

    const btnSaveFbStatus = document.getElementById('btnSaveAdminFbStatus');
    if (btnSaveFbStatus) {
      btnSaveFbStatus.addEventListener('click', saveFeedbackStatusUpdate);
    }

    const fbUpdateForm = document.getElementById('adminFbUpdateForm');
    if (fbUpdateForm) {
      fbUpdateForm.addEventListener('submit', saveFeedbackStatusUpdate);
    }

    // Promo Codes Tab & Modal Events
    const btnOpenCreatePromo = document.getElementById('btnOpenCreatePromoModal');
    if (btnOpenCreatePromo) {
      btnOpenCreatePromo.addEventListener('click', () => openPromoCodeModal(null));
    }

    const promoSearchInput = document.getElementById('adminPromoSearchInput');
    if (promoSearchInput) {
      promoSearchInput.addEventListener('input', (e) => {
        promoSearch = e.target.value;
        clearTimeout(promoSearchDebounceTimer);
        promoSearchDebounceTimer = setTimeout(() => fetchAdminPromoCodes(1), 350);
      });
    }

    const promoStatusSel = document.getElementById('adminPromoStatusFilter');
    if (promoStatusSel) {
      promoStatusSel.addEventListener('change', (e) => {
        promoStatusFilter = e.target.value;
        fetchAdminPromoCodes(1);
      });
    }

    const promoPlanSel = document.getElementById('adminPromoPlanFilter');
    if (promoPlanSel) {
      promoPlanSel.addEventListener('change', (e) => {
        promoPlanFilter = e.target.value;
        fetchAdminPromoCodes(1);
      });
    }

    const btnPromoPrev = document.getElementById('btnAdminPromoPrevPage');
    if (btnPromoPrev) {
      btnPromoPrev.addEventListener('click', () => {
        if (promoPage > 1) fetchAdminPromoCodes(promoPage - 1);
      });
    }

    const btnPromoNext = document.getElementById('btnAdminPromoNextPage');
    if (btnPromoNext) {
      btnPromoNext.addEventListener('click', () => {
        if (promoPage < promoTotalPages) fetchAdminPromoCodes(promoPage + 1);
      });
    }

    const promoTableBody = document.getElementById('adminPromoTableBody');
    if (promoTableBody) {
      promoTableBody.addEventListener('click', (e) => {
        const btn = e.target && typeof e.target.closest === 'function'
          ? e.target.closest('[data-promo-action]')
          : null;
        if (!btn) return;
        const action = btn.getAttribute('data-promo-action');
        const promoId = Number(btn.getAttribute('data-promo-id'));
        if (!promoId) return;

        if (action === 'edit') {
          const items = (lastPromoCodesData && lastPromoCodesData.items) || [];
          const found = items.find((item) => Number(item.id) === promoId);
          if (found) openPromoCodeModal(found);
        } else if (action === 'toggle') {
          const nextActive = btn.getAttribute('data-promo-next') === 'true';
          const codeLabel = btn.getAttribute('data-promo-code') || '';
          togglePromoCodeActive(promoId, nextActive, codeLabel);
        } else if (action === 'delete') {
          const codeLabel = btn.getAttribute('data-promo-code') || '';
          confirmDeletePromoCode(promoId, codeLabel);
        }
      });
    }

    const promoTypeSelect = document.getElementById('promoFormDiscountType');
    if (promoTypeSelect) {
      promoTypeSelect.addEventListener('change', syncPromoMaxDiscountVisibility);
    }

    const btnClosePromoModal = document.getElementById('btnCloseAdminPromoModal');
    if (btnClosePromoModal) {
      btnClosePromoModal.addEventListener('click', closePromoCodeModal);
    }

    const btnCancelPromoModal = document.getElementById('btnCancelAdminPromoModal');
    if (btnCancelPromoModal) {
      btnCancelPromoModal.addEventListener('click', closePromoCodeModal);
    }

    const promoModal = document.getElementById('adminPromoCodeModal');
    if (promoModal) {
      promoModal.addEventListener('click', (e) => {
        if (e.target === promoModal) closePromoCodeModal();
      });
    }

    const btnSavePromo = document.getElementById('btnSaveAdminPromo');
    if (btnSavePromo) {
      btnSavePromo.addEventListener('click', savePromoCodeForm);
    }

    const promoForm = document.getElementById('adminPromoForm');
    if (promoForm) {
      promoForm.addEventListener('submit', savePromoCodeForm);
    }

    // Re-render dynamic admin tables & stats immediately when language changes
    document.addEventListener('languageChanged', () => {
      if (lastStatsData) renderAdminStats(lastStatsData);
      if (lastUsersItems) {
        renderAdminUsersTable(lastUsersItems);
        renderPaginationControls();
      }
      if (lastAccessLogsData) renderAdminAccessLogs(lastAccessLogsData);
      if (lastTransactionsData) renderAdminTransactions(lastTransactionsData);
      if (lastPromoCodesData) renderAdminPromoCodes(lastPromoCodesData);
      if (lastFeedbacksData) renderAdminFeedbacks(lastFeedbacksData);
      if (lastFeedbackDetailData && activeFeedbackId) {
        renderFeedbackDetailModal(lastFeedbackDetailData, { preserveInputs: true });
      }
      if (logFilterUserId) {
        const chipLabel = document.getElementById('adminLogUserFilterLabel');
        if (chipLabel) {
          chipLabel.textContent = t('admin_ip_filter_chip', `Lọc: ${logFilterUserEmail}`, { email: logFilterUserEmail });
        }
      }
    });
  }

  // ── Auto Initialization ─────────────────────────────────────────────────────
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAdminEvents);
  } else {
    initAdminEvents();
  }

  // Expose admin controller globally for inspection or external calls
  window.pdfLinguaAdmin = {
    openAdminView,
    closeAdminView,
    fetchAdminStats,
    renderAdminStats,
    fetchAdminUsers,
    renderAdminUsersTable,
    loadAllAdminData,
    openConfirmModal,
    closeConfirmModal,
    executeStatusUpdate,
    executeRoleUpdate,
    fetchAdminTransactions,
    renderAdminTransactions,
    executeApproveTransaction,
    executeRejectTransaction,
    fetchAdminPromoCodes,
    renderAdminPromoCodes,
    openPromoCodeModal,
    closePromoCodeModal,
    savePromoCodeForm,
    togglePromoCodeActive,
    confirmDeletePromoCode,
    executeDeletePromoCode,
    fetchAdminFeedbacks,
    renderAdminFeedbacks,
    openFeedbackDetailModal,
    renderFeedbackDetailModal,
    closeFeedbackDetailModal,
    saveFeedbackStatusUpdate,
    switchAdminTab,
    fetchAdminAccessLogs,
    renderAdminAccessLogs,
    renderAdminAccessTraffic,
    filterLogsByUser,
    clearLogUserFilter,
  };
})();

