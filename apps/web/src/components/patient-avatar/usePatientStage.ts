import { useEffect, useRef, useState } from "react";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import type { PatientScene } from "./patientScene";
import type { Backdrop } from "./environments";
import type { Framing } from "./camera";
import { useBackdrop } from "./useBackdrop";
import type { NarrationTrack, SpeechState } from "./speechMotion";
import { useNarration } from "./narration";

async function loadPatientModel(signal: AbortSignal) {
  const response = await fetch("/avatars/patient-violet.glb", {
    signal,
    redirect: "error",
    mode: "same-origin",
  });
  const limit = 2 * 1024 * 1024;
  if (
    !response.ok ||
    !response.body ||
    Number(response.headers.get("Content-Length")) > limit
  )
    throw new Error("avatar_asset_unavailable");
  const reader = response.body.getReader();
  const bytes = new Uint8Array(limit);
  let length = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (length + value.byteLength > limit)
      throw new Error("avatar_asset_too_large");
    bytes.set(value, length);
    length += value.byteLength;
  }
  if (!length) throw new Error("avatar_asset_invalid");
  return bytes.buffer.slice(0, length);
}

export function usePatientStage(framing: Framing) {
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [attempt, setAttempt] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<PatientScene | null>(null);
  const speech = useRef<NarrationTrack | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "unavailable">(
    "loading",
  );
  const [analysis, setAnalysis] = useState<SpeechState>("analyzing");
  const [wave, setWave] = useState<{ source: string; bars: number[] }>();
  const narration = useNarration();
  const { audio, source, bankSource, cue, language } = narration ?? {};
  const view = reduced ? "portrait" : state;
  const animate = view === "ready" || view === "loading";
  const picker = useBackdrop(!animate);
  const { backdrop } = picker;
  const latest = useRef<{ framing: Framing; environment?: Backdrop }>({
    framing,
  });
  useEffect(() => {
    const environment = backdrop?.seat ? backdrop : undefined;
    if (environment && latest.current.environment !== environment)
      scene.current?.setEnvironment(environment);
    latest.current = { framing, environment };
  }, [backdrop, framing]);
  useEffect(() => {
    scene.current?.setFraming(framing);
  }, [framing]);

  useEffect(() => {
    const element = canvas.current;
    if (!element || reduced) return;
    const job = new AbortController();
    const fail = () => {
      if (job.signal.aborted) return;
      clearTimeout(timeout);
      job.abort();
      scene.current = null;
      setState("unavailable");
    };
    const timeout = window.setTimeout(fail, 15000);
    setState("loading");
    void Promise.resolve()
      .then(async () => {
        job.signal.throwIfAborted();
        const [module, data] = await Promise.all([
          import("./patientScene"),
          loadPatientModel(job.signal),
        ]);
        const stage = await module.mountPatientScene(
          element,
          job.signal,
          data,
          fail,
          () => {
            if (!job.signal.aborted) setState("ready");
          },
        );
        clearTimeout(timeout);
        if (job.signal.aborted) {
          stage.dispose();
          return;
        }
        scene.current = stage;
        const { environment, framing } = latest.current;
        stage.setFraming(framing);
        if (environment) stage.setEnvironment(environment);
        stage.setNarration(speech.current ?? undefined);
      })
      .catch(fail);
    return () => {
      clearTimeout(timeout);
      job.abort();
      scene.current = null;
    };
  }, [attempt, reduced]);

  // Start the analysis in parallel with the model. A room switch, quality
  // change or full-screen resize never restarts the decoder or the voice.
  useEffect(() => {
    const player = audio?.current;
    if (!player || !source || !animate) return;
    let current = true;
    setWave(undefined);
    setAnalysis("analyzing");
    void import("./speechMotion")
      .then(({ followNarration }) => {
        if (!current) return;
        const track = followNarration(
          player,
          source,
          () => scene.current?.invalidate(),
          (bars) => setWave({ source, bars }),
          {
            cue: cue && language ? { text: cue, language } : undefined,
            bankSource,
            onState: setAnalysis,
          },
        );
        speech.current = track;
        scene.current?.setNarration(track);
      })
      .catch(() => {
        if (current) setAnalysis("unavailable");
      });
    return () => {
      current = false;
      speech.current?.dispose();
      speech.current = null;
      scene.current?.setNarration();
    };
  }, [animate, audio, source, bankSource, cue, language]);

  return {
    canvas,
    picker,
    view,
    attempt,
    narration,
    analysis,
    bars: animate && wave && wave.source === source ? wave.bars : null,
    retry: () => {
      setState("loading");
      setAttempt((n) => n + 1);
    },
  };
}
