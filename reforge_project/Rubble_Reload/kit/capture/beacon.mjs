// beacon.mjs — measure a packed build in any phone browser, no inspector needed (iOS Chrome / in-app web views on
// iOS < 16.4 cannot be inspected). Serves a copy of <index.html> on the LAN with capture/recorder.js and the given
// scripts injected (the shipped file is untouched); the page sends its lines and its result back here.
// usage: node beacon.mjs <index.html> <out.json> <script.js>... [--port 4180] [--pre <probe.js>]
//   --pre: a function called at once, before the game's code runs (e.g. a probe that wraps WebGL calls).
//   Each script but the last is exposed as window.__pkSrc["<file name>"] (an expression, e.g. a project's bot); the
//   last is the driver: an expression evaluated to a function and called once `pk` exists, after the recorder started.
//   In the page: __pkLog(...parts) prints a line here, __pkDone(result) saves <out.json> and ends the server.
//   Console lines that start with "[" (the game's and the bot's) and errors are forwarded too. Open the printed address on the phone.
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
const args = process.argv.slice(2);
const pi = args.indexOf("--port"); const port = pi >= 0 ? +args.splice(pi, 2)[1] : 4180;
const pre = args.indexOf("--pre") >= 0 ? args.splice(args.indexOf("--pre"), 2)[1] : null;
const [html, out, ...scripts] = args;
if (!html || !out || !scripts.length) { console.error("usage: node beacon.mjs <index.html> <out.json> <script.js>... [--port 4180]"); process.exit(2); }
const strip = (f) => fs.readFileSync(f, "utf8").replace(/^\/\/.*$/gm, "").trim().replace(/;$/, "");
const rec = strip(new URL("./recorder.js", import.meta.url));
const libs = scripts.slice(0, -1).map((f) => `window.__pkSrc[${JSON.stringify(path.basename(f))}] = (${strip(f)});`).join("\n");
const boot = `<script>(() => {
  // messages travel in the URL, in order, 1500 characters a request: a test phone's Safari with all experimental WebKit
  // features on stripped every request body (iPhone XS, 2026-10-21: content-length 0 for fetch, text and sendBeacon
  // alike), never the query
  let seq = 0, chain = Promise.resolve();
  const post = (p, b) => { const s = typeof b === "string" ? b : JSON.stringify(b), id = ++seq, n = Math.max(1, Math.ceil(s.length / 1500));
    for (let i = 0; i < n; i++) { const m = encodeURIComponent(s.slice(i * 1500, (i + 1) * 1500)); chain = chain.then(() => fetch(\`\${p}?id=\${id}&i=\${i}&n=\${n}&m=\${m}\`, { cache: "no-store" }).catch(() => {})); } };
  window.__pkLog = (...a) => post("/log", a.map((x) => typeof x === "string" ? x : JSON.stringify(x)).join(" "));
  window.__pkDone = (r) => post("/done", r ?? {});
  const log = console.log, err = console.error;
  console.log = (...a) => { if (typeof a[0] === "string" && a[0].startsWith("[")) __pkLog(...a); log(...a); };
  // errors and warnings go out synchronously, so the lines before a crash still arrive (a shader that failed on an iPhone
  // printed its first line and the page died before the rest left)
  const now = (tag, a) => { const s = tag + " " + a.map(String).join(" "); for (let i = 0; i < s.length; i += 1500) { try { const x = new XMLHttpRequest(); x.open("GET", \`/log?id=s\${++seq}&i=0&n=1&m=\${encodeURIComponent(s.slice(i, i + 1500))}\`, false); x.send(); } catch {} } };
  const warn = console.warn;
  console.error = (...a) => { now("ERROR", a); err(...a); };
  console.warn = (...a) => { now("WARN", a); warn(...a); };
  addEventListener("error", (e) => __pkLog("EXC", e.message, (e.filename || "").slice(-30) + ":" + e.lineno));
  window.__pkSrc = {};
  ${pre ? `(${strip(pre)})();` : ""}
  ${libs}
  const go = () => { if (!window.pk) return setTimeout(go, 100); __pkLog("[beacon] pk ready after", Math.round(performance.now()), "ms;", ${rec}); (${strip(scripts.at(-1))})(); };
  __pkLog("[beacon] page loaded:", navigator.userAgent, innerWidth + "x" + innerHeight + "@" + devicePixelRatio);
  go();
})();</script>`.replace(/<\/script>(?!$)/g, "<\\/script>");
// before the page's first script: a packed build's loader runs in <head>, and a --pre probe must come first
const page = (() => { const s = fs.readFileSync(html, "utf8"); const i = s.indexOf("<script"); return i >= 0 ? s.slice(0, i) + boot + s.slice(i) : boot + s; })();
const lan = Object.values(os.networkInterfaces()).flat().find((a) => a.family === "IPv4" && !a.internal)?.address ?? "localhost";
const msgs = {}; const t0 = Date.now(); const ts = () => `${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s`;
http.createServer((req, res) => {
  if (req.method === "GET" && (req.url === "/" || req.url.startsWith("/?"))) { res.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" }); res.end(page); console.log(ts(), "served to", req.headers["user-agent"]?.match(/\((.*?)\)/)?.[1] ?? "?"); return; }
  res.writeHead(204); res.end();
  const u = new URL(req.url, "http://x"), id = u.searchParams.get("id");
  if (!id || !["/log", "/done"].includes(u.pathname)) return;
  const parts = (msgs[id] ??= []); parts[+u.searchParams.get("i")] = u.searchParams.get("m");
  if (parts.filter((x) => x != null).length < +u.searchParams.get("n")) return;
  const b = parts.join(""); delete msgs[id];
  if (u.pathname === "/log") console.log(ts(), b);
  else { fs.writeFileSync(out, JSON.stringify(JSON.parse(b), null, 1)); console.log(ts(), "[beacon] saved", out); process.exit(0); }
}).listen(port, "0.0.0.0", () => console.log(`[beacon] open http://${lan}:${port}/ on the phone (Wi-Fi); waiting`));
