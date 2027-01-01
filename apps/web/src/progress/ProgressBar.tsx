import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { practiceLevel, practicePoints } from "@deliberate/shared";
import { companionAsset, pinAsset, trophies } from "./trophies";
import type { ProgressState } from "./useProgress";
import "./ProgressBar.css";

interface Props {
  progress: ProgressState;
  open: () => void;
  expanded: boolean;
  disabled: boolean;
}

export function ProgressBar({ progress, open, expanded, disabled }: Props) {
  const { t, i18n } = useTranslation();
  const { data, failed } = progress;
  const { xp, stage, level, current, span, left } = practiceLevel(
    data ? practicePoints(data) : 0,
  );
  const previous = useRef<typeof data>(undefined);
  const [reward, setReward] = useState<{
    points: number;
    levelUp: boolean;
    pin?: string;
  }>();
  useEffect(() => {
    const old = previous.current;
    previous.current = data;
    if (!old || !data || xp <= practicePoints(old)) return;
    const before = practiceLevel(practicePoints(old));
    const locked = trophies(old).filter((p) => !p.unlocked);
    const pin = trophies(data).find(
      (p) => p.unlocked && locked.some((oldPin) => oldPin.id === p.id),
    );
    setReward({
      points: xp - before.xp,
      levelUp: level > before.level,
      pin: pin?.id,
    });
  }, [data, xp, level]);
  useEffect(() => {
    if (!reward) return;
    const timer = window.setTimeout(() => setReward(undefined), 2600);
    return () => window.clearTimeout(timer);
  }, [reward]);

  const title = failed
    ? t("progress.failed")
    : data
      ? t("progress.summary", { level, xp, left })
      : t("progress.loading");
  const gained = reward ? t("progress.gained", { xp: reward.points }) : "";
  const levelTitle = t("progress.level", { level });
  return (
    <div className="practice-meter">
      <button
        className="xp-trigger"
        type="button"
        disabled={disabled}
        onClick={(event) => {
          event.currentTarget.focus();
          open();
        }}
        aria-haspopup="dialog"
        aria-expanded={expanded}
        aria-label={t("progress.title") + ". " + title}
        title={title}
        data-stage={stage}
        data-celebrating={Boolean(reward)}
      >
        <span className="xp-portrait" aria-hidden="true">
          <img
            key={stage}
            src={companionAsset(stage)}
            alt=""
            width="48"
            height="48"
          />
        </span>
        <span className="xp-label" aria-hidden="true">
          <b>
            <span>{levelTitle}</span>
            <strong data-level={failed ? "!" : data ? level : "…"}>
              {t("progress.short", { level })}
            </strong>
          </b>
          <span className="xp-amount">
            {failed
              ? "!"
              : data
                ? t("progress.points", {
                    xp: xp.toLocaleString(i18n.resolvedLanguage),
                  })
                : "…"}
          </span>
        </span>
        <span className="xp-track" aria-hidden="true">
          <span style={{ width: (100 * current) / span + "%" }} />
        </span>
        {reward && (
          <span className="xp-earned" key={xp} aria-hidden="true">
            {reward.pin && (
              <img width="26" height="26" src={pinAsset(reward.pin)} alt="" />
            )}
            <span>{reward.levelUp ? levelTitle : gained}</span>
          </span>
        )}
      </button>
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {reward &&
          [
            gained,
            reward.levelUp ? levelTitle : null,
            reward.pin
              ? t("progress.unlocked", {
                  name: t("progress.pins." + reward.pin + ".name"),
                })
              : null,
          ]
            .filter(Boolean)
            .join(". ")}
      </span>
    </div>
  );
}
