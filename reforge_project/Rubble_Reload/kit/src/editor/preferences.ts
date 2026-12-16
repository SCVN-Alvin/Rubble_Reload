// Kit. Dev only: Re:Forge's Preferences (Edit › Preferences…; Unity's Preferences and Shortcuts Manager). General: the
// loading screen at start. Shortcuts: each command's keys, set again by pressing them; kept in this browser. A key set
// again is turned into the command's own key before the editor hears it (the editor keeps one set of keys); the
// command's old key then does nothing, as in Unity.
import { dockable, type DockApi } from "./floatwin";

const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
/** the commands, with their own keys ("Mod": ⌘ on a Mac, Ctrl elsewhere) */
export const SHORTCUTS: { id: string; label: string; keys: string }[] = [
  { id: "save", label: "Save", keys: "Mod+S" }, { id: "undo", label: "Undo", keys: "Mod+Z" }, { id: "redo", label: "Redo", keys: "Mod+Shift+Z" },
  { id: "copy", label: "Copy", keys: "Mod+C" }, { id: "cut", label: "Cut", keys: "Mod+X" }, { id: "paste", label: "Paste", keys: "Mod+V" },
  { id: "duplicate", label: "Duplicate", keys: "Mod+D" }, { id: "delete", label: "Delete", keys: "Delete" }, { id: "selectAll", label: "Select All", keys: "Mod+A" },
  { id: "rename", label: "Rename", keys: "F2" }, { id: "frame", label: "Frame Selected", keys: "F" }, { id: "ground", label: "Move to Ground", keys: "End" },
  { id: "hand", label: "Hand tool", keys: "Q" }, { id: "move", label: "Move tool", keys: "W" }, { id: "rotate", label: "Rotate tool", keys: "E" },
  { id: "scale", label: "Scale tool", keys: "R" }, { id: "rect", label: "Rect tool", keys: "T" }, { id: "local", label: "Handle: Local / Global", keys: "X" },
  { id: "pivot", label: "Handle: Pivot / Center", keys: "Z" }, { id: "twoD", label: "2D view", keys: "2" }, { id: "isolate", label: "Isolate", keys: "Shift+H" },
  { id: "parent", label: "Create Empty Parent", keys: "Mod+Shift+G" }, { id: "play", label: "Play", keys: "Mod+P" }, { id: "search", label: "Search", keys: "Mod+K" },
];
const KEY = "pk-shortcuts", SPLASH = "pk-pref-splash";
const read = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };
const write = (v: Record<string, string>) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* not kept */ } };
/** whether the loading screen shows at start (General) */
export const splashOn = () => { try { return localStorage.getItem(SPLASH) !== "off"; } catch { return true; } };

/** a key press as keys ("Mod+Shift+S"); null for a modifier alone */
export function keysOf(e: KeyboardEvent): string | null {
  if (["Meta", "Control", "Shift", "Alt"].includes(e.key)) return null;
  const main = e.code.startsWith("Key") ? e.code.slice(3) : e.code.startsWith("Digit") ? e.code.slice(5) : e.key === " " ? "Space" : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  return [(MAC ? e.metaKey : e.ctrlKey) && "Mod", e.shiftKey && "Shift", e.altKey && "Alt", main].filter(Boolean).join("+");
}
/** keys as shown: ⌘ ⇧ ⌥ on a Mac */
export const shown = (k: string) => MAC ? k.replace(/Mod\+/g, "⌘").replace(/Shift\+/g, "⇧").replace(/Alt\+/g, "⌥") : k.replace(/Mod\+/g, "Ctrl+");
let synthetic = false;
/** the keys set again turned into the command's own (before the editor's listeners: installed first) */
export function installShortcuts() {
  addEventListener("keydown", (e) => {
    if (synthetic) return;
    const t = e.target as Element | null; if (t?.closest?.("input, textarea, select, [contenteditable]")) return;
    const k = keysOf(e); if (!k) return;
    const mine = read();
    const asked = SHORTCUTS.find((s) => mine[s.id] === k);
    if (asked) { if (asked.keys !== k) { e.preventDefault(); e.stopImmediatePropagation(); press(asked.keys); } return; }
    // a command's own key, the command moved to other keys: nothing (Unity's)
    if (SHORTCUTS.some((s) => s.keys === k && mine[s.id] && mine[s.id] !== k)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, { capture: true });
}
/** a command's own keys pressed for it */
function press(keys: string) {
  const parts = keys.split("+"), main = parts[parts.length - 1], mod = parts.includes("Mod");
  const code = /^[A-Z]$/.test(main) ? `Key${main}` : /^[0-9]$/.test(main) ? `Digit${main}` : main;
  const key = /^[A-Z]$/.test(main) ? (parts.includes("Shift") ? main : main.toLowerCase()) : main === "Space" ? " " : main;
  synthetic = true;
  try { window.dispatchEvent(new KeyboardEvent("keydown", { key, code, bubbles: true, cancelable: true, metaKey: mod && MAC, ctrlKey: mod && !MAC, shiftKey: parts.includes("Shift"), altKey: parts.includes("Alt") })); }
  finally { synthetic = false; }
}

const CSS = `
.pk-pf { position: fixed; z-index: 15; display: none; flex-direction: column; background: #1b2025; border: 1px solid #3d464f; border-radius: 5px;
  box-shadow: 0 6px 18px rgba(0,0,0,.45); font: 12px system-ui, sans-serif; color: #e8ecef; overflow: hidden; outline: none; }
.pk-pf.on { display: flex; }
.pk-pf .hd { display: flex; align-items: center; gap: 6px; padding: 5px 8px; border-bottom: 1px solid #2c333a; background: #20262c; }
.pk-pf .hd b { font-weight: 600; } .pk-pf .hd .sp { flex: 1; }
.pk-pf .x { font: inherit; background: none; border: 0; color: #8a96a3; cursor: pointer; }
.pk-pf .body { flex: 1; overflow: auto; padding: 8px 10px; display: grid; grid-template-columns: 1fr 130px 56px; gap: 4px 8px; align-content: start; align-items: center; }
.pk-pf h5 { grid-column: 1 / -1; margin: 8px 0 2px; color: #9aa5b0; font: 600 11px system-ui; text-transform: uppercase; letter-spacing: .05em; }
.pk-pf button.k { font: inherit; color: inherit; background: #12161a; border: 1px solid #3d464f; border-radius: 3px; padding: 2px 6px; cursor: pointer; text-align: left; }
.pk-pf button.k.set { border-color: #d39a1c; color: #f0c65a; } .pk-pf button.k.wait { border-color: #5aa8ff; color: #9ad0ff; }
.pk-pf button.sm { font: inherit; color: #8a96a3; background: none; border: 0; cursor: pointer; }
.pk-pf .note { grid-column: 1 / -1; color: #6f7b86; font-size: 11px; }
`;
export interface PreferencesWindow { toggle(on?: boolean): void; isOpen(): boolean }
export function preferencesWindow(h: { status(m: string): void; dock?(): DockApi | null }): PreferencesWindow {
  if (!document.getElementById("pk-pf-css")) { const s = document.createElement("style"); s.id = "pk-pf-css"; s.textContent = CSS; document.head.append(s); }
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const box = el("div", "ed pk-pf"); box.tabIndex = -1;
  const x = el("button", "x", "✕"), hd = el("div", "hd"), body = el("div", "body");
  hd.append(el("b", "", "Preferences"), el("span", "sp"), x); box.append(hd, body); document.body.append(box);
  for (const t of ["pointerdown", "wheel"]) box.addEventListener(t, (e) => e.stopPropagation());
  let waiting: string | null = null;
  const render = () => {
    body.replaceChildren();
    body.append(el("h5", "", "General"));
    const sp = el("input") as HTMLInputElement; sp.type = "checkbox"; sp.checked = splashOn(); sp.setAttribute("aria-label", "Loading screen at start"); sp.style.width = "auto";
    sp.onchange = () => { try { localStorage.setItem(SPLASH, sp.checked ? "on" : "off"); } catch { /* not kept */ } h.status(sp.checked ? "Re:Forge's loading screen shows at start" : "no loading screen at start"); };
    body.append(el("span", "", "Loading screen at start"), sp, el("span"));
    body.append(el("h5", "", "Shortcuts"));
    const mine = read();
    for (const s of SHORTCUTS) {
      const cur = mine[s.id] ?? s.keys, b = el("button", `k${mine[s.id] ? " set" : ""}${waiting === s.id ? " wait" : ""}`, waiting === s.id ? "press the keys…" : shown(cur));
      b.setAttribute("aria-label", `${s.label} shortcut`); b.title = `${s.label}: click, then press the new keys (Escape: as it was)`;
      b.onclick = () => { waiting = s.id; render(); box.focus(); };
      const rs = el("button", "sm", mine[s.id] ? "Reset" : ""); rs.title = `back to ${shown(s.keys)}`; rs.disabled = !mine[s.id];
      rs.onclick = () => { const m = read(); delete m[s.id]; write(m); h.status(`${s.label}: ${shown(s.keys)} again`); render(); };
      body.append(el("span", "", s.label), b, rs);
    }
    const ra = el("button", "sm", "Reset all"); ra.onclick = () => { write({}); h.status("every shortcut as it came"); render(); };
    body.append(el("span"), ra, el("span"));
    body.append(el("div", "note", "Kept in this browser. A command's own key does nothing once it has other keys (Unity's way)."));
  };
  // the keys for the command waiting: pressed here, checked against the others
  box.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (!waiting) return;
    e.preventDefault();
    if (e.key === "Escape") { waiting = null; render(); return; }
    const k = keysOf(e); if (!k) return;
    const m = read(), taken = SHORTCUTS.find((s) => s.id !== waiting && (m[s.id] ?? s.keys) === k);
    const s = SHORTCUTS.find((q) => q.id === waiting)!; waiting = null;
    if (taken) { h.status(`${shown(k)} is ${taken.label}'s: set ${taken.label} to other keys first`); render(); return; }
    if (k === s.keys) delete m[s.id]; else m[s.id] = k;
    write(m); h.status(`${s.label}: ${shown(k)}`); render();
  });
  let open = false;
  const place = dockable({
    id: "preferences", label: "Preferences", box, handle: hd, dock: () => h.dock?.() ?? null,
    defaults: () => ({ x: Math.max(8, innerWidth / 2 - 200), y: 80, w: 400, h: 520 }),
    onClose: () => toggle(false),
  });
  const toggle = (on = !open) => { const was = open; open = on; box.classList.toggle("on", on); if (on && !was) { place.show(); waiting = null; render(); } else if (!on && was) place.hide(); };
  x.onclick = () => toggle(false);
  return { toggle, isOpen: () => open };
}
