from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.ratelimit import rate_limiter
from app.services.youtube import VideoTooLongError

client = TestClient(app)


@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    rate_limiter.reset()
    yield
    rate_limiter.reset()


def test_url_too_long_is_rejected_with_422():
    response = client.post(
        "/api/v1/process-youtube",
        json={"url": "https://youtube.com/watch?v=" + "a" * 3000},
    )
    assert response.status_code == 422


def test_empty_url_is_rejected_with_422():
    response = client.post("/api/v1/process-youtube", json={"url": ""})
    assert response.status_code == 422


def test_over_long_video_maps_to_413():
    with patch(
        "app.routers.process.download_audio",
        side_effect=VideoTooLongError("Video is 33 min 20 s long; the limit is 15 min."),
    ):
        response = client.post("/api/v1/process-youtube", json={"url": "dQw4w9WgXcQ"})
    assert response.status_code == 413
    assert "limit is 15 min" in response.json()["detail"]


def test_processing_is_rate_limited_per_client(monkeypatch):
    monkeypatch.setenv("PROCESS_RATE_LIMIT_MAX", "2")
    monkeypatch.setenv("PROCESS_RATE_LIMIT_WINDOW_SECONDS", "600")
    headers = {"x-forwarded-for": "203.0.113.10, 10.0.0.1"}

    with patch(
        "app.routers.process.download_audio",
        side_effect=VideoTooLongError("too long"),
    ):
        codes = [
            client.post(
                "/api/v1/process-youtube",
                json={"url": "dQw4w9WgXcQ"},
                headers=headers,
            ).status_code
            for _ in range(3)
        ]
    assert codes == [413, 413, 429]

    blocked = client.post(
        "/api/v1/process-youtube",
        json={"url": "dQw4w9WgXcQ"},
        headers=headers,
    )
    assert blocked.status_code == 429
    assert int(blocked.headers["retry-after"]) > 0
    assert "Too many video processing requests" in blocked.json()["detail"]

    # A different client is unaffected.
    with patch(
        "app.routers.process.download_audio",
        side_effect=VideoTooLongError("too long"),
    ):
        other = client.post(
            "/api/v1/process-youtube",
            json={"url": "dQw4w9WgXcQ"},
            headers={"x-forwarded-for": "203.0.113.20"},
        )
    assert other.status_code == 413
