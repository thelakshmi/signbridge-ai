from pydantic import BaseModel, Field
from typing import List, Optional, Literal


class NonManualMarkers(BaseModel):
    facial_expression: Literal["neutral", "question_brow_raise", "question_brow_furrow", "emphasis", "negation"] = "neutral"
    head_movement: Literal["none", "nod", "shake", "tilt_left", "tilt_right"] = "none"


class GlossToken(BaseModel):
    gloss: str = Field(..., description="ISL Gloss token in UPPERCASE, e.g. ALGORITHM or BINARY_SEARCH")
    is_fingerspelled: bool = False
    clip_id: str = Field(..., description="Filename/ID of the JSON animation clip or fingerspell sequence")
    start_offset: float = Field(..., description="Start time in seconds relative to the segment start")
    duration: float = Field(..., description="Duration of this sign clip in seconds")
    non_manual: NonManualMarkers = Field(default_factory=NonManualMarkers)


class MultilingualText(BaseModel):
    en: str
    kn: str = ""
    hi: str = ""
    ta: str = ""


class StemTerm(BaseModel):
    term: str
    gloss: str
    definition: str
    clip_id: str


class TranscriptSegment(BaseModel):
    id: int
    start_time: float
    end_time: float
    text: MultilingualText
    isl_gloss_sequence: List[GlossToken] = []
    stem_terms: List[StemTerm] = []


class LecturePayload(BaseModel):
    lecture_id: str
    title: str
    duration: float
    language: str = "en"
    segments: List[TranscriptSegment]