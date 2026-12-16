// Kit. Dev only: Unity's floating and docked editor windows, for the edit mode's Animation and Animator windows.
// A window floats over the view: its title bar drags it, its lower right corner resizes it; dragged over the Project
// panel (lit while it is there) and let go, it docks there as a tab beside Project; its tab (or its title bar) dragged out
// of the panel floats it again. Where each window is (floating: its place and size; docked) is kept in this browser.

/** the Project panel's tabs (project.ts), where a window docks */
export interface DockApi {
  /** a window's element shown as a tab of the panel (its label, a press on the tab, its ✕) */
  add(id: string, label: string, el: HTMLElement, onTabDown: (e: PointerEvent) => void, onClose: () => void): void;
  remove(id: string): void;
  /** that tab shown (the panel opened if it was folded) */
  show(id: string): void;
  /** the point is over the panel (a window let go there docks) */
  over(x: number, y: number): boolean;
  /** the panel lit as the place a window docks */
  mark(on: boolean): void;
  /** the places a window can dock in (a hub's), for its title's right-click; `on`: the one holding that window now */
  places?(win: string): { id: string; label: string; on: boolean }[];
  /** the next add docks there (a choice from that menu, not a drop) */
  prefer?(place: string): void;
}
type Place = { mode: "float" | "dock"; x: number; y: number; w: number; h: number };
export interface Dockable { show(): void; hide(): void; docked(): boolean }

const CSS = `
.pk-float { resize: both; min-width: 320px; min-height: 140px; box-sizing: border-box; }
.pk-float .pk-drag { cursor: move; user-select: none; }
.pk-docked { position: static !important; width: 100% !important; height: 100% !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; resize: none !important; inset: auto !important; }
`;

export function dockable(o: {
  id: string; label: string; box: HTMLElement;
  /** the window's title bar: a press there (not on its buttons and fields) drags the window */
  handle: HTMLElement;
  /** the window stays where it is: no drag, no right-click menu, and no tooltip about either. For a screen with no
   * menu to put it back from — Basic, where this column is the only place to pick anything (Tyler, 2026-11-19). */
  fixed?: boolean;
  dock: () => DockApi | null;
  /** its first place, floating */
  defaults: () => { x: number; y: number; w: number; h: number };
  /** its ✕ on the tab: closed */
  onClose: () => void;
}): Dockable {
  if (!document.getElementById("pk-float-css")) { const s = document.createElement("style"); s.id = "pk-float-css"; s.textContent = CSS; document.head.append(s); }
  const KEY = `pk-win-${o.id}`;
  let place: Place = { mode: "float", ...o.defaults() };
  try { const k = JSON.parse(localStorage.getItem(KEY) ?? "null") as Place | null; if (k && (k.mode === "float" || k.mode === "dock")) place = k; } catch { /* the default */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(place)); } catch { /* this page only */ } };
  let shown = false, docked = false;
  if (!o.fixed) {
    o.handle.classList.add("pk-drag");
    o.handle.title = o.handle.title || "drag to move the window; let go over the Project panel or the Inspector to dock it there as a tab; right-click: dock, float or close";
  }

  // floating: its place and size kept on screen (a smaller window since: moved back in)
  const applyFloat = () => {
    const w = Math.max(320, Math.min(place.w, innerWidth - 16)), h = Math.max(140, Math.min(place.h, innerHeight - 40));
    const x = Math.max(4, Math.min(place.x, innerWidth - 80)), y = Math.max(4, Math.min(place.y, innerHeight - 40));
    o.box.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
  };
  const toFloat = () => {
    if (docked) { o.dock()?.remove(o.id); docked = false; }
    o.box.classList.remove("pk-docked"); o.box.classList.add("pk-float");
    if (o.box.parentElement !== document.body) document.body.append(o.box);
    applyFloat();
  };
  const toDock = (): boolean => {
    const d = o.dock(); if (!d) return false;
    o.box.classList.remove("pk-float"); o.box.classList.add("pk-docked"); o.box.style.cssText = "";
    d.add(o.id, o.label, o.box, (e) => drag(e, true), () => o.onClose());
    d.show(o.id); docked = true;
    return true;
  };
  // the size a user gives it by its corner, kept
  new ResizeObserver(() => {
    if (!shown || docked) return;
    const r = o.box.getBoundingClientRect();
    if (r.width > 0 && (Math.round(r.width) !== Math.round(place.w) || Math.round(r.height) !== Math.round(place.h))) { place.w = r.width; place.h = r.height; keep(); }
  }).observe(o.box);
  addEventListener("resize", () => { if (shown && !docked) applyFloat(); });

  // a drag by the title bar (or the tab): it floats under the pointer; over the Project panel, let go, it docks
  const drag = (e: PointerEvent, fromTab = false) => {
    if (e.button !== 0) return;
    const t = e.target as HTMLElement;
    if (!fromTab && t.closest("button, input, select, label, textarea, .tabs")) return;
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY;
    let started = false, dx = 0, dy = 0;
    const d = o.dock();
    const mv = (m: PointerEvent) => {
      if (!started) {
        if (Math.hypot(m.clientX - sx, m.clientY - sy) < 6) return;
        started = true;
        if (docked) { place.x = m.clientX - 80; place.y = m.clientY - 12; place.mode = "float"; toFloat(); }
        const r = o.box.getBoundingClientRect(); dx = m.clientX - r.left; dy = m.clientY - r.top;
      }
      place.x = m.clientX - dx; place.y = m.clientY - dy; applyFloat();
      d?.mark(!!d.over(m.clientX, m.clientY));
    };
    const up = (u: PointerEvent) => {
      removeEventListener("pointermove", mv); removeEventListener("pointerup", up);
      if (!started) return;
      d?.mark(false);
      if (d?.over(u.clientX, u.clientY) && toDock()) place.mode = "dock"; else place.mode = "float";
      keep();
    };
    addEventListener("pointermove", mv); addEventListener("pointerup", up);
  };
  if (!o.fixed) o.handle.addEventListener("pointerdown", (e) => drag(e));
  // a right-click on the title bar (Unity's tab menu): dock it in a place by name, float it, close it; for whoever does
  // not drag windows about
  let menuEl: HTMLElement | null = null;
  const closeMenu = () => { menuEl?.remove(); menuEl = null; removeEventListener("pointerdown", outside, true); };
  const outside = (e: PointerEvent) => { if (menuEl && !menuEl.contains(e.target as Node)) closeMenu(); };
  o.handle.addEventListener("contextmenu", (e) => {
    if (o.fixed) return;
    if ((e.target as HTMLElement).closest("input, select, textarea")) return;
    e.preventDefault(); e.stopPropagation(); closeMenu();
    const d = o.dock(), m = document.createElement("div"); m.className = "ed pk-dockmenu";
    m.style.cssText = `position:fixed;z-index:60;left:${e.clientX}px;top:${e.clientY}px;min-width:190px;padding:4px 0;background:#1b2025;border:1px solid #4a545e;border-radius:6px;box-shadow:0 8px 22px rgba(0,0,0,.5);font:12px system-ui,sans-serif;color:#e8ecef`;
    const item = (label: string, run: (() => void) | null, on = false) => {
      const b = document.createElement("button"); b.textContent = (on ? "✓ " : "   ") + label; b.disabled = !run;
      b.style.cssText = "display:block;width:100%;text-align:left;font:inherit;color:inherit;background:none;border:0;padding:4px 12px;cursor:pointer" + (run ? "" : ";opacity:.45;cursor:default");
      b.onmouseenter = () => { if (run) b.style.background = "#2c4a6a"; }; b.onmouseleave = () => { b.style.background = "none"; };
      b.onclick = () => { closeMenu(); run?.(); }; m.append(b);
    };
    const places = d ? d.places?.(o.id) ?? [{ id: "", label: "Dock in the Project panel", on: docked }] : [];
    for (const p of places) item(p.label, p.on ? null : () => { d!.prefer?.(p.id); if (toDock()) { place.mode = "dock"; keep(); } }, p.on);
    item("Float", docked ? () => { place.mode = "float"; place.x = Math.max(8, e.clientX - 120); place.y = Math.max(8, e.clientY - 12); toFloat(); keep(); } : null, !docked);
    const hr = document.createElement("hr"); hr.style.cssText = "border:0;border-top:1px solid #3d464f;margin:4px 0"; m.append(hr);
    item("Close", () => o.onClose());
    m.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    document.body.append(m); menuEl = m;
    const r = m.getBoundingClientRect(); if (r.right > innerWidth - 4) m.style.left = `${Math.max(4, innerWidth - r.width - 4)}px`; if (r.bottom > innerHeight - 4) m.style.top = `${Math.max(4, innerHeight - r.height - 4)}px`;
    addEventListener("pointerdown", outside, true);
  });

  return {
    show() { shown = true; if (place.mode === "dock" && toDock()) return; toFloat(); },
    hide() { shown = false; if (docked) { o.dock()?.remove(o.id); docked = false; o.box.classList.remove("pk-docked"); document.body.append(o.box); } },
    docked: () => docked,
  };
}

/** several places a window docks (the Project panel's tabs, the right panel's beside the Inspector) as one: the place under
 * the pointer takes the window when it is let go there, and each window docks again where it was last (kept in this
 * browser) */
export function dockHub(targets: () => { id: string; api: DockApi; label?: string }[]): DockApi {
  const KEY = "pk-dock-at";
  let at: Record<string, string> = {};
  try { at = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, string>; } catch { /* none kept */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(at)); } catch { /* this page only */ } };
  let over: string | null = null; // the place under the pointer at the last check (a drag's end docks there)
  const holder = new Map<string, string>(); // window → the place it is docked in now
  const of = (id: string | null | undefined) => targets().find((t) => t.id === id)?.api ?? null;
  return {
    add(id, label, el, onTabDown, onClose) {
      const t = targets(), place = (over && t.some((x) => x.id === over) ? over : null) ?? (at[id] && t.some((x) => x.id === at[id]) ? at[id] : t[0]?.id);
      if (!place) return;
      const was = holder.get(id); if (was && was !== place) of(was)?.remove(id);
      of(place)!.add(id, label, el, onTabDown, onClose); holder.set(id, place);
      if (at[id] !== place) { at[id] = place; keep(); }
      over = null;
    },
    remove(id) { of(holder.get(id))?.remove(id); holder.delete(id); },
    show(id) { of(holder.get(id))?.show(id); },
    over(x, y) { over = targets().find((t) => t.api.over(x, y))?.id ?? null; return !!over; },
    mark(on) { for (const t of targets()) t.api.mark(on && t.id === over); },
    places: (win) => targets().map((t) => ({ id: t.id, label: t.label ?? t.id, on: holder.get(win) === t.id })),
    prefer(place) { over = place; },
  };
}
