import type { AnimationClip, HandshapeSpec } from "../../types/clips";

const DEG = Math.PI / 180;

export type Pose = Record<string, [number, number, number]>; // radians

/**
 * Samples an animation clip at `time` (seconds).
 *
 * Interpolation is cubic Hermite with Catmull-Rom tangents:
 * - interior keys use one-sided finite-difference tangents, so velocity
 *   is continuous through every key (no robotic linear segments);
 * - clip-boundary tangents are clamped to zero, so motion eases in from
 *   and settles back into the rest pose (natural accel/decel).
 * Joints without a track are omitted (the caller treats them as
 * rest pose = [0, 0, 0]).
 */
export function sampleClip(clip: AnimationClip, time: number): Pose {
  const pose: Pose = {};

  for (const joint of Object.keys(clip.tracks)) {
    const track = clip.tracks[joint];
    if (!track || track.length === 0) continue;

    const first = track[0];
    const last = track[track.length - 1];

    if (time <= first.t) {
      pose[joint] = toRadians(first.deg);
      continue;
    }
    if (time >= last.t) {
      pose[joint] = toRadians(last.deg);
      continue;
    }

    // Find the surrounding keyframes.
    for (let i = 0; i < track.length - 1; i++) {
      const a = track[i];
      const b = track[i + 1];
      if (time >= a.t && time <= b.t) {
        const span = b.t - a.t || 1;
        const s = (time - a.t) / span;

        // Catmull-Rom tangents (units/second); zero at clip boundaries.
        const prev = i > 0 ? track[i - 1] : null;
        const next = i + 2 < track.length ? track[i + 2] : null;
        const m0 = prev
          ? a.deg.map((_, k) => (b.deg[k] - prev.deg[k]) / (b.t - prev.t || 1))
          : [0, 0, 0];
        const m1 = next
          ? b.deg.map((_, k) => (next.deg[k] - a.deg[k]) / (next.t - a.t || 1))
          : [0, 0, 0];

        const deg = a.deg.map((v, k) =>
          hermite(v, m0[k] * span, b.deg[k], m1[k] * span, s),
        );
        pose[joint] = [deg[0] * DEG, deg[1] * DEG, deg[2] * DEG];
        break;
      }
    }
  }

  return pose;
}

/**
 * Samples the clip's handshape timeline (step interpolation: a shape is
 * held from its key until the next). Returns null before the first key
 * or when the clip carries no handshape track (= "flat").
 */
export function sampleHandshape(
  clip: AnimationClip,
  time: number,
): HandshapeSpec | null {
  const keys = clip.handshapes;
  if (!keys || keys.length === 0) return null;
  if (time < keys[0].t) return null;
  let shape = keys[0].shape;
  for (const key of keys) {
    if (time >= key.t) shape = key.shape;
    else break;
  }
  return shape;
}

/** Cubic Hermite: p0·h00 + m0·h10 + p1·h01 + m1·h11 on s ∈ [0,1]. */
const hermite = (
  p0: number,
  m0: number,
  p1: number,
  m1: number,
  s: number,
): number => {
  const s2 = s * s;
  const s3 = s2 * s;
  return (
    (2 * s3 - 3 * s2 + 1) * p0 +
    (s3 - 2 * s2 + s) * m0 +
    (-2 * s3 + 3 * s2) * p1 +
    (s3 - s2) * m1
  );
};

const toRadians = (deg: [number, number, number]): [number, number, number] => [
  deg[0] * DEG,
  deg[1] * DEG,
  deg[2] * DEG,
];
