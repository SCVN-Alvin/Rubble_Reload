// screenhandle.ts — Unity's screen-space handle on the move gizmo: the small square at the gizmo's centre drags the
// selection in the plane facing the camera (whatever the view), as Unity's does. Babylon's position gizmo has none: the
// square is drawn in the gizmos' utility layer (turned to the camera, sized with the gizmo), and a press inside it is
// taken here, before Babylon sees it (its plane squares sit close by and would take it), then dragged on the camera's
// plane through the handle. Its drag is the editor's (one undo step, the group pivot, snapping to 0.5 u like the arrows).
// Dev only (src/editor).
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { UtilityLayerRenderer } from "@babylonjs/core/Rendering/utilityLayerRenderer";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Viewport } from "@babylonjs/core/Maths/math.viewport";

/** the square's side in the gizmo's own units (an arrow is ~0.11 long; Babylon's plane squares ~0.028 here) */
const SIDE = 0.026;
const IDLE = new Color3(0.85, 0.85, 0.85), HOT = new Color3(1, 0.82, 0.25);

export interface ScreenHandleHost {
  scene: Scene; canvas: HTMLCanvasElement; layer: UtilityLayerRenderer; camera(): Camera;
  /** what the move gizmo is on now (the object, or the group pivot), null when it shows none */
  target(): TransformNode | null;
  /** the position gizmo's root (placed and scaled with it each frame), for the square's size */
  gizmoRoot(): TransformNode | null;
  snap(): number;
  start(): void; moved(): void; end(): void;
}

export function screenHandle(h: ScreenHandleHost) {
  const us = h.layer.utilityLayerScene, engine = h.scene.getEngine();
  const square = MeshBuilder.CreatePlane("edit:screen-handle", { size: 1 }, us);
  square.billboardMode = Mesh.BILLBOARDMODE_ALL; square.isPickable = false;
  const mat = new StandardMaterial("edit:screen-handle", us);
  mat.disableLighting = true; mat.emissiveColor = IDLE; mat.alpha = 0.55; mat.backFaceCulling = false;
  square.material = mat;
  square.isVisible = false;

  // the camera's part of the canvas in render pixels from the top left (a viewport counts from the bottom: the Game view's
  // phone frame is one), the pointer in it, a world point in it, the world ray under the pointer
  const area = () => { const w = engine.getRenderWidth(), hh = engine.getRenderHeight(), v = h.camera().viewport; return { x: v.x * w, y: (1 - v.y - v.height) * hh, w: v.width * w, h: v.height * hh }; };
  const px = (e: PointerEvent) => { const r = h.canvas.getBoundingClientRect(), a = area(); return { x: (e.clientX - r.left) * engine.getRenderWidth() / r.width - a.x, y: (e.clientY - r.top) * engine.getRenderHeight() / r.height - a.y }; };
  const toScreen = (p: Vector3) => { const cam = h.camera(), a = area(); return Vector3.Project(p, Matrix.Identity(), cam.getViewMatrix().multiply(cam.getProjectionMatrix()), new Viewport(0, 0, a.w, a.h)); };
  /** the pointer over the square: its centre and an edge on the screen, the square being turned to the camera */
  const inside = (e: PointerEvent) => {
    if (!square.isVisible) return false;
    const c = toScreen(square.position), half = h.camera().getDirection(Vector3.Right()).scale(square.scaling.x / 2);
    const k = toScreen(square.position.add(half)), r = Math.max(4, Math.hypot(k.x - c.x, k.y - c.y)), p = px(e);
    return Math.abs(p.x - c.x) <= r && Math.abs(p.y - c.y) <= r;
  };
  /** where the pointer's ray meets the plane facing the camera through `at` */
  const onPlane = (e: PointerEvent, at: Vector3): Vector3 | null => {
    const cam = h.camera(), p = px(e), { w, h: hh } = area();
    const a = Vector3.Unproject(new Vector3(p.x, p.y, 0), w, hh, Matrix.Identity(), cam.getViewMatrix(), cam.getProjectionMatrix());
    const b = Vector3.Unproject(new Vector3(p.x, p.y, 1), w, hh, Matrix.Identity(), cam.getViewMatrix(), cam.getProjectionMatrix());
    const dir = b.subtract(a), n = cam.getDirection(Vector3.Forward()), d = Vector3.Dot(dir, n);
    if (Math.abs(d) < 1e-6) return null;
    return a.add(dir.scale(Vector3.Dot(at.subtract(a), n) / d));
  };

  let hovered = false, drag: { id: number; on: TransformNode; from: Vector3; grab: Vector3 } | null = null;
  const paint = () => { mat.emissiveColor = hovered || drag ? HOT : IDLE; };
  // capturing listeners on the canvas run before Babylon's own: a press inside the square is this handle's
  h.canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.altKey || !inside(e)) return;
    const on = h.target(), grab = on && onPlane(e, on.getAbsolutePosition());
    if (!on || !grab) return;
    e.preventDefault(); e.stopImmediatePropagation();
    h.canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, on, from: on.getAbsolutePosition().clone(), grab };
    paint(); h.start();
  }, { capture: true });
  h.canvas.addEventListener("pointermove", (e) => {
    if (!drag) { const was = hovered; hovered = inside(e); if (hovered !== was) paint(); return; }
    if (e.pointerId !== drag.id) return;
    e.stopImmediatePropagation();
    const at = onPlane(e, drag.from); if (!at) return;
    const total = at.subtract(drag.grab), s = h.snap();
    const d = s ? new Vector3(Math.round(total.x / s) * s, Math.round(total.y / s) * s, Math.round(total.z / s) * s) : total;
    drag.on.setAbsolutePosition(drag.from.add(d)); drag.on.computeWorldMatrix(true);
    h.moved();
  }, { capture: true });
  const release = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    e.stopImmediatePropagation();
    drag = null; paint(); h.end();
  };
  h.canvas.addEventListener("pointerup", release, { capture: true });
  h.canvas.addEventListener("pointercancel", release, { capture: true });

  h.scene.onBeforeRenderObservable.add(() => {
    const t = drag?.on ?? h.target(), root = h.gizmoRoot();
    square.isVisible = !!t && !!root;
    if (!square.isVisible || !t || !root) { if (hovered) { hovered = false; paint(); } return; }
    square.position.copyFrom(t.getAbsolutePosition());
    square.scaling.setAll(SIDE * root.absoluteScaling.x);
  });
  return { hovered: () => hovered || !!drag, shown: () => square.isVisible };
}
