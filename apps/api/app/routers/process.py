from __future__ import annotations

import shutil
import tempfile
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from app.schemas.payload import (
    GlossToken,
    LecturePayload,
    MultilingualText,
    NonManualMarkers,
    StemTerm,
    TranscriptSegment,
)
from app.services.gloss import extract_stem_terms, text_to_gloss_tokens
from app.services.ratelimit import check_process_rate_limit
from app.services.transcribe import transcribe_audio
from app.services.translate import translate_to_all
from app.services.youtube import VideoTooLongError, download_audio, extract_video_id

router = APIRouter()


class YouTubeProcessRequest(BaseModel):
    url: str = Field(..., min_length=1, max_length=2048, description="YouTube video URL or 11-char video ID")


def _client_key(request: Request) -> str:
    """Best-effort client identifier for rate limiting (Render sits behind a proxy)."""
    forwarded_for = request.headers.get("x-forwarded-for", "")
    if forwarded_for:
        return forwarded_for.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


# Single source of truth for the sample lecture, shared with the frontend
# fallback (apps/web/src/hooks/fallbackLecture.ts imports the same file).
_MOCK_LECTURE_PATH = Path(__file__).resolve().parents[4] / "shared" / "mock_lecture.json"


@lru_cache(maxsize=1)
def _load_mock_lecture() -> LecturePayload:
    return LecturePayload.model_validate_json(
        _MOCK_LECTURE_PATH.read_text(encoding="utf-8")
    )


@router.get("/mock-lecture", response_model=LecturePayload)
def get_mock_lecture():
    """Returns the shared sample synchronized lecture payload."""
    return _load_mock_lecture()


def _build_payload_from_segments(
    *,
    video_id: str,
    title: str,
    duration: float,
    language: str,
    raw_segments: list[dict],
) -> LecturePayload:
    segments: list[TranscriptSegment] = []

    # Keep only segments with text, then translate all of them concurrently
    # (order is preserved by ThreadPoolExecutor.map).
    usable_segments: list[tuple[float, float, str, float]] = []
    for seg in raw_segments:
        start = float(seg["start"])
        end = float(seg["end"])
        english = (seg.get("text") or "").strip()
        if not english:
            continue
        usable_segments.append((start, end, english, max(0.5, end - start)))

    if usable_segments:
        texts = [item[2] for item in usable_segments]
        with ThreadPoolExecutor(max_workers=min(4, len(texts)), thread_name_prefix="segment") as pool:
            all_translations = list(pool.map(translate_to_all, texts))
    else:
        all_translations = []

    for idx, ((start, end, english, seg_duration), translations) in enumerate(
        zip(usable_segments, all_translations), start=1
    ):
        # Gloss tokens
        gloss_dicts = text_to_gloss_tokens(english, seg_duration)
        gloss_tokens: list[GlossToken] = []
        for g in gloss_dicts:
            gloss_tokens.append(
                GlossToken(
                    gloss=g["gloss"],
                    is_fingerspelled=bool(g.get("is_fingerspelled", False)),
                    clip_id=g["clip_id"],
                    start_offset=float(g["start_offset"]),
                    duration=float(g["duration"]),
                    non_manual=NonManualMarkers(**(g.get("non_manual") or {})),
                )
            )

        # STEM terms
        stem_terms = [StemTerm(**t) for t in extract_stem_terms(english)]

        segments.append(
            TranscriptSegment(
                id=idx,
                start_time=round(start, 3),
                end_time=round(end, 3),
                text=MultilingualText(
                    en=translations.get("en", english),
                    kn=translations.get("kn", ""),
                    hi=translations.get("hi", ""),
                    ta=translations.get("ta", ""),
                ),
                isl_gloss_sequence=gloss_tokens,
                stem_terms=stem_terms,
            )
        )

    if not segments:
        raise RuntimeError("No speech segments were detected in this video.")

    total_duration = duration if duration > 0 else segments[-1].end_time

    return LecturePayload(
        lecture_id=f"yt-{video_id}",
        title=title,
        duration=round(float(total_duration), 3),
        language=language or "en",
        segments=segments,
    )


@router.post("/process-youtube", response_model=LecturePayload)
def process_youtube(req: YouTubeProcessRequest, request: Request):
    """
    End-to-end pipeline: download a YouTube video's audio, transcribe it,
    translate subtitles (en/kn/hi/ta), generate ISL gloss tokens, and return
    a LecturePayload the frontend can play.
    """
    # Expensive public endpoint: throttle per client before doing any work.
    allowed, retry_after = check_process_rate_limit(_client_key(request))
    if not allowed:
        retry_seconds = int(retry_after) + 1
        raise HTTPException(
            status_code=429,
            detail=f"Too many video processing requests. Please try again in {retry_seconds} seconds.",
            headers={"Retry-After": str(retry_seconds)},
        )

    # Validate URL early
    try:
        video_id = extract_video_id(req.url)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    tmpdir = Path(tempfile.mkdtemp(prefix="signbridge_yt_"))
    try:
        # 1) Download audio
        try:
            meta = download_audio(req.url, tmpdir)
        except VideoTooLongError as e:
            raise HTTPException(status_code=413, detail=str(e))
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Failed to download YouTube audio: {e}")

        audio_path = meta["audio_path"]
        title = meta.get("title") or f"YouTube Video {video_id}"
        duration = float(meta.get("duration") or 0.0)

        # 2) Transcribe
        try:
            tx = transcribe_audio(audio_path)
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Transcription failed: {e}")

        raw_segments = tx.get("segments") or []
        language = tx.get("language") or "en"

        # 3) Build payload (translate + gloss)
        try:
            payload = _build_payload_from_segments(
                video_id=video_id,
                title=title,
                duration=duration,
                language=language,
                raw_segments=raw_segments,
            )
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Failed to build lecture payload: {e}")

        return payload
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)
