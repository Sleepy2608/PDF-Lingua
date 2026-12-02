import json
import re
import socket
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from typing import Any

from deep_translator import GoogleTranslator, MyMemoryTranslator

from app.core.config import settings
from app.core.logger import logger


class TranslationService:
    DEFAULT_MAX_CHARS = 1500
    MYMEMORY_MAX_CHARS = 450
    GTX_TIMEOUT_SECONDS = 15
    DEFAULT_MAX_RETRIES = 2
    DEFAULT_RETRY_BACKOFF_SECONDS = 0.4
    DEFAULT_CHUNK_DELAY_SECONDS = 0.2
    MAX_FOREIGN_POSTPROCESS_CALLS = 10

    MYMEMORY_LANG_MAP = {
        "en": "en-US",
        "vi": "vi-VN",
        "fr": "fr-FR",
        "de": "de-DE",
        "es": "es-ES",
        "ja": "ja-JP",
        "ko": "ko-KR",
        "zh": "zh-CN",
        "zh-CN": "zh-CN",
        "zh-TW": "zh-TW",
        "ru": "ru-RU",
    }

    LANG_ALIAS_MAP = {
        "auto": "auto",
        "en": "en",
        "en-us": "en",
        "en-gb": "en",
        "vi": "vi",
        "vi-vn": "vi",
        "fr": "fr",
        "fr-fr": "fr",
        "de": "de",
        "de-de": "de",
        "es": "es",
        "es-es": "es",
        "ja": "ja",
        "ja-jp": "ja",
        "ko": "ko",
        "ko-kr": "ko",
        "ru": "ru",
        "ru-ru": "ru",
        "zh": "zh-CN",
        "zh-cn": "zh-CN",
        "zh_cn": "zh-CN",
        "zh-hans": "zh-CN",
        "zh-sg": "zh-CN",
        "zh-tw": "zh-TW",
        "zh_tw": "zh-TW",
        "zh-hant": "zh-TW",
        "zh-hk": "zh-TW",
    }

    MYMEMORY_ERROR_MARKERS = (
        "MYMEMORY WARNING",
        "QUERY LENGTH LIMIT EXCEEDED",
        "INVALID TARGET LANGUAGE",
        "INVALID SOURCE LANGUAGE",
        "PLEASE SELECT TWO DISTINCT LANGUAGES",
        "NO QUERY SPECIFIED",
        "YOU USED ALL AVAILABLE FREE TRANSLATIONS",
    )

    VI_CHARS = set("àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ")
    NON_LATIN_SCRIPTS = r"[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\u0400-\u04ff\u0600-\u06ff]+"
    LATIN_LANGS = {"en", "vi", "fr", "de", "es", "it", "pt", "nl"}

    def __init__(
        self,
        default_target_lang: str = "vi",
        max_retries: int = DEFAULT_MAX_RETRIES,
        retry_backoff_seconds: float = DEFAULT_RETRY_BACKOFF_SECONDS,
        chunk_delay_seconds: float = DEFAULT_CHUNK_DELAY_SECONDS,
        gtx_timeout: int = GTX_TIMEOUT_SECONDS,
    ):
        self.default_target_lang = self.normalize_lang_code(default_target_lang)
        self.max_retries = max(0, int(max_retries))
        self.retry_backoff_seconds = max(0.0, float(retry_backoff_seconds))
        self.chunk_delay_seconds = max(0.0, float(chunk_delay_seconds))
        self.gtx_timeout = max(1, int(gtx_timeout))

    def normalize_lang_code(
        self,
        lang: str | None,
        provider: str = "canonical",
        *,
        is_source: bool = False,
    ) -> str:
        raw = (lang or "").strip()
        if not raw:
            canonical = "auto" if is_source else getattr(self, "default_target_lang", "vi")
        else:
            canonical = self.LANG_ALIAS_MAP.get(raw.lower(), raw)

        if provider == "mymemory":
            if canonical == "auto":
                return "en-US"
            return self.MYMEMORY_LANG_MAP.get(
                canonical,
                self.MYMEMORY_LANG_MAP.get(canonical.split("-")[0], "en-US" if is_source else "vi-VN"),
            )

        if provider == "azure":
            if canonical == "zh-CN":
                return "zh-Hans"
            if canonical == "zh-TW":
                return "zh-Hant"

        return canonical

    def is_isolated_char_list(self, text: str) -> bool:
        lines = [line.strip() for line in text.strip().splitlines() if line.strip()]
        if not lines:
            return False
        for line in lines:
            tokens = line.split()
            if len(tokens) < 3 or not all(len(t) == 1 for t in tokens):
                return False
        return True

    def get_script_category(self, text: str) -> str:
        if self.is_isolated_char_list(text):
            return "alphabet_list"
        if re.search(r"[\u3040-\u30ff]", text):
            return "ja"
        if re.search(r"[\uac00-\ud7af]", text):
            return "ko"
        if re.search(r"[\u4e00-\u9fff]", text):
            return "zh"
        if re.search(r"[\u0400-\u04ff]", text):
            return "ru"
        if re.search(r"[\u0600-\u06ff]", text):
            return "ar"
        lower = text.lower()
        if any(c in self.VI_CHARS for c in lower):
            return "vi"
        return "latin"

    def detect_language(self, text: str) -> str:
        if not text:
            return "en"
        lower = text.lower()
        if any(c in self.VI_CHARS for c in lower):
            return "vi"
        if re.search(r"[\u3040-\u30ff]", text):
            return "ja"
        if re.search(r"[\uac00-\ud7af]", text):
            return "ko"
        if re.search(r"[\u4e00-\u9fff]", text):
            return "zh-CN"
        return "en"

    def _pack_units(
        self,
        units: list[str],
        max_chars: int,
        join_sep: str,
        oversized_splitter: Any = None,
    ) -> list[tuple[str, str]]:
        """
        Pack sequential text units into chunks <= max_chars while preserving the exact
        join separator between consecutive fragments.
        Returns list of (chunk_text, separator_before_chunk).
        """
        packed: list[tuple[str, str]] = []
        current = ""
        current_sep = ""

        for raw_unit in units:
            unit = raw_unit.strip()
            if not unit:
                continue

            if len(unit) > max_chars:
                if current:
                    packed.append((current, current_sep))
                    current = ""
                    current_sep = ""

                if oversized_splitter is not None:
                    sub_pieces = oversized_splitter(unit, max_chars)
                else:
                    sub_pieces = [
                        (unit[i : i + max_chars], "" if i > 0 else "")
                        for i in range(0, len(unit), max_chars)
                    ]

                for idx, (piece_text, piece_sep) in enumerate(sub_pieces):
                    if not piece_text:
                        continue
                    effective_sep = join_sep if (idx == 0 and packed) else piece_sep
                    packed.append((piece_text, effective_sep))
                continue

            if not current:
                current = unit
                current_sep = join_sep if packed else ""
            elif len(current) + len(join_sep) + len(unit) <= max_chars:
                current = f"{current}{join_sep}{unit}"
            else:
                packed.append((current, current_sep))
                current = unit
                current_sep = join_sep

        if current:
            packed.append((current, current_sep))

        return packed

    def _split_by_hard_chars(self, text: str, max_chars: int) -> list[tuple[str, str]]:
        return [
            (text[i : i + max_chars], "")
            for i in range(0, len(text), max_chars)
            if text[i : i + max_chars]
        ]

    def _split_by_words(self, text: str, max_chars: int) -> list[tuple[str, str]]:
        words = text.split()
        if len(words) <= 1:
            return self._split_by_hard_chars(text, max_chars)
        return self._pack_units(words, max_chars, " ", oversized_splitter=self._split_by_hard_chars)

    def _split_by_clauses(self, text: str, max_chars: int) -> list[tuple[str, str]]:
        clauses = [c.strip() for c in re.split(r"(?<=[,;:])\s+|(?<=[，；、：])", text) if c.strip()]
        if len(clauses) <= 1:
            return self._split_by_words(text, max_chars)
        join_sep = "" if re.search(r"[\u3040-\u30ff\u4e00-\u9fff]", text) and " " not in text else " "
        return self._pack_units(clauses, max_chars, join_sep, oversized_splitter=self._split_by_words)

    def _split_by_sentences(self, text: str, max_chars: int) -> list[tuple[str, str]]:
        sentences = [
            s.strip()
            for s in re.split(r"(?<=[.!?])\s+|(?<=[。！？])\s*", text)
            if s.strip()
        ]
        if len(sentences) <= 1:
            return self._split_by_clauses(text, max_chars)
        join_sep = "" if re.search(r"[\u3040-\u30ff\u4e00-\u9fff]", text) and " " not in text else " "
        return self._pack_units(sentences, max_chars, join_sep, oversized_splitter=self._split_by_clauses)

    def _split_oversized_paragraph(self, para: str, max_chars: int) -> list[tuple[str, str]]:
        lines = [line.strip() for line in para.splitlines() if line.strip()]
        if len(lines) > 1:
            return self._pack_units(lines, max_chars, "\n", oversized_splitter=self._split_by_sentences)
        return self._split_by_sentences(para, max_chars)

    def _chunk_text_with_separators(
        self,
        text: str,
        max_chars: int = DEFAULT_MAX_CHARS,
    ) -> list[tuple[str, str]]:
        if not text or not text.strip():
            return []

        safe_max = max(1, int(max_chars))
        paragraphs = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
        result: list[tuple[str, str]] = []
        current_chunk = ""
        current_cat = ""

        for para in paragraphs:
            para_cat = self.get_script_category(para)

            if len(para) > safe_max:
                if current_chunk:
                    result.append((current_chunk, "\n\n" if result else ""))
                    current_chunk = ""
                    current_cat = ""

                sub_pieces = self._split_oversized_paragraph(para, safe_max)
                for idx, (piece_text, piece_sep) in enumerate(sub_pieces):
                    if not piece_text:
                        continue
                    sep_before = ("\n\n" if result else "") if idx == 0 else piece_sep
                    result.append((piece_text, sep_before))
            else:
                if (
                    current_chunk
                    and para_cat == current_cat
                    and para_cat != "alphabet_list"
                    and len(current_chunk) + len(para) + 2 <= safe_max
                ):
                    current_chunk = f"{current_chunk}\n\n{para}"
                else:
                    if current_chunk:
                        result.append((current_chunk, "\n\n" if result else ""))
                    current_chunk = para
                    current_cat = para_cat

        if current_chunk:
            result.append((current_chunk, "\n\n" if result else ""))

        return result

    def _join_translated_pieces(self, pieces: list[tuple[str, str]]) -> str:
        if not pieces:
            return ""
        out_parts: list[str] = []
        for idx, (text_part, sep_before) in enumerate(pieces):
            if idx == 0:
                out_parts.append(text_part)
            else:
                out_parts.append(f"{sep_before}{text_part}")
        return "".join(out_parts)

    def chunk_text(self, text: str, max_chars: int = DEFAULT_MAX_CHARS) -> list[str]:
        return [chunk for chunk, _ in self._chunk_text_with_separators(text, max_chars=max_chars)]

    @staticmethod
    def _is_retryable_error(exc: Exception) -> bool:
        if isinstance(exc, (TimeoutError, socket.timeout)):
            return True
        if isinstance(exc, urllib.error.HTTPError) and exc.code in (429, 500, 502, 503, 504):
            return True
        msg = str(exc).lower()
        return any(
            token in msg
            for token in (
                "timed out",
                "timeout",
                "429",
                "too many requests",
                "rate limit",
                "temporarily unavailable",
            )
        )

    def _execute_with_retry(self, fn: Any, provider_label: str) -> Any:
        attempts = self.max_retries + 1
        last_exc: Exception | None = None
        for attempt in range(attempts):
            try:
                return fn()
            except Exception as exc:
                last_exc = exc
                if attempt < self.max_retries and self._is_retryable_error(exc):
                    delay = self.retry_backoff_seconds * (2 ** attempt)
                    logger.warning(
                        f"[Translation] {provider_label} transient error (attempt {attempt + 1}/{attempts}): {exc}. "
                        f"Retrying in {delay:.2f}s..."
                    )
                    if delay > 0:
                        time.sleep(delay)
                    continue
                raise
        if last_exc is not None:
            raise last_exc

    @classmethod
    def _is_provider_error_response(cls, text: str | None) -> bool:
        if not text:
            return False
        upper = text.strip().upper()
        return any(marker in upper for marker in cls.MYMEMORY_ERROR_MARKERS)

    @classmethod
    def _is_corrupted_translation_output(cls, source_text: str, translated_text: str | None) -> bool:
        """
        Kiểm tra hậu kiểm phát hiện bản dịch bất thường (ví dụ đầu vào là văn bản ngôn ngữ
        tự nhiên nhưng kết quả dịch trả về toàn ký hiệu dấu câu như # . / ? - hoặc ký tự
        lỗi encoding). Không từ chối các đầu vào ngắn, số liệu, công thức hay URL hợp lệ.
        """
        if not translated_text or not str(translated_text).strip():
            return True

        out_non_ws = [c for c in str(translated_text) if not c.isspace()]
        if not out_non_ws:
            return True

        out_unreliable = sum(
            1
            for c in out_non_ws
            if (
                c == "\ufffd"
                or (ord(c) < 32 and c not in ("\n", "\t", "\r"))
                or (0xE000 <= ord(c) <= 0xF8FF)
                or (0xF0000 <= ord(c) <= 0xFFFFD)
            )
        )
        if out_unreliable / len(out_non_ws) >= 0.25:
            return True

        src_non_ws = [c for c in (source_text or "") if not c.isspace()]
        if len(src_non_ws) < 12:
            return False

        src_letter_ratio = sum(1 for c in src_non_ws if c.isalpha()) / len(src_non_ws)
        if src_letter_ratio < 0.4:
            return False

        out_alnum = sum(1 for c in out_non_ws if c.isalnum())
        out_letters = sum(1 for c in out_non_ws if c.isalpha())
        out_symbols = len(out_non_ws) - out_alnum

        if out_letters == 0:
            return True

        if len(out_non_ws) >= 8 and (out_symbols / len(out_non_ws)) >= 0.65 and (out_letters / len(out_non_ws)) <= 0.20:
            return True

        return False

    def _translate_google_gtx(self, chunk: str, target_lang: str, source_lang: str = "auto") -> tuple[str, str]:
        norm_target = self.normalize_lang_code(target_lang, provider="google")
        norm_source = self.normalize_lang_code(source_lang, provider="google", is_source=True)
        query_params = urllib.parse.urlencode(
            {
                "client": "gtx",
                "sl": norm_source,
                "tl": norm_target,
                "dt": "t",
            }
        )
        url = f"https://translate.googleapis.com/translate_a/single?{query_params}"
        body = urllib.parse.urlencode({"q": chunk}).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=body,
            method="POST",
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
                "Content-Type": "application/x-www-form-urlencoded; charset=utf-8",
            },
        )
        with urllib.request.urlopen(req, timeout=self.gtx_timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            if not isinstance(data, list) or not data or not isinstance(data[0], list):
                raise ValueError("Invalid Google GTX JSON payload structure.")
            translated = "".join(
                [item[0] for item in data[0] if isinstance(item, list) and item and item[0]]
            )
            detected = data[2] if len(data) > 2 and data[2] else norm_source
            return translated, detected

    def _translate_mymemory(self, chunk: str, mm_source: str, mm_target: str) -> str:
        sub_pieces = self._chunk_text_with_separators(chunk, max_chars=self.MYMEMORY_MAX_CHARS)
        if not sub_pieces:
            return ""

        translated_pieces: list[tuple[str, str]] = []
        for idx, (sub_text, sep_before) in enumerate(sub_pieces):
            if idx > 0 and self.chunk_delay_seconds > 0:
                time.sleep(min(self.chunk_delay_seconds, 0.2))

            sub_res = self._execute_with_retry(
                lambda st=sub_text: MyMemoryTranslator(source=mm_source, target=mm_target).translate(st),
                provider_label="MyMemory",
            )
            if not sub_res or not str(sub_res).strip():
                raise ValueError("MyMemory returned empty translation.")
            if self._is_provider_error_response(str(sub_res)):
                raise ValueError(f"MyMemory returned error response: {str(sub_res)[:120]}")
            if self._is_corrupted_translation_output(sub_text, str(sub_res)):
                raise ValueError("MyMemory returned corrupted symbol-heavy output.")
            translated_pieces.append((str(sub_res), sep_before))

        return self._join_translated_pieces(translated_pieces)

    @staticmethod
    def _split_api_keys(raw_value: str | None) -> list[str]:
        placeholder_keys = {"", "your-bai-api-key-here", "your-api-key", "changeme"}
        if not raw_value:
            return []
        return [
            k.strip()
            for k in re.split(r"[,;]", str(raw_value))
            if k.strip() and k.strip() not in placeholder_keys
        ]

    def _translate_azure(self, chunk: str, target_lang: str, source_lang: str = "auto") -> str:
        """Translate text via Microsoft Azure AI Translator (v3.0)."""
        keys = self._split_api_keys(getattr(settings, "AZURE_TRANSLATOR_KEY", ""))
        if not keys:
            return ""

        endpoint = (
            getattr(settings, "AZURE_TRANSLATOR_ENDPOINT", "")
            or "https://api.cognitive.microsofttranslator.com"
        ).rstrip("/")
        region = (getattr(settings, "AZURE_TRANSLATOR_REGION", "") or "").strip()
        azure_target = self.normalize_lang_code(target_lang, provider="azure")
        azure_source = self.normalize_lang_code(source_lang, provider="azure", is_source=True)

        params = {"api-version": "3.0", "to": azure_target}
        if azure_source and azure_source != "auto":
            params["from"] = azure_source
        url = f"{endpoint}/translate?{urllib.parse.urlencode(params)}"
        body = json.dumps([{"text": chunk}]).encode("utf-8")

        last_exc: Exception | None = None
        for api_key in keys:
            headers = {
                "Content-Type": "application/json",
                "Ocp-Apim-Subscription-Key": api_key,
            }
            if region:
                headers["Ocp-Apim-Subscription-Region"] = region
            req = urllib.request.Request(url, data=body, headers=headers, method="POST")
            try:
                with urllib.request.urlopen(req, timeout=self.gtx_timeout) as resp:
                    raw = resp.read().decode("utf-8", errors="replace")
                data = json.loads(raw)
                if isinstance(data, list) and data:
                    translations = data[0].get("translations") or []
                    if translations:
                        text = str(translations[0].get("text") or "").strip()
                        if text:
                            return text
            except urllib.error.HTTPError as exc:
                err_body = exc.read().decode("utf-8", errors="replace")[:300]
                logger.warning("[Translation] Azure Translator HTTP %s: %s", exc.code, err_body)
                last_exc = exc
            except Exception as exc:
                last_exc = exc

        if last_exc:
            raise last_exc
        return ""

    def _translate_google_cloud(self, chunk: str, target_lang: str, source_lang: str = "auto") -> str:
        """Translate text via Google Cloud Translation API (v2)."""
        keys = self._split_api_keys(getattr(settings, "GOOGLE_TRANSLATE_API_KEY", ""))
        if not keys:
            return ""

        payload: dict[str, Any] = {
            "q": chunk,
            "target": self.normalize_lang_code(target_lang, provider="google"),
            "format": "text",
        }
        norm_source = self.normalize_lang_code(source_lang, provider="google", is_source=True)
        if norm_source and norm_source != "auto":
            payload["source"] = norm_source
        body = json.dumps(payload).encode("utf-8")

        last_exc: Exception | None = None
        for api_key in keys:
            url = f"https://translation.googleapis.com/language/translate/v2?key={urllib.parse.quote(api_key, safe='')}"
            req = urllib.request.Request(
                url,
                data=body,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=self.gtx_timeout) as resp:
                    raw = resp.read().decode("utf-8", errors="replace")
                data = json.loads(raw)
                translations = ((data.get("data") or {}).get("translations") or [])
                if translations:
                    text = str(translations[0].get("translatedText") or "").strip()
                    if text:
                        return text
            except urllib.error.HTTPError as exc:
                err_body = exc.read().decode("utf-8", errors="replace")[:300]
                logger.warning("[Translation] Google Cloud Translate HTTP %s: %s", exc.code, err_body)
                last_exc = exc
            except Exception as exc:
                last_exc = exc

        if last_exc:
            raise last_exc
        return ""

    def _build_llm_candidates(self) -> list[tuple[str, str, str]]:
        """Build ordered (base_url, api_key, model) candidates prioritizing Gemini first."""
        candidates: list[tuple[str, str, str]] = []

        gemini_keys = self._split_api_keys(settings.GEMINI_API_KEY)
        if gemini_keys:
            gemini_base = (
                settings.GEMINI_BASE_URL or "https://generativelanguage.googleapis.com/v1beta/openai"
            ).rstrip("/")
            gemini_models: list[str] = []
            for m in (settings.GEMINI_MODEL, "gemini-2.5-flash", "gemini-2.0-flash"):
                if m and m not in gemini_models:
                    gemini_models.append(m)
            for key in gemini_keys:
                for model in gemini_models:
                    candidates.append((gemini_base, key, model))

        bai_keys = self._split_api_keys(settings.BAI_API_KEY)
        if bai_keys:
            bai_base = (settings.BAI_BASE_URL or "https://api.b.ai/v1").rstrip("/")
            bai_model = settings.BAI_MODEL_CHAT or "gpt-5-mini"
            for key in bai_keys:
                candidates.append((bai_base, key, bai_model))

        openai_keys = self._split_api_keys(settings.OPENAI_API_KEY)
        for key in openai_keys:
            candidates.append(("https://api.openai.com/v1", key, "gpt-4o-mini"))

        return candidates

    def _resolve_llm_credentials(self) -> tuple[str, str, str] | None:
        """Return (base_url, api_key, model) for the first configured LLM candidate, or None."""
        candidates = self._build_llm_candidates()
        return candidates[0] if candidates else None

    def _translate_via_llm(self, chunk: str, target_lang: str, source_lang: str = "auto") -> str:
        """Authenticated LLM translation fallback immune to shared cloud IP blocks."""
        candidates = self._build_llm_candidates()
        if not candidates:
            return ""

        src_hint = f"from {source_lang} " if source_lang and source_lang != "auto" else ""
        messages = [
            {
                "role": "system",
                "content": (
                    f"You are a precise academic translator. Translate the user text {src_hint}to '{target_lang}'. "
                    "Preserve line breaks, numbers, markdown, and structure. Output ONLY the translated text."
                ),
            },
            {"role": "user", "content": chunk},
        ]

        last_exc: Exception | None = None
        for base_url, api_key, model in candidates:
            endpoint = f"{base_url}/chat/completions"
            payload: dict[str, Any] = {
                "model": model,
                "messages": messages,
            }
            if not any(tag in model.lower() for tag in ("gpt-5", "o1", "o3", "o4")):
                payload["temperature"] = 0.1

            req = urllib.request.Request(
                endpoint,
                data=json.dumps(payload).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {api_key}",
                },
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=20) as resp:
                    raw = resp.read().decode("utf-8", errors="replace")
                data = json.loads(raw)
                choices = data.get("choices") or []
                if not choices:
                    continue
                content = (choices[0].get("message") or {}).get("content") or ""
                text = str(content).strip()
                if text:
                    return text
            except urllib.error.HTTPError as exc:
                err_body = exc.read().decode("utf-8", errors="replace")[:300]
                logger.warning(
                    "[Translation] LLM fallback (%s) HTTP %s: %s",
                    model,
                    exc.code,
                    err_body,
                )
                last_exc = exc
            except Exception as exc:
                last_exc = exc

        if last_exc:
            raise last_exc
        return ""

    def translate_chunk(self, chunk: str, target_lang: str, source_lang: str = "auto") -> tuple[str, str]:
        if not chunk.strip():
            return "", "none"

        if self.is_isolated_char_list(chunk):
            return chunk, "preserved_characters"

        norm_target = self.normalize_lang_code(target_lang, provider="google")
        norm_source = self.normalize_lang_code(source_lang, provider="google", is_source=True)

        if norm_source != "auto" and norm_source == norm_target:
            return chunk, "same_language"

        translated = ""
        engine = "none"

        try:
            candidate, _detected = self._execute_with_retry(
                lambda: self._translate_google_gtx(chunk, target_lang=norm_target, source_lang=norm_source),
                provider_label="Google GTX",
            )
            if candidate and candidate.strip():
                if self._is_provider_error_response(candidate) or self._is_corrupted_translation_output(chunk, candidate):
                    logger.warning(
                        "[Translation] Google GTX returned corrupted symbol-heavy output. Trying GoogleTranslator fallback."
                    )
                else:
                    translated = candidate
                    engine = "google"
        except Exception as e:
            logger.warning(f"[Translation] Google GTX endpoint failed: {e}. Trying GoogleTranslator fallback.")

        if not translated or not translated.strip():
            try:
                candidate = self._execute_with_retry(
                    lambda: GoogleTranslator(source=norm_source, target=norm_target).translate(chunk),
                    provider_label="GoogleTranslator",
                )
                if candidate and str(candidate).strip():
                    candidate_str = str(candidate)
                    if self._is_provider_error_response(candidate_str) or self._is_corrupted_translation_output(
                        chunk, candidate_str
                    ):
                        logger.warning(
                            "[Translation] GoogleTranslator returned corrupted symbol-heavy output. Trying MyMemory fallback."
                        )
                    else:
                        translated = candidate_str
                        engine = "google_web"
            except Exception as e:
                logger.warning(f"[Translation] GoogleTranslator failed: {e}. Trying MyMemory fallback.")

        if not translated or not translated.strip():
            try:
                detected = (
                    self.normalize_lang_code(self.detect_language(chunk), is_source=True)
                    if norm_source == "auto"
                    else norm_source
                )
                if detected == norm_target:
                    return chunk, "same_language"

                mm_source = self.normalize_lang_code(detected, provider="mymemory", is_source=True)
                mm_target = self.normalize_lang_code(norm_target, provider="mymemory")

                candidate = self._translate_mymemory(chunk, mm_source=mm_source, mm_target=mm_target)
                if candidate and candidate.strip():
                    if self._is_corrupted_translation_output(chunk, candidate):
                        logger.warning("[Translation] MyMemory returned corrupted symbol-heavy output.")
                    else:
                        translated = candidate
                        engine = "mymemory"
            except Exception as e:
                logger.error(f"[Translation] MyMemory fallback failed: {e}")

        if not translated or not translated.strip():
            try:
                candidate = self._translate_azure(chunk, target_lang=norm_target, source_lang=norm_source)
                if candidate and candidate.strip():
                    if self._is_corrupted_translation_output(chunk, candidate):
                        logger.warning("[Translation] Azure Translator returned corrupted symbol-heavy output.")
                    else:
                        translated = candidate
                        engine = "azure"
            except Exception as e:
                logger.error(f"[Translation] Azure Translator fallback failed: {e}")

        if not translated or not translated.strip():
            try:
                candidate = self._translate_google_cloud(chunk, target_lang=norm_target, source_lang=norm_source)
                if candidate and candidate.strip():
                    if self._is_corrupted_translation_output(chunk, candidate):
                        logger.warning("[Translation] Google Cloud Translate returned corrupted symbol-heavy output.")
                    else:
                        translated = candidate
                        engine = "google_cloud"
            except Exception as e:
                logger.error(f"[Translation] Google Cloud Translate fallback failed: {e}")

        if not translated or not translated.strip():
            try:
                candidate = self._translate_via_llm(chunk, target_lang=norm_target, source_lang=norm_source)
                if candidate and candidate.strip():
                    if self._is_corrupted_translation_output(chunk, candidate):
                        logger.warning("[Translation] LLM fallback returned corrupted symbol-heavy output.")
                    else:
                        translated = candidate
                        engine = "llm_fallback"
            except Exception as e:
                logger.error(f"[Translation] LLM fallback failed: {e}")

        if not translated or not translated.strip():
            return chunk, "fallback_raw"

        # Post-process foreign scripts if target is Latin-based (capped to prevent 429 storms)
        if norm_target in self.LATIN_LANGS:
            unique_foreign = list(dict.fromkeys(re.findall(self.NON_LATIN_SCRIPTS, translated)))
            unique_foreign.sort(key=len, reverse=True)
            for f_word in unique_foreign[: self.MAX_FOREIGN_POSTPROCESS_CALLS]:
                try:
                    f_trans, _ = self._translate_google_gtx(f_word, target_lang=norm_target, source_lang="auto")
                    if (
                        f_trans
                        and f_trans.strip()
                        and f_trans.strip() != f_word
                        and any(c.isalnum() for c in f_trans)
                        and not self._is_provider_error_response(f_trans)
                        and not self._is_corrupted_translation_output(f_word, f_trans)
                    ):
                        translated = translated.replace(f_word, f_trans.strip())
                except Exception:
                    pass

        return translated, engine

    def translate_text(
        self,
        text: str,
        target_lang: str | None = None,
        source_lang: str = "auto",
        max_chars: int = DEFAULT_MAX_CHARS,
    ) -> dict[str, Any]:
        target = self.normalize_lang_code(target_lang or self.default_target_lang)
        norm_source = self.normalize_lang_code(source_lang, is_source=True)

        if not text or not text.strip():
            return {
                "translated_text": "",
                "source_lang": norm_source,
                "target_lang": target,
                "chunk_count": 0,
                "failed_chunk_count": 0,
                "engine_used": "none",
                "status": "none",
            }

        chunks_with_seps = self._chunk_text_with_separators(text, max_chars=max_chars)
        translated_pieces: list[tuple[str, str]] = []
        engines_used: set[str] = set()
        translatable_chunks = 0
        failed_chunks = 0
        prev_used_network = False

        for idx, (chunk, sep_before) in enumerate(chunks_with_seps):
            if idx > 0 and prev_used_network and self.chunk_delay_seconds > 0:
                time.sleep(self.chunk_delay_seconds)

            translated_part, engine = self.translate_chunk(chunk, target_lang=target, source_lang=norm_source)
            translated_pieces.append((translated_part, sep_before))
            engines_used.add(engine)

            prev_used_network = engine not in ("none", "preserved_characters", "same_language")
            if engine != "none":
                translatable_chunks += 1
            if engine == "fallback_raw":
                failed_chunks += 1

        if translatable_chunks == 0:
            status = "none"
        elif failed_chunks == 0:
            status = "completed"
        elif failed_chunks < translatable_chunks:
            status = "partial"
        else:
            status = "failed"

        return {
            "translated_text": self._join_translated_pieces(translated_pieces),
            "source_lang": norm_source,
            "target_lang": target,
            "chunk_count": len(chunks_with_seps),
            "failed_chunk_count": failed_chunks,
            "engine_used": ", ".join(sorted(engines_used)),
            "status": status,
        }

    @staticmethod
    def _resolve_page_status(page_res: dict[str, Any], page_engine: str) -> str:
        explicit_status = page_res.get("status")
        if explicit_status in ("completed", "partial", "failed"):
            return str(explicit_status)

        engine_parts = [part.strip() for part in page_engine.split(",") if part.strip()]
        if not engine_parts:
            return "completed"
        if "fallback_raw" in engine_parts:
            if all(part == "fallback_raw" for part in engine_parts):
                return "failed"
            return "partial"
        return "completed"

    def translate_pages(
        self,
        pages: list[dict[str, Any]],
        target_lang: str | None = None,
        source_lang: str = "auto",
        max_chars: int = DEFAULT_MAX_CHARS,
    ) -> dict[str, Any]:
        """
        Dịch độc lập từng trang tài liệu có nội dung, bỏ qua trang trống
        nhưng vẫn giữ nguyên số thứ tự trang gốc và thông tin OCR.
        """
        target = self.normalize_lang_code(target_lang or self.default_target_lang)
        norm_source = self.normalize_lang_code(source_lang, is_source=True)

        if not pages:
            return {
                "pages": [],
                "original_text": "",
                "translated_text": "",
                "source_lang": norm_source,
                "target_lang": target,
                "chunk_count": 0,
                "engine_used": "none",
                "status": "none",
                "failed_pages": [],
            }

        translated_pages: list[dict[str, Any]] = []
        engines_used: set[str] = set()
        total_chunks = 0
        failed_pages: list[int] = []
        non_blank_statuses: list[str] = []

        for idx, page_item in enumerate(pages):
            raw_page_num = page_item.get("page_number")
            if raw_page_num is None:
                raw_page_num = page_item.get("page", idx + 1)
            try:
                page_number = max(1, int(raw_page_num))
            except (TypeError, ValueError):
                page_number = idx + 1

            if "original_text" in page_item and page_item.get("original_text") is not None:
                original_text = str(page_item.get("original_text") or "")
            else:
                original_text = str(page_item.get("text") or "")

            is_ocr_used = bool(page_item.get("is_ocr_used", False))
            raw_is_blank = bool(page_item.get("is_blank", False))
            is_empty = not original_text.strip()
            is_blank = raw_is_blank or is_empty
            updated_at = datetime.now(timezone.utc).isoformat()

            if is_blank:
                translated_pages.append({
                    "page_number": page_number,
                    "original_text": original_text,
                    "translated_text": "",
                    "is_ocr_used": is_ocr_used,
                    "is_blank": True,
                    "target_lang": target,
                    "engine_used": "none",
                    "status": "blank",
                    "updated_at": updated_at,
                })
                continue

            if max_chars != self.DEFAULT_MAX_CHARS:
                page_res = self.translate_text(
                    original_text,
                    target_lang=target,
                    source_lang=norm_source,
                    max_chars=max_chars,
                )
            else:
                page_res = self.translate_text(
                    original_text,
                    target_lang=target,
                    source_lang=norm_source,
                )

            page_translated = str(page_res.get("translated_text") or "")
            page_engine = str(page_res.get("engine_used") or "none")
            page_status = self._resolve_page_status(page_res, page_engine)
            total_chunks += int(page_res.get("chunk_count", 1) or 0)
            non_blank_statuses.append(page_status)
            if page_status in ("partial", "failed"):
                failed_pages.append(page_number)

            for part in page_engine.split(","):
                cleaned_engine = part.strip()
                if cleaned_engine and cleaned_engine != "none":
                    engines_used.add(cleaned_engine)

            translated_pages.append({
                "page_number": page_number,
                "original_text": original_text,
                "translated_text": page_translated,
                "is_ocr_used": is_ocr_used,
                "is_blank": False,
                "target_lang": target,
                "engine_used": page_engine,
                "status": page_status,
                "updated_at": updated_at,
            })

        combined_original = "\n\n".join(
            item["original_text"] for item in translated_pages if item["original_text"].strip()
        )
        combined_translated = "\n\n".join(
            item["translated_text"] for item in translated_pages if item["translated_text"].strip()
        )
        merged_engine = ", ".join(sorted(engines_used)) if engines_used else "none"

        if not non_blank_statuses:
            overall_status = "blank"
        elif all(st == "completed" for st in non_blank_statuses):
            overall_status = "completed"
        elif all(st == "failed" for st in non_blank_statuses):
            overall_status = "failed"
        else:
            overall_status = "partial"

        return {
            "pages": translated_pages,
            "original_text": combined_original,
            "translated_text": combined_translated,
            "source_lang": norm_source,
            "target_lang": target,
            "chunk_count": total_chunks,
            "engine_used": merged_engine,
            "status": overall_status,
            "failed_pages": failed_pages,
        }
