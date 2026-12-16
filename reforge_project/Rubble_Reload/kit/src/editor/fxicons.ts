// Kit. Unity's gizmo icons for the FX objects (layout nodes with particles: Unity's GameObjects with a Particle System)
// in the edit mode's Scene view: the particle icon and the name at each node, a click selects one (Shift / ⌘ adds it),
// the selected ones lit. DOM marks over the canvas, placed through the camera's viewport and hidden outside the view
// (behind the panels). The same icon marks them in the hierarchy (ui.ts).
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { screenPoint } from "./vertexsnap";
import { editMode } from "./basic";

export interface EffectIconsHost {
  scene: Scene; canvas: HTMLCanvasElement; camera(): Camera;
  /** the FX objects to show (none in the Game view) and a click on one */
  objects(): { path: string; name: string; at: Vector3; selected: boolean }[];
  pick(path: string, add: boolean): void;
  /** the icon's size in pixels (the Gizmos menu's Icon size; 20) and whether the names show beside the icons (a selected
   * one's always does: it carries the particles alive) */
  size?(): number; names?(): boolean;
  /** another icon than the particle one (an empty object's marker) */
  svg?: string;
}

// a burst of particles in a circle (Unity's Particle System icon is a spark of dots)
export const FX_ICON = `<svg viewBox="0 0 20 20" width="20" height="20"><circle cx="10" cy="10" r="9" fill="#1b2026" stroke="currentColor" stroke-width="1.5"/>
<circle cx="10" cy="10" r="2.2" fill="currentColor"/><circle cx="10" cy="4.6" r="1.3" fill="currentColor"/><circle cx="10" cy="15.4" r="1.3" fill="currentColor"/>
<circle cx="4.6" cy="10" r="1.3" fill="currentColor"/><circle cx="15.4" cy="10" r="1.3" fill="currentColor"/><circle cx="6.2" cy="6.2" r=".9" fill="currentColor"/>
<circle cx="13.8" cy="6.2" r=".9" fill="currentColor"/><circle cx="6.2" cy="13.8" r=".9" fill="currentColor"/><circle cx="13.8" cy="13.8" r=".9" fill="currentColor"/></svg>`;
const CSS = `.ed-fxicon { position: fixed; z-index: 5; display: none; align-items: center; gap: 4px; margin: -10px 0 0 -10px; pointer-events: none; font: 11px system-ui, sans-serif; color: #c9d1d8; }
.ed-fxicon svg { flex: none; filter: drop-shadow(0 0 1px rgba(0, 0, 0, .9)); pointer-events: auto; cursor: pointer; }
/* behind something solid: the mark is still drawn, dimmed, but the click belongs to what is in front of it */
.ed-fxicon.behind { opacity: .45; }
.ed-fxicon.behind svg { pointer-events: none; }
.ed-fxicon span { padding: 1px 5px; border-radius: 3px; background: rgba(14, 17, 20, .82); color: #c9d1d8; white-space: nowrap; }
.ed-fxicon.sel { color: #ffcf5a; }`;

export function effectIcons(h: EffectIconsHost) {
  const css = document.createElement("style"); css.textContent = CSS; document.head.append(css);
  const make = () => { const e = document.createElement("div"); e.className = "ed-fxicon"; e.innerHTML = (h.svg ?? FX_ICON) + "<span></span>"; document.body.append(e); return e; };
  const objs = new Map<string, HTMLElement>(); // the FX objects' icons, by path
  const s = new Vector3();
  /** Is something solid between the camera and this effect's point? The mark is a 20 px button over the canvas and it
   * used to take every click that landed on it, so a crate standing in front of an effect could not be picked at all
   * (Tyler, 2026-11-19: a walk through Basic found the starter's own crate behind the dust puff). A mark that is behind
   * something lets the click through to the view instead, and says so by going dim.
   * Basic only: there the right column lists models alone and an effect is not a thing a person edits, so what stands
   * in front of it should take the click. The Advanced editor keeps Unity's rule — the icon wins — because it has the
   * hierarchy to pick an effect that is buried inside something.
   * The test costs a ray each, so it runs for the marks on screen a few times a second, not every frame. */
  const solid = (m: AbstractMesh) => m.isVisible && m.isPickable && !/^edit:/.test(m.name);
  const OCCLUDE_MS = 180;
  let lastTest = 0;
  const behind = (at: Vector3, x: number, y: number) => {
    if (editMode() !== "basic") return false;
    const r = h.canvas.getBoundingClientRect();   // the scene picks in the canvas's own CSS pixels, as it does elsewhere
    const hit = h.scene.pick(x - r.left, y - r.top, solid, false, h.camera());
    if (!hit?.hit) return false;
    return hit.distance < Vector3.Distance(h.camera().globalPosition, at) - 0.05;
  };
  /** the part of the window the view shows: between the panels and inside the camera's viewport */
  const area = () => {
    const r = h.canvas.getBoundingClientRect(), vp = h.camera().viewport;
    let left = r.left + vp.x * r.width, right = left + vp.width * r.width, top = r.top + (1 - vp.y - vp.height) * r.height, bottom = top + vp.height * r.height;
    const box = (q: string) => document.querySelector(q)?.getBoundingClientRect();
    left = Math.max(left, box(".ed-left")?.right ?? -1e9); right = Math.min(right, box(".ed-right")?.left ?? 1e9);
    top = Math.max(top, box(".ed-bar")?.bottom ?? -1e9, box(".ed-viewbar")?.bottom ?? -1e9); bottom = Math.min(bottom, box(".ed-status")?.top ?? 1e9);
    return { r, left, right, top, bottom };
  };
  const lastAt = new Map<string, Vector3>(); // where each effect was last drawn, for the check a click makes
  const objIcon = (path: string) => {
    let e = objs.get(path);
    if (!e) {
      e = make(); objs.set(path, e);
      e.querySelector("svg")!.addEventListener("pointerdown", (ev) => {
        // the class may be a moment stale (the test runs a few times a second): ask again before taking the click
        if (behind(lastAt.get(path) ?? s, ev.clientX, ev.clientY)) { e!.classList.add("behind"); return; }
        ev.stopPropagation(); ev.preventDefault(); h.pick(path, ev.shiftKey || ev.metaKey || ev.ctrlKey);
      });
    }
    return e;
  };
  h.scene.onAfterRenderObservable.add(() => {
    const a = area(), list = h.objects(), seen = new Set<string>();
    const test = performance.now() - lastTest > OCCLUDE_MS;
    if (test) lastTest = performance.now();
    for (const o of list) {
      const e = objIcon(o.path); seen.add(o.path);
      lastAt.set(o.path, o.at);
      screenPoint(o.at, h.camera(), h.canvas, s);
      const x = a.r.left + s.x, y = a.r.top + s.y, inside = s.z > 0 && x >= a.left && x <= a.right && y >= a.top && y <= a.bottom;
      e.style.display = inside ? "flex" : "none";
      if (!inside) continue;
      e.style.left = `${x}px`; e.style.top = `${y}px`; e.classList.toggle("sel", o.selected);
      const px = h.size?.() ?? 20, svg = e.firstElementChild as SVGElement;
      if (svg.getAttribute("width") !== String(px)) { svg.setAttribute("width", String(px)); svg.setAttribute("height", String(px)); e.style.margin = `${-px / 2}px 0 0 ${-px / 2}px`; }
      if (test) e.classList.toggle("behind", behind(o.at, x, y));
      // the tooltip is the path in the Advanced editor, where a path is how an object is named; Basic says the name
      const span = e.lastElementChild as HTMLElement;
      if (span.textContent !== o.name) { span.textContent = o.name; e.title = editMode() === "basic" ? o.name : o.path; }
      const named = o.selected || (h.names?.() ?? true);
      if ((span.style.display !== "none") !== named) span.style.display = named ? "" : "none";
    }
    for (const [p, e] of objs) if (!seen.has(p)) e.style.display = "none";
  });
}
