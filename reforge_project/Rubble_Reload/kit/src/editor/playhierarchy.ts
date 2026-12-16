// Kit. Dev only: Unity's Hierarchy while playing, in the play-test (?play). The edit mode's selection comes along (Unity
// keeps it in Play mode): its row is lit and a frame with its name is drawn round it in the game, so what is selected stays in view
// (Tyler, 2026-11-25: "khi bấm play vẫn có nút bấm hiện Hierarchy để dễ dàng xem đang chọn gì"). A click on a row selects
// that object (the edit mode keeps it when the play-test stops; the Inspector while playing shows it); an object off in
// the game is dimmed, as the game turns it on and off. Objects the game's code makes while playing are not in the list.
//
// Unity's Canvas is a GameObject of the Hierarchy, there in Play mode too (Tyler, 2026-12-02: "phần hierarchy trong play
// mode ko có mục canvas nên không biết chỉnh / kéo thả chỗ khác ntn"): after the scene's objects, a Canvas row holds the
// screen UI's elements (ui/screenui.ts), each under its parent panel, dimmed while hidden; one chosen is boxed on the
// screen, and the Inspector while playing shows its Rect Transform, changed (and dragged in the game) at once.
import type { Scene } from "@babylonjs/core/scene";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { World } from "../scene/world";
import type { PlacedNode } from "../scene/layout";
import { dockable } from "./floatwin";
import { screenUi } from "../ui/screenui";

/** a screen UI element's row path in the Hierarchy and the Inspector while playing: `ui:<its id>`; the Canvas row `ui:` */
export const UI_ROW = "ui:";
export const uiIdOf = (path: string | null) => (path && path.startsWith(UI_ROW) && path.length > UI_ROW.length ? path.slice(UI_ROW.length) : null);
/** the element's name as the Canvas lists it: its label, else its id (the kind the screen UI adds to a made one left out) */
export const uiName = (id: string) => screenUi.data.elements[id]?.label ?? screenUi.regs.get(id)?.label.replace(/ \((?:image|text|button|panel|slider|toggle|input|dropdown|scroll|bar|count)\)$/, "") ?? id;
/** on the screen now: shown, it and its panels (display none anywhere up the page hides it) */
export const uiShown = (id: string) => { const e = screenUi.regs.get(id)?.el; return !!e && e.isConnected && e.getClientRects().length > 0; };

const CSS = `
.pk-ph { position: fixed; z-index: 31; display: none; flex-direction: column; font: 12px/1.4 system-ui, sans-serif; color: #e8ecef; background: rgba(22, 26, 30, .96); border: 1px solid #3d464f; border-radius: 6px; overflow: hidden; }
.pk-ph.on { display: flex; }
.pk-ph .hd { display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-bottom: 1px solid #2c333a; } .pk-ph .hd b { flex: 1; }
.pk-ph .hd button { font: inherit; color: #e8ecef; background: #2a3138; border: 1px solid #3d464f; border-radius: 3px; padding: 0 7px; cursor: pointer; }
.pk-ph .q { margin: 6px 8px; font: inherit; color: #e8ecef; background: #12161a; border: 1px solid #3d464f; border-radius: 3px; padding: 2px 6px; }
.pk-ph .bd { flex: 1; overflow: auto; padding: 0 0 6px; }
.pk-ph .r { display: flex; align-items: center; gap: 2px; padding: 1px 8px 1px 0; cursor: pointer; white-space: nowrap; }
.pk-ph .r:hover { background: #2a3138; } .pk-ph .r.sel { background: #b07d10; color: #111; } .pk-ph .r.off { color: #6c7680; } .pk-ph .r.sel.off { color: #3a2a05; }
.pk-ph .tw { flex: none; width: 14px; text-align: center; color: #8a96a3; font-size: 9px; } .pk-ph .r.sel .tw { color: #3a2a05; }
.pk-ph .pp { color: #7d8893; margin-left: 6px; font-size: 11px; overflow: hidden; text-overflow: ellipsis; }
.pk-ph .ft { padding: 4px 10px; border-top: 1px solid #2c333a; color: #9aa5b0; font-size: 11px; }
.pk-ph-box { position: fixed; z-index: 29; display: none; pointer-events: none; border: 2px solid #ff9e1a; border-radius: 3px; box-shadow: 0 0 0 1px rgba(0, 0, 0, .45); }
.pk-ph-box span { position: absolute; left: -2px; bottom: 100%; margin-bottom: 2px; font: 600 11px/1.3 system-ui, sans-serif; color: #1b2026; background: #ff9e1a; border-radius: 3px; padding: 0 5px; white-space: nowrap; }
`;
const STATE_KEY = "pk-edit-state"; // the edit mode's view and selection (editor.ts): read at the start, written on a click
const OPEN_KEY = "pk-ph-open", FOLD_KEY = "pk-ph-open-rows";

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const readState = (): Record<string, unknown> | null => { try { return JSON.parse(sessionStorage.getItem(STATE_KEY) ?? "null") as Record<string, unknown> | null; } catch { return null; } };

export interface PlayHierarchy { button: HTMLButtonElement; toggle(on?: boolean): void; isOpen(): boolean;
  /** another window chose an object (the Inspector's Pick): its row lit, the frame round it */
  select(path: string | null): void;
  /** a row clicked */
  onSelect?: (path: string) => void;
  /** the object selected now */
  selected(): string | null;
  /** the window opened or closed */
  onToggle?: (on: boolean) => void;
  /** a short message in the window's footer, until the selection is shown again (Basic's undo says what it undid) */
  note(text: string): void }

export function playHierarchy(h: { scene: Scene; world: World }): PlayHierarchy {
  if (!document.getElementById("pk-ph-css")) { const s = el("style"); s.id = "pk-ph-css"; s.textContent = CSS; document.head.append(s); }
  const { scene, world } = h;
  const button = el("button", "", "Hierarchy"); button.style.cssText = "width:auto;padding:0 7px";
  button.title = "the scene's objects while playing: the one selected in the edit mode is lit and boxed in the game; a click selects another";
  const box = el("div", "pk-ph"), hd = el("div", "hd"), q = el("input", "q"), bd = el("div", "bd"), ft = el("div", "ft");
  const close = el("button", "", "✕");
  hd.append(el("b", "", "Hierarchy (playing)"), close); hd.title = "drag to move the window";
  q.placeholder = "Search…";
  box.append(hd, q, bd, ft);
  // a press in the window is not a touch on the game (the joystick listens on the window)
  for (const t of ["pointerdown", "pointerup", "pointermove", "wheel", "keydown", "keyup"]) box.addEventListener(t, (e) => e.stopPropagation());
  box.dataset.pkNotap = "";
  document.body.append(box);

  const listed = (p: PlacedNode) => !p.bone;
  const roots = () => world.placed.filter((p) => listed(p) && !p.parentNode);
  const kids = (p: PlacedNode) => p.children.filter(listed);
  const onInGame = (path: string) => { const u = uiIdOf(path); if (u) return uiShown(u); const t = world.nodes.get(path); return t ? t.isEnabled(true) : true; };
  // the screen UI's elements: those the game registered (made from ui.json, or the code's own), by their panels
  const uiIds = () => [...screenUi.regs.keys()];
  const uiParent = (id: string) => { const p = screenUi.data.elements[id]?.parent; return p && screenUi.regs.has(p) ? p : null; };
  const uiKids = (id: string | null) => uiIds().filter((x) => uiParent(x) === id);
  const valid = (path: string | null) => !!path && (world.byPath.has(path) || !!(uiIdOf(path) && screenUi.regs.has(uiIdOf(path)!)));

  // the selection: the edit mode's at the start
  const st = readState();
  let selected: string | null = typeof st?.selected === "string" && world.byPath.has(st.selected) ? st.selected : null;
  let noteText = "", noteUntil = 0; // a footer message (note) and until when it stays

  // the rows unfolded (kept in this browser tab), the selection's parents unfolded
  const unfolded = new Set<string>();
  try { for (const p of JSON.parse(sessionStorage.getItem(FOLD_KEY) ?? "[]") as string[]) unfolded.add(p); } catch { /* none */ }
  const keepFolds = () => { try { sessionStorage.setItem(FOLD_KEY, JSON.stringify([...unfolded])); } catch { /* this page */ } };
  const reveal = (path: string | null) => {
    const u = uiIdOf(path);
    if (u) { unfolded.add(UI_ROW); for (let p = uiParent(u); p; p = uiParent(p)) unfolded.add(UI_ROW + p); }
    else for (let p = path ? world.byPath.get(path)?.parentNode : null; p; p = p.parentNode) unfolded.add(p.path);
    keepFolds();
  };
  reveal(selected);

  const rows = new Map<string, HTMLElement>();
  const build = () => {
    rows.clear();
    const out: HTMLElement[] = [], t = q.value.trim().toLowerCase();
    const row = (p: PlacedNode, depth: number, flat: boolean) => {
      const r = el("div", "r"); r.dataset.path = p.path; r.title = p.path;
      r.style.paddingLeft = `${4 + (flat ? 0 : depth * 12)}px`;
      const ks = kids(p), tw = el("span", "tw", !flat && ks.length ? (unfolded.has(p.path) ? "▼" : "▶") : "");
      tw.onclick = (e) => { if (flat || !ks.length) return; e.stopPropagation(); if (unfolded.has(p.path)) unfolded.delete(p.path); else unfolded.add(p.path); keepFolds(); build(); };
      const i = p.path.lastIndexOf("/");
      r.append(tw, el("span", "", p.path.slice(i + 1)));
      if (flat && i > 0) r.append(el("span", "pp", p.path.slice(0, i)));
      r.onclick = () => choose(p.path);
      rows.set(p.path, r); out.push(r);
      if (!flat && unfolded.has(p.path)) for (const c of ks) row(c, depth + 1, false);
    };
    // the Canvas and its elements (Unity's Canvas, a GameObject of the Hierarchy)
    const uiRow = (id: string | null, depth: number, flat: boolean) => {
      const path = UI_ROW + (id ?? ""), ks = flat ? [] : uiKids(id);
      const r = el("div", "r"); r.dataset.path = path; r.title = id ? `screen UI element ${id}` : "the screen UI (the editor's Canvas): its elements, each under its panel";
      r.style.paddingLeft = `${4 + (flat ? 0 : depth * 12)}px`;
      const tw = el("span", "tw", ks.length ? (unfolded.has(path) ? "▼" : "▶") : "");
      const fold = () => { if (unfolded.has(path)) unfolded.delete(path); else unfolded.add(path); keepFolds(); build(); };
      tw.onclick = (e) => { if (!ks.length) return; e.stopPropagation(); fold(); };
      r.append(tw, el("span", "", id ? uiName(id) : "Canvas"));
      if (flat && id && uiParent(id)) r.append(el("span", "pp", `Canvas/${uiName(uiParent(id)!)}`));
      r.onclick = () => { if (id) choose(path); else fold(); };
      rows.set(path, r); out.push(r);
      if (!flat && unfolded.has(path)) for (const c of ks) uiRow(c, depth + 1, false);
    };
    if (t) {
      for (const p of world.placed.filter((x) => listed(x) && x.path.split("/").pop()!.toLowerCase().includes(t)).slice(0, 200)) row(p, 0, true);
      for (const id of uiIds().filter((x) => uiName(x).toLowerCase().includes(t) || x.toLowerCase().includes(t)).slice(0, 100)) uiRow(id, 0, true);
    } else {
      for (const p of roots()) row(p, 0, false);
      if (uiIds().length) uiRow(null, 0, false);
    }
    bd.replaceChildren(...out);
    if (!out.length) bd.append(el("div", "pp", t ? "  no object of that name" : "  the scene has no objects"));
    mark(); dim();
  };
  const mark = () => {
    for (const [p, r] of rows) r.classList.toggle("sel", p === selected);
    const pn = selected ? world.byPath.get(selected) : null, ui = uiIdOf(selected);
    if (performance.now() < noteUntil) { ft.textContent = noteText; return; }
    ft.textContent = ui ? `Selected: ${uiName(ui)} (screen UI)${uiShown(ui) ? "" : " (hidden in the game now)"}`
      : pn ? `Selected: ${pn.path.split("/").pop()}${onInGame(pn.path) ? "" : " (off in the game now)"}` : "Nothing selected: click a row";
  };
  const dim = () => { for (const [p, r] of rows) r.classList.toggle("off", !onInGame(p)); };

  // ---- the frame round the selected object in the game: its bounds as the camera sees them, a rectangle over the canvas
  // (a 1-pixel line in the 3D scene was too thin to see on a sharp screen), with its name; follows it at each frame
  const frame = el("div", "pk-ph-box"), tag = el("span"); frame.append(tag); frame.dataset.pkNotap = ""; document.body.append(frame);
  const canvas = scene.getEngine().getRenderingCanvas();
  const corner = new Vector3();
  const drawBox = () => {
    // a screen UI element: its box on the page
    const ui = open ? uiIdOf(selected) : null;
    if (ui) {
      const q = uiShown(ui) ? screenUi.regs.get(ui)!.el.getBoundingClientRect() : null;
      if (!q) { frame.style.display = "none"; return; }
      Object.assign(frame.style, { display: "block", left: `${q.left - 3}px`, top: `${q.top - 3}px`, width: `${q.width + 2}px`, height: `${q.height + 2}px` });
      tag.textContent = uiName(ui); return;
    }
    const t = open && selected ? world.nodes.get(selected) : null, cam = scene.activeCamera;
    if (!t || !cam || !canvas || !t.isEnabled(true)) { frame.style.display = "none"; return; }
    const eng = scene.getEngine(), w = eng.getRenderWidth(), hgt = eng.getRenderHeight(), vp = cam.viewport.toGlobal(w, hgt), r = canvas.getBoundingClientRect();
    let { min, max } = t.getHierarchyBoundingVectors(true);
    // an empty object (no mesh under it, or drawn in the merged scenery): a small square at its place
    if (!Number.isFinite(min.x) || !Number.isFinite(max.x)) { const p = t.getAbsolutePosition(); min = p; max = p; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < 8; k++) {
      corner.set(k & 1 ? max.x : min.x, k & 2 ? max.y : min.y, k & 4 ? max.z : min.z);
      const p = Vector3.Project(corner, Matrix.IdentityReadOnly, scene.getTransformMatrix(), vp);
      const x = r.left + (p.x / w) * r.width, y = r.top + (p.y / hgt) * r.height;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    if (x1 - x0 < 16) { const c = (x0 + x1) / 2; x0 = c - 8; x1 = c + 8; }
    if (y1 - y0 < 16) { const c = (y0 + y1) / 2; y0 = c - 8; y1 = c + 8; }
    Object.assign(frame.style, { display: "block", left: `${x0 - 4}px`, top: `${y0 - 4}px`, width: `${x1 - x0 + 4}px`, height: `${y1 - y0 + 4}px` });
    tag.textContent = selected!.split("/").pop()!;
  };
  scene.onAfterRenderObservable.add(() => { if (open) drawBox(); });
  // the rows dimmed as the game turns objects on and off (a few times a second); the frame also while paused (no frames drawn)
  let open = false;
  const tick = () => { if (!open) return; drawBox(); dim(); mark(); setTimeout(tick, 200); };

  const choose = (path: string | null, from = true) => {
    selected = valid(path) ? path : null;
    // the edit mode takes this selection when the play-test stops (Unity keeps the selection across Play); a screen UI
    // element is the Canvas's there, not the scene's
    const s = readState();
    if (s && !uiIdOf(selected)) { s.selected = selected; s.selection = selected ? [selected] : []; try { sessionStorage.setItem(STATE_KEY, JSON.stringify(s)); } catch { /* this page */ } }
    reveal(selected);
    if (from && selected) api.onSelect?.(selected);
    if (!rows.has(selected ?? "") && selected && !q.value) build(); else mark();
    rows.get(selected ?? "")?.scrollIntoView({ block: "nearest" });
    drawBox();
  };
  q.oninput = build;

  const place = dockable({ id: "play-hierarchy", label: "Hierarchy", box, handle: hd, dock: () => null,
    defaults: () => ({ x: 8, y: 44, w: 260, h: Math.min(520, innerHeight - 60) }), onClose: () => api.toggle(false) });
  const api: PlayHierarchy = {
    button,
    toggle(on = !open) {
      const was = open; open = on; box.classList.toggle("on", on);
      if (on && !was) { place.show(); build(); rows.get(selected ?? "")?.scrollIntoView({ block: "center" }); tick(); }
      else if (!on && was) { place.hide(); drawBox(); }
      button.style.background = on ? "#c9a54a" : ""; button.style.color = on ? "#1b2026" : "";
      try { sessionStorage.setItem(OPEN_KEY, on ? "1" : "0"); } catch { /* not kept */ }
      if (on !== was) api.onToggle?.(on);
    },
    isOpen: () => open,
    select: (path) => { if (path !== selected) choose(path, false); },
    selected: () => selected,
    note: (text) => { noteText = text; noteUntil = performance.now() + 2500; ft.textContent = text; },
  };
  button.onclick = () => api.toggle();
  close.onclick = () => api.toggle(false);
  try { if (sessionStorage.getItem(OPEN_KEY) === "1") setTimeout(() => api.toggle(true), 300); } catch { /* closed */ }
  return api;
}
