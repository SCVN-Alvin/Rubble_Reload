// shots.test.mjs — shots and event keys, and scenarios (VID): bundled with esbuild, Babylon from the starter's install.
// usage: node --test kit/src/systems/shots.test.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const made = [];
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const KIT = path.resolve(import.meta.dirname, "../..");
const nodePaths = [path.join(KIT, "starter/node_modules"), path.join(KIT, "../node_modules"), path.join(KIT, "node_modules")].filter((p) => fs.existsSync(path.join(p, "@babylonjs/core")));
const esbuild = createRequire(path.join(KIT, "package.json"))("esbuild");

async function load() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-shots-test-")); made.push(dir);
  const out = path.join(dir, "b.mjs");
  await esbuild.build({ stdin: { contents: `export * from "${path.join(KIT, "src/systems/shots.ts")}"; export * from "${path.join(KIT, "src/scene/scenarios.ts")}"; export { Vector3 } from "@babylonjs/core/Maths/math.vector";`, resolveDir: KIT, loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: out, nodePaths, logLevel: "silent" });
  return import(out);
}

test("a hold shot eases onto its node with its size's zoom, reset eases back", { skip: !nodePaths.length && "no Babylon install (yarn install in starter/)" }, async () => {
  const m = await load();
  const node = { getAbsolutePosition: () => new m.Vector3(10, 0, 5) };
  let aspect = "portrait"; const moved = [], fired = [];
  const shots = new m.Shots({ shots: [
    { key: "1", name: "Close on player", kind: "hold", target: "Player", zoom: { portrait: -4, landscape: -3 }, ease: 0.5 },
    { key: "3", name: "Pan to gem", kind: "move", move: "GemLook" },
    { key: "Space", name: "Back", kind: "reset", ease: 0.5 },
  ], events: [{ key: "G", name: "Gem burst", signal: "gemBurst", effect: "Burst", at: "Player" }] },
  { move: (n) => (moved.push(n), true), fire: (n, at) => fired.push([n, at?.x]), node: (p) => (p === "Player" ? node : undefined), aspect: () => aspect });
  assert.equal(shots.focus(0.1), null, "nothing held");
  assert.equal(shots.press("1"), true);
  const half = shots.focus(0.25), full = shots.focus(0.5);
  assert.ok(half.w > 0 && half.w < 1, String(half.w)); assert.equal(full.w, 1); assert.equal(full.zoom, -4); assert.equal(full.at.x, 10);
  shots.press("space"); assert.ok(shots.focus(0.25).w < 1); assert.equal(shots.focus(0.5), null, "eased out");
  aspect = "landscape"; shots.press("1"); assert.equal(shots.focus(1).zoom, -3);
  assert.equal(shots.press("3"), true); assert.deepEqual(moved, ["GemLook"]);
  let burst = 0; shots.onEvent("gemBurst", () => burst++);
  assert.equal(shots.press("g"), true); assert.equal(burst, 1); assert.deepEqual(fired, [["Burst", 10]]);
  assert.equal(shots.press("x"), false);
  assert.deepEqual(shots.keys().map((k) => k.key), ["1", "3", "Space", "G"]);
  assert.equal(m.aspectOf(1080, 1080), "square"); assert.equal(m.aspectOf(1920, 1080), "landscape"); assert.equal(m.keyName({ key: " " }), "Space");
});

test("scenarios: the URL's, else the build's; overrides onto the config", { skip: !nodePaths.length && "no Babylon install (yarn install in starter/)" }, async () => {
  const m = await load();
  const file = { scenarios: [{ id: "default", name: "01 Default" }, { id: "workers", name: "02 Human Worker", config: { workers: true, speed: 9 }, opening: "Intro" }] };
  assert.equal(m.pickScenario(file, "", ""), null);
  assert.equal(m.pickScenario(file, "", "workers").id, "workers");
  assert.equal(m.pickScenario(file, "?pkScenario=default", "workers").id, "default");
  assert.equal(m.pickScenario(file, "?pkScenario=nope", ""), null);
  const config = { speed: 8, workers: false, other: 1 };
  assert.deepEqual(m.applyScenario(config, file.scenarios[1]), ["workers", "speed"]);
  assert.deepEqual(config, { speed: 9, workers: true, other: 1 });
  assert.equal(m.pickScenario(undefined, "?pkScenario=x", ""), null);
});
