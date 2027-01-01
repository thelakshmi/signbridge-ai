import type { GlossToken } from "../../types/lecture";

interface StatusStripProps {
  activeToken: GlossToken | null;
  /** Progress 0–1 through the active token, for letter cycling. */
  tokenProgress: number | null;
  /** Display label of the active segment, if any. */
  segmentLabel: string | null;
}

/**
 * Plain status strip below the avatar viewport: active gloss token,
 * clip id, non-manual markers, and the letters being fingerspelled.
 */
export function StatusStrip({
  activeToken,
  tokenProgress,
  segmentLabel,
}: StatusStripProps) {
  const isFingerspelled = activeToken?.is_fingerspelled ?? false;
  const letters = (activeToken?.gloss ?? "").replace(/_/g, "").split("");
  const activeIndex =
    isFingerspelled && letters.length > 0 && tokenProgress !== null
      ? Math.min(Math.floor(tokenProgress * letters.length), letters.length - 1)
      : -1;

  return (
    <div className="rounded-sm border border-gray-300 bg-gray-50 px-3 py-2 text-xs text-gray-800">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5">
        <span>
          <span className="text-gray-500">Active gloss: </span>
          <span className="font-mono font-semibold text-blue-700">
            {activeToken?.gloss ?? "—"}
          </span>
        </span>
        <span>
          <span className="text-gray-500">Clip ID: </span>
          <span className="font-mono">{activeToken?.clip_id ?? "—"}</span>
        </span>
        <span>
          <span className="text-gray-500">Facial expression: </span>
          {activeToken?.non_manual.facial_expression ?? "—"}
        </span>
        <span>
          <span className="text-gray-500">Head movement: </span>
          {activeToken?.non_manual.head_movement ?? "—"}
        </span>
      </div>

      {isFingerspelled && (
        <p className="mt-1.5 border-t border-gray-300 pt-1.5 text-[11px] font-medium text-amber-700">
          Fingerspelling:{" "}
          <span className="font-mono tracking-wide">
            {letters.map((letter, index) => (
              <span
                key={index}
                className={index === activeIndex ? "text-blue-700" : ""}
              >
                {letter}
                {index < letters.length - 1 ? "-" : ""}
              </span>
            ))}
          </span>
          {activeIndex >= 0 && (
            <span className="ml-2 text-gray-500">
              now: "{letters[activeIndex]}"
            </span>
          )}
        </p>
      )}

      {segmentLabel && (
        <p className="mt-1.5 border-t border-gray-300 pt-1.5 text-[11px] text-gray-500">
          Segment: {segmentLabel}
        </p>
      )}
    </div>
  );
}
