import { Sunlight } from "./sunlight";
import {
  Group,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from "three";
import type { Backdrop } from "./environments";
import type { NarrationTrack } from "./speechMotion";
import { adaptiveResolution, patientFrames } from "./patientFrames";
import { createSet } from "./scenery";
import { framePatient, type Framing } from "./camera";
import { shotAt, type Cut } from "./cinema";
import { loadSpeaker } from "./speaker";

export type PatientScene = {
  replaceSpeaker: (data: ArrayBuffer, signal: AbortSignal) => Promise<void>;
  setFraming: (view: Framing, cuts?: readonly Cut[]) => void;
  setEnvironment: (next: Backdrop) => void;
  setNarration: (next?: NarrationTrack) => void;
  invalidate: () => void;
  dispose: () => void;
};

export async function mountPatientScene(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  data: ArrayBuffer,
  onFailure: (error?: unknown) => void,
  onFirstFrame: () => void,
): Promise<PatientScene> {
  signal.throwIfAborted();
  const sun = new Sunlight();
  let speaker = await loadSpeaker(data, signal, sun);
  // Keep the last rendered rig until its replacement has submitted a frame.
  // Three releases a program when its last material is disposed. Dropping the
  // previous rig first would recompile the shared skin and cloth on every swap.
  let displayed: typeof speaker | undefined;
  const actor = new Group();
  actor.add(speaker.root);
  let revision = 0;
  const scene = new Scene();
  const camera = new PerspectiveCamera(22, 1, 0.04, 28);
  const set = createSet(scene, actor, sun);
  let hasEnvironment = false;
  let aspect = 16 / 9;
  let renderScale = 1;
  let view: Framing = speaker.seated ? "wide" : "close";
  scene.add(actor);
  let edit: readonly Cut[] = [];
  let lastShot: Framing | undefined;
  const quality = adaptiveResolution();
  let renderer: WebGLRenderer;
  let bounds: ResizeObserver | undefined;
  let intersection: IntersectionObserver | undefined;
  let visible = false,
    presented = false,
    dirty = true,
    disposed = false;
  let speech: NarrationTrack | undefined;
  let pan = 0,
    tilt = 0,
    targetX = 0,
    targetY = 0;
  const fine = window.matchMedia("(pointer: fine) and (hover: hover)");
  const active = () =>
    Boolean(speech?.active()) || pan !== targetX || tilt !== targetY;
  const allowed = () =>
    visible && hasEnvironment && !disposed && !document.hidden;
  const frames = patientFrames(allowed, active, paint);
  function resize() {
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    if (!width || !height) return false;
    const scale = Math.min(
      Math.max(window.devicePixelRatio || 1, 1050 / width),
      2,
      1920 / width,
      1080 / height,
      Math.sqrt(1550000 / (width * height)),
    );
    aspect = width / height;
    renderer.setDrawingBufferSize(
      width,
      height,
      Math.max(
        renderScale * scale,
        Math.min(1, scale, (renderScale < 0.64 ? 420 : 800) / width),
      ),
    );
    dirty = false;
    return true;
  }
  const approach = (value: number, target: number) =>
    Math.abs(target - value) < 0.0003
      ? target
      : value + (target - value) * 0.24;
  function paint(now: number) {
    try {
      const playing = speech?.active();
      if (!playing) quality.reset();
      else quality.observe(now);
      // Never leave the last paused image at playback resolution.
      const scale = playing ? quality.scale : 1;
      if (renderScale !== scale) {
        renderScale = scale;
        dirty = true;
      }
      if (dirty && !resize()) return;
      // Keep the exact sampled pose through pause and scrubbing without
      // running a second clock. An ended or detached clip goes neutral.
      const state = speech?.pose();
      speaker.pose(state?.time ?? 0, state?.motion, set.accompanied);
      pan = approach(pan, targetX);
      tilt = approach(tilt, targetY);
      const time = state?.cameraTime ?? state?.time ?? 0;
      const cut = shotAt(edit, time);
      const shot = cut?.view ?? view;
      if (lastShot !== shot) {
        set.focus(shot);
        canvas.dataset.shot = shot;
        lastShot = shot;
      }
      framePatient(
        camera,
        actor,
        shot,
        aspect,
        pan,
        tilt,
        set.accompanied,
        time - (cut?.start ?? 0),
        !!cut,
      );
      renderer.render(scene, camera);
      set.foreground(renderer, camera, state?.time ?? 0);
      if (displayed !== speaker) {
        displayed?.dispose();
        displayed = speaker;
      }
      if (!presented) {
        presented = true;
        onFirstFrame();
      }
    } catch (error) {
      dispose();
      onFailure(error);
    }
  }
  function pointer(event: PointerEvent) {
    if (!fine.matches || event.pointerType !== "mouse") return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = 0.5 - (event.clientY - rect.top) / rect.height;
    targetX = Math.max(-0.038, Math.min(0.038, x * 0.076));
    targetY = Math.max(-0.015, Math.min(0.015, y * 0.03));
    frames.request();
  }
  function recenter() {
    targetX = targetY = 0;
    frames.request();
  }
  function invalidate() {
    quality.reset();
    frames.request();
  }
  function lost(event: Event) {
    event.preventDefault();
    dispose();
    onFailure();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    frames.dispose();
    intersection?.disconnect();
    bounds?.disconnect();
    document.removeEventListener("visibilitychange", invalidate);
    canvas.removeEventListener("webglcontextlost", lost);
    canvas.removeEventListener("pointermove", pointer);
    canvas.removeEventListener("pointerleave", recenter);
    signal.removeEventListener("abort", dispose);
    if (displayed !== speaker) displayed?.dispose();
    speaker.dispose();
    set.dispose();
    sun.dispose();
    renderer?.dispose();
  }
  try {
    signal.throwIfAborted();
    renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "low-power",
    });
    // A shader link failure can otherwise leave just a few body parts
    // visible and still fire the first-frame callback on some drivers.
    renderer.debug.onShaderError = () => {
      throw new Error("avatar_shader_unavailable");
    };
    renderer.setClearColor(0, 0);
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    signal.addEventListener("abort", dispose, { once: true });
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("pointermove", pointer);
    canvas.addEventListener("pointerleave", recenter);
    document.addEventListener("visibilitychange", invalidate);
    bounds = new ResizeObserver(() => {
      dirty = true;
      invalidate();
    });
    bounds.observe(canvas);
    intersection = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      invalidate();
    });
    intersection.observe(canvas);
    return {
      async replaceSpeaker(bytes, change) {
        // Keep furniture, camera, playback and the last complete character in
        // place while the compressed model and its textures decode.
        change.throwIfAborted();
        const request = ++revision;
        const next = await loadSpeaker(bytes, change, sun);
        if (
          disposed ||
          request !== revision ||
          change.aborted ||
          signal.aborted
        ) {
          next.dispose();
          throw new DOMException("Character selection cancelled", "AbortError");
        }
        const previous = speaker;
        actor.remove(previous.root);
        actor.add(next.root);
        speaker = next;
        // A second change can supersede an unseen rig while offscreen.
        if (previous !== displayed) previous.dispose();
        renderer.shadowMap.needsUpdate = true;
        invalidate();
      },
      setEnvironment(next) {
        if (disposed) return;
        try {
          set.change(next);
          sun.select(next.id);
          hasEnvironment = true;
          renderer.shadowMap.needsUpdate = true;
          invalidate();
        } catch (error) {
          dispose();
          onFailure(error);
        }
      },
      setFraming(next, cuts) {
        view = speaker.seated ? next : "close";
        edit = speaker.seated && cuts ? cuts : [];
        recenter();
      },
      setNarration(next) {
        speech = next;
        invalidate();
      },
      invalidate,
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
