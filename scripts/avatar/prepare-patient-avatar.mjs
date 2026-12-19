// The asset build is offline. The conversion dependencies do not ship to the web.
import { Quaternion, Euler } from "three";
import { atlas } from "./seated-body.mjs";
import { buildPortrait, controls } from "./refine-patient.mjs";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

const [tools, sources, output, editable] = process.argv.slice(2);
assert(
  tools && sources && output,
  "Expected tools, portrait directory, output directory and optionally an editable GLB path.",
);
const require = createRequire(join(resolve(tools), "package.json"));
const { Document, NodeIO } = require("@gltf-transform/core");
const {
  ALL_EXTENSIONS,
  KHRMaterialsUnlit,
} = require("@gltf-transform/extensions");
const { meshopt, textureCompress } = require("@gltf-transform/functions");
const { MeshoptEncoder, MeshoptDecoder } = require("meshoptimizer");
const sharp = require("sharp");
const { default: Delaunator } = require("delaunator");
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const portrait = await readFile(join(sources, "violet.png"));
assert.equal(
  sha(portrait),
  "f43edbb8cc8aa36c98d25ddf4f6988376a5bd6501f1d8308a548f1180ba120a2",
);
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    "meshopt.encoder": MeshoptEncoder,
    "meshopt.decoder": MeshoptDecoder,
  });
const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene("Violet");
doc.getRoot().setDefaultScene(scene);
const bust = doc.createNode("VioletPortrait");
const head = doc.createNode("Head");
scene.addChild(bust);
bust.addChild(head);
head.setRotation(
  new Quaternion().setFromEuler(new Euler(-0.014, -0.16, 0.156)).toArray(),
);
const pose = await readFile(join(sources, "seated-violet.png"));
assert.equal(
  sha(pose),
  "8762a9b9049f90fef07b59600c88ab2ec9aadaa7430dc4c3e54198e25194d8b0",
);
const fabric = await sharp(pose).extract(atlas).png().toBuffer();
const wardrobe = doc
  .createTexture("Seated")
  .setImage(fabric)
  .setMimeType("image/png");
const unlit = doc.createExtension(KHRMaterialsUnlit);
const photo = doc
  .createTexture("Violet")
  .setImage(portrait)
  .setMimeType("image/png");
function material(name, textured, cutout = false) {
  const m = doc
    .createMaterial(name)
    .setDoubleSided(true)
    .setExtension("KHR_materials_unlit", unlit.createUnlit());
  if (textured) m.setBaseColorTexture(photo);
  if (cutout) m.setAlphaMode("MASK").setAlphaCutoff(0.43);
  return m;
}
const materials = {
  skin: material("Complexion", true),
  hair: material("VioletLocks", true, true),
  wardrobe: material("Knit", false).setBaseColorTexture(wardrobe),
  eye: material("Iris", true),
  enamel: material("Enamel", false),
  mouth: material("Oral", false),
};
const attribute = (type, data) =>
  doc.createAccessor().setType(type).setArray(data).setBuffer(buffer);
function add({
  name,
  mat,
  positions,
  indices,
  uv,
  rgb,
  normals,
  deltas,
  normalDeltas,
  fixed,
}) {
  for (const data of [positions, normals, uv, rgb])
    assert(data.every(Number.isFinite), name);
  const prim = doc
    .createPrimitive()
    .setMaterial(materials[mat])
    .setAttribute("POSITION", attribute("VEC3", new Float32Array(positions)))
    .setAttribute("NORMAL", attribute("VEC3", new Float32Array(normals)))
    .setIndices(attribute("SCALAR", new Uint16Array(indices)));
  if (materials[mat].getBaseColorTexture())
    prim.setAttribute("TEXCOORD_0", attribute("VEC2", new Float32Array(uv)));
  if (rgb.some((value) => value !== 1))
    prim.setAttribute("COLOR_0", attribute("VEC3", new Float32Array(rgb)));
  const mesh = doc.createMesh(name).addPrimitive(prim);
  const keys = Object.keys(deltas);
  if (keys.length) {
    mesh.setExtras({ targetNames: keys }).setWeights(keys.map(() => 0));
    for (const key of keys) {
      const data = new Float32Array(deltas[key]);
      assert(data.every(Number.isFinite) && data.some((v) => v !== 0), key);
      const target = doc
        .createPrimitiveTarget(key)
        .setAttribute("POSITION", attribute("VEC3", data));
      if (normalDeltas[key]) {
        const normals = new Float32Array(normalDeltas[key]);
        assert(normals.every(Number.isFinite));
        target.setAttribute("NORMAL", attribute("VEC3", normals));
      }
      prim.addTarget(target);
    }
  }
  (fixed ? bust : head).addChild(doc.createNode(name).setMesh(mesh));
}
buildPortrait({ add, Delaunator });
if (editable) await writeFile(editable, await io.writeBinary(doc));
await doc.transform(
  textureCompress({ encoder: sharp, targetFormat: "webp", quality: 94 }),
  meshopt({
    encoder: MeshoptEncoder,
    level: "medium",
    quantizePosition: 16,
    quantizeTexcoord: 14,
  }),
);
const bytes = await io.writeBinary(doc);
const decoded = (await io.readBinary(bytes)).getRoot();
const primitives = decoded.listMeshes().flatMap((m) => m.listPrimitives());
const triangles = primitives.reduce(
  (n, p) => n + p.getIndices().getCount() / 3,
  0,
);
const face = decoded.listMeshes().find((m) => m.getName() === "Face");
assert.deepEqual(face.getExtras().targetNames, controls);
assert.equal(face.listPrimitives()[0].listTargets().length, controls.length);
console.log(
  JSON.stringify({
    bytes: bytes.length,
    triangles,
    primitives: primitives.length,
    sha256: sha(bytes),
  }),
);
assert(
  bytes.length <= 2 * 1024 * 1024 &&
    triangles <= 68000 &&
    primitives.length <= 16,
);
await mkdir(output, { recursive: true });
await writeFile(join(output, "patient-violet.glb"), bytes);
