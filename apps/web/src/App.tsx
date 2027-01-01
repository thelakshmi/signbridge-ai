import { useLectureData } from "./hooks/useLectureData";
import { usePlaybackClock } from "./hooks/usePlaybackClock";
import { useLectureStore } from "./store/useLectureStore";
import { VideoPlayer } from "./components/VideoPlayer/VideoPlayer";
import { AvatarCanvas } from "./components/AvatarCanvas/AvatarCanvas";
import { SubtitlesBar } from "./components/Subtitles/SubtitlesBar";
import { GlossaryPanel } from "./components/GlossaryPanel/GlossaryPanel";

export default function App() {
  const dataStatus = useLectureData();
  const lecture = useLectureStore((state) => state.lecture);
  usePlaybackClock();

  return (
    <div className="flex h-screen flex-col bg-gray-100 text-gray-900">
      {/* Top header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-300 bg-white px-4 py-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-base font-semibold text-gray-900">
            SignBridge AI
          </h1>
          <span className="text-xs text-gray-400">
            Breaking communication barriers in STEM education
          </span>
        </div>
        <div className="flex items-center gap-3">
          <p className="text-sm text-gray-700">{lecture?.title ?? "…"}</p>
          {dataStatus === "fallback" && (
            <span className="rounded-sm border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800">
              Backend offline — showing bundled sample
            </span>
          )}
          {dataStatus === "live" && (
            <span className="rounded-sm border border-gray-300 bg-gray-50 px-2 py-0.5 text-[11px] text-gray-600">
              Live from API
            </span>
          )}
          {dataStatus === "loading" && (
            <span className="text-[11px] text-gray-400">Loading lecture…</span>
          )}
          {dataStatus === "processing" && (
            <span className="rounded-sm border border-blue-300 bg-blue-50 px-2 py-0.5 text-[11px] text-blue-800">
              Processing YouTube video…
            </span>
          )}
          {dataStatus === "error" && (
            <span className="rounded-sm border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] text-red-700">
              Processing failed
            </span>
          )}
        </div>
      </header>

      {/* Split-screen body */}
      <main className="grid min-h-0 flex-1 grid-cols-1 gap-6 overflow-y-auto p-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <VideoPlayer />
        </div>

        <div className="flex flex-col gap-4">
          <AvatarCanvas />
          <GlossaryPanel />
        </div>
      </main>

      {/* Bottom subtitle bar */}
      <SubtitlesBar />
    </div>
  );
}
