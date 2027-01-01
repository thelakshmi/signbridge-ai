#!/usr/bin/env node
/**
 * Verifies the avatar rig spec and sign animation clips:
 *  1. rigSpec.json — parents exist, no cycles, finite offsets
 *  2. each clip JSON — duration/keyframes valid, rotations in degrees,
 *     joint names exist in the rig
 *  3. forward kinematics — sampled poses produce finite joint positions
 *     and hands stay within arm reach of their shoulders
 *  4. (optional) if the API is running, every gloss token in the live
 *     mock lecture has a clip or is fingerspelled
 *
 * Run: npm run verify:rig
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const avatarDir = join(here, "..", "src", "components", "AvatarCanvas");
const clipsDir = join(avatarDir, "clips");

let failures = 0;
const fail = (msg) => {
  failures += 1;
  console.error(`  ✗ ${msg}`);
};
const ok = (msg) => console.log(`  ✓ ${msg}`);

// ---------- 1. Rig spec ----------
console.log("\n[1/4] Rig spec");
const rig = JSON.parse(readFileSync(join(avatarDir, "rigSpec.json"), "utf8"));
const handshapes = JSON.parse(
  readFileSync(join(avatarDir, "handshapes.json"), "utf8"),
);
const jointNames = new Set();
const byName = new Map();

for (const j of rig.joints) {
  if (jointNames.has(j.name)) fail(`duplicate joint "${j.name}"`);
  jointNames.add(j.name);
  byName.set(j.name, j);
}
for (const j of rig.joints) {
  if (j.parent !== null && !jointNames.has(j.parent)) {
    fail(`joint "${j.name}" references missing parent "${j.parent}"`);
  }
  if (!Array.isArray(j.parts) || j.parts.length === 0) {
    fail(`joint "${j.name}" has no body parts`);
    continue;
  }
  for (const p of j.parts) {
    const numbers = [
      ...(p.offset ?? []),
      ...(p.scale ?? []),
      ...(p.rotation ?? []),
      p.radius,
      p.length,
      p.radiusTop,
      p.radiusBottom,
      p.height,
      ...(p.size ?? []),
    ].filter((n) => n !== undefined);
    if (numbers.some((n) => !Number.isFinite(n))) {
      fail(`joint "${j.name}"/${p.shape} has non-finite geometry values`);
    }
    if (!["sphere", "capsule", "cylinder", "box"].includes(p.shape)) {
      fail(`joint "${j.name}": unknown shape "${p.shape}"`);
    }
    if (!p.color) fail(`joint "${j.name}"/${p.shape} missing color`);
  }
}
// cycle check
for (const j of rig.joints) {
  let cursor = j;
  const seen = new Set([cursor.name]);
  while (cursor.parent) {
    if (seen.has(cursor.parent)) {
      fail(`cycle detected at joint "${cursor.name}"`);
      break;
    }
    seen.add(cursor.parent);
    cursor = byName.get(cursor.parent);
    if (!cursor) break;
  }
}
if (failures === 0) ok(`${rig.joints.length} joints, hierarchy valid`);

// ---------- 2. Clip files ----------
console.log("\n[2/4] Clip files");
const clipFiles = readdirSync(clipsDir).filter((f) => f.endsWith(".json"));
const clips = new Map();

for (const file of clipFiles) {
  const clip = JSON.parse(readFileSync(join(clipsDir, file), "utf8"));
  const before = failures;

  if (!clip.clip_id) fail(`${file}: missing clip_id`);
  if (!(clip.duration > 0)) fail(`${file}: duration must be > 0`);
  if (!clip.tracks || typeof clip.tracks !== "object") {
    fail(`${file}: missing tracks`);
    clips.set(clip.clip_id, clip);
    continue;
  }

  for (const [joint, track] of Object.entries(clip.tracks)) {
    if (!jointNames.has(joint)) fail(`${file}: unknown joint "${joint}"`);
    if (!Array.isArray(track) || track.length === 0) {
      fail(`${file}: empty track for "${joint}"`);
      continue;
    }
    let lastT = -Infinity;
    for (const kf of track) {
      if (!Number.isFinite(kf.t) || kf.t < 0) fail(`${file}/${joint}: bad keyframe time ${kf.t}`);
      if (kf.t < lastT) fail(`${file}/${joint}: keyframes not in ascending order`);
      lastT = kf.t;
      if (kf.t > clip.duration) fail(`${file}/${joint}: keyframe t=${kf.t} exceeds duration ${clip.duration}`);
      if (!Array.isArray(kf.deg) || kf.deg.length !== 3 || !kf.deg.every(Number.isFinite)) {
        fail(`${file}/${joint}: deg must be [x,y,z]`);
      } else if (kf.deg.some((d) => Math.abs(d) > 360)) {
        fail(`${file}/${joint}: rotation ${kf.deg} looks like radians (max |deg| = 360)`);
      }
    }
  }
  if (clip.handshapes !== undefined) {
    if (!Array.isArray(clip.handshapes) || clip.handshapes.length === 0) {
      fail(`${file}: handshapes must be a non-empty array`);
    } else {
      let lastHs = -Infinity;
      for (const h of clip.handshapes) {
        const names = Array.isArray(h.shape) ? h.shape : [h.shape];
        if (Array.isArray(h.shape) && h.shape.length !== 2) {
          fail(`${file}: handshape tuple must be [R, L]`);
        }
        for (const n of names) {
          if (!handshapes[n]) fail(`${file}: unknown handshape "${n}"`);
        }
        if (!Number.isFinite(h.t) || h.t < 0 || h.t > clip.duration) {
          fail(`${file}: handshape t=${h.t} out of range 0..${clip.duration}`);
        }
        if (h.t < lastHs) fail(`${file}: handshape keys not in ascending order`);
        lastHs = h.t;
      }
    }
  }
  clips.set(clip.clip_id, clip);
  if (failures === before) ok(`${file} (${clip.duration}s, ${Object.keys(clip.tracks).length} tracks)`);
}

// ---------- 3. Forward kinematics ----------
console.log("\n[3/4] Forward kinematics (sampled poses)");

const DEG = Math.PI / 180;
const sampleAt = (clip, joint, time) => {
  const track = clip.tracks[joint];
  if (!track) return [0, 0, 0];
  if (time <= track[0].t) return track[0].deg;
  const last = track[track.length - 1];
  if (time >= last.t) return last.deg;
  for (let i = 0; i < track.length - 1; i++) {
    const a = track[i], b = track[i + 1];
    if (time >= a.t && time <= b.t) {
      const span = b.t - a.t || 1;
      const alpha = (time - a.t) / span;
      return a.deg.map((d, k) => d + (b.deg[k] - d) * alpha);
    }
  }
  return [0, 0, 0];
};

// Minimal mat4-free FK: accumulate position + rotation via rotation matrices.
const rotX = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c]; };
const rotY = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c]; };
const rotZ = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]]; };
const applyEuler = (v, deg) => rotZ(rotY(rotX(v, deg[0] * DEG), deg[1] * DEG), deg[2] * DEG);
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

const worldPositions = (clip, time) => {
  const world = new Map();
  for (const j of rig.joints) {
    const local = j.offset;
    const rotated = applyEuler(local, sampleAt(clip, j.name, time));
    world.set(j.name, j.parent ? add(world.get(j.parent), rotated) : rotated);
  }
  return world;
};

for (const clip of clips.values()) {
  const before = failures;
  const times = [0];
  for (const track of Object.values(clip.tracks)) {
    for (const kf of track) {
      times.push(kf.t, Math.min(kf.t + clip.duration / 20, clip.duration));
    }
  }
  for (const t of times) {
    const world = worldPositions(clip, t);
    for (const [name, pos] of world) {
      if (!pos.every(Number.isFinite)) fail(`${clip.clip_id}@${t}s: non-finite position for ${name}`);
      if (Math.abs(pos[0]) > 1.5 || pos[1] < -1.2 || pos[1] > 2.6 || Math.abs(pos[2]) > 1.6) {
        fail(`${clip.clip_id}@${t}s: ${name} out of bounds at [${pos.map((n) => n.toFixed(2))}]`);
      }
    }
    // Arm reach: hand must stay within forearm reach of its shoulder.
    for (const [shoulder, hand] of [["upperArmR", "handR"], ["upperArmL", "handL"]]) {
      const s = world.get(shoulder), h = world.get(hand);
      const dist = Math.hypot(h[0] - s[0], h[1] - s[1], h[2] - s[2]);
      if (dist > 0.72) fail(`${clip.clip_id}@${t}s: ${hand} too far from ${shoulder} (${dist.toFixed(2)}m > 0.72m)`);
    }
  }
  if (failures === before) ok(`${clip.clip_id}: ${times.length} sampled poses valid`);
}

// ---------- 4. Live API gloss coverage ----------
console.log("\n[4/4] Gloss coverage (live API)");
try {
  const res = await fetch("http://127.0.0.1:8000/api/v1/mock-lecture", {
    signal: AbortSignal.timeout(3000),
  });
  const lecture = await res.json();
  let tokens = 0;
  let covered = 0;
  for (const segment of lecture.segments) {
    for (const token of segment.isl_gloss_sequence) {
      tokens += 1;
      if (token.is_fingerspelled) {
        covered += 1;
      } else if (clips.has(token.clip_id)) {
        covered += 1;
      } else {
        fail(`no clip for gloss "${token.gloss}" (clip_id "${token.clip_id}")`);
      }
    }
  }
  if (covered === tokens) ok(`${covered}/${tokens} gloss tokens covered`);
} catch {
  console.log("  – API not reachable, skipping coverage check");
}

// ---------- Summary ----------
console.log("");
if (failures > 0) {
  console.error(`FAILED: ${failures} problem(s) found.`);
  process.exit(1);
}
console.log("All rig/clip checks passed.");
