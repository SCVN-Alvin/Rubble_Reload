// Kit (VID, D-200). Shots and event keys (assets/shots.json): the creative briefs' cheat-key table as data. The person's
// AI writes it (Q3: nothing is built to make shots; the editor's camera tools stay for fine-tuning), the person shooting
// presses the keys (or the Studio's on-screen key strip) while playing, and a take replays the same presses.
//   shot "move":  an effects.json camera move by name (look at a node, hold, come back: the kit's CameraShot)
//   shot "hold":  the camera eases onto a layout node, with its own zoom per size, and stays until another shot or reset
//   shot "reset": back to the game's own follow
//   event:        callbacks the game subscribed to (`started.shots?.onEvent("gemBurst", () => …)`) and/or an
//                 effects.json burst fired at a node
// In builds that carry the video tools only (build/vite.mjs __PK_QUALITY__: the dev server, video builds).
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";

export type Aspect = "portrait" | "square" | "landscape";
type PerAspect = number | Partial<Record<Aspect, number>>;
export interface ShotDef { key: string; name: string; kind: "move" | "hold" | "reset"; move?: string; target?: string; zoom?: PerAspect; ease?: number }
export interface EventDef { key: string; name: string; signal?: string; effect?: string; at?: string }
export interface ShotsFile { shots?: ShotDef[]; events?: EventDef[] }
export interface ShotsDeps {
  move(name: string): boolean;
  fire(name: string, at?: Vector3): void;
  node(path: string): TransformNode | undefined;
  aspect(): Aspect;
}

export const aspectOf = (w: number, h: number): Aspect => (Math.abs(w / h - 1) < 0.12 ? "square" : w > h ? "landscape" : "portrait");
export const perAspect = (v: PerAspect | undefined, a: Aspect, d = 0) => (typeof v === "number" ? v : v ? v[a] ?? v.portrait ?? d : d);
/** a key as the file names it: one character as typed ("1", "g" for G), else the KeyboardEvent key ("Space" for " ") */
export const keyName = (e: { key: string }) => (e.key === " " ? "Space" : e.key.length === 1 ? e.key.toLowerCase() : e.key);

export class Shots {
  private held: { node: TransformNode; zoom: number; ease: number } | null = null;
  private w = 0;
  private ease = 0.6;
  private subs = new Map<string, (() => void)[]>();
  /** what was pressed, in order (the play-test's console and tests): the last 50 */
  readonly pressed: string[] = [];
  constructor(private file: ShotsFile, private deps: ShotsDeps) {}

  /** the shot and event keys, for the Studio's key strip */
  keys(): { key: string; name: string; kind: string }[] {
    return [...(this.file.shots ?? []).map((s) => ({ key: s.key, name: s.name, kind: s.kind })), ...(this.file.events ?? []).map((e) => ({ key: e.key, name: e.name, kind: "event" }))];
  }
  onEvent(name: string, fn: () => void) { this.subs.set(name, [...(this.subs.get(name) ?? []), fn]); }

  /** a key pressed: true when it is one of the file's */
  press(key: string): boolean {
    const k = key.toLowerCase();
    const shot = (this.file.shots ?? []).find((s) => s.key.toLowerCase() === k);
    if (shot) {
      this.pressed.push(shot.name); if (this.pressed.length > 50) this.pressed.shift();
      if (shot.kind === "reset") { this.held = null; this.ease = shot.ease ?? 0.6; return true; }
      if (shot.kind === "move" && shot.move) { this.deps.move(shot.move); return true; }
      const node = shot.target ? this.deps.node(shot.target) : undefined;
      if (node) { this.held = { node, zoom: perAspect(shot.zoom, this.deps.aspect()), ease: shot.ease ?? 0.6 }; this.ease = this.held.ease; }
      return true;
    }
    const ev = (this.file.events ?? []).find((e) => e.key.toLowerCase() === k);
    if (!ev) return false;
    this.pressed.push(ev.name); if (this.pressed.length > 50) this.pressed.shift();
    for (const fn of this.subs.get(ev.signal ?? ev.name) ?? []) { try { fn(); } catch (e) { console.error(`[shots] ${ev.name}`, e); } }
    if (ev.effect) this.deps.fire(ev.effect, ev.at ? this.deps.node(ev.at)?.getAbsolutePosition() : undefined);
    return true;
  }

  /** the held shot's look this frame, blended in and out over its ease (s): { at, w, zoom } or null */
  focus(dt: number): { at: Vector3; w: number; zoom: number } | null {
    const want = this.held ? 1 : 0, rate = dt / Math.max(0.01, this.ease);
    this.w = want > this.w ? Math.min(1, this.w + rate) : Math.max(0, this.w - rate);
    if (this.w <= 0) { this.last = null; return null; }
    if (this.held) this.last = { at: this.held.node.getAbsolutePosition().clone(), zoom: this.held.zoom };
    if (!this.last) return null;
    const s = this.w * this.w * (3 - 2 * this.w); // smoothstep
    return { at: this.last.at, w: s, zoom: this.last.zoom };
  }
  private last: { at: Vector3; zoom: number } | null = null;

  /** listens to the page's keys (ignored while typing in a field) */
  listen(win: Window = window) {
    win.addEventListener("keydown", (e) => {
      const t = e.target as HTMLElement | null;
      if (e.repeat || (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable))) return;
      if (this.press(keyName(e))) e.preventDefault();
    });
    return this;
  }
}
