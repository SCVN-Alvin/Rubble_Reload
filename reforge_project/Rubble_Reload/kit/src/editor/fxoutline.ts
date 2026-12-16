// Kit. Unity's selection outline on a Particle System's particles: while FX objects are selected, the edit mode's view
// outlines each live particle's quad, so every particle shows and can be counted, a faint one too: the selected systems'
// in yellow, over the other systems of the same effect in blue (which layer of the effect is selected reads at a glance). The quad is
// the one Babylon's particle shader draws (a billboard: size × scale, turned by the particle's angle in the camera's
// plane, around its position). A 2D canvas over the view, under the panels, clipped to the camera's viewport (the Game
// view's phone frame). With them, each selected one's Shape as a wire gizmo, in the selection's yellow: the sphere's three rings, the hemisphere's
// dome, the cone's base, mouth and sides, the box's edges, the circle's arc, the edge's line, turned with the object.
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import type { EmitShape } from "../fx/burst";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { screenPoint } from "./vertexsnap";

export interface ParticleOutlineHost {
  scene: Scene; canvas: HTMLCanvasElement; camera(): Camera;
  /** the particle systems of the selected FX objects' effects (`selected`: one of the selected FX objects; none: nothing
   * drawn) and the selected ones' shapes, centred where they emit */
  systems(): { sys: ParticleSystem; selected: boolean }[];
  shapes(): { at: Vector3; shape: EmitShape }[];
}

const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const RAD = Math.PI / 180;
/** a shape's wire as polylines in its own frame (Y the axis) */
function wire(sh: EmitShape): [number, number, number][][] {
  const ring = (r: number, plane: "xz" | "xy" | "yz", a0 = 0, a1 = 360, y = 0) => {
    const pts: [number, number, number][] = [], n = Math.max(8, Math.ceil((a1 - a0) / 7.5));
    for (let i = 0; i <= n; i++) {
      const a = (a0 + (a1 - a0) * i / n) * RAD, c = Math.cos(a) * r, s = Math.sin(a) * r;
      pts.push(plane === "xz" ? [c, y, s] : plane === "xy" ? [c, s, 0] : [0, s, c]);
    }
    return pts;
  };
  const r = sh.radius;
  switch (sh.type) {
    case "sphere": return [ring(r, "xz"), ring(r, "xy"), ring(r, "yz")];
    case "hemisphere": return [ring(r, "xz"), ring(r, "xy", 0, 180), ring(r, "yz", 0, 180)];
    case "cone": {
      const len = 2 + r, top = r + len * Math.tan(Math.min(89, sh.angle ?? 25) * RAD), out: [number, number, number][][] = [ring(r, "xz"), ring(top, "xz", 0, 360, len)];
      for (const a of [0, 90, 180, 270]) { const c = Math.cos(a * RAD), s = Math.sin(a * RAD); out.push([[c * r, 0, s * r], [c * top, len, s * top]]); }
      return out;
    }
    case "box": {
      const [x, y, z] = (sh.box ?? [1, 1, 1]).map((v) => v / 2), c = (i: number, j: number, k: number): [number, number, number] => [i * x, j * y, k * z];
      return [[c(-1, -1, -1), c(1, -1, -1), c(1, -1, 1), c(-1, -1, 1), c(-1, -1, -1)], [c(-1, 1, -1), c(1, 1, -1), c(1, 1, 1), c(-1, 1, 1), c(-1, 1, -1)],
        [c(-1, -1, -1), c(-1, 1, -1)], [c(1, -1, -1), c(1, 1, -1)], [c(1, -1, 1), c(1, 1, 1)], [c(-1, -1, 1), c(-1, 1, 1)]];
    }
    case "circle": { const arc = sh.arc ?? 360, out = [ring(r, "xz", 0, arc)]; if (arc < 360) out.push([[r, 0, 0], [0, 0, 0], [Math.cos(arc * RAD) * r, 0, Math.sin(arc * RAD) * r]]); return out; }
    case "edge": return [[[-r, 0, 0], [r, 0, 0]]];
  }
}

export function particleOutlines(h: ParticleOutlineHost) {
  const c = document.createElement("canvas");
  Object.assign(c.style, { position: "fixed", pointerEvents: "none", zIndex: "4" });
  document.body.append(c);
  const g = c.getContext("2d")!;
  const inv = new Matrix(), right = new Vector3(), up = new Vector3(), corner = new Vector3(), s = new Vector3();
  let drawn = 0;
  h.scene.onAfterRenderObservable.add(() => {
    const r = h.canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    const w = Math.round(r.width * dpr), ht = Math.round(r.height * dpr);
    if (c.width !== w || c.height !== ht) { c.width = w; c.height = ht; }
    Object.assign(c.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    g.clearRect(0, 0, w, ht);
    drawn = 0;
    const list = h.systems(), shapes = h.shapes();
    if (!list.length && !shapes.length) return;
    const cam = h.camera(), vp = cam.viewport;
    cam.getViewMatrix().invertToRef(inv);
    Vector3.TransformNormalToRef(Vector3.Right(), inv, right); right.normalize();
    Vector3.TransformNormalToRef(Vector3.Up(), inv, up); up.normalize();
    g.save();
    g.beginPath(); g.rect(vp.x * w, (1 - vp.y - vp.height) * ht, vp.width * w, vp.height * ht); g.clip();
    // the others first, the selected over them; light, so the shape and the gizmo read through many
    const order = [...list.filter((x) => !x.selected), ...list.filter((x) => x.selected)];
    for (const { sys, selected } of order) for (const p of sys.particles) {
      g.strokeStyle = selected ? "#ffd23f" : "#3d8bff"; g.lineWidth = (selected ? 1.6 : 1.1) * dpr; g.globalAlpha = selected ? 0.9 : 0.55;
      const hw = (p.scale.x * p.size) / 2, hh = (p.scale.y * p.size) / 2, ca = Math.cos(p.angle), sa = Math.sin(p.angle);
      g.beginPath();
      let behind = false;
      CORNERS.forEach(([x, y], i) => {
        const cx = x * hw, cy = y * hh, rx = cx * ca - cy * sa, ry = cx * sa + cy * ca; // the shader's rotation
        corner.copyFrom(p.position).addInPlace(right.scale(rx)).addInPlace(up.scale(ry));
        screenPoint(corner, cam, h.canvas, s);
        if (s.z <= 0) behind = true;
        if (i) g.lineTo(s.x * dpr, s.y * dpr); else g.moveTo(s.x * dpr, s.y * dpr);
      });
      if (behind) continue;
      g.closePath(); g.stroke(); drawn++;
    }
    // the selected systems' shapes, a yellow wire (theirs, like their particles) on a dark edge so it reads over them
    g.globalAlpha = 1;
    for (const { at, shape } of shapes) for (const line of wire(shape)) {
      g.beginPath();
      let pen = false;
      for (const [x, y, z] of line) {
        corner.set(x, y, z);
        if (shape.frame) Vector3.TransformNormalToRef(corner, shape.frame, corner);
        corner.addInPlace(at);
        screenPoint(corner, cam, h.canvas, s);
        if (s.z <= 0) { pen = false; continue; }
        if (pen) g.lineTo(s.x * dpr, s.y * dpr); else { g.moveTo(s.x * dpr, s.y * dpr); pen = true; }
      }
      g.strokeStyle = "rgba(10, 20, 30, .8)"; g.lineWidth = 4 * dpr; g.stroke();
      g.strokeStyle = "#ffd23f"; g.lineWidth = 2 * dpr; g.stroke();
    }
    g.restore();
  });
  return { /** the quads drawn in the last frame */ count: () => drawn };
}
