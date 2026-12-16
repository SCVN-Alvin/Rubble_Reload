// Kit. Dev only: Unity's Canvas in the edit mode (Tyler, 2026-11-28: "tôi cần UI trước"; the editor, not the play-test).
// The screen UI (ui/screenui.ts, assets/ui.json) is laid out in the Game view's phone frame, portrait or landscape by its
// shape, and edited there: the Hierarchy's Canvas section lists its elements (the ones ui.json makes, and the game's own
// while the game shows them), a click chooses one, a drag moves it, a corner sizes it; the Inspector's Rect Transform
// sets its anchor (Unity's nine presets), its place from the anchor, its size as a share of the screen or a scale, and
// whether it shows, each orientation its own (as the phone is held); an Image or a Text made by the data takes its picture,
// words, font, size and colour there. GameObject › UI › Image / Text makes one. The Scene view hides the screen UI (Unity
// draws the Canvas over the Game view). What changes goes through the editor's undo and Save (assets/ui.json).
import { strings as localeStrings } from "../ui/locale";
import { screenUi, shownRect, sideNow, unitPx, setUiFrame, setUiSafe, placeOf, separate, LOOP_DEFAULTS, type Side, type UiEntry, type UiPlace, type UiAnimStep, type UiLoop, type UiFollow, type UiMake } from "../ui/screenui";
import { topmost, freeName, reparented, atLeast, sharePct, scaleOf } from "./uicanvasdata";
/** a kind other elements sit in: a Panel, a Scroll View */
const holds = (k: string | undefined) => k === "panel" || k === "scroll";
const KIND_NAME: Record<string, string> = { panel: "Panel", button: "Button", image: "Image", text: "Text", slider: "Slider", toggle: "Toggle", scroll: "Scroll View", input: "Input Field", dropdown: "Dropdown", rawimage: "Raw Image" };
type NewKind = "image" | "text" | "button" | "panel" | "hand" | "slider" | "toggle" | "scroll" | "input" | "dropdown" | "rawimage";

export interface UiCanvasHost {
  /** the project's Render Textures (a Raw Image's Texture: scene/rendertex.ts) */
  renderTextures?(): string[];
  /** the scene's objects (a UI element set on one: Follows (3D)) */
  nodes?(): string[];
  /** the Game view's phone frame in window pixels; null while the Scene view is up */
  frame(): DOMRect | null;
  /** the Scene view's box in window pixels while it is up (its World Space elements drawn there), else null */
  sceneRect?(): DOMRect | null;
  /** the Game view's phone's safe area (CSS px from its top, right, bottom, left edges); null: none */
  safe?(): [number, number, number, number] | null;
  /** to the Game view (a UI element chosen from the Scene view) */
  toGame(): void;
  /** the scene's selection let go (a UI element chosen) */
  dropWorld(): void;
  /** the project's UI images (assets/ui) and fonts (assets/fonts) */
  images(): string[]; fonts(): string[];
  /** the UI data changed: `live` while a drag or a field goes on, one undo step when it ends */
  changed(what: string, live: boolean): void;
  status(msg: string): void;
  /** a UI element chosen or let go (the Inspector shows its block instead of "Nothing selected") */
  chosen(on: boolean): void;
  /** a UI element the data makes renamed, with what names it (its panel's children, the When → Do rules): null when
   * done, else why not */
  rename(from: string, to: string): string | null;
  /** the When → Do lists' counters and the item kinds the components name (a fill follows one) */
  names(): { vars: string[]; kinds: string[] };
  /** the End Card component's card shown still in the Game view (a win's or a fail's), or taken away (null); `play`: its
   * entrance played first, as the game plays it */
  endCard(kind: "win" | "fail" | null, play?: boolean): boolean;
  /** the scene has an End Card component */
  hasEndCard(): boolean;
  /** a menu at a point (the Hierarchy's right-click menu); "-" a line between groups */
  menu?(items: UiMenuItem[], x: number, y: number): void;
}
export interface UiMenuItem { label: string; key?: string; run?: () => void; off?: string | null }
export interface UiCanvas {
  /** the Hierarchy's Canvas section and the Inspector's block for the chosen element */
  list: HTMLElement; inspector: HTMLElement;
  selected(): string | null;
  /** the Canvas itself chosen (its Canvas Scaler in the Inspector) */
  rootChosen(): boolean;
  select(id: string | null): void;
  /** the chosen element's name typed in its Canvas row (Unity's F2 and double-click in the Hierarchy): false when it keeps its name */
  startRename(): boolean;
  /** a new element the data makes (GameObject › UI): its id */
  make(kind: NewKind): string | null;
  /** Unity's Edit menu on the chosen elements the data makes (⌘C, ⌘V / ⌘⇧V into the chosen Panel, ⌘D, Delete), what sits
   * in a Panel with it; the game's own elements are not copied or deleted (said in the status bar) */
  copy(): void; cut(): void; paste(asChild: boolean): void; duplicate(): void; remove(): void;
  /** how many elements Copy holds (0: none) */
  held(): number;
  /** the data changed from outside (an undo): the elements made again, the panels drawn again */
  refresh(): void;
  /** the list drawn again (a component added or taken away: the End Card preview offered or not) */
  relist(): void;
  /** an element set on a 3D object, as a Canvas made the object's child in Unity's Hierarchy (a Canvas row dropped on the
   * object's row): false, with why, when it cannot be (in a panel, or one of the game's own) */
  setOn3D(id: string, path: string): string | true;
  probe(): unknown;
}

const CSS = `
.pk-uic { position: fixed; inset: 0; z-index: 7; pointer-events: none; }
.pk-uic .box { position: fixed; pointer-events: auto; outline: 1px dashed rgba(120,190,255,.75); cursor: move; touch-action: none; }
.pk-uic .box.sel { outline: 2px solid #5aa8ff; background: rgba(90,168,255,.08); }
.pk-uic .box .h { position: absolute; width: 10px; height: 10px; margin: -5px 0 0 -5px; background: #e8f1ff; border: 1px solid #2f6fd1; border-radius: 2px; }
.pk-uic .box .h.nw, .pk-uic .box .h.se { cursor: nwse-resize; } .pk-uic .box .h.ne, .pk-uic .box .h.sw { cursor: nesw-resize; }
.pk-uic .box .nm { position: absolute; left: 0; top: -16px; font: 10px system-ui, sans-serif; color: #0d1a2b; background: #7fb4ff; padding: 0 4px; border-radius: 3px; white-space: nowrap; pointer-events: none; }
.pk-uic .anchor { position: fixed; width: 12px; height: 12px; margin: -6px 0 0 -6px; pointer-events: none; }
.pk-uic .anchor::before, .pk-uic .anchor::after { content: ""; position: absolute; background: #ffcf5a; }
.pk-uic .anchor::before { left: 5px; top: 0; width: 2px; height: 12px; } .pk-uic .anchor::after { top: 5px; left: 0; height: 2px; width: 12px; }
#ui.pk-ui-worldonly > *:not([data-world]) { display: none !important; }
.ed-uicanvas { margin: 0 6px 6px; border-top: 1px solid #2c333a; padding-top: 4px; }
.ed-uicanvas .hd { display: flex; align-items: center; gap: 4px; color: #9aa5b0; font-size: 11px; }
.ed-uicanvas .hd b { flex: 1; min-width: 0; color: #c9d1d8; font-weight: 600; white-space: nowrap; }
.ed-uicanvas .row { padding: 2px 6px 2px 18px; border-radius: 3px; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ed-uicanvas .row:hover { background: #1f252b; } .ed-uicanvas .row.sel { background: #3a6ea5; } .ed-uicanvas .row.off { color: #6f7b86; }
.ed-uicanvas .empty { color: #6f7b86; font-size: 11px; padding: 2px 6px; }
.ed-uicanvas .row.dropin { outline: 1px solid #3b8eea; } .ed-uicanvas .row.dropbefore { box-shadow: inset 0 2px 0 #3b8eea; } .ed-uicanvas .row.dropafter { box-shadow: inset 0 -2px 0 #3b8eea; }
.ed-uiinsp { display: none; } .ed-uiinsp.on { display: block; }
.ed-uiinsp .side { color: #9aa5b0; font-size: 11px; margin: 2px 0 6px; }
.ed-uiinsp .g9 { display: grid; grid-template-columns: repeat(4, 22px); gap: 3px; }
.ed-uiinsp .g9 button { font-size: 11px; line-height: 1; color: #9aa5b0; }
.ed-uiinsp .g9 button { width: 22px; height: 18px; padding: 0; }
.ed-uiinsp .g9 button.on { background: #f0c65a; border-color: #f0c65a; }
.ed-uiinsp .note { color: #6f7b86; font-size: 11px; margin: 4px 0 6px; }
`;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const x = document.createElement(tag); if (cls) x.className = cls; if (text) x.textContent = text; return x; };
const ANCHORS: [string, number, number][] = [["top left", 0, 0], ["top", 0.5, 0], ["top right", 1, 0], ["left", 0, 0.5], ["middle", 0.5, 0.5], ["right", 1, 0.5], ["bottom left", 0, 1], ["bottom", 0.5, 1], ["bottom right", 1, 1]];
const round = (x: number, k = 1) => Math.round(x * k) / k;
const MODKEY = typeof navigator !== "undefined" && /Mac/.test(navigator.platform) ? "⌘" : "Ctrl";

export function uiCanvas(h: UiCanvasHost): UiCanvas {
  if (!document.getElementById("pk-uic-css")) { const s = el("style"); s.id = "pk-uic-css"; s.textContent = CSS; document.head.append(s); }
  // the screen: the game's own UI layer (#ui) made the Game view's phone, a box its size at its place, which is what a
  // position: fixed inside it is counted from (its transform), so whatever the game's code puts there (the elements the
  // data makes, the kit's money pill, a project's HUD built in the edit mode) lays out on the phone; cut to it (its
  // overflow), hidden in the Scene view. The boxes and handles over it
  const screen = document.getElementById("ui") ?? (() => { const d = el("div"); d.id = "ui"; document.body.append(d); return d; })();
  screenUi.host = null; screenUi.editing = true; screenUi.stopAnims(); // (a button pressed in the Game view is being placed, not clicked; the UI stands still, its animations played on ▶)
  const layer = el("div", "pk-uic"); document.body.append(layer);
  const anchorMark = el("div", "anchor"); layer.append(anchorMark);
  let sel: string | null = null, shownNow: boolean | null = null, lastFrame = "";
  /** the Canvas itself chosen (its header): the Inspector shows its Canvas Scaler */
  let rootSel = false;
  // the others chosen with it (Unity's multi-selection: ⌘ / Ctrl + click adds or takes one away, Shift + click a range);
  // `sel` stays the active one, the one the Inspector's single block shows
  const more = new Set<string>();
  const chosenAll = (): string[] => (sel ? [sel, ...[...more].filter((x) => x !== sel)] : []);
  const isChosen = (id: string) => id === sel || more.has(id);
  let listOrder: string[] = [];
  const entry = (id: string): UiEntry => (screenUi.data.elements[id] ??= {});
  // its place (Unity's one Rect Transform: both orientations), or this orientation's when it keeps one per side
  /** its pivot's point on the screen (`r`: its box there): Pos X / Y count to it, so a place counted again from a new
   * anchor, box or parent keeps it where it is, as Unity does (finding ch, 2026-12-08: counted from its middle, a pivot
   * off the middle moved it by half its size at each anchor picked) */
  const pivotPt = (pv: [number, number] | undefined, r: DOMRect): [number, number] => [r.left + (pv?.[0] ?? 0.5) * r.width, r.top + (pv?.[1] ?? 0.5) * r.height];
  const place = (id: string, side: Side = sideNow()): UiPlace => { const e = entry(id); return separate(e) ? (e[side] ??= {}) : (e.place ??= {}); };
  /** its place set new: both orientations', or this one's when it keeps one per side */
  const setPlace = (id: string, pl: UiPlace, side: Side = sideNow()) => { const e = entry(id); if (separate(e)) e[side] = pl; else e.place = pl; };
  // the made ones in assets/ui.json's order (a rename or an undo keeps their place), then the game's own
  // (an entry of the data with nothing in it, a part not on show chosen once: not listed)
  const kept = (e: UiEntry | undefined) => !!e && Object.values(e).some((v) => v !== undefined && !(v && typeof v === "object" && !Object.keys(v).length));
  const ids = () => { const d = screenUi.data.elements; return [...new Set([...Object.keys(d).filter((k) => d[k]?.make), ...screenUi.regs.keys(), ...Object.keys(d).filter((k) => kept(d[k]))])]; };
  const label = (id: string) => {
    const r = screenUi.regs.get(id); if (r) return r.label;
    // the End Card's parts, not on show: named as the card names them
    const c = /^endcard\.(?:(win|fail)\.)?(title|icon|button)$/.exec(id);
    return c ? `${c[1] === "fail" ? "Fail card" : c[1] ? "Win card" : "End card"}: ${c[2]} (End Card preview shows it)` : `${id} (shown by the game's code)`;
  };

  // ---- the Game view: the UI laid out in its frame, shown only there, a box on each element
  setUiSafe(() => h.safe?.() ?? null);
  setUiFrame(() => h.frame());
  const boxes = new Map<string, HTMLElement>();
  let drag: { id: string; mode: "move" | "size"; x0: number; y0: number; p0: UiPlace; cx: number; cy: number; d0: number; t0?: [number, number]; moved?: boolean; group?: { id: string; p0: UiPlace }[] } | null = null;
  /** an element of a Layout Group put at `to` among the panel's elements (assets/ui.json's order is the row's) */
  const reorder = (id: string, to: number) => {
    const d = screenUi.data.elements, par = d[id]?.parent, keys = Object.keys(d);
    const sibs = keys.filter((k) => d[k].parent === par && k !== id); sibs.splice(Math.max(0, Math.min(sibs.length, to)), 0, id);
    let j = 0; const out = keys.map((k) => (d[k].parent === par ? sibs[j++] : k));
    const next: typeof d = {}; for (const k of out) next[k] = d[k];
    screenUi.data.elements = next; screenUi.applyAll();
  };
  const parentOf = (id: string) => screenUi.data.elements[id]?.parent;
  const siblingsOf = (pid: string) => Object.keys(screenUi.data.elements).filter((k) => screenUi.data.elements[k].parent === pid);
  const siblings = (id: string) => { const d = screenUi.data.elements, par = d[id]?.parent; return Object.keys(d).filter((k) => d[k].parent === par); };
  const boxOf = (id: string) => {
    let b = boxes.get(id);
    if (!b) {
      b = el("div", "box"); const nm = el("span", "nm"); b.append(nm);
      for (const c of ["nw", "ne", "sw", "se"]) { const k = el("div", `h ${c}`); k.dataset.c = c; b.append(k); }
      b.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return; e.preventDefault(); e.stopPropagation();
        // ⌘ / Ctrl / Shift + click: one more chosen, or one let go (nothing dragged)
        if (e.metaKey || e.ctrlKey || e.shiftKey) { toggle(id); return; }
        const corner = (e.target as HTMLElement).dataset.c;
        // one of several chosen, taken by its middle: they all move together (those a Layout Group places stay its own)
        const together = !corner && more.size > 0 && isChosen(id);
        if (!together) select(id);
        const r = shownRect(screenUi.regs.get(id)!.el); if (!r) return;
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        drag = { id, mode: corner ? "size" : "move", x0: e.clientX, y0: e.clientY, p0: { ...place(id) }, cx, cy, d0: Math.max(4, Math.hypot(e.clientX - cx, e.clientY - cy)) };
        // (2026-11-30 (review): the topmost of them only, as Unity moves them: a child chosen with its panel moved twice)
        if (together) { drag.group = topmost(chosenAll().filter((x) => screenUi.regs.has(x) && !screenUi.grouped(x)), parentOf).map((x) => ({ id: x, p0: { ...place(x) } })); b!.setPointerCapture(e.pointerId); return; }
        // in a Layout Group it is dragged to another place in the row (its own place is the row's)
        if (!corner && screenUi.grouped(id)) { const t = (screenUi.regs.get(id)!.el.style.translate || "0px 0px").split(" ").map(parseFloat); drag.t0 = [t[0] || 0, t[1] || 0]; }
        b!.setPointerCapture(e.pointerId);
      });
      layer.append(b); boxes.set(id, b);
    }
    return b;
  };
  const onMove = (e: PointerEvent) => {
    if (!drag) return;
    if (drag.group) {
      for (const g of drag.group) {
        const q = place(g.id), uu = (unitPx() || 1) * screenUi.boxFor(g.id).ps;
        q.dx = round((g.p0.dx ?? 0) + (e.clientX - drag.x0) / uu); q.dy = round((g.p0.dy ?? 0) + (e.clientY - drag.y0) / uu);
        screenUi.apply(g.id);
      }
      h.changed("moved", true); return;
    }
    const p = place(drag.id), u = (unitPx() || 1) * screenUi.boxFor(drag.id).ps;
    if (drag.t0) {
      const ps = screenUi.boxFor(drag.id).ps || 1, dx = (e.clientX - drag.x0) / ps, dy = (e.clientY - drag.y0) / ps;
      if (Math.hypot(dx, dy) > 3) drag.moved = true;
      screenUi.regs.get(drag.id)!.el.style.translate = `${(drag.t0[0] + dx).toFixed(1)}px ${(drag.t0[1] + dy).toFixed(1)}px`;
      return;
    }
    if (drag.mode === "move") {
      const ddx = (e.clientX - drag.x0) / u, ddy = (e.clientY - drag.y0) / u, p0 = drag.p0;
      // stretched on an axis: both its margins shift (Unity's), else its place
      if (p0.stretch?.includes("x")) { p.l = round((p0.l ?? 0) + ddx) || undefined; p.r = round((p0.r ?? 0) - ddx) || undefined; } else p.dx = round((p0.dx ?? 0) + ddx);
      if (p0.stretch?.includes("y")) { p.t = round((p0.t ?? 0) + ddy) || undefined; p.b = round((p0.b ?? 0) - ddy) || undefined; } else p.dy = round((p0.dy ?? 0) + ddy);
    } else {
      // a corner: the size from the centre, as far as the pointer is from it (a share of the screen when it has one)
      const k = Math.max(0.05, Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy) / drag.d0);
      if (drag.p0.w || drag.p0.h) { if (drag.p0.w) p.w = round(drag.p0.w * k, 1000); if (drag.p0.h) p.h = round(drag.p0.h * k, 1000); }
      else p.scale = round((drag.p0.scale ?? 1) * k, 100);
    }
    screenUi.apply(drag.id); h.changed("moved", true); fields();
  };
  const onUp = () => {
    if (!drag) return; const d = drag; drag = null;
    if (d.group) { h.changed(`${d.group.length} elements moved`, false); drawInspector(); return; }
    if (d.t0) {
      const grp = screenUi.grouped(d.id)!, lay = screenUi.data.elements[grp]?.make?.layout, across = lay?.dir !== "vertical";
      if (!d.moved) { screenUi.apply(d.id); return; }
      // the new place: before the first of the others whose middle is past its middle
      const mid = (x: string) => { const q = shownRect(screenUi.regs.get(x)?.el ?? el("div")); return q ? (across ? q.left + q.width / 2 : q.top + q.height / 2) : NaN; };
      const me = mid(d.id), others = siblings(d.id).filter((x) => x !== d.id), from = siblings(d.id).indexOf(d.id);
      let to = others.findIndex((x) => mid(x) > me); if (to < 0) to = others.length;
      if (lay?.dir === "grid") {
        // a grid: the cell of the nearest other, before it or after it along the start axis
        const c = (x: string) => { const q = shownRect(screenUi.regs.get(x)?.el ?? el("div")); return q ? [q.left + q.width / 2, q.top + q.height / 2] : [NaN, NaN]; };
        const [mx, my] = c(d.id); let best = -1, bd = Infinity;
        others.forEach((x, i) => { const [ox, oy] = c(x), dd = Math.hypot(ox - mx, oy - my); if (dd < bd) { bd = dd; best = i; } });
        if (best >= 0) { const [ox, oy] = c(others[best]), rowFirst = (lay.axis ?? "horizontal") === "horizontal", flipX = !!lay.corner?.[0], flipY = !!lay.corner?.[1]; const before = rowFirst ? (flipX ? mx > ox : mx < ox) : (flipY ? my > oy : my < oy); to = before ? best : best + 1; }
      }
      reorder(d.id, to);
      if (to === from) { h.status(`${d.id} stays where it is in ${grp}'s row`); return; }
      h.changed(`${d.id} moved to place ${to + 1} in ${grp}`, false); drawList(); drawInspector(); return;
    }
    h.changed(d.mode === "move" ? `${d.id} moved` : `${d.id} sized`, false);
    if (d.p0.stretch) drawInspector(); // (its margins, not its place, changed: the fields drawn again)
  };
  window.addEventListener("pointermove", onMove, true);
  window.addEventListener("pointerup", onUp, true);

  let worldOnly = false;
  const draw = () => {
    const f = h.frame(), on = !!f;
    // the Scene view: only the World Space elements, over the view (Unity draws a World Space canvas in the Scene view too);
    // no boxes (the UI is laid out in the Game view)
    const sv = !f ? h.sceneRect?.() ?? null : null;
    const worlds = !!sv && Object.entries(screenUi.data.elements).some(([id, e]) => e.follow?.space === "world" && !e.parent && screenUi.regs.has(id));
    if (worlds !== worldOnly) { worldOnly = worlds; screen.classList.toggle("pk-ui-worldonly", worlds); shownNow = null; lastFrame = ""; }
    if (worldOnly && sv) {
      if (shownNow !== false) { shownNow = false; layer.style.display = "none"; screen.style.display = ""; screenUi.setShown(true); }
      const key = `w${sv.left},${sv.top},${sv.width},${sv.height}`;
      if (key !== lastFrame) { lastFrame = key; Object.assign(screen.style, { position: "fixed", left: `${sv.left}px`, top: `${sv.top}px`, width: `${sv.width}px`, height: `${sv.height}px`, right: "auto", bottom: "auto", transform: "translateZ(0)", zIndex: "6", overflow: "hidden", pointerEvents: "none" }); screenUi.applyAll(); }
      for (const b of boxes.values()) b.style.display = "none";
      requestAnimationFrame(draw); return;
    }
    // (the phone shown before the UI is placed in it: hidden, everything in it measures nothing)
    if (on !== shownNow) { shownNow = on; layer.style.display = screen.style.display = on ? "" : "none"; screenUi.setShown(on); }
    if (!f) { requestAnimationFrame(draw); return; }
    const key = `${f.left},${f.top},${f.width},${f.height}`;
    if (key !== lastFrame) {
      const sized = lastFrame.split(",").slice(2).join() !== `${f.width},${f.height}`;
      lastFrame = key;
      Object.assign(screen.style, { position: "fixed", left: `${f.left}px`, top: `${f.top}px`, width: `${f.width}px`, height: `${f.height}px`, right: "auto", bottom: "auto", transform: "translateZ(0)", zIndex: "6", overflow: "hidden", pointerEvents: "none" });
      // a new phone shape: the code that lays its UI out on a resize does it again for the phone (screenSize)
      if (sized) dispatchEvent(new Event("resize"));
      screenUi.applyAll();
    }
    const seen = new Set<string>();
    for (const [id, r] of screenUi.regs) {
      const q = shownRect(r.el); if (!q) continue;
      seen.add(id);
      const b = boxOf(id);
      Object.assign(b.style, { left: `${q.left}px`, top: `${q.top}px`, width: `${q.width}px`, height: `${q.height}px`, display: "" });
      b.classList.toggle("sel", isChosen(id)); b.style.zIndex = isChosen(id) ? "2" : "";
      (b.firstChild as HTMLElement).textContent = id === sel ? label(id) : "";
      for (const k of b.querySelectorAll<HTMLElement>(".h")) {
        k.style.display = id === sel && !more.size ? "" : "none"; // (corners: one element at a time)
        k.style.left = k.dataset.c!.includes("w") ? "0" : "100%"; k.style.top = k.dataset.c!.includes("n") ? "0" : "100%";
      }
    }
    for (const [id, b] of boxes) if (!seen.has(id)) b.style.display = "none";
    // the chosen element's anchor: the cross where its place is counted from
    const p = sel && screenUi.data.elements[sel] ? placeOf(screenUi.data.elements[sel], sideNow()) : undefined;
    if (sel && p && !screenUi.grouped(sel) && (p.ax !== undefined || p.ay !== undefined || screenUi.data.elements[sel]?.make)) {
      const bx = screenUi.boxFor(sel);
      Object.assign(anchorMark.style, { display: "", left: `${bx.left + (p.ax ?? 0.5) * bx.w}px`, top: `${bx.top + (p.ay ?? 0.5) * bx.h}px` });
    } else anchorMark.style.display = "none";
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);

  // ---- the Hierarchy's Canvas section
  const list = el("div", "ed-uicanvas");
  // the parents folded in the list (Unity's Hierarchy foldouts), kept for this tab
  const FOLD_KEY = "pk-canvas-folded";
  const folded = new Set<string>((() => { try { return JSON.parse(sessionStorage.getItem(FOLD_KEY) ?? "[]") as string[]; } catch { return []; } })());
  let lastChoice = "";
  const keepFolds = () => { try { sessionStorage.setItem(FOLD_KEY, JSON.stringify([...folded])); } catch { /* not kept */ } };
  const drawList = () => {
    list.replaceChildren();
    const hd = el("div", "hd"), t = el("b", "", "▾ Canvas"); t.title = "the screen UI (Unity's Canvas): laid out and edited in the Game view, saved in assets/ui.json; a click shows its Canvas Scaler in the Inspector"; hd.append(t);
    t.style.cursor = "pointer"; if (rootSel) { t.style.background = "#3a4250"; t.style.borderRadius = "3px"; t.style.padding = "0 4px"; }
    t.onclick = () => selectRoot();
    // Add: Unity's GameObject › UI menu (a new element goes in the chosen panel)
    const add = el("select") as HTMLSelectElement; add.setAttribute("aria-label", "Add UI");
    add.title = "a new UI element (GameObject › UI): in the chosen Panel when one is chosen, else on the screen";
    add.style.cssText = "flex:none;width:auto;font-size:11px;padding:0 2px";
    add.append(new Option("+ Add…", ""), new Option("Image", "image"), new Option("Text", "text"), new Option("Button", "button"), new Option("Panel", "panel"), new Option("Tutorial Hand", "hand"),
      new Option("Slider", "slider"), new Option("Toggle", "toggle"), new Option("Scroll View", "scroll"), new Option("Input Field", "input"), new Option("Dropdown", "dropdown"), new Option("Raw Image", "rawimage"));
    add.onchange = () => { const k = add.value as NewKind; add.value = ""; if (k) api.make(k); };
    hd.append(add); list.append(hd);
    // the End Card component's card, shown in the Game view to place its title, icon and button (Unity: its panel turned on
    // to lay it out); off again before playing
    if (h.hasEndCard()) {
      const ec = el("div", "hd"), sel2 = el("select") as HTMLSelectElement; sel2.setAttribute("aria-label", "End Card preview");
      sel2.append(new Option("End Card: off", ""), new Option("End Card: win", "win"), new Option("End Card: fail", "fail")); sel2.value = card ?? "";
      sel2.title = "the End Card shown in the Game view as it ends up (its entrance not played): its title, icon and button placed, reworded or recoloured here, per orientation";
      sel2.style.cssText = "flex:1;min-width:0;font-size:11px";
      sel2.onchange = () => { showCard((sel2.value || null) as "win" | "fail" | null); };
      // its entrance and its button's pulse played as in the game (Unity's Animator preview), then it stands still again
      const pl = el("button", "", "▶") as HTMLButtonElement; pl.setAttribute("aria-label", "Play the End Card's entrance");
      pl.title = card ? "play its entrance as the game does (the drop of the title, the icon, the button's pop and pulse)" : "choose win or fail first";
      pl.disabled = !card; pl.style.cssText = "flex:none;font-size:11px;padding:0 6px";
      pl.onclick = () => { if (card) { h.endCard(card, true); h.status(`End Card (${card}): its entrance played, as in the game`); } };
      ec.append(sel2, pl); list.append(ec);
    } else if (card) card = null;
    const all = ids();
    if (!all.length) { list.append(el("div", "empty", "no screen UI yet: + Add…, or the game's own while it plays")); return; }
    // a panel's elements under it (Unity's Hierarchy), indented
    const kidsOf = (pid: string | undefined) => all.filter((x) => (screenUi.data.elements[x]?.parent ?? undefined) === pid && (pid === undefined || x !== pid));
    // (a chosen element inside a folded parent: its parents opened, so it shows)
    // (only as the choice changes: a parent folded with its child chosen stays folded)
    const choice = [sel, ...more].join("|");
    if (choice !== lastChoice) { lastChoice = choice; for (const x of [sel, ...more]) for (let q = x ? screenUi.data.elements[x]?.parent : undefined, n = 0; q && n < 20; q = screenUi.data.elements[q]?.parent, n++) if (folded.delete(q)) keepFolds(); }
    const order: [string, number][] = [];
    const walk = (pid: string | undefined, d: number) => { for (const x of kidsOf(pid)) { if (order.some(([y]) => y === x) || d > 12) continue; order.push([x, d]); if (!folded.has(x)) walk(x, d + 1); } };
    walk(undefined, 0);
    // (a parent that is gone: at the top; what sits in a folded parent stays out of the list)
    const hiddenIn = (x: string) => { for (let q = screenUi.data.elements[x]?.parent, n = 0; q && n < 20; q = screenUi.data.elements[q]?.parent, n++) if (folded.has(q) && all.includes(q)) return true; return false; };
    for (const x of all) if (!order.some(([y]) => y === x) && !hiddenIn(x)) order.push([x, 0]);
    listOrder = order.map(([x]) => x);
    for (const [id, depth] of order) {
      const r = el("div", "row" + (isChosen(id) ? " sel" : "") + (screenUi.regs.has(id) ? "" : " off"), label(id));
      r.style.paddingLeft = `${6 + depth * 14}px`;
      if (screenUi.data.elements[id]?.active === false) { r.style.opacity = "0.5"; r.title = `${label(id)}: not active (hidden until the game shows it)`; }
      // its foldout: ▾ open / ▸ folded when elements sit in it (Unity's Hierarchy), a blank of the same width when none
      const kids = kidsOf(id).length, fo = el("span", "fold", kids ? (folded.has(id) ? "▸" : "▾") : "");
      fo.style.cssText = "display:inline-block;width:12px;text-align:center;color:#9aa5b0;cursor:pointer;margin-right:2px";
      if (kids) {
        fo.title = folded.has(id) ? `show what sits in ${id} (${kids})` : `fold ${id} (${kids} inside)`;
        fo.setAttribute("aria-label", `${folded.has(id) ? "Unfold" : "Fold"} ${id}`);
        fo.onclick = (ev) => { ev.stopPropagation(); if (folded.has(id)) folded.delete(id); else folded.add(id); keepFolds(); drawList(); };
        fo.ondblclick = (ev) => ev.stopPropagation();
        // (Alt-click: it and every parent inside it, as Unity's Alt-click on a foldout)
        fo.addEventListener("click", (ev) => { if (!ev.altKey) return; const open = !folded.has(id); const walkAll = (q: string) => { for (const k of kidsOf(q)) { if (kidsOf(k).length) { if (open) folded.delete(k); else folded.add(k); } walkAll(k); } }; walkAll(id); keepFolds(); drawList(); });
        if (folded.has(id)) r.append(el("span", "", ` (${kids})`));
        if (folded.has(id)) (r.lastElementChild as HTMLElement).style.color = "#6f7b86";
      }
      r.prepend(fo);
      r.title = screenUi.regs.has(id) ? `${id}: choose it to place it in the Game view` : `${id}: placed by assets/ui.json; the game's code shows it while it plays`;
      // (an End Card part not on show: its card shown first)
      const ck = /^endcard\.(win|fail)\./.exec(id)?.[1] as "win" | "fail" | undefined;
      r.onclick = (ev) => {
        if (ev.metaKey || ev.ctrlKey) { toggle(id); return; }
        if (ev.shiftKey && sel) { range(id); return; }
        if (ck && !screenUi.regs.has(id) && h.hasEndCard()) showCard(ck); select(id);
      };
      r.dataset.id = id;
      if (screenUi.data.elements[id]?.make) { r.ondblclick = () => { select(id); startRename(); }; rowDrag(r, id); }
      // right-click (Unity's Hierarchy): it chosen (kept with the others when it is one of them), then its menu
      r.oncontextmenu = (ev) => { ev.preventDefault(); ev.stopPropagation(); if (!isChosen(id)) select(id); rowMenu(id, ev.clientX, ev.clientY); };
      list.append(r);
    }
  };
  // the End Card shown now (win or fail), or none
  let card: "win" | "fail" | null = null;
  const showCard = (kind: "win" | "fail" | null) => {
    if (!h.frame() && kind) h.toGame();
    card = h.endCard(kind) && kind ? kind : null;
    if (card) select(`endcard.${card}.button`); else if (sel?.startsWith("endcard.")) select(null);
    h.status(card ? `End Card (${card}) shown in the Game view: choose its title, icon or button to place it` : "End Card preview off");
    drawList(); drawInspector();
  };
  // Unity's Hierarchy drag: a made element dropped on a panel's middle goes in it, on a row's top or bottom edge before or
  // after it (in that row's panel, or on the screen); the order is assets/ui.json's, drawn later on top
  let dragging: string | null = null;
  const within = (x: string, of: string): boolean => { for (let q: string | undefined = x, n = 0; q && n < 20; q = screenUi.data.elements[q]?.parent, n++) if (q === of) return true; return false; };
  const dropAt = (r: HTMLElement, id: string, ev: DragEvent): "in" | "before" | "after" | null => {
    if (!dragging || within(id, dragging)) return null; // (not onto itself, nor into what sits in it)
    const q = r.getBoundingClientRect(), y = (ev.clientY - q.top) / q.height, panel = holds(screenUi.data.elements[id]?.make?.kind);
    return panel && y > 0.25 && y < 0.75 ? "in" : y < 0.5 ? "before" : "after";
  };
  const rowDrag = (r: HTMLElement, id: string) => {
    r.draggable = true;
    const off = () => r.classList.remove("dropin", "dropbefore", "dropafter");
    r.addEventListener("dragstart", (ev) => { dragging = id; ev.dataTransfer?.setData("text/x-pk-ui", id); if (ev.dataTransfer) ev.dataTransfer.effectAllowed = "move"; });
    r.addEventListener("dragend", () => { dragging = null; for (const x of list.querySelectorAll(".row")) x.classList.remove("dropin", "dropbefore", "dropafter"); });
    r.addEventListener("dragover", (ev) => { const w = dropAt(r, id, ev); off(); if (!w) return; ev.preventDefault(); r.classList.add(`drop${w}`); });
    r.addEventListener("dragleave", off);
    r.addEventListener("drop", (ev) => { const w = dropAt(r, id, ev), from = dragging; off(); if (!w || !from) return; ev.preventDefault(); moveUi(from, id, w); });
  };
  /** `id` given a new parent (`q`: its box on the screen before): its size, scale and hidden kept in both orientations
   * (2026-11-30 (review): the Inspector's Parent reset both orientations to the panel's middle, size and all, and a drag
   * the other orientation), this orientation's place counted again from the new box so it stays where it was on the
   * screen, as Unity keeps it (not on show: the panel's middle); the other's at the panel's middle */
  const keepOnScreen = (id: string, q: DOMRect | null) => {
    const e = entry(id), side = sideNow(), other: Side = side === "portrait" ? "landscape" : "portrait", now = placeOf(e, side);
    if (separate(e)) e[other] = reparented(e[other]);
    const bx = screenUi.boxFor(id), u = (unitPx() || 1) * (bx.ps || 1), ax = now.ax ?? 0.5, ay = now.ay ?? 0.5;
    setPlace(id, reparented(now, q && !screenUi.grouped(id) ? { ax, ay, dx: round((pivotPt(now.pivot, q)[0] - (bx.left + ax * bx.w)) / u), dy: round((pivotPt(now.pivot, q)[1] - (bx.top + ay * bx.h)) / u) } : q ? { ax, ay } : undefined), side);
    screenUi.applyAll();
  };
  /** `id` moved before or after `to` (in its panel) or into the panel `to` (its last element): its place on this phone kept */
  const moveUi = (id: string, to: string, where: "in" | "before" | "after") => {
    const d = screenUi.data.elements, e = d[id], par = where === "in" ? to : d[to]?.parent;
    if (!e || id === to) return;
    const was = e.parent, q = shownRect(screenUi.regs.get(id)?.el ?? el("div"));
    // the order: taken out, put back next to `to` (or after the panel's last element, at any depth)
    const keys = Object.keys(d).filter((k) => k !== id);
    let at = keys.indexOf(to) + (where === "before" ? 0 : 1);
    if (where === "in") for (let i = keys.length - 1; i >= 0; i--) if (within(keys[i], to)) { at = i + 1; break; }
    keys.splice(at, 0, id);
    // what sits in it moves with it: kept right after it, in their order
    const kids = keys.filter((k) => k !== id && within(k, id)); const rest = keys.filter((k) => !kids.includes(k)); rest.splice(rest.indexOf(id) + 1, 0, ...kids);
    if (par) e.parent = par; else delete e.parent;
    const next: typeof d = {}; for (const k of rest) next[k] = d[k];
    screenUi.data.elements = next;
    screenUi.makeAll(); screenUi.applyAll();
    // a new panel: it stays where it was on the screen (this orientation; the other at the panel's middle), as Unity keeps it
    if (was !== e.parent) keepOnScreen(id, q);
    sel = id;
    h.changed(was !== e.parent ? (e.parent ? `${id} into ${e.parent}` : `${id} onto the screen`) : `${id} moved ${where} ${to}`, false);
    drawList(); drawInspector();
  };

  // ---- the Inspector's block: Rect Transform, then Image or Text
  const inspector = el("div", "ed-uiinsp");
  const num = (v: number | undefined, step: string, aria: string, set: (n: number | undefined, live: boolean) => void, placeholder = "") => {
    const i = el("input") as HTMLInputElement; i.type = "number"; i.step = step; i.value = v === undefined ? "" : String(+v.toFixed(3)); i.placeholder = placeholder; i.setAttribute("aria-label", aria);
    const read = () => { const n = Number(i.value); return i.value.trim() === "" || !Number.isFinite(n) ? undefined : n; };
    i.addEventListener("input", () => set(read(), true)); i.onchange = () => set(read(), false);
    return i;
  };
  const row = (g: HTMLElement, name: string, ...xs: HTMLElement[]) => { const l = el("span", "", name); const w = el("div"); w.style.cssText = "grid-column:2 / -1;display:flex;gap:4px;min-width:0"; for (const x of xs) { x.style.flex = "1"; x.style.minWidth = "0"; } w.append(...xs); g.append(l, w); };
  /** a colour with its alpha (CSS rgba in `fill`): a panel's, a colour image's */
  const toHex = (c: string, dark: string): readonly [string, number] => { const x = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(c); return x ? ["#" + [x[1], x[2], x[3]].map((v) => Number(v).toString(16).padStart(2, "0")).join(""), x[4] === undefined ? 1 : Number(x[4])] as const : [/^#[0-9a-f]{6}$/i.test(c) ? c : dark, 1] as const; };
  const colourRow = (g: HTMLElement, m: { fill?: string }, def: string, what: string, redo: (what: string, live: boolean) => void) =>
    colourPick(g, "Color", m.fill ?? def, what, (v, live) => { m.fill = v; redo(`${what.toLowerCase()} colour`, live); });
  /** a colour and its alpha in one row, set as CSS rgba */
  const colourPick = (g: HTMLElement, name: string, cur: string, what: string, set: (v: string, live: boolean) => void) => {
    const [hx, al0] = toHex(cur, "#14181e");
    const fc = el("input") as HTMLInputElement; fc.type = "color"; fc.value = hx; fc.setAttribute("aria-label", `${what} colour`); fc.style.height = "22px";
    const fa = num(al0, "0.05", `${what} alpha`, () => setFill(false));
    const setFill = (live: boolean) => { const v = fc.value, a = Math.min(1, Math.max(0, Number(fa.value) || 0)); set(`rgba(${parseInt(v.slice(1, 3), 16)},${parseInt(v.slice(3, 5), 16)},${parseInt(v.slice(5, 7), 16)},${a})`, live); };
    fc.addEventListener("input", () => setFill(true)); fc.onchange = () => setFill(false); fa.onchange = () => setFill(false);
    fa.style.flex = "none"; fa.style.width = "58px"; fa.title = "its alpha: 0 clear … 1 solid";
    row(g, name, fc, fa);
  };
  /** a When → Do counter a control sets (Unity's On Value Changed, as the playable's rules read it) */
  const counterRow = (g: HTMLElement, m: UiMake, redo: (what: string, live: boolean) => void) => {
    const c = el("input") as HTMLInputElement; c.value = m.counter ?? ""; c.placeholder = "(none)"; c.setAttribute("aria-label", "Counter");
    c.title = "a When → Do counter set to its value as it changes (a slider's number, a toggle's 1 / 0, a dropdown's choice); every change also fires \"a UI button is pressed\" with its name";
    c.onchange = () => { m.counter = c.value.trim() || undefined; redo(m.counter ? `sets counter ${m.counter}` : "sets no counter", false); };
    row(g, "Counter", c);
  };
  /** Unity's Slider, Toggle, Input Field and Dropdown in the Inspector */
  const controlRows = (id: string, m: UiMake) => {
    const name = KIND_NAME[m.kind], g = el("div", "ed-grid");
    inspector.append(el("h4", "", name));
    const redo = (what: string, live: boolean) => { screenUi.apply(id); h.changed(what, live); };
    const remake = (what: string, live: boolean) => { screenUi.make(id); screenUi.applyAll(); h.changed(what, live); };
    if (m.kind !== "toggle") {
      const [bw, bh] = m.box ?? (m.kind === "slider" ? [360, 36] : [420, 80]);
      row(g, "Size W, H", num(bw, "10", `${name} width`, (n, live) => { m.box = [n ?? bw, (m.box ?? [bw, bh])[1]]; redo("size", live); }), num(bh, "2", `${name} height`, (n, live) => { m.box = [(m.box ?? [bw, bh])[0], n ?? bh]; redo("size", live); }));
    }
    if (m.kind === "slider") {
      row(g, "Min, Max", num(m.min ?? 0, "1", "Slider min", (n, live) => { m.min = n ?? 0; redo("range", live); }), num(m.max ?? 1, "1", "Slider max", (n, live) => { m.max = n ?? 1; redo("range", live); }));
      row(g, "Value", num(m.value ?? m.min ?? 0, "0.05", "Slider value", (n, live) => { m.value = n ?? 0; screenUi.values.set(id, screenUi.startValue(m)); redo(`value ${m.value}`, live); }));
      const wn = el("input") as HTMLInputElement; wn.type = "checkbox"; wn.checked = !!m.whole; wn.style.cssText = "width:auto;flex:none"; wn.setAttribute("aria-label", "Whole Numbers");
      wn.onchange = () => { m.whole = wn.checked || undefined; screenUi.values.set(id, screenUi.startValue(m)); redo(wn.checked ? "whole numbers" : "any number", false); }; row(g, "Whole Numbers", wn);
      colourPick(g, "Track", m.fill ?? "rgba(0,0,0,.45)", "Slider background", (v, live) => { m.fill = v; redo("background", live); });
      colourPick(g, "Fill", m.barColor ?? "rgba(123,216,143,1)", "Slider fill", (v, live) => { m.barColor = v; redo("fill colour", live); });
      colourPick(g, "Handle", m.knobColor ?? "rgba(255,255,255,1)", "Slider handle", (v, live) => { m.knobColor = v; redo("handle colour", live); });
    } else if (m.kind === "toggle") {
      const on = el("input") as HTMLInputElement; on.type = "checkbox"; on.checked = !!m.on; on.style.cssText = "width:auto;flex:none"; on.setAttribute("aria-label", "Is On");
      on.onchange = () => { m.on = on.checked || undefined; screenUi.values.set(id, screenUi.startValue(m)); redo(on.checked ? "on" : "off", false); }; row(g, "Is On", on);
      const st = el("select") as HTMLSelectElement; st.setAttribute("aria-label", "Toggle style"); st.append(new Option("Check box", "check"), new Option("Switch", "switch")); st.value = m.toggleStyle ?? "check";
      st.onchange = () => { m.toggleStyle = st.value as "check" | "switch"; redo(`style ${st.value}`, false); }; row(g, "Style", st);
      const lt = el("input") as HTMLInputElement; lt.value = m.text ?? ""; lt.setAttribute("aria-label", "Toggle label"); lt.onchange = () => { m.text = lt.value; remake("label", false); }; row(g, "Label", lt);
      row(g, "Font Size", num(m.size ?? 40, "1", "Toggle font size", (n, live) => { m.size = n ?? 40; redo("font size", live); }));
      colourPick(g, "On colour", m.barColor ?? "rgba(123,216,143,1)", "Toggle on", (v, live) => { m.barColor = v; redo("on colour", live); });
    } else {
      if (m.kind === "dropdown") {
        const ta = el("textarea") as HTMLTextAreaElement; ta.rows = 3; ta.value = (m.options ?? []).join("\n"); ta.setAttribute("aria-label", "Dropdown options"); ta.title = "one option a line";
        ta.onchange = () => { m.options = ta.value.split("\n").map((x) => x.trim()).filter(Boolean); if (!m.options.length) m.options = ["Option A"]; remake("options", false); drawInspector(); }; row(g, "Options", ta);
        const vs = el("select") as HTMLSelectElement; vs.setAttribute("aria-label", "Dropdown value"); (m.options ?? []).forEach((o, k) => vs.append(new Option(o, String(k)))); vs.value = String(m.value ?? 0);
        vs.onchange = () => { m.value = Number(vs.value); screenUi.values.set(id, m.value); redo(`value ${vs.selectedOptions[0]?.text}`, false); }; row(g, "Value", vs);
      } else {
        const tx = el("input") as HTMLInputElement; tx.value = m.text ?? ""; tx.setAttribute("aria-label", "Input text"); tx.onchange = () => { m.text = tx.value || undefined; screenUi.values.set(id, tx.value); redo("text", false); }; row(g, "Text", tx);
        const ph = el("input") as HTMLInputElement; ph.value = m.placeholder ?? ""; ph.setAttribute("aria-label", "Placeholder"); ph.onchange = () => { m.placeholder = ph.value || undefined; remake("placeholder", false); }; row(g, "Placeholder", ph);
      }
      row(g, "Font Size, Radius", num(m.size ?? 34, "1", `${name} font size`, (n, live) => { m.size = n ?? 34; redo("font size", live); }), num(m.radius ?? 14, "1", `${name} corner radius`, (n, live) => { m.radius = n ?? 14; redo("corners", live); }));
      colourPick(g, "Background", m.fill ?? "rgba(255,255,255,1)", `${name} background`, (v, live) => { m.fill = v; redo("background", live); });
    }
    if (m.kind !== "input") counterRow(g, m, redo);
    inspector.append(g);
  };
  /** Unity's Scroll View's own rows: its content's size and the way it scrolls (its box, colour and Layout Group below) */
  const scrollRows = (_id: string, m: UiMake) => {
    inspector.append(el("h4", "", "Scroll View"));
    const g = el("div", "ed-grid"), redo = (what: string, live: boolean) => { screenUi.applyAll(); h.changed(what, live); };
    const [cw, ch] = m.content ?? [420, 900];
    row(g, "Content W, H", num(cw, "10", "Content width", (n, live) => { m.content = [n ?? cw, (m.content ?? [cw, ch])[1]]; redo("content size", live); }), num(ch, "10", "Content height", (n, live) => { m.content = [(m.content ?? [cw, ch])[0], n ?? ch]; redo("content size", live); }));
    const d = el("select") as HTMLSelectElement; d.setAttribute("aria-label", "Scroll direction"); d.append(new Option("Vertical", "vertical"), new Option("Horizontal", "horizontal"), new Option("Both", "both")); d.value = m.scrollDir ?? "vertical";
    d.onchange = () => { m.scrollDir = d.value as "vertical" | "horizontal" | "both"; redo(`scrolls ${d.value}`, false); }; row(g, "Movement", d);
    const note = el("div", "note", "What sits in it is placed on its content (anchors from the content's top); the wheel scrolls it here, a drag in the game. It clips them to its box."); note.style.cssText = "grid-column:1 / -1;color:#6f7b86;font-size:11px"; g.append(note);
    inspector.append(g);
  };
  const previewBy = new Map<string, number>(); // (a number text's ▶ change, this session)
  let fields = () => {};
  // "Follows" (a Filled image's, a number text's): what of the game it shows with no rule, and which counter or kind;
  // the same rows in both places
  const followRows = (g: HTMLElement, what: "Fill" | "Number", cur: UiFollow | undefined, nothing: string, set: (to: UiFollow["to"] | "") => void, setName: (n: string | undefined) => void) => {
    const fo = el("select") as HTMLSelectElement; fo.setAttribute("aria-label", `${what} follows`);
    fo.append(new Option(nothing, ""), new Option("Money", "money"), new Option("A counter (When → Do)", "counter"), new Option("Items collected", "collected"), new Option("Items sold", "sold"));
    fo.value = cur?.to ?? ""; fo.title = what === "Fill" ? "in the game the fill eases to this value over its Full at: a progress bar with no rule to write" : "in the game it shows this number, rolling up or down to it as it changes";
    fo.onchange = () => set(fo.value as UiFollow["to"] | "");
    row(g, "Follows", fo);
    if (!cur || cur.to === "money") return;
    // the counter's name, or the item kind (empty: all), offered from what the When → Do lists and components name
    const opts = cur.to === "counter" ? h.names().vars : h.names().kinds, counter = cur.to === "counter";
    const nm = el("select") as HTMLSelectElement; nm.setAttribute("aria-label", what === "Fill" ? (counter ? "Counter" : "Item kind") : (counter ? "Number counter" : "Number item kind"));
    nm.append(new Option(cur.to !== "counter" ? "(all kinds)" : opts.length ? "(choose a counter)" : "(no counter yet: a When → Do \"add to a counter\")", ""));
    for (const o of opts) nm.append(new Option(o, o));
    if (cur.name && !opts.includes(cur.name)) nm.append(new Option(`${cur.name} (not used)`, cur.name));
    nm.value = cur.name ?? ""; nm.onchange = () => setName(nm.value || undefined);
    row(g, cur.to === "counter" ? "Counter" : "Item kind", nm);
  };
  // Unity's Canvas Scaler (Scale With Screen Size), on the Canvas itself: the Reference Resolution and the Screen Match
  // Mode the whole screen UI is sized by (ui.json `scaler`; none: Expand on 720 × 1280, as before)
  const drawScaler = () => {
    inspector.append(el("h4", "", "Canvas"));
    const n0 = el("div", "note", "the screen UI's root (Unity's Canvas, Screen Space - Overlay): its elements laid out in the Game view, on the phone chosen there"); inspector.append(n0);
    inspector.append(el("h4", "", "Canvas Scaler"));
    const g = el("div", "ed-grid"), cur = screenUi.data.scaler ?? {}, sc = () => (screenUi.data.scaler ??= {});
    const tidy = () => { const x = screenUi.data.scaler; if (x && x.ref === undefined && x.mode === undefined && x.match === undefined) delete screenUi.data.scaler; };
    const redo = (what: string, live: boolean) => { tidy(); dispatchEvent(new Event("resize")); screenUi.applyAll(); h.changed(what, live); if (!live) drawInspector(); };
    const um = el("span", "", "Scale With Screen Size"); um.title = "Unity's UI Scale Mode: the UI scaled with the screen's size (the one a playable uses; Constant Pixel Size is not offered)";
    row(g, "UI Scale Mode", um);
    const [rw, rh] = cur.ref ?? [720, 1280];
    const rx = num(rw, "10", "Reference Resolution X", (n, live) => { const r = (screenUi.data.scaler?.ref ?? [720, 1280]).slice() as [number, number]; r[0] = Math.max(1, n ?? 720); sc().ref = r[0] === 720 && r[1] === 1280 ? undefined : r; redo("Reference Resolution", live); });
    const ry = num(rh, "10", "Reference Resolution Y", (n, live) => { const r = (screenUi.data.scaler?.ref ?? [720, 1280]).slice() as [number, number]; r[1] = Math.max(1, n ?? 1280); sc().ref = r[0] === 720 && r[1] === 1280 ? undefined : r; redo("Reference Resolution", live); });
    rx.title = ry.title = "Unity's Reference Resolution: the screen the UI is laid out for, held upright (sideways its sides swap); the canvas units of every place and size";
    row(g, "Reference Resolution", rx, ry);
    const md = el("select") as HTMLSelectElement; md.setAttribute("aria-label", "Screen Match Mode");
    md.append(new Option("Match Width Or Height", "match"), new Option("Expand", "expand"), new Option("Shrink", "shrink"));
    md.value = cur.mode ?? "expand";
    md.title = "Unity's Screen Match Mode: Match Width Or Height (by Match: 0 the screen's width, 1 its height), Expand (all of the reference shows: the smaller scale), Shrink (the reference fills the screen: the larger scale)";
    md.onchange = () => { sc().mode = md.value === "expand" ? undefined : md.value as "match" | "shrink"; if (md.value !== "match") delete sc().match; redo(`Screen Match Mode ${md.selectedOptions[0].text}`, false); };
    row(g, "Screen Match Mode", md);
    if (cur.mode === "match") {
      const m0 = cur.match ?? 0, rg = el("input") as HTMLInputElement; rg.type = "range"; rg.min = "0"; rg.max = "1"; rg.step = "0.05"; rg.value = String(m0); rg.setAttribute("aria-label", "Match");
      const mv = num(m0, "0.05", "Match value", (n, live) => { sc().match = Math.min(1, Math.max(0, n ?? 0)); rg.value = String(sc().match); redo("Match", live); });
      rg.addEventListener("input", () => { sc().match = Number(rg.value); mv.value = rg.value; redo("Match", true); });
      rg.onchange = () => redo(`Match ${rg.value}`, false);
      rg.title = "0: the UI sized by the screen's width; 1: by its height; between: both, as Unity's";
      mv.style.flex = "none"; mv.style.width = "58px";
      row(g, "Match (Width – Height)", rg, mv);
    }
    inspector.append(g);
    const nt = el("div", "note", `On this screen: 1 canvas unit = ${unitPx().toFixed(3)} px (${sideNow()}).`); inspector.append(nt);
  };
  function selectRoot() {
    more.clear(); sel = null; rootSel = true;
    h.dropWorld(); if (!h.frame()) h.toGame();
    h.chosen(true); h.status("the Canvas: its Canvas Scaler in the Inspector");
    drawList(); drawInspector();
  }
  /** Unity's active box beside the name: off, the element is hidden from the start (here too) until the code or a rule
   * shows it (an end card, a button's second state); one undo step */
  const activeRow = (id: string, name: HTMLElement) => {
    const e = entry(id), box = el("div"); box.style.cssText = "display:flex;align-items:center;gap:6px";
    const a = el("input") as HTMLInputElement; a.type = "checkbox"; a.checked = e.active !== false; a.setAttribute("aria-label", "Active"); a.style.cssText = "width:auto;flex:none;margin:0";
    a.title = "Active (Unity's GameObject box): off, hidden from the start until the game's code (screenUi.show) or a When → Do rule shows it";
    a.onchange = () => { if (a.checked) delete e.active; else e.active = false; screenUi.syncActive(); h.changed(a.checked ? `${id} active` : `${id} not active (hidden until shown)`, false); drawList(); };
    name.style.flex = "1"; name.style.minWidth = "0"; box.append(a, name); return box;
  };
  const drawInspector = () => {
    inspector.replaceChildren(); inspector.classList.toggle("on", !!sel || rootSel);
    if (!sel) { if (rootSel) drawScaler(); return; }
    if (more.size) { drawMany(); return; }
    const id = sel, e = entry(id), side = sideNow(), m = e.make;
    // Unity's Image Type: Simple (the picture as it is), Sliced (its border kept, the rest stretched to a size), Filled
    // (an image drawn up to an amount: a bar, a timer)
    const typeRows = (gx: HTMLElement, mk: NonNullable<typeof m>, allowFill: boolean, sliced = true) => {
      const ty = el("select") as HTMLSelectElement; ty.setAttribute("aria-label", "Image Type");
      ty.append(new Option("Simple", "simple")); if (sliced) ty.append(new Option("Sliced", "sliced")); if (allowFill) ty.append(new Option("Filled", "filled"));
      ty.value = mk.slice ? "sliced" : mk.filled ? "filled" : "simple";
      ty.title = "Simple: the picture as it is; Sliced: its corners kept, its edges and middle stretched to Size (9-slice); Filled: drawn up to Fill Amount";
      ty.onchange = () => {
        const u = unitPx() || 1, r = screenUi.regs.get(id)?.el;
        if (ty.value === "sliced") {
          mk.slice ??= [32, 32, 32, 32];
          // the size it shows now, kept (canvas units)
          if (!mk.box && r) mk.box = [round(r.offsetWidth / u), round(r.offsetHeight / u)];
          delete mk.filled;
        } else if (ty.value === "filled") { delete mk.slice; mk.filled ??= { method: "horizontal", origin: "left", amount: 1 }; }
        else { delete mk.slice; delete mk.filled; }
        screenUi.make(id); screenUi.applyAll(); h.changed(`Image Type ${ty.value}`, false); drawInspector();
      };
      row(gx, "Image Type", ty);
      const redo = (what: string, live: boolean) => { screenUi.apply(id); h.changed(what, live); };
      if (mk.slice) {
        const sl = mk.slice, b = (i: number, aria: string) => num(sl[i], "1", aria, (n, live) => { sl[i] = Math.max(0, n ?? 0); redo("border", live); });
        row(gx, "Border L, B", b(0, "Border left"), b(1, "Border bottom"));
        row(gx, "Border R, T", b(2, "Border right"), b(3, "Border top"));
        // (sizes at least 1 canvas unit, 2026-11-30 (review): 0 or below was saved, a mirrored or vanished element)
        const bx = mk.box ?? [160, 160];
        row(gx, "Size W, H", num(bx[0], "10", "Sliced width", (n, live) => { mk.box = [atLeast(n, 1) ?? 160, (mk.box ?? bx)[1]]; redo("size", live); }),
          num(bx[1], "10", "Sliced height", (n, live) => { mk.box = [(mk.box ?? bx)[0], atLeast(n, 1) ?? 160]; redo("size", live); }));
        row(gx, "Border scale", num(mk.sliceScale ?? 1, "0.1", "Border scale", (n, live) => { mk.sliceScale = n === undefined || n === 1 ? undefined : Math.max(0.05, n); redo("border scale", live); }));
      }
      if (mk.filled) {
        const fd = mk.filled, me = el("select") as HTMLSelectElement; me.setAttribute("aria-label", "Fill Method");
        me.append(new Option("Horizontal", "horizontal"), new Option("Vertical", "vertical"), new Option("Radial 360", "radial"));
        me.value = fd.method; me.onchange = () => { fd.method = me.value as typeof fd.method; fd.origin = fd.method === "vertical" ? "bottom" : fd.method === "horizontal" ? "left" : undefined; redo(`Fill Method ${me.value}`, false); drawInspector(); };
        row(gx, "Fill Method", me);
        if (fd.method !== "radial") {
          const or = el("select") as HTMLSelectElement; or.setAttribute("aria-label", "Fill Origin");
          for (const o of fd.method === "vertical" ? ["bottom", "top"] : ["left", "right"]) or.append(new Option(o[0].toUpperCase() + o.slice(1), o));
          or.value = fd.origin ?? or.options[0].value; or.onchange = () => { fd.origin = or.value as typeof fd.origin; redo(`Fill Origin ${or.value}`, false); };
          row(gx, "Fill Origin", or);
        }
        const rg = el("input") as HTMLInputElement; rg.type = "range"; rg.min = "0"; rg.max = "1"; rg.step = "0.01"; rg.value = String(fd.amount); rg.setAttribute("aria-label", "Fill Amount");
        const an = num(fd.amount, "0.05", "Fill Amount value", (n, live) => { fd.amount = Math.min(1, Math.max(0, n ?? 0)); rg.value = String(fd.amount); redo("Fill Amount", live); });
        rg.addEventListener("input", () => { fd.amount = Number(rg.value); an.value = rg.value; redo("Fill Amount", true); });
        rg.onchange = () => redo(`Fill Amount ${rg.value}`, false);
        an.style.flex = "none"; an.style.width = "58px";
        row(gx, "Fill Amount", rg, an);
        // what it follows in the game (no rule needed): the money, a counter, the items collected or sold, full at a value
        followRows(gx, "Fill", fd.bind, "Nothing (When → Do sets it)",
          (to) => { fd.bind = to ? { max: fd.bind?.max ?? 100, ...(fd.bind?.to === to ? fd.bind : {}), to } : undefined; redo(to ? `fill follows ${to}` : "fill follows nothing", false); drawInspector(); },
          (n) => { if (fd.bind) fd.bind.name = n; redo(`fill follows ${n || "all kinds"}`, false); say(); });
        const bd = fd.bind;
        let say = () => {};
        if (bd) {
          row(gx, "Full at", num(bd.max, "1", "Full at", (n, live) => { bd.max = Math.max(1, n ?? 1); redo("Full at", live); say(); }));
          const note = el("div", "note"); note.style.gridColumn = "1 / -1"; gx.append(note);
          // (said again as its fields change: no redraw, the field being typed in keeps the focus)
          say = () => { note.textContent = `In the game it fills as the ${bd.to === "money" ? "money" : bd.to === "counter" ? `counter ${bd.name ?? "(none chosen)"}` : `items ${bd.to}${bd.name ? ` (${bd.name})` : ""}`} goes from 0 to ${bd.max}, easing there (it starts where the game does); Fill Amount above is how the editor shows it.`; };
          say();
        }
      }
    };
    if (m) {
      // its name (Unity's GameObject name): what its panel's children and the When → Do rules find it by
      const nm = el("input") as HTMLInputElement; nm.value = id; nm.setAttribute("aria-label", "UI element name");
      nm.title = "its name: the When → Do rules and the elements in it follow a rename (Enter or leave the field; Escape puts it back)";
      nm.style.cssText = "width:100%;box-sizing:border-box;font-weight:600;margin:2px 0 4px";
      let done = false;
      const commit = () => {
        if (done) return; done = true;
        const to = nm.value.trim(); if (to === id) return;
        const why = h.rename(id, to);
        if (why) { h.status(`not renamed: ${why}`); nm.value = id; done = false; return; }
        sel = to; drawList(); drawInspector();
      };
      nm.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") { ev.preventDefault(); commit(); }
        else if (ev.key === "Escape") { ev.preventDefault(); nm.value = id; nm.blur(); }
        ev.stopPropagation(); // (the editor's own keys stay out of a name being typed)
      });
      nm.addEventListener("blur", () => commit());
      inspector.append(activeRow(id, nm), el("div", "side", KIND_NAME[m.kind] ?? "Text"));
    } else inspector.append(activeRow(id, el("h4", "", label(id))));
    inspector.append(el("div", "side", separate(e) ? `${side === "portrait" ? "Portrait" : "Landscape"} (the Game view's phone): this element has its own place in landscape` : "One place for portrait and landscape: its anchor keeps it right on both (turn the Game view's phone to check)"));
    const set = (what: string, live: boolean, f: (p: UiPlace) => void) => { f(place(id)); screenUi.apply(id); h.changed(what, live); };
    // Rect Transform: the anchor (Unity's presets: the screen point its centre is pinned to), its place from it, its size
    inspector.append(el("h4", "", "Rect Transform"));
    const g = el("div", "ed-grid");
    if (m) {
      // Parent: the screen, or a panel (not itself, nor one inside it): moved in, it stays where it was on the screen, its
      // size, scale and hidden kept (keepOnScreen)
      const inside = (x: string, of: string): boolean => { for (let q = screenUi.data.elements[x]?.parent, n = 0; q && n < 20; q = screenUi.data.elements[q]?.parent, n++) if (q === of) return true; return false; };
      const ps = el("select") as HTMLSelectElement; ps.setAttribute("aria-label", "Parent"); ps.append(new Option("(the screen)", ""));
      for (const [pid, pe] of Object.entries(screenUi.data.elements)) if (holds(pe.make?.kind) && pid !== id && !inside(pid, id)) ps.append(new Option(pid, pid));
      ps.value = e.parent ?? ""; ps.title = "the panel it sits in: placed in its box, moved, scaled and hidden with it";
      ps.onchange = () => {
        const q = shownRect(screenUi.regs.get(id)?.el ?? el("div"));
        if (ps.value) e.parent = ps.value; else delete e.parent;
        screenUi.makeAll(); screenUi.applyAll(); keepOnScreen(id, q); h.changed(ps.value ? `into ${ps.value}` : "onto the screen", false); drawList(); drawInspector();
      };
      row(g, "Parent", ps);
    }
    const g9 = el("div", "g9"), p = place(id);
    // Unity's anchor presets, 4 × 4: a point of its box (top, middle, bottom × left, centre, right), stretched across at a
    // height (the last column), stretched down at a side (the last row), stretched both ways (the last corner); a new
    // anchor keeps the element where it is on the screen (its place, or its margins, counted again from it)
    const stretchable = !!m;
    const pickAnchor = (label: string, ax: number | null, ay: number | null) => {
      const bx = screenUi.boxFor(id), r = shownRect(screenUi.regs.get(id)?.el ?? el("div")), u = (unitPx() || 1) * bx.ps;
      const wantX = ax === null, wantY = ay === null, st = wantX && wantY ? "xy" : wantX ? "x" : wantY ? "y" : undefined;
      set(`anchor ${label}`, false, (q) => {
        const el0 = screenUi.regs.get(id)?.el;
        // leaving a stretch: its size as it is now kept as its own box (a panel, a colour, a sliced picture, a text box)
        if (q.stretch && m && el0 && (holds(m.kind) || m.slice || (m.kind === "image" && !m.image) || m.kind === "text")) {
          const w0 = el0.offsetWidth / ((unitPx() || 1)), h0 = el0.offsetHeight / ((unitPx() || 1));
          const [bw, bh] = m.box ?? [0, 0];
          m.box = [q.stretch.includes("x") && !wantX ? round(w0) : bw || round(w0), q.stretch.includes("y") && !wantY ? round(h0) : (m.kind === "text" ? bh : bh || round(h0))];
        }
        if (r) {
          const [pX, pY] = pivotPt(q.pivot, r); q.dx = round((pX - (bx.left + (ax ?? 0.5) * bx.w)) / u); q.dy = round((pY - (bx.top + (ay ?? 0.5) * bx.h)) / u);
          if (wantX) { q.l = round((r.left - bx.left) / u); q.r = round((bx.left + bx.w - r.right) / u); q.dx = undefined; } else { delete q.l; delete q.r; }
          if (wantY) { q.t = round((r.top - bx.top) / u); q.b = round((bx.top + bx.h - r.bottom) / u); q.dy = undefined; } else { delete q.t; delete q.b; }
        }
        q.ax = ax ?? 0.5; q.ay = ay ?? 0.5;
        if (st) { q.stretch = st; delete q.w; delete q.h; } else delete q.stretch;
      });
      drawInspector();
    };
    const cell = (label: string, ax: number | null, ay: number | null, glyph = "") => {
      const b = el("button", "", glyph); b.title = `anchor: ${label}${ax === null || ay === null ? " (Unity's stretching anchors: its margins kept as the box changes)" : " of its box"}`; b.setAttribute("aria-label", `Anchor ${label}`);
      const on = ax === null || ay === null ? (p.stretch === (ax === null && ay === null ? "xy" : ax === null ? "x" : "y") && (ax === null || p.ax === ax) && (ay === null || p.ay === ay)) : !p.stretch && p.ax === ax && p.ay === ay;
      b.classList.toggle("on", on);
      if ((ax === null || ay === null) && !stretchable) { b.disabled = true; b.title = "stretching: for an element the data makes"; }
      b.onclick = () => pickAnchor(label, ax, ay);
      g9.append(b);
    };
    for (const [ry, rname] of [[0, "top"], [0.5, "middle"], [1, "bottom"]] as const) {
      for (const [cx, cname] of [[0, "left"], [0.5, "centre"], [1, "right"]] as const) cell(`${rname} ${cname}`.replace("middle centre", "middle"), cx, ry);
      cell(`${rname}, stretched across`, null, ry, "↔");
    }
    for (const [cx, cname] of [[0, "left"], [0.5, "centre"], [1, "right"]] as const) cell(`${cname}, stretched down`, cx, null, "↕");
    cell("stretched both ways", null, null, "✣");
    const al = el("span", "", "Anchor"); al.title = e.parent ? `Unity's anchor presets: the point of its panel (${e.parent}) its centre is pinned to` : "Unity's anchor presets: the screen point the element's centre is pinned to, so it keeps its place on every phone shape";
    g.append(al, g9); g9.style.gridColumn = "2 / -1";
    // Follows (3D): set on a 3D object, as a World Space canvas on it (a price over a pad, a bar over a head): placed where
    // the object is on the screen, its Pos X / Y then an offset from there (only at the top of the Canvas: a panel carries
    // what sits in it)
    if (!e.parent && e.make) {
      const fl = el("input") as HTMLInputElement; fl.value = e.follow?.node ?? ""; fl.placeholder = "(none: the screen)"; fl.setAttribute("aria-label", "Follows (3D)");
      fl.title = "a 3D object it stands over, as in Unity's World Space canvas (type its path, pick it, or drag it here from the Hierarchy); empty: placed on the screen by its anchor";
      const dl = el("datalist"); dl.id = `pk-ui-follow-${id.replace(/\W/g, "_")}`; for (const n of h.nodes?.() ?? []) dl.append(new Option(n)); fl.setAttribute("list", dl.id);
      const setFollow = (path: string) => {
        const was = e.follow?.node ?? "";
        if (path === was) return;
        if (path) { e.follow = { node: path, ...(e.follow?.up !== undefined ? { up: e.follow.up } : { up: 1.5 }) }; // (its anchor, its offset from it and any stretch meant the screen: from now its place is the object's, Pos X / Y 0)
          if (!was) for (const k of ["place", "portrait", "landscape"] as const) if (e[k]) { const q = e[k]!; delete q.ax; delete q.ay; delete q.dx; delete q.dy; delete q.stretch; } }
        else delete e.follow;
        screenUi.apply(id); h.changed(path ? `${id} set on ${path.split("/").pop()}` : `${id} on the screen again`, false); drawInspector();
      };
      fl.onchange = () => setFollow(fl.value.trim());
      fl.addEventListener("dragover", (ev) => { if (ev.dataTransfer?.types.includes("text/plain")) { ev.preventDefault(); fl.style.outline = "1px solid #3b8eea"; } });
      fl.addEventListener("dragleave", () => { fl.style.outline = ""; });
      fl.addEventListener("drop", (ev) => { fl.style.outline = ""; const q = ev.dataTransfer?.getData("text/plain") ?? ""; if (!q || !(h.nodes?.() ?? []).includes(q)) return; ev.preventDefault(); setFollow(q); });
      g.append(dl);
      row(g, "Follows (3D)", fl);
      if (e.follow) {
        const fo = e.follow;
        row(g, "Height above", num(fo.up ?? 0, "0.1", "Height above", (n, live) => { fo.up = n ?? 0; screenUi.apply(id); h.changed("height above its object", live); }));
        // Unity's Render Mode: Screen Space (its size the screen's, crisp, over everything) or World Space (in the scene:
        // smaller far away, hidden behind what stands in front, turned to the camera or with its object)
        const rm = el("select") as HTMLSelectElement; rm.setAttribute("aria-label", "Render Mode");
        rm.append(new Option("Screen Space (its size on the screen)", "screen"), new Option("World Space (in the 3D scene)", "world"));
        rm.value = fo.space === "world" ? "world" : "screen";
        rm.title = "Unity's Render Mode: Screen Space keeps its size on the screen and draws over everything; World Space puts it in the scene, smaller far away and hidden behind what stands in front of it";
        rm.onchange = () => {
          if (rm.value === "world") { fo.space = "world"; if (fo.scale === undefined) fo.scale = 0.01; } else { delete fo.space; delete fo.scale; delete fo.face; delete fo.occlude; }
          screenUi.apply(id); h.changed(rm.value === "world" ? `${id} in World Space` : `${id} in Screen Space`, false); drawInspector();
        };
        row(g, "Render Mode", rm);
        if (fo.space === "world") {
          row(g, "Scale", num(fo.scale ?? 0.01, "0.001", "World Space scale", (n, live) => { if (!(n && n > 0)) return; fo.scale = n; screenUi.apply(id); h.changed("World Space scale", live); }));
          const cb = (label: string, on: boolean, tip: string, set: (v: boolean) => void) => {
            const c = el("input") as HTMLInputElement; c.type = "checkbox"; c.checked = on; c.setAttribute("aria-label", label); c.title = tip; c.style.cssText = "width:auto;flex:none;margin:0";
            c.onchange = () => { set(c.checked); screenUi.apply(id); h.changed(`${label} ${c.checked ? "on" : "off"}`, false); };
            row(g, label, c);
          };
          cb("Face Camera", fo.face !== false, "turned to face the camera, always readable (a bar over a head); off: turned as its object, a sign on a wall", (v) => { if (v) delete fo.face; else fo.face = false; });
          cb("Hidden Behind", fo.occlude !== false, "hidden while something stands between it and the camera, as a World Space canvas is; off: always on show", (v) => { if (v) delete fo.occlude; else fo.occlude = false; });
        }
        const note = el("div", "", fo.space === "world"
          ? "In the 3D scene: Scale world units to a canvas unit (Unity's 0.01: 100 to a metre), smaller far away. Pos X, Y below: an offset in canvas units."
          : "Placed where its object is on the screen (hidden while it is off or out of view); Pos X, Y below: an offset from there.");
        note.style.cssText = "grid-column:1 / -1;color:#6f7b86;font-size:11px";
        g.append(note);
      }
    }
    const px = num(p.dx, "1", "Pos X", (n, live) => set("Pos X", live, (q) => { q.dx = n; }), "0");
    // (finding ce, 2026-12-08: Pos Y, Pivot Y and Shadow Y are shown as Unity counts them, up; the data keeps its own,
    // down the screen, so a Unity user's top-left panel (Pivot 0, 1; Pos Y −70) lands where Unity puts it)
    const py = num(p.dy === undefined ? undefined : -p.dy || 0, "1", "Pos Y", (n, live) => set("Pos Y", live, (q) => { q.dy = n === undefined ? undefined : -n || 0; }), "0");
    px.title = "canvas units from its anchor, right (+), as Unity's Pos X"; py.title = "canvas units from its anchor, up (+), as Unity's Pos Y";
    const sX = !!p.stretch?.includes("x"), sY = !!p.stretch?.includes("y");
    const mg = (k: "l" | "r" | "t" | "b", aria: string) => num(p[k], "1", aria, (n, live) => set(aria, live, (q) => { q[k] = n || undefined; }), "0");
    // stretched: its margins (Unity's Left / Right, Top / Bottom) in place of its place on that axis
    if (sX) row(g, "Left, Right", mg("l", "Left"), mg("r", "Right"));
    if (sY) row(g, "Top, Bottom", mg("t", "Top"), mg("b", "Bottom"));
    if (!sX || !sY) { if (sX) px.disabled = true; if (sY) py.disabled = true; row(g, sX ? "Pos Y" : sY ? "Pos X" : "Pos X, Y", ...(sX ? [py] : sY ? [px] : [px, py])); }
    // in a Layout Group (Unity: "Some values driven by HorizontalLayoutGroup"): its place is the row's, its order chosen here
    const grp = screenUi.grouped(id);
    if (grp) {
      for (const b of g9.querySelectorAll("button")) b.disabled = true;
      g9.style.opacity = px.style.opacity = py.style.opacity = "0.45"; g9.title = `driven by ${grp}'s Layout Group`;
      px.disabled = py.disabled = true; px.placeholder = py.placeholder = "—";
      const gdir = screenUi.data.elements[grp]?.make?.layout?.dir, across = gdir !== "vertical", sb = siblings(id), at = sb.indexOf(id);
      const mv = (d: -1 | 1, t: string) => { const b = el("button", "", t); b.disabled = at + d < 0 || at + d >= sb.length; b.onclick = () => { reorder(id, at + d); h.changed(`${id} moved to place ${at + d + 1} in ${grp}`, false); drawList(); drawInspector(); }; return b; };
      row(g, "Order", mv(-1, gdir === "grid" ? "← Before" : across ? "← Left" : "↑ Up"), mv(1, gdir === "grid" ? "After →" : across ? "Right →" : "↓ Down"));
    }
    // (2026-11-30 (review): a share below 0 mirrored the element, a Scale of 0 made what sits in it divide by 0: a share at
    // least 1 %, a Scale at least 0.01)
    const w = num(p.w === undefined ? undefined : p.w * 100, "1", "Width (% of the screen)", (n, live) => set("Width", live, (q) => { q.w = sharePct(n); }), "—");
    const hh = num(p.h === undefined ? undefined : p.h * 100, "1", "Height (% of the screen)", (n, live) => set("Height", live, (q) => { q.h = sharePct(n); }), "—");
    if (sX) { w.disabled = true; w.placeholder = "stretched"; } if (sY) { hh.disabled = true; hh.placeholder = "stretched"; }
    row(g, "W, H %", w, hh);
    // Unity's Pivot (the point set on the anchor, turned and scaled about) and Rotation Z
    const pvx = num(p.pivot?.[0] ?? 0.5, "0.05", "Pivot X", (n, live) => set("Pivot", live, (q) => { const v: [number, number] = [n ?? 0.5, q.pivot?.[1] ?? 0.5]; q.pivot = v[0] === 0.5 && v[1] === 0.5 ? undefined : v; }));
    const pvy = num(+(1 - (p.pivot?.[1] ?? 0.5)).toFixed(6), "0.05", "Pivot Y", (n, live) => set("Pivot", live, (q) => { const v: [number, number] = [q.pivot?.[0] ?? 0.5, +(1 - (n ?? 0.5)).toFixed(6)]; q.pivot = v[0] === 0.5 && v[1] === 0.5 ? undefined : v; }));
    pvx.title = pvy.title = "0 … 1 across and up its own box, as Unity's (0.5, 0.5: its middle; 0, 1: its top-left corner): the point set on its anchor, the one it turns and scales about";
    row(g, "Pivot X, Y", pvx, pvy);
    const rz = num(p.rot, "1", "Rotation", (n, live) => set("Rotation", live, (q) => { q.rot = n ? n : undefined; }), "0");
    rz.title = "degrees, counter-clockwise (Unity's Rotation Z)";
    row(g, "Rotation Z", rz);
    const sc = num(p.scale, "0.05", "Scale", (n, live) => set("Scale", live, (q) => { q.scale = scaleOf(n); }), "1");
    row(g, "Scale", sc);
    if (!e.parent) {
      // Unity's Safe Area: on the screen, its anchor counts from the safe area (clear of the notch and the home bar)
      const sf = el("input") as HTMLInputElement; sf.type = "checkbox"; sf.checked = e.safe !== false; sf.setAttribute("aria-label", "Inside safe area"); sf.style.cssText = "width:auto;flex:none";
      sf.title = "on: its anchor counts from the phone's safe area (clear of the notch, the Dynamic Island and the home bar); off: from the whole screen (a backdrop)";
      sf.onchange = () => {
        // kept where it is on the screen: its place counted again from the new box
        const r = shownRect(screenUi.regs.get(id)?.el ?? el("div")), pl = place(id);
        if (sf.checked) delete e.safe; else e.safe = false;
        const bx = screenUi.boxFor(id), u = (unitPx() || 1) * bx.ps;
        if (r && (pl.ax !== undefined || pl.ay !== undefined || m)) { const [pX, pY] = pivotPt(pl.pivot, r); pl.dx = round((pX - (bx.left + (pl.ax ?? 0.5) * bx.w)) / u); pl.dy = round((pY - (bx.top + (pl.ay ?? 0.5) * bx.h)) / u); }
        screenUi.apply(id); h.changed(sf.checked ? "inside the safe area" : "the whole screen", false); drawInspector();
      };
      row(g, "Inside safe area", sf);
    }
    const hid = el("input") as HTMLInputElement; hid.type = "checkbox"; hid.checked = !!p.hidden; hid.setAttribute("aria-label", "Hidden"); hid.style.cssText = "width:auto;flex:none";
    hid.onchange = () => set(hid.checked ? "hidden" : "shown", false, (q) => { q.hidden = hid.checked || undefined; });
    row(g, "Hidden", hid);
    const inGrid = !!grp && screenUi.data.elements[grp]?.make?.layout?.dir === "grid";
    if (inGrid) { for (const x of [w, hh, sc]) { x.disabled = true; x.style.opacity = "0.45"; x.placeholder = "—"; } }
    inspector.append(g);
    {
      // Unity's Canvas Group: its alpha fades it and what sits in it; not interactable, its buttons (and those in it) take no press
      inspector.append(el("h4", "", "Canvas Group"));
      const gg = el("div", "ed-grid"), grpOf = () => (e.group ??= {}), tidy = () => { if (e.group && e.group.alpha === undefined && e.group.interactable === undefined) delete e.group; };
      const ga = num(e.group?.alpha ?? 1, "0.05", "Group alpha", (n, live) => { const v = Math.min(1, Math.max(0, n ?? 1)); if (v === 1) delete grpOf().alpha; else grpOf().alpha = v; tidy(); screenUi.apply(id); h.changed("group alpha", live); });
      ga.title = "0 … 1: it and what sits in it faded together, over their own animations";
      row(gg, "Alpha", ga);
      const gi = el("input") as HTMLInputElement; gi.type = "checkbox"; gi.checked = e.group?.interactable !== false; gi.setAttribute("aria-label", "Interactable"); gi.style.cssText = "width:auto;flex:none";
      gi.title = "off: its buttons, and the buttons in it, take no press in the game";
      gi.onchange = () => { if (gi.checked) delete grpOf().interactable; else grpOf().interactable = false; tidy(); h.changed(gi.checked ? "interactable" : "not interactable", false); };
      row(gg, "Interactable", gi);
      inspector.append(gg);
      // Unity's Shadow component: the element's graphic drawn again under it, offset and softened
      inspector.append(el("h4", "", "Shadow"));
      const gs = el("div", "ed-grid"), dsOf = () => (e.dropShadow ??= { color: "rgba(0,0,0,0.35)", distance: [0, 6] });
      colourPick(gs, "Effect Color", e.dropShadow?.color ?? "rgba(0,0,0,0)", "Shadow", (v, live) => { if (/,\s*0\)$/.test(v)) delete e.dropShadow; else dsOf().color = v; screenUi.apply(id); h.changed("shadow colour", live); });
      const dx = num(e.dropShadow?.distance?.[0] ?? 0, "1", "Shadow X", (n, live) => { const d = dsOf(); d.distance = [n ?? 0, d.distance?.[1] ?? 6]; screenUi.apply(id); h.changed("shadow distance", live); });
      const dy = num(-(e.dropShadow?.distance?.[1] ?? 6) || 0, "1", "Shadow Y", (n, live) => { const d = dsOf(); d.distance = [d.distance?.[0] ?? 0, -(n ?? 0) || 0]; screenUi.apply(id); h.changed("shadow distance", live); });
      dx.title = dy.title = "Unity's Effect Distance: canvas units right (+) and up (+), so a shadow below is negative (alpha 0 in its colour: no shadow)";
      row(gs, "Effect Distance", dx, dy);
      const sf = num(e.dropShadow?.softness ?? 0, "1", "Shadow softness", (n, live) => { dsOf().softness = n && n > 0 ? n : undefined; screenUi.apply(id); h.changed("shadow softness", live); });
      row(gs, "Softness", sf);
      inspector.append(gs);
    }
    if (m && !grp) {
      // Unity's Aspect Ratio Fitter: its size kept at a ratio, from its width, its height, or the screen (its panel) it fits
      // in or covers
      inspector.append(el("h4", "", "Aspect Ratio Fitter"));
      const ga = el("div", "ed-grid"), md = el("select") as HTMLSelectElement; md.setAttribute("aria-label", "Aspect Mode");
      for (const [v, l] of [["", "None"], ["width", "Width Controls Height"], ["height", "Height Controls Width"], ["fit", "Fit In Parent"], ["envelope", "Envelope Parent"]]) md.append(new Option(l, v));
      md.value = e.fitter?.mode ?? "";
      md.title = "Unity's Aspect Mode: Width Controls Height (its height from its width), Height Controls Width, Fit In Parent (as large as fits in the screen or its panel, centred), Envelope Parent (covering it, centred: a backdrop)";
      md.onchange = () => {
        const shownEl = screenUi.regs.get(id)?.el, r0 = e.fitter?.ratio ?? (shownEl && shownEl.offsetHeight > 0 ? +(shownEl.offsetWidth / shownEl.offsetHeight).toFixed(3) : 1);
        if (!md.value) delete e.fitter; else e.fitter = { mode: md.value as NonNullable<typeof e.fitter>["mode"], ratio: r0 };
        screenUi.apply(id); h.changed(md.value ? `Aspect Ratio Fitter: ${md.selectedOptions[0].text}` : "no Aspect Ratio Fitter", false); drawInspector();
      };
      row(ga, "Aspect Mode", md);
      if (e.fitter) {
        const fr = e.fitter, ar = num(fr.ratio, "0.01", "Aspect Ratio", (n, live) => { fr.ratio = Math.max(0.01, n ?? 1); screenUi.apply(id); h.changed("aspect ratio", live); });
        ar.title = "width ÷ height (16:9 is 1.778, a square 1)";
        row(ga, "Aspect Ratio", ar);
      }
      inspector.append(ga);
    }
    if (grp) inspector.append(el("div", "note", inGrid ? `Placed by ${grp}'s Grid Layout Group: fitted to its cell, its place and size are the grid's. Its order sets its cell (Order above, or drag it in the Game view).` : `Placed by ${grp}'s Layout Group: its anchor and place are the row's. Its order sets where it sits (Order above, or drag it in the Game view); its size and scale are its own.`));
    // Unity's one Rect Transform: one place for both orientations (its anchor keeps it right on either), or one apart per
    // orientation for an element laid out differently held sideways
    const other: Side = side === "portrait" ? "landscape" : "portrait", apart = separate(e);
    const og = el("div", "ed-grid"), os = el("select") as HTMLSelectElement; os.setAttribute("aria-label", "Orientations");
    os.append(new Option("Same place", "same"), new Option("Its own place", "apart")); os.value = apart ? "apart" : "same";
    os.title = "Same place: one place for portrait and landscape (Unity's Rect Transform: the anchor keeps it right on both); Its own place: this element is laid out apart when the phone is held sideways";
    os.onchange = () => {
      // (the orientation shown now: the Game view's phone may have turned since the Inspector was drawn)
      const e2 = entry(id), sd = sideNow();
      if (os.value === "apart") { const cur = { ...placeOf(e2, sd) }; e2.portrait = { ...cur }; e2.landscape = { ...cur }; delete e2.place; }
      else { e2.place = { ...placeOf(e2, sd) }; delete e2.portrait; delete e2.landscape; }
      screenUi.applyAll(); h.changed(os.value === "apart" ? "its own place in landscape" : `one place for both (the ${sd} one)`, false); drawInspector();
    };
    row(og, "Landscape", os);
    inspector.append(og);
    if (apart) {
      const copy = el("button", "", `Copy to ${other}`); copy.title = `the ${other} place made this one's (anchor, place, size)`;
      copy.onclick = () => { entry(id)[other] = { ...place(id) }; h.changed(`copied to ${other}`, false); h.status(`${id}: its ${side} place copied to ${other}`); };
      inspector.append(copy);
    }
    // Image or Text: the data's own element's look (the game's own keeps its picture; its words and colour can change)
    if (m?.kind === "image") {
      inspector.append(el("h4", "", "Image"));
      const gi = el("div", "ed-grid"), s = el("select") as HTMLSelectElement; s.setAttribute("aria-label", "Source Image");
      // (none: Unity's Image with no sprite, a box of its colour: a bar, a divider, a dark backing)
      s.append(new Option("(none: a colour)", ""));
      for (const n of h.images()) s.append(new Option(n, n));
      if (m.image && !h.images().includes(m.image)) s.append(new Option(m.image, m.image));
      s.value = m.image ?? "";
      s.onchange = () => {
        m.image = s.value || undefined;
        if (!m.image) { delete m.slice; delete m.sliceScale; m.box ??= [160, 160]; m.fill ??= "#ffffff"; }
        screenUi.make(id); screenUi.applyAll(); h.changed(s.value ? `image ${s.value}` : "a colour, no image", false); drawList(); drawInspector();
      };
      row(gi, "Source Image", s);
      if (!m.image) {
        const redo = (what: string, live: boolean) => { screenUi.apply(id); h.changed(what, live); };
        const [bw, bh] = m.box ?? [160, 160];
        row(gi, "Size W, H", num(bw, "10", "Image width", (n, live) => { m.box = [atLeast(n, 1) ?? 160, (m.box ?? [160, 160])[1]]; redo("image size", live); }), num(bh, "10", "Image height", (n, live) => { m.box = [(m.box ?? [160, 160])[0], atLeast(n, 1) ?? 160]; redo("image size", live); }));
        colourRow(gi, m, "#ffffff", "Image", redo);
        row(gi, "Corner radius", num(m.radius ?? 0, "1", "Corner radius", (n, live) => { m.radius = n ?? 0; redo("corners", live); }));
        typeRows(gi, m, true, false); // (no picture to slice)
      } else {
        if (!m.slice && !m.rect) row(gi, "Base width", num(m.size ?? 160, "1", "Base width", (n, live) => { m.size = atLeast(n, 1) ?? 160; screenUi.apply(id); h.changed("base width", live); }));
        if (!m.slice) {
          // Unity's Rect Transform Width and Height for a Simple image (its picture squashed to them unless Preserve Aspect),
          // Set Native Size back to its base width and its picture's own shape
          const shownEl = screenUi.regs.get(id)?.el, bw0 = m.size ?? 160;
          const cur: [number, number] = m.rect ?? [bw0, shownEl && shownEl.offsetWidth > 0 ? round((shownEl.offsetHeight / shownEl.offsetWidth) * bw0) : bw0];
          const setR = (i: 0 | 1) => (n: number | undefined, live: boolean) => { const r: [number, number] = [...(m.rect ?? cur)] as [number, number]; r[i] = atLeast(n, 1) ?? cur[i]; m.rect = r; screenUi.apply(id); h.changed(i ? "height" : "width", live); };
          const rw = num(cur[0], "1", "Image Width", setR(0)), rh = num(cur[1], "1", "Image Height", setR(1));
          rw.title = rh.title = "Unity's Width and Height (canvas units): the picture drawn to this box, squashed to it unless Preserve Aspect";
          row(gi, "Width, Height", rw, rh);
          const pa = el("input") as HTMLInputElement; pa.type = "checkbox"; pa.checked = !!m.aspect; pa.setAttribute("aria-label", "Preserve Aspect"); pa.style.cssText = "width:auto;flex:none";
          pa.title = "Unity's Preserve Aspect: the picture kept in its own shape inside its box (Width and Height, a stretch, an Aspect Ratio Fitter), not squashed";
          pa.onchange = () => { if (pa.checked) m.aspect = true; else delete m.aspect; screenUi.apply(id); h.changed(pa.checked ? "Preserve Aspect on" : "Preserve Aspect off", false); };
          const nat = el("button", "", "Set Native Size") as HTMLButtonElement; nat.title = "its base width and its picture's own height (Unity's Set Native Size)"; nat.disabled = !m.rect;
          nat.onclick = () => { delete m.rect; screenUi.apply(id); h.changed("Set Native Size", false); drawInspector(); };
          row(gi, "Preserve Aspect", pa, nat);
          // a picture's rounded corners (canvas units; as a panel's Radius): an app icon's
          const cr = num(m.radius, "1", "Corner Radius", (n, live) => { m.radius = n && n > 0 ? n : undefined; screenUi.apply(id); h.changed("corner radius", live); }, "0");
          cr.title = "the picture's corners rounded, canvas units (0: square)"; row(gi, "Corner Radius", cr);
        }
        // Unity's sprite animation on an Image: a numbered run of its pictures (coin_01, coin_02 …) shown in turn
        const runs = new Map<string, string[]>();
        for (const n of h.images()) { const x = /^(.*?)[-_ ]?(\d+)$/.exec(n); if (x) (runs.get(x[1]) ?? runs.set(x[1], []).get(x[1])!).push(n); }
        for (const [k, v] of runs) { if (v.length < 2) runs.delete(k); else v.sort((p, q) => Number(/(\d+)$/.exec(p)![1]) - Number(/(\d+)$/.exec(q)![1])); }
        const fl = el("select") as HTMLSelectElement; fl.setAttribute("aria-label", "Flipbook"); fl.append(new Option("None", ""));
        for (const [k, v] of runs) fl.append(new Option(`${k}… (${v.length} frames)`, k));
        const cur = m.frames?.length ? [...runs].find(([, v]) => v[0] === m.frames![0])?.[0] ?? "" : "";
        if (m.frames?.length && !cur) fl.append(new Option(`${m.frames.length} frames`, "__own"));
        fl.value = m.frames?.length ? cur || "__own" : "";
        fl.title = "a numbered run of pictures in assets/ui (coin_01, coin_02 …) shown in turn, as Unity's sprite animation";
        fl.onchange = () => { if (!fl.value) { delete m.frames; delete m.fps; delete m.loop; } else if (fl.value !== "__own") { m.frames = runs.get(fl.value)!; m.image = m.frames[0]; m.fps ??= 12; } screenUi.make(id); screenUi.applyAll(); h.changed(fl.value ? `flipbook ${fl.value}` : "no flipbook", false); drawInspector(); };
        row(gi, "Flipbook", fl);
        if (m.frames?.length) {
          const lp = el("input") as HTMLInputElement; lp.type = "checkbox"; lp.checked = m.loop !== false; lp.setAttribute("aria-label", "Flipbook loop"); lp.style.cssText = "width:auto;flex:none"; lp.title = "Loop";
          lp.onchange = () => { if (lp.checked) delete m.loop; else m.loop = false; h.changed(lp.checked ? "flipbook loops" : "flipbook once", false); };
          const pv = el("button", "", "▶") as HTMLButtonElement; pv.setAttribute("aria-label", "Play the flipbook"); pv.title = "played here for 2.5 s, then its first frame";
          pv.onclick = () => screenUi.previewFlip(id);
          row(gi, "FPS · Loop", num(m.fps ?? 12, "1", "Flipbook FPS", (n, live) => { m.fps = Math.max(0, n ?? 12); h.changed("flipbook speed", live); }), lp, pv);
        }
        // Unity's Image Color: the picture's colours multiplied by it
        colourPick(gi, "Color", m.tint ?? "rgba(255,255,255,1)", "Tint", (v, live) => { m.tint = /^rgba\(255,255,255,1\)$/.test(v.replace(/\s/g, "")) ? undefined : v; screenUi.apply(id); h.changed("tint", live); });
        typeRows(gi, m, true);
      }
      inspector.append(gi);
    } else if (m && (m.kind === "slider" || m.kind === "toggle" || m.kind === "input" || m.kind === "dropdown")) {
      controlRows(id, m);
    } else if (m?.kind === "rawimage") {
      // Unity's Raw Image: a Render Texture's picture (a minimap, a portrait), drawn each frame in its box
      inspector.append(el("h4", "", "Raw Image"));
      const gr = el("div", "ed-grid"), redo = (what: string, live: boolean) => { screenUi.apply(id); h.changed(what, live); };
      const tx = el("select") as HTMLSelectElement; tx.setAttribute("aria-label", "Texture"); tx.append(new Option("None (a white box)", ""));
      const rts = h.renderTextures?.() ?? [];
      for (const n of rts) tx.append(new Option(n, n));
      if (m.texture && !rts.includes(m.texture)) tx.append(new Option(`${m.texture} (missing)`, m.texture));
      tx.value = m.texture ?? ""; tx.title = "the Render Texture it shows (Project › Textures › Create Render Texture; a Camera's Target Texture draws into it)";
      tx.onchange = () => { m.texture = tx.value || undefined; screenUi.apply(id); h.changed(tx.value ? `texture ${tx.value}` : "no texture", false); };
      row(gr, "Texture", tx);
      if (!rts.length) gr.append(el("div", "", "No Render Texture yet: Project › Textures › right-click › Create Render Texture."));
      const [bw, bh] = m.box ?? [256, 256];
      row(gr, "Size W, H", num(bw, "10", "Raw Image width", (n, live) => { m.box = [atLeast(n, 1) ?? 256, (m.box ?? [256, 256])[1]]; redo("raw image size", live); }), num(bh, "10", "Raw Image height", (n, live) => { m.box = [(m.box ?? [256, 256])[0], atLeast(n, 1) ?? 256]; redo("raw image size", live); }));
      row(gr, "Corner radius", num(m.radius ?? 0, "1", "Corner radius", (n, live) => { m.radius = n ?? 0; redo("corners", live); }));
      inspector.append(gr);
    } else if (m?.kind === "panel" || m?.kind === "scroll") {
      // a panel: its size (canvas units), its fill and corners, or a picture stretched over it
      if (m.kind === "scroll") scrollRows(id, m);
      inspector.append(el("h4", "", "Panel"));
      const gp = el("div", "ed-grid"), [bw, bh] = m.box ?? [400, 240];
      const redo = (what: string, live: boolean) => { screenUi.apply(id); h.changed(what, live); };
      // (at least 1 canvas unit, 2026-11-30 (review))
      const pw = num(bw, "10", "Panel width", (n, live) => { m.box = [atLeast(n, 1) ?? 400, (m.box ?? [400, 240])[1]]; redo("panel size", live); });
      const ph = num(bh, "10", "Panel height", (n, live) => { m.box = [(m.box ?? [400, 240])[0], atLeast(n, 1) ?? 240]; redo("panel size", live); });
      // (a side its Content Size Fitter sizes: driven, as Unity greys it)
      const fz = screenUi.fittedOf(id), shown = (v: number) => String(Math.round(v));
      if (m.layout && m.fit?.w) { pw.disabled = true; pw.style.opacity = "0.45"; pw.title = "driven by its Content Size Fitter"; if (fz && Number.isFinite(fz[0])) pw.value = shown(fz[0]); }
      if (m.layout && m.fit?.h) { ph.disabled = true; ph.style.opacity = "0.45"; ph.title = "driven by its Content Size Fitter"; if (fz && Number.isFinite(fz[1])) ph.value = shown(fz[1]); }
      row(gp, "Size W, H", pw, ph);
      colourRow(gp, m, "rgba(20,24,30,.72)", "Panel", redo);
      row(gp, "Corner radius", num(m.radius ?? 24, "1", "Corner radius", (n, live) => { m.radius = n ?? 0; redo("corners", live); }));
      const pi = el("select") as HTMLSelectElement; pi.setAttribute("aria-label", "Panel image"); pi.append(new Option("(none: the colour)", ""));
      for (const n of h.images()) pi.append(new Option(n, n));
      pi.value = m.image ?? ""; pi.onchange = () => { m.image = pi.value || undefined; if (!m.image) delete m.slice; redo(pi.value ? `panel image ${pi.value}` : "panel colour", false); drawInspector(); };
      row(gp, "Source Image", pi);
      if (m.image) typeRows(gp, m, false);
      // Unity's Mask: what sits in the panel drawn only inside it (a bar's fill inside its rounded frame)
      const mk = el("select") as HTMLSelectElement; mk.setAttribute("aria-label", "Mask");
      mk.append(new Option("None", ""), new Option("Its box (rounded corners)", "box")); if (m.image) mk.append(new Option("Its picture (its shape)", "picture"));
      mk.value = m.mask === "picture" && !m.image ? "box" : m.mask ?? ""; mk.title = "what sits in this panel is drawn only inside it: its box with its rounded corners, or its picture's shape (Unity's Mask)";
      mk.onchange = () => { m.mask = (mk.value || undefined) as typeof m.mask; if (!m.mask) delete m.maskHide; redo(mk.value ? `Mask ${mk.selectedOptions[0].text}` : "no Mask", false); drawInspector(); };
      row(gp, "Mask", mk);
      if (m.mask) {
        const sg = el("input") as HTMLInputElement; sg.type = "checkbox"; sg.checked = !m.maskHide; sg.setAttribute("aria-label", "Show Mask Graphic"); sg.style.cssText = "width:auto;flex:none";
        sg.title = "off: the panel's own colour or picture is not drawn, it only cuts what sits in it";
        sg.onchange = () => { m.maskHide = sg.checked ? undefined : true; redo(sg.checked ? "Show Mask Graphic on" : "Show Mask Graphic off", false); };
        row(gp, "Show Mask Graphic", sg);
      }
      inspector.append(gp);
      // Unity's Horizontal / Vertical Layout Group: what sits in the panel set in a row or a column, in its order
      inspector.append(el("h4", "", "Layout Group"));
      const gl = el("div", "ed-grid"), lg = el("select") as HTMLSelectElement; lg.setAttribute("aria-label", "Layout Group");
      lg.append(new Option("None", ""), new Option("Horizontal", "horizontal"), new Option("Vertical", "vertical"), new Option("Grid", "grid"));
      lg.value = m.layout?.dir ?? ""; lg.title = "the elements in this panel set in a row (Horizontal), a column (Vertical) or rows and columns of cells (Grid), in their order: Unity's Layout Groups";
      lg.onchange = () => {
        if (!lg.value) delete m.layout; else m.layout = { spacing: 16, align: [0.5, 0.5], ...m.layout, dir: lg.value as "horizontal" | "vertical" | "grid", ...(lg.value === "grid" && !m.layout?.cell ? { cell: [160, 160] as [number, number] } : {}) };
        // out of the group: each one where the group had put it, so nothing jumps
        if (!m.layout) for (const k of siblingsOf(id)) { const r = screenUi.regs.get(k)?.el, q = r && shownRect(r), bx = screenUi.boxFor(k), u = (unitPx() || 1) * bx.ps; if (q) { const pl = place(k), [pX, pY] = pivotPt(pl.pivot, q); pl.dx = round((pX - (bx.left + (pl.ax ?? 0.5) * bx.w)) / u); pl.dy = round((pY - (bx.top + (pl.ay ?? 0.5) * bx.h)) / u); } }
        redo(lg.value ? `Layout Group ${lg.value}` : "no Layout Group", false); drawInspector();
      };
      row(gl, "Layout Group", lg);
      if (m.layout) {
        const L = m.layout, pd = (i: number, aria: string) => num((L.pad ?? [0, 0, 0, 0])[i], "1", aria, (n, live) => { const q = [...(L.pad ?? [0, 0, 0, 0])] as [number, number, number, number]; q[i] = n ?? 0; L.pad = q.some(Boolean) ? q : undefined; redo("padding", live); });
        row(gl, "Padding L, R", pd(0, "Padding left"), pd(1, "Padding right"));
        row(gl, "Padding T, B", pd(2, "Padding top"), pd(3, "Padding bottom"));
        if (L.dir === "grid") {
          // Unity's Grid Layout Group: Cell Size, Spacing, Start Corner, Start Axis, (Child Alignment below), Constraint
          const cs = L.cell ?? [160, 160];
          row(gl, "Cell Size", num(cs[0], "1", "Cell width", (n, live) => { L.cell = [Math.max(1, n ?? 160), (L.cell ?? cs)[1]]; redo("cell size", live); }),
            num(cs[1], "1", "Cell height", (n, live) => { L.cell = [(L.cell ?? cs)[0], Math.max(1, n ?? 160)]; redo("cell size", live); }));
          row(gl, "Spacing X, Y", num(L.spacing ?? 0, "1", "Spacing X", (n, live) => { L.spacing = n || undefined; redo("spacing", live); }),
            num(L.spacingY ?? L.spacing ?? 0, "1", "Spacing Y", (n, live) => { L.spacingY = n === undefined || n === (L.spacing ?? 0) ? undefined : n; redo("spacing", live); }));
          const sc = el("select") as HTMLSelectElement; sc.setAttribute("aria-label", "Start Corner");
          for (const [t, v] of [["Upper Left", "0,0"], ["Upper Right", "1,0"], ["Lower Left", "0,1"], ["Lower Right", "1,1"]]) sc.append(new Option(t, v));
          sc.value = (L.corner ?? [0, 0]).join(","); sc.title = "the corner the first element goes in";
          sc.onchange = () => { const [a, b] = sc.value.split(",").map(Number); L.corner = a || b ? [a, b] : undefined; redo(`Start Corner ${sc.selectedOptions[0].text}`, false); };
          row(gl, "Start Corner", sc);
          const sa = el("select") as HTMLSelectElement; sa.setAttribute("aria-label", "Start Axis");
          sa.append(new Option("Horizontal", "horizontal"), new Option("Vertical", "vertical")); sa.value = L.axis ?? "horizontal"; sa.title = "a row filled first (Horizontal), or a column (Vertical)";
          sa.onchange = () => { L.axis = sa.value === "vertical" ? "vertical" : undefined; redo(`Start Axis ${sa.value}`, false); };
          row(gl, "Start Axis", sa);
          const cn = el("select") as HTMLSelectElement; cn.setAttribute("aria-label", "Constraint");
          cn.append(new Option("Flexible", ""), new Option("Fixed Column Count", "columns"), new Option("Fixed Row Count", "rows")); cn.value = L.fixed?.by ?? "";
          cn.title = "Flexible: as many across as fit; or a fixed number of columns or rows";
          cn.onchange = () => { L.fixed = cn.value ? { by: cn.value as "columns" | "rows", count: L.fixed?.count ?? 2 } : undefined; redo(`Constraint ${cn.selectedOptions[0].text}`, false); drawInspector(); };
          row(gl, "Constraint", cn);
          if (L.fixed) row(gl, "Constraint Count", num(L.fixed.count, "1", "Constraint Count", (n, live) => { if (L.fixed) L.fixed.count = Math.max(1, Math.round(n ?? 1)); redo("Constraint Count", live); }));
        } else row(gl, "Spacing", num(L.spacing ?? 0, "1", "Spacing", (n, live) => { L.spacing = n || undefined; redo("spacing", live); }));
        const ga = el("div", "g9"), [lax, lay] = L.align ?? [0.5, 0.5];
        for (const [name, ax, ay] of ANCHORS) {
          const b = el("button"); b.title = `Child Alignment: ${name}`; b.setAttribute("aria-label", `Child Alignment ${name}`);
          b.classList.toggle("on", lax === ax && lay === ay);
          b.onclick = () => { L.align = [ax, ay]; redo(`Child Alignment ${name}`, false); drawInspector(); };
          ga.append(b);
        }
        const cl = el("span", "", "Child Alignment"); cl.title = L.dir === "grid" ? "where the cells sit in the panel" : "where the row sits in the panel, and each element across it"; gl.append(cl, ga); ga.style.gridColumn = "2 / -1";
        if (L.dir !== "grid") {
        const fx = el("input") as HTMLInputElement; fx.type = "checkbox"; fx.checked = !!L.expand; fx.setAttribute("aria-label", "Child Force Expand"); fx.style.cssText = "width:auto;flex:none";
        fx.title = "the panel's spare room shared out between the elements (they spread over it)";
        fx.onchange = () => { L.expand = fx.checked || undefined; redo(fx.checked ? "Child Force Expand on" : "Child Force Expand off", false); };
        row(gl, "Child Force Expand", fx);
        }
      }
      inspector.append(gl);
      if (m.layout) {
        // Unity's Content Size Fitter: the panel as wide and / or tall as what sits in it takes (Preferred Size)
        inspector.append(el("h4", "", "Content Size Fitter"));
        const gf = el("div", "ed-grid");
        const fitSel = (side: "w" | "h", name: string) => {
          const f = el("select") as HTMLSelectElement; f.setAttribute("aria-label", name);
          f.append(new Option("Unconstrained", ""), new Option("Preferred Size", "1")); f.value = m.fit?.[side] ? "1" : "";
          f.title = side === "w" ? "Preferred Size: the panel as wide as its elements, padding and spacing take" : "Preferred Size: the panel as tall as its elements, padding and spacing take";
          f.onchange = () => { const nf = { ...m.fit, [side]: f.value ? true : undefined }; if (!nf.w) delete nf.w; if (!nf.h) delete nf.h; m.fit = nf.w || nf.h ? nf : undefined; redo(`${name} ${f.value ? "Preferred Size" : "Unconstrained"}`, false); drawInspector(); };
          return f;
        };
        row(gf, "Horizontal Fit", fitSel("w", "Horizontal Fit"));
        row(gf, "Vertical Fit", fitSel("h", "Vertical Fit"));
        inspector.append(gf);
      }
    } else if (m?.kind === "text" || m?.kind === "button" || screenUi.regs.get(id)?.textEl) {
      if (m?.kind === "button") {
        // a button: its image (the plate), its base width, its click
        inspector.append(el("h4", "", "Button"));
        const gb = el("div", "ed-grid"), bi = el("select") as HTMLSelectElement; bi.setAttribute("aria-label", "Button image");
        for (const n of h.images()) bi.append(new Option(n, n));
        if (m.image && !h.images().includes(m.image)) bi.append(new Option(m.image, m.image));
        bi.value = m.image ?? ""; bi.onchange = () => { m.image = bi.value; screenUi.make(id); h.changed(`button image ${bi.value}`, false); };
        row(gb, "Source Image", bi);
        colourPick(gb, "Color", m.tint ?? "rgba(255,255,255,1)", "Tint", (v, live) => { m.tint = /^rgba\(255,255,255,1\)$/.test(v.replace(/\s/g, "")) ? undefined : v; screenUi.apply(id); h.changed("button tint", live); });
        if (!m.slice) row(gb, "Base width", num(m.size ?? 260, "1", "Button width", (n, live) => { m.size = atLeast(n, 1) ?? 260; screenUi.apply(id); h.changed("button width", live); }));
        typeRows(gb, m, false);
        // Unity's Content Size Fitter on a button: its plate as wide and / or tall as its label takes, with padding round it
        // (a Sliced plate: its corners kept as it stretches)
        const fitSel = (side: "w" | "h", name: string) => {
          const f = el("select") as HTMLSelectElement; f.setAttribute("aria-label", `Button ${name}`);
          f.append(new Option("Unconstrained", ""), new Option("Preferred Size", "1")); f.value = m.slice && m.fit?.[side] ? "1" : ""; f.disabled = !m.slice;
          f.title = m.slice ? (side === "w" ? "Preferred Size: as wide as its label, with the padding" : "Preferred Size: as tall as its label, with the padding") : "choose Image Type Sliced first: its corners kept as it stretches";
          f.onchange = () => { const nf = { ...m.fit, [side]: f.value ? true : undefined }; if (!nf.w) delete nf.w; if (!nf.h) delete nf.h; m.fit = nf.w || nf.h ? nf : undefined; screenUi.apply(id); h.changed(`${name} ${f.value ? "Preferred Size" : "Unconstrained"}`, false); drawInspector(); };
          return f;
        };
        row(gb, "Horizontal Fit", fitSel("w", "Horizontal Fit"));
        row(gb, "Vertical Fit", fitSel("h", "Vertical Fit"));
        if (m.slice && m.fit) {
          const fp = m.fitPad ?? [48, 24], pad = (i: 0 | 1, aria: string) => num(fp[i], "1", aria, (n, live) => { const q = [...(m.fitPad ?? [48, 24])] as [number, number]; q[i] = Math.max(0, n ?? 0); m.fitPad = q[0] === 48 && q[1] === 24 ? undefined : q; screenUi.apply(id); h.changed("fit padding", live); });
          row(gb, "Fit Padding X, Y", pad(0, "Fit padding across"), pad(1, "Fit padding down"));
          // (a side the fitter sizes: driven, greyed, showing the size it took)
          const r = screenUi.regs.get(id)?.el, uu = unitPx() || 1;
          for (const [side, aria, px] of [["w", "Sliced width", r?.offsetWidth], ["h", "Sliced height", r?.offsetHeight]] as const) {
            const f = gb.querySelector<HTMLInputElement>(`[aria-label="${aria}"]`);
            if (f && m.fit[side]) { f.disabled = true; f.style.opacity = "0.45"; f.title = "driven by its Content Size Fitter"; if (px) f.value = String(Math.round(px / uu)); }
          }
        } else if (!m.slice) gb.append(Object.assign(el("div", "note", "Content Size Fitter: choose Image Type Sliced first (its corners kept as it stretches)."), { style: "grid-column:1 / -1" }));
        const oc = el("select") as HTMLSelectElement; oc.setAttribute("aria-label", "On Click");
        oc.append(new Option("Send to When → Do", "event"), new Option("Open the store (CTA)", "store"));
        oc.value = m.click ?? "event"; oc.onchange = () => { m.click = oc.value === "store" ? "store" : undefined; h.changed(`On Click: ${oc.selectedOptions[0].text}`, false); drawInspector(); };
        row(gb, "On Click", oc);
        inspector.append(gb);
        inspector.append(el("div", "note", `Pressed in the game, it tells every When → Do list: add a rule "a UI button is pressed" › ${id}.${m.click === "store" ? " It also opens the store (the End Card's links)." : ""}`));
      }
      inspector.append(el("h4", "", m?.kind === "button" ? "Label" : "Text"));
      const gt = el("div", "ed-grid"), ta = el("textarea") as HTMLTextAreaElement; ta.rows = 2; ta.setAttribute("aria-label", "Text");
      ta.value = e.text ?? m?.text ?? screenUi.regs.get(id)?.text0 ?? ""; ta.style.font = "inherit";
      ta.addEventListener("input", () => { e.text = ta.value; screenUi.apply(id); h.changed("text", true); });
      ta.onchange = () => { e.text = ta.value; if (m?.kind === "text" || m?.kind === "button") screenUi.make(id); else screenUi.apply(id); screenUi.applyAll(); h.changed(`text "${ta.value.slice(0, 20)}"`, false); drawList(); };
      row(gt, "Text", ta);
      // Unity's Localize String Event: its words from the Localization table by a key (Window › Localization)
      {
        const keys = Object.keys(localeStrings().strings), ks = el("select") as HTMLSelectElement; ks.setAttribute("aria-label", "Localized key");
        ks.append(new Option(keys.length ? "(none: its own words)" : "(no key yet: Window › Localization)", ""));
        for (const k of keys) ks.append(new Option(k, k));
        if (e.key && !keys.includes(e.key)) ks.append(new Option(`${e.key} (not in the table)`, e.key));
        ks.value = e.key ?? ""; ks.title = "its words from the Localization table in the language the game plays in (its own words where the table has none)";
        ks.onchange = () => { if (ks.value) e.key = ks.value; else delete e.key; screenUi.apply(id); h.changed(ks.value ? `localized by ${ks.value}` : "its own words", false); drawInspector(); };
        row(gt, "Localized key", ks);
        if (e.key) { ta.disabled = true; ta.style.opacity = "0.45"; ta.title = "from the Localization table (its own words where the table has none)"; }
      }
      if (m?.kind === "text" || m?.kind === "button") {
        const fs = el("select") as HTMLSelectElement; fs.setAttribute("aria-label", "Font"); fs.append(new Option("(the kit's heavy sans-serif)", ""));
        for (const n of h.fonts()) fs.append(new Option(n, n));
        fs.value = m.font ?? ""; fs.onchange = () => { m.font = fs.value || undefined; screenUi.make(id); h.changed(`font ${fs.value || "the kit's"}`, false); };
        row(gt, "Font", fs);
        if (m.kind === "text") {
          // TextMeshPro's rect: its box (the words wrap inside its width, in the middle of its height), alignment, Auto Size
          const redoT = (what: string, live: boolean) => { screenUi.apply(id); h.changed(what, live); };
          const [bw, bh] = m.box ?? [0, 0];
          const tw = num(bw || undefined, "10", "Text box width", (n, live) => { const v: [number, number] = [Math.max(0, n ?? 0), (m.box ?? [0, 0])[1]]; m.box = v[0] || v[1] ? v : undefined; redoT("text box", live); }, "fit");
          const th = num(bh || undefined, "10", "Text box height", (n, live) => { const v: [number, number] = [(m.box ?? [0, 0])[0], Math.max(0, n ?? 0)]; m.box = v[0] || v[1] ? v : undefined; redoT("text box", live); }, "fit");
          tw.title = "its box's width (canvas units): the words wrap inside it; empty: one line as wide as its words"; th.title = "its box's height: the lines set in its middle; empty: as tall as its lines";
          row(gt, "Box W, H", tw, th);
          const al = el("select") as HTMLSelectElement; al.setAttribute("aria-label", "Alignment");
          for (const [t, v] of [["Left", "left"], ["Center", "center"], ["Right", "right"]]) al.append(new Option(t, v));
          al.value = m.align ?? "center"; al.onchange = () => { m.align = al.value === "center" ? undefined : al.value as "left" | "right"; redoT(`aligned ${al.value}`, false); };
          row(gt, "Alignment", al);
          const as = el("input") as HTMLInputElement; as.type = "checkbox"; as.checked = !!m.autoSize; as.setAttribute("aria-label", "Auto Size"); as.style.cssText = "width:auto;flex:none";
          as.title = "its letters made smaller until the words fit its box (TextMeshPro's Auto Size): give it a box first";
          as.onchange = () => { m.autoSize = as.checked || undefined; if (!as.checked) delete m.minSize; redoT(as.checked ? "auto size" : "fixed size", false); drawInspector(); };
          row(gt, "Auto Size", as);
          if (m.autoSize) row(gt, "Min size", num(m.minSize ?? round((m.size ?? 48) * 0.4), "1", "Min size", (n, live) => { m.minSize = n === undefined ? undefined : Math.max(1, n); redoT("auto size's least", live); }));
        }
        if (m.kind === "button") {
          row(gt, "Font Size", num(m.textSize ?? 44, "1", "Font Size", (n, live) => { m.textSize = atLeast(n, 1) ?? 44; screenUi.apply(id); h.changed("font size", live); }));
          // its label's Auto Size (TextMeshPro's on a Button's text): one line, smaller until it fits the plate
          const as = el("input") as HTMLInputElement; as.type = "checkbox"; as.checked = !!m.autoSize; as.setAttribute("aria-label", "Auto Size"); as.style.cssText = "width:auto;flex:none";
          as.title = "its label made smaller until it fits the button on one line (TextMeshPro's Auto Size): a long word or a translation kept inside";
          as.onchange = () => { m.autoSize = as.checked || undefined; if (!as.checked) delete m.minSize; screenUi.apply(id); h.changed(as.checked ? "auto size" : "fixed size", false); drawInspector(); };
          row(gt, "Auto Size", as);
          if (m.autoSize) row(gt, "Min size", num(m.minSize ?? round((m.textSize ?? 44) * 0.4), "1", "Min size", (n, live) => { m.minSize = n === undefined ? undefined : Math.max(1, n); screenUi.apply(id); h.changed("auto size's least", live); }));
        }
        else row(gt, "Font Size", num(m.size ?? 48, "1", "Font Size", (n, live) => { m.size = atLeast(n, 1) ?? 48; screenUi.apply(id); h.changed("font size", live); }));
        const bold = el("input") as HTMLInputElement; bold.type = "checkbox"; bold.checked = m.bold !== false; bold.setAttribute("aria-label", "Bold"); bold.style.cssText = "width:auto;flex:none";
        bold.onchange = () => { m.bold = bold.checked ? undefined : false; screenUi.make(id); h.changed(bold.checked ? "bold" : "not bold", false); };
        row(gt, "Bold", bold);
        // TextMeshPro's Outline: its colour and thickness (a share of the letters' height; 0: none)
        const oc = el("input") as HTMLInputElement; oc.type = "color"; oc.value = toHex(m.outline ?? "rgba(30,24,20,.85)", "#1e1814")[0]; oc.setAttribute("aria-label", "Outline colour"); oc.style.height = "22px";
        oc.addEventListener("input", () => { m.outline = oc.value; screenUi.apply(id); h.changed("outline colour", true); });
        oc.onchange = () => { m.outline = oc.value; screenUi.apply(id); h.changed(`outline colour ${oc.value}`, false); };
        const ow = num(m.outlineWidth ?? 0.12, "0.01", "Outline width", (n, live) => { m.outlineWidth = n === undefined || n === 0.12 ? undefined : Math.min(0.4, Math.max(0, n)); screenUi.apply(id); h.changed("outline width", live); });
        ow.title = "its thickness, a share of the letters' height: 0.12 the kit's, 0 none"; ow.style.flex = "none"; ow.style.width = "58px";
        row(gt, "Outline", oc, ow);
        // TextMeshPro's Character Spacing (hundredths of the letters' height)
        const cs = num(m.charSpacing, "1", "Character Spacing", (n, live) => { m.charSpacing = n ? Math.max(-50, Math.min(100, n)) : undefined; screenUi.apply(id); h.changed("character spacing", live); }, "0");
        cs.title = "extra room between the letters, in hundredths of their height (TextMeshPro's Character Spacing; negative: closer)";
        row(gt, "Char Spacing", cs);
        // TextMeshPro's Glow (outer): its colour (alpha 0 or none: off) and how far it reaches (a share of the letters' height)
        colourPick(gt, "Glow", m.glow ?? "rgba(0,0,0,0)", "Glow", (v, live) => { m.glow = /,\s*0\)$/.test(v) ? undefined : v; screenUi.apply(id); h.changed("glow colour", live); });
        const gz = num(m.glowSize ?? 0.3, "0.05", "Glow size", (n, live) => { m.glowSize = n === undefined || n === 0.3 ? undefined : Math.min(2, Math.max(0, n)); screenUi.apply(id); h.changed("glow size", live); });
        gz.title = "how far the glow reaches, a share of the letters' height (0.3)"; row(gt, "Glow Size", gz);
        // TextMeshPro's Underlay (Unity's Shadow): its colour with alpha (0: none), its offset and softness, shares of the
        // letters' height
        const redoS = (what: string, live: boolean) => { screenUi.apply(id); h.changed(what, live); };
        colourPick(gt, "Shadow", m.shadow ?? "rgba(0,0,0,.35)", "Shadow", (v, live) => { m.shadow = v; redoS("shadow colour", live); });
        const so = m.shadowOffset ?? [0, 0.06];
        const sxi = num(so[0], "0.01", "Underlay Offset X", (n, live) => { m.shadowOffset = [n ?? 0, (m.shadowOffset ?? so)[1]]; redoS("shadow offset", live); });
        const syi = num(-so[1] || 0, "0.01", "Underlay Offset Y", (n, live) => { m.shadowOffset = [(m.shadowOffset ?? so)[0], -(n ?? 0) || 0]; redoS("shadow offset", live); });
        sxi.title = syi.title = "across (right +) and up (+), as TextMeshPro's Underlay Offset, a share of the letters' height";
        row(gt, "Shadow X, Y", sxi, syi);
        const ss = num(m.shadowSoftness ?? 0, "0.01", "Shadow softness", (n, live) => { m.shadowSoftness = n ? Math.min(0.5, Math.max(0, n)) : undefined; redoS("shadow softness", live); });
        ss.title = "its blur, a share of the letters' height: 0 sharp";
        row(gt, "Shadow softness", ss);
      }
      if (m?.kind === "text") {
        // a number the game keeps, rolling to it as it changes (no rule needed): the money, a counter, items
        const ct = m.count, redoC = (what: string, live: boolean) => { screenUi.apply(id); h.changed(what, live); };
        followRows(gt, "Number", ct, "Nothing (its text)",
          (to) => { m.count = to ? { ...(ct ?? { time: 0.5, punch: true }), to, ...(ct?.to === to ? {} : { name: undefined }) } : undefined; screenUi.make(id); screenUi.applyAll(); h.changed(to ? `number follows ${to}` : "its own text", false); drawList(); drawInspector(); },
          (n) => { if (ct) ct.name = n; redoC(`number of ${n || "all kinds"}`, false); });
        if (ct) {
          ta.disabled = true; ta.style.opacity = "0.45"; ta.title = "driven by Follows";
          const tx = (v: string | undefined, aria: string, ph: string, f: (s: string | undefined) => void) => { const i = el("input") as HTMLInputElement; i.value = v ?? ""; i.placeholder = ph; i.setAttribute("aria-label", aria); i.addEventListener("input", () => { f(i.value || undefined); redoC(aria, true); }); i.onchange = () => redoC(`${aria} "${i.value}"`, false); i.addEventListener("keydown", (ev) => ev.stopPropagation()); return i; };
          row(gt, "Prefix, Suffix", tx(ct.prefix, "Prefix", "$", (s) => { ct.prefix = s; }), tx(ct.suffix, "Suffix", " / 10", (s) => { ct.suffix = s; }));
          const box = (on: boolean, aria: string, title: string, f: (v: boolean) => void) => { const c = el("input") as HTMLInputElement; c.type = "checkbox"; c.checked = on; c.setAttribute("aria-label", aria); c.title = title; c.style.cssText = "width:auto;flex:none"; c.onchange = () => { f(c.checked); redoC(`${aria} ${c.checked ? "on" : "off"}`, false); }; return c; };
          row(gt, "Short (1.2K)", box(!!ct.short, "Short numbers", "1250 shown as 1.2K, 3400000 as 3.4M", (v) => { ct.short = v || undefined; }));
          row(gt, "Roll time (s)", num(ct.time ?? 0.5, "0.05", "Roll time", (n, live) => { ct.time = n === undefined ? undefined : Math.max(0, n); redoC("roll time", live); }));
          row(gt, "Punch on change", box(!!ct.punch, "Punch on change", "it pops bigger and back as the number changes", (v) => { ct.punch = v || undefined; }));
          row(gt, "Float the change", box(!!ct.float, "Float the change", "the change (+25) floats up from it and fades", (v) => { ct.float = v || undefined; }));
          // ▶ (DOTween Pro's Preview on a DOCounter): it rolls by the change shown, as in the game, then back
          const pc = num(previewBy.get(id) ?? 25, "1", "Preview change", (n) => { previewBy.set(id, n ?? 25); });
          pc.title = "the change the preview rolls by (−10 rolls down)";
          const pb = el("button", "", "▶ Preview") as HTMLButtonElement; pb.setAttribute("aria-label", "Preview the number");
          pb.title = "it rolls by this change as in the game (its roll time, punch and float), then shows its start again";
          pb.onclick = () => { const by = previewBy.get(id) ?? 25, ms = screenUi.previewCount(id, by); h.status(`${id}: rolled ${by > 0 ? "+" : ""}${by} over ${(ct.time ?? 0.5).toFixed(2)} s, as in the game; back to its start after ${(ms / 1000).toFixed(1)} s`); };
          row(gt, "Preview", pc, pb);
          gt.append(Object.assign(el("div", "note", ct.to === "money" ? "In the game it rolls to the money as it changes; here it shows the money's start." : "In the game it rolls to the number as it changes; here it shows 0."), { style: "grid-column:1 / -1" }));
        }
      }
      const col = el("input") as HTMLInputElement; col.type = "color"; col.value = /^#[0-9a-f]{6}$/i.test(e.color ?? "") ? e.color! : "#ffffff"; col.setAttribute("aria-label", "Color"); col.style.height = "22px";
      col.addEventListener("input", () => { e.color = col.value; screenUi.apply(id); h.changed("colour", true); });
      col.onchange = () => { e.color = col.value; screenUi.apply(id); h.changed(`colour ${col.value}`, false); };
      row(gt, "Color", col);
      inspector.append(gt);
    }
    // Animation (Unity's Animator or DOTween on the element): its entrance when it shows, a loop while it shows, its exit
    // when it hides, in the game; a tutorial hand's touches; ▶ plays it here
    inspector.append(el("h4", "", "Animation"));
    const ga = el("div", "ed-grid"), an = () => (e.anim ??= {});
    const redoA = (what: string, live: boolean) => { const a = e.anim; if (a && !a.in && !a.loop && !a.out && !a.untilTouch) delete e.anim; h.changed(what, live); };
    const pick = (aria: string, opts: [string, string][], v: string, title = "") => { const s = el("select") as HTMLSelectElement; s.setAttribute("aria-label", aria); for (const [t, x] of opts) s.append(new Option(t, x)); s.value = v; s.title = title; return s; };
    const STEPS: [string, string][] = [["None", ""], ["Pop", "pop"], ["Fade", "fade"], ["Slide", "slide"], ["Zoom", "zoom"]];
    const stepRows = (key: "in" | "out", name: string) => {
      const st = e.anim?.[key];
      const s = pick(name, STEPS, st?.kind ?? "", key === "in" ? "as it appears (at the start, or when a When → Do shows it): Pop from nothing, Fade, Slide in from beyond an edge, Zoom down like a stamp" : "as a When → Do (or a touch: Hide at first touch) hides it");
      s.onchange = () => { if (!s.value) delete an()[key]; else an()[key] = { ...(st ?? {}), kind: s.value as UiAnimStep["kind"] }; redoA(`${name} ${s.value || "none"}`, false); drawInspector(); };
      row(ga, name, s);
      if (!st) return;
      if (st.kind === "slide") {
        const f = pick(key === "in" ? "Slide from" : "Slide to", [["Bottom", "bottom"], ["Top", "top"], ["Left", "left"], ["Right", "right"]], st.from ?? "bottom", "the screen edge it slides in from (or out to)");
        f.onchange = () => { st.from = f.value === "bottom" ? undefined : f.value as "left" | "right" | "top"; redoA(`${name} slide ${f.value}`, false); };
        row(ga, key === "in" ? "From" : "To", f);
      }
      row(ga, "Time, Delay (s)", num(st.time ?? (key === "in" ? 0.35 : 0.3), "0.05", `${name} time`, (n, live) => { st.time = n === undefined ? undefined : Math.max(0.05, n); redoA(`${name} time`, live); }),
        num(st.delay ?? 0, "0.05", `${name} delay`, (n, live) => { st.delay = n ? Math.max(0, n) : undefined; redoA(`${name} delay`, live); }));
    };
    stepRows("in", "On show");
    const L = e.anim?.loop;
    const ls = pick("Loop", [["None", ""], ["Pulse", "pulse"], ["Bob", "bob"], ["Shake", "shake"], ["Spin", "spin"], ["Tap (a finger)", "tap"], ["Drag (a finger)", "drag"], ["Keyframes (a clip)", "keys"]], L?.kind ?? "",
      "while it shows: Pulse (bigger and back: a CTA), Bob (up and down), Shake (a wiggle, then still), Spin, Tap (a hand pressing), Drag (a hand moving one way)");
    ls.onchange = () => { if (!ls.value) delete an().loop; else an().loop = { kind: ls.value as UiLoop["kind"], ...(ls.value === "drag" ? { to: [200, 0] as [number, number] } : {}), ...(ls.value === "keys" ? { period: 1, keys: [{ t: 0 }, { t: 0.5, y: -40, scale: 1.1 }, { t: 1 }] } : {}) }; redoA(`loop ${ls.value || "none"}`, false); drawInspector(); };
    row(ga, "Loop", ls);
    if (L) {
      const d = LOOP_DEFAULTS[L.kind];
      if (L.kind === "drag") {
        const to = L.to ?? [200, 0];
        row(ga, "Drag to X, Y", num(to[0], "10", "Drag to X", (n, live) => { L.to = [n ?? 0, (L.to ?? to)[1]]; redoA("drag to", live); }), num(to[1], "10", "Drag to Y", (n, live) => { L.to = [(L.to ?? to)[0], n ?? 0]; redoA("drag to", live); }));
      } else if (L.kind === "keys") {
        // Unity's Animation clip on it: its keys (time, offset from its place, scale, rotation, alpha), eased between
        const keys = (L.keys ??= []);
        const once = el("input") as HTMLInputElement; once.type = "checkbox"; once.checked = !!L.once; once.setAttribute("aria-label", "Play once"); once.style.cssText = "width:auto;flex:none";
        once.title = "on: played one time as it shows, ending on its last key; off: looped while it shows";
        once.onchange = () => { L.once = once.checked || undefined; redoA(once.checked ? "plays once" : "loops", false); };
        row(ga, "Play once", once);
        const head = el("div", "note", "Time (s) · X · Y · Scale · Rot ° · Alpha"); head.style.gridColumn = "1 / -1"; ga.append(head);
        [...keys].sort((p, q) => p.t - q.t).forEach((k, i) => {
          const cell = (v: number | undefined, step: string, aria: string, set: (n: number | undefined) => void, ph = "") => { const c = num(v, step, `Key ${i + 1} ${aria}`, (n, live) => { set(n); redoA(`key ${aria}`, live); }, ph); c.style.minWidth = "0"; return c; };
          const kr = el("div"); kr.style.cssText = "grid-column:1 / -1;display:grid;grid-template-columns:repeat(6, 1fr) 20px;gap:3px";
          const del = el("button", "", "×") as HTMLButtonElement; del.title = "remove this key"; del.setAttribute("aria-label", `Remove key ${i + 1}`);
          del.onclick = () => { L.keys = keys.filter((x) => x !== k); redoA("key removed", false); drawInspector(); };
          kr.append(cell(k.t, "0.05", "time", (n) => { k.t = Math.max(0, n ?? 0); }), cell(k.x, "1", "X", (n) => { k.x = n || undefined; }, "0"), cell(k.y, "1", "Y", (n) => { k.y = n || undefined; }, "0"),
            cell(k.scale, "0.05", "scale", (n) => { k.scale = n === undefined || n === 1 ? undefined : n; }, "1"), cell(k.rot, "1", "rotation", (n) => { k.rot = n || undefined; }, "0"),
            cell(k.alpha, "0.05", "alpha", (n) => { k.alpha = n === undefined || n === 1 ? undefined : Math.min(1, Math.max(0, n)); }, "1"), del);
          ga.append(kr);
        });
        const add = el("button", "", "+ Key") as HTMLButtonElement; add.title = "a key after the last one, holding its values"; add.setAttribute("aria-label", "Add key");
        add.onclick = () => { const last = [...keys].sort((p, q) => p.t - q.t).pop(); keys.push({ ...(last ?? { t: 0 }), t: +((last?.t ?? 0) + 0.25).toFixed(2) }); if ((L.period ?? 1) < keys[keys.length - 1].t) L.period = keys[keys.length - 1].t; redoA("key added", false); drawInspector(); };
        row(ga, "Keys", add);
      } else {
        const unit = { pulse: "Size + (0.08: 8 %)", bob: "Height (u)", shake: "Angle (°)", spin: "Turns (−1: back)", tap: "Press (0.15: 15 %)" }[L.kind as "pulse"];
        row(ga, unit, num(L.amount ?? d.amount, L.kind === "pulse" || L.kind === "tap" ? "0.01" : "1", "Loop amount", (n, live) => { L.amount = n === undefined || n === d.amount ? undefined : n; redoA("loop amount", live); }));
      }
      row(ga, "Period (s)", num(L.period ?? d.period, "0.1", "Loop period", (n, live) => { L.period = n === undefined || n === d.period ? undefined : Math.max(0.1, n); redoA("loop period", live); }));
      // DOTween's SetDelay: a beat before the first round (two cards pulsing apart)
      row(ga, "Delay (s)", num(L.delay ?? 0, "0.05", "Loop delay", (n, live) => { L.delay = n && n > 0 ? n : undefined; redoA("loop delay", live); }, "0"));
    }
    stepRows("out", "On hide");
    const ut = el("input") as HTMLInputElement; ut.type = "checkbox"; ut.checked = !!e.anim?.untilTouch; ut.setAttribute("aria-label", "Hide at first touch"); ut.style.cssText = "width:auto;flex:none";
    ut.title = "a tutorial hand: it hides when the player touches the screen";
    ut.onchange = () => { if (ut.checked) { an().untilTouch = true; an().back ??= 3; } else if (e.anim) { delete e.anim.untilTouch; delete e.anim.back; } redoA(ut.checked ? "hide at first touch" : "stays on touch", false); drawInspector(); };
    row(ga, "Hide at first touch", ut);
    if (e.anim?.untilTouch) row(ga, "Back after (s)", num(e.anim.back ?? 3, "0.5", "Back after", (n, live) => { an().back = Math.max(0, n ?? 0); redoA("back after", live); }, "0: not again"));
    inspector.append(ga);
    const pv = el("button", "", "▶ Preview") as HTMLButtonElement; pv.disabled = !e.anim; pv.setAttribute("aria-label", "Preview the animation");
    pv.title = "played here once: its entrance, its loop twice round, its exit; then it stands still to be placed";
    pv.onclick = () => { const ms = screenUi.preview(id); h.status(`${id}: animation played, ${(ms / 1000).toFixed(1)} s; in the game it loops while it shows`); };
    inspector.append(pv);
    if (m) {
      const del = el("button", "", "Delete"); del.title = "take this element off the screen (⌘Z puts it back)";
      del.onclick = () => removeChosen();
      inspector.append(del);
    } else inspector.append(el("div", "note", "The game's code makes this one; here it is placed, resized, hidden, reworded or recoloured over where the code puts it."));
    fields = () => {
      const q = place(id);
      if (document.activeElement !== px) px.value = q.dx === undefined ? "" : String(q.dx);
      if (document.activeElement !== py) py.value = q.dy === undefined ? "" : String(q.dy);
      if (document.activeElement !== w) w.value = q.w === undefined ? "" : String(+(q.w * 100).toFixed(2));
      if (document.activeElement !== hh) hh.value = q.h === undefined ? "" : String(+(q.h * 100).toFixed(2));
      if (document.activeElement !== sc) sc.value = q.scale === undefined ? "" : String(q.scale);
    };
  };

  /** the Inspector for several chosen: their names, then aligning (to the edges or the middles of what they cover
   * together), spreading them evenly, hiding and deleting them; one undo step each */
  const drawMany = () => {
    const all = chosenAll(), side = sideNow();
    inspector.append(el("h4", "", `${all.length} UI elements`));
    inspector.append(el("div", "side", all.map((x) => label(x)).join(", ")));
    // those placed here: on show, not placed by a Layout Group (its row's place is the group's)
    // (the topmost of them, 2026-11-30 (review): a child aligned or spread with its panel moved with it and by itself too)
    const movable = () => topmost(all.filter((x) => screenUi.regs.has(x) && !screenUi.grouped(x)), parentOf).map((x) => ({ id: x, q: shownRect(screenUi.regs.get(x)!.el) })).filter((x): x is { id: string; q: DOMRect } => !!x.q);
    const shift = (x: string, px: number, py: number) => { const p = place(x, side), uu = (unitPx() || 1) * screenUi.boxFor(x).ps; if (px) p.dx = round((p.dx ?? 0) + px / uu); if (py) p.dy = round((p.dy ?? 0) + py / uu); screenUi.apply(x); };
    const done = (what: string) => { screenUi.applyAll(); h.changed(what, false); h.status(`${all.length} UI elements: ${what}, not saved`); };
    inspector.append(el("h4", "", "Align"));
    const ga = el("div", "ed-grid");
    const align = (name: string, f: (q: DOMRect, b: { l: number; t: number; r: number; b: number }) => [number, number]) => {
      const bt = el("button", "", name) as HTMLButtonElement; bt.setAttribute("aria-label", `Align ${name}`);
      bt.onclick = () => {
        const items = movable(); if (items.length < 2) { h.status("align: two or more on show to line up"); return; }
        const bb = { l: Math.min(...items.map((x) => x.q.left)), t: Math.min(...items.map((x) => x.q.top)), r: Math.max(...items.map((x) => x.q.right)), b: Math.max(...items.map((x) => x.q.bottom)) };
        for (const it of items) { const [px, py] = f(it.q, bb); shift(it.id, px, py); }
        done(`aligned ${name.toLowerCase()}`);
      };
      return bt;
    };
    row(ga, "Across", align("Left", (q, b) => [b.l - q.left, 0]), align("Center", (q, b) => [(b.l + b.r) / 2 - (q.left + q.width / 2), 0]), align("Right", (q, b) => [b.r - q.right, 0]));
    row(ga, "Down", align("Top", (q, b) => [0, b.t - q.top]), align("Middle", (q, b) => [0, (b.t + b.b) / 2 - (q.top + q.height / 2)]), align("Bottom", (q, b) => [0, b.b - q.bottom]));
    // spread evenly: the first and the last stay, the middles of the others between them at equal steps
    const spread = (across: boolean) => {
      const bt = el("button", "", across ? "Across" : "Down") as HTMLButtonElement; bt.setAttribute("aria-label", `Distribute ${across ? "across" : "down"}`);
      bt.onclick = () => {
        const mid = (q: DOMRect) => (across ? q.left + q.width / 2 : q.top + q.height / 2);
        const items = movable().sort((a, b) => mid(a.q) - mid(b.q)); if (items.length < 3) { h.status("distribute: three or more on show to spread"); return; }
        const a = mid(items[0].q), step = (mid(items[items.length - 1].q) - a) / (items.length - 1);
        items.forEach((it, i) => { const d = a + i * step - mid(it.q); shift(it.id, across ? d : 0, across ? 0 : d); });
        done(`spread evenly ${across ? "across" : "down"}`);
      };
      return bt;
    };
    row(ga, "Distribute", spread(true), spread(false));
    inspector.append(ga);
    const g2 = el("div", "ed-grid");
    const hid = el("input") as HTMLInputElement; hid.type = "checkbox"; hid.setAttribute("aria-label", "Hidden (all chosen)"); hid.style.cssText = "width:auto;flex:none";
    const hs = all.map((x) => !!place(x, side).hidden); hid.checked = hs.every(Boolean); hid.indeterminate = !hid.checked && hs.some(Boolean);
    hid.onchange = () => { for (const x of all) place(x, side).hidden = hid.checked || undefined; done(hid.checked ? "hidden" : "shown"); };
    row(g2, "Hidden", hid);
    inspector.append(g2);
    const made = all.filter((x) => screenUi.data.elements[x]?.make);
    if (made.length) {
      const del = el("button", "", made.length === all.length ? `Delete ${made.length}` : `Delete the ${made.length} made here`); del.title = "take them off the screen (⌘Z puts them back); the game's own elements stay";
      del.onclick = () => removeChosen();
      inspector.append(del);
    }
    inspector.append(el("div", "note", `${MODKEY} + click adds or takes one away; Shift + click in the list chooses a range; dragging one of them in the Game view moves them all. Those a Layout Group places keep its place.`));
  };
  /** the name typed in its row: Enter or leaving it renames, Escape puts it back */
  function startRename(): boolean {
    const id = sel; if (!id || !screenUi.data.elements[id]?.make) return false;
    const r = [...list.querySelectorAll<HTMLElement>(".row")].find((x) => x.dataset.id === id); if (!r) return false;
    const nm = el("input") as HTMLInputElement; nm.value = id; nm.setAttribute("aria-label", "Rename UI element");
    nm.style.cssText = "width:100%;box-sizing:border-box;font:inherit;padding:0 2px";
    r.onclick = r.ondblclick = null; r.replaceChildren(nm); nm.focus(); nm.select();
    let done = false;
    const end = (keep: boolean) => {
      if (done) return; done = true;
      const to = nm.value.trim();
      if (keep || to === id) { drawList(); return; }
      const why = h.rename(id, to);
      if (why) h.status(`not renamed: ${why}`); else sel = to;
      drawList(); drawInspector();
    };
    nm.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") { ev.preventDefault(); end(false); }
      else if (ev.key === "Escape") { ev.preventDefault(); end(true); }
      ev.stopPropagation(); // (the editor's own keys stay out of a name being typed)
    });
    nm.addEventListener("blur", () => end(false));
    return true;
  }
  function select(id: string | null) {
    if (id === sel && !more.size && !rootSel) { if (id && !h.frame()) h.toGame(); return; }
    more.clear(); sel = id; rootSel = false;
    if (id) { h.dropWorld(); if (!h.frame()) h.toGame(); }
    h.chosen(!!id);
    drawList(); drawInspector();
  }
  /** ⌘ / Ctrl + click: `id` chosen too, or let go (the active one let go: the next chosen one active) */
  function toggle(id: string) {
    if (!sel) { select(id); return; }
    if (id === sel) { const next = [...more][0] ?? null; if (next) more.delete(next); sel = next; }
    else if (more.has(id)) more.delete(id); else more.add(id);
    if (sel) h.dropWorld(); h.chosen(!!sel);
    h.status(more.size ? `${more.size + 1} UI elements chosen (${MODKEY} + click adds or takes one away)` : sel ? `${sel} chosen` : "no UI element chosen");
    drawList(); drawInspector();
  }
  /** Shift + click: the list's rows from the active one to `id` chosen */
  function range(id: string) {
    const a = listOrder.indexOf(sel!), b = listOrder.indexOf(id); if (a < 0 || b < 0) { select(id); return; }
    more.clear(); for (const x of listOrder.slice(Math.min(a, b), Math.max(a, b) + 1)) if (x !== sel && screenUi.regs.has(x)) more.add(x);
    h.status(`${more.size + 1} UI elements chosen`); drawList(); drawInspector();
  }
  screenUi.onChange = () => drawList();
  drawList();

  // ---- Unity's Edit menu: Copy, Paste, Duplicate, Delete on the chosen elements (the topmost of them: what sits in a
  // chosen Panel goes with it). Copy is kept for the session (a reload keeps it); a copy or a duplicate takes the next
  // free name ("Button 2"), sits where the original sits (Unity's), and is chosen
  const CLIP = "pk-ui-clip";
  const madeTops = (word: string): string[] | null => {
    const all = chosenAll(); if (!all.length) { h.status("choose a UI element first"); return null; }
    const own = all.filter((x) => !screenUi.data.elements[x]?.make);
    const made = all.filter((x) => screenUi.data.elements[x]?.make);
    if (!made.length) { h.status(`not ${word}: ${own.length === 1 ? `${own[0]} is` : "these are"} the game's own (made by its code): hide ${own.length === 1 ? "it" : "them"} with Hidden instead`); return null; }
    if (own.length) h.status(`${own.join(", ")}: the game's own, left out`);
    const inChosen = (x: string) => { for (let p = screenUi.data.elements[x]?.parent, n = 0; p && n < 20; p = screenUi.data.elements[p]?.parent, n++) if (made.includes(p)) return true; return false; };
    return made.filter((x) => !inChosen(x));
  };
  /** an element and what sits in it, at any depth, in the data's order */
  const subtree = (id: string): string[] => {
    const d = screenUi.data.elements, inIt = new Set([id]);
    for (let grew = true; grew;) { grew = false; for (const k of Object.keys(d)) if (!inIt.has(k) && inIt.has(d[k].parent ?? "")) { inIt.add(k); grew = true; } }
    return Object.keys(d).filter((k) => inIt.has(k));
  };
  /** entries put in as new elements under the next free names, after `after` (none: at the end), their tops in `parent`;
   * the new names of the tops */
  const putIn = (items: [string, UiEntry][], parent: string | undefined, after?: string): string[] => {
    const d = screenUi.data.elements, taken = new Set([...Object.keys(d), ...screenUi.regs.keys()]), names = new Map<string, string>();
    // (its own name when it is free: a cut pasted back keeps it; else the next "Name 2")
    for (const [id] of items) { const base = id.replace(/ \d+$/, ""); let n = id; for (let k = 2; taken.has(n); k++) n = `${base} ${k}`; taken.add(n); names.set(id, n); }
    const tops: string[] = [], fresh: [string, UiEntry][] = items.map(([id, e]) => {
      const c = structuredClone(e), top = !c.parent || !names.has(c.parent);
      if (names.get(id) !== id) delete c.pill; // (a copy of the money pill is an element of its own; a cut one pasted back stays the pill)
      if (top) { tops.push(names.get(id)!); if (parent) c.parent = parent; else delete c.parent; } else c.parent = names.get(c.parent!);
      return [names.get(id)!, c];
    });
    const next: typeof d = {}; let put = false;
    for (const [k, e] of Object.entries(d)) { next[k] = e; if (k === after) { for (const [n, c] of fresh) next[n] = c; put = true; } }
    if (!put) for (const [n, c] of fresh) next[n] = c;
    screenUi.data.elements = next;
    for (const [n] of fresh) screenUi.make(n);
    screenUi.applyAll();
    return tops;
  };
  const chooseAll = (list: string[]) => { if (!list.length) return; select(list[0]); for (const x of list.slice(1)) more.add(x); drawList(); drawInspector(); };
  const named = (list: string[]) => (list.length === 1 ? list[0] : `${list.length} UI elements`);
  let clip: [string, UiEntry][] | null = null;
  try { clip = JSON.parse(sessionStorage.getItem(CLIP) ?? "null"); } catch { /* none */ }
  function copyChosen() {
    const tops = madeTops("copied"); if (!tops) return;
    clip = tops.flatMap((t) => subtree(t)).map((x) => [x, structuredClone(screenUi.data.elements[x])] as [string, UiEntry]);
    for (const t of tops) delete clip.find(([x]) => x === t)![1].parent; // (pasted where it is pasted)
    try { sessionStorage.setItem(CLIP, JSON.stringify(clip)); } catch { /* not kept */ }
    h.status(`copied ${named(tops)} (${MODKEY}V pastes beside the chosen one, ${MODKEY}⇧V into the chosen Panel)`);
  }
  function pasteClip(asChild: boolean) {
    if (!clip?.length) { h.status(`nothing copied (${MODKEY}C copies the chosen UI elements)`); return; }
    const d = sel ? screenUi.data.elements[sel] : undefined;
    // beside the chosen one (in its panel), or into it (⌘⇧V, a Panel); nothing chosen: on the screen
    const into = asChild && sel && holds(d?.make?.kind) ? sel : d?.parent;
    if (asChild && sel && d?.make?.kind !== "panel") h.status(`${sel} is not a Panel: pasted beside it`);
    // (beside the chosen one: right after it and what sits in it, Unity's order; into a panel or on the screen: last)
    const after = sel && !(asChild && holds(d?.make?.kind)) ? subtree(sel).pop() : undefined;
    const tops = putIn(clip, into, after);
    h.changed(`${named(tops)} pasted${into ? ` in ${into}` : ""}`, false); chooseAll(tops);
  }
  function duplicateChosen() {
    const tops = madeTops("duplicated"); if (!tops) return;
    const made: string[] = [];
    for (const t of tops) { const sub = subtree(t), par = screenUi.data.elements[t].parent; made.push(...putIn(sub.map((x) => [x, screenUi.data.elements[x]] as [string, UiEntry]), par, sub[sub.length - 1])); }
    h.changed(`${named(tops)} duplicated as ${made.join(", ")}`, false); chooseAll(made);
  }
  /** the Canvas rows' right-click menu (an element's: Unity's Hierarchy's on a GameObject), or the list's own (`id` null:
   * paste on the screen, add one) */
  const ADDS: [string, NewKind][] = [["Image", "image"], ["Text", "text"], ["Button", "button"], ["Panel", "panel"], ["Tutorial Hand", "hand"], ["Slider", "slider"], ["Toggle", "toggle"], ["Scroll View", "scroll"], ["Input Field", "input"], ["Dropdown", "dropdown"], ["Raw Image", "rawimage"]];
  function rowMenu(id: string | null, x: number, y: number) {
    if (!h.menu) return;
    const many = more.size > 0, own = (q: string) => !screenUi.data.elements[q]?.make;
    const mine = id ? chosenAll().filter((q) => !own(q)) : [], cant = !mine.length ? "the game's own element: its code makes it (hide it with Hidden)" : null;
    const panel = !!id && holds(screenUi.data.elements[id]?.make?.kind) && !many;
    const nothing = clip?.length ? null : `nothing copied (${MODKEY}C copies the chosen UI elements)`;
    const items: UiMenuItem[] = id ? [
      { label: many ? `Cut ${chosenAll().length}` : "Cut", key: `${MODKEY}X`, run: cutChosen, off: cant },
      { label: many ? `Copy ${chosenAll().length}` : "Copy", key: `${MODKEY}C`, run: copyChosen, off: cant },
      { label: clip && clip.length > 1 ? `Paste (${clip.filter(([, e]) => !e.parent || !clip!.some(([k]) => k === e.parent)).length})` : "Paste", key: `${MODKEY}V`, run: () => pasteClip(false), off: nothing },
      ...(panel ? [{ label: `Paste Into ${id}`, key: `${MODKEY}⇧V`, run: () => pasteClip(true), off: nothing }] : []),
      { label: "-" },
      { label: "Duplicate", key: `${MODKEY}D`, run: duplicateChosen, off: cant },
      { label: "Rename", key: "F2", run: () => { if (!startRename()) h.status(`${id} keeps its name: the game's code names it`); }, off: many ? "one element at a time" : own(id) ? "the game's code names it" : null },
      { label: "Delete", key: "Del", run: removeChosen, off: cant },
      { label: "-" },
      ...ADDS.map(([t, k]) => ({ label: panel ? `Add ${t} in ${id}` : `Add ${t}`, run: () => { api.make(k); } })),
    ] : [
      { label: "Paste", key: `${MODKEY}V`, run: () => pasteClip(false), off: nothing },
      { label: "-" },
      ...ADDS.map(([t, k]) => ({ label: `Add ${t}`, run: () => { api.make(k); } })),
    ];
    h.menu(items, x, y);
  }
  // the list's empty part: nothing chosen, then its menu (paste on the screen, add one)
  list.addEventListener("contextmenu", (ev) => { if ((ev.target as HTMLElement).closest(".row")) return; ev.preventDefault(); select(null); rowMenu(null, ev.clientX, ev.clientY); });
  /** Unity's Cut (Edit › Cut, ⌘X): copied and taken off; pasted, it comes back under its own name where it is pasted
   * (its When → Do rules still find it) */
  function cutChosen() {
    const tops = madeTops("cut"); if (!tops) return;
    copyChosen();
    for (const x of tops) screenUi.remove(x);
    select(null); h.changed(`${named(tops)} cut (${MODKEY}V pastes ${tops.length === 1 ? "it" : "them"} where you choose)`, false);
  }
  function removeChosen() {
    const tops = madeTops("deleted"); if (!tops) return;
    for (const x of tops) screenUi.remove(x);
    select(null); h.changed(`${named(tops)} deleted (${MODKEY}Z puts ${tops.length === 1 ? "it" : "them"} back)`, false);
  }

  const api: UiCanvas = {
    list, inspector,
    selected: () => sel, rootChosen: () => rootSel,
    startRename,
    select,
    make(kind) {
      // (the names the game's code registers are taken too, as Paste and a rename take them, 2026-11-30 (review): a new
      // Panel could take the game's own "Panel")
      const base = { image: "Image", text: "Text", button: "Button", panel: "Panel", hand: "Hand", slider: "Slider", toggle: "Toggle", scroll: "Scroll View", input: "Input Field", dropdown: "Dropdown", rawimage: "Raw Image" }[kind];
      const id = freeName(base, (n) => n in screenUi.data.elements || screenUi.regs.has(n));
      const imgs = h.images(), first = imgs[0];
      if ((kind === "button" || kind === "hand") && !first) { h.status(`no image in assets/ui yet: import one (Assets › Import), then add the ${base}`); return null; }
      const plate = imgs.find((n) => /cta|button|btn|play/i.test(n)) ?? first;
      // a tutorial hand: an Image of the project's hand picture, tapping, hidden at the first touch and back after 3 s still
      const hand = imgs.find((n) => /hand|finger|tutorial|tap/i.test(n) && !/handle/i.test(n)); // (not a joystick's Handle_…)
      // in the middle of the screen (or of the chosen panel), both orientations
      const into = sel && holds(screenUi.data.elements[sel]?.make?.kind) ? sel : undefined;
      screenUi.data.elements[id] = {
        make: kind === "image" ? (first ? { kind, image: first, size: 160 } : { kind, box: [160, 160], fill: "#ffffff" }) : kind === "hand" ? { kind: "image", image: hand ?? first, size: 140 } : kind === "text" ? { kind, text: "New Text", size: 48 }
          : kind === "button" ? { kind, image: plate, text: "PLAY", size: 260, textSize: 44 }
          : kind === "slider" ? { kind, box: [360, 36], min: 0, max: 1, value: 0.5 }
          : kind === "toggle" ? { kind, text: "Sound", size: 40, on: true, toggleStyle: "switch" }
          : kind === "scroll" ? { kind, box: [420, 360], fill: "rgba(20,24,30,.72)", radius: 24, content: [420, 900], scrollDir: "vertical" }
          : kind === "input" ? { kind, box: [420, 80], placeholder: "Your name…", size: 34 }
          : kind === "dropdown" ? { kind, box: [420, 80], options: ["Easy", "Normal", "Hard"], value: 0, size: 34 }
          : kind === "rawimage" ? { kind, box: [256, 256], ...(h.renderTextures?.()[0] ? { texture: h.renderTextures!()[0] } : {}) }
          : { kind, box: [400, 240], fill: "rgba(20,24,30,.72)", radius: 24 },
        place: { ax: 0.5, ay: kind === "hand" ? 0.62 : 0.5 }, ...(into ? { parent: into } : {}),
        ...(kind === "hand" ? { anim: { in: { kind: "fade" as const, time: 0.25 }, loop: { kind: "tap" as const }, out: { kind: "fade" as const, time: 0.2 }, untilTouch: true, back: 3 } } : {}),
      };
      screenUi.make(id);
      h.changed(`${id} made`, false);
      select(id);
      if (kind === "hand" && !hand) h.status(`${id}: no hand picture in assets/ui (a name with hand, finger or tap): it shows ${first}; choose its Source Image`);
      return id;
    },
    copy: copyChosen, cut: cutChosen, paste: pasteClip, duplicate: duplicateChosen, remove: removeChosen,
    held: () => clip?.length ?? 0,
    relist() { if (!h.hasEndCard() && card) showCard(null); else drawList(); },
    setOn3D(id, path) {
      const e = screenUi.data.elements[id];
      if (!e) return "not a Canvas element";
      if (e.parent) return `${id} sits in ${e.parent}: set the panel on the object instead (it carries what sits in it)`;
      if (!e.make) return `${id} is the game's own (its code places it)`;
      if (e.follow?.node === path) return true;
      const was = !!e.follow;
      e.follow = { ...(e.follow ?? { up: 1.5 }), node: path };
      if (!was) for (const k of ["place", "portrait", "landscape"] as const) if (e[k]) { const q = e[k]!; delete q.ax; delete q.ay; delete q.dx; delete q.dy; delete q.stretch; }
      screenUi.apply(id); h.changed(`${id} set on ${path.split("/").pop()}`, false);
      this.select(id); drawList();
      return true;
    },
    refresh() {
      // the made elements as the data says now (an undo), the others placed again
      const before = [...screenUi.regs.keys()]; // (the data is already the new one: the elements still the old)
      for (const [id, r] of [...screenUi.regs]) if (r.made && !screenUi.data.elements[id]?.make) { r.el.remove(); screenUi.unregister(id); }
      screenUi.syncActive();
      screenUi.makeAll();
      screenUi.applyAll();
      for (const x of [...more]) if (!ids().includes(x)) more.delete(x); // (the others chosen: those still there)
      if (sel && !ids().includes(sel)) {
        // a rename undone or redone: the one name gone and the one come are the same element, kept chosen (Unity's way)
        const now = [...screenUi.regs.keys()], gone = before.filter((x) => !now.includes(x)), come = now.filter((x) => !before.includes(x));
        sel = gone.length === 1 && come.length === 1 ? come[0] : null;
      }
      drawList(); drawInspector();
    },
    probe: () => ({ sel, ids: ids(), shown: shownNow, boxes: [...boxes].filter(([, b]) => b.style.display !== "none").map(([id]) => id), side: sideNow(), place: sel && screenUi.data.elements[sel] ? placeOf(screenUi.data.elements[sel], sideNow()) : null }),
  };
  return api;
}
