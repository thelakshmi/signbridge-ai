import { PLAYBACK_SPEEDS, useLectureStore } from "../../store/useLectureStore";

/** Signing speed selector: 0.5x – 1.5x. */
export function SpeedControl() {
  const playbackSpeed = useLectureStore((state) => state.playbackSpeed);
  const setSpeed = useLectureStore((state) => state.setSpeed);

  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-medium text-gray-600">Signing speed</span>
      <div className="flex overflow-hidden rounded border border-gray-300">
        {PLAYBACK_SPEEDS.map((speed) => (
          <button
            key={speed}
            type="button"
            onClick={() => setSpeed(speed)}
            aria-pressed={playbackSpeed === speed}
            className={`px-2 py-1 text-xs ${
              playbackSpeed === speed
                ? "bg-blue-600 text-white"
                : "bg-white text-gray-700 hover:bg-gray-100"
            }`}
          >
            {speed}x
          </button>
        ))}
      </div>
    </div>
  );
}
