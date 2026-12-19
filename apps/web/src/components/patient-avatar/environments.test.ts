import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { environments, asSceneUrl, readPreference } from "./environments";
import { Group, PerspectiveCamera, Vector3, type BufferGeometry } from "three";
import { listenerGeometry } from "./listeners";
import { buildScenery, lens, placeSpeaker } from "./scenery";
import { framePatient, framings } from "./camera";
import { seatGeometry } from "./seating";
import { articulation, measureFrames, shapes, step } from "./articulation";
import { speechHints } from "./speechHints";

afterEach(() => vi.unstubAllGlobals());

it.each(environments)(
  "loads bounded local WebP assets and a solid relief behind the speaker for %s",
  (id) => {
    const limits = { small: 16, room: 512, seat: 288, still: 384, guide: 288 };
    for (const asset of Object.keys(limits) as Array<keyof typeof limits>) {
      const path = asSceneUrl(id, asset);
      expect(path).toMatch(/^\/avatars\/scenes\/[a-z-]+\.webp$/);
      const data = readFileSync(
        new URL("../../../public" + path, import.meta.url),
      );
      expect(data.toString("ascii", 8, 12)).toBe("WEBP");
      expect(data.length).toBeLessThanOrEqual(limits[asset] * 1024);
    }
    const geometry = buildScenery(id);
    const coords = geometry.getAttribute("position");
    const depths = Array.from(
      { length: coords.count },
      (_, i) => lens.distance - coords.getZ(i),
    );
    expect(Math.min(...depths)).toBeGreaterThan(2);
    expect(Math.max(...depths)).toBeLessThan(28);
    expect(Math.max(...depths) - Math.min(...depths)).toBeGreaterThan(1);
    expect(geometry.index!.count / 3).toBeLessThan(13000);
    geometry.dispose();
  },
);

it("never treats stored strings as URLs or unvalidated theme identifiers", () => {
  const saved = vi.fn();
  vi.stubGlobal("localStorage", { getItem: saved });
  for (const item of [
    "{",
    null,
    '{"id":"https://invalid/","match":true}',
    '{"id":"bench","match":"false"}',
  ]) {
    saved.mockReturnValueOnce(item);
    expect(readPreference()).toBeNull();
  }
  saved.mockImplementationOnce(() => {
    throw new Error("denied");
  });
  expect(readPreference()).toBeNull();
  saved.mockReturnValueOnce('{"id":"bench","match":false,"extra":"test"}');
  expect(readPreference()).toEqual({ id: "bench", match: false });
});

it("distinguishes visible English and French sounds and rejects unbounded prompts", () => {
  expect(speechHints({ text: "This. Feel", language: "en-US" })).toEqual([
    "TH",
    "I",
    "SS",
    "pause",
    "FF",
    "I",
    "L",
  ]);
  expect(speechHints({ text: "Je veux, moi", language: "fr-CH" })).toEqual([
    "CH",
    "E",
    "FF",
    "U",
    "pause",
    "PP",
    "U",
    "aa",
  ]);
  expect(speechHints({ text: "Je veux", language: "de" })).toEqual([]);
  expect(speechHints({ text: "I ".repeat(3000), language: "en" })).toEqual([]);
});

it("holds silence on the media clock and does not stretch a phoneme across a long pause", async () => {
  const samples = new Float32Array(48000);
  for (let i = 0; i < 6400; i++) {
    const x = (Math.sin(i * 0.22) + Math.sin(i * 0.61)) * 0.14;
    samples[1600 + i] = samples[39200 + i] = x;
  }
  const pcm = {
    getChannelData: () => samples,
    length: samples.length,
    numberOfChannels: 1,
  };
  const track = await articulation(pcm, measureFrames(pcm), () => true, {
    text: "feel. this",
    language: "en",
  });
  expect(track).toBeDefined();
  let th = 0,
    lateral = 0;
  for (let i = 0; i < 300; i++) {
    const lips = track!(i * step)!.lips;
    const sum = shapes.reduce((n, k) => n + lips[k], 0);
    expect(sum).toBeLessThanOrEqual(1.000001);
    if (i > 60 && i < 230) expect(sum).toBe(0);
    if (i > 240) th = Math.max(th, lips.TH);
    if (i < 60) lateral = Math.max(lateral, lips.L);
  }
  expect(th).toBeGreaterThan(0.1);
  expect(lateral).toBeGreaterThan(0.1);
  expect(track!(0.28)).toEqual(track!(0.28));
  expect(track!(3)).toBeUndefined();
});

it.each(environments)(
  "keeps %s furniture grounded with finite UVs and independent parts",
  (id) => {
    const { geometry, feet } = seatGeometry(id);
    try {
      geometry.computeBoundingBox();
      const box = geometry.boundingBox!;
      expect(box.min.y).toBeCloseTo(lens.floor, 5);
      expect(box.max.y - box.min.y).toBeGreaterThan(0.38);
      expect(box.max.z - box.min.z).toBeGreaterThan(0.65);
      expect(box.max.x - box.min.x).toBeGreaterThan(0.85);
      expect(geometry.userData.parts.length).toBeGreaterThanOrEqual(2);
      verifyClosedSections(geometry);
      expect(feet.length).toBeGreaterThanOrEqual(3);
      expect(geometry.index!.count / 3).toBeLessThan(10500);
      const vertices = geometry.getAttribute("position");
      expect(
        geometry.index!.array.every((n) => n >= 0 && n < vertices.count),
      ).toBe(true);
      expect(geometry.getAttribute("normal").array.every(Number.isFinite)).toBe(
        true,
      );
      expect(
        geometry.getAttribute("uv").array.every((v) => v >= 0 && v <= 1),
      ).toBe(true);
    } finally {
      geometry.dispose();
    }
  },
);

it.each(environments)(
  "holds both feet and the crown inside %s at either camera limit",
  (id) => {
    const actor = new Group();
    placeSpeaker(actor, id);
    actor.updateMatrixWorld();
    const camera = new PerspectiveCamera(22, 1, 0.04, 28);
    const { left, eye, focal, distance, width, height, horizon, floor } = lens;
    const project = (x: number, y: number, depth: number) =>
      new Vector3(
        left + ((x - width / 2) * depth) / focal,
        eye + ((horizon - y) * depth) / focal,
        distance - depth,
      );
    const shoes = [
      [705, 879],
      [749, 886],
      [872, 929],
      [949, 888],
    ].map(([x, y]) =>
      project(x, y, ((eye - floor) * focal) / (y - horizon)).applyMatrix4(
        actor.matrixWorld,
      ),
    );
    const crown = new Vector3(-0.024, 0.265, 0).applyMatrix4(actor.matrixWorld);
    for (const point of shoes) expect(point.y).toBeCloseTo(floor, 6);
    for (const aspect of [1.05, 1.22, 16 / 9, 1.79])
      for (const view of framings) {
        for (const side of [-1, 1])
          for (const time of view === "dialogue" ? [0, 4.2, 8.4] : [0]) {
            framePatient(
              camera,
              actor,
              view,
              aspect,
              side * 0.038,
              side * 0.015,
              id === "ritual" || view === "dialogue",
              time,
            );
            camera.updateMatrixWorld();
            for (const p of view === "wide" ? [...shoes, crown] : [crown]) {
              const q = p.clone().project(camera);
              expect(Math.max(Math.abs(q.x), Math.abs(q.y))).toBeLessThan(
                0.998,
              );
            }
            for (const d of [2.15, 22]) {
              const tl = project(0, 0, d).project(camera),
                br = project(width, height, d).project(camera);
              expect(tl.x).toBeLessThan(-1);
              expect(tl.y).toBeGreaterThan(1);
              expect(br.x).toBeGreaterThan(1);
              expect(br.y).toBeLessThan(-1);
            }
          }
      }
  },
);

it.each(environments)(
  "slides past the listener in %s while holding the speaker's eyes in place",
  (id) => {
    const actor = new Group();
    placeSpeaker(actor, id);
    actor.updateMatrixWorld();
    const eye = new Vector3(-0.018, 0.133, 0.071).applyMatrix4(
      actor.matrixWorld,
    );
    const shoulder = new Vector3(-0.386, 0.05, lens.distance - 1.28);
    const camera = new PerspectiveCamera(22, 1, 0.04, 28);
    const sample = (time: number) => {
      framePatient(camera, actor, "dialogue", 16 / 9, 0, 0, true, time);
      camera.updateMatrixWorld();
      const anchor = eye.clone().project(camera);
      return {
        x: anchor.x,
        y: anchor.y,
        near: shoulder.clone().project(camera).x,
        z: camera.position.z,
      };
    };
    const a = sample(0),
      b = sample(4.2),
      c = sample(8.4);
    expect(c.x).toBeCloseTo(a.x, 7);
    expect(c.y).toBeCloseTo(a.y, 7);
    expect(Math.abs(c.near - a.near)).toBeGreaterThan(0.035);
    expect(b.z).toBeCloseTo((c.z + a.z) * 0.5, 7);
    expect(sample(120)).toEqual(c);
    expect(sample(4.2)).toEqual(b);
    expect(sample(0)).toEqual(a);
    framePatient(camera, actor, "wide", 16 / 9, 0, 0, true, 8.4);
    expect(camera.position.z).toBe(lens.distance);
  },
);

// Every edge has exactly two incident faces with opposite winding. A
// duplicated seam that merely looks sealed in a straight-on shot fails.
function verifyClosedSections(geometry: BufferGeometry) {
  const n = geometry.getAttribute("position").count;
  const indices = geometry.index!;
  const edges = new Set<number>();
  for (let i = 0; i < indices.count; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = indices.getX(i + j),
        b = indices.getX(i + ((j + 1) % 3));
      if (a === b || a >= n || b >= n) throw Error("Invalid triangle");
      edges.add(a * n + b);
    }
  }
  expect(edges.size).toBe(indices.count);
  for (const e of edges)
    if (!edges.has((e % n) * n + Math.floor(e / n)))
      throw Error("Unpaired seam");
}

it.each([true, false])(
  "builds a seated, independently articulated listener (therapist %s)",
  (therapist) => {
    const meshes = listenerGeometry(therapist);
    try {
      for (const g of Object.values(meshes)) {
        verifyClosedSections(g);
        for (const name of ["position", "color", "normal"])
          expect(g.getAttribute(name).array.every(Number.isFinite)).toBe(true);
        expect(g.getAttribute("uv").array.every((v) => v >= 0 && v <= 1)).toBe(
          true,
        );
        g.computeBoundingBox();
        const { min, max } = g.boundingBox!;
        expect(min.y).toBeGreaterThanOrEqual(lens.floor - 0.00001);
        expect(max.z - min.z).toBeGreaterThan(0.2);
        expect(max.z).toBeLessThan(lens.distance - 1.7);
      }
      expect(meshes.Head.boundingBox!.max.y).toBeGreaterThan(lens.eye);
      for (const body of [meshes.Clothing, meshes.Stool])
        expect(body.boundingBox!.min.y).toBeCloseTo(lens.floor, 5);
    } finally {
      Object.values(meshes).forEach((g) => g.dispose());
    }
  },
);
