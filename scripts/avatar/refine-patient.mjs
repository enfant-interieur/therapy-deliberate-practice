import { HeadPart, fitHead } from "./head-fit.mjs";
import { bell, clamp, curve, mix, ramp } from "./portrait-surface.mjs";
import { buildBust } from "./portrait-bust.mjs";

// Keep the channel order stable for cached players and for authored poses.
export const controls = [
  "browDownRight",
  "viseme_RR",
  "browDownLeft",
  "eyeLookOutLeft",
  "mouthFrownLeft",
  "viseme_FF",
  "eyeLookOutRight",
  "viseme_PP",
  "browInnerUp",
  "viseme_DD",
  "viseme_aa",
  "cheekSquintLeft",
  "eyeBlinkLeft",
  "eyeLookUpLeft",
  "viseme_SS",
  "eyeLookDownRight",
  "viseme_E",
  "eyeBlinkRight",
  "viseme_I",
  "eyeLookInRight",
  "mouthFrownRight",
  "eyeLookDownLeft",
  "jawOpen",
  "viseme_U",
  "browOuterUpLeft",
  "eyeLookUpRight",
  "viseme_O",
  "eyeLookInLeft",
  "browOuterUpRight",
  "viseme_CH",
  "cheekSquintRight",
  "viseme_TH",
  "viseme_L",
  "viseme_kk",
];
const cx = 652;
const contour = [
  [64, 8],
  [92, 93],
  [144, 156],
  [206, 190],
  [285, 203],
  [370, 205],
  [455, 198],
  [515, 185],
  [575, 175],
  [612, 164],
  [641, 147],
  [666, 124],
  [695, 88],
  [721, 50],
  [731, 27],
  [735, 5],
];
const width = (y) => curve(contour, y);
const eyes = [
  {
    x: 558,
    y: 416,
    sign: -1,
    side: "Right",
    top: [
      [516, 418],
      [529, 410],
      [544, 405],
      [558, 404],
      [576, 407],
      [590, 415],
      [604, 429],
    ],
    bottom: [
      [516, 418],
      [528, 425],
      [544, 431],
      [558, 432],
      [574, 431],
      [590, 429],
      [604, 429],
    ],
  },
  {
    x: 745,
    y: 414,
    sign: 1,
    side: "Left",
    top: [
      [700, 428],
      [712, 416],
      [729, 405],
      [745, 402],
      [763, 403],
      [778, 408],
      [790, 416],
    ],
    bottom: [
      [700, 428],
      [714, 427],
      [731, 429],
      [745, 430],
      [761, 429],
      [778, 424],
      [790, 416],
    ],
  },
];
function lids(eye, x) {
  const a = eye.top[0][0],
    b = eye.top.at(-1)[0];
  const t = clamp((x - a) / (b - a));
  const top = curve(eye.top, x),
    bottom = curve(eye.bottom, x);
  return {
    top,
    bottom,
    t,
    span: Math.max(0, bottom - top),
    outside: Math.max(0, a - x, x - b),
  };
}
const eyeSurface = (eye, x, y) =>
  150 +
  42 *
    Math.sqrt(
      Math.max(0, 1 - ((x - eye.x) / 54) ** 2 - ((y - eye.y) / 52) ** 2),
    );
const seam = (x) =>
  curve(
    [
      [577, 612],
      [598, 615],
      [627, 612.9],
      [652, 615],
      [675, 612],
      [701, 613.5],
      [727, 609.6],
    ],
    x,
  );

// Transverse sections pass through the cheekbones, mandibular angle and
// mental protuberance. Superimpose paired and midline features in depth.
function relief(x, y) {
  const a = x - cx,
    d = Math.abs(a),
    r = d / width(y);
  const rim = curve(
    [
      [64, -50],
      [300, -15],
      [450, 5],
      [570, 17],
      [630, 50],
      [686, 110],
      [720, 153],
      [735, 181],
    ],
    y,
  );
  const front = curve(
    [
      [64, -40],
      [113, 94],
      [220, 190],
      [316, 213],
      [387, 198],
      [441, 204],
      [514, 207],
      [552, 202],
      [590, 208],
      [614, 211],
      [653, 199],
      [668, 195],
      [702, 210],
      [735, 184],
    ],
    y,
  );
  let z = mix(rim, front, Math.sqrt(Math.max(0, 1 - r * r)));
  const lump = (dx, dy, w, h) => bell(d - dx, y - dy, w, h);
  z +=
    32 * lump(121, 485, 68, 67) +
    15 * lump(90, 365, 78, 27) -
    12 * lump(145, 580, 47, 66);
  z +=
    33 * lump(0, 464, 30, 72) +
    22 * lump(0, 500, 28, 47) +
    42 * lump(0, 522, 29, 23) +
    30 * lump(32, 534, 15, 15) +
    19 * lump(0, 548, 11, 11) -
    11 * lump(22, 543, 8, 4) -
    4 * lump(47, 544, 5, 11) +
    4 * lump(10, 576, 6, 16);
  const mouthY = y - seam(x);
  z +=
    (18 * bell(0, mouthY + 13, 1, 12) +
      19 * bell(0, mouthY - 16, 1, 15) +
      3 * lump(21, 600, 18, 9) -
      3 * bell(0, mouthY, 1, 2.2)) *
      ramp(80, 25, d) -
    6 * lump(74, 612, 12, 10);
  const eye = eyes[Number(a > 0)];
  const { top, bottom, outside } = lids(eye, x);
  const edge = Math.hypot(outside, Math.max(top - y, y - bottom, 0));
  const globe = eyeSurface(eye, x, y);
  const apron = ramp(24, 2, edge);
  z = mix(
    z - 9 * lump(100, 421, 65, 46),
    globe + 2 + 5 * ramp(0, 6, edge),
    apron,
  );
  return z;
}

// Total vertical parting, upper lip lift, corner spread, lip protrusion,
// lower incisor travel, jaw travel and tongue lift in reference units.
const phones = {
  aa: [64, 10, 4, 0, 55, 42, 0],
  E: [35, 12, 13, -2, 21, 17, 6],
  I: [23, 11, 16, -2, 13, 10, 7],
  O: [48, 9, -28, 24, 37, 29, 1],
  U: [24, 5, -34, 30, 23, 15, 2],
  PP: [0, 0, -6, 6, 0, 0, 0],
  FF: [13, 13, 4, -3, 10, 5, 1],
  SS: [14, 9, 7, 0, 5, 6, 9],
  CH: [21, 9, -13, 15, 12, 9, 8],
  DD: [29, 12, 1, 0, 12, 10, 19],
  RR: [32, 8, -14, 13, 19, 14, 13],
  TH: [25, 10, 3, 1, 20, 14, 9],
  L: [33, 10, 6, 0, 25, 17, 21],
  kk: [36, 7, -2, 1, 27, 23, 6],
  jawOpen: [43, 0, 0, 0, 40, 39, 0],
};
const phoneOf = (key) => phones[key.replace("viseme_", "")];
const speechKeys = controls.filter((k) => phoneOf(k)?.[4]);
function mouthMotion(x, y, upper, key) {
  const pose = phoneOf(key);
  if (!pose) return;
  const [part, lift, spread, purse, , chin] = pose;
  const a = x - cx,
    d = Math.abs(a),
    v = y - seam(x);
  // Rotate around the mandibular joint, carrying the skin under the
  // lower lip with the chin. The corners remain anchored in the cheeks.
  const fold = upper ? 0 : ramp(20, 81, v);
  const jaw = chin * fold * ramp(192, 57, d);
  const local = ramp(143, 53, d) * ramp(upper ? 52 : 73, 14, Math.abs(v));
  const mid = clamp(1 - (d / 75) ** 2);
  const rounded = key === "viseme_O" || key === "viseme_U";
  const mouthRadius = key === "viseme_O" ? 58 : 50;
  const open = rounded
    ? clamp(1 - (d / mouthRadius) ** 2) ** 0.78
    : mid ** (spread < 0 ? 1.29 : 0.82);
  const pucker = purse * local * ramp(92, 40, d);
  const roll = bell(d, v, 58, 14);
  const seal = key === "viseme_PP";
  const bite = key === "viseme_FF" && !upper;
  const cheek = bell(d - 92, v + 21, 41, 42);
  const close = seal ? -v * 0.45 * ramp(32, 5, Math.abs(v)) : 0;
  const smile = spread > 0 ? -0.24 * spread * ramp(14, 70, d) : 0;
  const corners =
    part *
    (rounded ? 0.245 : 0.14) *
    (1 - (rounded ? open : mid)) *
    ramp(0, 12, part);
  const shift = (upper ? -lift : part - lift) * open + corners + smile + close;
  return [
    spread * local * (a / 75) + Math.sign(a) * cheek * spread * 0.16,
    shift * local + jaw - Math.max(0, spread) * cheek * 0.32,
    pucker +
      roll * (seal ? -7 : bite ? -16 : 0.09 * part) -
      jaw * (0.25 + 0.12 * fold) +
      cheek * (0.13 * spread - 0.05 * part),
  ];
}
function expression(x, y, upper, eye) {
  const { sign, side } = eye;
  const { top, bottom, span, outside } = lids(eye, x);
  const upperLid = y < (top + bottom) / 2;
  const dist = upperLid ? top - y : y - bottom;
  const edge =
    ramp(12, 0, outside) * ramp(upperLid ? 47 : 28, upperLid ? 7 : 4, dist);
  const brow = bell(x - eye.x, y - 366, 66, 21);
  const inner = bell(Math.abs(x - cx) - 54, y - 371, 39, 26);
  const cheek = bell(x - eye.x - sign * 20, y - 467, 57, 47);
  return (key) => {
    if (phoneOf(key)) return mouthMotion(x, y, upper, key);
    if (key === "browInnerUp")
      return [sign * inner * -4, -25 * inner, inner * 4];
    if (!key.endsWith(side)) return;
    const name = key.slice(0, -side.length);
    if (name === "browOuterUp")
      return [
        sign * brow,
        -19 * brow * ramp(0, 48, sign * (x - eye.x) + 28),
        brow * 3,
      ];
    if (name === "browDown")
      return [-sign * inner * 12, 13 * brow + 6 * inner, 5 * brow];
    if (name === "cheekSquint")
      return [sign * cheek, -13 * cheek - (upperLid ? 0 : 6 * edge), 7 * cheek];
    if (name === "mouthFrown")
      return [0, 23 * bell(x - cx - sign * 73, y - 614, 34, 32), 0];
    if (name === "eyeBlink") {
      const dy = (upperLid ? 0.85 : -0.24) * span * edge;
      // The lids follow the cornea. The rims overlap just enough at closure
      // to conceal the eye, including at oblique angles.
      return [
        0,
        dy,
        (eyeSurface(eye, x, y + dy) - eyeSurface(eye, x, y) + 9) * edge,
      ];
    }
    if (name === "eyeLookDown" || name === "eyeLookUp")
      return [0, edge * (name === "eyeLookDown" ? 7 : -6), edge * 2];
    if (name === "eyeLookIn" || name === "eyeLookOut")
      return [edge * sign * (name === "eyeLookIn" ? -3 : 3), 0, edge];
  };
}

// Triangulate the skin around paired lid loops and *two* vermilion rims.
// Only in this construction domain do the closed lips have a gap. The
// neutral mesh joins their surfaces. No triangle may bridge the opening.
function buildFace(add, Delaunator, fit) {
  const mesh = new HeadPart(fit, "Face", "skin", controls);
  const sites = [];
  const put = (x, y, attributes = {}) =>
    sites.push({ x, y, ty: y, ...attributes });
  for (let i = 0; i <= 110; i++) {
    const y = 64 + 671 * (0.5 - 0.5 * Math.cos((Math.PI * i) / 110));
    for (const sign of [-1, 1]) put(cx + sign * width(y), y);
  }
  const skin = (x, y, pitch) => {
    if (Math.abs(x - cx) > width(y) - 2.4) return;
    const { top, bottom, outside } = lids(eyes[Number(x > cx)], x);
    if (Math.hypot(Math.max(0, top - y, y - bottom), outside) < 20) return;
    const v = y - seam(x);
    if (Math.hypot(Math.max(0, Math.abs(x - cx) - 75), v) < 35) return;
    const detail =
      y < 200 || y > 707
        ? 15
        : Math.abs(x - cx) < 57 && y > 409 && y < 573
          ? 3.5
          : Math.abs(x - cx) < 155 && y > 338 && y < 685
            ? 7.4
            : 12;
    if (detail === pitch) put(x, y);
  };
  for (const pitch of [15, 12, 7.4, 3.5]) {
    for (let row = 0; row * pitch < 667; row++) {
      const y = 67 + row * pitch;
      for (let x = cx - 210 + (pitch * (row % 2)) / 2; x < cx + 210; x += pitch)
        skin(x, y, pitch);
    }
  }
  for (const eye of eyes) {
    const a = eye.top[0][0],
      b = eye.top.at(-1)[0];
    for (let i = 0; i <= 30; i++) {
      const x = mix(a, b, i / 30),
        { top, bottom } = lids(eye, x);
      for (const d of [0, 2.3, 5.5, 10, 16, 21]) {
        put(x, top - d, { rim: d === 0 ? eye : null });
        if (d || (i && i < 30))
          put(x, bottom + d, { rim: d === 0 ? eye : null });
      }
    }
  }
  const lips = [];
  for (let i = 0; i <= 50; i++) {
    const x = 577 + 3 * i,
      y = seam(x);
    const arc = Math.sin((Math.PI * i) / 50);
    const rim = [];
    for (const sign of [-1, 1]) {
      if (sign === 1 && (i === 0 || i === 50)) {
        rim.push(rim[0]);
        continue;
      }
      const vertex = {
        x,
        y: y - sign * 0.14 * arc,
        ty: y + sign * 1.9 * arc,
        lip: sign,
      };
      rim.push(vertex);
      sites.push(vertex);
      for (const d of [3.5, 7.5, 13, 19, 26, 32, 38]) put(x, y + sign * d);
    }
    lips.push(rim);
  }
  for (const p of sites) {
    const { x, y } = p,
      eye = eyes[Number(x > cx)];
    const upper = p.lip ? p.lip < 0 : y < seam(x);
    const z = relief(x, y);
    const temple =
      ramp(32, -5, width(y) - Math.abs(x - cx)) *
      ramp(456, 522, y) *
      ramp(734, 690, y);
    const { top, bottom, outside } = lids(eye, x);
    const upperLid = y < (top + bottom) * 0.5;
    const margin = upperLid ? top - y : y - bottom;
    const contact = ramp(5, 0, outside) * ramp(8, 0, margin);
    const shadow =
      (1 - 0.22 * temple) * (1 - (upperLid ? 0.28 : 0.14) * contact);
    p.index = mesh.vertex({
      x,
      y,
      z,
      u: x + (x > cx ? -1 : 1) * temple * 13,
      v: y + (upperLid ? -1.65 : 2.15) * contact,
      lash: contact,
      color: [shadow, shadow, shadow],
      move: expression(x, y, upper, eye),
    });
  }
  const { triangles, hull } = Delaunator.from(
    sites,
    (p) => p.x,
    (p) => p.ty,
  );
  for (let i = 0; i < triangles.length; i += 3) {
    const a = sites[triangles[i]],
      b = sites[triangles[i + 1]],
      c = sites[triangles[i + 2]];
    if (a.rim && a.rim === b.rim && a.rim === c.rim) continue;
    if (a.lip && b.lip && c.lip && (a.lip !== b.lip || b.lip !== c.lip))
      continue;
    mesh.indices.push(a.index, b.index, c.index);
  }
  rollJaw(mesh, sites, hull);
  // Roll each wet edge back into the cavity. Use the same endpoint
  // motion as the surrounding skin to avoid cracks along the lip line.
  for (const j of [0, 1]) {
    mesh.grid(
      50,
      3,
      (s, t, i) => {
        const { x, y } = lips[i][j];
        const z = relief(x, y);
        const shade = 1 - t * 0.92;
        return {
          x,
          y: y + (j ? 1 : -1) * t * t * 4,
          z: z - 31 * t,
          u: x,
          v: y + (j ? 1 : -1) * t * 4,
          color: [shade, shade, shade],
          move: expression(x, y, !j, eyes[Number(x > cx)]),
        };
      },
      !j,
    );
  }
  // A tapered upper lash line follows the same rim motion as the lid.
  // Use the original roots for all five stations on each strand.
  for (const eye of eyes) {
    for (let j = 0; j < 25; j++) {
      const q = (j + 0.5) / 25;
      const x = mix(eye.top[0][0] + 4, eye.top.at(-1)[0] - 4, q);
      const y = lids(eye, x).top,
        z = relief(x, y);
      const n = 0.5 + 0.5 * Math.sin(j * 27.1);
      const f = Math.sin(q * Math.PI);
      const pose = expression(x, y, true, eye);
      mesh.grid(1, 4, (s, t) => {
        const offset = eye.sign * (n + 0.5) * t * 4;
        return {
          x: x + offset + (s - 0.5) * (1 - 0.95 * t) * 1.35,
          y: y + 1.2 * t - 9 * t * t * f,
          z: z + 1 + t * (6 + 7 * n) * f,
          u: x,
          v: y - 2,
          lash: 1,
          color: [0.082, 0.069, 0.06],
          move: (key) => {
            const d = pose(key);
            if (!d) return;
            const sweep = key.startsWith("eyeBlink") ? t * t * f : 0;
            return [d[0], d[1] + 17 * sweep, d[2] - 4 * sweep];
          },
        };
      });
    }
  }
  mesh.finish(add);
}

function buildEyes(add, fit) {
  for (const eye of eyes) {
    const keys = controls.filter(
      (k) =>
        (k.startsWith("eyeLook") || k.startsWith("eyeBlink")) &&
        k.endsWith(eye.side),
    );
    const surface = new HeadPart(fit, "Eye" + eye.side, "eye", keys);
    // A curved sclera and cornea share a rotation. Extend the iris under
    // the lashes by reflection, never sampling the lash line as sclera.
    const radii = [0.08, 7, 13, 17.5, 18.8, 19.8, 21.3, 25, 31, 38, 44, 49, 54];
    surface.grid(
      40,
      radii.length - 1,
      (s, t, i, j) => {
        const a = s * Math.PI * 2,
          r = radii[j],
          dx = Math.cos(a) * r,
          dy = (Math.sin(a) * r * 52) / 54;
        const x = eye.x + dx,
          y = eye.y + dy;
        const aperture = lids(eye, x);
        const margin = Math.hypot(
          aperture.outside,
          Math.max(aperture.top - y, y - aperture.bottom, 0),
        );
        const contact = ramp(14, 0, margin);
        const sphere = eyeSurface(eye, x, y);
        const z = Math.min(sphere, relief(x, y) - 3) - 31 * ramp(1, 17, margin);
        const iris = r < 19.5;
        const { top, bottom } = lids(eye, x);
        const inside =
          dy < top - eye.y + 2 ? eye.y - dy : Math.min(bottom - 1, y);
        const u = iris
          ? x
          : eye.x + Math.sign(dx || 1) * mix(23, 37, ramp(19, 44, r));
        const margins = lids(eye, u);
        const v = iris
          ? Math.min(bottom - 1, inside)
          : Math.max(margins.top + 3, Math.min(margins.bottom - 2, y));
        const shade =
          (iris ? 1 : 1 - 0.38 * ramp(24, 51, r)) *
          (1 - 0.15 * ramp(8, 0, y - top));
        return {
          x,
          y,
          z,
          u,
          v,
          color: [shade, shade, shade],
          move: (key) => {
            // Pull back the exposed corneal cap when its lid covers it.
            if (key.startsWith("eyeBlink")) return [0, 0, -9 * contact];
            const horizontal = key.includes("In")
              ? -eye.sign
              : key.includes("Out")
                ? eye.sign
                : 0;
            const vertical = key.includes("Down")
              ? 1
              : key.includes("Up")
                ? -1
                : 0;
            return [
              (sphere - 150) * horizontal * contact,
              (sphere - 150) * vertical * contact,
              -0.61 * (dx * horizontal + dy * vertical) * contact,
            ];
          },
        };
      },
      true,
    );
    surface.finish(add);
  }
}

// The dark palate stays behind both rows of incisors. A rounded crown has
// a brighter cutting edge and falls into shadow towards each commissure.
function buildMouth(add, fit) {
  const inside = new HeadPart(fit, "Palate", "mouth", speechKeys);
  const enamel = new HeadPart(fit, "Incisors", "enamel", speechKeys);
  const jaw = (key, k) => {
    const value = phoneOf(key)[4] * k;
    return [0, value, -value * 0.28];
  };
  // Join the two inner lip edges with a recessed, continuous lining.
  // Its side walls must still cover the cheek when the jaw turns.
  inside.grid(50, 8, (s, t) => {
    const x = mix(577, 727, s),
      v = seam(x);
    const y = v + mix(-4, 4, t);
    const arch = Math.sin(Math.PI * t) ** 0.53;
    const depth = relief(x, v) - 33 - 75 * arch;
    const shade = 0.5 + 0.54 * Math.cos((s - 0.5) * 5) * Math.sin(Math.PI * t);
    return {
      x,
      y,
      z: depth,
      color: [0.028 * shade, 0.005 * shade, 0.008 * shade],
      move: (key) => {
        const top = mouthMotion(x, v, true, key),
          bottom = mouthMotion(x, v, false, key);
        // The moist lining follows the lip edges. The pharynx does not
        // project forwards when the lips round around a vowel.
        return top.map(
          (value, i) =>
            mix(value, bottom[i], t) * (i === 2 ? 1 - 0.9 * arch : 1),
        );
      },
    };
  });
  // A domed tongue with an independent tip, central furrow and darker
  // lateral margins. Dental and alveolar contact have different depths.
  inside.grid(24, 12, (s, t) => {
    const dx = mix(-48, 48, s),
      v = (dx / 48) ** 2;
    const tip = ramp(0.68, 0, t) * (1 - v);
    const furrow = Math.exp(-((dx / 6) ** 2)) * (1 - t);
    const light =
      (1 - v) ** 0.69 *
      (0.24 + 0.73 * Math.sin(t * Math.PI) ** 0.64) *
      (1 - 0.18 * furrow);
    const glint =
      bell(dx + 13, t - 0.37, 9, 0.085) +
      0.43 * bell(dx - 11, t - 0.45, 6, 0.05);
    return {
      x: cx + dx,
      y: 620 + 12 * v + t * 46 + 1.8 * furrow,
      z: 171 - 29 * v + 8 * Math.sin(t * Math.PI) - 4 * furrow,
      color: [
        0.158 * light + 0.012 * glint,
        0.029 * light + 0.01 * glint,
        0.037 * light + 0.009 * glint,
      ],
      move: (key) => {
        const [, , , , drop, , lift] = phoneOf(key);
        const reach =
          key === "viseme_TH"
            ? 41
            : key === "viseme_L"
              ? 19
              : key === "viseme_kk"
                ? -9
                : 3;
        return [
          0,
          drop * 0.32 -
            lift * (0.29 + tip) +
            2.4 * tip * Number(key === "viseme_O" || key === "viseme_U"),
          reach * tip - drop * 0.16,
        ];
      },
    };
  });
  for (const lower of [false, true]) {
    for (const sign of [-1, 1]) {
      let from = 0;
      for (const size of lower ? [12, 12, 13, 14, 14] : [17, 14, 14, 13, 12]) {
        enamel.grid(
          6,
          5,
          (s, t) => {
            const side = (s - 0.5) * 2,
              end = side ** 4;
            const a = from + 0.08 + (size - 0.16) * s;
            const depth = (a / 70) ** 2;
            const edge =
              (lower ? 623 : 618) +
              0.36 * Math.sin(a * 0.26 + sign * 0.8) -
              0.7 * Math.sin(from * 0.128 + sign);
            const y =
              edge + (lower ? 1 : -1) * (t * 19 + 1.65 * end + 2 * depth);
            const shade =
              (1 - depth * 0.89) *
              (1 - end * 0.38) *
              mix(0.75, 0.06, ramp(0.01, 0.83, t)) *
              (lower ? 0.37 : 0.7);
            const tip = 1 - ramp(0.04, 0.37, t);
            const edgeGlow = bell(side - 0.14, t - 0.31, 0.74, 0.15) * shade;
            return {
              x: cx + sign * a,
              y,
              z:
                188 -
                34 * depth -
                2.1 * end -
                5 * t +
                2.4 * Math.sin(t * Math.PI) -
                (lower ? 8 : 0),
              color: [
                (0.84 - 0.07 * tip) * shade + 0.045 * edgeGlow,
                (0.71 - 0.018 * tip) * shade + 0.06 * edgeGlow,
                (0.58 + 0.053 * tip) * shade + 0.087 * edgeGlow,
              ],
              move: lower ? (key) => jaw(key, 1) : undefined,
            };
          },
          (sign === 1) !== lower,
        );
        from += size;
      }
    }
  }
  inside.finish(add);
  enamel.finish(add);
}

export function buildPortrait({
  add,
  Delaunator,
  identity,
  reference,
  wardrobe,
}) {
  const fit = fitHead(identity, reference, { eyes, contour, seam });
  buildFace(add, Delaunator, fit);
  buildEyes(add, fit);
  buildMouth(add, fit);
  buildBust({ add, width, relief, speechKeys, mouthMotion, fit, wardrobe });
}

// Fold the actual triangulation boundary under the jaw. This shares vertices
// and normals with the cheek and chin, even when the convex hull has skipped
// a sample. The fixed cervical surface takes over at the back of the arch.
function rollJaw(face, sites, hull) {
  const border = new Map();
  for (const i of hull) {
    const { x, y, index } = sites[i];
    if (y < 533) continue;
    const z = relief(x, y),
      sign = Math.sign(x - cx);
    const spread = ramp(511, 649, y);
    const temple =
      ramp(32, -5, width(y) - Math.abs(x - cx)) *
      ramp(456, 522, y) *
      ramp(734, 690, y);
    const start = face.rgb[index * 3];
    const ring = [index];
    for (const t of [0.051, 0.16, 0.354, 0.64, 1]) {
      const turn = Math.sin(Math.PI * t) ** 0.71;
      const drop =
        spread * (7.6 * turn - 21 * t * t + Math.max(0, 724 - y) * t * 0.27);
      const shade = start * (1 - 0.62 * ramp(0.008, 0.42, t) - 0.13 * t);
      const p = face.vertex({
        x: mix(x, cx, 0.066 * t + 0.298 * t * t),
        y: y + drop,
        z: mix(z, -34, t),
        u:
          x -
          sign *
            (13 * temple + (7 + 12 * temple) * t) *
            ramp(0, 24, Math.abs(x - cx)),
        v: y - 12 * t,
        color: [shade, shade * (1 - 0.045 * turn), shade * (1 - 0.075 * turn)],
        move: (key) => {
          const change = mouthMotion(x, y, false, key);
          return change?.map((d) => d * (1 - 0.71 * t * t));
        },
      });
      ring.push(p);
    }
    border.set(index, ring);
  }
  for (let i = 0; i < hull.length; i++) {
    const a = border.get(sites[hull[i]].index),
      b = border.get(sites[hull[(i + 1) % hull.length]].index);
    if (!a || !b) continue;
    for (let j = 1; j < a.length; j++) {
      face.indices.push(b[j - 1], a[j - 1], a[j], b[j - 1], a[j], b[j]);
    }
  }
}
