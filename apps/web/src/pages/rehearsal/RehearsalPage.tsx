import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AvatarStage } from "../../components/patient-avatar/PatientAvatar";
import { PatientInteraction } from "../../components/patient-avatar/PatientInteraction";
import {
  characterName,
  savedCharacter,
} from "../../components/patient-avatar/cast";
import { useAppSelector } from "../../store/hooks";
import { useRehearsalVoice } from "./useRehearsalVoice";
import { recordedPhrases } from "./recordedPhrases";
import { RehearsalReply } from "./RehearsalReply";
import "./RehearsalPage.css";

export default function RehearsalPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage === "fr" ? "fr" : "en";
  const [person, setPerson] = useState(savedCharacter);
  const [show, setShow] = useState(true);
  const name = characterName[person];
  const line = t("rehearsal3d.stories." + person + ".line");
  const { audio, player, source, speaking, retrySource, failed } =
    useRehearsalVoice(person, lang);
  const sessionId = useAppSelector((state) => state.auth.sessionId);
  const title = useRef<HTMLHeadingElement>(null);
  const pane = useRef<HTMLElement>(null);
  const { state } = useLocation();
  const back = (state as { libraryReturnTo?: unknown } | null)?.libraryReturnTo;
  const library =
    typeof back === "string" && back.startsWith("/?") ? back : "/";
  useEffect(() => {
    window.scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
  }, []);

  function jump(target: HTMLElement | null) {
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "start" });
  }

  return (
    <div className="rehearsal">
      <div className="rehearsal-heading">
        <div>
          <p className="studio-eyebrow">{t("rehearsal3d.kicker")}</p>
          <h1
            className="studio-heading"
            ref={title}
            tabIndex={-1}
            aria-live="polite"
          >
            {t("rehearsal3d.title", { name })}
          </h1>
        </div>
        <Link to={library} className="rehearsal-link">
          <svg
            width="17"
            height="17"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            aria-hidden="true"
          >
            <path d="M17 10H3l6-6M3 10l6 6" />
          </svg>
          {t("rehearsal3d.back")}
        </Link>
      </div>
      <div className="rehearsal-layout">
        <section
          aria-label={t("rehearsal3d.focus")}
          className="patient-avatar-card"
        >
          <div className="rehearsal-tools">
            <p>{t("rehearsal3d.description")}</p>
            <button
              type="button"
              className="rehearsal-link rehearsal-jump"
              onClick={() => jump(pane.current)}
            >
              {t("rehearsal3d.jump")}
              <span aria-hidden="true">↓</span>
            </button>
          </div>
          {source && (
            <audio
              key={source}
              {...player}
              playsInline
              preload="auto"
              aria-label={t("practice.patientAudio")}
            />
          )}
          <PatientInteraction
            narration={{
              audio,
              source,
              audioMode: true,
              autoPlay: false,
              locked: false,
              language: lang,
              cue: line,
              failed,
              textVisible: show,
              rehearsal: {
                retrySource,
                phraseEnds: recordedPhrases[person][lang],
              },
            }}
          >
            <AvatarStage speaking={speaking} onCharacterChange={setPerson} />
          </PatientInteraction>
        </section>
        <section
          className="rehearsal-notes"
          ref={pane}
          tabIndex={-1}
          aria-label={t("rehearsal3d.jump")}
        >
          <div className="rehearsal-cue">
            <div className="rehearsal-tools">
              <h2 className="studio-eyebrow">
                {t("rehearsal3d.cue", { name })}
              </h2>
              <button
                type="button"
                className="rehearsal-link"
                aria-expanded={show}
                aria-controls="rehearsal-line"
                onClick={() => setShow((value) => !value)}
              >
                {t(show ? "rehearsal3d.hideText" : "rehearsal3d.showText")}
              </button>
            </div>
            <blockquote id="rehearsal-line" lang={lang} hidden={!show}>
              {line}
            </blockquote>
          </div>
          <RehearsalReply key={sessionId} person={person} language={lang} />
          <p className="rehearsal-fine">{t("rehearsal3d.privacy")}</p>
          <button
            className="rehearsal-link rehearsal-jump"
            type="button"
            onClick={() => jump(title.current)}
          >
            <span aria-hidden="true">↑</span>
            {t("rehearsal3d.listen")}
          </button>
        </section>
      </div>
    </div>
  );
}
