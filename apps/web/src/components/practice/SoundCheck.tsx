import { useVisit } from "../../progress/activity";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAccessibleDialog } from "../../hooks/useAccessibleDialog";
import { checkAudio, type CheckState } from "./checkAudio";
import "./SoundCheck.css";

export function SoundCheck({
  onType,
  onClose,
}: {
  onType: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const active = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<CheckState>("idle");
  const [level, setLevel] = useState(0);
  useVisit("sound", status === "heard" || status === "played" || status === "quiet" ? "checked" : undefined);
  const testing = status === "asking" || status === "listening";
  const close = () => {
    active.current?.abort();
    onClose();
  };
  const { dialogRef, titleId } = useAccessibleDialog<HTMLDialogElement>(
    true,
    close,
  );
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    const hide = () => {
      active.current?.abort();
      onClose();
    };
    const visibility = () => {
      if (document.hidden) hide();
    };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", hide);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", hide);
      active.current?.abort();
      dialog?.close();
    };
  }, [dialogRef, onClose]);

  const test = (device: "speaker" | "microphone") => {
    active.current?.abort();
    setLevel(0);
    if (device === "microphone" && testing) {
      setStatus("idle");
      return;
    }
    active.current = new AbortController();
    checkAudio(device, active.current.signal, setStatus, setLevel);
  };
  return (
    <dialog
      ref={dialogRef}
      className="sound-check"
      aria-modal="true"
      role="dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <p className="studio-eyebrow">{t("soundCheck.private")}</p>
      <h2
        id={titleId}
        tabIndex={-1}
        data-dialog-autofocus
        className="studio-heading"
      >
        {t("soundCheck.title")}
      </h2>
      <p>{t("soundCheck.about")}</p>
      <div className="sound-check-actions">
        <button
          type="button"
          className="studio-secondary"
          disabled={testing || status === "playing"}
          onClick={() => test("speaker")}
        >
          {t("soundCheck.speaker")}
        </button>
        <button
          type="button"
          className="studio-secondary"
          disabled={status === "playing"}
          onClick={() => test("microphone")}
        >
          {t(testing ? "soundCheck.stop" : "soundCheck.microphone")}
        </button>
      </div>
      <div
        className="sound-check-meter"
        role="meter"
        aria-label={t("soundCheck.level")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={level}
      >
        <span style={{ width: level + "%" }} />
      </div>
      <p role="status" className="sound-check-state">
        {t("soundCheck." + status)}
      </p>
      <footer>
        <button type="button" className="studio-primary" onClick={close}>
          {t("soundCheck.done")}
        </button>
        <button
          type="button"
          className="sound-check-type"
          onClick={() => {
            close();
            onType();
          }}
        >
          {t("soundCheck.type")}
        </button>
      </footer>
    </dialog>
  );
}
