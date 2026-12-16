// world.test.mjs — the World's live edits keep a Text's plane with its object (scene/world.ts, 2026-11-30 (review)): a Text
// moved under a group (moveLive) is found under its new path, its children's too, so new words redraw it rather than build
// a second plane over a stale one; a node taken away live (removeLive: an undone Create Text) takes its Text's material
// and texture and its entry with it. The World's two methods run on Babylon's NullEngine over a hand-made scene graph.
// 2026-12-06 (a game trial: each Hierarchy change reloaded the editor): a rename built live (moveLive
// under the same parent) renames the Babylon node, keeps its values, and a prefab's parts follow (their instance root, the
// paths their components name); a node taken away live leaves no disposed master behind for the next placement.
// usage: node --test kit/src/scene/world.test.mjs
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

let B;
before(async () => {
  const file = path.join(mkTemp(path.join(os.tmpdir(), "pk-world-")), "world.mjs");
  const entry = `
export { NullEngine } from "@babylonjs/core/Engines/nullEngine";
export { Scene } from "@babylonjs/core/scene";
export { TransformNode } from "@babylonjs/core/Meshes/transformNode";
export { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
export { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
export { World } from "${path.join(KIT, "src/scene/world.ts")}";`;
  await esbuild.build({ stdin: { contents: entry, resolveDir: KIT, loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: file, nodePaths, logLevel: "error", define: { "import.meta.env.DEV": "false" } });
  // world.ts reads the page's address as it loads (?thin): a bare one here
  globalThis.location ??= new URL("http://localhost/");
  B = await import(file);
});

/** a World holding only what moveLive and removeLive read: nodes by path, each with a TransformNode; `texts`: the paths
 * that have a Text plane (a real plane under the node, its material's dispose counted) */
const world = (paths, texts) => {
  const scene = new B.Scene(new B.NullEngine()), w = Object.create(B.World.prototype);
  Object.assign(w, { scene, placed: [], byPath: new Map(), nodes: new Map(), meshes: new Map(), texts: new Map(), characterClips: new Map(), bones: new Map(), placements: new Map(), rigs: new Map(), rigUsed: new Set(),
    looks: new Map(), maskMeshes: new Map(), flips: new Map(), thin: new Map(), partsCache: new Map(), masters: new Map(), masterMat: new Map(), outlineScale: new Map(), ordered: new Set() });
  for (const p of paths) {
    const parent = p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : null, parentNode = parent ? w.byPath.get(parent) : null;
    const n = { path: p, parent, parentNode, children: [], depth: parentNode ? parentNode.depth + 1 : 0, active: true, activeInHierarchy: true };
    parentNode?.children.push(n); w.placed.push(n); w.byPath.set(p, n);
    const t = new B.TransformNode(p, scene); t.parent = parent ? w.nodes.get(parent) : null; t.metadata = { path: p }; w.nodes.set(p, t);
  }
  const disposed = [];
  for (const p of texts) {
    const mesh = B.CreatePlane("Text@" + p, { size: 1 }, scene), mat = new B.StandardMaterial("Text@" + p, scene);
    mesh.parent = w.nodes.get(p); mesh.material = mat;
    const d = mat.dispose.bind(mat); mat.dispose = (...a) => { disposed.push(p); return d(...a); };
    w.texts.set(p, { mesh }); w.meshes.set(p, mesh);
  }
  return { w, disposed };
};

test("moveLive: a Text moved under a group (and a Text under a moved object) is found under its new path", () => {
  const { w } = world(["G", "Sign", "Box", "Box/Label"], ["Sign", "Box/Label"]);
  const sign = w.texts.get("Sign"), label = w.texts.get("Box/Label");
  assert.equal(w.moveLive("Sign", "G/Sign", "G"), true);
  assert.equal(w.moveLive("Box", "G/Box", "G"), true);
  // (identity compared as a boolean: a failed assert.equal would print the whole Babylon scene graph)
  assert.ok(w.texts.get("G/Sign") === sign, "the Text moved into the group keeps its plane");
  assert.ok(w.texts.get("G/Box/Label") === label, "a Text under the moved object too");
  assert.deepEqual([...w.texts.keys()].sort(), ["G/Box/Label", "G/Sign"], "no entry left under an old path");
  assert.ok(w.meshes.get("G/Sign") === sign.mesh, "the meshes moved as before");
});

test("removeLive: a node taken away disposes its Text's material (and its children's) and drops their entries", () => {
  const { w, disposed } = world(["Keep", "G", "G/Sign", "G/Sign/Small"], ["Keep", "G/Sign", "G/Sign/Small"]);
  const plane = w.texts.get("G/Sign").mesh;
  w.removeLive("G");
  assert.deepEqual(disposed.sort(), ["G/Sign", "G/Sign/Small"]);
  assert.deepEqual([...w.texts.keys()], ["Keep"]);
  assert.equal(plane.isDisposed(), true, "the plane went with the node");
  assert.equal(w.texts.get("Keep").mesh.isDisposed(), false);
});

test("moveLive as a rename: the node's name, its values kept, a prefab's parts and their components' paths follow", () => {
  const { w } = world(["Holder", "Holder/Pad", "Holder/Pad/Canvas", "Holder/Pad/Canvas/Icon"], []);
  for (const p of ["Holder/Pad/Canvas", "Holder/Pad/Canvas/Icon"]) w.byPath.get(p).instanceRoot = "Holder/Pad";
  const pad = w.byPath.get("Holder/Pad");
  const own = [{ type: "UnlockPad", opens: ["Holder/Pad/Canvas"] }];
  pad.source = { path: "Holder/Pad", components: own }; pad.components = [{ type: "UnlockPad", opens: ["Holder/Pad/Canvas/Icon", "Other"] }];
  const t = w.nodes.get("Holder/Pad"); t.position.set(0.1234567, 2, 3);
  assert.equal(w.moveLive("Holder/Pad", "Holder/Pad 2", "Holder"), true);
  assert.equal(t.name, "Pad 2", "the Babylon node carries the new name");
  assert.equal(t.position.x, 0.1234567, "a rename keeps the node's values (no setParent round trip)");
  assert.deepEqual(w.byPath.get("Holder/Pad 2/Canvas/Icon").instanceRoot, "Holder/Pad 2");
  assert.deepEqual(pad.components[0].opens, ["Holder/Pad 2/Canvas/Icon", "Other"], "the opened components name the new paths");
  assert.ok(pad.source.components === own && own[0].opens[0] === "Holder/Pad/Canvas", "the layout's own array is the editor's to rebase");
  assert.deepEqual([...w.byPath.keys()].sort(), ["Holder", "Holder/Pad 2", "Holder/Pad 2/Canvas", "Holder/Pad 2/Canvas/Icon"]);
});

test("removeLive: a mesh drawn once (its master itself) leaves no disposed master behind", () => {
  const { w } = world(["Keep", "Gone"], []);
  const kept = B.CreatePlane("kept", { size: 1 }, w.scene), once = B.CreatePlane("once", { size: 1 }, w.scene);
  once.parent = w.nodes.get("Gone"); once.metadata = { path: "Gone" }; w.meshes.set("Gone", once);
  w.masters.set("a|i", kept); w.masters.set("b|i", once); w.masterMat.set(once, "M"); w.placements.set(once, [once]);
  w.removeLive("Gone");
  assert.deepEqual([...w.masters.keys()], ["a|i"], "the gone master's entry dropped, the other kept");
  assert.equal(w.masterMat.has(once) || w.placements.has(once), false);
});
