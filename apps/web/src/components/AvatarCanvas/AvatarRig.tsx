import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { VRM } from "@pixiv/three-vrm";
import type { GlossToken } from "../../types/lecture";
import type { HandshapeName, HandshapeSpec } from "../../types/clips";
import { buildSkeleton } from "./skeleton";
import { getClip } from "./clipLibrary";
import { sampleClip, sampleHandshape } from "./sampleClip";
import { applyHandshape } from "./handshapes";
import { loadVrm, retargetFrame } from "./vrmRetarget";

interface AvatarRigProps {
  activeToken: GlossToken | null;
  /** Progress 0–1 through the active token, or null when idle. */
  tokenProgress: number | null;
}

const DEG = Math.PI / 180;
const DAMPING = 7;

// Follow-through: distal joints damp slower than proximal ones, so the
// hand whips and settles behind the shoulder instead of moving rigidly.
const DAMPING_BY_JOINT: Record<string, number> = {
  upperArmR: 9.5,
  upperArmL: 9.5,
  forearmR: 6.5,
  forearmL: 6.5,
  handR: 5,
  handL: 5,
  spine: 8,
  chest: 8,
  neck: 6,
  head: 5.5,
};

/** Fingers snap crisply between handshapes (they are discrete states). */
const lambdaFor = (name: string): number =>
  name.startsWith("fR_") || name.startsWith("fL_")
    ? 16
    : (DAMPING_BY_JOINT[name] ?? DAMPING);

/** Letter handshape (A–Z) for a fingerspelled gloss at progress 0–1. */
function letterShape(gloss: string, progress: number): HandshapeName {
  const letters = gloss.replace(/_/g, "").toUpperCase().split("");
  if (letters.length === 0) return "flat";
  const idx = Math.min(
    Math.floor(progress * letters.length),
    letters.length - 1,
  );
  const ch = letters[idx];
  return /^[A-Z]$/.test(ch) ? (ch as HandshapeName) : "flat";
}

const REST: [number, number, number] = [0, 0, 0];

const SKIN = new THREE.Color("#e5ac82");
const EYE_WHITE = new THREE.Color("#f8f8f6");

type MouthState = "neutral" | "o" | "open" | "press";

/** Mouth shape multipliers applied to the base mesh scale. */
const MOUTH: Record<MouthState, [number, number, number]> = {
  neutral: [1, 1, 1],
  o: [0.55, 1.7, 1],
  open: [0.85, 2.1, 1.1],
  press: [1.15, 0.5, 1],
};

const FACE_PARTS = ["eyeR", "eyeL", "pupilR", "pupilL", "mouth"] as const;
const BLINK_DURATION = 0.16;

/**
 * Humanoid FK rig driven by sign animation clips:
 * - active gloss token → sampled clip pose (retimed to the token's duration)
 * - fingerspelled token → hold clip + letter cycling (procedural fallback)
 * - non-manual markers → head movement, eyebrow expression, mouth shape
 * - idle life → random blinking and pupil gaze toward the dominant hand
 * All joint rotations are damped toward their targets for smooth transitions.
 *
 * When a VRM avatar is available it is rendered instead of the box
 * figure; the box rig keeps animating (hidden) as the animation
 * source and `retargetFrame` mirrors its pose onto the VRM each frame.
 */
export function AvatarRig({ activeToken, tokenProgress }: AvatarRigProps) {
  const { group, joints, parts, restPositions } = useMemo(() => buildSkeleton(), []);

  const [vrm, setVrm] = useState<VRM | null>(null);
  const gazeObj = useMemo(() => new THREE.Object3D(), []);
  const tmpQuat = useMemo(() => new THREE.Quaternion(), []);

  useEffect(() => {
    let alive = true;
    loadVrm("/models/seed-san.vrm")
      .then((model) => {
        if (!alive) return;
        setVrm(model);
        group.visible = false;
        if (import.meta.env.DEV) {
          (window as unknown as { __sbVrm?: VRM }).__sbVrm = model;
        }
      })
      .catch((err: unknown) => {
        console.warn(
          "[SignBridge] VRM avatar unavailable, keeping the built-in rig.",
          err,
        );
      });
    return () => {
      alive = false;
    };
  }, [group]);

  useEffect(() => {
    if (import.meta.env.DEV) {
      (window as unknown as { __sbRig?: unknown }).__sbRig = { group, joints };
    }
  }, [group, joints]);

  // DEV-only: play an arbitrary registered clip straight from the console
  // (video → clip retarget testing): __sbPlayClip("youtube_isl", 20).
  const clipOverride = useRef<{
    clipId: string;
    duration: number;
    startedAt: number;
  } | null>(null);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as {
      __sbPlayClip?: (clipId: string, duration?: number) => void;
      __sbStopClip?: () => void;
      __sbClipPhase?: () => { clipId: string; phase: number } | null;
    };
    w.__sbPlayClip = (clipId, duration = 20) => {
      clipOverride.current = {
        clipId,
        duration,
        startedAt: performance.now() / 1000,
      };
    };
    w.__sbStopClip = () => {
      clipOverride.current = null;
    };
    // Readout for side-by-side capture scripts: current loop phase (s),
    // computed exactly the way useFrame does, so a paused reference video
    // can be paired with the matching clip frame.
    w.__sbClipPhase = () => {
      const ov = clipOverride.current;
      if (!ov) return null;
      const elapsed = performance.now() / 1000 - ov.startedAt;
      return {
        clipId: ov.clipId,
        phase: ov.duration > 0 ? elapsed % ov.duration : 0,
      };
    };
    return () => {
      delete w.__sbPlayClip;
      delete w.__sbStopClip;
      delete w.__sbClipPhase;
    };
  }, []);

  // Persistent per-joint rotation targets (radians), reset each frame.
  const targets = useMemo(() => {
    const map: Record<string, [number, number, number]> = {};
    for (const name of joints.keys()) map[name] = [0, 0, 0];
    return map;
  }, [joints]);

  // Base scales of deformable face parts (blink + mouth shapes).
  const baseScales = useMemo(() => {
    const map = new Map<string, THREE.Vector3>();
    for (const id of FACE_PARTS) {
      const mesh = parts.get(id);
      if (mesh) map.set(id, mesh.scale.clone());
    }
    return map;
  }, [parts]);

  const faceState = useRef({
    lift: 0,
    tilt: 0,
    mouth: "neutral" as MouthState,
    mouthTilt: 0,
  });
  const blink = useRef({ timer: 0.8 + Math.random() * 2.5, t: 0 });
  const gaze = useRef(0);
  const tmpVec = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);

    // Reset all targets to rest pose.
    for (const name of Object.keys(targets)) {
      targets[name][0] = 0;
      targets[name][1] = 0;
      targets[name][2] = 0;
    }
    faceState.current.lift = 0;
    faceState.current.tilt = 0;
    faceState.current.mouth = "neutral";
    faceState.current.mouthTilt = 0;

    // DEV override: a clip injected via window.__sbPlayClip takes over the
    // token slot (loops at natural speed) — used to test video→clip
    // retarget output against the source recording.
    const ov = clipOverride.current;
    let token = activeToken;
    let progress = tokenProgress;
    if (ov) {
      const elapsed = performance.now() / 1000 - ov.startedAt;
      progress = ov.duration > 0 ? (elapsed % ov.duration) / ov.duration : 0;
      token = {
        gloss: "__clip_override__",
        is_fingerspelled: false,
        clip_id: ov.clipId,
        start_offset: 0,
        duration: ov.duration,
        non_manual: { facial_expression: "neutral", head_movement: "none" },
      };
    }

    if (token && progress !== null) {

      // Clips are authored for both regular and fingerspelled tokens
      // (e.g. fs_complexity holds the hand in front of the shoulder while
      // the letters cycle in the status strip).
      const clip = getClip(token.clip_id);
      let handshape: HandshapeSpec = "flat";
      if (clip) {
        // Retime the clip to the token's allotted duration so
        // playback always stays in sync with the transcript.
        const pose = sampleClip(clip, progress * clip.duration);
        for (const joint of Object.keys(pose)) {
          if (targets[joint]) targets[joint] = pose[joint];
        }
        handshape =
          sampleHandshape(clip, progress * clip.duration) ?? "flat";
      } else if (token.is_fingerspelled) {
        // Fallback for fingerspelled tokens with no dedicated clip:
        // dominant hand raised to chest height, hand wiggles letter by letter
        // (letters shown in the status strip).
        const wiggle = Math.sin(progress * Math.PI * 8);
        targets.upperArmR = [-70 * DEG, 0, 15 * DEG];
        targets.forearmR = [-105 * DEG, 0, 0];
        targets.handR = [wiggle * 25 * DEG, 0, Math.cos(progress * Math.PI * 6) * 15 * DEG];
      }
      if (token.is_fingerspelled) {
        // Each letter cycles a real A–Z handshape on the raised hand
        // (same letters as the strip); the hanging hand stays flat.
        handshape = [letterShape(token.gloss, progress), "flat"];
      }
      applyHandshape(handshape, targets);

      // Non-manual markers (ISL grammar): head + face.
      const markers = token.non_manual;
      switch (markers?.head_movement) {
        case "nod":
          targets.head = [Math.sin(progress * Math.PI * 2) * 0.18, 0, 0];
          break;
        case "shake":
          targets.head = [0, Math.sin(progress * Math.PI * 2) * 0.2, 0];
          break;
        case "tilt_left":
          targets.head = [0, 0, 0.18];
          break;
        case "tilt_right":
          targets.head = [0, 0, -0.18];
          break;
        default:
          break;
      }

      switch (markers?.facial_expression) {
        case "question_brow_raise":
          faceState.current.lift = 0.035;
          faceState.current.mouth = "o";
          break;
        case "question_brow_furrow":
          faceState.current.lift = -0.008;
          faceState.current.tilt = 0.35;
          faceState.current.mouth = "press";
          break;
        case "emphasis":
          faceState.current.lift = 0.02;
          faceState.current.mouth = "open";
          break;
        case "negation":
          faceState.current.tilt = -0.25;
          faceState.current.mouth = "press";
          faceState.current.mouthTilt = -0.14;
          break;
        default:
          break;
      }
    }

    // Idle life: subtle breathing always (spine/chest micro-lean); slow
    // glance + weight shift only while idle — head markers take over
    // while a token is active.
    const elapsed = state.clock.elapsedTime;
    targets.spine[0] += Math.sin(elapsed * 1.1) * 0.012;
    targets.chest[0] += Math.sin(elapsed * 1.1 + 0.7) * 0.008;
    if (!token) {
      targets.hips[2] += Math.sin(elapsed * 0.45) * 0.02;
      targets.head[1] += Math.sin(elapsed * 0.31) * 0.05;
    }

    // Damp every joint toward its target rotation (distal joints lag
    // slightly — follow-through rather than rigid synchronization).
    for (const [name, pivot] of joints) {
      const target = targets[name] ?? REST;
      const lambda = lambdaFor(name);
      pivot.rotation.x = THREE.MathUtils.damp(pivot.rotation.x, target[0], lambda, dt);
      pivot.rotation.y = THREE.MathUtils.damp(pivot.rotation.y, target[1], lambda, dt);
      pivot.rotation.z = THREE.MathUtils.damp(pivot.rotation.z, target[2], lambda, dt);
    }

    // Eyebrows: lift (position.y) + tilt (rotation.z), mirrored per side.
    const { lift, tilt } = faceState.current;
    for (const side of ["browL", "browR"] as const) {
      const brow = joints.get(side);
      const rest = restPositions.get(side);
      if (!brow || !rest) continue;
      brow.position.y = THREE.MathUtils.damp(brow.position.y, rest.y + lift, DAMPING, dt);
      const sideTilt = side === "browL" ? tilt : -tilt;
      brow.rotation.z = THREE.MathUtils.damp(brow.rotation.z, sideTilt, DAMPING, dt);
    }

    // Blink: random timer, quick close→open; whites turn skin-toned while shut.
    const b = blink.current;
    b.timer -= dt;
    if (b.timer <= 0) {
      b.t = BLINK_DURATION;
      b.timer = 1.8 + Math.random() * 3.5;
    }
    let closed = 0;
    if (b.t > 0) {
      b.t = Math.max(0, b.t - dt);
      closed = Math.sin((b.t / BLINK_DURATION) * Math.PI);
    }
    for (const id of ["eyeR", "eyeL"] as const) {
      const mesh = parts.get(id);
      const base = baseScales.get(id);
      if (!mesh || !base) continue;
      mesh.scale.y = base.y * (1 - 0.87 * closed);
      const mat = (mesh as THREE.Mesh).material as THREE.MeshStandardMaterial;
      mat.color.lerpColors(SKIN, EYE_WHITE, 1 - closed);
    }
    for (const id of ["pupilR", "pupilL"] as const) {
      const mesh = parts.get(id);
      const base = baseScales.get(id);
      if (!mesh || !base) continue;
      mesh.scale.y = base.y * (1 - 0.8 * closed);
    }

    // Mouth shape from the active expression (damped for smooth transitions).
    const mouth = parts.get("mouth");
    const mouthBase = baseScales.get("mouth");
    if (mouth && mouthBase) {
      const [mx, my, mz] = MOUTH[faceState.current.mouth];
      mouth.scale.x = THREE.MathUtils.damp(mouth.scale.x, mouthBase.x * mx, DAMPING, dt);
      mouth.scale.y = THREE.MathUtils.damp(mouth.scale.y, mouthBase.y * my, DAMPING, dt);
      mouth.scale.z = THREE.MathUtils.damp(mouth.scale.z, mouthBase.z * mz, DAMPING, dt);
      mouth.rotation.z = THREE.MathUtils.damp(mouth.rotation.z, faceState.current.mouthTilt, DAMPING, dt);
    }

    // Pupils drift toward the dominant hand while signing, center when idle.
    let gazeTarget = 0;
    if (token) {
      const hand = joints.get("handR");
      if (hand) {
        hand.getWorldPosition(tmpVec);
        gazeTarget = THREE.MathUtils.clamp(tmpVec.x * 1.6, -1, 1) * 0.005;
      }
    }
    gaze.current = THREE.MathUtils.damp(gaze.current, gazeTarget, 5, dt);
    for (const id of ["pupilR", "pupilL"] as const) {
      const pupil = parts.get(id);
      const rest = restPositions.get(id);
      if (!pupil || !rest) continue;
      pupil.position.x = rest.x + gaze.current;
    }

    // Mirror the finished pose onto the VRM avatar (if loaded).
    if (vrm) {
      if (token) {
        joints.get("handR")?.getWorldPosition(gazeObj.position);
      } else {
        const head = joints.get("head");
        if (head) {
          head.getWorldPosition(gazeObj.position);
          head.getWorldQuaternion(tmpQuat);
          gazeObj.position.add(
            tmpVec.set(0, 0, 1).applyQuaternion(tmpQuat).multiplyScalar(2.5),
          );
        }
      }
      gazeObj.updateMatrixWorld();

      retargetFrame(
        vrm,
        group,
        joints,
        {
          blink: closed,
          mouth: faceState.current.mouth,
          browRaise: THREE.MathUtils.clamp(lift / 0.035, 0, 1),
          browFurrow: THREE.MathUtils.clamp(-lift / 0.008, 0, 1),
          browTilt: (Math.abs(tilt) / 0.35) * (lift >= 0 ? 1 : 0.35),
          dt,
        },
        gazeObj,
      );
      vrm.update(dt);
    }
  });

  return (
    <>
      {vrm && <primitive object={vrm.scene} />}
      <primitive object={group} />
    </>
  );
}
