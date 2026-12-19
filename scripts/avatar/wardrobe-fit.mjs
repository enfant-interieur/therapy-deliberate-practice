import { clamp, mix, ramp, curve, bell } from "./portrait-surface.mjs";
import { registration } from "./registration.mjs";
import template from "./fits/seated-violet.json" with { type: "json" };

// Left and right outline readings from the collar to the elbows, in the
// camera's registration plane. Anchor the hands at the palms, fingers and
// wrist openings. Fit the shoe tops independently of the load-bearing soles.
const reference = [
  [202, 1146, 1201],
  [211, 1105, 1227],
  [228, 1078, 1273],
  [245, 1053, 1291],
  [266, 1026, 1305],
  [300, 1021, 1314],
  [345, 1019, 1325],
  [385, 1015, 1332],
  [409, 1005, 1333],
  [431, 1013, 1329],
  [451, 1011, 1308],
  [468, 1017, 1292],
  [484, 1032, 1279],
  [505, 1035, 1256],
];
const hand = [
  [1040, 477],
  [1064, 468],
  [1083, 481],
  [1031, 510],
  [1037, 553],
  [1060, 540],
  [1084, 491],
  [1127, 478],
  [1173, 483],
  [1174, 505],
  [1118, 514],
];
const sizes = {
  malik: {
    shape: [
      [181, 1181, 1187],
      [196, 1153, 1213],
      [215, 1083, 1260],
      [235, 1035, 1298],
      [254, 1015, 1319],
      [294, 999, 1329],
      [342, 994, 1334],
      [384, 986, 1337],
      [404, 980, 1336],
      [425, 974, 1333],
      [451, 972, 1310],
      [469, 980, 1293],
      [494, 1016, 1279],
      [506, 1017, 1260],
    ],
    neck: [1098, 1177, 1091, 1182, 226, 265],
    hands: [
      [1018, 478],
      [1040, 466],
      [1069, 474],
      [1016, 510],
      [1021, 558],
      [1045, 551],
      [1070, 483],
      [1100, 471],
      [1135, 477],
      [1144, 501],
      [1105, 519],
    ],
    leg: [2, -3, -12, -5, 0.028],
    shoes: [
      [694, 866, 789, 890],
      [811, 972, 814, 928],
    ],
    depth: 1.08,
    form: 0.09,
    trim: 0.64,
    fold: 0.52,
  },
  elise: {
    shape: [
      [214, 1171, 1201],
      [224, 1134, 1224],
      [239, 1103, 1267],
      [252, 1056, 1283],
      [277, 1027, 1298],
      [312, 1018, 1309],
      [358, 1015, 1322],
      [391, 1012, 1326],
      [419, 1003, 1327],
      [439, 1008, 1317],
      [460, 999, 1301],
      [480, 997, 1285],
      [496, 1009, 1274],
      [518, 1030, 1262],
    ],
    neck: [1105, 1182, 1103, 1191, 234, 273],
    hands: [
      [1024, 482],
      [1047, 469],
      [1075, 483],
      [1022, 517],
      [1029, 565],
      [1054, 547],
      [1077, 495],
      [1128, 479],
      [1171, 482],
      [1175, 514],
      [1111, 519],
    ],
    leg: [6, 6, -2, 8, 0.04],
    shoes: [
      [701, 859, 803, 886],
      [818, 955, 833, 925],
    ],
    depth: 1.06,
    form: 0.69,
    trim: 0.86,
    fold: 1.11,
  },
  kenji: {
    shape: [
      [213, 1177, 1190],
      [221, 1140, 1227],
      [237, 1093, 1264],
      [250, 1064, 1288],
      [271, 1030, 1300],
      [308, 1018, 1315],
      [354, 1016, 1325],
      [391, 1014, 1327],
      [411, 1005, 1326],
      [436, 1008, 1323],
      [450, 1005, 1303],
      [471, 1008, 1285],
      [485, 1032, 1268],
      [506, 1034, 1254],
    ],
    neck: [1090, 1170, 1096, 1192, 234, 272],
    hands: [
      [1028, 476],
      [1052, 468],
      [1078, 482],
      [1024, 518],
      [1035, 567],
      [1059, 555],
      [1081, 496],
      [1126, 481],
      [1167, 479],
      [1172, 508],
      [1115, 518],
    ],
    leg: [0, 2, -4, 14, 0.016],
    shoes: [
      [700, 862, 797, 890],
      [812, 957, 828, 928],
    ],
    depth: 0.96,
    form: 0.12,
    trim: 0,
    fold: 0.85,
  },
  nadia: {
    shape: [
      [217, 1191, 1203],
      [226, 1159, 1233],
      [244, 1101, 1276],
      [262, 1058, 1292],
      [282, 1034, 1301],
      [310, 1025, 1307],
      [350, 1022, 1312],
      [391, 1025, 1308],
      [417, 1018, 1306],
      [436, 1016, 1309],
      [453, 1011, 1296],
      [465, 1014, 1286],
      [484, 1025, 1278],
      [507, 1038, 1267],
    ],
    neck: [1101, 1181, 1111, 1195, 244, 271],
    hands: [
      [1032, 469],
      [1051, 457],
      [1083, 476],
      [1028, 514],
      [1037, 556],
      [1061, 535],
      [1080, 493],
      [1127, 481],
      [1199, 473],
      [1204, 503],
      [1126, 516],
    ],
    leg: [0, -1, 1, 31, 0.067],
    shoes: [
      [701, 865, 797, 883],
      [814, 960, 815, 921],
    ],
    depth: 0.99,
    form: 1.06,
    trim: 0,
    fold: 0.89,
  },
  rafael: {
    shape: [
      [215, 1171, 1199],
      [226, 1125, 1221],
      [242, 1086, 1267],
      [258, 1048, 1291],
      [278, 1026, 1307],
      [310, 1013, 1316],
      [351, 1005, 1324],
      [391, 993, 1325],
      [418, 985, 1322],
      [438, 977, 1318],
      [457, 974, 1302],
      [476, 978, 1296],
      [493, 997, 1284],
      [518, 1026, 1261],
    ],
    neck: [1093, 1184, 1098, 1198, 250, 280],
    hands: [
      [1016, 485],
      [1039, 475],
      [1063, 485],
      [1022, 521],
      [1034, 575],
      [1054, 565],
      [1073, 494],
      [1119, 478],
      [1155, 484],
      [1161, 515],
      [1118, 531],
    ],
    leg: [3, 3, -8, -2, 0.038],
    shoes: [
      [695, 870, 787, 889],
      [811, 978, 812, 928],
    ],
    depth: 1.1,
    form: 0.12,
    trim: 0,
    fold: 0.75,
  },
};

// The source seam need not be equally far from the two elbows. Fit the
// visible silhouette with monotone segments and keep seam allowances inside.
// Below the elbows the seat and floor take precedence over image space.
function section(stations, y) {
  let i = 1;
  while (i < stations.length - 1 && stations[i][0] < y) i++;
  const a = stations[i - 1],
    b = stations[i];
  return [i, clamp((y - a[0]) / (b[0] - a[0]))];
}
const spline = (points) =>
  points[0].map((_, j) => points.map((row, i) => [i, row[j]]));
const between = (x, a, b) => clamp((x - a) / (b - a));

export function fitWardrobe(id, body) {
  if (id === "violet") return;
  const model = sizes[id],
    { shape } = model;
  const shoulders = ({ landmarks: p }) => p[11][0] - p[12][0];
  const chest = clamp(shoulders(body) / shoulders(template) - 0.9);
  const [topL, topR, bottomL, bottomR, chin, neckBase] = model.neck;
  const palm = registration(
    hand.map((p, j) => [...p, ...model.hands[j]]),
    0.0035,
  );
  const original = spline(reference),
    outline = spline(shape);
  function shouldersAt(x, y, inset) {
    const [i, t] = section(reference, y);
    const [, l, r] = original.map((p) => curve(p, i + t - 1));
    const [v, L, R] = outline.map((p) => curve(p, i + t - 1));
    const s = between(x, l, r);
    // The narrow top station lies behind the neck.
    const u = mix(L, R, s);
    const allowance = inset * mix(3.9, 2.3, ramp(253, 329, v));
    const a = Math.min(R - allowance, Math.max(L + allowance, u));
    const b = v + inset * mix(6, 0, ramp(240, 302, v));
    return [a, b];
  }
  function upper(x, y, inset = 0) {
    const [u, v] = shouldersAt(x, y, inset);
    const handWeight = ramp(423, 478, y) * (1 - ramp(1175, 1281, x));
    const [a, b] = handWeight ? palm(x, y) : [u, v];
    return [mix(u, a, handWeight), mix(v, b, handWeight)];
  }
  // Stations around the posterior triangle and the slope of the trapezius.
  // The high shoulder begins before the neck meets the opposite clavicle.
  const clavicles = {
    malik: [
      [176, 1085, 1180],
      [184, 1083, 1189],
      [194, 1084, 1210],
      [205, 1086, 1239],
      [212, 1081, 1257],
      [219, 1065, 1274],
      [233, 1037, 1297],
    ],
    elise: [
      [191, 1107, 1181],
      [207, 1109, 1189],
      [213, 1109, 1201],
      [223, 1109, 1232],
      [232, 1105, 1258],
      [239, 1089, 1271],
      [258, 1053, 1284],
    ],
    kenji: [
      [189, 1087, 1174],
      [205, 1090, 1177],
      [211, 1092, 1185],
      [218, 1093, 1208],
      [225, 1092, 1229],
      [233, 1085, 1249],
      [250, 1059, 1279],
    ],
    nadia: [
      [192, 1099, 1182],
      [206, 1104, 1187],
      [215, 1108, 1196],
      [221, 1110, 1215],
      [229, 1109, 1238],
      [237, 1102, 1257],
      [261, 1056, 1294],
    ],
    rafael: [
      [194, 1086, 1182],
      [206, 1089, 1185],
      [213, 1091, 1198],
      [220, 1092, 1219],
      [227, 1091, 1237],
      [235, 1086, 1258],
      [257, 1045, 1295],
    ],
  };
  const neckProfile = [
    [152, topL + 3, topR - 13, -0.012, 0.034],
    [166, topL - 2, topR - 6, -0.017, 0.046],
    ...clavicles[id].map(([y, l, r], i) => [
      y,
      l,
      r,
      -0.026 - 0.0095 * i,
      0.055 + 0.0066 * i,
    ]),
  ];
  const sections = [
    [-0.091, 0.122, 1.5, 14],
    [-0.092, 0.136, 11, 19],
    [-0.091, 0.159, 28],
    [-0.09, 0.17, 31],
    [-0.096, 0.15, 37],
    [-0.108, 0.145, 48],
    [-0.115, 0.147, 52],
  ];
  for (const [i, [axis, radius, inset, far = inset]] of sections.entries()) {
    const [y, left, right] = shape[i + 4];
    neckProfile.push([y, left + inset, right - far * 0.84, axis, radius]);
  }
  neckProfile.push(
    [483, 1070, 1273, -0.128, 0.147],
    [527, 1067, 1272, -0.152, 0.139],
    [566, 1061, 1259, -0.155, 0.123],
    [592, 1099, 1246, -0.148, 0.09],
    [600, 1144, 1222, -0.138, 0.052],
  );
  function torso({ x, y, z, u, v, shade }) {
    // Continue one sweep through the base of the neck and across the
    // clavicle. Register the visible skin under the head with the clean
    // interval between the photographed chin and collar. Do not repeat
    // any row across the throat.
    const q = ramp(192, 247, y);
    const l = mix(topL, bottomL, q),
      r = mix(topR, bottomR, q);
    const gain = ramp(174, 258, y);
    // Only remap the narrow strip formerly covered by the photographed
    // head. Blend across the clavicles above the ribbed collar.
    const h = Math.max(9, chin - 194);
    const a = ramp(l - 19, l + 11, u) * ramp(r + 12, r - 19, u);
    const w = a * (1 - ramp(chin - 13, chin + 18, y));
    const tx = mix(l + 7, r - 7, between(u, l - 6, r + 4));
    const ty = mix(chin + 1, chin + 18, between(y, chin - h, chin + 18));
    const allowance = (9 - 4 * gain) * (1 - ramp(224, 284, y));
    const inset = 2.4 * (1 - ramp(265, 338, y));
    const U = mix(u + Math.sign(1140 - u) * inset, tx, w);
    const V = mix(v + allowance, ty, w);
    const falloff =
      1 - 0.47 * (1 - ramp(183, 253, y)) * bell(x - 1126, y - 193, 80, 84);
    return {
      x,
      y,
      z:
        z +
        ramp(-0.1, 0.06, z) *
          bell(x - 1150, y - 340, 136, 104) *
          ((model.depth - 1) * 0.124 + chest * 0.014),
      u: U,
      v: V,
      shade: shade * falloff,
    };
  }
  return {
    ...model,
    neckProfile,
    place(section, p) {
      const { x, y, z, u, v, shade } = p;
      switch (section) {
        case "torso":
          return torso(p);
        case "sleeves": {
          const [a, b] = upper(x, y),
            [q, r] = upper(u, v, 1);
          return { x: a, y: b, z, u: q, v: r, shade };
        }
        case "hands": {
          const [a, b] = palm(x, y),
            [c, d] = palm(u, v);
          return { x: a, y: b, z, u: c, v: d, shade };
        }
        case "nearLeg":
        case "farLeg": {
          const near = section === "nearLeg";
          const [knee, h, shift, hem, fill] = model.leg;
          const shin =
            ramp(near ? 542 : 496, near ? 625 : 571, y) *
            ramp(near ? 1162 : 1024, near ? 1086 : 955, x);
          const bottom = ramp(530, near ? 808 : 784, y);
          const axis = near ? 1085 - 0.51 * (y - 550) : 959 - 0.435 * (y - 504);
          const lateral = mix(
            near ? knee : -knee,
            near ? 0 : shift * 0.33,
            bottom,
          );
          const rise = mix(h, hem, bottom);
          const w = ramp(533, 756, y);
          const delta = near
            ? id === "malik" || id === "rafael"
              ? 13
              : 0
            : shift * 0.45;
          let U =
            u + mix(lateral, delta, w) + (axis - u) * shin * (0.12 + 0.16 * w);
          let V = v + rise - (near ? 7 : 4) * w;
          if (near) {
            // Follow the hem continuously through the knee. Squeeze only the
            // area obscured by the hand toward visible cloth on the thigh.
            const seam = 515 + rise + 41 * ramp(1140, 1050, U);
            const press = ramp(seam + 41, seam - 10, V);
            V = mix(V, Math.max(seam, V + 6), press);
            U += press * 5;
            // Preserve the grain up to the side seam, even where the hem
            // covers the hip and there is no exposed source material.
            if (U > 1204) U = 1204 + (U - 1204) * 0.63;
            V = Math.min(V, 791 + 0.48 * (U - 910) + hem);
          } else {
            const limit = id === "malik" || id === "rafael" ? 955 : 970;
            // Turn the weave around the far knee instead of streaking the
            // last visible texel of the trouser behind the other leg.
            if (U > limit)
              U = mix(limit + 35 * Math.sin((U - limit) / 45), U, shin);
            const wrist = id === "malik" || id === "rafael" ? 968 : 994;
            V = Math.max(494 + h + 32 * ramp(wrist - 21, wrist + 32, U), V);
            V = Math.min(V, 769 + 0.39 * (U - 802) + hem);
          }
          const palmEdge = bell(x - 1075, y - 537, 46, 43);
          const support = near
            ? { malik: 10, elise: 2, kenji: 1, nadia: 7, rafael: -2 }[id] *
              palmEdge
            : 0;
          const edge = near ? 514 + 0.2 * Math.max(0, 1160 - x) : 491;
          const penumbra = near
            ? bell(x - 1157, y - edge, 101, 22)
            : bell(x - 1031, y - edge, 71, 44);
          return {
            x: x + shin * ((x - axis) * fill + lateral * 0.6),
            y: y + bottom * shin * hem * 0.78 - support,
            z,
            u: U,
            v: V,
            shade: shade * (1 - 0.36 * penumbra),
          };
        }
        case "shoes":
        case "ankles": {
          const foot = section === "shoes";
          const near = foot ? p.near : x > 895;
          const [start, end, top, bottom] = model.shoes[Number(near)];
          const [left, rightEdge, Y, base] = near
            ? [814, 949, 822, 929]
            : [705, 863, 793, 886];
          const f = between(x, left, rightEdge);
          // Keep the planar sole and ankle on the same world-space support.
          const X = mix(start + 2, end - 3, f);
          const V = mix(top + 2, bottom - 3, between(v, Y, base));
          const slope = near ? 0.73 : 0.53;
          const heelPad = Math.max(0, f - 0.46) * (end - start) * slope;
          return {
            x: foot ? mix(x, X, 0.55) : x,
            y,
            z,
            u: foot ? X : mix(u, X, 0.46),
            v: foot ? Math.min(bottom - heelPad, V) : V,
            shade,
          };
        }
        default:
          throw Error("Unknown garment region " + section);
      }
    },
  };
}
