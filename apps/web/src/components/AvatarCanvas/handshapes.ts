import type { HandshapeName, HandshapeSpec } from "../../types/clips";
import handshapesJson from "./handshapes.json";

const DEG = Math.PI / 180;

export type FingerName = "index" | "middle" | "ring" | "pinky" | "thumb";

/**
 * Per-finger joint offsets in degrees: [x, z] on the proximal joint
 * (`f<side>_<finger>_1`) and the distal joint (`f<side>_<finger>_2`).
 * Values are authored for the +x side ("R"); the −x side mirrors z
 * (curl direction) while x (splay/forward) stays identical — both
 * hands share the same finger layout in rigSpec.json.
 */
export interface HandshapeDef {
  prox?: Partial<Record<FingerName, [number, number]>>;
  dist?: Partial<Record<FingerName, [number, number]>>;
}

const SHAPES = handshapesJson as unknown as Record<string, HandshapeDef>;

const FINGERS: FingerName[] = ["index", "middle", "ring", "pinky", "thumb"];

/** True if `name` is a known handshape in handshapes.json. */
export function isHandshape(name: string): name is HandshapeName {
  return name in SHAPES;
}

/**
 * Writes finger-joint rotation targets (radians) for the given spec
 * into `targets`, overwriting whatever the arm pose left there
 * (0 = flat). A bare name applies to both hands; an [R, L] tuple
 * sets them independently.
 */
export function applyHandshape(
  spec: HandshapeSpec,
  targets: Record<string, [number, number, number]>,
): void {
  const rShape: HandshapeName = Array.isArray(spec) ? spec[0] : spec;
  const lShape: HandshapeName = Array.isArray(spec) ? spec[1] : spec;
  applySide(rShape, "R", targets);
  applySide(lShape, "L", targets);
}

function applySide(
  shape: HandshapeName,
  side: "R" | "L",
  targets: Record<string, [number, number, number]>,
): void {
  const def: HandshapeDef = SHAPES[shape] ?? SHAPES.flat;
  const zSign = side === "R" ? 1 : -1;
  for (const finger of FINGERS) {
    const [px, pz] = def.prox?.[finger] ?? [0, 0];
    const [dx, dz] = def.dist?.[finger] ?? [0, 0];
    const prox = targets[`f${side}_${finger}_1`];
    const dist = targets[`f${side}_${finger}_2`];
    if (prox) {
      prox[0] = px * DEG;
      prox[1] = 0;
      prox[2] = pz * DEG * zSign;
    }
    if (dist) {
      dist[0] = dx * DEG;
      dist[1] = 0;
      dist[2] = dz * DEG * zSign;
    }
  }
}
