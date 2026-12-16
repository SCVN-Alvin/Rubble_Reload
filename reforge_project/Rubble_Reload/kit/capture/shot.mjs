// shot.mjs — headless Chrome capture at an exact viewport (default 590×1034 @2x, a 9:16 phone; v2's REF-001 size).
// Lifted from v2 (experiments/bulldozer-master-002/tools/capture/shot.mjs); drives the system Chrome over CDP.
// usage: node shot.mjs <url> <out.png> [waitMs] [cssW cssH dpr] [--steps steps.json] [--eval expr.js]
// env PK_LIVE=1 prints the page's "[…]" console lines as they come ("live …"), for watching long runs.
// env EVAL="js" runs an expression in the page before the shot (awaited) and prints its value; env CPU_THROTTLE=n
// slows the CPU n×.
// env STEPS='[{"eval":"...","out":"a.png"}, ...]' runs several awaited expressions in one page session,
// saving a screenshot after each (a project's page helpers make these one-liners); a step's "size": [w, h] resizes the
// viewport before it runs (a live rotation).
import { spawn } from "node:child_process";
import { chromeBinary, soundFlags, closeChrome, NO_CHROME, sweepChrome } from "./chrome.mjs";
const noChrome = () => { console.error(`shot.mjs: ${NO_CHROME}`); process.exit(6); };
import fs from "node:fs";
import path from "node:path";
import os from "node:os"; // Chrome profiles outside the project: Vite watches the tree and reloads on their files
// --steps <file.json> / --eval <file.js>: the same as STEPS / EVAL, read from a file inside the working folder (S4: an
// environment variable on the command line makes Claude Code ask permission each time; a file does not)
const argv = process.argv.slice(2);
for (const [flag, env] of [["--steps", "STEPS"], ["--eval", "EVAL"]]) {
  const i = argv.indexOf(flag);
  if (i < 0) continue;
  const f = argv[i + 1];
  if (!f || path.relative(process.cwd(), path.resolve(f)).startsWith("..")) { console.error(`shot.mjs: ${flag} needs a file inside the working folder`); process.exit(2); }
  process.env[env] = fs.readFileSync(f, "utf8");
  argv.splice(i, 2);
}
const [url, out, wait = "5000", w = "590", h = "1034", dpr = "2"] = argv;
// the DevTools port (PK_CDP_PORT: another, when something else holds 9333; found 2026-11-05: another app's Electron on it)
const port = Number(process.env.PK_CDP_PORT) || 9333;
// the page's server first: a stopped preview server left the capture waiting on nothing (2026-10-20)
if (/^https?:/.test(url) && !(await fetch(url).then((r) => r.ok, () => false))) { console.error(`shot.mjs: ${url} does not answer; start its server first`); process.exit(5); }
sweepChrome(); // what killed runs left: an orphan Chrome on the port, profiles no Chrome uses
// one capture at a time: a second one on the same port drove the first one's page (a bot run spoiled, 2026-10-20)
if (await fetch(`http://localhost:${port}/json/version`).then(() => true, () => false)) { console.error(`shot.mjs: port ${port} is busy (another capture is running); not starting`); process.exit(2); }
// a fresh profile per run (named pk-chrome-prof-* so a watchdog can find this Chrome): a Chrome killed mid-run left its
// SingletonLock in the shared profile and every later run hung before it opened a page (2026-10-20)
const prof = fs.mkdtempSync(`${os.tmpdir()}/pk-chrome-prof-`);
const chrome = spawn(chromeBinary() ?? noChrome(), ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, "--use-angle=metal", "--hide-scrollbars", "--no-first-run", ...soundFlags(), "about:blank"], { stdio: "ignore" });
const cleanup = () => closeChrome(chrome, prof);
process.on("exit", cleanup);
// a capture stopped by a signal (a command that timed out, Stop) closes its Chrome too: a headless Chrome left on the port
// blocked every later capture (S4 walk-through: an orphan from an interrupted clip failed the next play-check)
for (const s of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(s, () => { cleanup(); process.exit(130); });
let ver;
for (let i = 0; i < 50 && !ver; i++) { try { ver = await (await fetch(`http://localhost:${port}/json/version`)).json(); } catch { await new Promise((r) => setTimeout(r, 200)); } }
if (!ver) { console.error("shot.mjs: Chrome did not start within 10 s"); process.exit(4); }
const list = await (await fetch(`http://localhost:${port}/json/list`)).json();
const ws = new WebSocket(list.find((t) => t.type === "page").webSocketDebuggerUrl);
let id = 0; const pend = new Map(); const logs = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { pend.get(d.id)?.(d); pend.delete(d.id); } if (d.method === "Runtime.consoleAPICalled") { const line = d.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 300); if (d.params.type === "error" || d.params.type === "warning") { logs.push(d.params.type + ": " + line); if (process.env.PK_LIVE) console.log("live " + d.params.type + ": " + line); } else if (line.startsWith("[")) { logs.push(line); if (process.env.PK_LIVE) console.log("live " + line); } } if (d.method === "Runtime.exceptionThrown") logs.push("EXC " + JSON.stringify(d.params.exceptionDetails).slice(0, 400)); };
await new Promise((r) => (ws.onopen = r));
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: +w, height: +h, deviceScaleFactor: +dpr, mobile: true });
// env CPU_THROTTLE=n slows the CPU n× (a stand-in for a phone's, not a measurement of one)
if (process.env.CPU_THROTTLE) await send("Emulation.setCPUThrottlingRate", { rate: +process.env.CPU_THROTTLE });
await send("Page.enable");
await send("Page.navigate", { url });
await new Promise((r) => setTimeout(r, +wait));
if (process.env.EVAL) {
  const extra = await send("Runtime.evaluate", { expression: process.env.EVAL, awaitPromise: true, returnByValue: true });
  // 2026-12-03 (Chris's V2 variant): a script that throws printed "{}" and its caller said only "the page did not
  // answer"; the page's own error now goes to stderr, its first line, for the caller to say
  const ex = extra.result?.exceptionDetails;
  if (ex) console.error(`[eval] failed in the page: ${String(ex.exception?.description ?? ex.text ?? "an error").split("\n")[0]}`);
  console.log(JSON.stringify(extra.result?.result?.value ?? extra.result)); await new Promise((r) => setTimeout(r, 300));
}
const capture = async (file) => { const shot = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(file, Buffer.from(shot.result.data, "base64")); console.log("saved", file); };
if (process.env.STEPS) {
  for (const step of JSON.parse(process.env.STEPS)) {
    // a step may turn the device first ("size": [w, h]): a live rotation, as the playable gets it
    if (step.size) { await send("Emulation.setDeviceMetricsOverride", { width: step.size[0], height: step.size[1], deviceScaleFactor: +dpr, mobile: true }); await new Promise((res) => setTimeout(res, 400)); }
    const r = await send("Runtime.evaluate", { expression: step.eval, awaitPromise: true, returnByValue: true, timeout: 120000 });
    console.log(step.out + ":", JSON.stringify(r.result?.result?.value ?? r.result?.exceptionDetails?.text ?? r.result));
    await new Promise((res) => setTimeout(res, 200));
    await capture(step.out);
  }
} else await capture(out);
for (const l of logs) console.log("  ", l);
ws.close(); chrome.kill();
process.exit(0);
