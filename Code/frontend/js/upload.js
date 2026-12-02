/**
 * PDF-Lingua - Upload & Dropzone Module
 * --------------------------------------------------------------------------
 * Handles PDF file selection via dropzone and file input, enforces role-based
 * client-side size limits (Guest/Free: 20MB, Pro/Admin: 100MB), and updates
 * dropzone instructions dynamically based on user authentication state.
 */

const ROLE_LIMITS = {
  guest: { maxFileSizeMb: 20, maxPages: 100, maxOcrPages: 100, label: 'Khách' },
  free: { maxFileSizeMb: 20, maxPages: 100, maxOcrPages: 100, label: 'Miễn phí' },
  pro: { maxFileSizeMb: 100, maxPages: 500, maxOcrPages: 500, label: 'Pro' },
  ultra: { maxFileSizeMb: 300, maxPages: 1000, maxOcrPages: 1000, label: 'Ultra' },
  admin: { maxFileSizeMb: 100, maxPages: 500, maxOcrPages: 500, label: 'Quản trị viên' },
};

const DEFAULT_LIMITS = ROLE_LIMITS.guest;

let selectedFile = null;
let batchQueue = [];
let resetFileSelection = () => {};
let addFilesToBatchQueue = () => ({ added: 0, skipped: 0, errors: [] });
let removeFileFromBatchQueue = () => false;
let clearBatchQueue = () => {};
let renderBatchQueueUI = () => {};

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isUploadPageLocked() {
  if (
    typeof window !== 'undefined' &&
    window.pdfLinguaUploadLock &&
    typeof window.pdfLinguaUploadLock.isLocked === 'function' &&
    window.pdfLinguaUploadLock.isLocked()
  ) {
    return true;
  }
  if (
    typeof window !== 'undefined' &&
    window.pdfLinguaBatchOrchestrator &&
    window.pdfLinguaBatchOrchestrator.isProcessing
  ) {
    return true;
  }
  return false;
}

function notifyUploadLocked() {
  const msg = (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function')
    ? window.i18n.t('upload_lock_queue_blocked')
    : 'Hàng đợi đang được xử lý. Không thể thay đổi tệp lúc này.';
  if (typeof showToast === 'function') {
    showToast(msg, 'warning');
  }
}

function syncUploadLockControls() {
  if (typeof document === 'undefined' || !document) return;
  const locked = isUploadPageLocked();
  const controlIds = [
    'btnSelectPdf',
    'btnRemoveFile',
    'btnAddMoreFiles',
    'btnClearBatchQueue',
    'pdfFileInput',
  ];
  controlIds.forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.disabled = locked;
  });

  const dropzone = document.getElementById('dropzoneCard');
  if (dropzone && dropzone.classList) {
    if (locked) dropzone.classList.add('is-upload-locked');
    else dropzone.classList.remove('is-upload-locked');
  }

  if (typeof document.querySelectorAll === 'function') {
    const removeButtons = document.querySelectorAll('.btn-queue-remove');
    if (removeButtons && typeof removeButtons.forEach === 'function') {
      removeButtons.forEach((btn) => {
        btn.disabled = locked;
      });
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  initDropzone();
  updateUploadLimitsUI();
  syncUploadLockControls();
});

// Listen to custom auth & upload lock change events
if (typeof window !== 'undefined') {
  window.addEventListener('pdfl:auth-change', (e) => {
    updateUploadLimitsUI(e && e.detail ? e.detail.user : null);
  });
  window.addEventListener('pdfl:upload-lock-change', () => {
    syncUploadLockControls();
    if (typeof renderBatchQueueUI === 'function') {
      renderBatchQueueUI();
    }
  });
  if (typeof document !== 'undefined') {
    document.addEventListener('languageChanged', () => {
      updateUploadLimitsUI();
      if (typeof renderBatchQueueUI === 'function') {
        renderBatchQueueUI();
      }
    });
  }
}

/**
 * Determine upload and processing limits based on the current user's role.
 * If user is not logged in, status is not ready, or role is unknown, defaults
 * safely to Guest/Free limits (20MB, 100 pages).
 *
 * NOTE: Frontend checks enhance UX; Backend is always the final authority for RBAC.
 */
function getCurrentUserLimits(user) {
  let role = 'guest';
  let targetUser = user;

  if (!targetUser) {
    try {
      if (typeof window !== 'undefined' && window.pdfLinguaAuth && typeof window.pdfLinguaAuth.getStoredUser === 'function') {
        targetUser = window.pdfLinguaAuth.getStoredUser();
      } else {
        const raw =
          (typeof localStorage !== 'undefined' && localStorage ? localStorage.getItem('pdfl_user') : null) ||
          (typeof sessionStorage !== 'undefined' && sessionStorage ? sessionStorage.getItem('pdfl_user') : null);
        targetUser = raw ? JSON.parse(raw) : null;
      }
    } catch (e) {
      targetUser = null;
    }
  }

  if (targetUser && targetUser.role) {
    const rawRole = String(targetUser.role).trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(ROLE_LIMITS, rawRole)) {
      role = rawRole;
    }
  }

  const config = ROLE_LIMITS[role] || DEFAULT_LIMITS;
  let label = config.label;
  if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function') {
    if (role === 'guest') label = window.i18n.t('role_guest');
    else if (role === 'free') label = window.i18n.t('role_free');
    else if (role === 'pro') label = window.i18n.t('role_pro');
    else if (role === 'ultra') label = window.i18n.t('role_ultra');
    else if (role === 'admin') label = window.i18n.t('role_admin');
  }
  return {
    role: role,
    maxFileSizeMb: config.maxFileSizeMb,
    maxFileSizeBytes: config.maxFileSizeMb * 1024 * 1024,
    maxPages: config.maxPages || 100,
    maxOcrPages: config.maxOcrPages || 100,
    label: label,
  };
}

/**
 * Dynamically updates dropzone banner limit text to reflect current role limits.
 * Also cleans up any previously selected file if it exceeds the new limits (e.g. after logout).
 */
function updateUploadLimitsUI(user) {
  const dropzoneLimitEl = document.getElementById('dropzoneLimitText') || document.querySelector('.dropzone-limit');
  const limits = getCurrentUserLimits(user);

  if (dropzoneLimitEl) {
    const isEn = (typeof window !== 'undefined' && window.i18n && typeof window.i18n.getLanguage === 'function')
      ? window.i18n.getLanguage() === 'en'
      : ((typeof i18n !== 'undefined' && typeof i18n.getLanguage === 'function')
        ? i18n.getLanguage() === 'en'
        : false);

    if (limits.role === 'ultra') {
      dropzoneLimitEl.innerHTML = isEn
        ? '<span class="badge-role role-ultra" style="font-size: 0.6875rem; padding: 0.1rem 0.4rem; vertical-align: middle; margin-right: 4px;">ULTRA</span> Max <strong>300 MB</strong>, up to <strong>1,000 pages</strong> / file'
        : '<span class="badge-role role-ultra" style="font-size: 0.6875rem; padding: 0.1rem 0.4rem; vertical-align: middle; margin-right: 4px;">ULTRA</span> Tệp tối đa <strong>300 MB</strong>, xử lý tối đa <strong>1.000 trang</strong> / tệp';
    } else if (limits.role === 'pro') {
      dropzoneLimitEl.innerHTML = isEn
        ? '<span class="badge-role role-pro" style="font-size: 0.6875rem; padding: 0.1rem 0.4rem; vertical-align: middle; margin-right: 4px;">PRO</span> Max <strong>100 MB</strong>, up to <strong>500 pages</strong> / file'
        : '<span class="badge-role role-pro" style="font-size: 0.6875rem; padding: 0.1rem 0.4rem; vertical-align: middle; margin-right: 4px;">PRO</span> Tệp tối đa <strong>100 MB</strong>, xử lý tối đa <strong>500 trang</strong> / tệp';
    } else if (limits.role === 'admin') {
      dropzoneLimitEl.innerHTML = isEn
        ? '<span class="badge-role role-admin" style="font-size: 0.6875rem; padding: 0.1rem 0.4rem; vertical-align: middle; margin-right: 4px;">ADMIN</span> Max <strong>100 MB</strong>, up to <strong>500 pages</strong> / file'
        : '<span class="badge-role role-admin" style="font-size: 0.6875rem; padding: 0.1rem 0.4rem; vertical-align: middle; margin-right: 4px;">QUẢN TRỊ VIÊN</span> Tệp tối đa <strong>100 MB</strong>, xử lý tối đa <strong>500 trang</strong> / tệp';
    } else if (limits.role === 'free') {
      dropzoneLimitEl.innerHTML = isEn
        ? 'Free tier max <strong>20 MB</strong>, up to <strong>100 pages</strong> / file (Upgrade to Pro for 100 MB / 500 pages)'
        : 'Tệp miễn phí tối đa <strong>20 MB</strong>, xử lý tối đa <strong>100 trang</strong> / tệp (Nâng cấp Pro để hỗ trợ 100 MB / 500 trang)';
    } else {
      // Guest (unauthenticated)
      dropzoneLimitEl.innerHTML = isEn
        ? 'Max <strong>20 MB</strong>, up to <strong>100 pages</strong> / file (Upgrade to Pro for 100 MB / 500 pages)'
        : 'Tệp tối đa <strong>20 MB</strong>, xử lý tối đa <strong>100 trang</strong> / tệp (Nâng cấp Pro để hỗ trợ 100 MB / 500 trang)';
    }
  }

  // If a file was selected or queue contains files exceeding new role limits (e.g. user logged out from Pro)
  // Do not reset or drop files while an upload/batch lock is active.
  if (!isUploadPageLocked()) {
    const oversizedItem = batchQueue.find(item => item.size > limits.maxFileSizeBytes);
    if (oversizedItem || (selectedFile && selectedFile.size > limits.maxFileSizeBytes)) {
      const prevSize = formatFileSize(oversizedItem ? oversizedItem.size : selectedFile.size);
      resetFileSelection();
      const msg = (window.i18n && typeof window.i18n.t === 'function')
        ? window.i18n.t('upload_file_deselected_toast', { size: prevSize, max: limits.maxFileSizeMb })
        : `Tệp đã chọn (${prevSize}) vượt quá giới hạn ${limits.maxFileSizeMb}MB của tài khoản hiện tại nên đã được hủy chọn.`;
      if (typeof showToast === 'function') {
        showToast(msg, 'info');
      } else if (typeof alert === 'function') {
        alert(msg);
      }
    }
  }
}

/**
 * Initialize Dropzone, Batch Queue, and file input handlers
 */
function initDropzone() {
  const dropzone = document.getElementById('dropzoneCard');
  const fileInput = document.getElementById('pdfFileInput');
  const btnSelectPdf = document.getElementById('btnSelectPdf');
  const dropzonePrompt = document.getElementById('dropzonePrompt');
  const dropzoneSelected = document.getElementById('dropzoneSelected');
  const previewFileName = document.getElementById('previewFileName');
  const previewFileSize = document.getElementById('previewFileSize');
  const btnRemoveFile = document.getElementById('btnRemoveFile');
  const btnAddMoreFiles = document.getElementById('btnAddMoreFiles');
  const btnClearBatchQueue = document.getElementById('btnClearBatchQueue');

  function isDuplicateFile(file) {
    if (!file || !batchQueue || batchQueue.length === 0) return false;
    return batchQueue.some((item) => item.name === file.name && item.size === file.size);
  }

  function validateFileForQueue(file, currentLimits) {
    if (!file) {
      return { valid: false, reason: 'empty', message: (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('common_error') : 'Tệp không hợp lệ.' };
    }
    const isPdf = Boolean(
      (file.name && file.name.toLowerCase().endsWith('.pdf')) ||
      file.type === 'application/pdf'
    );
    if (!isPdf) {
      return {
        valid: false,
        reason: 'format',
        message: (window.i18n && typeof window.i18n.t === 'function')
          ? window.i18n.t('upload_error_not_pdf', { name: file.name || 'Unknown' })
          : `Tệp "${file.name || 'Không rõ'}" không phải định dạng PDF (.pdf)!`,
      };
    }
    const limits = currentLimits || getCurrentUserLimits();
    if (file.size > limits.maxFileSizeBytes) {
      return {
        valid: false,
        reason: 'size',
        message: (window.i18n && typeof window.i18n.t === 'function')
          ? window.i18n.t('upload_error_size_limit', { size: formatFileSize(file.size), max: limits.maxFileSizeMb })
          : `Dung lượng tệp (${formatFileSize(file.size)}) vượt quá giới hạn ${limits.maxFileSizeMb}MB của tài khoản!`,
      };
    }
    if (isDuplicateFile(file)) {
      return {
        valid: false,
        reason: 'duplicate',
        message: (window.i18n && typeof window.i18n.t === 'function')
          ? window.i18n.t('upload_error_duplicate', { name: file.name })
          : `Tệp "${file.name}" đã có trong hàng đợi.`,
      };
    }
    return { valid: true };
  }

  renderBatchQueueUI = function () {
    const card = document.getElementById('batchQueueCard');
    const list = document.getElementById('batchQueueList');
    const countBadge = document.getElementById('batchQueueCount');
    const emptyEl = document.getElementById('batchQueueEmpty');

    const count = batchQueue.length;
    if (countBadge) {
      const isEn = (typeof i18n !== 'undefined' && typeof i18n.getLanguage === 'function')
        ? i18n.getLanguage() === 'en'
        : false;
      countBadge.textContent = isEn ? `${count} ${count === 1 ? 'file' : 'files'}` : `${count} tệp`;
    }

    if (emptyEl) {
      emptyEl.style.display = count === 0 ? 'flex' : 'none';
    }

    if (!list) return;

    if (count === 0) {
      list.innerHTML = '';
      if (card) card.style.display = 'none';
      return;
    }

    if (card) card.style.display = 'block';

    let html = '';
    const isBatchActive = isUploadPageLocked();

    batchQueue.forEach((item, index) => {
      const formattedSize = formatFileSize(item.size);
      const isProcessing = item.status === 'processing';
      const isDone = item.status === 'completed';
      const isFailed = item.status === 'failed';
      const showProgress = isProcessing || isDone || (item.progress > 0);
      const pct = Math.min(100, Math.max(0, Math.round(item.progress || (isDone ? 100 : 0))));

      html += `
        <div class="batch-queue-item ${isProcessing ? 'item-processing' : ''} ${isDone ? 'item-completed' : ''} ${isFailed ? 'item-failed' : ''}" data-id="${item.id}" data-index="${index}">
          <div class="queue-item-icon">
            <span class="badge-pdf-mini">PDF</span>
          </div>
          <div class="queue-item-details">
            <div class="queue-item-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</div>
            <div class="queue-item-meta">
              <span class="queue-item-size">${formattedSize}</span>
              <span class="queue-item-status status-${item.status}">${escapeHtml(item.statusText || ((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('upload_status_ready') : 'Sẵn sàng'))}</span>
              ${showProgress ? `<span class="queue-item-percent">${pct}%</span>` : ''}
            </div>
            ${showProgress ? `
            <div class="queue-item-progress-wrap">
              <div class="queue-item-progress-fill status-fill-${item.status}" style="width: ${pct}%;"></div>
            </div>` : ''}
          </div>
          <button type="button" class="btn-queue-remove" data-id="${item.id}" title="${(window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('upload_remove_queue_title', { name: escapeHtml(item.name) }) : `Xóa tệp ${escapeHtml(item.name)} khỏi hàng đợi`}" aria-label="${(window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('upload_remove_queue_aria') : 'Xóa tệp khỏi hàng đợi'}" ${isBatchActive ? 'disabled' : ''}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>
      `;
    });
    list.innerHTML = html;

    const removeButtons = list.querySelectorAll('.btn-queue-remove');
    if (removeButtons && typeof removeButtons.forEach === 'function') {
      removeButtons.forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = btn.getAttribute('data-id');
          removeFileFromBatchQueue(id);
        });
      });
    }
  };

  addFilesToBatchQueue = function (fileList) {
    if (isUploadPageLocked()) {
      notifyUploadLocked();
      return { added: 0, skipped: 0, errors: [], blocked: true };
    }
    if (!fileList) return { added: 0, skipped: 0, errors: [] };
    const files = Array.isArray(fileList) ? fileList : Array.from(fileList);
    if (files.length === 0) return { added: 0, skipped: 0, errors: [] };

    const limits = getCurrentUserLimits();
    const wasEmpty = (batchQueue.length === 0);
    let addedCount = 0;
    let skippedCount = 0;
    const errors = [];

    for (const file of files) {
      if (!file) continue;
      const validation = validateFileForQueue(file, limits);
      if (!validation.valid) {
        errors.push(validation.message);
        skippedCount++;
        if (typeof showToast === 'function') {
          showToast(validation.message, validation.reason === 'duplicate' ? 'warning' : 'error');
        } else if (typeof alert === 'function') {
          alert(validation.message);
        }
        if (validation.reason === 'size') {
          if (
            typeof window !== 'undefined' &&
            window.PDFLinguaPricing &&
            typeof window.PDFLinguaPricing.openQuotaExceededModal === 'function' &&
            limits.maxFileSizeMb < 100
          ) {
            window.PDFLinguaPricing.openQuotaExceededModal(validation.message);
          }
        }
        continue;
      }

      const queueItem = {
        id: 'batch_file_' + Date.now() + '_' + Math.random().toString(36).substr(2, 7),
        file: file,
        name: file.name,
        size: file.size,
        status: 'ready',
        statusText: 'Sẵn sàng',
      };
      batchQueue.push(queueItem);
      addedCount++;
    }

    if (batchQueue.length > 0) {
      selectedFile = batchQueue[0].file;

      if (previewFileName) previewFileName.textContent = selectedFile.name;
      if (previewFileSize) previewFileSize.textContent = formatFileSize(selectedFile.size);

      if (dropzonePrompt) dropzonePrompt.style.display = 'none';
      if (dropzoneSelected) dropzoneSelected.classList.add('active');

      // Only reset page selection if queue was previously empty
      if (wasEmpty && typeof window !== 'undefined' && window.pdfLinguaPageSelection && typeof window.pdfLinguaPageSelection.resetPageSelection === 'function') {
        window.pdfLinguaPageSelection.resetPageSelection();
      }
    }

    renderBatchQueueUI();

    return { added: addedCount, skipped: skippedCount, errors };
  };

  removeFileFromBatchQueue = function (idOrIdx) {
    if (isUploadPageLocked()) {
      notifyUploadLocked();
      return false;
    }
    let index = -1;
    if (typeof idOrIdx === 'number') {
      index = idOrIdx;
    } else if (typeof idOrIdx === 'string') {
      index = batchQueue.findIndex((item) => item.id === idOrIdx);
    }

    if (index < 0 || index >= batchQueue.length) return false;

    const prevSelected = selectedFile;
    batchQueue.splice(index, 1);

    if (batchQueue.length === 0) {
      resetFileSelection();
    } else {
      selectedFile = batchQueue[0].file;
      if (previewFileName) previewFileName.textContent = selectedFile.name;
      if (previewFileSize) previewFileSize.textContent = formatFileSize(selectedFile.size);
      renderBatchQueueUI();

      // If selectedFile actually changed due to removing the active file, reset page selection
      if (
        prevSelected !== selectedFile &&
        typeof window !== 'undefined' &&
        window.pdfLinguaPageSelection &&
        typeof window.pdfLinguaPageSelection.resetPageSelection === 'function'
      ) {
        window.pdfLinguaPageSelection.resetPageSelection();
      }
    }
    return true;
  };

  clearBatchQueue = function () {
    if (isUploadPageLocked()) {
      notifyUploadLocked();
      return false;
    }
    return resetFileSelection();
  };

  resetFileSelection = function () {
    if (isUploadPageLocked()) {
      notifyUploadLocked();
      return false;
    }
    batchQueue = [];
    selectedFile = null;
    if (fileInput) fileInput.value = '';
    if (previewFileName) previewFileName.textContent = '';
    if (previewFileSize) previewFileSize.textContent = '';
    if (dropzonePrompt) dropzonePrompt.style.display = 'flex';
    if (dropzoneSelected) dropzoneSelected.classList.remove('active');

    renderBatchQueueUI();

    if (typeof window !== 'undefined' && window.pdfLinguaPageSelection && typeof window.pdfLinguaPageSelection.resetPageSelection === 'function') {
      window.pdfLinguaPageSelection.resetPageSelection();
    }
    return true;
  };

  if (!dropzone || !fileInput) return;

  btnSelectPdf.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isUploadPageLocked()) {
      notifyUploadLocked();
      return;
    }
    fileInput.click();
  });

  dropzone.addEventListener('click', () => {
    if (isUploadPageLocked()) {
      notifyUploadLocked();
      return;
    }
    if (!selectedFile && batchQueue.length === 0) {
      fileInput.click();
    }
  });

  if (btnAddMoreFiles) {
    btnAddMoreFiles.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isUploadPageLocked()) {
        notifyUploadLocked();
        return;
      }
      fileInput.click();
    });
  }

  if (btnClearBatchQueue) {
    btnClearBatchQueue.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isUploadPageLocked()) {
        notifyUploadLocked();
        return;
      }
      clearBatchQueue();
    });
  }

  fileInput.addEventListener('change', (e) => {
    if (isUploadPageLocked()) {
      fileInput.value = '';
      notifyUploadLocked();
      return;
    }
    if (e.target.files && e.target.files.length > 0) {
      addFilesToBatchQueue(e.target.files);
      fileInput.value = '';
    }
  });

  ['dragenter', 'dragover'].forEach(eventName => {
    dropzone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (isUploadPageLocked()) {
        dropzone.classList.remove('dragover');
        return;
      }
      dropzone.classList.add('dragover');
    });
  });

  ['dragleave', 'drop'].forEach(eventName => {
    dropzone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.remove('dragover');
    });
  });

  dropzone.addEventListener('drop', (e) => {
    if (isUploadPageLocked()) {
      notifyUploadLocked();
      return;
    }
    const dt = e.dataTransfer;
    if (dt && dt.files && dt.files.length > 0) {
      addFilesToBatchQueue(dt.files);
    }
  });

  if (btnRemoveFile) {
    btnRemoveFile.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isUploadPageLocked()) {
        notifyUploadLocked();
        return;
      }
      resetFileSelection();
    });
  }

  function handleFile(file) {
    if (!file) return;
    addFilesToBatchQueue([file]);
  }
}

function formatFileSize(bytes) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// Expose globals for integration & testing
if (typeof window !== 'undefined') {
  window.pdfLinguaBatchQueue = {
    getQueue: () => [...batchQueue],
    getQueueCount: () => batchQueue.length,
    addFiles: (files) => addFilesToBatchQueue(files),
    addFile: (file) => addFilesToBatchQueue([file]),
    removeFile: (idOrIdx) => removeFileFromBatchQueue(idOrIdx),
    clearQueue: () => clearBatchQueue(),
    renderQueueUI: () => renderBatchQueueUI(),
    isDuplicate: (file) => (batchQueue.some(item => item.name === file.name && item.size === file.size)),
    validateFile: (file) => validateFileForQueue(file),
    updateItem: (id, updates) => {
      const item = batchQueue.find(i => i.id === id);
      if (item && updates) {
        Object.assign(item, updates);
        renderBatchQueueUI();
      }
    },
    getItem: (id) => batchQueue.find(i => i.id === id),
  };

  window.pdfLinguaUpload = Object.assign(window.pdfLinguaUpload || {}, {
    ROLE_LIMITS,
    DEFAULT_LIMITS,
    getCurrentUserLimits,
    updateUploadLimitsUI,
    formatFileSize,
    resetFileSelection: () => resetFileSelection(),
    getSelectedFile: () => selectedFile,
    setSelectedFile: (f) => {
      if (isUploadPageLocked()) {
        notifyUploadLocked();
        return false;
      }
      selectedFile = f;
      if (f && batchQueue.length === 0) {
        batchQueue = [{
          id: 'manual_' + Date.now(),
          file: f,
          name: f.name || 'manual.pdf',
          size: f.size || 0,
          status: 'ready',
          statusText: (window.i18n && typeof window.i18n.t === 'function')
            ? window.i18n.t('upload_status_ready')
            : 'Sẵn sàng',
        }];
        renderBatchQueueUI();
      }
      return true;
    },
    getBatchQueue: () => [...batchQueue],
    addFilesToQueue: (files) => addFilesToBatchQueue(files),
    removeFileFromQueue: (idOrIdx) => removeFileFromBatchQueue(idOrIdx),
    clearBatchQueue: () => clearBatchQueue(),
    handleFile: (f) => addFilesToBatchQueue([f]),
  });
}
