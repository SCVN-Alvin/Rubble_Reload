// Kit (lifted from v2's fx/audio.ts). Clips on Babylon's audio engine v2: one-shots with the source's throttles and
// pitch ramps, manual loops, no BGM. The context resumes on the first touch. Muting (the end card) silences the
// one-shots only, as Bulldozer Master's AudioManager. The project passes its clip table (key → url, volume, loop).
import { CreateAudioEngineAsync } from "@babylonjs/core/AudioV2/webAudio/webAudioEngine";
import { CreateSoundAsync, type AudioEngineV2 } from "@babylonjs/core/AudioV2/abstractAudio/audioEngineV2";
import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";

/** a clip: its url, volume and whether it is a manual loop; `pitch`: its playback rate (1: as recorded; an Audio Source's) */
export interface Clip { url: string; volume: number; loop?: boolean; pitch?: number;
  /** the mixer group it plays through (an Audio Source's Output); none: the Master */
  group?: string;
  /** panned left and right (a 3D Audio Source's: Audio.setPan) */
  stereo?: boolean }
/** Unity's Audio Mixer as a playable needs it (layout.json render.mixer): the Master level, groups (a volume, a mute) an
 * Audio Source's Output names, and Ducking: `group` lowered to `to` while a sound of `by` plays (eased back after) */
export interface MixerDef { master?: number; groups?: { name: string; volume?: number; mute?: true }[]; duck?: { group: string; by: string; to: number } }
type SfxKey = string;
/** Babylon AudioV2's per-sound instance limit: a ninth copy of a clip stops its oldest (D-036; no shared pool) */
const POOL = 8;
/** Ore_Break's throttle: a break within 0.05 s of the last one is silent */
const BREAK_GAP = 0.05;

/** ItemStacker's pitch-up: +0.05 per add (max 2), at least 0.05 s apart, back to 1 after a 0.5 s gap */
export class PitchRamp {
  private n = 0; private last = -1;
  constructor(private step = 0.05, private reset = 0.5, private gap = 0.05) {}
  /** returns the pitch to play at, or 0 when throttled */
  next(now: number): number {
    if (now - this.last <= this.gap) return 0;
    if (now - this.last >= this.reset) this.n = 0;
    this.last = now;
    return Math.min(2, 1 + this.step * this.n++);
  }
}

export class Audio {
  /** every started Audio: the Studio's preview frame mutes them all (dev only, scene/studioframe.ts) */
  static all = new Set<Audio>();
  /** the Studio's sound button as last pressed, for an Audio whose engine starts after it (REQ-30, Hans, 2026-11-26: a
   * frame told to be silent as it loaded, before its sounds started, played them anyway) */
  static frameMutedAll = false;
  constructor(private clips: Record<SfxKey, Clip>, public mixer: MixerDef | null = null) {}
  /** the duck now: 1 (none) … its level, eased toward its level while the ducking group sounds, back to 1 after */
  private duck = 1; private duckHeld = 0;
  /** a clip's level through the mixer now: its group's volume (0 muted), the duck on its group, the Master */
  private gain(key: SfxKey): number {
    const m = this.mixer; if (!m) return 1;
    const gname = this.clips[key]?.group, g = gname ? m.groups?.find((x) => x.name === gname) : undefined;
    return (m.master ?? 1) * (g ? (g.mute ? 0 : g.volume ?? 1) : 1) * (m.duck && gname === m.duck.group ? this.duck : 1);
  }
  /** the clip's sound at its level: the clip's volume × the code's level for it × the mixer's gain (Babylon's sound
   * gain, over every copy playing; a copy's own gain stays the clip's volume, as before the mixer) */
  private level = new Map<SfxKey, number>();
  private setLevel(key: SfxKey) { const s = this.sounds.get(key); if (s) s.volume = this.clips[key].volume * (this.level.get(key) ?? 1) * this.gain(key); }
  /** a sound of the ducking group started: the ducked group goes down for a moment */
  private ducked(key: SfxKey) { const d = this.mixer?.duck; if (d && this.clips[key]?.group === d.by) this.duckHeld = 0.35; }
  private engine: AudioEngineV2 | null = null;
  private sounds = new Map<SfxKey, StaticSound>();
  private loopsOn = new Set<SfxKey>();
  private lastBreak = -1;
  /** game time in seconds (advanced by update) */
  now = 0;
  /** Mute(true): the pooled one-shots only */
  muted = false;

  async init() {
    try {
      this.engine = await CreateAudioEngineAsync({ resumeOnInteraction: true, disableDefaultUI: true });
      Audio.all.add(this);
      if (this.frameMuted || Audio.frameMutedAll) { this.frameMuted = true; this.engine.volume = 0; }
      await Promise.all(Object.keys(this.clips).map(async (k) => {
        const c = this.clips[k], loop = !!c.loop;
        const s = await CreateSoundAsync(k, c.url, { volume: c.volume, loop, maxInstances: loop ? 1 : POOL, playbackRate: c.pitch ?? 1, ...(c.stereo ? { stereoEnabled: true } : {}) }, this.engine!);
        this.sounds.set(k, s);
      }));
      // a loop requested before the clips were ready
      for (const k of this.loopsOn) { this.setLevel(k); this.sounds.get(k)?.play({ loop: true, volume: this.clips[k].volume }); }
    } catch (e) { console.warn("[audio] unavailable", e); }
  }

  update(dt: number) {
    this.now += dt;
    // Ducking: down fast (0.08 s) while held, back slowly (0.4 s); the loops playing take their level each frame
    const d = this.mixer?.duck; if (!d) return;
    this.duckHeld = Math.max(0, this.duckHeld - dt);
    const goal = this.duckHeld > 0 ? Math.min(1, Math.max(0, d.to)) : 1, was = this.duck;
    this.duck += (goal - this.duck) * (1 - Math.exp(-dt / (goal < this.duck ? 0.08 : 0.4)));
    if (Math.abs(this.duck - was) > 1e-4) for (const k of this.loopsOn) this.setLevel(k);
  }
  /** the mixer changed (the editor's play-test reloads; the code may set one): the loops playing take their level */
  setMixer(m: MixerDef | null) { this.mixer = m; for (const k of this.sounds.keys()) this.setLevel(k); }

  private frameMuted = false;
  /** silent or back, loops included (the Studio's sound button) */
  setMuted(muted: boolean) { this.frameMuted = muted; if (this.engine) this.engine.volume = muted ? 0 : 1; }

  /** the ad went to the background (or came back): the whole engine pauses, loops included */
  setPaused(paused: boolean) {
    if (!this.engine) return;
    (paused ? this.engine.pauseAsync() : this.engine.resumeAsync()).catch(() => { /* a context the browser holds suspended */ });
  }

  /** a one-shot at its own pitch (Babylon limits each clip to POOL instances); `unmuted` is for a sound with its own
   * source that the end-of-game mute does not reach (the end card's) */
  play(key: SfxKey, pitch = this.clips[key]?.pitch ?? 1, unmuted = false) {
    if (this.muted && !unmuted) return;
    const s = this.sounds.get(key);
    if (!s) return;
    this.setLevel(key); s.play({ volume: this.clips[key].volume }); this.ducked(key);
    const inst = (s as unknown as { _getNewestInstance(): { playbackRate: number } | null })._getNewestInstance();
    if (inst) inst.playbackRate = pitch;
  }

  /** Ore_Break: silent unless 0.05 s passed since the last break (every break moves the mark, played or not) */
  breakSound(key: SfxKey) { const quiet = this.now - this.lastBreak <= BREAK_GAP; this.lastBreak = this.now; if (!quiet) this.play(key); }

  /** start or stop a manual loop channel */
  loop(key: SfxKey, on: boolean, restart = false) {
    const s = this.sounds.get(key);
    if (on && this.muted) return;
    if (on && (!this.loopsOn.has(key) || restart)) { this.loopsOn.add(key); if (s) { s.stop(); this.setLevel(key); s.play({ loop: true, volume: this.clips[key].volume }); this.ducked(key); } }
    else if (!on && this.loopsOn.has(key)) { this.loopsOn.delete(key); s?.stop(); }
  }

  /** stop that clip: a loop, or every copy of a one-shot still sounding */
  stop(key: SfxKey) { this.loopsOn.delete(key); this.sounds.get(key)?.stop(); }

  /** the game's sounds end (an end card, G-22): every loop stops and nothing new plays but an `unmuted` one-shot */
  mute() {
    this.muted = true;
    for (const k of [...this.loopsOn]) this.loop(k, false);
  }

  setLoopVolume(key: SfxKey, volume: number) { this.level.set(key, volume); this.setLevel(key); }
  /** a sound's place between the speakers, −1 left … 1 right (a 3D Audio Source's; a clip made with `stereo`) */
  setPan(key: SfxKey, pan: number) { const s = this.sounds.get(key); if (s) s.stereo.pan = Math.max(-1, Math.min(1, pan)); }
}
