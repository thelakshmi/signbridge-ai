import { useEffect } from "react";
import { useLectureStore, type DataStatus } from "../store/useLectureStore";
import type { LecturePayload } from "../types/lecture";
import { FALLBACK_LECTURE } from "./fallbackLecture";

/** Backend base URL. Set VITE_API_BASE in Vercel (e.g. https://your-api.onrender.com/api/v1). */
const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, "") || "http://127.0.0.1:8000/api/v1";
const LECTURE_ENDPOINT = `${API_BASE}/mock-lecture`;

/**
 * Loads the lecture payload from the FastAPI backend on mount.
 * Falls back to a bundled mock (with `fallback` status) if the API
 * is unreachable, so the UI always has data to render.
 */
export function useLectureData(): DataStatus {
  const dataStatus = useLectureStore((state) => state.dataStatus);
  const setLecture = useLectureStore((state) => state.setLecture);

  useEffect(() => {
    let cancelled = false;

    fetch(LECTURE_ENDPOINT)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Lecture API returned ${response.status}`);
        }
        return response.json() as Promise<LecturePayload>;
      })
      .then((lecture) => {
        if (!cancelled) setLecture(lecture, "live");
      })
      .catch(() => {
        if (!cancelled) setLecture(FALLBACK_LECTURE, "fallback");
      });

    return () => {
      cancelled = true;
    };
  }, [setLecture]);

  return dataStatus;
}

/**
 * Process a YouTube URL through the backend pipeline and load the resulting
 * LecturePayload into the store. Returns the payload on success.
 */
export async function processYouTubeUrl(url: string): Promise<LecturePayload> {
  const { setDataStatus, setLecture } = useLectureStore.getState();
  setDataStatus("processing", "Downloading and processing the YouTube video… this can take a minute.");

  try {
    const response = await fetch(`${API_BASE}/process-youtube`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });

    const payload = (await response.json()) as LecturePayload & { detail?: string };
    if (!response.ok) {
      const detail = typeof payload?.detail === "string" ? payload.detail : `Request failed (${response.status})`;
      throw new Error(detail);
    }

    setLecture(payload as LecturePayload, "live");
    return payload as LecturePayload;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to process YouTube video.";
    setDataStatus("error", message);
    throw err;
  }
}
