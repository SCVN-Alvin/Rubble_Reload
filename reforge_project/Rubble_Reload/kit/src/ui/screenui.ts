// Kit. The screen UI's placement as data (D-177, Q-ED-2 B): the elements the game shows on the screen (the money pill,
// the end card's title, icon and button, a project's own) register by id, and assets/ui.json moves, scales, hides,
// recolours or rewords each, over where the code puts it. The director lays them out in the editor's Canvas (its Game
// view, on a phone of the Device list; the play-test's UI button comes back there); the agent reads the file
// as data. Offsets are in the screen's canvas units (720 × 1280 upright, 1280 × 720 sideways by default: the Canvas
// Scaler, `scaler`, sets them), y
// down. A project without the file, or an element without an entry, shows as its code puts it.
//
// Unity's RectTransform, as far as a playable needs it: an **anchor** (`ax`, `ay`: 0 … 1 across and down the screen) pins
// the element's centre to that point of the screen, the offset then counted from it, so it keeps its place on every
// phone shape (a button at the bottom's middle stays there on a tall phone and a wide one); a **size by the screen**
// (`w`: a share of the screen's width, `h`: of its height) replaces the scale, so a logo 64 % of the screen wide is that
// on every phone. And elements **made from the data** (`make`: an image of assets/ui, or a text), which the game builds
// itself: a logo, a hint, an arrow added without code. Without these keys an element shows as before.

import { t, onStrings } from "./locale";

/** whether this browser adds an animation's transform to the element's own (composite "add") */
let adds: boolean | null = null;
const addsMoves = (): boolean => {
  if (adds !== null) return adds;
  try { const a = document.createElement("div").animate([{ transform: "none" }], { composite: "add" }); adds = (a.effect as KeyframeEffect | null)?.composite === "add"; a.cancel(); } catch { adds = false; }
  return adds;
};
export interface UiPlace {
  dx?: number; dy?: number; scale?: number; hidden?: boolean;
  /** anchor: the screen point its centre is pinned to (0 … 1 across, 0 … 1 down); dx / dy then count from it */
  ax?: number; ay?: number;
  /** its width as a share of the screen's width (0 … 1), or its height as a share of the screen's height: the scale follows */
  w?: number; h?: number;
  /** Unity's Pivot: the point of the element (0 … 1 across, 0 … 1 down; its middle by default) set on the anchor, and the
   * point it turns and scales about */
  pivot?: [number, number];
  /** Unity's Rotation Z: degrees, counter-clockwise */
  rot?: number;
  /** Unity's stretching anchors (min and max apart): as wide ("x") and / or as tall ("y") as the screen (or its panel)
   * less its margins `l`, `r` (left, right) and `t`, `b` (top, bottom), canvas units; the other axis anchored as usual */
  stretch?: "x" | "y" | "xy"; l?: number; r?: number; t?: number; b?: number;
}
/** Unity's Canvas Group on an element: `alpha` (0 … 1) fades it and what sits in it, over its own animations;
 * `interactable` false: its buttons, and those in it, are not pressed */
export interface UiGroup { alpha?: number; interactable?: false }
/** an element the data makes (none of the code's): an image of assets/ui, a text, a button (Unity's Button: an image
 * with its label, pressed), or a panel (a box other elements sit in); `size` its width (image, button) or its letters'
 * height (text) in canvas units before any scale */
export interface UiMake { kind: "image" | "text" | "button" | "panel" | "slider" | "toggle" | "scroll" | "input" | "dropdown" | "rawimage"; image?: string; text?: string; size?: number; bold?: boolean;
  /** Unity's Raw Image: the Render Texture it shows (scene/rendertex.ts; a minimap, a portrait), its box `box` (256 × 256) */
  texture?: string;
  /** Unity's Slider (min … max, `whole` numbers), Toggle (`on`), Dropdown (`options`, the chosen one's index in `value`)
   * and Input Field (its words in `text`, `placeholder` while empty): `value` its start; `counter` a When → Do counter it
   * sets as it changes (a slider's value, a toggle's 1 / 0, a dropdown's index); a change also fires "a UI element is
   * used" (the button rule); `barColor` a slider's filled part or a toggle's colour when on, `knobColor` a slider's knob,
   * `toggleStyle` "check" (a box with a tick) or "switch" */
  value?: number; min?: number; max?: number; whole?: boolean; on?: boolean; options?: string[]; placeholder?: string; counter?: string;
  /** a Simple image's own Width and Height (Unity's Rect Transform size, canvas units; none: its base width, its height by
   * its picture: Set Native Size) and Unity's Preserve Aspect: the picture kept in its shape inside that box (or a
   * stretched one), not squashed to it */
  rect?: [number, number]; aspect?: boolean;
  barColor?: string; knobColor?: string; toggleStyle?: "check" | "switch";
  /** Unity's Scroll View: what sits in it laid on a content `content: [w, h]` (canvas units) dragged (and wheeled) inside
   * its box, `scrollDir` "vertical" (default), "horizontal" or "both"; it clips them to its box */
  content?: [number, number]; scrollDir?: "vertical" | "horizontal" | "both";
  /** TextMeshPro's rich text in a text or a label: <b> <i> <u> <s> <color=#ffcc00> <size=60> (canvas units, or 120%)
   * <mark=#ff06> <sprite=Icon_Money> (a picture of assets/ui in the line) <br>; `rich: false` shows the tags as written */
  rich?: false;
  /** a text's or a button label's font: one of assets/fonts by name (none: a heavy sans-serif with a dark edge) */
  font?: string;
  /** a text's or a button label's outline (TextMeshPro's Outline): its colour (CSS; a dark brown by default) and its
   * width as a share of the letters' height (0.12 by default; 0: none) */
  outline?: string; outlineWidth?: number;
  /** TextMeshPro's Character Spacing: extra room between a text's or a label's letters, in hundredths of its letters'
   * height (10: 0.1 em; negative: closer) */
  charSpacing?: number;
  /** TextMeshPro's Glow (outer) on a text or a label: its colour (CSS; none: no glow) and how far it reaches, a share of
   * the letters' height (0.3) (an earlier playable's hint with a dark glow behind its words, 2026-12-01) */
  glow?: string; glowSize?: number;
  /** a text's box (TextMeshPro's rect): `box: [w, h]` in canvas units, its words wrapping inside its width (0 or none: as
   * wide as its words, one line) and set in the middle of its height (0: as tall as its lines); `align` across it; with
   * `autoSize` its letters made smaller (down to `minSize`, 40 % of `size` by default) until they fit the box */
  align?: "left" | "center" | "right"; autoSize?: boolean; minSize?: number;
  /* (a button's `autoSize`: its label on one line, made smaller, down to `minSize` (40 % of `textSize`), until it fits
   * inside the plate's width less 9 % on each side: a long label, DOWNLOAD or a translation, kept inside the button) */
  /** an image's or a button plate's tint (Unity's Image Color): its picture's colours multiplied by it (CSS, alpha too) */
  tint?: string;
  /** a flipbook (Unity's sprite animation on an Image): its pictures (assets/ui) shown in turn at `fps`, looped unless
   * `loop` is false; `image` is its first; the game plays it, the editor shows the first (▶ plays it) */
  frames?: string[]; fps?: number; loop?: false;
  /** its shadow (TextMeshPro's Underlay, Unity's Shadow): its colour (CSS with alpha; a soft black by default, alpha 0:
   * none), its offset across and down and its softness, each a share of the letters' height (0, 0.06 and 0 by default) */
  shadow?: string; shadowOffset?: [number, number]; shadowSoftness?: number;
  /** a button's label size (canvas units) */
  textSize?: number;
  /** a button's press: "store" opens the store (the CTA); always told to the When → Do lists ("a UI button is pressed") */
  click?: "store" | "event";
  /** a panel's size (canvas units), fill colour (CSS, alpha too) and corner radius (canvas units); `image` its picture
   * stretched over it instead */
  box?: [number, number]; fill?: string; radius?: number;
  /** Unity's Image Type Sliced (an image, a button's plate, a panel's picture): the image's border in its pixels (left,
   * bottom, right, top, as the Sprite Editor's); the corners kept, the edges and the middle stretched to `box` (canvas
   * units); `sliceScale` the border's size on the screen per image pixel (canvas units; 1 by default) */
  slice?: [number, number, number, number]; sliceScale?: number;
  /** Unity's Image Type Filled (an image): drawn up to `amount` (0 … 1) from `origin`, across (horizontal), up or down
   * (vertical) or round from the top (radial); the game changes it (When → Do's "set a UI image's fill", setFill) */
  filled?: { method: "horizontal" | "vertical" | "radial"; origin?: "left" | "right" | "bottom" | "top"; amount: number; bind?: UiFillBind };
  /** a panel's Layout Group (Unity's Horizontal / Vertical Layout Group): the elements in it set in a row or a column, in
   * their order, their own anchor and place not used */
  layout?: UiLayout;
  /** Unity's Content Size Fitter (Preferred Size): a panel with a Layout Group made what its elements take, with the
   * padding and spacing; a Sliced button made what its label takes, with `fitPad` (canvas units, across and down:
   * 48, 24 by default) round it; its width (`w`) and / or height (`h`), growing round its middle */
  fit?: { w?: boolean; h?: boolean }; fitPad?: [number, number];
  /** a text that shows a number the game keeps (no rule needed), rolling to it as it changes */
  count?: UiCount;
  /** Unity's Mask on a panel: what sits in it drawn only inside its box (its corners rounded) or inside its picture's
   * shape; `maskHide`: the panel's own picture or colour not drawn (Unity's Show Mask Graphic off) */
  mask?: "box" | "picture"; maskHide?: boolean }
/** an image's tint (Unity's Image Color: the picture multiplied by it): an SVG colour matrix, one per colour, made once */
const tintIds = new Map<string, string>();
function tintFilter(css: string | undefined): string {
  if (!css || typeof document === "undefined") return "";
  const x = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(css), hx = /^#([0-9a-f]{6})$/i.exec(css);
  const [r, g, b, a] = x ? [Number(x[1]) / 255, Number(x[2]) / 255, Number(x[3]) / 255, x[4] === undefined ? 1 : Number(x[4])] : hx ? [parseInt(hx[1].slice(0, 2), 16) / 255, parseInt(hx[1].slice(2, 4), 16) / 255, parseInt(hx[1].slice(4, 6), 16) / 255, 1] : [1, 1, 1, 1];
  if (r === 1 && g === 1 && b === 1 && a === 1) return "";
  const key = [r, g, b, a].map((v) => v.toFixed(3)).join(",");
  let id = tintIds.get(key);
  if (!id) {
    id = `pk-tint-${tintIds.size}`; tintIds.set(key, id);
    let svg = document.getElementById("pk-tints") as SVGSVGElement | null;
    if (!svg) { svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.id = "pk-tints"; svg.setAttribute("width", "0"); svg.setAttribute("height", "0"); svg.style.cssText = "position:absolute;width:0;height:0;pointer-events:none"; document.body.append(svg); }
    const f = document.createElementNS("http://www.w3.org/2000/svg", "filter"); f.id = id; f.setAttribute("color-interpolation-filters", "sRGB");
    const cm = document.createElementNS("http://www.w3.org/2000/svg", "feColorMatrix"); cm.setAttribute("type", "matrix");
    cm.setAttribute("values", `${r} 0 0 0 0  0 ${g} 0 0 0  0 0 ${b} 0 0  0 0 0 ${a} 0`);
    f.append(cm); svg.append(f);
  }
  return `url(#${id})`;
}
/** a CSS colour from rich text (a hex, a name, rgb[a]); null: not one */
const safeColor = (c: string) => (/^#[0-9a-f]{3,8}$/i.test(c) || /^[a-z]{3,20}$/i.test(c) || /^rgba?\([\d.,\s%]+\)$/i.test(c) ? c : null);
const RICH = /<\/?(b|i|u|s|color|size|sprite|br|mark)\b/i;
/** TextMeshPro's rich text as HTML (the words escaped, only its own tags turned into spans; `u` px per canvas unit) */
export function richHtml(src: string, u: number, images: Record<string, string>): string {
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const re = /<(\/?)(b|i|u|s|color|size|sprite|br|mark)(?:=([^>]*))?>/gi, open: string[] = [];
  let out = "", last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    out += esc(src.slice(last, m.index)); last = re.lastIndex;
    const close = !!m[1], tag = m[2].toLowerCase(), arg = (m[3] ?? "").trim().replace(/^["']|["']$/g, "");
    if (tag === "br") { out += "<br>"; continue; }
    if (tag === "sprite") { const im = images[arg]; if (im) out += `<img src="${im}" alt="" style="height:1.1em;width:auto;vertical-align:-0.2em;-webkit-text-stroke:0">`; continue; }
    if (close) { const i = open.lastIndexOf(tag); if (i >= 0) { out += "</span>".repeat(open.length - i); open.splice(i); } continue; }
    let st = "";
    if (tag === "b") st = "font-weight:900"; else if (tag === "i") st = "font-style:italic"; else if (tag === "u") st = "text-decoration:underline"; else if (tag === "s") st = "text-decoration:line-through";
    else if (tag === "color") { const c = safeColor(arg); if (!c) continue; st = `color:${c}`; }
    else if (tag === "mark") st = `background:${safeColor(arg) ?? "rgba(255,230,0,.4)"};border-radius:.15em`;
    else if (tag === "size") { const v = /^(\d+(?:\.\d+)?)(%)?$/.exec(arg); if (!v) continue; st = v[2] ? `font-size:${v[1]}%` : `font-size:${(Number(v[1]) * u).toFixed(1)}px`; }
    out += `<span style="${st}">`; open.push(tag);
  }
  return out + esc(src.slice(last)) + "</span>".repeat(open.length);
}
/** a text or a label's words: rich text when it has a tag of its own (and the element allows it), else as written */
function setWords(el: HTMLElement, words: string, u: number, rich: boolean, images: Record<string, string>) {
  if (rich && words.includes("<") && RICH.test(words)) { const html = richHtml(words, u, images); if (el.innerHTML !== html) el.innerHTML = html; }
  else if (el.textContent !== words || el.children.length) el.textContent = words;
}
/** a text in its box: its letters made smaller until they fit it (Auto Size), between `min` and `max` px */
function fitLetters(el: HTMLElement, max: number, min: number) {
  const over = () => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
  el.style.fontSize = `${max}px`; if (!over()) return;
  let lo = min, hi = max;
  for (let i = 0; i < 8; i++) { const mid = (lo + hi) / 2; el.style.fontSize = `${mid}px`; if (over()) hi = mid; else lo = mid; }
  el.style.fontSize = `${lo}px`;
}
/** a text's outline: its colour and width (a share of its letters' height), drawn under the letters' fill */
const edge = (el: HTMLElement, m: UiMake) => {
  el.style.letterSpacing = m.charSpacing ? `${m.charSpacing / 100}em` : "";
  const w = m.outlineWidth ?? 0.12; el.style.setProperty("-webkit-text-stroke", w > 0 ? `${w}em ${m.outline ?? "rgba(30,24,20,.85)"}` : "0");
  const [sx, sy] = m.shadowOffset ?? [0, 0.06], soft = Math.max(0, m.shadowSoftness ?? 0);
  el.style.textShadow = `${sx}em ${sy}em ${soft}em ${m.shadow ?? "rgba(0,0,0,.35)"}` + (m.glow ? `, 0 0 ${Math.max(0, m.glowSize ?? 0.3)}em ${m.glow}` : "");
};
/** a number text: the money, a When → Do counter (`name`), or the items collected or sold (of kind `name`, empty: all),
 * with `prefix` / `suffix` round it ("$", " / 10"), `short` (1.2K, 3.4M); rolling to a new value over `time` s (0.5 by
 * default), with a `punch` as it changes and the change floating up from it (`float`: "+25") */
export interface UiCount extends UiFollow { prefix?: string; suffix?: string; short?: boolean; time?: number; punch?: boolean; float?: boolean }
/** a number as a count text shows it */
export function countText(c: UiCount, n: number): string {
  const v = Math.round(n), a = Math.abs(v);
  const s = c.short && a >= 1e3 ? (a >= 1e6 ? `${+(v / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M` : `${+(v / 1e3).toFixed(a >= 1e4 ? 0 : 1)}K`) : String(v);
  return `${c.prefix ?? ""}${s}${c.suffix ?? ""}`;
}
/** a fill that follows the game (no rule needed): the money, a When → Do counter (`name`), or the items collected or sold
 * (of kind `name`, empty: all), full at `max`; it starts there and eases after it (`amount` is what the editor shows) */
export interface UiFillBind extends UiFollow { max: number }
/** what of the game an element follows with no rule (a fill, a number: the editor's "Follows"): the money, a When → Do
 * counter (`name`), or the items collected or sold (of kind `name`, empty: all) */
export interface UiFollow { to: "money" | "counter" | "collected" | "sold"; name?: string }
/** `pad` the room kept inside the panel's edges (left, right, top, bottom) and `spacing` between two elements (canvas
 * units); `align` where the row sits in the panel and each element across it (0 … 1 across, 0 … 1 down: Unity's Child
 * Alignment); `expand` the panel's spare room shared out between the elements (Unity's Child Force Expand).
 * `grid` (Unity's Grid Layout Group): each element fitted to a `cell` (canvas units; its picture's shape kept) and set in
 * rows and columns, `spacing` across and `spacingY` down (the same as across by default), filled from `corner` (0 or 1
 * across, 0 or 1 down: the upper left by default) along `axis` (a row first, or a column first); `fixed` a number of
 * columns or of rows (Unity's Constraint), else as many as fit */
export interface UiLayout { dir: "horizontal" | "vertical" | "grid"; pad?: [number, number, number, number]; spacing?: number; align?: [number, number]; expand?: boolean;
  cell?: [number, number]; spacingY?: number; corner?: [number, number]; axis?: "horizontal" | "vertical"; fixed?: { by: "columns" | "rows"; count: number } }
/** Unity's Animator (or DOTween) on a UI element, as a playable needs it: an entrance when it shows (`in`), a loop while it
 * shows (`loop`), an exit when it hides (`out`), in the game only (the editor plays it on ▶). `untilTouch`: it hides at
 * the first touch on the screen and comes back `back` s after the finger is lifted (0: not again): a tutorial hand */
export interface UiAnim { in?: UiAnimStep; loop?: UiLoop; out?: UiAnimStep; untilTouch?: boolean; back?: number }
/** an entrance or an exit: `pop` (from nothing, a little past its size, back), `fade`, `slide` (in from beyond the
 * screen's edge `from`; an exit slides out there), `zoom` (from big and clear, a stamp); `time` s, `delay` s before it */
export interface UiAnimStep { kind: "pop" | "fade" | "slide" | "zoom"; from?: "left" | "right" | "top" | "bottom"; time?: number; delay?: number }
/** a loop, one round each `period` s: `pulse` (its size up by `amount`, 0.08: 8 %), `bob` (up and down `amount` canvas
 * units), `shake` (a wiggle of `amount` degrees, then still: "look here"), `spin` (round once), `tap` (a finger pressing:
 * smaller by `amount`), `drag` (moved to `to`, canvas units from its place, fading in and out: "drag this way") */
export interface UiLoop { kind: "pulse" | "bob" | "shake" | "spin" | "tap" | "drag" | "keys"; amount?: number; period?: number; to?: [number, number];
  /** "keys": Unity's Animation clip on a UI element, its keyframes over its period: at `t` seconds its offset (canvas
   * units, from its place), scale, rotation (degrees, counter-clockwise) and alpha, eased between; `once`: played one
   * time as it shows, ending on its last key, else looped */
  keys?: UiKey[]; once?: boolean;
  /** seconds before its first round (after the entrance): two cards pulsing a beat apart (DOTween's SetDelay) */
  delay?: number }
export interface UiKey { t: number; x?: number; y?: number; scale?: number; rot?: number; alpha?: number }
/** each loop's amount and period when the data gives none */
export const LOOP_DEFAULTS: Record<UiLoop["kind"], { amount: number; period: number }> = {
  pulse: { amount: 0.08, period: 0.8 }, bob: { amount: 12, period: 1 }, shake: { amount: 8, period: 1.6 }, spin: { amount: 1, period: 2 },
  tap: { amount: 0.15, period: 1.2 }, drag: { amount: 0, period: 1.8 }, keys: { amount: 0, period: 1 },
};
/** `place`: its place in both orientations (Unity's one Rect Transform: its anchor keeps it right on every shape);
 * `portrait` / `landscape`: a place of its own in that orientation instead (an element set apart per orientation).
 * `parent`: the panel it sits in (its place counted in that panel's box, moved, scaled and hidden with it); `safe: false`:
 * on the screen, its anchor counted from the whole screen, not from the safe area (a backdrop over everything) */
export interface UiEntry { place?: UiPlace; portrait?: UiPlace; landscape?: UiPlace; text?: string; color?: string; make?: UiMake; parent?: string; anim?: UiAnim; safe?: false;
  /** its name in the editor's lists when its id is one the code reads (an end card's part, `endcard.win.title`: "Win card:
   * title"); none: its id */
  label?: string;
  /** Unity's GameObject active box: `false`, hidden from the start (in the editor too, as Unity's) until the code
   * (`screenUi.show(id, true)`) or a When → Do rule shows it: an end card, a second state of a button (Tyler, 2026-12-01:
   * earlier playables' UI moved into the Canvas needs it) */
  active?: false;
  /** the Money component's pill (its root panel, made by the kit): hidden, with what sits in it, while the component's
   * Show the pill is off; its copies are ordinary elements */
  pill?: true;
  group?: UiGroup;
  /** its words from the Localization table (assets/strings.json, ui/locale.ts) by this key, in the language the page
   * plays in; `text` stays as the words where the table has none */
  key?: string;
  /** set on a 3D object (Unity's World Space canvas, the screen-space way): placed each frame where the object `node` is
   * on the screen, `up` world units above its pivot (a price over a pad, a bar over a head), its place's Pos X / Y an
   * offset from there (canvas units); hidden while the object is off, behind the camera or out of the view. Its size stays
   * the screen's (crisp, not smaller far away). On an element at the top of the Canvas (a panel carries what sits in it) */
  follow?: UiFollow3D;
  /** Unity's Aspect Ratio Fitter: `ratio` width ÷ height kept by `mode`: "width" (Width Controls Height), "height" (Height
   * Controls Width), "fit" (Fit In Parent: as large as fits in the screen or its panel, centred), "envelope" (Envelope
   * Parent: covering it, centred, the rest cut by the screen) */
  fitter?: { mode: "width" | "height" | "fit" | "envelope"; ratio: number };
  /** Unity's Shadow component on the element: its graphic drawn again under it in `color` (CSS with alpha), `distance`
   * [right, down] canvas units away (1, 1), softened by `softness` canvas units (0): a button's or an icon's drop shadow */
  dropShadow?: { color: string; distance?: [number, number]; softness?: number } }
/** `space: "world"`: Unity's World Space canvas: in the 3D scene, not on the screen: `scale` world units to a canvas unit
 * (Unity's 0.01 on a World Space canvas: 100 units a metre), so it is smaller far away; turned to face the camera (`face`
 * false: turned as its object, a sign on a wall); hidden while something stands between it and the camera (`occlude`
 * false: never). Its Pos X / Y an offset in canvas units, as on the screen */
export interface UiFollow3D { node: string; up?: number; space?: "world"; scale?: number; face?: false; occlude?: false }
/** a World Space element's frame on the page: CSS px per world unit at its point (`ppu`), and its object's own right and
 * up axes on the page (CSS px per world unit) */
export interface UiWorldFrame { ppu: number; ex: [number, number]; ey: [number, number] }
/** where a 3D object is on the page (CSS px), set by the start call with the game camera; null: not on show. `world`: a
 * World Space element's: its frame too, and null while hidden behind something (`occlude`) */
export type UiProjector = (node: string, up: number, world?: { occlude: boolean }) => ({ x: number; y: number } & Partial<UiWorldFrame>) | null;
/** Unity's Canvas Scaler (Scale With Screen Size): `ref` the Reference Resolution (held upright; sideways its sides
 * swap), `mode` the Screen Match Mode: "match" (Match Width Or Height, by `match`: 0 the width, 1 the height, between a
 * blend in log space as Unity's), "expand" (the canvas grows to show all of the reference: the smaller scale), "shrink"
 * (it crops: the larger). None: Expand on 720 × 1280, the kit's scale before it */
export interface UiScaler { ref?: [number, number]; mode?: "match" | "expand" | "shrink"; match?: number }
export interface UiFile { elements: Record<string, UiEntry>; scaler?: UiScaler }
export interface UiReg { id: string; label: string; el: HTMLElement; textEl?: HTMLElement; colorEl?: HTMLElement; text0?: string; color0?: string; made?: boolean }

export type Side = "portrait" | "landscape";
/** an element's place in this orientation: its own for it, else the one both share */
export const placeOf = (e: UiEntry | undefined, side: Side): UiPlace => e?.[side] ?? e?.place ?? {};
/** whether an element keeps a place per orientation (else one for both) */
export const separate = (e: UiEntry | undefined) => !!e && (e.portrait !== undefined || e.landscape !== undefined);
// the screen the UI is laid out on: the window (the game), or a part of it the edit mode gives (its Game view's phone
// frame: Unity's Canvas seen in the Game view, edited there, portrait or landscape by the frame's shape)
let frameOf: (() => DOMRect | null) | null = null;
const screenRect = () => { const f = frameOf?.(); return f && f.width > 0 && f.height > 0 ? f : null; };
/** dev only (the edit mode): the UI laid out in this rectangle of the window instead of the whole window; null: the window */
export function setUiFrame(f: (() => DOMRect | null) | null) { frameOf = f; screenUi.applyAll(); }
// the screen's safe area (Unity's Screen.safeArea): its insets in CSS px from the top, right, bottom and left edges (a
// notch, a Dynamic Island, the home bar). On a phone: env(safe-area-inset-*); in the Studio's preview and the play-test's
// Device page, which are frames with no env() of their own: --pk-safe-*; in the edit mode: the Game view's phone's
let safeOf: (() => [number, number, number, number] | null) | null = null;
/** dev only (the edit mode): the safe area of the Game view's phone (CSS px); null: none */
export function setUiSafe(f: (() => [number, number, number, number] | null) | null) { safeOf = f; screenUi.applyAll(); }
let probe: HTMLElement | null = null, safeNow: [number, number, number, number] = [0, 0, 0, 0];
/** the safe area's insets now (measured again on each relayout of the whole UI) */
function readSafe(): [number, number, number, number] {
  if (frameOf) return safeOf?.() ?? [0, 0, 0, 0];
  if (typeof document === "undefined" || !document.body) return [0, 0, 0, 0];
  if (!probe) {
    probe = document.createElement("div");
    probe.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;"
      + ["top", "right", "bottom", "left"].map((k) => `padding-${k}:max(env(safe-area-inset-${k},0px),var(--pk-safe-${k},0px))`).join(";");
    document.body.append(probe);
  }
  const s = getComputedStyle(probe);
  return [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map((v) => parseFloat(v) || 0) as [number, number, number, number];
}
/** the safe area's insets the UI was last laid out by (CSS px: top, right, bottom, left) */
export const safeInsets = () => safeNow;
/** the screen's size in CSS px: the window in the game, the Game view's phone in the edit mode (the screen UI's code sizes
 * itself by this, not by innerWidth / innerHeight, so the editor lays it out on the phone) */
export const screenSize = (): { w: number; h: number } => { const f = screenRect(); return f ? { w: f.width, h: f.height } : { w: window.innerWidth, h: window.innerHeight }; };
export const sideNow = (): Side => { const f = screenRect(), w = f ? f.width : window.innerWidth, h = f ? f.height : window.innerHeight; return w > h ? "landscape" : "portrait"; };
/** CSS px per canvas unit on a W × H screen, held sideways or not, by the Canvas Scaler (ui.json `scaler`; none: Expand on
 * 720 × 1280 upright, 1280 × 720 sideways) */
export function canvasPx(W: number, H: number, sideways: boolean): number {
  const sc = screenUi?.data.scaler, [a, b] = sc?.ref ?? [720, 1280], lo = Math.max(1, Math.min(a, b)), hi = Math.max(1, Math.max(a, b));
  const sw = W / (sideways ? hi : lo), sh = H / (sideways ? lo : hi), mode = sc?.mode ?? "expand";
  if (mode === "shrink") return Math.max(sw, sh);
  if (mode === "match") { const m = Math.min(1, Math.max(0, sc?.match ?? 0)); return Math.pow(2, (1 - m) * Math.log2(Math.max(1e-6, sw)) + m * Math.log2(Math.max(1e-6, sh))); }
  return Math.min(sw, sh);
}
/** CSS px per canvas unit in this orientation (the Canvas Scaler's: 720 × 1280 upright, 1280 × 720 sideways by default) */
export const unitPx = (side = sideNow()) => { const f = screenRect(), W = f ? f.width : window.innerWidth, H = f ? f.height : window.innerHeight; return canvasPx(W, H, side === "landscape"); };

/** what an element shows on the screen: its own box and its descendants' together (the end card's elements are an anchor
 * whose content is moved by transforms), null when nothing shows */
export function shownRect(e: HTMLElement): DOMRect | null {
  if (!e.isConnected || getComputedStyle(e).display === "none") return null;
  // a panel is its own box (the elements in it are elements of their own)
  if (e.dataset.box) { const q = e.getBoundingClientRect(); return q.width > 0 && q.height > 0 ? q : null; }
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  const take = (q: DOMRect) => { if (q.width < 3 || q.height < 3) return; l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom); };
  // its leaves (an image, a text): the boxes around them hold no picture of their own, and an anchor's box sits off it
  const leaves = [e, ...e.querySelectorAll<HTMLElement>("*")].filter((n) => !n.children.length && n.tagName !== "BR");
  for (const n of leaves) take(n.getBoundingClientRect());
  // and its words where they sit beside other parts (a <br> in a title, a rich text's run before its <b>): an element
  // with a child of its own is no leaf, so its words were never measured and it was never placed (the Raft Hero test)
  const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent?.trim() || !n.parentElement || !n.parentElement.children.length) continue; // (a leaf's words: its box above)
    range.selectNodeContents(n); take(range.getBoundingClientRect());
  }
  return l < r && t < b ? new DOMRect(l, t, r - l, b - t) : null;
}

/** Sliced plates drawn at a size: their picture by its source, size, borders and slices */
const slicedDrawn = new Map<string, string>();
const slicedPics = new Map<string, Promise<HTMLImageElement | null>>();
const loadPic = (src: string) => slicedPics.get(src) ?? slicedPics.set(src, new Promise<HTMLImageElement | null>((res) => {
  const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src;
})).get(src)!;
/** a Sliced picture as one picture of `W` x `H` CSS px: its nine pieces, each drawn half a pixel into its neighbours so
 * no gap shows between them; `slice` its picture's [left, bottom, right, top] px, `bw` the box's [top, right, bottom,
 * left] borders */
async function drawSliced(src: string, W: number, H: number, dpr: number, slice: [number, number, number, number], bw: number[]): Promise<string | null> {
  const im = await loadPic(src); if (!im || !im.naturalWidth) return null;
  const cw = Math.max(1, Math.round(W * dpr)), ch = Math.max(1, Math.round(H * dpr));
  const cv = document.createElement("canvas"); cv.width = cw; cv.height = ch;
  const g = cv.getContext("2d"); if (!g) return null;
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  const [l, b, r, t] = slice, iw = im.naturalWidth, ih = im.naturalHeight;
  const sx = [0, l, iw - r, iw], sy = [0, t, ih - b, ih];
  const dx = [0, bw[3] * dpr, cw - bw[1] * dpr, cw], dy = [0, bw[0] * dpr, ch - bw[2] * dpr, ch];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const sw = sx[i + 1] - sx[i], sh = sy[j + 1] - sy[j]; if (sw <= 0 || sh <= 0) continue;
    // half a pixel into the inner neighbours (the outer edges stay where they are)
    const x0 = dx[i] - (i > 0 ? 0.5 : 0), x1 = dx[i + 1] + (i < 2 ? 0.5 : 0), y0 = dy[j] - (j > 0 ? 0.5 : 0), y1 = dy[j + 1] + (j < 2 ? 0.5 : 0);
    if (x1 - x0 <= 0 || y1 - y0 <= 0) continue;
    g.drawImage(im, sx[i], sy[j], sw, sh, x0, y0, x1 - x0, y1 - y0);
  }
  return cv.toDataURL("image/png");
}

class ScreenUi {
  data: UiFile = { elements: {} };
  readonly regs = new Map<string, UiReg>();
  /** the project's UI images by name (assets/ui) and fonts (assets/fonts), for the elements the data makes */
  images: Record<string, string> = {};
  fonts: Record<string, string> = {};
  /** told when an element registers or leaves (the tuner's list) */
  onChange: (() => void) | null = null;
  /** dev only: where the elements the data makes are put (the edit mode's Canvas layer: it hides the game's #ui) */
  host: HTMLElement | null = null;
  /** dev only: the editor is placing the UI (a button's press does nothing) */
  editing = false;
  /** the store's links a button whose click is "store" opens (the End Card component's, or the project's own) */
  store: { ios: string; android: string } = { ios: "", android: "" };
  /** told when a button the data makes is pressed (its id): the When → Do lists' "a UI button is pressed" */
  readonly onPress: ((id: string) => void)[] = [];
  /** a Render Texture's last picture (rows bottom first) for the Raw Images: the start call's (scene/rendertex.ts) */
  rawSource: (name: string) => { w: number; h: number; data: Uint8Array } | null = () => null;
  /** elements whose store hand-off belongs to the code that guards it (the end card's parts: its 0.5 s tap guard): their
   * Canvas "store" click is not followed (the review of 2026-12-03) */
  readonly guarded = new Set<string>();
  /** the game camera's projection of a 3D object (the start call sets it), for the elements that follow one */
  projector: UiProjector | null = null;
  /** a followed element's last place (its translate), kept while the next differs by less than most of a pixel */
  private followAt = new WeakMap<HTMLElement, [number, number]>();
  /** the elements following a 3D object placed again where it is now (each frame, after the scene is drawn) */
  /** each frame after the scene is drawn: the Raw Images show their Render Texture's last picture */
  drawRaw() {
    for (const [id, e] of Object.entries(this.data.elements)) {
      const m = e.make; if (m?.kind !== "rawimage" || !m.texture) continue;
      const el = this.regs.get(id)?.el; if (!el || !el.isConnected) continue;
      const img = this.rawSource(m.texture), c = el.querySelector<HTMLCanvasElement>('canvas[data-part="raw"]');
      if (!img || !c) continue;
      if (c.width !== img.w || c.height !== img.h) { c.width = img.w; c.height = img.h; }
      const n = img.w * img.h * 4; if (img.data.length < n) continue;
      c.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(img.data.buffer as ArrayBuffer, img.data.byteOffset, n), img.w, img.h), 0, 0);
    }
  }
  followTick() {
    if (!this.projector) return;
    for (const [id, e] of Object.entries(this.data.elements)) if (e.follow?.node && !e.parent && this.regs.has(id)) this.apply(id);
  }
  /** told when a slider, a toggle, a dropdown or an input field changes (its id, its value, its counter) */
  readonly onValue: ((id: string, v: number | string, counter?: string) => void)[] = [];
  /** the controls' values now (a slider's number, a toggle's 1 / 0, a dropdown's index, an input's words) */
  readonly values = new Map<string, number | string>();
  /** a Scroll View's content moved (canvas units, x and y) */
  private scrolled = new Map<string, { x: number; y: number }>();
  /** a control's value set (the game's code, When → Do): shown, its counter told */
  setValue(id: string, v: number | string) {
    const m = this.data.elements[id]?.make; if (!m) return;
    const val = m.kind === "slider" ? this.clampSlider(m, Number(v) || 0) : m.kind === "toggle" ? (Number(v) ? 1 : 0) : v;
    this.values.set(id, val); this.apply(id);
    for (const f of this.onValue) f(id, val, m.counter);
  }
  private clampSlider(m: UiMake, v: number) { const lo = m.min ?? 0, hi = m.max ?? 1, c = Math.min(Math.max(lo, hi), Math.max(Math.min(lo, hi), v)); return m.whole ? Math.round(c) : c; }
  /** a control's value at the start (its data's) */
  startValue(m: UiMake): number | string {
    if (m.kind === "slider") return this.clampSlider(m, m.value ?? m.min ?? 0);
    if (m.kind === "toggle") return m.on ? 1 : 0;
    if (m.kind === "dropdown") return Math.max(0, Math.min((m.options?.length ?? 1) - 1, Math.round(m.value ?? 0)));
    if (m.kind === "input") return m.text ?? "";
    return 0;
  }
  /** a control used: its value kept, the lists and the code told (not in the editor) */
  private used(id: string, v: number | string) {
    const m = this.data.elements[id]?.make; this.values.set(id, v);
    if (this.editing) return;
    for (const f of this.onValue) f(id, v, m?.counter);
    for (const f of this.onPress) f(id);
  }
  // on a resize: at once (the offsets), and again on the next frame, after the game's own code has laid its UI out
  // again for the new size (an anchored or sized element is measured where the code puts it)
  constructor() {
    if (typeof window === "undefined") return;
    addEventListener("resize", () => { this.applyAll(); requestAnimationFrame(() => this.applyAll()); });
    onStrings(() => this.applyAll()); // (the Localization table or the language changed: the texts again)
    // the Studio's preview or the Device page gives the safe area later (--pk-safe-* on the page): laid out again by it
    if (typeof MutationObserver !== "undefined") new MutationObserver(() => { const s = readSafe(); if (s.some((v, i) => v !== safeNow[i])) this.applyAll(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
  }
  load(f: UiFile | null | undefined, images?: Record<string, string>, fonts?: Record<string, string>) {
    this.data = f && typeof f === "object" && f.elements ? f : { elements: {} };
    if (images) this.images = images;
    if (fonts) this.fonts = fonts;
    this.syncActive();
    this.makeAll();
    this.applyAll();
  }
  /** the elements not active (`active: false`) hidden, those made active again shown (the start; an undo in the editor) */
  syncActive() {
    const now = new Set(Object.entries(this.data.elements).filter(([, e]) => e.active === false).map(([id]) => id));
    for (const id of now) if (!this.inactive.has(id)) { this.ruleHid.add(id); const r = this.regs.get(id); if (r) r.el.style.display = "none"; }
    for (const id of this.inactive) if (!now.has(id)) { this.ruleHid.delete(id); const r = this.regs.get(id); if (r) { r.el.style.display = ""; this.apply(id); } }
    this.inactive = now;
  }
  private inactive = new Set<string>();
  /** an element shown on the screen, placed by the data from now on: `textEl` / `colorEl` the parts a text or colour
   * entry changes (none: it takes none) */
  register(id: string, el: HTMLElement, o: { label: string; textEl?: HTMLElement; colorEl?: HTMLElement; made?: boolean }) {
    const r: UiReg = { id, el, label: o.label, textEl: o.textEl, colorEl: o.colorEl, text0: o.textEl?.textContent ?? undefined, color0: o.colorEl?.style.color, made: o.made };
    this.stopAnim(id);
    this.regs.set(id, r); this.apply(id); this.onChange?.();
    if (this.ruleHid.has(id)) el.style.display = "none"; // (not active, or hidden by the game before it came)
    // its animation, in the game (the next frame: the edit mode says it is editing by then), as it shows at the start
    const a = this.data.elements[id]?.anim;
    if (a && typeof requestAnimationFrame !== "undefined") {
      if (a.untilTouch) this.listenTouch();
      requestAnimationFrame(() => { if (!this.editing && this.regs.get(id) === r && el.isConnected && el.style.display !== "none") this.playIn(id); });
    }
  }
  unregister(id: string) { if (this.regs.delete(id)) this.onChange?.(); }
  /** an element of the data's own (`make`) built on the screen (again: its old one goes), placed and registered */
  /** a text's look: a project font (declared once), else a heavy sans-serif; a dark edge under it so it reads over the scene */
  private letters(el: HTMLElement, m: UiMake) {
    el.style.fontWeight = m.bold === false ? "500" : "900"; el.style.color = "#fff";
    const f = m.font && this.fonts[m.font];
    if (f && !document.getElementById(`pk-ui-font-${m.font}`)) { const st = document.createElement("style"); st.id = `pk-ui-font-${m.font}`; st.textContent = `@font-face{font-family:"${m.font}";src:url(${f})}`; document.head.append(st); }
    // (a font with no file in assets/fonts: a font of the phone by that name, the kit's heavy sans-serif where it has none:
    // an earlier playable's Arial Black moved into the Canvas, 2026-12-01)
    const kit = `"Arial Rounded MT Bold", "Arial Black", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    el.style.fontFamily = f ? `"${m.font}", system-ui, sans-serif` : m.font ? `"${m.font}", ${kit}` : kit;
    el.style.cssText += ";paint-order:stroke fill;-webkit-text-stroke:0.12em rgba(30,24,20,.85);text-shadow:0 0.06em 0 rgba(0,0,0,.35)";
  }
  make(id: string) {
    const e = this.data.elements[id], m = e?.make; if (!m) return;
    const old = this.regs.get(id)?.el, kids = old ? [...old.children].filter((c) => (c as HTMLElement).dataset.ui) : [];
    old?.remove();
    // (an image with no picture: Unity's Image with Source Image None, a box of its colour)
    const el = document.createElement(m.kind === "image" && !m.slice && m.image ? "img" : "div");
    el.dataset.ui = id;
    el.style.cssText = "position:fixed;left:0;top:0;pointer-events:none;user-select:none;z-index:6;white-space:nowrap;line-height:1.1";
    let textEl: HTMLElement | undefined;
    if (m.kind === "image" && (m.slice || !m.image)) el.dataset.box = "1"; // (a sliced image: a box its size, its picture drawn by its border; no picture: its colour)
    else if (m.kind === "image") {
      (el as HTMLImageElement).src = this.images[m.image ?? ""] ?? ""; (el as HTMLImageElement).alt = ""; el.addEventListener("load", () => this.apply(id));
      // a flipbook: its pictures loaded ahead (no blank frame the first time round), stepped by the one ticker
      if (m.frames && m.frames.length > 1) { for (const f of m.frames) { const im = new Image(); im.src = this.images[f] ?? ""; } this.flips.set(id, { t: 0, k: 0 }); this.flipTick(); } else this.flips.delete(id);
    }
    else if (m.kind === "text") { el.textContent = m.text ?? "Text"; this.letters(el, m); textEl = el; }
    else if (m.kind === "button") {
      // Unity's Button: its image with its label over it; pressed: a little smaller, then its click (the store, the lists)
      // its plate: the image at the button's width (its height by the picture), or sliced over the button's box
      const img = document.createElement(m.slice ? "div" : "img") as HTMLElement;
      if (m.slice) { img.style.cssText = "position:absolute;inset:0;pointer-events:none"; el.dataset.box = "1"; }
      else { (img as HTMLImageElement).src = this.images[m.image ?? ""] ?? ""; (img as HTMLImageElement).alt = ""; (img as HTMLImageElement).draggable = false; img.style.cssText = "display:block;width:100%;height:auto;pointer-events:none"; img.addEventListener("load", () => this.apply(id)); }
      const lbl = textEl = document.createElement("span"); lbl.textContent = m.text ?? "Button"; this.letters(lbl, m);
      lbl.style.cssText += ";position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);text-align:center;pointer-events:none";
      el.append(img, lbl); el.style.pointerEvents = "auto"; el.style.cursor = "pointer"; el.style.transition = "scale .08s";
      // (a label it is sized by: measured again once the project's fonts are in, a font loading later is wider or narrower)
      if (m.fit && typeof document !== "undefined" && document.fonts) void document.fonts.ready.then(() => { if (this.regs.get(id)?.el === el) this.apply(id); });
      // (a press on it is not the joystick's: the stick listens on the window)
      for (const t of ["pointerdown", "pointermove", "pointerup"]) el.addEventListener(t, (ev) => ev.stopPropagation());
      let down = false;
      el.addEventListener("pointerdown", () => { if (this.editing || !this.interactable(id)) return; down = true; el.dataset.pressed = "1"; this.apply(id); });
      el.addEventListener("pointerup", () => {
        if (!down) return; down = false; delete el.dataset.pressed; this.apply(id);
        if (this.editing) return;
        if (m.click === "store" && !this.guarded.has(id)) void import("../ad/network").then((n) => n.install(this.store));
        for (const f of this.onPress) f(id);
      });
      el.addEventListener("pointerleave", () => { if (down) { down = false; delete el.dataset.pressed; this.apply(id); } });
    } else if (m.kind === "slider" || m.kind === "toggle" || m.kind === "input" || m.kind === "dropdown") {
      textEl = this.control(id, el, m);
    } else if (m.kind === "rawimage") {
      // Unity's Raw Image: its Render Texture's picture each frame on a canvas filling its box (rows come bottom first:
      // turned over by CSS)
      el.dataset.box = "1";
      const c = document.createElement("canvas"); c.dataset.part = "raw";
      c.style.cssText = "display:block;width:100%;height:100%;transform:scaleY(-1);pointer-events:none;border-radius:inherit";
      el.append(c);
    } else {
      // a panel: a box (its fill and corners, or its picture) the elements in it are placed in (a Scroll View: dragged
      // and wheeled to move what sits in it)
      el.dataset.box = "1"; el.style.whiteSpace = "normal";
      if (m.kind === "scroll") this.scroller(id, el, m);
    }
    // in its panel (made first), else on the screen
    const parentEl = e.parent ? this.regs.get(e.parent)?.el : null;
    (parentEl ?? this.host ?? document.getElementById("ui") ?? document.body).append(el);
    for (const k of kids) el.append(k); // (a panel made again keeps what sits in it)
    if (this.ruleHid.has(id)) el.style.display = "none"; // (made again: one the game hid stays hidden)
    // its name, as Unity's Hierarchy shows a GameObject's, with its kind
    const label = `${e.label ?? id} (${m.kind})`;
    this.register(id, el, { label, textEl, colorEl: textEl, made: true });
  }
  /** a control drawn at its size and value */
  private layControl(id: string, el: HTMLElement, m: UiMake, u: number, bw0: number, bh0: number) {
    const v = this.values.get(id) ?? this.startValue(m);
    if (m.kind === "slider") {
      const [w, hh] = m.box ?? [360, 36], lo = m.min ?? 0, hi = m.max ?? 1, f = hi !== lo ? (Number(v) - lo) / (hi - lo) : 0, H = hh * u;
      Object.assign(el.style, { width: `${Math.round(w * u)}px`, height: `${Math.round(H)}px`, borderRadius: `${H / 2}px`, background: m.fill ?? "rgba(0,0,0,.45)" });
      const bar = el.querySelector<HTMLElement>('[data-part="bar"]'), knob = el.querySelector<HTMLElement>('[data-part="knob"]');
      if (bar) Object.assign(bar.style, { width: `${Math.max(0, Math.min(1, f)) * 100}%`, background: m.barColor ?? "#7bd88f", borderRadius: `${H / 2}px` });
      if (knob) { const K = H * 1.5; Object.assign(knob.style, { width: `${K}px`, height: `${K}px`, left: `calc(${Math.max(0, Math.min(1, f)) * 100}% - ${K / 2}px)`, marginTop: `${-K / 2}px`, background: m.knobColor ?? "#ffffff" }); }
      return;
    }
    if (m.kind === "toggle") {
      el.style.fontSize = `${(m.size ?? 40) * u}px`; el.style.width = ""; el.style.height = "";
      const lbl = el.lastElementChild as HTMLElement; edge(lbl, m);
      const box = el.querySelector<HTMLElement>('[data-part="box"]'), mark = el.querySelector<HTMLElement>('[data-part="mark"]'), on = !!Number(v), col = m.barColor ?? "#7bd88f";
      if (box && mark) {
        if (m.toggleStyle === "switch") {
          Object.assign(box.style, { width: "2.1em", height: "1.15em", borderRadius: "0.6em", background: on ? col : "rgba(0,0,0,.45)" });
          Object.assign(mark.style, { width: "0.85em", height: "0.85em", top: "0.05em", left: on ? "1.05em" : "0.05em", borderRadius: "50%", background: "#fff", opacity: "1" });
        } else {
          Object.assign(box.style, { width: "1.15em", height: "1.15em", borderRadius: "0.2em", background: on ? col : "rgba(0,0,0,.45)" });
          Object.assign(mark.style, { left: "0.3em", top: "0.08em", width: "0.32em", height: "0.62em", border: "solid #fff", borderWidth: "0 0.14em 0.14em 0", transform: "rotate(45deg)", opacity: on ? "1" : "0", background: "none" });
        }
      }
      return;
    }
    // an input field or a dropdown: its box, its words' size, its colours
    const [w, hh] = m.box ?? [420, 80];
    Object.assign(el.style, { width: `${Math.round((m.box ? w : bw0 > 160 ? bw0 : 420) * u)}px`, height: `${Math.round((m.box ? hh : bh0 > 160 ? bh0 : 80) * u)}px`, borderRadius: `${(m.radius ?? 14) * u}px`,
      background: m.fill ?? "#ffffff", color: this.data.elements[id]?.color ?? "#222222", fontSize: `${(m.size ?? 34) * u}px`, fontWeight: m.bold === false ? "500" : "700", fontFamily: "system-ui, -apple-system, sans-serif", textAlign: m.align ?? "left" });
    const f = el.firstElementChild as HTMLInputElement | HTMLSelectElement | null;
    if (f) { f.disabled = this.editing; if (f instanceof HTMLSelectElement && f.value !== String(v)) f.value = String(v); if (f instanceof HTMLInputElement && document.activeElement !== f && f.value !== String(v)) f.value = String(v); }
  }
  /** a control's parts and its input: Unity's Slider (a track, its filled part, a knob dragged along it), Toggle (a box
   * with a tick, or a switch, and its label), Input Field and Dropdown (the page's own field and list, styled) */
  private control(id: string, el: HTMLElement, m: UiMake): HTMLElement | undefined {
    if (!this.values.has(id)) this.values.set(id, this.startValue(m));
    el.dataset.box = "1"; el.style.pointerEvents = "auto"; el.style.touchAction = "none";
    // (a press on it is not the joystick's)
    for (const t of ["pointerdown", "pointermove", "pointerup"]) el.addEventListener(t, (ev) => ev.stopPropagation());
    if (m.kind === "slider") {
      el.style.cursor = "pointer";
      const bar = document.createElement("div"), knob = document.createElement("div");
      bar.dataset.part = "bar"; knob.dataset.part = "knob";
      bar.style.cssText = "position:absolute;left:0;top:0;bottom:0;pointer-events:none";
      knob.style.cssText = "position:absolute;top:50%;border-radius:50%;pointer-events:none;box-shadow:0 2px 6px rgba(0,0,0,.4)";
      el.append(bar, knob);
      const at = (cx: number) => { const r = el.getBoundingClientRect(), f = Math.min(1, Math.max(0, (cx - r.left) / Math.max(1, r.width))); const lo = m.min ?? 0, hi = m.max ?? 1; return this.clampSlider(m, lo + (hi - lo) * f); };
      let held = false;
      el.addEventListener("pointerdown", (ev) => { if (this.editing || !this.interactable(id)) return; held = true; el.setPointerCapture?.(ev.pointerId); this.values.set(id, at(ev.clientX)); this.apply(id); });
      el.addEventListener("pointermove", (ev) => { if (!held) return; const v = at(ev.clientX); if (v !== this.values.get(id)) { this.values.set(id, v); this.apply(id); for (const f of this.onValue) f(id, v, m.counter); } });
      el.addEventListener("pointerup", () => { if (!held) return; held = false; this.used(id, this.values.get(id) ?? 0); });
      return undefined;
    }
    if (m.kind === "toggle") {
      el.style.cursor = "pointer"; el.style.display = "flex"; el.style.alignItems = "center"; el.style.gap = "0.35em";
      const box = document.createElement("div"), mark = document.createElement("div"), lbl = document.createElement("span");
      box.dataset.part = "box"; mark.dataset.part = "mark";
      box.style.cssText = "position:relative;flex:none;box-sizing:border-box;border:0.1em solid rgba(255,255,255,.9);pointer-events:none;transition:background .12s";
      mark.style.cssText = "position:absolute;pointer-events:none;transition:left .12s, opacity .12s";
      box.append(mark); lbl.textContent = m.text ?? "Toggle"; this.letters(lbl, m); lbl.style.pointerEvents = "none";
      el.append(box, lbl);
      el.addEventListener("click", () => { if (this.editing || !this.interactable(id)) return; const v = Number(this.values.get(id)) ? 0 : 1; this.values.set(id, v); this.apply(id); this.used(id, v); });
      return lbl;
    }
    // an input field or a dropdown: the page's own control in the box
    const f = document.createElement(m.kind === "input" ? "input" : "select") as HTMLInputElement | HTMLSelectElement;
    f.style.cssText = "width:100%;height:100%;box-sizing:border-box;border:0;outline:none;background:transparent;font:inherit;color:inherit;padding:0 0.5em;text-align:inherit;appearance:none;-webkit-appearance:none";
    if (f instanceof HTMLInputElement) { f.type = "text"; f.value = String(this.values.get(id) ?? ""); f.placeholder = m.placeholder ?? "Enter text…"; f.maxLength = 40; }
    else { for (const [k, o] of (m.options ?? ["Option A", "Option B"]).entries()) f.append(new Option(o, String(k))); f.value = String(this.values.get(id) ?? 0); el.dataset.dropdown = "1"; }
    f.disabled = this.editing; f.setAttribute("aria-label", id);
    f.addEventListener("change", () => this.used(id, f instanceof HTMLSelectElement ? Number(f.value) : f.value));
    f.addEventListener("keydown", (ev) => ev.stopPropagation()); // (the game's keys: not while typing)
    el.append(f);
    return undefined;
  }
  /** a Scroll View's drag and wheel: its content moved inside its box, held within its ends, easing on after a flick */
  private scroller(id: string, el: HTMLElement, m: UiMake) {
    el.style.pointerEvents = "auto"; el.style.touchAction = "none"; el.style.cursor = "grab";
    const dir = () => this.data.elements[id]?.make?.scrollDir ?? m.scrollDir ?? "vertical";
    let drag: { x: number; y: number; ox: number; oy: number; t: number } | null = null, vx = 0, vy = 0, raf = 0;
    const k = () => { const u = unitPx(sideNow()), q = shownRect(el); return q && el.offsetWidth ? (q.width / el.offsetWidth) * u : u; };
    const go = (x: number, y: number) => { const c = this.clampScroll(id, x, y); this.scrolled.set(id, c); this.applyKids(id); return c; };
    const coast = () => { vx *= 0.92; vy *= 0.92; const o = this.scrolled.get(id) ?? { x: 0, y: 0 }; go(o.x + vx, o.y + vy); if (Math.abs(vx) + Math.abs(vy) > 0.3) raf = requestAnimationFrame(coast); };
    el.addEventListener("pointerdown", (ev) => {
      ev.stopPropagation(); if (this.editing) return; cancelAnimationFrame(raf);
      const o = this.scrolled.get(id) ?? { x: 0, y: 0 }; drag = { x: ev.clientX, y: ev.clientY, ox: o.x, oy: o.y, t: performance.now() }; vx = vy = 0;
      el.setPointerCapture?.(ev.pointerId);
    });
    el.addEventListener("pointermove", (ev) => {
      if (!drag) return; ev.stopPropagation(); const s = k(), d = dir();
      const was = this.scrolled.get(id) ?? { x: 0, y: 0 };
      const c = go(d === "vertical" ? drag.ox : drag.ox - (ev.clientX - drag.x) / s, d === "horizontal" ? drag.oy : drag.oy - (ev.clientY - drag.y) / s);
      vx = c.x - was.x; vy = c.y - was.y;
    });
    el.addEventListener("pointerup", (ev) => { ev.stopPropagation(); if (!drag) return; drag = null; raf = requestAnimationFrame(coast); });
    el.addEventListener("wheel", (ev) => { ev.preventDefault(); ev.stopPropagation(); const o = this.scrolled.get(id) ?? { x: 0, y: 0 }, d = dir(), s = k(); go(d === "vertical" ? o.x : o.x + (ev.deltaX || (d === "horizontal" ? ev.deltaY : 0)) / s, d === "horizontal" ? o.y : o.y + ev.deltaY / s); }, { passive: false });
  }
  /** a Scroll View's offset held between its content's ends (canvas units) */
  private clampScroll(id: string, x: number, y: number) {
    const m = this.data.elements[id]?.make, el = this.regs.get(id)?.el; if (!m || !el) return { x: 0, y: 0 };
    const u = unitPx(sideNow()), vw = el.offsetWidth / u, vh = el.offsetHeight / u, [cw, ch] = m.content ?? [vw, vh * 2];
    return { x: Math.max(0, Math.min(Math.max(0, cw - vw), x)), y: Math.max(0, Math.min(Math.max(0, ch - vh), y)) };
  }
  /** the Scroll View's content moved (the game's code; the editor's preview) */
  scrollTo(id: string, x: number, y: number) { this.scrolled.set(id, this.clampScroll(id, x, y)); this.applyKids(id); }
  scrollOf(id: string) { return this.scrolled.get(id) ?? { x: 0, y: 0 }; }
  /** Unity's Sliced image on a box: its picture's corners kept, its edges and middle stretched. Drawn once at the box's
   * size as one picture (a canvas, kept by size): the border's nine pieces drawn apart left faint seams between them,
   * at rest and more so while a pulse scaled them (the Raft Hero test's cards and PLAY NOW, 2026-12-02). The box keeps
   * its border's widths (transparent), so what sits in it stays where it was; until the picture is drawn, the border's
   * pieces show it. None: off */
  private skin(el: HTMLElement, image: string | undefined, slice: [number, number, number, number] | undefined, k: number) {
    const src = image && this.images[image];
    if (!src || !slice) {
      Object.assign(el.style, { borderImage: "", borderStyle: "", borderWidth: "" });
      if (el.dataset.sliced) { Object.assign(el.style, { backgroundImage: "", backgroundSize: "", backgroundOrigin: "", backgroundClip: "", backgroundRepeat: "" }); delete el.dataset.sliced; }
      return;
    }
    // (whole pixels: a border drawn 21 px wide with its picture's slices at 21.7 px leaves hairline gaps between them)
    const [l, b, r, t] = slice, bw = [t, r, b, l].map((v) => Math.round(v * k)), w = bw.map((v) => `${v}px`).join(" ");
    // (a button's plate fills its button: the button's size)
    const sized = el.style.width ? el : (el.parentElement ?? el), W = parseFloat(sized.style.width), H = parseFloat(sized.style.height), dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    const key = `${src}|${W}x${H}|${bw.join(",")}|${slice.join(",")}|${dpr}`;
    el.dataset.sliced = key;
    Object.assign(el.style, { boxSizing: "border-box", borderStyle: "solid", borderColor: "transparent", borderWidth: w });
    const done = slicedDrawn.get(key);
    if (done) { Object.assign(el.style, { borderImage: "", backgroundImage: `url(${done})`, backgroundSize: "100% 100%", backgroundOrigin: "border-box", backgroundClip: "border-box", backgroundRepeat: "no-repeat" }); return; }
    el.style.borderImage = `url(${src}) ${t} ${r} ${b} ${l} fill / ${w} stretch`;
    if (!(W > 0 && H > 0)) return;
    void drawSliced(src, W, H, dpr, slice, bw).then((url) => {
      if (!url) return;
      slicedDrawn.set(key, url);
      // (still this box's picture at this size: it may have changed while the picture was drawn)
      if (el.dataset.sliced === key) Object.assign(el.style, { borderImage: "", backgroundImage: `url(${url})`, backgroundSize: "100% 100%", backgroundOrigin: "border-box", backgroundClip: "border-box", backgroundRepeat: "no-repeat" });
    });
  }
  /** Unity's Mask on a panel: what sits in it clipped to its box (its rounded corners) or to its picture's shape (sliced:
   * its border kept as it stretches); its own picture or colour hidden when Show Mask Graphic is off */
  private maskOf(el: HTMLElement, m: UiMake, img: string, u: number) {
    const st = el.style, k = u * (m.sliceScale ?? 1);
    st.clipPath = ""; for (const p of ["-webkit-mask-image", "mask-image", "-webkit-mask-size", "mask-size", "-webkit-mask-box-image"]) st.setProperty(p, "");
    if (!m.mask) return;
    if (m.mask === "picture" && img) {
      if (m.slice) { const [l, b, r, t] = m.slice; st.setProperty("-webkit-mask-box-image", `url(${img}) ${t} ${r} ${b} ${l} / ${Math.round(t * k)}px ${Math.round(r * k)}px ${Math.round(b * k)}px ${Math.round(l * k)}px stretch`); }
      else for (const [p, v] of [["-webkit-mask-image", `url(${img})`], ["mask-image", `url(${img})`], ["-webkit-mask-size", "100% 100%"], ["mask-size", "100% 100%"]]) st.setProperty(p, v);
    } else st.clipPath = `inset(0 round ${m.slice && img ? 0 : (m.radius ?? 24) * u}px)`;
    if (m.maskHide) { st.background = "none"; st.borderImage = ""; st.borderColor = "transparent"; }
  }
  /** Unity's Filled image: cut to its amount from its origin (a clip), or round from the top (a conic mask) */
  private fillOf(el: HTMLElement, m: UiMake, eased = true) {
    const f = m.filled;
    // a fill the game moves each frame (setFill) is eased by the game already: no CSS transition on top of it, restarted each
    // frame (2026-11-30 (review): the easing ran twice)
    el.style.transition = eased ? "clip-path .2s, -webkit-mask-image .2s" : "none";
    if (!f) { el.style.clipPath = ""; el.style.setProperty("-webkit-mask-image", ""); el.style.setProperty("mask-image", ""); return; }
    const a = Math.min(1, Math.max(0, Number(f.amount) || 0)), cut = `${((1 - a) * 100).toFixed(2)}%`;
    if (f.method === "radial") {
      const mask = `conic-gradient(#000 ${(a * 360).toFixed(1)}deg, transparent 0)`;
      el.style.clipPath = ""; el.style.setProperty("-webkit-mask-image", mask); el.style.setProperty("mask-image", mask);
      return;
    }
    el.style.setProperty("-webkit-mask-image", ""); el.style.setProperty("mask-image", "");
    const o = f.origin ?? (f.method === "vertical" ? "bottom" : "left");
    el.style.clipPath = o === "left" ? `inset(0 ${cut} 0 0)` : o === "right" ? `inset(0 0 0 ${cut})` : o === "bottom" ? `inset(${cut} 0 0 0)` : `inset(0 0 ${cut} 0)`;
  }
  /** a Filled image's amount (0 … 1), changed while the game runs (When → Do, a project's code) */
  setFill(id: string, amount: number) {
    const m = this.data.elements[id]?.make; if (!m?.filled) return; m.filled.amount = Math.min(1, Math.max(0, amount));
    // only the cut changes: the fill redrawn on its element, never the whole element placed again (a layout each frame)
    const r = this.regs.get(id); if (r && m.kind === "image") this.fillOf(r.el, m, false); else this.apply(id);
  }
  /** an element shown or hidden while the game runs (When → Do): what sits in a panel goes with it; its entrance or exit
   * played (a touch does not bring back what a rule hid) */
  show(id: string, on: boolean) {
    if (!this.regs.has(id)) return;
    if (on) this.ruleHid.delete(id); else this.ruleHid.add(id);
    this.touchHid.delete(id);
    this.shown(id, on);
  }
  private shown(id: string, on: boolean) {
    const r = this.regs.get(id); if (!r) return;
    const el = r.el, a = this.data.elements[id]?.anim;
    if (on) {
      const was = el.style.display === "none" || this.leaving.has(id);
      this.leaving.delete(id); el.style.display = ""; this.apply(id);
      // its entrance, and those of what sits in it (Unity: a GameObject turned on runs its children's Animators again)
      if (was && !this.editing) for (const k of [id, ...this.inside(id)]) if (this.data.elements[k]?.anim) this.playIn(k);
      return;
    }
    if (el.style.display === "none" || this.leaving.has(id)) return;
    const gone = () => { this.leaving.delete(id); this.stopAnim(id); el.style.display = "none"; if (this.grouped(id)) this.apply(id); };
    if (a?.out && !this.editing) { this.leaving.add(id); this.playOut(id, gone); } else gone();
  }
  /** what sits in a panel, at any depth */
  private inside(id: string): string[] { const out: string[] = []; for (const [k, e] of Object.entries(this.data.elements)) if (e.parent === id && k !== id) out.push(k, ...this.inside(k)); return out; }

  // ---- the elements' animations (UiAnim), with the Web Animations API: its moves added to the element's own transform
  // (its place and scale are the `translate` and `scale` properties), so an animated element keeps its place
  private anims = new Map<string, Animation[]>();
  private ruleHid = new Set<string>();
  private touchHid = new Set<string>();
  private leaving = new Set<string>();
  private backT = new Map<string, ReturnType<typeof setTimeout>>();
  private touching = false;
  private stopAnim(id: string) { for (const x of this.anims.get(id) ?? []) x.cancel(); this.anims.delete(id); }
  /** every animation stopped (the edit mode: the UI stands still while it is placed) */
  stopAnims() { for (const id of [...this.anims.keys()]) this.stopAnim(id); for (const t of this.backT.values()) clearTimeout(t); this.backT.clear(); }
  /** the scale the element is drawn at (its own and its panels'): a move in its transform is counted in it */
  private drawnScale(el: HTMLElement) { let s = 1; for (let a: HTMLElement | null = el; a && a.dataset.ui; a = a.parentElement) s *= Number(a.style.scale || 1) || 1; return s; }
  private run(id: string, tf: Keyframe[] | undefined, op: Keyframe[] | undefined, o: KeyframeAnimationOptions): Animation[] {
    const el = this.regs.get(id)?.el; if (!el || typeof el.animate !== "function") return [];
    const xs: Animation[] = [];
    // (a browser that cannot add a move to the element's own transform, Safari before 16, would replace it: an element
    // whose code sets one keeps it, unanimated, instead of jumping)
    if (tf && (addsMoves() || !el.style.transform)) xs.push(el.animate(tf, { ...o, composite: "add" }));
    if (op) xs.push(el.animate(op, o));
    this.anims.set(id, [...(this.anims.get(id) ?? []), ...xs]);
    return xs;
  }
  private stepKeys(id: string, st: UiAnimStep): { tf?: Keyframe[]; op?: Keyframe[]; easing: string } {
    const el = this.regs.get(id)!.el;
    if (st.kind === "pop") return { tf: [{ transform: "scale(0)" }, { transform: "scale(1.12)", offset: 0.6 }, { transform: "scale(1)" }], op: [{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 1 }], easing: "ease-out" };
    if (st.kind === "zoom") return { tf: [{ transform: "scale(1.8)" }, { transform: "scale(1)" }], op: [{ opacity: 0 }, { opacity: 1 }], easing: "cubic-bezier(.2,.8,.3,1)" };
    if (st.kind === "fade") return { op: [{ opacity: 0 }, { opacity: 1 }], easing: "ease-out" };
    // slide: from just beyond the screen's edge (the Game view's phone in the editor)
    const q = shownRect(el), f = screenRect() ?? new DOMRect(0, 0, window.innerWidth, window.innerHeight), from = st.from ?? "bottom";
    let dx = 0, dy = 0;
    if (q) { if (from === "left") dx = f.left - q.right - 8; else if (from === "right") dx = f.right - q.left + 8; else if (from === "top") dy = f.top - q.bottom - 8; else dy = f.bottom - q.top + 8; }
    const k = 1 / this.drawnScale(el);
    return { tf: [{ transform: `translate(${(dx * k).toFixed(1)}px, ${(dy * k).toFixed(1)}px)` }, { transform: "translate(0px, 0px)" }], easing: "cubic-bezier(.2,.9,.3,1.1)" };
  }
  private loopKeys(id: string, L: UiLoop): { tf?: Keyframe[]; op?: Keyframe[]; easing: string; period: number } {
    const el = this.regs.get(id)!.el, d = LOOP_DEFAULTS[L.kind] ?? LOOP_DEFAULTS.pulse, a = L.amount ?? d.amount, period = Math.max(0.1, L.period ?? d.period);
    const k = unitPx() / this.drawnScale(el), px = (v: number) => `${(v * k).toFixed(1)}px`;
    switch (L.kind) {
      case "bob": return { tf: [{ transform: "translate(0px, 0px)" }, { transform: `translate(0px, ${px(-a)})` }, { transform: "translate(0px, 0px)" }], easing: "ease-in-out", period };
      case "shake": return { tf: [0, -a, a, -0.6 * a, 0.6 * a, 0, 0].map((r, i) => ({ transform: `rotate(${r}deg)`, offset: [0, 0.08, 0.16, 0.24, 0.32, 0.4, 1][i] })), easing: "ease-in-out", period };
      case "spin": return { tf: [{ transform: "rotate(0deg)" }, { transform: `rotate(${a < 0 ? -360 : 360}deg)` }], easing: "linear", period };
      case "tap": {
        const up = { transform: "translate(0px, 0px) scale(1)" };
        return { tf: [up, { transform: `translate(0px, ${px(6)}) scale(${1 - a})`, offset: 0.3 }, { ...up, offset: 0.55 }, up], easing: "ease-in-out", period };
      }
      case "drag": {
        const [tx, ty] = L.to ?? [200, 0], at = (x: number, y: number, s: number, offset: number) => ({ transform: `translate(${px(x)}, ${px(y)}) scale(${s})`, offset });
        return { tf: [at(0, 0, 1, 0), at(0, 0, 0.88, 0.15), at(tx, ty, 0.88, 0.7), at(tx, ty, 1, 0.85), at(tx, ty, 1, 1)],
          op: [{ opacity: 0, offset: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.75 }, { opacity: 0, offset: 0.92 }, { opacity: 0, offset: 1 }], easing: "ease-in-out", period };
      }
      case "keys": {
        // its keys in time order over the period (one key's values held, none: still); offsets from its place
        const ks = [...(L.keys ?? [])].sort((p, q) => p.t - q.t), per = Math.max(0.05, L.period ?? (ks.length ? ks[ks.length - 1].t : 1));
        if (!ks.length) return { tf: [{ transform: "none" }, { transform: "none" }], easing: "linear", period: per };
        const at = (k: UiKey) => Math.min(1, Math.max(0, k.t / per));
        const tf = ks.map((k) => ({ transform: `translate(${px(k.x ?? 0)}, ${px(k.y ?? 0)}) rotate(${-(k.rot ?? 0)}deg) scale(${k.scale ?? 1})`, offset: at(k) }));
        const op = ks.some((k) => k.alpha !== undefined) ? ks.map((k) => ({ opacity: Math.min(1, Math.max(0, k.alpha ?? 1)), offset: at(k) })) : undefined;
        // (the clip's ends: its first key from 0, its last to the end, so a loop holds them)
        if (tf[0].offset > 0) { tf.unshift({ ...tf[0], offset: 0 }); op?.unshift({ ...op[0], offset: 0 }); }
        if (tf[tf.length - 1].offset < 1) { tf.push({ ...tf[tf.length - 1], offset: 1 }); op?.push({ ...op[op.length - 1], offset: 1 }); }
        return { tf, op, easing: "ease-in-out", period: per };
      }
      default: return { tf: [{ transform: "scale(1)" }, { transform: `scale(${1 + a})` }, { transform: "scale(1)" }], easing: "ease-in-out", period };
    }
  }
  /** its entrance, then its loop (`force`: in the edit mode too, the ▶ preview) */
  playIn(id: string, force = false) {
    const a = this.data.elements[id]?.anim; if (!a || !this.regs.has(id) || (this.editing && !force)) return;
    this.stopAnim(id);
    const loop = () => {
      if (!a.loop || !this.regs.has(id)) return;
      const ks = this.loopKeys(id, a.loop), once = a.loop.kind === "keys" && a.loop.once;
      const delay = Math.max(0, a.loop.delay ?? 0) * 1000;
      this.run(id, ks.tf, ks.op, { duration: ks.period * 1000, iterations: once ? 1 : Infinity, easing: ks.easing, ...(delay ? { delay } : {}), ...(once ? { fill: "forwards" as const } : {}) });
    };
    if (!a.in) { loop(); return; }
    const ks = this.stepKeys(id, a.in);
    const xs = this.run(id, ks.tf, ks.op, { duration: Math.max(0.05, a.in.time ?? 0.35) * 1000, delay: Math.max(0, a.in.delay ?? 0) * 1000, easing: ks.easing, fill: "backwards" });
    if (xs.length) void Promise.all(xs.map((x) => x.finished)).then(loop, () => {}); else loop();
  }
  /** its exit, then `done` (`force`: the ▶ preview) */
  playOut(id: string, done: () => void, force = false) {
    const st = this.data.elements[id]?.anim?.out;
    if (!st || !this.regs.has(id) || (this.editing && !force)) { done(); return; }
    this.stopAnim(id);
    const ks = this.stepKeys(id, st);
    const xs = this.run(id, ks.tf, ks.op, { duration: Math.max(0.05, st.time ?? 0.3) * 1000, delay: Math.max(0, st.delay ?? 0) * 1000, easing: ks.easing, direction: "reverse", fill: "forwards" });
    if (xs.length) void Promise.all(xs.map((x) => x.finished)).then(done, () => {}); else done();
  }
  /** words a text shows now in place of its own (the game's: a Quest List's step), never saved; none: its own */
  private said = new Map<string, string>();
  setText(id: string, words: string) { if (this.said.get(id) === words) return; this.said.set(id, words); if (this.regs.has(id)) this.apply(id); }
  /** the number a count text shows now (the game rolls it; the edit mode shows 0) */
  private counts = new Map<string, number>();
  setCount(id: string, n: number) {
    if (this.counts.get(id) === n) return; this.counts.set(id, n);
    const r = this.regs.get(id), c = this.data.elements[id]?.make?.count; if (!r?.textEl || !c) return;
    const was = r.textEl.textContent ?? "", now = countText(c, n); r.textEl.textContent = now;
    // placed again when its width can have changed (a digit more or less: "999" → "1,000"), so it stays where it is
    // anchored (2026-11-30 (review): the money pill's number grew to the right past the pill's edge); not each frame
    if (now.length !== was.length || this.data.elements[id]?.make?.autoSize) this.apply(id);
  }
  /** its buttons take a press: no Canvas Group over it, or none that says not */
  interactable(id: string): boolean { for (let k: string | undefined = id, n = 0; k && n < 20; k = this.data.elements[k]?.parent, n++) if (this.data.elements[k]?.group?.interactable === false) return false; return true; }
  /** a change floating up from a count text and fading ("+25"), in its letters */
  floatChange(id: string, d: number) {
    const r = this.regs.get(id), c = this.data.elements[id]?.make?.count, q = r ? shownRect(r.el) : null; if (!r || !c || !q || !d || typeof r.el.animate !== "function") return;
    const f = document.createElement("div"), cs = getComputedStyle(r.el);
    f.textContent = (d > 0 ? "+" : "−") + countText({ ...c, prefix: "", suffix: "" }, Math.abs(d));
    // on the screen's layer, counted from its box: inside a panel (its translate and scale) or the editor's phone frame, a
    // fixed position is counted from that box, not the window
    const host = this.host ?? document.getElementById("ui") ?? document.body, hr = host === document.body ? new DOMRect(0, 0, 0, 0) : host.getBoundingClientRect();
    f.style.cssText = `position:absolute;left:${q.left - hr.left + q.width / 2}px;top:${q.top - hr.top}px;translate:-50% -50%;pointer-events:none;z-index:7;white-space:nowrap;font:${cs.font};color:${d > 0 ? cs.color : "#ff6b5e"};paint-order:stroke fill;-webkit-text-stroke:${cs.getPropertyValue("-webkit-text-stroke")};text-shadow:${cs.textShadow};font-size:${parseFloat(cs.fontSize) * 0.7}px`;
    host.append(f);
    const a = f.animate([{ transform: "translateY(0px)", opacity: 1 }, { transform: `translateY(${-q.height * 1.6}px)`, opacity: 1, offset: 0.6 }, { transform: `translateY(${-q.height * 2.2}px)`, opacity: 0 }], { duration: 900, easing: "ease-out" });
    void a.finished.then(() => f.remove(), () => f.remove());
  }
  /** a When → Do's "animate a UI element": `punch` (bigger and back) or `shake` (a wiggle) once, over whatever it is
   * doing (any element, its own animation or none); `in` its entrance and loop again; `loop` its loop from now; `stop`
   * it stands still */
  /** each element's punch or shake playing now (one at a time) */
  private kicks = new Map<string, Animation[]>();
  animate(id: string, what: "punch" | "shake" | "in" | "loop" | "stop", force = false) {
    if (!this.regs.has(id) || (this.editing && !force)) return;
    if (what === "stop") { this.stopAnim(id); return; }
    if (what === "in") { this.playIn(id); return; }
    if (what === "loop") { const L = this.data.elements[id]?.anim?.loop; this.stopAnim(id); if (L) { const ks = this.loopKeys(id, L); this.run(id, ks.tf, ks.op, { duration: ks.period * 1000, iterations: Infinity, easing: ks.easing, delay: Math.max(0, L.delay ?? 0) * 1000 }); } return; }
    const tf = what === "punch" ? [{ transform: "scale(1)" }, { transform: "scale(1.25)", offset: 0.35 }, { transform: "scale(0.95)", offset: 0.7 }, { transform: "scale(1)" }]
      : [0, -10, 10, -6, 6, 0].map((r) => ({ transform: `rotate(${r}deg)` }));
    // a punch (or shake) while the last still plays starts again in its place (DOTween's DOPunchScale after DOComplete): the
    // two are added to the element's own transform, so overlapping ones multiplied (money picked up coin by coin: four
    // punches at once, 1.25⁴ ≈ 2.4×, the number far out of its pill)
    const was = this.kicks.get(id); if (was) { for (const x of was) x.cancel(); this.anims.set(id, (this.anims.get(id) ?? []).filter((y) => !was.includes(y))); }
    const xs = this.run(id, tf, undefined, { duration: what === "punch" ? 300 : 400, easing: "ease-out" });
    this.kicks.set(id, xs);
    // (done: off the list, so a relayout measures nothing it no longer has)
    for (const x of xs) void x.finished.then(() => { const l = this.anims.get(id)?.filter((y) => y !== x); if (l?.length) this.anims.set(id, l); else if (l) this.anims.delete(id); }, () => {});
  }
  /** dev only (the editor's ▶ on a number text, as DOTween Pro's Preview plays a DOCounter): it rolls from what it shows
   * by `change` as the game rolls it (its time, eased out; its punch; the change floating up), holds a moment, then shows
   * what it showed again; the time it takes (ms) */
  previewCount(id: string, change: number): number {
    const c = this.data.elements[id]?.make?.count; if (!c || !this.regs.has(id)) return 0;
    const from = this.counts.get(id) ?? 0, to = Math.max(0, from + change), T = Math.max(0.01, c.time ?? 0.5) * 1000, t0 = performance.now(), turn = (this.previewTurn.get(id) ?? 0) + 1;
    this.previewTurn.set(id, turn);
    if (c.float) this.floatChange(id, to - from);
    if (c.punch) this.animate(id, "punch", true);
    const step = () => {
      if (this.previewTurn.get(id) !== turn) return;
      const k = Math.min(1, (performance.now() - t0) / T), e = 1 - (1 - k) * (1 - k);
      this.setCount(id, Math.round(from + (to - from) * e));
      if (k < 1) requestAnimationFrame(step);
      else setTimeout(() => { if (this.previewTurn.get(id) === turn) this.setCount(id, from); }, 1200);
    };
    requestAnimationFrame(step);
    return T + 1200;
  }
  private previewTurn = new Map<string, number>();
  /** the flipbooks (an Image's frames) as they play: their time and frame; `until` a preview in the editor runs to */
  private flips = new Map<string, { t: number; k: number; until?: number }>();
  private flipLast = 0; private flipOn = false;
  private flipTick() {
    if (this.flipOn || typeof requestAnimationFrame === "undefined") return; this.flipOn = true; this.flipLast = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - this.flipLast) / 1000); this.flipLast = now;
      for (const [id, f] of this.flips) {
        const m = this.data.elements[id]?.make, r = this.regs.get(id);
        if (!m?.frames || m.frames.length < 2 || !r) { this.flips.delete(id); continue; }
        const playing = !this.editing || (f.until !== undefined && now < f.until);
        if (!playing) { if (f.k !== 0) { f.k = 0; f.t = 0; (r.el as HTMLImageElement).src = this.images[m.frames[0]] ?? ""; } continue; }
        f.t += dt * Math.max(0, m.fps ?? 12);
        const k = m.loop === false ? Math.min(m.frames.length - 1, Math.floor(f.t)) : Math.floor(f.t) % m.frames.length;
        if (k !== f.k) { f.k = k; (r.el as HTMLImageElement).src = this.images[m.frames[k]] ?? ""; }
      }
      if (this.flips.size) requestAnimationFrame(step); else this.flipOn = false;
    };
    requestAnimationFrame(step);
  }
  /** dev only (the editor's ▶ on a flipbook): played for `ms`, then its first frame again */
  previewFlip(id: string, ms = 2500) { const f = this.flips.get(id); if (!f) return; f.t = 0; f.until = performance.now() + ms; }
  /** dev only (the editor's ▶): its entrance, its loop twice round, its exit, then it stands still again; the time it
   * takes (ms) */
  preview(id: string): number {
    const a = this.data.elements[id]?.anim; if (!a) return 0;
    const inT = a.in ? Math.max(0.05, a.in.time ?? 0.35) + Math.max(0, a.in.delay ?? 0) : 0;
    const loopT = a.loop ? Math.max(0, a.loop.delay ?? 0) + 2 * Math.max(0.1, a.loop.period ?? LOOP_DEFAULTS[a.loop.kind]?.period ?? 1) : 0;
    const outT = a.out ? Math.max(0.05, a.out.time ?? 0.3) + Math.max(0, a.out.delay ?? 0) : 0;
    this.playIn(id, true);
    setTimeout(() => { if (this.anims.has(id)) this.playOut(id, () => setTimeout(() => this.stopAnim(id), 250), true); }, (inT + loopT) * 1000);
    return (inT + loopT + outT) * 1000 + 250;
  }
  /** a tutorial hand's touches: hidden at a finger down, back `back` s after it is lifted */
  private listenTouch() {
    if (this.touching || typeof window === "undefined") return;
    this.touching = true;
    const hands = () => Object.keys(this.data.elements).filter((id) => this.data.elements[id].anim?.untilTouch && this.regs.has(id) && !this.ruleHid.has(id));
    addEventListener("pointerdown", () => {
      if (this.editing) return;
      for (const id of hands()) { clearTimeout(this.backT.get(id)); this.backT.delete(id); if (this.regs.get(id)!.el.style.display !== "none") { this.touchHid.add(id); this.shown(id, false); } }
    }, { capture: true });
    const lifted = () => {
      if (this.editing) return;
      for (const id of [...this.touchHid]) {
        const back = this.data.elements[id]?.anim?.back ?? 0; if (!(back > 0)) continue;
        clearTimeout(this.backT.get(id));
        this.backT.set(id, setTimeout(() => { this.backT.delete(id); if (this.touchHid.delete(id) && !this.ruleHid.has(id)) this.shown(id, true); }, back * 1000));
      }
    };
    addEventListener("pointerup", lifted, { capture: true }); addEventListener("pointercancel", lifted, { capture: true });
  }
  /** every element the data makes, panels before what sits in them */
  makeAll() {
    const ids = Object.keys(this.data.elements).filter((id) => this.data.elements[id].make);
    const depth = (id: string, n = 0): number => { const p = this.data.elements[id]?.parent; return p && n < 20 ? depth(p, n + 1) + 1 : 0; };
    for (const id of ids.sort((a, b) => depth(a) - depth(b))) this.make(id);
  }
  /** an element of the data's own taken away, with its entry */
  remove(id: string) {
    const r = this.regs.get(id); if (!r?.made) return;
    for (const [k, e] of Object.entries(this.data.elements)) if (e.parent === id) this.remove(k); // what sits in a panel goes with it
    this.stopAnim(id); r.el.remove(); delete this.data.elements[id]; this.unregister(id);
  }
  /** the panel whose Layout Group places this element, if one does */
  grouped(id: string): string | null { const par = this.data.elements[id]?.parent; return par && this.data.elements[par]?.make?.layout && this.regs.has(par) ? par : null; }
  /** the places the Layout Groups give (an element's centre on the screen, CSS px), and the panels being laid out now */
  private slots = new Map<string, { x: number; y: number; s?: number; cw?: number; ch?: number }>();
  private laying = new Set<string>();
  /** the panels' sizes their Content Size Fitter gives (canvas units; NaN: that side its own) */
  private fitted = new Map<string, [number, number]>();
  private fitDepth = 0;
  /** the size a panel's Content Size Fitter made it (canvas units; NaN on a side it leaves alone), if it has made one */
  fittedOf(id: string): [number, number] | null { return this.fitted.get(id) ?? null; }
  apply(id: string) {
    const r0 = this.regs.get(id); if (!r0) return;
    const undo = this.still(r0.el);
    try { this.lay(id); } finally { undo(); }
  }
  /** measured as it stands: an animation's move (its transform) and its panels' taken off while it is placed, put back
   * after (an important declaration outranks an animation; nothing is drawn in between) */
  private still(el: HTMLElement): () => void {
    const back: (() => void)[] = [];
    for (let a: HTMLElement | null = el.parentElement; a && a.dataset.ui; a = a.parentElement) {
      const rt = a.style.rotate; if (!rt) continue;
      const pa = a; pa.style.rotate = ""; back.push(() => { pa.style.rotate = rt; });
    }
    for (let a: HTMLElement | null = el; a && a.dataset.ui; a = a.parentElement) {
      if (!this.anims.has(a.dataset.ui)) continue;
      const s = a.style, v = s.getPropertyValue("transform"), pr = s.getPropertyPriority("transform");
      s.setProperty("transform", v || "none", "important");
      back.push(() => { if (v) s.setProperty("transform", v, pr); else s.removeProperty("transform"); });
    }
    return () => { for (const f of back.reverse()) f(); };
  }
  private lay(id: string) {
    const r = this.regs.get(id); if (!r) return;
    // in a Layout Group: its panel lays the row out again (a size changed moves the others), unless it is doing it now; a
    // button held down shrinks where it is
    const grp = this.grouped(id);
    if (grp && !this.laying.has(grp) && !r.el.dataset.pressed) { this.apply(grp); return; }
    const e = this.data.elements[id], side = sideNow(), p = placeOf(e, side), u = unitPx(side), el = r.el;
    const slot = grp ? this.slots.get(id) : undefined;
    const cnt = e?.make?.kind === "text" ? e.make.count : undefined;
    if (r.textEl) {
      const words = cnt ? countText(cnt, this.counts.get(id) ?? 0) : this.said.has(id) ? this.said.get(id)! : e?.key ? t(e.key, e?.text ?? r.text0 ?? r.textEl.textContent ?? "") : e?.text ?? r.text0 ?? r.textEl.textContent ?? "";
      // (rich text on the data's own texts; a game's own element keeps its words as written)
      setWords(r.textEl, words, u, !!e?.make && e.make.rich !== false, this.images);
    }
    if (r.colorEl) r.colorEl.style.color = e?.color ?? r.color0 ?? "";
    el.style.visibility = p.hidden ? "hidden" : "";
    // the data's own element: its base size in canvas units (an image's width, a text's letters)
    const m = e?.make;
    if (m) {
      let [bw0, bh0] = m.box ?? (m.kind === "panel" ? [400, 240] : m.kind === "button" ? [260, 96] : [160, 160]);
      if (slot?.cw && (m.slice || (m.kind === "image" && !m.image))) [bw0, bh0] = [slot.cw / u, slot.ch! / u]; // (a grid's cell: a sliced box or a colour takes its size)
      if (m.kind === "image") {
        if (!m.image) Object.assign(el.style, { width: `${Math.round(bw0 * u)}px`, height: `${Math.round(bh0 * u)}px`, background: m.fill ?? "#ffffff", borderRadius: `${(m.radius ?? 0) * u}px` });
        else if (m.slice) { Object.assign(el.style, { width: `${Math.round(bw0 * u)}px`, height: `${Math.round(bh0 * u)}px` }); this.skin(el, m.image, m.slice, u * (m.sliceScale ?? 1)); }
        else if (m.rect) Object.assign(el.style, { width: `${Math.max(1, m.rect[0]) * u}px`, height: `${Math.max(1, m.rect[1]) * u}px` });
        else el.style.width = `${(m.size ?? 160) * u}px`;
        this.fillOf(el, m);
        if (m.image && !m.slice && !m.rect) el.style.height = "";
        // a picture's rounded corners (as a panel's `radius`, canvas units): an app icon's
        if (m.image && !m.slice) el.style.borderRadius = m.radius ? `${m.radius * u}px` : "";
        // Preserve Aspect: the picture in its shape inside its box (a Width and Height of its own, a stretch, a fitter)
        if (el.tagName === "IMG") el.style.objectFit = m.aspect ? "contain" : "";
      } else if (m.kind === "text") {
        // its box: wrapping inside its width, in the middle of its height; none: one line as wide as its words
        // (its line breaks kept, as TextMeshPro does: a "\n" in its words starts a new line; found 2026-12-11)
        const [tw, th] = m.box ?? [0, 0];
        Object.assign(el.style, { fontSize: `${(m.size ?? 48) * u}px`, textAlign: m.align ?? "center", width: tw > 0 ? `${tw * u}px` : "", whiteSpace: tw > 0 ? "pre-line" : "pre",
          // (a hidden one stays hidden: its display set here wiped the game's hide, and any apply showed a text the game hid,
          // a rule's or the first touch's, again: the second review of 2026-12-03)
          height: th > 0 ? `${th * u}px` : "", display: el.style.display === "none" ? "none" : th > 0 ? "flex" : "", flexDirection: th > 0 ? "column" : "", justifyContent: th > 0 ? "center" : "", overflowWrap: tw > 0 ? "anywhere" : "" });
        edge(el, m);
      }
      else if (m.kind === "button") {
        const lbl = el.lastElementChild as HTMLElement;
        lbl.style.fontSize = `${(m.textSize ?? 44) * u}px`; edge(lbl, m);
        (el.firstElementChild as HTMLElement).style.filter = tintFilter(m.tint);
        if (m.slice) {
          let w = bw0 * u, hh = bh0 * u;
          // its Content Size Fitter (not in a grid's cell): as its label takes, with its padding (the label measured at its
          // own width, not the button's)
          if (m.fit && (m.fit.w || m.fit.h) && !slot?.cw) {
            const r0 = lbl.style.right; lbl.style.right = "auto";
            const lw = lbl.offsetWidth, lh = lbl.offsetHeight; lbl.style.right = r0;
            const [px, py] = m.fitPad ?? [48, 24];
            if (m.fit.w) w = lw + 2 * px * u;
            if (m.fit.h) hh = lh + 2 * py * u;
          }
          Object.assign(el.style, { width: `${Math.round(w)}px`, height: `${Math.round(hh)}px` }); this.skin(el.firstElementChild as HTMLElement, m.image, m.slice, u * (m.sliceScale ?? 1));
        } else el.style.width = `${(m.size ?? 260) * u}px`;
        // its label's Auto Size (TextMeshPro's, on a Button's text): one line, smaller until it fits the plate
        if (m.autoSize) { Object.assign(lbl.style, { whiteSpace: "nowrap", padding: "0 9%", boxSizing: "border-box", overflow: "hidden" }); fitLetters(lbl, (m.textSize ?? 44) * u, (m.minSize ?? (m.textSize ?? 44) * 0.4) * u); }
        else Object.assign(lbl.style, { whiteSpace: "", padding: "", boxSizing: "", overflow: "" });
        if (el.dataset.pressed) el.style.scale = "";
      } else if (m.kind === "slider" || m.kind === "toggle" || m.kind === "input" || m.kind === "dropdown") {
        this.layControl(id, el, m, u, bw0, bh0);
      } else if (m.kind === "rawimage") {
        if (slot?.cw) [bw0, bh0] = [slot.cw / u, slot.ch! / u];
        // (no texture: Unity's white box of its Color)
        Object.assign(el.style, { width: `${Math.round(bw0 * u)}px`, height: `${Math.round(bh0 * u)}px`, borderRadius: `${(m.radius ?? 0) * u}px`, overflow: "hidden", background: m.texture ? "#000" : m.fill ?? "#ffffff" });
        const c = el.querySelector<HTMLElement>('[data-part="raw"]'); if (c) c.style.display = m.texture ? "block" : "none";
      } else {
        if (slot?.cw) [bw0, bh0] = [slot.cw / u, slot.ch! / u]; // (a grid's cell: the panel takes its size)
        const fz = m.layout && m.fit ? this.fitted.get(id) : undefined; // (its Content Size Fitter: as its elements need)
        if (fz && m.fit?.w && Number.isFinite(fz[0])) bw0 = fz[0];
        if (fz && m.fit?.h && Number.isFinite(fz[1])) bh0 = fz[1];
        const img = m.image && this.images[m.image];
        Object.assign(el.style, { width: `${Math.round(bw0 * u)}px`, height: `${Math.round(bh0 * u)}px`, borderRadius: m.slice && img ? "0" : `${(m.radius ?? 24) * u}px` });
        if (img && m.slice) { el.style.background = "none"; this.skin(el, m.image, m.slice, u * (m.sliceScale ?? 1)); }
        else { this.skin(el, undefined, undefined, 0); el.style.background = img ? `center / 100% 100% no-repeat url(${img})` : m.fill ?? "rgba(20,24,30,.72)"; }
        this.maskOf(el, m.kind === "scroll" ? { ...m, mask: m.mask ?? "box" } : m, img || "", u);
      }
    }
    // a grid's cell (Unity's Grid Layout Group sizes the element, not its letters): an image or a button as wide as the
    // cell, narrower when its picture would be taller than it
    if (slot?.cw && m && !m.slice && ((m.kind === "image" && m.image) || m.kind === "button")) {
      el.style.width = `${slot.cw}px`;
      if (el.offsetHeight > slot.ch! + 0.5) el.style.width = `${(slot.cw * slot.ch!) / el.offsetHeight}px`;
    }
    // its Canvas Group's alpha, and an image's tint (filters: over its animations' opacity, multiplied)
    const ga = e?.group?.alpha, tint = m?.kind === "image" && m.image ? tintFilter(m.tint) : "";
    // Unity's Shadow component: the graphic drawn again under it, offset and softened (canvas units, y down)
    const ds = e?.dropShadow, dsu = unitPx(sideNow());
    const shadowF = ds?.color ? `drop-shadow(${(ds.distance?.[0] ?? 1) * dsu}px ${(ds.distance?.[1] ?? 1) * dsu}px ${Math.max(0, ds.softness ?? 0) * dsu}px ${ds.color})` : "";
    el.style.filter = [tint, shadowF, ga !== undefined && ga < 1 ? `opacity(${Math.max(0, ga)})` : ""].filter(Boolean).join(" ");
    const anchored = p.ax !== undefined || p.ay !== undefined || !!m, sized = !!(p.w || p.h);
    const turn = p.rot ? `${-p.rot}deg` : ""; // (Unity's Rotation Z turns counter-clockwise)
    if (!anchored && !sized) {
      // as before: an offset and a scale over where the code puts it
      el.style.translate = p.dx || p.dy ? `${((p.dx ?? 0) * u).toFixed(1)}px ${((p.dy ?? 0) * u).toFixed(1)}px` : "";
      el.style.scale = p.scale && p.scale !== 1 ? String(p.scale) : "";
      el.style.rotate = turn;
      return;
    }
    // measured where the code (or the data's base) puts it, then scaled, then moved so its centre sits on the anchor; in a
    // panel, the panel's box is its screen and the panel's scale its own too (counted in the panel's units)
    // (a grid's cell keeps its scale while measured: a press eases from it, not from the element's own size)
    el.style.translate = ""; el.style.rotate = ""; if (!slot?.s) el.style.scale = "";
    if (el.dataset.world3d) { el.style.transform = ""; delete el.dataset.world3d; } // (a World Space element turned with its object)
    // its pivot: the point set on the anchor, the one it turns and scales about (in a Layout Group: its middle)
    const pv = slot ? [0.5, 0.5] : p.pivot ?? [0.5, 0.5];
    el.style.transformOrigin = pv[0] === 0.5 && pv[1] === 0.5 ? "" : `${pv[0] * 100}% ${pv[1] * 100}%`;
    const { left: X0, top: Y0, w: W, h: H, ps } = this.boxFor(id);
    // stretched (Unity's anchors apart): as wide and / or as tall as its box less its margins (an element the data makes)
    const st = m && !slot ? p.stretch : undefined, sx = !!st?.includes("x"), sy = !!st?.includes("y");
    const [ml, mr, mt, mb] = [p.l ?? 0, p.r ?? 0, p.t ?? 0, p.b ?? 0];
    if (sx) { el.style.width = `${Math.max(0, W / ps - (ml + mr) * u)}px`; if (m?.kind === "text") el.style.whiteSpace = "pre-line"; if (m?.kind === "image" && m.image && !m.slice && !sy) el.style.height = ""; }
    if (sy) { el.style.height = `${Math.max(0, H / ps - (mt + mb) * u)}px`; if (m?.kind === "image" && m.image && !m.slice && !sx) el.style.width = "auto"; }
    // Unity's Aspect Ratio Fitter: its size driven by its ratio, from its own width or height, or by the box it sits in
    const fit = !slot && e?.fitter && e.fitter.ratio > 0 ? e.fitter : undefined, centred = fit?.mode === "fit" || fit?.mode === "envelope";
    if (fit) {
      const r = fit.ratio;
      if (centred) { const bw = W / ps, bh = H / ps, fw = fit.mode === "fit" ? Math.min(bw, bh * r) : Math.max(bw, bh * r); Object.assign(el.style, { width: `${fw}px`, height: `${fw / r}px` }); }
      else if (fit.mode === "width") { const w0 = el.offsetWidth; if (w0 > 0) el.style.height = `${w0 / r}px`; }
      else { const h0 = el.offsetHeight; if (h0 > 0) el.style.width = `${h0 * r}px`; }
    }
    if (m?.kind === "text" && m.autoSize) fitLetters(el, (m.size ?? 48) * u, (m.minSize ?? (m.size ?? 48) * 0.4) * u);
    const q0 = shownRect(el);
    if (!q0) { el.style.rotate = turn; this.applyKids(id); return; } // nothing on show yet (an image loading, an end card not out): placed when it is
    let s = slot?.s ?? p.scale ?? 1; // (a grid's cell sizes it)
    // its size by its layout box (an animation's pulse does not count), else by what it shows (an end card's anchor)
    const bw = el.offsetWidth > 2 ? el.offsetWidth : q0.width, bh = el.offsetHeight > 2 ? el.offsetHeight : q0.height;
    if (sized && !slot?.s && !st && !centred) { const sw = p.w ? (p.w * W) / (bw * ps) : Infinity, sh = p.h ? (p.h * H) / (bh * ps) : Infinity; s = Math.min(sw, sh); }
    if (el.dataset.pressed) s *= 0.94; // a button held down
    el.style.scale = s !== 1 ? String(+s.toFixed(4)) : ""; // (a grid's cell kept it till now: a press let go goes back)
    const q = shownRect(el) ?? q0;
    // the point it is set at: its anchor and place (stretched: its margins), its pivot there
    const k = u * ps;
    // set on a 3D object: where it is on the screen now, its Pos X / Y an offset from there (not on show: hidden)
    const fw = e?.follow?.space === "world" ? e.follow : undefined;
    if (!e?.parent) el.toggleAttribute("data-world", !!fw); // (the editor's Scene view shows these alone)
    const f3 = e?.follow?.node && !e.parent && this.projector ? this.projector(e.follow.node, e.follow.up ?? 0, fw ? { occlude: fw.occlude !== false } : undefined) : undefined;
    if (f3 === null) { el.style.visibility = "hidden"; el.style.rotate = turn; this.applyKids(id); return; }
    // World Space: a canvas unit is `scale` world units, `ppu` page px each where it stands (smaller far away)
    if (f3 && fw && f3.ppu) {
      const wk = (fw.scale ?? 0.01) * f3.ppu; // page px per canvas unit there
      const pvx = q.left + pv[0] * q.width, pvy = q.top + pv[1] * q.height; // its pivot (set on the point)
      if (fw.face === false && f3.ex && f3.ey) {
        // turned as its object: its right along the object's right, its down along the object's down, both seen through
        // the camera (a flat sign: an affine map about its pivot; Unity's would be drawn in perspective across it)
        const c = ((fw.scale ?? 0.01) * s) / k; // world units per px of the element's own (s its scale, k px per canvas unit)
        const a = f3.ex[0] * c, b = f3.ex[1] * c, cc = -f3.ey[0] * c, d = -f3.ey[1] * c;
        el.style.scale = ""; el.style.transform = `matrix(${+a.toFixed(5)}, ${+b.toFixed(5)}, ${+cc.toFixed(5)}, ${+d.toFixed(5)}, 0, 0)`; el.dataset.world3d = "1";
        const ox = (p.dx ?? 0) * (fw.scale ?? 0.01), oy = (p.dy ?? 0) * (fw.scale ?? 0.01);
        const gx3 = f3.x + f3.ex[0] * ox - f3.ey[0] * oy, gy3 = f3.y + f3.ex[1] * ox - f3.ey[1] * oy;
        el.style.translate = `${+((gx3 - pvx) / ps).toFixed(2)}px ${+((gy3 - pvy) / ps).toFixed(2)}px`; el.style.rotate = turn; this.applyKids(id); return;
      }
      // facing the camera: as on the screen, scaled by how far it is
      const f = wk / k;
      el.style.scale = String(+(s * f).toFixed(4));
      const gx3 = f3.x + (p.dx ?? 0) * wk, gy3 = f3.y + (p.dy ?? 0) * wk;
      el.style.translate = `${+((gx3 - pvx) / ps).toFixed(2)}px ${+((gy3 - pvy) / ps).toFixed(2)}px`; el.style.rotate = turn; this.applyKids(id); return;
    }
    const gx = centred ? X0 + W / 2 : f3 ? f3.x + (p.dx ?? 0) * k : sx ? X0 + ml * k + (W - (ml + mr) * k) * pv[0] : (anchored ? X0 + (p.ax ?? 0.5) * W : q0.left + q0.width / 2) + (p.dx ?? 0) * k;
    const gy = centred ? Y0 + H / 2 : f3 ? f3.y + (p.dy ?? 0) * k : sy ? Y0 + mt * k + (H - (mt + mb) * k) * pv[1] : (anchored ? Y0 + (p.ay ?? 0.5) * H : q0.top + q0.height / 2) + (p.dy ?? 0) * k;
    const tx = slot ? slot.x - (q.left + q.width / 2) : gx - (q.left + (anchored ? pv[0] : 0.5) * q.width);
    const ty = slot ? slot.y - (q.top + q.height / 2) : gy - (q.top + (anchored ? pv[1] : 0.5) * q.height);
    // (on whole pixels: a Sliced picture drawn across a half pixel shows hairline gaps between its nine pieces). One set on
    // a 3D object is placed again every frame: on the screen's own pixels, and kept where it was while it moves less than
    // most of one (2026-11-30, Tyler: "UI bị giật trên camera": a place right between two pixels flipped from one to the
    // other each frame, a 1 px shake over a still head)
    let nx = Math.round(tx / ps), ny = Math.round(ty / ps);
    if (f3) {
      const dp = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, was = this.followAt.get(el);
      const fx = tx / ps, fy = ty / ps, snap = (v: number) => Math.round(v * dp) / dp;
      nx = was && Math.abs(fx - was[0]) < 0.6 / dp ? was[0] : snap(fx); ny = was && Math.abs(fy - was[1]) < 0.6 / dp ? was[1] : snap(fy);
      this.followAt.set(el, [nx, ny]);
    }
    el.style.translate = `${nx}px ${ny}px`;
    el.style.rotate = turn;
    this.applyKids(id);
  }
  /** where an element's place is counted from: the screen (the Game view's phone in the editor), or the box of the panel
   * it sits in; `ps` the panels' scale it takes (its place is counted in their units) */
  boxFor(id: string): { left: number; top: number; w: number; h: number; ps: number } {
    const e = this.data.elements[id], pe = e?.parent ? this.regs.get(e.parent)?.el ?? null : null, pb = pe ? shownRect(pe) : null;
    let ps = 1; for (let a: HTMLElement | null = pe; a && a.dataset.ui; a = a.parentElement) ps *= Number(a.style.scale || 1);
    const f = pb ?? screenRect(), r = f ? { left: f.left, top: f.top, w: f.width, h: f.height, ps } : { left: 0, top: 0, w: window.innerWidth, h: window.innerHeight, ps };
    // in a Scroll View: its content's box (its size, moved by the scroll)
    const sm = e?.parent ? this.data.elements[e.parent]?.make : undefined;
    if (pb && pe && sm?.kind === "scroll") {
      const k = (pb.width / Math.max(1, pe.offsetWidth)) * unitPx(sideNow()), o = this.scrolled.get(e!.parent!) ?? { x: 0, y: 0 }, [cw, ch] = sm.content ?? [pb.width / k, (pb.height / k) * 2];
      r.left -= o.x * k; r.top -= o.y * k; r.w = cw * k; r.h = ch * k;
    }
    // on the screen: inside its safe area (Unity's Safe Area), unless it asks for the whole screen
    if (!pb && e?.safe !== false) { const [t, rt, b, l] = safeNow; r.left += l; r.top += t; r.w -= l + rt; r.h -= t + b; }
    return r;
  }
  /** what sits in a panel, placed again after it */
  private applyKids(id: string) {
    const kids = Object.entries(this.data.elements).filter(([k, e]) => e.parent === id && this.regs.has(k)).map(([k]) => k);
    const L = this.data.elements[id]?.make?.layout, pe = this.regs.get(id)?.el, pb0 = pe ? shownRect(pe) : null;
    // (a Scroll View's Layout Group lays its row out on its content, moved by the scroll)
    const sm = this.data.elements[id]?.make, pb = pb0 && pe && sm?.kind === "scroll" ? (() => { const k = (pb0.width / Math.max(1, pe.offsetWidth)) * unitPx(sideNow()), o = this.scrolled.get(id) ?? { x: 0, y: 0 }, [cw, ch] = sm.content ?? [pb0.width / k, (pb0.height / k) * 2]; return new DOMRect(pb0.left - o.x * k, pb0.top - o.y * k, cw * k, ch * k); })() : pb0;
    if (!L) { for (const k of kids) this.apply(k); return; }
    // Unity's Layout Group: each one sized as its own data says, measured, then set in the row in its order (the hidden
    // ones out of it); its scale and size are its own, its place the row's
    this.laying.add(id);
    // (measured at their own size first: no transition shown between the two passes, a button's press eases as before)
    const eases = kids.map((k) => { const e = this.regs.get(k)!.el, t = e.style.transition; e.style.transition = "none"; return [e, t] as const; });
    try {
      for (const k of kids) { this.slots.delete(k); this.apply(k); }
      if (!pb) return; // (the panel not on show: placed when it is)
      const side = sideNow(), across = L.dir !== "vertical";
      let ps = 1; for (let a: HTMLElement | null = pe!; a && a.dataset.ui; a = a.parentElement) ps *= Number(a.style.scale || 1);
      const k1 = unitPx(side) * ps, [pl, pr, pt, pbm] = (L.pad ?? [0, 0, 0, 0]).map((v) => v * k1), sp = (L.spacing ?? 0) * k1, [ax, ay] = L.align ?? [0.5, 0.5];
      // its size by its layout box and its scale (not as drawn: a button let go is still growing back)
      const size = (k: string) => { const e = this.regs.get(k)!.el, q = shownRect(e); if (!q) return null; const s = Number(e.style.scale || 1) / (e.dataset.pressed ? 0.94 : 1); return { width: e.offsetWidth > 2 ? e.offsetWidth * s * ps : q.width, height: e.offsetHeight > 2 ? e.offsetHeight * s * ps : q.height }; };
      const row = kids.filter((k) => !placeOf(this.data.elements[k], side).hidden).map((k) => ({ k, q: size(k) })).filter((x): x is { k: string; q: { width: number; height: number } } => !!x.q);
      const x0 = pb.left + pl, y0 = pb.top + pt, cw = pb.width - pl - pr, ch = pb.height - pt - pbm;
      // Content Size Fitter: the panel made the size its elements take, then laid out again (at most twice: a size that
      // keeps changing by a hair is left)
      const fit = this.data.elements[id]?.make?.fit;
      if (fit && (fit.w || fit.h) && this.fitDepth < 2) {
        let nw: number, nh: number;
        if (L.dir === "grid") {
          const g = this.gridCount(L, row.length, cw, ch, k1, !!fit.w, !!fit.h);
          nw = g.cols * g.cx + Math.max(0, g.cols - 1) * g.sx; nh = g.rows * g.cy + Math.max(0, g.rows - 1) * g.sy;
        } else {
          const sum = (f: (q: { width: number; height: number }) => number) => row.reduce((t, x) => t + f(x.q), 0), most = (f: (q: { width: number; height: number }) => number) => row.reduce((t, x) => Math.max(t, f(x.q)), 0), gaps = sp * Math.max(0, row.length - 1);
          nw = across ? sum((q) => q.width) + gaps : most((q) => q.width); nh = across ? most((q) => q.height) : sum((q) => q.height) + gaps;
        }
        const want: [number, number] = [fit.w ? (pl + pr + nw) / k1 : NaN, fit.h ? (pt + pbm + nh) / k1 : NaN], cur = this.fitted.get(id);
        const off = (a: number, b: number | undefined) => Number.isFinite(a) && (b === undefined || !Number.isFinite(b) || Math.abs(a - b) > 0.5);
        if (!cur || off(want[0], cur[0]) || off(want[1], cur[1])) {
          this.fitted.set(id, want); this.fitDepth++;
          try { this.laying.delete(id); this.apply(id); } finally { this.fitDepth--; }
          return;
        }
      }
      if (L.dir === "grid") { this.gridSlots(L, row.map((x) => x.k), ps, k1, x0, y0, cw, ch); for (const k of kids) this.apply(k); return; }
      const len = (q: { width: number; height: number }) => (across ? q.width : q.height), main = across ? cw : ch, a = across ? ax : ay;
      const free = main - row.reduce((t, x) => t + len(x.q), 0) - sp * Math.max(0, row.length - 1);
      const extra = L.expand && row.length ? Math.max(0, free) / row.length : 0;
      let at = (across ? x0 : y0) + (extra ? 0 : free * a);
      for (const { k, q } of row) {
        const c = at + extra * a + len(q) / 2;
        this.slots.set(k, across ? { x: c, y: y0 + (ch - q.height) * ay + q.height / 2 } : { x: x0 + (cw - q.width) * ax + q.width / 2, y: c });
        at += len(q) + extra + sp;
      }
      for (const k of kids) this.apply(k);
    } finally {
      this.laying.delete(id);
      if (eases.length) void eases[0][0].offsetWidth; // (the places taken before the transitions come back)
      for (const [e, t] of eases) e.style.transition = t;
    }
  }
  /** Unity's Grid Layout Group: the cells, as many across as fit (or the fixed count), the block placed by the alignment,
   * filled from the start corner along the start axis; each element fitted to its cell */
  private gridSlots(L: UiLayout, ks: string[], ps: number, k1: number, x0: number, y0: number, cw: number, ch: number) {
    const n = ks.length; if (!n) return;
    const { cx, cy, sx, sy, cols, rows, byRow } = this.gridCount(L, n, cw, ch, k1, false, false);
    const bw = cols * cx + (cols - 1) * sx, bh = rows * cy + (rows - 1) * sy, [ax, ay] = L.align ?? [0.5, 0.5], [kx, ky] = L.corner ?? [0, 0];
    const left = x0 + (cw - bw) * ax, top = y0 + (ch - bh) * ay;
    ks.forEach((k, i) => {
      let c = byRow ? i % cols : Math.floor(i / rows), r = byRow ? Math.floor(i / cols) : i % rows;
      if (kx) c = cols - 1 - c; if (ky) r = rows - 1 - r;
      // a made image, button or panel takes the cell's size (its letters keep theirs); a text or the game's own is scaled to fit
      const e = this.regs.get(k)!.el, m = this.data.elements[k]?.make, at = { x: left + c * (cx + sx) + cx / 2, y: top + r * (cy + sy) + cy / 2 };
      if (m && m.kind !== "text") this.slots.set(k, { ...at, s: 1, cw: cx / ps, ch: cy / ps });
      else { const w0 = (e.offsetWidth || 1) * ps, h0 = (e.offsetHeight || 1) * ps; this.slots.set(k, { ...at, s: +Math.min(cx / w0, cy / h0).toFixed(4) }); }
    });
  }
  /** a grid's cells (px) and its columns and rows for `n` elements in a content box `cw` × `ch`; a side its Content Size
   * Fitter sizes is not a limit (a flexible grid then takes about as many columns as rows: Unity's preferred size) */
  private gridCount(L: UiLayout, n: number, cw: number, ch: number, k1: number, freeW: boolean, freeH: boolean) {
    const [cx, cy] = (L.cell ?? [160, 160]).map((v) => Math.max(1, v) * k1), sx = (L.spacing ?? 0) * k1, sy = (L.spacingY ?? L.spacing ?? 0) * k1;
    const byRow = (L.axis ?? "horizontal") === "horizontal", f = L.fixed && L.fixed.count >= 1 ? L.fixed : null, sq = Math.max(1, Math.ceil(Math.sqrt(n)));
    const fitX = freeW ? sq : Math.max(1, Math.floor((cw + sx) / (cx + sx) + 1e-4)), fitY = freeH ? sq : Math.max(1, Math.floor((ch + sy) / (cy + sy) + 1e-4)); // (a box made for k cells holds k)
    let cols: number, rows: number;
    if (f?.by === "columns") { cols = Math.min(f.count, Math.max(1, n)); rows = Math.ceil(n / f.count); }
    else if (f?.by === "rows") { rows = Math.min(f.count, Math.max(1, n)); cols = Math.ceil(n / f.count); }
    else if (byRow) { cols = Math.min(fitX, Math.max(1, n)); rows = Math.ceil(n / cols); }
    else { rows = Math.min(fitY, Math.max(1, n)); cols = Math.ceil(n / rows); }
    return { cx, cy, sx, sy, cols, rows, byRow };
  }
  /** every element placed: panels before what sits in them (which they place again) */
  applyAll() { safeNow = readSafe(); for (const id of this.regs.keys()) if (!this.data.elements[id]?.parent) this.apply(id); }
  /** dev only: every element shown or hidden at once (the edit mode's Scene view hides the screen UI) */
  setShown(on: boolean) { for (const [id, r] of this.regs) r.el.style.display = on && !this.ruleHid.has(id) ? "" : "none"; if (on) this.applyAll(); }
}

/** the page's screen UI */
export const screenUi = new ScreenUi();
