import { useMediaQuery } from "../../hooks/useMediaQuery";
import { TherapyIcon } from "../quoti/TherapyIcon";
import { Icon } from "../quoti/Icon";
import { forwardRef } from "react";
import { useTranslation } from "react-i18next";

type SearchProps = {
  query: string;
  onQueryChange: (value: string) => void;
  onClearQuery: () => void;
  onSubmit: () => void;
  onFocusInput: () => void;
};
export const LibrarySearchBar = forwardRef<HTMLInputElement, SearchProps>(
  ({ query, onQueryChange, onClearQuery, onSubmit, onFocusInput }, ref) => {
    const { t } = useTranslation();
    const small = useMediaQuery("(max-width:600px)");
    return (
      <form
        role="search"
        className="qt-search"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <button type="button" onClick={onFocusInput}>
          <span className="sr-only">{t("library.searchLabel")}</span>
          <TherapyIcon name="search" size={25} />
        </button>
        <label htmlFor="library-search-input" className="sr-only">
          {t("library.searchLabel")}
        </label>
        <input
          id="library-search-input"
          type="search"
          enterKeyHint="search"
          ref={ref}
          placeholder={t(
            small ? "library.mobilePlaceholder" : "library.searchPlaceholder",
          )}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          aria-describedby="library-search-help"
        />
        {query && (
          <button
            type="button"
            onClick={onClearQuery}
            aria-label={t("library.clearSearch")}
          >
            <Icon name="close" size={17} />
          </button>
        )}
        <button
          type="submit"
          className="qt-search-submit"
          aria-label={t("quoti.results")}
        >
          <Icon name="arrow" size={23} />
        </button>
        <span id="library-search-help" className="sr-only">
          {t("library.searchHelp")}
        </span>
      </form>
    );
  },
);
LibrarySearchBar.displayName = "LibrarySearchBar";

type FilterProps = {
  language: string | null;
  languages: string[];
  isAdvancedOpen: boolean;
  onLanguageChange: (value: string | null) => void;
  onFilterIntent: () => void;
  onToggleAdvanced: () => void;
};
export function LibraryFilterControls({
  language,
  languages,
  isAdvancedOpen,
  onLanguageChange,
  onFilterIntent,
  onToggleAdvanced,
}: FilterProps) {
  const { t } = useTranslation();
  return (
    <div className="qt-filters">
      <label className="qt-language-control">
        <span className="sr-only">{t("library.languageLabel")}</span>
        <select
          id="library-language-select"
          className="rounded-full"
          value={language ?? ""}
          onChange={(event) => onLanguageChange(event.target.value || null)}
        >
          <option value="">{t("library.languageAll")}</option>
          {languages.map((item) => (
            <option key={item} value={item}>
              {item.toUpperCase()}
            </option>
          ))}
        </select>
        <Icon name="chevron" size={15} />
      </label>
      <button
        type="button"
        onPointerEnter={onFilterIntent}
        onFocus={onFilterIntent}
        onClick={onToggleAdvanced}
        className="flex min-h-11 max-w-full shrink-0 items-center gap-2 rounded-full border border-white/10 bg-slate-900/60 px-3 py-1 text-xs text-slate-200 transition hover:border-white/20"
        aria-expanded={isAdvancedOpen}
        aria-controls="library-advanced-panel"
      >
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          aria-hidden="true"
        >
          <path d="M4 7h16" />
          <circle cx="9" cy="7" r="2.5" />
          <path d="M4 17h16" />
          <circle cx="15" cy="17" r="2.5" />
        </svg>
        {t("library.advanced")}
      </button>
    </div>
  );
}
