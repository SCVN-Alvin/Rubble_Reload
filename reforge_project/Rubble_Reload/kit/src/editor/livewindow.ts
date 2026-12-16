// Kit. Dev only: the Live Inspector (Animancer's): what an object's clips do now, and a click to play one.
// - Each clip the object can play (its Animator's states, its model's clips, the project's) a row: its weight as a bar and
//   a number (rising over a cross-fade, the clip it fades from falling); a click plays it, cross-faded by Fade seconds.
// - The clip playing: its time (a slider to scrub, seconds), Is Playing (off: paused), Speed, its Blend Tree's motions,
//   and the line of code that plays it (`keyClips.play(…)`, Animancer's way: no controller needed), to copy.
// - Layers (an Animator's, or the code's `addLayer`): the Layer menu picks the one a click plays on and the rows show;
//   each layer's state and its weight (a slider: `setLayerWeight`) above the clips.
// In the edit mode it runs a preview on the selected object (Stop puts it back); in the play-test it shows the game's own
// player, on the object chosen in its list.
import type { KeyClips } from "../scene/keyclips";
import { dockable, type DockApi } from "./floatwin";

export interface LiveHost {
  /** the object shown (the edit mode's selection, or null: the play-test's list) */
  target(): { path: string; name: string } | null;
  /** the player of that object: the game's, or the edit mode's preview (made by `start`) */
  player(): KeyClips | null;
  /** the edit mode: a preview on the object (its nodes kept to be put back), and its end */
  start?(path: string): KeyClips | null;
  stop?(): void;
  /** the play-test: the objects to choose from */
  objects?(): { path: string; name: string }[];
  /** the clips an object can play, before any preview runs */
  names?(path: string): string[];
  /** its layers' names (the Base Layer first), before any preview runs */
  layers?(path: string): string[];
  status(msg: string): void;
  dock?(): DockApi | null;
}
export interface LiveWindow { toggle(on?: boolean): void; isOpen(): boolean; onToggle?: (on: boolean) => void }

const CSS = `
.pk-live { position: fixed; z-index: 14; display: none; flex-direction: column; background: #1b2025; border: 1px solid #3d464f; border-radius: 5px;
  box-shadow: 0 6px 18px rgba(0,0,0,.45); font: 12px system-ui, sans-serif; color: #e8ecef; overflow: hidden; outline: none; }
.pk-live.on { display: flex; }
.pk-live .hd { display: flex; align-items: center; gap: 6px; padding: 5px 8px; border-bottom: 1px solid #2c333a; background: #20262c; flex-wrap: wrap; }
.pk-live .hd b { font-weight: 600; } .pk-live .hd .who { color: #9ad0ff; } .pk-live .hd .sp { flex: 1; }
.pk-live button { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 7px; cursor: pointer; }
.pk-live button:hover { background: #36404a; } .pk-live button.on { background: #3a6ea5; border-color: #4f86c0; } .pk-live .x { background: none; border: 0; color: #8a96a3; }
.pk-live input, .pk-live select { font: inherit; color: inherit; background: #12161a; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 4px; min-width: 0; }
.pk-live .body { flex: 1; overflow: auto; padding: 4px 6px; }
.pk-live .st { position: relative; display: flex; align-items: center; gap: 6px; height: 22px; padding: 0 6px; margin: 2px 0; border-radius: 3px; background: #22292f; cursor: pointer; overflow: hidden; }
.pk-live .st .bar { position: absolute; left: 0; top: 0; bottom: 0; background: #2f6b3a; pointer-events: none; }
.pk-live .st.cur .bar { background: #3f8f4d; }
.pk-live .st .nm, .pk-live .st .w { position: relative; } .pk-live .st .nm { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pk-live .st .w { color: #c9d1d8; font: 11px ui-monospace, monospace; width: 34px; text-align: right; }
.pk-live .st:hover { outline: 1px solid #4f86c0; }
.pk-live .grp { color: #8a96a3; font-size: 11px; margin: 8px 2px 2px; }
.pk-live .det { padding: 4px 6px 6px 18px; display: grid; grid-template-columns: 66px minmax(0, 1fr); gap: 4px 6px; align-items: center; background: #1e252b; border-radius: 0 0 3px 3px; margin-top: -2px; }
.pk-live .det .row2 { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; min-width: 0; }
.pk-live .det input[type=range] { flex: 1 1 120px; min-width: 80px; } .pk-live .det .row2 > span { white-space: nowrap; color: #c9d1d8; }
.pk-live .det .code { flex: 1 1 160px; min-width: 0; }
.pk-live .code { font: 11px ui-monospace, monospace; color: #b8e0b8; background: #12161a; border: 1px solid #2c333a; border-radius: 3px; padding: 3px 6px; overflow-x: auto; white-space: nowrap; }
.pk-live .none { color: #8a96a3; padding: 10px; }
.pk-live .prms { display: grid; grid-template-columns: minmax(0, 1fr) 90px; gap: 3px 6px; align-items: center; padding: 4px 2px 6px; border-bottom: 1px solid #2c333a; margin-bottom: 4px; }
.pk-live .prms .pn { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .pk-live .prms .pt { color: #6f7b86; font-size: 10px; margin-left: 4px; }
.pk-live .prms input[type=number] { width: 100%; box-sizing: border-box; } .pk-live .prms input[type=checkbox] { justify-self: start; }
.pk-live .lys { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 90px 34px; gap: 3px 6px; align-items: center; padding: 4px 2px 6px; border-bottom: 1px solid #2c333a; margin-bottom: 4px; font-size: 11px; }
.pk-live .lys .ln { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .pk-live .lys .ls { color: #9aa5b0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pk-live .lys input[type=range] { width: 100%; padding: 0; accent-color: #d39a1c; } .pk-live .lys .lw { font: 11px ui-monospace, monospace; text-align: right; }
`;

export function liveWindow(h: LiveHost): LiveWindow {
  if (!document.getElementById("pk-live-css")) { const s = document.createElement("style"); s.id = "pk-live-css"; s.textContent = CSS; document.head.append(s); }
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const box = el("div", "ed pk-live"); box.tabIndex = -1; box.dataset.pkNotap = "";
  const who = el("span", "who", "—"), pick = el("select") as HTMLSelectElement, fade = el("input") as HTMLInputElement;
  fade.type = "number"; fade.step = "0.05"; fade.min = "0"; fade.value = ""; fade.placeholder = "clip's"; fade.style.width = "52px";
  fade.title = "Fade: the seconds a click cross-fades into the clip; empty: the clip's own (its Play: Fade in the Animation window), as the game's keyClips.play(object, clip) does";
  const fadeLab = el("label"); fadeLab.style.cssText = "display:flex;gap:4px;align-items:center;color:#9aa5b0"; fadeLab.append("Fade", fade, "s");
  const prev = el("button", "", "▶ Preview"), x = el("button", "x", "✕");
  // the layer a click plays on (and the rows show): the Base Layer unless the object has more
  const laySel = el("select") as HTMLSelectElement; laySel.className = "layer"; laySel.append(new Option("Base Layer", "Base Layer")); laySel.style.display = "none";
  laySel.title = "the layer a click plays on; the rows show its clip (Animancer's Layers[i])";
  const lay = () => laySel.value || "Base Layer";
  prev.title = "play the object's clips here (the edit view only: Stop puts it back); a click on a clip plays it";
  x.title = "close the Live Inspector"; x.onclick = () => win.toggle(false);
  const hd = el("div", "hd");
  hd.append(el("b", "", "Live"), h.objects ? pick : who, el("span", "sp"), laySel, fadeLab, ...(h.start ? [prev] : []), x);
  laySel.onchange = () => { if (det) { det.el.remove(); det = null; } };
  const body = el("div", "body");
  box.append(hd, body);
  document.body.append(box);
  for (const t of ["pointerdown", "wheel", "keydown"]) box.addEventListener(t, (e) => e.stopPropagation());
  pick.onchange = () => { built = ""; };

  let open = false, built = "", running = false, last = 0, runPath = "";
  const path = () => (h.objects ? pick.value : h.target()?.path ?? "");
  const player = () => h.player();
  const playIt = (name: string) => {
    const p = path(); if (!p) return;
    let kc = player();
    if (!kc && h.start) { kc = h.start(p); running = !!kc; runPath = p; showPrev(); }
    if (!kc) { h.status("Live: no player for this object"); return; }
    const f = given(), L = lay(), s = kc.play(p, name, { ...(f !== null ? { fade: f } : {}), ...(L !== "Base Layer" ? { layer: L } : {}) });
    h.status(s ? codeOf(p, name, f) : `Live: ${name} cannot play on ${p}${L !== "Base Layer" ? ` (layer ${L})` : ""}`);
  };
  /** the Fade typed (null: none, the clip's own) */
  const given = () => (fade.value.trim() === "" ? null : Math.max(0, Number(fade.value) || 0));
  const codeOf = (p: string, name: string, f: number | null) => {
    const o = [...(f !== null ? [`fade: ${f}`] : []), ...(lay() !== "Base Layer" ? [`layer: "${lay()}"`] : [])];
    return `keyClips.play("${p}", "${name}"${o.length ? `, { ${o.join(", ")} }` : ""})`;
  };
  const showPrev = () => { prev.textContent = running ? "■ Stop" : "▶ Preview"; prev.classList.toggle("on", running); };
  prev.onclick = () => {
    if (running) { h.stop?.(); running = false; showPrev(); built = ""; return; }
    const p = path(); if (!p) return;
    const kc = h.start?.(p); running = !!kc; runPath = p; showPrev(); built = "";
    if (kc && !kc.current(p)) h.status("Live: click a clip to play it");
  };

  // ---- the rows, built when the object or its clips change; their values every frame
  let rows = new Map<string, { row: HTMLElement; bar: HTMLElement; w: HTMLElement }>();
  let layRows: { name: string; st: HTMLElement; w: HTMLInputElement; wv: HTMLElement }[] = [];
  let prmRows: { name: string; type: string; input: HTMLInputElement | null }[] = [];
  let det: { name: string; el: HTMLElement; time: HTMLInputElement; tval: HTMLElement; playing: HTMLInputElement; speed: HTMLInputElement; weight: HTMLElement; code: HTMLElement; motions: HTMLElement } | null = null;
  const build = (p: string, names: string[], kc: KeyClips | null) => {
    body.textContent = ""; rows = new Map(); det = null;
    if (!p) { body.append(el("div", "none", h.objects ? "No animated object in this game yet." : "Select an object with clips (a character, or an object with an Animator).")); return; }
    if (!names.length) { body.append(el("div", "none", "This object has no clip to play: a character's own, an Animator's, or the project's (assets/animations).")); return; }
    if (!kc && h.start) body.append(el("div", "none", "▶ Preview, or a click on a clip, plays it here."));
    // its layers past the Base Layer: their states and weights
    layRows = [];
    const names2 = kc ? kc.layerNames(p) : h.layers?.(p) ?? ["Base Layer"];
    const had = laySel.value; laySel.textContent = ""; for (const n of names2) laySel.append(new Option(n, n));
    laySel.value = names2.includes(had) ? had : "Base Layer"; laySel.style.display = names2.length > 1 ? "" : "none";
    if (kc && names2.length > 1) {
      const g = el("div", "lys");
      for (const n of names2.slice(1)) {
        const st = el("span", "ls", "—"), w = el("input") as HTMLInputElement, wv = el("span", "lw", "");
        w.type = "range"; w.min = "0"; w.max = "1"; w.step = "0.01"; w.value = String(kc.getLayerWeight(p, n)); w.dataset.layer = n;
        w.title = `keyClips.setLayerWeight("${p}", "${n}", w)`;
        w.oninput = () => { kc.setLayerWeight(p, n, Number(w.value)); h.status(`keyClips.setLayerWeight("${p}", "${n}", ${Number(w.value)})`); };
        w.addEventListener("pointerdown", (e) => e.stopPropagation());
        g.append(el("span", "ln", n), st, w, wv); layRows.push({ name: n, st, w, wv });
      }
      body.append(g);
    }
    // its Animator's parameters (Unity's Animator window's Parameters in play mode): their values now, changed here as the
    // game's code changes them (keyClips.set / setTrigger), so a transition can be tried without the game reaching it
    prmRows = [];
    const ps = kc ? kc.parameters(p) : [];
    if (kc && ps.length) {
      const g = el("div", "prms"); g.title = "the Animator's parameters as the game has them now; a change here is the game's keyClips.set(…)";
      for (const q of ps) {
        const nm = el("span", "pn", q.name); nm.append(el("span", "pt", q.type));
        let input: HTMLInputElement | null = null, ctl: HTMLElement;
        if (q.type === "trigger") {
          const b = el("button", "trig", "Set"); b.title = `keyClips.setTrigger("${p}", "${q.name}")`;
          b.onclick = () => { kc.setTrigger(p, q.name); h.status(`keyClips.setTrigger("${p}", "${q.name}")`); }; ctl = b;
        } else {
          input = el("input") as HTMLInputElement; input.dataset.param = q.name;
          if (q.type === "bool") { input.type = "checkbox"; input.checked = !!q.value; input.onchange = () => { kc.set(p, q.name, input!.checked); h.status(`keyClips.set("${p}", "${q.name}", ${input!.checked})`); }; }
          else {
            input.type = "number"; input.step = q.type === "int" ? "1" : "0.1"; input.value = String(q.value);
            input.onchange = () => { const v = q.type === "int" ? Math.round(Number(input!.value)) : Number(input!.value); if (!Number.isFinite(v)) return; kc.set(p, q.name, v); h.status(`keyClips.set("${p}", "${q.name}", ${v})`); };
            input.onkeydown = (e) => { if (e.key === "Enter") input!.blur(); };
          }
          input.addEventListener("pointerdown", (e) => e.stopPropagation()); ctl = input;
        }
        g.append(nm, ctl); prmRows.push({ name: q.name, type: q.type, input });
      }
      body.append(g);
    }
    for (const n of names) {
      const row = el("div", "st"), bar = el("div", "bar"), w = el("span", "w", "0.0");
      row.append(bar, el("span", "nm", n), w);
      row.title = `${n}: click to play it (${fade.value.trim() ? `a ${fade.value} s cross-fade` : "with the clip's own fade"})`;
      row.onclick = () => playIt(n);
      body.append(row); rows.set(n, { row, bar, w });
    }
  };
  const details = (kc: KeyClips, p: string, name: string) => {
    det?.el.remove(); det = null;
    const r = rows.get(name); if (!r) return;
    const d = el("div", "det"), time = el("input") as HTMLInputElement, tval = el("span", "", ""), playing = el("input") as HTMLInputElement, speed = el("input") as HTMLInputElement;
    time.type = "range"; time.min = "0"; time.step = "0.001"; playing.type = "checkbox"; speed.type = "number"; speed.step = "0.1"; speed.style.width = "60px";
    const weight = el("span", "", ""), code = el("div", "code", ""), motions = el("div", "", ""), copy = el("button", "", "Copy");
    motions.style.cssText = "color:#9aa5b0;font-size:11px";
    const tRow = el("div", "row2"); tRow.append(time, tval);
    const pRow = el("div", "row2"); pRow.append(playing, el("span", "", "Speed"), speed, el("span", "", "Weight"), weight);
    const cRow = el("div", "row2"); cRow.append(code, copy); code.style.flex = "1";
    d.append(el("span", "", "Time"), tRow, el("span", "", "Is Playing"), pRow, el("span", "", "Blend"), motions, el("span", "", "Code"), cRow);
    for (const i of [time, playing, speed]) i.addEventListener("pointerdown", (e) => e.stopPropagation());
    d.onclick = (e) => e.stopPropagation();
    time.oninput = () => { const s = kc.current(p, lay()); if (s) { s.time = Number(time.value); } };
    playing.onchange = () => { const s = kc.current(p, lay()); if (s) s.isPlaying = playing.checked; };
    speed.onchange = () => { const s = kc.current(p, lay()), v = Number(speed.value); if (s && Number.isFinite(v)) s.speed = v; };
    copy.onclick = () => { void navigator.clipboard?.writeText(code.textContent ?? ""); h.status("copied: " + code.textContent); };
    r.row.after(d);
    det = { name, el: d, time, tval, playing, speed, weight, code, motions };
  };
  const tick = () => {
    if (!open) return;
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
    // the play-test's list of objects
    if (h.objects) {
      const list = h.objects(), key = list.map((o) => o.path).join("|");
      if (pick.dataset.k !== key) { const had = pick.value; pick.textContent = ""; for (const o of list) pick.append(new Option(o.name, o.path)); pick.dataset.k = key; if (list.some((o) => o.path === had)) pick.value = had; built = ""; }
    } else { const t = h.target(); who.textContent = t ? t.name : "nothing selected"; }
    const p = path(), kc = player();
    if (running && h.start && kc) kc.update(dt); // the edit mode's preview advances here (the game's advances itself)
    if (running && p !== runPath) { h.stop?.(); running = false; showPrev(); } // another object: the preview ends
    const names = p ? (kc?.names(p) ?? h.names?.(p) ?? []) : [];
    const key = `${p}|${names.join(",")}|${!!kc}|${p ? (kc ? kc.layerNames(p) : h.layers?.(p) ?? []).join(",") : ""}`;
    if (key !== built) { built = key; build(p, names, kc); }
    const live = kc && p ? kc.live(p, lay()) : null;
    // the parameters' values as the game sets them (one being typed in is left alone)
    if (kc && p) for (const r of prmRows) {
      if (!r.input || document.activeElement === r.input) continue;
      const v = kc.get(p, r.name);
      if (r.type === "bool") r.input.checked = !!v; else if (v !== undefined && r.input.value !== String(v)) r.input.value = String(typeof v === "number" ? +v.toFixed(3) : v);
    }
    for (const r of layRows) {
      const ls = kc && p ? kc.layerState(p, r.name) : null, w = kc && p ? kc.getLayerWeight(p, r.name) : 0;
      r.st.textContent = ls ? ls.name : "—"; r.wv.textContent = w.toFixed(2);
      if (document.activeElement !== r.w) r.w.value = String(w);
    }
    for (const [n, r] of rows) {
      const w = !live ? 0 : n === live.name ? live.weight : n === live.from?.name ? live.from.weight : 0;
      r.bar.style.width = `${(w * 100).toFixed(1)}%`; r.w.textContent = w.toFixed(1); r.row.classList.toggle("cur", n === live?.name);
    }
    if (kc && live) {
      if (det?.name !== live.name) details(kc, p, live.name);
      if (det) {
        const len = Math.max(1e-3, live.length), loopT = live.loop ? ((live.time % len) + len) % len : Math.min(live.time, len);
        det.time.max = String(len);
        if (document.activeElement !== det.time) det.time.value = String(loopT);
        det.tval.textContent = `${loopT.toFixed(2)} / ${len.toFixed(2)} s${live.loop && live.normalized >= 1 ? ` · loop ${Math.floor(live.normalized) + 1}` : ""}`;
        if (document.activeElement !== det.playing) det.playing.checked = !live.paused;
        if (document.activeElement !== det.speed) det.speed.value = String(live.speed);
        det.weight.textContent = live.weight.toFixed(2) + (live.from ? ` (from ${live.from.name} ${live.from.weight.toFixed(2)})` : "");
        det.motions.textContent = live.motions.length > 1 ? live.motions.map((m) => `${m.clip} ${m.weight.toFixed(2)}`).join(" · ") : "one clip";
        det.code.textContent = codeOf(p, live.name, given());
      }
    } else if (det) { det.el.remove(); det = null; }
    requestAnimationFrame(tick);
  };

  const OPEN_KEY = "pk-live-open";
  const win: LiveWindow = {
    toggle(on = !open) {
      if (open && !on && running) { h.stop?.(); running = false; showPrev(); }
      const was = open; open = on; box.classList.toggle("on", on);
      if (on && !was) { place.show(); built = ""; last = performance.now(); requestAnimationFrame(tick); } else if (!on && was) place.hide();
      try { sessionStorage.setItem(OPEN_KEY, open ? "1" : "0"); } catch { /* not kept */ }
      win.onToggle?.(on);
    },
    isOpen: () => open,
  };
  const place = dockable({
    id: "live", label: "Live", box, handle: hd, dock: () => h.dock?.() ?? null,
    defaults: () => ({ x: Math.max(8, innerWidth - 340 - 330), y: 70, w: 340, h: 380 }),
    onClose: () => win.toggle(false),
  });
  try { if (sessionStorage.getItem(OPEN_KEY) === "1") setTimeout(() => win.toggle(true), 300); } catch { /* closed */ }
  return win;
}
