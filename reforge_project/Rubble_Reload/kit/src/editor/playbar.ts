// Kit. Dev only: Unity's Play / Pause / Step. In the edit mode they sit in the middle of the toolbar: Play saves, then
// opens the play-test (?play); Pause pressed beforehand makes the play-test start paused, as in Unity. In the play-test
// they float at the top: Play lit (pressed again: back to edit), Pause freezes the game on its frame, Step plays one
// frame and stays paused. Keys as Unity's: ⌘P / Ctrl+P play or stop, ⌘⇧P pause, ⌘⌥P step; and P alone pauses or goes on
// (Tyler, 2026-11-26: one key to freeze the game and look, pressed again to resume; never while typing in a field). The pause is the start
// call's own (scene/start.ts), the same one the Studio's preview frame sets (scene/studioframe.ts).

import { physicsDebugger } from "./physicsdebug";
import { editMode } from "./basic";
import { CANVAS_KEY } from "./uitune";
import type { Stages } from "../systems/stages";
import { consoleButton } from "./console";
import { stats } from "./stats";
import { tuneButton } from "./playtune";
import { textsButton } from "./playtexts";
import { playInspector } from "./playinspector";
import { playHierarchy } from "./playhierarchy";
import { watchDoubleUi } from "./uioverlap";
import { drawProfiler, type DrawProfiler } from "./drawprofiler";
import type { World } from "../scene/world";
import type { Components } from "../systems/components";
import type { Scene } from "@babylonjs/core/scene";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { installHapticFlash } from "./hapticflash";

/** the start call's pause: `step` plays one frame while paused */
export type PlayState = { paused: boolean; step: boolean };

const PAUSE_KEY = "pk-play-paused"; // the Pause toggle, kept across the switch between edit and play (Unity keeps it too)
const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";
const ALT = MOD === "⌘" ? "⌥" : "Alt+";
const ICONS = {
  play: `<svg viewBox="0 0 16 16" width="14" height="14"><path d="M4 2.5v11l9-5.5z" fill="currentColor"/></svg>`,
  pause: `<svg viewBox="0 0 16 16" width="14" height="14"><path d="M4 3h3v10H4zM9 3h3v10H9z" fill="currentColor"/></svg>`,
  step: `<svg viewBox="0 0 16 16" width="14" height="14"><path d="M3 2.5v11l7-5.5zM11 3h2.5v10H11z" fill="currentColor"/></svg>`,
};
const CSS = `.pk-play { display: flex; gap: 2px; }
.pk-play button { width: 32px; height: 24px; padding: 0; display: flex; align-items: center; justify-content: center; }
.pk-play button:disabled { opacity: .4; cursor: default; }
.pk-playbar { position: fixed; z-index: 10; top: 8px; left: 50%; transform: translateX(-50%); padding: 3px; border: 1px solid #3d464f; border-radius: 6px; background: rgba(22, 26, 30, .88); }
.pk-playbar button { font: 12px system-ui, sans-serif; color: #e8ecef; background: #2c333a; border: 1px solid #3d464f; border-radius: 4px; cursor: pointer; }
.pk-playbar button.on, .pk-play button.on { background: #b07d10; border-color: #d39a1c; color: #111; }`;

export const pausedAtStart = (): boolean => { try { return sessionStorage.getItem(PAUSE_KEY) === "1"; } catch { return false; } };
const keepPaused = (on: boolean) => { try { if (on) sessionStorage.setItem(PAUSE_KEY, "1"); else sessionStorage.removeItem(PAUSE_KEY); } catch { /* not kept */ } };

/** Unity's play keys (by the physical key: ⌥P types "π" on a Mac) */
export function playKey(e: KeyboardEvent): "play" | "pause" | "step" | null {
  if (e.code !== "KeyP" || !(e.metaKey || e.ctrlKey)) return null;
  return e.altKey ? "step" : e.shiftKey ? "pause" : "play";
}

/** P alone: pause / go on (not while typing in a field, not a key the game took first, not a held key's repeats) */
export function pauseKey(e: KeyboardEvent): boolean {
  if (e.code !== "KeyP" || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.repeat || e.defaultPrevented) return false;
  const t = e.target as HTMLElement | null;
  return !(t?.closest?.("input, textarea, select, [contenteditable]") || t?.isContentEditable);
}

let styled = false;
const style = () => { if (styled) return; styled = true; const s = document.createElement("style"); s.textContent = CSS; document.head.append(s); };

/** the three buttons: `playing` false in the edit mode (Step greyed), true in the play-test (Play lit) */
export function playButtons(o: { playing: boolean; onPlay(): void; paused(): boolean; onPause(): void; onStep(): void }) {
  style();
  const root = document.createElement("span"); root.className = "pk-play";
  const btn = (icon: string, label: string, title: string, on: () => void) => {
    const b = document.createElement("button"); b.innerHTML = icon; b.setAttribute("aria-label", label); b.title = title; b.onclick = () => { on(); b.blur(); }; root.append(b); return b;
  };
  const play = btn(ICONS.play, o.playing ? "Stop" : "Play", o.playing ? `Back to edit (${MOD}P)` : `Play (${MOD}P): save, then play-test the game`, o.onPlay);
  const pause = btn(ICONS.pause, "Pause", o.playing ? `Pause (P or ${MOD}⇧P): the game stops on this frame; again: it goes on` : `Pause (P or ${MOD}⇧P): the play-test starts paused`, o.onPause);
  const step = btn(ICONS.step, "Step", `Step (${MOD}${ALT}P): one frame of the play-test, then paused`, o.onStep);
  play.classList.toggle("on", o.playing);
  step.disabled = !o.playing;
  const refresh = () => pause.classList.toggle("on", o.paused());
  refresh();
  return { root, play, refresh };
}

/** the edit mode's Pause: only the toggle, read by the play-test when it opens */
export const togglePausedAtStart = () => keepPaused(!pausedAtStart());

/** the play-test (?play): the bar over the game, the keys, and the pause the start call runs on */
export function playBar(state: PlayState, view?: { engine: AbstractEngine; scene: Scene; config?: Record<string, unknown>; changed?: () => void;
  /** the playable's stages: the Jump menu (none added: hidden) */
  stages?: Stages;
  /** the game's world and running components: the Inspector while playing (editor/playinspector.ts) and the Draw calls
   * window, which names each draw by its object */
  world?: World; components?: Components | null }) {
  state.paused = pausedAtStart();
  installHapticFlash(); // (the game's haptics shown in the corner while it plays: a Mac cannot vibrate)
  const back = () => { const o = new URLSearchParams(location.search).get("option"); location.search = "?edit" + (o ? `&option=${encodeURIComponent(o)}` : ""); };
  const pause = () => { state.paused = !state.paused; keepPaused(state.paused); ui.refresh(); };
  const step = () => { if (!state.paused) { state.paused = true; keepPaused(true); ui.refresh(); } state.step = true; };
  const ui = playButtons({ playing: true, onPlay: back, paused: () => state.paused, onPause: pause, onStep: step });
  ui.root.classList.add("pk-playbar"); ui.root.dataset.pkNotap = ""; // not a tap on the game (systems/components.ts)
  // a press on the bar is not a touch on the game (the joystick listens on the window)
  for (const t of ["pointerdown", "pointerup", "pointermove"]) ui.root.addEventListener(t, (e) => e.stopPropagation());
  // Basic's play-test (Tyler, 2026-11-24, after Basic was walked on a real playable: "Ẩn, giữ Tune"): Play, Pause, Step,
  // Tune and Texts (Basic's first package); the Console, Jump, UI, Device, Stats and the Inspector are Advanced's
  const basic = editMode() === "basic";
  if (!basic) ui.root.append(consoleButton()); // the play-test's own Console (editor/console.ts)
  // Jump: the game put at one of the playable's stages (a tutorial step, an end card) without playing up to it
  if (view?.stages && !basic) {
    const st = view.stages, jump = document.createElement("select"); jump.className = "jump";
    jump.title = "Jump: put the game at one of the playable's stages (its code adds them: s.stages.add(name, run))";
    jump.style.cssText = "font:12px system-ui,sans-serif;background:#2c333a;color:#e8ecef;border:1px solid #3d464f;border-radius:3px;max-width:150px";
    const fill = () => { jump.textContent = ""; jump.append(new Option("Jump to…", "")); for (const n of st.names()) jump.append(new Option(n, n)); jump.style.display = st.names().length ? "" : "none"; };
    jump.onchange = () => { const n = jump.value; jump.value = ""; jump.blur(); if (n) void st.go(n).then((ok) => console.log(`[play-test] ${ok ? "jumped to" : "no stage"} ${n}`)); };
    st.onChange = fill; fill(); ui.root.append(jump);
  }
  // the screen UI: back to the editor's Canvas, where it is placed (editor/uitune.ts CANVAS_KEY)
  if (!basic) { const u = document.createElement("button"); u.textContent = "UI"; u.className = "uitune"; u.style.cssText = "width:auto;padding:0 7px";
    u.title = "back to the editor's Canvas (the Game view): the screen UI is placed, sized and animated there";
    u.onclick = () => { try { sessionStorage.setItem(CANVAS_KEY, JSON.stringify({})); } catch { /* none */ } back(); }; ui.root.append(u); }
  // Unity's Device Simulator: the play-test on a phone of the kit's list, upright, sideways or both (editor/devicehost.ts)
  if (!basic) { const d = document.createElement("button"); d.textContent = "Device"; d.className = "device"; d.style.cssText = "width:auto;padding:0 7px";
    d.title = "the play-test on a phone: its size, notch and safe area, portrait, landscape or both side by side";
    d.onclick = () => { void import("./devicehost").then((m) => { location.search = m.deviceUrl(); }); }; ui.root.append(d); }
  // and its Stats (editor/stats.ts): the game's own numbers, as the player's frame draws them
  if (view) {
    // the Draw calls window (editor/drawprofiler.ts), opened from the Stats list: the game's own draws by object
    let prof: DrawProfiler | null = null;
    if (!basic) {
      const box = stats(view.engine, view.scene, { top: "44px", left: "8px" }, "the play-test in this browser, not the phone",
        () => { prof ??= drawProfiler({ engine: view.engine, scene: view.scene, world: view.world ?? null }); prof.open(); });
      const b = document.createElement("button"); b.textContent = "Stats"; b.title = "frames per second, draw calls, triangles";
      const mark = () => { b.style.background = box.on() ? "#c9a54a" : ""; b.style.color = box.on() ? "#1b2026" : ""; };
      b.onclick = () => { box.toggle(); mark(); }; box.onToggle = mark; mark(); ui.root.append(b);
      // Unity's Physics Debugger (editor/physicsdebug.ts): the bodies, walls, triggers, ropes and hinges drawn over the game
      const phys = physicsDebugger({ scene: view.scene, engine: view.engine, components: view.components ?? null });
      ui.root.append(phys.button);
      (window as unknown as { pkPhysics?: typeof phys }).pkPhysics = phys; // (the checks read it)
    }
    // Tune while playing, its values kept on request (editor/playtune.ts)
    if (view.config) ui.root.append(tuneButton(view.config, view.changed ?? (() => {})));
    // Basic's Texts: the words on the screen (editor/playtexts.ts); the Advanced editor has them in its UI tuner
    if (basic) ui.root.append(textsButton(view.stages));
    // the Inspector while playing: an object's Transform, Active and components changed at once; Keep takes them back to
    // the edit mode at the stop (editor/playinspector.ts)
    const cv = view.engine.getRenderingCanvas() as HTMLCanvasElement | null;
    // Unity's Hierarchy while playing, in Basic too: the edit mode's selection lit and boxed in the game, a click selects
    // another (editor/playhierarchy.ts); with the Inspector, the two show the same object
    const hier = view.world ? playHierarchy({ scene: view.scene, world: view.world }) : null;
    if (hier) ui.root.append(hier.button);
    if (view.world && cv && !basic) {
      const insp = playInspector({ scene: view.scene, world: view.world, canvas: cv, components: view.components, paused: () => state.paused });
      if (hier) { hier.onSelect = (p) => insp.show(p); insp.onChoose = (p) => hier.select(p); }
      ui.root.append(insp.button);
    }
    // Basic: no Inspector, but the object chosen in the Hierarchy has Basic's handles while the Hierarchy is open (Tyler,
    // 2026-11-26: "Cho Basic có tay cầm trong play mode, chọn object qua Hierarchy"); a drag is the running game's only,
    // undone with ⌘Z, dropped at the stop
    if (view.world && cv && basic && hier) {
      const insp = playInspector({ scene: view.scene, world: view.world, canvas: cv, components: view.components, paused: () => state.paused, basic: true, say: (t) => hier.note(t) });
      const sel = hier.selected(); if (sel) insp.show(sel);
      hier.onSelect = (p) => insp.show(p);
      hier.onToggle = (on) => insp.showHandles(on);
      if (hier.isOpen()) insp.showHandles(true);
    }
    // the old UI left in the code under the Canvas's, said in the Console (editor/uioverlap.ts)
    watchDoubleUi();
    // no Live window here (Tyler, 2026-11-26: "cái Live hơi dư thừa trên playmode"): the edit mode keeps its own
  }
  document.body.append(ui.root);
  window.addEventListener("keydown", (e) => {
    if (pauseKey(e)) { e.preventDefault(); pause(); return; }
    const k = playKey(e); if (!k) return;
    e.preventDefault();
    if (k === "play") back(); else if (k === "pause") pause(); else step();
  });
  setInterval(ui.refresh, 250); // the Studio's frame can pause the same game
}
