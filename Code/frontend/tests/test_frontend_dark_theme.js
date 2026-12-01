/**
 * PDF-Lingua: Frontend Dark Theme Test Suite
 * -------------------------------------------------------------
 * Comprehensive tests for ThemeManager, CSS variable tokens,
 * FOUC prevention scripts, button markup, i18n parity, and
 * anti-slop compliance across all frontend files.
 *
 * Execution:
 *   node Code/frontend/tests/test_frontend_dark_theme.js
 */

const assert = require('assert');
const path = require('path');
const fs = require('fs');

console.log('================================================================');
console.log('PDF-Lingua Frontend Dark Theme Test Suite');
console.log('Testing: Code/frontend/js/theme.js, CSS, HTML & i18n');
console.log('================================================================\n');

let totalTests = 0;
let passedTests = 0;

function runTest(name, fn) {
  totalTests++;
  try {
    fn();
    console.log(`[PASS] ${name}`);
    passedTests++;
  } catch (err) {
    console.error(`[FAIL] ${name}`);
    console.error(`       Error: ${err.message}\n`);
    throw err;
  }
}

// -----------------------------------------------------------------------------
// 1. Setup Mock DOM & Environment
// -----------------------------------------------------------------------------
const mockStorage = {};
const storageListeners = [];

const mockLocalStorage = {
  getItem: (k) => (Object.prototype.hasOwnProperty.call(mockStorage, k) ? mockStorage[k] : null),
  setItem: (k, v) => {
    mockStorage[k] = String(v);
  },
  removeItem: (k) => {
    delete mockStorage[k];
  },
  clear: () => {
    for (const k in mockStorage) delete mockStorage[k];
  }
};

let systemPrefersDark = false;
const mediaQueryListeners = [];

const mockMatchMedia = (query) => {
  return {
    matches: query.indexOf('prefers-color-scheme: dark') !== -1 ? systemPrefersDark : false,
    media: query,
    addEventListener: (event, handler) => {
      if (event === 'change') mediaQueryListeners.push(handler);
    },
    removeEventListener: (event, handler) => {
      const idx = mediaQueryListeners.indexOf(handler);
      if (idx !== -1) mediaQueryListeners.splice(idx, 1);
    },
    addListener: (handler) => mediaQueryListeners.push(handler),
    removeListener: (handler) => {
      const idx = mediaQueryListeners.indexOf(handler);
      if (idx !== -1) mediaQueryListeners.splice(idx, 1);
    }
  };
};

class MockElement {
  constructor(tagName, id = '', className = '') {
    this.tagName = tagName.toUpperCase();
    this.id = id;
    this.className = className;
    this.attributes = {};
    this.listeners = {};
    this.children = [];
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

  addEventListener(event, handler) {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(handler);
  }

  dispatchEvent(event) {
    const list = this.listeners[event.type] || [];
    for (const fn of list) fn(event);
    return true;
  }
}

const mockDocElement = new MockElement('HTML');
const mockButtons = [
  new MockElement('BUTTON', 'themeToggleBtn', 'btn-theme-toggle'),
  new MockElement('BUTTON', 'welcomeThemeToggle', 'welcome-theme-toggle')
];

const mockDocument = {
  documentElement: mockDocElement,
  readyState: 'complete',
  listeners: {},
  addEventListener: (event, handler) => {
    if (!mockDocument.listeners[event]) mockDocument.listeners[event] = [];
    mockDocument.listeners[event].push(handler);
  },
  dispatchEvent: (event) => {
    const list = mockDocument.listeners[event.type] || [];
    for (const fn of list) fn(event);
    return true;
  },
  querySelectorAll: (selector) => {
    const matched = [];
    const parts = selector.split(',').map((s) => s.trim());
    for (const part of parts) {
      for (const btn of mockButtons) {
        if (part === `#${btn.id}` || part === `.${btn.className}`) {
          if (!matched.includes(btn)) matched.push(btn);
        }
      }
    }
    return matched;
  },
  getElementById: (id) => {
    return mockButtons.find((b) => b.id === id) || null;
  }
};

const windowDispatchedEvents = [];
const mockWindow = {
  localStorage: mockLocalStorage,
  matchMedia: mockMatchMedia,
  document: mockDocument,
  dispatchEvent: (event) => {
    windowDispatchedEvents.push(event);
    return true;
  },
  CustomEvent: class CustomEvent {
    constructor(type, params = {}) {
      this.type = type;
      this.detail = params.detail || null;
    }
  }
};

global.window = mockWindow;
global.document = mockDocument;
global.localStorage = mockLocalStorage;
global.CustomEvent = mockWindow.CustomEvent;

// Load ThemeManager module
const themeCode = fs.readFileSync(path.join(__dirname, '../js/theme.js'), 'utf-8');
const createThemeManager = new Function(
  'window',
  'document',
  'localStorage',
  'global',
  `${themeCode}; return window.pdfLinguaTheme;`
);
const ThemeManager = createThemeManager(mockWindow, mockDocument, mockLocalStorage, mockWindow);

// -----------------------------------------------------------------------------
// Test Section 1: ThemeManager API Surface & Default Initialization
// -----------------------------------------------------------------------------
console.log('--- 1. ThemeManager API Surface & Initialization ---');

runTest('ThemeManager exposes complete public API', () => {
  assert.strictEqual(typeof ThemeManager.init, 'function');
  assert.strictEqual(typeof ThemeManager.getMode, 'function');
  assert.strictEqual(typeof ThemeManager.getResolvedTheme, 'function');
  assert.strictEqual(typeof ThemeManager.applyTheme, 'function');
  assert.strictEqual(typeof ThemeManager.setTheme, 'function');
  assert.strictEqual(typeof ThemeManager.toggle, 'function');
  assert.strictEqual(typeof ThemeManager.bindButtons, 'function');
});

runTest('ThemeManager defaults to auto mode when no storage exists', () => {
  mockLocalStorage.clear();
  systemPrefersDark = false;
  ThemeManager.init();

  assert.strictEqual(ThemeManager.getMode(), 'auto');
  assert.strictEqual(ThemeManager.getResolvedTheme(), 'light');
  assert.strictEqual(mockDocElement.getAttribute('data-theme-mode'), 'auto');
  assert.strictEqual(mockDocElement.getAttribute('data-theme'), null);
});

runTest('ThemeManager resolves auto mode to dark when system prefers dark', () => {
  mockLocalStorage.clear();
  systemPrefersDark = true;
  ThemeManager.init();

  assert.strictEqual(ThemeManager.getMode(), 'auto');
  assert.strictEqual(ThemeManager.getResolvedTheme(), 'dark');
  assert.strictEqual(mockDocElement.getAttribute('data-theme-mode'), 'auto');
  assert.strictEqual(mockDocElement.getAttribute('data-theme'), 'dark');
});

// -----------------------------------------------------------------------------
// Test Section 2: Explicit Mode Transitions & Persistence
// -----------------------------------------------------------------------------
console.log('\n--- 2. Explicit Mode Transitions & Persistence ---');

runTest('setTheme("dark") activates dark theme and updates storage', () => {
  const result = ThemeManager.setTheme('dark');

  assert.strictEqual(result.mode, 'dark');
  assert.strictEqual(result.resolved, 'dark');
  assert.strictEqual(ThemeManager.getMode(), 'dark');
  assert.strictEqual(mockLocalStorage.getItem('pdfl_theme'), 'dark');
  assert.strictEqual(mockDocElement.getAttribute('data-theme'), 'dark');
  assert.strictEqual(mockDocElement.getAttribute('data-theme-mode'), 'dark');
});

runTest('setTheme("light") deactivates dark theme and updates storage', () => {
  const result = ThemeManager.setTheme('light');

  assert.strictEqual(result.mode, 'light');
  assert.strictEqual(result.resolved, 'light');
  assert.strictEqual(ThemeManager.getMode(), 'light');
  assert.strictEqual(mockLocalStorage.getItem('pdfl_theme'), 'light');
  assert.strictEqual(mockDocElement.getAttribute('data-theme'), null);
  assert.strictEqual(mockDocElement.getAttribute('data-theme-mode'), 'light');
});

runTest('setTheme rejects invalid modes gracefully', () => {
  ThemeManager.setTheme('dark');
  ThemeManager.setTheme('invalid_neon_theme');

  // Falls back to default mode 'auto'
  assert.strictEqual(ThemeManager.getMode(), 'auto');
});

// -----------------------------------------------------------------------------
// Test Section 3: Cyclic Toggle Rotation
// -----------------------------------------------------------------------------
console.log('\n--- 3. Cyclic Toggle Rotation ---');

runTest('toggle() cycles sequentially through light -> dark -> auto -> light', () => {
  ThemeManager.setTheme('light');
  assert.strictEqual(ThemeManager.getMode(), 'light');

  ThemeManager.toggle();
  assert.strictEqual(ThemeManager.getMode(), 'dark');
  assert.strictEqual(mockLocalStorage.getItem('pdfl_theme'), 'dark');

  ThemeManager.toggle();
  assert.strictEqual(ThemeManager.getMode(), 'auto');
  assert.strictEqual(mockLocalStorage.getItem('pdfl_theme'), 'auto');

  ThemeManager.toggle();
  assert.strictEqual(ThemeManager.getMode(), 'light');
  assert.strictEqual(mockLocalStorage.getItem('pdfl_theme'), 'light');
});

// -----------------------------------------------------------------------------
// Test Section 4: Event Dispatching & System Listener
// -----------------------------------------------------------------------------
console.log('\n--- 4. Event Dispatching & System Listener ---');

runTest('applyTheme dispatches custom event pdfl:themechange with details', () => {
  windowDispatchedEvents.length = 0;
  ThemeManager.setTheme('dark');

  const lastEvent = windowDispatchedEvents[windowDispatchedEvents.length - 1];
  assert.ok(lastEvent);
  assert.strictEqual(lastEvent.type, 'pdfl:themechange');
  assert.strictEqual(lastEvent.detail.mode, 'dark');
  assert.strictEqual(lastEvent.detail.resolved, 'dark');
});

runTest('System preference listener updates resolved theme in auto mode', () => {
  ThemeManager.setTheme('auto');
  systemPrefersDark = false;
  ThemeManager.applyTheme('auto');
  assert.strictEqual(mockDocElement.getAttribute('data-theme'), null);

  // Trigger system change to dark
  systemPrefersDark = true;
  for (const handler of mediaQueryListeners) handler();

  assert.strictEqual(mockDocElement.getAttribute('data-theme'), 'dark');
});

// -----------------------------------------------------------------------------
// Test Section 5: Button Synchronization & ARIA Accessibility
// -----------------------------------------------------------------------------
console.log('\n--- 5. Button Synchronization & ARIA Accessibility ---');

runTest('Theme toggle buttons receive updated attributes and accessibility labels', () => {
  ThemeManager.bindButtons();
  ThemeManager.setTheme('dark');

  for (const btn of mockButtons) {
    assert.strictEqual(btn.getAttribute('data-theme-current'), 'dark');
    assert.strictEqual(btn.getAttribute('data-theme-resolved'), 'dark');
    assert.ok(btn.getAttribute('aria-label').length > 0);
    assert.ok(btn.getAttribute('title').length > 0);
    assert.strictEqual(btn.getAttribute('title'), 'Chế độ Tối (Dark Mode)');
  }
});

runTest('Theme toggle buttons resolve dynamic localized labels via window.i18n', () => {
  mockWindow.i18n = {
    t: (key) => {
      const map = {
        theme_status_dark: 'Chế độ Tối',
        theme_status_light: 'Chế độ Sáng',
        theme_status_auto: 'Chế độ Tự động (Theo hệ thống)'
      };
      return map[key] || key;
    }
  };

  ThemeManager.setTheme('dark');
  assert.strictEqual(mockButtons[0].getAttribute('title'), 'Chế độ Tối');
  assert.strictEqual(mockButtons[0].getAttribute('aria-label'), 'Chế độ Tối');

  ThemeManager.setTheme('light');
  assert.strictEqual(mockButtons[0].getAttribute('title'), 'Chế độ Sáng');

  // Clean up mock i18n
  delete mockWindow.i18n;
});

runTest('Buttons trigger toggle on click event', () => {
  ThemeManager.setTheme('light');
  const btn = mockButtons[0];

  btn.dispatchEvent({ type: 'click', preventDefault: () => {} });
  assert.strictEqual(ThemeManager.getMode(), 'dark');
});

// -----------------------------------------------------------------------------
// Test Section 6: CSS Integrity & Token Coverage across all 6 stylesheets
// -----------------------------------------------------------------------------
console.log('\n--- 6. CSS Integrity & Token Coverage ---');

const cssDir = path.join(__dirname, '../css');

runTest('style.css defines [data-theme="dark"] with full slate palette tokens', () => {
  const content = fs.readFileSync(path.join(cssDir, 'style.css'), 'utf-8');
  assert.ok(content.includes('[data-theme="dark"]'));
  assert.ok(content.includes('--bg-page: #0F172A;'));
  assert.ok(content.includes('--bg-card: #1E293B;'));
  assert.ok(content.includes('--bg-subtle: #1E293B;'));
  assert.ok(content.includes('--text-title: #F8FAFC;'));
  assert.ok(content.includes('--border-subtle: #334155;'));
  assert.ok(content.includes('.btn-theme-toggle'));
});

runTest('components.css defines dark overrides for modals, forms, and segmented lang-switcher', () => {
  const content = fs.readFileSync(path.join(cssDir, 'components.css'), 'utf-8');
  assert.ok(content.includes('[data-theme="dark"] .lang-switcher'));
  assert.ok(content.includes('[data-theme="dark"] .modal-dialog'));
  assert.ok(content.includes('[data-theme="dark"] .form-input'));
  assert.ok(content.includes('[data-theme="dark"] .dropdown-menu-export'));
});

runTest('sidebar.css defines [data-theme="dark"] tokens for navigation surfaces', () => {
  const content = fs.readFileSync(path.join(cssDir, 'sidebar.css'), 'utf-8');
  assert.ok(content.includes('[data-theme="dark"]'));
  assert.ok(content.includes('--sidebar-bg: #0F172A;'));
  assert.ok(content.includes('--sidebar-border: #334155;'));
  assert.ok(content.includes('--sidebar-text-primary: #F8FAFC;'));
});

runTest('workspace.css defines dark overrides and preserves white PDF canvas background', () => {
  const content = fs.readFileSync(path.join(cssDir, 'workspace.css'), 'utf-8');
  assert.ok(content.includes('[data-theme="dark"] .workspace-section'));
  assert.ok(content.includes('[data-theme="dark"] .workspace-toolbar'));
  assert.ok(content.includes('[data-theme="dark"] #pdfPreviewCanvas'));
  // Crucial requirement: PDF paper scan must remain white for true contrast
  assert.ok(content.includes('background: #ffffff;') || content.includes('background-color: #ffffff;'));
});

runTest('pricing.css defines dark overrides for tiers and comparison cards', () => {
  const content = fs.readFileSync(path.join(cssDir, 'pricing.css'), 'utf-8');
  assert.ok(content.includes('[data-theme="dark"] .pricing-section'));
  assert.ok(content.includes('[data-theme="dark"] .pricing-card'));
  assert.ok(content.includes('[data-theme="dark"] .pricing-card-pro'));
});

runTest('welcome.css defines [data-theme="dark"] tokens and welcome-theme-toggle', () => {
  const content = fs.readFileSync(path.join(cssDir, 'welcome.css'), 'utf-8');
  assert.ok(content.includes('[data-theme="dark"]'));
  assert.ok(content.includes('--wl-bg-page: #0F172A;'));
  assert.ok(content.includes('--wl-border-subtle: #334155;'));
  assert.ok(content.includes('.welcome-theme-toggle'));
});

runTest('welcome.css defines dark overrides for modal-dialog and auth forms', () => {
  const content = fs.readFileSync(path.join(cssDir, 'welcome.css'), 'utf-8');
  assert.ok(content.includes('[data-theme="dark"] .modal-dialog'));
  assert.ok(content.includes('[data-theme="dark"] .form-input'));
  assert.ok(content.includes('[data-theme="dark"] .form-label'));
  assert.ok(content.includes('[data-theme="dark"] .legal-modal-container'));
});

runTest('Both style.css and welcome.css ensure --text-inverse is #FFFFFF in dark mode for crisp CTA contrast', () => {
  const styleCss = fs.readFileSync(path.join(cssDir, 'style.css'), 'utf-8');
  const welcomeCss = fs.readFileSync(path.join(cssDir, 'welcome.css'), 'utf-8');
  assert.ok(styleCss.includes('--text-inverse: #FFFFFF;'));
  assert.ok(welcomeCss.includes('--wl-text-inverse: #FFFFFF;'));
});

runTest('Navigation auth buttons in welcome.html and index.html have synchronized pill shape and hover states', () => {
  const compCss = fs.readFileSync(path.join(cssDir, 'components.css'), 'utf-8');
  const welcomeCss = fs.readFileSync(path.join(cssDir, 'welcome.css'), 'utf-8');
  assert.ok(compCss.includes('.btn-login') && compCss.includes('--radius-pill'));
  assert.ok(welcomeCss.includes('#navBtnLogin') && welcomeCss.includes('--wl-radius-full'));
  assert.ok(welcomeCss.includes('#navBtnTrial') && welcomeCss.includes('--wl-radius-full'));
});

runTest('Contact modal team cards, channels, feedback form, admin, documents, and checkout modals define dark overrides', () => {
  const compCss = fs.readFileSync(path.join(cssDir, 'components.css'), 'utf-8');
  const welcomeCss = fs.readFileSync(path.join(cssDir, 'welcome.css'), 'utf-8');
  const pricingCss = fs.readFileSync(path.join(cssDir, 'pricing.css'), 'utf-8');

  for (const cssContent of [compCss, welcomeCss]) {
    assert.ok(cssContent.includes('[data-theme="dark"] .team-member-card'));
    assert.ok(cssContent.includes('[data-theme="dark"] .contact-channel-item'));
    assert.ok(cssContent.includes('[data-theme="dark"] .feedback-form'));
    assert.ok(cssContent.includes('[data-theme="dark"] .feedback-form .form-control'));
  }
  assert.ok(compCss.includes('[data-theme="dark"] .documents-card'));
  assert.ok(compCss.includes('[data-theme="dark"] .admin-header-card'));
  assert.ok(pricingCss.includes('[data-theme="dark"] .checkout-modal-card'));
  assert.ok(pricingCss.includes('[data-theme="dark"] .invoice-modal-card'));
});

// -----------------------------------------------------------------------------
// Test Section 7: HTML Preloaders, Buttons & Script Order
// -----------------------------------------------------------------------------
console.log('\n--- 7. HTML Preloaders, Buttons & Script Order ---');

const indexHtml = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf-8');
const welcomeHtml = fs.readFileSync(path.join(__dirname, '../welcome.html'), 'utf-8');

runTest('index.html contains synchronous Anti-FOUC preloader script in head', () => {
  assert.ok(indexHtml.includes('Anti-FOUC Theme Pre-loader'));
  assert.ok(indexHtml.includes("localStorage.getItem('pdfl_theme')"));
  assert.ok(indexHtml.includes("document.documentElement.setAttribute('data-theme', 'dark')"));
});

runTest('index.html includes themeToggleBtn button with light, dark, and auto SVG icons', () => {
  assert.ok(indexHtml.includes('id="themeToggleBtn"'));
  assert.ok(indexHtml.includes('class="theme-icon theme-icon-light"'));
  assert.ok(indexHtml.includes('class="theme-icon theme-icon-dark"'));
  assert.ok(indexHtml.includes('class="theme-icon theme-icon-auto"'));
});

runTest('index.html loads js/theme.js before bootstrap app.js', () => {
  const themeIdx = indexHtml.indexOf('src="js/theme.js"');
  const appIdx = indexHtml.indexOf('src="js/app.js"');
  assert.ok(themeIdx !== -1, 'js/theme.js must be loaded in index.html');
  assert.ok(appIdx !== -1, 'js/app.js must be loaded in index.html');
  assert.ok(themeIdx < appIdx, 'js/theme.js must load before js/app.js');
});

runTest('welcome.html contains synchronous Anti-FOUC preloader script in head', () => {
  assert.ok(welcomeHtml.includes('Anti-FOUC Theme Pre-loader'));
  assert.ok(welcomeHtml.includes("document.documentElement.setAttribute('data-theme', 'dark')"));
});

runTest('welcome.html includes welcomeThemeToggle button with SVG icons', () => {
  assert.ok(welcomeHtml.includes('id="welcomeThemeToggle"'));
  assert.ok(welcomeHtml.includes('class="theme-icon theme-icon-light"'));
  assert.ok(welcomeHtml.includes('class="theme-icon theme-icon-dark"'));
  assert.ok(welcomeHtml.includes('class="theme-icon theme-icon-auto"'));
});

runTest('welcome.html loads js/theme.js', () => {
  assert.ok(welcomeHtml.includes('src="js/theme.js"'));
});

runTest('welcome.html includes both loginModal and registerModal with synchronized auth links', () => {
  assert.ok(welcomeHtml.includes('id="loginModal"'));
  assert.ok(welcomeHtml.includes('id="registerModal"'));
  assert.ok(welcomeHtml.includes('id="linkSwitchRegister"'));
  assert.ok(welcomeHtml.includes('id="linkSwitchLogin"'));
});

// -----------------------------------------------------------------------------
// Test Section 8: i18n Dictionary Parity for Theme Keys
// -----------------------------------------------------------------------------
console.log('\n--- 8. i18n Dictionary Parity for Theme Keys ---');

const i18nContent = fs.readFileSync(path.join(__dirname, '../js/i18n.js'), 'utf-8');

const requiredThemeKeys = [
  'theme_toggle_label',
  'theme_light',
  'theme_dark',
  'theme_auto',
  'theme_status_light',
  'theme_status_dark',
  'theme_status_auto'
];

runTest('i18n.js has all required theme keys in both Vietnamese and English dictionaries', () => {
  const viMatch = i18nContent.indexOf('vi: {');
  const enMatch = i18nContent.indexOf('en: {');
  assert.ok(viMatch !== -1 && enMatch !== -1);

  const viBlock = i18nContent.substring(viMatch, enMatch);
  const enBlock = i18nContent.substring(enMatch);

  for (const key of requiredThemeKeys) {
    assert.ok(viBlock.includes(`"${key}"`), `Missing key '${key}' in vi dictionary`);
    assert.ok(enBlock.includes(`"${key}"`), `Missing key '${key}' in en dictionary`);
  }

  // Option 1 Mode naming parity verification
  assert.ok(viBlock.includes('"theme_dark": "Chế độ Tối"'));
  assert.ok(viBlock.includes('"theme_light": "Chế độ Sáng"'));
  assert.ok(viBlock.includes('"theme_auto": "Chế độ Tự động (Theo hệ thống)"'));
  assert.ok(viBlock.includes('"theme_toggle_label": "Chuyển đổi chế độ (Sáng / Tối / Tự động)"'));

  assert.ok(enBlock.includes('"theme_dark": "Dark Mode"'));
  assert.ok(enBlock.includes('"theme_light": "Light Mode"'));
  assert.ok(enBlock.includes('"theme_auto": "Auto Mode (System)"'));
  assert.ok(enBlock.includes('"theme_toggle_label": "Toggle display mode (Light / Dark / Auto)"'));
});

// -----------------------------------------------------------------------------
// Test Section 9: Strict Anti-Slop & Zero Dash Compliance
// -----------------------------------------------------------------------------
console.log('\n--- 9. Anti-Slop & Zero Dash Compliance ---');

const filesToCheck = [
  path.join(__dirname, '../js/theme.js'),
  path.join(__dirname, '../css/style.css'),
  path.join(__dirname, '../css/components.css'),
  path.join(__dirname, '../css/sidebar.css'),
  path.join(__dirname, '../css/workspace.css'),
  path.join(__dirname, '../css/pricing.css'),
  path.join(__dirname, '../css/welcome.css'),
  path.join(__dirname, '../index.html'),
  path.join(__dirname, '../welcome.html')
];

runTest('All dark theme files contain strictly zero en-dash and zero em-dash characters', () => {
  const dashPattern = /[\u2013\u2014]/;
  for (const filePath of filesToCheck) {
    const content = fs.readFileSync(filePath, 'utf-8');
    const hasDash = dashPattern.test(content);
    assert.strictEqual(
      hasDash,
      false,
      `File ${path.basename(filePath)} must not contain em-dash or en-dash characters!`
    );
  }
});

// -----------------------------------------------------------------------------
// Summary
// -----------------------------------------------------------------------------
console.log('\n================================================================');
console.log(`Frontend Dark Theme Test Suites Result: ${passedTests}/${totalTests} PASSED`);
console.log('================================================================\n');

if (passedTests !== totalTests) {
  process.exit(1);
}
