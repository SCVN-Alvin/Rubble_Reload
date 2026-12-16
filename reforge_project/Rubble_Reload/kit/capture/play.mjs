// play.mjs — play a playable and record it, the way a person studies a reference (D-110 P1, D-111): one headless Chrome
// session records the whole time (the screencast and the Web Audio mix, as av-clip.mjs does) while the player sends it
// moves one at a time — look at a still, drive, look again — and marks what happens; the marks become the timeline.
// Opens a Luna build from luna.json (its six start-up messages posted to the page itself) or any URL (a kit build).
//
// start (keeps running; start it in the background):
//   node kit/capture/play.mjs start <luna.json | url> --out <dir> [--size 540x960] [--port 9341]
// then, from another command, while it runs:
//   node kit/capture/play.mjs shot <name>               a still now → <out>/shots/<mm>m<ss>s-<name>.png (path printed)
//   node kit/capture/play.mjs mark <what happened…>     a timeline line at the current time (mark @01:05 … for an
//                                                       event seen in a still taken then)
//   node kit/capture/play.mjs drive <deg> <seconds>     hold the joystick: 0 = up the screen, 90 = right, 180 = down
//   node kit/capture/play.mjs drag <x> <y> <dx> <dy> <seconds>   press at (x, y), move by (dx, dy), hold, release
//   node kit/capture/play.mjs tap <x> <y>
//   node kit/capture/play.mjs wait <seconds>
//   node kit/capture/play.mjs rotate                    portrait ↔ landscape, live (recorded)
//   node kit/capture/play.mjs status                    time, frames, sound so far
//   node kit/capture/play.mjs stop                      ends the session: <out>/clip.mp4 (video + sound), audio.wav,
//                                                       timeline.md (mm:ss | event), events.json, sounds.md (which sound
//                                                       on which action, each one's rhythm); closes Chrome
// Coordinates are CSS pixels of the current viewport (portrait 540×960 by default). Commands reach the session on
// localhost:<port> (--port on each command when not 9341). One session at a time per port.
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { args } from "./page.mjs";
import { chromeBinary, soundFlags, closeChrome, NO_CHROME, sweepChrome } from "./chrome.mjs";
import { TAP, readPcm, writeWav, lagMs, mux, jpegSize } from "./avtap.mjs";
import { soundMap } from "./soundmap.mjs";

const { pos: [verb, ...rest], opt } = args();
const port = +(opt.port ?? 9341);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clock = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };

if (verb !== "start") {
  if (!verb) { console.error("usage: node kit/capture/play.mjs start <luna.json | url> --out <dir> | shot | mark | drive | drag | tap | wait | rotate | status | stop"); process.exit(2); }
  // a session still starting (Chrome takes a few seconds) is waited for, up to 20 s
  let res = null;
  for (let i = 0; i < 40 && !res; i++) {
    res = await fetch(`http://127.0.0.1:${port}/`, { method: "POST", body: JSON.stringify({ verb, args: rest }) }).catch(() => null);
    if (!res) await sleep(500);
  }
  if (!res) { console.error(`play.mjs: no session on port ${port} (start one first)`); process.exit(3); }
  const text = await res.text();
  console.log(text);
  process.exit(res.ok ? 0 : 1);
}

// ── the session ──
const [src] = rest;
if (!src || !opt.out) { console.error("usage: node kit/capture/play.mjs start <luna.json | url> --out <dir> [--size 540x960] [--port 9341]"); process.exit(2); }
if (await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false)) { console.error(`play.mjs: a session is already running on port ${port}`); process.exit(2); }
const out = path.resolve(opt.out);
fs.mkdirSync(path.join(out, "shots"), { recursive: true });
let [w, h] = String(opt.size ?? "540x960").split("x").map(Number);
const luna = /\.json$/.test(src) ? JSON.parse(fs.readFileSync(src, "utf8")) : null;
const url = luna ? luna.build : src;
// a Luna build waits for the six messages its preview page posts into its frame; played as a page of its own it gets
// them from itself, once loaded (tested on 004, 2026-11-02)
const POST = luna ? `addEventListener("load", () => { for (const [name, data] of Object.entries(${JSON.stringify(luna.messages)})) window.postMessage(JSON.stringify({ name, data }), "*"); });` : "";

const bin = chromeBinary();
if (!bin) { console.error(`play.mjs: ${NO_CHROME}`); process.exit(6); }
const cdp = port + 1000;
sweepChrome(); // what killed runs left: an orphan Chrome on the port, profiles no Chrome uses
const prof = fs.mkdtempSync(`${os.tmpdir()}/pk-chrome-prof-`);
const framesDir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-play-"));
const chrome = spawn(bin, ["--headless=new", `--remote-debugging-port=${cdp}`, `--user-data-dir=${prof}`, "--use-angle=metal", "--hide-scrollbars", "--no-first-run", ...soundFlags(), "--autoplay-policy=no-user-gesture-required",
  // a headless page that Chrome takes for hidden stops drawing and taking input (S6a P2: four studies stalled 3–4 min)
  "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "about:blank"], { stdio: "ignore" });
const cleanup = () => closeChrome(chrome, prof, framesDir);
process.on("exit", cleanup);
for (const s of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(s, () => { cleanup(); process.exit(130); });
for (let i = 0; i < 50; i++) { try { await (await fetch(`http://localhost:${cdp}/json/version`)).json(); break; } catch { await sleep(200); } }
const list = await (await fetch(`http://localhost:${cdp}/json/list`)).json();
const ws = new WebSocket(list.find((t) => t.type === "page").webSocketDebuggerUrl);
let id = 0, nFrames = 0; const pend = new Map(); const frames = []; const errors = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id) { pend.get(d.id)?.(d); pend.delete(d.id); }
  if (d.method === "Page.screencastFrame") {
    const f = path.join(framesDir, `f${String(nFrames++).padStart(6, "0")}.jpg`);
    fs.writeFileSync(f, Buffer.from(d.params.data, "base64"));
    frames.push({ f, wall: d.params.metadata.timestamp * 1000, land: d.params.metadata.deviceWidth > d.params.metadata.deviceHeight });
    send("Page.screencastFrameAck", { sessionId: d.params.sessionId });
  }
  if (d.method === "Runtime.exceptionThrown") errors.push(String(d.params.exceptionDetails?.exception?.description ?? d.params.exceptionDetails?.text).slice(0, 300));
};
await new Promise((r) => (ws.onopen = r));
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, timeout: 600000 }); return r.result?.result?.value ?? r.result; };
const size = async () => { await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: true }); };
await send("Runtime.enable");
await send("Page.enable");
await size();
await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
await send("Emulation.setFocusEmulationEnabled", { enabled: true });
await send("Page.setWebLifecycleState", { state: "active" });
await send("Page.addScriptToEvaluateOnNewDocument", { source: TAP + ";" + POST });
await send("Page.navigate", { url });
await sleep(500);
await ev("window.__pkAV.on = true");
const timeOrigin = await ev("performance.timeOrigin");
// the long side at most 1280 px: a clip to read, not a master
await send("Page.startScreencast", { format: "jpeg", quality: 85, maxWidth: 1280, maxHeight: 1280, everyNthFrame: 1 });
const t0 = Date.now();
const now = () => Date.now() - t0;
const timeline = [{ t: 0, what: `start: ${luna ? `${luna.name ?? luna.key} (Luna ${luna.key})` : url}, ${w}×${h}` }];
const note = (what, t = now()) => { timeline.push({ t, what }); return `${clock(t)} | ${what}`; };

// an input event waits at most 3 s for Chrome's answer: under load one held drive waited 3.7 min (S6a P2, 001's study)
let slowInputs = 0;
// an input the page has not answered in 3 s is counted slow (and waited for no longer); one answered in time is not,
// though its timer still runs out later (it counted every input before, 2026-11-05)
const touch = (type, x, y) => { let answered = false; return Promise.race([send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] }).then((r) => { answered = true; return r; }), sleep(3000).then(() => { if (!answered) slowInputs++; })]); };
async function drag(x, y, dx, dy, seconds) {
  await touch("touchStart", x, y);
  const steps = 8;
  for (let i = 1; i <= steps; i++) { await sleep(25); await touch("touchMove", x + (dx * i) / steps, y + (dy * i) / steps); }
  const until = Date.now() + Math.max(0, seconds * 1000 - steps * 25);
  // a held finger keeps sending small moves: some joysticks read only move events
  while (Date.now() < until) { await sleep(100); await touch("touchMove", x + dx + (Math.random() - 0.5), y + dy + (Math.random() - 0.5)); }
  await touch("touchEnd");
}

async function run(verb, a) {
  switch (verb) {
    case "shot": {
      const name = (a.join("-") || "still").replace(/[^a-z0-9_-]+/gi, "-").slice(0, 60), t = clock(now());
      const file = path.join(out, "shots", `${t.replace(":", "m")}s-${name}.png`);
      const s = await send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(file, Buffer.from(s.result.data, "base64"));
      return `${t} | ${path.relative(process.cwd(), file)}`;
    }
    case "mark": {
      const at = /^@(\d+):(\d\d)$/.exec(a[0] ?? "");
      const text = (at ? a.slice(1) : a).join(" ");
      if (!text) throw new Error("mark needs a text");
      return note(text, at ? (+at[1] * 60 + +at[2]) * 1000 : now());
    }
    case "drive": {
      const deg = +a[0], s = +(a[1] ?? 1);
      if (!Number.isFinite(deg) || !Number.isFinite(s)) throw new Error("drive <deg> <seconds>");
      const r = Math.min(w, h) * 0.15, rad = (deg * Math.PI) / 180;
      await drag(w / 2, h * 0.7, r * Math.sin(rad), -r * Math.cos(rad), s);
      return `${clock(now())} | drove ${deg}° for ${s} s`;
    }
    case "drag": {
      const [x, y, dx, dy, s] = a.map(Number);
      if (![x, y, dx, dy, s].every(Number.isFinite)) throw new Error("drag <x> <y> <dx> <dy> <seconds>");
      await drag(x, y, dx, dy, s);
      return `${clock(now())} | dragged from ${x},${y} by ${dx},${dy} for ${s} s`;
    }
    case "tap": {
      const [x, y] = a.map(Number);
      if (![x, y].every(Number.isFinite)) throw new Error("tap <x> <y>");
      await touch("touchStart", x, y); await sleep(80); await touch("touchEnd");
      return `${clock(now())} | tapped ${x},${y}`;
    }
    case "wait": await sleep(Math.min(60, +a[0] || 1) * 1000); return `${clock(now())} | waited`;
    case "rotate": [w, h] = [h, w]; await size(); return note(`rotated to ${w > h ? "landscape" : "portrait"} ${w}×${h}`);
    case "status": return `${clock(now())} | ${frames.length} frames (the last ${frames.length ? ((Date.now() - frames[frames.length - 1].wall) / 1000).toFixed(1) : "–"} s ago: over 2 s means the page stopped drawing), sound ${(await ev("window.__pkAV.pcm.length")) * 4096 / ((await ev("window.__pkAV.rate")) || 48000) | 0} s, ${timeline.length} marks, ${errors.length} page errors, ${slowInputs} input events slower than 3 s, viewport ${w}×${h}`;
    case "stop": return null;
    default: throw new Error(`unknown command ${verb}`);
  }
}

let stopping = null;
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", async () => {
    if (req.method !== "POST") return res.end("play.mjs session");
    try {
      const { verb, args: a } = JSON.parse(body || "{}");
      if (stopping) { res.statusCode = 409; return res.end("stopping"); }
      if (verb === "stop") { stopping = finish().then((m) => { res.end(m); server.close(); setTimeout(() => process.exit(0), 100); }, (e) => { res.statusCode = 500; res.end(String(e.message)); }); return; }
      res.end(await run(verb, a ?? []));
    } catch (e) { res.statusCode = 400; res.end(String(e.message)); }
  });
});
server.listen(port, "127.0.0.1", () => console.log(`play.mjs: recording ${url} at ${w}×${h} into ${out}; commands on port ${port}`));

async function finish() {
  note("stop");
  await send("Page.stopScreencast");
  await ev("window.__pkAV.on = false");
  const m = JSON.parse(await ev("JSON.stringify({ starts: window.__pkAV.starts, inputs: window.__pkAV.inputs || [], audioT0: window.__pkAV.t0, rate: window.__pkAV.rate, chunks: window.__pkAV.pcm.length })"));
  const pcm = await readPcm(ev, m.chunks), rate = m.rate || 48000;
  const wav = path.join(out, "audio.wav");
  writeWav(wav, pcm, rate);
  const lag = m.audioT0 ? lagMs(pcm, rate, m.starts.filter((x) => !x.loop), m.audioT0) : 0;
  let r = null;
  // a session that rotated: every frame fitted into one square, the long side of the first frame
  let box = null;
  if (frames.some((f) => f.land) && frames.some((f) => !f.land)) { const z = jpegSize(fs.readFileSync(frames[0].f)); const L = Math.ceil(Math.max(z.w, z.h) / 2) * 2; box = [L, L]; }
  if (frames.length) r = mux({ frames, timeOrigin, audioT0: m.audioT0 ?? undefined, lag, wav, mp4: path.join(out, "clip.mp4"), tmp: framesDir, box });
  // the marks on the clip's clock: the first frame is the clip's 0:00
  const shift = r ? r.videoT0 + timeOrigin - t0 : 0;
  const lines = [...timeline].sort((a, b) => a.t - b.t).map((x) => `${clock(x.t - shift)} | ${x.what}`);
  fs.writeFileSync(path.join(out, "timeline.md"), `# Timeline: ${luna ? luna.name ?? luna.key : url}\n\n${lines.join("\n")}\n`);
  // av-clip's shape, so check/audio.mjs measures it (a Luna build has no sound requests to log: only what started)
  fs.writeFileSync(path.join(out, "events.json"), JSON.stringify({ url, luna: luna ? { key: luna.key, name: luna.name } : null, videoT0: r?.videoT0 ?? null, audioT0: m.audioT0, audioLagMs: lag, rate, frames: frames.length, requests: [], starts: m.starts, inputs: m.inputs, errors, slowInputs, timeline }, null, 1));
  // which sound plays on which action, on the clip's clock (S9, D-124): the starts and inputs are on the page's clock,
  // the marks on the session's; both brought to the page's before pairing
  const pageShift = t0 - timeOrigin;
  const sm = soundMap({ starts: m.starts, inputs: m.inputs, timeline: timeline.map((x) => ({ t: x.t + pageShift, what: x.what })), t0: r ? r.videoT0 : 0 });
  fs.writeFileSync(path.join(out, "sounds.md"), sm.markdown);
  ws.close(); chrome.kill();
  return `saved ${path.relative(process.cwd(), out)}: clip.mp4 (${frames.length} frames over ${r ? ((r.end - r.videoT0) / 1000).toFixed(1) : 0} s, sound ${(pcm.length / 4 / rate).toFixed(1)} s, ${m.starts.length} sounds started), timeline.md (${lines.length} lines), sounds.md (${sm.sounds.length} sounds), ${errors.length} page errors`;
}
