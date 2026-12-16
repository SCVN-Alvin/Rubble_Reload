// Kit. Dev only: the editor's window layouts (Window › Layout; Unity's Layouts): the panels' widths, the Project panel's
// height and tile size, each floating window's place (docked or where it floats) and which windows are open, kept under a
// name and put back; three ready ones (Default, Animation, Big View). A layout is the editor's own keys in this browser
// (localStorage: the panels, the Project dock, `pk-win-*`; sessionStorage: the open windows), so putting one back writes
// them and reloads the page (unsaved edits are saved first, or the switch waits).

export interface Layout { local: Record<string, string>; session: Record<string, string> }

const SAVED = "pk-edit-layouts";
const LOCAL_KEY = (k: string) => k === "pk-edit-panels" || k === "pk-edit-dock" || k === "pk-dock-at" || k.startsWith("pk-win-");
const SESSION_KEYS = ["pk-anim-open", "pk-ator-open", "pk-live-open", "pk-edit-scene-assets", "pk-edit-undo-history", "pk-console", "pk-insp-open"];

/** the ready layouts: Default (as the editor first opens), Animation (its Animation and Animator windows open, a taller
 * Project panel for their tabs), Big View (narrow panels, a short Project panel: the most room for the scene) */
export const BUILT_IN: Record<string, Layout> = {
  Default: { local: {}, session: {} },
  // the character workflow's windows side by side, none over another (the workflow recording, 2026-11-11: the Live
  // window floated over the Animation window): the Animation window docked in the Project panel, the Animator beside the
  // Inspector, the Live Inspector floating at the top right of the view (worked out when the layout is put back)
  get Animation(): Layout {
    const dock = JSON.stringify({ mode: "dock", x: 232, y: 120, w: 700, h: 300 });
    const right = (() => { try { return (JSON.parse(localStorage.getItem("pk-edit-panels") ?? "{}") as { right?: number }).right ?? 330; } catch { return 330; } })();
    return { local: {
      "pk-edit-dock": JSON.stringify({ h: 330, open: true, zoom: 64, pv: 240, pvOpen: false }),
      "pk-win-animation": dock, "pk-win-animator": dock,
      "pk-dock-at": JSON.stringify({ animation: "project", animator: "right" }),
      "pk-win-live": JSON.stringify({ mode: "float", x: Math.max(240, innerWidth - right - 340 - 12), y: 108, w: 340, h: 360 }),
    }, session: { "pk-anim-open": JSON.stringify({ open: true, clip: "" }), "pk-ator-open": "1", "pk-live-open": "1" } }; // (the Animation window keeps { open, clip })
  },
  "Big View": { local: { "pk-edit-panels": JSON.stringify({ left: 200, right: 250 }), "pk-edit-dock": JSON.stringify({ h: 150, open: true, zoom: 56, pv: 200, pvOpen: false }) }, session: {} },
};

const keys = (s: Storage) => { const out: string[] = []; for (let i = 0; i < s.length; i++) { const k = s.key(i); if (k) out.push(k); } return out; };

/** the layout now: the editor's keys as they are */
export function currentLayout(): Layout {
  const local: Record<string, string> = {}, session: Record<string, string> = {};
  try { for (const k of keys(localStorage)) if (LOCAL_KEY(k)) local[k] = localStorage.getItem(k) ?? ""; } catch { /* none kept */ }
  try { for (const k of SESSION_KEYS) { const v = sessionStorage.getItem(k); if (v !== null) session[k] = v; } } catch { /* none kept */ }
  return { local, session };
}
/** a layout put in the browser's keys (the ones it leaves out back to their defaults); the page reloads to show it */
export function writeLayout(l: Layout) {
  try { for (const k of keys(localStorage)) if (LOCAL_KEY(k)) localStorage.removeItem(k); for (const [k, v] of Object.entries(l.local)) localStorage.setItem(k, v); } catch { /* not kept */ }
  try { for (const k of SESSION_KEYS) sessionStorage.removeItem(k); for (const [k, v] of Object.entries(l.session)) sessionStorage.setItem(k, v); } catch { /* not kept */ }
}
export function savedLayouts(): Record<string, Layout> { try { return JSON.parse(localStorage.getItem(SAVED) ?? "{}") as Record<string, Layout>; } catch { return {}; } }
export function saveLayout(name: string, l: Layout) { const all = savedLayouts(); all[name] = l; try { localStorage.setItem(SAVED, JSON.stringify(all)); } catch { /* not kept */ } }
export function deleteLayout(name: string) { const all = savedLayouts(); delete all[name]; try { localStorage.setItem(SAVED, JSON.stringify(all)); } catch { /* not kept */ } }
export function layoutByName(name: string): Layout | null { return BUILT_IN[name] ?? savedLayouts()[name] ?? null; }
