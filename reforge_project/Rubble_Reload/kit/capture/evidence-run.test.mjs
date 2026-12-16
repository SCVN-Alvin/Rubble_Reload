// evidence-run.test.mjs — a milestone's evidence in one command (D-217): the manifest's pairs staged and captured in one
// page, each pair's pass and colours filled back into the manifest, and the clip with sound, its measurement and its
// frames when asked, each step waited for by the command itself (the AI wrote a manifest-fill script per round and
// polled the clip with sleep loops: 2,875 lines of such scripts in one user's project).
// usage: node --test capture/evidence-run.test.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const made = [];
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const TOOL = path.join(import.meta.dirname, "evidence-run.mjs");

// a page with the kit's test handle as the manifest's expressions use it: a WebGL canvas painted in 9 colours (not
// blank) or 1 (blank), a scene whose after-render observable fires, and a tiny game state
const PAGE = (blank) => `<!doctype html><body style="margin:0"><canvas id="c" style="width:100vw;height:100vh"></canvas><script>
const c = document.getElementById("c"); c.width = innerWidth; c.height = innerHeight;
const gl = c.getContext("webgl", { preserveDrawingBuffer: true });
const paint = () => { gl.enable(gl.SCISSOR_TEST); const w = c.width / 3, h = c.height / 3;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const k = ${blank} ? 0 : i * 3 + j; gl.scissor(i * w, j * h, w + 1, h + 1); gl.clearColor(k / 9, (8 - k) / 9, (k % 3) / 3, 1); gl.clear(gl.COLOR_BUFFER_BIT); } };
const after = []; let money = 0;
window.pk = { engine: { _gl: gl, getRenderWidth: () => c.width, getRenderHeight: () => c.height },
  scene: { onAfterRenderObservable: { addOnce: (f) => after.push(f) } },
  game: { get money() { return money; }, sell: () => { money += 5; } } };
(function f() { paint(); while (after.length) after.shift()(); requestAnimationFrame(f); })();
</script></body>`;

function project(blank = false) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "pk-evrun-"));
  made.push(d);
  fs.writeFileSync(path.join(d, "index.html"), PAGE(blank));
  fs.mkdirSync(path.join(d, "evidence/M3"), { recursive: true });
  const url = "file://" + path.join(d, "index.html");
  fs.writeFileSync(path.join(d, "evidence/M3/manifest.json"), JSON.stringify({ milestone: "M3", url, pairs: [
    { id: "start-portrait", size: [576, 1024], stage: "await new Promise((r) => setTimeout(r, 50))", expect: "pk.game.money === 0", file: "evidence/M3/start-portrait.png", pass: null, colours: null },
    { id: "sell-landscape", size: [1024, 576], stage: "pk.game.sell()", expect: "pk.game.money > 0", file: "evidence/M3/sell-landscape.png", pass: null, colours: null },
    { id: "wrong", size: [576, 1024], stage: "pk.game.sell()", expect: "pk.game.money > 100", file: "evidence/M3/wrong.png", pass: null, colours: null },
  ] }, null, 1));
  return d;
}
const run = (cwd, ...a) => spawnSync(process.execPath, [TOOL, ...a], { cwd, encoding: "utf8", timeout: 120000 });

test("every pair captured in one page, its pass and colours filled into the manifest, a summary printed", () => {
  const d = project();
  const r = run(d, "evidence/M3/manifest.json");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const m = JSON.parse(fs.readFileSync(path.join(d, "evidence/M3/manifest.json"), "utf8"));
  const by = Object.fromEntries(m.pairs.map((p) => [p.id, p]));
  assert.equal(by["start-portrait"].pass, true);
  assert.ok(by["start-portrait"].colours >= 8, JSON.stringify(by["start-portrait"]));
  assert.equal(by["sell-landscape"].pass, true);
  assert.equal(by["wrong"].pass, false);
  for (const p of m.pairs) assert.ok(fs.existsSync(path.join(d, p.file)), p.file);
  assert.match(r.stdout, /\[evidence\] M3 · 2 of 3 pairs pass/);
  assert.match(r.stdout, /FAIL wrong .*expect pk\.game\.money > 100 was false/);
});

test("--only captures the pairs a round of changes can affect; the others keep what they had", () => {
  const d = project();
  const f = path.join(d, "evidence/M3/manifest.json");
  const m0 = JSON.parse(fs.readFileSync(f, "utf8"));
  m0.pairs[0].pass = true; m0.pairs[0].colours = 42; // from the earlier round
  fs.writeFileSync(f, JSON.stringify(m0));
  const r = run(d, "evidence/M3/manifest.json", "--only", "sell-landscape");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const m = JSON.parse(fs.readFileSync(f, "utf8"));
  assert.deepEqual(m.pairs.map((p) => [p.id, p.pass]), [["start-portrait", true], ["sell-landscape", true], ["wrong", null]]);
  assert.equal(m.pairs[0].colours, 42);
  assert.equal(fs.existsSync(path.join(d, "evidence/M3/start-portrait.png")), false);
  assert.match(r.stdout, /\[evidence\] M3 · 1 of 1 pairs pass/);
  assert.equal(run(d, "evidence/M3/manifest.json", "--only", "nope").status, 2);
});

test("a blank canvas fails its pair though the expectation holds", () => {
  const d = project(true);
  const r = run(d, "evidence/M3/manifest.json");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const m = JSON.parse(fs.readFileSync(path.join(d, "evidence/M3/manifest.json"), "utf8"));
  const start = m.pairs.find((p) => p.id === "start-portrait");
  assert.equal(start.pass, false);
  assert.equal(start.colours, 1);
  assert.match(r.stdout, /FAIL start-portrait .*blank/);
});

test("D-230 Q3: the fps counter on screen fails its pair; a frame that repeats side by side is a LOOK finding in the manifest", () => {
  const d = project();
  const f = path.join(d, "evidence/M3/manifest.json"), m0 = JSON.parse(fs.readFileSync(f, "utf8"));
  // the kit's fps counter (ui/fps.ts) added by the staging; then a frame painted as one picture twice side by side
  m0.pairs[0].stage = `const el = document.createElement("div"); el.dataset.pk = "fps"; el.textContent = "60 fps"; document.body.appendChild(el)`;
  m0.pairs[1].stage = `document.querySelector("[data-pk=fps]").remove(); pk.game.sell(); window.paintTwice = true; await new Promise((r) => setTimeout(r, 100))`;
  fs.writeFileSync(f, JSON.stringify(m0));
  // the page paints twice side by side once asked
  const page = fs.readFileSync(path.join(d, "index.html"), "utf8").replace("const paint = () => {", "const paint = () => { if (window.paintTwice) { gl.enable(gl.SCISSOR_TEST); const w = c.width / 6, h = c.height / 3; for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { const k = (i % 3) * 3 + j; gl.scissor(i * w, j * h, w + 1, h + 1); gl.clearColor(k / 9, (8 - k) / 9, (k % 3) / 3, 1); gl.clear(gl.COLOR_BUFFER_BIT); } return; }");
  fs.writeFileSync(path.join(d, "index.html"), page);
  const r = run(d, "evidence/M3/manifest.json");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const m = JSON.parse(fs.readFileSync(f, "utf8"));
  assert.equal(m.pairs[0].pass, false);
  assert.match(r.stdout, /FAIL start-portrait .*debug on screen: the fps counter/);
  assert.equal(m.pairs[1].pass, true);
  assert.deepEqual(m.pairs[1].findings, { tiled: true });
  assert.match(r.stdout, /LOOK sell-landscape .*repeats side by side/);
});

test("--clip runs the recording with sound, its measurement and its frames, one after another (shown with --dry-run)", () => {
  const d = project();
  const m = JSON.parse(fs.readFileSync(path.join(d, "evidence/M3/manifest.json"), "utf8"));
  m.clip = { seconds: 30, size: [540, 960], bot: "tools/autoplay.js", botArgs: { to: "end" }, baseline: "evidence/M2/play" };
  fs.writeFileSync(path.join(d, "evidence/M3/manifest.json"), JSON.stringify(m));
  const r = run(d, "evidence/M3/manifest.json", "--clip", "--dry-run", "--no-stills");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const lines = r.stdout.split("\n").filter((l) => l.startsWith("[evidence] run "));
  assert.equal(lines.length, 3, r.stdout);
  assert.match(lines[0], /capture\/av-clip\.mjs file:\S+ evidence\/M3\/play --seconds 30 --size 540x960 --bot tools\/autoplay\.js --bot-args \{"to":"end"\}/);
  assert.match(lines[1], /check\/audio\.mjs evidence\/M3\/play --baseline evidence\/M2\/play --json evidence\/M3\/audio\.json/);
  assert.match(lines[2], /capture\/scene-frames\.mjs evidence\/M3\/play\/clip\.mp4 --out evidence\/M3\/play-frames --every 1/);
});

test("refuses a manifest it cannot read or one without a url, and says why", () => {
  const d = project();
  let r = run(d, "evidence/M3/none.json");
  assert.equal(r.status, 2); assert.match(r.stderr, /cannot read/);
  fs.writeFileSync(path.join(d, "evidence/M3/nourl.json"), JSON.stringify({ milestone: "M3", pairs: [] }));
  r = run(d, "evidence/M3/nourl.json");
  assert.equal(r.status, 2); assert.match(r.stderr, /no "url"/);
});
