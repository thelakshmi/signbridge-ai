from __future__ import annotations

import re
from pathlib import Path
from typing import Any

YOUTUBE_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{11}$")


def extract_video_id(url: str) -> str:
    """Extract a YouTube video ID from common URL formats."""
    value = url.strip()
    if YOUTUBE_ID_RE.fullmatch(value):
        return value

    # Handle youtu.be/<id>
    m = re.match(r"^https?://(?:www\.|m\.)?youtu\.be/([a-zA-Z0-9_-]{11})(?:[?&/]|$)", value)
    if m:
        return m.group(1)

    # Handle youtube.com/watch?v=, /embed/, /shorts/, /v/
    m = re.match(
        r"^https?://(?:www\.|m\.)?(?:youtube\.com|youtube-nocookie\.com)/"
        r"(?:watch\?(?:.*&)?v=|embed/|shorts/|v/)([a-zA-Z0-9_-]{11})(?:[?&/]|$)",
        value,
    )
    if m:
        return m.group(1)

    # Fallback: look for v= param anywhere
    m = re.search(r"[?&]v=([a-zA-Z0-9_-]{11})(?:[&#/]|$)", value)
    if m:
        return m.group(1)

    raise ValueError("Could not extract a valid YouTube video ID from the provided URL.")


def download_audio(url: str, workdir: Path) -> dict[str, Any]:
    """
    Download audio for a YouTube URL into workdir using yt-dlp.
    Returns metadata dict with keys: video_id, title, duration, audio_path.
    """
    try:
        import yt_dlp  # type: ignore
    except Exception as e:  # pragma: no cover
        raise RuntimeError(
            "yt-dlp is required to process YouTube links. Install it with: pip install yt-dlp"
        ) from e

    video_id = extract_video_id(url)
    outtmpl = str(workdir / "%(id)s.%(ext)s")

    ydl_opts: dict[str, Any] = {
        "format": "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio/best",
        "outtmpl": outtmpl,
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
        "socket_timeout": 30,
    }

    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(f"https://www.youtube.com/watch?v={video_id}", download=True)
        if info is None:
            raise RuntimeError("yt-dlp could not retrieve video info.")

        # Resolve downloaded file path
        audio_path = None
        if "requested_downloads" in info and info["requested_downloads"]:
            audio_path = info["requested_downloads"][0].get("filepath")
        if not audio_path:
            ext = info.get("ext", "m4a")
            candidate = workdir / f"{info.get('id', video_id)}.{ext}"
            if candidate.exists():
                audio_path = str(candidate)
        if not audio_path:
            # last resort: pick newest audio-like file in workdir
            files = sorted(workdir.glob(f"{video_id}.*"), key=lambda p: p.stat().st_mtime, reverse=True)
            if files:
                audio_path = str(files[0])

        if not audio_path or not Path(audio_path).exists():
            raise RuntimeError("Audio download completed but the audio file was not found.")

        return {
            "video_id": info.get("id", video_id),
            "title": info.get("title") or f"YouTube Video {video_id}",
            "duration": float(info.get("duration") or 0.0),
            "audio_path": audio_path,
        }
