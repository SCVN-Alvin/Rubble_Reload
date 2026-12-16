// Kit. End cards as the editor's Canvas elements (Tyler, 2026-12-02: the kit's end card moved into the Canvas, so the
// director edits it there as any element). A card is the screen UI's data (assets/ui.json, ui/screenui.ts): a backdrop
// over the whole screen (`endcard[.<uiId>]`, the dim), its title (an image, or a text), the app's icon and its button with
// its label (`….title`, `….icon`, `….button`), placed on the 720 × 1280 canvas (and their own places sideways when the spec
// has them), moving as Bulldozer Master 001's EndCard (the backdrop fading in over 0.167 s; the title dropping from above,
// turning and settling; the icon fading in and swelling 1.2 ×; the button popping in, then its idle pulse 1.1 × every
// 0.833 s), as the Canvas's own animations. The data is made from the spec the first time (`cardEntries`), not active (hidden
// until the game ends), keeping what the project's ui.json already says of those ids (a place the director tuned); the
// editor's next save writes it in, and from then on the Canvas is the card. The code keeps what it does: the button (and
// the elements listed in `clickable`, 009 D-062: the icon, the logo) opens the store; taps in its first `guardMs`, or whose
// press began before the card, do not count (the finger that ended the game); the card takes every touch, the world
// keeps running behind the dim; the HUD under it hidden (G-22).
import { install } from "../ad/network";
import { screenUi, type UiEntry, type UiMake } from "./screenui";

/** the store hand-off (kit ad/network.ts) */
export const openStore = install;

/** a placed element: canvas units, centre x / y (y up) and size */
interface Box { x: number; y: number; w: number; h: number }
export interface CardSpec {
  /** the dim's opacity */
  dim: number;
  /** the title: an image, or text with its CSS (font size in canvas units, scaled with the canvas) */
  title: Box & ({ src: string } | { text: string; css: string; size: number });
  icon: Box & { src: string };
  /** the button: its plate image, its label (font size in canvas units) and that label's CSS */
  cta: Box & { src: string; label: string; size: number; css: string };
  /** where the three sit in landscape, on a 1280 × 720 canvas (centre-anchored, y up; a text title's `size` its letters'
   * there); without it the portrait column at 720 / 1280. The screen UI picks the place by the screen's shape as it is
   * (wider than tall: landscape), again on every turn of the phone, the card on show or not */
  landscape?: { title: Box & { size?: number }; icon: Box; cta: Box & { size?: number } };
  /** besides the button, the elements that open the store too (the studio's reviewers ask for the icon and logo) */
  clickable?: ("icon" | "title")[];
  /** taps ignored for this long after the card appears (ms), and a tap counts only if it started on the card: the
   * finger that ended the game must not open the store (default 500) */
  guardMs?: number;
  onCta: () => void;
  /** the card's elements' ids in assets/ui.json: `endcard.<uiId>` and `endcard.<uiId>.title` …; none: `endcard` … */
  uiId?: string;
  /** dev only (the edit mode's preview): shown as it ends up, no entrance and no pulse, nothing pressed */
  still?: boolean;
}

/** the card's elements' ids */
export function cardIds(uiId?: string) {
  const root = `endcard${uiId ? "." + uiId : ""}`;
  return { root, title: `${root}.title`, icon: `${root}.icon`, button: `${root}.button` };
}

const r1 = (v: number) => Math.round(v * 10) / 10, r3 = (v: number) => Math.round(v * 1000) / 1000;
/** a picture's name in assets/ui by its URL; one the project has not (a drawn plate, a blank) registered under a name of
 * the card's own, so the Canvas can show it */
function picName(src: string, fallback: string): string {
  const named = Object.entries(screenUi.images).find(([, u]) => u === src)?.[0];
  if (named) return named;
  screenUi.images[fallback] = src;
  return fallback;
}
/** a label's or a title's CSS as the Canvas's text look: its colour (the entry's), its stroke (an outline), its first
 * text-shadow, its weight and its font */
function lookOf(css: string, size: number): { color?: string; make: Partial<UiMake> } {
  const c = new Map(css.split(";").map((d) => { const i = d.indexOf(":"); return [d.slice(0, i).trim().toLowerCase(), d.slice(i + 1).trim()] as const; }).filter(([k]) => k));
  const make: Partial<UiMake> = { outlineWidth: 0, shadow: "rgba(0,0,0,0)" };
  const st = /^([\d.]+)px\s+(.+)$/.exec(c.get("-webkit-text-stroke") ?? "");
  if (st) { make.outline = st[2]; make.outlineWidth = r3(Number(st[1]) / Math.max(1, size)); }
  const sh = /^(-?[\d.]+)(em|px)?\s+(-?[\d.]+)(em|px)?\s+(?:([\d.]+)(?:em|px)?\s+)?(.+)$/.exec((c.get("text-shadow") ?? "").split(/,(?![^(]*\))/)[0].trim());
  if (sh) { const k = (v: string, unit?: string) => (unit === "px" ? Number(v) / Math.max(1, size) : Number(v)); make.shadow = sh[6]; make.shadowOffset = [r3(k(sh[1], sh[2])), r3(k(sh[3], sh[4]))]; }
  const w = c.get("font-weight"); if (w && Number(w) < 600) make.bold = false;
  const fam = (c.get("font-family") ?? "").split(",")[0].trim().replace(/^["']|["']$/g, "");
  if (fam && !/^(sans-serif|system-ui|serif)$/i.test(fam)) make.font = fam;
  return { color: c.get("color"), make };
}
/** the card as Canvas elements, made from its spec (its own places sideways when the spec has them); not active */
export function cardEntries(spec: CardSpec): Record<string, UiEntry> {
  const ids = cardIds(spec.uiId), T = 0.667;
  const at = (b: Box) => ({ ax: 0.5, ay: 0.5, dx: r1(b.x), dy: r1(-b.y) });
  const places = (k: "title" | "icon" | "cta"): Partial<UiEntry> => {
    const b = spec[k] as Box, l = spec.landscape?.[k];
    // no place of its own sideways: the portrait column, as the code's card drew it there (at the portrait canvas's scale:
    // 720 / 1280 of a sideways canvas unit, a phone held sideways being as tall as the column allows)
    if (!l) { const s = 720 / 1280; return { portrait: at(b), landscape: { ax: 0.5, ay: 0.5, dx: r1(b.x * s), dy: r1(-b.y * s), scale: r3(s) } }; }
    // its scale sideways: its width's share, or a text's letter size's (`size`)
    const bs = (b as { size?: number }).size, ls = (l as { size?: number }).size, s = ls && bs ? r3(ls / bs) : b.w > 0 && l.w > 0 ? r3(l.w / b.w) : 1, lb = { ...b, ...l };
    return { portrait: at(b), landscape: { ...at(lb), ...(Math.abs(s - 1) > 0.01 ? { scale: s } : {}) } };
  };
  const out: Record<string, UiEntry> = {};
  // (their names in the editor's lists, as the code's card named them)
  const nm = spec.uiId ? `${spec.uiId[0].toUpperCase()}${spec.uiId.slice(1)} card` : "End card";
  out[ids.root] = { make: { kind: "panel", fill: `rgba(0,0,0,${spec.dim})`, radius: 0 }, place: { ax: 0.5, ay: 0.5, stretch: "xy", l: 0, r: 0, t: 0, b: 0 }, safe: false, active: false,
    anim: { in: { kind: "fade", time: 0.167 } }, label: nm };
  // the title: dropped from 438 canvas units above its place to 35 below it, settling; turned 11.9° → −12.5° → 0; seen
  // from 0.167 s (Bulldozer Master 001's EndCard keys, eased between them)
  const tk = { kind: "keys" as const, period: T, once: true as const, keys: [
    { t: 0, y: -438, rot: -11.855, alpha: 0 }, { t: 0.167, y: -438, rot: -11.855, alpha: 0 }, { t: 0.283, y: -175, rot: -11.855, alpha: 0.55 },
    { t: 0.383, y: 35, rot: 12.463, alpha: 1 }, { t: 0.517, y: 0, rot: 0, alpha: 1 }, { t: T, y: 0, rot: 0, alpha: 1 }] };
  if ("src" in spec.title) out[ids.title] = { make: { kind: "image", image: picName(spec.title.src, `${ids.title}:picture`), size: r1(spec.title.w), rect: [r1(spec.title.w), r1(spec.title.h)], aspect: true }, parent: ids.root, ...places("title"), anim: { loop: tk } };
  // (a text title in a box the canvas's width less a margin, its letters made smaller until it fits on one line: GAME OVER)
  else { const lk = lookOf(spec.title.css, spec.title.size); out[ids.title] = { make: { kind: "text", text: spec.title.text, size: spec.title.size, box: [640, r1(spec.title.size * 1.3)], autoSize: true, ...lk.make }, ...(lk.color ? { color: lk.color } : {}), parent: ids.root, ...places("title"), anim: { loop: tk } }; }
  // the icon: seen from 0.167 s (0.333 s fully), swelling 1.2 × at 0.417 s and back by 0.583 s
  out[ids.icon] = { make: { kind: "image", image: picName(spec.icon.src, `${ids.icon}:picture`), size: r1(spec.icon.w), rect: [r1(spec.icon.w), r1(spec.icon.h)], aspect: true }, parent: ids.root, ...places("icon"),
    anim: { loop: { kind: "keys", period: T, once: true, keys: [{ t: 0, alpha: 0, scale: 1 }, { t: 0.167, alpha: 0, scale: 1 }, { t: 0.25, alpha: 0.5, scale: 1 }, { t: 0.333, alpha: 1, scale: 1.1 }, { t: 0.417, alpha: 1, scale: 1.2 }, { t: 0.583, alpha: 1, scale: 1 }, { t: T, alpha: 1, scale: 1 }] } } };
  // the button: popping in from 0.333 s, then its idle pulse 1.1 × every 0.833 s
  const lb = lookOf(spec.cta.css, spec.cta.size);
  out[ids.button] = { make: { kind: "button", image: picName(spec.cta.src, `${ids.button}:plate`), size: r1(spec.cta.w), text: spec.cta.label, textSize: spec.cta.size, autoSize: true, ...lb.make }, ...(lb.color ? { color: lb.color } : {}),
    parent: ids.root, ...places("cta"), anim: { in: { kind: "pop", time: 0.333, delay: 0.333 }, loop: { kind: "pulse", amount: 0.1, period: 0.833 } } };
  out[ids.title].label = `${nm}: title`; out[ids.icon].label = `${nm}: icon`; out[ids.button].label = `${nm}: button`;
  return out;
}
/** the card's elements put in the screen UI's data where it has none (made, not active); what the data says of those ids
 * already (a place, a text, a colour the director set over the code's card) kept. True when something was added */
export function addCardData(spec: CardSpec): boolean {
  const made = cardEntries(spec), els = screenUi.data.elements, added: string[] = [], remade: string[] = [];
  for (const [id, e] of Object.entries(made)) {
    const had = els[id];
    if (had?.make) { // (already the Canvas's: its picture names registered again, if the card's own)
      for (const k of ["image"] as const) { const n = had.make[k]; if (n && n.startsWith(`${id}:`) && !(n in screenUi.images) && e.make?.image) { screenUi.images[n] = screenUi.images[e.make.image] ?? ""; remade.push(id); } }
      continue;
    }
    els[id] = had ? { ...e, ...had, make: e.make, anim: had.anim ?? e.anim } : e;
    // the kit's earlier card was placed by its code, and a place the Canvas tuned on it then (no anchor: ax / ay) was an
    // offset from there: added to the made card's own places, never put in their stead (the review of 2026-12-03: a
    // title moved 20 up sat 20 above the screen's middle, on the icon); an anchored place is the director's, kept
    if (had && !had.make) {
      type P = { ax?: number; ay?: number; dx?: number; dy?: number; scale?: number };
      const off = (q: unknown): P | null => { const v = q as P | undefined; return v && typeof v === "object" && v.ax === undefined && v.ay === undefined ? v : null; };
      const h = had as { place?: unknown; portrait?: unknown; landscape?: unknown }, m = e as { portrait?: P; landscape?: P };
      const po = off(h.place), pp = off(h.portrait), pl = off(h.landscape);
      if (po || pp || pl) {
        const add = (base: P | undefined, o: P | null): P | undefined => !base || !o ? base : { ...base, dx: (base.dx ?? 0) + (o.dx ?? 0), dy: (base.dy ?? 0) + (o.dy ?? 0), ...(o.scale !== undefined ? { scale: (base.scale ?? 1) * o.scale } : {}) };
        const out = els[id] as Record<string, unknown>;
        out.portrait = add(m.portrait, pp ?? po); out.landscape = add(m.landscape, pl ?? po);
        if (po) delete out.place;
      }
    }
    added.push(id);
  }
  // (an element made at load from ui.json before its picture had a name drew no picture, its src empty: made again now that
  // it has one; the review of 2026-12-03: a card saved in the Canvas showed PLAY NOW without its drawn plate)
  for (const id of remade) screenUi.make(id);
  if (!added.length) { if (remade.length) screenUi.applyAll(); return false; }
  screenUi.syncActive();
  for (const id of added) screenUi.make(id);
  screenUi.applyAll();
  return true;
}

export class EndCard {
  private on = false;
  private spec: CardSpec | null = null;
  private off: (() => void) | null = null;
  get shown() { return this.on; }

  constructor(private parent: HTMLElement, _fontFamily?: string) {}

  show(spec: CardSpec) {
    if (this.on) return;
    this.on = true; this.spec = spec;
    const ids = cardIds(spec.uiId);
    addCardData(spec);
    // G-22: nothing of the game's HUD under the card (world labels: order bubbles, prices, MAX; the money pill; the screen
    // UI ui.json makes, the card's own excepted; the JUMP button)
    this.parent.classList.add("pk-card-on"); document.body.classList.add("pk-card-on");
    if (!document.getElementById("pk-card-hud")) { const st = document.createElement("style"); st.id = "pk-card-hud"; st.textContent = `.pk-card-on .wl,.pk-card-on #hud,.pk-card-on [data-ui]:not([data-ui^="endcard"]),.pk-card-on .pk-jump{visibility:hidden!important}`; document.head.appendChild(st); }
    screenUi.show(ids.root, true);
    if (spec.still) return;
    // (the edit mode's ▶: the entrance and the pulse played though the editor stands still otherwise)
    if (screenUi.editing) { for (const id of [ids.root, ids.title, ids.icon, ids.button]) screenUi.playIn(id, true); return; }
    const root = screenUi.regs.get(ids.root)?.el; if (!root) return;
    // the card takes every touch (nothing reaches the game behind it); a tap is a press that started on the card after the
    // guard, released on the button or a clickable element
    root.style.pointerEvents = "auto"; root.style.touchAction = "none";
    const shownAt = performance.now(), guard = spec.guardMs ?? 500;
    let pressed = false;
    const stop = (e: Event) => e.stopPropagation();
    const down = (e: Event) => { pressed = performance.now() - shownAt >= guard; e.stopPropagation(); };
    const inside = (id: string, e: PointerEvent) => { const el = screenUi.regs.get(id)?.el; if (!el) return false; const b = el.getBoundingClientRect(); return e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom; };
    const up = (e: Event) => {
      e.stopPropagation();
      const ok = pressed; pressed = false;
      if (ok && (spec.clickable ?? []).some((k) => inside(k === "icon" ? ids.icon : ids.title, e as PointerEvent))) spec.onCta();
    };
    root.addEventListener("pointerdown", down); root.addEventListener("pointermove", stop); root.addEventListener("pointerup", up);
    // the button (it takes its own touches): its press counts when the finger came down on it after the guard (the review of
    // 2026-12-03: it was timed at the release, so a tap begun at 0.4 s and lifted at 0.55 s opened the store); a press begun
    // before the card, never on it, does not count
    const btn = screenUi.regs.get(ids.button)?.el ?? null;
    let btnDown = -1;
    const bdown = () => { btnDown = performance.now(); };
    btn?.addEventListener("pointerdown", bdown, true);
    const press = (id: string) => { if (id !== ids.button || !this.on) return; const ok = btnDown >= 0 && btnDown - shownAt >= guard; btnDown = -1; if (ok) spec.onCta(); };
    screenUi.onPress.push(press);
    // (the store is the card's to open, after its guard: a Canvas "store" click on its parts is not followed as well)
    const guarded = [ids.button, ids.title, ids.icon];
    for (const g of guarded) screenUi.guarded.add(g);
    this.off = () => {
      root.removeEventListener("pointerdown", down); root.removeEventListener("pointermove", stop); root.removeEventListener("pointerup", up);
      btn?.removeEventListener("pointerdown", bdown, true);
      const i = screenUi.onPress.indexOf(press); if (i >= 0) screenUi.onPress.splice(i, 1);
      for (const g of guarded) screenUi.guarded.delete(g);
    };
  }

  /** the card taken away (the edit mode's preview turned off) */
  hide() {
    if (!this.on || !this.spec) return;
    const ids = cardIds(this.spec.uiId);
    this.off?.(); this.off = null;
    screenUi.show(ids.root, false);
    this.on = false; this.spec = null;
    this.parent.classList.remove("pk-card-on"); document.body.classList.remove("pk-card-on");
  }
}
