import {
  AmbientLight,
  DirectionalLight,
  Group,
  Mesh,
  PerspectiveCamera,
  Scene,
  SkinnedMesh,
  SRGBColorSpace,
  Texture,
  Vector3,
  WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

import { followNarration } from "./speechMotion";
import { patientFrames } from "./patientFrames";

export type PatientScene = {
  setNarration: (
    audio: HTMLAudioElement | null,
    source: string | null,
    onWave: (levels: number[]) => void,
  ) => void;
  dispose: () => void;
};

const MAX_PIXEL_RATIO = 1.5;
const MAX_BUFFER_WIDTH = 960;
const MAX_BUFFER_HEIGHT = 630;

function releaseModel(model: Group) {
  const textures = new Set<Texture>();
  const materials = new Set<import("three").Material>();
  const geometries = new Set<import("three").BufferGeometry>();
  const skeletons = new Set<import("three").Skeleton>();
  model.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    geometries.add(node.geometry);
    for (const material of Array.isArray(node.material)
      ? node.material
      : [node.material]) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof Texture) textures.add(value);
      }
    }
    if (node instanceof SkinnedMesh) skeletons.add(node.skeleton);
  });
  const bitmaps = new Set<ImageBitmap>();
  for (const texture of textures) {
    if (
      typeof ImageBitmap !== "undefined" &&
      texture.image instanceof ImageBitmap
    )
      bitmaps.add(texture.image);
    texture.dispose();
  }
  bitmaps.forEach((bitmap) => bitmap.close());
  materials.forEach((material) => material.dispose());
  geometries.forEach((geometry) => geometry.dispose());
  skeletons.forEach((skeleton) => skeleton.dispose());
}

export async function mountPatientScene(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  onContextLost: () => void,
  onFirstFrame: () => void,
): Promise<PatientScene> {
  signal.throwIfAborted();
  const renderer = new WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setClearColor(0, 0);
  const scene = new Scene();
  const camera = new PerspectiveCamera(31, 1, 0.03, 8);
  const key = new DirectionalLight(0xffe7d7, 2.0);
  key.position.set(-2, 4, 4);
  const rim = new DirectionalLight(0xd1b6ff, 1.15);
  rim.position.set(2, 3, -4);
  scene.add(new AmbientLight(0xf4edff, 1.15), key, rim);

  let model: Group | undefined;
  let disposed = false;
  let narration: ReturnType<typeof followNarration> | undefined;
  let visible = false;
  let presented = false;
  let needsResize = true;
  let observer: IntersectionObserver | undefined;
  let resizeObserver: ResizeObserver | undefined;
  const morphs: Array<{
    weights: number[];
    jaw?: number;
    left?: number;
    right?: number;
  }> = [];
  const center = new Vector3();
  let faceHeight = 0;
  let head: import("three").Object3D | undefined;
  const rest = new Vector3();
  const active = () => narration?.active() ?? false;
  const paint = () => {
    if (!model || disposed) return;
    if (needsResize && !resize()) return;
    const pose = active() ? narration?.pose() : undefined;
    const seconds = pose?.time ?? 0;
    const energy = pose?.energy ?? 0;
    // Limit the fitted rig's opening so loud peaks don't expose the tongue.
    const jaw = energy * 0.34;
    // A brief close and slower release. All motion follows the media clock.
    const phase = (seconds + 1.4) % 4.65;
    const lid = Math.max(
      0,
      1 - Math.abs(phase - 4.35) / (phase < 4.35 ? 0.09 : 0.15),
    );
    const blink = 0.08 + 0.9 * lid * lid * (3 - 2 * lid);
    for (const target of morphs) {
      if (target.jaw !== undefined) target.weights[target.jaw] = jaw;
      if (target.left !== undefined) target.weights[target.left] = blink;
      if (target.right !== undefined) target.weights[target.right] = blink;
    }
    if (head) {
      const ease = Math.min(1, seconds / 0.4);
      head.rotation.set(
        rest.x + Math.sin(seconds * 2.1) * 0.014 * ease + energy * 0.009,
        rest.y + 0.04 + Math.sin(seconds * 1.13) * 0.025 * ease,
        rest.z + Math.sin(seconds * 0.87) * 0.012 * ease,
      );
    }
    renderer.render(scene, camera);
    if (!presented) {
      presented = true;
      onFirstFrame();
    }
  };
  const frames = patientFrames(
    () => visible && !document.hidden && !disposed,
    active,
    paint,
  );
  const resize = () => {
    const { width, height } = canvas.getBoundingClientRect();
    if (width < 1 || height < 1) {
      return false;
    }
    needsResize = false;
    camera.aspect = width / height;
    camera.position.set(
      center.x,
      center.y - faceHeight * 0.16,
      center.z +
        Math.max(faceHeight * 3.45, (faceHeight * 2.65) / camera.aspect),
    );
    camera.lookAt(center.x, center.y - faceHeight * 0.16, center.z);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(
      Math.min(
        devicePixelRatio,
        MAX_PIXEL_RATIO,
        MAX_BUFFER_WIDTH / width,
        MAX_BUFFER_HEIGHT / height,
      ),
    );
    renderer.setSize(width, height, false);
    return true;
  };
  const lost = (event: Event) => {
    event.preventDefault();
    onContextLost();
  };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    narration?.dispose();
    frames.dispose();
    observer?.disconnect();
    resizeObserver?.disconnect();
    signal.removeEventListener("abort", dispose);
    canvas.removeEventListener("webglcontextlost", lost);
    document.removeEventListener("visibilitychange", frames.request);
    if (model) releaseModel(model);
    renderer.dispose();
  };
  signal.addEventListener("abort", dispose, { once: true });
  canvas.addEventListener("webglcontextlost", lost);
  try {
    const response = await fetch("/avatars/patient-violet.glb", { signal });
    if (!response.ok) throw new Error("avatar_asset_unavailable");
    const data = await response.arrayBuffer();
    signal.throwIfAborted();
    const loaded = await new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .parseAsync(data, "");
    if (signal.aborted) {
      releaseModel(loaded.scene);
      signal.throwIfAborted();
    }
    model = loaded.scene;
    scene.add(model);
    model.updateMatrixWorld(true);
    head = model.getObjectByName("Head");
    if (!head) throw new Error("avatar_rig_missing");
    rest.set(head.rotation.x, head.rotation.y, head.rotation.z);
    head.getWorldPosition(center);
    // Framing is calibrated to this asset's MPFB head rig, in metres.
    faceHeight = 0.26;
    center.y += 0.09;
    model.traverse((node) => {
      if (
        !(node instanceof Mesh) ||
        !node.morphTargetInfluences ||
        !node.morphTargetDictionary
      )
        return;
      const {
        jawOpen: jaw,
        eyeBlinkLeft: left,
        eyeBlinkRight: right,
      } = node.morphTargetDictionary;
      morphs.push({ weights: node.morphTargetInfluences, jaw, left, right });
    });
    if (!morphs.some(({ jaw }) => jaw !== undefined))
      throw new Error("avatar_speech_rig_missing");
    observer = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      frames.request();
    });
    observer.observe(canvas);
    resizeObserver = new ResizeObserver(() => {
      needsResize = true;
      frames.request();
    });
    resizeObserver.observe(canvas);
    document.addEventListener("visibilitychange", frames.request);
    return {
      setNarration: (audio, source, onWave) => {
        narration?.dispose();
        narration =
          audio && source
            ? followNarration(audio, source, frames.request, onWave)
            : undefined;
        frames.request();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
