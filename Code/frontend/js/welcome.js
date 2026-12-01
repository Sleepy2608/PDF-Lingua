/**
 * PDF-Lingua - Standalone Welcome Landing Page Script
 * -------------------------------------------------------------
 * Lightweight Vanilla JS modular controller.
 * Handles sticky navbar scroll state, mobile menu toggle,
 * and active section navigation tracking.
 */

(function () {
  'use strict';

  function initWelcomeController() {
    // 1. Sticky Glass Header Scroll Indicator
    var navbar = document.getElementById('welcomeNavbar');
    if (navbar) {
      var handleScroll = function () {
        if (window.scrollY > 20) {
          navbar.classList.add('is-scrolled');
        } else {
          navbar.classList.remove('is-scrolled');
        }
      };
      window.addEventListener('scroll', handleScroll, { passive: true });
      handleScroll();
    }

    // 2. Mobile Menu Toggle & Keyboard Accessibility
    var mobileToggle = document.getElementById('btnWelcomeMobileMenu');
    var mobileDrawer = document.getElementById('welcomeMobileDrawer');
    if (mobileToggle && mobileDrawer) {
      var toggleMobileMenu = function (forceState) {
        var isCurrentlyOpen = mobileToggle.getAttribute('aria-expanded') === 'true';
        var nextState = typeof forceState === 'boolean' ? forceState : !isCurrentlyOpen;
        mobileToggle.setAttribute('aria-expanded', String(nextState));
        mobileDrawer.setAttribute('aria-hidden', String(!nextState));
        if (nextState) {
          mobileDrawer.classList.add('is-open');
        } else {
          mobileDrawer.classList.remove('is-open');
        }
      };

      mobileToggle.addEventListener('click', function (e) {
        e.stopPropagation();
        toggleMobileMenu();
      });

      // Close drawer when clicking any link inside it
      var mobileLinks = mobileDrawer.querySelectorAll('a');
      mobileLinks.forEach(function (link) {
        link.addEventListener('click', function () {
          toggleMobileMenu(false);
        });
      });

      // Close on Escape key press
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && mobileDrawer.classList.contains('is-open')) {
          toggleMobileMenu(false);
          mobileToggle.focus();
        }
      });

      // Close on click outside
      document.addEventListener('click', function (e) {
        if (
          mobileDrawer.classList.contains('is-open') &&
          !mobileDrawer.contains(e.target) &&
          !mobileToggle.contains(e.target)
        ) {
          toggleMobileMenu(false);
        }
      });

      // Close on resize if expanded past mobile/tablet breakpoint
      window.addEventListener('resize', function () {
        if (window.innerWidth > 1024 && mobileDrawer.classList.contains('is-open')) {
          toggleMobileMenu(false);
        }
      }, { passive: true });
    }

    // 3. Section Visibility & Active Link Tracking
    var desktopNavLinks = document.querySelectorAll('.welcome-nav-link');
    var trackedSections = document.querySelectorAll('section[id], footer[id]');

    if ('IntersectionObserver' in window && trackedSections.length > 0 && desktopNavLinks.length > 0) {
      var observerOptions = {
        root: null,
        rootMargin: '-20% 0px -65% 0px',
        threshold: 0
      };

      var sectionObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            var currentId = entry.target.getAttribute('id');
            desktopNavLinks.forEach(function (link) {
              var href = link.getAttribute('href');
              if (href === '#' + currentId) {
                link.classList.add('is-active');
              } else {
                link.classList.remove('is-active');
              }
            });
          }
        });
      }, observerOptions);

      trackedSections.forEach(function (sec) {
        sectionObserver.observe(sec);
      });
    }

    // 4. Interactive Dual-Pane Preview Paragraph Synchronization
    var syncParagraphs = document.querySelectorAll('.welcome-doc-para[data-sync-id]');
    if (syncParagraphs.length > 0) {
      syncParagraphs.forEach(function (para) {
        para.addEventListener('mouseenter', function () {
          var syncId = para.getAttribute('data-sync-id');
          if (syncId) {
            document.querySelectorAll('.welcome-doc-para[data-sync-id="' + syncId + '"]').forEach(function (el) {
              el.classList.add('is-sync-active');
            });
          }
        });

        para.addEventListener('mouseleave', function () {
          var syncId = para.getAttribute('data-sync-id');
          if (syncId) {
            document.querySelectorAll('.welcome-doc-para[data-sync-id="' + syncId + '"]').forEach(function (el) {
              el.classList.remove('is-sync-active');
            });
          }
        });
      });
    }

    // 5. Interactive Bento Micro-Visual Row Switcher
    var bentoRows = document.querySelectorAll('.mini-sync-row');
    if (bentoRows.length > 0) {
      bentoRows.forEach(function (row) {
        row.addEventListener('mouseenter', function () {
          bentoRows.forEach(function (r) {
            r.classList.remove('active');
          });
          row.classList.add('active');
        });
      });
    }

    // 6. Pricing Plans Billing Toggle (Monthly / Yearly - Syncs Pro & Ultra cards)
    var btnMonthly = document.getElementById('btnBillingMonthly');
    var btnYearly = document.getElementById('btnBillingYearly');

    if (btnMonthly && btnYearly) {
      var setBillingCycle = function (cycle) {
        var isEn = (window.PDFL_i18n && typeof window.PDFL_i18n.getLanguage === 'function')
          ? window.PDFL_i18n.getLanguage() === 'en'
          : (window.i18n && typeof window.i18n.getLanguage === 'function' ? window.i18n.getLanguage() === 'en' : false);
        var isYearly = cycle === 'yearly';

        btnYearly.classList.toggle('active', isYearly);
        btnYearly.setAttribute('aria-selected', isYearly ? 'true' : 'false');
        btnMonthly.classList.toggle('active', !isYearly);
        btnMonthly.setAttribute('aria-selected', !isYearly ? 'true' : 'false');

        // Pro Card elements
        var proName = document.getElementById('proPlanName');
        var proTagline = document.getElementById('proPlanTagline');
        var priceValuePro = document.getElementById('priceValuePro');
        var pricePeriodPro = document.getElementById('pricePeriodPro');
        var proOriginal = document.getElementById('proPlanOriginalPrice');
        var proSubnote = document.getElementById('proPlanSubnote');
        var proBadge = document.getElementById('proPlanDiscountBadge');

        if (proName) proName.textContent = isYearly ? (isEn ? 'Pro Yearly Plan' : 'Gói Pro Hàng Năm') : (isEn ? 'Pro Monthly Plan' : 'Gói Pro Hàng Tháng');
        if (proTagline) proTagline.textContent = isYearly ? (isEn ? 'Pro Yearly plan, save over 25%' : 'Gói Pro theo năm, tiết kiệm hơn 25%') : (isEn ? 'Flexible monthly billing, unlock full AI & OCR features' : 'Linh hoạt theo tháng, mở khóa toàn bộ tính năng AI & OCR');
        if (priceValuePro) priceValuePro.textContent = isYearly ? '350.000đ' : '39.000đ';
        if (pricePeriodPro) pricePeriodPro.textContent = isYearly ? (isEn ? '/ year' : '/ năm') : (isEn ? '/ month' : '/ tháng');
        if (proOriginal) proOriginal.style.display = isYearly ? 'inline' : 'none';
        if (proSubnote) proSubnote.textContent = isYearly
          ? (isEn ? 'Equivalent to ~29,100 VND / month (365 days)' : 'Tương đương ~29.100đ / tháng (Hiệu lực 365 ngày)')
          : (isEn ? 'Flexible monthly billing (30 days)' : 'Thanh toán linh hoạt từng tháng (30 ngày)');
        if (proBadge) {
          proBadge.textContent = isEn ? 'BEST VALUE -25%' : 'TIẾT KIỆM NHẤT -25%';
          proBadge.style.display = isYearly ? 'inline-flex' : 'none';
        }

        // Ultra Card elements
        var ultraName = document.getElementById('ultraPlanName');
        var ultraTagline = document.getElementById('ultraPlanTagline');
        var priceValueUltra = document.getElementById('priceValueUltra');
        var pricePeriodUltra = document.getElementById('pricePeriodUltra');
        var ultraOriginal = document.getElementById('ultraPlanOriginalPrice');
        var ultraSubnote = document.getElementById('ultraPlanSubnote');
        var ultraBadge = document.getElementById('ultraPlanDiscountBadge');

        if (ultraName) ultraName.textContent = isYearly ? (isEn ? 'Ultra Yearly Plan' : 'Gói Ultra Hàng Năm') : (isEn ? 'Ultra Monthly Plan' : 'Gói Ultra Hàng Tháng');
        if (ultraTagline) ultraTagline.textContent = isYearly ? (isEn ? 'Ultra Yearly plan, save 24% for long-term research' : 'Gói Ultra theo năm, tiết kiệm 24% cho nghiên cứu dài hạn') : (isEn ? 'In-depth research, heavy volume & deep RAG intelligence' : 'Nghiên cứu chuyên sâu, xử lý khối lượng lớn & RAG nâng cao');
        if (priceValueUltra) priceValueUltra.textContent = isYearly ? '900.000đ' : '99.000đ';
        if (pricePeriodUltra) pricePeriodUltra.textContent = isYearly ? (isEn ? '/ year' : '/ năm') : (isEn ? '/ month' : '/ tháng');
        if (ultraOriginal) ultraOriginal.style.display = isYearly ? 'inline' : 'none';
        if (ultraSubnote) ultraSubnote.textContent = isYearly
          ? (isEn ? 'Equivalent to 75,000 VND / month (365 days)' : 'Tương đương 75.000đ / tháng (Hiệu lực 365 ngày)')
          : (isEn ? 'Flexible monthly billing (30 days)' : 'Thanh toán linh hoạt từng tháng (30 ngày)');
        if (ultraBadge) {
          ultraBadge.textContent = isEn ? 'SAVE 24%' : 'TIẾT KIỆM 24%';
          ultraBadge.style.display = isYearly ? 'inline-flex' : 'none';
        }
      };

      btnMonthly.addEventListener('click', function () {
        setBillingCycle('monthly');
      });

      btnYearly.addEventListener('click', function () {
        setBillingCycle('yearly');
      });

      document.addEventListener('languageChanged', function () {
        var currentCycle = btnYearly.classList.contains('active') ? 'yearly' : 'monthly';
        setBillingCycle(currentCycle);
      });
    }

    // 7. Smooth Scrolling with Sticky Navbar Offset Compensation
    var smoothScrollLinks = document.querySelectorAll('a[href^="#welcome"]');
    if (smoothScrollLinks.length > 0) {
      smoothScrollLinks.forEach(function (link) {
        link.addEventListener('click', function (e) {
          var targetId = link.getAttribute('href');
          if (targetId && targetId.length > 1) {
            var targetEl = document.querySelector(targetId);
            if (targetEl) {
              e.preventDefault();
              var headerHeight = navbar ? navbar.offsetHeight : 72;
              var targetPosition = targetEl.getBoundingClientRect().top + window.pageYOffset - headerHeight - 16;
              var prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
              window.scrollTo({
                top: Math.max(0, targetPosition),
                behavior: prefersReduced ? 'auto' : 'smooth'
              });
              if (history.pushState) {
                history.pushState(null, null, targetId);
              }
            }
          }
        });
      });
    }

    // 8. Scroll Reveal Observer with Reduced Motion Fallback
    var revealElements = document.querySelectorAll('.welcome-reveal');
    if (revealElements.length > 0) {
      var prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (prefersReducedMotion || !('IntersectionObserver' in window)) {
        revealElements.forEach(function (el) {
          el.classList.add('is-revealed');
        });
      } else {
        var revealObserver = new IntersectionObserver(function (entries, observer) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-revealed');
              observer.unobserve(entry.target);
            }
          });
        }, {
          root: null,
          rootMargin: '0px 0px -40px 0px',
          threshold: 0.1
        });

        revealElements.forEach(function (el) {
          revealObserver.observe(el);
        });
      }
    }

    // 9. Login & Register Modal Controller (with automatic redirection to index.html on auth success)
    var loginModal = document.getElementById('loginModal');
    var navBtnLogin = document.getElementById('navBtnLogin');
    var mobileBtnLogin = document.getElementById('btnWelcomeMobileLogin');
    var btnCloseLoginModal = document.getElementById('btnCloseLoginModal');
    var loginForm = document.getElementById('loginForm');
    var loginEmail = document.getElementById('loginEmail');
    var loginPassword = document.getElementById('loginPassword');
    var loginEmailError = document.getElementById('loginEmailError');
    var loginPasswordError = document.getElementById('loginPasswordError');
    var loginAlert = document.getElementById('loginAlert');
    var toggleLoginPassword = document.getElementById('toggleLoginPassword');
    var btnSubmitLogin = document.getElementById('btnSubmitLogin');
    var loginSpinner = document.getElementById('loginSpinner');
    var loginBtnText = document.getElementById('loginBtnText');

    var registerModal = document.getElementById('registerModal');
    var btnCloseRegisterModal = document.getElementById('btnCloseRegisterModal');
    var registerForm = document.getElementById('registerForm');
    var regFullName = document.getElementById('regFullName');
    var regEmail = document.getElementById('regEmail');
    var regPassword = document.getElementById('regPassword');
    var regConfirmPassword = document.getElementById('regConfirmPassword');
    var regFullNameError = document.getElementById('regFullNameError');
    var regEmailError = document.getElementById('regEmailError');
    var regPasswordError = document.getElementById('regPasswordError');
    var regConfirmPasswordError = document.getElementById('regConfirmPasswordError');
    var registerAlert = document.getElementById('registerAlert');
    var toggleRegPassword = document.getElementById('toggleRegPassword');
    var toggleRegConfirmPassword = document.getElementById('toggleRegConfirmPassword');
    var btnSubmitRegister = document.getElementById('btnSubmitRegister');
    var regSpinner = document.getElementById('regSpinner');
    var regBtnText = document.getElementById('regBtnText');
    var isRegisterSubmitting = false;

    var tAuth = function (key, fallback) {
      if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function') {
        var translated = window.i18n.t(key);
        if (translated && translated !== key) {
          return translated;
        }
      }
      return fallback;
    };

    var resolveAuthApiBaseUrl = function () {
      return (window.location.protocol === 'file:' || (window.location.port && window.location.port !== '8000'))
        ? (window.location.protocol === 'https:' ? 'https:' : 'http:') + '//' + ((window.location.hostname && window.location.hostname !== '') ? window.location.hostname : '127.0.0.1') + ':8000'
        : '';
    };

    var saveWelcomeAuthSession = function (token, user) {
      if (!token || typeof token !== 'string' || !token.trim()) {
        return false;
      }
      var normalizedUser = user ? {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        role: user.role || 'free',
        avatar_url: user.avatar_url !== undefined ? user.avatar_url : null
      } : null;

      var stored = false;
      try {
        if (window.localStorage) {
          window.localStorage.setItem('pdfl_token', token);
          if (normalizedUser) {
            window.localStorage.setItem('pdfl_user', JSON.stringify(normalizedUser));
          }
          if (window.localStorage.getItem('pdfl_token') === token) {
            stored = true;
          }
        }
      } catch (_localErr) {
        // Fallback to sessionStorage below
      }

      try {
        if (window.sessionStorage) {
          window.sessionStorage.setItem('pdfl_token', token);
          if (normalizedUser) {
            window.sessionStorage.setItem('pdfl_user', JSON.stringify(normalizedUser));
          }
          if (window.sessionStorage.getItem('pdfl_token') === token) {
            stored = true;
          }
        }
      } catch (_sessErr) {
        // Ignore sessionStorage error
      }

      return stored;
    };

    var resetPasswordToggle = function (btn, input, showAriaKey, showAriaFallback) {
      if (input) {
        input.setAttribute('type', 'password');
      }
      if (btn) {
        var eyeOpen = btn.querySelector('.eye-open');
        var eyeClosed = btn.querySelector('.eye-closed');
        if (eyeOpen && eyeClosed) {
          eyeOpen.style.display = 'block';
          eyeClosed.style.display = 'none';
        }
        btn.setAttribute('aria-label', tAuth(showAriaKey, showAriaFallback));
      }
    };

    var clearRegisterFieldError = function (inputEl, errorEl) {
      if (inputEl && inputEl.classList) {
        inputEl.classList.remove('is-invalid');
        inputEl.removeAttribute('aria-invalid');
      }
      if (errorEl) {
        errorEl.textContent = '';
        errorEl.classList.remove('active');
      }
    };

    var showRegisterFieldError = function (inputEl, errorEl, message) {
      if (inputEl && inputEl.classList) {
        inputEl.classList.add('is-invalid');
        inputEl.setAttribute('aria-invalid', 'true');
      }
      if (errorEl) {
        errorEl.textContent = message;
        errorEl.classList.add('active');
      }
    };

    var clearAllRegisterFieldErrors = function () {
      clearRegisterFieldError(regFullName, regFullNameError);
      clearRegisterFieldError(regEmail, regEmailError);
      clearRegisterFieldError(regPassword, regPasswordError);
      clearRegisterFieldError(regConfirmPassword, regConfirmPasswordError);
    };

    var clearRegisterAlert = function () {
      if (!registerAlert) return;
      registerAlert.style.display = 'none';
      registerAlert.textContent = '';
      registerAlert.className = 'form-alert';
    };

    var showRegisterAlert = function (message, type) {
      if (!registerAlert) return;
      registerAlert.className = 'form-alert ' + (type === 'success' ? 'alert-success' : 'alert-error');
      registerAlert.textContent = message;
      registerAlert.style.display = 'flex';
    };

    var setRegisterLoadingState = function (loading, customText) {
      isRegisterSubmitting = loading;
      if (btnSubmitRegister) btnSubmitRegister.disabled = loading;
      if (regSpinner) regSpinner.style.display = loading ? 'inline-block' : 'none';
      if (regBtnText) {
        regBtnText.textContent = customText
          ? customText
          : (loading
            ? tAuth('auth_registering', 'Đang tạo tài khoản...')
            : tAuth('auth_btn_register', 'Tạo tài khoản'));
      }
    };

    var resetRegisterModalState = function () {
      if (registerForm && typeof registerForm.reset === 'function') {
        registerForm.reset();
      }
      clearRegisterAlert();
      clearAllRegisterFieldErrors();
      resetPasswordToggle(toggleRegPassword, regPassword, 'auth_show_password_aria', 'Hiện mật khẩu');
      resetPasswordToggle(toggleRegConfirmPassword, regConfirmPassword, 'auth_show_confirm_password_aria', 'Hiện mật khẩu xác nhận');
      setRegisterLoadingState(false);
    };

    var closeRegisterModal = function () {
      if (!registerModal) return;
      registerModal.setAttribute('hidden', '');
      resetRegisterModalState();
      if (window.PDFLinguaWelcomeModalManager) {
        window.PDFLinguaWelcomeModalManager.sync();
      } else {
        document.body.style.overflow = '';
      }
    };

    var closeLoginModal = function () {
      if (!loginModal) return;
      loginModal.setAttribute('hidden', '');
      if (window.PDFLinguaWelcomeModalManager) {
        window.PDFLinguaWelcomeModalManager.sync();
      } else {
        document.body.style.overflow = '';
      }
      if (loginForm) {
        loginForm.reset();
      }
      resetPasswordToggle(toggleLoginPassword, loginPassword, 'auth_show_password_aria', 'Hiện mật khẩu');
      if (loginAlert) {
        loginAlert.style.display = 'none';
        loginAlert.textContent = '';
        loginAlert.className = 'form-alert';
      }
      if (loginEmailError) {
        loginEmailError.textContent = '';
        loginEmailError.classList.remove('active');
      }
      if (loginPasswordError) {
        loginPasswordError.textContent = '';
        loginPasswordError.classList.remove('active');
      }
    };

    var openLoginModal = function () {
      if (!loginModal) return;
      if (registerModal && !registerModal.hasAttribute('hidden')) {
        closeRegisterModal();
      }
      var mobileToggle = document.getElementById('btnWelcomeMobileMenu');
      var mobileDrawer = document.getElementById('welcomeMobileDrawer');
      if (mobileToggle && mobileDrawer && mobileDrawer.classList.contains('is-open')) {
        mobileToggle.setAttribute('aria-expanded', 'false');
        mobileDrawer.setAttribute('aria-hidden', 'true');
        mobileDrawer.classList.remove('is-open');
      }
      loginModal.removeAttribute('hidden');
      if (window.PDFLinguaWelcomeModalManager) {
        window.PDFLinguaWelcomeModalManager.sync();
      } else {
        document.body.style.overflow = 'hidden';
      }
      if (loginAlert) {
        loginAlert.style.display = 'none';
        loginAlert.textContent = '';
        loginAlert.className = 'form-alert';
      }
      if (loginEmailError) {
        loginEmailError.textContent = '';
        loginEmailError.classList.remove('active');
      }
      if (loginPasswordError) {
        loginPasswordError.textContent = '';
        loginPasswordError.classList.remove('active');
      }
      if (loginEmail) {
        setTimeout(function () {
          loginEmail.focus();
        }, 60);
      }
    };

    var openRegisterModal = function () {
      if (!registerModal) return;
      if (loginModal && !loginModal.hasAttribute('hidden')) {
        closeLoginModal();
      }
      var mobileToggle = document.getElementById('btnWelcomeMobileMenu');
      var mobileDrawer = document.getElementById('welcomeMobileDrawer');
      if (mobileToggle && mobileDrawer && mobileDrawer.classList.contains('is-open')) {
        mobileToggle.setAttribute('aria-expanded', 'false');
        mobileDrawer.setAttribute('aria-hidden', 'true');
        mobileDrawer.classList.remove('is-open');
      }
      resetRegisterModalState();
      registerModal.removeAttribute('hidden');
      if (window.PDFLinguaWelcomeModalManager) {
        window.PDFLinguaWelcomeModalManager.sync();
      } else {
        document.body.style.overflow = 'hidden';
      }
      if (regFullName) {
        setTimeout(function () {
          regFullName.focus();
        }, 60);
      }
    };

    if (navBtnLogin) {
      navBtnLogin.addEventListener('click', function (e) {
        e.preventDefault();
        openLoginModal();
      });
    }

    if (mobileBtnLogin) {
      mobileBtnLogin.addEventListener('click', function (e) {
        e.preventDefault();
        openLoginModal();
      });
    }

    if (btnCloseLoginModal) {
      btnCloseLoginModal.addEventListener('click', function () {
        closeLoginModal();
      });
    }

    if (btnCloseRegisterModal) {
      btnCloseRegisterModal.addEventListener('click', function () {
        closeRegisterModal();
      });
    }

    if (loginModal) {
      loginModal.addEventListener('click', function (e) {
        var switchRegisterLink = e.target && (
          e.target.id === 'linkSwitchRegister' ||
          (typeof e.target.closest === 'function' && e.target.closest('#linkSwitchRegister'))
        );
        if (switchRegisterLink) {
          e.preventDefault();
          openRegisterModal();
          return;
        }
        if (e.target === loginModal) {
          closeLoginModal();
        }
      });
    }

    if (registerModal) {
      registerModal.addEventListener('click', function (e) {
        var switchLoginLink = e.target && (
          e.target.id === 'linkSwitchLogin' ||
          (typeof e.target.closest === 'function' && e.target.closest('#linkSwitchLogin'))
        );
        if (switchLoginLink) {
          e.preventDefault();
          openLoginModal();
          return;
        }
        if (e.target === registerModal) {
          closeRegisterModal();
        }
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (registerModal && !registerModal.hasAttribute('hidden')) {
        closeRegisterModal();
        if (navBtnLogin && typeof navBtnLogin.focus === 'function') {
          navBtnLogin.focus();
        }
        return;
      }
      if (loginModal && !loginModal.hasAttribute('hidden')) {
        closeLoginModal();
        if (navBtnLogin && typeof navBtnLogin.focus === 'function') {
          navBtnLogin.focus();
        }
      }
    });

    var bindPasswordToggle = function (btn, input, showAriaKey, showAriaFallback) {
      if (!btn || !input) return;
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        var isPassword = input.getAttribute('type') === 'password';
        input.setAttribute('type', isPassword ? 'text' : 'password');
        var eyeOpen = btn.querySelector('.eye-open');
        var eyeClosed = btn.querySelector('.eye-closed');
        if (eyeOpen && eyeClosed) {
          eyeOpen.style.display = isPassword ? 'none' : 'block';
          eyeClosed.style.display = isPassword ? 'block' : 'none';
        }
        btn.setAttribute(
          'aria-label',
          isPassword
            ? tAuth('auth_hide_password_aria', 'Ẩn mật khẩu')
            : tAuth(showAriaKey, showAriaFallback)
        );
      });
    };

    bindPasswordToggle(toggleLoginPassword, loginPassword, 'auth_show_password_aria', 'Hiện mật khẩu');
    bindPasswordToggle(toggleRegPassword, regPassword, 'auth_show_password_aria', 'Hiện mật khẩu');
    bindPasswordToggle(toggleRegConfirmPassword, regConfirmPassword, 'auth_show_confirm_password_aria', 'Hiện mật khẩu xác nhận');

    // Live error cleanup for Register inputs
    [
      { input: regFullName, error: regFullNameError },
      { input: regEmail, error: regEmailError },
      { input: regPassword, error: regPasswordError },
      { input: regConfirmPassword, error: regConfirmPasswordError }
    ].forEach(function (pair) {
      if (pair.input) {
        pair.input.addEventListener('input', function () {
          clearRegisterFieldError(pair.input, pair.error);
        });
      }
    });

    var validateRegisterForm = function () {
      var isValid = true;
      var firstInvalidInput = null;

      // 0. Full name (optional, max 150 chars)
      if (regFullName && regFullName.value) {
        var fullNameVal = regFullName.value.trim();
        if (fullNameVal.length > 150) {
          showRegisterFieldError(regFullName, regFullNameError, tAuth('auth_val_name_max', 'Họ và tên không được vượt quá 150 ký tự.'));
          isValid = false;
          firstInvalidInput = firstInvalidInput || regFullName;
        }
      }

      // 1. Email validation
      var emailVal = regEmail ? regEmail.value.trim() : '';
      var emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailVal) {
        showRegisterFieldError(regEmail, regEmailError, tAuth('auth_val_email_req', 'Vui lòng nhập địa chỉ email.'));
        isValid = false;
        firstInvalidInput = firstInvalidInput || regEmail;
      } else if (!emailRegex.test(emailVal)) {
        showRegisterFieldError(regEmail, regEmailError, tAuth('auth_val_email_format', 'Định dạng email không hợp lệ (ví dụ: ten@domain.com).'));
        isValid = false;
        firstInvalidInput = firstInvalidInput || regEmail;
      }

      // 2. Password validation (matches auth.js rules)
      var pwdVal = regPassword ? regPassword.value : '';
      if (!pwdVal) {
        showRegisterFieldError(regPassword, regPasswordError, tAuth('auth_val_pass_req', 'Vui lòng nhập mật khẩu.'));
        isValid = false;
        firstInvalidInput = firstInvalidInput || regPassword;
      } else if (pwdVal.length < 8) {
        showRegisterFieldError(regPassword, regPasswordError, tAuth('auth_val_pass_min', 'Mật khẩu phải có tối thiểu 8 ký tự.'));
        isValid = false;
        firstInvalidInput = firstInvalidInput || regPassword;
      } else if (pwdVal.length > 128) {
        showRegisterFieldError(regPassword, regPasswordError, tAuth('auth_val_pass_max', 'Mật khẩu không được vượt quá 128 ký tự.'));
        isValid = false;
        firstInvalidInput = firstInvalidInput || regPassword;
      } else if (!/[a-zA-Z]/.test(pwdVal)) {
        showRegisterFieldError(regPassword, regPasswordError, tAuth('auth_val_pass_letter', 'Mật khẩu phải chứa ít nhất một chữ cái.'));
        isValid = false;
        firstInvalidInput = firstInvalidInput || regPassword;
      } else if (!/[0-9]/.test(pwdVal)) {
        showRegisterFieldError(regPassword, regPasswordError, tAuth('auth_val_pass_number', 'Mật khẩu phải chứa ít nhất một chữ số.'));
        isValid = false;
        firstInvalidInput = firstInvalidInput || regPassword;
      }

      // 3. Confirm password validation
      var confirmVal = regConfirmPassword ? regConfirmPassword.value : '';
      if (!confirmVal) {
        showRegisterFieldError(regConfirmPassword, regConfirmPasswordError, tAuth('auth_val_confirm_req', 'Vui lòng nhập lại mật khẩu xác nhận.'));
        isValid = false;
        firstInvalidInput = firstInvalidInput || regConfirmPassword;
      } else if (confirmVal.length > 128) {
        showRegisterFieldError(regConfirmPassword, regConfirmPasswordError, tAuth('auth_val_confirm_max', 'Mật khẩu xác nhận không được vượt quá 128 ký tự.'));
        isValid = false;
        firstInvalidInput = firstInvalidInput || regConfirmPassword;
      } else if (pwdVal && confirmVal !== pwdVal) {
        showRegisterFieldError(regConfirmPassword, regConfirmPasswordError, tAuth('auth_val_confirm_mismatch', 'Mật khẩu xác nhận không khớp với mật khẩu đã nhập.'));
        isValid = false;
        firstInvalidInput = firstInvalidInput || regConfirmPassword;
      }

      if (firstInvalidInput && typeof firstInvalidInput.focus === 'function') {
        firstInvalidInput.focus();
      }

      return isValid;
    };

    var formatRegValidationErrorMessage = function (fieldKey, rawMessage) {
      var raw = String(rawMessage || '').trim();
      var lower = raw.toLowerCase();

      if (fieldKey === 'email') {
        if (lower.indexOf('valid email') !== -1 || lower.indexOf('email address') !== -1) {
          return tAuth('auth_val_email_format', 'Định dạng email không hợp lệ (ví dụ: ten@domain.com).');
        }
        if (lower.indexOf('field required') !== -1 || lower.indexOf('missing') !== -1) {
          return tAuth('auth_val_email_req', 'Vui lòng nhập địa chỉ email.');
        }
      }

      if (fieldKey === 'password') {
        if (lower.indexOf('at least 8') !== -1 || lower.indexOf('min_length') !== -1) {
          return tAuth('auth_val_pass_min', 'Mật khẩu phải có tối thiểu 8 ký tự.');
        }
        if (lower.indexOf('at most 128') !== -1 || lower.indexOf('max_length') !== -1 || lower.indexOf('128 characters') !== -1) {
          return tAuth('auth_val_pass_max', 'Mật khẩu không được vượt quá 128 ký tự.');
        }
        if (lower.indexOf('at least one letter') !== -1 || lower.indexOf('one letter') !== -1) {
          return tAuth('auth_val_pass_letter', 'Mật khẩu phải chứa ít nhất một chữ cái.');
        }
        if (lower.indexOf('at least one digit') !== -1 || lower.indexOf('one digit') !== -1 || lower.indexOf('one number') !== -1) {
          return tAuth('auth_val_pass_number', 'Mật khẩu phải chứa ít nhất một chữ số.');
        }
        if (lower.indexOf('field required') !== -1 || lower.indexOf('missing') !== -1) {
          return tAuth('auth_val_pass_req', 'Vui lòng nhập mật khẩu.');
        }
      }

      if (fieldKey === 'full_name') {
        if (lower.indexOf('at most 150') !== -1 || lower.indexOf('max_length') !== -1 || lower.indexOf('150 characters') !== -1) {
          return tAuth('auth_val_name_max', 'Họ và tên không được vượt quá 150 ký tự.');
        }
      }

      var cleaned = raw.replace(/^value error,\s*/i, '');
      return cleaned || 'Dữ liệu không hợp lệ.';
    };

    var resolveRegFieldTarget = function (err) {
      if (!err) return null;
      var fieldIdentifier = '';
      if (typeof err.field === 'string') {
        fieldIdentifier = err.field;
      } else if (Array.isArray(err.loc)) {
        fieldIdentifier = err.loc.map(String).join(' -> ');
      } else if (typeof err.loc === 'string') {
        fieldIdentifier = err.loc;
      }
      var normalized = fieldIdentifier.toLowerCase();
      if (normalized.indexOf('email') !== -1) {
        return { input: regEmail, error: regEmailError, key: 'email' };
      }
      if (normalized.indexOf('password') !== -1 && normalized.indexOf('confirm') === -1) {
        return { input: regPassword, error: regPasswordError, key: 'password' };
      }
      if (normalized.indexOf('full_name') !== -1 || normalized.indexOf('fullname') !== -1) {
        return { input: regFullName, error: regFullNameError, key: 'full_name' };
      }
      return null;
    };

    if (registerForm) {
      registerForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        if (isRegisterSubmitting) return;

        clearRegisterAlert();
        clearAllRegisterFieldErrors();

        if (!validateRegisterForm()) return;

        var payload = {
          email: regEmail.value.trim().toLowerCase(),
          password: regPassword.value
        };
        var fullNameVal = regFullName ? regFullName.value.trim() : '';
        if (fullNameVal) {
          payload.full_name = fullNameVal;
        }

        var API_BASE_URL = resolveAuthApiBaseUrl();
        var keepLoading = false;
        setRegisterLoadingState(true);

        try {
          var response = await fetch(API_BASE_URL + '/api/auth/register', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Accept': 'application/json'
            },
            body: JSON.stringify(payload)
          });

          var responseData = null;
          try {
            responseData = await response.json();
          } catch (_parseErr) {
            responseData = null;
          }

          if (response.status === 201) {
            setRegisterLoadingState(true, tAuth('auth_auto_logging_in', 'Đang tự động đăng nhập...'));

            var regData = responseData && responseData.data ? responseData.data : null;
            var accessToken = regData && regData.access_token ? regData.access_token : null;
            var userData = regData && (regData.user || regData);

            // Auto-login if backend did not return access_token directly
            if (!accessToken) {
              try {
                var autoLoginRes = await fetch(API_BASE_URL + '/api/auth/login', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                  },
                  body: JSON.stringify({
                    email: payload.email,
                    password: payload.password
                  })
                });

                var autoLoginData = null;
                try {
                  autoLoginData = await autoLoginRes.json();
                } catch (_autoParseErr) {
                  autoLoginData = null;
                }

                if (autoLoginRes.status === 200 && autoLoginData && autoLoginData.data) {
                  accessToken = autoLoginData.data.access_token;
                  userData = autoLoginData.data.user || autoLoginData.data;
                }
              } catch (_autoLoginErr) {
                // Handled by fallback below (no redirect)
              }
            }

            var resolvedUser = Object.assign(
              {},
              (userData && typeof userData === 'object' ? userData : {}),
              {
                email: (userData && userData.email) || payload.email || '',
                full_name: (userData && userData.full_name) || payload.full_name || '',
                role: (userData && userData.role) || 'free'
              }
            );

            if (accessToken) {
              var sessionSaved = saveWelcomeAuthSession(accessToken, resolvedUser);
              if (sessionSaved) {
                showRegisterAlert(
                  tAuth('auth_register_success_redirect', 'Đăng ký thành công! Đang chuyển hướng vào không gian làm việc...'),
                  'success'
                );
                if (registerForm && typeof registerForm.reset === 'function') {
                  registerForm.reset();
                }
                resetPasswordToggle(toggleRegPassword, regPassword, 'auth_show_password_aria', 'Hiện mật khẩu');
                resetPasswordToggle(toggleRegConfirmPassword, regConfirmPassword, 'auth_show_confirm_password_aria', 'Hiện mật khẩu xác nhận');
                keepLoading = true;
                setTimeout(function () {
                  window.location.href = 'index.html';
                }, 700);
                return;
              }

              showRegisterAlert(
                'Đăng ký thành công nhưng không thể lưu phiên đăng nhập trên trình duyệt. Vui lòng thử đăng nhập lại.',
                'error'
              );
              return;
            }

            // Fallback if token could not be obtained: stay on welcome.html
            if (registerForm && typeof registerForm.reset === 'function') {
              registerForm.reset();
            }
            resetPasswordToggle(toggleRegPassword, regPassword, 'auth_show_password_aria', 'Hiện mật khẩu');
            resetPasswordToggle(toggleRegConfirmPassword, regConfirmPassword, 'auth_show_confirm_password_aria', 'Hiện mật khẩu xác nhận');
            showRegisterAlert(
              'Đăng ký tài khoản thành công! Bạn có thể sử dụng tài khoản này để đăng nhập.',
              'success'
            );
          } else if (response.status === 400) {
            if (responseData && responseData.error_code === 'EMAIL_ALREADY_EXISTS') {
              showRegisterAlert(
                'Email này đã được sử dụng. Vui lòng đăng nhập hoặc chọn email khác.',
                'error'
              );
              if (regEmail) {
                showRegisterFieldError(regEmail, regEmailError, 'Email đã tồn tại trong hệ thống.');
                if (typeof regEmail.focus === 'function') regEmail.focus();
              }
            } else {
              var badReqMsg = (responseData && responseData.message)
                ? responseData.message
                : 'Yêu cầu đăng ký không hợp lệ. Vui lòng kiểm tra lại.';
              showRegisterAlert(badReqMsg, 'error');
            }
          } else if (response.status === 422) {
            var hasMappedField = false;
            var firstInvalid = null;
            var unmappedErrors = [];

            if (responseData && Array.isArray(responseData.details) && responseData.details.length > 0) {
              responseData.details.forEach(function (err) {
                var target = resolveRegFieldTarget(err);
                if (target && target.input) {
                  var friendlyMsg = formatRegValidationErrorMessage(target.key, err.message || err.msg);
                  showRegisterFieldError(target.input, target.error, friendlyMsg);
                  hasMappedField = true;
                  firstInvalid = firstInvalid || target.input;
                } else {
                  unmappedErrors.push(err);
                }
              });
            }

            if (hasMappedField) {
              var alertText = unmappedErrors.length > 0
                ? 'Thông tin chưa hợp lệ: ' + unmappedErrors.map(function (item) { return item.message || item.msg || 'Lỗi dữ liệu'; }).join('; ')
                : 'Thông tin đăng ký chưa hợp lệ. Vui lòng kiểm tra lại các trường được đánh dấu.';
              showRegisterAlert(alertText, 'error');
              if (firstInvalid && typeof firstInvalid.focus === 'function') {
                firstInvalid.focus();
              }
            } else {
              var fallback422 = (responseData && responseData.message)
                ? responseData.message
                : 'Dữ liệu nhập vào chưa đúng định dạng. Vui lòng kiểm tra lại thông tin đăng ký.';
              if (unmappedErrors.length > 0) {
                var unmappedText = unmappedErrors.map(function (item) { return item.message || item.msg; }).filter(Boolean).join('; ');
                if (unmappedText) fallback422 = unmappedText;
              }
              showRegisterAlert(fallback422, 'error');
            }
          } else {
            showRegisterAlert(
              'Hệ thống đang gặp sự cố tạm thời. Vui lòng thử lại sau giây lát.',
              'error'
            );
          }
        } catch (_networkErr) {
          showRegisterAlert(
            tAuth('auth_error_server_unreachable', 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra đường truyền mạng hoặc đảm bảo máy chủ backend đang chạy.'),
            'error'
          );
        } finally {
          if (!keepLoading) {
            setRegisterLoadingState(false);
          }
        }
      });
    }

    if (typeof window !== 'undefined') {
      window.PDFLinguaWelcomeAuth = {
        openLoginModal: openLoginModal,
        closeLoginModal: closeLoginModal,
        openRegisterModal: openRegisterModal,
        closeRegisterModal: closeRegisterModal
      };
    }

    if (loginForm) {
      loginForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var email = loginEmail ? loginEmail.value.trim() : '';
        var password = loginPassword ? loginPassword.value : '';
        var hasError = false;

        if (loginAlert) {
          loginAlert.style.display = 'none';
          loginAlert.className = 'form-alert';
        }
        if (loginEmailError) {
          loginEmailError.textContent = '';
          loginEmailError.classList.remove('active');
        }
        if (loginPasswordError) {
          loginPasswordError.textContent = '';
          loginPasswordError.classList.remove('active');
        }

        var emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!email) {
          if (loginEmailError) {
            loginEmailError.textContent = (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('auth_error_email_required') : 'Vui lòng nhập địa chỉ email.';
            loginEmailError.classList.add('active');
          }
          hasError = true;
        } else if (!emailRegex.test(email)) {
          if (loginEmailError) {
            loginEmailError.textContent = (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('auth_error_email_format') : 'Địa chỉ email không đúng định dạng.';
            loginEmailError.classList.add('active');
          }
          hasError = true;
        }

        if (!password) {
          if (loginPasswordError) {
            loginPasswordError.textContent = (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('auth_error_password_required') : 'Vui lòng nhập mật khẩu.';
            loginPasswordError.classList.add('active');
          }
          hasError = true;
        }

        if (hasError) return;

        if (btnSubmitLogin) btnSubmitLogin.disabled = true;
        if (loginSpinner) loginSpinner.style.display = 'inline-block';
        if (loginBtnText) loginBtnText.textContent = (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('auth_logging_in') : 'Đang đăng nhập...';

        var API_BASE_URL = (window.location.protocol === 'file:' || (window.location.port && window.location.port !== '8000'))
          ? (window.location.protocol === 'https:' ? 'https:' : 'http:') + '//' + ((window.location.hostname && window.location.hostname !== '') ? window.location.hostname : '127.0.0.1') + ':8000'
          : '';

        fetch(API_BASE_URL + '/api/auth/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
          },
          body: JSON.stringify({ email: email, password: password })
        })
          .then(function (res) {
            return res.json().then(function (data) {
              return { status: res.status, data: data };
            }).catch(function () {
              return { status: res.status, data: null };
            });
          })
          .then(function (result) {
            if (btnSubmitLogin) btnSubmitLogin.disabled = false;
            if (loginSpinner) loginSpinner.style.display = 'none';
            if (loginBtnText) loginBtnText.textContent = (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('auth_btn_login') : 'Đăng nhập';

            if (result.status === 200 && result.data && result.data.data) {
              var token = result.data.data.access_token;
              var user = result.data.data.user;
              try {
                if (window.localStorage) {
                  window.localStorage.setItem('pdfl_token', token);
                  if (user) {
                    window.localStorage.setItem('pdfl_user', JSON.stringify(user));
                  }
                }
              } catch (storageErr) {
                // Ignore storage error
              }

              if (loginAlert) {
                loginAlert.className = 'form-alert alert-success';
                loginAlert.textContent = (window.i18n && typeof window.i18n.t === 'function')
                  ? window.i18n.t('auth_login_success_redirect')
                  : 'Đăng nhập thành công! Đang chuyển hướng vào không gian làm việc...';
                loginAlert.style.display = 'flex';
              }

              setTimeout(function () {
                window.location.href = 'index.html';
              }, 700);
            } else {
              var errorMsg = (result.data && result.data.message) ? result.data.message : ((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('auth_error_invalid_credentials') : 'Email hoặc mật khẩu không chính xác.');
              if (loginAlert) {
                loginAlert.className = 'form-alert alert-error';
                loginAlert.textContent = errorMsg;
                loginAlert.style.display = 'flex';
              }
            }
          })
          .catch(function () {
            if (btnSubmitLogin) btnSubmitLogin.disabled = false;
            if (loginSpinner) loginSpinner.style.display = 'none';
            if (loginBtnText) {
              loginBtnText.textContent = (window.i18n && typeof window.i18n.t === 'function')
                ? window.i18n.t('auth_btn_login')
                : 'Đăng nhập';
            }
            if (loginAlert) {
              loginAlert.className = 'form-alert alert-error';
              loginAlert.textContent = (window.i18n && typeof window.i18n.t === 'function')
                ? window.i18n.t('auth_error_server_unreachable')
                : 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra lại dịch vụ.';
              loginAlert.style.display = 'flex';
            }
          });
      });
    }

    // 8. Legal & Contact Modal Controller (Terms, Privacy, Contact)
    var legalOverlay = document.getElementById('legalModalOverlay');
    var legalContainer = legalOverlay ? legalOverlay.querySelector('.legal-modal-container') : null;
    var legalCloseBtn = document.getElementById('legalModalCloseBtn');
    var legalTabBtns = document.querySelectorAll('.legal-tab-btn');
    var legalTabPanels = document.querySelectorAll('.legal-tab-panel');

    var footerLinkTerms = document.getElementById('footerLinkTerms');
    var footerLinkPrivacy = document.getElementById('footerLinkPrivacy');

    var btnToggleFullscreenLegal = document.getElementById('btnToggleFullscreenLegal');
    var btnScrollToTop = document.getElementById('btnScrollToTop');
    var btnAcceptLegal = document.getElementById('btnAcceptLegal');
    var btnCopySupportEmail = document.getElementById('btnCopySupportEmail');
    var feedbackForm = document.getElementById('feedbackForm');

    if (legalOverlay) {
      var switchLegalTab = function (tabId) {
        legalTabBtns.forEach(function (btn) {
          var isTarget = btn.getAttribute('data-tab') === tabId;
          btn.classList.toggle('active', isTarget);
          btn.setAttribute('aria-selected', isTarget ? 'true' : 'false');
        });

        legalTabPanels.forEach(function (panel) {
          var isTarget = panel.id === tabId;
          panel.classList.toggle('active', isTarget);
        });

        var modalBody = legalOverlay.querySelector('.legal-modal-body');
        if (modalBody) {
          modalBody.scrollTop = 0;
        }

        if (tabId === 'tabContact' && window.pdfLinguaFeedback && typeof window.pdfLinguaFeedback.prefillUserFields === 'function') {
          window.pdfLinguaFeedback.prefillUserFields();
        }
      };

      var openLegalModal = function (tabId) {
        switchLegalTab(tabId || 'tabTerms');
        legalOverlay.style.display = 'flex';
        legalOverlay.classList.add('active');
        legalOverlay.setAttribute('aria-hidden', 'false');
        if (window.PDFLinguaWelcomeModalManager) {
          window.PDFLinguaWelcomeModalManager.sync();
        } else {
          document.body.style.overflow = 'hidden';
        }
      };

      var closeLegalModal = function () {
        legalOverlay.classList.remove('active');
        legalOverlay.setAttribute('aria-hidden', 'true');
        legalOverlay.style.display = 'none';
        if (window.PDFLinguaWelcomeModalManager) {
          window.PDFLinguaWelcomeModalManager.sync();
        } else {
          document.body.style.overflow = '';
        }

        if (legalContainer && legalContainer.classList.contains('fullscreen')) {
          legalContainer.classList.remove('fullscreen');
          var fsIcon = document.getElementById('fullscreenIcon');
          var fsText = document.getElementById('fullscreenText');
          if (fsIcon) fsIcon.textContent = '⛶';
          if (fsText) fsText.textContent = 'Phóng to';
        }
      };

      if (footerLinkTerms) {
        footerLinkTerms.addEventListener('click', function (e) {
          e.preventDefault();
          openLegalModal('tabTerms');
        });
      }

      if (footerLinkPrivacy) {
        footerLinkPrivacy.addEventListener('click', function (e) {
          e.preventDefault();
          openLegalModal('tabPrivacy');
        });
      }

      legalTabBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var targetTab = btn.getAttribute('data-tab');
          if (targetTab) {
            switchLegalTab(targetTab);
          }
        });
      });

      if (legalCloseBtn) {
        legalCloseBtn.addEventListener('click', function (e) {
          e.preventDefault();
          closeLegalModal();
        });
      }

      legalOverlay.addEventListener('click', function (e) {
        if (e.target === legalOverlay) {
          closeLegalModal();
        }
      });

      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && legalOverlay.classList.contains('active')) {
          closeLegalModal();
        }
      });

      if (btnAcceptLegal) {
        btnAcceptLegal.addEventListener('click', function (e) {
          e.preventDefault();
          closeLegalModal();
        });
      }

      if (btnToggleFullscreenLegal && legalContainer) {
        btnToggleFullscreenLegal.addEventListener('click', function (e) {
          e.preventDefault();
          var isFs = legalContainer.classList.toggle('fullscreen');
          var fsIcon = document.getElementById('fullscreenIcon');
          var fsText = document.getElementById('fullscreenText');
          if (fsIcon) {
            fsIcon.innerHTML = isFs
              ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/></svg>'
              : '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
          }
          if (fsText) fsText.textContent = isFs ? ((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('common_exit_fullscreen') : 'Thu nhỏ') : ((window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('common_fullscreen') : 'Phóng to');
        });
      }

      if (btnScrollToTop) {
        btnScrollToTop.addEventListener('click', function (e) {
          e.preventDefault();
          var modalBody = legalOverlay.querySelector('.legal-modal-body');
          if (modalBody) {
            modalBody.scrollTo({ top: 0, behavior: 'smooth' });
          }
        });
      }

      if (btnCopySupportEmail) {
        btnCopySupportEmail.addEventListener('click', function (e) {
          e.preventDefault();
          var email = 'support.pdflingua@gmail.com';
          var notifyCopy = function () {
            btnCopySupportEmail.textContent = (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('common_copied') : 'Đã sao chép!';
            setTimeout(function () {
              btnCopySupportEmail.textContent = (window.i18n && typeof window.i18n.t === 'function') ? window.i18n.t('common_copy') : 'Sao chép';
            }, 2000);
          };

          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(email).then(notifyCopy).catch(function () {
              btnCopySupportEmail.textContent = 'support.pdflingua@gmail.com';
            });
          } else {
            notifyCopy();
          }
        });
      }

      initWelcomeFeedbackForm(feedbackForm);
    }

    // 9. Global Modal Scroll Lock & Boundary Containment Manager
    initWelcomeModalScrollLock();
  }

  /**
   * Toast notification helper for standalone Welcome page
   */
  function showWelcomeToast(message, type) {
    var container = document.getElementById('toastContainer');
    if (!container || typeof document.createElement !== 'function') return null;

    var toast = document.createElement('div');
    toast.className = 'toast ' + (type || 'info');

    var textSpan = document.createElement('span');
    textSpan.textContent = message;
    if (typeof toast.appendChild === 'function') {
      toast.appendChild(textSpan);
    } else {
      toast.textContent = message;
    }

    if (typeof container.appendChild === 'function') {
      container.appendChild(toast);
    }

    setTimeout(function () {
      if (toast.style) {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(10px)';
        toast.style.transition = 'all 0.25s ease';
      }
      setTimeout(function () {
        if (typeof toast.remove === 'function') {
          toast.remove();
        }
      }, 250);
    }, 3200);

    return toast;
  }

  if (typeof window !== 'undefined' && typeof window.showToast !== 'function') {
    window.showToast = showWelcomeToast;
  }

  /**
   * Synchronized Contact & Bug Report Form Controller for Welcome Page
   * Uses the identical API contract, optional Bearer token header, account prefill,
   * validation rules, and double-submit protection as the main workspace page.
   */
  function initWelcomeFeedbackForm(feedbackForm) {
    var ALLOWED_TOPICS = ['bug', 'feature', 'support', 'other'];
    var EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    var isSubmittingFeedback = false;

    function tFeedback(key, fallback) {
      if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function') {
        var translated = window.i18n.t(key);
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
      var proto = window.location.protocol || 'http:';
      var port = window.location.port || '';
      var host = (window.location.hostname && window.location.hostname !== '')
        ? window.location.hostname
        : '127.0.0.1';
      if (proto === 'file:' || (port && port !== '8000')) {
        return (proto === 'https:' ? 'https:' : 'http:') + '//' + host + ':8000/api/process/feedback';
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
        var modToken = window.pdfLinguaAuth.getStoredToken();
        if (modToken && String(modToken).trim()) {
          return String(modToken).trim();
        }
      }
      var local = getStorageSafe('localStorage');
      if (local) {
        try {
          var tok = local.getItem('pdfl_token');
          if (tok && String(tok).trim()) return String(tok).trim();
        } catch (_err) {}
      }
      var sess = getStorageSafe('sessionStorage');
      if (sess) {
        try {
          var sTok = sess.getItem('pdfl_token');
          if (sTok && String(sTok).trim()) return String(sTok).trim();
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
        var modUser = window.pdfLinguaAuth.getStoredUser();
        if (modUser && typeof modUser === 'object') {
          return modUser;
        }
      }
      var local = getStorageSafe('localStorage');
      var raw = null;
      if (local) {
        try {
          raw = local.getItem('pdfl_user');
        } catch (_err) {}
      }
      if (!raw) {
        var sess = getStorageSafe('sessionStorage');
        if (sess) {
          try {
            raw = sess.getItem('pdfl_user');
          } catch (_err) {}
        }
      }
      if (!raw) return null;
      try {
        var parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : null;
      } catch (_err) {
        return null;
      }
    }

    function clearFeedbackAlert() {
      var alertEl = document.getElementById('feedbackFormAlert');
      if (!alertEl) return;
      alertEl.textContent = '';
      alertEl.className = 'form-alert';
      alertEl.style.display = 'none';
    }

    function showFeedbackAlert(message, type) {
      var alertEl = document.getElementById('feedbackFormAlert');
      if (alertEl) {
        alertEl.className = type === 'error' ? 'form-alert alert-error' : 'form-alert alert-success';
        alertEl.textContent = message;
        alertEl.style.display = 'flex';
      }
      var toastFn = (typeof window !== 'undefined' && typeof window.showToast === 'function')
        ? window.showToast
        : showWelcomeToast;
      if (toastFn) {
        toastFn(message, type === 'error' ? 'error' : 'success');
      }
    }

    function prefillUserFields() {
      var nameInput = document.getElementById('feedbackName');
      var emailInput = document.getElementById('feedbackEmail');
      var token = getAuthToken();
      var user = token ? getAuthUser() : null;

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
      var name = payload && typeof payload.name === 'string' ? payload.name.trim() : '';
      var email = payload && typeof payload.email === 'string' ? payload.email.trim() : '';
      var topic = payload && typeof payload.topic === 'string' ? payload.topic.trim().toLowerCase() : '';
      var message = payload && typeof payload.message === 'string' ? payload.message.trim() : '';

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
      if (ALLOWED_TOPICS.indexOf(topic) === -1) {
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
        var first = result.details[0] || {};
        var fieldPath = String(first.field || '').toLowerCase();
        var rawMsg = String(first.message || '').toLowerCase();
        if (fieldPath.indexOf('name') !== -1) {
          return rawMsg.indexOf('150') !== -1
            ? tFeedback('feedback_err_name_max', 'Họ và tên không được vượt quá 150 ký tự.')
            : tFeedback('feedback_err_name_required', 'Vui lòng nhập họ và tên của bạn.');
        }
        if (fieldPath.indexOf('email') !== -1) {
          return tFeedback('feedback_err_email_invalid', 'Vui lòng nhập địa chỉ email liên hệ hợp lệ.');
        }
        if (fieldPath.indexOf('topic') !== -1) {
          return tFeedback('feedback_err_topic_invalid', 'Chủ đề phản hồi không hợp lệ.');
        }
        if (fieldPath.indexOf('message') !== -1) {
          return rawMsg.indexOf('3000') !== -1
            ? tFeedback('feedback_err_message_max', 'Nội dung phản hồi không được vượt quá 3000 ký tự.')
            : tFeedback('feedback_err_message_min', 'Nội dung phản hồi phải có ít nhất 5 ký tự.');
        }
        if (first.message) {
          return String(first.message);
        }
      }

      if (result && typeof result.error_code === 'string') {
        var codeMap = {
          INVALID_FEEDBACK_NAME: ['feedback_err_name_required', 'Vui lòng nhập họ và tên của bạn.'],
          INVALID_FEEDBACK_EMAIL: ['feedback_err_email_invalid', 'Vui lòng nhập địa chỉ email liên hệ hợp lệ.'],
          INVALID_FEEDBACK_TOPIC: ['feedback_err_topic_invalid', 'Chủ đề phản hồi không hợp lệ.'],
          INVALID_FEEDBACK_MESSAGE: ['feedback_err_message_min', 'Nội dung phản hồi phải có ít nhất 5 ký tự.'],
          DATABASE_ERROR: ['feedback_err_submit_failed', 'Không thể gửi phản hồi lúc này. Vui lòng kiểm tra lại thông tin và thử lại.'],
        };
        if (codeMap[result.error_code]) {
          return tFeedback(codeMap[result.error_code][0], result.message || codeMap[result.error_code][1]);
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

      var formEl = feedbackForm || document.getElementById('feedbackForm');
      var btnSubmit = document.getElementById('btnSubmitFeedback');
      if (isSubmittingFeedback || (btnSubmit && btnSubmit.disabled)) {
        return false;
      }

      var nameInput = document.getElementById('feedbackName');
      var emailInput = document.getElementById('feedbackEmail');
      var topicSelect = document.getElementById('feedbackTopic');
      var messageInput = document.getElementById('feedbackMessage');

      clearFeedbackAlert();

      var payload = {
        name: nameInput ? nameInput.value.trim() : '',
        email: emailInput ? emailInput.value.trim() : '',
        topic: topicSelect && topicSelect.value ? topicSelect.value.trim().toLowerCase() : 'support',
        message: messageInput ? messageInput.value.trim() : '',
      };

      var validation = validateFeedbackPayload(payload);
      if (!validation.valid) {
        showFeedbackAlert(validation.message, 'error');
        var targetMap = {
          name: nameInput,
          email: emailInput,
          topic: topicSelect,
          message: messageInput,
        };
        var focusTarget = targetMap[validation.field];
        if (focusTarget && typeof focusTarget.focus === 'function') {
          focusTarget.focus();
        }
        return false;
      }

      var fetchImpl = (typeof fetch === 'function')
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
        if (typeof btnSubmit.setAttribute === 'function') {
          btnSubmit.setAttribute('aria-busy', 'true');
        }
        btnSubmit.innerHTML = '<span>' + tFeedback('feedback_sending', 'Đang gửi...') + '</span>';
      }

      var headers = {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      };
      var token = getAuthToken();
      if (token) {
        headers['Authorization'] = 'Bearer ' + token;
      }

      try {
        var response = await fetchImpl(resolveFeedbackEndpoint(), {
          method: 'POST',
          headers: headers,
          body: JSON.stringify(payload),
        });

        var result = null;
        if (response && typeof response.json === 'function') {
          try {
            result = await response.json();
          } catch (_parseErr) {
            result = null;
          }
        }

        var statusCode = response && typeof response.status === 'number'
          ? response.status
          : (response && response.ok ? 200 : 500);
        var isSuccess = statusCode >= 200 && statusCode < 300 && (!result || result.success !== false);

        if (isSuccess) {
          if (nameInput && typeof nameInput.removeAttribute === 'function') {
            nameInput.removeAttribute('data-autofilled');
          }
          if (emailInput && typeof emailInput.removeAttribute === 'function') {
            emailInput.removeAttribute('data-autofilled');
          }
          if (formEl && typeof formEl.reset === 'function') {
            formEl.reset();
          }
          var successMsg = tFeedback(
            'toast_feedback_sent',
            (result && result.message) || 'Cảm ơn bạn! Phản hồi đã được gửi đến nhóm phát triển.'
          );
          showFeedbackAlert(successMsg, 'success');
          return true;
        }

        var errMsg = formatBackendFeedbackError(statusCode, result);
        showFeedbackAlert(errMsg, 'error');
        return false;
      } catch (_networkErr) {
        var netMsg = tFeedback(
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

    var nameInput = document.getElementById('feedbackName');
    var emailInput = document.getElementById('feedbackEmail');
    var topicSelect = document.getElementById('feedbackTopic');
    var messageInput = document.getElementById('feedbackMessage');

    if (nameInput && typeof nameInput.addEventListener === 'function') {
      nameInput.addEventListener('input', function () {
        if (typeof nameInput.removeAttribute === 'function') {
          nameInput.removeAttribute('data-autofilled');
        }
        clearFeedbackAlert();
      });
    }
    if (emailInput && typeof emailInput.addEventListener === 'function') {
      emailInput.addEventListener('input', function () {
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
      window.addEventListener('pdfl:auth-change', function () {
        prefillUserFields();
      });
    }

    prefillUserFields();

    if (typeof window !== 'undefined') {
      window.pdfLinguaFeedback = {
        submitFeedbackForm: submitFeedbackForm,
        prefillUserFields: prefillUserFields,
        validateFeedbackPayload: validateFeedbackPayload,
        formatBackendFeedbackError: formatBackendFeedbackError,
        getAuthToken: getAuthToken,
        getAuthUser: getAuthUser,
        clearFeedbackAlert: clearFeedbackAlert,
        isSubmitting: function () { return isSubmittingFeedback; },
      };
    }
  }

  /**
   * Global Modal Scroll Lock & Boundary Containment Manager for Welcome page
   * 1. Background page scroll is strictly locked (html & body).
   * 2. Only the active modal's scrollable content can scroll.
   * 3. Boundary overscroll chaining is completely blocked so background never moves.
   * 4. Closing the popup unlocks page scroll immediately.
   */
  function initWelcomeModalScrollLock() {
    var MODAL_SELECTORS = [
      '.modal-backdrop',
      '.legal-modal-overlay'
    ];

    var savedScrollY = 0;
    var isLocked = false;

    function isElementVisibleModal(el) {
      if (!el) return false;
      if (el.hasAttribute('hidden')) return false;
      if (el.style && (el.style.display === 'none' || el.style.visibility === 'hidden')) return false;
      if (el.classList.contains('legal-modal-overlay')) {
        return el.classList.contains('active') || (el.style && el.style.display === 'flex');
      }
      if (typeof el.checkVisibility === 'function') {
        return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
      }
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        var comp = window.getComputedStyle(el);
        if (comp.display === 'none' || comp.visibility === 'hidden' || comp.opacity === '0') {
          return false;
        }
      }
      return el.offsetWidth > 0 || el.offsetHeight > 0 || (typeof el.getClientRects === 'function' && el.getClientRects().length > 0);
    }

    function hasAnyOpenModal() {
      var candidates = document.querySelectorAll(MODAL_SELECTORS.join(', '));
      for (var i = 0; i < candidates.length; i++) {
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
      var el = target;
      while (el && el !== document.body && el !== document.documentElement) {
        var isModalBackdrop = el.matches && (
          el.matches('.modal-backdrop, .legal-modal-overlay')
        );

        if (isModalBackdrop && (el.classList.contains('modal-backdrop') || el.classList.contains('legal-modal-overlay'))) {
          return null;
        }

        if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
          var style = window.getComputedStyle(el);
          var overflowY = style.overflowY;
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

      var scrollable = findScrollableTarget(e.target);
      if (!scrollable) {
        e.preventDefault();
        return;
      }

      var delta = e.deltaY;
      var atTop = scrollable.scrollTop <= 0 && delta < 0;
      var atBottom =
        scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1 &&
        delta > 0;

      if (atTop || atBottom) {
        e.preventDefault();
      }
    }

    var touchStartY = 0;
    window.addEventListener('touchstart', function (e) {
      if (e.touches && e.touches[0]) {
        touchStartY = e.touches[0].clientY;
      }
    }, { passive: true });

    function handleTouchMove(e) {
      if (!isLocked) return;

      var scrollable = findScrollableTarget(e.target);
      if (!scrollable) {
        e.preventDefault();
        return;
      }

      if (e.touches && e.touches[0]) {
        var currentY = e.touches[0].clientY;
        var delta = touchStartY - currentY;
        var atTop = scrollable.scrollTop <= 0 && delta < 0;
        var atBottom =
          scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1 &&
          delta > 0;

        if (atTop || atBottom) {
          e.preventDefault();
        }
      }
    }

    function handleKeyDown(e) {
      if (!isLocked) return;
      var scrollKeys = ['Space', 'PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown'];
      if (scrollKeys.indexOf(e.code) === -1 && scrollKeys.indexOf(e.key) === -1) return;

      var active = document.activeElement;
      var isInput =
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable);
      if (isInput) return;

      var scrollable = findScrollableTarget(active || e.target);
      if (!scrollable) {
        e.preventDefault();
      }
    }

    window.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('keydown', handleKeyDown, { passive: false });

    if (typeof MutationObserver !== 'undefined' && document.body) {
      var observer = new MutationObserver(function () {
        syncScrollLock();
      });
      observer.observe(document.body, {
        attributes: true,
        attributeFilter: ['style', 'hidden', 'class', 'aria-hidden'],
        subtree: true
      });
    }

    window.PDFLinguaWelcomeModalManager = {
      sync: syncScrollLock,
      lock: applyLock,
      unlock: releaseLock,
      isOpen: hasAnyOpenModal
    };

    syncScrollLock();
  }

  // Self-initialization
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initWelcomeController);
  } else {
    initWelcomeController();
  }
})();

