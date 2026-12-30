import { PracticeJourney } from "../components/PracticeJourney";
import { PracticeStart } from "../components/library/PracticeStart";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ActiveFilterChips } from "../components/library/ActiveFilterChips";
import { LibraryAdvancedFilters } from "../components/library/LibraryAdvancedFilters";
import { LibrarySearchBar } from "../components/library/LibrarySearchBar";
import type { usePublishedLibrary } from "./library/usePublishedLibrary";
import { defaultLibrarySearchState } from "./library/searchState";
import { GuidedSample } from "../components/library/GuidedSample";
import {
  useGetTaskLanguagesQuery,
  useGetTaskSkillDomainsQuery,
  useGetTaskTagsQuery,
} from "../store/api";

export const LibraryPage = ({
  catalogue,
}: {
  catalogue: ReturnType<typeof usePublishedLibrary>;
}) => {
  const { t } = useTranslation();
  const location = useLocation();
  const inputRef = useRef<HTMLInputElement>(null);
  const {
    searchState,
    setSearchState,
    isSearchPending,
    isLoading,
    isError,
    data,
    refetch,
  } = catalogue;
  const [draftState, setDraftState] = useState(searchState);
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const { data: languagesData } = useGetTaskLanguagesQuery();
  const [requestedOptions, requestOptions] = useState(false);
  const options = { skip: !isAdvancedOpen && !requestedOptions };
  const tagsQuery = useGetTaskTagsQuery(undefined, options);
  const domainsQuery = useGetTaskSkillDomainsQuery(undefined, options);
  const resultsSummary = isSearchPending
    ? t("library.loading")
    : isError
      ? ""
      : t("library.resultsSummary", { count: data.length });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || document.querySelector("dialog[open]"))
        return;
      const target = event.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if (event.key === "/" && !isInput) {
        event.preventDefault();
        inputRef.current?.focus();
      }

      if (event.key === "Escape") {
        if (isAdvancedOpen) {
          setIsAdvancedOpen(false);
          return;
        }
        if (searchState.q) {
          setSearchState((prev) => ({ ...prev, q: "" }));
          setDraftState((prev) => ({ ...prev, q: "" }));
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isAdvancedOpen, searchState.q, setSearchState]);

  useEffect(() => {
    if (isAdvancedOpen) {
      setDraftState(searchState);
    }
  }, [isAdvancedOpen, searchState]);

  const languages = languagesData?.languages ?? [];
  const tags = Array.from(
    new Set([...(tagsQuery.currentData?.tags ?? []), ...draftState.tags]),
  );
  const skillDomains = Array.from(
    new Set([
      ...(domainsQuery.currentData?.skill_domains ?? []),
      ...(draftState.skill_domain ? [draftState.skill_domain] : []),
    ]),
  );
  const libraryReturnTo = `${location.pathname}${location.search}`;

  const handleApplyAdvanced = () => {
    setSearchState(draftState);
  };

  const handleResetAdvanced = () => {
    setDraftState({
      ...defaultLibrarySearchState,
      q: searchState.q,
      language: searchState.language,
    });
  };

  const handleRemoveFilter = (next: Partial<typeof searchState>) => {
    const updated = { ...searchState, ...next };
    setSearchState(updated);
    setDraftState(updated);
  };

  const handleClearAll = () => {
    setSearchState(defaultLibrarySearchState);
    setDraftState(defaultLibrarySearchState);
  };

  return (
    <div className="space-y-6">
      <section className="studio-hero studio-hero--split">
        <div className="studio-hero-intro">
          <div className="studio-hero-copy">
            <p className="studio-eyebrow">{t("studio.library.kicker")}</p>
            <h1 className="studio-heading studio-hero-title mt-4">
              {t("studio.library.title")}
            </h1>
            <p className="mt-5 max-w-xl text-base text-slate-300">
              {t("studio.library.body")}
            </p>
            <div className="library-intro-actions mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                className="studio-primary"
                onClick={() => inputRef.current?.focus()}
              >
                {t("library.searchLabel")}
              </button>
              <Link
                className="studio-secondary gap-2"
                to="/rehearsal"
                state={{ libraryReturnTo }}
              >
                <svg
                  aria-hidden="true"
                  width="18"
                  height="18"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                >
                  <path d="M10 1.5 18 6v8l-8 4.5L2 14V6ZM2 6l8 4.5L18 6m-8 4.5v8" />
                </svg>
                {t("rehearsal3d.entry")}
              </Link>
              <GuidedSample
                tasks={isError ? [] : data}
                libraryReturnTo={libraryReturnTo}
              />
            </div>
          </div>
          <PracticeStart
            tasks={isSearchPending || isError ? [] : data}
            browsing={
              !searchState.q &&
              !searchState.language &&
              !searchState.skill_domain &&
              !searchState.tags.length &&
              searchState.difficulty_min == null &&
              searchState.difficulty_max == null &&
              !isAdvancedOpen
            }
            libraryReturnTo={libraryReturnTo}
          />
        </div>
        <div className="studio-hero-journey">
          <PracticeJourney />
        </div>
      </section>
      <section className="studio-card p-5 sm:p-7">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h2 className="text-2xl font-semibold">{t("library.title")}</h2>
            <p className="text-sm text-slate-300">{t("library.subtitle")}</p>
          </div>
          <div className="min-w-0 w-full lg:max-w-xl">
            <LibrarySearchBar
              ref={inputRef}
              query={searchState.q}
              language={searchState.language}
              languages={languages}
              isAdvancedOpen={isAdvancedOpen}
              onQueryChange={(value) => {
                setSearchState((prev) => ({ ...prev, q: value }));
                setDraftState((prev) => ({ ...prev, q: value }));
              }}
              onLanguageChange={(value) => {
                setSearchState((prev) => ({ ...prev, language: value }));
                setDraftState((prev) => ({ ...prev, language: value }));
              }}
              onFilterIntent={() => requestOptions(true)}
              onClearQuery={() => {
                inputRef.current?.focus();
                setSearchState((prev) => ({ ...prev, q: "" }));
                setDraftState((prev) => ({ ...prev, q: "" }));
              }}
              onToggleAdvanced={() => setIsAdvancedOpen((prev) => !prev)}
              onSubmit={() => {
                if (isAdvancedOpen) {
                  handleApplyAdvanced();
                }
              }}
            />
          </div>
        </div>
        <div className="mt-6 space-y-4">
          <ActiveFilterChips
            resultsSummary={resultsSummary}
            filters={searchState}
            onRemoveFilter={handleRemoveFilter}
            onClearAll={handleClearAll}
          />
          <LibraryAdvancedFilters
            loading={tagsQuery.isFetching || domainsQuery.isFetching}
            failed={tagsQuery.isError || domainsQuery.isError}
            retry={() => {
              if (tagsQuery.isError) void tagsQuery.refetch();
              if (domainsQuery.isError) void domainsQuery.refetch();
            }}
            draft={draftState}
            tags={tags}
            skillDomains={skillDomains}
            isOpen={isAdvancedOpen}
            onChange={setDraftState}
            onApply={handleApplyAdvanced}
            onReset={handleResetAdvanced}
          />
        </div>
      </section>
      <section className="grid gap-5 md:grid-cols-2">
        {isLoading &&
          Array.from({ length: 4 }).map((_, index) => (
            <div
              key={`skeleton-${index}`}
              aria-hidden="true"
              className="h-64 animate-pulse rounded-3xl border border-white/10 bg-slate-900/40 p-6"
            >
              <div className="h-4 w-24 rounded-full bg-slate-800/80" />
              <div className="mt-4 h-6 w-3/4 rounded-full bg-slate-800/80" />
              <div className="mt-4 space-y-2">
                <div className="h-3 w-full rounded-full bg-slate-800/80" />
                <div className="h-3 w-5/6 rounded-full bg-slate-800/80" />
              </div>
              <div className="mt-6 flex gap-2">
                <div className="h-7 w-24 rounded-full bg-slate-800/80" />
                <div className="h-7 w-24 rounded-full bg-slate-800/80" />
              </div>
            </div>
          ))}
        {!isLoading &&
          !isError &&
          data.map((task) => (
            <article
              key={task.id}
              className="studio-card studio-task min-w-0 p-5 sm:p-7"
            >
              <div className="flex min-w-0 items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-words text-xs uppercase tracking-[0.3em] text-teal-300">
                    {task.skill_domain}
                  </p>
                  <h3 className="break-words text-xl font-semibold">
                    {task.title}
                  </h3>
                </div>
                <span className="shrink-0 rounded-full bg-teal-500/10 px-3 py-1 text-xs text-teal-200">
                  {t("library.difficulty", {
                    difficulty: task.base_difficulty,
                  })}
                </span>
              </div>
              <p className="mt-4 break-words text-sm text-slate-300">
                {task.description}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {task.tags.map((tag) => (
                  <span
                    key={tag}
                    className="max-w-full break-words rounded-full border border-white/10 px-3 py-1 text-xs"
                  >
                    {tag}
                  </span>
                ))}
              </div>
              <div className="studio-task-actions flex flex-wrap gap-3">
                <Link
                  to={`/tasks/${task.id}`}
                  state={{ libraryReturnTo }}
                  className="studio-secondary"
                  aria-label={`${t("library.viewDetails")} — ${task.title}`}
                >
                  {t("library.viewDetails")}
                </Link>
                <Link
                  to={`/practice/${task.id}`}
                  state={{ libraryReturnTo }}
                  className="studio-primary"
                  aria-label={`${t("library.startPractice")} — ${task.title}`}
                >
                  {t("library.startPractice")}
                </Link>
              </div>
            </article>
          ))}
        {!isSearchPending && isError && (
          <div
            role="alert"
            className="col-span-full rounded-3xl border border-rose-400/30 bg-rose-950/20 p-8 text-center"
          >
            <p className="font-semibold text-rose-100">
              {t("library.errorState.title")}
            </p>
            <p className="mt-2 text-sm text-rose-200/80">
              {t("library.errorState.subtitle")}
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-4 rounded-full bg-white px-4 py-2 text-xs font-semibold text-slate-950"
            >
              {t("library.errorState.retry")}
            </button>
          </div>
        )}
        {!isSearchPending && !isError && data.length === 0 && (
          <div className="col-span-full rounded-3xl border border-white/10 bg-slate-900/40 p-8 text-center">
            <p className="text-sm text-slate-300">
              {t("library.emptyState.title")}
            </p>
            <p className="mt-2 text-xs text-slate-400">
              {t("library.emptyState.subtitle")}
            </p>
            <button
              type="button"
              onClick={handleClearAll}
              className="mt-4 rounded-full bg-white px-4 py-2 text-xs font-semibold text-slate-950"
            >
              {t("library.emptyState.clear")}
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
