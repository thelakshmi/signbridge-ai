import { useEffect, useRef, useState } from "react";
import { Link2, Loader2, Pause, Play, RotateCcw, Upload, X } from "lucide-react";
import { useLectureStore } from "../../store/useLectureStore";
import { useActiveSync } from "../../hooks/useActiveSync";
import { processYouTubeUrl } from "../../hooks/useLectureData";
import { formatTime } from "../../hooks/format";
import { TimelineBar } from "./TimelineBar";
import { SpeedControl } from "./SpeedControl";
import { LectureSlide } from "./LectureSlide";

/** Extract a YouTube video ID from common URL formats (watch, youtu.be, embed, shorts). */
function extractYouTubeId(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  // Raw 11-char ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(value)) return value;
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./, "").replace(/^m\./, "");
    if (host === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === "youtube.com" || host === "youtube-nocookie.com") {
      if (url.pathname === "/watch") {
        const id = url.searchParams.get("v");
        return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
      }
      const parts = url.pathname.split("/").filter(Boolean);
      if ((parts[0] === "embed" || parts[0] === "shorts" || parts[0] === "v") && parts[1]) {
        return /^[a-zA-Z0-9_-]{11}$/.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    // not a URL
  }
  return null;
}

/**
 * Lecture player pane: 16:9 frame showing sample lecture slides (or a
 * user-uploaded reference video / YouTube link for side-by-side comparison),
 * with timestamp and active English caption overlay, plus play/pause, timeline,
 * replay and speed controls.
 */
export function VideoPlayer() {
  const lecture = useLectureStore((state) => state.lecture);
  const currentTime = useLectureStore((state) => state.currentTime);
  const isPlaying = useLectureStore((state) => state.isPlaying);
  const play = useLectureStore((state) => state.play);
  const pause = useLectureStore((state) => state.pause);
  const seek = useLectureStore((state) => state.seek);
  const replayCurrentSegment = useLectureStore(
    (state) => state.replayCurrentSegment,
  );
  const { activeSegment } = useActiveSync();

  // Reference source: a local file (object URL) OR a YouTube link.
  const [videoName, setVideoName] = useState<string | null>(null);
  const videoUrlRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [, forceRender] = useState(0);

  const [ytInput, setYtInput] = useState("");
  const [ytVideoId, setYtVideoId] = useState<string | null>(null);
  const [ytError, setYtError] = useState<string | null>(null);
  const [showYtInput, setShowYtInput] = useState(false);

  const dataStatus = useLectureStore((state) => state.dataStatus);
  const statusMessage = useLectureStore((state) => state.statusMessage);
  const dismissError = useLectureStore((state) => state.dismissError);

  const clearLocalVideo = () => {
    if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
    videoUrlRef.current = null;
    setVideoName(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const setVideo = (file: File) => {
    clearLocalVideo();
    setYtVideoId(null);
    setYtError(null);
    dismissError();
    videoUrlRef.current = URL.createObjectURL(file);
    setVideoName(file.name);
    forceRender((n) => n + 1);
  };

  const applyYoutubeLink = async () => {
    const id = extractYouTubeId(ytInput);
    if (!id) {
      setYtError("Paste a valid YouTube link (e.g. https://www.youtube.com/watch?v=...)");
      return;
    }
    clearLocalVideo();
    setYtError(null);

    // End-to-end: process the YouTube video into subtitles + ISL gloss timeline.
    // Only switch the player to the YouTube reference once processing succeeds,
    // so a failed attempt leaves the form (and slides) in place for a retry.
    try {
      await processYouTubeUrl(ytInput.trim());
      setYtVideoId(id);
      setShowYtInput(false);
      forceRender((n) => n + 1);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to process YouTube video.";
      setYtError(message);
    }
  };

  const clearVideo = () => {
    clearLocalVideo();
    setYtVideoId(null);
    setYtInput("");
    setYtError(null);
    setShowYtInput(false);
    dismissError();
    forceRender((n) => n + 1);
  };
  useEffect(
    () => () => {
      if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
    },
    [],
  );

  const videoUrl = videoUrlRef.current;
  const duration = lecture?.duration ?? 0;

  const hasReference = Boolean(videoUrl || ytVideoId);

  return (
    <section className="flex flex-col gap-3" aria-label="Lecture player">
      {/* Video frame: sample slides, a local reference video, or a YouTube link */}
      <div className="relative aspect-video w-full overflow-hidden rounded-sm border border-gray-300 bg-gray-800">
        {ytVideoId ? (
          <iframe
            key={ytVideoId}
            className="absolute inset-0 h-full w-full bg-black"
            src={`https://www.youtube.com/embed/${ytVideoId}?rel=0&modestbranding=1`}
            title="YouTube lecture video"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        ) : videoUrl ? (
          <video
            key={videoUrl}
            className="absolute inset-0 h-full w-full bg-black object-contain"
            src={videoUrl}
            controls
            autoPlay
            playsInline
          />
        ) : (
          <>
            <div className="absolute inset-0">
              <LectureSlide segmentId={activeSegment?.id ?? null} />
            </div>
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 bg-gray-900/85 px-3 py-1.5">
              <p className="truncate text-xs leading-snug text-gray-100">
                {activeSegment?.text.en ?? "—"}
              </p>
              <span className="shrink-0 font-mono text-[11px] text-gray-300">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>
            </div>
            <span className="absolute left-2 top-2 bg-white/85 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-gray-500">
              Sample lecture slides
            </span>
          </>
        )}

        {/* Reference source controls */}
        <div className="absolute right-2 top-2 flex items-center gap-1.5">
          {hasReference ? (
            <>
              <span className="max-w-[180px] truncate bg-white/90 px-1.5 py-0.5 text-[10px] text-gray-600">
                {ytVideoId ? `youtube.com/watch?v=${ytVideoId}` : videoName}
              </span>
              <button
                type="button"
                onClick={clearVideo}
                className="flex items-center gap-1 rounded-sm border border-gray-300 bg-white/95 px-1.5 py-0.5 text-[10px] font-medium text-gray-700 hover:bg-white"
              >
                <X size={11} />
                Show slides
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setShowYtInput((v) => !v)}
                className="flex items-center gap-1 rounded-sm border border-gray-300 bg-white/95 px-1.5 py-0.5 text-[10px] font-medium text-gray-700 hover:bg-white"
              >
                <Link2 size={11} />
                YouTube link
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1 rounded-sm border border-gray-300 bg-white/95 px-1.5 py-0.5 text-[10px] font-medium text-gray-700 hover:bg-white"
              >
                <Upload size={11} />
                Upload video
              </button>
            </>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) setVideo(file);
            }}
          />
        </div>
      </div>

      {/* YouTube link input */}
      {showYtInput && !hasReference && (
        <div className="flex flex-col gap-1.5 rounded-sm border border-gray-300 bg-white p-2">
          <label htmlFor="yt-link" className="text-[11px] font-medium text-gray-700">
            Paste a YouTube video link
          </label>
          <div className="flex gap-2">
            <input
              id="yt-link"
              type="url"
              value={ytInput}
              onChange={(e) => {
                setYtInput(e.target.value);
                if (ytError) setYtError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && dataStatus !== "processing") void applyYoutubeLink();
              }}
              placeholder="https://www.youtube.com/watch?v=..."
              className="min-w-0 flex-1 rounded-sm border border-gray-300 px-2 py-1.5 text-xs text-gray-900 placeholder:text-gray-400 focus:border-gray-500 focus:outline-none"
              disabled={dataStatus === "processing"}
            />
            <button
              type="button"
              onClick={() => void applyYoutubeLink()}
              disabled={dataStatus === "processing"}
              className="inline-flex items-center gap-1.5 rounded-sm border border-gray-800 bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-800 disabled:opacity-60"
            >
              {dataStatus === "processing" ? <Loader2 size={12} className="animate-spin" /> : null}
              {dataStatus === "processing" ? "Processing" : "Load & process"}
            </button>
          </div>
          {ytError && <p className="text-[11px] text-red-600">{ytError}</p>}
          <p className="text-[10px] text-gray-500">
            The video will be downloaded, transcribed, translated (EN/KN/HI/TA), and mapped to ISL gloss tokens.
            This can take a minute depending on video length and your machine.
          </p>
        </div>
      )}

      {/* Processing / error status */}
      {dataStatus === "processing" && (
        <div className="flex items-center gap-2 rounded-sm border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
          <Loader2 size={14} className="animate-spin" />
          <span>{statusMessage ?? "Processing YouTube video…"}</span>
        </div>
      )}
      {dataStatus === "error" && statusMessage && (
        <div className="flex items-start justify-between gap-2 rounded-sm border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          <span className="min-w-0 break-words">{statusMessage}</span>
          <button
            type="button"
            onClick={dismissError}
            aria-label="Dismiss error"
            className="shrink-0 rounded-sm border border-red-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-red-700 hover:bg-red-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Transport controls */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => (isPlaying ? pause() : play())}
          aria-label={isPlaying ? "Pause" : "Play"}
          className="flex h-9 w-9 items-center justify-center rounded-sm border border-gray-300 bg-white text-gray-800 hover:bg-gray-100"
        >
          {isPlaying ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button
          type="button"
          onClick={replayCurrentSegment}
          className="flex items-center gap-1.5 rounded-sm border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-800 hover:bg-gray-100"
        >
          <RotateCcw size={14} />
          Replay current sentence
        </button>
        <span className="ml-auto font-mono text-xs text-gray-600">
          {formatTime(currentTime)} / {formatTime(duration)}
        </span>
      </div>

      <TimelineBar value={currentTime} max={duration} onChange={seek} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SpeedControl />
        <span className="text-xs text-gray-500">
          {isPlaying ? "Playing" : "Paused"} ·{" "}
          <kbd className="rounded border border-gray-300 bg-gray-50 px-1 font-mono text-[10px]">
            Space
          </kbd>{" "}
          play/pause ·{" "}
          <kbd className="rounded border border-gray-300 bg-gray-50 px-1 font-mono text-[10px]">
            ←
          </kbd>
          <kbd className="rounded border border-gray-300 bg-gray-50 px-1 font-mono text-[10px]">
            →
          </kbd>{" "}
          seek 5s
        </span>
      </div>
    </section>
  );
}
