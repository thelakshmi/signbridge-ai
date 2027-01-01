import sys
import types

import pytest

from app.services import youtube
from app.services.youtube import (
    VideoTooLongError,
    extract_video_id,
    max_duration_seconds,
)


@pytest.mark.parametrize(
    "value,expected",
    [
        ("dQw4w9WgXcQ", "dQw4w9WgXcQ"),
        ("https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"),
        ("https://youtube.com/watch?v=dQw4w9WgXcQ&t=42s", "dQw4w9WgXcQ"),
        ("https://m.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"),
        ("https://youtu.be/dQw4w9WgXcQ?si=abc", "dQw4w9WgXcQ"),
        ("https://www.youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ"),
        ("https://www.youtube.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"),
        ("  https://www.youtube.com/v/dQw4w9WgXcQ  ", "dQw4w9WgXcQ"),
    ],
)
def test_extract_video_id_accepts_common_formats(value, expected):
    assert extract_video_id(value) == expected


@pytest.mark.parametrize(
    "value",
    ["", "not a url", "https://example.com/watch?v=too-short", "https://youtu.be/short"],
)
def test_extract_video_id_rejects_invalid_input(value):
    with pytest.raises(ValueError):
        extract_video_id(value)


def test_max_duration_seconds_reads_env(monkeypatch):
    monkeypatch.delenv("MAX_VIDEO_DURATION_SECONDS", raising=False)
    assert max_duration_seconds() == 900
    monkeypatch.setenv("MAX_VIDEO_DURATION_SECONDS", "60")
    assert max_duration_seconds() == 60
    monkeypatch.setenv("MAX_VIDEO_DURATION_SECONDS", "0")
    assert max_duration_seconds() == 0
    monkeypatch.setenv("MAX_VIDEO_DURATION_SECONDS", "garbage")
    assert max_duration_seconds() == 900


class _FakeYDL:
    """Minimal yt-dlp stand-in that records calls."""

    calls: list[tuple[str, bool]] = []
    duration = 2000.0
    audio_path = None

    def __init__(self, opts):
        self.opts = opts

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def extract_info(self, url, download=True):
        type(self).calls.append((url, download))
        if not download:
            return {"duration": self.duration, "title": "Test", "id": "dQw4w9WgXcQ"}
        if self.audio_path:
            with open(self.audio_path, "wb") as fh:
                fh.write(b"audio")
        return {
            "id": "dQw4w9WgXcQ",
            "title": "Test",
            "duration": self.duration,
            "requested_downloads": [{"filepath": str(self.audio_path)}],
        }


def _install_fake_ytdlp(monkeypatch, *, duration, audio_path=None):
    _FakeYDL.calls = []
    _FakeYDL.duration = duration
    _FakeYDL.audio_path = audio_path
    fake_module = types.SimpleNamespace(YoutubeDL=_FakeYDL)
    monkeypatch.setitem(sys.modules, "yt_dlp", fake_module)


def test_download_audio_rejects_over_long_video_before_downloading(monkeypatch, tmp_path):
    _install_fake_ytdlp(monkeypatch, duration=2000.0)
    with pytest.raises(VideoTooLongError) as excinfo:
        youtube.download_audio("dQw4w9WgXcQ", tmp_path, max_duration=900)
    assert "15 min" in str(excinfo.value)
    # Only the metadata probe ran; no download was attempted.
    assert [download for _, download in _FakeYDL.calls] == [False]


def test_download_audio_allows_video_within_limit(monkeypatch, tmp_path):
    audio_file = tmp_path / "dQw4w9WgXcQ.m4a"
    _install_fake_ytdlp(monkeypatch, duration=120.0, audio_path=audio_file)
    meta = youtube.download_audio("dQw4w9WgXcQ", tmp_path, max_duration=900)
    assert meta["audio_path"] == str(audio_file)
    assert meta["duration"] == 120.0
    assert meta["title"] == "Test"
    assert [download for _, download in _FakeYDL.calls] == [False, True]


def test_download_audio_can_disable_limit(monkeypatch, tmp_path):
    audio_file = tmp_path / "dQw4w9WgXcQ.m4a"
    _install_fake_ytdlp(monkeypatch, duration=99999.0, audio_path=audio_file)
    meta = youtube.download_audio("dQw4w9WgXcQ", tmp_path, max_duration=0)
    assert meta["audio_path"] == str(audio_file)
