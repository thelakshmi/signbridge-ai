import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { VRMLoaderPlugin, VRMUtils, type VRM } from "@pixiv/three-vrm";

/**
 * Drives a VRM humanoid avatar from the box-man rig.
 *
 * The rig remains the single source of truth for animation (clips,
 * markers, handshapes, damping, blink, gaze). Each frame we read the
 * rig's live world orientations and pose the VRM's raw humanoid bones
 * to match. Every bone is aligned with two vectors — its axis (toward
 * its child joint) and a reference axis (local +X, or the palm normal
 * for hands) — so the mapping is independent of how the model's rest
 * pose differs from ours (T-pose vs. arms hanging).
 *
 * Hands are matched by side (+x side of the rig → +x side of the
 * model) so limbs land in the same world space and palm chirality
 * stays consistent. Face goes through VRM expressions (blink, mouth,
 * brows) plus `lookAt` for gaze. The loader is created with
 * `autoUpdateHumanBones: false`, so nothing overwrites the raw bones
 * we assign here.
 */

/** Our shoulder height in rig space (rigSpec: 0.98+0.14+0.24+0.14). */
const SHOULDER_Y = 1.5;

/**
 * Yaw applied to the model after loading. VRM 1.0 models are
 * spec'd to face +Z (toward our camera); flip to Math.PI if a
 * model ever shows its back.
 */
const FACING = 0;

/** Body chain: our joint → VRM bone suffix (parents before children). */
const BODY: ReadonlyArray<readonly [string, string]> = [
  ["hips", "hips"],
  ["spine", "spine"],
  ["chest", "chest"],
  ["neck", "neck"],
  ["head", "head"],
];

/** Per-side chain: our base name + (R|L) → VRM side + suffix. */
const SIDE_BODY: ReadonlyArray<readonly [string, string]> = [
  ["upperArm", "UpperArm"],
  ["forearm", "LowerArm"],
  ["hand", "Hand"],
  ["upperLeg", "UpperLeg"],
  ["lowerLeg", "LowerLeg"],
];

/** Our joint → child joint used as the bone axis (our side). */
const OUR_CHILD: Record<string, string> = {
  hips: "spine",
  spine: "chest",
  chest: "neck",
  neck: "head",
  upperArmR: "forearmR",
  forearmR: "handR",
  upperArmL: "forearmL",
  forearmL: "handL",
  upperLegR: "lowerLegR",
  lowerLegR: "footR",
  upperLegL: "lowerLegL",
  lowerLegL: "footL",
};

/** VRM bone → child bone used as the bone axis (model side). */
const MODEL_CHILD_BONE: Record<string, string> = {
  hips: "spine",
  spine: "chest",
  chest: "neck",
  neck: "head",
  rightUpperArm: "rightLowerArm",
  rightLowerArm: "rightHand",
  leftUpperArm: "leftLowerArm",
  leftLowerArm: "leftHand",
  rightUpperLeg: "rightLowerLeg",
  leftUpperLeg: "leftLowerLeg",
  // lowerLeg → foot resolved below (foot bones are not driven).
};

const OUR_FINGERS = ["thumb", "index", "middle", "ring", "pinky"] as const;

/** VRM capital names for our finger names (VRM uses "Little"). */
const FINGER_CAP: Record<(typeof OUR_FINGERS)[number], string> = {
  thumb: "Thumb",
  index: "Index",
  middle: "Middle",
  ring: "Ring",
  pinky: "Little",
};

/** Child bone along a VRM finger chain (thumb has no Intermediate). */
function fingerChildBone(bone: string): string | null {
  if (bone.endsWith("Metacarpal")) return bone.slice(0, -10) + "Proximal";
  if (bone.endsWith("Intermediate")) return bone.slice(0, -12) + "Distal";
  if (bone.endsWith("Proximal")) {
    return bone.slice(0, -8) + (bone.includes("Thumb") ? "Distal" : "Intermediate");
  }
  return null;
}

/** Face values for one frame (computed by AvatarRig). */
export interface FaceInput {
  /** 0–1 eye closure (already a smooth curve). */
  blink: number;
  mouth: "neutral" | "o" | "open" | "press";
  /** 0–1 brow raise / furrow / tilt amounts. */
  browRaise: number;
  browFurrow: number;
  browTilt: number;
  dt: number;
}

interface Entry {
  /** Rig joint driving this bone ("" for copy-only entries). */
  ourName: string;
  /** VRM humanoid bone name (for child/palm lookups). */
  boneName: string;
  node: THREE.Object3D;
  /** Bone axis in the rig joint's local frame (rest = identity). */
  ourLocalDir: THREE.Vector3;
  /** 0 → reference axis is local +X; ±1 → palm normal direction. */
  ourPalmSign: number;
  /** Inverse of the model bone's rest frame (local space). */
  modelInvFrame: THREE.Quaternion;
  // Per-frame scratch:
  ourFrame: THREE.Quaternion;
  targetWorld: THREE.Quaternion;
  // Parent link for the local-space conversion:
  parentEntry: Entry | null;
  /** Rest locals between parentEntry (or scene) and this node's parent. */
  staticLocals: THREE.Quaternion[];
  /** Non-null → copy this entry's parent local instead of aligning. */
  copyFrom: Entry | null;
}

interface RetargetState {
  entries: Entry[];
  /** World quaternion of vrm.scene (captured after placement). */
  sceneWorld: THREE.Quaternion;
  /** Damped expression weights. */
  expr: Record<string, number>;
}

const states = new WeakMap<VRM, RetargetState>();
const EXPR_KEYS = ["aa", "oh", "ee", "surprised", "angry", "sad"] as const;

// Module-level scratch (single-threaded render loop).
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _dir = new THREE.Vector3();
const _ref = new THREE.Vector3();
const _frame = new THREE.Quaternion();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _e3 = new THREE.Vector3();
const _m = new THREE.Matrix4();
const X_AXIS = new THREE.Vector3(1, 0, 0);

/**
 * Builds the quaternion whose local +X maps to `dir` and local +Y
 * maps to `ref` (orthogonalized) — a full swing+twist orientation
 * from two direction vectors.
 */
function frameQuat(dir: THREE.Vector3, ref: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  _e1.copy(dir).normalize();
  _e2.copy(ref).addScaledVector(_e1, -ref.dot(_e1));
  if (_e2.lengthSq() < 1e-8) {
    _e2.set(0, 0, 1).addScaledVector(_e1, -_e1.z);
    if (_e2.lengthSq() < 1e-8) _e2.set(1, 0, 0).addScaledVector(_e1, -_e1.x);
  }
  _e2.normalize();
  _e3.crossVectors(_e1, _e2);
  _m.makeBasis(_e1, _e2, _e3);
  return out.setFromRotationMatrix(_m);
}

/** Static world position of a rig joint (rig joint positions never animate). */
function restWorldPos(node: THREE.Object3D, root: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 {
  out.set(0, 0, 0);
  let n: THREE.Object3D | null = node;
  while (n && n !== root) {
    out.add(n.position);
    n = n.parent;
  }
  return out;
}

let vrmCache: Promise<VRM> | null = null;

/**
 * Loads and places a VRM avatar (module-cached). The model is scaled
 * so its shoulders sit at the rig's shoulder height, keeping the
 * existing camera framing.
 */
export function loadVrm(url: string): Promise<VRM> {
  vrmCache ??= (async () => {
    const loader = new GLTFLoader();
    loader.register(
      (parser) => new VRMLoaderPlugin(parser, { autoUpdateHumanBones: false }),
    );
    const gltf = await loader.loadAsync(url);
    const vrm = (gltf.userData as { vrm?: VRM }).vrm;
    if (!vrm) throw new Error(`not a VRM file: ${url}`);
    if (vrm.meta.metaVersion === "0") VRMUtils.rotateVRM0(vrm);

    const scene = vrm.scene;
    scene.position.set(0, 0, 0);
    scene.rotation.set(0, 0, 0);
    scene.scale.setScalar(1);
    scene.updateMatrixWorld(true);

    const bones = vrm.humanoid.humanBones as unknown as Record<
      string,
      { node: THREE.Object3D } | undefined
    >;
    const arm = bones.rightUpperArm?.node ?? bones.leftUpperArm?.node;
    if (arm) {
      const shoulderY = arm.getWorldPosition(_v).y;
      if (shoulderY > 0.05) scene.scale.setScalar(SHOULDER_Y / shoulderY);
    }
    scene.rotation.y = FACING;
    scene.updateMatrixWorld(true);

    // Seed-san carries a backpack-mounted robot arm (`robo_arm_*`
    // meshes). Its bones aren't humanoid-driven, so it sits extended
    // across the signing space and reads as a stray second arm — hide
    // it. (The backpack's cables hang down the back, out of view.)
    // Harmless no-op if the model has no such meshes.
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh && o.name.startsWith("robo_arm")) o.visible = false;
    });

    return vrm;
  })();
  return vrmCache;
}

function buildState(
  vrm: VRM,
  ourRoot: THREE.Object3D,
  joints: Map<string, THREE.Object3D>,
): RetargetState {
  vrm.scene.updateMatrixWorld(true);
  const bones = vrm.humanoid.humanBones as unknown as Record<
    string,
    { node: THREE.Object3D } | undefined
  >;
  const boneNode = (name: string): THREE.Object3D | undefined => bones[name]?.node;

  // Side mapping: the rig's "R" side sits at +x; map it to whichever
  // model arm is also at +x so limbs land in the same world space
  // (this also keeps palm chirality consistent).
  let rIsRightName = true;
  const ourRArm = joints.get("upperArmR");
  const modelRArm = boneNode("rightUpperArm");
  const modelLArm = boneNode("leftUpperArm");
  if (ourRArm && modelRArm && modelLArm) {
    const ourRAtPosX = restWorldPos(ourRArm, ourRoot, _v).x > 0;
    const modelRAtPosX =
      modelRArm.getWorldPosition(_v2).x > modelLArm.getWorldPosition(_v3).x;
    rIsRightName = ourRAtPosX === modelRAtPosX;
  }
  const side = (s: "R" | "L"): string =>
    (s === "R") === rIsRightName ? "right" : "left";

  // -- create entries (align mode first; copy entries need nodeEntry).
  const entries: Entry[] = [];
  const nodeEntry = new Map<THREE.Object3D, Entry>();

  const pushAlign = (ourName: string, boneName: string): void => {
    const node = boneNode(boneName);
    if (!node || !joints.has(ourName)) return;
    const e: Entry = {
      ourName,
      boneName,
      node,
      ourLocalDir: new THREE.Vector3(),
      ourPalmSign: 0,
      modelInvFrame: new THREE.Quaternion(),
      ourFrame: new THREE.Quaternion(),
      targetWorld: new THREE.Quaternion(),
      parentEntry: null,
      staticLocals: [],
      copyFrom: null,
    };
    entries.push(e);
    nodeEntry.set(node, e);
  };

  for (const [our, suffix] of BODY) pushAlign(our, suffix);
  for (const s of ["R", "L"] as const) {
    for (const [base, suffix] of SIDE_BODY) pushAlign(base + s, side(s) + suffix);
    for (const f of OUR_FINGERS) {
      const cap = FINGER_CAP[f];
      const p = side(s);
      const isThumb = f === "thumb";
      pushAlign(`f${s}_${f}_1`, p + cap + (isThumb ? "Metacarpal" : "Proximal"));
      pushAlign(`f${s}_${f}_2`, p + cap + (isThumb ? "Proximal" : "Intermediate"));
      // Distal tip: rigidly follows the segment we drive.
      const tip = boneNode(p + cap + "Distal");
      if (tip && !nodeEntry.has(tip)) {
        const parent = tip.parent ? nodeEntry.get(tip.parent) : undefined;
        if (parent) {
          entries.push({
            ourName: "",
            boneName: "",
            node: tip,
            ourLocalDir: new THREE.Vector3(),
            ourPalmSign: 0,
            modelInvFrame: new THREE.Quaternion(),
            ourFrame: new THREE.Quaternion(),
            targetWorld: new THREE.Quaternion(),
            parentEntry: null,
            staticLocals: [],
            copyFrom: parent,
          });
        }
      }
    }
  }

  // -- parent links: nearest driven ancestor + rest locals in between.
  for (const e of entries) {
    if (e.copyFrom) continue;
    let n: THREE.Object3D | null = e.node.parent;
    while (n && n !== vrm.scene) {
      const pe = nodeEntry.get(n);
      if (pe) {
        e.parentEntry = pe;
        break;
      }
      e.staticLocals.unshift(n.quaternion.clone());
      n = n.parent;
    }
  }

  // -- our rest positions (static: only rotations animate).
  const restPos = new Map<string, THREE.Vector3>();
  for (const [name, node] of joints) {
    restPos.set(name, restWorldPos(node, ourRoot, new THREE.Vector3()));
  }

  const ourDir = (ourName: string): THREE.Vector3 => {
    const self = restPos.get(ourName);
    if (!self) return new THREE.Vector3(0, -1, 0);
    if (ourName === "head" || ourName.endsWith("_2")) {
      // Leaf joint: axis = parent joint → self.
      const pivot = joints.get(ourName);
      const parentPos = pivot?.parent ? restPos.get(pivot.parent.name) : undefined;
      if (parentPos) return self.clone().sub(parentPos).normalize();
      return new THREE.Vector3(0, 1, 0);
    }
    if (ourName === "handR" || ourName === "handL") {
      const s = ourName.endsWith("R") ? "R" : "L";
      const avg = new THREE.Vector3();
      let count = 0;
      for (const f of ["index", "middle", "ring", "pinky"]) {
        const fp = restPos.get(`f${s}_${f}_1`);
        if (fp) {
          avg.add(fp);
          count++;
        }
      }
      if (count > 0) return avg.divideScalar(count).sub(self).normalize();
      return new THREE.Vector3(0, -1, 0);
    }
    const childName = ourName.endsWith("_1")
      ? ourName.slice(0, -1) + "2"
      : OUR_CHILD[ourName];
    const child = childName ? restPos.get(childName) : undefined;
    if (child) return child.clone().sub(self).normalize();
    return new THREE.Vector3(0, -1, 0);
  };

  // -- model rest frame data.
  const modelDirWorld = (node: THREE.Object3D, boneName: string): THREE.Vector3 => {
    const self = node.getWorldPosition(new THREE.Vector3());
    if (boneName.endsWith("Hand")) {
      const p = boneName.startsWith("right") ? "right" : "left";
      const avg = new THREE.Vector3();
      let count = 0;
      for (const f of ["Index", "Middle", "Ring", "Little"]) {
        const n = boneNode(p + f + "Proximal");
        if (n) {
          avg.add(n.getWorldPosition(new THREE.Vector3()));
          count++;
        }
      }
      if (count > 0) return avg.divideScalar(count).sub(self).normalize();
    } else {
      const childBone =
        MODEL_CHILD_BONE[boneName] ?? fingerChildBone(boneName);
      const child = childBone ? boneNode(childBone) : undefined;
      if (child) {
        return child.getWorldPosition(new THREE.Vector3()).sub(self).normalize();
      }
    }
    const parent = node.parent;
    if (parent) return self.sub(parent.getWorldPosition(new THREE.Vector3())).normalize();
    return new THREE.Vector3(0, -1, 0);
  };

  // Palm normal from bone directions: right hand = thumb × fingers,
  // left hand = fingers × thumb (anatomical chirality).
  const modelPalmWorld = (node: THREE.Object3D, boneName: string): THREE.Vector3 | null => {
    const p = boneName.startsWith("right") ? "right" : "left";
    const finger = boneNode(p + "MiddleProximal");
    const thumb = boneNode(p + "ThumbProximal");
    if (!finger || !thumb) return null;
    const self = node.getWorldPosition(new THREE.Vector3());
    const f = finger.getWorldPosition(new THREE.Vector3()).sub(self);
    const t = thumb.getWorldPosition(new THREE.Vector3()).sub(self);
    if (f.lengthSq() < 1e-10 || t.lengthSq() < 1e-10) return null;
    f.normalize();
    t.normalize();
    const palm = new THREE.Vector3();
    if (boneName.startsWith("right")) palm.crossVectors(t, f);
    else palm.crossVectors(f, t);
    if (palm.lengthSq() < 1e-8) return null;
    return palm.normalize();
  };

  for (const e of entries) {
    if (e.copyFrom) continue;
    e.ourLocalDir.copy(ourDir(e.ourName));
    if (e.ourName === "handR") e.ourPalmSign = -1; // palm faces -x at rest
    else if (e.ourName === "handL") e.ourPalmSign = 1; // palm faces +x at rest

    const restQ = e.node.getWorldQuaternion(new THREE.Quaternion());
    const invRest = restQ.clone().invert();
    const localDir = modelDirWorld(e.node, e.boneName).applyQuaternion(invRest);
    let refLocal = _v.set(1, 0, 0);
    if (e.boneName.endsWith("Hand")) {
      const palmW = modelPalmWorld(e.node, e.boneName);
      if (palmW) refLocal = palmW.applyQuaternion(invRest);
    }
    frameQuat(localDir, refLocal, _frame);
    e.modelInvFrame.copy(_frame).invert();
  }

  return {
    entries,
    sceneWorld: vrm.scene.getWorldQuaternion(new THREE.Quaternion()),
    expr: { aa: 0, oh: 0, ee: 0, surprised: 0, angry: 0, sad: 0 },
  };
}

function applyFace(vrm: VRM, st: RetargetState, face: FaceInput): void {
  const em = vrm.expressionManager;
  if (!em) return;
  const target: Record<string, number> = {
    aa: 0,
    oh: 0,
    ee: 0,
    surprised: 0,
    angry: 0,
    sad: 0,
  };
  if (face.mouth === "open") target.aa = 1;
  else if (face.mouth === "o") target.oh = 1;
  else if (face.mouth === "press") target.ee = 0.6;
  target.surprised = face.browRaise;
  target.angry = face.browFurrow;
  target.sad = face.browTilt;
  const k = Math.min(1, 12 * face.dt);
  for (const key of EXPR_KEYS) {
    st.expr[key] += (target[key] - st.expr[key]) * k;
    em.setValue(key, st.expr[key]);
  }
  em.setValue("blink", face.blink);
}

/**
 * Poses the VRM to match the rig's current world orientation and
 * applies face/gaze. Call once per frame after the rig's damping.
 */
export function retargetFrame(
  vrm: VRM,
  ourRoot: THREE.Object3D,
  joints: Map<string, THREE.Object3D>,
  face: FaceInput,
  gaze: THREE.Object3D,
): void {
  let st = states.get(vrm);
  if (!st) {
    st = buildState(vrm, ourRoot, joints);
    states.set(vrm, st);
  }

  ourRoot.updateMatrixWorld(true);
  gaze.updateMatrixWorld();

  // 1. rig world orientation → target world quaternion per bone.
  for (const e of st.entries) {
    if (e.copyFrom) continue;
    const pivot = joints.get(e.ourName);
    if (!pivot) continue;
    pivot.getWorldQuaternion(_q);
    _dir.copy(e.ourLocalDir).applyQuaternion(_q);
    _ref.copy(X_AXIS).applyQuaternion(_q);
    if (e.ourPalmSign !== 0) _ref.multiplyScalar(e.ourPalmSign);
    frameQuat(_dir, _ref, _frame);
    e.targetWorld.copy(_frame).multiply(e.modelInvFrame);
  }

  // 2. convert to model-local and assign (parents before children).
  for (const e of st.entries) {
    if (e.copyFrom) {
      e.node.quaternion.copy(e.copyFrom.node.quaternion);
      continue;
    }
    _q2.copy(e.parentEntry ? e.parentEntry.targetWorld : st.sceneWorld);
    for (const q of e.staticLocals) _q2.multiply(q);
    e.node.quaternion.copy(_q2.invert().multiply(e.targetWorld));
  }

  applyFace(vrm, st, face);
  if (vrm.lookAt) vrm.lookAt.target = gaze;
}
