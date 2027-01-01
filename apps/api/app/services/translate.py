from __future__ import annotations

import os
import threading
import time
from concurrent.futures import Future, ThreadPoolExecutor, TimeoutError as FutureTimeoutError
from functools import lru_cache
from typing import Iterable

SUPPORTED_TARGETS = ("kn", "hi", "ta")
DEFAULT_TIMEOUT_SECONDS = 8.0
DEFAULT_MAX_WORKERS = 8

_executor_lock = threading.Lock()
_executor: ThreadPoolExecutor | None = None


def _env_float(name: str, default: float) -> float:
    try:
        return max(0.1, float(os.getenv(name, str(default))))
    except ValueError:
        return default


def _env_int(name: str, default: int) -> int:
    try:
        return max(1, int(os.getenv(name, str(default))))
    except ValueError:
        return default


def timeout_seconds() -> float:
    """Per-request translation timeout. Override with TRANSLATE_TIMEOUT_SECONDS."""
    return _env_float("TRANSLATE_TIMEOUT_SECONDS", DEFAULT_TIMEOUT_SECONDS)


def _get_executor() -> ThreadPoolExecutor:
    """Shared bounded thread pool for translation calls."""
    global _executor
    if _executor is None:
        with _executor_lock:
            if _executor is None:
                _executor = ThreadPoolExecutor(
                    max_workers=_env_int("TRANSLATE_MAX_WORKERS", DEFAULT_MAX_WORKERS),
                    thread_name_prefix="translate",
                )
    return _executor


@lru_cache(maxsize=8)
def _get_translator(target: str):
    try:
        from deep_translator import GoogleTranslator  # type: ignore
    except Exception as e:  # pragma: no cover
        raise RuntimeError(
            "deep-translator is required for multilingual subtitles. Install it with: pip install deep-translator"
        ) from e
    return GoogleTranslator(source="en", target=target)


@lru_cache(maxsize=4096)
def _translate_cached(text: str, target: str) -> str:
    """Translated text for (text, target); successful results are cached."""
    translator = _get_translator(target)
    result = translator.translate(text)
    return (result or "").strip() or text


def _fallback_on_error(future: Future[str], deadline: float, fallback: str) -> str:
    try:
        return future.result(timeout=max(0.0, deadline - time.monotonic()))
    except FutureTimeoutError:
        future.cancel()
        return fallback
    except Exception:
        # Graceful degradation: keep the English text so the UI is never empty.
        return fallback


def translate_text(text: str, target: str, *, timeout: float | None = None) -> str:
    """Translate a single string from English to target language. Returns original on failure/timeout."""
    if not text.strip():
        return ""
    if target == "en":
        return text
    effective_timeout = timeout_seconds() if timeout is None else timeout
    future = _get_executor().submit(_translate_cached, text, target)
    return _fallback_on_error(future, time.monotonic() + effective_timeout, text)


def translate_to_all(text: str, targets: Iterable[str] = SUPPORTED_TARGETS) -> dict[str, str]:
    """Translate text to all targets concurrently, sharing one overall timeout.

    Any target that errors or exceeds the timeout falls back to the original
    text, so a slow or flaky translation provider can never block or fail the
    lecture pipeline.
    """
    target_list = list(targets)
    out: dict[str, str] = {"en": text}
    if not text.strip():
        for lang in target_list:
            out[lang] = ""
        return out

    executor = _get_executor()
    futures = {
        lang: executor.submit(_translate_cached, text, lang)
        for lang in target_list
        if lang != "en"
    }
    for lang in target_list:
        if lang == "en":
            continue
        out[lang] = _fallback_on_error(futures[lang], time.monotonic() + timeout_seconds(), text)
    return out
