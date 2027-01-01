import { useEffect } from "react";
import { useLectureStore, type DataStatus } from "../store/useLectureStore";
import type { LecturePayload } from "../types/lecture";
import { FALLBACK_LECTURE } from "./fallbackLecture";

/** Backend base URL. Set VITE_API_BASE in Vercel (e.g. https://your-api.onrender.com/api/v1). */
const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, "") || "http://127.0.0.1:8000/api/v1";
const LECTURE_ENDPOINT = `${API_BASE}/mock-lecture`;
/** Keep the first paint snappy if the API (e.g. a cold Render instance) stalls. */
const LECTURE_FETCH_TIMEOUT_MS = 60_000;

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
    const controller = new AbortController();
    const timeoutId = window.setTimeout(
      () => controller.abort(),
      LECTURE_FETCH_TIMEOUT_MS,
    );

    fetch(LECTURE_ENDPOINT, { signal: controller.signal })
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
      })
      .finally(() => window.clearTimeout(timeoutId));

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      controller.abort();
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

    // The API can return HTML (proxy error pages) or empty bodies on failure,
    // so parse defensively instead of assuming JSON.
    const raw = await response.text();
    let payload: (LecturePayload & { detail?: unknown }) | null = null;
    try {
      payload = raw ? (JSON.parse(raw) as LecturePayload & { detail?: unknown }) : null;
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const detail =
        typeof payload?.detail === "string"
          ? payload.detail
          : raw.trim().slice(0, 200) || `Request failed (${response.status})`;
      throw new Error(detail);
    }
    if (!payload || !Array.isArray(payload.segments)) {
      throw new Error("The server returned an unexpected response while processing the video.");
    }

    setLecture(payload as LecturePayload, "live");
    return payload as LecturePayload;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to process YouTube video.";
    setDataStatus("error", message);
    throw err;
  }
}
