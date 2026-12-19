import type { Sunlight } from "./sunlight";
import {
  BufferGeometry,
  CatmullRomCurve3,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RGBAFormat,
  ShadowMaterial,
  SRGBColorSpace,
  Texture,
  Vector3,
  type Material,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { grassGeometry } from "./groundCover";
import { sealRings } from "./sweep";
import { physicalSet, type Environment } from "./locations";
import optics from "./optics.json";

// Furniture and patient share a physical coordinate frame. Each seat has its
// own light map, with a separate clean room or landscape behind the geometry.
// Screen calibrations are in the 1672 × 941 reference camera, depths in metres.
const { width, left, horizon, eye, distance, focal, floor } = optics;
const unproject = (x: number, y: number, z: number) => {
  const k = (distance - z) / focal;
  return new Vector3(left + (x - width * 0.5) * k, eye + (horizon - y) * k, z);
};
const footDepth = (y: number) =>
  distance - ((eye - floor) * focal) / (y - horizon);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const turn = Math.PI * 2;
type Profile = [number, number, number, number, number, number];
type Tube = [number, number, number, number];
type Foot = [number, number, number];

export function station(path: number[][], t: number, field: number) {
  const x = t * (path.length - 1),
    i = Math.min(path.length - 2, Math.floor(x)),
    f = x - i;
  const a = path[i][field],
    b = path[i + 1][field];
  const l = path[Math.max(0, i - 1)][field],
    r = path[Math.min(path.length - 1, i + 2)][field];
  return (
    mix(a, b, f * f * (3 - 2 * f)) +
    0.5 * f * (1 - f) * ((b - l) * (1 - f) - (r - a) * f)
  );
}
export function seatGeometry(location: Environment) {
  const id = physicalSet(location);
  const rect = optics.seating[id];
  const coordinates: number[] = [],
    uv: number[] = [],
    color: number[] = [],
    indices: number[] = [];
  const feet: Foot[] = [];
  const partNames: string[] = [];
  function vertex(v: Vector3, shade = 1, support?: "seat" | "log", front = 0) {
    const px = focal / (distance - v.z);
    const x = width * 0.5 + (v.x - left) * px,
      y = horizon + (eye - v.y) * px;
    // A thin centre section is compressed beneath the pelvis. The cedar
    // cylinder turns away under the front fold of the blanket.
    const under = Math.exp(-(((x - 1125) / 231) ** 4 + ((y - 538) / 178) ** 4));
    const retreat = id === "grove" ? 0.38 * under : 0;
    const row = y + (id === "grove" ? 20 : 5) * under;
    let depth = v.z - retreat;
    if (support) {
      // Intersect the original camera ray with a loaded seat 355 mm
      // above the floor, rising by 18 mm per metre towards the front.
      // Holding its projection fixed retains the wood grain and stitching.
      const log = support === "log",
        cedar = id === "grove";
      const slope = 0.018;
      const loaded = floor + (log ? 0.304 : 0.355) + slope * 0.29;
      const ray = (row - horizon) / focal;
      const level = (ray * distance - eye + loaded) / (ray - slope);
      const rear = cedar ? -0.69 : -0.514;
      // The far knee sits behind the near one. Tuck the front rail
      // beneath the thighs so the shin clears it in the angled pose.
      const near = cedar
        ? log
          ? -0.186
          : -0.314
        : 0.055 - Math.max(0, 1130 - x) * 0.00112;
      const back = Math.max(0, -front) * (log ? 0.347 : cedar ? 0.136 : 0.229);
      const contact = Math.min(near, Math.max(rear, level)) - back;
      const dx = Math.max(0, (1004 - x) / 145, (x - 1264) / 128);
      const weight = Math.max(0, 1 - dx);
      depth = mix(depth, contact, weight * weight * (3 - 2 * weight));
    }
    const position = unproject(x, row, depth);
    coordinates.push(position.x, Math.max(floor, position.y), position.z);
    uv.push((x - rect.left) / rect.width, 1 - (y - rect.top) / rect.height);
    // Soft ambient occlusion under the patient, independent of cast shadows.
    const cushion = Math.exp(
      -(
        ((x - 1122) / 223) ** 2 +
        ((y - (id === "grove" ? 519 : 565)) / 84) ** 2
      ),
    );
    const back = Math.exp(-(((x - 1170) / 186) ** 2 + ((y - 400) / 207) ** 2));
    const crease = Math.exp(
      -(
        ((x - 1095) / 187) ** 4 +
        ((y - (id === "grove" ? 547 : 590)) / 51) ** 2
      ),
    );
    const ao =
      shade * (1 - 0.75 * cushion) * (1 - 0.31 * back) * (1 - 0.52 * crease);
    color.push(ao, ao, ao);
  }
  function sweep(
    name: string,
    rows: number,
    columns: number,
    reverse: boolean,
    sample: (s: number, t: number) => void,
  ) {
    partNames.push(name);
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i < columns; i++) sample(j / rows, i / columns);
    sealRings(
      indices,
      coordinates,
      [
        { values: uv, size: 2 },
        { values: color, size: 3 },
      ],
      columns,
      rows,
      reverse,
    );
  }
  // Two edge rails, two edge depths and a section radius define each
  // cross section. Wrap the profile around the back and close both ends.
  function loft(
    name: string,
    path: Profile[],
    vertical = false,
    square = 1,
    support?: "seat" | "log",
  ) {
    const n = Math.max(6, 3 * (path.length - 1)),
      m = support ? (id === "bench" ? 26 : 40) : 16;
    sweep(name, n, m, !vertical, (s, t) => {
      const theta = turn * t;
      const round = (d: number) => Math.sign(d) * Math.abs(d) ** square;
      const f = (1 - round(Math.cos(theta))) * 0.5;
      const along = station(path, s, 0),
        across = mix(station(path, s, 1), station(path, s, 2), f);
      const front = round(Math.sin(theta));
      const z =
        mix(station(path, s, 3), station(path, s, 4), f) +
        station(path, s, 5) * front;
      vertex(
        unproject(vertical ? across : along, vertical ? along : across, z),
        1 + Math.min(front, 0) * 0.34,
        support,
        front,
      );
    });
  }
  function tube(name: string, path: Tube[], sides = 10) {
    const curve = new CatmullRomCurve3(
      path.map(([x, y, z]) => unproject(x, y, z)),
    );
    const n = path.length * 4;
    const { normals, binormals } = curve.computeFrenetFrames(n, false);
    const points = curve.getSpacedPoints(n);
    sweep(name, n, sides, true, (s, t) => {
      const i = Math.round(s * n),
        p = points[i],
        r =
          (station(path, curve.getUtoTmapping(s, 0), 3) * (distance - p.z)) /
          focal;
      vertex(
        p
          .clone()
          .addScaledVector(normals[i], r * Math.cos(turn * t))
          .addScaledVector(binormals[i], r * Math.sin(turn * t)),
      );
    });
  }
  function leg(
    name: string,
    x: number,
    y: number,
    footX: number,
    footY: number,
    r: number,
    endRadius: number,
  ) {
    const z = footDepth(footY);
    loft(
      name,
      [
        [y, x - r, x + r, z - 0.013, z - 0.013, r / 670],
        [
          mix(y, footY, 0.75),
          mix(x, footX, 0.75) - endRadius - 1,
          mix(x, footX, 0.75) + endRadius + 1,
          z,
          z,
          endRadius / 615,
        ],
        [footY, footX - endRadius, footX + endRadius, z, z, 0.001],
      ],
      true,
    );
    feet.push([footX, footY, Math.max(0.075, endRadius * 0.006)]);
  }
  if (id === "office") {
    leg("Walnut foreleg", 909, 694, 884, 812, 14, 8);
    leg("Walnut rear leg", 1155, 727, 1156, 781, 11, 7);
    leg("Tapered near front", 1209, 740, 1208, 889, 18, 9);
    leg("Splayed rear leg", 1380, 706, 1416, 822, 15, 8);
    loft("Leather apron", [
      [860, 664, 678, -0.31, -0.27, 0.015],
      [884, 648, 699, -0.28, -0.24, 0.042],
      [937, 657, 714, -0.22, -0.182, 0.041],
      [1063, 674, 741, -0.07, -0.044, 0.049],
      [1190, 687, 757, 0.061, 0.091, 0.041],
      [1235, 690, 756, 0.08, 0.11, 0.053],
      [1314, 692, 741, -0.056, -0.033, 0.057],
      [1386, 686, 724, -0.17, -0.152, 0.045],
      [1414, 687, 703, -0.216, -0.195, 0.018],
    ]);
    loft("Curved shell and far arm", [
      [831, 492, 528, -0.285, -0.286, 0.003],
      [840, 461, 598, -0.282, -0.274, 0.025],
      [864, 434, 676, -0.288, -0.264, 0.054],
      [901, 410, 676, -0.327, -0.271, 0.059],
      [944, 394, 654, -0.373, -0.343, 0.067],
      [1012, 371, 642, -0.459, -0.39, 0.084],
      [1080, 333, 639, -0.534, -0.461, 0.069],
      [1148, 304, 641, -0.561, -0.479, 0.102],
      [1248, 282, 648, -0.558, -0.47, 0.112],
      [1340, 278, 672, -0.524, -0.463, 0.097],
      [1425, 290, 650, -0.439, -0.383, 0.084],
      [1470, 309, 505, -0.38, -0.37, 0.06],
      [1490, 344, 391, -0.36, -0.355, 0.021],
    ]);
    loft(
      "Compressed leather seat",
      [
        [872, 593, 645, -0.249, -0.254, 0.021],
        [883, 570, 660, -0.252, -0.24, 0.026],
        [962, 546, 678, -0.33, -0.148, 0.055],
        [1089, 522, 696, -0.38, -0.027, 0.064],
        [1162, 522, 704, -0.34, 0.027, 0.078],
        [1219, 528, 705, -0.29, 0.074, 0.092],
        [1245, 530, 679, -0.264, 0.094, 0.087],
        [1288, 535, 608, -0.216, -0.08, 0.056],
      ],
      false,
      0.55,
      "seat",
    );
    loft("Rolled near arm", [
      [1227, 724, 754, 0.089, 0.087, 0.016],
      [1243, 678, 752, 0.116, 0.106, 0.044],
      [1259, 613, 745, 0.141, 0.108, 0.062],
      [1283, 515, 735, 0.137, 0.066, 0.088],
      [1314, 462, 731, 0.094, 0.017, 0.098],
      [1353, 433, 728, 0.029, -0.067, 0.096],
      [1399, 407, 715, -0.057, -0.146, 0.094],
      [1429, 394, 660, -0.123, -0.167, 0.099],
      [1465, 369, 525, -0.218, -0.212, 0.078],
      [1483, 352, 447, -0.267, -0.266, 0.042],
      [1493, 344, 380, -0.324, -0.321, 0.022],
    ]);
  } else if (id === "grove") {
    loft(
      "Fallen cedar",
      [
        [602, 617, 678, -0.793, -0.755, 0.044],
        [638, 540, 666, -0.746, -0.73, 0.125],
        [695, 496, 683, -0.704, -0.659, 0.173],
        [767, 478, 699, -0.651, -0.611, 0.172],
        [864, 484, 723, -0.574, -0.531, 0.201],
        [996, 497, 757, -0.47, -0.414, 0.202],
        [1221, 493, 794, -0.29, -0.216, 0.226],
        [1406, 505, 852, -0.162, -0.071, 0.235],
        [1492, 489, 849, -0.107, -0.042, 0.218],
        [1568, 531, 781, -0.058, -0.05, 0.127],
        [1596, 604, 688, -0.044, -0.046, 0.055],
      ],
      false,
      1,
      "log",
    );
    loft(
      "Folded handwoven blanket",
      [
        [811, 521, 537, -0.475, -0.457, 0.008],
        [823, 500, 550, -0.49, -0.426, 0.024],
        [895, 470, 556, -0.585, -0.358, 0.051],
        [993, 435, 568, -0.65, -0.277, 0.049],
        [1089, 441, 576, -0.576, -0.19, 0.055],
        [1186, 447, 586, -0.492, -0.109, 0.052],
        [1257, 452, 599, -0.456, -0.058, 0.05],
        [1288, 452, 579, -0.437, -0.097, 0.043],
        [1388, 459, 510, -0.337, -0.28, 0.026],
        [1439, 455, 493, -0.3, -0.279, 0.043],
        [1465, 473, 491, -0.279, -0.263, 0.011],
      ],
      false,
      0.59,
      "seat",
    );
    for (const [x, y, r] of [
      [738, 688, 0.42],
      [961, 751, 0.49],
      [1215, 787, 0.45],
      [1421, 845, 0.38],
    ])
      feet.push([x, y, r]);
  } else if (id === "oak") {
    loft(
      "Live edge slab",
      [
        [387, 561, 587, -0.83, -0.755, 0.018],
        [404, 532, 607, -0.873, -0.763, 0.035],
        [478, 524, 611, -0.914, -0.694, 0.05],
        [563, 514, 599, -0.957, -0.607, 0.043],
        [633, 506, 604, -0.968, -0.551, 0.046],
        [762, 516, 636, -0.797, -0.43, 0.041],
        [924, 526, 672, -0.675, -0.241, 0.045],
        [1092, 536, 703, -0.501, -0.092, 0.05],
        [1244, 544, 709, -0.382, 0.065, 0.055],
        [1322, 553, 715, -0.328, 0.117, 0.055],
        [1399, 559, 698, -0.251, -0.012, 0.043],
        [1490, 569, 676, -0.198, -0.142, 0.031],
        [1514, 586, 661, -0.178, -0.166, 0.025],
      ],
      false,
      0.48,
      "seat",
    );
    loft(
      "Far split trestle",
      [
        [595, 508, 694, -0.697, -0.813, 0.019],
        [647, 494, 706, -0.683, -0.794, 0.093],
        [733, 472, 719, -0.653, -0.753, 0.066],
        [758, 470, 612, -0.64, -0.651, 0.026],
      ],
      true,
      0.59,
    );
    loft(
      "Near pegged trestle",
      [
        [688, 1185, 1405, 0.052, -0.191, 0.042],
        [732, 1179, 1419, 0.071, -0.184, 0.09],
        [816, 1163, 1432, 0.117, -0.159, 0.093],
        [850, 1155, 1367, 0.134, -0.079, 0.057],
        [881, 1162, 1289, 0.124, 0.091, 0.025],
      ],
      true,
      0.62,
    );
    feet.push([549, 758, 0.3], [1242, 882, 0.314], [1350, 845, 0.23]);
  } else if (id === "bench") {
    // All four back slats are separate solids. The view between them
    // exposes the lake and changes with the learner's viewpoint.
    for (const [j, y0, y1, right] of [
      [0, 357, 338, 1548],
      [1, 400, 399, 1524],
      [2, 445, 461, 1507],
      [3, 488, 521, 1496],
    ]) {
      const x0 = 822 - 15 * j;
      loft(
        "Back slat " + j,
        [
          [x0, y0, y0 + 39, -0.954 + j * 0.039, -0.935 + j * 0.039, 0.017],
          [
            mix(x0, right, 0.47),
            mix(y0, y1, 0.47),
            mix(y0 + 39, y1 + 54, 0.47),
            -0.662 + j * 0.052,
            -0.656 + j * 0.052,
            0.022,
          ],
          [right, y1, y1 + 54, -0.322 + j * 0.058, -0.31 + j * 0.058, 0.025],
        ],
        false,
        0.23,
      );
    }
    loft(
      "Four-board seat",
      [
        [603, 561, 598, -0.528, -0.524, 0.026],
        [625, 548, 602, -0.603, -0.515, 0.029],
        [756, 546, 618, -0.767, -0.409, 0.035],
        [782, 534, 618, -0.806, -0.387, 0.035],
        [906, 540, 629, -0.691, -0.275, 0.036],
        [1131, 554, 655, -0.466, -0.084, 0.039],
        [1309, 572, 677, -0.246, 0.082, 0.042],
        [1345, 575, 666, -0.227, 0.042, 0.042],
        [1445, 582, 619, -0.188, -0.133, 0.025],
        [1468, 583, 594, -0.164, -0.157, 0.012],
      ],
      false,
      0.32,
      "seat",
    );
    tube("Cast return", [
      [639, 517, -0.53, 6],
      [649, 519, -0.55, 7],
      [646, 534, -0.56, 8],
      [623, 537, -0.574, 12],
      [614, 510, -0.575, 12],
      [633, 478, -0.599, 10],
      [660, 469, -0.622, 9],
      [734, 473, -0.744, 7],
      [786, 442, -0.844, 9],
      [819, 368, -0.911, 10],
      [840, 350, -0.952, 8],
      [864, 353, -0.969, 6],
    ]);
    tube("Far back support", [
      [621, 555, -0.552, 10],
      [719, 551, -0.668, 11],
      [758, 535, -0.77, 11],
      [788, 480, -0.836, 10],
      [813, 393, -0.875, 10],
      [838, 351, -0.894, 7],
    ]);
    tube("End scroll", [
      [620, 570, -0.543, 7],
      [625, 609, -0.532, 9],
      [603, 606, -0.533, 11],
      [596, 578, -0.526, 11],
      [615, 554, -0.53, 10],
      [647, 554, -0.559, 7],
    ]);
    tube("Curled arm", [
      [1359, 567, 0.089, 6],
      [1360, 553, 0.096, 7],
      [1369, 551, 0.094, 7],
      [1377, 568, 0.096, 8],
      [1364, 590, 0.104, 12],
      [1335, 579, 0.12, 16],
      [1339, 526, 0.108, 16],
      [1362, 502, 0.078, 14],
      [1454, 501, -0.064, 12],
      [1508, 461, -0.138, 13],
      [1563, 337, -0.222, 17],
      [1588, 342, -0.239, 14],
      [1590, 367, -0.249, 13],
      [1576, 378, -0.245, 9],
      [1567, 361, -0.231, 8],
    ]);
    tube("Cast frame", [
      [1338, 663, 0.087, 14],
      [1357, 632, 0.05, 18],
      [1459, 623, -0.074, 19],
      [1508, 550, -0.163, 19],
      [1530, 469, -0.214, 18],
      [1568, 341, -0.263, 16],
    ]);
    tube("Fillet", [
      [1363, 662, 0.062, 9],
      [1388, 719, 0.04, 9],
      [1456, 650, -0.03, 13],
      [1499, 708, -0.104, 12],
      [1504, 623, -0.127, 10],
    ]);
    tube("Scroll", [
      [1349, 660, 0.105, 8],
      [1357, 678, 0.109, 11],
      [1348, 691, 0.108, 11],
      [1321, 685, 0.118, 15],
      [1320, 645, 0.115, 16],
      [1337, 619, 0.101, 14],
      [1382, 625, 0.046, 12],
    ]);
    tube("Near arch", [
      [1332, 876, 0.117, 22],
      [1340, 800, 0.109, 21],
      [1356, 740, 0.1, 20],
      [1448, 678, -0.028, 21],
      [1503, 704, -0.096, 19],
      [1522, 756, -0.112, 23],
      [1520, 828, -0.12, 26],
    ]);
    tube("Near front brace", [
      [1344, 765, 0.104, 18],
      [1339, 728, 0.103, 18],
      [1328, 684, 0.11, 16],
    ]);
    tube("Near rear brace", [
      [1515, 785, -0.127, 18],
      [1510, 704, -0.101, 16],
      [1515, 556, -0.18, 20],
    ]);
    tube("Far arch", [
      [612, 750, -0.608, 18],
      [625, 699, -0.596, 16],
      [651, 636, -0.594, 15],
      [704, 631, -0.676, 16],
      [766, 671, -0.714, 16],
      [788, 733, -0.706, 19],
    ]);
    tube("Far front brace", [
      [625, 697, -0.61, 14],
      [615, 613, -0.613, 14],
    ]);
    tube("Far rear brace", [
      [782, 706, -0.71, 14],
      [767, 609, -0.708, 13],
    ]);
    for (const [x, y, r] of [
      [613, 771, 37],
      [787, 749, 33],
      [1330, 902, 51],
      [1519, 853, 43],
    ]) {
      const z = footDepth(y);
      loft(
        "Iron shoe",
        [
          [y - 24, x - r * 0.7, x + r * 0.7, z - 0.03, z - 0.037, 0.022],
          [y - 16, x - r, x + r, z, z - 0.013, 0.031],
          [y - 4, x - r, x + r, z, z, 0.004],
          [y, x - r * 0.68, x + r * 0.24, z, z, 0.001],
        ],
        true,
        0.37,
      );
      feet.push([x, y, 0.142]);
    }
  } else {
    leg("Turned front leg", 854, 670, 829, 819, 15, 11);
    leg("Turned back leg", 1127, 694, 1142, 762, 13, 9);
    leg("Turned near front", 1240, 701, 1227, 887, 21, 14);
    leg("Turned far rear", 1402, 649, 1444, 802, 15, 11);
    loft("Stretched canvas back", [
      [850, 555, 579, -0.33, -0.321, 0.006],
      [881, 419, 620, -0.388, -0.315, 0.046],
      [945, 388, 635, -0.53, -0.438, 0.073],
      [1014, 358, 635, -0.645, -0.54, 0.086],
      [1126, 282, 625, -0.715, -0.632, 0.092],
      [1260, 265, 653, -0.661, -0.565, 0.093],
      [1347, 264, 638, -0.544, -0.396, 0.078],
      [1401, 267, 616, -0.421, -0.251, 0.067],
      [1440, 272, 481, -0.361, -0.208, 0.057],
      [1467, 279, 368, -0.326, -0.23, 0.042],
      [1485, 290, 316, -0.298, -0.286, 0.019],
    ]);
    loft(
      "Canvas seat",
      [
        [860, 572, 638, -0.252, -0.235, 0.016],
        [887, 555, 645, -0.309, -0.227, 0.024],
        [965, 535, 657, -0.369, -0.15, 0.044],
        [1105, 510, 676, -0.407, -0.003, 0.064],
        [1220, 517, 685, -0.279, 0.109, 0.073],
        [1253, 523, 693, -0.252, 0.103, 0.057],
        [1339, 536, 665, -0.19, -0.08, 0.019],
        [1409, 586, 646, -0.203, -0.187, 0.021],
      ],
      false,
      0.5,
      "seat",
    );
    loft(
      "Leather valance",
      [
        [821, 635, 673, -0.29, -0.283, 0.03],
        [898, 637, 688, -0.21, -0.213, 0.034],
        [1237, 672, 726, 0.056, 0.083, 0.031],
        [1263, 679, 726, 0.069, 0.072, 0.034],
        [1425, 629, 668, -0.223, -0.221, 0.027],
      ],
      false,
      0.39,
    );
    tube("Walnut left rail", [
      [810, 426, -0.266, 19],
      [844, 414, -0.303, 15],
      [898, 407, -0.369, 13],
      [948, 395, -0.412, 13],
    ]);
    tube("Walnut right rail", [
      [1272, 452, 0.134, 21],
      [1315, 442, 0.079, 19],
      [1376, 426, -0.039, 17],
      [1430, 381, -0.169, 19],
      [1476, 286, -0.321, 12],
    ]);
    for (const near of [true, false]) {
      const x = near ? 1288 : 827,
        y = near ? 462 : 440,
        z = near ? 0.125 : -0.29;
      const rail: Profile[] = [];
      for (const [dy, r] of [
        [-10, 18],
        [0, 18],
        [17, 21],
        [29, 16],
        [36, 19],
        [41, 13],
        [88, 23],
        [109, 19],
        [118, 23],
        [127, 17],
        [139, 22],
        [152, 16],
        [162, 24],
        [near ? 241 : 256, 19],
      ]) {
        const at = x + dy * (near ? -0.181 : 0.068);
        rail.push([y + dy * (near ? 1 : 0.83), at - r, at + r, z, z, r / 656]);
      }
      loft("Turned rail support", rail, true);
    }
    tube("Canvas support", [
      [1393, 655, -0.189, 13],
      [1416, 560, -0.228, 13],
      [1450, 380, -0.282, 12],
    ]);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(coordinates, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new Float32BufferAttribute(color, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.userData.parts = partNames;
  return { geometry: g, feet };
}

function contactMap() {
  const size = 64,
    pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const r = ((x - 31.5) ** 2 + (y - 31.5) ** 2) / 1024;
      pixels[(y * size + x) * 4 + 3] = Math.round(
        244 * Math.max(0, 1 - r) ** 2.35,
      );
    }
  const map = new DataTexture(pixels, size, size, RGBAFormat);
  map.magFilter = map.minFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}
export function buildSeating(
  location: Environment,
  image: HTMLImageElement,
  actor: Group,
  sun: Sunlight,
) {
  const id = physicalSet(location);
  const group = new Group();
  group.name = "Seating-" + id;
  const { geometry, feet } = seatGeometry(id);
  const finish = new Texture(image);
  finish.colorSpace = SRGBColorSpace;
  finish.anisotropy = 4;
  finish.needsUpdate = true;
  // Baked diffuse from the calibrated light map plus a smaller real-time
  // rough reflection. Keeping light on both sides avoids black silhouettes.
  const fabric = new MeshStandardMaterial({
    color: 0x606060,
    emissive: 0xffffff,
    emissiveIntensity: 0.87,
    roughness: id === "office" ? 0.73 : 0.93,
    side: DoubleSide,
    map: finish,
    emissiveMap: finish,
    vertexColors: true,
  });
  // The baked contribution and direct diffuse must share contact occlusion.
  fabric.onBeforeCompile = (shader) => {
    sun.attach(shader);
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;",
    );
  };
  const seat = new Mesh(geometry, fabric);
  seat.name = "Upholstery";
  seat.castShadow = seat.receiveShadow = true;
  group.add(seat);
  const map = contactMap();
  const ao = new MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    opacity: 0.84,
  });
  const shade = new ShadowMaterial({
    opacity: id === "grove" ? 0.29 : 0.39,
    depthWrite: false,
  });
  const ground = new PlaneGeometry(5, 4)
    .rotateX(-Math.PI / 2)
    .translate(0, floor - 0.002, 0);
  const receiver = new Mesh(ground, shade);
  receiver.name = "Floor";
  receiver.receiveShadow = true;
  group.add(receiver);
  const shapes: PlaneGeometry[] = [];
  function shadow(x: number, z: number, w: number, d: number, angle = 0) {
    shapes.push(
      new PlaneGeometry(w, d)
        .rotateX(-Math.PI / 2)
        .rotateY(angle)
        .translate(x, floor + 0.0005, z),
    );
  }
  shadow(
    0.04,
    -0.193,
    id === "office" || id === "meadow" ? 1.71 : 2.28,
    1.31,
    -0.39,
  );
  for (const [x, y, size] of feet) {
    const p = unproject(x, y, footDepth(y));
    shadow(p.x, p.z, 2 * size, 1.82 * size);
  }
  for (const [x, y] of [
    [780, 880],
    [882, 920],
  ]) {
    const p = unproject(x, y, footDepth(y))
      .multiply(actor.scale)
      .add(actor.position);
    shadow(p.x + 0.011, p.z - 0.015, 0.405, 0.207, 0.57);
    shadow(p.x + 0.006, p.z - 0.022, 0.285, 0.143, 0.57);
  }
  let blades: Mesh<BufferGeometry, MeshBasicMaterial> | undefined;
  if (id === "oak" || id === "meadow") {
    const shoePoints = [
      [705, 879],
      [721, 884],
      [748, 886],
      [780, 883],
      [806, 875],
      [829, 866],
      [815, 916],
      [830, 923],
      [850, 927],
      [872, 929],
      [898, 926],
      [915, 913],
      [932, 901],
    ].map(([x, y]) =>
      unproject(x, y, footDepth(y)).multiply(actor.scale).add(actor.position),
    );
    const supports = feet.map(([x, y]) => unproject(x, y, footDepth(y)));
    blades = new Mesh(
      grassGeometry(id, shoePoints, supports),
      new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }),
    );
    blades.name = "Grass";
    group.add(blades);
  }
  const contacts = mergeGeometries(shapes);
  shapes.forEach((g) => g.dispose());
  const patches = new Mesh(contacts, ao);
  patches.name = "Contact";
  group.add(patches);
  return {
    group,
    dispose() {
      blades?.geometry.dispose();
      blades?.material.dispose();
      for (const g of [geometry, ground, contacts]) g.dispose();
      for (const m of [fabric, shade, ao] as Material[]) m.dispose();
      map.dispose();
      finish.dispose();
    },
  };
}
