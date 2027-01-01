/**
 * Sample lecture slide shown inside the video frame, swapped per segment
 * so the "video" carries real educational content synced to the transcript
 * (binary search intro → why it's faster).
 */
interface LectureSlideProps {
  segmentId: number | null;
}

const SORTED_ARRAY = [2, 5, 8, 12, 16, 23, 38];

function ArrayDiagram() {
  return (
    <div className="flex gap-1.5">
      {SORTED_ARRAY.map((n, i) => (
        <div
          key={n}
          className={`flex h-10 w-10 items-center justify-center border text-sm font-mono ${
            i === 3
              ? "border-blue-500 bg-blue-50 text-blue-700"
              : "border-gray-400 bg-gray-50 text-gray-800"
          }`}
        >
          {n}
        </div>
      ))}
    </div>
  );
}

function ComplexityBars() {
  return (
    <div className="flex w-full max-w-sm flex-col gap-3">
      <div>
        <div className="mb-1 flex justify-between text-xs text-gray-600">
          <span>Linear search</span>
          <span className="font-mono">O(n)</span>
        </div>
        <div className="h-4 w-full border border-gray-400 bg-gray-100">
          <div className="h-full w-full bg-gray-400" />
        </div>
      </div>
      <div>
        <div className="mb-1 flex justify-between text-xs text-gray-600">
          <span>Binary search</span>
          <span className="font-mono text-blue-700">O(log n)</span>
        </div>
        <div className="h-4 w-full border border-gray-400 bg-gray-100">
          <div className="h-full w-[18%] border-r border-blue-500 bg-blue-500" />
        </div>
      </div>
    </div>
  );
}

export function LectureSlide({ segmentId }: LectureSlideProps) {
  if (segmentId === 2) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-5 bg-white px-8">
        <h2 className="text-xl font-semibold text-gray-900">
          Why is binary search faster?
        </h2>
        <ComplexityBars />
        <p className="max-w-md text-center text-sm leading-relaxed text-gray-600">
          Each comparison discards half of the remaining interval, so a
          million elements need at most ~20 checks.
        </p>
      </div>
    );
  }

  // Default / segment 1: binary search on a sorted array.
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-5 bg-white px-8">
      <div className="text-center">
        <h2 className="text-xl font-semibold text-gray-900">
          Binary Search on a Sorted Array
        </h2>
        <p className="mt-1 text-sm text-gray-600">
          Keep the array sorted · compare the midpoint · discard half
        </p>
      </div>
      <ArrayDiagram />
      <p className="text-sm text-gray-600">
        Target{" "}
        <span className="font-mono font-medium text-blue-700">16</span> →
        check middle <span className="font-mono font-medium">12</span> →
        go right
      </p>
    </div>
  );
}
