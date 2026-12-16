// page.mjs — one page to drive, the same way on a desktop browser or a USB-connected iPhone, for the kit's measurement
// tools (startup, ab-probe, session, run, freeze). Lifted from 009 M7's device checks (2026-10-21).
//   chrome: headless Chrome over CDP at an exact viewport (as shot.mjs launches it), kept open for a whole session
//   ios:    the iPhone's Safari through capture/ios.mjs (Web Inspector over USB); every call is a separate ios.mjs run,
//           its JavaScript passed as an argument without a shell between (a shell's quoting broke two scripts in M7)
// The page side is the kit's test handle `window.pk` (src/systems/testhandle.ts): scene, engine, camera, frames(), and
// whatever the project adds. Usage: const p = await openPage({ target: "chrome", size: [590, 1034] }); await p.nav(url);
// await p.waitFor("!!window.pk"); const v = await p.eval("pk.frames()"); await p.close();
import { spawn, execFileSync } from "node:child_process";
import { chromeBinary, soundFlags, closeChrome, NO_CHROME, sweepChrome } from "./chrome.mjs";
const noChrome = () => { throw new Error(NO_CHROME); };
import fs from "node:fs";
import os from "node:os";

const HERE = (import.meta.dirname + "/");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** `target`: "chrome" (default) or "ios"; `size`: CSS viewport for chrome; `dpr` 2; `port` PK_CDP_PORT or 9333 (one port per capture running at once: every tool on this page reaches it, unity-map and camera-sweep included; found 2026-11-06 when unity-map opened 9333 under a study on another port) */
export async function openPage({ target = "chrome", size = [590, 1034], dpr = 2, port = Number(process.env.PK_CDP_PORT) || 9333 } = {}) {
  return target === "ios" ? iosPage() : chromePage(size, dpr, port);
}

function iosPage() {
  const run = (...a) => execFileSync("node", [HERE + "ios.mjs", ...a], { encoding: "utf8", timeout: 120000 }).trim();
  const page = {
    target: "ios",
    async nav(url, waitMs = 300) { run("nav", url, String(waitMs)); },
    /** evaluate an expression in the page; the value comes back JSON-parsed when it is JSON text */
    async eval(js) {
      let out;
      try { out = run("eval", js); } catch (e) { throw new Error("ios eval failed: " + String(e.stdout || e.message).slice(0, 300)); }
      if (out.startsWith('{"type":"object"') && out.includes('"subtype":"error"')) throw new Error("page error: " + out.slice(0, 300));
      try { return JSON.parse(out); } catch { return out; }
    },
    async waitFor(expr, timeoutMs = 180000, everyMs = 300) { return waitFor(page, expr, timeoutMs, everyMs); },
    async close() {},
  };
  return page;
}

async function chromePage(size, dpr, port) {
  sweepChrome(); // what killed runs left: an orphan Chrome on the port, profiles no Chrome uses
  if (await fetch(`http://localhost:${port}/json/version`).then(() => true, () => false)) throw new Error(`port ${port} is busy (another capture is running)`);
  const prof = fs.mkdtempSync(`${os.tmpdir()}/pk-chrome-prof-`);
  const chrome = spawn(chromeBinary() ?? noChrome(), ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, "--use-angle=metal", "--hide-scrollbars", "--no-first-run", ...soundFlags(), "about:blank"], { stdio: "ignore" });
  const cleanup = () => closeChrome(chrome, prof);
  process.on("exit", cleanup);
  // a capture stopped by a signal (a command that timed out, Stop) closes its Chrome too: a headless Chrome left on the port
  // blocked every later capture (S4 walk-through: an orphan from an interrupted clip failed the next play-check)
  for (const s of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(s, () => { cleanup(); process.exit(130); });
  let ver;
  for (let i = 0; i < 50 && !ver; i++) { try { ver = await (await fetch(`http://localhost:${port}/json/version`)).json(); } catch { await sleep(200); } }
  if (!ver) { cleanup(); throw new Error("Chrome did not start within 10 s"); }
  const list = await (await fetch(`http://localhost:${port}/json/list`)).json();
  const ws = new WebSocket(list.find((t) => t.type === "page").webSocketDebuggerUrl);
  let id = 0; const pend = new Map(); const logs = [], errors = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) { pend.get(d.id)?.(d); pend.delete(d.id); }
    if (d.method === "Runtime.consoleAPICalled") {
      const line = d.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 300);
      logs.push(line);
      if (d.params.type === "error") errors.push(line);
    }
    // "Leave site?" and friends: nobody is at the keyboard, so the page is let go. Without this a navigation away from
    // a page with unsaved work never answers and the capture hangs for good (Tyler, 2026-11-19: edit-check's run stopped
    // at its time limit when a test navigated after moving something).
    if (d.method === "Page.javascriptDialogOpening") {
      logs.push(`[dialog] ${d.params.type}: ${String(d.params.message ?? "").slice(0, 120)}`);
      send("Page.handleJavaScriptDialog", { accept: true });
    }
    // an uncaught error or a rejected promise in the page (edit-check counts them)
    if (d.method === "Runtime.exceptionThrown") { const x = d.params.exceptionDetails; errors.push(String(x.exception?.description ?? x.text ?? "exception").slice(0, 300)); }
  };
  await new Promise((r) => (ws.onopen = r));
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send("Runtime.enable"); await send("Page.enable");
  const setSize = (w, h) => send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dpr, mobile: true });
  await setSize(size[0], size[1]);
  const page = {
    target: "chrome", logs, errors,
    async nav(url, waitMs = 300) { await send("Page.navigate", { url }); await sleep(waitMs); },
    async eval(js) {
      const r = await send("Runtime.evaluate", { expression: js, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error("page error: " + JSON.stringify(r.result.exceptionDetails).slice(0, 300));
      // (the protocol's own refusal: the page reloaded under it, a value that cannot come back as JSON)
      if (r.error) throw new Error("eval failed: " + String(r.error.message ?? JSON.stringify(r.error)).slice(0, 300));
      const v = r.result?.result?.value;
      if (typeof v === "string") { try { return JSON.parse(v); } catch { return v; } }
      return v;
    },
    async waitFor(expr, timeoutMs = 180000, everyMs = 100) { return waitFor(page, expr, timeoutMs, everyMs); },
    /** a screenshot of the viewport (WebP or JPEG when the file is named so, else PNG) */
    async shot(file) { const format = /\.webp$/i.test(file) ? "webp" : /\.jpe?g$/i.test(file) ? "jpeg" : "png"; const s = await send("Page.captureScreenshot", { format, ...(format === "png" ? {} : { quality: 88 }) }); fs.writeFileSync(file, Buffer.from(s.result.data, "base64")); },
    /** a part of the page as a picture (CSS px clip; `scale` its pixels per CSS px), the page's own backdrop see-through
     * when `transparent`: an element drawn by CSS or SVG made a picture (ui-to-canvas.mjs); chrome only. Its bytes */
    async shotClip(clip, { format = "webp", quality = 92, scale = 2, transparent = true } = {}) {
      if (transparent) await send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
      try {
        const s = await send("Page.captureScreenshot", { format, ...(format === "png" ? {} : { quality }), clip: { x: clip[0], y: clip[1], width: clip[2], height: clip[3], scale }, captureBeyondViewport: false });
        return Buffer.from(s.result.data, "base64");
      } finally { if (transparent) await send("Emulation.setDefaultBackgroundColorOverride", {}); }
    },
    /** a live rotation: a new viewport size */
    async resize(w, h) { await setSize(w, h); await sleep(300); },
    async throttle(rate) { await send("Emulation.setCPUThrottlingRate", { rate }); },
    /** move the mouse to a CSS point, as the browser's own input (hover states and tooltips see it); chrome only */
    async mouse(x, y) { await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }); },
    /** a real click at (x, y) (CSS pixels): the browser counts it as the user's, which a script's click() is not (a sound's
     * play() needs one: the edit mode's Audio Source preview) */
    async click(x, y) { for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }); },
    /** a real drag from (x0, y0) to (x1, y1) in CSS pixels, as the browser's own input: the only kind Babylon's gizmos
     * take, because a script-made PointerEvent has no pointer behind it and setPointerCapture refuses it */
    async drag(x0, y0, x1, y1, steps = 12, holdMs = 60) {
      // the move first, and a moment for the page to notice it: a handle under the mouse lights up in the render loop,
      // and a press that arrives in the same millisecond is taken as a press on nothing
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x0, y: y0 });
      await sleep(holdMs * 4);
      await send("Input.dispatchMouseEvent", { type: "mousePressed", x: x0, y: y0, button: "left", buttons: 1, clickCount: 1 });
      await sleep(holdMs);
      for (let i = 1; i <= steps; i++) {
        await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x0 + ((x1 - x0) * i) / steps, y: y0 + ((y1 - y0) * i) / steps, button: "left", buttons: 1 });
        await sleep(16);
      }
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x1, y: y1, button: "left", buttons: 0, clickCount: 1 });
      await sleep(holdMs);
    },
    async close() { ws.close(); cleanup(); },
  };
  return page;
}

async function waitFor(page, expr, timeoutMs, everyMs) {
  const t = Date.now();
  for (;;) {
    let v = null;
    try { v = await page.eval(`String(!!(${expr}))`); } catch { /* the page may be between documents */ }
    if (v === true || v === "true") return true;
    if (Date.now() - t > timeoutMs) throw new Error(`timed out after ${timeoutMs / 1000} s waiting for ${expr}`);
    await sleep(everyMs);
  }
}

/** the kit's in-page snippets (capture/inject/*.js), as an expression to evaluate */
export function snippet(name, ...args) {
  const src = fs.readFileSync(HERE + "inject/" + name + ".js", "utf8").replace(/^\s*\/\/.*$/gm, "").trim().replace(/;$/, "");
  return args.length ? `(${src})(${args.map((a) => JSON.stringify(a)).join(", ")})` : src;
}

/** the frame-time recorder (capture/recorder.js), started in the page */
export function recorder() { return fs.readFileSync(HERE + "recorder.js", "utf8").replace(/^\/\/.*$/gm, ""); }

/** --key value / --flag arguments after the positional ones */
export function args(argv = process.argv.slice(2)) {
  const pos = [], opt = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) { const k = argv[i].slice(2); const n = argv[i + 1]; if (n === undefined || n.startsWith("--")) opt[k] = true; else { opt[k] = n; i++; } }
    else pos.push(argv[i]);
  }
  return { pos, opt };
}
