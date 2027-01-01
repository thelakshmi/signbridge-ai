# SignBridge AI — Web Frontend

Plain React + Vite + TypeScript + Tailwind CSS frontend for SignBridge AI.

## Run

```bash
# Fastest (Windows): one script boots both servers
start.bat

# …or manually:
# 1. Backend (repo root, separate terminal) — note: NO --reload (see Windows note below)
py -3.12 -m uvicorn app.main:app --app-dir apps/api --port 8000

# 2. Frontend
cd apps/web
npm install
npm run dev        # http://localhost:5173
```

## Build

```bash
cd apps/web
npm run build      # tsc --noEmit + vite build
```

## Structure

```
src/
├── types/
│   ├── lecture.ts                # Interfaces for GET /api/v1/mock-lecture
│   └── clips.ts                  # AnimationClip / Keyframe (JSON keyframe format)
├── store/useLectureStore.ts      # Zustand store (playback, language, selection)
├── hooks/
│   ├── useLectureData.ts         # Fetches lecture, falls back to bundled mock
│   ├── usePlaybackClock.ts       # rAF clock advancing currentTime
│   ├── useActiveSync.ts          # Active segment/gloss token from currentTime
│   └── fallbackLecture.ts        # Offline fallback payload
└── components/
    ├── VideoPlayer/              # Sample slides or uploaded reference video, play/pause,
    │                             # timeline, speed, replay
    ├── AvatarCanvas/             # Humanoid rig + clip player + VRM retarget (see below)
    ├── Subtitles/                # EN|KN|HI|TA tabs + clickable sentences
    └── GlossaryPanel/            # STEM terms with gloss + clip id + definition
```

## Avatar & sign clip pipeline

```
wrist targets (world space) ──► scripts/authorClips.mjs (2-link IK solve)
                                          │
                                          ▼
gloss token (API) ──► clip_id ──► clips/<clip_id>.json (keyframes, degrees)
                                          │
rigSpec.json (39-joint FK hierarchy — body + finger chains) ─► skeleton.ts (builds pivots + body parts)
                                          │
                              sampleClip.ts (eased interpolation + handshape step track)
                                          │
                              AvatarRig.tsx (follow-through damping, handshapes, face overlays)
```

- `scripts/authorClips.mjs` — signs are authored as intuitive **wrist target
  positions** ("hands in front of the chest at y=1.32"), solved to shoulder and
  elbow Euler angles with 2-link inverse kinematics, then **verified by forward
  kinematics** (each clip's angles must reproduce its targets within 1 cm).
  Run `node scripts/authorClips.mjs` after editing pose definitions.
- `rigSpec.json` — data-driven humanoid: joint hierarchy, offsets, and smooth
  anatomical body parts (tapered torso, capsule limbs, sculpted head with face,
  hair, hands and shoes). Each hand has **10 finger joints** (2 per finger +
  2-joint thumb) that the handshape system below drives.
- `handshapes.json` / `handshapes.ts` — named **handshapes** (`flat`, `fist`,
  `point`, `open5`, `curved`, `claw`, plus the fingerspelling letters `A`–`Z`)
  defined as per-finger joint angles. Clips reference shapes by name — either
  one shape for both hands or an `[R, L]` pair (e.g. a clawed signing hand
  over a flat platform palm). Unknown names fail `verify:rig`.
- `clips/*.json` — one file per sign: `{ clip_id, duration, tracks: { joint: [{t, deg}] } }`.
  Clips are retimed to each token's duration, so playback always stays in sync.
- **Fingerspelled** tokens (`is_fingerspelled: true`) play their hold clip
  (`fs_complexity`) while the raised hand cycles **real A–Z handshapes** and
  the status strip shows the same letters; a procedural fallback covers
  unknown fingerspelled ids.
- **Non-manual markers** drive head movement (nod/shake/tilt) and eyebrows
  (raise/furrow/tilt) on top of the clip pose, plus a mouth shape
  (neutral/open/“o”/pressed) per expression.
- **Face life:** procedural blinking (whites turn skin-toned while shut),
  pupils drift toward the dominant hand while signing and re-center when idle.
- **Motion quality:** clips interpolate with cubic Hermite (Catmull-Rom
  tangents) — continuous velocity through keys, eased starts/stops — and
  distal joints damp slower than proximal ones for natural follow-through
  (whip and settle). The avatar also breathes and shifts weight while idle.
- **Camera:** waist-up framing (`position [0, 0.48, 1.75]`, target
  `[0, 0.4, 0]`) so hands, fingers, and facial expression fill the viewport.
- **Reference video:** the player's *Upload reference video* button plays a
  local MP4 in the left panel beside the avatar (object-URL only — the file
  never leaves the machine) for side-by-side comparison against a real signer.

### VRM avatar (three-vrm)

The viewport renders a skinned **VRM character** on top of the box rig; the
box rig stays the single source of truth for animation:

- `vrmRetarget.ts` loads the model once (`VRMLoaderPlugin` with
  `autoUpdateHumanBones: false`), scales it so its shoulders sit at the rig's
  shoulder height (Y = 1.5), and every frame **mirrors the rig's live world
  orientations onto the VRM's raw humanoid bones** — a rest-orientation-
  independent two-vector frame alignment per bone (hips → spine → chest →
  neck → head, both arms and legs, and all finger joints incl. thumb).
- **Face:** blink → `blink`; mouth neutral/o/open/press → `aa`/`oh`/`ee`;
  brows → `surprised`/`angry`/`sad` morphs (damped). **Gaze:** the VRM's
  `lookAt.target` follows the dominant signing hand, then re-centers when
  idle. **Non-manual head markers** (nod/shake/tilt) transfer with the rest.
- **Failure mode:** if the model file is missing or corrupt, the load rejects
  with a `console.warn` and the box rig simply stays visible — the demo never
  breaks.
- **Model:** `public/models/seed-san.vrm` — *Seed-san*, an official sample of
  the [VRM Consortium](https://vrm-specification.github.io/) (VRM 1.0,
  10.9 MB, morph expressions + spring bones), distributed under the **VRM
  Public License 1.0** — keep that license with the file when redistributing.
  Its backpack-mounted robot arm (`robo_arm_*` meshes) isn't humanoid-driven
  and sits across the signing space, so it is hidden on load.
- **Swap in any VRM:** drop a `.vrm` file into `public/models/` and point the
  loader URL at it (top of `vrmRetarget.ts`). Both VRM 0.x and 1.0 work —
  VRM 0 models are rotated to face forward automatically
  (`VRMUtils.rotateVRM0`). Bone names come from the standard humanoid map, so
  any conformant model retargets without code changes.

> **Honesty note — how accurate are these signs?**
> The common-word clips (`common_why`, `common_fast`) were re-authored from
> published ISL teaching references (WHY = touch forehead then flick outward;
> FAST = hands move quickly apart) and `common_today`/`common_we`/`common_learn`
> follow standard sign-language forms. The **STEM vocabulary** (`BINARY_SEARCH`,
> `ARRAY`, `ALGORITHM`, `COMPLEXITY`, …) is **stylized choreography** — ISL has
> no established signs for these terms and in practice fingerspells them
> (which is why the fingerspelled pipeline exists). None of this has been
> reviewed by a fluent ISL signer, and there is no motion-capture source —
> the handshapes (fist, flat, A–Z letter shapes, …) are **angle presets
> authored from general sign-language references**, not measured from a
> signer's hands. Treat the output as an expressive demo, not certified ISL.
> To productionize: record a fluent signer and run the footage through the
> **video → clip retarget tool** below (or drop in reviewed
> `clips/<clip_id>.json` files directly) — the pipeline (rig, sampler, sync)
> stays unchanged.

### Video → clip retarget (real signer footage)

`http://localhost:5173/retarget.html` converts a video of a real signer into
a clip JSON, entirely in the browser (MediaPipe Pose + Hand landmarkers in
WASM — the video file never leaves your machine):

1. Choose a **front-facing, waist-up** recording of a signer, arms in frame.
2. Tune `sample fps`, `scale`, `depth gain`, `smooth ±` — plus *mirror* for
   selfie recordings and *swap hands* if the avatar's hands feel reversed.
3. **Analyze** — per-frame wrist trajectories are extracted, smoothed
   (moving average + visibility holds), mapped into the rig's world space via
   the signer's shoulder width, clamped to arm reach, and solved with the
   same 2-link IK as `authorClips.mjs`. A coarse handshape (flat / fist /
   curved) is inferred per hand from fingertip extension.
4. **Download** the clip JSON. Easiest install: save it **over an existing
   clip file with the same name** (e.g. `stem_binary_search.json`) so a gloss
   plays your recording with zero other changes; or add a new file, register
   it in `clipLibrary.ts`, and point a gloss's `clip_id` at it.
5. `npm run verify:rig`, then reload the app.

Limits (honest): this retargets **wrist trajectories only** — no head, face,
or non-manual markers — handshapes are coarse (flat/fist/curved, no
fingerspelling-letter classification), and quality depends on your recording.
It is the intended path for replacing choreography with reviewed signer
motion.

### Verification

```bash
node scripts/authorClips.mjs  # re-solve clips from wrist targets + FK verify
npm run verify:rig   # rig hierarchy, clip files, FK sanity, live API gloss coverage
npm run build        # tsc --noEmit + vite build (must be zero errors)
```

The frontend calls `GET http://127.0.0.1:8000/api/v1/mock-lecture`; if the
backend is down it renders a bundled sample and shows a status note.

> **Windows note:** uvicorn's `--reload` wedges in this environment (it prints
> "Reloading..." but never restarts the worker). Run the backend without
> `--reload` and restart it manually after editing API code.
