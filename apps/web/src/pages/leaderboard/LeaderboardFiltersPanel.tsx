import { Icon } from "../../components/quoti/Icon";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

type LeaderboardFiltersPanelProps = {
  availableTags: string[];
  availableSkillDomains: string[];
  availableLanguages: string[];
  selectedTags: string[];
  selectedSkillDomain: string | null;
  selectedLanguage: string | null;
  limit: number;
  defaultLimit: number;
  onToggleTag: (tag: string) => void;
  onClearTags: () => void;
  onSkillDomainChange: (value: string | null) => void;
  onLanguageChange: (value: string | null) => void;
  onLimitChange: (value: number) => void;
  onClearAll: () => void;
};

export const LeaderboardFiltersPanel = ({
  availableTags,
  availableSkillDomains,
  availableLanguages,
  selectedTags,
  selectedSkillDomain,
  selectedLanguage,
  limit,
  defaultLimit,
  onToggleTag,
  onClearTags,
  onSkillDomainChange,
  onLanguageChange,
  onLimitChange,
  onClearAll,
}: LeaderboardFiltersPanelProps) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [tagQuery, setTagQuery] = useState("");
  const panelId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const search = tagQuery.trim().toLowerCase();
  const tags = Array.from(new Set([...availableTags, ...selectedTags])).filter(
    (tag) =>
      !search ||
      selectedTags.includes(tag) ||
      tag.toLowerCase().includes(search),
  );
  const active = [
    selectedSkillDomain,
    selectedLanguage?.toUpperCase(),
    ...selectedTags,
    limit === defaultLimit
      ? null
      : t("leaderboard.filters.top", { count: limit }),
  ].filter(Boolean);

  return (
    <section
      className="rank-filters"
      aria-label={t("leaderboard.filters.title")}
    >
      <div className="rank-controls">
        <button
          className="studio-secondary"
          ref={trigger}
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={() => setIsOpen((value) => !value)}
        >
          <Icon name="settings" size={19} />
          {t("leaderboard.filters.title")}
          <Icon name="chevron" size={16} />
        </button>
        <p>
          {active.length
            ? active.join(" · ")
            : t("leaderboard.filters.subtitle")}
        </p>
        {active.length > 0 && (
          <button
            type="button"
            className="rank-clear"
            onClick={() => {
              setTagQuery("");
              onClearAll();
              trigger.current?.focus();
            }}
          >
            {t("leaderboard.filters.clear")}
          </button>
        )}
      </div>

      <div
        id={panelId}
        hidden={!isOpen}
        className="rank-options"
        onKeyDown={(event) => {
          if (
            event.key !== "Escape" ||
            event.defaultPrevented ||
            event.nativeEvent.isComposing
          )
            return;
          if (event.target === searchInput.current && tagQuery) return;
          setIsOpen(false);
          trigger.current?.focus();
        }}
      >
        <label>
          {t("leaderboard.filters.skillDomain")}
          <select
            value={selectedSkillDomain ?? ""}
            onChange={(event) =>
              onSkillDomainChange(event.target.value || null)
            }
          >
            <option value="">{t("leaderboard.filters.all")}</option>
            {Array.from(
              new Set([...availableSkillDomains, selectedSkillDomain]),
            ).map(
              (domain) =>
                domain && (
                  <option key={domain} value={domain}>
                    {domain}
                  </option>
                ),
            )}
          </select>
        </label>
        <label>
          {t("leaderboard.filters.language")}
          <select
            value={selectedLanguage ?? ""}
            onChange={(event) => onLanguageChange(event.target.value || null)}
          >
            <option value="">{t("leaderboard.filters.all")}</option>
            {Array.from(new Set([...availableLanguages, selectedLanguage])).map(
              (language) =>
                language && (
                  <option key={language} value={language}>
                    {language.toUpperCase()}
                  </option>
                ),
            )}
          </select>
        </label>
        <label>
          {t("leaderboard.filters.limit")}
          <select
            value={limit}
            onChange={(event) => onLimitChange(Number(event.target.value))}
          >
            {Array.from(new Set([10, 25, 50, 100, 200, limit]))
              .sort((a, b) => a - b)
              .map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
          </select>
        </label>
        <fieldset className="rank-tags">
          <legend>{t("leaderboard.filters.tags")}</legend>
          <div className="rank-search">
            <input
              type="search"
              ref={searchInput}
              aria-label={t("leaderboard.filters.searchTags")}
              placeholder={t("leaderboard.filters.searchTags")}
              value={tagQuery}
              onChange={(event) => setTagQuery(event.target.value)}
            />
            {selectedTags.length > 0 && (
              <button
                className="rank-clear"
                type="button"
                onClick={() => {
                  onClearTags();
                  searchInput.current?.focus();
                }}
              >
                {t("leaderboard.filters.clearTags")}
              </button>
            )}
          </div>
          <div className="rank-choices">
            {!tags.length && (
              <span role="status">{t("leaderboard.filters.noTags")}</span>
            )}
            {tags.map((tag) => {
              const selected = selectedTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onToggleTag(tag)}
                >
                  <Icon name={selected ? "check" : "plus"} size={16} />
                  {tag}
                </button>
              );
            })}
          </div>
        </fieldset>
      </div>
    </section>
  );
};
