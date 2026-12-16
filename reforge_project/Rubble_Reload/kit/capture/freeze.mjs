// freeze.mjs — the same game state rendered to the pixel, for before / after comparisons (capture/imgdiff.py): the page
// loads, an optional --setup stages a state, then the render loop stops and the game steps a fixed number of frames with
// a seeded random and every clip reset to its first frame (capture/inject/freeze.js), and a frame is saved per size
// (a live resize between them). Lifted from 009 M7a (the size pass's frames: identical outside the joystick's CSS pulse).
// usage: node freeze.mjs <url> <out-prefix> [--setup "js"] [--sizes 590x1034,1034x590] [--frames 180] [--wait 2500]
//   writes <out-prefix>-<W>x<H>.png per size; two loads of the same build give the noise floor (CSS animations, DOM)
import { openPage, snippet, args } from "./page.mjs";

const { pos: [url, prefix], opt } = args();
if (!url || !prefix) { console.error("usage: node freeze.mjs <url> <out-prefix> [--setup js] [--sizes WxH,WxH] [--frames 180] [--wait 2500]"); process.exit(2); }
const sizes = String(opt.sizes ?? "590x1034,1034x590").split(",").map((s) => s.split("x").map(Number));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = await openPage({ size: sizes[0] });
await page.nav(url, 300);
await page.waitFor("!!window.pk");
await sleep(+(opt.wait ?? 2500));
if (opt.setup) await page.eval(`(async () => { ${opt.setup}; return "staged"; })()`);
console.log("[freeze]", await page.eval(`(${snippet("freeze")})(${+(opt.frames ?? 180)})`));
for (const [i, [w, h]] of sizes.entries()) {
  if (i > 0) { await page.resize(w, h); await page.eval("(() => { pk.engine.resize(); for (let i = 0; i < 3; i++) pk.scene.render(); return 'ok'; })()"); }
  const file = `${prefix}-${w}x${h}.png`;
  await page.shot(file);
  console.log("[freeze] saved", file);
}
await page.close();
process.exit(0);
