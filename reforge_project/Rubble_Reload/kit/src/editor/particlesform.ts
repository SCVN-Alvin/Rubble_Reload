// Kit. The Particle System's Inspector, Unity's way (fx/particledef.ts): the Main module under the object's name, then the
// modules, each a heading with its checkbox (Enabled) that folds open and shut; a value is Unity's MinMaxCurve (the little
// dropdown at its right: Constant, Random Between Two Constants, Curve, Random Between Two Curves) or MinMaxGradient
// (Color, Random Between Two Colors, Gradient, Random Between Two Gradients). Only the modes Babylon plays are offered: a
// start value is a constant or two, a value over the particle's life also a curve or two. Every edit writes the object in
// place and runs `changed` (live while a slider or colour picker is dragged); a pick of mode, shape or module builds the
// form again.
import { curveRow, hex, keyList, num, textureSlot } from "./fields";
import type { Curve, Gradient, MinMax, MinMaxColor, ParticleDef, RGBA, XYZ } from "../fx/particledef";

type Changed = (live: boolean) => void;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, css = "", text = "") => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text) e.textContent = text; return e; };
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
/** the modules folded shut, by name (kept while the page lives, as Unity keeps them) */
const shut = new Set<string>(["Velocity over Lifetime", "Limit Velocity over Lifetime", "Inherit Velocity", "Force over Lifetime", "Color by Speed", "Size by Speed", "Rotation over Lifetime", "Rotation by Speed", "Noise", "Collision", "Triggers", "Sub Emitters", "Texture Sheet Animation", "Trails"]);
/** Unity's defaults for the modules older data has not (written into the data only when turned on) */
const NOISE: NonNullable<ParticleDef["noise"]> = { enabled: false, strength: 1, frequency: 0.5, scrollSpeed: 0 };
const TRAILS: NonNullable<ParticleDef["trails"]> = { enabled: false, ratio: 1, lifetime: 1, minVertexDistance: 0.2, widthOverTrail: 1, inheritParticleColor: true };
const SUBS: NonNullable<ParticleDef["subEmitters"]> = { enabled: false, emitters: [] };
const TRIGGER: NonNullable<ParticleDef["trigger"]> = { enabled: false, colliders: [], inside: "kill" };
const COLLISION: NonNullable<ParticleDef["collision"]> = { enabled: false, type: "world", bounce: 1, dampen: 0, lifetimeLoss: 0, minKillSpeed: 0, maxKillSpeed: 10000, radiusScale: 1, sceneColliders: true };
/** the picker's picture of plain white (a material whose texture is missing, as Unity draws it) */
const WHITE_URL = "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==";
/** the picker's picture of Unity's built-in Default-Particle (the kit makes the texture itself: fx/particles.ts) */
let dotUrl = "";
function defaultDotUrl() {
  if (!dotUrl) {
    const c = document.createElement("canvas"); c.width = c.height = 48;
    const x = c.getContext("2d")!, gr = x.createRadialGradient(24, 24, 0, 24, 24, 24);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) { const v = Math.max(0, Math.exp((-t * t) / 0.26) - 0.021) / 0.979; gr.addColorStop(t, `rgba(255,255,255,${v * v})`); }
    x.fillStyle = gr; x.fillRect(0, 0, 48, 48); dotUrl = c.toDataURL();
  }
  return dotUrl;
}
const INHERIT: NonNullable<ParticleDef["inheritVelocity"]> = { enabled: false, mode: "initial", multiplier: 0 };
const WHITE: RGBA = [1, 1, 1, 1];
const COLOR_BY_SPEED: NonNullable<ParticleDef["colorBySpeed"]> = { enabled: false, range: [0, 1], value: { mode: "gradient", gradient: [[0, WHITE], [1, WHITE]] } };
const SIZE_BY_SPEED: NonNullable<ParticleDef["sizeBySpeed"]> = { enabled: false, range: [0, 1], value: { mode: "curve", curve: [[0, 0], [1, 1]] } };
const ROTATION_BY_SPEED: NonNullable<ParticleDef["rotationBySpeed"]> = { enabled: false, range: [0, 1], value: 45 };

const MODE_NAMES: Record<string, string> = { constant: "Constant", two: "Random Between Two Constants", curve: "Curve", twoCurves: "Random Between Two Curves" };
const COLOR_MODE_NAMES: Record<string, string> = { color: "Color", two: "Random Between Two Colors", gradient: "Gradient", twoGradients: "Random Between Two Gradients" };
const modeOf = (v: MinMax) => (typeof v === "number" ? "constant" : v.mode);
const colorModeOf = (c: MinMaxColor) => (Array.isArray(c) ? "color" : c.mode);

/** a MinMax turned into another mode, its value kept as near as it goes */
function toMode(v: MinMax, mode: string): MinMax {
  const lo = typeof v === "number" ? v : v.mode === "two" ? v.min : v.mode === "curve" ? v.curve[0]?.[1] ?? 0 : v.min[0]?.[1] ?? 0;
  const hi = typeof v === "number" ? v : v.mode === "two" ? v.max : v.mode === "curve" ? v.curve[v.curve.length - 1]?.[1] ?? lo : v.max[0]?.[1] ?? lo;
  const curve: Curve = typeof v === "object" && v.mode === "curve" ? v.curve : [[0, lo], [1, lo]];
  if (mode === "constant") return lo;
  if (mode === "two") return { mode: "two", min: lo, max: typeof v === "object" && v.mode === "two" ? v.max : hi };
  if (mode === "curve") return { mode: "curve", curve: structuredClone(curve) };
  return { mode: "twoCurves", min: structuredClone(curve), max: structuredClone(curve).map(([t, y]) => [t, y]) as Curve };
}
function toColorMode(c: MinMaxColor, mode: string): MinMaxColor {
  const a: RGBA = Array.isArray(c) ? c : c.mode === "two" ? c.min : c.mode === "gradient" ? c.gradient[0]?.[1] ?? [1, 1, 1, 1] : c.min[0]?.[1] ?? [1, 1, 1, 1];
  const b: RGBA = !Array.isArray(c) && c.mode === "two" ? c.max : a;
  const g: Gradient = !Array.isArray(c) && c.mode === "gradient" ? c.gradient : [[0, [...a] as RGBA], [1, [a[0], a[1], a[2], 0]]];
  if (mode === "color") return [...a] as RGBA;
  if (mode === "two") return { mode: "two", min: [...a] as RGBA, max: [...b] as RGBA };
  if (mode === "gradient") return { mode: "gradient", gradient: structuredClone(g) };
  return { mode: "twoGradients", min: structuredClone(g), max: structuredClone(g) };
}

/** Unity's colour field: the swatch (the picker) and its alpha */
function swatch(c: number[], changed: Changed): HTMLElement[] {
  const p = el("input", "width:30px;height:20px;flex:none;padding:0") as HTMLInputElement; p.type = "color"; p.value = hex(c);
  p.title = c.map((v) => r4(v)).join(", ");
  p.oninput = () => { for (let j = 0; j < 3; j++) c[j] = r4(parseInt(p.value.slice(1 + 2 * j, 3 + 2 * j), 16) / 255); changed(true); };
  p.onchange = () => changed(false);
  const a = num(c[3] ?? 1, (x) => { c[3] = Math.min(1, Math.max(0, x)); changed(false); }); a.title = "alpha (0 transparent … 1 opaque)"; a.style.cssText += ";width:42px;flex:none";
  return [p, a];
}

/** a colour gradient, one or two (A and B at the same keys): the bars over a checkerboard, a row per key, + Key */
function gradientRows(container: HTMLElement, label: string, keys: [number, RGBA, RGBA?][], changed: Changed) {
  const css = (c: number[]) => `rgba(${c.slice(0, 3).map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255)).join(",")},${c[3] ?? 1})`;
  const two = keys.some((k) => k[2]);
  const bar = (j: 1 | 2) => el("div", `height:12px;background:linear-gradient(90deg,${keys.map((k) => `${css((k[j] ?? k[1])!)} ${k[0] * 100}%`).join(",")}),repeating-conic-gradient(#555 0 25%,#333 0 50%) 0 0/8px 8px`);
  keyList(container, keys, label, label, changed, {
    picture: () => { const w = el("div", "display:flex;flex-direction:column;gap:2px;border:1px solid #3d464f;border-radius:3px;overflow:hidden"); w.append(bar(1)); if (two) w.append(bar(2)); return w; },
    row: (k, done) => [...swatch(k[1], (live) => done(live)), ...(k[2] ? swatch(k[2], (live) => done(live)) : [])],
    between: (a, b, t) => { const f = a === b ? 0 : (t - a[0]) / (b[0] - a[0]), mix = (x: RGBA, y: RGBA) => x.map((v, j) => r4(v + (y[j] - v) * f)) as RGBA; return two ? [t, mix(a[1], b[1]), mix(a[2]!, b[2]!)] : [t, mix(a[1], b[1])]; },
  });
}

export interface ParticlesFormHost {
  textures?: Record<string, string>;
  /** the FX objects under this one (their paths from it): its Sub Emitters pick from them */
  children?: string[];
  /** the scene's mesh names: a mesh particle picks one */
  meshes?: string[];
  /** the layout's node paths: Collision's planes pick from them */
  nodes?: string[];
  /** the objects with a collider (the Trigger module's choices) */
  colliders?: string[];
  /** the scene's Sorting Layers (layout.render.sortingLayers), first drawn first */
  sortingLayers?: string[];
  /** several FX objects selected: the key paths ("main.duration") whose values differ among them, shown as — (Unity's
   * mixed value); a value typed there goes to all of them */
  mixed?: Set<string>;
  changed: Changed;
}

/** each module's key in the data, by its heading (the Main module's heading is the object's name) */
const MODULE_KEY: Record<string, string> = { Emission: "emission", Shape: "shape", "Velocity over Lifetime": "velocityOverLifetime", "Limit Velocity over Lifetime": "limitVelocityOverLifetime",
  "Force over Lifetime": "forceOverLifetime", "Color over Lifetime": "colorOverLifetime", "Size over Lifetime": "sizeOverLifetime", "Rotation over Lifetime": "rotationOverLifetime",
  Noise: "noise", Collision: "collision", Triggers: "trigger", "Sub Emitters": "subEmitters", "Texture Sheet Animation": "textureSheetAnimation", Trails: "trails", Renderer: "renderer",
  "Inherit Velocity": "inheritVelocity", "Color by Speed": "colorBySpeed", "Size by Speed": "sizeBySpeed", "Rotation by Speed": "rotationBySpeed" };
/** a field's key: its label in camel case ("Rate over Time" → rateOverTime), but for these (an axis' row: the whole
 * three, which the data keeps as one value) */
const FIELD_KEY: Record<string, string> = { "shape.Shape": "type", "shape.Scale": "box",
  "main.3D Start Size": "startSize3D", "main.Start Size X": "startSize3D", "main.Start Size Y": "startSize3D", "main.Start Size Z": "startSize3D",
  "main.3D Start Rotation": "startRotation3D", "main.Start Rotation X": "startRotation3D", "main.Start Rotation Y": "startRotation3D", "main.Start Rotation Z": "startRotation3D",
  "velocityOverLifetime.Linear X": "linear", "velocityOverLifetime.Linear Y": "linear", "velocityOverLifetime.Linear Z": "linear",
  "velocityOverLifetime.Orbital X": "orbital", "velocityOverLifetime.Orbital Y": "orbital", "velocityOverLifetime.Orbital Z": "orbital",
  "sizeOverLifetime.Separate Axes": "separate", "sizeOverLifetime.Size X": "separate", "sizeOverLifetime.Size Y": "separate", "sizeOverLifetime.Size Z": "separate",
  "rotationOverLifetime.Separate Axes": "separate", "rotationOverLifetime.Angular Velocity X": "separate", "rotationOverLifetime.Angular Velocity Y": "separate", "rotationOverLifetime.Angular Velocity Z": "separate",
  "colorBySpeed.Speed Range": "range", "sizeBySpeed.Speed Range": "range", "rotationBySpeed.Speed Range": "range",
  "colorBySpeed.Color": "value", "sizeBySpeed.Size": "value", "rotationBySpeed.Angular Velocity": "value", "inheritVelocity.Multiplier": "multiplier", "renderer.Soft Particles": "soft", "renderer.Near": "soft", "renderer.Far": "soft" };
const camel = (t: string) => t.split(/\s+/).map((w, i) => (i ? w[0].toUpperCase() + w.slice(1) : w.toLowerCase())).join("");

/** the Particle System's modules for `def` into `container` (which holds nothing else); `name` heads the Main module */
export function particlesForm(container: HTMLElement, def: ParticleDef, name: string, h: ParticlesFormHost) {
  const rebuild = () => { const top = container.parentElement?.scrollTop; container.textContent = ""; particlesForm(container, def, name, h); if (top !== undefined && container.parentElement) container.parentElement.scrollTop = top; };
  const changed = h.changed;
  // the module being built (its key), and whether a field of it differs among the selected objects
  let cur = "main";
  const keyOf = (text: string) => `${cur}.${FIELD_KEY[`${cur}.${text}`] ?? camel(text)}`;
  const isMixed = (text: string) => { const k = keyOf(text); return !!h.mixed && [...h.mixed].some((m) => m === k || m.startsWith(k + ".")); };
  /** a mixed field: its inputs show —, its checkbox a dash, its menu — (a value set there goes to all) */
  const dash = (text: string, ...xs: HTMLElement[]) => {
    if (!isMixed(text)) return;
    for (const x of xs) for (const i of x instanceof HTMLInputElement ? [x] : [...x.querySelectorAll("input, select")] as HTMLElement[]) {
      if (i instanceof HTMLInputElement && i.type === "checkbox") i.indeterminate = true;
      else if (i instanceof HTMLInputElement && i.type === "number") { i.value = ""; i.placeholder = "—"; }
      else if (i instanceof HTMLInputElement && i.type === "color") { i.style.outline = "1px dashed #f0c65a"; i.title = "the selected objects differ"; }
      else if (i instanceof HTMLSelectElement && !i.title.startsWith("Constant") && !i.title.startsWith("Random") && !i.title.startsWith("Curve") && !i.title.startsWith("Color") && !i.title.startsWith("Gradient")) { const o = new Option("—", "__mixed"); o.disabled = true; i.prepend(o); i.value = "__mixed"; }
    }
  };
  // a module: its heading (the checkbox, the name that folds it), its rows in a two-column grid
  // `attach`: a module the data has not yet (its defaults shown greyed) is written in when it is turned on
  const module = (title: string, mod: { enabled: boolean } | null, hint: string, rows: (g: HTMLElement) => void, attach?: () => void) => {
    const head = el("div", "display:flex;gap:6px;align-items:center;margin-top:6px;padding:4px 6px;background:#242a30;border:1px solid #3d464f;border-radius:3px;font-weight:600;cursor:pointer;user-select:none");
    head.title = hint;
    const arrow = el("span", "width:10px;color:#8a96a3", shut.has(title) ? "▸" : "▾");
    head.append(arrow);
    if (mod) {
      const box = el("input", "width:auto;margin:0") as HTMLInputElement; box.type = "checkbox"; box.checked = mod.enabled;
      box.onclick = (e) => e.stopPropagation();
      box.onchange = () => { mod.enabled = box.checked; attach?.(); changed(false); rebuild(); };
      head.append(box);
    }
    head.append(el("span", mod && !mod.enabled ? "color:#8a96a3" : "color:#e8ecef", title));
    // its values differ among the selected objects (a field inside shows which)
    const key = title === name ? "main" : MODULE_KEY[title] ?? title;
    if (h.mixed && [...h.mixed].some((m) => m.startsWith(key + "."))) { const b = el("span", "color:#f0c65a;font-weight:400;font-size:11px;margin-left:auto", "—"); b.title = "the selected objects differ here"; head.append(b); }
    head.onclick = () => { if (shut.has(title)) shut.delete(title); else shut.add(title); rebuild(); };
    container.append(head);
    if (shut.has(title)) return;
    const g = el("div", "display:grid;grid-template-columns:118px 1fr;gap:4px 6px;align-items:center;padding:6px 4px 2px;" + (mod && !mod.enabled ? "opacity:.5;" : "") + (attach ? "pointer-events:none" : ""));
    cur = key;
    if (attach) g.title = "turn the module on to set it";
    rows(g); container.append(g);
  };
  const label = (g: HTMLElement, text: string, hint = "") => { const l = el("span", "", text); if (hint) l.title = hint; g.append(l); return l; };
  const cell = (g: HTMLElement, ...xs: HTMLElement[]) => { const c = el("div", "display:flex;gap:3px;align-items:center;min-width:0"); c.append(...xs); g.append(c); return c; };
  const number = (g: HTMLElement, text: string, get: () => number, set: (v: number) => void, hint = "") => { label(g, text, hint); dash(text, cell(g, num(get(), (v) => { set(v); changed(false); }))); };
  const check = (g: HTMLElement, text: string, get: () => boolean, set: (v: boolean) => void, hint = "") => {
    label(g, text, hint); const b = el("input", "width:auto") as HTMLInputElement; b.type = "checkbox"; b.checked = get();
    b.onchange = () => { set(b.checked); changed(false); }; cell(g, b); dash(text, b);
  };
  const choice = (g: HTMLElement, text: string, opts: [string, string][], get: () => string, set: (v: string) => void, hint = "", again = false) => {
    label(g, text, hint);
    const s = el("select", "font:inherit;color:inherit;background:#2c333a;border:1px solid #3d464f;border-radius:4px;padding:2px 4px;min-width:0") as HTMLSelectElement;
    for (const [v, l] of opts) s.append(new Option(l, v));
    s.value = get(); s.onchange = () => { set(s.value); changed(false); if (again) rebuild(); };
    cell(g, s); dash(text, s);
  };
  const vec = (g: HTMLElement, text: string, v: number[], hint = "") => { label(g, text, hint); dash(text, cell(g, ...v.map((x, i) => num(x, (y) => { v[i] = y; changed(false); })))); };
  const slider = (g: HTMLElement, text: string, get: () => number, set: (v: number) => void, min: number, max: number, hint = "") => {
    label(g, text, hint);
    const range = el("input", "flex:1;min-width:0;padding:0;border:0;background:none;accent-color:#d39a1c") as HTMLInputElement;
    range.type = "range"; range.min = String(min); range.max = String(max); range.step = String((max - min) / 100); range.value = String(get());
    const box = num(get(), (x) => { set(x); range.value = String(x); changed(false); }); box.style.width = "58px"; box.style.flex = "none";
    range.oninput = () => { const x = r4(Number(range.value)); set(x); box.value = String(x); changed(true); };
    range.onchange = () => changed(false);
    dash(text, cell(g, range, box));
  };
  // Unity's MinMaxCurve: the value, and the mode dropdown at its right
  const minmax = (g: HTMLElement, text: string, get: () => MinMax, set: (v: MinMax) => void, modes: readonly string[], hint = "") => {
    const v = get(), mode = modeOf(v);
    label(g, text, hint);
    const pickMode = el("select", "width:22px;flex:none;padding:0;font:inherit;color:#8a96a3;background:#2c333a;border:1px solid #3d464f;border-radius:3px;cursor:pointer") as HTMLSelectElement;
    pickMode.title = MODE_NAMES[mode];
    for (const m of modes) pickMode.append(new Option(MODE_NAMES[m], m));
    pickMode.value = mode;
    pickMode.onchange = () => { set(toMode(get(), pickMode.value)); changed(false); rebuild(); };
    if (typeof v === "number") dash(text, cell(g, num(v, (x) => { set(x); changed(false); }), pickMode));
    else if (v.mode === "two") dash(text, cell(g, num(v.min, (x) => { v.min = x; changed(false); }), num(v.max, (x) => { v.max = x; changed(false); }), pickMode));
    else {
      cell(g, el("span", "color:#8a96a3;flex:1", MODE_NAMES[mode]), pickMode);
      if (v.mode === "curve") curveRow(g, v.curve, `${text}: curve`, changed, hint);
      else { curveRow(g, v.min, `${text}: lower curve`, changed, hint); curveRow(g, v.max, `${text}: upper curve`, changed, hint); }
    }
  };
  // Unity's MinMaxGradient
  const minmaxColor = (g: HTMLElement, text: string, get: () => MinMaxColor, set: (c: MinMaxColor) => void, modes: string[], hint = "") => {
    const c = get(), mode = colorModeOf(c);
    label(g, text, hint);
    const pickMode = el("select", "width:22px;flex:none;padding:0;font:inherit;color:#8a96a3;background:#2c333a;border:1px solid #3d464f;border-radius:3px;cursor:pointer") as HTMLSelectElement;
    pickMode.title = COLOR_MODE_NAMES[mode];
    for (const m of modes) pickMode.append(new Option(COLOR_MODE_NAMES[m], m));
    pickMode.value = mode;
    pickMode.onchange = () => { set(toColorMode(get(), pickMode.value)); changed(false); rebuild(); };
    if (Array.isArray(c)) dash(text, cell(g, ...swatch(c, changed), pickMode));
    else if (c.mode === "two") { const cc = cell(g, ...swatch(c.min, changed), ...swatch(c.max, changed), pickMode); cc.style.flexWrap = "wrap"; dash(text, cc); } // two colours: a second line when narrow
    else {
      cell(g, el("span", "color:#8a96a3;flex:1", COLOR_MODE_NAMES[mode]), pickMode);
      if (c.mode === "gradient") {
        const keys = c.gradient as unknown as [number, RGBA][];
        gradientRows(g, `${text}: gradient`, keys as unknown as [number, RGBA, RGBA?][], changed);
      } else {
        // two gradients edited as one key list (A and B at the same times); written back to both
        const ts = [...new Set([...c.min.map((k) => k[0]), ...c.max.map((k) => k[0])])].sort((a, b) => a - b);
        const pair = ts.map((t) => [t, [...(c.min.find((k) => k[0] === t)?.[1] ?? c.min[0][1])], [...(c.max.find((k) => k[0] === t)?.[1] ?? c.max[0][1])]] as [number, RGBA, RGBA]);
        gradientRows(g, `${text}: gradients A / B`, pair, (live) => { c.min = pair.map(([t, a]) => [t, a]); c.max = pair.map(([t, , b]) => [t, b]); changed(live); });
      }
    }
  };

  // Unity's three axes of one value: a row an axis ("Linear X" …), the three written in when one is set
  const axes = (g: HTMLElement, text: string, get: () => XYZ | undefined, put: (v: XYZ) => void, modes: readonly string[], hint = "", fill: MinMax = 0) => {
    (["X", "Y", "Z"] as const).forEach((a, i) => minmax(g, `${text} ${a}`, () => get()?.[i] ?? fill, (v) => { const o = get() ?? ([structuredClone(fill), structuredClone(fill), structuredClone(fill)] as XYZ); o[i] = v; put(o); }, modes, hint));
  };
  /** Unity's 3D / Separate Axes box: on writes the one value into each axis, off keeps the one value */
  const axesBox = (g: HTMLElement, text: string, get: () => XYZ | undefined, put: (v: XYZ | undefined) => void, one: () => MinMax, hint: string) =>
    check(g, text, () => !!get(), (v) => { put(v ? [structuredClone(one()), structuredClone(one()), structuredClone(one())] : undefined); rebuild(); }, hint);

  const m = def.main, START = ["constant", "two"], LIFE = ["constant", "curve", "twoCurves"];
  module(name, null, "the Main module: the system's clock and each particle's start values", (g) => {
    number(g, "Duration", () => m.duration, (v) => (m.duration = Math.max(0.05, v)), "seconds the system runs (a loop: one cycle; its bursts repeat each one)");
    check(g, "Looping", () => m.looping, (v) => (m.looping = v));
    if (m.looping) check(g, "Prewarm", () => !!m.prewarm, (v) => { if (v) m.prewarm = true; else delete m.prewarm; }, "the loop starts as if one Duration had played already");
    number(g, "Start Delay", () => m.startDelay, (v) => (m.startDelay = Math.max(0, v)), "seconds before it starts, after Play");
    minmax(g, "Start Lifetime", () => m.startLifetime, (v) => (m.startLifetime = v), START, "seconds a particle lives");
    minmax(g, "Start Speed", () => m.startSpeed, (v) => (m.startSpeed = v), START, "units per second, along the shape's direction");
    axesBox(g, "3D Start Size", () => m.startSize3D, (v) => { if (v) m.startSize3D = v; else delete m.startSize3D; }, () => m.startSize, "a start size an axis (a mesh particle takes all three; a billboard x and y)");
    if (m.startSize3D) axes(g, "Start Size", () => m.startSize3D, (v) => (m.startSize3D = v), START, "units");
    else minmax(g, "Start Size", () => m.startSize, (v) => (m.startSize = v), START, "units");
    axesBox(g, "3D Start Rotation", () => m.startRotation3D, (v) => { if (v) m.startRotation3D = v; else delete m.startRotation3D; }, () => m.startRotation, "a start turn an axis (a mesh particle takes all three; a billboard turns about z)");
    if (m.startRotation3D) axes(g, "Start Rotation", () => m.startRotation3D, (v) => (m.startRotation3D = v), START, "degrees");
    else minmax(g, "Start Rotation", () => m.startRotation, (v) => (m.startRotation = v), START, "degrees");
    minmaxColor(g, "Start Color", () => m.startColor, (c) => (m.startColor = c), ["color", "two"]);
    number(g, "Gravity Modifier", () => m.gravityModifier, (v) => (m.gravityModifier = v), "a multiple of g (9.81 down); negative rises");
    choice(g, "Simulation Space", [["world", "World"], ["local", "Local"]], () => m.simulationSpace, (v) => (m.simulationSpace = v as "world" | "local"), "Local: the particles move with the object");
    choice(g, "Scaling Mode", [["hierarchy", "Hierarchy"], ["local", "Local"], ["shape", "Shape"]], () => m.scalingMode ?? "shape", (v) => { if (v === "shape") delete m.scalingMode; else m.scalingMode = v as "hierarchy" | "local"; }, "how the object's scale sizes the particles: Hierarchy, its scale in the world; Local, its own; Shape, the shape only");
    number(g, "Simulation Speed", () => m.simulationSpeed, (v) => (m.simulationSpeed = Math.max(0.01, v)), "1 real time");
    check(g, "Play On Awake", () => m.playOnAwake, (v) => (m.playOnAwake = v), "it plays when the game starts; else the code plays it");
    number(g, "Max Particles", () => m.maxParticles, (v) => (m.maxParticles = Math.max(1, Math.round(v))), "the most alive at once");
  });
  const em = def.emission;
  module("Emission", em, "how many particles are made: a rate while it plays, and bursts at times", (g) => {
    number(g, "Rate over Time", () => em.rateOverTime, (v) => (em.rateOverTime = Math.max(0, v)), "particles a second");
    label(g, "Bursts", "Time (s), Count, Cycles, Interval (s), Probability (0 … 1): each burst goes off at its time, Cycles times, Interval apart, each time by its chance").style.gridColumn = "1 / -1";
    const list = el("div", "grid-column:1 / -1;display:flex;flex-direction:column;gap:3px;min-width:0"); // the form's whole width: four numbers a row
    if (em.bursts.length) { const head = el("div", "display:grid;grid-template-columns:repeat(5,1fr) 22px;gap:3px;color:#8a96a3;font-size:10px"); for (const t of ["Time", "Count", "Cycles", "Interval", "Probability", ""]) head.append(el("span", "", t)); list.append(head); }
    em.bursts.forEach((b, i) => {
      const row = el("div", "display:grid;grid-template-columns:repeat(5,1fr) 22px;gap:3px");
      const [c0] = typeof b.count === "number" ? [b.count] : [b.count.mode === "two" ? b.count.min : 0];
      const del = el("button", "padding:0", "×"); del.title = "remove this burst"; del.onclick = () => { em.bursts.splice(i, 1); changed(false); rebuild(); };
      row.append(num(b.time, (v) => { b.time = Math.max(0, v); changed(false); }), num(c0, (v) => { b.count = Math.max(0, Math.round(v)); changed(false); }),
        num(b.cycles, (v) => { b.cycles = Math.max(1, Math.round(v)); changed(false); }), num(b.interval, (v) => { b.interval = Math.max(0.01, v); changed(false); }),
        num(b.probability ?? 1, (v) => { const x = Math.max(0, Math.min(1, v)); if (x >= 1) delete b.probability; else b.probability = x; changed(false); }), del);
      list.append(row);
    });
    const add = el("button", "align-self:flex-start", "+ Burst"); add.onclick = () => { em.bursts.push({ time: 0, count: 30, cycles: 1, interval: 0.01 }); changed(false); rebuild(); };
    list.append(add);
    g.append(list);
  });
  const sh = def.shape;
  module("Shape", sh, "where particles start and which way they go (the yellow wire in the view)", (g) => {
    choice(g, "Shape", [["sphere", "Sphere"], ["hemisphere", "Hemisphere"], ["cone", "Cone"], ["box", "Box"], ["circle", "Circle"], ["edge", "Edge"]], () => sh.type, (v) => (sh.type = v as ParticleDef["shape"]["type"]), "", true);
    if (sh.type !== "box") number(g, "Radius", () => sh.radius, (v) => (sh.radius = Math.max(0, v)), sh.type === "edge" ? "half the line's length" : "units");
    if (sh.type === "cone") slider(g, "Angle", () => sh.angle, (v) => (sh.angle = v), 0, 90, "degrees from the axis at the rim");
    if (sh.type === "circle") slider(g, "Arc", () => sh.arc, (v) => (sh.arc = v), 0, 360, "degrees of the circle");
    if (sh.type === "box") vec(g, "Scale", sh.box, "the box's size, x y z");
    if (sh.type !== "box" && sh.type !== "edge") slider(g, "Radius Thickness", () => sh.radiusThickness ?? 1, (v) => { if (v >= 1) delete sh.radiusThickness; else sh.radiusThickness = v; }, 0, 1, "the share of the radius particles start in, from the edge in: 1 the whole, 0 the surface only");
    vec(g, "Position", sh.position, "the shape's offset from the object");
    vec(g, "Rotation", sh.rotation, "the shape's turn, degrees (its Y is the axis)");
    slider(g, "Randomize Direction", () => sh.randomizeDirection, (v) => (sh.randomizeDirection = v), 0, 1, "0 the shape's direction … 1 any way");
  });
  const vo = def.velocityOverLifetime;
  module("Velocity over Lifetime", vo, "velocities added over the particle's life (Linear, Orbital, Radial) and the speed as a multiple of the start speed (Speed Modifier)", (g) => {
    const ALL = ["constant", "two", "curve", "twoCurves"];
    axes(g, "Linear", () => vo.linear, (v) => (vo.linear = v), ALL, "units a second, added to the particle's own");
    choice(g, "Space", [["local", "Local"], ["world", "World"]], () => vo.space ?? "local", (v) => { if (v === "world") vo.space = "world"; else delete vo.space; }, "the axes Linear and Orbital go by: the object's or the world's");
    axes(g, "Orbital", () => vo.orbital, (v) => (vo.orbital = v), ALL, "radians a second about the object's axis");
    // Unity's Offset: the orbit's centre, written in only when it is moved
    const off = vo.orbitalOffset ? vo.orbitalOffset : [0, 0, 0];
    label(g, "Offset", "the centre Orbital and Radial go about: units from the object, along its axes");
    dash("Offset", cell(g, ...off.map((x, i) => num(x, (y) => { off[i] = y; if (off.some((k) => k)) vo.orbitalOffset = off as [number, number, number]; else delete vo.orbitalOffset; changed(false); }))));
    minmax(g, "Radial", () => vo.radial ?? 0, (v) => (vo.radial = v), ALL, "units a second away from the object (negative: toward it)");
    minmax(g, "Speed Modifier", () => vo.speedModifier, (v) => (vo.speedModifier = v), LIFE);
  });
  const lv = def.limitVelocityOverLifetime;
  module("Limit Velocity over Lifetime", lv, "particles slowed toward a speed limit", (g) => {
    axesBox(g, "Separate Axes", () => lv.separate, (v) => { if (v) lv.separate = v; else { delete lv.separate; delete lv.space; } }, () => lv.speed, "a limit an axis");
    if (lv.separate) {
      axes(g, "Speed", () => lv.separate, (v) => (lv.separate = v), LIFE, "units per second, along that axis");
      choice(g, "Space", [["local", "Local"], ["world", "World"]], () => lv.space ?? "local", (v) => { if (v === "world") lv.space = "world"; else delete lv.space; }, "the axes the limits go by: the object's or the world's");
    } else minmax(g, "Speed", () => lv.speed, (v) => (lv.speed = v), LIFE, "units per second");
    slider(g, "Dampen", () => lv.dampen, (v) => (lv.dampen = v), 0, 1, "the share of the speed over the limit taken away a frame");
    number(g, "Drag", () => lv.drag, (v) => (lv.drag = Math.max(0, v)), "a deceleration, units a second² (× the size and the speed below)");
    check(g, "Multiply by Size", () => lv.dragBySize !== false, (v) => (lv.dragBySize = v), "the drag × the particle's cross-section: bigger ones slow more");
    check(g, "Multiply by Velocity", () => lv.dragByVelocity !== false, (v) => (lv.dragByVelocity = v), "the drag × the speed²: fast ones slow much more");
  });
  const iv = optional("inheritVelocity", INHERIT);
  module("Inherit Velocity", iv.o, "the object's own velocity given to its particles (World simulation space)", (g) => {
    choice(g, "Mode", [["initial", "Initial"], ["current", "Current"]], () => iv.o.mode, (v) => (iv.o.mode = v as "initial" | "current"), "Initial: once, at birth; Current: all along, as the object moves");
    minmax(g, "Multiplier", () => iv.o.multiplier, (v) => (iv.o.multiplier = v), ["constant", "two", "curve", "twoCurves"], "× the object's velocity");
  }, iv.attach);
  const fo = def.forceOverLifetime;
  module("Force over Lifetime", fo, "a constant push, units per second², world axes", (g) => { vec(g, "Force", fo.force, "x y z"); });
  const co = def.colorOverLifetime;
  module("Color over Lifetime", co, "the colour and alpha over the particle's life, times the start colour", (g) => {
    minmaxColor(g, "Color", () => co.color, (c) => (co.color = c), ["gradient", "twoGradients"]);
  });
  const speedRange = (g: HTMLElement, o: { range: [number, number] }) => vec(g, "Speed Range", o.range, "units a second: the lower speed is the curve's start, the upper its end");
  const cs = optional("colorBySpeed", COLOR_BY_SPEED);
  module("Color by Speed", cs.o, "the colour by the particle's speed, times its colour", (g) => {
    minmaxColor(g, "Color", () => cs.o.value, (c) => (cs.o.value = c), ["color", "two", "gradient", "twoGradients"]);
    speedRange(g, cs.o);
  }, cs.attach);
  const so = def.sizeOverLifetime;
  module("Size over Lifetime", so, "the size over the particle's life, a multiple of the start size", (g) => {
    axesBox(g, "Separate Axes", () => so.separate, (v) => { if (v) so.separate = v; else delete so.separate; }, () => so.size, "a curve an axis (a mesh particle takes all three; a billboard x and y)");
    if (so.separate) axes(g, "Size", () => so.separate, (v) => (so.separate = v), LIFE);
    else minmax(g, "Size", () => so.size, (v) => (so.size = v), LIFE);
  });
  const ss = optional("sizeBySpeed", SIZE_BY_SPEED);
  module("Size by Speed", ss.o, "the size by the particle's speed, a multiple of its size", (g) => {
    axesBox(g, "Separate Axes", () => ss.o.separate, (v) => { if (v) ss.o.separate = v; else delete ss.o.separate; }, () => ss.o.value, "a curve an axis (a billboard takes x and y)");
    if (ss.o.separate) axes(g, "Size", () => ss.o.separate, (v) => (ss.o.separate = v), ["constant", "two", "curve", "twoCurves"]);
    else minmax(g, "Size", () => ss.o.value, (v) => (ss.o.value = v), ["constant", "two", "curve", "twoCurves"]);
    speedRange(g, ss.o);
  }, ss.attach);
  const ro = def.rotationOverLifetime;
  module("Rotation over Lifetime", ro, "the turning speed over the particle's life", (g) => {
    const ALL = ["constant", "two", "curve", "twoCurves"];
    axesBox(g, "Separate Axes", () => ro.separate, (v) => { if (v) { ro.separate = [0, 0, structuredClone(ro.angularVelocity)]; } else delete ro.separate; }, () => ro.angularVelocity, "a turning speed an axis (a mesh particle takes all three; a billboard turns about z)");
    if (ro.separate) axes(g, "Angular Velocity", () => ro.separate, (v) => (ro.separate = v), ALL, "degrees per second");
    else minmax(g, "Angular Velocity", () => ro.angularVelocity, (v) => (ro.angularVelocity = v), ALL, "degrees per second");
  });
  const rs = optional("rotationBySpeed", ROTATION_BY_SPEED);
  module("Rotation by Speed", rs.o, "a turning speed by the particle's speed, added to its own", (g) => {
    axesBox(g, "Separate Axes", () => rs.o.separate, (v) => { if (v) rs.o.separate = [0, 0, structuredClone(rs.o.value)]; else delete rs.o.separate; }, () => rs.o.value, "a turning speed an axis (a mesh particle takes all three; a billboard turns about z)");
    if (rs.o.separate) axes(g, "Angular Velocity", () => rs.o.separate, (v) => (rs.o.separate = v), ["constant", "two", "curve", "twoCurves"], "degrees per second");
    else minmax(g, "Angular Velocity", () => rs.o.value, (v) => (rs.o.value = v), ["constant", "two", "curve", "twoCurves"], "degrees per second");
    speedRange(g, rs.o);
  }, rs.attach);
  // the modules older data has not: shown with Unity's defaults, written in when turned on
  function optional<K extends "noise" | "trails" | "subEmitters" | "collision" | "trigger" | "inheritVelocity" | "colorBySpeed" | "sizeBySpeed" | "rotationBySpeed">(k: K, d: NonNullable<ParticleDef[K]>) {
    const have = def[k];
    const o = (have ?? structuredClone(d)) as NonNullable<ParticleDef[K]>;
    return { o, attach: have ? undefined : () => { def[k] = o as ParticleDef[K]; } };
  }
  const nz = optional("noise", NOISE);
  module("Noise", nz.o, "a turbulence that moves each particle (a smooth random field)", (g) => {
    check(g, "Separate Axes", () => !!nz.o.strengthXYZ, (v) => { if (v) nz.o.strengthXYZ = [nz.o.strength, nz.o.strength, nz.o.strength]; else delete nz.o.strengthXYZ; rebuild(); }, "a strength an axis");
    if (nz.o.strengthXYZ) { const s3 = nz.o.strengthXYZ; label(g, "Strength", "units a second at most: x, y, z"); dash("Strength", cell(g, ...s3.map((x, i) => num(x, (y) => { s3[i] = Math.max(0, y); if (i === 0) nz.o.strength = s3[0]; changed(false); })))); }
    else number(g, "Strength", () => nz.o.strength, (v) => (nz.o.strength = Math.max(0, v)), "units a second at most");
    number(g, "Frequency", () => nz.o.frequency, (v) => (nz.o.frequency = Math.max(0.001, v)), "how close the swirls are: per unit");
    number(g, "Scroll Speed", () => nz.o.scrollSpeed, (v) => (nz.o.scrollSpeed = v), "how fast the field drifts, a second");
    number(g, "Rotation Amount", () => nz.o.rotationAmount ?? 0, (v) => { if (v) nz.o.rotationAmount = v; else delete nz.o.rotationAmount; }, "degrees a second the noise turns a particle at most");
    number(g, "Size Amount", () => nz.o.sizeAmount ?? 0, (v) => { if (v) nz.o.sizeAmount = Math.max(0, v); else delete nz.o.sizeAmount; }, "how much it sizes a particle: × 1 ± this at most");
  }, nz.attach);
  const co2 = optional("collision", COLLISION);
  module("Collision", co2.o, "particles meet planes or the ground and bounce off (Unity's Collision)", (g) => {
    const c = co2.o;
    choice(g, "Type", [["world", "World"], ["planes", "Planes"]], () => c.type, (v) => { c.type = v as "world" | "planes"; }, "World: the ground (y = 0), and the scene's colliders with Scene Colliders on; Planes: the planes of the nodes picked below (through each, facing its up)", true);
    // World: the scene's colliders too (Unity's; the data from before kept the ground only)
    if (c.type === "world") check(g, "Scene Colliders", () => !!c.sceneColliders, (v) => { if (v) c.sceneColliders = true; else delete c.sceneColliders; }, "the scene's colliders too (the zones that are not triggers, on the layers below); off: the ground only");
    if (c.type === "planes") {
      const list = el("div", "grid-column:1 / -1;display:flex;flex-direction:column;gap:3px;min-width:0"), all = h.nodes ?? [];
      (c.planes ?? []).forEach((q, i) => {
        const row = el("div", "display:grid;grid-template-columns:1fr 22px;gap:3px");
        const pick = el("select", "font:inherit;color:inherit;background:#2c333a;border:1px solid #3d464f;border-radius:4px;min-width:0") as HTMLSelectElement;
        for (const k of new Set([...all, q])) pick.append(new Option(k + (all.includes(k) ? "" : " (missing)"), k));
        pick.value = q; pick.onchange = () => { c.planes![i] = pick.value; changed(false); };
        const del = el("button", "padding:0", "×"); del.title = "remove this plane"; del.onclick = () => { c.planes!.splice(i, 1); if (!c.planes!.length) delete c.planes; changed(false); rebuild(); };
        row.append(pick, del); list.append(row);
      });
      if (!c.planes?.length) list.append(el("span", "color:#8a96a3;font-size:11px", "No plane: nothing to hit. Add a node (its up is the plane's normal), then pick it here."));
      if (all.length) { const add = el("button", "align-self:flex-start", "+ Plane"); add.onclick = () => { co2.attach?.(); (c.planes ??= []).push(all[0]); changed(false); rebuild(); }; list.append(add); }
      g.append(list);
    }
    minmax(g, "Dampen", () => c.dampen, (v) => (c.dampen = v), ["constant", "two", "curve", "twoCurves"], "the share of its speed lost a hit (0..1)");
    minmax(g, "Bounce", () => c.bounce, (v) => (c.bounce = v), ["constant", "two", "curve", "twoCurves"], "the share of its speed into the plane turned back (0: it slides, 1: a full bounce)");
    minmax(g, "Lifetime Loss", () => c.lifetimeLoss, (v) => (c.lifetimeLoss = v), ["constant", "two", "curve", "twoCurves"], "the share of its lifetime lost a hit (0..1)");
    number(g, "Min Kill Speed", () => c.minKillSpeed, (v) => (c.minKillSpeed = Math.max(0, v)), "killed when slower than this after a hit (units a second)");
    number(g, "Max Kill Speed", () => c.maxKillSpeed, (v) => (c.maxKillSpeed = Math.max(0, v)), "killed when faster than this after a hit (units a second)");
    number(g, "Radius Scale", () => c.radiusScale, (v) => (c.radiusScale = Math.max(0, v)), "its round for hits: × half its size");
  }, co2.attach);
  const tg = optional("trigger", TRIGGER);
  module("Triggers", tg.o, "what happens to particles inside or outside colliders, or as they enter or leave them (Unity's Trigger module)", (g) => {
    const t = tg.o;
    // Unity's Colliders list: an object with a collider a row, picked from those in the scene (as Collision's Planes)
    const list = el("div", "grid-column:1 / -1;display:flex;flex-direction:column;gap:3px;min-width:0"), all = h.colliders ?? [];
    list.append(el("span", "color:#9aa5b0", "Colliders"));
    t.colliders.forEach((q, i) => {
      const row = el("div", "display:grid;grid-template-columns:1fr 22px;gap:3px");
      const pick = el("select", "font:inherit;color:inherit;background:#2c333a;border:1px solid #3d464f;border-radius:4px;min-width:0") as HTMLSelectElement;
      for (const k of new Set([...all, q])) pick.append(new Option(k + (all.includes(k) ? "" : " (no collider)"), k));
      pick.value = q; pick.onchange = () => { t.colliders[i] = pick.value; changed(false); };
      const del = el("button", "padding:0", "×"); del.title = "remove this collider"; del.onclick = () => { t.colliders.splice(i, 1); changed(false); rebuild(); };
      row.append(pick, del); list.append(row);
    });
    if (!t.colliders.length) list.append(el("span", "color:#8a96a3;font-size:11px", all.length ? "No collider: nothing to be inside. Add one below." : "No object in the scene has a collider: add one (Add Component › Box Collider), then pick it here."));
    if (all.length) { const add = el("button", "align-self:flex-start", "+ Collider"); add.onclick = () => { tg.attach?.(); t.colliders.push(all.find((x) => !t.colliders.includes(x)) ?? all[0]); changed(false); rebuild(); }; list.append(add); }
    g.append(list);
    const ACT: [string, string][] = [["ignore", "Ignore"], ["kill", "Kill"], ["callback", "Callback"]];
    for (const [k, l, h] of [["inside", "Inside", "while a particle is inside one"], ["outside", "Outside", "while it is outside them all"], ["enter", "Enter", "the step it goes in"], ["exit", "Exit", "the step it comes out"]] as const)
      choice(g, l, ACT, () => t[k] ?? "ignore", (v) => { if (v === "ignore") delete t[k]; else t[k] = v as "kill" | "callback"; }, `${h}: Kill takes the particle away; Callback sets off the Trigger sub emitters (and the game's onTrigger)`);
    number(g, "Radius Scale", () => t.radiusScale ?? 1, (v) => { const k = Math.max(0, v); if (k !== 1) t.radiusScale = k; else delete t.radiusScale; }, "a particle is this × half its size round");
  }, tg.attach);
  const se = optional("subEmitters", SUBS);
  module("Sub Emitters", se.o, "FX objects under this one that emit where its particles are born, hit something or die (they emit only so)", (g) => {
    const kids = h.children ?? [];
    const list = el("div", "grid-column:1 / -1;display:flex;flex-direction:column;gap:3px;min-width:0");
    if (!kids.length) list.append(el("span", "color:#8a96a3;font-size:11px", "No FX object under this one: add one (+ FX with this selected), then pick it here."));
    se.o.emitters.forEach((e, i) => {
      const row = el("div", "display:grid;grid-template-columns:70px 1fr 22px;gap:3px");
      const type = el("select", "font:inherit;color:inherit;background:#2c333a;border:1px solid #3d464f;border-radius:4px;min-width:0") as HTMLSelectElement;
      for (const [v, l] of [["birth", "Birth"], ["collision", "Collision"], ["death", "Death"], ["trigger", "Trigger"], ["manual", "Manual"]]) type.append(new Option(l, v));
      type.value = e.type; type.onchange = () => { e.type = type.value as typeof e.type; if (e.type !== "birth") delete e.ownDuration; changed(false); rebuild(); };
      type.title = "Birth: where each particle starts (its bursts) and along its life (its Rate over Time); Collision: where it hits something (its bursts; Collision on); Death: where it dies (its bursts); Trigger: where a particle sets off the Trigger module's Callback; Manual: when the game's code asks (effects.triggerSubEmitter)";
      const what = el("select", "font:inherit;color:inherit;background:#2c333a;border:1px solid #3d464f;border-radius:4px;min-width:0") as HTMLSelectElement;
      for (const k of new Set([...kids, e.path])) what.append(new Option(k + (kids.includes(k) ? "" : " (missing)"), k));
      what.value = e.path; what.onchange = () => { e.path = what.value; changed(false); };
      const del = el("button", "padding:0", "×"); del.title = "remove this sub emitter"; del.onclick = () => { se.o.emitters.splice(i, 1); changed(false); rebuild(); };
      row.append(type, what, del); list.append(row);
      // Unity's Inherit: what its particles take from the parent's (colour ×, size ×, rotation +)
      const inh = el("div", "display:flex;gap:8px;align-items:center;padding-left:4px;color:#8a96a3;font-size:11px", "Inherit");
      inh.title = "what this sub emitter's particles take from the particle that set them off: its colour (×), size (×), rotation (+), lifetime (their start lifetime × its remaining seconds)";
      for (const [k, l] of [["color", "Color"], ["size", "Size"], ["rotation", "Rotation"], ["lifetime", "Lifetime"], ["duration", "Duration"]] as const) {
        const box = el("input", "width:auto;margin:0") as HTMLInputElement; box.type = "checkbox"; box.checked = !!e.inherit?.includes(k);
        box.onchange = () => { const s = new Set(e.inherit ?? []); if (box.checked) s.add(k); else s.delete(k);
          const out = (["color", "size", "rotation", "lifetime", "duration"] as const).filter((x) => s.has(x)); if (out.length) e.inherit = out; else delete e.inherit; changed(false); };
        const lab = el("label", "display:flex;gap:3px;align-items:center;color:#c9d1d9"); lab.append(box, l); inh.append(lab);
      }
      list.append(inh);
      // Emit Probability, and a Birth one's own Duration (Unity's, when its system does not loop)
      const more = el("div", "display:flex;gap:8px;align-items:center;padding-left:4px;color:#8a96a3;font-size:11px");
      const prob = el("input", "width:52px") as HTMLInputElement; prob.type = "number"; prob.min = "0"; prob.max = "1"; prob.step = "0.05"; prob.value = String(e.probability ?? 1);
      prob.title = "the chance each start emits (Unity's Emit Probability)"; prob.onchange = () => { const v = Math.min(1, Math.max(0, Number(prob.value) || 0)); if (v < 1) e.probability = v; else delete e.probability; changed(false); };
      more.append("Probability", prob);
      if (e.type === "birth") {
        const own = el("input", "width:auto;margin:0") as HTMLInputElement; own.type = "checkbox"; own.checked = !!e.ownDuration;
        own.onchange = () => { if (own.checked) e.ownDuration = true; else delete e.ownDuration; changed(false); };
        const lab = el("label", "display:flex;gap:3px;align-items:center;color:#c9d1d9"); lab.title = "it emits only for its own Duration from each parent's birth (off, or Inherit Duration: along the parent's whole life)"; lab.append(own, "Own Duration"); more.append(lab);
      }
      list.append(more);
    });
    if (kids.length) { const add = el("button", "align-self:flex-start", "+ Sub Emitter"); add.onclick = () => { se.attach?.(); se.o.emitters.push({ type: "death", path: kids[0] }); changed(false); rebuild(); }; list.append(add); }
    g.append(list);
  }, se.attach);
  const ts = def.textureSheetAnimation;
  module("Texture Sheet Animation", ts, "the texture as a grid of frames", (g) => {
    vec(g, "Tiles", ts.tiles, "columns, rows");
    choice(g, "Animation", [["wholeSheet", "Whole Sheet"], ["randomFrame", "Random Frame"]], () => ts.animation, (v) => (ts.animation = v as "wholeSheet" | "randomFrame"), "Whole Sheet: played over the life; Random Frame: one frame each", true);
    if (ts.animation === "wholeSheet") number(g, "Cycles", () => ts.cycles, (v) => (ts.cycles = Math.max(1, Math.round(v))), "times over the life");
  });
  const tr = optional("trails", TRAILS);
  module("Trails", tr.o, "a ribbon behind the particles, through the points they passed", (g) => {
    choice(g, "Mode", [["particle", "Particles"], ["ribbon", "Ribbon"]], () => tr.o.mode ?? "particle", (v) => { if (v === "ribbon") tr.o.mode = "ribbon"; else { delete tr.o.mode; delete tr.o.ribbonCount; delete tr.o.attachRibbonsToTransform; delete tr.o.splitSubEmitterRibbons; } }, "Particles: a trail behind each; Ribbon: the live particles joined, newest first", true);
    if (tr.o.mode === "ribbon") {
      number(g, "Ribbon Count", () => tr.o.ribbonCount ?? 1, (v) => { const k = Math.max(1, Math.round(v)); if (k > 1) tr.o.ribbonCount = k; else delete tr.o.ribbonCount; }, "how many ribbons the particles are shared out into (round them as they are born)");
      check(g, "Attach Ribbons to Transform", () => !!tr.o.attachRibbonsToTransform, (v) => { if (v) tr.o.attachRibbonsToTransform = true; else delete tr.o.attachRibbonsToTransform; }, "each ribbon starts at the object itself");
      check(g, "Split Sub Emitter Ribbons", () => !!tr.o.splitSubEmitterRibbons, (v) => { if (v) tr.o.splitSubEmitterRibbons = true; else delete tr.o.splitSubEmitterRibbons; }, "as a sub emitter: the particles from one parent particle a ribbon of their own");
    } else {
    slider(g, "Ratio", () => tr.o.ratio, (v) => (tr.o.ratio = v), 0, 1, "the share of the particles with a trail");
    slider(g, "Lifetime", () => tr.o.lifetime, (v) => (tr.o.lifetime = v), 0, 1, "how long the trail is: × the particle's life");
    number(g, "Minimum Vertex Distance", () => tr.o.minVertexDistance, (v) => (tr.o.minVertexDistance = Math.max(0.01, v)), "units between the trail's points");
    }
    choice(g, "Texture Mode", [["stretch", "Stretch"], ["tile", "Tile"], ["distribute", "Distribute per Segment"], ["repeat", "Repeat per Segment"]], () => tr.o.textureMode ?? "stretch", (v) => { if (v === "stretch") delete tr.o.textureMode; else tr.o.textureMode = v as NonNullable<typeof tr.o.textureMode>; }, "how the trail material's texture runs along it: once over its length, once a unit, once over its points evenly, once a point");
    check(g, "Size affects Width", () => tr.o.sizeAffectsWidth !== false, (v) => { if (v) delete tr.o.sizeAffectsWidth; else tr.o.sizeAffectsWidth = false; }, "the width × the particle's size; off: Width over Trail in units");
    if (tr.o.mode !== "ribbon") check(g, "Size affects Lifetime", () => !!tr.o.sizeAffectsLifetime, (v) => { if (v) tr.o.sizeAffectsLifetime = true; else delete tr.o.sizeAffectsLifetime; }, "the trail's lifetime × the particle's size");
    check(g, "Inherit Particle Color", () => tr.o.inheritParticleColor, (v) => (tr.o.inheritParticleColor = v), "the particle's colour; off: white");
    minmaxColor(g, "Color over Lifetime", () => (tr.o.colorOverLifetime ??= [1, 1, 1, 1]), (c) => (tr.o.colorOverLifetime = c), ["color", "two", "gradient", "twoGradients"], "the whole trail's colour over the particle's life");
    minmax(g, "Width over Trail", () => tr.o.widthOverTrail, (v) => (tr.o.widthOverTrail = v), ["constant", "two", "curve", "twoCurves"], "× the particle's size; a curve: along the trail, from the particle (0) to the tail (1)");
    minmaxColor(g, "Color over Trail", () => (tr.o.colorOverTrail ??= [1, 1, 1, 1]), (c) => (tr.o.colorOverTrail = c), ["color", "two", "gradient", "twoGradients"], "along the trail, from the particle (0) to the tail (1)");
    if (h.textures) {
      label(g, "Trail Texture", "the trail material's texture (Unity's Renderer's second material); none: untextured");
      const proxy = {} as Record<string, unknown>;
      Object.defineProperty(proxy, "tex", { get: () => tr.o.texture ?? "", set: (v: string) => { if (v) tr.o.texture = v; else delete tr.o.texture; }, configurable: true, enumerable: true });
      g.append(textureSlot(proxy, "tex", { ...h.textures, "Default-Particle": defaultDotUrl(), "Default-White": WHITE_URL }, changed));
    }
    choice(g, "Trail Blend", [["alpha", "Alpha Blended"], ["additive", "Additive"], ["multiply", "Multiply"]], () => tr.o.blend ?? def.renderer.blend, (v) => (tr.o.blend = v as NonNullable<typeof tr.o.blend>), "the trail material's blend");
    minmaxColor(g, "Trail Tint", () => (tr.o.tint ??= [1, 1, 1, 1]), (c) => (tr.o.tint = c as RGBA), ["color"], "the trail material's colour, × the trail's");
  }, tr.attach);
  const rd = def.renderer;
  module("Renderer", null, "how particles are drawn", (g) => {
    // turned to Stretched: Unity's Length Scale 2 and Speed Scale 0 written in (older data without them keeps its look: 1, 0)
    choice(g, "Render Mode", [["billboard", "Billboard"], ["stretched", "Stretched Billboard"], ["horizontal", "Horizontal Billboard"], ["vertical", "Vertical Billboard"], ["mesh", "Mesh"]], () => rd.renderMode, (v) => { rd.renderMode = v as ParticleDef["renderer"]["renderMode"]; if (v === "stretched" && rd.lengthScale === undefined && rd.speedScale === undefined) { rd.lengthScale = 2; rd.speedScale = 0; } }, "Stretched: along the velocity (its length by the speed); Horizontal: flat, facing up; Vertical: upright, facing the camera; Mesh: a copy of a mesh of the scene each", true);
    if (rd.renderMode === "billboard" || rd.renderMode === "mesh")
      choice(g, "Render Alignment", [["view", "View"], ["world", "World"], ["local", "Local"], ...(rd.renderMode === "billboard" || rd.renderMode === "mesh" ? [["velocity", "Velocity"]] as [string, string][] : [])], () => rd.alignment ?? "view", (v) => { if (v === "view") delete rd.alignment; else rd.alignment = v as "world" | "local" | "velocity"; }, "View: facing the camera; World: in the world's axes; Local: in this object's own, turned with it; Velocity: a billboard turned along its velocity");
    if (rd.renderMode === "billboard")
      number(g, "Max Particle Size", () => rd.maxSize ?? 0, (v) => { if (v > 0) rd.maxSize = v; else delete rd.maxSize; }, "no wider than this share of the screen's width (Unity's default 0.5); 0: no limit");
    if (rd.renderMode === "stretched") {
      number(g, "Speed Scale", () => rd.speedScale ?? 0, (v) => (rd.speedScale = Math.max(0, v)), "the length added by the speed: × units a second (0: speed does not lengthen it)");
      number(g, "Length Scale", () => rd.lengthScale ?? 1, (v) => (rd.lengthScale = Math.max(0, v)), "the length against the width (1: square; Unity's default 2)");
      number(g, "Camera Scale", () => rd.cameraScale ?? 0, (v) => { if (v) rd.cameraScale = v; else delete rd.cameraScale; }, "the length added by the camera's speed: × units a second");
    }
    if (rd.renderMode === "mesh") {
      label(g, "Mesh", "a mesh of the scene, by its name: each particle a copy of it, sized and turned as the particle (none found: billboards)");
      const i = el("input") as HTMLInputElement; i.value = rd.mesh ?? ""; i.placeholder = "a mesh's name";
      const dl = el("datalist"); dl.id = `pk-meshes-${Math.random().toString(36).slice(2)}`; for (const n of h.meshes ?? []) dl.append(new Option(n, n));
      i.setAttribute("list", dl.id);
      i.onchange = () => { const v = i.value.trim(); if (v) rd.mesh = v; else delete rd.mesh; changed(false); };
      cell(g, i, dl);
    }
    if (h.textures) {
      label(g, "Texture");
      const proxy = {} as Record<string, unknown>;
      Object.defineProperty(proxy, "tex", { get: () => rd.texture, set: (v: string) => { rd.texture = v; }, configurable: true, enumerable: true });
      g.append(textureSlot(proxy, "tex", { ...h.textures, "Default-Particle": defaultDotUrl(), "Default-White": WHITE_URL }, changed));
    }
    choice(g, "Blend", [["alpha", "Alpha Blended"], ["additive", "Additive"], ["multiply", "Multiply"]], () => rd.blend, (v) => (rd.blend = v as ParticleDef["renderer"]["blend"]));
    // Unity's Soft Particles (URP's particle material: the toggle, then its Near and Far fade distances)
    if (rd.renderMode !== "mesh" && rd.renderMode !== "horizontal") {
      check(g, "Soft Particles", () => !!rd.soft, (v) => { if (v) rd.soft = { near: 0, far: 1 }; else delete rd.soft; rebuild(); },
        "fades out where it nears the scene behind it (the floor, a wall), no straight cut; the depth is drawn only while one plays (Unity needs URP's Depth Texture on); Billboards only (not World or Local Render Alignment)");
      if (rd.soft) {
        const sf = rd.soft;
        number(g, "Near", () => sf.near, (v) => (sf.near = Math.max(0, v)), "units in front of the scene: nearer than this, unseen");
        number(g, "Far", () => sf.far, (v) => (sf.far = Math.max(sf.near + 0.01, v)), "units in front of the scene: from here on, whole");
      }
    }
    number(g, "Sorting Fudge", () => rd.fudge ?? 0, (v) => { if (v) rd.fudge = v; else delete rd.fudge; }, "added to its distance when the effects' particles are put in order: lower draws later, on top");
    // Unity's Sorting Layer and Order in Layer: set, the particles are put in order among the sprites too (fx/particles.ts)
    const layers = h.sortingLayers?.length ? h.sortingLayers : ["Default"];
    choice(g, "Sorting Layer", [...(rd.sortingLayer && !layers.includes(rd.sortingLayer) ? [[rd.sortingLayer, `${rd.sortingLayer} (not in the list)`]] as [string, string][] : []), ...layers.map((n): [string, string] => [n, n])],
      () => rd.sortingLayer ?? "Default", (v) => { if (v === "Default") delete rd.sortingLayer; else rd.sortingLayer = v; },
      "a later layer draws on top of an earlier one, the sprites' layers too (the Sprite Renderer's Sorting Layer › Edit Sorting Layers… changes the list)");
    number(g, "Order in Layer", () => rd.order ?? 0, (v) => { if (v) rd.order = Math.round(v); else delete rd.order; }, "within its Sorting Layer, higher draws later, on top of the other effects' particles and the sprites (before the distance); set, the particles are put in order among the sprites");
  });
}
