import { useLectureStore } from "../store/useLectureStore";
import type { GlossToken, TranscriptSegment } from "../types/lecture";

export interface ActiveSync {
  activeSegment: TranscriptSegment | null;
  activeToken: GlossToken | null;
  /** Progress (0–1) through the active token's duration, or null. */
  tokenProgress: number | null;
}

/**
 * Derives the currently active transcript segment and gloss token
 * from `currentTime`. Offsets in `GlossToken.start_offset` are relative
 * to their parent segment's `start_time`.
 */
export function useActiveSync(): ActiveSync {
  const lecture = useLectureStore((state) => state.lecture);
  const currentTime = useLectureStore((state) => state.currentTime);

  if (!lecture) {
    return { activeSegment: null, activeToken: null, tokenProgress: null };
  }

  const activeSegment =
    lecture.segments.find(
      (segment) =>
        currentTime >= segment.start_time && currentTime < segment.end_time,
    ) ?? null;

  if (!activeSegment) {
    return { activeSegment: null, activeToken: null, tokenProgress: null };
  }

  let activeToken: GlossToken | null = null;
  for (const token of activeSegment.isl_gloss_sequence) {
    const tokenStart = activeSegment.start_time + token.start_offset;
    if (currentTime >= tokenStart && currentTime < tokenStart + token.duration) {
      activeToken = token;
      break;
    }
  }

  const tokenProgress = activeToken
    ? Math.min(
        Math.max(
          (currentTime -
            (activeSegment.start_time + activeToken.start_offset)) /
            activeToken.duration,
          0,
        ),
        1,
      )
    : null;

  return { activeSegment, activeToken, tokenProgress };
}
