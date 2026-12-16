// libglb.test.mjs — H3 (D-179): the Asset Library's GLB (run from packs) with its materials renamed to the Unity
// materials they stand for, its other chunks kept byte for byte.
// usage: node --test kit/src/editor/libglb.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { renameGlbMaterials } from "./libglb.ts";

/** a GLB as the library's: a JSON chunk (padded with spaces) and a BIN chunk */
function glb(json, bin = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])) {
  let t = new TextEncoder().encode(JSON.stringify(json));
  const pad = (4 - (t.length % 4)) % 4, j = new Uint8Array(t.length + pad); j.set(t); j.fill(0x20, t.length);
  const out = new Uint8Array(12 + 8 + j.length + 8 + bin.length), v = new DataView(out.buffer);
  v.setUint32(0, 0x46546c67, true); v.setUint32(4, 2, true); v.setUint32(8, out.length, true);
  v.setUint32(12, j.length, true); v.setUint32(16, 0x4e4f534a, true); out.set(j, 20);
  v.setUint32(20 + j.length, bin.length, true); v.setUint32(24 + j.length, 0x004e4942, true); out.set(bin, 28 + j.length);
  return out.buffer;
}
const read = (buf) => {
  const v = new DataView(buf), n = v.getUint32(12, true);
  return { total: v.getUint32(8, true), n, json: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n))), rest: new Uint8Array(buf, 20 + n) };
};

test("each material named as the Unity material it stands for; the mesh data untouched", () => {
  const src = glb({ asset: { version: "2.0" }, materials: [{ name: "Vehicle" }, { name: "Glass", alphaMode: "BLEND" }, { name: "Other" }], meshes: [{ name: "Body" }] });
  const out = renameGlbMaterials(src, { Vehicle: "M_Vehicle_Yellow", Glass: "M_Glass" });
  const r = read(out), before = read(src);
  assert.deepEqual(r.json.materials, [{ name: "M_Vehicle_Yellow" }, { name: "M_Glass", alphaMode: "BLEND" }, { name: "Other" }]);
  assert.deepEqual(r.json.meshes, [{ name: "Body" }]);
  assert.equal(r.total, out.byteLength);
  assert.equal(r.n % 4, 0);
  assert.deepEqual([...r.rest], [...before.rest]); // the BIN chunk as it was
});

test("nothing to rename: the same bytes back", () => {
  const src = glb({ asset: { version: "2.0" }, materials: [{ name: "Vehicle" }] });
  assert.equal(renameGlbMaterials(src, {}), src);
  assert.equal(renameGlbMaterials(src, { Vehicle: "Vehicle" }), src);
});

test("not a GLB: refused", () => {
  assert.throws(() => renameGlbMaterials(new TextEncoder().encode("Kaydara FBX Binary  ").buffer, { a: "b" }), /not a GLB/);
});
