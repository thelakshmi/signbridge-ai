import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useLectureStore } from "../store/useLectureStore";
import { FALLBACK_LECTURE } from "./fallbackLecture";
import { useActiveSync } from "./useActiveSync";

const reset = () => useLectureStore.setState(useLectureStore.getInitialState(), true);

describe("useActiveSync", () => {
  beforeEach(reset);

  it("returns nulls when there is no lecture", () => {
    const { result } = renderHook(() => useActiveSync());
    expect(result.current).toEqual({
      activeSegment: null,
      activeToken: null,
      tokenProgress: null,
    });
  });

  function setup(time: number) {
    useLectureStore.getState().setLecture(FALLBACK_LECTURE, "live");
    useLectureStore.getState().seek(time);
    return renderHook(() => useActiveSync());
  }

  it("finds the active segment and token from offsets", () => {
    const { result } = setup(3.0);
    expect(result.current.activeSegment?.id).toBe(1);
    expect(result.current.activeToken?.gloss).toBe("BINARY_SEARCH");
    // BINARY_SEARCH starts at 2.5 and lasts 1.5s.
    expect(result.current.tokenProgress).toBeCloseTo(1 / 3);
  });

  it("moves to the second segment and fingerspelled token", () => {
    const { result } = setup(10.4);
    expect(result.current.activeSegment?.id).toBe(2);
    expect(result.current.activeToken?.gloss).toBe("COMPLEXITY");
    expect(result.current.activeToken?.is_fingerspelled).toBe(true);
    // COMPLEXITY starts at 6 + 3.8 and lasts 1.6s.
    expect(result.current.tokenProgress).toBeCloseTo(0.6 / 1.6);
  });

  it("reports the segment but no token in gaps between clips", () => {
    const { result } = setup(11.8);
    expect(result.current.activeSegment?.id).toBe(2);
    expect(result.current.activeToken).toBeNull();
    expect(result.current.tokenProgress).toBeNull();
  });

  it("returns no active segment outside any segment window", () => {
    const { result } = setup(99);
    expect(result.current.activeSegment).toBeNull();
    expect(result.current.activeToken).toBeNull();
  });
});
