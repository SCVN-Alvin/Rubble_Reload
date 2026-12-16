// vertexsnap.ts — Unity's vertex snapping: hold V, point at a vertex of the selection (the nearest one to the mouse is
// marked; several objects selected: of any of them), press and drag: the whole selection moves so that vertex sits
// exactly on the nearest vertex of the object under the mouse (marked too). Only the position changes; the gizmos are hidden while V is held, and the selection does not
// change on a click. One drag is one undo step (the host records it). Dev only (src/editor).
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";

export interface VertexSnapHost {
  scene: Scene;
  canvas: HTMLCanvasElement;
  camera(): Camera;
  /** the selected object's node (the active one), or null when nothing is selected */
  selection(): TransformNode | null;
  /** what is grabbed and moves (several selected: the selection's objects that move themselves); default: that node alone */
  group?(): TransformNode[];
  /** V went down (true) or up: hide the gizmos, or bring them back */
  holding(on: boolean): void;
  start(): void;
  moved(): void;
  end(): void;
  status(text: string): void;
}

/** how far around the mouse (CSS px) a target vertex is looked for: the vertex of a box's silhouette sits on its edge */
const REACH = 14;

/** a world point in CSS pixels of the canvas (x, y) and in front of the camera (z > 0), through the camera's viewport
 * (the Game view's phone frame draws the game camera on a part of the canvas: gameframe.ts) */
export function screenPoint(w: Vector3, cam: Camera, canvas: HTMLCanvasElement, out: Vector3): Vector3 {
  const t = cam.getTransformationMatrix().m, vp = cam.viewport;
  const x = w.x * t[0] + w.y * t[4] + w.z * t[8] + t[12], y = w.x * t[1] + w.y * t[5] + w.z * t[9] + t[13], q = w.x * t[3] + w.y * t[7] + w.z * t[11] + t[15];
  const cw = canvas.clientWidth, ch = canvas.clientHeight; // the viewport counts from the bottom left, in fractions
  return out.set((vp.x + (x / q + 1) / 2 * vp.width) * cw, (1 - vp.y - vp.height + (1 - y / q) / 2 * vp.height) * ch, q);
}

export function vertexSnap(h: VertexSnapHost) {
  const local = new Map<AbstractMesh, Float32Array>(); // each mesh's vertex positions (an instance reads its source's)
  const positions = (m: AbstractMesh) => {
    let p = local.get(m);
    if (!p) { const d = m.getVerticesData(VertexBuffer.PositionKind); p = d ? Float32Array.from(d) : new Float32Array(0); local.set(m, p); }
    return p;
  };
  const usable = (m: AbstractMesh) => m.isEnabled() && m.isVisible && m.getTotalVertices() > 0 && !m.name.startsWith("edit:") && !m.name.endsWith(":outline");
  const v = new Vector3(), s = new Vector3();
  const world = (m: AbstractMesh, i: number, out: Vector3) => { const p = positions(m); return Vector3.TransformCoordinatesFromFloatsToRef(p[i], p[i + 1], p[i + 2], m.getWorldMatrix(), out); };
  const screen = (w: Vector3, out: Vector3) => screenPoint(w, h.camera(), h.canvas, out);
  /** the vertex of these meshes nearest to (x, y) on screen, within `max` pixels */
  const nearest = (meshes: AbstractMesh[], x: number, y: number, max: number) => {
    let best: { mesh: AbstractMesh; i: number; d: number } | null = null;
    for (const m of meshes) {
      const n = positions(m).length;
      for (let i = 0; i < n; i += 3) {
        screen(world(m, i, v), s);
        if (s.z <= 0) continue;
        const d = Math.hypot(s.x - x, s.y - y);
        if (d <= max && (!best || d < best.d)) best = { mesh: m, i, d };
      }
    }
    return best;
  };

  // the two marks: the selection's vertex (orange) and the one it will sit on (green)
  const mark = (color: string) => {
    const e = document.createElement("div");
    e.className = "ed ed-vsnap";
    Object.assign(e.style, { position: "fixed", width: "10px", height: "10px", margin: "-6px 0 0 -6px", border: `2px solid ${color}`, borderRadius: "2px", pointerEvents: "none", zIndex: "5", display: "none", boxShadow: "0 0 0 1px rgba(0,0,0,.6)" });
    document.body.append(e);
    return e;
  };
  const srcMark = mark("#ffa040"), dstMark = mark("#5ee07a");
  const place = (e: HTMLElement, w: Vector3 | null) => {
    if (!w) { e.style.display = "none"; return; }
    screen(w, s);
    const r = h.canvas.getBoundingClientRect();
    Object.assign(e.style, { display: s.z > 0 ? "" : "none", left: `${r.left + s.x}px`, top: `${r.top + s.y}px` });
  };

  let held = false, dragging = false;
  let src: { mesh: AbstractMesh; i: number } | null = null; // the selection's vertex under the mouse (hover) or held (drag)
  let dst: Vector3 | null = null; // where it goes
  let mouse: [number, number] = [0, 0];
  const meshesOf = (t: TransformNode) => t.getChildMeshes(false).filter(usable).concat(isMesh(t) && usable(t) ? [t] : []);
  const group = () => { const t = h.selection(); return h.group?.() ?? (t ? [t] : []); };
  const own = () => group().flatMap(meshesOf); // a corner of any selected object can be grabbed, as in Unity
  const isMesh = (t: TransformNode): t is AbstractMesh => "getTotalVertices" in t;

  const hover = () => {
    const mine = own();
    const hit = mine.length ? nearest(mine, mouse[0], mouse[1], Infinity) : null;
    src = hit ? { mesh: hit.mesh, i: hit.i } : null;
  };
  /** the nearest vertex of the object under the mouse, the selection left out; when it has none near the mouse (the mouse
   * is just off a corner, over the ground), the objects just around the mouse */
  const target = () => {
    const mine = new Set(own());
    const ok = (m: AbstractMesh) => usable(m) && m.isPickable && !mine.has(m);
    const pickAt = (dx: number, dy: number) => h.scene.pick(mouse[0] + dx, mouse[1] + dy, ok, false, h.camera())?.pickedMesh ?? null;
    const under = pickAt(0, 0);
    let hit = under ? nearest([under], mouse[0], mouse[1], REACH * 2) : null;
    if (!hit) {
      const around = new Set<AbstractMesh>();
      for (const [dx, dy] of [[REACH, 0], [-REACH, 0], [0, REACH], [0, -REACH]]) { const m = pickAt(dx, dy); if (m && m !== under) around.add(m); }
      hit = nearest([...around], mouse[0], mouse[1], REACH * 2);
    }
    return hit ? world(hit.mesh, hit.i, new Vector3()) : null;
  };
  const follow = () => {
    const t = h.selection();
    if (!t || !src) return;
    dst = target();
    if (!dst) return; // nothing under the mouse to sit on: the selection stays where it is
    const d = dst.subtract(world(src.mesh, src.i, new Vector3()));
    for (const n of group()) {
      n.setAbsolutePosition(n.getAbsolutePosition().add(d));
      n.computeWorldMatrix(true);
      for (const m of n.getChildMeshes(false)) m.computeWorldMatrix(true);
    }
    h.moved();
  };
  // the marks follow the view every frame while V is held (the camera can fly meanwhile)
  h.scene.onAfterRenderObservable.add(() => {
    if (!held) return;
    place(srcMark, src ? world(src.mesh, src.i, new Vector3()) : null);
    place(dstMark, dragging ? dst : null);
  });

  const at = (e: PointerEvent): [number, number] => { const r = h.canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  // capture phase on the window: before Babylon (the gizmos, the selection, the camera) sees the left button
  window.addEventListener("pointerdown", (e) => {
    if (!held || e.button !== 0 || e.target !== h.canvas) return;
    e.stopPropagation(); e.preventDefault();
    mouse = at(e); hover();
    if (!src) { h.status(h.selection() ? "Vertex snap: this object has no mesh to snap" : "Vertex snap: select an object first"); return; }
    dragging = true; h.canvas.setPointerCapture(e.pointerId);
    h.start();
  }, true);
  window.addEventListener("pointermove", (e) => {
    if (!held || e.target !== h.canvas) return;
    mouse = at(e);
    if (dragging) { e.stopPropagation(); follow(); } else hover();
  }, true);
  const finish = (e?: PointerEvent) => {
    if (!dragging) return;
    if (e) { e.stopPropagation(); if (h.canvas.hasPointerCapture(e.pointerId)) h.canvas.releasePointerCapture(e.pointerId); }
    dragging = false; dst = null;
    h.end();
  };
  window.addEventListener("pointerup", (e) => { if (dragging && e.button === 0) finish(e); }, true);

  const release = () => { if (!held) return; finish(); held = false; src = null; place(srcMark, null); place(dstMark, null); h.holding(false); };
  window.addEventListener("keydown", (e) => {
    if (e.key.toLowerCase() !== "v" || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.target as Element | null)?.closest?.("input, textarea, select")) return;
    held = true; h.holding(true); hover();
    h.status(h.selection() ? "Vertex snap: point at a corner of the selection, then drag it onto a corner of another object" : "Vertex snap: select an object first");
  });
  window.addEventListener("keyup", (e) => { if (e.key.toLowerCase() === "v") release(); });
  window.addEventListener("blur", release); // V let go in another window
}
