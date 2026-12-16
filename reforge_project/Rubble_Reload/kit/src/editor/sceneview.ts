// Kit (lifted from v2's editor/sceneview.ts). Unity's Scene view for the edit mode: a free camera around a pivot with Unity's controls, the scene gizmo (axis views,
// Persp / Iso) and the Scene / Game switch (Game = the player's orthographic camera). Mapping as in v1's Babylon.js
// Editor hotkeys (experiments/bulldozer-master-001/tools/editor-hotkeys/hotkeys.js):
//   right drag                 look around                  right held + W A S D / Q E   fly (Shift faster, wheel = speed)
//   Alt + left drag            orbit the pivot              middle drag, Alt+Cmd+left    pan (hand tool: left drag)
//   Alt + right drag, wheel    zoom toward the pivot        F                            frame the selection
import type { Scene } from "@babylonjs/core/scene";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { GameCamera } from "../scene/camera";
import { editMode } from "./basic";

const DEG = Math.PI / 180;

/** Unity's Scene Camera settings (the camera button of its Scene view bar): the view's Field of View, its clipping planes
 * (Dynamic Clipping: they follow how far the view is), the fly speed; kept in this browser, as Unity keeps them per view */
export interface SceneCameraSettings { fov: number; dynamicClip: boolean; near: number; far: number; speed: number }
export const SCENE_CAMERA_DEFAULTS: SceneCameraSettings = { fov: 60, dynamicClip: true, near: 0.1, far: 3000, speed: 10 };
const CAM_KEY = "pk-scene-camera";

export interface SceneViewState { pivot: number[]; yaw: number; pitch: number; dist: number; iso: boolean; game: boolean; speed: number; mode2d?: boolean; before2d?: [number, number, boolean] }

export class SceneView {
  readonly camera: FreeCamera;
  pivot = new Vector3();
  yaw = 45 * DEG; pitch = 48 * DEG; dist = 30;
  iso = false;
  game = false;
  speed = 10;
  hand = false; // Q: left drag pans
  /** Unity's 2D mode: the view looks along +Z at the XY plane, flat (orthographic), and does not turn: a drag that would
   * orbit or look around pans instead, and the axis ball is hidden; off, the view turns back to where it was */
  mode2d = false;
  private before2d: [number, number, boolean] | null = null;
  private keys = new Set<string>();
  private drag: { mode: "look" | "orbit" | "pan" | "dolly"; x: number; y: number } | null = null;
  private rightDown = false;
  private gizmo: HTMLCanvasElement;
  onChange: () => void = () => {};

  /** the Field of View (degrees), the clipping planes (Dynamic Clipping or Near / Far) */
  private cam: Omit<SceneCameraSettings, "speed"> = { ...SCENE_CAMERA_DEFAULTS };

  constructor(private scene: Scene, private canvas: HTMLCanvasElement, private game_: GameCamera, viewport: { top: string; right: string }) {
    this.camera = new FreeCamera("edit:sceneCamera", new Vector3(), scene);
    this.camera.inputs.clear();
    this.camera.layerMask = 0xffffffff; // + the editor helpers
    try { const k = JSON.parse(localStorage.getItem(CAM_KEY) ?? "null"); if (k) { const { speed, ...c } = { ...SCENE_CAMERA_DEFAULTS, ...k }; this.cam = c; this.speed = speed; } } catch { /* defaults */ }
    this.pivot.copyFrom(game_.target);

    // the scene gizmo, top right of the view
    this.gizmo = document.createElement("canvas");
    this.gizmo.width = 96; this.gizmo.height = 112;
    Object.assign(this.gizmo.style, { position: "fixed", top: `calc(${viewport.top} + 6px)`, right: `calc(${viewport.right} + 6px)`, width: "96px", height: "112px", zIndex: "11", cursor: "pointer" });
    this.gizmo.onclick = (e) => this.gizmoClick(e.offsetX, e.offsetY);
    document.body.appendChild(this.gizmo);

    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener("pointerdown", (e) => this.down(e));
    window.addEventListener("pointermove", (e) => this.move(e));
    window.addEventListener("pointerup", (e) => this.up(e));
    canvas.addEventListener("wheel", (e) => this.wheel(e), { passive: false });
    window.addEventListener("keydown", (e) => { if (this.rightDown) { this.keys.add(e.code); if (/^Key[WASDQE]$/.test(e.code)) e.stopImmediatePropagation(); } }, true);
    window.addEventListener("keyup", (e) => this.keys.delete(e.code), true);
    window.addEventListener("blur", () => { this.keys.clear(); this.rightDown = false; this.drag = null; });

    scene.onBeforeRenderObservable.add(() => this.frameUpdate());
    this.apply();
  }

  /** true while a navigation drag is running (the editor ignores clicks then) */
  get navigating() { return !!this.drag; }

  private forward() { return new Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), -Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch)); }
  private position() { return this.pivot.subtract(this.forward().scale(this.dist)); }

  private get fovR() { return this.cam.fov * DEG; }
  /** half the view's height at the pivot (world units): what stays when the Field of View changes, as in Unity (the camera
   * moves so the pivot is framed the same) */
  private size() { return this.dist * Math.tan(this.fovR / 2); }
  /** world units per screen pixel at the pivot */
  private unitsPerPixel() { return (2 * this.size()) / Math.max(1, this.canvas.clientHeight); }

  /** the Scene Camera settings, as the menu shows them */
  cameraSettings(): SceneCameraSettings {
    const { near, far } = this.clip();
    return { ...this.cam, ...(this.cam.dynamicClip ? { near: +near.toPrecision(3), far: +far.toPrecision(4) } : {}), speed: +this.speed.toPrecision(3) };
  }
  /** change some of them (a Field of View keeps the pivot framed the same: the camera moves, as Unity's does) */
  setCameraSettings(p: Partial<SceneCameraSettings>) {
    if (p.fov !== undefined) { const f = Math.max(4, Math.min(120, p.fov)); const size = this.size(); this.cam.fov = f; this.dist = Math.max(0.5, Math.min(1500, size / Math.tan(this.fovR / 2))); }
    if (p.dynamicClip !== undefined) { if (!p.dynamicClip && this.cam.dynamicClip) { const c = this.clip(); this.cam.near = +c.near.toPrecision(3); this.cam.far = +c.far.toPrecision(4); } this.cam.dynamicClip = p.dynamicClip; }
    if (p.near !== undefined && p.near > 0) this.cam.near = p.near;
    if (p.far !== undefined && p.far > 0) this.cam.far = p.far;
    if (this.cam.far <= this.cam.near) this.cam.far = this.cam.near * 10;
    if (p.speed !== undefined && p.speed > 0) this.speed = Math.max(0.01, Math.min(200, p.speed));
    this.keepCamera(); this.apply(); this.onChange();
  }
  resetCameraSettings() { this.setCameraSettings({ ...SCENE_CAMERA_DEFAULTS }); }
  private keepCamera() { try { localStorage.setItem(CAM_KEY, JSON.stringify({ ...this.cam, speed: this.speed })); } catch { /* not kept */ } }
  /** the clipping planes now: set ones, or (Dynamic Clipping) ones that follow the view's distance, as Unity's do: far
   * enough for the whole scene, near as far out as the depth buffer needs (a near plane too close makes faces flicker) */
  private clip() {
    if (!this.cam.dynamicClip) return { near: this.cam.near, far: this.cam.far };
    const far = Math.max(1000, this.dist * 100);
    return { near: Math.max(0.01, Math.min(10, this.dist * 0.003)), far };
  }

  apply() {
    const cam = this.camera;
    cam.position.copyFrom(this.position());
    cam.rotation.set(this.pitch, this.yaw, 0);
    cam.mode = this.iso ? Camera.ORTHOGRAPHIC_CAMERA : Camera.PERSPECTIVE_CAMERA;
    cam.fov = this.fovR;
    const c = this.clip(); cam.minZ = c.near; cam.maxZ = c.far;
    if (this.iso) {
      const size = this.size(), aspect = this.scene.getEngine().getAspectRatio(cam);
      cam.orthoTop = size; cam.orthoBottom = -size; cam.orthoLeft = -size * aspect; cam.orthoRight = size * aspect;
    }
    this.scene.activeCamera = this.game ? this.game_.camera : cam;
    this.gizmo.style.display = this.game || this.mode2d ? "none" : "";
  }

  setGame(on: boolean, playerTarget: Vector3) {
    this.game = on;
    // Game view: exactly what the player sees at the start (Unity's Game view is not navigated)
    if (on) { this.game_.target.copyFrom(playerTarget); this.game_.setZoom(0); }
    this.apply(); this.onChange();
  }

  /** frame a node, or several (the whole selection): their meshes' bounds (or their positions) fill the view;
   * `bones`: the nodes are a character's bones (no mesh of their own): the bones and those under them fill it, at least
   * `bones` across (a hand's last bone still framed closely, as Unity frames a bone); `colliders`: what frames them when
   * they have no mesh to show (a collider object: its box, not a point at its pivot) */
  frame(t: TransformNode | TransformNode[], o: { bones?: number; colliders?: AbstractMesh[] } = {}) {
    const list = Array.isArray(t) ? t : [t];
    // visible meshes only: hidden children (the rail before it is bought, effects) would stretch the bounds
    let ms = o.bones ? [] : list.flatMap((n) => n.getChildMeshes(false)).filter((m) => !m.name.startsWith("edit:") && m.getTotalVertices() > 0 && m.isEnabled() && m.isVisible);
    if (!ms.length && o.colliders?.length) { for (const m of o.colliders) m.computeWorldMatrix(true); ms = o.colliders; }
    let center = list.reduce((s, n) => s.addInPlace(n.getAbsolutePosition()), new Vector3()).scale(1 / list.length), radius = 2;
    if (ms.length) {
      let min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity);
      for (const m of ms) { const b = m.getBoundingInfo().boundingBox; min = Vector3.Minimize(min, b.minimumWorld); max = Vector3.Maximize(max, b.maximumWorld); }
      center = min.add(max).scale(0.5); radius = Math.max(1, max.subtract(min).length() / 2);
    } else if (o.bones) {
      let min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity);
      for (const n of list.flatMap((b) => [b, ...b.getDescendants(false, (d) => !d.name.startsWith("edit:"))]) as TransformNode[]) {
        if (!n.getAbsolutePosition) continue;
        const p = n.getAbsolutePosition(); min = Vector3.Minimize(min, p); max = Vector3.Maximize(max, p);
      }
      center = min.add(max).scale(0.5); radius = Math.max(o.bones / 2, max.subtract(min).length() / 2);
    }
    this.pivot.copyFrom(center);
    this.dist = (radius / Math.sin(this.fovR / 2)) * 1.1;
    if (this.game) this.game = false;
    this.apply(); this.onChange();
  }

  /** look along an axis toward the pivot (Unity switches to Iso for these) */
  view(axis: "x" | "-x" | "y" | "-y" | "z" | "-z") {
    if (this.mode2d) return; // the 2D view does not turn
    const a: Record<string, [number, number]> = { x: [-90, 0], "-x": [90, 0], z: [180, 0], "-z": [0, 0], y: [0, 89.9], "-y": [0, -89.9] };
    [this.yaw, this.pitch] = [a[axis][0] * DEG, a[axis][1] * DEG];
    this.iso = true;
    this.apply(); this.onChange();
  }

  toggleIso() { if (this.mode2d) return; this.iso = !this.iso; this.apply(); this.onChange(); }

  /** the 2D mode on or off (Unity's 2D button in the Scene view's bar) */
  set2D(on: boolean) {
    if (on === this.mode2d) return;
    if (on) { this.before2d = [this.yaw, this.pitch, this.iso]; this.yaw = 0; this.pitch = 0; this.iso = true; }
    else if (this.before2d) { [this.yaw, this.pitch, this.iso] = this.before2d; this.before2d = null; }
    else { this.yaw = 45 * DEG; this.pitch = 48 * DEG; this.iso = false; }
    this.mode2d = on;
    this.apply(); this.onChange();
  }

  state(): SceneViewState { return { pivot: this.pivot.asArray(), yaw: this.yaw, pitch: this.pitch, dist: this.dist, iso: this.iso, game: this.game, speed: this.speed, ...(this.mode2d ? { mode2d: true, ...(this.before2d ? { before2d: this.before2d } : {}) } : {}) }; }
  restore(s: SceneViewState) {
    this.pivot.set(s.pivot[0], s.pivot[1], s.pivot[2]);
    this.yaw = s.yaw; this.pitch = s.pitch; this.dist = s.dist; this.iso = s.iso; this.game = s.game; this.speed = s.speed ?? 10;
    this.mode2d = !!s.mode2d; this.before2d = s.before2d ?? null;
    if (this.mode2d) { this.yaw = 0; this.pitch = 0; this.iso = true; }
    this.apply();
  }

  private down(e: PointerEvent) {
    if (this.game) return;
    let mode: "look" | "orbit" | "pan" | "dolly" | null = null;
    if (e.button === 1) mode = "pan";
    else if (e.button === 2) mode = e.altKey ? "dolly" : "look";
    else if (e.button === 0 && e.altKey) mode = e.metaKey || e.ctrlKey ? "pan" : "orbit";
    else if (e.button === 0 && this.hand) mode = "pan";
    if (e.button === 2) this.rightDown = true;
    if (this.mode2d && (mode === "orbit" || mode === "look")) mode = "pan"; // the 2D view pans where the 3D one turns
    if (!mode) return;
    this.drag = { mode, x: e.clientX, y: e.clientY };
    this.canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  private move(e: PointerEvent) {
    if (!this.drag) return;
    const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
    this.drag.x = e.clientX; this.drag.y = e.clientY;
    const k = 0.25 * DEG;
    if (this.drag.mode === "orbit") { this.yaw += dx * k; this.pitch = Math.max(-89.9 * DEG, Math.min(89.9 * DEG, this.pitch + dy * k)); }
    else if (this.drag.mode === "look") {
      const pos = this.position();
      this.yaw += dx * k; this.pitch = Math.max(-89.9 * DEG, Math.min(89.9 * DEG, this.pitch + dy * k));
      this.pivot = pos.add(this.forward().scale(this.dist));
    } else if (this.drag.mode === "pan") {
      const u = this.unitsPerPixel();
      const right = this.camera.getDirection(Vector3.Right()), up = this.camera.getDirection(Vector3.Up());
      this.pivot.addInPlace(right.scale(-dx * u)).addInPlace(up.scale(dy * u));
    } else if (this.drag.mode === "dolly") this.zoom((dx - dy) * 0.01);
    this.apply();
  }

  private up(e: PointerEvent) {
    if (e.button === 2) { this.rightDown = false; this.keys.clear(); }
    if (this.drag) { this.drag = null; this.onChange(); }
  }

  private zoom(amount: number) { this.dist = Math.max(0.5, Math.min(1500, this.dist * Math.exp(-amount))); }

  private wheel(e: WheelEvent) {
    if (this.game) return;
    e.preventDefault();
    if (this.rightDown) { this.speed = Math.max(1, Math.min(200, this.speed * (e.deltaY < 0 ? 1.2 : 1 / 1.2))); this.keepCamera(); return; } // fly speed, as in Unity
    // by how far the wheel turned (a mouse's notch 100 px: 12 %, as before), not one step per event: a Mac trackpad
    // sends many small events (each a whole step before: far too fast) and a fast flick one large one (too slow)
    const px = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
    this.zoom(Math.max(-0.8, Math.min(0.8, -px * 0.0012)));
    this.apply(); this.onChange();
  }

  private lastFrame = performance.now();
  private frameUpdate() {
    const now = performance.now(), dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    if (!this.game && !this.mode2d && this.rightDown && this.keys.size) {
      const f = this.camera.getDirection(Vector3.Forward()), r = this.camera.getDirection(Vector3.Right());
      const v = new Vector3();
      if (this.keys.has("KeyW")) v.addInPlace(f); if (this.keys.has("KeyS")) v.subtractInPlace(f);
      if (this.keys.has("KeyD")) v.addInPlace(r); if (this.keys.has("KeyA")) v.subtractInPlace(r);
      if (this.keys.has("KeyE")) v.y += 1; if (this.keys.has("KeyQ")) v.y -= 1;
      if (v.lengthSquared() > 0) { this.pivot.addInPlace(v.normalize().scale(this.speed * (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") ? 4 : 1) * dt)); this.apply(); }
    }
    if (this.iso && !this.game) this.apply(); // keep the ortho bounds on the current aspect
    // shadows follow the view: the game camera (whose footprint Lighting fits) is moved to the pivot at a matching size
    if (!this.game) { this.game_.target.copyFrom(this.pivot); this.game_.setZoom(Math.max(0, this.size() - this.game_.baseSize)); }
    this.drawGizmo();
  }

  // ---- scene gizmo ----
  private hits: { x: number; y: number; axis: string }[] = [];
  private drawGizmo() {
    if (this.game) return;
    const g = this.gizmo.getContext("2d")!;
    const cx = 48, cy = 48, R = 30;
    g.clearRect(0, 0, 96, 112);
    g.fillStyle = "rgba(22,26,30,.55)"; g.beginPath(); g.arc(cx, cy, 44, 0, Math.PI * 2); g.fill();
    const right = this.camera.getDirection(Vector3.Right()), up = this.camera.getDirection(Vector3.Up()), fwd = this.camera.getDirection(Vector3.Forward());
    const axes = [
      { axis: "x", v: new Vector3(1, 0, 0), c: "#e5484d" }, { axis: "y", v: new Vector3(0, 1, 0), c: "#46a758" }, { axis: "z", v: new Vector3(0, 0, 1), c: "#3e8bd8" },
      { axis: "-x", v: new Vector3(-1, 0, 0), c: "#9aa5b0" }, { axis: "-y", v: new Vector3(0, -1, 0), c: "#9aa5b0" }, { axis: "-z", v: new Vector3(0, 0, -1), c: "#9aa5b0" },
    ].map((a) => ({ ...a, x: cx + Vector3.Dot(a.v, right) * R, y: cy - Vector3.Dot(a.v, up) * R, depth: Vector3.Dot(a.v, fwd) }))
      .sort((a, b) => b.depth - a.depth);
    this.hits = [];
    for (const a of axes) {
      const neg = a.axis.startsWith("-");
      if (!neg) { g.strokeStyle = a.c; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(a.x, a.y); g.stroke(); }
      g.fillStyle = a.c; g.beginPath(); g.arc(a.x, a.y, neg ? 4 : 8, 0, Math.PI * 2); g.fill();
      if (!neg) { g.fillStyle = "#111"; g.font = "bold 10px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(a.axis.toUpperCase(), a.x, a.y + 0.5); }
      this.hits.push({ x: a.x, y: a.y, axis: a.axis });
    }
    g.fillStyle = "#e8ecef"; g.beginPath(); g.rect(cx - 5, cy - 5, 10, 10); g.fill();
    // "Persp" / "Iso" names a choice of projection, and the strip under the ball switches it. Both are a level
    // designer's, not a newcomer's, so Basic has neither (Tyler, 2026-11-18: the technical names in the view).
    if (editMode() !== "basic") { g.fillStyle = "#e8ecef"; g.font = "11px system-ui"; g.textAlign = "center"; g.fillText(this.iso ? "Iso" : "Persp", cx, 104); }
  }

  private gizmoClick(x: number, y: number) {
    if (editMode() === "basic") { if (y > 92) return; } // no hidden switch where the word is not drawn
    else if (Math.abs(x - 48) < 7 && Math.abs(y - 48) < 7 || y > 92) { this.toggleIso(); return; }
    let best: { axis: string; d: number } | null = null;
    for (const h of this.hits) { const d = Math.hypot(h.x - x, h.y - y); if (d < 11 && (!best || d < best.d)) best = { axis: h.axis, d }; }
    if (best) this.view(best.axis as "x");
  }
}
