import { useLectureStore } from "../../store/useLectureStore";
import type { LanguageCode } from "../../types/lecture";

const LANGUAGES: { code: LanguageCode; label: string }[] = [
  { code: "en", label: "EN" },
  { code: "kn", label: "KN" },
  { code: "hi", label: "HI" },
  { code: "ta", label: "TA" },
];

/** Plain language switcher tabs: EN | KN | HI | TA. */
export function LanguageTabs() {
  const selectedLanguage = useLectureStore((state) => state.selectedLanguage);
  const setLanguage = useLectureStore((state) => state.setLanguage);

  return (
    <div
      role="tablist"
      aria-label="Subtitle language"
      className="flex overflow-hidden rounded-sm border border-gray-300"
    >
      {LANGUAGES.map(({ code, label }) => {
        const active = selectedLanguage === code;
        return (
          <button
            key={code}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => setLanguage(code)}
            className={`px-3 py-1 text-xs font-semibold ${
              active
                ? "bg-blue-600 text-white"
                : "bg-white text-gray-700 hover:bg-gray-100"
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
