// longframes.js — in the page: every frame interval over `minMs`, timed from a performance mark (the project's first
// frame, e.g. "pk-first-frame"), for `seconds`. Found 009's start-up freeze on the iPhone XS (Q-003-23). Install it as
// early as possible; window.__pkLong = { from (s after the mark when installed), frames: [[s, ms], ...] }.
(mark = "pk-first-frame", seconds = 20, minMs = 80) => {
  const m = performance.getEntriesByName(mark)[0], t0 = m ? m.startTime : performance.now();
  const out = (window.__pkLong = { mark: !!m, from: +((performance.now() - t0) / 1000).toFixed(2), frames: [] });
  let last = performance.now();
  const f = (now) => { const d = now - last; last = now; if (d > minMs) out.frames.push([+((now - t0) / 1000).toFixed(2), Math.round(d)]); if (now - t0 < seconds * 1000) requestAnimationFrame(f); };
  requestAnimationFrame(f);
  return "watching";
}
