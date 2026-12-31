import { Portrait } from "../../components/quoti/Portrait";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { LeaderboardEntry } from "../../store/api";
import {
  formatDateTime,
  formatRelativeTime,
} from "../../utils/scoreFormatters";

type LeaderboardTableProps = {
  entries: LeaderboardEntry[];
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  onRetry: () => void;
  locale: string;
};

export const LeaderboardTable = ({
  entries,
  isLoading,
  isFetching,
  isError,
  onRetry,
  locale,
}: LeaderboardTableProps) => {
  const { t } = useTranslation();

  if (isLoading) {
    return (
      <section className="rank-status" role="status" aria-busy="true">
        <p>{t("leaderboard.loading")}</p>
        {[1, 2, 3].map((row) => (
          <div aria-hidden="true" className="rank-placeholder" key={row} />
        ))}
      </section>
    );
  }

  if (isError) {
    return (
      <section
        className="rounded-3xl border border-rose-400/30 bg-rose-500/10 p-6"
        role="alert"
      >
        <p className="text-lg font-semibold text-rose-100">
          {t("leaderboard.error")}
        </p>
        <p className="mt-2 text-sm text-rose-100/80">
          {t("leaderboard.errorHint")}
        </p>
        <button
          type="button"
          className="mt-4 rounded-full border border-rose-200/40 px-4 py-2 text-sm font-semibold text-rose-100 transition hover:border-rose-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-300 disabled:cursor-wait disabled:opacity-60"
          onClick={onRetry}
          disabled={isFetching}
        >
          {isFetching ? t("leaderboard.retrying") : t("leaderboard.retry")}
        </button>
      </section>
    );
  }

  if (entries.length === 0) {
    return (
      <section className="rank-status" role="status">
        <h2>{t("leaderboard.empty")}</h2>
        <p>{t("leaderboard.emptyHint")}</p>
      </section>
    );
  }

  const scores = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const ranks = new Map<number, number>();
  entries.forEach(({ score }, index) => {
    if (!ranks.has(score)) ranks.set(score, index + 1);
  });
  return (
    <div className="rank-results">
      <table className="rank-table" aria-label={t("leaderboard.title")}>
        <thead>
          <tr>
            <th scope="col">{t("leaderboard.table.rank")}</th>
            <th scope="col">{t("leaderboard.table.player")}</th>
            <th scope="col">{t("leaderboard.table.score")}</th>
            <th scope="col">{t("leaderboard.table.played")}</th>
            <th scope="col">{t("leaderboard.table.lastActive")}</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.user_id}>
              <td className="rank-place">
                <span data-place={ranks.get(entry.score)}>
                  {ranks.get(entry.score)}
                </span>
              </td>
              <th scope="row">
                <Link to={`/profiles/${encodeURIComponent(entry.user_id)}`}>
                  <span className="rank-portrait">
                    <Portrait size={44} id={entry.portrait} />
                  </span>
                  {entry.display_name}
                </Link>
              </th>
              <td className="rank-score">
                <span className="rank-label" aria-hidden="true">
                  {t("leaderboard.table.score")}
                </span>
                {scores.format(entry.score)}
              </td>
              <td>
                <span className="rank-label" aria-hidden="true">
                  {t("leaderboard.table.played")}
                </span>
                {entry.played}
              </td>
              <td title={formatDateTime(entry.last_active_at, locale)}>
                <span className="rank-label" aria-hidden="true">
                  {t("leaderboard.table.lastActive")}
                </span>
                {formatRelativeTime(entry.last_active_at, locale)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
