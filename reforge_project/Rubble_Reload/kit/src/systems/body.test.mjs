// body.test.mjs — a Rigidbody box pushed slowly off an edge (systems/body.ts tryLedge): off a drop deep enough it tips over
// the edge (E160 in the browser), off a step too low for its overhang to turn to the let-go before that corner reaches the
// lower ground it drops straight and stays upright (the final review since 0.5.36: off a 10 cm curb a crate turned 57°
// through the floor and landed on its side). usage: node --test kit/src/systems/body.test.mjs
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

let B;
before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-body-")); made.push(dir);
  const file = path.join(dir, "body.mjs");
  const entry = `export { Body, BodyWorld, BODY_DEFAULTS } from "${path.join(KIT, "src/systems/body.ts")}";
export { NullEngine } from "@babylonjs/core/Engines/nullEngine";
export { Scene } from "@babylonjs/core/scene";
export { TransformNode } from "@babylonjs/core/Meshes/transformNode";`;
  await esbuild.build({ stdin: { contents: entry, resolveDir: KIT, loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: file, nodePaths, logLevel: "error" });
  B = await import(file);
});

/** a 1 u crate standing on ground that ends at x = 0, its middle 0.3 past the edge, sliding on at 1 u/s */
function crate() {
  const scene = new B.Scene(new B.NullEngine());
  const node = new B.TransformNode("Crate", scene); node.position.set(0.3, 0.5, 0);
  const b = new B.Body(node, { ...B.BODY_DEFAULTS }, "Crate", { type: "box", center: [0, 0, 0], size: [1, 1, 1] });
  b.vel.set(1, 0, 0);
  return b;
}
const held = (x) => x < 0;

test("off a drop deep enough it tips over the edge", () => {
  assert.equal(crate().tryLedge(held, 1), true);
  assert.equal(crate().tryLedge(held), true, "no drop given: a ledge as before");
});

test("off a low step it drops straight, upright", () => {
  const b = crate();
  assert.equal(b.tryLedge(held, 0.1), false);
  assert.equal(b.tip, null);
});

test("the bodies as ground for a mover (Tyler 2026-12-04): a box's top under a point within reach, a sphere never; one it cannot push is solid", () => {
  const scene = new B.Scene(new B.NullEngine());
  const zones = { take: () => null, layerOf: () => 0, material: () => null, collides: (a, b) => !(a === 8 || b === 8) };
  const w = new B.BodyWorld(zones, null);
  // (each body given its 1 u box collider, as Zones.take would)
  const box = (name, x, y, d = {}) => { const n = new B.TransformNode(name, scene); n.position.set(x, y, 0); const b = new B.Body(n, { ...B.BODY_DEFAULTS, ...d }, name, { type: "box", center: [0, 0, 0], size: [1, 1, 1] }); w.bodies.push(b); return b; };
  box("Crate", 0, 0.5); box("Still", 3, 0.5, { pushable: false }); box("Lift", 6, 0.5, { kinematic: true });
  const bn = new B.TransformNode("Ball", scene); bn.position.set(9, 0.5, 0);
  w.bodies.push(new B.Body(bn, { ...B.BODY_DEFAULTS, shape: "sphere" }, "Ball", { type: "sphere", center: [0, 0, 0], radius: 0.5 }));
  assert.equal(w.topAt(0.3, 0.2), 1, "over the crate: its top");
  assert.equal(w.topAt(0.7, 0), -Infinity, "beside it: none");
  assert.equal(w.topAt(0, 0, 0.45), -Infinity, "more than a step over the feet: not stood on");
  assert.equal(w.topAt(9, 0), -Infinity, "a sphere rolls: never stood on");
  assert.equal(w.bodies.at(-1).covers(9, 0), true, "(though over it)");
  assert.equal(w.solidAt(0, 0), null, "a pushable crate is pushed, not a block");
  assert.deepEqual(w.solidAt(3, 0), { top: 1, bottom: 0 }, "a not-Pushable one is");
  assert.deepEqual(w.solidAt(6, 0), { top: 1, bottom: 0 }, "a Kinematic one is");
  assert.equal(w.topAt(0, 0, Infinity, 8), -Infinity, "a mover on a layer the bodies do not meet passes");
});

test("bodyAt: the box body whose top a mover's feet are on, as a handle to where it is now", () => {
  const scene = new B.Scene(new B.NullEngine());
  const w = new B.BodyWorld({ take: () => null, layerOf: () => 0, material: () => null, collides: () => true }, null);
  const n = new B.TransformNode("Lift", scene); n.position.set(0, 0.5, 0);
  const b = new B.Body(n, { ...B.BODY_DEFAULTS, kinematic: true }, "Lift", { type: "box", center: [0, 0, 0], size: [2, 1, 2] }); w.bodies.push(b);
  const h = w.bodyAt(0.5, 0.5, 1);
  assert.equal(h?.ref, b);
  assert.equal(w.bodyAt(0.5, 0.5, 0.5), null, "feet not on its top");
  assert.equal(w.bodyAt(1.5, 0, 1), null, "not over it");
  b.c.x += 2; assert.equal(h.at().x, 2, "where it is now");
});
