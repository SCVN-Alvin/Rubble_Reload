// update-project.mjs — a playable's copy of the kit (its kit/) brought up to this kit (Will, 2026-11-10, D-159): a project
// keeps the kit it was made with, so kit fixes (the MRAID ready / viewable wiring of 2026-11-05) never reached older
// playables. File by file, against the kit as the playable first had it (its base):
//   added      in the kit, not in the playable: copied
//   updated    the playable never changed it: the kit's taken
//   kept       only the playable changed it (the kit did not): the playable's left as it is
//   merged     both changed it on different lines: merged (`git merge-file`), both kept
//   conflicts  both changed the same lines, or no base to tell: refused (nothing written) unless --markers, which writes
//              them marked (<<<<<<< this playable … >>>>>>> the kit now) for the AI to finish
//   own        only the playable has it: left as it is (nothing is ever deleted)
// The base: the kit's own Git at the playable's KIT_COMMIT when this kit has Git and knows it ("kit"); else the playable's
// Git at the version that last wrote kit/KIT_COMMIT ("playable"; its creation, or the Studio's last update). Gate 2
// (2026-11-10): its AI had added a camera zoom, sprite masks and a lifecycle handle inside its kit copy, and replacing
// whole files broke its build. `deps`: the kit's package.json or yarn.lock changes (the caller installs again). The Studio
// saves a version before and builds after, and goes back when the build fails.
// `src`: the project's own wiring of what the newer kit plays (its src/ is the project's, so only the starter's exact
// lines are changed, the rest said as `manual` with what to do): the animation files' glob takes timelines (.timeline), the
// manifest's audioUrls exported and given to startProject as `urls.audio` (the Audio Sources' sounds). A game that does not
// start through startProject gets neither (said). Written with the kit's files, by --apply.
// --only=<folder>/ (2026-11-25, Will: "Fix it in 0.5.19"): the kit's files under that folder only, taken where the playable
// never changed them and added where it lacks them; nothing else is written (no merge, no conflict marked, no src/, and
// KIT_COMMIT stays: the whole kit is not updated). The Studio refreshes the test tools (capture/) this way before an AI
// turn, so the kit's quiet headless Chrome reaches playables made before it. `wrote`: the files written
// usage: node update-project.mjs <project> [--apply [--markers] --keep=<dir>] [--only=<folder>/]   prints JSON
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { KIT, RELEASED, kitCommit, kitFiles } from "./kitfiles.mjs";

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith("--"));
if (!dir) { console.error("usage: node update-project.mjs <project> [--apply [--markers] --keep=<dir>]"); process.exit(2); }
// several paths, comma-separated: a folder (ending in /) or one file (the review of 2026-11-26: the budget's two files)
const onlyArg = args.find((a) => a.startsWith("--only="))?.slice(7) || null;
const only = onlyArg ? onlyArg.split(",").map((p) => p.trim()).filter(Boolean) : null;
const inOnly = (f) => !only || only.some((p) => (p.endsWith("/") ? f.startsWith(p) : f === p));
const apply = args.includes("--apply"), markers = args.includes("--markers"), keep = args.find((a) => a.startsWith("--keep="))?.slice(7) ?? null;
const root = path.resolve(dir), into = path.join(root, "kit");
if (!fs.existsSync(into)) { console.error(`update-project: ${into} does not exist`); process.exit(3); }

const theirs = new Set();
const go = (rel) => { for (const e of fs.readdirSync(path.join(into, rel), { withFileTypes: true })) {
  const r = rel ? `${rel}/${e.name}` : e.name;
  if (e.name === "node_modules" || e.name === ".DS_Store" || r === "KIT_COMMIT") continue;
  if (e.isDirectory()) go(r); else if (e.isFile()) theirs.add(r);
} };
go("");
if (only) for (const f of [...theirs]) if (!inOnly(f)) theirs.delete(f);
const from = fs.existsSync(path.join(into, "KIT_COMMIT")) ? fs.readFileSync(path.join(into, "KIT_COMMIT"), "utf8").trim() : null;
const fromHash = from?.split(/\s/)[0] ?? "";

// the base of each file: a Buffer, or null when there is none to read
const show = (cwd, spec) => { const r = spawnSync("git", ["-C", cwd, "show", spec], { maxBuffer: 64 << 20 }); return r.status === 0 ? r.stdout : null; };
const knows = !RELEASED && /^[0-9a-f]{7,40}$/.test(fromHash) && spawnSync("git", ["-C", KIT, "cat-file", "-e", `${fromHash}^{commit}`]).status === 0;
let wrote = null;
if (!knows) { try { wrote = execFileSync("git", ["-C", root, "log", "-1", "--format=%H", "--", "kit/KIT_COMMIT"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || null; } catch { wrote = null; } }
// the playable's copy names this very kit (its commit and, uncommitted changes and all, its state): its base is these files
// (a kit with uncommitted changes is not its last commit; found merging a branch, 2026-11-10)
const same = from === kitCommit();
const base = same ? "kit" : knows ? "kit" : wrote ? "playable" : null;
const baseOf = (f) => same ? (fs.existsSync(path.join(KIT, f)) ? fs.readFileSync(path.join(KIT, f)) : null) : knows ? show(KIT, `${fromHash}:./${f}`) : wrote ? show(root, `${wrote}:kit/${f}`) : null;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pk-update-merge-"));
const merge = (ours, b, now) => {
  const [o, x, n] = ["ours", "base", "now"].map((k) => path.join(tmp, k));
  fs.writeFileSync(o, ours); fs.writeFileSync(x, b); fs.writeFileSync(n, now);
  const r = spawnSync("git", ["merge-file", "-p", "-L", "this playable", "-L", "the kit before", "-L", "the kit now", o, x, n], { maxBuffer: 64 << 20 });
  return { text: r.stdout, clean: r.status === 0 };
};

const files = kitFiles().filter(inOnly), mine = new Set(files);
const out = { from, to: kitCommit(), base, behind: false, added: [], updated: [], kept: [], merged: [], conflicts: [], own: [], changed: [], deps: false, applied: false, wrote: [] };
const write = new Map(); // kit-relative path → the bytes the update writes
try {
  for (const f of files) {
    const now = fs.readFileSync(path.join(KIT, f));
    if (!theirs.has(f)) { out.added.push(f); write.set(f, now); continue; }
    const ours = fs.readFileSync(path.join(into, f));
    if (ours.equals(now)) continue;
    const b = baseOf(f);
    if (b && ours.equals(b)) { out.updated.push(f); write.set(f, now); continue; }
    if (b && now.equals(b)) { out.kept.push(f); continue; }
    const m = b ? merge(ours, b, now) : merge(ours, Buffer.alloc(0), now);
    if (m.clean && b) { out.merged.push(f); write.set(f, m.text); }
    else { out.conflicts.push(f); if (markers) write.set(f, m.text); }
  }
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
out.own = [...theirs].filter((f) => !mine.has(f)).sort();
out.changed = [...out.updated, ...out.merged, ...out.conflicts].sort();
out.behind = out.added.length + out.changed.length > 0;
out.deps = [...out.added, ...out.changed].some((f) => f === "package.json" || f === "yarn.lock");

// ---- src/: what the newer kit needs the project's own files to say (changed only where they read as the starter's)
const src = { patched: [], manual: [] }, srcWrite = new Map();
if (!only) {
  const rd = (f) => { const p = path.join(root, f); return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null; };
  let assets = rd("src/assets.ts"), main = rd("src/main.ts");
  const did = (file, what) => src.patched.push({ file, what }), todo = (file, what) => src.manual.push({ file, what });
  if (!main || !/\bstartProject\(/.test(main)) todo("src/main.ts", "the game does not start through the kit's startProject: Audio Sources, Animator layers and timelines play only through it (start the game with startProject, as the starter does)");
  else {
    if (assets) {
      if (assets.includes('/*.{anim,controller}"')) { assets = assets.replace('/*.{anim,controller}"', '/*.{anim,controller,timeline}"'); did("src/assets.ts", "the animation files read take timelines (.timeline)"); }
      else if (!assets.includes("{anim,controller,timeline}")) todo("src/assets.ts", "no animation files read: the Animation, Animator and Timeline windows' files need the starter's animationFiles (import.meta.glob(\"../assets/animations/**/*.{anim,controller,timeline}\", { query: \"?raw\", import: \"default\", eager: true })) and startProject's `animations: animationFiles`");
      // the manifest's URLs the start call takes (assets/audio, assets/ui, assets/fonts by name)
      const ex = /export \{([^}]*)\} from "\.\/assets\.manifest";/.exec(assets);
      const want = ["audioUrls", "uiUrls", "fontsUrls"];
      if (ex) { const names = ex[1].split(",").map((x) => x.trim()).filter(Boolean), add = want.filter((n) => !names.includes(n)); if (add.length) { assets = assets.replace(ex[0], `export { ${[...names, ...add].join(", ")} } from "./assets.manifest";`); did("src/assets.ts", `${add.join(", ")} exported (assets by name)`); } }
      else todo("src/assets.ts", "no export of the manifest's URLs as the starter has it: export audioUrls, uiUrls and fontsUrls from ./assets.manifest");
      // the screen UI's placement (assets/ui.json, D-177 G5), read when the project has one
      if (!/\bscreenUiFile\b/.test(assets)) { assets = assets.replace(/\n*$/, "\n") + `/** the screen UI's placement per orientation (assets/ui.json, the play-test's UI tuning; none: as the code puts it) */\nexport const screenUiFile = Object.values(import.meta.glob("../assets/ui.json", { import: "default", eager: true }))[0] as import("@pk/ui/screenui").UiFile | undefined;\n`; did("src/assets.ts", "screenUiFile: assets/ui.json read when there is one"); }
    }
    const urls = /urls: \{([^{}]*)\}/.exec(main), imp = /import \{([^}]*)\} from "\.\/assets";/.exec(main);
    if (!urls || !imp) todo("src/main.ts", "startProject's urls or the import from ./assets not found as the starter writes them: give the start call `urls: { …, audio: audioUrls, ui: uiUrls, fonts: fontsUrls }` and `screenUi: screenUiFile`");
    else {
      const have = imp[1].split(",").map((x) => x.trim()).filter(Boolean), keys = [["audio", "audioUrls"], ["ui", "uiUrls"], ["fonts", "fontsUrls"]].filter(([k]) => !new RegExp(`\\b${k}\\s*:`).test(urls[1]));
      const names = [...new Set([...have, ...keys.map(([, n]) => n), ...(/\bscreenUi\s*:/.test(main) ? [] : ["screenUiFile"])])];
      if (keys.length) { main = main.replace(urls[0], `urls: { ${urls[1].trim()}, ${keys.map(([k, n]) => `${k}: ${n}`).join(", ")} }`); did("src/main.ts", `startProject's urls.${keys.map(([k]) => k).join(", urls.")}`); }
      if (!/\bscreenUi\s*:/.test(main) && /startProject\(\{\n/.test(main)) { main = main.replace(/startProject\(\{\n/, "startProject({\n  screenUi: screenUiFile,\n"); did("src/main.ts", "startProject's screenUi: the screen UI's placement"); }
      if (names.length !== have.length) main = main.replace(imp[0], `import { ${names.join(", ")} } from "./assets";`);
    }
    // the edit endpoint writes assets/ui.json (the play-test's UI tuning)
    let vite = rd("vite.config.ts");
    if (vite && /editable: \{[^}]*\}/.test(vite) && !/editable: \{[^}]*\bui\s*:/.test(vite)) { vite = vite.replace(/editable: \{([^}]*?)\s*\}/, (_m, inner) => `editable: { ${inner.trim()}, ui: "assets/ui.json" }`); srcWrite.set("vite.config.ts", vite); did("vite.config.ts", "the edit endpoint writes assets/ui.json"); }
    if (assets !== rd("src/assets.ts")) srcWrite.set("src/assets.ts", assets);
    if (main !== rd("src/main.ts")) srcWrite.set("src/main.ts", main);
  }
}
out.src = src;

if (apply && only) {
  // the test tools only: the kit's where the playable never changed them, and the missing ones (never a merge or a conflict)
  for (const f of [...out.updated, ...out.added].sort()) { const t = path.join(into, f); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.writeFileSync(t, write.get(f)); out.wrote.push(f); }
  out.applied = out.wrote.length > 0;
} else if (apply && (out.behind || srcWrite.size) && (!out.conflicts.length || markers)) {
  if (keep) for (const f of out.changed) { const k = path.join(keep, f); fs.mkdirSync(path.dirname(k), { recursive: true }); fs.copyFileSync(path.join(into, f), k); }
  for (const [f, bytes] of write) { const t = path.join(into, f); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.writeFileSync(t, bytes); }
  if (out.behind) fs.writeFileSync(path.join(into, "KIT_COMMIT"), `${out.to}\n`);
  for (const [f, text] of srcWrite) { if (keep) { const k = path.join(keep, "__project__", f); fs.mkdirSync(path.dirname(k), { recursive: true }); fs.copyFileSync(path.join(root, f), k); } fs.writeFileSync(path.join(root, f), text); }
  out.applied = true;
}
console.log(JSON.stringify(out));
