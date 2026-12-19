// Use the actual web meshes, lens transforms, body rig and speech analyser.
// The short-lived export bundle runs in Node without a canvas or network.
import { Group, Color } from "three";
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
import { expression } from "../../../apps/web/src/components/patient-avatar/expression.ts";
import { line } from "../demo-line.mjs";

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
function stage(id, poses, fps) {
  const actor = new Group();
  placeSpeaker(actor, id);
  const room = buildScenery(id);
  const seating = buildSeating(id, undefined, actor);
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
export async function authoringData(channel) {
  const cast = characters.map((id) => ({
      id,
      name: characterName[id],
      poses: [],
    })),
    fps = 24;
  if (channel) {
    const source = {
      length: channel.length,
      numberOfChannels: 1,
      getChannelData: () => channel,
    };
    const at = await articulation(source, measureFrames(source), () => true, {
      text: line,
      language: "en",
    });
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
  };
}
