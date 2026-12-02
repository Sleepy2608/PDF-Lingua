/**
 * PDF-Lingua: Main Frontend Logic
 */

/**
 * Shared Upload Page Lock Manager (PDFL-156)
 * Tracks independent lock sources ('single' and 'batch'), updates DOM lock classes
 * on body and #appShell, and emits 'pdfl:upload-lock-change' only when the overall
 * locked state transitions.
 */
function createUploadPageLockManager() {
    const ALLOWED_SOURCES = new Set(['single', 'batch']);
    const LOCK_CLASS_NAME = 'upload-page-locked';
    const LOCK_DATA_ATTR = 'data-upload-locked';
    const LOCK_CHANGE_EVENT = 'pdfl:upload-lock-change';

    const activeLocks = new Map();

    function normalizeSource(source) {
        if (typeof source !== 'string') return null;
        const normalized = source.trim().toLowerCase();
        return ALLOWED_SOURCES.has(normalized) ? normalized : null;
    }

    function cloneMeta(meta) {
        if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
            return {};
        }
        return Object.assign({}, meta);
    }

    function applyElementLockState(el, locked) {
        if (!el) return;
        if (el.classList) {
            if (locked && typeof el.classList.add === 'function') {
                el.classList.add(LOCK_CLASS_NAME);
            } else if (!locked && typeof el.classList.remove === 'function') {
                el.classList.remove(LOCK_CLASS_NAME);
            }
        }
        if (locked && typeof el.setAttribute === 'function') {
            el.setAttribute(LOCK_DATA_ATTR, 'true');
        } else if (!locked && typeof el.removeAttribute === 'function') {
            el.removeAttribute(LOCK_DATA_ATTR);
        }
    }

    function syncDomState() {
        if (typeof document === 'undefined' || !document) return;
        const locked = activeLocks.size > 0;
        applyElementLockState(document.body, locked);
        if (typeof document.getElementById === 'function') {
            applyElementLockState(document.getElementById('appShell'), locked);
        }
    }

    function getLockState() {
        const sources = Array.from(activeLocks.keys());
        const locks = {};
        activeLocks.forEach((entry, key) => {
            locks[key] = {
                source: entry.source,
                meta: cloneMeta(entry.meta),
                acquiredAt: entry.acquiredAt,
            };
        });
        return {
            locked: sources.length > 0,
            sources,
            locks,
        };
    }

    function emitLockChange(changedSource, action, previousLocked, currentLocked) {
        if (typeof window === 'undefined' || !window || typeof window.dispatchEvent !== 'function') {
            return;
        }
        const snapshot = getLockState();
        const detail = {
            locked: currentLocked,
            previousLocked,
            sources: snapshot.sources,
            locks: snapshot.locks,
            source: changedSource,
            action,
        };
        try {
            const CustomEventCtor = typeof CustomEvent === 'function'
                ? CustomEvent
                : (typeof window.CustomEvent === 'function' ? window.CustomEvent : null);
            const evt = CustomEventCtor
                ? new CustomEventCtor(LOCK_CHANGE_EVENT, { detail })
                : { type: LOCK_CHANGE_EVENT, detail };
            window.dispatchEvent(evt);
        } catch (_err) {}
    }

    function isLocked() {
        return activeLocks.size > 0;
    }

    function isLockedBy(source) {
        const normalized = normalizeSource(source);
        return Boolean(normalized && activeLocks.has(normalized));
    }

    function acquireLock(source, meta) {
        const normalized = normalizeSource(source);
        if (!normalized) return false;

        const wasLocked = activeLocks.size > 0;
        const existing = activeLocks.get(normalized);

        if (existing) {
            if (meta !== undefined) {
                existing.meta = cloneMeta(meta);
            }
        } else {
            activeLocks.set(normalized, {
                source: normalized,
                meta: cloneMeta(meta),
                acquiredAt: Date.now(),
            });
        }

        syncDomState();

        const nowLocked = activeLocks.size > 0;
        if (nowLocked !== wasLocked) {
            emitLockChange(normalized, 'acquire', wasLocked, nowLocked);
        }
        return true;
    }

    function releaseLock(source) {
        const normalized = normalizeSource(source);
        if (!normalized || !activeLocks.has(normalized)) {
            return false;
        }

        const wasLocked = activeLocks.size > 0;
        activeLocks.delete(normalized);

        syncDomState();

        const nowLocked = activeLocks.size > 0;
        if (nowLocked !== wasLocked) {
            emitLockChange(normalized, 'release', wasLocked, nowLocked);
        }
        return true;
    }

    return {
        LOCK_CLASS_NAME,
        LOCK_DATA_ATTR,
        LOCK_CHANGE_EVENT,
        SOURCES: { SINGLE: 'single', BATCH: 'batch' },
        isLocked,
        isLockedBy,
        acquireLock,
        releaseLock,
        getLockState,
        syncDomState,
    };
}

if (typeof window !== 'undefined' && !window.pdfLinguaUploadLock) {
    window.pdfLinguaUploadLock = createUploadPageLockManager();
}

/**
 * Navigation & Unload Guard for Upload Page Lock (PDFL-156 Subtask 4)
 * Consumes window.pdfLinguaUploadLock to block in-app navigation, restore URL on
 * blocked hashchange/popstate transitions, throttle warning toasts, and register
 * browser beforeunload confirmation while locked.
 */
function initUploadNavigationGuard() {
    if (typeof window === 'undefined' || !window) return;
    if (window.pdfLinguaUploadNavGuard) return;

    const TOAST_COOLDOWN_MS = 2000;
    let lastBlockedToastAt = 0;
    let lockedRouteSnapshot = null;
    let isRestoringRoute = false;

    function isUploadLocked() {
        return Boolean(
            window.pdfLinguaUploadLock &&
            typeof window.pdfLinguaUploadLock.isLocked === 'function' &&
            window.pdfLinguaUploadLock.isLocked()
        );
    }

    function captureCurrentRoute() {
        try {
            if (!window.location) {
                return { url: '', hash: '' };
            }
            const pathname = window.location.pathname || '';
            const search = window.location.search || '';
            const hash = window.location.hash || '';
            return {
                url: `${pathname}${search}${hash}`,
                hash,
            };
        } catch (_err) {
            return { url: '', hash: '' };
        }
    }

    let lastKnownRoute = captureCurrentRoute();
    if (isUploadLocked()) {
        lockedRouteSnapshot = lastKnownRoute;
    }

    function getNavBlockedMessage() {
        if (window.i18n && typeof window.i18n.t === 'function') {
            const translated = window.i18n.t('upload_lock_nav_blocked');
            if (translated && translated !== 'upload_lock_nav_blocked') {
                return translated;
            }
        }
        return 'Đang tải lên và xử lý tài liệu. Vui lòng chờ hoàn tất trước khi rời khỏi trang.';
    }

    function notifyNavigationBlocked() {
        const now = Date.now();
        if (now - lastBlockedToastAt < TOAST_COOLDOWN_MS) {
            return false;
        }
        lastBlockedToastAt = now;
        const msg = getNavBlockedMessage();
        const toastFn = (typeof showToast === 'function')
            ? showToast
            : (typeof window.showToast === 'function' ? window.showToast : null);
        if (toastFn) {
            toastFn(msg, 'warning');
        }
        return true;
    }

    function guardNavigation() {
        if (!isUploadLocked()) {
            return false;
        }
        notifyNavigationBlocked();
        return true;
    }

    function handleBeforeUnload(e) {
        if (!isUploadLocked()) {
            return undefined;
        }
        if (e && typeof e.preventDefault === 'function') {
            e.preventDefault();
        }
        if (e) {
            e.returnValue = '';
        }
        return '';
    }

    function restoreLockedRoute() {
        const target = lockedRouteSnapshot || lastKnownRoute || { url: '', hash: '' };
        const current = captureCurrentRoute();
        if (current.url === target.url && current.hash === target.hash) {
            return false;
        }
        isRestoringRoute = true;
        try {
            const nextUrl = target.url !== '' ? target.url : target.hash;
            if (window.history && typeof window.history.replaceState === 'function') {
                window.history.replaceState(null, '', nextUrl);
                if (window.location && window.location.hash !== target.hash) {
                    try {
                        window.location.hash = target.hash;
                    } catch (_e) {}
                }
            } else if (window.location) {
                window.location.hash = target.hash;
            }
        } catch (_err) {
        } finally {
            isRestoringRoute = false;
        }
        return true;
    }

    function handleRouteChange() {
        if (isRestoringRoute) {
            return;
        }
        if (!isUploadLocked()) {
            lastKnownRoute = captureCurrentRoute();
            return;
        }
        restoreLockedRoute();
        notifyNavigationBlocked();
    }

    if (typeof window.addEventListener === 'function') {
        window.addEventListener('beforeunload', handleBeforeUnload);
        window.addEventListener('hashchange', handleRouteChange);
        window.addEventListener('popstate', handleRouteChange);
        window.addEventListener('pdfl:upload-lock-change', (e) => {
            const locked = Boolean(e && e.detail ? e.detail.locked : isUploadLocked());
            if (locked) {
                lockedRouteSnapshot = captureCurrentRoute();
                lastKnownRoute = lockedRouteSnapshot;
            } else {
                lockedRouteSnapshot = null;
                lastKnownRoute = captureCurrentRoute();
            }
        });
    }

    window.pdfLinguaUploadNavGuard = {
        TOAST_COOLDOWN_MS,
        isLocked: isUploadLocked,
        guardNavigation,
        notifyNavigationBlocked,
        handleBeforeUnload,
        handleRouteChange,
        resetToastCooldown: () => {
            lastBlockedToastAt = 0;
        },
        getLockedRoute: () => (lockedRouteSnapshot ? Object.assign({}, lockedRouteSnapshot) : null),
    };
}

initUploadNavigationGuard();

document.addEventListener('DOMContentLoaded', () => {
    console.log('[PDF-Lingua] Frontend initialized successfully.');

    if (typeof window !== 'undefined' && window.pdfLinguaUploadLock && typeof window.pdfLinguaUploadLock.syncDomState === 'function') {
        window.pdfLinguaUploadLock.syncDomState();
    }

    // Initialize Global Modal Scroll Lock & Boundary Containment Manager
    initModalScrollLock();

    // Initialize Legal & Contact Modal Controller
    initLegalModal();
});

/**
 * Controller for Terms, Privacy, and Contact Modal with Tab Navigation
 */
function initLegalModal() {
    const overlay = document.getElementById('legalModalOverlay');
    const modalContainer = overlay ? overlay.querySelector('.legal-modal-container') : null;
    const closeBtn = document.getElementById('legalModalCloseBtn');
    const tabBtns = document.querySelectorAll('.legal-tab-btn');
    const tabPanels = document.querySelectorAll('.legal-tab-panel');

    const linkTerms = document.getElementById('linkTerms');
    const linkPrivacy = document.getElementById('linkPrivacy');
    const linkContact = document.getElementById('linkContact');

    if (!overlay) return;

    /**
     * Switch to a specific tab
     * @param {string} tabId - ID of target tab panel ('tabTerms', 'tabPrivacy', 'tabContact')
     */
    function switchTab(tabId) {
        tabBtns.forEach((btn) => {
            const isTarget = btn.getAttribute('data-tab') === tabId;
            btn.classList.toggle('active', isTarget);
            btn.setAttribute('aria-selected', isTarget ? 'true' : 'false');
        });

        tabPanels.forEach((panel) => {
            const isTarget = panel.id === tabId;
            panel.classList.toggle('active', isTarget);
        });

        // Scroll modal body back to top on tab switch
        const modalBody = overlay.querySelector('.legal-modal-body');
        if (modalBody) modalBody.scrollTop = 0;

        if (tabId === 'tabContact' && window.pdfLinguaFeedback && typeof window.pdfLinguaFeedback.prefillUserFields === 'function') {
            window.pdfLinguaFeedback.prefillUserFields();
        }
    }

    /**
     * Open the legal modal and activate a specific tab
     * @param {string} tabId 
     */
    function openModal(tabId = 'tabTerms') {
        if (
            typeof window !== 'undefined' &&
            window.pdfLinguaUploadNavGuard &&
            typeof window.pdfLinguaUploadNavGuard.guardNavigation === 'function' &&
            window.pdfLinguaUploadNavGuard.guardNavigation()
        ) {
            return;
        }
        switchTab(tabId);
        overlay.style.display = 'flex';
        overlay.classList.add('active');
        overlay.setAttribute('aria-hidden', 'false');
        if (window.PDFLinguaModalManager) {
            window.PDFLinguaModalManager.sync();
        } else {
            document.body.style.overflow = 'hidden';
        }
    }

    /**
     * Close the legal modal
     */
    function closeModal() {
        overlay.classList.remove('active');
        overlay.setAttribute('aria-hidden', 'true');
        overlay.style.display = 'none';
        if (window.PDFLinguaModalManager) {
            window.PDFLinguaModalManager.sync();
        } else {
            document.body.style.overflow = '';
        }

        // Reset fullscreen state if it was open
        if (modalContainer && modalContainer.classList.contains('fullscreen')) {
            modalContainer.classList.remove('fullscreen');
            const fullscreenIcon = document.getElementById('fullscreenIcon');
            const fullscreenText = document.getElementById('fullscreenText');
            if (fullscreenIcon) fullscreenIcon.textContent = '⛶';
            if (fullscreenText) fullscreenText.textContent = (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('common_fullscreen') : 'Phóng to';
        }
    }

    // Attach footer link handlers
    if (linkTerms) {
        linkTerms.onclick = (e) => {
            e.preventDefault();
            openModal('tabTerms');
        };
    }

    if (linkPrivacy) {
        linkPrivacy.onclick = (e) => {
            e.preventDefault();
            openModal('tabPrivacy');
        };
    }

    if (linkContact) {
        linkContact.onclick = (e) => {
            e.preventDefault();
            openModal('tabContact');
        };
    }

    // Attach tab button click handlers
    tabBtns.forEach((btn) => {
        btn.onclick = () => {
            const tabId = btn.getAttribute('data-tab');
            if (tabId) switchTab(tabId);
        };
    });

    // Close button (×) handler
    if (closeBtn) {
        closeBtn.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            closeModal();
        };
    }

    // Close when clicking overlay backdrop outside the modal
    overlay.onclick = (e) => {
        if (e.target === overlay) {
            e.preventDefault();
            closeModal();
        }
    };

    // Close on Escape key
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (overlay.classList.contains('active') || overlay.style.display === 'flex') {
                closeModal();
            }
        }
    });

    // ── Interactive Features for Phase 2 ──────────────────────────────────
    // Copy Support Email Button
    const btnCopyEmail = document.getElementById('btnCopySupportEmail');
    if (btnCopyEmail) {
        btnCopyEmail.addEventListener('click', async () => {
            const email = 'support.pdflingua@gmail.com';
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(email);
                } else {
                    const tempInput = document.createElement('input');
                    tempInput.value = email;
                    document.body.appendChild(tempInput);
                    tempInput.select();
                    document.execCommand('copy');
                    document.body.removeChild(tempInput);
                }
                btnCopyEmail.innerHTML = '<span>✓ ' + ((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('common_copied') : 'Đã sao chép') + '</span>';
                setTimeout(() => {
                    btnCopyEmail.innerHTML = (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('common_copy') : 'Sao chép';
                }, 2000);
                if (typeof showToast === 'function') {
                    const msg = (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('toast_email_copied') : 'Đã sao chép địa chỉ email vào clipboard!';
                    showToast(msg, 'success');
                }
            } catch (_err) {
                if (typeof showToast === 'function') {
                    showToast(((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('toast_email_address_prefix') : 'Địa chỉ email: ') + email, 'info');
                }
            }
        });
    }

    // Feedback Form Submission & Optional Auth Binding
    initFeedbackFormController();

    // ── Phase 3: TOC Quick Jump, Print & Scroll to Top ──────────────────
    // Smooth scroll for TOC chips inside modal body
    const tocChips = overlay.querySelectorAll('.toc-chip');
    tocChips.forEach((chip) => {
        chip.addEventListener('click', (e) => {
            e.preventDefault();
            const targetId = chip.getAttribute('href').replace('#', '');
            const targetEl = document.getElementById(targetId);
            const modalBody = overlay.querySelector('.legal-modal-body');
            if (targetEl && modalBody) {
                const targetOffset = targetEl.offsetTop - modalBody.offsetTop;
                modalBody.scrollTo({ top: Math.max(0, targetOffset - 15), behavior: 'smooth' });
            }
        });
    });

    // Scroll to Top Button
    const btnScrollToTop = document.getElementById('btnScrollToTop');
    if (btnScrollToTop) {
        btnScrollToTop.addEventListener('click', () => {
            const modalBody = overlay.querySelector('.legal-modal-body');
            if (modalBody) {
                modalBody.scrollTo({ top: 0, behavior: 'smooth' });
            }
        });
    }

    // ── Phase 4: Fullscreen Toggle & Policy Acceptance ───────────────────
    // Fullscreen Toggle
    const btnFullscreen = document.getElementById('btnToggleFullscreenLegal');
    const fullscreenIcon = document.getElementById('fullscreenIcon');
    const fullscreenText = document.getElementById('fullscreenText');

    if (btnFullscreen && modalContainer) {
        btnFullscreen.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            const isFull = modalContainer.classList.toggle('fullscreen');
            if (fullscreenIcon) {
                fullscreenIcon.innerHTML = isFull
                    ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/></svg>'
                    : '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
            }
            if (fullscreenText) fullscreenText.textContent = isFull ? ((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('common_exit_fullscreen') : 'Thu nhỏ') : ((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('common_fullscreen') : 'Phóng to');
            btnFullscreen.setAttribute('title', isFull ? ((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('legal_exit_fullscreen_title') : 'Thu nhỏ cửa sổ') : ((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('legal_fullscreen_title') : 'Phóng to toàn màn hình'));
        };
    }

    // Accept Terms & Privacy Button (closes modal on confirmation)
    const btnAccept = document.getElementById('btnAcceptLegal');
    if (btnAccept) {
        btnAccept.onclick = (e) => {
            e.preventDefault();
            try {
                localStorage.setItem('pdf_lingua_legal_accepted', 'true');
                localStorage.setItem('pdf_lingua_legal_accepted_at', new Date().toISOString());
            } catch (_err) {
                // Ignore localStorage errors in private mode
            }
            closeModal();
            if (typeof showToast === 'function') {
                showToast((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('toast_terms_agreed') : 'Cảm ơn bạn! Đã ghi nhận đồng ý Điều khoản & Bảo mật của PDF-Lingua.', 'success');
            }
        };
    }
}

/**
 * Shared Contact & Bug Report Form Controller
 * Synchronizes optional user authentication, prefill, validation, double-submit guard,
 * and backend persistence notification states.
 */
function initFeedbackFormController() {
    const ALLOWED_TOPICS = ['bug', 'feature', 'support', 'other'];
    const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    let isSubmittingFeedback = false;

    function tFeedback(key, fallback) {
        if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function') {
            const translated = window.i18n.t(key);
            if (translated && translated !== key) {
                return translated;
            }
        }
        return fallback;
    }

    function resolveFeedbackEndpoint() {
        if (typeof window === 'undefined' || !window.location) {
            return '/api/process/feedback';
        }
        const proto = window.location.protocol || 'http:';
        const port = window.location.port || '';
        const host = (window.location.hostname && window.location.hostname !== '')
            ? window.location.hostname
            : '127.0.0.1';
        if (proto === 'file:' || (port && port !== '8000')) {
            return `${proto === 'https:' ? 'https:' : 'http:'}//${host}:8000/api/process/feedback`;
        }
        return '/api/process/feedback';
    }

    function getStorageSafe(kind) {
        try {
            if (typeof window !== 'undefined' && window[kind]) return window[kind];
        } catch (_err) {}
        try {
            if (kind === 'localStorage' && typeof localStorage !== 'undefined') return localStorage;
            if (kind === 'sessionStorage' && typeof sessionStorage !== 'undefined') return sessionStorage;
        } catch (_err) {}
        return null;
    }

    function getAuthToken() {
        if (
            typeof window !== 'undefined' &&
            window.pdfLinguaAuth &&
            typeof window.pdfLinguaAuth.getStoredToken === 'function'
        ) {
            const modToken = window.pdfLinguaAuth.getStoredToken();
            if (modToken && String(modToken).trim()) {
                return String(modToken).trim();
            }
        }
        const local = getStorageSafe('localStorage');
        if (local) {
            try {
                const tok = local.getItem('pdfl_token');
                if (tok && String(tok).trim()) return String(tok).trim();
            } catch (_err) {}
        }
        const sess = getStorageSafe('sessionStorage');
        if (sess) {
            try {
                const tok = sess.getItem('pdfl_token');
                if (tok && String(tok).trim()) return String(tok).trim();
            } catch (_err) {}
        }
        return null;
    }

    function getAuthUser() {
        if (
            typeof window !== 'undefined' &&
            window.pdfLinguaAuth &&
            typeof window.pdfLinguaAuth.getStoredUser === 'function'
        ) {
            const modUser = window.pdfLinguaAuth.getStoredUser();
            if (modUser && typeof modUser === 'object') {
                return modUser;
            }
        }
        const local = getStorageSafe('localStorage');
        let raw = null;
        if (local) {
            try {
                raw = local.getItem('pdfl_user');
            } catch (_err) {}
        }
        if (!raw) {
            const sess = getStorageSafe('sessionStorage');
            if (sess) {
                try {
                    raw = sess.getItem('pdfl_user');
                } catch (_err) {}
            }
        }
        if (!raw) return null;
        try {
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === 'object' ? parsed : null;
        } catch (_err) {
            return null;
        }
    }

    function clearFeedbackAlert() {
        const alertEl = document.getElementById('feedbackFormAlert');
        if (!alertEl) return;
        alertEl.textContent = '';
        alertEl.className = 'form-alert';
        alertEl.style.display = 'none';
    }

    function showFeedbackAlert(message, type) {
        const alertEl = document.getElementById('feedbackFormAlert');
        if (alertEl) {
            alertEl.className = type === 'error' ? 'form-alert alert-error' : 'form-alert alert-success';
            alertEl.textContent = message;
            alertEl.style.display = 'flex';
        }
        const toastFn = (typeof showToast === 'function')
            ? showToast
            : (typeof window !== 'undefined' && typeof window.showToast === 'function' ? window.showToast : null);
        if (toastFn) {
            toastFn(message, type === 'error' ? 'error' : 'success');
        }
    }

    function prefillUserFields() {
        const nameInput = document.getElementById('feedbackName');
        const emailInput = document.getElementById('feedbackEmail');
        const token = getAuthToken();
        const user = token ? getAuthUser() : null;

        if (user) {
            if (nameInput && (!nameInput.value.trim() || nameInput.getAttribute('data-autofilled') === 'true')) {
                if (user.full_name && String(user.full_name).trim()) {
                    nameInput.value = String(user.full_name).trim();
                    nameInput.setAttribute('data-autofilled', 'true');
                }
            }
            if (emailInput && (!emailInput.value.trim() || emailInput.getAttribute('data-autofilled') === 'true')) {
                if (user.email && String(user.email).trim()) {
                    emailInput.value = String(user.email).trim();
                    emailInput.setAttribute('data-autofilled', 'true');
                }
            }
        } else {
            if (nameInput && nameInput.getAttribute('data-autofilled') === 'true') {
                nameInput.value = '';
                nameInput.removeAttribute('data-autofilled');
            }
            if (emailInput && emailInput.getAttribute('data-autofilled') === 'true') {
                emailInput.value = '';
                emailInput.removeAttribute('data-autofilled');
            }
        }
    }

    function validateFeedbackPayload(payload) {
        const name = payload && typeof payload.name === 'string' ? payload.name.trim() : '';
        const email = payload && typeof payload.email === 'string' ? payload.email.trim() : '';
        const topic = payload && typeof payload.topic === 'string' ? payload.topic.trim().toLowerCase() : '';
        const message = payload && typeof payload.message === 'string' ? payload.message.trim() : '';

        if (!name) {
            return {
                valid: false,
                field: 'name',
                message: tFeedback('feedback_err_name_required', 'Vui lòng nhập họ và tên của bạn.'),
            };
        }
        if (name.length > 150) {
            return {
                valid: false,
                field: 'name',
                message: tFeedback('feedback_err_name_max', 'Họ và tên không được vượt quá 150 ký tự.'),
            };
        }
        if (!email || email.length < 5 || email.length > 255 || !EMAIL_REGEX.test(email)) {
            return {
                valid: false,
                field: 'email',
                message: tFeedback('feedback_err_email_invalid', 'Vui lòng nhập địa chỉ email liên hệ hợp lệ.'),
            };
        }
        if (!ALLOWED_TOPICS.includes(topic)) {
            return {
                valid: false,
                field: 'topic',
                message: tFeedback('feedback_err_topic_invalid', 'Chủ đề phản hồi không hợp lệ.'),
            };
        }
        if (!message || message.length < 5) {
            return {
                valid: false,
                field: 'message',
                message: tFeedback('feedback_err_message_min', 'Nội dung phản hồi phải có ít nhất 5 ký tự.'),
            };
        }
        if (message.length > 3000) {
            return {
                valid: false,
                field: 'message',
                message: tFeedback('feedback_err_message_max', 'Nội dung phản hồi không được vượt quá 3000 ký tự.'),
            };
        }
        return { valid: true };
    }

    function formatBackendFeedbackError(status, result) {
        if (status === 422 && result && Array.isArray(result.details) && result.details.length > 0) {
            const first = result.details[0] || {};
            const fieldPath = String(first.field || '').toLowerCase();
            const rawMsg = String(first.message || '').toLowerCase();
            if (fieldPath.includes('name')) {
                return rawMsg.includes('150')
                    ? tFeedback('feedback_err_name_max', 'Họ và tên không được vượt quá 150 ký tự.')
                    : tFeedback('feedback_err_name_required', 'Vui lòng nhập họ và tên của bạn.');
            }
            if (fieldPath.includes('email')) {
                return tFeedback('feedback_err_email_invalid', 'Vui lòng nhập địa chỉ email liên hệ hợp lệ.');
            }
            if (fieldPath.includes('topic')) {
                return tFeedback('feedback_err_topic_invalid', 'Chủ đề phản hồi không hợp lệ.');
            }
            if (fieldPath.includes('message')) {
                return rawMsg.includes('3000')
                    ? tFeedback('feedback_err_message_max', 'Nội dung phản hồi không được vượt quá 3000 ký tự.')
                    : tFeedback('feedback_err_message_min', 'Nội dung phản hồi phải có ít nhất 5 ký tự.');
            }
            if (first.message) {
                return String(first.message);
            }
        }

        if (result && typeof result.error_code === 'string') {
            const codeMap = {
                INVALID_FEEDBACK_NAME: ['feedback_err_name_required', 'Vui lòng nhập họ và tên của bạn.'],
                INVALID_FEEDBACK_EMAIL: ['feedback_err_email_invalid', 'Vui lòng nhập địa chỉ email liên hệ hợp lệ.'],
                INVALID_FEEDBACK_TOPIC: ['feedback_err_topic_invalid', 'Chủ đề phản hồi không hợp lệ.'],
                INVALID_FEEDBACK_MESSAGE: ['feedback_err_message_min', 'Nội dung phản hồi phải có ít nhất 5 ký tự.'],
                DATABASE_ERROR: ['feedback_err_submit_failed', 'Không thể gửi phản hồi lúc này. Vui lòng kiểm tra lại thông tin và thử lại.'],
            };
            if (codeMap[result.error_code]) {
                const [i18nKey, fallbackText] = codeMap[result.error_code];
                return tFeedback(i18nKey, result.message || fallbackText);
            }
        }

        if (result && typeof result.message === 'string' && result.message.trim()) {
            return result.message.trim();
        }
        return tFeedback(
            'feedback_err_submit_failed',
            'Không thể gửi phản hồi lúc này. Vui lòng kiểm tra lại thông tin và thử lại.'
        );
    }

    async function submitFeedbackForm(e) {
        if (e && typeof e.preventDefault === 'function') {
            e.preventDefault();
        }

        const feedbackForm = document.getElementById('feedbackForm');
        const btnSubmit = document.getElementById('btnSubmitFeedback');
        if (isSubmittingFeedback || (btnSubmit && btnSubmit.disabled)) {
            return false;
        }

        const nameInput = document.getElementById('feedbackName');
        const emailInput = document.getElementById('feedbackEmail');
        const topicSelect = document.getElementById('feedbackTopic');
        const messageInput = document.getElementById('feedbackMessage');

        clearFeedbackAlert();

        const payload = {
            name: nameInput ? nameInput.value.trim() : '',
            email: emailInput ? emailInput.value.trim() : '',
            topic: topicSelect && topicSelect.value ? topicSelect.value.trim().toLowerCase() : 'support',
            message: messageInput ? messageInput.value.trim() : '',
        };

        const validation = validateFeedbackPayload(payload);
        if (!validation.valid) {
            showFeedbackAlert(validation.message, 'error');
            const targetMap = {
                name: nameInput,
                email: emailInput,
                topic: topicSelect,
                message: messageInput,
            };
            const focusTarget = targetMap[validation.field];
            if (focusTarget && typeof focusTarget.focus === 'function') {
                focusTarget.focus();
            }
            return false;
        }

        const fetchImpl = (typeof fetch === 'function')
            ? fetch
            : (typeof window !== 'undefined' && typeof window.fetch === 'function' ? window.fetch : null);
        if (!fetchImpl) {
            showFeedbackAlert(
                tFeedback('feedback_err_network', 'Không thể kết nối đến máy chủ. Vui lòng thử lại sau.'),
                'error'
            );
            return false;
        }

        isSubmittingFeedback = true;
        if (btnSubmit) {
            btnSubmit.disabled = true;
            btnSubmit.setAttribute('aria-busy', 'true');
            btnSubmit.innerHTML = '<span>' + tFeedback('feedback_sending', 'Đang gửi...') + '</span>';
        }

        const headers = {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        };
        const token = getAuthToken();
        if (token) {
            headers['Authorization'] = 'Bearer ' + token;
        }

        try {
            const response = await fetchImpl(resolveFeedbackEndpoint(), {
                method: 'POST',
                headers,
                body: JSON.stringify(payload),
            });

            let result = null;
            if (response && typeof response.json === 'function') {
                try {
                    result = await response.json();
                } catch (_parseErr) {
                    result = null;
                }
            }

            const statusCode = response && typeof response.status === 'number'
                ? response.status
                : (response && response.ok ? 200 : 500);
            const isSuccess = statusCode >= 200 && statusCode < 300 && (!result || result.success !== false);

            if (isSuccess) {
                if (nameInput && typeof nameInput.removeAttribute === 'function') {
                    nameInput.removeAttribute('data-autofilled');
                }
                if (emailInput && typeof emailInput.removeAttribute === 'function') {
                    emailInput.removeAttribute('data-autofilled');
                }
                if (feedbackForm && typeof feedbackForm.reset === 'function') {
                    feedbackForm.reset();
                }
                const successMsg = tFeedback(
                    'toast_feedback_sent',
                    (result && result.message) || 'Cảm ơn bạn! Phản hồi đã được gửi đến nhóm phát triển.'
                );
                showFeedbackAlert(successMsg, 'success');
                return true;
            }

            const errMsg = formatBackendFeedbackError(statusCode, result);
            showFeedbackAlert(errMsg, 'error');
            return false;
        } catch (_networkErr) {
            const netMsg = tFeedback(
                'feedback_err_network',
                'Không thể kết nối đến máy chủ. Vui lòng thử lại sau.'
            );
            showFeedbackAlert(netMsg, 'error');
            return false;
        } finally {
            isSubmittingFeedback = false;
            if (btnSubmit) {
                btnSubmit.disabled = false;
                if (typeof btnSubmit.removeAttribute === 'function') {
                    btnSubmit.removeAttribute('aria-busy');
                }
                btnSubmit.innerHTML = '<span data-i18n="feedback_btn_submit">' + tFeedback('feedback_btn_submit', 'Gửi phản hồi') + '</span>';
            }
        }
    }

    const feedbackForm = document.getElementById('feedbackForm');
    const nameInput = document.getElementById('feedbackName');
    const emailInput = document.getElementById('feedbackEmail');
    const topicSelect = document.getElementById('feedbackTopic');
    const messageInput = document.getElementById('feedbackMessage');

    if (nameInput && typeof nameInput.addEventListener === 'function') {
        nameInput.addEventListener('input', () => {
            if (typeof nameInput.removeAttribute === 'function') {
                nameInput.removeAttribute('data-autofilled');
            }
            clearFeedbackAlert();
        });
    }
    if (emailInput && typeof emailInput.addEventListener === 'function') {
        emailInput.addEventListener('input', () => {
            if (typeof emailInput.removeAttribute === 'function') {
                emailInput.removeAttribute('data-autofilled');
            }
            clearFeedbackAlert();
        });
    }
    if (topicSelect && typeof topicSelect.addEventListener === 'function') {
        topicSelect.addEventListener('change', clearFeedbackAlert);
    }
    if (messageInput && typeof messageInput.addEventListener === 'function') {
        messageInput.addEventListener('input', clearFeedbackAlert);
    }

    if (feedbackForm && typeof feedbackForm.addEventListener === 'function') {
        feedbackForm.addEventListener('submit', submitFeedbackForm);
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('pdfl:auth-change', () => {
            prefillUserFields();
        });
    }

    prefillUserFields();

    if (typeof window !== 'undefined') {
        window.pdfLinguaFeedback = {
            submitFeedbackForm,
            prefillUserFields,
            validateFeedbackPayload,
            formatBackendFeedbackError,
            getAuthToken,
            getAuthUser,
            clearFeedbackAlert,
            isSubmitting: () => isSubmittingFeedback,
        };
    }
}

/**
 * Global Modal Scroll Lock & Boundary Containment Manager
 * Ensures that whenever any modal, popup, or overlay is open:
 * 1. Background page scroll is strictly locked (html & body).
 * 2. Only the active modal's scrollable content can scroll.
 * 3. Boundary overscroll chaining is completely blocked so background never moves.
 * 4. Closing the popup unlocks page scroll immediately.
 */
function initModalScrollLock() {
    const MODAL_SELECTORS = [
        '.modal-backdrop',
        '.modal-overlay',
        '.legal-modal-overlay',
        '.avatar-crop-modal-backdrop'
    ];

    let savedScrollY = 0;
    let isLocked = false;

    function isElementVisibleModal(el) {
        if (!el || el.id === 'sidebarBackdrop') return false;
        if (el.hasAttribute('hidden')) return false;
        if (el.style && (el.style.display === 'none' || el.style.visibility === 'hidden')) return false;
        if (el.classList.contains('legal-modal-overlay')) {
            return el.classList.contains('active') || (el.style && el.style.display === 'flex');
        }
        if (typeof el.checkVisibility === 'function') {
            return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
        }
        if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
            const comp = window.getComputedStyle(el);
            if (comp.display === 'none' || comp.visibility === 'hidden' || comp.opacity === '0') {
                return false;
            }
        }
        return el.offsetWidth > 0 || el.offsetHeight > 0 || (typeof el.getClientRects === 'function' && el.getClientRects().length > 0);
    }

    function hasAnyOpenModal() {
        const candidates = document.querySelectorAll(MODAL_SELECTORS.join(', '));
        for (let i = 0; i < candidates.length; i++) {
            if (isElementVisibleModal(candidates[i])) {
                return true;
            }
        }
        return false;
    }

    function applyLock() {
        if (isLocked) return;
        isLocked = true;
        savedScrollY = window.scrollY || window.pageYOffset || 0;
        document.documentElement.classList.add('modal-open');
        document.body.classList.add('modal-open');
        document.documentElement.style.overflow = 'hidden';
        document.body.style.overflow = 'hidden';
    }

    function releaseLock() {
        if (!isLocked) return;
        isLocked = false;
        document.documentElement.classList.remove('modal-open');
        document.body.classList.remove('modal-open');
        document.documentElement.style.overflow = '';
        document.body.style.overflow = '';
        if (savedScrollY > 0) {
            window.scrollTo(0, savedScrollY);
        }
    }

    function syncScrollLock() {
        if (hasAnyOpenModal()) {
            applyLock();
        } else {
            releaseLock();
        }
    }

    function findScrollableTarget(target) {
        let el = target;
        while (el && el !== document.body && el !== document.documentElement) {
            const isModalBackdrop = el.matches && (
                el.matches('.modal-backdrop, .modal-overlay, .legal-modal-overlay, .avatar-crop-modal-backdrop')
            );

            if (isModalBackdrop && (el.classList.contains('modal-backdrop') || el.classList.contains('legal-modal-overlay') || el.classList.contains('modal-overlay'))) {
                return null;
            }

            if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
                const style = window.getComputedStyle(el);
                const overflowY = style.overflowY;
                if (
                    (overflowY === 'auto' || overflowY === 'scroll') &&
                    el.scrollHeight > el.clientHeight
                ) {
                    return el;
                }
            }

            el = el.parentElement;
        }
        return null;
    }

    function handleWheel(e) {
        if (!isLocked) return;

        const scrollable = findScrollableTarget(e.target);
        if (!scrollable) {
            e.preventDefault();
            return;
        }

        const delta = e.deltaY;
        const atTop = scrollable.scrollTop <= 0 && delta < 0;
        const atBottom =
            scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1 &&
            delta > 0;

        if (atTop || atBottom) {
            e.preventDefault();
        }
    }

    let touchStartY = 0;
    window.addEventListener('touchstart', (e) => {
        if (e.touches && e.touches[0]) {
            touchStartY = e.touches[0].clientY;
        }
    }, { passive: true });

    function handleTouchMove(e) {
        if (!isLocked) return;

        const scrollable = findScrollableTarget(e.target);
        if (!scrollable) {
            e.preventDefault();
            return;
        }

        if (e.touches && e.touches[0]) {
            const currentY = e.touches[0].clientY;
            const delta = touchStartY - currentY;
            const atTop = scrollable.scrollTop <= 0 && delta < 0;
            const atBottom =
                scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1 &&
                delta > 0;

            if (atTop || atBottom) {
                e.preventDefault();
            }
        }
    }

    function handleKeyDown(e) {
        if (!isLocked) return;
        const scrollKeys = ['Space', 'PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown'];
        if (!scrollKeys.includes(e.code) && !scrollKeys.includes(e.key)) return;

        const active = document.activeElement;
        const isInput =
            active &&
            (active.tagName === 'INPUT' ||
                active.tagName === 'TEXTAREA' ||
                active.tagName === 'SELECT' ||
                active.isContentEditable);
        if (isInput) return;

        const scrollable = findScrollableTarget(active || e.target);
        if (!scrollable) {
            e.preventDefault();
        }
    }

    window.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('keydown', handleKeyDown, { passive: false });

    if (typeof MutationObserver !== 'undefined' && document.body) {
        const observer = new MutationObserver(() => {
            syncScrollLock();
        });
        observer.observe(document.body, {
            attributes: true,
            attributeFilter: ['style', 'hidden', 'class', 'aria-hidden'],
            subtree: true
        });
    }

    window.PDFLinguaModalManager = {
        sync: syncScrollLock,
        lock: applyLock,
        unlock: releaseLock,
        isOpen: hasAnyOpenModal
    };

    syncScrollLock();
}
