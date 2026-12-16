// startup.mjs — the first seconds of a playable, on cold loads: when the first frame comes after the file has arrived,
// and every frame over 80 ms after it (a freeze where the player's first touch lands), optionally with the Babylon
// calls behind each long render (--profile: shader programs, materials, shadow map). Lifted from 009 M7b (Q-003-23:
// an unfinished first frame and a 2.16 s freeze on the iPhone XS, invisible on desktop).
// usage: node startup.mjs <url> [--ios] [--loads 3] [--mark pk-first-frame] [--watch 20] [--profile] [--size 590x1034]
//                              [--out result.json]
// The page needs the kit's test handle (window.pk) and a performance mark on its first frame (the project's main loop).
// Each load is cold: a fresh Chrome profile, or on the iPhone a new URL after about:blank.
import fs from "node:fs";
import { openPage, snippet, args } from "./page.mjs";

const { pos: [url], opt } = args();
if (!url) { console.error("usage: node startup.mjs <url> [--ios] [--loads 3] [--mark pk-first-frame] [--watch 20] [--profile] [--size WxH] [--out f.json]"); process.exit(2); }
const loads = +(opt.loads ?? 3), mark = opt.mark ?? "pk-first-frame", watch = +(opt.watch ?? 20);
const size = String(opt.size ?? "590x1034").split("x").map(Number);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const ios = opt.ios ? await openPage({ target: "ios" }) : null;
for (let i = 1; i <= loads; i++) {
  const page = ios ?? (await openPage({ size }));
  const u = url + (url.includes("?") ? "&" : "?") + "_load=" + Date.now();
  if (ios) await page.nav("about:blank", 300);
  await page.nav(u, 100);
  // install as soon as the handle exists: the watcher counts from the first-frame mark, so a late install misses early frames
  await page.waitFor(`location.href.includes(${JSON.stringify(u.split("?")[1])}) && !!window.pk`, 240000, 50);
  await page.eval(`(() => { ${opt.profile ? snippet("profile", 25) + ";" : ""} return ${snippet("longframes", mark, watch, 80)}; })()`);
  await sleep(watch * 1000 + 500);
  const r = await page.eval(`JSON.stringify({ resp: Math.round(performance.getEntriesByType("navigation")[0].responseEnd), ff: Math.round((performance.getEntriesByName(${JSON.stringify(mark)})[0] || { startTime: -1 }).startTime), long: window.__pkLong, prof: window.__pkProf || null })`);
  const ffAfterFile = r.ff >= 0 ? +((r.ff - r.resp) / 1000).toFixed(2) : null;
  const fr = r.long?.frames ?? [];
  const row = { load: i, fileArrivedS: +(r.resp / 1000).toFixed(2), firstFrameAfterFileS: ffAfterFile, watchFromS: r.long?.from, longFrames: fr.length, longestMs: Math.max(0, ...fr.map((x) => x[1])), longSumMs: fr.reduce((a, x) => a + x[1], 0), lastLongS: fr.length ? fr[fr.length - 1][0] : null, frames: fr };
  if (r.prof) {
    const ff = r.ff / 1000, renders = r.prof.filter((x) => x[0] === "scene.render" && x[1] > 100);
    row.slowRenders = renders.map(([, ms, t]) => ({ atS: +(t - ff).toFixed(2), ms, compiles: r.prof.filter((x) => x[0] !== "scene.render" && x[2] >= t && x[2] <= t + ms / 1000 && /isReady|forceCompilation/.test(x[0])).map((x) => `${x[3]} ${x[1]}ms`) }));
    row.programs = r.prof.filter((x) => x[0] === "engine._createShaderProgram").length;
  }
  results.push(row);
  console.log(`[startup] load ${i}: first frame ${ffAfterFile ?? "?"} s after the file (${row.fileArrivedS} s to arrive); ${row.longFrames} frames over 80 ms in ${watch} s, longest ${row.longestMs} ms, ${row.longSumMs} ms in all, the last at +${row.lastLongS ?? "-"} s${row.watchFromS > 0.5 ? ` (watching from +${row.watchFromS} s only)` : ""}`);
  for (const s of row.slowRenders ?? []) console.log(`   render at +${s.atS} s took ${s.ms} ms: ${s.compiles.join(", ")}`);
  if (!ios) await page.close();
  else await page.nav("about:blank", 300);
  await sleep(2000);
}
if (opt.out) fs.writeFileSync(opt.out, JSON.stringify(results, null, 1));
process.exit(0);
