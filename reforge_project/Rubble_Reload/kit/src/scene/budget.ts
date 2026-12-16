// Kit: a one-way switch for a device over its frame budget (009 D-068: the shadow map at half rate on an iPhone XS).

/**
 * Calls `onOver` once when the average interval between rendered frames over a window is above `limitMs`. Windows start
 * after arm() (a shader warm-up's hitches do not count) and start again after restart() (a background pause is not a
 * slow frame). A limit of 0 or less never fires.
 */
export class FrameBudget {
  private armed = false;
  private fired = false;
  private t0 = 0;
  private n = 0;
  constructor(private readonly limitMs: number, private readonly windowMs: number, private readonly onOver: (avgMs: number) => void) {}
  arm() { this.armed = true; this.restart(); }
  restart() { this.t0 = 0; this.n = 0; }
  /** once per rendered frame */
  frame(now: number) {
    if (!this.armed || this.fired || this.limitMs <= 0) return;
    if (!this.t0) { this.t0 = now; return; }
    this.n++;
    if (now - this.t0 < this.windowMs) return;
    const avg = (now - this.t0) / this.n;
    if (avg > this.limitMs) { this.fired = true; this.onOver(avg); } else { this.t0 = now; this.n = 0; }
  }
}
