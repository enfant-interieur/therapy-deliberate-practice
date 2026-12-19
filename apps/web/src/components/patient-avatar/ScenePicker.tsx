import { useId } from "react";
import type { useBackdrop } from "./useBackdrop";
import { useTranslation } from "react-i18next";
import {
  environments,
  asSceneUrl,
  rememberEnvironment,
  useEnvironment,
} from "./environments";

export function MatchSiteColors() {
  const preference = useEnvironment();
  const { t } = useTranslation();
  if (!preference) return null;
  return (
    <label className="patient-match">
      <input
        type="checkbox"
        checked={preference.match}
        onChange={(event) =>
          rememberEnvironment(preference.id, event.currentTarget.checked)
        }
      />
      <span>{t("scene.match")}</span>
    </label>
  );
}

export function ScenePicker({
  backdrop,
  requested,
  loading,
  failed,
  dialogueFailed,
  choose,
}: ReturnType<typeof useBackdrop>) {
  const { t } = useTranslation();
  const group = useId();
  const pending = loading;
  return (
    <fieldset className="patient-scenes">
      <legend className="sr-only">{t("scene.location")}</legend>
      <div className="patient-locations">
        {environments.map((id) => (
          <label className="patient-location" key={id}>
            <input
              type="radio"
              name={group}
              value={id}
              checked={id === (failed ? backdrop?.id : requested)}
              onChange={() => choose(id)}
            />
            <span
              className="patient-location-image"
              style={{
                backgroundImage: "url(" + asSceneUrl(id, "small") + ")",
              }}
            >
              <svg
                width="16"
                height="16"
                aria-hidden="true"
                viewBox="0 0 16 16"
              >
                <path
                  d="m4 8 2.5 2.6L12 5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            {t("scene.places." + id)}
          </label>
        ))}
      </div>
      <div className="patient-scene-options">
        <MatchSiteColors />
        <span role="status">
          {pending
            ? t("scene.loading")
            : dialogueFailed
              ? t("scene.dialogueFailed")
              : failed
                ? t("scene.failed", { place: t("scene.places." + failed) })
                : ""}
        </span>
        {failed && (
          <button type="button" onClick={() => choose(failed)}>
            {t("scene.retry")}
          </button>
        )}
      </div>
    </fieldset>
  );
}
