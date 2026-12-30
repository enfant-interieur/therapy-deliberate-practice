import { useEffect, useRef, useState } from "react";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import type { PatientScene } from "./patientScene";
import type { Backdrop } from "./environments";
import type { Framing } from "./camera";
import { cameraCuts, type CameraMode, type Cut } from "./cinema";
import { usePatientCast } from "./usePatientCast";
import type { NarrationTrack, SpeechState } from "./speechMotion";
import { useNarration } from "./narration";

import { loadPatientModel } from "./assets";

export function usePatientStage(
  framing: CameraMode,
  single: Exclude<Framing, "dialogue">,
) {
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [attempt, setAttempt] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<PatientScene | null>(null);
  const speech = useRef<NarrationTrack | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "unavailable">(
    "loading",
  );
  const [analysis, setAnalysis] = useState<SpeechState>("analyzing");
  const [wave, setWave] = useState<{
    source: string;
    bars: number[];
    levels: Float32Array;
    cuts: Cut[];
  }>();
  const narration = useNarration();
  const phraseEnds = narration?.rehearsal?.phraseEnds;
  const { audio, source, bankSource, cue, language } = narration ?? {};
  const view = reduced ? "portrait" : state;
  // The prepared waveform and speech belong to the player, independent
  // of the canvas. A lost WebGL context can be replaced during playback.
  const analyzeVoice = !reduced;
  const { initial, picker, cast } = usePatientCast(
    scene,
    view,
    framing === "dialogue",
  );
  const { backdrop } = picker;
  const currentWave =
    analyzeVoice && wave?.source === source ? wave : undefined;
  const canDirect = Boolean(currentWave?.cuts.length);
  const cuts =
    framing === "cinema" && canDirect ? currentWave?.cuts : undefined;
  const activeFraming: Framing =
    framing === "cinema"
      ? "wide"
      : framing === "dialogue" && !(backdrop?.seat && backdrop.guide)
        ? single
        : framing;
  const latest = useRef<{
    framing: Framing;
    environment?: Backdrop;
    cuts?: Cut[];
  }>({
    framing: activeFraming,
  });
  useEffect(() => {
    const environment = backdrop?.seat ? backdrop : undefined;
    if (environment && latest.current.environment !== environment)
      scene.current?.setEnvironment(environment);
    latest.current = { framing: activeFraming, environment, cuts };
  }, [backdrop, activeFraming, cuts]);
  useEffect(() => {
    scene.current?.setFraming(activeFraming, cuts);
  }, [activeFraming, cuts]);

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
          loadPatientModel(job.signal, initial.current),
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
        const { environment, framing, cuts } = latest.current;
        stage.setFraming(framing, cuts);
        if (environment) stage.setEnvironment(environment);
        stage.setNarration(speech.current ?? undefined);
      })
      .catch(fail);
    return () => {
      clearTimeout(timeout);
      job.abort();
      scene.current = null;
    };
  }, [attempt, reduced, initial]);

  // Start the analysis in parallel with the model. A room switch, quality
  // change or full-screen resize never restarts the decoder or the voice.
  useEffect(() => {
    const player = audio?.current;
    setWave(undefined);
    if (!player || !source || !analyzeVoice) return;
    let current = true;
    setAnalysis("analyzing");
    void import("./speechMotion")
      .then(({ followNarration }) => {
        if (!current) return;
        const track = followNarration(
          player,
          source,
          () => scene.current?.invalidate(),
          (bars, levels) =>
            setWave({
              source,
              bars,
              levels,
              cuts: cameraCuts(levels, phraseEnds),
            }),
          {
            cue: cue && language ? { text: cue, language } : undefined,
            bankSource,
            rehearsal: Boolean(phraseEnds),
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
  }, [analyzeVoice, audio, source, bankSource, cue, language, phraseEnds]);

  return {
    canvas,
    picker,
    cast,
    activeFraming: cuts ? "cinema" : activeFraming,
    canDirect,
    view,
    attempt,
    narration,
    analysis,
    wave: currentWave,
    retry: () => {
      setState("loading");
      setAttempt((n) => n + 1);
    },
  };
}
