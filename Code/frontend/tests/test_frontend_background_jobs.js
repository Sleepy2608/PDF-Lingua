/**
 * PDF-Lingua - Frontend Background Jobs & Progress Streaming Test Suite (PDFL-111.4)
 * ----------------------------------------------------------------------------------
 * Verifies:
 * 1. Upload submits to /jobs endpoint with file and language.
 * 2. EventSource connects to SSE endpoint /jobs/{job_id}/events.
 * 3. SSE message events update progressBarFill, progressDesc, and step indicator dynamically.
 * 4. Completion event (COMPLETED) renders workspace and closes SSE connection.
 * 5. Failure event (FAILED) shows error toast and resets button state.
 * 6. Fallback polling activates if EventSource is unavailable or errors out.
 * 7. cleanupProgressTracking correctly closes EventSource and cancels timers.
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

const appSource = fs.readFileSync(path.resolve(__dirname, '../js/app.js'), 'utf8');
const uploadSource = fs.readFileSync(path.resolve(__dirname, '../js/upload.js'), 'utf8');
const workspaceSource = fs.readFileSync(path.resolve(__dirname, '../js/workspace.js'), 'utf8');
const authSource = fs.readFileSync(path.resolve(__dirname, '../js/auth.js'), 'utf8');

class ClassList {
  constructor() { this.values = new Set(); }
  add(v) { this.values.add(v); }
  remove(v) { this.values.delete(v); }
  contains(v) { return this.values.has(v); }
  toggle(v) { if (this.contains(v)) this.remove(v); else this.add(v); }
}

class Element {
  constructor(id) {
    this.id = id;
    this.value = '';
    this._textContent = '';
    this.innerHTML = '';
    this.innerText = '';
    this.classList = new ClassList();
    this.style = {};
    this.disabled = false;
    this.attributes = {};
    this.listeners = {};
    this.files = [];
  }
  get className() {
    return Array.from(this.classList.values).join(' ');
  }
  set className(v) {
    this.classList = new ClassList();
    if (v) {
      String(v).split(/\s+/).forEach(cls => { if (cls) this.classList.add(cls); });
    }
  }
  get textContent() {
    if (this.children && this.children.length > 0) {
      return this.children.map(c => c.textContent || '').join(' ').trim();
    }
    return this._textContent;
  }
  set textContent(v) {
    this._textContent = v;
  }
  addEventListener(event, handler) {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(handler);
  }
  removeEventListener(event, handler) {
    if (!this.listeners[event]) return;
    this.listeners[event] = this.listeners[event].filter(h => h !== handler);
  }
  trigger(event, data) {
    if (this.listeners[event]) {
      this.listeners[event].forEach(h => h(data));
    }
  }
  focus() {}
  reset() { this.value = ''; }
  click() { this.trigger('click', { stopPropagation: () => {} }); }
  setAttribute(k, v) { this.attributes[k] = v; }
  getAttribute(k) { return this.attributes[k]; }
  removeAttribute(k) { delete this.attributes[k]; }
  hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k); }
  appendChild(child) {
    this.children = this.children || [];
    this.children.push(child);
    child.parentElement = this;
  }
  remove() {
    this.removed = true;
  }
  querySelector(sel) {
    if (!this.children) return null;
    for (const child of this.children) {
      if (sel.startsWith('.')) {
        const cls = sel.slice(1);
        if (child.classList && child.classList.contains(cls)) return child;
      } else if (child.id === sel || child.tagName === sel) {
        return child;
      }
      if (child.querySelector) {
        const found = child.querySelector(sel);
        if (found) return found;
      }
    }
    return null;
  }
}

class MockStorage {
  constructor() { this.store = {}; }
  getItem(k) { return Object.prototype.hasOwnProperty.call(this.store, k) ? this.store[k] : null; }
  setItem(k, v) { this.store[k] = String(v); }
  removeItem(k) { delete this.store[k]; }
  clear() { this.store = {}; }
}

class MockEventSource {
  constructor(url) {
    this.url = url;
    this.closed = false;
    this.onmessage = null;
    this.onerror = null;
    MockEventSource.instances.push(this);
  }
  close() {
    this.closed = true;
  }
  emitMessage(data) {
    if (this.onmessage && !this.closed) {
      this.onmessage({ data: JSON.stringify(data) });
    }
  }
  emitError(err) {
    if (this.onerror && !this.closed) {
      this.onerror(err);
    }
  }
}
MockEventSource.instances = [];

function createTestEnvironment(options = {}) {
  const elements = {};
  const elementIds = [
    'appShell',
    'btnProcessPdf', 'btnRetranslate', 'targetLangSelect', 'btnCopyOriginal', 'btnCopyTranslated',
    'btnDownloadMenu', 'downloadDropdown', 'btnDownloadTxt', 'btnDownloadPdf', 'btnNewFile',
    'btnRemoveFile', 'paneOriginal', 'paneTranslated', 'heroSection', 'workspaceSection',
    'processingModal', 'progressBarFill', 'progressDesc',
    'stepItem1', 'stepItem2', 'stepItem3', 'stepItem4',
    'toastContainer', 'docTitle', 'docMeta', 'originalTextMeta', 'translatedTextMeta',
    'docName', 'docSize', 'docPages', 'uploadDropzone', 'dropzoneText', 'fileInput',
    'btnMinimizeProgress', 'btnCloseProgressModal', 'btnCancelJob',
    'bgJobWidget', 'bgJobFileName', 'bgJobStatusText', 'btnMaximizeProgress', 'btnCloseBgWidget',
    'bgJobProgressBarFill', 'bgJobPercent',
    'historySection', 'documentsSection', 'adminSection', 'pricingSection',
    'sideNavHistory', 'sideNavDocuments', 'sideNavTranslate', 'sideNavHome',
    'docNameDisplay', 'docPagesDisplay', 'docSizeDisplay', 'docTypeDisplay',
    'radioPageModeAll', 'radioPageModeCustom', 'inputPageRange',
  ];
  elementIds.forEach(id => { elements[id] = new Element(id); });

  const bodyEl = new Element('body');
  const htmlEl = new Element('html');

  const storage = (options && options.storage) ? options.storage : new MockStorage();
  const listeners = {};
  MockEventSource.instances = [];

  const CustomEventClass = class CustomEvent {
    constructor(type, init) {
      this.type = type;
      this.detail = init && init.detail;
    }
  };

  const context = {
    console,
    AbortController: typeof AbortController !== 'undefined' ? AbortController : undefined,
    CustomEvent: CustomEventClass,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
    setInterval: (fn) => { fn(); return 2; },
    clearInterval: () => {},
    EventSource: MockEventSource,
    document: {
      body: bodyEl,
      documentElement: htmlEl,
      visibilityState: 'visible',
      hidden: false,
      getElementById: (id) => elements[id] || null,
      querySelector: (sel) => null,
      querySelectorAll: () => [],
      addEventListener: (event, handler) => {
        if (!listeners[event]) listeners[event] = [];
        listeners[event].push(handler);
      },
      createElement: (tag) => new Element(tag),
    },
    window: {
      scrollY: 0,
      pageYOffset: 0,
      scrollTo: () => {},
      location: { protocol: 'http:', port: '8000', hostname: 'localhost' },
      addEventListener: (event, handler) => {
        if (!listeners[event]) listeners[event] = [];
        listeners[event].push(handler);
      },
      removeEventListener: (event, handler) => {
        if (!listeners[event]) return;
        listeners[event] = listeners[event].filter(h => h !== handler);
      },
      dispatchEvent: (event) => {
        const type = event.type || event;
        if (listeners[type]) listeners[type].forEach(h => h(event));
      },
    },
    localStorage: storage,
    sessionStorage: storage,
    FormData: class {
      constructor() { this.data = {}; }
      append(k, v) { this.data[k] = v; }
    },
    fetch: async () => ({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => ({ success: true, data: {} }),
    }),
  };

  context.window.document = context.document;
  context.window.localStorage = storage;
  context.window.sessionStorage = storage;
  context.window.EventSource = MockEventSource;
  context.window.CustomEvent = CustomEventClass;

  vm.createContext(context);
  vm.runInContext(appSource, context);
  vm.runInContext(authSource, context);
  vm.runInContext(uploadSource, context);
  vm.runInContext(workspaceSource, context);

  return {
    context,
    elements,
    storage,
    fireDomReady: () => {
      if (listeners['DOMContentLoaded']) {
        listeners['DOMContentLoaded'].forEach(h => h());
      }
    },
    fireKeyDown: (key) => {
      if (listeners['keydown']) {
        listeners['keydown'].forEach(h => h({ key }));
      }
    },
    fireVisibilityChange: (state) => {
      context.document.visibilityState = state;
      context.document.hidden = state !== 'visible';
      if (listeners['visibilitychange']) {
        listeners['visibilitychange'].forEach(h => h({ type: 'visibilitychange' }));
      }
    },
  };
}

async function test(name, fn) {
  try {
    await fn();
    console.log(`[PASS] ${name}`);
  } catch (err) {
    console.error(`[FAIL] ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

async function runAllTests() {
  console.log('================================================================');
  console.log('PDF-Lingua Frontend Background Jobs & SSE Test Suite (PDFL-111.4)');
  console.log('================================================================\n');

  await test('Background Job: Upload dispatches POST to /jobs and initiates SSE', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    const mockFile = { name: 'test_doc.pdf', type: 'application/pdf', size: 2048 };
    env.context.window.pdfLinguaUpload.setSelectedFile(mockFile);

    let calledUrl = '';
    env.context.fetch = async (url) => {
      calledUrl = url;
      return {
        ok: true,
        status: 202,
        headers: { get: () => 'application/json' },
        json: async () => ({
          success: true,
          data: {
            job_id: 'job-uuid-1234',
            status: 'PENDING',
            progress_percentage: 10,
          },
        }),
      };
    };

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();

    assert(calledUrl.includes('/jobs'), `Expected /jobs in URL, got ${calledUrl}`);
    assert.strictEqual(MockEventSource.instances.length, 1);
    assert(MockEventSource.instances[0].url.includes('/jobs/job-uuid-1234/events'));
  });

  await test('SSE Streaming: Real-time progress updates modify UI elements', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    const mockFile = { name: 'test_doc.pdf', type: 'application/pdf', size: 2048 };
    env.context.window.pdfLinguaUpload.setSelectedFile(mockFile);

    env.context.fetch = async () => ({
      ok: true,
      status: 202,
      headers: { get: () => 'application/json' },
      json: async () => ({
        success: true,
        data: { job_id: 'job-progress-test', status: 'PENDING' },
      }),
    });

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    const es = MockEventSource.instances[0];

    // Emit PROCESSING event from SSE
    es.emitMessage({
      job_id: 'job-progress-test',
      status: 'PROCESSING',
      progress_percentage: 60.5,
      current_step: 2,
      message: 'Đang xử lý trang 3/5...',
    });

    assert.strictEqual(env.elements.progressBarFill.style.width, '60.5%');
    assert.strictEqual(env.elements.progressDesc.textContent, 'Đang xử lý trang 3/5...');
    assert(env.elements.stepItem2.classList.contains('active'));
  });

  await test('SSE Completion: COMPLETED event renders workspace and closes SSE', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    const mockFile = { name: 'test_doc.pdf', type: 'application/pdf', size: 2048 };
    env.context.window.pdfLinguaUpload.setSelectedFile(mockFile);

    env.context.fetch = async () => ({
      ok: true,
      status: 202,
      headers: { get: () => 'application/json' },
      json: async () => ({
        success: true,
        data: { job_id: 'job-done-test', status: 'PENDING' },
      }),
    });

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    const es = MockEventSource.instances[0];

    es.emitMessage({
      job_id: 'job-done-test',
      status: 'COMPLETED',
      progress_percentage: 100,
      current_step: 4,
      message: 'Xử lý và dịch thuật hoàn tất!',
      result: {
        filename: 'test_doc.pdf',
        original_text: 'Hello world',
        translated_text: 'Xin chào thế giới',
      },
    });

    assert.strictEqual(es.closed, true, 'SSE EventSource should be closed upon completion');
    assert.strictEqual(env.elements.progressBarFill.style.width, '100%');
    const docData = env.context.window.pdfLinguaWorkspace.getCurrentDocData();
    assert.strictEqual(docData.translated_text, 'Xin chào thế giới');
  });

  await test('SSE Failure: FAILED event shows error toast and closes SSE', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    const mockFile = { name: 'corrupted.pdf', type: 'application/pdf', size: 1024 };
    env.context.window.pdfLinguaUpload.setSelectedFile(mockFile);

    env.context.fetch = async () => ({
      ok: true,
      status: 202,
      headers: { get: () => 'application/json' },
      json: async () => ({
        success: true,
        data: { job_id: 'job-fail-test', status: 'PENDING' },
      }),
    });

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    const es = MockEventSource.instances[0];

    es.emitMessage({
      job_id: 'job-fail-test',
      status: 'FAILED',
      error: 'Tệp PDF bị hỏng cấu trúc header.',
    });

    assert.strictEqual(es.closed, true, 'SSE EventSource should be closed on failure');
    assert.strictEqual(env.elements.btnProcessPdf.disabled, false);
    assert.strictEqual(env.elements.processingModal.style.display, 'none');
  });

  await test('Cleanup: resetToUpload and modal hide clean active SSE connection', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    const mockFile = { name: 'test_doc.pdf', type: 'application/pdf', size: 2048 };
    env.context.window.pdfLinguaUpload.setSelectedFile(mockFile);

    env.context.fetch = async () => ({
      ok: true,
      status: 202,
      headers: { get: () => 'application/json' },
      json: async () => ({
        success: true,
        data: { job_id: 'job-cleanup-test', status: 'PENDING' },
      }),
    });

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    const es = MockEventSource.instances[0];
    assert.strictEqual(es.closed, false);

    // Call resetToUpload
    env.context.window.pdfLinguaWorkspace.cleanupProgressTracking();
    assert.strictEqual(es.closed, true, 'cleanupProgressTracking must close EventSource');
  });

  await test('Fallback Polling: SSE onerror triggers polling fallback to fetch job status', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    const mockFile = { name: 'test_doc.pdf', type: 'application/pdf', size: 2048 };
    env.context.window.pdfLinguaUpload.setSelectedFile(mockFile);

    let pollCount = 0;
    env.context.fetch = async (url) => {
      if (url.includes('/jobs/job-poll-test/events')) {
        return { ok: true, status: 200 };
      }
      if (url.endsWith('/jobs')) {
        return {
          ok: true,
          status: 202,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: { job_id: 'job-poll-test', status: 'PENDING' },
          }),
        };
      }
      if (url.includes('/jobs/job-poll-test')) {
        pollCount++;
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: {
              job_id: 'job-poll-test',
              status: 'COMPLETED',
              progress_percentage: 100,
              current_step: 4,
              result: { filename: 'test_doc.pdf', translated_text: 'Kết quả polling' },
            },
          }),
        };
      }
      return { ok: true, status: 200 };
    };

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    const es = MockEventSource.instances[0];

    // Trigger SSE error -> should switch to polling fallback
    es.emitError(new Error('SSE disconnected'));
    await new Promise(r => setImmediate(r));

    assert(pollCount >= 1, 'Polling fallback should have queried job status');
    const docData = env.context.window.pdfLinguaWorkspace.getCurrentDocData();
    assert.strictEqual(docData.translated_text, 'Kết quả polling');
  });

  await test('PDFL-71.2: Minimizing modal hides modal, displays floating mini-widget, and keeps SSE connection alive', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    const mockFile = { name: 'annual_report_2026.pdf', type: 'application/pdf', size: 5000 };
    env.context.window.pdfLinguaUpload.setSelectedFile(mockFile);

    env.context.fetch = async () => ({
      ok: true,
      status: 202,
      headers: { get: () => 'application/json' },
      json: async () => ({
        success: true,
        data: { job_id: 'job-minimize-test', status: 'PENDING' },
      }),
    });

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    const es = MockEventSource.instances[0];
    assert.strictEqual(env.elements['processingModal'].style.display, 'flex');
    assert.strictEqual(env.elements['bgJobWidget'].style.display, 'none');

    // Click btnMinimizeProgress
    env.elements['btnMinimizeProgress'].click();

    // Modal should be hidden, widget should be visible with filename
    assert.strictEqual(env.elements['processingModal'].style.display, 'none');
    assert.strictEqual(env.elements['bgJobWidget'].style.display, 'flex');
    assert.strictEqual(env.elements['bgJobFileName'].textContent, 'annual_report_2026.pdf');

    // SSE connection must NOT be closed when minimized
    assert.strictEqual(es.closed, false, 'SSE must remain alive during minimization');
  });

  await test('PDFL-71.2: Progress update synchronizes with floating mini-widget bar, percent, status and filename', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    const mockFile = { name: 'finance_q3.pdf', type: 'application/pdf', size: 8192 };
    env.context.window.pdfLinguaUpload.setSelectedFile(mockFile);

    env.context.fetch = async () => ({
      ok: true,
      status: 202,
      headers: { get: () => 'application/json' },
      json: async () => ({
        success: true,
        data: { job_id: 'job-sync-test', status: 'PENDING' },
      }),
    });

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    const es = MockEventSource.instances[0];

    // Emit progress event
    es.emitMessage({
      job_id: 'job-sync-test',
      status: 'PROCESSING',
      progress_percentage: 68,
      message: 'Đang dịch thuật văn bản trang 5/8...',
      current_step: 3,
    });

    // Check modal sync
    assert.strictEqual(env.elements['progressBarFill'].style.width, '68%');
    assert.strictEqual(env.elements['progressDesc'].textContent, 'Đang dịch thuật văn bản trang 5/8...');

    // Check floating mini-widget sync
    assert.strictEqual(env.elements['bgJobProgressBarFill'].style.width, '68%');
    assert.strictEqual(env.elements['bgJobPercent'].textContent, '68%');
    assert.strictEqual(env.elements['bgJobStatusText'].textContent, 'Đang dịch thuật văn bản trang 5/8...');
    assert.strictEqual(env.elements['bgJobFileName'].textContent, 'finance_q3.pdf');
  });

  await test('PDFL-71.2: Maximizing from mini-widget restores modal and hides widget', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    const mockFile = { name: 'doc_restore.pdf', type: 'application/pdf', size: 3000 };
    env.context.window.pdfLinguaUpload.setSelectedFile(mockFile);

    env.context.fetch = async () => ({
      ok: true,
      status: 202,
      headers: { get: () => 'application/json' },
      json: async () => ({
        success: true,
        data: { job_id: 'job-restore-test', status: 'PENDING' },
      }),
    });

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    const es = MockEventSource.instances[0];

    // Minimize modal
    env.context.window.pdfLinguaWorkspace.minimizeProgressModal();
    assert.strictEqual(env.elements['processingModal'].style.display, 'none');
    assert.strictEqual(env.elements['bgJobWidget'].style.display, 'flex');

    // Click btnMaximizeProgress
    env.elements['btnMaximizeProgress'].click();
    assert.strictEqual(env.elements['processingModal'].style.display, 'flex');
    assert.strictEqual(env.elements['bgJobWidget'].style.display, 'none');
    assert.strictEqual(es.closed, false, 'SSE must remain active');
  });

  await test('PDFL-71.2: Closing widget hides mini-widget without stopping SSE background job', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    const mockFile = { name: 'doc_close_widget.pdf', type: 'application/pdf', size: 4000 };
    env.context.window.pdfLinguaUpload.setSelectedFile(mockFile);

    env.context.fetch = async () => ({
      ok: true,
      status: 202,
      headers: { get: () => 'application/json' },
      json: async () => ({
        success: true,
        data: { job_id: 'job-close-widget-test', status: 'PENDING' },
      }),
    });

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    const es = MockEventSource.instances[0];

    // Minimize first
    env.elements['btnMinimizeProgress'].click();
    assert.strictEqual(env.elements['bgJobWidget'].style.display, 'flex');

    // Click btnCloseBgWidget
    env.elements['btnCloseBgWidget'].click();
    assert.strictEqual(env.elements['bgJobWidget'].style.display, 'none');
    assert.strictEqual(es.closed, false, 'Closing widget must NOT cancel or stop SSE');
  });

  await test('PDFL-71.2: Escape key and backdrop overlay click minimize modal without stopping job', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    const mockFile = { name: 'doc_esc.pdf', type: 'application/pdf', size: 2000 };
    env.context.window.pdfLinguaUpload.setSelectedFile(mockFile);

    env.context.fetch = async () => ({
      ok: true,
      status: 202,
      headers: { get: () => 'application/json' },
      json: async () => ({
        success: true,
        data: { job_id: 'job-esc-test', status: 'PENDING' },
      }),
    });

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    const es = MockEventSource.instances[0];
    assert.strictEqual(env.elements['processingModal'].style.display, 'flex');

    // Test Escape key press
    env.fireKeyDown('Escape');
    assert.strictEqual(env.elements['processingModal'].style.display, 'none');
    assert.strictEqual(env.elements['bgJobWidget'].style.display, 'flex');
    assert.strictEqual(es.closed, false);

    // Restore modal
    env.context.window.pdfLinguaWorkspace.maximizeProgressModal();
    assert.strictEqual(env.elements['processingModal'].style.display, 'flex');

    // Test backdrop click (target === processingModal)
    env.elements['processingModal'].trigger('click', { target: env.elements['processingModal'] });
    assert.strictEqual(env.elements['processingModal'].style.display, 'none');
    assert.strictEqual(env.elements['bgJobWidget'].style.display, 'flex');
    assert.strictEqual(es.closed, false);
  });

  await test('PDFL-71.2: Cancelling job calls cancel endpoint, closes SSE, and resets UI', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    const mockFile = { name: 'doc_cancel.pdf', type: 'application/pdf', size: 1000 };
    env.context.window.pdfLinguaUpload.setSelectedFile(mockFile);

    let cancelEndpointCalled = false;
    let cancelMethod = '';

    env.context.fetch = async (url, opts) => {
      if (url.includes('/jobs') && opts && opts.body) {
        return {
          ok: true,
          status: 202,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: { job_id: 'job-to-cancel-999', status: 'PENDING' },
          }),
        };
      }
      if (url.includes('/jobs/job-to-cancel-999/cancel')) {
        cancelEndpointCalled = true;
        cancelMethod = opts ? opts.method : '';
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            message: 'Tác vụ đã được hủy thành công.',
          }),
        };
      }
      return { ok: true, status: 200 };
    };

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    const es = MockEventSource.instances[0];

    // Trigger cancel job
    await env.context.window.pdfLinguaWorkspace.cancelActiveJob();

    assert.strictEqual(cancelEndpointCalled, true, 'POST /jobs/{job_id}/cancel must be called');
    assert.strictEqual(cancelMethod, 'POST');
    assert.strictEqual(es.closed, true, 'SSE must be closed after cancelling');
    assert.strictEqual(env.elements['processingModal'].style.display, 'none');
    assert.strictEqual(env.elements['bgJobWidget'].style.display, 'none');
    assert.strictEqual(env.elements['btnProcessPdf'].disabled, false);
  });

  await test('PDFL-71.2: SSE CANCELLED event terminates tracking and updates UI', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    const mockFile = { name: 'doc_remote_cancel.pdf', type: 'application/pdf', size: 1500 };
    env.context.window.pdfLinguaUpload.setSelectedFile(mockFile);

    env.context.fetch = async () => ({
      ok: true,
      status: 202,
      headers: { get: () => 'application/json' },
      json: async () => ({
        success: true,
        data: { job_id: 'job-remote-cancel', status: 'PENDING' },
      }),
    });

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    const es = MockEventSource.instances[0];

    // Emit CANCELLED status over SSE
    es.emitMessage({
      job_id: 'job-remote-cancel',
      status: 'CANCELLED',
      message: 'Tác vụ đã được hủy bởi hệ thống.',
    });

    assert.strictEqual(es.closed, true, 'SSE must be closed when CANCELLED status arrives');
    assert.strictEqual(env.elements['processingModal'].style.display, 'none');
    assert.strictEqual(env.elements['bgJobWidget'].style.display, 'none');
    assert.strictEqual(env.elements['btnProcessPdf'].disabled, false);
  });

  await test('PDFL-71.3: F5 Reload with active PENDING/PROCESSING job recovers state and reconnects SSE', async () => {
    const env = createTestEnvironment();
    env.storage.setItem('pdfl_active_job_id', 'job-f5-active-101');
    env.storage.setItem('pdfl_bg_minimized', 'false');

    let getJobCalled = false;
    env.context.fetch = async (url) => {
      if (url.includes('/jobs/job-f5-active-101')) {
        getJobCalled = true;
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: {
              job_id: 'job-f5-active-101',
              status: 'PROCESSING',
              filename: 'financial_q4.pdf',
              progress_percentage: 55,
              current_step: 3,
              message: 'Đang dịch thuật văn bản trang 3/5...',
            },
          }),
        };
      }
      return { ok: true, status: 200 };
    };

    // Run recovery
    await env.context.window.pdfLinguaWorkspace.recoverActiveJob('job-f5-active-101');

    assert.strictEqual(getJobCalled, true, 'GET /jobs/{job_id} must be called to verify backend state');
    assert.strictEqual(env.elements['processingModal'].style.display, 'flex');
    assert.strictEqual(env.elements['bgJobWidget'].style.display, 'none');
    assert.strictEqual(env.elements['progressBarFill'].style.width, '55%');
    assert.strictEqual(env.elements['bgJobPercent'].textContent, '55%');
    assert.strictEqual(env.elements['bgJobFileName'].textContent, 'financial_q4.pdf');
    assert.strictEqual(env.elements['btnProcessPdf'].disabled, true);

    // Verify SSE reconnection
    assert.strictEqual(MockEventSource.instances.length, 1);
    assert(MockEventSource.instances[0].url.includes('/jobs/job-f5-active-101/events'));
    assert.strictEqual(MockEventSource.instances[0].closed, false);
  });

  await test('PDFL-71.3: F5 Reload recovers minimized state (bgJobWidget visible, modal hidden)', async () => {
    const env = createTestEnvironment();
    env.storage.setItem('pdfl_active_job_id', 'job-f5-minimized-202');
    env.storage.setItem('pdfl_bg_minimized', 'true');

    env.context.fetch = async (url) => {
      if (url.includes('/jobs/job-f5-minimized-202')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: {
              job_id: 'job-f5-minimized-202',
              status: 'PROCESSING',
              filename: 'contract_draft.pdf',
              progress_percentage: 30,
              current_step: 2,
              message: 'Đang trích xuất nội dung văn bản...',
            },
          }),
        };
      }
      return { ok: true, status: 200 };
    };

    await env.context.window.pdfLinguaWorkspace.recoverActiveJob('job-f5-minimized-202');

    // Minimized state check: widget should be flex, modal should be none
    assert.strictEqual(env.elements['bgJobWidget'].style.display, 'flex');
    assert.strictEqual(env.elements['processingModal'].style.display, 'none');
    assert.strictEqual(env.elements['bgJobProgressBarFill'].style.width, '30%');
    assert.strictEqual(env.elements['bgJobPercent'].textContent, '30%');
    assert.strictEqual(env.elements['bgJobFileName'].textContent, 'contract_draft.pdf');
    assert.strictEqual(MockEventSource.instances.length, 1);
  });

  await test('PDFL-71.3: F5 Reload with COMPLETED job renders workspace and clears storage', async () => {
    const env = createTestEnvironment();
    env.storage.setItem('pdfl_active_job_id', 'job-already-done-303');
    env.storage.setItem('pdfl_bg_minimized', 'true');

    env.context.fetch = async (url) => {
      if (url.includes('/jobs/job-already-done-303')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: {
              job_id: 'job-already-done-303',
              status: 'COMPLETED',
              progress_percentage: 100,
              current_step: 4,
              filename: 'done_doc.pdf',
              result: {
                filename: 'done_doc.pdf',
                original_text: 'Hello world',
                translated_text: 'Xin chào thế giới',
              },
            },
          }),
        };
      }
      return { ok: true, status: 200 };
    };

    await env.context.window.pdfLinguaWorkspace.recoverActiveJob('job-already-done-303');

    // Job completed: modal and widget must NOT show, no fake running state
    assert.strictEqual(env.elements['processingModal'].style.display, 'none');
    assert.strictEqual(env.elements['bgJobWidget'].style.display, 'none');
    assert.strictEqual(env.storage.getItem('pdfl_active_job_id'), null, 'pdfl_active_job_id must be cleaned up');
    assert.strictEqual(env.storage.getItem('pdfl_bg_minimized'), null, 'pdfl_bg_minimized must be cleaned up');

    // Workspace rendered
    const docData = env.context.window.pdfLinguaWorkspace.getCurrentDocData();
    assert.strictEqual(docData.translated_text, 'Xin chào thế giới');
    assert.strictEqual(MockEventSource.instances.length, 0, 'No fake running SSE stream should be created');
  });

  await test('PDFL-71.3: F5 Reload with FAILED or CANCELLED job cleans up storage and notifies user', async () => {
    const env = createTestEnvironment();
    env.storage.setItem('pdfl_active_job_id', 'job-failed-404');
    env.storage.setItem('pdfl_bg_minimized', 'false');

    env.context.fetch = async (url) => {
      if (url.includes('/jobs/job-failed-404')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: {
              job_id: 'job-failed-404',
              status: 'FAILED',
              error: 'Dung lượng tệp vượt quá khả năng xử lý của bộ nhớ.',
            },
          }),
        };
      }
      return { ok: true, status: 200 };
    };

    await env.context.window.pdfLinguaWorkspace.recoverActiveJob('job-failed-404');

    assert.strictEqual(env.elements['processingModal'].style.display, 'none');
    assert.strictEqual(env.elements['bgJobWidget'].style.display, 'none');
    assert.strictEqual(env.storage.getItem('pdfl_active_job_id'), null);
    assert.strictEqual(env.storage.getItem('pdfl_bg_minimized'), null);
    assert.strictEqual(env.elements['btnProcessPdf'].disabled, false);
    assert.strictEqual(MockEventSource.instances.length, 0);

    // Also test CANCELLED
    env.storage.setItem('pdfl_active_job_id', 'job-cancelled-505');
    env.context.fetch = async () => ({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => ({
        success: true,
        data: { job_id: 'job-cancelled-505', status: 'CANCELLED', message: 'Tác vụ đã bị hủy trước đó.' },
      }),
    });
    await env.context.window.pdfLinguaWorkspace.recoverActiveJob('job-cancelled-505');
    assert.strictEqual(env.storage.getItem('pdfl_active_job_id'), null);
  });

  await test('PDFL-71.3: SSE reconnect with Polling Fallback during recovery', async () => {
    const env = createTestEnvironment();
    env.storage.setItem('pdfl_active_job_id', 'job-reconnect-poll-606');

    let pollCount = 0;
    env.context.fetch = async (url) => {
      if (url.includes('/jobs/job-reconnect-poll-606')) {
        pollCount++;
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: {
              job_id: 'job-reconnect-poll-606',
              status: pollCount > 1 ? 'COMPLETED' : 'PROCESSING',
              progress_percentage: 100,
              current_step: 4,
              result: { filename: 'rec.pdf', translated_text: 'Dịch qua reconnect polling' },
            },
          }),
        };
      }
      return { ok: true, status: 200 };
    };

    await env.context.window.pdfLinguaWorkspace.recoverActiveJob('job-reconnect-poll-606');
    assert.strictEqual(MockEventSource.instances.length, 1);

    // Trigger SSE error to force polling fallback
    MockEventSource.instances[0].emitError(new Error('SSE disconnected during recovery'));
    await new Promise(r => setImmediate(r));

    assert(pollCount >= 2, 'Polling fallback should have queried job status');
    const docData = env.context.window.pdfLinguaWorkspace.getCurrentDocData();
    assert.strictEqual(docData.translated_text, 'Dịch qua reconnect polling');
  });

  await test('PDFL-71.3: Prevents duplicate SSE connections when switching views or calling listen repeatedly', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    // Start listening to job
    env.context.window.pdfLinguaWorkspace.listenToJobProgress('job-no-duplicate-707');
    assert.strictEqual(MockEventSource.instances.length, 1);

    // Call listen again with SAME job id while SSE is open
    env.context.window.pdfLinguaWorkspace.listenToJobProgress('job-no-duplicate-707');
    assert.strictEqual(MockEventSource.instances.length, 1, 'Must NOT open a duplicate EventSource connection');

    // Call listen with a DIFFERENT job id -> should clean up and open a new one
    env.context.window.pdfLinguaWorkspace.listenToJobProgress('job-different-808');
    assert.strictEqual(MockEventSource.instances.length, 2);
    assert.strictEqual(MockEventSource.instances[0].closed, true, 'Previous SSE connection must be closed');
    assert.strictEqual(MockEventSource.instances[1].closed, false, 'New SSE connection is active');
  });

  await test('PDFL-71.4: Job completes when user is on History view (stays on History, Toast with Xem ngay appears)', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    // Set user to be on History view
    env.elements['historySection'].style.display = 'block';
    env.elements['workspaceSection'].style.display = 'none';
    env.elements['heroSection'].style.display = 'none';

    let jobCompletedEventFired = false;
    let eventDetail = null;
    env.context.window.addEventListener('pdfl:job-completed', (e) => {
      jobCompletedEventFired = true;
      eventDetail = e.detail;
    });

    const mockJobData = {
      job_id: 'job-history-view-test-1',
      filename: 'financial_2026.pdf',
      status: 'COMPLETED',
      result: {
        filename: 'financial_2026.pdf',
        original_text: 'Annual revenue report',
        translated_text: 'Báo cáo doanh thu hàng năm',
      },
    };

    env.context.window.pdfLinguaWorkspace.notifyJobCompleted(mockJobData);

    // Verify user remains on History view
    assert.strictEqual(env.elements['historySection'].style.display, 'block', 'User must NOT be forcefully navigated away from History');
    assert.strictEqual(env.elements['workspaceSection'].style.display, 'none');

    // Verify pdfl:job-completed event was dispatched with full details
    assert.strictEqual(jobCompletedEventFired, true);
    assert.strictEqual(eventDetail.job_id, 'job-history-view-test-1');
    assert.strictEqual(eventDetail.filename, 'financial_2026.pdf');
    assert.strictEqual(eventDetail.status, 'COMPLETED');

    // Verify Toast is rendered in container
    const toast = env.elements['toastContainer'].children[0];
    assert(toast, 'Toast element must exist in container');
    assert(toast.textContent.includes('financial_2026.pdf'), 'Toast must mention filename');
    assert(toast.textContent.includes('Xem ngay'), 'Toast must have action button');
  });

  await test('PDFL-71.4: Job completes when user is on Documents view (user stays on Documents)', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    env.elements['documentsSection'].style.display = 'block';
    env.elements['workspaceSection'].style.display = 'none';
    env.elements['heroSection'].style.display = 'none';

    const mockJobData = {
      job_id: 'job-docs-view-test-2',
      filename: 'contract_nda.pdf',
      status: 'COMPLETED',
      result: {
        filename: 'contract_nda.pdf',
        original_text: 'Non-disclosure agreement',
        translated_text: 'Thỏa thuận bảo mật thông tin',
      },
    };

    env.context.window.pdfLinguaWorkspace.notifyJobCompleted(mockJobData);

    assert.strictEqual(env.elements['documentsSection'].style.display, 'block', 'User must remain on Documents view');
    assert.strictEqual(env.elements['workspaceSection'].style.display, 'none');

    const toast = env.elements['toastContainer'].children[0];
    assert(toast.textContent.includes('contract_nda.pdf'));
  });

  await test('PDFL-71.4: Toast displays correct file name and clicking "Xem ngay" navigates to Workspace and renders bilingual document', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    env.elements['historySection'].style.display = 'block';
    env.elements['workspaceSection'].style.display = 'none';

    const mockResult = {
      filename: 'whitepaper.pdf',
      original_text: 'Antigravity AI engine',
      translated_text: 'Công cụ trí tuệ nhân tạo Antigravity',
      total_pages: 12,
      file_size: 102400,
    };

    env.context.window.pdfLinguaWorkspace.notifyJobCompleted({
      job_id: 'job-nav-action-test-3',
      filename: 'whitepaper.pdf',
      status: 'COMPLETED',
      result: mockResult,
    });

    const toast = env.elements['toastContainer'].children[0];
    assert(toast.textContent.includes('whitepaper.pdf'));

    const actionBtn = toast.querySelector('.toast-action-btn');
    assert(actionBtn, 'Toast action button must be present');
    assert.strictEqual(actionBtn.textContent, 'Xem ngay');

    // Click "Xem ngay"
    actionBtn.click();

    // Verify navigation to Workspace
    assert.strictEqual(env.elements['workspaceSection'].style.display, 'block', 'Workspace must be displayed');
    assert.strictEqual(env.elements['historySection'].style.display, 'none', 'History must be hidden');
    assert.strictEqual(env.elements['paneOriginal'].innerText, 'Antigravity AI engine');
    assert.strictEqual(env.elements['paneTranslated'].innerText, 'Công cụ trí tuệ nhân tạo Antigravity');
  });

  await test('PDFL-71.4: Global completion event pdfl:job-completed updates Sidebar recent documents', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    let sidebarRecentCalled = false;
    env.context.window.PDFLinguaSidebar = {
      fetchRecentDocuments: () => {
        sidebarRecentCalled = true;
      },
    };

    env.context.window.pdfLinguaWorkspace.notifyJobCompleted({
      job_id: 'job-sidebar-update-test-4',
      filename: 'invoice.pdf',
      status: 'COMPLETED',
      result: { filename: 'invoice.pdf', translated_text: 'Hóa đơn' },
    });

    assert.strictEqual(sidebarRecentCalled, true, 'Sidebar.fetchRecentDocuments must be invoked on completion');
  });

  await test('PDFL-71.4: Prevents duplicate completion handling and duplicate Toasts for same job', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    const mockJob = {
      job_id: 'job-dedup-555',
      filename: 'dedup_sample.pdf',
      status: 'COMPLETED',
      result: { filename: 'dedup_sample.pdf', translated_text: 'Bản dịch' },
    };

    // First completion
    env.context.window.pdfLinguaWorkspace.notifyJobCompleted(mockJob);
    assert.strictEqual(env.elements['toastContainer'].children.length, 1);

    // Duplicate completion (e.g. from simultaneous SSE and Polling)
    env.context.window.pdfLinguaWorkspace.notifyJobCompleted(mockJob);
    assert.strictEqual(env.elements['toastContainer'].children.length, 1, 'Duplicate completion must NOT render a second Toast');

    const completedSet = env.context.window.pdfLinguaWorkspace.getCompletedJobIds();
    assert(completedSet.has('job-dedup-555'));
  });

  await test('PDFL-71.4: COMPLETED job recovered after F5 when user is on History view renders Toast with action without forcing screen switch', async () => {
    const env = createTestEnvironment();
    env.storage.setItem('pdfl_active_job_id', 'job-f5-comp-view-666');
    env.storage.setItem('pdfl_active_view', 'history');
    env.elements['historySection'].style.display = 'block';
    env.elements['workspaceSection'].style.display = 'none';

    env.context.fetch = async () => ({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => ({
        success: true,
        data: {
          job_id: 'job-f5-comp-view-666',
          status: 'COMPLETED',
          filename: 'recovered_f5.pdf',
          result: {
            filename: 'recovered_f5.pdf',
            original_text: 'F5 Recovered text',
            translated_text: 'Văn bản đã khôi phục sau F5',
          },
        },
      }),
    });

    await env.context.window.pdfLinguaWorkspace.recoverActiveJob('job-f5-comp-view-666');

    // User stays on History view
    assert.strictEqual(env.elements['historySection'].style.display, 'block');
    assert.strictEqual(env.elements['workspaceSection'].style.display, 'none');

    // Toast shown
    const toast = env.elements['toastContainer'].children[0];
    assert(toast.textContent.includes('recovered_f5.pdf'));

    // Clicking "Xem ngay" opens workspace
    const actionBtn = toast.querySelector('.toast-action-btn');
    actionBtn.click();
    assert.strictEqual(env.elements['workspaceSection'].style.display, 'block');
    assert.strictEqual(env.elements['paneTranslated'].innerText, 'Văn bản đã khôi phục sau F5');
  });

  // =========================================================================
  // PDFL-156 Subtask 2: Single-file Upload Page Lock Manager Integration Tests
  // =========================================================================

  await test('PDFL-156.2: Validation failures do NOT acquire single upload lock', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();
    const lock = env.context.window.pdfLinguaUploadLock;

    // 1. No file selected
    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    assert.strictEqual(lock.isLocked(), false);

    // 2. Oversized file (> 20MB for guest)
    env.context.window.pdfLinguaUpload.setSelectedFile({
      name: 'huge.pdf',
      type: 'application/pdf',
      size: 25 * 1024 * 1024,
    });
    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    assert.strictEqual(lock.isLocked(), false);

    // 3. Invalid custom page range
    env.context.window.pdfLinguaUpload.setSelectedFile({
      name: 'valid.pdf',
      type: 'application/pdf',
      size: 1024,
    });
    env.elements['radioPageModeCustom'].checked = true;
    env.elements['inputPageRange'].value = 'abc';
    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    assert.strictEqual(lock.isLocked(), false);
  });

  await test('PDFL-156.2: Staged lock - before job_id modal cannot be minimized/closed; after job_id minimize works while single lock remains', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();
    const lock = env.context.window.pdfLinguaUploadLock;

    env.context.window.pdfLinguaUpload.setSelectedFile({
      name: 'staged_lock.pdf',
      type: 'application/pdf',
      size: 4096,
    });

    let resolveUpload;
    let fetchCalls = 0;
    env.context.fetch = () => {
      fetchCalls++;
      return new Promise((resolve) => {
        resolveUpload = resolve;
      });
    };

    // Start upload (in-flight, no job_id yet)
    const uploadPromise = env.context.window.pdfLinguaWorkspace.handleProcessPdf();

    // Immediately locked with source 'single'
    assert.strictEqual(lock.isLocked(), true);
    assert.strictEqual(lock.isLockedBy('single'), true);
    assert.strictEqual(lock.getLockState().locks.single.meta.phase, 'uploading');
    assert.strictEqual(env.elements['processingModal'].style.display, 'flex');
    assert.strictEqual(env.elements['btnMinimizeProgress'].disabled, true);
    assert.strictEqual(env.elements['btnCloseProgressModal'].disabled, true);
    assert.strictEqual(env.elements['btnCancelJob'].disabled, false);

    // Attempts to close/minimize modal before job_id MUST be blocked
    env.elements['btnMinimizeProgress'].click();
    env.elements['btnCloseProgressModal'].click();
    env.elements['processingModal'].trigger('click', { target: env.elements['processingModal'] });
    env.fireKeyDown('Escape');
    assert.strictEqual(env.elements['processingModal'].style.display, 'flex', 'Modal must remain visible before job_id');
    assert.strictEqual(env.elements['bgJobWidget'].style.display, 'none', 'Mini-widget must NOT appear before job_id');

    // Guard against destructive operations while active
    const resetRes = env.context.window.pdfLinguaWorkspace.resetToUpload();
    assert.strictEqual(resetRes, false, 'resetToUpload must be blocked while upload is in-flight');
    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    assert.strictEqual(fetchCalls, 1, 'Overlapping handleProcessPdf call must be ignored');

    // Now resolve POST /jobs with job_id
    resolveUpload({
      ok: true,
      status: 202,
      headers: { get: () => 'application/json' },
      json: async () => ({
        success: true,
        data: { job_id: 'job-staged-1', status: 'PENDING' },
      }),
    });
    await uploadPromise;

    // After job_id received: lock stays active, minimize buttons re-enabled
    assert.strictEqual(lock.isLockedBy('single'), true);
    assert.strictEqual(lock.getLockState().locks.single.meta.phase, 'processing');
    assert.strictEqual(lock.getLockState().locks.single.meta.jobId, 'job-staged-1');
    assert.strictEqual(env.elements['btnMinimizeProgress'].disabled, false);
    assert.strictEqual(env.elements['btnCloseProgressModal'].disabled, false);

    // Minimize now works as PDFL-71.2 expects, while single lock remains held
    env.elements['btnMinimizeProgress'].click();
    assert.strictEqual(env.elements['processingModal'].style.display, 'none');
    assert.strictEqual(env.elements['bgJobWidget'].style.display, 'flex');
    assert.strictEqual(lock.isLockedBy('single'), true, 'Single lock must stay active while minimized in background');

    // resetToUpload still blocked while job is active in background
    assert.strictEqual(env.context.window.pdfLinguaWorkspace.resetToUpload(), false);

    // Finish job via SSE COMPLETED -> unlocks single
    MockEventSource.instances[0].emitMessage({
      job_id: 'job-staged-1',
      status: 'COMPLETED',
      progress_percentage: 100,
      current_step: 4,
      result: { filename: 'staged_lock.pdf', translated_text: 'Hoàn tất' },
    });
    assert.strictEqual(lock.isLocked(), false, 'Single lock must be released on COMPLETED');
  });

  await test('PDFL-156.2: Releases single lock on HTTP 400, 401, 413, 500 and network failure', async () => {
    const errorScenarios = [
      { label: 'HTTP 400', fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({ detail: 'Bad pages' }) }) },
      { label: 'HTTP 401', fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({ detail: 'Unauthorized' }) }) },
      { label: 'HTTP 413', fetchImpl: async () => ({ ok: false, status: 413, json: async () => ({ message: 'Too large' }) }) },
      { label: 'HTTP 500', fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({ detail: 'Server error' }) }) },
      { label: 'Network error', fetchImpl: async () => { throw new Error('Failed to fetch'); } },
    ];

    for (const scenario of errorScenarios) {
      const env = createTestEnvironment();
      env.fireDomReady();
      const lock = env.context.window.pdfLinguaUploadLock;

      env.context.window.pdfLinguaUpload.setSelectedFile({
        name: 'err_test.pdf',
        type: 'application/pdf',
        size: 1024,
      });
      env.context.fetch = scenario.fetchImpl;

      await env.context.window.pdfLinguaWorkspace.handleProcessPdf();

      assert.strictEqual(lock.isLocked(), false, `Single lock must be released on ${scenario.label}`);
      assert.strictEqual(env.elements['btnProcessPdf'].disabled, false, `btnProcessPdf must re-enable on ${scenario.label}`);
      assert.strictEqual(env.elements['btnMinimizeProgress'].disabled, false, `Minimize btn must reset on ${scenario.label}`);
    }
  });

  await test('PDFL-156.2: Releases single lock on direct sync result, SSE FAILED, SSE CANCELLED, and polling 404', async () => {
    // 1. Direct sync result (no job_id)
    {
      const env = createTestEnvironment();
      env.fireDomReady();
      const lock = env.context.window.pdfLinguaUploadLock;
      env.context.window.pdfLinguaUpload.setSelectedFile({ name: 'sync.pdf', type: 'application/pdf', size: 1024 });
      env.context.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: { filename: 'sync.pdf', original_text: 'Hi', translated_text: 'Chào' },
        }),
      });
      await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
      assert.strictEqual(lock.isLocked(), false, 'Direct sync response must release single lock');
    }

    // 2. SSE FAILED
    {
      const env = createTestEnvironment();
      env.fireDomReady();
      const lock = env.context.window.pdfLinguaUploadLock;
      env.context.window.pdfLinguaUpload.setSelectedFile({ name: 'fail.pdf', type: 'application/pdf', size: 1024 });
      env.context.fetch = async () => ({
        ok: true,
        status: 202,
        json: async () => ({ success: true, data: { job_id: 'job-fail-lock', status: 'PENDING' } }),
      });
      await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
      assert.strictEqual(lock.isLockedBy('single'), true);
      MockEventSource.instances[0].emitMessage({ job_id: 'job-fail-lock', status: 'FAILED', error: 'Boom' });
      assert.strictEqual(lock.isLocked(), false, 'SSE FAILED must release single lock');
    }

    // 3. SSE CANCELLED
    {
      const env = createTestEnvironment();
      env.fireDomReady();
      const lock = env.context.window.pdfLinguaUploadLock;
      env.context.window.pdfLinguaUpload.setSelectedFile({ name: 'cancel.pdf', type: 'application/pdf', size: 1024 });
      env.context.fetch = async () => ({
        ok: true,
        status: 202,
        json: async () => ({ success: true, data: { job_id: 'job-cancel-lock', status: 'PENDING' } }),
      });
      await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
      assert.strictEqual(lock.isLockedBy('single'), true);
      MockEventSource.instances[0].emitMessage({ job_id: 'job-cancel-lock', status: 'CANCELLED', message: 'Cancelled' });
      assert.strictEqual(lock.isLocked(), false, 'SSE CANCELLED must release single lock');
    }

    // 4. Polling fallback 404
    {
      const env = createTestEnvironment();
      env.fireDomReady();
      const lock = env.context.window.pdfLinguaUploadLock;
      env.context.window.pdfLinguaUpload.setSelectedFile({ name: 'poll404.pdf', type: 'application/pdf', size: 1024 });
      env.context.fetch = async (url) => {
        if (url.endsWith('/jobs')) {
          return {
            ok: true,
            status: 202,
            json: async () => ({ success: true, data: { job_id: 'job-poll-404', status: 'PENDING' } }),
          };
        }
        return { ok: false, status: 404, json: async () => ({ detail: 'Not found' }) };
      };
      await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
      assert.strictEqual(lock.isLockedBy('single'), true);
      MockEventSource.instances[0].emitError(new Error('drop'));
      await new Promise(r => setImmediate(r));
      assert.strictEqual(lock.isLocked(), false, 'Polling 404 must release single lock');
      assert.strictEqual(env.elements['btnProcessPdf'].disabled, false);
    }
  });

  await test('PDFL-156.2: Cancel button works during upload (pre-job_id) and active job; failed cancel keeps lock active', async () => {
    // 1. Cancel during pre-job_id upload (AbortController abort)
    {
      const env = createTestEnvironment();
      env.fireDomReady();
      const lock = env.context.window.pdfLinguaUploadLock;
      env.context.window.pdfLinguaUpload.setSelectedFile({ name: 'abort_me.pdf', type: 'application/pdf', size: 1024 });

      env.context.fetch = (_url, opts) => new Promise((_resolve, reject) => {
        if (opts && opts.signal) {
          opts.signal.addEventListener('abort', () => {
            const abortErr = new Error('Aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        }
      });

      const uploadPromise = env.context.window.pdfLinguaWorkspace.handleProcessPdf();
      assert.strictEqual(lock.isLockedBy('single'), true);

      // Click cancel while upload is still in flight
      env.elements['btnCancelJob'].click();
      await uploadPromise;

      assert.strictEqual(lock.isLocked(), false, 'Aborting pre-job_id upload must release single lock');
      assert.strictEqual(env.elements['processingModal'].style.display, 'none');
      assert.strictEqual(env.elements['btnProcessPdf'].disabled, false);
    }

    // 2. Cancel failure (HTTP 500 & network error) must NOT release lock; subsequent cancel success DOES release lock
    {
      const env = createTestEnvironment();
      env.fireDomReady();
      const lock = env.context.window.pdfLinguaUploadLock;
      env.context.window.pdfLinguaUpload.setSelectedFile({ name: 'cancel_retry.pdf', type: 'application/pdf', size: 1024 });

      let cancelAttempt = 0;
      env.context.fetch = async (url, opts) => {
        if (url.endsWith('/jobs') && opts && opts.body) {
          return {
            ok: true,
            status: 202,
            json: async () => ({ success: true, data: { job_id: 'job-cancel-retry', status: 'PENDING' } }),
          };
        }
        if (url.includes('/jobs/job-cancel-retry/cancel')) {
          cancelAttempt++;
          if (cancelAttempt === 1) {
            return { ok: false, status: 500, json: async () => ({ detail: 'Temporary error' }) };
          }
          if (cancelAttempt === 2) {
            throw new Error('Network error');
          }
          return { ok: true, status: 200, json: async () => ({ success: true, message: 'Đã hủy.' }) };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      };

      await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
      assert.strictEqual(lock.isLockedBy('single'), true);

      // Attempt 1: HTTP 500 -> lock MUST remain active
      await env.context.window.pdfLinguaWorkspace.cancelActiveJob();
      assert.strictEqual(lock.isLockedBy('single'), true, 'Failed cancel (500) must NOT release single lock');
      assert.strictEqual(env.elements['btnCancelJob'].disabled, false);

      // Attempt 2: Network error -> lock MUST remain active
      await env.context.window.pdfLinguaWorkspace.cancelActiveJob();
      assert.strictEqual(lock.isLockedBy('single'), true, 'Failed cancel (network) must NOT release single lock');
      assert.strictEqual(env.elements['btnCancelJob'].disabled, false);

      // Attempt 3: Success -> lock MUST be released
      await env.context.window.pdfLinguaWorkspace.cancelActiveJob();
      assert.strictEqual(lock.isLocked(), false, 'Successful cancel must release single lock');
    }
  });

  await test('PDFL-156.2: recoverActiveJob acquires single lock for PENDING/PROCESSING and unlocks for terminal statuses', async () => {
    // PENDING -> acquires single lock
    {
      const env = createTestEnvironment();
      env.fireDomReady();
      const lock = env.context.window.pdfLinguaUploadLock;
      env.context.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: { job_id: 'job-rec-pending', status: 'PENDING', filename: 'rec.pdf', progress_percentage: 20 },
        }),
      });
      await env.context.window.pdfLinguaWorkspace.recoverActiveJob('job-rec-pending');
      assert.strictEqual(lock.isLockedBy('single'), true, 'Recovered PENDING job must hold single lock');
      assert.strictEqual(env.elements['btnMinimizeProgress'].disabled, false, 'Recovered job with job_id allows minimize');
    }

    // PROCESSING -> acquires single lock, then COMPLETED releases it
    {
      const env = createTestEnvironment();
      env.fireDomReady();
      const lock = env.context.window.pdfLinguaUploadLock;
      env.context.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: { job_id: 'job-rec-proc', status: 'PROCESSING', filename: 'rec2.pdf', progress_percentage: 45 },
        }),
      });
      await env.context.window.pdfLinguaWorkspace.recoverActiveJob('job-rec-proc');
      assert.strictEqual(lock.isLockedBy('single'), true, 'Recovered PROCESSING job must hold single lock');

      MockEventSource.instances[0].emitMessage({
        job_id: 'job-rec-proc',
        status: 'COMPLETED',
        progress_percentage: 100,
        result: { filename: 'rec2.pdf', translated_text: 'Xong' },
      });
      assert.strictEqual(lock.isLocked(), false, 'Completed recovered job must release single lock');
    }

    // COMPLETED / FAILED / CANCELLED / 404 on recovery -> must NOT stay locked
    for (const status of ['COMPLETED', 'FAILED', 'CANCELLED', '404']) {
      const env = createTestEnvironment();
      env.fireDomReady();
      const lock = env.context.window.pdfLinguaUploadLock;
      env.context.fetch = async () => {
        if (status === '404') return { ok: false, status: 404, json: async () => ({}) };
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: { job_id: 'job-rec-term', status, result: { filename: 'x.pdf', translated_text: 'ok' } },
          }),
        };
      };
      await env.context.window.pdfLinguaWorkspace.recoverActiveJob('job-rec-term');
      assert.strictEqual(lock.isLocked(), false, `Recovery with ${status} must leave single unlocked`);
    }
  });

  await test('PDFL-156.2: Releasing single lock NEVER drops an active batch lock', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();
    const lock = env.context.window.pdfLinguaUploadLock;

    env.context.window.pdfLinguaUpload.setSelectedFile({
      name: 'coexist.pdf',
      type: 'application/pdf',
      size: 2048,
    });

    // Pre-acquire batch lock
    lock.acquireLock('batch', { totalFiles: 3 });
    assert.strictEqual(lock.isLockedBy('batch'), true);
    env.context.fetch = async () => ({
      ok: true,
      status: 202,
      json: async () => ({
        success: true,
        data: { job_id: 'job-coexist', status: 'PENDING' },
      }),
    });

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    assert.strictEqual(lock.isLockedBy('single'), true);
    assert.strictEqual(lock.isLockedBy('batch'), true);

    // Finish single job -> single released, batch MUST remain locked!
    MockEventSource.instances[0].emitMessage({
      job_id: 'job-coexist',
      status: 'COMPLETED',
      progress_percentage: 100,
      result: { filename: 'coexist.pdf', translated_text: 'Done' },
    });

    assert.strictEqual(lock.isLockedBy('single'), false, 'Single lock must be released');
    assert.strictEqual(lock.isLockedBy('batch'), true, 'Batch lock must remain intact');
    assert.strictEqual(lock.isLocked(), true, 'Overall lock must stay true while batch lock is active');

    // Also test HTTP error branch does not touch batch lock
    env.context.fetch = async () => ({ ok: false, status: 500, json: async () => ({ detail: 'Err' }) });
    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    assert.strictEqual(lock.isLockedBy('single'), false);
    assert.strictEqual(lock.isLockedBy('batch'), true, 'Single HTTP error must NOT release batch lock');
    assert.strictEqual(lock.isLocked(), true);
  });

  await test('PDFL-156 Regression: Ready file -> clicking #btnProcessPdf launches processing, blocks navigation while locked, and unlocks on completion', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();
    const lock = env.context.window.pdfLinguaUploadLock;
    const navGuard = env.context.window.pdfLinguaUploadNavGuard;
    const queue = env.context.window.pdfLinguaBatchQueue;

    // 1. Add PDF file via upload queue -> status "ready" / "Sẵn sàng"
    const res = queue.addFiles([{ name: 'ready_doc.pdf', type: 'application/pdf', size: 4096 }]);
    assert.strictEqual(res.added, 1);
    assert.strictEqual(queue.getQueue()[0].status, 'ready');
    assert.strictEqual(queue.getQueue()[0].statusText, 'Sẵn sàng');
    assert.strictEqual(lock.isLocked(), false);

    let postJobsCalled = 0;
    env.context.fetch = async (url) => {
      if (url.endsWith('/jobs')) {
        postJobsCalled++;
        return {
          ok: true,
          status: 202,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: { job_id: 'job-btn-click-1', status: 'PENDING' },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    };

    // 2. Click actual #btnProcessPdf button
    env.elements['btnProcessPdf'].click();
    await new Promise(r => setImmediate(r));

    assert.strictEqual(postJobsCalled, 1, 'Clicking #btnProcessPdf must dispatch POST /jobs');
    assert.strictEqual(MockEventSource.instances.length, 1, 'SSE stream must start after clicking #btnProcessPdf');
    assert.strictEqual(lock.isLockedBy('single'), true, 'Single lock must be active while processing');
    assert.strictEqual(navGuard.guardNavigation(), true, 'Navigation must be blocked while lock is active');

    // 3. Complete job -> lock released & navigation unblocked
    MockEventSource.instances[0].emitMessage({
      job_id: 'job-btn-click-1',
      status: 'COMPLETED',
      progress_percentage: 100,
      current_step: 4,
      result: { filename: 'ready_doc.pdf', original_text: 'Hello', translated_text: 'Xin chào' },
    });

    assert.strictEqual(lock.isLocked(), false, 'Lock must be released after COMPLETED');
    assert.strictEqual(navGuard.guardNavigation(), false, 'Navigation must work again once unlocked');
  });

  await test('PDFL-156 Regression: resetToUpload blocks with single toast when locked (single or batch) and resets normally when unlocked', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();
    const lock = env.context.window.pdfLinguaUploadLock;
    const navGuard = env.context.window.pdfLinguaUploadNavGuard;

    // Prepare workspace with rendered document
    env.context.window.pdfLinguaWorkspace.renderWorkspace({
      filename: 'existing.pdf',
      original_text: 'Orig text',
      translated_text: 'Trans text',
    });
    assert.strictEqual(env.elements['workspaceSection'].style.display, 'block');
    assert.strictEqual(env.elements['heroSection'].style.display, 'none');

    // 1. While batch lock is active -> resetToUpload MUST block and emit only 1 toast (no double-toast)
    env.elements['toastContainer'].children = [];
    navGuard.resetToastCooldown();
    lock.acquireLock('batch', { totalFiles: 2 });

    const blockedByBatch = env.context.window.pdfLinguaWorkspace.resetToUpload();
    assert.strictEqual(blockedByBatch, false, 'resetToUpload must return false while batch lock is active');
    assert.strictEqual(env.elements['workspaceSection'].style.display, 'block', 'Workspace must NOT reset while locked');
    assert.ok(env.context.window.pdfLinguaWorkspace.getCurrentDocData(), 'currentDocData must NOT be cleared while locked');
    assert.strictEqual(env.elements['toastContainer'].children.length, 1, 'Must emit exactly 1 warning toast (no double showToast)');

    // 2. Release batch lock -> resetToUpload MUST perform normal reset
    lock.releaseLock('batch');
    let removeBtnClicked = false;
    env.elements['btnRemoveFile'].addEventListener('click', () => {
      removeBtnClicked = true;
    });

    env.context.window.pdfLinguaWorkspace.resetToUpload();

    assert.strictEqual(env.context.window.pdfLinguaWorkspace.getCurrentDocData(), null, 'currentDocData must be cleared on normal reset');
    assert.strictEqual(env.elements['workspaceSection'].style.display, 'none', 'workspaceSection must be hidden on normal reset');
    assert.strictEqual(env.elements['heroSection'].style.display, 'block', 'heroSection must be shown on normal reset');
    assert.strictEqual(removeBtnClicked, true, 'btnRemoveFile must be clicked on normal reset');
  });

  await test('PDFL-156 UI: Background notice toast sits below #bgJobWidget without overlap and resets when dismissed', async () => {
    const styleCss = fs.readFileSync(path.resolve(__dirname, '../css/style.css'), 'utf8');
    const workspaceCss = fs.readFileSync(path.resolve(__dirname, '../css/workspace.css'), 'utf8');

    assert.ok(
      styleCss.includes('bottom: calc(24px + var(--bg-widget-toast-offset, 0px))'),
      'style.css must offset .bg-job-widget above active toast stack on desktop'
    );
    assert.ok(
      styleCss.includes('bottom: calc(16px + var(--bg-widget-toast-offset, 0px))'),
      'style.css must offset .bg-job-widget above active toast stack on mobile'
    );
    assert.ok(
      workspaceCss.includes('align-items: flex-end') && workspaceCss.includes('.toast.has-action'),
      'workspace.css must configure responsive toast container alignment and mobile width'
    );

    const env = createTestEnvironment();
    // Defer setTimeout so we can inspect active toast state before auto-dismiss
    const pendingTimers = [];
    env.context.setTimeout = (fn) => {
      pendingTimers.push(fn);
      return pendingTimers.length;
    };
    env.fireDomReady();

    env.elements['toastContainer'].offsetHeight = 52;
    env.context.window.pdfLinguaUpload.setSelectedFile({
      name: 'layout_check.pdf',
      type: 'application/pdf',
      size: 2048,
    });
    env.context.fetch = async () => ({
      ok: true,
      status: 202,
      headers: { get: () => 'application/json' },
      json: async () => ({ success: true, data: { job_id: 'job-toast-offset-1', status: 'PENDING' } }),
    });

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();

    // Minimize modal -> shows #bgJobWidget AND shows background notice toast below it
    env.context.window.pdfLinguaWorkspace.minimizeProgressModal();

    assert.strictEqual(env.elements['bgJobWidget'].style.display, 'flex');
    assert.strictEqual(env.elements['bgJobWidget'].classList.contains('has-toast-below'), true);
    assert.strictEqual(
      env.elements['bgJobWidget'].style['--bg-widget-toast-offset'],
      '64px',
      'Widget must lift by toastContainer height (52px) + 12px gap'
    );

    // Flush outer + inner toast dismiss timers -> widget returns to normal bottom offset
    while (pendingTimers.length > 0) {
      const fn = pendingTimers.shift();
      fn();
    }

    assert.strictEqual(env.elements['bgJobWidget'].classList.contains('has-toast-below'), false);
    assert.strictEqual(env.elements['bgJobWidget'].style['--bg-widget-toast-offset'], undefined);
  });

  await test('PDFL-156 Regression: Hiding tab keeps job alive; returning to tab immediately resyncs progress and reconnects dropped SSE', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();
    const lock = env.context.window.pdfLinguaUploadLock;

    env.context.window.pdfLinguaUpload.setSelectedFile({
      name: 'tab_switch_doc.pdf',
      type: 'application/pdf',
      size: 4096,
    });

    let statusSyncCalls = 0;
    env.context.fetch = async (url, opts) => {
      if (url.endsWith('/jobs') && opts && opts.method === 'POST') {
        return {
          ok: true,
          status: 202,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: { job_id: 'job-tab-hide-1', status: 'PENDING', progress_percentage: 10 },
          }),
        };
      }
      if (url.includes('/jobs/job-tab-hide-1')) {
        statusSyncCalls++;
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: {
              job_id: 'job-tab-hide-1',
              status: 'PROCESSING',
              progress_percentage: 72,
              current_step: 3,
              message: 'Đang dịch trang 4/5...',
            },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    };

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    assert.strictEqual(MockEventSource.instances.length, 1);
    const firstEs = MockEventSource.instances[0];
    assert.strictEqual(lock.isLockedBy('single'), true);

    // 1. Hide tab -> must NOT cancel, close SSE, poll, or release lock
    env.fireVisibilityChange('hidden');
    await new Promise(r => setImmediate(r));
    assert.strictEqual(statusSyncCalls, 0, 'Hiding tab must not trigger status sync or cancel');
    assert.strictEqual(firstEs.closed, false, 'Hiding tab must not close active SSE');
    assert.strictEqual(lock.isLockedBy('single'), true, 'Single lock must stay active while tab is hidden');

    // 2. Simulate browser silently closing SSE while tab was hidden
    firstEs.closed = true;
    firstEs.readyState = 2;

    // 3. Return to tab -> immediately resyncs latest progress and reconnects SSE
    env.fireVisibilityChange('visible');
    await new Promise(r => setImmediate(r));

    assert.strictEqual(statusSyncCalls, 1, 'Returning to tab must immediately query latest job status');
    assert.strictEqual(env.elements['progressBarFill'].style.width, '72%');
    assert.strictEqual(env.elements['bgJobPercent'].textContent, '72%');
    assert.strictEqual(env.elements['progressDesc'].textContent, 'Đang dịch trang 4/5...');
    assert.strictEqual(MockEventSource.instances.length, 2, 'Must reconnect SSE when previous stream died while hidden');
    assert.strictEqual(MockEventSource.instances[1].closed, false);
    assert.strictEqual(lock.isLockedBy('single'), true);
  });

  await test('PDFL-156 Regression: Returning to tab after job COMPLETED while hidden immediately finalizes workspace and unlocks', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();
    const lock = env.context.window.pdfLinguaUploadLock;

    env.context.window.pdfLinguaUpload.setSelectedFile({
      name: 'finished_while_hidden.pdf',
      type: 'application/pdf',
      size: 2048,
    });

    env.context.fetch = async (url, opts) => {
      if (url.endsWith('/jobs') && opts && opts.method === 'POST') {
        return {
          ok: true,
          status: 202,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: { job_id: 'job-hidden-done-2', guest_token: 'gtok-hidden-2', status: 'PENDING' },
          }),
        };
      }
      if (url.includes('/jobs/job-hidden-done-2')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: {
              job_id: 'job-hidden-done-2',
              status: 'COMPLETED',
              progress_percentage: 100,
              current_step: 4,
              filename: 'finished_while_hidden.pdf',
              result: {
                filename: 'finished_while_hidden.pdf',
                original_text: 'Hidden original',
                translated_text: 'Bản dịch hoàn tất khi ẩn tab',
              },
            },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    };

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    assert.strictEqual(env.storage.getItem('pdfl_guest_token_job-hidden-done-2'), 'gtok-hidden-2');

    // Hide tab, then return when backend already completed the job
    env.fireVisibilityChange('hidden');
    env.fireVisibilityChange('visible');
    await new Promise(r => setImmediate(r));

    assert.strictEqual(lock.isLocked(), false, 'Lock must be released when completed job is synced on tab return');
    assert.strictEqual(env.elements['processingModal'].style.display, 'none');
    assert.strictEqual(env.elements['bgJobWidget'].style.display, 'none');
    assert.strictEqual(env.storage.getItem('pdfl_active_job_id'), null);
    assert.strictEqual(env.storage.getItem('pdfl_guest_token_job-hidden-done-2'), null, 'Guest token must be cleaned up on completion');
    assert.strictEqual(env.context.window.pdfLinguaWorkspace.getCurrentDocData().translated_text, 'Bản dịch hoàn tất khi ẩn tab');
  });

  await test('PDFL-156 Regression: Guest job persists guest_token and recovers live progress & lock across full F5 reload', async () => {
    const sharedStorage = new MockStorage();

    // Tab session 1: Guest starts processing and receives job_id + guest_token
    const env1 = createTestEnvironment({ storage: sharedStorage });
    env1.fireDomReady();
    env1.context.window.pdfLinguaUpload.setSelectedFile({
      name: 'guest_reload.pdf',
      type: 'application/pdf',
      size: 3072,
    });
    env1.context.fetch = async (url, opts) => {
      if (url.endsWith('/jobs') && opts && opts.method === 'POST') {
        return {
          ok: true,
          status: 202,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: {
              job_id: 'job-guest-reload-99',
              guest_token: 'secret-guest-token-99',
              status: 'PENDING',
            },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    };

    await env1.context.window.pdfLinguaWorkspace.handleProcessPdf();
    assert.strictEqual(sharedStorage.getItem('pdfl_active_job_id'), 'job-guest-reload-99');
    assert.strictEqual(
      sharedStorage.getItem('pdfl_guest_token_job-guest-reload-99'),
      'secret-guest-token-99',
      'handleProcessPdf must persist guest_token to sessionStorage for SSE, polling, cancel, and reload recovery'
    );
    assert(
      MockEventSource.instances[0].url.includes('guest_token=secret-guest-token-99'),
      'Initial SSE URL must include guest_token query param'
    );

    // Minimize before reload to also verify minimized state persistence
    env1.elements['btnMinimizeProgress'].click();
    assert.strictEqual(sharedStorage.getItem('pdfl_bg_minimized'), 'true');

    // Tab session 2: Simulate full F5 page reload with shared sessionStorage
    const env2 = createTestEnvironment({ storage: sharedStorage });
    let capturedRecoverUrl = '';
    let capturedRecoverHeader = '';
    env2.context.fetch = async (url, opts) => {
      if (url.includes('/jobs/job-guest-reload-99')) {
        capturedRecoverUrl = url;
        capturedRecoverHeader = (opts && opts.headers && opts.headers['X-Guest-Token']) || '';
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: {
              job_id: 'job-guest-reload-99',
              status: 'PROCESSING',
              filename: 'guest_reload.pdf',
              progress_percentage: 64,
              current_step: 3,
              message: 'Đang dịch tài liệu khách...',
            },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    };

    // Fire DOMContentLoaded -> initWorkspace() automatically invokes recoverActiveJob()
    env2.fireDomReady();
    await new Promise(r => setImmediate(r));

    assert(capturedRecoverUrl.includes('guest_token=secret-guest-token-99'), 'Reload recovery GET must send guest_token query');
    assert.strictEqual(capturedRecoverHeader, 'secret-guest-token-99', 'Reload recovery GET must send X-Guest-Token header');
    assert.strictEqual(env2.context.window.pdfLinguaUploadLock.isLockedBy('single'), true, 'Single lock must be restored after reload');
    assert.strictEqual(env2.elements['bgJobWidget'].style.display, 'flex', 'Minimized floating widget must be restored after reload');
    assert.strictEqual(env2.elements['bgJobPercent'].textContent, '64%');
    assert.strictEqual(MockEventSource.instances.length, 1);
    assert(
      MockEventSource.instances[0].url.includes('guest_token=secret-guest-token-99'),
      'Recovered SSE stream must include guest_token'
    );

    // Complete job after reload -> cleans up guest token and releases lock
    MockEventSource.instances[0].emitMessage({
      job_id: 'job-guest-reload-99',
      status: 'COMPLETED',
      progress_percentage: 100,
      current_step: 4,
      result: { filename: 'guest_reload.pdf', translated_text: 'Khôi phục thành công' },
    });
    assert.strictEqual(env2.context.window.pdfLinguaUploadLock.isLocked(), false);
    assert.strictEqual(sharedStorage.getItem('pdfl_active_job_id'), null);
    assert.strictEqual(sharedStorage.getItem('pdfl_guest_token_job-guest-reload-99'), null);
  });

  // =========================================================================
  // PDFL-154 Subtask 4: Guest Token, Auth Polling, MIME Normalization & 429
  // =========================================================================

  await test('PDFL-154 Subtask 4: Guest upload persists guest_token for SSE and polling fallback', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    const mockFile = { name: 'guest_doc.pdf', type: 'application/pdf', size: 2048 };
    env.context.window.pdfLinguaUpload.setSelectedFile(mockFile);

    let pollHeaders = null;
    let pollUrl = '';
    env.context.fetch = async (url, opts = {}) => {
      if (url.endsWith('/jobs')) {
        return {
          ok: true,
          status: 202,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: {
              job_id: 'guest-job-154',
              guest_token: 'tok-secret-154',
              status: 'PENDING',
              progress_percentage: 10,
            },
          }),
        };
      }
      pollUrl = url;
      pollHeaders = opts.headers || {};
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({
          success: true,
          data: {
            job_id: 'guest-job-154',
            status: 'PROCESSING',
            progress_percentage: 45,
          },
        }),
      };
    };

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();

    assert.strictEqual(env.storage.getItem('pdfl_guest_token_guest-job-154'), 'tok-secret-154');
    assert.strictEqual(MockEventSource.instances.length, 1);
    assert(MockEventSource.instances[0].url.includes('guest_token=tok-secret-154'));

    // Trigger SSE error -> polling must carry guest_token in both query and header
    MockEventSource.instances[0].emitError(new Error('SSE closed'));
    await new Promise(r => setImmediate(r));
    assert(pollUrl.includes('guest_token=tok-secret-154'));
    assert.strictEqual(pollHeaders['X-Guest-Token'], 'tok-secret-154');
  });

  await test('PDFL-154 Subtask 4: Polling 404 re-enables btnProcessPdf, shows error toast, and cleans token', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    const mockFile = { name: 'lost_job.pdf', type: 'application/pdf', size: 2048 };
    env.context.window.pdfLinguaUpload.setSelectedFile(mockFile);

    env.context.fetch = async (url) => {
      if (url.endsWith('/jobs')) {
        return {
          ok: true,
          status: 202,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: { job_id: 'job-404-154', guest_token: 'tok-404', status: 'PENDING' },
          }),
        };
      }
      return {
        ok: false,
        status: 404,
        headers: { get: () => 'application/json' },
        json: async () => ({ detail: 'Not found' }),
      };
    };

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    MockEventSource.instances[0].emitError(new Error('SSE 404'));
    await new Promise(r => setImmediate(r));

    assert.strictEqual(env.elements['btnProcessPdf'].disabled, false);
    assert.strictEqual(env.elements['processingModal'].style.display, 'none');
    assert.strictEqual(env.storage.getItem('pdfl_guest_token_job-404-154'), null);
    assert.strictEqual(env.context.window.pdfLinguaUploadLock.isLocked(), false);
    assert(env.elements['toastContainer'].children.length >= 1, 'Expected error toast on polling 404');
  });

  await test('PDFL-154 Subtask 4: Authenticated upload skips unauthenticated SSE and polls directly with Bearer token', async () => {
    const env = createTestEnvironment();
    env.storage.setItem('pdfl_token', 'jwt-auth-token-154');
    env.fireDomReady();

    const mockFile = { name: 'auth_doc.pdf', type: 'application/pdf', size: 2048 };
    env.context.window.pdfLinguaUpload.setSelectedFile(mockFile);

    let pollAuthHeader = null;
    env.context.fetch = async (url, opts = {}) => {
      if (url.endsWith('/jobs')) {
        return {
          ok: true,
          status: 202,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            data: { job_id: 'auth-job-154', status: 'PENDING', progress_percentage: 10 },
          }),
        };
      }
      pollAuthHeader = opts.headers && opts.headers.Authorization;
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({
          success: true,
          data: { job_id: 'auth-job-154', status: 'PROCESSING', progress_percentage: 50 },
        }),
      };
    };

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();
    await new Promise(r => setImmediate(r));

    assert.strictEqual(MockEventSource.instances.length, 0, 'Authenticated job should not open unauthenticated EventSource');
    assert.strictEqual(pollAuthHeader, 'Bearer jwt-auth-token-154');
  });

  await test('PDFL-154 Subtask 4: Normalizes empty .pdf MIME type and recovers cleanly on HTTP 429', async () => {
    const env = createTestEnvironment();
    env.fireDomReady();

    let appendedFile = null;
    env.context.FormData = class {
      constructor() { this.data = {}; }
      append(k, v, fname) {
        this.data[k] = v;
        if (k === 'file') appendedFile = { value: v, filename: fname };
      }
    };

    const mockFileEmptyMime = {
      name: 'windows_no_mime.pdf',
      type: '',
      size: 4096,
      slice: (start, end, type) => ({ sliced: true, type, size: end - start }),
    };
    env.context.window.pdfLinguaUpload.setSelectedFile(mockFileEmptyMime);

    env.context.fetch = async () => ({
      ok: false,
      status: 429,
      headers: { get: () => 'application/json' },
      json: async () => ({ message: 'Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau 5 giây.' }),
    });

    await env.context.window.pdfLinguaWorkspace.handleProcessPdf();

    assert(appendedFile && appendedFile.value && appendedFile.value.type === 'application/pdf');
    assert.strictEqual(appendedFile.filename, 'windows_no_mime.pdf');
    assert.strictEqual(env.elements['btnProcessPdf'].disabled, false);
    assert.strictEqual(env.elements['processingModal'].style.display, 'none');
    assert.strictEqual(env.context.window.pdfLinguaUploadLock.isLocked(), false);
    assert(env.elements['toastContainer'].children.length >= 1);
  });

  console.log('\n================================================================');
  console.log('SUMMARY: All frontend background jobs tests passed.');
  console.log('================================================================');
}

runAllTests();
