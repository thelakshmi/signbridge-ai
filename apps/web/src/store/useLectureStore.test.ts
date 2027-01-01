import { beforeEach, describe, expect, it } from "vitest";
import { FALLBACK_LECTURE } from "../hooks/fallbackLecture";
import { useLectureStore } from "./useLectureStore";

const lecture = FALLBACK_LECTURE;

const reset = () => useLectureStore.setState(useLectureStore.getInitialState(), true);

describe("useLectureStore", () => {
  beforeEach(reset);

  it("starts idle with no lecture", () => {
    const state = useLectureStore.getState();
    expect(state.lecture).toBeNull();
    expect(state.dataStatus).toBe("loading");
    expect(state.currentTime).toBe(0);
    expect(state.isPlaying).toBe(false);
    expect(state.playbackSpeed).toBe(1);
    expect(state.selectedLanguage).toBe("en");
  });

  it("setLecture resets playback state and selects a supported lecture language", () => {
    useLectureStore.getState().seek(5);
    useLectureStore.getState().play();
    useLectureStore.getState().setSelectedTerm("array");

    useLectureStore.getState().setLecture({ ...lecture, language: "hi" }, "live");

    const state = useLectureStore.getState();
    expect(state.lecture?.language).toBe("hi");
    expect(state.dataStatus).toBe("live");
    expect(state.currentTime).toBe(0);
    expect(state.isPlaying).toBe(false);
    expect(state.selectedTerm).toBeNull();
    expect(state.selectedLanguage).toBe("hi");
  });

  it("setLecture falls back to English for unsupported lecture languages", () => {
    useLectureStore.getState().setLecture({ ...lecture, language: "fr" }, "live");
    expect(useLectureStore.getState().selectedLanguage).toBe("en");
  });

  it("play restarts from the beginning when at the end", () => {
    useLectureStore.getState().setLecture(lecture, "live");
    useLectureStore.getState().seek(lecture.duration);
    useLectureStore.getState().play();
    expect(useLectureStore.getState().currentTime).toBe(0);
    expect(useLectureStore.getState().isPlaying).toBe(true);
  });

  it("play does nothing without a lecture", () => {
    useLectureStore.getState().play();
    expect(useLectureStore.getState().isPlaying).toBe(false);
  });

  it("seek clamps to the lecture range", () => {
    useLectureStore.getState().setLecture(lecture, "live");
    useLectureStore.getState().seek(-10);
    expect(useLectureStore.getState().currentTime).toBe(0);
    useLectureStore.getState().seek(999);
    expect(useLectureStore.getState().currentTime).toBe(lecture.duration);
  });

  it("advance scales by playback speed and stops at the end", () => {
    useLectureStore.getState().setLecture(lecture, "live");
    useLectureStore.getState().setSpeed(1.5);
    useLectureStore.getState().play();
    useLectureStore.getState().advance(1);
    expect(useLectureStore.getState().currentTime).toBeCloseTo(1.5);
    expect(useLectureStore.getState().isPlaying).toBe(true);

    useLectureStore.getState().advance(100);
    expect(useLectureStore.getState().currentTime).toBe(lecture.duration);
    expect(useLectureStore.getState().isPlaying).toBe(false);
  });

  it("advance does nothing while paused", () => {
    useLectureStore.getState().setLecture(lecture, "live");
    useLectureStore.getState().advance(2);
    expect(useLectureStore.getState().currentTime).toBe(0);
  });

  it("replayCurrentSegment jumps to the active segment start and plays", () => {
    useLectureStore.getState().setLecture(lecture, "live");
    useLectureStore.getState().seek(7.5);
    useLectureStore.getState().replayCurrentSegment();
    expect(useLectureStore.getState().currentTime).toBe(6);
    expect(useLectureStore.getState().isPlaying).toBe(true);
  });

  it("setSelectedTerm toggles the same term off", () => {
    useLectureStore.getState().setSelectedTerm("array");
    expect(useLectureStore.getState().selectedTerm).toBe("array");
    useLectureStore.getState().setSelectedTerm("array");
    expect(useLectureStore.getState().selectedTerm).toBeNull();
  });

  it("dismissError restores the last healthy data status", () => {
    useLectureStore.getState().setLecture(lecture, "fallback");
    useLectureStore.getState().setDataStatus("processing", "working…");
    useLectureStore.getState().setDataStatus("error", "boom");
    expect(useLectureStore.getState().dataStatus).toBe("error");
    expect(useLectureStore.getState().statusMessage).toBe("boom");

    useLectureStore.getState().dismissError();
    expect(useLectureStore.getState().dataStatus).toBe("fallback");
    expect(useLectureStore.getState().statusMessage).toBeNull();
  });

  it("dismissError keeps a live status if that was the last healthy state", () => {
    useLectureStore.getState().setLecture(lecture, "live");
    useLectureStore.getState().setDataStatus("error", "boom");
    useLectureStore.getState().dismissError();
    expect(useLectureStore.getState().dataStatus).toBe("live");
  });

  it("dismissError is a no-op when not in an error state", () => {
    useLectureStore.getState().setLecture(lecture, "live");
    useLectureStore.getState().dismissError();
    expect(useLectureStore.getState().dataStatus).toBe("live");
  });
});
