import { bell, curve, mix, ramp } from "./portrait-surface.mjs";

// Follow both garment seams around the bend. Each ring is a pair of
// projected points on the outer and inner seams, their two depths and
// the sagittal radius. The near knee passes in front of the other leg.
const nearLeg = [
  [1267, 514, 1266, 576, -0.028, -0.045, 0.032],
  [1253, 502, 1257, 594, 0.012, -0.026, 0.079],
  [1212, 501, 1216, 603, 0.056, 0.018, 0.102],
  [1174, 507, 1180, 611, 0.099, 0.06, 0.107],
  [1142, 513, 1150, 622, 0.148, 0.114, 0.104],
  [1110, 520, 1130, 632, 0.178, 0.169, 0.101],
  [1084, 529, 1117, 638, 0.194, 0.182, 0.095],
  [1060, 545, 1107, 650, 0.204, 0.181, 0.091],
  [1040, 570, 1093, 674, 0.212, 0.183, 0.084],
  [1013, 612, 1074, 705, 0.213, 0.184, 0.081],
  [979, 669, 1055, 732, 0.21, 0.185, 0.079],
  [945, 732, 1029, 776, 0.199, 0.183, 0.072],
  [920, 776, 1015, 799, 0.185, 0.178, 0.069],
  [907, 799, 1005, 837, 0.177, 0.166, 0.061],
  [924, 815, 991, 846, 0.174, 0.164, 0.048],
  [950, 825, 978, 839, 0.17, 0.162, 0.029],
];
const farLeg = [
  [1215, 496, 1213, 549, -0.147, -0.14, 0.038],
  [1170, 475, 1172, 586, -0.152, -0.148, 0.086],
  [1090, 471, 1094, 595, -0.126, -0.109, 0.097],
  [1044, 475, 1049, 601, -0.075, -0.066, 0.098],
  [1008, 479, 1025, 604, -0.003, -0.012, 0.094],
  [973, 482, 1001, 601, 0.019, 0.003, 0.09],
  [948, 490, 981, 603, 0.027, 0.015, 0.086],
  [925, 506, 967, 612, 0.031, 0.022, 0.083],
  [907, 531, 955, 642, 0.033, 0.017, 0.079],
  [883, 589, 930, 705, 0.026, 0.009, 0.077],
  [857, 642, 914, 741, 0.02, 0.009, 0.072],
  [827, 705, 904, 769, 0.015, 0.007, 0.069],
  [812, 741, 897, 787, 0.013, 0.005, 0.065],
  [802, 769, 893, 804, 0.01, 0, 0.058],
  [841, 789, 880, 801, 0.006, 0, 0.042],
  [859, 794, 874, 798, 0.003, 0, 0.026],
];

export function trouserLeg(denim, near) {
  const stations = near ? nearLeg : farLeg;
  const rail = stations[0].map((_, j) => stations.map((row, i) => [i, row[j]]));
  denim.section = near ? "nearLeg" : "farLeg";
  denim.sweep(
    28,
    72,
    (s, t) => {
      const [x0, y0, x1, y1, z0, z1, r] = rail.map((p) =>
        curve(p, t * (stations.length - 1)),
      );
      const angle = s * 2 * Math.PI;
      const across = 0.5 - 0.5 * Math.cos(angle),
        facing = Math.sin(angle);
      const x = mix(x0, x1, across),
        y = mix(y0, y1, across);
      const inset = 0.034 + 0.39 * ramp(-0.03, -0.7, facing);
      const sample = mix(across, 0.5, inset);
      const u = mix(x0, x1, sample),
        v = mix(y0, y1, sample);
      const fold = ramp(near ? 735 : 701, near ? 838 : 805, y);
      const knee = ramp(0.2, 0.42, t) * ramp(0.67, 0.5, t);
      const tension =
        (0.0022 * Math.cos(0.08 * x + 0.17 * y) +
          0.0021 * Math.cos(0.12 * x - 0.073 * y)) *
        (0.42 + fold + knee);
      // The inside fingers wrap over the high point of the knee. Flatten
      // just the cloth touching them, leaving the contour from hip to shin.
      const contact = near ? bell(x - 1073, y - 535, 53, 39) : 0;
      const compress = contact * 0.036 * ramp(-0.94, 0.35, facing);
      const z =
        mix(z0, z1, across) +
        facing * r +
        Math.max(0, facing) * tension -
        compress;
      const bottom = ramp(0.63, 0.96, across) * ramp(0.58, 0.31, t);
      const shade =
        (1 - 0.46 * ramp(0, -0.54, facing)) *
        (1 - 0.31 * bottom) *
        (1 - 0.08 * fold) *
        (1 - 0.41 * contact);
      return { x, y, z, u, v, shade };
    },
    false,
  );
}
