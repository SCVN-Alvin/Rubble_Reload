// camera-sweep.mjs — G-11: runs check/camera-sweep.js in headless Chrome against a URL at a viewport size and prints
// its result (frames with a near- or far-plane cut must be 0). Lifted from 009's tools (M4a lesson 26, M6).
// usage: node camera-sweep.mjs <url> [--size 590x1034] [--step 2] [--zooms 0,2,6] [--x -40,40] [--z -80,20] [--skip item:]
import { openPage, args } from "../capture/page.mjs";
import fs from "node:fs";

const { pos: [url], opt } = args();
if (!url) { console.error("usage: node camera-sweep.mjs <url> [--size WxH] [--step 2] [--zooms 0,2,6] [--x lo,hi] [--z lo,hi] [--skip prefix]"); process.exit(2); }
const nums = (s, d) => (s ? String(s).split(",").map(Number) : d);
const src = fs.readFileSync(new URL("./camera-sweep.js", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "").trim().replace(/;$/, "");
const size = String(opt.size ?? "590x1034").split("x").map(Number);
const page = await openPage({ size, dpr: 1 });
await page.nav(url, 300);
await page.waitFor("!!window.pk && !!pk.camera");
await new Promise((r) => setTimeout(r, 3000));
const r = await page.eval(`(${src})(${+(opt.step ?? 2)}, ${JSON.stringify(nums(opt.zooms, [0]))}, ${JSON.stringify(nums(opt.x, [-1e9, 1e9]))}, ${JSON.stringify(nums(opt.z, [-1e9, 1e9]))}, ${JSON.stringify(opt.skip ?? "item:")})`);
console.log(JSON.stringify(r));
await page.close();
process.exit(r && r.framesWithCuts > 0 ? 1 : 0);
