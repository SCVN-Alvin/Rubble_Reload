// ab-probe.mjs — compare settings on one staged scene by switching between them in turns (A, B, A, B …), so a phone
// warming up or a fight filling up weighs on every option alike. Lifted from 009 M7a (Q-003-21: the shadow map every
// frame vs half rate vs planar shadows on the iPhone XS; three rounds settled what single runs had blurred).
// usage: node ab-probe.mjs <url> --modes modes.json [--setup "js"] [--rounds 3] [--settle 1.5] [--sample 5] [--ios]
//                              [--size 590x1034] [--out result.json]
//   modes.json: { "name": "js that switches the page to it", ... } (the order is the order of each round)
//   --setup: js run once in the page after it loads (stage the state to measure, e.g. a full fight)
// Frame stats come from the kit's recorder (capture/recorder.js): average, p95, share of frames over 33 ms, CPU time.
import fs from "node:fs";
import { openPage, recorder, args } from "./page.mjs";

const { pos: [url], opt } = args();
if (!url || !opt.modes) { console.error("usage: node ab-probe.mjs <url> --modes modes.json [--setup js] [--rounds 3] [--settle 1.5] [--sample 5] [--ios] [--size WxH] [--out f.json]"); process.exit(2); }
const modes = JSON.parse(fs.readFileSync(opt.modes, "utf8"));
const rounds = +(opt.rounds ?? 3), settle = +(opt.settle ?? 1.5), sample = +(opt.sample ?? 5);
const size = String(opt.size ?? "590x1034").split("x").map(Number);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = await openPage({ target: opt.ios ? "ios" : "chrome", size });
const u = url + (url.includes("?") ? "&" : "?") + "_ab=" + Date.now();
if (opt.ios) await page.nav("about:blank", 300);
await page.nav(u, 300);
await page.waitFor(`location.href.includes(${JSON.stringify(u.split("?")[1])}) && !!window.pk`);
await sleep(3000); // past the first frame's work
if (opt.setup) await page.eval(`(async () => { ${opt.setup}; return "staged"; })()`);
await page.eval(`(() => { ${recorder()}; return "recording"; })()`);
const out = [];
for (let r = 1; r <= rounds; r++) for (const [name, js] of Object.entries(modes)) {
  await page.eval(`(async () => { ${js}; return "ok"; })()`);
  await sleep(settle * 1000);
  await page.eval("window.__pkRec.reset()");
  await sleep(sample * 1000);
  const s = await page.eval("JSON.stringify(window.__pkRec.read())");
  out.push({ round: r, mode: name, avg: s.frame.avg, p95: s.frame.p95, over33: s.frame.over33, cpu: s.cpu?.avg ?? null });
  console.log(`[ab] round ${r} ${name.padEnd(10)} ${String(s.frame.avg).padStart(6)} ms  p95 ${s.frame.p95}  >33 ms ${s.frame.over33}%${s.cpu ? `  cpu ${s.cpu.avg}` : ""}`);
}
await page.eval("window.__pkRec && window.__pkRec.stop()").catch(() => {});
const by = {};
for (const o of out) (by[o.mode] ??= []).push(o.avg);
for (const [m, v] of Object.entries(by)) console.log(`[ab] ${m.padEnd(10)} ${v.map((x) => x.toFixed(1)).join(" / ")} ms (mean ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)})`);
if (opt.out) fs.writeFileSync(opt.out, JSON.stringify(out, null, 1));
await page.close();
process.exit(0);
