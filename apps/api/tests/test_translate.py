import threading
import time

import pytest

from app.services import translate


@pytest.fixture(autouse=True)
def _clear_caches():
    translate._translate_cached.cache_clear()
    translate._get_translator.cache_clear()
    yield
    translate._translate_cached.cache_clear()
    translate._get_translator.cache_clear()


class _FakeTranslator:
    def __init__(self, target, *, delay=0.0, fail=False):
        self.target = target
        self.delay = delay
        self.fail = fail
        self.calls = 0
        self._lock = threading.Lock()

    def translate(self, text):
        with self._lock:
            self.calls += 1
        if self.delay:
            time.sleep(self.delay)
        if self.fail:
            raise RuntimeError("provider down")
        return f"{self.target}:{text}"


def test_empty_text_returns_empty_for_every_target():
    assert translate.translate_text("", "hi") == ""
    assert translate.translate_to_all("   ") == {"en": "   ", "kn": "", "hi": "", "ta": ""}


def test_english_is_returned_unchanged():
    assert translate.translate_text("hello", "en") == "hello"


def test_translate_to_all_translates_every_target(monkeypatch):
    monkeypatch.setattr(translate, "_get_translator", lambda target: _FakeTranslator(target))
    result = translate.translate_to_all("hello")
    assert result == {
        "en": "hello",
        "kn": "kn:hello",
        "hi": "hi:hello",
        "ta": "ta:hello",
    }


def test_repeated_phrases_are_served_from_cache(monkeypatch):
    translators = {}

    def get_translator(target):
        return translators.setdefault(target, _FakeTranslator(target))

    monkeypatch.setattr(translate, "_get_translator", get_translator)
    first = translate.translate_to_all("binary search")
    second = translate.translate_to_all("binary search")
    assert first == second
    for target in ("kn", "hi", "ta"):
        assert translators[target].calls == 1


def test_provider_failure_falls_back_to_english(monkeypatch):
    monkeypatch.setattr(
        translate, "_get_translator", lambda target: _FakeTranslator(target, fail=True)
    )
    result = translate.translate_to_all("hello")
    assert result == {"en": "hello", "kn": "hello", "hi": "hello", "ta": "hello"}


def test_slow_provider_times_out_and_falls_back(monkeypatch):
    monkeypatch.setenv("TRANSLATE_TIMEOUT_SECONDS", "0.05")
    monkeypatch.setattr(
        translate,
        "_translate_cached",
        lambda text, target: time.sleep(0.5) or f"{target}:{text}",
    )
    started = time.monotonic()
    result = translate.translate_to_all("slow phrase")
    elapsed = time.monotonic() - started
    assert result == {
        "en": "slow phrase",
        "kn": "slow phrase",
        "hi": "slow phrase",
        "ta": "slow phrase",
    }
    # One shared deadline: the whole call must not wait for all three 0.5s sleeps.
    assert elapsed < 0.4


def test_targets_are_translated_concurrently(monkeypatch):
    state = {"active": 0, "max_active": 0}
    lock = threading.Lock()

    def fake_cached(text, target):
        with lock:
            state["active"] += 1
            state["max_active"] = max(state["max_active"], state["active"])
        time.sleep(0.15)
        with lock:
            state["active"] -= 1
        return f"{target}:{text}"

    monkeypatch.setattr(translate, "_translate_cached", fake_cached)
    result = translate.translate_to_all("parallel")
    assert result["kn"] == "kn:parallel"
    assert result["hi"] == "hi:parallel"
    assert result["ta"] == "ta:parallel"
    assert state["max_active"] >= 2


def test_build_payload_translates_segments_in_order(monkeypatch):
    from app.routers import process

    def fake_translate(text, targets=translate.SUPPORTED_TARGETS):
        return {"en": text, **{lang: f"{lang}:{text}" for lang in targets}}

    monkeypatch.setattr(process, "translate_to_all", fake_translate)
    payload = process._build_payload_from_segments(
        video_id="abc12345678",
        title="Title",
        duration=10.0,
        language="en",
        raw_segments=[
            {"start": 0.0, "end": 4.0, "text": "First segment about arrays."},
            {"start": 4.0, "end": 4.2, "text": "   "},
            {"start": 4.2, "end": 9.0, "text": "Second segment about binary search."},
        ],
    )
    assert [s.id for s in payload.segments] == [1, 2]
    assert payload.segments[0].text.hi == "hi:First segment about arrays."
    assert payload.segments[1].text.ta == "ta:Second segment about binary search."
    assert payload.segments[1].start_time == 4.2
    assert payload.duration == 10.0
