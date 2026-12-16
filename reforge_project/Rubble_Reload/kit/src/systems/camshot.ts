// Kit (new in 003, M4a). A staged camera look somewhere else: wait, move there, hold, move back, as the playables' camera
// events do (LC006's CameraEventData: wait 0.5, move 0.65, hold, return; ease-out there, smooth back). The project
// blends the follow target toward `at` by weight() each frame and gets told when the camera has arrived (so what the
// shot is for happens while it watches: arrive before the event) and when it leaves.
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";

export interface ShotTiming { wait: number; move: number; hold: number; back: number }
export interface ShotHooks { start?: () => void; arrive?: () => void; leave?: () => void; done?: () => void }

const easeOut = (k: number) => 1 - (1 - k) * (1 - k);
const smooth = (k: number) => k * k * (3 - 2 * k);

export class CameraShot {
  t = 0;
  private fired = new Set<keyof ShotHooks>();
  /** `zoom`: how much the view widens at full weight (ortho size units; the project applies zoom × weight()) */
  constructor(readonly at: Vector3, readonly timing: ShotTiming, readonly hooks: ShotHooks = {}, readonly zoom = 0) {}

  /** end an open-ended hold (hold: Infinity) `after` seconds from now, then move back */
  release(after = 0) {
    const s = this.timing as { hold: number }, since = this.t - this.timing.wait - this.timing.move;
    s.hold = Math.max(0, since) + after;
  }

  get active() { const s = this.timing; return this.t < s.wait + s.move + s.hold + s.back; }
  /** time since the camera arrived (negative before) */
  get sinceArrival() { return this.t - this.timing.wait - this.timing.move; }

  private once(k: keyof ShotHooks) { if (!this.fired.has(k)) { this.fired.add(k); this.hooks[k]?.(); } }

  update(dt: number) {
    const s = this.timing;
    this.t += dt;
    if (this.t >= s.wait) this.once("start");
    if (this.t >= s.wait + s.move) this.once("arrive");
    if (this.t >= s.wait + s.move + s.hold) this.once("leave");
    if (!this.active) this.once("done");
  }

  /** 0 = the follow target, 1 = `at` */
  weight(): number {
    const s = this.timing, t = this.t - s.wait;
    if (t <= 0) return 0;
    if (t < s.move) return easeOut(t / s.move);
    if (t < s.move + s.hold) return 1;
    return smooth(Math.max(0, 1 - (t - s.move - s.hold) / s.back));
  }
}
