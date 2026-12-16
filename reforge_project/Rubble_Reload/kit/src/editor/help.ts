// Kit. Dev only: the editor's Help (Help › Shortcuts, Help › Quick tour): its keys as a table by what they are for, with a
// field that finds one, and a six-step tour of the editor's parts for someone who opens it the first time (each step a
// part of the screen lit, a line on what it is for, Back / Next / Done; Esc ends it). The tour is offered once, in the
// status bar, never started by itself. Basic has a four-step tour of its own, which does start by itself the first
// time (it has no menu to find one in).
import { editMode } from "./basic";

export interface HelpHost {
  /** ⌘ on a Mac, Ctrl elsewhere */
  mod: string;
  status(msg: string): void;
}

type Row = [keys: string, what: string];
const groups = (M: string): [string, Row[]][] => [
  ["Look around", [["Right-drag", "look"], ["Right-drag + W A S D / Q E", "fly"], ["Alt + drag", "orbit"], ["Middle-drag", "pan"], ["Wheel", "zoom"], ["F", "frame the selection"]]],
  ["Tools", [["Q W E R T Y", "hand, move, rotate, scale, rect (resize in the plane facing the view), transform"], ["2", "2D mode: the Scene view flat on the XY plane"], ["X", "local / global handle"], ["Z", "pivot / centre handle"], [`${M} held`, "snap while dragging"], ["V held + drag a corner", "snap onto another object's corner"], [`⇧${M} held + drag`, "put the selection on the surface under the mouse"], ["End", "put the selection on the ground"], ["B", "Brush: paint objects on or off (Window › Brush)"], ["[ / ]", "Brush radius smaller / bigger"]]],
  ["Select", [["Click", "an object (in the view or the hierarchy)"], [`${M} + click`, "add to / take out of the selection"], ["Shift + click a row", "the rows between"], [`${M}A`, "select all"], ["Esc", "select none"], ["↑", "select the parent"], ["⇧H", "isolate: the Scene view shows only the selection"]]],
  ["Edit", [[`${M}Z`, "undo"], [`${M}⇧Z / ${M}Y`, "redo"], [`${M}C / ${M}V`, "copy / paste"], [`${M}⇧V`, "paste as a child"], [`${M}D`, "duplicate"], [`${M}⇧D`, "duplicate into a grid (columns × rows)"], ["Del", "delete"], ["F2 / double-click a name", "rename"], [`${M === "⌘" ? "⌥⇧N" : "Alt+Shift+N"} / ${M}⇧G`, "an empty child / parent"], ["Drag a row onto another", "put it under it"]]],
  ["Find and save", [[`${M}K`, "search commands, objects and assets"], [`${M}S`, "save"]]],
  ["Play", [[`${M}P`, "play-test (saves first)"], ["P", "pause / go on (in the edit mode: the play-test starts paused)"], [`${M}⇧P`, "pause"], [`${M}${M === "⌘" ? "⌥" : "Alt+"}P`, "one frame (while playing)"], ["Device", "the play-test on a phone: portrait, landscape or both, its notch and safe area"], ["Jump to…", "the play-test straight to a stage (an end card, a tutorial step)"], ["Inspector (playing)", "the edit mode's tools on the object in the game: Q W E R Y, X Local / Global, ⌘ held snaps; dropped at the stop unless kept"], ["Hierarchy (playing) › Canvas", "the screen UI's elements: one chosen is boxed, its Rect Transform in the Inspector, dragged in the game to move it; Keep takes it to the Canvas"], [`${M}Z / ${M}⇧Z`, "undo / redo a change made while playing"]]],
  ["Animation window", [["Space", "play / pause the clip"], ["K", "a key on every property at the playhead"], [", / .", "a frame back / on"], [`${M === "⌘" ? "⌥" : "Alt+"}, / ${M === "⌘" ? "⌥" : "Alt+"}.`, "the previous / next key"], ["F", "fit the keys in view"], ["Del", "delete the chosen keys or event"], ["Record (red dot)", "a move of the object or a bone keyed at the playhead"]]],
  ["Animator, Timeline, Live", [["F", "fit the Animator's graph"], ["Right-click a state", "Make Transition, Set as Default State"], ["Del", "delete the chosen timeline item"], ["Animation Layers", "Inspector: a layer and its body parts for the code (no state machine)"]]],
  ["Brush", [["B", "paint on / off (opens the Brush)"], ["Drag in the view", "paint"], ["Shift + drag", "erase"], ["[ / ]", "a smaller / bigger brush"], ["Esc", "stop painting"]]],
];

const CSS = `
.pk-help-back { position: fixed; inset: 0; z-index: 45; background: rgba(0,0,0,.4); display: none; align-items: flex-start; justify-content: center; padding-top: 10vh; }
.pk-help-back.on { display: flex; }
.pk-help { width: min(640px, calc(100vw - 32px)); max-height: 76vh; display: flex; flex-direction: column; background: #1b2025; border: 1px solid #4a545e; border-radius: 8px; box-shadow: 0 16px 40px rgba(0,0,0,.55); font: 13px system-ui, sans-serif; color: #e8ecef; overflow: hidden; }
.pk-help .hd { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-bottom: 1px solid #2c333a; }
.pk-help .hd b { font-size: 14px; } .pk-help .hd .sp { flex: 1; }
.pk-help input { font: inherit; color: inherit; background: #12161a; border: 1px solid #3d464f; border-radius: 4px; padding: 5px 8px; width: 220px; }
.pk-help button { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 4px; padding: 3px 10px; cursor: pointer; }
.pk-help .body { overflow: auto; padding: 6px 14px 14px; columns: 2 260px; column-gap: 24px; }
.pk-help .grp { break-inside: avoid; margin-top: 10px; }
.pk-help .grp h5 { margin: 0 0 4px; font-size: 11px; text-transform: uppercase; letter-spacing: .05em; color: #c9a64a; }
.pk-help .row { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 8px; padding: 2px 0; }
.pk-help kbd { font: 11px ui-monospace, monospace; background: #12161a; border: 1px solid #3d464f; border-bottom-width: 2px; border-radius: 4px; padding: 1px 5px; color: #e8ecef; }
.pk-help .what { color: #c9d1d8; }
.pk-help .none { color: #8a96a3; padding: 10px 0; }
.pk-tour-spot { position: fixed; z-index: 46; border-radius: 8px; box-shadow: 0 0 0 9999px rgba(0,0,0,.55), 0 0 0 2px #f0c65a; pointer-events: none; }
.pk-tour { position: fixed; z-index: 47; width: 300px; background: #1b2025; border: 1px solid #f0c65a; border-radius: 8px; padding: 12px 14px; font: 13px system-ui, sans-serif; color: #e8ecef; box-shadow: 0 12px 32px rgba(0,0,0,.5); }
.pk-tour b { display: block; margin-bottom: 4px; } .pk-tour p { margin: 0 0 10px; color: #c9d1d8; line-height: 1.45; }
.pk-tour .bar { display: flex; gap: 6px; align-items: center; } .pk-tour .bar .sp { flex: 1; } .pk-tour .n { color: #8a96a3; font-size: 11px; }
.pk-tour button { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 4px; padding: 3px 10px; cursor: pointer; }
.pk-tour button.on { background: #f0c65a; color: #1b2025; border-color: #f0c65a; }
`;

export interface Help { shortcuts(): void; tour(): void; isOpen(): boolean; offerTour(): boolean }

export function editorHelp(h: HelpHost): Help {
  if (!document.getElementById("pk-help-css")) { const s = document.createElement("style"); s.id = "pk-help-css"; s.textContent = CSS; document.head.append(s); }
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

  // ---- Shortcuts: the keys by what they are for; the field finds a key or a word
  const back = el("div", "ed pk-help-back"), box = el("div", "pk-help"), q = el("input") as HTMLInputElement, x = el("button", "", "Close"), body = el("div", "body");
  q.placeholder = "Find a key or what it does"; q.className = "find";
  const hd = el("div", "hd"); hd.append(el("b", "", "Shortcuts"), el("span", "sp"), q, x);
  box.append(hd, body); back.append(box); document.body.append(back);
  for (const t of ["pointerdown", "wheel"]) box.addEventListener(t, (e) => e.stopPropagation());
  back.addEventListener("pointerdown", (e) => { if (e.target === back) closeKeys(); });
  const render = () => {
    const w = q.value.trim().toLowerCase(); body.textContent = ""; let n = 0;
    for (const [name, rows] of groups(h.mod)) {
      const hit = rows.filter(([k, d]) => !w || k.toLowerCase().includes(w) || d.toLowerCase().includes(w) || name.toLowerCase().includes(w));
      if (!hit.length) continue;
      const g = el("div", "grp"); g.append(el("h5", "", name));
      for (const [k, d] of hit) { const r = el("div", "row"), kk = el("span"); for (const [i, part] of k.split(" / ").entries()) { if (i) kk.append(" / "); kk.append(el("kbd", "", part)); } r.append(kk, el("span", "what", d)); g.append(r); n++; }
      body.append(g);
    }
    if (!n) body.append(el("div", "none", "No key for that."));
  };
  q.oninput = render;
  q.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Escape") closeKeys(); };
  x.onclick = () => closeKeys();
  const closeKeys = () => back.classList.remove("on");

  // ---- the Quick tour: a part of the screen lit and a card beside it
  // Basic's own tour: four steps over the four things it has (Tyler, 2026-11-18: "hướng dẫn lần đầu"); Numbers, Ask the
  // AI, Tune, Texts and Ready? added to steps 3 and 4 (2026-11-24, Basic's first package)
  const BASIC_STEPS: { sel: string; title: string; text: string }[] = [
    { sel: "canvas", title: "1 · Choose a thing, then drag it", text: "Click anything in the scene to pick it up — its name shows at the bottom. Drag it and it slides over the ground, landing on the grid." },
    { sel: ".ed-tools", title: "2 · Move, turn, make bigger", text: "The tool in hand is the lit one: Move slides a thing about, Turn turns it, Resize makes it bigger or smaller. The hand at the top moves your view instead of the thing." },
    { sel: ".pk-sa", title: "3 · What the scene is made of", text: "Every model the scene uses, each saying how many things draw it. Add, above, has more to put in: double-click one, or drag it into the scene. Pick something first and this column offers to swap its model, and Ask the AI… tells the AI what to change about it. Numbers holds the game's values: speeds, prices, how many." },
    { sel: ".ed-bbar", title: "4 · Keep it, and try it", text: "Undo takes back the last thing you did. Whole scene brings the view home if you lose it. Phone shows what the player will see, held upright or sideways. Save keeps your work, and turns amber while something is not kept. ▶ Play runs the game as it is: there, Tune changes its numbers and Texts its words as it plays. Ready? says what is left before Export." },
  ];
  const ADVANCED_STEPS: { sel: string; title: string; text: string }[] = [
    { sel: ".ed-left", title: "1 · The scene's objects", text: "Everything in the playable, as a tree. Click one to select it (or click it in the view); drag a row onto another to put it under it." },
    { sel: "canvas", title: "2 · The Scene view", text: "Drag the arrows to move the selection, the tools on the left rotate and scale it. Right-drag to look around, F frames what is selected." },
    { sel: ".ed-right", title: "3 · The Inspector", text: "The selection's values: its place, its material, its components (Add Component). Type a number, or drag over it." },
    { sel: ".ed-proj", title: "4 · The project's files", text: "Models, materials, textures, clips. Drag a model into the view to place it; Assets › Asset Library… brings models from the Unity projects." },
    { sel: ".ed-menubar", title: "5 · Animate", text: "Window › Animation keys a clip (Record, then move a bone); Animator joins clips with states and transitions; Timeline times an intro; Live Inspector plays any clip as the game's code would. The Inspector's Animation Layers keep a clip to some body parts (a wave while the legs walk)." },
    { sel: ".ed-bar .save", title: "6 · Save and play", text: `Save (${h.mod}S) keeps your changes; ▶ plays the game here. In the play-test, Device shows it on a phone (portrait, landscape or both, with the notch) and Jump goes straight to an end card. ${h.mod}K finds any command, object or file; Help › Shortcuts lists the keys.` },
  ];
  // the two tours are counted apart: having seen one says nothing about the other
  const basic = editMode() === "basic";
  const STEPS = basic ? BASIC_STEPS : ADVANCED_STEPS;
  const KEY = basic ? "pk-tour-basic-done" : "pk-tour-done";
  const spot = el("div", "pk-tour-spot"), card = el("div", "pk-tour"); spot.style.display = card.style.display = "none"; document.body.append(spot, card);
  let at = -1;
  const place = () => {
    // the biggest one shown (the panels are fixed: offsetParent is null for them; the view's canvas is the biggest)
    const s = STEPS[at], area = (e: Element) => { const r = e.getBoundingClientRect(); return getComputedStyle(e).display === "none" ? 0 : r.width * r.height; };
    const t = [...document.querySelectorAll<HTMLElement>(s.sel)].filter((e) => area(e) > 0).sort((a, b) => area(b) - area(a))[0];
    const r = t?.getBoundingClientRect() ?? new DOMRect(innerWidth / 2 - 100, innerHeight / 2 - 60, 200, 120);
    spot.style.cssText = `left:${r.left - 4}px;top:${r.top - 4}px;width:${r.width + 8}px;height:${r.height + 8}px`;
    card.textContent = "";
    const back2 = el("button", "", "Back"), next = el("button", "on", at === STEPS.length - 1 ? "Done" : "Next"), skip = el("button", "", "Skip");
    back2.disabled = at === 0; back2.onclick = () => { at--; place(); }; next.onclick = () => { if (at === STEPS.length - 1) endTour(); else { at++; place(); } }; skip.onclick = () => endTour();
    const bar = el("div", "bar"); bar.append(el("span", "n", `${at + 1} of ${STEPS.length}`), el("span", "sp"), skip, back2, next);
    card.append(el("b", "", s.title), el("p", "", s.text), bar);
    // beside the lit part: right of it, else left, else under it
    const cw = 300, ch = card.offsetHeight || 150;
    let x = r.right + 14, y = Math.max(8, Math.min(r.top, innerHeight - ch - 8));
    if (x + cw > innerWidth - 8) x = r.left - cw - 14;
    if (x < 8) { x = Math.max(8, Math.min(r.left, innerWidth - cw - 8)); y = Math.min(innerHeight - ch - 8, r.bottom + 14); }
    card.style.left = `${x}px`; card.style.top = `${y}px`;
    next.focus();
  };
  const onKey = (e: KeyboardEvent) => { if (at < 0) return; if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); endTour(); } else if (e.key === "ArrowRight" || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (at < STEPS.length - 1) { at++; place(); } else endTour(); } else if (e.key === "ArrowLeft" && at > 0) { e.preventDefault(); e.stopPropagation(); at--; place(); } };
  const endTour = () => { at = -1; spot.style.display = card.style.display = "none"; removeEventListener("keydown", onKey, true); removeEventListener("resize", onResize); try { localStorage.setItem(KEY, "1"); } catch { /* this page only */ } h.status(basic ? "That is all of it — the ? at the top right shows it again" : "Quick tour done: Help › Quick tour shows it again"); };
  const onResize = () => { if (at >= 0) place(); };

  return {
    shortcuts() { back.classList.add("on"); q.value = ""; render(); q.focus(); },
    tour() { closeKeys(); at = 0; spot.style.display = card.style.display = ""; place(); addEventListener("keydown", onKey, true); addEventListener("resize", onResize); },
    isOpen: () => back.classList.contains("on") || at >= 0,
    /** true the first time this browser opens the editor (the status bar then offers the tour once) */
    offerTour() { try { if (localStorage.getItem(KEY)) return false; localStorage.setItem(KEY, "offered"); return true; } catch { return false; } },
  };
}
