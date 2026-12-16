// pack.mjs — last step of a kit project's `yarn build`: turns vite's dist/ (index.html, one code chunk, asset files)
// into the shipped single dist/index.html, the way Luna packs its exports (LZMA payloads; Luna base64, ours basE91),
// and checks the size limit. Lifted from v2 (experiments/bulldozer-master-002/tools/package/pack.mjs, D-039).
//  - code: the chunk, LZMA-compressed (text settings);
//  - data: glb, json and other compressible files concatenated, LZMA-compressed (binary settings);
//  - raw:  files that are already compressed (webp, png, mp3, woff, env) concatenated as they are.
// Each goes basE91 (base91.js: HTML-safe alphabet, ≈ 1.23 chars per byte vs base64's 1.33) into a non-executing
// <script> tag (ids pk-data, pk-raw, pk-code), round-trip checked before writing. A classic bootstrap at the end of
// <body> decodes them, makes one blob: URL per asset, defines `__pkAsset(name)` (the URL expression build/vite.mjs
// writes for every asset import) and runs the code as an inline module. Nothing is fetched from the network.
// Needs `xz` (XZ Utils) on PATH; the decoder is lzma-decode.js (LZMA SDK reference decoder, from v1).
// usage: node pack.mjs [dist] [--limit bytes]      (PK_SIZE_OK=1 writes an oversize file anyway)
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { transformSync } from "esbuild";

const args = process.argv.slice(2);
const limitAt = args.indexOf("--limit");
const LIMIT = limitAt >= 0 ? Number(args[limitAt + 1]) : 3_500_000; // default D-037: ≤ 3.5 MB (decimal bytes)
const HERE = import.meta.dirname;
const dist = path.resolve(args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--limit") ?? "dist");
const htmlPath = path.join(dist, "index.html");
let html = fs.readFileSync(htmlPath, "utf8");

const entryTag = /\s*<script type="module" crossorigin src="\.\/(assets\/[^"]+\.js)"><\/script>/;
const entry = html.match(entryTag);
if (!entry) throw new Error(`pack: ${htmlPath} is not a fresh vite build (no module entry)`);
html = html.replace(entryTag, "");
html = html.replace(/\s*<link rel="stylesheet" crossorigin href="\.\/(assets\/[^"]+\.css)">/g, (_, f) => `<style>${fs.readFileSync(path.join(dist, f), "utf8")}</style>`);

const MIME = { glb: "model/gltf-binary", json: "application/json", webp: "image/webp", png: "image/png", jpg: "image/jpeg", mp3: "audio/mpeg", woff: "font/woff", woff2: "font/woff2", env: "application/octet-stream" };
const COMPRESSIBLE = new Set(["glb", "json"]);
const assetDir = path.join(dist, "assets");
const files = (fs.existsSync(assetDir) ? fs.readdirSync(assetDir) : []).map((f) => "assets/" + f).filter((f) => f !== entry[1] && !f.endsWith(".css")).sort();

const table = []; // [name, mime, stream (0 data, 1 raw), offset, length]
const parts = [[], []];
const size = [0, 0];
for (const name of files) {
  const ext = name.split(".").pop();
  if (!MIME[ext]) throw new Error(`pack: no MIME type for ${name}`);
  const bytes = fs.readFileSync(path.join(dist, name));
  const s = COMPRESSIBLE.has(ext) ? 0 : 1;
  table.push([name, MIME[ext], s, size[s], bytes.length]);
  parts[s].push(bytes);
  size[s] += bytes.length;
}

// Our framing for lzma-decode.js: uint32 LE output size, then the classic .lzma stream (`xz --format=lzma`).
const lzma = (buf, opts) => {
  const z = execFileSync("xz", ["--format=lzma", `--lzma1=preset=9e${opts}`, "-c"], { input: buf, maxBuffer: 1 << 30 });
  const n = Buffer.alloc(4);
  n.writeUInt32LE(buf.length);
  return Buffer.concat([n, z]);
};
const smallest = (buf, settings) => settings.map((o) => lzma(buf, o)).reduce((a, b) => (b.length < a.length ? b : a));
const code = fs.readFileSync(path.join(dist, entry[1]));
const codeZ = lzma(code, "");
const data = Buffer.concat(parts[0]);
const dataZ = smallest(data, ["", ",lc=0,lp=2,pb=2", ",lc=1,lp=2,pb=2"]);
const raw = Buffer.concat(parts[1]);

const base91Src = fs.readFileSync(path.join(HERE, "base91.js"), "utf8");
const { base91Encode, base91Decode } = new Function(base91Src + "\nreturn { base91Encode, base91Decode };")();
const payloads = { "pk-data": dataZ, "pk-raw": raw, "pk-code": codeZ };
const encoded = {};
for (const [id, buf] of Object.entries(payloads)) {
  encoded[id] = base91Encode(buf);
  if (Buffer.compare(Buffer.from(base91Decode(encoded[id], buf.length)), buf) !== 0) throw new Error(`pack: base91 round trip failed for ${id}`);
}
const sizes = Object.fromEntries(Object.entries(payloads).map(([id, buf]) => [id, buf.length]));
const decoder = transformSync(fs.readFileSync(path.join(HERE, "lzma-decode.js"), "utf8") + "\n" + base91Src, { minify: true, target: "es2017" }).code.trim();
const boot = transformSync(`(() => {
  const sizes = ${JSON.stringify(sizes)};
  const bytes = (id) => base91Decode(document.getElementById(id).textContent, sizes[id]);
  const streams = [lzmaDecode(bytes("pk-data")), bytes("pk-raw")];
  const urls = {};
  for (const [name, mime, s, off, len] of ${JSON.stringify(table)}) urls[name] = URL.createObjectURL(new Blob([streams[s].subarray(off, off + len)], { type: mime }));
  window.__pkAsset = (name) => { const u = urls[name]; if (!u) throw new Error("missing asset " + name); return u; };
  const js = document.createElement("script");
  js.type = "module";
  js.textContent = new TextDecoder().decode(lzmaDecode(bytes("pk-code")));
  document.body.appendChild(js);
})();`, { minify: true, target: "es2017" }).code.trim();

const tag = (id) => `<script id="${id}" type="application/octet-stream">${encoded[id]}</script>`;
const out = html.replace("</body>", () => `${tag("pk-data")}\n${tag("pk-raw")}\n${tag("pk-code")}\n<script>${decoder}\n${boot}</script>\n</body>`);
fs.writeFileSync(htmlPath, out);
fs.rmSync(assetDir, { recursive: true, force: true });

const MB = (n) => (n / 1e6).toFixed(3) + " MB";
const byType = {};
for (const [name, , , , len] of table) { const e = name.split(".").pop(); byType[e] = (byType[e] ?? 0) + len; }
console.log(`[pack] ${path.relative(process.cwd(), htmlPath)} ${MB(out.length)} (limit ${MB(LIMIT)})`);
console.log(`  code ${MB(code.length)} → ${MB(codeZ.length)} (text ${MB(encoded["pk-code"].length)})`);
console.log(`  data ${MB(data.length)} → ${MB(dataZ.length)} (text ${MB(encoded["pk-data"].length)})`);
console.log(`  raw  ${MB(raw.length)} (text ${MB(encoded["pk-raw"].length)})`);
if (table.length) console.log("  by type (uncompressed): " + Object.entries(byType).sort((a, b) => b[1] - a[1]).map(([e, n]) => `${e} ${MB(n)}`).join(", "));
if (out.length > LIMIT && process.env.PK_SIZE_OK !== "1") {
  console.error(`[pack] FAIL: ${MB(out.length)} is over the limit of ${MB(LIMIT)} (PK_SIZE_OK=1 to write it anyway)`);
  process.exit(1);
}
