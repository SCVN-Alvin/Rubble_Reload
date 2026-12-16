// Kit. Unity's Timeline for a playable: a sequence made in the edit mode's Timeline window, kept as
// assets/animations/<name>.timeline (beside the clips and controllers, read with them: scene/keyclips.ts readAnimations).
// Its tracks, each a list of items at times (seconds from the timeline's start):
// - animation: an object plays a clip (of its Animator, its model's, the project's) at `t`, cross-faded `fade` s, at `speed`,
//   on a layer when `layer` names one (KeyClips.play, Animancer's way);
// - activation: the object is active during each item (`t` to `t + d`) and inactive between them, while the timeline plays
//   (afterwards it stays as it was left: Unity's Leave As Is);
// - audio: an object's Audio Source plays at `t` (stopped at `t + d` when the item has a length);
// - camera: a camera move of effects.json starts at `t`;
// - effect: an FX object plays from its start at `t` (Unity's Play; stopped at `t + d` when the item has a length);
// - signal: the game's `onSignal(timeline, name, arg)` is called at `t` (Unity's Signal: the end card, the CTA, a tutorial
//   hand shown).
// A timeline plays by its name (`Started.timelines.play("Intro")`); Play On Awake starts it with the game; at its end it
// stops (`wrap` "none", the default), holds its last frame ("hold") or plays again ("loop"). Plain TypeScript, no Babylon
// Animation: each update fires the items its time passed.
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";

export type TrackKind = "animation" | "activation" | "audio" | "camera" | "effect" | "signal";
export const TRACK_KINDS: TrackKind[] = ["animation", "activation", "audio", "camera", "effect", "signal"];
/** an item of a track: its start `t` and length `d` (seconds), and what it plays (by track kind: `clip` with `fade`,
 * `speed`, `layer`; an audio or effect item's `object`; a camera item's `move`; a signal's `name` and `arg`) */
export interface TimelineItem { t: number; d?: number; clip?: string; fade?: number; speed?: number; layer?: string; object?: string; move?: string; name?: string; arg?: string }
/** a track: its kind, the object it drives (animation, activation), muted (skipped), its items */
export interface TimelineTrack { kind: TrackKind; object?: string; muted?: true; items: TimelineItem[] }
export interface TimelineDef { duration: number; playOnAwake?: true; wrap?: "none" | "hold" | "loop"; tracks: TimelineTrack[] }

export const isTimeline = (v: unknown): v is TimelineDef => !!v && typeof v === "object" && Array.isArray((v as TimelineDef).tracks);
/** how long it plays: its duration, or its last item's end when that is later */
export const timelineLength = (tl: TimelineDef) => Math.max(tl.duration || 0, ...tl.tracks.flatMap((k) => k.items.map((i) => i.t + (i.d ?? 0))), 0);
/** an activation track's object is active at time `t`: inside one of its items */
export const activeAt = (k: TimelineTrack, t: number) => k.items.some((i) => t >= i.t && t < i.t + (i.d ?? 0));

/** what a timeline drives: the clips' player, the effects (FX objects, camera moves), the Audio Sources, the nodes */
export interface TimelineDeps {
  keyClips?: { play(path: string, name: string, opts: { fade?: number; speed?: number; restart?: boolean; layer?: string }): unknown } | null;
  effects?: { fire(name: string): void; stop(name: string): void; move(name: string): boolean } | null;
  sounds?: { play(pathOrName: string): boolean; stop(pathOrName: string): boolean } | null;
  node(path: string): TransformNode | undefined;
}

interface Run { def: TimelineDef; t: number; paused: boolean; speed: number }

export class Timelines {
  /** a signal item passed: the timeline's name, the signal's name and text */
  onSignal?: (timeline: string, name: string, arg: string | undefined) => void;
  /** a timeline reached its end (each loop's end for a looping one) */
  onEnd?: (timeline: string) => void;
  /** more listeners beside the game's own hooks (the gameplay components' When → Do lists) */
  readonly listeners: { signal: ((timeline: string, name: string, arg: string | undefined) => void)[]; end: ((timeline: string) => void)[] } = { signal: [], end: [] };
  private ended(name: string) { this.onEnd?.(name); for (const f of this.listeners.end) f(name); }
  private runs = new Map<string, Run>();
  constructor(private lib: Record<string, TimelineDef>, private deps: TimelineDeps) {}

  names() { return Object.keys(this.lib); }
  /** play it from `from` s (0: its start; the items at `from` fire; `quiet`: animation and activation only); false when
   * there is none of that name */
  play(name: string, o: { from?: number; speed?: number; quiet?: boolean } = {}): boolean {
    const def = this.lib[name]; if (!def) { console.warn(`[timeline] no timeline ${name}`); return false; }
    const from = Math.max(0, o.from ?? 0), run: Run = { def, t: from, paused: false, speed: o.speed ?? 1 };
    this.runs.set(name, run);
    this.fire(name, run, from - 1e-6, from, !!o.quiet); // what starts at its first time
    this.activate(run);
    return true;
  }
  stop(name: string) { this.runs.delete(name); }
  stopAll() { this.runs.clear(); }
  pause(name: string, paused = true) { const r = this.runs.get(name); if (r) r.paused = paused; }
  isPlaying(name: string) { const r = this.runs.get(name); return !!r && !r.paused; }
  /** its time now (seconds), or -1 when it does not play */
  time(name: string) { return this.runs.get(name)?.t ?? -1; }
  /** every Play On Awake timeline from its start */
  awake() { for (const [n, d] of Object.entries(this.lib)) if (d.playOnAwake) this.play(n); }

  /** each timeline's time on by `dt`: the items it passed fire (`quiet`: animation and activation only, the edit mode's
   * scrub), activation tracks set, its end stops, holds or loops it */
  update(dt: number, quiet = false) {
    for (const [name, r] of [...this.runs]) {
      if (r.paused) continue;
      const len = timelineLength(r.def), wrap = r.def.wrap ?? "none";
      let from = r.t, to = r.t + dt * r.speed;
      if (to >= len && len > 0) {
        this.fire(name, r, from, len, quiet);
        if (wrap === "loop") { this.ended(name); to -= len * Math.floor(to / len); from = -1e-6; }
        else { r.t = len; this.activate(r); if (wrap === "none") this.runs.delete(name); else r.paused = true; this.ended(name); continue; }
      }
      this.fire(name, r, from, to, quiet);
      r.t = to;
      this.activate(r);
    }
  }

  /** the items whose start (and, for a stoppable one, end) falls in (from, to] */
  private fire(name: string, r: Run, from: number, to: number, quiet: boolean) {
    const d = this.deps, at = (x: number) => x > from && x <= to;
    for (const k of r.def.tracks) {
      if (k.muted) continue;
      for (const i of k.items) {
        const starts = at(i.t), ends = i.d !== undefined && i.d > 0 && at(i.t + i.d);
        if (!starts && !ends) continue;
        switch (k.kind) {
          case "animation": if (starts && k.object && i.clip) d.keyClips?.play(k.object, i.clip, { fade: i.fade ?? 0, speed: i.speed ?? 1, restart: true, ...(i.layer ? { layer: i.layer } : {}) }); break;
          case "audio": if (!quiet && i.object) { if (starts) d.sounds?.play(i.object); if (ends) d.sounds?.stop(i.object); } break;
          case "camera": if (!quiet && starts && i.move) d.effects?.move(i.move); break;
          case "effect": if (!quiet && i.object) { if (starts) d.effects?.fire(i.object); if (ends) d.effects?.stop(i.object); } break;
          case "signal": if (!quiet && starts && i.name) { this.onSignal?.(name, i.name, i.arg); for (const f of this.listeners.signal) f(name, i.name, i.arg); } break;
          case "activation": break; // set each frame
        }
      }
    }
  }
  private activate(r: Run) {
    for (const k of r.def.tracks) {
      if (k.kind !== "activation" || k.muted || !k.object) continue;
      const n = this.deps.node(k.object), on = activeAt(k, r.t);
      if (n && n.isEnabled(false) !== on) n.setEnabled(on);
    }
  }
}
