// surfacedrag.ts — Unity's surface snapping (Tyler, 2026-11-17: "kéo object đặt lên mặt vật khác"): hold Shift and ⌘
// (Ctrl off a Mac), then drag in the view — the selection follows the mouse over whatever is under it and sits on that
// surface, its underside on the point the mouse is over. Several objects selected: they keep their arrangement and the
// whole group sits down together. Only the position changes; the gizmos are hidden while the keys are held, and a click
// does not change the selection. One drag is one undo step (the host records it). Dev only (src/editor).
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { screenPoint } from "./vertexsnap";

export interface SurfaceDragHost {
  scene: Scene;
  canvas: HTMLCanvasElement;
  camera(): Camera;
  /** the selected object's node (the active one), or null when nothing is selected */
  selection(): TransformNode | null;
  /** what is grabbed and moves (several selected: the selection's objects that move themselves); default: that node alone */
  group?(): TransformNode[];
  /** the keys went down (true) or up: hide the gizmos, or bring them back */
  holding(on: boolean): void;
  start(): void;
  moved(): void;
  end(): void;
  status(text: string): void;
  /** the name to say in the status line for a node (the host's short form) */
  name?(t: TransformNode): string;
  /** the object a mesh belongs to, by the name to say — null leaves that mesh out of the surfaces (a sprite, an FX
   * quad or a billboard is not something to stand on) */
  target?(m: AbstractMesh): string | null;
  /** the Basic editor: no keys to hold — a drag of what is already selected slides it over the scene (basic.ts) */
  always?(): boolean;
  /** with `always`, what a press at that point takes hold of: the node to drag, or null to leave the press to the camera
   * (so a press on anything but the selection still turns the view) */
  grab?(x: number, y: number): TransformNode | null;
  /** the grid the drag lands on (0: none) — Snap's step, so a scene built this way lines up by itself */
  snap?(): number;
  /** a gizmo is dragging: the press was its, not ours. Asked when the press first moves, because the engine sees a press
   * after this does (these listeners are the window's, in the capture phase). */
  busy?(): boolean;
}

export function surfaceDrag(h: SurfaceDragHost) {
  const usable = (m: AbstractMesh) => m.isEnabled() && m.isVisible && m.getTotalVertices() > 0 && !m.name.startsWith("edit:") && !m.name.endsWith(":outline");
  const isMesh = (t: TransformNode): t is AbstractMesh => "getTotalVertices" in t;
  const meshesOf = (t: TransformNode) => t.getChildMeshes(false).filter(usable).concat(isMesh(t) && usable(t) ? [t] : []);
  const group = () => { const t = h.selection(); return h.group?.() ?? (t ? [t] : []); };
  const own = () => group().flatMap(meshesOf);

  /** the group's world box: where its underside and its middle are now */
  const bounds = (meshes: AbstractMesh[]) => {
    const min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const m of meshes) {
      m.computeWorldMatrix(true);
      const b = m.getBoundingInfo().boundingBox;
      min.minimizeInPlace(b.minimumWorld); max.maximizeInPlace(b.maximumWorld);
    }
    return Number.isFinite(min.x) ? { min, max } : null;
  };

  // the mark under the mouse: where the selection will stand
  const dot = document.createElement("div");
  dot.className = "ed ed-sdrag";
  Object.assign(dot.style, { position: "fixed", width: "14px", height: "14px", margin: "-8px 0 0 -8px", border: "2px solid #5ee07a", borderRadius: "50%", pointerEvents: "none", display: "none", zIndex: "13" });
  document.body.append(dot);
  const s = new Vector3();
  const place = (w: Vector3 | null) => {
    if (!w) { dot.style.display = "none"; return; }
    screenPoint(w, h.camera(), h.canvas, s);
    const r = h.canvas.getBoundingClientRect();
    Object.assign(dot.style, { display: s.z > 0 ? "" : "none", left: `${r.left + s.x}px`, top: `${r.top + s.y}px` });
  };

  let held = false, dragging = false, buttonDown = false, onto = "";
  // `always`: the press waits to see a real move before it drags anything, so a click still only selects
  let auto = false, pending: { x: number; y: number } | null = null;
  let hit: Vector3 | null = null;
  let mouse: [number, number] = [0, 0];

  /** the surface under the mouse, the selection itself left out */
  const under = () => {
    const mine = new Set(own());
    const ok = (m: AbstractMesh) => usable(m) && m.isPickable && !mine.has(m) && (!h.target || h.target(m) !== null);
    const p = h.scene.pick(mouse[0], mouse[1], ok, false, h.camera());
    if (!p?.hit || !p.pickedPoint) return null;
    onto = (p.pickedMesh && h.target?.(p.pickedMesh)) || p.pickedMesh?.name?.split("/").pop() || "";
    return p.pickedPoint.clone();
  };

  const follow = () => {
    const meshes = own(), box = bounds(meshes);
    hit = under();
    if (!hit || !box) return; // nothing under the mouse: the selection stays where it is
    const step = h.snap?.() ?? 0;
    if (step > 0) { hit.x = Math.round(hit.x / step) * step; hit.z = Math.round(hit.z / step) * step; }
    // its underside on the point, its middle over it
    const from = new Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2);
    const d = hit.subtract(from);
    for (const n of group()) {
      n.setAbsolutePosition(n.getAbsolutePosition().add(d));
      n.computeWorldMatrix(true);
      for (const m of n.getChildMeshes(false)) m.computeWorldMatrix(true);
    }
    h.moved();
  };

  h.scene.onAfterRenderObservable.add(() => { if (held) place(dragging ? hit : null); });

  const at = (e: PointerEvent): [number, number] => { const r = h.canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  // capture phase on the window: before Babylon (the gizmos, the selection, the camera) sees the left button
  window.addEventListener("pointerdown", (e) => {
    buttonDown = true;
    if (e.button !== 0 || e.target !== h.canvas) return;
    if (held) {
      if (!h.selection()) { h.status("Drag onto a surface: select an object first"); return; }
      e.stopPropagation(); e.preventDefault();
      mouse = at(e);
      dragging = true; h.canvas.setPointerCapture(e.pointerId);
      h.start();
      follow();
      return;
    }
    // no keys (the Basic editor): a press on the selection itself may become a drag — on anything else, and on a gizmo,
    // the press is not ours and the view turns as it always does
    if (!h.always?.() || !h.grab?.(...at(e))) return;
    pending = { x: e.clientX, y: e.clientY };
  }, true);
  window.addEventListener("pointermove", (e) => {
    // a press that has moved far enough to mean a drag and not a click: now it takes hold
    if (pending && !dragging) {
      if (Math.abs(e.clientX - pending.x) + Math.abs(e.clientY - pending.y) < 4) return;
      pending = null;
      if (!h.selection() || h.busy?.()) return; // a handle of the gizmo had the press: it is dragging it already
      auto = true; held = true; h.holding(true);
      e.stopPropagation(); e.preventDefault();
      mouse = at(e);
      dragging = true; try { h.canvas.setPointerCapture(e.pointerId); } catch { /* the press is the canvas's already */ }
      h.start();
      follow();
      return;
    }
    if (!held || e.target !== h.canvas) return;
    mouse = at(e);
    if (dragging) { e.stopPropagation(); follow(); }
  }, true);
  const finish = (e?: PointerEvent) => {
    if (!dragging) return;
    if (e) { e.stopPropagation(); if (h.canvas.hasPointerCapture(e.pointerId)) h.canvas.releasePointerCapture(e.pointerId); }
    dragging = false; hit = null; place(null);
    h.end();
    const t = h.selection();
    if (t) h.status(`${h.name?.(t) ?? t.name.split("/").pop()} put on ${onto || "the surface"}`);
    if (auto) { auto = false; held = false; h.holding(false); } // no keys are holding it: the drag is over with the press
  };
  window.addEventListener("pointerup", (e) => { buttonDown = false; pending = null; if (dragging && e.button === 0) finish(e); }, true);

  const combo = (e: KeyboardEvent) => e.shiftKey && (e.metaKey || e.ctrlKey);
  const release = () => { if (!held) return; finish(); held = false; place(null); h.holding(false); };
  window.addEventListener("keydown", (e) => {
    if (held || !combo(e) || buttonDown) return; // not in the middle of a gizmo drag (⌘ held is its own snap)
    if ((e.target as Element | null)?.closest?.("input, textarea, select")) return;
    held = true; h.holding(true);
    h.status(h.selection() ? "Drag onto a surface: drag in the view, the selection sits on whatever is under the mouse" : "Drag onto a surface: select an object first");
  });
  window.addEventListener("keyup", (e) => { if (auto) return; if (!e.shiftKey || !(e.metaKey || e.ctrlKey)) release(); });
  window.addEventListener("blur", release);
}
