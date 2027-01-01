import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  activityNames,
  companionLevels,
  levelThreshold,
  practiceActivities,
  practiceLevel,
  practicePoints,
  responseXp,
  newExerciseXp,
  type PracticeProgress,
} from "@deliberate/shared";
import { useAccessibleDialog } from "../hooks/useAccessibleDialog";
import { Icon } from "../components/quoti/Icon";
import type { ProgressState } from "./useProgress";
import { companionAsset, pinAsset, trophies } from "./trophies";
import "./ProgressDialog.css";

function Collection({ data }: { data: PracticeProgress }) {
  const { t } = useTranslation();
  const pins = trophies(data);
  const [choice, setChoice] = useState<string>();
  const active =
    pins.find((pin) => pin.id === choice) ??
    pins.find((pin) => !pin.unlocked) ??
    pins.at(-1)!;
  const ready = pins.filter((pin) => pin.unlocked).length;
  return (
    <section className="xp-collection" aria-label={t("progress.pinsTitle")}>
      <div className="xp-detail" aria-live="polite" aria-atomic="true">
        <img width="72" height="72" src={pinAsset(active.id)} alt="" />
        <div>
          <small>
            {active.unlocked ? t("progress.earned") : t("progress.how")}
          </small>
          <h3>{t("progress.pins." + active.id + ".name")}</h3>
          <p>{t("progress.pins." + active.id + ".detail")}</p>
        </div>
        {active.unlocked ? (
          <span className="xp-done">
            <Icon name="check" size={20} />
          </span>
        ) : (
          <b>
            {active.count} / {active.target}
          </b>
        )}
      </div>
      <div className="xp-collection-title">
        <h3>{t("progress.collection")}</h3>
        <b>
          {ready} / {pins.length}
        </b>
      </div>
      <div className="xp-pins">
        {pins.map((pin) => {
          const title = t("progress.pins." + pin.id + ".name");
          return (
            <button
              key={pin.id}
              type="button"
              aria-label={
                title +
                ", " +
                (pin.unlocked ? t("progress.earned") : t("progress.locked"))
              }
              aria-pressed={active.id === pin.id}
              title={title}
              data-unlocked={pin.unlocked}
              onClick={() => setChoice(pin.id)}
            >
              <img width="66" height="66" src={pinAsset(pin.id)} alt="" />
              {pin.unlocked ? (
                <span className="xp-done">
                  <Icon name="check" size={13} />
                </span>
              ) : (
                <span className="xp-lock" aria-hidden="true">
                  <svg
                    viewBox="0 0 18 20"
                    width="12"
                    height="14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  >
                    <rect x="3" y="8" width="12" height="10" rx="3" />
                    <path d="M5 8V6a4 4 0 0 1 8 0v2M9 12v2" />
                  </svg>
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Companion({
  xp,
  preview,
  setPreview,
}: {
  xp: number;
  preview: number;
  setPreview: (look: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const { stage } = practiceLevel(xp);
  const threshold = companionLevels[preview - 1];
  const left = levelThreshold(threshold) - xp;
  return (
    <section className="xp-companion">
      <header>
        <img
          src={companionAsset(preview)}
          width="120"
          height="120"
          alt={t("progress.mica")}
        />
        <div>
          <small>{t("progress.level", { level: threshold })}</small>
          <h3>{t("progress.looks." + preview)}</h3>
          <p>
            {left > 0
              ? t("progress.until", {
                  xp: left.toLocaleString(i18n.resolvedLanguage),
                })
              : stage === preview
                ? t("progress.wearing")
                : t("progress.earned")}
          </p>
        </div>
      </header>
      <div className="xp-looks">
        {companionLevels.map((level, index) => (
          <button
            key={level}
            type="button"
            aria-pressed={preview === index + 1}
            onClick={() => setPreview(index + 1)}
          >
            <img
              width="76"
              height="76"
              src={companionAsset(index + 1)}
              alt={t("progress.looks." + (index + 1))}
            />
            <span>
              {stage >= index + 1 && <Icon name="check" size={14} />}
              {t("progress.short", { level })}
            </span>
          </button>
        ))}
      </div>
      <p>{t("progress.companionHint")}</p>
    </section>
  );
}

function PointsGuide({ data }: { data: PracticeProgress }) {
  const { t } = useTranslation();
  return (
    <section className="xp-explain">
      <h3>{t("progress.guideTitle")}</h3>
      <p>{t("progress.guideNote")}</p>
      <ol>
        <li>
          <span>{t("progress.response")}</span>
          <b>{t("progress.gained", { xp: responseXp })}</b>
        </li>
        <li>
          <span>{t("progress.exerciseBonus")}</span>
          <b>{t("progress.gained", { xp: newExerciseXp })}</b>
        </li>
      </ol>
      <h3>{t("progress.dailyTitle")}</h3>
      <p>{t("progress.dailyHint")}</p>
      <ol>
        {activityNames.map((key) => (
          <li key={key}>
            <span>{t("progress.activity." + key)}</span>
            <small>
              {data.today[key] ?? 0} / {practiceActivities[key].limit}
            </small>
            <b>{t("progress.gained", { xp: practiceActivities[key].xp })}</b>
          </li>
        ))}
      </ol>
    </section>
  );
}

const tabs = ["pinsTitle", "mica", "guide"] as const;
export function ProgressDialog({
  progress,
  close,
}: {
  progress: ProgressState;
  close: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { dialogRef, titleId } = useAccessibleDialog<HTMLDialogElement>(
    true,
    close,
  );
  const [tab, setTab] = useState<(typeof tabs)[number]>("pinsTitle");
  const { data, visitor, failed, reload } = progress;
  const { xp, stage, level, current, span, left } = practiceLevel(
    data ? practicePoints(data) : 0,
  );
  const next = companionLevels[stage];
  const [preview, setPreview] = useState<number>();
  useEffect(() => {
    const dialog = dialogRef.current;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    dialog?.showModal();
    return () => {
      dialog?.close();
      document.body.style.overflow = overflow;
    };
  }, [dialogRef]);
  return (
    <dialog
      ref={dialogRef}
      className="xp-panel"
      aria-modal="true"
      role="dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        )
          close();
      }}
    >
      <div className="xp-panel-title">
        <h2 id={titleId}>{t("progress.title")}</h2>
        <button
          type="button"
          className="qt-icon-button"
          data-dialog-autofocus=""
          aria-label={t("progress.close")}
          onClick={close}
        >
          <Icon name="close" />
        </button>
      </div>
      <div className="xp-body">
        {failed && (
          <div className="xp-problem" role="alert">
            <p>{t("progress.failed")}</p>
            <button type="button" className="studio-secondary" onClick={reload}>
              {t("progress.retry")}
            </button>
          </div>
        )}
        {!failed && !data && <p role="status">{t("progress.loading")}</p>}
        {data && (
          <>
            <div className="xp-hero">
              <svg
                className="xp-scenery"
                viewBox="0 0 540 160"
                preserveAspectRatio="none"
                aria-hidden="true"
                focusable="false"
              >
                <path
                  fill="#524884"
                  d="M0 90Q63 34 185 108T452 94Q506 70 540 78V160H0Z"
                />
                <path
                  fill="#786094"
                  d="M0 87Q44 68 160 132T455 112Q504 91 540 114V160H0Z"
                />
                <path
                  fill="#b27a8c"
                  d="M0 92Q54 100 126 137T429 149Q514 123 540 134V160H0Z"
                />
                <path
                  fill="#ffce9b"
                  d="M21 40q0-9-9-10 9-1 9-10 1 9 10 10-9 1-10 10Zm106 15q1-7 8-8-7 0-8-8-1 8-8 8 7 1 8 8Zm264-36q0-5-6-6 6 0 6-6 1 6 6 6-5 1-6 6Z"
                />
              </svg>
              <img
                className="xp-companion-image"
                src={companionAsset(stage)}
                width="142"
                height="142"
                alt={t("progress.mica") + " · " + t("progress.looks." + stage)}
              />
              <div className="xp-level">
                <small>
                  {t("progress.total", {
                    xp: xp.toLocaleString(i18n.resolvedLanguage),
                  })}
                </small>
                <h3>{t("progress.level", { level })}</h3>
                <div
                  className="xp-track"
                  role="progressbar"
                  aria-label={t("progress.next")}
                  aria-valuemin={0}
                  aria-valuemax={span}
                  aria-valuenow={current}
                >
                  <span style={{ width: (100 * current) / span + "%" }} />
                </div>
                <p>{t("progress.nextLevel", { xp: left, level: level + 1 })}</p>
              </div>
            </div>
            <div className="xp-next">
              {next ? (
                <button
                  type="button"
                  onClick={() => {
                    setPreview(stage + 1);
                    setTab("mica");
                  }}
                >
                  <img
                    src={companionAsset(stage + 1)}
                    width="34"
                    height="34"
                    alt=""
                  />
                  <span>{t("progress.nextLook", { level: next })}</span>
                  <Icon name="arrow" size={15} />
                </button>
              ) : (
                <p>{t("progress.allLooks")}</p>
              )}
            </div>
            <div
              className="xp-tabs"
              role="group"
              aria-label={t("progress.title")}
            >
              {tabs.map((key) => (
                <button
                  type="button"
                  key={key}
                  aria-pressed={key === tab}
                  onClick={() => {
                    if (key !== "mica") setPreview(undefined);
                    setTab(key);
                  }}
                >
                  {t("progress." + key)}
                </button>
              ))}
            </div>
            {tab === "pinsTitle" ? (
              <Collection data={data} />
            ) : tab === "mica" ? (
              <Companion
                xp={xp}
                preview={preview ?? stage}
                setPreview={setPreview}
              />
            ) : (
              <PointsGuide data={data} />
            )}
            <p className="xp-scope">
              {t(visitor ? "progress.guest" : "progress.member")}
            </p>
          </>
        )}
      </div>
    </dialog>
  );
}
