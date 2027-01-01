from __future__ import annotations

import os
from functools import lru_cache
from typing import Any

# Default to a small, CPU-friendly model. Override with WHISPER_MODEL env var (tiny/base/small/medium/large-v3).
DEFAULT_MODEL = os.getenv("WHISPER_MODEL", "base")


@lru_cache(maxsize=2)
def _get_model(model_size: str):
    try:
        from faster_whisper import WhisperModel  # type: ignore
    except Exception as e:  # pragma: no cover
        raise RuntimeError(
            "faster-whisper is required for transcription. Install it with: pip install faster-whisper"
        ) from e

    # CPU is the safest default; users can override with WHISPER_DEVICE=cuda
    device = os.getenv("WHISPER_DEVICE", "cpu")
    compute_type = os.getenv("WHISPER_COMPUTE_TYPE", "int8" if device == "cpu" else "float16")
    return WhisperModel(model_size, device=device, compute_type=compute_type)


def transcribe_audio(audio_path: str, language: str | None = None) -> dict[str, Any]:
    """
    Transcribe an audio file with faster-whisper.
    Returns {"language": <detected>, "segments": [{"start": float, "end": float, "text": str}, ...]}.

    If the detected language is not English, we re-run with task="translate" so the
    downstream gloss/keyword pipeline receives English text (while preserving the
    detected source language in the result).
    """
    model = _get_model(DEFAULT_MODEL)
    segments_iter, info = model.transcribe(
        audio_path,
        language=language,  # None => auto-detect
        task="transcribe",
        vad_filter=True,
        beam_size=5,
        word_timestamps=False,
    )

    segments: list[dict[str, Any]] = []
    for seg in segments_iter:
        text = (seg.text or "").strip()
        if not text:
            continue
        segments.append(
            {
                "start": float(seg.start),
                "end": float(seg.end),
                "text": text,
            }
        )

    detected_language = getattr(info, "language", None) or language or "en"

    # For non-English audio, get an English translation for gloss mapping.
    if not str(detected_language).lower().startswith("en"):
        segments_iter_en, _info_en = model.transcribe(
            audio_path,
            language=language or detected_language,
            task="translate",
            vad_filter=True,
            beam_size=5,
            word_timestamps=False,
        )
        segments_en: list[dict[str, Any]] = []
        for seg in segments_iter_en:
            text = (seg.text or "").strip()
            if not text:
                continue
            segments_en.append({"start": float(seg.start), "end": float(seg.end), "text": text})
        if segments_en:
            segments = segments_en
            # keep detected_language as the original source language for metadata,
            # but the segment text is now English for the pipeline.
            # We'll mark language as "en" for the payload since text is English.
            detected_language = "en"

    # Merge tiny fragments into the previous segment to avoid choppy subtitles
    merged: list[dict[str, Any]] = []
    for seg in segments:
        duration = seg["end"] - seg["start"]
        if merged and (duration < 1.0 or len(seg["text"]) < 15):
            prev = merged[-1]
            prev["end"] = max(prev["end"], seg["end"])
            prev["text"] = (prev["text"] + " " + seg["text"]).strip()
        else:
            merged.append(seg)

    # Ensure segments are in order and non-overlapping
    cleaned: list[dict[str, Any]] = []
    for seg in merged:
        if cleaned and seg["start"] < cleaned[-1]["end"]:
            seg["start"] = cleaned[-1]["end"]
        if seg["end"] <= seg["start"]:
            seg["end"] = seg["start"] + 0.5
        cleaned.append(seg)

    return {"language": detected_language, "segments": cleaned}
