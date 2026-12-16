// luna.mjs — a released playable's Luna build, ready to play and study (D-110 P1, D-111): reads the version's public
// preview page (no sign-in) for the build it frames and the six start-up messages that page posts to it, and writes them
// with the tuned values (Luna Playground's fields, by Unity class and field) to <out>/luna.json. A version of a playable
// is the same build with other field values, so the values say what this version changes; the branch's code says what
// each field does. play.mjs opens the build as a page of its own from this file.
// usage: node kit/capture/luna.mjs <preview link | source/version> --out <dir> [--name <version name>]
//   prints the build, the code namespace and number, and every field with its value
import fs from "node:fs";
import path from "node:path";
import { args } from "./page.mjs";

/** the token every Supercent preview link carries (Luna Playground's org link, the same in the library and in Slack) */
const ORG = "1703aff40e6d4548f15efe206918c6945f053e4a8bd126710bf82d53d1925cc4";
const NAMES = { preloader: "setPlaygroundPreloaderOverrides", filters: "setPlaygroundFiltersOverrides", postprocesses: "setPostProcessesOverrides", overrides: "setPlaygroundOverrides", bundles: "setPlaygroundBundleOverrides", assets: "setPlaygroundAssetOverrides" };

/** the build a preview page frames and the messages it posts (the page's string literals, as the Studio's library reads them) */
export function parsePreview(html) {
  const build = /<iframe[^>]*id="iframe"[^>]*src="([^"]+)"/.exec(html)?.[1];
  if (!build) return null;
  const literal = (name) => { const m = new RegExp(`var ${name} = (JSON\\.parse\\()?"((?:[^"\\\\]|\\\\.)*)"`).exec(html); return m ? JSON.parse(`"${m[2]}"`) : null; };
  const messages = Object.fromEntries(Object.entries(NAMES).map(([v, name]) => [name, literal(v) ?? "{}"]));
  const values = JSON.parse(messages.setPlaygroundOverrides);
  const counts = new Map();
  for (const m of messages.setPlaygroundOverrides.matchAll(/Supercent\.([A-Za-z0-9]+)\.Playable0*(\d+)\./g)) counts.set(`${m[1]}/${m[2]}`, (counts.get(`${m[1]}/${m[2]}`) ?? 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  return { build, namespace: top?.split("/")[0] ?? null, code: top ? Number(top.split("/")[1]) : null, messages, values };
}

/** "475003/653714", a preview link, or a link without the token → { key, preview } */
export function previewOf(ref) {
  const m = /(\d+)\/(\d+)/.exec(String(ref).split("/preview/").pop());
  if (!m) return null;
  return { key: `${m[1]}/${m[2]}`, preview: `https://playground.lunalabs.io/preview/${m[1]}/${m[2]}/${ORG}` };
}

if (process.argv[1] && import.meta.filename === fs.realpathSync(process.argv[1])) {
  const { pos: [ref], opt } = args();
  const p = ref && previewOf(ref);
  if (!p || !opt.out) { console.error("usage: node kit/capture/luna.mjs <preview link | source/version> --out <dir> [--name <version name>]"); process.exit(2); }
  const res = await fetch(p.preview).catch((e) => ({ ok: false, status: e.message }));
  const page = res.ok ? parsePreview(await res.text()) : null;
  if (!page) { console.error(`luna.mjs: no build on ${p.preview} (HTTP ${res.status})`); process.exit(1); }
  fs.mkdirSync(opt.out, { recursive: true });
  const file = path.join(opt.out, "luna.json");
  fs.writeFileSync(file, JSON.stringify({ ...p, name: typeof opt.name === "string" ? opt.name : null, read: new Date().toISOString().slice(0, 10), ...page }, null, 1));
  console.log(`${file}: ${p.key}${opt.name ? ` (${opt.name})` : ""} · code ${page.namespace ?? "?"} playable ${page.code ?? "?"}\n  build ${page.build}`);
  for (const [cls, fields] of Object.entries(page.values)) {
    console.log(`  ${cls}`);
    for (const [f, v] of Object.entries(fields ?? {})) console.log(`    ${f} = ${Array.isArray(v) ? v.slice(1).join(", ") : JSON.stringify(v)}${Array.isArray(v) ? ` (${v[0]})` : ""}`);
  }
}
