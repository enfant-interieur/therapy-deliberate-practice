import { useId } from "react";
import { useTranslation } from "react-i18next";
import { characters, characterName } from "./cast";
import { characterPhoto } from "./assets";
import type { usePatientCast } from "./usePatientCast";

type Choice = ReturnType<typeof usePatientCast>["cast"];

export function CharacterPicker({
  cast,
  disabled,
  story = false,
}: {
  story?: boolean;
  cast: Choice;
  disabled: boolean;
}) {
  const group = useId();
  const { t } = useTranslation();
  const { current, pending, failed, choose } = cast;
  return (
    <fieldset className="patient-characters" disabled={disabled}>
      <legend className="sr-only">
        {t(story ? "rehearsal3d.choose" : "scene.appearance")}
      </legend>
      <div className="patient-portraits">
        {characters.map((id) => (
          <label
            key={id}
            className="patient-person"
            data-pending={pending === id}
          >
            <input
              type="radio"
              name={group}
              value={id}
              checked={(pending ?? current) === id}
              onChange={() => choose(id)}
            />
            <span className="patient-face">
              <img
                src={characterPhoto(id)}
                alt=""
                width={52}
                height={52}
                decoding="async"
              />
              <svg
                viewBox="0 0 16 16"
                aria-hidden="true"
                width="15"
                height="15"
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
            <span>{characterName[id]}</span>
          </label>
        ))}
      </div>
      <div className="patient-character-status">
        <span role="status">
          {pending
            ? t("scene.loadingPerson", { name: characterName[pending] })
            : failed
              ? t("scene.personFailed", { name: characterName[failed] })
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
