import { useActivity } from "../../progress/activity";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  characterName,
  type Character,
} from "../../components/patient-avatar/cast";

import type { StoryPart } from "../../components/patient-avatar/rehearsalFile";

interface Reply {
  first: string;
  second: string;
  step: "first" | "second" | "review";
}

export function RehearsalReply({
  person,
  language,
  part,
}: {
  person: Character;
  language: "en" | "fr";
  part: StoryPart;
}) {
  const { t } = useTranslation();
  const name = characterName[person];
  const story =
    (part === "opening" ? "rehearsal3d.stories." : "rehearsal3d.followUps.") +
    person;
  const earn = useActivity();
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const answer = useRef<HTMLTextAreaElement>(null);
  const [drafts, setDrafts] = useState<Record<string, Reply>>({});
  const key = person + "-" + language + "-" + part;
  const reply = drafts[key] ?? { first: "", second: "", step: "first" };
  const { step, first, second } = reply;
  function update(changes: Partial<Reply>) {
    setDrafts((current) => ({ ...current, [key]: { ...reply, ...changes } }));
  }
  function move(step: Reply["step"]) {
    if (reply.step === "first" && step === "second" && first.trim()) earn("reply");
    if (step === "review" && first.trim() && second.trim()) earn("rewrite");
    update({ step });
    requestAnimationFrame(() => {
      const target = step === "first" ? answer.current : heading.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "nearest" });
    });
  }
  return (
    <div className="rehearsal-reply" key={key}>
      <div className="rehearsal-focus">
        <p className="studio-eyebrow">{t("rehearsal3d.goal")}</p>
        <p>{t(story + ".goal")}</p>
      </div>
      {step === "review" ? (
        <section className="rehearsal-comparison">
          <h2 tabIndex={-1} ref={heading}>
            {t("rehearsal3d.reviewTitle")}
          </h2>
          <dl>
            <dt>{t("rehearsal3d.first")}</dt>
            <dd>{first}</dd>
            <dt>{t("rehearsal3d.second")}</dt>
            <dd>{second}</dd>
          </dl>
          <p>{t("rehearsal3d.reviewHint", { name })}</p>
          <button
            type="button"
            className="studio-secondary"
            onClick={() => move("second")}
          >
            {t("rehearsal3d.revise")}
          </button>
        </section>
      ) : (
        <>
          {step === "second" && (
            <section className="rehearsal-example">
              <h2 ref={heading} tabIndex={-1}>
                {t("rehearsal3d.example")}
              </h2>
              <blockquote>{t(story + ".example")}</blockquote>
              <p>{t(story + ".question")}</p>
              {first.trim() && (
                <details>
                  <summary>{t("rehearsal3d.first")}</summary>
                  <p>{first}</p>
                  <button
                    type="button"
                    className="rehearsal-link"
                    onClick={() => move("first")}
                  >
                    {t("rehearsal3d.edit")}
                  </button>
                </details>
              )}
            </section>
          )}
          <label htmlFor={id}>
            {t(step === "first" ? "rehearsal3d.reply" : "rehearsal3d.again")}
          </label>
          <textarea
            id={id}
            ref={answer}
            maxLength={1500}
            rows={3}
            autoComplete="off"
            spellCheck={false}
            aria-describedby={id + "-privacy"}
            value={reply[step]}
            placeholder={t("rehearsal3d.hint")}
            onChange={(event) => update({ [step]: event.target.value })}
          />
          <p className="rehearsal-fine" id={id + "-privacy"}>
            {t("rehearsal3d.private")}
          </p>
          {step === "first" ? (
            <button
              className="studio-primary"
              type="button"
              onClick={() => move("second")}
            >
              {t("rehearsal3d.compare")}
            </button>
          ) : !first.trim() ? (
            <button
              type="button"
              className="studio-primary"
              onClick={() => move("first")}
            >
              {t("rehearsal3d.addFirst")}
            </button>
          ) : (
            <button
              type="button"
              className="studio-primary"
              disabled={!second.trim()}
              onClick={() => move("review")}
            >
              {t("rehearsal3d.review")}
            </button>
          )}
        </>
      )}
    </div>
  );
}
