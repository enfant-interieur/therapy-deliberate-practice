import { Surface, clamp, curve, mix, ramp } from "./portrait-surface.mjs";

// Cross-sections measured on each portrait. The two central coordinates
// trace the hairline and the outside pair follows the silhouette. Terms
// are y, outer left, inner left, inner right, outer right and root depth.
// Below the temple, the front transitions into the hair behind the ear.
const grooms = {
  malik: {
    curl: 1,
    rows: [
      [11, 612, 646, 646, 687, 2],
      [25, 552, 646, 646, 741, 102],
      [49, 501, 646, 646, 784, 165],
      [80, 462, 646, 646, 834, 205],
      [112, 439, 646, 646, 867, 223],
      [137, 416, 646, 646, 882, 223],
      [153, 404, 570, 747, 890, 219],
      [179, 396, 497, 806, 895, 194],
      [208, 391, 462, 841, 903, 135],
      [249, 389, 444, 855, 908, 99],
      [290, 393, 435, 866, 905, 72],
      [324, 398, 428, 875, 909, 51],
      [354, 403, 426, 883, 902, 32],
      [380, 411, 425, 883, 893, 14],
      [395, 420, 426, 883, 889, -8],
    ],
  },
  elise: {
    curl: 0.08,
    rows: [
      [14, 560, 622, 622, 668, 0],
      [31, 544, 636, 636, 685, 87],
      [54, 511, 657, 657, 774, 148],
      [91, 476, 679, 679, 829, 188],
      [131, 434, 688, 688, 867, 219],
      [155, 409, 689, 689, 881, 234],
      [177, 393, 601, 760, 894, 224],
      [211, 370, 558, 797, 912, 206],
      [271, 321, 523, 839, 947, 183],
      [327, 306, 495, 863, 981, 154],
      [370, 299, 467, 873, 994, 136],
      [415, 292, 448, 890, 1007, 97],
      [453, 278, 417, 911, 1011, 58],
      [475, 269, 401, 927, 1017, 5],
      [513, 268, 404, 925, 1014, -26],
      [554, 273, 418, 911, 1007, -54],
      [608, 277, 451, 884, 999, -62],
      [664, 291, 486, 845, 983, -36],
      [709, 317, 502, 828, 970, -15],
      [734, 347, 507, 821, 949, 4],
      [756, 379, 502, 823, 896, 20],
      [764, 422, 500, 823, 858, 10],
    ],
  },
  kenji: {
    curl: 0.01,
    rows: [
      [9, 608, 661, 661, 732, 0],
      [27, 552, 650, 650, 761, 95],
      [63, 475, 629, 629, 826, 156],
      [115, 425, 607, 607, 889, 219],
      [163, 393, 590, 590, 922, 237],
      [196, 371, 582, 582, 940, 247],
      [218, 360, 551, 605, 949, 238],
      [245, 350, 522, 634, 958, 223],
      [292, 339, 509, 659, 968, 216],
      [342, 334, 493, 711, 969, 205],
      [364, 343, 489, 765, 962, 154],
      [393, 352, 480, 833, 954, 132],
      [416, 378, 464, 855, 942, 97],
      [441, 395, 455, 863, 913, 69],
      [469, 425, 453, 866, 884, 47],
      [504, 441, 453, 870, 879, 16],
      [518, 449, 454, 871, 874, 6],
    ],
  },
  nadia: {
    curl: 1.25,
    rows: [
      [11, 598, 648, 648, 707, -8],
      [27, 517, 648, 648, 771, 79],
      [56, 458, 648, 648, 843, 155],
      [97, 404, 648, 648, 901, 207],
      [152, 361, 648, 648, 950, 245],
      [195, 332, 648, 648, 976, 242],
      [212, 322, 568, 741, 987, 221],
      [246, 310, 510, 804, 991, 208],
      [300, 297, 476, 839, 1008, 170],
      [362, 291, 457, 852, 1014, 120],
      [411, 303, 453, 857, 1002, 70],
      [439, 316, 443, 868, 989, 34],
      [466, 330, 423, 887, 982, -17],
      [492, 342, 414, 896, 966, -49],
      [530, 375, 431, 882, 948, -70],
      [561, 410, 457, 854, 915, -83],
      [595, 443, 482, 837, 878, -99],
      [617, 469, 493, 828, 851, -117],
    ],
  },
  rafael: {
    curl: 0.12,
    rows: [
      [5, 554, 604, 604, 680, -12],
      [27, 521, 620, 620, 750, 99],
      [55, 485, 637, 637, 806, 153],
      [83, 455, 650, 650, 837, 198],
      [121, 415, 657, 657, 885, 227],
      [145, 401, 656, 656, 895, 234],
      [164, 391, 532, 801, 909, 207],
      [198, 372, 477, 832, 929, 159],
      [237, 362, 459, 852, 941, 106],
      [271, 359, 448, 859, 941, 87],
      [337, 366, 436, 865, 940, 62],
      [371, 370, 434, 873, 942, 54],
      [404, 397, 438, 873, 916, 43],
      [441, 411, 439, 874, 894, 34],
      [496, 429, 442, 873, 883, 18],
      [511, 436, 442, 877, 881, 9],
    ],
  },
};

const tint = (k) => [k, k, k];
const pi = Math.PI;

export function buildEars(shell, fit) {
  for (const [
    index,
    [top, tX, l, r, mid, bottom, bX],
  ] of fit.identity.ears.entries()) {
    const span = bottom - top;
    const center = (r + l) / 2;
    const side = index ? 1 : -1;
    shell.grid(
      28,
      15,
      (s, t) => {
        const a = pi * 2 * s,
          radius = 0.012 + t * 0.988;
        const dy = radius * Math.sin(a);
        const y = mid + (dy > 0 ? bottom - mid : mid - top) * dy;
        const h = clamp((y - top) / span);
        const x =
          curve(
            [
              [0, tX],
              [0.39, center],
              [0.69, center - side * 3],
              [1, bX],
            ],
            h,
          ) +
          0.5 * (r - l) * radius * Math.cos(a) * (1 - 0.16 * ramp(0.48, 1, h));
        const z =
          -23 +
          17 * Math.exp(-(((t - 0.81) / 0.13) ** 2)) +
          8 * Math.sin(3 * a) * Math.sin(t * pi) -
          5 * Math.cos(a) * side +
          8 * dy;
        const [px, py, pz] = fit.image(x, y, z);
        return {
          registered: true,
          x: px,
          y: py,
          z: pz,
          u: mix(x, center, 0.12),
          v: mix(y, mid, 0.05),
          color: tint(0.95 - 0.21 * t * t),
        };
      },
      true,
    );
  }
}

// Volumetric crown, swept rear, locks and tapered flyaways use independent
// geometry. A short coil and a long wave have different pitch and curvature.
export function buildGroom({ fit, add, relief, width }) {
  const { rows, curl } = grooms[fit.identity.id];
  const bob = fit.identity.id === "elise";
  const crown = new Surface("Crown", "hair"),
    back = new Surface("BackLayers", "hair");
  const locks = new Surface("TempleLayers", "hair"),
    wisps = new Surface("Flyaways", "hair");
  const guides = rows[0].map((_, j) => rows.map((row) => [row[0], row[j]]));
  const ymin = rows[0][0],
    ymax = rows.at(-1)[0];
  const part = rows.findLast((row) => row[2] === row[3])[0];
  const yAt = (t) => ymin + (ymax - ymin) * (0.5 - 0.5 * Math.cos(t * pi));
  const point = (x, y, z, u = x, v = y, light = 1) => {
    const [px, py, pz] = fit.image(x, y, z);
    return { x: px, y: py, z: pz, u, v, color: tint(light) };
  };
  for (const sign of [-1, 1]) {
    const layer = (s, y) => {
      const outer = curve(guides[sign < 0 ? 1 : 4], y);
      const inner = curve(guides[sign < 0 ? 2 : 3], y);
      const closed = ramp(part + 6, part, y);
      const d = mix(inner, outer, s);
      const x = d - sign * 1.3 * ramp(0.18, 0, s) * closed;
      const crown = curve(guides[5], y);
      const wave =
        4.4 * Math.sin(28 * s + 0.024 * y + sign) +
        2 * Math.cos(s * 57 + 0.042 * y);
      const coil =
        curl *
        (5 * Math.sin(0.124 * y + 0.168 * x) +
          4 * Math.sin(x * 0.09 - 0.154 * y));
      const lift =
        Math.max(0, Math.sin(pi * s)) ** 0.78 * ramp(ymin, ymin + 51, y);
      const ratio = mix(s * s, 1 - Math.sqrt(Math.max(0, 1 - s * s)), closed);
      const arc = ramp(ymin, ymin + 57, y) * ramp(ymax + 28, ymax - 27, y);
      const bloom = 24 + 11 * curl + ramp(325, 494, y) * (ymax > 540 ? 49 : 0);
      let z = mix(crown, -53 * arc, ratio) + lift * (bloom + wave + coil);
      if (closed < 1 && s < 0.51 && y < 465) {
        // Seat the inner seam in the reconstructed forehead. A few strands
        // overlap the skin so a brow raise never reveals an open scalp.
        const [u, v] = fit.recover(x, y);
        const dist = width(v) - Math.abs(u - 652);
        const contact =
          ramp(0, 13, dist) *
          ramp(466, 393, y) *
          ramp(0.51, 0, s) *
          (1 - closed);
        z = mix(z, relief(u, v) + 1.5 + 46 * Math.sin(s * pi), contact);
      }
      const cap = ramp(part + 20, ymin + 9, y);
      const soften = 0.055 + 0.075 * cap + 0.026 * curl;
      const edge = s * s * ramp(ymax, ymax - 33, y);
      const ripple =
        (2 + 3.2 * curl) *
        (0.82 * Math.sin(0.227 * x + 0.11 * y) +
          0.68 * Math.sin(0.129 * x - 0.19 * y));
      const spread =
        (closed + (1 - closed) * edge) * (0.18 + 0.82 * ramp(0.19, 0.96, s));
      const roots =
        fit.identity.id === "elise"
          ? 7.2 * Math.cos((x - 690) * 0.047) * cap * cap
          : 0;
      return {
        x: x + sign * ripple * edge,
        y:
          y +
          roots +
          0.81 * ripple * spread +
          (bob
            ? ramp(623, 765, y) *
              (10 * Math.sin(12 * s + sign) + 5 * Math.cos(s * 39) - 4)
            : 0),
        z,
        u: mix(inner, outer, s - soften * s * s),
        v:
          y +
          (fit.identity.id === "elise" ? 34 : curl > 0.7 ? 41 : 26) * cap * cap,
      };
    };
    const vertex = (p) => point(p.x, p.y, p.z, p.u, p.v);
    crown.grid(28, 57, (s, t) => vertex(layer(s, yAt(t))), sign < 0);
    // Continue behind the temple. The inside edge tucks under the real
    // ear lobe, leaving space for the jaw and cervical joint.
    back.grid(
      bob ? 12 : 15,
      bob ? 27 : 32,
      (s, t) => {
        const y = yAt(0.083 + t * 0.89);
        const p = layer(0.909, y),
          q = layer(0.81 - 0.5 * s, y);
        const a = pi * 0.525 * s;
        const x = 655 + (p.x - 655) * Math.cos(a);
        const z =
          p.z -
          234 * Math.sin(a) * ramp(ymin, ymin + 159, y) -
          48 * ramp(0, 0.45, s);
        return point(
          x,
          y + 6 - (bob ? 37 * ramp(665, 762, y) * s : 0),
          z,
          q.u,
          q.v,
          0.87 - 0.4 * s,
        );
      },
      sign < 0,
    );
    back.grid(
      6,
      31,
      (s, t) => {
        const y = mix(part - 5, ymax, t),
          p = layer(0.031, y),
          q = layer(0.078 + 0.22 * s, y);
        const tail = ramp(425, 552, y);
        return point(
          p.x + sign * mix(24, -112, tail) * s,
          y - (bob ? ramp(645, 764, y) * s * 29 : 0),
          p.z - 147 * s,
          q.u,
          q.v,
          0.83 - 0.44 * s,
        );
      },
      sign < 0,
    );
    // Arcing locks have their own silhouette and normal. Use a low
    // amplitude around fades, where a long lock would stand out.
    for (let j = 0; j < 15; j++) {
      const f = (j * 0.61803399 + 0.056) % 1;
      const start = (j * 0.41421356 + 0.07) % 0.7;
      const duration = ymax < 540 ? 0.29 : 0.46;
      const end = Math.min(0.991, start + duration);
      const phase = 8.23 * j + sign;
      locks.grid(
        5,
        12,
        (s, t) => {
          const y = yAt(mix(start, end, t));
          const bulge = Math.sin(t * pi);
          const offset =
            f +
            0.089 * Math.sin(6 * t + phase) +
            0.14 * (s * 2 - 1) * bulge ** 0.46;
          const p = layer(Math.max(0.03, Math.min(0.98, offset)), y);
          const wiggle = curl * Math.cos(phase + t * pi * 7);
          p.z += (13 * Math.sin(pi * s) + 4.8 * wiggle - 5) * bulge;
          p.x += sign * bulge * (wiggle * 3 + 6 * ramp(0.77, 1, f));
          return vertex(p);
        },
        sign < 0,
      );
    }
    // Finer arcs bridge the part into each temple. Their width tapers
    // to a point and the underlying layer remains opaque between curls.
    const boundary = rows
      .filter((row) => row[0] <= part + 72)
      .map((row) => [Math.abs(row[sign < 0 ? 1 : 4] - rows[0][2]), row[0]]);
    boundary.unshift([0, ymin]);
    for (let j = 0; j < 36; j++) {
      const f = (j + 0.28) / 36;
      const extent = boundary.at(-1)[0] - 12;
      const a = f * extent,
        phase = j * 8.371 + sign;
      const span =
        curl > 0.7 ? 9 + 9 * Math.sin(phase) : 38 + 18 * Math.sin(phase);
      wisps.grid(
        1,
        14,
        (s, t) => {
          const arc = t * pi;
          const d = a + span * t + curl * 5 * Math.sin(arc * 2.6);
          const y = curve(boundary, d);
          const h = Math.sin(arc);
          const w = (s - 0.5) * (1 - t * 0.82) * (1.43 + 1.4 * curl);
          const x = rows[0][2] + sign * d;
          const height = 4 + 6 * Math.sin(phase) + curl * 5;
          return point(
            x,
            y + 4 + w - h * height + curl * 4 * Math.cos(2 * arc),
            12 + Math.sin(phase) * 21 + h * 28,
            rows[0][2] + sign * d * 0.89,
            y + 40 + 6 * Math.cos(phase),
            0.82 + 0.16 * Math.cos(phase),
          );
        },
        sign < 0,
      );
    }
    if (bob) {
      // Splay the tips below each ear, breaking the straight edge where the
      // outer bob curls back around the nape. Keep UVs inside the silver hair.
      for (let j = 0; j < 33; j++) {
        const phase = j * 3.853 + sign * 2.9;
        const a = 0.08 + 0.83 * ((j * 0.618033 + 0.036) % 1);
        const end = 744 + 16 * Math.cos(phase);
        wisps.grid(
          1,
          10,
          (s, t) => {
            const y = mix(615 + 28 * Math.sin(phase), end, t);
            const p = layer(a, y);
            const offset = 12 + 10 * Math.cos(phase);
            const swing = 26 * Math.cos(phase + 3 * t) + 17;
            const q = layer(a, mix(614 + 28 * Math.sin(phase), 714, t));
            const arc = Math.sin(t * pi);
            return point(
              p.x - sign * t * t * swing + (s - 0.5) * (2.7 - 2.6 * t),
              p.y + t * t * (offset + 12),
              p.z + (4 + 11 * arc) * Math.sin(phase) + 11 * t,
              q.u,
              q.v,
              0.79 + 0.29 * Math.cos(phase),
            );
          },
          sign < 0,
        );
      }
    }
    for (let j = 0; j < (bob ? 68 : 81); j++) {
      const rim = j < 52;
      const phase = j * 7.5142 + sign;
      const start = (j * 0.618033989 + 0.022) % 0.93;
      const pitch = 0.106 + 0.06 * Math.cos(phase) + (curl < 0.2 ? 0.112 : 0);
      const end = Math.min(0.997, start + pitch);
      wisps.grid(
        1,
        15,
        (s, t) => {
          const y = yAt(mix(start, end, t));
          const a = rim ? 0.945 : 0.047 + 0.045 * Math.cos(phase);
          const p = layer(a, y),
            q = layer(rim ? 0.81 + 0.052 * Math.sin(phase) : 0.07, y);
          const wave = t * pi * 3.8 + phase;
          const h = Math.sin(t * pi);
          const thickness = (1.08 + h) * Math.sqrt(1 - t);
          const travel =
            (rim ? 19 : -8) +
            6 * Math.cos(phase + 3 * t) +
            6.2 * curl * Math.cos(wave);
          p.x += sign * (travel * h + (s - 0.5) * thickness);
          p.y += curl * 6.7 * Math.sin(wave) * h;
          p.z += (18 + 5.1 * curl * Math.cos(wave)) * h;
          return point(p.x, p.y, p.z, q.u, q.v, 0.82 + 0.25 * Math.sin(phase));
        },
        sign < 0,
      );
    }
  }
  for (const m of [crown, back, locks, wisps]) m.finish(add);
}
