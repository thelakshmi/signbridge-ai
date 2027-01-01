#!/usr/bin/env node
/**
 * Signs are authored as WRIST TARGET POSITIONS in world space (intuitive:
 * "hands in front of the chest at y=1.32"), then solved to shoulder/elbow
 * Euler angles with 2-link inverse kinematics, and written as JSON clips.
 *
 * After writing, every clip is verified by forward kinematics: the solved
 * angles must reproduce the target wrist positions at each keyframe.
 *
 * Run: node scripts/authorClips.mjs
 */
import { writeFileSync, readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const clipsDir = join(here, "..", "src", "components", "AvatarCanvas", "clips");

const D = Math.PI / 180;
const L1 = 0.31; // upper arm
const L2 = 0.3; // forearm (shoulder → wrist)
const SHOULDER = { R: [0.31, 1.5, 0], L: [-0.31, 1.5, 0] };
const REST = { R: [0.31, 0.89, 0], L: [-0.31, 0.89, 0] };
const POLE = { R: [0.55, -0.75, 0.25], L: [-0.55, -0.75, 0.25] }; // elbow hint: low & out

const sub = (a, b) => a.map((x, i) => x - b[i]);
const add = (a, b) => a.map((x, i) => x + b[i]);
const scale = (a, s) => a.map((x) => x * s);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const norm = (a) => Math.sqrt(dot(a, a));
const normalize = (a) => {
  const n = norm(a) || 1;
  return scale(a, 1 / n);
};
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

/** Unit direction → Euler [x, 0, z] (deg) such that R(x,0,z)·(0,-1,0) = dir. */
function dirToEulerDeg(dir) {
  const z = Math.asin(clamp(dir[0], -1, 1));
  const x = Math.atan2(-dir[2], -dir[1]);
  return [x / D, 0, z / D];
}

/** Rotation matrix R = Rx(x)·Ry(y)·Rz(z) (three.js XYZ Euler order). */
function eulerMat(x, y, z) {
  const cx = Math.cos(x), sx = Math.sin(x);
  const cy = Math.cos(y), sy = Math.sin(y);
  const cz = Math.cos(z), sz = Math.sin(z);
  return [
    [cy * cz, -cy * sz, sy],
    [cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy],
    [sx * sz - cx * sy * cz, sx *cz + cx * sy * sz, cx * cy],
  ];
}
const matVec = (m, v) => m.map((row) => dot(row, v));
const transpose = (m) => m[0].map((_, i) => m.map((row) => row[i]));

/** Solve one arm so the wrist lands at target H. Returns Euler degrees. */
function solveArm(side, H) {
  const S = SHOULDER[side];
  const v = sub(H, S);
  const dist = norm(v);
  if (dist > L1 + L2 + 1e-6) {
    throw new Error(`unreachable target ${H} (d=${dist.toFixed(3)} > ${(L1 + L2).toFixed(3)})`);
  }
  const d = Math.min(dist, L1 + L2);
  const dir = normalize(v);
  const cosA = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const A = Math.acos(cosA);

  // Elbow plane: rotate shoulder→wrist direction toward the pole vector.
  const pole = POLE[side];
  let perp = sub(pole, scale(dir, dot(pole, dir)));
  if (norm(perp) < 1e-6) perp = [0, 0, 1];
  perp = normalize(perp);

  const u = add(scale(dir, Math.cos(A)), scale(perp, Math.sin(A)));
  const E = add(S, scale(u, L1));
  const f = normalize(sub(H, E));

  const upper = dirToEulerDeg(u);
  const P = eulerMat(upper[0] * D, upper[1] * D, upper[2] * D);
  const localF = matVec(transpose(P), f);
  const fore = dirToEulerDeg(localF);
  return { upper, fore };
}

/** Forward kinematics: wrist position from Euler degrees. */
function fkWrist(side, upperDeg, foreDeg) {
  const S = SHOULDER[side];
  const Ru = eulerMat(upperDeg[0] * D, upperDeg[1] * D, upperDeg[2] * D);
  const Rf = eulerMat(foreDeg[0] * D, foreDeg[1] * D, foreDeg[2] * D);
  const upperDir = matVec(Ru, [0, -1, 0]);
  const E = add(S, scale(upperDir, L1));
  const foreDir = matVec(Ru, matVec(Rf, [0, -1, 0]));
  return add(E, scale(foreDir, L2));
}

// ---------------------------------------------------------------------------
// Pose definitions: wrist targets in world space (x=right, y=up, z=toward viewer)
// Body: shoulders (±0.31, 1.50, 0) · chest front ≈ z 0.16 · signing space z 0.3–0.5
// ---------------------------------------------------------------------------
const POSES = {
  common_today: {
    duration: 0.9,
    handshapes: [{ t: 0, shape: "flat" }, { t: 0.12, shape: ["B", "flat"] }],
    keys: [
      { t: 0.0, R: REST.R, L: REST.L },
      { t: 0.15, R: [0.26, 1.76, 0.12] }, // hand at temple
      { t: 0.4, R: [0.28, 1.62, 0.44] }, // tap forward
      { t: 0.65, R: [0.26, 1.72, 0.24] }, // back up
      { t: 0.9, R: REST.R, L: REST.L },
    ],
  },
  common_we: {
    duration: 0.6,
    handshapes: [{ t: 0, shape: "flat" }, { t: 0.1, shape: "open5" }],
    keys: [
      { t: 0.0, R: REST.R, L: REST.L },
      { t: 0.12, R: [0.12, 1.34, 0.42], L: [-0.12, 1.34, 0.42] }, // hands center front
      { t: 0.38, R: [0.56, 1.3, 0.26], L: [-0.56, 1.3, 0.26] }, // sweep wide
      { t: 0.6, R: REST.R, L: REST.L },
    ],
  },
  common_learn: {
    duration: 1.0,
    handshapes: [
      { t: 0, shape: "flat" },
      { t: 0.3, shape: "flat" },
      { t: 0.58, shape: ["claw", "flat"] }, // R grasps onto flat L palm
      { t: 0.82, shape: ["claw", "flat"] },
      { t: 1.0, shape: "flat" },
    ],
    keys: [
      { t: 0.0, R: REST.R, L: REST.L },
      { t: 0.3, R: [0.22, 1.8, 0.12], L: [-0.14, 1.26, 0.4] }, // R at forehead, L palm ready
      { t: 0.7, R: [-0.04, 1.34, 0.42], L: [-0.14, 1.26, 0.4] }, // R lands on L palm
      { t: 1.0, R: REST.R, L: REST.L },
    ],
  },
  stem_binary_search: {
    duration: 1.5,
    handshapes: [
      { t: 0, shape: "flat" },
      { t: 0.2, shape: "flat" },
      { t: 0.5, shape: "open5" }, // spread during the split
      { t: 0.7, shape: "open5" },
      { t: 0.9, shape: "flat" },
    ],
    keys: [
      { t: 0.0, R: REST.R, L: REST.L },
      { t: 0.2, R: [0.14, 1.32, 0.44], L: [-0.14, 1.32, 0.44] }, // center
      { t: 0.55, R: [0.54, 1.3, 0.4], L: [-0.54, 1.3, 0.4] }, // split apart
      { t: 0.95, R: [0.34, 1.31, 0.44], L: [-0.34, 1.31, 0.44] }, // halve
      { t: 1.25, R: [0.17, 1.33, 0.46], L: [-0.17, 1.33, 0.46] }, // meet
      { t: 1.5, R: REST.R, L: REST.L },
    ],
  },
  stem_algorithm: {
    duration: 1.0,
    handshapes: [{ t: 0, shape: "flat" }, { t: 0.18, shape: ["point", "flat"] }],
    keys: [
      { t: 0.0, R: REST.R, L: REST.L },
      { t: 0.2, R: [0.04, 1.48, 0.44], L: [-0.12, 1.24, 0.42] }, // R above L palm
      { t: 0.45, R: [0.02, 1.33, 0.44], L: [-0.12, 1.24, 0.42] }, // tap
      { t: 0.62, R: [0.05, 1.5, 0.44], L: [-0.12, 1.24, 0.42] }, // lift
      { t: 0.8, R: [0.03, 1.35, 0.44], L: [-0.12, 1.24, 0.42] }, // tap
      { t: 1.0, R: REST.R, L: REST.L },
    ],
  },
  stem_array: {
    duration: 1.0,
    handshapes: [{ t: 0, shape: "flat" }, { t: 0.22, shape: "B" }],
    keys: [
      { t: 0.0, R: REST.R, L: REST.L },
      { t: 0.25, R: [0.1, 1.52, 0.42], L: [-0.1, 1.52, 0.42] }, // top center
      { t: 0.5, R: [0.44, 1.52, 0.4], L: [-0.44, 1.52, 0.4] }, // top corners
      { t: 0.75, R: [0.44, 1.14, 0.4], L: [-0.44, 1.14, 0.4] }, // bottom corners
      { t: 0.9, R: [0.12, 1.12, 0.42], L: [-0.12, 1.12, 0.42] }, // bottom center
      { t: 1.0, R: REST.R, L: REST.L },
    ],
  },
  common_fast: {
    duration: 1.0,
    // ISL reference: "both hands … then move quickly apart" (repeated).
    handshapes: [{ t: 0, shape: "flat" }, { t: 0.18, shape: "fist" }],
    keys: [
      { t: 0.0, R: REST.R, L: REST.L },
      { t: 0.2, R: [0.12, 1.3, 0.4], L: [-0.12, 1.3, 0.4] }, // fists to centre
      { t: 0.45, R: [0.5, 1.28, 0.3], L: [-0.5, 1.28, 0.3] }, // flick apart
      { t: 0.65, R: [0.14, 1.3, 0.4], L: [-0.14, 1.3, 0.4] }, // back to centre
      { t: 0.85, R: [0.48, 1.29, 0.32], L: [-0.48, 1.29, 0.32] }, // apart again
      { t: 1.0, R: REST.R, L: REST.L },
    ],
  },
  common_why: {
    duration: 1.2,
    // ISL reference: "touch forehead, then flick hand outward
    // (like removing a thought)".
    handshapes: [
      { t: 0, shape: "flat" },
      { t: 0.2, shape: ["B", "flat"] }, // flat B at the temple…
      { t: 0.5, shape: "flat" }, // …opens as the hand flicks away
    ],
    keys: [
      { t: 0.0, R: REST.R, L: REST.L },
      { t: 0.25, R: [0.2, 1.78, 0.14], Rhand: [0, 0, 0] }, // fingertips at temple
      { t: 0.55, R: [0.34, 1.44, 0.56], Rhand: [-30, 0, 0] }, // flick outward
      { t: 0.8, R: [0.32, 1.42, 0.52], Rhand: [-15, 0, 0] }, // settle
      { t: 1.2, R: REST.R, L: REST.L, Rhand: [0, 0, 0] },
    ],
  },
  fs_complexity: {
    duration: 1.6,
    keys: (() => {
      const keys = [
        { t: 0.0, R: REST.R, L: REST.L },
        { t: 0.15, R: [0.27, 1.38, 0.4] }, // hold in front of shoulder
      ];
      // letter-by-letter micro wobble + hand rotation
      for (let i = 0; i < 8; i++) {
        const t = 0.3 + i * 0.15;
        keys.push({
          t: Number(t.toFixed(2)),
          R: [0.27 + (i % 2 ? 0.012 : -0.012), 1.38, 0.4 + (i % 2 ? -0.01 : 0.01)],
          Rhand: [0, 0, i % 2 ? 30 : -30],
        });
      }
      keys.push({ t: 1.5, R: [0.27, 1.38, 0.4], Rhand: [0, 0, 0] });
      keys.push({ t: 1.6, R: REST.R, L: REST.L });
      return keys;
    })(),
  },
};

// ---------------------------------------------------------------------------
// Solve → write → verify
// ---------------------------------------------------------------------------
let failures = 0;

for (const [clipId, pose] of Object.entries(POSES)) {
  const tracks = { upperArmR: [], forearmR: [], upperArmL: [], forearmL: [] };
  const targets = { R: [], L: [] }; // { t, wrist }
  const handKeys = { R: [], L: [] };

  for (const key of pose.keys) {
    for (const side of ["R", "L"]) {
      const H = key[side] ?? (handKeys[side].length || key.Rhand || key.Lhand ? null : null);
      if (!H) {
        // side not present in this key: carry forward handled by only emitting
        // keys for sides that appear; sides absent mean "hold previous".
        continue;
      }
      const { upper, fore } = solveArm(side, H);
      tracks[`upperArm${side}`].push({ t: key.t, deg: round(upper) });
      tracks[`forearm${side}`].push({ t: key.t, deg: round(fore) });
      targets[side].push({ t: key.t, H });
    }
    if (key.Rhand) tracks.handR = tracks.handR ?? [];
    if (key.Rhand) tracks.handR.push({ t: key.t, deg: key.Rhand.map((n) => Math.round(n * 10) / 10) });
    if (key.Lhand) {
      tracks.handL = tracks.handL ?? [];
      tracks.handL.push({ t: key.t, deg: key.Lhand.map((n) => Math.round(n * 10) / 10) });
    }
  }

  // Fill hand tracks to full duration if used.
  for (const h of ["handR", "handL"]) {
    if (tracks[h]) {
      if (tracks[h][0].t > 0) tracks[h].unshift({ t: 0, deg: [0, 0, 0] });
      const last = tracks[h][tracks[h].length - 1];
      if (last.t < pose.duration) tracks[h].push({ t: pose.duration, deg: [0, 0, 0] });
    }
  }

  // Hold last key for sides that stopped early (e.g. L holds while R moves).
  for (const side of ["R", "L"]) {
    const tk = tracks[`upperArm${side}`];
    if (tk.length === 0) continue;
    if (tk[tk.length - 1].t < pose.duration) {
      tk.push({ t: pose.duration, deg: [0, 0, 0] });
      tracks[`forearm${side}`].push({ t: pose.duration, deg: [0, 0, 0] });
      // …and ensure intermediate keys exist where the other side moves:
      // (sides absent in a key already keep their previous value via interpolation
      // only if a later key exists — so mirror all times for held sides)
      const allTimes = [...new Set(pose.keys.map((k) => k.t))].sort((a, b) => a - b);
      const have = new Set(tk.map((k) => k.t));
      const lastHeld = tk[tk.length - 2] ?? tk[0];
      for (const t of allTimes) {
        if (!have.has(t) && t < pose.duration) {
          tk.push({ t, deg: lastHeld.deg });
          const fk = tracks[`forearm${side}`];
          const lastF = fk[fk.length - 2] ?? fk[0];
          fk.push({ t, deg: lastF.deg });
        }
      }
      tk.sort((a, b) => a.t - b.t);
      tracks[`forearm${side}`].sort((a, b) => a.t - b.t);
    }
  }

  const clip = { clip_id: clipId, duration: pose.duration, tracks };
  if (pose.handshapes) clip.handshapes = pose.handshapes;

  // Verify: FK at each authored keyframe must reproduce the wrist target.
  for (const side of ["R", "L"]) {
    for (const { t, H } of targets[side]) {
      const upperK = tracks[`upperArm${side}`].find((k) => k.t === t);
      const foreK = tracks[`forearm${side}`].find((k) => k.t === t);
      if (!upperK || !foreK) { console.error(`  ✗ ${clipId}/${side}@${t}: missing keys`); failures++; continue; }
      const wrist = fkWrist(side, upperK.deg, foreK.deg);
      const err = norm(sub(wrist, H));
      if (err > 0.01) {
        console.error(`  ✗ ${clipId}/${side}@${t}s FK error ${err.toFixed(3)}m (target ${H})`);
        failures++;
      }
    }
  }

  writeFileSync(join(clipsDir, `${clipId}.json`), JSON.stringify(clip, null, 2) + "\n");
  console.log(`  ✓ ${clipId}.json (${pose.duration}s, ${pose.keys.length} keys)`);
}

function round(arr) {
  return arr.map((n) => Math.round(n * 10) / 10);
}

// Final coverage check against what the app serves.
try {
  const res = await fetch("http://127.0.0.1:8000/api/v1/mock-lecture", { signal: AbortSignal.timeout(2000) });
  const lecture = await res.json();
  const clipIds = new Set(readdirSync(clipsDir).filter((f) => f.endsWith(".json")).map((f) => f.replace(".json", "")));
  for (const seg of lecture.segments) {
    for (const tok of seg.isl_gloss_sequence) {
      if (!tok.is_fingerspelled && !clipIds.has(tok.clip_id)) {
        console.error(`  ✗ live API token ${tok.gloss} → missing clip ${tok.clip_id}`);
        failures++;
      }
    }
  }
} catch {
  console.log("  – API not reachable, skipped coverage check");
}

if (failures > 0) {
  console.error(`\nFAILED: ${failures} problem(s)`);
  process.exit(1);
}
console.log("\nAll clips authored and FK-verified.");
