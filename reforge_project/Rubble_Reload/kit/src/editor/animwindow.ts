// Kit. Dev only: Unity's Animation window for the edit mode.
// - The model's clips (a rig's glb, or the clips its nodes take, editor.ts animClips) are shown as Unity shows an imported
//   clip: read only, Play / Pause / Stop, Loop and Speed, a ruler with a playhead to drag, a row of keys per node.
// - The object's own clips (scene/keyclips.ts: each clip a file, assets/animations/<name>.anim, a state of the object's
//   Animator Controller, assets/animations/<controller>.controller, as Unity's Create New Clip makes them) are edited here:
//   Add Property (the object's or a child's Position, Rotation, Scale, Active), keys in the Dope Sheet (double-click a row
//   adds one, drag moves the chosen keys, Delete removes them, a row's value field keys the playhead), the same keys as
//   curves in the Curves tab (drag a key, Shift for the value only; its tangent handles; right-click: Clamped Auto, Flat,
//   Linear, Delete), Copy / Cut / Paste of keys (⌘C / ⌘X / ⌘V, the right-click menus: pasted at the playhead or where
//   the lane was clicked, their spacing kept, into the same properties of this clip or another's, or into the one row
//   chosen when they came from one property), Add Key (every property at the playhead) and Record (a move of the object or a child, by the gizmo or
//   the Inspector, is keyed at the playhead instead of moving it). Every edit is one undo step and saves with the scene.

import { at, autoTangents, type CurveKey } from "../fx/particledef";
import { clipLength, eventsBetween, isLookProp, sampleTrack, type AnimEvent, type KeyClip, type KeyProp, type KeyTrack, type NodeAnim } from "../scene/keyclips";
import type { TRS } from "./serialize";
import { Quaternion } from "@babylonjs/core/Maths/math.vector";
import { dockable, type DockApi } from "./floatwin";

/** what the window asks the edit mode */
export interface AnimHost {
  /** the selected object's path and name, or null */
  selected(): { path: string; name: string } | null;
  clips(path: string): { name: string; seconds: number }[];
  /** the model's clip previewed on the window's object (`path`: the locked one; none: the selection) */
  play(name: string, loop: boolean, speed: number, path?: string): void;
  stop(): void;
  seek(seconds: number): void;
  /** go on from where the preview is paused */
  resume(): void;
  state(): { name: string; path: string; t: number; length: number; playing: boolean } | null;
  /** the clip being previewed: each node it moves and its keys (seconds from the clip's start) */
  tracks(): { node: string; props: string[]; keys: number[] }[];
  /** select the scene's object of that node name under the selection, when there is one */
  selectNode(name: string): void;
  /** the object's clips (its Animator Controller's states; null: no controller yet) and the controller's name, or why it
   * cannot have any (a prefab's part) */
  own(path: string): { anim: NodeAnim | null; controller: string | null; why?: string };
  /** a new clip file, a state of the object's controller (the controller and its Animator made when it has none) */
  create(path: string, name: string, fromModel?: string): KeyClip | null;
  /** Retarget from another character (retarget.ts): the other humanoid characters' objects and their clips ("glb:" the
   * model's, "own:" their own), and one of them made a clip of this object's (its bones paired by their part) */
  retargetSources?(path: string): { object: string; name: string; clips: { key: string; name: string; seconds: number }[] }[];
  retarget?(path: string, name: string, from: string, key: string, keepFeet: boolean, feetIK?: boolean): KeyClip | null;
  /** a clip of assets/animations can play on the object (the nodes it keys are under it) */
  fits?(path: string, name: string): boolean;
  /** a model (glb) clip's keys as a clip, to show it read only as the object's own are (its bones under the object); or
   * why it cannot be */
  modelClip?(path: string, name: string): KeyClip | string;
  /** every clip in assets/animations, by name */
  library(): string[];
  /** the controller's states: a clip added, one taken out (its file stays), the default (played from the start) */
  addState(path: string, name: string): void;
  removeState(path: string, name: string): void;
  setDefault(path: string, name: string | null): void;
  /** an edit of the object's clips is done (`live`: a drag goes on; the step is recorded when it ends) */
  changed(path: string, live: boolean, what: string): void;
  /** pose the object's nodes at a time of its clip (the edit view only); `rest` puts every node back as it was */
  pose(path: string, clip: KeyClip, t: number): void;
  rest(): void;
  /** the object and the nodes under it, as paths below it ("" the object itself) */
  parts(path: string): string[];
  /** a node's value now (a key added at the playhead takes it); Rotation in degrees */
  value(path: string, prop: KeyProp, axis: 0 | 1 | 2): number;
  /** the node has a renderer of its own whose look a clip can key (colour, emission, alpha, on / off) */
  hasLook?(path: string): boolean;
  /** Adjust: a layer over the clip that plays (editor.ts): bones turned or moved (FK, IK) while it plays become offsets on
   * every frame; on / off, how many parts it changes, Apply (written into the clip) and Discard */
  adjust?: { on(): boolean; toggle(): void; count(): number; apply(): void; discard(): void };
  /** Mirror Pose: the object's character can be mirrored (left and right bones), and the pose at the playhead mirrored */
  mirror?: { can(path: string): boolean; run(path: string): void };
  /** Onion skin: the poses a few frames before and after the playhead drawn faint, the hands' and feet's paths */
  onion?: { on(): boolean; toggle(): void };
  /** a model (glb) clip's Animation Events, kept in the object's Animator Controller (null: it has none, `why`) */
  clipEvents?(path: string, clip: string): { list(): AnimEvent[]; set(list: AnimEvent[]): void } | { why: string };
  /** a line in the editor's status bar */
  status?(msg: string): void;
  /** the Project panel's tabs, where the window docks (floatwin.ts) */
  dock?(): DockApi | null;
}

/** the keys copied (⌘C / ⌘X): each with its property (the node under the object, the property, the axis), its time from
 * the first one copied and its value and slopes; kept across objects and clips (this page) */
let copied: { path: string; prop: KeyProp; axis?: 0 | 1 | 2; t: number; key: CurveKey }[] = [];

const CSS = `
.pk-anim { position: fixed; z-index: 12; display: none; flex-direction: column; background: #1b2025; border: 1px solid #3d464f; border-radius: 5px;
  box-shadow: 0 6px 18px rgba(0,0,0,.45); font: 12px system-ui, sans-serif; color: #e8ecef; overflow: hidden; outline: none; }
.pk-anim.on { display: flex; }
.pk-anim .hd { display: flex; align-items: center; gap: 5px; padding: 5px 8px; border-bottom: 1px solid #2c333a; background: #20262c; flex-wrap: wrap; }
.pk-anim .hd b { font-weight: 600; margin-right: 2px; } .pk-anim .hd .who { color: #9ad0ff; max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pk-anim .hd .sp { flex: 1; }
.pk-anim select, .pk-anim input[type=number] { font: inherit; color: inherit; background: #12161a; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 4px; }
.pk-anim button { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 7px; cursor: pointer; }
.pk-anim button:hover { background: #36404a; } .pk-anim button:disabled { opacity: .4; cursor: default; }
.pk-anim button.lock { background: none; border: 0; padding: 0 3px; opacity: .55; } .pk-anim button.lock:hover { opacity: 1; background: none; }
.pk-anim button.lock.on { opacity: 1; color: #f0c65a; }
.pk-anim button.rec.on { background: #8a2626; border-color: #c94040; } .pk-anim .x { background: none; border: 0; color: #8a96a3; }
.pk-anim .tabs { display: flex; } .pk-anim .tabs button { border-radius: 0; } .pk-anim .tabs button:first-child { border-radius: 3px 0 0 3px; }
.pk-anim .tabs button:last-child { border-radius: 0 3px 3px 0; border-left: 0; } .pk-anim .tabs button.on { background: #3a6ea5; border-color: #4f86c0; }
.pk-anim .body { position: relative; flex: 1; overflow: auto; }
.pk-anim.rec-on .body { box-shadow: inset 0 0 0 2px #a83232; }
.pk-anim .ruler { position: sticky; top: 0; z-index: 4; height: 20px; background: #20262c; border-bottom: 1px solid #2c333a; cursor: ew-resize; }
.pk-anim .row { display: flex; height: 18px; border-bottom: 1px solid #22282e; }
.pk-anim .row.grp { background: #1f252b; }
.pk-anim .row.node { background: #182027; } .pk-anim .row.node .nm { background-color: #182027; color: #e8ecef; font-weight: 600; }
.pk-anim .row.node .key { background: #6f7b86; }
.pk-anim label { white-space: nowrap; }
.pk-anim .nm { box-sizing: border-box; position: sticky; left: 0; z-index: 1; flex: none; padding: 0 6px; line-height: 18px; background: inherit; background-color: #1b2025; color: #c9d1d8;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; border-right: 1px solid #2c333a; display: flex; gap: 4px; align-items: center; }
.pk-anim .row.grp .nm { background-color: #1f252b; }
.pk-anim .nm:hover { color: #9ad0ff; } .pk-anim .nm.chosen { color: #fff; background-color: #2a4766; }
.pk-anim .nm .t { flex: 1; overflow: hidden; text-overflow: ellipsis; }
.pk-anim .nm input { width: 66px; flex: none; font: 11px ui-monospace, monospace; padding: 0 3px; height: 15px; }
.pk-anim .nm .ax { width: 10px; font-weight: 600; } .pk-anim .ax0 { color: #ff7b7b; } .pk-anim .ax1 { color: #7bd88f; } .pk-anim .ax2 { color: #6ab0ff; }
.pk-anim .lane { position: relative; flex: 1; cursor: crosshair; overflow: hidden; }
.pk-anim .key { position: absolute; top: 5px; width: 7px; height: 7px; margin-left: -3.5px; background: #b8c2cc; transform: rotate(45deg); }
.pk-anim .own .key { cursor: grab; } .pk-anim .key.sel { background: #4fa3ff; outline: 1px solid #cfe6ff; } .pk-anim .row.grp .key { background: #8a96a3; }
.pk-anim .row.grp .key.sel { background: #3a83d6; }
.pk-anim .nm input.sw { width: 22px; height: 14px; padding: 0; border: 1px solid #3d464f; background: none; cursor: pointer; }
.pk-anim .nm.missing .t { color: #e0c050; }
.pk-anim .row.evr { background: #1d2329; height: 20px; } .pk-anim .row.evr .nm { background-color: #1d2329; }
.pk-anim .row.evr .nm input { width: 62px; } .pk-anim .row.evr .nm button { padding: 0 5px; font-size: 11px; }
.pk-anim .ev { position: absolute; top: 3px; width: 5px; height: 13px; margin-left: -2.5px; background: #e8ecef; border-radius: 1px; cursor: grab; }
.pk-anim .ev.sel { background: #4fa3ff; outline: 1px solid #cfe6ff; }
.pk-anim .head { position: absolute; top: 0; bottom: 0; width: 1px; background: #f0a050; pointer-events: none; z-index: 3; }
.pk-anim .endline { position: absolute; top: 0; bottom: 0; width: 1px; background: #4a545e; pointer-events: none; }
.pk-anim .empty { padding: 14px; color: #8a96a3; } .pk-anim .empty button { margin-left: 6px; }
.pk-anim .addp { padding: 4px 6px; }
.pk-anim .note { padding: 3px 8px; color: #6f7b86; font-size: 11px; border-top: 1px solid #2c333a; }
.pk-anim svg.graph { position: absolute; top: 20px; display: block; background: #15191d; touch-action: none; user-select: none; cursor: crosshair; }
.pk-anim-menu { position: fixed; z-index: 30; background: #20262c; border: 1px solid #3d464f; border-radius: 4px; padding: 3px 0; font: 12px system-ui, sans-serif; color: #e8ecef;
  box-shadow: 0 6px 18px rgba(0,0,0,.45); max-height: 60vh; overflow: auto; min-width: 160px; }
.pk-anim-menu div { padding: 3px 12px; cursor: pointer; white-space: nowrap; } .pk-anim-menu div:hover { background: #3a6ea5; }
.pk-anim-menu div.h { color: #8a96a3; cursor: default; font-size: 11px; padding-top: 5px; } .pk-anim-menu div.h:hover { background: none; }
`;

export interface AnimWindow {
  toggle(on?: boolean): void; isOpen(): boolean; onToggle?: (on: boolean) => void;
  /** a clip plays in it now (its ▶: the object's own clip, or a model's) */
  playing(): boolean;
  /** Record is on and the move is of the object or under it: keyed at the playhead (true), else the edit mode moves it */
  recordTRS(path: string, before: TRS, after: TRS): boolean;
  /** a move of this node now would be keyed (Record on, an editable clip shown, the node the object or under it) */
  willRecord(path: string): boolean;
  /** Record is on and the node is the object or under it: a property's new values (per axis; one for active, alpha,
   * visible) keyed at the playhead (true; a new property also keyed at 0 with its value before), else not keyed */
  recordValue(path: string, prop: KeyProp, before: number[], after: number[], live?: boolean): boolean;
  /** the object's clips changed outside (an undo): shown again */
  refresh(): void;
  /** opened on the selected object, on that clip (none: the one shown, else the controller's default) */
  open(clip?: string): void;
  /** the object the window shows ("" none) */
  objectPath(): string;
  /** the clip shown (its own playhead, length, frames per second, looped, playing), or none */
  clipInfo(): { name: string; t: number; len: number; fps: number; loop: boolean; playing: boolean; edits: number } | null;
  /** the clip shown posed at each time in turn (`each` reads the pose), then at the playhead again; false: no clip */
  sampleAt(times: number[], each: (t: number) => void): boolean;
  /** test hook: the clip shown (its keys as the window holds them) */
  clipShown(): KeyClip | null;
  /** the Inspector's Transform fields of a node under the window's object, as Unity tints them: "anim" a value the clip
   * shown keys (blue), "edit" one that differs from the clip at the playhead while it is still (yellow); null: the window
   * is closed or the node is not under its object (no tint) */
  fieldTint(path: string, v: TRS): Record<"pos" | "rot" | "scl", ("anim" | "rec" | "edit" | null)[]> | null;
  /** the clip's own playback held still (a drag of Adjust going on), then on from where it was */
  hold(on: boolean): void;
  /** Adjust's layer written into the clip shown, on each of its frames (a model's clip: into an editable copy first): the
   * nodes it changes (their turn, their place), `layer` putting it on the pose the clip gives, `read` a node's place and
   * turn then; what was done */
  applyAdjust(parts: Map<string, { rot: boolean; pos: boolean }>, layer: () => void, read: (path: string) => TRS | null): string;
}

const PROPS: [KeyProp, string][] = [["pos", "Position"], ["rot", "Rotation"], ["scl", "Scale"], ["active", "Active"]];
/** Unity's Mesh Renderer and material properties a clip keys (the object's own material: World.look) */
const LOOK_PROPS: [KeyProp, string][] = [["visible", "Renderer Enabled"], ["color", "Material Color"], ["emission", "Material Emission"], ["alpha", "Material Alpha"], ["uv", "Texture Offset"]];
const PROP_NAME = Object.fromEntries([...PROPS, ...LOOK_PROPS]) as Record<KeyProp, string>;
/** a property with one value (no axes) and one held key to key (a step) */
const single = (p: KeyProp) => p === "active" || p === "alpha" || p === "visible";
const stepped = (p: KeyProp) => p === "active" || p === "visible";
const axisName = (p: KeyProp, a: number) => (p === "color" || p === "emission" ? "rgb" : p === "uv" ? "uv" : "xyz")[a];
/** a property's axes: none (one value), u and v, else x y z (r g b) */
const axesOf = (p: KeyProp): (0 | 1 | 2 | undefined)[] => (single(p) ? [undefined] : p === "uv" ? [0, 1] : [0, 1, 2]);
const COLORS = ["#ff7b7b", "#7bd88f", "#6ab0ff"];
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
/** a turn read from a quaternion (−180…180) put next to the clip's own value: the shortest way from `ref`, so a turn
 * past ±180° keeps going (170 → 190, never 170 → −170, which would spin back the long way) */
const nextTo = (ref: number, v: number) => { let d = (v - ref) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return ref + d; };
const OPEN_KEY = "pk-anim-open", LOCK_KEY = "pk-anim-lock";

export function animationWindow(h: AnimHost): AnimWindow {
  if (!document.getElementById("pk-anim-css")) { const s = document.createElement("style"); s.id = "pk-anim-css"; s.textContent = CSS; document.head.append(s); }
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const NS = "http://www.w3.org/2000/svg";
  const svgEl = <K extends keyof SVGElementTagNameMap>(tag: K, a: Record<string, string | number> = {}) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); return e; };
  const box = el("div", "ed pk-anim"); box.tabIndex = -1;
  // the body's height (the Curves graph fills it): read when the rows are built, a resize builds them again
  const bodyH = () => Math.max(120, body.clientHeight);
  const who = el("span", "who", "—"), clip = el("select") as HTMLSelectElement;
  const play = el("button", "", "▶"), stop = el("button", "", "■"), loop = el("input") as HTMLInputElement, speed = el("input") as HTMLInputElement, time = el("span", "", "");
  const dupModel = el("button", "", "Editable copy");
  dupModel.title = "an editable copy of this model clip (its glb's, read only): every bone's keys in a clip of your own (⌘D, Unity's duplicate of an imported clip)";
  const rec = el("button", "rec", "●"), addKey = el("button", "", "◆+"), addEv = el("button", "", "▮+"), onStart = el("input") as HTMLInputElement, delClip = el("button", "", "Remove from controller");
  loop.type = "checkbox"; loop.checked = true; speed.type = "number"; speed.step = "0.1"; speed.min = "0.1"; speed.value = "1"; speed.style.width = "46px";
  onStart.type = "checkbox";
  play.title = "play / pause the clip on the selected object (the edit view only: nothing is saved)"; stop.title = "stop: the pose comes back";
  const RECORD_TIP = "Record: a move of the object or a child (the gizmo, the Inspector) is keyed at the playhead instead of moving it";
  rec.title = RECORD_TIP;
  addKey.title = "Add Key: every property of the clip keyed at the playhead with its value now";
  addEv.title = "Add Event: an Animation Event at the playhead (the game's keyClips.onEvent gets its name and text as the clip passes it)";
  delClip.title = "take this clip out of the object's Animator Controller (its file stays in assets/animations; one undo step)";
  const loopLab = el("label"); loopLab.style.cssText = "display:flex;gap:3px;align-items:center;color:#9aa5b0"; loopLab.append(loop, "Loop");
  const startLab = el("label"); startLab.style.cssText = "display:flex;gap:3px;align-items:center;color:#9aa5b0"; startLab.append(onStart, "Default state");
  startLab.title = "the controller's default state: the game plays this clip, looped, from its start (Unity's orange state)";
  const dope = el("button", "on", "Dope Sheet"), curves = el("button", "", "Curves"), tabs = el("span", "tabs"); tabs.append(dope, curves);
  dope.title = "the keys on a row per property"; curves.title = "the chosen properties' values over time as curves (click rows on the left to choose)";
  const x = el("button", "x", "✕"); x.title = "close the Animation window";
  // Unity's lock: the window keeps its object while other things are selected (kept across reloads)
  const lockBtn = el("button", "lock", "🔓");
  // Adjust (a layer over the clip playing) and its Apply / Discard, shown while it has changes
  // Mirror Pose (a humanoid's pose left ↔ right at the playhead: keyed with Record) and Onion skin (frames around it faint)
  const mirrorBtn = el("button", "", "⇋ Mirror"), onionBtn = el("button", "", "Onion");
  mirrorBtn.title = "Mirror Pose: the character's pose at the playhead mirrored left ↔ right (each bone takes its partner's turn; keyed with Record, else the edit view only)";
  onionBtn.title = "Onion skin: the poses a few frames before (red) and after (green) the playhead drawn faint, and the hands' and feet's paths over the clip";
  mirrorBtn.onclick = () => h.mirror?.run(path); onionBtn.onclick = () => h.onion?.toggle();
  if (!h.mirror) mirrorBtn.style.display = "none"; if (!h.onion) onionBtn.style.display = "none";
  const adj = el("button", "", "Adjust"), adjApply = el("button", "", "Apply"), adjDrop = el("button", "", "Discard");
  adj.title = "Adjust: turn or move bones (the gizmo, IK) while the clip plays: the change shows on every frame of it, nothing written until Apply";
  adjApply.title = "write the changes into this clip on each of its frames (a model's clip: into an editable copy, a clip of your own)";
  adjDrop.title = "drop the changes: the clip as it was";
  adj.onclick = () => h.adjust?.toggle(); adjApply.onclick = () => h.adjust?.apply(); adjDrop.onclick = () => h.adjust?.discard();
  if (!h.adjust) adj.style.display = "none";
  let locked: { path: string; name: string } | null = null;
  try { const k = JSON.parse(sessionStorage.getItem(LOCK_KEY) ?? "null"); if (k?.path) locked = k; } catch { /* none */ }
  const target = (): { path: string; name: string } | null => {
    if (locked && !h.parts(locked.path).length) { locked = null; showLock(); } // the object is gone: unlocked
    return locked ?? h.selected();
  };
  const showLock = () => {
    lockBtn.textContent = locked ? "🔒" : "🔓"; lockBtn.classList.toggle("on", !!locked);
    lockBtn.title = locked ? `locked on ${locked.name}: other selections leave this window as it is (click to unlock)` : "lock: keep this window on its object while other things are selected (Unity's lock)";
    try { sessionStorage.setItem(LOCK_KEY, JSON.stringify(locked)); } catch { /* not kept */ }
  };
  lockBtn.onclick = () => {
    if (locked) { locked = null; showLock(); h.status?.("Animation window unlocked: it follows the selection"); return; }
    const s0 = h.selected(); if (!s0) { h.status?.("select an object first, then lock the window on it"); return; }
    locked = s0; showLock(); h.status?.(`Animation window locked on ${s0.name}`);
  };
  showLock();
  const hd = el("div", "hd");
  const samples = el("input") as HTMLInputElement; samples.type = "number"; samples.min = "1"; samples.max = "120"; samples.step = "1"; samples.style.width = "44px";
  samples.title = "Samples: the clip's frames per second (keys snap to its frames, the ruler counts them); the game plays the keys in seconds";
  const samplesLab = el("label"); samplesLab.style.cssText = "display:flex;gap:3px;align-items:center;color:#9aa5b0"; samplesLab.append("Samples", samples);
  // Rotation's interpolation (Unity's Euler Angles or Quaternion): a node keyed on its three axes turns by the shortest
  // way between key times with Quaternion (no gimbal flip near ±90°)
  const rotMode = el("select") as HTMLSelectElement; rotMode.append(new Option("Euler", "euler"), new Option("Quaternion", "quaternion"));
  rotMode.style.cssText = "font:inherit;background:#12161a;color:inherit;border:1px solid #3d464f;border-radius:3px";
  rotMode.title = "Rotation between keys: Euler (each axis its own curve, Unity's default) or Quaternion (the shortest turn between key times: no gimbal flip; a node keyed on its three axes)";
  samplesLab.append(" Rotation", rotMode);
  // Animancer's ClipTransition: the fade and speed the game's code plays this clip with when it gives none
  // (keyClips.play(object, "Walk") fades in over its Fade, at its Speed); an Animator's transitions keep their own
  const numIn = (cls: string, w: number, step: string, tip: string) => { const i = el("input", cls) as HTMLInputElement; i.type = "number"; i.min = "0"; i.step = step; i.placeholder = cls === "def-fade" ? "0" : "1"; i.style.width = `${w}px`; i.title = tip; return i; };
  const defFade = numIn("def-fade", 44, "0.05", "Fade: the seconds this clip fades in over when the game's code plays it without a fade (keyClips.play(object, \"clip\")); empty: 0, a cut");
  const defSpeed = numIn("def-speed", 40, "0.1", "Speed: how fast the game's code plays this clip when it gives no speed (1 as keyed, 2 twice as fast); empty: 1");
  const playLab = el("label"); playLab.style.cssText = "display:flex;gap:3px;align-items:center;color:#9aa5b0";
  playLab.title = "how the game's code plays this clip by default (Animancer's transition): keyClips.play(object, clip) uses these; its own { fade, speed } win";
  playLab.append("Play: Fade", defFade, "s · Speed", defSpeed);
  // the playhead's frame (Unity's frame field): typed, the playhead goes to that frame exactly (a drag on the ruler snaps
  // to the nearest frame under the pointer; a key at a quarter of a cycle needs its frame)
  const frameIn = el("input") as HTMLInputElement; frameIn.type = "number"; frameIn.min = "0"; frameIn.step = "1"; frameIn.className = "frame";
  frameIn.style.cssText = "width:46px;font:inherit;background:#12161a;color:inherit;border:1px solid #3d464f;border-radius:3px;padding:1px 3px";
  frameIn.title = "the playhead's frame: type one (Enter) to go there";
  frameIn.onchange = () => {
    const f = Math.max(0, Math.round(Number(frameIn.value) || 0));
    if (ownClip()) { own.t = f / fps(); own.playing = false; pose(); built = ""; }
    else { const st = h.state(); if (st) h.seek(Math.min(st.length, f / 30)); }
  };
  hd.append(el("b", "", "Animation"), who, clip, rec, addKey, addEv, play, stop, loopLab, "×", speed, frameIn, time, samplesLab, playLab, el("span", "sp"), mirrorBtn, onionBtn, adj, adjApply, adjDrop, dupModel, startLab, delClip, tabs, lockBtn, x);
  const body = el("div", "body"), note = el("div", "note", "");
  box.append(hd, body, note);
  document.body.append(box);
  for (const t of ["pointerdown", "wheel", "keydown"]) box.addEventListener(t, (e) => e.stopPropagation());

  let open = false, path = "", built = "", recording = false, view: "dope" | "curves" = "dope";
  // the own clip's playhead and playback (the model's clips play in the edit mode's own preview)
  const own = { t: 0, playing: false, last: 0 };
  /** Adjust's drag going on: the clip's own playback still (its time kept) */
  let held = false, editCount = 0;
  const chosenKeys = new Set<CurveKey>();
  /** the Animation Event chosen (its name and text edited in the Events row) */
  let chosenEv: AnimEvent | null = null;
  let modelLast: { name: string; t: number } | null = null;
  /** the model clip (and object) last shown by itself (buildModel) */
  let autoShown = "";
  const chosenRows = new Set<string>(); // "path|prop|axis" rows whose curves the Curves tab shows (none: all)
  const collapsed = new Set<string>();
  // a drag (keys, a handle, the playhead) follows the pointer on the window: the rows are built again as it goes
  let live = false;
  const drag = (move: (m: PointerEvent) => void, up: () => void) => {
    live = true;
    const mv = (m: PointerEvent) => move(m);
    const u = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", u); live = false; up(); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", u);
  };

  const ownSel = () => (clip.value.startsWith("own:") ? clip.value.slice(4) : null);
  const ownAnim = () => (path ? h.own(path).anim : null);
  // a model clip shown as the object's own are (its keys read from the glb: the Dope Sheet, Curves, the hierarchy), read
  // only; kept until another clip, object or an edit (which it drops: the glb's keys come back)
  let modelView: { key: string; clip: KeyClip | null } | null = null;
  const modelClipView = (): KeyClip | null => {
    if (!path || !clip.value.startsWith("glb:") || !h.modelClip) return null;
    const k = `${path}|${clip.value}`;
    if (modelView?.key !== k) { const r = h.modelClip(path, clip.value.slice(4)); modelView = { key: k, clip: typeof r === "string" ? null : r }; }
    return modelView.clip;
  };
  /** the model's clip is shown: nothing in it changes (Editable copy makes one to edit) */
  const ro = () => !!modelClipView();
  const roSay = () => { h.status?.("the model's clips are read only, as Unity's imported clips: Editable copy (⌘D) makes one of your own to edit"); };
  const ownClip = (): KeyClip | null => { const n = ownSel(); return n ? ownAnim()?.clips.find((c) => c.name === n) ?? null : modelClipView(); };
  // the clip's frames per second (its Samples, Unity's sample rate): keys snap to its frames, the ruler counts them
  const fps = () => ownClip()?.sampleRate ?? 30;
  const snap = (t: number) => Math.max(0, Math.round(t * fps()) / fps());
  /** a time as Unity's ruler writes it: seconds:frames */
  const fmtT = (t: number) => { const r = fps(); let sec = Math.floor(t + 1e-6), f = Math.round((t - sec) * r); if (f >= r) { sec++; f -= r; } return `${sec}:${String(f).padStart(2, "0")}`; };
  const rowKey = (t: KeyTrack) => `${t.path}|${t.prop}|${t.axis ?? ""}`;
  const partName = (rel: string) => (rel ? rel.split("/").pop()! : target()?.name ?? "");
  const pose = () => { const c = ownClip(); if (c) h.pose(path, c, own.t); };
  /** a looping track whose last key is its first's value (a loop's pose): both keys' slopes the one across the seam (from
   * the key before the last to the key after the first), auto keys only, so the motion runs on at the same speed when the
   * clip starts again (Unity's Loop Pose; each end had its own slope, a jolt at every loop) */
  const loopSeam = (k: CurveKey[]) => {
    const n = k.length; if (n < 3) return;
    const a = k[0], z = k[n - 1];
    if (Math.abs(a[1] - z[1]) > 1e-4 || a[4] !== 1 || z[4] !== 1) return;
    const span = (k[1][0] - a[0]) + (z[0] - k[n - 2][0]); if (span <= 1e-6) return;
    const slope = Math.round(((k[1][1] - k[n - 2][1]) / span) * 1e4) / 1e4;
    a[2] = a[3] = z[2] = z[3] = slope;
  };
  const edited = (what: string, live = false) => {
    const c = ownClip(); if (!c) return;
    if (ro()) { modelView = null; built = ""; pose(); roSay(); return; } // the glb's keys again
    for (const t of c.tracks) autoTangents(t.keys);
    if (c.loop !== false) for (const t of c.tracks) loopSeam(t.keys); // a loop: no jolt where it starts again
    editCount++;
    pose(); built = "";
    h.changed(path, live, what);
    // the menu's label follows the clip's length
    const o = clip.selectedOptions[0]; if (o) o.text = `${c.name} (${clipLength(c).toFixed(2)} s)${ownAnim()?.play === c.name ? " · default" : ""}`;
  };

  // ---- the menus (Add Property, a key's tangents)
  let menuEl: HTMLElement | null = null;
  const closeMenu = () => { menuEl?.remove(); menuEl = null; };
  window.addEventListener("pointerdown", (e) => { if (menuEl && !menuEl.contains(e.target as Node)) closeMenu(); }, true);
  const menu = (items: ([string, () => void] | string)[], at: { x: number; y: number }) => {
    closeMenu();
    const m = el("div", "pk-anim-menu");
    for (const it of items) {
      if (typeof it === "string") { m.append(el("div", "h", it)); continue; }
      const d = el("div", "", it[0]); d.onclick = () => { closeMenu(); it[1](); }; m.append(d);
    }
    m.style.left = `${Math.min(at.x, window.innerWidth - 200)}px`; m.style.top = `${Math.min(at.y, window.innerHeight - 40)}px`;
    m.addEventListener("pointerdown", (e) => e.stopPropagation());
    document.body.append(m); menuEl = m;
    const r = m.getBoundingClientRect(); if (r.bottom > window.innerHeight - 4) m.style.top = `${Math.max(4, window.innerHeight - 4 - r.height)}px`;
  };

  // ---- adding keys and properties
  const setKey = (tr: KeyTrack, t: number, v: number) => {
    const k = tr.keys.find((k) => Math.abs(k[0] - t) < 1e-4);
    if (k) { k[1] = r4(v); return k; }
    const n: CurveKey = [r4(t), r4(v), 0, 0, 1]; tr.keys.push(n); tr.keys.sort((a, b) => a[0] - b[0]); return n;
  };
  const nodeOf = (rel: string) => (rel ? `${path}/${rel}` : path);
  const addProperty = (rel: string, prop: KeyProp) => {
    const c = ownClip(); if (!c) return;
    const axes = axesOf(prop);
    for (const a of axes) {
      if (c.tracks.some((t) => t.path === rel && t.prop === prop && t.axis === a)) continue;
      const v = h.value(nodeOf(rel), prop, a ?? 0);
      c.tracks.push({ path: rel, prop, ...(a === undefined ? {} : { axis: a }), keys: [[0, r4(v), 0, 0, 1]] });
    }
    edited(`${partName(rel)} · ${PROP_NAME[prop]} added`);
  };
  /** Unity's Add Property: the object and the nodes under it as a tree (a row opened shows its properties and its
   * children), a search box over names and properties; a property the clip keys already is ticked */
  const addOpen = new Set<string>([""]);
  const addPropertyMenu = (e: MouseEvent) => {
    closeMenu();
    const c = ownClip(); if (!c) return;
    if (ro()) { roSay(); return; }
    const parts = h.parts(path).slice(0, 1000), kids = (rel: string) => parts.filter((p) => p !== rel && (rel ? p.startsWith(rel + "/") && !p.slice(rel.length + 1).includes("/") : !p.includes("/")));
    const m = el("div", "pk-anim-menu pk-addp"), inp = el("input") as HTMLInputElement, list = el("div");
    inp.placeholder = "Search: a node or a property"; inp.style.cssText = "font:inherit;color:inherit;background:#12161a;border:1px solid #3d464f;border-radius:3px;padding:3px 6px;margin:4px 6px;width:calc(100% - 12px);box-sizing:border-box";
    m.style.cssText += ";min-width:260px;width:300px;max-height:60vh;display:flex;flex-direction:column;padding:0";
    list.style.cssText = "overflow:auto;padding-bottom:4px";
    const keyed = (rel: string, p: KeyProp) => c.tracks.some((t) => t.path === rel && t.prop === p);
    const propsOf = (rel: string) => [...PROPS, ...(h.hasLook?.(nodeOf(rel)) ? LOOK_PROPS : [])];
    const draw = () => {
      list.textContent = "";
      const q = inp.value.trim().toLowerCase();
      let firstAdd: (() => void) | null = null, shown = 0;
      for (const rel of parts) {
        // found by the search: in one column, the path above it dimmed (a rig's bones sit many levels deep)
        const depth = q ? 0 : rel ? rel.split("/").length : 0, name = rel ? rel.split("/").pop()! : `${partName("")} (the object)`;
        const nameHit = !!q && name.toLowerCase().includes(q);
        const props = propsOf(rel).filter(([, label]) => !q || nameHit || label.toLowerCase().includes(q));
        if (q ? !props.length : rel && !rel.split("/").every((_, i, a) => addOpen.has(i ? a.slice(0, i).join("/") : "") )) continue;
        const open = !!q || addOpen.has(rel);
        const row = el("div", "pt"); row.style.cssText = `padding:2px 8px 2px ${8 + depth * 12}px;color:#c9d1d8;cursor:pointer;white-space:nowrap`;
        row.textContent = `${q ? "" : kids(rel).length || propsOf(rel).length ? (open ? "▾ " : "▸ ") : ""}${name}`; row.title = rel || "the object itself";
        if (q && rel.includes("/")) {
          const ups = rel.split("/").slice(0, -1), up = el("span", "", `  in ${ups.length > 2 ? "…/" : ""}${ups.slice(-2).join("/")}`);
          up.style.cssText = "color:#5f6b76;font-size:10px"; row.append(up);
        }
        row.onclick = (ev) => { ev.stopPropagation(); if (q) return; if (addOpen.has(rel)) addOpen.delete(rel); else addOpen.add(rel); draw(); };
        list.append(row); shown++;
        if (!open) continue;
        for (const [p, label] of props) {
          const done = keyed(rel, p), it = el("div", "pp"); it.style.cssText = `padding:2px 8px 2px ${22 + depth * 12}px;white-space:nowrap;${done ? "color:#6f7b86;cursor:default" : "cursor:pointer"}`;
          it.textContent = label; if (done) { it.append(el("span", "", "  ✓")); it.title = "the clip keys it already"; }
          else { const add = () => { closeMenu(); addProperty(rel, p); }; it.onclick = (ev) => { ev.stopPropagation(); add(); }; firstAdd ??= add; }
          list.append(it);
        }
      }
      if (!shown) list.append(Object.assign(el("div", "h", `nothing named "${inp.value.trim()}"`), {}));
      (m as unknown as { __first: (() => void) | null }).__first = firstAdd;
    };
    inp.oninput = () => draw();
    m.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    m.addEventListener("keydown", (ev) => { ev.stopPropagation(); if (ev.key === "Escape") closeMenu(); if (ev.key === "Enter") (m as unknown as { __first: (() => void) | null }).__first?.(); });
    m.append(inp, list); draw();
    m.style.left = `${Math.min(e.clientX, window.innerWidth - 310)}px`; m.style.top = `${Math.max(4, Math.min(e.clientY, window.innerHeight - 320))}px`;
    document.body.append(m); menuEl = m; inp.focus();
  };
  const keyAll = () => {
    const c = ownClip(); if (!c) return;
    if (ro()) { roSay(); return; }
    if (!c.tracks.length) { addKey.blur(); note.textContent = "Add Property first: the clip has nothing to key yet."; return; }
    const t = snap(own.t);
    for (const tr of c.tracks) {
      const v = stepped(tr.prop) ? sampleTrack(tr, t) : h.value(nodeOf(tr.path), tr.prop, tr.axis ?? 0);
      setKey(tr, t, tr.prop === "rot" ? nextTo(sampleTrack(tr, t), v) : v);
    }
    edited(`keys at ${t.toFixed(2)} s`);
  };
  const deleteChosen = () => {
    const c = ownClip(); if (!c || !chosenKeys.size) return;
    if (ro()) { roSay(); return; }
    let n = 0;
    for (const tr of c.tracks) { const before = tr.keys.length; tr.keys = tr.keys.filter((k) => !chosenKeys.has(k)); n += before - tr.keys.length; }
    c.tracks = c.tracks.filter((t) => t.keys.length);
    chosenKeys.clear();
    if (n) edited(`${n} key(s) deleted`);
  };
  // Animation Events: added at a time (the playhead), chosen, moved, named, removed; an own clip's, or a model clip's
  // (kept in the object's controller)
  type EvHolder = { list(): AnimEvent[]; set(l: AnimEvent[]): void; edited(what: string, live?: boolean): void };
  const evHolder = (): EvHolder | null => {
    const c = ownClip();
    if (c && !ro()) return { list: () => c.events ?? [], set: (l) => { if (l.length) c.events = l; else delete c.events; }, edited: (w, lv = false) => edited(w, lv) };
    // a model clip's (shown read only or not): kept in the controller
    if (path && clip.value.startsWith("glb:")) {
      const x = h.clipEvents?.(path, clip.value.slice(4));
      if (x && !("why" in x)) return { ...x, edited: (w, lv = false) => { built = ""; h.changed(path, lv, w); } };
    }
    return null;
  };
  /** the playhead's time (an own clip's, or the model clip's preview) */
  const headT = () => (ownClip() ? snap(own.t) : snap(h.state()?.t ?? 0));
  const putEvents = (hd: EvHolder, l: AnimEvent[]) => hd.set([...l].sort((a, b) => a.t - b.t));
  const addEvent = (t = headT()) => {
    const hd = evHolder(); if (!hd) return;
    const e: AnimEvent = { t: r4(t), name: "Event" };
    putEvents(hd, [...hd.list(), e]); chosenEv = e; chosenKeys.clear();
    hd.edited(`event added at ${t.toFixed(2)} s`);
  };
  const deleteEvent = (e: AnimEvent) => {
    const hd = evHolder(); if (!hd) return;
    putEvents(hd, hd.list().filter((x) => x !== e)); if (chosenEv === e) chosenEv = null;
    hd.edited(`event ${e.name} removed`);
  };
  const eventDown = (m: PointerEvent, e: AnimEvent, w: number) => {
    if (m.button !== 0) return;
    m.stopPropagation(); chosenEv = e; chosenKeys.clear(); built = "";
    const hd = evHolder(); if (!hd) return;
    const x0 = m.clientX, sp = span, t0 = e.t; let moved = false;
    drag((mm) => {
      if (!moved && Math.abs(mm.clientX - x0) < 3) return;
      moved = true; e.t = r4(snap(Math.max(0, t0 + ((mm.clientX - x0) / w) * sp))); putEvents(hd, hd.list());
      hd.edited("event moved", true); build();
    }, () => { if (moved) hd.edited(`event ${e.name} moved to ${e.t.toFixed(2)} s`); else build(); });
  };
  // Copy / Cut / Paste: the chosen keys, pasted at a time with their spacing kept
  const say = (m: string) => { h.status?.(m); };
  const copyKeys = (cut = false) => {
    const c = ownClip(); if (!c) return;
    if (cut && ro()) { roSay(); return; } // copied from the model's clip: pasted into one of your own
    if (!chosenKeys.size) { say("choose keys to copy (click one, Shift for more)"); return; }
    const items: typeof copied = [];
    for (const tr of c.tracks) for (const k of tr.keys) if (chosenKeys.has(k)) items.push({ path: tr.path, prop: tr.prop, ...(tr.axis === undefined ? {} : { axis: tr.axis }), t: k[0], key: [...k] as CurveKey });
    const t0 = Math.min(...items.map((i) => i.t));
    copied = items.map((i) => ({ ...i, t: r4(i.t - t0) }));
    if (cut) deleteChosen();
    say(`${items.length} key${items.length === 1 ? "" : "s"} ${cut ? "cut" : "copied"} (⌘V pastes them at the playhead)`);
  };
  const pasteKeys = (at = snap(own.t)) => {
    const c = ownClip(); if (!c) return;
    if (ro()) { roSay(); return; }
    if (!copied.length) { say("nothing copied: choose keys, then ⌘C"); return; }
    // keys of one property pasted into the one row chosen (another axis, another node); else into their own properties
    const one = new Set(copied.map((i) => `${i.path}|${i.prop}|${i.axis ?? ""}`)).size === 1;
    const rows = [...chosenRows], into = one && rows.length === 1 ? c.tracks.find((t) => rowKey(t) === rows[0]) ?? null : null;
    chosenKeys.clear();
    let made = 0;
    for (const i of copied) {
      let tr = into && stepped(into.prop) === stepped(i.prop) ? into : c.tracks.find((t) => t.path === i.path && t.prop === i.prop && t.axis === i.axis);
      if (!tr) { tr = { path: i.path, prop: i.prop, ...(i.axis === undefined ? {} : { axis: i.axis }), keys: [] }; c.tracks.push(tr); made++; }
      const k = setKey(tr, snap(at + i.t), i.key[1]);
      k.length = 2; for (let j = 2; j < i.key.length; j++) if (i.key[j] !== undefined) k[j] = i.key[j]!; // its slopes and auto flag too
      chosenKeys.add(k);
    }
    for (const t of c.tracks) t.keys.sort((a, b) => a[0] - b[0]);
    edited(`${copied.length} key${copied.length === 1 ? "" : "s"} pasted at ${at.toFixed(2)} s${made ? ` (${made} propert${made === 1 ? "y" : "ies"} added)` : ""}`);
  };
  /** the right-click menu of the keys (a key not chosen becomes the choice) */
  const keyMenu = (e: MouseEvent, ks: CurveKey[]) => {
    e.preventDefault(); e.stopPropagation();
    if (!ks.every((k) => chosenKeys.has(k))) { chosenKeys.clear(); for (const k of ks) chosenKeys.add(k); built = ""; }
    menu([
      ["Copy (⌘C)", () => copyKeys()], ["Cut (⌘X)", () => copyKeys(true)],
      [`Paste at the playhead (⌘V)${copied.length ? "" : ": nothing copied"}`, () => pasteKeys()],
      ["Delete Key", () => deleteChosen()],
    ], { x: e.clientX, y: e.clientY });
  };
  box.addEventListener("keydown", (e) => {
    if ((e.target as HTMLElement).tagName === "INPUT" || (e.target as HTMLElement).tagName === "SELECT") return;
    // Unity's Animation window keys: Space play / pause, K a key on every property, , . a frame back / on, Alt + , . the
    // previous / next key, F fit the view
    const mod = e.metaKey || e.ctrlKey, c0 = ownClip();
    if (!mod && e.code === "Space") { play.click(); e.preventDefault(); return; }
    if (!mod && e.code === "KeyF") { frameAll(); e.preventDefault(); return; }
    if (!mod && c0 && e.code === "KeyK") { keyAll(); e.preventDefault(); return; }
    if (!mod && (e.code === "Comma" || e.code === "Period")) {
      e.preventDefault();
      const dir = e.code === "Comma" ? -1 : 1;
      if (c0) {
        if (e.altKey) {
          const times = [...new Set(c0.tracks.flatMap((t) => t.keys.map((k) => r4(k[0]))))].sort((a, b) => a - b);
          const t = dir < 0 ? [...times].reverse().find((x) => x < own.t - 1e-4) : times.find((x) => x > own.t + 1e-4);
          if (t !== undefined) seek(t);
        } else seek(own.t + dir / fps());
      } else { const st = h.state(); if (st) h.seek(Math.max(0, Math.min(st.length, st.t + dir / 30))); }
      return;
    }
    if ((e.key === "Delete" || e.key === "Backspace") && chosenEv && evHolder()) { deleteEvent(chosenEv); e.preventDefault(); return; }
    if (mod && !e.altKey && e.key.toLowerCase() === "d" && clip.value.startsWith("glb:")) { createClip(clip.value.slice(4)); e.preventDefault(); return; }
    if (!c0) return;
    if ((e.key === "Delete" || e.key === "Backspace")) { deleteChosen(); e.preventDefault(); return; }
    if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === "c") { copyKeys(); e.preventDefault(); } else if (k === "x") { copyKeys(true); e.preventDefault(); } else if (k === "v") { pasteKeys(); e.preventDefault(); }
  });

  // Record: a move under the object keyed at the playhead (a new property also keyed at 0 with its value before)
  const willRecord = (p: string) => !ro() && open && recording && !!ownClip() && (p === path || p.startsWith(path + "/"));
  const recordTRS = (p: string, before: TRS, after: TRS) => {
    if (!willRecord(p)) return false;
    const c = ownClip()!;
    const rel = p === path ? "" : p.slice(path.length + 1), t = snap(own.t);
    const euler = (q: number[]) => { const e = new Quaternion(q[0], q[1], q[2], q[3]).toEulerAngles(); return [e.x, e.y, e.z].map((v) => (v * 180) / Math.PI); };
    const parts: [KeyProp, number[], number[]][] = [["pos", before.pos, after.pos], ["rot", euler(before.rot), euler(after.rot)], ["scl", before.scl, after.scl]];
    const keyed: string[] = [];
    for (const [prop, b, a] of parts) {
      // (the Inspector's fields hold 4 decimals: a bone's own values, unrounded, differ below that and are not a change)
      if (b.every((v, i) => Math.abs(v - a[i]) < 1e-4)) continue;
      keyed.push(PROP_NAME[prop]);
      for (const ax of [0, 1, 2] as const) {
        let tr = c.tracks.find((x) => x.path === rel && x.prop === prop && x.axis === ax);
        const fresh = !tr;
        if (!tr) { tr = { path: rel, prop, axis: ax, keys: [] }; c.tracks.push(tr); if (t > 0) setKey(tr, 0, b[ax]); }
        setKey(tr, t, prop === "rot" ? nextTo(fresh ? b[ax] : sampleTrack(tr, t), a[ax]) : a[ax]);
      }
    }
    if (!keyed.length) return false;
    edited(`recorded ${partName(rel)} · ${keyed.join(", ")} at ${t.toFixed(2)} s`);
    return true;
  };

  const recordValue = (p: string, prop: KeyProp, before: number[], after: number[], lv = false) => {
    if (ro()) return false;
    const c = ownClip();
    if (!open || !recording || !c || !(p === path || p.startsWith(path + "/"))) return false;
    const rel = p === path ? "" : p.slice(path.length + 1), t = snap(own.t);
    let any = false;
    // a colour keys its three channels together (Unity's); a position, turn or scale only the axes that moved
    const whole = (prop === "color" || prop === "emission") && after.some((v, i) => Math.abs(v - (before[i] ?? v)) >= 1e-6);
    after.forEach((v, i) => {
      const ax = single(prop) ? undefined : (i as 0 | 1 | 2);
      let tr = c.tracks.find((x) => x.path === rel && x.prop === prop && x.axis === ax);
      if (!tr && !whole && Math.abs(v - (before[i] ?? v)) < 1e-6) return; // an axis that did not change and is not keyed yet
      if (!tr) { tr = { path: rel, prop, ...(ax === undefined ? {} : { axis: ax }), keys: [] }; c.tracks.push(tr); if (t > 0) setKey(tr, 0, before[i] ?? v); }
      setKey(tr, t, stepped(prop) ? (v >= 0.5 ? 1 : 0) : v); any = true;
    });
    if (!any) return false;
    edited(`recorded ${partName(rel)} · ${PROP_NAME[prop]} at ${t.toFixed(2)} s`, lv);
    return true;
  };

  // ---- the body
  // the time shown: from vt0, `span` seconds wide; the clip fitted until the wheel zooms or pans it (F fits it again)
  let LEFT = 150, span = 1, vt0 = 0, zoomed = false, vzoomed = false;
  // time 0 sits PADL in from the names' column, so a key at 0 shows whole
  const PADL = 8;
  const laneWidth = () => Math.max(50, body.clientWidth - LEFT - 12 - PADL);
  const xOf = (t: number, w: number) => LEFT + PADL + ((t - vt0) / Math.max(1e-6, span)) * w;
  const keyX = (t: number, w: number) => PADL + ((t - vt0) / Math.max(1e-6, span)) * w;
  const head = el("div", "head");
  const tAt = (clientX: number) => { const r = body.getBoundingClientRect(); return Math.max(0, vt0 + ((clientX - r.left + body.scrollLeft - LEFT - PADL) / laneWidth()) * span); };
  const seek = (t: number) => { if (ownClip()) { own.t = snap(t); own.playing = false; pose(); built = ""; } else h.seek(Math.min(span, t)); };
  const ruler = (w: number, step: number) => {
    const r = el("div", "ruler"); r.style.width = `${LEFT + PADL + w + 12}px`;
    for (let t = Math.ceil(vt0 / step - 1e-6) * step; t <= vt0 + span + 1e-6; t += step) {
      const k = el("span"); k.style.cssText = `position:absolute;left:${xOf(t, w)}px;top:0;height:20px;border-left:1px solid #3d464f;padding-left:3px;color:#8a96a3;font-size:10px;line-height:20px`;
      k.textContent = fmtT(t); k.dataset.t = String(r4(t)); r.append(k);
    }
    return r;
  };
  const scrubOn = (target: HTMLElement) => {
    target.onpointerdown = (e) => {
      if (e.button !== 0) return;
      seek(tAt(e.clientX)); drag((m) => seek(tAt(m.clientX)), () => {});
    };
  };
  /** the ruler's step: the first of a frame, 2, 5, 10 frames, then 0.5, 1, 2, 5… s at least 56 px apart */
  const stepOf = (w: number) => { const r = fps(); for (const c of [1 / r, 2 / r, 5 / r, 10 / r, 0.5, 1, 2, 5, 10, 30, 60, 120]) if ((c / span) * w >= 56) return c; return 300; };

  // the model's clip, read only (as before)
  const buildModel = () => {
    const hd = evHolder(), evs = hd?.list() ?? [];
    const tr = h.tracks(), s = h.state(), key = `m|${s?.name ?? ""}|${tr.length}|${body.clientWidth}|${bodyH()}|${vt0}|${span}|${zoomed}|${JSON.stringify(evs)}|${chosenEv ? evs.indexOf(chosenEv) : -1}`;
    if (key === built) return; built = key;
    body.textContent = ""; body.classList.remove("own"); LEFT = 150;
    const sel = target();
    // a model clip chosen: shown at once, posed at its first frame and paused (Unity's: its keys without pressing ▶); once
    // per clip and object, so Stop (the pose put back) stays stopped
    if (!s && path && clip.value.startsWith("glb:") && autoShown !== `${path}|${clip.value}`) {
      autoShown = `${path}|${clip.value}`;
      h.play(clip.value.slice(4), loop.checked, Number(speed.value) || 1, path); h.seek(0); built = "";
      if (h.state()) return;
    }
    if (!s) { body.append(el("div", "empty", "Stopped: press ▶ (or drag on this area) to preview the clip and see its keys again.")); body.onpointerdown = (e) => { h.play(clip.value.slice(4), loop.checked, Number(speed.value) || 1, path); h.seek(0); built = ""; e.preventDefault(); }; return; }
    body.onpointerdown = null;
    if (!zoomed) { vt0 = 0; span = Math.max(1e-3, s.length); }
    const w = laneWidth(), lanes: HTMLElement[] = [];
    const r = ruler(w, stepOf(w)); body.append(r);
    // the clip's Animation Events (kept in the object's controller): editable though the clip is read only
    if (hd) body.append(eventsRow(hd, w));
    else body.append(eventsWhy());
    for (const t of tr) {
      const row = el("div", "row"), nm = el("div", "nm", t.node), lane = el("div", "lane");
      nm.style.width = `${LEFT}px`;
      nm.title = `${t.node}: ${t.props.join(", ")} (click: select it when it is one of the scene's objects)`; nm.onclick = () => h.selectNode(t.node);
      lane.style.minWidth = `${PADL + w + 12}px`;
      for (const k of t.keys) { const d = el("div", "key"); d.style.left = `${keyX(k, w)}px`; lane.append(d); }
      row.append(nm, lane); body.append(row); lanes.push(lane);
    }
    if (!tr.length) body.append(el("div", "empty", `This clip moves no node under ${sel?.name ?? "the selection"}.`));
    body.append(head);
    for (const target of [r, ...lanes]) scrubOn(target);
  };

  // the object's own clip: the rows (a group per node and property, an axis row each), then the Dope Sheet's lanes or
  // the Curves graph beside them
  /** a row: a node of the hierarchy (its subtree's keys), a property (its axes'), one axis, or a one-value property */
  type Row = { kind: "node" | "group" | "single" | "axis"; group: boolean; label: string; tracks: KeyTrack[]; key: string; axis?: number; missing?: string; depth: number };
  /** the rows as Unity's hierarchy shows the clip's properties: each node keyed (and the nodes above it) a row of its own,
   * indented by its depth and folded with ▸ / ▾, its properties under it; a run of nodes with one child and no property
   * of their own shown as one row (Armature/Hips/Spine). A clip keying the object itself only: its properties alone */
  const rowsOf = (c: KeyClip): Row[] => {
    // Unity's "Missing!": a node the clip keys is not under the object (renamed, moved, deleted); a look keyed on a node
    // without a renderer of its own
    const parts = new Set(h.parts(path));
    const missingOf = (rel: string, prop: KeyProp) => !parts.has(rel) ? `no node ${rel || "(the object)"} under ${partName("")} now (renamed, moved or deleted?): the game skips this property`
      : isLookProp(prop) && h.hasLook && !h.hasLook(nodeOf(rel)) ? `${partName(rel)} has no renderer of its own (a mesh): this property does nothing` : undefined;
    // each node's properties, in the clip's order
    const props = new Map<string, Map<KeyProp, KeyTrack[]>>();
    for (const t of c.tracks) { const m = props.get(t.path) ?? props.set(t.path, new Map()).get(t.path)!; m.set(t.prop, [...(m.get(t.prop) ?? []), t]); }
    const up = (rel: string) => (rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "");
    const kids = new Map<string, string[]>();
    const addNode = (rel: string) => { if (!rel || kids.has(rel)) return; kids.set(rel, []); addNode(up(rel)); const pr = up(rel); (kids.get(pr) ?? kids.set(pr, []).get(pr)!).includes(rel) || kids.get(pr)!.push(rel); };
    kids.set("", []);
    for (const rel of props.keys()) addNode(rel);
    const tree = [...kids.keys()].some((k) => k !== "");
    const under = (rel: string) => c.tracks.filter((t) => !rel || t.path === rel || t.path.startsWith(rel + "/"));
    const out: Row[] = [];
    const propRows = (rel: string, depth: number) => {
      for (const [prop, ts0] of props.get(rel) ?? []) {
        const ts = [...ts0].sort((a, b) => (a.axis ?? 0) - (b.axis ?? 0)), g = `${rel}|${prop}`;
        const missing = missingOf(rel, prop), mark = missing ? (parts.has(rel) ? " (no renderer)" : " (Missing!)") : "";
        if (single(prop)) { out.push({ kind: "single", group: false, label: `${partName(rel)} · ${PROP_NAME[prop]}${mark}`, tracks: ts, key: rowKey(ts[0]), missing, depth }); continue; }
        out.push({ kind: "group", group: true, label: `${partName(rel)} · ${PROP_NAME[prop]}${mark}`, tracks: ts, key: g, missing, depth });
        if (!collapsed.has(g)) for (const t of ts) out.push({ kind: "axis", group: false, label: axisName(prop, t.axis ?? 0), tracks: [t], key: rowKey(t), axis: t.axis ?? 0, depth: depth + 1 });
      }
    };
    const walk = (rel: string, depth: number) => {
      // a run of single children without properties of their own: one row
      let shown = rel;
      while (!props.has(shown) && (kids.get(shown) ?? []).length === 1) shown = kids.get(shown)![0];
      const label = rel ? (shown === rel ? partName(rel) : shown.slice(up(rel) ? up(rel).length + 1 : 0)) : `${partName("")} (the object)`;
      const nk = `n:${shown}`;
      out.push({ kind: "node", group: true, label, tracks: under(shown), key: nk, depth, missing: shown && !parts.has(shown) ? `no node ${shown} under ${partName("")} now` : undefined });
      if (collapsed.has(nk)) return;
      propRows(shown, depth + 1);
      for (const k of kids.get(shown) ?? []) walk(k, depth + 1);
    };
    if (!tree) propRows("", 0);
    else { propRows("", 0); for (const k of kids.get("") ?? []) walk(k, 0); }
    return out;
  };
  /** the clips shown once: one with many properties starts with them folded (each node's row, its properties' axes
   * hidden), as Unity's lists them */
  const folded = new Set<string>();
  const buildOwn = (c: KeyClip) => {
    const len = clipLength(c);
    if (!folded.has(`${path}|${c.name}`)) {
      folded.add(`${path}|${c.name}`);
      const groups = new Set(c.tracks.filter((t) => !single(t.prop)).map((t) => `${t.path}|${t.prop}`));
      if (groups.size > 6) for (const g of groups) collapsed.add(g);
    }
    const key = `o|${c.name}|${view}|${body.clientWidth}|${bodyH()}|${vt0}|${span}|${zoomed}|${vzoomed}|${range}|${fps()}|${JSON.stringify(c.tracks)}|${JSON.stringify(c.events ?? [])}|${chosenEv ? (c.events ?? []).indexOf(chosenEv) : -1}|${[...chosenRows].join()}|${chosenKeys.size}|${[...collapsed].join()}|${own.playing ? "" : own.t}`;
    if (key === built) return; built = key;
    const scroll = body.scrollTop;
    body.textContent = ""; body.classList.add("own"); body.onpointerdown = null; LEFT = 230;
    if (!zoomed) { vt0 = 0; span = Math.max(1, len * 1.25 + 0.2, own.t + 0.2); }
    const w = laneWidth(), step = stepOf(w);
    const r = ruler(w, step); body.append(r); scrubOn(r);
    if (view === "dope" && !ro()) scaleBar(r, w);
    if (view === "dope") { const hd = evHolder(); if (hd) body.append(eventsRow(hd, w)); else body.append(eventsWhy()); }
    const rows = rowsOf(c);
    const lanes: HTMLElement[] = [];
    for (const row of rows) {
      const line = el("div", row.kind === "node" ? "row node" : row.group ? "row grp" : "row"), nm = el("div", "nm"), lane = el("div", "lane");
      nm.style.width = `${LEFT}px`; nm.style.paddingLeft = `${6 + row.depth * 10}px`;
      if (row.group) {
        const tw = el("span", "", collapsed.has(row.key) ? "▸" : "▾"); tw.style.cssText = "width:10px;color:#8a96a3";
        tw.onclick = (e) => { e.stopPropagation(); if (collapsed.has(row.key)) collapsed.delete(row.key); else collapsed.add(row.key); built = ""; };
        nm.append(tw, el("span", "t", row.label));
        // a colour: its swatch at the playhead; a pick keys r, g, b there
        const [grel, gp] = row.key.split("|") as [string, KeyProp];
        if (row.kind === "group" && !ro() && (gp === "color" || gp === "emission")) {
          const v = ([0, 1, 2] as const).map((a) => { const t = row.tracks.find((x) => (x.axis ?? 0) === a); return t ? sampleTrack(t, own.t) : h.value(nodeOf(grel), gp, a); });
          const sw = el("input") as HTMLInputElement; sw.type = "color"; sw.className = "sw";
          sw.value = "#" + v.map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, "0")).join("");
          sw.title = `${row.label} at the playhead (${own.t.toFixed(2)} s): pick a colour to key r, g, b there`;
          sw.onpointerdown = (e) => e.stopPropagation(); sw.onclick = (e) => e.stopPropagation();
          sw.onchange = () => {
            const rgb = [1, 3, 5].map((i) => r4(parseInt(sw.value.slice(i, i + 2), 16) / 255)), t = snap(own.t);
            for (const a of [0, 1, 2] as const) {
              let tr = c.tracks.find((x) => x.path === grel && x.prop === gp && x.axis === a);
              if (!tr) { tr = { path: grel, prop: gp, axis: a, keys: [] }; c.tracks.push(tr); }
              setKey(tr, t, rgb[a]);
            }
            edited(`${row.label} keyed at ${t.toFixed(2)} s`);
          };
          nm.append(sw);
        }
      } else if (row.axis !== undefined) {
        nm.append(el("span", "", "  "), el("span", `ax ax${row.axis}`, row.label), el("span", "t", ""));
      } else nm.append(el("span", "t", row.label));
      if (!row.group) {
        const tr = row.tracks[0], inp = el("input") as HTMLInputElement; inp.type = "number"; inp.step = "any";
        inp.value = String(r4(sampleTrack(tr, own.t)));
        inp.title = ro() ? `the value at the playhead (${own.t.toFixed(2)} s; the model's clip: read only)` : `the value at the playhead (${own.t.toFixed(2)} s); typing one keys it there`;
        inp.readOnly = ro();
        inp.onpointerdown = (e) => e.stopPropagation();
        inp.onchange = () => { const v = Number(inp.value); if (!Number.isFinite(v)) return; setKey(tr, snap(own.t), stepped(tr.prop) ? (v >= 0.5 ? 1 : 0) : tr.prop === "alpha" ? Math.max(0, Math.min(1, v)) : v); edited(`${row.label} keyed at ${snap(own.t).toFixed(2)} s`); };
        nm.append(inp);
      }
      const chosen = row.tracks.every((t) => chosenRows.has(rowKey(t)));
      nm.classList.toggle("chosen", chosen && chosenRows.size > 0);
      nm.title = `${row.missing ? row.missing + "\n" : ""}${row.label}${row.kind === "node" ? " (and what is under it)" : ""}: click to choose it for Curves (Shift: add)${ro() || row.kind === "node" ? "" : ", right-click: Remove Property"}`;
      nm.classList.toggle("missing", !!row.missing);
      nm.onclick = (e) => {
        if (!e.shiftKey) chosenRows.clear();
        for (const t of row.tracks) { const k = rowKey(t); if (e.shiftKey && chosen) chosenRows.delete(k); else chosenRows.add(k); }
        built = "";
      };
      nm.oncontextmenu = (e) => {
        e.preventDefault();
        if (ro() || row.kind === "node") return;
        menu([[`Remove Property (${row.label})`, () => { c.tracks = c.tracks.filter((t) => !row.tracks.includes(t)); edited(`${row.label} removed`); }]], { x: e.clientX, y: e.clientY });
      };
      lane.style.minWidth = `${PADL + w + 12}px`;
      if (view === "dope") {
        // the keys: a group row shows each time any of its axes is keyed (its diamond takes them all)
        const times = new Map<number, CurveKey[]>();
        for (const t of row.tracks) for (const k of t.keys) { const tt = Math.round(k[0] * 1e4) / 1e4; times.set(tt, [...(times.get(tt) ?? []), k]); }
        for (const [tt, ks] of times) {
          const d = el("div", "key"); d.style.left = `${keyX(tt, w)}px`;
          d.dataset.k = "1"; (d as unknown as { __keys: CurveKey[] }).__keys = ks;
          d.classList.toggle("sel", ks.every((k) => chosenKeys.has(k)));
          d.title = `${tt.toFixed(2)} s · ${row.group ? ks.length + " keys" : r4(ks[0][1])} (frame ${fmtT(tt)}; drag to move, Shift: add to the choice, Delete: remove)`;
          d.onpointerdown = (e) => keyDown(e, ks, w);
          d.oncontextmenu = (e) => keyMenu(e, ks);
          lane.append(d);
        }
        lane.ondblclick = (e) => {
          if (ro()) { roSay(); return; }
          const t = snap(tAt(e.clientX));
          for (const tr of row.tracks) setKey(tr, t, stepped(tr.prop) ? sampleTrack(tr, t) : r4(at(tr.keys, t)));
          edited(`key added at ${t.toFixed(2)} s`);
        };
        lane.oncontextmenu = (e) => {
          if (e.target !== lane) return;
          e.preventDefault();
          const t = snap(tAt(e.clientX));
          menu([[`Paste here (${t.toFixed(2)} s)${copied.length ? "" : ": nothing copied"}`, () => pasteKeys(t)], [`Add Key here (${t.toFixed(2)} s)`, () => { for (const tr of row.tracks) setKey(tr, t, stepped(tr.prop) ? sampleTrack(tr, t) : r4(at(tr.keys, t))); edited(`key added at ${t.toFixed(2)} s`); }]], { x: e.clientX, y: e.clientY });
        };
        // the empty lane: a drag boxes keys (Shift adds), a click clears the choice and moves the playhead; Alt or the middle
        // button pans
        lane.onpointerdown = (e) => {
          if (e.target !== lane) return;
          if (e.button === 1 || (e.button === 0 && e.altKey)) { panDrag(e, w); return; }
          if (e.button !== 0) return;
          boxSelect(e, () => { if (!e.shiftKey) chosenKeys.clear(); seek(tAt(e.clientX)); });
        };
      }
      line.append(nm, lane); body.append(line); lanes.push(lane);
    }
    const add = el("div", "addp"), addBtn = el("button", "", ro() ? "Editable copy" : "Add Property");
    addBtn.title = "key the object's or a child's Position, Rotation, Scale or Active, or a renderer's look (on / off, its material's colour, emission, alpha), in this clip";
    addBtn.onclick = (e) => { if (ro()) createClip(clip.value.slice(4)); else addPropertyMenu(e); };
    if (ro()) addBtn.title = "the model's clip is read only: an editable copy of it, a clip of your own (⌘D)";
    add.append(addBtn); add.style.width = `${LEFT}px`; add.style.position = "sticky"; add.style.left = "0";
    body.append(add);
    if (view === "curves") body.append(graph(c, rows, w));
    // the clip's end (its last key) and the playhead
    const end = el("div", "endline"); end.style.left = `${xOf(len, w)}px`; body.append(end, head);
    body.scrollTop = scroll;
  };

  /** a model clip's Events row when the object has no Animator to keep them: why */
  const eventsWhy = () => {
    const x = path && clip.value.startsWith("glb:") ? h.clipEvents?.(path, clip.value.slice(4)) : null;
    const n = el("div", "row evr"), t = el("div", "nm", `Events: ${x && "why" in x ? x.why : "none"}`); t.style.width = "100%"; t.style.color = "#8a96a3"; n.append(t);
    return n;
  };
  /** the clip's Animation Events under the ruler (Unity's): a marker each; the chosen one's name and text beside */
  const eventsRow = (hd: EvHolder, w: number) => {
    const c = { events: hd.list() }, edited = hd.edited;
    const line = el("div", "row evr"), nm = el("div", "nm"), lane = el("div", "lane");
    nm.style.width = `${LEFT}px`; lane.style.minWidth = `${PADL + w + 12}px`;
    const ce = chosenEv && c.events?.includes(chosenEv) ? chosenEv : null;
    if (ce) {
      const name = el("input") as HTMLInputElement, arg = el("input") as HTMLInputElement, del = el("button", "", "✕");
      name.value = ce.name; name.title = "the event's name (the game's onEvent gets it)"; name.placeholder = "name";
      arg.value = ce.arg ?? ""; arg.title = "its text, handed with the name (may be empty)"; arg.placeholder = "text";
      for (const i of [name, arg]) i.onpointerdown = (e) => e.stopPropagation();
      name.onchange = () => { const v = name.value.trim(); if (!v) { name.value = ce.name; return; } ce.name = v; edited(`event named ${v}`); };
      arg.onchange = () => { const v = arg.value; if (v) ce.arg = v; else delete ce.arg; edited(`event ${ce.name}'s text ${v ? "set" : "cleared"}`); };
      del.title = "remove this event (Delete)"; del.onclick = () => deleteEvent(ce);
      nm.append(el("span", "", "▮"), name, arg, del);
    } else {
      nm.append(el("span", "t", `Events${c.events?.length ? ` (${c.events.length})` : ""}`));
      nm.title = "the clip's Animation Events: double-click the lane or ▮+ adds one at a time; click one to name it";
    }
    for (const ev of c.events ?? []) {
      const d = el("div", "ev"); d.style.left = `${keyX(ev.t, w)}px`; d.classList.toggle("sel", ev === ce);
      d.dataset.ev = ev.name;
      d.title = `${ev.name}${ev.arg ? `("${ev.arg}")` : ""} at ${ev.t.toFixed(2)} s (frame ${fmtT(ev.t)}; drag to move, Delete: remove)`;
      d.onpointerdown = (e) => eventDown(e, ev, w);
      d.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); chosenEv = ev; built = ""; menu([["Delete Event", () => deleteEvent(ev)]], { x: e.clientX, y: e.clientY }); };
      lane.append(d);
    }
    lane.ondblclick = (e) => { if (e.target === lane) addEvent(snap(tAt(e.clientX))); };
    lane.oncontextmenu = (e) => { if (e.target !== lane) return; e.preventDefault(); const t = snap(tAt(e.clientX)); menu([[`Add Event here (${t.toFixed(2)} s)`, () => addEvent(t)]], { x: e.clientX, y: e.clientY }); };
    lane.onpointerdown = (e) => { if (e.target !== lane || e.button !== 0) return; if (chosenEv) { chosenEv = null; built = ""; } seek(tAt(e.clientX)); drag((m) => seek(tAt(m.clientX)), () => {}); };
    line.append(nm, lane);
    return line;
  };

  // drag in the Dope Sheet: the chosen keys move in time, a frame at a time
  const keyDown = (e: PointerEvent, ks: CurveKey[], w: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const all = ks.every((k) => chosenKeys.has(k));
    chosenEv = null;
    if (!e.shiftKey && !all) chosenKeys.clear();
    if (e.shiftKey && all) { for (const k of ks) chosenKeys.delete(k); built = ""; return; }
    for (const k of ks) chosenKeys.add(k);
    const c = ownClip(); if (!c) return;
    if (ro()) { built = ""; return; } // chosen (to copy), not moved
    const start = new Map([...chosenKeys].map((k) => [k, k[0]]));
    // the seconds per pixel as the drag began (the view fits a clip that grows as its keys move: not mid-drag)
    const x0 = e.clientX, sp = span; let moved = false;
    drag((m) => {
      const dt = ((m.clientX - x0) / w) * sp; if (!moved && Math.abs(m.clientX - x0) < 3) return;
      moved = true;
      const lo = Math.min(...start.values());
      const shift = Math.max(-lo, snap(dt));
      for (const [k, t0] of start) k[0] = r4(t0 + shift);
      for (const t of c.tracks) t.keys.sort((a, b) => a[0] - b[0]);
      edited("keys moved", true); build();
    }, () => {
      if (moved) {
        // a key moved onto another of its track's takes its place
        for (const t of c.tracks) t.keys = t.keys.filter((k) => chosenKeys.has(k) || !t.keys.some((o) => o !== k && chosenKeys.has(o) && Math.abs(o[0] - k[0]) < 1e-4));
        edited("keys moved");
      } else built = "";
    });
  };

  // the Curves tab: the chosen rows' curves (none chosen: every one) over the same time axis as the ruler
  let range: [number, number] | null = null, graphGeom = { H: 100, PAD: 12 };

  // ---- zoom, pan, frame (Unity's: the wheel zooms the time about the pointer, Shift or a sideways swipe pans it; in
  // Curves ⌘ / Ctrl + the wheel zooms the values; Alt or the middle button drags the view; F fits it all again)
  const frameAll = () => { zoomed = false; vzoomed = false; range = null; built = ""; };
  body.addEventListener("wheel", (e) => {
    if (!ownClip() && !h.state()) return;
    e.preventDefault();
    const w = laneWidth(), r = body.getBoundingClientRect();
    if ((e.ctrlKey || e.metaKey) && view === "curves" && range && ownClip()) {
      const svg = body.querySelector("svg.graph"); if (!svg) return;
      const { H, PAD } = graphGeom, py = e.clientY - svg.getBoundingClientRect().top, [lo, hi] = range;
      const v = lo + ((H - PAD - py) / (H - 2 * PAD)) * (hi - lo), k = Math.exp(e.deltaY * 0.002);
      range = [v - (v - lo) * k, v + (hi - v) * k]; vzoomed = true; built = ""; return;
    }
    const side = e.shiftKey ? e.deltaY || e.deltaX : e.deltaX;
    if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { vt0 = Math.max(0, vt0 + (side / w) * span); zoomed = true; built = ""; return; }
    const x = Math.max(0, e.clientX - r.left - LEFT - PADL), atT = vt0 + (x / w) * span, ns = Math.min(600, Math.max(4 / fps(), span * Math.exp(e.deltaY * 0.0015)));
    vt0 = Math.max(0, atT - ((atT - vt0) * ns) / span); span = ns; zoomed = true; built = "";
  }, { passive: false });
  const panDrag = (e: PointerEvent, w: number, values = false) => {
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY, t0 = vt0, r0 = range;
    drag((m) => {
      vt0 = Math.max(0, t0 - ((m.clientX - sx) / w) * span); zoomed = true;
      if (values && r0) { const { H, PAD } = graphGeom, dv = ((m.clientY - sy) / (H - 2 * PAD)) * (r0[1] - r0[0]); range = [r0[0] + dv, r0[1] + dv]; vzoomed = true; }
      built = ""; build();
    }, () => {});
  };

  // ---- box selection: a drag over empty lanes or the graph's background boxes keys (Shift adds to the choice)
  const band = el("div"); band.style.cssText = "position:fixed;z-index:30;display:none;border:1px solid #6fb3ff;background:rgba(111,179,255,.12);pointer-events:none";
  document.body.append(band);
  const boxSelect = (e: PointerEvent, click: () => void) => {
    const sx = e.clientX, sy = e.clientY, base = e.shiftKey ? new Set(chosenKeys) : new Set<CurveKey>();
    let moved = false;
    drag((m) => {
      if (!moved && Math.hypot(m.clientX - sx, m.clientY - sy) < 4) return;
      moved = true;
      const x0 = Math.min(sx, m.clientX), x1 = Math.max(sx, m.clientX), y0 = Math.min(sy, m.clientY), y1 = Math.max(sy, m.clientY);
      Object.assign(band.style, { display: "block", left: `${x0}px`, top: `${y0}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
      chosenKeys.clear(); for (const k of base) chosenKeys.add(k);
      const marks = [...body.querySelectorAll("[data-k]")];
      for (const d of marks) { const b = d.getBoundingClientRect(), cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2; if (cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1) for (const k of (d as unknown as { __keys: CurveKey[] }).__keys) chosenKeys.add(k); }
      for (const d of marks) { const on = (d as unknown as { __keys: CurveKey[] }).__keys.every((k) => chosenKeys.has(k)); d.classList.toggle("sel", on); if (d.tagName === "circle") d.setAttribute("stroke", on ? "#fff" : "#12161a"); }
    }, () => { band.style.display = "none"; if (!moved) click(); else built = ""; });
  };

  // ---- the chosen keys' bar under the ruler (Dope Sheet): its middle moves them, its ends scale them in time about the
  // other end (Unity's box handles), a frame at a time
  const scaleBar = (r: HTMLElement, w: number) => {
    const c = ownClip(); if (!c) return;
    const ks = [...chosenKeys]; if (ks.length < 2) return;
    const lo = Math.min(...ks.map((k) => k[0])), hi = Math.max(...ks.map((k) => k[0]));
    if (hi - lo < 1e-6) return;
    const bar = el("div", "scalebar"); bar.style.cssText = `position:absolute;left:${xOf(lo, w)}px;width:${xOf(hi, w) - xOf(lo, w)}px;bottom:1px;height:6px;background:rgba(79,163,255,.45);border:1px solid #4fa3ff;border-radius:2px;cursor:grab`;
    bar.title = "the chosen keys: drag to move them, drag an end to scale them in time";
    const end = (side: -1 | 1) => { const e = el("div"); e.style.cssText = `position:absolute;${side < 0 ? "left" : "right"}:-4px;top:-3px;width:7px;height:10px;background:#cfe6ff;border-radius:2px;cursor:ew-resize`; e.dataset.end = side < 0 ? "lo" : "hi"; return e; };
    bar.append(end(-1), end(1));
    bar.onpointerdown = (e) => {
      if (e.button !== 0) return;
      e.stopPropagation(); e.preventDefault();
      const which = (e.target as HTMLElement).dataset.end, start = new Map(ks.map((k) => [k, k[0]] as const)), sx = e.clientX, sp = span;
      drag((m) => {
        const dt = ((m.clientX - sx) / w) * sp;
        if (!which) { const sh = Math.max(-lo, snap(dt)); for (const [k, t0] of start) k[0] = r4(t0 + sh); }
        else {
          const pivot = which === "hi" ? lo : hi, edge = which === "hi" ? hi : lo, f = Math.max(0.05, (edge + dt - pivot) / (edge - pivot));
          for (const [k, t0] of start) k[0] = r4(Math.max(0, snap(pivot + (t0 - pivot) * f)));
        }
        for (const t of c.tracks) t.keys.sort((a, b) => a[0] - b[0]);
        edited(which ? "keys scaled" : "keys moved", true); build();
      }, () => {
        for (const t of c.tracks) t.keys = t.keys.filter((k) => chosenKeys.has(k) || !t.keys.some((o) => o !== k && chosenKeys.has(o) && Math.abs(o[0] - k[0]) < 1e-4));
        edited(which ? "keys scaled" : "keys moved");
      });
    };
    r.append(bar);
  };
  const graph = (c: KeyClip, rows: Row[], w: number) => {
    const shown = c.tracks.filter((t) => !stepped(t.prop) && (!chosenRows.size || chosenRows.has(rowKey(t))));
    const H = Math.max(100, bodyH() - 24), PAD = 12;
    const svg = svgEl("svg", { class: "graph", width: PADL + w + 12, height: H });
    svg.style.left = `${LEFT}px`; svg.style.height = `${H}px`;
    // the value range: every shown curve with a margin (kept while a drag goes on)
    if ((!live && !vzoomed) || !range) {
      const vs: number[] = [];
      for (const t of shown) { for (const k of t.keys) vs.push(k[1]); for (let i = 0; i <= 60; i++) vs.push(at(t.keys, vt0 + (i / 60) * span)); }
      let lo = Math.min(...vs, Infinity), hi = Math.max(...vs, -Infinity);
      if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
      if (hi - lo < 1e-3) { lo -= 0.5; hi += 0.5; }
      const m = (hi - lo) * 0.12; range = [lo - m, hi + m];
    }
    const [lo, hi] = range;
    const X = (t: number) => PADL + ((t - vt0) / span) * w, Y = (v: number) => H - PAD - ((v - lo) / (hi - lo)) * (H - 2 * PAD);
    const T = (px: number) => vt0 + ((px - PADL) / w) * span, V = (py: number) => lo + ((H - PAD - py) / (H - 2 * PAD)) * (hi - lo);
    graphGeom = { H, PAD };
    // the grid: the ruler's times, a few values
    const g = svgEl("g", { stroke: "#262d34", "stroke-width": 1 });
    { const st = stepOf(w); for (let t = Math.ceil(vt0 / st - 1e-6) * st; t <= vt0 + span + 1e-6; t += st) g.append(svgEl("line", { x1: X(t), x2: X(t), y1: 0, y2: H })); }
    const vstep = (() => { const raw = (hi - lo) / 5, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p; })();
    for (let v = Math.ceil(lo / vstep) * vstep; v <= hi; v += vstep) {
      g.append(svgEl("line", { x1: 0, x2: w + 12, y1: Y(v), y2: Y(v), stroke: Math.abs(v) < vstep / 2 ? "#3a434c" : "#262d34" }));
      const lab = svgEl("text", { x: 3, y: Y(v) - 2, fill: "#5f6b76", "font-size": 9 }); lab.textContent = String(r4(v)); g.append(lab);
    }
    svg.append(g);
    if (!shown.length) { const tx = svgEl("text", { x: 10, y: 20, fill: "#8a96a3", "font-size": 11 }); tx.textContent = "No curve: Add Property, or choose a row on the left."; svg.append(tx); }
    const sel = [...chosenKeys];
    for (const tr of shown) {
      const col = COLORS[tr.axis ?? 0];
      let d = "";
      for (let i = 0; i <= 240; i++) { const t = vt0 + (i / 240) * span; d += `${i ? "L" : "M"}${X(t).toFixed(1)},${Y(at(tr.keys, t)).toFixed(1)}`; }
      svg.append(svgEl("path", { d, fill: "none", stroke: col, "stroke-width": 1.5, opacity: 0.9 }));
      for (const k of tr.keys) {
        const isSel = sel.includes(k);
        if (isSel) {
          // the tangent handles: the slope each side (a key's own; auto keys' computed ones shown the same)
          const TAN = 26;
          for (const side of [-1, 1] as const) {
            const slope = (side < 0 ? k[2] : k[3]) ?? 0;
            const dx = X(1) - X(0), dy = -(slope * (H - 2 * PAD)) / (hi - lo); // px per second, px per value-second
            const len = Math.hypot(dx, dy) || 1, hx = X(k[0]) + (side * TAN * dx) / len, hy = Y(k[1]) + (side * TAN * dy) / len;
            svg.append(svgEl("line", { x1: X(k[0]), y1: Y(k[1]), x2: hx, y2: hy, stroke: "#cfd6dc", "stroke-width": 1 }));
            const hd = svgEl("rect", { x: hx - 3, y: hy - 3, width: 6, height: 6, fill: "#cfd6dc" });
            hd.style.cursor = "pointer";
            hd.onpointerdown = (e) => {
              e.stopPropagation();
              const box0 = svg.getBoundingClientRect();
              drag((m) => {
                const px = m.clientX - box0.left - X(k[0]), py = m.clientY - box0.top - Y(k[1]);
                if (side * px <= 0.5) return;
                const s = r4((-py / (H - 2 * PAD)) * (hi - lo) / ((px / w) * span));
                // Broken: this side alone; else both sides together (Free Smooth), the key no longer auto or constant
                if (k[4] === 2) { if (side < 0) k[2] = s; else k[3] = s; } else { k[2] = s; k[3] = s; k.length = 4; }
                edited("tangent", true); build();
              }, () => edited("tangent"));
            };
            svg.append(hd);
          }
        }
        const dot = svgEl("circle", { cx: X(k[0]), cy: Y(k[1]), r: isSel ? 4.5 : 3.5, fill: isSel ? "#fff" : col, stroke: "#12161a", "stroke-width": 1 });
        dot.setAttribute("data-k", "1"); (dot as unknown as { __keys: CurveKey[] }).__keys = [k];
        dot.style.cursor = "grab";
        dot.onpointerdown = (e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          if (!e.shiftKey && !chosenKeys.has(k)) chosenKeys.clear();
          chosenKeys.add(k);
          const start = new Map([...chosenKeys].map((q) => [q, [q[0], q[1]] as const]));
          const x0 = e.clientX, y0 = e.clientY, sp = span; let moved = false;
          drag((m) => {
            if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) < 3) return;
            moved = true;
            const dt = m.shiftKey ? 0 : snap(((m.clientX - x0) / w) * sp), dv = V(m.clientY - y0) - V(0);
            const lo0 = Math.min(...[...start.values()].map((s) => s[0]));
            for (const [q, [t0, v0]] of start) { q[0] = r4(t0 + Math.max(-lo0, dt)); q[1] = r4(v0 + dv); }
            for (const t of c.tracks) t.keys.sort((a, b) => a[0] - b[0]);
            edited("keys moved", true); build();
          }, () => { if (moved) edited("keys moved"); else built = ""; });
        };
        dot.oncontextmenu = (e) => {
          e.preventDefault(); e.stopPropagation();
          const set = (f: (q: CurveKey) => void, what: string) => () => { f(k); edited(what); };
          menu([
            [`${k[4] === 1 ? "✓ " : ""}Clamped Auto`, set((q) => { q[2] = 0; q[3] = 0; q[4] = 1; }, "tangents: Clamped Auto")],
            [`${k[4] === undefined && k[2] !== undefined ? "✓ " : ""}Free Smooth`, set((q) => { const m = r4(((q[2] ?? 0) + (q[3] ?? 0)) / 2); q[2] = m; q[3] = m; q.length = 4; }, "tangents: Free Smooth")],
            ["Flat", set((q) => { q[2] = 0; q[3] = 0; q.length = 4; }, "tangents: Flat")],
            [`${k[4] === 2 ? "✓ " : ""}Broken`, set((q) => { q[2] ??= 0; q[3] ??= 0; q[4] = 2; }, "tangents: Broken (each side its own)")],
            [`${k[2] === undefined && k[3] === undefined && k[4] === undefined ? "✓ " : ""}Linear`, set((q) => { q.length = 2; }, "tangents: Linear")],
            [`${k[4] === 3 ? "✓ " : ""}Constant`, set((q) => { q[2] ??= 0; q[3] ??= 0; q[4] = 3; }, "tangents: Constant (held until the next key)")],
            ["Copy (⌘C)", () => { if (!chosenKeys.has(k)) { chosenKeys.clear(); chosenKeys.add(k); } copyKeys(); }],
            [`Paste at the playhead (⌘V)${copied.length ? "" : ": nothing copied"}`, () => pasteKeys()],
            ["Delete Key", () => { chosenKeys.clear(); chosenKeys.add(k); deleteChosen(); }],
          ], { x: e.clientX, y: e.clientY });
        };
        svg.append(dot);
      }
    }
    // the background: a click clears the choice and moves the playhead; a double-click adds a key to the nearest curve
    svg.onpointerdown = (e) => {
      if (e.target !== svg) return;
      if (e.button === 1 || (e.button === 0 && e.altKey)) { panDrag(e, w, true); return; }
      if (e.button !== 0) return;
      boxSelect(e, () => { if (!e.shiftKey) chosenKeys.clear(); const b = svg.getBoundingClientRect(); seek(T(e.clientX - b.left)); });
    };
    svg.ondblclick = (e) => {
      if (!shown.length) return;
      const b = svg.getBoundingClientRect(), t = snap(T(e.clientX - b.left)), py = e.clientY - b.top;
      const tr = shown.reduce((best, x) => (Math.abs(Y(at(x.keys, t)) - py) < Math.abs(Y(at(best.keys, t)) - py) ? x : best));
      const k = setKey(tr, t, r4(at(tr.keys, t)));
      chosenKeys.clear(); chosenKeys.add(k);
      edited(`key added at ${t.toFixed(2)} s`);
    };
    void rows;
    return svg;
  };

  const build = () => {
    const sel = target();
    const c = ownClip();
    const roNow = ro();
    // (Record stays clickable on a model's clip: its click makes the editable copy)
    addKey.disabled = onStart.disabled = delClip.disabled = !c || roNow; rec.disabled = !c; addEv.disabled = !c && !evHolder();
    dupModel.style.display = clip.value.startsWith("glb:") && !("why" in h.own(path) && h.own(path).why) ? "" : "none";
    startLab.style.display = c && !roNow ? "flex" : "none"; delClip.style.display = c && !roNow ? "" : "none";
    tabs.style.display = c ? "" : "none"; addKey.style.display = c && !roNow ? "" : "none";
    // Record: shown for a model's clip too, dimmed (Unity greys it on a read-only clip): a click copies it first
    rec.style.display = c ? "" : "none"; rec.style.opacity = roNow ? "0.45" : "";
    rec.title = roNow ? "Record: this is the model's clip (read only): a click makes an editable copy of it (\"<clip> Copy\") and records into that" : RECORD_TIP; addEv.style.display = c || evHolder() ? "" : "none";
    samplesLab.style.display = c && !roNow ? "flex" : "none";
    if (c && document.activeElement !== samples) samples.value = String(fps());
    if (c && document.activeElement !== rotMode) rotMode.value = c.rotation ?? "euler";
    playLab.style.display = c && !roNow ? "flex" : "none";
    if (c && document.activeElement !== defFade) defFade.value = c.fade === undefined ? "" : String(c.fade);
    if (c && document.activeElement !== defSpeed) defSpeed.value = c.speed === undefined ? "" : String(c.speed);
    box.classList.toggle("rec-on", recording && !!c);
    if (!sel) { if (built !== "none") { built = "none"; body.textContent = ""; body.append(el("div", "empty", "Select an object to see its clips, or to make one (Create New Clip).")); } return; }
    if (c) {
      onStart.checked = ownAnim()?.play === c.name;
      // the clip's own Loop Time (saved): the game loops it, or plays it once and holds its last frame
      if (!roNow) { loop.checked = c.loop !== false; loop.title = "Loop Time: the game loops this clip (off: once, its last frame held); saved with the clip"; }
      else loop.title = "loop the preview";
      note.textContent = roNow ? "The model's clip (its glb), read only as Unity's imported clips: its keys, curves and hierarchy to see · click rows to choose curves · ⌘C copies keys · Editable copy (⌘D) to edit" : view === "dope"
        ? "Double-click a row: a key · drag keys (Shift: add to the choice) · ⌘C / ⌘X / ⌘V: copy, cut, paste at the playhead · Delete removes · ● Record keys your moves · saves with ⌘S"
        : "Click rows on the left to choose curves · drag a key (Shift: value only) or its handles · double-click: a key · right-click a key: tangents · saves with ⌘S";
      buildOwn(c); return;
    }
    loop.title = "loop the preview";
    note.textContent = clip.value.startsWith("glb:") ? "The model's clips (its glb) are read only, as Unity's imported clips: Create New Clip makes one to edit." : "";
    if (clip.value.startsWith("glb:")) { buildModel(); return; }
    if (built === `e|${path}`) return; built = `e|${path}`;
    body.textContent = "";
    const why = h.own(path).why;
    const msg = el("div", "empty", why ? why : `${sel.name} has no clip yet.`);
    if (!why) { const b = el("button", "", "Create New Clip"); b.onclick = () => createClip(); msg.append(b); }
    body.append(msg);
  };

  // the selection's clips in the menu: its own (editable), the model's (read only), Create New Clip
  const fill = (keep?: string) => {
    if ((target()?.path ?? "") !== path) autoShown = ""; // another object: its clip shown by itself
    const sel = target(); path = sel?.path ?? "";
    who.textContent = sel ? sel.name : "nothing selected"; who.title = path;
    const had = keep ?? clip.value;
    clip.textContent = "";
    const mine = sel ? h.own(path) : { anim: null, controller: null };
    if (mine.anim?.clips.length) {
      const g = el("optgroup") as HTMLOptGroupElement; g.label = `${mine.controller} (Animator Controller)`;
      for (const c of mine.anim.clips) g.append(new Option(`${c.name} (${clipLength(c).toFixed(2)} s)${mine.anim.play === c.name ? " · default" : ""}`, "own:" + c.name));
      clip.append(g);
    }
    const list = sel ? h.clips(path) : [];
    if (list.length) {
      const g = el("optgroup") as HTMLOptGroupElement; g.label = "The model's clips (read only)";
      for (const c of list) g.append(new Option(`${c.name} (${c.seconds.toFixed(2)} s)${h.library().includes(c.name) ? " · model" : ""}`, "glb:" + c.name));
      clip.append(g);
    }
    if (sel && !("why" in mine && mine.why)) {
      clip.append(new Option("Create New Clip…", "new"));
      if (h.retargetSources?.(path).length) clip.append(new Option("Retarget from another character…", "retarget"));
      // Unity: a clip of the project dragged into the Animator; here, picked from assets/animations
      const free = h.library().filter((n) => !mine.anim?.clips.some((c) => c.name === n)), others = free.filter((n) => h.fits?.(path, n) ?? true), away = free.length - others.length;
      if (others.length || away) {
        const g = el("optgroup") as HTMLOptGroupElement; g.label = "Add a clip from Animations";
        // a clip file of the same name as one of the model's clips says which it is (the model's is read only above)
        const modelNames = new Set(list.map((c) => c.name));
        for (const n of others) { const o = new Option(`+ ${n}${modelNames.has(n) ? " (its file in Animations, editable)" : ""}`, "add:" + n); if (modelNames.has(n)) o.title = `${n}: the clip file assets/animations/…/${n}.anim, a copy you can edit; the model's own ${n} (read only) is listed above`; g.append(o); }
        // the ones left out key another character's bones: Retarget makes them this one's
        if (away) { const o = new Option(`${away} more key another character's bones${h.retargetSources?.(path).length ? ": Retarget from another character…" : ""}`, h.retargetSources?.(path).length ? "retarget" : ""); if (!h.retargetSources?.(path).length) o.disabled = true; o.className = "away"; g.append(o); }
        clip.append(g);
      }
    }
    const values = [...clip.options].map((o) => o.value);
    clip.value = values.includes(had) ? had : values.find((v) => v && v !== "new" && v !== "retarget") ?? "";
    if (!clip.value && clip.options.length) clip.selectedIndex = -1;
    built = "";
  };
  // Create New Clip: its name typed in a small box under the clip menu (Unity's save dialog; prompt() is not there in
  // every browser frame), checked against every clip of assets/animations (the game looks clips up by name)
  /** Create New Clip; with `from`, an editable copy of that model clip (Unity's ⌘D on an imported clip) */
  /** a box under the clip menu kept on the screen: its width capped (its note wraps), moved in from the right and the
   * bottom edges (a window docked low or to the right had its Retarget and Create buttons off the screen) */
  const fitBox = (m: HTMLElement) => {
    m.style.maxWidth = "420px";
    const r = m.getBoundingClientRect();
    if (r.right > innerWidth - 8) m.style.left = `${Math.max(8, innerWidth - 8 - r.width)}px`;
    if (r.bottom > innerHeight - 8) m.style.top = `${Math.max(8, innerHeight - 8 - r.height)}px`;
  };
  const createClip = (from?: string) => {
    if (!path) return;
    const names = new Set(h.library());
    const base = (from ? `${from} Copy` : target()?.name ?? "Clip").replace(/[^A-Za-z0-9_ .()-]/g, "_");
    let n = base; for (let i = 2; names.has(n); i++) n = `${base} ${i}`;
    closeMenu();
    const m = el("div", "pk-anim-menu"), inp = el("input") as HTMLInputElement, ok = el("button", "", "Create"), no = el("button", "", "Cancel"), msg = el("div", "", "");
    m.style.cssText += ";padding:8px;display:flex;flex-direction:column;gap:6px;min-width:260px";
    inp.value = n; inp.style.cssText = "font:inherit;color:inherit;background:#12161a;border:1px solid #3d464f;border-radius:3px;padding:3px 6px";
    msg.style.cssText = "color:#8a96a3;font-size:11px"; msg.textContent = from ? `the keys of ${from} (the model's, read only) in a clip of your own, a state of the Animator; saved as assets/animations/<name>.anim with the next Save` : "saved as assets/animations/<name>.anim with the next Save";
    const bar = el("div"); bar.style.cssText = "display:flex;gap:6px;justify-content:flex-end"; bar.append(no, ok);
    if (from) ok.textContent = "Copy";
    m.append(el("b", "", from ? `Editable copy of ${from}` : "New clip"), inp, msg, bar);
    const r = clip.getBoundingClientRect(); m.style.left = `${r.left}px`; m.style.top = `${r.bottom + 4}px`;
    m.addEventListener("pointerdown", (e) => e.stopPropagation());
    m.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") ok.click(); if (e.key === "Escape") no.click(); });
    document.body.append(m); menuEl = m; fitBox(m); inp.focus(); inp.select();
    no.onclick = () => { closeMenu(); fill(); };
    ok.onclick = () => {
      const name = inp.value.trim();
      if (!name) return;
      if (names.has(name)) { msg.textContent = `assets/animations has a clip ${name} already: another name, or pick it under "Add a clip from Animations"`; msg.style.color = "#e0a050"; return; }
      if (from) { h.stop(); }
      const c = h.create(path, name, from);
      if (!c) { msg.textContent = "not made (letters, digits, _ - . ( ) and spaces only; the status bar says why)"; msg.style.color = "#e0a050"; return; }
      closeMenu(); leaveOwn();
      own.t = 0; chosenKeys.clear(); chosenRows.clear();
      fill("own:" + name);
    };
  };
  // Retarget from another character (Unity's Humanoid, baked): another humanoid character's clip as a clip of this
  // object's own, in a small box under the clip menu (as Create New Clip's): the clip, its name, the feet kept down
  const retargetClip = () => {
    if (!path || !h.retarget) return;
    const sources = h.retargetSources?.(path) ?? []; if (!sources.length) return;
    closeMenu();
    const m = el("div", "pk-anim-menu"), from = el("select") as HTMLSelectElement, inp = el("input") as HTMLInputElement, feetLab = el("label"), feet = el("select") as HTMLSelectElement;
    const ok = el("button", "", "Retarget"), no = el("button", "", "Cancel"), msg = el("div", "", "");
    m.style.cssText += ";padding:8px;display:flex;flex-direction:column;gap:6px;min-width:300px";
    const field = "font:inherit;color:inherit;background:#12161a;border:1px solid #3d464f;border-radius:3px;padding:3px 6px";
    from.style.cssText = field; inp.style.cssText = field; from.className = "rt-from"; inp.className = "rt-name"; feet.className = "rt-feet";
    for (const s of sources) { const g = el("optgroup") as HTMLOptGroupElement; g.label = s.name; for (const c of s.clips) { const o = new Option(`${c.name} (${c.seconds.toFixed(2)} s)`, `${s.object}|${c.key}`); g.append(o); } from.append(g); }
    const names = new Set(h.library()), me = target()?.name ?? "Clip";
    const suggest = () => { const k = from.value.split("|")[1] ?? "", base = `${me} ${k.slice(4)}`.replace(/[^A-Za-z0-9_ .()-]/g, "_"); let n = base; for (let i = 2; names.has(n); i++) n = `${base} ${i}`; return n; };
    let typed = false; inp.value = suggest(); inp.oninput = () => { typed = true; };
    from.onchange = () => { if (!typed) inp.value = suggest(); };
    // the feet: one choice (the first is what a walk or a run wants)
    feet.style.cssText = field + ";flex:1";
    for (const [v, l, t] of [["ik", "Follow the source's steps", "each foot where the source's is, scaled by the legs' length (Unity's Foot IK): the same stride and stance, on the ground, no extra slide"],
      ["ground", "On the ground (the legs' angles only)", "the legs turn as the source's; the body's height keeps the lowest foot on the ground"],
      ["free", "As the clip has them", "the legs' angles and the hips' moves only: a jump or a fall keeps its height"]]) { const o = new Option(l, v); o.title = t; feet.append(o); }
    feetLab.style.cssText = "display:flex;gap:6px;align-items:center"; feetLab.append("Feet", feet);
    msg.style.cssText = "color:#8a96a3;font-size:11px";
    msg.textContent = "Its bones paired by their part (hips, arms, legs, fingers), the hips' moves scaled by the legs' length: a clip of this character's own, saved as assets/animations/<name>.anim with the next Save";
    const bar = el("div"); bar.style.cssText = "display:flex;gap:6px;justify-content:flex-end"; bar.append(no, ok);
    m.append(el("b", "", `Retarget onto ${me}`), from, inp, feetLab, msg, bar);
    const r = clip.getBoundingClientRect(); m.style.left = `${r.left}px`; m.style.top = `${r.bottom + 4}px`;
    m.addEventListener("pointerdown", (e) => e.stopPropagation());
    m.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") ok.click(); if (e.key === "Escape") no.click(); });
    document.body.append(m); menuEl = m; fitBox(m); from.focus();
    no.onclick = () => { closeMenu(); fill(); };
    ok.onclick = () => {
      const name = inp.value.trim(); if (!name) return;
      if (names.has(name)) { msg.textContent = `assets/animations has a clip ${name} already: another name`; msg.style.color = "#e0a050"; return; }
      const [obj, key] = from.value.split("|");
      h.stop();
      const c = h.retarget!(path, name, obj, key, feet.value !== "free", feet.value === "ik");
      if (!c) { msg.textContent = "not made (the status bar says why)"; msg.style.color = "#e0a050"; return; }
      closeMenu(); leaveOwn();
      own.t = 0; chosenKeys.clear(); chosenRows.clear();
      fill("own:" + name);
    };
  };
  /** the model's clip shown (read only) copied into a clip of the object's own, "<clip> <suffix>" (a number when taken),
   * shown in its place; the copy, or why not */
  const copyModel = (suffix: string): KeyClip | string => {
    const from = clip.value.slice(4), names = new Set(h.library()), base = `${from} ${suffix}`;
    let n = base; for (let i = 2; names.has(n); i++) n = `${base} ${i}`;
    h.stop();
    const made = h.create(path, n, from);
    if (!made) return `${from}: no editable copy made (the status bar says why)`;
    leaveOwn(); own.t = 0; chosenKeys.clear(); chosenRows.clear(); fill("own:" + n);
    return ownClip() ?? made;
  };
  // another clip (or object): the pose put back first, so what the next clip does not key is the object's own (as Unity's)
  const leaveOwn = () => { h.rest(); own.playing = false; recording = false; rec.classList.remove("on"); };
  clip.onchange = () => {
    autoShown = ""; // another clip chosen: shown by itself again (only Stop keeps a clip stopped)
    if (clip.value === "new") { createClip(); return; }
    if (clip.value === "retarget") { retargetClip(); return; }
    if (clip.value.startsWith("add:")) { const n = clip.value.slice(4); h.addState(path, n); fill("own:" + n); if (ownClip()) pose(); return; }
    leaveOwn(); h.stop(); own.t = 0; chosenKeys.clear(); chosenRows.clear(); range = null; zoomed = false; vzoomed = false;
    const s = h.state(); if (s && clip.value.startsWith("glb:")) h.play(clip.value.slice(4), loop.checked, Number(speed.value) || 1, path);
    if (ownClip()) pose();
    built = "";
  };
  play.onclick = () => {
    const c = ownClip();
    if (c) { own.playing = !own.playing; own.last = performance.now(); if (own.playing && own.t >= clipLength(c) - 1e-4) own.t = 0; built = ""; return; }
    const name = clip.value.slice(4), s = h.state();
    if (s && s.name === name) { if (s.playing) h.seek(s.t); else h.resume(); return; } // pause where it is, or go on
    if (name && clip.value.startsWith("glb:")) h.play(name, loop.checked, Number(speed.value) || 1, path);
    built = "";
  };
  stop.onclick = () => { if (ownClip()) { own.playing = false; own.t = 0; recording = false; rec.classList.remove("on"); h.rest(); built = ""; return; } h.stop(); built = ""; };
  rec.onclick = () => {
    // the model's clip (read only): an editable copy made, Record on in it
    if (ro()) { const made = copyModel("Copy"); if (typeof made === "string") { h.status?.(made); return; } recording = true; rec.classList.add("on"); own.playing = false; pose(); built = ""; h.status?.(`${made.name}: an editable copy of the model's clip, Record on: a move of the object or a bone is keyed at the playhead`); return; }
    recording = !recording; rec.classList.toggle("on", recording); if (recording) { own.playing = false; pose(); } built = ""; };
  addKey.onclick = () => keyAll();
  addEv.onclick = () => { if (evHolder()) addEvent(); };
  dupModel.onclick = () => { if (clip.value.startsWith("glb:")) createClip(clip.value.slice(4)); };
  samples.addEventListener("change", () => {
    const c = ownClip(); if (!c) return;
    const v = Math.round(Number(samples.value));
    if (!Number.isFinite(v) || v < 1 || v > 120) { samples.value = String(fps()); return; }
    if (v === 30) delete c.sampleRate; else c.sampleRate = v;
    edited(`Samples ${v} frames per second`);
  });
  // the clip's default fade and speed for the code's play (empty or the default value: none kept in the file)
  const setDefault = (key: "fade" | "speed", input: HTMLInputElement) => {
    const c = ownClip(); if (!c || ro()) return;
    const raw = input.value.trim(), v = Math.round(Number(raw) * 1000) / 1000, none = key === "fade" ? 0 : 1;
    if (raw !== "" && (!Number.isFinite(v) || v < 0 || (key === "speed" && v === 0) || v > (key === "fade" ? 10 : 20))) { input.value = c[key] === undefined ? "" : String(c[key]); h.status?.(key === "fade" ? "Fade: 0 to 10 seconds" : "Speed: above 0, up to 20"); return; }
    if (raw === "" || v === none) delete c[key]; else c[key] = v;
    input.value = c[key] === undefined ? "" : String(c[key]);
    edited(key === "fade" ? `played by the code with a ${c.fade ?? 0} s fade` : `played by the code at speed ${c.speed ?? 1}`);
  };
  for (const i of [defFade, defSpeed]) i.addEventListener("keydown", (e) => { if (e.key === "Enter") i.blur(); });
  defFade.addEventListener("change", () => setDefault("fade", defFade));
  defSpeed.addEventListener("change", () => setDefault("speed", defSpeed));
  rotMode.addEventListener("change", () => {
    const c = ownClip(); if (!c || ro()) return;
    if (rotMode.value === "quaternion") c.rotation = "quaternion"; else delete c.rotation;
    edited(`Rotation interpolated as ${rotMode.value === "quaternion" ? "a quaternion (the shortest turn between keys)" : "Euler angles"}`);
  });
  loop.addEventListener("change", () => {
    const c = ownClip(); if (!c || ro()) return;
    if (loop.checked) delete c.loop; else c.loop = false;
    edited(`Loop Time ${loop.checked ? "on" : "off"}`);
  });
  onStart.onchange = () => {
    const c = ownClip(); if (!c) return;
    h.setDefault(path, onStart.checked ? c.name : null); fill();
  };
  delClip.onclick = () => {
    const c = ownClip(); if (!c) return;
    leaveOwn();
    h.removeState(path, c.name);
    fill();
  };
  dope.onclick = () => { view = "dope"; dope.classList.add("on"); curves.classList.remove("on"); built = ""; };
  curves.onclick = () => { view = "curves"; curves.classList.add("on"); dope.classList.remove("on"); range = null; built = ""; };
  x.onclick = () => win.toggle(false);

  // every frame while open: the selection, the rows, the playhead and the time
  const tick = () => {
    if (!open) return;
    const sel = target();
    if ((sel?.path ?? "") !== path) { leaveOwn(); zoomed = false; vzoomed = false; range = null; fill(); }
    const c = ownClip();
    if (h.mirror) mirrorBtn.style.display = c && h.mirror.can(path) ? "" : "none";
    if (h.onion) onionBtn.classList.toggle("on", h.onion.on());
    if (h.adjust) {
      const on = h.adjust.on(), n = h.adjust.count();
      adj.classList.toggle("on", on); adj.textContent = on ? `Adjust${n ? ` (${n})` : ""}` : "Adjust";
      adjApply.style.display = adjDrop.style.display = n ? "" : "none";
    }
    if (c && own.playing && held) own.last = performance.now();
    else if (c && own.playing) {
      const now = performance.now(), len = clipLength(c), from = own.t;
      own.t += ((now - own.last) / 1000) * (Number(speed.value) || 1); own.last = now;
      // the events the time passed: shown in the status bar as the game's onEvent would get them
      for (const ev of eventsBetween(evHolder()?.list() ?? c.events, from - (from === 0 ? 1e-9 : 0), own.t, len, loop.checked)) { box.dataset.lastEvent = ev.name; say(`event ${ev.name}${ev.arg ? `("${ev.arg}")` : ""} at ${ev.t.toFixed(2)} s`); }
      if (own.t >= len) { if (loop.checked && len > 0) own.t %= len; else { own.t = len; own.playing = false; built = ""; } }
      pose();
    }
    build();
    if (c) {
      head.style.display = ""; head.style.left = `${xOf(own.t, laneWidth())}px`;
      if (document.activeElement !== frameIn) frameIn.value = String(Math.round(own.t * fps()));
      time.textContent = `${fmtT(own.t)} / ${fmtT(clipLength(c))}${own.playing ? "" : " ❚❚"}`; time.title = `${own.t.toFixed(2)} s of ${clipLength(c).toFixed(2)} s (seconds:frames at ${fps()} samples)`; play.textContent = own.playing ? "❚❚" : "▶";
    } else {
      const s = h.state();
      // a model clip's events as its preview passes them
      if (s && s.path === path && s.playing && modelLast && modelLast.name === s.name) {
        const evs = evHolder()?.list() ?? [], to = s.t < modelLast.t ? s.t + s.length : s.t;
        for (const ev of eventsBetween(evs, modelLast.t, to, s.length, true)) { box.dataset.lastEvent = ev.name; say(`event ${ev.name}${ev.arg ? `("${ev.arg}")` : ""} at ${ev.t.toFixed(2)} s`); }
      }
      modelLast = s && s.path === path ? { name: s.name, t: s.t } : null;
      if (s && s.path === path) {
        if (document.activeElement !== frameIn) frameIn.value = String(Math.round(s.t * 30));
        head.style.display = ""; head.style.left = `${xOf(s.t, laneWidth())}px`;
        time.textContent = `${s.t.toFixed(2)} / ${s.length.toFixed(2)} s${s.playing ? "" : " ❚❚"}`; play.textContent = s.playing ? "❚❚" : "▶";
      } else { head.style.display = "none"; time.textContent = ""; play.textContent = "▶"; }
    }
    requestAnimationFrame(tick);
  };
  const win: AnimWindow = {
    playing: () => open && (own.playing || !!h.state()?.playing),
    toggle(on = !open) {
      if (open && !on) { leaveOwn(); h.stop(); closeMenu(); }
      const was = open;
      open = on; box.classList.toggle("on", on);
      if (on && !was) place.show(); else if (!on && was) place.hide();
      if (on && !was) { fill(); requestAnimationFrame(tick); }
      remember();
      win.onToggle?.(on);
    },
    open(name) {
      win.toggle(true);
      if ((target()?.path ?? "") !== path) { leaveOwn(); fill(); } // another object just selected
      const c = name ?? h.own(path).anim?.play;
      if (c && [...clip.options].some((o) => o.value === "own:" + c)) { if (clip.value !== "own:" + c) { leaveOwn(); clip.value = "own:" + c; own.t = 0; chosenKeys.clear(); chosenRows.clear(); range = null; pose(); built = ""; } }
      // a model's clip (read only): shown and previewed
      else if (c && [...clip.options].some((o) => o.value === "glb:" + c)) { leaveOwn(); clip.value = "glb:" + c; h.play(c, loop.checked, Number(speed.value) || 1, path); built = ""; }
      remember();
    },
    isOpen: () => open,
    recordTRS, recordValue, willRecord,
    objectPath: () => (open ? path : ""),
    clipInfo() {
      const c = open ? ownClip() : null; if (!c) return null;
      return { name: c.name, t: own.t, len: clipLength(c), fps: fps(), loop: loop.checked && c.loop !== false, playing: own.playing, edits: editCount };
    },
    clipShown: () => (open ? ownClip() : null),
    sampleAt(times, each) {
      const c = open ? ownClip() : null; if (!c) return false;
      for (const t of times) { h.pose(path, c, t); each(t); }
      h.pose(path, c, own.t);
      return true;
    },
    fieldTint(p, v) {
      if (!open || !path || !(p === path || p.startsWith(path + "/"))) return null;
      const out: Record<"pos" | "rot" | "scl", ("anim" | "rec" | "edit" | null)[]> = { pos: [null, null, null], rot: [null, null, null], scl: [null, null, null] };
      const c = ownClip(); if (!c) return out;
      const rel = p === path ? "" : p.slice(path.length + 1), s = h.state();
      // the clip's pose is on the object: its own clip (posed at its playhead), or the model clip's preview (still)
      // (the preview may be the Inspector's, on the bone selected: it covers the node, the same clip, its time the clip's)
      const shown = clip.value.startsWith("glb:") ? clip.value.slice(4) : null;
      const covers = !!s && (s.path === path || p === s.path || p.startsWith(s.path + "/")) && (!shown || s.name === shown);
      // the window poses its own clip, and a model's clip shown read only, at its own playhead
      const mine = !!ownSel() || ro(), posed = mine || covers, playing = mine ? own.playing : !!s?.playing, t = mine ? own.t : s?.t ?? 0;
      for (const prop of ["pos", "rot", "scl"] as const) {
        const trs = ([0, 1, 2] as const).map((ax) => c.tracks.find((x) => x.path === rel && x.prop === prop && x.axis === ax));
        trs.forEach((tr, ax) => { if (tr) out[prop][ax] = recording && !ro() ? "rec" : "anim"; });
        if (!posed || playing || !trs.some(Boolean)) continue;
        const now = v[prop];
        if (prop === "rot") {
          // a turn compared as a turn (two sets of angles can give the same one): the clip's when it keys all three axes
          const cur = new Quaternion(now[0], now[1], now[2], now[3]);
          if (trs.every(Boolean)) {
            const e = trs.map((tr) => (sampleTrack(tr!, t) * Math.PI) / 180), q = Quaternion.FromEulerAngles(e[0], e[1], e[2]);
            const deg = (2 * Math.acos(Math.min(1, Math.abs(Quaternion.Dot(q, cur)))) * 180) / Math.PI;
            if (deg > 0.5) trs.forEach((_, ax) => (out.rot[ax] = "edit"));
          } else {
            const ce = cur.toEulerAngles(), cd = [ce.x, ce.y, ce.z].map((x) => (x * 180) / Math.PI);
            trs.forEach((tr, ax) => { if (!tr) return; const d = Math.abs(((sampleTrack(tr, t) - cd[ax]) % 360 + 540) % 360 - 180); if (d > 0.5) out.rot[ax] = "edit"; });
          }
        } else trs.forEach((tr, ax) => { if (tr && Math.abs(sampleTrack(tr, t) - now[ax]) > 1e-3 * Math.max(1, Math.abs(now[ax]))) out[prop][ax] = "edit"; });
      }
      return out;
    },
    hold(on) { held = on; own.last = performance.now(); },
    applyAdjust(parts, layer, read) {
      let c = ownClip();
      if (!c || !open) return "no clip shown in the Animation window: nothing applied";
      // a model's clip (read only): its keys copied into a clip of the object's own first, as Editable copy makes one
      if (ro()) { const made = copyModel("Adjusted"); if (typeof made === "string") return made; c = made; }
      const len = clipLength(c), r = fps(), frames = Math.max(1, Math.round(len * r)), done: string[] = [];
      for (const [p, off] of parts) {
        if (!(p === path || p.startsWith(path + "/"))) continue;
        const rel = p === path ? "" : p.slice(path.length + 1);
        // each frame: the clip's pose (its own keys), the offset on it; the turns kept continuous (no 360° jumps)
        const rows: Record<"rot" | "pos", CurveKey[][]> = { rot: [[], [], []], pos: [[], [], []] };
        let prev: number[] | null = null;
        for (let k = 0; k <= frames; k++) {
          const t = Math.min(len, k / r); h.pose(path, c, t); layer();
          const v = read(p); if (!v) break;
          if (off.rot) {
            const q = new Quaternion(v.rot[0], v.rot[1], v.rot[2], v.rot[3]), e = q.toEulerAngles();
            const deg = [e.x, e.y, e.z].map((x, i) => { let d = (x * 180) / Math.PI; if (prev) while (Math.abs(d - prev[i]) > 180) d += d > prev[i] ? -360 : 360; return d; });
            prev = deg; deg.forEach((d, i) => rows.rot[i].push([r4(t), r4(d), 0, 0, 1]));
          }
          if (off.pos) v.pos.forEach((x, i) => rows.pos[i].push([r4(t), r4(x), 0, 0, 1]));
        }
        for (const prop of ["rot", "pos"] as const) {
          if (!off[prop] || !rows[prop][0].length) continue;
          c.tracks = c.tracks.filter((x) => !(x.path === rel && x.prop === prop));
          for (const ax of [0, 1, 2] as const) c.tracks.push({ path: rel, prop, axis: ax, keys: rows[prop][ax] });
        }
        done.push(partName(rel));
      }
      if (!done.length) { pose(); return "Adjust: no change under this clip's object"; }
      edited(`Adjust applied to ${c.name}: ${done.join(", ")} on its ${frames + 1} frames`);
      return `Adjust applied to ${c.name} (${done.length} part${done.length > 1 ? "s" : ""}, ${frames + 1} frames): not saved yet, Save writes it`;
    },
    refresh() { if (!open) return; modelView = null; const keep = clip.value; for (const k of [...chosenKeys]) chosenKeys.delete(k); fill(keep); if (ownClip()) pose(); else h.rest(); },
  };
  // a floating window (its title bar drags it, its corner resizes it) or a tab of the Project panel (floatwin.ts); first
  // between the hierarchy and the Inspector, above the Project panel
  const place = dockable({
    id: "animation", label: "Animation", box, handle: hd, dock: () => h.dock?.() ?? null,
    defaults: () => ({ x: 232, y: Math.max(40, innerHeight - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ed-bottom")) || 260) - 8 - 280), w: Math.max(420, innerWidth - 232 - 330), h: 280 }),
    onClose: () => win.toggle(false),
  });
  // open across the page's reloads (a save that writes a new file reloads it): this tab only, the clip shown kept
  const remember = () => { try { sessionStorage.setItem(OPEN_KEY, JSON.stringify({ open, clip: clip.value })); } catch { /* not kept */ } };
  clip.addEventListener("change", remember);
  try {
    const k = JSON.parse(sessionStorage.getItem(OPEN_KEY) ?? "null") as { open: boolean; clip: string } | null;
    if (k?.open) setTimeout(() => { win.toggle(true); if (k.clip.startsWith("own:")) win.open(k.clip.slice(4)); }, 300); // after the selection is back
  } catch { /* closed */ }
  return win;
}
