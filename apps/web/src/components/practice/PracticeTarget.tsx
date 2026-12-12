import { useTranslation } from "react-i18next";

type Option = { id: string; label: string; description?: string | null };

export function PracticeTarget({
  options,
  value,
  change,
  reminder = false,
}: {
  options: Option[];
  value?: string;
  change: (id: string) => void;
  reminder?: boolean;
}) {
  const { t } = useTranslation();
  const target = options.find((item) => item.id === value);
  if (!options.length || (reminder && !target)) return null;
  return (
    <div className="practice-target">
      <div>
        <p className="practice-target-heading">
          {t(reminder ? "rehearse.focus" : "rehearse.choose")}
        </p>
        {reminder && <strong>{target?.label}</strong>}
        {!reminder && (
          <label>
            <span className="sr-only">{t("rehearse.choose")}</span>
            <select
              value={target?.id ?? ""}
              onChange={(e) => change(e.target.value)}
            >
              <option value="">{t("rehearse.noTarget")}</option>
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <p aria-live="polite">
          {target
            ? target.description || target.label
            : t("rehearse.targetHint")}
        </p>
      </div>
      {target && (
        <button
          type="button"
          className="open-sound-check"
          onClick={() => {
            if (reminder) change("");
            document.getElementById("practice-response")?.focus();
          }}
        >
          {t(reminder ? "rehearse.clear" : "rehearse.again")}
        </button>
      )}
    </div>
  );
}
