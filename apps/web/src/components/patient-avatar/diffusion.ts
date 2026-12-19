// Pre-integrate a soft diffuse terminator on cylindrical cross sections.
// The first axis is the normal-light cosine, the second is the square root
// of local curvature. Distances are in metres. Red scatters furthest.
// Store the *difference* from Lambert in a signed range for better precision
// on the lit side. No second scene render or screen-space blur is needed.
export const cosines = 96;
export const curvatures = 32;
const widths = [0.0036, 0.00165, 0.00086];

export function integrateDiffusion() {
  const table = new Uint8Array(cosines * curvatures * 4);
  for (let y = 0; y < curvatures; y++) {
    const curvature = 320 * (y / (curvatures - 1)) ** 2;
    for (let x = 0; x < cosines; x++) {
      const mu = (2 * x) / (cosines - 1) - 1;
      const theta = Math.acos(mu);
      const pixel = 4 * (x + y * cosines);
      for (const [channel, width] of widths.entries()) {
        let energy = 0,
          weight = 0;
        // A tight surface response and a wider dermal response.
        for (let i = -12; i <= 12; i++) {
          const d = i / 4;
          const w = Math.exp(-0.5 * d * d);
          const arc = curvature * width * d;
          energy +=
            w *
            (0.63 * Math.max(0, Math.cos(theta + 0.23 * arc)) +
              0.37 * Math.max(0, Math.cos(theta + arc)));
          weight += w;
        }
        const delta = energy / weight - Math.max(0, mu);
        table[pixel + channel] = Math.round(
          128 + Math.max(-127, Math.min(127, delta * 510)),
        );
      }
      table[pixel + 3] = 255;
    }
  }
  return table;
}
