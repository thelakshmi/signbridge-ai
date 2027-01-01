import { useEffect } from "react";
import { useLectureStore } from "../store/useLectureStore";

/**
 * Drives the playback clock. While `isPlaying`, advances `currentTime`
 * by real elapsed time scaled by `playbackSpeed` using requestAnimationFrame.
 */
export function usePlaybackClock(): void {
  useEffect(() => {
    let frameId: number;
    let lastTimestamp: number | null = null;

    const tick = (timestamp: number) => {
      if (lastTimestamp !== null) {
        const deltaSeconds = (timestamp - lastTimestamp) / 1000;
        // Guard against large jumps (tab was backgrounded).
        if (deltaSeconds > 0 && deltaSeconds < 0.5) {
          useLectureStore.getState().advance(deltaSeconds);
        }
      }
      lastTimestamp = timestamp;
      frameId = requestAnimationFrame(tick);
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, []);
}
