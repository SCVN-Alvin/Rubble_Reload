// Kit. Dev only: Unity's Gizmos menu for the edit mode's Scene view. One switch for all of them (Unity's Gizmos button)
// and one per kind (its dropdown's list), the FX icons' size (its Icon size slider) and their names; kept in this browser.
// The editor's helpers read `gizmoOn(kind)` as they draw (the outline, the colliders, the icons, the particle shapes, the
// routes, the camera footprints); the Game view and the game never draw any of them.

import { editMode } from "./basic";

export type GizmoKind = "outline" | "colliders" | "icons" | "names" | "particles" | "routes" | "shots" | "navgrid";

/** the menu's rows, in Unity's order of things: what it draws, said plainly */
export const GIZMO_ROWS: [GizmoKind, string, string][] = [
  ["outline", "Selection Outline", "the orange outline round what is selected"],
  ["colliders", "Colliders and zones", "the wire boxes and circles of the colliders, trigger zones and walls (also the toolbar's Zones)"],
  ["icons", "FX icons", "the particle icon at each FX object (a click selects it)"],
  ["names", "Icon names", "the FX object's name beside its icon"],
  ["particles", "Particle shapes", "a selected FX object's emitter shape and its particles outlined"],
  ["routes", "Component routes", "a selected component's route through its points (a customer's way in, a guide's targets)"],
  ["shots", "Camera shots", "the camera shots' footprints on the ground"],
  ["navgrid", "Nav Grid", "where the components' walkers (a helper, an enemy) can go: blue cells over the floor, the walls and a walker's width round them left out (Unity's NavMesh display); off until turned on"],
];
/** the kinds off until turned on (Unity's NavMesh display is the Navigation window's): their own list, `on` */
const OPT_IN: GizmoKind[] = ["navgrid"];

const KEY = "pk-edit-gizmos";
interface State { all: boolean; off: GizmoKind[]; on: GizmoKind[]; icon: number }
let st: State = { all: true, off: [], on: [], icon: 20 };
try { const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<State> | null; if (s) st = { all: s.all !== false, off: Array.isArray(s.off) ? s.off : [], on: Array.isArray(s.on) ? s.on : [], icon: typeof s.icon === "number" ? s.icon : 20 }; } catch { /* the defaults */ }
const subs = new Set<() => void>();
const changed = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* this page only */ } for (const f of subs) f(); };

/** is this kind drawn now: its own switch on and the Gizmos switch on (Basic has no Gizmos menu: there it always is, so a
 * switch left off in the Advanced editor never hides Basic's outline or icons) */
export const gizmoOn = (k: GizmoKind) => OPT_IN.includes(k) ? st.all && st.on.includes(k) && editMode() !== "basic" : editMode() === "basic" || (st.all && !st.off.includes(k));
/** its own switch (whatever the Gizmos switch says) */
export const gizmoOwn = (k: GizmoKind) => OPT_IN.includes(k) ? st.on.includes(k) : !st.off.includes(k);
export const gizmosAll = () => st.all;
export const setGizmosAll = (on: boolean) => { if (st.all !== on) { st.all = on; changed(); } };
export const setGizmo = (k: GizmoKind, on: boolean) => {
  if (OPT_IN.includes(k)) { if (st.on.includes(k) === on) return; st.on = on ? [...st.on, k] : st.on.filter((x) => x !== k); changed(); return; }
  const has = st.off.includes(k); if (on === !has) return; st.off = on ? st.off.filter((x) => x !== k) : [...st.off, k]; changed(); };
/** the FX icons' size in pixels (Unity's Icon size slider), 12 to 40 */
export const iconSize = () => st.icon;
export const setIconSize = (px: number) => { const v = Math.max(12, Math.min(40, Math.round(px))); if (v !== st.icon) { st.icon = v; changed(); } };
/** called after any change; returns its unsubscribe */
export const onGizmos = (f: () => void) => { subs.add(f); return () => subs.delete(f); };
