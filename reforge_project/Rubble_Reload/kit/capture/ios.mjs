// ios.mjs — drive the page in a USB-connected iPhone's Safari through ios_webkit_debug_proxy (the iOS counterpart of
// v1's Android phone.mjs, which used Chrome's CDP over adb). Safari has no adb reverse: the phone opens the Mac's
// preview server over the LAN (e.g. http://192.168.1.135:4175, a `vite preview --host 0.0.0.0`).
// Setup once: iPhone → Settings → Safari → Advanced → Web Inspector on; plug in, trust the Mac; open Safari on any page.
// The proxy is started here when it is not running (device list on :9221, the first device's tabs on :9222).
// usage: node ios.mjs tabs | nav <url> [waitMs] | eval <js> | shot <out.png> | rec start | rec read | rec stop
//   rec start: frame-time recorder + on-screen readout, injected from here (nothing of it is in the shipped file);
//   rec read: JSON stats since start (frame interval avg / p95 / max, share over 20 / 33 ms, CPU per frame when the
//   page exposes the kit's test handle `pk`); rec stop: remove it. In the page, window.__pkRec.reset() starts a new
//   sample (a driver script can keep one per game phase). env PK_TAB=<url prefix> picks the tab.
import { spawn } from "node:child_process";
import fs from "node:fs";
const [cmd, arg, arg2] = process.argv.slice(2);
const get = (u) => fetch(u).then((r) => r.json(), () => null);
let devices = await get("http://localhost:9221/json");
if (!devices) {
  spawn("ios_webkit_debug_proxy", ["-c", "null:9221,:9222-9230"], { stdio: "ignore", detached: true }).unref();
  for (let i = 0; i < 25 && !devices; i++) { await new Promise((r) => setTimeout(r, 200)); devices = await get("http://localhost:9221/json"); }
}
if (!devices?.length) { console.error("ios.mjs: no iPhone (plugged in, unlocked, Mac trusted, Web Inspector on?)"); process.exit(3); }
const port = devices[0].url.split(":").pop();
const tabs = (await get(`http://localhost:${port}/json`)) ?? [];
if (cmd === "tabs") { console.log(devices[0].deviceName, devices[0].deviceOSVersion ?? "", "\n" + tabs.map((t) => `${t.title} ${t.url}`).join("\n")); process.exit(0); }
const tab = tabs.find((t) => process.env.PK_TAB ? t.url.startsWith(process.env.PK_TAB) : true);
if (!tab) { console.error("ios.mjs: no Safari tab (open Safari on any page)"); process.exit(3); }

// iOS 12.2+ wraps every page in a target: commands go through Target.sendMessageToTarget, replies come back in
// Target.dispatchMessageFromTarget. Older Safari speaks to the page directly; both are handled.
const ws = new WebSocket(tab.webSocketDebuggerUrl);
// the wrapper's acks get their own ids (from 1e6) so they never answer a page command
let id = 0, outer = 1e6, target = null; const pend = new Map(); const logs = [];
const onMsg = (d) => {
  if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
  if (d.method === "Console.messageAdded") logs.push(`${d.params.message.level}: ${d.params.message.text}`.slice(0, 4000));
};
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.method === "Target.targetCreated" && d.params.targetInfo.type === "page") target = d.params.targetInfo.targetId;
  else if (d.method === "Target.dispatchMessageFromTarget") onMsg(JSON.parse(d.params.message));
  else onMsg(d);
};
await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error("ios.mjs: cannot open the tab's socket")); });
await new Promise((r) => setTimeout(r, 400)); // the targetCreated event arrives right after connecting
// a phone that stops answering (locked, Safari in the background, a crashed tab) fails the call instead of hanging it
const send = (method, params = {}) => new Promise((r, j) => {
  const i = ++id;
  const to = setTimeout(() => { pend.delete(i); j(new Error(`ios.mjs: no answer to ${method} in 15 s (phone locked, Safari in the background, or the tab crashed?)`)); }, 15000);
  pend.set(i, (d) => { clearTimeout(to); r(d); });
  const msg = JSON.stringify({ id: i, method, params });
  ws.send(target ? JSON.stringify({ id: ++outer, method: "Target.sendMessageToTarget", params: { targetId: target, message: msg } }) : msg);
});
const evaluate = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true });
  if (r.error || r.result?.wasThrown) throw new Error(JSON.stringify(r.error ?? r.result.result));
  return r.result?.result?.value;
};

// the recorder (capture/recorder.js), evaluated in the page
const REC = fs.readFileSync(new URL("./recorder.js", import.meta.url), "utf8").replace(/^\/\/.*$/gm, "");

try {
  if (cmd === "nav") {
    await send("Console.enable"); await send("Page.enable");
    await send("Page.navigate", { url: arg });
    await new Promise((r) => setTimeout(r, +(arg2 ?? 10000)));
    console.log(logs.join("\n"));
  } else if (cmd === "eval") {
    const v = await evaluate(arg);
    console.log(typeof v === "string" ? v : JSON.stringify(v));
  } else if (cmd === "rec") {
    const js = arg === "start" ? REC : arg === "read" ? "JSON.stringify(window.__pkRec?.read() ?? null)" : "(window.__pkRec?.stop(), 'stopped')";
    console.log(await evaluate(js));
  } else if (cmd === "shot") {
    const vp = await evaluate("[innerWidth, innerHeight]");
    const s = await send("Page.snapshotRect", { x: 0, y: 0, width: vp[0], height: vp[1], coordinateSystem: "Viewport" });
    if (!s.result?.dataURL) throw new Error("snapshot failed: " + JSON.stringify(s.error ?? s.result));
    fs.writeFileSync(arg, Buffer.from(s.result.dataURL.split(",")[1], "base64")); console.log("saved", arg);
  } else console.error("ios.mjs: unknown command", cmd);
} catch (e) { console.error(String(e.message ?? e)); process.exitCode = 1; }
ws.close(); process.exit();
