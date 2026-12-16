// Kit (lifted from v2's editor/fields.ts). A form for a plain JSON object (a material definition, the sun): numbers, colours (picker + exact values), number
// lists, booleans; strings (texture names, shader kind) are shown read-only. Edits are written into the object itself,
// rounded to 4 decimals like the data, then `changed(live)` runs: live = true while a colour picker is being dragged.
import { draggedAsset } from "./assetdrag";
import { at, autoTangents, curved, type Curve, type CurveKey } from "../fx/particledef";

export const COLOR_KEYS = new Set(["color", "shadowColor", "highlightColor", "emissive", "glowTint", "tintBase", "tintNoise", "rockTint", "edgeColor", "color1", "color2", "dead", "sky", "equator", "ground"]);
const r4 = (v: number) => { const r = Math.round(v * 1e4) / 1e4; return Object.is(r, -0) ? 0 : r; };
export const hex = (c: number[]) => "#" + c.slice(0, 3).map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("");

export function num(value: number, set: (v: number) => void): HTMLInputElement {
  const i = document.createElement("input");
  i.type = "number"; i.step = "any"; i.value = String(value);
  i.onchange = () => { if (i.value !== "" && Number.isFinite(Number(i.value))) set(r4(Number(i.value))); };
  return i;
}

/** Unity's texture `_ST` (tiling x, y, offset x, y) shown as two rows, Tiling and Offset; the data keeps the four numbers */
function tilingOffset(container: HTMLElement, arr: number[], changed: (live: boolean) => void, title: string) {
  for (const [label, at] of [["Tiling", 0], ["Offset", 2]] as const) {
    const l = document.createElement("span");
    l.textContent = label; l.title = `${title} (${label === "Tiling" ? "how many times the texture repeats, x and y" : "how far the texture is shifted, x and y"})`;
    const cell = document.createElement("div");
    cell.style.display = "flex"; cell.style.gap = "3px"; cell.style.minWidth = "0";
    for (const j of [at, at + 1]) cell.append(num(arr[j], (y) => { arr[j] = y; changed(false); }));
    container.append(l, cell);
  }
}

/** how one key of the object is shown (Unity's inspector names): its label, a slider range, a hover hint, a section it opens,
 * hidden (kept in the data, not shown), or `flat` (a nested object without its own heading) */
export interface FieldSpec { label?: string; min?: number; max?: number; hint?: string; section?: string; hide?: boolean; flat?: boolean;
  /** a list of keys over a particle's life: (t, value) as a curve, (t, colour A, colour B) as a gradient */
  kind?: "curve" | "gradient";
  /** a choice (value, label) as Unity's dropdown; `set` runs on a pick (fills what the choice needs); the form is built again */
  options?: [string, string][]; set?: (obj: Record<string, unknown>, value: string) => void;
  /** shown only when this holds (another key's choice); `fallback`: the value shown while the key is absent (older data) */
  when?: (obj: Record<string, unknown>) => boolean; fallback?: (obj: Record<string, unknown>) => unknown }
/** specs by key path ("burst.life"); the form shows the schema's keys first, in its order, then any others */
export type FieldSchema = Record<string, FieldSpec>;

/** what the form may offer beyond the object: the project's textures (name → URL) for the texture slots */
export interface FieldOptions {
  textures?: Record<string, string>;
  /** a colour as its swatch only, Unity's way (the exact values on hover); otherwise the swatch and the numbers */
  swatchOnly?: boolean;
  schema?: FieldSchema;
  /** builds the whole form again (set by the top-level buildFields: a dropdown's pick changes which rows show) */
  rebuild?: () => void;
  /** the Material form's Tone group row: the groups the project's materials already use (its list to pick from) */
  toneGroups?: string[];
  /** runs on the built form (each time it is built again too): the several-materials form marks its mixed rows */
  after?: (container: HTMLElement) => void;
}

/** the rows of a built form whose key (the label's title: "ramp.threshold", "color (not set)") or a key under it is in
 * `mixed` show Unity's mixed value: a number —, a slider dimmed, a colour outlined, a box a dash, a menu —; a value set
 * there goes to all the objects as before */
export function dashMixed(container: HTMLElement, mixed: Set<string>) {
  if (!mixed.size) return;
  for (const l of container.querySelectorAll<HTMLElement>(":scope > span[title]")) {
    const key = l.title.replace(/ \(.*\)$/, "");
    if (![...mixed].some((m) => m === key || m.startsWith(key + "."))) continue;
    const cell = l.nextElementSibling as HTMLElement | null;
    if (!cell) continue;
    l.style.color = "#f0c65a"; l.title += " · the selected materials differ";
    // a texture slot (a picture, its name, Select): outlined, its name —
    if (!cell.querySelector("input, select")) { cell.style.outline = "1px dashed #f0c65a"; cell.style.outlineOffset = "2px"; const name = cell.querySelector("span"); if (name) name.textContent = "—"; }
    for (const i of [cell, ...cell.querySelectorAll<HTMLElement>("input, select")]) {
      if (i instanceof HTMLInputElement && i.type === "checkbox") i.indeterminate = true;
      else if (i instanceof HTMLInputElement && i.type === "number") { i.value = ""; i.placeholder = "—"; }
      else if (i instanceof HTMLInputElement && i.type === "range") i.style.opacity = "0.35";
      else if (i instanceof HTMLInputElement && i.type === "color") { i.style.outline = "1px dashed #f0c65a"; i.title = "the selected materials differ"; }
      else if (i instanceof HTMLSelectElement && !i.querySelector("option[value='__mixed']")) { const o = new Option("—", "__mixed"); o.disabled = true; i.prepend(o); i.value = "__mixed"; }
    }
  }
}


/** a data key as a readable label: "shadowStrength" → "Shadow Strength", "color1" → "Color 1" */
/** a list of names, the first `max` shown and the rest counted ("a, b, c and 2,987 more"): thousands of selected
 * objects once filled the Inspector with their names */
export const someNames = (names: string[], max = 8) => names.length <= max ? names.join(", ") : `${names.slice(0, max).join(", ")} and ${(names.length - max).toLocaleString()} more`;
export const humanize = (k: string) => k.replace(/([a-z])([A-Z0-9])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

/** a section heading inside a two-column form, like the Material tab's */
export function sectionHead(container: HTMLElement, text: string) {
  const h = document.createElement("div");
  h.textContent = text;
  h.style.cssText = "grid-column:1 / -1;margin-top:10px;padding-top:6px;border-top:1px solid #3d464f;color:#f0a050;font-weight:600";
  container.append(h);
}

/** a texture slot, Unity's way: the picture, its name, Select (a grid of the project's textures, or None) */
export function textureSlot(obj: Record<string, unknown>, k: string, textures: Record<string, string>, changed: (live: boolean) => void): HTMLElement {
  const cell = document.createElement("div");
  cell.style.cssText = "display:flex;gap:6px;align-items:center;min-width:0";
  const pic = document.createElement("div");
  pic.style.cssText = "width:48px;height:48px;flex:none;border:1px solid #3d464f;border-radius:3px;background:#12161a center/cover no-repeat;display:flex;align-items:center;justify-content:center;color:#8a96a3;font-size:10px;text-align:center";
  const side = document.createElement("div");
  side.style.cssText = "display:flex;flex-direction:column;gap:3px;min-width:0";
  const name = document.createElement("span");
  name.style.cssText = "color:#c9d1d8;overflow-wrap:anywhere;font-size:11px";
  const pick = document.createElement("button"); pick.textContent = "Select";
  pick.style.alignSelf = "flex-start";
  side.append(name, pick);
  cell.append(pic, side);
  const show = () => {
    const t = obj[k] as string | undefined, url = t ? textures[t] : undefined;
    pic.style.backgroundImage = url ? `url("${url}")` : "none";
    pic.textContent = t ? (url ? "" : "missing") : "None";
    name.textContent = t ?? "(no texture)";
    pic.title = t ? (url ? t : `${t}: not in assets/textures`) : "no texture";
  };
  show();
  // a texture dragged from the Project panel (project.ts) sets it
  cell.ondragover = (e) => { if (draggedAsset()?.kind !== "texture") return; e.preventDefault(); pic.style.outline = "2px solid #d39a1c"; };
  cell.ondragleave = () => { pic.style.outline = ""; };
  cell.ondrop = (e) => { const a = draggedAsset(); pic.style.outline = ""; if (a?.kind !== "texture") return; e.preventDefault(); e.stopPropagation(); obj[k] = a.name; show(); changed(false); };
  pick.onclick = () => {
    // the picker: every texture of the project, filtered by name; None removes the texture
    document.getElementById("pk-texpick")?.remove();
    const pop = document.createElement("div"); pop.id = "pk-texpick";
    pop.style.cssText = "position:fixed;z-index:20;right:8px;top:80px;width:284px;max-height:70vh;display:flex;flex-direction:column;gap:6px;padding:8px;background:#161a1e;border:1px solid #3d464f;border-radius:6px;box-shadow:0 8px 24px rgba(0,0,0,.5);font:12px system-ui,sans-serif;color:#e8ecef";
    const head = document.createElement("div"); head.style.cssText = "display:flex;gap:6px;align-items:center";
    const q = document.createElement("input"); q.placeholder = "Search textures"; q.style.cssText = "flex:1;font:inherit;color:inherit;background:#12161a;border:1px solid #3d464f;border-radius:3px;padding:2px 4px";
    const close = document.createElement("button"); close.textContent = "Close";
    head.append(q, close);
    const grid = document.createElement("div"); grid.style.cssText = "display:grid;grid-template-columns:repeat(4,1fr);gap:6px;overflow:auto";
    const choose = (t: string | null) => { if (t) obj[k] = t; else delete obj[k]; show(); changed(false); pop.remove(); };
    const tile = (t: string | null) => {
      const b = document.createElement("button");
      b.style.cssText = `display:flex;flex-direction:column;gap:2px;padding:3px;align-items:center;font:inherit;color:inherit;background:#2c333a;border:1px solid ${t === (obj[k] ?? null) ? "#d39a1c" : "#3d464f"};border-radius:4px;cursor:pointer`;
      const im = document.createElement("div");
      im.style.cssText = `width:52px;height:52px;border-radius:2px;background:#12161a center/cover no-repeat;${t ? `background-image:url("${textures[t]}");` : ""}display:flex;align-items:center;justify-content:center;color:#8a96a3;font-size:10px`;
      if (!t) im.textContent = "None";
      const n = document.createElement("span"); n.textContent = t ?? "None"; n.style.cssText = "font-size:9px;max-width:60px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
      b.title = t ?? "no texture"; b.append(im, n); b.onclick = () => choose(t);
      return b;
    };
    const render = () => {
      grid.textContent = "";
      const f = q.value.trim().toLowerCase();
      if (!f) grid.append(tile(null));
      for (const t of Object.keys(textures).sort()) if (!f || t.toLowerCase().includes(f)) grid.append(tile(t));
    };
    q.oninput = render; close.onclick = () => pop.remove();
    pop.append(head, grid); document.body.append(pop); render(); q.focus();
  };
  return cell;
}

/** one row of the form: `label` and the editor for obj[k] (a number, a checkbox, numbers or a colour, a texture slot, Tiling and
 * Offset for `st`; anything else read-only). A nested object is not a row: buildFields walks into it. */
export function fieldRow(container: HTMLElement, obj: Record<string, unknown>, k: string, label: string, changed: (live: boolean) => void, opts: FieldOptions = {}, title = k) {
  const v = obj[k];
  if (k === "tex" && opts.textures && (typeof v === "string" || v === undefined)) {
    const l = document.createElement("span"); l.textContent = label; l.title = title;
    container.append(l, textureSlot(obj, k, opts.textures, changed));
    return;
  }
  if (k === "st" && Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === "number")) { tilingOffset(container, v as number[], changed, title); return; }
  const l = document.createElement("span");
  l.textContent = label;
  l.title = title;
  const cell = document.createElement("div");
  cell.style.display = "flex"; cell.style.gap = "3px"; cell.style.minWidth = "0";
  if (typeof v === "number") {
    cell.append(num(v, (x) => { obj[k] = x; changed(false); }));
  } else if (typeof v === "boolean") {
    const i = document.createElement("input"); i.type = "checkbox"; i.checked = v; i.style.width = "auto";
    i.onchange = () => { obj[k] = i.checked; changed(false); };
    cell.append(i);
  } else if (Array.isArray(v) && v.every((x) => typeof x === "number")) {
    const arr = v as number[];
    const inputs = arr.map((x, j) => num(x, (y) => { arr[j] = y; if (picker) picker.value = hex(arr); changed(false); }));
    let picker: HTMLInputElement | null = null;
    if (COLOR_KEYS.has(k) && arr.length >= 3) {
      picker = document.createElement("input"); picker.type = "color"; picker.value = hex(arr);
      picker.style.width = "34px"; picker.style.flex = "none"; picker.style.padding = "0";
      picker.oninput = () => {
        const p = picker!.value;
        for (let j = 0; j < 3; j++) { arr[j] = r4(parseInt(p.slice(1 + 2 * j, 3 + 2 * j), 16) / 255); inputs[j].value = String(arr[j]); }
        changed(true);
        if (opts.swatchOnly) picker!.title = arr.map(String).join(", ");
      };
      picker.onchange = () => changed(false);
      cell.append(picker);
    }
    if (picker && opts.swatchOnly) {
      picker.title = arr.map(String).join(", "); picker.style.width = "56px"; picker.style.height = "22px";
      // r g b a: the swatch and the alpha (a colour picker has none)
      if (arr.length === 4) { const a = inputs[3]; a.title = "alpha (0 transparent … 1 opaque)"; a.style.width = "64px"; a.style.flex = "none"; cell.style.alignItems = "center"; cell.append(a); }
    }
    else cell.append(...inputs);
  } else {
    const t = document.createElement("span");
    t.textContent = Array.isArray(v) ? v.join(", ") : String(v);
    t.style.color = "#8a96a3"; t.style.overflowWrap = "anywhere";
    cell.append(t);
  }
  container.append(l, cell);
}

/** a number with a known range as Unity shows it: a slider and the exact value. The range only guides the slider: a value
 * outside it (the data may hold one) widens it, nothing is clamped */
export function sliderRow(container: HTMLElement, obj: Record<string, unknown>, k: string, label: string, min: number, max: number, changed: (live: boolean) => void, title = k, step?: number) {
  const v = obj[k] as number;
  const l = document.createElement("span"); l.textContent = label; l.title = title;
  const cell = document.createElement("div");
  cell.style.cssText = "display:flex;gap:6px;align-items:center;min-width:0";
  const range = document.createElement("input"); range.type = "range";
  range.min = String(Math.min(min, v)); range.max = String(Math.max(max, v)); range.step = String(step ?? (max - min) / 1000);
  range.value = String(v);
  range.style.cssText = "flex:1;min-width:0;padding:0;border:0;background:none;accent-color:#d39a1c";
  const box = num(v, (x) => { obj[k] = x; range.value = String(x); changed(false); });
  box.style.width = "64px"; box.style.flex = "none";
  range.oninput = () => { const x = r4(Number(range.value)); obj[k] = x; box.value = String(x); changed(true); };
  range.onchange = () => changed(false);
  cell.append(range, box);
  container.append(l, cell);
}

export function buildFields(container: HTMLElement, obj: Record<string, unknown>, changed: (live: boolean) => void, keyPath = "", opts: FieldOptions = {}) {
  if (!opts.rebuild) { const top: FieldOptions = { ...opts, rebuild: () => { container.textContent = ""; buildFields(container, obj, changed, keyPath, top); } }; opts = top; }
  const schema = opts.schema ?? {};
  // the schema's keys first, in its order (its sections), then the object's others
  const mine = Object.keys(schema).filter((p) => p.startsWith(keyPath) && !p.slice(keyPath.length).includes(".")).map((p) => p.slice(keyPath.length));
  const keys = [...mine.filter((k) => k in obj || schema[keyPath + k]?.fallback), ...Object.keys(obj).filter((k) => !mine.includes(k))];
  for (const k of keys) {
    if (schema[keyPath + k]?.section) sectionHead(container, schema[keyPath + k].section!);
    fieldOf(container, obj, k, changed, keyPath, opts);
  }
}

/** one key of the object as its row (or rows: a nested object is walked into) */
function fieldOf(container: HTMLElement, obj: Record<string, unknown>, k: string, changed: (live: boolean) => void, keyPath: string, opts: FieldOptions) {
  const spec = opts.schema?.[keyPath + k] ?? {};
  if (spec.hide || (spec.when && !spec.when(obj))) return;
  const v = k in obj ? obj[k] : spec.fallback?.(obj);
  if (spec.options) { choiceRow(container, obj, k, v as string, spec, changed, opts); return; }
  // a material whose texture was set to None keeps its slot (its tiling says it takes one), so a texture can be put back
  if (k === "st" && opts.textures && !("tex" in obj)) fieldRow(container, obj, "tex", "Texture", changed, opts, keyPath + "tex");
  if (v && typeof v === "object" && !Array.isArray(v)) {
    if (!spec.flat) {
      const head = document.createElement("div");
      head.textContent = spec.label ?? (opts.schema ? humanize(k) : k); head.style.gridColumn = "1 / -1"; head.style.color = "#8a96a3"; head.style.marginTop = "4px";
      container.append(head);
    }
    buildFields(container, v as Record<string, unknown>, changed, keyPath + k + ".", opts);
    return;
  }
  const label = spec.label ?? (k === "tex" && opts.textures ? "Texture" : opts.schema ? humanize(k) : k);
  const title = spec.hint ? `${spec.hint} (${keyPath + k})` : keyPath + k;
  if (spec.kind === "curve" && Array.isArray(v)) curveRow(container, v as [number, number][], label, changed, title);
  else if (spec.kind === "gradient" && Array.isArray(v)) gradientRow(container, v as [number, number[], number[]][], label, changed, title);
  else if (typeof v === "number" && spec.min !== undefined && spec.max !== undefined) sliderRow(container, obj, k, label, spec.min, spec.max, changed, title);
  else fieldRow(container, obj, k, label, changed, opts, title);
}

/** a choice as Unity's dropdown: the pick is written (and `set` fills what it needs), then the form is built again */
function choiceRow(container: HTMLElement, obj: Record<string, unknown>, k: string, v: string, spec: FieldSpec, changed: (live: boolean) => void, opts: FieldOptions) {
  const l = document.createElement("span"); l.textContent = spec.label ?? humanize(k); if (spec.hint) l.title = spec.hint;
  const sel = document.createElement("select");
  sel.style.cssText = "font:inherit;color:inherit;background:#2c333a;border:1px solid #3d464f;border-radius:4px;padding:2px 4px;cursor:pointer;min-width:0";
  for (const [val, lab] of spec.options!) sel.append(new Option(lab, val));
  sel.value = v;
  sel.onchange = () => { obj[k] = sel.value; spec.set?.(obj, sel.value); changed(false); opts.rebuild?.(); };
  container.append(l, sel);
}

/** a list of keys over the particle's life (t 0..1 first in each): a picture of it above one row per key (its numbers and
 * ×), and + Key, which adds a key in the widest gap. The keys are kept in time order */
export function keyList<K extends [number, ...unknown[]]>(container: HTMLElement, keys: K[], label: string, title: string, changed: (live: boolean) => void,
  o: { picture: (refresh: () => void) => HTMLElement | SVGElement; row: (key: K, done: (live?: boolean) => void) => HTMLElement[]; between: (a: K, b: K, t: number) => K; settle?: () => void }) {
  // the whole width of the form (the label above): a key's row holds up to two colours and their alphas
  const l = document.createElement("span"); l.textContent = label; l.title = title; l.style.gridColumn = "1 / -1";
  const cell = document.createElement("div"); cell.style.cssText = "grid-column:1 / -1;display:flex;flex-direction:column;gap:3px;min-width:0";
  const render = () => {
    cell.textContent = "";
    cell.append(o.picture(render));
    const grid = document.createElement("div"); grid.style.cssText = "display:grid;grid-template-columns:52px 1fr 22px;gap:3px;align-items:center";
    keys.forEach((key, i) => {
      const t = num(key[0], (x) => { key[0] = Math.min(1, Math.max(0, x)); keys.sort((a, b) => a[0] - b[0]); o.settle?.(); render(); changed(false); });
      t.title = "time over the particle's life (0 born … 1 dead)";
      const del = document.createElement("button"); del.textContent = "×"; del.title = "remove this key"; del.style.padding = "0"; del.disabled = keys.length < 2;
      del.onclick = () => { keys.splice(i, 1); o.settle?.(); render(); changed(false); };
      const mid = document.createElement("div"); mid.style.cssText = "display:flex;gap:3px;align-items:center;min-width:0";
      mid.append(...o.row(key, (live = false) => { const p = cell.firstChild; p?.replaceWith(o.picture(render)); changed(live); }));
      grid.append(t, mid, del);
    });
    const add = document.createElement("button"); add.textContent = "+ Key"; add.style.alignSelf = "flex-start";
    add.onclick = () => {
      let at = 0, gap = -1;
      for (let i = 0; i + 1 < keys.length; i++) if (keys[i + 1][0] - keys[i][0] > gap) { gap = keys[i + 1][0] - keys[i][0]; at = i; }
      const k = keys.length < 2 ? o.between(keys[0], keys[0], keys[0][0] < 0.5 ? 1 : 0) : o.between(keys[at], keys[at + 1], r4((keys[at][0] + keys[at + 1][0]) / 2));
      keys.push(k); keys.sort((a, b) => a[0] - b[0]); render(); changed(false);
    };
    cell.append(grid, add);
  };
  render();
  container.append(l, cell);
}

/** Unity's Curve Editor: the curve (Hermite by its keys' tangents, as the kit plays it: fx/particledef.ts `at`) on a grid
 * (every quarter of the life; the value's 0, 1 and the range's ends, numbered). A key is a point to drag (time and value;
 * Shift held: the value only); a click selects it and shows its tangent handles, dragged to set its slope (both sides as
 * one; Alt held: the side dragged alone, Unity's Broken). A double-click adds a key there (Clamped Auto). A right-click on
 * a key: Clamped Auto, Flat, Linear, Delete Key; on the graph: every key Clamped Auto, or straight lines. A curve kept
 * without tangents (straight between keys) becomes Clamped Auto on its first edit here, as Unity's keys are. The value
 * range is 0 … 1 or the keys' own, fixed while dragging and taken along on release. Live while dragging; the rows follow */
const curveSel = new WeakMap<Curve, CurveKey>(); // a curve's selected key, kept as its graph is drawn again
export function curveGraph(keys: Curve, changed: (live: boolean) => void, refresh: () => void, what = "value"): SVGSVGElement {
  const NS = "http://www.w3.org/2000/svg", W = 300, H = 90, PAD = 6, TAN = 22;
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("preserveAspectRatio", "none");
  svg.style.cssText = "width:100%;height:110px;background:#12161a;border:1px solid #3d464f;border-radius:3px;touch-action:none;cursor:crosshair;user-select:none";
  const r = (x: number) => Math.round(x * 1e4) / 1e4;
  let lo = 0, hi = 1, sel: CurveKey | null = curveSel.get(keys) ?? null;
  const range = () => {
    const vs: number[] = []; for (let i = 0; i <= 48; i++) vs.push(at(keys, i / 48));
    lo = Math.min(0, ...vs, ...keys.map((k) => k[1])); hi = Math.max(1, ...vs, ...keys.map((k) => k[1])); if (hi - lo < 1e-6) hi = lo + 1;
  };
  const sx = W - 2 * PAD, sy = () => (H - 2 * PAD) / (hi - lo);
  const X = (t: number) => PAD + t * sx, Y = (v: number) => H - PAD - (v - lo) * sy();
  const at2 = (e: PointerEvent | MouseEvent) => { const b = svg.getBoundingClientRect(); return { t: ((e.clientX - b.left) / b.width * W - PAD) / sx, v: lo + (H - PAD - (e.clientY - b.top) / b.height * H) / sy() }; };
  const el = <T extends keyof SVGElementTagNameMap>(tag: T, a: Record<string, string | number>) => { const x = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) x.setAttribute(k, String(v)); return x; };
  // a curve kept straight (no tangents) is made Clamped Auto by its first edit here
  const smoothen = () => { if (!curved(keys)) for (const k of keys) { k[2] = 0; k[3] = 0; k[4] = 1; } };
  const settle = () => { autoTangents(keys); };
  const done = (live: boolean) => { settle(); if (live) { draw(); changed(true); } else { range(); changed(false); if (sel) curveSel.set(keys, sel); else curveSel.delete(keys); refresh(); } };
  // a slope's handle: TAN units from the key along the slope as drawn (the grid's own scale on each axis)
  const handle = (k: CurveKey, side: -1 | 1) => { const m = (side < 0 ? k[2] : k[3]) ?? 0, dx = sx, dy = -m * sy(), l = Math.hypot(dx, dy) || 1; return [X(k[0]) + (side * TAN * dx) / l, Y(k[1]) + (side * TAN * dy) / l]; };
  const draw = () => {
    svg.textContent = "";
    for (let i = 0; i <= 4; i++) svg.append(el("line", { x1: X(i / 4), x2: X(i / 4), y1: PAD, y2: H - PAD, stroke: "#262d34", "stroke-width": 1, "vector-effect": "non-scaling-stroke" }));
    for (const v of new Set([lo, 0, 1, hi])) {
      svg.append(el("line", { x1: PAD, x2: W - PAD, y1: Y(v), y2: Y(v), stroke: v === 0 || v === 1 ? "#33404c" : "#262d34", "stroke-width": 1, "vector-effect": "non-scaling-stroke" }));
      const lab = el("text", { x: PAD + 2, y: Y(v) - 2, fill: "#6f7b86", "font-size": 9 }); lab.textContent = String(Math.round(v * 100) / 100); svg.append(lab);
    }
    // the curve, as played: 120 steps over the life
    const pts: string[] = []; for (let i = 0; i <= 120; i++) pts.push(`${X(i / 120)},${Y(at(keys, i / 120))}`);
    svg.append(el("polyline", { points: pts.join(" "), fill: "none", stroke: "#f0a050", "stroke-width": 2, "vector-effect": "non-scaling-stroke" }));
    // the selected key's tangent handles (a curve with tangents)
    if (sel && keys.includes(sel) && curved(keys)) for (const side of [-1, 1] as const) {
      if ((side < 0 && keys.indexOf(sel) === 0) || (side > 0 && keys.indexOf(sel) === keys.length - 1)) continue;
      const [hx, hy] = handle(sel, side);
      svg.append(el("line", { x1: X(sel[0]), y1: Y(sel[1]), x2: hx, y2: hy, stroke: "#8fb8de", "stroke-width": 1, "vector-effect": "non-scaling-stroke" }));
      const c = el("circle", { cx: hx, cy: hy, r: 3.5, fill: "#8fb8de" }); c.style.cursor = "grab";
      c.append(Object.assign(document.createElementNS(NS, "title"), { textContent: "the tangent: drag to bend the curve here (Alt: this side alone)" }));
      c.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return; e.stopPropagation(); e.preventDefault(); svg.setPointerCapture(e.pointerId);
        const k = sel!, broken = e.altKey;
        const move = (m: PointerEvent) => {
          const p = at2(m), dt = (p.t - k[0]) * side;
          const slope = r(Math.abs(dt) < 1e-4 ? Math.sign(p.v - k[1]) * side * 1e4 : (p.v - k[1]) / (p.t - k[0]));
          if (side < 0 || !(broken || m.altKey)) k[2] = slope; if (side > 0 || !(broken || m.altKey)) k[3] = slope;
          k[4] = 0; done(true);
        };
        const up = () => { svg.removeEventListener("pointermove", move); svg.removeEventListener("pointerup", up); svg.removeEventListener("pointercancel", up); done(false); };
        svg.addEventListener("pointermove", move); svg.addEventListener("pointerup", up); svg.addEventListener("pointercancel", up);
      });
      svg.append(c);
    }
    keys.forEach((k, i) => {
      const x = X(k[0]), y = Y(k[1]), on = k === sel;
      const h = el("rect", { x: x - 4, y: Math.max(1, Math.min(H - 9, y - 4)), width: 8, height: 8, rx: 1.5, fill: on ? "#f0a050" : "#e8ecef", stroke: "#12161a", "stroke-width": 1, "vector-effect": "non-scaling-stroke" });
      h.style.cursor = "grab";
      h.append(Object.assign(document.createElementNS(NS, "title"), { textContent: `key ${i + 1}: t ${r(k[0])}, ${what} ${r(k[1])}${k[4] === 1 ? " (Clamped Auto)" : k[2] !== undefined ? " (tangents set)" : ""}: drag (Shift: the value only); right-click: tangents, delete` }));
      h.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        e.stopPropagation(); e.preventDefault(); svg.setPointerCapture(e.pointerId);
        sel = k; const t0 = k[0], shift = e.shiftKey; let moved = false;
        const move = (m: PointerEvent) => {
          const p = at2(m); if (!moved) { moved = true; smoothen(); }
          k[0] = shift || m.shiftKey ? t0 : r(Math.min(1, Math.max(0, p.t))); k[1] = r(p.v);
          keys.sort((a, b) => a[0] - b[0]); done(true);
        };
        const up = () => { svg.removeEventListener("pointermove", move); svg.removeEventListener("pointerup", up); svg.removeEventListener("pointercancel", up); curveSel.set(keys, k); if (moved) done(false); else draw(); };
        svg.addEventListener("pointermove", move); svg.addEventListener("pointerup", up); svg.addEventListener("pointercancel", up);
      });
      h.addEventListener("contextmenu", (e) => {
        e.preventDefault(); e.stopPropagation(); sel = k;
        const i2 = keys.indexOf(k), p = keys[i2 - 1], n = keys[i2 + 1];
        menu(e, [
          ["Clamped Auto", () => { smoothen(); k[4] = 1; }],
          ["Flat", () => { smoothen(); k[2] = 0; k[3] = 0; k[4] = 0; }],
          ["Linear", () => { smoothen(); k[2] = p ? r((k[1] - p[1]) / Math.max(1e-6, k[0] - p[0])) : 0; k[3] = n ? r((n[1] - k[1]) / Math.max(1e-6, n[0] - k[0])) : 0; k[4] = 0; }],
          ["Delete Key", keys.length < 2 ? null : () => { keys.splice(keys.indexOf(k), 1); sel = null; }],
        ]);
      });
      h.addEventListener("dblclick", (e) => e.stopPropagation());
      svg.append(h);
    });
  };
  // a small menu at the pointer (Unity's key menu); an item null is greyed
  const menu = (e: MouseEvent, items: [string, (() => void) | null][]) => {
    const m = document.createElement("div");
    m.style.cssText = `position:fixed;left:${e.clientX}px;top:${e.clientY}px;z-index:40;background:#1b2025;border:1px solid #4a545e;border-radius:5px;padding:4px;box-shadow:0 4px 14px rgba(0,0,0,.45);font:12px system-ui,sans-serif;color:#e8ecef`;
    const close = () => { m.remove(); window.removeEventListener("pointerdown", out, true); };
    const out = (x: Event) => { if (!m.contains(x.target as Node)) close(); };
    for (const [label, run] of items) {
      const b = document.createElement("button"); b.textContent = label; b.disabled = !run;
      b.style.cssText = "display:block;width:100%;text-align:left;background:none;border:0;color:inherit;padding:4px 10px;border-radius:3px;cursor:pointer";
      b.onmouseenter = () => (b.style.background = run ? "#2f5d9a" : "none"); b.onmouseleave = () => (b.style.background = "none");
      b.onclick = () => { close(); run?.(); done(false); };
      m.append(b);
    }
    document.body.append(m); setTimeout(() => window.addEventListener("pointerdown", out, true));
  };
  // a double-click on the graph: a Clamped Auto key there
  svg.addEventListener("dblclick", (e) => {
    const p = at2(e); smoothen();
    const k: CurveKey = [r(Math.min(1, Math.max(0, p.t))), r(p.v), 0, 0, 1]; keys.push(k); sel = k; done(false);
  });
  svg.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    menu(e, [["Every key Clamped Auto (smooth)", () => { for (const k of keys) { k[2] = 0; k[3] = 0; k[4] = 1; } }], ["Straight lines (no tangents)", () => { for (const k of keys) k.length = 2; }]]);
  });
  svg.addEventListener("pointerdown", (e) => { if (e.button === 0 && sel) { sel = null; curveSel.delete(keys); draw(); } });
  svg.append(Object.assign(document.createElementNS(NS, "title"), { textContent: `${what} over the life: drag a key (Shift: the value only), click one for its tangents, double-click to add one, right-click for tangent modes` }));
  range(); draw();
  return svg;
}

/** a curve's (t, value) keys: Unity's Curve Editor (curveGraph) above their rows */
export function curveRow(container: HTMLElement, keys: Curve, label: string, changed: (live: boolean) => void, title: string) {
  keyList(container, keys, label, title, changed, {
    picture: (refresh) => curveGraph(keys, changed, refresh),
    settle: () => autoTangents(keys), // a key's time typed or a key removed: the Clamped Auto keys' slopes again
    row: (key, done) => { const v = num(key[1], (x) => { key[1] = x; autoTangents(keys); done(); }); v.title = "the value at that time"; return [v]; },
    // a key added between two: on the curve where it was, its slope the curve's there (the shape kept)
    between: (a, b, t) => {
      if (!curved(keys)) return [t, r4(a[1] + (b[1] - a[1]) * (a === b ? 0 : (t - a[0]) / (b[0] - a[0])))];
      const e = 1e-3, m = (at(keys, Math.min(1, t + e)) - at(keys, Math.max(0, t - e))) / (2 * e);
      return [t, r4(at(keys, t)), r4(m), r4(m)];
    },
  });
}

/** Color over Lifetime's gradient: (t, colour A, colour B) keys, A and B drawn as two bars over a checkerboard (alpha) */
function gradientRow(container: HTMLElement, keys: [number, number[], number[]][], label: string, changed: (live: boolean) => void, title: string) {
  const css = (c: number[]) => `rgba(${c.slice(0, 3).map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255)).join(",")},${c[3] ?? 1})`;
  const bar = (j: 1 | 2) => { const b = document.createElement("div"); b.style.cssText = `height:12px;background:linear-gradient(90deg,${keys.map((k) => `${css(k[j])} ${k[0] * 100}%`).join(",")}),repeating-conic-gradient(#555 0 25%,#333 0 50%) 0 0/8px 8px`; b.title = `colour ${j === 1 ? "A" : "B"} over the life`; return b; };
  const swatch = (c: number[], done: (live?: boolean) => void) => {
    const p = document.createElement("input"); p.type = "color"; p.value = hex(c); p.style.cssText = "width:30px;height:20px;flex:none;padding:0";
    p.oninput = () => { for (let j = 0; j < 3; j++) c[j] = r4(parseInt(p.value.slice(1 + 2 * j, 3 + 2 * j), 16) / 255); done(true); };
    p.onchange = () => done(false);
    const a = num(c[3] ?? 1, (x) => { c[3] = Math.min(1, Math.max(0, x)); done(); }); a.title = "alpha (0 transparent … 1 opaque)"; a.style.cssText += ";width:44px;flex:none";
    return [p, a];
  };
  keyList(container, keys, label, title, changed, {
    picture: () => { const w = document.createElement("div"); w.style.cssText = "display:flex;flex-direction:column;gap:2px;border:1px solid #3d464f;border-radius:3px;overflow:hidden"; w.append(bar(1), bar(2)); return w; },
    row: (key, done) => [...swatch(key[1], done), ...swatch(key[2], done)],
    between: (a, b, t) => { const f = a === b ? 0 : (t - a[0]) / (b[0] - a[0]), mix = (x: number[], y: number[]) => x.map((v, j) => r4(v + ((y[j] ?? v) - v) * f)); return [t, mix(a[1], b[1]), mix(a[2], b[2])]; },
  });
}
