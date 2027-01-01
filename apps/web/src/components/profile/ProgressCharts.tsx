import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../quoti/Icon";
import type {
  ScoreTrendPoint,
  DifficultyMixEntry,
  BreakdownEntry,
} from "../../store/api";

type StatProps = { shared: boolean };
const scale = (score: number) => Math.max(0, Math.min(100, score * 25));
const palette = [
  "var(--studio-accent)",
  "var(--chart-teal)",
  "var(--chart-ochre)",
  "var(--chart-coral)",
  "var(--chart-blue)",
];

export function WeeklyScores({
  points,
  shared,
}: StatProps & { points: ScoreTrendPoint[] }) {
  const { t, i18n } = useTranslation();
  const group = useId();
  const [selection, setSelection] = useState<number>();
  const [hover, setHover] = useState<number>();
  const scope = (shared ? "publicProfile" : "profile") + ".insights.timeline.";
  if (!points.length) return <p>{t(scope + "empty")}</p>;
  const locale = i18n.resolvedLanguage ?? i18n.language;
  // The service reports weeks starting on Monday at 00:00 UTC. Local date
  // formatting in the Americas would otherwise label these periods Sunday.
  const date = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const number = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 2,
    minimumFractionDigits: 1,
  });
  const scores = points.map((point, i) => ({
    start: point.period_start,
    date: date.format(point.period_start),
    x: ((i + 0.5) / points.length) * 100,
    y: 100 - scale(point.average_score),
    score: number.format(point.average_score) + " / 4",
    attempts: t(scope + "tooltip", { count: point.attempts }),
  }));
  const checked =
    scores.find((p) => p.start === selection) ?? scores[scores.length - 1];
  const current = scores.find((p) => p.start === hover) ?? checked;
  const index = scores.indexOf(checked);
  const step = (offset: number) => {
    const week = scores[index + offset];
    if (!week) return;
    setHover(undefined);
    setSelection(week.start);
  };
  return (
    <div className="progress-trend">
      <div className="trend-caption" aria-hidden="true">
        <div>
          <strong>{current.date}</strong>
          <p>{current.attempts}</p>
        </div>
        <strong>{current.score}</strong>
      </div>
      <div className="trend-plot">
        <span className="trend-axis" aria-hidden="true">
          {[4, 3, 2, 1, 0].map((n) => (
            <span key={n}>{n}</span>
          ))}
        </span>
        <div
          className="trend-chart"
          role="radiogroup"
          aria-label={t("insights.selectWeek")}
          onPointerLeave={() => setHover(undefined)}
        >
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {[0, 25, 50, 75, 100].map((y) => (
              <line
                key={y}
                x1="0"
                x2="100"
                y1={y}
                y2={y}
                stroke="var(--studio-line)"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {scores.slice(1).map((p, i) => (
              <line
                key={p.start}
                x1={scores[i].x}
                x2={p.x}
                y1={scores[i].y}
                y2={p.y}
                stroke="var(--studio-accent)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray={
                  p.start > points[i].period_end ? "4 5" : undefined
                }
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          {scores.map((point) => (
            <label
              key={point.start}
              data-active={point === current}
              onPointerMove={(event) => {
                // Focus and scroll can move a point under a stationary mouse.
                // Keep the keyboard selection visible until the pointer moves.
                if (
                  event.pointerType === "mouse" &&
                  (event.movementX || event.movementY)
                )
                  setHover(point.start);
              }}
            >
              <input
                type="radio"
                checked={checked === point}
                name={group}
                value={point.start}
                aria-label={[point.date, point.score, point.attempts].join(
                  ", ",
                )}
                onFocus={() => setHover(undefined)}
                onChange={() => {
                  setSelection(point.start);
                  setHover(undefined);
                }}
              />
              <span style={{ top: point.y + "%" }} />
            </label>
          ))}
        </div>
      </div>
      <div className="trend-dates" aria-hidden="true">
        <span>{scores[0].date}</span>
        {points.length > 1 && <span>{scores[scores.length - 1].date}</span>}
      </div>
      {scores.length > 1 && (
        <div className="trend-stepper">
          <button
            type="button"
            aria-label={t("insights.previousWeek")}
            aria-disabled={!index}
            onClick={() => step(-1)}
          >
            <Icon name="arrow" size={18} />
          </button>
          <span role="status" aria-atomic="true">
            {t("insights.weekOf", { index: index + 1, total: scores.length })}
            <span className="sr-only">
              {[checked.date, checked.score, checked.attempts].join(", ")}
            </span>
          </span>
          <button
            type="button"
            aria-label={t("insights.nextWeek")}
            aria-disabled={index === scores.length - 1}
            onClick={() => step(1)}
          >
            <Icon name="arrow" size={18} />
          </button>
        </div>
      )}
      <small>{t("insights.weekHint")}</small>
    </div>
  );
}

export function DifficultyChart({
  rows,
  shared,
}: StatProps & { rows: DifficultyMixEntry[] }) {
  const { t, i18n } = useTranslation();
  const scope =
    (shared ? "publicProfile" : "profile") + ".insights.difficulty.";
  const total = rows.reduce((sum, row) => sum + row.attempts, 0);
  if (!total) return <p>{t(scope + "empty")}</p>;
  const percent = new Intl.NumberFormat(i18n.language, {
    style: "percent",
    maximumFractionDigits: 1,
  });
  const decimal = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 2,
  });
  let position = 0;
  const segments = rows.map((row, index) => {
    const start = position,
      portion = row.attempts / total;
    position += portion;
    const color = palette[index % palette.length];
    return {
      ...row,
      color,
      share: percent.format(portion),
      arc: color + " " + start * 100 + "% " + position * 100 + "%",
    };
  });
  return (
    <div className="difficulty-figure">
      <div
        aria-hidden="true"
        className="difficulty-ring"
        style={{
          background:
            "conic-gradient(" + segments.map((s) => s.arc).join(",") + ")",
        }}
      >
        <strong>{total.toLocaleString(i18n.language)}</strong>
      </div>
      <ul className="difficulty-list">
        {segments.map((row) => (
          <li key={row.difficulty}>
            <span style={{ background: row.color }} aria-hidden="true" />
            <div>
              <strong>
                {t(scope + "sliceLabel", { level: row.difficulty })}
              </strong>
              <small>
                {t(scope + "tooltip", {
                  score: decimal.format(row.average_score),
                  count: row.attempts,
                })}
              </small>
            </div>
            <strong>{row.share}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SkillBars({
  rows,
  shared,
  kind,
}: StatProps & { rows: BreakdownEntry[]; kind: "skill" | "tags" }) {
  const { t, i18n } = useTranslation();
  const scope =
    (shared ? "publicProfile" : "profile") + ".insights." + kind + ".";
  const format = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 2,
  });
  if (!rows.length) return <p>{t(scope + "empty")}</p>;
  return (
    <ul className="skill-bars" data-kind={kind}>
      {rows.map((row) => (
        <li key={row.label}>
          <div>
            <strong>{row.label}</strong>
            <span>
              {t(scope + "tooltip", {
                count: row.attempts,
                score: format.format(row.average_score),
              })}
            </span>
          </div>
          <div className="score-track" aria-hidden="true">
            <div style={{ width: scale(row.average_score) + "%" }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
