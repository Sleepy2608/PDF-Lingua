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

console.log('\n====================================================================');
console.log(`SUMMARY: ${passed} passed, ${failed} failed.`);
console.log('====================================================================');
