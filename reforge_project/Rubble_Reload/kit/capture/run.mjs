// run.mjs — a whole bot run with frame stats per game phase (a new sample at every phase change, the first `--idle` s
// before the bot starts as its own sample), on the iPhone (Safari over USB) or desktop Chrome. Generalised from 009's
// tools/ios-run.mjs (M7: the XS runs that measured every step of the game).
// usage: node run.mjs <url | - (the page already open, iPhone)> --bot bot.js [--bot-args '["won",300,"guided",90]']
//                     [--phase "pk.game.step"] [--idle 10] [--limit 330] [--ios] [--size 590x1034] [--out result.json]
//   bot.js: an expression that evaluates to an async function taking --bot-args and resolving when it ends (009's
//   tools/autoplay.js is one); --phase: an expression naming the current phase (the step), sampled every 100 ms.
// The phone stays awake by itself only while touched: Auto-Lock off for a run. Results also go to --out as JSON.
import fs from "node:fs";
import { openPage, recorder, args } from "./page.mjs";

const { pos: [url], opt } = args();
if (!url || !opt.bot) { console.error("usage: node run.mjs <url|-> --bot bot.js [--bot-args json] [--phase expr] [--idle 10] [--limit 330] [--ios] [--size WxH] [--out f.json]"); process.exit(2); }
const bot = fs.readFileSync(opt.bot, "utf8").replace(/^\s*\/\/.*$/gm, "").trim().replace(/;$/, "");
const botArgs = JSON.parse(opt["bot-args"] ?? "[]").map((a) => JSON.stringify(a)).join(", ");
const phase = opt.phase ?? "(window.pk && pk.game && pk.game.step) || 'play'";
const idle = +(opt.idle ?? 10), limit = +(opt.limit ?? 330);
const size = String(opt.size ?? "590x1034").split("x").map(Number);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = await openPage({ target: opt.ios ? "ios" : "chrome", size });
if (url !== "-") {
  const u = url + (url.includes("?") ? "&" : "?") + "_run=" + Date.now();
  if (opt.ios) await page.nav("about:blank", 300);
  await page.nav(u, 300);
  await page.waitFor(`location.href.includes(${JSON.stringify(u.split("?")[1])}) && !!window.pk`, 240000);
}
await page.eval(`(() => { ${recorder()}; return "recording"; })()`);
await page.eval(`(() => {
  const ph = (window.__pkPhases = []); let cur = "idle", t = performance.now();
  const cut = (next) => { const now = performance.now(); ph.push({ phase: cur, sec: +((now - t) / 1000).toFixed(1), ...window.__pkRec.read() }); window.__pkRec.reset(); cur = next; t = now; };
  setTimeout(() => {
    cut(String(${phase}));
    const iv = setInterval(() => { const p = String(${phase}); if (p !== cur) cut(p); }, 100);
    (${bot})(${botArgs}).then((r) => { clearInterval(iv); cut("end"); window.__pkBotResult = r; }, (e) => { clearInterval(iv); cut("end"); window.__pkBotResult = "error: " + e; });
  }, ${idle * 1000});
  return "armed";
})()`);
const t0 = Date.now(); let seen = 0, res = null;
while (!res && Date.now() - t0 < (limit + idle + 30) * 1000) {
  await sleep(10000);
  let s;
  try { s = await page.eval(`JSON.stringify({ phases: window.__pkPhases.slice(${seen}), res: window.__pkBotResult ?? null, hidden: document.hidden })`); } catch (e) { console.log(`[run] the page does not answer (${e.message.slice(0, 80)})`); continue; }
  for (const p of s.phases) console.log(`[run] ${String(p.phase).padEnd(10)} ${String(p.sec).padStart(6)} s  frame avg ${p.frame.avg} p95 ${p.frame.p95} max ${p.frame.max} >33 ${p.frame.over33}%${p.cpu ? `  cpu ${p.cpu.avg}` : ""}`);
  seen += s.phases.length; res = s.res;
  if (s.hidden) console.log("[run] PAGE HIDDEN (the phone locked or another app?)");
}
const all = await page.eval(`JSON.stringify({ phases: window.__pkPhases, bot: window.__pkBotResult ?? null, firstFrame: performance.getEntriesByName("pk-first-frame").map((e) => Math.round(e.startTime)) })`);
const play = all.phases.filter((p) => !["idle", "end"].includes(p.phase) && p.frame.n);
const n = play.reduce((a, p) => a + p.frame.n, 0);
if (n) { const avg = play.reduce((a, p) => a + p.frame.avg * p.frame.n, 0) / n; console.log(`[run] in play: ${avg.toFixed(1)} ms average (≈ ${Math.round(1000 / avg)} fps), ${(play.reduce((a, p) => a + p.frame.over33 * p.frame.n, 0) / n).toFixed(1)} % of frames over 33 ms`); }
console.log("[run] bot:", typeof all.bot === "string" ? all.bot.slice(0, 300) : all.bot);
await page.eval("window.__pkRec && window.__pkRec.stop()").catch(() => {});
if (opt.out) fs.writeFileSync(opt.out, JSON.stringify(all, null, 1));
await page.close();
process.exit(0);
