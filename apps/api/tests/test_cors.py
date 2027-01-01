from fastapi.testclient import TestClient

from app.main import (
    DEFAULT_ORIGIN_REGEX,
    DEFAULT_ORIGINS,
    _parse_cors_origins,
    app,
)

client = TestClient(app)

ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://signbridge-ai-silk.vercel.app",
    "https://signbridge-ai-git-feature-x-scope.vercel.app",
]


def _preflight(origin: str, method: str = "POST", headers: str = "content-type"):
    return client.options(
        "/api/v1/mock-lecture",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": method,
            "Access-Control-Request-Headers": headers,
        },
    )


def test_parse_cors_origins_splits_exact_wildcard_and_ignores_star():
    exact, patterns = _parse_cors_origins(
        "https://a.example.com, https://b.example.com/, https://app-*.vercel.app, *, "
    )
    assert exact == ["https://a.example.com", "https://b.example.com"]
    assert len(patterns) == 1
    assert patterns[0].startswith("^") and patterns[0].endswith("$")


def test_parse_cors_origins_wildcard_regex_matches():
    import re

    _, patterns = _parse_cors_origins("https://signbridge-ai-*.vercel.app")
    rx = re.compile(patterns[0])
    assert rx.match("https://signbridge-ai-silk.vercel.app")
    assert rx.match("https://signbridge-ai-git-branch-scope.vercel.app")
    assert not rx.match("https://evil.example.com")


def test_defaults_cover_local_and_production_frontend():
    assert "https://signbridge-ai-silk.vercel.app" in DEFAULT_ORIGINS
    assert DEFAULT_ORIGIN_REGEX


def test_preflight_allows_known_origins():
    for origin in ALLOWED_ORIGINS:
        response = _preflight(origin)
        assert response.status_code == 200, (origin, response.status_code, response.text)
        assert response.headers.get("access-control-allow-origin") == origin


def test_preflight_rejects_unknown_origin():
    response = _preflight("https://evil.example.com")
    assert response.status_code == 400
    assert response.headers.get("access-control-allow-origin") is None


def test_get_mock_lecture_includes_cors_header_for_frontend():
    response = client.get(
        "/api/v1/mock-lecture",
        headers={"Origin": "https://signbridge-ai-silk.vercel.app"},
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "https://signbridge-ai-silk.vercel.app"
    payload = response.json()
    assert payload["lecture_id"] == "demo-ds-01"
    assert len(payload["segments"]) == 2


def test_mock_lecture_comes_from_shared_json():
    import json
    from pathlib import Path

    shared = Path(__file__).resolve().parents[3] / "shared" / "mock_lecture.json"
    expected = json.loads(shared.read_text(encoding="utf-8"))
    response = client.get("/api/v1/mock-lecture")
    assert response.status_code == 200
    assert response.json() == expected
