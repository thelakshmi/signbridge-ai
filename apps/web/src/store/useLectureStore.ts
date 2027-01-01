import { create } from "zustand";
import type { LanguageCode, LecturePayload } from "../types/lecture";

/** How the lecture payload was obtained. */
export type DataStatus = "loading" | "live" | "fallback" | "processing" | "error";

/** Playback speeds offered by the signing speed control. */
export const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5] as const;

interface LectureState {
  lecture: LecturePayload | null;
  currentTime: number;
  isPlaying: boolean;
  playbackSpeed: number;
  selectedLanguage: LanguageCode;
  selectedTerm: string | null;
  dataStatus: DataStatus;
  statusMessage: string | null;
  /** Last non-error data status, restored when an error is dismissed. */
  lastGoodStatus: DataStatus;

  // Actions
  setLecture: (lecture: LecturePayload, status: DataStatus) => void;
  setDataStatus: (status: DataStatus, message?: string | null) => void;
  /** Clears an error status and returns to the previous good state. */
  dismissError: () => void;
  play: () => void;
  pause: () => void;
  seek: (time: number) => void;
  replayCurrentSegment: () => void;
  setLanguage: (language: LanguageCode) => void;
  setSpeed: (speed: number) => void;
  setSelectedTerm: (term: string | null) => void;
  /** Advances the clock by wall-clock seconds, scaled by playback speed. */
  advance: (deltaSeconds: number) => void;
}

const clampTime = (time: number, duration: number): number =>
  Math.min(Math.max(time, 0), duration);

export const useLectureStore = create<LectureState>((set, get) => ({
  lecture: null,
  currentTime: 0,
  isPlaying: false,
  playbackSpeed: 1,
  selectedLanguage: "en",
  selectedTerm: null,
  dataStatus: "loading",
  statusMessage: null,
  lastGoodStatus: "fallback",

  setLecture: (lecture, status) =>
    set({
      lecture,
      dataStatus: status,
      lastGoodStatus: status,
      statusMessage: null,
      currentTime: 0,
      isPlaying: false,
      selectedTerm: null,
      // Start in the lecture's own language when it is one we support.
      selectedLanguage: (["en", "kn", "hi", "ta"] as string[]).includes(
        lecture.language,
      )
        ? (lecture.language as LanguageCode)
        : "en",
    }),

  setDataStatus: (status, message = null) =>
    set((state) => ({
      dataStatus: status,
      statusMessage: message,
      // Remember the last healthy state so errors can be dismissed cleanly.
      lastGoodStatus:
        status === "live" || status === "fallback" ? status : state.lastGoodStatus,
    })),

  dismissError: () =>
    set((state) =>
      state.dataStatus === "error"
        ? { dataStatus: state.lastGoodStatus, statusMessage: null }
        : state,
    ),

  play: () => {
    const { lecture, currentTime } = get();
    if (!lecture) return;
    // At the end, restart from the beginning instead of doing nothing.
    if (currentTime >= lecture.duration) set({ currentTime: 0 });
    set({ isPlaying: true });
  },

  pause: () => set({ isPlaying: false }),

  seek: (time) => {
    const { lecture } = get();
    if (!lecture) return;
    set({ currentTime: clampTime(time, lecture.duration) });
  },

  replayCurrentSegment: () => {
    const { lecture, currentTime } = get();
    if (!lecture) return;
    const segment = lecture.segments.find(
      (s) => currentTime >= s.start_time && currentTime < s.end_time,
    );
    if (segment) set({ currentTime: segment.start_time, isPlaying: true });
  },

  setLanguage: (language) => set({ selectedLanguage: language }),
  setSpeed: (speed) => set({ playbackSpeed: speed }),
  setSelectedTerm: (term) =>
    set((state) => ({ selectedTerm: state.selectedTerm === term ? null : term })),

  advance: (deltaSeconds) => {
    const { lecture, currentTime, playbackSpeed, isPlaying } = get();
    if (!lecture || !isPlaying) return;
    const next = currentTime + deltaSeconds * playbackSpeed;
    if (next >= lecture.duration) {
      set({ currentTime: lecture.duration, isPlaying: false });
    } else {
      set({ currentTime: next });
    }
  },
}));
