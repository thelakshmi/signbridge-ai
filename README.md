# SignBridge AI

Breaking communication barriers in STEM education: converts a lecture into
**multilingual subtitles** (English, Kannada, Hindi, Tamil) and a synchronized
**3D Indian Sign Language (ISL) gloss animation**.

- **Live frontend:** <https://signbridge-ai-silk.vercel.app>
- **Live API:** <https://signbridge-ai-6l2l.onrender.com> (`/` → health, `/docs` → Swagger)
- **Frontend details & avatar pipeline:** [`apps/web/README.md`](apps/web/README.md)

## How it works

```
YouTube link ─► yt-dlp (audio) ─► faster-whisper (transcribe)
                                          │
                                          ▼
                         translate to EN / KN / HI / TA
                                          │
                                          ▼
                    text → ISL gloss tokens (gloss.py) + STEM terms
                                          │
                                          ▼
                       LecturePayload JSON  ◄── GET /api/v1/mock-lecture
                                          │
                 ┌────────────────────────┴────────────────────────┐
                 ▼                                                 ▼
      Subtitle bar + glossary                        3D avatar plays clips
      (EN | KN | HI | TA tabs)                       (clips/<clip_id>.json)
```

## Repository layout

```
apps/
  api/                 FastAPI backend (transcription, translation, glossing)
    app/main.py        App + CORS configuration
    app/routers/       /api/v1 routes (mock-lecture, process-youtube)
    app/services/      youtube, transcribe, translate, gloss
    app/schemas/       Pydantic response models
    app/data/          STEM glossary
  web/                 React + Vite + TypeScript + Tailwind frontend
    src/components/    AvatarCanvas, VideoPlayer, Subtitles, GlossaryPanel
    src/components/AvatarCanvas/clips/   authored sign animation clips
    public/retarget.html                 video → clip retarget tool
    scripts/           authorClips.mjs, verifyRig.mjs
shared/
  mock_lecture.json    Canonical sample lecture (served by the API AND bundled
                       as the frontend offline fallback — edit only here)
render.yaml            Render blueprint for the API
requirements.txt       API Python dependencies
start.bat              One-click Windows launcher for API + web
```

## Quickstart (local)

Prerequisites: **Python 3.12** and **Node.js 24+** (Vitest/jsdom require Node ≥ 22.22).

```bash
# 1) Backend — from the repo root
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --app-dir apps/api --port 8000

# 2) Frontend — in a second terminal
cd apps/web
npm install
npm run dev                          # http://localhost:5173
```

Windows users can double-click `start.bat` to boot both servers at once.

The frontend calls `http://127.0.0.1:8000/api/v1` by default and falls back to a
bundled sample lecture if the backend is unreachable.

> **Windows note:** uvicorn's `--reload` can hang in some Windows environments.
> Run without `--reload` and restart the API manually after backend edits.

## Configuration

### Backend (Render)

| Variable | Default | Purpose |
| --- | --- | --- |
| `CORS_ORIGINS` | _(optional)_ | Extra comma-separated allowed origins. Wildcards supported, e.g. `https://signbridge-ai-*.vercel.app`. Local dev and the deployed Vercel app are always allowed. |
| `WHISPER_MODEL` | `base` | faster-whisper model size (`tiny`/`base`/`small`/`medium`/`large-v3`). |
| `WHISPER_DEVICE` | `cpu` | `cpu` or `cuda`. |
| `WHISPER_COMPUTE_TYPE` | `int8` (cpu) / `float16` (gpu) | CTranslate2 compute type. |
| `MAX_VIDEO_DURATION_SECONDS` | `900` | Reject YouTube videos longer than this (15 min). `0` disables the cap. |
| `PROCESS_RATE_LIMIT_MAX` | `5` | Max `/process-youtube` requests per client per window. |
| `PROCESS_RATE_LIMIT_WINDOW_SECONDS` | `600` | Rate-limit window length in seconds. |
| `TRANSLATE_TIMEOUT_SECONDS` | `8` | Overall translation timeout per segment; slower targets fall back to English. |
| `TRANSLATE_MAX_WORKERS` | `8` | Worker pool size for concurrent translation requests. |

### Frontend (Vercel / local)

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_BASE` | `http://127.0.0.1:8000/api/v1` | Backend API base URL, including `/api/v1`. Set in Vercel project settings to `https://signbridge-ai-6l2l.onrender.com/api/v1`. |

Copy `.env.example` for backend values and `apps/web/.env.example` for frontend
values (see comments in each file).

## API

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/` | Health check. |
| `GET` | `/api/v1/mock-lecture` | Sample synchronized lecture payload. |
| `POST` | `/api/v1/process-youtube` | `{ "url": "<YouTube URL or 11-char ID>" }` → download, transcribe, translate, gloss → `LecturePayload`. Can take a minute or more. Rejects URLs over 2048 chars (`422`), videos over the duration cap (`413`), and clients over the rate limit (`429` + `Retry-After`). |

## Verify

```bash
# Frontend
cd apps/web
npm run lint           # ESLint (flat config)
npm test               # Vitest (store + playback sync)
npm run build          # tsc --noEmit + vite build (zero errors required)
npm run verify:rig     # rig hierarchy, clip files, forward kinematics
node scripts/authorClips.mjs   # re-solve authored clips from wrist targets

# Backend
cd apps/api
pip install -r requirements-dev.txt
pytest -q              # gloss pipeline, YouTube guards, CORS, rate limiting
```

CI (`.github/workflows/ci.yml`) runs all of the above on every PR and push to `main`.

## Deployment

- **API:** Render web service from `render.yaml` (`pip install -r requirements.txt`, then `uvicorn app.main:app --host 0.0.0.0 --port $PORT`).
- **Web:** Vercel project with root directory `apps/web`, build command `npm run build`, output `dist`. On `*.vercel.app` the browser calls the same-origin `/api/v1`, which [`vercel.json`](apps/web/vercel.json) rewrites to the Render API — this keeps the frontend working without browser CORS. Locally, `VITE_API_BASE` (default `http://127.0.0.1:8000/api/v1`) is used instead.

### Automatic API deploys

Merges to `main` should redeploy the Render API without a manual click. Two
supported options — use either (or both):

1. **Render auto-deploy:** in the Render dashboard open the `signbridge-api`
   service → *Settings* → enable **Auto-Deploy** for the `main` branch.
2. **Deploy hook via GitHub Actions:** in Render open the service →
   *Settings* → *Deploy Hook* → copy the URL. In GitHub open
   *Settings → Secrets and variables → Actions* → add a repository secret named
   `RENDER_DEPLOY_HOOK_URL` with that URL. `.github/workflows/deploy-api.yml`
   runs after CI succeeds on `main` and POSTs to the hook (it is a no-op if the
   secret is not set).

## Accuracy note

The common-word clips follow published ISL references, but the **STEM
vocabulary is stylized choreography** and the handshapes are authored
presets — none of it has been reviewed by a fluent ISL signer. Treat the
avatar as an expressive demo, not certified ISL. The video → clip retarget
tool (`/retarget.html`) is the intended path for replacing choreography with
reviewed signer motion. See [`apps/web/README.md`](apps/web/README.md#honesty-note--how-accurate-are-these-signs)
for details.
