from __future__ import annotations

import re
from typing import Any

# Clip IDs that actually exist in the frontend clip library.
AVAILABLE_CLIPS = {
    "common_today",
    "common_we",
    "common_learn",
    "common_fast",
    "common_why",
    "stem_binary_search",
    "stem_algorithm",
    "stem_array",
    "fs_complexity",
    "youtube_isl",
}

# Multi-word phrases (checked first, longest match wins).
PHRASE_MAP: list[tuple[str, str, str]] = [
    # (phrase, gloss, clip_id)
    ("binary search", "BINARY_SEARCH", "stem_binary_search"),
    ("linear search", "LINEAR_SEARCH", "stem_binary_search"),
    ("sorted array", "SORTED_ARRAY", "stem_array"),
    ("search interval", "SEARCH_INTERVAL", "stem_binary_search"),
    ("time complexity", "TIME_COMPLEXITY", "fs_complexity"),
    ("logarithmic time", "LOGARITHMIC_TIME", "stem_binary_search"),
    ("worst case", "WORST_CASE", "fs_complexity"),
    ("neural network", "NEURAL_NETWORK", "fs_complexity"),
    ("machine learning", "MACHINE_LEARNING", "fs_complexity"),
    ("data structure", "DATA_STRUCTURE", "stem_array"),
]

# Single-word map to known clips / glosses.
WORD_MAP: dict[str, tuple[str, str, bool]] = {
    # (gloss, clip_id, is_fingerspelled)
    "today": ("TODAY", "common_today", False),
    "we": ("WE", "common_we", False),
    "us": ("WE", "common_we", False),
    "our": ("WE", "common_we", False),
    "learn": ("LEARN", "common_learn", False),
    "learning": ("LEARN", "common_learn", False),
    "study": ("LEARN", "common_learn", False),
    "understand": ("LEARN", "common_learn", False),
    "fast": ("FAST", "common_fast", False),
    "faster": ("FAST", "common_fast", False),
    "quick": ("FAST", "common_fast", False),
    "quickly": ("FAST", "common_fast", False),
    "efficient": ("FAST", "common_fast", False),
    "why": ("WHY", "common_why", False),
    "how": ("WHY", "common_why", False),
    "array": ("ARRAY", "stem_array", False),
    "arrays": ("ARRAY", "stem_array", False),
    "list": ("ARRAY", "stem_array", False),
    "algorithm": ("ALGORITHM", "stem_algorithm", False),
    "algorithms": ("ALGORITHM", "stem_algorithm", False),
    "search": ("BINARY_SEARCH", "stem_binary_search", False),
    "complexity": ("COMPLEXITY", "fs_complexity", True),  # fingerspelled on a hold pose
    "binary": ("BINARY", "fs_complexity", True),
    "sorted": ("SORTED", "fs_complexity", True),
    "index": ("INDEX", "fs_complexity", True),
    "element": ("ELEMENT", "fs_complexity", True),
    "elements": ("ELEMENT", "fs_complexity", True),
    "number": ("NUMBER", "fs_complexity", True),
    "numbers": ("NUMBER", "fs_complexity", True),
    "value": ("VALUE", "fs_complexity", True),
    "values": ("VALUE", "fs_complexity", True),
    "time": ("TIME", "fs_complexity", True),
    "space": ("SPACE", "fs_complexity", True),
    "data": ("DATA", "fs_complexity", True),
    "code": ("CODE", "fs_complexity", True),
    "function": ("FUNCTION", "fs_complexity", True),
    "variable": ("VARIABLE", "fs_complexity", True),
    "loop": ("LOOP", "fs_complexity", True),
    "graph": ("GRAPH", "fs_complexity", True),
    "tree": ("TREE", "fs_complexity", True),
    "node": ("NODE", "fs_complexity", True),
    "stack": ("STACK", "fs_complexity", True),
    "queue": ("QUEUE", "fs_complexity", True),
    "matrix": ("MATRIX", "fs_complexity", True),
    "vector": ("VECTOR", "fs_complexity", True),
    "derivative": ("DERIVATIVE", "fs_complexity", True),
    "integral": ("INTEGRAL", "fs_complexity", True),
    "voltage": ("VOLTAGE", "fs_complexity", True),
    "current": ("CURRENT", "fs_complexity", True),
    "network": ("NETWORK", "fs_complexity", True),
    "model": ("MODEL", "fs_complexity", True),
}

STOPWORDS = {
    "a", "an", "the", "is", "are", "was", "were", "be", "been", "being",
    "to", "of", "and", "or", "in", "on", "at", "for", "with", "by", "it",
    "this", "that", "these", "those", "as", "from", "into", "about", "than",
    "then", "so", "if", "but", "up", "out", "do", "does", "did", "will",
    "can", "could", "should", "would", "may", "might", "have", "has", "had",
    "i", "you", "he", "she", "they", "them", "their", "his", "her", "its",
    "my", "your", "also", "just", "very", "more", "most", "some", "any",
    "all", "each", "every", "there", "here", "when", "what", "which", "who",
    "let", "lets", "let's", "now", "see", "look", "going", "go", "get",
}

WORD_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9_\-]*")


def _normalize(text: str) -> str:
    return re.sub(r"\s+", " ", text.lower()).strip()


def _is_meaningful(word: str) -> bool:
    if not word or word in STOPWORDS:
        return False
    if len(word) <= 2:
        return False
    if word.isdigit():
        return False
    return True


def _make_token(gloss: str, clip_id: str, start_offset: float, duration: float, *, fingerspelled: bool = False, non_manual: dict[str, str] | None = None) -> dict[str, Any]:
    if clip_id not in AVAILABLE_CLIPS:
        # Safety: never emit a clip the frontend doesn't have.
        clip_id = "fs_complexity"
        fingerspelled = True
    return {
        "gloss": gloss,
        "is_fingerspelled": fingerspelled,
        "clip_id": clip_id,
        "start_offset": round(start_offset, 3),
        "duration": round(duration, 3),
        "non_manual": non_manual or {"facial_expression": "neutral", "head_movement": "none"},
    }


def text_to_gloss_tokens(text: str, segment_duration: float) -> list[dict[str, Any]]:
    """
    Convert English text into a list of GlossToken-shaped dicts.
    Uses phrase/word mappings to available clips; falls back to fingerspelling
    for meaningful unknown words. Timing is distributed across the segment.
    """
    norm = _normalize(text)
    if not norm:
        return []

    # 1) Collect matched phrase spans
    matches: list[tuple[int, int, str, str, bool]] = []  # (start, end, gloss, clip_id, fingerspelled)
    occupied: list[tuple[int, int]] = []

    def overlaps(s: int, e: int) -> bool:
        return any(not (e <= os or s >= oe) for os, oe in occupied)

    # phrases first (longest first)
    for phrase, gloss, clip_id in sorted(PHRASE_MAP, key=lambda x: len(x[0]), reverse=True):
        pattern = r"(?<![a-z0-9])" + re.escape(phrase) + r"(?![a-z0-9])"
        for m in re.finditer(pattern, norm):
            s, e = m.start(), m.end()
            if not overlaps(s, e):
                matches.append((s, e, gloss, clip_id, False))
                occupied.append((s, e))

    # 2) Word-level matches for remaining meaningful words
    for m in WORD_RE.finditer(norm):
        s, e = m.start(), m.end()
        if overlaps(s, e):
            continue
        word = m.group(0).lower()
        if word in WORD_MAP:
            gloss, clip_id, fingerspelled = WORD_MAP[word]
            matches.append((s, e, gloss, clip_id, fingerspelled))
            occupied.append((s, e))
        elif _is_meaningful(word):
            # Fingerspell meaningful unknown words (cap length to keep it readable)
            gloss = re.sub(r"[^A-Z0-9]", "", word.upper())[:16]
            if gloss:
                matches.append((s, e, gloss, "fs_complexity", True))
                occupied.append((s, e))
        # stopwords / short junk are skipped

    if not matches:
        # Fallback: fingerspell the most salient word so the avatar does something.
        words = [w for w in WORD_RE.findall(norm) if _is_meaningful(w.lower())]
        if not words:
            words = WORD_RE.findall(norm)[:1]
        for w in words[:2]:
            gloss = re.sub(r"[^A-Z0-9]", "", w.upper())[:16]
            if gloss:
                matches.append((0, 1, gloss, "fs_complexity", True))

    # Sort by position in text
    matches.sort(key=lambda x: x[0])

    # Limit to avoid overcrowding a short segment (max ~8 tokens)
    max_tokens = max(3, min(8, int(segment_duration / 0.7)))
    if len(matches) > max_tokens:
        # Prefer non-fingerspelled (mapped) tokens, then earlier ones
        mapped = [m for m in matches if not m[4]]
        fingerspelled = [m for m in matches if m[4]]
        keep = (mapped + fingerspelled)[:max_tokens]
        keep.sort(key=lambda x: x[0])
        matches = keep

    # 3) Assign timing
    n = len(matches)
    if n == 0:
        return []

    # Leave a small tail padding
    usable = max(segment_duration * 0.92, min(segment_duration, 0.5))
    slot = usable / n
    # Clamp per-token duration to sensible bounds
    slot = max(0.6, min(slot, 1.8))
    # If slots overflow, compress
    total = slot * n
    if total > usable and n > 0:
        slot = usable / n

    tokens: list[dict[str, Any]] = []
    cursor = 0.0
    for i, (_s, _e, gloss, clip_id, fingerspelled) in enumerate(matches):
        duration = slot
        # last token can stretch a bit to fill
        if i == n - 1:
            duration = max(slot, usable - cursor)
        duration = min(duration, max(0.4, segment_duration - cursor))
        if duration <= 0:
            break

        # Simple non-manual heuristics. A question marker on the final token
        # wins over word-level emphasis: in a question the face carries meaning.
        non_manual = {"facial_expression": "neutral", "head_movement": "none"}
        lower_gloss = gloss.lower()
        is_question_tail = i == n - 1 and (
            text.strip().endswith("?") or lower_gloss in {"why", "how"}
        )
        if is_question_tail:
            non_manual = {"facial_expression": "question_brow_furrow", "head_movement": "tilt_right"}
        elif lower_gloss in {"fast", "binary_search"}:
            non_manual = {"facial_expression": "emphasis", "head_movement": "nod"}

        tokens.append(
            _make_token(
                gloss,
                clip_id,
                cursor,
                duration,
                fingerspelled=fingerspelled,
                non_manual=non_manual,
            )
        )
        cursor += duration

    return tokens


def extract_stem_terms(text: str) -> list[dict[str, str]]:
    """
    Return STEM term dicts for known terms found in text.
    Only emits terms whose clip_id exists in the frontend or are fingerspelled-safe.
    """
    norm = _normalize(text)
    found: list[dict[str, str]] = []
    seen: set[str] = set()

    # Known term definitions (superset of glossary; clip_id must be valid or we mark fingerspelled via fs_complexity)
    catalog: list[tuple[str, str, str, str]] = [
        ("binary search", "BINARY_SEARCH", "An efficient algorithm for finding an item from a sorted list by repeatedly dividing the search interval in half.", "stem_binary_search"),
        ("sorted array", "SORTED_ARRAY", "An array whose elements are arranged in a defined order, usually ascending.", "stem_array"),
        ("array", "ARRAY", "A data structure that stores a collection of elements at contiguous memory locations.", "stem_array"),
        ("algorithm", "ALGORITHM", "A finite sequence of well-defined instructions used to solve a problem or perform a computation.", "stem_algorithm"),
        ("time complexity", "TIME_COMPLEXITY", "A measure of how an algorithm's running time grows as the input size increases.", "fs_complexity"),
        ("linear search", "LINEAR_SEARCH", "A search that checks every element one by one until the target is found.", "stem_binary_search"),
        ("search interval", "SEARCH_INTERVAL", "The portion of the array currently under consideration during a search.", "stem_binary_search"),
        ("neural network", "NEURAL_NETWORK", "A computing system inspired by biological neural networks used in machine learning.", "fs_complexity"),
        ("matrix", "MATRIX", "A rectangular array of numbers or expressions arranged in rows and columns.", "fs_complexity"),
        ("derivative", "DERIVATIVE", "The rate at which a function changes with respect to one of its variables.", "fs_complexity"),
        ("variable", "VARIABLE", "A named storage location in a program that holds a value.", "fs_complexity"),
        ("function", "FUNCTION", "A reusable block of code that performs a specific task.", "fs_complexity"),
        ("loop", "LOOP", "A control structure that repeats a block of instructions until a condition is met.", "fs_complexity"),
        ("data structure", "DATA_STRUCTURE", "A way of organizing and storing data so it can be accessed and modified efficiently.", "stem_array"),
    ]

    for term, gloss, definition, clip_id in catalog:
        pattern = r"(?<![a-z0-9])" + re.escape(term) + r"(?![a-z0-9])"
        if re.search(pattern, norm) and term not in seen:
            seen.add(term)
            if clip_id not in AVAILABLE_CLIPS:
                clip_id = "fs_complexity"
            found.append({"term": term, "gloss": gloss, "definition": definition, "clip_id": clip_id})

    return found
