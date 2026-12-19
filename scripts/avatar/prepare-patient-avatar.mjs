// The asset build is offline. The conversion dependencies do not ship to the web.
import { Quaternion, Euler } from "three";
import { bakeContacts } from "./bake-contacts.mjs";
import { identities } from "./identities.mjs";
import { neckProjection } from "./neck-fit.mjs";
import { fitWardrobe } from "./wardrobe-fit.mjs";
import { atlas } from "./seated-body.mjs";
import { buildPortrait, controls } from "./refine-patient.mjs";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const [tools, sources, output, editable, id = "violet"] = process.argv.slice(2);
assert(
  tools && sources && output,
  "Expected tools, portrait directory, output directory and optionally an editable GLB path and patient ID.",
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
assert(Object.hasOwn(identities, id), "Unknown patient");
const identity = identities[id];
async function referenceFile(key, w, h) {
  const data = JSON.parse(
    await readFile(new URL("./fits/" + key + ".json", import.meta.url), "utf8"),
  );
  const bytes = await readFile(join(sources, key + ".png"));
  assert.equal(data.sha256, sha(bytes), "Landmarks do not match " + key);
  assert(data.w === w && data.h === h);
  return [bytes, data];
}
const [portrait, reference] = await referenceFile(id, 1312, 1199);
const [pose, body] = await referenceFile("seated-" + id, 1672, 941);
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    "meshopt.encoder": MeshoptEncoder,
    "meshopt.decoder": MeshoptDecoder,
  });
const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene(identity.name);
doc.getRoot().setDefaultScene(scene);
const bust = doc.createNode("PatientPortrait").setExtras({ patient: id });
const head = doc.createNode("Head");
scene.addChild(bust);
bust.addChild(head);
head.setRotation(
  new Quaternion()
    .setFromEuler(new Euler(-0.014, -0.16, identity.roll))
    .toArray(),
);
// Align the cervical joint to the eye line of the seated pose. The frontal
// lens is wider than the full-figure lens, so never scale by image height.
if (id !== "violet") {
  const midpoint = (axis) =>
    (body.landmarks[2][axis] + body.landmarks[5][axis]) / 2;
  const dx = Math.max(-12, Math.min(8, midpoint(0) - 1122));
  const dy = Math.max(3, Math.min(17, midpoint(1) - 134));
  head.setTranslation([dx / 654, -dy / 654, 0]).setScale([1.026, 1.026, 1.026]);
}
head.setExtras({ restEuler: [-0.014, -0.16, identity.roll] });
const fabric = await sharp(pose).extract(atlas).png().toBuffer();
const wardrobe = doc
  .createTexture("Seated")
  .setImage(fabric)
  .setMimeType("image/png");
const unlit = doc.createExtension(KHRMaterialsUnlit);
const photo = doc
  .createTexture(identity.name)
  .setImage(portrait)
  .setMimeType("image/png");
function material(name, textured, cutout = false) {
  const m = doc
    .createMaterial(name)
    .setDoubleSided(true)
    .setExtension("KHR_materials_unlit", unlit.createUnlit());
  if (textured) m.setBaseColorTexture(photo);
  if (cutout)
    m.setAlphaMode("MASK").setAlphaCutoff(id === "violet" ? 0.43 : 0.245);
  return m;
}
const materials = {
  skin: material("Complexion", true),
  hair: material("Hair", true, true),
  wardrobe: material("Knit", false).setBaseColorTexture(wardrobe),
  collar: material("KnitCollar", false).setBaseColorTexture(wardrobe),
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
  surface,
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
  if (surface) {
    assert.equal(surface.length, (positions.length / 3) * 4);
    prim.setAttribute(
      "_SURFACE",
      attribute("VEC4", new Uint8Array(surface)).setNormalized(true),
    );
  }
  if (name === "CardiganAndTorso") {
    const coords = neckProjection(id, positions);
    assert(coords.every((v) => v >= 0 && v <= 1));
    prim
      .setAttribute("_NECK", attribute("VEC3", coords))
      .setMaterial(materials.collar);
  }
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
const meshes = [];
buildPortrait({
  add: (part) => meshes.push(part),
  Delaunator,
  identity,
  reference,
  wardrobe: fitWardrobe(id, body),
});
const { MeshBVH } = await import(
  pathToFileURL(require.resolve("three-mesh-bvh/src/index.js"))
);
bakeContacts(meshes, MeshBVH);
meshes.forEach(add);
if (editable) await writeFile(editable, await io.writeBinary(doc));
await doc.transform(
  textureCompress({
    encoder: sharp,
    targetFormat: "webp",
    quality: identity.quality ?? 94,
  }),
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
    id,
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
await writeFile(join(output, "patient-" + id + ".glb"), bytes);
