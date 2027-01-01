/** A joint name in the avatar rig (see rigSpec.json). */
export type JointName = string;

/** One keyframe: time in seconds + joint rotation in degrees [x, y, z]. */
export interface Keyframe {
  t: number;
  deg: [number, number, number];
}

/** Per-joint rotation track, sampled and interpolated at playback time. */
export type ClipTrack = Keyframe[];

/**
 * Named handshapes (see handshapes.json): base gestures plus the
 * A–Z fingerspelling letters. Applied as finger-joint offsets on
 * top of the arm pose.
 */
export type HandshapeName =
  | "flat"
  | "fist"
  | "point"
  | "open5"
  | "curved"
  | "claw"
  | "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "I" | "J"
  | "K" | "L" | "M" | "N" | "O" | "P" | "Q" | "R" | "S" | "T"
  | "U" | "V" | "W" | "X" | "Y" | "Z";

/** One handshape keyframe: step-interpolated (held until the next key).
 *  Either one name for both hands or an [R, L] pair (e.g. a clawed
 *  signing hand over a flat platform palm). */
export type HandshapeSpec = HandshapeName | [HandshapeName, HandshapeName];

export interface HandshapeKey {
  t: number;
  shape: HandshapeSpec;
}

/**
 * A lightweight JSON animation clip keyed by `clip_id`.
 * Authored in degrees; converted to radians at load time.
 */
export interface AnimationClip {
  clip_id: string;
  duration: number;
  tracks: Record<JointName, ClipTrack>;
  /** Optional handshape timeline (absent = "flat" throughout). */
  handshapes?: HandshapeKey[];
}
