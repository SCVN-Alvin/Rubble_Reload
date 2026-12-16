// Kit. What differs between two sets of data (Compare, options.ts) in the editor's own words: one row per object and
// property ("Crate A · Position: 3, 0, 3 → 4, 0, 3"), named as the tabs name them (the Material tab, the Effects and
// Lighting schemas, the project's Config labels), colours as swatches, rotations in degrees. What only follows another
// change is left out: a collider's own position and bounds move with its object.
import { Quaternion } from "@babylonjs/core/Maths/math.vector";
import { COLOR_KEYS, humanize, type FieldSchema } from "./fields";
import { materialLabel } from "./materialform";
import { BURST, LIGHT, MOVE } from "./schemas";

type Obj = Record<string, unknown>;
/** one difference: the object it belongs to (with its full path on hover), the property, the two values */
export interface DiffRow { what: string; full: string; prop: string; from: unknown; to: unknown; kind?: "color" | "rot" }

const NODE: Record<string, string> = { pos: "Position", rot: "Rotation (°)", scl: "Scale", active: "Active", mats: "Materials", mesh: "Mesh" };
const ZONE: Record<string, string> = { layer: "Layer", trigger: "Is Trigger", center: "Center", size: "Size", radius: "Radius", active: "Active", enabled: "Enabled" };
const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
const leaf = (v: unknown) => v === null || typeof v !== "object" || (Array.isArray(v) && v.every((x) => typeof x === "number"));
const last = (p: string) => p.split("/").pop()!.replace(/#\d+$/, "");

// an FX object's particles in the Particle System Inspector's words (particlesform.ts): "Main · Start Lifetime (max)"
const MODULE: Record<string, string> = { main: "Main", emission: "Emission", shape: "Shape", velocityOverLifetime: "Velocity over Lifetime", limitVelocityOverLifetime: "Limit Velocity over Lifetime", forceOverLifetime: "Force over Lifetime", colorOverLifetime: "Color over Lifetime", sizeOverLifetime: "Size over Lifetime", rotationOverLifetime: "Rotation over Lifetime", textureSheetAnimation: "Texture Sheet Animation", renderer: "Renderer" };
const PARTICLE: Record<string, string> = { rateOverTime: "Rate over Time", type: "Shape", box: "Scale", playOnAwake: "Play On Awake", texture: "Texture", blend: "Blend" };
const PART: Record<string, string> = { min: "min", max: "max", curve: "curve", gradient: "gradient", mode: "mode" };
function particleName(p: string): string {
  const [mod, key, ...rest] = p.split(".").slice(1);
  const m = MODULE[mod] ?? humanize(mod);
  if (!key) return m;
  if (key === "enabled") return `${m} (module on)`;
  if (key === "bursts") return `${m} · Burst ${Number(rest[0]) + 1}${rest[1] ? " " + humanize(rest[1]) : ""}`;
  // min / max of two constants, the lower / upper curve of two curves, a curve's or a gradient's key
  const part = rest[0] === "min" || rest[0] === "max" ? (rest.length > 1 ? (rest[0] === "min" ? "lower curve" : "upper curve") : rest[0]) : PART[rest[0]];
  return `${m} · ${PARTICLE[key] ?? humanize(key)}${part ? ` (${part})` : ""}`;
}
/** a particle value that is a colour (RGBA): Start Color's and Color over Lifetime's, constant, two or a gradient's key */
const particleColor = (p: string, v: unknown) => /^particles\.(main\.startColor|colorOverLifetime\.color)\b/.test(p) && Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === "number");

/** every changed leaf under two objects, as (key path, a, b); arrays of numbers are one value */
function leaves(a: unknown, b: unknown, at: string, out: [string, unknown, unknown][]) {
  if (same(a, b)) return;
  if (leaf(a) || leaf(b) || Array.isArray(a) !== Array.isArray(b)) { out.push([at, a, b]); return; }
  for (const k of new Set([...Object.keys(a as Obj), ...Object.keys(b as Obj)])) leaves((a as Obj)[k], (b as Obj)[k], at ? `${at}.${k}` : k, out);
}
/** two lists matched by a key (path, name): added, removed, and the changed leaves of each match */
function byKey(a: unknown, b: unknown, key: string, each: (id: string, x: Obj | undefined, y: Obj | undefined) => void) {
  const ma = new Map(((a ?? []) as Obj[]).map((n) => [String(n[key]), n])), mb = new Map(((b ?? []) as Obj[]).map((n) => [String(n[key]), n]));
  for (const id of new Set([...ma.keys(), ...mb.keys()])) if (!same(ma.get(id), mb.get(id))) each(id, ma.get(id), mb.get(id));
}

export function describeDiff(a: Obj, b: Obj, configLabels: Record<string, string> = {}): DiffRow[] {
  const rows: DiffRow[] = [];
  const push = (what: string, full: string, prop: string, from: unknown, to: unknown, key = "") =>
    rows.push({ what, full, prop, from, to, kind: COLOR_KEYS.has(key) ? "color" : key === "rot" ? "rot" : undefined });
  const fields = (what: string, full: string, x: unknown, y: unknown, name: (path: string) => string | null | undefined, skip?: (path: string) => boolean) => {
    const out: [string, unknown, unknown][] = [];
    leaves(x, y, "", out);
    for (const [p, f, t] of out) if (!skip?.(p)) push(what, full, name(p) ?? humanize(p.split(".").pop()!), f, t, particleColor(p, f ?? t) ? "color" : p.split(".").pop());
  };
  const schemaName = (s: FieldSchema) => (p: string) => s[p]?.label;
  const L = (x: Obj) => (x.layout ?? {}) as Obj, la = L(a), lb = L(b);

  // the hierarchy: nodes by path, their colliders by path
  byKey(la.nodes, lb.nodes, "path", (id, x, y) => {
    if (!x || !y) { push(last(id), id, "Object", x ? "present" : "(none)", y ? "present" : "(none)"); return; }
    fields(last(id), id, x, y, (p) => NODE[p] ?? (p.startsWith("particles.") ? particleName(p) : undefined));
  });
  byKey(la.zones, lb.zones, "path", (id, x, y) => {
    if (!x || !y) { push(`Collider of ${last(id)}`, id, "Collider", x ? "present" : "(none)", y ? "present" : "(none)"); return; }
    fields(`Collider of ${last(id)}`, id, x, y, (p) => ZONE[p], (p) => /^(pos|rot|scl|bounds)(\.|$)/.test(p));
  });
  const ra = (la.render ?? {}) as Obj, rb = (lb.render ?? {}) as Obj;
  fields("Sun", "layout.render.light", ra.light, rb.light, schemaName(LIGHT));
  fields("Game camera", "layout.render.camera", ra.camera, rb.camera, (p) => (p === "euler" ? "Angle (°)" : null));
  // the toon look (Lighting tab: Ambient, Tone groups): "Ambient · Source", "Tone group decor · Lift"
  fields("Light", "layout.render.toon", ra.toon, rb.toon, (p) => { const [head, a, b] = p.split("."); return head === "ambient" ? `Ambient · ${humanize(a)}` : head === "tones" && b ? `Tone group ${a} · ${humanize(b)}` : null; });
  for (const k of new Set([...Object.keys(ra), ...Object.keys(rb)])) if (k !== "light" && k !== "camera" && k !== "toon") fields("Render", "layout.render." + k, ra[k], rb[k], () => humanize(k));

  // materials, config, effects
  const ma = (a.materials ?? {}) as Obj, mb = (b.materials ?? {}) as Obj;
  for (const n of new Set([...Object.keys(ma), ...Object.keys(mb)])) {
    if (!ma[n] || !mb[n]) { push(`Material ${n}`, "materials." + n, "Material", ma[n] ? "present" : "(none)", mb[n] ? "present" : "(none)"); continue; }
    fields(`Material ${n}`, "materials." + n, ma[n], mb[n], materialLabel);
  }
  fields("Config", "config", a.config, b.config, (p) => configLabels[p]);
  const ea = (a.effects ?? {}) as Obj, eb = (b.effects ?? {}) as Obj;
  byKey(ea.effects, eb.effects, "name", (id, x, y) => fields(`Effect ${id}`, "effects." + id, x, y, (p) => BURST[p.replace(/^burst\./, "")]?.label ?? (p === "note" ? "Note" : null)));
  byKey(ea.moves, eb.moves, "name", (id, x, y) => fields(`Camera move ${id}`, "effects." + id, x, y, (p) => MOVE[p]?.label ?? (p === "target" ? "Target" : p === "note" ? "Note" : null)));
  return rows;
}

const r3 = (v: number) => String(Math.round(v * 1000) / 1000);
const hex = (c: number[]) => "#" + c.slice(0, 3).map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("");

/** a value as the inspector shows it: a swatch for a colour, degrees for a rotation, short numbers */
function value(v: unknown, kind: DiffRow["kind"]): HTMLElement {
  const s = document.createElement("span");
  if (v === undefined || v === null) { s.textContent = "(none)"; s.style.color = "#8a96a3"; return s; }
  if (kind === "color" && Array.isArray(v) && v.length >= 3) {
    const sw = document.createElement("span");
    sw.style.cssText = `display:inline-block;width:22px;height:12px;border:1px solid #56616c;border-radius:2px;vertical-align:-2px;margin-right:5px;background:${hex(v as number[])}`;
    s.append(sw, document.createTextNode(hex(v as number[]) + (v.length > 3 ? ` · alpha ${r3((v as number[])[3])}` : "")));
    return s;
  }
  if (kind === "rot" && Array.isArray(v) && v.length === 4) {
    const e = new Quaternion(...(v as [number, number, number, number])).toEulerAngles();
    s.textContent = [e.x, e.y, e.z].map((r) => r3((r * 180) / Math.PI)).join(", ");
    return s;
  }
  if (typeof v === "object" && !Array.isArray(v)) { const j = JSON.stringify(v); s.textContent = j.length > 60 ? j.slice(0, 57) + "…" : j; return s; }
  s.textContent = Array.isArray(v) ? v.map((x) => (typeof x === "number" ? r3(x) : String(x))).join(", ") : typeof v === "number" ? r3(v) : typeof v === "boolean" ? (v ? "on" : "off") : String(v);
  return s;
}

/** the rows as a table: the object once per group, then its properties, left value → right value */
export function diffTable(rows: DiffRow[], left: string, right: string): HTMLElement {
  const t = document.createElement("table");
  t.style.cssText = "border-collapse:collapse;width:100%;font:12px/1.4 system-ui,sans-serif;color:#e8ecef";
  const head = t.insertRow();
  for (const h of ["Object", "Property", left, "", right]) { const c = document.createElement("th"); c.textContent = h; c.style.cssText = "text-align:left;padding:3px 8px;color:#8a96a3;font-weight:600;border-bottom:1px solid #3d464f;white-space:nowrap"; head.append(c); }
  let prev = "";
  for (const r of rows) {
    const tr = t.insertRow();
    const first = r.what !== prev; prev = r.what;
    if (first) tr.style.borderTop = "1px solid #2c333a";
    const cell = (child: Node | string, css = "") => { const c = tr.insertCell(); c.style.cssText = "padding:3px 8px;vertical-align:top;" + css; c.append(child); return c; };
    const what = cell(first ? r.what : "", "color:#f0c65a;white-space:nowrap"); what.title = r.full;
    cell(r.prop, "color:#c9d1d8");
    cell(value(r.from, r.kind));
    cell("→", "color:#8a96a3");
    cell(value(r.to, r.kind));
  }
  return t;
}
