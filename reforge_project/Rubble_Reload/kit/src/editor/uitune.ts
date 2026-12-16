// Kit. Dev only: assets/ui.json written from the page's screen UI data (the editor's Save, and Basic's Texts in the
// play-test). The screen UI is placed, sized and animated in the editor's Canvas (its Game view, on a phone); the
// play-test's UI button and the Device page's bring the editor back there (CANVAS_KEY). (The play-test's own UI tuner,
// D-177 G5, was folded into the Canvas: Tyler, 2026-11-29, one place to edit the screen UI.)
import { screenUi, type UiEntry, type UiPlace } from "../ui/screenui";

/** sessionStorage: the editor opens on the Canvas in the Game view, on this phone shape when one is given */
export const CANVAS_KEY = "pk-open-canvas";

/** assets/ui.json written from the page's screen UI data: the placements, texts and colours that differ from the code's
 * (the UI tuner's Save, and Basic's Texts in the play-test) */
export async function saveUiFile(): Promise<{ ok: boolean; error?: string }> {
  const text = uiFileText();
  try {
    const r = await fetch("/__edit/save", { method: "POST", headers: { "x-pk-edit": "1", "content-type": "application/json" }, body: JSON.stringify({ id: `ui-${Date.now()}`, quiet: true, writes: [{ file: "ui", text }] }) });
    const j = await r.json() as { ok: boolean; error?: string };
    return j.ok ? { ok: true } : { ok: false, error: j.error ?? "not saved" };
  } catch (err) { return { ok: false, error: (err as Error).message }; }
}
/** assets/ui.json's text from the page's screen UI data (what differs from the code's; the editor's own Save writes it with
 * the scene's other files) */
export function uiFileText(): string {
  const out: Record<string, UiEntry> = {};
  for (const [id, e] of Object.entries(screenUi.data.elements)) {
    const clean = (p?: UiPlace) => { if (!p) return undefined; const q: UiPlace = {}; if (p.ax !== undefined) q.ax = p.ax; if (p.ay !== undefined) q.ay = p.ay; if (p.dx) q.dx = p.dx; if (p.dy) q.dy = p.dy; if (p.w) q.w = p.w; if (p.h) q.h = p.h; if (p.scale && p.scale !== 1 && !p.w && !p.h) q.scale = p.scale; if (p.hidden) q.hidden = true;
      // (its pivot, rotation and stretching anchors with their margins)
      if (p.pivot && (p.pivot[0] !== 0.5 || p.pivot[1] !== 0.5)) q.pivot = p.pivot; if (p.rot) q.rot = p.rot;
      if (p.stretch) { q.stretch = p.stretch; for (const k of ["l", "r", "t", "b"] as const) if (p[k]) q[k] = p[k]; }
      return Object.keys(q).length ? q : undefined; };
    // every key kept (its animation, its safe area, whatever the screen UI learns next), the places tidied
    const v: UiEntry = { ...e, place: clean(e.place), portrait: clean(e.portrait), landscape: clean(e.landscape) };
    for (const k of Object.keys(v) as (keyof UiEntry)[]) if (v[k] === undefined) delete v[k];
    if (Object.keys(v).length) out[id] = v;
  }
  // never a NaN or an Infinity written (JSON makes them null, which the screen UI reads as 0 or worse; 2026-11-30 (review):
  // a Scale of 0 made its children's places Infinity): a field left out, a list's number 0. The Canvas's fields keep to
  // sensible values; this is the last guard
  return JSON.stringify({ elements: out }, function (this: unknown, _k, v) { return typeof v === "number" && !Number.isFinite(v) ? (Array.isArray(this) ? 0 : undefined) : v; }, 1) + "\n";
}
