import { Surface, bell, clamp, curve, mix, ramp } from "./portrait-surface.mjs";
import { sealRings } from "../../apps/web/src/components/patient-avatar/sweep.ts";
import optics from "../../apps/web/src/components/patient-avatar/optics.json" with { type: "json" };

import posture from "../../apps/web/src/components/patient-avatar/posture.json" with { type: "json" };

// Reconstruct at the measured scale of the head. The origin is the upper
// cervical joint. Coordinates at the stations are in the reference lens,
// with depths in metres in front of the joint. The wardrobe atlas occupies
// only this sub-rectangle of the original film reference.
export const atlas = { left: 680, top: 142, width: 684, height: 796 };
const { left, eye, distance, focal, floor, horizon, width } = optics;
const floorDepth = (y) => distance - (focal * (eye - floor)) / (y - horizon);
class Part extends Surface {
  constructor(name, fit, section) {
    const moving = name === "CardiganAndTorso" || name === "BentSleeves";
    super(
      name,
      "wardrobe",
      moving
        ? Object.keys(posture)
        : name === "HandsAndFingers"
          ? ["handPress"]
          : [],
      true,
    );
    this.fit = fit;
    this.section = section;
  }
  sweep(columns, rows, sample, reverse) {
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i < columns; i++)
        this.vertex(sample(i / columns, j / rows));
    sealRings(
      this.indices,
      this.positions,
      [
        { values: this.uv, size: 2 },
        { values: this.rgb, size: 3 },
        ...Object.values(this.deltas).map((values) => ({ values, size: 3 })),
      ],
      columns,
      rows,
      reverse,
    );
  }
  vertex({ x, y, z, u = x, v = y, shade = 1 }) {
    if (this.fit)
      ({ x, y, z, u, v, shade } = this.fit.place(this.section, {
        x,
        y,
        z,
        u,
        v,
        shade,
        near: this.near,
      }));
    const index = this.positions.length / 3;
    const metres = (distance - z) / focal;
    this.positions.push(
      left + (x - width / 2) * metres,
      Math.max(floor, eye + (horizon - y) * metres),
      z,
    );
    this.uv.push(
      clamp((u - atlas.left) / atlas.width),
      clamp((v - atlas.top) / atlas.height),
    );
    this.rgb.push(shade, shade, shade);
    // The upper spine carries the collar and sleeve caps. Fade out before
    // the cuffs and seat so a lean never pulls the hands away from the lap.
    for (const key of this.keys) {
      const delta = this.deltas[key];
      if (key === "handPress") {
        const curl = ramp(478, 542, y) * ramp(1150, 1084, x);
        const near = ramp(0.192, 0.234, z);
        delta.push(
          0.0041 * curl,
          0.0034 * curl * near,
          0.0045 * curl * (0.53 - near),
        );
      } else {
        const w = ramp(480, 204, y);
        const [dx, dy, dz] = posture[key];
        const expand =
          key === "breathIn"
            ? bell(x - 1148, y - 317, 100, 117) * ramp(-0.09, 0.057, z)
            : 0;
        delta.push(dx * w, dy * w, dz * w + 0.0045 * expand);
      }
    }
    return index;
  }
}

// Closed cross sections along a spline. At each station we fit the two
// silhouette edges, axial depth and sagittal radius. Seam allowances keep
// sampling inside the garment, including along its turned-away surface.
function loft(
  mesh,
  stations,
  columns,
  rows,
  detail = () => ({}),
  horizontal = false,
) {
  const profiles = stations[0].map((_, i) =>
    stations.map((row, j) => [j, row[i]]),
  );
  mesh.sweep(
    columns,
    rows,
    (s, t) => {
      const [along, low, high, axis, radius] = profiles.map((p) =>
        curve(p, t * (stations.length - 1)),
      );
      const theta = 2 * Math.PI * s - Math.PI / 2;
      const a = Math.sin(theta),
        b = Math.cos(theta);
      const mid = (low + high) / 2,
        across = mid + (high - low) * a * 0.5;
      const inset = Math.min(0.14, 3.1 / Math.max(1, high - low));
      const sample = mix(across, mid, inset + 0.46 * ramp(0, -0.62, b));
      const x = horizontal ? along : across,
        y = horizontal ? across : along;
      const u = horizontal ? x : sample,
        v = horizontal ? sample : y;
      const z = axis + Math.max(0.0001, radius) * b;
      const shade = 1 - 0.45 * ramp(0, -0.54, b);
      const point = { x, y, z, u, v, t, a, b, low, high, shade };
      return { ...point, ...detail(point) };
    },
    horizontal,
  );
}
function jacket(add, fit) {
  const coat = new Part("CardiganAndTorso", fit, "neck");
  // Neck bends forward from the collar. The photograph joins the separate
  // articulated jaw under its natural occlusion shadow.
  if (!fit)
    loft(
      coat,
      [
        [162, 1098, 1156, -0.017, 0.036],
        [193, 1098, 1172, -0.027, 0.052],
        [213, 1097, 1183, -0.039, 0.057],
        [233, 1088, 1199, -0.05, 0.063],
        [261, 1097, 1206, -0.071, 0.079],
        [291, 1108, 1195, -0.067, 0.075],
      ],
      28,
      16,
      ({ u, y, shade }) => ({
        u: Math.max(1109, Math.min(1180, u)),
        v: y < 220 ? 220 + (220 - y) * 0.35 : y,
        shade:
          shade *
          (0.66 + 0.34 * ramp(188, 225, y)) *
          (1 + 0.17 * ramp(285, 228, y)),
      }),
    );
  coat.section = "torso";
  loft(
    coat,
    fit?.neckProfile ?? [
      [202, 1146, 1201, -0.105, 0.035],
      [211, 1105, 1227, -0.11, 0.073],
      [228, 1078, 1273, -0.11, 0.096],
      [248, 1052, 1293, -0.1, 0.113],
      [265, 1036, 1298, -0.101, 0.127],
      [296, 1037, 1300, -0.092, 0.136],
      [335, 1044, 1302, -0.094, 0.154],
      [377, 1042, 1297, -0.089, 0.173],
      [416, 1055, 1285, -0.097, 0.141],
      [455, 1067, 1277, -0.115, 0.148],
      [490, 1071, 1275, -0.134, 0.149],
      [527, 1067, 1272, -0.152, 0.139],
      [566, 1061, 1259, -0.155, 0.123],
      [592, 1099, 1246, -0.148, 0.09],
      [600, 1144, 1222, -0.138, 0.052],
    ],
    48,
    fit ? 68 : 52,
    ({ x, y, z, u, v, b, a, shade }) => {
      const edge =
        bell(x - 1094, y - 351, 9, 99) + bell(x - 1198, y - 344, 10, 124);
      const fabric =
        0.005 *
        Math.sin(0.155 * y - 0.012 * x) *
        ramp(391, 425, y) *
        ramp(497, 460, y);
      const seam = bell(x - 1146, y - 330 + 0.006 * (x - 1146) ** 2, 65, 6);
      const form =
        bell(x - 1115, y - 371, 54, 53) + bell(x - 1176, y - 366, 38, 45);
      return {
        z:
          z +
          0.046 * a * (fit ? ramp(184, 283, y) : 1) +
          Math.max(0, b) *
            (fabric +
              0.016 * edge * (fit?.trim ?? 1) +
              0.022 * form * (fit?.form ?? 1) +
              0.004 * seam),
        u: y > 486 ? Math.max(1104, u) : u,
        v: !fit && y < 219 && x < 1171 ? 223 + Math.max(0, 219 - y) * 0.34 : v,
        shade: shade * (1 - 0.39 * ramp(476, 595, y)),
      };
    },
  );
  // Trailing right cardigan flap hanging over the seat.
  if (!fit)
    loft(
      coat,
      [
        [462, 1243, 1271, -0.051, 0.024],
        [492, 1228, 1285, -0.044, 0.046],
        [525, 1234, 1274, -0.027, 0.059],
        [559, 1229, 1268, -0.011, 0.061],
        [598, 1227, 1260, -0.008, 0.053],
        [616, 1242, 1255, -0.005, 0.034],
        [623, 1250, 1253, -0.003, 0.013],
      ],
      22,
      20,
      ({ x, y, b, z }) => ({
        z: z + Math.max(0, b) * 0.008 * Math.sin(0.25 * x + 0.075 * y),
      }),
    );
  coat.finish(add);
}
function arms(add, fit) {
  const sleeves = new Part("BentSleeves", fit, "sleeves");
  const wrinkle = ({ x, y, z, b }) => ({
    z:
      z +
      Math.max(0, b) *
        (0.007 * Math.sin(0.19 * y + 0.052 * x) +
          0.004 * Math.cos(0.115 * y - 0.078 * x)) *
        ramp(340, 421, y) *
        (fit?.fold ?? 1),
  });
  loft(
    sleeves,
    [
      [245, 1053, 1080, -0.181, 0.013],
      [266, 1026, 1082, -0.151, 0.044],
      [303, 1021, 1082, -0.152, 0.056],
      [354, 1019, 1086, -0.129, 0.063],
      [389, 1015, 1093, -0.091, 0.076],
      [409, 1005, 1100, -0.057, 0.079],
      [423, 1006, 1104, -0.044, 0.078],
      [433, 1016, 1107, -0.021, 0.074],
      [446, 1010, 1110, 0.006, 0.066],
      [466, 1016, 1105, 0.038, 0.063],
      [481, 1031, 1091, 0.074, 0.045],
      [486, 1048, 1081, 0.089, 0.026],
    ],
    24,
    32,
    wrinkle,
  );
  loft(
    sleeves,
    [
      [216, 1220, 1230, -0.056, 0.006],
      [228, 1214, 1268, -0.051, 0.045],
      [248, 1212, 1290, -0.031, 0.07],
      [290, 1213, 1311, -0.029, 0.087],
      [333, 1211, 1323, -0.027, 0.088],
      [379, 1206, 1331, -0.002, 0.093],
      [405, 1202, 1332, 0.011, 0.094],
      [422, 1195, 1333, 0.037, 0.094],
      [437, 1191, 1321, 0.052, 0.093],
      [449, 1188, 1307, 0.062, 0.088],
      [465, 1178, 1296, 0.078, 0.077],
      [481, 1174, 1281, 0.104, 0.056],
      [498, 1198, 1266, 0.127, 0.043],
      [506, 1234, 1254, 0.143, 0.028],
    ],
    30,
    39,
    wrinkle,
  );
  // Longitudinal sweep across the near forearm, from cuff into elbow.
  loft(
    sleeves,
    [
      [1157, 476, 482, 0.207, 0.011],
      [1168, 467, 508, 0.202, 0.029],
      [1184, 461, 507, 0.198, 0.038],
      [1204, 451, 505, 0.181, 0.049],
      [1226, 427, 506, 0.146, 0.063],
      [1253, 419, 504, 0.114, 0.074],
      [1280, 422, 483, 0.085, 0.057],
      [1297, 430, 462, 0.07, 0.031],
    ],
    20,
    26,
    wrinkle,
    true,
  );
  sleeves.finish(add);
}
function hands(add, fit) {
  const mesh = new Part("HandsAndFingers", fit, "hands");
  // The hands overlap but are independent volumes. The distal hand is
  // cupped beneath the other and the nearer fingers curl over its palm.
  loft(
    mesh,
    [
      [466, 1052, 1067, 0.108, 0.012],
      [475, 1041, 1079, 0.135, 0.026],
      [492, 1040, 1084, 0.159, 0.034],
      [508, 1032, 1083, 0.18, 0.035],
      [527, 1026, 1064, 0.19, 0.032],
      [543, 1026, 1050, 0.195, 0.027],
      [555, 1030, 1049, 0.198, 0.02],
      [564, 1036, 1041, 0.203, 0.01],
    ],
    22,
    17,
  );
  loft(
    mesh,
    [
      [1041, 501, 506, 0.216, 0.007],
      [1053, 491, 533, 0.22, 0.019],
      [1075, 485, 532, 0.216, 0.025],
      [1092, 481, 524, 0.219, 0.029],
      [1115, 482, 520, 0.218, 0.033],
      [1144, 476, 512, 0.213, 0.031],
      [1161, 473, 506, 0.211, 0.026],
      [1172, 482, 501, 0.202, 0.02],
      [1178, 498, 501, 0.2, 0.007],
    ],
    24,
    21,
    undefined,
    true,
  );
  function finger(points, radius, near = true) {
    const rings = points.map(([x, y, z, factor]) => [
      y,
      x - radius * factor,
      x + radius * factor,
      z,
      (radius * factor) / 626,
    ]);
    loft(mesh, rings, 12, 12, ({ z, b, t }) => ({
      z: z + 0.002 * Math.max(0, b) * Math.sin(t * Math.PI * 2),
      shade: near ? 1 : 0.93,
    }));
  }
  finger(
    [
      [1074, 485, 0.228, 0.43],
      [1057, 491, 0.235, 0.95],
      [1047, 496, 0.238, 1],
      [1043, 502, 0.239, 0.85],
      [1045, 505, 0.239, 0.1],
    ],
    5.4,
  );
  finger(
    [
      [1090, 493, 0.237, 0.6],
      [1068, 504, 0.24, 1.15],
      [1053, 515, 0.248, 0.99],
      [1045, 527, 0.248, 0.89],
      [1044, 534, 0.244, 0.11],
    ],
    6.2,
  );
  finger(
    [
      [1106, 504, 0.236, 0.7],
      [1082, 514, 0.242, 1.18],
      [1063, 526, 0.245, 1.04],
      [1051, 537, 0.244, 0.78],
      [1050, 544, 0.237, 0.1],
    ],
    6.7,
  );
  finger(
    [
      [1122, 510, 0.222, 0.76],
      [1090, 520, 0.235, 1.12],
      [1072, 532, 0.243, 0.99],
      [1062, 540, 0.24, 0.66],
      [1059, 545, 0.232, 0.12],
    ],
    5.3,
  );
  finger(
    [
      [1124, 515, 0.224, 0.6],
      [1107, 520, 0.227, 1.1],
      [1092, 526, 0.225, 1],
      [1078, 534, 0.218, 0.9],
      [1074, 536, 0.217, 0.1],
    ],
    4.6,
  );
  for (let i = 0; i < 4; i++) {
    const x = 1029 + i * 5;
    finger(
      [
        [x + 8, 508, 0.195, 0.5],
        [x, 521, 0.207, 0.91],
        [x, 535, 0.217, 1],
        [x + 4, 546, 0.22, 0.89],
        [x + 10, 555 - i, 0.214, 0.65],
        [x + 12, 559 - i, 0.21, 0.1],
      ],
      5.1 - i * 0.4,
      false,
    );
  }
  finger(
    [
      [1050, 493, 0.183, 0.82],
      [1044, 501, 0.206, 1],
      [1041, 511, 0.223, 0.9],
      [1042, 516, 0.221, 0.18],
    ],
    6,
    false,
  );
  mesh.finish(add);
}
function legs(add, fit) {
  const denim = new Part("SeatedDenim", fit, "thigh");
  function thigh(stations, near) {
    denim.section = near ? "nearThigh" : "thigh";
    loft(
      denim,
      stations,
      30,
      32,
      ({ x, y, z, b, u, v, shade }) => {
        const covered = near && y < 546 && x < 1112;
        const crease = bell(
          x - (near ? 1094 : 958),
          y - (near ? 575 : 532),
          27,
          24,
        );
        return {
          z: z + Math.max(0, b) * 0.011 * crease,
          v: covered ? Math.max(539, v) : v,
          u: near ? Math.max(1070, u) : Math.min(1018, u),
          shade:
            shade * (1 - 0.29 * ramp(near ? 588 : 553, near ? 630 : 592, y)),
        };
      },
      true,
    );
  }
  thigh(
    [
      [916, 517, 542, 0.034, 0.024],
      [933, 498, 564, 0.028, 0.067],
      [964, 486, 586, 0.015, 0.089],
      [1006, 481, 598, -0.008, 0.097],
      [1044, 482, 594, -0.073, 0.096],
      [1090, 479, 593, -0.122, 0.097],
      [1155, 476, 581, -0.156, 0.089],
      [1200, 489, 558, -0.142, 0.065],
      [1217, 505, 535, -0.121, 0.033],
    ],
    false,
  );
  thigh(
    [
      [1042, 554, 572, 0.205, 0.02],
      [1059, 539, 602, 0.203, 0.067],
      [1088, 527, 634, 0.191, 0.087],
      [1124, 518, 629, 0.142, 0.099],
      [1163, 509, 614, 0.084, 0.105],
      [1206, 509, 598, 0.019, 0.105],
      [1232, 516, 592, -0.022, 0.081],
      [1247, 540, 566, -0.047, 0.052],
    ],
    true,
  );
  function shin(stations, near) {
    denim.section = near ? "nearShin" : "shin";
    loft(denim, stations, 28, 37, ({ x, y, z, b, u, v, shade }) => {
      const fold = ramp(near ? 737 : 701, near ? 840 : 801, y);
      return {
        z:
          z +
          Math.max(0, b) *
            (0.004 * Math.cos(x * 0.11 + y * 0.058) +
              fold * 0.004 * Math.sin(y * 0.19 - x * 0.07)),
        v: near
          ? Math.min(v, 791 + 0.48 * (x - 910))
          : Math.min(v, 769 + 0.39 * (x - 802)),
        u,
        shade: shade * (1 - 0.08 * fold),
      };
    });
  }
  shin(
    [
      [492, 943, 971, 0.039, 0.031],
      [502, 930, 991, 0.036, 0.067],
      [527, 910, 1003, 0.031, 0.082],
      [557, 897, 984, 0.027, 0.079],
      [589, 882, 976, 0.022, 0.078],
      [642, 857, 954, 0.019, 0.075],
      [705, 827, 930, 0.016, 0.068],
      [741, 812, 914, 0.013, 0.064],
      [769, 802, 904, 0.009, 0.061],
      [788, 841, 897, 0.004, 0.052],
      [804, 889, 893, 0.001, 0.031],
    ],
    false,
  );
  shin(
    [
      [534, 1068, 1089, 0.207, 0.034],
      [549, 1051, 1114, 0.219, 0.065],
      [574, 1033, 1139, 0.214, 0.084],
      [612, 1013, 1119, 0.209, 0.084],
      [669, 979, 1096, 0.203, 0.079],
      [732, 945, 1055, 0.197, 0.075],
      [776, 920, 1029, 0.183, 0.071],
      [799, 907, 1015, 0.177, 0.064],
      [824, 952, 1000, 0.172, 0.054],
      [846, 985, 990, 0.165, 0.033],
    ],
    true,
  );
  denim.finish(add);
  const shoes = new Part("LacedShoes", fit, "ankles");
  for (const [x, y, z] of [
    [838, 789, 0.008],
    [939, 820, 0.169],
  ]) {
    loft(
      shoes,
      [
        [y - 24, x - 18, x + 22, z, 0.027],
        [y - 5, x - 24, x + 29, z, 0.043],
        [y + 20, x - 38, x + 20, z, 0.045],
        [y + 42, x - 25, x + 10, z, 0.036],
      ],
      18,
      11,
      ({ u, v }) => ({
        u: Math.max(x - 21, Math.min(x + 12, u)),
        v: Math.max(y + 6, v),
      }),
    );
  }
  // A planar sole contacts the ground. Each closed upper rolls across its
  // instep and laces, then around to the far side and underside.
  function shoe(stations) {
    shoes.section = "shoes";
    shoes.near = stations[0][0] > 800;
    const paths = stations[0].map((_, i) =>
      stations.map((row, j) => [j, row[i]]),
    );
    shoes.sweep(
      30,
      34,
      (s, t) => {
        const [x, top, base, thickness] = paths.map((p) =>
          curve(p, t * (stations.length - 1)),
        );
        const angle = 2 * Math.PI * s,
          forward = Math.sin(angle);
        const p = clamp(0.53 - 0.58 * Math.cos(angle));
        const ref = mix(top, base, p);
        // A flat sole has width all the way down to the carpet. Project
        // its rear edge at the same height in world space as the toe.
        const spread = Math.sign(forward) * Math.abs(forward) ** 0.58;
        const z = floorDepth(base) - (1 - spread) * thickness;
        const underside = horizon + (focal * (eye - floor)) / (distance - z);
        const v = mix(top + 1.8, base - 2.6, p);
        const sole = ref > base - 16;
        return {
          x,
          y: mix(top, underside, p),
          z,
          u: x,
          v,
          shade: (sole ? 0.87 : 1) * (1 - 0.32 * ramp(0, -0.8, forward)),
        };
      },
      true,
    );
  }
  shoe([
    [705, 866, 879, 0.005],
    [719, 854, 884, 0.031],
    [749, 838, 886, 0.05],
    [770, 816, 884, 0.053],
    [784, 796, 883, 0.055],
    [801, 793, 877, 0.049],
    [825, 804, 867, 0.045],
    [848, 817, 862, 0.041],
    [858, 814, 858, 0.036],
    [863, 826, 851, 0.014],
  ]);
  shoe([
    [814, 909, 916, 0.009],
    [823, 894, 922, 0.031],
    [843, 872, 926, 0.052],
    [859, 848, 928, 0.054],
    [872, 826, 929, 0.057],
    [889, 822, 928, 0.056],
    [901, 828, 924, 0.053],
    [917, 834, 912, 0.048],
    [933, 846, 900, 0.045],
    [945, 845, 894, 0.039],
    [949, 858, 888, 0.024],
  ]);
  shoes.finish(add);
}
export function buildSeatedBody(add, fit) {
  jacket(add, fit);
  arms(add, fit);
  hands(add, fit);
  legs(add, fit);
}
