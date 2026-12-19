import React, { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { useTranslation } from "react-i18next";
import i18n from "../../../apps/web/src/i18n";
import { AvatarStage } from "../../../apps/web/src/components/patient-avatar/PatientAvatar";
import { PatientInteraction } from "../../../apps/web/src/components/patient-avatar/PatientInteraction";
import { useEnvironment } from "../../../apps/web/src/components/patient-avatar/environments";
import { toBlobUrl } from "../../../apps/web/src/patientAudio/cache";
import { asset, sample } from "./assets";
import "./style.css";

declare const EXAMPLE_LINE: string;
const source = toBlobUrl("studio-demo", sample());
function Preview() {
  const voice = useRef<HTMLAudioElement>(null);
  const [mode, setMode] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const choice = useEnvironment();
  const { t } = useTranslation();
  const fr = i18n.resolvedLanguage === "fr";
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
            language: "en",
            cue: EXAMPLE_LINE,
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
          <AvatarStage speaking={speaking} />
          <audio
            preload="auto"
            ref={voice}
            src={source}
            onPlaying={() => setSpeaking(true)}
            onPause={() => setSpeaking(false)}
            onEnded={() => setSpeaking(false)}
          />
        </PatientInteraction>
        <section className="preview-line">
          <h2 className="studio-eyebrow">
            {fr ? "Réplique en anglais" : "Patient line"}
          </h2>
          <p lang="en">“{EXAMPLE_LINE}”</p>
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
