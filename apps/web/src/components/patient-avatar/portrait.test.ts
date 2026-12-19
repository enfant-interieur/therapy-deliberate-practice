import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { expression } from "./expression";

type Mesh = {
  name: string;
  extras?: { targetNames: string[] };
  primitives: {
    indices: number;
    targets?: { POSITION: number; NORMAL?: number }[];
  }[];
};

it("ships a self-contained, bounded seated patient with matching controls on the face, mouth and eyes", () => {
  const bytes = readFileSync(
    new URL("../../../public/avatars/patient-violet.glb", import.meta.url),
  );
  expect(bytes.toString("ascii", 0, 4)).toBe("glTF");
  expect(bytes.length).toBeLessThanOrEqual(2 * 1024 * 1024);
  const asset: {
    meshes: Mesh[];
    nodes: { name: string }[];
    accessors: { count: number }[];
    buffers: { uri?: string }[];
    images: { uri?: string }[];
  } = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
  expect([...asset.buffers, ...asset.images].every((item) => !item.uri)).toBe(
    true,
  );
  const names = asset.nodes.map((n) => n.name);
  expect(names).toEqual(
    expect.arrayContaining([
      "Head",
      "VioletPortrait",
      "CardiganAndTorso",
      "SeatedDenim",
      "LacedShoes",
      "BentSleeves",
      "HandsAndFingers",
    ]),
  );
  const prims = asset.meshes.flatMap((m) => m.primitives);
  expect(prims.length).toBeLessThanOrEqual(16);
  const count = prims.reduce((n, p) => n + asset.accessors[p.indices].count, 0);
  expect(count / 3).toBeLessThanOrEqual(68000);
  const controls = (name: string) =>
    asset.meshes.find((m) => m.name === name)?.extras?.targetNames;
  const face = controls("Face");
  expect(face?.slice().sort()).toEqual(
    Object.keys(expression(0, undefined, true).weights).sort(),
  );
  expect(face?.filter((key) => key.startsWith("viseme_"))).toHaveLength(14);
  expect(face).toEqual(
    expect.arrayContaining(["viseme_TH", "viseme_L", "viseme_kk"]),
  );
  expect(names).toContain("Flyaways");
  expect(controls("BentSleeves")).toEqual(["breathIn", "leanForward"]);
  expect(controls("CardiganAndTorso")).toEqual(controls("BentSleeves"));
  expect(controls("HandsAndFingers")).toEqual(["handPress"]);
  expect(controls("SeatedDenim")).toBeUndefined();
  expect(controls("LacedShoes")).toBeUndefined();
  const posture = Object.keys(expression(0).posture);
  for (const mesh of asset.meshes.filter((m) =>
    /^(Face|EyeLeft|EyeRight)$/.test(m.name),
  )) {
    for (const target of mesh.primitives[0].targets ?? []) {
      expect(target.NORMAL).toBeDefined();
      expect(asset.accessors[target.NORMAL!].count).toBe(
        asset.accessors[target.POSITION].count,
      );
    }
  }
  for (const mesh of asset.meshes) {
    const channels = mesh.extras?.targetNames ?? [];
    expect(
      channels.every((name) => face?.includes(name) || posture.includes(name)),
    ).toBe(true);
    for (const p of mesh.primitives)
      expect(p.targets?.length ?? 0).toBe(channels.length);
  }
  for (const part of ["Incisors", "Palate", "CraniumAndEars"])
    expect(controls(part)).toEqual(
      expect.arrayContaining(["jawOpen", "viseme_aa", "viseme_O"]),
    );
  for (const side of ["Left", "Right"])
    expect(controls("Eye" + side)).toEqual(
      expect.arrayContaining([
        "eyeBlink" + side,
        "eyeLookIn" + side,
        "eyeLookOut" + side,
      ]),
    );
});

it("starts the portrait centred, closes both lids, and preserves the legacy calibration", () => {
  const front = expression(0, undefined, true);
  expect(front.yaw).toBe(0);
  expect(Object.values(front.weights).every((w) => w === 0)).toBe(true);
  const blink = expression(1.87, undefined, true);
  expect(blink.weights.eyeBlinkLeft).toBe(1);
  expect(blink.weights.eyeBlinkRight).toBe(1);
  expect(expression(2.21, undefined, true).weights.eyeBlinkLeft).toBe(0);
  expect(expression(0).weights.eyeBlinkLeft).toBeCloseTo(0.134);
  expect(expression(0).yaw).toBeCloseTo(0.018);
});
