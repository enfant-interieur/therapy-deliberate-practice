import {
  AmbientLight,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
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
import { expression } from "./expression";
import { adaptiveResolution, patientFrames } from "./patientFrames";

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
  data: ArrayBuffer,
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
  const camera = new PerspectiveCamera(23, 1, 0.03, 8);
  const key = new DirectionalLight(0xffece4, 2.22);
  key.position.set(-2.3, 2.6, 4.5);
  const rim = new DirectionalLight(0xffd1f1, 1.74);
  rim.position.set(2, 3, -4);
  const ambient = new AmbientLight(0xfff2f8, 1.64);
  scene.add(ambient, key, rim);

  let portrait = false;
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
    channels: [string, number][];
    inside: boolean;
  }> = [];
  const center = new Vector3();
  let faceHeight = 0;
  let head: import("three").Object3D | undefined;
  const rest = new Vector3();
  const active = () => narration?.active() ?? false;
  const resolution = adaptiveResolution();
  const paint = (now: number) => {
    if (!model || disposed) return;
    const pose = active() ? narration?.pose() : undefined;
    if (!pose) resolution.reset();
    else if (resolution.observe(now)) needsResize = true;
    if (needsResize && !resize()) return;
    const face = expression(pose?.time ?? 0, pose?.motion, portrait);
    for (const { weights, channels, inside } of morphs) {
      for (const [name, index] of channels)
        weights[index] =
          (face.weights[name] ?? 0) +
          (inside && name === "jawOpen" ? face.lowerJaw : 0);
    }
    if (head)
      head.rotation.set(
        rest.x + face.pitch,
        rest.y + face.yaw,
        rest.z + face.roll,
      );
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
        Math.max(faceHeight * 4.42, (faceHeight * 3.42) / camera.aspect),
    );
    camera.lookAt(center.x, center.y - faceHeight * 0.16, center.z);
    camera.updateProjectionMatrix();
    renderer.setDrawingBufferSize(
      width,
      height,
      resolution.scale *
        Math.min(
          devicePixelRatio,
          MAX_PIXEL_RATIO,
          MAX_BUFFER_WIDTH / width,
          MAX_BUFFER_HEIGHT / height,
        ),
    );

    return true;
  };
  const lost = (event: Event) => {
    event.preventDefault();
    onContextLost();
  };
  const visibilityChanged = () => {
    resolution.reset();
    frames.request();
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
    document.removeEventListener("visibilitychange", visibilityChanged);
    if (model) releaseModel(model);
    renderer.dispose();
  };
  signal.addEventListener("abort", dispose, { once: true });
  canvas.addEventListener("webglcontextlost", lost);
  try {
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
    // Keep the same head pivot and framing across cached asset generations.
    portrait = Boolean(model.getObjectByName("VioletPortrait"));
    if (portrait) {
      // The texture already includes studio lighting. Add only a soft
      // change in brightness as the cheeks and nose turn towards the key.
      ambient.color.set(0xffffff);
      ambient.intensity = 2.72;
      key.color.set(0xffffff);
      key.intensity = 0.53;
      rim.intensity = 0.16;
      const skin = model.getObjectByName("Face");
      if (skin instanceof Mesh && skin.material instanceof MeshBasicMaterial) {
        const baked = skin.material;
        skin.material = new MeshLambertMaterial({
          map: baked.map,
          side: baked.side,
          vertexColors: baked.vertexColors,
        });
        baked.dispose();
      }
    }
    faceHeight = 0.26;
    center.y += 0.09;
    model.traverse((node) => {
      if (
        !(node instanceof Mesh) ||
        !node.morphTargetInfluences ||
        !node.morphTargetDictionary
      )
        return;
      // Approximate the lips’ shadow inside the mouth without a per-frame
      // shadow pass. Keep the shared key light on the face and eyes.
      const material = node.material;
      if (
        material instanceof MeshStandardMaterial &&
        material.name === "Human.high-poly"
      ) {
        material.roughness = 0.32;
        material.color.setRGB(1, 0.93, 0.86);
      }
      const inside =
        material instanceof MeshStandardMaterial &&
        ["Human.teeth_base", "Human.tongue01"].includes(material.name);
      if (inside) {
        material.color.multiplyScalar(
          material.name === "Human.teeth_base" ? 0.32 : 0.17,
        );
        material.roughness = 1;
      }
      morphs.push({
        inside,
        weights: node.morphTargetInfluences,
        channels: Object.entries(node.morphTargetDictionary),
      });
    });
    if (
      !morphs.some(({ channels }) =>
        channels.some(([name]) => name === "viseme_aa"),
      )
    )
      throw new Error("avatar_speech_rig_missing");
    observer = new IntersectionObserver(([entry]) => {
      resolution.reset();
      visible = Boolean(entry?.isIntersecting);
      frames.request();
    });
    observer.observe(canvas);
    resizeObserver = new ResizeObserver(() => {
      needsResize = true;
      frames.request();
    });
    resizeObserver.observe(canvas);
    document.addEventListener("visibilitychange", visibilityChanged);
    return {
      setNarration: (audio, source, onWave) => {
        resolution.reset();
        narration?.dispose();
        narration =
          audio && source
            ? followNarration(
                audio,
                source,
                () => {
                  if (!active()) resolution.reset();
                  frames.request();
                },
                onWave,
              )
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
