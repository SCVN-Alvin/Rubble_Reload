// timeline.test.mjs — the Timeline window's sequences as the game plays them (scene/timeline.ts): each track's items
// fired as the time passes them (a clip played, a sound started and stopped, a camera move, an FX object played and
// stopped, a signal), an activation track's object on during its items only, a muted track skipped, the end stopping,
// holding or looping, the edit mode's quiet scrub. The module is bundled with esbuild (plain TypeScript, no Babylon).
// usage: node --test kit/src/scene/timeline.test.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

// every temp folder this file makes is removed when its tests end (tests clean up this Mac, D-146)
const made = [];
const mkTemp = (prefix) => { const d = fs.mkdtempSync(prefix); made.push(d); return d; };
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

const KIT = path.resolve(import.meta.dirname, "../..");
const esbuild = createRequire(path.join(KIT, "package.json"))("esbuild");
let M;
test("bundles the timeline module", async () => {
  const dir = mkTemp(path.join(os.tmpdir(), "pk-timeline-")), file = path.join(dir, "t.mjs");
  await esbuild.build({ entryPoints: [path.join(KIT, "src/scene/timeline.ts")], bundle: true, format: "esm", platform: "node", outfile: file, logLevel: "error" });
  M = await import(file);
});

const intro = () => ({ duration: 3, tracks: [
  { kind: "animation", object: "Hero", items: [{ t: 0, clip: "Idle" }, { t: 1, clip: "Run", fade: 0.2, layer: "Upper" }] },
  { kind: "activation", object: "Hand", items: [{ t: 0.5, d: 1 }] },
  { kind: "audio", items: [{ t: 1, d: 0.5, object: "Coin" }] },
  { kind: "camera", items: [{ t: 2, move: "Pan" }] },
  { kind: "effect", items: [{ t: 0, d: 1, object: "FX/Burst" }] },
  { kind: "signal", items: [{ t: 2.5, name: "CTA", arg: "show" }] },
  { kind: "signal", muted: true, items: [{ t: 0.1, name: "Muted" }] },
] });
function rig(def) {
  const log = [], nodes = { Hand: { on: true, isEnabled() { return this.on; }, setEnabled(v) { this.on = v; } } };
  let now = 0;
  const deps = {
    keyClips: { play: (p, n, o) => log.push(`${now.toFixed(2)} play ${p} ${n} fade ${o.fade}${o.layer ? ` layer ${o.layer}` : ""}`) },
    effects: { fire: (n) => log.push(`${now.toFixed(2)} fire ${n}`), stop: (n) => log.push(`${now.toFixed(2)} stop ${n}`), move: (n) => { log.push(`${now.toFixed(2)} move ${n}`); return true; } },
    sounds: { play: (n) => { log.push(`${now.toFixed(2)} sound ${n}`); return true; }, stop: (n) => { log.push(`${now.toFixed(2)} sound stop ${n}`); return true; } },
    node: (p) => nodes[p],
  };
  const tl = new M.Timelines({ Intro: def }, deps);
  tl.onSignal = (t, n, a) => log.push(`${now.toFixed(2)} signal ${t} ${n} ${a}`);
  tl.onEnd = (t) => log.push(`${now.toFixed(2)} end ${t}`);
  const step = (dt) => { now += dt; tl.update(dt); };
  return { tl, log, nodes, step, at: () => now };
}

test("each track's items fire as its time passes them, in order; a muted track is skipped; it stops at its end", () => {
  const r = rig(intro());
  r.tl.play("Intro");
  const hand = [];
  for (let i = 0; i < 14; i++) { r.step(0.25); hand.push(r.nodes.Hand.on); }
  assert.deepEqual(r.log, [
    "0.00 play Hero Idle fade 0", "0.00 fire FX/Burst",
    "1.00 play Hero Run fade 0.2 layer Upper", "1.00 sound Coin", "1.00 stop FX/Burst",
    "1.50 sound stop Coin", "2.00 move Pan", "2.50 signal Intro CTA show", "3.00 end Intro",
  ]);
  // Hand: active from 0.5 to 1.5 (each value after a 0.25 s step), as it was left after the end
  assert.deepEqual(hand.slice(0, 7), [false, true, true, true, true, false, false]);
  assert.equal(r.tl.isPlaying("Intro"), false); assert.equal(r.tl.time("Intro"), -1);
  assert.equal(M.timelineLength(intro()), 3);
});

test("wrap: hold stays on its last frame; loop plays its items again; Play On Awake; a jump with from", () => {
  const h = rig({ ...intro(), wrap: "hold" }); h.tl.play("Intro"); for (let i = 0; i < 16; i++) h.step(0.25);
  assert.equal(h.tl.time("Intro"), 3); assert.equal(h.tl.isPlaying("Intro"), false); assert.equal(h.log.filter((l) => l.includes("end")).length, 1);
  const l = rig({ ...intro(), wrap: "loop" }); l.tl.play("Intro"); for (let i = 0; i < 16; i++) l.step(0.25);
  assert.equal(l.log.filter((x) => x.includes("play Hero Idle")).length, 2, "Idle at 0 and again after the loop");
  assert.equal(l.tl.isPlaying("Intro"), true); assert.ok(Math.abs(l.tl.time("Intro") - 1) < 1e-9);
  const a = rig({ ...intro(), playOnAwake: true }); a.tl.awake(); assert.equal(a.tl.isPlaying("Intro"), true);
  const f = rig(intro()); f.tl.play("Intro", { from: 2 }); assert.deepEqual(f.log, ["0.00 move Pan"], "from 2 s: what starts there");
  assert.equal(f.tl.play("Nope"), false);
});

test("quiet (the edit mode's scrub): clips and activation only, no sound, effect, camera or signal", () => {
  const q = rig(intro()); q.tl.play("Intro", { quiet: true });
  for (let i = 0; i < 12; i++) { q.now += 0; q.tl.update(0.25, true); }
  assert.deepEqual(q.log.map((x) => x.slice(5)), ["play Hero Idle fade 0", "play Hero Run fade 0.2 layer Upper", "end Intro"]);
});
