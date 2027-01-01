from app.services.gloss import (
    AVAILABLE_CLIPS,
    extract_stem_terms,
    text_to_gloss_tokens,
)


def test_empty_text_returns_no_tokens():
    assert text_to_gloss_tokens("", 5.0) == []
    assert text_to_gloss_tokens("   ", 5.0) == []


def test_known_words_and_phrases_map_to_valid_clips():
    tokens = text_to_gloss_tokens(
        "Today we learn binary search on a sorted array.", 6.0
    )
    glosses = [t["gloss"] for t in tokens]
    assert "TODAY" in glosses
    assert "WE" in glosses
    assert "LEARN" in glosses
    assert "BINARY_SEARCH" in glosses
    assert "SORTED_ARRAY" in glosses

    for token in tokens:
        assert token["clip_id"] in AVAILABLE_CLIPS
        assert token["duration"] > 0
        assert token["gloss"] == token["gloss"].upper()


def test_tokens_fit_within_segment_duration_and_do_not_overlap():
    tokens = text_to_gloss_tokens(
        "Today we learn the binary search algorithm on a sorted array and its time complexity.",
        12.0,
    )
    assert tokens
    cursor = 0.0
    for token in tokens:
        assert token["start_offset"] >= cursor - 1e-9
        cursor = token["start_offset"] + token["duration"]
        assert cursor <= 12.0 + 1e-6


def test_unknown_words_are_fingerspelled_on_hold_clip():
    tokens = text_to_gloss_tokens("photosynthesis", 4.0)
    assert tokens
    assert tokens[0]["gloss"] == "PHOTOSYNTHESIS"
    assert tokens[0]["is_fingerspelled"] is True
    assert tokens[0]["clip_id"] == "fs_complexity"


def test_question_marks_last_token_with_question_markers():
    tokens = text_to_gloss_tokens("Why is binary search faster?", 5.0)
    assert tokens
    last = tokens[-1]
    assert last["non_manual"]["facial_expression"] == "question_brow_furrow"
    assert last["non_manual"]["head_movement"] == "tilt_right"


def test_stopwords_are_skipped_when_meaningful_words_exist():
    tokens = text_to_gloss_tokens("the of and is today", 3.0)
    glosses = {t["gloss"] for t in tokens}
    assert "TODAY" in glosses
    assert glosses.isdisjoint({"THE", "OF", "AND", "IS"})


def test_stopword_only_text_still_emits_a_fallback_token():
    tokens = text_to_gloss_tokens("the of", 2.0)
    assert 1 <= len(tokens) <= 2
    assert all(t["clip_id"] == "fs_complexity" for t in tokens)


def test_extract_stem_terms_finds_known_terms_with_valid_clips():
    terms = extract_stem_terms("A binary search on a sorted array is fast.")
    by_term = {t["term"]: t for t in terms}
    assert "binary search" in by_term
    assert "sorted array" in by_term
    assert "array" in by_term
    for term in terms:
        assert term["clip_id"] in AVAILABLE_CLIPS
        assert term["definition"]
        assert term["gloss"] == term["gloss"].upper()


def test_extract_stem_terms_returns_empty_for_unrelated_text():
    assert extract_stem_terms("hello world") == []
