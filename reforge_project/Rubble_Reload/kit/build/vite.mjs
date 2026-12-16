// vite.mjs — the shared Vite setup for a kit project (lifted from v2's vite.config.ts). The build emits the code as
// one chunk and every asset (glb, webp, png, mp3, env, woff) as a file; build/pack.mjs then turns dist/ into the
// single HTML. In the code an asset URL is `__pkAsset("assets/<file>")`, which the packed page's bootstrap defines.
// No top-level await anywhere in a project: in one flattened chunk it would pause module evaluation while Babylon's
// lazy shader imports resolve against bindings that are not initialised yet.
// usage (project vite.config.ts): export default defineConfig(kitConfig({ port: 5190, editable: { config: "assets/config.json" } }))
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { VARIANT_ID, variantPath, readVariant, variantProblems, applyVariant } from "./variants.mjs";

// WebGL only: Babylon's materials lazy-import their WGSL (WebGPU) shaders next to the GLSL ones, and the single chunk
// inlines every dynamic import. The WGSL modules become empty in the build.
export const noWebGPUShaders = {
  name: "no-webgpu-shaders",
  apply: "build",
  enforce: "pre",
  resolveId: (id) => (/\/ShadersWGSL\//.test(id) ? "\0empty-wgsl" : null),
  load: (id) => (id === "\0empty-wgsl" ? "export {};" : null),
};

/**
 * Dev only: the edit mode saves the project's data files through POST /__edit/save { writes: [{ file, text, option? }] }:
 * every file of one save in one request, written together (one page reload after it, not one per file). Only the files
 * named in `editable` ({ key: relative path }), only valid JSON; a file whose text is unchanged is not rewritten; the
 * previous version of each written file goes to `backupDir` first, all with the save's one stamp, and POST /__edit/undo
 * puts back the files of the newest stamp (exactly the last save that changed something).
 * Every /__edit request needs the header `x-pk-edit: 1` (a page elsewhere cannot send it without a CORS preflight, which
 * Vite allows for localhost origins only) and, when the browser sends one, an Origin on this server's own host.
 * One writer (D-097, Q-E-2): while `lockFile` exists (the Studio writes it for an agent turn) every request that writes
 * (save, undo, option apply / delete) answers 423; GET /__edit/lock gives the state, and the open editor is told of each
 * change at once through Vite's websocket (custom event `pk-edit:lock`, `{ locked }`).
 * One editor page (Q-E-9, D-102): each `?edit` page sends its id in the header `x-pk-page` and says hello when it opens
 * (POST /__edit/hello { takeover }); the newest page saves, a write from an older one answers 409 `{ superseded: true }`,
 * and the older page is told at once (custom event `pk-edit:page`, `{ page }`: the newest page's id). A request with no
 * page id (the Studio's own server-side save for Tune) is not a page: it is never superseded (the lock still holds it).
 * Undo save after another writer (Q-S5-1, D-103): each stamp keeps what that save wrote (`.written-<stamp>.json`, a hash
 * per file); Undo save puts the files back only when every one still holds what the save wrote, else 409 `{ changed }`.
 * The config's description (Q-E-7, D-102): GET /__edit/spec answers the `config.spec.json` beside the config file.
 * The Animation window's files (scene/keyclips.ts): a write `{ file: "anim", path, text }` writes a clip or a controller,
 * `assets/animations/<folders>/<name>.anim | .controller` (only there, only JSON), backed up and undone as the others (its
 * backup named `anim@<the path in hex>-<stamp>.json`: no dash in the key, as the stamp follows the first one);
 * `{ file: "anim", path, remove: true }` removes one (backed up: Undo save brings it back). A file a save makes that was
 * not there is named in its record (`__created`): Undo save removes it again, when it still holds what that save wrote.
 * The baked lighting (scene/lightmap.ts): POST /__edit/lightmap { folder, png (base64), data (LightingData's text) } writes
 * `assets/lightmaps/<folder>/Lightmap-0_comp_shadowmask.png` and `LightingData.json` (Generate Lighting); { folder,
 * remove: true } takes them away (Clear Baked Data); the files before go to `backupDir` either way.
 */
export const LOCKED = "AI is working — save after it stops";
export const SUPERSEDED = "This project is open in another editor — reload to edit here";
export const CHANGED = "Changed since your last save: use Versions to go back";
export function editSave(editable, backupDir = "node_modules/.cache/pk-edit", lockFile = ".studio/agent.lock") {
  const keys = Object.keys(editable);
  if (!keys.length) return { name: "edit-save", apply: "serve" }; // a project with no editable data has no edit endpoints
  const json = (res, v, status = 200) => { res.statusCode = status; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
  const stampOf = (f) => f.slice(f.indexOf("-") + 1, -5);
  const newStamp = () => new Date().toISOString().replace(/[:.]/g, "-");
  const lockAbs = path.resolve(lockFile), locked = () => fs.existsSync(lockAbs);
  // what a stamp wrote (Q-S5-1): a hash of each file's text, beside the backups (a name no editable key's backup matches)
  const hash = (text) => crypto.createHash("sha256").update(text).digest("hex");
  const manifestOf = (stamp) => path.join(path.resolve(backupDir), `.written-${stamp}.json`);
  // (the folder made first: a save that only makes new files, the first in a fresh project, has made no backup to make it)
  const record = (stamp, wrote) => { if (!Object.keys(wrote).length) return; fs.mkdirSync(path.dirname(manifestOf(stamp)), { recursive: true }); fs.writeFileSync(manifestOf(stamp), JSON.stringify(wrote)); };
  // the newest editor page (Q-E-9), kept beside the backups so a restarted dev server still knows it
  const pageFile = path.join(path.resolve(backupDir), ".page");
  let newest = null;
  try { newest = fs.readFileSync(pageFile, "utf8").trim() || null; } catch { /* no page yet */ }
  // the files a quiet save wrote, until when Vite's reload for them is held (and the page that saved)
  const quiet = new Map(); let tellTimer;
  // the files a quiet save or the lightmap call took away (a Render Texture deleted, Clear Baked Data), until when Vite's
  // reload for them is held: a deleted module reloads every page, the editor's unsaved edits with it (found by E193)
  const removed = new Map();
  // an animation file's write: its path checked, its backup key carrying the path
  const ANIM_PATH = /^assets\/animations\/(?:[^/.][^/]*\/)*[A-Za-z0-9_][A-Za-z0-9_ .()-]{0,63}\.(anim|controller|timeline)$/;
  // a character's rig (scene/humanoid.ts: its humanoid parts, the limbs IK drives), saved next to its model as the
  // animation files are (backed up, undone); the build never imports it (gen-manifest takes models' glb files only)
  const RIG_PATH = /^assets\/models\/(?:[^/.][^/]*\/)*[A-Za-z0-9_][A-Za-z0-9_ .()-]{0,63}\.rig\.json$/;
  // an A/B variant's file (variants.mjs): saved like the animation files (backed up, undone, made and removed), by its path
  const VARIANT_PATH = /^assets\/variants\/[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?\.json$/;
  // a Render Texture (scene/rendertex.ts): its size and Filter Mode, saved like the animation files
  const RT_PATH = /^assets\/textures\/(?:[^/.][^/]*\/)*[A-Za-z0-9_][A-Za-z0-9_ .()-]{0,63}\.renderTexture$/;
  const pathed = (p) => typeof p === "string" && (ANIM_PATH.test(p) || VARIANT_PATH.test(p) || RT_PATH.test(p)) && !/^assets\/variants\/main\.json$/.test(p);
  const animKey = (p) => `anim@${Buffer.from(p).toString("hex")}`;
  /** what a page and the Studio are told: an animation file by its path, the others by their key */
  const shown = (key) => (key.startsWith("anim@") ? Buffer.from(key.slice(5), "hex").toString("utf8") : key);
  const fileOf = (key) => (key.startsWith("anim@") ? path.resolve(Buffer.from(key.slice(5), "hex").toString("utf8")) : path.resolve(editable[key]));
  const pageOf = (req) => { const p = req.headers["x-pk-page"]; return typeof p === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(p) ? p : null; };
  // what each save wrote, by the id the page sent: a page reloaded by Vite before the answer arrived asks again (Q-E-3)
  const results = new Map();
  const keep = (id, r) => { if (typeof id !== "string" || id.length > 64) return; results.set(id, r); if (results.size > 20) results.delete(results.keys().next().value); };
  const bodies = new WeakMap();
  const body = (req) => {
    if (!bodies.has(req)) bodies.set(req, new Promise((ok, bad) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => ok(b)); req.on("error", bad); req.on("aborted", () => bad(new Error("request interrupted"))); }));
    return bodies.get(req);
  };
  // The body may arrive slowly. Reserve the actual write only after it is complete, then check the current owner.
  // Turn startup sets agent.lock first and waits for this short reservation: neither process can write over the other.
  const writerFile = path.join(path.dirname(lockAbs), "editor-write.lock");
  const beginWrite = (req) => {
    fs.mkdirSync(path.dirname(writerFile), { recursive: true });
    if (fs.existsSync(writerFile)) {
      let alive = true;
      try { const { pid } = JSON.parse(fs.readFileSync(writerFile, "utf8")); if (Number.isInteger(pid) && pid > 0) { try { process.kill(pid, 0); } catch (e) { if (e.code === "ESRCH") alive = false; } } } catch { /* cannot prove it stale */ }
      if (alive) throw Object.assign(new Error("Another save is finishing: try again"), { status: 409 });
      fs.rmSync(writerFile, { force: true });
    }
    // Publish complete ownership atomically: a killed process must not leave an empty, ownerless reservation.
    const temp = writerFile + "." + crypto.randomUUID();
    try {
      fs.writeFileSync(temp, JSON.stringify({ pid: process.pid }), { flag: "wx" });
      fs.linkSync(temp, writerFile);
    } finally { fs.rmSync(temp, { force: true }); }
    const release = () => fs.rmSync(writerFile, { force: true });
    if (locked()) { release(); throw Object.assign(new Error(LOCKED), { status: 423, locked: true }); }
    const page = pageOf(req);
    if (page && newest && page !== newest) { release(); throw Object.assign(new Error(SUPERSEDED), { status: 409, superseded: true }); }
    return release;
  };
  const guard = (fn, writing = false) => async (req, res) => {
    let release;
    try {
      if (writing) { await body(req); release = beginWrite(req); }
      const out = await fn(req, res);
      if (!res.writableEnded) json(res, out);
    } catch (e) { if (!res.writableEnded) json(res, { ok: false, error: String(e.message ?? e), ...e.locked && { locked: true }, ...e.superseded && { superseded: true } }, e.status ?? 400); }
    finally { release?.(); }
  };
  return {
    name: "edit-save",
    apply: "serve",
    // a quiet save (the editor page shows it already: a move, a material's value, the config, a new bake): Vite's own reload
    // of every page for the written files is held for those files (a few seconds); the other pages are told instead
    // (`pk-edit:data`: a game page, the Studio's preview, reloads itself; the editor page that saved does not). Vite's
    // `hotUpdate` (Vite 7 calls a plugin's handleHotUpdate only when it has no hotUpdate, and for changes only): changes,
    // new files and files the editor took away (a Render Texture deleted, Clear Baked Data: a deleted module reloads
    // every page, the editor's unsaved edits with it; found by E193 and E195)
    hotUpdate({ type, file, modules, server }) {
      if (this.environment?.name !== "client") return;
      const abs = path.resolve(file), graph = this.environment.moduleGraph;
      // the modules made stale all the same (a page that reloads gets the new file, not Vite's cached one), and the globs
      // that list them; then the other pages told (after that, not at the write: they would reload onto the cached file);
      // no update sent
      const hold = (page) => {
        for (const m of modules) { graph.invalidateModule(m); for (const i of m.importers) graph.invalidateModule(i); }
        clearTimeout(tellTimer); tellTimer = setTimeout(() => server.ws.send({ type: "custom", event: "pk-edit:data", data: { page } }), 200);
        return [];
      };
      if (type === "delete") {
        const g = removed.get(abs); removed.delete(abs);
        return g && Date.now() <= g.until ? hold(g.page) : undefined;
      }
      // the mark is kept till it runs out: the watcher may report one write twice; only the save's own write: another one
      // to the file meanwhile (the Studio's Restore, the agent) reloads as always
      const q = quiet.get(abs);
      let same = false; try { same = !!q && Date.now() < q.until && fs.readFileSync(abs, "utf8") === q.text; } catch { /* gone */ }
      if (q && !same) quiet.delete(abs);
      if (!same) return;
      if (q.told) { for (const m of modules) graph.invalidateModule(m); return []; }
      q.told = true; return hold(q.page);
    },
    configureServer(server) {
      // Compatibility with an interrupted reservation made before atomic publication. No handler in this new server
      // has acquired a reservation yet; valid live owners from another server are retained and still refuse writes.
      try {
        const owner = JSON.parse(fs.readFileSync(writerFile, "utf8"));
        if (!Number.isInteger(owner?.pid) || owner.pid <= 0) fs.rmSync(writerFile, { force: true });
      } catch { if (fs.existsSync(writerFile)) fs.rmSync(writerFile, { force: true }); }
      // the lock's file is watched on its own (it is in no module graph, so Vite reloads nothing for it)
      let was = locked();
      const tell = () => { const now = locked(); if (now !== was) { was = now; server.ws.send({ type: "custom", event: "pk-edit:lock", data: { locked: now } }); } };
      server.watcher.add(lockAbs);
      server.watcher.on("all", (_e, file) => { if (path.resolve(file) === lockAbs) tell(); });
      server.middlewares.use("/__edit/", (req, res, next) => {
        const origin = req.headers.origin;
        if (req.headers["x-pk-edit"] !== "1" || (origin && new URL(origin).host !== req.headers.host)) return json(res, { ok: false, error: "edit requests come from the edit mode only" }, 403);
        const writes = /^\/?(save|undo|opt\/apply|opt\/delete|lightmap)\b/.test(req.url);
        if (writes && locked()) return json(res, { ok: false, locked: true, error: LOCKED }, 423);
        // an older editor page: its layout in memory would drop the newest page's saved moves (Q-E-9)
        const page = pageOf(req);
        if (writes && page && newest && page !== newest) return json(res, { ok: false, superseded: true, error: SUPERSEDED }, 409);
        next();
      });
      // an editor page opens: a page the director opened (or reloaded) takes over; one Vite reloaded after a file changed
      // (`takeover: false`) keeps what it was, so a save in the newest page does not hand the editor to an older one
      server.middlewares.use("/__edit/hello", async (req, res) => {
        const page = pageOf(req);
        if (req.method !== "POST" || !page) return json(res, { ok: false, error: "bad request" }, 400);
        let takeover = true; try { takeover = JSON.parse((await body(req)) || "{}").takeover !== false; } catch { /* a takeover */ }
        if (takeover || !newest) {
          newest = page;
          try { fs.mkdirSync(path.dirname(pageFile), { recursive: true }); fs.writeFileSync(pageFile, page); } catch { /* kept in memory */ }
          server.ws.send({ type: "custom", event: "pk-edit:page", data: { page } });
        }
        json(res, { ok: true, page: newest, superseded: newest !== page });
      });
      // Re:Forge's Help › About (editor/splash.ts): the kit this project runs (its version, and the commit it was copied
      // from, kit/KIT_COMMIT; the platform's own checkout: its git commit), Babylon's, Vite's and Node's versions
      server.middlewares.use("/__edit/about", guard(async () => {
        const kitDir = path.resolve(import.meta.dirname, ".."); // (not import.meta.url's pathname: paths.guard.test.ts)
        const read = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
        let commit = null, dirty = false;
        try { const t = fs.readFileSync(path.join(kitDir, "KIT_COMMIT"), "utf8").trim(); commit = t.split(/\s+/)[0] || null; dirty = /uncommitted/.test(t); } catch { /* the platform's checkout */ }
        if (!commit) {
          try {
            const { execFileSync } = await import("node:child_process");
            commit = execFileSync("git", ["-C", kitDir, "rev-parse", "HEAD"], { encoding: "utf8", timeout: 3000 }).trim();
            dirty = execFileSync("git", ["-C", kitDir, "status", "--porcelain", "--", "."], { encoding: "utf8", timeout: 3000 }).trim().length > 0;
          } catch { /* no git */ }
        }
        const ver = (name) => read(path.resolve("node_modules", name, "package.json"))?.version ?? null;
        return { ok: true, kit: { version: read(path.join(kitDir, "package.json"))?.version ?? null, commit, dirty }, babylon: ver("@babylonjs/core"), vite: ver("vite"), node: process.versions.node };
      }));
      // the config's description beside the config file (Q-E-7): the editor's Config form reads it (none: { spec: null })
      server.middlewares.use("/__edit/spec", guard(async () => {
        const f = editable.config && path.join(path.dirname(path.resolve(editable.config)), "config.spec.json");
        return { ok: true, spec: f && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null };
      }));
      // an A/B variant's values (variants.mjs) for ?variant=<id> on a game page (scene/variant.ts): the file as it is now,
      // with what no longer fits the settings list named (the page applies the values that still do)
      server.middlewares.use("/__edit/variant", guard(async (req) => {
        const id = new URL(req.url, "http://x").searchParams.get("id") ?? "";
        if (!VARIANT_ID.test(id)) throw new Error(`not a variant name: ${JSON.stringify(id)}`);
        const configRel = path.relative(process.cwd(), path.resolve(editable.config ?? "assets/config.json")).split(path.sep).join("/");
        const v = readVariant(process.cwd(), id, configRel);
        if (!v) throw new Error(`no variant ${id}`);
        const dir = path.dirname(path.resolve(configRel));
        const read = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
        return { ok: true, variant: v, problems: variantProblems(read(path.join(dir, "config.spec.json")) ?? {}, read(path.resolve(configRel)) ?? {}, v) };
      }));
      // the edits a page has not saved yet (editor.ts, draftmerge.ts): kept beside the backups as the page goes, so a page
      // that closes, crashes or is reloaded by Vite while the agent works loses nothing; the next page offers them back.
      // One file per page load (`load`: a Vite reload keeps the page's id, not its edits), so a later page's edits never
      // write over an earlier one's still waiting. GET: every draft (oldest first) and each of their files as it is on disk
      // now (to merge over); POST: the newest page's draft (allowed while the agent works: it writes no project file);
      // POST /clear { loads }: those drafts gone (saved, put back or thrown away).
      const draftDir = path.resolve(backupDir), LOAD = /^[A-Za-z0-9_-]{1,40}$/;
      const draftOf = (load) => path.join(draftDir, `.draft-${load}.json`);
      // Codex's audit of SK (P2s): a draft belongs to the scene open when it was kept (the layout key means that scene's
      // layout), and is offered only while that scene is open again; a file is read only where its real path is inside
      // the project (a link out of it is not followed); a draft is written whole or not at all (a new file, then renamed)
      const openScene = () => { try { return fs.readFileSync(path.resolve("assets/scenes/.open"), "utf8").trim(); } catch { return ""; } };
      const inside = (abs) => { try { const root = fs.realpathSync(process.cwd()), real = fs.realpathSync(abs); return real === root || real.startsWith(root + path.sep); } catch { return false; } };
      server.middlewares.use("/__edit/draft", guard(async (req) => {
        if (req.method === "GET") {
          const files = fs.existsSync(draftDir) ? fs.readdirSync(draftDir).filter((f) => /^\.draft-[A-Za-z0-9_-]+\.json$/.test(f)) : [];
          const scene = openScene();
          const drafts = files.map((f) => { try { return JSON.parse(fs.readFileSync(path.join(draftDir, f), "utf8")); } catch { return null; } }).filter((d) => d && (d.scene ?? "") === scene).sort((a, b) => a.at - b.at);
          const seen = new Set(), disk = [];
          for (const w of drafts.flatMap((d) => d.writes ?? [])) {
            const key = `${w.file}|${w.path ?? ""}`; if (seen.has(key)) continue; seen.add(key);
            const abs = w.file === "anim" ? (pathed(w.path ?? "") ? path.resolve(w.path) : null) : editable[w.file] ? path.resolve(editable[w.file]) : null;
            disk.push({ file: w.file, path: w.path, text: abs && fs.existsSync(abs) && inside(abs) ? fs.readFileSync(abs, "utf8") : null });
          }
          return { ok: true, drafts, disk };
        }
        if (req.method !== "POST") throw new Error("bad request");
        const page = pageOf(req);
        if (page && newest && page !== newest) return { ok: false, superseded: true }; // an older page's edits are not the project's
        const b = JSON.parse(await body(req));
        if (req.url.replace(/^\//, "").split("?")[0] === "clear") {
          for (const l of Array.isArray(b.loads) ? b.loads : []) if (typeof l === "string" && LOAD.test(l)) fs.rmSync(draftOf(l), { force: true });
          return { ok: true };
        }
        const ok = (list) => Array.isArray(list) && list.every((w) => w && typeof w.text === "string" && (w.file === "anim" ? pathed(w.path) : !!editable[w.file]));
        if (typeof b.load !== "string" || !LOAD.test(b.load) || !ok(b.writes) || !b.writes.length || !ok(b.base ?? [])) throw new Error("bad request");
        fs.mkdirSync(draftDir, { recursive: true });
        const tmp = `${draftOf(b.load)}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify({ at: Date.now(), load: b.load, page, scene: openScene(), parts: Array.isArray(b.parts) ? b.parts.map(String).slice(0, 20) : [], writes: b.writes, base: b.base ?? [] }));
        fs.renameSync(tmp, draftOf(b.load));
        return { ok: true };
      }));
      server.middlewares.use("/__edit/lock", (_req, res) => json(res, { ok: true, locked: locked() }));
      // the asset files' sizes and the last packed build for the Project panel (src/editor/project.ts): every file under
      // assets/ by its path, the budget's html (budget.config.mjs: its path and limit, else dist/index.html and 3.5 MB);
      // read only, so every project has it (the writes of assetsEdit not needed)
      server.middlewares.use("/__edit/sizes", guard(async () => {
        const files = {}, root = process.cwd();
        const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith(".")) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else files[path.relative(root, p).split(path.sep).join("/")] = fs.statSync(p).size; } };
        if (fs.existsSync(path.resolve("assets"))) walk(path.resolve("assets"));
        let cfg = {};
        try { const f = path.resolve("budget.config.mjs"); if (fs.existsSync(f)) cfg = (await import(`${new URL(`file://${f}`).href}?t=${Date.now()}`)).default ?? {}; } catch { /* the defaults */ }
        const html = path.resolve(cfg.html ?? "dist/index.html"), st = fs.existsSync(html) ? fs.statSync(html) : null;
        return { ok: true, files, build: st ? { bytes: st.size, at: st.mtimeMs, file: path.relative(root, html) } : null, limit: cfg.limit ?? 3_500_000 };
      }));

      // the project's reference images for the colour picker's eyedropper (src/editor/colorpicker.ts): every picture under
      // references/ by its path (Vite serves them as they are in dev), the top folder's first; read only
      server.middlewares.use("/__edit/refs", guard(async () => {
        const out = [], root = process.cwd(), top = path.resolve("references");
        const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith(".") || out.length >= 500) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(png|jpe?g|webp|gif)$/i.test(e.name)) out.push({ path: path.relative(root, p).split(path.sep).join("/"), bytes: fs.statSync(p).size }); } };
        if (fs.existsSync(top)) walk(top);
        const depth = (x) => x.path.split("/").length;
        out.sort((a, b) => depth(a) - depth(b) || a.path.localeCompare(b.path));
        return { ok: true, images: out };
      }));

      server.middlewares.use("/__edit/result", (req, res) => {
        const r = results.get(new URL(req.url, "http://x").searchParams.get("id"));
        json(res, r ? { ok: true, ...r } : { ok: false, error: "no such save" });
      });
      server.middlewares.use("/__edit/undo", guard(async (req, res) => {
        let id; try { id = JSON.parse((await body(req)) || "{}").id; } catch { /* no id */ }
        const dir = path.resolve(backupDir);
        const re = new RegExp(`^(${keys.join("|")}|anim@[0-9a-f]+)-.*\\.json$`);
        const list = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => re.test(f)).sort((a, b) => (stampOf(a) < stampOf(b) ? 1 : -1)) : [];
        // a save that only made new files has a record and no backup: its stamp counts too
        const madeOnly = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.startsWith(".written-")).map((f) => f.slice(9, -5)).filter((st) => { try { return (JSON.parse(fs.readFileSync(manifestOf(st), "utf8")).__created ?? []).length > 0; } catch { return false; } }) : [];
        const stamps = [...new Set([...list.map(stampOf), ...madeOnly])].sort().reverse();
        if (req.method !== "POST" || !stamps.length) return json(res, { ok: false, error: "no saved backup" });
        const restored = [], last = stamps[0];
        const files = list.filter((x) => stampOf(x) === last).map((f) => ({ f, file: f.startsWith("anim@") ? f.slice(0, f.indexOf("-")) : keys.find((k) => f.startsWith(k + "-")) }));
        // only over what that save wrote (Q-S5-1): an AI turn, a Restore or a hand edit since would be reverted silently.
        // A stamp with no record (a backup from before it) cannot be checked: refused the same way
        let wrote = null; try { wrote = JSON.parse(fs.readFileSync(manifestOf(last), "utf8")); } catch { /* no record */ }
        const made = wrote?.__created ?? [];
        const now = (file) => { try { return hash(fs.readFileSync(fileOf(file), "utf8")); } catch { return null; } };
        const changed = [...files.map(({ file }) => file), ...made].filter((file) => !wrote || wrote[file] !== now(file));
        if (changed.length) return json(res, { ok: false, changed: changed.map(shown), error: CHANGED }, 409);
        for (const { f, file } of files) {
          fs.copyFileSync(path.join(dir, f), fileOf(file));
          fs.rmSync(path.join(dir, f));
          restored.push(shown(file));
        }
        // the files that save made: not there before it, so not there after its undo
        for (const file of made) { fs.rmSync(fileOf(file), { force: true }); restored.push(shown(file)); }
        fs.rmSync(manifestOf(last), { force: true });
        keep(id, { written: restored, undo: true });
        json(res, { ok: true, restored });
      }, true));
      // options (D-081 step 4): a named copy of the data files, assets/options/<name>/<file>.json next to the project's own
      // (never imported by the game, so never in the build). list / get / apply (the option becomes the project's data, the
      // old files go to the backup so Undo save puts them back) / delete.
      const optRoot = path.resolve(path.join(path.dirname(editable[keys[0]]), "options"));
      const optName = (n) => { if (typeof n !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(n)) throw new Error("bad option name"); return n; };
      server.middlewares.use("/__edit/opt/list", guard(async () => ({ ok: true, options: fs.existsSync(optRoot) ? fs.readdirSync(optRoot).filter((n) => fs.statSync(path.join(optRoot, n)).isDirectory()).map((n) => ({ name: n, files: fs.readdirSync(path.join(optRoot, n)).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)), mtime: fs.statSync(path.join(optRoot, n)).mtimeMs })) : [] })));
      server.middlewares.use("/__edit/opt/get", guard(async (req) => {
        const name = optName(new URL(req.url, "http://x").searchParams.get("name"));
        const dir = path.join(optRoot, name), out = { ok: true };
        for (const k of keys) { const f = path.join(dir, k + ".json"); if (fs.existsSync(f)) out[k] = JSON.parse(fs.readFileSync(f, "utf8")); }
        return out;
      }));
      server.middlewares.use("/__edit/opt/apply", guard(async (req) => {
        const b = JSON.parse(await body(req)), name = optName(b.name), dir = path.join(optRoot, name), done = [];
        const stamp = newStamp(), wrote = {};
        fs.mkdirSync(path.resolve(backupDir), { recursive: true });
        for (const k of keys) {
          const f = path.join(dir, k + ".json");
          if (!fs.existsSync(f)) continue;
          const abs = path.resolve(editable[k]);
          if (fs.existsSync(abs)) { fs.copyFileSync(abs, path.join(path.resolve(backupDir), `${k}-${stamp}.json`)); wrote[k] = hash(fs.readFileSync(f, "utf8")); }
          fs.copyFileSync(f, abs); done.push(k);
        }
        record(stamp, wrote);
        keep(b.id, { written: done });
        return { ok: true, applied: done };
      }, true));
      server.middlewares.use("/__edit/opt/delete", guard(async (req) => {
        const name = optName(JSON.parse(await body(req)).name);
        fs.rmSync(path.join(optRoot, name), { recursive: true, force: true });
        return { ok: true };
      }, true));
      server.middlewares.use("/__edit/save", guard(async (req) => {
        if (req.method !== "POST") throw new Error("bad request");
        const { writes, id, quiet: hush } = JSON.parse(await body(req));
        if (!Array.isArray(writes) || !writes.length) throw new Error("bad request");
        // check every write before touching any file: one bad file fails the whole save
        const plan = writes.map(({ file, text, option, path: p, remove }) => {
          if (file === "anim") {
            if (typeof p !== "string" || !(pathed(p) || RIG_PATH.test(p)) || p.split("/").includes("..")) throw new Error(`bad request (anim ${p})`);
            if (remove === true) return { file: animKey(p), text: "", abs: path.resolve(p), backup: true, remove: true };
            if (typeof text !== "string") throw new Error(`bad request (anim ${p})`);
            JSON.parse(text);
            return { file: animKey(p), text, abs: path.resolve(p), backup: true };
          }
          if (!editable[file] || typeof text !== "string") throw new Error(`bad request (${file})`);
          JSON.parse(text);
          // an option's file, not the project's: no backup (the option is itself a copy)
          const abs = option !== undefined && option !== null ? path.join(optRoot, optName(option), file + ".json") : path.resolve(editable[file]);
          return { file, text, abs, backup: option === undefined || option === null };
        });
        const stamp = newStamp(), written = [], unchanged = [], wrote = {}, created = [];
        for (const w of plan) {
          if (w.remove) {
            if (!fs.existsSync(w.abs)) { unchanged.push(w.file); continue; }
            fs.mkdirSync(path.resolve(backupDir), { recursive: true }); fs.copyFileSync(w.abs, path.join(path.resolve(backupDir), `${w.file}-${stamp}.json`));
            fs.rmSync(w.abs); wrote[w.file] = null; written.push(w.file);
            continue;
          }
          if (fs.existsSync(w.abs) && fs.readFileSync(w.abs, "utf8") === w.text) { unchanged.push(w.file); continue; }
          if (w.backup && !fs.existsSync(w.abs) && w.file.startsWith("anim@")) { created.push(w.file); wrote[w.file] = hash(w.text); }
          if (w.backup && fs.existsSync(w.abs)) { fs.mkdirSync(path.resolve(backupDir), { recursive: true }); fs.copyFileSync(w.abs, path.join(path.resolve(backupDir), `${w.file}-${stamp}.json`)); wrote[w.file] = hash(w.text); }
          fs.mkdirSync(path.dirname(w.abs), { recursive: true });
          fs.writeFileSync(w.abs, w.text);
          written.push(w.file);
        }
        record(stamp, created.length ? { ...wrote, __created: created } : wrote);
        keep(id, { written: written.map(shown), unchanged: unchanged.map(shown) });
        if (hush && written.length) for (const w of plan) if (written.includes(w.file)) { if (w.remove) removed.set(w.abs, { until: Date.now() + 4000, page: pageOf(req) }); else quiet.set(w.abs, { until: Date.now() + 4000, page: pageOf(req), told: false, text: w.text }); }
        return { ok: true, written: written.map(shown), unchanged: unchanged.map(shown), quiet: !!hush };
      }, true));
      server.middlewares.use("/__edit/lightmap", guard(async (req) => {
        if (req.method !== "POST") throw new Error("bad request");
        const { folder, png, data, remove } = JSON.parse(await body(req));
        if (typeof folder !== "string" || !/^[A-Za-z0-9_][A-Za-z0-9_ .()-]{0,63}$/.test(folder)) throw new Error("bad request (folder)");
        const dir = path.resolve("assets/lightmaps", folder), files = { png: path.join(dir, "Lightmap-0_comp_shadowmask.png"), data: path.join(dir, "LightingData.json") };
        const stamp = newStamp(), written = [];
        for (const f of Object.values(files)) if (fs.existsSync(f)) { fs.mkdirSync(path.resolve(backupDir), { recursive: true }); fs.copyFileSync(f, path.join(path.resolve(backupDir), `lightmap-${stamp}-${path.basename(f)}`)); }
        if (remove === true) {
          for (const f of Object.values(files)) if (fs.existsSync(f)) { removed.set(f, { until: Date.now() + 4000, page: pageOf(req) }); fs.rmSync(f); written.push(path.relative(process.cwd(), f)); }
          if (fs.existsSync(dir) && !fs.readdirSync(dir).length) fs.rmdirSync(dir);
          return { ok: true, written };
        }
        if (typeof png !== "string" || typeof data !== "string") throw new Error("bad request");
        const bytes = Buffer.from(png, "base64");
        if (bytes.length < 8 || bytes.readUInt32BE(0) !== 0x89504e47) throw new Error("bad request (not a PNG)");
        JSON.parse(data);
        fs.mkdirSync(dir, { recursive: true });
        // (quiet as a save: the editor page lays the bake on itself; marked longer, the watcher reports a new folder's files late)
        for (const [f, text] of [[files.png, bytes.toString("utf8")], [files.data, data]]) quiet.set(f, { until: Date.now() + 15000, page: pageOf(req), told: false, text });
        fs.writeFileSync(files.png, bytes); fs.writeFileSync(files.data, data);
        written.push(path.relative(process.cwd(), files.png), path.relative(process.cwd(), files.data));
        return { ok: true, written };
      }, true));
    },
  };
}

const KIT_ROOT = path.resolve(import.meta.dirname, "..");

/**
 * Build only: PK_VARIANT=<id> builds that A/B variant (variants.mjs): the config file's module is the config with the
 * variant's values set, and the page names its variant (<meta name="pk-variant">, so a shipped file can be traced back).
 * A variant whose values no longer fit the settings list (a setting gone, a value out of range) fails the build, never
 * ships half-changed. PK_VARIANT=main is the approved playable, named the same way. Unset: nothing changes.
 */
export function variantBuild(configFile = "assets/config.json", id = process.env.PK_VARIANT) {
  if (!id) return { name: "pk-variant", apply: "build" };
  if (id !== "main" && !VARIANT_ID.test(id)) throw new Error(`PK_VARIANT: not a variant name: ${JSON.stringify(id)}`);
  const project = process.cwd(), abs = path.resolve(configFile);
  const configRel = path.relative(project, abs).split(path.sep).join("/");
  return {
    name: "pk-variant",
    apply: "build",
    enforce: "pre",
    load(file) {
      if (id === "main" || path.resolve(file.split("?")[0]) !== abs) return null;
      const v = readVariant(project, id, configRel);
      if (!v) this.error(`PK_VARIANT=${id}: no ${variantPath(configRel, id)}`);
      const config = JSON.parse(fs.readFileSync(abs, "utf8"));
      let spec = {}; try { spec = JSON.parse(fs.readFileSync(path.join(path.dirname(abs), "config.spec.json"), "utf8")); } catch { /* none: every key is gone */ }
      const problems = variantProblems(spec, config, v);
      if (problems.length) this.error(`variant ${v.name} (${id}) does not fit the playable any more: ${problems.map((p) => p.message).join("; ")}`);
      return JSON.stringify(applyVariant(config, v));
    },
    transformIndexHtml: () => [{ tag: "meta", attrs: { name: "pk-variant", content: id }, injectTo: "head" }],
  };
}

/**
 * The whole Vite config of a kit project: one chunk, assets as files, `__pkAsset` URLs, WebGL only, edit-save.
 * The kit's TypeScript sources (src/: scene, systems, editor) are imported as `@pk/...`; their bare Babylon imports
 * resolve to the project's own node_modules (the kit installs no Babylon of its own), and the dev server may serve them.
 */
/** VID (D-200): __PK_QUALITY__, whether src/scene/quality.ts may be in the build: always on the dev server; in a build,
 * for a video (assets/render.json kind "video") or a playable whose render.json turns a single effect on. Off, the
 * quality code is dropped from the shipped file (a playable with no effects carries none of it). */
export function qualityFlag(project) {
  let file = null;
  try { file = JSON.parse(fs.readFileSync(path.join(project, "assets/render.json"), "utf8")); } catch { /* none: off */ }
  // an effect that does something (review finding 5): a neutral grade, a 0, false, null or an empty object is off
  const NEUTRAL = { exposure: 1, contrast: 1, saturation: 1, temperature: 0, tint: 0, vignette: 0, lift: 0 };
  const gradeOn = (g) => !!g && typeof g === "object" && Object.entries(g).some(([k, v]) => k in NEUTRAL && v !== NEUTRAL[k]);
  const on = (k, v) => (k === "grade" ? gradeOn(v) : k === "supersample" || k === "msaa" ? typeof v === "number" && v > 1 : v !== null && v !== false && v !== 0 && v !== undefined && !(typeof v === "object" && !Object.keys(v).length));
  const effectsOn = (q) => !!q && Object.entries(q).some(([k, v]) => k !== "anisotropy" && k !== "shadowMap" && k !== "shadowQuality" && on(k, v));
  return !!file && (file.kind === "video" || effectsOn(file.playable));
}
const pkQualityFlag = (project) => ({ name: "pk-quality-flag", config: (_, { command }) => ({ define: { __PK_QUALITY__: JSON.stringify(command === "serve" || qualityFlag(project)), __PK_SCENARIO__: JSON.stringify(process.env.PK_SCENARIO ?? ""),
  // REQ-81 (Alvin, 2026-12-02): PK_FPS=1, a Development build asked for in Export with its FPS counter on: the counter is in
  // that file only; any other build (every Release one) has none of its code
  __PK_FPS__: JSON.stringify(command === "build" && process.env.PK_FPS === "1") } }) });

/** Dev only: a project made before new-project.mjs wrote its own title still says the starter's "Starter" in every
 * browser tab: the dev server shows the project's name instead (package.json's, made readable). The file is not changed,
 * nor the built one. */
const pkTitle = (project) => ({
  name: "pk-title", apply: "serve",
  transformIndexHtml(html) {
    if (!/<title>\s*Starter\s*<\/title>/.test(html)) return html;
    let name = ""; try { name = JSON.parse(fs.readFileSync(path.join(project, "package.json"), "utf8")).name ?? ""; } catch { /* none */ }
    const t = String(name).replace(/^@[^/]+\//, "").split(/[-_.\s]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
    return t && t !== "Starter" ? html.replace(/<title>\s*Starter\s*<\/title>/, `<title>${t.replace(/[<>&]/g, "")}</title>`) : html;
  },
});

export function kitConfig({ port = 5190, editable = {}, plugins = [] } = {}) {
  const project = process.cwd();
  // the render profile (scene/quality.ts: bloom, the grade) is the editor's Post-processing in every project
  editable = { render: "assets/render.json", strings: "assets/strings.json", ...editable };
  return {
    base: "./",
    resolve: {
      alias: [
        { find: /^@pk\//, replacement: path.join(KIT_ROOT, "src") + "/" },
        { find: /^@babylonjs\/(core|loaders)\//, replacement: path.join(project, "node_modules/@babylonjs/$1") + "/" },
      ],
    },
    assetsInclude: ["**/*.glb", "**/*.env"],
    // Vite's dependency optimizer finds Babylon's deep imports as the page runs (the edit mode reaches for many of them
    // through import()), re-bundles, and answers "504 Outdated Optimize Dep" to whatever was in flight; on a busy Mac the
    // page never settles (Tyler, 2026-11-17, after it swallowed the editor three times in two days). Babylon is left out
    // of the optimizer and served as its own modules instead: nothing to re-bundle, so nothing to go outdated.
    optimizeDeps: { exclude: ["@babylonjs/core", "@babylonjs/loaders"] },
    build: {
      target: "es2020",
      minify: process.env.PK_MINIFY !== "0", // PK_MINIFY=0: readable names for CPU profiles
      assetsInlineLimit: 0,
      modulePreload: false,
      cssCodeSplit: false,
      reportCompressedSize: false,
      chunkSizeWarningLimit: 16384,
      rollupOptions: { output: { inlineDynamicImports: true } },
    },
    experimental: {
      renderBuiltUrl: (filename, { hostType }) => (hostType === "js" ? { runtime: `__pkAsset(${JSON.stringify(filename)})` } : { relative: true }),
    },
    plugins: [noWebGPUShaders, variantBuild(editable.config), editSave(editable), pkQualityFlag(project), pkTitle(project), ...plugins],
    server: { host: "127.0.0.1", port, strictPort: true, fs: { allow: [project, KIT_ROOT] } },
  };
}
