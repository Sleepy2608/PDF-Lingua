/**
 * PDF-Lingua: Collapsible Sidebar Navigation Controller
 * ---------------------------------------------------
 * Manages responsive behavior, collapsed/expanded states,
 * localStorage persistence, keyboard accessibility, user profile sync,
 * document management (dynamic recent documents, empty state, secure download).
 */

(function () {
  'use strict';

  const STORAGE_KEY = 'pdf_lingua_sidebar_collapsed';
  const ACTIVE_VIEW_KEY = 'pdfl_active_view';
  const PENDING_TOAST_KEY = 'pdfl_pending_toast';
  const API_BASE_URL = (typeof window !== 'undefined' && window.__API_BASE_URL__)
    ? window.__API_BASE_URL__
    : ((typeof window !== 'undefined' && window.location && (window.location.protocol === 'file:' || (window.location.port && window.location.port !== '8000')))
      ? 'http://127.0.0.1:8000'
      : '');

  let isCollapsed = false;
  let isMobileOpen = false;
  let isDocDetailOpen = false;
  let isDetailDownloading = false;
  let isDocDeleteConfirmOpen = false;
  let isDocDeleting = false;
  let pendingDeleteDoc = null;
  let isHistoryDeleteConfirmOpen = false;
  let isHistoryDeleting = false;
  let pendingHistoryDelete = null;
  let currentDetailDoc = null;
  let detailRequestSequence = 0;
  let cachedDocuments = [];
  let cachedToken = null;
  let inFlightDocsPromise = null;
  let inFlightToken = null;

  function t(key, fallback, params) {
    if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function') {
      const translated = window.i18n.t(key, params);
      if (translated && translated !== key) {
        return translated;
      }
    }
    if (params && typeof fallback === 'string') {
      let res = fallback;
      Object.keys(params).forEach((k) => {
        res = res.replace(new RegExp(`\\{${k}\\}`, 'g'), params[k]);
      });
      return res;
    }
    return fallback;
  }

  function isEnLanguage() {
    return (
      typeof window !== 'undefined' &&
      window.i18n &&
      typeof window.i18n.getLanguage === 'function' &&
      window.i18n.getLanguage() === 'en'
    );
  }

  function isUploadPageLocked() {
    return Boolean(
      typeof window !== 'undefined' &&
      window.pdfLinguaUploadLock &&
      typeof window.pdfLinguaUploadLock.isLocked === 'function' &&
      window.pdfLinguaUploadLock.isLocked()
    );
  }

  function blockIfUploadLocked() {
    if (
      typeof window !== 'undefined' &&
      window.pdfLinguaUploadNavGuard &&
      typeof window.pdfLinguaUploadNavGuard.guardNavigation === 'function'
    ) {
      return window.pdfLinguaUploadNavGuard.guardNavigation();
    }
    if (isUploadPageLocked()) {
      if (typeof showToast === 'function') {
        showToast(
          t('upload_lock_nav_blocked', 'Đang tải lên và xử lý tài liệu. Vui lòng chờ hoàn tất trước khi rời khỏi trang.'),
          'warning'
        );
      }
      return true;
    }
    return false;
  }

  document.addEventListener('DOMContentLoaded', () => {
    initSidebar();
  });

  function initSidebar() {
    const appSidebar = document.getElementById('appSidebar');
    const btnToggleSidebar = document.getElementById('btnToggleSidebar');
    const btnMobileSidebarToggle = document.getElementById('btnMobileSidebarToggle');
    const sidebarBackdrop = document.getElementById('sidebarBackdrop');
    const btnSidebarUpload = document.getElementById('btnSidebarUpload');
    const sidebarUserProfile = document.getElementById('sidebarUserProfile');
    const btnSidebarMore = document.getElementById('btnSidebarMore');

    if (!appSidebar) return;

    // Initial check: sync user profile (guest or authenticated)
    let initialUser = null;
    try {
      const raw = localStorage.getItem('pdfl_user') || sessionStorage.getItem('pdfl_user');
      if (raw) initialUser = JSON.parse(raw);
    } catch (_err) { }

    syncUserProfile(initialUser);

    // Initial check: Guard URL routes against unauthorized access
    enforceAdminUrlRouteGuard();
    if (typeof window !== 'undefined') {
      window.addEventListener('hashchange', enforceAdminUrlRouteGuard);
      window.addEventListener('popstate', enforceAdminUrlRouteGuard);
    }

    // Initial fetch of recent documents
    fetchRecentDocuments();

    // Restore saved collapse state from localStorage
    try {
      const savedState = localStorage.getItem(STORAGE_KEY);
      if (savedState === 'true') {
        setCollapsed(true, false);
      } else {
        setCollapsed(false, false);
      }
    } catch (_err) {
      setCollapsed(false, false);
    }

    // Toggle button handler
    if (btnToggleSidebar) {
      btnToggleSidebar.addEventListener('click', (e) => {
        e.preventDefault();
        toggleSidebar();
      });
    }

    // Mobile toggle button in header
    if (btnMobileSidebarToggle) {
      btnMobileSidebarToggle.addEventListener('click', (e) => {
        e.preventDefault();
        openMobileSidebar();
      });
    }

    // Backdrop click closes mobile drawer
    if (sidebarBackdrop) {
      sidebarBackdrop.addEventListener('click', () => {
        closeMobileSidebar();
      });
    }

    // Keyboard navigation (Escape to close delete confirm modal, detail modal, error modal, or mobile drawer, Ctrl+B to toggle sidebar)
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (isHistoryDeleteConfirmOpen) {
          if (!isHistoryDeleting) {
            closeHistoryDeleteConfirmModal();
          }
          return;
        }
        if (isDocDeleteConfirmOpen) {
          if (!isDocDeleting) {
            closeDocumentDeleteConfirmModal();
          }
          return;
        }
        if (isDocDetailOpen) {
          closeDocumentDetailModal();
          return;
        }
        const historyErrorModal = document.getElementById('historyErrorModal');
        if (historyErrorModal && historyErrorModal.style.display !== 'none' && !historyErrorModal.hasAttribute('hidden')) {
          historyErrorModal.style.display = 'none';
          historyErrorModal.setAttribute('hidden', '');
          return;
        }
        if (isMobileOpen) {
          closeMobileSidebar();
        }
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault();
        toggleSidebar();
      }
    });

    // Document Detail, Delete Confirmation & History Error Modal controls
    initDocumentDetailModal();
    initDocumentDeleteConfirmModal();
    initHistoryErrorModal();
    initHistoryDeleteConfirmModal();
    initHistoryEventListeners();

    // Brand click: returns to Trang chủ (home/upload view)
    const sidebarBrandLink = document.getElementById('sidebarBrandLink');
    if (sidebarBrandLink) {
      sidebarBrandLink.addEventListener('click', (e) => {
        e.preventDefault();
        navigateToHome();
      });
    }

    const headerCollapsedBrand = document.getElementById('headerCollapsedBrand');
    if (headerCollapsedBrand) {
      headerCollapsedBrand.addEventListener('click', (e) => {
        e.preventDefault();
        navigateToHome();
      });
    }

    // Upload PDF Primary Action button handler
    if (btnSidebarUpload) {
      btnSidebarUpload.addEventListener('click', (e) => {
        e.preventDefault();
        triggerPdfUpload();
      });
    }

    // Empty state click to trigger upload or open login modal
    const sidebarEmptyDocsState = document.getElementById('sidebarEmptyDocsState');
    if (sidebarEmptyDocsState) {
      sidebarEmptyDocsState.addEventListener('click', (e) => {
        if (blockIfUploadLocked()) {
          if (e && typeof e.preventDefault === 'function') e.preventDefault();
          if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
          return;
        }
        const token = getStoredAuthToken();
        let currentUser = null;
        try {
          const raw = localStorage.getItem('pdfl_user') || sessionStorage.getItem('pdfl_user');
          if (raw) currentUser = JSON.parse(raw);
        } catch (_err) {}
        const isGuest = !token || !currentUser || !currentUser.email;

        const clickedLoginAction = e && e.target && (e.target.id === 'emptyStateLoginAction' || (typeof e.target.closest === 'function' && e.target.closest('#emptyStateLoginAction')));

        if ((clickedLoginAction || isGuest) && window.pdfLinguaAuth && typeof window.pdfLinguaAuth.openLoginModal === 'function') {
          if (e && typeof e.preventDefault === 'function') e.preventDefault();
          if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
          window.pdfLinguaAuth.openLoginModal();
          return;
        }

        triggerPdfUpload();
      });
    }

    // User profile click & keyboard accessibility in sidebar -> open Account modal or Login modal
    if (sidebarUserProfile) {
      sidebarUserProfile.addEventListener('click', () => {
        handleProfileClick();
      });
      sidebarUserProfile.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          if (typeof e.preventDefault === 'function') {
            e.preventDefault();
          }
          handleProfileClick();
        }
      });
    }

    if (btnSidebarMore) {
      btnSidebarMore.addEventListener('click', (e) => {
        e.stopPropagation();
        handleProfileClick();
      });
    }

    // Main navigation items
    initNavItems();

    // Restore active view if page reloaded
    try {
      const activeView = sessionStorage.getItem(ACTIVE_VIEW_KEY);
      if (activeView === 'documents') {
        const sideNavDocuments = document.getElementById('sideNavDocuments');
        const heroSection = document.getElementById('heroSection');
        const workspaceSection = document.getElementById('workspaceSection');
        const adminSection = document.getElementById('adminSection');
        const documentsSection = document.getElementById('documentsSection');
        const historySection = document.getElementById('historySection');
        if (sideNavDocuments) setActiveNavItem(sideNavDocuments);
        if (heroSection) heroSection.style.display = 'none';
        if (workspaceSection) workspaceSection.style.display = 'none';
        const copilotDrawer = document.getElementById('aiCopilotDrawer');
    if (copilotDrawer) {
      copilotDrawer.style.display = 'none';
      copilotDrawer.classList.remove('open');
    }
    if (adminSection) adminSection.style.display = 'none';
        if (historySection) historySection.style.display = 'none';
        if (documentsSection) documentsSection.style.display = 'block';

        const pendingToastRaw = sessionStorage.getItem(PENDING_TOAST_KEY);
        if (pendingToastRaw) {
          sessionStorage.removeItem(PENDING_TOAST_KEY);
          const pendingToast = JSON.parse(pendingToastRaw);
          if (pendingToast && pendingToast.msg && Date.now() - (pendingToast.ts || 0) < 5000 && typeof showToast === 'function') {
            showToast(pendingToast.msg, pendingToast.type || 'success');
          }
        }
      } else if (activeView === 'history') {
        const sideNavHistory = document.getElementById('sideNavHistory');
        const heroSection = document.getElementById('heroSection');
        const workspaceSection = document.getElementById('workspaceSection');
        const adminSection = document.getElementById('adminSection');
        const documentsSection = document.getElementById('documentsSection');
        const historySection = document.getElementById('historySection');
        if (sideNavHistory) setActiveNavItem(sideNavHistory);
        if (heroSection) heroSection.style.display = 'none';
        if (workspaceSection) workspaceSection.style.display = 'none';
        const copilotDrawer = document.getElementById('aiCopilotDrawer');
    if (copilotDrawer) {
      copilotDrawer.style.display = 'none';
      copilotDrawer.classList.remove('open');
    }
    if (adminSection) adminSection.style.display = 'none';
        if (documentsSection) documentsSection.style.display = 'none';
        if (historySection) historySection.style.display = 'block';
        fetchProcessingHistories();
      } else if (activeView === 'workspace') {
        const sideNavTranslate = document.getElementById('sideNavTranslate');
        if (sideNavTranslate) setActiveNavItem(sideNavTranslate);
      } else {
        const sideNavHome = document.getElementById('sideNavHome');
        if (sideNavHome) setActiveNavItem(sideNavHome);
      }
    } catch (_err) { }

    // Listen to custom auth events from auth.js
    window.addEventListener('pdfl:auth-change', (e) => {
      const user = e.detail ? e.detail.user : null;
      syncUserProfile(user);
      fetchRecentDocuments();
      const historySection = document.getElementById('historySection');
      if (historySection && historySection.style.display !== 'none') {
        historyCurrentPage = 1;
        fetchProcessingHistories();
      }
    });

    // Listen to languageChanged events from i18n.js
    document.addEventListener('languageChanged', () => {
      syncUserProfile();
      const isLoggedIn = !!getStoredAuthToken();
      updateSidebarEmptyDocsContent(isLoggedIn);
      if (cachedDocuments && cachedDocuments.length > 0) {
        renderDocumentsTable(cachedDocuments);
      }
      if (cachedHistories && cachedHistories.length > 0) {
        renderHistoryTable(cachedHistories);
      }
    });

    // Listen to document processed events from workspace.js for auto-refresh
    window.addEventListener('pdfl:document-processed', () => {
      fetchRecentDocuments();
      const historySection = document.getElementById('historySection');
      if (historySection && historySection.style.display !== 'none') {
        fetchProcessingHistories();
      }
    });

    // Listen to global job completion events
    window.addEventListener('pdfl:job-completed', () => {
      fetchRecentDocuments();
      const historySection = document.getElementById('historySection');
      if (historySection && historySection.style.display !== 'none') {
        fetchProcessingHistories();
      }
      const documentsSection = document.getElementById('documentsSection');
      if (documentsSection && documentsSection.style.display !== 'none') {
        fetchRecentDocuments();
      }
    });
  }

  function triggerPdfUpload() {
    if (blockIfUploadLocked()) return false;
    const adminSection = document.getElementById('adminSection');
    const pricingSection = document.getElementById('pricingSection');
    const documentsSection = document.getElementById('documentsSection');
    const historySection = document.getElementById('historySection');
    const heroSection = document.getElementById('heroSection');
    const workspaceSection = document.getElementById('workspaceSection');
    const sideNavHome = document.getElementById('sideNavHome');
    const btnNewFile = document.getElementById('btnNewFile');
    const pdfFileInput = document.getElementById('pdfFileInput');

    // If currently in admin, pricing, documents, or history view, return to user workspace
    if (adminSection && adminSection.style.display !== 'none') {
      adminSection.style.display = 'none';
      if (heroSection) heroSection.style.display = 'block';
    }
    if (pricingSection && pricingSection.style.display !== 'none') {
      pricingSection.style.display = 'none';
      if (heroSection) heroSection.style.display = 'block';
    }

    if (documentsSection && documentsSection.style.display !== 'none') {
      documentsSection.style.display = 'none';
      if (workspaceSection) workspaceSection.style.display = 'none';
      if (heroSection) heroSection.style.display = 'block';
    }

    if (historySection && historySection.style.display !== 'none') {
      historySection.style.display = 'none';
      if (workspaceSection) workspaceSection.style.display = 'none';
      if (heroSection) heroSection.style.display = 'block';
    }

    try {
      sessionStorage.removeItem(ACTIVE_VIEW_KEY);
    } catch (_err) { }

    if (sideNavHome) {
      setActiveNavItem(sideNavHome);
    }

    // If workspace is active with previous file, trigger reset
    if (btnNewFile && typeof btnNewFile.click === 'function' && btnNewFile.offsetParent !== null) {
      btnNewFile.click();
    }

    // Scroll to hero section
    if (heroSection) {
      heroSection.scrollIntoView({ behavior: 'smooth' });
    }

    // Open native file selector
    if (pdfFileInput && typeof pdfFileInput.click === 'function') {
      pdfFileInput.click();
    }

    if (window.innerWidth < 768) {
      closeMobileSidebar();
    }
  }

  function openDocumentsView() {
    if (blockIfUploadLocked()) return false;
    // If processing modal is open when switching views, auto-minimize to floating mini-widget
    const processingModal = document.getElementById('processingModal');
    if (processingModal && (processingModal.style.display === 'flex' || processingModal.style.display === 'block')) {
      if (window.pdfLinguaWorkspace && typeof window.pdfLinguaWorkspace.minimizeProgressModal === 'function') {
        window.pdfLinguaWorkspace.minimizeProgressModal();
      }
    }

    const sideNavDocuments = document.getElementById('sideNavDocuments');
    const heroSection = document.getElementById('heroSection');
    const workspaceSection = document.getElementById('workspaceSection');
    const adminSection = document.getElementById('adminSection');
    const pricingSection = document.getElementById('pricingSection');
    const documentsSection = document.getElementById('documentsSection');
    const historySection = document.getElementById('historySection');

    if (sideNavDocuments) setActiveNavItem(sideNavDocuments);
    const copilotDrawer = document.getElementById('aiCopilotDrawer');
    if (copilotDrawer) {
      copilotDrawer.style.display = 'none';
      copilotDrawer.classList.remove('open');
    }
    if (heroSection) heroSection.style.display = 'none';
    if (workspaceSection) workspaceSection.style.display = 'none';
    if (adminSection) adminSection.style.display = 'none';
    if (pricingSection) pricingSection.style.display = 'none';
    if (historySection) historySection.style.display = 'none';
    if (documentsSection) documentsSection.style.display = 'block';

    try {
      sessionStorage.setItem(ACTIVE_VIEW_KEY, 'documents');
    } catch (_err) { }

    const user = getStoredUser();
    const token = getStoredAuthToken();
    if (!token || !user) {
      if (typeof showToast === 'function') {
        showToast((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('toast_login_required_documents') : 'Vui lòng đăng nhập để sử dụng tính năng Tài liệu.', 'info');
      }
      if (window.pdfLinguaAuth && typeof window.pdfLinguaAuth.openLoginModal === 'function') {
        window.pdfLinguaAuth.openLoginModal();
      }
    }

    fetchRecentDocuments();

    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (window.innerWidth < 768) {
      closeMobileSidebar();
    }
  }

  function openHistoryView() {
    if (blockIfUploadLocked()) return false;
    // If processing modal is open when switching views, auto-minimize to floating mini-widget
    const processingModal = document.getElementById('processingModal');
    if (processingModal && (processingModal.style.display === 'flex' || processingModal.style.display === 'block')) {
      if (window.pdfLinguaWorkspace && typeof window.pdfLinguaWorkspace.minimizeProgressModal === 'function') {
        window.pdfLinguaWorkspace.minimizeProgressModal();
      }
    }

    const sideNavHistory = document.getElementById('sideNavHistory');
    const heroSection = document.getElementById('heroSection');
    const workspaceSection = document.getElementById('workspaceSection');
    const adminSection = document.getElementById('adminSection');
    const pricingSection = document.getElementById('pricingSection');
    const documentsSection = document.getElementById('documentsSection');
    const historySection = document.getElementById('historySection');

    if (sideNavHistory) setActiveNavItem(sideNavHistory);
    const copilotDrawer = document.getElementById('aiCopilotDrawer');
    if (copilotDrawer) {
      copilotDrawer.style.display = 'none';
      copilotDrawer.classList.remove('open');
    }
    if (heroSection) heroSection.style.display = 'none';
    if (workspaceSection) workspaceSection.style.display = 'none';
    if (adminSection) adminSection.style.display = 'none';
    if (pricingSection) pricingSection.style.display = 'none';
    if (documentsSection) documentsSection.style.display = 'none';
    if (historySection) historySection.style.display = 'block';

    try {
      sessionStorage.setItem(ACTIVE_VIEW_KEY, 'history');
    } catch (_err) { }

    const user = getStoredUser();
    const token = getStoredAuthToken();
    if (!token || !user) {
      if (typeof showToast === 'function') {
        showToast((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('toast_login_required_history') : 'Vui lòng đăng nhập để sử dụng tính năng Lịch sử xử lý.', 'info');
      }
      if (window.pdfLinguaAuth && typeof window.pdfLinguaAuth.openLoginModal === 'function') {
        window.pdfLinguaAuth.openLoginModal();
      }
    }

    fetchProcessingHistories();

    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (window.innerWidth < 768) {
      closeMobileSidebar();
    }
  }

  function navigateToHome() {
    if (blockIfUploadLocked()) return false;
    try {
      sessionStorage.removeItem(ACTIVE_VIEW_KEY);
    } catch (_err) { }
    const sideNavHome = document.getElementById('sideNavHome');
    if (sideNavHome) setActiveNavItem(sideNavHome);
    const adminSection = document.getElementById('adminSection');
    const documentsSection = document.getElementById('documentsSection');
    const historySection = document.getElementById('historySection');
    const pricingSection = document.getElementById('pricingSection');
    const workspaceSection = document.getElementById('workspaceSection');
    const heroSection = document.getElementById('heroSection');
    const copilotDrawer = document.getElementById('aiCopilotDrawer');
    if (copilotDrawer) {
      copilotDrawer.style.display = 'none';
      copilotDrawer.classList.remove('open');
    }
    if (adminSection) adminSection.style.display = 'none';
    if (documentsSection) documentsSection.style.display = 'none';
    if (historySection) historySection.style.display = 'none';
    if (pricingSection) pricingSection.style.display = 'none';
    if (workspaceSection) workspaceSection.style.display = 'none';
    if (heroSection) heroSection.style.display = 'block';
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (window.innerWidth < 768) closeMobileSidebar();
  }

  function closeDocumentsView() {
    if (blockIfUploadLocked()) return false;
    const sideNavHome = document.getElementById('sideNavHome');
    const sideNavTranslate = document.getElementById('sideNavTranslate');
    const heroSection = document.getElementById('heroSection');
    const workspaceSection = document.getElementById('workspaceSection');
    const adminSection = document.getElementById('adminSection');
    const documentsSection = document.getElementById('documentsSection');
    const historySection = document.getElementById('historySection');

    if (documentsSection) documentsSection.style.display = 'none';
    if (historySection) historySection.style.display = 'none';
    const copilotDrawer = document.getElementById('aiCopilotDrawer');
    if (copilotDrawer) {
      copilotDrawer.style.display = 'none';
      copilotDrawer.classList.remove('open');
    }
    if (adminSection) adminSection.style.display = 'none';

    const hasActiveDoc = window.pdfLinguaWorkspace
      && typeof window.pdfLinguaWorkspace.getCurrentDocData === 'function'
      && Boolean(window.pdfLinguaWorkspace.getCurrentDocData());

    try {
      if (hasActiveDoc) {
        sessionStorage.setItem(ACTIVE_VIEW_KEY, 'workspace');
      } else {
        sessionStorage.removeItem(ACTIVE_VIEW_KEY);
      }
    } catch (_err) { }

    if (hasActiveDoc && workspaceSection) {
      if (heroSection) heroSection.style.display = 'none';
      workspaceSection.style.display = 'block';
      if (sideNavTranslate) setActiveNavItem(sideNavTranslate);
    } else {
      if (workspaceSection) workspaceSection.style.display = 'none';
      if (heroSection) heroSection.style.display = 'block';
      if (sideNavHome) setActiveNavItem(sideNavHome);
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (window.innerWidth < 768) {
      closeMobileSidebar();
    }
  }

  function closeHistoryView() {
    const historySection = document.getElementById('historySection');
    if (historySection) historySection.style.display = 'none';
    closeDocumentsView();
  }

  /**
   * Open AI Copilot Chat drawer and switch active view to Workspace
   */
  function openAiCopilotView() {
    if (blockIfUploadLocked()) return false;
    const user = getStoredUser();
    const token = getStoredAuthToken();

    // 1. Authentication check
    if (!token || !user) {
      if (typeof showToast === 'function') {
        showToast((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('toast_login_required_copilot') : 'Vui lòng đăng nhập để sử dụng Trợ lý Hỏi đáp AI.', 'info');
      }
      if (window.pdfLinguaAuth && typeof window.pdfLinguaAuth.openLoginModal === 'function') {
        window.pdfLinguaAuth.openLoginModal();
      } else if (window.pdfLinguaAiSummary && typeof window.pdfLinguaAiSummary.openAiProModal === 'function') {
        window.pdfLinguaAiSummary.openAiProModal();
      } else {
        const modal = document.getElementById('aiProModal');
        if (modal) {
          modal.removeAttribute('hidden');
          modal.style.display = 'flex';
        }
      }
      return;
    }

    // 2. Pro / Ultra VIP authorization check
    const role = String(user.role || '').trim().toLowerCase();
    const isPro = role === 'pro' || role === 'ultra' || role === 'admin';
    if (!isPro) {
      if (window.pdfLinguaAiSummary && typeof window.pdfLinguaAiSummary.openAiProModal === 'function') {
        window.pdfLinguaAiSummary.openAiProModal();
      } else {
        const modal = document.getElementById('aiProModal');
        if (modal) {
          modal.removeAttribute('hidden');
          modal.style.display = 'flex';
        }
      }
      return;
    }

    // 3. Switch view to Workspace
    const adminSection = document.getElementById('adminSection');
    const pricingSection = document.getElementById('pricingSection');
    const documentsSection = document.getElementById('documentsSection');
    const historySection = document.getElementById('historySection');
    const heroSection = document.getElementById('heroSection');
    const workspaceSection = document.getElementById('workspaceSection');
    const sideNavAiCopilot = document.getElementById('sideNavAiCopilot');

    if (adminSection) adminSection.style.display = 'none';
    if (pricingSection) pricingSection.style.display = 'none';
    if (documentsSection) documentsSection.style.display = 'none';
    if (historySection) historySection.style.display = 'none';
    if (heroSection) heroSection.style.display = 'none';
    if (workspaceSection) workspaceSection.style.display = 'block';

    if (sideNavAiCopilot) setActiveNavItem(sideNavAiCopilot);

    try {
      sessionStorage.setItem(ACTIVE_VIEW_KEY, 'workspace');
    } catch (_err) {}

    // 4. Restore workspace document data from storage if empty
    if (window.pdfLinguaWorkspace && typeof window.pdfLinguaWorkspace.getCurrentDocData === 'function') {
      const currentDoc = window.pdfLinguaWorkspace.getCurrentDocData();
      if (!currentDoc) {
        try {
          const savedDocRaw = sessionStorage.getItem('pdfl_workspace_doc');
          if (savedDocRaw && typeof window.pdfLinguaWorkspace.renderWorkspace === 'function') {
            const parsedDoc = JSON.parse(savedDocRaw);
            if (parsedDoc) {
              window.pdfLinguaWorkspace.renderWorkspace(parsedDoc);
              if (sideNavAiCopilot) setActiveNavItem(sideNavAiCopilot);
            }
          }
        } catch (_e) {}
      }
    }

    // 5. Open AI Copilot Chat Drawer
    if (window.pdfLinguaCopilot && typeof window.pdfLinguaCopilot.open === 'function') {
      window.pdfLinguaCopilot.open();
    } else {
      const drawer = document.getElementById('aiCopilotDrawer');
      const backdrop = document.getElementById('aiCopilotBackdrop');
      if (drawer) {
        drawer.style.display = 'flex';
        drawer.classList.add('open');
      }
      if (backdrop) {
        backdrop.style.display = 'block';
        backdrop.classList.add('visible');
      }
      const input = document.getElementById('copilotInput');
      if (input) setTimeout(() => input.focus(), 150);
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (window.innerWidth < 768) closeMobileSidebar();
  }

  /**
   * Open AI Summarization card and switch active view to Workspace
   */
  function openAiSummarizeView() {
    if (blockIfUploadLocked()) return false;
    const user = getStoredUser();
    const token = getStoredAuthToken();

    // 1. Authentication check
    if (!token || !user) {
      if (typeof showToast === 'function') {
        showToast((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('toast_login_required_ai_summary') : 'Vui lòng đăng nhập để sử dụng tính năng Tóm tắt văn bản AI.', 'info');
      }
      if (window.pdfLinguaAuth && typeof window.pdfLinguaAuth.openLoginModal === 'function') {
        window.pdfLinguaAuth.openLoginModal();
      } else if (window.pdfLinguaAiSummary && typeof window.pdfLinguaAiSummary.openAiProModal === 'function') {
        window.pdfLinguaAiSummary.openAiProModal();
      } else {
        const modal = document.getElementById('aiProModal');
        if (modal) {
          modal.removeAttribute('hidden');
          modal.style.display = 'flex';
        }
      }
      return;
    }

    // 2. Pro / Ultra VIP authorization check
    const role = String(user.role || '').trim().toLowerCase();
    const isPro = role === 'pro' || role === 'ultra' || role === 'admin';
    if (!isPro) {
      if (window.pdfLinguaAiSummary && typeof window.pdfLinguaAiSummary.openAiProModal === 'function') {
        window.pdfLinguaAiSummary.openAiProModal();
      } else {
        const modal = document.getElementById('aiProModal');
        if (modal) {
          modal.removeAttribute('hidden');
          modal.style.display = 'flex';
        }
      }
      return;
    }

    // 3. Switch view to Workspace
    const adminSection = document.getElementById('adminSection');
    const pricingSection = document.getElementById('pricingSection');
    const documentsSection = document.getElementById('documentsSection');
    const historySection = document.getElementById('historySection');
    const heroSection = document.getElementById('heroSection');
    const workspaceSection = document.getElementById('workspaceSection');
    const sideNavAiSummarize = document.getElementById('sideNavAiSummarize');

    const copilotDrawer = document.getElementById('aiCopilotDrawer');
    if (copilotDrawer) {
      copilotDrawer.style.display = 'none';
      copilotDrawer.classList.remove('open');
    }
    if (adminSection) adminSection.style.display = 'none';
    if (pricingSection) pricingSection.style.display = 'none';
    if (documentsSection) documentsSection.style.display = 'none';
    if (historySection) historySection.style.display = 'none';
    if (heroSection) heroSection.style.display = 'none';
    if (workspaceSection) workspaceSection.style.display = 'block';

    if (sideNavAiSummarize) setActiveNavItem(sideNavAiSummarize);

    try {
      sessionStorage.setItem(ACTIVE_VIEW_KEY, 'workspace');
    } catch (_err) {}

    // 4. Restore workspace document data from storage if empty
    if (window.pdfLinguaWorkspace && typeof window.pdfLinguaWorkspace.getCurrentDocData === 'function') {
      const currentDoc = window.pdfLinguaWorkspace.getCurrentDocData();
      if (!currentDoc) {
        try {
          const savedDocRaw = sessionStorage.getItem('pdfl_workspace_doc');
          if (savedDocRaw && typeof window.pdfLinguaWorkspace.renderWorkspace === 'function') {
            const parsedDoc = JSON.parse(savedDocRaw);
            if (parsedDoc) {
              window.pdfLinguaWorkspace.renderWorkspace(parsedDoc);
              if (sideNavAiSummarize) setActiveNavItem(sideNavAiSummarize);
            }
          }
        } catch (_e) {}
      }
    }

    // 5. Open AI Summary Card
    const card = document.getElementById('aiSummaryCard');
    if (card) {
      card.removeAttribute('hidden');
      card.style.display = 'block';
      card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    // Check if workspace currently has content to summarize
    const hasWorkspaceDoc = window.pdfLinguaWorkspace
      && typeof window.pdfLinguaWorkspace.getCurrentDocData === 'function'
      && Boolean(window.pdfLinguaWorkspace.getCurrentDocData());
    const paneOriginal = document.getElementById('paneOriginal');
    const paneTranslated = document.getElementById('paneTranslated');
    const hasText = (paneOriginal && paneOriginal.innerText && paneOriginal.innerText.trim())
      || (paneTranslated && paneTranslated.innerText && paneTranslated.innerText.trim());

    if (!hasWorkspaceDoc && !hasText) {
      if (typeof showToast === 'function') {
        showToast((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('toast_open_doc_for_summary') : 'Vui lòng mở một tài liệu hoặc tải lên tệp PDF để bắt đầu tóm tắt AI!', 'info');
      }
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (window.innerWidth < 768) closeMobileSidebar();
  }

  function handleProfileClick() {
    if (blockIfUploadLocked()) return false;
    const btnOpenAccountModal = document.getElementById('btnOpenAccountModal');
    const btnLogin = document.getElementById('btnLogin');

    let currentUser = null;
    try {
      const raw = localStorage.getItem('pdfl_user') || sessionStorage.getItem('pdfl_user');
      if (raw) currentUser = JSON.parse(raw);
    } catch (_err) { }

    if (currentUser && btnOpenAccountModal) {
      btnOpenAccountModal.click();
    } else if (btnLogin) {
      btnLogin.click();
    }

    if (window.innerWidth < 768) {
      closeMobileSidebar();
    }
  }

  function toggleSidebar() {
    setCollapsed(!isCollapsed, true);
  }

  function setCollapsed(collapsed, save = true) {
    isCollapsed = Boolean(collapsed);
    const appShell = document.getElementById('appShell');
    const appSidebar = document.getElementById('appSidebar');
    const btnToggleSidebar = document.getElementById('btnToggleSidebar');

    if (appSidebar) {
      appSidebar.classList.toggle('collapsed', isCollapsed);
    }

    if (appShell) {
      appShell.classList.toggle('sidebar-collapsed', isCollapsed);
    }

    if (btnToggleSidebar) {
      const expandText = (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('sidebar_expand_title') : 'Mở rộng thanh điều hướng';
      const collapseText = (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('sidebar_collapse_title') : 'Thu gọn thanh điều hướng';
      btnToggleSidebar.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
      btnToggleSidebar.setAttribute(
        'data-tooltip',
        isCollapsed ? expandText : collapseText
      );
      btnToggleSidebar.setAttribute(
        'aria-label',
        isCollapsed ? expandText : collapseText
      );
    }

    if (save) {
      try {
        localStorage.setItem(STORAGE_KEY, String(isCollapsed));
      } catch (_err) { }
    }
  }

  function openMobileSidebar() {
    isMobileOpen = true;
    const appSidebar = document.getElementById('appSidebar');
    const sidebarBackdrop = document.getElementById('sidebarBackdrop');

    if (appSidebar) appSidebar.classList.add('mobile-open');
    if (sidebarBackdrop) sidebarBackdrop.classList.add('active');
    document.body.style.overflow = 'hidden';
  }

  function closeMobileSidebar() {
    isMobileOpen = false;
    const appSidebar = document.getElementById('appSidebar');
    const sidebarBackdrop = document.getElementById('sidebarBackdrop');

    if (appSidebar) appSidebar.classList.remove('mobile-open');
    if (sidebarBackdrop) sidebarBackdrop.classList.remove('active');
    document.body.style.overflow = '';
  }

  function initNavItems() {
    const sideNavHome = document.getElementById('sideNavHome');
    const sideNavTranslate = document.getElementById('sideNavTranslate');
    const sideNavAiCopilot = document.getElementById('sideNavAiCopilot');
    const sideNavAiSummarize = document.getElementById('sideNavAiSummarize');
    const sideNavDocuments = document.getElementById('sideNavDocuments');
    const sideNavHistory = document.getElementById('sideNavHistory');
    const sideNavPricing = document.getElementById('sideNavPricing');
    const sideNavAdmin = document.getElementById('sideNavAdmin');
    const btnCloseDocumentsView = document.getElementById('btnCloseDocumentsView');
    const btnCloseHistoryView = document.getElementById('btnCloseHistoryView');
    const btnDocsUploadNew = document.getElementById('btnDocsUploadNew');
    const btnHistoryUploadPrompt = document.getElementById('btnHistoryUploadPrompt');
    const btnHistoryLoginPrompt = document.getElementById('btnHistoryLoginPrompt');
    const documentsSearchInput = document.getElementById('documentsSearchInput');
    const btnDocsRetry = document.getElementById('btnDocsRetry');
    const btnDocsLoginPrompt = document.getElementById('btnDocsLoginPrompt');

    if (documentsSearchInput) {
      documentsSearchInput.addEventListener('input', () => {
        renderDocumentsPageList(cachedDocuments, cachedToken);
      });
    }

    if (btnDocsRetry) {
      btnDocsRetry.addEventListener('click', (e) => {
        e.preventDefault();
        fetchRecentDocuments();
      });
    }

    if (btnDocsLoginPrompt) {
      btnDocsLoginPrompt.addEventListener('click', (e) => {
        e.preventDefault();
        const btnLogin = document.getElementById('btnLogin');
        if (btnLogin && typeof btnLogin.click === 'function') {
          btnLogin.click();
        }
      });
    }

    if (sideNavHome) {
      sideNavHome.addEventListener('click', (e) => {
        e.preventDefault();
        navigateToHome();
      });
    }

    if (sideNavTranslate) {
      sideNavTranslate.addEventListener('click', (e) => {
        e.preventDefault();
        if (blockIfUploadLocked()) return;
        const hasActiveDoc = window.pdfLinguaWorkspace
          && typeof window.pdfLinguaWorkspace.getCurrentDocData === 'function'
          && Boolean(window.pdfLinguaWorkspace.getCurrentDocData());

        if (hasActiveDoc) {
          const adminSection = document.getElementById('adminSection');
          const pricingSection = document.getElementById('pricingSection');
          const documentsSection = document.getElementById('documentsSection');
          const historySection = document.getElementById('historySection');
          const heroSection = document.getElementById('heroSection');
          const workspaceSection = document.getElementById('workspaceSection');
          const copilotDrawer = document.getElementById('aiCopilotDrawer');
    if (copilotDrawer) {
      copilotDrawer.style.display = 'none';
      copilotDrawer.classList.remove('open');
    }
    if (adminSection) adminSection.style.display = 'none';
          if (pricingSection) pricingSection.style.display = 'none';
          if (documentsSection) documentsSection.style.display = 'none';
          if (historySection) historySection.style.display = 'none';
          if (heroSection) heroSection.style.display = 'none';
          if (workspaceSection) workspaceSection.style.display = 'block';
          setActiveNavItem(sideNavTranslate);
          try {
            sessionStorage.setItem(ACTIVE_VIEW_KEY, 'workspace');
          } catch (_err) { }
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          // If no document has been translated yet, prompt user and stay on Trang chủ
          if (typeof showToast === 'function') {
            showToast((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('toast_no_translation_doc') : 'Chưa có tài liệu dịch thuật nào. Vui lòng tải lên tệp PDF tại Trang chủ để bắt đầu dịch!', 'info');
          }
          navigateToHome();
        }
        if (window.innerWidth < 768) closeMobileSidebar();
      });
    }

    if (sideNavAiCopilot) {
      sideNavAiCopilot.addEventListener('click', (e) => {
        e.preventDefault();
        openAiCopilotView();
      });
    }

    if (sideNavAiSummarize) {
      sideNavAiSummarize.addEventListener('click', (e) => {
        e.preventDefault();
        openAiSummarizeView();
      });
    }

    if (sideNavDocuments) {
      sideNavDocuments.addEventListener('click', (e) => {
        e.preventDefault();
        openDocumentsView();
      });
    }

    if (sideNavHistory) {
      sideNavHistory.addEventListener('click', (e) => {
        e.preventDefault();
        openHistoryView();
      });
    }

    if (btnCloseDocumentsView) {
      btnCloseDocumentsView.addEventListener('click', (e) => {
        e.preventDefault();
        closeDocumentsView();
      });
    }

    if (btnCloseHistoryView) {
      btnCloseHistoryView.addEventListener('click', (e) => {
        e.preventDefault();
        closeHistoryView();
      });
    }

    if (btnDocsUploadNew) {
      btnDocsUploadNew.addEventListener('click', (e) => {
        e.preventDefault();
        triggerPdfUpload();
      });
    }

    if (btnHistoryUploadPrompt) {
      btnHistoryUploadPrompt.addEventListener('click', (e) => {
        e.preventDefault();
        triggerPdfUpload();
      });
    }

    if (btnHistoryLoginPrompt) {
      btnHistoryLoginPrompt.addEventListener('click', (e) => {
        e.preventDefault();
        handleProfileClick();
      });
    }

    const sideNavPricingChevron = document.getElementById('sideNavPricingChevron');
    const sideNavPricingPlans = document.getElementById('sideNavPricingPlans');
    const sideNavPricingBilling = document.getElementById('sideNavPricingBilling');
    const sideNavPricingQuota = document.getElementById('sideNavPricingQuota');

    if (sideNavPricingChevron) {
      sideNavPricingChevron.addEventListener('click', (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
        const pricingGroup = document.getElementById('sideNavPricingGroup');
        const nextExpanded = pricingGroup ? !pricingGroup.classList.contains('is-expanded') : true;
        setPricingGroupExpanded(nextExpanded);
      });
    }

    if (sideNavPricing) {
      sideNavPricing.addEventListener('click', (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        const pricingSection = document.getElementById('pricingSection');
        const pricingGroup = document.getElementById('sideNavPricingGroup');
        const appSidebar = document.getElementById('appSidebar');
        const isPricingVisible = pricingSection && pricingSection.style.display !== 'none';
        const isSidebarCollapsed = appSidebar && appSidebar.classList.contains('collapsed');

        if (isPricingVisible && !isSidebarCollapsed) {
          const nextExpanded = pricingGroup ? !pricingGroup.classList.contains('is-expanded') : true;
          setPricingGroupExpanded(nextExpanded);
          return;
        }

        navigateToPricingSubView('plans');
      });
    }

    [
      { el: sideNavPricingPlans, tab: 'plans' },
      { el: sideNavPricingBilling, tab: 'history' },
      { el: sideNavPricingQuota, tab: 'quota' },
    ].forEach(({ el, tab }) => {
      if (!el) return;
      el.addEventListener('click', (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        navigateToPricingSubView(tab);
      });
    });

    const sideNavAdminChevron = document.getElementById('sideNavAdminChevron');
    const sideNavAdminOverview = document.getElementById('sideNavAdminOverview');
    const sideNavAdminUsers = document.getElementById('sideNavAdminUsers');
    const sideNavAdminAccessLogs = document.getElementById('sideNavAdminAccessLogs');
    const sideNavAdminTransactions = document.getElementById('sideNavAdminTransactions');
    const sideNavAdminPromoCodes = document.getElementById('sideNavAdminPromoCodes');
    const sideNavAdminFeedbacks = document.getElementById('sideNavAdminFeedbacks');

    if (sideNavAdminChevron) {
      sideNavAdminChevron.addEventListener('click', (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
        const adminGroup = document.getElementById('sideNavAdminItem');
        const nextExpanded = adminGroup ? !adminGroup.classList.contains('is-expanded') : true;
        setAdminGroupExpanded(nextExpanded);
      });
    }

    if (sideNavAdmin) {
      sideNavAdmin.addEventListener('click', (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        const adminSection = document.getElementById('adminSection');
        const adminGroup = document.getElementById('sideNavAdminItem');
        const appSidebar = document.getElementById('appSidebar');
        const isAdminVisible = adminSection && adminSection.style.display !== 'none';
        const isSidebarCollapsed = appSidebar && appSidebar.classList.contains('collapsed');

        if (isAdminVisible && !isSidebarCollapsed) {
          const nextExpanded = adminGroup ? !adminGroup.classList.contains('is-expanded') : true;
          setAdminGroupExpanded(nextExpanded);
          return;
        }

        navigateToAdminSubView('overview');
      });
    }

    [
      { el: sideNavAdminOverview, tab: 'overview' },
      { el: sideNavAdminUsers, tab: 'users' },
      { el: sideNavAdminAccessLogs, tab: 'access-logs' },
      { el: sideNavAdminTransactions, tab: 'transactions' },
      { el: sideNavAdminPromoCodes, tab: 'promo-codes' },
      { el: sideNavAdminFeedbacks, tab: 'feedbacks' },
    ].forEach(({ el, tab }) => {
      if (!el) return;
      el.addEventListener('click', (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        navigateToAdminSubView(tab);
      });
    });

    // Top header navigation links delegation
    if (typeof document.querySelectorAll === 'function') {
      const headerNavLinks = document.querySelectorAll('.nav-menu .nav-link');
      if (headerNavLinks && typeof headerNavLinks.forEach === 'function') {
        headerNavLinks.forEach((link) => {
          link.addEventListener('click', (e) => {
            const href = typeof link.getAttribute === 'function' ? link.getAttribute('href') : null;
            if (href === '#home') {
              e.preventDefault();
              navigateToHome();
            } else if (href === '#translate') {
              e.preventDefault();
              if (sideNavTranslate) sideNavTranslate.click();
            } else if (href === '#ai-copilot') {
              e.preventDefault();
              openAiCopilotView();
            } else if (href === '#ai-summarize') {
              e.preventDefault();
              openAiSummarizeView();
            } else if (href === '#pricing') {
              e.preventDefault();
              if (sideNavPricing) sideNavPricing.click();
            }
          });
        });
      }
    }
  }

  function setPricingGroupExpanded(expanded) {
    const group = document.getElementById('sideNavPricingGroup');
    const toggle = document.getElementById('sideNavPricing');
    const isExp = Boolean(expanded);
    if (group && group.classList) {
      group.classList.toggle('is-expanded', isExp);
    }
    if (toggle && typeof toggle.setAttribute === 'function') {
      toggle.setAttribute('aria-expanded', isExp ? 'true' : 'false');
    }
  }

  function setActivePricingSubmenu(subTab) {
    const subPlans = document.getElementById('sideNavPricingPlans');
    const subBilling = document.getElementById('sideNavPricingBilling');
    const subQuota = document.getElementById('sideNavPricingQuota');
    const map = {
      plans: subPlans,
      history: subBilling,
      quota: subQuota,
    };

    [subPlans, subBilling, subQuota].forEach((el) => {
      if (!el) return;
      if (el.classList) el.classList.remove('active');
      if (typeof el.removeAttribute === 'function') el.removeAttribute('aria-current');
    });

    const target = subTab ? map[subTab] : null;
    if (target) {
      if (target.classList) target.classList.add('active');
      if (typeof target.setAttribute === 'function') target.setAttribute('aria-current', 'page');
    }
  }

  function navigateToPricingSubView(subTab) {
    if (blockIfUploadLocked()) return false;
    const targetTab = (subTab === 'history' || subTab === 'quota') ? subTab : 'plans';
    const sideNavPricing = document.getElementById('sideNavPricing');
    if (sideNavPricing) setActiveNavItem(sideNavPricing);
    setPricingGroupExpanded(true);
    setActivePricingSubmenu(targetTab);

    try {
      sessionStorage.removeItem(ACTIVE_VIEW_KEY);
    } catch (_err) { }

    if (window.PDFLinguaPricing && typeof window.PDFLinguaPricing.openPricingView === 'function') {
      window.PDFLinguaPricing.openPricingView(undefined, targetTab);
    } else {
      const adminSection = document.getElementById('adminSection');
      const heroSection = document.getElementById('heroSection');
      const workspaceSection = document.getElementById('workspaceSection');
      const documentsSection = document.getElementById('documentsSection');
      const historySection = document.getElementById('historySection');
      const pricingSection = document.getElementById('pricingSection');
      const copilotDrawer = document.getElementById('aiCopilotDrawer');
      if (copilotDrawer) {
        copilotDrawer.style.display = 'none';
        copilotDrawer.classList.remove('open');
      }
      if (adminSection) adminSection.style.display = 'none';
      if (heroSection) heroSection.style.display = 'none';
      if (workspaceSection) workspaceSection.style.display = 'none';
      if (documentsSection) documentsSection.style.display = 'none';
      if (historySection) historySection.style.display = 'none';
      if (pricingSection) pricingSection.style.display = 'block';

      const plansContainer = document.getElementById('pricingPlansContainer');
      const historyContainer = document.getElementById('billingHistoryContainer');
      const quotaContainer = document.getElementById('quotaDashboardContainer');
      if (plansContainer) plansContainer.style.display = targetTab === 'plans' ? 'block' : 'none';
      if (historyContainer) historyContainer.style.display = targetTab === 'history' ? 'block' : 'none';
      if (quotaContainer) quotaContainer.style.display = targetTab === 'quota' ? 'block' : 'none';
    }

    if (window.innerWidth < 768) closeMobileSidebar();
  }

  function setAdminGroupExpanded(expanded) {
    const group = document.getElementById('sideNavAdminItem');
    const toggle = document.getElementById('sideNavAdmin');
    const isExp = Boolean(expanded);
    if (group && group.classList) {
      group.classList.toggle('is-expanded', isExp);
    }
    if (toggle && typeof toggle.setAttribute === 'function') {
      toggle.setAttribute('aria-expanded', isExp ? 'true' : 'false');
    }
  }

  function setActiveAdminSubmenu(subTab) {
    const subOverview = document.getElementById('sideNavAdminOverview');
    const subUsers = document.getElementById('sideNavAdminUsers');
    const subAccessLogs = document.getElementById('sideNavAdminAccessLogs');
    const subTransactions = document.getElementById('sideNavAdminTransactions');
    const subPromoCodes = document.getElementById('sideNavAdminPromoCodes');
    const subFeedbacks = document.getElementById('sideNavAdminFeedbacks');
    const map = {
      overview: subOverview,
      users: subUsers,
      'access-logs': subAccessLogs,
      transactions: subTransactions,
      'promo-codes': subPromoCodes,
      feedbacks: subFeedbacks,
    };

    [subOverview, subUsers, subAccessLogs, subTransactions, subPromoCodes, subFeedbacks].forEach((el) => {
      if (!el) return;
      if (el.classList) el.classList.remove('active');
      if (typeof el.removeAttribute === 'function') el.removeAttribute('aria-current');
    });

    const target = subTab ? map[subTab] : null;
    if (target) {
      if (target.classList) target.classList.add('active');
      if (typeof target.setAttribute === 'function') target.setAttribute('aria-current', 'page');
    }
  }

  function enforceAdminUrlRouteGuard() {
    try {
      if (typeof window === 'undefined' || !window.location) return;
      if (isUploadPageLocked()) return;
      const hash = (window.location.hash || '').toLowerCase();
      if (
        hash === '#admin' ||
        hash.startsWith('#admin-') ||
        hash.startsWith('#adminsection')
      ) {
        const user = getStoredUser();
        const token = getStoredAuthToken();
        const isAdmin = Boolean(user && user.role === 'admin' && token);
        if (!isAdmin) {
          const adminSection = document.getElementById('adminSection');
          if (adminSection) adminSection.style.display = 'none';
          try {
            if (typeof history !== 'undefined' && typeof history.replaceState === 'function') {
              history.replaceState(null, '', '#translate');
            } else {
              window.location.hash = '#translate';
            }
          } catch (_e) {}
          const msg = (window.i18n && typeof window.i18n.t === 'function')
            ? window.i18n.t('admin_forbidden_toast')
            : 'Bạn không có quyền truy cập khu vực quản trị.';
          if (typeof showToast === 'function') {
            showToast(msg, 'error');
          }
        }
      }
    } catch (_err) {}
  }

  function navigateToAdminSubView(subTab) {
    if (blockIfUploadLocked()) return false;
    const user = getStoredUser();
    if (user && user.role !== 'admin') {
      const adminSection = document.getElementById('adminSection');
      if (adminSection) adminSection.style.display = 'none';
      try {
        if (typeof history !== 'undefined' && typeof history.replaceState === 'function') {
          history.replaceState(null, '', '#translate');
        }
      } catch (_e) {}
      const msg = (window.i18n && typeof window.i18n.t === 'function')
        ? window.i18n.t('admin_forbidden_toast')
        : 'Bạn không có quyền truy cập khu vực quản trị.';
      if (typeof showToast === 'function') {
        showToast(msg, 'error');
      }
      return;
    }

    const targetTab = (
      subTab === 'users' ||
      subTab === 'access-logs' ||
      subTab === 'transactions' ||
      subTab === 'promo-codes' ||
      subTab === 'feedbacks'
    ) ? subTab : 'overview';
    const sideNavAdmin = document.getElementById('sideNavAdmin');
    if (sideNavAdmin) setActiveNavItem(sideNavAdmin);
    setAdminGroupExpanded(true);
    setActiveAdminSubmenu(targetTab);

    try {
      sessionStorage.removeItem(ACTIVE_VIEW_KEY);
    } catch (_err) { }

    const pricingSection = document.getElementById('pricingSection');
    const documentsSection = document.getElementById('documentsSection');
    const historySection = document.getElementById('historySection');
    if (pricingSection) pricingSection.style.display = 'none';
    if (documentsSection) documentsSection.style.display = 'none';
    if (historySection) historySection.style.display = 'none';

    if (window.pdfLinguaAdmin && typeof window.pdfLinguaAdmin.openAdminView === 'function') {
      window.pdfLinguaAdmin.openAdminView(targetTab);
    } else {
      const adminSection = document.getElementById('adminSection');
      const heroSection = document.getElementById('heroSection');
      const workspaceSection = document.getElementById('workspaceSection');
      if (workspaceSection) workspaceSection.style.display = 'none';
      if (adminSection) adminSection.style.display = 'block';
      if (heroSection) heroSection.style.display = 'none';

      const tabOverview = document.getElementById('adminTabOverview');
      const tabUsers = document.getElementById('adminTabUsers');
      const tabAccessLogs = document.getElementById('adminTabAccessLogs');
      const tabTransactions = document.getElementById('adminTabTransactions');
      const tabPromoCodes = document.getElementById('adminTabPromoCodes');
      const tabFeedbacks = document.getElementById('adminTabFeedbacks');
      if (tabOverview) tabOverview.style.display = targetTab === 'overview' ? 'block' : 'none';
      if (tabUsers) tabUsers.style.display = targetTab === 'users' ? 'block' : 'none';
      if (tabAccessLogs) tabAccessLogs.style.display = targetTab === 'access-logs' ? 'block' : 'none';
      if (tabTransactions) tabTransactions.style.display = targetTab === 'transactions' ? 'block' : 'none';
      if (tabPromoCodes) tabPromoCodes.style.display = targetTab === 'promo-codes' ? 'block' : 'none';
      if (tabFeedbacks) tabFeedbacks.style.display = targetTab === 'feedbacks' ? 'block' : 'none';
    }

    if (window.innerWidth < 768) closeMobileSidebar();
  }

  function setActiveNavItem(targetItem) {
    const allItems = document.querySelectorAll('.sidebar-nav-item');
    allItems.forEach((item) => item.classList.remove('active'));
    if (targetItem) targetItem.classList.add('active');

    const sideNavPricing = document.getElementById('sideNavPricing');
    if (!targetItem || targetItem !== sideNavPricing) {
      setActivePricingSubmenu(null);
      setPricingGroupExpanded(false);
    }

    const sideNavAdmin = document.getElementById('sideNavAdmin');
    if (!targetItem || targetItem !== sideNavAdmin) {
      setActiveAdminSubmenu(null);
      setAdminGroupExpanded(false);
    }

    if (typeof document.querySelectorAll === 'function') {
      const headerLinks = document.querySelectorAll('.nav-menu .nav-link');
      if (headerLinks && typeof headerLinks.forEach === 'function') {
        const targetHref = targetItem && typeof targetItem.getAttribute === 'function'
          ? targetItem.getAttribute('href')
          : null;
        headerLinks.forEach((link) => {
          const linkHref = typeof link.getAttribute === 'function' ? link.getAttribute('href') : null;
          if (targetHref && linkHref === targetHref) {
            link.classList.add('active');
          } else {
            link.classList.remove('active');
          }
        });
      }
    }
  }

  /**
   * Synchronize User Profile in Sidebar
   * Matches target specifications:
   * - Guest: "Khách", SVG user avatar.
   * - Pro: User name, "Gói Pro VIP" (amber/gold), initial letter avatar.
   * - Admin: Admin name, "Quản trị viên" (son red), initial letter avatar, reveal admin nav item.
   */
  function syncUserProfile(user) {
    let currentUser = user;
    if (currentUser === undefined) {
      try {
        const raw = localStorage.getItem('pdfl_user') || sessionStorage.getItem('pdfl_user');
        if (raw) currentUser = JSON.parse(raw);
      } catch (_err) { }
    }

    const appShell = document.getElementById('appShell');
    const avatarEl = document.getElementById('sidebarUserAvatar');
    const nameEl = document.getElementById('sidebarUserName');
    const roleEl = document.getElementById('sidebarUserRole');
    const sideNavAdminItem = document.getElementById('sideNavAdminItem');
    const profileCard = document.getElementById('sidebarUserProfile');
    const sideNavAiCopilot = document.getElementById('sideNavAiCopilot');
    const sideNavAiSummarize = document.getElementById('sideNavAiSummarize');
    const sideNavDocuments = document.getElementById('sideNavDocuments');
    const sideNavHistory = document.getElementById('sideNavHistory');
    const btnAiSummarize = document.getElementById('btnAiSummarize');
    const btnAiCopilot = document.getElementById('btnAiCopilot');

    if (appShell) {
      appShell.classList.remove('guest-mode');
    }

    if (profileCard) {
      const isEn = (typeof i18n !== 'undefined' && typeof i18n.getLanguage === 'function')
        ? i18n.getLanguage() === 'en'
        : false;
      const tooltip = currentUser && (currentUser.email || currentUser.id)
        ? (isEn ? 'Personal Account' : 'Tài khoản cá nhân')
        : (isEn ? 'Guest' : 'Khách');
      profileCard.setAttribute('data-tooltip', tooltip);
    }

    const role = currentUser ? (currentUser.role || 'free').toLowerCase() : 'guest';
    const isProOrAdmin = role === 'pro' || role === 'ultra' || role === 'admin';

    // Update Pro VIP AI features appearance (dimmed on Free/Guest, fully active on Pro/Admin)
    if (sideNavAiCopilot) {
      if (isProOrAdmin) {
        sideNavAiCopilot.classList.remove('is-dimmed');
        sideNavAiCopilot.removeAttribute('title');
      } else {
        sideNavAiCopilot.classList.add('is-dimmed');
        sideNavAiCopilot.setAttribute('title', (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('tooltip_copilot_pro_only') : 'Tính năng Hỏi đáp AI dành cho Gói Pro');
      }
    }

    if (sideNavAiSummarize) {
      if (isProOrAdmin) {
        sideNavAiSummarize.classList.remove('is-dimmed');
        sideNavAiSummarize.removeAttribute('title');
      } else {
        sideNavAiSummarize.classList.add('is-dimmed');
        sideNavAiSummarize.setAttribute('title', (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('tooltip_summary_pro_only') : 'Tính năng Tóm tắt văn bản dành cho Gói Pro');
      }
    }

    // Update Documents & History appearance (dimmed on Guest, fully active when logged in)
    const isLoggedIn = Boolean(currentUser && (currentUser.email || currentUser.id));
    updateSidebarEmptyDocsContent(isLoggedIn);
    if (sideNavDocuments) {
      if (isLoggedIn) {
        sideNavDocuments.classList.remove('is-dimmed');
        sideNavDocuments.removeAttribute('title');
      } else {
        sideNavDocuments.classList.add('is-dimmed');
        sideNavDocuments.setAttribute('title', (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('tooltip_documents_auth_only') : 'Tính năng Tài liệu (Dành cho người dùng đã đăng nhập)');
      }
    }

    if (sideNavHistory) {
      if (isLoggedIn) {
        sideNavHistory.classList.remove('is-dimmed');
        sideNavHistory.removeAttribute('title');
      } else {
        sideNavHistory.classList.add('is-dimmed');
        sideNavHistory.setAttribute('title', (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('tooltip_history_auth_only') : 'Tính năng Lịch sử xử lý (Dành cho người dùng đã đăng nhập)');
      }
    }

    if (btnAiSummarize) {
      if (isProOrAdmin) {
        btnAiSummarize.classList.remove('is-dimmed');
        btnAiSummarize.removeAttribute('title');
      } else {
        btnAiSummarize.classList.add('is-dimmed');
        btnAiSummarize.setAttribute('title', (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('tooltip_btn_summary_pro_only') : 'Tính năng Tóm tắt văn bản bằng AI (Dành cho Gói Pro)');
      }
    }

    if (btnAiCopilot) {
      if (isProOrAdmin) {
        btnAiCopilot.classList.remove('is-dimmed');
        btnAiCopilot.removeAttribute('title');
      } else {
        btnAiCopilot.classList.add('is-dimmed');
        btnAiCopilot.setAttribute('title', (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('tooltip_btn_copilot_pro_only') : 'Tính năng Hỏi đáp AI về tài liệu (Dành cho Gói Pro)');
      }
    }

    if (currentUser && (currentUser.email || currentUser.id)) {
      const displayName = currentUser.full_name || currentUser.email || ((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('common_user') : 'Người dùng');
      const initial = (currentUser.full_name ? currentUser.full_name.trim().charAt(0) : (currentUser.email ? currentUser.email.trim().charAt(0) : 'U')).toUpperCase() || 'U';

      if (avatarEl) {
        if (currentUser.avatar_url) {
          const resolvedSidebarSrc = (typeof window !== 'undefined' && window.pdfLinguaAuth && typeof window.pdfLinguaAuth.resolveAvatarUrl === 'function')
            ? window.pdfLinguaAuth.resolveAvatarUrl(currentUser.avatar_url)
            : ((currentUser.avatar_url && currentUser.avatar_url.startsWith('/')) ? `${API_BASE_URL}${currentUser.avatar_url}` : currentUser.avatar_url);
          const safeSidebarSrc = escapeHtml(resolvedSidebarSrc);
          const safeDisplayName = escapeHtml(displayName);
          avatarEl.innerHTML = `<img src="${safeSidebarSrc}" alt="${safeDisplayName}" class="sidebar-avatar-img">`;
          const sImg = avatarEl.querySelector ? avatarEl.querySelector('img') : null;
          if (sImg) {
            const handleSidebarImgError = () => {
              sImg.onerror = null;
              avatarEl.innerHTML = '';
              avatarEl.textContent = initial;
            };
            sImg.onerror = handleSidebarImgError;
            if (typeof sImg.addEventListener === 'function') {
              sImg.addEventListener('error', handleSidebarImgError);
            }
          }
        } else {
          avatarEl.innerHTML = '';
          avatarEl.textContent = initial;
        }
        if (role === 'admin') {
          avatarEl.style.background = '#FFF1F0';
          avatarEl.style.color = '#C9201C';
          avatarEl.style.borderColor = '#FFCDD2';
        } else if (role === 'ultra') {
          avatarEl.style.background = '#EFF6FF';
          avatarEl.style.color = '#1D4ED8';
          avatarEl.style.borderColor = '#BFDBFE';
        } else if (role === 'pro') {
          avatarEl.style.background = '#FEF3C7';
          avatarEl.style.color = '#B45309';
          avatarEl.style.borderColor = '#FCD34D';
        } else {
          avatarEl.style.background = '#F1F5F9';
          avatarEl.style.color = '#334155';
          avatarEl.style.borderColor = '#CBD5E1';
        }
      }

      if (nameEl) nameEl.textContent = displayName;

      const roleIconEl = document.getElementById('sidebarUserRoleIcon');
      if (roleEl) {
        roleEl.style.display = '';
        const isEn = (typeof i18n !== 'undefined' && typeof i18n.getLanguage === 'function')
          ? i18n.getLanguage() === 'en'
          : false;

        if (role === 'admin') {
          roleEl.textContent = isEn ? 'Admin' : 'Quản trị viên';
          roleEl.style.color = '#C9201C';
          if (roleIconEl) {
            roleIconEl.style.display = 'inline-flex';
            roleIconEl.style.color = '#C9201C';
            roleIconEl.innerHTML = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>';
          }
        } else if (role === 'ultra') {
          roleEl.textContent = isEn ? 'Ultra VIP' : 'Người dùng Ultra';
          roleEl.style.color = '#2563EB';
          if (roleIconEl) {
            roleIconEl.style.display = 'inline-flex';
            roleIconEl.style.color = '#2563EB';
            roleIconEl.innerHTML = '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M12 2L20.66 7V17L12 22L3.34 17V7L12 2ZM12 6.5L13.6 10.4L17.5 12L13.6 13.6L12 17.5L10.4 13.6L6.5 12L10.4 10.4L12 6.5Z"></path></svg>';
          }
        } else if (role === 'pro') {
          roleEl.textContent = isEn ? 'Pro User' : (typeof i18n !== 'undefined' && typeof i18n.t === 'function' && i18n.getLanguage() === 'vi' ? 'Người dùng Pro' : 'Gói Pro');
          roleEl.style.color = '#F59E0B';
          if (roleIconEl) {
            roleIconEl.style.display = 'inline-flex';
            roleIconEl.style.color = '#D97706';
            roleIconEl.innerHTML = '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><path d="M13.5 2L4.5 13.5H11.5L10.5 22L19.5 10.5H12.5L13.5 2Z"></path></svg>';
          }
        } else {
          roleEl.textContent = isEn ? 'Free User' : (typeof i18n !== 'undefined' && typeof i18n.t === 'function' && i18n.getLanguage() === 'vi' ? 'Người dùng Free' : 'Gói Miễn phí');
          roleEl.style.color = '#64748B';
          if (roleIconEl) {
            roleIconEl.innerHTML = '';
            roleIconEl.style.display = 'none';
          }
        }
      }

      if (sideNavAdminItem) {
        sideNavAdminItem.style.display = role === 'admin' ? 'block' : 'none';
      }
    } else {
      // Guest mode: default values matching white theme
      if (avatarEl) {
        avatarEl.innerHTML = `
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
            <circle cx="12" cy="7" r="4"></circle>
          </svg>
        `;
        avatarEl.style.background = '#F8FAFC';
        avatarEl.style.color = '#64748B';
        avatarEl.style.borderColor = '#CBD5E1';
      }

      const isEn = (typeof i18n !== 'undefined' && typeof i18n.getLanguage === 'function')
        ? i18n.getLanguage() === 'en'
        : false;
      if (nameEl) nameEl.textContent = isEn ? 'Guest' : 'Khách';
      if (roleEl) {
        roleEl.textContent = '';
        roleEl.style.display = 'none';
      }
      const roleIconGuest = document.getElementById('sidebarUserRoleIcon');
      if (roleIconGuest) {
        roleIconGuest.innerHTML = '';
        roleIconGuest.style.display = 'none';
      }

      if (sideNavAdminItem) {
        sideNavAdminItem.style.display = 'none';
      }
    }
  }

  /**
   * Retrieve stored JWT token using existing auth mechanism
   */
  function getStoredAuthToken() {
    if (typeof window !== 'undefined' && window.pdfLinguaAuth && typeof window.pdfLinguaAuth.getStoredToken === 'function') {
      const authToken = window.pdfLinguaAuth.getStoredToken();
      if (authToken && authToken !== 'null' && authToken !== 'undefined') {
        return authToken;
      }
    }
    try {
      const token = localStorage.getItem('pdfl_token') || sessionStorage.getItem('pdfl_token');
      if (token && token !== 'null' && token !== 'undefined') {
        return token;
      }
    } catch (_err) { }
    return null;
  }

  /**
   * Retrieve stored user profile from auth module or session/local storage
   */
  function getStoredUser() {
    if (typeof window !== 'undefined' && window.pdfLinguaAuth && typeof window.pdfLinguaAuth.getStoredUser === 'function') {
      const authUser = window.pdfLinguaAuth.getStoredUser();
      if (authUser) return authUser;
    }
    try {
      const raw = localStorage.getItem('pdfl_user') || sessionStorage.getItem('pdfl_user');
      return raw ? JSON.parse(raw) : null;
    } catch (_err) {
      return null;
    }
  }

  /**
   * Helper to switch UI states in #documentsSection
   * Supported states: 'loading' | 'empty' | 'error' | 'unauthenticated' | 'content'
   */
  function setDocumentsSectionState(state, errorMessage) {
    const tableEl = document.getElementById('documentsTable');
    const tbodyEl = document.getElementById('documentsTableBody');
    const loadingStateEl = document.getElementById('documentsLoadingState');
    const emptyStateEl = document.getElementById('documentsEmptyState');
    const errorStateEl = document.getElementById('documentsErrorState');
    const errorTextEl = document.getElementById('documentsErrorText');
    const unauthStateEl = document.getElementById('documentsUnauthState');
    const countBadge = document.getElementById('documentsCountBadge');

    if (loadingStateEl) loadingStateEl.style.display = state === 'loading' ? 'block' : 'none';
    if (emptyStateEl) emptyStateEl.style.display = state === 'empty' ? 'block' : 'none';
    if (errorStateEl) errorStateEl.style.display = state === 'error' ? 'block' : 'none';
    if (unauthStateEl) unauthStateEl.style.display = state === 'unauthenticated' ? 'block' : 'none';

    if (state === 'error' && errorTextEl && errorMessage) {
      errorTextEl.textContent = errorMessage;
    }

    if (state !== 'content') {
      if (tableEl) tableEl.style.display = 'none';
      if (tbodyEl && state !== 'loading') tbodyEl.innerHTML = '';
      if (countBadge && (state === 'unauthenticated' || state === 'error' || state === 'empty')) {
        if (state !== 'empty') {
          countBadge.textContent = isEnLanguage() ? '0 documents' : '0 tài liệu';
        }
      }
    }
  }

  /**
   * Update Sidebar Recent Docs Empty State content based on authentication state
   * - Guest (Chưa đăng nhập): "Đăng nhập để lưu tài liệu" & prompt login
   * - Logged In (Đã đăng nhập, 0 tài liệu): "Bạn chưa có tài liệu nào." & "Hãy tải tài liệu đầu tiên của bạn!"
   */
  function updateSidebarEmptyDocsContent(isLoggedIn) {
    const emptyStateEl = document.getElementById('sidebarEmptyDocsState');
    if (!emptyStateEl) return;

    try {
      const titleEl = typeof emptyStateEl.querySelector === 'function'
        ? emptyStateEl.querySelector('.empty-state-title')
        : null;
      const descEl = typeof emptyStateEl.querySelector === 'function'
        ? emptyStateEl.querySelector('.empty-state-desc')
        : null;

      const isEn = (typeof i18n !== 'undefined' && typeof i18n.getLanguage === 'function')
        ? i18n.getLanguage() === 'en'
        : false;

      if (!isLoggedIn) {
        if (titleEl) titleEl.textContent = isEn ? 'Sign in to save documents' : 'Đăng nhập để lưu tài liệu';
        if (descEl) {
          descEl.innerHTML = isEn
            ? 'Translated documents will be saved automatically here.<br><span class="empty-state-action" id="emptyStateLoginAction">Sign in now &rarr;</span>'
            : 'Tài liệu đã dịch sẽ được lưu tự động tại đây.<br><span class="empty-state-action" id="emptyStateLoginAction">Đăng nhập ngay &rarr;</span>';
        }
        if (typeof emptyStateEl.setAttribute === 'function') {
          emptyStateEl.setAttribute('data-tooltip', isEn ? 'Click to sign in' : 'Bấm để đăng nhập');
        }
      } else {
        if (titleEl) titleEl.textContent = isEn ? 'You have no documents yet.' : 'Bạn chưa có tài liệu nào.';
        if (descEl) {
          descEl.textContent = isEn ? 'Upload your first document to get started!' : 'Hãy tải tài liệu đầu tiên của bạn!';
        }
        if (typeof emptyStateEl.setAttribute === 'function') {
          emptyStateEl.setAttribute('data-tooltip', isEn ? 'Click to upload PDF' : 'Bấm để tải tệp PDF lên');
        }
      }
    } catch (_e) {}
  }

  /**
   * Fetch and Render User Documents from Backend
   * Updates both Sidebar recent list and Main #documentsSection table.
   * Deduplicates concurrent requests for the same auth token.
   */
  async function fetchRecentDocuments() {
    const token = getStoredAuthToken();

    if (inFlightDocsPromise && inFlightToken === token) {
      return inFlightDocsPromise;
    }

    const emptyStateEl = document.getElementById('sidebarEmptyDocsState');
    let docListEl = document.getElementById('sidebarDocList');
    const container = document.getElementById('sidebarRecentDocs');

    if (container && !docListEl) {
      docListEl = document.createElement('ul');
      docListEl.className = 'sidebar-doc-list';
      docListEl.id = 'sidebarDocList';
      container.appendChild(docListEl);
    }

    if (!token) {
      // Unauthenticated State
      cachedDocuments = [];
      cachedToken = null;
      if (emptyStateEl) {
        emptyStateEl.style.display = 'block';
        updateSidebarEmptyDocsContent(false);
      }
      if (docListEl) {
        docListEl.style.display = 'none';
        docListEl.innerHTML = '';
      }
      const countBadge = document.getElementById('documentsCountBadge');
      if (countBadge) countBadge.textContent = isEnLanguage() ? '0 documents' : '0 tài liệu';
      setDocumentsSectionState('unauthenticated');
      return Promise.resolve([]);
    }

    inFlightToken = token;
    setDocumentsSectionState('loading');

    inFlightDocsPromise = (async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/api/documents`, {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });

        if (response.status === 401) {
          cachedDocuments = [];
          cachedToken = null;
          if (emptyStateEl) {
            emptyStateEl.style.display = 'block';
            updateSidebarEmptyDocsContent(false);
          }
          if (docListEl) {
            docListEl.style.display = 'none';
            docListEl.innerHTML = '';
          }
          const countBadge = document.getElementById('documentsCountBadge');
          if (countBadge) countBadge.textContent = isEnLanguage() ? '0 documents' : '0 tài liệu';
          setDocumentsSectionState('unauthenticated');
          return [];
        }

        if (!response.ok) {
          let errMsg = t('docs_load_error', 'Không thể tải danh sách tài liệu từ máy chủ.');
          try {
            const errData = await response.json();
            if (errData && errData.detail) errMsg = errData.detail;
          } catch (_e) { }
          throw new Error(errMsg);
        }

        const result = await response.json();
        const docs = result && Array.isArray(result.data) ? result.data : [];

        cachedDocuments = docs;
        cachedToken = token;

        if (docs.length === 0) {
          if (emptyStateEl) {
            emptyStateEl.style.display = 'block';
            updateSidebarEmptyDocsContent(true);
          }
          if (docListEl) {
            docListEl.style.display = 'none';
            docListEl.innerHTML = '';
          }
        } else {
          if (emptyStateEl) emptyStateEl.style.display = 'none';
          if (docListEl) {
            docListEl.style.display = 'flex';
            docListEl.innerHTML = '';

            // Display up to 8 recent documents in Sidebar
            const recentDocs = docs.slice(0, 8);
            recentDocs.forEach((doc) => {
              const item = createDocumentItem(doc, token);
              docListEl.appendChild(item);
            });
          }
        }

        renderDocumentsPageList(docs, token);
        return docs;
      } catch (err) {
        cachedDocuments = [];
        cachedToken = null;
        if (emptyStateEl) emptyStateEl.style.display = 'block';
        if (docListEl) docListEl.style.display = 'none';
        const errorMsg = (err && err.message && err.message !== 'Failed to fetch')
          ? err.message
          : t('docs_net_error', 'Đã xảy ra lỗi kết nối khi tải dữ liệu từ máy chủ. Vui lòng thử lại.');
        setDocumentsSectionState('error', errorMsg);
        return [];
      } finally {
        inFlightDocsPromise = null;
        inFlightToken = null;
      }
    })();

    return inFlightDocsPromise;
  }

  /**
   * Render user documents into #documentsSection table (#documentsTableBody & #documentsCountBadge)
   */
  function renderDocumentsPageList(docs, token) {
    const countBadge = document.getElementById('documentsCountBadge');
    const tableEl = document.getElementById('documentsTable');
    const tbodyEl = document.getElementById('documentsTableBody');
    const searchInput = document.getElementById('documentsSearchInput');

    const allDocs = Array.isArray(docs) ? docs : [];
    if (countBadge) {
      const isEn = isEnLanguage();
      countBadge.textContent = isEn
        ? (allDocs.length === 1 ? '1 document' : `${allDocs.length} documents`)
        : `${allDocs.length} tài liệu`;
    }

    if (!tableEl || !tbodyEl) return;

    const query = searchInput && typeof searchInput.value === 'string'
      ? searchInput.value.trim().toLowerCase()
      : '';

    const filteredDocs = query
      ? allDocs.filter((d) => String(d.original_filename || '').toLowerCase().includes(query))
      : allDocs;

    if (filteredDocs.length === 0) {
      setDocumentsSectionState('empty');
      return;
    }

    setDocumentsSectionState('content');
    tableEl.style.display = 'table';
    tbodyEl.innerHTML = '';

    filteredDocs.forEach((doc, idx) => {
      const row = createDocumentTableRow(doc, token, idx);
      tbodyEl.appendChild(row);
    });
  }

  function createDocumentTableRow(doc, token, index) {
    const tr = document.createElement('tr');
    tr.className = 'documents-table-row';
    tr.dataset.docId = String(doc.id);

    const filename = doc.original_filename || 'document.pdf';
    const formattedSize = formatFileSize(doc.file_size_bytes) || '0 B';
    const pageCount = doc.page_count !== undefined && doc.page_count !== null ? doc.page_count : 1;
    const formattedLang = formatTargetLang(doc.target_lang);
    const isEn = isEnLanguage();
    const isOcr = Boolean(doc.is_ocr_used);
    const procStatus = String(doc.processing_status || '').toUpperCase();
    // Cột Phương thức luôn hiển thị đúng phương thức thực tế của tài liệu (PDF Số / Quét OCR),
    // không thay bằng trạng thái Đã hủy (trạng thái hủy chỉ hiển thị ở Lịch sử xử lý là FAILED).
    const ocrText = isOcr ? (isEn ? 'OCR Scan' : 'Quét OCR') : (isEn ? 'Digital PDF' : 'PDF Số');
    const ocrBadgeHtml = isOcr
      ? `<span class="doc-method-badge doc-method-ocr"><span class="doc-method-dot"></span>${ocrText}</span>`
      : `<span class="doc-method-badge doc-method-digital"><span class="doc-method-dot"></span>${ocrText}</span>`;

    const formattedDate = formatDate(doc.created_at) || '--';
    const rowNumber = typeof index === 'number' ? index + 1 : 1;
    const pageUnit = isEn ? (pageCount === 1 ? ' page' : ' pages') : ' trang';
    const detailTitle = isEn ? 'View document details' : 'Xem chi tiết tài liệu';
    const detailLabel = isEn ? `Details of ${escapeHtml(filename)}` : `Chi tiết ${escapeHtml(filename)}`;
    const detailBtnText = isEn ? 'Details' : 'Chi tiết';
    const downloadTitle = isEn ? 'Download PDF' : 'Tải xuống PDF';
    const downloadLabel = isEn ? `Download ${escapeHtml(filename)}` : `Tải xuống ${escapeHtml(filename)}`;
    const downloadBtnText = isEn ? 'Download' : 'Tải xuống';
    const reprocessTitle = isEn ? 'Reprocess this PDF' : 'Xử lý lại tài liệu này';
    const reprocessBtnText = isEn ? 'Reprocess' : 'Xử lý lại';
    const showReprocessBtn = procStatus === 'CANCELLED' || procStatus === 'FAILED';
    const reprocessBtnHtml = showReprocessBtn
      ? `
          <button type="button" class="btn btn-secondary btn-sm doc-action-btn doc-table-reprocess-btn" title="${reprocessTitle}" aria-label="${reprocessTitle}">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="1 4 1 10 7 10"></polyline>
              <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path>
            </svg>
            <span>${reprocessBtnText}</span>
          </button>
        `
      : '';

    tr.innerHTML = `
      <td class="history-cell-stt font-mono text-muted text-center">${rowNumber}</td>
      <td>
        <div class="doc-file-info">
          <span class="user-cell-name doc-cell-filename" title="${escapeHtml(filename)}">${escapeHtml(filename)}</span>
        </div>
      </td>
      <td class="font-mono doc-cell-size">${escapeHtml(formattedSize)}</td>
      <td class="doc-cell-pages"><span class="doc-count-mono">${escapeHtml(String(pageCount))}</span><span class="doc-unit">${pageUnit}</span></td>
      <td class="doc-cell-lang">${escapeHtml(formattedLang)}</td>
      <td class="doc-cell-ocr">${ocrBadgeHtml}</td>
      <td class="date-mono doc-cell-date">${escapeHtml(formattedDate)}</td>
      <td class="text-right">
        <div class="doc-row-actions user-actions-group">
          ${reprocessBtnHtml}
          <button type="button" class="btn btn-secondary btn-sm doc-action-btn doc-table-detail-btn" title="${detailTitle}" aria-label="${detailLabel}">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
              <circle cx="12" cy="12" r="3"></circle>
            </svg>
            <span>${detailBtnText}</span>
          </button>
          <button type="button" class="btn btn-secondary btn-sm doc-action-btn doc-table-download-btn" title="${downloadTitle}" aria-label="${downloadLabel}">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
              <polyline points="7 10 12 15 17 10"></polyline>
              <line x1="12" y1="15" x2="12" y2="3"></line>
            </svg>
            <span>${downloadBtnText}</span>
          </button>
        </div>
      </td>
    `;

    const reprocessBtn = tr.querySelector('.doc-table-reprocess-btn');
    if (reprocessBtn) {
      reprocessBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        reprocessStoredDocument(doc, token, reprocessBtn);
      });
    }

    const detailBtn = tr.querySelector('.doc-table-detail-btn');
    if (detailBtn) {
      detailBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openDocumentDetailModal(doc);
      });
    }

    const downloadBtn = tr.querySelector('.doc-table-download-btn');
    if (downloadBtn) {
      downloadBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        downloadDocumentFile(doc.id, filename, token);
      });
    }

    tr.addEventListener('click', () => {
      openDocumentDetailModal(doc);
    });

    return tr;
  }

  /**
   * Initialize Document Detail Modal events
   */
  function initDocumentDetailModal() {
    const modalEl = document.getElementById('documentDetailModal');
    const btnCloseTop = document.getElementById('btnCloseDocumentDetailModal');
    const btnCloseFooter = document.getElementById('btnCloseDocumentDetailFooter');
    const btnDownload = document.getElementById('btnDocDetailDownload');
    const btnDelete = document.getElementById('btnDocDetailDelete');
    const btnReprocess = document.getElementById('btnDocDetailReprocess');

    if (btnCloseTop) {
      btnCloseTop.addEventListener('click', (e) => {
        e.preventDefault();
        closeDocumentDetailModal();
      });
    }

    if (btnCloseFooter) {
      btnCloseFooter.addEventListener('click', (e) => {
        e.preventDefault();
        closeDocumentDetailModal();
      });
    }

    if (modalEl) {
      modalEl.addEventListener('click', (e) => {
        if (e.target === modalEl) {
          closeDocumentDetailModal();
        }
      });
    }

    if (btnDownload) {
      btnDownload.addEventListener('click', (e) => {
        e.preventDefault();
        handleDocumentDetailDownload();
      });
    }

    if (btnDelete) {
      btnDelete.addEventListener('click', (e) => {
        e.preventDefault();
        handleDocumentDetailDeleteIntent();
      });
    }

    if (btnReprocess) {
      btnReprocess.addEventListener('click', (e) => {
        e.preventDefault();
        if (currentDetailDoc) {
          const docToRun = currentDetailDoc;
          const token = getStoredAuthToken();
          closeDocumentDetailModal();
          reprocessStoredDocument(docToRun, token, null);
        }
      });
    }
  }

  /**
   * Nạp lại tệp PDF đã lưu (tài liệu bị hủy/thất bại) vào vùng chọn tệp để người dùng xử lý lại.
   */
  async function reprocessStoredDocument(doc, token, buttonEl) {
    if (blockIfUploadLocked()) return false;
    if (!doc || !doc.id) return false;
    const authToken = token || getStoredAuthToken();
    if (!authToken) {
      if (typeof showToast === 'function') {
        showToast('Vui lòng đăng nhập để xử lý lại tài liệu.', 'warning');
      }
      return false;
    }
    if (buttonEl) buttonEl.disabled = true;
    try {
      const response = await fetch(`${API_BASE_URL}/api/documents/${encodeURIComponent(doc.id)}/download`, {
        headers: { 'Authorization': `Bearer ${authToken}` },
      });
      if (!response.ok) {
        throw new Error('Không thể tải tệp PDF gốc từ máy chủ để xử lý lại.');
      }
      const blob = await response.blob();
      const filename = doc.original_filename || `document_${doc.id}.pdf`;
      const pdfFile = (typeof File === 'function')
        ? new File([blob], filename, { type: 'application/pdf' })
        : blob;

      // Chuyển về màn hình Dịch PDF (Upload) và chọn sẵn tệp
      const documentsSection = document.getElementById('documentsSection');
      const historySection = document.getElementById('historySection');
      const workspaceSection = document.getElementById('workspaceSection');
      const pricingSection = document.getElementById('pricingSection');
      const adminSection = document.getElementById('adminSection');
      const heroSection = document.getElementById('heroSection');
      if (documentsSection) documentsSection.style.display = 'none';
      if (historySection) historySection.style.display = 'none';
      if (workspaceSection) workspaceSection.style.display = 'none';
      if (pricingSection) pricingSection.style.display = 'none';
      if (adminSection) adminSection.style.display = 'none';
      if (heroSection) heroSection.style.display = 'block';

      const targetLangSelect = document.getElementById('targetLangSelect');
      if (targetLangSelect && doc.target_lang) {
        targetLangSelect.value = doc.target_lang;
      }

      if (window.pdfLinguaUpload && typeof window.pdfLinguaUpload.clearBatchQueue === 'function') {
        window.pdfLinguaUpload.clearBatchQueue();
      }
      if (window.pdfLinguaUpload && typeof window.pdfLinguaUpload.handleFile === 'function') {
        window.pdfLinguaUpload.handleFile(pdfFile);
      } else if (window.pdfLinguaUpload && typeof window.pdfLinguaUpload.setSelectedFile === 'function') {
        window.pdfLinguaUpload.setSelectedFile(pdfFile);
      }

      if (typeof showToast === 'function') {
        showToast(`Đã nạp lại "${filename}". Nhấn "Bắt đầu dịch" để xử lý lại.`, 'info');
      }
      return true;
    } catch (err) {
      if (typeof showToast === 'function') {
        showToast((err && err.message) || 'Không thể xử lý lại tài liệu này.', 'error');
      }
      return false;
    } finally {
      if (buttonEl) buttonEl.disabled = false;
    }
  }

  /**
   * Update loading UI state for #btnDocDetailDownload
   */
  function setDetailDownloadLoadingState(loading) {
    isDetailDownloading = Boolean(loading);
    const btnDownload = document.getElementById('btnDocDetailDownload');
    const spinnerEl = document.getElementById('docDetailDownloadSpinner');
    const iconEl = document.getElementById('docDetailDownloadIcon');
    const textEl = document.getElementById('docDetailDownloadText');

    if (spinnerEl) spinnerEl.style.display = isDetailDownloading ? 'inline-block' : 'none';
    if (iconEl) iconEl.style.display = isDetailDownloading ? 'none' : '';
    const isEn = isEnLanguage();
    if (textEl) textEl.textContent = isDetailDownloading
      ? (isEn ? 'Downloading...' : 'Đang tải xuống...')
      : (isEn ? 'Download PDF' : 'Tải xuống PDF');

    if (btnDownload) {
      if (isDetailDownloading) {
        btnDownload.disabled = true;
      } else {
        const hasValidOpenDoc = Boolean(
          isDocDetailOpen &&
          currentDetailDoc &&
          currentDetailDoc.id !== undefined &&
          currentDetailDoc.id !== null &&
          currentDetailDoc.id !== ''
        );
        btnDownload.disabled = !hasValidOpenDoc;
      }
    }
  }

  /**
   * Handle download action inside Document Detail Modal
   * Guarantees downloading the exact currently open document ID and handles missing auth/ID or errors.
   */
  async function handleDocumentDetailDownload() {
    if (!isDocDetailOpen || isDetailDownloading) {
      return false;
    }

    const activeDoc = currentDetailDoc;
    const docId = activeDoc && activeDoc.id !== undefined && activeDoc.id !== null && activeDoc.id !== ''
      ? activeDoc.id
      : null;

    if (docId === null) {
      const errMsg = t('docs_download_id_error', 'Không xác định được ID tài liệu để tải xuống.');
      setDocumentDetailModalState('error', errMsg);
      if (typeof showToast === 'function') {
        showToast(errMsg, 'error');
      }
      return false;
    }

    const token = getStoredAuthToken();
    if (!token) {
      const alertEl = document.getElementById('documentDetailAlert');
      const authErrMsg = t('docs_download_auth_error', 'Vui lòng đăng nhập để tải xuống tài liệu PDF.');
      if (alertEl) {
        alertEl.style.display = 'flex';
        alertEl.textContent = authErrMsg;
      }
      if (typeof showToast === 'function') {
        showToast(authErrMsg, 'error');
      }
      return false;
    }

    const requestSeqAtStart = detailRequestSequence;
    const filename = activeDoc.original_filename || `document_${docId}.pdf`;

    setDetailDownloadLoadingState(true);

    try {
      const ok = await downloadDocumentFile(docId, filename, token);
      if (requestSeqAtStart === detailRequestSequence && isDocDetailOpen) {
        setDetailDownloadLoadingState(false);
        if (!ok) {
          const alertEl = document.getElementById('documentDetailAlert');
          if (alertEl) {
            alertEl.style.display = 'flex';
            alertEl.textContent = t('docs_download_failed', 'Không thể tải xuống tệp PDF. Vui lòng thử lại sau.');
          }
        }
      }
      return ok;
    } catch (_err) {
      if (requestSeqAtStart === detailRequestSequence && isDocDetailOpen) {
        setDetailDownloadLoadingState(false);
      }
      return false;
    }
  }

  /**
   * Integration hook for #btnDocDetailDelete
   * Dispatches pdfl:document-delete-intent to open the Delete Confirmation Modal.
   */
  function handleDocumentDetailDeleteIntent() {
    if (!isDocDetailOpen || !currentDetailDoc || currentDetailDoc.id === undefined || currentDetailDoc.id === null) {
      return null;
    }

    const targetPayload = {
      id: currentDetailDoc.id,
      original_filename: currentDetailDoc.original_filename || `document_${currentDetailDoc.id}.pdf`,
    };

    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(
        new CustomEvent('pdfl:document-delete-intent', {
          detail: targetPayload,
        })
      );
    } else {
      openDocumentDeleteConfirmModal(targetPayload);
    }

    return targetPayload;
  }

  /**
   * Initialize Document Delete Confirmation Modal events and pdfl:document-delete-intent listener
   */
  function initDocumentDeleteConfirmModal() {
    const confirmModalEl = document.getElementById('documentDeleteConfirmModal');
    const btnCancel = document.getElementById('btnCancelDocDelete');
    const btnConfirm = document.getElementById('btnConfirmDocDelete');

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pdfl:document-delete-intent', (e) => {
        const target = e && e.detail ? e.detail : null;
        if (target && target.id !== undefined && target.id !== null) {
          openDocumentDeleteConfirmModal(target);
        }
      });
    }

    if (btnCancel) {
      btnCancel.addEventListener('click', (e) => {
        e.preventDefault();
        if (!isDocDeleting) {
          closeDocumentDeleteConfirmModal();
        }
      });
    }

    if (btnConfirm) {
      btnConfirm.addEventListener('click', (e) => {
        e.preventDefault();
        confirmDocumentDelete();
      });
    }

    if (confirmModalEl) {
      confirmModalEl.addEventListener('click', (e) => {
        if (e.target === confirmModalEl && !isDocDeleting) {
          closeDocumentDeleteConfirmModal();
        }
      });
    }
  }

  /**
   * Toggle loading state inside #documentDeleteConfirmModal and prevent double-clicks
   */
  function setDocumentDeleteLoadingState(loading) {
    isDocDeleting = Boolean(loading);
    const btnConfirm = document.getElementById('btnConfirmDocDelete');
    const btnCancel = document.getElementById('btnCancelDocDelete');
    const spinnerEl = document.getElementById('docDeleteSpinner');
    const btnTextEl = document.getElementById('docDeleteBtnText');

    if (btnConfirm) btnConfirm.disabled = isDocDeleting;
    if (btnCancel) btnCancel.disabled = isDocDeleting;
    if (spinnerEl) spinnerEl.style.display = isDocDeleting ? 'inline-block' : 'none';
    const isEn = isEnLanguage();
    if (btnTextEl) btnTextEl.textContent = isDocDeleting
      ? (isEn ? 'Deleting...' : 'Đang xóa...')
      : (isEn ? 'Confirm Delete' : 'Xác nhận xóa');
  }

  /**
   * Open Document Delete Confirmation Modal with target document filename and irreversible warning
   */
  function openDocumentDeleteConfirmModal(docTarget) {
    const confirmModalEl = document.getElementById('documentDeleteConfirmModal');
    if (!confirmModalEl || !docTarget || docTarget.id === undefined || docTarget.id === null) {
      return;
    }

    pendingDeleteDoc = {
      id: docTarget.id,
      original_filename: docTarget.original_filename || `document_${docTarget.id}.pdf`,
    };
    isDocDeleteConfirmOpen = true;
    setDocumentDeleteLoadingState(false);

    const filenameEl = document.getElementById('docDeleteConfirmFilename');
    const alertEl = document.getElementById('docDeleteConfirmAlert');

    if (filenameEl) {
      filenameEl.textContent = pendingDeleteDoc.original_filename;
    }
    if (alertEl) {
      alertEl.style.display = 'none';
      alertEl.textContent = '';
    }

    confirmModalEl.removeAttribute('hidden');
    confirmModalEl.style.display = 'flex';
  }

  /**
   * Close Document Delete Confirmation Modal without mutating document data
   */
  function closeDocumentDeleteConfirmModal() {
    const confirmModalEl = document.getElementById('documentDeleteConfirmModal');
    isDocDeleteConfirmOpen = false;
    pendingDeleteDoc = null;
    setDocumentDeleteLoadingState(false);

    const alertEl = document.getElementById('docDeleteConfirmAlert');
    if (alertEl) {
      alertEl.style.display = 'none';
      alertEl.textContent = '';
    }

    if (confirmModalEl) {
      confirmModalEl.setAttribute('hidden', '');
      confirmModalEl.style.display = 'none';
    }
  }

  /**
   * Sync Sidebar recent list and #documentsSection table after removing a document locally
   */
  function removeDocumentFromLocalLists(deletedDocId) {
    cachedDocuments = cachedDocuments.filter((d) => String(d.id) !== String(deletedDocId));
    const token = getStoredAuthToken() || cachedToken;

    const emptyStateEl = document.getElementById('sidebarEmptyDocsState');
    let docListEl = document.getElementById('sidebarDocList');
    const container = document.getElementById('sidebarRecentDocs');

    if (container && !docListEl) {
      docListEl = document.createElement('ul');
      docListEl.className = 'sidebar-doc-list';
      docListEl.id = 'sidebarDocList';
      container.appendChild(docListEl);
    }

    if (cachedDocuments.length === 0) {
      if (emptyStateEl) {
        emptyStateEl.style.display = 'block';
        updateSidebarEmptyDocsContent(true);
      }
      if (docListEl) {
        docListEl.style.display = 'none';
        docListEl.innerHTML = '';
      }
    } else {
      if (emptyStateEl) emptyStateEl.style.display = 'none';
      if (docListEl) {
        docListEl.style.display = 'flex';
        docListEl.innerHTML = '';
        const recentDocs = cachedDocuments.slice(0, 8);
        recentDocs.forEach((doc) => {
          const item = createDocumentItem(doc, token);
          docListEl.appendChild(item);
        });
      }
    }

    renderDocumentsPageList(cachedDocuments, token);
  }

  /**
   * Execute DELETE /api/documents/{document_id} on user confirmation
   */
  async function confirmDocumentDelete() {
    if (!isDocDeleteConfirmOpen || isDocDeleting || !pendingDeleteDoc || pendingDeleteDoc.id === undefined || pendingDeleteDoc.id === null) {
      return false;
    }

    const targetId = pendingDeleteDoc.id;
    const targetFilename = pendingDeleteDoc.original_filename || `document_${targetId}.pdf`;
    const alertEl = document.getElementById('docDeleteConfirmAlert');

    const token = getStoredAuthToken();
    if (!token) {
      const msg = 'Phiên đăng nhập đã hết hạn hoặc bạn chưa đăng nhập (401). Vui lòng đăng nhập lại.';
      if (alertEl) {
        alertEl.style.display = 'flex';
        alertEl.textContent = msg;
      }
      if (typeof showToast === 'function') {
        showToast(msg, 'error');
      }
      return false;
    }

    setDocumentDeleteLoadingState(true);
    if (alertEl) {
      alertEl.style.display = 'none';
      alertEl.textContent = '';
    }

    // Persist active Documents view before DELETE request so any Live Server file-watcher reload stays on Documents page
    try {
      sessionStorage.setItem(ACTIVE_VIEW_KEY, 'documents');
      sessionStorage.setItem(
        PENDING_TOAST_KEY,
        JSON.stringify({
          msg: t('docs_delete_success', `Đã xóa tài liệu "${targetFilename}" thành công.`, { name: targetFilename }),
          type: 'success',
          ts: Date.now()
        })
      );
    } catch (_err) { }

    try {
      const response = await fetch(`${API_BASE_URL}/api/documents/${encodeURIComponent(targetId)}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (response.status === 401) {
        try { sessionStorage.removeItem(PENDING_TOAST_KEY); } catch (_e) { }
        const msg = 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn (401). Vui lòng đăng nhập lại.';
        setDocumentDeleteLoadingState(false);
        if (alertEl) {
          alertEl.style.display = 'flex';
          alertEl.textContent = msg;
        }
        if (typeof showToast === 'function') {
          showToast(msg, 'error');
        }
        return false;
      }

      if (response.status === 404) {
        try { sessionStorage.removeItem(PENDING_TOAST_KEY); } catch (_e) { }
        let msg = 'Tài liệu không tồn tại hoặc bạn không có quyền xóa (404).';
        try {
          const errData = await response.json();
          if (errData && (errData.detail || errData.message)) {
            msg = errData.detail || errData.message;
          }
        } catch (_e) { }
        setDocumentDeleteLoadingState(false);
        if (alertEl) {
          alertEl.style.display = 'flex';
          alertEl.textContent = msg;
        }
        if (typeof showToast === 'function') {
          showToast(msg, 'error');
        }
        return false;
      }

      if (!response.ok) {
        try { sessionStorage.removeItem(PENDING_TOAST_KEY); } catch (_e) { }
        let msg = 'Lỗi máy chủ khi xóa tài liệu. Vui lòng thử lại.';
        try {
          const errData = await response.json();
          if (errData && (errData.detail || errData.message)) {
            msg = errData.detail || errData.message;
          }
        } catch (_e) { }
        setDocumentDeleteLoadingState(false);
        if (alertEl) {
          alertEl.style.display = 'flex';
          alertEl.textContent = msg;
        }
        if (typeof showToast === 'function') {
          showToast(msg, 'error');
        }
        return false;
      }

      let successMessage = `Đã xóa tài liệu "${targetFilename}" thành công.`;
      try {
        const result = await response.json();
        if (result && result.message) {
          successMessage = result.message;
        }
      } catch (_e) { }

      // Only on successful DELETE:
      // 1. Close Delete Confirmation Modal and Detail Modal
      closeDocumentDeleteConfirmModal();
      closeDocumentDetailModal();

      // 2. Remove deleted document from current list & update count badge
      removeDocumentFromLocalLists(targetId);

      // 3. Keep user on the Documents page (#documentsSection) after deletion (not Translate or Home)
      try {
        sessionStorage.setItem(ACTIVE_VIEW_KEY, 'documents');
      } catch (_err) { }
      const sideNavDocuments = document.getElementById('sideNavDocuments');
      const heroSection = document.getElementById('heroSection');
      const workspaceSection = document.getElementById('workspaceSection');
      const adminSection = document.getElementById('adminSection');
      const documentsSection = document.getElementById('documentsSection');
      if (sideNavDocuments) setActiveNavItem(sideNavDocuments);
      if (heroSection) heroSection.style.display = 'none';
      if (workspaceSection) workspaceSection.style.display = 'none';
      const copilotDrawer = document.getElementById('aiCopilotDrawer');
    if (copilotDrawer) {
      copilotDrawer.style.display = 'none';
      copilotDrawer.classList.remove('open');
    }
    if (adminSection) adminSection.style.display = 'none';
      if (documentsSection) documentsSection.style.display = 'block';

      // 4. Display success toast notification
      if (typeof showToast === 'function') {
        showToast(successMessage, 'success');
      }

      return true;
    } catch (err) {
      try { sessionStorage.removeItem(PENDING_TOAST_KEY); } catch (_e) { }
      setDocumentDeleteLoadingState(false);
      const msg = (err && err.message && err.message !== 'Failed to fetch')
        ? err.message
        : 'Không thể kết nối tới máy chủ để xóa tài liệu. Vui lòng kiểm tra mạng và thử lại.';
      if (alertEl) {
        alertEl.style.display = 'flex';
        alertEl.textContent = msg;
      }
      if (typeof showToast === 'function') {
        showToast(msg, 'error');
      }
      return false;
    }
  }

  /**
   * Reset all 7 metadata display fields in #documentDetailModal to prevent stale data
   */
  function resetDocumentDetailMetadata() {
    const heroFilenameEl = document.getElementById('docDetailHeroFilename');
    const heroSubEl = document.getElementById('docDetailHeroSub');
    const filenameEl = document.getElementById('docDetailFilename');
    const idEl = document.getElementById('docDetailId');
    const sizeEl = document.getElementById('docDetailSize');
    const pageCountEl = document.getElementById('docDetailPageCount');
    const targetLangEl = document.getElementById('docDetailTargetLang');
    const ocrStatusEl = document.getElementById('docDetailOcrStatus');
    const createdAtEl = document.getElementById('docDetailCreatedAt');
    const btnDownload = document.getElementById('btnDocDetailDownload');
    const btnDelete = document.getElementById('btnDocDetailDelete');
    const btnReprocess = document.getElementById('btnDocDetailReprocess');

    if (heroFilenameEl) heroFilenameEl.textContent = '---';
    if (heroSubEl) heroSubEl.textContent = 'Mã tài liệu: #---';
    if (filenameEl) filenameEl.textContent = '---';
    if (idEl) idEl.textContent = '---';
    if (sizeEl) sizeEl.textContent = '---';
    if (pageCountEl) pageCountEl.textContent = '---';
    if (targetLangEl) targetLangEl.textContent = '---';
    if (ocrStatusEl) ocrStatusEl.innerHTML = '---';
    if (createdAtEl) createdAtEl.textContent = '---';
    if (btnDownload && btnDownload.dataset) delete btnDownload.dataset.docId;
    if (btnDelete && btnDelete.dataset) delete btnDelete.dataset.docId;
    if (btnReprocess) btnReprocess.style.display = 'none';
  }

  /**
   * Render document metadata into #documentDetailModal
   */
  function populateDocumentDetailMetadata(targetDoc) {
    const docData = targetDoc || {};
    const filename = docData.original_filename || 'document.pdf';
    const docIdText = docData.id !== undefined && docData.id !== null ? `#${docData.id}` : '---';
    const formattedSize = formatFileSize(docData.file_size_bytes) || '0 B';
    const pageCountVal = docData.page_count !== undefined && docData.page_count !== null
      ? `${docData.page_count} trang`
      : '1 trang';
    const formattedLang = formatTargetLang(docData.target_lang);
    const isOcr = Boolean(docData.is_ocr_used);
    const procStatus = String(docData.processing_status || '').toUpperCase();
    const formattedDate = formatDate(docData.created_at) || '---';

    const heroFilenameEl = document.getElementById('docDetailHeroFilename');
    const heroSubEl = document.getElementById('docDetailHeroSub');
    const filenameEl = document.getElementById('docDetailFilename');
    const idEl = document.getElementById('docDetailId');
    const sizeEl = document.getElementById('docDetailSize');
    const pageCountEl = document.getElementById('docDetailPageCount');
    const targetLangEl = document.getElementById('docDetailTargetLang');
    const ocrStatusEl = document.getElementById('docDetailOcrStatus');
    const createdAtEl = document.getElementById('docDetailCreatedAt');
    const btnDownload = document.getElementById('btnDocDetailDownload');
    const btnDelete = document.getElementById('btnDocDetailDelete');
    const btnReprocess = document.getElementById('btnDocDetailReprocess');

    if (heroFilenameEl) heroFilenameEl.textContent = filename;
    if (heroSubEl) heroSubEl.textContent = `Mã tài liệu: ${docIdText}`;
    if (filenameEl) filenameEl.textContent = filename;
    if (idEl) idEl.textContent = docIdText;
    if (sizeEl) sizeEl.textContent = formattedSize;
    if (pageCountEl) pageCountEl.textContent = pageCountVal;
    if (targetLangEl) targetLangEl.textContent = formattedLang;
    if (ocrStatusEl) {
      ocrStatusEl.innerHTML = isOcr
        ? '<span class="meta-pill ocr">Quét OCR</span>'
        : '<span class="meta-pill digital">PDF Số</span>';
    }
    if (btnReprocess) {
      btnReprocess.style.display = (procStatus === 'CANCELLED' || procStatus === 'FAILED') ? 'inline-flex' : 'none';
    }
    if (createdAtEl) createdAtEl.textContent = formattedDate;

    if (btnDownload && docData.id !== undefined && docData.id !== null) {
      btnDownload.dataset.docId = String(docData.id);
    }
    if (btnDelete && docData.id !== undefined && docData.id !== null) {
      btnDelete.dataset.docId = String(docData.id);
    }
  }

  /**
   * Toggle UI states inside #documentDetailModal: 'loading' | 'content' | 'error'
   */
  function setDocumentDetailModalState(state, errorMessage) {
    const loadingEl = document.getElementById('documentDetailLoading');
    const alertEl = document.getElementById('documentDetailAlert');
    const contentEl = document.getElementById('documentDetailContent');
    const btnDownload = document.getElementById('btnDocDetailDownload');
    const btnDelete = document.getElementById('btnDocDetailDelete');
    const btnReprocess = document.getElementById('btnDocDetailReprocess');

    if (loadingEl) loadingEl.style.display = state === 'loading' ? 'flex' : 'none';
    if (contentEl) contentEl.style.display = state === 'content' ? 'block' : 'none';

    if (alertEl) {
      if (state === 'error') {
        alertEl.style.display = 'flex';
        alertEl.textContent = errorMessage || 'Không thể tải thông tin chi tiết tài liệu.';
      } else {
        alertEl.style.display = 'none';
        alertEl.textContent = '';
      }
    }

    const disableActions = state !== 'content';
    if (btnDownload) btnDownload.disabled = disableActions;
    if (btnDelete) btnDelete.disabled = disableActions;
  }

  /**
   * Open Document Detail Modal and fetch latest detail from GET /api/documents/{document_id}
   * Prevents stale metadata display and out-of-order response overwriting
   */
  async function openDocumentDetailModal(docOrId) {
    if (blockIfUploadLocked()) return null;
    const modalEl = document.getElementById('documentDetailModal');
    if (!modalEl) return null;

    const isObj = docOrId && typeof docOrId === 'object';
    const docId = isObj ? docOrId.id : docOrId;

    detailRequestSequence += 1;
    const requestSeq = detailRequestSequence;

    isDocDetailOpen = true;
    currentDetailDoc = null;
    setDetailDownloadLoadingState(false);

    // Clear previous document metadata immediately so old data is never shown
    resetDocumentDetailMetadata();

    modalEl.removeAttribute('hidden');
    modalEl.style.display = 'flex';

    const token = getStoredAuthToken() || cachedToken;

    // Fallback when invoked without a valid token and with a static object (offline/UI-only preview)
    if (!token) {
      if (isObj && docOrId.original_filename && !cachedToken) {
        currentDetailDoc = docOrId;
        populateDocumentDetailMetadata(docOrId);
        setDocumentDetailModalState('content');
        return docOrId;
      }
      setDocumentDetailModalState('error', 'Phiên đăng nhập đã hết hạn hoặc bạn chưa đăng nhập. Vui lòng đăng nhập lại.');
      return null;
    }

    if (docId === undefined || docId === null || docId === '') {
      setDocumentDetailModalState('error', 'Không xác định được ID tài liệu.');
      return null;
    }

    setDocumentDetailModalState('loading');

    try {
      const response = await fetch(`${API_BASE_URL}/api/documents/${encodeURIComponent(docId)}`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      // Discard out-of-order response or if modal was closed
      if (requestSeq !== detailRequestSequence || !isDocDetailOpen) {
        return null;
      }

      if (response.status === 401) {
        resetDocumentDetailMetadata();
        setDocumentDetailModalState('error', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn (401). Vui lòng đăng nhập lại.');
        return null;
      }

      if (response.status === 404) {
        resetDocumentDetailMetadata();
        setDocumentDetailModalState('error', 'Tài liệu không tồn tại hoặc bạn không có quyền truy cập (404).');
        return null;
      }

      if (!response.ok) {
        let errMsg = 'Lỗi máy chủ khi tải thông tin chi tiết tài liệu.';
        try {
          const errData = await response.json();
          if (errData && errData.detail) errMsg = errData.detail;
        } catch (_e) { }
        resetDocumentDetailMetadata();
        setDocumentDetailModalState('error', errMsg);
        return null;
      }

      const result = await response.json();

      // Re-check sequence after awaiting JSON parsing
      if (requestSeq !== detailRequestSequence || !isDocDetailOpen) {
        return null;
      }

      const detailData = result && result.data ? result.data : (isObj ? docOrId : null);
      if (!detailData || typeof detailData !== 'object') {
        resetDocumentDetailMetadata();
        setDocumentDetailModalState('error', 'Dữ liệu tài liệu trả về không hợp lệ.');
        return null;
      }

      currentDetailDoc = detailData;
      populateDocumentDetailMetadata(detailData);
      setDocumentDetailModalState('content');
      return detailData;
    } catch (err) {
      if (requestSeq !== detailRequestSequence || !isDocDetailOpen) {
        return null;
      }
      resetDocumentDetailMetadata();
      const errMsg = err && err.message
        ? err.message
        : 'Không thể kết nối tới máy chủ để lấy chi tiết tài liệu.';
      setDocumentDetailModalState('error', errMsg);
      return null;
    }
  }

  /**
   * Close Document Detail Modal
   */
  function closeDocumentDetailModal() {
    const modalEl = document.getElementById('documentDetailModal');
    detailRequestSequence += 1;
    isDocDetailOpen = false;
    currentDetailDoc = null;
    setDetailDownloadLoadingState(false);
    resetDocumentDetailMetadata();

    if (modalEl) {
      modalEl.setAttribute('hidden', '');
      modalEl.style.display = 'none';
    }
  }

  function formatTargetLang(code) {
    if (!code) code = 'vi';
    const isEn = typeof window !== 'undefined' && window.i18n && typeof window.i18n.getLanguage === 'function' && window.i18n.getLanguage() === 'en';
    const namesVi = {
      vi: 'Tiếng Việt',
      en: 'Tiếng Anh',
      fr: 'Tiếng Pháp',
      zh: 'Tiếng Trung',
      'zh-CN': 'Tiếng Trung',
      ja: 'Tiếng Nhật',
      ko: 'Tiếng Hàn',
      de: 'Tiếng Đức',
      es: 'Tiếng Tây Ban Nha',
      ru: 'Tiếng Nga',
    };
    const namesEn = {
      vi: 'Vietnamese',
      en: 'English',
      fr: 'French',
      zh: 'Chinese',
      'zh-CN': 'Chinese',
      ja: 'Japanese',
      ko: 'Korean',
      de: 'German',
      es: 'Spanish',
      ru: 'Russian',
    };
    const names = isEn ? namesEn : namesVi;
    const label = names[code];
    return label ? `${label} (${code})` : String(code);
  }

  function createDocumentItem(doc, token) {
    const li = document.createElement('li');
    li.className = 'sidebar-doc-item';
    li.dataset.docId = String(doc.id);
    li.setAttribute('data-tooltip', doc.original_filename || 'Tài liệu PDF');

    const formattedDate = formatDate(doc.created_at);
    const formattedSize = formatFileSize(doc.file_size_bytes);
    const metaText = formattedDate && formattedSize ? `${formattedDate} • ${formattedSize}` : (formattedDate || formattedSize);

    li.innerHTML = `
      <span class="sidebar-doc-icon">PDF</span>
      <div class="sidebar-doc-info">
        <span class="sidebar-doc-name" title="${escapeHtml(doc.original_filename)}">${escapeHtml(doc.original_filename)}</span>
        <span class="sidebar-doc-meta">${escapeHtml(metaText)}</span>
      </div>
      <button type="button" class="sidebar-doc-download-btn" title="Tải xuống PDF" aria-label="Tải xuống ${escapeHtml(doc.original_filename)}">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
          <polyline points="7 10 12 15 17 10"></polyline>
          <line x1="12" y1="15" x2="12" y2="3"></line>
        </svg>
      </button>
    `;

    const downloadBtn = li.querySelector('.sidebar-doc-download-btn');
    if (downloadBtn) {
      downloadBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (blockIfUploadLocked()) return;
        downloadDocumentFile(doc.id, doc.original_filename, token);
      });
    }

    li.addEventListener('click', () => {
      if (blockIfUploadLocked()) return;
      downloadDocumentFile(doc.id, doc.original_filename, token);
    });

    return li;
  }

  async function downloadDocumentFile(docId, filename, token) {
    if (docId === undefined || docId === null || docId === '') {
      if (typeof showToast === 'function') {
        showToast('Không xác định được ID tài liệu để tải xuống!', 'error');
      }
      return false;
    }

    try {
      if (typeof showToast === 'function') {
        showToast(`Đang tải xuống tài liệu ${filename}...`, 'info');
      }

      const response = await fetch(`${API_BASE_URL}/api/documents/${encodeURIComponent(docId)}/download`, {
        headers: token ? { 'Authorization': `Bearer ${token}` } : {}
      });

      if (!response.ok) {
        throw new Error('Tải xuống thất bại');
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || `document_${docId}.pdf`;
      document.body.appendChild(a);
      a.click();
      if (typeof a.remove === 'function') {
        a.remove();
      }
      window.URL.revokeObjectURL(url);
      return true;
    } catch (_err) {
      if (typeof showToast === 'function') {
        showToast('Có lỗi xảy ra khi tải xuống tệp PDF!', 'error');
      }
      return false;
    }
  }

  function formatFileSize(bytes) {
    if (!bytes || isNaN(bytes)) return '';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }

  function formatDate(dateStr) {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return '';
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      return `${day}/${month}/${year}`;
    } catch (_e) {
      return '';
    }
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // ── Processing History Controller ──────────────────────────
  let cachedHistories = [];
  let cachedHistoryToken = null;
  let historyCurrentPage = 1;
  const HISTORY_PAGE_SIZE = 10;
  let hasNextHistoryPage = false;
  let historyRequestSequence = 0;
  let isHistoryListenersInitialized = false;

  /**
   * Helper to switch UI states in #historySection
   * Supported states: 'loading' | 'empty' | 'error' | 'unauthenticated' | 'content'
   */
  function setHistorySectionState(state, errorMessage) {
    const tableEl = document.getElementById('historyTable');
    const loadingStateEl = document.getElementById('historyLoadingState');
    const emptyStateEl = document.getElementById('historyEmptyState');
    const errorStateEl = document.getElementById('historyErrorState');
    const errorTextEl = document.getElementById('historyErrorText');
    const unauthStateEl = document.getElementById('historyUnauthState');
    const paginationFooterEl = document.getElementById('historyPaginationFooter');
    const metricTotalEl = document.getElementById('historyMetricTotal');
    const metricSuccessEl = document.getElementById('historyMetricSuccessRate');

    if (loadingStateEl) loadingStateEl.style.display = state === 'loading' ? 'block' : 'none';
    if (emptyStateEl) emptyStateEl.style.display = state === 'empty' ? 'block' : 'none';
    if (errorStateEl) errorStateEl.style.display = state === 'error' ? 'block' : 'none';
    if (unauthStateEl) unauthStateEl.style.display = state === 'unauthenticated' ? 'block' : 'none';

    if (state === 'error' && errorTextEl && errorMessage) {
      errorTextEl.textContent = errorMessage;
    }

    if (state === 'unauthenticated' || state === 'error') {
      if (metricTotalEl) metricTotalEl.textContent = '0';
      if (metricSuccessEl) metricSuccessEl.textContent = '0%';
    } else if (state === 'empty') {
      if (metricTotalEl) metricTotalEl.textContent = '0';
      if (metricSuccessEl) metricSuccessEl.textContent = '100%';
    }

    if (state !== 'content') {
      if (tableEl) tableEl.style.display = 'none';
      if (paginationFooterEl) paginationFooterEl.style.display = 'none';
    }
  }

  function formatDateTime(dateStr) {
    if (!dateStr) return '-';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return '-';
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      const hours = String(d.getHours()).padStart(2, '0');
      const minutes = String(d.getMinutes()).padStart(2, '0');
      return `${hours}:${minutes} - ${day}/${month}/${year}`;
    } catch (_e) {
      return '-';
    }
  }

  function formatExecutionTime(ms, record) {
    if (ms !== null && ms !== undefined && !isNaN(ms) && String(ms).trim() !== '') {
      const num = Number(ms);
      if (num >= 0) {
        if (num >= 1000) {
          return (num / 1000).toFixed(2) + 's';
        }
        return num + ' ms';
      }
    }
    // Fallback if record has timestamps and status SUCCESS
    if (record && record.created_at && record.updated_at && record.status === 'SUCCESS') {
      try {
        const start = new Date(record.created_at).getTime();
        const end = new Date(record.updated_at).getTime();
        const diff = end - start;
        if (diff > 0) {
          if (diff >= 1000) {
            return (diff / 1000).toFixed(2) + 's';
          }
          return diff + ' ms';
        }
      } catch (_e) { }
    }
    return '-';
  }

      /**
       * Fetch paginated processing histories from GET /api/history
       */
      async function fetchProcessingHistories() {
        const token = getStoredAuthToken();
        const countBadge = document.getElementById('historyCountBadge');
        const btnRefresh = document.getElementById('btnHistoryRefresh');
        const actionFilterEl = document.getElementById('historyActionFilter');
        const statusFilterEl = document.getElementById('historyStatusFilter');

        if (!token) {
          cachedHistories = [];
          cachedHistoryToken = null;
          if (countBadge) countBadge.textContent = '0 bản ghi';
          setHistorySectionState('unauthenticated');
          return Promise.resolve([]);
        }

        const actionType = actionFilterEl && actionFilterEl.value !== 'all' ? actionFilterEl.value : null;
        const rawStatusFilter = statusFilterEl ? String(statusFilterEl.value || 'all').toUpperCase() : 'ALL';
        const status = (rawStatusFilter === 'SUCCESS' || rawStatusFilter === 'FAILED') ? rawStatusFilter : null;

        const skip = (historyCurrentPage - 1) * HISTORY_PAGE_SIZE;
        const fetchLimit = HISTORY_PAGE_SIZE + 1; // Fetch 1 extra to detect next page

        let queryParts = [
          `skip=${encodeURIComponent(skip)}`,
          `limit=${encodeURIComponent(fetchLimit)}`,
        ];
        if (actionType) queryParts.push(`action_type=${encodeURIComponent(actionType)}`);
        if (status) queryParts.push(`status=${encodeURIComponent(status)}`);
        const queryString = queryParts.join('&');

        const requestSeq = ++historyRequestSequence;
        setHistorySectionState('loading');
        if (btnRefresh && btnRefresh.classList) btnRefresh.classList.add('loading');

        try {
          const response = await fetch(`${API_BASE_URL}/api/history?${queryString}`, {
            headers: {
              'Authorization': `Bearer ${token}`,
            },
          });

          if (requestSeq !== historyRequestSequence) {
            return []; // Ignore out-of-order response
          }

          if (response.status === 401) {
            cachedHistories = [];
            cachedHistoryToken = null;
            if (countBadge) countBadge.textContent = '0 bản ghi';
            setHistorySectionState('unauthenticated');
            return [];
          }

          if (!response.ok) {
            let errMsg = 'Không thể tải lịch sử xử lý từ máy chủ.';
            try {
              const errData = await response.json();
              if (errData && (errData.detail || errData.message)) {
                errMsg = errData.detail || errData.message;
              }
            } catch (_e) { }
            throw new Error(errMsg);
          }

          const result = await response.json();
          const rawList = result && Array.isArray(result.data) ? result.data : [];

          hasNextHistoryPage = rawList.length > HISTORY_PAGE_SIZE;
          const pageRecords = hasNextHistoryPage ? rawList.slice(0, HISTORY_PAGE_SIZE) : rawList;

          cachedHistories = pageRecords;
          cachedHistoryToken = token;

          renderHistoryPageList(cachedHistories, token);
          return cachedHistories;
        } catch (err) {
          if (requestSeq !== historyRequestSequence) {
            return [];
          }
          cachedHistories = [];
          cachedHistoryToken = null;
          if (countBadge) countBadge.textContent = '0 bản ghi';
          const errorMsg = (err && err.message && err.message !== 'Failed to fetch')
            ? err.message
            : 'Đã xảy ra lỗi kết nối khi tải dữ liệu từ máy chủ. Vui lòng thử lại.';
          setHistorySectionState('error', errorMsg);
          return [];
        } finally {
          if (btnRefresh && btnRefresh.classList) btnRefresh.classList.remove('loading');
        }
      }

      /**
       * Render history list into #historyTable (#historyTableBody & #historyCountBadge)
       */
      function renderHistoryPageList(records, token) {
        const tableEl = document.getElementById('historyTable');
        const tbodyEl = document.getElementById('historyTableBody');
        const countBadge = document.getElementById('historyCountBadge');
        const searchInput = document.getElementById('historySearchInput');
        const emptyTitleEl = document.getElementById('historyEmptyTitle');
        const emptyTextEl = document.getElementById('historyEmptyText');
        const paginationFooterEl = document.getElementById('historyPaginationFooter');
        const paginationInfoEl = document.getElementById('historyPaginationInfo');
        const currentPageBadge = document.getElementById('historyCurrentPageBadge');
        const btnPrevPage = document.getElementById('btnHistoryPrevPage');
        const btnNextPage = document.getElementById('btnHistoryNextPage');

        const rawList = (Array.isArray(records) ? records : []).filter((item) => {
          const st = String((item && item.status) || '').toUpperCase();
          return st === 'SUCCESS' || st === 'FAILED';
        });
        const query = searchInput && typeof searchInput.value === 'string'
          ? searchInput.value.trim().toLowerCase()
          : '';

        // Client-side search filtering by filename
        const filtered = query
          ? rawList.filter((item) => String(item.document_filename || '').toLowerCase().includes(query))
          : rawList;

        if (countBadge) {
          countBadge.textContent = `${filtered.length} bản ghi`;
        }

        if (filtered.length === 0) {
          if (emptyTitleEl && emptyTextEl) {
            if (query) {
              emptyTitleEl.textContent = 'Không tìm thấy bản ghi';
              emptyTextEl.textContent = `Không có bản ghi lịch sử nào khớp với từ khóa "${query}".`;
            } else {
              emptyTitleEl.textContent = 'Bạn chưa có lịch sử xử lý nào';
              emptyTextEl.textContent = 'Các thao tác trích xuất và dịch tài liệu PDF của bạn sẽ được tự động ghi nhận tại đây.';
            }
          }
          setHistorySectionState('empty');
          return;
        }

        setHistorySectionState('content');
        if (tableEl) tableEl.style.display = 'table';
        if (tbodyEl) tbodyEl.innerHTML = '';

        filtered.forEach((rec, idx) => {
          const row = createHistoryTableRow(rec, token, idx);
          if (tbodyEl) tbodyEl.appendChild(row);
        });

        // Update pagination controls
        if (paginationFooterEl) paginationFooterEl.style.display = 'flex';
        if (currentPageBadge) currentPageBadge.textContent = String(historyCurrentPage);
        if (btnPrevPage) btnPrevPage.disabled = historyCurrentPage <= 1;
        if (btnNextPage) btnNextPage.disabled = !hasNextHistoryPage;

        if (paginationInfoEl) {
          const startItem = (historyCurrentPage - 1) * HISTORY_PAGE_SIZE + 1;
          const endItem = (historyCurrentPage - 1) * HISTORY_PAGE_SIZE + filtered.length;
          paginationInfoEl.textContent = `Hiển thị ${startItem} - ${endItem} bản ghi (Trang ${historyCurrentPage})`;
        }
      }

      function createHistoryTableRow(record, token, index) {
        const tr = document.createElement('tr');
        tr.className = 'history-table-row';
        tr.dataset.historyId = String(record.id);

        const filename = record.document_filename || ('Tài liệu #' + record.document_id);
        const actionType = String(record.action_type || 'EXTRACT').toUpperCase();
        const status = String(record.status || 'FAILED').toUpperCase();
        const executionTime = formatExecutionTime(record.execution_time_ms, record);
        const formattedDate = formatDateTime(record.created_at);
        const rowNumber = typeof index === 'number' ? (historyCurrentPage - 1) * HISTORY_PAGE_SIZE + index + 1 : 1;

        // Action text (clean typography, no box)
        let actionText = 'Trích xuất';
        let actionClass = 'history-action-extract';
        if (actionType === 'TRANSLATE') {
          actionText = 'Dịch thuật';
          actionClass = 'history-action-translate';
        } else if (actionType === 'SUMMARIZE') {
          actionText = 'Tóm tắt';
          actionClass = 'history-action-summarize';
        }
        const actionBadgeHtml = `<span class="history-action-text ${actionClass}">${actionText}</span>`;

        // Status Badge & Action Buttons (chỉ hỗ trợ 2 trạng thái cuối: SUCCESS và FAILED)
        let statusBadgeHtml = '';
        let actionBtnHtml = '';

        if (status === 'SUCCESS') {
          statusBadgeHtml = '<span class="status-pill active history-status-pill-success" title="Thao tác hoàn tất thành công"><span class="status-dot"></span>Thành công</span>';
          actionBtnHtml = `
        <button type="button" class="doc-action-btn history-btn-reopen" data-history-id="${record.id}" data-doc-id="${record.document_id}" title="Xem chi tiết kết quả" aria-label="Chi tiết">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
            <circle cx="12" cy="12" r="3"></circle>
          </svg>
          <span>Chi tiết</span>
        </button>
      `;
        } else {
          const failedTitle = record.error_message
            ? escapeHtml(record.error_message)
            : 'Nhấn để xem chi tiết lỗi';
          statusBadgeHtml = `
        <span class="status-pill locked history-status-pill-failed" data-history-id="${record.id}" title="${failedTitle}">
          <svg class="status-lock-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
          Thất bại
        </span>
      `;
          actionBtnHtml = `
        <button type="button" class="doc-action-btn history-btn-error" data-history-id="${record.id}" title="Xem chi tiết sự cố">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
          <span>Chi tiết lỗi</span>
        </button>
      `;
        }

        // Delete Button
        const deleteBtnHtml = `
        <button type="button" class="doc-action-btn history-btn-delete" data-history-id="${record.id}" title="Xóa bản ghi lịch sử" aria-label="Xóa">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6"></polyline>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
          </svg>
          <span>Xóa</span>
        </button>
      `;

        tr.innerHTML = `
      <td class="history-cell-stt font-mono text-muted text-center">${rowNumber}</td>
      <td>
        <div class="doc-file-info">
          <span class="user-cell-name doc-cell-filename history-doc-filename" title="${escapeHtml(filename)}">${escapeHtml(filename)}</span>
        </div>
      </td>
      <td class="history-cell-action">${actionBadgeHtml}</td>
      <td class="history-cell-status">${statusBadgeHtml}</td>
      <td class="font-mono text-muted history-cell-duration">${escapeHtml(executionTime)}</td>
      <td class="date-mono font-mono history-cell-date">${escapeHtml(formattedDate)}</td>
      <td class="text-right">
        <div class="doc-row-actions history-actions-group">
          ${actionBtnHtml}
          ${deleteBtnHtml}
        </div>
      </td>
    `;

        // Click handler for opening Error Modal
        const btnError = tr.querySelector('.history-btn-error');
        if (btnError) {
          btnError.addEventListener('click', (e) => {
            e.stopPropagation();
            openHistoryErrorModal(record.id);
          });
        }

        const pillError = tr.querySelector('.history-status-pill-failed');
        if (pillError) {
          pillError.addEventListener('click', (e) => {
            e.stopPropagation();
            openHistoryErrorModal(record.id);
          });
        }

        // Click handler for Reopening Result
        const btnReopen = tr.querySelector('.history-btn-reopen');
        if (btnReopen) {
          btnReopen.addEventListener('click', (e) => {
            e.stopPropagation();
            reopenHistoryResult(record.id, btnReopen);
          });
        }

        // Click handler for Deleting History
        const btnDelete = tr.querySelector('.history-btn-delete');
        if (btnDelete) {
          btnDelete.addEventListener('click', (e) => {
            e.stopPropagation();
            openHistoryDeleteConfirmModal({
              type: 'single',
              id: record.id,
              document_filename: filename,
            });
          });
        }

        return tr;
      }

      /**
       * Open #historyErrorModal to display diagnostics for a failed processing history
       */
      async function openHistoryErrorModal(historyId) {
        const historyErrorModal = document.getElementById('historyErrorModal');
        const modalSub = document.getElementById('historyErrorModalSub');
        const docNameEl = document.getElementById('historyErrorDocName');
        const actionTypeEl = document.getElementById('historyErrorActionType');
        const timestampEl = document.getElementById('historyErrorTimestamp');
        const errorMsgEl = document.getElementById('historyErrorMessage');

        if (!historyErrorModal) return;

        const record = cachedHistories.find((h) => Number(h.id) === Number(historyId));

        if (modalSub) modalSub.textContent = `Mã bản ghi lịch sử: #${historyId}`;
        if (docNameEl) docNameEl.textContent = record ? (record.document_filename || `Tài liệu #${record.document_id}`) : `Bản ghi #${historyId}`;
        if (actionTypeEl) actionTypeEl.textContent = record ? record.action_type : '---';
        if (timestampEl) timestampEl.textContent = record ? formatDateTime(record.created_at) : '---';
        if (errorMsgEl) errorMsgEl.textContent = (record && record.error_message) ? record.error_message : 'Đang tải thông tin lỗi chi tiết...';

        historyErrorModal.style.display = 'flex';
        historyErrorModal.removeAttribute('hidden');

        // Optionally query detail endpoint for fresh or full error message
        const token = getStoredAuthToken();
        if (token) {
          try {
            const response = await fetch(`${API_BASE_URL}/api/history/${encodeURIComponent(historyId)}`, {
              headers: { 'Authorization': `Bearer ${token}` },
            });
            if (response.ok) {
              const resData = await response.json();
              const detail = resData && resData.data ? resData.data : null;
              if (detail && errorMsgEl) {
                errorMsgEl.textContent = detail.error_message || 'Không có thông tin lỗi chi tiết.';
                if (docNameEl && detail.document_filename) docNameEl.textContent = detail.document_filename;
              }
            }
          } catch (_err) {
            // Fallback to record error_message
          }
        }
      }

      /**
       * Reopen stored processing result and display in Workspace
       */
      async function reopenHistoryResult(historyId, buttonEl) {
        if (blockIfUploadLocked()) return;
        if (!historyId) return;

        if (buttonEl && buttonEl.disabled) return;

        const token = getStoredAuthToken();
        if (!token) {
          if (typeof showToast === 'function') {
            showToast('Vui lòng đăng nhập để mở lại kết quả.', 'warning');
          }
          setHistorySectionState('unauthenticated');
          return;
        }

        const originalHtml = buttonEl ? buttonEl.innerHTML : '';
        if (buttonEl) {
          buttonEl.disabled = true;
          buttonEl.classList.add('loading');
          buttonEl.innerHTML = `
        <svg class="history-spin" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <line x1="12" y1="2" x2="12" y2="6"></line>
          <line x1="12" y1="18" x2="12" y2="22"></line>
          <line x1="4.93" y1="4.93" x2="7.76" y2="7.76"></line>
          <line x1="16.24" y1="16.24" x2="19.07" y2="19.07"></line>
          <line x1="2" y1="12" x2="6" y2="12"></line>
          <line x1="18" y1="12" x2="22" y2="12"></line>
          <line x1="4.93" y1="19.07" x2="7.76" y2="16.24"></line>
          <line x1="16.24" y1="7.76" x2="19.07" y2="4.93"></line>
        </svg>
        <span>Đang mở...</span>
      `;
        }

        try {
          const response = await fetch(`${API_BASE_URL}/api/history/${encodeURIComponent(historyId)}/result`, {
            headers: {
              'Authorization': `Bearer ${token}`,
            },
          });

          if (response.status === 401) {
            if (typeof showToast === 'function') {
              showToast('Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại.', 'error');
            }
            setHistorySectionState('unauthenticated');
            return;
          }

          if (!response.ok) {
            let errorDetail = 'Không thể tải kết quả xử lý từ máy chủ.';
            try {
              const errData = await response.json();
              if (errData && (errData.message || errData.detail)) {
                errorDetail = errData.message || errData.detail;
              }
            } catch (_e) { }

            if (response.status === 404) {
              if (typeof showToast === 'function') {
                showToast(errorDetail || 'Không tìm thấy dữ liệu kết quả cho bản ghi này.', 'error');
              }
            } else if (response.status === 400) {
              if (typeof showToast === 'function') {
                showToast(errorDetail, 'info');
              }
            } else {
              if (typeof showToast === 'function') {
                showToast(errorDetail, 'error');
              }
            }
            return;
          }

          const resJson = await response.json();
          const resultData = resJson && resJson.data ? resJson.data : null;

          if (!resultData) {
            if (typeof showToast === 'function') {
              showToast('Dữ liệu kết quả trống hoặc không hợp lệ.', 'error');
            }
            return;
          }

          // Hide History section & switch view to Workspace
          const historySection = document.getElementById('historySection');
          const heroSection = document.getElementById('heroSection');
          const documentsSection = document.getElementById('documentsSection');
          const adminSection = document.getElementById('adminSection');
          const workspaceSection = document.getElementById('workspaceSection');
          const sideNavTranslate = document.getElementById('sideNavTranslate');

          if (historySection) historySection.style.display = 'none';
          if (heroSection) heroSection.style.display = 'none';
          if (documentsSection) documentsSection.style.display = 'none';
          if (adminSection) adminSection.style.display = 'none';
          if (workspaceSection) workspaceSection.style.display = 'block';

          if (sideNavTranslate) setActiveNavItem(sideNavTranslate);

          try {
            sessionStorage.setItem(ACTIVE_VIEW_KEY, 'workspace');
          } catch (_err) { }

          // Delegate rendering to workspace.js
          if (window.pdfLinguaWorkspace && typeof window.pdfLinguaWorkspace.renderWorkspace === 'function') {
            window.pdfLinguaWorkspace.renderWorkspace(resultData);
          } else {
            // Fallback pane population if workspace module is not yet attached
            const paneOriginal = document.getElementById('paneOriginal');
            const paneTranslated = document.getElementById('paneTranslated');
            const docName = document.getElementById('docNameDisplay');

            if (docName) docName.textContent = resultData.document_filename || resultData.filename || 'Tài liệu không tên';
            const origVal = resultData.original_text || '';
            const transVal = (resultData.action_type === 'SUMMARIZE' && resultData.summary_text)
              ? resultData.summary_text
              : (resultData.translated_text || '');
            if (paneOriginal) {
              if (typeof paneOriginal.nodeType === 'number') {
                paneOriginal.textContent = origVal;
              } else {
                paneOriginal.textContent = origVal;
                paneOriginal.innerText = origVal;
              }
            }
            if (paneTranslated) {
              if (typeof paneTranslated.nodeType === 'number') {
                paneTranslated.textContent = transVal;
              } else {
                paneTranslated.textContent = transVal;
                paneTranslated.innerText = transVal;
              }
            }
          }

          const docTitle = resultData.document_filename || resultData.filename || (`Tài liệu #${resultData.document_id}`);
          const actionName = resultData.action_type === 'TRANSLATE'
            ? 'dịch thuật'
            : (resultData.action_type === 'SUMMARIZE' ? 'tóm tắt' : 'trích xuất');

          if (typeof showToast === 'function') {
            showToast(`Đã mở lại kết quả ${actionName} của "${docTitle}".`, 'success');
          }

          window.scrollTo({ top: 0, behavior: 'smooth' });
          if (window.innerWidth < 768) {
            closeMobileSidebar();
          }
        } catch (err) {
          if (typeof showToast === 'function') {
            showToast('Đã xảy ra lỗi kết nối khi mở lại kết quả. Vui lòng thử lại.', 'error');
          }
        } finally {
          if (buttonEl) {
            buttonEl.disabled = false;
            buttonEl.classList.remove('loading');
            buttonEl.innerHTML = originalHtml;
          }
        }
      }

      function initHistoryErrorModal() {
        const historyErrorModal = document.getElementById('historyErrorModal');
        const btnCloseHistoryErrorModal = document.getElementById('btnCloseHistoryErrorModal');
        const btnCloseHistoryErrorFooter = document.getElementById('btnCloseHistoryErrorFooter');

        function closeErrorModal() {
          if (historyErrorModal) {
            historyErrorModal.style.display = 'none';
            historyErrorModal.setAttribute('hidden', '');
          }
        }

        if (btnCloseHistoryErrorModal) {
          btnCloseHistoryErrorModal.addEventListener('click', closeErrorModal);
        }
        if (btnCloseHistoryErrorFooter) {
          btnCloseHistoryErrorFooter.addEventListener('click', closeErrorModal);
        }
        if (historyErrorModal) {
          historyErrorModal.addEventListener('click', (e) => {
            if (e.target === historyErrorModal) {
              closeErrorModal();
            }
          });
        }
      }

      function initHistoryEventListeners() {
        if (isHistoryListenersInitialized) return;
        isHistoryListenersInitialized = true;

        const btnRefresh = document.getElementById('btnHistoryRefresh');
        const btnRetry = document.getElementById('btnHistoryRetry');
        const actionFilter = document.getElementById('historyActionFilter');
        const statusFilter = document.getElementById('historyStatusFilter');
        const searchInput = document.getElementById('historySearchInput');
        const btnPrevPage = document.getElementById('btnHistoryPrevPage');
        const btnNextPage = document.getElementById('btnHistoryNextPage');

        if (btnRefresh) {
          btnRefresh.addEventListener('click', (e) => {
            e.preventDefault();
            fetchProcessingHistories();
          });
        }

        if (btnRetry) {
          btnRetry.addEventListener('click', (e) => {
            e.preventDefault();
            fetchProcessingHistories();
          });
        }

        if (actionFilter) {
          actionFilter.addEventListener('change', () => {
            historyCurrentPage = 1;
            fetchProcessingHistories();
          });
        }

        if (statusFilter) {
          statusFilter.addEventListener('change', () => {
            historyCurrentPage = 1;
            fetchProcessingHistories();
          });
        }

        if (searchInput) {
          searchInput.addEventListener('input', () => {
            renderHistoryPageList(cachedHistories, getStoredAuthToken());
          });
        }

        if (btnPrevPage) {
          btnPrevPage.addEventListener('click', (e) => {
            e.preventDefault();
            if (historyCurrentPage > 1) {
              historyCurrentPage--;
              fetchProcessingHistories();
            }
          });
        }

        if (btnNextPage) {
          btnNextPage.addEventListener('click', (e) => {
            e.preventDefault();
            if (hasNextHistoryPage) {
              historyCurrentPage++;
              fetchProcessingHistories();
            }
          });
        }
      }

      /**
       * Initialize History Delete Confirmation Modal events
       */
      function initHistoryDeleteConfirmModal() {
        const confirmModalEl = document.getElementById('historyDeleteConfirmModal');
        const btnCancel = document.getElementById('btnCancelHistoryDelete');
        const btnConfirm = document.getElementById('btnConfirmHistoryDelete');
        const btnCleanup = document.getElementById('btnHistoryCleanup');

        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
          window.addEventListener('pdfl:history-delete-intent', (e) => {
            const target = e && e.detail ? e.detail : null;
            if (target) {
              openHistoryDeleteConfirmModal(target);
            }
          });
        }

        if (btnCleanup) {
          btnCleanup.addEventListener('click', (e) => {
            e.preventDefault();
            openHistoryDeleteConfirmModal({ type: 'cleanup' });
          });
        }

        if (btnCancel) {
          btnCancel.addEventListener('click', (e) => {
            e.preventDefault();
            if (!isHistoryDeleting) {
              closeHistoryDeleteConfirmModal();
            }
          });
        }

        if (btnConfirm) {
          btnConfirm.addEventListener('click', (e) => {
            e.preventDefault();
            confirmHistoryDelete();
          });
        }

        if (confirmModalEl) {
          confirmModalEl.addEventListener('click', (e) => {
            if (e.target === confirmModalEl && !isHistoryDeleting) {
              closeHistoryDeleteConfirmModal();
            }
          });
        }
      }

      /**
       * Toggle loading state in #historyDeleteConfirmModal and prevent double-clicks
       */
      function setHistoryDeleteLoadingState(loading) {
        isHistoryDeleting = Boolean(loading);
        const btnConfirm = document.getElementById('btnConfirmHistoryDelete');
        const btnCancel = document.getElementById('btnCancelHistoryDelete');
        const spinnerEl = document.getElementById('historyDeleteSpinner');
        const btnTextEl = document.getElementById('historyDeleteBtnText');

        if (btnConfirm) btnConfirm.disabled = isHistoryDeleting;
        if (btnCancel) btnCancel.disabled = isHistoryDeleting;
        if (spinnerEl) spinnerEl.style.display = isHistoryDeleting ? 'inline-block' : 'none';

        if (btnTextEl) {
          const isCleanup = pendingHistoryDelete && pendingHistoryDelete.type === 'cleanup';
          if (isHistoryDeleting) {
            btnTextEl.textContent = isCleanup ? 'Đang dọn dẹp...' : 'Đang xóa...';
          } else {
            btnTextEl.textContent = isCleanup ? 'Xác nhận dọn dẹp' : 'Xác nhận xóa';
          }
        }
      }

      /**
       * Open #historyDeleteConfirmModal for single record or expired histories cleanup
       */
      function openHistoryDeleteConfirmModal(payload) {
        const confirmModalEl = document.getElementById('historyDeleteConfirmModal');
        if (!confirmModalEl || !payload) return;

        const titleEl = document.getElementById('historyDeleteConfirmTitle');
        const descEl = document.getElementById('historyDeleteConfirmDesc');
        const targetLabelEl = document.getElementById('historyDeleteTargetLabel');
        const targetValEl = document.getElementById('historyDeleteConfirmTarget');
        const alertEl = document.getElementById('historyDeleteConfirmAlert');
        const btnTextEl = document.getElementById('historyDeleteBtnText');

        if (payload.type === 'cleanup') {
          pendingHistoryDelete = { type: 'cleanup' };
          if (titleEl) titleEl.textContent = 'Dọn dẹp lịch sử hết hạn';
          if (descEl) descEl.textContent = 'Hệ thống sẽ dọn dẹp các bản ghi lịch sử cũ hơn chính sách lưu trữ (30 ngày) và các kết quả đã lưu kèm theo. Tài liệu gốc PDF trong hệ thống sẽ không bị ảnh hưởng.';
          if (targetLabelEl) targetLabelEl.textContent = 'Phạm vi dọn dẹp:';
          if (targetValEl) targetValEl.textContent = 'Lịch sử xử lý cũ hơn 30 ngày (mặc định hệ thống)';
          if (btnTextEl) btnTextEl.textContent = 'Xác nhận dọn dẹp';
        } else {
          const targetId = payload.id !== undefined ? payload.id : (payload.history_id || null);
          if (targetId === null) return;
          const targetName = payload.document_filename || payload.filename || `Bản ghi #${targetId}`;

          pendingHistoryDelete = {
            type: 'single',
            id: targetId,
            filename: targetName,
          };

          if (titleEl) titleEl.textContent = 'Xác nhận xóa lịch sử';
          if (descEl) descEl.textContent = 'Thao tác này không thể hoàn tác. Bản ghi lịch sử và kết quả xử lý đã lưu sẽ bị xóa vĩnh viễn khỏi hệ thống (tài liệu gốc PDF sẽ không bị ảnh hưởng).';
          if (targetLabelEl) targetLabelEl.textContent = 'Bản ghi sẽ xóa:';
          if (targetValEl) targetValEl.textContent = targetName;
          if (btnTextEl) btnTextEl.textContent = 'Xác nhận xóa';
        }

        isHistoryDeleteConfirmOpen = true;
        setHistoryDeleteLoadingState(false);

        if (alertEl) {
          alertEl.style.display = 'none';
          alertEl.textContent = '';
        }

        confirmModalEl.removeAttribute('hidden');
        confirmModalEl.style.display = 'flex';
      }

      /**
       * Close History Delete Confirmation Modal
       */
      function closeHistoryDeleteConfirmModal() {
        const confirmModalEl = document.getElementById('historyDeleteConfirmModal');
        isHistoryDeleteConfirmOpen = false;
        pendingHistoryDelete = null;
        setHistoryDeleteLoadingState(false);

        const alertEl = document.getElementById('historyDeleteConfirmAlert');
        if (alertEl) {
          alertEl.style.display = 'none';
          alertEl.textContent = '';
        }

        if (confirmModalEl) {
          confirmModalEl.setAttribute('hidden', '');
          confirmModalEl.style.display = 'none';
        }
      }

      /**
       * Execute DELETE /api/history/{id} or POST /api/history/cleanup on confirmation
       */
      async function confirmHistoryDelete() {
        if (!isHistoryDeleteConfirmOpen || isHistoryDeleting || !pendingHistoryDelete) {
          return false;
        }

        const alertEl = document.getElementById('historyDeleteConfirmAlert');
        const token = getStoredAuthToken();

        if (!token) {
          const msg = 'Phiên đăng nhập đã hết hạn hoặc bạn chưa đăng nhập (401). Vui lòng đăng nhập lại.';
          if (alertEl) {
            alertEl.style.display = 'flex';
            alertEl.textContent = msg;
          }
          if (typeof showToast === 'function') {
            showToast(msg, 'error');
          }
          return false;
        }

        setHistoryDeleteLoadingState(true);
        if (alertEl) {
          alertEl.style.display = 'none';
          alertEl.textContent = '';
        }

        try {
          if (pendingHistoryDelete.type === 'cleanup') {
            const response = await fetch(`${API_BASE_URL}/api/history/cleanup`, {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${token}`,
              },
            });

            if (response.status === 401) {
              const msg = 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn (401). Vui lòng đăng nhập lại.';
              setHistoryDeleteLoadingState(false);
              if (alertEl) {
                alertEl.style.display = 'flex';
                alertEl.textContent = msg;
              }
              if (typeof showToast === 'function') {
                showToast(msg, 'error');
              }
              return false;
            }

            if (!response.ok) {
              let msg = 'Lỗi máy chủ khi dọn dẹp lịch sử. Vui lòng thử lại.';
              try {
                const errData = await response.json();
                if (errData && (errData.detail || errData.message)) {
                  msg = errData.detail || errData.message;
                }
              } catch (_e) { }
              setHistoryDeleteLoadingState(false);
              if (alertEl) {
                alertEl.style.display = 'flex';
                alertEl.textContent = msg;
              }
              if (typeof showToast === 'function') {
                showToast(msg, 'error');
              }
              return false;
            }

            let cleanupMsg = 'Đã dọn dẹp các bản ghi lịch sử hết hạn thành công.';
            try {
              const result = await response.json();
              if (result && typeof result.deleted_count === 'number') {
                cleanupMsg = `Đã dọn dẹp thành công ${result.deleted_count} bản ghi lịch sử hết hạn.`;
              } else if (result && result.message) {
                cleanupMsg = result.message;
              }
            } catch (_e) { }

            closeHistoryDeleteConfirmModal();
            if (typeof showToast === 'function') {
              showToast(cleanupMsg, 'success');
            }

            historyCurrentPage = 1;
            fetchProcessingHistories();
            return true;
          } else {
            const targetId = pendingHistoryDelete.id;
            const targetFilename = pendingHistoryDelete.filename || `Bản ghi #${targetId}`;

            const response = await fetch(`${API_BASE_URL}/api/history/${encodeURIComponent(targetId)}`, {
              method: 'DELETE',
              headers: {
                'Authorization': `Bearer ${token}`,
              },
            });

            if (response.status === 401) {
              const msg = 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn (401). Vui lòng đăng nhập lại.';
              setHistoryDeleteLoadingState(false);
              if (alertEl) {
                alertEl.style.display = 'flex';
                alertEl.textContent = msg;
              }
              if (typeof showToast === 'function') {
                showToast(msg, 'error');
              }
              return false;
            }

            if (response.status === 404) {
              let msg = 'Bản ghi lịch sử không tồn tại hoặc bạn không có quyền xóa (404).';
              try {
                const errData = await response.json();
                if (errData && (errData.detail || errData.message)) {
                  msg = errData.detail || errData.message;
                }
              } catch (_e) { }
              setHistoryDeleteLoadingState(false);
              if (alertEl) {
                alertEl.style.display = 'flex';
                alertEl.textContent = msg;
              }
              if (typeof showToast === 'function') {
                showToast(msg, 'error');
              }
              return false;
            }

            if (response.status === 400) {
              let msg = 'Không thể xóa bản ghi lịch sử này.';
              try {
                const errData = await response.json();
                if (errData && (errData.detail || errData.message)) {
                  msg = errData.detail || errData.message;
                }
              } catch (_e) { }
              setHistoryDeleteLoadingState(false);
              if (alertEl) {
                alertEl.style.display = 'flex';
                alertEl.textContent = msg;
              }
              if (typeof showToast === 'function') {
                showToast(msg, 'error');
              }
              return false;
            }

            if (!response.ok) {
              let msg = 'Lỗi máy chủ khi xóa bản ghi lịch sử. Vui lòng thử lại.';
              try {
                const errData = await response.json();
                if (errData && (errData.detail || errData.message)) {
                  msg = errData.detail || errData.message;
                }
              } catch (_e) { }
              setHistoryDeleteLoadingState(false);
              if (alertEl) {
                alertEl.style.display = 'flex';
                alertEl.textContent = msg;
              }
              if (typeof showToast === 'function') {
                showToast(msg, 'error');
              }
              return false;
            }

            let successMsg = `Đã xóa bản ghi lịch sử của "${targetFilename}" thành công.`;
            try {
              const result = await response.json();
              if (result && result.message) {
                successMsg = result.message;
              }
            } catch (_e) { }

            // Remove from cached histories
            cachedHistories = cachedHistories.filter((h) => String(h.id) !== String(targetId));

            // If deleting the last item on current page (> 1), go back to previous page
            if (cachedHistories.length === 0 && historyCurrentPage > 1) {
              historyCurrentPage--;
            }

            closeHistoryDeleteConfirmModal();
            if (typeof showToast === 'function') {
              showToast(successMsg, 'success');
            }

            fetchProcessingHistories();
            return true;
          }
        } catch (_err) {
          setHistoryDeleteLoadingState(false);
          const connMsg = 'Đã xảy ra lỗi kết nối khi xử lý yêu cầu. Vui lòng kiểm tra lại.';
          if (alertEl) {
            alertEl.style.display = 'flex';
            alertEl.textContent = connMsg;
          }
          if (typeof showToast === 'function') {
            showToast(connMsg, 'error');
          }
          return false;
        }
      }

      function setActiveNav(navKey) {
        if (navKey === 'home') {
          const el = document.getElementById('sideNavHome');
          if (el) setActiveNavItem(el);
        } else if (navKey === 'translate') {
          const el = document.getElementById('sideNavTranslate');
          if (el) setActiveNavItem(el);
        } else if (navKey === 'documents') {
          const el = document.getElementById('sideNavDocuments');
          if (el) setActiveNavItem(el);
        } else if (navKey === 'history') {
          const el = document.getElementById('sideNavHistory');
          if (el) setActiveNavItem(el);
        } else if (
          navKey === 'admin' ||
          navKey === 'admin-overview' ||
          navKey === 'admin-users' ||
          navKey === 'admin-access-logs' ||
          navKey === 'admin-transactions' ||
          navKey === 'admin-promo-codes' ||
          navKey === 'admin-feedbacks'
        ) {
          const user = getStoredUser();
          if (user && user.role !== 'admin') {
            const adminSection = document.getElementById('adminSection');
            if (adminSection) adminSection.style.display = 'none';
            try {
              if (typeof history !== 'undefined' && typeof history.replaceState === 'function') {
                history.replaceState(null, '', '#translate');
              }
            } catch (_e) {}
            const msg = (window.i18n && typeof window.i18n.t === 'function')
              ? window.i18n.t('admin_forbidden_toast')
              : 'Bạn không có quyền truy cập khu vực quản trị.';
            if (typeof showToast === 'function') {
              showToast(msg, 'error');
            }
            return;
          }
          const el = document.getElementById('sideNavAdmin');
          if (el) setActiveNavItem(el);
          setAdminGroupExpanded(true);
          const subTab =
            navKey === 'admin-users'
              ? 'users'
              : navKey === 'admin-access-logs'
              ? 'access-logs'
              : navKey === 'admin-transactions'
              ? 'transactions'
              : navKey === 'admin-promo-codes'
              ? 'promo-codes'
              : navKey === 'admin-feedbacks'
              ? 'feedbacks'
              : 'overview';
          setActiveAdminSubmenu(subTab);
        } else if (navKey === 'ai-copilot' || navKey === 'copilot') {
          const el = document.getElementById('sideNavAiCopilot');
          if (el) setActiveNavItem(el);
        } else if (navKey === 'ai-summarize' || navKey === 'summarize') {
          const el = document.getElementById('sideNavAiSummarize');
          if (el) setActiveNavItem(el);
        } else if (
          navKey === 'pricing' ||
          navKey === 'pricing-plans' ||
          navKey === 'pricing-billing' ||
          navKey === 'pricing-quota'
        ) {
          const el = document.getElementById('sideNavPricing');
          if (el) setActiveNavItem(el);
          setPricingGroupExpanded(true);
          const subTab =
            navKey === 'pricing-billing'
              ? 'history'
              : navKey === 'pricing-quota'
              ? 'quota'
              : 'plans';
          setActivePricingSubmenu(subTab);
        }
      }

      // Export globally for testing and integration
      window.PDFLinguaSidebar = {
        enforceAdminUrlRouteGuard: enforceAdminUrlRouteGuard,
        toggle: toggleSidebar,
        setCollapsed: setCollapsed,
        openMobile: openMobileSidebar,
        closeMobile: closeMobileSidebar,
        syncUser: syncUserProfile,
        fetchRecentDocuments: fetchRecentDocuments,
        triggerUpload: triggerPdfUpload,
        openDocumentsView: openDocumentsView,
        closeDocumentsView: closeDocumentsView,
        openHistoryView: openHistoryView,
        closeHistoryView: closeHistoryView,
        openAiCopilotView: openAiCopilotView,
        openAiSummarizeView: openAiSummarizeView,
        navigateToHome: navigateToHome,
        navigateToPricingSubView: navigateToPricingSubView,
        setPricingGroupExpanded: setPricingGroupExpanded,
        setActivePricingSubmenu: setActivePricingSubmenu,
        navigateToAdminSubView: navigateToAdminSubView,
        setAdminGroupExpanded: setAdminGroupExpanded,
        setActiveAdminSubmenu: setActiveAdminSubmenu,
        setActiveNav: setActiveNav,
        setActiveNavItem: setActiveNavItem,
        openDocumentDetailModal: openDocumentDetailModal,
        closeDocumentDetailModal: closeDocumentDetailModal,
        openDocumentDeleteConfirmModal: openDocumentDeleteConfirmModal,
        closeDocumentDeleteConfirmModal: closeDocumentDeleteConfirmModal,
        confirmDocumentDelete: confirmDocumentDelete,
        openHistoryDeleteConfirmModal: openHistoryDeleteConfirmModal,
        closeHistoryDeleteConfirmModal: closeHistoryDeleteConfirmModal,
        confirmHistoryDelete: confirmHistoryDelete,
        fetchProcessingHistories: fetchProcessingHistories,
        renderHistoryPageList: renderHistoryPageList,
        openHistoryErrorModal: openHistoryErrorModal,
        reopenHistoryResult: reopenHistoryResult,
        setHistorySectionState: setHistorySectionState,
        getHistoryCurrentPage: () => historyCurrentPage,
        setHistoryCurrentPage: (p) => { historyCurrentPage = p; },
        getCachedHistories: () => cachedHistories,
      };
  })();
