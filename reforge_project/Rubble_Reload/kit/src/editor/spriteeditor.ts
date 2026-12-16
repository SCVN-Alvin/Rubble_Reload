// Kit. Dev only: Unity's Sprite Editor for the edit mode, for a sprite drawn from one whole image (Unity's Single mode, the
// kit's only one): the image large on a checkerboard, its pivot (the blue ring) and its border (the green lines, used by
// the Sliced draw mode) dragged on it or typed, a pivot picked from Unity's nine places. What it changes is the sprite's,
// so by default every object drawn with this image follows (Unity keeps these on the sprite asset); "this object only"
// changes the selected ones. Drawn at once as it drags, one undo step a drag or a field. A floating window (floatwin.ts).
import { dockable } from "./floatwin";

export interface SpriteEditing {
  /** the image's name and where it loads from (none: the built-in Square) */
  image: string; url: string | null;
  /** the sprite's rect in pixels (what the quad shows: the whole image at this size) */
  w: number; h: number;
  /** its pivot and border in those pixels (the pivot from the bottom left; the border left, bottom, right, top) */
  pivot: [number, number]; border: [number, number, number, number];
  drawMode: string;
  /** the objects drawn with this image, and the selected ones among them */
  users: number; selected: number;
}
export interface SpriteEditorHost {
  current(): SpriteEditing | null;
  /** a change: the pivot and the border as shares of the rect (each object's own size takes them), `live` while dragging
   * or typing, `all`: every object drawn with this image */
  edit(c: { pivot?: [number, number]; border?: [number, number, number, number] }, live: boolean, all: boolean): void;
  cancel(): void;
}

const CSS = `
.pk-se { position: fixed; z-index: 32; display: none; flex-direction: column; font: 12px/1.4 system-ui, sans-serif; color: #e8ecef; background: rgba(22, 26, 30, .97); border: 1px solid #3d464f; border-radius: 6px; overflow: hidden; }
.pk-se.on { display: flex; }
.pk-se .hd { display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-bottom: 1px solid #2c333a; } .pk-se .hd b { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pk-se button, .pk-se select, .pk-se input { font: inherit; color: #e8ecef; background: #2a3138; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 6px; }
.pk-se input[type=number] { width: 56px; }
.pk-se .stage { flex: 1; position: relative; overflow: hidden; background: #15191d; min-height: 120px; }
.pk-se .pic { position: absolute; background-color: #cfd4d9; background-image: linear-gradient(45deg, #9aa1a8 25%, transparent 25%, transparent 75%, #9aa1a8 75%), linear-gradient(45deg, #9aa1a8 25%, transparent 25%, transparent 75%, #9aa1a8 75%); background-size: 16px 16px; background-position: 0 0, 8px 8px; }
.pk-se .pic img { position: absolute; inset: 0; width: 100%; height: 100%; image-rendering: pixelated; user-select: none; -webkit-user-drag: none; }
.pk-se svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.pk-se .edge { stroke: #7fb4ff; stroke-width: 1; fill: none; }
.pk-se .bline { stroke: #46d06a; stroke-width: 1.5; stroke-dasharray: 5 3; }
.pk-se .bgrab { stroke: transparent; stroke-width: 10; }
.pk-se .bgrab.v { cursor: ew-resize; } .pk-se .bgrab.h { cursor: ns-resize; }
.pk-se .pv { fill: none; stroke: #4aa3ff; stroke-width: 2; cursor: move; pointer-events: all; } .pk-se .pvdot { fill: #4aa3ff; pointer-events: none; }
.pk-se .ft { display: grid; grid-template-columns: auto 1fr; gap: 4px 8px; align-items: center; padding: 6px 10px; border-top: 1px solid #2c333a; }
.pk-se .ft .row { display: flex; gap: 4px; align-items: center; flex-wrap: wrap; }
.pk-se .ft .lab { color: #8a96a3; }
.pk-se .note { color: #6f7b86; font-size: 11px; grid-column: 1 / -1; }
`;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const x = document.createElement(tag); if (cls) x.className = cls; if (text) x.textContent = text; return x; };
const NS = "http://www.w3.org/2000/svg";
const sv = <K extends keyof SVGElementTagNameMap>(tag: K, cls = "") => { const x = document.createElementNS(NS, tag); if (cls) x.setAttribute("class", cls); return x; };
/** Unity's pivot places, as shares of the rect from the bottom left */
const PLACES: [string, [number, number]][] = [["Center", [0.5, 0.5]], ["Top Left", [0, 1]], ["Top", [0.5, 1]], ["Top Right", [1, 1]], ["Left", [0, 0.5]], ["Right", [1, 0.5]], ["Bottom Left", [0, 0]], ["Bottom", [0.5, 0]], ["Bottom Right", [1, 0]]];

export interface SpriteEditor { open(): void; toggle(on?: boolean): void; isOpen(): boolean; refresh(): void; probe(): unknown }

export function spriteEditor(h: SpriteEditorHost): SpriteEditor {
  if (!document.getElementById("pk-se-css")) { const s = el("style"); s.id = "pk-se-css"; s.textContent = CSS; document.head.append(s); }
  const box = el("div", "pk-se"), hd = el("div", "hd"), title = el("b", "", "Sprite Editor"), close = el("button", "", "✕");
  close.title = "close the Sprite Editor"; close.setAttribute("aria-label", "Close the Sprite Editor");
  hd.append(title, close);
  const stage = el("div", "stage"), pic = el("div", "pic"), img = el("img"), svg = sv("svg");
  img.alt = ""; img.draggable = false;
  pic.append(img, svg); stage.append(pic);
  const ft = el("div", "ft");
  box.append(hd, stage, ft);
  for (const t of ["pointerdown", "pointerup", "wheel", "keydown"]) box.addEventListener(t, (e) => e.stopPropagation());
  document.body.append(box);

  let open = false, cur: SpriteEditing | null = null, all = true;
  // the drawing: the rect's edge, the border's four lines (each with a wider invisible line to grab), the pivot ring
  const edge = sv("rect", "edge");
  const blines = [0, 1, 2, 3].map(() => sv("line", "bline")), bgrabs = [0, 1, 2, 3].map((i) => sv("line", `bgrab ${i % 2 ? "h" : "v"}`));
  const pv = sv("circle", "pv"), pvdot = sv("circle", "pvdot");
  pv.setAttribute("r", "7"); pvdot.setAttribute("r", "2");
  svg.append(edge, ...blines, ...bgrabs, pv, pvdot);
  /** the fit: the image's pixels to the stage's (k a pixel's size, ox / oy the rect's top left) */
  let fit = { k: 1, ox: 0, oy: 0 };
  const place = () => {
    if (!cur) return;
    const r = stage.getBoundingClientRect(), pad = 24, k = Math.max(0.01, Math.min((r.width - pad * 2) / cur.w, (r.height - pad * 2) / cur.h));
    fit = { k, ox: (r.width - cur.w * k) / 2, oy: (r.height - cur.h * k) / 2 };
    Object.assign(pic.style, { left: `${fit.ox}px`, top: `${fit.oy}px`, width: `${cur.w * k}px`, height: `${cur.h * k}px` });
    const W = cur.w * k, H = cur.h * k, X = (px: number) => px * k, Y = (py: number) => H - py * k;
    edge.setAttribute("x", "0"); edge.setAttribute("y", "0"); edge.setAttribute("width", String(W)); edge.setAttribute("height", String(H));
    const [l, b, rr, t] = cur.border;
    const lines: [number, number, number, number][] = [[X(l), 0, X(l), H], [0, Y(b), W, Y(b)], [X(cur.w - rr), 0, X(cur.w - rr), H], [0, Y(cur.h - t), W, Y(cur.h - t)]];
    lines.forEach((ln, i) => { for (const e of [blines[i], bgrabs[i]]) { e.setAttribute("x1", String(ln[0])); e.setAttribute("y1", String(ln[1])); e.setAttribute("x2", String(ln[2])); e.setAttribute("y2", String(ln[3])); } });
    for (const e of [pv, pvdot]) { e.setAttribute("cx", String(X(cur.pivot[0]))); e.setAttribute("cy", String(Y(cur.pivot[1]))); }
  };
  new ResizeObserver(() => place()).observe(stage);

  // fields under the picture: the pivot (a place or Custom, its pixels), the border, who follows
  const pivotSel = el("select"); pivotSel.setAttribute("aria-label", "Pivot");
  for (const [n] of PLACES) pivotSel.append(new Option(n, n)); pivotSel.append(new Option("Custom", "Custom"));
  const px = el("input"), py = el("input"), bf = [0, 1, 2, 3].map(() => el("input"));
  px.setAttribute("aria-label", "Pivot X (pixels)"); py.setAttribute("aria-label", "Pivot Y (pixels)");
  ["L", "B", "R", "T"].forEach((k, i) => { bf[i].setAttribute("aria-label", `Border ${["left", "bottom", "right", "top"][i]} (pixels)`); bf[i].placeholder = k; });
  for (const i of [px, py, ...bf]) { i.type = "number"; i.step = "1"; }
  for (const i of bf) i.min = "0";
  const scope = el("select"); scope.setAttribute("aria-label", "Who follows");
  const note = el("div", "note");
  const row = (...xs: HTMLElement[]) => { const r = el("div", "row"); r.append(...xs); return r; };
  ft.append(el("span", "lab", "Pivot"), row(pivotSel, el("span", "lab", "X"), px, el("span", "lab", "Y"), py),
    el("span", "lab", "Border"), row(...bf.flatMap((f, i) => [el("span", "lab", "LBRT"[i]), f])),
    el("span", "lab", "Apply to"), row(scope), note);

  const share = (p: [number, number]): [number, number] => [p[0] / cur!.w, p[1] / cur!.h];
  const shareB = (b: [number, number, number, number]): [number, number, number, number] => [b[0] / cur!.w, b[1] / cur!.h, b[2] / cur!.w, b[3] / cur!.h];
  const setPivot = (p: [number, number], live: boolean) => { if (!cur) return; cur.pivot = p; place(); fields(); h.edit({ pivot: share(p) }, live, all); };
  const setBorder = (b: [number, number, number, number], live: boolean) => { if (!cur) return; cur.border = b; place(); fields(); h.edit({ border: shareB(b) }, live, all); };
  const fields = () => {
    if (!cur) return;
    const f = share(cur.pivot), named = PLACES.find(([, q]) => Math.abs(q[0] - f[0]) < 1e-3 && Math.abs(q[1] - f[1]) < 1e-3);
    pivotSel.value = named ? named[0] : "Custom";
    if (document.activeElement !== px) px.value = String(+cur.pivot[0].toFixed(2));
    if (document.activeElement !== py) py.value = String(+cur.pivot[1].toFixed(2));
    bf.forEach((i, k) => { if (document.activeElement !== i) i.value = String(Math.round(cur!.border[k])); });
  };
  pivotSel.onchange = () => { const q = PLACES.find(([n]) => n === pivotSel.value)?.[1]; if (q && cur) setPivot([q[0] * cur.w, q[1] * cur.h], false); };
  const typed = (i: HTMLInputElement, live: boolean) => {
    if (!cur) return;
    const n = Number(i.value); if (i.value === "" || !Number.isFinite(n)) return;
    if (i === px || i === py) { const p: [number, number] = [...cur.pivot]; p[i === px ? 0 : 1] = n; setPivot(p, live); return; }
    const k = bf.indexOf(i), b: [number, number, number, number] = [...cur.border], span = k % 2 ? cur.h : cur.w;
    b[k] = Math.max(0, Math.min(span - b[(k + 2) % 4], Math.round(n))); setBorder(b, live);
  };
  for (const i of [px, py, ...bf]) {
    i.addEventListener("input", () => typed(i, true));
    i.onchange = () => typed(i, false);
    i.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); h.cancel(); refresh(); i.blur(); } });
  }
  scope.onchange = () => { all = scope.value === "all"; };

  // the drags: the pivot ring anywhere on (or off) the image, a border line along its axis inside the image
  let drag: { what: "pivot" | number } | null = null;
  const toPx = (e: PointerEvent) => { const r = pic.getBoundingClientRect(); return [(e.clientX - r.left) / fit.k, cur!.h - (e.clientY - r.top) / fit.k] as const; };
  pv.addEventListener("pointerdown", (e) => { if (!cur) return; e.preventDefault(); pv.setPointerCapture(e.pointerId); drag = { what: "pivot" }; });
  bgrabs.forEach((g, i) => g.addEventListener("pointerdown", (e) => { if (!cur) return; e.preventDefault(); g.setPointerCapture(e.pointerId); drag = { what: i }; }));
  const onMove = (e: PointerEvent) => {
    if (!drag || !cur) return;
    const [x, y] = toPx(e);
    if (drag.what === "pivot") {
      // a pixel's step, and the nine places pull it in from 6 screen pixels (Unity's pivot snaps to them)
      let p: [number, number] = [Math.round(x * 2) / 2, Math.round(y * 2) / 2];
      for (const [, q] of PLACES) { const qx = q[0] * cur.w, qy = q[1] * cur.h; if (Math.hypot((qx - p[0]) * fit.k, (qy - p[1]) * fit.k) < 6) p = [qx, qy]; }
      setPivot(p, true); return;
    }
    const k = drag.what, b: [number, number, number, number] = [...cur.border];
    const v = k === 0 ? x : k === 1 ? y : k === 2 ? cur.w - x : cur.h - y, span = k % 2 ? cur.h : cur.w;
    b[k] = Math.max(0, Math.min(span - b[(k + 2) % 4], Math.round(v))); setBorder(b, true);
  };
  const onUp = () => { if (!drag || !cur) return; const was = drag.what; drag = null; if (was === "pivot") setPivot(cur.pivot, false); else setBorder(cur.border, false); };
  // (on the way down: the window stops its own presses and releases from reaching the editor below it, so a release
  // listened to on the way up never came, and the next drag still moved the pivot)
  window.addEventListener("pointermove", onMove, true);
  window.addEventListener("pointerup", onUp, true);

  const refresh = () => {
    if (!open) return;
    if (drag) return;
    cur = h.current();
    if (!cur) {
      title.textContent = "Sprite Editor"; stage.style.visibility = "hidden"; ft.style.visibility = "hidden";
      note.textContent = ""; box.title = ""; ft.style.visibility = "hidden";
      stage.dataset.empty = "select an object with a Sprite Renderer";
      return;
    }
    stage.style.visibility = ""; ft.style.visibility = "";
    title.textContent = `Sprite Editor · ${cur.image}`;
    if (img.dataset.src !== (cur.url ?? "")) { img.dataset.src = cur.url ?? ""; if (cur.url) img.src = cur.url; else img.removeAttribute("src"); }
    img.style.display = cur.url ? "" : "none";
    scope.replaceChildren(new Option(`Every object drawn with ${cur.image} (${cur.users})`, "all"), new Option(`The selected object${cur.selected > 1 ? `s (${cur.selected})` : ""} only`, "one"));
    scope.value = all ? "all" : "one";
    note.textContent = `${Math.round(cur.w)} × ${Math.round(cur.h)} px. The border is the Sliced draw mode's (the corners kept, the middle stretched)${cur.drawMode === "sliced" ? "" : `; this sprite draws ${cur.drawMode || "Simple"}, so it shows once its Draw Mode is Sliced`}. ⌘Z undoes a change.`;
    place(); fields();
  };

  const win = dockable({ id: "sprite-editor", label: "Sprite Editor", box, handle: hd, dock: () => null,
    defaults: () => ({ x: Math.max(8, innerWidth - 820), y: 80, w: 460, h: Math.min(520, innerHeight - 120) }), onClose: () => api.toggle(false) });
  const api: SpriteEditor = {
    open: () => api.toggle(true),
    toggle(on = !open) { const was = open; open = on; box.classList.toggle("on", on); if (on && !was) { win.show(); refresh(); } else if (!on && was) win.hide(); },
    isOpen: () => open,
    refresh,
    probe: () => (open && cur ? { image: cur.image, w: cur.w, h: cur.h, pivot: [...cur.pivot], border: [...cur.border], all, pivotAt: [Number(pv.getAttribute("cx")), Number(pv.getAttribute("cy"))], fit: { ...fit } } : null),
  };
  close.onclick = () => api.toggle(false);
  return api;
}
