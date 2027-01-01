import { useActivity } from "../progress/activity";
import { FamilyFooter } from "../components/quoti/Identity";
import { PlanNotice } from "../components/quoti/PlanActions";
import {
  CatalogueView,
  ExerciseResult,
} from "../components/library/CatalogueView";
import { useCatalogueView } from "../components/library/useCatalogueView";
import { usePlan } from "../practice/usePlan";
import { TherapyIcon } from "../components/quoti/TherapyIcon";
import { Icon } from "../components/quoti/Icon";
import { StudioArtwork } from "../components/StudioArtwork";
import { PathLinks } from "../components/quoti/PathLinks";
import { practicePaths } from "../practice/catalogue";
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
  const earn = useActivity();
  const layout = useCatalogueView();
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
  const returnedLink = useRef<HTMLAnchorElement>(null);
  const returnId = (location.state as { focusExercise?: unknown } | null)
    ?.focusExercise;
  const restored = useRef(false);
  // The explicit return link creates a new history entry. Restore the exercise
  // once its filtered results are available, without moving focus on refetch.
  useEffect(() => {
    if (
      !returnId ||
      restored.current ||
      isLoading ||
      isSearchPending ||
      isError
    )
      return;
    const link = returnedLink.current;
    restored.current = true;
    if (!link || document.querySelector("dialog[open]")) return;
    link.focus({ preventScroll: true });
    link.scrollIntoView({ block: "center", behavior: "instant" });
  }, [returnId, data, isLoading, isSearchPending, isError]);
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
    earn("filter");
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
    if (!isAdvancedOpen) earn("filter");
    resultsRef.current?.focus({ preventScroll: true });
    resultsRef.current?.scrollIntoView({ block: "start" });
  };
  return (
    <>
      <section className="qt-frame conversation" aria-labelledby="room-title">
        <div className="conversation-top">
          <div className="conversation-title">
            <h1 id="room-title">
              <span>{t("studio.library.title")}</span>{" "}
              {t("studio.library.emphasis")}
            </h1>
            <p>{t("studio.library.body")}</p>
          </div>
          <div className="conversation-tools">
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
            <Link
              to="/today"
              className="daily-shortcut"
              aria-label={t("quoti.today")}
              title={t("quoti.today")}
            >
              <TherapyIcon name="daily" size={27} />
            </Link>
          </div>
        </div>
        <div className="conversation-scene">
          <StudioArtwork
            scene="room"
            priority
            className="studio-library-art"
            sizes="(max-width: 680px) 92vw, (max-width: 1040px) 45vw, (max-width: 1440px) 39vw, 600px"
          />
          <div className="conversation-prompt">
            <p className="conversation-timing">
              <Icon name="clock" size={17} />
              {t("room.response")}
            </p>
            <blockquote>
              {t("room.quote", { line: t("sample.cue") })}
            </blockquote>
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
                <TherapyIcon name="room" size={24} />
                <span className="qt-wide-label">{t("rehearsal3d.entry")}</span>
                <span className="qt-short-label">{t("quoti.threeShort")}</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
      <div className="qt-frame qt-library">
        {browsing && (
          <div className="room-choices">
            <PracticeStart
              tasks={isSearchPending || isError ? [] : data}
              browsing={browsing}
              libraryReturnTo={libraryReturnTo}
            />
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
          </div>
        )}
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
            <div className="catalogue-toolbar">
              <ActiveFilterChips
                resultsSummary={resultsSummary}
                filters={searchState}
                onRemoveFilter={handleRemoveFilter}
                onClearAll={handleClearAll}
              />
              <CatalogueView {...layout} />
            </div>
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
          <div
            id="exercise-results"
            className="qt-exercises"
            data-view={layout.view}
            aria-busy={isSearchPending}
          >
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
                <ExerciseResult
                  key={task.id}
                  task={task}
                  controls={controls}
                  libraryReturnTo={libraryReturnTo}
                  view={layout.view}
                  returnRef={task.id === returnId ? returnedLink : undefined}
                />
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
