// Kit. Unity's Audio Source: a sound on a layout object (`audio` in assets/layout.json), set in the edit mode's Inspector
// (Add Component › Audio Source). Its clip is an mp3 of assets/audio by name; Volume, Pitch (a playback-rate factor, as
// Unity's), Loop and Play On Awake as Unity has them. 2D by default (Unity's Spatial Blend 0, which the studio's
// playables use); with a Spatial Blend above 0 it is Unity's 3D sound, heard from the Audio Listener (the object with an
// Audio Listener component, else the Main Camera, as Unity's default): full within Min Distance, then Logarithmic (Unity's
// default: Min / distance) or Linear down to Max Distance, and panned left or right as it lies to the listener's side (its
// own X axis). In the game: Play On Awake plays when its object is active from the
// start or becomes active later; an object turned off stops its sound (Unity's OnDisable); the code plays and stops any
// source by its object's path or name (`sounds.play("Coin")`). One Audio (fx/audio.ts) holds them all: the ad's
// background pause and the Studio's mute reach them as they reach the game's own sounds.
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Audio, type Clip, type MixerDef } from "./audio";

/** an object's Audio Source as layout.json stores it */
export interface AudioSourceDef {
  /** the mp3's name in assets/audio (no folder, no ".mp3"); "" is Unity's None */
  clip: string;
  /** 0–1 */
  volume: number;
  /** playback rate (Unity's Pitch): 1 as recorded, 2 an octave up and twice as fast */
  pitch: number;
  loop: boolean;
  playOnAwake: boolean;
  /** each play's pitch varied by up to ± this (009's gun: 0.06); 0: as set */
  pitchRandom?: number;
  /** each play within `stepReset` s of the last one `pitchStep` higher, to 2 at most (009's stack and pad trill: 0.05,
   * 0.5 s); 0: none */
  pitchStep?: number; stepReset?: number;
  /** each play waits a random `delayMin`…`delayMax` s (009's fence blows: 0.2…0.8, so a wave of them is not one thud) */
  delayMin?: number; delayMax?: number;
  /** heard only while the object it sits on is on screen (009's counter and money: the shop out of sight is quiet) */
  onScreen?: boolean;
  /** Unity's Output: the Audio Mixer group it plays through (layout render.mixer); none: the Master */
  output?: string;
  /** Unity's 3D Sound Settings: Spatial Blend (0 2D, 1 fully 3D), Min and Max Distance (u), Volume Rolloff */
  spatial?: number; minDistance?: number; maxDistance?: number; rolloff?: "log" | "linear";
}

/** Unity's Volume Rolloff: the share of its volume heard at distance `d` (1 within Min Distance; Logarithmic: Min / d,
 * no quieter past Max Distance; Linear: down to 0 at Max Distance), blended by Spatial Blend with 1 (2D) */
export function spatialGain(def: AudioSourceDef, d: number): number {
  const blend = Math.max(0, Math.min(1, def.spatial ?? 0)); if (blend <= 0) return 1;
  const lo = Math.max(0.01, def.minDistance ?? 1), hi = Math.max(lo + 0.01, def.maxDistance ?? 20);
  const g = d <= lo ? 1 : def.rolloff === "linear" ? Math.max(0, 1 - (d - lo) / (hi - lo)) : lo / Math.min(d, hi);
  return 1 - blend + blend * g;
}

/** Unity's new Audio Source (Play On Awake on, Volume 1, Pitch 1, Loop off) on the clip given */
export const defaultAudioSource = (clip: string): AudioSourceDef => ({ clip, volume: 1, pitch: 1, loop: false, playOnAwake: true });

export const isAudioSource = (v: unknown): v is AudioSourceDef => !!v && typeof v === "object" && typeof (v as AudioSourceDef).clip === "string";

/** the pitch range the Inspector offers (Unity's is −3…3; a playable's sound never plays backwards) */
export const PITCH_RANGE: [number, number] = [0.1, 3];

interface Source { path: string; def: AudioSourceDef; node: TransformNode | undefined; on: boolean; steps?: number; last?: number }

export class AudioSources {
  readonly audio: Audio;
  private list: Source[] = [];
  /** what has started, in order (path), for tests and the play-test's console: the last 50 */
  readonly played: string[] = [];

  /** `nodes`: the objects by path (World.nodes); `urls`: assets/audio by name (the manifest's audioUrls) */
  constructor(sources: { path: string; def: AudioSourceDef }[], nodes: Map<string, TransformNode>, urls: Record<string, string>, mixer: MixerDef | null = null) {
    const clips: Record<string, Clip> = {};
    for (const s of sources) {
      if (!s.def.clip) continue; // None: silent, as Unity's
      const url = urls[s.def.clip];
      if (!url) { console.warn(`[audio] ${s.path}: no ${s.def.clip}.mp3 in assets/audio (or the start call has no urls.audio)`); continue; }
      clips[s.path] = { url, volume: s.def.volume, loop: s.def.loop || undefined, pitch: s.def.pitch, group: s.def.output || undefined, stereo: (s.def.spatial ?? 0) > 0 || undefined };
      this.list.push({ path: s.path, def: s.def, node: nodes.get(s.path), on: false });
    }
    this.audio = new Audio(clips, mixer);
  }

  get size() { return this.list.length; }

  /** the clips loaded (the audio context resumes on the first touch) */
  init() { return this.list.length ? this.audio.init() : Promise.resolve(); }

  /** Unity's Audio Listener (the start call: the object with the component, else the Main Camera): where it is and its
   * right (its X axis); none: everything 2D */
  listenerAt: (() => { pos: Vector3; right: Vector3 } | null) | null = null;
  /** a 3D source's level and pan for a sound at `q` now (1 and 0 for a 2D one) */
  private levelAt(s: Source, q: Vector3 | undefined): { gain: number; pan: number } {
    const blend = Math.max(0, Math.min(1, s.def.spatial ?? 0));
    if (blend <= 0 || !q) return { gain: 1, pan: 0 };
    const l = this.listenerAt?.(); if (!l) return { gain: 1, pan: 0 };
    const dx = q.x - l.pos.x, dy = q.y - l.pos.y, dz = q.z - l.pos.z, d = Math.hypot(dx, dy, dz);
    const side = d > 1e-4 ? (dx * l.right.x + dy * l.right.y + dz * l.right.z) / d : 0;
    return { gain: spatialGain(s.def, d), pan: side * blend };
  }
  /** a 3D source's last level and pan (its loop's are set again only when they move on) */
  private lastLevel = new Map<string, { gain: number; pan: number }>();
  private apply(s: Source, v: { gain: number; pan: number }) {
    const was = this.lastLevel.get(s.path);
    if (was && Math.abs(was.gain - v.gain) < 0.005 && Math.abs(was.pan - v.pan) < 0.01) return;
    this.lastLevel.set(s.path, v); this.audio.setLoopVolume(s.path, v.gain); this.audio.setPan(s.path, v.pan);
  }

  /** every frame: an object that became active plays (Play On Awake), one turned off stops; a 3D loop's level follows
   * the distance */
  update(dt: number) {
    this.audio.update(dt);
    for (const s of this.list) {
      if (s.def.loop && s.def.spatial && s.def.spatial > 0) this.apply(s, this.levelAt(s, s.node?.getAbsolutePosition()));
      const on = s.node ? s.node.isEnabled(true) : true;
      if (on === s.on) continue;
      s.on = on;
      if (on && s.def.playOnAwake) this.start(s);
      else if (!on) this.audio.stop(s.path);
    }
  }

  private find(pathOrName: string): Source | undefined {
    return this.list.find((s) => s.path === pathOrName) ?? this.list.find((s) => s.path.slice(s.path.lastIndexOf("/") + 1) === pathOrName);
  }

  private start(s: Source, at?: Vector3) {
    if (this.audio.muted) return;
    // (a spread: the play waits a moment, so blows landing together are heard one by one)
    const lo = s.def.delayMin ?? 0, hi = Math.max(lo, s.def.delayMax ?? 0);
    if (hi > 0) { setTimeout(() => { if (!this.audio.muted) this.now(s, at); }, (lo + Math.random() * (hi - lo)) * 1000); return; }
    this.now(s, at);
  }
  /** whether a world point is on screen (set by the start call from the game's camera); without it everything is heard */
  onScreenAt: ((q: Vector3) => boolean) | null = null;
  private now(s: Source, at?: Vector3) {
    // ("on screen only": where it happens, which the component gives (one Audio Source serves three counters), else where its object is
    const q = at ?? s.node?.getAbsolutePosition();
    if (s.def.onScreen && q && this.onScreenAt && !this.onScreenAt(q)) return;
    // (its pitch this time: a step up a run of plays, and a random spread)
    let pitch = s.def.pitch ?? 1;
    if (s.def.pitchStep) { const now = performance.now() / 1000; s.steps = s.last !== undefined && now - s.last < (s.def.stepReset ?? 0.5) ? (s.steps ?? 0) + 1 : 0; s.last = now; pitch = Math.min(2, pitch + s.def.pitchStep * s.steps); }
    if (s.def.pitchRandom) pitch *= 1 + (Math.random() * 2 - 1) * s.def.pitchRandom;
    // (a 3D one at its level for where it plays: the component's point, else its object)
    if (s.def.spatial && s.def.spatial > 0) this.apply(s, this.levelAt(s, q));
    if (s.def.loop) this.audio.loop(s.path, true, true); else if (pitch !== (s.def.pitch ?? 1)) this.audio.play(s.path, pitch); else this.audio.play(s.path);
    this.played.push(s.path); if (this.played.length > 50) this.played.shift();
  }

  /** dev / tests: the level a source plays at now (its 3D distance's) */
  levelOf(pathOrName: string): { gain: number; pan: number } | null { const s = this.find(pathOrName); return s ? this.levelAt(s, s.node?.getAbsolutePosition()) : null; }

  /** play the source of that object (its path, or its name when that is unique enough: the first with it); false: none */
  play(pathOrName: string, at?: Vector3): boolean { const s = this.find(pathOrName); if (s) this.start(s, at); return !!s; }

  /** stop it (a loop, or a one-shot still sounding) */
  stop(pathOrName: string): boolean { const s = this.find(pathOrName); if (s) this.audio.stop(s.path); return !!s; }

  /** the end card: every source stops and none plays again (Audio.mute) */
  mute() { this.audio.mute(); }
}
