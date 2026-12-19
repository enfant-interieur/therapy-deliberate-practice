import {
  Vector3,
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
import type { Sunlight } from "./sunlight";
import { portraitMaterial } from "./surface-lighting";
import posture from "./posture.json";
import { expression, listenerTurn } from "./expression";
import { isCharacter } from "./cast";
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

function prepare(root: Group, sun: Sunlight) {
  const head = root.getObjectByName("Head");
  if (!head) throw new Error("avatar_rig_missing");
  const identity = root.getObjectByName("PatientPortrait");
  const portrait = Boolean(identity || root.getObjectByName("VioletPortrait"));
  const id: unknown = identity?.userData.patient;
  const person = isCharacter(id) ? id : "violet";
  const rest = head.rotation.clone();
  const chin = new Vector3();
  const facePart = root.getObjectByName("Face");
  const complexion =
    facePart instanceof Mesh && facePart.material instanceof MeshBasicMaterial
      ? facePart.material.map
      : undefined;
  let jawTip = 0;
  if (portrait && facePart instanceof Mesh) {
    const positions = facePart.geometry.getAttribute("position");
    for (let i = 1; i < positions.count; i++)
      if (positions.getY(i) < positions.getY(jawTip)) jawTip = i;
  }
  const torso = root.getObjectByName("CardiganAndTorso");
  const restPosition = head.position.clone();
  const channels: {
    weights: number[];
    keys: [string, number][];
    jaw: boolean;
  }[] = [];
  let enamel: MeshBasicMaterial | undefined;
  const replacements = new Map<MeshBasicMaterial, MeshStandardMaterial>();
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const m = node.material;
    if (m instanceof MeshBasicMaterial && m.name === "Enamel") enamel = m;
    node.castShadow = true;
    node.receiveShadow = m.name === "Knit" || m.name === "KnitCollar";
    if (portrait && m instanceof MeshBasicMaterial && m.map) {
      if (!replacements.has(m))
        replacements.set(
          m,
          portraitMaterial(
            m,
            sun,
            chin,
            node.geometry.hasAttribute("_surface"),
            node.geometry.hasAttribute("_neck") ? complexion : undefined,
          ),
        );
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
    pose(time: number, motion?: Articulation, accompanied = false) {
      const face = expression(time, motion, portrait, person);
      if (accompanied) {
        face.weights.eyeLookInLeft += listenerTurn.gaze;
        face.weights.eyeLookOutRight += listenerTurn.gaze;
        face.yaw += listenerTurn.yaw;
      }
      if (enamel) {
        // The upper lip shades the teeth on rounded vowels and while
        // approaching closure. Open vowels expose the central incisors.
        const lips = motion?.lips;
        const light = lips
          ? 0.46 +
            0.42 *
              Math.min(
                1,
                lips.E +
                  lips.I +
                  lips.aa +
                  lips.FF +
                  lips.SS +
                  0.43 * (lips.L + lips.TH + lips.kk) +
                  0.2 * lips.O,
              )
          : 0.46;
        enamel.color.setRGB(light, light * 0.94, light * 0.88);
      }
      for (const channel of channels) {
        for (const [key, index] of channel.keys) {
          channel.weights[index] =
            (face.weights[key] ?? face.posture[key] ?? 0) +
            (channel.jaw && key === "jawOpen" ? face.lowerJaw : 0);
        }
      }
      // Use the same displacement at the cervical joint as the collar.
      if (torso) {
        const { breathIn, leanForward } = face.posture;
        const a = posture.breathIn,
          b = posture.leanForward;
        head.position.set(
          restPosition.x + a[0] * breathIn + b[0] * leanForward,
          restPosition.y + a[1] * breathIn + b[1] * leanForward,
          restPosition.z + a[2] * breathIn + b[2] * leanForward,
        );
      }
      head.rotation.set(
        rest.x + face.pitch,
        rest.y + face.yaw,
        rest.z + face.roll,
      );
      // The jaw hinge and the vowel targets both carry the underside of
      // the chin. Keep soft contact attached during nods and open vowels.
      if (portrait && facePart instanceof Mesh) {
        facePart.getVertexPosition(jawTip, chin);
        facePart.localToWorld(chin);
      } else head.localToWorld(chin.set(-0.002, -0.018, 0.069));
    },
    dispose: () => release(root),
  };
}

export async function loadSpeaker(
  bytes: ArrayBuffer,
  signal: AbortSignal,
  sun: Sunlight,
) {
  const { scene } = await new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes, "");
  try {
    signal.throwIfAborted();
    return prepare(scene, sun);
  } catch (error) {
    release(scene);
    throw error;
  }
}
