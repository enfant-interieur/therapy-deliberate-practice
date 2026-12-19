// Offline thin plate spline registration. The affine tail makes a rigid
// shift/scale exact, even at unobserved sites beyond the measured landmarks.
// All channels use one factorisation with partial pivoting.
import assert from "node:assert/strict";
const kernel = (r2) => (r2 > 0 ? 0.5 * r2 * Math.log(r2) : 0);

export function registration(anchors, smoothing = 0) {
  const n = anchors.length,
    m = n + 3,
    dims = anchors[0].length - 2;
  const x0 = anchors.reduce((s, p) => s + p[0], 0) / n;
  const y0 = anchors.reduce((s, p) => s + p[1], 0) / n;
  const size = Math.max(...anchors.map(([x, y]) => Math.hypot(x - x0, y - y0)));
  const points = anchors.map(([x, y]) => [(x - x0) / size, (y - y0) / size]);
  const rows = Array.from({ length: m }, () => new Float64Array(m + dims));
  for (let i = 0; i < n; i++) {
    const [x, y] = points[i];
    for (let j = 0; j < i; j++) {
      const [a, b] = points[j];
      rows[i][j] = rows[j][i] = kernel((x - a) ** 2 + (y - b) ** 2);
    }
    rows[i][i] = smoothing;
    rows[i][n] = rows[n][i] = 1;
    rows[i][n + 1] = rows[n + 1][i] = x;
    rows[i][n + 2] = rows[n + 2][i] = y;
    rows[i].set(anchors[i].slice(2), m);
  }
  for (let i = 0; i < m; i++) {
    let pivot = i;
    for (let j = i + 1; j < m; j++)
      if (Math.abs(rows[j][i]) > Math.abs(rows[pivot][i])) pivot = j;
    [rows[pivot], rows[i]] = [rows[i], rows[pivot]];
    const row = rows[i],
      a = row[i];
    assert(Math.abs(a) > 1e-12, "Duplicate or collinear registration sites");
    for (let k = i; k < row.length; k++) row[k] /= a;
    for (let j = 0; j < m; j++)
      if (j !== i) {
        const r = rows[j],
          b = r[i];
        for (let k = i; k < row.length; k++) r[k] -= b * row[k];
      }
  }
  return (u, v) => {
    const x = (u - x0) / size,
      y = (v - y0) / size,
      out = [];
    for (let k = 0; k < dims; k++)
      out.push(
        rows[n][m + k] + x * rows[n + 1][m + k] + y * rows[n + 2][m + k],
      );
    for (let i = 0; i < n; i++) {
      const dx = x - points[i][0],
        dy = y - points[i][1];
      const w = kernel(dx * dx + dy * dy);
      for (let k = 0; k < dims; k++) out[k] += rows[i][m + k] * w;
    }
    return out;
  };
}
