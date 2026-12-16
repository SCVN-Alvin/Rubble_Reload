// Kit. Dev only: Unity's Rect Tool (T) for the edit mode's Scene view. The selection's bounds as a rectangle in the plane
// that faces the view (the world plane nearest to it: XY in the 2D mode, XZ looking down), with a handle at each corner
// and each side. A corner or side drags that edge and resizes the selection from the opposite one (Shift keeps the
// shape, Alt resizes from the middle); a drag inside the rectangle moves it in that plane. Each object is scaled along
// its own axis nearest to the plane's, and placed again by the same stretch, so a group stretches as one; one undo step
// per drag (the editor's own move start and end). A DOM layer over the canvas, under the panels, like the routes.
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Vector3, Matrix } from "@babylonjs/core/Maths/math.vector";
import { screenPoint } from "./vertexsnap";

export interface RectToolHost {
  scene: Scene; canvas: HTMLCanvasElement; camera(): Camera;
  /** on now: the Rect Tool in hand, the Scene view (not the Game view) */
  active(): boolean;
  /** what it resizes and moves: the selection's top objects */
  targets(): TransformNode[];
  /** a drag begins and ends: the editor's move recording (one undo step) */
  start(): void; end(): void;
  /** the move step while snapping (0: free) */
  snap(): number;
  /** a left press inside the rectangle may become its move (false: another tool holds the press, V's vertex snap or a
   * surface drag) */
  takes?(): boolean;
  /** a move begun by a press on the view ended here (the click Babylon makes of that press is not a click) */
  dragged?(x: number, y: number): void;
}

const AXES = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
const CSS = `.ed-rect { position: fixed; z-index: 4; pointer-events: none; overflow: visible; }
.ed-rect polygon { fill: rgba(90, 160, 255, .06); stroke: #7fb4ff; stroke-width: 1.5; pointer-events: none; }
.ed-rect circle { fill: #e8f1ff; stroke: #2f6fd1; stroke-width: 1.5; pointer-events: all; }
.ed-rect circle:hover, .ed-rect circle.on { fill: #ffcf5a; }`;

type Grip = { u: -1 | 0 | 1; v: -1 | 0 | 1 } | "body";
type Edges = { u0: number; u1: number; v0: number; v1: number };
/** below this a selection has no extent along an axis of the plane (an upright sprite or Text seen from above) */
const FLAT = 1e-4;
/** a scale past this (or not a number) is never written: the drag's step is dropped instead */
const MAX_SCALE = 1e4;

/** a grip's drag (da, db along u and v, snapped by `q`) as the stretch along u and v and the point that stays. An axis the
 * selection is flat along is not stretched (2026-11-30 (review): its width fell back to 1e-6, so a 0.3 m drag multiplied
 * the scale by 300,000 and saved it) */
export function stretch(R: Edges, g: { u: number; v: number }, da: number, db: number, o: { mid?: boolean; shift?: boolean; q?: (x: number) => number } = {}) {
  const q = o.q ?? ((x: number) => x), mid = !!o.mid, W = R.u1 - R.u0, H = R.v1 - R.v0;
  const u = W > FLAT ? g.u : 0, v = H > FLAT ? g.v : 0;
  // the dragged edges' new places (from the middle with Alt: the opposite edge goes the other way)
  let u0 = R.u0, u1 = R.u1, v0 = R.v0, v1 = R.v1;
  if (u > 0) { u1 = R.u1 + q(da); if (mid) u0 = R.u0 - q(da); } else if (u < 0) { u0 = R.u0 + q(da); if (mid) u1 = R.u1 - q(da); }
  if (v > 0) { v1 = R.v1 + q(db); if (mid) v0 = R.v0 - q(db); } else if (v < 0) { v0 = R.v0 + q(db); if (mid) v1 = R.v1 - q(db); }
  const MIN = 0.01;
  let su = u ? Math.max(MIN, u1 - u0) / W : 1, sv = v ? Math.max(MIN, v1 - v0) / H : 1;
  // Shift keeps the shape: a corner by the larger change, a side carries the other side with it
  if (o.shift && (u || v)) { const s = u && v ? (Math.abs(su - 1) > Math.abs(sv - 1) ? su : sv) : u ? su : sv; su = sv = s; }
  // the fixed point: the opposite edge, or the middle with Alt
  const fu = mid || !u ? (R.u0 + R.u1) / 2 : u > 0 ? R.u0 : R.u1, fv = mid || !v ? (R.v0 + R.v1) / 2 : v > 0 ? R.v0 : R.v1;
  return { su, sv, fu, fv };
}
/** a screen point inside the drawn rectangle (its four corners, in order; convex as a plane's rectangle drawn in view) */
export function inside(cs: readonly (readonly number[])[], x: number, y: number) {
  let sign = 0;
  for (let i = 0; i < cs.length; i++) {
    const [ax, ay] = cs[i], [bx, by] = cs[(i + 1) % cs.length], c = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (c === 0) continue;
    if (sign && Math.sign(c) !== sign) return false;
    sign = Math.sign(c);
  }
  return cs.length > 2 && sign !== 0;
}

export function rectTool(h: RectToolHost) {
  const css = document.createElement("style"); css.textContent = CSS; document.head.append(css);
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg"); svg.classList.add("ed-rect"); svg.style.display = "none";
  const body = document.createElementNS(NS, "polygon"); svg.append(body);
  const grips: { el: SVGCircleElement; g: Exclude<Grip, "body"> }[] = [];
  for (const u of [-1, 0, 1] as const) for (const v of [-1, 0, 1] as const) {
    if (!u && !v) continue;
    const el = document.createElementNS(NS, "circle"); el.setAttribute("r", u && v ? "5" : "4");
    el.style.cursor = u && v ? (u === v ? "nesw-resize" : "nwse-resize") : u ? "ew-resize" : "ns-resize";
    svg.append(el); grips.push({ el, g: { u, v } });
  }
  document.body.append(svg);

  // the plane facing the view: its normal the world axis nearest the view direction, u and v the other two, turned so u
  // runs to the right of the screen and v up it
  const plane = () => {
    const cam = h.camera(), f = cam.getDirection(Vector3.Forward()), r = cam.getDirection(Vector3.Right()), up = cam.getDirection(Vector3.Up());
    const k = [0, 1, 2].sort((a, b) => Math.abs(Vector3.Dot(AXES[b], f)) - Math.abs(Vector3.Dot(AXES[a], f)))[0];
    const rest = [0, 1, 2].filter((i) => i !== k);
    const iu = Math.abs(Vector3.Dot(AXES[rest[0]], r)) >= Math.abs(Vector3.Dot(AXES[rest[1]], r)) ? rest[0] : rest[1], iv = rest.find((i) => i !== iu)!;
    const u = AXES[iu].scale(Math.sign(Vector3.Dot(AXES[iu], r)) || 1), v = AXES[iv].scale(Math.sign(Vector3.Dot(AXES[iv], up)) || 1);
    return { n: AXES[k], u, v, iu, iv };
  };
  type Rect = { u0: number; u1: number; v0: number; v1: number; d: number };
  /** the targets' bounds in the plane (their meshes', or their places when they have none) */
  const bounds = (P: ReturnType<typeof plane>, ts: TransformNode[]): Rect | null => {
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, d = 0, n = 0;
    const take = (p: Vector3) => { const a = Vector3.Dot(p, P.u), b = Vector3.Dot(p, P.v); u0 = Math.min(u0, a); u1 = Math.max(u1, a); v0 = Math.min(v0, b); v1 = Math.max(v1, b); d += Vector3.Dot(p, P.n); n++; };
    for (const t of ts) {
      const ms = t.getChildMeshes(false).filter((m) => !m.name.startsWith("edit:") && m.isEnabled() && m.isVisible && m.getTotalVertices() > 0);
      if (!ms.length) { const p = t.getAbsolutePosition(); for (const s of [-0.5, 0.5]) take(p.add(P.u.scale(s)).add(P.v.scale(s))); continue; }
      for (const m of ms) { m.computeWorldMatrix(true); for (const c of m.getBoundingInfo().boundingBox.vectorsWorld) take(c); }
    }
    return n ? { u0, u1, v0, v1, d: d / n } : null;
  };
  const at = (P: ReturnType<typeof plane>, R: Rect, a: number, b: number) => P.n.scale(R.d).add(P.u.scale(a)).add(P.v.scale(b));
  /** the point of the plane (at depth d) under a screen point, in u, v */
  const onPlane = (P: ReturnType<typeof plane>, d: number, x: number, y: number) => {
    const cam = h.camera(), r = h.canvas.getBoundingClientRect();
    const ray = h.scene.createPickingRay(x - r.left, y - r.top, Matrix.Identity(), cam);
    const den = Vector3.Dot(ray.direction, P.n); if (Math.abs(den) < 1e-6) return null;
    const t = (d - Vector3.Dot(ray.origin, P.n)) / den;
    const p = ray.origin.add(ray.direction.scale(t));
    return { a: Vector3.Dot(p, P.u), b: Vector3.Dot(p, P.v) };
  };

  // a drag: the rectangle and every target as they were, the grip held
  let drag: { grip: Grip; P: ReturnType<typeof plane>; R: Rect; a0: number; b0: number;
    was: { t: TransformNode; pos: Vector3; scl: Vector3; ku: number; kv: number }[] } | null = null;
  /** an object's own axis (0 x, 1 y, 2 z) nearest to a world direction */
  const ownAxis = (t: TransformNode, dir: Vector3) => {
    const m = t.computeWorldMatrix(true), cols = [0, 1, 2].map((i) => Vector3.TransformNormal(AXES[i], m).normalize());
    return [0, 1, 2].sort((a, b) => Math.abs(Vector3.Dot(cols[b], dir)) - Math.abs(Vector3.Dot(cols[a], dir)))[0];
  };
  /** a drag from a screen point; `e`: the press on a grip (taken from the view), none for a move begun from the view */
  const begin = (grip: Grip, x: number, y: number, e?: PointerEvent) => {
    const ts = h.targets(); if (!ts.length) return false;
    const P = plane(), R = bounds(P, ts); if (!R) return false;
    const p = onPlane(P, R.d, x, y); if (!p) return false;
    if (e) { e.preventDefault(); e.stopPropagation(); (e.target as Element).setPointerCapture?.(e.pointerId); }
    drag = { grip, P, R, a0: p.a, b0: p.b, was: ts.map((t) => ({ t, pos: t.getAbsolutePosition().clone(), scl: t.scaling.clone(), ku: ownAxis(t, P.u), kv: ownAxis(t, P.v) })) };
    h.start();
    return true;
  };
  const moveTo = (e: PointerEvent) => {
    // a left press inside the rectangle becomes its move once it travels; until then it is the view's (a click selects)
    if (pending && !drag) {
      if (Math.hypot(e.clientX - pending.x, e.clientY - pending.y) < 3) return;
      const at = pending; pending = null;
      if (!begin("body", at.x, at.y)) return;
      fromView = true;
    }
    if (!drag) return;
    const { P, R } = drag, p = onPlane(P, R.d, e.clientX, e.clientY); if (!p) return;
    const step = h.snap(), q = (x: number) => (step ? Math.round(x / step) * step : x);
    let da = p.a - drag.a0, db = p.b - drag.b0;
    if (drag.grip === "body") {
      da = q(da); db = q(db);
      for (const w of drag.was) w.t.setAbsolutePosition(w.pos.add(P.u.scale(da)).add(P.v.scale(db)));
      return;
    }
    const { su, sv, fu, fv } = stretch(R, drag.grip, da, db, { mid: e.altKey, shift: e.shiftKey, q });
    for (const w of drag.was) {
      const a = Vector3.Dot(w.pos, P.u), b = Vector3.Dot(w.pos, P.v);
      const na = fu + (a - fu) * su, nb = fv + (b - fv) * sv;
      const s = w.scl.clone(); const arr = [s.x, s.y, s.z];
      arr[w.ku] = [w.scl.x, w.scl.y, w.scl.z][w.ku] * su;
      if (w.kv !== w.ku) arr[w.kv] = [w.scl.x, w.scl.y, w.scl.z][w.kv] * sv;
      // never a scale that is not a number or past all reason (the object stays at the drag's last good step)
      if (!arr.every((x) => Number.isFinite(x) && Math.abs(x) <= MAX_SCALE) || !Number.isFinite(na) || !Number.isFinite(nb)) continue;
      w.t.setAbsolutePosition(w.pos.add(P.u.scale(na - a)).add(P.v.scale(nb - b)));
      w.t.scaling.set(arr[0], arr[1], arr[2]);
    }
  };
  // 2026-11-30 (review): the rectangle's inside took every press over the view (a polygon taking the pointer), so the
  // wheel, the right drag, Alt's orbit and a click on another object inside the bounds never reached the Scene view, and
  // a right click opened the browser's menu. Now only the grips are on the layer; the inside is a hit test on the view's
  // own press: a left press there becomes the move once it travels 3 px, a press that does not travel stays the view's
  // click, and every other press, the wheel and the menu are the view's as they were. A grip passes them on the same way.
  let pending: { x: number; y: number } | null = null, fromView = false, corners: (readonly number[])[] = [];
  const finish = (e?: Event) => {
    pending = null;
    if (!drag) return;
    drag = null; for (const g of grips) g.el.classList.remove("on"); h.end();
    if (fromView && e instanceof PointerEvent) h.dragged?.(e.clientX, e.clientY);
    fromView = false;
  };
  h.canvas.addEventListener("pointerdown", (e) => {
    pending = null;
    if (e.button !== 0 || e.altKey || drag || !h.active() || svg.style.display === "none" || h.takes?.() === false) return;
    const r = h.canvas.getBoundingClientRect();
    if (inside(corners, e.clientX - r.left, e.clientY - r.top)) pending = { x: e.clientX, y: e.clientY };
  }, true);
  for (const g of grips) g.el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.altKey) { h.canvas.dispatchEvent(new PointerEvent("pointerdown", e)); e.preventDefault(); return; }
    g.el.classList.add("on"); begin(g.g, e.clientX, e.clientY, e);
  });
  svg.addEventListener("wheel", (e) => { e.preventDefault(); h.canvas.dispatchEvent(new WheelEvent("wheel", e)); }, { passive: false });
  svg.addEventListener("contextmenu", (e) => e.preventDefault());
  window.addEventListener("pointermove", moveTo, true);
  window.addEventListener("pointerup", finish, true);
  window.addEventListener("pointercancel", finish, true);
  window.addEventListener("blur", finish);

  const s = new Vector3();
  h.scene.onAfterRenderObservable.add(() => {
    const ts = h.active() ? h.targets() : [];
    if (!ts.length) { svg.style.display = "none"; corners = []; return; }
    const P = plane(), R = bounds(P, ts);
    if (!R) { svg.style.display = "none"; return; }
    const r = h.canvas.getBoundingClientRect(), cam = h.camera();
    Object.assign(svg.style, { display: "", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    const pt = (a: number, b: number) => { screenPoint(at(P, R, a, b), cam, h.canvas, s); return [s.x, s.y, s.z] as const; };
    const cs = [pt(R.u0, R.v0), pt(R.u1, R.v0), pt(R.u1, R.v1), pt(R.u0, R.v1)];
    if (cs.some((c) => c[2] <= 0)) { svg.style.display = "none"; return; }
    corners = cs;
    body.setAttribute("points", cs.map((c) => `${c[0]},${c[1]}`).join(" "));
    const mu = (R.u0 + R.u1) / 2, mv = (R.v0 + R.v1) / 2;
    for (const g of grips) {
      const [x, y] = pt(g.g.u < 0 ? R.u0 : g.g.u > 0 ? R.u1 : mu, g.g.v < 0 ? R.v0 : g.g.v > 0 ? R.v1 : mv);
      g.el.setAttribute("cx", String(x)); g.el.setAttribute("cy", String(y));
    }
  });
  return {
    /** a drag of the rectangle is running (the editor's own click and rectangle selection leave the press alone) */
    busy: () => !!drag,
    /** the rectangle as drawn now, in screen pixels (for checks): its corners and grips */
    probe: () => svg.style.display === "none" ? null : { body: body.getAttribute("points"), grips: grips.map((g) => ({ u: g.g.u, v: g.g.v, x: Number(g.el.getAttribute("cx")), y: Number(g.el.getAttribute("cy")) })) },
  };
}
