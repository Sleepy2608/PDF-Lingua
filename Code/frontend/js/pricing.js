/**
 * PDF-Lingua: Pricing Plans & Billing Cycle Controller
 * ----------------------------------------------------
 * Manages:
 * - Fetching live pricing catalog (`GET /api/pricing/plans`) with graceful offline fallback
 * - Fetching current user's subscription state (`GET /api/pricing/my-subscription`)
 * - Segmented billing cycle toggle (`monthly`: 39.000đ/tháng vs `yearly`: 350.000đ/năm - Tiết kiệm 25%)
 * - Dynamic CTA state synchronization for Guest, Free, Pro, and Admin accounts
 * - View switching between `#pricingSection`, `#heroSection`, `#workspaceSection`, and `#adminSection`
 */

(function () {
  'use strict';

  const API_BASE_URL =
    typeof window !== 'undefined' &&
    window.location &&
    (window.location.protocol === 'file:' ||
      (window.location.port && window.location.port !== '8000'))
      ? 'http://127.0.0.1:8000'
      : '';

  const DEFAULT_CATALOG = {
    free_tier: {
      code: 'free',
      name: 'Gói Miễn Phí',
      price_vnd: 0,
      billing_cycle: 'forever',
      max_file_size_mb: 10,
      max_ocr_pages: 20,
      features: [
        'Tải lên tệp PDF tối đa 10 MB',
        'Nhận diện OCR & dịch tối đa 20 trang',
        'Dịch thuật song ngữ thông minh tiêu chuẩn',
        'Lưu trữ 3 tài liệu gần nhất (7 ngày / 50 MB max) & 1 tệp / lượt',
        'Hỗ trợ xuất tệp TXT và PDF Song ngữ',
      ],
    },
    pro_tier: {
      monthly: {
        code: 'pro_monthly',
        name: 'Gói Pro Hàng Tháng',
        price_vnd: 39000,
        original_price_vnd: 39000,
        discount_percent: 0,
        billing_cycle: 'monthly',
        duration_days: 30,
        price_display: '39.000đ',
        period_display: '/ tháng',
        monthly_equivalent: null,
        badge: null,
      },
      yearly: {
        code: 'pro_yearly',
        name: 'Gói Pro Hàng Năm',
        price_vnd: 350000,
        original_price_vnd: 468000,
        discount_percent: 25,
        billing_cycle: 'yearly',
        duration_days: 365,
        price_display: '350.000đ',
        period_display: '/ năm',
        monthly_equivalent: '29.100đ / tháng',
        badge: 'TIẾT KIỆM NHẤT -25%',
      },
      shared_features: [
        'Tải lên tệp PDF dung lượng đến 100 MB',
        'Nhận dạng OCR & dịch tối đa 300 trang',
        'Trợ lý AI Hỏi đáp (AI Copilot) 15 câu / ngày',
        'Tóm tắt thông minh AI Summary & bảng thuật ngữ theo tài liệu',
        'Hàng đợi ưu tiên tốc độ cao (Fast-track Worker)',
        'Lưu trữ tối đa 50 tài liệu (2 GB max) & xử lý 5 tệp / lượt',
        'Huy hiệu Pro VIP trên hồ sơ và giao diện',
        'Hỗ trợ xuất tài liệu sang Microsoft Word (.docx)',
      ],
    },
    ultra_tier: {
      monthly: {
        code: 'ultra_monthly',
        name: 'Gói Ultra Hàng Tháng',
        price_vnd: 99000,
        original_price_vnd: 99000,
        discount_percent: 0,
        billing_cycle: 'monthly',
        duration_days: 30,
        price_display: '99.000đ',
        period_display: '/ tháng',
        monthly_equivalent: null,
        badge: null,
      },
      yearly: {
        code: 'ultra_yearly',
        name: 'Gói Ultra Hàng Năm',
        price_vnd: 900000,
        original_price_vnd: 1188000,
        discount_percent: 24,
        billing_cycle: 'yearly',
        duration_days: 365,
        price_display: '900.000đ',
        period_display: '/ năm',
        monthly_equivalent: '75.000đ / tháng',
        badge: 'TIẾT KIỆM 24%',
      },
      shared_features: [
        'Tải lên tệp PDF siêu lớn đến 300 MB',
        'Nhận dạng OCR & dịch chuyên sâu đến 1.000 trang',
        'Trợ lý AI Hỏi đáp (AI Copilot) 50 câu / ngày',
        'AI Summary theo chương + Glossary tái sử dụng + RAG đọc sâu',
        'Hàng đợi ưu tiên tối đa (Ultra Priority)',
        'Kho lưu trữ không giới hạn số tệp (10 GB max) & 20 tệp / lượt',
        'Huy hiệu Ultra VIP trên hồ sơ và giao diện',
        'Hỗ trợ xuất tài liệu sang Microsoft Word (.docx)',
      ],
    },
  };

  let currentCycle = 'monthly';
  let catalogData = JSON.parse(JSON.stringify(DEFAULT_CATALOG));
  let mySubscriptionData = null;

  // Checkout Modal & Real-time Polling State
  let currentTransaction = null;
  let checkoutPollingTimer = null;
  let checkoutCountdownInterval = null;
  let remainingSeconds = 900;
  let isSimulatingPayment = false;
  let lastCheckoutTrigger = null;
  let activeCheckoutPlanCode = 'pro_monthly';
  let appliedPromoState = null;
  let isValidatingPromo = false;

  document.addEventListener('DOMContentLoaded', () => {
    initPricingModule();
    initCheckoutModal();
    initMultiTouchpointsAndQuotaModal();
    initQuotaUsageDashboard();
    initBillingHistory();
    initInvoiceModal();
  });

  function getStoredToken() {
    if (
      typeof window !== 'undefined' &&
      window.pdfLinguaAuth &&
      typeof window.pdfLinguaAuth.getStoredToken === 'function'
    ) {
      return window.pdfLinguaAuth.getStoredToken();
    }
    try {
      return (
        localStorage.getItem('pdfl_token') ||
        sessionStorage.getItem('pdfl_token')
      );
    } catch (_err) {
      return null;
    }
  }

  function getStoredUser() {
    if (
      typeof window !== 'undefined' &&
      window.pdfLinguaAuth &&
      typeof window.pdfLinguaAuth.getStoredUser === 'function'
    ) {
      return window.pdfLinguaAuth.getStoredUser();
    }
    try {
      const raw =
        localStorage.getItem('pdfl_user') ||
        sessionStorage.getItem('pdfl_user');
      return raw ? JSON.parse(raw) : null;
    } catch (_err) {
      return null;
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

  function formatVnd(amount) {
    if (typeof amount !== 'number' || isNaN(amount)) return '0đ';
    return `${amount.toLocaleString('vi-VN').replace(/,/g, '.')}đ`;
  }

  function notifyUser(message, type = 'info') {
    if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
      window.showToast(message, type);
    }
  }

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

  function initPricingModule() {
    const btnMonthly = document.getElementById('btnBillingMonthly');
    const btnYearly = document.getElementById('btnBillingYearly');
    const btnSelectFree = document.getElementById('btnSelectFreePlan');
    const btnUpgradePro = document.getElementById('btnUpgradeProPlan');
    const btnUpgradeUltra = document.getElementById('btnUpgradeUltraPlan');
    const btnUpgradeProYearly = document.getElementById('btnUpgradeProYearlyPlan');
    const btnCancelAutoRenew = document.getElementById('btnCancelAutoRenew');
    const topNavPricing = document.getElementById('topNavPricing');
    const topNavTranslate = document.getElementById('topNavTranslate');

    if (btnMonthly) {
      btnMonthly.addEventListener('click', (e) => {
        e.preventDefault();
        setBillingCycle('monthly');
      });
    }

    if (btnYearly) {
      btnYearly.addEventListener('click', (e) => {
        e.preventDefault();
        setBillingCycle('yearly');
      });
    }

    if (btnSelectFree) {
      btnSelectFree.addEventListener('click', (e) => {
        e.preventDefault();
        handleFreePlanAction();
      });
    }

    if (btnUpgradePro) {
      btnUpgradePro.addEventListener('click', (e) => {
        e.preventDefault();
        const planCode =
          btnUpgradePro.getAttribute('data-plan-code') ||
          (currentCycle === 'yearly' ? 'pro_yearly' : 'pro_monthly');
        handleUpgradeProAction(planCode);
      });
    }

    if (btnUpgradeUltra) {
      btnUpgradeUltra.addEventListener('click', (e) => {
        e.preventDefault();
        const planCode =
          btnUpgradeUltra.getAttribute('data-plan-code') ||
          (currentCycle === 'yearly' ? 'ultra_yearly' : 'ultra_monthly');
        handleUpgradeProAction(planCode);
      });
    }

    if (btnUpgradeProYearly) {
      btnUpgradeProYearly.addEventListener('click', (e) => {
        e.preventDefault();
        handleUpgradeProAction('pro_yearly');
      });
    }

    if (btnCancelAutoRenew) {
      btnCancelAutoRenew.addEventListener('click', (e) => {
        e.preventDefault();
        handleCancelSubscription();
      });
    }

    const btnPricingBackToWorkspace = document.getElementById('btnPricingBackToWorkspace');

    if (btnPricingBackToWorkspace) {
      btnPricingBackToWorkspace.addEventListener('click', (e) => {
        e.preventDefault();
        closePricingView();
      });
    }

    document.addEventListener('languageChanged', () => {
      renderPricingCatalog();
      renderUserSubscriptionState(getStoredUser(), mySubscriptionData);
      if (currentTransaction) {
        renderCheckoutOrderSummary(currentTransaction.plan_code);
        renderTransactionDetails(currentTransaction);
      }
      if (billingTab === 'history') {
        renderBillingHistoryData();
      } else if (billingTab === 'quota') {
        renderQuotaUsageDashboard(currentQuotaData || currentQuotaStateKey);
      }
      switchPricingTab(billingTab);
    });

    if (topNavPricing) {
      topNavPricing.addEventListener('click', (e) => {
        e.preventDefault();
        openPricingView();
      });
    }

    if (topNavTranslate) {
      topNavTranslate.addEventListener('click', (e) => {
        e.preventDefault();
        returnToMainWorkspace();
      });
    }

    // Initial render & background fetch
    bindGlobalSyncEvents();
    initQuotaUsageDashboard();
    renderPricingCatalog();
    renderUserSubscriptionState(getStoredUser(), mySubscriptionData);
    fetchPricingCatalog();
    if (getStoredToken()) {
      fetchMySubscription();
    }
  }

  /**
   * Switch between 'monthly' (49.000đ) and 'yearly' (399.000đ - 32% discount)
   */
  function setBillingCycle(cycle) {
    currentCycle = cycle === 'yearly' ? 'yearly' : 'monthly';

    const btnMonthly = document.getElementById('btnBillingMonthly');
    const btnYearly = document.getElementById('btnBillingYearly');

    if (btnMonthly) {
      const isMonthly = currentCycle === 'monthly';
      btnMonthly.classList.toggle('active', isMonthly);
      btnMonthly.setAttribute('aria-selected', isMonthly ? 'true' : 'false');
    }

    if (btnYearly) {
      const isYearly = currentCycle === 'yearly';
      btnYearly.classList.toggle('active', isYearly);
      btnYearly.setAttribute('aria-selected', isYearly ? 'true' : 'false');
    }

    renderProCardForCycle();
    renderUltraCardForCycle();
    renderUserSubscriptionState(getStoredUser(), mySubscriptionData);
  }

  function renderProCardForCycle() {
    const proTier = (catalogData && catalogData.pro_tier) || DEFAULT_CATALOG.pro_tier;
    const activePlan =
      currentCycle === 'yearly' ? proTier.yearly : proTier.monthly;

    const proPlanName = document.getElementById('proPlanName');
    const proPlanPriceDisplay = document.getElementById('proPlanPriceDisplay');
    const proPlanPeriodDisplay = document.getElementById('proPlanPeriodDisplay');
    const proPlanOriginalPrice = document.getElementById('proPlanOriginalPrice');
    const proPlanSubnote = document.getElementById('proPlanSubnote');
    const proPlanDiscountBadge = document.getElementById('proPlanDiscountBadge');
    const btnUpgradePro = document.getElementById('btnUpgradeProPlan');

    const isEn = isEnLanguage();

    if (proPlanName) {
      const defaultName = currentCycle === 'yearly'
        ? t('pricing_pro_name_yearly', 'Gói Pro Hàng Năm')
        : t('pricing_pro_name_monthly', 'Gói Pro Hàng Tháng');
      proPlanName.textContent = isEn ? defaultName : (activePlan.name || defaultName);
    }

    if (proPlanPriceDisplay) {
      proPlanPriceDisplay.textContent =
        activePlan.price_display || formatVnd(activePlan.price_vnd);
    }

    if (proPlanPeriodDisplay) {
      const defaultPeriod = currentCycle === 'yearly'
        ? t('pricing_pro_period_year', '/ năm')
        : t('pricing_pro_period_month', '/ tháng');
      proPlanPeriodDisplay.textContent = isEn ? defaultPeriod : (activePlan.period_display || defaultPeriod);
    }

    if (proPlanOriginalPrice) {
      if (
        currentCycle === 'yearly' &&
        activePlan.original_price_vnd &&
        activePlan.original_price_vnd > activePlan.price_vnd
      ) {
        proPlanOriginalPrice.textContent = formatVnd(activePlan.original_price_vnd);
        proPlanOriginalPrice.style.display = 'inline';
      } else {
        proPlanOriginalPrice.style.display = 'none';
      }
    }

    if (proPlanSubnote) {
      if (currentCycle === 'yearly') {
        const eq = activePlan.monthly_equivalent || '29.100đ / tháng';
        proPlanSubnote.textContent = t('pricing_pro_subnote_yearly', `Tương đương ${eq} (Hiệu lực 365 ngày)`, { eq });
      } else {
        proPlanSubnote.textContent = t('pricing_pro_subnote_monthly', 'Thanh toán linh hoạt từng tháng (30 ngày)');
      }
    }

    if (proPlanDiscountBadge) {
      if (currentCycle === 'yearly' && (activePlan.discount_percent > 0 || activePlan.badge)) {
        proPlanDiscountBadge.textContent = isEn
          ? t('pricing_pro_discount_badge', 'BEST VALUE -25%')
          : (activePlan.badge || t('pricing_pro_discount_badge', `TIẾT KIỆM NHẤT -${activePlan.discount_percent}%`));
        proPlanDiscountBadge.style.display = 'inline-flex';
      } else {
        proPlanDiscountBadge.style.display = 'none';
      }
    }

    if (btnUpgradePro) {
      btnUpgradePro.setAttribute('data-plan-code', activePlan.code || (currentCycle === 'yearly' ? 'pro_yearly' : 'pro_monthly'));
    }
  }

  function renderUltraCardForCycle() {
    const ultraTier = (catalogData && catalogData.ultra_tier) || DEFAULT_CATALOG.ultra_tier;
    const activePlan =
      currentCycle === 'yearly' ? ultraTier.yearly : ultraTier.monthly;

    const ultraPlanName = document.getElementById('ultraPlanName');
    const ultraPlanTagline = document.getElementById('ultraPlanTagline');
    const ultraPlanPriceDisplay = document.getElementById('ultraPlanPriceDisplay');
    const ultraPlanPeriodDisplay = document.getElementById('ultraPlanPeriodDisplay');
    const ultraPlanOriginalPrice = document.getElementById('ultraPlanOriginalPrice');
    const ultraPlanSubnote = document.getElementById('ultraPlanSubnote');
    const ultraPlanDiscountBadge = document.getElementById('ultraPlanDiscountBadge');
    const btnUpgradeUltra = document.getElementById('btnUpgradeUltraPlan');

    const isEn = isEnLanguage();

    if (ultraPlanName) {
      const defaultName = currentCycle === 'yearly'
        ? t('pricing_ultra_name_yearly', 'Gói Ultra Hàng Năm')
        : t('pricing_ultra_name_monthly', 'Gói Ultra Hàng Tháng');
      ultraPlanName.textContent = isEn ? defaultName : (activePlan.name || defaultName);
    }

    if (ultraPlanTagline) {
      ultraPlanTagline.textContent = currentCycle === 'yearly'
        ? t('pricing_ultra_tagline_yearly', 'Gói Ultra theo năm, tiết kiệm 24% cho nghiên cứu dài hạn')
        : t('pricing_ultra_tagline_monthly', 'Nghiên cứu chuyên sâu, xử lý khối lượng lớn & RAG nâng cao');
    }

    if (ultraPlanPriceDisplay) {
      ultraPlanPriceDisplay.textContent =
        activePlan.price_display || formatVnd(activePlan.price_vnd);
    }

    if (ultraPlanPeriodDisplay) {
      const defaultPeriod = currentCycle === 'yearly'
        ? t('pricing_pro_period_year', '/ năm')
        : t('pricing_pro_period_month', '/ tháng');
      ultraPlanPeriodDisplay.textContent = isEn ? defaultPeriod : (activePlan.period_display || defaultPeriod);
    }

    if (ultraPlanOriginalPrice) {
      if (
        currentCycle === 'yearly' &&
        activePlan.original_price_vnd &&
        activePlan.original_price_vnd > activePlan.price_vnd
      ) {
        ultraPlanOriginalPrice.textContent = formatVnd(activePlan.original_price_vnd);
        ultraPlanOriginalPrice.style.display = 'inline';
      } else {
        ultraPlanOriginalPrice.style.display = 'none';
      }
    }

    if (ultraPlanSubnote) {
      if (currentCycle === 'yearly') {
        const eq = activePlan.monthly_equivalent || '75.000đ / tháng';
        ultraPlanSubnote.textContent = t('pricing_ultra_subnote_yearly', `Tương đương ${eq} (Hiệu lực 365 ngày)`, { eq });
      } else {
        ultraPlanSubnote.textContent = t('pricing_ultra_subnote_monthly', 'Thanh toán linh hoạt từng tháng (30 ngày)');
      }
    }

    if (ultraPlanDiscountBadge) {
      if (currentCycle === 'yearly' && (activePlan.discount_percent > 0 || activePlan.badge)) {
        ultraPlanDiscountBadge.textContent = isEn
          ? t('pricing_ultra_discount_badge', 'SAVE 24%')
          : (activePlan.badge || t('pricing_ultra_discount_badge', `TIẾT KIỆM ${activePlan.discount_percent}%`));
        ultraPlanDiscountBadge.style.display = 'inline-flex';
      } else {
        ultraPlanDiscountBadge.style.display = 'none';
      }
    }

    if (btnUpgradeUltra) {
      btnUpgradeUltra.setAttribute('data-plan-code', activePlan.code || (currentCycle === 'yearly' ? 'ultra_yearly' : 'ultra_monthly'));
    }
  }

  function renderFeatureItems(listEl, features) {
    if (!listEl || !Array.isArray(features) || features.length === 0) return;
    listEl.innerHTML = features
      .map(
        (feat) => `
        <li class="pricing-feature-item">
          <span class="pricing-feature-icon">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
          </span>
          <span>${escapeHtml(feat)}</span>
        </li>
      `
      )
      .join('');
  }

  function renderPricingCatalog() {
    const freeTier =
      (catalogData && catalogData.free_tier) || DEFAULT_CATALOG.free_tier;
    const proTier =
      (catalogData && catalogData.pro_tier) || DEFAULT_CATALOG.pro_tier;
    const ultraTier =
      (catalogData && catalogData.ultra_tier) || DEFAULT_CATALOG.ultra_tier;

    const freeMaxFileSize = document.getElementById('freeMaxFileSize');
    const freeMaxOcrPages = document.getElementById('freeMaxOcrPages');
    const freeFeatureList = document.getElementById('freeFeatureList');
    const proMaxFileSize = document.getElementById('proMaxFileSize');
    const proMaxOcrPages = document.getElementById('proMaxOcrPages');
    const proFeatureList = document.getElementById('proFeatureList');
    const ultraMaxFileSize = document.getElementById('ultraMaxFileSize');
    const ultraMaxOcrPages = document.getElementById('ultraMaxOcrPages');
    const ultraFeatureList = document.getElementById('ultraFeatureList');
    const billingSavePill = document.getElementById('billingSavePill');

    const proYearlyPlanName = document.getElementById('proYearlyPlanName');
    const proYearlyPlanPriceDisplay = document.getElementById('proYearlyPlanPriceDisplay');
    const proYearlyPlanPeriodDisplay = document.getElementById('proYearlyPlanPeriodDisplay');
    const proYearlyPlanOriginalPrice = document.getElementById('proYearlyPlanOriginalPrice');
    const proYearlyPlanSubnote = document.getElementById('proYearlyPlanSubnote');
    const proYearlyPlanDiscountBadge = document.getElementById('proYearlyPlanDiscountBadge');
    const proYearlyMaxFileSize = document.getElementById('proYearlyMaxFileSize');
    const proYearlyMaxOcrPages = document.getElementById('proYearlyMaxOcrPages');
    const proYearlyFeatureList = document.getElementById('proYearlyFeatureList');

    const isEn = isEnLanguage();

    if (freeMaxFileSize && freeTier.max_file_size_mb) {
      freeMaxFileSize.textContent = t('pricing_quota_filesize_val', `${freeTier.max_file_size_mb} MB / tệp`, { size: freeTier.max_file_size_mb });
    }
    if (freeMaxOcrPages && freeTier.max_ocr_pages) {
      freeMaxOcrPages.textContent = t('pricing_quota_ocrpages_val', `${freeTier.max_ocr_pages} trang`, { pages: freeTier.max_ocr_pages });
    }
    if (proMaxFileSize) {
      proMaxFileSize.textContent = t('pricing_quota_filesize_val', '100 MB / tệp', { size: 100 });
    }
    if (proMaxOcrPages) {
      proMaxOcrPages.textContent = t('pricing_quota_ocrpages_val', '300 trang', { pages: 300 });
    }
    if (ultraMaxFileSize) {
      ultraMaxFileSize.textContent = t('pricing_quota_filesize_val', '300 MB / tệp', { size: 300 });
    }
    if (ultraMaxOcrPages) {
      ultraMaxOcrPages.textContent = t('pricing_quota_ocrpages_val', '1.000 trang', { pages: '1.000' });
    }

    const freeFeatures = isEn
      ? [
          t('pricing_free_f1', 'Tải lên tệp PDF tối đa 10 MB'),
          t('pricing_free_f2', 'Nhận diện OCR & dịch tối đa 20 trang'),
          t('pricing_free_f3', 'Dịch thuật song ngữ thông minh tiêu chuẩn'),
          t('pricing_free_f4', 'Lưu trữ 3 tài liệu gần nhất (7 ngày / 50 MB max) & 1 tệp / lượt'),
          t('pricing_free_f5', 'Hỗ trợ xuất tệp TXT và PDF Song ngữ'),
        ]
      : (Array.isArray(freeTier.features) ? freeTier.features : DEFAULT_CATALOG.free_tier.features);

    const proFeatures = isEn
      ? [
          t('pricing_pro_f1', 'Tải lên tệp PDF dung lượng đến 100 MB'),
          t('pricing_pro_f2', 'Nhận dạng OCR & dịch tối đa 300 trang'),
          t('pricing_pro_f3', 'Trợ lý AI Hỏi đáp (AI Copilot) 15 câu / ngày'),
          t('pricing_pro_f4', 'Tóm tắt thông minh AI Summary & bảng thuật ngữ theo tài liệu'),
          t('pricing_pro_f5', 'Hàng đợi ưu tiên tốc độ cao (Fast-track Worker)'),
          t('pricing_pro_f6', 'Lưu trữ tối đa 50 tài liệu (2 GB max) & xử lý 5 tệp / lượt'),
          t('pricing_pro_f7', 'Huy hiệu Pro VIP trên hồ sơ và giao diện'),
          t('pricing_pro_f8', 'Hỗ trợ xuất tài liệu sang Microsoft Word (.docx)'),
        ]
      : (Array.isArray(proTier.shared_features) ? proTier.shared_features : DEFAULT_CATALOG.pro_tier.shared_features);

    const ultraFeatures = isEn
      ? [
          t('pricing_ultra_f1', 'Tải lên tệp PDF siêu lớn đến 300 MB'),
          t('pricing_ultra_f2', 'Nhận dạng OCR & dịch chuyên sâu đến 1.000 trang'),
          t('pricing_ultra_f3', 'Trợ lý AI Hỏi đáp (AI Copilot) 50 câu / ngày'),
          t('pricing_ultra_f4', 'AI Summary theo chương + Glossary tái sử dụng + RAG đọc sâu'),
          t('pricing_ultra_f5', 'Hàng đợi ưu tiên tối đa (Ultra Priority)'),
          t('pricing_ultra_f6', 'Kho lưu trữ không giới hạn số tệp (10 GB max) & 20 tệp / lượt'),
          t('pricing_ultra_f7', 'Huy hiệu Ultra VIP trên hồ sơ và giao diện'),
          t('pricing_ultra_f8', 'Hỗ trợ xuất tài liệu sang Microsoft Word (.docx)'),
        ]
      : (Array.isArray(ultraTier.shared_features) ? ultraTier.shared_features : DEFAULT_CATALOG.ultra_tier.shared_features);

    if (freeFeatureList) {
      renderFeatureItems(freeFeatureList, freeFeatures);
    }
    if (proFeatureList) {
      renderFeatureItems(proFeatureList, proFeatures);
    }
    if (ultraFeatureList) {
      renderFeatureItems(ultraFeatureList, ultraFeatures);
    }

    // Render Card 3 (Pro Yearly) in 3-card layout if present in DOM
    if (proYearlyPlanName) {
      const defaultYearlyName = t('pricing_pro_name_yearly', 'Gói Pro Hàng Năm');
      proYearlyPlanName.textContent = isEn ? defaultYearlyName : (proTier.yearly.name || defaultYearlyName);
    }
    if (proYearlyPlanPriceDisplay) {
      proYearlyPlanPriceDisplay.textContent =
        proTier.yearly.price_display || formatVnd(proTier.yearly.price_vnd);
    }
    if (proYearlyPlanPeriodDisplay) {
      const defaultPeriodYear = t('pricing_pro_period_year', '/ năm');
      proYearlyPlanPeriodDisplay.textContent = isEn ? defaultPeriodYear : (proTier.yearly.period_display || defaultPeriodYear);
    }
    if (proYearlyPlanOriginalPrice) {
      if (proTier.yearly.original_price_vnd && proTier.yearly.original_price_vnd > proTier.yearly.price_vnd) {
        proYearlyPlanOriginalPrice.textContent = formatVnd(proTier.yearly.original_price_vnd);
        proYearlyPlanOriginalPrice.style.display = 'inline';
      }
    }
    if (proYearlyPlanSubnote) {
      proYearlyPlanSubnote.textContent = t('pricing_pro_subnote_yearly_card', 'Tương đương ~29.100đ / tháng');
    }
    if (proYearlyPlanDiscountBadge) {
      proYearlyPlanDiscountBadge.textContent = isEn
        ? t('pricing_discount_badge_25', 'SAVE 25%')
        : (proTier.yearly.badge || t('pricing_discount_badge_25', 'TIẾT KIỆM 25%'));
      proYearlyPlanDiscountBadge.style.display = 'inline-flex';
    }
    if (proYearlyMaxFileSize) {
      proYearlyMaxFileSize.textContent = t('pricing_quota_filesize_val', '100 MB / tệp', { size: 100 });
    }
    if (proYearlyMaxOcrPages) {
      proYearlyMaxOcrPages.textContent = t('pricing_quota_ocrpages_val', '500 trang', { pages: 500 });
    }
    if (proYearlyFeatureList) {
      const yearlyFeatures = [
        t('pricing_pro_yearly_f1', 'Tiết kiệm 25% so với gói Pro hàng tháng'),
        t('pricing_pro_yearly_f2', 'Có các quyền lợi của gói Pro hàng tháng'),
      ];
      renderFeatureItems(proYearlyFeatureList, yearlyFeatures);
    }

    if (billingSavePill) {
      billingSavePill.textContent = isEn
        ? t('pricing_pro_discount_badge', 'BEST VALUE -25%')
        : ((proTier.yearly && proTier.yearly.badge) || t('pricing_pro_discount_badge', 'TIẾT KIỆM NHẤT -25%'));
    }

    renderProCardForCycle();
    renderUltraCardForCycle();
  }

  function renderUserSubscriptionState(user, subData) {
    const btnSelectFree = document.getElementById('btnSelectFreePlan');
    const freePlanCtaHint = document.getElementById('freePlanCtaHint');
    const btnUpgradePro = document.getElementById('btnUpgradeProPlan');
    const btnUpgradeProText = document.getElementById('btnUpgradeProText');
    const proPlanCtaHint = document.getElementById('proPlanCtaHint');
    const btnUpgradeUltra = document.getElementById('btnUpgradeUltraPlan');
    const btnUpgradeUltraText = document.getElementById('btnUpgradeUltraText');
    const ultraPlanCtaHint = document.getElementById('ultraPlanCtaHint');
    const btnUpgradeProYearly = document.getElementById('btnUpgradeProYearlyPlan');
    const btnUpgradeProYearlyText = document.getElementById('btnUpgradeProYearlyText');
    const proYearlyPlanCtaHint = document.getElementById('proYearlyPlanCtaHint');
    const activeBanner = document.getElementById('pricingActiveBanner');
    const activeBannerTitle = document.getElementById('pricingActiveBannerTitle');
    const activeBannerSub = document.getElementById('pricingActiveBannerSub');
    const btnCancelAutoRenew = document.getElementById('btnCancelAutoRenew');
    const btnAccountUpgradePro = document.getElementById('btnAccountUpgradePro');
    const dropzoneLimitText = document.getElementById('dropzoneLimitText');

    const rawEffectiveRole =
      (subData && subData.current_role) ||
      (user && user.role ? user.role : null);
    const effectiveRole = rawEffectiveRole
      ? String(rawEffectiveRole).trim().toLowerCase()
      : null;
    const activeSub = subData ? subData.active_subscription : null;

    const isEn = isEnLanguage();

    if (!user && !effectiveRole) {
      // Guest state
      if (activeBanner) activeBanner.style.display = 'none';
      const quotaDashboardCard = document.getElementById('quotaDashboardCard');
      if (quotaDashboardCard) quotaDashboardCard.style.display = 'none';
      const quotaGuestState = document.getElementById('quotaGuestState');
      if (quotaGuestState) quotaGuestState.style.display = 'flex';
      if (btnAccountUpgradePro) btnAccountUpgradePro.style.display = 'none';
      if (dropzoneLimitText && dropzoneLimitText.classList) {
        dropzoneLimitText.classList.add('dropzone-upgrade-clickable');
      }
      if (btnSelectFree) {
        btnSelectFree.disabled = false;
        btnSelectFree.textContent = t('pricing_free_cta', 'Bắt đầu miễn phí');
      }
      if (freePlanCtaHint) {
        freePlanCtaHint.textContent = t('pricing_free_hint', 'Sẵn sàng sử dụng ngay khi tải tệp PDF');
      }
      if (btnUpgradePro) {
        btnUpgradePro.disabled = false;
      }
      if (btnUpgradeProYearly) {
        btnUpgradeProYearly.disabled = false;
      }
      if (btnUpgradeProYearlyText) {
        btnUpgradeProYearlyText.textContent = t('pricing_pro_cta_yearly', 'Nâng cấp ngay');
      }
      if (proYearlyPlanCtaHint) {
        proYearlyPlanCtaHint.textContent = '';
      }
      if (btnUpgradeProText) {
        btnUpgradeProText.textContent = btnUpgradeProYearly
          ? t('pricing_pro_cta_monthly', 'Nâng cấp ngay')
          : (currentCycle === 'yearly'
              ? t('pricing_btn_upgrade_pro_yearly', 'Nâng cấp gói Năm (350.000đ)')
              : t('pricing_btn_upgrade_pro_monthly', 'Nâng cấp lên Pro ngay'));
      }
      if (proPlanCtaHint) {
        proPlanCtaHint.textContent = '';
      }
      if (btnUpgradeUltra) {
        btnUpgradeUltra.disabled = false;
      }
      if (btnUpgradeUltraText) {
        btnUpgradeUltraText.textContent = currentCycle === 'yearly'
          ? t('pricing_ultra_cta_yearly', 'Nâng cấp Ultra Năm')
          : t('pricing_ultra_cta_monthly', 'Nâng cấp lên Ultra');
      }
      if (ultraPlanCtaHint) {
        ultraPlanCtaHint.textContent = '';
      }
      return;
    }

    if (effectiveRole === 'pro' || effectiveRole === 'ultra' || effectiveRole === 'admin') {
      const isUltraOrAdmin =
        effectiveRole === 'ultra' ||
        effectiveRole === 'admin' ||
        Boolean(subData && subData.is_ultra);
      if (btnAccountUpgradePro) btnAccountUpgradePro.style.display = 'none';
      if (dropzoneLimitText && dropzoneLimitText.classList) {
        dropzoneLimitText.classList.remove('dropzone-upgrade-clickable');
      }
      if (activeBanner) {
        activeBanner.style.display = 'flex';
      }

      if (effectiveRole === 'admin') {
        if (activeBannerTitle) {
          activeBannerTitle.textContent = isEn
            ? t('pricing_active_admin_title', 'Admin Account: All Ultra privileges unlocked')
            : t('pricing_active_admin_title', 'Tài khoản Quản trị viên: Đã mở khóa toàn bộ đặc quyền Ultra');
        }
        if (activeBannerSub) {
          activeBannerSub.textContent = isEn
            ? t('pricing_active_admin_sub', 'Maximum limit: 300 MB per file and 1,000 deep OCR pages.')
            : t('pricing_active_admin_sub', 'Hạn mức tối đa: 300 MB mỗi tệp và 1.000 trang OCR chuyên sâu.');
        }
        if (btnCancelAutoRenew) {
          btnCancelAutoRenew.style.display = 'none';
        }
      } else if (activeSub) {
        const expDateStr = formatShortDate(activeSub.expires_at);
        const subPlanCode = String(activeSub.plan_code || '').toLowerCase();
        const subPlanName = isEn
          ? (subPlanCode === 'ultra_yearly'
              ? t('pricing_ultra_name_yearly', 'Ultra Yearly Plan')
              : subPlanCode === 'ultra_monthly'
                ? t('pricing_ultra_name_monthly', 'Ultra Monthly Plan')
                : subPlanCode === 'pro_yearly'
                  ? t('pricing_pro_name_yearly', 'Pro Yearly Plan')
                  : t('pricing_pro_name_monthly', 'Pro Monthly Plan'))
          : (activeSub.plan_name || (isUltraOrAdmin ? 'Gói Ultra' : 'Gói Pro'));
        if (activeBannerTitle) {
          activeBannerTitle.textContent = t('pricing_active_using_title', `Đang sử dụng: ${subPlanName} (Còn ${activeSub.days_remaining} ngày)`, {
            name: subPlanName,
            days: activeSub.days_remaining,
          });
        }
        if (activeBannerSub) {
          activeBannerSub.textContent = activeSub.auto_renew
            ? t('pricing_active_renew_on', `Hiệu lực đến ngày ${expDateStr}. Tự động gia hạn đang bật.`, { date: expDateStr })
            : t('pricing_active_renew_off', `Hiệu lực đến ngày ${expDateStr}. Đã tắt gia hạn tự động.`, { date: expDateStr });
        }
        if (btnCancelAutoRenew) {
          btnCancelAutoRenew.style.display = activeSub.auto_renew
            ? 'inline-flex'
            : 'none';
        }

        const days = typeof activeSub.days_remaining === 'number' ? activeSub.days_remaining : 30;
        let qState = 'pro';
        if (days <= 0 || activeSub.status === 'expired') {
          qState = 'expired';
        } else if (days <= 3) {
          qState = 'expiring';
        }

        const maxOcr = (subData && typeof subData.max_ocr_pages === 'number')
          ? subData.max_ocr_pages
          : (isUltraOrAdmin ? 1000 : 300);
        const maxFile = (subData && typeof subData.max_file_size_mb === 'number')
          ? subData.max_file_size_mb
          : (isUltraOrAdmin ? 300 : 100);
        const aiLimit = isUltraOrAdmin ? 50 : 15;
        const tierDisplayLabel = isUltraOrAdmin ? 'Ultra' : 'Pro';
        const formattedMaxOcr = maxOcr.toLocaleString(isEn ? 'en-US' : 'vi-VN');

        renderQuotaUsageDashboard(qState, {
          current_role: effectiveRole,
          plan_name:
            activeSub.plan_name ||
            (isUltraOrAdmin
              ? (currentCycle === 'yearly' ? t('pricing_ultra_name_yearly', 'Gói Ultra Hàng Năm') : t('pricing_ultra_name_monthly', 'Gói Ultra Hàng Tháng'))
              : (currentCycle === 'yearly' ? t('pricing_pro_name_yearly', 'Gói Pro Hàng Năm') : t('pricing_pro_name_monthly', 'Gói Pro Hàng Tháng'))),
          plan_code:
            activeSub.plan_code ||
            (isUltraOrAdmin
              ? (currentCycle === 'yearly' ? 'ultra_yearly' : 'ultra_monthly')
              : (currentCycle === 'yearly' ? 'pro_yearly' : 'pro_monthly')),
          days_remaining: days,
          started_at: activeSub.started_at || null,
          expires_at: activeSub.expires_at || null,
          ocr: {
            limit: maxOcr,
            note: isEn
              ? `Up to ${formattedMaxOcr} OCR pages / document (${tierDisplayLabel} plan)`
              : `Tối đa ${formattedMaxOcr} trang OCR / tài liệu theo gói ${tierDisplayLabel}`,
          },
          file_size: {
            limit: maxFile,
            display_limit: `${maxFile} MB`,
            display_used: `${maxFile} MB`,
            note: isEn
              ? `Up to ${maxFile} MB / file (${tierDisplayLabel} plan)`
              : `Tối đa ${maxFile} MB / tệp theo gói ${tierDisplayLabel}`,
          },
          ai_copilot: {
            limit: aiLimit,
            note: isEn
              ? `Resets ${aiLimit} queries every 24 hours`
              : `Hồi phục ${aiLimit} câu sau mỗi 24 giờ`,
          },
        });
      } else {
        if (activeBannerTitle) {
          activeBannerTitle.textContent = isUltraOrAdmin
            ? t('pricing_active_ultra_title', 'Tài khoản của bạn đang kích hoạt đặc quyền Gói Ultra VIP')
            : t('pricing_active_fallback_title', 'Tài khoản của bạn đang kích hoạt đặc quyền Gói Pro');
        }
        if (activeBannerSub) {
          activeBannerSub.textContent = isUltraOrAdmin
            ? t('pricing_active_ultra_sub', 'Hạn mức: 300 MB mỗi tệp, 1.000 trang OCR và 50 câu AI Copilot / ngày.')
            : t('pricing_active_fallback_sub', 'Hạn mức: 100 MB mỗi tệp và 300 trang OCR chuyên sâu.');
        }
        if (btnCancelAutoRenew) {
          btnCancelAutoRenew.style.display = 'none';
        }
        const maxOcr = (subData && typeof subData.max_ocr_pages === 'number')
          ? subData.max_ocr_pages
          : (isUltraOrAdmin ? 1000 : 300);
        const maxFile = (subData && typeof subData.max_file_size_mb === 'number')
          ? subData.max_file_size_mb
          : (isUltraOrAdmin ? 300 : 100);
        const aiLimit = isUltraOrAdmin ? 50 : 15;
        const tierLabel = isUltraOrAdmin ? 'Ultra' : 'Pro';
        const formattedMaxOcr = maxOcr.toLocaleString(isEn ? 'en-US' : 'vi-VN');
        renderQuotaUsageDashboard('pro', {
          current_role: effectiveRole,
          plan_name: isUltraOrAdmin
            ? (currentCycle === 'yearly' ? t('pricing_ultra_name_yearly', 'Gói Ultra Hàng Năm') : t('pricing_ultra_name_monthly', 'Gói Ultra Hàng Tháng'))
            : (currentCycle === 'yearly' ? t('pricing_pro_name_yearly', 'Gói Pro Hàng Năm') : t('pricing_pro_name_monthly', 'Gói Pro Hàng Tháng')),
          plan_code: isUltraOrAdmin
            ? (currentCycle === 'yearly' ? 'ultra_yearly' : 'ultra_monthly')
            : (currentCycle === 'yearly' ? 'pro_yearly' : 'pro_monthly'),
          ocr: {
            limit: maxOcr,
            note: isEn
              ? `Up to ${formattedMaxOcr} OCR pages / document (${tierLabel} plan)`
              : `Tối đa ${formattedMaxOcr} trang OCR / tài liệu theo gói ${tierLabel}`,
          },
          file_size: {
            limit: maxFile,
            display_limit: `${maxFile} MB`,
            display_used: `${maxFile} MB`,
            note: isEn
              ? `Up to ${maxFile} MB / file (${tierLabel} plan)`
              : `Tối đa ${maxFile} MB / tệp theo gói ${tierLabel}`,
          },
          ai_copilot: {
            limit: aiLimit,
            note: isEn
              ? `Resets ${aiLimit} queries every 24 hours`
              : `Hồi phục ${aiLimit} câu sau mỗi 24 giờ`,
          },
        });
      }

      if (btnSelectFree) {
        btnSelectFree.disabled = true;
        btnSelectFree.textContent = isUltraOrAdmin
          ? t('pricing_btn_included_ultra', 'Đã bao gồm trong gói Ultra')
          : t('pricing_btn_included_pro', 'Đã bao gồm trong gói Pro');
      }
      if (freePlanCtaHint) {
        freePlanCtaHint.textContent = t('pricing_hint_higher_quota', 'Bạn đang sở hữu hạn mức cao hơn gói Miễn phí');
      }

      if (btnUpgradePro) btnUpgradePro.disabled = false;
      if (btnUpgradeUltra) btnUpgradeUltra.disabled = false;
      if (btnUpgradeProYearly) btnUpgradeProYearly.disabled = false;

      if (btnUpgradeUltra) {
        const selectedUltraCode =
          currentCycle === 'yearly' ? 'ultra_yearly' : 'ultra_monthly';
        if (activeSub && activeSub.plan_code === selectedUltraCode) {
          if (btnUpgradeUltraText) {
            btnUpgradeUltraText.textContent = t('pricing_btn_extend_current', 'Đang sử dụng gói này (Gia hạn thêm)');
          }
        } else if (isUltraOrAdmin) {
          if (btnUpgradeUltraText) {
            btnUpgradeUltraText.textContent = currentCycle === 'yearly'
              ? t('pricing_btn_extend_ultra_yearly', 'Gia hạn Ultra Năm (900.000đ)')
              : t('pricing_btn_extend_ultra_monthly', 'Gia hạn Ultra Tháng (99.000đ)');
          }
        } else {
          if (btnUpgradeUltraText) {
            btnUpgradeUltraText.textContent = currentCycle === 'yearly'
              ? t('pricing_ultra_cta_yearly', 'Nâng cấp Ultra Năm')
              : t('pricing_ultra_cta_monthly', 'Nâng cấp lên Ultra');
          }
        }
      }
      if (ultraPlanCtaHint) {
        ultraPlanCtaHint.textContent = isUltraOrAdmin
          ? t('pricing_hint_extend_accumulate', 'Số ngày gia hạn mới sẽ được cộng dồn vào thời hạn hiện tại')
          : '';
      }

      if (btnUpgradeProYearly) {
        if (activeSub && activeSub.plan_code === 'pro_yearly') {
          if (btnUpgradeProYearlyText) {
            btnUpgradeProYearlyText.textContent = t('pricing_btn_extend_current', 'Đang sử dụng gói này (Gia hạn thêm)');
          }
          if (btnUpgradeProText) {
            btnUpgradeProText.textContent = t('pricing_btn_extend_monthly', 'Gia hạn thêm gói Tháng (39.000đ)');
          }
        } else if (activeSub && activeSub.plan_code === 'pro_monthly') {
          if (btnUpgradeProText) {
            btnUpgradeProText.textContent = t('pricing_btn_extend_current', 'Đang sử dụng gói này (Gia hạn thêm)');
          }
          if (btnUpgradeProYearlyText) {
            btnUpgradeProYearlyText.textContent = t('pricing_btn_upgrade_pro_yearly', 'Nâng cấp gói Năm (350.000đ)');
          }
        } else {
          if (btnUpgradeProText) {
            btnUpgradeProText.textContent = t('pricing_btn_extend_monthly', 'Gia hạn thêm gói Tháng (39.000đ)');
          }
          if (btnUpgradeProYearlyText) {
            btnUpgradeProYearlyText.textContent = t('pricing_btn_extend_yearly', 'Gia hạn thêm gói Năm (350.000đ)');
          }
        }
      } else {
        const selectedCode =
          currentCycle === 'yearly' ? 'pro_yearly' : 'pro_monthly';
        if (activeSub && activeSub.plan_code === selectedCode) {
          if (btnUpgradeProText) {
            btnUpgradeProText.textContent = t('pricing_btn_extend_current', 'Đang sử dụng gói này (Gia hạn thêm)');
          }
        } else {
          if (btnUpgradeProText) {
            btnUpgradeProText.textContent =
              currentCycle === 'yearly'
                ? t('pricing_btn_extend_yearly', 'Gia hạn thêm gói Năm (350.000đ)')
                : t('pricing_btn_extend_monthly', 'Gia hạn thêm gói Tháng (39.000đ)');
          }
        }
      }

      if (proPlanCtaHint) {
        proPlanCtaHint.textContent = t('pricing_hint_extend_accumulate', 'Số ngày gia hạn mới sẽ được cộng dồn vào thời hạn hiện tại');
      }
      if (proYearlyPlanCtaHint) {
        proYearlyPlanCtaHint.textContent = t('pricing_hint_extend_accumulate', 'Số ngày gia hạn mới sẽ được cộng dồn vào thời hạn hiện tại');
      }
    } else {
      // Authenticated Free user
      if (activeBanner) activeBanner.style.display = 'none';
      if (btnAccountUpgradePro) {
        btnAccountUpgradePro.style.display = 'inline-flex';
      }
      if (dropzoneLimitText && dropzoneLimitText.classList) {
        dropzoneLimitText.classList.add('dropzone-upgrade-clickable');
      }
      if (btnSelectFree) {
        btnSelectFree.disabled = true;
        btnSelectFree.textContent = t('pricing_btn_current_plan', 'Gói hiện tại của bạn');
      }
      if (freePlanCtaHint) {
        freePlanCtaHint.textContent = t('pricing_hint_free_using', 'Bạn đang sử dụng gói Miễn phí (10 MB / 20 trang)');
      }
      if (btnUpgradePro) {
        btnUpgradePro.disabled = false;
      }
      if (btnUpgradeUltra) {
        btnUpgradeUltra.disabled = false;
      }
      if (btnUpgradeUltraText) {
        btnUpgradeUltraText.textContent = currentCycle === 'yearly'
          ? t('pricing_ultra_cta_yearly', 'Nâng cấp Ultra Năm')
          : t('pricing_ultra_cta_monthly', 'Nâng cấp lên Ultra');
      }
      if (ultraPlanCtaHint) {
        ultraPlanCtaHint.textContent = '';
      }
      if (btnUpgradeProYearly) {
        btnUpgradeProYearly.disabled = false;
      }
      if (btnUpgradeProYearlyText) {
        btnUpgradeProYearlyText.textContent = t('pricing_pro_cta_yearly', 'Nâng cấp ngay');
      }
      if (proYearlyPlanCtaHint) {
        proYearlyPlanCtaHint.textContent = '';
      }
      if (btnUpgradeProText) {
        btnUpgradeProText.textContent = btnUpgradeProYearly
          ? t('pricing_pro_cta_monthly', 'Nâng cấp ngay')
          : (currentCycle === 'yearly'
              ? t('pricing_btn_upgrade_pro_yearly', 'Nâng cấp gói Năm (350.000đ)')
              : t('pricing_btn_upgrade_pro_monthly', 'Nâng cấp lên Pro ngay'));
      }
      if (proPlanCtaHint) {
        proPlanCtaHint.textContent = '';
      }
      const maxOcr = (subData && typeof subData.max_ocr_pages === 'number') ? subData.max_ocr_pages : 20;
      const maxFile = (subData && typeof subData.max_file_size_mb === 'number') ? subData.max_file_size_mb : 10;
      renderQuotaUsageDashboard('free', {
        ocr: {
          limit: maxOcr,
          note: `Tối đa ${maxOcr} trang OCR / tài liệu cho gói Miễn phí`,
        },
        file_size: {
          limit: maxFile,
          display_limit: `${maxFile} MB`,
          display_used: `${maxFile} MB`,
          note: `Hạn mức tối đa ${maxFile} MB / tệp cho gói Miễn phí`,
        },
        ai_copilot: {
          limit: 0,
          used: 0,
          note: 'Nâng cấp lên Pro để mở khóa AI Copilot 15 câu/ngày',
        },
      });
    }
  }

  function formatShortDate(isoStr) {
    if (!isoStr) return '--/--/----';
    try {
      const d = new Date(isoStr);
      if (isNaN(d.getTime())) return isoStr;
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      return `${day}/${month}/${year}`;
    } catch (_e) {
      return isoStr;
    }
  }

  async function fetchPricingCatalog() {
    if (typeof fetch !== 'function') return catalogData;
    try {
      const res = await fetch(`${API_BASE_URL}/api/pricing/plans`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!res || !res.ok) return catalogData;
      const body = await res.json();
      if (body && body.success && body.data) {
        catalogData = body.data;
        renderPricingCatalog();
      }
    } catch (_err) {
      // Keep default catalog when offline
    }
    return catalogData;
  }

  let subscriptionRequestId = 0;
  let subscriptionLoading = false;
  let subscriptionError = null;
  let pricingEventsBound = false;
  let isSyncingRoleFromSubscription = false;

  function resolveSubscriptionProfileByRole(rawRole) {
    const normalizedRole = rawRole ? String(rawRole).trim().toLowerCase() : 'free';
    const isUltra = normalizedRole === 'ultra' || normalizedRole === 'admin';
    const isPro = normalizedRole === 'pro' || isUltra;
    const maxFileSizeMb = isUltra ? 300 : (isPro ? 100 : 10);
    const maxOcrPages = isUltra ? 1000 : (isPro ? 300 : 20);
    return {
      role: normalizedRole,
      isPro,
      isUltra,
      maxFileSizeMb,
      maxOcrPages,
    };
  }

  function normalizeSubscriptionPayload(rawSubData) {
    if (!rawSubData || typeof rawSubData !== 'object') return null;
    const activePlanCode =
      rawSubData.active_subscription && rawSubData.active_subscription.plan_code
        ? String(rawSubData.active_subscription.plan_code).trim().toLowerCase()
        : '';
    let normalizedRole = rawSubData.current_role
      ? String(rawSubData.current_role).trim().toLowerCase()
      : '';
    if (!normalizedRole) {
      if (rawSubData.is_ultra || activePlanCode.startsWith('ultra')) {
        normalizedRole = 'ultra';
      } else if (rawSubData.is_pro || activePlanCode.startsWith('pro')) {
        normalizedRole = 'pro';
      } else {
        normalizedRole = 'free';
      }
    }
    const profile = resolveSubscriptionProfileByRole(normalizedRole);
    const isUltra =
      typeof rawSubData.is_ultra === 'boolean'
        ? (rawSubData.is_ultra || profile.isUltra)
        : profile.isUltra;
    const isPro =
      typeof rawSubData.is_pro === 'boolean'
        ? (rawSubData.is_pro || isUltra || profile.isPro)
        : (isUltra || profile.isPro);
    const maxFileSizeMb =
      typeof rawSubData.max_file_size_mb === 'number'
        ? rawSubData.max_file_size_mb
        : profile.maxFileSizeMb;
    const maxOcrPages =
      typeof rawSubData.max_ocr_pages === 'number'
        ? rawSubData.max_ocr_pages
        : profile.maxOcrPages;

    return Object.assign({}, rawSubData, {
      current_role: profile.role,
      is_pro: isPro,
      is_ultra: isUltra,
      max_file_size_mb: maxFileSizeMb,
      max_ocr_pages: maxOcrPages,
    });
  }

  function syncStoredUserFromSubscription(subData) {
    const storedUser = getStoredUser();
    const token = getStoredToken();
    if (!subData || !subData.current_role || !storedUser || !token) {
      return storedUser;
    }

    const subRole = String(subData.current_role).trim().toLowerCase();
    const storedRole = String(storedUser.role || '').trim().toLowerCase();
    if (!subRole || storedRole === subRole) {
      return storedUser;
    }

    const syncedUser = Object.assign({}, storedUser, { role: subRole });
    isSyncingRoleFromSubscription = true;
    try {
      if (
        typeof window !== 'undefined' &&
        window.pdfLinguaAuth &&
        typeof window.pdfLinguaAuth.setStoredSession === 'function'
      ) {
        window.pdfLinguaAuth.setStoredSession(token, syncedUser);
      } else {
        try {
          localStorage.setItem('pdfl_user', JSON.stringify(syncedUser));
        } catch (_e) {}
        try {
          sessionStorage.setItem('pdfl_user', JSON.stringify(syncedUser));
        } catch (_e) {}
      }

      if (
        typeof window !== 'undefined' &&
        window.pdfLinguaAuth &&
        typeof window.pdfLinguaAuth.updateHeaderAuthState === 'function'
      ) {
        window.pdfLinguaAuth.updateHeaderAuthState(syncedUser);
      } else if (
        typeof window !== 'undefined' &&
        typeof window.dispatchEvent === 'function' &&
        typeof CustomEvent === 'function'
      ) {
        window.dispatchEvent(
          new CustomEvent('pdfl:auth-change', { detail: { user: syncedUser } })
        );
      }
    } finally {
      isSyncingRoleFromSubscription = false;
    }
    return syncedUser;
  }

  function bindGlobalSyncEvents() {
    if (pricingEventsBound || typeof window === 'undefined') return;
    pricingEventsBound = true;

    window.addEventListener('pdfl:auth-change', (e) => {
      if (isSyncingRoleFromSubscription) return;
      const user = e && e.detail ? e.detail.user : null;
      if (!user) {
        mySubscriptionData = null;
        renderUserSubscriptionState(null, null);
      } else {
        fetchMySubscription();
      }
    });

    window.addEventListener('pdfl:job-completed', () => {
      if (getStoredToken()) {
        fetchMySubscription();
      }
    });

    window.addEventListener('pdfl:document-processed', () => {
      if (getStoredToken()) {
        fetchMySubscription();
      }
    });
  }

  function setQuotaDashboardLoading(isLoading) {
    const quotaDashboardCard = document.getElementById('quotaDashboardCard');
    if (!quotaDashboardCard) return;
    if (isLoading) {
      quotaDashboardCard.setAttribute('aria-busy', 'true');
      quotaDashboardCard.classList.add('is-loading');
    } else {
      quotaDashboardCard.setAttribute('aria-busy', 'false');
      quotaDashboardCard.classList.remove('is-loading');
    }
  }

  async function fetchMySubscription() {
    const token = getStoredToken();
    if (!token || typeof fetch !== 'function') {
      subscriptionLoading = false;
      return null;
    }

    const currentReqId = ++subscriptionRequestId;
    subscriptionLoading = true;
    subscriptionError = null;

    setQuotaDashboardLoading(true);

    try {
      const res = await fetch(`${API_BASE_URL}/api/pricing/my-subscription`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      });

      if (currentReqId !== subscriptionRequestId) {
        return null;
      }

      if (!res.ok) {
        if (res.status === 401) {
          subscriptionError = 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
          mySubscriptionData = null;
          renderUserSubscriptionState(null, null);
          notifyUser(subscriptionError, 'warning');
          return null;
        } else if (res.status === 403) {
          subscriptionError = 'Bạn không có quyền truy cập thông tin gói dịch vụ.';
          notifyUser(subscriptionError, 'error');
          return null;
        } else {
          subscriptionError = `Lỗi máy chủ (${res.status}). Không thể tải thông tin gói.`;
          return null;
        }
      }

      const body = await res.json();
      if (currentReqId !== subscriptionRequestId) {
        return null;
      }

      if (body && body.success && body.data) {
        mySubscriptionData = normalizeSubscriptionPayload(body.data);
        const syncedUser = syncStoredUserFromSubscription(mySubscriptionData);
        renderUserSubscriptionState(syncedUser || getStoredUser(), mySubscriptionData);
        return mySubscriptionData;
      } else {
        subscriptionError = (body && body.message) ? body.message : 'Dữ liệu phản hồi không hợp lệ.';
        return null;
      }
    } catch (_err) {
      if (currentReqId === subscriptionRequestId) {
        subscriptionError = 'Lỗi kết nối mạng khi tải thông tin gói.';
      }
      return null;
    } finally {
      if (currentReqId === subscriptionRequestId) {
        subscriptionLoading = false;
        setQuotaDashboardLoading(false);
      }
    }
  }

  function handleFreePlanAction() {
    const user = getStoredUser();
    if (!user) {
      // Return to upload dropzone on home section so guest can start immediately
      closePricingView();
      const pdfFileInput = document.getElementById('pdfFileInput');
      if (pdfFileInput && typeof pdfFileInput.click === 'function') {
        pdfFileInput.click();
      }
    }
  }

  function handleUpgradeProAction(requestedPlanCode) {
    const user = getStoredUser();
    const token = getStoredToken();
    const planCode = requestedPlanCode || (currentCycle === 'yearly' ? 'pro_yearly' : 'pro_monthly');

    if (!user || !token) {
      notifyUser(
        t('toast_checkout_login_required', 'Vui lòng đăng nhập hoặc đăng ký tài khoản để nâng cấp gói Pro!'),
        'info'
      );
      if (
        typeof window !== 'undefined' &&
        window.pdfLinguaAuth &&
        typeof window.pdfLinguaAuth.openLoginModal === 'function'
      ) {
        window.pdfLinguaAuth.openLoginModal();
      } else {
        const btnLogin = document.getElementById('btnLogin');
        if (btnLogin && typeof btnLogin.click === 'function') {
          btnLogin.click();
        }
      }
      return;
    }

    // Dispatch custom event for checkout listeners
    if (
      typeof window !== 'undefined' &&
      typeof window.dispatchEvent === 'function' &&
      typeof CustomEvent === 'function'
    ) {
      window.dispatchEvent(
        new CustomEvent('pdfl:open-checkout', {
          detail: { planCode, billingCycle: currentCycle },
        })
      );
    }

    openCheckoutModal(planCode);
  }

  // ---------------------------------------------------------------------------
  // VietQR Checkout Modal, Polling, Countdown & Confetti Celebration Controller
  // ---------------------------------------------------------------------------

  function initCheckoutModal() {
    const modal = document.getElementById('pricingCheckoutModal');
    const btnClose = document.getElementById('btnCloseCheckoutModal');
    const btnCycleMonthly = document.getElementById('btnCheckoutCycleMonthly');
    const btnCycleYearly = document.getElementById('btnCheckoutCycleYearly');
    const btnCheckNow = document.getElementById('btnCheckTransactionNow');
    const btnSimulate = document.getElementById('btnSimulatePaymentSuccess');
    const btnDone = document.getElementById('btnCheckoutDone');
    const btnRetry = document.getElementById('btnRetryCheckout');
    const qrImg = document.getElementById('checkoutQrImage');

    if (btnClose) {
      btnClose.addEventListener('click', (e) => {
        e.preventDefault();
        closeCheckoutModal();
      });
    }

    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) {
          closeCheckoutModal();
        }
      });
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' || e.key === 'Esc') {
          if (modal && !modal.hasAttribute('hidden') && modal.style.display !== 'none') {
            closeCheckoutModal();
          }
        }
      });
    }

    if (btnCycleMonthly) {
      btnCycleMonthly.addEventListener('click', (e) => {
        e.preventDefault();
        const code = btnCycleMonthly.getAttribute('data-plan-code') || 'pro_monthly';
        switchCheckoutPlan(code);
      });
    }

    if (btnCycleYearly) {
      btnCycleYearly.addEventListener('click', (e) => {
        e.preventDefault();
        const code = btnCycleYearly.getAttribute('data-plan-code') || 'pro_yearly';
        switchCheckoutPlan(code);
      });
    }

    if (btnCheckNow) {
      btnCheckNow.addEventListener('click', (e) => {
        e.preventDefault();
        handleManualStatusCheck();
      });
    }

    // Dev only: Chỉ kích hoạt và hiển thị nút giả lập thanh toán trên môi trường development (localhost/127.0.0.1)
    const isDevHost = (typeof window !== 'undefined' && (
      !window.location ||
      !window.location.hostname ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === '0.0.0.0' ||
      window.location.port === '5500' ||
      window.location.port === '8000'
    ));
    if (btnSimulate) {
      if (isDevHost) {
        btnSimulate.style.display = 'inline-flex';
      } else {
        btnSimulate.style.display = 'none';
      }
    }

    if (btnSimulate) {
      btnSimulate.addEventListener('click', (e) => {
        e.preventDefault();
        simulatePaymentSuccess();
      });
    }

    if (btnDone) {
      btnDone.addEventListener('click', (e) => {
        e.preventDefault();
        closeCheckoutModal();
        closePricingView();
      });
    }

    if (btnRetry) {
      btnRetry.addEventListener('click', (e) => {
        e.preventDefault();
        const code = activeCheckoutPlanCode || (currentCycle === 'yearly' ? 'pro_yearly' : 'pro_monthly');
        openCheckoutModal(code);
      });
    }

    const btnApplyPromo = document.getElementById('btnApplyCheckoutPromo');
    const promoInput = document.getElementById('checkoutPromoInput');
    const btnRemovePromo = document.getElementById('btnRemoveCheckoutPromo');

    if (btnApplyPromo) {
      btnApplyPromo.addEventListener('click', (e) => {
        e.preventDefault();
        applyCheckoutPromoCode();
      });
    }

    if (promoInput) {
      promoInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          applyCheckoutPromoCode();
        }
      });
    }

    if (btnRemovePromo) {
      btnRemovePromo.addEventListener('click', (e) => {
        e.preventDefault();
        removeCheckoutPromoCode();
      });
    }

    if (qrImg) {
      qrImg.addEventListener('error', () => {
        qrImg.style.display = 'none';
        const fallback = document.getElementById('checkoutQrFallback');
        if (fallback) fallback.style.display = 'flex';
      });
      qrImg.addEventListener('load', () => {
        qrImg.style.display = 'block';
        const fallback = document.getElementById('checkoutQrFallback');
        if (fallback) fallback.style.display = 'none';
      });
    }

    // 1-Click Copy buttons for bank details
    const copyButtons = [
      document.getElementById('btnCopyCheckoutAccount'),
      document.getElementById('btnCopyCheckoutAmount'),
      document.getElementById('btnCopyCheckoutNote'),
    ];
    copyButtons.forEach((btn) => {
      if (!btn) return;
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const targetId = btn.getAttribute('data-copy-target');
        const targetEl = targetId ? document.getElementById(targetId) : null;
        const rawVal = targetEl ? (targetEl.textContent || '').trim() : '';
        copyBankDetailValue(rawVal, btn);
      });
    });
  }

  function copyBankDetailValue(text, btnEl) {
    if (!text) return;
    const cleanText = text.replace(/\s*đ$/i, '').replace(/\./g, (m) => {
      // If copying amount like "49.000đ", strip dots for bank paste convenience if numeric
      return /^\d+(\.\d{3})+$/.test(text.replace(/\s*đ$/i, '')) ? '' : m;
    });

    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === 'function'
      ) {
        navigator.clipboard.writeText(cleanText).catch(() => {});
      }
    } catch (_e) {}

    if (btnEl) {
      const prevText = btnEl.textContent || t('common_copy', 'Sao chép');
      btnEl.textContent = t('common_copied', 'Đã chép');
      btnEl.classList.add('copied');
      setTimeout(() => {
        btnEl.textContent = prevText === t('common_copied', 'Đã chép') ? t('common_copy', 'Sao chép') : prevText;
        btnEl.classList.remove('copied');
      }, 1600);
    }

    notifyUser(t('toast_copied_detail', `Đã sao chép: ${cleanText}`, { text: cleanText }), 'success');
  }

  function computeEstimatedExpiryDate(durationDays) {
    const days = Number(durationDays) || 30;
    let baseTime = Date.now();
    if (
      mySubscriptionData &&
      mySubscriptionData.active_subscription &&
      mySubscriptionData.active_subscription.expires_at
    ) {
      const existingExp = new Date(
        mySubscriptionData.active_subscription.expires_at
      ).getTime();
      if (!isNaN(existingExp) && existingExp > baseTime) {
        baseTime = existingExp;
      }
    }
    const targetDate = new Date(baseTime + days * 24 * 60 * 60 * 1000);
    return formatShortDate(targetDate.toISOString());
  }

  function setCheckoutViewState(state) {
    const pendingView = document.getElementById('checkoutPendingView');
    const successView = document.getElementById('checkoutSuccessView');
    const expiredView = document.getElementById('checkoutExpiredView');

    if (pendingView) {
      pendingView.style.display = state === 'pending' ? 'flex' : 'none';
    }
    if (successView) {
      successView.style.display = state === 'success' ? 'flex' : 'none';
    }
    if (expiredView) {
      expiredView.style.display = state === 'expired' ? 'flex' : 'none';
    }
  }

  function resolveCheckoutPlanObj(planCode) {
    const code = String(planCode || '').toLowerCase();
    const isUltra = code.startsWith('ultra');
    const isYearly = code.endsWith('yearly');
    const tier = isUltra
      ? ((catalogData && catalogData.ultra_tier) || DEFAULT_CATALOG.ultra_tier)
      : ((catalogData && catalogData.pro_tier) || DEFAULT_CATALOG.pro_tier);
    return {
      isUltra,
      isYearly,
      planObj: isYearly ? tier.yearly : tier.monthly,
    };
  }

  function renderCheckoutOrderSummary(planCode) {
    const { isUltra, isYearly, planObj } = resolveCheckoutPlanObj(planCode);
    const tierCatalog = isUltra
      ? ((catalogData && catalogData.ultra_tier) || DEFAULT_CATALOG.ultra_tier)
      : ((catalogData && catalogData.pro_tier) || DEFAULT_CATALOG.pro_tier);

    const modalTitleEl = document.getElementById('checkoutModalTitle');
    const modalSubtitleEl = document.getElementById('checkoutModalSubtitle');
    const btnCycleMonthly = document.getElementById('btnCheckoutCycleMonthly');
    const btnCycleYearly = document.getElementById('btnCheckoutCycleYearly');
    const cycleMonthlyPriceEl = document.getElementById('checkoutCycleMonthlyPrice');
    const cycleYearlyPriceEl = document.getElementById('checkoutCycleYearlyPrice');
    const cycleYearlyBadgeEl = document.getElementById('checkoutCycleYearlyBadge');
    const unlockedLimitsEl = document.getElementById('checkoutUnlockedLimits');
    const planNameEl = document.getElementById('checkoutPlanName');
    const durationEl = document.getElementById('checkoutDurationDays');
    const expiryPreviewEl = document.getElementById('checkoutExpiryPreview');
    const savingsRowEl = document.getElementById('checkoutSavingsRow');
    const savingsAmountEl = document.getElementById('checkoutSavingsAmount');
    const totalAmountEl = document.getElementById('checkoutTotalAmount');

    if (modalTitleEl) {
      modalTitleEl.textContent = isUltra
        ? t('checkout_modal_title_ultra', 'Nâng Cấp Tài Khoản Ultra VIP')
        : t('checkout_modal_title', 'Nâng Cấp Tài Khoản Pro VIP');
    }
    if (modalSubtitleEl) {
      modalSubtitleEl.textContent = isUltra
        ? t('checkout_modal_subtitle_ultra', 'Mở khóa hạn mức 300 MB mỗi tệp, 1.000 trang OCR chuyên sâu và Trợ lý AI Copilot 50 câu / ngày.')
        : t('checkout_modal_subtitle', 'Mở khóa hạn mức 100 MB mỗi tệp, 300 trang OCR chuyên sâu và Trợ lý AI Copilot 15 câu / ngày.');
    }
    if (cycleMonthlyPriceEl) {
      const mPrice = (tierCatalog && tierCatalog.monthly && tierCatalog.monthly.price_display) || (isUltra ? '99.000đ' : '39.000đ');
      cycleMonthlyPriceEl.textContent = mPrice;
    }
    if (cycleYearlyPriceEl) {
      const yPrice = (tierCatalog && tierCatalog.yearly && tierCatalog.yearly.price_display) || (isUltra ? '900.000đ' : '350.000đ');
      cycleYearlyPriceEl.textContent = yPrice;
    }
    if (cycleYearlyBadgeEl) {
      cycleYearlyBadgeEl.textContent = isUltra
        ? t('pricing_discount_badge_24', '-24%')
        : t('pricing_discount_badge_25', '-25%');
    }
    if (unlockedLimitsEl) {
      unlockedLimitsEl.textContent = isUltra
        ? t('checkout_unlocked_limits_ultra', '300 MB / 1.000 trang')
        : t('checkout_unlocked_limits_pro', '100 MB / 300 trang');
    }

    if (btnCycleMonthly) {
      btnCycleMonthly.classList.toggle('active', !isYearly);
      btnCycleMonthly.setAttribute('data-plan-code', isUltra ? 'ultra_monthly' : 'pro_monthly');
    }
    if (btnCycleYearly) {
      btnCycleYearly.classList.toggle('active', isYearly);
      btnCycleYearly.setAttribute('data-plan-code', isUltra ? 'ultra_yearly' : 'pro_yearly');
    }

    const durationDays = planObj.duration_days || (isYearly ? 365 : 30);
    const amountVnd = planObj.price_vnd || (isUltra ? (isYearly ? 900000 : 99000) : (isYearly ? 350000 : 39000));

    const isEn = isEnLanguage();

    if (planNameEl) {
      const defaultName = isUltra
        ? (isYearly ? t('pricing_ultra_name_yearly', 'Gói Ultra Hàng Năm') : t('pricing_ultra_name_monthly', 'Gói Ultra Hàng Tháng'))
        : (isYearly ? t('pricing_pro_name_yearly', 'Gói Pro Hàng Năm') : t('pricing_pro_name_monthly', 'Gói Pro Hàng Tháng'));
      planNameEl.textContent = isEn ? defaultName : (planObj.name || defaultName);
    }
    if (durationEl) {
      durationEl.textContent = t('checkout_days_format', `${durationDays} ngày`, { days: durationDays });
    }
    if (expiryPreviewEl) {
      expiryPreviewEl.textContent = computeEstimatedExpiryDate(durationDays);
    }
    if (savingsRowEl) {
      if (isYearly) {
        const defaultOrig = isUltra ? 1188000 : 468000;
        const savedVnd = (planObj.original_price_vnd || defaultOrig) - amountVnd;
        const pct = planObj.discount_percent || (isUltra ? 24 : 25);
        if (savingsAmountEl) {
          savingsAmountEl.textContent = t('checkout_savings_format', `-${formatVnd(savedVnd)} (Tiết kiệm ${pct}%)`, {
            amount: formatVnd(savedVnd),
            pct,
          });
        }
        savingsRowEl.style.display = 'flex';
      } else {
        savingsRowEl.style.display = 'none';
      }
    }
    if (totalAmountEl) {
      totalAmountEl.textContent = `${amountVnd.toLocaleString('vi-VN').replace(/,/g, '.')} VNĐ`;
    }

    renderCheckoutPromoSummary(planCode, amountVnd);
  }

  function setCheckoutPromoFeedback(message, type) {
    const feedbackEl = document.getElementById('checkoutPromoFeedback');
    if (!feedbackEl) return;
    if (!message) {
      feedbackEl.textContent = '';
      feedbackEl.style.display = 'none';
      if (feedbackEl.classList) {
        feedbackEl.classList.remove('success', 'error');
      }
      return;
    }
    feedbackEl.textContent = message;
    feedbackEl.style.display = 'block';
    if (feedbackEl.classList) {
      feedbackEl.classList.remove('success', 'error');
      if (type === 'success' || type === 'error') {
        feedbackEl.classList.add(type);
      }
    }
  }

  function renderCheckoutPromoSummary(planCode, baseAmountVnd) {
    const inputRow = document.getElementById('checkoutPromoInputRow');
    const appliedBar = document.getElementById('checkoutPromoAppliedBar');
    const appliedCodeEl = document.getElementById('checkoutPromoAppliedCode');
    const discountRow = document.getElementById('checkoutPromoDiscountRow');
    const discountCodeEl = document.getElementById('checkoutPromoDiscountCode');
    const discountAmtEl = document.getElementById('checkoutPromoDiscountAmount');
    const origTotalEl = document.getElementById('checkoutOriginalTotalAmount');
    const totalAmountEl = document.getElementById('checkoutTotalAmount');

    const hasApplied = Boolean(
      appliedPromoState &&
      appliedPromoState.promo_code &&
      (!appliedPromoState.plan_code || appliedPromoState.plan_code === planCode)
    );

    if (inputRow) {
      inputRow.style.display = hasApplied ? 'none' : 'flex';
    }
    if (appliedBar) {
      appliedBar.style.display = hasApplied ? 'flex' : 'none';
    }
    if (appliedCodeEl) {
      appliedCodeEl.textContent = hasApplied ? appliedPromoState.promo_code : '';
    }

    if (hasApplied) {
      const origVnd = typeof appliedPromoState.original_amount_vnd === 'number'
        ? appliedPromoState.original_amount_vnd
        : baseAmountVnd;
      const discVnd = Math.max(0, Number(appliedPromoState.discount_amount_vnd) || 0);
      const finalVnd = typeof appliedPromoState.final_amount_vnd === 'number'
        ? appliedPromoState.final_amount_vnd
        : Math.max(0, origVnd - discVnd);

      if (discountRow) discountRow.style.display = discVnd > 0 ? 'flex' : 'none';
      if (discountCodeEl) discountCodeEl.textContent = appliedPromoState.promo_code;
      if (discountAmtEl) discountAmtEl.textContent = `-${formatVnd(discVnd)}`;
      if (origTotalEl) {
        if (discVnd > 0) {
          origTotalEl.textContent = `${origVnd.toLocaleString('vi-VN').replace(/,/g, '.')} VNĐ`;
          origTotalEl.style.display = 'inline';
        } else {
          origTotalEl.style.display = 'none';
        }
      }
      if (totalAmountEl) {
        totalAmountEl.textContent = `${finalVnd.toLocaleString('vi-VN').replace(/,/g, '.')} VNĐ`;
      }
    } else {
      if (discountRow) discountRow.style.display = 'none';
      if (discountCodeEl) discountCodeEl.textContent = '';
      if (origTotalEl) origTotalEl.style.display = 'none';
      if (totalAmountEl && typeof baseAmountVnd === 'number') {
        totalAmountEl.textContent = `${baseAmountVnd.toLocaleString('vi-VN').replace(/,/g, '.')} VNĐ`;
      }
    }
  }

  function resetCheckoutPromoState(keepFeedback = false) {
    appliedPromoState = null;
    isValidatingPromo = false;
    const promoInput = document.getElementById('checkoutPromoInput');
    if (promoInput) promoInput.value = '';
    const btnApply = document.getElementById('btnApplyCheckoutPromo');
    if (btnApply) {
      btnApply.disabled = false;
      btnApply.textContent = t('checkout_promo_btn_apply', 'Áp dụng');
    }
    if (!keepFeedback) {
      setCheckoutPromoFeedback('', '');
    }
    const { planObj } = resolveCheckoutPlanObj(activeCheckoutPlanCode);
    renderCheckoutPromoSummary(activeCheckoutPlanCode, planObj.price_vnd || 39000);
  }

  async function applyCheckoutPromoCode(rawCodeInput, opts = {}) {
    if (isValidatingPromo) return null;

    const promoInput = document.getElementById('checkoutPromoInput');
    const rawCode = typeof rawCodeInput === 'string'
      ? rawCodeInput
      : (promoInput ? promoInput.value : '');
    const normalizedCode = String(rawCode || '').trim().toUpperCase();

    if (!normalizedCode) {
      setCheckoutPromoFeedback(
        t('checkout_promo_empty_error', 'Vui lòng nhập mã giảm giá trước khi áp dụng.'),
        'error'
      );
      return null;
    }

    const token = getStoredToken();
    if (!token || typeof fetch !== 'function') {
      setCheckoutPromoFeedback(
        t('checkout_promo_conn_error', 'Không thể kiểm tra mã giảm giá lúc này. Vui lòng thử lại.'),
        'error'
      );
      return null;
    }

    const targetPlan = normalizePlanCodeInput(opts.planCode || activeCheckoutPlanCode);
    const btnApply = document.getElementById('btnApplyCheckoutPromo');
    isValidatingPromo = true;
    if (btnApply) {
      btnApply.disabled = true;
      btnApply.textContent = t('checkout_promo_btn_applying', 'Đang kiểm tra...');
    }

    try {
      const res = await fetch(`${API_BASE_URL}/api/pricing/promo-codes/validate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        body: JSON.stringify({
          plan_code: targetPlan,
          promo_code: normalizedCode,
        }),
      });

      const body = res ? await res.json().catch(() => null) : null;
      if (res && res.ok && body && body.success && body.data) {
        appliedPromoState = body.data;
        if (promoInput) promoInput.value = body.data.promo_code;
        renderCheckoutOrderSummary(targetPlan);
        setCheckoutPromoFeedback(
          t(
            'checkout_promo_applied_msg',
            `Đã áp dụng mã ${body.data.promo_code}: giảm ${formatVnd(body.data.discount_amount_vnd)}.`,
            {
              code: body.data.promo_code,
              amount: formatVnd(body.data.discount_amount_vnd),
            }
          ),
          'success'
        );

        stopCheckoutTimers();
        setCheckoutViewState('pending');
        await initiateSubscriptionTransaction(targetPlan, body.data.promo_code);
        return body.data;
      }

      const errMsg =
        (body && (body.message || body.detail)) ||
        t('checkout_promo_invalid_fallback', 'Mã giảm giá không hợp lệ hoặc không thể áp dụng cho gói này.');
      if (opts.onPlanSwitch) {
        appliedPromoState = null;
        if (promoInput) promoInput.value = '';
        renderCheckoutOrderSummary(targetPlan);
        setCheckoutPromoFeedback(
          t(
            'checkout_promo_plan_switched_removed',
            `Mã ${normalizedCode} không áp dụng cho gói mới nên đã được gỡ bỏ.`,
            { code: normalizedCode }
          ),
          'error'
        );
      } else {
        setCheckoutPromoFeedback(errMsg, 'error');
      }
      return null;
    } catch (_err) {
      setCheckoutPromoFeedback(
        t('checkout_promo_conn_error', 'Không thể kiểm tra mã giảm giá lúc này. Vui lòng thử lại.'),
        'error'
      );
      return null;
    } finally {
      isValidatingPromo = false;
      if (btnApply) {
        btnApply.disabled = false;
        btnApply.textContent = t('checkout_promo_btn_apply', 'Áp dụng');
      }
    }
  }

  async function removeCheckoutPromoCode() {
    const targetPlan = normalizePlanCodeInput(activeCheckoutPlanCode);
    resetCheckoutPromoState(true);
    setCheckoutPromoFeedback(
      t('checkout_promo_removed_msg', 'Đã gỡ mã giảm giá.'),
      'success'
    );
    stopCheckoutTimers();
    setCheckoutViewState('pending');
    const fallbackData = buildFallbackCheckoutData(targetPlan);
    renderTransactionDetails(fallbackData);
    startCountdownTimer(fallbackData.expires_in_seconds);
    await initiateSubscriptionTransaction(targetPlan, null);
  }

  const DEFAULT_VIETQR_PRO_IMAGE = 'assets/images/qr-code-payment.png';
  const DEFAULT_BANK_INFO = {
    bank_name: 'VietinBank (CN Thủ Thiêm - Hội Sở)',
    account_number: '107882760609',
    account_name: 'NGUYEN LE HUY TAM',
  };

  function buildFallbackCheckoutData(planCode) {
    const { isUltra, isYearly, planObj } = resolveCheckoutPlanObj(planCode);
    const amountVnd = planObj.price_vnd || (isUltra ? (isYearly ? 900000 : 99000) : (isYearly ? 350000 : 39000));
    const durationDays = planObj.duration_days || (isYearly ? 365 : 30);
    const txCode = `PDL-SUB-${String(Date.now()).slice(-6)}`;
    const transferNote = txCode.replace(/-/g, ' ');
    const normalizedCode = isUltra
      ? (isYearly ? 'ultra_yearly' : 'ultra_monthly')
      : (isYearly ? 'pro_yearly' : 'pro_monthly');

    return {
      transaction_code: txCode,
      plan_code: normalizedCode,
      plan_name: planObj.name || normalizedCode,
      duration_days: durationDays,
      amount_vnd: amountVnd,
      amount_display: `${amountVnd.toLocaleString('vi-VN').replace(/,/g, '.')} VNĐ`,
      payment_method: 'vietqr',
      payment_status: 'pending',
      qr_code_url: DEFAULT_VIETQR_PRO_IMAGE,
      bank_info: {
        bank_name: DEFAULT_BANK_INFO.bank_name,
        account_number: DEFAULT_BANK_INFO.account_number,
        account_name: DEFAULT_BANK_INFO.account_name,
        transfer_note: transferNote,
      },
      expires_in_seconds: 900,
    };
  }

  function renderTransactionDetails(txData) {
    if (!txData) return;
    currentTransaction = txData;

    const qrImg = document.getElementById('checkoutQrImage');
    const qrFallback = document.getElementById('checkoutQrFallback');
    const bankNameEl = document.getElementById('checkoutBankName');
    const accountNameEl = document.getElementById('checkoutAccountName');
    const accountNumEl = document.getElementById('checkoutAccountNumber');
    const transferAmountEl = document.getElementById('checkoutTransferAmount');
    const transferNoteEl = document.getElementById('checkoutTransferNote');
    const txCodeEl = document.getElementById('checkoutTransactionCode');
    const pollingTextEl = document.getElementById('checkoutPollingStatusText');

    const bank = txData.bank_info || {};
    if (bankNameEl) {
      bankNameEl.textContent = bank.bank_name || DEFAULT_BANK_INFO.bank_name;
    }
    if (accountNameEl) {
      accountNameEl.textContent = bank.account_name || DEFAULT_BANK_INFO.account_name;
    }
    if (accountNumEl) {
      accountNumEl.textContent = bank.account_number || DEFAULT_BANK_INFO.account_number;
    }
    if (transferAmountEl) {
      const displayAmt = typeof txData.amount_vnd === 'number' ? txData.amount_vnd : 39000;
      transferAmountEl.textContent = formatVnd(displayAmt);
    }
    if (txData.promo_code && typeof txData.discount_amount_vnd === 'number' && txData.discount_amount_vnd > 0) {
      appliedPromoState = {
        promo_code: txData.promo_code,
        plan_code: txData.plan_code || activeCheckoutPlanCode,
        original_amount_vnd: typeof txData.original_amount_vnd === 'number' ? txData.original_amount_vnd : txData.amount_vnd + txData.discount_amount_vnd,
        discount_amount_vnd: txData.discount_amount_vnd,
        final_amount_vnd: txData.amount_vnd,
      };
      renderCheckoutPromoSummary(
        txData.plan_code || activeCheckoutPlanCode,
        appliedPromoState.original_amount_vnd
      );
    }
    if (transferNoteEl) {
      transferNoteEl.textContent =
        bank.transfer_note || txData.transaction_code || 'PDL SUB';
    }
    if (txCodeEl) {
      txCodeEl.textContent = txData.transaction_code || '---';
    }
    if (pollingTextEl) {
      pollingTextEl.textContent = t('checkout_polling_text', 'Đang chờ thanh toán từ ngân hàng...');
    }

    if (qrImg) {
      const qrSource =
        txData.qr_code_url && !txData.qr_code_url.includes('img.vietqr.io')
          ? txData.qr_code_url
          : DEFAULT_VIETQR_PRO_IMAGE;
      qrImg.src = qrSource;
      qrImg.style.display = 'block';
      if (qrFallback) qrFallback.style.display = 'none';
    }

    const laser = document.getElementById('checkoutQrLaser');
    if (laser && laser.style) {
      laser.style.animation = 'none';
      if (typeof laser.offsetHeight !== 'undefined') {
        void laser.offsetHeight;
      }
      laser.style.animation = '';
    }
  }

  function formatCountdownSeconds(secs) {
    const safeSecs = Math.max(0, Math.floor(Number(secs) || 0));
    const mins = String(Math.floor(safeSecs / 60)).padStart(2, '0');
    const rem = String(safeSecs % 60).padStart(2, '0');
    return `${mins}:${rem}`;
  }

  function stopCheckoutTimers() {
    if (checkoutPollingTimer) {
      clearInterval(checkoutPollingTimer);
      checkoutPollingTimer = null;
    }
    if (checkoutCountdownInterval) {
      clearInterval(checkoutCountdownInterval);
      checkoutCountdownInterval = null;
    }
  }

  function startCountdownTimer(initialSeconds = 900) {
    if (checkoutCountdownInterval) {
      clearInterval(checkoutCountdownInterval);
      checkoutCountdownInterval = null;
    }

    remainingSeconds = Number(initialSeconds) > 0 ? Number(initialSeconds) : 900;
    const timerEl = document.getElementById('checkoutCountdownTimer');
    if (timerEl) {
      timerEl.textContent = formatCountdownSeconds(remainingSeconds);
    }

    if (typeof setInterval === 'function') {
      checkoutCountdownInterval = setInterval(() => {
        remainingSeconds = Math.max(0, remainingSeconds - 1);
        if (timerEl) {
          timerEl.textContent = formatCountdownSeconds(remainingSeconds);
        }
        if (remainingSeconds <= 0) {
          handlePaymentExpired();
        }
      }, 1000);
    }
  }

  function startTransactionPolling(transactionCode) {
    if (checkoutPollingTimer) {
      clearInterval(checkoutPollingTimer);
      checkoutPollingTimer = null;
    }
    if (!transactionCode || typeof setInterval !== 'function') return;

    checkoutPollingTimer = setInterval(() => {
      pollTransactionStatus(transactionCode, false);
    }, 3500);
  }

  function normalizePlanCodeInput(planCodeInput) {
    const valid = ['pro_monthly', 'pro_yearly', 'ultra_monthly', 'ultra_yearly'];
    const raw = String(planCodeInput || '').toLowerCase();
    if (valid.indexOf(raw) !== -1) return raw;
    return currentCycle === 'yearly' ? 'pro_yearly' : 'pro_monthly';
  }

  async function openCheckoutModal(planCodeInput) {
    if (typeof document !== 'undefined' && document.activeElement) {
      lastCheckoutTrigger = document.activeElement;
    }

    const normalizedCode = normalizePlanCodeInput(planCodeInput);
    activeCheckoutPlanCode = normalizedCode;

    setBillingCycle(normalizedCode.endsWith('yearly') ? 'yearly' : 'monthly');

    const modal = document.getElementById('pricingCheckoutModal');
    if (modal) {
      modal.removeAttribute('hidden');
      modal.setAttribute('aria-hidden', 'false');
      modal.style.display = 'flex';
      const btnClose = document.getElementById('btnCloseCheckoutModal');
      if (btnClose && typeof btnClose.focus === 'function') {
        btnClose.focus();
      }
    }
    if (document && document.body && document.body.style) {
      document.body.style.overflow = 'hidden';
    }

    stopCheckoutTimers();
    setCheckoutViewState('pending');
    resetCheckoutPromoState(false);
    renderCheckoutOrderSummary(normalizedCode);

    // Render immediate preview while requesting backend VietQR payload
    const fallbackData = buildFallbackCheckoutData(normalizedCode);
    renderTransactionDetails(fallbackData);
    startCountdownTimer(fallbackData.expires_in_seconds);

    await initiateSubscriptionTransaction(normalizedCode, null);
  }

  function closeCheckoutModal() {
    stopCheckoutTimers();
    resetCheckoutPromoState(false);
    const modal = document.getElementById('pricingCheckoutModal');
    if (modal) {
      modal.setAttribute('hidden', '');
      modal.setAttribute('aria-hidden', 'true');
      modal.style.display = 'none';
    }
    if (document && document.body && document.body.style) {
      document.body.style.overflow = '';
    }
    if (lastCheckoutTrigger && typeof lastCheckoutTrigger.focus === 'function') {
      try {
        lastCheckoutTrigger.focus();
      } catch (_e) {}
      lastCheckoutTrigger = null;
    }
  }

  async function switchCheckoutPlan(newPlanCode) {
    const targetCode = normalizePlanCodeInput(newPlanCode);
    const prevPromoCode = appliedPromoState && appliedPromoState.promo_code ? appliedPromoState.promo_code : null;
    activeCheckoutPlanCode = targetCode;
    setBillingCycle(targetCode.endsWith('yearly') ? 'yearly' : 'monthly');
    stopCheckoutTimers();
    setCheckoutViewState('pending');

    if (prevPromoCode) {
      appliedPromoState = null;
      renderCheckoutOrderSummary(targetCode);
      const revalidated = await applyCheckoutPromoCode(prevPromoCode, {
        planCode: targetCode,
        onPlanSwitch: true,
      });
      if (revalidated) {
        return;
      }
    } else {
      renderCheckoutOrderSummary(targetCode);
    }

    const fallbackData = buildFallbackCheckoutData(targetCode);
    renderTransactionDetails(fallbackData);
    startCountdownTimer(fallbackData.expires_in_seconds);

    await initiateSubscriptionTransaction(targetCode, null);
  }

  async function initiateSubscriptionTransaction(planCode, promoCodeOverride) {
    const token = getStoredToken();
    if (!token || typeof fetch !== 'function') {
      return currentTransaction;
    }

    const resolvedPromo =
      promoCodeOverride !== undefined
        ? promoCodeOverride
        : (appliedPromoState && appliedPromoState.promo_code ? appliedPromoState.promo_code : null);
    const payload = {
      plan_code: planCode,
      payment_method: 'vietqr',
    };
    if (resolvedPromo) {
      payload.promo_code = resolvedPromo;
    }

    try {
      const res = await fetch(`${API_BASE_URL}/api/pricing/subscribe`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (res && res.ok) {
        const body = await res.json();
        if (body && body.success && body.data) {
          renderTransactionDetails(body.data);
          startCountdownTimer(body.data.expires_in_seconds || 900);
          startTransactionPolling(body.data.transaction_code);
          return body.data;
        }
      }
    } catch (_err) {
      // Offline / local preview fallback already rendered
    }
    return currentTransaction;
  }

  async function pollTransactionStatus(transactionCode, isManualCheck = false) {
    const code =
      transactionCode ||
      (currentTransaction && currentTransaction.transaction_code);
    const token = getStoredToken();
    if (!code || !token || typeof fetch !== 'function') return null;

    try {
      const res = await fetch(
        `${API_BASE_URL}/api/pricing/transactions/${encodeURIComponent(
          code
        )}/status`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
        }
      );

      if (!res || !res.ok) return null;
      const body = await res.json();
      if (body && body.success && body.data) {
        const tx = body.data;
        if (tx.payment_status === 'completed') {
          handlePaymentCompleted(tx);
        } else if (tx.payment_status === 'expired') {
          handlePaymentExpired();
        } else if (isManualCheck) {
          notifyUser(
            t('toast_checkout_pending_check', 'Giao dịch đang chờ ngân hàng xác nhận. Bạn có thể bấm "Giả lập thanh toán thành công" để kiểm thử ngay.'),
            'info'
          );
        }
        return tx;
      }
    } catch (_err) {
      if (isManualCheck) {
        notifyUser(
          t('toast_checkout_server_error', 'Không thể kiểm tra trạng thái từ máy chủ lúc này.'),
          'error'
        );
      }
    }
    return null;
  }

  async function handleManualStatusCheck() {
    if (!currentTransaction) return;
    await pollTransactionStatus(currentTransaction.transaction_code, true);
  }

  async function simulatePaymentSuccess() {
    if (isSimulatingPayment || !currentTransaction) return;
    isSimulatingPayment = true;

    const btnSimulate = document.getElementById('btnSimulatePaymentSuccess');
    const btnSimulateText = document.getElementById('btnSimulatePaymentText');
    if (btnSimulate) btnSimulate.disabled = true;
    if (btnSimulateText) btnSimulateText.textContent = t('checkout_btn_confirming', 'Đang xác nhận...');

    const code = currentTransaction.transaction_code;
    const token = getStoredToken();

    try {
      if (token && typeof fetch === 'function') {
        const res = await fetch(
          `${API_BASE_URL}/api/pricing/transactions/${encodeURIComponent(
            code
          )}/simulate`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: 'application/json',
            },
          }
        );

        if (res && res.ok) {
          const body = await res.json();
          if (body && body.success && body.data) {
            handlePaymentCompleted(body.data);
            return body.data;
          }
        }
      }

      // Fallback simulation when running standalone / offline test
      const isYearly = currentTransaction.plan_code === 'pro_yearly';
      const durationDays = isYearly ? 365 : 30;
      const nowIso = new Date().toISOString();
      const expIso = new Date(
        Date.now() + durationDays * 24 * 60 * 60 * 1000
      ).toISOString();

      const simulatedPayload = {
        transaction_code: code,
        plan_code: currentTransaction.plan_code,
        plan_name: currentTransaction.plan_name,
        amount_vnd: currentTransaction.amount_vnd,
        payment_method: 'test_simulator',
        payment_status: 'completed',
        paid_at: nowIso,
        user_role: 'pro',
        subscription: {
          id: 1,
          user_id: (getStoredUser() && getStoredUser().id) || 1,
          plan_code: currentTransaction.plan_code,
          plan_name: currentTransaction.plan_name,
          billing_cycle: isYearly ? 'yearly' : 'monthly',
          status: 'active',
          started_at: nowIso,
          expires_at: expIso,
          days_remaining: durationDays,
          auto_renew: true,
        },
      };

      handlePaymentCompleted(simulatedPayload);
      return simulatedPayload;
    } finally {
      isSimulatingPayment = false;
      if (btnSimulate) btnSimulate.disabled = false;
      if (btnSimulateText) {
        btnSimulateText.textContent = t('checkout_btn_simulate', 'Giả lập thanh toán thành công');
      }
    }
  }

  function handlePaymentExpired() {
    stopCheckoutTimers();
    if (currentTransaction) {
      currentTransaction.payment_status = 'expired';
    }
    setCheckoutViewState('expired');
  }

  function handlePaymentCompleted(txData) {
    stopCheckoutTimers();
    if (currentTransaction) {
      currentTransaction.payment_status = 'completed';
    }

    const subInfo = txData ? txData.subscription : null;
    const planCode = String(
      (txData && txData.plan_code) ||
      (subInfo && subInfo.plan_code) ||
      (currentTransaction && currentTransaction.plan_code) ||
      ''
    ).trim().toLowerCase();
    const isUltraPlan = planCode.startsWith('ultra');
    const isYearlyPlan =
      planCode.endsWith('_yearly') ||
      (subInfo && String(subInfo.billing_cycle || '').trim().toLowerCase() === 'yearly');

    const rawUpdatedRole =
      txData && txData.user_role
        ? String(txData.user_role).trim().toLowerCase()
        : (isUltraPlan ? 'ultra' : 'pro');

    // 1. Update stored user session & broadcast role upgrade across Header, Sidebar, Account & Upload
    const currentUser = getStoredUser() || {};
    const token = getStoredToken();
    const currentRoleLower = String(currentUser.role || '').trim().toLowerCase();
    const finalRole = currentRoleLower === 'admin' ? 'admin' : rawUpdatedRole;
    const resolvedProfile = resolveSubscriptionProfileByRole(finalRole);
    const upgradedUser = Object.assign({}, currentUser, {
      role: resolvedProfile.role,
    });

    if (
      typeof window !== 'undefined' &&
      window.pdfLinguaAuth &&
      typeof window.pdfLinguaAuth.setStoredSession === 'function' &&
      token
    ) {
      window.pdfLinguaAuth.setStoredSession(token, upgradedUser);
    } else {
      try {
        localStorage.setItem('pdfl_user', JSON.stringify(upgradedUser));
      } catch (_e) {}
      try {
        sessionStorage.setItem('pdfl_user', JSON.stringify(upgradedUser));
      } catch (_e) {}
    }

    if (
      typeof window !== 'undefined' &&
      window.pdfLinguaAuth &&
      typeof window.pdfLinguaAuth.updateHeaderAuthState === 'function'
    ) {
      window.pdfLinguaAuth.updateHeaderAuthState(upgradedUser);
    } else if (
      typeof window !== 'undefined' &&
      typeof window.dispatchEvent === 'function' &&
      typeof CustomEvent === 'function'
    ) {
      window.dispatchEvent(
        new CustomEvent('pdfl:auth-change', { detail: { user: upgradedUser } })
      );
    }

    if (
      typeof window !== 'undefined' &&
      window.pdfLinguaAuth &&
      typeof window.pdfLinguaAuth.renderAccountDetails === 'function'
    ) {
      window.pdfLinguaAuth.renderAccountDetails(upgradedUser);
    }

    // 2. Update subscription banner & CTA states on Pricing page with accurate tier limits
    mySubscriptionData = {
      current_role: resolvedProfile.role,
      is_pro: resolvedProfile.isPro,
      is_ultra: resolvedProfile.isUltra,
      max_file_size_mb: resolvedProfile.maxFileSizeMb,
      max_ocr_pages: resolvedProfile.maxOcrPages,
      active_subscription: subInfo || null,
    };
    renderUserSubscriptionState(upgradedUser, mySubscriptionData);

    // 3. Populate celebration receipt view
    const successTitleEl = document.getElementById('checkoutSuccessTitle');
    const successMsgEl = document.getElementById('checkoutSuccessMessage');
    const doneBtnTextEl = document.getElementById('btnCheckoutDoneText');
    const receiptCodeEl = document.getElementById('checkoutSuccessTxCode');
    const receiptPlanEl = document.getElementById('checkoutSuccessPlanName');
    const receiptAmountEl = document.getElementById('checkoutSuccessAmount');
    const receiptExpEl = document.getElementById('checkoutSuccessExpiresAt');

    if (successTitleEl) {
      successTitleEl.textContent = resolvedProfile.isUltra
        ? t('checkout_success_title_ultra', 'Chúc mừng! Bạn đã nâng cấp lên Gói Ultra VIP')
        : t('checkout_success_title', 'Chúc mừng! Bạn đã nâng cấp lên Gói Pro VIP');
    }
    if (successMsgEl) {
      successMsgEl.textContent = resolvedProfile.isUltra
        ? t('checkout_success_desc_ultra', 'Tài khoản của bạn đã mở khóa toàn bộ đặc quyền xử lý PDF 300 MB, 1.000 trang OCR và Trợ lý AI Copilot 50 câu / ngày.')
        : t('checkout_success_desc', 'Tài khoản của bạn đã mở khóa toàn bộ đặc quyền xử lý PDF 100 MB, 300 trang OCR và Trợ lý AI Copilot 15 câu / ngày.');
    }
    if (doneBtnTextEl) {
      doneBtnTextEl.textContent = resolvedProfile.isUltra
        ? t('checkout_btn_done_ultra', 'Bắt đầu sử dụng đặc quyền Ultra ngay')
        : t('checkout_btn_done', 'Bắt đầu sử dụng đặc quyền Pro ngay');
    }

    const defaultAmountVnd = isUltraPlan
      ? (isYearlyPlan ? 900000 : 99000)
      : (isYearlyPlan ? 350000 : 39000);
    const amountVnd =
      (txData && txData.amount_vnd) ||
      (currentTransaction && currentTransaction.amount_vnd) ||
      defaultAmountVnd;

    if (receiptCodeEl) {
      receiptCodeEl.textContent =
        (txData && txData.transaction_code) ||
        (currentTransaction && currentTransaction.transaction_code) ||
        '---';
    }
    if (receiptPlanEl) {
      receiptPlanEl.textContent =
        (txData && txData.plan_name) ||
        (subInfo && subInfo.plan_name) ||
        (currentTransaction && currentTransaction.plan_name) ||
        (resolvedProfile.isUltra ? 'Gói Ultra VIP' : 'Gói Pro VIP');
    }
    if (receiptAmountEl) {
      receiptAmountEl.textContent = `${Number(amountVnd)
        .toLocaleString('vi-VN')
        .replace(/,/g, '.')} VNĐ`;
    }
    if (receiptExpEl) {
      const expStr =
        subInfo && subInfo.expires_at
          ? formatShortDate(subInfo.expires_at)
          : computeEstimatedExpiryDate(isYearlyPlan ? 365 : 30);
      receiptExpEl.textContent = expStr;
    }

    setCheckoutViewState('success');
    triggerCheckoutConfetti();
    notifyUser(
      resolvedProfile.isUltra
        ? t('toast_checkout_success_ultra', 'Chúc mừng! Tài khoản của bạn đã nâng cấp lên Gói Ultra VIP thành công.')
        : t('toast_checkout_success', 'Chúc mừng! Tài khoản của bạn đã nâng cấp lên Gói Pro VIP thành công.'),
      'success'
    );
  }

  function triggerCheckoutConfetti() {
    const stage = document.getElementById('checkoutConfettiStage');
    if (!stage || typeof document.createElement !== 'function') return;

    stage.innerHTML = '';
    const palette = ['#DC2626', '#F59E0B', '#10B981', '#EF4444', '#3B82F6'];
    const pieceCount = 24;

    for (let i = 0; i < pieceCount; i++) {
      const piece = document.createElement('span');
      piece.className = 'checkout-confetti-piece';
      const leftPct = Math.round(((i * 37) % 92) + 4);
      const delayMs = (i % 6) * 65;
      const color = palette[i % palette.length];
      piece.style.left = `${leftPct}%`;
      piece.style.backgroundColor = color;
      piece.style.animationDelay = `${delayMs}ms`;
      stage.appendChild(piece);
    }
  }

  async function handleCancelSubscription() {
    const token = getStoredToken();
    if (!token || typeof fetch !== 'function') return;

    try {
      const res = await fetch(`${API_BASE_URL}/api/pricing/cancel`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      });
      const body = await res.json();
      if (res.ok && body && body.success) {
        notifyUser(
          body.message || t('toast_cancel_auto_renew_success', 'Đã hủy gia hạn tự động gói dịch vụ Pro thành công.'),
          'success'
        );
        await fetchMySubscription();
      } else {
        notifyUser(
          (body && body.message) || t('toast_cancel_auto_renew_error', 'Không thể hủy gia hạn tự động lúc này.'),
          'error'
        );
      }
    } catch (_err) {
      notifyUser(t('toast_cancel_auto_renew_net_error', 'Lỗi kết nối khi gửi yêu cầu hủy gia hạn.'), 'error');
    }
  }

  function syncPricingSidebarSubmenu(subTab) {
    const group = document.getElementById('sideNavPricingGroup');
    const toggle = document.getElementById('sideNavPricing');
    const subPlans = document.getElementById('sideNavPricingPlans');
    const subBilling = document.getElementById('sideNavPricingBilling');
    const subQuota = document.getElementById('sideNavPricingQuota');

    if (subTab) {
      if (group && group.classList) group.classList.add('is-expanded');
      if (toggle && typeof toggle.setAttribute === 'function') {
        toggle.setAttribute('aria-expanded', 'true');
      }
    } else {
      if (group && group.classList) group.classList.remove('is-expanded');
      if (toggle && typeof toggle.setAttribute === 'function') {
        toggle.setAttribute('aria-expanded', 'false');
      }
    }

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

  function syncHeaderAndSidebarNav(activeKey, activeSubTab) {
    const sideNavPricing = document.getElementById('sideNavPricing');
    const sideNavHome = document.getElementById('sideNavHome');
    const sideNavTranslate = document.getElementById('sideNavTranslate');
    const allSideItems = document.querySelectorAll('.sidebar-nav-item');

    if (allSideItems && allSideItems.length > 0) {
      allSideItems.forEach((item) => item.classList.remove('active'));
    }

    if (activeKey === 'pricing') {
      if (sideNavPricing) sideNavPricing.classList.add('active');
      syncPricingSidebarSubmenu(activeSubTab || billingTab || 'plans');
    } else if (activeKey === 'translate' && sideNavTranslate) {
      sideNavTranslate.classList.add('active');
      syncPricingSidebarSubmenu(null);
    } else if (sideNavHome) {
      sideNavHome.classList.add('active');
      syncPricingSidebarSubmenu(null);
    } else {
      syncPricingSidebarSubmenu(null);
    }

    const topLinks = document.querySelectorAll('.nav-menu .nav-link');
    if (topLinks && topLinks.length > 0) {
      topLinks.forEach((link) => {
        const href = link.getAttribute('href');
        if (activeKey === 'pricing') {
          link.classList.toggle('active', href === '#pricing');
        } else {
          link.classList.toggle('active', href === '#translate');
        }
      });
    }
  }

  function openPricingView(initialCycle, targetTab) {
    if (
      typeof window !== 'undefined' &&
      window.pdfLinguaUploadNavGuard &&
      typeof window.pdfLinguaUploadNavGuard.guardNavigation === 'function' &&
      window.pdfLinguaUploadNavGuard.guardNavigation()
    ) {
      return;
    }
    if (
      typeof window !== 'undefined' &&
      window.pdfLinguaUploadLock &&
      typeof window.pdfLinguaUploadLock.isLocked === 'function' &&
      window.pdfLinguaUploadLock.isLocked()
    ) {
      return;
    }
    if (initialCycle === 'monthly' || initialCycle === 'yearly') {
      setBillingCycle(initialCycle);
    }

    const heroSection = document.getElementById('heroSection');
    const workspaceSection = document.getElementById('workspaceSection');
    const documentsSection = document.getElementById('documentsSection');
    const historySection = document.getElementById('historySection');
    const adminSection = document.getElementById('adminSection');
    const pricingSection = document.getElementById('pricingSection');
    const copilotDrawer = document.getElementById('aiCopilotDrawer');

    if (copilotDrawer) {
      copilotDrawer.style.display = 'none';
      if (copilotDrawer.classList) copilotDrawer.classList.remove('open');
    }
    if (heroSection) heroSection.style.display = 'none';
    if (workspaceSection) workspaceSection.style.display = 'none';
    if (documentsSection) documentsSection.style.display = 'none';
    if (historySection) historySection.style.display = 'none';
    if (adminSection) adminSection.style.display = 'none';
    if (pricingSection) {
      pricingSection.style.display = 'block';
    }

    try {
      if (typeof sessionStorage !== 'undefined' && typeof sessionStorage.removeItem === 'function') {
        sessionStorage.removeItem('pdfl_active_view');
      }
    } catch (_e) {}

    const desiredTab =
      targetTab === 'history' || targetTab === 'quota' ? targetTab : 'plans';
    switchPricingTab(desiredTab);

    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function openBillingHistoryView() {
    openPricingView(undefined, 'history');
  }

  function openQuotaDashboardView() {
    openPricingView(undefined, 'quota');
  }

  function closePricingView() {
    const pricingSection = document.getElementById('pricingSection');
    if (pricingSection) {
      pricingSection.style.display = 'none';
    }
    returnToMainWorkspace();
  }

  function returnToMainWorkspace() {
    const pricingSection = document.getElementById('pricingSection');
    const adminSection = document.getElementById('adminSection');
    const documentsSection = document.getElementById('documentsSection');
    const historySection = document.getElementById('historySection');
    const workspaceSection = document.getElementById('workspaceSection');
    const heroSection = document.getElementById('heroSection');

    if (pricingSection) pricingSection.style.display = 'none';
    if (adminSection) adminSection.style.display = 'none';
    if (documentsSection) documentsSection.style.display = 'none';
    if (historySection) historySection.style.display = 'none';

    const hasLoadedDoc =
      typeof window !== 'undefined' &&
      window.pdfLinguaWorkspace &&
      typeof window.pdfLinguaWorkspace.getCurrentDocData === 'function' &&
      window.pdfLinguaWorkspace.getCurrentDocData() !== null;

    if (hasLoadedDoc && workspaceSection) {
      workspaceSection.style.display = 'block';
      if (heroSection) heroSection.style.display = 'none';
      syncHeaderAndSidebarNav('translate');
    } else {
      if (workspaceSection) workspaceSection.style.display = 'none';
      if (heroSection) heroSection.style.display = 'block';
      syncHeaderAndSidebarNav('home');
    }

    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  // ---------------------------------------------------------------------------
  // Multi-Touchpoint Triggers & Quota Exceeded Upsell Modal
  // ---------------------------------------------------------------------------

  function initMultiTouchpointsAndQuotaModal() {
    const dropzoneLimitText = document.getElementById('dropzoneLimitText');
    const btnAccountUpgradePro = document.getElementById('btnAccountUpgradePro');
    const quotaModal = document.getElementById('quotaExceededModal');
    const btnCloseQuota = document.getElementById('btnCloseQuotaModal');
    const btnQuotaDismiss = document.getElementById('btnQuotaModalDismiss');
    const btnQuotaViewPricing = document.getElementById('btnQuotaModalViewPricing');
    const btnQuotaUpgradeNow = document.getElementById('btnQuotaModalUpgradeNow');

    // Touchpoint 3: Dropzone banner click opens Pricing view for Guest/Free users
    if (dropzoneLimitText) {
      dropzoneLimitText.addEventListener('click', (e) => {
        const user = getStoredUser();
        const role = String(
          (mySubscriptionData && mySubscriptionData.current_role) ||
          (user && user.role ? user.role : 'guest')
        ).trim().toLowerCase();
        if (role === 'pro' || role === 'ultra' || role === 'admin') return;
        if (e && typeof e.stopPropagation === 'function') {
          e.stopPropagation();
        }
        if (e && typeof e.preventDefault === 'function') {
          e.preventDefault();
        }
        openPricingView();
      });
    }

    // Touchpoint 4: Account modal upgrade button next to role badge
    if (btnAccountUpgradePro) {
      btnAccountUpgradePro.addEventListener('click', (e) => {
        e.preventDefault();
        if (
          typeof window !== 'undefined' &&
          window.pdfLinguaAuth &&
          typeof window.pdfLinguaAuth.closeAccountModal === 'function'
        ) {
          window.pdfLinguaAuth.closeAccountModal();
        } else {
          const accountModal = document.getElementById('accountModal');
          if (accountModal) accountModal.setAttribute('hidden', '');
        }
        openPricingView();
      });
    }

    // Touchpoint 5: Quota Exceeded Upsell Modal controls
    if (btnCloseQuota) {
      btnCloseQuota.addEventListener('click', (e) => {
        e.preventDefault();
        closeQuotaExceededModal();
      });
    }

    if (btnQuotaDismiss) {
      btnQuotaDismiss.addEventListener('click', (e) => {
        e.preventDefault();
        closeQuotaExceededModal();
      });
    }

    if (quotaModal) {
      quotaModal.addEventListener('click', (e) => {
        if (e.target === quotaModal) {
          closeQuotaExceededModal();
        }
      });
    }

    if (btnQuotaViewPricing) {
      btnQuotaViewPricing.addEventListener('click', (e) => {
        e.preventDefault();
        closeQuotaExceededModal();
        openPricingView('monthly');
      });
    }

    if (btnQuotaUpgradeNow) {
      btnQuotaUpgradeNow.addEventListener('click', (e) => {
        e.preventDefault();
        closeQuotaExceededModal();
        openPricingView('monthly');
        handleUpgradeProAction();
      });
    }
  }

  function openQuotaExceededModal(reasonMessage) {
    const user = getStoredUser();
    const role = String(
      (mySubscriptionData && mySubscriptionData.current_role) ||
      (user && user.role ? user.role : 'guest')
    ).trim().toLowerCase();

    // Only show upsell modal for Guest / Free tier users
    if (role === 'pro' || role === 'ultra' || role === 'admin') return;

    const modal = document.getElementById('quotaExceededModal');
    const reasonEl = document.getElementById('quotaExceededReason');

    if (reasonEl) {
      reasonEl.textContent = reasonMessage
        ? String(reasonMessage)
        : t('quota_modal_reason', 'Tệp PDF bạn vừa chọn vượt quá giới hạn 20 MB hoặc 100 trang OCR của gói Miễn phí.');
    }

    if (modal) {
      modal.removeAttribute('hidden');
      modal.setAttribute('aria-hidden', 'false');
      modal.style.display = 'flex';
    }
  }

  function closeQuotaExceededModal() {
    const modal = document.getElementById('quotaExceededModal');
    if (modal) {
      modal.setAttribute('hidden', '');
      modal.setAttribute('aria-hidden', 'true');
      modal.style.display = 'none';
    }
  }

  // ── Quota Usage Dashboard & Pro VIP Status UI ────────────────────────

  const DEFAULT_QUOTA_MOCK = {
    pro: {
      account_state: 'pro',
      plan_name: 'Gói Pro Hàng Tháng',
      plan_code: 'pro_monthly',
      days_remaining: 28,
      started_at: '2026-10-20T00:00:00Z',
      expires_at: '2026-11-20T00:00:00Z',
      warning: null,
      ocr: {
        used: 142,
        limit: 500,
        unit: 'trang',
        note: 'Đã dùng 142/500 trang tháng này',
      },
      file_size: {
        used: 100,
        limit: 100,
        unit: 'MB/tệp',
        display_used: '100 MB',
        display_limit: '100 MB',
        note: 'Gấp 5 lần gói Miễn phí (tối đa 100 MB/tệp)',
      },
      ai_copilot: {
        used: 4,
        limit: 15,
        unit: 'câu',
        note: 'Hồi phục 15 câu sau mỗi 24 giờ',
      },
    },
    expiring: {
      account_state: 'expiring',
      plan_name: 'Gói Pro Hàng Tháng',
      plan_code: 'pro_monthly',
      days_remaining: 3,
      started_at: '2026-10-20T00:00:00Z',
      expires_at: '2026-11-20T00:00:00Z',
      warning: {
        level: 'warning',
        title: 'Gói dịch vụ sắp hết hạn',
        description: 'Gói Pro của bạn sẽ hết hạn trong 3 ngày tới. Vui lòng gia hạn để không bị gián đoạn quyền lợi.',
        action_text: 'Gia hạn ngay',
      },
      ocr: {
        used: 410,
        limit: 500,
        unit: 'trang',
        note: 'Đã dùng 410/500 trang tháng này (82%)',
      },
      file_size: {
        used: 100,
        limit: 100,
        unit: 'MB/tệp',
        display_used: '100 MB',
        display_limit: '100 MB',
        note: 'Gấp 5 lần gói Miễn phí (tối đa 100 MB/tệp)',
      },
      ai_copilot: {
        used: 12,
        limit: 15,
        unit: 'câu',
        note: 'Hồi phục 15 câu sau mỗi 24 giờ',
      },
    },
    expired: {
      account_state: 'expired',
      plan_name: 'Gói Pro (Đã hết hạn)',
      plan_code: 'pro_monthly',
      days_remaining: 0,
      started_at: '2026-09-20T00:00:00Z',
      expires_at: '2026-10-20T00:00:00Z',
      warning: {
        level: 'danger',
        title: 'Gói dịch vụ đã hết hạn',
        description: 'Gói Pro của bạn đã hết hạn. Hạn mức đã tạm chuyển về gói Miễn phí. Gia hạn ngay để kích hoạt lại 500 trang OCR và 100 MB.',
        action_text: 'Gia hạn ngay',
      },
      ocr: {
        used: 500,
        limit: 500,
        unit: 'trang',
        note: 'Hạn mức Pro đã hết hạn',
      },
      file_size: {
        used: 20,
        limit: 20,
        unit: 'MB/tệp',
        display_used: '20 MB',
        display_limit: '20 MB',
        note: 'Đang áp dụng hạn mức gói Miễn phí (20 MB/tệp)',
      },
      ai_copilot: {
        used: 0,
        limit: 0,
        unit: 'câu',
        note: 'AI Copilot yêu cầu tài khoản Pro',
      },
    },
    free: {
      account_state: 'free',
      plan_name: 'Gói Miễn Phí',
      plan_code: 'free',
      days_remaining: null,
      started_at: null,
      expires_at: null,
      warning: null,
      ocr: {
        used: 25,
        limit: 100,
        unit: 'trang',
        note: 'Đã dùng 25/100 trang miễn phí',
      },
      file_size: {
        used: 20,
        limit: 20,
        unit: 'MB/tệp',
        display_used: '20 MB',
        display_limit: '20 MB',
        note: 'Hạn mức tối đa 20 MB/tệp cho gói Miễn phí',
      },
      ai_copilot: {
        used: 0,
        limit: 0,
        unit: 'câu',
        note: 'Nâng cấp lên Pro để mở khóa AI Copilot 15 câu/ngày',
      },
    },
  };

  let currentQuotaStateKey = 'pro';
  let currentQuotaData = JSON.parse(JSON.stringify(DEFAULT_QUOTA_MOCK.pro));
  let isQuotaDashboardInitialized = false;

  function calculateQuotaPercent(usedVal, limitVal) {
    const used = Number(usedVal);
    const limit = Number(limitVal);
    if (isNaN(used) || isNaN(limit) || !isFinite(used) || !isFinite(limit)) {
      return 0;
    }
    if (limit <= 0) {
      return 0;
    }
    const ratio = (used / limit) * 100;
    if (isNaN(ratio) || !isFinite(ratio)) {
      return 0;
    }
    return Math.min(100, Math.max(0, Math.round(ratio)));
  }

  function applyQuotaThresholdStyles(percent, fillEl, pillEl, badgeEl, ctaWrapEl, isZeroLimit) {
    if (fillEl && fillEl.classList) {
      fillEl.classList.remove('quota-fill-warning', 'quota-fill-danger');
    }
    if (pillEl && pillEl.classList) {
      pillEl.classList.remove('quota-pill-warning', 'quota-pill-danger', 'quota-pill-active');
    }

    if (isZeroLimit) {
      if (badgeEl) badgeEl.style.display = 'none';
      if (ctaWrapEl) ctaWrapEl.style.display = 'none';
      return;
    }

    if (percent > 90) {
      if (fillEl && fillEl.classList) fillEl.classList.add('quota-fill-danger');
      if (pillEl && pillEl.classList) pillEl.classList.add('quota-pill-danger');
      if (badgeEl) {
        badgeEl.style.display = 'inline-flex';
        badgeEl.textContent = percent >= 100
          ? t('quota_threshold_reached', 'Đã đạt giới hạn')
          : t('quota_threshold_almost_out', 'Sắp hết hạn mức');
        badgeEl.className = 'quota-threshold-badge badge-threshold-danger';
      }
      if (ctaWrapEl) {
        ctaWrapEl.style.display = 'flex';
      }
    } else if (percent >= 70) {
      if (fillEl && fillEl.classList) fillEl.classList.add('quota-fill-warning');
      if (pillEl && pillEl.classList) pillEl.classList.add('quota-pill-warning');
      if (badgeEl) {
        badgeEl.style.display = 'inline-flex';
        badgeEl.textContent = t('quota_threshold_near_limit', 'Sắp đạt hạn mức');
        badgeEl.className = 'quota-threshold-badge badge-threshold-warning';
      }
      if (ctaWrapEl) {
        ctaWrapEl.style.display = 'none';
      }
    } else {
      if (pillEl && pillEl.classList) pillEl.classList.add('quota-pill-active');
      if (badgeEl) {
        badgeEl.style.display = 'none';
      }
      if (ctaWrapEl) {
        ctaWrapEl.style.display = 'none';
      }
    }
  }

  function updateQuotaRingStroke(percent, ringFillEl, isZeroLimit) {
    if (!ringFillEl) return;
    const radius = 28;
    const circumference = 2 * Math.PI * radius; // ~175.929
    const validPercent = isZeroLimit ? 0 : Math.min(100, Math.max(0, Number(percent) || 0));
    const offset = circumference * (1 - validPercent / 100);

    if (ringFillEl.style) {
      ringFillEl.style.strokeDashoffset = String(offset);
    }
    if (typeof ringFillEl.setAttribute === 'function') {
      ringFillEl.setAttribute('stroke-dashoffset', String(offset));
    }
    if (ringFillEl.classList) {
      ringFillEl.classList.remove('ring-fill-warning', 'ring-fill-danger');
      if (validPercent > 90) {
        ringFillEl.classList.add('ring-fill-danger');
      } else if (validPercent >= 70) {
        ringFillEl.classList.add('ring-fill-warning');
      }
    }
  }

  function renderQuotaUsageDashboard(stateOrData, overrides) {
    let targetData;
    if (typeof stateOrData === 'string' && DEFAULT_QUOTA_MOCK[stateOrData]) {
      currentQuotaStateKey = stateOrData;
      targetData = JSON.parse(JSON.stringify(DEFAULT_QUOTA_MOCK[stateOrData]));
    } else if (stateOrData && typeof stateOrData === 'object') {
      currentQuotaStateKey = stateOrData.account_state || 'pro';
      targetData = JSON.parse(JSON.stringify(stateOrData));
    } else {
      currentQuotaStateKey = 'pro';
      targetData = JSON.parse(JSON.stringify(DEFAULT_QUOTA_MOCK.pro));
    }

    if (overrides && typeof overrides === 'object') {
      targetData = Object.assign({}, targetData, overrides);
      if (overrides.ocr && targetData.ocr) {
        targetData.ocr = Object.assign({}, targetData.ocr, overrides.ocr);
      }
      if (overrides.file_size && targetData.file_size) {
        targetData.file_size = Object.assign({}, targetData.file_size, overrides.file_size);
      }
      if (overrides.ai_copilot && targetData.ai_copilot) {
        targetData.ai_copilot = Object.assign({}, targetData.ai_copilot, overrides.ai_copilot);
      }
    }

    currentQuotaData = targetData;

    const quotaDashboardCard = document.getElementById('quotaDashboardCard');
    if (quotaDashboardCard) {
      quotaDashboardCard.style.display = 'flex';
    }
    const quotaGuestState = document.getElementById('quotaGuestState');
    if (quotaGuestState) {
      quotaGuestState.style.display = 'none';
    }

    // 1. Warning Banner
    const quotaWarningBanner = document.getElementById('quotaWarningBanner');
    const quotaWarningTitle = document.getElementById('quotaWarningTitle');
    const quotaWarningDesc = document.getElementById('quotaWarningDesc');
    const btnQuotaWarningRenew = document.getElementById('btnQuotaWarningRenew');

    if (quotaWarningBanner) {
      if (targetData.warning) {
        quotaWarningBanner.style.display = 'flex';
        if (targetData.warning.level === 'danger') {
          if (quotaWarningBanner.classList) quotaWarningBanner.classList.add('banner-danger');
        } else {
          if (quotaWarningBanner.classList) quotaWarningBanner.classList.remove('banner-danger');
        }
        if (quotaWarningTitle) {
          quotaWarningTitle.textContent = targetData.warning.title || '';
        }
        if (quotaWarningDesc) {
          quotaWarningDesc.textContent = targetData.warning.description || '';
        }
        if (btnQuotaWarningRenew) {
          btnQuotaWarningRenew.textContent = targetData.warning.action_text || 'Gia hạn ngay';
        }
      } else {
        quotaWarningBanner.style.display = 'none';
        if (quotaWarningBanner.classList) quotaWarningBanner.classList.remove('banner-danger');
      }
    }

    // 2. Header Rows (Pro vs Free)
    const quotaProHeader = document.getElementById('quotaProHeader');
    const quotaFreeHeader = document.getElementById('quotaFreeHeader');
    const badgeProVip = document.getElementById('badgeProVip');
    const quotaPlanName = document.getElementById('quotaPlanName');
    const quotaDaysRemainingBadge = document.getElementById('quotaDaysRemainingBadge');
    const quotaStartedAt = document.getElementById('quotaStartedAt');
    const quotaExpiresAt = document.getElementById('quotaExpiresAt');

    if (targetData.account_state === 'free') {
      if (quotaProHeader) quotaProHeader.style.display = 'none';
      if (quotaFreeHeader) quotaFreeHeader.style.display = 'flex';
    } else {
      if (quotaFreeHeader) quotaFreeHeader.style.display = 'none';
      if (quotaProHeader) quotaProHeader.style.display = 'flex';

      if (badgeProVip) {
        const isUltra = String(targetData.current_role || '').toLowerCase() === 'ultra' || String(targetData.plan_code || '').toLowerCase().startsWith('ultra');
        if (badgeProVip.classList) {
          badgeProVip.classList.toggle('badge-ultra-vip', isUltra);
          badgeProVip.classList.toggle('badge-pro-vip', !isUltra);
        }
        badgeProVip.innerHTML = isUltra
          ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M12 2L20.66 7V17L12 22L3.34 17V7L12 2ZM12 6.5L13.6 10.4L17.5 12L13.6 13.6L12 17.5L10.4 13.6L6.5 12L10.4 10.4L12 6.5Z"></path></svg><span>ULTRA VIP</span>'
          : `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5 2L4.5 13.5H11.5L10.5 22L19.5 10.5H12.5L13.5 2Z"></path></svg><span data-i18n="quota_badge_pro_vip">${t('quota_badge_pro_vip', 'PRO VIP')}</span>`;
      }

      if (quotaPlanName) {
        quotaPlanName.textContent = targetData.plan_name || 'Gói Pro Hàng Tháng';
      }
      if (quotaStartedAt) {
        quotaStartedAt.textContent = formatShortDate(targetData.started_at);
      }
      if (quotaExpiresAt) {
        quotaExpiresAt.textContent = formatShortDate(targetData.expires_at);
      }
      if (quotaDaysRemainingBadge) {
        if (quotaDaysRemainingBadge.classList) {
          quotaDaysRemainingBadge.classList.remove('pill-expiring', 'pill-expired');
        }
        const remaining = targetData.days_remaining;
        if (typeof remaining === 'number') {
          if (remaining <= 0) {
            quotaDaysRemainingBadge.textContent = t('quota_pill_expired', 'Đã hết hạn');
            if (quotaDaysRemainingBadge.classList) quotaDaysRemainingBadge.classList.add('pill-expired');
          } else if (remaining <= 3) {
            quotaDaysRemainingBadge.textContent = t('quota_pill_remaining_days', `Còn ${remaining} ngày`, { days: remaining });
            if (quotaDaysRemainingBadge.classList) quotaDaysRemainingBadge.classList.add('pill-expiring');
          } else {
            quotaDaysRemainingBadge.textContent = t('quota_pill_remaining_days', `Còn ${remaining} ngày`, { days: remaining });
          }
        } else {
          quotaDaysRemainingBadge.textContent = t('quota_pill_active', 'Đang kích hoạt');
        }
      }
    }

    // 3. Quota Meter 1: OCR Pages
    const quotaOcrPercent = document.getElementById('quotaOcrPercent');
    const quotaOcrUsed = document.getElementById('quotaOcrUsed');
    const quotaOcrLimit = document.getElementById('quotaOcrLimit');
    const quotaOcrProgressFill = document.getElementById('quotaOcrProgressFill');
    const quotaOcrNote = document.getElementById('quotaOcrNote');
    const quotaOcrThresholdBadge = document.getElementById('quotaOcrThresholdBadge');
    const quotaOcrCtaWrap = document.getElementById('quotaOcrCtaWrap');

    const rawOcrUsed = targetData.ocr ? targetData.ocr.used : 0;
    const rawOcrLimit = targetData.ocr ? targetData.ocr.limit : 500;
    const ocrUsed = (isNaN(Number(rawOcrUsed)) || !isFinite(Number(rawOcrUsed)) || Number(rawOcrUsed) < 0) ? 0 : Number(rawOcrUsed);
    const ocrLimit = (isNaN(Number(rawOcrLimit)) || !isFinite(Number(rawOcrLimit)) || Number(rawOcrLimit) < 0) ? 0 : Number(rawOcrLimit);
    const ocrPercent = calculateQuotaPercent(ocrUsed, ocrLimit);

    if (quotaOcrUsed) quotaOcrUsed.textContent = String(ocrUsed);
    if (quotaOcrLimit) quotaOcrLimit.textContent = String(ocrLimit);
    if (quotaOcrPercent) quotaOcrPercent.textContent = `${ocrPercent}%`;
    if (quotaOcrProgressFill) {
      quotaOcrProgressFill.style.width = `${ocrPercent}%`;
      if (typeof quotaOcrProgressFill.setAttribute === 'function') {
        quotaOcrProgressFill.setAttribute('aria-valuenow', String(ocrPercent));
      }
    }
    applyQuotaThresholdStyles(ocrPercent, quotaOcrProgressFill, quotaOcrPercent, quotaOcrThresholdBadge, quotaOcrCtaWrap, ocrLimit <= 0);
    const quotaOcrRingFill = document.getElementById('quotaOcrRingFill');
    const quotaOcrRingProgress = document.getElementById('quotaOcrRingProgress');
    if (quotaOcrRingProgress && typeof quotaOcrRingProgress.setAttribute === 'function') {
      quotaOcrRingProgress.setAttribute('aria-valuenow', String(ocrPercent));
    }
    updateQuotaRingStroke(ocrPercent, quotaOcrRingFill, ocrLimit <= 0);
    if (quotaOcrNote && targetData.ocr && targetData.ocr.note) {
      quotaOcrNote.textContent = targetData.ocr.note;
    }

    // 4. Quota Meter 2: File Size
    const quotaFileSizePercent = document.getElementById('quotaFileSizePercent');
    const quotaFileSizeUsed = document.getElementById('quotaFileSizeUsed');
    const quotaFileSizeProgressFill = document.getElementById('quotaFileSizeProgressFill');
    const quotaFileSizeNote = document.getElementById('quotaFileSizeNote');
    const quotaFileSizeThresholdBadge = document.getElementById('quotaFileSizeThresholdBadge');

    const rawFileUsed = targetData.file_size ? targetData.file_size.used : 100;
    const rawFileLimit = targetData.file_size ? targetData.file_size.limit : 100;
    const fileUsed = (isNaN(Number(rawFileUsed)) || !isFinite(Number(rawFileUsed)) || Number(rawFileUsed) < 0) ? 0 : Number(rawFileUsed);
    const fileLimit = (isNaN(Number(rawFileLimit)) || !isFinite(Number(rawFileLimit)) || Number(rawFileLimit) < 0) ? 0 : Number(rawFileLimit);
    const filePercent = calculateQuotaPercent(fileLimit, 100);

    if (quotaFileSizeUsed) {
      quotaFileSizeUsed.textContent = (targetData.file_size && targetData.file_size.display_used)
        ? targetData.file_size.display_used
        : `${fileUsed} MB`;
    }
    if (quotaFileSizePercent) {
      quotaFileSizePercent.textContent = (targetData.file_size && targetData.file_size.display_limit)
        ? targetData.file_size.display_limit
        : `${fileLimit} MB`;
    }
    if (quotaFileSizeProgressFill) {
      quotaFileSizeProgressFill.style.width = `${filePercent}%`;
      if (typeof quotaFileSizeProgressFill.setAttribute === 'function') {
        quotaFileSizeProgressFill.setAttribute('aria-valuenow', String(filePercent));
      }
    }
    if (quotaFileSizeNote && targetData.file_size && targetData.file_size.note) {
      quotaFileSizeNote.textContent = targetData.file_size.note;
    }
    if (quotaFileSizeThresholdBadge) {
      quotaFileSizeThresholdBadge.style.display = 'none';
    }

    // 5. Quota Meter 3: AI Copilot
    const quotaCopilotPercent = document.getElementById('quotaCopilotPercent');
    const quotaCopilotUsed = document.getElementById('quotaCopilotUsed');
    const quotaCopilotLimit = document.getElementById('quotaCopilotLimit');
    const quotaCopilotProgressFill = document.getElementById('quotaCopilotProgressFill');
    const quotaCopilotNote = document.getElementById('quotaCopilotNote');
    const quotaCopilotThresholdBadge = document.getElementById('quotaCopilotThresholdBadge');
    const quotaCopilotCtaWrap = document.getElementById('quotaCopilotCtaWrap');

    const rawCopilotUsed = targetData.ai_copilot ? targetData.ai_copilot.used : 0;
    const rawCopilotLimit = targetData.ai_copilot ? targetData.ai_copilot.limit : 0;
    const copilotUsed = (isNaN(Number(rawCopilotUsed)) || !isFinite(Number(rawCopilotUsed)) || Number(rawCopilotUsed) < 0) ? 0 : Number(rawCopilotUsed);
    const copilotLimit = (isNaN(Number(rawCopilotLimit)) || !isFinite(Number(rawCopilotLimit)) || Number(rawCopilotLimit) < 0) ? 0 : Number(rawCopilotLimit);
    const copilotPercent = calculateQuotaPercent(copilotUsed, copilotLimit);

    if (quotaCopilotUsed) quotaCopilotUsed.textContent = String(copilotUsed);
    if (quotaCopilotLimit) quotaCopilotLimit.textContent = String(copilotLimit);
    if (quotaCopilotPercent) quotaCopilotPercent.textContent = `${copilotPercent}%`;
    if (quotaCopilotProgressFill) {
      quotaCopilotProgressFill.style.width = `${copilotPercent}%`;
      if (typeof quotaCopilotProgressFill.setAttribute === 'function') {
        quotaCopilotProgressFill.setAttribute('aria-valuenow', String(copilotPercent));
      }
    }
    applyQuotaThresholdStyles(copilotPercent, quotaCopilotProgressFill, quotaCopilotPercent, quotaCopilotThresholdBadge, quotaCopilotCtaWrap, copilotLimit <= 0);
    const quotaCopilotRingFill = document.getElementById('quotaCopilotRingFill');
    const quotaCopilotRingProgress = document.getElementById('quotaCopilotRingProgress');
    if (quotaCopilotRingProgress && typeof quotaCopilotRingProgress.setAttribute === 'function') {
      quotaCopilotRingProgress.setAttribute('aria-valuenow', String(copilotPercent));
    }
    updateQuotaRingStroke(copilotPercent, quotaCopilotRingFill, copilotLimit <= 0);
    if (quotaCopilotNote && targetData.ai_copilot && targetData.ai_copilot.note) {
      quotaCopilotNote.textContent = targetData.ai_copilot.note;
    }
  }

  function initQuotaUsageDashboard() {
    if (isQuotaDashboardInitialized) return;
    isQuotaDashboardInitialized = true;

    const btnQuotaRenew = document.getElementById('btnQuotaRenew');
    const btnQuotaUpgradeYearly = document.getElementById('btnQuotaUpgradeYearly');
    const btnQuotaUpgradeFreeCta = document.getElementById('btnQuotaUpgradeFreeCta');
    const btnQuotaWarningRenew = document.getElementById('btnQuotaWarningRenew');

    if (btnQuotaRenew) {
      btnQuotaRenew.addEventListener('click', (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        openCheckoutModal(currentCycle === 'yearly' ? 'pro_yearly' : 'pro_monthly');
      });
    }

    if (btnQuotaUpgradeYearly) {
      btnQuotaUpgradeYearly.addEventListener('click', (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        openCheckoutModal('pro_yearly');
      });
    }

    if (btnQuotaUpgradeFreeCta) {
      btnQuotaUpgradeFreeCta.addEventListener('click', (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        openCheckoutModal(currentCycle === 'yearly' ? 'pro_yearly' : 'pro_monthly');
      });
    }

    if (btnQuotaWarningRenew) {
      btnQuotaWarningRenew.addEventListener('click', (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        openCheckoutModal(currentCycle === 'yearly' ? 'pro_yearly' : 'pro_monthly');
      });
    }

    const btnQuotaOcrCta = document.getElementById('btnQuotaOcrCta');
    const btnQuotaCopilotCta = document.getElementById('btnQuotaCopilotCta');

    if (btnQuotaOcrCta) {
      btnQuotaOcrCta.addEventListener('click', (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        openCheckoutModal(currentCycle === 'yearly' ? 'pro_yearly' : 'pro_monthly');
      });
    }

    if (btnQuotaCopilotCta) {
      btnQuotaCopilotCta.addEventListener('click', (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        openCheckoutModal(currentCycle === 'yearly' ? 'pro_yearly' : 'pro_monthly');
      });
    }
  }

  // ── User Billing Transaction History & Invoice API Integration ───────

  let billingTab = 'plans';
  let billingStatusFilter = 'all';
  let billingCurrentPage = 1;
  const billingPageSize = 10;
  let billingTotalCount = 0;
  let billingTotalPages = 1;
  let billingTransactions = [];
  let billingLoading = false;
  let billingRequestId = 0;
  let currentInvoiceRequestId = 0;
  let currentInvoiceTransaction = null;
  let lastActiveElementBeforeInvoiceModal = null;

  function initBillingHistory() {
    const btnBackToPlans = document.getElementById('btnPricingBackToPlans');
    const btnQuotaGuestLogin = document.getElementById('btnQuotaGuestLogin');
    const btnQuotaGuestViewPlans = document.getElementById('btnQuotaGuestViewPlans');
    const statusSelect = document.getElementById('billingStatusFilter');
    const btnPrev = document.getElementById('btnBillingPrevPage');
    const btnNext = document.getElementById('btnBillingNextPage');
    const btnRetry = document.getElementById('btnRetryBillingHistory');

    if (btnBackToPlans) {
      btnBackToPlans.addEventListener('click', (e) => {
        e.preventDefault();
        switchPricingTab('plans');
      });
    }

    if (btnQuotaGuestLogin) {
      btnQuotaGuestLogin.addEventListener('click', (e) => {
        e.preventDefault();
        if (
          typeof window !== 'undefined' &&
          window.pdfLinguaAuth &&
          typeof window.pdfLinguaAuth.openLoginModal === 'function'
        ) {
          window.pdfLinguaAuth.openLoginModal();
        } else {
          const btnLogin = document.getElementById('btnLogin');
          if (btnLogin && typeof btnLogin.click === 'function') {
            btnLogin.click();
          }
        }
      });
    }

    if (btnQuotaGuestViewPlans) {
      btnQuotaGuestViewPlans.addEventListener('click', (e) => {
        e.preventDefault();
        switchPricingTab('plans');
      });
    }

    if (statusSelect) {
      statusSelect.addEventListener('change', (e) => {
        filterBillingHistory(e.target.value);
      });
    }

    if (btnPrev) {
      btnPrev.addEventListener('click', (e) => {
        e.preventDefault();
        if (billingCurrentPage > 1 && !billingLoading) {
          goToBillingHistoryPage(billingCurrentPage - 1);
        }
      });
    }

    if (btnNext) {
      btnNext.addEventListener('click', (e) => {
        e.preventDefault();
        if (billingCurrentPage < billingTotalPages && !billingLoading) {
          goToBillingHistoryPage(billingCurrentPage + 1);
        }
      });
    }

    if (btnRetry) {
      btnRetry.addEventListener('click', (e) => {
        e.preventDefault();
        fetchBillingHistory(billingCurrentPage, billingStatusFilter);
      });
    }
  }

  function switchPricingTab(tab) {
    if (tab === 'history') {
      billingTab = 'history';
    } else if (tab === 'quota') {
      billingTab = 'quota';
    } else {
      billingTab = 'plans';
    }

    const plansContainer = document.getElementById('pricingPlansContainer');
    const historyContainer = document.getElementById('billingHistoryContainer');
    const quotaContainer = document.getElementById('quotaDashboardContainer');
    const mainTitle = document.getElementById('pricingMainTitle');
    const mainSubtitle = document.getElementById('pricingMainSubtitle');
    const btnBackToPlans = document.getElementById('btnPricingBackToPlans');

    if (plansContainer) {
      plansContainer.style.display = billingTab === 'plans' ? 'block' : 'none';
    }

    if (historyContainer) {
      historyContainer.style.display = billingTab === 'history' ? 'block' : 'none';
    }

    if (quotaContainer) {
      quotaContainer.style.display = billingTab === 'quota' ? 'block' : 'none';
    }

    if (mainTitle && mainSubtitle) {
      if (billingTab === 'history') {
        mainTitle.textContent = t('pricing_history_title', 'Lịch sử thanh toán & Hóa đơn');
        mainSubtitle.textContent = t(
          'pricing_history_subtitle',
          'Theo dõi tất cả giao dịch nạp tiền, nâng cấp gói Pro và kiểm tra trạng thái thanh toán, biên lai hóa đơn điện tử.'
        );
      } else if (billingTab === 'quota') {
        mainTitle.textContent = t('pricing_quota_dashboard_title', 'Quản lý gói & Hạn mức');
        mainSubtitle.textContent = t(
          'pricing_quota_dashboard_subtitle',
          'Theo dõi trạng thái gói Pro VIP, thời hạn hiệu lực, gia hạn gói cước và giám sát hạn mức OCR, dung lượng tệp PDF, Trợ lý AI Copilot.'
        );
      } else {
        mainTitle.textContent = t('pricing_section_title', 'Bảng giá gói dịch vụ');
        mainSubtitle.textContent = t(
          'pricing_section_subtitle',
          'Khám phá sức mạnh xử lý tài liệu PDF dung lượng lớn cùng Trợ lý AI chuyên sâu. Chọn chu kỳ phù hợp nhất với nhu cầu học tập và nghiên cứu của bạn.'
        );
      }
    }

    if (btnBackToPlans) {
      btnBackToPlans.style.display = 'none';
    }

    const pricingSection = document.getElementById('pricingSection');
    if (pricingSection && pricingSection.style.display !== 'none') {
      syncHeaderAndSidebarNav('pricing', billingTab);
    }

    if (billingTab === 'history') {
      return fetchBillingHistory(1, billingStatusFilter);
    } else if (billingTab === 'quota' || billingTab === 'plans') {
      if (getStoredToken()) {
        fetchMySubscription();
      } else {
        const quotaDashboardCard = document.getElementById('quotaDashboardCard');
        const quotaGuestState = document.getElementById('quotaGuestState');
        if (quotaDashboardCard) quotaDashboardCard.style.display = 'none';
        if (quotaGuestState) quotaGuestState.style.display = 'flex';
      }
    }
  }

  function filterBillingHistory(status) {
    billingStatusFilter = (status || 'all').toLowerCase();
    billingCurrentPage = 1;
    return fetchBillingHistory(billingCurrentPage, billingStatusFilter);
  }

  function goToBillingHistoryPage(page) {
    const targetPage = Math.max(1, Math.min(page, billingTotalPages || 1));
    if (targetPage === billingCurrentPage && billingTransactions.length > 0) return Promise.resolve();
    billingCurrentPage = targetPage;
    return fetchBillingHistory(billingCurrentPage, billingStatusFilter);
  }

  function formatDisplayDate(dateStr) {
    if (!dateStr) return '-';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      const hours = String(d.getHours()).padStart(2, '0');
      const minutes = String(d.getMinutes()).padStart(2, '0');
      return `${hours}:${minutes} ${day}/${month}/${year}`;
    } catch (_e) {
      return dateStr;
    }
  }

  function renderStatusBadge(status) {
    const s = String(status || '').toLowerCase();
    switch (s) {
      case 'completed':
        return `<span class="billing-status-badge status-badge-completed"><span class="billing-status-dot"></span>${escapeHtml(t('billing_status_completed', 'Hoàn tất'))}</span>`;
      case 'pending':
        return `<span class="billing-status-badge status-badge-pending"><span class="billing-status-dot"></span>${escapeHtml(t('billing_status_pending', 'Đang xử lý'))}</span>`;
      case 'failed':
        return `<span class="billing-status-badge status-badge-failed"><span class="billing-status-dot"></span>${escapeHtml(t('billing_status_failed', 'Thất bại'))}</span>`;
      case 'expired':
        return `<span class="billing-status-badge status-badge-expired"><span class="billing-status-dot"></span>${escapeHtml(t('billing_status_expired', 'Hết hạn'))}</span>`;
      default:
        return `<span class="billing-status-badge status-badge-expired"><span class="billing-status-dot"></span>${escapeHtml(status)}</span>`;
    }
  }

  async function fetchBillingHistory(page = 1, status = 'all') {
    const reqId = ++billingRequestId;
    billingLoading = true;
    billingCurrentPage = Math.max(1, page);
    billingStatusFilter = (status || 'all').toLowerCase();

    const tbody = document.getElementById('billingHistoryTableBody');
    const tableWrap = document.querySelector('.billing-table-responsive');
    const emptyState = document.getElementById('billingHistoryEmptyState');
    const loadingState = document.getElementById('billingHistoryLoadingState');
    const errorState = document.getElementById('billingHistoryErrorState');
    const countChip = document.getElementById('billingHistoryCountChip');
    const paginationFooter = document.getElementById('billingPaginationFooter');
    const statusSelect = document.getElementById('billingStatusFilter');

    if (statusSelect && statusSelect.value !== billingStatusFilter) {
      statusSelect.value = billingStatusFilter;
    }

    if (emptyState) emptyState.style.display = 'none';
    if (errorState) errorState.style.display = 'none';
    if (tableWrap) tableWrap.style.display = 'none';
    if (paginationFooter) paginationFooter.style.display = 'none';
    if (loadingState) loadingState.style.display = 'flex';

    const token = getStoredToken();
    if (!token) {
      if (loadingState) loadingState.style.display = 'none';
      if (errorState) {
        errorState.style.display = 'flex';
        const msgEl = document.getElementById('billingHistoryErrorMessage');
        if (msgEl) {
          msgEl.textContent = 'Vui lòng đăng nhập để xem lịch sử giao dịch thanh toán.';
        }
      }
      if (countChip) countChip.textContent = '0 giao dịch';
      billingLoading = false;
      return;
    }

    try {
      let url = `${API_BASE_URL}/api/pricing/billing/history?page=${billingCurrentPage}&page_size=${billingPageSize}`;
      if (billingStatusFilter && billingStatusFilter !== 'all') {
        url += `&status=${encodeURIComponent(billingStatusFilter)}`;
      }

      const res = await fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      });

      if (reqId !== billingRequestId) return;

      if (res.status === 401) {
        if (loadingState) loadingState.style.display = 'none';
        if (errorState) {
          errorState.style.display = 'flex';
          const msgEl = document.getElementById('billingHistoryErrorMessage');
          if (msgEl) {
            msgEl.textContent = 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
          }
        }
        notifyUser('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', 'error');
        if (typeof window !== 'undefined' && window.pdfLinguaAuth && typeof window.pdfLinguaAuth.openLoginModal === 'function') {
          window.pdfLinguaAuth.openLoginModal();
        }
        billingLoading = false;
        return;
      }

      if (!res.ok) {
        let errMsg = 'Không thể tải lịch sử giao dịch từ máy chủ.';
        try {
          const errBody = await res.json();
          if (errBody && errBody.detail) {
            errMsg = typeof errBody.detail === 'string' ? errBody.detail : JSON.stringify(errBody.detail);
          } else if (errBody && errBody.message) {
            errMsg = errBody.message;
          }
        } catch (_e) {}

        if (loadingState) loadingState.style.display = 'none';
        if (errorState) {
          errorState.style.display = 'flex';
          const msgEl = document.getElementById('billingHistoryErrorMessage');
          if (msgEl) msgEl.textContent = errMsg;
        }
        notifyUser(errMsg, 'error');
        billingLoading = false;
        return;
      }

      const body = await res.json();
      if (reqId !== billingRequestId) return;

      if (body && body.success && body.data) {
        const data = body.data;
        billingTransactions = Array.isArray(data.items) ? data.items : [];
        billingTotalCount = typeof data.total_count === 'number' ? data.total_count : billingTransactions.length;
        billingTotalPages = Math.max(1, typeof data.total_pages === 'number' ? data.total_pages : 1);
        billingCurrentPage = typeof data.page === 'number' ? data.page : billingCurrentPage;

        renderBillingHistoryData();
      } else {
        throw new Error('Dữ liệu trả về không hợp lệ.');
      }
    } catch (_err) {
      if (reqId !== billingRequestId) return;
      if (loadingState) loadingState.style.display = 'none';
      const errMsg =
        _err && _err.message && _err.message !== 'Failed to fetch'
          ? _err.message
          : 'Lỗi kết nối mạng đến máy chủ. Vui lòng thử lại.';
      if (errorState) {
        errorState.style.display = 'flex';
        const msgEl = document.getElementById('billingHistoryErrorMessage');
        if (msgEl) {
          msgEl.textContent = errMsg;
        }
      }
      notifyUser(errMsg, 'error');
    } finally {
      if (reqId === billingRequestId) {
        billingLoading = false;
      }
    }
  }

  function renderBillingHistoryData() {
    const tbody = document.getElementById('billingHistoryTableBody');
    const tableWrap = document.querySelector('.billing-table-responsive');
    const emptyState = document.getElementById('billingHistoryEmptyState');
    const loadingState = document.getElementById('billingHistoryLoadingState');
    const errorState = document.getElementById('billingHistoryErrorState');
    const countChip = document.getElementById('billingHistoryCountChip');
    const paginationFooter = document.getElementById('billingPaginationFooter');
    const paginationInfo = document.getElementById('billingPaginationInfo');
    const pageNumbersContainer = document.getElementById('billingPageNumbers');
    const btnPrev = document.getElementById('btnBillingPrevPage');
    const btnNext = document.getElementById('btnBillingNextPage');

    if (loadingState) loadingState.style.display = 'none';
    if (errorState) errorState.style.display = 'none';

    if (countChip) {
      countChip.textContent = t('billing_history_count_chip', `${billingTotalCount} giao dịch`, { count: billingTotalCount });
    }

    if (billingTotalCount === 0 || billingTransactions.length === 0) {
      if (tableWrap) tableWrap.style.display = 'none';
      if (paginationFooter) paginationFooter.style.display = 'none';
      if (emptyState) emptyState.style.display = 'flex';
      if (tbody) tbody.innerHTML = '';
      return;
    }

    if (emptyState) emptyState.style.display = 'none';
    if (tableWrap) tableWrap.style.display = 'block';
    if (paginationFooter) paginationFooter.style.display = 'flex';

    const startIndex = (billingCurrentPage - 1) * billingPageSize;

    if (tbody) {
      tbody.innerHTML = billingTransactions
        .map((tx, idx) => {
          const stt = startIndex + idx + 1;
          const displayDate = formatDisplayDate(tx.paid_at || tx.created_at);
          const methodDisplay =
            tx.payment_method === 'vietqr' ? 'VietQR Napas247' : (tx.payment_method || 'VietQR');
          const cycleLabel =
            tx.billing_cycle === 'yearly'
              ? t('billing_cycle_yearly', 'Chu kỳ 1 năm (365 ngày)')
              : t('billing_cycle_monthly', 'Chu kỳ 1 tháng (30 ngày)');

          return `
            <tr>
              <td class="billing-cell-stt font-mono">${stt}</td>
              <td class="billing-td-code"><span class="billing-cell-code font-mono">${escapeHtml(tx.transaction_code)}</span></td>
              <td>
                <span class="billing-cell-plan">${escapeHtml(tx.plan_name)}</span>
                <span class="billing-cell-cycle">${cycleLabel}</span>
              </td>
              <td class="billing-cell-date font-mono">${displayDate}</td>
              <td class="billing-cell-amount font-mono text-right">${escapeHtml(tx.amount_display)}</td>
              <td class="billing-cell-method">${escapeHtml(methodDisplay)}</td>
              <td>${renderStatusBadge(tx.payment_status)}</td>
              <td class="text-center">
                <button type="button" class="btn-view-invoice" data-tx="${escapeHtml(tx.transaction_code)}" title="${escapeHtml(t('billing_title_view_invoice', 'Xem hóa đơn điện tử'))}">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                    <polyline points="14 2 14 8 20 8"></polyline>
                    <line x1="16" y1="13" x2="8" y2="13"></line>
                    <line x1="16" y1="17" x2="8" y2="17"></line>
                  </svg>
                  <span>${escapeHtml(t('billing_btn_view_invoice', 'Xem hóa đơn'))}</span>
                </button>
              </td>
            </tr>
          `;
        })
        .join('');

      const viewInvoiceButtons = tbody.querySelectorAll('.btn-view-invoice');
      viewInvoiceButtons.forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          const txCode = btn.getAttribute('data-tx');
          handleViewInvoiceClick(txCode);
        });
      });
    }

    if (paginationInfo) {
      const fromItem = startIndex + 1;
      const toItem = Math.min(startIndex + billingTransactions.length, billingTotalCount);
      paginationInfo.textContent = t('billing_pagination_info', `Hiển thị ${fromItem} - ${toItem} / ${billingTotalCount} giao dịch`, {
        from: fromItem,
        to: toItem,
        total: billingTotalCount,
      });
    }

    if (btnPrev) {
      btnPrev.disabled = billingCurrentPage <= 1;
    }

    if (btnNext) {
      btnNext.disabled = billingCurrentPage >= billingTotalPages;
    }

    if (pageNumbersContainer) {
      let pageButtonsHtml = '';
      for (let p = 1; p <= billingTotalPages; p++) {
        if (p === billingCurrentPage) {
          pageButtonsHtml += `<span class="pagination-current-page font-mono">${p}</span>`;
        } else {
          pageButtonsHtml += `<button type="button" class="btn-pagination font-mono" data-page="${p}">${p}</button>`;
        }
      }
      pageNumbersContainer.innerHTML = pageButtonsHtml;

      const numberButtons = pageNumbersContainer.querySelectorAll('.btn-pagination');
      numberButtons.forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          const page = parseInt(btn.getAttribute('data-page'), 10);
          if (!isNaN(page)) {
            goToBillingHistoryPage(page);
          }
        });
      });
    }
  }

  function initInvoiceModal() {
    const modal = document.getElementById('billingInvoiceModal');
    const btnClose = document.getElementById('btnCloseInvoiceModal');
    const btnCloseFooter = document.getElementById('btnInvoiceModalCloseFooter');
    const btnPrint = document.getElementById('btnPrintInvoice');
    const btnDownload = document.getElementById('btnDownloadInvoice');

    if (btnClose) {
      btnClose.addEventListener('click', (e) => {
        e.preventDefault();
        closeInvoiceModal();
      });
    }

    if (btnCloseFooter) {
      btnCloseFooter.addEventListener('click', (e) => {
        e.preventDefault();
        closeInvoiceModal();
      });
    }

    if (btnPrint) {
      btnPrint.addEventListener('click', (e) => {
        e.preventDefault();
        printInvoiceReceipt();
      });
    }

    if (btnDownload) {
      btnDownload.addEventListener('click', (e) => {
        e.preventDefault();
        downloadInvoiceReceipt();
      });
    }

    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) {
          closeInvoiceModal();
        }
      });
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' || e.key === 'Esc') {
          if (modal && !modal.hasAttribute('hidden') && modal.style.display !== 'none') {
            closeInvoiceModal();
          }
        }
      });
    }
  }

  async function openInvoiceModal(transactionCode) {
    if (!transactionCode) return null;

    const modal = document.getElementById('billingInvoiceModal');
    if (!modal) return null;

    const loadingState = document.getElementById('invoiceModalLoadingState');
    const printableArea = document.getElementById('invoicePrintableArea');
    const btnPrint = document.getElementById('btnPrintInvoice');
    const btnDownload = document.getElementById('btnDownloadInvoice');
    const statusBadge = document.getElementById('invoiceStatusBadge');
    const statusText = document.getElementById('invoiceStatusText');
    const invoiceNumberEl = document.getElementById('invoiceNumber');
    const invoiceTxCodeEl = document.getElementById('invoiceTxCode');
    const buyerNameEl = document.getElementById('invoiceBuyerName');
    const buyerEmailEl = document.getElementById('invoiceBuyerEmail');
    const paymentMethodEl = document.getElementById('invoicePaymentMethod');
    const planNameEl = document.getElementById('invoicePlanName');
    const cycleDurationEl = document.getElementById('invoiceCycleDuration');
    const createdAtEl = document.getElementById('invoiceCreatedAt');
    const paidAtEl = document.getElementById('invoicePaidAt');
    const itemDescEl = document.getElementById('invoiceItemDesc');
    const itemSubEl = document.getElementById('invoiceItemSub');
    const itemCycleEl = document.getElementById('invoiceItemCycle');
    const itemPriceEl = document.getElementById('invoiceItemPrice');
    const itemTaxRateEl = document.getElementById('invoiceItemTaxRate');
    const itemAmountEl = document.getElementById('invoiceItemAmount');
    const subtotalEl = document.getElementById('invoiceSubtotal');
    const taxAmountEl = document.getElementById('invoiceTaxAmount');
    const totalAmountEl = document.getElementById('invoiceTotalAmount');
    const paymentNoteEl = document.getElementById('invoicePaymentNote');
    const qrWrap = document.getElementById('invoiceQrWrap');
    const qrImage = document.getElementById('invoiceQrImage');

    // 1. Reset stale data immediately so previous invoice is never visible
    currentInvoiceTransaction = null;
    if (invoiceNumberEl) invoiceNumberEl.textContent = '...';
    if (invoiceTxCodeEl) invoiceTxCodeEl.textContent = `Mã GD: ${transactionCode}`;
    if (statusText) statusText.textContent = 'Đang tải...';
    if (statusBadge) statusBadge.className = 'billing-status-badge status-badge-pending';
    if (buyerNameEl) buyerNameEl.textContent = '...';
    if (buyerEmailEl) buyerEmailEl.textContent = '...';
    if (paymentMethodEl) paymentMethodEl.textContent = '...';
    if (planNameEl) planNameEl.textContent = '...';
    if (cycleDurationEl) cycleDurationEl.textContent = '...';
    if (createdAtEl) createdAtEl.textContent = '...';
    if (paidAtEl) paidAtEl.textContent = '...';
    if (itemDescEl) itemDescEl.textContent = '...';
    if (itemSubEl) itemSubEl.textContent = '...';
    if (itemCycleEl) itemCycleEl.textContent = '...';
    if (itemPriceEl) itemPriceEl.textContent = '...';
    if (itemTaxRateEl) itemTaxRateEl.textContent = '0% (VAT)';
    if (itemAmountEl) itemAmountEl.textContent = '...';
    if (subtotalEl) subtotalEl.textContent = '...';
    if (taxAmountEl) taxAmountEl.textContent = '0 VNĐ';
    if (totalAmountEl) totalAmountEl.textContent = '...';
    if (paymentNoteEl) paymentNoteEl.textContent = '...';
    if (qrWrap) qrWrap.style.display = 'none';
    if (qrImage) qrImage.src = '';

    // 2. Show modal with loading state
    if (loadingState) loadingState.style.display = 'flex';
    if (printableArea) printableArea.style.display = 'none';
    if (btnPrint) btnPrint.disabled = true;
    if (btnDownload) btnDownload.disabled = true;

    modal.removeAttribute('hidden');
    modal.setAttribute('aria-hidden', 'false');
    modal.style.display = 'flex';

    if (typeof document !== 'undefined') {
      if (document.activeElement) {
        lastActiveElementBeforeInvoiceModal = document.activeElement;
      }
      if (document.body) {
        document.body.style.overflow = 'hidden';
      }
    }

    const closeBtn = document.getElementById('btnCloseInvoiceModal');
    if (closeBtn && typeof closeBtn.focus === 'function') {
      try {
        closeBtn.focus();
      } catch (_e) {}
    }

    const token = getStoredToken();
    if (!token) {
      closeInvoiceModal();
      notifyUser('Vui lòng đăng nhập để xem chi tiết hóa đơn.', 'warning');
      if (typeof window !== 'undefined' && window.pdfLinguaAuth && typeof window.pdfLinguaAuth.openLoginModal === 'function') {
        window.pdfLinguaAuth.openLoginModal();
      }
      return null;
    }

    const reqId = ++currentInvoiceRequestId;

    try {
      const url = `${API_BASE_URL}/api/pricing/billing/invoices/${encodeURIComponent(transactionCode)}`;
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      });

      if (reqId !== currentInvoiceRequestId) return null;

      if (res.status === 401) {
        closeInvoiceModal();
        notifyUser('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', 'error');
        if (typeof window !== 'undefined' && window.pdfLinguaAuth && typeof window.pdfLinguaAuth.openLoginModal === 'function') {
          window.pdfLinguaAuth.openLoginModal();
        }
        return null;
      }

      if (res.status === 403) {
        closeInvoiceModal();
        notifyUser('Bạn không có quyền truy cập hóa đơn giao dịch này (403 Forbidden).', 'error');
        return null;
      }

      if (res.status === 404) {
        closeInvoiceModal();
        notifyUser('Không tìm thấy thông tin hóa đơn cho giao dịch này (404 Not Found).', 'error');
        return null;
      }

      if (!res.ok) {
        closeInvoiceModal();
        notifyUser('Không thể tải chi tiết hóa đơn từ máy chủ.', 'error');
        return null;
      }

      const body = await res.json();
      if (reqId !== currentInvoiceRequestId) return null;

      if (body && body.success && body.data) {
        const tx = body.data;
        currentInvoiceTransaction = tx;

        const invoiceNum = tx.invoice_number || `INV-${tx.transaction_code}`;
        const status = String(tx.payment_status || 'completed').toLowerCase();

        if (invoiceNumberEl) invoiceNumberEl.textContent = invoiceNum;
        if (invoiceTxCodeEl) invoiceTxCodeEl.textContent = `Mã GD: ${tx.transaction_code}`;

        if (statusBadge) {
          statusBadge.className = `billing-status-badge status-badge-${status}`;
        }
        if (statusText) {
          switch (status) {
            case 'completed':
              statusText.textContent = 'Hoàn tất';
              break;
            case 'pending':
              statusText.textContent = 'Đang xử lý';
              break;
            case 'failed':
              statusText.textContent = 'Thất bại';
              break;
            case 'expired':
              statusText.textContent = 'Hết hạn';
              break;
            default:
              statusText.textContent = tx.payment_status;
          }
        }

        if (buyerNameEl) buyerNameEl.textContent = tx.buyer_name || 'Khách hàng PDF-Lingua';
        if (buyerEmailEl) buyerEmailEl.textContent = tx.buyer_email || 'Chưa cung cấp';
        if (paymentMethodEl) {
          paymentMethodEl.textContent =
            tx.payment_method === 'vietqr' ? 'VietQR Napas247' : (tx.payment_method || 'VietQR Napas247');
        }

        if (planNameEl) planNameEl.textContent = tx.plan_name || 'Gói Dịch Vụ Pro';
        if (cycleDurationEl) {
          cycleDurationEl.textContent =
            tx.billing_cycle === 'yearly' ? 'Theo năm (365 ngày)' : 'Theo tháng (30 ngày)';
        }

        if (createdAtEl) createdAtEl.textContent = formatDisplayDate(tx.issued_at || tx.created_at);
        if (paidAtEl) {
          paidAtEl.textContent = tx.paid_at
            ? formatDisplayDate(tx.paid_at)
            : (status === 'completed' ? formatDisplayDate(tx.issued_at || tx.created_at) : 'Chưa thanh toán');
        }

        if (itemDescEl) {
          const isUltraTx = String(tx.plan_code || '').trim().toLowerCase().startsWith('ultra');
          if (isUltraTx) {
            itemDescEl.textContent =
              tx.billing_cycle === 'yearly'
                ? 'Đặc quyền Gói Ultra Hàng Năm (300 MB / 1.000 trang OCR / AI Copilot 50 câu/ngày)'
                : 'Đặc quyền Gói Ultra Hàng Tháng (300 MB / 1.000 trang OCR / AI Copilot 50 câu/ngày)';
          } else {
            itemDescEl.textContent =
              tx.billing_cycle === 'yearly'
                ? 'Đặc quyền Gói Pro Hàng Năm (100 MB / 300 trang OCR / AI Copilot)'
                : 'Đặc quyền Gói Pro Hàng Tháng (100 MB / 300 trang OCR / AI Copilot)';
          }
        }
        if (itemSubEl) {
          itemSubEl.textContent = `Mã gói: ${tx.plan_code || 'pro'}`;
        }
        if (itemCycleEl) {
          itemCycleEl.textContent = tx.duration_days
            ? `${tx.duration_days} ngày`
            : (tx.billing_cycle === 'yearly' ? '365 ngày' : '30 ngày');
        }
        if (itemPriceEl) itemPriceEl.textContent = tx.amount_display;
        if (itemTaxRateEl) itemTaxRateEl.textContent = `${tx.tax_rate_percent !== undefined ? tx.tax_rate_percent : 0}% (VAT)`;
        if (itemAmountEl) itemAmountEl.textContent = tx.total_amount_display || tx.amount_display;

        if (subtotalEl) subtotalEl.textContent = tx.amount_display;
        if (taxAmountEl) {
          const taxAmt = typeof tx.tax_amount_vnd === 'number' ? tx.tax_amount_vnd : 0;
          taxAmountEl.textContent = `${taxAmt.toLocaleString('vi-VN').replace(/,/g, '.')} VNĐ`;
        }
        if (totalAmountEl) totalAmountEl.textContent = tx.total_amount_display || tx.amount_display;

        if (paymentNoteEl) {
          paymentNoteEl.textContent = tx.payment_note || 'Tự động đối soát hệ thống';
        }

        if (qrWrap && qrImage) {
          if (tx.qr_code_url) {
            qrImage.src = tx.qr_code_url;
            qrWrap.style.display = 'flex';
          } else {
            qrImage.src = '';
            qrWrap.style.display = 'none';
          }
        }

        if (loadingState) loadingState.style.display = 'none';
        if (printableArea) printableArea.style.display = 'flex';
        if (btnPrint) btnPrint.disabled = false;
        if (btnDownload) btnDownload.disabled = false;

        if (typeof document !== 'undefined') {
          const event = new CustomEvent('pdfl:view-invoice', {
            detail: {
              transactionCode: tx.transaction_code,
              transaction: tx,
            },
          });
          document.dispatchEvent(event);
        }

        return tx;
      } else {
        throw new Error('Dữ liệu chi tiết hóa đơn không hợp lệ.');
      }
    } catch (_err) {
      if (reqId !== currentInvoiceRequestId) return null;
      closeInvoiceModal();
      const errMsg =
        _err && _err.message && _err.message !== 'Failed to fetch'
          ? _err.message
          : 'Lỗi kết nối khi tải chi tiết hóa đơn. Vui lòng thử lại.';
      notifyUser(errMsg, 'error');
      return null;
    }
  }

  function closeInvoiceModal() {
    const modal = document.getElementById('billingInvoiceModal');
    if (modal) {
      modal.setAttribute('hidden', '');
      modal.setAttribute('aria-hidden', 'true');
      modal.style.display = 'none';
    }
    if (typeof document !== 'undefined' && document.body) {
      document.body.style.overflow = '';
    }
    if (lastActiveElementBeforeInvoiceModal && typeof lastActiveElementBeforeInvoiceModal.focus === 'function') {
      try {
        lastActiveElementBeforeInvoiceModal.focus();
      } catch (_e) {}
      lastActiveElementBeforeInvoiceModal = null;
    }
  }

  function printInvoiceReceipt() {
    const loadingState = document.getElementById('invoiceModalLoadingState');
    if (loadingState && loadingState.style.display !== 'none') {
      notifyUser('Đang tải chi tiết hóa đơn, vui lòng chờ trong giây lát.', 'warning');
      return;
    }
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    } else {
      notifyUser('Trình duyệt không hỗ trợ in ấn trực tiếp.', 'warning');
    }
  }

  function generateReceiptHtml(tx) {
    const displayDate = formatDisplayDate(tx.paid_at || tx.issued_at || tx.created_at);
    const cycleLabel = tx.billing_cycle === 'yearly' ? 'Theo năm (365 ngày)' : 'Theo tháng (30 ngày)';
    const isUltraTx = String(tx.plan_code || '').trim().toLowerCase().startsWith('ultra');
    const itemDesc = isUltraTx
      ? (tx.billing_cycle === 'yearly'
          ? 'Đặc quyền Gói Ultra Hàng Năm (300 MB / 1.000 trang OCR / AI Copilot 50 câu/ngày)'
          : 'Đặc quyền Gói Ultra Hàng Tháng (300 MB / 1.000 trang OCR / AI Copilot 50 câu/ngày)')
      : (tx.billing_cycle === 'yearly'
          ? 'Đặc quyền Gói Pro Hàng Năm (100 MB / 300 trang OCR / AI Copilot)'
          : 'Đặc quyền Gói Pro Hàng Tháng (100 MB / 300 trang OCR / AI Copilot)');
    const methodDisplay =
      tx.payment_method === 'vietqr' ? 'VietQR Napas247' : (tx.payment_method || 'VietQR Napas247');
    const noteDisplay = tx.payment_note || 'Tự động đối soát hệ thống';
    const invoiceNumber = tx.invoice_number || `INV-${tx.transaction_code}`;

    return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Hóa đơn thanh toán - ${escapeHtml(invoiceNumber)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 40px 20px; }
  .receipt-box { max-width: 680px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 36px; box-shadow: 0 4px 16px rgba(0,0,0,0.06); }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e2e8f0; padding-bottom: 24px; margin-bottom: 24px; }
  .logo { font-size: 24px; font-weight: 800; color: #0f172a; }
  .logo span { background: #2563eb; color: #fff; padding: 2px 6px; border-radius: 4px; }
  .subtitle { font-size: 13px; color: #64748b; margin-top: 4px; }
  .inv-num { text-align: right; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
  .inv-num-label { font-size: 11px; font-weight: 700; color: #64748b; letter-spacing: 0.05em; }
  .inv-num-val { font-size: 18px; font-weight: 700; color: #0f172a; margin-top: 2px; }
  .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 24px; }
  .meta-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; }
  .meta-title { font-size: 11px; font-weight: 700; color: #475569; text-transform: uppercase; margin-bottom: 12px; letter-spacing: 0.05em; }
  .meta-row { display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 8px; }
  .meta-label { color: #64748b; }
  .meta-val { font-weight: 600; color: #0f172a; text-align: right; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 13px; }
  th { text-align: left; padding: 10px 12px; background: #f1f5f9; color: #475569; font-size: 11px; text-transform: uppercase; }
  td { padding: 12px; border-bottom: 1px solid #e2e8f0; }
  .text-right { text-align: right; }
  .text-center { text-align: center; }
  .totals { margin-top: 16px; border-top: 1px solid #e2e8f0; padding-top: 12px; }
  .tot-row { display: flex; justify-content: space-between; font-size: 13px; padding: 4px 0; }
  .tot-row.grand { font-size: 16px; font-weight: 800; color: #2563eb; border-top: 2px solid #e2e8f0; padding-top: 10px; margin-top: 6px; }
  .reconcile { background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px; padding: 14px; margin-top: 24px; font-size: 12px; }
  .footer { margin-top: 32px; text-align: center; font-size: 11px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 16px; }
  @media print {
    body { background: #fff; padding: 0; }
    .receipt-box { border: none; box-shadow: none; padding: 0; }
  }
</style>
</head>
<body>
<div class="receipt-box">
  <div class="header">
    <div>
      <div class="logo"><span>PDF</span>-Lingua</div>
      <div class="subtitle">Nền tảng OCR & Dịch thuật PDF Song Ngữ Chuyên Sâu</div>
    </div>
    <div class="inv-num">
      <div class="inv-num-label">SỐ HÓA ĐƠN</div>
      <div class="inv-num-val">${escapeHtml(invoiceNumber)}</div>
      <div style="font-size: 12px; color: #64748b; margin-top: 2px;">Mã GD: ${escapeHtml(tx.transaction_code)}</div>
    </div>
  </div>
  <div class="meta-grid">
    <div class="meta-card">
      <div class="meta-title">Thông tin khách hàng</div>
      <div class="meta-row"><span class="meta-label">Người mua:</span><span class="meta-val">${escapeHtml(tx.buyer_name || 'Khách hàng')}</span></div>
      <div class="meta-row"><span class="meta-label">Email:</span><span class="meta-val">${escapeHtml(tx.buyer_email || 'Chưa cung cấp')}</span></div>
      <div class="meta-row"><span class="meta-label">Phương thức:</span><span class="meta-val">${escapeHtml(methodDisplay)}</span></div>
    </div>
    <div class="meta-card">
      <div class="meta-title">Chi tiết dịch vụ</div>
      <div class="meta-row"><span class="meta-label">Gói đăng ký:</span><span class="meta-val">${escapeHtml(tx.plan_name)}</span></div>
      <div class="meta-row"><span class="meta-label">Chu kỳ:</span><span class="meta-val">${escapeHtml(cycleLabel)}</span></div>
      <div class="meta-row"><span class="meta-label">Thời điểm thanh toán:</span><span class="meta-val">${escapeHtml(displayDate)}</span></div>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Mô tả khoản mục</th>
        <th class="text-center">Thời hạn</th>
        <th class="text-right">Đơn giá</th>
        <th class="text-right">Thuế suất</th>
        <th class="text-right">Thành tiền</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>${escapeHtml(itemDesc)}</strong><br><small style="color: #64748b;">Mã gói: ${escapeHtml(tx.plan_code || 'pro')}</small></td>
        <td class="text-center">${tx.duration_days ? `${tx.duration_days} ngày` : cycleLabel}</td>
        <td class="text-right">${escapeHtml(tx.amount_display)}</td>
        <td class="text-right">${tx.tax_rate_percent !== undefined ? tx.tax_rate_percent : 0}% (VAT)</td>
        <td class="text-right"><strong>${escapeHtml(tx.total_amount_display || tx.amount_display)}</strong></td>
      </tr>
    </tbody>
  </table>
  <div class="totals">
    <div class="tot-row"><span>Tạm tính:</span><span>${escapeHtml(tx.original_amount_display || tx.amount_display)}</span></div>
    ${tx.promo_code && tx.discount_amount_vnd > 0 ? `<div class="tot-row" style="color: #047857;"><span>Mã giảm giá (${escapeHtml(tx.promo_code)}):</span><span>-${escapeHtml(tx.discount_amount_display || formatVnd(tx.discount_amount_vnd))}</span></div>` : ''}
    <div class="tot-row"><span>Thuế GTGT (0%):</span><span>0 VNĐ</span></div>
    <div class="tot-row grand"><span>Tổng thanh toán:</span><span>${escapeHtml(tx.total_amount_display || tx.amount_display)}</span></div>
  </div>
  <div class="reconcile">
    <strong>NỘI DUNG CHUYỂN KHOẢN ĐỐI SOÁT:</strong> <code style="font-weight: 700; color: #2563eb;">${escapeHtml(noteDisplay)}</code>
    <div style="margin-top: 4px; color: #64748b;">Giao dịch điện tử được bảo vệ và tự động đối soát qua Napas247 / VietQR.</div>
  </div>
  <div class="footer">
    <p>Hóa đơn điện tử khởi tạo tự động từ hệ thống PDF-Lingua. Miễn thuế GTGT theo Thông tư 219/2013/TT-BTC.</p>
    <p>Hỗ trợ khách hàng: support@pdf-lingua.vn</p>
  </div>
</div>
</body>
</html>`;
  }

  function downloadInvoiceReceipt() {
    const loadingState = document.getElementById('invoiceModalLoadingState');
    if (loadingState && loadingState.style.display !== 'none') {
      notifyUser('Đang tải chi tiết hóa đơn, vui lòng chờ trong giây lát.', 'warning');
      return;
    }

    if (!currentInvoiceTransaction) {
      notifyUser('Không có thông tin giao dịch để tải biên lai.', 'warning');
      return;
    }

    const tx = currentInvoiceTransaction;
    const htmlContent = generateReceiptHtml(tx);
    const invoiceNumber = tx.invoice_number || `INV-${tx.transaction_code}`;
    const filename = `Bien-lai-${invoiceNumber}.html`;

    try {
      if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        if (typeof document !== 'undefined' && document.body) {
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        }
        URL.revokeObjectURL(url);
      }
      notifyUser(`Đã tải xuống biên lai hóa đơn ${invoiceNumber}`, 'success');
    } catch (_err) {
      notifyUser('Không thể tải biên lai trên trình duyệt này.', 'error');
    }
  }

  function handleViewInvoiceClick(transactionCode) {
    if (!transactionCode) return Promise.resolve(null);
    return openInvoiceModal(transactionCode);
  }

  if (typeof window !== 'undefined') {
    window.PDFLinguaCheckout = {
      openCheckout: openCheckoutModal,
      closeCheckout: closeCheckoutModal,
      switchCheckoutPlan,
      applyCheckoutPromoCode,
      removeCheckoutPromoCode,
      getAppliedPromoState: () => (appliedPromoState ? { ...appliedPromoState } : null),
      pollTransactionStatus,
      simulatePaymentSuccess,
      handlePaymentCompleted,
      handlePaymentExpired,
      triggerCheckoutConfetti,
      getCurrentTransaction: () => currentTransaction,
      getRemainingSeconds: () => remainingSeconds,
    };

    window.PDFLinguaPricing = {
      openPricingView,
      openBillingHistoryView,
      openQuotaDashboardView,
      closePricingView,
      setBillingCycle,
      getBillingCycle: () => currentCycle,
      getCatalogData: () => catalogData,
      fetchPricingCatalog,
      fetchMySubscription,
      handleUpgradeProAction,
      handleCancelSubscription,
      openCheckoutModal,
      closeCheckoutModal,
      openQuotaExceededModal,
      closeQuotaExceededModal,
      simulatePaymentSuccess,
      pollTransactionStatus,
      switchPricingTab,
      filterBillingHistory,
      goToBillingHistoryPage,
      fetchBillingHistory,
      renderBillingHistoryData,
      getBillingHistoryState: () => ({
        tab: billingTab,
        statusFilter: billingStatusFilter,
        page: billingCurrentPage,
        pageSize: billingPageSize,
        totalCount: billingTotalCount,
        totalPages: billingTotalPages,
        isLoading: billingLoading,
        items: billingTransactions,
      }),
      getBillingTransactions: () => billingTransactions,
      setMockBillingTransactions: (txs) => {
        billingTransactions = Array.isArray(txs) ? [...txs] : [];
        billingTotalCount = billingTransactions.length;
        billingTotalPages = Math.max(1, Math.ceil(billingTotalCount / billingPageSize));
        billingCurrentPage = 1;
        renderBillingHistoryData();
      },
      handleViewInvoiceClick,
      openInvoiceModal,
      closeInvoiceModal,
      printInvoiceReceipt,
      downloadInvoiceReceipt,
      getCurrentInvoiceTransaction: () => currentInvoiceTransaction,
      setCurrentInvoiceTransaction: (tx) => {
        currentInvoiceTransaction = tx;
      },
      generateReceiptHtml,
      calculateQuotaPercent,
      fetchMySubscription,
      bindGlobalSyncEvents,
      setQuotaDashboardLoading,
      getMySubscriptionData: () => mySubscriptionData,
      getSubscriptionRequestState: () => ({
        isLoading: subscriptionLoading,
        error: subscriptionError,
        requestId: subscriptionRequestId,
      }),
      renderQuotaDashboard: renderQuotaUsageDashboard,
      getQuotaDashboardState: () => ({
        stateKey: currentQuotaStateKey,
        data: JSON.parse(JSON.stringify(currentQuotaData)),
      }),
      setQuotaMockState: (stateKey) => {
        renderQuotaUsageDashboard(stateKey);
      },
      getQuotaMockData: () => JSON.parse(JSON.stringify(DEFAULT_QUOTA_MOCK)),
    };
  }
})();
