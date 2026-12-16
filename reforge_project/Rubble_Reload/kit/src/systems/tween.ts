// Kit (lifted from v2's game/tween.ts). Tiny tween helpers: the original's two camera curves and a per-frame tween list.
export const easeOut = (t: number) => t * (2 - t);
export const smoothstep = (t: number) => t * t * (3 - 2 * t);
export const linear = (t: number) => t;

export interface Tween { t: number; dur: number; curve: (t: number) => number; apply: (k: number) => void; done?: () => void }

export class Tweens {
  private list: Tween[] = [];
  add(dur: number, curve: (t: number) => number, apply: (k: number) => void, done?: () => void): Tween {
    const tw: Tween = { t: 0, dur, curve, apply, done };
    this.list.push(tw);
    apply(0);
    return tw;
  }
  cancel(tw: Tween) { this.list = this.list.filter((x) => x !== tw); }
  update(dt: number) {
    for (const tw of this.list.slice()) {
      tw.t += dt;
      const k = tw.curve(Math.min(1, tw.t / tw.dur));
      tw.apply(k);
      if (tw.t >= tw.dur) { this.list = this.list.filter((x) => x !== tw); tw.done?.(); }
    }
  }
  get active() { return this.list.length > 0; }
}

/** waits `dur` seconds then calls back (a tween with no effect) */
export const delay = (tweens: Tweens, dur: number, done: () => void) => tweens.add(dur, linear, () => {}, done);
