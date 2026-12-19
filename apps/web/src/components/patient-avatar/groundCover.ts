import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  type Vector3,
} from "three";
import optics from "./optics.json";

// Local tufts interrupt the silhouette at the points where shoes and wood
// press into turf. Only the two grass settings need this near-ground detail.
export function grassGeometry(
  id: "meadow" | "oak",
  shoes: Vector3[],
  supports: Vector3[],
) {
  const field = id === "meadow";
  const palette = (
    field
      ? [0x46401f, 0x746333, 0xa18348, 0x656124, 0x7f703e, 0x566025, 0xb49453]
      : [0x49551c, 0x859538, 0x867124, 0x66571d, 0x979840, 0x67762c, 0x45541a]
  ).map((tint) => new Color(tint));
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  // One stable distribution per setting, including after a remount.
  let seed = field ? 416 : 1907;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const root = optics.floor - 0.0023;
  const vertex = (
    x: number,
    y: number,
    z: number,
    tint: Color,
    light: number,
  ) => {
    positions.push(x, y, z);
    colors.push(tint.r * light, tint.g * light, tint.b * light);
  };
  function tuft(x: number, z: number, height: number, exposure: number) {
    const count = 3 + Math.floor(5 * random());
    const bias = 0.56 * random() - 0.28;
    for (let j = 0; j < count; j++) {
      const azimuth = 6.283185 * random();
      const h = height * (0.56 + 0.55 * random());
      const radius = h * (0.35 + random() * 0.7);
      const dx = radius * (Math.cos(azimuth) + bias);
      const dz = radius * Math.sin(azimuth);
      const w = (0.0005 + 0.00083 * random()) * (field ? 0.88 : 1.12);
      const color = palette[Math.floor(random() * palette.length)];
      const u = x + dx * 0.13,
        v = z + dz * 0.13;
      const base = positions.length / 3;
      vertex(u - w, root, v, color, exposure * 0.28);
      vertex(u + w, root, v, color, exposure * 0.28);
      vertex(
        u + dx * 0.32 - w * 0.77,
        root + h * 0.68,
        v + dz * 0.32,
        color,
        exposure * 0.56,
      );
      vertex(
        u + dx * 0.32 + w * 0.77,
        root + h * 0.68,
        v + dz * 0.32,
        color,
        exposure * 0.67,
      );
      vertex(u + dx, root + h, v + dz, color, exposure * 1.04);
      indices.push(
        base,
        base + 1,
        base + 2,
        base + 2,
        base + 1,
        base + 3,
        base + 2,
        base + 3,
        base + 4,
      );
    }
  }
  for (const p of shoes) {
    // Vary the spacing across the lawn so it reads as a patch of turf,
    // not a ring of identical blades tracing a shoe.
    const spread = 0.07 + random() * 0.11;
    const count = 7 + Math.floor(random() * 7);
    for (let i = 0; i < count; i++) {
      const x = p.x + (random() - 0.5) * spread * 1.6;
      const z = p.z + 0.033 + (random() - 0.46) * 0.29;
      tuft(
        x,
        z,
        (field ? 0.022 : 0.017) * (0.4 + 0.81 * random()),
        0.41 + 0.68 * random(),
      );
    }
  }
  for (const p of supports) {
    for (let i = 0; i < 17; i++) {
      const x = p.x + (random() - 0.5) * (field ? 0.145 : 0.31);
      const z = p.z + 0.02 + 0.079 * random();
      tuft(
        x,
        z,
        (field ? 0.032 : 0.019) * (0.46 + 0.68 * random()),
        0.43 + 0.57 * random(),
      );
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}
