// Kit. Unity's Line Renderer: a line through points, drawn as a ribbon `width` wide (to `widthEnd` at its last point),
// its colour from `colorStart` to `colorEnd` along it. Its points: objects it passes through (`points`, in order: a rope
// between two posts, a guide path through markers, an aim line to a target; it follows them as they move), else `shape`,
// points in its own object's space ("0 0 0; 0 0 4"). `align` "view" faces the camera (Unity's View), "flat" lies on the
// ground facing up (Unity's TransformZ, for a path drawn on the floor). `smooth` curves through the points (Catmull-Rom),
// `sag` hangs each span down in its middle (a rope), `loop` closes it. `dash` / `gap` cut it into dashes, `flow` moves
// them along (u/s: a path leading the player). Unlit, as Unity's line shaders; blended ("alpha") or a glow ("additive").
// Rebuilt each frame into one mesh (two vertices a point, `MAX` points at most).
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Effect } from "@babylonjs/core/Materials/effect";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { at as curveAt, type Curve } from "./particledef";
import { Constants } from "@babylonjs/core/Engines/constants";
import type { Scene } from "@babylonjs/core/scene";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";

export interface LineDef {
  /** the objects it passes through, in order (it follows them); none: `shape` */
  points: string[];
  /** its points in its own object's space when it names no object: "x y z; x y z …" */
  shape: string;
  /** its width at its first point and at its last (units; Unity's Width curve, start to end) */
  width: number; widthEnd: number;
  /** Unity's Width curve: the width times this along it (0 at its first point, 1 at its last; read at its points, a
   * straight line's spans are cut into 16 for it); none: 1 */
  widthCurve?: Curve;
  /** its colour (CSS, alpha too) at its first point and at its last ("": as at the first) */
  colorStart: string; colorEnd: string;
  /** "view" (facing the camera) or "flat" (lying on the ground, facing up) */
  align: string;
  /** curved through its points (Catmull-Rom), else straight from point to point */
  smooth: boolean;
  /** each span hanging this far down in its middle (a rope; units) */
  sag: number;
  /** closed: its last point joined to its first */
  loop: boolean;
  /** dashes this long with gaps this long between (units; 0: a solid line), moving along it at `flow` u/s */
  dash: number; gap: number; flow: number;
  /** "alpha" (blended over the scene) or "additive" (a glow) */
  blend: string;
  /** soft edges across it (a gradient), else hard */
  soft: boolean;
  /** its points raised this far (units: a path just over the floor) */
  offsetY: number;
}
export const LINE_DEFAULTS: LineDef = { points: [], shape: "0 0 0; 0 0 4", width: 0.15, widthEnd: 0.15, colorStart: "rgba(255,255,255,1)", colorEnd: "", align: "view", smooth: false, sag: 0, loop: false, dash: 0, gap: 0.3, flow: 0, blend: "alpha", soft: false, offsetY: 0 };

const MAX = 160;
/** a CSS colour as r, g, b, a (0 … 1) */
function rgba(css: string): [number, number, number, number] {
  const x = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(css), h = /^#([0-9a-f]{6})$/i.exec(css.trim());
  if (x) return [Number(x[1]) / 255, Number(x[2]) / 255, Number(x[3]) / 255, x[4] === undefined ? 1 : Number(x[4])];
  if (h) return [parseInt(h[1].slice(0, 2), 16) / 255, parseInt(h[1].slice(2, 4), 16) / 255, parseInt(h[1].slice(4, 6), 16) / 255, 1];
  return [1, 1, 1, 1];
}
// unlit: its vertices' colours; a dash cut where its distance along (uv.x, units) falls in a gap
Effect.ShadersStore.pkLineVertexShader = `precision highp float;
attribute vec3 position; attribute vec4 color; attribute vec2 uv;
uniform mat4 viewProjection;
varying vec4 vC; varying vec2 vUV;
void main() { vC = color; vUV = uv; gl_Position = viewProjection * vec4(position, 1.0); }`;
Effect.ShadersStore.pkLineFragmentShader = `precision highp float;
varying vec4 vC; varying vec2 vUV;
uniform float soft; uniform float dash; uniform float gap; uniform float offset;
void main() {
  if (dash > 0.0 && mod(vUV.x + offset, dash + gap) > dash) discard;
  float a = vC.a; if (soft > 0.5) a *= 1.0 - smoothstep(0.3, 1.0, abs(vUV.y * 2.0 - 1.0));
  if (a <= 0.001) discard;
  gl_FragColor = vec4(vC.rgb, a);
}`;

/** "x y z; x y z" as points (a bad one left out) */
export function parseShape(s: string): Vector3[] {
  const out: Vector3[] = [];
  for (const part of String(s ?? "").split(/[;\n]/)) { const v = part.trim().split(/[\s,]+/).map(Number); if (v.length >= 3 && v.slice(0, 3).every(Number.isFinite)) out.push(new Vector3(v[0], v[1], v[2])); }
  return out;
}

export class Line {
  readonly mesh: Mesh;
  private mat: ShaderMaterial;
  private pos = new Float32Array(MAX * 2 * 3);
  private col = new Float32Array(MAX * 2 * 4);
  private uv = new Float32Array(MAX * 2 * 2);
  private flowAt = 0;
  constructor(private scene: Scene, readonly node: TransformNode, public d: LineDef, private find: (path: string) => TransformNode | null, name = "line") {
    const m = this.mesh = new Mesh(`${name}:line`, scene);
    const idx: number[] = [];
    for (let i = 0; i < MAX - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const vd = new VertexData(); vd.positions = this.pos; vd.colors = this.col; vd.uvs = this.uv; vd.indices = idx;
    vd.applyToMesh(m, true);
    m.hasVertexAlpha = true; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.isVisible = false;
    m.metadata = { notGround: true }; // (nothing stands on a line)
    const mat = this.mat = new ShaderMaterial(`${name}:line`, scene, { vertex: "pkLine", fragment: "pkLine" }, { attributes: ["position", "color", "uv"], uniforms: ["viewProjection", "soft", "dash", "gap", "offset"], needAlphaBlending: true });
    mat.backFaceCulling = false; mat.disableDepthWrite = true;
    m.material = mat;
    this.style();
  }
  /** its look read again (a field changed in the editor) */
  style() {
    const d = this.d;
    this.mat.setFloat("soft", d.soft ? 1 : 0); this.mat.setFloat("dash", Math.max(0, Number(d.dash) || 0)); this.mat.setFloat("gap", Math.max(0, Number(d.gap) || 0));
    this.mat.alphaMode = d.blend === "additive" ? Constants.ALPHA_ADD : Constants.ALPHA_COMBINE;
  }
  /** its points in the world now, before smoothing and sag */
  points(): Vector3[] {
    const d = this.d, out: Vector3[] = [];
    if (d.points?.length) for (const p of d.points) { const n = this.find(p); if (n) { n.computeWorldMatrix(true); out.push(n.getAbsolutePosition().clone()); } }
    else { const m = this.node.computeWorldMatrix(true); for (const v of parseShape(d.shape)) out.push(Vector3.TransformCoordinates(v, m)); }
    if (d.offsetY) for (const p of out) p.y += d.offsetY;
    return out;
  }
  /** the points drawn: closed, curved, hung (at most MAX) */
  private shaped(raw: Vector3[]): Vector3[] {
    const d = this.d; if (raw.length < 2) return raw;
    const pts = d.loop && raw.length > 2 ? [...raw, raw[0]] : raw;
    // (a Width curve: each span cut too, so its shape shows on a straight line of two points)
    const spans = pts.length - 1, per = d.smooth || d.sag || d.widthCurve?.length ? Math.max(1, Math.min(16, Math.floor((MAX - 1) / spans))) : 1;
    const out: Vector3[] = [pts[0].clone()];
    const at = (i: number) => d.loop && raw.length > 2 ? pts[(i + spans) % spans] : pts[Math.max(0, Math.min(pts.length - 1, i))];
    for (let s = 0; s < spans; s++) {
      const p0 = at(s - 1), p1 = pts[s], p2 = pts[s + 1], p3 = at(s + 2);
      for (let k = 1; k <= per; k++) {
        const t = k / per;
        const q = d.smooth ? Vector3.CatmullRom(p0, p1, p2, p3, t) : Vector3.Lerp(p1, p2, t);
        if (d.sag) q.y -= d.sag * 4 * t * (1 - t);
        out.push(q);
      }
    }
    return out.slice(0, MAX);
  }
  update(dt: number) {
    const d = this.d;
    this.flowAt += dt * (Number(d.flow) || 0); this.mat.setFloat("offset", -this.flowAt);
    const pts = this.node.isEnabled() ? this.shaped(this.points()) : [];
    const n = pts.length;
    if (n < 2) { this.mesh.isVisible = false; return; }
    const cam = this.scene.activeCamera; if (!cam) return;
    const fwd = cam.getDirection(Vector3.Forward()), ortho = cam.mode === 1, flat = d.align === "flat";
    const c0 = rgba(d.colorStart || "#ffffff"), c1 = d.colorEnd ? rgba(d.colorEnd) : c0;
    const along = new Vector3(), view = new Vector3(), side = new Vector3(), up = Vector3.Up();
    let dist = 0, total = 0;
    for (let i = 1; i < n; i++) total += Vector3.Distance(pts[i - 1], pts[i]);
    for (let i = 0; i < MAX; i++) {
      const k = Math.min(i, n - 1), p = pts[k];
      if (i > 0 && i < n) dist += Vector3.Distance(pts[i - 1], p);
      // its way here: from the point before to the point after (a corner's middle)
      pts[Math.min(n - 1, k + 1)].subtractToRef(pts[Math.max(0, k - 1)], along);
      if (flat) Vector3.CrossToRef(along, up, side);
      else { if (ortho) view.copyFrom(fwd).scaleInPlace(-1); else cam.globalPosition.subtractToRef(p, view); Vector3.CrossToRef(along, view, side); }
      const len = side.length(); if (len > 1e-6) side.scaleInPlace(1 / len); else side.set(0, 0, 0);
      const f = total > 0 ? Math.min(1, dist / total) : 0, w = ((d.width + (d.widthEnd - d.width) * f) / 2) * (d.widthCurve?.length ? curveAt(d.widthCurve, f) : 1);
      for (let s = 0; s < 2; s++) {
        const v = i * 2 + s, sg = s ? -1 : 1;
        this.pos[v * 3] = p.x + side.x * w * sg; this.pos[v * 3 + 1] = p.y + side.y * w * sg; this.pos[v * 3 + 2] = p.z + side.z * w * sg;
        for (let j = 0; j < 4; j++) this.col[v * 4 + j] = c0[j] + (c1[j] - c0[j]) * f;
        if (i >= n) this.col[v * 4 + 3] = 0; // (the points past its end folded on it, unseen)
        this.uv[v * 2] = dist; this.uv[v * 2 + 1] = s;
      }
    }
    this.mesh.updateVerticesData(VertexBuffer.PositionKind, this.pos);
    this.mesh.updateVerticesData(VertexBuffer.ColorKind, this.col);
    this.mesh.updateVerticesData(VertexBuffer.UVKind, this.uv);
    this.mesh.refreshBoundingInfo(); this.mesh.isVisible = true;
  }
  dispose() { this.mat.dispose(); this.mesh.dispose(); }
}
