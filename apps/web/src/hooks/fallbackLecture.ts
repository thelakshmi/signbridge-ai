import type { LecturePayload } from "../types/lecture";

/**
 * Bundled copy of the backend mock lecture, used only when the FastAPI
 * backend at 127.0.0.1:8000 is unreachable, so the UI stays functional.
 */
export const FALLBACK_LECTURE: LecturePayload = {
  lecture_id: "demo-ds-01",
  title: "Introduction to Binary Search",
  duration: 12.0,
  language: "en",
  segments: [
    {
      id: 1,
      start_time: 0.0,
      end_time: 6.0,
      text: {
        en: "Today we will learn the binary search algorithm on a sorted array.",
        kn: "ಇಂದು ನಾವು sorted array ಮೇಲೆ binary search algorithm ಕಲಿಯೋಣ.",
        hi: "आज हम एक sorted array पर binary search algorithm सीखेंगे।",
        ta: "இன்று நாம் sorted array இல் binary search algorithm பற்றி கற்றுக்கொள்வோம்.",
      },
      isl_gloss_sequence: [
        { gloss: "TODAY", is_fingerspelled: false, clip_id: "common_today", start_offset: 0.0, duration: 0.9, non_manual: { facial_expression: "neutral", head_movement: "none" } },
        { gloss: "WE", is_fingerspelled: false, clip_id: "common_we", start_offset: 0.9, duration: 0.6, non_manual: { facial_expression: "neutral", head_movement: "none" } },
        { gloss: "LEARN", is_fingerspelled: false, clip_id: "common_learn", start_offset: 1.5, duration: 1.0, non_manual: { facial_expression: "neutral", head_movement: "none" } },
        { gloss: "BINARY_SEARCH", is_fingerspelled: false, clip_id: "stem_binary_search", start_offset: 2.5, duration: 1.5, non_manual: { facial_expression: "emphasis", head_movement: "nod" } },
        { gloss: "ALGORITHM", is_fingerspelled: false, clip_id: "stem_algorithm", start_offset: 4.0, duration: 1.0, non_manual: { facial_expression: "neutral", head_movement: "none" } },
        { gloss: "ARRAY", is_fingerspelled: false, clip_id: "stem_array", start_offset: 5.0, duration: 1.0, non_manual: { facial_expression: "neutral", head_movement: "none" } },
      ],
      stem_terms: [
        {
          term: "binary search",
          gloss: "BINARY_SEARCH",
          definition:
            "An efficient algorithm for finding an item from a sorted list by repeatedly dividing the search interval in half.",
          clip_id: "stem_binary_search",
        },
        {
          term: "array",
          gloss: "ARRAY",
          definition:
            "A data structure that stores a collection of elements at contiguous memory locations.",
          clip_id: "stem_array",
        },
        {
          term: "algorithm",
          gloss: "ALGORITHM",
          definition:
            "A finite sequence of well-defined instructions used to solve a problem or perform a computation.",
          clip_id: "stem_algorithm",
        },
        {
          term: "sorted array",
          gloss: "SORTED_ARRAY",
          definition:
            "An array whose elements are arranged in a defined order, usually ascending — a requirement for binary search.",
          clip_id: "stem_array",
        },
        {
          term: "search interval",
          gloss: "SEARCH_INTERVAL",
          definition:
            "The portion of the array currently under consideration; binary search halves it after every comparison.",
          clip_id: "stem_binary_search",
        },
        {
          term: "midpoint",
          gloss: "MIDPOINT",
          definition:
            "The middle element of the search interval, which binary search checks first in each step.",
          clip_id: "stem_binary_search",
        },
      ],
    },
    {
      id: 2,
      start_time: 6.0,
      end_time: 12.0,
      text: {
        en: "Why is binary search faster than checking every element?",
        kn: "ಪ್ರತಿ element ಅನ್ನು ಪರಿಶೀಲಿಸುವುದಕ್ಕಿಂತ binary search ಏಕೆ ವೇಗವಾಗಿದೆ?",
        hi: "हर element की जाँच करने से binary search तेज़ क्यों है?",
        ta: "ஒவ்வொரு element ஐயும் சரிபார்ப்பதை விட binary search ஏன் வேகமானது?",
      },
      isl_gloss_sequence: [
        { gloss: "BINARY_SEARCH", is_fingerspelled: false, clip_id: "stem_binary_search", start_offset: 0.0, duration: 1.5, non_manual: { facial_expression: "neutral", head_movement: "none" } },
        { gloss: "FAST", is_fingerspelled: false, clip_id: "common_fast", start_offset: 1.5, duration: 1.0, non_manual: { facial_expression: "neutral", head_movement: "none" } },
        { gloss: "WHY", is_fingerspelled: false, clip_id: "common_why", start_offset: 2.5, duration: 1.2, non_manual: { facial_expression: "question_brow_furrow", head_movement: "tilt_right" } },
        { gloss: "COMPLEXITY", is_fingerspelled: true, clip_id: "fs_complexity", start_offset: 3.8, duration: 1.6, non_manual: { facial_expression: "emphasis", head_movement: "nod" } },
      ],
      stem_terms: [
        {
          term: "time complexity",
          gloss: "TIME_COMPLEXITY",
          definition:
            "A function describing how an algorithm's running time grows as the input size increases.",
          clip_id: "fs_complexity",
        },
        {
          term: "logarithmic time",
          gloss: "LOGARITHMIC_TIME",
          definition:
            "O(log n) — runtime grows with the logarithm of the input size; binary search halves the interval each step.",
          clip_id: "stem_binary_search",
        },
        {
          term: "linear search",
          gloss: "LINEAR_SEARCH",
          definition:
            "A search that checks every element one by one, taking O(n) time in the worst case.",
          clip_id: "common_fast",
        },
        {
          term: "worst case",
          gloss: "WORST_CASE",
          definition:
            "The input scenario on which an algorithm performs the most work or takes the longest time.",
          clip_id: "fs_complexity",
        },
      ],
    },
  ],
};
