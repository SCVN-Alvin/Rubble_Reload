// clip.mjs — a short gameplay recording (motion review, PLAYABLE_GUIDELINES §4 / VISUAL_GUIDELINES §9C): headless Chrome
// over CDP at an exact viewport, an optional setup expression (awaited), then Page.startScreencast for `seconds`,
// the frames written as JPEGs and joined by ffmpeg into an H.264 MP4 at the frames' own average rate. No audio (the
// screencast has none: sound stays Not Verified). Same Chrome launch as shot.mjs.
// usage: node clip.mjs <url> <out.mp4> <seconds> [cssW cssH dpr] [--setup setup.js] [--during during.js] ; env SETUP="js" runs first, env DURING="js" is started
// (not awaited) when the recording starts (e.g. drive the stick)
import { spawn, execFileSync } from "node:child_process";
import { chromeBinary, soundFlags, NO_CHROME } from "./chrome.mjs";
const noChrome = () => { console.error(`clip.mjs: ${NO_CHROME}`); process.exit(6); };
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
// --setup <file.js> / --during <file.js>: the same as SETUP / DURING, read from a file inside the working folder (S4: an
// environment variable on the command line makes Claude Code ask permission each time; a file does not)
const argv = process.argv.slice(2);
for (const [flag, env] of [["--setup", "SETUP"], ["--during", "DURING"]]) {
  const i = argv.indexOf(flag);
  if (i < 0) continue;
  const f = argv[i + 1];
  if (!f || path.relative(process.cwd(), path.resolve(f)).startsWith("..")) { console.error(`clip.mjs: ${flag} needs a file inside the working folder`); process.exit(2); }
  process.env[env] = fs.readFileSync(f, "utf8");
  argv.splice(i, 2);
}
const [url, out, seconds = "6", w = "540", h = "960", dpr = "1"] = argv;
const port = 9334;
const chrome = spawn(chromeBinary() ?? noChrome(), ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${os.tmpdir()}/pk-chrome-clip`, "--use-angle=metal", "--hide-scrollbars", "--no-first-run", ...soundFlags(), "about:blank"], { stdio: "ignore" });
// a clip stopped by an error or a signal (a command that timed out, Stop) closes its Chrome: one left on the port blocked
// every later capture (S4 walk-through: an orphan from an interrupted clip failed the next play-check)
const cleanup = () => { try { chrome.kill(); } catch {} };
process.on("exit", cleanup);
for (const s of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(s, () => { cleanup(); process.exit(130); });
let ver;
for (let i = 0; i < 50 && !ver; i++) { try { ver = await (await fetch(`http://localhost:${port}/json/version`)).json(); } catch { await new Promise((r) => setTimeout(r, 200)); } }
const list = await (await fetch(`http://localhost:${port}/json/list`)).json();
const ws = new WebSocket(list.find((t) => t.type === "page").webSocketDebuggerUrl);
let id = 0; const pend = new Map(); const frames = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id) { pend.get(d.id)?.(d); pend.delete(d.id); }
  if (d.method === "Page.screencastFrame") { frames.push({ t: d.params.metadata.timestamp, data: d.params.data }); send("Page.screencastFrameAck", { sessionId: d.params.sessionId }); }
};
await new Promise((r) => (ws.onopen = r));
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: +w, height: +h, deviceScaleFactor: +dpr, mobile: true });
await send("Page.enable");
await send("Page.navigate", { url });
await new Promise((r) => setTimeout(r, 4000));
if (process.env.SETUP) { const r = await send("Runtime.evaluate", { expression: process.env.SETUP, awaitPromise: true, returnByValue: true, timeout: 120000 }); console.log("setup:", JSON.stringify(r.result?.result?.value ?? r.result)); }
await send("Page.startScreencast", { format: "jpeg", quality: 85, everyNthFrame: 1 });
if (process.env.DURING) void send("Runtime.evaluate", { expression: process.env.DURING, awaitPromise: true, returnByValue: true, timeout: 120000 });
await new Promise((r) => setTimeout(r, +seconds * 1000));
await send("Page.stopScreencast");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-clip-"));
frames.forEach((f, i) => fs.writeFileSync(path.join(dir, `f${String(i).padStart(5, "0")}.jpg`), Buffer.from(f.data, "base64")));
const span = frames.length > 1 ? frames[frames.length - 1].t - frames[0].t : 1;
const fps = Math.max(1, Math.round((frames.length - 1) / span));
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(fps), "-i", path.join(dir, "f%05d.jpg"), "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-c:v", "libx264", "-pix_fmt", "yuv420p", out]);
console.log(`saved ${out}: ${frames.length} frames over ${span.toFixed(1)} s (${fps} fps)`);
fs.rmSync(dir, { recursive: true });
ws.close(); chrome.kill();
process.exit(0);
