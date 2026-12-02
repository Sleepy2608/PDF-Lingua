/**
 * PDF-Lingua - Frontend Upload Page Lock Manager Test Suite (PDFL-156 Subtask 1)
 * ------------------------------------------------------------------------------
 * Verifies:
 * 1. Script load order in index.html guarantees app.js loads before consumers.
 * 2. Initial state is unlocked with clean DOM classes and attributes.
 * 3. acquireLock / releaseLock works independently for 'single' and 'batch'.
 * 4. Concurrent locks ('single' + 'batch') stay locked until both are released.
 * 5. Idempotent repeated calls and invalid sources are handled safely without errors.
 * 6. 'pdfl:upload-lock-change' fires ONLY when overall locked state changes.
 * 7. DOM state class ('upload-page-locked') syncs on document.body and #appShell.
 * 8. getLockState() returns defensive copies that cannot mutate internal state.
 * 9. VI/EN i18n keys for upload page lock messages exist with full parity.
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

const appSource = fs.readFileSync(path.resolve(__dirname, '../js/app.js'), 'utf8');
const i18nSource = fs.readFileSync(path.resolve(__dirname, '../js/i18n.js'), 'utf8');
const sidebarSource = fs.readFileSync(path.resolve(__dirname, '../js/sidebar.js'), 'utf8');
const authSource = fs.readFileSync(path.resolve(__dirname, '../js/auth.js'), 'utf8');
const pricingSource = fs.readFileSync(path.resolve(__dirname, '../js/pricing.js'), 'utf8');
const adminSource = fs.readFileSync(path.resolve(__dirname, '../js/admin.js'), 'utf8');
const indexHtml = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8');

class MockClassList {
  constructor() {
    this.values = new Set();
  }
  add(cls) {
    this.values.add(cls);
  }
  remove(cls) {
    this.values.delete(cls);
  }
  contains(cls) {
    return this.values.has(cls);
  }
  toggle(cls, force) {
    if (force === undefined) {
      if (this.contains(cls)) this.remove(cls);
      else this.add(cls);
    } else if (force) {
      this.add(cls);
    } else {
      this.remove(cls);
    }
  }
}

class MockElement {
  constructor(id) {
    this.id = id;
    this.classList = new MockClassList();
    this.attributes = {};
    this.style = {};
    this.listeners = {};
  }
  setAttribute(k, v) {
    this.attributes[k] = String(v);
  }
  getAttribute(k) {
    return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null;
  }
  removeAttribute(k) {
    delete this.attributes[k];
  }
  hasAttribute(k) {
    return Object.prototype.hasOwnProperty.call(this.attributes, k);
  }
  addEventListener(evt, fn) {
    if (!this.listeners[evt]) this.listeners[evt] = [];
    this.listeners[evt].push(fn);
  }
  querySelector() {
    return null;
  }
  querySelectorAll() {
    return [];
  }
}

function createTestEnv(options = {}) {
  const docListeners = {};
  const winListeners = {};
  const dispatchedEvents = [];

  const body = options.omitBody ? null : new MockElement('body');
  const htmlEl = new MockElement('html');
  let appShell = options.deferAppShell ? null : new MockElement('appShell');

  class MockCustomEvent {
    constructor(type, init) {
      this.type = type;
      this.detail = init ? init.detail : undefined;
    }
  }

  const sandbox = {
    console: { log() {}, warn() {}, error() {} },
    CustomEvent: options.omitCustomEvent ? undefined : MockCustomEvent,
    document: {
      body,
      documentElement: htmlEl,
      getElementById(id) {
        if (id === 'appShell') return appShell;
        return null;
      },
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      },
      addEventListener(evt, fn) {
        if (!docListeners[evt]) docListeners[evt] = [];
        docListeners[evt].push(fn);
      },
    },
    window: {
      scrollY: 0,
      pageYOffset: 0,
      scrollTo() {},
      addEventListener(evt, fn) {
        if (!winListeners[evt]) winListeners[evt] = [];
        winListeners[evt].push(fn);
      },
      removeEventListener(evt, fn) {
        if (!winListeners[evt]) return;
        winListeners[evt] = winListeners[evt].filter((h) => h !== fn);
      },
      dispatchEvent(evt) {
        dispatchedEvents.push(evt);
        const type = evt && evt.type;
        if (type && winListeners[type]) {
          winListeners[type].forEach((h) => h(evt));
        }
        return true;
      },
    },
  };

  sandbox.window.document = sandbox.document;
  if (!options.omitCustomEvent) {
    sandbox.window.CustomEvent = MockCustomEvent;
  }

  vm.createContext(sandbox);
  vm.runInContext(appSource, sandbox);

  return {
    sandbox,
    lockManager: sandbox.window.pdfLinguaUploadLock,
    body,
    getAppShell: () => appShell,
    mountAppShell: () => {
      appShell = new MockElement('appShell');
      return appShell;
    },
    dispatchedEvents,
    fireDomReady: () => {
      if (docListeners['DOMContentLoaded']) {
        docListeners['DOMContentLoaded'].forEach((h) => h());
      }
    },
  };
}

let passed = 0;
let failed = 0;

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

function runTest(name, fn) {
  try {
    fn();
    passed++;
    console.log(`[PASS] ${name}`);
  } catch (err) {
    failed++;
    console.error(`[FAIL] ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

console.log('====================================================================');
console.log('PDF-Lingua Upload Page Lock Manager Test Suite (PDFL-156 Subtask 1)');
console.log('====================================================================\n');

runTest('1. index.html loads js/app.js before upload.js, batch_processor.js, workspace.js, and sidebar.js', () => {
  const idxApp = indexHtml.indexOf('src="js/app.js"');
  const idxUpload = indexHtml.indexOf('src="js/upload.js"');
  const idxBatch = indexHtml.indexOf('src="js/batch_processor.js"');
  const idxWorkspace = indexHtml.indexOf('src="js/workspace.js');
  const idxSidebar = indexHtml.indexOf('src="js/sidebar.js');

  assert.ok(idxApp > -1, 'js/app.js script tag must exist in index.html');
  assert.ok(idxApp < idxUpload, 'js/app.js must load before js/upload.js');
  assert.ok(idxApp < idxBatch, 'js/app.js must load before js/batch_processor.js');
  assert.ok(idxApp < idxWorkspace, 'js/app.js must load before js/workspace.js');
  assert.ok(idxApp < idxSidebar, 'js/app.js must load before js/sidebar.js');
});

runTest('2. Exposes required API and starts unlocked with clean DOM state', () => {
  const env = createTestEnv();
  const mgr = env.lockManager;

  assert.ok(mgr, 'window.pdfLinguaUploadLock must be defined');
  assert.strictEqual(typeof mgr.isLocked, 'function');
  assert.strictEqual(typeof mgr.acquireLock, 'function');
  assert.strictEqual(typeof mgr.releaseLock, 'function');
  assert.strictEqual(typeof mgr.getLockState, 'function');

  assert.strictEqual(mgr.isLocked(), false);
  assert.deepStrictEqual(toPlain(mgr.getLockState()), {
    locked: false,
    sources: [],
    locks: {},
  });
  assert.strictEqual(env.body.classList.contains('upload-page-locked'), false);
  assert.strictEqual(env.getAppShell().classList.contains('upload-page-locked'), false);
  assert.strictEqual(env.dispatchedEvents.length, 0);
});

runTest('3. Single-file source: acquireLock & releaseLock toggle lock, DOM classes, and event', () => {
  const env = createTestEnv();
  const mgr = env.lockManager;

  const acquired = mgr.acquireLock('single', { jobId: 'job-1', filename: 'report.pdf' });
  assert.strictEqual(acquired, true);
  assert.strictEqual(mgr.isLocked(), true);
  assert.strictEqual(env.body.classList.contains('upload-page-locked'), true);
  assert.strictEqual(env.body.getAttribute('data-upload-locked'), 'true');
  assert.strictEqual(env.getAppShell().classList.contains('upload-page-locked'), true);
  assert.strictEqual(env.getAppShell().getAttribute('data-upload-locked'), 'true');

  const stateAfterAcquire = mgr.getLockState();
  assert.strictEqual(stateAfterAcquire.locked, true);
  assert.deepStrictEqual(toPlain(stateAfterAcquire.sources), ['single']);
  assert.strictEqual(stateAfterAcquire.locks.single.meta.jobId, 'job-1');
  assert.strictEqual(stateAfterAcquire.locks.single.meta.filename, 'report.pdf');

  assert.strictEqual(env.dispatchedEvents.length, 1);
  assert.strictEqual(env.dispatchedEvents[0].type, 'pdfl:upload-lock-change');
  assert.strictEqual(env.dispatchedEvents[0].detail.locked, true);
  assert.strictEqual(env.dispatchedEvents[0].detail.previousLocked, false);
  assert.strictEqual(env.dispatchedEvents[0].detail.source, 'single');
  assert.strictEqual(env.dispatchedEvents[0].detail.action, 'acquire');

  const released = mgr.releaseLock('single');
  assert.strictEqual(released, true);
  assert.strictEqual(mgr.isLocked(), false);
  assert.strictEqual(env.body.classList.contains('upload-page-locked'), false);
  assert.strictEqual(env.body.hasAttribute('data-upload-locked'), false);
  assert.strictEqual(env.getAppShell().classList.contains('upload-page-locked'), false);
  assert.strictEqual(env.getAppShell().hasAttribute('data-upload-locked'), false);

  assert.strictEqual(env.dispatchedEvents.length, 2);
  assert.strictEqual(env.dispatchedEvents[1].detail.locked, false);
  assert.strictEqual(env.dispatchedEvents[1].detail.previousLocked, true);
  assert.strictEqual(env.dispatchedEvents[1].detail.source, 'single');
  assert.strictEqual(env.dispatchedEvents[1].detail.action, 'release');
  assert.deepStrictEqual(toPlain(env.dispatchedEvents[1].detail.sources), []);
});

runTest('4. Batch source: acquireLock & releaseLock work independently', () => {
  const env = createTestEnv();
  const mgr = env.lockManager;

  assert.strictEqual(mgr.acquireLock('batch', { totalFiles: 3 }), true);
  assert.strictEqual(mgr.isLocked(), true);
  assert.deepStrictEqual(toPlain(mgr.getLockState().sources), ['batch']);
  assert.strictEqual(mgr.getLockState().locks.batch.meta.totalFiles, 3);
  assert.strictEqual(env.dispatchedEvents.length, 1);

  assert.strictEqual(mgr.releaseLock('batch'), true);
  assert.strictEqual(mgr.isLocked(), false);
  assert.deepStrictEqual(toPlain(mgr.getLockState().sources), []);
  assert.strictEqual(env.dispatchedEvents.length, 2);
});

runTest('5. Concurrent single + batch locks remain locked until BOTH are released, with events only on overall transitions', () => {
  const env = createTestEnv();
  const mgr = env.lockManager;

  // false -> true (Event #1)
  mgr.acquireLock('single', { jobId: 's-1' });
  assert.strictEqual(mgr.isLocked(), true);
  assert.strictEqual(env.dispatchedEvents.length, 1);

  // true -> true (NO event)
  mgr.acquireLock('batch', { totalFiles: 4 });
  assert.strictEqual(mgr.isLocked(), true);
  assert.deepStrictEqual(toPlain(mgr.getLockState().sources), ['single', 'batch']);
  assert.strictEqual(env.dispatchedEvents.length, 1, 'Adding second lock source must NOT emit duplicate lock-change event');

  // Releasing single while batch is active: true -> true (NO event)
  assert.strictEqual(mgr.releaseLock('single'), true);
  assert.strictEqual(mgr.isLocked(), true, 'Releasing single must NOT unlock while batch is active');
  assert.deepStrictEqual(toPlain(mgr.getLockState().sources), ['batch']);
  assert.strictEqual(env.body.classList.contains('upload-page-locked'), true);
  assert.strictEqual(env.getAppShell().classList.contains('upload-page-locked'), true);
  assert.strictEqual(env.dispatchedEvents.length, 1, 'Partial release must NOT emit lock-change event');

  // Releasing batch: true -> false (Event #2)
  assert.strictEqual(mgr.releaseLock('batch'), true);
  assert.strictEqual(mgr.isLocked(), false);
  assert.deepStrictEqual(toPlain(mgr.getLockState().sources), []);
  assert.strictEqual(env.body.classList.contains('upload-page-locked'), false);
  assert.strictEqual(env.getAppShell().classList.contains('upload-page-locked'), false);
  assert.strictEqual(env.dispatchedEvents.length, 2);
  assert.strictEqual(env.dispatchedEvents[1].detail.locked, false);
  assert.strictEqual(env.dispatchedEvents[1].detail.source, 'batch');
});

runTest('6. Reverse release order (batch released first, single stays locked until released)', () => {
  const env = createTestEnv();
  const mgr = env.lockManager;

  mgr.acquireLock('batch', { totalFiles: 2 });
  mgr.acquireLock('single', { jobId: 's-2' });
  assert.strictEqual(env.dispatchedEvents.length, 1);

  assert.strictEqual(mgr.releaseLock('batch'), true);
  assert.strictEqual(mgr.isLocked(), true);
  assert.deepStrictEqual(toPlain(mgr.getLockState().sources), ['single']);
  assert.strictEqual(env.dispatchedEvents.length, 1);

  assert.strictEqual(mgr.releaseLock('single'), true);
  assert.strictEqual(mgr.isLocked(), false);
  assert.strictEqual(env.dispatchedEvents.length, 2);
  assert.strictEqual(env.dispatchedEvents[1].detail.locked, false);
});

runTest('7. Idempotency: repeated acquireLock and releaseLock do not throw or emit spurious events', () => {
  const env = createTestEnv();
  const mgr = env.lockManager;

  // Release before acquire -> no-op, no event
  assert.strictEqual(mgr.releaseLock('single'), false);
  assert.strictEqual(mgr.releaseLock('batch'), false);
  assert.strictEqual(env.dispatchedEvents.length, 0);

  // Repeated acquire of same source
  assert.strictEqual(mgr.acquireLock('single', { phase: 'uploading' }), true);
  assert.strictEqual(mgr.acquireLock('single', { phase: 'processing', jobId: 'j-9' }), true);
  assert.strictEqual(mgr.acquireLock('single'), true); // undefined meta keeps previous meta

  assert.strictEqual(mgr.isLocked(), true);
  assert.deepStrictEqual(toPlain(mgr.getLockState().sources), ['single']);
  assert.strictEqual(mgr.getLockState().locks.single.meta.phase, 'processing');
  assert.strictEqual(mgr.getLockState().locks.single.meta.jobId, 'j-9');
  assert.strictEqual(env.dispatchedEvents.length, 1, 'Repeated acquire must not emit extra events');

  // Repeated release of same source
  assert.strictEqual(mgr.releaseLock('single'), true);
  assert.strictEqual(mgr.releaseLock('single'), false);
  assert.strictEqual(mgr.releaseLock('single'), false);
  assert.strictEqual(mgr.isLocked(), false);
  assert.strictEqual(env.dispatchedEvents.length, 2, 'Repeated release must not emit extra events');
});

runTest('8. Invalid sources are rejected safely without changing state or emitting events', () => {
  const env = createTestEnv();
  const mgr = env.lockManager;

  const invalidValues = ['', '   ', 'other', 'global', null, undefined, 123, {}, []];
  invalidValues.forEach((val) => {
    assert.strictEqual(mgr.acquireLock(val, { a: 1 }), false);
    assert.strictEqual(mgr.releaseLock(val), false);
  });

  assert.strictEqual(mgr.isLocked(), false);
  assert.strictEqual(env.dispatchedEvents.length, 0);

  // Normalized casing / whitespace works
  assert.strictEqual(mgr.acquireLock(' SINGLE ', { ok: true }), true);
  assert.strictEqual(mgr.isLocked(), true);
  assert.strictEqual(mgr.releaseLock('Single'), true);
  assert.strictEqual(mgr.isLocked(), false);
});

runTest('9. Defensive copies: mutating input meta or getLockState() does not corrupt internal state', () => {
  const env = createTestEnv();
  const mgr = env.lockManager;

  const inputMeta = { jobId: 'orig-id' };
  mgr.acquireLock('single', inputMeta);
  inputMeta.jobId = 'mutated-outside';

  const snapshot = mgr.getLockState();
  assert.strictEqual(snapshot.locks.single.meta.jobId, 'orig-id');

  snapshot.sources.push('batch');
  snapshot.locks.single.meta.jobId = 'mutated-snapshot';

  const freshSnapshot = mgr.getLockState();
  assert.deepStrictEqual(toPlain(freshSnapshot.sources), ['single']);
  assert.strictEqual(freshSnapshot.locks.single.meta.jobId, 'orig-id');
});

runTest('10. DOMContentLoaded syncs lock class to #appShell even if lock was acquired before DOM ready', () => {
  const env = createTestEnv({ deferAppShell: true });
  const mgr = env.lockManager;

  mgr.acquireLock('batch', { count: 2 });
  assert.strictEqual(env.body.classList.contains('upload-page-locked'), true);

  const shell = env.mountAppShell();
  assert.strictEqual(shell.classList.contains('upload-page-locked'), false);

  env.fireDomReady();
  assert.strictEqual(shell.classList.contains('upload-page-locked'), true);
  assert.strictEqual(shell.getAttribute('data-upload-locked'), 'true');
});

runTest('11. Fallback event dispatch works when CustomEvent constructor is unavailable', () => {
  const env = createTestEnv({ omitCustomEvent: true });
  const mgr = env.lockManager;

  let received = null;
  env.sandbox.window.addEventListener('pdfl:upload-lock-change', (evt) => {
    received = evt;
  });

  mgr.acquireLock('single');
  assert.ok(received, 'Event listener must still receive fallback event');
  assert.strictEqual(received.type, 'pdfl:upload-lock-change');
  assert.strictEqual(received.detail.locked, true);
});

runTest('12. VI/EN i18n keys for upload page lock exist in i18n.js', () => {
  const requiredKeys = [
    'upload_lock_nav_blocked',
    'upload_lock_queue_blocked',
    'upload_lock_leave_confirm',
  ];

  const viMatch = i18nSource.match(/vi:\s*\{([\s\S]*?)\n\s*\},/);
  const enMatch = i18nSource.match(/en:\s*\{([\s\S]*?)\n\s*\}\s*\n\s*\};/);
  assert.ok(viMatch && enMatch, 'VI and EN dictionaries must exist in i18n.js');

  requiredKeys.forEach((key) => {
    assert.ok(viMatch[1].includes(`"${key}"`), `Missing VI i18n key: ${key}`);
    assert.ok(enMatch[1].includes(`"${key}"`), `Missing EN i18n key: ${key}`);
  });
});

// ============================================================================
// PDFL-156 Subtask 4: Navigation Guard, beforeunload, hashchange/popstate Tests
// ============================================================================
console.log('\n--- PDFL-156 Subtask 4: Navigation & Unload Guard Tests ---');

function createNavGuardEnv(options = {}) {
  const elements = {};
  const docListeners = {};
  const winListeners = {};
  const toasts = [];
  const historyReplaceCalls = [];
  let fileInputClicks = 0;
  let btnNewFileClicks = 0;
  let fetchCalls = 0;

  class NavElement extends MockElement {
    constructor(id, tagName = 'div') {
      super(id);
      this.tagName = tagName.toUpperCase();
      this.value = '';
      this.textContent = '';
      this.innerHTML = '';
      this.disabled = false;
      this.offsetParent = {};
      this.dataset = {};
    }
    click() {
      const evt = {
        target: this,
        preventDefault() {},
        stopPropagation() {},
      };
      if (this.listeners['click']) {
        this.listeners['click'].forEach((fn) => fn(evt));
      }
    }
    focus() {}
    scrollIntoView() {}
    scrollTo() {}
    appendChild() {}
    removeChild() {}
  }

  const ids = [
    'appShell', 'appSidebar', 'sidebarBackdrop', 'btnToggleSidebar', 'btnMobileSidebarToggle',
    'sidebarBrandLink', 'headerCollapsedBrand', 'btnSidebarUpload', 'sidebarEmptyDocsState',
    'sidebarRecentDocs', 'sidebarUserProfile', 'btnSidebarMore',
    'sideNavHome', 'sideNavTranslate', 'sideNavDocuments', 'sideNavHistory',
    'sideNavAiCopilot', 'sideNavAiSummarize', 'sideNavPricing', 'sideNavPricingGroup',
    'sideNavPricingPlans', 'sideNavPricingBilling', 'sideNavPricingQuota',
    'sideNavAdmin', 'sideNavAdminItem', 'sideNavAdminOverview', 'sideNavAdminUsers',
    'sideNavAdminAccessLogs', 'sideNavAdminTransactions', 'sideNavAdminFeedbacks',
    'heroSection', 'workspaceSection', 'documentsSection', 'historySection',
    'pricingSection', 'adminSection', 'aiCopilotDrawer',
    'btnNewFile', 'pdfFileInput', 'btnLogin', 'btnOpenRegister', 'btnLogout',
    'btnOpenAccountModal', 'btnOpenAdmin',
    'loginModal', 'registerModal', 'accountModal', 'documentDetailModal',
    'legalModalOverlay', 'linkTerms', 'linkPrivacy', 'linkContact',
    'pricingPlansContainer', 'billingHistoryContainer', 'quotaDashboardContainer',
  ];
  ids.forEach((id) => {
    elements[id] = new NavElement(id);
  });

  elements.heroSection.style.display = 'block';
  elements.workspaceSection.style.display = 'none';
  elements.documentsSection.style.display = 'none';
  elements.historySection.style.display = 'none';
  elements.pricingSection.style.display = 'none';
  elements.adminSection.style.display = 'none';
  elements.loginModal.setAttribute('hidden', '');
  elements.registerModal.setAttribute('hidden', '');
  elements.accountModal.setAttribute('hidden', '');
  elements.legalModalOverlay.style.display = 'none';

  elements.pdfFileInput.click = () => {
    fileInputClicks++;
  };
  elements.btnNewFile.click = () => {
    btnNewFileClicks++;
  };

  const body = new NavElement('body', 'body');
  const htmlEl = new NavElement('html', 'html');

  const storageData = {};
  if (options.user) {
    storageData['pdfl_user'] = JSON.stringify(options.user);
  }
  if (options.token) {
    storageData['pdfl_token'] = options.token;
  }
  const mockStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(storageData, k) ? storageData[k] : null),
    setItem: (k, v) => { storageData[k] = String(v); },
    removeItem: (k) => { delete storageData[k]; },
  };

  const locationObj = {
    protocol: 'http:',
    port: '8000',
    hostname: 'localhost',
    pathname: '/index.html',
    search: '',
    hash: options.initialHash || '#home',
  };

  const historyObj = {
    state: null,
    replaceState: (_state, _title, url) => {
      historyReplaceCalls.push(url);
      if (typeof url === 'string') {
        const hashIdx = url.indexOf('#');
        locationObj.hash = hashIdx >= 0 ? url.slice(hashIdx) : '';
      }
    },
  };

  class MockCustomEvent {
    constructor(type, init) {
      this.type = type;
      this.detail = init ? init.detail : undefined;
    }
  }

  let currentLang = 'vi';
  const i18nDict = {
    vi: {
      upload_lock_nav_blocked: 'Đang tải lên và xử lý tài liệu. Vui lòng chờ hoàn tất trước khi rời khỏi trang.',
      sidebar_expand_title: 'Mở rộng thanh điều hướng',
      sidebar_collapse_title: 'Thu gọn thanh điều hướng',
      admin_forbidden_toast: 'Bạn không có quyền truy cập khu vực quản trị.',
    },
    en: {
      upload_lock_nav_blocked: 'Document upload and processing are in progress. Please wait until completion before leaving this page.',
      sidebar_expand_title: 'Expand navigation sidebar',
      sidebar_collapse_title: 'Collapse navigation sidebar',
      admin_forbidden_toast: 'You do not have permission to access admin area.',
    },
  };

  const sandbox = {
    console: { log() {}, warn() {}, error() {} },
    CustomEvent: MockCustomEvent,
    URLSearchParams,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    localStorage: mockStorage,
    sessionStorage: mockStorage,
    history: historyObj,
    showToast: (msg, type) => {
      toasts.push({ msg, type });
    },
    fetch: async () => {
      fetchCalls++;
      return { ok: true, status: 200, json: async () => ({ success: true, data: [] }) };
    },
    document: {
      body,
      documentElement: htmlEl,
      getElementById: (id) => elements[id] || null,
      querySelector: () => null,
      querySelectorAll: (sel) => {
        if (sel === '.sidebar-nav-item') {
          return [
            elements.sideNavHome, elements.sideNavTranslate, elements.sideNavDocuments,
            elements.sideNavHistory, elements.sideNavAiCopilot, elements.sideNavAiSummarize,
            elements.sideNavPricing, elements.sideNavAdmin,
          ];
        }
        return [];
      },
      addEventListener: (evt, fn) => {
        if (!docListeners[evt]) docListeners[evt] = [];
        docListeners[evt].push(fn);
      },
      createElement: (tag) => new NavElement('dyn_' + tag, tag),
    },
    window: {
      innerWidth: 1280,
      scrollY: 0,
      pageYOffset: 0,
      location: locationObj,
      history: historyObj,
      localStorage: mockStorage,
      sessionStorage: mockStorage,
      CustomEvent: MockCustomEvent,
      i18n: {
        getLanguage: () => currentLang,
        setLanguage: (lang) => { currentLang = lang; },
        t: (key) => (i18nDict[currentLang] && i18nDict[currentLang][key]) || key,
      },
      showToast: (msg, type) => {
        toasts.push({ msg, type });
      },
      scrollTo: () => {},
      addEventListener: (evt, fn) => {
        if (!winListeners[evt]) winListeners[evt] = [];
        winListeners[evt].push(fn);
      },
      removeEventListener: (evt, fn) => {
        if (!winListeners[evt]) return;
        winListeners[evt] = winListeners[evt].filter((h) => h !== fn);
      },
      dispatchEvent: (evt) => {
        const type = evt && evt.type;
        if (type && winListeners[type]) {
          winListeners[type].forEach((h) => h(evt));
        }
        return true;
      },
      pdfLinguaWorkspace: {
        getCurrentDocData: () => ({ filename: 'prev.pdf', original_text: 'a', translated_text: 'b' }),
      },
    },
  };

  sandbox.window.document = sandbox.document;
  sandbox.i18n = sandbox.window.i18n;

  vm.createContext(sandbox);
  vm.runInContext(appSource, sandbox);
  vm.runInContext(authSource, sandbox);
  vm.runInContext(pricingSource, sandbox);
  vm.runInContext(adminSource, sandbox);
  vm.runInContext(sidebarSource, sandbox);

  // Fire DOMContentLoaded to initialize all listeners
  if (docListeners['DOMContentLoaded']) {
    docListeners['DOMContentLoaded'].forEach((fn) => fn());
  }

  return {
    sandbox,
    elements,
    toasts,
    historyReplaceCalls,
    locationObj,
    lock: sandbox.window.pdfLinguaUploadLock,
    navGuard: sandbox.window.pdfLinguaUploadNavGuard,
    sidebar: sandbox.window.PDFLinguaSidebar,
    auth: sandbox.window.pdfLinguaAuth,
    pricing: sandbox.window.PDFLinguaPricing,
    admin: sandbox.window.pdfLinguaAdmin,
    setLang: (lang) => { currentLang = lang; },
    getFileInputClicks: () => fileInputClicks,
    getBtnNewFileClicks: () => btnNewFileClicks,
    getFetchCalls: () => fetchCalls,
    fireWindowEvent: (type, eventObj = {}) => {
      const evt = Object.assign({ type }, eventObj);
      if (winListeners[type]) {
        winListeners[type].forEach((fn) => fn(evt));
      }
      return evt;
    },
  };
}

runTest('13. Single & batch locks block Sidebar, Brand, Profile, Pricing, Admin, Auth, Legal navigation & throttle toast spam', () => {
  const env = createNavGuardEnv({
    user: { id: 1, email: 'admin@test.com', role: 'admin' },
    token: 'valid-admin-jwt',
  });

  // Test under 'single' lock
  env.lock.acquireLock('single', { jobId: 'job-nav-1' });
  env.toasts.length = 0;

  // Attempt rapid clicks on all navigation entry points
  env.elements.sideNavDocuments.click();
  env.elements.sideNavHistory.click();
  env.elements.sideNavTranslate.click();
  env.elements.sideNavAiCopilot.click();
  env.elements.sideNavAiSummarize.click();
  env.elements.sideNavPricing.click();
  env.elements.sideNavAdmin.click();
  env.elements.sidebarBrandLink.click();
  env.elements.headerCollapsedBrand.click();
  env.elements.sidebarUserProfile.click();
  env.elements.btnLogin.click();
  env.elements.btnOpenRegister.click();
  env.elements.btnLogout.click();
  env.elements.linkTerms.click();
  env.pricing.openPricingView();
  env.admin.openAdminView('users');
  env.sidebar.openDocumentDetailModal({ id: 99 });

  // Hero must stay visible; other views & modals must stay hidden
  assert.strictEqual(env.elements.heroSection.style.display, 'block');
  assert.strictEqual(env.elements.documentsSection.style.display, 'none');
  assert.strictEqual(env.elements.historySection.style.display, 'none');
  assert.strictEqual(env.elements.workspaceSection.style.display, 'none');
  assert.strictEqual(env.elements.pricingSection.style.display, 'none');
  assert.strictEqual(env.elements.adminSection.style.display, 'none');
  assert.strictEqual(env.elements.loginModal.hasAttribute('hidden'), true);
  assert.strictEqual(env.elements.registerModal.hasAttribute('hidden'), true);
  assert.strictEqual(env.elements.accountModal.hasAttribute('hidden'), true);
  assert.strictEqual(env.elements.legalModalOverlay.style.display, 'none');

  // Anti-spam: rapid clicks within cooldown emit ONLY 1 warning toast in VI
  assert.strictEqual(env.toasts.length, 1, 'Rapid blocked clicks must be throttled to 1 toast');
  assert.strictEqual(env.toasts[0].type, 'warning');
  assert.ok(env.toasts[0].msg.includes('Đang tải lên và xử lý tài liệu'));

  // Switch to batch lock and EN language, reset cooldown -> still blocked with EN toast
  env.lock.acquireLock('batch', { totalFiles: 2 });
  env.lock.releaseLock('single');
  assert.strictEqual(env.lock.isLockedBy('batch'), true);

  env.setLang('en');
  env.navGuard.resetToastCooldown();
  env.elements.sideNavHistory.click();
  env.elements.sideNavDocuments.click();

  assert.strictEqual(env.elements.historySection.style.display, 'none');
  assert.strictEqual(env.toasts.length, 2, 'Should show 1 new EN toast after cooldown and throttle the second click');
  assert.ok(env.toasts[1].msg.includes('Document upload and processing are in progress'));
});

runTest('14. triggerPdfUpload is blocked while locked; non-navigating sidebar collapse remains allowed', () => {
  const env = createNavGuardEnv({
    user: { id: 2, email: 'user@test.com', role: 'pro' },
    token: 'valid-jwt',
  });

  env.lock.acquireLock('batch', { totalFiles: 3 });

  // Clicking upload button on sidebar must NOT click btnNewFile or pdfFileInput
  env.elements.btnSidebarUpload.click();
  env.elements.sidebarEmptyDocsState.click();
  assert.strictEqual(env.getBtnNewFileClicks(), 0, 'btnNewFile must NOT be triggered while locked');
  assert.strictEqual(env.getFileInputClicks(), 0, 'pdfFileInput must NOT open while locked');

  // Non-navigating utility: collapsing/expanding sidebar still works
  assert.strictEqual(env.elements.appSidebar.classList.contains('collapsed'), false);
  env.elements.btnToggleSidebar.click();
  assert.strictEqual(env.elements.appSidebar.classList.contains('collapsed'), true, 'Sidebar collapse utility must remain usable while locked');
  env.elements.btnToggleSidebar.click();
  assert.strictEqual(env.elements.appSidebar.classList.contains('collapsed'), false);

  // Unlock -> triggerPdfUpload works normally again
  env.lock.releaseLock('batch');
  env.elements.btnSidebarUpload.click();
  assert.strictEqual(env.getFileInputClicks(), 1, 'pdfFileInput must open normally once unlocked');
});

runTest('15. beforeunload prompts browser confirmation ONLY while locked', () => {
  const env = createNavGuardEnv();

  // Unlocked: must NOT call preventDefault or set returnValue
  let prevented = false;
  const unlockedEvt = env.fireWindowEvent('beforeunload', {
    preventDefault: () => { prevented = true; },
    returnValue: undefined,
  });
  assert.strictEqual(prevented, false, 'beforeunload must NOT trigger when unlocked');
  assert.strictEqual(unlockedEvt.returnValue, undefined);

  // Locked (single): MUST call preventDefault and set returnValue = ''
  env.lock.acquireLock('single', { jobId: 'job-unload' });
  const lockedEvt = env.fireWindowEvent('beforeunload', {
    preventDefault: () => { prevented = true; },
    returnValue: undefined,
  });
  assert.strictEqual(prevented, true, 'beforeunload must call preventDefault while locked');
  assert.strictEqual(lockedEvt.returnValue, '', 'beforeunload must set returnValue = "" while locked');

  // Released: must stop prompting
  env.lock.releaseLock('single');
  prevented = false;
  const afterUnlockEvt = env.fireWindowEvent('beforeunload', {
    preventDefault: () => { prevented = true; },
    returnValue: undefined,
  });
  assert.strictEqual(prevented, false, 'beforeunload must stop prompting after lock release');
  assert.strictEqual(afterUnlockEvt.returnValue, undefined);
});

runTest('16. hashchange & popstate while locked restore URL without desync, modal leak, or loops', () => {
  const env = createNavGuardEnv({ initialHash: '#home' });

  env.lock.acquireLock('single', { jobId: 'job-hash-1' });
  env.historyReplaceCalls.length = 0;
  env.toasts.length = 0;

  // 1. User manipulates hash to #history -> restored to #home, hero stays active
  env.locationObj.hash = '#history';
  env.fireWindowEvent('hashchange');
  assert.strictEqual(env.locationObj.hash, '#home', 'hashchange while locked must restore locked hash');
  assert.strictEqual(env.elements.heroSection.style.display, 'block');
  assert.strictEqual(env.elements.historySection.style.display, 'none');
  assert.strictEqual(env.historyReplaceCalls.length, 1, 'Must restore once without infinite loop');

  // 2. User manipulates hash to #login -> auth modal must NOT open, hash restored to #home
  env.locationObj.hash = '#login';
  env.fireWindowEvent('hashchange');
  assert.strictEqual(env.locationObj.hash, '#home');
  assert.strictEqual(env.elements.loginModal.hasAttribute('hidden'), true, 'Auth hash must not open login modal while locked');

  // 3. User triggers popstate to #admin-users -> admin guard must NOT rewrite to #translate; restored to #home
  env.locationObj.hash = '#admin-users';
  env.fireWindowEvent('popstate');
  assert.strictEqual(env.locationObj.hash, '#home', 'popstate while locked must restore #home instead of #translate');
  assert.strictEqual(env.elements.adminSection.style.display, 'none');
});

runTest('17. All navigation entry points resume normal operation after lock is released', () => {
  const env = createNavGuardEnv({
    user: { id: 1, email: 'admin@test.com', role: 'admin' },
    token: 'valid-admin-jwt',
  });

  env.lock.acquireLock('single', { jobId: 'job-resume' });
  env.elements.sideNavDocuments.click();
  assert.strictEqual(env.elements.documentsSection.style.display, 'none');

  // Release lock
  env.lock.releaseLock('single');

  // Documents view now opens
  env.elements.sideNavDocuments.click();
  assert.strictEqual(env.elements.documentsSection.style.display, 'block');
  assert.strictEqual(env.elements.heroSection.style.display, 'none');

  // History view now opens
  env.elements.sideNavHistory.click();
  assert.strictEqual(env.elements.historySection.style.display, 'block');
  assert.strictEqual(env.elements.documentsSection.style.display, 'none');

  // Pricing view now opens
  env.pricing.openPricingView();
  assert.strictEqual(env.elements.pricingSection.style.display, 'block');

  // Admin view now opens
  env.admin.openAdminView('overview');
  assert.strictEqual(env.elements.adminSection.style.display, 'block');

  // Home navigation restores heroSection
  env.elements.sideNavHome.click();
  assert.strictEqual(env.elements.heroSection.style.display, 'block');
  assert.strictEqual(env.elements.adminSection.style.display, 'none');
});

console.log('\n====================================================================');
console.log(`SUMMARY: ${passed} passed, ${failed} failed.`);
console.log('====================================================================');
