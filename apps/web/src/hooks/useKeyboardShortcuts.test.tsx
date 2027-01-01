import { cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useLectureStore } from "../store/useLectureStore";
import { FALLBACK_LECTURE } from "./fallbackLecture";
import { useKeyboardShortcuts } from "./useKeyboardShortcuts";

const reset = () => useLectureStore.setState(useLectureStore.getInitialState(), true);

describe("useKeyboardShortcuts", () => {
  afterEach(cleanup);

  beforeEach(() => {
    reset();
    useLectureStore.getState().setLecture(FALLBACK_LECTURE, "live");
  });

  function mount() {
    return renderHook(() => useKeyboardShortcuts());
  }

  it("toggles play/pause with Space", () => {
    mount();
    fireEvent.keyDown(window, { code: "Space", key: " " });
    expect(useLectureStore.getState().isPlaying).toBe(true);
    fireEvent.keyDown(window, { code: "Space", key: " " });
    expect(useLectureStore.getState().isPlaying).toBe(false);
  });

  it("seeks with ArrowLeft and ArrowRight, clamped to the lecture", () => {
    mount();
    useLectureStore.getState().seek(7);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(useLectureStore.getState().currentTime).toBe(12);

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(useLectureStore.getState().currentTime).toBe(7);

    useLectureStore.getState().seek(2);
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(useLectureStore.getState().currentTime).toBe(0);
  });

  it("ignores shortcuts while typing in an input", () => {
    mount();
    const input = document.createElement("input");
    document.body.appendChild(input);
    fireEvent.keyDown(input, { code: "Space", key: " " });
    expect(useLectureStore.getState().isPlaying).toBe(false);
    input.remove();
  });

  it("lets a focused button handle Space itself", () => {
    mount();
    const button = document.createElement("button");
    document.body.appendChild(button);
    fireEvent.keyDown(button, { code: "Space", key: " " });
    expect(useLectureStore.getState().isPlaying).toBe(false);
    button.remove();
  });

  it("ignores shortcuts when a modifier key is held", () => {
    mount();
    fireEvent.keyDown(window, { key: "ArrowRight", metaKey: true });
    expect(useLectureStore.getState().currentTime).toBe(0);
  });

  it("does nothing without a lecture", () => {
    reset();
    mount();
    fireEvent.keyDown(window, { code: "Space", key: " " });
    expect(useLectureStore.getState().isPlaying).toBe(false);
  });

  it("removes the listener on unmount", () => {
    const { unmount } = mount();
    unmount();
    fireEvent.keyDown(window, { code: "Space", key: " " });
    expect(useLectureStore.getState().isPlaying).toBe(false);
  });
});
