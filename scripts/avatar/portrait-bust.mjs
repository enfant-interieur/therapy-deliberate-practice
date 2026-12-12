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
  [5, 13],
  [45, 115],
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
  [8, 606, 700],
  [34, 570, 726],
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
    const z = mix(curve(rootDepth, y), -43, s * s) + elevation * (lift + clump);
    return { x, y, z, u };
  };
  return { shape };
}

function hair(add) {
  const mass = new Surface("Waves", "hair");
  const back = new Surface("BackLayers", "hair");
  const locksFront = new Surface("FaceFramingLayers", "hair");
  for (const sign of [-1, 1]) {
    const { shape } = locks(sign);
    // Denser stations around the centre part and the split at the temple.
    const yAt = (t) =>
      curve(
        [
          [0, 5],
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
        p.x -= sign * 1.4 * ramp(0.15, 0, s) * ramp(215, 187, y);
        return p;
      },
      sign < 0,
    );
    // Wrap the side and rear around the occiput. The shadow underneath
    // extends down behind the ear, jaw and neck on both sides.
    back.grid(
      18,
      34,
      (s, t) => {
        const y = mix(25, 887, t),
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
        const y = mix(447, 881, t),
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
}

function skull({ add, width, relief, speechKeys, mouthMotion }) {
  const shell = new Surface("CraniumAndEars", "skin", speechKeys);
  shell.grid(
    22,
    44,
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

function shoulders(add) {
  const body = new Surface("NeckAndPullover", "body", [], true);
  // A tubular neck continues behind the jaw. Beneath the chin, use the
  // nearby shaded neck sample so the head can turn without a second outline.
  const radius = [
    [492, 115],
    [609, 137],
    [714, 131],
    [778, 139],
    [814, 150],
    [843, 189],
    [866, 301],
    [900, 449],
    [954, 560],
    [1028, 602],
    [1198, 653],
    [1260, 655],
  ];
  const projection = [
    [494, 3],
    [645, 64],
    [754, 106],
    [806, 99],
    [865, 127],
    [927, 150],
    [1057, 162],
    [1260, 180],
  ];
  body.grid(48, 36, (s, t) => {
    const y = curve(
      [
        [0, 496],
        [0.19, 721],
        [0.38, 825],
        [0.56, 888],
        [0.74, 960],
        [1, 1250],
      ],
      t,
    );
    const a = mix(-pi * 0.5, pi * 0.5, s);
    const x = center + Math.sin(a) * curve(radius, y);
    const depth = curve(projection, y);
    const neck = ramp(911, 820, y);
    const collar = Math.sin(a) * 425;
    const z =
      -61 +
      (depth + 61) * Math.cos(a) -
      21 * ramp(265, 394, Math.abs(collar)) +
      16 * ramp(848, 910, y) * Math.sin(a * 4) ** 2 +
      8 * Math.exp(-(((y - 922) / 30) ** 2));
    const u = mix(x, center + (x - center) * 0.82, neck * ramp(793, 730, y));
    const v = Math.min(1195, y < 747 ? 747 + (747 - y) * 0.44 : y);
    return { x, y, z, u, v, color: tint(1 - 0.53 * ramp(804, 628, y)) };
  });
  body.finish(add);
}

export function buildBust(context) {
  const { add } = context;
  skull(context);
  hair(add);
  shoulders(add);
}
