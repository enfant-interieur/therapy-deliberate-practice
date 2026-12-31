import { FamilyFooter } from "../components/quoti/Identity";
import { ExerciseSummary } from "../components/quoti/ExerciseSummary";
import { PlanActions, PlanNotice } from "../components/quoti/PlanActions";
import { usePlan } from "../practice/usePlan";
import { Icon } from "../components/quoti/Icon";
import { StudioArtwork } from "../components/StudioArtwork";
import { PathLinks } from "../components/quoti/PathLinks";
import { practicePaths, artFor } from "../practice/catalogue";
import "./library/Library.css";
import { PracticeJourney } from "../components/PracticeJourney";
import { PracticeStart } from "../components/library/PracticeStart";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ActiveFilterChips } from "../components/library/ActiveFilterChips";
import { LibraryAdvancedFilters } from "../components/library/LibraryAdvancedFilters";
import {
  LibrarySearchBar,
  LibraryFilterControls,
} from "../components/library/LibrarySearchBar";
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
  const { t, i18n } = useTranslation();
  const controls = usePlan();
  const resultsRef = useRef<HTMLHeadingElement>(null);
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

  const browsing =
    !searchState.q &&
    !searchState.language &&
    !searchState.skill_domain &&
    !searchState.tags.length &&
    searchState.difficulty_min === null &&
    searchState.difficulty_max === null &&
    !isAdvancedOpen;
  const paths = browsing
    ? practicePaths(data, i18n.resolvedLanguage ?? i18n.language)
    : [];
  const focusResults = () => {
    if (isAdvancedOpen) handleApplyAdvanced();
    if (!searchState.q && !isAdvancedOpen) return inputRef.current?.focus();
    resultsRef.current?.focus({ preventScroll: true });
    resultsRef.current?.scrollIntoView({ block: "start" });
  };
  return (
    <>
      <section className="qt-hero">
        <div className="qt-frame">
          <div className="qt-hero-copy">
            <p className="studio-eyebrow">
              <Icon name="spark" size={17} />
              {t("studio.library.kicker")}
            </p>
            <h1>
              {t("studio.library.title")}{" "}
              <em>{t("studio.library.emphasis")}</em>
            </h1>
            <p className="qt-intro">{t("studio.library.body")}</p>
            <StudioArtwork
              scene="room"
              priority
              className="studio-library-art"
              sizes="(max-width: 730px) 122vw, 80vw"
            />
            <LibrarySearchBar
              ref={inputRef}
              query={searchState.q}
              onQueryChange={(q) => {
                setSearchState((prev) => ({ ...prev, q }));
                setDraftState((prev) => ({ ...prev, q }));
              }}
              onClearQuery={() => {
                inputRef.current?.focus();
                setSearchState((prev) => ({ ...prev, q: "" }));
                setDraftState((prev) => ({ ...prev, q: "" }));
              }}
              onFocusInput={() => inputRef.current?.focus()}
              onSubmit={focusResults}
            />
            <div className="qt-shortcuts">
              <GuidedSample
                tasks={isError ? [] : data}
                libraryReturnTo={libraryReturnTo}
              />
              <Link
                to="/rehearsal"
                state={{ libraryReturnTo }}
                aria-label={t("rehearsal3d.entry")}
              >
                <Icon name="cube" size={17} />
                <span className="qt-wide-label">{t("rehearsal3d.entry")}</span>
                <span className="qt-short-label">{t("quoti.threeShort")}</span>
              </Link>
              <Link to="/today">
                <Icon name="calendar" size={17} />
                {t("quoti.today")}
              </Link>
            </div>
          </div>
        </div>
      </section>
      <div className="qt-frame qt-library">
        {paths.length > 0 && (
          <section className="qt-path-preview">
            <div className="qt-section-heading">
              <h2>{t("quoti.paths")}</h2>
              <Link to="/paths">
                {t("quoti.allPaths")} <Icon name="arrow" size={17} />
              </Link>
            </div>
            <PathLinks preview paths={paths.slice(0, 3)} />
          </section>
        )}
        <PracticeStart
          tasks={isSearchPending || isError ? [] : data}
          browsing={browsing}
          libraryReturnTo={libraryReturnTo}
        />
        <section className="qt-catalogue" aria-labelledby="catalogue-heading">
          <div className="qt-section-heading">
            <h2 id="catalogue-heading" tabIndex={-1} ref={resultsRef}>
              {t("library.title")}
            </h2>
            <LibraryFilterControls
              language={searchState.language}
              languages={languages}
              isAdvancedOpen={isAdvancedOpen}
              onLanguageChange={(language) => {
                setSearchState((prev) => ({ ...prev, language }));
                setDraftState((prev) => ({ ...prev, language }));
              }}
              onFilterIntent={() => requestOptions(true)}
              onToggleAdvanced={() => setIsAdvancedOpen((prev) => !prev)}
            />
          </div>
          <div className="qt-filter-chips">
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
          <PlanNotice controls={controls} />
          <div className="qt-exercises">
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
                  <div className="qt-task-head">
                    <img
                      alt=""
                      loading="lazy"
                      width="80"
                      height="80"
                      src={"/quoti/art/" + artFor(task) + ".webp"}
                    />
                    <div>
                      <p className="studio-eyebrow">
                        {task.skill_domain}{" "}
                        {task.language && " · " + task.language.toUpperCase()}
                      </p>
                      <h3>{task.title}</h3>
                    </div>
                  </div>
                  <ExerciseSummary task={task} withTags />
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
                    <PlanActions task={task} controls={controls} />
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
          </div>
        </section>
        <PracticeJourney />
        <FamilyFooter />
        <footer className="qt-footer">
          <p>{t("quoti.footer")}</p>
          <Link to="/help">
            {t("appShell.nav.help")} <Icon name="arrow" size={16} />
          </Link>
        </footer>
      </div>
    </>
  );
};
