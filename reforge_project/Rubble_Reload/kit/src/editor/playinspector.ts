// Kit. Dev only: the Inspector while playing, in the play-test (?play). Unity lets an object be changed in Play mode and
// drops the change when it stops; here an object of the scene (picked in the game with Pick, or found by name) shows its
// Active flag, its Transform and its gameplay components' simple fields (numbers, switches, words, choices, colours),
// each changed on the running game at once. Keep holds what was changed; when the play-test stops (Play, ⌘P), the edit
// mode takes it back as one change, not saved (⌘S saves it, ⌘Z takes it back). Reset puts the values back as they were
// before they were changed. Changes not kept are dropped at the stop, as Unity drops them.
//
// What the game shows at once: a moved object that is drawn on its own or as an instance (thin instances follow); one
// merged into the scenery's batch (scene/merge.ts) moves only in the edit mode, after Keep. A component's field shows at
// once when the component reads it every frame, else after Keep and Play again: the panel says so.
//
// The object shown has the edit mode's tools in the game while the window is open (Tyler, 2026-11-26: "trong playmode
// có vẻ không di chuyển hay xoay các object trên scene được, chỉ cho nhập số thôi"; editor/playhandles.ts): the tool
// column (Q W E R Y), the handles, Local / Global (X), ⌘ / Ctrl snapping. A drag on a handle is never a touch on the
// game. What it moves is a change like a typed one: dropped at the stop unless kept, never saved by the play-test.
//
// A screen UI element (the Hierarchy's Canvas, Tyler 2026-12-02) shows Unity's Rect Transform while playing: Active, Pos X
// / Y, Scale and Width of its place in the orientation the screen has now (its own place for it, or the one both share),
// and a drag on it in the game moves it; changed, undone, reset and kept as an object's are, the edit mode's Canvas taking
// a kept one as one change, not saved.
import type { Scene } from "@babylonjs/core/scene";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Quaternion } from "@babylonjs/core/Maths/math.vector";
import { playHandles } from "./playhandles";
import type { World } from "../scene/world";
import type { ComponentDef, Components } from "../systems/components";
import { COMPONENT_SPECS, type FieldSpec } from "./componentspec";
// the project's own components' forms (src/components/<Name>.spec.ts), as the edit mode loads them: their labels and units
// here too (without them a project component showed its raw keys: "every", "POPCORNMACHINE"); dev only, as this whole file
import.meta.glob("/src/components/*.spec.ts", { eager: true });
import { dockable } from "./floatwin";
import { screenUi, sideNow, unitPx, type UiEntry, type UiPlace } from "../ui/screenui";
import { uiIdOf, uiName, uiShown, UI_ROW } from "./playhierarchy";

/** what the play-test keeps for the edit mode, by object path (sessionStorage: the edit mode reads it when it opens); a
 * screen UI element's by `ui:<id>`, its whole entry as changed (`ui`) */
export interface KeptChange { trs?: { pos: number[]; rot: number[]; scl: number[] }; active?: boolean; comps?: Record<string, Record<string, unknown>>; ui?: UiEntry }
export const KEPT_KEY = "pk-play-kept";
export function readKept(): Record<string, KeptChange> {
  try { const k = JSON.parse(sessionStorage.getItem(KEPT_KEY) ?? "null") as { items?: Record<string, KeptChange> } | null; return k?.items ?? {}; } catch { return {}; }
}
const writeKept = (items: Record<string, KeptChange>) => { try { if (Object.keys(items).length) sessionStorage.setItem(KEPT_KEY, JSON.stringify({ at: Date.now(), items })); else sessionStorage.removeItem(KEPT_KEY); } catch { /* this page only */ } };

const CSS = `
.pk-pi { position: fixed; z-index: 31; display: none; flex-direction: column; font: 12px/1.4 system-ui, sans-serif; color: #e8ecef; background: rgba(22, 26, 30, .96); border: 1px solid #3d464f; border-radius: 6px; overflow: hidden; }
.pk-pi.on { display: flex; }
.pk-pi .hd { display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-bottom: 1px solid #2c333a; } .pk-pi .hd b { flex: 1; }
.pk-pi .bd { flex: 1; overflow: auto; padding: 6px 10px 8px; }
.pk-pi .ft { display: flex; gap: 6px; align-items: center; padding: 6px 10px; border-top: 1px solid #2c333a; } .pk-pi .ft .msg { flex: 1; color: #9aa5b0; font-size: 11px; }
.pk-pi button { font: inherit; color: #e8ecef; background: #2a3138; border: 1px solid #3d464f; border-radius: 3px; padding: 2px 9px; cursor: pointer; }
.pk-pi button.on { background: #b07d10; border-color: #d39a1c; color: #111; }
.pk-pi button.go { background: #c9a54a; border-color: #c9a54a; color: #1b2026; font-weight: 600; } .pk-pi button:disabled { opacity: .45; cursor: default; }
.pk-pi input, .pk-pi select { font: inherit; color: #e8ecef; background: #12161a; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 4px; min-width: 0; box-sizing: border-box; }
.pk-pi .find { display: flex; gap: 6px; margin-bottom: 6px; } .pk-pi .find input { flex: 1; }
.pk-pi .name { font-weight: 600; } .pk-pi .path { color: #8a96a3; font-size: 11px; overflow-wrap: anywhere; margin-bottom: 4px; }
.pk-pi h5 { margin: 10px 0 3px; font-size: 10px; letter-spacing: .06em; text-transform: uppercase; color: #8a96a3; }
.pk-pi .row { display: grid; grid-template-columns: 124px 1fr; gap: 6px; align-items: center; padding: 2px 0; }
.pk-pi .row > span { color: #b9c2ca; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pk-pi .row.moved > span { color: #ffd27a; }
.pk-pi .xyz { display: flex; gap: 3px; } .pk-pi .xyz input { width: 100%; }
.pk-pi .note { color: #8a96a3; font-size: 11px; margin: 2px 0; } .pk-pi .warn { color: #f0c65a; }
.pk-pi .hits { max-height: 150px; overflow: auto; border: 1px solid #2c333a; border-radius: 3px; margin-bottom: 6px; }
.pk-pi .hits div { padding: 2px 6px; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .pk-pi .hits div:hover { background: #2a3138; }
.pk-pi .hits .pp { color: #7d8893; margin-left: 6px; font-size: 11px; }
`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const SIMPLE: FieldSpec["kind"][] = ["number", "bool", "text", "choice", "color"];

export interface PlayInspector { toggle(on?: boolean): void; isOpen(): boolean; onToggle?: (on: boolean) => void; button: HTMLButtonElement;
  /** show this object (the Hierarchy while playing chose it): the window stays as it is, open or closed */
  show(path: string): void;
  /** the handles on the object shown, without the window (Basic: shown while its Hierarchy is open) */
  showHandles(on: boolean): void;
  /** an object chosen here (Pick, the finder, ↑ Parent): the Hierarchy while playing lights its row */
  onChoose?: (path: string | null) => void }

export function playInspector(h: { scene: Scene; world: World; canvas: HTMLCanvasElement;
  /** the game's running components: each holds its own copy of its data (the type's defaults with the layout's fields),
   * the one a change goes to at once */
  components?: Components | null;
  /** the play-test is paused (the start call draws nothing then): a change is drawn once, as Unity's paused Game view */
  paused?: () => boolean;
  /** Basic: no window of its own; the handles (Basic's set) on the Hierarchy's object, its undo said through `say` */
  basic?: boolean; say?: (text: string) => void }): PlayInspector {
  if (!document.getElementById("pk-pi-css")) { const s = el("style"); s.id = "pk-pi-css"; s.textContent = CSS; document.head.append(s); }
  const { scene, world } = h;
  const button = el("button", "", "Inspector"); button.style.cssText = "width:auto;padding:0 7px";
  const TITLE = "the Inspector while playing: pick an object in the game, change its Transform, Active and components at once; Keep takes the changes back to the edit mode when you stop";
  button.title = TITLE;
  const box = el("div", "pk-pi"), hd = el("div", "hd"), bd = el("div", "bd"), ft = el("div", "ft");
  const pickBtn = el("button", "", "Pick"), close = el("button", "", "✕");
  pickBtn.title = "click an object in the game to inspect it (the game does not get that click)";
  hd.append(el("b", "", "Inspector (playing)"), pickBtn, close); hd.title = "drag to move the window";
  const msg = el("span", "msg"), reset = el("button", "", "Reset"), keep = el("button", "go", "Keep");
  reset.title = "put back the values as they were before you changed them";
  keep.title = "keep these changes: the edit mode takes them when you stop playing (not saved there until ⌘S; ⌘Z takes them back)";
  ft.append(msg, reset, keep);
  box.append(hd, bd, ft);
  // a press in the window is not a touch on the game (the joystick listens on the window)
  for (const t of ["pointerdown", "pointerup", "pointermove", "wheel", "keydown", "keyup"]) box.addEventListener(t, (e) => e.stopPropagation());
  // a field typed in, its value not gone in yet (the undo leaves its text to it)
  box.addEventListener("input", (e) => { (e.target as HTMLElement).dataset.pkDirty = "1"; });
  box.addEventListener("change", (e) => { delete (e.target as HTMLElement).dataset.pkDirty; }, { capture: true });
  box.dataset.pkNotap = ""; // a click on it is not a tap on the game under it (systems/components.ts)
  document.body.append(box);

  // ---- what was changed (not kept yet): the value the user set, and the one before, by object
  type Edit = { trs?: KeptChange["trs"]; trs0?: KeptChange["trs"]; active?: boolean; active0?: boolean; comps?: Record<string, Record<string, unknown>>; comps0?: Record<string, Record<string, unknown>>;
    /** a screen UI element's entry as changed, and as it was (null: the data had none, a code's element) */
    ui?: UiEntry; ui0?: UiEntry | null };
  const edits = new Map<string, Edit>();
  const editOf = (path: string) => edits.get(path) ?? edits.set(path, {}).get(path)!;
  const changeCount = () => [...edits.values()].reduce((n, e) => n + (e.trs ? 1 : 0) + (e.active !== undefined ? 1 : 0) + (e.ui ? 1 : 0) + Object.values(e.comps ?? {}).reduce((m, f) => m + Object.keys(f).length, 0), 0);
  const showState = () => {
    const n = changeCount(), kept = Object.keys(readKept()).length;
    keep.disabled = reset.disabled = !n;
    msg.textContent = n ? `${n} change${n > 1 ? "s" : ""}, not kept: dropped when you stop` : kept ? `${kept} object${kept > 1 ? "s" : ""} kept: the edit mode takes them when you stop` : "changes show at once; Keep takes them to the edit mode";
    // the name alone on the play bar (Tyler, 2026-11-26: "Inspector (1)" broke onto two lines); the count is the window's
    // footer's, and the button's tooltip says it
    button.title = (n ? `${n} change${n > 1 ? "s" : ""} not kept. ` : "") + TITLE;
  };

  // ---- the transform, on the game's node; an object drawn as thin instances moves its instances with it
  const trsOf = (t: TransformNode) => { const q = t.rotationQuaternion ?? Quaternion.FromEulerVector(t.rotation); return { pos: t.position.asArray(), rot: [q.x, q.y, q.z, q.w], scl: t.scaling.asArray() }; };
  const thinUnder = (path: string) => [...world.thin.entries()].filter(([p]) => p === path || p.startsWith(path + "/"));
  const syncThin = (path: string) => {
    for (const [p, r] of thinUnder(path)) {
      const n = world.nodes.get(p); if (!n) continue;
      const inv = r.master.computeWorldMatrix(true).clone().invert();
      r.master.thinInstanceSetMatrixAt(r.index, n.computeWorldMatrix(true).multiply(inv), true);
    }
  };
  // ---- the play-test's own undo (Tyler, 2026-11-26: "bị thiếu nút tắt cmd z undo trên playmode"): every change here — a
  // drag of a handle, a typed Transform, Active, a component's field — is one step; ⌘Z / Ctrl+Z takes it back, ⌘⇧Z /
  // Ctrl+Y does it again. A field being typed in keeps ⌘Z for its own text. What is undone is still a change of the
  // running game only: dropped at the stop unless kept, as every change here
  type Step = { label: string; path: string; undo(): void; redo(): void };
  const undos: Step[] = [], redos: Step[] = [];
  const push = (st: Step) => { undos.push(st); if (undos.length > 300) undos.shift(); redos.length = 0; };
  /** the object's transform set, its change counted against the value before the play-test first changed it */
  const putTrs = (path: string, to: NonNullable<KeptChange["trs"]>) => {
    const t = world.nodes.get(path); if (!t) return;
    const ed = editOf(path); ed.trs0 ??= trsOf(t);
    t.position.fromArray(to.pos); t.rotationQuaternion = Quaternion.FromArray(to.rot); t.scaling.fromArray(to.scl);
    t.computeWorldMatrix(true); syncThin(path);
    ed.trs = trsOf(t); if (same(ed.trs, ed.trs0)) { delete ed.trs; delete ed.trs0; }
  };
  /** a transform change done (the node already moved, or not): counted and made one undo step */
  const didTrs = (path: string, before: NonNullable<KeptChange["trs"]>, after: NonNullable<KeptChange["trs"]>, label: string) => {
    if (same(before, after)) return;
    editOf(path).trs0 ??= before; putTrs(path, after);
    push({ label, path, undo: () => putTrs(path, before), redo: () => putTrs(path, after) });
  };
  const putActive = (path: string, on: boolean) => {
    const t = world.nodes.get(path); if (!t) return;
    const ed = editOf(path); if (ed.active0 === undefined) ed.active0 = t.isEnabled(false);
    t.setEnabled(on); ed.active = on; if (ed.active === ed.active0) { delete ed.active; delete ed.active0; }
  };
  /** a component's field, on the game's running copy and the layout's */
  const putField = (path: string, type: string, key: string, v: unknown) => {
    const laid = world.byPath.get(path)?.components?.find((x) => x.type === type) as Record<string, unknown> | undefined;
    const run = h.components?.get(path, type), c = ((run && h.components?.defs.get(run)) ?? laid) as Record<string, unknown> | undefined;
    if (!c) return;
    const ed = editOf(path), now = ((ed.comps ??= {})[type] ??= {}), was = ((ed.comps0 ??= {})[type] ??= {});
    if (!(key in was)) was[key] = structuredClone(c[key]);
    c[key] = structuredClone(v); if (laid && laid !== c) laid[key] = structuredClone(v); now[key] = structuredClone(v);
    if (same(v, was[key])) { delete now[key]; delete was[key]; }
  };
  const step = (back: boolean) => {
    const from = back ? undos : redos, to = back ? redos : undos, st = from.pop();
    if (!st) { msg.textContent = back ? "nothing to undo in the play-test" : "nothing to redo"; h.say?.(msg.textContent); return; }
    if (back) st.undo(); else st.redo();
    to.push(st);
    if (st.path === current) build(); else showState();
    changed(); attach();
    msg.textContent = `${back ? "Undo" : "Redo"}: ${st.label}`; h.say?.(msg.textContent);
  };
  addEventListener("keydown", (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
    const redo = (e.code === "KeyZ" && e.shiftKey) || (e.code === "KeyY" && !e.shiftKey), undo = e.code === "KeyZ" && !e.shiftKey;
    if (!undo && !redo) return;
    const tg = e.target as HTMLElement | null;
    const texty = tg?.closest?.("textarea, [contenteditable]") || (tg instanceof HTMLInputElement && !["checkbox", "color", "button", "range"].includes(tg.type));
    // a field being typed in keeps ⌘Z for its text; one of this window's fields whose value went in already (Enter, Tab)
    // undoes the change it made, as nothing is left to type
    if (texty && (tg?.dataset.pkDirty === "1" || !tg?.closest?.(".pk-pi"))) return;
    e.preventDefault(); e.stopPropagation(); if (texty) tg?.blur();
    step(undo);
  }, { capture: true }); // before the window's stopPropagation of keys in it

  /** drawn in the scenery's merged batch: its own meshes are gone, its move shows in the edit mode only */
  const merged = (path: string) => { const pn = world.byPath.get(path), t = world.nodes.get(path); return !!pn && !!t && !!(pn.mesh || pn.fbx || pn.prefab) && !t.getChildMeshes(false).length && !thinUnder(path).length && !world.meshes.has(path); };

  // ---- the object shown
  let current: string | null = null;
  try { current = h.basic ? null : sessionStorage.getItem("pk-pi-current"); } catch { /* none */ } // Basic: the Hierarchy's
  const valid = (path: string | null) => !!path && (world.byPath.has(path) || !!(uiIdOf(path) && screenUi.regs.has(uiIdOf(path)!)));
  const choose = (path: string | null, from = true) => { current = valid(path) ? path : null; try { if (current) sessionStorage.setItem("pk-pi-current", current); } catch { /* none */ } build(); if (from) api.onChoose?.(current); };

  const finder = () => {
    const wrap = el("div"), row = el("div", "find"), q = el("input"), hits = el("div", "hits");
    q.placeholder = "Find an object by name…"; q.value = "";
    row.append(q); wrap.append(row);
    // each hit with where it is (its parent's path, dimmed): two objects of one name told apart (Tyler, 2026-11-23: Pizza
    // has four "Counter" rows); by how well its name matches (the name itself, then starting with it, then holding it),
    // an object found by its path only (a part under a match) last
    const list = () => {
      const t = q.value.trim().toLowerCase();
      const rank = (p: (typeof world.placed)[number]) => { const n = p.path.split("/").pop()!.toLowerCase(); return n === t ? 0 : n.startsWith(t) ? 1 : n.includes(t) ? 2 : 3; };
      const found = t ? world.placed.filter((p) => !p.bone && p.path.toLowerCase().includes(t)).map((p) => ({ p, r: rank(p) })).sort((a, b) => a.r - b.r || a.p.path.localeCompare(b.p.path)).slice(0, 60) : [];
      hits.replaceChildren(...found.map(({ p }) => {
        const i = p.path.lastIndexOf("/"), d = el("div"); d.append(el("span", "", p.path.slice(i + 1)));
        if (i > 0) d.append(el("span", "pp", p.path.slice(0, i)));
        d.title = p.path; d.onclick = () => choose(p.path); return d;
      }));
      hits.style.display = hits.childElementCount ? "" : "none";
    };
    q.oninput = list; list(); wrap.append(hits);
    return wrap;
  };

  // a field row: its label, its control, marked when changed
  const row = (label: string, ctrl: HTMLElement, moved: boolean, title = "") => { const r = el("div", "row" + (moved ? " moved" : "")); const s = el("span", "", label); s.title = title || label; r.append(s, ctrl); return r; };

  const live: (() => void)[] = []; // refreshes of the shown values while the game moves the object
  function build() {
    live.length = 0; attach();
    bd.replaceChildren(finder());
    if (!current) { bd.append(el("div", "note", "Pick an object in the game, or find it by name.")); showState(); return; }
    if (uiIdOf(current)) { buildUi(uiIdOf(current)!); return; }
    const path = current, pn = world.byPath.get(path)!, t = world.nodes.get(path);
    const e = edits.get(path);
    const nm = el("div", "name", path.split("/").pop()!);
    if (pn.parent && world.byPath.has(pn.parent)) { const up = el("button", "", "↑ Parent"); up.title = `inspect ${pn.parent}`; up.style.cssText = "float:right;font-weight:400;padding:0 6px"; up.onclick = () => choose(pn.parent); nm.append(up); }
    bd.append(nm, el("div", "path", path));
    if (!t) { bd.append(el("div", "note", "This object has no node in the game.")); showState(); return; }

    // Active
    const act = el("input"); act.type = "checkbox"; act.checked = t.isEnabled(false);
    act.onchange = () => {
      const was = t.isEnabled(false), on = act.checked, name = path.split("/").pop();
      putActive(path, on); push({ label: `Active of ${name}`, path, undo: () => putActive(path, was), redo: () => putActive(path, on) });
      act.parentElement?.classList.toggle("moved", editOf(path).active !== undefined); changed();
    };
    bd.append(row("Active", act, e?.active !== undefined, "the object and its children on or off, now"));
    live.push(() => { if (document.activeElement !== act) act.checked = t.isEnabled(false); });

    // Transform: position, rotation (degrees, Unity's), scale
    bd.append(el("h5", "", "Transform"));
    const parts: [string, "pos" | "rot" | "scl"][] = [["Position", "pos"], ["Rotation", "rot"], ["Scale", "scl"]];
    for (const [label, k] of parts) {
      const xyz = el("div", "xyz"), ins = [0, 1, 2].map(() => { const i = el("input"); i.inputMode = "decimal"; i.title = label; return i; });
      xyz.append(...ins);
      const read = () => {
        if (k === "pos") return t.position.asArray();
        if (k === "scl") return t.scaling.asArray();
        const q = t.rotationQuaternion ?? Quaternion.FromEulerVector(t.rotation), v = q.toEulerAngles();
        return [v.x, v.y, v.z].map((x) => (x * 180) / Math.PI);
      };
      const show = () => { const v = read(); ins.forEach((i, j) => { if (document.activeElement !== i) i.value = String(r3(v[j])); }); };
      ins.forEach((i, j) => i.addEventListener("change", () => {
        const n = Number(i.value); if (i.value.trim() === "" || !Number.isFinite(n)) { show(); return; }
        const before = trsOf(t);
        if (k === "pos") { const a = t.position.asArray(); a[j] = n; t.position.set(a[0], a[1], a[2]); }
        else if (k === "scl") { const a = t.scaling.asArray(); a[j] = n; t.scaling.set(a[0], a[1], a[2]); }
        else { const v = read(); v[j] = n; t.rotationQuaternion = Quaternion.FromEulerAngles(...(v.map((d) => (d * Math.PI) / 180) as [number, number, number])); }
        t.computeWorldMatrix(true);
        didTrs(path, before, trsOf(t), `${label} of ${path.split("/").pop()}`);
        for (const r of bd.querySelectorAll(".row.trs")) r.classList.toggle("moved", !!editOf(path).trs);
        changed(); show();
      }));
      show(); live.push(show);
      const tr = row(label, xyz, !!e?.trs); tr.classList.add("trs"); bd.append(tr);
    }
    if (merged(path)) bd.append(el("div", "note warn", "Merged into the scenery's batch while playing: a move shows in the edit mode, after Keep."));

    // gameplay components: the simple fields of each, on the object the game's component holds
    const comps = (pn.components ?? []) as ComponentDef[];
    for (const laid of comps) {
      // the running copy (what the game reads), else the layout's (a component that did not start)
      const run = h.components?.get(path, laid.type), c = ((run && h.components?.defs.get(run)) ?? laid) as ComponentDef;
      const spec = COMPONENT_SPECS.find((s) => s.type === c.type);
      bd.append(el("h5", "", spec?.label ?? c.type));
      const fields: FieldSpec[] = spec?.fields.filter((f) => SIMPLE.includes(f.kind)) ?? Object.keys(c).filter((k) => k !== "type" && ["number", "boolean", "string"].includes(typeof c[k])).map((k) => ({ key: k, label: k, kind: typeof c[k] === "number" ? "number" : typeof c[k] === "boolean" ? "bool" : "text" } as FieldSpec));
      for (const f of fields) {
        const cur = c[f.key], moved = !!e?.comps?.[c.type] && f.key in e.comps[c.type];
        let ctrl: HTMLInputElement | HTMLSelectElement;
        const set = (v: unknown) => {
          const before = structuredClone(c[f.key]), type = c.type, key = f.key;
          if (same(before, v)) return;
          putField(path, type, key, v);
          push({ label: `${f.label} of ${path.split("/").pop()}`, path, undo: () => putField(path, type, key, before), redo: () => putField(path, type, key, v) });
          changed(); build();
        };
        if (f.kind === "bool") { const i = el("input"); i.type = "checkbox"; i.checked = !!cur; i.onchange = () => set(i.checked); ctrl = i; }
        else if (f.kind === "choice" && f.choices) { const s = el("select"); for (const [v, l] of f.choices) s.append(new Option(l, v)); s.value = String(cur ?? ""); s.onchange = () => set(s.value); ctrl = s; }
        else if (f.kind === "color") { const i = el("input"); i.type = "color"; i.value = /^#[0-9a-f]{6}$/i.test(String(cur ?? "")) ? String(cur) : "#ffffff"; i.onchange = () => set(i.value); ctrl = i; }
        else if (f.kind === "number") { const i = el("input"); i.inputMode = "decimal"; i.value = String(cur ?? ""); i.onchange = () => { const n = Number(i.value); if (i.value.trim() !== "" && Number.isFinite(n)) set(f.min !== undefined || f.max !== undefined ? Math.min(f.max ?? Infinity, Math.max(f.min ?? -Infinity, n)) : n); else i.value = String(c[f.key] ?? ""); }; ctrl = i; }
        else { const i = el("input"); i.value = String(cur ?? ""); i.onchange = () => set(i.value); ctrl = i; }
        bd.append(row(f.label + (f.unit ? ` (${f.unit})` : ""), ctrl, moved, f.hint ?? f.label));
      }
      const rest = spec ? spec.fields.length - fields.length : 0;
      if (rest > 0) bd.append(el("div", "note", `${rest} more field${rest > 1 ? "s" : ""} (objects, lists, rules): change them in the edit mode.`));
      bd.append(el("div", "note", "A field the component reads every frame shows at once; one read at the start shows after Keep and Play again."));
    }
    showState();
  }
  // ---- a screen UI element (the Hierarchy's Canvas): its entry changed on the running game's data and placed again
  const uiEntryNow = (id: string): UiEntry => structuredClone(screenUi.data.elements[id] ?? {});
  /** the element's entry set (a change, its undo or redo), counted against the entry before the play-test first changed it */
  const putUi = (id: string, to: UiEntry | null) => {
    const ed = editOf(UI_ROW + id); if (ed.ui0 === undefined) ed.ui0 = screenUi.data.elements[id] ? uiEntryNow(id) : null;
    const wasOn = screenUi.data.elements[id]?.active !== false;
    if (to) screenUi.data.elements[id] = structuredClone(to); else delete screenUi.data.elements[id];
    // Active: the game's own show / hide is its code's; the box ticked here shows or hides it now, and only when Active itself
    // changed (a place or a scale changed on an element the game hid, by a rule or at the first touch, showed it again and
    // played its entrance: the second review of 2026-12-03)
    const on = to?.active !== false;
    if (screenUi.regs.has(id)) { if (on !== wasOn) screenUi.show(id, on); screenUi.apply(id); }
    const now = to ? structuredClone(to) : null;
    if (same(now, ed.ui0)) { delete ed.ui; delete ed.ui0; } else if (now) ed.ui = now;
  };
  /** a change to the element's place in this orientation (its own for it, else the one both share): one undo step */
  const changeUi = (id: string, label: string, f: (p: UiPlace, e: UiEntry) => void) => {
    const before = uiEntryNow(id), after = uiEntryNow(id), side = sideNow();
    const p = after[side] ?? (after.place ??= {}); f(p, after);
    if (same(before, after)) return;
    const had = !!screenUi.data.elements[id];
    putUi(id, after);
    push({ label: `${label} of ${uiName(id)}`, path: UI_ROW + id, undo: () => putUi(id, had ? before : null), redo: () => putUi(id, after) });
    changed();
  };
  function buildUi(id: string) {
    const path = UI_ROW + id, e = screenUi.data.elements[id], ed = edits.get(path), reg = screenUi.regs.get(id);
    const nm = el("div", "name", uiName(id));
    const par = e?.parent && screenUi.regs.has(e.parent) ? e.parent : null;
    if (par) { const up = el("button", "", "↑ Parent"); up.title = `inspect ${uiName(par)}`; up.style.cssText = "float:right;font-weight:400;padding:0 6px"; up.onclick = () => choose(UI_ROW + par); nm.append(up); }
    bd.append(nm, el("div", "path", `Canvas${par ? ` › ${uiName(par)}` : ""} · ${e?.make ? `a ${e.make.kind} the Canvas makes` : "made by the game's code"} (${id})`));
    if (!reg) { bd.append(el("div", "note", "Not on the screen in this game.")); showState(); return; }
    // Active (Unity's GameObject box): shown or hidden now
    const act = el("input"); act.type = "checkbox"; act.checked = uiShown(id);
    act.onchange = () => changeUi(id, "Active", (_p, x) => { if (act.checked) delete x.active; else x.active = false; });
    bd.append(row("Active", act, !!ed?.ui && (ed.ui.active === false) !== (ed.ui0?.active === false), "shown or hidden now (the game's code may show or hide it again)"));
    live.push(() => { if (document.activeElement !== act) act.checked = uiShown(id); });
    // Rect Transform: in the orientation the screen has now
    const side = sideNow(), own = !!e?.[side], p: UiPlace = (e?.[side] ?? e?.place ?? {});
    bd.append(el("h5", "", "Rect Transform"));
    bd.append(el("div", "note", `${side === "portrait" ? "Portrait" : "Landscape"}: ${own ? "its own place in this orientation" : "the place both orientations share"}. Drag it in the game to move it.`));
    const num = (label: string, v: number | undefined, dflt: number, set: (p: UiPlace, n: number) => void, title: string) => {
      const i = el("input"); i.inputMode = "decimal"; i.title = title; i.value = String(r3(v ?? dflt));
      i.addEventListener("change", () => { const n = Number(i.value); if (i.value.trim() === "" || !Number.isFinite(n)) { i.value = String(r3(v ?? dflt)); return; } changeUi(id, label, (q) => set(q, n)); build(); });
      return i;
    };
    const moved = (k: (q: UiPlace) => unknown) => !!ed?.ui && !same(k(ed.ui[side] ?? ed.ui.place ?? {}), k(ed.ui0?.[side] ?? ed.ui0?.place ?? {}));
    const xy = el("div", "xyz"); xy.append(num("Pos X", p.dx, 0, (q, n) => { q.dx = n; }, "Pos X: canvas units from its anchor, right"), num("Pos Y", p.dy === undefined ? undefined : -p.dy || 0, 0, (q, n) => { q.dy = -n || 0; }, "Pos Y: canvas units from its anchor, up (as Unity's)"));
    const r1 = row("Pos X, Y", xy, moved((q) => [q.dx, q.dy]), "its place: canvas units from its anchor (right, up: Unity's)"); r1.classList.add("trs"); bd.append(r1);
    bd.append(row("Scale", num("Scale", p.scale, 1, (q, n) => { q.scale = n; }, "its size: 1 as made"), moved((q) => q.scale), "its size: 1 as made"));
    if (e?.make && (e.make.kind === "image" || e.make.kind === "button") && e.make.size !== undefined) {
      const w = el("input"); w.inputMode = "decimal"; w.value = String(r3(e.make.size)); w.title = "its width in canvas units";
      w.addEventListener("change", () => { const n = Number(w.value); if (!(n > 0)) { w.value = String(r3(e.make!.size ?? 0)); return; } changeUi(id, "Width", (_q, x) => { x.make = { ...x.make!, size: n }; }); build(); });
      bd.append(row("Width", w, !!ed?.ui && ed.ui.make?.size !== ed.ui0?.make?.size, "its width in canvas units"));
    }
    const an = el("span", "", `${r3(p.ax ?? 0.5)}, ${r3(1 - (p.ay ?? 0.5))}${p.stretch ? ` · stretched ${p.stretch}` : ""}`); an.style.color = "#9aa5b0";
    bd.append(row("Anchor", an, false, "the screen point it is pinned to (0 … 1 across, 0 … 1 up, as Unity's: 0, 1 the top left): set in the editor's Canvas"));
    showState();
  }
  // a drag on the chosen element in the game moves it (its Pos X / Y), one undo step at the end; the grip over it takes
  // the press, so the game never sees it
  const grip = el("div"); grip.dataset.pkNotap = ""; grip.title = "drag to move it (Pos X, Y)";
  grip.style.cssText = "position:fixed;z-index:30;display:none;cursor:move;border:1px dashed rgba(255,158,26,.9);touch-action:none";
  document.body.append(grip);
  let gripDrag: { id: string; x: number; y: number; before: UiEntry; had: boolean; dx: number; dy: number } | null = null;
  const fitGrip = () => {
    const id = open && !gripDrag ? uiIdOf(current) : gripDrag?.id ?? null;
    const q = id && uiShown(id) ? screenUi.regs.get(id)!.el.getBoundingClientRect() : null;
    if (!q) { grip.style.display = "none"; return; }
    Object.assign(grip.style, { display: "block", left: `${q.left}px`, top: `${q.top}px`, width: `${Math.max(12, q.width)}px`, height: `${Math.max(12, q.height)}px` });
  };
  grip.addEventListener("pointerdown", (ev) => {
    const id = uiIdOf(current); if (!id || ev.button !== 0) return;
    ev.preventDefault(); ev.stopPropagation();
    try { grip.setPointerCapture(ev.pointerId); } catch { /* a pointer already gone: the drag follows the grip alone */ }
    const e = screenUi.data.elements[id], p = e?.[sideNow()] ?? e?.place ?? {};
    gripDrag = { id, x: ev.clientX, y: ev.clientY, before: uiEntryNow(id), had: !!e, dx: p.dx ?? 0, dy: p.dy ?? 0 };
  });
  grip.addEventListener("pointermove", (ev) => {
    if (!gripDrag) return; ev.preventDefault(); ev.stopPropagation();
    const d = gripDrag, k = unitPx(), side = sideNow(), now = uiEntryNow(d.id), p = now[side] ?? (now.place ??= {});
    p.dx = Math.round(d.dx + (ev.clientX - d.x) / k); p.dy = Math.round(d.dy + (ev.clientY - d.y) / k);
    screenUi.data.elements[d.id] = now; screenUi.apply(d.id); fitGrip();
  });
  const endGrip = (ev: PointerEvent) => {
    const d = gripDrag; if (!d) return; ev.preventDefault(); ev.stopPropagation(); gripDrag = null;
    const after = uiEntryNow(d.id);
    // the entry back as it was, then set as one change (counted and undone as a typed one)
    if (d.had) screenUi.data.elements[d.id] = structuredClone(d.before); else delete screenUi.data.elements[d.id];
    if (!same(d.before, after)) {
      putUi(d.id, after);
      push({ label: `Move of ${uiName(d.id)}`, path: UI_ROW + d.id, undo: () => putUi(d.id, d.had ? d.before : null), redo: () => putUi(d.id, after) });
      changed(); if (current === UI_ROW + d.id) build();
    } else screenUi.apply(d.id);
  };
  grip.addEventListener("pointerup", endGrip); grip.addEventListener("pointercancel", endGrip);
  for (const t of ["click", "contextmenu", "wheel"]) grip.addEventListener(t, (ev) => { ev.preventDefault(); ev.stopPropagation(); }, { passive: false });
  const gripTick = () => { fitGrip(); requestAnimationFrame(gripTick); }; requestAnimationFrame(gripTick);

  const changed = () => { showState(); redraw(); };
  /** a paused game draws one frame for a change (its clips not moved on by it) */
  const redraw = () => { if (!h.paused?.()) return; const a = scene.animationsEnabled; scene.animationsEnabled = false; scene.render(); scene.animationsEnabled = a; };

  // ---- the edit mode's tools in the game (editor/playhandles.ts): their column and handles on the object shown while
  // the window is open; a drag is a change like a typed one
  let dragPath: string | null = null, dragFrom: NonNullable<KeptChange["trs"]> | null = null;
  const handles = playHandles({ scene, canvas: h.canvas, paused: () => !!h.paused?.(), redraw, basic: h.basic,
    target: () => (current ? world.nodes.get(current) ?? null : null),
    start: () => { dragPath = current; const t = current ? world.nodes.get(current) : null; dragFrom = t ? trsOf(t) : null; },
    moved: () => { if (dragPath) syncThin(dragPath); },
    end: () => {
      const path = dragPath, from = dragFrom; dragPath = dragFrom = null;
      const t = path ? world.nodes.get(path) : null; if (!t || !path || !from) return;
      t.computeWorldMatrix(true);
      didTrs(path, from, trsOf(t), `${handles.toolName()} of ${path.split("/").pop()}`);
      if (path === current) for (const r of bd.querySelectorAll(".row.trs")) r.classList.toggle("moved", !!editOf(path).trs);
      changed();
    } });
  const attach = () => handles.refresh();

  // ---- Pick: a click on the game chooses the object under it, and none of the click reaches the game. A see-through
  // shield over the canvas takes the whole press (down, up, click) while picking: the game's own listeners on the window
  // (a tap rule's, the joystick's) were added before this one, so stopping the canvas's events came too late for them
  // (a Pick on an object with a tap rule fired the rule)
  let picking = false;
  const meshPath = new Map<AbstractMesh, string>();
  const owner = (m: AbstractMesh | null | undefined, thinIndex: number): string | null => {
    if (!m) return null;
    if (thinIndex >= 0) for (const [p, r] of world.thin) if (r.master === m && r.index === thinIndex) return p;
    if (!meshPath.size) for (const [p, x] of world.meshes) meshPath.set(x, p);
    const byNode = new Map<unknown, string>(); for (const [p, n] of world.nodes) byNode.set(n, p);
    for (let n: unknown = m; n; n = (n as TransformNode).parent) { const p = meshPath.get(n as AbstractMesh) ?? byNode.get(n); if (p) return p; }
    return null;
  };
  const shield = el("div"); shield.dataset.pkNotap = ""; shield.style.cssText = "position:fixed;z-index:30;display:none;cursor:crosshair;background:transparent;touch-action:none";
  document.body.append(shield);
  const fitShield = () => { const r = h.canvas.getBoundingClientRect(); Object.assign(shield.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` }); };
  const pickAt = (clientX: number, clientY: number) => {
    const r = h.canvas.getBoundingClientRect(), x = clientX - r.left, y = clientY - r.top; // CSS pixels, as Babylon's own pointer
    const hit = scene.pick(x, y, (m) => m.isEnabled() && m.isVisible && !m.name.endsWith(":outline"));
    let p = owner(hit?.pickedMesh, hit?.thinInstanceIndex ?? -1);
    // as Unity's Scene view: the object drawn there, a bone's model, a prefab instance's root (its parts: ↑ Parent)
    while (p && world.byPath.get(p)?.bone) p = world.byPath.get(p)!.parent;
    if (p && world.byPath.get(p)?.instanceRoot) p = world.byPath.get(p)!.instanceRoot!;
    if (p) choose(p); else msg.textContent = "nothing of the scene there (a spawned object or the merged scenery): find it by name";
    return !!p;
  };
  // the press is the shield's: picked on the way down, the shield gone after the click that ends it
  let chose = false;
  shield.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); if (e.button === 0) chose = pickAt(e.clientX, e.clientY); });
  for (const t of ["pointermove", "pointerup", "click", "contextmenu", "wheel"]) shield.addEventListener(t, (e) => { e.preventDefault(); e.stopPropagation(); }, { passive: false });
  shield.addEventListener("pointerup", () => { if (chose) { chose = false; setTimeout(() => setPick(false), 0); } });
  const setPick = (on: boolean) => {
    picking = on; pickBtn.classList.toggle("on", on); h.canvas.style.cursor = "";
    if (on) fitShield();
    shield.style.display = on ? "block" : "none";
    if (on) { for (const r of world.thin.values()) r.master.thinInstanceEnablePicking = true; msg.textContent = "click an object in the game"; } else showState();
  };
  addEventListener("resize", () => { if (picking) fitShield(); });
  pickBtn.onclick = () => setPick(!picking);

  // ---- Reset, Keep
  reset.onclick = () => {
    for (const [path, ed] of edits) {
      const t = world.nodes.get(path), pn = world.byPath.get(path);
      if (t && ed.trs0) { t.position.fromArray(ed.trs0.pos); t.rotationQuaternion = Quaternion.FromArray(ed.trs0.rot); t.scaling.fromArray(ed.trs0.scl); t.computeWorldMatrix(true); syncThin(path); }
      if (t && ed.active0 !== undefined) t.setEnabled(ed.active0);
      for (const [type, f] of Object.entries(ed.comps0 ?? {})) {
        const laid = pn?.components?.find((x) => x.type === type) as Record<string, unknown> | undefined, run = h.components?.get(path, type), c = run ? h.components?.defs.get(run) : undefined;
        if (laid) Object.assign(laid, structuredClone(f)); if (c) Object.assign(c, structuredClone(f));
      }
    }
    for (const [path, ed] of edits) {
      const id = uiIdOf(path); if (!id || ed.ui0 === undefined) continue;
      const wasOn = screenUi.data.elements[id]?.active !== false;
      if (ed.ui0) screenUi.data.elements[id] = structuredClone(ed.ui0); else delete screenUi.data.elements[id];
      // (shown or hidden only when its Active changes back: one the game hid stays hidden; the second review of 2026-12-03)
      if (screenUi.regs.has(id)) { const on = ed.ui0?.active !== false; if (on !== wasOn) screenUi.show(id, on); screenUi.apply(id); }
    }
    edits.clear(); undos.length = redos.length = 0; build(); redraw();
  };
  keep.onclick = () => {
    const items = readKept();
    for (const [path, ed] of edits) {
      const k = (items[path] ??= {});
      if (ed.trs) k.trs = ed.trs;
      if (ed.active !== undefined) k.active = ed.active;
      if (ed.ui) k.ui = structuredClone(ed.ui);
      for (const [type, f] of Object.entries(ed.comps ?? {})) if (Object.keys(f).length) Object.assign(((k.comps ??= {})[type] ??= {}), structuredClone(f));
    }
    writeKept(items); edits.clear(); build();
    const n = Object.keys(items).length;
    msg.textContent = `kept on ${n} object${n > 1 ? "s" : ""}: the edit mode takes them when you stop (▶ or ⌘P)`;
  };

  // ---- the window: floats, dragged by its title, its place kept in this browser
  let open = false;
  const OPEN_KEY = "pk-pi-open";
  const tick = () => { if (!open) return; for (const f of live) f(); setTimeout(tick, 250); };
  const place = dockable({ id: "play-inspector", label: "Inspector", box, handle: hd, dock: () => null,
    defaults: () => ({ x: Math.max(8, innerWidth - 330 - 12), y: 44, w: 330, h: Math.min(560, innerHeight - 60) }), onClose: () => api.toggle(false) });
  const api: PlayInspector = {
    button,
    toggle(on = !open) {
      const was = open; open = on; box.classList.toggle("on", on);
      if (on && !was) { place.show(); handles.show(true); build(); tick(); } else if (!on && was) { place.hide(); setPick(false); handles.show(false); }
      button.style.background = on ? "#c9a54a" : ""; button.style.color = on ? "#1b2026" : "";
      try { sessionStorage.setItem(OPEN_KEY, on ? "1" : "0"); } catch { /* not kept */ }
      api.onToggle?.(on);
    },
    isOpen: () => open,
    show: (path) => { if (path !== current) choose(path, false); },
    showHandles: (on) => handles.show(on),
  };
  button.onclick = () => api.toggle();
  close.onclick = () => api.toggle(false);
  try { if (!h.basic && sessionStorage.getItem(OPEN_KEY) === "1") setTimeout(() => api.toggle(true), 300); } catch { /* closed */ }
  showState();
  return api;
}
