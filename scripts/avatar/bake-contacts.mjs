// Short range ambient visibility on the assembled wardrobe. The hands,
// cuffs, lap and shoe openings are close enough to cast a stable contact
// shadow through the modest movements of this seated performance. The
// articulated head has its own moving shadow and is deliberately excluded.
import {
  BufferGeometry,
  Float32BufferAttribute,
  DoubleSide,
  Ray,
  Quaternion,
  Vector3,
} from "three";

const samples = 64;
const radius = 0.092;
const lift = 0.00085;
const up = new Vector3(0, 0, 1);
const probes = Array.from({ length: samples }, (_, j) => {
  const r = Math.sqrt((j + 0.5) / samples),
    angle = j * Math.PI * (3 - Math.sqrt(5));
  // A unit disk projected onto the cosine-weighted hemisphere.
  return new Vector3(
    r * Math.cos(angle),
    r * Math.sin(angle),
    Math.sqrt(1 - r * r),
  );
});

export function bakeContacts(meshes, MeshBVH) {
  const parts = meshes.filter((p) => p.fixed && p.mat === "wardrobe");
  const points = [],
    indices = [];
  for (const part of parts) {
    const start = points.length / 3;
    points.push(...part.positions);
    for (const i of part.indices) indices.push(start + i);
  }
  const geometry = new BufferGeometry()
    .setAttribute("position", new Float32BufferAttribute(points, 3))
    .setIndex(indices);
  const bvh = new MeshBVH(geometry, { maxLeafSize: 6 });
  const ray = new Ray(),
    q = new Quaternion(),
    n = new Vector3();
  for (const { positions, normals, rgb } of parts) {
    for (let i = 0; i < positions.length; i += 3) {
      n.fromArray(normals, i).normalize();
      q.setFromUnitVectors(up, n);
      ray.origin.fromArray(positions, i).addScaledVector(n, lift);
      let blocked = 0;
      for (const probe of probes) {
        ray.direction.copy(probe).applyQuaternion(q);
        const hit = bvh.raycastFirst(ray, DoubleSide, lift, radius);
        if (hit) blocked += (1 - hit.distance / radius) ** 2;
      }
      // The source wardrobe already includes soft directional light.
      // Modulate the residual light only, with a mild warm bounce.
      const weight = blocked / samples;
      rgb[i] *= 1 - 0.62 * weight;
      rgb[i + 1] *= 1 - 0.66 * weight;
      rgb[i + 2] *= 1 - 0.685 * weight;
    }
  }
  geometry.dispose();
}
