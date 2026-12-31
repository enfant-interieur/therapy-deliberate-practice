import { IllustratedHeading } from "../quoti/IllustratedHeading";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { PORTRAIT_COUNT } from "@deliberate/shared";
import { usePlan, type PlanControls } from "../../practice/usePlan";
import { useAccessibleDialog } from "../../hooks/useAccessibleDialog";
import { Icon } from "../quoti/Icon";
import { Portrait } from "../quoti/Portrait";
import { PlanNotice } from "../quoti/PlanActions";
import "./PortraitPicker.css";

export function PortraitPicker({
  current,
  name,
}: {
  current?: number | null;
  name: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const controls = usePlan();
  const portrait = controls.plan ? controls.plan.portrait : current;
  return (
    <>
      <IllustratedHeading
        scene="tree"
        eyebrow={t("profile.tagline")}
        title={name || t("profile.title")}
        summary={t("profile.subtitle")}
        portrait={
          <div className="portrait-preview">
            <Portrait id={portrait} size={116} />
          </div>
        }
      >
        <div className="portrait-actions">
          <button
            className="studio-secondary"
            type="button"
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
            disabled={!controls.plan || controls.pending}
          >
            {t("portraits.open")}
          </button>
          <a href="#progress">
            {t("profile.toProgress")}
            <Icon name="down" size={16} />
          </a>
        </div>
      </IllustratedHeading>
      {!open && <PlanNotice controls={controls} />}
      {open && <Picker controls={controls} close={() => setOpen(false)} />}
    </>
  );
}

function Picker({
  controls,
  close,
}: {
  controls: PlanControls;
  close: () => void;
}) {
  const { t } = useTranslation();
  const { dialogRef, titleId } = useAccessibleDialog<HTMLDialogElement>(
    true,
    close,
  );
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, [dialogRef]);
  const [selected, setSelected] = useState(controls.plan?.portrait ?? null);
  const save = async () => {
    if (await controls.change({ portrait: selected })) close();
  };
  return (
    <dialog
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      ref={dialogRef}
      className="qt-picker-dialog"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <header>
        <h2 id={titleId}>{t("portraits.open")}</h2>
        <button
          type="button"
          className="qt-icon-button"
          aria-label={t("portraits.close")}
          onClick={close}
        >
          <Icon name="close" />
        </button>
      </header>
      <div className="portrait-scroll">
        <p>{t("portraits.note")}</p>
        <fieldset>
          <legend className="sr-only">{t("portraits.title")}</legend>
          <div className="portrait-grid">
            {Array.from({ length: PORTRAIT_COUNT }, (_, id) => (
              <label key={id}>
                <input
                  type="radio"
                  name="portrait"
                  value={id}
                  checked={selected === id}
                  onChange={() => setSelected(id)}
                  aria-label={t("portraits.options." + id)}
                  data-dialog-autofocus={selected === id || undefined}
                />
                <Portrait id={id} size={80} />
                {selected === id && (
                  <span>
                    <Icon name="check" size={14} />
                  </span>
                )}
              </label>
            ))}
          </div>
          <label className="portrait-remove">
            <input
              type="radio"
              name="portrait"
              value=""
              checked={selected === null}
              onChange={() => setSelected(null)}
            />
            {t("portraits.none")}
          </label>
        </fieldset>
      </div>
      <PlanNotice controls={controls} />
      <footer>
        <button type="button" className="studio-secondary" onClick={close}>
          {t("plan.cancel")}
        </button>
        <button
          type="button"
          className="studio-primary"
          onClick={() => void save()}
          disabled={
            controls.pending ||
            !controls.plan ||
            selected === controls.plan.portrait
          }
        >
          {t("portraits.confirm")}
        </button>
      </footer>
    </dialog>
  );
}
