// layout.test.mjs — prefabs as the layout opens them (scene/layout.ts expandLayout): an instance's objects, its overrides,
// a prefab inside a prefab (its own changes on the inner one, the outer instance's), Unity's Prefab Variants (a variant's
// changes over its base, a variant of a variant, the instance's own over both), a prefab holding itself not opened twice.
// The module is bundled with esbuild (Babylon's maths only) and run as plain data.
// usage: node --test kit/src/scene/layout.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

// every temp folder this file makes is removed when its tests end (tests clean up this Mac, D-146)
const made = [];
const mkTemp = (prefix) => { const d = fs.mkdtempSync(prefix); made.push(d); return d; };
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

const HERE = import.meta.dirname;
const KIT = path.resolve(HERE, "../..");
const nodePaths = [path.join(KIT, "starter/node_modules"), path.join(KIT, "../node_modules"), path.join(KIT, "node_modules")].filter((p) => fs.existsSync(path.join(p, "@babylonjs/core")));
const esbuild = createRequire(path.join(KIT, "package.json"))("esbuild");

let L;
before(async () => {
  const file = path.join(mkTemp(path.join(os.tmpdir(), "pk-layout-")), "layout.mjs");
  await esbuild.build({ stdin: { contents: `export * from "${path.join(KIT, "src/scene/layout.ts")}";`, resolveDir: KIT, loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: file, nodePaths, logLevel: "error" });
  L = await import(file);
});

const node = (p, extra = {}) => ({ path: p, parent: p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "", pos: [0, 0, 0], rot: [0, 0, 0, 1], scl: [1, 1, 1], ...extra });
const top = (p, extra = {}) => ({ path: p, parent: null, pos: [0, 0, 0], rot: [0, 0, 0, 1], scl: [1, 1, 1], ...extra });
const base = () => ({ render: {}, zones: [], nodes: [], prefabs: {
  Crate: [node("Lid", { pos: [0, 1, 0], mats: ["Wood"] }), node("Box", { mats: ["Wood"] })],
  // a stack holding two crates: its own change on the second crate's lid
  Stack: [node("A", { prefab: "Crate" }), node("B", { pos: [0, 2, 0], prefab: "Crate", overrides: { Lid: { mats: ["Red"] } } })],
} });
const quiet = (f) => { const w = console.warn, said = []; console.warn = (m) => said.push(String(m)); try { return [f(), said]; } finally { console.warn = w; } };

test("a prefab's instance opens into its objects, its own overrides over the prefab's values", () => {
  const lay = base(); lay.nodes = [top("C1", { prefab: "Crate", overrides: { Lid: { pos: [0, 5, 0] } } })];
  const { byPath } = L.expandLayout(lay);
  assert.deepEqual(byPath.get("C1/Lid").pos, [0, 5, 0]);
  assert.deepEqual(byPath.get("C1/Lid").prefabNode.pos, [0, 1, 0], "the prefab's value, what the override is compared with");
  assert.equal(byPath.get("C1/Box").instanceRoot, "C1");
});

test("a prefab inside a prefab: the outer prefab's change on the inner one, the outer instance's over it", () => {
  const lay = base(); lay.nodes = [top("S", { prefab: "Stack", overrides: { "A/Box": { mats: ["Blue"] } } })];
  const { byPath } = L.expandLayout(lay);
  assert.deepEqual(byPath.get("S/A/Lid").mats, ["Wood"], "the inner prefab's own value");
  assert.deepEqual(byPath.get("S/B/Lid").mats, ["Red"], "Stack's change on its second crate's lid");
  assert.deepEqual(byPath.get("S/B/Lid").prefabNode.mats, ["Red"], "an instance's override is compared with the outer prefab's value");
  assert.equal(byPath.get("S/B/Lid").prefabSource.mats[0], "Wood", "the stored node stays the inner prefab's");
  assert.deepEqual(byPath.get("S/A/Box").mats, ["Blue"], "the outer instance's own, by its path inside it");
  assert.deepEqual(byPath.get("S/B").pos, [0, 2, 0]);
});

test("a Prefab Variant: its changes over its base, a variant of a variant, the instance's own over both", () => {
  const lay = base();
  lay.prefabVariants = { "Crate Red": { base: "Crate", overrides: { Lid: { mats: ["Red"] }, Box: { scl: [2, 2, 2] } } }, "Crate Red Big": { base: "Crate Red", overrides: { Box: { scl: [3, 3, 3] } } } };
  lay.nodes = [top("V", { prefab: "Crate Red" }), top("W", { prefab: "Crate Red Big", overrides: { Lid: { mats: ["Gold"] } } }), top("P", { prefab: "Crate" })];
  const { byPath } = L.expandLayout(lay);
  assert.deepEqual(byPath.get("V/Lid").mats, ["Red"]); assert.deepEqual(byPath.get("V/Box").scl, [2, 2, 2]);
  assert.equal(byPath.get("V").variant, "Crate Red"); assert.equal(byPath.get("V/Lid").variant, "Crate Red");
  assert.deepEqual(byPath.get("W/Box").scl, [3, 3, 3], "the variant of the variant wins over its base variant");
  assert.deepEqual(byPath.get("W/Lid").mats, ["Gold"], "the instance's own wins over the variants'");
  assert.deepEqual(byPath.get("W/Lid").prefabNode.mats, ["Red"], "compared with the variant chain's value");
  assert.deepEqual(byPath.get("P/Lid").mats, ["Wood"], "the base's own instances keep the base's values");
  assert.equal(byPath.get("P").variant, undefined);
  const r = L.resolvePrefab(lay, "Crate Red Big");
  assert.equal(r.base, "Crate"); assert.deepEqual(r.ov.Lid.mats, ["Red"]); assert.deepEqual(r.ov.Box.scl, [3, 3, 3]);
});

test("a prefab holding itself, a variant chain looping, a missing prefab: not opened, said, the rest placed", () => {
  const lay = base();
  lay.prefabs.Loop = [node("Again", { prefab: "Loop" }), node("Plain")];
  lay.prefabVariants = { X: { base: "Y" }, Y: { base: "X" } };
  lay.nodes = [top("L", { prefab: "Loop" }), top("Q", { prefab: "X" }), top("M", { prefab: "Nowhere" }), top("Ok", { prefab: "Crate" })];
  const [{ byPath }, said] = quiet(() => L.expandLayout(lay));
  assert.ok(byPath.has("L/Again") && byPath.has("L/Plain"), "its own objects once");
  assert.ok(!byPath.has("L/Again/Again"), "not again inside itself");
  assert.ok(byPath.has("Q") && byPath.has("M") && byPath.has("Ok/Lid"));
  assert.equal(L.resolvePrefab(lay, "X"), null);
  assert.ok(said.some((m) => /holds itself/.test(m)) && said.some((m) => /Nowhere/.test(m)), said.join(" | "));
});
