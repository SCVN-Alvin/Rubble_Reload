// Kit. Dev only: Unity's Animator window for the edit mode, on the selected object's Animator Controller
// (assets/animations/<name>.controller, scene/keyclips.ts):
// - the graph: Entry (its arrow to the default state), Any State, a box per state (its clip); drag a box to move it,
//   right-click a state: Make Transition (then click the state it goes to), Set as Default State, Open in Animation,
//   Remove State; right-click the grid: Create State (a clip of assets/animations); click an arrow to choose it; Delete
//   removes the chosen arrow or state;
// - Parameters (left): + Float / Int / Bool / Trigger, each named and given its start value; renamed or removed, the
//   conditions naming it follow;
// - the Inspector (right): a transition's Has Exit Time, Exit Time, Transition Duration (s), Can Transition To Self (Any
//   State's), Interruption and Conditions; a state's clip, Speed and its Multiplier parameter, default and transitions out;
//   a Blend Tree (right-click the grid › Create Blend Tree, or a state's Make Blend Tree): its Float parameter and its
//   motions, each a clip at a value;
// - Preview: the controller played on the object in the edit view (the game's own player, scene/keyclips.ts KeyClips), the
//   state playing lit with its time, the parameters' fields set the live values (a trigger fires); Stop puts the object
//   back. Every edit is one undo step and saves with the controller's file (⌘S).
// - Sub-State Machines (Unity's): right-click the grid › Create Sub-State Machine; a machine is a box, double-click it to
//   go in (the path above the graph goes back, as the (Up) box does); drag a state onto a machine's box (or (Up)) to move
//   it there, or right-click › Move to; a transition to a state in a machine: Make Transition, then click the machine and
//   choose the state. The game plays the states as one list: machines only group them in this window.

import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { dockable, type DockApi } from "./floatwin";
import { ANY_STATE, KeyClips, type AnimCondition, type AnimController, type AnimLayer, type AnimParam, type AnimTransition, type CondMode, type KeyProp, type LookTarget, type NodeAnim, type ParamType, type StateInfo } from "../scene/keyclips";

export interface AnimatorHost {
  selected(): { path: string; name: string } | null;
  /** an object of that path is in the scene (a locked window lets go of one deleted) */
  exists(path: string): boolean;
  /** the selected object's Animator Controller (edited in place) and its name; null: no Animator */
  controller(path: string): { name: string; ctrl: AnimController } | null;
  /** a clip's length and Loop Time (`model`: the character's glb clip), or null when there is none of that name */
  clipInfo(name: string): { seconds: number; loop: boolean; model?: boolean } | null;
  /** every clip of assets/animations, then the selected character's model clips */
  library(): string[];
  /** an edit of the controller is done (`live`: a drag goes on) */
  changed(path: string, live: boolean, what: string): void;
  /** a clip of assets/animations made a state of the controller (of its layer `layer`, 0 the Base Layer) */
  addState(path: string, clip: string, layer?: number): void;
  /** what an Avatar Mask can keep on the object: a humanoid's body parts (each its nodes, by their paths under the object;
   * null: not a humanoid) and its nodes (path under the object, depth) */
  maskChoices?(path: string): { parts: { id: string; label: string; include: string[] }[] | null; nodes: { rel: string; depth: number }[] };
  /** the Animation window on that state's clip */
  openClip(state: string): void;
  /** the object's clips as the game's player takes them */
  anim(path: string): NodeAnim | null;
  /** the object's nodes for a preview (each kept as it was, put back by `rest`) */
  preview(path: string): { node: (p: string) => TransformNode | undefined; rest: (p: string) => number[] | undefined; restValue?: (p: string, prop: KeyProp, axis: 0 | 1 | 2) => number | undefined; look?: (p: string) => LookTarget | undefined } | null;
  rest(): void;
  /** the preview's layers laid over after each frame's animations (KeyClips.attach on the edit view's scene); the call it
   * returns stops that */
  late?(kc: KeyClips): () => void;
  status(msg: string): void;
  /** the Project panel's tabs, where the window docks (floatwin.ts) */
  dock?(): DockApi | null;
}
export interface AnimatorWindow { toggle(on?: boolean): void; isOpen(): boolean; onToggle?: (on: boolean) => void; refresh(): void;
  /** its Preview runs (the controller played on the object) */
  previewing(): boolean }

const CSS = `
.pk-ator { position: fixed; z-index: 13; display: none; flex-direction: column; background: #1b2025; border: 1px solid #3d464f; border-radius: 5px;
  box-shadow: 0 6px 18px rgba(0,0,0,.45); font: 12px system-ui, sans-serif; color: #e8ecef; overflow: hidden; outline: none; }
.pk-ator.on { display: flex; }
.pk-ator .hd { display: flex; align-items: center; gap: 6px; padding: 5px 8px; border-bottom: 1px solid #2c333a; background: #20262c; }
.pk-ator .hd b { font-weight: 600; } .pk-ator .hd .who { color: #9ad0ff; } .pk-ator .hd .ctl { color: #e0a050; } .pk-ator .hd .sp { flex: 1; }
.pk-ator button { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 7px; cursor: pointer; }
.pk-ator button:hover { background: #36404a; } .pk-ator button:disabled { opacity: .4; cursor: default; } .pk-ator button.on { background: #3a6ea5; border-color: #4f86c0; }
.pk-ator .x { background: none; border: 0; color: #8a96a3; }
.pk-ator button.lock { background: none; border: 0; padding: 0 3px; opacity: .55; } .pk-ator button.lock:hover { opacity: 1; background: none; }
.pk-ator button.lock.on { opacity: 1; color: #f0c65a; }
.pk-ator input, .pk-ator select { font: inherit; color: inherit; background: #12161a; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 4px; min-width: 0; }
.pk-ator .main { flex: 1; display: grid; grid-template-columns: 210px 1fr 230px; min-height: 0; }
.pk-ator .pane { overflow: auto; padding: 6px; border-right: 1px solid #2c333a; }
.pk-ator .pane.ins { border-right: 0; border-left: 1px solid #2c333a; }
.pk-ator .pane h5 { margin: 0 0 6px; font-size: 11px; font-weight: 600; color: #9aa5b0; display: flex; align-items: center; gap: 6px; text-transform: uppercase; letter-spacing: .04em; }
.pk-ator .pane h5 span { flex: 1; }
.pk-ator .prm { display: grid; grid-template-columns: 1fr 62px 18px; gap: 4px; align-items: center; margin-bottom: 3px; }
.pk-ator .prm .ty { font-size: 9px; color: #8a96a3; grid-column: 1 / -1; margin-top: -2px; }
.pk-ator .graph { position: relative; overflow: hidden; background: #15191d; cursor: grab; }
.pk-ator .graph svg { position: absolute; inset: 0; width: 100%; height: 100%; user-select: none; }
.pk-ator .row { display: grid; grid-template-columns: 96px 1fr; gap: 4px 6px; align-items: center; margin-bottom: 4px; }
.pk-ator .muted { color: #8a96a3; font-size: 11px; line-height: 1.45; } .pk-ator .warn { color: #e0a050; font-size: 11px; }
.pk-ator .cond { display: grid; grid-template-columns: 1fr 72px 48px 18px; gap: 3px; margin-bottom: 3px; }
.pk-ator .tr { padding: 2px 6px; border-radius: 3px; background: #1f252b; margin-bottom: 2px; cursor: pointer; } .pk-ator .tr:hover { background: #2a4766; }
.pk-ator .note { padding: 3px 8px; color: #6f7b86; font-size: 11px; border-top: 1px solid #2c333a; }
.pk-ator .lay { display: flex; flex-wrap: wrap; align-items: center; column-gap: 6px; padding: 3px 6px; border-radius: 3px; background: #1f252b; margin-bottom: 2px; cursor: pointer; }
.pk-ator .lay:hover { background: #2a3138; } .pk-ator .lay.on { background: #2a4766; } .pk-ator .lay span:first-child { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pk-ator .lay .w { flex-basis: 100%; color: #8a96a3; font-size: 11px; }
.pk-ator .lset { border: 1px solid #2c333a; border-radius: 4px; padding: 6px; margin: 4px 0 10px; }
.pk-ator .lset .row { grid-template-columns: 56px minmax(0, 1fr); } .pk-ator .lset .row input:not([type=range]):not([type=checkbox]), .pk-ator .lset .row select { min-width: 0; flex: 1; }
.pk-ator .lset input[type=range] { padding: 0; accent-color: #d39a1c; }
.pk-ator .mask { max-height: 150px; overflow: auto; margin-top: 3px; }
.pk-ator .mask label { display: flex; align-items: center; gap: 5px; font-size: 11px; padding: 1px 0; white-space: nowrap; }
.pk-ator .mask input { width: auto; }
.pk-ator .crumbs { position: absolute; left: 8px; top: 6px; z-index: 1; font-size: 11px; color: #9aa5b0; background: rgba(21,25,29,.85); padding: 2px 6px; border-radius: 3px; }
.pk-ator .crumbs a { color: #9ad0ff; cursor: pointer; text-decoration: none; } .pk-ator .crumbs a:hover { text-decoration: underline; } .pk-ator .crumbs b { color: #e8ecef; font-weight: 600; }
`;

const W = 128, H = 32, SNAP = 10;
const ENTRY = "@entry", ANY = "@any", SM = "@sm:", UP = "@up";
const MODES: Record<ParamType, CondMode[]> = { float: ["greater", "less"], int: ["greater", "less", "equals", "notEqual"], bool: ["if", "ifNot"], trigger: ["if"] };
const MODE_NAME: Record<CondMode, string> = { if: "true", ifNot: "false", greater: "Greater", less: "Less", equals: "Equals", notEqual: "NotEqual" };
const TYPE_NAME: Record<ParamType, string> = { float: "Float", int: "Int", bool: "Bool", trigger: "Trigger" };
const OPEN_KEY = "pk-ator-open", LOCK_KEY = "pk-ator-lock";

export function animatorWindow(h: AnimatorHost): AnimatorWindow {
  if (!document.getElementById("pk-ator-css")) { const s = document.createElement("style"); s.id = "pk-ator-css"; s.textContent = CSS; document.head.append(s); }
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const NS = "http://www.w3.org/2000/svg";
  const sv = <K extends keyof SVGElementTagNameMap>(tag: K, a: Record<string, string | number> = {}) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); return e; };

  const box = el("div", "ed pk-ator"); box.tabIndex = -1;
  const who = el("span", "who", "—"), ctl = el("span", "ctl", "");
  const prev = el("button", "", "▶ Preview"), x = el("button", "x", "✕");
  prev.title = "play the controller on this object in the edit view: the state playing is lit, the Parameters set its live values (a trigger fires); Stop puts the object back";
  x.title = "close the Animator window";
  // Unity's lock: the window keeps its object (its controller, its preview) while other things are selected
  const lockBtn = el("button", "lock", "🔓");
  let locked: { path: string; name: string } | null = null;
  try { const k = JSON.parse(sessionStorage.getItem(LOCK_KEY) ?? "null"); if (k?.path) locked = k; } catch { /* none */ }
  const target = (): { path: string; name: string } | null => {
    if (locked && !h.exists(locked.path)) { locked = null; showLock(); } // the object is gone: unlocked
    return locked ?? h.selected();
  };
  const showLock = () => {
    lockBtn.textContent = locked ? "🔒" : "🔓"; lockBtn.classList.toggle("on", !!locked);
    lockBtn.title = locked ? `locked on ${locked.name}: other selections leave this window as it is (click to unlock)` : "lock: keep this window on its object while other things are selected (Unity's lock)";
    try { sessionStorage.setItem(LOCK_KEY, JSON.stringify(locked)); } catch { /* not kept */ }
  };
  lockBtn.onclick = () => {
    if (locked) { locked = null; showLock(); h.status("Animator window unlocked: it follows the selection"); return; }
    const s0 = h.selected(); if (!s0) { h.status("select an object first, then lock the window on it"); return; }
    locked = s0; showLock(); h.status(`Animator window locked on ${s0.name}`);
  };
  showLock();
  const hd = el("div", "hd"); hd.append(el("b", "", "Animator"), who, ctl, el("span", "sp"), prev, lockBtn, x);
  const params = el("div", "pane"), graphBox = el("div", "graph"), ins = el("div", "pane ins");
  const svg = sv("svg"); graphBox.append(svg);
  const main = el("div", "main"); main.append(params, graphBox, ins);
  const note = el("div", "note", "Right-click a state: Make Transition, Set as Default · right-click the grid: Create State · drag a box to move it, the grid to pan, the wheel to zoom, F to frame · Delete removes the chosen arrow or state · saves with ⌘S");
  box.append(hd, main, note);
  document.body.append(box);
  for (const t of ["pointerdown", "wheel", "keydown"]) box.addEventListener(t, (e) => e.stopPropagation());

  let open = false, path = "";
  let chosen: { kind: "state"; name: string } | { kind: "tr"; tr: AnimTransition } | { kind: "entry" } | { kind: "any" } | { kind: "machine"; path: string } | null = null;
  // the Sub-State Machine shown ("": the layer's top), back to the top when the controller or the layer changes
  let level = "", levelKey = "";
  let making: string | null = null; // a transition being made: from this state (or Any State), to the next state clicked
  let pan = { x: 0, y: 0 }, pointer = { x: 0, y: 0 }, zoom = 1, framed = "";
  let run: KeyClips | null = null, last = 0;

  // the layer shown (0: the Base Layer): its states, transitions and default in the graph and the Inspector; the
  // parameters are the controller's (one set for every layer)
  let layer = 0;
  const layerView = (c: AnimController, i: number): AnimController => {
    const l = i > 0 ? c.layers?.[i - 1] : undefined; if (!l) return c;
    const shared = new Set<PropertyKey>(["parameters", "clipEvents", "layers"]);
    return new Proxy(l as unknown as AnimController, {
      get: (t, k) => (shared.has(k) ? (c as unknown as Record<PropertyKey, unknown>)[k] : (t as unknown as Record<PropertyKey, unknown>)[k]),
      set: (t, k, v) => { if (shared.has(k)) (c as unknown as Record<PropertyKey, unknown>)[k] = v; else (t as unknown as Record<PropertyKey, unknown>)[k] = v; return true; },
    });
  };
  const cur = () => {
    const c = path ? h.controller(path) : null; if (!c) return null;
    if (layer > (c.ctrl.layers?.length ?? 0)) layer = 0;
    return { name: c.name, ctrl: layerView(c.ctrl, layer), root: c.ctrl };
  };
  const edited = (what: string, live = false) => { h.changed(path, live, what); draw(); };

  // ---- the menus
  let menuEl: HTMLElement | null = null;
  const closeMenu = () => { menuEl?.remove(); menuEl = null; };
  window.addEventListener("pointerdown", (e) => { if (menuEl && !menuEl.contains(e.target as Node)) closeMenu(); }, true);
  const menu = (items: ([string, () => void] | string)[], at: { x: number; y: number }) => {
    closeMenu();
    const m = el("div", "pk-anim-menu");
    for (const it of items) { if (typeof it === "string") { m.append(el("div", "h", it)); continue; } const d = el("div", "", it[0]); d.onclick = () => { closeMenu(); it[1](); }; m.append(d); }
    m.style.left = `${Math.min(at.x, window.innerWidth - 220)}px`; m.style.top = `${Math.min(at.y, window.innerHeight - 40)}px`;
    m.addEventListener("pointerdown", (e) => e.stopPropagation());
    document.body.append(m); menuEl = m;
    const r = m.getBoundingClientRect(); if (r.bottom > window.innerHeight - 4) m.style.top = `${Math.max(4, window.innerHeight - 4 - r.height)}px`;
  };

  // ---- where each box is (the controller's `graph`, else laid out in a grid)
  const posOf = (ctrl: AnimController, key: string): [number, number] => {
    const g = ctrl.graph?.[key]; if (g) return g;
    if (key === ENTRY) return [20, 30];
    if (key === ANY) return [20, 110];
    if (key === UP) return [20, 190];
    if (key.startsWith(SM)) { const p = key.slice(SM.length), i = Math.max(0, kidsAt(ctrl, parentOf(p)).indexOf(p)); return [200 + (i % 3) * 170, 30 + (Math.ceil(statesAt(ctrl, parentOf(p)).length / 3) + Math.floor(i / 3)) * 80]; }
    const i = Math.max(0, ctrl.states.indexOf(key));
    return [200 + (i % 3) * 170, 30 + Math.floor(i / 3) * 80];
  };
  /** a new box's place: where it was asked for, or the nearest spot below (then to the right) that no box covers (a state
   * made where Entry sits was drawn on top of it) */
  const freeAt = (ctrl: AnimController, at: [number, number], self?: string): [number, number] => {
    const keys = [ENTRY, ANY, ...ctrl.states.filter((k) => k !== self)], hit = (x: number, y: number) => keys.some((k) => { const [px, py] = posOf(ctrl, k); return Math.abs(px - x) < W + 10 && Math.abs(py - y) < H + 10; });
    for (let col = 0; col < 6; col++) for (let row = 0; row < 8; row++) { const x = at[0] + col * (W + 30), y = at[1] + row * (H + 20); if (!hit(x, y)) return [x, y]; }
    return at;
  };
  const keyOfFrom = (from: string) => (from === ANY_STATE ? ANY : from);
  const center = (ctrl: AnimController, key: string) => { const [px, py] = posOf(ctrl, key); return { x: px + W / 2, y: py + H / 2 }; };
  // the point where the line from a box's centre toward (dx, dy) leaves the box
  const edge = (c: { x: number; y: number }, dx: number, dy: number) => { const s = Math.min(W / 2 / Math.max(1e-6, Math.abs(dx)), H / 2 / Math.max(1e-6, Math.abs(dy))); return { x: c.x + dx * s, y: c.y + dy * s }; };

  // ---- Sub-State Machines: a machine's path, the one above it, its name; what each level holds
  const parentOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
  const nameOf = (p: string) => p.slice(p.lastIndexOf("/") + 1);
  const groupOf = (ctrl: AnimController, s: string) => ctrl.groups?.[s] ?? "";
  const machinesOf = (ctrl: AnimController) => { const all = new Set(ctrl.machines ?? []); for (const g of Object.values(ctrl.groups ?? {})) for (let p = g; p; p = parentOf(p)) all.add(p); return [...all]; };
  const kidsAt = (ctrl: AnimController, lvl: string) => machinesOf(ctrl).filter((m) => parentOf(m) === lvl).sort();
  const statesAt = (ctrl: AnimController, lvl: string) => ctrl.states.filter((s) => groupOf(ctrl, s) === lvl);
  const inside = (p: string, lvl: string) => p === lvl || p.startsWith(lvl + "/");
  /** the states in a machine and the machines under it */
  const statesIn = (ctrl: AnimController, lvl: string) => ctrl.states.filter((s) => inside(groupOf(ctrl, s), lvl));
  /** where a state shows at the level shown: its own box, the box of the machine under this level it sits in, or (Up) */
  const shownAs = (ctrl: AnimController, s: string): string | null => {
    const g = groupOf(ctrl, s);
    if (g === level) return s;
    if (level === "" || g.startsWith(level + "/")) { const rest = level ? g.slice(level.length + 1) : g; return SM + (level ? `${level}/` : "") + rest.split("/")[0]; }
    return level ? UP : null;
  };
  const levelName = (p: string) => (p ? nameOf(p) : layer ? (cur()?.root.layers?.[layer - 1]?.name ?? "Layer") : "Base Layer");
  /** a machine's name free among its siblings */
  const freeMachine = (ctrl: AnimController, lvl: string, base = "New StateMachine") => { const taken = new Set(kidsAt(ctrl, lvl).map(nameOf)); let n = base; for (let i = 2; taken.has(n); i++) n = `${base} ${i}`; return lvl ? `${lvl}/${n}` : n; };
  const setGroup = (ctrl: AnimController, s: string, to: string) => { if (to) (ctrl.groups ??= {})[s] = to; else if (ctrl.groups) { delete ctrl.groups[s]; if (!Object.keys(ctrl.groups).length) delete ctrl.groups; } };
  /** a machine renamed (its path's last part): its states, the machines under it and their boxes follow */
  const renameMachine = (ctrl: AnimController, from: string, name: string) => {
    const to = (parentOf(from) ? parentOf(from) + "/" : "") + name, swap = (p: string) => (inside(p, from) ? to + p.slice(from.length) : p);
    ctrl.machines = machinesOf(ctrl).map(swap);
    for (const s of Object.keys(ctrl.groups ?? {})) ctrl.groups![s] = swap(ctrl.groups![s]);
    for (const k of Object.keys(ctrl.graph ?? {})) if (k.startsWith(SM) && inside(k.slice(SM.length), from)) { ctrl.graph![SM + swap(k.slice(SM.length))] = ctrl.graph![k]; delete ctrl.graph![k]; }
    if (inside(level, from)) level = swap(level);
    chosen = { kind: "machine", path: to };
    edited(`Sub-State Machine ${nameOf(from)} renamed to ${name}`);
  };
  /** a machine deleted, as Unity deletes one: with the states in it (and their transitions); ⌘Z brings them back */
  const removeMachine = (ctrl: AnimController, p: string) => {
    const gone = new Set(statesIn(ctrl, p));
    ctrl.states = ctrl.states.filter((s) => !gone.has(s));
    ctrl.transitions = (ctrl.transitions ?? []).filter((t) => !gone.has(t.from) && !gone.has(t.to));
    for (const s of gone) { if (ctrl.graph) delete ctrl.graph[s]; if (ctrl.info) delete ctrl.info[s]; if (ctrl.groups) delete ctrl.groups[s]; }
    if (ctrl.info && !Object.keys(ctrl.info).length) delete ctrl.info;
    if (ctrl.groups && !Object.keys(ctrl.groups).length) delete ctrl.groups;
    ctrl.machines = machinesOf(ctrl).filter((m) => !inside(m, p)); if (!ctrl.machines.length) delete ctrl.machines;
    for (const k of Object.keys(ctrl.graph ?? {})) if (k.startsWith(SM) && inside(k.slice(SM.length), p)) delete ctrl.graph![k];
    if (ctrl.default && gone.has(ctrl.default)) { if (ctrl.states[0]) ctrl.default = ctrl.states[0]; else delete ctrl.default; }
    chosen = null; edited(`Sub-State Machine ${nameOf(p)} deleted${gone.size ? ` with its ${gone.size} state${gone.size === 1 ? "" : "s"}` : ""}`);
  };

  // ---- the graph (each frame of a preview, a drag, a pan: the graph only; an edit: the panes too)
  const draw = () => { drawHead(); drawGraph(); drawParams(); drawIns(); };
  /** the header: the object and its controller (an Animator added or taken off while the window is open shows at once) */
  const drawHead = () => { const sel = target(); who.textContent = sel ? sel.name : "nothing selected"; ctl.textContent = cur() ? `· ${cur()!.name}.controller` : sel ? "· no Animator" : ""; };
  const drawGraph = () => {
    svg.textContent = "";
    const c = cur();
    if (!c) return;
    const ctrl = c.ctrl;
    if (levelKey !== `${path}|${c.name}|${layer}`) { levelKey = `${path}|${c.name}|${layer}`; level = ""; }
    if (level && !machinesOf(ctrl).includes(level)) level = "";
    drawCrumbs(ctrl);
    // the whole graph in view the first time a controller (or a machine) shows (and on F)
    if (framed !== `${path}|${c.name}|${layer}|${level}`) { framed = `${path}|${c.name}|${layer}|${level}`; frameAll(ctrl); }
    const g = sv("g", { transform: `translate(${pan.x},${pan.y}) scale(${zoom})` });
    // a dotted grid
    const defs = sv("defs"), pat = sv("pattern", { id: "pk-ator-grid", width: 20, height: 20, patternUnits: "userSpaceOnUse" });
    pat.append(sv("circle", { cx: 1, cy: 1, r: 0.8, fill: "#2a3138" })); defs.append(pat);
    const marker = sv("marker", { id: "pk-ator-arrow", viewBox: "0 0 10 10", refX: 5, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" });
    marker.append(sv("path", { d: "M0,0 L10,5 L0,10 z", fill: "#cfd6dc" })); defs.append(marker);
    const markerSel = sv("marker", { id: "pk-ator-arrow-sel", viewBox: "0 0 10 10", refX: 5, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" });
    markerSel.append(sv("path", { d: "M0,0 L10,5 L0,10 z", fill: "#4fa3ff" })); defs.append(markerSel);
    svg.append(defs, sv("rect", { x: 0, y: 0, width: "100%", height: "100%", fill: "url(#pk-ator-grid)" }));
    svg.append(g);
    // the arrows: Entry → the default state, then each transition (a pair both ways drawn side by side)
    const line = (a: { x: number; y: number }, b: { x: number; y: number }, sel: boolean, entry = false, onPick?: (e: PointerEvent) => void) => {
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const seg = sv("path", { d: `M${a.x},${a.y} L${mx},${my} L${b.x},${b.y}`, stroke: sel ? "#4fa3ff" : entry ? "#e08a3a" : "#cfd6dc", "stroke-width": sel ? 2 : 1.3, fill: "none", "marker-mid": `url(#${sel ? "pk-ator-arrow-sel" : "pk-ator-arrow"})` });
      g.append(seg);
      if (onPick) { const hit = sv("path", { d: `M${a.x},${a.y} L${b.x},${b.y}`, stroke: "transparent", "stroke-width": 10, fill: "none" }); hit.style.cursor = "pointer"; hit.onpointerdown = (e) => { e.stopPropagation(); onPick(e); }; g.append(hit); }
    };
    const def = ctrl.default && ctrl.states.includes(ctrl.default) ? shownAs(ctrl, ctrl.default) : null;
    if (!level && def) {
      const a = center(ctrl, ENTRY), b = center(ctrl, def), dx = b.x - a.x, dy = b.y - a.y;
      line(edge(a, dx, dy), edge(b, -dx, -dy), false, true);
    }
    // each transition between the boxes of this level its states show as (one inside a machine, or above: its box)
    const ends = (t: AnimTransition) => [t.from === ANY_STATE ? ANY : ctrl.states.includes(t.from) ? shownAs(ctrl, t.from) : null, ctrl.states.includes(t.to) ? shownAs(ctrl, t.to) : null] as const;
    for (const tr of ctrl.transitions ?? []) {
      const [ka, kb] = ends(tr);
      if (!ka || !kb || ka === kb || (ka === UP && kb === UP)) continue;
      const a = center(ctrl, ka), b = center(ctrl, kb), dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
      const back = (ctrl.transitions ?? []).some((o) => { const [oa, ob] = ends(o); return oa === kb && ob === ka; });
      const off = back ? 5 : 0, ox = (-dy / len) * off, oy = (dx / len) * off;
      const p = edge(a, dx, dy), q = edge(b, -dx, -dy);
      line({ x: p.x + ox, y: p.y + oy }, { x: q.x + ox, y: q.y + oy }, chosen?.kind === "tr" && chosen.tr === tr, false, () => { chosen = { kind: "tr", tr }; making = null; draw(); });
    }
    // a transition being made: a line from its state to the pointer
    if (making) { const a = center(ctrl, making === ANY_STATE ? ANY : shownAs(ctrl, making) ?? keyOfFrom(making)); g.append(sv("path", { d: `M${a.x},${a.y} L${(pointer.x - pan.x) / zoom},${(pointer.y - pan.y) / zoom}`, stroke: "#4fa3ff", "stroke-width": 1.5, "stroke-dasharray": "4 3", fill: "none" })); }
    // the boxes
    const live = layer ? run?.layerState(path, layer) : run?.state(path);
    const boxFor = (key: string, label: string, fill: string, kind: "state" | "entry" | "any") => {
      const [px, py] = posOf(ctrl, key), isSel = (kind === "state" && chosen?.kind === "state" && chosen.name === key) || (kind !== "state" && chosen?.kind === kind);
      const grp = sv("g", { transform: `translate(${px},${py})` }); grp.style.cursor = making && kind === "state" ? "crosshair" : "move";
      grp.append(sv("rect", { width: W, height: H, rx: 4, fill, stroke: isSel ? "#4fa3ff" : live?.name === key ? "#7bd88f" : "#12161a", "stroke-width": isSel || live?.name === key ? 2 : 1 }));
      const t = sv("text", { x: W / 2, y: H / 2 + 4, "text-anchor": "middle", fill: "#f2f4f6", "font-size": 12 }); t.textContent = label.length > 18 ? label.slice(0, 8) + "…" + label.slice(-9) : label; // its start and its end (two clips of one object differ at the end)
      grp.append(t);
      if (kind === "state" && live?.name === key) { const f = live.normalized % 1 || (live.normalized >= 1 ? 1 : 0); grp.append(sv("rect", { x: 3, y: H - 5, width: Math.max(1, (W - 6) * f), height: 3, fill: "#7bd88f", rx: 1 })); }
      if (kind === "state" && ctrl.info?.[key]?.blend) grp.append(Object.assign(sv("text", { x: W - 6, y: 11, "text-anchor": "end", fill: "#9ad0ff", "font-size": 9 }), { textContent: "blend" }));
      else if (kind === "state" && !h.clipInfo(key)) grp.append(Object.assign(sv("text", { x: W - 6, y: 11, "text-anchor": "end", fill: "#e0a050", "font-size": 10 }), { textContent: "missing" }));
      grp.onpointerdown = (e) => boxDown(e, key, kind);
      grp.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); boxMenu(e, key, kind); };
      g.append(grp);
    };
    if (!level) boxFor(ENTRY, "Entry", "#2f6b33", "entry");
    boxFor(ANY, "Any State", "#2b6f73", "any");
    for (const st of statesAt(ctrl, level)) boxFor(st, st, st === ctrl.default ? "#b0601c" : "#4a545e", "state");
    // a Sub-State Machine: a box of its own (a double border), double-click to go in; lit while one of its states plays
    const machineBox = (key: string, label: string, kind: "machine" | "up", target: string) => {
      const [px, py] = posOf(ctrl, key), isSel = kind === "machine" && chosen?.kind === "machine" && chosen.path === target;
      const playing = kind === "machine" && !!live?.name && inside(groupOf(ctrl, live.name), target);
      const grp = sv("g", { transform: `translate(${px},${py})` }); grp.style.cursor = making ? "crosshair" : "move";
      grp.dataset.key = key;
      grp.append(sv("rect", { width: W, height: H, rx: 10, fill: kind === "up" ? "#3b3f48" : "#3d4f63", stroke: isSel ? "#4fa3ff" : playing ? "#7bd88f" : "#9aa5b0", "stroke-width": isSel || playing ? 2 : 1 }));
      grp.append(sv("rect", { x: 3, y: 3, width: W - 6, height: H - 6, rx: 8, fill: "none", stroke: "#12161a", "stroke-width": 1 }));
      const t = sv("text", { x: W / 2, y: H / 2 + 4, "text-anchor": "middle", fill: "#f2f4f6", "font-size": 12 }); t.textContent = label.length > 18 ? label.slice(0, 17) + "…" : label;
      grp.append(t);
      grp.onpointerdown = (e) => boxDown(e, key, kind);
      grp.ondblclick = (e) => { e.stopPropagation(); level = target; chosen = null; making = null; draw(); };
      grp.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); boxMenu(e, key, kind); };
      g.append(grp);
    };
    for (const m of kidsAt(ctrl, level)) machineBox(SM + m, nameOf(m), "machine", m);
    if (level) machineBox(UP, `(Up) ${levelName(parentOf(level))}`, "up", parentOf(level));
  };
  /** the path of the machine shown, above the graph: a click goes back to that level */
  const crumbs = el("div", "crumbs"); graphBox.append(crumbs);
  const drawCrumbs = (ctrl: AnimController) => {
    crumbs.textContent = "";
    const parts = level ? level.split("/") : [];
    const go = (to: string, label: string) => { const a = el("a", "", label); a.onclick = (e) => { e.stopPropagation(); level = to; chosen = null; making = null; draw(); }; a.onpointerdown = (e) => e.stopPropagation(); return a; };
    if (!parts.length) { crumbs.append(el("b", "", levelName(""))); crumbs.style.display = machinesOf(ctrl).length ? "" : "none"; return; }
    crumbs.style.display = "";
    crumbs.append(go("", levelName("")));
    parts.forEach((p, i) => { crumbs.append(document.createTextNode(" › ")); const at = parts.slice(0, i + 1).join("/"); crumbs.append(i === parts.length - 1 ? el("b", "", p) : go(at, p)); });
  };

  // a box pressed: chosen, then moved with the pointer (on the grid's 10 px), its place kept on the controller
  const boxDown = (e: PointerEvent, key: string, kind: "state" | "entry" | "any" | "machine" | "up") => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const c = cur(); if (!c) return;
    // a transition to a state in a machine (or above): its states to choose from, as Unity's menu
    if (making && (kind === "machine" || kind === "up")) {
      const from = making, pool = kind === "machine" ? statesIn(c.ctrl, key.slice(SM.length)) : c.ctrl.states.filter((s) => !inside(groupOf(c.ctrl, s), level));
      const add = (to: string) => {
        making = null;
        if (from !== ANY_STATE && from === to) { h.status("a transition goes to another state"); draw(); return; }
        const tr: AnimTransition = { from, to, conditions: [], duration: 0.25, ...(from === ANY_STATE ? {} : { exitTime: 1 }) };
        (c.ctrl.transitions ??= []).push(tr); chosen = { kind: "tr", tr };
        edited(`transition ${from === ANY_STATE ? "Any State" : from} → ${to}`);
      };
      menu(pool.length ? ["Make Transition to:", ...pool.map((s) => [`${groupOf(c.ctrl, s) ? groupOf(c.ctrl, s) + " › " : ""}${s}`, () => add(s)] as [string, () => void])] : ["No state there"], { x: e.clientX, y: e.clientY });
      return;
    }
    if (making) {
      if (kind !== "state") return;
      const from = making; making = null;
      if (from !== ANY_STATE && from === key) { h.status("a transition goes to another state"); draw(); return; }
      const tr: AnimTransition = { from, to: key, conditions: [], duration: 0.25, ...(from === ANY_STATE ? {} : { exitTime: 1 }) };
      (c.ctrl.transitions ??= []).push(tr);
      chosen = { kind: "tr", tr };
      edited(`transition ${from === ANY_STATE ? "Any State" : from} → ${key}`);
      return;
    }
    chosen = kind === "state" ? { kind, name: key } : kind === "machine" ? { kind, path: key.slice(SM.length) } : kind === "up" ? null : { kind };
    const [x0, y0] = posOf(c.ctrl, key), sx = e.clientX, sy = e.clientY; let moved = false;
    const mv = (m: PointerEvent) => {
      const dx = (m.clientX - sx) / zoom, dy = (m.clientY - sy) / zoom; if (!moved && Math.hypot(dx, dy) < 3 / zoom) return;
      moved = true;
      (c.ctrl.graph ??= {})[key] = [Math.round((x0 + dx) / SNAP) * SNAP, Math.round((y0 + dy) / SNAP) * SNAP];
      drawGraph();
    };
    const up = (u: PointerEvent) => {
      window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up);
      if (!moved) return;
      // a state dropped onto a machine's box (or (Up)): moved into it, its box back where it was
      const hit = kind === "state" ? [...svg.querySelectorAll<SVGGElement>("g[data-key]")].find((n) => { const r = n.getBoundingClientRect(); return u.clientX >= r.left && u.clientX <= r.right && u.clientY >= r.top && u.clientY <= r.bottom; }) : undefined;
      if (hit) {
        const k = hit.dataset.key!, to = k === UP ? parentOf(level) : k.slice(SM.length);
        (c.ctrl.graph ??= {})[key] = [x0, y0]; setGroup(c.ctrl, key, to);
        edited(`${key} moved into ${to ? nameOf(to) : levelName("")}`); return;
      }
      edited(`${key === ENTRY ? "Entry" : key === ANY ? "Any State" : key === UP ? "(Up)" : key.startsWith(SM) ? nameOf(key.slice(SM.length)) : key} moved`);
    };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
    draw();
  };
  const removeState = (ctrl: AnimController, name: string) => {
    ctrl.states = ctrl.states.filter((x) => x !== name);
    ctrl.transitions = (ctrl.transitions ?? []).filter((t) => t.from !== name && t.to !== name);
    if (ctrl.graph) delete ctrl.graph[name];
    if (ctrl.info) { delete ctrl.info[name]; if (!Object.keys(ctrl.info).length) delete ctrl.info; }
    setGroup(ctrl, name, "");
    if (ctrl.default === name) { if (ctrl.states[0]) ctrl.default = ctrl.states[0]; else delete ctrl.default; }
    chosen = null; edited(`state ${name} removed (its clip's file stays)`);
  };
  const boxMenu = (e: MouseEvent, key: string, kind: "state" | "entry" | "any" | "machine" | "up") => {
    const c = cur(); if (!c) return;
    if (kind === "up") { menu([[`Open ${levelName(parentOf(level))}`, () => { level = parentOf(level); chosen = null; draw(); }]], { x: e.clientX, y: e.clientY }); return; }
    if (kind === "machine") {
      const p = key.slice(SM.length);
      menu([["Open", () => { level = p; chosen = null; draw(); }], ["Delete (with its states)", () => removeMachine(c.ctrl, p)]], { x: e.clientX, y: e.clientY });
      return;
    }
    if (kind === "entry") { menu(["Entry: its arrow goes to the default state (right-click a state: Set as Default State)"], { x: e.clientX, y: e.clientY }); return; }
    if (kind === "any") { menu([["Make Transition", () => { making = ANY_STATE; draw(); }]], { x: e.clientX, y: e.clientY }); return; }
    menu([
      ["Make Transition", () => { making = key; chosen = { kind: "state", name: key }; draw(); }],
      ["Set as Default State", () => { c.ctrl.default = key; edited(`${key} is the default state`); }],
      ["Open in Animation", () => h.openClip(key)],
      ...kidsAt(c.ctrl, level).map((m) => [`Move to ${nameOf(m)}`, () => { setGroup(c.ctrl, key, m); edited(`${key} moved into ${nameOf(m)}`); }] as [string, () => void]),
      ...(level ? [[`Move up to ${levelName(parentOf(level))}`, () => { setGroup(c.ctrl, key, parentOf(level)); edited(`${key} moved up to ${levelName(parentOf(level))}`); }] as [string, () => void]] : []),
      ["Remove State", () => removeState(c.ctrl, key)],
    ], { x: e.clientX, y: e.clientY });
  };
  // the grid: a press clears the choice and pans; right-click makes a state of a clip
  graphBox.onpointerdown = (e) => {
    if (e.button !== 0) return;
    if (making) { making = null; draw(); return; }
    chosen = null; draw();
    const sx = e.clientX - pan.x, sy = e.clientY - pan.y;
    graphBox.style.cursor = "grabbing";
    const mv = (m: PointerEvent) => { pan = { x: m.clientX - sx, y: m.clientY - sy }; drawGraph(); };
    const up = () => { graphBox.style.cursor = ""; window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  graphBox.onpointermove = (e) => { const r = graphBox.getBoundingClientRect(); pointer = { x: e.clientX - r.left, y: e.clientY - r.top }; if (making) drawGraph(); };
  graphBox.oncontextmenu = (e) => {
    e.preventDefault();
    const c = cur(); if (!c) return;
    const r = graphBox.getBoundingClientRect(), at: [number, number] = [Math.round(((e.clientX - r.left - pan.x) / zoom - W / 2) / SNAP) * SNAP, Math.round(((e.clientY - r.top - pan.y) / zoom - H / 2) / SNAP) * SNAP];
    const free = h.library().filter((n) => !c.ctrl.states.includes(n));
    const blend: [string, () => void] = ["Create Blend Tree (1D, by a Float)", () => createBlend(c.ctrl, at)];
    // Unity's Create Sub-State Machine: a box of its own at this level, named New StateMachine
    const sub: [string, () => void] = ["Create Sub-State Machine", () => {
      const p = freeMachine(c.ctrl, level); (c.ctrl.machines ??= []).push(p); (c.ctrl.graph ??= {})[SM + p] = freeAt(c.ctrl, at);
      chosen = { kind: "machine", path: p }; edited(`Sub-State Machine ${nameOf(p)} made`);
    }];
    menu(free.length ? [blend, sub, "Create State: a clip of assets/animations or the model", ...free.map((n) => [n, () => { (c.ctrl.graph ??= {})[n] = freeAt(c.ctrl, at); setGroup(c.ctrl, n, level); h.addState(path, n, layer); draw(); }] as [string, () => void])]
      : [blend, sub, "Every clip of assets/animations is a state already: make one in the Animation window (Create New Clip)"], { x: e.clientX, y: e.clientY });
  };
  /** a state's own settings (made when first set; dropped when empty) */
  const infoOf = (ctrl: AnimController, name: string): StateInfo => ((ctrl.info ??= {})[name] ??= {});
  const tidyInfo = (ctrl: AnimController, name: string) => {
    const i = ctrl.info?.[name]; if (!i) return;
    if (i.speed === 1) delete i.speed;
    if (!Object.keys(i).length) delete ctrl.info![name];
    if (ctrl.info && !Object.keys(ctrl.info).length) delete ctrl.info;
  };
  const freeName = (ctrl: AnimController, base: string) => { let n = base, i = 1; while (ctrl.states.includes(n) || h.clipInfo(n)) n = `${base} ${i++}`; return n; };
  /** a new 1D Blend Tree state: by the first Float parameter (one made when there is none), no motion yet */
  const createBlend = (ctrl: AnimController, at?: [number, number], motions: { clip: string; at: number }[] = []) => {
    const name = freeName(ctrl, "Blend Tree");
    let p = (ctrl.parameters ?? []).find((x) => x.type === "float");
    if (!p) { p = { name: "Blend", type: "float", value: 0 }; (ctrl.parameters ??= []).push(p); }
    ctrl.states.push(name); if (!ctrl.default) ctrl.default = name; setGroup(ctrl, name, level);
    infoOf(ctrl, name).blend = { param: p.name, motions };
    if (at) (ctrl.graph ??= {})[name] = freeAt(ctrl, at, name);
    chosen = { kind: "state", name };
    edited(`Blend Tree ${name} made (by ${p.name})`);
  };
  /** a state renamed (a Blend Tree's: a clip's state is named by its clip): its transitions, default, place and settings follow */
  const renameState = (ctrl: AnimController, from: string, to: string) => {
    ctrl.states = ctrl.states.map((x) => (x === from ? to : x));
    if (ctrl.default === from) ctrl.default = to;
    for (const t of ctrl.transitions ?? []) { if (t.from === from) t.from = to; if (t.to === from) t.to = to; }
    if (ctrl.graph?.[from]) { ctrl.graph[to] = ctrl.graph[from]; delete ctrl.graph[from]; }
    if (ctrl.info?.[from]) { ctrl.info[to] = ctrl.info[from]; delete ctrl.info[from]; }
    if (ctrl.groups?.[from] !== undefined) { ctrl.groups[to] = ctrl.groups[from]; delete ctrl.groups[from]; }
    chosen = { kind: "state", name: to };
    edited(`state ${from} renamed to ${to}`);
  };
  // the wheel zooms about the pointer; F frames every box
  const frameAll = (ctrl: AnimController) => {
    const keys = [...(level ? [UP] : [ENTRY]), ANY, ...statesAt(ctrl, level), ...kidsAt(ctrl, level).map((m) => SM + m)], xs = keys.map((k) => posOf(ctrl, k)), r = graphBox.getBoundingClientRect();
    if (r.width < 20) { framed = ""; return; } // not laid out yet: framed once it is
    const x0 = Math.min(...xs.map((p) => p[0])) - 16, y0 = Math.min(...xs.map((p) => p[1])) - 16, x1 = Math.max(...xs.map((p) => p[0])) + W + 16, y1 = Math.max(...xs.map((p) => p[1])) + H + 16;
    zoom = Math.max(0.3, Math.min(1, r.width / (x1 - x0), r.height / (y1 - y0)));
    pan = { x: (r.width - (x1 - x0) * zoom) / 2 - x0 * zoom, y: (r.height - (y1 - y0) * zoom) / 2 - y0 * zoom };
  };
  graphBox.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = graphBox.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, z = Math.max(0.3, Math.min(2, zoom * Math.exp(-e.deltaY * 0.0015)));
    pan = { x: px - ((px - pan.x) / zoom) * z, y: py - ((py - pan.y) / zoom) * z }; zoom = z; drawGraph();
  }, { passive: false });
  box.addEventListener("keydown", (e) => {
    if ((e.target as HTMLElement).tagName === "INPUT") return;
    const c = cur(); if (!c) return;
    if (e.key === "f" || e.key === "F") { frameAll(c.ctrl); drawGraph(); return; }
    if (e.key === "Escape" && making) { making = null; draw(); return; }
    if (e.key !== "Delete" && e.key !== "Backspace") return;
    e.preventDefault();
    if (chosen?.kind === "tr") { const tr = chosen.tr; c.ctrl.transitions = (c.ctrl.transitions ?? []).filter((t) => t !== tr); chosen = null; edited(`transition ${tr.from === ANY_STATE ? "Any State" : tr.from} → ${tr.to} removed`); }
    else if (chosen?.kind === "state") removeState(c.ctrl, chosen.name);
    else if (chosen?.kind === "machine") removeMachine(c.ctrl, chosen.path);
  });

  // ---- the parameters
  /** Unity's Layers tab: the Base Layer and the layers over it (a click shows one's states), + adds one; the shown
   * layer's settings: its name, Weight (the code's SetLayerWeight changes it in the game), Blending and Avatar Mask */
  const drawLayers = () => {
    const c = cur(); if (!c) return;
    const root = c.root, wrap = el("div", "layers");
    const head = el("h5"); head.append(el("span", "", "Layers"));
    const add = el("button", "", "+"); add.className = "addlayer"; add.title = "add a layer: its own states over the Base Layer, on the same parameters (Override, weight 1, no mask)";
    add.onclick = () => {
      const ls = (root.layers ??= []); let n = "New Layer"; for (let i = 2; ls.some((l) => l.name === n); i++) n = `New Layer ${i}`;
      ls.push({ name: n, weight: 1, blending: "override", states: [] }); layer = ls.length; chosen = null; making = null; framed = "";
      edited(`layer ${n} added`);
    };
    head.append(add); wrap.append(head);
    const rowOf = (name: string, i: number) => {
      const r = el("div", "lay" + (i === layer ? " on" : "")); r.append(el("span", "", name));
      if (i > 0) { const l = root.layers![i - 1]; r.append(el("span", "w", `${(l.blending ?? "override") === "additive" ? "Additive" : "Override"} · ${(l.weight ?? 1).toFixed(2)}${l.mask ? " · mask" : ""}`)); }
      r.title = i ? `${name}: its states in the graph; laid over the layers above it in this list` : "the Base Layer: the whole object, under every other layer";
      r.onclick = () => { if (layer === i) return; layer = i; chosen = null; making = null; draw(); };
      return r;
    };
    wrap.append(rowOf("Base Layer", 0));
    (root.layers ?? []).forEach((l, i) => wrap.append(rowOf(l.name, i + 1)));
    params.append(wrap);
    if (layer > 0) params.append(layerSettings(root, root.layers![layer - 1]));
  };
  const layerSettings = (root: AnimController, l: AnimLayer) => {
    const box = el("div", "lset"), i = layer;
    const row = (label: string, ...kids: HTMLElement[]) => { const r = el("div", "row"); const cell = el("div"); cell.style.cssText = "display:flex;gap:4px;align-items:center;min-width:0"; cell.append(...kids); r.append(el("span", "", label), cell); box.append(r); };
    const name = el("input") as HTMLInputElement; name.value = l.name; name.className = "lname"; name.style.flex = "1";
    name.onchange = () => { const to = name.value.trim(); if (!to || to === "Base Layer" || (root.layers ?? []).some((x) => x !== l && x.name === to)) { name.value = l.name; h.status(`a layer's name: one of its own (${to || "empty"})`); return; } const was = l.name; l.name = to; edited(`layer ${was} renamed ${to}`); };
    name.onkeydown = (e) => { if (e.key === "Enter") name.blur(); };
    row("Name", name);
    const w = el("input") as HTMLInputElement, wn = el("input") as HTMLInputElement;
    w.type = "range"; w.min = "0"; w.max = "1"; w.step = "0.01"; w.value = String(l.weight ?? 1); w.style.flex = "1"; w.className = "lweight";
    wn.type = "number"; wn.step = "0.01"; wn.value = String(l.weight ?? 1); wn.style.width = "52px";
    const setW = (v: number, live: boolean) => { l.weight = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100; w.value = wn.value = String(l.weight); run?.setLayerWeight(path, i, l.weight); if (live) h.changed(path, true, `layer ${l.name}: weight ${l.weight}`); else edited(`layer ${l.name}: weight ${l.weight}`); };
    w.oninput = () => setW(Number(w.value), true); w.onchange = () => setW(Number(w.value), false); wn.onchange = () => setW(Number(wn.value), false);
    w.title = "how much this layer shows over the ones before it (0 none, 1 all); the game's code changes it: keyClips.setLayerWeight(object, \"" + l.name + "\", w)";
    row("Weight", w, wn);
    const bl = el("select") as HTMLSelectElement; bl.className = "lblend";
    for (const [v, t] of [["override", "Override"], ["additive", "Additive"]]) bl.append(new Option(t, v));
    bl.value = l.blending ?? "override"; bl.title = "Override: its clips' values replace the ones under it (by its weight); Additive: its clips' moves from their first frame are added";
    bl.onchange = () => { l.blending = bl.value as AnimLayer["blending"]; edited(`layer ${l.name}: ${bl.value}`); };
    row("Blending", bl);
    // Unity's Avatar Mask: a humanoid's body parts, else the object's nodes (each with what is under it)
    const ch = h.maskChoices?.(path) ?? { parts: null, nodes: [] };
    const mhead = el("div"); mhead.style.cssText = "display:flex;align-items:center;gap:6px;margin-top:6px";
    const mt = el("span", "", "Avatar Mask"); mt.style.flex = "1";
    const mbtn = el("button", "", l.mask ? "Remove" : "Add Mask"); mbtn.className = "lmask";
    mbtn.title = l.mask ? "no mask: the layer moves every node its clips key" : "keep this layer to some parts of the object (the upper body, an arm)";
    mbtn.onclick = () => { if (l.mask) delete l.mask; else l.mask = { ...(ch.parts ? { parts: [] } : {}), include: [] }; edited(`layer ${l.name}: ${l.mask ? "mask added" : "mask removed"}`); };
    mhead.append(mt, mbtn); box.append(mhead);
    if (!l.mask) { box.append(el("div", "muted", "None: every node its clips key.")); }
    else {
      const m = l.mask, list = el("div", "mask");
      if (ch.parts) {
        for (const p of ch.parts) {
          const lb = el("label"), cb = el("input") as HTMLInputElement; cb.type = "checkbox"; cb.checked = !!m.parts?.includes(p.id); cb.dataset.part = p.id;
          cb.disabled = !p.include.length; lb.title = p.include.length ? p.include.join(", ") : "the avatar has no bone for this part (Configure Avatar)";
          cb.onchange = () => {
            const on = new Set(m.parts ?? []); if (cb.checked) on.add(p.id); else on.delete(p.id);
            m.parts = ch.parts!.filter((x) => on.has(x.id)).map((x) => x.id);
            m.include = [...new Set(ch.parts!.filter((x) => on.has(x.id)).flatMap((x) => x.include))];
            edited(`layer ${l.name}: mask ${m.parts.join(", ") || "empty"}`);
          };
          lb.append(cb, document.createTextNode(p.label)); list.append(lb);
        }
      } else {
        for (const n of ch.nodes) {
          const key = `${n.rel}/**`, lb = el("label"), cb = el("input") as HTMLInputElement; cb.type = "checkbox"; cb.checked = m.include.includes(key); cb.dataset.node = n.rel;
          lb.style.paddingLeft = `${n.depth * 10}px`; lb.title = `${n.rel} and everything under it`;
          cb.onchange = () => { m.include = cb.checked ? [...m.include, key] : m.include.filter((x) => x !== key); edited(`layer ${l.name}: mask ${m.include.length} node(s)`); };
          lb.append(cb, document.createTextNode(n.rel.split("/").pop()!)); list.append(lb);
        }
        if (!ch.nodes.length) list.append(el("div", "muted", "The object has no nodes under it to keep."));
      }
      box.append(list);
      if (!m.include.length) box.append(el("div", "warn", "Nothing ticked: the layer moves nothing."));
    }
    const rm = el("button", "", "Remove Layer"); rm.style.marginTop = "8px"; rm.className = "lremove";
    rm.title = "take this layer and its states away (its clips stay in assets/animations)";
    rm.onclick = () => { root.layers = (root.layers ?? []).filter((x) => x !== l); if (!root.layers.length) delete root.layers; layer = 0; chosen = null; framed = ""; edited(`layer ${l.name} removed`); };
    box.append(rm);
    return box;
  };
  const drawParams = () => {
    params.textContent = "";
    drawLayers();
    const c = cur();
    const head = el("h5"); head.append(el("span", "", "Parameters"));
    const add = el("button", "", "+"); add.title = "add a parameter: Float, Int, Bool or Trigger"; add.disabled = !c;
    add.onclick = (e) => menu((["float", "int", "bool", "trigger"] as ParamType[]).map((t) => [TYPE_NAME[t], () => {
      if (!c) return;
      const list = (c.ctrl.parameters ??= []);
      let n = `New ${TYPE_NAME[t]}`; for (let i = 2; list.some((p) => p.name === n); i++) n = `New ${TYPE_NAME[t]} ${i}`;
      list.push({ name: n, type: t, ...(t === "trigger" ? {} : { value: t === "bool" ? false : 0 }) });
      edited(`parameter ${n} added`);
    }] as [string, () => void]), { x: e.clientX, y: e.clientY });
    head.append(add); params.append(head);
    if (!c) { params.append(el("div", "muted", "Select an object with an Animator.")); return; }
    const list = c.ctrl.parameters ?? [];
    if (!list.length) params.append(el("div", "muted", "None yet: + adds one. A transition's conditions read them; the game's code sets them (keyClips.set / setTrigger)."));
    for (const p of list) params.append(paramRow(c.ctrl, p));
    if (run) params.append(el("div", "muted", "Preview: these set the live values (the saved start values come back on Stop)."));
  };
  const paramRow = (ctrl: AnimController, p: AnimParam) => {
    const row = el("div", "prm");
    const name = el("input") as HTMLInputElement; name.value = p.name; name.title = `${TYPE_NAME[p.type]} parameter: its name (the conditions naming it follow)`;
    name.onchange = () => {
      const to = name.value.trim();
      if (!to || (ctrl.parameters ?? []).some((q) => q !== p && q.name === to)) { name.value = p.name; h.status(`a parameter's name: one of its own (${to || "empty"})`); return; }
      for (const t of ctrl.transitions ?? []) for (const c of t.conditions ?? []) if (c.param === p.name) c.param = to;
      // the Blend Trees and Speed multipliers reading it
      for (const i of Object.values(ctrl.info ?? {})) { if (i.blend?.param === p.name) i.blend.param = to; if (i.speedParam === p.name) i.speedParam = to; }
      const from = p.name; p.name = to; edited(`parameter ${from} renamed ${to}`);
    };
    let val: HTMLElement;
    const liveV = run?.get(path, p.name);
    if (p.type === "bool" || p.type === "trigger") {
      const cb = el("input") as HTMLInputElement; cb.type = p.type === "trigger" ? "radio" : "checkbox"; cb.style.width = "auto"; cb.style.justifySelf = "center";
      cb.checked = run ? !!liveV : p.type === "bool" && !!p.value;
      cb.title = p.type === "trigger" ? (run ? "fire the trigger (used up by the transition it opens)" : "a trigger starts unset; in Preview a click fires it") : run ? "the live value" : "its value at the start";
      cb.disabled = p.type === "trigger" && !run;
      cb.onclick = (e) => {
        if (run) { if (p.type === "trigger") { e.preventDefault(); run.setTrigger(path, p.name); } else run.set(path, p.name, cb.checked); drawParams(); return; }
        p.value = cb.checked; edited(`${p.name} starts ${cb.checked}`);
      };
      val = cb;
    } else {
      const n = el("input") as HTMLInputElement; n.type = "number"; n.step = p.type === "int" ? "1" : "any";
      n.value = String(run ? liveV ?? 0 : p.value ?? 0); n.title = run ? "the live value" : "its value at the start";
      n.onchange = () => { const v = Number(n.value); if (!Number.isFinite(v)) return; if (run) { run.set(path, p.name, v); return; } p.value = p.type === "int" ? Math.round(v) : v; edited(`${p.name} starts ${p.value}`); };
      val = n;
    }
    const del = el("button", "x", "×"); del.title = "remove the parameter (and the conditions reading it)";
    del.onclick = () => {
      ctrl.parameters = (ctrl.parameters ?? []).filter((q) => q !== p);
      for (const t of ctrl.transitions ?? []) t.conditions = (t.conditions ?? []).filter((c) => c.param !== p.name);
      edited(`parameter ${p.name} removed`);
    };
    row.append(name, val, del, el("div", "ty", TYPE_NAME[p.type]));
    return row;
  };

  // ---- the Inspector of the chosen state or transition
  const fromName = (f: string) => (f === ANY_STATE ? "Any State" : f);
  const condText = (c: AnimCondition, ctrl: AnimController) => {
    const p = ctrl.parameters?.find((x) => x.name === c.param);
    return !p ? `${c.param} (missing)` : p.type === "trigger" ? c.param : p.type === "bool" ? `${c.param} ${MODE_NAME[c.mode]}` : `${c.param} ${c.mode === "greater" ? ">" : c.mode === "less" ? "<" : c.mode === "equals" ? "=" : "≠"} ${c.threshold ?? 0}`;
  };
  const trSummary = (t: AnimTransition, ctrl: AnimController) => {
    const parts = (t.conditions ?? []).map((c) => condText(c, ctrl));
    if (t.exitTime !== undefined) parts.push(`exit ${t.exitTime}`);
    return parts.join(", ") || "never (no condition, no exit time)";
  };
  const field = (label: string, input: HTMLElement, title = "") => { const r = el("div", "row"), l = el("span", "", label); l.title = title; r.append(l, input); return r; };
  const drawIns = () => {
    ins.textContent = "";
    const c = cur();
    const head = el("h5"); head.append(el("span", "", "Inspector")); ins.append(head);
    if (!c) { ins.append(el("div", "muted", "The selected object has no Animator: Add Component › Animator, or Create New Clip in the Animation window.")); return; }
    const ctrl = c.ctrl;
    if (!chosen) { ins.append(el("div", "muted", `${c.name}: ${ctrl.states.length} state${ctrl.states.length === 1 ? "" : "s"}, ${(ctrl.transitions ?? []).length} transition${(ctrl.transitions ?? []).length === 1 ? "" : "s"}, ${(ctrl.parameters ?? []).length} parameter${(ctrl.parameters ?? []).length === 1 ? "" : "s"}. Click a state or an arrow to see it here.`)); return; }
    if (chosen.kind === "entry") { ins.append(el("div", "muted", `Entry: the game starts in the default state${ctrl.default ? ` (${ctrl.default})` : ""}. Right-click a state › Set as Default State.`)); return; }
    if (chosen.kind === "machine") {
      const p = chosen.path, nm = el("input") as HTMLInputElement; nm.value = nameOf(p); nm.title = "the Sub-State Machine's name";
      nm.onchange = () => { const v = nm.value.trim().replace(/\//g, " "); if (!v || v === nameOf(p)) { nm.value = nameOf(p); return; } if (kidsAt(ctrl, parentOf(p)).some((m) => nameOf(m) === v)) { h.status(`${v}: a Sub-State Machine there has that name already`); nm.value = nameOf(p); return; } renameMachine(ctrl, p, v); };
      ins.append(field("Name", nm), el("div", "muted", `Sub-State Machine: ${statesIn(ctrl, p).length} state${statesIn(ctrl, p).length === 1 ? "" : "s"} in it. Double-click it to go in; drag a state onto it to move it there. The game plays every state as one list: this only groups them here.`));
      for (const s of statesAt(ctrl, p)) { const r = el("div", "tr", s); r.onclick = () => { level = p; chosen = { kind: "state", name: s }; draw(); }; ins.append(r); }
      const bar = el("div"); bar.style.cssText = "display:flex;gap:4px;flex-wrap:wrap;margin:6px 0";
      const op = el("button", "", "Open"); op.onclick = () => { level = p; chosen = null; draw(); };
      const del = el("button", "", "Delete"); del.title = "delete it with its states (⌘Z brings them back)"; del.onclick = () => removeMachine(ctrl, p);
      bar.append(op, del); ins.append(bar);
      return;
    }
    if (chosen.kind === "any") { ins.append(el("div", "muted", "Any State: its transitions go from whatever state plays (back into the state they go to only with Can Transition To Self). Right-click › Make Transition.")); outList(ctrl, ANY_STATE); return; }
    if (chosen.kind === "state") {
      const name = chosen.name, st = ctrl.info?.[name], blend = st?.blend, clip = st?.motion || name, info = h.clipInfo(clip);
      if (blend) {
        const nm = el("input") as HTMLInputElement; nm.value = name; nm.title = "the state's name (the game's play() and the transitions name it)";
        nm.onchange = () => { const v = nm.value.trim(); if (!v || v === name) { nm.value = name; return; } if (ctrl.states.includes(v) || h.clipInfo(v)) { h.status(`${v}: a state or a clip has that name already`); nm.value = name; return; } renameState(ctrl, name, v); };
        ins.append(field("Name", nm), el("div", "muted", `Blend Tree (1D): its motions blended by ${blend.param}, their times kept in step`));
      } else {
        ins.append(el("b", "", name), el("div", "muted", info ? `${info.model ? "the model's clip" : "clip"} ${clip}: ${info.seconds.toFixed(2)} s, ${info.loop ? "looped" : "once (Loop Time off)"}` : `no clip ${clip} in assets/animations or the model: pick its Motion`));
        // Unity's Motion: the clip it plays (none chosen: the clip of its own name)
        const mo = el("select") as HTMLSelectElement;
        for (const n of [...new Set([clip, name, ...h.library().filter((n) => !ctrl.info?.[n]?.blend)])]) mo.append(new Option(n + (h.clipInfo(n) ? "" : " (missing)"), n));
        mo.value = clip;
        mo.onchange = () => { const i = infoOf(ctrl, name); if (mo.value === name) delete i.motion; else i.motion = mo.value; tidyInfo(ctrl, name); edited(`${name}: Motion ${mo.value}`); };
        ins.append(field("Motion", mo, "the clip this state plays (Unity's Motion); its own name's clip when that is the one"));
      }
      // Speed, times a Float parameter (Unity's Multiplier)
      const sp = el("input") as HTMLInputElement; sp.type = "number"; sp.step = "0.1"; sp.value = String(st?.speed ?? 1);
      sp.onchange = () => { const v = Number(sp.value); if (!Number.isFinite(v)) { sp.value = String(st?.speed ?? 1); return; } infoOf(ctrl, name).speed = v; tidyInfo(ctrl, name); edited(`${name}'s Speed ${v}`); };
      const floats = (ctrl.parameters ?? []).filter((p) => p.type === "float");
      const mul = el("select") as HTMLSelectElement; mul.append(new Option("(none)", ""));
      for (const p of floats) mul.append(new Option(p.name, p.name));
      if (st?.speedParam && !floats.some((p) => p.name === st.speedParam)) mul.append(new Option(`${st.speedParam} (missing)`, st.speedParam));
      mul.value = st?.speedParam ?? "";
      mul.onchange = () => { const i = infoOf(ctrl, name); if (mul.value) i.speedParam = mul.value; else delete i.speedParam; tidyInfo(ctrl, name); edited(`${name}'s Speed ${mul.value ? `× ${mul.value}` : "multiplier off"}`); };
      ins.append(field("Speed", sp, "the state plays this many times as fast (1: as the clip is)"), field("Multiplier", mul, "a Float parameter the Speed is multiplied by (Unity's Parameter of Multiplier)"));
      if (blend) blendIns(ctrl, name, blend);
      const bar = el("div"); bar.style.cssText = "display:flex;gap:4px;flex-wrap:wrap;margin:6px 0";
      const def = el("button", ctrl.default === name ? "on" : "", ctrl.default === name ? "Default state" : "Set as Default"); def.disabled = ctrl.default === name;
      def.onclick = () => { ctrl.default = name; edited(`${name} is the default state`); };
      const op = el("button", "", "Open in Animation"); op.onclick = () => h.openClip(blend ? blend.motions[0]?.clip ?? name : clip); op.disabled = !!blend && !blend.motions.some((m) => h.clipInfo(m.clip) && !h.clipInfo(m.clip)!.model);
      const mk = el("button", "", "Make Transition"); mk.onclick = () => { making = name; draw(); };
      bar.append(def, op, mk);
      if (!blend) {
        const mb = el("button", "", "Make Blend Tree"); mb.title = "a new Blend Tree state with this clip as its first motion";
        mb.onclick = () => { const c = cur(); if (c) createBlend(c.ctrl, (() => { const [x0, y0] = posOf(ctrl, name); return [x0, y0 + 60] as [number, number]; })(), info ? [{ clip: name, at: 0 }] : []); };
        bar.append(mb);
      }
      ins.append(bar);
      outList(ctrl, name);
      return;
    }
    const tr = chosen.tr;
    ins.append(el("b", "", `${fromName(tr.from)} → ${tr.to}`));
    const exitOn = el("input") as HTMLInputElement; exitOn.type = "checkbox"; exitOn.style.width = "auto"; exitOn.checked = tr.exitTime !== undefined;
    exitOn.onchange = () => { if (exitOn.checked) tr.exitTime = 1; else delete tr.exitTime; edited(`Has Exit Time ${exitOn.checked ? "on" : "off"}`); };
    const exit = el("input") as HTMLInputElement; exit.type = "number"; exit.step = "0.05"; exit.min = "0"; exit.value = String(tr.exitTime ?? 1); exit.disabled = tr.exitTime === undefined;
    exit.onchange = () => { const v = Number(exit.value); if (!Number.isFinite(v) || v < 0) return; tr.exitTime = v; edited(`Exit Time ${v}`); };
    const dur = el("input") as HTMLInputElement; dur.type = "number"; dur.step = "0.05"; dur.min = "0"; dur.value = String(tr.duration ?? 0);
    dur.onchange = () => { const v = Number(dur.value); if (!Number.isFinite(v) || v < 0) return; tr.duration = v; edited(`Transition Duration ${v} s`); };
    ins.append(
      field("Has Exit Time", exitOn, "the transition waits for the state's exit time (its clip's end at 1)"),
      field("Exit Time", exit, "in the state's normalized time: 1 = its clip's end, 0.5 half way"),
      field("Duration (s)", dur, "the cross-fade from one state's pose to the other's, in seconds (Unity's Fixed Duration)"),
    );
    const intr = el("select") as HTMLSelectElement; intr.append(new Option("None", ""), new Option("Next State", "next")); intr.value = tr.interrupt ? "next" : "";
    intr.onchange = () => { if (intr.value) tr.interrupt = true; else delete tr.interrupt; edited(`Interruption Source ${intr.value ? "Next State" : "None"}`); };
    ins.append(field("Interruption", intr, "Next State: while this cross-fade goes on, a transition out of the state it goes to may cut it (Unity's Interruption Source)"));
    if (tr.from === ANY_STATE) {
      const self = el("input") as HTMLInputElement; self.type = "checkbox"; self.style.width = "auto"; self.checked = !!tr.toSelf;
      self.onchange = () => { if (self.checked) tr.toSelf = true; else delete tr.toSelf; edited(`Can Transition To Self ${self.checked ? "on" : "off"}`); };
      ins.append(field("To Self", self, "Can Transition To Self: it may go into the state already playing (restarting it)"));
    }
    const ch = el("h5"); ch.style.marginTop = "8px"; ch.append(el("span", "", "Conditions"));
    const addC = el("button", "", "+"); addC.title = "add a condition on a parameter"; addC.disabled = !(ctrl.parameters ?? []).length;
    addC.onclick = () => { const p = ctrl.parameters![0]; (tr.conditions ??= []).push({ param: p.name, mode: MODES[p.type][0], ...(p.type === "float" || p.type === "int" ? { threshold: 0 } : {}) }); edited("condition added"); };
    ch.append(addC); ins.append(ch);
    if (!(ctrl.parameters ?? []).length) ins.append(el("div", "muted", "Add a parameter first (Parameters, +)."));
    for (const cnd of tr.conditions ?? []) ins.append(condRow(ctrl, tr, cnd));
    if (!(tr.conditions ?? []).length && tr.exitTime === undefined) ins.append(el("div", "warn", "Never taken: add a condition or turn Has Exit Time on (as Unity asks)."));
    const del = el("button", "", "Delete Transition"); del.style.marginTop = "8px";
    del.onclick = () => { ctrl.transitions = (ctrl.transitions ?? []).filter((t) => t !== tr); chosen = null; edited(`transition ${fromName(tr.from)} → ${tr.to} removed`); };
    ins.append(del);
  };
  /** a Blend Tree's parameter and motions (Unity's 1D: each a clip at a threshold; Add Motion; a motion removed) */
  const blendIns = (ctrl: AnimController, name: string, blend: NonNullable<StateInfo["blend"]>) => {
    const t = el("h5"); t.style.marginTop = "8px"; t.append(el("span", "", "Blend Tree"));
    const add = el("button", "", "+"); add.title = "add a motion: a clip of assets/animations or the model's, at the next value";
    add.onclick = (e) => {
      const used = new Set(blend.motions.map((m) => m.clip)), lib = h.library().filter((n) => !used.has(n) && !ctrl.info?.[n]?.blend);
      const next = blend.motions.length ? Math.max(...blend.motions.map((m) => m.at)) + 1 : 0;
      menu(lib.length ? ["Add Motion", ...lib.map((n) => [n, () => { blend.motions.push({ clip: n, at: next }); edited(`${name}: motion ${n} at ${next}`); }] as [string, () => void])] : ["No clip left to add: make one in the Animation window"], { x: e.clientX, y: e.clientY });
    };
    t.append(add); ins.append(t);
    const floats = (ctrl.parameters ?? []).filter((p) => p.type === "float");
    const ps = el("select") as HTMLSelectElement;
    for (const p of floats) ps.append(new Option(p.name, p.name));
    if (!floats.some((p) => p.name === blend.param)) ps.append(new Option(`${blend.param} (missing)`, blend.param));
    ps.value = blend.param;
    ps.onchange = () => { blend.param = ps.value; edited(`${name} blends by ${ps.value}`); };
    ins.append(field("Parameter", ps, "the Float parameter whose value picks the motions (the two around it, weighed)"));
    if (!blend.motions.length) ins.append(el("div", "warn", "No motion yet: + adds a clip."));
    const sorted = [...blend.motions].sort((a, b) => a.at - b.at);
    // Unity's 1D graph: each motion a triangle peaking at its threshold, the parameter's value now a line across them
    if (sorted.length) {
      const lo = sorted[0].at, hi = sorted[sorted.length - 1].at, span = hi - lo || 1, W2 = 240, H2 = 46;
      const X = (v: number) => 6 + ((v - lo) / span) * (W2 - 12);
      const svg = sv("svg", { width: "100%", height: H2 + 14, viewBox: `0 0 ${W2} ${H2 + 14}`, preserveAspectRatio: "none" }); svg.style.cssText = "display:block;margin:4px 0;background:#1b2026;border-radius:3px;max-width:100%";
      const hues = ["#5aa8ff", "#7be04a", "#f0c65a", "#ff8a5a", "#c58aff", "#5ae0d0"];
      sorted.forEach((m, i) => {
        const l = i ? X(sorted[i - 1].at) : X(m.at), r = i < sorted.length - 1 ? X(sorted[i + 1].at) : X(m.at), c = X(m.at);
        svg.append(Object.assign(sv("polygon", { points: `${l},${H2} ${c},4 ${r},${H2}`, fill: hues[i % hues.length], "fill-opacity": 0.28, stroke: hues[i % hues.length], "stroke-width": 1 })));
        svg.append(Object.assign(sv("text", { x: c, y: H2 + 11, "text-anchor": "middle", fill: "#9aa5b0", "font-size": 8 }), { textContent: String(+m.at.toFixed(2)) }));
      });
      const now = Number(run?.get(path, blend.param) ?? (ctrl.parameters ?? []).find((q) => q.name === blend.param)?.value ?? lo);
      svg.append(sv("line", { x1: X(Math.min(hi, Math.max(lo, now))), x2: X(Math.min(hi, Math.max(lo, now))), y1: 2, y2: H2, stroke: "#ff5a5a", "stroke-width": 1.5 }));
      ins.append(svg);
      // in Preview: the parameter dragged here, the blend seen on the object (Unity's slider under its graph)
      if (run) {
        const sl = el("input") as HTMLInputElement; sl.type = "range"; sl.min = String(lo); sl.max = String(hi); sl.step = String(span / 100); sl.value = String(now); sl.style.width = "100%";
        sl.title = `${blend.param} in Preview: drag to see the motions blend`; sl.setAttribute("aria-label", `Preview ${blend.param}`);
        sl.oninput = () => { run?.set(path, blend.param, Number(sl.value)); drawParams(); };
        sl.onchange = () => draw();
        ins.append(sl);
      }
      // Unity's Automate Thresholds: the motions spread evenly from 0 to 1 (a speed parameter's share of the top speed)
      const auto = el("button", "", "Automate Thresholds"); auto.title = "the motions' thresholds spread evenly from 0 to 1, in their order";
      auto.onclick = () => { sorted.forEach((m, i) => { m.at = sorted.length > 1 ? Math.round((i / (sorted.length - 1)) * 100) / 100 : 0; }); edited(`${name}: thresholds 0 … 1`); };
      ins.append(auto);
    }
    for (const m of sorted) {
      const row = el("div", "cond"); row.style.gridTemplateColumns = "1fr 56px 44px 18px";
      const cs = el("select") as HTMLSelectElement;
      for (const n of [...new Set([m.clip, ...h.library().filter((n) => !ctrl.info?.[n]?.blend)])]) cs.append(new Option(n + (h.clipInfo(n) ? "" : " (missing)"), n));
      cs.value = m.clip;
      cs.onchange = () => { m.clip = cs.value; edited(`${name}: motion ${cs.value}`); };
      const th = el("input") as HTMLInputElement; th.type = "number"; th.step = "any"; th.value = String(m.at); th.title = `${blend.param}'s value where this motion plays alone`;
      th.onchange = () => { const v = Number(th.value); if (!Number.isFinite(v)) { th.value = String(m.at); return; } m.at = v; edited(`${name}: ${m.clip} at ${v}`); };
      const del = el("button", "x", "×"); del.title = "remove this motion (its clip stays)";
      del.onclick = () => { blend.motions = blend.motions.filter((x) => x !== m); edited(`${name}: motion ${m.clip} removed`); };
      // Unity's Time Scale: this clip played faster or slower (the tree's motions kept in step)
      const ts = el("input") as HTMLInputElement; ts.type = "number"; ts.step = "0.1"; ts.min = "0.05"; ts.value = String(m.speed ?? 1); ts.setAttribute("aria-label", `Time Scale of ${m.clip}`);
      ts.title = "Time Scale: this motion's clip played this many times as fast (1: as made)";
      ts.onchange = () => { const v = Number(ts.value); if (!(v > 0)) { ts.value = String(m.speed ?? 1); return; } if (v === 1) delete m.speed; else m.speed = v; edited(`${name}: ${m.clip} time scale ${v}`); };
      row.append(cs, th, ts, del); ins.append(row);
    }
    const live = run?.get(path, blend.param);
    if (live !== undefined) ins.append(el("div", "muted", `${blend.param} now: ${Number(live).toFixed(2)} (Preview)`));
  };
  const outList = (ctrl: AnimController, from: string) => {
    const outs = (ctrl.transitions ?? []).filter((t) => t.from === from);
    const t = el("h5"); t.style.marginTop = "6px"; t.append(el("span", "", `Transitions out (${outs.length})`)); ins.append(t);
    if (!outs.length) ins.append(el("div", "muted", "None: right-click › Make Transition."));
    for (const o of outs) { const d = el("div", "tr", `→ ${o.to} · ${trSummary(o, ctrl)}`); d.onclick = () => { chosen = { kind: "tr", tr: o }; draw(); }; ins.append(d); }
  };
  const condRow = (ctrl: AnimController, tr: AnimTransition, cnd: AnimCondition) => {
    const row = el("div", "cond");
    const ps = el("select") as HTMLSelectElement;
    for (const p of ctrl.parameters ?? []) ps.append(new Option(p.name, p.name));
    if (!(ctrl.parameters ?? []).some((p) => p.name === cnd.param)) ps.append(new Option(`${cnd.param} (missing)`, cnd.param));
    ps.value = cnd.param;
    const p = ctrl.parameters?.find((x) => x.name === cnd.param), type = p?.type ?? "bool";
    const ms = el("select") as HTMLSelectElement; for (const m of MODES[type]) ms.append(new Option(MODE_NAME[m], m)); ms.value = cnd.mode; ms.disabled = type === "trigger";
    const th = el("input") as HTMLInputElement; th.type = "number"; th.step = type === "int" ? "1" : "any"; th.value = String(cnd.threshold ?? 0);
    th.style.visibility = type === "float" || type === "int" ? "" : "hidden";
    ps.onchange = () => { const q = ctrl.parameters!.find((x) => x.name === ps.value)!; cnd.param = q.name; if (!MODES[q.type].includes(cnd.mode)) cnd.mode = MODES[q.type][0]; if (q.type === "float" || q.type === "int") cnd.threshold ??= 0; else delete cnd.threshold; edited("condition changed"); };
    ms.onchange = () => { cnd.mode = ms.value as CondMode; edited("condition changed"); };
    th.onchange = () => { const v = Number(th.value); if (!Number.isFinite(v)) return; cnd.threshold = type === "int" ? Math.round(v) : v; edited("condition changed"); };
    const del = el("button", "x", "×"); del.title = "remove this condition";
    del.onclick = () => { tr.conditions = (tr.conditions ?? []).filter((x) => x !== cnd); edited("condition removed"); };
    row.append(ps, ms, th, del);
    return row;
  };

  // ---- Preview: the game's player on the object, in the edit view
  let unlate: (() => void) | null = null;
  const stopPreview = () => { if (!run) return; unlate?.(); unlate = null; run.stopAll(); run = null; h.rest(); prev.textContent = "▶ Preview"; prev.classList.remove("on"); draw(); };
  prev.onclick = () => {
    if (run) { stopPreview(); return; }
    const a = path ? h.anim(path) : null, nodes = path ? h.preview(path) : null;
    if (!a || !nodes || (!a.clips.length && !a.models?.size)) { h.status("Preview: the Animator has no state with a clip yet"); return; }
    if (!a.play) { h.status("Preview: no default state (right-click a state › Set as Default State)"); return; }
    run = new KeyClips(new Map([[path, a]]), nodes.node, nodes.rest, nodes.restValue, nodes.look);
    run.onState = () => { drawParams(); };
    run.onEvent = (_p, name, arg, st) => h.status(`event ${name}${arg ? `("${arg}")` : ""} in ${st}`);
    unlate = h.late?.(run) ?? null;
    run.awake();
    last = performance.now();
    prev.textContent = "■ Stop"; prev.classList.add("on");
    draw();
  };
  x.onclick = () => win.toggle(false);

  // every frame while open: the selection, the preview
  const tick = () => {
    if (!open) return;
    const sel = target();
    if ((sel?.path ?? "") !== path) {
      stopPreview(); path = sel?.path ?? ""; chosen = null; making = null; framed = ""; layer = 0;
      draw();
    }
    if (run) { const now = performance.now(); run.update(Math.min(0.1, (now - last) / 1000)); last = now; drawGraph(); }
    requestAnimationFrame(tick);
  };
  const remember = () => { try { sessionStorage.setItem(OPEN_KEY, open ? "1" : "0"); } catch { /* not kept */ } };
  const win: AnimatorWindow = {
    previewing: () => !!run,
    toggle(on = !open) {
      if (open && !on) { stopPreview(); closeMenu(); making = null; }
      const was = open; open = on; box.classList.toggle("on", on);
      if (on && !was) place.show(); else if (!on && was) place.hide();
      if (on && !was) { path = "\u0000"; requestAnimationFrame(tick); }
      remember(); win.onToggle?.(on);
    },
    isOpen: () => open,
    refresh() { if (!open) return; if (chosen?.kind === "tr" && !(cur()?.ctrl.transitions ?? []).includes(chosen.tr)) chosen = null; ctl.textContent = cur() ? `· ${cur()!.name}.controller` : target() ? "· no Animator" : ""; draw(); },
  };
  // a floating window (its title bar drags it, its corner resizes it) or a tab of the Project panel (floatwin.ts); a new
  // size frames the graph again
  const place = dockable({
    id: "animator", label: "Animator", box, handle: hd, dock: () => h.dock?.() ?? null,
    defaults: () => ({ x: 232, y: Math.max(40, innerHeight - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ed-bottom")) || 260) - 8 - 320), w: Math.max(560, innerWidth - 232 - 330), h: 320 }),
    onClose: () => win.toggle(false),
  });
  let lastSize = "";
  new ResizeObserver(() => { const r = graphBox.getBoundingClientRect(), k = `${Math.round(r.width)}x${Math.round(r.height)}`; if (open && k !== lastSize && r.width > 0) { lastSize = k; framed = ""; drawGraph(); } }).observe(graphBox);
  try { if (sessionStorage.getItem(OPEN_KEY) === "1") setTimeout(() => win.toggle(true), 300); } catch { /* closed */ }
  return win;
}
