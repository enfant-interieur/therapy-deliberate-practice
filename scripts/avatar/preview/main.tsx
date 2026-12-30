import React, { useRef, useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { useTranslation } from "react-i18next";
import i18n from "../../../apps/web/src/i18n";
import { AvatarStage } from "../../../apps/web/src/components/patient-avatar/PatientAvatar";
import { PatientInteraction } from "../../../apps/web/src/components/patient-avatar/PatientInteraction";
import { useEnvironment } from "../../../apps/web/src/components/patient-avatar/environments";
import {
  savedCharacter,
  characterName,
  type Character,
} from "../../../apps/web/src/components/patient-avatar/cast";
import {
  toBlobUrl,
  getBlobUrlForAudio,
} from "../../../apps/web/src/patientAudio/cache";
import { asset, sample } from "./assets";
import "./style.css";

declare const EXAMPLE_LINE: string;
type Language = "en" | "fr";
declare const EXAMPLE_CAST: Record<Character, Record<Language, string>> | null;

function recording(id: Character, lang: Language) {
  const file = EXAMPLE_CAST ? id + "-" + lang + ".wav" : "narration.wav";
  const key = "studio-demo/" + file;
  return {
    file,
    id,
    lang: EXAMPLE_CAST ? lang : "en",
    line: EXAMPLE_CAST?.[id][lang] ?? EXAMPLE_LINE,
    source: getBlobUrlForAudio(key) ?? toBlobUrl(key, sample(file)),
  };
}
function Preview() {
  const voice = useRef<HTMLAudioElement>(null);
  const [mode, setMode] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const choice = useEnvironment();
  const { t } = useTranslation();
  const fr = i18n.resolvedLanguage === "fr";
  const [person, setPerson] = useState(savedCharacter);
  const [clip, setClip] = useState(() => recording(person, fr ? "fr" : "en"));
  const lang = fr ? "fr" : "en";
  const pending = EXAMPLE_CAST && (clip.id !== person || clip.lang !== lang);
  const { source } = clip;
  // Do not rewind or replace an example that the reviewer is comparing
  // across actors. At rest, the selected voice follows the selected face.
  useEffect(() => {
    const el = voice.current;
    if (pending && el && (el.ended || (el.paused && !el.currentTime)))
      setClip(recording(person, lang));
  }, [pending, person, lang]);
  function loadExample() {
    voice.current?.pause();
    setSpeaking(false);
    setClip(recording(person, lang));
  }
  return (
    <div
      className="studio-shell preview"
      data-scene={choice?.match ? choice.id : undefined}
    >
      <header className="preview-head">
        <div className="studio-brand-lockup">
          <img
            src={asset("studio-mark.svg", "image/svg+xml")}
            width="40"
            height="40"
            alt=""
          />
          <div>
            <p className="studio-eyebrow">Deliberate Practice</p>
            <h1>Therapy Studio</h1>
          </div>
        </div>
        <div className="preview-menu">
          <p>{fr ? "Aperçu hors ligne" : "Offline preview"}</p>
          <button
            type="button"
            lang={fr ? "en" : "fr"}
            onClick={() => void i18n.changeLanguage(fr ? "en" : "fr")}
          >
            {fr ? "English" : "Français"}
          </button>
        </div>
      </header>
      <main className="practice-page">
        <PatientInteraction
          narration={{
            audio: voice,
            source: mode ? source : null,
            language: clip.lang,
            cue: clip.line,
            textVisible: true,
            autoPlay: false,
            locked: false,
            failed: false,
            audioMode: mode,
            switchMode: (next) => {
              if (next === "standard") voice.current?.pause();
              setMode(next === "real_time");
            },
          }}
        >
          <AvatarStage speaking={speaking} onCharacterChange={setPerson} />
          <audio
            preload="auto"
            ref={voice}
            src={source}
            onPlaying={() => setSpeaking(true)}
            onPause={() => setSpeaking(false)}
            onEnded={() => {
              setSpeaking(false);
              if (pending) setClip(recording(person, lang));
            }}
          />
        </PatientInteraction>
        <section
          className="preview-line"
          data-examples={EXAMPLE_CAST ? "cast" : "single"}
        >
          <div className="preview-line-heading">
            <h2 className="studio-eyebrow">
              {fr ? "Réplique" : "Patient line"}
              {EXAMPLE_CAST ? " · " + characterName[clip.id] : ""} ·{" "}
              {clip.lang.toUpperCase()}
            </h2>
            {pending && (
              <button
                type="button"
                className="preview-load"
                onClick={loadExample}
              >
                {fr
                  ? "Charger la réplique de " + characterName[person]
                  : "Load " + characterName[person] + "’s line"}
              </button>
            )}
          </div>
          <p lang={clip.lang} data-speaker={clip.id}>
            {clip.lang === "fr"
              ? "« " + clip.line + " »"
              : "“" + clip.line + "”"}
          </p>
        </section>
        <footer>
          {fr
            ? "Personnage fictif · Voix de synthèse · Aucun enregistrement"
            : "Fictional patient · Synthetic voice · No recording"}
        </footer>
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Preview />);
