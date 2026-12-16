// recorder.js — frame-time recorder with an on-screen readout, evaluated in a page by capture/ios.mjs (Safari over Web
// Inspector) or injected by capture/beacon.mjs (any browser, results posted back). Never part of a shipped file.
// It times the interval between rendered frames (what the player sees, the 60 fps cap included; rAF intervals without
// the kit's test handle `pk`) and, with `pk`, the CPU time of a frame (the game's update plus the scene's render, timed
// by wrapping them). window.__pkRec: read() stats since the last reset, reset(), stop().
(() => {
  if (window.__pkRec) window.__pkRec.stop();
  const ft = [], cpu = []; let last = 0, raf = 0, upd = 0, t0 = 0;
  const el = document.createElement("div");
  el.style.cssText = "position:fixed;left:4px;top:env(safe-area-inset-top,0);z-index:2147483647;pointer-events:none;font:11px/1.3 ui-monospace,monospace;color:#0f0;background:rgba(0,0,0,.6);padding:2px 4px;white-space:pre";
  document.body.appendChild(el);
  const pk = window.pk, undo = [];
  if (pk?.game?.update && pk?.scene) {
    const u = pk.game.update; pk.game.update = function (dt) { const s = performance.now(); const r = u.call(this, dt); upd = performance.now() - s; return r; };
    const ob = pk.scene.onBeforeAnimationsObservable.add(() => (t0 = performance.now()));
    // frame interval between rendered frames: a frame cap skips render calls, so rAF intervals would undercount
    const oa = pk.scene.onAfterRenderObservable.add(() => { const now = performance.now(); cpu.push(upd + now - t0); upd = 0; if (last) ft.push(now - last); last = now; });
    undo.push(() => { pk.game.update = u; pk.scene.onBeforeAnimationsObservable.remove(ob); pk.scene.onAfterRenderObservable.remove(oa); });
  }
  const pct = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
  const avg = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
  const stats = (a) => ({ n: a.length, avg: +avg(a).toFixed(2), p95: +pct(a, 0.95).toFixed(2), max: +a.reduce((x, y) => Math.max(x, y), 0).toFixed(1) });
  const read = () => ({ frame: { ...stats(ft), over20: +(100 * ft.filter((x) => x > 20).length / (ft.length || 1)).toFixed(2), over33: +(100 * ft.filter((x) => x > 33).length / (ft.length || 1)).toFixed(2) }, cpu: cpu.length ? stats(cpu) : null,
    screen: innerWidth + "x" + innerHeight + "@" + devicePixelRatio, canvas: pk?.engine ? pk.engine.getRenderWidth() + "x" + pk.engine.getRenderHeight() : null, ua: navigator.userAgent });
  const tick = (now) => { if (last) ft.push(now - last); last = now; raf = requestAnimationFrame(tick); };
  if (!undo.length) raf = requestAnimationFrame(tick);
  const iv = setInterval(() => { const a = ft.slice(-60), c = cpu.slice(-60); el.textContent = (1000 / (avg(a) || 1)).toFixed(0) + " fps  " + avg(a).toFixed(1) + " ms  p95 " + pct(a, 0.95).toFixed(1) + "  max " + a.reduce((x, y) => Math.max(x, y), 0).toFixed(0) + (c.length ? "\ncpu " + avg(c).toFixed(1) + " ms  p95 " + pct(c, 0.95).toFixed(1) : ""); }, 500);
  window.__pkRec = { read, reset: () => { ft.length = cpu.length = last = 0; }, stop: () => { cancelAnimationFrame(raf); clearInterval(iv); el.remove(); undo.forEach((f) => f()); delete window.__pkRec; } };
  return "recording";
})()
