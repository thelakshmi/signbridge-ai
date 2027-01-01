from __future__ import annotations

from functools import lru_cache
from typing import Iterable

SUPPORTED_TARGETS = ("kn", "hi", "ta")


@lru_cache(maxsize=8)
def _get_translator(target: str):
    try:
        from deep_translator import GoogleTranslator  # type: ignore
    except Exception as e:  # pragma: no cover
        raise RuntimeError(
            "deep-translator is required for multilingual subtitles. Install it with: pip install deep-translator"
        ) from e
    return GoogleTranslator(source="en", target=target)


def translate_text(text: str, target: str) -> str:
    """Translate a single string from English to target language. Returns original on failure."""
    if not text.strip():
        return ""
    if target == "en":
        return text
    try:
        translator = _get_translator(target)
        result = translator.translate(text)
        return (result or "").strip() or text
    except Exception:
        # Graceful degradation: keep the English text so the UI is never empty.
        return text


def translate_to_all(text: str, targets: Iterable[str] = SUPPORTED_TARGETS) -> dict[str, str]:
    out: dict[str, str] = {"en": text}
    for lang in targets:
        out[lang] = translate_text(text, lang)
    return out
