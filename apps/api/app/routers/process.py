from __future__ import annotations

import shutil
import tempfile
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


@router.get("/mock-lecture", response_model=LecturePayload)
def get_mock_lecture():
    """Returns a sample synchronized lecture payload for frontend development."""
    return LecturePayload(
        lecture_id="demo-ds-01",
        title="Introduction to Binary Search",
        duration=12.0,
        language="en",
        segments=[
            TranscriptSegment(
                id=1,
                start_time=0.0,
                end_time=6.0,
                text=MultilingualText(
                    en="Today we will learn the binary search algorithm on a sorted array.",
                    kn="ಇಂದು ನಾವು sorted array ಮೇಲೆ binary search algorithm ಕಲಿಯೋಣ.",
                    hi="आज हम एक sorted array पर binary search algorithm सीखेंगे।",
                    ta="இன்று நாம் sorted array இல் binary search algorithm பற்றி கற்றுக்கொள்வோம்.",
                ),
                isl_gloss_sequence=[
                    GlossToken(gloss="TODAY", clip_id="common_today", start_offset=0.0, duration=0.9),
                    GlossToken(gloss="WE", clip_id="common_we", start_offset=0.9, duration=0.6),
                    GlossToken(gloss="LEARN", clip_id="common_learn", start_offset=1.5, duration=1.0),
                    GlossToken(
                        gloss="BINARY_SEARCH",
                        clip_id="stem_binary_search",
                        start_offset=2.5,
                        duration=1.5,
                        non_manual=NonManualMarkers(facial_expression="emphasis", head_movement="nod"),
                    ),
                    GlossToken(gloss="ALGORITHM", clip_id="stem_algorithm", start_offset=4.0, duration=1.0),
                    GlossToken(gloss="ARRAY", clip_id="stem_array", start_offset=5.0, duration=1.0),
                ],
                stem_terms=[
                    StemTerm(
                        term="binary search",
                        gloss="BINARY_SEARCH",
                        definition="An efficient algorithm for finding an item from a sorted list by repeatedly dividing the search interval in half.",
                        clip_id="stem_binary_search",
                    ),
                    StemTerm(
                        term="array",
                        gloss="ARRAY",
                        definition="A data structure that stores a collection of elements at contiguous memory locations.",
                        clip_id="stem_array",
                    ),
                    StemTerm(
                        term="algorithm",
                        gloss="ALGORITHM",
                        definition="A finite sequence of well-defined instructions used to solve a problem or perform a computation.",
                        clip_id="stem_algorithm",
                    ),
                    StemTerm(
                        term="sorted array",
                        gloss="SORTED_ARRAY",
                        definition="An array whose elements are arranged in a defined order, usually ascending — a requirement for binary search.",
                        clip_id="stem_array",
                    ),
                    StemTerm(
                        term="search interval",
                        gloss="SEARCH_INTERVAL",
                        definition="The portion of the array currently under consideration; binary search halves it after every comparison.",
                        clip_id="stem_binary_search",
                    ),
                    StemTerm(
                        term="midpoint",
                        gloss="MIDPOINT",
                        definition="The middle element of the search interval, which binary search checks first in each step.",
                        clip_id="stem_binary_search",
                    ),
                ],
            ),
            TranscriptSegment(
                id=2,
                start_time=6.0,
                end_time=12.0,
                text=MultilingualText(
                    en="Why is binary search faster than checking every element?",
                    kn="ಪ್ರತಿ element ಅನ್ನು ಪರಿಶೀಲಿಸುವುದಕ್ಕಿಂತ binary search ಏಕೆ ವೇಗವಾಗಿದೆ?",
                    hi="हर element की जाँच करने से binary search तेज़ क्यों है?",
                    ta="ஒவ்வொரு element ஐயும் சரிபார்ப்பதை விட binary search ஏன் வேகமானது?",
                ),
                isl_gloss_sequence=[
                    GlossToken(
                        gloss="BINARY_SEARCH",
                        clip_id="stem_binary_search",
                        start_offset=0.0,
                        duration=1.5,
                    ),
                    GlossToken(
                        gloss="FAST",
                        clip_id="common_fast",
                        start_offset=1.5,
                        duration=1.0,
                    ),
                    GlossToken(
                        gloss="WHY",
                        clip_id="common_why",
                        start_offset=2.5,
                        duration=1.2,
                        non_manual=NonManualMarkers(facial_expression="question_brow_furrow", head_movement="tilt_right"),
                    ),
                    GlossToken(
                        gloss="COMPLEXITY",
                        is_fingerspelled=True,
                        clip_id="fs_complexity",
                        start_offset=3.8,
                        duration=1.6,
                        non_manual=NonManualMarkers(facial_expression="emphasis", head_movement="nod"),
                    ),
                ],
                stem_terms=[
                    StemTerm(
                        term="time complexity",
                        gloss="TIME_COMPLEXITY",
                        definition="A function describing how an algorithm's running time grows as the input size increases.",
                        clip_id="fs_complexity",
                    ),
                    StemTerm(
                        term="logarithmic time",
                        gloss="LOGARITHMIC_TIME",
                        definition="O(log n) — runtime grows with the logarithm of the input size; binary search halves the interval each step.",
                        clip_id="stem_binary_search",
                    ),
                    StemTerm(
                        term="linear search",
                        gloss="LINEAR_SEARCH",
                        definition="A search that checks every element one by one, taking O(n) time in the worst case.",
                        clip_id="common_fast",
                    ),
                    StemTerm(
                        term="worst case",
                        gloss="WORST_CASE",
                        definition="The input scenario on which an algorithm performs the most work or takes the longest time.",
                        clip_id="fs_complexity",
                    ),
                ],
            ),
        ],
    )


def _build_payload_from_segments(
    *,
    video_id: str,
    title: str,
    duration: float,
    language: str,
    raw_segments: list[dict],
) -> LecturePayload:
    segments: list[TranscriptSegment] = []

    for idx, seg in enumerate(raw_segments, start=1):
        start = float(seg["start"])
        end = float(seg["end"])
        seg_duration = max(0.5, end - start)
        english = (seg.get("text") or "").strip()
        if not english:
            continue

        # Translations
        translations = translate_to_all(english)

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
