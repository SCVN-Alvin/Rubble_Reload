// soundmap.test.mjs — which sound plays on which action, and how often (S9 part 4, D-124): from a logged playback's
// sound starts (each buffer with its own id), its inputs and its marks, each sound's count, length and regular interval,
// and the action each start follows (within 400 ms) or "by itself" (the game's own timing). Then end to end: play.mjs on
// a fixture page that plays one sound on every tap and another every 0.5 s.
// usage: node --test kit/capture/soundmap.test.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { soundMap } from "./soundmap.mjs";

// every temp folder this file makes is removed when its tests end (tests clean up this Mac, D-146)
const made = [];
const mkTemp = (prefix) => { const d = fs.mkdtempSync(prefix); made.push(d); return d; };
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

test("each sound's count, interval and the action it follows", () => {
  const starts = [
    { t: 1000, id: "s1", dur: 0.2 }, { t: 1500, id: "s1", dur: 0.2 }, { t: 2000, id: "s1", dur: 0.2 }, { t: 2500, id: "s1", dur: 0.2 },
    { t: 1210, id: "s2", dur: 0.6 }, { t: 3130, id: "s2", dur: 0.6 },
  ];
  const inputs = [{ t: 1200, type: "pointerdown", x: 10, y: 20 }, { t: 3100, type: "pointerdown", x: 30, y: 40 }];
  const m = soundMap({ starts, inputs, timeline: [{ t: 2990, what: "the pad paid" }] });
  const s1 = m.sounds.find((s) => s.id === "s1"), s2 = m.sounds.find((s) => s.id === "s2");
  assert.equal(s1.count, 4); assert.equal(s1.everyMs, 500); assert.equal(s1.after, "by itself");
  assert.equal(s2.count, 2); assert.match(s2.after, /tap/);
  assert.equal(m.pairs.filter((p) => p.sound === "s2").map((p) => p.delayMs).join(), "10,30");
  assert.match(m.markdown, /s2[\s\S]*0\.6 s[\s\S]*after a tap/);
});

test("end to end: play.mjs logs each buffer's id, the page's taps, and writes sounds.md", async () => {
  const dir = mkTemp(path.join(os.tmpdir(), "pk-soundmap-"));
  fs.writeFileSync(path.join(dir, "index.html"), `<!doctype html><body style="margin:0;background:#234"><canvas id="c" width="300" height="500"></canvas><script>
    let n = 0; window.pk = { frames: () => n }; (function f() { n++; requestAnimationFrame(f); })();
    const ctx = new AudioContext();
    const tone = (hz, sec) => { const b = ctx.createBuffer(1, Math.round(ctx.sampleRate * sec), ctx.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = 0.3 * Math.sin(2 * Math.PI * hz * i / ctx.sampleRate); return b; };
    const hit = tone(880, 0.15), tick = tone(220, 0.08);
    const play = (b) => { const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(); };
    setInterval(() => play(tick), 500);
    addEventListener("pointerdown", () => { ctx.resume(); play(hit); });
  </script>`);
  const out = path.join(dir, "out"), port = String(9500 + Math.floor(Math.random() * 300));
  const play = path.join(import.meta.dirname, "play.mjs");
  const session = spawn(process.execPath, [play, "start", `file://${path.join(dir, "index.html")}`, "--out", out, "--size", "300x500", "--port", port], { stdio: "ignore" });
  try {
    const cmd = (...a) => spawnSync(process.execPath, [play, ...a, "--port", port], { encoding: "utf8", timeout: 60000 });
    assert.equal(cmd("wait", "2").status, 0);
    cmd("tap", "150", "250"); cmd("wait", "1"); cmd("tap", "100", "200"); cmd("wait", "2");
    const r = cmd("stop");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const ev = JSON.parse(fs.readFileSync(path.join(out, "events.json"), "utf8"));
    const ids = [...new Set(ev.starts.map((s) => s.id))];
    assert.ok(ids.length >= 2, `two sounds told apart: ${JSON.stringify(ev.starts.slice(0, 6))}`);
    assert.ok(ev.inputs.filter((i) => i.type === "pointerdown").length >= 2, `the taps logged: ${JSON.stringify(ev.inputs)}`);
    const md = fs.readFileSync(path.join(out, "sounds.md"), "utf8");
    assert.match(md, /after a tap/);
    assert.match(md, /every 0\.5 s|every 500 ms/);
  } finally { try { session.kill(); } catch {} }
});
