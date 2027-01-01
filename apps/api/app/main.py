import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routers import process

app = FastAPI(
    title="SignBridge AI API",
    description="Converts STEM lecture audio/video into multilingual subtitles and 3D ISL Gloss animation timelines.",
    version="0.1.0",
)

# Allow local dev by default; set CORS_ORIGINS (comma-separated) in Render for your Vercel URL.
_default_origins = ["http://localhost:5173", "http://127.0.0.1:5173"]
_extra_origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_default_origins + _extra_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(process.router, prefix="/api/v1", tags=["Pipeline"])


@app.get("/")
def health_check():
    return {"status": "ok", "service": "SignBridge AI API"}