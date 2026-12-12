import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useOutletContext } from "react-router-dom";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { PracticeJourney } from "../PracticeJourney";
import "./PracticeNavigation.css";

export function PracticeGuide({ active }: { active: 1 | 2 }) {
  const { t } = useTranslation();
  const narrow = useMediaQuery("(max-width: 1023px)");
  return narrow ? (
    <details className="practice-guide">
      <summary>{t("studio.journey.label")}</summary>
      <PracticeJourney active={active} />
    </details>
  ) : (
    <div className="mt-6">
      <PracticeJourney active={active} />
    </div>
  );
}

// Reorder the keyed columns themselves so touch and keyboard follow the same
// sequence. Their state (including drafts and media) survives a rotation.
export function PracticeColumns({
  children: [reference, patient],
}: {
  children: [ReactElement, ReactElement];
}) {
  const narrow = useMediaQuery("(max-width: 1023px)");
  return (
    <section className="practice-columns grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      {narrow ? [patient, reference] : [reference, patient]}
    </section>
  );
}

function jump(id: string) {
  const target = document.getElementById(id);
  if (!target) return;
  // The signed-in header changes height with language and viewport width.
  const header = document.querySelector(".studio-header");
  const inset = header?.getBoundingClientRect().height ?? 0;
  target.focus({ preventScroll: true });
  window.scrollTo({
    top: window.scrollY + target.getBoundingClientRect().top - inset - 16,
    behavior: "instant",
  });
}

export function PracticeNavigation({ locked }: { locked: boolean }) {
  const { t } = useTranslation();
  const compact = useMediaQuery("(max-width: 600px)");
  const setup = useOutletContext<{
    needsConnection?: boolean;
    openAiSetup?: () => void;
  }>();
  return (
    <>
      <nav
        className="practice-shortcuts"
        aria-label={t("firstPractice.shortcuts")}
      >
        <button
          className="studio-primary"
          type="button"
          onClick={() => jump("current-prompt")}
        >
          {t(compact ? "firstPractice.promptShort" : "firstPractice.prompt")}{" "}
          <span aria-hidden="true">↓</span>
        </button>
        <button
          className="studio-secondary"
          type="button"
          onClick={() => jump("practice-criteria")}
        >
          {t(compact ? "firstPractice.criteriaShort" : "practice.taskCriteria")}
        </button>
        <button
          className="studio-secondary"
          type="button"
          onClick={() => jump("practice-response")}
        >
          {t(compact ? "firstPractice.replyShort" : "practice.responseLabel")}
        </button>
      </nav>
      {setup?.needsConnection && setup.openAiSetup && (
        <div className="practice-connect">
          <p>{t("firstPractice.draft")}</p>
          <button type="button" onClick={setup.openAiSetup} disabled={locked}>
            {t("firstPractice.connect")}
          </button>
        </div>
      )}
    </>
  );
}

export function JumpBack({ toPrompt }: { toPrompt: boolean }) {
  const { t } = useTranslation();
  return (
    <button
      className="practice-return"
      type="button"
      onClick={() => jump(toPrompt ? "current-prompt" : "practice-criteria")}
    >
      {t(toPrompt ? "firstPractice.back" : "firstPractice.criteria")}
    </button>
  );
}
