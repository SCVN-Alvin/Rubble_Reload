// lod.test.mjs — Unity's LOD Group (scene/lod.ts, the second review of 2026-12-03): a level saved inactive is never turned
// on by its distance; measuring leaves the levels as they were; taken off, the levels as the data has them.
// usage: node --test kit/src/scene/lod.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const made = [];
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const HERE = import.meta.dirname, KIT = path.resolve(HERE, "../..");
const nodePaths = [path.join(KIT, "starter/node_modules"), path.join(KIT, "../node_modules"), path.join(KIT, "node_modules")].filter((p) => fs.existsSync(path.join(p, "@babylonjs/core")));
const esbuild = createRequire(path.join(KIT, "package.json"))("esbuild");

let L, V3;
before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-lod-")); made.push(dir);
  const file = path.join(dir, "lod.mjs");
  await esbuild.build({ stdin: { contents: `export { Lod, LOD_DEFAULTS } from "${path.join(KIT, "src/scene/lod.ts")}";\nexport { Vector3 } from "@babylonjs/core/Maths/math.vector";`, resolveDir: KIT, loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: file, nodePaths, logLevel: "error" });
  ({ Lod: L, Vector3: V3 } = await import(file));
});

/** a stand-in node: enabled or not, a 2 u box at the origin */
const node = (on = true) => ({ on, setEnabled(v) { this.on = v; }, isEnabled() { return this.on; }, computeWorldMatrix() {}, absoluteScaling: { x: 1, y: 1, z: 1 },
  getAbsolutePosition: () => new V3(0, 0, 0), getHierarchyBoundingVectors: () => ({ min: new V3(-1, -1, -1), max: new V3(1, 1, 1) }) });

test("a level saved inactive stays off; measuring and taking the group off leave the levels as the data has them", () => {
  const root = node(), lv = { A: node(true), B: node(false), C: node(true) }, data = { A: true, B: false, C: true };
  const d = { lod0: "A", lod1: "B", lod2: "C", h0: 60, h1: 30, h2: 10, culled: true };
  const lod = new L(root, d, (p) => lv[p] ?? null, (p) => data[p] ?? true);
  assert.deepEqual([lv.A.on, lv.B.on, lv.C.on], [true, false, true], "measured, then as they were");
  // an orthographic camera 5 u tall: the 2 u box is 40 % of the screen, LOD 1's band (B, saved inactive)
  assert.equal(lod.update({ mode: 1, orthoTop: 2.5, orthoBottom: -2.5 }), 1);
  assert.deepEqual([lv.A.on, lv.B.on, lv.C.on], [false, false, false], "B's turn: off all the same, its data says so");
  lod.release();
  assert.deepEqual([lv.A.on, lv.B.on, lv.C.on], [true, false, true], "taken off: as the data has them");
});
