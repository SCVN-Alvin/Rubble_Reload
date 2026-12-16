// evidence.mjs — the evidence a review card needs, gathered by a tool and not remembered by the AI (S8 gap 1, D-122;
// the AI left it out six times, Lessons 10, 22, 25): a packed playable played upright and sideways at a device's size in
// headless Chrome over CDP (as clip.mjs and shot.mjs launch it), each orientation in a fresh page:
//   still     the first frame once the game draws (`pk.frames()` from the kit's test handle), first-<side>.png
//   clip      a few seconds of it, clip-<side>.mp4 (ffmpeg; null without it)
//   started   whether it drew at all, and how long the first frame took
//   errors    console errors and uncaught exceptions
//   requests  every request the page made after its own file (a shipped playable makes none, D-037)
//   frames    frame times over 3 s with the CPU 4× slower: fps, p50 / p95 ms, frames over 50 ms. A stand-in for a phone,
//             never the real phone's 30 fps test (capture/ios.mjs)
// Writes <out>/evidence.json and the pictures beside it. Exits 0 when it measured (whatever it found), 6 without Chrome.
// usage: node evidence.mjs <index.html | url> <out-dir> [--device W,H] [--seconds N] [--start-timeout S]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { launchChrome } from "../capture/cdp.mjs";

const argv = process.argv.slice(2);
const flag = (name, dflt) => { const i = argv.indexOf(name); if (i < 0) return dflt; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const [dw, dh] = flag("--device", "375,812").split(",").map(Number);
const seconds = Number(flag("--seconds", "5"));
const startTimeout = Number(flag("--start-timeout", "30"));
const [target, out] = argv;
if (!target || !out) { console.error("usage: node evidence.mjs <index.html | url> <out-dir> [--device W,H] [--seconds N] [--start-timeout S]"); process.exit(2); }
const url = /^[a-z]+:\/\//i.test(target) ? target : pathToFileURL(path.resolve(target)).href;
fs.mkdirSync(out, { recursive: true });
let ffmpeg = true;
try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); } catch { ffmpeg = false; }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = await launchChrome("evidence.mjs");
const page = chrome.page;

async function measure(side, w, h, waitS = startTimeout) {
  const p = await page();
  const errors = [], requests = [], notes = [];
  p.listen("Runtime.consoleAPICalled", (e) => { if (e.type === "error") errors.push(e.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300)); });
  p.listen("Runtime.exceptionThrown", (e) => errors.push(String(e.exceptionDetails?.exception?.description ?? e.exceptionDetails?.text ?? "exception").split("\n")[0].slice(0, 300)));
  p.listen("Network.requestWillBeSent", (e) => { const u = e.request.url; if (u !== url && !/^(data|blob|about):/.test(u)) requests.push(u.slice(0, 200)); });
  await p.send("Runtime.enable"); await p.send("Network.enable"); await p.send("Page.enable");
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  const t0 = Date.now();
  await p.send("Page.navigate", { url });
  let firstFrameMs = null;
  for (let t = 0; t < waitS * 1000; t += 100) {
    const f = await p.evaluate("(window.pk && typeof pk.frames === 'function') ? pk.frames() : -1").catch(() => -1);
    if (f > 0 && firstFrameMs === null) firstFrameMs = Date.now() - t0;
    if (f > 10) break;
    await sleep(100);
  }
  const started = firstFrameMs !== null;
  if (!started) notes.push(`the game did not start within ${waitS} s (no frames from the kit's test handle)`);
  await sleep(started ? 1000 : 0);
  const still = `first-${side}.png`;
  const shot = await p.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(out, still), Buffer.from(shot.result?.data ?? "", "base64"));
  // a few seconds of play, joined into an MP4 at the frames' own rate
  let clip = null;
  if (ffmpeg && started && seconds > 0) {
    const frames = [];
    p.listen("Page.screencastFrame", (e) => { frames.push({ t: e.metadata.timestamp, data: e.data }); void p.send("Page.screencastFrameAck", { sessionId: e.sessionId }); });
    await p.send("Page.startScreencast", { format: "jpeg", quality: 80, everyNthFrame: 1 });
    await sleep(seconds * 1000);
    await p.send("Page.stopScreencast");
    if (frames.length > 1) {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pk-evidence-clip-"));
      frames.forEach((f, i) => fs.writeFileSync(path.join(tmp, `f${String(i).padStart(5, "0")}.jpg`), Buffer.from(f.data, "base64")));
      const span = frames[frames.length - 1].t - frames[0].t || 1, fps = Math.max(1, Math.round((frames.length - 1) / span));
      clip = `clip-${side}.mp4`;
      try { execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(fps), "-i", path.join(tmp, "f%05d.jpg"), "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-c:v", "libx264", "-pix_fmt", "yuv420p", path.join(out, clip)]); }
      catch (e) { clip = null; notes.push(`the clip could not be joined: ${String(e).slice(0, 120)}`); }
      fs.rmSync(tmp, { recursive: true, force: true });
    } else notes.push("no frames for the clip");
  } else if (!ffmpeg) notes.push("no ffmpeg: no clip");
  // frame times with a slower CPU: a stand-in for a phone, never the real phone test
  let frames = { fps: 0, p50: 0, p95: 0, long: 0, cpuSlowdown: 4 };
  if (started) {
    await p.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const ts = await p.evaluate("new Promise((res) => { const t = []; const end = performance.now() + 3000; const f = (n) => { t.push(n); if (n < end) requestAnimationFrame(f); else res(t); }; requestAnimationFrame(f); })");
    await p.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    const d = (ts ?? []).slice(1).map((v, i) => v - ts[i]).sort((a, b) => a - b);
    if (d.length) {
      const q = (k) => +d[Math.min(d.length - 1, Math.floor(k * d.length))].toFixed(1);
      frames = { fps: +(1000 / (d.reduce((a, b) => a + b, 0) / d.length)).toFixed(1), p50: q(0.5), p95: q(0.95), long: d.filter((x) => x > 50).length, cpuSlowdown: 4 };
    }
  }
  await p.close();
  return { size: [w, h], started, firstFrameMs, still, clip, errors: [...new Set(errors)], requests: [...new Set(requests)], frames, notes };
}

// a game that did not start upright will not start sideways: the second wait is short, so a broken build's card is quick
const portrait = await measure("portrait", dw, dh);
const result = { url, device: [dw, dh], at: new Date().toISOString(), portrait, landscape: await measure("landscape", dh, dw, portrait.started ? startTimeout : Math.min(5, startTimeout)) };
fs.writeFileSync(path.join(out, "evidence.json"), JSON.stringify(result, null, 2) + "\n");
for (const side of ["portrait", "landscape"]) {
  const o = result[side];
  console.log(`[evidence] ${side} ${o.size.join("×")}: ${o.started ? `started in ${o.firstFrameMs} ms` : "did not start"} · ${o.errors.length} console errors · ${o.requests.length} requests · ${o.frames.fps} fps (CPU ×4, p95 ${o.frames.p95} ms)${o.clip ? " · clip" : ""}`);
}
await chrome.close(); // Chrome gone and its profile removed before the process ends
process.exit(0);
