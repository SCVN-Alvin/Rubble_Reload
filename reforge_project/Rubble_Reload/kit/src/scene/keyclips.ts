// Kit. Clips made in the edit mode's Animation window, as Unity keeps them: each clip a file of its own,
// assets/animations/<name>.anim (keys over time for an object's and its children's place, turn in Euler degrees as the
// Inspector shows them, scale and active flag), and an Animator Controller, assets/animations/<name>.controller (its
// states, each a clip by name, and the default state played from the start); an object takes a controller by name
// (layout `anim: { controller }`, Unity's Animator component). Plain TypeScript, no Babylon Animation: each track sampled
// each frame with the particles' curve keys (fx/particledef.ts `at`: Hermite by the keys' slopes, Clamped Auto by
// default); the active flag holds each key's value until the next. The game plays each object's default state from its
// start (looped unless the clip says not); the game's code plays another state by path and name (`Started.keyClips`).
// Besides the transform, a clip keys an object's look (Unity's renderer and material properties: `color`, `emission`,
// `alpha`, `visible`, through the World's `look`), and names events at times (`events`: the game's `onEvent` is called
// as the time passes them). A state may be a 1D Blend Tree (`info[state].blend`: clips blended by a float parameter, their
// times kept in step), run at a speed (`info[state].speed`, times a float parameter `speedParam`).
// (a model clip plays through scene.beginDirectAnimation: without this side effect it is a stub in a project whose own
// code never brings it in, and every glb clip fails to start — a bear's walk, a customer's)
import "@babylonjs/core/Animations/animatable";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import { at, type CurveKey } from "../fx/particledef";
import type { TimelineDef } from "./timeline";

/** what a track keys: the transform (`pos`, `rot` in degrees, `scl`), the active flag, and the look: the material's
 * `color` and `emission` (r, g, b in 0…1 on axes 0, 1, 2), its `alpha` (0…1), the renderer's `visible` (0 / 1) and its
 * main texture's offset `uv` (u, v on axes 0, 1: Unity's _MainTex offset, a belt's or an arrow's scroll) */
export type KeyProp = "pos" | "rot" | "scl" | "active" | "color" | "emission" | "alpha" | "visible" | "uv";
/** the look's properties (a renderer and its own material, World.look) */
export const isLookProp = (p: KeyProp) => p === "color" || p === "emission" || p === "alpha" || p === "visible" || p === "uv";
/** one value over time: `path` the node under the clip's object ("" the object itself, else the path below it), `axis`
 * 0 / 1 / 2 for x / y / z or r / g / b (none for active, alpha, visible); `keys` in time order, seconds from the clip's start */
export interface KeyTrack { path: string; prop: KeyProp; axis?: 0 | 1 | 2; keys: CurveKey[] }
/** an Animation Event: at a time of the clip, a name (and a text) handed to the game's `onEvent` */
export interface AnimEvent { t: number; name: string; arg?: string }
/** `sampleRate`: the editor's frames per second for this clip (its snapping and its ruler; 30 when absent); the game
 * samples the keys in seconds whatever it is */
export interface KeyClip { name: string; loop?: false; sampleRate?: number; tracks: KeyTrack[]; events?: AnimEvent[];
  /** Rotation between keys: the axes' own curves (Euler, Unity's default), or "quaternion": a node keyed on its three axes
   * turns by the shortest way (a slerp) from one key time to the next (no gimbal flips, a straight swing) */
  rotation?: "quaternion";
  /** Animancer's ClipTransition: what the code's `play(object, clip)` uses when it gives no fade or speed (seconds of
   * cross-fade; its speed); set in the Animation window, saved with the clip */
  fade?: number; speed?: number }
/** an object's look as a clip keys it: its renderer on or off, its own material's colour, emission and alpha; `base`: its
 * value before any clip (Write Defaults) */
export interface LookTarget { get(prop: KeyProp, axis: 0 | 1 | 2): number | undefined; set(prop: KeyProp, axis: 0 | 1 | 2, v: number): void; base(prop: KeyProp, axis: 0 | 1 | 2): number | undefined }
/** an Animator parameter (Unity's Parameters tab): its type and its value at the start (a trigger starts unset) */
export type ParamType = "float" | "int" | "bool" | "trigger";
export interface AnimParam { name: string; type: ParamType; value?: number | boolean }
/** a transition's condition, as Unity's: a Bool or a Trigger `if` / `ifNot`; a Float `greater` / `less`; an Int also
 * `equals` / `notEqual`; against `threshold` */
export type CondMode = "if" | "ifNot" | "greater" | "less" | "equals" | "notEqual";
export interface AnimCondition { param: string; mode: CondMode; threshold?: number }
/** a transition (Unity's arrow): from a state, or from Any State ("*"), to a state, when every condition holds and, with
 * Has Exit Time (`exitTime`, in the state's normalized time: 1 = the end of its clip's first play), once that time has
 * passed; `duration` the cross-fade in seconds. One without a condition and without an exit time is never taken (Unity
 * refuses it too). The first that can go, in the list's order, goes; a trigger it reads is used up */
export interface AnimTransition {
  from: string; to: string; conditions?: AnimCondition[]; exitTime?: number; duration?: number;
  /** Any State only: it may go into the state that plays (restarting it; Unity's Can Transition To Self) */
  toSelf?: true;
  /** its cross-fade may be cut by a transition out of the state it goes to (Unity's Interruption Source: Next State) */
  interrupt?: true;
}
/** a 1D Blend Tree's motion: a clip (of assets/animations or the model's) at a value of the tree's parameter */
export interface BlendMotion { clip: string; at: number;
  /** Unity's Time Scale of a Blend Tree's motion: its clip played this many times as fast (1 by default; the tree's
   * motions keep in step, so a walk at 1.5 matches a run's stride) */
  speed?: number }
/** a state's own settings: its Speed, times a float parameter's value (`speedParam`); a Blend Tree in place of one clip */
export interface StateInfo { speed?: number; speedParam?: string; blend?: { param: string; motions: BlendMotion[] };
  /** Unity's Motion: the clip the state plays when it is not the state's own name (an FBX's "Take 001" state playing
   * A_Character_HoldingBigCat) */
  motion?: string }
/** Unity's Animator Controller: its states (clips by name), the default (entry) state played from the start, its
 * parameters and transitions, and where the Animator window draws each state (`graph`, editor only) */
export interface AnimController {
  states: string[]; default?: string; parameters?: AnimParam[]; transitions?: AnimTransition[]; graph?: Record<string, [number, number]>; info?: Record<string, StateInfo>;
  /** Unity's Sub-State Machines (editor only: the game plays the states as one list): each machine's path ("Combat",
   * "Combat/Air"), and the machine each state sits in (`groups`: a state's name → its machine's path; none: the layer's
   * top). The Animator window shows one machine at a time, a box per machine in it */
  machines?: string[]; groups?: Record<string, string>;
  /** the Animation Events of the model's (glb) clips, by clip name (Unity keeps them in the model's import settings; the
   * glb stays as it is) */
  clipEvents?: Record<string, AnimEvent[]>;
  /** Unity's layers after the Base Layer (the Base Layer is the controller's own states, transitions and default): each
   * its own state machine on the same parameters, laid over the layers before it on the nodes its Avatar Mask keeps */
  layers?: AnimLayer[];
  /** Unity's Animator Override Controller (Tyler, 2026-12-01): this file names another controller, `base`, and plays its
   * states, parameters, transitions and layers with some of its clips swapped, `overrides` (an original clip's name → the
   * clip played in its place: of assets/animations or the object's model's), so characters share one state machine with
   * clips of their own. Unity keeps it as an .overrideController; here a .controller with `base` (its own states empty), so
   * every project's files, saves and pickers take it as they are. The game reads it through `resolveController` */
  base?: string;
  overrides?: Record<string, string>;
}
/** a controller as it plays: an Override Controller (`base`) as its base's states, parameters, transitions and layers with
 * its `overrides` (an override of an override: the clips swapped down the line, the nearest first); a controller as it is */
export function resolveController(lib: { controllers: Record<string, AnimController> }, name: string): AnimController | undefined {
  let c = lib.controllers[name]; if (!c?.base) return c;
  const swap: Record<string, string> = {}, seen = new Set<string>([name]), events: Record<string, AnimEvent[]> = {};
  while (c?.base) {
    for (const [o, to] of Object.entries(c.overrides ?? {})) if (to && !(o in swap)) swap[o] = to;
    for (const [k, l] of Object.entries(c.clipEvents ?? {})) if (!(k in events)) events[k] = l; // (a swapped-in model clip's events, kept on the override)
    if (seen.has(c.base)) return undefined; // (a loop: plays nothing)
    seen.add(c.base); c = lib.controllers[c.base];
  }
  if (!c) return undefined;
  // (an override of an override: a clip the nearer one swaps in may itself be swapped further down: the nearest wins)
  for (const [k, l] of Object.entries(c.clipEvents ?? {})) if (!(k in events)) events[k] = l;
  return { ...c, overrides: swap, ...(Object.keys(events).length ? { clipEvents: events } : {}) };
}
/** the clip a state or a Blend Tree's motion plays: its own, or the Override Controller's in its place */
export const clipOfState = (c: AnimController | undefined, name: string) => { const m = c?.info?.[name]?.motion || name; return c?.overrides?.[m] || m; };
/** how a layer goes over the ones before it (Unity's Blending): Override puts its values (by its weight), Additive adds
 * what its clip moves away from the clip's first frame */
export type LayerBlending = "override" | "additive";
/** Unity's Avatar Mask, kept with the layer: `include` the nodes it lets the layer move, by their paths under the
 * Animator's object ("x/**": x and everything under it); `parts` the body parts ticked in the editor (a humanoid's: head,
 * body, leftArm, rightArm, leftLeg, rightLeg), which made `include`. No mask: every node */
export interface AvatarMask { parts?: string[]; include: string[] }
/** an Animator layer: its name, its weight (0…1; the code sets it, Unity's SetLayerWeight), its blending and mask, its states
 * (as the Base Layer's) */
export interface AnimLayer {
  name: string; weight?: number; blending?: LayerBlending; mask?: AvatarMask;
  states: string[]; default?: string; transitions?: AnimTransition[]; graph?: Record<string, [number, number]>; info?: Record<string, StateInfo>;
  /** Unity's Sub-State Machines (editor only: the game plays the states as one list): each machine's path ("Combat",
   * "Combat/Air"), and the machine each state sits in (`groups`: a state's name → its machine's path; none: the layer's
   * top). The Animator window shows one machine at a time, a box per machine in it */
  machines?: string[]; groups?: Record<string, string>;
}
/** a layer the code plays on (Animancer's Layers[i]), set in the Inspector (layout `animLayers`): no states of its own,
 * the code plays any clip on it by name (`play(object, clip, { layer })`) */
export interface CodeLayer { name: string; weight?: number; blending?: LayerBlending; mask?: AvatarMask }
/** layer `i` of a controller as a controller of its own (0: the controller itself): its states, transitions, default,
 * graph and settings; the parameters and the model clips' events the controller's */
export function layerController(c: AnimController, i: number): AnimController {
  if (i <= 0) return c;
  const l = c.layers?.[i - 1]; if (!l) return { states: [] };
  return { states: l.states, default: l.default, transitions: l.transitions, graph: l.graph, info: l.info, parameters: c.parameters, clipEvents: c.clipEvents, ...(c.overrides ? { overrides: c.overrides } : {}) };
}
/** Any State, as a transition's `from` */
export const ANY_STATE = "*";
/** Unity's Animator component on a layout node (LayoutNode.anim): the controller it plays, by name */
export interface AnimatorRef { controller: string }
/** an object's clips as the player takes them: the controller's states' clips (a state named after a clip of
 * assets/animations), the model's clips (a state named after one of the object's rig's glb clips: `models`), its default
 * state, and the controller itself (its parameters and transitions) */
export interface NodeAnim { clips: KeyClip[]; play?: string; ctrl?: AnimController; models?: Map<string, AnimationGroup> }
/** the project's animation files: clips and controllers by name (a file's name, at any depth under assets/animations),
 * and each one's file ("<name>.anim" / "<name>.controller" → its path from the project's root) */
export interface AnimLibrary { clips: Record<string, KeyClip>; controllers: Record<string, AnimController>; files: Record<string, string>;
  /** the Timeline window's sequences (assets/animations/<name>.timeline, scene/timeline.ts) */
  timelines?: Record<string, TimelineDef> }

/** the animation files' texts by path (import.meta.glob("../assets/animations/**\/*.{anim,controller}", { query: "?raw" })) */
export function readAnimations(raw: Record<string, string> = {}): AnimLibrary {
  const lib: AnimLibrary = { clips: {}, controllers: {}, files: {}, timelines: {} };
  for (const [p, text] of Object.entries(raw)) {
    const m = /(?:^|\/)(assets\/animations\/(?:[^/]+\/)*([^/]+)\.(anim|controller|timeline))$/.exec(p.replace(/^(\.\.\/)+/, ""));
    if (!m) continue;
    let d: unknown; try { d = JSON.parse(text); } catch { console.warn(`[keyclips] ${m[1]} is not JSON`); continue; }
    lib.files[`${m[2]}.${m[3]}`] = m[1];
    if (m[3] === "anim") { const c = d as KeyClip; c.name = m[2]; c.tracks ??= []; lib.clips[m[2]] = c; }
    else if (m[3] === "timeline") { const t = d as TimelineDef; t.tracks ??= []; t.duration ??= 0; lib.timelines![m[2]] = t; }
    else { const c = d as AnimController; c.states ??= []; lib.controllers[m[2]] = c; }
  }
  return lib;
}
/** an object's controller as the player takes it (its states' clips that exist, its default); `models`: the object's rig's
 * glb clips, for the states named after one (a clip of assets/animations of the same name comes first) */
/** the clips a controller plays: its states' and its Blend Trees' motions (a Blend Tree's state names no clip) */
export function controllerClipNames(c: AnimController): string[] {
  const own = (x: { states: string[]; info?: Record<string, StateInfo> }) => [...x.states.filter((s) => !x.info?.[s]?.blend).map((s) => x.info?.[s]?.motion || s), ...Object.values(x.info ?? {}).flatMap((i) => i.blend?.motions.map((m) => m.clip) ?? [])];
  return [...new Set([...own(c), ...(c.layers ?? []).flatMap(own)].map((n) => c.overrides?.[n] || n))];
}
/** the clips a controller's own states and Blend Trees name (an Override Controller's base's: the ones it may swap) */
export function originalClipNames(c: AnimController): string[] { return controllerClipNames({ ...c, overrides: undefined }); }
export function controllerClips(lib: AnimLibrary, name: string, models?: AnimationGroup[]): NodeAnim | null {
  const c = resolveController(lib, name); if (!c) return null;
  const names = controllerClipNames(c);
  const byName = new Map((models ?? []).map((g) => [g.name, g] as const)), own = new Map<string, AnimationGroup>();
  for (const st of names) if (!lib.clips[st] && byName.has(st)) own.set(st, byName.get(st)!);
  return { clips: names.map((s) => lib.clips[s]).filter((x): x is KeyClip => !!x), play: c.default, ctrl: c, ...(own.size ? { models: own } : {}) };
}
/** a character's clips (the object itself or its skinned child: its placed copy's, else its rig's): the model states its
 * Animator may name */
export function rigClipsOf(characterClips: Map<string, AnimationGroup[]>, rigs: Map<string, { clips?: AnimationGroup[] }> | undefined, p: { skinned?: true; path: string; rig?: string; mesh?: string; children: { skinned?: true; path: string; rig?: string; mesh?: string }[] }): AnimationGroup[] | undefined {
  const r = p.skinned ? p : p.children.find((c) => c.skinned);
  if (!r) return undefined;
  return characterClips.get(r.path) ?? rigs?.get(r.rig ?? r.mesh ?? "")?.clips;
}
/** a model clip's length in seconds */
export const groupLength = (g: AnimationGroup) => (g.to - g.from) / (g.targetedAnimations[0]?.animation.framePerSecond || 30);

const AX = ["x", "y", "z"] as const;
/** a clip's length: its last key */
export const clipLength = (c: KeyClip) => c.tracks.reduce((m, t) => Math.max(m, t.keys.length ? t.keys[t.keys.length - 1][0] : 0), 0);
/** the node a track moves */
export const trackTarget = (root: string, rel: string) => (rel ? `${root}/${rel}` : root);
export function sampleTrack(t: KeyTrack, time: number): number {
  if (t.prop !== "active" && t.prop !== "visible") return at(t.keys, time);
  let v = t.keys[0]?.[1] ?? 1;
  for (const k of t.keys) if (k[0] <= time + 1e-6) v = k[1]; else break;
  return v;
}

type Sample = { path: string; prop: KeyProp; axis: 0 | 1 | 2; v: number };
type Look = (path: string) => LookTarget | undefined;
const keyOf = (x: { path: string; prop: KeyProp; axis?: number }) => `${x.path}|${x.prop}|${x.axis ?? 0}`;
/** a clip's values at a time, one per track with keys (the nodes' paths under the object) */
function sampleClip(clip: KeyClip, root: string, time: number): Sample[] {
  const out = clip.tracks.filter((t) => t.keys.length).map((t) => ({ path: trackTarget(root, t.path), prop: t.prop, axis: (t.axis ?? 0) as 0 | 1 | 2, v: sampleTrack(t, time) }));
  if (clip.rotation === "quaternion") quaternionTurns(clip, root, time, out);
  return out;
}
/** a quaternion clip's turns: each node keyed on its three axes turned by a slerp between the two key times around the
 * time (the turns there from its axes' keys), written back as angles (the blending after reads angles) */
function quaternionTurns(clip: KeyClip, root: string, time: number, out: Sample[]) {
  const byNode = new Map<string, KeyTrack[]>();
  for (const t of clip.tracks) if (t.prop === "rot" && t.keys.length) byNode.set(t.path, [...(byNode.get(t.path) ?? []), t]);
  const d2r = Math.PI / 180;
  for (const [rel, ts] of byNode) {
    const axes = ([0, 1, 2] as const).map((ax) => ts.find((t) => (t.axis ?? 0) === ax));
    if (axes.some((t) => !t)) continue; // a node keyed on fewer axes keeps its curves
    const times = [...new Set(axes.flatMap((t) => t!.keys.map((k) => k[0])))].sort((a, b) => a - b);
    let i = 0; while (i < times.length - 1 && times[i + 1] <= time) i++;
    const t0 = times[i], t1 = times[Math.min(i + 1, times.length - 1)], s = t1 > t0 ? Math.min(1, Math.max(0, (time - t0) / (t1 - t0))) : 0;
    const turnAt = (t: number) => { const e = axes.map((x) => sampleTrack(x!, t) * d2r); return Quaternion.FromEulerAngles(e[0], e[1], e[2]); };
    const e = Quaternion.Slerp(turnAt(t0), turnAt(t1), s).toEulerAngles(), deg = [e.x, e.y, e.z].map((v) => v / d2r), path = trackTarget(root, rel);
    for (const x of out) if (x.path === path && x.prop === "rot") x.v = deg[x.axis];
  }
}
/** a node's value now, as a track keys it (Rotation in degrees; the look through the World's) */
function readValue(n: TransformNode | undefined, prop: KeyProp, axis: 0 | 1 | 2, look?: LookTarget): number | undefined {
  if (isLookProp(prop)) return look?.get(prop, axis);
  if (!n) return undefined;
  if (prop === "pos") return n.position[AX[axis]];
  if (prop === "scl") return n.scaling[AX[axis]];
  if (prop === "active") return n.isEnabled(false) ? 1 : 0;
  const e = (n.rotationQuaternion ?? Quaternion.FromEulerVector(n.rotation)).toEulerAngles();
  return (e[AX[axis]] * 180) / Math.PI;
}
/** values put on the nodes and their looks; `rest` gives a node's own turn (quaternion), whose axes no value keys are kept */
function applySamples(list: Sample[], node: (path: string) => TransformNode | undefined, rest: (path: string) => number[] | undefined, look?: Look) {
  const turns = new Map<string, (number | undefined)[]>();
  for (const x of list) {
    if (isLookProp(x.prop)) { look?.(x.path)?.set(x.prop, x.axis, x.v); continue; }
    const n = node(x.path); if (!n) continue;
    const a = AX[x.axis];
    if (x.prop === "pos") n.position[a] = x.v;
    else if (x.prop === "scl") n.scaling[a] = x.v;
    else if (x.prop === "active") n.setEnabled(x.v >= 0.5);
    else { const e = turns.get(x.path) ?? [undefined, undefined, undefined]; e[x.axis] = x.v; turns.set(x.path, e); }
  }
  for (const [p, e] of turns) {
    const n = node(p)!, r = rest(p) ?? [0, 0, 0, 1], base = new Quaternion(r[0], r[1], r[2], r[3]).toEulerAngles();
    const rad = (i: 0 | 1 | 2) => (e[i] === undefined ? base[AX[i]] : (e[i]! * Math.PI) / 180);
    n.rotationQuaternion = Quaternion.FromEulerAngles(rad(0), rad(1), rad(2));
  }
}
/** the nodes a clip moves (and their looks), posed at a time; `rest` gives a node's own turn (quaternion), whose axes the
 * clip does not key are kept */
export function poseClip(clip: KeyClip, root: string, time: number, node: (path: string) => TransformNode | undefined, rest: (path: string) => number[] | undefined, look?: Look) {
  applySamples(sampleClip(clip, root, time), node, rest, look);
}
/** the events a time passing from `from` to `to` (seconds) crosses, in a clip `len` long, looped or not */
export function eventsBetween(events: AnimEvent[] | undefined, from: number, to: number, len: number, loop: boolean): AnimEvent[] {
  if (!events?.length || to <= from) return [];
  if (!loop || len <= 0) return events.filter((e) => e.t > from && e.t <= Math.min(to, Math.max(len, 0)));
  const out: AnimEvent[] = [];
  for (const e of [...events].sort((a, b) => a.t - b.t)) if (Math.floor((to - e.t) / len) > Math.floor((from - e.t) / len)) out.push(e);
  return out;
}

/** a condition met by the parameters' values */
export function conditionMet(c: AnimCondition, values: Map<string, number | boolean>): boolean {
  const v = values.get(c.param); if (v === undefined) return false;
  const n = typeof v === "boolean" ? (v ? 1 : 0) : v, th = c.threshold ?? 0;
  switch (c.mode) {
    case "if": return !!v;
    case "ifNot": return !v;
    case "greater": return n > th;
    case "less": return n < th;
    case "equals": return n === th;
    case "notEqual": return n !== th;
  }
}
/** a transition that can be taken (Unity's rule): a condition or an exit time, every condition met, and the exit time:
 * under 1, the state's time passed that point of a loop in this step (`prev` → `normalized`: checked every loop, as
 * Unity's); 1 or more, passed once */
export function transitionReady(tr: AnimTransition, values: Map<string, number | boolean>, normalized: number, prev = -Infinity): boolean {
  const conds = tr.conditions ?? [];
  if (!conds.length && tr.exitTime === undefined) return false;
  if (tr.exitTime !== undefined) {
    const e = tr.exitTime;
    if (normalized < e) return false;
    if (e < 1 && !(Math.floor(normalized - e) > Math.floor(prev - e))) return false;
  }
  return conds.every((c) => conditionMet(c, values));
}

/** a state's clip as it plays: of assets/animations, or one of the model's (its AnimationGroup, driven frame by frame) */
type Motion = { key: KeyClip; group?: undefined; len: number } | { key?: undefined; group: AnimationGroup; len: number };
/** a state: one motion, or a 1D Blend Tree's (sorted by their values of its parameter) */
interface State { name: string; motions: Motion[]; at?: number[]; param?: string; loop: boolean; info?: StateInfo; scales?: number[] }
/** a model clip fading out under the next state (its weight from where it was, down to 0) */
type Out = { group: AnimationGroup; t: number; len: number; w0: number };
/** one object's Animator as it plays: its state, its normalized time (1 = its clip's end once; unwrapped), its
 * parameters' values, a cross-fade going on (from the pose the nodes held, model clips fading out under the new state,
 * what the state left going back to the object's own values) */
interface Running {
  anim: NodeAnim; st: State; n: number; prev: number; speed: number; values: Map<string, number | boolean>;
  /** Animancer's: paused (its time held), the state faded from, its handle for the code */
  paused?: boolean; fromName?: string; handle?: ClipState;
  fade: { from: Map<string, number>; t: number; d: number; out: Out[]; release: Sample[]; interruptible: boolean } | null;
}
/** a layer's values for one node this frame: place and scale per axis, its turn as a quaternion (a model clip's, or a clip
 * keying all three axes) or per axis (degrees), its active flag and look; `k` the share it goes on by (a fade's, a Blend
 * Tree's); `ref` the same at the clip's first frame (Additive) */
interface LayerPart { node: TransformNode; pos?: (number | undefined)[]; scl?: (number | undefined)[]; rot?: Quaternion; rotE?: (number | undefined)[]; active?: number; look?: Sample[]; k: number; ref?: LayerPart;
  /** used again frame to frame (the layer's own parts): the frame it was last filled in, its own arrays and quaternion */
  _f?: number; _pos?: (number | undefined)[]; _scl?: (number | undefined)[]; _rotE?: (number | undefined)[]; _q?: Quaternion }
/** a key clip's tracks resolved under an object (KeyClips.resolve) */
interface Resolved { list: { t: KeyTrack; path: string; n: TransformNode | undefined }[]; turns: { path: string; n: TransformNode | undefined; axes: KeyTrack[]; times: number[] }[]; keep: Map<MaskTest | null, { list: boolean[]; turns: boolean[] }> }
const IDENTITY = Quaternion.Identity();
/** per-axis values laid over a vector by `k` (Override: toward them; Additive: their move from `refs`) */
function axesInto(v: Vector3, vals: (number | undefined)[], refs: (number | undefined)[] | undefined, k: number, add: boolean) {
  const a = vals[0], b = vals[1], c = vals[2];
  if (a !== undefined) v.x = add ? v.x + (a - (refs?.[0] ?? a)) * k : v.x + (a - v.x) * k;
  if (b !== undefined) v.y = add ? v.y + (b - (refs?.[1] ?? b)) * k : v.y + (b - v.y) * k;
  if (c !== undefined) v.z = add ? v.z + (c - (refs?.[2] ?? c)) * k : v.z + (c - v.z) * k;
}
/** an Avatar Mask as the player tests it: a node's path (a clip's track), a node itself (a model clip's target) */
interface MaskTest { has(abs: string): boolean; hasNode(t: TransformNode): boolean }
/** one of an object's layers as it plays: its definition, its clips as a controller of their own, its weight now, its
 * state (null: none yet), its mask, its values this frame and the ones a cross-fade starts from */
interface LayerRun { def: AnimLayer; index: number; anim: NodeAnim; weight: number; run: Running | null; mask: MaskTest | null; out: Map<TransformNode, LayerPart>; from: Map<TransformNode, LayerPart> | null;
  /** a clip faded in on the layer when nothing played there (Animancer's): the layer's weight by this, 0 → 1 over the fade */
  fadeIn?: number;
  /** its parts used again frame to frame (its clip's, its first frame's for Additive) */
  pool?: Map<TransformNode, LayerPart>; refPool?: Map<TransformNode, LayerPart> }
type TRSNow = { p: Vector3; r: Quaternion; s: Vector3 };
const lerpAxes = (a: (number | undefined)[] | undefined, b: (number | undefined)[] | undefined, t: number, turn = false) => {
  if (!a) return b; if (!b) return a;
  return [0, 1, 2].map((i) => (a[i] === undefined ? b[i] : b[i] === undefined ? a[i] : turn ? a[i]! + shortest(a[i]!, b[i]!) * t : a[i]! + (b[i]! - a[i]!) * t));
};
/** two layer values mixed (t: 0 = a, 1 = b); a node only one of them has goes on with its share scaled */
function mixParts(a: Map<TransformNode, LayerPart>, b: Map<TransformNode, LayerPart>, t: number): Map<TransformNode, LayerPart> {
  const out = new Map<TransformNode, LayerPart>();
  for (const [n, x] of a) if (!b.has(n)) out.set(n, { ...x, k: x.k * (1 - t) });
  for (const [n, y] of b) {
    const x = a.get(n);
    if (!x) { out.set(n, { ...y, k: y.k * t }); continue; }
    const rot = x.rot && y.rot ? Quaternion.Slerp(x.rot, y.rot, t) : (t < 0.5 ? x.rot : y.rot) ?? x.rot ?? y.rot;
    out.set(n, { node: n, pos: lerpAxes(x.pos, y.pos, t), scl: lerpAxes(x.scl, y.scl, t), rot, rotE: rot ? undefined : lerpAxes(x.rotE, y.rotE, t, true),
      active: t < 0.5 ? x.active ?? y.active : y.active ?? x.active, look: t < 0.5 ? x.look ?? y.look : y.look ?? x.look, k: x.k * (1 - t) + y.k * t,
      ref: x.ref && y.ref ? mixParts(new Map([[n, x.ref]]), new Map([[n, y.ref]]), t).get(n) : y.ref ?? x.ref });
  }
  return out;
}
const d2r = Math.PI / 180;
const shortest = (a: number, b: number) => { let d = (b - a) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };
const fpsOf = (g: AnimationGroup) => g.targetedAnimations[0]?.animation.framePerSecond || 30;
/** a model clip at a time of its own, with a weight (it plays only as driven here) */
function drive(g: AnimationGroup, local: number, w: number) {
  if (!g.isStarted) { g.start(true, 1, g.from, g.to); g.pause(); }
  g.setWeightForAllAnimatables(w);
  g.goToFrame(g.from + local * fpsOf(g), true); // weighed: blended with the other clips on the same nodes as the frame is drawn
}

/** a clip as it plays (Animancer's AnimancerState): read and set while it plays; `onEnd` called each time its time
 * reaches its end (each loop for a looping clip) */
export interface ClipState {
  readonly name: string;
  /** seconds (a Blend Tree's: its motions' weighed) */
  readonly length: number;
  /** seconds from the start (past the length for a looping clip's later loops); set: a jump there */
  time: number;
  /** 1 = the end once */
  normalizedTime: number;
  speed: number;
  /** 0…1: rising over its cross-fade, 0 once another plays */
  readonly weight: number;
  /** false: paused (its time held) or no longer the object's */
  isPlaying: boolean;
  onEnd: (() => void) | null;
}
/** Animancer's Play: `fade` seconds of cross-fade from what plays, `speed`, `restart` to start again a clip that plays */
export interface PlayOptions { fade?: number; speed?: number; restart?: boolean;
  /** played once and held on its last frame (false), or looped (true); unset: as the clip says (a model clip loops) */
  loop?: boolean;
  /** the layer it plays on (its index, 0 the Base Layer, or its name) */
  layer?: number | string }
/** what an object plays now, for a live view */
export interface LiveState {
  name: string; weight: number; time: number; length: number; normalized: number; speed: number; paused: boolean; loop: boolean;
  from: { name: string; weight: number } | null;
  /** a Blend Tree's motions and their weights (one motion: itself at 1) */
  motions: { clip: string; weight: number }[];
}

/** the game's player: each object's Animator (its default state from the start; the transitions its parameters open,
 * cross-faded), and any state the code plays, advanced in `update(dt)`. Unity's Write Defaults: what the state left keyed
 * and the state entered does not goes back to the object's own value (`restValue`), over the cross-fade */
export class KeyClips {
  private playing = new Map<string, Running>();
  /** after each update: a state change (the object, the state left, the state entered; `layer` past the Base Layer's) */
  onState?: (path: string, from: string, to: string, layer?: number) => void;
  /** each object's layers past the Base Layer (made at its first play), its parameters (one set for every layer) and
   * what the layers last put on each node (the node holding it still: no layer below moved it, so the next frame blends
   * over its own value from before the layers, not over their last result) */
  private layerRuns = new Map<string, LayerRun[]>();
  private shared = new Map<string, Map<string, number | boolean>>();
  /** an Animation Event passed (the object, the event's name and text, the state playing) */
  onEvent?: (path: string, name: string, arg: string | undefined, state: string) => void;
  constructor(
    private anims: Map<string, NodeAnim>,
    private node: (path: string) => TransformNode | undefined,
    private rest: (path: string) => number[] | undefined,
    /** a node's own value of a property (its layout's: place, turn in degrees, scale, active 0 / 1; its look's base);
     * none: left as it is */
    private restValue?: (path: string, prop: KeyProp, axis: 0 | 1 | 2) => number | undefined,
    /** a node's look (World.look): what the clips' colour, emission, alpha and visible keys set */
    private look?: Look,
    /** Animancer's way: any clip by name for any object, no controller needed: the project's clips (`lib`) and an
     * object's model (glb) clips (`models`) */
    private code: { lib?: AnimLibrary; models?: (path: string) => AnimationGroup[] | undefined } = {},
  ) {}
  /** an object's clips: its Animator's, or (none) a set made at its first play: its model clips, the project's by name */
  private animOf(path: string): NodeAnim | undefined {
    const had = this.anims.get(path); if (had) return had;
    const ms = this.code.models?.(path) ?? [];
    if (!this.code.lib && !ms.length) return undefined;
    const a: NodeAnim = { clips: [], models: new Map(ms.map((g) => [g.name, g] as const)) };
    this.anims.set(path, a);
    return a;
  }
  /** the clips an object can play by name: its controller's states, its clips, its model clips, the project's */
  names(path: string): string[] {
    const a = this.anims.get(path) ?? this.animOf(path);
    return [...new Set([...(a?.ctrl?.states ?? []), ...(a?.clips.map((c) => c.name) ?? []), ...(a?.models?.keys() ?? []), ...Object.keys(this.code.lib?.clips ?? {})])];
  }
  /** each Animator's object on or off at the last frame (Unity's OnEnable: an Animator turned on starts its default state
   * again, so a machine bought pops in with its Unlock state, not only at the start while it was still hidden) */
  private wasOn = new Map<string, boolean>();
  /** every object's default state from the start */
  awake() {
    for (const [p, a] of this.anims) {
      if (a.play) this.wasOn.set(p, !!this.node(p)?.isEnabled());
      if (a.play) this.play(p, a.play, 1); // the Animator's default state: its own speed (a clip's code defaults are the code's)
      (a.ctrl?.layers ?? []).forEach((l, i) => { if (l.default) this.playLayer(p, i + 1, l.default, 0); });
    }
  }
  private motion(anim: NodeAnim, state: string): Motion | null {
    const name = clipOfState(anim.ctrl, state); // (an Override Controller's clip in its place)
    const key = anim.clips.find((c) => c.name === name) ?? (anim.models?.has(name) ? undefined : this.code.lib?.clips[name]);
    if (key) return { key, len: clipLength(key) };
    const group = anim.models?.get(name);
    return group ? { group, len: groupLength(group) } : null;
  }
  private stateOf(anim: NodeAnim, name: string): State | null {
    const info = anim.ctrl?.info?.[name];
    // Unity's empty state (Motion None: a grab layer's "New State" it waits in): a state of the controller that poses
    // nothing (the layers under it show), its time run as if 1 s long, its transitions read as any state's
    const empty = (): State | null => (anim.ctrl?.states.includes(name) ? { name, motions: [], loop: true, info } : null);
    if (info?.blend) {
      const ms = [...info.blend.motions].sort((a, b) => a.at - b.at).map((m) => ({ m: this.motion(anim, m.clip), at: m.at, sc: m.speed })).filter((x): x is { m: Motion; at: number; sc: number | undefined } => !!x.m);
      if (!ms.length) return empty();
      return { name, motions: ms.map((x) => x.m), at: ms.map((x) => x.at), param: info.blend.param, loop: true, info, scales: ms.map((x) => (x.sc && x.sc > 0 ? x.sc : 1)) };
    }
    const m = this.motion(anim, name); if (!m) return empty();
    return { name, motions: [m], loop: m.key ? m.key.loop !== false && m.len > 0 : true, info };
  }
  /** each motion's weight now (a Blend Tree's two neighbours by its parameter; one motion: 1) */
  private weights(st: State, values: Map<string, number | boolean>): number[] {
    if (!st.at || st.motions.length < 2) return st.motions.map(() => 1);
    const v = Number(values.get(st.param ?? "") ?? 0), at = st.at, w = at.map(() => 0);
    if (v <= at[0]) w[0] = 1;
    else if (v >= at[at.length - 1]) w[at.length - 1] = 1;
    else for (let i = 1; i < at.length; i++) if (v <= at[i]) { const f = (v - at[i - 1]) / Math.max(1e-9, at[i] - at[i - 1]); w[i - 1] = 1 - f; w[i] = f; break; }
    return w;
  }
  /** a state's length now (a Blend Tree's: its motions' weighed by their weights) */
  private lenOf(st: State, values: Map<string, number | boolean>) { const w = this.weights(st, values); return st.motions.reduce((s, m, i) => s + (m.len / (st.scales?.[i] ?? 1)) * w[i], 0); }
  /** play an object's state or clip by name (Animancer's Play): `{ fade, speed, restart }`, or (the Animator's own calls)
   * a speed and a fade; the clip's state to read and set, or null when the object has none of that name. Called with
   * options on the state that plays, it goes on (its speed set) unless `restart` */
  play(path: string, name: string, speedOrOpts?: number | PlayOptions, fadeArg = 0, interruptible = false): ClipState | null {
    // the code's call (options, or none): what it leaves out from the clip's own (its fade and speed, Animancer's
    // ClipTransition); the Animator's own calls give both as numbers
    const o = typeof speedOrOpts === "number" ? null : speedOrOpts ?? {}, own = o ? this.clipDefaults(path, name) : null;
    const speed = o ? o.speed ?? own?.speed ?? 1 : (speedOrOpts as number), fade = o ? o.fade ?? own?.fade ?? 0 : fadeArg;
    // on a layer past the Base Layer: its own states (as the Base Layer's, the state playing there goes on unless `restart`)
    if (o?.layer !== undefined) {
      const L = this.layerIndex(path, o.layer);
      if (L < 0) { console.warn(`[keyclips] ${path}: no layer ${o.layer}`); return null; }
      if (L > 0) {
        const lr = this.layersOf(path)[L - 1], had = lr.run;
        if (had && had.st.name === name && !o.restart) { if (o.speed !== undefined) had.speed = o.speed; had.paused = false; return this.handle(had, () => lr.run === had); }
        return this.playLayer(path, L, name, fade, speed);
      }
    }
    const anim = this.animOf(path), st0 = anim ? this.stateOf(anim, name) : null;
    if (!anim || !st0) { console.warn(`[keyclips] ${path}: no state ${name}`); return null; }
    const st = o?.loop !== undefined ? { ...st0, loop: o.loop } : st0;
    const was = this.playing.get(path);
    if (o && was && was.st.name === name && !o.restart) { if (o.speed !== undefined) was.speed = o.speed; was.paused = false; return this.handle(was, () => this.playing.get(path) === was); }
    // a character's model clips taken over: one still playing by itself (the layout's start clip) stopped
    if (!was && anim.models) for (const g of anim.models.values()) if (g.isPlaying && !st.motions.some((m) => m.group === g)) g.stop();
    const values = was?.values ?? this.valuesOf(path, anim);
    const run: Running = { anim, st, n: 0, prev: -Infinity, speed, values, fade: null, fromName: was?.st.name };
    const release = was ? this.released(path, was.st, st) : [];
    const kept = new Set(st.motions.map((m) => m.group).filter(Boolean));
    if (fade > 0 && was) {
      // the model clips left: fading out from their weights (an earlier cross-fade's too)
      const ww = this.weights(was.st, was.values), out: Out[] = [];
      was.st.motions.forEach((m, i) => { if (m.group && !kept.has(m.group)) out.push({ group: m.group, t: this.local(was, m), len: m.len, w0: ww[i] * (was.fade ? Math.min(1, was.fade.t / was.fade.d) : 1) }); });
      for (const o of was.fade?.out ?? []) if (!kept.has(o.group)) out.push({ ...o, w0: o.w0 * (1 - Math.min(1, was.fade!.t / was.fade!.d)) });
      run.fade = { from: this.snapshot(path, [...was.st.motions, ...st.motions].map((m) => m.key).filter((x): x is KeyClip => !!x)), t: 0, d: fade, out, release, interruptible };
    } else if (was) { for (const m of was.st.motions) if (m.group && !kept.has(m.group)) m.group.stop(); for (const o of was.fade?.out ?? []) if (!kept.has(o.group)) o.group.stop(); }
    this.playing.set(path, run);
    if (!run.fade) { this.pose(path, run, 1); if (release.length) applySamples(release, this.node, this.rest, this.look); }
    return this.handle(run, () => this.playing.get(path) === run);
  }
  /** a clip's own fade and speed (its file's), when the name is one clip of the object's or the project's */
  private clipDefaults(path: string, name: string): { fade?: number; speed?: number } | null {
    const a = this.anims.get(path), c = a?.clips.find((x) => x.name === name) ?? (a?.models?.has(name) ? undefined : this.code.lib?.clips[name]);
    return c && (c.fade !== undefined || c.speed !== undefined) ? { fade: c.fade, speed: c.speed } : null;
  }
  /** the state an object plays, to read and set (Animancer's CurrentState); null when it plays none */
  current(path: string, layer: number | string = 0): ClipState | null {
    const L = this.layerIndex(path, layer);
    if (L > 0) { const lr = this.layerRuns.get(path)?.[L - 1], s = lr?.run; return lr && s ? this.handle(s, () => lr.run === s) : null; }
    const s = this.playing.get(path); return s ? this.handle(s, () => this.playing.get(path) === s) : null;
  }
  private handle(run: Running, ours: () => boolean): ClipState {
    if (run.handle) return run.handle;
    const len = () => this.lenOf(run.st, run.values);
    const h: ClipState = {
      get name() { return run.st.name; },
      get length() { return len(); },
      get time() { return run.n * len(); },
      set time(v: number) { run.n = len() > 0 ? v / len() : 0; run.prev = run.n; },
      get normalizedTime() { return run.n; },
      set normalizedTime(v: number) { run.n = v; run.prev = v; },
      get speed() { return run.speed; },
      set speed(v: number) { run.speed = v; },
      get weight() { return !ours() ? 0 : run.fade ? Math.min(1, run.fade.t / run.fade.d) : 1; },
      get isPlaying() { return ours() && !run.paused; },
      set isPlaying(v: boolean) { run.paused = !v; },
      onEnd: null,
    };
    run.handle = h;
    return h;
  }
  /** what an object plays now (its state, the one it fades from, a Blend Tree's motions), for a live view */
  live(path: string, layer: number | string = 0): LiveState | null {
    const L = this.layerIndex(path, layer);
    const s = L > 0 ? this.layerRuns.get(path)?.[L - 1]?.run : this.playing.get(path); if (!s) return null;
    const w = s.fade ? Math.min(1, s.fade.t / s.fade.d) : 1, ws = this.weights(s.st, s.values), len = this.lenOf(s.st, s.values);
    const nameOf = (m: Motion) => (m.key ? m.key.name : m.group!.name);
    return { name: s.st.name, weight: w, time: s.n * len, length: len, normalized: s.n, speed: s.speed, paused: !!s.paused, loop: s.st.loop,
      from: s.fade && s.fromName ? { name: s.fromName, weight: 1 - w } : null,
      motions: s.st.motions.map((m, i) => ({ clip: nameOf(m), weight: ws[i] })) };
  }
  stop(path: string) { const s = this.playing.get(path); if (s) { for (const m of s.st.motions) m.group?.stop(); for (const o of s.fade?.out ?? []) o.group.stop(); } this.playing.delete(path); for (const lr of this.layerRuns.get(path) ?? []) { lr.run = null; lr.out = new Map(); lr.from = null; lr.fadeIn = undefined; } }
  /** every object stopped (its model clips too) */
  stopAll() { for (const p of new Set([...this.playing.keys(), ...this.layerRuns.keys()])) this.stop(p); }
  isPlaying(path: string) { return this.playing.has(path); }
  /** the state an object plays, and its normalized time (1 = its clip's end once) */
  state(path: string): { name: string; normalized: number; fading: boolean } | null {
    const s = this.playing.get(path); if (!s) return null;
    return { name: s.st.name, normalized: s.n, fading: !!s.fade };
  }
  /** a parameter's value (Unity's SetFloat / SetInteger / SetBool / SetTrigger); false when the controller has none */
  set(path: string, name: string, value: number | boolean): boolean {
    // the object's one set of values (every layer reads it): set whether or not its Base Layer plays
    const anim = this.animOf(path), p = anim?.ctrl?.parameters?.find((x) => x.name === name);
    if (!anim || !p) { console.warn(`[keyclips] ${path}: no parameter ${name}`); return false; }
    this.valuesOf(path, anim).set(name, p.type === "bool" || p.type === "trigger" ? !!value : p.type === "int" ? Math.round(Number(value)) : Number(value));
    return true;
  }
  setTrigger(path: string, name: string) { return this.set(path, name, true); }
  resetTrigger(path: string, name: string) { return this.set(path, name, false); }
  get(path: string, name: string): number | boolean | undefined { return this.shared.get(path)?.get(name); }
  /** the object's Animator parameters with their values now (Unity's Animator window's Parameters in play mode); none
   * without a controller */
  parameters(path: string): { name: string; type: ParamType; value: number | boolean }[] {
    const ps = this.animOf(path)?.ctrl?.parameters ?? [];
    return ps.map((q) => ({ name: q.name, type: q.type, value: this.get(path, q.name) ?? q.value ?? (q.type === "float" || q.type === "int" ? 0 : false) }));
  }
  /** a motion's time now, in seconds (its loop's or its end) */
  private local(s: Running, m: Motion) { return s.st.loop ? (((s.n % 1) + 1) % 1) * m.len : Math.min(s.n, 1) * m.len; }
  /** Write Defaults: what the state left keys and the state entered does not, each with the object's own value */
  private released(root: string, from: State, to: State): Sample[] {
    if (!this.restValue) return [];
    const tracks = (st: State) => st.motions.flatMap((m) => m.key?.tracks ?? []).filter((t) => t.keys.length);
    const kept = new Set(tracks(to).map((t) => keyOf({ path: trackTarget(root, t.path), prop: t.prop, axis: t.axis })));
    const out: Sample[] = [], seen = new Set<string>();
    for (const t of tracks(from)) {
      const path = trackTarget(root, t.path), axis = (t.axis ?? 0) as 0 | 1 | 2, k = keyOf({ path, prop: t.prop, axis });
      if (kept.has(k) || seen.has(k)) continue;
      seen.add(k);
      const v = this.restValue(path, t.prop, axis);
      if (v !== undefined) out.push({ path, prop: t.prop, axis, v });
    }
    return out;
  }
  /** the values the nodes hold now for the tracks of these clips (a cross-fade starts from them) */
  private snapshot(root: string, clips: KeyClip[]) {
    const out = new Map<string, number>();
    for (const c of clips) for (const t of c.tracks) {
      const p = trackTarget(root, t.path), k = keyOf({ path: p, prop: t.prop, axis: t.axis });
      if (out.has(k)) continue;
      const v = readValue(this.node(p), t.prop, (t.axis ?? 0) as 0 | 1 | 2, this.look?.(p));
      if (v !== undefined) out.set(k, v);
    }
    return out;
  }
  /** a state at its time, the cross-fade's weight `w` (1: none): its clips sampled and blended by their weights, its model
   * clips driven at theirs */
  private pose(path: string, s: Running, w: number) {
    const ws = this.weights(s.st, s.values);
    // each motion's values now (a model clip driven at its weight instead)
    const per = s.st.motions.map((m, i) => {
      const local = this.local(s, m);
      if (m.group) { if (ws[i] > 0 || m.group.isStarted) drive(m.group, local, ws[i] * w); return null; }
      return new Map(sampleClip(m.key, path, local).map((x) => [keyOf(x), x] as const));
    });
    let now: Sample[];
    if (per.length === 1) now = [...(per[0]?.values() ?? [])];
    else {
      // a Blend Tree: each property any motion keys, weighed over every motion; a motion that does not key it gives the
      // object's own value there (Unity's, with Write Defaults); on / off flags from the heaviest motion
      const keys = new Map<string, Sample>();
      for (const m of per) for (const [k, x] of m ?? []) if (!keys.has(k)) keys.set(k, x);
      now = [];
      for (const [k, x0] of keys) {
        let v = 0, sw = 0, best = -1, step = x0.v;
        per.forEach((m, i) => {
          const wi = ws[i]; if (wi <= 0) return;
          const val = m?.get(k)?.v ?? this.restValue?.(x0.path, x0.prop, x0.axis);
          if (val === undefined) return;
          if (wi > best) { best = wi; step = val; }
          const mean = sw > 0 ? v / sw : val;
          v += (x0.prop === "rot" ? mean + shortest(mean, val) : val) * wi; sw += wi;
        });
        if (sw > 0) now.push({ ...x0, v: x0.prop === "active" || x0.prop === "visible" ? step : v / sw });
      }
    }
    // the cross-fade: from the pose the nodes held; what the state left back to the object's own values (Write Defaults)
    if (s.fade && w < 1) {
      const from = s.fade.from;
      for (const x of now) {
        const a = from.get(keyOf(x)); if (a === undefined || x.prop === "active" || x.prop === "visible") continue;
        x.v = x.prop === "rot" ? a + shortest(a, x.v) * w : a + (x.v - a) * w;
      }
    }
    const back = (s.fade?.release ?? []).map((r) => {
      const a = s.fade!.from.get(keyOf(r));
      return a === undefined || r.prop === "active" || r.prop === "visible" ? { ...r } : { ...r, v: r.prop === "rot" ? a + shortest(a, r.v) * w : a + (r.v - a) * w };
    });
    applySamples([...now, ...back], this.node, this.rest, this.look);
  }
  /** the Animation Events the state's time passed this frame (a Blend Tree's heaviest motion's) */
  private events(p: string, s: Running) {
    if (!this.onEvent) return;
    const st = s.st, ws = this.weights(st, s.values);
    let hi = 0; for (let i = 1; i < ws.length; i++) if (ws[i] > ws[hi]) hi = i;
    const m = st.motions[hi], evs = m ? (m.key ? m.key.events : s.anim.ctrl?.clipEvents?.[m.group.name]) : undefined;
    if (m && evs?.length) for (const e of eventsBetween(evs, s.prev * m.len, s.n * m.len, m.len, st.loop)) this.onEvent(p, e.name, e.arg, st.name);
  }
  update(dt: number) {
    for (const [p, was] of this.wasOn) {
      const on = !!this.node(p)?.isEnabled(); if (on === was) continue;
      this.wasOn.set(p, on); if (!on) continue;
      const a = this.anims.get(p); if (!a?.play) continue;
      this.play(p, a.play, 1);
      (a.ctrl?.layers ?? []).forEach((l, i) => { if (l.default) this.playLayer(p, i + 1, l.default, 0); });
    }
    for (const [p, s] of this.playing) {
      const st = s.st, len = this.lenOf(st, s.values);
      // the state's speed: its own times its speed parameter's value, times the play's
      const info = st.info, mult = (info?.speed ?? 1) * (info?.speedParam ? Number(s.values.get(info.speedParam) ?? 1) : 1);
      const step = s.paused ? 0 : dt; // paused (Animancer's IsPlaying off): its time held
      s.prev = s.n === 0 && s.prev === -Infinity ? -1e-9 : s.n;
      // a state with no length (a clip of one key, a pose) runs its time as if it were 1 s long (Unity's), so an exit
      // time and a condition still meet each loop (else it stood at its end and never left)
      s.n += (step * s.speed * mult) / (len > 0 ? len : 1);
      // Animancer's OnEnd: each time the state's time reaches its end (a loop's end each loop)
      if (s.handle?.onEnd && s.n >= 1 && Math.floor(s.n) > Math.floor(Math.max(0, s.prev))) s.handle.onEnd();
      // Animation Events, as the time passes them: the clip's (a model clip's from the controller), in a Blend Tree the
      // heaviest motion's only (Unity calls every weighed clip's and leaves the weight to the code: a footstep twice)
      this.events(p, s);
      // the transitions out of this state (and Any State's), the first that can go; during a cross-fade only when it may
      // be interrupted (then by the state it goes to)
      const ctrl = s.anim.ctrl;
      const tr = (!s.fade || s.fade.interruptible) ? ctrl?.transitions?.find((x) => (x.from === st.name || (x.from === ANY_STATE && (x.to !== st.name || x.toSelf))) && transitionReady(x, s.values, s.n, s.prev)) : undefined;
      if (tr && this.stateOf(s.anim, tr.to)) {
        for (const c of tr.conditions ?? []) if (ctrl!.parameters?.find((x) => x.name === c.param)?.type === "trigger") s.values.set(c.param, false);
        const from = st.name;
        this.play(p, tr.to, s.speed, tr.duration ?? 0, !!tr.interrupt);
        this.onState?.(p, from, tr.to);
        continue;
      }
      if (!ctrl?.transitions?.length && !st.loop && s.n >= 1) { this.pose(p, s, 1); if (!st.motions.some((m) => m.group)) this.playing.delete(p); continue; }
      let w = 1;
      if (s.fade) {
        s.fade.t += step; w = Math.min(1, s.fade.t / s.fade.d);
        for (const o of s.fade.out) { o.t += step * s.speed; if (w >= 1) o.group.stop(); else drive(o.group, o.len > 0 ? o.t % o.len : 0, o.w0 * (1 - w)); }
      }
      this.pose(p, s, w);
      if (s.fade && w >= 1) s.fade = null; // after its last pose: what it released stands at the object's own values
    }
    // the layers past the Base Layer: each its own time, events and transitions; their values worked out here and put on
    // the nodes after the scene's animations (lateUpdate), over what the Base Layer and the model clips left there
    for (const [p, ls] of this.layerRuns) for (const lr of ls) {
      const s = lr.run; if (!s) continue;
      const st = s.st, len = this.lenOf(st, s.values), mult = (st.info?.speed ?? 1) * (st.info?.speedParam ? Number(s.values.get(st.info.speedParam) ?? 1) : 1);
      const step = s.paused ? 0 : dt;
      s.prev = s.n === 0 && s.prev === -Infinity ? -1e-9 : s.n;
      s.n += (step * s.speed * mult) / (len > 0 ? len : 1);
      if (s.handle?.onEnd && s.n >= 1 && Math.floor(s.n) > Math.floor(Math.max(0, s.prev))) s.handle.onEnd();
      this.events(p, s);
      const ctrl = lr.anim.ctrl;
      const tr = !s.fade ? ctrl?.transitions?.find((x) => (x.from === st.name || (x.from === ANY_STATE && (x.to !== st.name || x.toSelf))) && transitionReady(x, s.values, s.n, s.prev)) : undefined;
      if (tr && this.stateOf(lr.anim, tr.to)) {
        for (const c of tr.conditions ?? []) if (ctrl!.parameters?.find((x) => x.name === c.param)?.type === "trigger") s.values.set(c.param, false);
        const from = st.name;
        this.playLayer(p, lr.index, tr.to, tr.duration ?? 0, s.speed);
        this.onState?.(p, from, tr.to, lr.index);
        continue;
      }
      let fw = 1;
      if (s.fade) { s.fade.t += step; fw = Math.min(1, s.fade.t / s.fade.d); }
      if (lr.fadeIn !== undefined) lr.fadeIn = fw;
      this.layerPose(p, lr, lr.fadeIn !== undefined ? 1 : fw);
      if (s.fade && fw >= 1) { s.fade = null; lr.from = null; lr.fadeIn = undefined; }
    }
  }

  // ---- layers (Unity's Animator layers past the Base Layer)
  /** the object's parameters' values: one set for all its layers */
  private valuesOf(path: string, anim: NodeAnim) {
    let v = this.shared.get(path);
    if (!v) { v = new Map((anim.ctrl?.parameters ?? []).map((x) => [x.name, x.type === "trigger" ? false : x.value ?? (x.type === "bool" ? false : 0)] as const)); this.shared.set(path, v); }
    return v;
  }
  private layersOf(path: string): LayerRun[] {
    const had = this.layerRuns.get(path); if (had) return had;
    const a = this.animOf(path), c = a?.ctrl, ls: LayerRun[] = [];
    (c?.layers ?? []).forEach((def, i) => ls.push({ def, index: i + 1, anim: { clips: a!.clips, models: a!.models, ctrl: layerController(c!, i + 1) }, weight: def.weight ?? 1, run: null, mask: this.maskOf(path, def.mask), out: new Map(), from: null }));
    this.layerRuns.set(path, ls);
    return ls;
  }
  /** a layer by its index (0: the Base Layer) or name; -1 when the object has none of that */
  layerIndex(path: string, layer: number | string): number {
    const ls = this.animOf(path) ? this.layersOf(path) : [];
    if (typeof layer === "number") return layer >= 0 && layer <= ls.length ? layer : -1;
    if (layer === "Base Layer") return 0;
    const i = ls.findIndex((l) => l.def.name === layer);
    return i < 0 ? -1 : i + 1;
  }
  /** the object's layers' names, the Base Layer first (its controller's, then the ones the code added) */
  layerNames(path: string): string[] { return ["Base Layer", ...(this.animOf(path) ? this.layersOf(path) : []).map((l) => l.def.name)]; }
  /** Animancer's way: a layer made by the code on any object (its controller's come first), Override unless said, weight 1
   * unless said, its mask as a controller's (`include`: node paths under the object, "x/**" with what is under it); a
   * layer of that name already there is the one returned. Its index (play on it with `{ layer }`), or -1 (no clips) */
  addLayer(path: string, o: { name: string; weight?: number; blending?: LayerBlending; mask?: AvatarMask }): number {
    const a = this.animOf(path); if (!a) { console.warn(`[keyclips] ${path}: no clips to play on a layer`); return -1; }
    const ls = this.layersOf(path), had = ls.findIndex((l) => l.def.name === o.name);
    if (had >= 0) return had + 1;
    ls.push({ def: { name: o.name, blending: o.blending ?? "override", states: [] }, index: ls.length + 1, anim: { clips: a.clips, models: a.models, ctrl: { states: [], parameters: a.ctrl?.parameters } },
      weight: Math.min(1, Math.max(0, o.weight ?? 1)), run: null, mask: this.maskOf(path, o.mask), out: new Map(), from: null });
    return ls.length;
  }
  /** a layer's mask set by the code (null: every node); the controller's file is not changed */
  setLayerMask(path: string, layer: number | string, mask: AvatarMask | null): boolean {
    const L = this.layerIndex(path, layer), lr = L > 0 ? this.layersOf(path)[L - 1] : null;
    if (!lr) { console.warn(`[keyclips] ${path}: no layer ${layer} to mask (the Base Layer takes no mask)`); return false; }
    lr.mask = this.maskOf(path, mask ?? undefined);
    return true;
  }
  /** Unity's SetLayerWeight (0…1; the Base Layer is always 1); false when the object has no such layer */
  setLayerWeight(path: string, layer: number | string, w: number): boolean {
    const L = this.layerIndex(path, layer), lr = L > 0 ? this.layersOf(path)[L - 1] : null;
    if (!lr) { if (L !== 0) console.warn(`[keyclips] ${path}: no layer ${layer}`); return false; }
    lr.weight = Math.min(1, Math.max(0, Number(w) || 0));
    return true;
  }
  getLayerWeight(path: string, layer: number | string): number { const L = this.layerIndex(path, layer); return L === 0 ? 1 : L > 0 ? this.layersOf(path)[L - 1]?.weight ?? 0 : 0; }
  /** a layer's state and normalized time (0: the Base Layer's, as `state`) */
  layerState(path: string, layer: number | string): { name: string; normalized: number; weight: number } | null {
    const L = this.layerIndex(path, layer); if (L === 0) { const s = this.state(path); return s ? { name: s.name, normalized: s.normalized, weight: 1 } : null; }
    const lr = L > 0 ? this.layerRuns.get(path)?.[L - 1] : undefined;
    return lr?.run ? { name: lr.run.st.name, normalized: lr.run.n, weight: lr.weight } : null;
  }
  private maskOf(root: string, m?: AvatarMask): MaskTest | null {
    if (!m) return null;
    const exact = new Set<string>(), under: string[] = [];
    for (const e of m.include) { if (e.endsWith("/**")) under.push(trackTarget(root, e.slice(0, -3))); else if (e) exact.add(trackTarget(root, e)); }
    let nodes: Set<TransformNode> | null = null; // made at the first test: the characters' bones are placed by then
    return {
      has: (abs) => exact.has(abs) || under.some((u) => abs === u || abs.startsWith(u + "/")),
      hasNode: (t) => {
        if (!nodes) {
          nodes = new Set();
          for (const e of exact) { const n = this.node(e); if (n) nodes.add(n); }
          for (const u of under) { const n = this.node(u); if (n) { nodes.add(n); for (const d of n.getDescendants(false)) nodes.add(d as TransformNode); } }
        }
        return nodes.has(t);
      },
    };
  }
  private playLayer(path: string, L: number, name: string, fade = 0, speed = 1): ClipState | null {
    const lr = this.layersOf(path)[L - 1], anim = this.animOf(path);
    const st = lr && anim ? this.stateOf(lr.anim, name) : null;
    if (!lr || !anim || !st) { console.warn(`[keyclips] ${path}: no state ${name} on layer ${L}`); return null; }
    const was = lr.run;
    const run: Running = { anim: lr.anim, st, n: 0, prev: -Infinity, speed, values: this.valuesOf(path, anim), fade: null, fromName: was?.st.name };
    if (fade > 0 && was) { lr.from = this.snapshotParts(lr.out); run.fade = { from: new Map(), t: 0, d: fade, out: [], release: [], interruptible: false }; lr.fadeIn = undefined; }
    else if (fade > 0) { lr.from = null; run.fade = { from: new Map(), t: 0, d: fade, out: [], release: [], interruptible: false }; lr.fadeIn = 0; } // nothing to fade from: the layer fades in
    else { lr.from = null; lr.fadeIn = undefined; }
    lr.run = run;
    this.layerPose(path, lr, run.fade ? 0 : 1);
    return this.handle(run, () => lr.run === run);
  }
  // ---- a layer's frame without new objects (a phone's garbage collector against the 30 fps floor, D-069): each node's
  // numbers kept from frame to frame, a clip's tracks resolved once, a glb clip's linear keys read in place
  private frameNo = 0;
  private nodeState = new Map<TransformNode, { w: TRSNow; o: TRSNow; c: TRSNow; written: boolean; f: number }>();
  private touched: TransformNode[] = [];
  private q1 = new Quaternion(); private q2 = new Quaternion(); private q3 = new Quaternion(); private q4 = new Quaternion(); private q5 = new Quaternion();
  private v1 = new Vector3();
  /** a key clip's tracks under an object: each track's path and node, its quaternion turns by node (their key times
   * merged), and which of them a mask keeps */
  private resolved = new Map<KeyClip, Map<string, Resolved>>();
  private resolve(clip: KeyClip, root: string): Resolved {
    let byRoot = this.resolved.get(clip); if (!byRoot) { byRoot = new Map(); this.resolved.set(clip, byRoot); }
    const had = byRoot.get(root); if (had) return had;
    const quat = clip.rotation === "quaternion", tracks = clip.tracks.filter((t) => t.keys.length);
    const turns: Resolved["turns"] = [];
    if (quat) {
      const byNode = new Map<string, KeyTrack[]>();
      for (const t of tracks) if (t.prop === "rot") byNode.set(t.path, [...(byNode.get(t.path) ?? []), t]);
      for (const [rel, ts] of byNode) {
        const axes = ([0, 1, 2] as const).map((ax) => ts.find((t) => (t.axis ?? 0) === ax));
        if (axes.some((t) => !t)) continue;
        const path = trackTarget(root, rel);
        turns.push({ path, n: this.node(path), axes: axes as KeyTrack[], times: [...new Set(axes.flatMap((t) => t!.keys.map((k) => k[0])))].sort((a, b) => a - b) });
      }
    }
    const inTurns = new Set(turns.flatMap((x) => x.axes));
    const list = tracks.filter((t) => !inTurns.has(t)).map((t) => { const path = trackTarget(root, t.path); return { t, path, n: this.node(path) }; });
    const r: Resolved = { list, turns, keep: new Map() };
    byRoot.set(root, r);
    return r;
  }
  private keepOf(r: Resolved, mask: MaskTest | null): { list: boolean[]; turns: boolean[] } {
    let k = r.keep.get(mask);
    if (!k) { k = { list: r.list.map((x) => !mask || mask.has(x.path)), turns: r.turns.map((x) => !mask || mask.has(x.path)) }; r.keep.set(mask, k); }
    return k;
  }
  /** a glb animation's value at a frame read from its keys in place (linear or step keys, no easing); false: not such an
   * animation (cubic tangents, easing): Babylon's evaluate reads it */
  private linearOk = new WeakMap<object, boolean>();
  private sampleKeys(a: AnimationGroup["targetedAnimations"][number]["animation"], frame: number, p: LayerPart): boolean {
    let ok = this.linearOk.get(a);
    if (ok === undefined) { ok = !a.getEasingFunction() && a.getKeys().every((k) => k.inTangent === undefined && k.outTangent === undefined); this.linearOk.set(a, ok); }
    if (!ok) return false;
    const keys = a.getKeys(), n = keys.length; if (!n) return false;
    let i = 0, j = n - 1;
    if (frame <= keys[0].frame) j = 0; else if (frame >= keys[n - 1].frame) i = j = n - 1;
    else { while (j - i > 1) { const m = (i + j) >> 1; if (keys[m].frame <= frame) i = m; else j = m; } }
    const k0 = keys[i], k1 = keys[j], step = k0.interpolation === 1, sf = i === j || step ? 0 : (frame - k0.frame) / Math.max(1e-9, k1.frame - k0.frame);
    const prop = a.targetProperty;
    if (prop === "rotationQuaternion") { const q = (p._q ??= new Quaternion()); Quaternion.SlerpToRef(k0.value as Quaternion, k1.value as Quaternion, sf, q); p.rot = q; }
    else { const v0 = k0.value as Vector3, v1 = k1.value as Vector3, arr = this.axes3(p, prop === "position" ? "pos" : "scl");
      arr[0] = v0.x + (v1.x - v0.x) * sf; arr[1] = v0.y + (v1.y - v0.y) * sf; arr[2] = v0.z + (v1.z - v0.z) * sf; }
    return true;
  }
  /** a part's per-axis numbers for this frame (its own array, emptied the first time this frame) */
  private axes3(p: LayerPart, key: "pos" | "scl" | "rotE"): (number | undefined)[] {
    const own = key === "pos" ? (p._pos ??= [undefined, undefined, undefined]) : key === "scl" ? (p._scl ??= [undefined, undefined, undefined]) : (p._rotE ??= [undefined, undefined, undefined]);
    if (p[key] !== own) { own[0] = own[1] = own[2] = undefined; p[key] = own; }
    return own;
  }
  /** one motion's values on the nodes its layer's mask keeps, at its local time, into `into` (its parts used again: a
   * part this motion no longer keys leaves it) */
  private motionParts(root: string, m: Motion, local: number, mask: MaskTest | null, into = new Map<TransformNode, LayerPart>()): Map<TransformNode, LayerPart> {
    const f = ++this.frameNo;
    const part = (n: TransformNode) => {
      let x = into.get(n); if (!x) { x = { node: n, k: 1 }; into.set(n, x); }
      if (x._f !== f) { x._f = f; x.k = 1; x.pos = x.scl = x.rotE = undefined; x.rot = undefined; x.active = undefined; x.look = undefined; x.ref = undefined; }
      return x;
    };
    if (m.key) {
      const r = this.resolve(m.key, root), keep = this.keepOf(r, mask);
      for (let i = 0; i < r.list.length; i++) {
        const e = r.list[i]; if (!keep.list[i] || !e.n) continue;
        const t = e.t, ax = (t.axis ?? 0) as 0 | 1 | 2, v = sampleTrack(t, local), p = part(e.n);
        if (isLookProp(t.prop)) (p.look ??= []).push({ path: e.path, prop: t.prop, axis: ax, v });
        else if (t.prop === "active") p.active = v;
        else if (t.prop === "rot") this.axes3(p, "rotE")[ax] = v;
        else this.axes3(p, t.prop)[ax] = v;
      }
      // a quaternion clip's turns: a slerp between the turns at the key times around the time (as sampleClip's)
      for (let i = 0; i < r.turns.length; i++) {
        const e = r.turns[i]; if (!keep.turns[i] || !e.n) continue;
        const ts = e.times; let a = 0; while (a < ts.length - 1 && ts[a + 1] <= local) a++;
        const t0 = ts[a], t1 = ts[Math.min(a + 1, ts.length - 1)], sf = t1 > t0 ? Math.min(1, Math.max(0, (local - t0) / (t1 - t0))) : 0;
        Quaternion.FromEulerAnglesToRef(sampleTrack(e.axes[0], t0) * d2r, sampleTrack(e.axes[1], t0) * d2r, sampleTrack(e.axes[2], t0) * d2r, this.q1);
        Quaternion.FromEulerAnglesToRef(sampleTrack(e.axes[0], t1) * d2r, sampleTrack(e.axes[1], t1) * d2r, sampleTrack(e.axes[2], t1) * d2r, this.q2);
        const p = part(e.n), q = (p._q ??= new Quaternion()); Quaternion.SlerpToRef(this.q1, this.q2, sf, q); p.rot = q;
      }
      // a node keyed on all three axes of an Euler turn: its quaternion
      for (const p of into.values()) {
        if (p._f !== f || !p.rotE || p.rot) continue;
        const e = p.rotE; if (e[0] === undefined || e[1] === undefined || e[2] === undefined) continue;
        const q = (p._q ??= new Quaternion()); Quaternion.FromEulerAnglesToRef(e[0] * d2r, e[1] * d2r, e[2] * d2r, q); p.rot = q; p.rotE = undefined;
      }
    } else {
      const g = m.group, frame = g.from + local * fpsOf(g);
      for (const ta of g.targetedAnimations) {
        const n = ta.target as TransformNode; if (!n || (mask && !mask.hasNode(n))) continue;
        const prop = ta.animation.targetProperty;
        if (prop !== "rotationQuaternion" && prop !== "position" && prop !== "scaling") continue;
        const p = part(n);
        if (this.sampleKeys(ta.animation, frame, p)) continue;
        const v = ta.animation.evaluate(frame);
        if (prop === "rotationQuaternion") { const q = (p._q ??= new Quaternion()); q.copyFrom(v as Quaternion); p.rot = q; }
        else { const arr = this.axes3(p, prop === "position" ? "pos" : "scl"); arr[0] = (v as Vector3).x; arr[1] = (v as Vector3).y; arr[2] = (v as Vector3).z; }
      }
    }
    for (const [n, x] of into) if (x._f !== f) into.delete(n);
    return into;
  }
  /** a layer's values held as they are now (a cross-fade starts from them while the parts are used again) */
  private snapshotParts(m: Map<TransformNode, LayerPart>): Map<TransformNode, LayerPart> {
    const out = new Map<TransformNode, LayerPart>();
    for (const [n, x] of m) out.set(n, { node: n, k: x.k, pos: x.pos && [...x.pos], scl: x.scl && [...x.scl], rot: x.rot?.clone(), rotE: x.rotE && [...x.rotE], active: x.active, look: x.look && [...x.look], ref: x.ref && this.snapshotParts(new Map([[n, x.ref]])).get(n) });
    return out;
  }
  /** the layer's values this frame: its state's motions (a Blend Tree's mixed by their weights; Additive: each with its
   * first frame), mixed from where a cross-fade started by `fw`; one motion and no cross-fade (the usual frame): into the
   * layer's own parts, used again */
  private layerPose(root: string, lr: LayerRun, fw: number) {
    const s = lr.run!, ws = this.weights(s.st, s.values), add = lr.def.blending === "additive";
    const live = s.st.motions.filter((_, i) => ws[i] > 0);
    if (live.length === 1 && !(lr.from && fw < 1)) {
      const m = live[0], now = this.motionParts(root, m, this.local(s, m), lr.mask, lr.pool ??= new Map());
      if (add) { const ref = this.motionParts(root, m, 0, lr.mask, lr.refPool ??= new Map()); for (const [n, x] of now) x.ref = ref.get(n); }
      lr.out = now;
      return;
    }
    let acc: Map<TransformNode, LayerPart> | null = null, sum = 0;
    s.st.motions.forEach((m, i) => {
      const wi = ws[i]; if (wi <= 0) return;
      const now = this.motionParts(root, m, this.local(s, m), lr.mask);
      if (add) { const ref = this.motionParts(root, m, 0, lr.mask); for (const [n, x] of now) x.ref = ref.get(n); }
      acc = acc ? mixParts(acc, now, wi / (sum + wi)) : now; sum += wi;
    });
    const now = acc ?? new Map<TransformNode, LayerPart>();
    lr.out = lr.from && fw < 1 ? mixParts(lr.from, now, fw) : now;
  }
  /** a node's values before this frame's layers (its own from before the layers when no layer below moved it since),
   * kept in its state: the layers are laid over `c` */
  private baseOf(n: TransformNode, f: number) {
    let st = this.nodeState.get(n);
    if (!st) { const t = (): TRSNow => ({ p: new Vector3(), r: new Quaternion(), s: new Vector3() }); st = { w: t(), o: t(), c: t(), written: false, f: -1 }; this.nodeState.set(n, st); }
    if (st.f === f) return st.c;
    st.f = f; this.touched.push(n);
    const r = n.rotationQuaternion ?? Quaternion.FromEulerVectorToRef(n.rotation, this.q5);
    const still = st.written && n.position.equals(st.w.p) && r.equals(st.w.r) && n.scaling.equals(st.w.s);
    if (!still) { st.o.p.copyFrom(n.position); st.o.r.copyFrom(r); st.o.s.copyFrom(n.scaling); }
    st.c.p.copyFrom(st.o.p); st.c.r.copyFrom(st.o.r); st.c.s.copyFrom(st.o.s);
    return st.c;
  }
  /** after the scene's animations (the model clips' blending): each object's layers laid over what is on its nodes, in
   * their order, on the nodes their masks keep: Override by the layer's weight toward its values, Additive by its moves
   * from its clips' first frames. `attach` calls it each frame */
  lateUpdate() {
    for (const [, ls] of this.layerRuns) {
      if (!ls.some((lr) => lr.run && lr.weight > 0)) continue;
      const f = ++this.frameNo, touched = this.touched; touched.length = 0;
      for (const lr of ls) {
        const w = lr.weight * (lr.fadeIn ?? 1); if (!lr.run || w <= 0) continue;
        const add = lr.def.blending === "additive";
        for (const x of lr.out.values()) {
          const k = w * x.k; if (k <= 0) continue;
          const n = x.node, c = this.baseOf(n, f), ref = x.ref;
          if (x.pos) axesInto(c.p, x.pos, ref?.pos, k, add);
          if (x.scl) axesInto(c.s, x.scl, ref?.scl, k, add);
          let q = x.rot;
          if (!q && x.rotE) { c.r.toEulerAnglesToRef(this.v1); Quaternion.FromEulerAnglesToRef((x.rotE[0] ?? this.v1.x / d2r) * d2r, (x.rotE[1] ?? this.v1.y / d2r) * d2r, (x.rotE[2] ?? this.v1.z / d2r) * d2r, this.q1); q = this.q1; }
          if (q) {
            if (add) {
              let r0 = ref?.rot;
              if (!r0 && ref?.rotE) { c.r.toEulerAnglesToRef(this.v1); Quaternion.FromEulerAnglesToRef((ref.rotE[0] ?? this.v1.x / d2r) * d2r, (ref.rotE[1] ?? this.v1.y / d2r) * d2r, (ref.rotE[2] ?? this.v1.z / d2r) * d2r, this.q2); r0 = this.q2; }
              this.q3.copyFrom(r0 ?? q).invertInPlace(); this.q3.multiplyToRef(q, this.q4); Quaternion.SlerpToRef(IDENTITY, this.q4, k, this.q3); c.r.multiplyToRef(this.q3, this.q4); c.r.copyFrom(this.q4);
            } else { Quaternion.SlerpToRef(c.r, q, k, this.q4); c.r.copyFrom(this.q4); }
          }
          if (x.active !== undefined && k >= 0.5) n.setEnabled(x.active >= 0.5);
          if (x.look) for (const l of x.look) { const t = this.look?.(l.path); const v0 = t?.get(l.prop, l.axis); if (t && v0 !== undefined) t.set(l.prop, l.axis, l.prop === "visible" ? (k >= 0.5 ? l.v : v0) : v0 + (l.v - v0) * k); }
        }
      }
      for (const n of touched) {
        const st = this.nodeState.get(n)!;
        n.position.copyFrom(st.c.p); n.scaling.copyFrom(st.c.s);
        if (n.rotationQuaternion) n.rotationQuaternion.copyFrom(st.c.r); else n.rotationQuaternion = st.c.r.clone();
        st.w.p.copyFrom(st.c.p); st.w.r.copyFrom(st.c.r); st.w.s.copyFrom(st.c.s); st.written = true;
      }
    }
  }
  /** lateUpdate after each frame's animations of the scene; the returned call stops it */
  attach(scene: Scene): () => void {
    const o = scene.onAfterAnimationsObservable.add(() => this.lateUpdate());
    return () => scene.onAfterAnimationsObservable.remove(o);
  }
}
