// Kit. Dev only: the components' wire gizmos in the Scene view, as Unity draws them for a selected object (Tyler,
// 2026-11-30: "Gizmo cho Light, Rigidbody, Audio Source trong Scene view"): a Point Light's range as three circles (its
// sphere), a Spot Light's cone (its range along its forward, its angle across), a Rigidbody's body (the box of its meshes,
// or its sphere), in Unity's colours. Lines in a 2D canvas over the view, under the panels, clipped to the camera's
// viewport, like the routes (pathgizmo.ts); drawn only while the Scene view shows (the Game view draws none).
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Vector3, Matrix, Quaternion } from "@babylonjs/core/Maths/math.vector";
import { screenPoint } from "./vertexsnap";

/** a polyline in the world, its colour, dashed or not */
export interface WireLine { pts: Vector3[]; color: string; dash?: boolean; width?: number }
export interface CompGizmoHost { scene: Scene; canvas: HTMLCanvasElement; camera(): Camera; lines(): WireLine[] }

export const LIGHT_COLOR = "#f6e05e", BODY_COLOR = "#8fe388", AUDIO_COLOR = "#7cc4ff", CAMERA_COLOR = "#d8dde2", PROBE_COLOR = "#f0c65a";
const N = 48;

/** a circle in the world: its centre, radius and the two axes of its plane */
export function circle(c: Vector3, r: number, a: Vector3, b: Vector3): Vector3[] {
  const out: Vector3[] = [];
  for (let i = 0; i <= N; i++) { const t = (i / N) * Math.PI * 2; out.push(c.add(a.scale(Math.cos(t) * r)).addInPlace(b.scale(Math.sin(t) * r))); }
  return out;
}
/** a sphere as Unity draws one: a circle in each of the three planes */
export function wireSphere(c: Vector3, r: number, color: string): WireLine[] {
  const X = Vector3.Right(), Y = Vector3.Up(), Z = Vector3.Forward();
  return [circle(c, r, X, Y), circle(c, r, X, Z), circle(c, r, Y, Z)].map((pts) => ({ pts, color }));
}
/** a cone from `apex` along `dir` (unit) `len` long, `half` radians wide: its base circle and four edges */
export function wireCone(apex: Vector3, dir: Vector3, len: number, half: number, color: string): WireLine[] {
  const up = Math.abs(dir.y) > 0.95 ? Vector3.Right() : Vector3.Up();
  const a = Vector3.Cross(dir, up).normalize(), b = Vector3.Cross(dir, a).normalize();
  const c = apex.add(dir.scale(len)), r = len * Math.tan(Math.min(half, 1.55));
  const out: WireLine[] = [{ pts: circle(c, r, a, b), color }];
  for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) out.push({ pts: [apex, c.add(a.scale(x * r)).addInPlace(b.scale(y * r))], color });
  return out;
}
/** a box from its corners' world positions (min, max of an axis-aligned box) */
export function wireBox(min: Vector3, max: Vector3, color: string): WireLine[] {
  const p = (x: number, y: number, z: number) => new Vector3(x ? max.x : min.x, y ? max.y : min.y, z ? max.z : min.z);
  const out: WireLine[] = [];
  for (const y of [0, 1]) out.push({ pts: [p(0, y, 0), p(1, y, 0), p(1, y, 1), p(0, y, 1), p(0, y, 0)], color });
  for (const [x, z] of [[0, 0], [1, 0], [1, 1], [0, 1]]) out.push({ pts: [p(x, 0, z), p(x, 1, z)], color });
  return out;
}
/** a box turned with its object: its local half size about its local centre, through the world matrix */
export function wireBoxTurned(m: Matrix, centre: Vector3, half: Vector3, color: string): WireLine[] {
  const p = (x: number, y: number, z: number) => Vector3.TransformCoordinates(new Vector3(centre.x + x * half.x, centre.y + y * half.y, centre.z + z * half.z), m);
  const out: WireLine[] = [];
  for (const y of [-1, 1]) out.push({ pts: [p(-1, y, -1), p(1, y, -1), p(1, y, 1), p(-1, y, 1), p(-1, y, -1)], color });
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) out.push({ pts: [p(x, -1, z), p(x, 1, z)], color });
  return out;
}

/** a camera's frustum (Unity's Camera gizmo): its near and far planes and the four edges between them, along its forward
 * (+Z of `rot`); `half` the half height at depth 1 (perspective: tan of half its field of view) or its Size (orthographic) */
export function wireFrustum(at: Vector3, rot: Quaternion, ortho: boolean, half: number, aspect: number, near: number, far: number, color: string): WireLine[] {
  const m = Matrix.Compose(Vector3.One(), rot, at);
  const rect = (z: number) => { const hh = ortho ? half : half * z, hw = hh * aspect; return [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([x, y]) => Vector3.TransformCoordinates(new Vector3(x * hw, y * hh, z), m)); };
  const n = rect(near), f = rect(far), out: WireLine[] = [{ pts: n, color }, { pts: f, color }];
  for (let i = 0; i < 4; i++) out.push({ pts: [n[i], f[i]], color });
  return out;
}

export function compGizmos(h: CompGizmoHost) {
  const c = document.createElement("canvas");
  Object.assign(c.style, { position: "fixed", pointerEvents: "none", zIndex: "4" });
  document.body.append(c);
  const g = c.getContext("2d")!;
  const s = new Vector3();
  let drawn = 0;
  h.scene.onAfterRenderObservable.add(() => {
    const r = h.canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    const w = Math.round(r.width * dpr), ht = Math.round(r.height * dpr);
    if (c.width !== w || c.height !== ht) { c.width = w; c.height = ht; }
    Object.assign(c.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    g.clearRect(0, 0, w, ht);
    const lines = h.lines(); drawn = lines.length;
    if (!lines.length) return;
    const cam = h.camera(), vp = cam.viewport;
    g.save();
    g.beginPath(); g.rect(vp.x * w, (1 - vp.y - vp.height) * ht, vp.width * w, vp.height * ht); g.clip();
    g.lineJoin = "round";
    // each line twice: a dark edge under its colour, so a pale yellow reads over a light floor
    for (const ln of lines) {
      g.beginPath(); let on = false;
      for (const p of ln.pts) {
        screenPoint(p, cam, h.canvas, s);
        if (s.z <= 0) { on = false; continue; } // (behind the camera: the line broken there)
        if (on) g.lineTo(s.x * dpr, s.y * dpr); else g.moveTo(s.x * dpr, s.y * dpr);
        on = true;
      }
      g.setLineDash(ln.dash ? [6 * dpr, 4 * dpr] : []);
      g.strokeStyle = "rgba(0,0,0,.45)"; g.lineWidth = ((ln.width ?? 1.4) + 1.6) * dpr; g.stroke();
      g.strokeStyle = ln.color; g.lineWidth = (ln.width ?? 1.4) * dpr; g.stroke();
    }
    g.restore();
  });
  /** dev / tests: how many lines were drawn on the last frame */
  return { drawn: () => drawn };
}
