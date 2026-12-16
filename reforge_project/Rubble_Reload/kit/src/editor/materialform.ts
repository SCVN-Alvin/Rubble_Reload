// Kit. The Material tab's form, laid out like Unity's material inspector (TCP2 Hybrid and the Standard shader): the
// definition's keys in sections (Base, Ramp Shading, Specular, Normal Mapping, Outline, Surface, Transparency, Color
// Grade), readable names, a slider for the numbers that have a range. The data keeps its own keys (materials.json does not
// change shape); a key the layout does not know is shown under Other, so no value is ever hidden. Dev only (src/editor).
import { buildFields, fieldRow, sectionHead, sliderRow, type FieldOptions } from "./fields";

type Obj = Record<string, unknown>;
/** one row: a key path in the definition, its label, and for a slider its range */
type Row = [path: string, label: string, min?: number, max?: number];

const SECTIONS: [string, Row[]][] = [
  ["Base", [["color", "Color"], ["tex", "Texture"], ["st", "Tiling"], ["highlightColor", "Highlight Color"], ["shadowColor", "Shadow Color"], ["emissive", "Emission"]]],
  ["Ramp Shading", [["ramp.threshold", "Threshold", 0, 1], ["ramp.smoothing", "Smoothing", 0, 1]]],
  ["Specular", [["specular.color", "Color"], ["specular.stylized", "Type"], ["specular.size", "Size", 0, 1], ["specular.smoothness", "Smoothness", 0, 1], ["specular.roughness", "Roughness", 0, 1]]],
  ["Normal Mapping", [["bump.tex", "Normal Map"], ["bump.scale", "Scale", 0, 2]]],
  ["Outline", [["outline.on", "Outline"], ["outline.screen", "Style"], ["outline.outer", "Outer Edge Only"], ["outline.color", "Color"], ["outline.width", "Width", 0, 5], ["outline.skipUv", "Skip UV"]]],
  ["Surface", [["metallic", "Metallic", 0, 1], ["glossiness", "Smoothness", 0, 1]]],
  ["Reflections", [["reflection", "Reflection Probes", 0, 1]]],
  ["Transparency", [["blend", "Rendering Mode"], ["face", "Render Face"], ["alpha", "Alpha", 0, 1], ["cutoff", "Alpha Cutoff", 0, 1], ["zwrite", "Depth Write"], ["queue", "Render Queue"]]],
  ["Wind", [["wind.on", "Sways in Wind"], ["wind.height", "Plant Height", 0.05, 5], ["wind.root", "Root", -3, 3], ["wind.hold", "Hold Still", 0, 0.9], ["wind.amount", "Amount", 0, 3]]],
  ["Color Grade", [["grade.exposure", "Exposure", 0, 3], ["grade.saturation", "Saturation", -100, 100], ["grade.environment", "Environment", 0, 2]]],
  ["Tone", [["tone", "Tone Group"]]],
];
/** the toon shader's colours always show on a toon material: a definition without them renders with the kit's defaults
 * (scene/toon.ts), so the row shows those, and the key is written only when it is edited (an untouched form saves nothing) */
const TOON_DEFAULTS: Record<string, number[]> = { highlightColor: [1, 1, 1], shadowColor: [0.3, 0.3, 0.3] };
const isToon = (def: Obj) => def.kind === "toon" || def.kind === "toon-outline";

/** TCP2's specular has two types, each with its own settings (scene/toon.ts): Stylized (a soft disc: Size, Smoothness) or
 * GGX (Roughness). Only the current type's rows show, as in Unity; the other type's values stay in the data untouched */
const stylized = (def: Obj) => (def.specular as Obj | undefined)?.stylized === true;
/** a toon material's Rendering Mode, as TCP2 has it: Opaque (no `blend`), Fade (`fade`: all of it fades with the alpha) or
 * Transparent (`alpha`: the specular stays over the alpha); Alpha and Depth Write only mean something when it blends */
const MODES: [string, string | null][] = [["Opaque", null], ["Fade", "fade"], ["Transparent", "alpha"]];
const blends = (def: Obj) => def.blend === "alpha" || def.blend === "fade";
const WHEN: Record<string, (def: Obj) => boolean> = {
  "specular.size": stylized, "specular.smoothness": stylized, "specular.roughness": (def) => !stylized(def),
  "alpha": (def) => !isToon(def) || blends(def), "zwrite": (def) => !isToon(def) || blends(def),
  "outline.color": (def) => def.kind === "toon-outline", "outline.width": (def) => def.kind === "toon-outline",
};
/** TCP2's Outline on a toon material: on = the "(Outline)" shader (kind toon-outline) with its `outline` width and colour; off =
 * plain toon. Turning it off keeps the values (turning it on again brings them back); the first time it starts at TCP2's
 * defaults, width 1 and black */
const OUTLINE_DEFAULT = { width: 1, color: [0, 0, 0], outer: true };
/** Outer Edge Only (scene/world.ts): the outline at the silhouette alone, no lines over the object itself; a new outline
 * starts with it on, an outline already in the data keeps TCP2's look until it is ticked; off removes the key */
/** the outline's Style: Hull (TCP2's, an inverted copy of the mesh; no `screen`) or Screen (scene/screenoutline.ts: an even
 * line at the silhouette, one full-screen pass for the whole game, one colour and width for all such materials) */
function styleRow(container: HTMLElement, def: Obj, changed: (live: boolean) => void, rerender: () => void) {
  const l = document.createElement("span"); l.textContent = "Style"; l.title = "outline.screen: Hull = TCP2's (width follows the mesh, lines where it shows over the object unless Outer Edge Only); Screen = an even line round the silhouette (one full-screen pass for the game; one colour and width for every Screen outline)";
  const sel = document.createElement("select");
  sel.style.cssText = "width:100%;font:inherit;color:inherit;background:#12161a;border:1px solid #3d464f;border-radius:3px;padding:2px";
  sel.append(new Option("Hull (TCP2)", ""), new Option("Screen (even line)", "screen"));
  sel.value = (def.outline as Obj | undefined)?.screen === true ? "screen" : "";
  sel.onchange = () => { const o = (def.outline ??= structuredClone(OUTLINE_DEFAULT)) as Obj; if (sel.value) o.screen = true; else delete o.screen; changed(false); rerender(); };
  container.append(l, sel);
}
/** a Screen outline's Skip UV: the parts of the mesh inside this box of its texture coordinates (u0 v0 u1 v1, the glb's own
 * UV) get no line (thin strands a line would thicken: whiskers); empty: none (found 2026-12-11) */
function skipUvRow(container: HTMLElement, def: Obj, changed: (live: boolean) => void) {
  const l = document.createElement("span"); l.textContent = "Skip UV"; l.title = "outline.skipUv: the parts inside this UV box (u0 v0 u1 v1, the mesh's own texture coordinates) are drawn with no line, as whiskers; empty: none";
  const inp = document.createElement("input"); inp.type = "text"; inp.dataset.field = "outline.skipUv"; inp.placeholder = "u0 v0 u1 v1";
  const cur = (def.outline as Obj | undefined)?.skipUv;
  inp.value = Array.isArray(cur) ? (cur as number[]).join(" ") : "";
  inp.onchange = () => {
    const o = (def.outline ??= structuredClone(OUTLINE_DEFAULT)) as Obj;
    const v = inp.value.split(/[\s,]+/).filter(Boolean).map(Number);
    if (!inp.value.trim()) delete o.skipUv;
    else if (v.length === 4 && v.every((x) => Number.isFinite(x))) o.skipUv = [Math.min(v[0], v[2]), Math.min(v[1], v[3]), Math.max(v[0], v[2]), Math.max(v[1], v[3])];
    else { inp.value = Array.isArray(o.skipUv) ? (o.skipUv as number[]).join(" ") : ""; return; }
    changed(false);
  };
  container.append(l, inp);
}
function outerToggle(container: HTMLElement, def: Obj, changed: (live: boolean) => void) {
  const l = document.createElement("span"); l.textContent = "Outer Edge Only"; l.title = "outline.outer: only the object's outer edge, no lines inside it (off: TCP2's outline, which also draws at seams and recesses)";
  const box = document.createElement("input"); box.type = "checkbox"; box.style.width = "auto"; box.style.justifySelf = "start";
  const ol = def.outline as Obj | undefined;
  box.checked = ol?.outer === true;
  box.onchange = () => { const o = (def.outline ??= structuredClone(OUTLINE_DEFAULT)) as Obj; if (box.checked) o.outer = true; else delete o.outer; changed(false); };
  container.append(l, box);
}
function outlineToggle(container: HTMLElement, def: Obj, changed: (live: boolean) => void, rerender: () => void) {
  const l = document.createElement("span"); l.textContent = "Outline"; l.title = "kind: toon-outline (on) / toon (off)";
  const box = document.createElement("input"); box.type = "checkbox"; box.style.width = "auto"; box.style.justifySelf = "start";
  box.checked = def.kind === "toon-outline";
  box.onchange = () => {
    def.kind = box.checked ? "toon-outline" : "toon";
    if (box.checked && !def.outline) def.outline = structuredClone(OUTLINE_DEFAULT);
    changed(false); rerender();
  };
  container.append(l, box);
}
/** the values a blending toon material renders with when the keys are not set (scene/materials.ts) */
const BLEND_DEFAULTS: Record<string, unknown> = { alpha: 1, zwrite: false };

/** Wind (scene/wind.ts): a toon or sprite material sways in the scene's wind (Lighting tab) when it has `wind`. On, it
 * starts at a 1 m plant rooted at its origin, all of it free, at the scene's strength; off removes the key (the values come
 * back if it is ticked again while the page is open). Root, Hold Still and Amount show their defaults until edited */
const swaysKind = (def: Obj) => isToon(def) || def.kind === "sprite";
const WIND_START = { height: 1 };
const WIND_ROW_DEFAULTS: Record<string, number> = { "wind.root": 0, "wind.hold": 0, "wind.amount": 1 };
const WIND_HINTS: Record<string, string> = {
  "wind.height": "wind.height: the plant's height in the mesh's own units (the bend is full there and above)",
  "wind.root": "wind.root: the mesh's own y of the plant's foot (0 when its origin is at the foot; a quad centred on its origin: minus half its height)",
  "wind.hold": "wind.hold: the share of the height, from the root, that stays still (0 the bend starts at the root; 0.3 the lowest third does not move)",
  "wind.amount": "wind.amount: this material's share of the scene's wind (0.5 a stiffer plant, 2 a looser one; the wind itself is in the Lighting tab)",
};
const keptWind = new WeakMap<Obj, unknown>();
function windToggle(container: HTMLElement, def: Obj, changed: (live: boolean) => void, rerender: () => void) {
  const l = document.createElement("span"); l.textContent = "Sways in Wind"; l.title = "wind: the material bends in the scene's wind (Lighting tab › Wind), the top most, the root still";
  const box = document.createElement("input"); box.type = "checkbox"; box.style.width = "auto"; box.style.justifySelf = "start";
  box.checked = !!def.wind;
  box.onchange = () => {
    if (box.checked) def.wind = keptWind.get(def) ?? structuredClone(WIND_START);
    else { keptWind.set(def, def.wind); delete def.wind; }
    changed(false); rerender();
  };
  container.append(l, box);
}

/** World Grid (scene/grid.ts): lines every Cell Size in world space on a toon material (a gray-box floor; a standard one,
 * Babylon's PBR, does not take the plugin). On, it starts at 1 u cells; off removes the key (kept while the page is open,
 * as Wind). The rows show the shader's defaults until edited. Not in the Material tab's form: a block of its own in the
 * Inspector, shown when a floor is selected (Tyler, 2026-11-30: "tách nó ra 1 phần riêng, khi click vào floor của world
 * mới hiện"); the key stays the material's (every mesh drawn with it gets the grid) */
export const gridKind = (def: Obj) => isToon(def);
const GRID_ROWS: Row[] = [["grid.size", "Cell Size", 0.1, 10], ["grid.width", "Line Width", 0, 0.3], ["grid.shade", "Line Shade", 0, 1], ["grid.major", "Major Line Every", 0, 20]];
const GRID_START = { size: 1 };
const GRID_ROW_DEFAULTS: Record<string, number> = { "grid.size": 1, "grid.width": 0.02, "grid.shade": 0.8, "grid.major": 0 };
const GRID_HINTS: Record<string, string> = {
  "grid.size": "grid.size: a cell's side in world units (1: a metre)",
  "grid.width": "grid.width: a line's width in world units (kept a pixel wide at least)",
  "grid.shade": "grid.shade: the colour under a line, as a share of the surface's (1: no line, 0: black)",
  "grid.major": "grid.major: every n-th line twice as wide (0: none; 5: a stronger line every 5 cells)",
};
const keptGrid = new WeakMap<Obj, unknown>();
function gridToggle(container: HTMLElement, def: Obj, changed: (live: boolean) => void, rerender: () => void) {
  const l = document.createElement("span"); l.textContent = "Show Grid"; l.title = "grid: lines every Cell Size in world space (a gray-box floor), whatever the mesh's UVs";
  const box = document.createElement("input"); box.type = "checkbox"; box.style.width = "auto"; box.style.justifySelf = "start";
  box.checked = !!def.grid;
  box.onchange = () => {
    if (box.checked) def.grid = keptGrid.get(def) ?? structuredClone(GRID_START);
    else { keptGrid.set(def, def.grid); delete def.grid; }
    changed(false); rerender();
  };
  container.append(l, box);
}

/** the World Grid block's rows (the Inspector's, for a floor's material): the toggle, then its four sliders while on */
export function buildGridForm(container: HTMLElement, def: Obj, changed: (live: boolean) => void) {
  container.textContent = "";
  const rerender = () => buildGridForm(container, def, changed);
  gridToggle(container, def, changed, rerender);
  const g = def.grid as Obj | undefined;
  if (!g || typeof g !== "object") return;
  for (const [p, label, min, max] of GRID_ROWS) {
    const k = p.slice(5);
    const holder: Obj = g[k] === undefined ? { [k]: GRID_ROW_DEFAULTS[p] ?? 0 } : g;
    sliderRow(container, holder, k, label, min ?? 0, max ?? 1, (live) => { g[k] = holder[k]; changed(live); }, GRID_HINTS[p] ?? p);
  }
}

/** a toon or standard material's Render Face: Front (no `face`), Back, Both */
const FACES: [string, string | null][] = [["Front", null], ["Back", "back"], ["Both", "both"]];

/** a choice over one key of the definition: the first option removes the key (the default), the others set it */
function choiceRow(container: HTMLElement, def: Obj, key: string, label: string, options: [string, string | null][], changed: (live: boolean) => void, rerender?: () => void) {
  const l = document.createElement("span"); l.textContent = label; l.title = key;
  const sel = document.createElement("select");
  sel.style.cssText = "width:100%;font:inherit;color:inherit;background:#12161a;border:1px solid #3d464f;border-radius:3px;padding:2px";
  for (const [text, v] of options) sel.append(new Option(text, v ?? ""));
  sel.value = (def[key] as string | undefined) ?? "";
  sel.onchange = () => { if (sel.value) def[key] = sel.value; else delete def[key]; changed(false); rerender?.(); };
  container.append(l, sel);
}

function renderMode(container: HTMLElement, def: Obj, changed: (live: boolean) => void, rerender: () => void) {
  const l = document.createElement("span"); l.textContent = "Rendering Mode"; l.title = "blend";
  const sel = document.createElement("select");
  sel.style.cssText = "width:100%;font:inherit;color:inherit;background:#12161a;border:1px solid #3d464f;border-radius:3px;padding:2px";
  for (const [label, v] of MODES) sel.append(new Option(label, v ?? ""));
  sel.value = (def.blend as string | undefined) ?? "";
  sel.onchange = () => { if (sel.value) def.blend = sel.value; else delete def.blend; changed(false); rerender(); };
  container.append(l, sel);
}

/** Toony Colors Pro 2, the one shader the editor makes materials with (Tyler, 2026-11-30: "vui lòng chuyển tất cả standard
 * material sang toony color, tôi không cần thêm shader khác") */
export const TOON_SHADER = "Toony Colors Pro 2/Hybrid Shader 2";
/** a new material's definition: white Toony Colors with the kit's ramp (scene/toon.ts' defaults, written so the Ramp
 * Shading rows show) */
export const newToon = (extra: Obj = {}): Obj => ({ shader: TOON_SHADER, kind: "toon", color: [1, 1, 1], ramp: { threshold: 0.75, smoothing: 0.4 }, queue: 2000, ...extra });
/** a material of Unity's Standard shader (kind `standard`, Babylon's PBR) turned into Toony Colors, in place: its colour,
 * texture, tiling, normal map, emission, Render Face, cut-off and queue kept; Metallic, Smoothness and the PBR grade go
 * (the toon shader has none of them); the kit's ramp. The kit still draws an old `standard` one as before (Experiment
 * 003's are), so a project changes only where its materials.json is saved */
export function standardToToon(def: Obj) {
  delete def.metallic; delete def.glossiness; delete def.grade;
  def.kind = "toon"; def.shader = TOON_SHADER;
  if (!def.ramp) def.ramp = { threshold: 0.75, smoothing: 0.4 };
  const was = typeof def.source === "string" ? def.source : "";
  def.source = `${was ? was + "; " : ""}turned into Toony Colors from Unity's Standard in the editor`;
}

/** the Type row: a choice between GGX and Stylized over the `stylized` flag */
function specType(container: HTMLElement, o: Obj, changed: (live: boolean) => void, rerender: () => void) {
  const l = document.createElement("span"); l.textContent = "Type"; l.title = "specular.stylized";
  const sel = document.createElement("select");
  sel.style.cssText = "width:100%;font:inherit;color:inherit;background:#12161a;border:1px solid #3d464f;border-radius:3px;padding:2px";
  sel.append(new Option("GGX (Roughness)", "ggx"), new Option("Stylized (Size, Smoothness)", "stylized"));
  sel.value = o.stylized ? "stylized" : "ggx";
  sel.onchange = () => { o.stylized = sel.value === "stylized"; changed(false); rerender(); };
  container.append(l, sel);
}

/** shown first, read-only: where the material comes from */
const INFO: Row[] = [["shader", "Shader"], ["kind", "Kind"], ["source", "Source"]];

/** a material key path ("ramp.threshold") as the Material tab names it ("Ramp Shading › Threshold"); null when it has none */
/** the material's tone group (scene/toon.ts): a name typed or picked from the groups the project's materials use; the
 * group's look (saturation, lift) is set in the Lighting tab, for every material of the group. Empty: none */
function toneRow(container: HTMLElement, def: Obj, changed: (live: boolean) => void, groups: string[], rerender: () => void) {
  const l = document.createElement("span"); l.textContent = "Tone Group";
  l.title = "tone: the group this material's look follows (Lighting tab › Tone groups: saturation and lift for the whole group), such as ground, decor, structure, interactive, character; empty: none";
  const i = document.createElement("input");
  i.style.cssText = "width:100%;font:inherit;color:inherit;background:#12161a;border:1px solid #3d464f;border-radius:3px;padding:2px";
  const own = Array.isArray(def.tone);
  i.placeholder = own ? "its own (below)" : "none"; i.value = typeof def.tone === "string" ? def.tone : "";
  const listId = "pk-tone-groups";
  let dl = document.getElementById(listId) as HTMLDataListElement | null;
  if (!dl) { dl = document.createElement("datalist"); dl.id = listId; document.body.append(dl); }
  dl.textContent = ""; for (const g of new Set([...groups, "ground", "decor", "structure", "interactive", "character"])) dl.append(new Option(g, g));
  i.setAttribute("list", listId);
  // a name puts the material in that group (its own numbers, if any, give way to the group's look)
  i.onchange = () => { const v = i.value.trim().replace(/\s+/g, " ").slice(0, 40); if (v) def.tone = v; else if (!own) delete def.tone; else { i.value = ""; return; } changed(false); rerender(); };
  container.append(l, i);
  // its own numbers (a material tuned alone): Saturation and Lift on it, as the group's are in the Lighting tab
  if (own) {
    const arr = def.tone as number[];
    const holder: Obj = { saturation: arr[0] ?? 0, lift: arr[1] ?? 0 };
    const write = (live: boolean) => { def.tone = [holder.saturation as number, holder.lift as number]; changed(live); };
    sliderRow(container, holder, "saturation", "Saturation", -1, 1, write, "tone[0]: −1 grey … 0 as it is … 1 more vivid (this material alone)");
    sliderRow(container, holder, "lift", "Lift", 0, 1, write, "tone[1]: toward white, 0 as it is … 1 white (this material alone)");
  }
}

export function materialLabel(path: string): string | null {
  if (path === "st") return "Tiling / Offset";
  if (path === "kind") return "Kind (Outline on / off)";
  if (path === "outline.screen") return "Outline › Style (Screen)";
  if (path === "outline.outer") return "Outline › Outer Edge Only";
  if (path === "outline.skipUv") return "Outline › Skip UV";
  if (path === "grid") return "World Grid";
  for (const [p, label] of GRID_ROWS) if (p === path) return `World Grid › ${label}`;
  for (const [section, rows] of SECTIONS) for (const [p, label] of rows) if (p === path) return section === "Base" ? label : `${section} › ${label}`;
  return null;
}

const heading = sectionHead;

/** the object holding a path's last key, and that key ("ramp.threshold" → def.ramp, "threshold") */
const at = (def: Obj, path: string): [Obj, string] | null => {
  const parts = path.split(".");
  let o: unknown = def;
  for (const p of parts.slice(0, -1)) { o = (o as Obj | undefined)?.[p]; if (!o || typeof o !== "object" || Array.isArray(o)) return null; }
  return [o as Obj, parts[parts.length - 1]];
};

export function buildMaterialForm(container: HTMLElement, def: Obj, changed: (live: boolean) => void, opts: FieldOptions = {}) {
  container.textContent = "";
  const rerender = () => buildMaterialForm(container, def, changed, opts);
  const shown = new Set<string>();
  const info = INFO.filter(([p]) => def[p] !== undefined);
  for (const [p, label] of info) { fieldRow(container, def, p, label, changed, opts, p); shown.add(p); }
  shown.add("grid"); // (the Inspector's World Grid block holds it: buildGridForm)

  for (const [title, rows] of SECTIONS) {
    // the rows this material has (a texture slot also when the texture is None: its tiling says it takes one)
    const present = rows.filter(([p]) => { if (p === "tone") return isToon(def); if (p === "reflection") return isToon(def); if (p === "wind.on") return swaysKind(def); if (p.startsWith("wind.")) return swaysKind(def) && !!def.wind; if (p === "outline.on") return isToon(def); if (p === "outline.screen") return def.kind === "toon-outline"; if (p === "outline.outer") return def.kind === "toon-outline"; if (p === "outline.skipUv") return def.kind === "toon-outline" && (def.outline as Obj | undefined)?.screen === true; const a = at(def, p); return !!a && (a[0][a[1]] !== undefined || (p === "tex" && "st" in def) || (isToon(def) && (p in TOON_DEFAULTS || p === "blend" || p === "face" || (p in BLEND_DEFAULTS && blends(def)))) || (def.kind === "standard" && p === "face")); });
    if (!present.length) continue;
    heading(container, title);
    for (const [p, label, min, max] of present) {
      if (p === "tone") { toneRow(container, def, changed, opts.toneGroups ?? [], rerender); shown.add(p); continue; }
      if (p === "outline.on") { outlineToggle(container, def, changed, rerender); shown.add(p); continue; }
      if (p === "wind.on") { windToggle(container, def, changed, rerender); shown.add(p); continue; }
      if (p === "outline.screen") { styleRow(container, def, changed, rerender); shown.add(p); continue; }
      // (a Screen outline has no hull: the box is hidden, its value kept, and not listed under Other)
      if (p === "outline.outer") { if ((def.outline as Obj | undefined)?.screen !== true) outerToggle(container, def, changed); shown.add(p); continue; }
      if (p === "outline.skipUv") { skipUvRow(container, def, changed); shown.add(p); continue; }
      const [o, k] = at(def, p)!;
      if (WHEN[p] && !WHEN[p](def)) { shown.add(p); continue; } // the other specular type's setting
      if (p === "specular.stylized") { specType(container, o, changed, rerender); shown.add(p); continue; }
      if (p === "blend" && isToon(def)) { renderMode(container, def, changed, rerender); shown.add(p); continue; }
      if (p === "face" && (isToon(def) || def.kind === "standard")) { choiceRow(container, def, "face", label, FACES, changed); shown.add(p); continue; }
      if (p === "reflection") {
        // not set: none (0), written only when edited
        const holder: Obj = { reflection: typeof def.reflection === "number" ? def.reflection : 0 };
        sliderRow(container, holder, "reflection", label, 0, 1, (live) => { def.reflection = holder.reflection; changed(live); }, "how much of the nearest Reflection Probe's picture shows on it (0: none; a Reflection Probe's box must hold the object)");
        shown.add(p); continue;
      }
      if (p.startsWith("wind.")) {
        // a number the plant has, or (not set) the value it sways with, written only when edited
        const holder: Obj = o[k] === undefined ? { [k]: WIND_ROW_DEFAULTS[p] ?? 0 } : o;
        sliderRow(container, holder, k, label, min ?? 0, max ?? 1, (live) => { o[k] = holder[k]; changed(live); }, WIND_HINTS[p] ?? p);
        shown.add(p); continue;
      }
      if (o[k] === undefined && p in BLEND_DEFAULTS) {
        // not set: the row shows what it renders with, and the key is written only when edited
        const holder: Obj = { [k]: BLEND_DEFAULTS[p] };
        const write = (live: boolean) => { o[k] = holder[k]; changed(live); };
        if (typeof holder[k] === "number") sliderRow(container, holder, k, label, min ?? 0, max ?? 1, write, `${p} (not set)`);
        else fieldRow(container, holder, k, label, write, opts, `${p} (not set)`);
        shown.add(p); continue;
      }
      if (o[k] === undefined && p in TOON_DEFAULTS) {
        const holder: Obj = { [k]: TOON_DEFAULTS[p].slice() };
        fieldRow(container, holder, k, label, (live) => { o[k] = holder[k]; changed(live); }, opts, `${p} (not set: the shader's default)`);
        shown.add(p); continue;
      }
      if (min !== undefined && max !== undefined && typeof o[k] === "number") sliderRow(container, o, k, label, min, max, changed, p);
      else fieldRow(container, o, k, label, changed, opts, p);
      shown.add(p);
    }
    // a section's object may hold more than the layout knows: those keys follow, under their own names
    for (const parent of new Set(rows.map(([p]) => p.split(".")[0]).filter((p) => def[p] && typeof def[p] === "object" && !Array.isArray(def[p])))) {
      const o = def[parent] as Obj;
      for (const k of Object.keys(o)) if (!shown.has(`${parent}.${k}`)) { fieldRow(container, o, k, k, changed, opts, `${parent}.${k}`); shown.add(`${parent}.${k}`); }
      shown.add(parent);
    }
  }

  // anything else (other shaders' keys: river, crystal, water…): as they are, so nothing is hidden
  const rest: Obj = {};
  for (const k of Object.keys(def)) if (!shown.has(k) && !(k === "tex" || k === "st")) rest[k] = def[k];
  const keys = Object.keys(rest);
  if (keys.length) {
    heading(container, "Other");
    const proxy = new Proxy(rest, { set: (_t, k, v) => { def[k as string] = v; (rest as Obj)[k as string] = v; return true; }, deleteProperty: (_t, k) => { delete def[k as string]; delete (rest as Obj)[k as string]; return true; } });
    buildFields(container, proxy, changed, "", opts);
  }
  opts.after?.(container);
}
