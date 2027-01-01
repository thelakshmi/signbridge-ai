import { useLectureStore } from "../../store/useLectureStore";
import { useActiveSync } from "../../hooks/useActiveSync";
import { LanguageTabs } from "./LanguageTabs";

/**
 * Multilingual subtitle bar: language tabs, the active segment's text
 * in large typography, and clickable sentences that seek on click.
 */
export function SubtitlesBar() {
  const lecture = useLectureStore((state) => state.lecture);
  const selectedLanguage = useLectureStore((state) => state.selectedLanguage);
  const seek = useLectureStore((state) => state.seek);
  const { activeSegment } = useActiveSync();

  if (!lecture) return null;

  return (
    <section
      className="flex flex-col gap-2 border-t border-gray-300 bg-white px-4 py-3"
      aria-label="Subtitles"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
          Subtitles
        </h2>
        <LanguageTabs />
      </div>

      {/* Active segment, large and clear — announced politely to screen readers */}
      <p
        aria-live="polite"
        aria-atomic="true"
        className={`min-h-12 text-lg leading-snug text-gray-900 ${
          activeSegment ? "" : "text-gray-400"
        }`}
      >
        {activeSegment?.text[selectedLanguage] ?? "—"}
      </p>

      {/* All sentences — click to jump playback */}
      <div className="flex flex-wrap gap-2 border-t border-gray-200 pt-2">
        {lecture.segments.map((segment) => {
          const isActive = segment.id === activeSegment?.id;
          return (
            <button
              key={segment.id}
              type="button"
              onClick={() => seek(segment.start_time)}
              aria-current={isActive ? "true" : undefined}
              title={`Jump to ${segment.start_time.toFixed(1)}s`}
              className={`max-w-md truncate rounded-sm border px-2 py-1 text-left text-xs ${
                isActive
                  ? "border-blue-500 bg-blue-50 text-blue-800"
                  : "border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100"
              }`}
            >
              {segment.text[selectedLanguage]}
            </button>
          );
        })}
      </div>
    </section>
  );
}
