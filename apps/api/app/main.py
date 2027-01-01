from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routers import process

app = FastAPI(
    title="SignBridge AI API",
    description="Converts STEM lecture audio/video into multilingual subtitles and 3D ISL Gloss animation timelines.",
    version="0.1.0",
)

# Allow local Vite frontend to connect
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(process.router, prefix="/api/v1", tags=["Pipeline"])


@app.get("/")
def health_check():
    return {"status": "ok", "service": "SignBridge AI API"}