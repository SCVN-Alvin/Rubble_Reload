// Kit. Dev only: a component's routes drawn in the Scene view (Unity's gizmo lines for a waypoint list). A field of kind
// "nodes" marked `path` (componentspec.ts: a customer's way in, a guide's targets in order, a line's points) is a route
// through those objects; while its object, or one of its points, is selected, the route shows as a line with a numbered
// dot at each point and an arrowhead toward the next. The dots are handles (Tyler, 2026-11-30: "các waypoint có vẻ chưa
// cho kéo đi"): a drag moves the point across the ground plane at its own height (Ctrl / ⌘ or the Snap button: on the
// move snap's steps), one undo step; a click selects the point's object (Shift / ⌘ adds it); a small + halfway along a
// leg makes a new point there, between the two. A Line Renderer's own points (its Shape) are handles the same way. A 2D
// canvas over the view, under the panels, clipped to the camera's viewport, like the particle outlines (fxoutline.ts).
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Vector3, Matrix } from "@babylonjs/core/Maths/math.vector";
import { screenPoint } from "./vertexsnap";

export interface RouteGizmo {
  /** the points in order (world positions) */
  points: Vector3[];
  /** each point's object (null: a point of the owner's own, a Line Renderer's Shape) */
  paths: (string | null)[];
  /** the field's label ("Way in"), written by the first point */
  label: string;
  /** a point selected now (its index), -1 when the owner is */
  active: number;
  /** whose route it is: the object, its component and field */
  owner: string; type: string; key: string;
  /** the last point joined back to the first (a Patrol's Loop): that leg drawn too, with its + (a point made last) */
  loop?: boolean;
  /** a route that cannot be changed here (a prefab's part): drawn, not handled */
  locked?: boolean;
}
export interface PathGizmoHost {
  scene: Scene; canvas: HTMLCanvasElement; camera(): Camera; routes(): RouteGizmo[];
  /** a point's object chosen (`add`: added to the selection) */
  pick(path: string, add: boolean): void;
  /** a point dragged: "start", then "move" with its new place, then "end" (one undo step) */
  drag(route: RouteGizmo, i: number, at: Vector3 | null, phase: "start" | "move" | "end"): void;
  /** a new point between point i − 1 and point i, at `at` */
  insert(route: RouteGizmo, i: number, at: Vector3): void;
  /** the drag's place on the move snap's steps when snapping is on (the Snap button, or Ctrl / ⌘ held) */
  snap(at: Vector3, held: boolean): Vector3;
}

const COLORS = ["#4fd1c5", "#f6ad55", "#b794f4", "#68d391"];
interface Hit { x: number; y: number; r: number; route: RouteGizmo; i: number; kind: "point" | "plus"; at: Vector3 }

export function pathGizmos(h: PathGizmoHost) {
  const c = document.createElement("canvas");
  Object.assign(c.style, { position: "fixed", pointerEvents: "none", zIndex: "4" });
  document.body.append(c);
  const g = c.getContext("2d")!;
  const s = new Vector3();
  let hits: Hit[] = [], hover: Hit | null = null, dragging: { hit: Hit; y: number; moved: boolean; sx: number; sy: number } | null = null;
  const same = (a: Hit | null, b: Hit | null) => !!a && !!b && a.kind === b.kind && a.i === b.i && a.route.owner === b.route.owner && a.route.key === b.route.key;
  h.scene.onAfterRenderObservable.add(() => {
    const r = h.canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    const w = Math.round(r.width * dpr), ht = Math.round(r.height * dpr);
    if (c.width !== w || c.height !== ht) { c.width = w; c.height = ht; }
    Object.assign(c.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    g.clearRect(0, 0, w, ht);
    const routes = h.routes();
    const next: Hit[] = [];
    if (!routes.length) { hits = next; return; }
    const cam = h.camera(), vp = cam.viewport;
    g.save();
    g.beginPath(); g.rect(vp.x * w, (1 - vp.y - vp.height) * ht, vp.width * w, vp.height * ht); g.clip();
    g.font = `600 ${11 * dpr}px Inter, system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
    routes.forEach((rt, k) => {
      const col = COLORS[k % COLORS.length];
      const pts = rt.points.map((p) => { screenPoint(p, cam, h.canvas, s); return { x: s.x * dpr, y: s.y * dpr, cx: s.x, cy: s.y, front: s.z > 0 }; });
      // the line: a dark edge under the colour, so it reads over grass, roads and shadows
      for (const [width, style] of [[5, "rgba(0,0,0,.55)"], [2.2, col]] as const) {
        g.lineWidth = width * dpr; g.strokeStyle = style; g.setLineDash(style === col ? [8 * dpr, 5 * dpr] : []);
        g.beginPath();
        pts.forEach((p, i) => { if (!p.front) return; if (i && pts[i - 1].front) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); });
        if (rt.loop && pts.length > 2 && pts[0].front && pts[pts.length - 1].front) g.lineTo(pts[0].x, pts[0].y);
        g.stroke();
      }
      g.setLineDash([]);
      // an arrowhead a third along each leg, toward the next point; a + halfway to make a point there
      // (a loop's last leg: from the last point back to the first; its + makes the new last point)
      const legs = pts.length > 2 && rt.loop ? pts.length + 1 : pts.length;
      for (let i = 1; i < legs; i++) {
        const closing = i === pts.length, a = pts[i - 1], b = closing ? pts[0] : pts[i]; if (!a.front || !b.front) continue;
        const ang = Math.atan2(b.y - a.y, b.x - a.x), L = 9 * dpr, ax = a.x + (b.x - a.x) / 3, ay = a.y + (b.y - a.y) / 3;
        g.fillStyle = col;
        g.beginPath(); g.moveTo(ax + Math.cos(ang) * L, ay + Math.sin(ang) * L);
        g.lineTo(ax + Math.cos(ang + 2.5) * L, ay + Math.sin(ang + 2.5) * L); g.lineTo(ax + Math.cos(ang - 2.5) * L, ay + Math.sin(ang - 2.5) * L);
        g.closePath(); g.fill();
        if (rt.locked || Math.hypot(b.x - a.x, b.y - a.y) < 40 * dpr) continue; // (a short leg: no room for a +)
        const plus: Hit = { x: (a.cx + b.cx) / 2, y: (a.cy + b.cy) / 2, r: 9, route: rt, i, kind: "plus", at: Vector3.Lerp(rt.points[i - 1], rt.points[closing ? 0 : i], 0.5) };
        const on = same(hover, plus), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, R = (on ? 7 : 6) * dpr;
        g.beginPath(); g.arc(mx, my, R, 0, Math.PI * 2); g.fillStyle = on ? "#fff" : "rgba(16,21,26,.9)"; g.fill();
        g.lineWidth = 1.5 * dpr; g.strokeStyle = col; g.stroke();
        g.strokeStyle = on ? "#111" : col; g.lineWidth = 1.6 * dpr; g.beginPath(); g.moveTo(mx - 3 * dpr, my); g.lineTo(mx + 3 * dpr, my); g.moveTo(mx, my - 3 * dpr); g.lineTo(mx, my + 3 * dpr); g.stroke();
        next.push(plus);
      }
      // a numbered dot at each point (the selected, hovered or dragged one larger, outlined white), the name by the first
      pts.forEach((p, i) => {
        if (!p.front) return;
        const dot: Hit = { x: p.cx, y: p.cy, r: 12, route: rt, i, kind: "point", at: rt.points[i] };
        const on = i === rt.active || same(hover, dot) || same(dragging?.hit ?? null, dot), R = (on ? 10 : 8) * dpr;
        g.beginPath(); g.arc(p.x, p.y, R, 0, Math.PI * 2); g.fillStyle = col; g.fill();
        g.lineWidth = (on ? 2.5 : 1.5) * dpr; g.strokeStyle = on ? "#fff" : "rgba(0,0,0,.7)"; g.stroke();
        g.fillStyle = "#111"; g.fillText(String(i + 1), p.x, p.y + 0.5 * dpr);
        if (!rt.locked) next.push(dot);
      });
      const first = pts.find((p) => p.front);
      if (first) {
        const text = rt.label, tw = g.measureText(text).width + 10 * dpr;
        g.fillStyle = "rgba(16,21,26,.85)"; g.fillRect(first.x + 12 * dpr, first.y - 20 * dpr, tw, 16 * dpr);
        g.fillStyle = col; g.textAlign = "left"; g.fillText(text, first.x + 17 * dpr, first.y - 12 * dpr); g.textAlign = "center";
      }
    });
    g.restore();
    hits = next;
  });

  // ---- the handles: the view's own presses, taken before the editor's (a press on a dot is not a selection or a gizmo's):
  // heard on the window's capture, ahead of every listener on the canvas (the selection's Move gizmo listens there too, and
  // a route's first point often stands on its owner's pivot, right under that gizmo)
  const local = (e: PointerEvent) => { const r = h.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  // (a point's dot over a + where they meet: the point wins)
  const hitAt = (x: number, y: number) => { let best: Hit | null = null, bd = Infinity; for (const t of hits) { const d = Math.hypot(t.x - x, t.y - y) - (t.kind === "point" ? 2 : 0); if (d <= t.r && d < bd) { best = t; bd = d; } } return best; };
  /** the cursor on the flat plane at height `at` (where the point is dragged); null when the view looks along it */
  const onPlane = (x: number, y: number, at: number): Vector3 | null => {
    // (CSS pixels from the canvas's corner, as Babylon's own pointer: it scales them to the render size itself)
    const ray = h.scene.createPickingRay(x, y, Matrix.Identity(), h.camera(), false);
    if (Math.abs(ray.direction.y) < 1e-4) return null;
    const t = (at - ray.origin.y) / ray.direction.y; if (t < 0) return null;
    return ray.origin.add(ray.direction.scale(t));
  };
  const mine = (e: Event) => e.target === h.canvas;
  addEventListener("pointerdown", (e) => {
    if (!mine(e) || e.button !== 0 || e.altKey) return;
    const p = local(e), t = hitAt(p.x, p.y); if (!t) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (t.kind === "plus") { h.insert(t.route, t.i, t.at.clone()); return; }
    dragging = { hit: t, y: t.at.y, moved: false, sx: p.x, sy: p.y };
    try { h.canvas.setPointerCapture?.(e.pointerId); } catch { /* a pointer the browser does not hold (a script's) */ }
  }, { capture: true });
  addEventListener("pointermove", (e) => {
    if (!dragging && !mine(e)) return;
    const p = local(e);
    if (!dragging) {
      const t = hitAt(p.x, p.y);
      if (!same(t, hover)) { hover = t; h.canvas.style.cursor = t ? (t.kind === "plus" ? "copy" : "grab") : ""; }
      return;
    }
    e.preventDefault(); e.stopImmediatePropagation();
    if (!dragging.moved && Math.hypot(p.x - dragging.sx, p.y - dragging.sy) < 3) return; // (a click so far, not a drag)
    const at = onPlane(p.x, p.y, dragging.y); if (!at) return;
    if (!dragging.moved) { dragging.moved = true; h.drag(dragging.hit.route, dragging.hit.i, null, "start"); h.canvas.style.cursor = "grabbing"; }
    h.drag(dragging.hit.route, dragging.hit.i, h.snap(at, e.ctrlKey || e.metaKey), "move");
  }, { capture: true });
  const up = (e: PointerEvent) => {
    if (!dragging) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const d = dragging; dragging = null; h.canvas.style.cursor = hover ? "grab" : "";
    if (d.moved) h.drag(d.hit.route, d.hit.i, null, "end");
    else { const path = d.hit.route.paths[d.hit.i]; if (path) h.pick(path, e.shiftKey || e.metaKey || e.ctrlKey); }
  };
  addEventListener("pointerup", up, { capture: true });
  addEventListener("pointercancel", up, { capture: true });
  /** dev / tests: the handles drawn now (canvas px) */
  return { handles: () => hits.map((t) => ({ x: t.x, y: t.y, kind: t.kind, owner: t.route.owner, key: t.route.key, i: t.i })), dragging: () => (dragging ? { key: dragging.hit.route.key, i: dragging.hit.i, moved: dragging.moved } : null) };
}
