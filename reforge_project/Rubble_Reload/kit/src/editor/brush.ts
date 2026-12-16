// Kit. Dev only: the Brush (Unity's Prefab Brush / Polybrush's scatter): copies of scene objects painted onto what is under
// the pointer in the Scene view. Its palette is one or more objects of the scene (each dab picks one of them at random); the
// copies go under "Paint into" (the first object's parent unless another is chosen, so rocks painted into Map/Rocks stay
// with the scenery the game merges), as far apart as Spacing, Amount per dab inside the Radius, each turned about the up
// axis and scaled at random within the ranges, upright or leaning with the surface. A left drag paints, Shift + drag
// erases the copies like the palette's under "Paint into" (never the palette's own objects); each stroke one undo step,
// kept for Save. [ and ] size the Radius, B turns painting on and off. The window floats or docks as the others do.
import { Quaternion, Vector3, Matrix } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { dockable, type DockApi } from "./floatwin";

export interface BrushSettings { radius: number; spacing: number; amount: number; turn: boolean; scaleMin: number; scaleMax: number; align: boolean; lift: number }
export const BRUSH_DEFAULTS: BrushSettings = { radius: 3, spacing: 1.5, amount: 3, turn: true, scaleMin: 0.9, scaleMax: 1.1, align: false, lift: 0 };

export interface BrushHost {
  scene: Scene; canvas: HTMLCanvasElement; helperLayer: number;
  camera(): Camera;
  /** why the view cannot be painted now (the Game view, the AI working), or null */
  blocked(): string | null;
  /** the selected objects (paths), the active one last */
  selection(): string[];
  /** why this object cannot be painted (a prefab instance, a character, an effect, nothing drawn), or null */
  sourceWhy(path: string): string | null;
  /** a note on what a copy leaves out (its colliders), or "" */
  sourceNote(path: string): string;
  exists(path: string): boolean;
  parentOf(path: string): string | null;
  /** the object's turn and size in the world (a copy keeps them, then gets its own random turn and size) */
  sourceTRS(path: string): { s: Vector3; q: Quaternion } | null;
  /** what is under the screen point: the first surface of the objects (the editor's, characters' and `skip`'s left out),
   * else the ground (y = 0) */
  surfaceAt(x: number, y: number, skip: Set<string>): { point: Vector3; normal: Vector3 } | null;
  /** straight down at (x, z) from height `from` */
  surfaceDown(x: number, z: number, from: number, skip: Set<string>): { point: Vector3; normal: Vector3 } | null;
  /** the objects under `parent` (its children; null: the top level) made of the same meshes as one of `palette`, the
   * palette's own left out: their paths and where they stand */
  painted(parent: string | null, palette: string[]): { path: string; at: Vector3 }[];
  /** a stroke: begun, then copies placed or objects taken away, then ended (one undo step, or none) */
  begin(erase: boolean): void;
  /** a copy of `source` under `parent` with this world matrix: its path, or null */
  place(source: string, parent: string | null, world: Matrix): string | null;
  remove(path: string): void;
  end(): number;
  status(msg: string): void;
  dock?(): DockApi | null;
}

export interface Brush { toggle(on?: boolean): void; isOpen(): boolean; painting(): boolean; setPainting(on: boolean): void;
  settings(): BrushSettings; set(s: Partial<BrushSettings>): void; palette(): string[]; setPalette(p: string[]): void; into(): string | null; setInto(p: string | null): void;
  /** a dab at a screen point as a drag makes it (for tests): paint or erase */
  dabAt(x: number, y: number, erase: boolean): number; onToggle?: (on: boolean) => void }

const CSS = `
.pk-brush { position: fixed; z-index: 14; display: none; flex-direction: column; background: #1b2025; border: 1px solid #3d464f; border-radius: 5px;
  box-shadow: 0 6px 18px rgba(0,0,0,.45); font: 12px system-ui, sans-serif; color: #e8ecef; overflow: hidden; }
.pk-brush.on { display: flex; }
.pk-brush .hd { display: flex; align-items: center; gap: 6px; padding: 5px 8px; border-bottom: 1px solid #2c333a; background: #20262c; }
.pk-brush .hd b { font-weight: 600; } .pk-brush .hd .sp { flex: 1; }
.pk-brush button { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 7px; cursor: pointer; }
.pk-brush button:hover:not(:disabled) { background: #36404a; } .pk-brush button:disabled { opacity: .45; cursor: default; }
.pk-brush button.paint.on { background: #d39a1c; border-color: #d39a1c; color: #111; font-weight: 600; } .pk-brush .x { background: none; border: 0; color: #8a96a3; }
.pk-brush .body { flex: 1; overflow: auto; padding: 6px 8px 8px; }
.pk-brush .sec { color: #c9a64a; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; margin: 8px 0 4px; }
.pk-brush .item { display: flex; align-items: center; gap: 6px; padding: 2px 6px; border-radius: 3px; background: #1f252b; margin-bottom: 2px; }
.pk-brush .item .nm { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .pk-brush .item .nt { color: #8a96a3; font-size: 11px; }
.pk-brush .item.bad .nm { color: #e0a050; }
.pk-brush .row { display: grid; grid-template-columns: 92px minmax(0, 1fr) 54px; gap: 6px; align-items: center; margin: 3px 0; }
.pk-brush .row input[type=range] { width: 100%; padding: 0; accent-color: #d39a1c; }
.pk-brush .row input[type=number] { font: inherit; color: inherit; background: #12161a; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 4px; width: 100%; box-sizing: border-box; }
.pk-brush .into { display: flex; gap: 4px; align-items: center; } .pk-brush .into span { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #c9d1d8; }
.pk-brush .hint { color: #6f7b86; font-size: 11px; margin-top: 8px; line-height: 1.45; }
.pk-brush .none { color: #8a96a3; padding: 4px 2px; }
`;

const KEY = "pk-brush", PAL = "pk-brush-palette";

export function editorBrush(h: BrushHost): Brush {
  if (!document.getElementById("pk-brush-css")) { const s = document.createElement("style"); s.id = "pk-brush-css"; s.textContent = CSS; document.head.append(s); }
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  let s: BrushSettings = { ...BRUSH_DEFAULTS };
  try { s = { ...s, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { /* the defaults */ }
  let palette: string[] = [], into: string | null = null, intoSet = false;
  try { const k = JSON.parse(localStorage.getItem(PAL) ?? "null"); if (k) { palette = (k.palette ?? []).filter((p: string) => h.exists(p)); into = k.into ?? null; intoSet = !!k.intoSet && (into === null || h.exists(into)); } } catch { /* empty */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(s)); localStorage.setItem(PAL, JSON.stringify({ palette, into, intoSet })); } catch { /* this page only */ } };
  let open = false, on = false;
  const usable = () => palette.filter((p) => h.exists(p) && !h.sourceWhy(p));
  const target = () => (intoSet ? into : usable().length ? h.parentOf(usable()[0]) : null);

  // ---- the window
  const box = el("div", "ed pk-brush"), hd = el("div", "hd"), body = el("div", "body");
  const paintBtn = el("button", "paint", "Paint"), x = el("button", "x", "✕");
  paintBtn.title = "B: paint on or off (a left drag in the Scene view paints, Shift + drag erases)";
  x.title = "close the Brush"; x.onclick = () => api.toggle(false);
  paintBtn.onclick = () => api.setPainting(!on);
  hd.append(el("b", "", "Brush"), el("span", "sp"), paintBtn, x);
  box.append(hd, body); document.body.append(box);
  for (const t of ["pointerdown", "wheel", "keydown"]) box.addEventListener(t, (e) => e.stopPropagation());
  const win = dockable({ id: "brush", label: "Brush", box, handle: hd, dock: () => h.dock?.() ?? null,
    defaults: () => ({ x: Math.max(8, innerWidth - 700), y: 90, w: 320, h: 470 }), onClose: () => api.toggle(false) });

  const slider = (label: string, k: keyof BrushSettings, min: number, max: number, step: number, title: string) => {
    const row = el("div", "row"), l = el("span", "", label), r = el("input") as HTMLInputElement, n = el("input") as HTMLInputElement;
    l.title = title; r.type = "range"; r.min = String(min); r.max = String(max); r.step = String(step); n.type = "number"; n.step = String(step);
    r.value = n.value = String(s[k]); r.className = `k-${k}`; n.className = `n-${k}`;
    const set = (v: number) => { if (!Number.isFinite(v)) return; (s[k] as number) = Math.round(v * 1000) / 1000; if (k === "scaleMin" && s.scaleMax < s.scaleMin) s.scaleMax = s.scaleMin; if (k === "scaleMax" && s.scaleMin > s.scaleMax) s.scaleMin = s.scaleMax; keep(); render(); };
    r.oninput = () => { (s[k] as number) = Number(r.value); n.value = r.value; keep(); ring(); };
    r.onchange = () => set(Number(r.value)); n.onchange = () => set(Number(n.value));
    row.append(l, r, n); return row;
  };
  const check = (label: string, k: "turn" | "align", title: string) => {
    const row = el("div", "row"), l = el("span", "", label), c = el("input") as HTMLInputElement;
    l.title = title; c.type = "checkbox"; c.checked = s[k]; c.style.justifySelf = "start"; c.className = `k-${k}`;
    c.onchange = () => { s[k] = c.checked; keep(); }; row.append(l, c, el("span")); return row;
  };
  function render() {
    body.textContent = "";
    paintBtn.classList.toggle("on", on); paintBtn.textContent = on ? "Painting" : "Paint";
    body.append(el("div", "sec", "Palette"));
    if (!palette.length) body.append(el("div", "none", "Select the objects to paint (a rock, a crate, a tree) and press Add Selected."));
    for (const p of palette) {
      const why = !h.exists(p) ? "not in the scene any more" : h.sourceWhy(p), note = why ? "" : h.sourceNote(p);
      const it = el("div", why ? "item bad" : "item"), nm = el("span", "nm", p.split("/").pop()!), rm = el("button", "x", "✕");
      nm.title = why ? `${p}: not painted: ${why}` : `${p}${note ? `: ${note}` : ""}`;
      rm.title = "take it out of the palette (the object stays in the scene)"; rm.onclick = () => { palette = palette.filter((q) => q !== p); keep(); render(); };
      it.append(nm); if (why || note) it.append(el("span", "nt", why ? "not painted" : note)); it.append(rm); body.append(it);
    }
    const add = el("button", "add", "Add Selected"), sel = h.selection().filter((p) => !palette.includes(p));
    add.disabled = !sel.length; add.title = sel.length ? `add ${sel.map((p) => p.split("/").pop()).join(", ")}` : "select one or more objects in the scene first";
    add.onclick = () => { palette = [...palette, ...h.selection().filter((p) => !palette.includes(p))]; keep(); render(); };
    body.append(add);
    body.append(el("div", "sec", "Paint into"));
    const t = target(), ib = el("div", "into"), name = el("span", "", t ?? "(the scene's top level)"), use = el("button", "use", "Use Selected"), back = el("button", "", "Its Parent");
    name.title = intoSet ? "the copies go under this object" : "the copies go beside the palette's first object (its parent): the game merges them with that scenery when it is static";
    const one = h.selection().length === 1 ? h.selection()[0] : null;
    use.disabled = !one; use.title = one ? `paint under ${one}` : "select the one object the copies go under";
    use.onclick = () => { into = one; intoSet = true; keep(); render(); };
    back.disabled = !intoSet; back.title = "back to the palette's first object's parent"; back.onclick = () => { intoSet = false; keep(); render(); };
    ib.append(name, use, back); body.append(ib);
    body.append(el("div", "sec", "Brush"));
    body.append(slider("Radius", "radius", 0.25, 20, 0.25, "the circle a dab fills ([ and ] while painting)"),
      slider("Spacing", "spacing", 0.1, 10, 0.1, "the least distance between two copies (theirs and the ones there already)"),
      slider("Amount", "amount", 1, 20, 1, "how many copies a dab tries to place inside the circle"));
    body.append(el("div", "sec", "Each copy"));
    body.append(check("Random turn", "turn", "each copy turned about the up axis at random"),
      slider("Scale min", "scaleMin", 0.1, 3, 0.05, "the smallest size, × the object's own"), slider("Scale max", "scaleMax", 0.1, 3, 0.05, "the largest size, × the object's own"),
      check("Lean with surface", "align", "the copy's up follows the surface's slope (off: upright)"),
      slider("Lift", "lift", -2, 2, 0.05, "raised (or sunk, below 0) above the surface"));
    const n = palette.length ? h.painted(target(), usable()).length : 0;
    body.append(el("div", "hint", `${n} painted like these under ${t?.split("/").pop() ?? "the top level"}. Drag in the Scene view to paint, Shift + drag erases them; [ ] radius, B on / off; each stroke one ⌘Z, kept for Save. Each copy is drawn on its own in the game unless its place is static scenery the start call merges.`));
  }

  // ---- the ring under the pointer
  const ringMat = new StandardMaterial("edit:brushmat", h.scene); ringMat.disableLighting = true; ringMat.emissiveColor = new Color3(1, 0.76, 0.1);
  let ringMesh: Mesh | null = null;
  const ring = () => {
    if (!ringMesh) { ringMesh = CreateTorus("edit:brush", { diameter: 2, thickness: 0.04, tessellation: 64 }, h.scene); ringMesh.material = ringMat; ringMesh.isPickable = false; ringMesh.layerMask = h.helperLayer; ringMesh.renderingGroupId = 1; ringMesh.setEnabled(false); }
    ringMesh.scaling.set(s.radius, s.radius, s.radius);
  };
  let erasing = false;
  const showRing = (x: number, y: number, shift: boolean) => {
    ring();
    if (!on || h.blocked()) { ringMesh!.setEnabled(false); return null; }
    const hit = h.surfaceAt(x, y, skipSet());
    if (!hit) { ringMesh!.setEnabled(false); return null; }
    ringMesh!.setEnabled(true); ringMesh!.position.copyFrom(hit.point).addInPlace(hit.normal.scale(0.03));
    const q = new Quaternion(); Quaternion.FromUnitVectorsToRef(Vector3.Up(), hit.normal, q); ringMesh!.rotationQuaternion = q;
    ringMat.emissiveColor = shift || erasing ? new Color3(1, 0.35, 0.3) : new Color3(1, 0.76, 0.1);
    return hit;
  };
  // what the surface picks leave out: the copies under "Paint into" (no copy on a copy) and the palette's objects
  const skipSet = () => new Set([...h.painted(target(), usable()).map((x) => x.path), ...usable()]);

  // ---- a dab: copies placed inside the circle, spaced; or the copies inside it taken away
  const dab = (x: number, y: number, erase: boolean): number => {
    const skip = skipSet(), c = h.surfaceAt(x, y, skip); if (!c) return 0;
    const into = target(), list = usable();
    if (erase) {
      let n = 0;
      for (const p of h.painted(into, list)) if (Math.hypot(p.at.x - c.point.x, p.at.z - c.point.z) <= s.radius) { h.remove(p.path); n++; }
      return n;
    }
    if (!list.length) return 0;
    const have = h.painted(into, list).map((p) => p.at);
    let n = 0;
    for (let i = 0; i < s.amount; i++) {
      // a point in the circle (even over its area), then straight down onto the surface there
      for (let tries = 0; tries < 6; tries++) {
        const a = Math.random() * Math.PI * 2, r = s.radius * Math.sqrt(Math.random()), px = c.point.x + Math.cos(a) * r, pz = c.point.z + Math.sin(a) * r;
        if (have.some((q) => Math.hypot(q.x - px, q.z - pz) < s.spacing)) continue;
        const g = h.surfaceDown(px, pz, c.point.y + s.radius * 2 + 10, skip); if (!g) continue;
        const src = list[Math.floor(Math.random() * list.length)];
        const m = copyMatrix(src, g.point, g.normal); if (!m) continue;
        if (h.place(src, into, m)) { have.push(g.point.clone()); n++; }
        break;
      }
    }
    return n;
  };
  /** the copy's world matrix: the source's own turn and size, then a random turn about the up axis and a random size,
   * leaning with the surface when asked, standing on the point (its pivot there, as the source's on its ground) */
  const srcWorld = new Map<string, { s: Vector3; q: Quaternion }>();
  const copyMatrix = (src: string, at: Vector3, normal: Vector3): Matrix | null => {
    const w = srcWorld.get(src); if (!w) return null;
    const k = s.scaleMin + Math.random() * Math.max(0, s.scaleMax - s.scaleMin);
    const yaw = s.turn ? Quaternion.RotationAxis(Vector3.Up(), Math.random() * Math.PI * 2) : Quaternion.Identity();
    const lean = Quaternion.Identity(); if (s.align) Quaternion.FromUnitVectorsToRef(Vector3.Up(), normal, lean);
    const q = lean.multiply(yaw.multiply(w.q)); // Babylon: a.multiply(b) turns by b first, then a
    const up = s.align ? normal : Vector3.Up();
    return Matrix.Compose(w.s.scale(k), q, at.add(up.scale(s.lift)));
  };

  // ---- the stroke: a left drag in the Scene view while painting (Shift: erase)
  let stroke: { erase: boolean; last: { x: number; y: number } | null; n: number } | null = null;
  const space = () => Math.max(6, (s.spacing / Math.max(0.25, s.radius)) * 40); // pixels between dabs along the drag
  h.canvas.addEventListener("pointerdown", (e) => {
    if (!on || e.button !== 0 || e.altKey) return;
    const why = h.blocked(); if (why) { h.status(`Brush: ${why}`); return; }
    const list = usable();
    if (!e.shiftKey && !list.length) { h.status(palette.length ? "Brush: nothing in the palette can be painted (see why on its rows)" : "Brush: add objects to the palette first (select them, Add Selected)"); e.stopImmediatePropagation(); return; }
    srcWorld.clear(); for (const p of list) { const w = h.sourceTRS(p); if (w) srcWorld.set(p, w); }
    erasing = e.shiftKey; stroke = { erase: e.shiftKey, last: null, n: 0 };
    h.begin(e.shiftKey);
    h.canvas.setPointerCapture(e.pointerId);
    e.stopImmediatePropagation(); e.preventDefault();
    stroke.n += dab(e.clientX, e.clientY, stroke.erase); stroke.last = { x: e.clientX, y: e.clientY };
    showRing(e.clientX, e.clientY, e.shiftKey);
  }, { capture: true });
  window.addEventListener("pointermove", (e) => {
    if (!on) return;
    if (e.target !== h.canvas && !stroke) { if (ringMesh) ringMesh.setEnabled(false); return; }
    showRing(e.clientX, e.clientY, e.shiftKey);
    if (!stroke || !stroke.last) return;
    if (Math.hypot(e.clientX - stroke.last.x, e.clientY - stroke.last.y) < space()) return;
    stroke.n += dab(e.clientX, e.clientY, stroke.erase); stroke.last = { x: e.clientX, y: e.clientY };
  });
  window.addEventListener("pointerup", () => {
    if (!stroke) return;
    const st = stroke; stroke = null; erasing = false;
    const n = h.end();
    h.status(n ? `Brush: ${n} ${st.erase ? "taken away" : "painted"} (not saved; ⌘Z takes the stroke back)` : st.erase ? "Brush: nothing like the palette's objects there to take away" : "Brush: nothing painted (the spot is full: lower Spacing, or move on)");
    render();
  });
  window.addEventListener("keydown", (e) => {
    if ((e.target as Element | null)?.closest?.("input, textarea, select") || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === "KeyB" && !e.shiftKey) { e.preventDefault(); if (!open) api.toggle(true); api.setPainting(!on); return; }
    if (!on) return;
    if (e.key === "[" || e.key === "]") { e.preventDefault(); s.radius = Math.max(0.25, Math.min(20, Math.round((s.radius * (e.key === "]" ? 1.25 : 0.8)) * 4) / 4)); keep(); ring(); render(); h.status(`Brush radius ${s.radius}`); }
    if (e.key === "Escape") api.setPainting(false);
  });

  const api: Brush = {
    toggle(v = !open) {
      open = v; box.classList.toggle("on", v);
      if (v) { win.show(); render(); } else { win.hide(); api.setPainting(false); }
      api.onToggle?.(v);
    },
    isOpen: () => open,
    painting: () => on,
    setPainting(v) {
      on = v; if (!v && ringMesh) ringMesh.setEnabled(false);
      h.canvas.style.cursor = v ? "crosshair" : "";
      if (open) render();
      h.status(v ? "Brush: drag in the Scene view to paint, Shift + drag to erase; B or Esc stops" : "Brush: off");
    },
    settings: () => ({ ...s }),
    set(v) { s = { ...s, ...v }; keep(); render(); },
    palette: () => [...palette],
    setPalette(p) { palette = [...p]; keep(); render(); },
    into: () => target(),
    setInto(p) { into = p; intoSet = true; keep(); render(); },
    dabAt(x, y, erase) {
      const list = usable(); srcWorld.clear(); for (const p of list) { const w = h.sourceTRS(p); if (w) srcWorld.set(p, w); }
      h.begin(erase); dab(x, y, erase); const n = h.end(); render(); return n;
    },
  };
  return api;
}
