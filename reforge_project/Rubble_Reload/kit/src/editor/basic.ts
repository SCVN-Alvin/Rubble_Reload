// basic.ts — the Basic editor (Tyler, 2026-11-17: "basic editor dành cho người non tech"), for the people the Studio is
// built for: artists, game designers, producers. One editor, two modes of it — the same scene, the same undo stack, the
// same Save, the same files:
//   Advanced  everything Unity has here: the hierarchy, the Inspector, components, prefabs, the windows, the menus.
//   Basic     the view, and one column holding the scene's assets. Place, move, replace. Nothing that can break a scene.
// The mode is this browser's (localStorage "pk-edit-mode"); a page may ask for one instead: ?edit=basic / ?edit=advanced
// wins over it, so the Studio can open the editor in Basic for someone who has never seen Unity.
// Switching writes the mode and the windows' keys and reloads the page, as Window › Layout does, so every panel is built
// once, in the mode it is built for. The layout the user had in Advanced is kept and put back when they come out.
// Dev only (src/editor).
import { currentLayout, writeLayout, type Layout } from "./layouts";

export type EditMode = "basic" | "advanced";
export const MODE_KEY = "pk-edit-mode";
/** the Advanced layout, kept while Basic has the panels, put back on the way out */
const BACK_KEY = "pk-edit-layout-advanced";

/** the mode this page is in: what the address asks for, else this browser's, else Advanced */
export function editMode(): EditMode {
  try {
    const q = new URLSearchParams(location.search).get("edit");
    if (q === "basic" || q === "advanced") return q;
    return localStorage.getItem(MODE_KEY) === "basic" ? "basic" : "advanced";
  } catch { return "advanced"; }
}

/** Basic's windows: Scene Assets open as the right column's tab, the Project panel folded, no left panel */
const BASIC_LAYOUT: Layout = {
  local: {
    "pk-win-scene-assets": JSON.stringify({ mode: "dock", x: 0, y: 72, w: 600, h: 470 }),
    "pk-dock-at": JSON.stringify({ "scene-assets": "right" }),
    "pk-edit-dock": JSON.stringify({ h: 0, open: false, zoom: 64, pv: 240, pvOpen: false }),
    "pk-edit-panels": JSON.stringify({ left: 0, right: 340 }),
  },
  session: { "pk-edit-scene-assets": "1", "pk-rdock-active": "scene-assets" },
};

/** Basic's windows put in place. Called before the panels are built as well as on the way in, because the address can ask
 * for Basic on a browser that has never been in it (?edit=basic, the Studio): the panels and the windows read these keys
 * as they are made, so writing them early is enough — no reload of its own. The Advanced layout is kept once, on the way
 * in, and put back by `leaveBasicLayout`. */
export function enterBasicLayout() {
  try { if (localStorage.getItem(MODE_KEY) !== "basic" && localStorage.getItem(BACK_KEY) === null) localStorage.setItem(BACK_KEY, JSON.stringify(currentLayout())); } catch { /* the default layout comes back */ }
  writeLayout(BASIC_LAYOUT);
}
/** the Advanced layout put back, if Basic took it; nothing at all otherwise (a page that has never been in Basic) */
export function leaveBasicLayout() {
  let back: Layout | null = null;
  try { back = JSON.parse(localStorage.getItem(BACK_KEY) ?? "null") as Layout | null; } catch { /* the default */ }
  if (!back) return;
  writeLayout(back);
  try { localStorage.removeItem(BACK_KEY); } catch { /* left behind */ }
}

/** the mode written, with the windows that go with it; the caller reloads the page to build them */
export function setEditMode(m: EditMode) {
  if (m === "basic") enterBasicLayout(); else leaveBasicLayout();
  try { localStorage.setItem(MODE_KEY, m); } catch { /* this page only */ }
  // the address wins over the key, so an address that names a mode is made to name the one just chosen
  try {
    const u = new URL(location.href), q = u.searchParams.get("edit");
    if (q === "basic" || q === "advanced") { u.searchParams.set("edit", m); history.replaceState(null, "", u.href); }
  } catch { /* the address stays as it is */ }
}

export interface ReadyItem { label: string; ok: boolean | null; how: string; go?: { label: string; run: () => void } }
/** the ways round the phone screen has been seen in this tab (Ready? asks for both, D-008) */
const SEEN_KEY = "pk-basic-seen";
export function seenSides(): string[] { try { return JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? "[]") as string[]; } catch { return []; } }

export interface BasicHost {
  undo(): void; redo(): void; save(): void; play(): void;
  /** the selection turned a quarter of the way round, as a builder's game does it (the ring is still there for any angle) */
  turn(deg: number): void;
  /** the grid: things land every half unit and turn a quarter at a time (hold the modifier to place freely for a moment) */
  grid(): boolean; onGrid(): void;
  /** the whole scene back in view: the one way home from a view turned away from everything */
  whole(): void;
  /** the selection copied, and taken out of the scene (both ask for themselves and save as the Advanced editor does) */
  duplicate(): void; remove(): void;
  /** the phone screen: the player's own camera inside a phone-shaped frame, and which way the phone is held.
   * A playable is made for a phone and judged on one (D-008 wants both ways round, D-047 wants the first frame to
   * show the objective), and Basic had no way to see either: the Scene / Game switch and the shape menu live in the
   * view bar, which Basic switches off (Tyler, 2026-11-19). */
  phone(): boolean; onPhone(): void;
  shape(): string; onShape(s: string): void;
  /** the two things that decide the first frame of a playable: how much of the scene fits on the phone, and the angle
   * it is seen from. Both are the Advanced editor's (a config field and the camera object's rotation); Basic reaches
   * them only here, under the phone screen, where the change can be seen as it is made (Tyler, 2026-11-20). */
  cameraFit(by: number): void; cameraTurn(deg: number): void;
  /** the four-step tour again (it runs itself the first time) */
  tour(): void;
  /** out of Basic, into the Advanced editor */
  advanced(): void;
  /** Ready? (Tyler, 2026-11-24, Basic's first package): what a playable needs before Export, each ticked or not, with
   * how to tick it and, where Basic can take you there, a button that does */
  ready?(): Promise<ReadyItem[]>;
  status(msg: string): void;
}

const CSS = `
/* Basic: the view and one column. Everything the Advanced editor puts around them is off, not merely narrow. */
/* the Project panel is off, folded head and all: the view goes down to the status bar (its folded head's 26 px were left
   empty under the view, the page's own colour showing through) */
html.pk-basic { --ed-top: 40px !important; --ed-left: 0px !important; --ed-vbar: 0px !important; --ed-bottom: 24px !important; }
html.pk-basic .ed-bar, html.pk-basic .ed-viewbar, html.pk-basic .ed-left,
html.pk-basic .ed-proj, html.pk-basic .ed-split { display: none !important; }
/* the tool column stays (Tyler, 2026-11-17: "cho thêm 1 thanh công cụ ... để biết đang chọn tool gì"): the hand, move,
   rotate, scale and all-handles buttons, the one in use lit, each saying what it does under the pointer. Isolate (the eye
   under the line) does not: it is the Scene view against the Game view, and Basic shows neither of those words. */
html.pk-basic .ed-tools .sep, html.pk-basic .ed-tools .sep + button { display: none !important; }
.ed-bbar button { white-space: nowrap; }   /* a label on one line: "Whole scene" broke in two on a narrow bar */
/* short labels and closer buttons where the long bar does not fit (about 1,250 px with Ready?): one row down to 900 */
.ed-bbar.tight { gap: 4px !important; }
.ed-bbar.tight button { padding-left: 6px !important; padding-right: 6px !important; }
.ed-bbar button.on { background: #3a6ea5; border-color: #4f86c0; color: #fff; }
.ed-bbar button:disabled { opacity: .38; cursor: default; }
.ed-bbar button:disabled:hover { background: #2c333a; }
/* something is waiting to be kept: the only place Basic can say so, having no menus to look in */
.ed-bbar button.dirty { border-color: #d39a1c; color: #f0c65a; }
/* Ready?: the list under the bar, at its right */
.ed-ready { position: fixed; z-index: 41; top: 44px; right: 352px; width: 330px; display: none; flex-direction: column; gap: 2px; padding: 8px;
  background: #1b2025; border: 1px solid #3d464f; border-radius: 6px; box-shadow: 0 8px 24px rgba(0,0,0,.5); font: 12px system-ui, sans-serif; color: #e8ecef; }
.ed-ready.on { display: flex; }
.ed-ready .rhd { display: flex; justify-content: space-between; align-items: center; font-weight: 600; margin-bottom: 4px; }
.ed-ready .rx { background: none; border: 0; color: #8a96a3; cursor: pointer; font: inherit; }
.ed-ready .rwait, .ed-ready .rft { color: #8a96a3; font-size: 11px; margin-top: 4px; }
.ed-ready .ritem { display: flex; gap: 8px; align-items: center; padding: 5px 4px; border-top: 1px solid #262d33; }
.ed-ready .ritem .ic { flex: none; width: 16px; text-align: center; font-weight: 700; }
.ed-ready .ritem.ok .ic { color: #7bd88f; } .ed-ready .ritem.no .ic { color: #ff8f7e; } .ed-ready .ritem.info .ic { color: #8a96a3; }
.ed-ready .ritem .rt { flex: 1; min-width: 0; } .ed-ready .ritem .rh { color: #9aa5b0; font-size: 11px; }
.ed-ready .ritem button { flex: none; font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 4px; padding: 2px 8px; cursor: pointer; }
/* a short window (the Studio's smallest gives the editor about 860 × 480): the thing in hand's rows (Replace, Colour, Size,
   Ask the AI) took 168 of 416 px and left the models one row; the whole column scrolls together instead */
@media (max-height: 600px) {
  html.pk-basic .pk-sa.on { overflow-y: auto; }
  html.pk-basic .pk-sa .body { flex: none; overflow: visible; }
  html.pk-basic .pk-sa .tabs { position: sticky; top: 0; z-index: 2; }   /* the tabs stay in reach as it scrolls */
}
/* the right column is the scene's assets alone: no tab strip, no Inspector behind it */
html.pk-basic .ed-right { border-left: 1px solid #3d464f; bottom: 24px; }
html.pk-basic .ed-right .ed-rtabs { display: none !important; }
html.pk-basic .ed-right.rwin .ed-rarea { top: 0 !important; }
html.pk-basic .ed-pvdock, html.pk-basic .ed-pv-split { display: none !important; }
/* the column cannot be closed: it is the only place to pick from, and Basic has no menu to open it again */
html.pk-basic .pk-sa .hd .x { display: none !important; }
/* an effect's marker keeps its circle, which is what a click picks it by; its name is the project's own (FX_DustPuff),
   written for whoever built the effect, and it sat in the middle of the view. Choosing it says what it is instead. */
html.pk-basic .ed-fxicon span { display: none !important; }
/* the status bar keeps its message and its Details (where the technical text belongs); the page's log and the table of
   Unity's keys do not belong on a screen for people who have never seen Unity (Tyler, 2026-11-18: the Console counter
   in Basic opened half a screen of "[world] nodes 186, thin groups 0"). The panel too, in case it was left open. */
html.pk-basic .ed-status .pk-con-btn, html.pk-basic .ed-status .keys, html.pk-basic .pk-con { display: none !important; }
.ed-bbar { position: fixed; z-index: 12; top: 0; left: 0; right: 0; height: 40px; box-sizing: border-box;
  display: flex; align-items: center; gap: 8px; padding: 0 10px; background: #1c2126; border-bottom: 1px solid #3d464f;
  font: 13px system-ui, sans-serif; color: #e8ecef; }
.ed-bbar .name { font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: #f0c65a; margin-right: 4px; }
.ed-bbar .sp { flex: 1; }
.ed-bbar .sep { width: 1px; height: 20px; background: #3d464f; margin: 0 2px; }
.ed-bbar button { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 4px;
  padding: 4px 12px; cursor: pointer; }
.ed-bbar button:hover { background: #36404a; }
.ed-bbar button.go { background: #d8a222; border-color: #d8a222; color: #1b1b1b; font-weight: 600; }
.ed-bbar button.go:hover { background: #e8b640; }
.ed-bbar button.adv { color: #9aa5b0; }
/* the two ways round: a pair under the Phone button, narrower than a command of its own */
.ed-bbar button.shp { padding: 4px 9px; font-size: 12px; }
/* the camera's own row, under the phone screen: it hangs off the frame, so it follows it at any size */
.ed-camrow { position: absolute; top: 100%; left: 0; right: 0; margin-top: 22px; display: flex; justify-content: center;
  align-items: center; gap: 6px; pointer-events: auto; font: 12px system-ui, sans-serif; color: #9aa5b0; }
.ed-camrow span { margin: 0 2px 0 8px; white-space: nowrap; }   /* "What fits" broke in two under a narrow phone (the Studio's smallest window) */
.ed-camrow span:first-child { margin-left: 0; }
.ed-camrow button { font: inherit; color: #e8ecef; background: #2c333a; border: 1px solid #3d464f; border-radius: 4px;
  padding: 3px 10px; cursor: pointer; }
.ed-camrow button:hover { background: #36404a; }
.ed-bbar button.q { color: #9aa5b0; padding: 4px 10px; font-weight: 700; }
`;

/** the Basic editor's own bar, and the Advanced chrome switched off around it; only called in Basic */
export function basicShell(h: BasicHost): { bar: HTMLElement; setGrid(on: boolean): void; setPhone(on: boolean, shape: string): void;
  setState(st: { canUndo: boolean; canRedo: boolean; picked: boolean; saved: boolean; note: string }): void } {
  if (!document.getElementById("pk-basic-css")) {
    const s = document.createElement("style"); s.id = "pk-basic-css"; s.textContent = CSS; document.head.append(s);
  }
  document.documentElement.classList.add("pk-basic");
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => {
    const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e;
  };
  const bar = el("div", "ed ed-bbar");
  const btn = (label: string, title: string, cls: string, run: () => void) => {
    const b = el("button", cls, label) as HTMLButtonElement; b.title = title; b.onclick = () => run(); return b;
  };
  const mod = navigator.platform.includes("Mac") ? "⌘" : "Ctrl+";
  const sep = () => { const d = el("span", "sep"); return d; };
  // the grid: on, things line up by themselves; off, they go exactly where they are let go
  const gridBtn = el("button", "", "Grid") as HTMLButtonElement;
  const setGrid = (on: boolean) => {
    gridBtn.classList.toggle("on", on);
    gridBtn.title = on ? `things land every half unit and turn a quarter at a time (hold ${mod} to place one freely)`
      : `things go exactly where you let them go (hold ${mod} for the grid)`;
  };
  gridBtn.onclick = () => { h.onGrid(); setGrid(h.grid()); };
  const undoBtn = btn("Undo", `take back the last change (${mod}Z)`, "", h.undo);
  const redoBtn = btn("Redo", `do it again (${mod}⇧Z)`, "", h.redo);
  // a quarter turn without aiming at the ring (the ring is still there for any other angle)
  const turnL = btn("↺", "turn it a quarter to the left", "", () => h.turn(-45));
  const turnR = btn("↻", "turn it a quarter to the right", "", () => h.turn(45));
  // the two that a scene is built with, beside Undo: the keys do them too, but nothing in Basic would say so
  const dupBtn = btn("Duplicate", `another copy of what is chosen, beside it (${mod}D)`, "", h.duplicate);
  const delBtn = btn("Delete", "take what is chosen out of the scene (Delete)", "", h.remove);
  // the phone screen, and which way it is held. Both ways are buttons, not a menu: a playable has to work held either
  // way, and a way round nobody can see is a way round nobody checks (Tyler, 2026-11-19: "cả dọc và ngang").
  const phoneBtn = btn("Phone", "see what the player sees, on a phone screen", "", h.onPhone);
  const portBtn = btn("Portrait", "the phone held upright (9:16)", "shp", () => h.onShape("9:16"));
  const landBtn = btn("Landscape", "the phone held sideways (16:9)", "shp", () => h.onShape("16:9"));
  /** the camera row, hung under the phone frame itself (gameframe.ts draws that box, and it is placed and sized for us) */
  let camRow: HTMLElement | null = null;
  const camera = (on: boolean) => {
    const box = document.querySelector(".ed-phone > div");
    if (!on || !box) { camRow?.remove(); camRow = null; return; }
    if (camRow?.isConnected) return;
    const row = el("div", "ed-camrow");
    const cb = (label: string, title: string, run: () => void) => {
      const b = el("button", "", label) as HTMLButtonElement; b.title = title;
      b.onclick = (e) => { e.stopPropagation(); run(); };
      return b;
    };
    row.append(
      el("span", "", "What fits"),
      cb("−", "show less of the scene: the camera comes in", () => h.cameraFit(1 / 1.08)),
      cb("+", "show more of the scene: the camera goes back", () => h.cameraFit(1.08)),
      el("span", "", "Angle"),
      cb("◀", "turn the camera a step to the left", () => h.cameraTurn(-15)),
      cb("▶", "turn the camera a step to the right", () => h.cameraTurn(15)),
    );
    for (const t of ["pointerdown", "pointerup", "wheel"]) row.addEventListener(t, (e) => e.stopPropagation());
    box.append(row); camRow = row;
  };
  const setPhone = (on: boolean, shape: string) => {
    phoneBtn.classList.toggle("on", on);
    setTimeout(() => camera(on), 60);   // the frame is laid out on the next tick, so the row waits for its box
    phoneBtn.title = on ? "back to the free view, where you can look from anywhere" : "see what the player sees, on a phone screen";
    for (const b of [portBtn, landBtn]) b.style.display = on ? "" : "none";
    portBtn.classList.toggle("on", on && shape !== "16:9");
    landBtn.classList.toggle("on", on && shape === "16:9");
    if (on) { const side = shape === "16:9" ? "landscape" : "portrait", seen = seenSides(); if (!seen.includes(side)) try { sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen, side])); } catch { /* this page only */ } }
  };
  // Ready?: the list under the bar, made again each time it opens (what it checks changes with every edit)
  const readyBox = el("div", "ed-ready");
  for (const t of ["pointerdown", "pointerup", "wheel", "keydown"]) readyBox.addEventListener(t, (e) => e.stopPropagation());
  const readyBtn = btn("Ready?", "before Export: what a playable needs, ticked or not", "", () => void openReady(!readyBox.classList.contains("on")));
  const openReady = async (on: boolean) => {
    readyBox.classList.toggle("on", on); readyBtn.classList.toggle("on", on);
    if (!on || !h.ready) return;
    readyBox.replaceChildren(el("div", "rhd", "Ready to export?"), el("div", "rwait", "checking…"));
    const items = await h.ready();
    const done = items.filter((x) => x.ok === true).length, need = items.filter((x) => x.ok !== null).length;
    const list = items.map((x) => {
      const r = el("div", `ritem ${x.ok === true ? "ok" : x.ok === false ? "no" : "info"}`);
      r.append(el("span", "ic", x.ok === true ? "✓" : x.ok === false ? "✗" : "•"));
      const t = el("div", "rt"); t.append(el("div", "rl", x.label), el("div", "rh", x.how)); r.append(t);
      if (x.go) { const g = el("button", "", x.go.label) as HTMLButtonElement; g.onclick = () => { x.go!.run(); setTimeout(() => void openReady(true), 400); }; r.append(g); }
      return r;
    });
    const close = el("button", "rx", "✕") as HTMLButtonElement; close.title = "close"; close.onclick = () => void openReady(false);
    const hd = el("div", "rhd"); hd.append(el("span", "", `Ready to export? ${done} of ${need}`), close);
    readyBox.replaceChildren(hd, ...list, el("div", "rft", done === need ? "All ticked: export it from the Studio's Export tab." : "Tick them all, then export it from the Studio's Export tab."));
  };
  const saveBtn = btn("Save", `keep the scene as it is now (${mod}S)`, "", h.save);
  // the way home: turn the view away from everything and nothing else brings it back (F needs something chosen first)
  const wholeBtn = btn("Whole scene", "put the whole scene back in view", "", h.whole);
  // the way back to the tour: Basic has no menu to keep it in, and someone who skipped it has nowhere else to look
  const tourBtn = btn("?", "show the four steps again", "q", h.tour);
  // what the Advanced editor is, without naming four things a newcomer has never heard of
  const advBtn = btn("Advanced ▸", "the full editor: every setting of every object, for when this one is not enough", "adv", h.advanced);
  /** what the bar can do right now, and whether anything is waiting to be kept: a button that would do nothing is dim,
   * and Save is marked while something is unsaved (the only sign of it Basic has, having no menus to look in) */
  const setState = (st: { canUndo: boolean; canRedo: boolean; picked: boolean; saved: boolean; note: string }) => {
    undoBtn.disabled = !st.canUndo; redoBtn.disabled = !st.canRedo;
    for (const b of [turnL, turnR, dupBtn, delBtn]) b.disabled = !st.picked;
    saveBtn.classList.toggle("dirty", !st.saved);
    saveBtn.title = st.saved ? "everything here is kept" : `${st.note} — keep it (${mod}S)`;
  };
  const name = el("span", "name", "Build");
  bar.append(
    name,
    undoBtn, redoBtn,
    sep(),
    turnL, turnR,
    sep(),
    dupBtn, delBtn,
    sep(),
    wholeBtn,
    gridBtn,
    phoneBtn, portBtn, landBtn,
    saveBtn,
    btn("▶ Play", "save your changes, then play the game as it is to try what you built (Undo still takes them back after)", "go", h.play),
    ...(h.ready ? [readyBtn] : []),
    el("span", "sp"),
    tourBtn,
    advBtn,
  );
  setGrid(h.grid());
  setPhone(h.phone(), h.shape());
  // On a narrow screen the twelve buttons wrap to a second row, which eats the view and moves everything under the
  // pointer. The words that can be shorter become shorter, and the name at the left goes, which is 120-odd pixels —
  // enough to keep one row down to about 880 (Tyler, 2026-11-19: "bỏ bớt nút, gộp lại"). Every button stays: a button
  // that is not there cannot be found, and the titles say the whole thing in either case.
  const SHORT: [HTMLButtonElement, string, string][] = [
    [dupBtn, "Duplicate", "Copy"], [wholeBtn, "Whole scene", "Show all"], [advBtn, "Advanced ▸", "Advanced"],
    [portBtn, "Portrait", "9:16"], [landBtn, "Landscape", "16:9"],
  ];
  // measured, not a fixed width: the bar long, and short when that does not fit (1040 px was the line until Ready? came;
  // at 1100 Whole scene and Play broke onto two lines and Advanced went off the screen)
  const fit = () => {
    const set = (tight: boolean) => { bar.classList.toggle("tight", tight); name.style.display = tight ? "none" : ""; for (const [b, long, short] of SHORT) b.textContent = tight ? short : long; };
    set(false);
    if (bar.scrollWidth > bar.clientWidth + 1) set(true);
  };
  addEventListener("resize", fit);
  document.body.append(bar, readyBox);
  fit(); requestAnimationFrame(fit); setTimeout(fit, 600); // in the page, where it can be measured, and again once laid out
  return { bar, setGrid, setPhone, setState };
}
