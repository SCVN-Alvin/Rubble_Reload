// Kit (D-081 step 4). The Options tab: a named copy of the project's data files (layout, materials, config, effects) is an
// option; the director saves the current view as one, opens another to edit it (the page reloads with ?option=<name>, saves
// go into that option), applies one as the project's data, and compares two or three side by side (A/B/C, the way a look
// is chosen): the real game in each frame, each on its own data, with a list of what differs from the first. Dev only (src/editor); the dev server side is build/vite.mjs
// (/__edit/opt/*) and the loading side scene/options.ts.
import { ask } from "./ask";
import { describeDiff, diffTable } from "./diffview";
import { saveDone, saveStarted } from "./studio";
import { editHeaders } from "./editpage";
type Obj = Record<string, unknown>;
const FILES = ["layout", "materials", "config", "effects"] as const;
const PROJECT = "(project data)";

export interface OptionsHost {
  /** the option being edited (?option=), null for the project's own data */
  current: string | null;
  /** the data as it is now (pending edits included), one JSON text per file the project has */
  snapshot(): Record<string, string>;
  /** edits not saved yet: a switch reloads the page and would drop them */
  unsaved(): boolean;
  /** the page is about to be left on purpose (the unsaved-edits guard stands down) */
  leaving(): void;
  status(text: string): void;
  /** the project's Config labels, for the Compare list */
  configLabels?: Record<string, string>;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
// every /__edit request carries the edit mode's header (build/vite.mjs refuses others) and this page's id (Q-E-9: an older
// editor page's apply, delete or option save is refused)
const json = async (url: string, body?: unknown) => (await fetch(url, body === undefined ? { headers: editHeaders() } : { method: "POST", headers: editHeaders(), body: JSON.stringify(body) })).json() as Promise<Obj & { ok: boolean; error?: string }>;

/** the leaves that differ between two data objects, as "file: path  a → b" (nodes and zones are matched by their path) */
export function diffData(a: Obj, b: Obj, limit = 40): string[] {
  const out: string[] = [];
  const show = (v: unknown) => { const s = JSON.stringify(v); return s === undefined ? "(none)" : s.length > 40 ? s.slice(0, 37) + "…" : s; };
  const keyed = (v: unknown[]) => v.every((x) => x && typeof x === "object" && typeof (x as Obj).path === "string");
  const walk = (x: unknown, y: unknown, at: string) => {
    if (out.length >= limit) return;
    if (JSON.stringify(x) === JSON.stringify(y)) return;
    if (Array.isArray(x) && Array.isArray(y) && keyed(x) && keyed(y)) {
      const mx = new Map((x as Obj[]).map((n) => [n.path as string, n])), my = new Map((y as Obj[]).map((n) => [n.path as string, n]));
      for (const [p, n] of mx) { const m = my.get(p); if (!m) out.push(`${at}: ${p}  removed`); else walk(n, m, `${at}/${p}`); }
      for (const p of my.keys()) if (!mx.has(p)) out.push(`${at}: ${p}  added`);
    } else if (x && y && typeof x === "object" && typeof y === "object" && !Array.isArray(x) === !Array.isArray(y)) {
      for (const k of new Set([...Object.keys(x as Obj), ...Object.keys(y as Obj)])) walk((x as Obj)[k], (y as Obj)[k], at ? `${at}.${k}` : k);
    } else out.push(`${at}  ${show(x)} → ${show(y)}`);
  };
  for (const f of FILES) if (a[f] !== undefined || b[f] !== undefined) walk(a[f], b[f], f);
  if (out.length >= limit) out.push("…");
  return out;
}

/** the option the page shows data of: "" is the project's own */
const dataUrl = (name: string) => (name === PROJECT ? "" : `?option=${encodeURIComponent(name)}`);
const loadData = async (name: string): Promise<Obj> => {
  if (name !== PROJECT) return json(`/__edit/opt/get?name=${encodeURIComponent(name)}`);
  const out: Obj = {};
  for (const f of FILES) { try { const r = await fetch(`/assets/${f}.json`); if (r.ok) out[f] = await r.json(); } catch { /* the project has no such file */ } }
  return out;
};

export function buildOptionsPane(host: OptionsHost): { pane: HTMLElement; refresh: () => void } {
  const pane = el("div");
  const note = el("div"); note.style.cssText = "color:#8a96a3;font-size:11px;margin-bottom:8px";
  const nameIn = el("input"); nameIn.placeholder = "name (letters, digits, - _)";
  const saveBtn = el("button", "", "Save current view as option");
  const list = el("div"); list.style.marginTop = "8px";
  const cmp = el("div");
  pane.append(el("h4", "", "Options"), note, nameIn, saveBtn, list, el("h4", "", "Compare"), cmp);

  let names: string[] = [];
  const lose = async () => !host.unsaved() || await ask("There are unsaved edits. Go on and lose them?", "Lose them", true);
  const go = (q: string) => { host.leaving(); location.search = "?edit" + (q ? "&" + q.slice(1) : ""); };
  const reload = async (q: string) => { if (await lose()) go(q); };

  const refresh = async () => {
    note.textContent = host.current
      ? `Editing option "${host.current}": Save writes into it, not into the project. Go back to the project's data to edit that.`
      : "Editing the project's data. An option is a named copy of it (layout, materials, config, effects) to try something else and compare.";
    const r = await json("/__edit/opt/list") as { options?: { name: string; files: string[]; mtime: number }[] };
    names = (r.options ?? []).map((o) => o.name);
    list.textContent = "";
    if (host.current) { const b = el("button", "", "Back to the project's data"); b.onclick = () => void reload(""); b.style.marginBottom = "6px"; list.append(b); }
    if (!r.options?.length) list.append(Object.assign(el("div", "", "No options yet."), { style: "color:#9aa5b0" }));
    for (const o of r.options ?? []) {
      const row = el("div"); row.style.cssText = "display:grid;grid-template-columns:1fr auto auto auto;gap:4px;align-items:center;margin-bottom:4px";
      const label = el("span", "", o.name + (o.name === host.current ? "  ◂ editing" : "")); label.title = `${o.files.join(", ")} · ${new Date(o.mtime).toLocaleString()}`;
      const open = el("button", "", "Edit"); open.onclick = () => void reload(dataUrl(o.name));
      const apply = el("button", "", "Apply"); apply.title = "make this option the project's data (Undo save puts the old files back)";
      // asked before the files change: the write itself reloads the page (Vite), so asking after it came too late
      apply.onclick = async () => {
        if (!await lose()) return;
        host.leaving();
        const kind = { option: null, applied: o.name }, id = saveStarted(kind);
        const a = await json("/__edit/opt/apply", { name: o.name, id });
        saveDone(a.ok ? a.applied as string[] : [], kind); // the project's files changed: the Studio commits them (D-097)
        host.status(a.ok ? `applied ${o.name}: ${(a.applied as string[]).join(", ")}` : `apply failed: ${a.error}`); if (a.ok) go("");
      };
      const del = el("button", "", "✕"); del.title = "delete this option";
      del.onclick = async () => { if (!await ask(`Delete option "${o.name}"?`, "Delete", true)) return; await json("/__edit/opt/delete", { name: o.name }); if (o.name === host.current) void reload(""); else void refresh(); };
      row.append(label, open, apply, del); list.append(row);
    }
    buildCompare();
  };

  saveBtn.onclick = async () => {
    const name = nameIn.value.trim();
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(name)) { host.status("option name: 1–40 letters, digits, - or _"); return; }
    if (names.includes(name) && !await ask(`Option "${name}" exists. Replace it?`, "Replace")) return;
    const snap = host.snapshot();
    const r = await json("/__edit/save", { writes: Object.entries(snap).map(([file, text]) => ({ file, text, option: name })) });
    if (!r.ok) { host.status(`save failed: ${r.error}`); return; }
    saveDone(r.written as string[], { option: name }); // no reload follows (option files are not imported)
    host.status(`saved the current view as option "${name}" (${Object.keys(snap).join(", ")})`);
    nameIn.value = "";
    void refresh();
  };

  // compare: the real game in two or three frames (A / B / C), each on its own data, plus what differs from A
  let overlay: HTMLElement | null = null;
  const NONE = "(none)";
  const buildCompare = () => {
    cmp.textContent = "";
    const choices = [PROJECT, ...names];
    const sel = (extra?: string) => { const s = el("select"); s.style.cssText = "width:100%;font:inherit;background:#12161a;color:inherit;border:1px solid #3d464f;border-radius:3px;padding:2px"; if (extra) s.append(new Option(extra, extra)); for (const c of choices) s.append(new Option(c, c)); return s; };
    const a = sel(), b = sel(), c = sel(NONE);
    b.value = names[0] ?? PROJECT;
    c.value = names[1] ?? NONE; // a third option, when there is one: A / B / C at once
    const grid = el("div", "ed-cfg"); grid.style.gridTemplateColumns = "40px 1fr";
    grid.append(el("span", "", "A"), a, el("span", "", "B"), b, el("span", "", "C"), c);
    const go = el("button", "", "Compare side by side"); go.style.marginTop = "6px";
    go.onclick = () => void open([a.value, b.value, ...(c.value !== NONE ? [c.value] : [])]);
    cmp.append(grid, go);
  };

  const open = async (shown: string[]) => {
    overlay?.remove();
    const ov = (overlay = el("div"));
    ov.style.cssText = "position:fixed;z-index:12;left:var(--ed-left, 270px);right:var(--ed-right, 300px);top:var(--ed-top, 34px);bottom:var(--ed-bottom, 24px);background:#10151a;display:flex;flex-direction:column";
    const bar = el("div"); bar.style.cssText = "display:flex;gap:8px;align-items:center;padding:4px 8px;border-bottom:1px solid #3d464f;font:12px system-ui,sans-serif;color:#e8ecef";
    const restart = el("button", "", shown.length > 2 ? "Restart all" : "Restart both"); const close = el("button", "", "Close");
    const letters = "ABC";
    bar.append(el("span", "", shown.map((n, i) => `${letters[i]} ${n}`).join("  ⇄  ")), restart, close);
    const frames = el("div"); frames.style.cssText = "flex:1;display:flex;gap:2px;min-height:0";
    const frame = (name: string, i: number) => {
      const wrap = el("div"); wrap.style.cssText = "flex:1;position:relative;min-width:0";
      const f = el("iframe"); f.src = "/" + dataUrl(name); f.style.cssText = "width:100%;height:100%;border:0;background:#31507a";
      const tag = el("div", "", `${letters[i]} · ${name}`); tag.style.cssText = "position:absolute;left:6px;bottom:6px;padding:1px 6px;background:rgba(0,0,0,.6);color:#f0c65a;font:11px system-ui,sans-serif;border-radius:3px;pointer-events:none";
      wrap.append(f, tag); return { wrap, f };
    };
    const all = shown.map(frame);
    frames.append(...all.map((x) => x.wrap));
    const diff = el("div"); diff.style.cssText = "margin:0;max-height:34%;overflow:auto;padding:6px 8px;border-top:1px solid #3d464f;font:12px/1.4 system-ui,sans-serif;color:#c9d1d8";
    diff.textContent = "comparing…";
    ov.append(bar, frames, diff);
    document.body.append(ov);
    restart.onclick = () => { for (const x of all) x.f.src = x.f.src; };
    close.onclick = () => { ov.remove(); overlay = null; };
    try {
      const data = await Promise.all(shown.map(loadData));
      // what differs, in the tabs' own words (diffview.ts): each other option against A; the raw key paths on hover
      diff.textContent = "";
      for (let i = 1; i < shown.length; i++) {
        const rows = describeDiff(data[0], data[i], host.configLabels);
        const h = el("div", "", rows.length ? `${letters[i]} against A: ${rows.length} change${rows.length === 1 ? "" : "s"}` : `${letters[i]} has the same data as A.`);
        h.style.cssText = `color:#8a96a3;margin:${i > 1 ? "8px" : "0"} 0 4px`;
        diff.append(h);
        if (rows.length) diff.append(diffTable(rows, `A · ${shown[0]}`, `${letters[i]} · ${shown[i]}`));
      }
    } catch (e) { diff.textContent = "could not read the data: " + e; }
  };

  void refresh();
  return { pane, refresh: () => void refresh() };
}
