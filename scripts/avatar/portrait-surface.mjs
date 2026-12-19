// Model in portrait coordinates, with positive depth towards the learner.
// Use the portrait reference lens to fit the head. Place it in the wider
// calibrated scene at its anatomical joint. All runtime animation is in 3D.
export const clamp = (t) => Math.max(0, Math.min(1, t));
export const mix = (a, b, t) => a + (b - a) * t;
export function ramp(a, b, x) {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}
export const bell = (x, y, w, h) => Math.exp(-((x / w) ** 2 + (y / h) ** 2));
export function curve(points, x) {
  if (x <= points[0][0]) return points[0][1];
  const j = points.findIndex(([t]) => t >= x);
  if (j < 0) return points.at(-1)[1];
  const [a, y] = points[j - 1],
    [b, z] = points[j];
  const [left, p] = points[Math.max(0, j - 2)],
    [right, q] = points[Math.min(j + 1, points.length - 1)];
  const t = (x - a) / (b - a);
  return (
    mix(y, z, t * t * (3 - 2 * t)) +
    (b - a) *
      t *
      (1 - t) *
      (((1 - t) * (z - p)) / (b - left) - (t * (q - y)) / (right - a))
  );
}
const distance = 0.26 * 4.42;
const unit = distance / 2970;
const aim = 0.26 * (0.09 / 0.26 - 0.16);
function point(x, y, z) {
  const k = unit * (1 - z / 2970);
  return [(x - 656) * k, aim + (555 - y) * k, z * unit];
}

export class Surface {
  constructor(name, mat, keys = [], fixed = false) {
    Object.assign(this, {
      name,
      mat,
      fixed,
      keys,
      positions: [],
      indices: [],
      normals: [],
      uv: [],
      rgb: [],
    });
    this.deltas = Object.fromEntries(keys.map((key) => [key, []]));
  }
  vertex({ x, y, z, u = x, v = y, color = [1, 1, 1], move }) {
    const i = this.positions.length / 3;
    const p = point(x, y, z);
    this.positions.push(...p);
    this.uv.push(clamp(u / 1312), clamp(v / 1199));
    this.rgb.push(...color);
    for (const key of this.keys) {
      const d = move?.(key);
      if (!d) {
        this.deltas[key].push(0, 0, 0);
        continue;
      }
      const moved = point(x + d[0], y + d[1], z + d[2]);
      this.deltas[key].push(...moved.map((v, i) => v - p[i]));
    }
    return i;
  }
  // Parametric surfaces. Reverse winding when mirrored across the sagittal plane.
  grid(cols, rows, sample, reverse = false) {
    const w = cols + 1;
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const k = this.vertex(sample(i / cols, j / rows, i, j));
        if (i && j) {
          if (reverse)
            this.indices.push(k - w - 1, k - w, k, k - w - 1, k, k - 1);
          else this.indices.push(k - w - 1, k, k - w, k - w - 1, k - 1, k);
        }
      }
  }
  computeNormals(p) {
    const normals = [];
    const n = new Float64Array(p.length);
    for (let k = 0; k < this.indices.length; k += 3) {
      const a = this.indices[k] * 3,
        b = this.indices[k + 1] * 3,
        c = this.indices[k + 2] * 3;
      const x = p[b] - p[a],
        y = p[b + 1] - p[a + 1],
        z = p[b + 2] - p[a + 2];
      const u = p[c] - p[a],
        v = p[c + 1] - p[a + 1],
        w = p[c + 2] - p[a + 2];
      for (const i of [a, b, c]) {
        n[i] += y * w - z * v;
        n[i + 1] += z * u - x * w;
        n[i + 2] += x * v - y * u;
      }
    }
    for (let i = 0; i < n.length; i += 3) {
      const length = Math.hypot(n[i], n[i + 1], n[i + 2]);
      if (length > 1e-14)
        normals.push(n[i] / length, n[i + 1] / length, n[i + 2] / length);
      else normals.push(0, 0, 1);
    }
    return normals;
  }
  finish(add) {
    this.normals = this.computeNormals(this.positions);
    this.normalDeltas = {};
    // A pursed lip rolls its highlight forward and a lid rolls down over its
    // cornea. Rest-pose normals alone would leave the light stuck to the face.
    if (
      (this.mat === "skin" && this.name === "Face") ||
      this.mat === "eye" ||
      this.mat === "wardrobe"
    ) {
      for (const key of this.keys) {
        const moved = this.positions.map((x, i) => x + this.deltas[key][i]);
        const n = this.computeNormals(moved);
        this.normalDeltas[key] = n.map((x, i) => x - this.normals[i]);
      }
    }
    add(this);
  }
}
