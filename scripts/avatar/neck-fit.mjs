import lens from "../../apps/web/src/components/patient-avatar/optics.json" with { type: "json" };
import { ramp, mix, clamp } from "./portrait-surface.mjs";

// Project the higher resolution neck into the continuous shoulder sweep.
// Each region has a separate registration for the jaw and collar. Blend
// inside the skin so the visible neckline remains the garment's own edge.
// Values are centre, width to one side, chin and collar in the seated plate,
// then centre, half-width, underside of the jaw and clavicle in the portrait.
const stations = {
  violet: [1139, 42, 210, 257, 654, 109, 739, 889],
  malik: [1139, 45, 223, 268, 656, 181, 776, 934],
  elise: [1144, 44, 226, 270, 653, 140, 793, 935],
  kenji: [1136, 46, 225, 269, 656, 149, 774, 966],
  nadia: [1142, 42, 234, 269, 661, 135, 767, 893],
  rafael: [1144, 46, 241, 284, 657, 173, 797, 934],
};
export function neckProjection(id, positions) {
  const [axis, radius, chin, collar, center, half, tip, end] = stations[id];
  const coords = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    const z = positions[i + 2];
    const scale = lens.focal / (lens.distance - z);
    const x = lens.width * 0.5 + (positions[i] - lens.left) * scale;
    const y = lens.horizon + (lens.eye - positions[i + 1]) * scale;
    const t = (y - chin) / (collar - chin);
    const lateral = (x - axis - 4 * t) / radius;
    const d = Math.min(1, Math.abs(lateral));
    const front = ramp(-0.079, -0.008, z);
    const side = ramp(0.72, 1.09, Math.abs(lateral));
    const edge = ramp(0.42, 1, t + 0.53 * d * d);
    const blend = (1 - side) * (1 - edge) * front;
    const u = center + half * clampSigned(lateral);
    // Preserve the soft crease below the chin and follow the curve
    // of the jaw. Ease outside the measured region without a UV fold.
    const along = (y - 175) / (collar - 175);
    const v =
      tip +
      5 +
      (end - tip - 5) * clamp(along) -
      22 * d * d * (1 - ramp(0.25, 0.94, along));
    coords.set([clamp(u / 1312), clamp(v / 1199), blend], i);
  }
  return coords;
}
function clampSigned(v) {
  return Math.max(-1, Math.min(1, v));
}
