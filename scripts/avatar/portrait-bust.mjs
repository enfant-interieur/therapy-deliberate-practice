import { HeadPart } from "./head-fit.mjs";
import { buildGroom, buildEars } from "./grooms.mjs";
import { buildSeatedBody } from "./seated-body.mjs";
import { Surface, curve, mix, ramp } from "./portrait-surface.mjs";
const pi = Math.PI;
const center = 652;
const tint = (value) => [value, value, value];

// Each station describes the outer silhouette, inner hairline and depth
// of a cross section. The opening below the temple lets the ear show.
const left = [
  [12, 657],
  [36, 657],
  [90, 657],
  [150, 657],
  [185, 657],
  [199, 603],
  [214, 559],
  [241, 534],
  [293, 508],
  [350, 496],
  [410, 481],
  [447, 463],
  [477, 440],
  [519, 413],
  [579, 426],
  [640, 459],
  [682, 470],
  [753, 472],
  [808, 471],
  [849, 484],
  [866, 494],
  [880, 500],
  [900, 512],
  [910, 522],
];
const right = [
  [12, 657],
  [36, 657],
  [90, 657],
  [150, 657],
  [185, 657],
  [199, 710],
  [214, 751],
  [241, 778],
  [293, 797],
  [350, 813],
  [410, 833],
  [447, 851],
  [477, 869],
  [519, 890],
  [579, 882],
  [640, 851],
  [682, 833],
  [753, 825],
  [808, 820],
  [849, 809],
  [866, 805],
  [880, 799],
  [900, 780],
  [910, 770],
];
const rootDepth = [
  [17, 2],
  [28, 84],
  [45, 122],
  [104, 194],
  [170, 230],
  [206, 228],
  [240, 214],
  [304, 195],
  [410, 171],
  [460, 151],
  [493, 128],
  [517, 93],
  [552, 47],
  [620, 18],
  [720, 14],
  [818, 52],
  [912, 125],
];
const border = [
  [17, 654, 660],
  [23, 609, 697],
  [34, 571, 729],
  [78, 500, 799],
  [146, 437, 864],
  [192, 408, 887],
  [249, 385, 908],
  [302, 358, 927],
  [379, 346, 944],
  [405, 340, 956],
  [455, 318, 970],
  [513, 309, 980],
  [550, 311, 981],
  [584, 309, 967],
  [630, 327, 965],
  [681, 322, 976],
  [755, 304, 978],
  [791, 301, 984],
  [829, 329, 972],
  [858, 354, 938],
  [878, 400, 901],
  [905, 463, 821],
];
function locks(sign) {
  const guide = sign < 0 ? left : right;
  const outline = border.map((row) => [row[0], row[sign > 0 ? 2 : 1]]),
    part = guide;
  const shape = (s, y) => {
    const inner = curve(part, y),
      outer = curve(outline, y);
    const x =
      mix(inner, outer, s) +
      sign * s * s * (6 * Math.sin(y / 22 + sign) + 6 * ramp(45, 160, y));
    const u = mix(inner, outer, s - 0.042 * s * s);
    const wave =
      s +
      0.065 * Math.sin(y / 70 + sign * 0.7) +
      0.055 * Math.sin(y / 42 + s * 7);
    const lift = curve(
      [
        [5, 10],
        [76, 30],
        [203, 47],
        [348, 70],
        [456, 88],
        [542, 124],
        [762, 142],
        [910, 32],
      ],
      y,
    );
    const elevation = Math.max(0, Math.sin(pi * s)) ** 0.8;
    const clump = 4.2 * Math.sin(wave * 28 + sign) + 2.2 * Math.cos(wave * 51);
    // The top of the head forms a dome with a shallow part, rather than
    // ending every section along the same horizontal line. Continue the
    // fringe smoothly into the two temples without resampling the part.
    const d = x - 657;
    const parting = Math.exp(-((d / 22) ** 2));
    const dome = ramp(198, 59, y);
    const back = -43 * ramp(17, 115, y);
    const round = 1 - Math.sqrt(Math.max(0, 1 - s * s));
    const z =
      mix(curve(rootDepth, y), back, mix(s * s, round, dome)) +
      (elevation * (lift + clump) - 3 * parting) * ramp(17, 51, y);
    const roots = 12 * parting + 1.8 * Math.sin(d / 19) + 1.2 * Math.sin(d / 8);
    // Offset the thin ends independently. A few locks fall past the collar.
    const tails =
      ramp(743, 903, y) *
      (14 * Math.sin(s * 13 + sign) +
        7 * Math.sin(s * 41) +
        4 * Math.sin(s * 72 + sign) -
        6);
    return {
      x,
      y: y + dome * roots + tails,
      z,
      u,
      v: y + dome * (12 + 14 * parting),
    };
  };
  return { shape };
}

function hair(add) {
  const mass = new Surface("Waves", "hair");
  const back = new Surface("BackLayers", "hair");
  const locksFront = new Surface("FaceFramingLayers", "hair");
  const wisps = new Surface("Flyaways", "hair");
  for (const sign of [-1, 1]) {
    const { shape } = locks(sign);
    // Denser stations around the centre part and the split at the temple.
    const yAt = (t) =>
      curve(
        [
          [0, 17],
          [0.045, 35],
          [0.14, 145],
          [0.24, 188],
          [0.32, 216],
          [0.48, 375],
          [0.65, 528],
          [0.86, 769],
          [1, 906],
        ],
        t,
      );
    mass.grid(
      28,
      58,
      (s, t) => {
        const y = yAt(t);
        const p = shape(s, y);
        // Fill the part without a crack at the hair roots.
        p.x -= sign * 2.25 * ramp(0.17, 0, s) * ramp(215, 187, y);
        p.v += 3 * ramp(105, 57, y);
        return p;
      },
      sign < 0,
    );
    // Wrap the side and rear around the occiput. The shadow underneath
    // extends down behind the ear, jaw and neck on both sides.
    back.grid(
      14,
      27,
      (s, t) => {
        const y = mix(55, 841 + 11 * Math.cos(s * 37 + sign), t),
          p = shape(0.96, y);
        const radius = Math.abs(p.x - center);
        const arc = s * pi * 0.72;
        const x = center + sign * radius * Math.cos(arc);
        const z =
          p.z - 218 * Math.sin(arc) * ramp(18, 171, y) - 62 * ramp(0, 0.42, s);
        const strand = shape(0.75 - 0.6 * s, y);
        return {
          x,
          y,
          z,
          u: strand.x,
          v: strand.y,
          color: tint(0.63 - 0.32 * Math.sin(arc)),
        };
      },
      sign < 0,
    );
    back.grid(
      9,
      20,
      (s, t) => {
        const y = mix(447, 849 + 9 * Math.sin(s * 28 + sign), t),
          p = shape(0.26, y);
        const x = mix(center + sign * 67, p.x, s);
        const strand = shape(0.13 + 0.15 * s, y);
        return {
          x,
          y,
          z: -80 + 104 * s * s + 11 * Math.cos(16 * s),
          u: mix(x, strand.x, 0.27),
          v: Math.max(541, y),
          color: tint(0.57 + 0.23 * s),
        };
      },
      sign < 0,
    );
    back.grid(
      4,
      28,
      (s, t) => {
        const y = mix(206, 570, t);
        const p = shape(0.004, y);
        const u = shape(0.02 + 0.17 * s, y).x;
        return {
          x: p.x + sign * 25 * s,
          y,
          z: p.z - 117 * s,
          u,
          v: y,
          color: tint(1 - 0.55 * s),
        };
      },
      sign < 0,
    );
    // Arc the fine hairs over the crown, carrying strands from each part
    // down into the coarser locks. Keep each ribbon under a millimetre.
    for (let j = 0; j < 23; j++) {
      const seed = Math.sin(7.91 * j + sign);
      const a = 6 + ((j * 29) % 123);
      const b = a + 55 + ((j * 43) % 113);
      wisps.grid(
        1,
        14,
        (s, t) => {
          const d = mix(a, b, t);
          const hairline =
            19 + 0.00277 * d * d + 13 * Math.exp(-((d / 22) ** 2));
          const y =
            hairline + 5 + 14 * t * t - (16 + 7 * seed) * Math.sin(t * pi);
          return {
            x: 657 + sign * d,
            y: y + (s - 0.5) * (1 - t) * 1.9,
            z: 12 + (j % 7) * 5 + 18 * seed + 48 * Math.sin(t * pi),
            u: 657 + sign * d * 0.92,
            v: hairline + 32 + seed * 13,
            color: tint(0.68 + 0.35 * seed),
          };
        },
        sign < 0,
      );
    }
    // Wisps grow out from a surface, arc past the silhouette, then taper.
    // The small displacement in depth lets them catch the rear light.
    for (let j = 0; j < 48; j++) {
      const outer = j < 38;
      const seed = j * 5.759 + sign;
      const begin = (outer ? 57 : 224) + ((j * 131) % (outer ? 712 : 246));
      const end = Math.min(904, begin + 100 + 73 * (1 + Math.cos(seed)));
      wisps.grid(
        1,
        17,
        (s, t) => {
          const y = mix(begin, end, t);
          const arch = Math.sin(t * pi);
          const a = outer ? 0.973 : 0.035;
          const p = shape(a, y);
          const spread = (outer ? 20 : -8) + 12 * Math.sin(seed + t * 5);
          p.x +=
            sign * (spread * arch + (s - 0.5) * (0.9 + 1.3 * arch) * (1 - t));
          p.z += (outer ? 33 : 15) * arch + 5 * Math.sin(seed + 2 * t);
          p.u = shape(outer ? 0.78 + 0.11 * Math.sin(seed) : 0.067, y).u;
          return p;
        },
        sign < 0,
      );
    }
    for (let j = 0; j < 63; j++) {
      const q = 0.04 + 0.91 * ((j * 0.618033989) % 1);
      const seed = Math.sin(5.7 * j + sign);
      wisps.grid(
        1,
        12,
        (s, t) => {
          const f = q + 0.029 * Math.sin(5 * t + j);
          const p = shape(f, 753 + (148 + 14 * Math.sin(j * 2.2)) * t);
          p.x += (s - 0.5) * (2.95 - 2.72 * t) + seed * 25 * t * t;
          p.y += (19 + seed * 19) * t * t;
          p.z += 16 * t + 15 * seed * Math.sin(t * pi);
          p.v = Math.min(862, p.v);
          return p;
        },
        sign < 0,
      );
    }
    // Separate tapered locks overlie the larger flowing masses. Offset
    // their surfaces in depth so their silhouettes move relative to one another.
    for (const [middle, spread, begin, end, sweep] of [
      [0.22, 0.19, 68, 495, -0.12],
      [0.6, 0.21, 97, 657, 0.16],
      [0.43, 0.24, 203, 581, 0.23],
      [0.31, 0.23, 487, 892, -0.23],
      [0.86, 0.116, 315, 689, 0.043],
      [0.86, 0.084, 520, 873, 0.006],
      [0.72, 0.18, 452, 875, -0.11],
      [0.48, 0.14, 596, 902, -0.31],
    ]) {
      locksFront.grid(
        5,
        18,
        (s, t) => {
          const y = mix(begin, end, t);
          const path = middle + sweep * t + 0.073 * Math.sin(6.4 * t + sign);
          const bulge = Math.sin(t * pi);
          const p = shape(
            Math.min(
              0.99,
              Math.max(
                0.025,
                path + spread * (2 * s - 1) * Math.max(0.02, bulge ** 0.48),
              ),
            ),
            y,
          );
          p.z += bulge * (15 * Math.sin(pi * s) - 5);
          if (middle > 0.8) {
            p.x += sign * bulge * 13;
            p.u = shape(0.74 + 0.14 * s, y).x;
          }
          return p;
        },
        sign < 0,
      );
    }
  }
  mass.finish(add);
  back.finish(add);
  locksFront.finish(add);
  wisps.finish(add);
}

function skull({ add, width, relief, speechKeys, mouthMotion, fit }) {
  const shell = new HeadPart(fit, "CraniumAndEars", "skin", speechKeys);
  shell.grid(
    17,
    36,
    (s, t) => {
      const y = 67 + 666 * (0.5 - 0.5 * Math.cos(pi * t)),
        a = pi * s;
      const x = center - width(y) * Math.cos(a);
      const z =
        relief(center + width(y), y) -
        Math.sin(a) *
          curve(
            [
              [65, 9],
              [193, 156],
              [362, 205],
              [527, 148],
              [638, 84],
              [720, 27],
              [735, 3],
            ],
            y,
          );
      return {
        x,
        y,
        z,
        u: center + (x - center) * 0.78,
        v: Math.max(263, y),
        color: tint(0.71),
        move: (key) => mouthMotion(x, y, false, key),
      };
    },
    true,
  );
  // Carry the visible mandibular rim back under the chin to meet the throat.
  // The first row uses the exact arc samples of the deforming face. Pull the
  // last row into the neck, where the swallowing muscles move much less.
  shell.grid(
    59,
    5,
    (s, t, i) => {
      const sign = i <= 29 ? -1 : 1;
      const index = i <= 29 ? 81 + i : 140 - i;
      const y = 64 + 671 * (0.5 - 0.5 * Math.cos((pi * index) / 110));
      const x = center + sign * width(y);
      const z = relief(x, y);
      const tuck = ramp(590, 718, y);
      const curve = 1 - Math.cos(t * pi * 0.5);
      const arc = Math.sin(t * pi * 0.5);
      const shade = mix(0.84, 0.41, arc);
      const throat =
        tuck * (7 * arc - 24 * curve + Math.max(0, 730 - y) * curve * 0.18);
      return {
        x: mix(x, center + (x - center) * 0.8, curve),
        y: y + throat,
        z: mix(z, Math.min(-12, z - 24), t * 0.66 + curve * 0.34),
        u: x - sign * (7 + 21 * t),
        v: y - 4 - 14 * t,
        color: tint(shade),
        move: (key) => {
          const delta = mouthMotion(x, y, false, key);
          if (delta) return delta.map((d) => d * (1 - 0.78 * curve));
        },
      };
    },
    true,
  );
  if (fit) buildEars(shell, fit);
  else
    for (const sign of [-1, 1]) {
      shell.grid(
        22,
        8,
        (s, t) => {
          const a = s * 2 * pi,
            r = 0.012 + 0.988 * t;
          const x =
            center + sign * (192 + r * 23 * Math.cos(a) - 5 * Math.sin(a));
          const y = 485 + r * 54 * Math.sin(a);
          const z = -10 + 6 * Math.sin(r * 8) + 4 * Math.sin(a);
          return { x, y, z, u: x, v: y };
        },
        sign > 0,
      );
    }
  shell.finish(add);
}

export function buildBust(context) {
  const { add } = context;
  skull(context);
  if (context.fit) buildGroom(context);
  else hair(add);
  buildSeatedBody(add, context.wardrobe);
}
