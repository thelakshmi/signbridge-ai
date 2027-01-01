import os
import re

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routers import process

app = FastAPI(
    title="SignBridge AI API",
    description="Converts STEM lecture audio/video into multilingual subtitles and 3D ISL Gloss animation timelines.",
    version="0.1.0",
)

# Local dev + the deployed frontend are allowed out of the box, so the app
# works even when CORS_ORIGINS is missing or misconfigured on the host.
DEFAULT_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://signbridge-ai-silk.vercel.app",
]
# Vercel preview deployments: https://signbridge-ai-<hash>-<scope>.vercel.app
DEFAULT_ORIGIN_REGEX = r"^https://signbridge-ai-[a-z0-9-]+\.vercel\.app$"


def _wildcard_to_regex(pattern: str) -> str:
    """Turn an origin pattern like https://app-*.vercel.app into a full-match regex."""
    return "^" + re.escape(pattern).replace(r"\*", "[a-z0-9-]+") + "$"


def _parse_cors_origins(raw: str) -> tuple[list[str], list[str]]:
    """Split CORS_ORIGINS into exact origins and wildcard regexes."""
    exact: list[str] = []
    patterns: list[str] = []
    for entry in (part.strip().rstrip("/") for part in raw.split(",")):
        if not entry:
            continue
        if entry == "*":
            # A bare "*" is unsafe together with allow_credentials; require explicit origins.
            continue
        if "*" in entry:
            patterns.append(_wildcard_to_regex(entry))
        else:
            exact.append(entry)
    return exact, patterns


_extra_origins, _extra_patterns = _parse_cors_origins(os.getenv("CORS_ORIGINS", ""))
_origin_regexes = [DEFAULT_ORIGIN_REGEX, *_extra_patterns]

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(dict.fromkeys([*DEFAULT_ORIGINS, *_extra_origins])),
    allow_origin_regex="|".join(f"(?:{rx})" for rx in _origin_regexes) if _origin_regexes else None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(process.router, prefix="/api/v1", tags=["Pipeline"])


@app.get("/")
def health_check():
    return {"status": "ok", "service": "SignBridge AI API"}