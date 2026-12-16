// assets-edit.mjs — dev only: the edit mode's Project panel writes the project's asset files (src/editor/project.ts).
// Not registered by build/vite.mjs: a project turns it on with kitConfig({ plugins: [assetsEdit()] }) (or the kit's
// config adds it, Will's call). Without it the Project panel only browses, places and drags.
//   GET  /__assets/hello                      → { ok, on: true } (the panel asks: no answer, the writes stay off)
//   GET  /__assets/list                       → { files, open } of the folders the manifest does not list
//        (assets/scripts, assets/scenes) and the open scene
//   POST /__assets/scene/save { name }        the layout kept as assets/scenes/<name>.json, now the open scene
//   POST /__assets/scene/open { name }        the open scene's layout kept in its file, then that scene's layout copied
//        into the project's layout.json (one scene open at a time, as Unity's; the game plays the open one)
//   and every write of the layout (the editor's Save, Undo save, the agent) copied into the open scene's file, so
//   assets/scenes/<open>.json is always the scene as saved (a Save is the scene's save, as Unity's)
//   POST /__assets/import { dir, name, data, provenance }  a file (base64) into assets/<dir>/: an image ≤ 256 px (UI 512)
//        as lossy WebP q90 (the first pass: ship/ship-images.py is D-028's encode), a glb copied, an FBX converted to a
//        glb by Blender (ship/fbx2glb.py: each mesh in its own space, as Unity's mesh assets), an mp3 / woff (a ttf / otf made into one) / env
//        copied, a .js kept in assets/scripts (a place to keep files: the game runs its code from src/ only); its
//        provenance line kept in assets/provenance.json; the manifest written again (build/gen-manifest.mjs)
//   POST /__assets/unity/prefabs { repo }    → { repo, ref, branch, prefabs }: a Unity project's prefabs (its Git
//        checkout, any folder in it) that hold a Particle System
//   POST /__assets/unity/fx { repo, path, ref?, replace? }  one of them made a prefab of the layout (its FX objects and
//        particles: ship/unity-particles.mjs), its textures exported unless the project has one of that name
//   POST /__assets/rename { file, to }        an asset renamed, the data files naming it rewritten (a texture under its
//        keys in materials, layout, effects; a model family in a node's `fbx`); refused when the project's code names it
//        (rename it there first)
//   POST /__assets/delete { file }            an asset moved to `trashDir` (not deleted), refused while anything uses it
//   GET  /__assets/result?id=                 what the write of that id wrote (its answer may be lost to Vite's reload)
//   GET  /__assets/folder/info?dir=           a folder's files and folders (all depths) and the ones used (data or code)
//   POST /__assets/move { file | files, to }  files moved into the folder `to` (Unity's drag onto a folder), within the
//        folder the game reads it from (a texture between assets/textures and its folders, a model between assets/models
//        and its folders…; a scene stays in assets/scenes): the data names it by name, so nothing else changes
//   POST /__assets/folder/new { parent, name } a folder (Unity's Create › Folder), with a .gitkeep so Git keeps it
//   GET  /__assets/model/info?file=           a glb's Import Settings view (ship/model-settings.mjs): size, meshes and
//        triangles, textures, clips, skins, bounds in metres
//   POST /__assets/model/apply { file, scale, simplify, maxTexture, clips }  Unity's Model Import Settings done on the glb
//        itself (there is no source to import again from): the version before kept in `trashDir`, the provenance line
//        told what was done
//   POST /__assets/folder/delete { dir }      a folder moved to `trashDir` with all it holds; refused for the folders the
//        game reads (assets/<textures|ui|models|audio|fonts|env>, scenes, scripts) and while a file in it is used
// (the manifest reads assets/<dir>/ and the folders in it, each file by its name, so two of one name in a group stop the
// build: an import or a rename refuses a name its group has anywhere; assets/scenes stays one level, the open scene's)
// Every request needs `x-pk-edit: 1` and a same-host Origin (as /__edit/), and every write answers 423 while the agent's
// lock file exists (D-097). Each write answers { ok, written: [files] } for the Studio's version (D-103).
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const KIT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
/** each assets/ folder: the extensions it takes (as the manifest reads them) and the largest image side */
export const DIRS = { textures: { ext: ["webp"], max: 256 }, ui: { ext: ["webp"], max: 512 }, models: { ext: ["glb"] }, audio: { ext: ["mp3"] }, fonts: { ext: ["woff"] }, env: { ext: ["env"] }, scripts: { ext: ["js"] }, scenes: { ext: ["json"] }, animations: { ext: ["anim", "controller", "timeline"] } };
/** the folders the manifest does not list (the game does not load them): the panel asks for their files (GET list) */
const UNLISTED = ["scripts", "scenes", "animations"];
/** assets/library: what the Studio's AI brought from the team's Asset Library (D-208), kept as it came (the game ships the
 * copies made from them in models/, textures/, audio/): listed for the Project panel to show, never loaded by the game;
 * each one's <name>.json (where it came from) left out of the list */
const LIBRARY_EXT = ["glb", "webp", "png", "jpg", "jpeg", "mp3", "wav"];
const libraryFiles = (abs) => { const p = abs("assets/library"); return fs.existsSync(p) ? fs.readdirSync(p).filter((f) => !f.startsWith(".") && LIBRARY_EXT.some((e) => f.toLowerCase().endsWith("." + e))).sort().map((f) => `assets/library/${f}`) : []; };
/** the open scene's name (Unity's: one scene open at a time, its layout the project's layout.json) */
const OPEN = "assets/scenes/.open";
const IMAGE = /\.(png|jpe?g|webp|tga|bmp|gif)$/i;
const NAME = /^[A-Za-z0-9_][A-Za-z0-9_ .()-]{0,63}$/;

/** the Import Settings' tools (ship/model-settings.mjs, the kit's own glTF tools); null when they are not installed */
async function modelTools() { try { return await import(pathToFileURL(path.join(KIT, "ship/model-settings.mjs")).href); } catch { return null; } }
/** a glb's check (ship/glb-check.mjs, the kit's own tools: kit/node_modules); null when they are not installed */
async function checkModel(raw, name) {
  let lib;
  try { lib = await import(pathToFileURL(path.join(KIT, "ship/glb-check.mjs")).href); } catch { return null; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-glb-")), f = path.join(dir, path.basename(name).replace(/[^\w.-]+/g, "_") || "model.glb");
  try { fs.writeFileSync(f, raw); return lib.importVerdict(await lib.checkGlbFile(f)); }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

export function assetsEdit({ data = { layout: "assets/layout.json", materials: "assets/materials.json", effects: "assets/effects.json" }, trashDir = "node_modules/.cache/pk-assets", lockFile = ".studio/agent.lock", code = "src" } = {}) {
  const results = new Map(); // a write's id → the files it wrote
  const answer = (res, b, v) => { if (v.ok && v.written && typeof b.id === "string") { results.set(b.id, v.written); if (results.size > 50) results.delete(results.keys().next().value); } return json(res, v); };
  const json = (res, v, status = 200) => { res.statusCode = status; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
  const root = () => process.cwd();
  const abs = (f) => path.join(root(), f);
  const locked = () => fs.existsSync(path.resolve(lockFile));
  const body = (req) => new Promise((ok, no) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => { try { ok(JSON.parse(s || "{}")); } catch (e) { no(e); } }); req.on("error", no); });
  const manifest = () => { execFileSync("node", [path.join(KIT, "build/gen-manifest.mjs")], { cwd: root(), stdio: "ignore" }); return "src/assets.manifest.ts"; };
  const PROV = "assets/provenance.json";
  /** every folder under assets/ (hidden ones and the editor's options left out), for the panel to show empty ones */
  const allDirs = () => { const out = [], w = (rel) => { for (const e of fs.readdirSync(abs(rel), { withFileTypes: true })) if (e.isDirectory() && !e.name.startsWith(".") && `${rel}/${e.name}` !== "assets/options") { out.push(`${rel}/${e.name}`); w(`${rel}/${e.name}`); } }; if (fs.existsSync(abs("assets"))) w("assets"); return out; };
  /** the texture file of that name in any folder under assets/textures, or null */
  const textureNamed = (name) => named("textures", name);
  /** the file of that name in any folder under assets/<dir> (its extension the group's), or null: the manifest keys a
   * group by file name, at every depth */
  const named = (dir, name, ext = DIRS[dir].ext[0]) => { const w = (rel) => { for (const e of fs.readdirSync(abs(rel), { withFileTypes: true })) { if (e.name.startsWith(".")) continue; const p = `${rel}/${e.name}`; if (e.isDirectory()) { const r = w(p); if (r) return r; } else if (e.name === `${name}.${ext}`) return p; } return null; }; return fs.existsSync(abs(`assets/${dir}`)) ? w(`assets/${dir}`) : null; };
  /** the groups the manifest reads (with their folders): a folder made in one of them is loaded by the game */
  const LOADED = new Set(["textures", "ui", "models", "audio", "fonts", "env"]);
  /** the groups whose files may sit in folders of their own (all but the scenes: the open scene is assets/scenes/<name>.json) */
  const nests = (dir) => dir !== "scenes";
  /** the folders that stay (the game's, the editor's): not deleted */
  const KEPT = new Set([...Object.keys(DIRS).map((d) => `assets/${d}`), "assets/options"]);
  /** a folder under assets/ given by the page (no .., no hidden part), or null */
  const folderOf = (d) => { const s = String(d ?? "").replace(/\/+$/, ""); return /^assets(\/[^/.][^/]*)*$/.test(s) && !s.split("/").includes("..") && fs.existsSync(abs(s)) && fs.statSync(abs(s)).isDirectory() ? s : null; };
  /** what a folder holds, at every depth (hidden files left out), and which of its files the data or the code use */
  const folderInfo = (dir) => {
    const list = [], walkDir = (rel) => { for (const e of fs.readdirSync(abs(`${dir}${rel}`), { withFileTypes: true })) { if (e.name.startsWith(".")) continue; const r = `${rel}/${e.name}`; if (e.isDirectory()) { list.push(r.slice(1) + "/"); walkDir(r); } else list.push(r.slice(1)); } };
    walkDir("");
    const files = list.filter((f) => !f.endsWith("/")), used = [];
    for (const f of files) { const a = parse(`${dir}/${f}`); if (a && a.dir !== "scenes") for (const u of [...inData(a, `${dir}/${f}`), ...inCode(a.name)]) used.push(`${f} (${u})`); }
    return { list, files: files.length, dirs: list.length - files.length, used };
  };
  /** the provenance lines edited; written (and named among a write's files) only when they change: a scene renamed, which
   * has no line, leaves no empty assets/provenance.json behind */
  const provenance = (edit) => {
    const p = abs(PROV), had = fs.existsSync(p), before = had ? fs.readFileSync(p, "utf8") : null, all = had ? JSON.parse(before) : {};
    edit(all);
    const text = JSON.stringify(Object.fromEntries(Object.entries(all).sort()), null, 1) + "\n";
    if (text === before || (!had && !Object.keys(all).length)) return null;
    fs.writeFileSync(p, text); return PROV;
  };
  /** an asset file's place: assets/<dir>/<name>.<ext>, the folder one the manifest reads */
  // a file may sit in a folder of its own under its group's (textures/Objects, models/Characters: the manifest reads them
  // by name too); `sub` is that folder's path with its slash ("FX/"), "" at the group's top
  const parse = (file) => { const m = /^assets\/([a-z]+)\/((?:[^/.][^/]*\/)*)([^/]+)\.([a-z0-9]+)$/.exec(String(file)); return m && DIRS[m[1]] && (nests(m[1]) || !m[2]) && DIRS[m[1]].ext.includes(m[4]) && fs.existsSync(abs(file)) ? { dir: m[1], sub: m[2], name: m[3], ext: m[4] } : null; };

  // what names an asset: the data files (a texture by its name as a string value; a model family in a node's `fbx`) and
  // the project's code (its name as a quoted string, e.g. uiUrls["Handle_Plain"] or families: ["world"])
  const dataFiles = () => Object.values(data).filter((f) => fs.existsSync(abs(f)));
  // a texture's name under these keys only (materials' tex, emissiveTex, noiseTex…; a particle's or trail's texture; a
  // burst's tex): a node's path or a material's name may be the same word
  const TEXKEY = /^(tex|texture)$|Tex$/;
  const walk = (v, f, k = "") => { if (Array.isArray(v)) v.forEach((x, i) => (v[i] = walk(x, f, k))); else if (v && typeof v === "object") for (const kk of Object.keys(v)) v[kk] = walk(v[kk], f, kk); return f(v, k); };
  const renamer = (from, to) => (v, k) => (typeof v === "string" && v === from && TEXKEY.test(k) ? to : v);
  const codeFiles = (dir = abs(code), out = []) => { if (!fs.existsSync(dir)) return out; for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) codeFiles(p, out); else if (/\.(ts|js|mjs|tsx)$/.test(e.name) && e.name !== "assets.manifest.ts") out.push(p); } return out; };
  const inCode = (name) => codeFiles().filter((p) => new RegExp(`["'\`]${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'\`]`).test(fs.readFileSync(p, "utf8"))).map((p) => path.relative(root(), p));
  /** the project's rigs: every glb under assets/models with a skin, and its clips (its JSON chunk) */
  const rigs = () => { const out = [], w = (rel) => { if (!fs.existsSync(abs(rel))) return; for (const e of fs.readdirSync(abs(rel), { withFileTypes: true })) { if (e.name.startsWith(".")) continue; const p = `${rel}/${e.name}`; if (e.isDirectory()) w(p); else if (e.name.endsWith(".glb")) { try { const bb = fs.readFileSync(abs(p)), n = bb.readUInt32LE(12), j = JSON.parse(bb.subarray(20, 20 + n).toString("utf8")); if (j.skins?.length) out.push({ file: p, name: e.name.slice(0, -4), clips: (j.animations ?? []).map((a) => a.name) }); } catch { /* not a glb */ } } } }; w("assets/models"); return out; };
  /** a glb's node and mesh names (its JSON chunk): the meshes the layout may name */
  const glbNames = (file) => { const b = fs.readFileSync(abs(file)), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString("utf8")); return new Set([...(j.nodes ?? []), ...(j.meshes ?? [])].map((x) => x.name).filter(Boolean)); };
  const allNodes = (d) => [...(d.nodes ?? []), ...Object.values(d.prefabs ?? {}).flat()];
  /** the Animation window's files: a clip used by the controllers whose states name it, a controller by the layout's
   * objects whose Animator names it */
  const animFiles = (ext) => { const p = abs("assets/animations"); return fs.existsSync(p) ? fs.readdirSync(p, { recursive: true }).map(String).filter((f) => f.endsWith("." + ext) && !f.split("/").some((x) => x.startsWith("."))).map((f) => `assets/animations/${f}`) : []; };
  const baseOf = (f) => f.split("/").pop().replace(/\.[^.]+$/, "");
  const inAnim = (a) => {
    if (a.ext === "anim") return animFiles("controller").filter((f) => { try { const c = JSON.parse(fs.readFileSync(abs(f), "utf8")); return (c.states ?? []).includes(a.name) || Object.entries(c.overrides ?? {}).some(([o, x]) => o === a.name || x === a.name); } catch { return false; } }).map((f) => `controller ${baseOf(f)}`);
    const used = [];
    // (a controller is used by its Override Controllers too)
    for (const f of animFiles("controller")) { try { if (JSON.parse(fs.readFileSync(abs(f), "utf8")).base === a.name) used.push(`override ${baseOf(f)}`); } catch { /* not JSON */ } }
    for (const f of dataFiles()) { const n = allNodes(JSON.parse(fs.readFileSync(abs(f), "utf8"))).filter((x) => x.anim?.controller === a.name).length; if (n) used.push(`${f} (${n})`); }
    return used;
  };
  const inData = (a, file) => {
    if (a.dir === "animations") return inAnim(a);
    const names = a.dir === "models" ? glbNames(file) : null, used = [];
    for (const f of dataFiles()) {
      const d = JSON.parse(fs.readFileSync(abs(f), "utf8"));
      let n = 0;
      if (names) n = allNodes(d).filter((x) => x.fbx === a.name || (x.mesh && names.has(x.mesh))).length;
      else if (a.dir === "textures") walk(d, (v, k) => { if (v === a.name && TEXKEY.test(k)) n++; return v; });
      if (n) used.push(`${f} (${n})`);
    }
    return used;
  };

  return {
    name: "assets-edit",
    apply: "serve",
    configureServer(server) {
      server.watcher.on("change", (f) => {
        if (path.resolve(f) !== abs(data.layout) || !fs.existsSync(abs(OPEN))) return;
        const open = fs.readFileSync(abs(OPEN), "utf8").trim(), to = abs(`assets/scenes/${open}.json`);
        if (!NAME.test(open) || !fs.existsSync(to)) return;
        try { const t = fs.readFileSync(abs(data.layout), "utf8"); JSON.parse(t); if (fs.readFileSync(to, "utf8") !== t) fs.writeFileSync(to, t); } catch { /* a half-written layout: the next change copies it */ }
      });
      server.middlewares.use("/__assets/", async (req, res) => {
        const origin = req.headers.origin;
        if (req.headers["x-pk-edit"] !== "1" || (origin && new URL(origin).host !== req.headers.host)) return json(res, { ok: false, error: "asset requests come from the edit mode only" }, 403);
        const url = req.url.replace(/^\//, "").split("?")[0];
        if (url === "hello") return json(res, { ok: true, on: true });
        // the files of the folders the manifest does not list (assets/scripts)
        // the code files that name it as a quoted string (a material the game looks up by name: rename it there first)
        if (url === "incode") { const name = new URL(req.url, "http://x").searchParams.get("name") ?? ""; return json(res, { ok: true, files: NAME.test(name) ? inCode(name) : [] }); }
        if (url === "list") return json(res, { ok: true, dirs: allDirs(), open: fs.existsSync(abs(OPEN)) ? fs.readFileSync(abs(OPEN), "utf8").trim() || null : null, files: [...UNLISTED.flatMap((d) => { const p = abs(`assets/${d}`); return fs.existsSync(p) ? fs.readdirSync(p, { recursive: d === "animations" }).map(String).filter((f) => !f.split("/").some((x) => x.startsWith(".")) && DIRS[d].ext.some((e) => f.endsWith("." + e))).sort().map((f) => `assets/${d}/${f}`) : []; }), ...libraryFiles(abs)] });
        if (url === "model/info") {
          const f = new URL(req.url, "http://x").searchParams.get("file") ?? "", a = parse(f);
          if (!a || a.dir !== "models" || !fs.existsSync(abs(f))) return json(res, { ok: false, error: `no model ${f}` });
          const t = await modelTools(); if (!t) return json(res, { ok: false, error: "the kit's glTF tools are not installed (kit: yarn install)" });
          try { return json(res, { ok: true, file: f, ...(await t.modelInfo(abs(f))), used: inData(a, f).length }); } catch (e) { return json(res, { ok: false, error: String(e.message ?? e) }); }
        }
        if (url === "folder/info") {
          const dir = folderOf(new URL(req.url, "http://x").searchParams.get("dir"));
          if (!dir) return json(res, { ok: false, error: "no such folder under assets/" });
          return json(res, { ok: true, ...folderInfo(dir) });
        }
        // a write's answer lost to the reload Vite made for its files: the page asks what it wrote
        if (url === "result") { const id = new URL(req.url, "http://x").searchParams.get("id"); return json(res, { ok: true, written: results.get(id) ?? [] }); }
        if (req.method !== "POST") return json(res, { ok: false, error: "POST only" }, 405);
        if (locked()) return json(res, { ok: false, locked: true, error: "AI is working — change assets after it stops" }, 423);
        try {
          const b = await body(req);
          // scenes: each a layout of its own in assets/scenes; the open one is the project's layout.json (what the game
          // and the edit mode load). Save As: the layout as a new scene, now the open one. Open: the open scene's layout
          // kept in its file first, then the other's copied into layout.json
          if (url === "scene/save" || url === "scene/open") {
            const name = String(b.name ?? "").trim(), file = `assets/scenes/${name}.json`, layoutFile = data.layout;
            if (!NAME.test(name)) return json(res, { ok: false, error: `"${name}": letters, digits, _ - . ( ) and spaces only, 64 at most` });
            const open = fs.existsSync(abs(OPEN)) ? fs.readFileSync(abs(OPEN), "utf8").trim() : "", written = [];
            fs.mkdirSync(abs("assets/scenes"), { recursive: true });
            const keep = (to) => { const t = fs.readFileSync(abs(layoutFile), "utf8"); if (!fs.existsSync(abs(to)) || fs.readFileSync(abs(to), "utf8") !== t) { fs.writeFileSync(abs(to), t); written.push(to); } };
            if (url === "scene/save") {
              if (fs.existsSync(abs(file)) && !b.replace && name !== open) return json(res, { ok: false, exists: true, error: `${file} is there already` });
              keep(file);
            } else {
              if (!fs.existsSync(abs(file))) return json(res, { ok: false, error: `no scene ${name}` });
              if (name === open) return json(res, { ok: true, written: [] });
              let next; try { next = JSON.parse(fs.readFileSync(abs(file), "utf8")); } catch { return json(res, { ok: false, error: `${file} is not JSON` }); }
              if (!Array.isArray(next?.nodes) || !next.render) return json(res, { ok: false, error: `${file} is not a layout (no nodes or render)` });
              if (open && fs.existsSync(abs(`assets/scenes/${open}.json`))) keep(`assets/scenes/${open}.json`);
              fs.copyFileSync(abs(file), abs(layoutFile)); written.push(layoutFile);
            }
            fs.writeFileSync(abs(OPEN), name + "\n"); written.push(OPEN);
            return answer(res, b, { ok: true, written, file, open: name });
          }
          // a Unity particle prefab made a prefab of the project (Unity's FX objects, each Particle System their `particles`:
          // ship/unity-particles.mjs), read-only from the Unity project's Git checkout (D-041), as Unity reads a prefab only
          // with its project: POST unity/prefabs { repo } lists the prefabs there with a Particle System; POST unity/fx
          // { repo, path, ref?, replace? } makes one the project's prefab (its root's name), its textures exported (≤ 256 px
          // WebP, beside a texture of the project it uses already) unless the project has one of that name
          if (url === "unity/prefabs" || url === "unity/fx") {
            const dir = String(b.repo ?? "").trim().replace(/^~(?=\/|$)/, os.homedir());
            let top = "";
            try { top = execFileSync("git", ["-C", dir || ".", "rev-parse", "--show-toplevel"], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { /* below */ }
            if (!dir || !top) return json(res, { ok: false, error: `${dir || "(no folder)"}: not a folder of a Git checkout (the Unity project's)` });
            const g = (...a) => execFileSync("git", ["-C", top, ...a], { maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] }).toString();
            if (url === "unity/prefabs") {
              const ref = g("rev-parse", "--short=9", "HEAD").trim();
              let branch = ""; try { branch = g("rev-parse", "--abbrev-ref", "HEAD").trim(); } catch { /* detached */ }
              // (git grep exits 1 when nothing matches)
              let list = []; try { list = g("grep", "-l", "-F", "ParticleSystem:", "HEAD", "--", "*.prefab").split("\n").filter(Boolean).map((l) => l.replace(/^HEAD:/, "")); } catch { /* none */ }
              return json(res, { ok: true, repo: top, ref, branch, prefabs: list.sort() });
            }
            const rel = String(b.path ?? ""), ref = String(b.ref ?? "HEAD");
            if (!rel.endsWith(".prefab") || rel.split("/").includes("..")) return json(res, { ok: false, error: `${rel}: not a .prefab of that project` });
            const d = JSON.parse(fs.readFileSync(abs(data.layout), "utf8"));
            const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-ufx-"));
            try {
              let out = "";
              try { out = execFileSync("node", [path.join(KIT, "ship/unity-particles.mjs"), "--repo", top, "--ref", ref, "--path", rel, "--json", path.join(tmpDir, "fx.json"), "--textures", tmpDir], { cwd: root(), maxBuffer: 1 << 26, timeout: 180000, stdio: ["ignore", "pipe", "pipe"] }).toString(); }
              catch (e) { return json(res, { ok: false, error: `${path.basename(rel)} not read: ${String(e.stderr ?? e.message).trim().split("\n").pop()}` }); }
              const nodes = JSON.parse(fs.readFileSync(path.join(tmpDir, "fx.json"), "utf8"));
              if (!nodes.some((n) => n.particles)) return json(res, { ok: false, error: `${path.basename(rel)}: no Particle System in it` });
              for (const n of nodes) n.parent ??= "";
              const name = nodes[0].path;
              if (!NAME.test(name)) return json(res, { ok: false, error: `"${name}": its root's name is not one the project takes (letters, digits, _ - . ( ) and spaces)` });
              if (d.prefabs?.[name] && !b.replace) return json(res, { ok: false, exists: true, error: `the prefab ${name} is there already` });
              // its textures: the project's own of that name kept; a new one beside one it uses already, else assets/textures
              const made = fs.readdirSync(tmpDir).filter((f) => f.endsWith(".webp")).map((f) => f.slice(0, -5));
              const kept = made.filter((t) => named("textures", t)), fresh = made.filter((t) => !named("textures", t));
              const near = kept.map((t) => named("textures", t)).find(Boolean), into = near ? path.posix.dirname(near) : "assets/textures";
              const prov = /^provenance: (.*)$/m.exec(out)?.[1] ?? `${rel} @ ${ref} (${path.basename(top)}), converted by kit/ship/unity-particles.mjs`;
              const files = fresh.map((t) => { fs.copyFileSync(path.join(tmpDir, `${t}.webp`), abs(`${into}/${t}.webp`)); return `${into}/${t}.webp`; });
              // the meshes its mesh particles draw (Unity's FBX, found by its file name in the commit), made a glb of the
              // project as Unity's Mesh asset holds them (fbx2glb.py: "keepNode", the family's "colors"), unless the project
              // has a model of that name; one not made stays a warning
              let warn = [...out.matchAll(/^warning: (.*)$/gm)].map((m) => m[1]);
              const meshes = [...new Map(warn.flatMap((w) => { const m = /mesh particles of (.+?) \(([^()]+\.fbx)\)/i.exec(w); return m ? [[m[2], m[1]]] : []; })).entries()];
              const models = [];
              if (meshes.length) {
                const tree = g("ls-tree", "-r", "--name-only", ref).split("\n");
                const blender = [process.env.PK_BLENDER, "/Applications/Blender.app/Contents/MacOS/Blender", path.join(os.homedir(), "Applications/Blender.app/Contents/MacOS/Blender"), path.join(os.homedir(), "Desktop/Blender.app/Contents/MacOS/Blender")].find((x) => x && fs.existsSync(x));
                for (const [fbx, mesh] of meshes) {
                  const base = fbx.replace(/\.fbx$/i, "");
                  if (named("models", base)) continue;
                  const src = tree.find((t) => t.split("/").pop() === fbx);
                  if (!src || !blender || !NAME.test(base)) { warn.push(`${mesh}: ${!src ? `no ${fbx} in that commit` : !blender ? "an FBX is converted by Blender: none found (PK_BLENDER names it)" : `"${base}" is not a name the project takes`}: import it into Models by hand`); continue; }
                  const tmp = ".pk-fbx";
                  fs.rmSync(abs(tmp), { recursive: true, force: true }); fs.mkdirSync(abs(tmp));
                  try {
                    fs.writeFileSync(abs(`${tmp}/${base}.fbx`), execFileSync("git", ["-C", top, "show", `${ref}:${src}`], { maxBuffer: 1 << 28 }));
                    fs.writeFileSync(abs(`${tmp}/families.json`), JSON.stringify({ [base]: { fbx: [{ name: base, keepNode: true }], colors: true } }));
                    let log = ""; try { log = execFileSync("node", [path.join(KIT, "ship/blender.mjs"), "fbx2glb.py", `${tmp}/families.json`, tmp, "assets/models", base], { cwd: root(), env: { ...process.env, PK_BLENDER: blender }, timeout: 300000 }).toString(); } catch (e) { log = `${e.stdout ?? ""}${e.stderr ?? ""}`; }
                    if (!fs.existsSync(abs(`assets/models/${base}.glb`))) { warn.push(`${mesh}: Blender wrote no assets/models/${base}.glb (${log.trim().split("\n").slice(-1)[0] ?? ""}): import ${fbx} into Models by hand`); continue; }
                    models.push({ file: `assets/models/${base}.glb`, src });
                  } finally { fs.rmSync(abs(tmp), { recursive: true, force: true }); }
                }
                // (a mesh the project has now, made here or before: its warning is done with)
                warn = warn.filter((w) => !meshes.some(([f, m]) => w.includes(`mesh particles of ${m} (`) && named("models", f.replace(/\.fbx$/i, ""))));
              }
              (d.prefabs ??= {})[name] = nodes;
              fs.writeFileSync(abs(data.layout), (await import("../src/scene/layout-format.mjs")).formatLayout(d));
              const from = `${path.basename(top)} @ ${ref}`;
              const pv = provenance((all) => {
                for (const f of files) all[f.replace(/^assets\//, "")] = `${prov} (a texture of its particles), imported through Re:Forge`;
                for (const m of models) all[m.file.replace(/^assets\//, "")] = `${from}: ${m.src} (a mesh of ${rel.split("/").pop()}'s mesh particles, as Unity's Mesh asset: fbx2glb keepNode, vertex colours), imported through Re:Forge`;
              });
              const written = [data.layout, ...files, ...models.map((m) => m.file), pv, files.length || models.length ? manifest() : null].filter(Boolean);
              const systems = nodes.filter((n) => n.particles).length;
              return answer(res, b, { ok: true, written, prefab: name, note: `${systems} particle system${systems === 1 ? "" : "s"} in ${nodes.length} object(s)${files.length ? `; textures ${fresh.join(", ")} into ${into}` : ""}${models.length ? `; meshes ${models.map((m) => m.file.split("/").pop()).join(", ")} into assets/models` : ""}${kept.length ? `; the project's ${kept.join(", ")} used` : ""}`, warn, provenance: prov });
            } finally { fs.rmSync(tmpDir, { recursive: true, force: true }); }
          }
          if (url === "import") {
            const dir = String(b.dir), base = String(b.name ?? "").replace(/\.[^.]+$/, "").trim(), prov = String(b.provenance ?? "").trim();
            if (!DIRS[dir]) return json(res, { ok: false, error: `no assets folder ${dir}` });
            if (!NAME.test(base)) return json(res, { ok: false, error: `"${base}": letters, digits, _ - . ( ) and spaces only, 64 at most` });
            if (!prov) return json(res, { ok: false, error: "a provenance line is needed (where the file comes from)" });
            // into a folder of its own under the group's (the folder the file was dropped on, or the one shown)
            const sub = nests(dir) && typeof b.sub === "string" && /^([^/.][^/]*\/)*$/.test(b.sub) && fs.existsSync(abs(`assets/${dir}/${b.sub}`)) ? b.sub : "";
            const src = String(b.name), raw = Buffer.from(String(b.data), "base64"), ext = DIRS[dir].ext[0], file = `assets/${dir}/${sub}${base}.${ext}`;
            if (fs.existsSync(abs(file)) && !b.replace) return json(res, { ok: false, exists: true, error: `${file} is there already` });
            const twin = dir !== "scenes" && dir !== "scripts" ? named(dir, base) : null;
            if (twin && twin !== file) return json(res, { ok: false, error: `${base} is in ${twin} already: the game looks ${dir} up by name, so one name once` });
            fs.mkdirSync(path.dirname(abs(file)), { recursive: true });
            let note = "", odd = [];
            if (DIRS[dir].max) {
              if (!IMAGE.test(src)) return json(res, { ok: false, error: `${dir} takes images (png, jpg, webp…)` });
              // (its own temp folder, removed once the picture is written: one was left in the Mac's temp folder by every
              // import, D-146; the clean-up of 2026-12-03)
              const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-asset-")), tmp = path.join(tmpDir, path.basename(src));
              let out;
              try {
              fs.writeFileSync(tmp, raw);
              // isolated (-I: no module from the project's folder), the user's site-packages added back for Pillow (as ship/py.mjs)
              // a colour atlas (flat cells of one colour, sampled by UV spots: 95 % of pixels or more equal to their right
              // neighbour) is shrunk by area (each cell keeps its colour, no ringing) and kept lossless: a lossy WebP's
              // halved colour resolution and a resampling filter bled a grey cell green from the cells beside it
              out = execFileSync(process.env.PK_PYTHON || "python3", ["-I", "-c", "import site, sys\nsite.addsitedir(site.getusersitepackages())\nfrom PIL import Image, ImageChops\nim=Image.open(sys.argv[1]).convert('RGBA')\nw,h=im.size\nrgb=im.convert('RGB')\nr,g,b=ImageChops.difference(rgb.crop((1,0,w,h)),rgb.crop((0,0,w-1,h))).split()\nd=ImageChops.lighter(ImageChops.lighter(r,g),b).point(lambda v: 255 if v>2 else 0)\nflat=w>1 and 1-d.histogram()[255]/((w-1)*h)>=0.95\nim.thumbnail((int(sys.argv[3]),)*2, Image.BOX if flat else Image.BICUBIC)\nim.save(sys.argv[2],'WEBP',**({'lossless':True,'exact':True} if flat else {'quality':90}))\nprint(w,h,*im.size,int(flat))", tmp, abs(file), String(DIRS[dir].max)]).toString().trim().split(" ").map(Number);
              } finally { fs.rmSync(tmpDir, { recursive: true, force: true }); }
              note = (out[0] !== out[2] || out[1] !== out[3] ? `${out[0]} × ${out[1]} → ${out[2]} × ${out[3]} px` : `${out[2]} × ${out[3]} px`) + (out[4] ? ", a colour atlas: lossless" : "");
            } else if (dir === "models" && /\.fbx$/i.test(src)) {
              // an FBX: converted into the family glb by the kit's fbx2glb.py in Blender (each node's mesh in its own
              // space, as Unity's mesh assets; ship/blender.mjs), from a folder of the project's own, removed after.
              // One with a skeleton (bones and a skin) is asked about first (`rig` absent: the answer lists the project's
              // rigs): "mesh" as before; "own" a character keeping its own clips (fbx2glb-rig.py); a rig's glb a character
              // given that rig's clips, baked onto its bones by name (bake-clips-rig.py: Mixamo-style names on both)
              const rigged = raw.includes("LimbNode") && raw.includes("Skin"), rig = typeof b.rig === "string" ? b.rig : null;
              if (rigged && rig === null) return json(res, { ok: false, needsRig: true, rigs: rigs(), error: `${src} has a skeleton: a character or a mesh?` });
              const from = rig && rig !== "mesh" && rig !== "own" ? parse(rig) : null;
              if (rigged && rig !== "mesh" && rig !== "own" && !(from && from.dir === "models" && rigs().some((r) => r.file === rig))) return json(res, { ok: false, error: `no rig ${rig} in assets/models to take clips from` });
              const blender = [process.env.PK_BLENDER, "/Applications/Blender.app/Contents/MacOS/Blender", path.join(os.homedir(), "Applications/Blender.app/Contents/MacOS/Blender"), path.join(os.homedir(), "Desktop/Blender.app/Contents/MacOS/Blender")].find((b) => b && fs.existsSync(b));
              if (!blender) return json(res, { ok: false, error: "an FBX is converted by Blender: none found (PK_BLENDER names it)" });
              const tmp = ".pk-fbx";
              fs.rmSync(abs(tmp), { recursive: true, force: true }); fs.mkdirSync(abs(tmp));
              try {
                fs.writeFileSync(abs(`${tmp}/${base}.fbx`), raw);
                const run = (...a) => { try { return execFileSync("node", [path.join(KIT, "ship/blender.mjs"), ...a], { cwd: root(), env: { ...process.env, PK_BLENDER: blender }, timeout: 300000 }).toString(); } catch (e) { return `${e.stdout ?? ""}${e.stderr ?? ""}`; } };
                if (rigged && rig !== "mesh") {
                  if (fs.existsSync(abs(file))) fs.rmSync(abs(file)); // a replace: the new one is Blender's
                  const log = rig === "own" ? run("fbx2glb-rig.py", file, base, `${tmp}/${base}.fbx`, `*=${tmp}/${base}.fbx`) : run("bake-clips-rig.py", file, base, `${tmp}/${base}.fbx`, rig);
                  const line = /\[(fbx2glb-rig|bake-clips-rig)\][^\n]*/.exec(log)?.[0] ?? "";
                  if (!fs.existsSync(abs(file))) return json(res, { ok: false, error: `Blender wrote no ${file}: ${(line || log.trim().split("\n").slice(-2).join(" ")).slice(0, 300)}` });
                  const bones = /(\d+) bones/.exec(line)?.[1], clips = [...line.matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((c) => c !== base);
                  note = `a character: ${bones ?? "its"} bones, ${clips.length ? `clips ${clips.join(", ")}` : "no clip"}${from ? ` (baked from ${rig})` : ""}`;
                } else {
                  fs.writeFileSync(abs(`${tmp}/families.json`), JSON.stringify({ [base]: { fbx: [base] } }));
                  const log = run("fbx2glb.py", `${tmp}/families.json`, tmp, `assets/models${sub ? "/" + sub.slice(0, -1) : ""}`, base);
                  if (!fs.existsSync(abs(file))) return json(res, { ok: false, error: `Blender wrote no ${file}: ${log.trim().split("\n").slice(-2).join(" ")}` });
                  const n = /\[fbx2glb\][^\n]*?(\d+) mesh/.exec(log)?.[1];
                  note = `converted by Blender${n ? `: ${n} mesh${n === "1" ? "" : "es"}` : ""}${rigged ? " (its skeleton left out)" : ""}`;
                }
              } finally { fs.rmSync(abs(tmp), { recursive: true, force: true }); }
            } else {
              // a TrueType or OpenType font (Unity's fonts are .ttf): wrapped as the WOFF the kit loads, its tables zlib-packed
              let body = raw;
              if (dir === "fonts" && /\.(ttf|otf)$/i.test(src)) {
                try { body = sfntToWoff(raw); } catch (e) { return json(res, { ok: false, error: `${src}: not a font (${e.message})` }); }
                note = `${src.split(".").pop().toUpperCase()} → WOFF, ${Math.round(raw.length / 1024)} → ${Math.round(body.length / 1024)} KB`;
              } else if (!src.toLowerCase().endsWith("." + ext)) return json(res, { ok: false, error: `${dir} takes .${ext} files${dir === "fonts" ? " (or .ttf / .otf, made into one)" : ""}` });
              if (dir === "scenes") { let d = null; try { d = JSON.parse(raw.toString("utf8")); } catch { /* below */ } if (!Array.isArray(d?.nodes) || !d.render) return json(res, { ok: false, error: `${src} is not a layout (no nodes or render)` }); }
              // a glb checked before it lands (H3: Will 2026-11-16): the Khronos validator's errors refuse it; what makes it
              // odd for a playable (large, heavy, a size off by a unit) is said with the import
              if (dir === "models") {
                const chk = await checkModel(raw, src);
                if (chk?.refuse) return json(res, { ok: false, error: `${chk.refuse}: not imported` });
                if (chk) { note = chk.summary; odd = chk.flags; }
              }
              fs.writeFileSync(abs(file), body);
            }
            const written = [file, provenance((all) => (all[`${dir}/${sub}${base}.${ext}`] = prov)), manifest()].filter(Boolean);
            const usual = dir === "scripts" ? "a file kept here: the game runs only its code under src/ (import it there to use it)" : dir === "models" && /^a character/.test(note) ? `a character: drag it into the scene (placed once, its start clip in the Inspector); the start call loads it as one when its characters list names "${base}" (the starter's takes every model with a skin), and the game's code makes more (loadRigTemplate)` : dir === "models" ? `a new model family: the start call loads it only once its families list names "${base}"` : dir === "audio" || dir === "fonts" ? "the code reaches it by name (audioUrls / fontsUrls)" : "";
            const warn = [...odd.map((x) => `${base}: ${x}`), usual].filter(Boolean).join(" · ");
            return answer(res, b, { ok: true, written, file, note, warn });
          }
          if (url === "rename") {
            const a = parse(b.file), to = String(b.to ?? "").trim();
            if (!a) return json(res, { ok: false, error: `no asset ${b.file}` });
            if (!NAME.test(to)) return json(res, { ok: false, error: `"${to}": letters, digits, _ - . ( ) and spaces only, 64 at most` });
            const dest = `assets/${a.dir}/${a.sub}${to}.${a.ext}`;
            if (a.dir !== "scenes" && a.dir !== "scripts" && named(a.dir, to, a.ext)) return json(res, { ok: false, error: `${to} is in ${named(a.dir, to, a.ext)} already: the game looks ${a.dir} up by name, so one name once` });
            if (to === a.name) return json(res, { ok: true, written: [] });
            if (fs.existsSync(abs(dest))) return json(res, { ok: false, error: `${dest} is there already` });
            const code = inCode(a.name);
            if (code.length) return json(res, { ok: false, error: `the code names ${a.name} (${code.join(", ")}): rename it there, then here` });
            const written = [];
            for (const f of dataFiles()) {
              const text = fs.readFileSync(abs(f), "utf8"), d = JSON.parse(text);
              if (a.dir === "models") for (const n of allNodes(d)) { if (n.fbx === a.name) n.fbx = to; }
              else if (a.dir === "animations" && a.ext === "controller") for (const n of allNodes(d)) { if (n.anim?.controller === a.name) n.anim.controller = to; }
              else if (a.dir === "textures") walk(d, renamer(a.name, to));
              if (JSON.stringify(d) === JSON.stringify(JSON.parse(text))) continue;
              fs.writeFileSync(abs(f), f.endsWith("layout.json") ? (await import("../src/scene/layout-format.mjs")).formatLayout(d) : JSON.stringify(d, null, 1) + "\n");
              written.push(f);
            }
            // a clip renamed: the controllers' states naming it follow (and the clip's own name inside it)
            if (a.dir === "animations" && a.ext === "anim") {
              for (const f of animFiles("controller")) {
                const c = JSON.parse(fs.readFileSync(abs(f), "utf8"));
                const swaps = Object.entries(c.overrides ?? {}).some(([o, x]) => o === a.name || x === a.name);
                if (!(c.states ?? []).includes(a.name) && !swaps) continue;
                c.states = (c.states ?? []).map((x) => (x === a.name ? to : x)); if (c.default === a.name) c.default = to;
                // (its transitions, its place in the graph, its settings and its Sub-State Machine follow too)
                for (const t of c.transitions ?? []) { if (t.from === a.name) t.from = to; if (t.to === a.name) t.to = to; }
                for (const k of ["graph", "info", "groups"]) if (c[k]?.[a.name] !== undefined) { c[k][to] = c[k][a.name]; delete c[k][a.name]; }
                // (an Override Controller's swaps follow: the clip swapped, the clip swapped in)
                if (swaps) c.overrides = Object.fromEntries(Object.entries(c.overrides).map(([o, x]) => [o === a.name ? to : o, x === a.name ? to : x]));
                fs.writeFileSync(abs(f), JSON.stringify(c, null, 1) + "\n"); written.push(f);
              }
              try { const c = JSON.parse(fs.readFileSync(abs(b.file), "utf8")); if (c.name !== undefined) { c.name = to; fs.writeFileSync(abs(b.file), JSON.stringify(c, null, 1) + "\n"); } } catch { /* not JSON: renamed as it is */ }
            }
            // a controller renamed: its Override Controllers follow (their `base`)
            if (a.dir === "animations" && a.ext === "controller") for (const f of animFiles("controller")) {
              try { const c = JSON.parse(fs.readFileSync(abs(f), "utf8")); if (c.base !== a.name) continue; c.base = to; fs.writeFileSync(abs(f), JSON.stringify(c, null, 1) + "\n"); written.push(f); } catch { /* not JSON */ }
            }
            fs.renameSync(abs(`assets/${a.dir}/${a.sub}${a.name}.${a.ext}`), abs(dest));
            if (a.dir === "scenes" && fs.existsSync(abs(OPEN)) && fs.readFileSync(abs(OPEN), "utf8").trim() === a.name) { fs.writeFileSync(abs(OPEN), to + "\n"); written.push(OPEN); }
            written.unshift(`assets/${a.dir}/${a.sub}${a.name}.${a.ext}`, dest);
            written.push(...[provenance((all) => { const k = `${a.dir}/${a.sub}${a.name}.${a.ext}`; if (k in all) { all[`${a.dir}/${a.sub}${to}.${a.ext}`] = all[k]; delete all[k]; } }), manifest()].filter(Boolean));
            return answer(res, b, { ok: true, written, file: dest });
          }
          if (url === "move") {
            const to = folderOf(b.to), list = Array.isArray(b.files) ? b.files.map(String) : [String(b.file)];
            if (!to) return json(res, { ok: false, error: "no such folder under assets/" });
            // every file checked first: all of them move, or none
            const moves = [];
            for (const file of list) {
              const a = parse(file);
              if (!a) return json(res, { ok: false, error: `no asset ${file}` });
              const home = `assets/${a.dir}`;
              if (to !== home && !(nests(a.dir) && to.startsWith(home + "/"))) return json(res, { ok: false, error: nests(a.dir) ? `${a.name} stays in ${home} or a folder inside it: the game loads it from there` : `${a.name} stays in ${home}: the open scene is read from there` });
              const dest = `${to}/${a.name}.${a.ext}`;
              if (dest === file) continue;
              if (fs.existsSync(abs(dest)) || moves.some((m) => m.dest === dest)) return json(res, { ok: false, error: `${dest} is there already` });
              moves.push({ a, file, dest, sub: to === home ? "" : to.slice(home.length + 1) + "/" });
            }
            if (!moves.length) return json(res, { ok: true, written: [], files: [] });
            for (const m of moves) fs.renameSync(abs(m.file), abs(m.dest));
            const written = [...moves.flatMap((m) => [m.file, m.dest]), provenance((all) => { for (const { a, sub } of moves) { const k = `${a.dir}/${a.sub}${a.name}.${a.ext}`; if (k in all) { all[`${a.dir}/${sub}${a.name}.${a.ext}`] = all[k]; delete all[k]; } } }), manifest()].filter(Boolean);
            return answer(res, b, { ok: true, written, file: moves[0].dest, files: moves.map((m) => m.dest) });
          }
          if (url === "folder/new") {
            const parent = folderOf(b.parent ?? "assets"), name = String(b.name ?? "").trim();
            if (!parent) return json(res, { ok: false, error: "no such folder under assets/" });
            if (!NAME.test(name)) return json(res, { ok: false, error: `"${name}": letters, digits, _ - . ( ) and spaces only, 64 at most` });
            const dir = `${parent}/${name}`;
            if (fs.existsSync(abs(dir))) return json(res, { ok: false, exists: true, error: `${dir} is there already` });
            fs.mkdirSync(abs(dir), { recursive: true }); fs.writeFileSync(abs(`${dir}/.gitkeep`), "");
            return answer(res, b, { ok: true, written: [`${dir}/.gitkeep`], dir, loaded: LOADED.has(dir.split("/")[1]) || (parent === "assets" && name in DIRS) });
          }
          if (url === "folder/delete") {
            const dir = folderOf(b.dir);
            if (!dir || dir === "assets") return json(res, { ok: false, error: "no such folder under assets/" });
            if (KEPT.has(dir)) return json(res, { ok: false, error: `${dir} is a folder the game or the editor reads: it stays` });
            const info = folderInfo(dir);
            if (info.used.length) return json(res, { ok: false, used: info.used, error: `files in it are used: ${info.used.slice(0, 4).join(", ")}${info.used.length > 4 ? "…" : ""}` });
            const stamp = new Date().toISOString().replace(/[:.]/g, "-"), keep = path.join(path.resolve(trashDir), stamp, dir);
            fs.mkdirSync(path.dirname(keep), { recursive: true });
            fs.cpSync(abs(dir), keep, { recursive: true }); fs.rmSync(abs(dir), { recursive: true });
            const written = [...info.list.map((f) => `${dir}/${f}`), provenance((all) => { for (const k of Object.keys(all)) if (`assets/${k}`.startsWith(dir + "/")) delete all[k]; })].filter(Boolean);
            return answer(res, b, { ok: true, written, kept: path.relative(root(), keep), files: info.files, dirs: info.dirs });
          }
          if (url === "model/apply") {
            const a = parse(b.file);
            if (!a || a.dir !== "models" || !fs.existsSync(abs(b.file))) return json(res, { ok: false, error: `no model ${b.file}` });
            const t = await modelTools(); if (!t) return json(res, { ok: false, error: "the kit's glTF tools are not installed (kit: yarn install)" });
            // the version before kept, as a delete keeps it (the Studio keeps it too)
            const stamp = new Date().toISOString().replace(/[:.]/g, "-"), keep = path.join(path.resolve(trashDir), stamp, b.file);
            fs.mkdirSync(path.dirname(keep), { recursive: true }); fs.copyFileSync(abs(b.file), keep);
            let done;
            try { done = await t.applySettings(abs(b.file), { scale: b.scale, simplify: b.simplify, maxTexture: b.maxTexture, clips: b.clips }); }
            catch (e) { fs.copyFileSync(keep, abs(b.file)); return json(res, { ok: false, error: String(e.message ?? e) }); }
            if (!done.length) return answer(res, b, { ok: true, written: [], done, note: "nothing to change" });
            const day = new Date().toISOString().slice(0, 10);
            const written = [b.file, provenance((all) => { const k = `${a.dir}/${a.sub}${a.name}.${a.ext}`; if (k in all) all[k] = `${all[k]} · import settings ${day}: ${done.join(", ")}`; })].filter(Boolean);
            return answer(res, b, { ok: true, written, done, kept: path.relative(root(), keep) });
          }
          if (url === "delete") {
            const a = parse(b.file);
            if (!a) return json(res, { ok: false, error: `no asset ${b.file}` });
            if (a.dir === "scenes" && fs.existsSync(abs(OPEN)) && fs.readFileSync(abs(OPEN), "utf8").trim() === a.name) return json(res, { ok: false, error: `${a.name} is the open scene: open another first` });
            const used = a.dir === "scenes" ? [] : [...inData(a, b.file), ...inCode(a.name)];
            if (used.length) return json(res, { ok: false, used, error: `${a.name} is used: ${used.join(", ")}` });
            const stamp = new Date().toISOString().replace(/[:.]/g, "-"), keep = path.join(path.resolve(trashDir), stamp, b.file);
            fs.mkdirSync(path.dirname(keep), { recursive: true });
            fs.copyFileSync(abs(b.file), keep); fs.rmSync(abs(b.file)); // (node_modules may be on another disk: no rename)
            const written = [b.file, provenance((all) => delete all[`${a.dir}/${a.sub}${a.name}.${a.ext}`]), manifest()].filter(Boolean);
            return answer(res, b, { ok: true, written, kept: path.relative(root(), keep) });
          }
          return json(res, { ok: false, error: `no /__assets/${url}` }, 404);
        } catch (e) { return json(res, { ok: false, error: String(e?.message ?? e) }, 500); }
      });
    },
  };
}

/** a TrueType / OpenType font (sfnt) as WOFF 1.0 (W3C): the same tables, each zlib-packed when that makes it smaller */
export function sfntToWoff(ttf) {
  const flavor = ttf.readUInt32BE(0);
  if (![0x00010000, 0x4f54544f, 0x74727565].includes(flavor)) throw new Error("no TrueType / OpenType header");
  const n = ttf.readUInt16BE(4), tables = [];
  for (let i = 0; i < n; i++) {
    const o = 12 + i * 16, tag = ttf.readUInt32BE(o), checksum = ttf.readUInt32BE(o + 4), off = ttf.readUInt32BE(o + 8), len = ttf.readUInt32BE(o + 12);
    const data = ttf.subarray(off, off + len), z = zlib.deflateSync(data);
    tables.push({ tag, checksum, origLength: len, data: z.length < len ? z : data });
  }
  const pad4 = (x) => (x + 3) & ~3;
  let at = 44 + n * 20; const dir = Buffer.alloc(n * 20), parts = [];
  let total = 12 + n * 16;
  tables.forEach((t, i) => {
    dir.writeUInt32BE(t.tag, i * 20); dir.writeUInt32BE(at, i * 20 + 4); dir.writeUInt32BE(t.data.length, i * 20 + 8);
    dir.writeUInt32BE(t.origLength, i * 20 + 12); dir.writeUInt32BE(t.checksum, i * 20 + 16);
    const padded = Buffer.alloc(pad4(t.data.length)); t.data.copy(padded); parts.push(padded); at += padded.length; total += pad4(t.origLength);
  });
  const head = Buffer.alloc(44);
  head.writeUInt32BE(0x774f4646, 0); head.writeUInt32BE(flavor, 4); head.writeUInt32BE(at, 8); head.writeUInt16BE(n, 12);
  head.writeUInt32BE(total, 16); head.writeUInt16BE(1, 20);
  return Buffer.concat([head, dir, ...parts]);
}
