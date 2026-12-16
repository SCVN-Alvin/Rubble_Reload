// evidence.test.mjs — the Studio's own evidence for a review card (S8 gap 1, D-122): a packed file played upright and
// sideways on a device's size, the first frame of each, a short clip, console errors, network requests and frame times
// with a slower CPU, written as evidence.json beside the pictures. The fixture stands in for a playable: the kit's test
// handle (`pk.frames()`), one console error, one request it should never make.
// usage: node --test kit/check/evidence.test.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

// every temp folder this file makes is removed when its tests end (tests clean up this Mac, D-146)
const made = [];
const mkTemp = (prefix) => { const d = fs.mkdtempSync(prefix); made.push(d); return d; };
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

const CHECK = path.join(import.meta.dirname, "evidence.mjs");
const PAGE = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#123}canvas{width:100%;height:100%;display:block}</style>
<canvas id="c"></canvas><script>
let n = 0; const c = document.getElementById("c"), g = c.getContext("2d");
window.pk = { frames: () => n };
function loop() { n++; c.width = innerWidth; c.height = innerHeight; g.fillStyle = innerWidth > innerHeight ? "#c33" : "#3c3"; g.fillRect(0, 0, c.width, c.height / 2); requestAnimationFrame(loop); }
requestAnimationFrame(loop);
setTimeout(() => { console.error("fixture: a console error"); fetch("http://127.0.0.1:9/never").catch(() => {}); }, 300);
</script>`;

test("a packed file's evidence: both orientations, stills, clips, errors, requests, frame times", () => {
  const dir = mkTemp(path.join(os.tmpdir(), "pk-evidence-"));
  const html = path.join(dir, "index.html"), out = path.join(dir, "out");
  fs.writeFileSync(html, PAGE);
  const r = spawnSync(process.execPath, [CHECK, html, out, "--device", "375,812", "--seconds", "2"], { encoding: "utf8", timeout: 120000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const ev = JSON.parse(fs.readFileSync(path.join(out, "evidence.json"), "utf8"));
  assert.deepEqual(ev.device, [375, 812]);
  for (const [side, w, h] of [["portrait", 375, 812], ["landscape", 812, 375]]) {
    const o = ev[side];
    assert.ok(o, `${side} measured`);
    assert.deepEqual(o.size, [w, h]);
    assert.ok(fs.statSync(path.join(out, o.still)).size > 1000, `${side} still written`);
    assert.ok(o.clip === null || fs.statSync(path.join(out, o.clip)).size > 1000, `${side} clip written (or none without ffmpeg)`);
    assert.ok(o.started, `${side} started`);
    assert.ok(o.errors.some((e) => /a console error/.test(e)), `${side} console error caught: ${JSON.stringify(o.errors)}`);
    assert.equal(o.requests.length, 1, `${side} the one request: ${JSON.stringify(o.requests)}`);
    assert.ok(o.frames.fps > 5 && o.frames.p95 > 0 && o.frames.cpuSlowdown === 4, `${side} frame times: ${JSON.stringify(o.frames)}`);
  }
  // the stills show the orientation they were taken in (the fixture paints green upright, red sideways)
  assert.notEqual(ev.portrait.still, ev.landscape.still);
});

test("a page that never starts says so instead of passing", () => {
  const dir = mkTemp(path.join(os.tmpdir(), "pk-evidence-"));
  const html = path.join(dir, "index.html"), out = path.join(dir, "out");
  fs.writeFileSync(html, "<!doctype html><title>no game</title>");
  const r = spawnSync(process.execPath, [CHECK, html, out, "--device", "375,812", "--seconds", "1", "--start-timeout", "3"], { encoding: "utf8", timeout: 120000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const ev = JSON.parse(fs.readFileSync(path.join(out, "evidence.json"), "utf8"));
  assert.equal(ev.portrait.started, false);
  assert.match(ev.portrait.notes.join(" "), /did not start/);
});
