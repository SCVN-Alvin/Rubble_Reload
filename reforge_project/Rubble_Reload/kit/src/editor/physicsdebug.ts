// Kit (dev only). Unity's Physics Debugger for the play-test (Tyler, 2026-12-01: "physic debugger"): the colliders and
// bodies the game moves, drawn over it each frame as lines, coloured by what they are doing — a Rigidbody resting, moving,
// falling, tipping or kinematic, the walls (the Wall layer), the trigger boxes, a rope to its other end, a hinge's axis,
// the player's push circle — with how many of each, and a body's layer when it is not Default (the Layer Collision
// Matrix). Drawn on a 2D canvas over the game through the camera drawing it: nothing is added to the scene.
import type { Scene } from "@babylonjs/core/scene";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Components } from "../systems/components";
import type { Body } from "../systems/body";

const KEY = "pk-play-physics";
export const PHYS_COLORS = { resting: "#7f9bb8", moving: "#3fd0ff", falling: "#ff5a5a", tipping: "#ffa13a", kinematic: "#c58bff", wall: "#c9d1d8", trigger: "#4cd07d", rope: "#ffd84a", hinge: "#ff6ad5", player: "#ffffff" } as const;

export interface PhysicsDebugger { button: HTMLButtonElement; on(): boolean; toggle(): void; probe(): { on: boolean; counts: Record<string, number> } }

/** what a body is doing now (its colour) */
export function bodyState(b: Body): keyof typeof PHYS_COLORS {
  if (b.d.kinematic) return "kinematic";
  if (b.tip) return "tipping";
  if (b.air) return "falling";
  if (Math.hypot(b.vel.x, b.vel.z) > 0.05 || (b.hinge && Math.abs(b.hinge.w) > 0.05)) return "moving";
  return "resting";
}

export function physicsDebugger(o: { scene: Scene; engine: AbstractEngine; components: Components | null }): PhysicsDebugger {
  const cv = document.createElement("canvas");
  cv.className = "pk-physdebug";
  Object.assign(cv.style, { position: "fixed", left: "0", top: "0", pointerEvents: "none", zIndex: "5", display: "none" });
  document.body.append(cv);
  const legend = document.createElement("div");
  legend.className = "pk-physlegend";
  legend.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:30;display:none;font:11px/1.5 system-ui,sans-serif;color:#e8ecef;background:rgba(20,24,30,.82);border:1px solid #3d464f;border-radius:5px;padding:5px 8px;pointer-events:none;max-width:330px";
  document.body.append(legend);
  let shown = false; try { shown = localStorage.getItem(KEY) === "1"; } catch { /* off */ }
  let counts: Record<string, number> = {};

  const button = document.createElement("button");
  button.textContent = "Physics"; button.className = "physics"; button.style.cssText = "width:auto;padding:0 7px"; // (the bar's buttons are icon-wide)
  button.title = "Unity's Physics Debugger: the Rigidbodies (coloured by what they do), the walls, the triggers, ropes and hinges, drawn over the game";
  const mark = () => { button.style.background = shown ? "#c9a54a" : ""; button.style.color = shown ? "#1b2026" : ""; cv.style.display = legend.style.display = shown ? "" : "none"; };
  const toggle = () => { shown = !shown; try { localStorage.setItem(KEY, shown ? "1" : "0"); } catch { /* this page */ } mark(); };
  button.onclick = toggle; mark();

  const draw = () => {
    if (!shown) return;
    const ren = o.engine.getRenderingCanvas(); const cam = o.scene.activeCamera; if (!ren || !cam) return;
    const r = ren.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
    Object.assign(cv.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    const g = cv.getContext("2d")!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, r.width, r.height);
    const t = cam.getTransformationMatrix().m, vp = cam.viewport;
    const P = (x: number, y: number, z: number): [number, number] | null => {
      const px = x * t[0] + y * t[4] + z * t[8] + t[12], py = x * t[1] + y * t[5] + z * t[9] + t[13], q = x * t[3] + y * t[7] + z * t[11] + t[15];
      if (q <= 1e-4) return null;
      return [(vp.x + (px / q + 1) / 2 * vp.width) * r.width, (1 - vp.y - vp.height + (1 - py / q) / 2 * vp.height) * r.height];
    };
    const line = (a: number[], b: number[], col: string, w = 1.5, dash: number[] = []) => {
      const p = P(a[0], a[1], a[2]), q = P(b[0], b[1], b[2]); if (!p || !q) return;
      g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke();
    };
    /** a box from its 8 corners (centre, its three half axes) */
    const box = (c: Vector3, ax: Vector3[], col: string, w = 1.5, dash: number[] = []) => {
      const k: number[][] = [];
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) k.push([c.x + ax[0].x * sx + ax[1].x * sy + ax[2].x * sz, c.y + ax[0].y * sx + ax[1].y * sy + ax[2].y * sz, c.z + ax[0].z * sx + ax[1].z * sy + ax[2].z * sz]);
      for (let i = 0; i < 8; i++) for (const bit of [1, 2, 4]) { const j = i ^ bit; if (j > i) line(k[i], k[j], col, w, dash); }
    };
    const ring = (c: Vector3, rad: number, axis: "x" | "y" | "z", col: string, w = 1.5) => {
      let prev: number[] | null = null;
      for (let i = 0; i <= 28; i++) {
        const a = (i / 28) * Math.PI * 2, u = Math.cos(a) * rad, v = Math.sin(a) * rad;
        const p = axis === "y" ? [c.x + u, c.y, c.z + v] : axis === "x" ? [c.x, c.y + u, c.z + v] : [c.x + u, c.y + v, c.z];
        if (prev) line(prev, p, col, w); prev = p;
      }
    };
    const label = (at: number[], text: string, col: string) => { const p = P(at[0], at[1], at[2]); if (!p) return; g.font = "600 11px system-ui,sans-serif"; g.fillStyle = "rgba(10,12,14,.75)"; const w = g.measureText(text).width; g.fillRect(p[0] - 2, p[1] - 12, w + 4, 14); g.fillStyle = col; g.fillText(text, p[0], p[1] - 1); };
    const c = o.components, z = c?.zones;
    counts = { resting: 0, moving: 0, falling: 0, tipping: 0, kinematic: 0, walls: 0, triggers: 0, ropes: 0, hinges: 0 };
    // the walls (the Wall layer): their footprints, 1 u high (the zones keep no height), dashed when off
    for (const wl of z?.walls ?? []) {
      counts.walls++;
      box(new Vector3(wl.cx, 0.5, wl.cz), [new Vector3(wl.cos * wl.hx, 0, -wl.sin * wl.hx), new Vector3(0, 0.5, 0), new Vector3(wl.sin * wl.hz, 0, wl.cos * wl.hz)], PHYS_COLORS.wall, 1, wl.enabled ? [] : [4, 4]);
    }
    for (const tr of z?.triggers.values() ?? []) {
      counts.triggers++;
      const cy = (tr.minY + tr.maxY) / 2, hy = Math.max(0.02, (tr.maxY - tr.minY) / 2);
      box(new Vector3((tr.minX + tr.maxX) / 2, cy, (tr.minZ + tr.maxZ) / 2), [new Vector3((tr.maxX - tr.minX) / 2, 0, 0), new Vector3(0, hy, 0), new Vector3(0, 0, (tr.maxZ - tr.minZ) / 2)], PHYS_COLORS.trigger, 1, [6, 3]);
    }
    // the bodies, by what they do; a rope to its other end, a hinge's axis
    for (const b of c?.bodies?.bodies ?? []) {
      if (!b.node.isEnabled()) continue;
      const st = bodyState(b), col = PHYS_COLORS[st]; counts[st]++;
      if (b.sphere) { ring(b.c, b.r, "y", col, 2); ring(b.c, b.r, "x", col, 1.2); ring(b.c, b.r, "z", col, 1.2); }
      else { const ax = b.axes(); box(b.c, [ax[0].scale(b.ext.x), ax[1].scale(b.ext.y), ax[2].scale(b.ext.z)], col, 2); }
      if (b.rope) { counts.ropes++; line([b.c.x, b.c.y, b.c.z], [b.rope.at.x, b.rope.at.y, b.rope.at.z], PHYS_COLORS.rope, 2, [5, 3]); }
      if (b.hinge) { counts.hinges++; line([b.hinge.at.x, b.bottom, b.hinge.at.z], [b.hinge.at.x, b.top + 0.4, b.hinge.at.z], PHYS_COLORS.hinge, 3); }
      if (b.layer !== 0) label([b.c.x, b.top + 0.15, b.c.z], `L${b.layer}`, col);
    }
    // what pushes and is no body (the player): its circle on the ground
    for (const p of c?.pushers ?? []) if (!(p as { own?: unknown }).own) ring(new Vector3(p.pos.x, p.pos.y + 0.05, p.pos.z), p.radius, "y", PHYS_COLORS.player, 2);
    const sw = (k: keyof typeof PHYS_COLORS, text: string) => `<span style="color:${PHYS_COLORS[k]}">■</span> ${text}`;
    const nb = counts.resting + counts.moving + counts.falling + counts.tipping + counts.kinematic;
    legend.innerHTML = `<b>Physics Debugger</b> · ${nb} bodies<br>${sw("resting", `resting ${counts.resting}`)} &nbsp;${sw("moving", `moving ${counts.moving}`)} &nbsp;${sw("falling", `falling ${counts.falling}`)} &nbsp;${sw("tipping", `tipping ${counts.tipping}`)} &nbsp;${sw("kinematic", `kinematic ${counts.kinematic}`)}<br>${sw("wall", `walls ${counts.walls}`)} &nbsp;${sw("trigger", `triggers ${counts.triggers}`)} &nbsp;${sw("rope", `ropes ${counts.ropes}`)} &nbsp;${sw("hinge", `hinges ${counts.hinges}`)} &nbsp;${sw("player", "player")}${c ? "" : "<br>no components in this game"}`;
  };
  o.scene.onAfterRenderObservable.add(draw);
  return { button, on: () => shown, toggle, probe: () => ({ on: shown, counts: { ...counts } }) };
}
