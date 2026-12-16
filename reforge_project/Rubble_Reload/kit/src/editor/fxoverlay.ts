// Kit. Unity's Particle Effect panel in the edit mode's Scene view: while an FX object is selected, its effect (the
// topmost FX object above it, with the FX objects under that one: they play together, as Unity plays a selected system's
// hierarchy) has Pause / Play, Restart and Stop, a Playback Speed (the edit mode's own, saved nowhere), its Playback Time
// (Unity's: dragged left / right, on the field or its name, it plays the effect back / forward and holds it there, ⇧ finer;
// typed, it goes to that time) and how many particles are alive; Resimulate and Simulate Layers. At the view's bottom right, over the canvas, under the
// panels.
export interface FxOverlayHost {
  /** the effect being previewed (its topmost FX object's path), or null */
  current(): string | null;
  /** its clock (s), the particles alive in it, whether it plays and whether it is paused */
  stats(path: string): { time: number; alive: number; playing: boolean; paused: boolean };
  pause(path: string, paused: boolean): void; restart(path: string): void; stop(path: string): void;
  /** the Playback Time dragged or typed: the effect played through to `time` s and held there (paused) */
  seek(path: string, time: number): void;
  /** the Playback Speed changed (it applies to every preview) */
  speed(v: number): void;
  /** Unity's Resimulate (an edit plays the effect through again to where it was) and Simulate Layers (Everything: every
   * effect plays in the view; Nothing: the selected one) */
  resimulate(): boolean; setResimulate(on: boolean): void;
  simulateAll(): boolean; setSimulateAll(on: boolean): void;
}

const CSS = `.ed-fxpanel { position: fixed; z-index: 9; right: calc(var(--ed-right, 300px) + 8px); bottom: calc(var(--ed-bottom, 24px) + 8px); width: 210px; display: none;
  padding: 6px 8px 8px; background: rgba(22, 26, 30, .94); border: 1px solid #4a545e; border-radius: 6px; box-shadow: 0 6px 18px rgba(0, 0, 0, .45);
  font: 11px system-ui, sans-serif; color: #e8ecef; }
.ed-fxpanel .t { display: flex; justify-content: space-between; font-weight: 600; margin-bottom: 6px; }
.ed-fxpanel .t span:last-child { color: #ffb347; font-weight: 400; max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ed-fxpanel .b { display: flex; gap: 4px; margin-bottom: 6px; }
.ed-fxpanel button { flex: 1; font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 4px; padding: 3px 0; cursor: pointer; }
.ed-fxpanel button.on { background: #b07d10; border-color: #d39a1c; color: #111; }
.ed-fxpanel .r { display: grid; grid-template-columns: 1fr 70px; gap: 3px; align-items: center; }
.ed-fxpanel .r span:nth-child(even) { text-align: right; }
.ed-fxpanel .scrub { cursor: ew-resize; user-select: none; }
.ed-fxpanel .scrub:hover { color: #ffb347; }
.ed-fxpanel input.scrub:focus { cursor: text; }
.ed-fxpanel input { font: inherit; color: inherit; background: #12161a; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 4px; width: 100%; box-sizing: border-box; text-align: right; }`;

export function fxOverlay(h: FxOverlayHost) {
  const css = document.createElement("style"); css.textContent = CSS; document.head.append(css);
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const box = el("div", "ed-fxpanel");
  const title = el("div", "t"), name = el("span");
  title.append(el("span", "", "Particle Effect"), name);
  const pauseBtn = el("button", "", "Pause"), restartBtn = el("button", "", "Restart"), stopBtn = el("button", "", "Stop");
  pauseBtn.title = "freeze it where it is / go on"; restartBtn.title = "from the start"; stopBtn.title = "no new particles; the live ones finish";
  const buttons = el("div", "b"); buttons.append(pauseBtn, restartBtn, stopBtn);
  const speed = el("input"); speed.type = "number"; speed.step = "0.1"; speed.min = "0.05"; speed.value = "1";
  speed.title = "the preview's speed here (× Simulation Speed), not saved";
  const count = el("span");
  // Playback Time: a field to drag (left back, right forward; ⇧ finer) or to type into (a click without a drag)
  const time = el("input"); time.type = "number"; time.step = "0.01"; time.min = "0"; time.className = "scrub"; time.readOnly = true;
  const timeName = el("span", "scrub", "Playback Time");
  timeName.title = time.title = "drag left / right to play the effect back / forward and hold it there (⇧ finer); click to type a time";
  const resim = el("input"); resim.type = "checkbox"; resim.style.cssText = "width:auto;justify-self:end;margin:0";
  resim.title = "on: an edit plays the effect through again to where it was (the change shows on the particles already out); off: it starts again from the edit";
  const layers = el("select"); layers.style.cssText = "font:inherit;color:inherit;background:#12161a;border:1px solid #3d464f;border-radius:3px;width:100%";
  for (const [v, l] of [["nothing", "Nothing"], ["everything", "Everything"]]) layers.append(new Option(l, v));
  layers.title = "Everything: every effect plays in the Scene view (a one-shot again when it ends); Nothing: the selected one only";
  const rows = el("div", "r"); rows.append(el("span", "", "Playback Speed"), speed, timeName, time, el("span", "", "Particles"), count, el("span", "", "Resimulate"), resim, el("span", "", "Simulate Layers"), layers);
  box.append(title, buttons, rows);
  // a press on the panel is not a press on the view (its camera, the gizmos)
  for (const t of ["pointerdown", "wheel"]) box.addEventListener(t, (e) => e.stopPropagation());
  document.body.append(box);
  pauseBtn.onclick = () => { const p = h.current(); if (p) h.pause(p, !h.stats(p).paused); };
  restartBtn.onclick = () => { const p = h.current(); if (p) h.restart(p); };
  stopBtn.onclick = () => { const p = h.current(); if (p) h.stop(p); };
  resim.onchange = () => h.setResimulate(resim.checked);
  layers.onchange = () => { h.setSimulateAll(layers.value === "everything"); layers.blur(); };
  // the drag: from the clock where it was, 1 px = 0.01 s (⇧ 0.002 s); the effect played through once a frame at most
  let drag: { x: number; t0: number; moved: boolean; id: number } | null = null, want = -1, raf = 0;
  const seekSoon = (t: number) => {
    want = Math.max(0, Math.round(t * 1000) / 1000); time.value = want.toFixed(2);
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; const p = h.current(); if (p && want >= 0) h.seek(p, want); });
  };
  for (const t of [time, timeName]) {
    t.addEventListener("pointerdown", (e) => {
      const p = h.current(); if (!p || (t === time && !time.readOnly) || e.button !== 0) return;
      e.preventDefault(); try { t.setPointerCapture(e.pointerId); } catch { /* a pointer the page did not see go down */ }
      drag = { x: e.clientX, t0: Math.max(0, h.stats(p).time), moved: false, id: e.pointerId };
    });
    t.addEventListener("pointermove", (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) < 3) return;
      drag.moved = true; seekSoon(drag.t0 + dx * (e.shiftKey ? 0.002 : 0.01));
    });
    const end = (e: PointerEvent) => {
      if (!drag || drag.id !== e.pointerId) return;
      const clicked = !drag.moved; drag = null;
      if (clicked && t === time) { time.readOnly = false; time.focus(); time.select(); }
    };
    t.addEventListener("pointerup", end); t.addEventListener("pointercancel", end);
  }
  const typed = () => { const v = Number(time.value); if (Number.isFinite(v) && time.value !== "") seekSoon(v); };
  time.addEventListener("input", typed);
  time.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter" || e.key === "Escape") { time.readOnly = true; time.blur(); } });
  time.addEventListener("blur", () => { time.readOnly = true; });
  speed.onchange = () => { const v = Number(speed.value); if (Number.isFinite(v) && v > 0) h.speed(v); else speed.value = "1"; };
  window.setInterval(() => {
    const p = h.current();
    box.style.display = p ? "block" : "none";
    if (!p) return;
    const s = h.stats(p);
    name.textContent = p.split("/").pop()!; name.title = p;
    if (!drag && document.activeElement !== time) time.value = Math.max(0, s.time).toFixed(2);
    count.textContent = String(s.alive);
    pauseBtn.textContent = s.paused ? "Play" : "Pause"; pauseBtn.classList.toggle("on", s.paused);
    stopBtn.disabled = !s.playing;
    resim.checked = h.resimulate(); if (document.activeElement !== layers) layers.value = h.simulateAll() ? "everything" : "nothing";
  }, 100);
}
