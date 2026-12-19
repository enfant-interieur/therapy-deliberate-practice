import {
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Texture,
  SkinnedMesh,
  type BufferGeometry,
  type Group,
  type Material,
  type Skeleton,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { expression } from "./expression";
import type { Articulation } from "./articulation";

function release(root: Group) {
  const materials = new Set<Material>(),
    geometries = new Set<BufferGeometry>();
  const textures = new Set<Texture>(),
    skeletons = new Set<Skeleton>();
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    geometries.add(node.geometry);
    for (const m of Array.isArray(node.material)
      ? node.material
      : [node.material]) {
      materials.add(m);
      for (const value of Object.values(m))
        if (value instanceof Texture) textures.add(value);
    }
    if (node instanceof SkinnedMesh) skeletons.add(node.skeleton);
  });
  const images = new Set<ImageBitmap>();
  for (const texture of textures) {
    if (
      typeof ImageBitmap !== "undefined" &&
      texture.image instanceof ImageBitmap
    )
      images.add(texture.image);
    texture.dispose();
  }
  images.forEach((image) => image.close());
  materials.forEach((m) => m.dispose());
  geometries.forEach((g) => g.dispose());
  skeletons.forEach((s) => s.dispose());
}

// Preserve the authored complexion and the occlusion inside the mouth.
// Use broader diffuse highlights on skin, narrower ones on corneas and hair.
function shade(original: MeshBasicMaterial) {
  const eye = original.name === "Iris",
    hair = original.name === "VioletLocks";
  const material = new MeshStandardMaterial({
    name: original.name,
    map: original.map,
    color: original.color,
    vertexColors: original.vertexColors,
    roughness: eye
      ? 0.28
      : hair
        ? 0.54
        : original.name === "Knit"
          ? 0.93
          : 0.73,
    metalness: 0,
    side: DoubleSide,
    alphaTest: original.alphaTest,
    alphaToCoverage: original.alphaTest > 0,
  });
  if (material.map) material.map.anisotropy = 4;
  if (original.name === "Complexion" || eye)
    material.color.multiplyScalar(0.85);
  return material;
}

function prepare(root: Group) {
  const head = root.getObjectByName("Head");
  if (!head) throw new Error("avatar_rig_missing");
  const portrait = Boolean(root.getObjectByName("VioletPortrait"));
  const rest = head.rotation.clone();
  const torso = root.getObjectByName("CardiganAndTorso");
  const breathing = [head, torso, root.getObjectByName("BentSleeves")].flatMap(
    (node) => (node ? [{ node, y: node.position.y }] : []),
  );
  const channels: {
    weights: number[];
    keys: [string, number][];
    jaw: boolean;
  }[] = [];
  const replacements = new Map<MeshBasicMaterial, MeshStandardMaterial>();
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const m = node.material;
    node.castShadow = true;
    node.receiveShadow = m.name === "Knit";
    if (portrait && m instanceof MeshBasicMaterial && m.map) {
      if (!replacements.has(m)) replacements.set(m, shade(m));
      node.material = replacements.get(m)!;
    }
    if (!portrait && m instanceof MeshStandardMaterial) {
      if (m.name === "Human.high-poly") m.roughness = 0.32;
      if (m.name === "Human.teeth_base" || m.name === "Human.tongue01")
        m.color.multiplyScalar(m.name === "Human.teeth_base" ? 0.32 : 0.17);
    }
    if (node.morphTargetDictionary && node.morphTargetInfluences) {
      channels.push({
        weights: node.morphTargetInfluences,
        keys: Object.entries(node.morphTargetDictionary),
        jaw:
          node.name === "Incisors" ||
          ["Human.teeth_base", "Human.tongue01"].includes(m.name),
      });
    }
  });
  replacements.forEach((_, old) => old.dispose());
  if (!channels.some(({ keys }) => keys.some(([key]) => key === "viseme_aa")))
    throw new Error("avatar_speech_rig_missing");
  return {
    root,
    seated: Boolean(torso),
    pose(time: number, motion?: Articulation) {
      const face = expression(time, motion, portrait);
      for (const channel of channels) {
        for (const [key, index] of channel.keys) {
          channel.weights[index] =
            (face.weights[key] ?? 0) +
            (channel.jaw && key === "jawOpen" ? face.lowerJaw : 0);
        }
      }
      for (const { node, y } of breathing)
        node.position.y = y + face.breath * (node === head ? 1 : 0.65);
      head.rotation.set(
        rest.x + face.pitch,
        rest.y + face.yaw,
        rest.z + face.roll,
      );
    },
    dispose: () => release(root),
  };
}

export async function loadSpeaker(bytes: ArrayBuffer, signal: AbortSignal) {
  const { scene } = await new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes, "");
  try {
    signal.throwIfAborted();
    return prepare(scene);
  } catch (error) {
    release(scene);
    throw error;
  }
}
