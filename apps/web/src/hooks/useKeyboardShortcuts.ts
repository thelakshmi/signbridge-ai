import { useEffect } from "react";
import { useLectureStore } from "../store/useLectureStore";

export const SEEK_STEP_SECONDS = 5;

/** True for text fields where typing should never trigger player shortcuts. */
function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

/**
 * Global player shortcuts:
 * - Space: play / pause (unless a button/link is focused, which handles Space itself)
 * - ArrowLeft / ArrowRight: seek backward / forward by 5 seconds
 *
 * Ignored while typing in an input/textarea/select, and whenever a modifier
 * key is held so browser shortcuts keep working.
 */
export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTextEntryTarget(event.target)) return;

      const { lecture, isPlaying, play, pause, currentTime, seek } =
        useLectureStore.getState();
      if (!lecture) return;

      if (event.code === "Space") {
        // Let focused buttons/tabs/links activate themselves with Space.
        if (
          event.target instanceof HTMLElement &&
          event.target.closest("button, a, [role='button'], [role='tab']")
        ) {
          return;
        }
        event.preventDefault();
        if (isPlaying) pause();
        else play();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        seek(currentTime - SEEK_STEP_SECONDS);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        seek(currentTime + SEEK_STEP_SECONDS);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
