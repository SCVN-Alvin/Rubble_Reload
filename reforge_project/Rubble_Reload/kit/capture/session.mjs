// session.mjs — a long session's scene counts (G-9: they must follow what is alive, not the time played): meshes,
// materials, textures, animation groups, skeletons, particle systems and geometries sampled in the page every `--every`
// s for `--minutes`, optionally while a bot plays (and after it, the game left running behind its end card). Reports
// errors and whether the page reloaded. Lifted from 009 M7b (7.5 min on the iPhone XS: level after the item pool's cap).
// usage: node session.mjs <url> [--minutes 7] [--every 10] [--bot bot.js --bot-args json] [--ios] [--size WxH]
//                              [--out result.json]
import fs from "node:fs";
import { openPage, snippet, args } from "./page.mjs";

const { pos: [url], opt } = args();
if (!url) { console.error("usage: node session.mjs <url> [--minutes 7] [--every 10] [--bot bot.js --bot-args json] [--ios] [--size WxH] [--out f.json]"); process.exit(2); }
const minutes = +(opt.minutes ?? 7), every = +(opt.every ?? 10);
const size = String(opt.size ?? "590x1034").split("x").map(Number);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = await openPage({ target: opt.ios ? "ios" : "chrome", size });
const u = url + (url.includes("?") ? "&" : "?") + "_session=" + Date.now();
if (opt.ios) await page.nav("about:blank", 300);
await page.nav(u, 300);
await page.waitFor(`location.href.includes(${JSON.stringify(u.split("?")[1])}) && !!window.pk`, 240000);
const bot = opt.bot ? fs.readFileSync(opt.bot, "utf8").replace(/^\s*\/\/.*$/gm, "").trim().replace(/;$/, "") : null;
const botArgs = JSON.parse(opt["bot-args"] ?? "[]").map((a) => JSON.stringify(a)).join(", ");
await page.eval(`(() => {
  const counts = ${snippet("counts")};
  window.__pkSession = { origin: performance.timeOrigin, errors: 0, samples: [], bot: null };
  window.addEventListener("error", () => window.__pkSession.errors++);
  const sample = () => window.__pkSession.samples.push(JSON.parse(counts()));
  sample(); setInterval(sample, ${every * 1000});
  ${bot ? `(${bot})(${botArgs}).then((r) => { window.__pkSession.bot = typeof r === "string" ? r.slice(0, 300) : r; });` : ""}
  return "session on";
})()`);
const origin = await page.eval("performance.timeOrigin");
const end = Date.now() + minutes * 60000; let last = 0;
while (Date.now() < end) {
  await sleep(30000);
  let s;
  try { s = await page.eval(`JSON.stringify({ origin: performance.timeOrigin, n: window.__pkSession ? window.__pkSession.samples.length : -1, last: window.__pkSession ? window.__pkSession.samples[window.__pkSession.samples.length - 1] : null, errors: window.__pkSession ? window.__pkSession.errors : null })`); } catch { console.log("[session] the page does not answer"); continue; }
  if (s.origin !== origin || s.n < 0) { console.log("[session] THE PAGE RELOADED"); break; }
  if (s.n !== last) { last = s.n; const l = s.last; console.log(`[session] ${l.t} s: meshes ${l.meshes}, materials ${l.materials}, textures ${l.textures}, groups ${l.groups}, skeletons ${l.skeletons}, geometries ${l.geometries}; errors ${s.errors}`); }
}
const all = await page.eval("JSON.stringify(window.__pkSession)");
if (all?.samples?.length) {
  const tail = all.samples.slice(-Math.max(3, Math.round(all.samples.length / 4)));
  const span = (k) => `${Math.min(...tail.map((x) => x[k]))}–${Math.max(...tail.map((x) => x[k]))}`;
  console.log(`[session] last quarter: meshes ${span("meshes")}, textures ${span("textures")}, groups ${span("groups")}, skeletons ${span("skeletons")}, materials ${span("materials")}, geometries ${span("geometries")}; errors ${all.errors}; bot ${JSON.stringify(all.bot)?.slice(0, 120)}`);
}
if (opt.out) fs.writeFileSync(opt.out, JSON.stringify(all, null, 1));
await page.close();
process.exit(0);
