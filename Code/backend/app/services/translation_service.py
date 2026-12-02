import json
import re
import socket
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any

from deep_translator import GoogleTranslator, MyMemoryTranslator

from app.core.config import settings
from app.core.logger import logger


class TranslationService:
    DEFAULT_MAX_CHARS = 1500
    LLM_MAX_CHARS = 4500
    MYMEMORY_MAX_CHARS = 450
    GTX_TIMEOUT_SECONDS = 15
    DEFAULT_MAX_RETRIES = 2
    DEFAULT_RETRY_BACKOFF_SECONDS = 0.4
    DEFAULT_CHUNK_DELAY_SECONDS = 0.2
    DEFAULT_CIRCUIT_COOLDOWN_SECONDS = 300.0
    DEFAULT_LLM_KEY_429_COOLDOWN_SECONDS = 60.0
    DEFAULT_CACHE_MAX_SIZE = 512
    MAX_FOREIGN_POSTPROCESS_CALLS = 10

    LANG_NAME_MAP = {
        "vi": "Vietnamese",
        "en": "English",
        "ja": "Japanese",
        "ko": "Korean",
        "zh": "Simplified Chinese",
        "zh-CN": "Simplified Chinese",
        "zh-TW": "Traditional Chinese",
        "fr": "French",
        "de": "German",
        "es": "Spanish",
        "ru": "Russian",
    }

    DISTINCTIVE_SCRIPT_LANGS = {"vi", "ja", "ko", "zh-CN", "zh-TW", "ru"}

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
        circuit_cooldown_seconds: float | None = None,
        max_workers: int = 1,
        enable_cache: bool = False,
        primary_engine: str | None = None,
    ):
        self.default_target_lang = self.normalize_lang_code(default_target_lang)
        self.max_retries = max(0, int(max_retries))
        self.retry_backoff_seconds = max(0.0, float(retry_backoff_seconds))
        self.chunk_delay_seconds = max(0.0, float(chunk_delay_seconds))
        self.gtx_timeout = max(1, int(gtx_timeout))
        default_cd = getattr(
            settings,
            "TRANSLATION_CIRCUIT_COOLDOWN_SECONDS",
            self.DEFAULT_CIRCUIT_COOLDOWN_SECONDS,
        )
        self.circuit_cooldown_seconds = max(
            0.0,
            float(default_cd if circuit_cooldown_seconds is None else circuit_cooldown_seconds),
        )
        self.max_workers = max(1, int(max_workers))
        self.enable_cache = bool(enable_cache)
        self.primary_engine = (primary_engine or "").strip().lower() or None

        self._state_lock = threading.Lock()
        self._thread_local = threading.local()
        self._provider_cooldown_until: dict[str, float] = {}
        self._dead_llm_hosts: dict[str, float] = {}
        self._dead_llm_models: dict[tuple[str, str], float] = {}
        self._dead_llm_keys: dict[tuple[str, str], float] = {}
        self._translation_cache: OrderedDict[tuple[str, str, str], tuple[str, str]] = OrderedDict()

    def _resolve_primary_engine(self) -> str:
        if self.primary_engine:
            return self.primary_engine
        return (getattr(settings, "TRANSLATION_PRIMARY_ENGINE", "auto") or "auto").strip().lower()

    def _is_circuit_open(self, provider: str) -> bool:
        if self.circuit_cooldown_seconds <= 0:
            return False
        now = time.monotonic()
        with self._state_lock:
            until = self._provider_cooldown_until.get(provider, 0.0)
            if until > now:
                return True
            if provider in self._provider_cooldown_until:
                del self._provider_cooldown_until[provider]
            return False

    def _trip_circuit(self, provider: str, reason: str, duration: float | None = None) -> None:
        ttl = self.circuit_cooldown_seconds if duration is None else max(0.0, float(duration))
        if ttl <= 0:
            return
        until = time.monotonic() + ttl
        with self._state_lock:
            already_open = self._provider_cooldown_until.get(provider, 0.0) > time.monotonic()
            self._provider_cooldown_until[provider] = max(self._provider_cooldown_until.get(provider, 0.0), until)
        if not already_open:
            logger.warning(
                "[Translation] Circuit breaker OPEN for '%s' for %.0fs (%s).",
                provider,
                ttl,
                str(reason)[:160],
            )

    def get_circuit_status(self) -> dict[str, float]:
        now = time.monotonic()
        with self._state_lock:
            return {
                provider: round(until - now, 2)
                for provider, until in self._provider_cooldown_until.items()
                if until > now
            }

    def reset_circuit_breakers(self) -> None:
        with self._state_lock:
            self._provider_cooldown_until.clear()
            self._dead_llm_hosts.clear()
            self._dead_llm_models.clear()
            self._dead_llm_keys.clear()

    def _is_llm_host_dead(self, base_url: str) -> bool:
        if self.circuit_cooldown_seconds <= 0:
            return False
        now = time.monotonic()
        with self._state_lock:
            until = self._dead_llm_hosts.get(base_url, 0.0)
            if until > now:
                return True
            self._dead_llm_hosts.pop(base_url, None)
            return False

    def _mark_llm_host_dead(self, base_url: str, duration: float | None = None) -> None:
        ttl = self.circuit_cooldown_seconds if duration is None else max(0.0, float(duration))
        if ttl <= 0:
            return
        with self._state_lock:
            already_dead = self._dead_llm_hosts.get(base_url, 0.0) > time.monotonic()
            self._dead_llm_hosts[base_url] = time.monotonic() + ttl
        if not already_dead:
            logger.warning(
                "[Translation] LLM host '%s' geo-blocked or unavailable; cooling down for %.0fs.",
                base_url,
                ttl,
            )

    def _is_llm_model_dead(self, base_url: str, model: str) -> bool:
        if self.circuit_cooldown_seconds <= 0:
            return False
        now = time.monotonic()
        with self._state_lock:
            until = self._dead_llm_models.get((base_url, model), 0.0)
            if until > now:
                return True
            self._dead_llm_models.pop((base_url, model), None)
            return False

    def _mark_llm_model_dead(self, base_url: str, model: str, duration: float | None = None) -> None:
        ttl = self.circuit_cooldown_seconds if duration is None else max(0.0, float(duration))
        if ttl <= 0:
            return
        with self._state_lock:
            self._dead_llm_models[(base_url, model)] = time.monotonic() + ttl

    def _is_llm_key_dead(self, base_url: str, api_key: str) -> bool:
        if self.circuit_cooldown_seconds <= 0:
            return False
        now = time.monotonic()
        with self._state_lock:
            until = self._dead_llm_keys.get((base_url, api_key), 0.0)
            if until > now:
                return True
            self._dead_llm_keys.pop((base_url, api_key), None)
            return False

    def _mark_llm_key_dead(self, base_url: str, api_key: str, duration: float | None = None) -> None:
        ttl = self.circuit_cooldown_seconds if duration is None else max(0.0, float(duration))
        if ttl <= 0:
            return
        with self._state_lock:
            self._dead_llm_keys[(base_url, api_key)] = time.monotonic() + ttl

    def _should_prefer_llm(self) -> bool:
        if not self._build_llm_candidates():
            return False
        if self._resolve_primary_engine() in ("llm", "groq"):
            return True
        return (
            self._is_circuit_open("google_gtx")
            and self._is_circuit_open("google_web")
            and self._is_circuit_open("mymemory")
        )

    def _cache_get(self, key: tuple[str, str, str]) -> tuple[str, str] | None:
        if not self.enable_cache:
            return None
        with self._state_lock:
            val = self._translation_cache.get(key)
            if val is not None:
                self._translation_cache.move_to_end(key)
            return val

    def _cache_set(self, key: tuple[str, str, str], value: tuple[str, str]) -> None:
        if not self.enable_cache:
            return
        with self._state_lock:
            self._translation_cache[key] = value
            self._translation_cache.move_to_end(key)
            while len(self._translation_cache) > self.DEFAULT_CACHE_MAX_SIZE:
                self._translation_cache.popitem(last=False)

    @staticmethod
    def _is_rate_limit_or_quota_error(exc: Exception) -> bool:
        if isinstance(exc, urllib.error.HTTPError) and exc.code in (429, 403):
            return True
        msg = str(exc).lower()
        return any(
            token in msg
            for token in (
                "429",
                "too many requests",
                "rate limit",
                "quota",
                "used all available free translations",
                "/sorry/index",
                "unexpected_eof",
            )
        )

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
        if re.search(r"[\u0400-\u04ff]", text):
            return "ru"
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

    def _build_llm_candidates(self) -> list[tuple[str, str, str]]:
        """Build ordered (base_url, api_key, model) candidates for Gemini, Groq, B.AI, and OpenAI."""
        gemini_candidates: list[tuple[str, str, str]] = []
        gemini_keys = self._split_api_keys(settings.GEMINI_API_KEY)
        if gemini_keys:
            gemini_base = (
                settings.GEMINI_BASE_URL or "https://generativelanguage.googleapis.com/v1beta/openai"
            ).rstrip("/")
            gemini_models: list[str] = []
            for m in (
                settings.GEMINI_MODEL,
                "gemini-3.5-flash-lite",
                "gemini-3.8-flash",
                "gemini-3.1-flash-lite",
            ):
                if m and m not in gemini_models:
                    gemini_models.append(m)
            for key in gemini_keys:
                for model in gemini_models:
                    gemini_candidates.append((gemini_base, key, model))

        groq_candidates: list[tuple[str, str, str]] = []
        groq_keys = self._split_api_keys(getattr(settings, "GROQ_API_KEY", ""))
        if groq_keys:
            groq_base = (
                getattr(settings, "GROQ_BASE_URL", "https://api.groq.com/openai/v1")
                or "https://api.groq.com/openai/v1"
            ).rstrip("/")
            groq_models: list[str] = []
            for m in (
                getattr(settings, "GROQ_MODEL", "openai/gpt-oss-20b"),
                "openai/gpt-oss-20b",
                "qwen/qwen3.8-27b",
                "openai/gpt-oss-120b",
            ):
                if m and m not in groq_models:
                    groq_models.append(m)
            for key in groq_keys:
                for model in groq_models:
                    groq_candidates.append((groq_base, key, model))

        other_candidates: list[tuple[str, str, str]] = []
        bai_keys = self._split_api_keys(settings.BAI_API_KEY)
        if bai_keys:
            bai_base = (settings.BAI_BASE_URL or "https://api.b.ai/v1").rstrip("/")
            bai_model = settings.BAI_MODEL_CHAT or "gpt-5-mini"
            for key in bai_keys:
                other_candidates.append((bai_base, key, bai_model))

        openai_keys = self._split_api_keys(settings.OPENAI_API_KEY)
        for key in openai_keys:
            other_candidates.append(("https://api.openai.com/v1", key, "gpt-4o-mini"))

        if self._resolve_primary_engine() == "groq":
            return groq_candidates + gemini_candidates + other_candidates
        return gemini_candidates + groq_candidates + other_candidates

    def _resolve_llm_credentials(self) -> tuple[str, str, str] | None:
        """Return (base_url, api_key, model) for the first configured LLM candidate, or None."""
        candidates = self._build_llm_candidates()
        return candidates[0] if candidates else None

    def _translate_via_llm(self, chunk: str, target_lang: str, source_lang: str = "auto") -> str:
        """Authenticated LLM translation fallback immune to shared cloud IP blocks."""
        candidates = self._build_llm_candidates()
        if not candidates:
            return ""

        target_name = self.LANG_NAME_MAP.get(target_lang, target_lang)
        source_name = self.LANG_NAME_MAP.get(source_lang, source_lang) if source_lang and source_lang != "auto" else ""
        src_hint = f"from {source_name} ({source_lang}) " if source_name else ""
        messages = [
            {
                "role": "system",
                "content": (
                    f"You are a precise academic translator. Translate the user text {src_hint}into "
                    f"{target_name} ({target_lang}). Preserve line breaks, numbers, markdown, and structure. "
                    f"Output ONLY the translated text in {target_name}."
                ),
            },
            {"role": "user", "content": chunk},
        ]

        last_exc: Exception | None = None
        not_found_models: set[tuple[str, str]] = set()
        for base_url, api_key, model in candidates:
            if self._is_llm_host_dead(base_url):
                continue
            if (base_url, model) in not_found_models or self._is_llm_model_dead(base_url, model):
                continue
            if self._is_llm_key_dead(base_url, api_key):
                continue

            endpoint = f"{base_url}/chat/completions"
            payload: dict[str, Any] = {
                "model": model,
                "messages": messages,
            }
            if not any(tag in model.lower() for tag in ("gpt-5", "o1", "o3", "o4")):
                payload["temperature"] = 0.1

            headers = {
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
                "User-Agent": "PDF-Lingua/1.0",
            }
            if "generativelanguage.googleapis.com" in base_url:
                headers["x-goog-api-key"] = api_key

            req = urllib.request.Request(
                endpoint,
                data=json.dumps(payload).encode("utf-8"),
                headers=headers,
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
                text = re.sub(r"<think>.*?</think>", "", str(content), flags=re.DOTALL).strip()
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
                if exc.code == 400 and (
                    "location is not supported" in err_body.lower()
                    or "failed_precondition" in err_body.lower()
                ):
                    self._mark_llm_host_dead(base_url)
                elif exc.code == 404:
                    not_found_models.add((base_url, model))
                    self._mark_llm_model_dead(base_url, model)
                elif exc.code in (401, 403):
                    self._mark_llm_key_dead(base_url, api_key)
                elif exc.code == 429:
                    self._mark_llm_key_dead(
                        base_url,
                        api_key,
                        duration=min(self.DEFAULT_LLM_KEY_429_COOLDOWN_SECONDS, self.circuit_cooldown_seconds),
                    )
                last_exc = exc
            except Exception as exc:
                last_exc = exc

        if last_exc:
            raise last_exc
        return ""

    def _try_llm_tier(self, chunk: str, norm_target: str, norm_source: str) -> tuple[str, str]:
        try:
            candidate = self._translate_via_llm(chunk, target_lang=norm_target, source_lang=norm_source)
            if candidate and candidate.strip():
                if self._is_corrupted_translation_output(chunk, candidate):
                    logger.warning("[Translation] LLM fallback returned corrupted symbol-heavy output.")
                else:
                    return candidate, "llm_fallback"
        except Exception as e:
            logger.error(f"[Translation] LLM fallback failed: {e}")
        return "", "none"

    def translate_chunk(self, chunk: str, target_lang: str, source_lang: str = "auto") -> tuple[str, str]:
        if not chunk.strip():
            return "", "none"

        if self.is_isolated_char_list(chunk):
            return chunk, "preserved_characters"

        norm_target = self.normalize_lang_code(target_lang, provider="google")
        norm_source = self.normalize_lang_code(source_lang, provider="google", is_source=True)

        if norm_source != "auto" and norm_source == norm_target:
            return chunk, "same_language"

        cache_key = (norm_source, norm_target, chunk)
        cached = self._cache_get(cache_key)
        if cached is not None:
            return cached

        translated = ""
        engine = "none"
        llm_attempted = False

        if self._resolve_primary_engine() in ("llm", "groq") and self._build_llm_candidates():
            llm_attempted = True
            translated, engine = self._try_llm_tier(chunk, norm_target, norm_source)

        if (not translated or not translated.strip()) and not self._is_circuit_open("google_gtx"):
            try:
                candidate, _detected = self._execute_with_retry(
                    lambda: self._translate_google_gtx(chunk, target_lang=norm_target, source_lang=norm_source),
                    provider_label="Google GTX",
                )
                if candidate and candidate.strip():
                    if self._is_provider_error_response(candidate) or self._is_corrupted_translation_output(
                        chunk, candidate
                    ):
                        logger.warning(
                            "[Translation] Google GTX returned corrupted symbol-heavy output. Trying GoogleTranslator fallback."
                        )
                    else:
                        translated = candidate
                        engine = "google"
            except Exception as e:
                if self._is_rate_limit_or_quota_error(e):
                    self._trip_circuit("google_gtx", str(e))
                logger.warning(f"[Translation] Google GTX endpoint failed: {e}. Trying GoogleTranslator fallback.")

        if (not translated or not translated.strip()) and not self._is_circuit_open("google_web"):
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
                if self._is_rate_limit_or_quota_error(e):
                    self._trip_circuit("google_web", str(e))
                logger.warning(f"[Translation] GoogleTranslator failed: {e}. Trying MyMemory fallback.")

        if not translated or not translated.strip():
            detected = (
                self.normalize_lang_code(self.detect_language(chunk), is_source=True)
                if norm_source == "auto"
                else norm_source
            )
            if norm_source == "auto" and detected == norm_target and detected in self.DISTINCTIVE_SCRIPT_LANGS:
                return chunk, "same_language"

            if not self._is_circuit_open("mymemory") and detected != norm_target:
                try:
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
                    if self._is_rate_limit_or_quota_error(e):
                        self._trip_circuit("mymemory", str(e))
                    logger.error(f"[Translation] MyMemory fallback failed: {e}")

        if (not translated or not translated.strip()) and not llm_attempted:
            translated, engine = self._try_llm_tier(chunk, norm_target, norm_source)

        if not translated or not translated.strip():
            return chunk, "fallback_raw"

        # Post-process foreign scripts if target is Latin-based (skipped if GTX circuit is open)
        if norm_target in self.LATIN_LANGS and not self._is_circuit_open("google_gtx"):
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
                except Exception as e:
                    if self._is_rate_limit_or_quota_error(e):
                        self._trip_circuit("google_gtx", str(e))
                        break

        self._cache_set(cache_key, (translated, engine))
        return translated, engine

    def translate_text(
        self,
        text: str,
        target_lang: str | None = None,
        source_lang: str = "auto",
        max_chars: int | None = None,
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

        effective_max_chars = (
            max_chars
            if max_chars is not None
            else (self.LLM_MAX_CHARS if self._should_prefer_llm() else self.DEFAULT_MAX_CHARS)
        )
        chunks_with_seps = self._chunk_text_with_separators(text, max_chars=effective_max_chars)
        translated_pieces: list[tuple[str, str]] = []
        engines_used: set[str] = set()
        translatable_chunks = 0
        failed_chunks = 0
        in_parallel_page_batch = getattr(self._thread_local, "in_parallel_page_batch", False)

        if self.max_workers > 1 and not in_parallel_page_batch and len(chunks_with_seps) > 1:
            # Probe first chunk synchronously so any 429 trips circuit breakers once before parallel fan-out
            first_chunk, first_sep = chunks_with_seps[0]
            first_translated, first_engine = self.translate_chunk(
                first_chunk,
                target_lang=target,
                source_lang=norm_source,
            )
            ordered_results: list[tuple[str, str, str]] = [(first_translated, first_sep, first_engine)]

            remaining = chunks_with_seps[1:]
            worker_count = min(self.max_workers, len(remaining))
            with ThreadPoolExecutor(max_workers=worker_count) as executor:
                futures = [
                    (
                        sep_before,
                        executor.submit(
                            self.translate_chunk,
                            chunk,
                            target_lang=target,
                            source_lang=norm_source,
                        ),
                    )
                    for chunk, sep_before in remaining
                ]
                for sep_before, fut in futures:
                    part_text, part_engine = fut.result()
                    ordered_results.append((part_text, sep_before, part_engine))

            for translated_part, sep_before, engine in ordered_results:
                translated_pieces.append((translated_part, sep_before))
                engines_used.add(engine)
                if engine != "none":
                    translatable_chunks += 1
                if engine == "fallback_raw":
                    failed_chunks += 1
        else:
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

        prepared_pages: list[dict[str, Any]] = []
        non_blank_indices: list[int] = []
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
            is_blank = raw_is_blank or (not original_text.strip())
            prepared_pages.append(
                {
                    "page_number": page_number,
                    "original_text": original_text,
                    "is_ocr_used": is_ocr_used,
                    "is_blank": is_blank,
                }
            )
            if not is_blank:
                non_blank_indices.append(idx)

        def _translate_single_page(original_text: str, mark_parallel: bool = False) -> dict[str, Any]:
            prev_flag = getattr(self._thread_local, "in_parallel_page_batch", False)
            if mark_parallel:
                self._thread_local.in_parallel_page_batch = True
            try:
                if max_chars != self.DEFAULT_MAX_CHARS:
                    return self.translate_text(
                        original_text,
                        target_lang=target,
                        source_lang=norm_source,
                        max_chars=max_chars,
                    )
                return self.translate_text(
                    original_text,
                    target_lang=target,
                    source_lang=norm_source,
                )
            finally:
                if mark_parallel:
                    self._thread_local.in_parallel_page_batch = prev_flag

        page_results: dict[int, dict[str, Any]] = {}
        if self.max_workers > 1 and len(non_blank_indices) > 1:
            first_idx = non_blank_indices[0]
            page_results[first_idx] = _translate_single_page(prepared_pages[first_idx]["original_text"])

            rest_indices = non_blank_indices[1:]
            worker_count = min(self.max_workers, len(rest_indices))
            with ThreadPoolExecutor(max_workers=worker_count) as executor:
                future_map = {
                    idx: executor.submit(_translate_single_page, prepared_pages[idx]["original_text"], True)
                    for idx in rest_indices
                }
                for idx, fut in future_map.items():
                    page_results[idx] = fut.result()
        else:
            for idx in non_blank_indices:
                page_results[idx] = _translate_single_page(prepared_pages[idx]["original_text"])

        translated_pages: list[dict[str, Any]] = []
        engines_used: set[str] = set()
        total_chunks = 0
        failed_pages: list[int] = []
        non_blank_statuses: list[str] = []

        for idx, meta in enumerate(prepared_pages):
            updated_at = datetime.now(timezone.utc).isoformat()
            if meta["is_blank"]:
                translated_pages.append({
                    "page_number": meta["page_number"],
                    "original_text": meta["original_text"],
                    "translated_text": "",
                    "is_ocr_used": meta["is_ocr_used"],
                    "is_blank": True,
                    "target_lang": target,
                    "engine_used": "none",
                    "status": "blank",
                    "updated_at": updated_at,
                })
                continue

            page_res = page_results[idx]
            page_translated = str(page_res.get("translated_text") or "")
            page_engine = str(page_res.get("engine_used") or "none")
            page_status = self._resolve_page_status(page_res, page_engine)
            total_chunks += int(page_res.get("chunk_count", 1) or 0)
            non_blank_statuses.append(page_status)
            if page_status in ("partial", "failed"):
                failed_pages.append(meta["page_number"])

            for part in page_engine.split(","):
                cleaned_engine = part.strip()
                if cleaned_engine and cleaned_engine != "none":
                    engines_used.add(cleaned_engine)

            translated_pages.append({
                "page_number": meta["page_number"],
                "original_text": meta["original_text"],
                "translated_text": page_translated,
                "is_ocr_used": meta["is_ocr_used"],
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
