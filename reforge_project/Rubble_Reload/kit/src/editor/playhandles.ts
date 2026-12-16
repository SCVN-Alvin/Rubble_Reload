// Kit. Dev only: the edit mode's transform tools in the play-test (?play), on the object the Inspector while playing
// shows (Tyler, 2026-11-26: "update lại tool kéo, xoay, scale giống với trong editor lúc chưa play"). The same tool
// column (Hand, Move, Rotate, Scale, Transform: Q W E R Y), the same handles (Babylon's gizmos with the edit mode's plane
// squares and screen square, a fixed size on screen), Local / Global (X), and snapping while ⌘ / Ctrl is held, by the
// edit mode's own steps. A press on a handle is the handle's, never a touch on the game (the joystick stays still).
//
// A turn works on an object whose world scale is not uniform too (a fence scaled 0.55 × 0.45 × 0.5): Babylon's rings
// refuse to turn such an object while they follow its own axes (Local), and said so only in the console; there the
// rings stand square to the world for that object, as the edit mode's do (rotateRings below).
//
// Basic (Tyler, 2026-11-26: "Cho Basic có tay cầm trong play mode, chọn object qua Hierarchy"): Basic's own handles, as
// its edit mode has them: the ground's arrows and square with the up arrow lifted, the upright ring, the whole-object
// scale box drawn big enough to aim at, no screen square, Basic's tips; on its grid (half a unit, a turn by 45°) unless
// ⌘ / Ctrl is held; no Local / Global.
import type { Scene } from "@babylonjs/core/scene";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { GizmoManager } from "@babylonjs/core/Gizmos/gizmoManager";
import type { IRotationGizmo } from "@babylonjs/core/Gizmos/rotationGizmo";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { planeHandles } from "./gizmoplanes";
import { screenHandle } from "./screenhandle";
import { TOOL_ICONS, TOOL_TIPS, TOOL_TIPS_BASIC, type Mode } from "./ui";

const RING_PX = 60; // the edit mode's: a ring about 60 px across its radius, whatever the window
const TOOL_KEY = "pk-pi-tool", LOCAL_KEY = "pk-pi-local", SNAP_KEY = "pk-edit-snap";
const CSS = `
.pk-ptools { position: fixed; z-index: 30; display: none; flex-direction: column; gap: 2px; padding: 3px; border: 1px solid #3d464f; border-radius: 6px; background: rgba(22, 26, 30, .85); font: 12px/1.4 system-ui, sans-serif; color: #e8ecef; }
.pk-ptools.on { display: flex; }
.pk-ptools button { width: 30px; height: 28px; padding: 0; display: flex; align-items: center; justify-content: center; font: 600 10px system-ui, sans-serif; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 4px; cursor: pointer; }
.pk-ptools button.on { background: #b07d10; border-color: #d39a1c; color: #111; }
.pk-ptools button:hover:not(.on) { background: #3a434c; border-color: #56616c; }
.pk-ptools .sep { height: 1px; background: #3d464f; margin: 3px 2px; }
.pk-ptools svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.pk-ptip { position: fixed; z-index: 32; display: none; transform: translateY(-50%); padding: 6px 9px; font: 12px/1.4 system-ui, sans-serif; color: #e8ecef; background: #0e1114; border: 1px solid #4a545e; border-radius: 5px; box-shadow: 0 4px 14px rgba(0, 0, 0, .45); white-space: nowrap; pointer-events: none; }
.pk-ptip .head { display: flex; gap: 8px; align-items: center; } .pk-ptip b { color: #f0c65a; }
.pk-ptip kbd { font: 11px/1 ui-monospace, monospace; padding: 2px 5px; border: 1px solid #4a545e; border-bottom-width: 2px; border-radius: 3px; }
.pk-ptip .what { margin-top: 3px; color: #9aa5b0; font-size: 11px; }
`;
/** a world scale that is not the same on the three axes: Babylon's Local rings will not turn it (they check to 1e-3) */
const uneven = (t: TransformNode) => { const s = new Vector3(); t.computeWorldMatrix(true).decompose(s); const a = Math.abs(s.x), b = Math.abs(s.y), c = Math.abs(s.z); return Math.abs(a - b) > 1e-3 || Math.abs(a - c) > 1e-3; };
/** the rings follow the object's axes in Local, unless its world scale is uneven: then square to the world, so a turn
 * still turns it (the edit mode's rings too, editor.ts); never switched in the middle of a drag */
export function rotateRings(rg: IRotationGizmo | null | undefined, node: TransformNode | null, isLocal: boolean) {
  if (rg && !rg.isDragging) rg.updateGizmoRotationToMatchAttachedMesh = isLocal && !(node && uneven(node));
}
const KEYS: Record<Mode, string> = { hand: "Q", move: "W", rotate: "E", scale: "R", rect: "T", all: "Y" };
const TIPS: Record<Mode, [string, string]> = { hand: ["Hand Tool", "No handles: the game takes every press"], move: TOOL_TIPS.move, rotate: TOOL_TIPS.rotate, scale: TOOL_TIPS.scale, rect: TOOL_TIPS.rect, all: TOOL_TIPS.all };
const TIPS_BASIC: Record<Mode, [string, string]> = { hand: ["Hand", "No handles: the game takes every touch"], move: TOOL_TIPS_BASIC.move, rotate: TOOL_TIPS_BASIC.rotate, scale: TOOL_TIPS_BASIC.scale, rect: TOOL_TIPS_BASIC.rect, all: TOOL_TIPS_BASIC.all };
const Y_ARROW_LIFT = 0.045; // Basic's: the up arrow starts a little above the middle, as the edit mode's (editor.ts)

export interface PlayHandles {
  /** the column and the handles shown (the Inspector open) or not */
  show(on: boolean): void;
  /** the object the handles are on now changed (or none) */
  refresh(): void;
  /** a drag of a handle is going on */
  busy(): boolean;
  /** the tool in hand, as the undo names its step ("Move", "Rotate", "Scale") */
  toolName(): string;
  gizmos: GizmoManager;
}

export function playHandles(h: { scene: Scene; canvas: HTMLCanvasElement;
  /** Basic's handles, grid and tips (the edit mode's Basic) */
  basic?: boolean;
  /** the object the handles go on (null: none) */
  target(): TransformNode | null;
  /** the game is paused: a drag draws its frame itself */
  paused(): boolean; redraw(): void;
  /** a drag began, moved, ended (one change, recorded at the end) */
  start(): void; moved(): void; end(): void }): PlayHandles {
  if (!document.getElementById("pk-ptools-css")) { const s = document.createElement("style"); s.id = "pk-ptools-css"; s.textContent = CSS; document.head.append(s); }
  const { scene, canvas } = h;
  let mode: Mode = "move", local = true, shown = false, snapHeld = false;
  try {
    const k = sessionStorage.getItem(TOOL_KEY); if (k && k in KEYS) mode = k as Mode; else if (k === "none") mode = "hand";
    const l = sessionStorage.getItem(LOCAL_KEY);
    if (l !== null) local = l === "1";
    else { const st = JSON.parse(sessionStorage.getItem("pk-edit-state") ?? "null") as { local?: boolean } | null; if (typeof st?.local === "boolean") local = st.local; }
  } catch { /* the defaults */ }
  const flat = !!h.basic, tips = flat ? TIPS_BASIC : TIPS;
  const steps = { move: 0.5, rotate: 15, scale: 0.1 };
  if (flat) local = true;
  if (!flat) try { const kept = JSON.parse(localStorage.getItem(SNAP_KEY) ?? "{}") as Partial<typeof steps>; for (const k of ["move", "rotate", "scale"] as const) if (typeof kept[k] === "number" && kept[k]! > 0) steps[k] = kept[k]!; } catch { /* the defaults */ }

  // ---- the handles: the edit mode's
  const gm = new GizmoManager(scene);
  gm.usePointerToAttachGizmos = false; gm.clearGizmoOnEmptyPointerEvent = false;
  (window as unknown as { pkPlayGizmos?: GizmoManager }).pkPlayGizmos = gm; // tests and tools
  const enable = (m: Mode) => { gm.positionGizmoEnabled = m === "move" || m === "all"; gm.rotationGizmoEnabled = m === "rotate" || m === "all"; gm.scaleGizmoEnabled = m === "scale" || m === "all"; };
  for (const m of ["scale", "rotate", "move"] as Mode[]) enable(m); // all three made once, so their observables exist
  const g = gm.gizmos;
  const planes = planeHandles(scene, g.positionGizmo!, () => scene.activeCamera!);
  void planes;
  const box = (g.scaleGizmo as unknown as { _uniformScalingMesh?: TransformNode } | undefined)?._uniformScalingMesh;
  if (flat) steps.rotate = 45; // Basic's grid: half a unit, a turn by 45°
  if (box) box.scaling.setAll(flat ? 0.035 : 0.01); // the edit mode's sizes: Basic's big enough to aim at
  /** Basic's set, set again with every option change (as the edit mode's applyGizmoOptions) */
  const flatten = () => {
    if (!flat) return;
    const pg = g.positionGizmo!, rg = g.rotationGizmo!, sg = g.scaleGizmo!;
    pg.xPlaneGizmo.isEnabled = false; pg.zPlaneGizmo.isEnabled = false;
    const arrow = (pg.yGizmo as unknown as { _gizmoMesh?: TransformNode })._gizmoMesh; if (arrow) arrow.position.set(0, Y_ARROW_LIFT, 0);
    rg.xGizmo.isEnabled = false; rg.zGizmo.isEnabled = false;
    sg.xGizmo.isEnabled = false; sg.yGizmo.isEnabled = false; sg.zGizmo.isEnabled = false;
  };
  /** on the grid now: Advanced while ⌘ / Ctrl is held, Basic unless it is held (the edit mode's rule) */
  const snapNow = () => (flat ? !snapHeld : snapHeld);
  const options = () => {
    flatten();
    const snap = snapNow();
    if (g.positionGizmo) { g.positionGizmo.updateGizmoRotationToMatchAttachedMesh = local; g.positionGizmo.snapDistance = snap ? steps.move : 0; }
    if (g.rotationGizmo) { rotateRings(g.rotationGizmo, h.target(), local); g.rotationGizmo.snapDistance = snap ? (steps.rotate * Math.PI) / 180 : 0; }
    if (g.scaleGizmo) { g.scaleGizmo.updateGizmoRotationToMatchAttachedMesh = local; g.scaleGizmo.snapDistance = snap ? steps.scale : 0; }
  };
  const screen = screenHandle({
    scene, canvas, layer: gm.utilityLayer, camera: () => scene.activeCamera!,
    target: () => (shown && !flat && gm.positionGizmoEnabled ? (g.positionGizmo?.attachedNode as TransformNode | null) ?? null : null),
    gizmoRoot: () => (g.positionGizmo?.xGizmo as unknown as { _rootMesh?: TransformNode } | undefined)?._rootMesh ?? null,
    snap: () => (snapNow() ? steps.move : 0),
    start: () => { dragging = true; h.start(); },
    moved: () => { h.moved(); h.redraw(); },
    end: () => { dragging = false; h.end(); },
  });
  scene.onBeforeRenderObservable.add(() => {
    const ch = canvas.clientHeight;
    if (ch > 0) { const k = Math.min(3, Math.max(0.6, RING_PX / (0.074 * ch))); if (g.rotationGizmo) g.rotationGizmo.scaleRatio = k; if (g.positionGizmo) g.positionGizmo.scaleRatio = k; }
    if (g.rotationGizmo?.attachedNode) rotateRings(g.rotationGizmo, g.rotationGizmo.attachedNode as TransformNode, local);
  });
  let dragging = false, pressed = false;
  for (const x of [g.positionGizmo, g.rotationGizmo, g.scaleGizmo]) {
    x?.onDragStartObservable.add(() => { dragging = pressed = true; h.start(); });
    x?.onDragObservable.add(() => { h.moved(); h.redraw(); });
    x?.onDragEndObservable.add(() => { dragging = false; h.end(); });
  }
  // a press on a handle is the handle's: Babylon has heard it on the canvas (its listener came first), the game's own
  // listeners on the window (the joystick's) do not; a paused game draws the handles lit under the mouse
  canvas.addEventListener("pointerdown", (e) => { if (pressed || dragging) e.stopPropagation(); });
  for (const t of ["pointermove", "pointerup"]) canvas.addEventListener(t, (e) => {
    if (pressed || dragging) e.stopPropagation();
    if (t === "pointerup") pressed = false;
    if (shown && gm.attachedNode && h.paused()) h.redraw();
  });

  // ---- the tool column, as the edit mode's: over the game's top left (beside the Hierarchy when it is open there)
  const col = document.createElement("div"); col.className = "pk-ptools"; col.dataset.pkNotap = "";
  const tip = document.createElement("div"); tip.className = "pk-ptip";
  for (const t of ["pointerdown", "pointerup", "pointermove"]) col.addEventListener(t, (e) => e.stopPropagation());
  const hover = (b: HTMLElement, name: string, key: string, what: string) => {
    b.onmouseenter = () => {
      const head = document.createElement("div"); head.className = "head";
      const bn = document.createElement("b"); bn.textContent = name; const kb = document.createElement("kbd"); kb.textContent = key; head.append(bn, kb);
      const w = document.createElement("div"); w.className = "what"; w.textContent = what;
      tip.replaceChildren(head, w);
      const r = b.getBoundingClientRect(); tip.style.left = `${r.right + 10}px`; tip.style.top = `${r.top + r.height / 2}px`; tip.style.display = "block";
    };
    b.onmouseleave = () => { tip.style.display = "none"; };
  };
  const modeBtns = (["hand", "move", "rotate", "scale", "all"] as Mode[]).map((m) => {
    const b = document.createElement("button"); b.innerHTML = TOOL_ICONS[m]; b.setAttribute("aria-label", `${tips[m][0]} (${KEYS[m]})`);
    b.onclick = () => { setMode(m); b.blur(); }; hover(b, tips[m][0], KEYS[m], tips[m][1]); col.append(b); return [m, b] as const;
  });
  const sep = document.createElement("div"); sep.className = "sep";
  const localBtn = document.createElement("button");
  localBtn.onclick = () => { setLocal(!local); localBtn.blur(); };
  if (!flat) col.append(sep, localBtn); // Basic has no Local / Global (its edit mode neither)
  document.body.append(col, tip);
  const paint = () => {
    for (const [m, b] of modeBtns) b.classList.toggle("on", m === mode);
    localBtn.textContent = local ? "Local" : "Global"; localBtn.style.fontSize = "9px";
    localBtn.setAttribute("aria-label", local ? "Local (X)" : "Global (X)");
    hover(localBtn, local ? "Local" : "Global", "X", local ? "the handles turned as the object (click: square to the world)" : "the handles square to the world (click: turned as the object)");
  };
  const place = () => {
    const ph = document.querySelector<HTMLElement>(".pk-ph.on"), r = ph?.getBoundingClientRect();
    col.style.left = `${r && r.left < 60 && r.top < 200 ? Math.round(r.right + 8) : 8}px`; col.style.top = "44px";
  };
  setInterval(() => { if (shown) place(); }, 300);

  const attach = () => {
    const t = shown && mode !== "hand" ? h.target() : null;
    enable(mode); options();
    if (gm.attachedNode !== t) gm.attachToNode(t);
    h.redraw();
  };
  const setMode = (m: Mode) => { mode = m; try { sessionStorage.setItem(TOOL_KEY, m); } catch { /* this tab only */ } paint(); attach(); };
  const setLocal = (on: boolean) => { local = on; try { sessionStorage.setItem(LOCAL_KEY, on ? "1" : "0"); } catch { /* this tab only */ } paint(); options(); h.redraw(); };
  // the edit mode's keys while the column shows: Q W E R Y, X; ⌘ / Ctrl held snaps (not while typing in a field)
  const typing = (e: KeyboardEvent) => !!(e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]");
  const held = (e: KeyboardEvent) => { const v = e.metaKey || e.ctrlKey; if (v !== snapHeld) { snapHeld = v; options(); } };
  addEventListener("keyup", held);
  addEventListener("keydown", (e) => {
    held(e);
    if (!shown || e.metaKey || e.ctrlKey || e.altKey || e.repeat || typing(e)) return;
    const m = ({ KeyQ: "hand", KeyW: "move", KeyE: "rotate", KeyR: "scale", KeyY: "all" } as Record<string, Mode>)[e.code];
    if (m) { e.preventDefault(); setMode(m); } else if (e.code === "KeyX" && !flat) { e.preventDefault(); setLocal(!local); }
  });
  paint();
  return {
    gizmos: gm,
    show(on) { shown = on; col.classList.toggle("on", on); if (on) place(); else tip.style.display = "none"; attach(); },
    refresh: attach,
    busy: () => dragging || screen.hovered(),
    toolName: () => (mode === "rotate" ? "Rotate" : mode === "scale" ? "Scale" : mode === "all" ? "Transform" : "Move"),
  };
}
