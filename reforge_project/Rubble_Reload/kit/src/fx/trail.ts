// Kit. Unity's Trail Renderer: a ribbon behind a moving object, facing the camera, each of its points living `time`
// seconds (a new one every `minDistance` the object moves), its width and colour going from `start` at the object to `end`
// at its tail. Its edges soft (a gradient across it) unless `soft` is off; blended over the scene ("alpha") or added to it
// ("additive", a glow). Babylon's TrailMesh is a tube counted in frames: this is the time-based, camera-facing ribbon of
// Unity's, rebuilt each frame into one mesh (two vertices a point, `MAX` points at most).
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

export interface TrailDef {
  /** seconds a point lives (Unity's Time) */
  time: number;
  /** the object's move before a new point is laid (units; Unity's Min Vertex Distance) */
  minDistance: number;
  /** its width at the object and at its tail (units) */
  widthStart: number; widthEnd: number;
  /** Unity's Width curve: the width times this over its length (0 at the object, 1 at its tail); none: 1 */
  widthCurve?: Curve;
  /** its colour (CSS, alpha too) at the object and at its tail */
  colorStart: string; colorEnd: string;
  /** "alpha" (blended over the scene) or "additive" (added: a glow) */
  blend: string;
  /** soft edges across it (a gradient), else hard */
  soft: boolean;
  /** laying points now (Unity's Emitting): off, the trail still fades out */
  emitting: boolean;
  /** a point above the object's pivot it follows (units up) */
  offsetY: number;
}
export const TRAIL_DEFAULTS: TrailDef = { time: 0.5, minDistance: 0.1, widthStart: 0.5, widthEnd: 0, colorStart: "rgba(255,255,255,1)", colorEnd: "rgba(255,255,255,0)", blend: "alpha", soft: true, emitting: true, offsetY: 0 };

const MAX = 96;
/** a CSS colour as r, g, b, a (0 … 1) */
function rgba(css: string): [number, number, number, number] {
  const x = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(css), h = /^#([0-9a-f]{6})$/i.exec(css);
  if (x) return [Number(x[1]) / 255, Number(x[2]) / 255, Number(x[3]) / 255, x[4] === undefined ? 1 : Number(x[4])];
  if (h) return [parseInt(h[1].slice(0, 2), 16) / 255, parseInt(h[1].slice(2, 4), 16) / 255, parseInt(h[1].slice(4, 6), 16) / 255, 1];
  return [1, 1, 1, 1];
}
// unlit, as Unity's trail shaders are: its vertices' colours, its edges faded across it when soft (no light, no toon
// plugin over it: a StandardMaterial here took the scene's toon lighting and drew it dark)
Effect.ShadersStore.pkTrailVertexShader = `precision highp float;
attribute vec3 position; attribute vec4 color; attribute vec2 uv;
uniform mat4 viewProjection;
varying vec4 vC; varying vec2 vUV;
void main() { vC = color; vUV = uv; gl_Position = viewProjection * vec4(position, 1.0); }`;
Effect.ShadersStore.pkTrailFragmentShader = `precision highp float;
varying vec4 vC; varying vec2 vUV;
uniform float soft;
void main() { float a = vC.a; if (soft > 0.5) a *= 1.0 - smoothstep(0.3, 1.0, abs(vUV.y * 2.0 - 1.0)); gl_FragColor = vec4(vC.rgb, a); }`;

export class Trail {
  readonly mesh: Mesh;
  private pts: { p: Vector3; t: number }[] = [];
  private clock = 0;
  private pos = new Float32Array(MAX * 2 * 3);
  private col = new Float32Array(MAX * 2 * 4);
  private uv = new Float32Array(MAX * 2 * 2);
  private c0: [number, number, number, number]; private c1: [number, number, number, number];
  constructor(private scene: Scene, private node: TransformNode, readonly d: TrailDef, name = "trail") {
    this.c0 = rgba(d.colorStart); this.c1 = rgba(d.colorEnd);
    const m = this.mesh = new Mesh(`${name}:trail`, scene);
    const idx: number[] = [];
    for (let i = 0; i < MAX - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const vd = new VertexData(); vd.positions = this.pos; vd.colors = this.col; vd.uvs = this.uv; vd.indices = idx;
    vd.applyToMesh(m, true);
    m.hasVertexAlpha = true; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.isVisible = false;
    m.metadata = { notGround: true }; // (the Ground's rays pass through it: nothing stands on a trail)
    const mat = new ShaderMaterial(`${name}:trail`, scene, { vertex: "pkTrail", fragment: "pkTrail" }, { attributes: ["position", "color", "uv"], uniforms: ["viewProjection", "soft"], needAlphaBlending: true });
    mat.setFloat("soft", d.soft ? 1 : 0);
    mat.backFaceCulling = false; mat.disableDepthWrite = true;
    mat.alphaMode = d.blend === "additive" ? Constants.ALPHA_ADD : Constants.ALPHA_COMBINE;
    m.material = mat;
  }
  /** where it lays points: the object's pivot, `offsetY` above */
  private head(): Vector3 { this.node.computeWorldMatrix(true); return this.node.getAbsolutePosition().add(new Vector3(0, this.d.offsetY, 0)); }
  /** emptied: no trail until the object moves again (a teleport, a respawn) */
  clear() { this.pts.length = 0; this.mesh.isVisible = false; }
  update(dt: number) {
    const d = this.d; this.clock += dt;
    const life = Math.max(0.01, d.time), now = this.clock;
    // the points too old gone; a new one laid when the object has moved far enough (the newest follows it meanwhile)
    while (this.pts.length && now - this.pts[0].t > life) this.pts.shift();
    if (d.emitting && this.node.isEnabled()) {
      const h = this.head(), last = this.pts[this.pts.length - 1], prev = this.pts[this.pts.length - 2];
      if (!last) this.pts.push({ p: h, t: now });
      else if (!prev || Vector3.Distance(prev.p, h) >= Math.max(0.001, d.minDistance)) this.pts.push({ p: h, t: now });
      else { last.p.copyFrom(h); last.t = now; }
      if (this.pts.length > MAX) this.pts.splice(0, this.pts.length - MAX);
    }
    const n = this.pts.length;
    if (n < 2) { this.mesh.isVisible = false; return; }
    // camera-facing: across each point, square to its way and to the view (an orthographic camera looks one way)
    const cam = this.scene.activeCamera; if (!cam) return;
    const fwd = cam.getDirection(Vector3.Forward()), ortho = cam.mode === 1;
    const side = new Vector3(), along = new Vector3(), view = new Vector3();
    for (let i = 0; i < MAX; i++) {
      const k = Math.min(i, n - 1), pt = this.pts[n - 1 - k]; // (from the object back to its tail; the rest folded on the tail)
      const nb = this.pts[Math.max(0, Math.min(n - 1, n - 1 - k + (k === 0 ? -1 : 1)))];
      if (k === 0) pt.p.subtractToRef(nb.p, along); else nb.p.subtractToRef(pt.p, along);
      if (ortho) view.copyFrom(fwd).scaleInPlace(-1); else cam.globalPosition.subtractToRef(pt.p, view);
      Vector3.CrossToRef(along, view, side);
      const len = side.length(); if (len > 1e-6) side.scaleInPlace(1 / len); else side.set(0, 0, 0);
      // its share of the way to the tail, by age (Unity's: from the object, 0, to the tail, 1)
      const f = i >= n ? 1 : Math.min(1, (now - pt.t) / life);
      const w = ((d.widthStart + (d.widthEnd - d.widthStart) * f) / 2) * (d.widthCurve?.length ? curveAt(d.widthCurve, f) : 1);
      const c = this.c0.map((v, j) => v + (this.c1[j] - v) * f);
      for (let s = 0; s < 2; s++) {
        const v = i * 2 + s, sg = s ? -1 : 1;
        this.pos[v * 3] = pt.p.x + side.x * w * sg; this.pos[v * 3 + 1] = pt.p.y + side.y * w * sg; this.pos[v * 3 + 2] = pt.p.z + side.z * w * sg;
        this.col[v * 4] = c[0]; this.col[v * 4 + 1] = c[1]; this.col[v * 4 + 2] = c[2]; this.col[v * 4 + 3] = i >= n ? 0 : c[3];
        this.uv[v * 2] = f; this.uv[v * 2 + 1] = s;
      }
    }
    this.mesh.updateVerticesData(VertexBuffer.PositionKind, this.pos);
    this.mesh.updateVerticesData(VertexBuffer.ColorKind, this.col);
    this.mesh.updateVerticesData(VertexBuffer.UVKind, this.uv);
    this.mesh.refreshBoundingInfo(); this.mesh.isVisible = true;
  }
  dispose() { this.mesh.material?.dispose(); this.mesh.dispose(); }
}
