// Kit. Dev only: Unity's Timeline window for the edit mode, on a timeline of assets/animations (<name>.timeline,
// scene/timeline.ts):
// - its header: the timeline shown (New makes one), its Duration, Wrap (at the end: stop, hold or loop), Play On Awake,
//   ▶ / ■ the preview, the time;
// - its tracks (left): each kind's name and the object it drives (a click selects it; ⇄ binds the selected object), M
//   mutes it, ✕ removes it; Add Track (an Animation or Activation track on the selected object; Audio, Camera, Effect,
//   Signal);
// - the lanes (right): a ruler (click or drag: the preview at that time), each item a block from its start (its length
//   when it has one): drag it to move it, its right edge to lengthen it; right-click a lane: an item there; a click
//   chooses one, its values below (its start, length, clip, fade, layer, sound, move, effect, signal), Delete removes it.
// Every edit is one undo step and saves with the animation files (⌘S).
import { dockable, type DockApi } from "./floatwin";
import { TRACK_KINDS, timelineLength, type TimelineDef, type TimelineItem, type TimelineTrack, type TrackKind } from "../scene/timeline";

/** the window's preview of a timeline in the edit view (its objects kept and put back by `stop`) */
export interface TimelinePreview { seek(t: number): void; play(): void; pause(): void; update(dt: number): void; time(): number; playing(): boolean; stop(): void }
export interface TimelineHost {
  selected(): { path: string; name: string } | null;
  select(path: string): void;
  /** the project's timelines, and one (edited in place) */
  list(): string[];
  get(name: string): TimelineDef | null;
  /** a new timeline, its name asked: its name, or null */
  create(): Promise<string | null>;
  /** an edit of the timeline is done (`live`: a drag goes on) */
  changed(name: string, live: boolean, what: string): void;
  /** what an item can name: an object's clips and layers, the objects with an Audio Source, the FX objects, the camera moves */
  clipNames(object: string): string[];
  layerNames(object: string): string[];
  audioObjects(): string[];
  fxObjects(): string[];
  moves(): string[];
  exists(path: string): boolean;
  /** how long an item plays by itself: an animation item's clip, a camera item's move (seconds), or null */
  itemSeconds?(kind: TrackKind, item: TimelineItem, object?: string): number | null;
  /** the Game view on or off (a camera move shows only there); what it was before */
  gameView?(on: boolean): boolean;
  preview(name: string): TimelinePreview | null;
  status(msg: string): void;
  dock?(): DockApi | null;
}
export interface TimelineWindow { toggle(on?: boolean): void; isOpen(): boolean; open(name?: string): void; refresh(): void; current(): string | null; onToggle?: (on: boolean) => void;
  /** the preview (for tests) */
  previewing(): TimelinePreview | null }

const KIND_NAME: Record<TrackKind, string> = { animation: "Animation", activation: "Activation", audio: "Audio", camera: "Camera", effect: "Effect", signal: "Signal" };
const KIND_COLOR: Record<TrackKind, string> = { animation: "#3a6ea5", activation: "#4f8a4f", audio: "#a5793a", camera: "#7a5aa5", effect: "#a54f6e", signal: "#8a8f96" };
/** items with a length: activation always, audio and effect when given one (stopped at its end) */
const HAS_D: Record<TrackKind, boolean> = { animation: false, activation: true, audio: true, camera: false, effect: true, signal: false };
const BOUND: Record<TrackKind, boolean> = { animation: true, activation: true, audio: false, camera: false, effect: false, signal: false };

const CSS = `
.pk-tl { position: fixed; z-index: 13; display: none; flex-direction: column; background: #1b2025; border: 1px solid #3d464f; border-radius: 5px;
  box-shadow: 0 6px 18px rgba(0,0,0,.45); font: 12px system-ui, sans-serif; color: #e8ecef; overflow: hidden; }
.pk-tl.on { display: flex; }
.pk-tl .hd { display: flex; align-items: center; gap: 6px; padding: 5px 8px; border-bottom: 1px solid #2c333a; background: #20262c; flex-wrap: wrap; }
.pk-tl .hd b { font-weight: 600; } .pk-tl .hd .sp { flex: 1; } .pk-tl .hd label { display: flex; gap: 4px; align-items: center; color: #9aa5b0; white-space: nowrap; }
.pk-tl button { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 7px; cursor: pointer; }
.pk-tl button:hover:not(:disabled) { background: #36404a; } .pk-tl button:disabled { opacity: .45; cursor: default; } .pk-tl button.on { background: #d39a1c; border-color: #d39a1c; color: #111; }
.pk-tl .x { background: none; border: 0; color: #8a96a3; }
.pk-tl input, .pk-tl select { font: inherit; color: inherit; background: #12161a; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 4px; min-width: 0; }
.pk-tl .main { flex: 1; display: grid; grid-template-columns: 190px 1fr; min-height: 0; overflow: auto; }
.pk-tl .heads { border-right: 1px solid #2c333a; }
.pk-tl .th, .pk-tl .lane { height: 26px; border-bottom: 1px solid #242a30; box-sizing: border-box; }
.pk-tl .th { display: flex; align-items: center; gap: 4px; padding: 0 6px; }
.pk-tl .th .k { font-size: 10px; padding: 1px 4px; border-radius: 3px; color: #fff; }
.pk-tl .th .o { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #c9d1d8; cursor: pointer; } .pk-tl .th .o.none { color: #6f7b86; cursor: default; }
.pk-tl .th.muted .k, .pk-tl .th.muted .o { opacity: .45; }
.pk-tl .th button { padding: 0 4px; font-size: 11px; } .pk-tl .th button.m.on { background: #a5793a; border-color: #a5793a; color: #111; }
.pk-tl .lanes { position: relative; min-width: 100%; }
.pk-tl .ruler { height: 22px; position: relative; border-bottom: 1px solid #3d464f; background: #20262c; cursor: ew-resize; }
.pk-tl .ruler span { position: absolute; top: 4px; font-size: 10px; color: #8a96a3; transform: translateX(-50%); }
.pk-tl .ruler i { position: absolute; bottom: 0; width: 1px; height: 6px; background: #4a545e; }
.pk-tl .ruler .end { position: absolute; top: 0; bottom: 0; width: 2px; background: #6f7b86; }
.pk-tl .lane { position: relative; background: #181c20; }
.pk-tl .it { position: absolute; top: 3px; height: 19px; border-radius: 3px; color: #fff; font-size: 11px; line-height: 19px; padding: 0 5px; box-sizing: border-box; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; cursor: grab; border: 1px solid rgba(255,255,255,.18); }
.pk-tl .it.sel { outline: 2px solid #f0c65a; } .pk-tl .it .rz { position: absolute; right: 0; top: 0; bottom: 0; width: 6px; cursor: ew-resize; background: rgba(255,255,255,.25); }
.pk-tl .ph { position: absolute; top: 0; bottom: 0; width: 1px; background: #f0c65a; pointer-events: none; }
.pk-tl .add { padding: 4px 6px; }
.pk-tl .ins { border-top: 1px solid #2c333a; padding: 5px 8px; display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; min-height: 26px; }
.pk-tl .ins label { display: flex; gap: 4px; align-items: center; color: #9aa5b0; } .pk-tl .ins input[type=number] { width: 60px; }
.pk-tl .muted2 { color: #8a96a3; font-size: 11px; }
.pk-tl .none { color: #8a96a3; padding: 10px; }
.pk-tl-menu { position: fixed; z-index: 60; background: #1b2025; border: 1px solid #4a545e; border-radius: 4px; padding: 3px; font: 12px system-ui, sans-serif; color: #e8ecef; box-shadow: 0 6px 18px rgba(0,0,0,.45); max-height: 60vh; overflow: auto; }
.pk-tl-menu div { padding: 3px 10px; border-radius: 3px; cursor: pointer; white-space: nowrap; } .pk-tl-menu div:hover { background: #2f5d9a; }
.pk-tl-menu div.off { color: #6f7b86; cursor: default; } .pk-tl-menu div.off:hover { background: none; }
`;

const SNAP = 0.05, OPEN_KEY = "pk-tl-open";
const snap = (v: number) => Math.round(v / SNAP) * SNAP;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function timelineWindow(h: TimelineHost): TimelineWindow {
  if (!document.getElementById("pk-tl-css")) { const s = document.createElement("style"); s.id = "pk-tl-css"; s.textContent = CSS; document.head.append(s); }
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const box = el("div", "ed pk-tl"), hd = el("div", "hd"), main = el("div", "main"), heads = el("div", "heads"), lanes = el("div", "lanes"), ins = el("div", "ins");
  const pick = el("select") as HTMLSelectElement, mk = el("button", "", "New"), dur = el("input") as HTMLInputElement, wrap = el("select") as HTMLSelectElement, awake = el("input") as HTMLInputElement;
  const play = el("button", "play", "▶"), clock = el("span", "muted2", ""), x = el("button", "x", "✕");
  pick.className = "pick"; mk.className = "new"; dur.type = "number"; dur.step = "0.1"; dur.min = "0"; dur.style.width = "56px"; dur.className = "dur";
  for (const [v, t] of [["none", "Stop"], ["hold", "Hold"], ["loop", "Loop"]]) wrap.append(new Option(t, v));
  awake.type = "checkbox"; awake.className = "awake";
  mk.title = "a new timeline in assets/animations"; play.title = "play the timeline in the edit view from the playhead (■: stop and put the objects back)";
  wrap.title = "at its end: stop, hold its last frame, or play again"; awake.title = "Play On Awake: it plays from the game's start"; x.title = "close the Timeline window";
  const lab = (t: string, e: HTMLElement) => { const l = el("label"); l.append(t, e); return l; };
  hd.append(el("b", "", "Timeline"), pick, mk, lab("Duration", dur), lab("Wrap", wrap), lab("Play On Awake", awake), el("span", "sp"), clock, play, x);
  main.append(heads, lanes);
  box.append(hd, main, ins); document.body.append(box);
  for (const t of ["pointerdown", "wheel", "keydown"]) box.addEventListener(t, (e) => e.stopPropagation());

  let open = false, name: string | null = null, chosen: { k: number; i: number } | null = null, pps = 80;
  let preview: TimelinePreview | null = null, last = 0;
  try { name = sessionStorage.getItem("pk-tl-name"); } catch { /* none */ }
  const def = () => (name ? h.get(name) : null);
  const changed = (what: string, live = false) => { if (name) h.changed(name, live, what); if (!live) draw(); };
  // the Game view taken for a camera move while it plays, given back after
  let viewWas: boolean | null = null;
  const giveView = () => { if (viewWas !== null) { h.gameView?.(viewWas); viewWas = null; } };
  const stopPreview = () => { preview?.stop(); preview = null; play.textContent = "▶"; play.classList.remove("on"); giveView(); };

  // ---- menus
  let menuEl: HTMLElement | null = null;
  const closeMenu = () => { menuEl?.remove(); menuEl = null; };
  window.addEventListener("pointerdown", (e) => { if (menuEl && !menuEl.contains(e.target as Node)) closeMenu(); }, true);
  const menu = (items: [string, (() => void) | null, string?][], x0: number, y0: number) => {
    closeMenu();
    const m = el("div", "pk-tl-menu");
    for (const [t, f, why] of items) { const d = el("div", f ? "" : "off", t); if (why) d.title = why; if (f) d.onclick = () => { closeMenu(); f(); }; m.append(d); }
    m.style.left = `${Math.min(x0, innerWidth - 240)}px`; m.style.top = `${Math.min(y0, innerHeight - 60)}px`;
    m.addEventListener("pointerdown", (e) => e.stopPropagation());
    document.body.append(m); menuEl = m;
  };

  const short = (p?: string) => (p ? p.split("/").pop()! : "—");
  const labelOf = (k: TimelineTrack, it: TimelineItem) => k.kind === "animation" ? it.clip ?? "?" : k.kind === "activation" ? "Active" : k.kind === "camera" ? it.move ?? "?" : k.kind === "signal" ? it.name ?? "?" : short(it.object);
  /** a new item of the track at time t: its kind's first choice */
  const newItem = (k: TimelineTrack, t: number): TimelineItem | null => {
    switch (k.kind) {
      case "animation": { const c = k.object ? h.clipNames(k.object)[0] : undefined; if (!c) { h.status(`Timeline: ${short(k.object)} has no clip to play`); return null; } return { t, clip: c, fade: 0.2 }; }
      case "activation": return { t, d: 1 };
      case "audio": { const o = h.audioObjects()[0]; if (!o) { h.status("Timeline: no object has an Audio Source yet (Add Component › Audio Source)"); return null; } return { t, object: o }; }
      case "camera": { const m = h.moves()[0]; if (!m) { h.status("Timeline: no camera move in effects.json yet"); return null; } return { t, move: m }; }
      case "effect": { const o = h.fxObjects()[0]; if (!o) { h.status("Timeline: no FX object in the scene yet (Add Component › Particle System)"); return null; } return { t, object: o }; }
      case "signal": return { t, name: "Signal" };
    }
  };

  // ---- drawing
  const draw = () => {
    const tl = def(), names = h.list();
    pick.textContent = ""; if (!names.length) pick.append(new Option("(none yet)", ""));
    for (const n of names) pick.append(new Option(n, n));
    if (name && !names.includes(name)) { name = null; stopPreview(); }
    if (!name && names.length) name = names[0];
    pick.value = name ?? "";
    try { sessionStorage.setItem("pk-tl-name", name ?? ""); } catch { /* not kept */ }
    heads.textContent = ""; lanes.textContent = ""; ins.textContent = "";
    for (const e of [dur, wrap, awake, play] as (HTMLInputElement | HTMLButtonElement | HTMLSelectElement)[]) e.disabled = !tl;
    if (!tl) { heads.append(el("div", "none", "No timeline yet: New makes one.")); return; }
    if (document.activeElement !== dur) dur.value = String(tl.duration);
    wrap.value = tl.wrap ?? "none"; awake.checked = !!tl.playOnAwake;
    const len = Math.max(timelineLength(tl), 1), width = Math.max((len + 1) * pps, (lanes.parentElement?.clientWidth ?? 600) - 200);
    lanes.style.width = `${width}px`;
    // the ruler: seconds, the end
    const ruler = el("div", "ruler");
    const step = pps >= 60 ? 1 : pps >= 25 ? 2 : 5;
    for (let s = 0; s <= len + 1; s += step) { const sp = el("span", "", `${s}s`); sp.style.left = `${s * pps}px`; const tick = el("i"); tick.style.left = `${s * pps}px`; ruler.append(sp, tick); }
    const end = el("div", "end"); end.style.left = `${tl.duration * pps}px`; end.title = `the duration: ${tl.duration} s`; ruler.append(end);
    lanes.append(ruler);
    const hRuler = el("div", "th"); hRuler.style.height = "22px"; hRuler.style.borderBottom = "1px solid #3d464f";
    const addBtn = el("button", "addtrack", "Add Track ▾"); addBtn.onclick = (e) => {
      const sel = h.selected();
      menu(TRACK_KINDS.map((k) => [KIND_NAME[k] + (BOUND[k] ? (sel ? ` (${sel.name})` : "") : ""), BOUND[k] && !sel ? null : () => {
        tl.tracks.push({ kind: k, ...(BOUND[k] ? { object: sel!.path } : {}), items: [] }); changed(`${KIND_NAME[k]} track added`);
      }, BOUND[k] && !sel ? "select the object it drives first" : undefined]), e.clientX, e.clientY);
    };
    hRuler.append(addBtn); heads.append(hRuler);
    tl.tracks.forEach((k, ki) => {
      const th = el("div", "th" + (k.muted ? " muted" : "")), tag = el("span", "k", KIND_NAME[k.kind]); tag.style.background = KIND_COLOR[k.kind];
      const o = el("span", "o" + (BOUND[k.kind] ? "" : " none"), BOUND[k.kind] ? short(k.object) + (k.object && !h.exists(k.object) ? " (missing)" : "") : "");
      if (BOUND[k.kind] && k.object) { o.title = `${k.object}: click to select it`; o.onclick = () => h.select(k.object!); }
      const bind = el("button", "", "⇄"); bind.title = "drive the selected object instead"; bind.style.display = BOUND[k.kind] ? "" : "none";
      bind.onclick = () => { const s = h.selected(); if (!s) { h.status("Timeline: select the object first"); return; } k.object = s.path; changed(`${KIND_NAME[k.kind]} track on ${s.name}`); };
      const mute = el("button", "m" + (k.muted ? " on" : ""), "M"); mute.title = "mute: the track is skipped";
      mute.onclick = () => { if (k.muted) delete k.muted; else k.muted = true; changed(`${KIND_NAME[k.kind]} track ${k.muted ? "muted" : "on"}`); };
      const rm = el("button", "x", "✕"); rm.title = "remove the track and its items";
      rm.onclick = () => { tl.tracks.splice(ki, 1); chosen = null; changed(`${KIND_NAME[k.kind]} track removed`); };
      th.append(tag, o, bind, mute, rm); heads.append(th);
      const lane = el("div", "lane"); lane.dataset.track = String(ki);
      lane.oncontextmenu = (e) => {
        e.preventDefault();
        const t = Math.max(0, snap((e.clientX - lane.getBoundingClientRect().left) / pps));
        menu([[`Add ${KIND_NAME[k.kind]} item at ${t.toFixed(2)} s`, () => { const it = newItem(k, t); if (!it) return; k.items.push(it); k.items.sort((a, b) => a.t - b.t); chosen = { k: ki, i: k.items.indexOf(it) }; changed(`${KIND_NAME[k.kind]} item at ${t.toFixed(2)} s`); }]], e.clientX, e.clientY);
      };
      k.items.forEach((it, ii) => {
        const b = el("div", "it" + (chosen?.k === ki && chosen.i === ii ? " sel" : ""), labelOf(k, it));
        // as wide as it plays: its length, else its clip's or its camera move's (a signal or an effect without one: a mark)
        const own = HAS_D[k.kind] && it.d ? it.d : h.itemSeconds?.(k.kind, it, k.object) ?? null;
        b.style.left = `${it.t * pps}px`; b.style.width = `${Math.max(16, own ? own * pps : k.kind === "signal" ? 16 : 60)}px`; b.style.background = KIND_COLOR[k.kind];
        if (!(HAS_D[k.kind] && it.d)) b.style.opacity = "0.85";
        b.title = `${labelOf(k, it)} at ${it.t} s${it.d ? `, ${it.d} s long` : ""}: drag to move${HAS_D[k.kind] ? ", its right edge to lengthen" : ""}`;
        b.dataset.item = `${ki}:${ii}`;
        if (HAS_D[k.kind]) { const rz = el("div", "rz"); b.append(rz); }
        b.onpointerdown = (e) => {
          if (e.button !== 0) return; e.stopPropagation();
          chosen = { k: ki, i: ii };
          const resize = (e.target as HTMLElement).classList.contains("rz"), x0 = e.clientX, t0 = it.t, d0 = it.d ?? 0;
          let moved = false;
          const mv = (ev: PointerEvent) => {
            const dt = (ev.clientX - x0) / pps; if (Math.abs(ev.clientX - x0) > 2) moved = true;
            if (resize) it.d = Math.max(SNAP, r3(snap(d0 + dt))); else it.t = Math.max(0, r3(snap(t0 + dt)));
            b.style.left = `${it.t * pps}px`; if (resize) b.style.width = `${Math.max(16, it.d! * pps)}px`;
            changed("moved", true);
          };
          const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); if (moved) { k.items.sort((a, c) => a.t - c.t); chosen = { k: ki, i: k.items.indexOf(it) }; changed(resize ? `${labelOf(k, it)}: ${it.d} s long` : `${labelOf(k, it)} at ${it.t} s`); } else draw(); };
          addEventListener("pointermove", mv); addEventListener("pointerup", up);
        };
        lane.append(b);
      });
      lanes.append(lane);
    });
    const ph = el("div", "ph"); ph.className = "ph"; lanes.append(ph); placeHead();
    // the ruler: the preview at the time clicked, dragged
    ruler.onpointerdown = (e) => {
      const seek = (cx: number) => { const t = Math.max(0, (cx - ruler.getBoundingClientRect().left) / pps); ensurePreview()?.seek(t); placeHead(); };
      seek(e.clientX);
      const mv = (ev: PointerEvent) => seek(ev.clientX), up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); };
      addEventListener("pointermove", mv); addEventListener("pointerup", up);
    };
    drawIns(tl);
  };
  const placeHead = () => {
    const ph = lanes.querySelector<HTMLElement>(".ph"), t = preview?.time() ?? 0;
    if (ph) ph.style.left = `${Math.max(0, t) * pps}px`;
    clock.textContent = preview ? `${Math.max(0, t).toFixed(2)} s` : "";
  };
  const drawIns = (tl: TimelineDef) => {
    ins.textContent = "";
    const k = chosen ? tl.tracks[chosen.k] : undefined, it = k?.items[chosen!.i];
    if (!k || !it) { ins.append(el("span", "muted2", "Right-click a lane to add an item; click one to set it here. Drag a block to move it; the ruler moves the preview.")); return; }
    const num = (label: string, v: number | undefined, set: (v: number | undefined) => void, title: string, empty = false) => {
      const i = el("input") as HTMLInputElement; i.type = "number"; i.step = "0.05"; i.value = v === undefined ? "" : String(v); i.title = title; i.className = `f-${label.toLowerCase()}`;
      i.onchange = () => { if (empty && i.value === "") { set(undefined); changed(`${label} cleared`); return; } const n = Number(i.value); if (!Number.isFinite(n) || n < 0) { i.value = v === undefined ? "" : String(v); return; } set(r3(n)); changed(`${label} ${n}`); };
      ins.append(lab(label, i));
    };
    const sel = (label: string, opts: string[], v: string | undefined, set: (v: string) => void, title: string) => {
      const s = el("select") as HTMLSelectElement; s.title = title; s.className = `f-${label.toLowerCase()}`;
      for (const o of new Set([...opts, ...(v ? [v] : [])])) s.append(new Option(short(o) === o ? o : `${short(o)}`, o));
      s.value = v ?? ""; s.onchange = () => { set(s.value); changed(`${label} ${short(s.value)}`); };
      ins.append(lab(label, s));
    };
    const txt = (label: string, v: string | undefined, set: (v: string) => void, title: string) => {
      const i = el("input") as HTMLInputElement; i.value = v ?? ""; i.title = title; i.style.width = "110px"; i.className = `f-${label.toLowerCase()}`;
      i.onchange = () => { set(i.value.trim()); changed(`${label} ${i.value.trim()}`); };
      ins.append(lab(label, i));
    };
    ins.append(el("b", "", `${KIND_NAME[k.kind]}${BOUND[k.kind] ? ` · ${short(k.object)}` : ""}`));
    num("Start", it.t, (v) => { it.t = v ?? 0; k.items.sort((a, b) => a.t - b.t); chosen!.i = k.items.indexOf(it); }, "its start, in seconds from the timeline's start");
    if (HAS_D[k.kind]) num("Length", it.d, (v) => { if (v === undefined || v <= 0) { if (k.kind === "activation") it.d = SNAP; else delete it.d; } else it.d = v; }, k.kind === "activation" ? "how long the object is active" : "stopped after this many seconds (empty: plays to its own end)", k.kind !== "activation");
    if (k.kind === "animation") {
      sel("Clip", k.object ? h.clipNames(k.object) : [], it.clip, (v) => { it.clip = v; }, "the clip played (its Animator's states, its model's, the project's)");
      num("Fade", it.fade ?? 0, (v) => { it.fade = v ?? 0; }, "seconds of cross-fade from what plays");
      num("Speed", it.speed ?? 1, (v) => { if (v === undefined || v === 1) delete it.speed; else it.speed = v; }, "its speed (1: as made)");
      const layers = k.object ? h.layerNames(k.object) : ["Base Layer"];
      if (layers.length > 1) sel("Layer", layers, it.layer ?? "Base Layer", (v) => { if (v === "Base Layer") delete it.layer; else it.layer = v; }, "the Animator layer it plays on");
    }
    if (k.kind === "audio") sel("Sound", h.audioObjects(), it.object, (v) => { it.object = v; }, "the object whose Audio Source plays");
    if (k.kind === "effect") sel("Effect", h.fxObjects(), it.object, (v) => { it.object = v; }, "the FX object played from its start");
    if (k.kind === "camera") sel("Move", h.moves(), it.move, (v) => { it.move = v; }, "the camera move of effects.json");
    if (k.kind === "signal") { txt("Name", it.name, (v) => { it.name = v || "Signal"; }, "the signal's name: the game's onSignal(timeline, name, arg) gets it"); txt("Arg", it.arg, (v) => { if (v) it.arg = v; else delete it.arg; }, "its text, for the game"); }
    const del = el("button", "del", "Delete"); del.title = "remove this item (Delete)";
    del.onclick = () => { k.items.splice(chosen!.i, 1); chosen = null; changed("item removed"); };
    ins.append(del);
  };

  const ensurePreview = () => { if (!preview && name) preview = h.preview(name); return preview; };
  play.onclick = () => {
    if (preview?.playing()) { stopPreview(); draw(); return; }
    const p = ensurePreview(); if (!p) return;
    const tl = def(), camera = !!tl?.tracks.some((k) => k.kind === "camera" && !k.muted && k.items.length);
    if (camera && h.gameView && viewWas === null) { viewWas = h.gameView(true); if (!viewWas) h.status("Timeline: the Game view while it plays (its camera moves show there); ■ gives the Scene view back"); }
    p.play(); play.textContent = "■"; play.classList.add("on"); last = performance.now();
  };
  mk.onclick = async () => { const n = await h.create(); if (n) { stopPreview(); name = n; chosen = null; draw(); } };
  pick.onchange = () => { stopPreview(); name = pick.value || null; chosen = null; draw(); };
  dur.onchange = () => { const tl = def(), v = Number(dur.value); if (!tl || !Number.isFinite(v) || v < 0) return; tl.duration = r3(v); changed(`duration ${tl.duration} s`); };
  wrap.onchange = () => { const tl = def(); if (!tl) return; if (wrap.value === "none") delete tl.wrap; else tl.wrap = wrap.value as TimelineDef["wrap"]; changed(`wrap ${wrap.value}`); };
  awake.onchange = () => { const tl = def(); if (!tl) return; if (awake.checked) tl.playOnAwake = true; else delete tl.playOnAwake; changed(awake.checked ? "Play On Awake" : "not on awake"); };
  x.onclick = () => win.toggle(false);
  box.addEventListener("keydown", (e) => {
    if ((e.key === "Delete" || e.key === "Backspace") && chosen && !(e.target as Element).closest("input, select")) { const tl = def(); if (tl) { tl.tracks[chosen.k]?.items.splice(chosen.i, 1); chosen = null; changed("item removed"); } }
  });
  box.tabIndex = -1;
  lanes.addEventListener("wheel", (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); pps = Math.min(400, Math.max(15, pps * (e.deltaY < 0 ? 1.15 : 0.87))); draw(); }, { passive: false });

  const tick = () => {
    if (!open) return;
    if (preview?.playing()) { const now = performance.now(); preview.update(Math.min(0.1, (now - last) / 1000)); last = now; placeHead(); if (!preview.playing()) { play.textContent = "▶"; play.classList.remove("on"); giveView(); } }
    requestAnimationFrame(tick);
  };
  const win: TimelineWindow = {
    toggle(on = !open) {
      const was = open; open = on; box.classList.toggle("on", on);
      if (on && !was) { place.show(); draw(); requestAnimationFrame(tick); }
      else if (!on && was) { stopPreview(); place.hide(); }
      try { sessionStorage.setItem(OPEN_KEY, open ? "1" : "0"); } catch { /* not kept */ }
      win.onToggle?.(on);
    },
    isOpen: () => open,
    open(n) { if (n) { stopPreview(); name = n; chosen = null; } if (!open) win.toggle(true); else draw(); },
    refresh() { if (open) draw(); },
    current: () => name,
    previewing: () => preview,
  };
  const place = dockable({ id: "timeline", label: "Timeline", box, handle: hd, dock: () => h.dock?.() ?? null,
    defaults: () => ({ x: 220, y: Math.max(80, innerHeight - 420), w: Math.min(900, innerWidth - 480), h: 300 }), onClose: () => win.toggle(false) });
  try { if (sessionStorage.getItem(OPEN_KEY) === "1") setTimeout(() => win.toggle(true), 300); } catch { /* closed */ }
  return win;
}
