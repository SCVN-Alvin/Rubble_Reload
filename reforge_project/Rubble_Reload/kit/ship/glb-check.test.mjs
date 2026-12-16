// glb-check.test.mjs — a model checked when it is imported (H3, Will 2026-11-16: "Add the automatic check at import"): the
// Khronos validator's errors refuse it; what makes it odd for a playable (large, heavy, a size off by a unit) is said
// without refusing it.
// usage: node --test kit/ship/glb-check.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Document, NodeIO } from "@gltf-transform/core";
import { checkGlbFile, importVerdict } from "./glb-check.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "glb-check-"));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

/** a box-ish glb of the given size (metres) with a material or none */
async function boxGlb(name, size = 1, material = true) {
  const doc = new Document(), buf = doc.createBuffer();
  const s = size / 2, p = new Float32Array([-s, 0, -s, s, 0, -s, s, size, s, -s, size, s]);
  const pos = doc.createAccessor().setType("VEC3").setArray(p).setBuffer(buf);
  const idx = doc.createAccessor().setType("SCALAR").setArray(new Uint16Array([0, 1, 2, 0, 2, 3])).setBuffer(buf);
  const prim = doc.createPrimitive().setAttribute("POSITION", pos).setIndices(idx);
  if (material) prim.setMaterial(doc.createMaterial("M_Box"));
  const mesh = doc.createMesh("Box").addPrimitive(prim);
  doc.createScene().addChild(doc.createNode("Box").setMesh(mesh));
  const f = path.join(dir, `${name}.glb`);
  await new NodeIO().write(f, doc);
  return f;
}

test("a valid model passes, with what it holds", async () => {
  const r = await checkGlbFile(await boxGlb("ok"));
  assert.equal(r.validation.errors, 0);
  assert.equal(r.contents.meshes, 1);
  assert.equal(r.contents.triangles, 2);
  const v = importVerdict(r);
  assert.equal(v.refuse, null);
  assert.deepEqual(v.flags, []);
  assert.match(v.summary, /1 mesh, 2 triangles, 1 material; 1 × 1 × 1 m/);
});

test("a broken file is refused, saying why", async () => {
  const f = await boxGlb("broken");
  const b = fs.readFileSync(f);
  b.writeUInt32LE(b.length + 400, 8); // the header's length no longer the file's
  fs.writeFileSync(f, b);
  const v = importVerdict(await checkGlbFile(f));
  assert.match(v.refuse ?? "", /not a valid model file/);
});

test("not a GLB at all is refused", async () => {
  const f = path.join(dir, "fbx.glb"); fs.writeFileSync(f, "Kaydara FBX Binary  \0 not a glb");
  assert.match(importVerdict(await checkGlbFile(f)).refuse ?? "", /not a valid model file/);
});

test("odd for a playable: said, not refused", async () => {
  const cm = importVerdict(await checkGlbFile(await boxGlb("centimetres", 450)));
  assert.equal(cm.refuse, null);
  assert.ok(cm.flags.some((x) => /450 m across: made in centimetres\?/.test(x)), cm.flags.join());
  const tiny = importVerdict(await checkGlbFile(await boxGlb("tiny", 0.01)));
  assert.ok(tiny.flags.some((x) => /0\.01 m across/.test(x)), tiny.flags.join());
  // a glb without materials is usual (the kit gives them from materials.json): nothing said
  assert.deepEqual(importVerdict(await checkGlbFile(await boxGlb("bare", 1, false))).flags, []);
  // large and heavy, from what the checker read (a real one would take long to make here)
  const heavy = importVerdict({ validation: { validator: "v", errors: 0, warnings: 0, messages: [] }, contents: { bytes: 2_400_000, meshes: 3, triangles: 80_000, materials: 2, skins: 0, clips: {}, sceneBounds: { size: [2, 2, 2] } } });
  assert.ok(heavy.flags.some((x) => /2\.4 MB/.test(x)) && heavy.flags.some((x) => /80,000 triangles/.test(x)), heavy.flags.join());
});
