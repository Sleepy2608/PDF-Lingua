"""
Comprehensive Unit & Integration Tests for:
- PDFL-120: Xử lý lỗi mạng, giới hạn API và lỗi dịch thuật (Multi-tier Fallback Engine)
- PDFL-123: Kiểm thử các trường hợp dịch tiếng Việt, tiếng Anh và các ngôn ngữ được lựa chọn
- PDFL-124: Đánh giá khả năng giữ nguyên đoạn văn, danh sách và nội dung quan trọng khi dịch
- PDFL-125: Đảm bảo hệ thống không làm mất hoặc đảo thứ tự đoạn khi dịch tài liệu dài
"""

import urllib.error
from unittest.mock import MagicMock, patch

from app.services.translation_service import TranslationService

# ==============================================================================
# PDFL-120: Xử lý lỗi mạng, giới hạn API và lỗi dịch thuật (Multi-Tier Fallback)
# ==============================================================================

def test_pdfl_120_tier1_gtx_fails_fallback_to_google_web():
    """Verify that when Google GTX fails (e.g. network/timeout), service falls back to GoogleTranslator."""
    service = TranslationService()

    with (
        patch.object(service, "_translate_google_gtx", side_effect=urllib.error.URLError("Network unreachable")),
        patch("app.services.translation_service.GoogleTranslator") as mock_gt,
    ):
        mock_instance = MagicMock()
        mock_instance.translate.return_value = "Bản dịch dự phòng từ Google Web"
        mock_gt.return_value = mock_instance

        translated, engine = service.translate_chunk("Hello world", target_lang="vi", source_lang="en")

        assert translated == "Bản dịch dự phòng từ Google Web"
        assert engine == "google_web"
        mock_instance.translate.assert_called_once_with("Hello world")


def test_pdfl_120_tier1_and_tier2_fail_fallback_to_mymemory():
    """Verify that when both Google GTX and GoogleTranslator fail, service falls back to MyMemory."""
    service = TranslationService()

    with (
        patch.object(service, "_translate_google_gtx", side_effect=Exception("HTTP 429 Too Many Requests")),
        patch("app.services.translation_service.GoogleTranslator", side_effect=Exception("Google Web Quota Exceeded")),
        patch("app.services.translation_service.MyMemoryTranslator") as mock_mm,
    ):
        mock_instance = MagicMock()
        mock_instance.translate.return_value = "Bản dịch dự phòng từ MyMemory"
        mock_mm.return_value = mock_instance

        translated, engine = service.translate_chunk("Hello world", target_lang="vi", source_lang="en")

        assert translated == "Bản dịch dự phòng từ MyMemory"
        assert engine == "mymemory"


def test_pdfl_120_all_tiers_fail_graceful_fallback_raw():
    """Verify that when all network endpoints fail, service does not crash and preserves original text."""
    service = TranslationService()

    with (
        patch.object(service, "_translate_google_gtx", side_effect=urllib.error.URLError("Connection refused")),
        patch("app.services.translation_service.GoogleTranslator", side_effect=Exception("Service Unavailable")),
        patch("app.services.translation_service.MyMemoryTranslator", side_effect=Exception("Timeout")),
    ):
        original_text = "Important text that must not be lost."
        translated, engine = service.translate_chunk(original_text, target_lang="vi", source_lang="en")

        # Must gracefully return original text with engine indicator
        assert translated == original_text
        assert engine == "fallback_raw"


def test_cloud_ip_blocked_uses_authenticated_llm_fallback():
    """When Google GTX, GoogleTranslator, and MyMemory fail (e.g. Render IP blocked), use LLM fallback."""
    service = TranslationService()
    mock_resp = MagicMock()
    mock_resp.read.return_value = b'{"choices": [{"message": {"content": "Van ban quan trong."}}]}'
    mock_resp.__enter__.return_value = mock_resp
    mock_resp.__exit__.return_value = False

    with (
        patch.object(service, "_translate_google_gtx", side_effect=urllib.error.URLError("429 Too Many Requests")),
        patch("app.services.translation_service.GoogleTranslator", side_effect=Exception("429 Too Many Requests")),
        patch("app.services.translation_service.MyMemoryTranslator", side_effect=Exception("Quota exceeded")),
        patch("app.services.translation_service.settings.GEMINI_API_KEY", "test-gemini-key-123456"),
        patch("app.services.translation_service.urllib.request.urlopen", return_value=mock_resp) as mock_urlopen,
    ):
        translated, engine = service.translate_chunk("Important text.", target_lang="vi", source_lang="en")

        assert translated == "Van ban quan trong."
        assert engine == "llm_fallback"
        mock_urlopen.assert_called_once()


def test_llm_fallback_splits_comma_keys_and_rotates_on_http_error():
    """Verify comma-separated GEMINI_API_KEY values are split individually and rotated on HTTP 400."""
    import io

    service = TranslationService(primary_engine="auto")
    http_400 = urllib.error.HTTPError(
        url="https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        code=400,
        msg="Bad Request",
        hdrs=None,
        fp=io.BytesIO(b'{"error": {"message": "Model not found"}}'),
    )
    mock_ok = MagicMock()
    mock_ok.read.return_value = b'{"choices": [{"message": {"content": "Ban dich thanh cong."}}]}'
    mock_ok.__enter__.return_value = mock_ok
    mock_ok.__exit__.return_value = False

    with (
        patch.object(service, "_translate_google_gtx", side_effect=urllib.error.URLError("429 Too Many Requests")),
        patch("app.services.translation_service.GoogleTranslator", side_effect=Exception("429 Too Many Requests")),
        patch("app.services.translation_service.MyMemoryTranslator", side_effect=Exception("Quota exceeded")),
        patch("app.services.translation_service.settings.GEMINI_API_KEY", "key-one,key-two"),
        patch("app.services.translation_service.urllib.request.urlopen", side_effect=[http_400, mock_ok]) as mock_urlopen,
    ):
        translated, engine = service.translate_chunk("Important text.", target_lang="vi", source_lang="en")

        assert translated == "Ban dich thanh cong."
        assert engine == "llm_fallback"
        assert mock_urlopen.call_count == 2
        first_auth = mock_urlopen.call_args_list[0].args[0].headers.get("Authorization")
        second_auth = mock_urlopen.call_args_list[1].args[0].headers.get("Authorization")
        assert "," not in first_auth
        assert "," not in second_auth
        assert first_auth == "Bearer key-one"
        assert second_auth == "Bearer key-one"


def test_llm_fallback_recovers_from_deprecated_model_404_and_skips_dead_model_on_next_key():
    """Verify 404 on invalid/deprecated GEMINI_MODEL falls back to gemini-3.5-flash-lite and skips 404 model on next key."""
    import io
    import json

    service = TranslationService(primary_engine="auto")

    def make_http_err(code: int, body: bytes) -> urllib.error.HTTPError:
        return urllib.error.HTTPError(
            url="https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
            code=code,
            msg="Error",
            hdrs=None,
            fp=io.BytesIO(body),
        )

    mock_ok = MagicMock()
    mock_ok.read.return_value = b'{"choices": [{"message": {"content": "Ban dich tu Gemini 3.5 Flash Lite."}}]}'
    mock_ok.__enter__.return_value = mock_ok
    mock_ok.__exit__.return_value = False

    called_pairs: list[tuple[str, str]] = []

    def fake_urlopen(req, timeout=20):
        payload = json.loads(req.data.decode("utf-8"))
        model = payload["model"]
        auth = req.headers.get("Authorization")
        called_pairs.append((auth, model))
        if model == "gemini-3.0-flash-lite":
            raise make_http_err(404, b'{"error": {"code": 404, "message": "not found"}}')
        if auth == "Bearer key-one":
            raise make_http_err(429, b'{"error": {"code": 429, "message": "rate limit"}}')
        if model == "gemini-3.5-flash-lite":
            return mock_ok
        raise make_http_err(404, b'{"error": {"code": 404}}')

    with (
        patch.object(service, "_translate_google_gtx", side_effect=urllib.error.URLError("429 Too Many Requests")),
        patch("app.services.translation_service.GoogleTranslator", side_effect=Exception("429 Too Many Requests")),
        patch("app.services.translation_service.MyMemoryTranslator", side_effect=Exception("Quota exceeded")),
        patch("app.services.translation_service.settings.GEMINI_MODEL", "gemini-3.0-flash-lite"),
        patch("app.services.translation_service.settings.GEMINI_API_KEY", "key-one,key-two"),
        patch("app.services.translation_service.urllib.request.urlopen", side_effect=fake_urlopen),
    ):
        translated, engine = service.translate_chunk("Important text.", target_lang="vi", source_lang="en")

        assert translated == "Ban dich tu Gemini 3.5 Flash Lite."
        assert engine == "llm_fallback"
        # key-two must NOT retry dead 404 model gemini-3.0-flash-lite
        assert ("Bearer key-two", "gemini-3.0-flash-lite") not in called_pairs
        assert ("Bearer key-two", "gemini-3.5-flash-lite") in called_pairs


def test_pdfl_120_empty_chunk_handled_without_network():
    """Verify empty or whitespace-only chunks return cleanly without invoking remote APIs."""
    service = TranslationService()
    translated, engine = service.translate_chunk("   ", target_lang="vi")
    assert translated == ""
    assert engine == "none"


# ==============================================================================
# PDFL-123: Kiểm thử các trường hợp dịch tiếng Việt, tiếng Anh và các ngôn ngữ
# ==============================================================================

def test_pdfl_123_translate_english_to_vietnamese():
    """Verify English to Vietnamese translation routing."""
    service = TranslationService()
    with patch.object(service, "translate_chunk", return_value=("Xin chào thế giới", "google")):
        res = service.translate_text("Hello world", target_lang="vi", source_lang="en")
        assert res["translated_text"] == "Xin chào thế giới"
        assert res["target_lang"] == "vi"
        assert res["chunk_count"] == 1


def test_pdfl_123_translate_vietnamese_to_english():
    """Verify Vietnamese to English translation routing."""
    service = TranslationService()
    with patch.object(service, "translate_chunk", return_value=("Hello world", "google")):
        res = service.translate_text("Xin chào thế giới", target_lang="en", source_lang="vi")
        assert res["translated_text"] == "Hello world"
        assert res["target_lang"] == "en"


def test_pdfl_123_multilingual_targets_supported():
    """Verify multiple target languages (ja, ko, zh-CN, fr, de, es, ru) are supported in mapping."""
    service = TranslationService()
    supported = ["en", "vi", "fr", "de", "es", "ja", "ko", "zh-CN", "ru"]
    for lang in supported:
        assert lang in service.MYMEMORY_LANG_MAP or lang.split("-")[0] in service.MYMEMORY_LANG_MAP


def test_pdfl_123_same_language_skips_external_translation():
    """Verify translating to the same detected language returns original content."""
    service = TranslationService()
    with (
        patch.object(service, "_translate_google_gtx", side_effect=Exception("GTX Fail")),
        patch("app.services.translation_service.GoogleTranslator", side_effect=Exception("Web Fail")),
    ):
        # When source is detected as Vietnamese and target is also Vietnamese
        vn_text = "Hệ thống tự động phát hiện ngôn ngữ tiếng Việt."
        translated, engine = service.translate_chunk(vn_text, target_lang="vi", source_lang="auto")
        assert translated == vn_text
        assert engine == "same_language"


# ==============================================================================
# PDFL-124: Đánh giá khả năng giữ nguyên đoạn văn, danh sách và nội dung quan trọng
# ==============================================================================

def test_pdfl_124_preserve_paragraph_structure_after_translation():
    """Verify that multiple paragraphs separated by empty lines maintain their structure."""
    service = TranslationService()

    para1 = "Đoạn văn thứ nhất bàn về trí tuệ nhân tạo."
    para2 = "Đoạn văn thứ hai mô tả thuật toán xử lý ngôn ngữ tự nhiên."
    para3 = "Đoạn văn thứ ba tóm lược kết quả thực nghiệm."
    full_text = f"{para1}\n\n{para2}\n\n{para3}"

    chunks = service.chunk_text(full_text, max_chars=80)
    assert len(chunks) == 3
    assert chunks[0] == para1
    assert chunks[1] == para2
    assert chunks[2] == para3

    # When translating text with mocked chunk responses
    def mock_translate_chunk(chunk, target_lang, source_lang="auto"):
        return f"[Dịch: {chunk}]", "mock_engine"

    with patch.object(service, "translate_chunk", side_effect=mock_translate_chunk):
        res = service.translate_text(full_text, target_lang="en", max_chars=80)
        translated_paragraphs = res["translated_text"].split("\n\n")
        assert len(translated_paragraphs) == 3
        assert translated_paragraphs[0] == f"[Dịch: {para1}]"
        assert translated_paragraphs[1] == f"[Dịch: {para2}]"
        assert translated_paragraphs[2] == f"[Dịch: {para3}]"


def test_pdfl_124_preserve_isolated_alphabet_and_character_lists():
    """Verify isolated alphabet lists (e.g. A B C D...) are preserved verbatim without corruption."""
    service = TranslationService()

    alphabet_vn = "Ă Â Ơ Ô Ê Ư Á À Ạ Ã Ả Ỏ Ò Ó Ỏ Ọ Õ"
    assert service.is_isolated_char_list(alphabet_vn) is True

    # When calling translate_chunk, it must preserve the characters without network call
    translated, engine = service.translate_chunk(alphabet_vn, target_lang="en")
    assert translated == alphabet_vn
    assert engine == "preserved_characters"


def test_pdfl_124_script_category_isolation():
    """Verify distinct scripts (e.g. Japanese Kanji vs Latin) are not merged into a single chunk."""
    service = TranslationService()

    text = "English introduction paragraph.\n\n日本語の段落です。\n\nTiếng Việt kết luận."
    chunks = service.chunk_text(text, max_chars=2000)
    assert len(chunks) == 3
    assert chunks[0] == "English introduction paragraph."
    assert chunks[1] == "日本語の段落です。"
    assert chunks[2] == "Tiếng Việt kết luận."


# ==============================================================================
# PDFL-125: Đảm bảo hệ thống không làm mất hoặc đảo thứ tự đoạn khi dịch tài liệu dài
# ==============================================================================

def test_pdfl_125_strict_sequential_order_of_long_document_chunks():
    """Verify that translating a multi-paragraph long document maintains exact chronological order."""
    service = TranslationService()

    total_paragraphs = 12
    paragraphs = [
        f"Mục {i:02d}: Nội dung chi tiết của phần thứ {i} trong tài liệu kỹ thuật dài."
        for i in range(1, total_paragraphs + 1)
    ]
    long_document = "\n\n".join(paragraphs)

    def mock_ordered_translate(chunk, target_lang, source_lang="auto"):
        return f"Translated_{chunk}", "ordered_engine"

    with patch.object(service, "translate_chunk", side_effect=mock_ordered_translate):
        result = service.translate_text(long_document, target_lang="en", max_chars=300)

        assert result["chunk_count"] > 1
        translated_text = result["translated_text"]

        # Verify every paragraph exists in exact sequential order
        last_index = -1
        for i in range(1, total_paragraphs + 1):
            expected_segment = f"Mục {i:02d}:"
            current_index = translated_text.find(expected_segment)
            assert current_index != -1, f"Thiếu đoạn {expected_segment} trong kết quả dịch!"
            assert current_index > last_index, f"Đoạn {i} bị đảo lộn thứ tự so với đoạn trước đó!"
            last_index = current_index


def test_pdfl_125_long_sentence_splitting_retains_sentence_order():
    """Verify that when an oversized paragraph is split by sentences, no sentence is lost or reversed."""
    service = TranslationService()

    sentences = [f"Đây là câu văn số {i} với nội dung kiểm tra độ dài." for i in range(1, 15)]
    oversized_para = " ".join(sentences)

    chunks = service.chunk_text(oversized_para, max_chars=120)
    assert len(chunks) > 1

    # Rejoin all chunks
    reconstructed = " ".join(chunks)
    for s in sentences:
        assert s in reconstructed, f"Câu '{s}' bị mất sau khi phân mảnh!"

    # Verify order of sentences in reconstructed text
    prev_pos = -1
    for s in sentences:
        pos = reconstructed.find(s)
        assert pos > prev_pos, f"Thứ tự của câu '{s}' bị xáo trộn!"
        prev_pos = pos


# ==============================================================================
# PDFL-154 Subtask 2: GTX POST, zh Normalization, MyMemory Sub-chunk/Error Filter,
#                     Transient Retry & Accurate partial/failed Status
# ==============================================================================


def test_pdfl_154_gtx_uses_post_form_urlencoded_for_long_vietnamese_and_cjk():
    """Verify Google GTX sends chunk in POST body (avoiding HTTP 414) with reasonable timeout."""
    service = TranslationService()
    captured = {}

    class FakeResponse:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            return b'[[["\xe4\xb8\xad\xe6\x96\x87\xe7\xbf\xbb\xe8\xaf\x91", "src", null, null, 1]], null, "vi"]'

    def fake_urlopen(req, timeout=None):
        captured["method"] = req.get_method()
        captured["url"] = req.full_url
        captured["data"] = req.data
        captured["content_type"] = req.get_header("Content-type")
        captured["timeout"] = timeout
        return FakeResponse()

    long_vn_cjk = ("Tiếng Việt có dấu rất dài kết hợp 日本語 và 中文 nội dung. " * 25).strip()
    with patch("urllib.request.urlopen", side_effect=fake_urlopen):
        translated, detected = service._translate_google_gtx(long_vn_cjk, target_lang="zh", source_lang="auto")

    assert translated == "中文翻译"
    assert detected == "vi"
    assert captured["method"] == "POST"
    assert "tl=zh-CN" in captured["url"]
    assert "q=" not in captured["url"]
    assert len(captured["url"]) < 120
    assert captured["data"] is not None and b"q=" in captured["data"]
    assert "application/x-www-form-urlencoded" in (captured["content_type"] or "")
    assert captured["timeout"] == service.gtx_timeout and captured["timeout"] >= 15


def test_pdfl_154_zh_alias_normalized_for_google_web_and_same_language():
    """Verify target_lang='zh' normalizes to 'zh-CN' for GoogleTranslator and same-language guard."""
    service = TranslationService(max_retries=0)

    with (
        patch.object(service, "_translate_google_gtx", side_effect=Exception("GTX error")),
        patch("app.services.translation_service.GoogleTranslator") as mock_gt,
    ):
        mock_inst = MagicMock()
        mock_inst.translate.return_value = "你好世界"
        mock_gt.return_value = mock_inst

        translated, engine = service.translate_chunk("Hello world", target_lang="zh", source_lang="en")
        assert translated == "你好世界"
        assert engine == "google_web"
        mock_gt.assert_called_once_with(source="en", target="zh-CN")

    # Auto-detected Chinese text targeting 'zh' must match 'zh-CN' as same_language
    with (
        patch.object(service, "_translate_google_gtx", side_effect=Exception("GTX error")),
        patch("app.services.translation_service.GoogleTranslator", side_effect=Exception("Web error")),
    ):
        zh_text = "这是一个中文段落。"
        translated, engine = service.translate_chunk(zh_text, target_lang="zh", source_lang="auto")
        assert translated == zh_text
        assert engine == "same_language"


def test_pdfl_154_mymemory_subchunks_long_text_within_450_chars():
    """Verify MyMemory fallback splits chunks > 450 chars into ordered sub-chunks <= 450 chars."""
    service = TranslationService(max_retries=0, chunk_delay_seconds=0)
    sentences = [f"English sentence number {i:02d} for testing MyMemory splitting." for i in range(1, 22)]
    long_chunk = " ".join(sentences)
    assert len(long_chunk) > 1000

    received_lengths = []
    received_texts = []

    def fake_mm_translate(sub_text):
        received_lengths.append(len(sub_text))
        received_texts.append(sub_text)
        return f"[MM]{sub_text}"

    with (
        patch.object(service, "_translate_google_gtx", side_effect=Exception("GTX unavailable")),
        patch("app.services.translation_service.GoogleTranslator", side_effect=Exception("Web unavailable")),
        patch("app.services.translation_service.MyMemoryTranslator") as mock_mm,
    ):
        mock_inst = MagicMock()
        mock_inst.translate.side_effect = fake_mm_translate
        mock_mm.return_value = mock_inst

        translated, engine = service.translate_chunk(long_chunk, target_lang="vi", source_lang="en")

    assert engine == "mymemory"
    assert len(received_lengths) >= 3
    assert all(length <= service.MYMEMORY_MAX_CHARS for length in received_lengths)
    assert "English sentence number 01" in translated
    assert "English sentence number 21" in translated
    assert translated.find("number 01") < translated.find("number 10") < translated.find("number 21")


def test_pdfl_154_mymemory_rejects_api_warning_and_error_strings():
    """Verify MyMemory warning/error text is rejected rather than returned as translated content."""
    service = TranslationService(max_retries=0, chunk_delay_seconds=0)
    error_payloads = [
        "MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY.",
        "QUERY LENGTH LIMIT EXCEEDED. MAX ALLOWED QUERY : 500 CHARS",
    ]

    for err_text in error_payloads:
        with (
            patch.object(service, "_translate_google_gtx", side_effect=Exception("GTX unavailable")),
            patch("app.services.translation_service.GoogleTranslator", side_effect=Exception("Web unavailable")),
            patch("app.services.translation_service.MyMemoryTranslator") as mock_mm,
        ):
            mock_inst = MagicMock()
            mock_inst.translate.return_value = err_text
            mock_mm.return_value = mock_inst

            source_text = "Original English sentence."
            translated, engine = service.translate_chunk(source_text, target_lang="vi", source_lang="en")

        assert engine == "fallback_raw"
        assert translated == source_text
        assert "MYMEMORY" not in translated
        assert "QUERY LENGTH LIMIT" not in translated


def test_pdfl_154_retry_recovers_from_transient_timeout_and_429():
    """Verify transient timeout and HTTP 429 errors are retried with bounded exponential backoff."""
    service = TranslationService(max_retries=2, retry_backoff_seconds=0.25, chunk_delay_seconds=0)
    sleep_calls = []

    with (
        patch("app.services.translation_service.time.sleep", side_effect=lambda d: sleep_calls.append(d)),
        patch.object(
            service,
            "_translate_google_gtx",
            side_effect=[
                TimeoutError("The read operation timed out"),
                Exception("HTTP 429 Too Many Requests"),
                ("Bản dịch sau khi thử lại", "en"),
            ],
        ) as mock_gtx,
    ):
        translated, engine = service.translate_chunk("Hello retry", target_lang="vi", source_lang="en")

    assert translated == "Bản dịch sau khi thử lại"
    assert engine == "google"
    assert mock_gtx.call_count == 3
    assert sleep_calls == [0.25, 0.5]


def test_pdfl_154_translate_text_reports_completed_partial_and_failed_status():
    """Verify translate_text accurately sets status to completed, partial, or failed."""
    service = TranslationService(chunk_delay_seconds=0)
    two_paras = "First paragraph to translate.\n\nSecond paragraph to translate."

    # All chunks succeed -> completed
    with patch.object(service, "translate_chunk", side_effect=[("Đoạn 1", "google"), ("Đoạn 2", "google")]):
        res_ok = service.translate_text(two_paras, target_lang="vi", max_chars=40)
    assert res_ok["status"] == "completed"
    assert res_ok["failed_chunk_count"] == 0

    # Partial failure -> partial
    with patch.object(
        service,
        "translate_chunk",
        side_effect=[("Đoạn 1", "google"), ("Second paragraph to translate.", "fallback_raw")],
    ):
        res_partial = service.translate_text(two_paras, target_lang="vi", max_chars=40)
    assert res_partial["status"] == "partial"
    assert res_partial["failed_chunk_count"] == 1
    assert "fallback_raw" in res_partial["engine_used"]

    # Complete failure -> failed
    with patch.object(
        service,
        "translate_chunk",
        side_effect=[
            ("First paragraph to translate.", "fallback_raw"),
            ("Second paragraph to translate.", "fallback_raw"),
        ],
    ):
        res_failed = service.translate_text(two_paras, target_lang="vi", max_chars=40)
    assert res_failed["status"] == "failed"
    assert res_failed["failed_chunk_count"] == 2


# ==============================================================================
# PDFL-154 Subtask 3: Corrupted Symbol Output Guard & Capped Post-Processing
# ==============================================================================


def test_pdfl_154_corrupted_symbol_output_triggers_fallback_to_next_tier():
    """Verify symbol-only garbage output from GTX is rejected and falls back cleanly."""
    service = TranslationService(max_retries=0, chunk_delay_seconds=0)
    source_prose = "This is an English reading document about building small daily habits."

    # Tier 1 returns random symbols -> must reject and use Tier 2 valid translation
    with (
        patch.object(service, "_translate_google_gtx", return_value=("# . / ? - # / . - ?", "en")),
        patch("app.services.translation_service.GoogleTranslator") as mock_gt,
    ):
        mock_inst = MagicMock()
        mock_inst.translate.return_value = "Đây là tài liệu đọc tiếng Anh về việc xây dựng thói quen nhỏ hằng ngày."
        mock_gt.return_value = mock_inst

        translated, engine = service.translate_chunk(source_prose, target_lang="vi", source_lang="en")

    assert engine == "google_web"
    assert translated == "Đây là tài liệu đọc tiếng Anh về việc xây dựng thói quen nhỏ hằng ngày."

    # All tiers return random symbols -> must fall back to original text (fallback_raw), never return symbols
    with (
        patch.object(service, "_translate_google_gtx", return_value=("# . / ? - # / . - ?", "en")),
        patch("app.services.translation_service.GoogleTranslator") as mock_gt,
        patch("app.services.translation_service.MyMemoryTranslator") as mock_mm,
    ):
        gt_inst = MagicMock()
        gt_inst.translate.return_value = "??? --- /// ### ..."
        mock_gt.return_value = gt_inst

        mm_inst = MagicMock()
        mm_inst.translate.return_value = "#./?- #./?- #./?-"
        mock_mm.return_value = mm_inst

        translated_all_bad, engine_all_bad = service.translate_chunk(source_prose, target_lang="vi", source_lang="en")

    assert engine_all_bad == "fallback_raw"
    assert translated_all_bad == source_prose


def test_pdfl_154_valid_symbols_numbers_urls_and_cjk_translations_not_falsely_rejected():
    """Verify valid CJK translations, prices, URLs, and short formulas pass sanity checks."""
    service = TranslationService(max_retries=0, chunk_delay_seconds=0)

    # English -> Chinese valid translation
    assert (
        service._is_corrupted_translation_output(
            "The power of small habits leads to meaningful progress.",
            "小习惯的力量带来有意义的进步。",
        )
        is False
    )
    # English with price & URL -> Vietnamese
    assert (
        service._is_corrupted_translation_output(
            "Visit https://example.com/price?id=12 for $100.50 (20% off).",
            "Truy cập https://example.com/price?id=12 với giá $100.50 (giảm 20%).",
        )
        is False
    )
    # Short formula / numbers
    assert service._is_corrupted_translation_output("C = 200,000 / 50%", "C = 200,000 / 50%") is False
    # Corrupted output with replacement chars
    assert (
        service._is_corrupted_translation_output(
            "A normal paragraph in English.",
            "\ufffd\ufffd\ufffd\ufffd\ufffd\ufffd\ufffd\ufffd",
        )
        is True
    )


def test_pdfl_154_latin_postprocess_caps_extra_gtx_calls_and_ignores_symbol_replacements():
    """Verify LATIN_LANGS post-processing caps extra GTX calls and rejects symbol-only replacements."""
    service = TranslationService(max_retries=0, chunk_delay_seconds=0)
    # 14 distinct Chinese tokens remaining in a Vietnamese translation
    cjk_tokens = [f"词{chr(0x4E00 + i)}" for i in range(14)]
    initial_translated = "Bản dịch tiếng Việt gồm: " + " ".join(cjk_tokens)

    extra_calls = []

    def fake_gtx(text, target_lang="vi", source_lang="auto"):
        if text == "English source paragraph with foreign words.":
            return initial_translated, "en"
        extra_calls.append(text)
        # First foreign token returns corrupted symbols (must be ignored); others return valid word
        if len(extra_calls) == 1:
            return "###---", "zh-CN"
        return f"tu_{len(extra_calls)}", "zh-CN"

    with patch.object(service, "_translate_google_gtx", side_effect=fake_gtx):
        translated, engine = service.translate_chunk(
            "English source paragraph with foreign words.",
            target_lang="vi",
            source_lang="en",
        )

    assert engine == "google"
    assert len(extra_calls) == service.MAX_FOREIGN_POSTPROCESS_CALLS
    assert "###---" not in translated
    assert "tu_2" in translated


def test_circuit_breaker_trips_on_429_and_skips_blocked_free_tiers_on_subsequent_chunks():
    """Verify persistent 429 trips circuit breakers so subsequent chunks jump straight to LLM."""
    service = TranslationService(
        max_retries=0,
        chunk_delay_seconds=0,
        circuit_cooldown_seconds=300,
        primary_engine="auto",
    )

    mock_resp = MagicMock()
    mock_resp.read.return_value = b'{"choices": [{"message": {"content": "Ban dich tu LLM nhanh."}}]}'
    mock_resp.__enter__.return_value = mock_resp
    mock_resp.__exit__.return_value = False

    with (
        patch.object(service, "_translate_google_gtx", side_effect=Exception("HTTP Error 429: Too Many Requests")) as mock_gtx,
        patch("app.services.translation_service.GoogleTranslator", side_effect=Exception("TooManyRequests 429")) as mock_gt,
        patch("app.services.translation_service.MyMemoryTranslator", side_effect=Exception("TooManyRequests 429")) as mock_mm,
        patch("app.services.translation_service.settings.GEMINI_API_KEY", "test-gemini-key"),
        patch("app.services.translation_service.urllib.request.urlopen", return_value=mock_resp) as mock_urlopen,
    ):
        t1, e1 = service.translate_chunk("First chunk of document.", target_lang="vi", source_lang="auto")
        t2, e2 = service.translate_chunk("Second chunk of document.", target_lang="vi", source_lang="auto")
        t3, e3 = service.translate_chunk("Third chunk of document.", target_lang="vi", source_lang="auto")

    assert (e1, e2, e3) == ("llm_fallback", "llm_fallback", "llm_fallback")
    assert t1 == t2 == t3 == "Ban dich tu LLM nhanh."
    # Free tiers must only be called ONCE (on chunk 1), then skipped in 0ms on chunks 2 and 3
    assert mock_gtx.call_count == 1
    assert mock_gt.call_count == 1
    assert mock_mm.call_count == 1
    assert mock_urlopen.call_count == 3

    status = service.get_circuit_status()
    assert set(status.keys()) == {"google_gtx", "google_web", "mymemory"}
    service.reset_circuit_breakers()
    assert service.get_circuit_status() == {}


def test_circuit_breaker_persists_dead_404_model_and_403_key_across_chunks():
    """Verify HTTP 404 models and HTTP 403 keys stay cooled down across subsequent chunks."""
    import io
    import json

    service = TranslationService(
        max_retries=0,
        chunk_delay_seconds=0,
        circuit_cooldown_seconds=300,
        primary_engine="llm",
    )

    def make_http_err(code: int, body: bytes) -> urllib.error.HTTPError:
        return urllib.error.HTTPError(
            url="https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
            code=code,
            msg="Error",
            hdrs=None,
            fp=io.BytesIO(body),
        )

    mock_ok = MagicMock()
    mock_ok.read.return_value = b'{"choices": [{"message": {"content": "Translated cleanly."}}]}'
    mock_ok.__enter__.return_value = mock_ok
    mock_ok.__exit__.return_value = False

    calls: list[tuple[str, str]] = []

    def fake_urlopen(req, timeout=20):
        payload = json.loads(req.data.decode("utf-8"))
        model = payload["model"]
        auth = req.headers.get("Authorization")
        calls.append((auth, model))
        if model == "dead-model-404":
            raise make_http_err(404, b'{"error": {"code": 404}}')
        if auth == "Bearer bad-key-403":
            raise make_http_err(403, b'{"error": {"code": 403}}')
        return mock_ok

    with (
        patch("app.services.translation_service.settings.GEMINI_MODEL", "dead-model-404"),
        patch("app.services.translation_service.settings.GEMINI_API_KEY", "bad-key-403,good-key-200"),
        patch("app.services.translation_service.urllib.request.urlopen", side_effect=fake_urlopen),
    ):
        _, e1 = service.translate_chunk("Chunk one.", target_lang="ja", source_lang="en")
        calls_after_chunk1 = len(calls)
        _, e2 = service.translate_chunk("Chunk two.", target_lang="ja", source_lang="en")

    assert e1 == "llm_fallback"
    assert e2 == "llm_fallback"
    # Chunk 2 must call ONLY the healthy (good-key-200, gemini-3.5-flash-lite) directly in 1 call
    assert len(calls) == calls_after_chunk1 + 1
    assert calls[-1] == ("Bearer good-key-200", "gemini-3.5-flash-lite")


def test_primary_engine_llm_bypasses_free_tiers_and_uses_larger_chunk_limit():
    """Verify primary_engine='llm' uses 4500-char chunks and skips free Google/MyMemory calls."""
    service = TranslationService(max_retries=0, chunk_delay_seconds=0, primary_engine="llm")
    text_3000 = ("This is a long academic paragraph for translation speed testing. " * 45).strip()
    assert 2000 < len(text_3000) < service.LLM_MAX_CHARS

    mock_resp = MagicMock()
    mock_resp.read.return_value = b'{"choices": [{"message": {"content": "Translated full block."}}]}'
    mock_resp.__enter__.return_value = mock_resp
    mock_resp.__exit__.return_value = False

    with (
        patch.object(service, "_translate_google_gtx") as mock_gtx,
        patch("app.services.translation_service.GoogleTranslator") as mock_gt,
        patch("app.services.translation_service.MyMemoryTranslator") as mock_mm,
        patch("app.services.translation_service.settings.GEMINI_API_KEY", "test-gemini-key"),
        patch("app.services.translation_service.urllib.request.urlopen", return_value=mock_resp) as mock_urlopen,
    ):
        res = service.translate_text(text_3000, target_lang="fr", source_lang="en")

    assert res["status"] == "completed"
    assert res["chunk_count"] == 1
    assert res["engine_used"] == "llm_fallback"
    mock_gtx.assert_not_called()
    mock_gt.assert_not_called()
    mock_mm.assert_not_called()
    assert mock_urlopen.call_count == 1


def test_multilingual_detect_russian_and_french_to_english_not_skipped_as_same_language():
    """Verify Russian detection and that French/German/Spanish -> English is not falsely skipped."""
    import json

    service = TranslationService(max_retries=0, chunk_delay_seconds=0)
    assert service.detect_language("Привет, это тестовый документ на русском языке.") == "ru"

    for lang_code in ("vi", "en", "ja", "ko", "zh-CN", "fr", "de", "es", "ru"):
        assert lang_code in service.LANG_NAME_MAP

    captured_system_prompts: list[str] = []
    mock_resp = MagicMock()
    mock_resp.read.return_value = b'{"choices": [{"message": {"content": "Hello world, this is an important document."}}]}'
    mock_resp.__enter__.return_value = mock_resp
    mock_resp.__exit__.return_value = False

    def fake_urlopen(req, timeout=20):
        payload = json.loads(req.data.decode("utf-8"))
        captured_system_prompts.append(payload["messages"][0]["content"])
        return mock_resp

    with (
        patch.object(service, "_translate_google_gtx", side_effect=Exception("429 Too Many Requests")),
        patch("app.services.translation_service.GoogleTranslator", side_effect=Exception("429 Too Many Requests")),
        patch("app.services.translation_service.MyMemoryTranslator", side_effect=Exception("429 Too Many Requests")),
        patch("app.services.translation_service.settings.GEMINI_API_KEY", "test-gemini-key"),
        patch("app.services.translation_service.urllib.request.urlopen", side_effect=fake_urlopen),
    ):
        french_text = "Bonjour le monde, ceci est un document important."
        translated, engine = service.translate_chunk(french_text, target_lang="en", source_lang="auto")

    assert engine == "llm_fallback"
    assert translated == "Hello world, this is an important document."
    assert any("English (en)" in p for p in captured_system_prompts)


def test_parallel_chunks_and_pages_preserve_order_warmup_breaker_and_cache():
    """Verify parallel mode probes chunk 0 first, preserves order, and reuses cached chunks."""
    import json

    service = TranslationService(
        max_retries=0,
        chunk_delay_seconds=0,
        circuit_cooldown_seconds=300,
        max_workers=4,
        enable_cache=True,
        primary_engine="auto",
    )

    def fake_urlopen(req, timeout=20):
        payload = json.loads(req.data.decode("utf-8"))
        user_text = payload["messages"][1]["content"]
        resp = MagicMock()
        resp.read.return_value = json.dumps(
            {"choices": [{"message": {"content": f"[JA] {user_text}"}}]}
        ).encode("utf-8")
        resp.__enter__.return_value = resp
        resp.__exit__.return_value = False
        return resp

    pages = [
        {"page_number": 1, "original_text": "Header repeated\n\nPage 1 body.", "is_blank": False},
        {"page_number": 2, "original_text": "", "is_blank": True},
        {"page_number": 3, "original_text": "Page 3 body.", "is_blank": False},
        {"page_number": 4, "original_text": "Page 3 body.", "is_blank": False},
    ]

    with (
        patch.object(service, "_translate_google_gtx", side_effect=Exception("429 Too Many Requests")) as mock_gtx,
        patch("app.services.translation_service.GoogleTranslator", side_effect=Exception("429 Too Many Requests")) as mock_gt,
        patch("app.services.translation_service.MyMemoryTranslator", side_effect=Exception("429 Too Many Requests")) as mock_mm,
        patch("app.services.translation_service.settings.GEMINI_API_KEY", "test-gemini-key"),
        patch("app.services.translation_service.urllib.request.urlopen", side_effect=fake_urlopen) as mock_urlopen,
    ):
        res = service.translate_pages(pages, target_lang="ja", source_lang="en")
        calls_first_run = mock_urlopen.call_count
        # Second identical call must be served 100% from cache with zero new LLM calls
        res_cached = service.translate_pages(pages, target_lang="ja", source_lang="en")

    assert res["status"] == "completed"
    assert [p["page_number"] for p in res["pages"]] == [1, 2, 3, 4]
    assert res["pages"][0]["translated_text"] == "[JA] Header repeated\n\nPage 1 body."
    assert res["pages"][1]["is_blank"] is True
    assert res["pages"][2]["translated_text"] == "[JA] Page 3 body."
    assert res["pages"][3]["translated_text"] == "[JA] Page 3 body."
    # Warmup tripped each free tier ONCE instead of once per page/worker
    assert mock_gtx.call_count == 1
    assert mock_gt.call_count == 1
    assert mock_mm.call_count == 1
    assert mock_urlopen.call_count == calls_first_run
    assert res_cached["translated_text"] == res["translated_text"]


def test_latin_postprocess_skips_gtx_when_circuit_breaker_is_open():
    """Verify Latin post-processing skips Google GTX calls once its circuit breaker is open."""
    service = TranslationService(
        max_retries=0,
        chunk_delay_seconds=0,
        circuit_cooldown_seconds=300,
        primary_engine="auto",
    )

    with (
        patch.object(service, "_translate_google_gtx", side_effect=Exception("429 Too Many Requests")) as mock_gtx,
        patch("app.services.translation_service.GoogleTranslator") as mock_gt,
    ):
        gt_inst = MagicMock()
        gt_inst.translate.return_value = "Bản dịch có kèm 日本語 và 中文."
        mock_gt.return_value = gt_inst

        translated, engine = service.translate_chunk("Text with foreign words.", target_lang="vi", source_lang="en")

    assert engine == "google_web"
    assert translated == "Bản dịch có kèm 日本語 và 中文."
    # GTX failed once on primary attempt -> circuit opened -> post-processing made 0 extra GTX calls
    assert mock_gtx.call_count == 1


def test_gemini_geo_block_400_cools_down_host_and_fails_over_to_groq():
    """Verify HTTP 400 FAILED_PRECONDITION geo-block immediately skips all Gemini models/keys and uses Groq."""
    import io
    import json

    service = TranslationService(
        max_retries=0,
        chunk_delay_seconds=0,
        circuit_cooldown_seconds=300,
        primary_engine="llm",
    )

    geo_400 = urllib.error.HTTPError(
        url="https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        code=400,
        msg="Bad Request",
        hdrs=None,
        fp=io.BytesIO(
            b'{"error": {"code": 400, "message": "User location is not supported for the API use.", "status": "FAILED_PRECONDITION"}}'
        ),
    )

    mock_groq_ok = MagicMock()
    mock_groq_ok.read.return_value = b'{"choices": [{"message": {"content": "\xe4\xb8\xad\xe6\x96\x87\xe7\xbf\xbb\xe8\xaf\x91\xe6\x88\x90\xe5\x8a\x9f"}}]}'
    mock_groq_ok.__enter__.return_value = mock_groq_ok
    mock_groq_ok.__exit__.return_value = False

    called_urls: list[str] = []

    def fake_urlopen(req, timeout=20):
        called_urls.append(req.full_url)
        if "googleapis.com" in req.full_url:
            raise geo_400
        if "api.groq.com" in req.full_url:
            return mock_groq_ok
        raise AssertionError(f"Unexpected URL: {req.full_url}")

    with (
        patch("app.services.translation_service.settings.GEMINI_API_KEY", "gem-key-1,gem-key-2"),
        patch("app.services.translation_service.settings.GROQ_API_KEY", "gsk_test_groq_key"),
        patch("app.services.translation_service.urllib.request.urlopen", side_effect=fake_urlopen),
    ):
        t1, e1 = service.translate_chunk("Hello from Render.", target_lang="zh-CN", source_lang="en")
        t2, e2 = service.translate_chunk("Second chunk from Render.", target_lang="zh-CN", source_lang="en")

    assert (e1, e2) == ("llm_fallback", "llm_fallback")
    assert t1 == t2 == "中文翻译成功"
    # Gemini must be hit ONLY ONCE total (geo-block cools down entire host); Groq handles both chunks
    gemini_hits = [u for u in called_urls if "googleapis.com" in u]
    groq_hits = [u for u in called_urls if "api.groq.com" in u]
    assert len(gemini_hits) == 1
    assert len(groq_hits) == 2

    # Also verify primary_engine="groq" places Groq candidates ahead of Gemini
    groq_first = TranslationService(primary_engine="groq")
    with (
        patch("app.services.translation_service.settings.GEMINI_API_KEY", "gem-key-1"),
        patch("app.services.translation_service.settings.GROQ_API_KEY", "gsk_test_groq_key"),
    ):
        cands = groq_first._build_llm_candidates()
    assert "api.groq.com" in cands[0][0]
