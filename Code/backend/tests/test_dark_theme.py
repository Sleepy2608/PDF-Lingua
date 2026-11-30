"""
PDF-Lingua: Dark Theme Comprehensive Test Suite (Pytest)
--------------------------------------------------------
Verifies the presence and integrity of all dark theme assets:
CSS variable tokens, ThemeManager JavaScript module, Anti-FOUC
preloaders in HTML, UI button bindings, i18n keys parity, and
anti-slop dash compliance.
"""

from pathlib import Path
import re
import pytest

FRONTEND_DIR = Path(__file__).resolve().parent.parent.parent / "frontend"
CSS_DIR = FRONTEND_DIR / "css"
JS_DIR = FRONTEND_DIR / "js"


def test_theme_js_exists_and_valid():
    """Verify theme.js exists and exports ThemeManager."""
    theme_js = JS_DIR / "theme.js"
    assert theme_js.exists(), "theme.js must exist in Code/frontend/js"
    content = theme_js.read_text(encoding="utf-8")
    assert "STORAGE_KEY = 'pdfl_theme'" in content
    assert "ThemeManager" in content
    assert "getResolvedTheme" in content
    assert "setTheme" in content
    assert "toggle" in content
    assert "pdfl:themechange" in content


def test_css_files_dark_theme_definitions():
    """Verify all 6 stylesheets declare [data-theme="dark"] blocks."""
    css_files = [
        "style.css",
        "components.css",
        "sidebar.css",
        "workspace.css",
        "pricing.css",
        "welcome.css",
    ]
    for css_file in css_files:
        p = CSS_DIR / css_file
        assert p.exists(), f"{css_file} must exist"
        content = p.read_text(encoding="utf-8")
        assert '[data-theme="dark"]' in content, f"{css_file} must define [data-theme='dark'] rules"


def test_style_css_slate_tokens():
    """Verify style.css declares slate palette tokens for dark theme."""
    content = (CSS_DIR / "style.css").read_text(encoding="utf-8")
    assert "--bg-page: #0F172A;" in content
    assert "--bg-card: #1E293B;" in content
    assert "--border-subtle: #334155;" in content
    assert "--text-title: #F8FAFC;" in content
    assert ".btn-theme-toggle" in content


def test_pdf_canvas_preserves_white_paper():
    """Verify that PDF canvas preserves #ffffff background for document readability."""
    content = (CSS_DIR / "workspace.css").read_text(encoding="utf-8")
    assert "[data-theme=\"dark\"] #pdfPreviewCanvas" in content
    assert "background: #ffffff;" in content or "background-color: #ffffff;" in content


def test_html_fouc_preloader_and_toggle_buttons():
    """Verify index.html and welcome.html contain anti-FOUC preloader and toggle button markup."""
    for html_file in ["index.html", "welcome.html"]:
        p = FRONTEND_DIR / html_file
        content = p.read_text(encoding="utf-8")
        assert "Anti-FOUC Theme Pre-loader" in content
        assert "localStorage.getItem('pdfl_theme')" in content
        assert "src=\"js/theme.js\"" in content

    index_html = (FRONTEND_DIR / "index.html").read_text(encoding="utf-8")
    assert "id=\"themeToggleBtn\"" in index_html
    assert "theme-icon-light" in index_html
    assert "theme-icon-dark" in index_html
    assert "theme-icon-auto" in index_html

    welcome_html = (FRONTEND_DIR / "welcome.html").read_text(encoding="utf-8")
    assert "id=\"welcomeThemeToggle\"" in welcome_html
    assert "theme-icon-light" in welcome_html
    assert "theme-icon-dark" in welcome_html
    assert "theme-icon-auto" in welcome_html


def test_i18n_theme_keys_parity():
    """Verify both Vietnamese and English dictionaries contain all theme keys."""
    content = (JS_DIR / "i18n.js").read_text(encoding="utf-8")
    required_keys = [
        "theme_toggle_label",
        "theme_light",
        "theme_dark",
        "theme_auto",
        "theme_status_light",
        "theme_status_dark",
        "theme_status_auto",
    ]
    vi_part = content[content.find("vi: {"):content.find("en: {")]
    en_part = content[content.find("en: {"):]

    for key in required_keys:
        assert f'"{key}"' in vi_part, f"Missing {key} in vi dictionary"
        assert f'"{key}"' in en_part, f"Missing {key} in en dictionary"

    assert '"theme_dark": "Chế độ Tối"' in vi_part
    assert '"theme_light": "Chế độ Sáng"' in vi_part
    assert '"theme_dark": "Dark Mode"' in en_part
    assert '"theme_light": "Light Mode"' in en_part


def test_no_em_en_dash_in_theme_assets():
    """Strict anti-slop verification: ensure zero em-dash or en-dash in all theme files."""
    dash_regex = re.compile(r"[\u2013\u2014]")
    files_to_check = [
        JS_DIR / "theme.js",
        CSS_DIR / "style.css",
        CSS_DIR / "components.css",
        CSS_DIR / "sidebar.css",
        CSS_DIR / "workspace.css",
        CSS_DIR / "pricing.css",
        CSS_DIR / "welcome.css",
        FRONTEND_DIR / "index.html",
        FRONTEND_DIR / "welcome.html",
    ]
    for file_path in files_to_check:
        text = file_path.read_text(encoding="utf-8")
        assert not dash_regex.search(text), f"{file_path.name} must not contain em-dash or en-dash!"
