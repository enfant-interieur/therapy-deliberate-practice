import React from "react";
import { createRoot } from "react-dom/client";
import { useTranslation } from "react-i18next";
import i18n from "../../../apps/web/src/i18n";
import { Rehearsal } from "../../../apps/web/src/pages/rehearsal/Rehearsal";
import { useEnvironment } from "../../../apps/web/src/components/patient-avatar/environments";
import { asset } from "./assets";
import "./rehearsal.css";

function OfflineRehearsal() {
  const scene = useEnvironment();
  const { t } = useTranslation();
  const fr = i18n.resolvedLanguage === "fr";
  return (
    <div
      className="studio-shell offline-rehearsal"
      data-scene={scene?.match ? scene.id : undefined}
    >
      <header className="studio-header">
        <div className="offline-header">
          <div className="studio-brand-lockup">
            <img
              src={asset("studio-mark.svg", "image/svg+xml")}
              width="40"
              height="40"
              alt=""
            />
            <div>
              <p className="studio-eyebrow">{fr ? "Hors ligne" : "Offline"}</p>
              <p className="studio-brand">Therapy Studio</p>
            </div>
          </div>
          <button
            type="button"
            className="studio-secondary"
            lang={fr ? "en" : "fr"}
            onClick={() => void i18n.changeLanguage(fr ? "en" : "fr")}
          >
            {fr ? "English" : "Français"}
          </button>
        </div>
      </header>
      <main className="studio-main" aria-label={t("rehearsal3d.kicker")}>
        <Rehearsal />
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<OfflineRehearsal />);
