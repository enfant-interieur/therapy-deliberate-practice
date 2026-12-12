import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { PatientPlayback } from "./PatientPlayback";
import { useNarration } from "./narration";
import type { PatientScene } from "./patientScene";

async function loadPatientModel(signal: AbortSignal) {
  const response = await fetch("/avatars/patient-violet.glb", {
    signal,
    redirect: "error",
    mode: "same-origin",
  });
  const limit = 2 * 1024 * 1024;
  if (!response.ok || Number(response.headers.get("Content-Length")) > limit)
    throw new Error("avatar_asset_unavailable");
  const data = await response.arrayBuffer();
  if (!data.byteLength || data.byteLength > limit)
    throw new Error("avatar_asset_invalid");
  return data;
}

type View = "loading" | "ready" | "portrait" | "unavailable";

function AvatarStage({ speaking }: { speaking: boolean }) {
  const { t } = useTranslation();
  const narration = useNarration();
  const player = narration?.audio;
  const source = narration?.source ?? null;
  const [wave, setWave] = useState<{ source: string; bars: number[] } | null>(
    null,
  );
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<PatientScene | null>(null);
  const [view, setView] = useState<View>("loading");

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let pending: AbortController | null = null;
    const clear = () => {
      pending?.abort();
      pending = null;
      scene.current?.dispose();
      scene.current = null;
    };
    const load = () => {
      clear();
      if (motion.matches) {
        setView("portrait");
        return;
      }
      const controller = new AbortController();
      pending = controller;
      setView("loading");
      // Start both transfers on explicit opt-in. Skip a cancelled mount before
      // starting network work, including React's development-only effect replay.
      void Promise.resolve()
        .then(() => {
          controller.signal.throwIfAborted();
          return Promise.all([
            import("./patientScene"),
            loadPatientModel(controller.signal),
          ]);
        })
        .then(([{ mountPatientScene }, model]) => {
          if (controller.signal.aborted) return null;
          return mountPatientScene(
            element,
            controller.signal,
            model,
            () => {
              if (!controller.signal.aborted) {
                clear();
                setView("unavailable");
              }
            },
            () => {
              if (!controller.signal.aborted) setView("ready");
            },
          );
        })
        .then((renderer) => {
          if (!renderer) return;
          if (controller.signal.aborted) {
            renderer.dispose();
            return;
          }
          scene.current = renderer;
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            controller.abort();
            setView("unavailable");
          }
        });
    };
    load();
    motion.addEventListener("change", load);
    return () => {
      motion.removeEventListener("change", load);
      clear();
    };
  }, []);

  useEffect(() => {
    if (view !== "ready") return;
    scene.current?.setNarration(player?.current ?? null, source, (bars) => {
      if (source) setWave({ source, bars });
    });
  }, [player, source, view]);

  return (
    <>
      <div className="patient-avatar-frame" data-avatar-view={view}>
        <img
          src="/avatars/patient-violet.webp"
          alt=""
          width="600"
          height="800"
        />
        <canvas
          ref={canvas}
          aria-hidden="true"
          className={view === "ready" ? "is-ready" : ""}
        />
        <div className="patient-avatar-caption">
          <span className="patient-avatar-name">
            {t("practice.avatar.character")}
          </span>
          <span role="status">
            {t(
              `practice.avatar.${view === "ready" && speaking ? "speaking" : view}`,
            )}
          </span>
        </div>
      </div>
      {narration && (
        <PatientPlayback
          narration={narration}
          bars={view === "ready" && wave?.source === source ? wave.bars : null}
        />
      )}
    </>
  );
}

export function PatientAvatar({ speaking }: { speaking: boolean }) {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(false);
  return (
    <section
      aria-label={t("practice.avatar.label")}
      className="patient-avatar-card"
    >
      <div className="patient-avatar-controls">
        <div>
          <p className="studio-eyebrow">{t("practice.avatar.label")}</p>
          <p className="text-sm text-slate-300">
            {t("practice.avatar.description")}
          </p>
        </div>
        <button
          type="button"
          aria-pressed={enabled}
          className="studio-secondary patient-avatar-toggle"
          onClick={() => setEnabled((shown) => !shown)}
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          >
            <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z M4 7.5 12 12l8-4.5M12 12v9" />
          </svg>
          {t(enabled ? "practice.avatar.hide" : "practice.avatar.show")}
        </button>
      </div>
      {enabled && <AvatarStage speaking={speaking} />}
    </section>
  );
}
