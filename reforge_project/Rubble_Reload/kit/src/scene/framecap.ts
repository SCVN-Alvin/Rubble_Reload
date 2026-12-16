// Kit (lifted from 009's main.ts; v2's D-024). Cap the render loop at `fps`: rAF follows the display, so the cap skips
// whole display frames, with a 2 ms tolerance so 60 Hz displays keep every frame and the target advancing by whole
// intervals so 90 / 120 / 144 Hz displays average out at the cap. 0 or less leaves the loop uncapped.
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";

export function capFrameRate(engine: AbstractEngine, fps: number) {
  if (!(fps > 0)) return;
  const interval = 1000 / fps;
  let next = 0;
  const requester = {
    requestID: 0,
    requestAnimationFrame(cb: (t: number) => void) {
      const tick = (t: number) => {
        if (next === 0 || t - next > interval) next = t;
        if (t + 2 < next) { requester.requestID = window.requestAnimationFrame(tick); return; }
        next += interval;
        cb(t);
      };
      return (requester.requestID = window.requestAnimationFrame(tick));
    },
  };
  engine.customAnimationFrameRequester = requester;
}
