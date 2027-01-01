import type { AnimationClip } from "../../types/clips";

import commonToday from "./clips/common_today.json";
import commonWe from "./clips/common_we.json";
import commonLearn from "./clips/common_learn.json";
import commonFast from "./clips/common_fast.json";
import commonWhy from "./clips/common_why.json";
import stemBinarySearch from "./clips/stem_binary_search.json";
import stemAlgorithm from "./clips/stem_algorithm.json";
import stemArray from "./clips/stem_array.json";
import fsComplexity from "./clips/fs_complexity.json";
import youtubeIsl from "./clips/youtube_isl.json";

/**
 * Registry of authored sign animation clips keyed by `clip_id`.
 * Each clip is a lightweight JSON keyframe file (degrees, seconds)
 * mapped to the avatar rig joints in `rigSpec.json`.
 */
export const CLIP_LIBRARY: Record<string, AnimationClip> = {
  common_today: commonToday as unknown as AnimationClip,
  common_we: commonWe as unknown as AnimationClip,
  common_learn: commonLearn as unknown as AnimationClip,
  common_fast: commonFast as unknown as AnimationClip,
  common_why: commonWhy as unknown as AnimationClip,
  stem_binary_search: stemBinarySearch as unknown as AnimationClip,
  stem_algorithm: stemAlgorithm as unknown as AnimationClip,
  stem_array: stemArray as unknown as AnimationClip,
  fs_complexity: fsComplexity as unknown as AnimationClip,
  // Video → clip retarget of an ISL reference recording (see public/retarget.html).
  youtube_isl: youtubeIsl as unknown as AnimationClip,
};

const warned = new Set<string>();

/** Returns the clip for a `clip_id`, or null (warning once) if unknown. */
export function getClip(clipId: string): AnimationClip | null {
  const clip = CLIP_LIBRARY[clipId];
  if (!clip && !warned.has(clipId)) {
    warned.add(clipId);
    console.warn(`[SignBridge] No animation clip found for clip_id "${clipId}"`);
  }
  return clip ?? null;
}
