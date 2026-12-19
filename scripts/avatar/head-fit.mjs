import { Surface, bell, ramp, clamp } from "./portrait-surface.mjs";
import { registration } from "./registration.mjs";
import template from "./fits/violet.json" with { type: "json" };

const landmarks = [
  // brows, glabella, bridge, tip, nostrils, malar eminences and chin
  9, 107, 105, 63, 336, 334, 296, 8, 168, 6, 195, 4, 1, 2, 98, 327, 49, 279,
  205, 425, 117, 346, 50, 280, 101, 330, 0, 17, 200,
];
const pupils = (p) => {
  const l = p[468],
    r = p[473];
  return l.map((v, j) => (v + r[j]) / 2);
};

// Fit the continuous skin, wet line, teeth and both corneas in the same
// anatomical coordinate system. Projective texture coordinates come from
// the portrait. The reconstructed surface and its pose are in metres.
export function fitHead(identity, reference, { eyes, contour, seam }) {
  if (!identity.contour) return;
  const { scale, depth, mouth, nose } = identity;
  const target = reference.landmarks,
    source = template.landmarks;
  const [cx, cy, cz] = pupils(target);
  const baseZ = pupils(source)[2];
  const anchors = [],
    depths = [];
  for (const index of landmarks) {
    const [x, y, z] = source[index],
      [u, v, w] = target[index];
    anchors.push([x, y, u, v]);
    // The relative landmark depth is less reliable than the traced outline.
    // Retain the hand-modelled relief and vary the broad planes very gently.
    depths.push([
      x,
      y,
      Math.max(-9, Math.min(9, (z - baseZ - scale * (w - cz)) * 0.22)),
    ]);
  }
  contour.forEach(([y, half], j) => {
    const [v, l, r] = identity.contour[j];
    for (const sign of [-1, 1]) {
      const x = 652 + sign * half;
      anchors.push([x, y, sign === -1 ? l : r, v]);
      depths.push([x, y, 0]);
    }
  });
  eyes.forEach(({ top, bottom, x, y }, side) => {
    const sites = identity.eyes[side];
    const [u, t, b] = sites[3];
    anchors.push([
      x,
      y,
      u,
      Math.min(b - 5, Math.max(t + 5, target[468 + 5 * side][1])),
    ]);
    top.forEach(([x, y], j) => {
      const [u, lo, hi] = sites[j];
      anchors.push([x, y, u, lo]);
      if (j !== 0 && j !== top.length - 1) anchors.push([...bottom[j], u, hi]);
    });
  });
  [577, 598, 627, 652, 675, 701, 727].forEach((x, j) => {
    anchors.push([x, seam(x), ...identity.lip[j]]);
  });
  const project = registration(anchors, 0.000004);
  const recover = registration(
    anchors.map(([x, y, u, v]) => [u, v, x, y]),
    0.00008,
  );
  const planes = registration(depths, 0.043);
  const image = (u, v, z) => [
    652 + (u - cx) * scale,
    415 + (v - cy) * scale,
    z * depth,
  ];
  const volume = (x, y, z) => {
    const bridge = bell(x - 652, y - 514, 53, 54);
    const lips = bell(x - 652, y - seam(x), 61, 22);
    const dz =
      (planes(x, y)[0] + (nose - 1) * 77 * bridge + (mouth - 1) * 17 * lips) *
      ramp(10, 130, z);
    return z + dz;
  };
  const spread = ((identity.lip.at(-1)[0] - identity.lip[0][0]) * scale) / 150;
  return { image, project, recover, volume, spread, depth, identity };
}

export class HeadPart extends Surface {
  constructor(fit, ...args) {
    super(...args);
    this.fit = fit;
    if (this.mat === "skin" || this.mat === "eye") this.surface = [];
  }
  sample(p) {
    if (!this.surface) return;
    const { x, y, z } = p;
    let values;
    if (this.mat === "eye") {
      const left = this.name === "EyeLeft";
      const dx = (x - (left ? 745 : 558)) / 54,
        dy = (y - (left ? 414 : 416)) / 52;
      // Normalised corneal coordinates follow the iris through a saccade.
      values = [
        0.5 + dx / 2,
        0.5 + dy / 2,
        Math.hypot(dx, dy),
        ramp(0.22, 0.38, dy),
      ];
    } else if (this.name !== "Face") {
      values = [0, 0, 0.91, 0.32];
    } else {
      const d = Math.abs(x - 652);
      const lip = ramp(
        1.22,
        0.78,
        Math.hypot(d / 72, (y - 615) / (y < 615 ? 21 : 30)),
      );
      const oil =
        0.91 * bell(d, y - 515, 43, 57) +
        0.43 * bell(d, y - 332, 94, 88) +
        0.32 * bell(d - 112, y - 484, 77, 46) +
        0.3 * bell(d, y - 698, 41, 20);
      const thin =
        0.61 * bell(d, y - 533, 51, 32) +
        0.62 * bell(d - 95, y - 414, 52, 25) +
        0.67 * lip;
      const shadow = Math.max(
        ramp(671, 736, y),
        ramp(154, 34, z) * ramp(461, 586, y),
      );
      values = [lip, oil, thin, Math.max(0.52 * shadow, p.lash ?? 0)];
    }
    for (const v of values) this.surface.push(Math.round(255 * clamp(v)));
  }
  vertex(p) {
    this.sample(p);
    if (!this.fit || p.registered) return super.vertex(p);
    const { x, y, z, u = x, v = y, move } = p;
    const { project, image, volume, spread, depth } = this.fit;
    const [a, b] = project(x, y);
    const [px, py, pz] = image(a, b, volume(x, y, z));
    const [tu, tv] = x === u && y === v ? [a, b] : project(u, v);
    const opening = clamp(1 + (spread - 1) * 0.7 - 0.18) + 0.18;
    const local = bell(x - 652, y - 615, 103, 85);
    return super.vertex({
      ...p,
      x: px,
      y: py,
      z: pz,
      u: tu,
      v: tv,
      move:
        move &&
        ((key) => {
          const d = move(key);
          if (!d) return;
          const [dx, dy, dz] = d;
          if (key.startsWith("eyeBlink") && dy) {
            // The lids close along the fitted rim, not the template's height.
            const q = image(...project(x + dx, y + dy), z);
            return [q[0] - px, q[1] - py, dz * depth];
          }
          return [
            dx * (1 + local * (spread - 1)),
            dy * (1 + local * (opening - 1)),
            dz * depth,
          ];
        }),
    });
  }
}
