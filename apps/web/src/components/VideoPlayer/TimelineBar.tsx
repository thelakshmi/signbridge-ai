interface TimelineBarProps {
  value: number;
  max: number;
  onChange: (value: number) => void;
}

/** Plain timeline scrub bar synced to the lecture duration. */
export function TimelineBar({ value, max, onChange }: TimelineBarProps) {
  return (
    <input
      type="range"
      min={0}
      max={max}
      step={0.05}
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
      aria-label="Playback timeline"
      className="h-2 w-full cursor-pointer accent-blue-600"
    />
  );
}
