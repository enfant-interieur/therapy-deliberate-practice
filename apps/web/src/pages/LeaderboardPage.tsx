import { IllustratedHeading } from "../components/quoti/IllustratedHeading";
import { catalogueQuery } from "../practice/catalogue";
import "./leaderboard/Leaderboard.css";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useGetLeaderboardQuery, useGetTasksQuery } from "../store/api";
import { LeaderboardFiltersPanel } from "./leaderboard/LeaderboardFiltersPanel";
import { LeaderboardTable } from "./leaderboard/LeaderboardTable";
import { useLeaderboardFilters } from "./leaderboard/useLeaderboardFilters";
import { formatDateTime } from "../utils/scoreFormatters";

export const LeaderboardPage = () => {
  const { t, i18n } = useTranslation();
  const {
    filters,
    toggleTag,
    clearTags,
    clearAll,
    setSkillDomain,
    setLanguage,
    setLimit,
    defaultLimit,
  } = useLeaderboardFilters();

  const { data: tasks = [] } = useGetTasksQuery(catalogueQuery);

  const { availableTags, availableSkillDomains, availableLanguages } =
    useMemo(() => {
      const tagSet = new Set<string>();
      const skillDomains = new Set<string>();
      const languages = new Set<string>();
      tasks.forEach((task) => {
        task.tags.forEach((tag) => tagSet.add(tag));
        if (task.skill_domain) {
          skillDomains.add(task.skill_domain);
        }
        if (task.language) {
          languages.add(task.language);
        }
      });
      return {
        availableTags: Array.from(tagSet).sort((a, b) => a.localeCompare(b)),
        availableSkillDomains: Array.from(skillDomains).sort((a, b) =>
          a.localeCompare(b),
        ),
        availableLanguages: Array.from(languages).sort((a, b) =>
          a.localeCompare(b),
        ),
      };
    }, [tasks]);

  const leaderboardQuery = useMemo(
    () => ({
      tags: filters.tags,
      skill_domain: filters.skillDomain,
      language: filters.language,
      limit: filters.limit,
    }),
    [filters],
  );

  const {
    currentData: leaderboardData,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useGetLeaderboardQuery(leaderboardQuery);
  const generatedAt = leaderboardData?.generated_at ?? null;

  return (
    <div className="qt-leaderboard">
      <IllustratedHeading
        scene="bridge"
        eyebrow={t("leaderboard.status")}
        title={t("leaderboard.title")}
        summary={t("leaderboard.subtitle")}
      >
        {generatedAt && (
          <p className="mt-3">
            {t("leaderboard.updated", {
              time: formatDateTime(generatedAt, i18n.resolvedLanguage ?? "en"),
            })}
          </p>
        )}
      </IllustratedHeading>

      <LeaderboardFiltersPanel
        availableTags={availableTags}
        availableSkillDomains={availableSkillDomains}
        availableLanguages={availableLanguages}
        selectedTags={filters.tags}
        selectedSkillDomain={filters.skillDomain}
        selectedLanguage={filters.language}
        limit={filters.limit}
        defaultLimit={defaultLimit}
        onToggleTag={toggleTag}
        onClearTags={clearTags}
        onSkillDomainChange={setSkillDomain}
        onLanguageChange={setLanguage}
        onLimitChange={setLimit}
        onClearAll={clearAll}
      />

      <LeaderboardTable
        entries={leaderboardData?.entries ?? []}
        isLoading={isLoading || (isFetching && !leaderboardData)}
        isFetching={isFetching}
        isError={isError}
        onRetry={() => void refetch()}
        locale={i18n.resolvedLanguage ?? "en"}
      />
    </div>
  );
};
