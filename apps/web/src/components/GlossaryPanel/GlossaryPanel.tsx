import { useMemo } from "react";
import { useLectureStore } from "../../store/useLectureStore";
import type { StemTerm } from "../../types/lecture";

/**
 * STEM glossary panel: flat list of the lecture's stem_terms.
 * Clicking a term highlights it and shows its definition, gloss and clip id.
 */
export function GlossaryPanel() {
  const lecture = useLectureStore((state) => state.lecture);
  const selectedTerm = useLectureStore((state) => state.selectedTerm);
  const setSelectedTerm = useLectureStore((state) => state.setSelectedTerm);

  const terms: StemTerm[] = useMemo(() => {
    if (!lecture) return [];
    const seen = new Set<string>();
    const collected: StemTerm[] = [];
    for (const segment of lecture.segments) {
      for (const term of segment.stem_terms) {
        if (!seen.has(term.term)) {
          seen.add(term.term);
          collected.push(term);
        }
      }
    }
    return collected;
  }, [lecture]);

  const selected = terms.find((term) => term.term === selectedTerm) ?? null;

  return (
    <section
      className="flex flex-col gap-2"
      aria-label="STEM glossary"
    >
      <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
        STEM Glossary
      </h2>

      {terms.length === 0 ? (
        <p className="text-xs text-gray-400">No glossary terms in this lecture.</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {terms.map((term) => {
            const isSelected = term.term === selectedTerm;
            return (
              <li key={term.term}>
                <button
                  type="button"
                  onClick={() => setSelectedTerm(term.term)}
                  aria-pressed={isSelected}
                  className={`rounded-sm border px-2.5 py-1 text-xs font-medium ${
                    isSelected
                      ? "border-blue-600 bg-blue-600 text-white"
                      : "border-gray-300 bg-white text-gray-800 hover:bg-gray-100"
                  }`}
                >
                  {term.term}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {selected && (
        <div className="rounded-sm border border-gray-300 bg-gray-50 px-3 py-2 text-xs text-gray-800">
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            <span>
              <span className="text-gray-500">Gloss: </span>
              <span className="font-mono font-semibold text-blue-700">
                {selected.gloss}
              </span>
            </span>
            <span>
              <span className="text-gray-500">Clip ID: </span>
              <span className="font-mono">{selected.clip_id}</span>
            </span>
          </div>
          <p className="mt-1.5 leading-relaxed text-gray-700">
            {selected.definition}
          </p>
        </div>
      )}
    </section>
  );
}
