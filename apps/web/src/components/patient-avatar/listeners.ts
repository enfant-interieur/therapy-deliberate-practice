import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";
import { station } from "./seating";
import { sealRings } from "./sweep";
import optics from "./optics.json";

// The camera peers past the listener's right shoulder. Fit the near side
// of each closed section in the reference lens, then turn it away from us.
// Coordinates carry axial depth and a radius in metres.
type Ring = [number, number, number, number, number];
const { left, eye, distance, width, focal, horizon, floor } = optics;
const screenY = (y: number) => horizon + (y - 165) * 1.048;
const ground = (y: number) =>
  distance - ((eye - floor) * focal) / (screenY(y) - horizon);
function unproject(x: number, y: number, z: number) {
  const lens = (distance - z) / focal;
  return new Vector3(
    left + (140 + (x - 449) * 1.048 - width / 2) * lens,
    Math.max(floor, eye + (horizon - screenY(y)) * lens),
    z,
  );
}
export const listenerPivot = () => unproject(443, 257, 1.82);

class Sections {
  private points: number[] = [];
  private indices: number[] = [];
  private uv: number[] = [];
  private color: number[] = [];
  loft(path: Ring[], columns = 18, rows = 15, horizontal = false) {
    for (let j = 0; j <= rows; j++) {
      const [along, low, high, z, radius] = path[0].map((_, i) =>
        station(path, j / rows, i),
      );
      const mid = 0.5 * (low + high);
      for (let i = 0; i < columns; i++) {
        const angle = (2 * Math.PI * i) / columns;
        const across = mid - 0.5 * (high - low) * Math.cos(angle);
        const facing = Math.sin(angle);
        const x = horizontal ? along : across,
          y = horizontal ? across : along;
        const sample =
          across + (mid - across) * (0.014 + Math.max(0, -facing) * 0.57);
        const vertex = unproject(x, y, z + radius * facing);
        this.points.push(vertex.x, vertex.y, vertex.z);
        this.uv.push(
          (horizontal ? x : sample) / 1024,
          1 - Math.min(1535.5, horizontal ? sample : y) / 1536,
        );
        const shade = 0.84 + 0.12 * Math.min(1, 1.8 * facing);
        this.color.push(shade, shade, shade);
      }
    }
    sealRings(
      this.indices,
      this.points,
      [
        { values: this.uv, size: 2 },
        { values: this.color, size: 3 },
      ],
      columns,
      rows,
      horizontal,
    );
  }
  finish() {
    const shape = new BufferGeometry();
    shape.setAttribute("position", new Float32BufferAttribute(this.points, 3));
    shape.setAttribute("uv", new Float32BufferAttribute(this.uv, 2));
    shape.setAttribute("color", new Float32BufferAttribute(this.color, 3));
    shape.setIndex(this.indices);
    shape.computeVertexNormals();
    return shape;
  }
}

function healer(skull: Sections, shawl: Sections, hands: Sections) {
  skull.loft(
    [
      [9, 440, 501, 1.824, 0.008],
      [24, 400, 538, 1.821, 0.055],
      [71, 355, 565, 1.825, 0.083],
      [124, 330, 583, 1.82, 0.098],
      [172, 318, 578, 1.817, 0.105],
      [210, 320, 581, 1.805, 0.104],
      [260, 333, 579, 1.796, 0.096],
      [286, 347, 562, 1.791, 0.075],
      [310, 382, 515, 1.786, 0.058],
      [333, 417, 484, 1.78, 0.016],
    ],
    32,
    32,
  );
  skull.loft(
    [
      [134, 539, 551, 1.87, 0.01],
      [147, 530, 560, 1.871, 0.013],
      [180, 527, 556, 1.87, 0.016],
      [222, 533, 546, 1.847, 0.004],
    ],
    12,
    10,
  );
  // Plait, neck and the mantle over the shoulders.
  shawl.loft(
    [
      [231, 409, 493, 1.801, 0.067],
      [271, 314, 521, 1.81, 0.084],
      [327, 256, 576, 1.821, 0.12],
      [400, 196, 656, 1.835, 0.146],
      [449, 174, 690, 1.833, 0.154],
      [518, 153, 676, 1.819, 0.161],
      [591, 140, 619, 1.805, 0.155],
      [702, 109, 596, 1.784, 0.175],
      [845, 69, 634, 1.761, 0.196],
      [933, 53, 649, 1.75, 0.209],
      [1038, 79, 664, 1.743, 0.183],
      [1115, 132, 622, 1.738, 0.148],
      [1210, 192, 606, 1.7, 0.065],
      [1254, 261, 568, 1.696, 0.022],
    ],
    34,
    36,
  );
  shawl.loft(
    [
      [183, 339, 398, 1.902, 0.011],
      [251, 347, 389, 1.928, 0.025],
      [369, 306, 351, 1.966, 0.025],
      [488, 291, 337, 1.984, 0.023],
      [582, 287, 314, 1.979, 0.016],
      [715, 247, 311, 1.963, 0.021],
      [761, 262, 307, 1.955, 0.005],
    ],
    12,
    22,
  );
  shawl.loft(
    [
      [709, 604, 712, 1.7, 0.088],
      [798, 556, 768, 1.727, 0.161],
      [933, 495, 753, 1.744, 0.18],
      [1075, 467, 744, 1.747, 0.157],
      [1227, 554, 757, 1.749, 0.123],
      [1272, 625, 706, 1.697, 0.071],
    ],
    20,
    17,
  );
  hands.loft([
    [428, 612, 641, 1.73, 0.018],
    [504, 591, 672, 1.733, 0.05],
    [632, 576, 711, 1.741, 0.061],
    [711, 565, 711, 1.759, 0.063],
    [756, 583, 792, 1.753, 0.066],
    [804, 637, 765, 1.709, 0.039],
  ]);
  hands.loft(
    [
      [650, 690, 799, 1.77, 0.059],
      [733, 697, 807, 1.705, 0.055],
      [796, 709, 790, 1.67, 0.052],
      [830, 710, 783, 1.648, 0.041],
      [868, 698, 787, 1.626, 0.034],
      [895, 718, 788, 1.616, 0.031],
      [917, 751, 776, 1.609, 0.011],
    ],
    18,
    16,
    true,
  );
  // The drum leans across the knees. Model its rim and the supporting wrist.
  hands.loft(
    [
      [625, 649, 721, 1.48, 0.02],
      [704, 608, 780, 1.491, 0.04],
      [809, 582, 799, 1.497, 0.051],
      [867, 577, 792, 1.519, 0.049],
      [912, 605, 753, 1.541, 0.046],
      [942, 657, 692, 1.554, 0.014],
    ],
    24,
    24,
    true,
  );
  hands.loft(
    [
      [623, 600, 680, 1.53, 0.038],
      [689, 593, 654, 1.541, 0.041],
      [728, 578, 628, 1.558, 0.028],
      [779, 586, 611, 1.57, 0.016],
    ],
    14,
    12,
    true,
  );
}

function clinician(head: Sections, jacket: Sections, arms: Sections) {
  head.loft(
    [
      [9, 389, 466, 1.855, 0.009],
      [29, 359, 505, 1.857, 0.05],
      [80, 301, 560, 1.852, 0.096],
      [132, 280, 580, 1.845, 0.114],
      [174, 277, 563, 1.828, 0.123],
      [219, 266, 559, 1.823, 0.126],
      [266, 296, 545, 1.812, 0.107],
      [297, 350, 530, 1.795, 0.094],
      [323, 362, 485, 1.792, 0.052],
      [358, 400, 449, 1.798, 0.015],
    ],
    32,
    30,
  );
  head.loft(
    [
      [163, 534, 556, 1.797, 0.009],
      [175, 551, 590, 1.786, 0.016],
      [199, 545, 578, 1.773, 0.014],
      [212, 549, 559, 1.768, 0.004],
    ],
    12,
    10,
  );
  jacket.loft(
    [
      [286, 365, 441, 1.819, 0.069],
      [315, 333, 490, 1.828, 0.084],
      [347, 302, 508, 1.831, 0.105],
      [397, 217, 598, 1.834, 0.145],
      [480, 190, 619, 1.824, 0.158],
      [581, 203, 613, 1.813, 0.149],
      [700, 230, 604, 1.801, 0.141],
      [819, 173, 647, 1.79, 0.165],
      [922, 140, 723, 1.778, 0.191],
      [994, 113, 713, 1.756, 0.168],
      [1033, 244, 626, 1.752, 0.121],
      [1048, 362, 515, 1.734, 0.032],
    ],
    32,
    32,
  );
  arms.loft([
    [390, 561, 599, 1.827, 0.022],
    [414, 526, 626, 1.826, 0.071],
    [496, 521, 638, 1.826, 0.081],
    [618, 510, 640, 1.809, 0.082],
    [725, 515, 658, 1.814, 0.069],
    [809, 545, 655, 1.783, 0.061],
    [847, 607, 654, 1.774, 0.014],
  ]);
  arms.loft(
    [
      [558, 742, 813, 1.812, 0.019],
      [602, 719, 840, 1.798, 0.06],
      [662, 733, 843, 1.751, 0.056],
      [751, 742, 824, 1.701, 0.047],
      [766, 760, 797, 1.676, 0.025],
    ],
    20,
    16,
    true,
  );
  arms.loft(
    [
      [574, 604, 712, 1.646, 0.047],
      [622, 629, 720, 1.597, 0.048],
      [665, 619, 684, 1.578, 0.039],
      [709, 593, 660, 1.563, 0.036],
      [753, 586, 636, 1.555, 0.026],
      [797, 610, 621, 1.552, 0.005],
    ],
    14,
    14,
    true,
  );
  // Notebook crossing the knees, the writing wrist and the pencil.
  arms.loft(
    [
      [611, 746, 824, 1.486, 0.012],
      [620, 752, 814, 1.493, 0.013],
      [632, 747, 811, 1.493, 0.013],
      [781, 642, 839, 1.567, 0.016],
      [791, 714, 817, 1.563, 0.008],
    ],
    18,
    17,
  );
  arms.loft(
    [
      [717, 732, 751, 1.684, 0.011],
      [743, 699, 786, 1.679, 0.039],
      [774, 682, 777, 1.662, 0.038],
      [805, 677, 744, 1.647, 0.029],
      [826, 691, 714, 1.634, 0.011],
    ],
    16,
    14,
    true,
  );
  arms.loft(
    [
      [777, 689, 699, 1.676, 0.005],
      [815, 660, 673, 1.662, 0.006],
      [838, 638, 650, 1.655, 0.005],
    ],
    10,
    8,
    true,
  );
  jacket.loft([
    [778, 781, 849, 1.556, 0.042],
    [804, 672, 878, 1.553, 0.085],
    [884, 651, 896, 1.545, 0.122],
    [1010, 591, 903, 1.532, 0.122],
    [1136, 686, 904, 1.538, 0.095],
    [1260, 691, 921, 1.566, 0.079],
    [1316, 696, 782, 1.59, 0.068],
    [1360, 701, 761, 1.647, 0.049],
  ]);
}

export function listenerGeometry(therapy = false) {
  const skull = new Sections(),
    shawl = new Sections(),
    hands = new Sections(),
    stool = new Sections();
  if (therapy) clinician(skull, shawl, hands);
  else healer(skull, shawl, hands);
  // The lower legs are mostly outside the conversational camera but stay
  // modelled around the seat, with shoes and stool legs meeting the floor.
  shawl.loft([
    [781, 805, 865, 1.52, 0.038],
    [804, 727, 909, 1.498, 0.072],
    [901, 692, 946, 1.494, 0.105],
    [966, 700, 964, 1.505, 0.116],
    [1019, 701, 938, 1.53, 0.104],
    [1158, 699, 932, 1.55, 0.11],
    [1223, 712, 845, 1.59, 0.079],
    [1254, 749, 828, 1.595, 0.056],
  ]);
  shawl.loft([
    [1078, 554, 695, 1.42, 0.067],
    [1214, 534, 660, 1.395, 0.073],
    [1365, 534, 641, 1.389, 0.054],
  ]);
  for (const [x, y, scale] of [
    [699, 1450, 1],
    [526, 1427, 0.57],
  ]) {
    const k = ground(y) - 0.028;
    shawl.loft(
      [
        [y - 236, x + 36, x + 136 * scale, k - 0.107, 0.04],
        [y - 160, x + 7, x + 140 * scale, k - 0.087, 0.058],
        [y - 98, x, x + 159 * scale, k - 0.072, 0.072],
        [y - 75, x - 8, x + 230 * scale, k - 0.05, 0.077],
        [y - 42, x - 13, x + 273 * scale, k - 0.03, 0.062],
        [y - 10, x - 9, x + 247 * scale, k + 0.017, 0.053],
        [y, x, x + 99 * scale, k + 0.012, 0.025],
      ],
      20,
      16,
    );
  }
  stool.loft(
    therapy
      ? [
          [1016, 244, 512, 1.856, 0.111],
          [1045, 153, 571, 1.854, 0.175],
          [1083, 157, 574, 1.854, 0.171],
          [1105, 287, 461, 1.856, 0.124],
        ]
      : [
          [1020, 281, 448, 1.856, 0.11],
          [1049, 196, 502, 1.854, 0.172],
          [1085, 181, 490, 1.854, 0.166],
          [1108, 245, 451, 1.856, 0.121],
        ],
    26,
    10,
  );
  for (const [start, end, y, r] of [
    [251, 135, 1498, 33],
    [418, 468, 1524, 39],
    [516, 627, 1456, 26],
    [372, 330, 1423, 25],
  ]) {
    const z = ground(y);
    stool.loft(
      [
        [1070, start - r, start + r, z, r / 1193],
        [1098, start - r, start + r, z, r / 1184],
        [y - 14, end - r, end + r, z, r / 1151],
        [y, end - r + 1, end + r - 1, z, r / 1164],
      ],
      14,
      9,
    );
  }
  stool.loft(
    [
      [178, 1253, 1308, 1.878, 0.017],
      [425, 1270, 1321, 1.841, 0.022],
      [601, 1267, 1304, 1.725, 0.017],
    ],
    12,
    12,
    true,
  );
  return {
    Head: skull.finish(),
    Clothing: shawl.finish(),
    Arms: hands.finish(),
    Stool: stool.finish(),
  };
}
