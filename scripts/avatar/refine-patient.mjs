// All dimensions refer to the hash-pinned Violet rig. Reshape the neutral
// surface and the endpoints of its retained expressions in the same space.
const bell = (x) => Math.exp(-x * x);
function sculpt([x, y, z]) {
  if (y < 1.49 || z < 0.05) return [x, y, z];
  const side = Math.abs(x);
  const front = Math.min(1, (z - 0.05) / 0.06);
  const cheek = bell((side - 0.049) / 0.029) * bell((y - 1.61) / 0.047);
  const jaw = bell((y - 1.555) / 0.044);
  const smile = bell((side - 0.021) / 0.011) * bell((y - 1.58) / 0.012);
  // Round the cheek line and leave the eyelid/eyeball contact area intact.
  const lower = Math.min(1, Math.max(0, (1.64 - y) / 0.024)) * front;
  return [
    x * (1 + lower * (0.078 * cheek + 0.068 * jaw + 0.037 * smile)),
    y + lower * (0.0017 * smile + 0.0045 * bell((y - 1.526) / 0.025)),
    z + lower * 0.0028 * cheek,
  ];
}

function fitFace(mesh) {
  const p = mesh.listPrimitives()[0];
  const points = p.getAttribute("POSITION");
  const targets = p.listTargets().map((t) => t.getAttribute("POSITION"));
  for (let i = 0; i < points.getCount(); i++) {
    const rest = points.getElement(i, []);
    if (rest[1] < 1.49) continue;
    const fitted = sculpt(rest);
    for (const target of targets) {
      const delta = target.getElement(i, []);
      const posed = sculpt(rest.map((x, j) => x + delta[j]));
      target.setElement(
        i,
        posed.map((x, j) => x - fitted[j]),
      );
    }
    points.setElement(i, fitted);
  }
}

// Catmull-Rom guides in millimetres, relative to the head pivot. The original
// CC0 hair provides the back and volume. Two swept fans and individual tapered
// locks frame the temples. Bind them to the head once at conversion time.
function guide(points, t) {
  const s = t * (points.length - 1);
  const i = Math.min(Math.floor(s), points.length - 2),
    f = s - i;
  return points[i].map((b, j) => {
    const a = points[Math.max(0, i - 1)][j],
      c = points[i + 1][j],
      d = points[Math.min(points.length - 1, i + 2)][j];
    return (
      b +
      0.5 *
        f *
        (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))
    );
  });
}
const inner = [
  [-1.6, 157, 139],
  [20, 160, 137],
  [42, 149, 132],
  [54, 116, 128],
  [61, 80, 123],
  [61, 51, 116],
  [55, 11, 101],
  [49, -29, 104],
  [56, -65, 120],
  [39, -103, 145],
];
const outer = [
  [-4.2, 222, 88],
  [50, 228, 62],
  [84, 198, 58],
  [101, 156, 61],
  [108, 102, 60],
  [119, 60, 45],
  [122, 5, 46],
  [116, -50, 67],
  [104, -93, 109],
  [79, -116, 142],
];

async function strandMap(doc, sharp) {
  const width = 512,
    height = 512;
  const bytes = Buffer.alloc(width * height * 3);
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const t = j / height;
      const u =
        i +
        2.7 * Math.sin(t * 13 + i * 0.024) +
        1.3 * Math.cos(t * 24 + i * 0.055);
      const fiber =
        0.079 * Math.sin(u * 2.6) +
        0.064 * Math.sin(1.5 * u) +
        0.1 * Math.cos(0.56 * u) +
        0.085 * Math.sin(0.29 * u);
      const ribbon = 0.11 * Math.sin(u * 0.089) + 0.07 * Math.cos(u * 0.048);
      const sheen =
        0.33 * bell((t - 0.27 + 0.05 * Math.sin(u * 0.045)) / 0.105) +
        0.18 * bell((t - 0.62 + 0.04 * Math.sin(u * 0.052)) / 0.13);
      const value =
        (0.84 + fiber + ribbon + sheen - 0.25 * bell(t / 0.065)) *
        (1 - 0.19 * t);
      const index = (j * width + i) * 3;
      bytes[index] = 90 * value;
      bytes[index + 1] = 67 * value;
      bytes[index + 2] = 93 * value;
    }
  return doc
    .createTexture("Violet strands")
    .setImage(
      await sharp(bytes, { raw: { width, height, channels: 3 } })
        .png()
        .toBuffer(),
    )
    .setMimeType("image/png");
}

export async function refinePatient(doc, sharp) {
  const root = doc.getRoot(),
    head = root.listNodes().find((n) => n.getName() === "Head");
  for (const mesh of root.listMeshes())
    if (["base", "teeth_base", "tongue01"].includes(mesh.getName()))
      fitFace(mesh);
  const positions = [],
    normals = [],
    uv = [],
    indices = [];
  const steps = 32;
  for (const side of [-1, 1]) {
    for (let layer = 0; layer <= 20; layer++) {
      const columns = layer ? 1 : 24;
      const offset = positions.length / 3;
      for (let row = 0; row <= steps; row++) {
        const r = row / steps;
        const t = layer ? r * (0.87 + 0.13 * Math.cos(layer * 2.3) ** 2) : r;
        const a = guide(inner, t),
          b = guide(outer, t);
        for (let column = 0; column <= columns; column++) {
          const strand = (layer - 1) / 20;
          const flyaway = layer
            ? 0.063 *
              Math.sin(11 * t + layer * 1.5 + side) *
              Math.sin(t * Math.PI)
            : 0;
          const u = layer
            ? strand + flyaway + (column - 0.5) * 0.038 * (1 - r ** 2)
            : column / columns;
          const bulge = Math.sin(u * Math.PI);
          const wave = Math.sin(u * 18 + side) * t ** 4;
          const curve = Math.sin(t * 15 + 3 * u) * Math.sin(t * Math.PI);
          const x =
            side * (a[0] + (b[0] - a[0]) * u + bulge * 4 + wave * 7) +
            4 * Math.sin(t * 10) +
            6 * curve;
          const y =
            a[1] +
            (b[1] - a[1]) * u +
            bulge * 9 +
            wave * 10 +
            5 * curve +
            2 * side * Math.sin(t * 5);
          const z =
            a[2] +
            (b[2] - a[2]) * u +
            31 * bulge +
            (layer ? 7 : 0) * Math.min(1, t * 12) +
            2 * Math.sin(u * 24) * Math.sin(t * 5);
          // Inverse rest rotation around the head's lateral axis.
          positions.push(
            x / 1000,
            (y * 0.98965 + z * 0.14345) / 1000,
            (z * 0.98965 - y * 0.14345) / 1000,
          );
          const nx = side * (0.88 * u + 0.22 * Math.cos(u * 24 + t * 4));
          const ny = 0.8 * (1 - Math.min(1, 3 * t)) * u + 0.14;
          const nz = 1 - 0.65 * u;
          const length = Math.hypot(nx, ny, nz);
          normals.push(nx / length, ny / length, nz / length);
          uv.push(layer ? strand + column * 0.041 : u, t);
          if (row && column) {
            const k = offset + row * (columns + 1) + column,
              h = k - columns - 1;
            if (side === 1) indices.push(h - 1, k - 1, h, k - 1, k, h);
            else indices.push(h - 1, h, k - 1, k - 1, h, k);
          }
        }
      }
    }
  }
  const material = doc
    .createMaterial("Violet fringe")
    .setBaseColorTexture(await strandMap(doc, sharp))
    .setRoughnessFactor(0.74)
    .setMetallicFactor(0)
    .setDoubleSided(true);
  const accessor = (type, array) =>
    doc
      .createAccessor()
      .setBuffer(root.listBuffers()[0])
      .setType(type)
      .setArray(array);
  const hair = doc
    .createPrimitive()
    .setAttribute("POSITION", accessor("VEC3", new Float32Array(positions)))
    .setAttribute("NORMAL", accessor("VEC3", new Float32Array(normals)))
    .setAttribute("TEXCOORD_0", accessor("VEC2", new Float32Array(uv)))
    .setIndices(accessor("SCALAR", new Uint16Array(indices)))
    .setMaterial(material);
  head.addChild(
    doc
      .createNode("Violet fringe")
      .setMesh(doc.createMesh("Violet fringe").addPrimitive(hair)),
  );
}
