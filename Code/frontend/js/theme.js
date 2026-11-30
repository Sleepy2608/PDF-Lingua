/**
 * PDF-Lingua: Theme Management Module (ThemeManager)
 * -------------------------------------------------------------
 * Provides seamless 3-mode theme control: Light, Dark, Auto (System).
 * Persists user preference via localStorage ('pdfl_theme').
 * Anti-slop craft: zero FOUC, responsive system listener, accessible controls.
 */

(function (root, factory) {
  var instance = factory();
  if (typeof module === 'object' && module && module.exports) {
    module.exports = instance;
  }
  if (root) {
    root.pdfLinguaTheme = instance;
  }
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this), function () {
  'use strict';

  var STORAGE_KEY = 'pdfl_theme';
  var VALID_MODES = ['light', 'dark', 'auto'];
  var DEFAULT_MODE = 'auto';

  function getSystemPreference() {
    try {
      if (typeof window !== 'undefined' && window.matchMedia) {
        return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      }
    } catch (err) {
      // Fallback if matchMedia is unavailable
    }
    return 'light';
  }

  function getStoredMode() {
    try {
      if (typeof localStorage !== 'undefined') {
        var saved = localStorage.getItem(STORAGE_KEY);
        if (saved && VALID_MODES.indexOf(saved) !== -1) {
          return saved;
        }
      }
    } catch (err) {
      // LocalStorage access might be blocked in private browsing
    }
    return DEFAULT_MODE;
  }

  function saveMode(mode) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, mode);
      }
    } catch (err) {
      // Silently handle storage errors
    }
  }

  function getLocalizedLabel(mode) {
    var i18nInstance = (typeof window !== 'undefined') ? (window.i18n || window.PDFL_i18n || window.pdfLinguaI18n) : null;
    var hasI18n = i18nInstance && typeof i18nInstance.t === 'function';
    if (hasI18n) {
      var keyMap = {
        light: 'theme_status_light',
        dark: 'theme_status_dark',
        auto: 'theme_status_auto'
      };
      var text = i18nInstance.t(keyMap[mode]);
      if (text && text !== keyMap[mode]) {
        return text;
      }
    }

    var defaultLabels = {
      light: 'Chế độ Sáng (Light Mode)',
      dark: 'Chế độ Tối (Dark Mode)',
      auto: 'Chế độ Tự động theo hệ thống (System Auto)'
    };
    return defaultLabels[mode] || defaultLabels.auto;
  }

  function updateToggleButtons(mode, resolved) {
    if (typeof document === 'undefined') return;

    var selectors = ['#themeToggleBtn', '#welcomeThemeToggle', '.btn-theme-toggle', '.welcome-theme-toggle'];
    var buttons = document.querySelectorAll(selectors.join(','));

    var label = getLocalizedLabel(mode);

    for (var i = 0; i < buttons.length; i++) {
      var btn = buttons[i];
      btn.setAttribute('aria-label', label);
      btn.setAttribute('title', label);
      btn.setAttribute('data-theme-current', mode);
      btn.setAttribute('data-theme-resolved', resolved);
    }
  }

  var ThemeManager = {
    getMode: function () {
      return getStoredMode();
    },

    getResolvedTheme: function () {
      var mode = getStoredMode();
      return mode === 'auto' ? getSystemPreference() : mode;
    },

    applyTheme: function (mode) {
      if (!mode || VALID_MODES.indexOf(mode) === -1) {
        mode = getStoredMode();
      }

      var resolved = mode === 'auto' ? getSystemPreference() : mode;

      if (typeof document !== 'undefined' && document.documentElement) {
        var doc = document.documentElement;

        if (resolved === 'dark') {
          doc.setAttribute('data-theme', 'dark');
        } else {
          doc.removeAttribute('data-theme');
        }

        doc.setAttribute('data-theme-mode', mode);
      }

      updateToggleButtons(mode, resolved);

      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        try {
          var evt = new CustomEvent('pdfl:themechange', {
            detail: { mode: mode, resolved: resolved }
          });
          window.dispatchEvent(evt);
        } catch (e) {
          // Legacy event fallback
        }
      }

      return { mode: mode, resolved: resolved };
    },

    setTheme: function (mode) {
      if (VALID_MODES.indexOf(mode) === -1) {
        mode = DEFAULT_MODE;
      }
      saveMode(mode);
      return this.applyTheme(mode);
    },

    toggle: function () {
      var current = getStoredMode();
      var currentIndex = VALID_MODES.indexOf(current);
      var nextIndex = (currentIndex + 1) % VALID_MODES.length;
      var nextMode = VALID_MODES[nextIndex];
      return this.setTheme(nextMode);
    },

    bindButtons: function () {
      if (typeof document === 'undefined') return;

      var selectors = ['#themeToggleBtn', '#welcomeThemeToggle', '.btn-theme-toggle', '.welcome-theme-toggle'];
      var buttons = document.querySelectorAll(selectors.join(','));

      var self = this;
      for (var i = 0; i < buttons.length; i++) {
        var btn = buttons[i];
        if (!btn.getAttribute('data-theme-bound')) {
          btn.setAttribute('data-theme-bound', 'true');
          btn.addEventListener('click', function (e) {
            e.preventDefault();
            self.toggle();
          });
        }
      }
    },

    init: function () {
      var currentMode = getStoredMode();
      this.applyTheme(currentMode);

      if (typeof window !== 'undefined' && window.matchMedia) {
        try {
          var mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
          var self = this;
          var changeHandler = function () {
            if (getStoredMode() === 'auto') {
              self.applyTheme('auto');
            }
          };

          if (mediaQuery.addEventListener) {
            mediaQuery.addEventListener('change', changeHandler);
          } else if (mediaQuery.addListener) {
            mediaQuery.addListener(changeHandler);
          }
        } catch (err) {
          // Silently handle listener errors
        }
      }

      this.bindButtons();

      if (typeof document !== 'undefined') {
        var self = this;
        document.addEventListener('languageChanged', function () {
          updateToggleButtons(getStoredMode(), self.getResolvedTheme());
        });
      }
    }
  };

  // Auto initialize when DOM is ready
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () {
        ThemeManager.init();
      });
    } else {
      ThemeManager.init();
    }
  }

  return ThemeManager;
});
