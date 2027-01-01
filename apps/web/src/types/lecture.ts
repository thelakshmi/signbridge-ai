/**
 * TypeScript interfaces mirroring the FastAPI response schema
 * of `GET /api/v1/mock-lecture` (see apps/api/app/schemas/payload.py).
 */

/** Non-manual markers accompanying an ISL gloss token. */
export interface NonManualMarkers {
  facial_expression:
    | "neutral"
    | "question_brow_raise"
    | "question_brow_furrow"
    | "emphasis"
    | "negation";
  head_movement: "none" | "nod" | "shake" | "tilt_left" | "tilt_right";
}

/** A single signed gloss token mapped to an animation clip. */
export interface GlossToken {
  gloss: string;
  is_fingerspelled: boolean;
  clip_id: string;
  /** Seconds relative to the parent segment's start_time. */
  start_offset: number;
  duration: number;
  non_manual: NonManualMarkers;
}

/** A STEM vocabulary term with its gloss and definition. */
export interface StemTerm {
  term: string;
  gloss: string;
  definition: string;
  clip_id: string;
}

/** Multilingual subtitle text for one transcript segment. */
export interface MultilingualText {
  en: string;
  kn: string;
  hi: string;
  ta: string;
}

/** One timed segment of the lecture transcript. */
export interface TranscriptSegment {
  id: number;
  start_time: number;
  end_time: number;
  text: MultilingualText;
  isl_gloss_sequence: GlossToken[];
  stem_terms: StemTerm[];
}

/** Full payload returned by the lecture endpoint. */
export interface LecturePayload {
  lecture_id: string;
  title: string;
  duration: number;
  language: string;
  segments: TranscriptSegment[];
}

/** Supported subtitle languages. */
export type LanguageCode = "en" | "kn" | "hi" | "ta";
