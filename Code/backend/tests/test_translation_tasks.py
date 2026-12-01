from pathlib import Path
from unittest.mock import patch

from app.main import app
from app.services.translation_service import TranslationService
from fastapi.testclient import TestClient

client = TestClient(app)


# ---------------------------------------------------------------------------
# PDFL-114: Xác định danh sách ngôn ngữ nguồn và ngôn ngữ đích được hỗ trợ
# ---------------------------------------------------------------------------
def test_pdfl_114_supported_languages_backend_mapping():
    """Kiểm tra backend đã xác định đầy đủ bộ ngôn ngữ được hỗ trợ."""
    service = TranslationService()

    # Kiểm tra bản đồ ngôn ngữ MyMemory và danh sách ngôn ngữ Latin
    expected_langs = {"en", "vi", "fr", "de", "es", "ja", "ko", "zh", "ru"}
    for lang in expected_langs:
        assert lang in service.MYMEMORY_LANG_MAP, f"Thiếu mã ngôn ngữ '{lang}' trong MYMEMORY_LANG_MAP"

    assert "vi" in service.LATIN_LANGS
    assert "en" in service.LATIN_LANGS
    assert len(service.VI_CHARS) > 30


def test_pdfl_114_frontend_language_options_present():
    """Kiểm tra giao diện frontend index.html khai báo đầy đủ các option ngôn ngữ."""
    frontend_html_path = Path(__file__).resolve().parents[2] / "frontend" / "index.html"
    assert frontend_html_path.exists(), "Không tìm thấy file Code/frontend/index.html"

    html_content = frontend_html_path.read_text(encoding="utf-8")
    assert 'id="targetLangSelect"' in html_content

    for code in ['value="vi"', 'value="en"', 'value="ja"', 'value="ko"', 'value="zh-CN"', 'value="fr"', 'value="de"', 'value="es"', 'value="ru"']:
        assert code in html_content, f"Thiếu lựa chọn ngôn ngữ {code} trong index.html"


# ---------------------------------------------------------------------------
# PDFL-115: Xây dựng chức năng tự động nhận diện ngôn ngữ nguồn
# ---------------------------------------------------------------------------
def test_pdfl_115_detect_language_vietnamese():
    service = TranslationService()
    # Văn bản tiếng Việt có dấu
    assert service.detect_language("Tài liệu hướng dẫn sử dụng phần mềm PDF-Lingua.") == "vi"


def test_pdfl_115_detect_language_asian_scripts():
    service = TranslationService()
    # Tiếng Nhật
    assert service.detect_language("こんにちは、これは日本語のテストです。") == "ja"
    # Tiếng Hàn
    assert service.detect_language("안녕하세요, 이것은 한국어 테스트입니다.") == "ko"
    # Tiếng Trung
    assert service.detect_language("你好，这是一个中文测试。") == "zh-CN"


def test_pdfl_115_detect_language_empty_and_fallback():
    service = TranslationService()
    # Rỗng -> mặc định "en"
    assert service.detect_language("") == "en"
    assert service.detect_language("   ") == "en"
    # Tiếng Anh / Latin thông thường
    assert service.detect_language("This is a simple English document.") == "en"


def test_pdfl_115_script_category_detection():
    service = TranslationService()
    # Nga (Cyrillic)
    assert service.get_script_category("Привет мир") == "ru"
    # Ả Rập
    assert service.get_script_category("مرحبا بك") == "ar"
    # Bảng chữ cái rời rạc
    assert service.get_script_category("A B C D E F G") == "alphabet_list"


# ---------------------------------------------------------------------------
# PDFL-116: Xây dựng giao diện chọn ngôn ngữ
# ---------------------------------------------------------------------------
def test_pdfl_116_workspace_js_event_listeners():
    """Kiểm tra frontend workspace.js có gắn lắng nghe sự kiện đổi ngôn ngữ."""
    workspace_js_path = Path(__file__).resolve().parents[2] / "frontend" / "js" / "workspace.js"
    assert workspace_js_path.exists(), "Không tìm thấy file Code/frontend/js/workspace.js"

    js_content = workspace_js_path.read_text(encoding="utf-8")
    assert "targetLangSelect" in js_content
    assert "targetLangSelect.addEventListener('change'" in js_content
    assert "handleRetranslate" in js_content


# ---------------------------------------------------------------------------
# PDFL-117: Xây dựng API dịch văn bản
# ---------------------------------------------------------------------------
@patch("app.api.process.translation_service.translate_text")
def test_pdfl_117_retranslate_api_success(mock_translate):
    mock_translate.return_value = {
        "translated_text": "Xin chào thế giới",
        "source_lang": "en",
        "target_lang": "vi",
        "chunk_count": 1,
        "engine_used": "mock_google",
    }

    payload = {
        "text": "Hello world",
        "target_lang": "vi",
        "source_lang": "auto",
    }
    response = client.post("/api/process/retranslate", json=payload)
    assert response.status_code == 200

    data = response.json()
    assert data["success"] is True
    assert data["data"]["translated_text"] == "Xin chào thế giới"
    assert data["data"]["target_lang"] == "vi"
    mock_translate.assert_called_once()


def test_pdfl_117_retranslate_api_empty_text_validation():
    payload = {
        "text": "   ",
        "target_lang": "vi",
        "source_lang": "auto",
    }
    response = client.post("/api/process/retranslate", json=payload)
    assert response.status_code == 400
    data = response.json()
    assert data["success"] is False
    msg = data.get("message") or data.get("detail", "")
    assert "không được để trống" in msg


def test_pdfl_117_retranslate_api_missing_required_fields():
    # Thiếu target_lang hoặc text
    response = client.post("/api/process/retranslate", json={})
    assert response.status_code == 422


@patch("app.api.process.translation_service.translate_pages")
def test_pdfl_154_retranslate_api_with_pages_translates_all_pages(mock_translate_pages):
    mock_translate_pages.return_value = {
        "pages": [
            {
                "page_number": 1,
                "original_text": "Page 1 English content.",
                "translated_text": "第1页中文内容。",
                "is_ocr_used": False,
                "is_blank": False,
                "target_lang": "zh-CN",
                "engine_used": "google",
                "status": "completed",
                "updated_at": "2026-12-01T03:50:13+00:00",
            },
            {
                "page_number": 2,
                "original_text": "Page 2 English content.",
                "translated_text": "第2页中文内容。",
                "is_ocr_used": False,
                "is_blank": False,
                "target_lang": "zh-CN",
                "engine_used": "google",
                "status": "completed",
                "updated_at": "2026-12-01T03:50:13+00:00",
            },
        ],
        "original_text": "Page 1 English content.\n\nPage 2 English content.",
        "translated_text": "第1页中文内容。\n\n第2页中文内容。",
        "source_lang": "auto",
        "target_lang": "zh-CN",
        "chunk_count": 2,
        "engine_used": "google",
    }

    payload = {
        "target_lang": "zh-CN",
        "source_lang": "auto",
        "pages": [
            {"page_number": 1, "original_text": "Page 1 English content.", "is_ocr_used": False, "is_blank": False},
            {"page_number": 2, "original_text": "Page 2 English content.", "is_ocr_used": False, "is_blank": False},
        ],
    }
    response = client.post("/api/process/retranslate", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert data["data"]["target_lang"] == "zh-CN"
    assert len(data["data"]["pages"]) == 2
    assert data["data"]["pages"][0]["translated_text"] == "第1页中文内容。"
    assert data["data"]["pages"][1]["translated_text"] == "第2页中文内容。"
    mock_translate_pages.assert_called_once()


def test_pdfl_154_retranslate_api_all_blank_pages_rejected():
    payload = {
        "target_lang": "zh-CN",
        "source_lang": "auto",
        "pages": [
            {"page_number": 1, "original_text": "   ", "is_blank": True},
        ],
    }
    response = client.post("/api/process/retranslate", json=payload)
    assert response.status_code == 400


# ---------------------------------------------------------------------------
# PDFL-118: Chia văn bản dài thành các đoạn phù hợp với giới hạn của dịch vụ
# ---------------------------------------------------------------------------
def test_pdfl_118_chunk_text_empty_boundary():
    service = TranslationService()
    assert service.chunk_text("") == []
    assert service.chunk_text("   \n \n   ") == []


def test_pdfl_118_chunk_text_within_limit():
    service = TranslationService()
    text = "Đoạn văn ngắn nằm trong giới hạn cho phép."
    chunks = service.chunk_text(text, max_chars=500)
    assert len(chunks) == 1
    assert chunks[0] == text


def test_pdfl_118_chunk_text_splits_long_paragraph_by_sentence():
    service = TranslationService()
    sentences = [f"Câu số {i} với nội dung kiểm thử độ dài." for i in range(20)]
    long_para = " ".join(sentences)

    chunks = service.chunk_text(long_para, max_chars=120)
    assert len(chunks) > 1
    for chunk in chunks:
        assert len(chunk) <= 120, f"Chunk vượt quá giới hạn max_chars: {len(chunk)} > 120"

    reconstructed = " ".join(chunks)
    for s in sentences:
        assert s in reconstructed, f"Thiếu câu '{s}' sau khi phân mảnh"


def test_pdfl_118_chunk_text_preserves_paragraph_script_isolation():
    service = TranslationService()
    # Các đoạn thuộc ngữ hệ khác nhau không bị gộp bừa bãi
    text = "Đoạn tiếng Việt số một.\n\nこんにちは世界\n\nĐoạn tiếng Việt số hai."
    chunks = service.chunk_text(text, max_chars=2000)
    assert len(chunks) == 3
    assert chunks[0] == "Đoạn tiếng Việt số một."
    assert chunks[1] == "こんにちは世界"
    assert chunks[2] == "Đoạn tiếng Việt số hai."


# ---------------------------------------------------------------------------
# PDFL-154 Subtask 2: Hard-split chunking, paragraph boundaries & lang aliases
# ---------------------------------------------------------------------------
def test_pdfl_154_chunk_text_hard_splits_long_single_newline_and_unpunctuated_text():
    service = TranslationService()
    assert service.DEFAULT_MAX_CHARS == 1500

    # 1. PDF-like long single-newline block (> 10,000 chars, no blank lines)
    lines = [f"Line {i:03d}: Detailed content extracted from PDF without blank lines." for i in range(1, 180)]
    pdf_style_text = "\n".join(lines)
    chunks = service.chunk_text(pdf_style_text)
    assert len(chunks) > 5
    assert all(len(c) <= service.DEFAULT_MAX_CHARS for c in chunks)
    joined = "\n".join(chunks)
    assert "Line 001:" in joined and "Line 179:" in joined
    assert joined.find("Line 001:") < joined.find("Line 090:") < joined.find("Line 179:")

    # 2. Oversized sentence without sentence-ending punctuation (> 3,000 chars)
    words = [f"word{i:04d}" for i in range(500)]
    no_punct_para = " ".join(words)
    word_chunks = service.chunk_text(no_punct_para, max_chars=200)
    assert len(word_chunks) > 10
    assert all(len(c) <= 200 for c in word_chunks)
    reconstructed = " ".join(word_chunks)
    assert reconstructed == no_punct_para

    # 3. Single continuous token longer than max_chars (hard character split)
    giant_token = "A" * 520
    hard_chunks = service.chunk_text(giant_token, max_chars=150)
    assert len(hard_chunks) == 4
    assert all(len(c) <= 150 for c in hard_chunks)
    assert "".join(hard_chunks) == giant_token


def test_pdfl_154_translate_text_preserves_paragraph_boundaries_without_extra_blank_lines():
    service = TranslationService(chunk_delay_seconds=0)
    long_para_sentences = [f"Sentence number {i} inside paragraph one." for i in range(1, 8)]
    para1 = " ".join(long_para_sentences)
    para2 = "Short second paragraph."
    full_text = f"{para1}\n\n{para2}"

    with patch.object(service, "translate_chunk", side_effect=lambda c, target_lang, source_lang="auto": (c, "google")):
        res = service.translate_text(full_text, target_lang="vi", max_chars=90)

    assert res["status"] == "completed"
    assert res["chunk_count"] > 2
    paragraphs = res["translated_text"].split("\n\n")
    # Paragraph 1 split across chunks must NOT be broken by "\n\n"; only 2 paragraphs total
    assert len(paragraphs) == 2
    assert paragraphs[0] == para1
    assert paragraphs[1] == para2


def test_pdfl_154_normalize_lang_code_handles_zh_aliases_consistently():
    service = TranslationService()
    for alias in ("zh", "ZH", "zh-cn", "zh_CN", "zh-Hans"):
        assert service.normalize_lang_code(alias) == "zh-CN"
        assert service.normalize_lang_code(alias, provider="google") == "zh-CN"
        assert service.normalize_lang_code(alias, provider="mymemory") == "zh-CN"

    assert service.normalize_lang_code("zh-tw") == "zh-TW"
    assert service.normalize_lang_code("vi-VN") == "vi"
    assert service.normalize_lang_code("en", provider="mymemory") == "en-US"

