// chrome.mjs — the headless browser the kit's tools drive over CDP (shot, page, clip, and budget through shot). Google
// Chrome at its usual place first (what 002 and 003 measured with), then PK_CHROME, then other Chromium builds a Mac may
// have (Canary, Chromium, Edge, Brave, Playwright's Chromium). Returns null when there is none (or PK_CHROME=none); the
// caller says so.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const APPS = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
];

/** Playwright's Chromium builds (~/Library/Caches/ms-playwright/chromium-*), newest first */
function playwrightChromium() {
  const root = path.join(os.homedir(), "Library/Caches/ms-playwright");
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse().flatMap((d) => [
    path.join(root, d, "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"),
    path.join(root, d, "chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"),
    path.join(root, d, "chrome-mac/Chromium.app/Contents/MacOS/Chromium"),
  ]);
}

/** the places looked at, in order */
export const chromeCandidates = () => [APPS[0], ...(process.env.PK_CHROME ? [process.env.PK_CHROME] : []), ...APPS.slice(1), ...playwrightChromium()];

export function chromeBinary() {
  if (process.env.PK_CHROME === "none") return null; // hides every browser: the no-Chrome path, tested (Studio S2)
  return chromeCandidates().find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } }) ?? null;
}

/** the sound of the kit's headless Chrome (Ryan, 2026-11-25: too loud while people work): silent unless PK_SOUND=on, which
 * the Studio's Settings → Tools → "Sound in background tests" sets. The recordings (av-clip, play) tap the sound inside
 * the page before the speakers, so a muted Chrome still records it. */
export const soundFlags = (env = process.env) => (env.PK_SOUND === "on" ? [] : ["--mute-audio"]);

export const NO_CHROME ="no Chrome found: install Google Chrome in /Applications, or set PK_CHROME to a Chromium binary";

/** whether a process still runs: `ps` says nothing once it is gone, and "Z" while it is a zombie (exited, not yet
 * reaped by this process, which a synchronous wait cannot do: it writes nothing more either way) */
const running = (pid) => { const st = spawnSync("ps", ["-o", "stat=", "-p", String(pid)], { encoding: "utf8" }).stdout?.trim() ?? ""; return !!st && !st.startsWith("Z"); };
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** A headless Chrome closed, then its scratch folders removed (its profile first). Synchronous, so a process's "exit" and
 * signal handlers can call it too; calling it twice is harmless. Chrome is waited for until it has gone (up to 5 s after
 * SIGTERM, then SIGKILL): a profile removed while Chrome was still shutting down was written again by it, and 348 of
 * them had piled up in the temp folder by 2026-11-19 (each a whole fresh profile: Default, Local State, the caches). */
export function closeChrome(chrome, ...dirs) {
  const pid = chrome?.pid;
  if (pid && running(pid)) {
    try { chrome.kill("SIGTERM"); } catch { /* gone already */ }
    for (let t = 0; t < 100 && running(pid); t++) nap(50);
    if (running(pid)) { try { chrome.kill("SIGKILL"); } catch { /* gone already */ } for (let t = 0; t < 40 && running(pid); t++) nap(50); }
  }
  for (const d of dirs) if (d) try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* left for the next clean-up */ }
}

/** Before a capture starts: what earlier runs left when they were killed outright (SIGKILL, a timeout that kills), which
 * no exit handler sees. A headless Chrome on one of the kit's profiles (pk-chrome-prof-*, pk-cdp-*) whose run has gone
 * (its parent is launchd, pid 1) is stopped, wherever its temp folder is (the Studio's unit tests give each run its own):
 * it held the DevTools port, so the next capture said "port busy", and one from the unit tests ran for two days
 * (2026-11-19, both reproduced); its profile is removed once it has gone. Then every such folder in this temp folder that
 * no running Chrome uses and that is over a minute old is removed (the minute leaves a folder another capture has just
 * made, and not yet given to its Chrome, alone). Returns what it did. */
export function sweepChrome() {
  // macOS names the temp folder both /var/… and /private/var/… (a realpath): compared in one form, or a live Chrome's
  // profile could look unused
  const norm = (p) => p.replace(/^\/private(?=\/var\/)/, "");
  const tmp = norm(os.tmpdir()), stopped = [], removed = [], dead = new Set();
  /** the processes running on one of the kit's profiles: the browser and its helpers (--type=…) */
  const chromes = () => (spawnSync("ps", ["-axo", "pid=,ppid=,command="], { encoding: "utf8" }).stdout ?? "").split("\n").map((l) => {
    const m = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l), prof = m && /--user-data-dir=(\S*\/(?:pk-chrome-prof|pk-cdp)-\w+)/.exec(m[3]);
    return prof ? { pid: Number(m[1]), ppid: Number(m[2]), prof: norm(prof[1]), helper: /\s--type=/.test(m[3]) } : null;
  }).filter(Boolean);
  for (const b of chromes().filter((x) => !x.helper && x.ppid === 1)) {
    try { process.kill(b.pid, "SIGTERM"); } catch { continue; }
    for (let t = 0; t < 100 && running(b.pid); t++) nap(50);
    if (running(b.pid)) try { process.kill(b.pid, "SIGKILL"); } catch { /* gone */ }
    for (let t = 0; t < 40 && running(b.pid); t++) nap(50);
    stopped.push(b.pid); dead.add(b.prof);
  }
  // its helpers go a moment after it: its profile is waited for (up to 2 s), then removed whatever its age
  let inUse = new Set(chromes().map((x) => x.prof));
  for (let t = 0; t < 40 && [...dead].some((d) => inUse.has(d)); t++) { nap(50); inUse = new Set(chromes().map((x) => x.prof)); }
  for (const d of dead) if (!inUse.has(d)) try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); removed.push(path.basename(d)); } catch { /* the next sweep */ }
  let names = [];
  try { names = fs.readdirSync(tmp).filter((n) => /^pk-chrome-prof(-\w+)?$|^pk-cdp-\w+$/.test(n)); } catch { return { stopped, removed }; }
  for (const n of names) {
    const d = path.join(tmp, n);
    if (inUse.has(d)) continue;
    if (dead.has(d)) continue; // removed above
    try { if (Date.now() - fs.statSync(d).mtimeMs < 60_000) continue; fs.rmSync(d, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); removed.push(n); } catch { /* the next sweep */ }
  }
  return { stopped, removed };
}
