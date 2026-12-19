// Use the actual web meshes, lens transforms, body rig and speech analyser.
// The short-lived export bundle runs in Node without a canvas or network.
import { Group, Color, LightProbe, HemisphereLight, Vector3 } from "three";
import { Sunlight } from "../../../apps/web/src/components/patient-avatar/sunlight.ts";
import {
  environments,
  physicalSet,
} from "../../../apps/web/src/components/patient-avatar/locations.ts";
import {
  listenerGeometry,
  listenerPivot,
} from "../../../apps/web/src/components/patient-avatar/listeners.ts";
import {
  buildScenery,
  placeSpeaker,
  lens,
  lighting,
  setFill,
} from "../../../apps/web/src/components/patient-avatar/scenery.ts";
import {
  cameraGate,
  dialogueDolly,
  framings,
} from "../../../apps/web/src/components/patient-avatar/camera.ts";
import { buildSeating } from "../../../apps/web/src/components/patient-avatar/seating.ts";
import posture from "../../../apps/web/src/components/patient-avatar/posture.json";
import {
  articulation,
  measureFrames,
  rate,
} from "../../../apps/web/src/components/patient-avatar/articulation.ts";
import {
  characters,
  characterName,
} from "../../../apps/web/src/components/patient-avatar/cast.ts";
import {
  expression,
  listenerTurn,
} from "../../../apps/web/src/components/patient-avatar/expression.ts";
import { line } from "../demo-line.mjs";
import { examples, excerpts } from "../demo-cast.mjs";

const channel = (geometry, name) =>
  Array.from(geometry.getAttribute(name)?.array ?? []);
function mesh(geometry, name) {
  const uv = channel(geometry, "uv"),
    projected = channel(geometry, "projection");
  for (let i = 0; i < projected.length; i += 3)
    uv.push(
      projected[i] / projected[i + 2],
      projected[i + 1] / projected[i + 2],
    );
  return {
    name,
    vertices: channel(geometry, "position"),
    faces: Array.from(geometry.index.array),
    color: channel(geometry, "color"),
    uv,
  };
}
// Recover the corresponding directional radiance for Cycles. The linear
// gradient integrates to the web renderer's hemisphere after convolution
// with a cosine lobe. Rotate from the scene's Y-up coordinates to Z-up.
export function worldMap(id) {
  const sky = new HemisphereLight(),
    probe = new LightProbe();
  setFill(id, sky, probe);
  const top = new Vector3().fromArray(sky.color.toArray());
  const bottom = new Vector3().fromArray(sky.groundColor.toArray());
  const width = 128,
    height = 64;
  const d = new Vector3(),
    lit = new Vector3(),
    base = new Vector3();
  const rgbe = Buffer.alloc(width * height * 4);
  let offset = 0;
  for (let j = 0; j < height; j++) {
    const t = (Math.PI * (j + 0.5)) / height;
    for (let i = 0; i < width; i++) {
      const phi = Math.PI * (1 - (2 * (i + 0.5)) / width);
      d.set(
        Math.sin(t) * Math.cos(phi),
        Math.cos(t),
        -Math.sin(t) * Math.sin(phi),
      );
      base
        .lerpVectors(bottom, top, 0.5 + 0.75 * d.y)
        .multiplyScalar(sky.intensity / Math.PI);
      probe.sh
        .getAt(d, lit)
        .multiplyScalar(probe.intensity)
        .add(base)
        .max(zero);
      const peak = Math.max(lit.x, lit.y, lit.z, 1e-8);
      const exponent = Math.floor(Math.log2(peak)) + 1;
      const gain = 2 ** (8 - exponent);
      for (const channel of [lit.x, lit.y, lit.z])
        rgbe[offset++] = Math.floor(channel * gain);
      rgbe[offset++] = 128 + exponent;
    }
  }
  return Buffer.concat([
    Buffer.from(
      "#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y " +
        height +
        " +X " +
        width +
        "\n",
    ),
    rgbe,
  ]);
}
const zero = new Vector3();
function stage(id, poses, fps) {
  const actor = new Group();
  placeSpeaker(actor, id);
  const room = buildScenery(id);
  const sun = new Sunlight();
  const seating = buildSeating(id, undefined, actor, sun);
  const meshes = [mesh(room, "Landscape")];
  for (const node of seating.group.children) {
    if (node.name !== "Floor") meshes.push(mesh(node.geometry, node.name));
  }
  const shots = framings.map((view) => ({
    view,
    ...cameraGate(
      view,
      16 / 9,
      actor.position.x,
      id === "ritual" || view === "dialogue",
    ),
  }));
  const profile = lighting[id];
  const light = { ...profile };
  for (const key of ["key", "sky", "bounce", "rim"])
    light[key] = new Color(profile[key]).toArray();
  const position = actor.position.toArray();
  room.dispose();
  seating.dispose();
  sun.dispose();
  return {
    id,
    physical: physicalSet(id),
    position,
    scale: actor.scale.x,
    shots,
    dolly: poses.map((_, i) => dialogueDolly(i / fps, actor)),
    light,
    meshes,
  };
}
const fps = 24;
const newActor = (id) => ({ id, name: characterName[id], poses: [] });
async function animateCast(channel, cast, cue) {
  const source = {
    length: channel.length,
    numberOfChannels: 1,
    getChannelData: () => channel,
  };
  const at = await articulation(source, measureFrames(source), () => true, cue);
  if (!at) throw Error("Example audio analysis failed");
  for (let i = 0; i < Math.ceil((fps * source.length) / rate); i++) {
    const t = i / fps;
    const motion = at(t);
    for (const person of cast) {
      const face = expression(t, motion, true, person.id);
      const joint = posture.breathIn.map(
        (v, i) =>
          v * face.posture.breathIn +
          posture.leanForward[i] * face.posture.leanForward,
      );
      person.poses.push({ ...face, joint });
    }
  }
}

// Keep one example shared for comparing layer geometry. In the extra
// performances each performer has two scripts, separate curves and audio.
export async function personalTake(channel, id, language) {
  const person = newActor(id);
  const text = examples[id][language];
  await animateCast(channel, [person], { text, language });
  const { room, cut, view } = excerpts[id];
  // Show each person once alone and once from behind their listener.
  const shot =
    language === "en" ? view : view === "dialogue" ? "close" : "dialogue";
  return {
    ...person,
    room,
    language,
    text,
    shot,
    cut: 1 + Math.round(fps * cut),
  };
}

export async function authoringData(channel) {
  const cast = characters.map(newActor);
  if (channel) await animateCast(channel, cast, { text: line, language: "en" });
  const listeners = {};
  for (const role of ["therapist", "forest-listener"]) {
    const parts = listenerGeometry(role === "therapist");
    listeners[role] = Object.entries(parts).map(([name, geometry]) =>
      mesh(geometry, name),
    );
    Object.values(parts).forEach((shape) => shape.dispose());
  }
  return {
    cast,
    fps,
    lens,
    sets: environments.map((id) => stage(id, cast[0].poses, fps)),
    listeners,
    pivot: listenerPivot().toArray(),
    listenerTurn,
  };
}
