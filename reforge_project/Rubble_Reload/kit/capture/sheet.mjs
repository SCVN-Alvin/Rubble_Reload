// sheet.mjs — a reference sheet (D-110 P1): chosen stills on one labelled image, portrait and landscape side by side, for
// a study's review card and for comparing a build with its reference at the same moments. Rendered by headless Chrome
// from a page the tool writes next to the sheet (so labels need no font tooling).
// usage: node kit/capture/sheet.mjs <stills dir | list.json> --out <sheet.webp|.png> [--title "…"] [--height 420]
//   a dir: every .png / .jpg / .webp in it, in name order, labelled from the name (play.mjs's "00m26s-loaded" → "00:26 ·
//   loaded"); list.json: [{ "file": "shots/00m26s-loaded.png", "label": "First frame" }, …] (paths relative to the list)
//   --height: each still's height in the sheet (CSS px); landscape stills come out wider, never smaller
import fs from "node:fs";
import path from "node:path";
import { openPage, args } from "./page.mjs";

const { pos: [src], opt } = args();
if (!src || !opt.out) { console.error('usage: node kit/capture/sheet.mjs <stills dir | list.json> --out <sheet.webp> [--title "…"] [--height 420]'); process.exit(2); }
const height = +(opt.height ?? 420);
const label = (f) => { const b = path.basename(f).replace(/\.[^.]+$/, ""); const m = /^(\d+)m(\d+)s-(.*)$/.exec(b); return m ? `${m[1]}:${m[2]} · ${m[3].replace(/-/g, " ")}` : b.replace(/[-_]/g, " "); };
let items;
if (fs.statSync(src).isDirectory()) items = fs.readdirSync(src).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).sort().map((f) => ({ file: path.resolve(src, f), label: label(f) }));
else items = JSON.parse(fs.readFileSync(src, "utf8")).map((x) => ({ file: path.resolve(path.dirname(src), x.file), label: x.label ?? label(x.file) }));
const missing = items.filter((x) => !fs.existsSync(x.file));
if (missing.length) { console.error(`sheet.mjs: missing ${missing.map((x) => x.file).join(", ")}`); process.exit(1); }
if (!items.length) { console.error("sheet.mjs: no stills"); process.exit(1); }

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const html = `<!doctype html><meta charset="utf-8"><style>
body{margin:0;padding:24px;background:#16191d;color:#e8eaed;font:15px/1.35 -apple-system,Helvetica,Arial,sans-serif;width:max-content;max-width:2400px}
h1{font-size:20px;margin:0 0 16px} .grid{display:flex;flex-wrap:wrap;gap:16px;max-width:2352px}
figure{margin:0} img{display:block;height:${height}px;border-radius:6px;background:#000} figcaption{margin-top:6px;max-width:${Math.round(height * 1.8)}px}
</style>${opt.title ? `<h1>${esc(opt.title)}</h1>` : ""}<div class="grid">${items.map((x) => `<figure><img src="file://${esc(x.file)}"><figcaption>${esc(x.label)}</figcaption></figure>`).join("")}</div>`;
const out = path.resolve(opt.out);
fs.mkdirSync(path.dirname(out), { recursive: true });
const page_html = out.replace(/\.[^.]+$/, "") + ".html";
fs.writeFileSync(page_html, html);
// the DevTools port (PK_CDP_PORT, as shot.mjs: another when something else holds 9333, or one per capture running at once)
const port = Number(process.env.PK_CDP_PORT) || 9333;
const page = await openPage({ size: [2400, 900], dpr: 1, port });
try {
  await page.nav(`file://${page_html}`, 300);
  await page.waitFor("[...document.images].every((i) => i.complete && i.naturalWidth > 0)", 30000);
  const [w, h] = await page.eval("JSON.stringify([document.body.scrollWidth, document.body.scrollHeight])");
  await page.resize(w, h);
  await page.shot(out);
  console.log(`saved ${path.relative(process.cwd(), out)}: ${items.length} stills, ${w}×${h}`);
} finally { await page.close(); }
