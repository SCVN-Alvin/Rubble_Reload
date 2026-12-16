// Kit (new in 003, M5). An idle timer for a fail end card: `limit` seconds without a touch. Any pointer or key input
// on the page restarts it; it does not run while `paused()` (a scripted camera shot that locks input) and stops for good
// once it has fired or been stopped (the win).
export class IdleTimer {
  private t = 0;
  private done = false;

  constructor(private limit: number, private paused: () => boolean, private onIdle: () => void) {
    // capture phase: the joystick and the cards stop propagation on their own targets
    for (const ev of ["pointerdown", "pointermove", "keydown"]) window.addEventListener(ev, () => { this.t = 0; }, { capture: true, passive: true });
  }

  stop() { this.done = true; }
  /** input the page events do not show: a finger held still on a joystick sends none, yet the player is playing */
  poke() { this.t = 0; }

  update(dt: number) {
    if (this.done || this.paused()) return;
    if ((this.t += dt) >= this.limit) { this.done = true; this.onIdle(); }
  }
}
