// Kit. Dev only: the Undo History window (Window › Undo History; Unity's Edit › Undo History, Unreal's): every step the
// edit mode can undo, oldest first, the current one marked, the steps undone (redo) after it in grey; a click on a step
// undoes or redoes to it (a step saved with the layout file stops the walk there: it reloads the page).
import { dockable, type DockApi } from "./floatwin";

export interface UndoHistoryHost {
  /** the steps' names: the ones done (oldest first) and the ones undone (the next to redo first) */
  list(): { done: string[]; undone: string[] };
  /** undo or redo until `done` steps are done */
  goTo(done: number): void;
  dock?(): DockApi | null;
}
export interface UndoHistoryWindow { toggle(on?: boolean): void; isOpen(): boolean }

const CSS = `
.pk-uh { position: fixed; z-index: 14; display: none; flex-direction: column; background: #1b2025; border: 1px solid #3d464f; border-radius: 5px;
  box-shadow: 0 6px 18px rgba(0,0,0,.45); font: 12px system-ui, sans-serif; color: #e8ecef; overflow: hidden; outline: none; }
.pk-uh.on { display: flex; }
.pk-uh .hd { display: flex; align-items: center; gap: 6px; padding: 5px 8px; border-bottom: 1px solid #2c333a; background: #20262c; }
.pk-uh .hd b { font-weight: 600; } .pk-uh .hd .sp { flex: 1; } .pk-uh .hd .n { color: #8a96a3; }
.pk-uh .x { font: inherit; background: none; border: 0; color: #8a96a3; cursor: pointer; }
.pk-uh .body { flex: 1; overflow: auto; padding: 4px 0; }
.pk-uh .st { display: flex; gap: 8px; padding: 3px 10px; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pk-uh .st:hover { background: #2c333a; }
.pk-uh .st .i { color: #8a96a3; width: 22px; text-align: right; flex: none; }
.pk-uh .st.cur { background: #2c4a6a; } .pk-uh .st.cur .i::before { content: "▶ "; color: #9ad0ff; }
.pk-uh .st.redo { color: #6f7a85; font-style: italic; }
.pk-uh .none { color: #8a96a3; padding: 10px; }
`;

export function undoHistoryWindow(h: UndoHistoryHost): UndoHistoryWindow {
  if (!document.getElementById("pk-uh-css")) { const s = document.createElement("style"); s.id = "pk-uh-css"; s.textContent = CSS; document.head.append(s); }
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const box = el("div", "ed pk-uh"); box.tabIndex = -1;
  const count = el("span", "n"), x = el("button", "x", "✕"), hd = el("div", "hd"), body = el("div", "body");
  x.title = "close the Undo History";
  hd.append(el("b", "", "Undo History"), count, el("span", "sp"), x);
  box.append(hd, body); document.body.append(box);
  for (const t of ["pointerdown", "wheel", "keydown"]) box.addEventListener(t, (e) => e.stopPropagation());

  let shown = "";
  const render = () => {
    const { done, undone } = h.list(), key = JSON.stringify([done, undone]);
    if (key === shown) return; shown = key;
    count.textContent = `${done.length} done${undone.length ? ` · ${undone.length} undone` : ""}`;
    body.replaceChildren();
    const row = (label: string, i: number, cls: string, target: number, title: string) => {
      const r = el("div", `st ${cls}`); r.append(el("span", "i", i ? String(i) : ""), el("span", "", label)); r.title = title;
      r.onclick = () => h.goTo(target); body.append(r);
    };
    row("(the page as it opened, or the last save's reload)", 0, done.length === 0 ? "cur" : "", 0, "undo everything listed");
    done.forEach((l, i) => row(l, i + 1, i === done.length - 1 ? "cur" : "", i + 1, i === done.length - 1 ? "the current step" : `undo back to here (${done.length - i - 1} step${done.length - i - 1 === 1 ? "" : "s"})`));
    undone.forEach((l, i) => row(l, done.length + i + 1, "redo", done.length + i + 1, `redo up to here (${i + 1} step${i ? "s" : ""})`));
    (body.querySelector(".cur") as HTMLElement | null)?.scrollIntoView({ block: "nearest" });
  };
  let open = false, timer = 0;
  const KEY = "pk-edit-undo-history";
  const place = dockable({
    id: "undo-history", label: "Undo History", box, handle: hd, dock: () => h.dock?.() ?? null,
    defaults: () => ({ x: Math.max(8, innerWidth - 300 - 330), y: 90, w: 300, h: 380 }),
    onClose: () => toggle(false),
  });
  const toggle = (on = !open) => {
    const was = open; open = on; box.classList.toggle("on", on);
    if (on && !was) { place.show(); shown = ""; render(); timer = window.setInterval(render, 300); }
    else if (!on && was) { place.hide(); clearInterval(timer); }
    try { sessionStorage.setItem(KEY, open ? "1" : "0"); } catch { /* not kept */ }
  };
  x.onclick = () => toggle(false);
  try { if (sessionStorage.getItem(KEY) === "1") setTimeout(() => toggle(true), 300); } catch { /* closed */ }
  return { toggle, isOpen: () => open };
}
