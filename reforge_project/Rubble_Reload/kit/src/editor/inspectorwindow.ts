// Kit. Dev only: a second Inspector, pinned (Unity's locked Inspector: Window › Inspector, its 🔒): it keeps showing the
// object it was opened on while the selection goes elsewhere, so a value can be read or set on one object while another is
// worked on (a character's place while its clip's bones are picked, the camera's while the scene is laid out). Its
// Transform is edited here (one undo step each, as the Inspector's own); the rest is shown as the Inspector has it, and a
// click on its name selects it there. Unlocked, it follows the selection. Floats or docks as the Animation window does.
import { Quaternion } from "@babylonjs/core/Maths/math.vector";
import { dockable, type DockApi } from "./floatwin";
import type { TRS } from "./serialize";

export interface PinInfo {
  name: string; path: string; active: boolean; trs: TRS;
  /** its renderer's material (first slot) and the project's materials, when it has a mesh to take one */
  material?: { now: string | null; all: string[] };
  /** what the Inspector shows besides the Transform: its sections' lines */
  rows: { section: string; label: string; value: string }[];
}
export interface PinHost {
  selected(): { path: string; name: string } | null;
  info(path: string): PinInfo | null;
  /** the object's local Transform set (one undo step) */
  setTransform(path: string, trs: TRS): void;
  /** its Active (saved default) set, and its material set (one undo step each, as the Inspector's own) */
  setActive?(path: string, on: boolean): void;
  setMaterial?(path: string, name: string): void;
  select(path: string): void;
  frame(path: string): void;
  status(msg: string): void;
  dock?(): DockApi | null;
}
export interface PinWindow { toggle(on?: boolean): void; isOpen(): boolean; shown(): string | null; locked(): boolean; setLocked(on: boolean): void; onToggle?: (on: boolean) => void }

const DEG = 180 / Math.PI;
const CSS = `
.pk-pin { position: fixed; z-index: 14; display: none; flex-direction: column; background: #1b2025; border: 1px solid #3d464f; border-radius: 5px;
  box-shadow: 0 6px 18px rgba(0,0,0,.45); font: 12px system-ui, sans-serif; color: #e8ecef; overflow: hidden; outline: none; }
.pk-pin.on { display: flex; }
.pk-pin .hd { display: flex; align-items: center; gap: 6px; padding: 5px 8px; border-bottom: 1px solid #2c333a; background: #20262c; }
.pk-pin .hd b { font-weight: 600; } .pk-pin .hd .sp { flex: 1; }
.pk-pin .hd .who { color: #9ad0ff; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 160px; }
.pk-pin .hd .who:hover { text-decoration: underline; }
.pk-pin button { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 7px; cursor: pointer; }
.pk-pin button:hover { background: #36404a; } .pk-pin button.on { background: #3a6ea5; border-color: #4f86c0; } .pk-pin .x { background: none; border: 0; color: #8a96a3; }
.pk-pin .body { flex: 1; overflow: auto; padding: 6px 8px; }
.pk-pin .path { color: #8a96a3; font-size: 11px; margin-bottom: 6px; word-break: break-all; }
.pk-pin .sec { color: #c9a64a; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; margin: 10px 0 4px; }
.pk-pin .tr { display: grid; grid-template-columns: 62px repeat(3, minmax(0, 1fr)); gap: 4px; align-items: center; margin: 2px 0; }
.pk-pin .tr input { font: inherit; color: inherit; background: #12161a; border: 1px solid #3d464f; border-radius: 3px; padding: 2px 4px; min-width: 0; width: 100%; box-sizing: border-box; }
.pk-pin .kv { display: grid; grid-template-columns: 90px minmax(0, 1fr); gap: 3px 6px; }
.pk-pin .kv span:nth-child(odd) { color: #9aa5b0; } .pk-pin .kv span:nth-child(even) { overflow-wrap: anywhere; }
.pk-pin .none { color: #8a96a3; padding: 10px 2px; }
`;

export function inspectorWindow(h: PinHost): PinWindow {
  if (!document.getElementById("pk-pin-css")) { const s = document.createElement("style"); s.id = "pk-pin-css"; s.textContent = CSS; document.head.append(s); }
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const box = el("div", "ed pk-pin"); box.tabIndex = -1;
  const lockBtn = el("button", "lock", "🔒"), who = el("span", "who", "—"), frameBtn = el("button", "", "Frame"), x = el("button", "x", "✕");
  lockBtn.title = "Lock: keep showing this object whatever is selected (Unity's locked Inspector); off: it follows the selection";
  who.title = "select it (the Inspector shows it too)"; frameBtn.title = "frame it in the Scene view";
  x.title = "close this Inspector";
  const hd = el("div", "hd"); hd.append(el("b", "", "Inspector"), lockBtn, who, el("span", "sp"), frameBtn, x);
  const body = el("div", "body");
  box.append(hd, body); document.body.append(box);
  for (const t of ["pointerdown", "wheel", "keydown"]) box.addEventListener(t, (e) => e.stopPropagation());

  const KEY = "pk-insp-open";
  let open = false, lock = true, pinned: string | null = null, built = "", timer = 0, restoring = false;
  let fields: Record<"pos" | "rot" | "scl", HTMLInputElement[]> | null = null, kvs: HTMLElement | null = null, rowsKey = "", activeEl: HTMLInputElement | null = null, matEl: HTMLSelectElement | null = null, matKey = "";
  const keep = () => { try { sessionStorage.setItem(KEY, JSON.stringify({ open, lock, path: pinned })); } catch { /* this page only */ } };
  const shownPath = () => (lock ? pinned : h.selected()?.path ?? null);
  const showLock = () => { lockBtn.textContent = lock ? "🔒" : "🔓"; lockBtn.classList.toggle("on", lock); };

  const build = (info: PinInfo | null, p: string | null) => {
    body.textContent = ""; fields = null; kvs = null; rowsKey = ""; activeEl = null; matEl = null; matKey = "";
    if (!p) { body.append(el("div", "none", "Select an object: this Inspector shows it, and keeps it when locked (🔒).")); return; }
    if (!info) { body.append(el("div", "none", `${p.split("/").pop()} is not in the scene any more. Unlock (🔓) to follow the selection.`)); return; }
    body.append(el("div", "path", info.path));
    // Active (its saved default), a box as the Inspector's
    const act = el("label", "act"); act.style.cssText = "display:flex;gap:6px;align-items:center;color:#c9d1d8";
    activeEl = el("input") as HTMLInputElement; activeEl.type = "checkbox"; activeEl.className = "active";
    activeEl.onchange = () => { const p = shownPath(); if (p) h.setActive?.(p, activeEl!.checked); };
    act.append(activeEl, "Active"); if (!h.setActive) activeEl.disabled = true; body.append(act);
    body.append(el("div", "sec", "Local transform"));
    const make = (k: "pos" | "rot" | "scl", label: string) => {
      const row = el("div", "tr"); row.append(el("span", "", label));
      const list = [0, 1, 2].map((ax) => { const i = el("input") as HTMLInputElement; i.type = "number"; i.step = k === "rot" ? "1" : "0.01"; i.className = `${k}${ax}`; i.setAttribute("aria-label", `${label.replace(" °", "")} ${"XYZ"[ax]}`); row.append(i); return i; });
      body.append(row); return list;
    };
    fields = { pos: make("pos", "Position"), rot: make("rot", "Rotation °"), scl: make("scl", "Scale") };
    for (const list of Object.values(fields)) for (const i of list) i.onchange = () => commit();
    // its material (a mesh's first slot), chosen from the project's
    if (info.material && h.setMaterial) {
      body.append(el("div", "sec", "Mesh Renderer"));
      const row = el("div", "tr"); row.style.gridTemplateColumns = "62px minmax(0, 1fr)";
      matEl = el("select") as HTMLSelectElement; matEl.className = "mat"; matEl.style.cssText = "font:inherit;color:inherit;background:#12161a;border:1px solid #3d464f;border-radius:3px;min-width:0";
      matEl.onchange = () => { const p = shownPath(); if (p && matEl!.value) h.setMaterial!(p, matEl!.value); };
      row.append(el("span", "", "Material"), matEl); body.append(row);
    }
    kvs = el("div", ""); body.append(kvs);
  };
  const shownValues = (trs: TRS) => { const e = new Quaternion(trs.rot[0], trs.rot[1], trs.rot[2], trs.rot[3]).toEulerAngles(); return { pos: trs.pos, rot: [e.x * DEG, e.y * DEG, e.z * DEG], scl: trs.scl }; };
  const r = (v: number) => String(Math.round(v * 1000) / 1000);
  const commit = () => {
    const p = shownPath(); if (!p || !fields) return;
    const v = (k: "pos" | "rot" | "scl") => fields![k].map((i) => Number(i.value));
    if ([...v("pos"), ...v("rot"), ...v("scl")].some((n) => !Number.isFinite(n))) return;
    const e = v("rot").map((d) => d / DEG), q = Quaternion.FromEulerAngles(e[0], e[1], e[2]);
    h.setTransform(p, { pos: v("pos"), rot: [q.x, q.y, q.z, q.w], scl: v("scl") });
  };
  const tick = () => {
    if (!open) return;
    const p = shownPath(), info = p ? h.info(p) : null;
    const key = `${p}|${!!info}`;
    if (key !== built) { built = key; build(info, p); }
    who.textContent = info ? info.name : p ? p.split("/").pop()! : "nothing selected";
    if (!info || !fields || !kvs) return;
    if (activeEl && document.activeElement !== activeEl) activeEl.checked = info.active;
    if (matEl && info.material && document.activeElement !== matEl) {
      const k = info.material.all.join("|");
      if (k !== matKey) { matKey = k; matEl.textContent = ""; for (const n of info.material.all) matEl.append(new Option(n, n)); }
      matEl.value = info.material.now ?? "";
    }
    const vals = shownValues(info.trs);
    for (const k of ["pos", "rot", "scl"] as const) fields[k].forEach((i, ax) => { if (document.activeElement !== i) i.value = r(vals[k][ax]); });
    const rk = JSON.stringify(info.rows);
    if (rk !== rowsKey) {
      rowsKey = rk; kvs.textContent = "";
      let sec = "";
      let grid: HTMLElement | null = null;
      for (const row of info.rows) {
        if (row.section !== sec) { sec = row.section; kvs.append(el("div", "sec", sec)); grid = el("div", "kv"); kvs.append(grid); }
        grid!.append(el("span", "", row.label), el("span", "", row.value));
      }
    }
  };
  lockBtn.onclick = () => { win.setLocked(!lock); };
  who.onclick = () => { const p = shownPath(); if (p) h.select(p); };
  frameBtn.onclick = () => { const p = shownPath(); if (p) h.frame(p); };
  x.onclick = () => win.toggle(false);

  const win: PinWindow = {
    toggle(on = !open) {
      const was = open; open = on; box.classList.toggle("on", on);
      if (on && !was) {
        // opened on the selection, locked on it (with nothing selected: unlocked, it follows the next one); a reload puts
        // back what it showed before
        if (!restoring || !pinned || !h.info(pinned)) { const sel = h.selected()?.path ?? null; if (sel || !restoring) { pinned = sel; lock = !!sel; } }
        restoring = false;
        showLock(); built = ""; place.show(); tick(); timer = window.setInterval(tick, 200);
        h.status(pinned && lock ? `Inspector locked on ${pinned.split("/").pop()}: it stays on it whatever is selected (🔓 to follow the selection)` : "Inspector: it follows the selection (🔒 keeps the object shown)");
      } else if (!on && was) { place.hide(); clearInterval(timer); }
      keep(); win.onToggle?.(on);
    },
    isOpen: () => open,
    shown: () => (open ? shownPath() : null),
    locked: () => lock,
    setLocked(on) {
      if (on) { pinned = shownPath() ?? h.selected()?.path ?? null; if (!pinned) { h.status("select an object to lock this Inspector on it"); return; } }
      lock = on; showLock(); built = ""; tick(); keep();
      h.status(on ? `Inspector locked on ${pinned!.split("/").pop()}` : "Inspector unlocked: it follows the selection");
    },
  };
  const place = dockable({
    id: "inspector", label: "Pinned Inspector", box, handle: hd, dock: () => h.dock?.() ?? null,
    // its first place: beside the Inspector (left of the right panel), not over it
    defaults: () => { const r = document.querySelector(".ed-right")?.getBoundingClientRect(); return { x: Math.max(8, (r?.left ?? innerWidth - 340) - 300 - 16), y: 90, w: 300, h: 420 }; },
    onClose: () => win.toggle(false),
  });
  try {
    const k = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { open: boolean; lock: boolean; path: string | null } | null;
    if (k?.open) { pinned = k.path; setTimeout(() => { restoring = true; win.toggle(true); if (!k.lock) win.setLocked(false); }, 400); }
  } catch { /* closed */ }
  return win;
}
