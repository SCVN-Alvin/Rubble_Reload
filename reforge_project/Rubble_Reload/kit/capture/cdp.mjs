// cdp.mjs — headless Chrome over CDP for the kit's checks (S8): one Chrome, fresh pages on demand, each page's send(),
// events by method and evaluate(). The launch clip.mjs and shot.mjs use (--use-angle=metal, no first run). Exits the
// process with 6 and a message when no Chrome is found, as the other capture tools do.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromeBinary, soundFlags, closeChrome, NO_CHROME, sweepChrome } from "./chrome.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launchChrome(tool = "kit") {
  const bin = chromeBinary();
  if (!bin) { console.error(`${tool}: ${NO_CHROME}`); process.exit(6); }
  sweepChrome(); // what killed runs left: an orphan Chrome, profiles no Chrome uses (chrome.mjs)
  // its own profile, removed when it closes (2026-11-10: 754 had piled up in the temp folder, one per check)
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "pk-cdp-"));
  // port 0: Chrome takes a free port and writes it to the profile's DevToolsActivePort (D-217's review: three Chromes at
  // once for the rules, beside the AI's own, could draw the same random port and one would fail to start)
  const chrome = spawn(bin, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--use-angle=metal", "--hide-scrollbars", "--no-first-run", ...soundFlags(), "--autoplay-policy=no-user-gesture-required", "about:blank"], { stdio: "ignore" });
  const exited = new Promise((r) => chrome.once("exit", r));
  const kill = () => { try { chrome.kill(); } catch { /* gone */ } };
  /** stops Chrome and removes its profile once it has exited (at most 5 s) */
  const close = async () => { kill(); await Promise.race([exited, sleep(5000)]); closeChrome(chrome, profile); };
  // a process that ends without close(), or is stopped: Chrome waited for before its profile goes (chrome.mjs; it wrote
  // the profile again when removed at once, 2026-11-19)
  process.on("exit", () => closeChrome(chrome, profile));
  for (const s of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(s, () => { closeChrome(chrome, profile); process.exit(130); });
  let port = 0;
  for (let i = 0; i < 75 && !port; i++) { try { port = Number(fs.readFileSync(path.join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]) || 0; } catch { /* not yet */ } if (!port) await sleep(200); }
  if (!port) { await close(); throw new Error(`${tool}: Chrome did not start (no DevToolsActivePort in its profile after 15 s)`); }
  for (let i = 0; i < 75; i++) { try { await (await fetch(`http://localhost:${port}/json/version`)).json(); break; } catch { await sleep(200); } }
  /** a fresh page: send(method, params), listen(method, f), evaluate(expression) → its value, close() */
  const page = async () => {
    const t = await (await fetch(`http://localhost:${port}/json/new?about:blank`, { method: "PUT" })).json();
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    let id = 0; const pend = new Map(), on = new Map();
    ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { pend.get(d.id)?.(d); pend.delete(d.id); } else for (const f of on.get(d.method) ?? []) f(d.params); };
    await new Promise((r) => (ws.onopen = r));
    const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const listen = (method, f) => on.set(method, [...(on.get(method) ?? []), f]);
    const evaluate = async (expression) => {
      const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, timeout: 60000 });
      if (r.result?.exceptionDetails) throw new Error(String(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text).split("\n")[0]);
      return r.result?.result?.value;
    };
    return { send, listen, evaluate, close: async () => { await send("Page.close").catch(() => {}); ws.close(); } };
  };
  return { page, close, profile };
}

/** waits until the kit's test handle has drawn more than 10 frames; the time to the first frame in ms, or null */
export async function waitForGame(p, seconds = 30) {
  const t0 = Date.now(); let first = null;
  for (let t = 0; t < seconds * 1000; t += 100) {
    const f = await p.evaluate("(window.pk && typeof pk.frames === 'function') ? pk.frames() : -1").catch(() => -1);
    if (f > 0 && first === null) first = Date.now() - t0;
    if (f > 10) return first;
    await sleep(100);
  }
  return first;
}
