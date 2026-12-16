// av-clip.mjs — a gameplay recording with its sound (D-084 trial): headless Chrome over CDP, the Web Audio mix tapped
// before the speakers as 16-bit PCM, every sound the game asks for logged, the screencast frames kept with their own
// times, then muxed by ffmpeg into one H.264 + AAC MP4 on one clock (performance.now). clip.mjs has no sound; this does.
// The tap's own delay is measured from each recording and taken out (events.json audioLagMs).
// usage: node av-clip.mjs <url> <out-dir> [--seconds 60] [--size 540x960] [--setup js] [--during js | --bot bot.js
//        --bot-args json] [--plant json]
//   --during / --bot: started (not awaited) when the recording starts; the recording ends at --seconds or when it resolves
//   --plant '{"drop":["unlock"],"delay":{"makeMoney":400},"gain":{"stack":4}}': known sound defects for a trial (the
//     request is still logged as the game's event; the sound is dropped, late or louder), applied to pk.game.audio
// out-dir: clip.mp4 (video + sound), audio.wav, events.json ({ requests, starts, audioT0, videoT0, frames })
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { args } from "./page.mjs";
import { chromeBinary, soundFlags, NO_CHROME } from "./chrome.mjs";
import { TAP, readPcm, writeWav, lagMs, mux } from "./avtap.mjs";

const { pos: [url, out], opt } = args();
if (!url || !out) { console.error("usage: node av-clip.mjs <url> <out-dir> [--seconds 60] [--size WxH] [--setup js] [--during js | --bot f.js --bot-args json] [--plant json]"); process.exit(2); }
const seconds = +(opt.seconds ?? 60);
const [w, h] = String(opt.size ?? "540x960").split("x").map(Number);
const plant = JSON.parse(opt.plant ?? "null");
let during = opt.during;
if (opt.bot) {
  const bot = fs.readFileSync(opt.bot, "utf8").replace(/^\s*\/\/.*$/gm, "").trim().replace(/;$/, "");
  during = `(${bot})(${JSON.parse(opt["bot-args"] ?? "[]").map((a) => JSON.stringify(a)).join(", ")})`;
}
fs.mkdirSync(out, { recursive: true });
const framesDir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-avclip-"));



// after load: the game's own sound requests (pk.game.audio), with the planted defects if any
const HOOK = `(() => {
  const a = window.pk && pk.game && pk.game.audio; if (!a) return "no pk.game.audio";
  const st = window.__pkAV, plant = ${JSON.stringify(plant)} || {}, log = (st.requests = []);
  for (const [k, g] of Object.entries(plant.gain || {})) if (a.clips[k]) a.clips[k].volume *= g;
  // every buffer start made inside a play / loop call is tagged with that call's key
  const tag = (f) => (key, ...r) => { st.cur = key; try { return f(key, ...r); } finally { st.cur = null; } };
  const play = tag(a.play.bind(a)), loop = tag(a.loop.bind(a));
  a.play = (key, pitch = 1, unmuted = false) => {
    if (st.on) log.push({ t: +performance.now().toFixed(1), key, pitch: +(+pitch).toFixed(3), muted: a.muted && !unmuted });
    if ((plant.drop || []).includes(key)) return;
    const d = (plant.delay || {})[key];
    if (d) setTimeout(() => play(key, pitch, unmuted), d); else play(key, pitch, unmuted);
  };
  a.loop = (key, on, restart) => { if (st.on && on !== a.loopsOn.has(key)) log.push({ t: +performance.now().toFixed(1), key, loop: on }); return loop(key, on, restart); };
  return "hooked";
})()`;

const port = 9336;
const bin = chromeBinary();
if (!bin) { console.error(`av-clip.mjs: ${NO_CHROME}`); process.exit(6); }
const chrome = spawn(bin, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${os.tmpdir()}/pk-chrome-avclip`, "--use-angle=metal", "--hide-scrollbars", "--no-first-run", ...soundFlags(), "--autoplay-policy=no-user-gesture-required", "about:blank"], { stdio: "ignore" });
for (let i = 0; i < 50; i++) { try { await (await fetch(`http://localhost:${port}/json/version`)).json(); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
const list = await (await fetch(`http://localhost:${port}/json/list`)).json();
const ws = new WebSocket(list.find((t) => t.type === "page").webSocketDebuggerUrl);
let id = 0, nFrames = 0; const pend = new Map(); const frames = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id) { pend.get(d.id)?.(d); pend.delete(d.id); }
  if (d.method === "Page.screencastFrame") {
    const f = path.join(framesDir, `f${String(nFrames++).padStart(6, "0")}.jpg`);
    fs.writeFileSync(f, Buffer.from(d.params.data, "base64"));
    frames.push({ f, wall: d.params.metadata.timestamp * 1000 });
    send("Page.screencastFrameAck", { sessionId: d.params.sessionId });
  }
};
await new Promise((r) => (ws.onopen = r));
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression, awaitPromise = true) => { const r = await send("Runtime.evaluate", { expression, awaitPromise, returnByValue: true, timeout: 600000 }); return r.result?.result?.value ?? r.result; };
await send("Runtime.enable");
await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: true });
await send("Page.addScriptToEvaluateOnNewDocument", { source: TAP });
await send("Page.navigate", { url });
for (let i = 0; i < 300 && !(await ev("!!(window.pk && pk.game && pk.game.audio && pk.frames && pk.frames() > 30)")); i++) await new Promise((r) => setTimeout(r, 200));
console.log("hook:", await ev(HOOK));
if (opt.setup) console.log("setup:", JSON.stringify(await ev(opt.setup)));
const timeOrigin = await ev("performance.timeOrigin");
console.log("audio contexts:", await ev("window.__pkAV.ctxs.map((c) => c.state + ' ' + c.sampleRate).join(', ') || 'none yet'"));
await ev("window.__pkAV.on = true");
await send("Page.startScreencast", { format: "jpeg", quality: 85, everyNthFrame: 1 });
const t0 = Date.now();
if (during) { await ev(`window.__pkDuring = null; (async () => { try { window.__pkDuring = await (${during}); } catch (e) { window.__pkDuring = "error: " + e; } })(); "started"`); }
while (Date.now() - t0 < seconds * 1000) {
  await new Promise((r) => setTimeout(r, 1000));
  if (during && (await ev("window.__pkDuring !== null"))) { await new Promise((r) => setTimeout(r, 2500)); break; } // a little after the bot ends (the end card)
}
await send("Page.stopScreencast");
await ev("window.__pkAV.on = false");
const meta = await ev("JSON.stringify({ requests: window.__pkAV.requests || [], starts: window.__pkAV.starts, audioT0: window.__pkAV.t0, rate: window.__pkAV.rate, chunks: window.__pkAV.pcm.length, during: window.__pkDuring })");
const m = JSON.parse(meta);
const pcm = await readPcm(ev, m.chunks), rate = m.rate || 48000;
writeWav(path.join(out, "audio.wav"), pcm, rate);
const lag = m.audioT0 ? lagMs(pcm, rate, m.starts.filter((x) => !x.loop), m.audioT0) : 0;
const { videoT0, end, offset } = mux({ frames, timeOrigin, audioT0: m.audioT0, lag, wav: path.join(out, "audio.wav"), mp4: path.join(out, "clip.mp4"), tmp: framesDir });
fs.writeFileSync(path.join(out, "events.json"), JSON.stringify({ url, plant, videoT0, audioT0: m.audioT0, audioLagMs: lag, rate, frames: frames.length, requests: m.requests, starts: m.starts, during: m.during }, null, 1));
console.log(`saved ${out}: ${frames.length} frames over ${((end - videoT0) / 1000).toFixed(1)} s, sound ${(pcm.length / 4 / rate).toFixed(1)} s (offset ${offset.toFixed(3)} s, tap lag ${lag} ms), ${m.requests.length} sound requests, ${m.starts.length} buffer starts; bot: ${String(m.during).slice(0, 120)}`);
fs.rmSync(framesDir, { recursive: true });
ws.close(); chrome.kill();
process.exit(0);
