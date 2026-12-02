const API_BASE_ROOT = (typeof window !== 'undefined' && window.__API_BASE_URL__)
  ? window.__API_BASE_URL__
  : ((typeof window !== 'undefined' && window.location && (window.location.protocol === 'file:' || (window.location.port && window.location.port !== '8000')))
    ? 'http://127.0.0.1:8000'
    : '');
const API_BASE_URL = `${API_BASE_ROOT}/api/process`;
const WORKSPACE_DOC_STORAGE_KEY = 'pdfl_workspace_doc_data';
const ACTIVE_JOB_STORAGE_KEY = 'pdfl_active_job_id';
const BG_MINIMIZED_STORAGE_KEY = 'pdfl_bg_minimized';
const ACTIVE_VIEW_STORAGE_KEY = 'pdfl_active_view';
const PENDING_TOAST_STORAGE_KEY = 'pdfl_pending_toast';
const VIEW_MODE_STORAGE_KEY = 'pdfl_workspace_view_mode';
const PAGE_VIEW_MODE_STORAGE_KEY = 'pdfl_workspace_page_mode';
const PAGE_CURRENT_NUM_STORAGE_KEY = 'pdfl_workspace_current_page';
const GUEST_PAGES_STORAGE_KEY = 'pdfl_guest_page_translations';

function t(key, fallback = '', params = null) {
  if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function') {
    const val = window.i18n.t(key, params);
    if (val && val !== key) return val;
  }
  let res = fallback || key;
  if (params && typeof params === 'object') {
    Object.keys(params).forEach((p) => {
      res = res.replace(new RegExp(`\\{${p}\\}`, 'g'), params[p]);
    });
  }
  return res;
}

function isEnLanguage() {
  if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.getLanguage === 'function') {
    return window.i18n.getLanguage() === 'en';
  }
  return false;
}

let currentDocData = null;
let currentViewMode = 'split';
let currentSplitMobileTab = 'pdf';
let currentPageViewMode = 'all';
let currentTranslationPageNum = null;
let pageTranslationDrafts = {};
let syncingPreviewTargetPage = null;
let isPageActionBusy = false;
let pageTranslationListenersInitialized = false;
let retranslateRequestSeq = 0;
let activeRetranslateController = null;
let isRetranslatingDocument = false;

function cancelPendingRetranslate() {
  retranslateRequestSeq += 1;
  if (activeRetranslateController && typeof activeRetranslateController.abort === 'function') {
    try {
      activeRetranslateController.abort();
    } catch (_e) {}
  }
  activeRetranslateController = null;
  isRetranslatingDocument = false;
}

/**
 * Switch workspace view modes:
 * - 'text': Text only (original text pane & translated text pane side-by-side)
 * - 'pdf': Full-width PDF canvas preview only
 * - 'split': Dual view (PDF preview on left, translated text pane on right; tabbed on mobile)
 */
function setViewMode(mode) {
  const validModes = ['text', 'pdf', 'split'];
  const targetMode = validModes.includes(mode) ? mode : 'split';
  currentViewMode = targetMode;

  const wrapper = document.getElementById('workspaceViewsWrapper');
  if (wrapper) {
    wrapper.classList.remove('view-mode-text', 'view-mode-pdf', 'view-mode-split');
    wrapper.classList.add(`view-mode-${targetMode}`);
    wrapper.setAttribute('data-view-mode', targetMode);
  }

  const modeButtons = [
    { id: 'btnViewModeText', mode: 'text' },
    { id: 'btnViewModePdf', mode: 'pdf' },
    { id: 'btnViewModeSplit', mode: 'split' },
  ];

  modeButtons.forEach((btnConfig) => {
    const btn = document.getElementById(btnConfig.id);
    if (btn) {
      const isActive = btnConfig.mode === targetMode;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }
  });

  const store = getWorkspaceSessionStorage();
  if (store) {
    try {
      store.setItem(VIEW_MODE_STORAGE_KEY, targetMode);
    } catch (_e) { }
  }

  if ((targetMode === 'split' || targetMode === 'pdf') && typeof window !== 'undefined' && window.pdfLinguaPreview) {
    setTimeout(() => {
      if (typeof window.pdfLinguaPreview.zoomFit === 'function') {
        window.pdfLinguaPreview.zoomFit();
      }
    }, 60);
  }
}

/**
 * Switch mobile/tablet tab in split mode (<= 1024px):
 * - 'pdf': Displays PDF Preview
 * - 'translated': Displays Translated text pane
 */
function setSplitMobileTab(tab) {
  const validTabs = ['pdf', 'translated'];
  const targetTab = validTabs.includes(tab) ? tab : 'pdf';
  currentSplitMobileTab = targetTab;

  const wrapper = document.getElementById('workspaceViewsWrapper');
  if (wrapper) {
    wrapper.setAttribute('data-split-tab', targetTab);
  }

  const btnPdf = document.getElementById('btnSplitTabPdf');
  const btnTranslated = document.getElementById('btnSplitTabTranslated');

  if (btnPdf) {
    const isPdf = targetTab === 'pdf';
    btnPdf.classList.toggle('active', isPdf);
    btnPdf.setAttribute('aria-selected', isPdf ? 'true' : 'false');
  }
  if (btnTranslated) {
    const isTrans = targetTab === 'translated';
    btnTranslated.classList.toggle('active', isTrans);
    btnTranslated.setAttribute('aria-selected', isTrans ? 'true' : 'false');
  }

  if (targetTab === 'pdf' && typeof window !== 'undefined' && window.pdfLinguaPreview) {
    setTimeout(() => {
      if (typeof window.pdfLinguaPreview.zoomFit === 'function') {
        window.pdfLinguaPreview.zoomFit();
      }
    }, 60);
  }
}

/**
 * Display error message inside PDF Preview container
 */
function showPreviewErrorState(msg) {
  const errorEl = document.getElementById('pdfPreviewError');
  const errorMsgEl = document.getElementById('pdfPreviewErrorMsg');
  const canvasWrap = document.getElementById('pdfCanvasWrap');
  if (errorEl) errorEl.style.display = 'flex';
  if (errorMsgEl) errorMsgEl.textContent = msg || (isEnLanguage() ? 'Unable to display PDF preview.' : 'Không thể hiển thị bản xem trước tệp PDF.');
  if (canvasWrap) canvasWrap.style.opacity = '1';
}

/**
 * Authenticated PDF stream fetch for History records
 * Requests GET /api/documents/{document_id}/file with Authorization Bearer header.
 */
async function fetchDocumentPreview(documentId, filename) {
  if (!documentId) return;

  const previewContainer = document.getElementById('pdfPreviewContainer');
  if (previewContainer) {
    previewContainer.style.display = 'block';
  }

  const loadingEl = document.getElementById('pdfPreviewLoading');
  const errorEl = document.getElementById('pdfPreviewError');
  const canvasWrap = document.getElementById('pdfCanvasWrap');
  if (loadingEl) {
    loadingEl.style.display = 'flex';
    const textEl = loadingEl.querySelector('.preview-loading-text');
    if (textEl) textEl.textContent = isEnLanguage() ? 'Loading PDF preview from server...' : 'Đang tải tệp PDF xem trước từ máy chủ...';
  }
  if (errorEl) errorEl.style.display = 'none';
  if (canvasWrap) canvasWrap.style.opacity = '0.5';

  const authHeaders = getAuthHeaders();
  const rootBase = (typeof API_BASE_ROOT !== 'undefined')
    ? API_BASE_ROOT
    : ((typeof API_BASE_URL === 'string')
      ? API_BASE_URL.replace(/\/api\/process\/?$/, '').replace(/\/process\/?$/, '')
      : '');
  const fileUrl = `${rootBase}/api/documents/${encodeURIComponent(documentId)}/file`;

  try {
    const response = await fetch(fileUrl, {
      method: 'GET',
      headers: authHeaders,
    });

    if (response.status === 200) {
      const blob = await response.blob();
      try {
        Object.defineProperty(blob, 'name', {
          value: filename || 'tai_lieu.pdf',
          writable: true,
          configurable: true,
        });
      } catch (_e) {
        blob.name = filename || 'tai_lieu.pdf';
      }

      if (typeof window !== 'undefined' && window.pdfLinguaPreview && typeof window.pdfLinguaPreview.loadPdfPreview === 'function') {
        await window.pdfLinguaPreview.loadPdfPreview(blob);
      }
    } else if (response.status === 401) {
      let errData = null;
      try {
        errData = await response.json();
      } catch (_e) { }
      handleAuthError(errData);
      showPreviewErrorState((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('toast_preview_auth_expired') : 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để xem trước PDF.');
    } else if (response.status === 403) {
      showToast((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('toast_preview_forbidden') : 'Bạn không có quyền xem trước tài liệu này.', 'error');
      showPreviewErrorState((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('preview_error_forbidden') : 'Bạn không có quyền truy cập tệp PDF này.');
    } else if (response.status === 404) {
      showToast((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('toast_preview_not_found') : 'Không tìm thấy tệp PDF gốc trên hệ thống.', 'error');
      showPreviewErrorState((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('preview_error_not_found') : 'Tệp tin PDF không tồn tại trên hệ thống lưu trữ.');
    } else {
      showToast((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('toast_preview_load_failed') : 'Không thể tải tệp PDF xem trước.', 'error');
      showPreviewErrorState((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('preview_error_load_failed') : 'Đã xảy ra lỗi khi tải tệp tin PDF.');
    }
  } catch (err) {
    console.error('[PDFPreview] Fetch preview failed:', err);
    showToast((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('toast_preview_conn_error') : 'Lỗi kết nối khi tải bản xem trước PDF.', 'error');
    showPreviewErrorState((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('preview_error_conn_error') : 'Lỗi kết nối khi tải bản xem trước.');
  } finally {
    if (loadingEl) loadingEl.style.display = 'none';
    if (canvasWrap) canvasWrap.style.opacity = '1';
  }
}

/* ==========================================================================
   Page Selection UI & Quick Chips
   ========================================================================== */
function initPageSelection() {
  const radioAll = document.getElementById('radioPageModeAll');
  const radioCustom = document.getElementById('radioPageModeCustom');
  const labelAll = document.getElementById('labelPageModeAll');
  const labelCustom = document.getElementById('labelPageModeCustom');
  const wrap = document.getElementById('pageRangeCustomWrap');
  const input = document.getElementById('inputPageRange');
  const chips = document.querySelectorAll ? document.querySelectorAll('.quick-chip') : [];

  if (!radioAll && !radioCustom && !input) {
    return;
  }

  const handleModeChange = (mode) => {
    if (mode === 'all') {
      if (radioAll) radioAll.checked = true;
      if (radioCustom) radioCustom.checked = false;
      if (labelAll) labelAll.classList.add('active');
      if (labelCustom) labelCustom.classList.remove('active');
      if (wrap) wrap.style.display = 'none';
      if (input) input.classList.remove('input-error');
    } else {
      if (radioCustom) radioCustom.checked = true;
      if (radioAll) radioAll.checked = false;
      if (labelCustom) labelCustom.classList.add('active');
      if (labelAll) labelAll.classList.remove('active');
      if (wrap) wrap.style.display = 'block';
      if (input) {
        input.focus();
      }
    }
  };

  if (radioAll) {
    radioAll.addEventListener('change', () => {
      if (radioAll.checked) handleModeChange('all');
    });
  }
  if (labelAll) {
    labelAll.addEventListener('click', (e) => {
      if (e.target !== radioAll) {
        handleModeChange('all');
      }
    });
  }

  if (radioCustom) {
    radioCustom.addEventListener('change', () => {
      if (radioCustom.checked) handleModeChange('custom');
    });
  }
  if (labelCustom) {
    labelCustom.addEventListener('click', (e) => {
      if (e.target !== radioCustom) {
        handleModeChange('custom');
      }
    });
  }

  const updateChipsActiveState = (currentVal) => {
    const trimmed = (currentVal || '').trim();
    if (chips && typeof chips.forEach === 'function') {
      chips.forEach((chip) => {
        const range = chip.getAttribute('data-range') || '';
        if (trimmed && range === trimmed) {
          chip.classList.add('active');
        } else {
          chip.classList.remove('active');
        }
      });
    }
  };

  if (chips && typeof chips.forEach === 'function') {
    chips.forEach((chip) => {
      chip.addEventListener('click', (e) => {
        e.preventDefault();
        const range = chip.getAttribute('data-range') || '';
        if (input) {
          input.value = range;
          input.classList.remove('input-error');
          input.focus();
        }
        updateChipsActiveState(range);
      });
    });
  }

  if (input) {
    input.addEventListener('input', () => {
      input.classList.remove('input-error');
      updateChipsActiveState(input.value);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const btnProcessPdf = document.getElementById('btnProcessPdf');
        if (btnProcessPdf && !btnProcessPdf.disabled) {
          btnProcessPdf.click();
        }
      }
    });
  }
}

function getSelectedPageMode() {
  const radioCustom = document.getElementById('radioPageModeCustom');
  if (radioCustom && radioCustom.checked) {
    return 'custom';
  }
  return 'all';
}

function setPageSelectionMode(mode) {
  const radioAll = document.getElementById('radioPageModeAll');
  const radioCustom = document.getElementById('radioPageModeCustom');
  const labelAll = document.getElementById('labelPageModeAll');
  const labelCustom = document.getElementById('labelPageModeCustom');
  const wrap = document.getElementById('pageRangeCustomWrap');
  const input = document.getElementById('inputPageRange');

  if (mode === 'custom') {
    if (radioCustom) radioCustom.checked = true;
    if (radioAll) radioAll.checked = false;
    if (labelCustom) labelCustom.classList.add('active');
    if (labelAll) labelAll.classList.remove('active');
    if (wrap) wrap.style.display = 'block';
  } else {
    if (radioAll) radioAll.checked = true;
    if (radioCustom) radioCustom.checked = false;
    if (labelAll) labelAll.classList.add('active');
    if (labelCustom) labelCustom.classList.remove('active');
    if (wrap) wrap.style.display = 'none';
    if (input) input.classList.remove('input-error');
  }
}

function getPageSelectionValue() {
  const mode = getSelectedPageMode();
  if (mode === 'all') {
    return { mode: 'all', pages: null };
  }
  const input = document.getElementById('inputPageRange');
  const pages = input ? input.value.trim() : '';
  return { mode: 'custom', pages: pages || null };
}

function setPageRangeInput(val) {
  const input = document.getElementById('inputPageRange');
  if (input) {
    input.value = val || '';
    input.classList.remove('input-error');
  }
  const chips = document.querySelectorAll ? document.querySelectorAll('.quick-chip') : [];
  const trimmed = (val || '').trim();
  if (chips && typeof chips.forEach === 'function') {
    chips.forEach((chip) => {
      if (trimmed && chip.getAttribute('data-range') === trimmed) {
        chip.classList.add('active');
      } else {
        chip.classList.remove('active');
      }
    });
  }
}

function validatePageSelection() {
  const mode = getSelectedPageMode();
  if (mode === 'all') {
    return { valid: true, mode: 'all', pages: null };
  }

  const input = document.getElementById('inputPageRange');
  const raw = input ? input.value : '';
  const trimmed = raw.trim();

  if (!trimmed) {
    return {
      valid: false,
      mode: 'custom',
      error: (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('error_page_range_empty') : 'Vui lòng nhập số trang hoặc khoảng trang cần xử lý (ví dụ: 1-5, 8).',
    };
  }

  if (!/\d/.test(trimmed)) {
    return {
      valid: false,
      mode: 'custom',
      error: (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('error_page_range_invalid') : 'Dải trang không hợp lệ. Vui lòng nhập số trang (ví dụ: 1-5, 8).',
    };
  }

  if (!/^[\d\s,-]+$/.test(trimmed)) {
    return {
      valid: false,
      mode: 'custom',
      error: (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('error_page_range_chars') : 'Dải trang chứa ký tự không hợp lệ. Chỉ chấp nhận số, dấu phẩy và dấu gạch ngang.',
    };
  }

  return {
    valid: true,
    mode: 'custom',
    pages: trimmed,
  };
}

function resetPageSelection() {
  setPageSelectionMode('all');
  const input = document.getElementById('inputPageRange');
  if (input) {
    input.value = '';
    input.classList.remove('input-error');
  }
  const chips = document.querySelectorAll ? document.querySelectorAll('.quick-chip') : [];
  if (chips && typeof chips.forEach === 'function') {
    chips.forEach((c) => c.classList.remove('active'));
  }
}

function getWorkspaceSessionStorage() {
  try {
    if (typeof sessionStorage !== 'undefined' && sessionStorage) return sessionStorage;
    if (typeof window !== 'undefined' && window.sessionStorage) return window.sessionStorage;
  } catch (_e) { }
  return null;
}

function saveWorkspaceDocToStorage(docData) {
  const store = getWorkspaceSessionStorage();
  if (!store) return;
  try {
    if (docData) {
      store.setItem(WORKSPACE_DOC_STORAGE_KEY, JSON.stringify(docData));
    } else {
      store.removeItem(WORKSPACE_DOC_STORAGE_KEY);
    }
  } catch (_e) { }
}

function clearActiveJobFromStorage() {
  const store = getWorkspaceSessionStorage();
  if (!store) return;
  try {
    const existingJobId = store.getItem(ACTIVE_JOB_STORAGE_KEY) || currentActiveJobId;
    store.removeItem(ACTIVE_JOB_STORAGE_KEY);
    store.removeItem(BG_MINIMIZED_STORAGE_KEY);
    if (existingJobId) {
      store.removeItem('pdfl_guest_token_' + existingJobId);
    }
  } catch (_e) { }
}

document.addEventListener('DOMContentLoaded', () => {
  initWorkspace();
});

function initWorkspace() {
  const btnProcessPdf = document.getElementById('btnProcessPdf');
  const btnRetranslate = document.getElementById('btnRetranslate');
  const targetLangSelect = document.getElementById('targetLangSelect');
  const btnCopyOriginal = document.getElementById('btnCopyOriginal');
  const btnCopyTranslated = document.getElementById('btnCopyTranslated');
  const btnDownloadMenu = document.getElementById('btnDownloadMenu');
  const downloadDropdown = document.getElementById('downloadDropdown');
  const btnAiSummarize = document.getElementById('btnAiSummarize');
  const btnAiCopilot = document.getElementById('btnAiCopilot');
  const btnMoreActionsMenu = document.getElementById('btnMoreActionsMenu');
  const moreActionsDropdown = document.getElementById('moreActionsDropdown');
  const btnCopyAllTranslatedText = document.getElementById('btnCopyAllTranslatedText');
  const btnResetWorkspaceSession = document.getElementById('btnResetWorkspaceSession');
  const btnDownloadTxt = document.getElementById('btnDownloadTxt');
  const btnDownloadPdf = document.getElementById('btnDownloadPdf');
  const btnNewFile = document.getElementById('btnNewFile');

  function syncWorkspaceAiRoles(user) {
    let currentUser = user;
    if (currentUser === undefined) {
      try {
        const raw = localStorage.getItem('pdfl_user') || sessionStorage.getItem('pdfl_user');
        if (raw) currentUser = JSON.parse(raw);
      } catch (_e) { }
    }
    const role = currentUser ? String(currentUser.role || 'free').trim().toLowerCase() : 'guest';
    const isPro = role === 'pro' || role === 'ultra' || role === 'admin';
    if (btnAiSummarize) {
      if (isPro) btnAiSummarize.classList.remove('is-dimmed');
      else btnAiSummarize.classList.add('is-dimmed');
    }
    if (btnAiCopilot) {
      if (isPro) btnAiCopilot.classList.remove('is-dimmed');
      else btnAiCopilot.classList.add('is-dimmed');
    }
  }

  syncWorkspaceAiRoles();
  window.addEventListener('pdfl:auth-change', (e) => {
    syncWorkspaceAiRoles(e.detail ? e.detail.user : null);
  });

  document.addEventListener('languageChanged', () => {
    updateCounters();
    if (currentDocData) {
      const docPages = document.getElementById('docPagesDisplay');
      const docType = document.getElementById('docTypeDisplay');
      const pageUnit = t('docs_unit_page', ' trang');
      if (docPages) docPages.textContent = `${currentDocData.page_count || 1}${pageUnit}`;
      if (docType) {
        if (currentDocData.is_ocr_used) {
          docType.textContent = isEnLanguage() ? 'OCR Scan' : 'Quét OCR';
        } else {
          docType.textContent = isEnLanguage() ? 'Digital PDF' : 'PDF Số';
        }
      }
    }
    const btnRetranslateSpan = document.querySelector('#btnRetranslate span');
    if (btnRetranslateSpan) {
      btnRetranslateSpan.textContent = t('workspace_btn_retranslate', 'Dịch lại');
    }
    const btnCancelSpan = document.querySelector('#btnCancelJob span');
    if (btnCancelSpan && btnCancelSpan.textContent !== 'Đang hủy...' && btnCancelSpan.textContent !== 'Cancelling...') {
      btnCancelSpan.textContent = t('workspace_cancel_task', 'Hủy tác vụ');
    }
  });

  if (btnProcessPdf) {
    btnProcessPdf.addEventListener('click', handleProcessPdf);
  }

  if (btnRetranslate) {
    btnRetranslate.addEventListener('click', handleRetranslate);
  }

  if (targetLangSelect) {
    targetLangSelect.addEventListener('change', () => {
      if (currentDocData) {
        handleRetranslate();
      }
    });
  }

  if (btnCopyOriginal) {
    btnCopyOriginal.addEventListener('click', () => {
      const text = getOriginalContent();
      copyText(text, btnCopyOriginal);
    });
  }

  if (btnCopyTranslated) {
    btnCopyTranslated.addEventListener('click', () => {
      const text = getTranslatedContent();
      copyText(text, btnCopyTranslated);
    });
  }

  function closeAllWorkspaceDropdowns() {
    if (downloadDropdown) downloadDropdown.classList.remove('show');
    if (moreActionsDropdown) moreActionsDropdown.classList.remove('show');
    if (btnDownloadMenu) btnDownloadMenu.setAttribute('aria-expanded', 'false');
    if (btnMoreActionsMenu) btnMoreActionsMenu.setAttribute('aria-expanded', 'false');
  }

  if (btnDownloadMenu && downloadDropdown) {
    btnDownloadMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      const isShown = downloadDropdown.classList.contains('show');
      closeAllWorkspaceDropdowns();
      if (!isShown) {
        updateExportUIState();
        downloadDropdown.classList.add('show');
        btnDownloadMenu.setAttribute('aria-expanded', 'true');
      }
    });
  }

  if (btnAiSummarize) {
    btnAiSummarize.addEventListener('click', () => {
      closeAllWorkspaceDropdowns();
    });
  }

  if (btnAiCopilot) {
    btnAiCopilot.addEventListener('click', () => {
      closeAllWorkspaceDropdowns();
    });
  }

  if (btnMoreActionsMenu && moreActionsDropdown) {
    btnMoreActionsMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      const isShown = moreActionsDropdown.classList.contains('show');
      closeAllWorkspaceDropdowns();
      if (!isShown) {
        moreActionsDropdown.classList.add('show');
        btnMoreActionsMenu.setAttribute('aria-expanded', 'true');
      }
    });

    if (btnCopyAllTranslatedText) {
      btnCopyAllTranslatedText.addEventListener('click', () => {
        closeAllWorkspaceDropdowns();
        const editorTranslated = document.getElementById('editorTranslated');
        const text = editorTranslated ? (editorTranslated.innerText || editorTranslated.value || '') : '';
        if (!text.trim()) {
          showToast((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('toast_copy_translation_empty') : 'Chưa có nội dung bản dịch để sao chép!', 'error');
          return;
        }
        navigator.clipboard.writeText(text.trim()).then(() => {
          showToast((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('toast_copy_translation_success') : 'Đã sao chép toàn bộ bản dịch vào bộ nhớ tạm!', 'success');
        }).catch(() => {
          showToast((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('toast_copy_text_failed') : 'Không thể sao chép văn bản.', 'error');
        });
      });
    }

    if (btnResetWorkspaceSession) {
      btnResetWorkspaceSession.addEventListener('click', () => {
        closeAllWorkspaceDropdowns();
        resetToUpload();
      });
    }
  }

  document.addEventListener('click', (e) => {
    if (
      (!downloadDropdown || !downloadDropdown.contains(e.target)) &&
      (!moreActionsDropdown || !moreActionsDropdown.contains(e.target)) &&
      e.target !== btnDownloadMenu &&
      e.target !== btnMoreActionsMenu
    ) {
      closeAllWorkspaceDropdowns();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllWorkspaceDropdowns();
    }
  });

  // Multi-target Export Listeners
  const exportBtnConfigs = [
    { id: 'btnDownloadTxt', format: 'txt', type: 'translated' },
    { id: 'btnDownloadPdf', format: 'pdf', type: 'translated' },
    { id: 'btnDownloadDocx', format: 'docx', type: 'translated' },
    { id: 'btnDownloadOriginalTxt', format: 'txt', type: 'original' },
    { id: 'btnDownloadOriginalPdf', format: 'pdf', type: 'original' },
    { id: 'btnDownloadOriginalDocx', format: 'docx', type: 'original' },
    { id: 'btnDownloadBilingualTxt', format: 'txt', type: 'bilingual' },
    { id: 'btnDownloadBilingualPdf', format: 'pdf', type: 'bilingual' },
    { id: 'btnDownloadBilingualDocx', format: 'docx', type: 'bilingual' },
    { id: 'btnDownloadSummaryTxt', format: 'txt', type: 'summary' },
    { id: 'btnDownloadSummaryPdf', format: 'pdf', type: 'summary' },
    { id: 'btnDownloadSummaryDocx', format: 'docx', type: 'summary' },
  ];

  exportBtnConfigs.forEach(({ id, format, type }) => {
    const btn = document.getElementById(id);
    if (btn) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        return triggerDownload(format, type);
      });
    }
  });

  // View Mode Switcher Listeners
  const btnViewModeText = document.getElementById('btnViewModeText');
  const btnViewModePdf = document.getElementById('btnViewModePdf');
  const btnViewModeSplit = document.getElementById('btnViewModeSplit');
  const btnSplitTabPdf = document.getElementById('btnSplitTabPdf');
  const btnSplitTabTranslated = document.getElementById('btnSplitTabTranslated');

  if (btnViewModeText) {
    btnViewModeText.addEventListener('click', () => setViewMode('text'));
  }
  if (btnViewModePdf) {
    btnViewModePdf.addEventListener('click', () => setViewMode('pdf'));
  }
  if (btnViewModeSplit) {
    btnViewModeSplit.addEventListener('click', () => setViewMode('split'));
  }

  if (btnSplitTabPdf) {
    btnSplitTabPdf.addEventListener('click', () => setSplitMobileTab('pdf'));
  }
  if (btnSplitTabTranslated) {
    btnSplitTabTranslated.addEventListener('click', () => setSplitMobileTab('translated'));
  }

  // Page Selection UI & Quick Chips
  initPageSelection();
  initPageTranslationControls();
  // Background Job Controls & Floating Mini-Widget
  initBackgroundJobControls();

  updateExportUIState();

  if (btnNewFile) {
    btnNewFile.addEventListener('click', resetToUpload);
  }

  const paneOriginal = document.getElementById('paneOriginal');
  const paneTranslated = document.getElementById('paneTranslated');

  if (paneOriginal && paneTranslated) {
    let isSyncingLeft = false;
    let isSyncingRight = false;

    paneOriginal.addEventListener('scroll', () => {
      if (!isSyncingLeft) {
        isSyncingRight = true;
        const maxScroll = paneOriginal.scrollHeight - paneOriginal.clientHeight;
        if (maxScroll > 0) {
          const ratio = paneOriginal.scrollTop / maxScroll;
          paneTranslated.scrollTop = ratio * (paneTranslated.scrollHeight - paneTranslated.clientHeight);
        }
      }
      isSyncingLeft = false;
    });

    paneTranslated.addEventListener('scroll', () => {
      if (!isSyncingRight) {
        isSyncingLeft = true;
        const maxScroll = paneTranslated.scrollHeight - paneTranslated.clientHeight;
        if (maxScroll > 0) {
          const ratio = paneTranslated.scrollTop / maxScroll;
          paneOriginal.scrollTop = ratio * (paneOriginal.scrollHeight - paneOriginal.clientHeight);
        }
      }
      isSyncingRight = false;
    });

    paneOriginal.addEventListener('input', () => {
      const latestOrig = readPaneText(paneOriginal);
      if (currentDocData) {
        if (currentPageViewMode === 'page' && Array.isArray(currentDocData.pages) && currentDocData.pages.length > 0) {
          const entry = getCurrentPageEntry();
          if (entry) {
            entry.original_text = latestOrig;
            const synced = rebuildAggregateDocumentText(currentDocData.pages);
            currentDocData.original_text = synced.original_text;
            saveWorkspaceDocToStorage(currentDocData);
          }
        } else {
          currentDocData.original_text = latestOrig;
          saveWorkspaceDocToStorage(currentDocData);
        }
      }
      updateCounters();
      updateExportUIState();
    });

    paneTranslated.addEventListener('input', () => {
      const latestTrans = readPaneText(paneTranslated);
      if (currentDocData) {
        if (currentPageViewMode === 'page' && Array.isArray(currentDocData.pages) && currentDocData.pages.length > 0 && currentTranslationPageNum !== null) {
          pageTranslationDrafts[currentTranslationPageNum] = latestTrans;
          updatePageStatusBadge('unsaved');
          updateSaveButtonDirtyState();
        } else {
          currentDocData.translated_text = latestTrans;
          saveWorkspaceDocToStorage(currentDocData);
        }
      }
      updateCounters();
      updateExportUIState();
    });
  }

  // Restore workspace state or in-flight job if page reloaded (e.g., Live Server reload on storage write)
  const store = getWorkspaceSessionStorage();
  if (store) {
    try {
      const savedDocRaw = store.getItem(WORKSPACE_DOC_STORAGE_KEY);
      if (savedDocRaw && !currentDocData) {
        currentDocData = JSON.parse(savedDocRaw);
      }
    } catch (_e) { }

    try {
      const savedJobId = store.getItem(ACTIVE_JOB_STORAGE_KEY);
      const activeView = store.getItem(ACTIVE_VIEW_STORAGE_KEY);
      if (savedJobId) {
        recoverActiveJob(savedJobId);
      } else if (currentDocData && activeView === 'workspace') {
        renderWorkspace(currentDocData);
        const pendingToastRaw = store.getItem(PENDING_TOAST_STORAGE_KEY);
        if (pendingToastRaw) {
          store.removeItem(PENDING_TOAST_STORAGE_KEY);
          const pendingToast = JSON.parse(pendingToastRaw);
          if (pendingToast && pendingToast.msg && Date.now() - (pendingToast.ts || 0) < 5000) {
            showToast(pendingToast.msg, pendingToast.type || 'success');
          }
        }
      }
    } catch (_e) { }
  }
}

/**
 * Helper to construct authentication headers safely.
 * Returns { 'Authorization': 'Bearer <token>' } if a valid non-empty token exists;
 * otherwise returns an empty object {} for Guests. Never sends 'Bearer null' or 'Bearer undefined'.
 */
function getAuthHeaders() {
  const headers = {};
  let token = null;

  try {
    if (typeof window !== 'undefined' && window.pdfLinguaAuth && typeof window.pdfLinguaAuth.getStoredToken === 'function') {
      token = window.pdfLinguaAuth.getStoredToken();
    } else if (typeof localStorage !== 'undefined' && localStorage) {
      token = localStorage.getItem('pdfl_token');
    }
    if (!token && typeof sessionStorage !== 'undefined' && sessionStorage) {
      token = sessionStorage.getItem('pdfl_token');
    }
  } catch (e) {
    token = null;
  }

  if (typeof token === 'string') {
    const trimmed = token.trim();
    if (trimmed && trimmed !== 'null' && trimmed !== 'undefined') {
      headers['Authorization'] = `Bearer ${trimmed}`;
    }
  }

  return headers;
}

let activeEventSource = null;
let activePollTimer = null;
let currentActiveJobId = null;
let currentJobFileName = null;
let activeUploadAbortController = null;
let isUploadCancelRequested = false;
let isSingleUploadInFlight = false;
let isSyncingActiveJobOnVisible = false;
let backgroundJobVisibilityInitialized = false;

function getUploadLockManager() {
  if (typeof window !== 'undefined' && window.pdfLinguaUploadLock) {
    return window.pdfLinguaUploadLock;
  }
  return null;
}

function acquireSingleUploadLock(meta) {
  const lockMgr = getUploadLockManager();
  if (lockMgr && typeof lockMgr.acquireLock === 'function') {
    lockMgr.acquireLock('single', meta);
  }
}

function releaseSingleUploadLock() {
  isSingleUploadInFlight = false;
  const lockMgr = getUploadLockManager();
  if (lockMgr && typeof lockMgr.releaseLock === 'function') {
    lockMgr.releaseLock('single');
  }
}

function canMinimizeProgressModal() {
  if (isSingleUploadInFlight && !currentActiveJobId) {
    return false;
  }
  return Boolean(currentActiveJobId || activeEventSource || activePollTimer);
}

function syncProgressModalMinimizeState() {
  const shouldDisable = Boolean(isSingleUploadInFlight && !currentActiveJobId);
  const btnMinimize = document.getElementById('btnMinimizeProgress');
  const btnClose = document.getElementById('btnCloseProgressModal');
  if (btnMinimize) btnMinimize.disabled = shouldDisable;
  if (btnClose) btnClose.disabled = shouldDisable;
}

function cleanupProgressTracking() {
  if (activeEventSource) {
    try {
      activeEventSource.close();
    } catch (e) { }
    activeEventSource = null;
  }
  if (activePollTimer) {
    clearInterval(activePollTimer);
    activePollTimer = null;
  }
}

/**
 * Handle HTTP 401 Unauthorized errors from process endpoints.
 * Clears stored token/session, resets header to Guest state and updates upload limits,
 * but NEVER silently retries the request without authentication.
 */
function handleAuthError(result) {
  showProgressModal(false);
  try {
    if (typeof window !== 'undefined' && window.pdfLinguaAuth) {
      if (typeof window.pdfLinguaAuth.clearStoredSession === 'function') {
        window.pdfLinguaAuth.clearStoredSession();
      }
      if (typeof window.pdfLinguaAuth.updateHeaderAuthState === 'function') {
        window.pdfLinguaAuth.updateHeaderAuthState(null);
      }
    }
    if (typeof updateUploadLimitsUI === 'function') {
      updateUploadLimitsUI(null);
    }
  } catch (e) { }

  const msg = (result && (result.message || result.detail))
    ? (result.message || result.detail)
    : 'Phiên đăng nhập đã hết hạn hoặc cần đăng nhập lại.';
  showToast(msg, 'error');
}

// Tập hợp lưu trữ các Job ID đã hoàn tất để ngăn chặn kích hoạt Toast và Event trùng lặp
const completedJobIds = new Set();

/**
 * Kiểm tra xem người dùng hiện tại có đang xem một phân hệ khác ngoài Workspace/Home không.
 * Ví dụ: Lịch sử xử lý (History), Danh sách tài liệu (Documents), Quản trị (Admin), Bảng giá (Pricing).
 */
function checkIsOtherViewActive() {
  const historySection = document.getElementById('historySection');
  if (historySection && historySection.style.display !== 'none') return true;

  const documentsSection = document.getElementById('documentsSection');
  if (documentsSection && documentsSection.style.display !== 'none') return true;

  const adminSection = document.getElementById('adminSection');
  if (adminSection && adminSection.style.display !== 'none') return true;

  const pricingSection = document.getElementById('pricingSection');
  if (pricingSection && pricingSection.style.display !== 'none') return true;

  const store = getWorkspaceSessionStorage();
  if (store) {
    try {
      const activeView = store.getItem(ACTIVE_VIEW_STORAGE_KEY);
      if (activeView === 'history' || activeView === 'documents' || activeView === 'admin' || activeView === 'pricing') {
        return true;
      }
    } catch (_e) { }
  }

  return false;
}

/**
 * Phát sự kiện toàn cục pdfl:job-completed và hiển thị Toast hoàn tất kèm hành động "Xem ngay".
 * Ngăn chặn kích hoạt sự kiện và Toast trùng lặp cho cùng một job.
 */
function notifyJobCompleted(jobData) {
  if (!jobData) return;
  const jobId = jobData.job_id || currentActiveJobId;

  // Ngăn chặn thông báo trùng lặp cho cùng một job
  if (jobId && completedJobIds.has(jobId)) {
    return;
  }
  if (jobId) {
    completedJobIds.add(jobId);
  }

  const filename = jobData.filename
    || currentJobFileName
    || (jobData.result && (jobData.result.filename || jobData.result.original_filename))
    || 'tài liệu';

  const docResult = jobData.result || currentDocData;
  const docId = (docResult && docResult.document_id) || jobData.document_id || null;

  // 1. Kích hoạt sự kiện toàn cục pdfl:job-completed
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent('pdfl:job-completed', {
        detail: {
          job_id: jobId,
          filename: filename,
          result: docResult,
          document_id: docId,
          status: 'COMPLETED',
        },
      }));
    } catch (_e) { }

    // Kích hoạt đồng thời pdfl:document-processed để tương thích với các module cũ
    if (docResult) {
      try {
        window.dispatchEvent(new CustomEvent('pdfl:document-processed', {
          detail: { document: docResult },
        }));
      } catch (_e) { }
    }
  }

  // 2. Cập nhật danh sách Tài liệu gần đây trên Sidebar
  if (typeof window !== 'undefined' && window.PDFLinguaSidebar && typeof window.PDFLinguaSidebar.fetchRecentDocuments === 'function') {
    try {
      window.PDFLinguaSidebar.fetchRecentDocuments();
    } catch (_e) { }
  }

  // 3. Hiển thị Toast thông báo với hành động "Xem ngay"
  const isOtherViewActive = checkIsOtherViewActive();
  const toastMessage = `🎉 ${(window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('toast_process_completed', { name: filename }) : `Xử lý hoàn tất tài liệu ${filename}! Bấm để xem kết quả.`}`;

  const action = {
    text: (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('common_view_now') : 'Xem ngay',
    duration: 6500,
    onClick: () => {
      if (docResult) {
        renderWorkspace(docResult);
      }
    },
  };

  showToast(toastMessage, 'success', action);

  // Nếu người dùng KHÔNG ở view khác (đang ở home hoặc đang theo dõi tiến trình),
  // chuyển tiếp trực tiếp vào workspace sau 400ms để trải nghiệm mượt mà
  if (!isOtherViewActive && docResult) {
    setTimeout(() => {
      renderWorkspace(docResult);
    }, 400);
  }
}

/**
 * Khôi phục trạng thái Background Job sau khi reload F5 hoặc mở lại ứng dụng.
 * Xác thực trạng thái thực tế từ Backend làm nguồn chân lý duy nhất (Single Source of Truth).
 */
async function recoverActiveJob(savedJobId) {
  if (!savedJobId) return;

  const store = getWorkspaceSessionStorage();
  const btnProcessPdf = document.getElementById('btnProcessPdf');

  try {
    const authHeaders = getAuthHeaders();
    const savedGuestToken = store ? store.getItem('pdfl_guest_token_' + savedJobId) : null;
    if (savedGuestToken) {
      authHeaders['X-Guest-Token'] = savedGuestToken;
    }
    const recoverQuery = savedGuestToken ? `?guest_token=${encodeURIComponent(savedGuestToken)}` : '';
    const response = await fetch(`${API_BASE_URL}/jobs/${savedJobId}${recoverQuery}`, {
      method: 'GET',
      headers: authHeaders,
    });

    if (response.status === 404 || !response.ok) {
      // Job không tồn tại trên backend (hoặc máy chủ lỗi) -> dọn dẹp job giả tạo
      clearActiveJobFromStorage();
      cleanupProgressTracking();
      currentActiveJobId = null;
      releaseSingleUploadLock();
      syncProgressModalMinimizeState();
      showProgressModal(false);
      if (btnProcessPdf) btnProcessPdf.disabled = false;
      return;
    }

    let body = null;
    try {
      body = await response.json();
    } catch (_e) { }

    const job = body && body.data;
    if (!job || !job.status) {
      clearActiveJobFromStorage();
      cleanupProgressTracking();
      currentActiveJobId = null;
      releaseSingleUploadLock();
      syncProgressModalMinimizeState();
      showProgressModal(false);
      return;
    }

    currentActiveJobId = job.job_id || savedJobId;
    if (job.filename) {
      currentJobFileName = job.filename;
    }

    // ── XỬ LÝ THEO TRẠNG THÁI THỰC TẾ CỦA BACKEND ──
    if (job.status === 'PENDING' || job.status === 'PROCESSING') {
      isSingleUploadInFlight = false;
      acquireSingleUploadLock({
        phase: 'processing',
        jobId: currentActiveJobId,
        filename: currentJobFileName || 'Tài liệu PDF',
        recovered: true,
      });
      syncProgressModalMinimizeState();
      if (btnProcessPdf) btnProcessPdf.disabled = true;

      // Đồng bộ tên file lên widget và modal
      const bgFileNameEl = document.getElementById('bgJobFileName');
      if (bgFileNameEl && currentJobFileName) {
        bgFileNameEl.textContent = currentJobFileName;
      }

      const isMinimized = store ? store.getItem(BG_MINIMIZED_STORAGE_KEY) === 'true' : false;
      const pct = typeof job.progress_percentage === 'number' ? job.progress_percentage : 10;
      const msg = job.message || 'Đang tiếp tục xử lý tài liệu...';
      const step = typeof job.current_step === 'number' ? job.current_step : 2;

      updateProgress(pct, msg, step);

      if (isMinimized) {
        // Khôi phục dạng Floating Mini-Widget (modal ẩn)
        const modal = document.getElementById('processingModal');
        if (modal) modal.style.display = 'none';

        const widget = document.getElementById('bgJobWidget');
        if (widget) widget.style.display = 'flex';
        syncBgWidgetToastOffset();
      } else {
        // Khôi phục dạng Modal chính (widget ẩn)
        const widget = document.getElementById('bgJobWidget');
        if (widget) widget.style.display = 'none';
        syncBgWidgetToastOffset();

        const modal = document.getElementById('processingModal');
        if (modal) modal.style.display = 'flex';
      }

      // Khôi phục kết nối SSE / Polling fallback theo dõi tiến trình thực
      listenToJobProgress(currentActiveJobId, btnProcessPdf);

    } else if (job.status === 'COMPLETED') {
      // Job đã hoàn tất trước hoặc trong lúc reload F5
      clearActiveJobFromStorage();
      cleanupProgressTracking();
      currentActiveJobId = null;
      releaseSingleUploadLock();
      syncProgressModalMinimizeState();

      const modal = document.getElementById('processingModal');
      if (modal) modal.style.display = 'none';
      const widget = document.getElementById('bgJobWidget');
      if (widget) widget.style.display = 'none';

      if (job.result) {
        currentDocData = job.result;
        saveWorkspaceDocToStorage(currentDocData);
      }

      if (btnProcessPdf) btnProcessPdf.disabled = false;

      notifyJobCompleted(job);

    } else if (job.status === 'FAILED') {
      // Job thất bại trước hoặc trong lúc reload F5
      clearActiveJobFromStorage();
      cleanupProgressTracking();
      currentActiveJobId = null;
      releaseSingleUploadLock();
      syncProgressModalMinimizeState();

      const modal = document.getElementById('processingModal');
      if (modal) modal.style.display = 'none';
      const widget = document.getElementById('bgJobWidget');
      if (widget) widget.style.display = 'none';

      if (btnProcessPdf) btnProcessPdf.disabled = false;
      showToast(job.error || job.message || 'Xử lý tài liệu thất bại.', 'error');

    } else if (job.status === 'CANCELLED') {
      // Job đã bị hủy
      clearActiveJobFromStorage();
      cleanupProgressTracking();
      currentActiveJobId = null;
      releaseSingleUploadLock();
      syncProgressModalMinimizeState();

      const modal = document.getElementById('processingModal');
      if (modal) modal.style.display = 'none';
      const widget = document.getElementById('bgJobWidget');
      if (widget) widget.style.display = 'none';

      if (btnProcessPdf) btnProcessPdf.disabled = false;
      showToast(job.message || 'Tác vụ đã được hủy.', 'info');
    }

  } catch (err) {
    console.warn('Lỗi khi khôi phục background job:', err);
    if (!currentActiveJobId && !isSingleUploadInFlight) {
      releaseSingleUploadLock();
      syncProgressModalMinimizeState();
    }
  }
}

function handleActiveJobSuccess(jobData, btnProcessPdf) {
  cleanupProgressTracking();
  clearActiveJobFromStorage();
  currentActiveJobId = null;
  releaseSingleUploadLock();
  syncProgressModalMinimizeState();

  const widget = document.getElementById('bgJobWidget');
  if (widget) widget.style.display = 'none';
  syncBgWidgetToastOffset();

  currentDocData = jobData.result;
  saveWorkspaceDocToStorage(currentDocData);
  updateProgress(100, jobData.message || 'Xử lý và dịch thuật hoàn tất!', 4);

  showProgressModal(false);
  const btn = btnProcessPdf || document.getElementById('btnProcessPdf');
  if (btn) btn.disabled = false;

  notifyJobCompleted(jobData);
}

function handleActiveJobFailure(errorMsg, btnProcessPdf) {
  cleanupProgressTracking();
  clearActiveJobFromStorage();
  currentActiveJobId = null;
  releaseSingleUploadLock();
  syncProgressModalMinimizeState();

  const widget = document.getElementById('bgJobWidget');
  if (widget) widget.style.display = 'none';
  syncBgWidgetToastOffset();

  showProgressModal(false);
  const btn = btnProcessPdf || document.getElementById('btnProcessPdf');
  if (btn) btn.disabled = false;
  showToast(errorMsg || 'Xử lý tài liệu thất bại.', 'error');
  syncSidebarAfterJobEnd();
}

/**
 * Đồng bộ tức thì trạng thái Background Job khi người dùng quay lại tab sau khi ẩn tab.
 * Đảm bảo tiến trình và trạng thái hoàn tất/lỗi/hủy không bị trễ do trình duyệt throttle timer hoặc ngắt SSE.
 */
async function syncActiveJobOnVisible() {
  const jobId = currentActiveJobId;
  if (!jobId || isSyncingActiveJobOnVisible) return;

  isSyncingActiveJobOnVisible = true;
  const btnProcessPdf = document.getElementById('btnProcessPdf');
  try {
    const store = getWorkspaceSessionStorage();
    const savedGuestToken = store ? store.getItem('pdfl_guest_token_' + jobId) : null;
    const authHeaders = getAuthHeaders();
    if (savedGuestToken) {
      authHeaders['X-Guest-Token'] = savedGuestToken;
    }
    const query = savedGuestToken ? `?guest_token=${encodeURIComponent(savedGuestToken)}` : '';
    const res = await fetch(`${API_BASE_URL}/jobs/${jobId}${query}`, {
      method: 'GET',
      headers: authHeaders,
    });

    if (currentActiveJobId !== jobId) return;

    if (res.status === 404) {
      clearActiveJobFromStorage();
      cleanupProgressTracking();
      currentActiveJobId = null;
      releaseSingleUploadLock();
      syncProgressModalMinimizeState();
      showProgressModal(false);
      if (btnProcessPdf) btnProcessPdf.disabled = false;
      return;
    }
    if (!res.ok) return;

    const body = await res.json();
    if (currentActiveJobId !== jobId) return;

    const jd = body && body.data;
    if (!jd) return;

    const pct = typeof jd.progress_percentage === 'number' ? jd.progress_percentage : 0;
    const msg = jd.message || 'Đang xử lý...';
    const step = typeof jd.current_step === 'number' ? jd.current_step : 2;
    updateProgress(pct, msg, step);

    if (jd.status === 'COMPLETED') {
      handleActiveJobSuccess(jd, btnProcessPdf);
    } else if (jd.status === 'FAILED') {
      handleActiveJobFailure(jd.error || jd.message, btnProcessPdf);
    } else if (jd.status === 'CANCELLED') {
      handleJobCancelled(jd.message || 'Tác vụ đã được hủy.');
    } else {
      const hasLiveEventSource = Boolean(
        activeEventSource && !activeEventSource.closed && activeEventSource.readyState !== 2
      );
      if (!hasLiveEventSource && !activePollTimer) {
        listenToJobProgress(jobId, btnProcessPdf);
      }
    }
  } catch (_e) {
    // Giữ nguyên cơ chế theo dõi hiện tại nếu lỗi mạng tạm thời khi tab vừa hiển thị lại
  } finally {
    isSyncingActiveJobOnVisible = false;
  }
}

/**
 * Theo dõi tiến độ xử lý Background Job theo thời gian thực.
 * Sử dụng SSE (Server-Sent Events) và tự động fallback sang polling nếu SSE ngắt kết nối.
 */
function listenToJobProgress(jobId, btnProcessPdf) {
  // Ngăn kết nối SSE trùng lặp cho cùng một job đang được theo dõi
  if (activeEventSource && currentActiveJobId === jobId) {
    const isClosed = activeEventSource.closed || activeEventSource.readyState === 2;
    if (!isClosed) {
      return;
    }
  }

  cleanupProgressTracking();
  currentActiveJobId = jobId;

  if (!currentJobFileName && typeof selectedFile !== 'undefined' && selectedFile && selectedFile.name) {
    currentJobFileName = selectedFile.name;
  }
  const bgFileNameEl = document.getElementById('bgJobFileName');
  if (bgFileNameEl && currentJobFileName) {
    bgFileNameEl.textContent = currentJobFileName;
  }

  const handleJobSuccess = (jobData) => handleActiveJobSuccess(jobData, btnProcessPdf);
  const handleJobFailure = (errorMsg) => handleActiveJobFailure(errorMsg, btnProcessPdf);

  // Polling fallback khi EventSource không khả dụng hoặc mạng ngắt kết nối
  const startPollingFallback = () => {
    if (activePollTimer) return;
    activePollTimer = setInterval(async () => {
      try {
        const store = getWorkspaceSessionStorage();
        const savedGuestToken = store ? store.getItem('pdfl_guest_token_' + jobId) : null;
        const authHeaders = getAuthHeaders();
        if (savedGuestToken) {
          authHeaders['X-Guest-Token'] = savedGuestToken;
        }
        const pollQuery = savedGuestToken ? `?guest_token=${encodeURIComponent(savedGuestToken)}` : '';
        const res = await fetch(`${API_BASE_URL}/jobs/${jobId}${pollQuery}`, {
          method: 'GET',
          headers: authHeaders,
        });
        if (res.status === 404) {
          clearActiveJobFromStorage();
          cleanupProgressTracking();
          currentActiveJobId = null;
          releaseSingleUploadLock();
          syncProgressModalMinimizeState();
          showProgressModal(false);
          const btn = btnProcessPdf || document.getElementById('btnProcessPdf');
          if (btn) btn.disabled = false;
          showToast(t('workspace_job_not_found', 'Không tìm thấy tác vụ xử lý trên máy chủ. Vui lòng thử tải tệp lại.'), 'error');
          return;
        }
        if (!res.ok) return;
        const body = await res.json();
        if (body && body.data) {
          const jd = body.data;
          updateProgress(jd.progress_percentage || 0, jd.message || 'Đang xử lý...', jd.current_step || 2);
          if (jd.status === 'COMPLETED') {
            handleJobSuccess(jd);
          } else if (jd.status === 'FAILED') {
            handleJobFailure(jd.error || jd.message);
          } else if (jd.status === 'CANCELLED') {
            handleJobCancelled(jd.message || 'Tác vụ đã được hủy.');
          }
        }
      } catch (e) { }
    }, 1200);
  };

  const initialAuthHeaders = getAuthHeaders();
  const hasBearerAuth = Boolean(initialAuthHeaders && initialAuthHeaders.Authorization);

  // Trinh duyet EventSource khong gui duoc Authorization header -> voi user da dang nhap,
  // dung polling co Bearer token ngay thay vi mo SSE luon bi 404.
  if (typeof EventSource !== 'undefined' && !hasBearerAuth) {
    try {
      const store = getWorkspaceSessionStorage();
      const savedGuestToken = store ? store.getItem('pdfl_guest_token_' + jobId) : null;
      const sseQuery = savedGuestToken ? `?guest_token=${encodeURIComponent(savedGuestToken)}` : '';
      const sseUrl = `${API_BASE_URL}/jobs/${jobId}/events${sseQuery}`;
      activeEventSource = new EventSource(sseUrl);

      activeEventSource.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (!data) return;

          const pct = typeof data.progress_percentage === 'number' ? data.progress_percentage : 0;
          const msg = data.message || 'Đang xử lý...';
          const step = typeof data.current_step === 'number' ? data.current_step : 2;

          updateProgress(pct, msg, step);

          if (data.status === 'COMPLETED') {
            handleJobSuccess(data);
          } else if (data.status === 'FAILED') {
            handleJobFailure(data.error || data.message);
          } else if (data.status === 'CANCELLED') {
            handleJobCancelled(data.message || 'Tác vụ đã được hủy.');
          }
        } catch (e) { }
      };

      activeEventSource.onerror = () => {
        if (activeEventSource) {
          try { activeEventSource.close(); } catch (e) { }
          activeEventSource = null;
        }
        startPollingFallback();
      };
    } catch (err) {
      startPollingFallback();
    }
  } else {
    startPollingFallback();
  }
}

async function handleProcessPdf() {
  if (isSingleUploadInFlight || currentActiveJobId) {
    return;
  }

  if (typeof selectedFile === 'undefined' || !selectedFile) {
    showToast('Vui lòng chọn một tệp PDF trước khi bắt đầu!', 'error');
    return;
  }

  // Pre-check file size against current limits before uploading
  const limits = (typeof getCurrentUserLimits === 'function')
    ? getCurrentUserLimits()
    : { maxFileSizeBytes: 20 * 1024 * 1024, maxFileSizeMb: 20 };
  if (selectedFile.size > limits.maxFileSizeBytes) {
    const overMsg = `Dung lượng tệp (${formatFileSize(selectedFile.size)}) vượt quá giới hạn ${limits.maxFileSizeMb}MB của tài khoản!`;
    showToast(overMsg, 'error');
    if (
      typeof window !== 'undefined' &&
      window.PDFLinguaPricing &&
      typeof window.PDFLinguaPricing.openQuotaExceededModal === 'function' &&
      limits.maxFileSizeMb < 100
    ) {
      window.PDFLinguaPricing.openQuotaExceededModal(overMsg);
    }
    return;
  }

  // If multiple files are in the batch queue, delegate to BatchOrchestrator
  if (
    typeof window !== 'undefined' &&
    window.pdfLinguaBatchQueue &&
    window.pdfLinguaBatchQueue.getQueueCount() > 1 &&
    window.pdfLinguaBatchOrchestrator &&
    typeof window.pdfLinguaBatchOrchestrator.startBatch === 'function'
  ) {
    window.pdfLinguaBatchOrchestrator.startBatch();
    return;
  }

  // Validate Page Selection
  const pageValidation = validatePageSelection();
  if (!pageValidation.valid) {
    showToast(pageValidation.error || 'Dải trang không hợp lệ!', 'warning');
    const inputPageRange = document.getElementById('inputPageRange');
    if (inputPageRange) {
      inputPageRange.classList.add('input-error');
      inputPageRange.focus();
    }
    return;
  }

  const btnProcessPdf = document.getElementById('btnProcessPdf');
  if (btnProcessPdf) btnProcessPdf.disabled = true;

  const targetLang = document.getElementById('targetLangSelect')?.value || 'vi';
  const formData = new FormData();
  const hasPdfExt = Boolean(selectedFile.name && selectedFile.name.toLowerCase().endsWith('.pdf'));
  if (
    hasPdfExt &&
    selectedFile.type !== 'application/pdf' &&
    typeof selectedFile.slice === 'function'
  ) {
    const normalizedPdfBlob = selectedFile.slice(0, selectedFile.size, 'application/pdf');
    formData.append('file', normalizedPdfBlob, selectedFile.name);
  } else {
    formData.append('file', selectedFile);
  }
  formData.append('target_lang', targetLang);
  if (pageValidation.mode === 'custom' && pageValidation.pages) {
    formData.append('pages', pageValidation.pages);
  }

  isSingleUploadInFlight = true;
  acquireSingleUploadLock({
    phase: 'uploading',
    filename: selectedFile.name || 'Tài liệu PDF',
  });

  showProgressModal(true);
  syncProgressModalMinimizeState();
  updateProgress(15, 'Đang tải tệp PDF lên máy chủ...', 1);
  isUploadCancelRequested = false;
  activeUploadAbortController = (typeof AbortController !== 'undefined') ? new AbortController() : null;

  try {
    const authHeaders = getAuthHeaders();
    const fetchOptions = {
      method: 'POST',
      body: formData,
    };
    if (activeUploadAbortController) {
      fetchOptions.signal = activeUploadAbortController.signal;
    }
    if (authHeaders['Authorization']) {
      fetchOptions.headers = authHeaders;
    }

    // Gửi yêu cầu khởi tạo Background Job (/jobs)
    const response = await fetch(`${API_BASE_URL}/jobs`, fetchOptions);
    activeUploadAbortController = null;

    let result = null;
    try {
      result = await response.json();
    } catch (e) { }

    if (response.status === 401) {
      releaseSingleUploadLock();
      syncProgressModalMinimizeState();
      handleAuthError(result);
      if (btnProcessPdf) btnProcessPdf.disabled = false;
      return;
    }

    if (response.status === 400) {
      releaseSingleUploadLock();
      syncProgressModalMinimizeState();
      showProgressModal(false);
      const msg = (result && (result.detail || result.message)) || 'Tệp PDF hoặc yêu cầu tải lên không hợp lệ.';
      showToast(msg, 'error');
      const lowerMsg = String(msg).toLowerCase();
      const isPageRangeError = pageValidation.mode === 'custom' && (lowerMsg.includes('trang') || lowerMsg.includes('page'));
      const inputPageRange = document.getElementById('inputPageRange');
      if (inputPageRange && isPageRangeError) {
        inputPageRange.classList.add('input-error');
        inputPageRange.focus();
      }
      if (btnProcessPdf) btnProcessPdf.disabled = false;
      return;
    }

    if (response.status === 429) {
      releaseSingleUploadLock();
      syncProgressModalMinimizeState();
      showProgressModal(false);
      const msg = (result && (result.message || result.detail))
        || 'Bạn đang gửi yêu cầu quá nhanh. Vui lòng chờ vài giây rồi thử lại.';
      showToast(msg, 'error');
      if (btnProcessPdf) btnProcessPdf.disabled = false;
      return;
    }

    if (response.status === 413) {
      releaseSingleUploadLock();
      syncProgressModalMinimizeState();
      showProgressModal(false);
      const msg = (result && (result.message || result.detail))
        ? (result.message || result.detail)
        : 'Tệp hoặc số trang vượt quá giới hạn cho phép của tài khoản!';
      showToast(msg, 'error');
      if (
        typeof window !== 'undefined' &&
        window.PDFLinguaPricing &&
        typeof window.PDFLinguaPricing.openQuotaExceededModal === 'function'
      ) {
        window.PDFLinguaPricing.openQuotaExceededModal(msg);
      }
      if (btnProcessPdf) btnProcessPdf.disabled = false;
      return;
    }

    if (!response.ok || !result || !result.success) {
      const msg = (result && (result.detail || result.message)) || 'Khởi tạo tác vụ xử lý tài liệu thất bại.';
      throw new Error(msg);
    }

    // Nếu endpoint trả về ngay kết quả trực tiếp (direct sync data hoặc test mock)
    if (result.data && result.data.translated_text && !result.data.job_id) {
      updateProgress(100, 'Xử lý và dịch thuật hoàn tất!', 4);
      clearActiveJobFromStorage();
      currentDocData = result.data;
      saveWorkspaceDocToStorage(currentDocData);
      const store = getWorkspaceSessionStorage();
      if (store) {
        try {
          store.setItem(ACTIVE_VIEW_STORAGE_KEY, 'workspace');
        } catch (_e) { }
      }
      setTimeout(() => {
        releaseSingleUploadLock();
        syncProgressModalMinimizeState();
        showProgressModal(false);
        renderWorkspace(result.data);
        showToast('Tài liệu đã được dịch thuật thành công!', 'success');
        if (window.PDFLinguaSidebar && typeof window.PDFLinguaSidebar.fetchRecentDocuments === 'function') {
          window.PDFLinguaSidebar.fetchRecentDocuments();
        }
        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
          try {
            window.dispatchEvent(new CustomEvent('pdfl:document-processed', { detail: { document: result.data } }));
          } catch (e) { }
        }
        if (btnProcessPdf) btnProcessPdf.disabled = false;
      }, 400);
      return;
    }

    const jobId = result.data ? result.data.job_id : null;
    if (!jobId) {
      throw new Error('Máy chủ không trả về mã tác vụ (Job ID).');
    }
    const guestToken = result.data ? result.data.guest_token : null;
    const store = getWorkspaceSessionStorage();
    if (store && guestToken) {
      try {
        store.setItem('pdfl_guest_token_' + jobId, String(guestToken));
      } catch (_e) { }
    }

    // Trường hợp người dùng bấm Hủy đúng lúc phản hồi khởi tạo job vừa về
    if (isUploadCancelRequested) {
      isUploadCancelRequested = false;
      isSingleUploadInFlight = false;
      currentActiveJobId = jobId;
      currentJobFileName = (typeof selectedFile !== 'undefined' && selectedFile && selectedFile.name)
        ? selectedFile.name
        : 'Tài liệu PDF';
      acquireSingleUploadLock({
        phase: 'cancelling',
        jobId,
        filename: currentJobFileName,
      });
      syncProgressModalMinimizeState();
      await cancelActiveJob();
      if (currentActiveJobId) {
        acquireSingleUploadLock({
          phase: 'processing',
          jobId: currentActiveJobId,
          filename: currentJobFileName,
        });
        listenToJobProgress(currentActiveJobId, btnProcessPdf);
      }
      return;
    }

    if (store) {
      try {
        store.setItem(ACTIVE_JOB_STORAGE_KEY, String(jobId));
        store.setItem(BG_MINIMIZED_STORAGE_KEY, 'false');
        store.setItem(ACTIVE_VIEW_STORAGE_KEY, 'workspace');
        if (guestToken) {
          store.setItem('pdfl_guest_token_' + jobId, String(guestToken));
        }
      } catch (_e) { }
    }

    isSingleUploadInFlight = false;
    currentActiveJobId = jobId;
    currentJobFileName = (typeof selectedFile !== 'undefined' && selectedFile && selectedFile.name)
      ? selectedFile.name
      : 'Tài liệu PDF';
    acquireSingleUploadLock({
      phase: 'processing',
      jobId,
      filename: currentJobFileName,
    });
    syncProgressModalMinimizeState();

    const bgFileNameEl = document.getElementById('bgJobFileName');
    if (bgFileNameEl && currentJobFileName) {
      bgFileNameEl.textContent = currentJobFileName;
    }

    // Theo dõi tiến độ thời gian thực qua Server-Sent Events (SSE)
    listenToJobProgress(jobId, btnProcessPdf);

  } catch (error) {
    activeUploadAbortController = null;
    isSingleUploadInFlight = false;
    if (isUploadCancelRequested || (error && error.name === 'AbortError')) {
      isUploadCancelRequested = false;
      handleJobCancelled(t('workspace_cancelled_success', 'Người dùng đã hủy tác vụ xử lý.'));
      return;
    }
    releaseSingleUploadLock();
    syncProgressModalMinimizeState();
    showProgressModal(false);
    if (btnProcessPdf) btnProcessPdf.disabled = false;
    const msg = error.message === 'Failed to fetch'
      ? 'Không thể kết nối đến máy chủ Backend (http://localhost:8000). Vui lòng đảm bảo Backend đang chạy!'
      : (error.message || 'Có lỗi kết nối đến máy chủ Backend!');
    showToast(msg, 'error');
  }
}

async function handleRetranslate() {
  if (!currentDocData) {
    showToast('Chưa có nội dung văn bản để dịch!', 'error');
    return false;
  }

  const hasPages = Array.isArray(currentDocData.pages) && currentDocData.pages.length > 0;
  const hasTranslatablePage = hasPages && currentDocData.pages.some(
    (p) => p && typeof p.original_text === 'string' && p.original_text.trim()
  );
  const hasOriginalText = Boolean(currentDocData.original_text && currentDocData.original_text.trim());

  if (!hasTranslatablePage && !hasOriginalText) {
    showToast('Chưa có nội dung văn bản để dịch!', 'error');
    return false;
  }

  const targetLangSelect = document.getElementById('targetLangSelect');
  const newTargetLang = (targetLangSelect && targetLangSelect.value) || 'vi';
  const previousTargetLang = currentDocData.target_lang || 'vi';
  const docRef = currentDocData;

  const requestSeq = ++retranslateRequestSeq;
  if (activeRetranslateController && typeof activeRetranslateController.abort === 'function') {
    try {
      activeRetranslateController.abort();
    } catch (_e) {}
  }
  const controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  activeRetranslateController = controller;
  isRetranslatingDocument = true;

  const btnRetranslate = document.getElementById('btnRetranslate');

  if (btnRetranslate) {
    btnRetranslate.disabled = true;
    btnRetranslate.classList.add('is-loading');
    btnRetranslate.innerHTML = `
      <svg class="retranslate-spinner" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
        <circle cx="12" cy="12" r="9.5"></circle>
        <path d="M12 2.5a9.5 9.5 0 0 1 9.5 9.5"></path>
      </svg>
      <span>Đang dịch lại...</span>
    `;
  }

  if (hasPages) {
    clearPageBarError();
    updatePageStatusBadge('loading');
  }

  try {
    const authHeaders = getAuthHeaders();
    const headers = Object.assign({ 'Content-Type': 'application/json' }, authHeaders);

    const requestPayload = hasPages
      ? {
          text: currentDocData.original_text || '',
          target_lang: newTargetLang,
          source_lang: 'auto',
          pages: currentDocData.pages.map((p) => ({
            page_number: p.page_number,
            original_text: p.original_text || '',
            is_ocr_used: Boolean(p.is_ocr_used),
            is_blank: Boolean(p.is_blank),
          })),
        }
      : {
          text: currentDocData.original_text,
          target_lang: newTargetLang,
          source_lang: 'auto',
        };

    const fetchOptions = {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(requestPayload),
    };
    if (controller) {
      fetchOptions.signal = controller.signal;
    }

    const response = await fetch(`${API_BASE_URL}/retranslate`, fetchOptions);

    if (requestSeq !== retranslateRequestSeq || currentDocData !== docRef) {
      return false;
    }

    let result = null;
    try {
      result = await response.json();
    } catch (_e) { }

    if (requestSeq !== retranslateRequestSeq || currentDocData !== docRef) {
      return false;
    }

    if (response.status === 401) {
      handleAuthError(result);
      return false;
    }

    if (!response.ok || !result || !result.success) {
      throw new Error((result && (result.detail || result.message)) || 'Dịch lại thất bại.');
    }

    const resData = result.data || {};
    const newTranslatedText = resData.translated_text || '';
    const paneTranslated = document.getElementById('paneTranslated');

    if (hasPages) {
      let updatedPages = [];
      if (Array.isArray(resData.pages) && resData.pages.length > 0) {
        updatedPages = normalizeWorkspacePages(resData.pages).map((p) => ({
          ...p,
          target_lang: p.target_lang || newTargetLang,
        }));
      } else if (currentDocData.pages.length === 1) {
        const onlyPage = currentDocData.pages[0];
        const isBlank = Boolean(onlyPage.is_blank) || !(onlyPage.original_text || '').trim();
        updatedPages = [{
          ...onlyPage,
          translated_text: isBlank ? '' : newTranslatedText,
          target_lang: newTargetLang,
          engine_used: resData.engine_used || onlyPage.engine_used,
          status: isBlank ? 'blank' : 'completed',
          is_blank: isBlank,
          updated_at: new Date().toISOString(),
        }];
      } else {
        // Fallback when backend/mock omits per-page results: retranslate each non-blank page individually
        const nowIso = new Date().toISOString();
        for (const pageItem of currentDocData.pages) {
          if (requestSeq !== retranslateRequestSeq || currentDocData !== docRef) {
            return false;
          }
          const origPageText = pageItem.original_text || '';
          const isBlank = Boolean(pageItem.is_blank) || !origPageText.trim();
          if (isBlank) {
            updatedPages.push({
              ...pageItem,
              translated_text: '',
              target_lang: newTargetLang,
              engine_used: 'none',
              status: 'blank',
              is_blank: true,
              updated_at: nowIso,
            });
            continue;
          }
          const pageFetchOpts = {
            method: 'POST',
            headers: headers,
            body: JSON.stringify({
              text: origPageText,
              target_lang: newTargetLang,
              source_lang: 'auto',
            }),
          };
          if (controller) {
            pageFetchOpts.signal = controller.signal;
          }
          const pageResp = await fetch(`${API_BASE_URL}/retranslate`, pageFetchOpts);
          if (requestSeq !== retranslateRequestSeq || currentDocData !== docRef) {
            return false;
          }
          let pageJson = null;
          try {
            pageJson = await pageResp.json();
          } catch (_e) {}
          if (!pageResp.ok || !pageJson || !pageJson.success) {
            throw new Error((pageJson && (pageJson.detail || pageJson.message)) || 'Dịch lại thất bại.');
          }
          updatedPages.push({
            ...pageItem,
            translated_text: (pageJson.data && pageJson.data.translated_text) || '',
            target_lang: newTargetLang,
            engine_used: (pageJson.data && pageJson.data.engine_used) || pageItem.engine_used,
            status: 'completed',
            is_blank: false,
            updated_at: nowIso,
          });
        }
      }

      if (requestSeq !== retranslateRequestSeq || currentDocData !== docRef) {
        return false;
      }

      pageTranslationDrafts = {};
      currentDocData.pages = updatedPages;
      const synced = rebuildAggregateDocumentText(updatedPages);
      currentDocData.translated_text = synced.translated_text || newTranslatedText;
      currentDocData.target_lang = newTargetLang;
      if (resData.engine_used) {
        currentDocData.engine_used = resData.engine_used;
      }

      if (canUseAuthenticatedPageApi()) {
        const bulkUrl = `${getHistoryApiBaseUrl()}/${encodeURIComponent(currentDocData.history_id)}/pages`;
        const saveOpts = {
          method: 'PUT',
          headers: headers,
          body: JSON.stringify({
            target_lang: newTargetLang,
            pages: updatedPages,
            translated_text: currentDocData.translated_text,
            engine_used: currentDocData.engine_used || null,
          }),
        };
        if (controller) {
          saveOpts.signal = controller.signal;
        }
        try {
          const saveRes = await fetch(bulkUrl, saveOpts);
          if (requestSeq !== retranslateRequestSeq || currentDocData !== docRef) {
            return false;
          }
          if (saveRes.ok) {
            try {
              const saveJson = await saveRes.json();
              if (
                saveJson &&
                saveJson.success &&
                saveJson.data &&
                Array.isArray(saveJson.data.pages) &&
                saveJson.data.pages.length > 0
              ) {
                currentDocData.pages = normalizeWorkspacePages(saveJson.data.pages);
                const persistedSynced = rebuildAggregateDocumentText(currentDocData.pages);
                if (persistedSynced.translated_text) {
                  currentDocData.translated_text = persistedSynced.translated_text;
                }
              }
            } catch (_e) {}
          }
        } catch (persistErr) {
          if (persistErr && persistErr.name === 'AbortError') {
            return false;
          }
          console.warn('[Workspace] Failed to persist bulk retranslated pages:', persistErr);
        }
      } else {
        saveGuestPagesSnapshot(currentDocData, currentDocData.pages);
      }

      saveWorkspaceDocToStorage(currentDocData);

      if (paneTranslated) {
        if (currentPageViewMode === 'page') {
          const activeEntry = getCurrentPageEntry() || currentDocData.pages[0] || null;
          setPaneText(paneTranslated, activeEntry ? (activeEntry.translated_text || '') : '');
        } else {
          setPaneText(paneTranslated, currentDocData.translated_text || '');
        }
      }
      clearPageBarError();
      renderPageTranslationBar();
    } else {
      currentDocData.translated_text = newTranslatedText;
      currentDocData.target_lang = newTargetLang;
      if (resData.engine_used) {
        currentDocData.engine_used = resData.engine_used;
      }
      saveWorkspaceDocToStorage(currentDocData);

      if (paneTranslated) {
        setPaneText(paneTranslated, newTranslatedText);
      }
    }

    updateCounters();
    updateExportUIState();
    if (String(resData.engine_used || '').toLowerCase() === 'fallback_raw') {
      showToast(t('workspace_retranslate_failed', 'Không thể kết nối dịch vụ dịch thuật lúc này. Vui lòng thử lại sau!'), 'error');
      return false;
    }
    showToast(isEnLanguage() ? `Translated to ${getLangName(newTargetLang)} successfully!` : `Đã dịch xong sang ${getLangName(newTargetLang)}!`, 'success');
    return true;

  } catch (error) {
    if ((error && error.name === 'AbortError') || requestSeq !== retranslateRequestSeq || currentDocData !== docRef) {
      return false;
    }
    if (targetLangSelect && targetLangSelect.value === newTargetLang) {
      targetLangSelect.value = previousTargetLang;
    }
    if (hasPages) {
      renderPageTranslationBar();
    }
    showToast(error.message || t('workspace_retranslate_failed', 'Lỗi khi dịch lại văn bản!'), 'error');
    return false;
  } finally {
    if (requestSeq === retranslateRequestSeq) {
      activeRetranslateController = null;
      isRetranslatingDocument = false;
      if (btnRetranslate) {
        btnRetranslate.disabled = false;
        btnRetranslate.classList.remove('is-loading');
        btnRetranslate.innerHTML = `
          <svg class="retranslate-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="1 4 1 10 7 10"></polyline>
            <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path>
          </svg>
          <span>${t('workspace_btn_retranslate', 'Dịch lại')}</span>
        `;
      }
    }
  }
}

/**
 * Kiểm tra phần tử DOM thực có đang được hiển thị (rendered) trên trang hay không.
 * Khi phần tử hoặc phần tử cha bị `display: none` (ví dụ `#paneCardOriginal` trong Split View),
 * getter `innerText` của trình duyệt sẽ fallback về `textContent` và làm mất toàn bộ thẻ `<br>` (xuống dòng).
 */
function isElementRendered(el) {
  if (!el || typeof el.nodeType !== 'number') return false;
  if (typeof el.getClientRects === 'function') {
    return el.getClientRects().length > 0;
  }
  return el.offsetParent !== null;
}

/**
 * Chuyển đổi cây DOM bên trong pane (`#text`, `<br>`, `<div>`, `<p>`) thành văn bản thuần
 * bảo toàn đầy đủ khoảng trắng, xuống dòng (`\n`) và phân đoạn (`\n\n`) kể cả khi phần tử đang bị ẩn (`display: none`).
 */
function serializeDomNodeText(node) {
  if (!node) return '';
  if (node.nodeType === 3) {
    return node.nodeValue || '';
  }
  if (node.nodeType !== 1) {
    return '';
  }
  const tag = (node.tagName || '').toUpperCase();
  if (tag === 'BR') {
    return '\n';
  }
  const isBlock = (
    tag === 'DIV' || tag === 'P' || tag === 'LI'
    || tag === 'H1' || tag === 'H2' || tag === 'H3'
    || tag === 'H4' || tag === 'H5' || tag === 'H6'
  );
  let result = '';
  const children = node.childNodes || [];
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    const childTag = child.nodeType === 1 ? (child.tagName || '').toUpperCase() : '';
    const childIsBlock = childTag === 'DIV' || childTag === 'P' || childTag === 'LI';
    if (childIsBlock && result.length > 0 && !result.endsWith('\n')) {
      result += '\n';
    }
    const chunk = serializeDomNodeText(child);
    result += chunk;
  }
  if (isBlock && result.length > 0 && !result.endsWith('\n') && node.nextSibling) {
    result += '\n';
  }
  return result;
}

/**
 * Ghi văn bản vào pane gốc / bản dịch mà không tạo thẻ `<br>` thừa trong DOM thực.
 * `.pane-body` đã có `white-space: pre-wrap` nên `textContent` hiển thị xuống dòng giống hệt `innerText`,
 * đồng thời giữ nguyên `\n` khi phần tử bị ẩn trong Split View / PDF View.
 */
function setPaneText(el, text) {
  if (!el) return;
  const value = text == null ? '' : String(text);
  if (typeof el.nodeType === 'number') {
    el.textContent = value;
  } else {
    // Tương thích với mock Element trong các bộ kiểm thử Node VM
    el.textContent = value;
    el.innerText = value;
  }
}

/**
 * Đọc văn bản từ pane gốc / bản dịch một cách an toàn ở mọi chế độ hiển thị (Text / Split / PDF).
 */
function readPaneText(el) {
  if (!el) return '';
  if (typeof el.nodeType === 'number') {
    if (isElementRendered(el) && typeof el.innerText === 'string') {
      return el.innerText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    }
    if (el.childNodes && el.childNodes.length > 0) {
      return serializeDomNodeText(el).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    }
    return (el.textContent || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  }
  if (typeof el.innerText === 'string' && el.innerText.length > 0) {
    return el.innerText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  }
  if (typeof el.textContent === 'string' && el.textContent.length > 0) {
    return el.textContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  }
  return '';
}

/**
 * Lấy nội dung văn bản gốc từ DOM hoặc currentDocData.
 * Khi `#paneOriginal` đang bị ẩn (Split View / PDF View), ưu tiên dữ liệu chuẩn từ `currentDocData.original_text`
 * (vốn luôn được đồng bộ khi người dùng chỉnh sửa ở chế độ Text) để tránh lỗi mất xuống dòng do `display: none`.
 * Trả về chuỗi đã trim nếu có, ngược lại trả về chuỗi rỗng.
 */
function getOriginalContent() {
  if (
    currentPageViewMode === 'page' &&
    currentDocData &&
    Array.isArray(currentDocData.pages) &&
    currentDocData.pages.length > 0 &&
    typeof currentDocData.original_text === 'string' &&
    currentDocData.original_text.trim()
  ) {
    return currentDocData.original_text.trim();
  }
  const paneOriginal = document.getElementById('paneOriginal');
  const isRealHiddenDom = Boolean(paneOriginal && typeof paneOriginal.nodeType === 'number' && !isElementRendered(paneOriginal));
  if (isRealHiddenDom) {
    if (currentDocData && typeof currentDocData.original_text === 'string' && currentDocData.original_text.trim()) {
      return currentDocData.original_text.trim();
    }
  }
  const paneText = readPaneText(paneOriginal);
  if (paneText && paneText.trim()) {
    return paneText.trim();
  }
  if (currentDocData && typeof currentDocData.original_text === 'string' && currentDocData.original_text.trim()) {
    return currentDocData.original_text.trim();
  }
  return '';
}

/**
 * Lấy nội dung bản dịch từ DOM hoặc currentDocData.
 * Bảo vệ tương tự khi `#paneTranslated` đang bị ẩn trong chế độ xem PDF hoặc tab PDF trên mobile.
 * Trả về chuỗi đã trim nếu có, ngược lại trả về chuỗi rỗng.
 */
function getTranslatedContent() {
  if (
    currentPageViewMode === 'page' &&
    currentDocData &&
    Array.isArray(currentDocData.pages) &&
    currentDocData.pages.length > 0 &&
    typeof currentDocData.translated_text === 'string' &&
    currentDocData.translated_text.trim()
  ) {
    return currentDocData.translated_text.trim();
  }
  const paneTranslated = document.getElementById('paneTranslated');
  const isRealHiddenDom = Boolean(paneTranslated && typeof paneTranslated.nodeType === 'number' && !isElementRendered(paneTranslated));
  if (isRealHiddenDom) {
    if (currentDocData && typeof currentDocData.translated_text === 'string' && currentDocData.translated_text.trim()) {
      return currentDocData.translated_text.trim();
    }
  }
  const paneText = readPaneText(paneTranslated);
  if (paneText && paneText.trim()) {
    return paneText.trim();
  }
  if (currentDocData && typeof currentDocData.translated_text === 'string' && currentDocData.translated_text.trim()) {
    return currentDocData.translated_text.trim();
  }
  return '';
}

/**
 * Lấy nội dung tóm tắt từ dữ liệu tài liệu hiện tại hoặc DOM.
 * Trả về chuỗi nội dung nếu có, ngược lại trả về null.
 */
function getSummaryContent() {
  if (currentDocData) {
    if (typeof currentDocData.summary_text === 'string' && currentDocData.summary_text.trim()) {
      return currentDocData.summary_text.trim();
    }
    if (typeof currentDocData.summary === 'string' && currentDocData.summary.trim()) {
      return currentDocData.summary.trim();
    }
  }
  const summaryEl = document.getElementById('paneSummary') || document.getElementById('summaryContent');
  if (summaryEl && (summaryEl.innerText || summaryEl.value || '').trim()) {
    return (summaryEl.innerText || summaryEl.value).trim();
  }
  return null;
}

/**
 * Kiểm tra người dùng hiện tại có quyền Pro hoặc Admin không.
 * Bảo đảm:
 * - Bắt buộc phải có Bearer token hợp lệ (nếu không có token -> Guest).
 * - Tài khoản không bị khóa (is_active !== false).
 * - Role phải chính xác là 'pro' hoặc 'admin' (chuẩn hóa trim & lowercase).
 * - Backend (/download) luôn là nguồn xác thực bảo mật cuối cùng.
 */
function isProOrAdminUser() {
  let token = null;
  if (typeof window !== 'undefined' && window.pdfLinguaAuth && typeof window.pdfLinguaAuth.getStoredToken === 'function') {
    token = window.pdfLinguaAuth.getStoredToken();
  }
  if (!token && typeof localStorage !== 'undefined') {
    try {
      token = localStorage.getItem('pdfl_token') || sessionStorage.getItem('pdfl_token');
    } catch (_e) { }
  }
  if (!token) return false;

  let user = null;
  if (typeof window !== 'undefined' && window.pdfLinguaAuth && typeof window.pdfLinguaAuth.getStoredUser === 'function') {
    user = window.pdfLinguaAuth.getStoredUser();
  }
  if (!user && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem('pdfl_user') || sessionStorage.getItem('pdfl_user');
      if (raw) user = JSON.parse(raw);
    } catch (_e) { }
  }
  if (!user || user.is_active === false) return false;

  const role = String(user.role || '').trim().toLowerCase();
  return role === 'pro' || role === 'ultra' || role === 'admin';
}

/**
 * Cập nhật trạng thái hiển thị và khả năng bấm của tất cả các nút tải xuống.
 */
function updateExportUIState() {
  const originalText = getOriginalContent();
  const translatedText = getTranslatedContent();
  const summaryText = getSummaryContent();

  const hasDoc = Boolean(currentDocData);
  const hasOriginal = hasDoc && Boolean(originalText);
  const hasTranslated = hasDoc && Boolean(translatedText);
  const hasBilingual = hasDoc && hasOriginal && hasTranslated;
  const hasSummary = hasDoc && Boolean(summaryText);

  // 1. Bản dịch (translated)
  const btnTransTxt = document.getElementById('btnDownloadTxt');
  const btnTransPdf = document.getElementById('btnDownloadPdf');
  const btnTransDocx = document.getElementById('btnDownloadDocx');
  if (btnTransTxt) {
    btnTransTxt.disabled = !hasTranslated;
    btnTransTxt.title = hasTranslated ? 'Tải bản dịch định dạng TXT' : 'Chưa có nội dung bản dịch';
  }
  if (btnTransPdf) {
    btnTransPdf.disabled = !hasTranslated;
    btnTransPdf.title = hasTranslated ? 'Tải bản dịch định dạng PDF' : 'Chưa có nội dung bản dịch';
  }
  if (btnTransDocx) {
    btnTransDocx.disabled = !hasTranslated;
    btnTransDocx.title = hasTranslated ? 'Tải bản dịch định dạng Word (.docx) - Pro VIP' : 'Chưa có nội dung bản dịch';
  }

  // 2. Văn bản gốc (original)
  const btnOrigTxt = document.getElementById('btnDownloadOriginalTxt');
  const btnOrigPdf = document.getElementById('btnDownloadOriginalPdf');
  const btnOrigDocx = document.getElementById('btnDownloadOriginalDocx');
  if (btnOrigTxt) {
    btnOrigTxt.disabled = !hasOriginal;
    btnOrigTxt.title = hasOriginal ? 'Tải văn bản gốc định dạng TXT' : 'Chưa có nội dung văn bản gốc';
  }
  if (btnOrigPdf) {
    btnOrigPdf.disabled = !hasOriginal;
    btnOrigPdf.title = hasOriginal ? 'Tải văn bản gốc định dạng PDF' : 'Chưa có nội dung văn bản gốc';
  }
  if (btnOrigDocx) {
    btnOrigDocx.disabled = !hasOriginal;
    btnOrigDocx.title = hasOriginal ? 'Tải văn bản gốc định dạng Word (.docx) - Pro VIP' : 'Chưa có nội dung văn bản gốc';
  }

  // 3. Song ngữ (bilingual)
  const btnBiTxt = document.getElementById('btnDownloadBilingualTxt');
  const btnBiPdf = document.getElementById('btnDownloadBilingualPdf');
  const btnBiDocx = document.getElementById('btnDownloadBilingualDocx');
  const biTitle = hasBilingual
    ? 'Tải song ngữ định dạng TXT'
    : (!hasOriginal ? 'Thiếu nội dung văn bản gốc để xuất song ngữ' : 'Thiếu nội dung bản dịch để xuất song ngữ');
  const biPdfTitle = hasBilingual
    ? 'Tải song ngữ định dạng PDF'
    : (!hasOriginal ? 'Thiếu nội dung văn bản gốc để xuất song ngữ' : 'Thiếu nội dung bản dịch để xuất song ngữ');
  const biDocxTitle = hasBilingual
    ? 'Tải song ngữ định dạng Word (.docx) - Pro VIP'
    : (!hasOriginal ? 'Thiếu nội dung văn bản gốc để xuất song ngữ' : 'Thiếu nội dung bản dịch để xuất song ngữ');
  if (btnBiTxt) {
    btnBiTxt.disabled = !hasBilingual;
    btnBiTxt.title = biTitle;
  }
  if (btnBiPdf) {
    btnBiPdf.disabled = !hasBilingual;
    btnBiPdf.title = biPdfTitle;
  }
  if (btnBiDocx) {
    btnBiDocx.disabled = !hasBilingual;
    btnBiDocx.title = biDocxTitle;
  }

  // 4. Bản tóm tắt (summary)
  const btnSummTxt = document.getElementById('btnDownloadSummaryTxt');
  const btnSummPdf = document.getElementById('btnDownloadSummaryPdf');
  const btnSummDocx = document.getElementById('btnDownloadSummaryDocx');
  const statusBadge = document.getElementById('summaryExportStatus');
  if (btnSummTxt) {
    btnSummTxt.disabled = !hasSummary;
    btnSummTxt.title = hasSummary ? 'Tải bản tóm tắt định dạng TXT' : 'Chưa có bản tóm tắt';
  }
  if (btnSummPdf) {
    btnSummPdf.disabled = !hasSummary;
    btnSummPdf.title = hasSummary ? 'Tải bản tóm tắt định dạng PDF' : 'Chưa có bản tóm tắt';
  }
  if (btnSummDocx) {
    btnSummDocx.disabled = !hasSummary;
    btnSummDocx.title = hasSummary ? 'Tải bản tóm tắt định dạng Word (.docx) - Pro VIP' : 'Chưa có bản tóm tắt';
  }
  if (statusBadge) {
    statusBadge.textContent = hasSummary ? '(sẵn sàng)' : '(chưa có)';
    statusBadge.className = hasSummary ? 'summary-badge ready' : 'summary-badge';
  }
}

/**
 * Alias cho updateExportUIState để tương thích ngược.
 */
function updateSummaryExportState() {
  updateExportUIState();
}

async function triggerDownload(format = 'txt', exportType = 'translated') {
  if (!currentDocData) {
    showToast(t('workspace_no_doc_download', 'Chưa có tài liệu để tải về!'), 'error');
    return;
  }

  const cleanFormat = (format || 'txt').trim().toLowerCase();

  // Pro Guard cho định dạng DOCX (Chặn trước ở client cho Guest / Free)
  if (cleanFormat === 'docx') {
    if (!isProOrAdminUser()) {
      showToast(t('workspace_docx_pro_only', 'Tính năng tải tệp Word (.docx) chỉ dành riêng cho tài khoản Pro VIP!'), 'warning');
      if (typeof window !== 'undefined' && window.pdfLinguaAuth && typeof window.pdfLinguaAuth.showUpgradeModal === 'function') {
        window.pdfLinguaAuth.showUpgradeModal();
      } else if (typeof window !== 'undefined' && window.PDFLinguaPricing && typeof window.PDFLinguaPricing.openPricingView === 'function') {
        window.PDFLinguaPricing.openPricingView();
      } else {
        const aiProModal = document.getElementById('aiProModal');
        if (aiProModal) {
          aiProModal.removeAttribute('hidden');
          aiProModal.style.display = 'flex';
        }
      }
      return; // Tuyệt đối không gọi API!
    }
  }

  const dropdown = document.getElementById('downloadDropdown');
  if (dropdown) dropdown.classList.remove('show');

  const currentOriginal = getOriginalContent();
  const currentTranslated = getTranslatedContent();

  let targetContent = '';
  let originalContent = '';

  switch (exportType) {
    case 'original':
      if (!currentOriginal || !currentOriginal.trim()) {
        showToast(t('workspace_copy_orig_empty', 'Chưa có nội dung văn bản gốc để tải về!'), 'error');
        return;
      }
      targetContent = currentOriginal.trim();
      break;

    case 'summary': {
      const summaryText = getSummaryContent();
      if (!summaryText || !summaryText.trim()) {
        showToast(t('workspace_no_summary_download', 'Chưa có nội dung tóm tắt. Vui lòng tạo bản tóm tắt trước khi tải về!'), 'error');
        return;
      }
      targetContent = summaryText.trim();
      break;
    }

    case 'bilingual':
      if (!currentOriginal || !currentOriginal.trim()) {
        showToast(t('workspace_missing_orig_bilingual', 'Thiếu nội dung văn bản gốc để xuất song ngữ!'), 'error');
        return;
      }
      if (!currentTranslated || !currentTranslated.trim()) {
        showToast(t('workspace_missing_trans_bilingual', 'Thiếu nội dung bản dịch để xuất song ngữ!'), 'error');
        return;
      }
      targetContent = currentTranslated.trim();
      originalContent = currentOriginal.trim();
      break;

    case 'translated':
    default:
      if (!currentTranslated || !currentTranslated.trim()) {
        showToast(t('workspace_missing_trans_download', 'Chưa có nội dung bản dịch để tải về!'), 'error');
        return;
      }
      targetContent = currentTranslated.trim();
      break;
  }

  const rawBaseName = (currentDocData.filename || 'tai_lieu').replace(/\.[^/.]+$/, '');
  let cleanName = rawBaseName.replace(/[\\/*?:"<>|]/g, '').trim() || 'tai_lieu';
  const knownSuffixes = ['_goc', '_dich', '_tomtat', '_songngu'];
  for (const sfx of knownSuffixes) {
    if (cleanName.endsWith(sfx)) {
      cleanName = cleanName.slice(0, -sfx.length);
      break;
    }
  }

  const suffixMap = {
    original: '_goc',
    translated: '_dich',
    summary: '_tomtat',
    bilingual: '_songngu',
  };
  const targetSuffix = suffixMap[exportType] || '_dich';
  const downloadFileName = `${cleanName}${targetSuffix}`;

  const titleMap = {
    original: `PDF-Lingua - Văn Bản Gốc - ${cleanName}`,
    translated: `PDF-Lingua - Bản Dịch - ${cleanName}`,
    summary: `PDF-Lingua - Tóm Tắt - ${cleanName}`,
    bilingual: `PDF-Lingua - Song Ngữ - ${cleanName}`,
  };
  const title = titleMap[exportType] || `PDF-Lingua - ${cleanName}`;

  showToast(t('workspace_download_prep', `Đang chuẩn bị tệp .${cleanFormat.toUpperCase()}...`, { format: cleanFormat.toUpperCase() }), 'info');

  try {
    const authHeaders = getAuthHeaders();
    const headers = Object.assign({ 'Content-Type': 'application/json' }, authHeaders);

    const payload = {
      content: targetContent,
      format: cleanFormat,
      export_type: exportType,
      filename: downloadFileName,
      title: title,
    };
    if (exportType === 'bilingual') {
      payload.original_content = originalContent;
    }

    const response = await fetch(`${API_BASE_URL}/download`, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(payload),
    });

    if (response.status === 401) {
      let result = null;
      try {
        result = await response.json();
      } catch (e) { }
      const fallbackMsg = 'Phiên đăng nhập đã hết hạn hoặc cần đăng nhập lại.';
      const msg = (result && (result.message || result.detail))
        ? (result.message || result.detail)
        : fallbackMsg;
      handleAuthError({ message: msg });
      return;
    }

    if (response.status === 403) {
      let result = null;
      try {
        result = await response.json();
      } catch (e) { }
      const msg = (result && (result.message || result.detail))
        ? (result.message || result.detail)
        : 'Tài khoản không có quyền truy cập.';
      showToast(msg, 'error');
      if (result && (result.error_code === 'PRO_REQUIRED' || (result.message && result.message.includes('Pro')))) {
        if (typeof window !== 'undefined' && window.pdfLinguaAuth && typeof window.pdfLinguaAuth.showUpgradeModal === 'function') {
          window.pdfLinguaAuth.showUpgradeModal();
        }
      }
      return;
    }

    if (!response.ok) {
      let errorMsg = 'Lỗi khi tải tệp từ máy chủ.';
      try {
        const errorJson = await response.json();
        if (errorJson && (errorJson.message || errorJson.detail)) {
          errorMsg = errorJson.message || errorJson.detail;
        }
      } catch (e) { }
      throw new Error(errorMsg);
    }

    const blob = await response.blob();
    const downloadUrl = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = `${downloadFileName}.${cleanFormat}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(downloadUrl);

    showToast(t('workspace_download_success', `Đã tải xuống thành công tệp .${cleanFormat.toUpperCase()}!`, { format: cleanFormat.toUpperCase() }), 'success');
  } catch (error) {
    showToast(error.message || t('workspace_download_failed', 'Tải tệp thất bại!'), 'error');
  }
}

function renderWorkspace(data) {
  cancelPendingRetranslate();
  if (data) {
    currentDocData = data;
    saveWorkspaceDocToStorage(currentDocData);
  }

  const heroSection = document.getElementById('heroSection');
  const workspaceSection = document.getElementById('workspaceSection');
  const documentsSection = document.getElementById('documentsSection');
  const historySection = document.getElementById('historySection');
  const adminSection = document.getElementById('adminSection');

  if (heroSection) heroSection.style.display = 'none';
  if (documentsSection) documentsSection.style.display = 'none';
  if (historySection) historySection.style.display = 'none';
  if (adminSection) adminSection.style.display = 'none';
  if (workspaceSection) workspaceSection.style.display = 'block';

  // Highlight Dịch PDF in sidebar when document is translated
  if (window.PDFLinguaSidebar && typeof window.PDFLinguaSidebar.setActiveNav === 'function') {
    window.PDFLinguaSidebar.setActiveNav('translate');
  } else {
    const sideNavTranslate = document.getElementById('sideNavTranslate');
    const allItems = document.querySelectorAll ? document.querySelectorAll('.sidebar-nav-item') : [];
    if (allItems && typeof allItems.forEach === 'function') {
      allItems.forEach((item) => item.classList.remove('active'));
    }
    if (sideNavTranslate) sideNavTranslate.classList.add('active');
  }

  const docName = document.getElementById('docNameDisplay');
  const docPages = document.getElementById('docPagesDisplay');
  const docSize = document.getElementById('docSizeDisplay');
  const docType = document.getElementById('docTypeDisplay');
  const paneOriginal = document.getElementById('paneOriginal');
  const paneTranslated = document.getElementById('paneTranslated');

  const filename = data.filename || data.document_filename || (isEnLanguage() ? 'Untitled Document' : 'Tài liệu không tên');
  if (docName) docName.textContent = filename;
  const pageUnit = t('docs_unit_page', ' trang');
  if (docPages) docPages.textContent = `${data.page_count || 1}${pageUnit}`;
  if (docSize) docSize.textContent = data.file_size_mb ? `${data.file_size_mb} MB` : '--';

  if (docType) {
    if (data.is_ocr_used) {
      docType.className = 'meta-pill ocr';
      docType.textContent = isEnLanguage() ? 'OCR Scan' : 'Quét OCR';
    } else {
      docType.className = 'meta-pill digital';
      docType.textContent = isEnLanguage() ? 'Digital PDF' : 'PDF Số';
    }
  }

  const translatedContent = (data.action_type === 'SUMMARIZE' && data.summary_text)
    ? data.summary_text
    : (data.translated_text || '');

  setPaneText(paneOriginal, data.original_text || '');
  setPaneText(paneTranslated, translatedContent);

  const targetLangSelect = document.getElementById('targetLangSelect');
  if (targetLangSelect && data.target_lang) {
    targetLangSelect.value = data.target_lang;
  }

  // Update currentDocData & persist to session storage so refresh preserves it
  const normalizedPages = normalizeWorkspacePages(data.pages);
  currentDocData = {
    document_id: data.document_id,
    history_id: data.history_id,
    filename: filename,
    page_count: data.page_count || 1,
    file_size_mb: data.file_size_mb,
    target_lang: data.target_lang || 'vi',
    is_ocr_used: Boolean(data.is_ocr_used),
    original_text: data.original_text || '',
    translated_text: translatedContent,
    action_type: data.action_type || 'TRANSLATE',
    engine_used: data.engine_used,
    pages: normalizedPages,
  };

  // For guest sessions with per-page results, save initial snapshot for Reload support
  pageTranslationDrafts = {};
  syncingPreviewTargetPage = null;
  if (normalizedPages.length > 0 && !canUseAuthenticatedPageApi()) {
    saveGuestPagesSnapshot(currentDocData, normalizedPages);
  }
  saveWorkspaceDocToStorage(currentDocData);

  currentPageViewMode = 'all';
  currentTranslationPageNum = normalizedPages.length > 0 ? normalizedPages[0].page_number : null;
  clearPageBarError();
  renderPageTranslationBar();

  // For authenticated history records missing embedded pages, fetch page list from server
  if (normalizedPages.length === 0 && canUseAuthenticatedPageApi()) {
    loadHistoryPagesFromServer(currentDocData.history_id);
  }

  const store = getWorkspaceSessionStorage();
  if (store) {
    try {
      store.setItem(ACTIVE_VIEW_STORAGE_KEY, 'workspace');
    } catch (_e) { }
  }

  updateCounters();
  updateExportUIState();

  // Initialize or restore View Mode
  const storeRef = getWorkspaceSessionStorage();
  let savedMode = 'split';
  if (storeRef) {
    try {
      savedMode = storeRef.getItem(VIEW_MODE_STORAGE_KEY) || 'split';
    } catch (_e) { }
  }
  setViewMode(savedMode);
  setSplitMobileTab('pdf');

  // Initialize PDF Preview
  try {
    let previewSource = null;
    if (typeof window !== 'undefined' && window.pdfLinguaUpload && typeof window.pdfLinguaUpload.getSelectedFile === 'function') {
      previewSource = window.pdfLinguaUpload.getSelectedFile();
    }
    if (!previewSource && data) {
      previewSource = data.file_url || data.preview_url || data.pdf_url || null;
    }
    const previewContainer = document.getElementById('pdfPreviewContainer');
    if (previewSource) {
      if (previewContainer) previewContainer.style.display = 'block';
      if (typeof window !== 'undefined' && window.pdfLinguaPreview && typeof window.pdfLinguaPreview.loadPdfPreview === 'function') {
        window.pdfLinguaPreview.loadPdfPreview(previewSource);
      }
    } else if (data && data.document_id) {
      // When opened from History with document_id and no local File, fetch authenticated stream
      fetchDocumentPreview(data.document_id, filename);
    } else {
      if (previewContainer) previewContainer.style.display = 'none';
    }
  } catch (err) {
    console.warn('PDF Preview initialization error:', err);
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function resetToUpload() {
  const lockMgr = getUploadLockManager();
  const isAnyLockActive = Boolean(
    isSingleUploadInFlight ||
    currentActiveJobId ||
    (lockMgr && typeof lockMgr.isLocked === 'function' && lockMgr.isLocked())
  );
  if (isAnyLockActive) {
    if (
      typeof window !== 'undefined' &&
      window.pdfLinguaUploadNavGuard &&
      typeof window.pdfLinguaUploadNavGuard.guardNavigation === 'function' &&
      window.pdfLinguaUploadNavGuard.isLocked &&
      window.pdfLinguaUploadNavGuard.isLocked()
    ) {
      window.pdfLinguaUploadNavGuard.guardNavigation();
    } else {
      showToast(
        t('upload_lock_nav_blocked', 'Đang tải lên và xử lý tài liệu. Vui lòng chờ hoàn tất trước khi rời khỏi trang.'),
        'warning'
      );
    }
    return false;
  }
  cancelPendingRetranslate();
  cleanupProgressTracking();
  clearActiveJobFromStorage();
  currentActiveJobId = null;
  currentJobFileName = null;
  const widget = document.getElementById('bgJobWidget');
  if (widget) widget.style.display = 'none';
  currentDocData = null;
  currentPageViewMode = 'all';
  currentTranslationPageNum = null;
  pageTranslationDrafts = {};
  syncingPreviewTargetPage = null;
  clearPageBarError();
  const pageBar = document.getElementById('pageTranslationBar');
  if (pageBar) pageBar.style.display = 'none';
  saveWorkspaceDocToStorage(null);
  resetPageSelection();
  const store = getWorkspaceSessionStorage();
  if (store) {
    try {
      store.removeItem(ACTIVE_VIEW_STORAGE_KEY);
      store.removeItem(PAGE_VIEW_MODE_STORAGE_KEY);
      store.removeItem(PAGE_CURRENT_NUM_STORAGE_KEY);
    } catch (_e) { }
  }
  const heroSection = document.getElementById('heroSection');
  const workspaceSection = document.getElementById('workspaceSection');
  const documentsSection = document.getElementById('documentsSection');

  if (workspaceSection) workspaceSection.style.display = 'none';
  if (documentsSection) documentsSection.style.display = 'none';
  if (heroSection) heroSection.style.display = 'block';

  // Highlight Trang chủ in sidebar when returning to upload screen
  if (window.PDFLinguaSidebar && typeof window.PDFLinguaSidebar.setActiveNav === 'function') {
    window.PDFLinguaSidebar.setActiveNav('home');
  } else {
    const sideNavHome = document.getElementById('sideNavHome');
    const allItems = document.querySelectorAll ? document.querySelectorAll('.sidebar-nav-item') : [];
    if (allItems && typeof allItems.forEach === 'function') {
      allItems.forEach((item) => item.classList.remove('active'));
    }
    if (sideNavHome) sideNavHome.classList.add('active');
  }

  const btnRemoveFile = document.getElementById('btnRemoveFile');
  if (btnRemoveFile) btnRemoveFile.click();

  const paneOriginal = document.getElementById('paneOriginal');
  const paneTranslated = document.getElementById('paneTranslated');
  setPaneText(paneOriginal, '');
  setPaneText(paneTranslated, '');

  updateCounters();
  updateExportUIState();

  // Cleanup PDF Canvas Preview & reset View Mode
  try {
    if (typeof window !== 'undefined' && window.pdfLinguaPreview && typeof window.pdfLinguaPreview.cleanupPdfPreview === 'function') {
      window.pdfLinguaPreview.cleanupPdfPreview();
    }
    const previewContainer = document.getElementById('pdfPreviewContainer');
    if (previewContainer) previewContainer.style.display = 'none';
  } catch (_e) { }

  setViewMode('split');
  setSplitMobileTab('pdf');

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function updateCounters() {
  const paneOriginal = document.getElementById('paneOriginal');
  const paneTranslated = document.getElementById('paneTranslated');
  const countOriginal = document.getElementById('countOriginal');
  const countTranslated = document.getElementById('countTranslated');

  if (paneOriginal && countOriginal) {
    const origText = readPaneText(paneOriginal);
    const chars = origText.length;
    const words = origText.trim() ? origText.trim().split(/\s+/).length : 0;
    countOriginal.textContent = isEnLanguage()
      ? `${words.toLocaleString()} words (${chars.toLocaleString()} chars)`
      : `${words.toLocaleString()} từ (${chars.toLocaleString()} ký tự)`;
  }

  if (paneTranslated && countTranslated) {
    const transText = readPaneText(paneTranslated);
    const chars = transText.length;
    const words = transText.trim() ? transText.trim().split(/\s+/).length : 0;
    countTranslated.textContent = isEnLanguage()
      ? `${words.toLocaleString()} words (${chars.toLocaleString()} chars)`
      : `${words.toLocaleString()} từ (${chars.toLocaleString()} ký tự)`;
  }
}

function copyText(text, btnElement) {
  if (!text) {
    showToast(t('workspace_copy_empty', 'Không có nội dung để sao chép!'), 'error');
    return;
  }

  navigator.clipboard.writeText(text).then(() => {
    const originalHtml = btnElement.innerHTML;
    btnElement.innerHTML = `
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#10B981" stroke-width="2.5">
      <polyline points="20 6 9 17 4 12"></polyline>
    </svg>
    <span style="color:#10B981;">${t('workspace_copied_pill', 'Đã chép!')}</span>
  `;
    showToast(t('toast_copy_translation_success', 'Đã sao chép vào bộ nhớ tạm!'), 'success');
    setTimeout(() => {
      btnElement.innerHTML = originalHtml;
    }, 2000);
  }).catch(() => {
    showToast(t('workspace_copy_failed', 'Không thể sao chép văn bản.'), 'error');
  });
}

function showProgressModal(show) {
  const modal = document.getElementById('processingModal');
  if (!modal) return;
  modal.style.display = show ? 'flex' : 'none';
  const widget = document.getElementById('bgJobWidget');
  if (show) {
    if (widget) widget.style.display = 'none';
    syncBgWidgetToastOffset();
    updateProgress(10, t('workspace_step_preparing', 'Đang chuẩn bị...'), 1);
  } else {
    if (widget) widget.style.display = 'none';
    syncBgWidgetToastOffset();
    cleanupProgressTracking();
  }
}

/**
 * Thu nhỏ modal tiến trình thành Floating Mini-Widget.
 * Tác vụ xử lý nền (SSE/Polling) vẫn tiếp tục chạy không bị gián đoạn.
 * Trước khi nhận được job_id (đang tải tệp lên), khóa cứng modal để không làm mất giao diện theo dõi.
 */
function minimizeProgressModal() {
  if (isSingleUploadInFlight && !currentActiveJobId) {
    return false;
  }

  const modal = document.getElementById('processingModal');
  if (modal) {
    modal.style.display = 'none';
  }

  const store = getWorkspaceSessionStorage();
  if (store) {
    try {
      store.setItem(BG_MINIMIZED_STORAGE_KEY, 'true');
    } catch (_e) { }
  }

  // Nếu đang có tác vụ xử lý đang chạy, hiển thị Floating Mini-Widget
  if (currentActiveJobId || activeEventSource || activePollTimer) {
    const widget = document.getElementById('bgJobWidget');
    if (widget) {
      widget.style.display = 'flex';
      const bgFileNameEl = document.getElementById('bgJobFileName');
      if (bgFileNameEl && currentJobFileName) {
        bgFileNameEl.textContent = currentJobFileName;
      }
    }
    showToast(t('workspace_bg_continue', 'Tác vụ đang tiếp tục xử lý ở chế độ nền.'), 'info');
  }
  return true;
}

/**
 * Phóng to lại modal chi tiết từ Floating Mini-Widget.
 */
function maximizeProgressModal() {
  const store = getWorkspaceSessionStorage();
  if (store) {
    try {
      store.setItem(BG_MINIMIZED_STORAGE_KEY, 'false');
    } catch (_e) { }
  }

  const widget = document.getElementById('bgJobWidget');
  if (widget) {
    widget.style.display = 'none';
  }
  syncBgWidgetToastOffset();
  const modal = document.getElementById('processingModal');
  if (modal) {
    modal.style.display = 'flex';
  }
}

/**
 * Đóng Floating Mini-Widget nhưng KHÔNG hủy background job.
 */
function closeBgWidget() {
  const widget = document.getElementById('bgJobWidget');
  if (widget) {
    widget.style.display = 'none';
  }
  syncBgWidgetToastOffset();
}

/**
 * Đồng bộ lại danh sách "Tài liệu của tôi" và "Lịch sử xử lý" sau khi job kết thúc / bị hủy / thất bại.
 */
function syncSidebarAfterJobEnd() {
  if (typeof window !== 'undefined' && window.PDFLinguaSidebar) {
    if (typeof window.PDFLinguaSidebar.fetchRecentDocuments === 'function') {
      try { window.PDFLinguaSidebar.fetchRecentDocuments(true); } catch (_e) { }
    }
    if (typeof window.PDFLinguaSidebar.fetchProcessingHistories === 'function') {
      try { window.PDFLinguaSidebar.fetchProcessingHistories(); } catch (_e) { }
    }
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent('pdfl:document-processed', { detail: { cancelledOrEnded: true } }));
    } catch (_e) { }
  }
}

/**
 * Hủy tác vụ xử lý đang chạy qua API backend POST /api/process/jobs/{job_id}/cancel.
 * Xử lý an toàn cho cả 3 thời điểm: đang tải tệp lên, đang xử lý nền, hoặc vừa hoàn tất.
 */
async function cancelActiveJob() {
  const btnCancel = document.getElementById('btnCancelJob');
  const originalHtml = btnCancel ? btnCancel.innerHTML : '';

  if (!currentActiveJobId) {
    if (activeUploadAbortController) {
      isUploadCancelRequested = true;
      try {
        activeUploadAbortController.abort();
      } catch (_e) { }
      return;
    }
    if (isSingleUploadInFlight) {
      isUploadCancelRequested = true;
      return;
    }
    releaseSingleUploadLock();
    syncProgressModalMinimizeState();
    showProgressModal(false);
    return;
  }

  if (btnCancel) {
    btnCancel.disabled = true;
    btnCancel.innerHTML = `
    <svg class="spin-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
      <path d="M21 12a9 9 0 1 1-6.219-8.56"></path>
    </svg>
    <span>${t('workspace_cancelling', 'Đang hủy...')}</span>
  `;
  }

  try {
    const store = getWorkspaceSessionStorage();
    const savedGuestToken = store ? store.getItem('pdfl_guest_token_' + currentActiveJobId) : null;
    const authHeaders = getAuthHeaders();
    if (savedGuestToken) {
      authHeaders['X-Guest-Token'] = savedGuestToken;
    }
    const headers = Object.assign({ 'Content-Type': 'application/json' }, authHeaders);
    const cancelQuery = savedGuestToken ? `?guest_token=${encodeURIComponent(savedGuestToken)}` : '';
    const response = await fetch(`${API_BASE_URL}/jobs/${currentActiveJobId}/cancel${cancelQuery}`, {
      method: 'POST',
      headers: headers,
    });

    let result = null;
    try {
      result = await response.json();
    } catch (_e) { }

    if (response.ok && result && result.success) {
      handleJobCancelled(result.message || t('workspace_cancelled_success', 'Đã hủy tác vụ xử lý thành công.'));
    } else {
      const errMsg = (result && (result.detail || result.message)) || t('workspace_cancelled_fail', 'Không thể hủy tác vụ xử lý.');
      const lowerErr = String(errMsg).toLowerCase();
      const alreadyCompleted = lowerErr.includes('completed') || lowerErr.includes('hoàn tất');
      showToast(errMsg, 'warning');
      if (!alreadyCompleted && (response.status === 400 || response.status === 404)) {
        handleJobCancelled(errMsg);
      }
    }
  } catch (error) {
    showToast(error.message || 'Lỗi kết nối khi gửi yêu cầu hủy tác vụ.', 'error');
  } finally {
    if (btnCancel) {
      btnCancel.disabled = false;
      btnCancel.innerHTML = originalHtml || `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="10"></circle>
        <line x1="15" y1="9" x2="9" y2="15"></line>
        <line x1="9" y1="9" x2="15" y2="15"></line>
      </svg>
      <span>${t('workspace_cancel_task', 'Hủy tác vụ')}</span>
    `;
    }
  }
}

/**
 * Xử lý dọn dẹp giao diện và trạng thái khi tác vụ đã hủy.
 */
function handleJobCancelled(message) {
  cleanupProgressTracking();
  clearActiveJobFromStorage();
  currentActiveJobId = null;
  activeUploadAbortController = null;
  isUploadCancelRequested = false;
  releaseSingleUploadLock();
  syncProgressModalMinimizeState();

  const modal = document.getElementById('processingModal');
  if (modal) modal.style.display = 'none';

  const widget = document.getElementById('bgJobWidget');
  if (widget) widget.style.display = 'none';

  const btnProcessPdf = document.getElementById('btnProcessPdf');
  if (btnProcessPdf) btnProcessPdf.disabled = false;

  showToast(message || t('workspace_cancelled_success', 'Đã hủy tác vụ xử lý thành công.'), 'info');
  syncSidebarAfterJobEnd();
}

/**
 * Khởi tạo các sự kiện điều khiển cho modal xử lý và Floating Mini-Widget.
 */
function initBackgroundJobControls() {
  const btnMinimizeProgress = document.getElementById('btnMinimizeProgress');
  const btnCloseProgressModal = document.getElementById('btnCloseProgressModal');
  const btnMaximizeProgress = document.getElementById('btnMaximizeProgress');
  const btnCloseBgWidget = document.getElementById('btnCloseBgWidget');
  const btnCancelJob = document.getElementById('btnCancelJob');
  const processingModal = document.getElementById('processingModal');

  if (btnMinimizeProgress) {
    btnMinimizeProgress.addEventListener('click', (e) => {
      e.stopPropagation();
      minimizeProgressModal();
    });
  }

  if (btnCloseProgressModal) {
    btnCloseProgressModal.addEventListener('click', (e) => {
      e.stopPropagation();
      minimizeProgressModal();
    });
  }

  if (btnMaximizeProgress) {
    btnMaximizeProgress.addEventListener('click', (e) => {
      e.stopPropagation();
      maximizeProgressModal();
    });
  }

  if (btnCloseBgWidget) {
    btnCloseBgWidget.addEventListener('click', (e) => {
      e.stopPropagation();
      closeBgWidget();
    });
  }

  if (btnCancelJob) {
    btnCancelJob.addEventListener('click', (e) => {
      e.stopPropagation();
      cancelActiveJob();
    });
  }

  // Click bên ngoài hộp thoại (trên lớp nền mờ overlay) để thu nhỏ thay vì hủy
  if (processingModal) {
    processingModal.addEventListener('click', (e) => {
      if (e.target === processingModal) {
        minimizeProgressModal();
      }
    });
  }

  // Hỗ trợ phím Esc để thu nhỏ modal khi đang hiển thị
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || e.key === 'Esc') {
      const modal = document.getElementById('processingModal');
      if (modal && (modal.style.display === 'flex' || modal.style.display === 'block')) {
        minimizeProgressModal();
      }
    }
  });

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('resize', syncBgWidgetToastOffset);
  }

  if (!backgroundJobVisibilityInitialized && typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    backgroundJobVisibilityInitialized = true;
    document.addEventListener('visibilitychange', () => {
      const isVisible = (typeof document.visibilityState === 'string')
        ? document.visibilityState === 'visible'
        : (document.hidden === false);
      if (isVisible && currentActiveJobId) {
        syncActiveJobOnVisible();
      }
    });
  }
}

function updateProgress(percentage, text, currentStep) {
  const bar = document.getElementById('progressBarFill');
  const desc = document.getElementById('progressDesc');

  const localizedText = (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function' && text)
    ? window.i18n.t(text)
    : text;

  if (bar) bar.style.width = `${percentage}%`;
  if (desc) desc.textContent = localizedText;

  for (let i = 1; i <= 4; i++) {
    const stepEl = document.getElementById(`stepItem${i}`);
    if (!stepEl) continue;
    stepEl.classList.remove('active', 'done');
    if (i < currentStep) {
      stepEl.classList.add('done');
    } else if (i === currentStep) {
      stepEl.classList.add('active');
    }
  }

  // Đồng bộ tiến độ với Floating Mini-Widget
  const bgBar = document.getElementById('bgJobProgressBarFill');
  const bgStatus = document.getElementById('bgJobStatusText');
  const bgPercent = document.getElementById('bgJobPercent');
  const bgFileName = document.getElementById('bgJobFileName');

  if (bgBar) bgBar.style.width = `${percentage}%`;
  if (bgPercent) bgPercent.textContent = `${Math.round(percentage)}%`;
  if (bgStatus && localizedText) bgStatus.textContent = localizedText;
  if (bgFileName && currentJobFileName) bgFileName.textContent = currentJobFileName;
}

/**
 * Đồng bộ khoảng cách đáy cho #bgJobWidget khi có thông báo toast hiển thị,
 * đảm bảo thông báo luôn nằm ngay bên dưới thẻ file đang chạy mà không đè lên tiến trình.
 */
function syncBgWidgetToastOffset() {
  const widget = document.getElementById('bgJobWidget');
  const container = document.getElementById('toastContainer');
  if (!widget) return;

  const isWidgetVisible = Boolean(
    widget.style && widget.style.display && widget.style.display !== 'none'
  );
  const children = container && container.children ? Array.from(container.children) : [];
  const activeToasts = children.filter((el) => el && !el.removed);

  if (!isWidgetVisible || activeToasts.length === 0) {
    if (widget.classList && typeof widget.classList.remove === 'function') {
      widget.classList.remove('has-toast-below');
    }
    if (widget.style) {
      if (typeof widget.style.removeProperty === 'function') {
        widget.style.removeProperty('--bg-widget-toast-offset');
      } else {
        delete widget.style['--bg-widget-toast-offset'];
      }
    }
    return;
  }

  let measuredHeight = 0;
  if (container) {
    if (typeof container.offsetHeight === 'number' && container.offsetHeight > 0) {
      measuredHeight = container.offsetHeight;
    } else if (typeof container.getBoundingClientRect === 'function') {
      const rect = container.getBoundingClientRect();
      if (rect && typeof rect.height === 'number' && rect.height > 0) {
        measuredHeight = rect.height;
      }
    }
  }

  const gapPx = 12;
  const fallbackHeightPx = 56;
  const offsetPx = Math.ceil(measuredHeight > 0 ? measuredHeight : fallbackHeightPx) + gapPx;

  if (widget.classList && typeof widget.classList.add === 'function') {
    widget.classList.add('has-toast-below');
  }
  if (widget.style) {
    if (typeof widget.style.setProperty === 'function') {
      widget.style.setProperty('--bg-widget-toast-offset', `${offsetPx}px`);
    } else {
      widget.style['--bg-widget-toast-offset'] = `${offsetPx}px`;
    }
  }
}

function showToast(message, type = 'info', action = null) {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const localizedMessage = (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function')
    ? window.i18n.t(message)
    : message;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  if (action && typeof action.onClick === 'function' && toast.classList) {
    toast.classList.add('has-action');
  }

  const textSpan = document.createElement('span');
  textSpan.textContent = localizedMessage;
  if (typeof toast.appendChild === 'function') {
    toast.appendChild(textSpan);
  } else {
    toast.textContent = message;
  }

  if (action && typeof action.onClick === 'function') {
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'toast-action-btn';
    actionBtn.textContent = action.text || 'Xem ngay';
    if (typeof actionBtn.addEventListener === 'function') {
      actionBtn.addEventListener('click', (e) => {
        if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
        action.onClick();
        if (typeof toast.remove === 'function') toast.remove();
        syncBgWidgetToastOffset();
      });
    }
    if (typeof toast.appendChild === 'function') {
      toast.appendChild(actionBtn);
    }

    toast.style.cursor = 'pointer';
    if (typeof toast.addEventListener === 'function') {
      toast.addEventListener('click', () => {
        action.onClick();
        if (typeof toast.remove === 'function') toast.remove();
        syncBgWidgetToastOffset();
      });
    }
  }

  container.appendChild(toast);
  syncBgWidgetToastOffset();

  const duration = (action && action.duration) || 3200;
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    toast.style.transition = 'all 0.25s ease';
    setTimeout(() => {
      toast.remove();
      syncBgWidgetToastOffset();
    }, 250);
  }, duration);

  return toast;
}

function getLangName(code) {
  const isEn = typeof isEnLanguage === 'function' ? isEnLanguage() : false;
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
  return names[code] || code;
}

/* ==========================================================================
   Page-Based Translation Navigation, Sync & Persistence Controls
   ========================================================================== */

function getHistoryApiBaseUrl() {
  const rootBase = (typeof API_BASE_URL === 'string')
    ? API_BASE_URL.replace(/\/api\/process\/?$/, '').replace(/\/process\/?$/, '')
    : 'http://localhost:8000';
  return `${rootBase}/api/history`;
}

function canUseAuthenticatedPageApi() {
  const authHeaders = getAuthHeaders();
  return Boolean(
    authHeaders &&
    authHeaders.Authorization &&
    currentDocData &&
    currentDocData.history_id
  );
}

function normalizeWorkspacePages(rawPages) {
  if (!Array.isArray(rawPages)) return [];
  const normalized = [];
  rawPages.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const rawNum = item.page_number !== undefined ? item.page_number : item.page;
    const parsedNum = parseInt(rawNum, 10);
    const pageNumber = (!isNaN(parsedNum) && parsedNum >= 1) ? parsedNum : (idx + 1);
    const origText = typeof item.original_text === 'string'
      ? item.original_text
      : (typeof item.text === 'string' ? item.text : '');
    const transText = typeof item.translated_text === 'string' ? item.translated_text : '';
    const isBlank = Boolean(item.is_blank) || (!origText.trim() && !transText.trim());
    normalized.push({
      page_number: pageNumber,
      original_text: origText,
      translated_text: transText,
      is_ocr_used: Boolean(item.is_ocr_used),
      is_blank: isBlank,
      target_lang: item.target_lang || null,
      engine_used: item.engine_used || null,
      status: item.status || (isBlank ? 'blank' : 'completed'),
      updated_at: item.updated_at || null,
    });
  });
  return normalized;
}

function rebuildAggregateDocumentText(pages) {
  if (!Array.isArray(pages) || pages.length === 0) {
    return {
      original_text: (currentDocData && currentDocData.original_text) || '',
      translated_text: (currentDocData && currentDocData.translated_text) || '',
    };
  }
  const origParts = [];
  const transParts = [];
  pages.forEach((p) => {
    if (p && typeof p.original_text === 'string' && p.original_text.trim()) {
      origParts.push(p.original_text);
    }
    if (p && typeof p.translated_text === 'string' && p.translated_text.trim()) {
      transParts.push(p.translated_text);
    }
  });
  return {
    original_text: origParts.join('\n\n'),
    translated_text: transParts.join('\n\n'),
  };
}

function getGuestPagesDocKey(docData) {
  if (!docData) return 'default';
  const name = docData.filename || docData.document_filename || 'untitled';
  const count = docData.page_count || (Array.isArray(docData.pages) ? docData.pages.length : 0);
  const lang = docData.target_lang || 'vi';
  return `${name}::${count}::${lang}`;
}

function saveGuestPagesSnapshot(docData, pages) {
  const store = getWorkspaceSessionStorage();
  if (!store || !docData || !Array.isArray(pages)) return;
  try {
    const rawMap = store.getItem(GUEST_PAGES_STORAGE_KEY);
    const parsedMap = rawMap ? JSON.parse(rawMap) : {};
    const safeMap = (parsedMap && typeof parsedMap === 'object') ? parsedMap : {};
    safeMap[getGuestPagesDocKey(docData)] = pages.map((p) => ({ ...p }));
    store.setItem(GUEST_PAGES_STORAGE_KEY, JSON.stringify(safeMap));
  } catch (_e) { }
}

function loadGuestPagesSnapshot(docData) {
  const store = getWorkspaceSessionStorage();
  if (!store || !docData) return null;
  try {
    const rawMap = store.getItem(GUEST_PAGES_STORAGE_KEY);
    if (!rawMap) return null;
    const parsedMap = JSON.parse(rawMap);
    const saved = parsedMap && parsedMap[getGuestPagesDocKey(docData)];
    return Array.isArray(saved) ? normalizeWorkspacePages(saved) : null;
  } catch (_e) {
    return null;
  }
}

function getCurrentPageEntry() {
  if (!currentDocData || !Array.isArray(currentDocData.pages) || currentTranslationPageNum === null) {
    return null;
  }
  return currentDocData.pages.find((p) => Number(p.page_number) === Number(currentTranslationPageNum)) || null;
}

function hasUnsavedDraftForPage(pageNumber) {
  if (pageNumber === null || pageNumber === undefined) return false;
  if (!Object.prototype.hasOwnProperty.call(pageTranslationDrafts, pageNumber)) return false;
  const entry = currentDocData && Array.isArray(currentDocData.pages)
    ? currentDocData.pages.find((p) => Number(p.page_number) === Number(pageNumber))
    : null;
  if (!entry) return false;
  return String(pageTranslationDrafts[pageNumber]) !== String(entry.translated_text || '');
}

function showPageBarError(message) {
  const banner = document.getElementById('pageBarErrorBanner');
  const textEl = document.getElementById('pageBarErrorText');
  if (textEl) textEl.textContent = message || '';
  if (banner) banner.style.display = message ? 'block' : 'none';
}

function clearPageBarError() {
  const banner = document.getElementById('pageBarErrorBanner');
  const textEl = document.getElementById('pageBarErrorText');
  if (textEl) textEl.textContent = '';
  if (banner) banner.style.display = 'none';
}

function updateSaveButtonDirtyState() {
  const btnSave = document.getElementById('btnSavePageTranslation');
  if (!btnSave) return;
  const isDirty = hasUnsavedDraftForPage(currentTranslationPageNum);
  btnSave.classList.toggle('is-dirty', isDirty);
}

function updatePageStatusBadge(stateKey) {
  const badge = document.getElementById('pageStatusBadge');
  if (!badge) return;

  let resolvedState = stateKey;
  if (!resolvedState) {
    const errBanner = document.getElementById('pageBarErrorBanner');
    const hasVisibleError = Boolean(errBanner && errBanner.style && errBanner.style.display === 'block');
    const entry = getCurrentPageEntry();
    if (hasVisibleError) {
      resolvedState = 'error';
    } else if (!entry) {
      resolvedState = 'saved';
    } else if (hasUnsavedDraftForPage(entry.page_number)) {
      resolvedState = 'unsaved';
    } else if (entry.is_blank) {
      resolvedState = 'blank';
    } else {
      resolvedState = 'saved';
    }
  }

  badge.classList.remove('status-saved', 'status-unsaved', 'status-blank', 'status-loading', 'status-error');
  badge.classList.add(`status-${resolvedState}`);

  if (resolvedState === 'unsaved') {
    badge.textContent = t('page_status_unsaved', 'Chưa lưu');
  } else if (resolvedState === 'blank') {
    badge.textContent = t('page_status_blank', 'Trang trống');
  } else if (resolvedState === 'loading') {
    badge.textContent = t('page_status_loading', 'Đang xử lý...');
  } else if (resolvedState === 'error') {
    badge.textContent = t('page_status_error', 'Lỗi đồng bộ');
  } else {
    badge.textContent = canUseAuthenticatedPageApi()
      ? t('page_status_saved', 'Đã lưu')
      : t('page_status_saved_guest', 'Đã lưu tạm');
  }
}

function setPageBarLoading(busy, actionType = null) {
  isPageActionBusy = Boolean(busy);
  const btnSave = document.getElementById('btnSavePageTranslation');
  const btnReload = document.getElementById('btnReloadPageTranslation');
  const btnRetrans = document.getElementById('btnRetranslatePage');
  const btnPrev = document.getElementById('btnPagePrev');
  const btnNext = document.getElementById('btnPageNext');
  const selectEl = document.getElementById('pageSelectDropdown');

  [btnSave, btnReload, btnRetrans].forEach((btn) => {
    if (!btn) return;
    btn.disabled = isPageActionBusy;
    btn.classList.toggle('is-loading', isPageActionBusy);
  });

  if (selectEl) selectEl.disabled = isPageActionBusy;
  if (isPageActionBusy) {
    if (btnPrev) btnPrev.disabled = true;
    if (btnNext) btnNext.disabled = true;
    updatePageStatusBadge('loading');
  }

  const updateBtnLabel = (btn, key, fallback) => {
    if (!btn) return;
    const span = btn.querySelector ? btn.querySelector('span') : null;
    if (span) span.textContent = t(key, fallback);
  };

  if (isPageActionBusy && actionType === 'save') {
    updateBtnLabel(btnSave, 'page_btn_saving', 'Đang lưu...');
  } else {
    updateBtnLabel(btnSave, 'page_btn_save', 'Lưu trang');
  }

  if (isPageActionBusy && actionType === 'reload') {
    updateBtnLabel(btnReload, 'page_btn_reloading', 'Đang tải...');
  } else {
    updateBtnLabel(btnReload, 'page_btn_reload', 'Tải lại trang');
  }

  if (isPageActionBusy && actionType === 'retranslate') {
    updateBtnLabel(btnRetrans, 'page_btn_retranslating', 'Đang dịch...');
  } else {
    updateBtnLabel(btnRetrans, 'page_btn_retranslate', 'Dịch lại trang');
  }

  if (!isPageActionBusy) {
    renderPageTranslationBar();
  }
}

function renderPageTranslationBar() {
  const bar = document.getElementById('pageTranslationBar');
  if (!bar) return;

  if (!currentDocData) {
    bar.style.display = 'none';
    return;
  }

  const pages = Array.isArray(currentDocData.pages) ? currentDocData.pages : [];
  const hasPages = pages.length > 0;
  bar.style.display = 'flex';
  bar.setAttribute('data-page-mode', currentPageViewMode);

  const btnAll = document.getElementById('btnPageModeAll');
  const btnSingle = document.getElementById('btnPageModeSingle');
  const navControls = document.getElementById('pageNavControls');
  const barActions = document.getElementById('pageBarActions');

  if (btnAll) {
    const isAll = currentPageViewMode === 'all';
    btnAll.classList.toggle('active', isAll);
    btnAll.setAttribute('aria-pressed', isAll ? 'true' : 'false');
  }
  if (btnSingle) {
    const isSingle = currentPageViewMode === 'page' && hasPages;
    btnSingle.disabled = !hasPages;
    btnSingle.classList.toggle('active', isSingle);
    btnSingle.setAttribute('aria-pressed', isSingle ? 'true' : 'false');
    btnSingle.title = hasPages
      ? t('page_mode_single_title', 'Xem và chỉnh sửa kết quả dịch theo từng trang')
      : t('page_mode_unavailable_title', 'Bản ghi cũ chưa có dữ liệu tách theo từng trang');
  }

  const showSingleControls = currentPageViewMode === 'page' && hasPages;
  if (navControls) navControls.style.display = showSingleControls ? 'inline-flex' : 'none';
  if (barActions) barActions.style.display = showSingleControls ? 'inline-flex' : 'none';

  if (!showSingleControls) {
    return;
  }

  let activeIndex = pages.findIndex((p) => Number(p.page_number) === Number(currentTranslationPageNum));
  if (activeIndex < 0) {
    activeIndex = 0;
    currentTranslationPageNum = pages[0].page_number;
  }

  const selectEl = document.getElementById('pageSelectDropdown');
  if (selectEl) {
    selectEl.innerHTML = '';
    pages.forEach((p) => {
      if (typeof document.createElement === 'function' && typeof selectEl.appendChild === 'function') {
        const opt = document.createElement('option');
        opt.value = String(p.page_number);
        const baseLabel = t('page_label_item', `Trang ${p.page_number}`, { page: p.page_number });
        opt.textContent = p.is_blank
          ? `${baseLabel}${t('page_label_blank_suffix', ' (Trống)')}`
          : baseLabel;
        if (Number(p.page_number) === Number(currentTranslationPageNum)) {
          opt.selected = true;
        }
        selectEl.appendChild(opt);
      }
    });
    selectEl.value = String(currentTranslationPageNum);
  }

  const posEl = document.getElementById('pagePositionIndicator');
  if (posEl) {
    posEl.textContent = `${activeIndex + 1} / ${pages.length}`;
  }

  const btnPrev = document.getElementById('btnPagePrev');
  const btnNext = document.getElementById('btnPageNext');
  if (btnPrev) btnPrev.disabled = isPageActionBusy || activeIndex <= 0;
  if (btnNext) btnNext.disabled = isPageActionBusy || activeIndex >= pages.length - 1;

  updateSaveButtonDirtyState();
  if (!isPageActionBusy) {
    updatePageStatusBadge();
  }
}

function syncPreviewToPage(pageNumber) {
  if (
    typeof window === 'undefined' ||
    !window.pdfLinguaPreview ||
    typeof window.pdfLinguaPreview.goToPage !== 'function'
  ) {
    return;
  }
  const hasPdfDoc = typeof window.pdfLinguaPreview.getPdfDoc === 'function'
    ? Boolean(window.pdfLinguaPreview.getPdfDoc())
    : true;
  if (!hasPdfDoc) return;

  const targetNum = Number(pageNumber);
  const currentPreviewPage = typeof window.pdfLinguaPreview.getCurrentPage === 'function'
    ? Number(window.pdfLinguaPreview.getCurrentPage())
    : null;
  if (currentPreviewPage === targetNum) return;

  syncingPreviewTargetPage = targetNum;
  try {
    const maybePromise = window.pdfLinguaPreview.goToPage(targetNum);
    if (maybePromise && typeof maybePromise.finally === 'function') {
      maybePromise.finally(() => {
        if (syncingPreviewTargetPage === targetNum) {
          syncingPreviewTargetPage = null;
        }
      });
    } else {
      syncingPreviewTargetPage = null;
    }
  } catch (_e) {
    syncingPreviewTargetPage = null;
  }
}

function handlePreviewPageChange(previewPageNum) {
  const num = parseInt(previewPageNum, 10);
  if (isNaN(num) || num < 1) return;
  if (syncingPreviewTargetPage === num) {
    syncingPreviewTargetPage = null;
    return;
  }
  if (!currentDocData || currentPageViewMode !== 'page') return;

  const pages = Array.isArray(currentDocData.pages) ? currentDocData.pages : [];
  if (pages.length === 0) return;

  const matched = pages.find((p) => Number(p.page_number) === num);
  if (matched) {
    if (Number(currentTranslationPageNum) !== num) {
      selectTranslationPage(num, { fromPreview: true });
    }
  } else {
    showToast(
      t('page_toast_not_in_selection', `Trang ${num} không nằm trong danh sách trang đã dịch.`, { page: num }),
      'info'
    );
  }
}

function selectTranslationPage(pageNumber, options = {}) {
  if (!currentDocData || !Array.isArray(currentDocData.pages) || currentDocData.pages.length === 0) {
    return false;
  }

  const targetNum = parseInt(pageNumber, 10);
  const entry = currentDocData.pages.find((p) => Number(p.page_number) === targetNum);
  if (!entry) return false;

  currentTranslationPageNum = entry.page_number;

  const store = getWorkspaceSessionStorage();
  if (store) {
    try {
      store.setItem(PAGE_CURRENT_NUM_STORAGE_KEY, String(entry.page_number));
    } catch (_e) { }
  }

  const paneOriginal = document.getElementById('paneOriginal');
  const paneTranslated = document.getElementById('paneTranslated');
  setPaneText(paneOriginal, entry.original_text || '');
  if (paneTranslated) {
    const hasDraft = Object.prototype.hasOwnProperty.call(pageTranslationDrafts, entry.page_number);
    setPaneText(paneTranslated, hasDraft ? pageTranslationDrafts[entry.page_number] : (entry.translated_text || ''));
  }

  clearPageBarError();
  updateCounters();
  renderPageTranslationBar();

  if (!options.fromPreview) {
    syncPreviewToPage(entry.page_number);
  }
  return true;
}

function setPageViewMode(mode, options = {}) {
  const pages = (currentDocData && Array.isArray(currentDocData.pages)) ? currentDocData.pages : [];
  const requested = mode === 'page' ? 'page' : 'all';
  const targetMode = (requested === 'page' && pages.length > 0) ? 'page' : 'all';
  currentPageViewMode = targetMode;

  const store = getWorkspaceSessionStorage();
  if (store) {
    try {
      store.setItem(PAGE_VIEW_MODE_STORAGE_KEY, targetMode);
    } catch (_e) { }
  }

  if (targetMode === 'all') {
    const paneOriginal = document.getElementById('paneOriginal');
    const paneTranslated = document.getElementById('paneTranslated');
    setPaneText(paneOriginal, (currentDocData && currentDocData.original_text) || '');
    setPaneText(paneTranslated, (currentDocData && currentDocData.translated_text) || '');
    clearPageBarError();
    updateCounters();
    renderPageTranslationBar();
    return targetMode;
  }

  const targetPageNum = (
    currentTranslationPageNum !== null &&
    pages.some((p) => Number(p.page_number) === Number(currentTranslationPageNum))
  )
    ? currentTranslationPageNum
    : pages[0].page_number;

  selectTranslationPage(targetPageNum, options);
  return targetMode;
}

function prevTranslationPage() {
  if (!currentDocData || !Array.isArray(currentDocData.pages) || currentDocData.pages.length === 0) {
    return false;
  }
  const idx = currentDocData.pages.findIndex((p) => Number(p.page_number) === Number(currentTranslationPageNum));
  if (idx > 0) {
    return selectTranslationPage(currentDocData.pages[idx - 1].page_number);
  }
  return false;
}

function nextTranslationPage() {
  if (!currentDocData || !Array.isArray(currentDocData.pages) || currentDocData.pages.length === 0) {
    return false;
  }
  const idx = currentDocData.pages.findIndex((p) => Number(p.page_number) === Number(currentTranslationPageNum));
  if (idx >= 0 && idx < currentDocData.pages.length - 1) {
    return selectTranslationPage(currentDocData.pages[idx + 1].page_number);
  }
  return false;
}

async function loadHistoryPagesFromServer(historyId) {
  const targetHistoryId = historyId || (currentDocData && currentDocData.history_id);
  const authHeaders = getAuthHeaders();
  if (!targetHistoryId || !authHeaders || !authHeaders.Authorization) {
    return null;
  }

  clearPageBarError();
  setPageBarLoading(true, 'reload');

  try {
    const response = await fetch(`${getHistoryApiBaseUrl()}/${encodeURIComponent(targetHistoryId)}/pages`, {
      method: 'GET',
      headers: authHeaders,
    });

    let result = null;
    try {
      result = await response.json();
    } catch (_e) { }

    if (response.status === 401) {
      handleAuthError(result);
      return null;
    }

    if (!response.ok || !result || !result.success) {
      const errMsg = (result && (result.message || result.detail))
        || t('page_toast_load_pages_failed', 'Không thể tải danh sách kết quả theo từng trang.');
      showPageBarError(errMsg);
      updatePageStatusBadge('error');
      return null;
    }

    const serverPages = normalizeWorkspacePages(result.data && result.data.pages);
    if (currentDocData && Number(currentDocData.history_id) === Number(targetHistoryId)) {
      currentDocData.pages = serverPages;
      if (serverPages.length > 0) {
        const synced = rebuildAggregateDocumentText(serverPages);
        if (synced.translated_text) currentDocData.translated_text = synced.translated_text;
        if (currentTranslationPageNum === null) {
          currentTranslationPageNum = serverPages[0].page_number;
        }
      }
      saveWorkspaceDocToStorage(currentDocData);
    }
    return serverPages;
  } catch (err) {
    const errMsg = (err && err.message)
      || t('page_toast_load_pages_failed', 'Không thể tải danh sách kết quả theo từng trang.');
    showPageBarError(errMsg);
    updatePageStatusBadge('error');
    return null;
  } finally {
    setPageBarLoading(false);
  }
}

async function handleSaveCurrentPage() {
  const entry = getCurrentPageEntry();
  if (!entry) return false;

  const paneTranslated = document.getElementById('paneTranslated');
  const editedText = paneTranslated
    ? readPaneText(paneTranslated)
    : (Object.prototype.hasOwnProperty.call(pageTranslationDrafts, entry.page_number)
      ? pageTranslationDrafts[entry.page_number]
      : entry.translated_text);

  if (!editedText || !String(editedText).trim()) {
    const emptyMsg = t('page_toast_save_empty', `Nội dung bản dịch trang ${entry.page_number} không được để trống.`, { page: entry.page_number });
    showPageBarError(emptyMsg);
    updatePageStatusBadge('error');
    showToast(emptyMsg, 'error');
    return false;
  }

  clearPageBarError();

  // Authenticated user with server-side history_id -> PUT /api/history/{history_id}/pages/{page_number}
  if (canUseAuthenticatedPageApi()) {
    setPageBarLoading(true, 'save');
    try {
      const authHeaders = getAuthHeaders();
      const headers = Object.assign({ 'Content-Type': 'application/json' }, authHeaders);
      const url = `${getHistoryApiBaseUrl()}/${encodeURIComponent(currentDocData.history_id)}/pages/${encodeURIComponent(entry.page_number)}`;
      const response = await fetch(url, {
        method: 'PUT',
        headers: headers,
        body: JSON.stringify({
          translated_text: editedText,
          target_lang: currentDocData.target_lang || 'vi',
        }),
      });

      let result = null;
      try {
        result = await response.json();
      } catch (_e) { }

      if (response.status === 401) {
        handleAuthError(result);
        return false;
      }

      if (!response.ok || !result || !result.success) {
        throw new Error(
          (result && (result.message || result.detail))
          || t('page_toast_save_failed', `Không thể lưu kết quả dịch trang ${entry.page_number}.`, { page: entry.page_number })
        );
      }

      const savedItem = normalizeWorkspacePages([result.data])[0];
      if (savedItem) {
        const idx = currentDocData.pages.findIndex((p) => Number(p.page_number) === Number(entry.page_number));
        if (idx >= 0) {
          currentDocData.pages[idx] = savedItem;
        }
      }
      delete pageTranslationDrafts[entry.page_number];
      const synced = rebuildAggregateDocumentText(currentDocData.pages);
      currentDocData.translated_text = synced.translated_text;
      saveWorkspaceDocToStorage(currentDocData);
      updateCounters();
      updateExportUIState();
      showToast(
        t('page_toast_save_success', `Đã lưu kết quả dịch trang ${entry.page_number}!`, { page: entry.page_number }),
        'success'
      );
      return true;
    } catch (err) {
      const errMsg = (err && err.message)
        || t('page_toast_save_failed', `Không thể lưu kết quả dịch trang ${entry.page_number}.`, { page: entry.page_number });
      showPageBarError(errMsg);
      updatePageStatusBadge('error');
      showToast(errMsg, 'error');
      return false;
    } finally {
      setPageBarLoading(false);
    }
  }

  // Guest persistence via sessionStorage
  const idx = currentDocData.pages.findIndex((p) => Number(p.page_number) === Number(entry.page_number));
  if (idx >= 0) {
    currentDocData.pages[idx] = {
      ...currentDocData.pages[idx],
      translated_text: editedText,
      is_blank: false,
      status: 'edited',
      updated_at: new Date().toISOString(),
    };
  }
  delete pageTranslationDrafts[entry.page_number];
  const synced = rebuildAggregateDocumentText(currentDocData.pages);
  currentDocData.translated_text = synced.translated_text;
  saveGuestPagesSnapshot(currentDocData, currentDocData.pages);
  saveWorkspaceDocToStorage(currentDocData);
  updateCounters();
  updateExportUIState();
  renderPageTranslationBar();
  showToast(
    t('page_toast_save_guest_success', `Đã lưu tạm bản dịch trang ${entry.page_number} trong phiên hiện tại!`, { page: entry.page_number }),
    'success'
  );
  return true;
}

async function handleReloadCurrentPage() {
  const entry = getCurrentPageEntry();
  if (!entry) return false;

  clearPageBarError();

  // Authenticated user with server-side history_id -> GET /api/history/{history_id}/pages/{page_number}
  if (canUseAuthenticatedPageApi()) {
    setPageBarLoading(true, 'reload');
    try {
      const url = `${getHistoryApiBaseUrl()}/${encodeURIComponent(currentDocData.history_id)}/pages/${encodeURIComponent(entry.page_number)}`;
      const response = await fetch(url, {
        method: 'GET',
        headers: getAuthHeaders(),
      });

      let result = null;
      try {
        result = await response.json();
      } catch (_e) { }

      if (response.status === 401) {
        handleAuthError(result);
        return false;
      }

      if (!response.ok || !result || !result.success) {
        throw new Error(
          (result && (result.message || result.detail))
          || t('page_toast_reload_failed', `Không thể tải lại bản dịch trang ${entry.page_number}.`, { page: entry.page_number })
        );
      }

      const reloadedItem = normalizeWorkspacePages([result.data])[0];
      if (reloadedItem) {
        const idx = currentDocData.pages.findIndex((p) => Number(p.page_number) === Number(entry.page_number));
        if (idx >= 0) {
          currentDocData.pages[idx] = reloadedItem;
        }
        delete pageTranslationDrafts[entry.page_number];
        const paneOriginal = document.getElementById('paneOriginal');
        const paneTranslated = document.getElementById('paneTranslated');
        setPaneText(paneOriginal, reloadedItem.original_text || '');
        setPaneText(paneTranslated, reloadedItem.translated_text || '');
        const synced = rebuildAggregateDocumentText(currentDocData.pages);
        currentDocData.translated_text = synced.translated_text;
        saveWorkspaceDocToStorage(currentDocData);
      }
      updateCounters();
      updateExportUIState();
      showToast(
        t('page_toast_reload_success', `Đã tải lại bản dịch đã lưu của trang ${entry.page_number}!`, { page: entry.page_number }),
        'success'
      );
      return true;
    } catch (err) {
      const errMsg = (err && err.message)
        || t('page_toast_reload_failed', `Không thể tải lại bản dịch trang ${entry.page_number}.`, { page: entry.page_number });
      showPageBarError(errMsg);
      updatePageStatusBadge('error');
      showToast(errMsg, 'error');
      return false;
    } finally {
      setPageBarLoading(false);
    }
  }

  // Guest reload from sessionStorage snapshot
  const snapshot = loadGuestPagesSnapshot(currentDocData);
  const restored = (snapshot && snapshot.find((p) => Number(p.page_number) === Number(entry.page_number))) || entry;
  const idx = currentDocData.pages.findIndex((p) => Number(p.page_number) === Number(entry.page_number));
  if (idx >= 0) {
    currentDocData.pages[idx] = { ...restored };
  }
  delete pageTranslationDrafts[entry.page_number];
  const paneOriginal = document.getElementById('paneOriginal');
  const paneTranslated = document.getElementById('paneTranslated');
  setPaneText(paneOriginal, restored.original_text || '');
  setPaneText(paneTranslated, restored.translated_text || '');
  const synced = rebuildAggregateDocumentText(currentDocData.pages);
  currentDocData.translated_text = synced.translated_text;
  saveWorkspaceDocToStorage(currentDocData);
  updateCounters();
  updateExportUIState();
  renderPageTranslationBar();
  showToast(
    t('page_toast_reload_success', `Đã tải lại bản dịch đã lưu của trang ${entry.page_number}!`, { page: entry.page_number }),
    'success'
  );
  return true;
}

async function handleRetranslateCurrentPage() {
  const entry = getCurrentPageEntry();
  if (!entry) return false;

  if (!entry.original_text || !entry.original_text.trim()) {
    showToast(
      t('page_toast_retranslate_blank', `Trang ${entry.page_number} không có văn bản gốc để dịch lại.`, { page: entry.page_number }),
      'info'
    );
    return false;
  }

  const targetLangEl = document.getElementById('targetLangSelect');
  const newTargetLang = (targetLangEl && targetLangEl.value) || (currentDocData && currentDocData.target_lang) || 'vi';
  const docRef = currentDocData;
  const targetPageNum = entry.page_number;
  const docRetranslateSeqAtStart = retranslateRequestSeq;
  clearPageBarError();
  setPageBarLoading(true, 'retranslate');

  try {
    const authHeaders = getAuthHeaders();
    const headers = Object.assign({ 'Content-Type': 'application/json' }, authHeaders);
    const response = await fetch(`${API_BASE_URL}/retranslate`, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify({
        text: entry.original_text,
        target_lang: newTargetLang,
        source_lang: 'auto',
      }),
    });

    if (currentDocData !== docRef || retranslateRequestSeq !== docRetranslateSeqAtStart) {
      return false;
    }

    let result = null;
    try {
      result = await response.json();
    } catch (_e) { }

    if (currentDocData !== docRef || retranslateRequestSeq !== docRetranslateSeqAtStart) {
      return false;
    }

    if (response.status === 401) {
      handleAuthError(result);
      return false;
    }

    if (!response.ok || !result || !result.success) {
      throw new Error(
        (result && (result.message || result.detail))
        || t('page_toast_retranslate_failed', `Không thể dịch lại trang ${entry.page_number}.`, { page: entry.page_number })
      );
    }

    const newPageTranslated = (result.data && result.data.translated_text) || '';
    const idx = currentDocData.pages.findIndex((p) => Number(p.page_number) === Number(targetPageNum));
    if (idx >= 0) {
      currentDocData.pages[idx] = {
        ...currentDocData.pages[idx],
        translated_text: newPageTranslated,
        target_lang: newTargetLang,
        engine_used: (result.data && result.data.engine_used) || currentDocData.pages[idx].engine_used,
        status: 'edited',
        is_blank: false,
        updated_at: new Date().toISOString(),
      };
    }

    delete pageTranslationDrafts[targetPageNum];
    const paneTranslated = document.getElementById('paneTranslated');
    if (paneTranslated && currentPageViewMode === 'page' && Number(currentTranslationPageNum) === Number(targetPageNum)) {
      setPaneText(paneTranslated, newPageTranslated);
    }

    // Persist retranslated page immediately for Authenticated users or Guest sessionStorage
    if (canUseAuthenticatedPageApi()) {
      const saveUrl = `${getHistoryApiBaseUrl()}/${encodeURIComponent(currentDocData.history_id)}/pages/${encodeURIComponent(entry.page_number)}`;
      const saveRes = await fetch(saveUrl, {
        method: 'PUT',
        headers: headers,
        body: JSON.stringify({
          translated_text: newPageTranslated,
          target_lang: newTargetLang,
        }),
      });
      if (currentDocData !== docRef || retranslateRequestSeq !== docRetranslateSeqAtStart) {
        return false;
      }
      if (saveRes.ok) {
        try {
          const saveJson = await saveRes.json();
          if (currentDocData !== docRef || retranslateRequestSeq !== docRetranslateSeqAtStart) {
            return false;
          }
          if (saveJson && saveJson.success && saveJson.data && idx >= 0) {
            const savedNormalized = normalizeWorkspacePages([saveJson.data])[0];
            if (savedNormalized) currentDocData.pages[idx] = savedNormalized;
          }
        } catch (_e) { }
      }
    } else {
      saveGuestPagesSnapshot(currentDocData, currentDocData.pages);
    }

    const synced = rebuildAggregateDocumentText(currentDocData.pages);
    currentDocData.translated_text = synced.translated_text;
    saveWorkspaceDocToStorage(currentDocData);
    updateCounters();
    updateExportUIState();

    showToast(
      t('page_toast_retranslate_success', `Đã dịch lại trang ${entry.page_number} sang ${getLangName(newTargetLang)}!`, {
        page: entry.page_number,
        lang: getLangName(newTargetLang),
      }),
      'success'
    );
    return true;
  } catch (err) {
    const errMsg = (err && err.message)
      || t('page_toast_retranslate_failed', `Không thể dịch lại trang ${entry.page_number}.`, { page: entry.page_number });
    showPageBarError(errMsg);
    updatePageStatusBadge('error');
    showToast(errMsg, 'error');
    return false;
  } finally {
    setPageBarLoading(false);
  }
}

function initPageTranslationControls() {
  if (pageTranslationListenersInitialized) return;
  pageTranslationListenersInitialized = true;

  const btnAll = document.getElementById('btnPageModeAll');
  const btnSingle = document.getElementById('btnPageModeSingle');
  const btnPrev = document.getElementById('btnPagePrev');
  const btnNext = document.getElementById('btnPageNext');
  const selectEl = document.getElementById('pageSelectDropdown');
  const btnSave = document.getElementById('btnSavePageTranslation');
  const btnReload = document.getElementById('btnReloadPageTranslation');
  const btnRetrans = document.getElementById('btnRetranslatePage');

  if (btnAll) {
    btnAll.addEventListener('click', () => setPageViewMode('all'));
  }
  if (btnSingle) {
    btnSingle.addEventListener('click', () => setPageViewMode('page'));
  }
  if (btnPrev) {
    btnPrev.addEventListener('click', () => prevTranslationPage());
  }
  if (btnNext) {
    btnNext.addEventListener('click', () => nextTranslationPage());
  }
  if (selectEl) {
    selectEl.addEventListener('change', () => selectTranslationPage(selectEl.value));
  }
  if (btnSave) {
    btnSave.addEventListener('click', () => handleSaveCurrentPage());
  }
  if (btnReload) {
    btnReload.addEventListener('click', () => handleReloadCurrentPage());
  }
  if (btnRetrans) {
    btnRetrans.addEventListener('click', () => handleRetranslateCurrentPage());
  }

  // Subscribe to PDF Preview page change events for bidirectional sync
  if (
    typeof window !== 'undefined' &&
    window.pdfLinguaPreview &&
    typeof window.pdfLinguaPreview.onPageChange === 'function'
  ) {
    window.pdfLinguaPreview.onPageChange((pageNum) => {
      handlePreviewPageChange(pageNum);
    });
  } else if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pdfl:preview-page-change', (evt) => {
      if (evt && evt.detail && evt.detail.pageNumber) {
        handlePreviewPageChange(evt.detail.pageNumber);
      }
    });
  }

  // Re-render localized page dropdown labels & status badge on language switch
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('languageChanged', () => {
      if (currentDocData) {
        renderPageTranslationBar();
      }
    });
  }
}

// Expose globals for integration & testing
if (typeof window !== 'undefined') {
  window.pdfLinguaPageSelection = Object.assign(window.pdfLinguaPageSelection || {}, {
    initPageSelection,
    getSelectedPageMode,
    setPageSelectionMode,
    getPageSelectionValue,
    setPageRangeInput,
    validatePageSelection,
    resetPageSelection,
  });

  window.pdfLinguaWorkspace = Object.assign(window.pdfLinguaWorkspace || {}, {
    getAuthHeaders,
    handleAuthError,
    handleProcessPdf,
    handleRetranslate,
    triggerDownload,
    getOriginalContent,
    getTranslatedContent,
    getSummaryContent,
    setPaneText,
    readPaneText,
    updateExportUIState,
    updateSummaryExportState,
    showToast,
    syncBgWidgetToastOffset,
    cleanupProgressTracking,
    listenToJobProgress,
    renderWorkspace,
    resetToUpload,
    isProOrAdminUser,
    setViewMode,
    getViewMode: () => currentViewMode,
    setSplitMobileTab,
    getSplitMobileTab: () => currentSplitMobileTab,
    fetchDocumentPreview,
    getCurrentDocData: () => currentDocData,
    setCurrentDocData: (d) => {
      currentDocData = d;
      saveWorkspaceDocToStorage(d);
      updateExportUIState();
    },
    initPageSelection,
    getSelectedPageMode,
    setPageSelectionMode,
    getPageSelectionValue,
    setPageRangeInput,
    validatePageSelection,
    resetPageSelection,
    minimizeProgressModal,
    canMinimizeProgressModal,
    maximizeProgressModal,
    closeBgWidget,
    cancelActiveJob,
    handleJobCancelled,
    initBackgroundJobControls,
    getActiveJobId: () => currentActiveJobId,
    setActiveJobId: (id) => { currentActiveJobId = id; },
    getCurrentJobFileName: () => currentJobFileName,
    setCurrentJobFileName: (name) => { currentJobFileName = name; },
    recoverActiveJob,
    syncActiveJobOnVisible,
    notifyJobCompleted,
    checkIsOtherViewActive,
    getCompletedJobIds: () => completedJobIds,
    resetCompletedJobsCache: () => completedJobIds.clear(),
    ACTIVE_JOB_STORAGE_KEY,
    BG_MINIMIZED_STORAGE_KEY,
    PAGE_VIEW_MODE_STORAGE_KEY,
    PAGE_CURRENT_NUM_STORAGE_KEY,
    GUEST_PAGES_STORAGE_KEY,
    getEventSource: () => activeEventSource,
    getPollTimer: () => activePollTimer,
    initPageTranslationControls,
    renderPageTranslationBar,
    setPageViewMode,
    getPageViewMode: () => currentPageViewMode,
    selectTranslationPage,
    prevTranslationPage,
    nextTranslationPage,
    getCurrentTranslationPageNum: () => currentTranslationPageNum,
    getCurrentPageEntry,
    handlePreviewPageChange,
    loadHistoryPagesFromServer,
    handleSaveCurrentPage,
    handleReloadCurrentPage,
    handleRetranslateCurrentPage,
    normalizeWorkspacePages,
    rebuildAggregateDocumentText,
    loadGuestPagesSnapshot,
    saveGuestPagesSnapshot,
  });
  window.showToast = showToast;
}
