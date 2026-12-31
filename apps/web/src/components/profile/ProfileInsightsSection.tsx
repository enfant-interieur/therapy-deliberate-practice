import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ProfileInsights } from "../../store/api";
import { WeeklyScores, DifficultyChart, SkillBars } from "./ProgressCharts";
import "./ProfileInsights.css";

type Props = {
  insights?: ProfileInsights;
  shared?: boolean;
  loading?: boolean;
  failed?: boolean;
  retry?: () => void;
};

const Summary = ({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) => (
  <div>
    <dt>{label}</dt>
    <dd>{value}</dd>
    <dd>{detail}</dd>
  </div>
);

const Panel = ({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) => (
  <section className="insight-panel">
    <h3>{title}</h3>
    {subtitle && <p>{subtitle}</p>}
    {children}
  </section>
);

export function ProfileInsightsSection({
  insights,
  shared = false,
  loading,
  failed,
  retry,
}: Props) {
  const { t, i18n } = useTranslation();
  const scope = shared ? "publicProfile.insights." : "profile.insights.";
  const number = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 1,
  });
  const score = new Intl.NumberFormat(i18n.language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  });
  const summary = insights?.practice_summary;
  const practiced = Boolean(summary?.total_attempts);
  const showGames =
    !shared && Boolean(insights?.minigame_summary?.sessions_hosted);
  return (
    <section id="progress" tabIndex={-1} className="profile-insights">
      <header>
        <div>
          <h2>{t(scope + "title")}</h2>
          <p>{t(scope + "subtitle")}</p>
        </div>
        <img
          src="/quoti/art/bridge.webp"
          alt=""
          loading="lazy"
          width="126"
          height="86"
        />
      </header>
      {loading ? (
        <p role="status">{t("profile.loading")}</p>
      ) : failed ? (
        <div className="qt-notice" role="alert">
          <p>{t("plan.historyFailed")}</p>
          {retry && (
            <button type="button" className="studio-secondary" onClick={retry}>
              {t("history.retry")}
            </button>
          )}
        </div>
      ) : (
        <>
          {!practiced && (
            <p className="studio-guidance">{t(scope + "empty")}</p>
          )}
          {practiced && summary && insights && (
            <>
              <dl className="progress-summary">
                <Summary
                  label={t(scope + "summary.averageScore")}
                  value={score.format(summary.average_attempt_score) + " / 4"}
                  detail={t(scope + "summary.averageScoreHelper")}
                />
                <Summary
                  label={t(scope + "summary.practiceMinutes")}
                  value={number.format(summary.total_minutes)}
                  detail={t(scope + "summary.practiceMinutesHelper")}
                />
                <Summary
                  label={t(scope + "summary.sessions")}
                  value={number.format(summary.sessions)}
                  detail={t(scope + "summary.sessionsHelper", {
                    count: summary.total_attempts,
                  })}
                />
                <Summary
                  label={t(scope + "summary.streak")}
                  value={t(scope + "summary.streakValue", {
                    days: summary.current_streak_days,
                    count: summary.current_streak_days,
                  })}
                  detail={t(scope + "summary.streakHelper", {
                    days: summary.best_streak_days,
                    count: summary.best_streak_days,
                  })}
                />
              </dl>
              <div className="progress-panels">
                <Panel
                  title={t(scope + "timeline.title")}
                  subtitle={t(scope + "timeline.subtitle")}
                >
                  <WeeklyScores points={insights.score_trend} shared={shared} />
                </Panel>
                <Panel
                  title={t(scope + "difficulty.title")}
                  subtitle={t(scope + "difficulty.subtitle")}
                >
                  <DifficultyChart
                    rows={insights.difficulty_mix}
                    shared={shared}
                  />
                </Panel>
                <Panel
                  title={t(scope + "skill.title")}
                  subtitle={t(scope + "skill.subtitle")}
                >
                  <SkillBars
                    rows={insights.skill_domain_breakdown}
                    shared={shared}
                    kind="skill"
                  />
                </Panel>
                <Panel
                  title={t(scope + "tags.title")}
                  subtitle={t(scope + "tags.subtitle")}
                >
                  <SkillBars
                    rows={insights.tag_breakdown.slice(0, 8)}
                    shared={shared}
                    kind="tags"
                  />
                </Panel>
              </div>
            </>
          )}
          {!shared && insights && (practiced || showGames) && (
            <PrivateActivity insights={insights} />
          )}
          {(practiced || showGames) && <small>{t(scope + "window")}</small>}
        </>
      )}
    </section>
  );
}

function PrivateActivity({ insights }: { insights: ProfileInsights }) {
  const { t, i18n } = useTranslation();
  const number = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 1,
  });
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" });
  const { practice_summary: summary, minigame_summary: games } = insights;
  const days = (value: number) =>
    t("profile.insights.summary.streakValue", { days: value, count: value });
  return (
    <div className="progress-panels">
      <Panel title={t("profile.insights.practiceCard.title")}>
        <dl className="progress-facts">
          <div>
            <dt>{t("profile.insights.practiceCard.totalAttempts")}</dt>
            <dd>{number.format(summary.total_attempts)}</dd>
          </div>
          <div>
            <dt>{t("profile.insights.practiceCard.averageSession")}</dt>
            <dd>{number.format(summary.average_session_minutes)} min</dd>
          </div>
          <div>
            <dt>{t("profile.insights.practiceCard.currentStreak")}</dt>
            <dd>{days(summary.current_streak_days)}</dd>
          </div>
          <div>
            <dt>{t("profile.insights.practiceCard.bestStreak")}</dt>
            <dd>{days(summary.best_streak_days)}</dd>
          </div>
        </dl>
      </Panel>
      <Panel title={t("profile.insights.minigame.title")}>
        <dl className="progress-facts">
          <div>
            <dt>{t("profile.insights.minigame.sessionsHosted")}</dt>
            <dd>{number.format(games.sessions_hosted)}</dd>
          </div>
          <div>
            <dt>{t("profile.insights.minigame.roundsCompleted")}</dt>
            <dd>{number.format(games.completed_rounds)}</dd>
          </div>
          <div>
            <dt>{t("profile.insights.minigame.players")}</dt>
            <dd>{number.format(games.players_hosted)}</dd>
          </div>
          <div>
            <dt>{t("profile.insights.minigame.avgRounds")}</dt>
            <dd>{number.format(games.average_rounds_per_session)}</dd>
          </div>
        </dl>
        {games.recent_sessions.length ? (
          <details className="recent-games">
            <summary>{t("profile.insights.minigame.recentTitle")}</summary>
            {games.recent_sessions.map((session) => (
              <div key={session.session_id}>
                <strong>{date.format(session.started_at)}</strong>
                <p>
                  {t("profile.insights.minigame.recentMeta", {
                    rounds: session.rounds,
                    players: session.players,
                    minutes: session.duration_minutes,
                  })}
                </p>
              </div>
            ))}
          </details>
        ) : (
          <p>{t("profile.insights.minigameEmpty")}</p>
        )}
      </Panel>
    </div>
  );
}
