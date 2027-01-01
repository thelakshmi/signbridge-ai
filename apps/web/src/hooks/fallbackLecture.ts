import type { LecturePayload } from "../types/lecture";
import sharedMockLecture from "../../../../shared/mock_lecture.json";

/**
 * Bundled copy of the backend mock lecture, used only when the FastAPI
 * backend is unreachable so the UI stays functional.
 *
 * The data lives in `shared/mock_lecture.json`, which the API also serves
 * from `GET /api/v1/mock-lecture` — one file, no drift between frontend and
 * backend copies.
 */
export const FALLBACK_LECTURE = sharedMockLecture as unknown as LecturePayload;
