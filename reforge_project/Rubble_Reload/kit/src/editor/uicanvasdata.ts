// Kit. Dev only: the Canvas's (uicanvas.ts) rules on the screen UI's data, apart from the page so they are tested as
// plain data (uicanvasdata.test.mjs). 2026-11-30 (review): a panel and its child moved twice, a reparented element's size
// lost, a new element taking a name the game's code registers, sizes of 0 or below saved, the money pill's Show the pill
// left off after a Cut and a Paste.
import type { UiPlace } from "../ui/screenui";

/** the topmost of the chosen: those no panel of which (at any depth) is chosen too. Unity moves, aligns and spreads a
 * parent and its child once: the child goes with its parent, never by itself as well */
export function topmost(ids: string[], parentOf: (id: string) => string | undefined): string[] {
  const chosen = new Set(ids);
  // (a loop in bad data, back to itself: ends there)
  return ids.filter((id) => { for (let p = parentOf(id), n = 0; p && p !== id && n < 20; p = parentOf(p), n++) if (chosen.has(p)) return false; return true; });
}

/** the first free name: `base`, else "base 2", "base 3" … (`taken`: the data's names and the ones the game's code registers) */
export function freeName(base: string, taken: (name: string) => boolean): string {
  let id = base; for (let k = 2; taken(id); k++) id = `${base} ${k}`;
  return id;
}

/** a place under a new parent: what is not where it is (its size, scale, hidden) kept; its anchor and offset the ones
 * given (none: the panel's middle) */
export function reparented(p: UiPlace | undefined, at?: { ax?: number; ay?: number; dx?: number; dy?: number }): UiPlace {
  const { ax: _ax, ay: _ay, dx: _dx, dy: _dy, ...keep } = p ?? {};
  const out: UiPlace = { ...keep, ax: at?.ax ?? 0.5, ay: at?.ay ?? 0.5 };
  if (at?.dx !== undefined && Number.isFinite(at.dx)) out.dx = at.dx;
  if (at?.dy !== undefined && Number.isFinite(at.dy)) out.dy = at.dy;
  return out;
}

/** a typed number as the data may hold it: finite and at least `min`; undefined (the field's default) when there is none */
export function atLeast(n: number | undefined, min: number): number | undefined {
  return n === undefined || !Number.isFinite(n) ? undefined : Math.max(min, n);
}

/** a share of the screen typed in percent (W, H %): empty or 0 none, else at least 1 % (never negative: a mirrored element) */
export function sharePct(n: number | undefined): number | undefined {
  return n === undefined || !Number.isFinite(n) || n === 0 ? undefined : Math.max(1, n) / 100;
}

/** an element's Scale typed: empty or 1 none, else at least 0.01 (0 hides it and what sits in it divides by it) */
export function scaleOf(n: number | undefined): number | undefined {
  return n === undefined || !Number.isFinite(n) || n === 1 ? undefined : Math.max(0.01, n);
}

/** the Money component's Show the pill following a change of the screen UI: "off" when the pill (its root panel) went
 * (Cut, Delete: else the game makes it again), "on" when it came back (a cut one pasted), else null (the director's own
 * choice in the component stays) */
export function pillHud(hadPill: boolean, hasPill: boolean, hudOn: boolean): "off" | "on" | null {
  if (hadPill && !hasPill && hudOn) return "off";
  if (!hadPill && hasPill && !hudOn) return "on";
  return null;
}
