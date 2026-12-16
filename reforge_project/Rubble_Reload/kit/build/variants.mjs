// variants.mjs — A/B variants, the way Luna Playground's versions work (one build, a few values changed per version): a
// variant is `assets/variants/<id>.json` beside the config file, { name, tests, values: { <config key>: value } } (and
// `suggested: true` while it is only the AI's proposal: shown to the director to tick, never built until kept). Only
// the keys the settings list (`config.spec.json`, Q-E-7) offers to Tune may vary, inside their range or options (REQ-67:
// numbers, On/Off, choices, colours); the game's code is
// the same for every variant. Main (the approved playable) is the config itself and has no file.
// Used by the build (vite.mjs: PK_VARIANT=<id> builds that variant), the dev server (?variant=<id>) and the Studio.
import fs from "node:fs";
import path from "node:path";

/** a variant's id: its file's name; lowercase words joined by dashes; "main" is the approved playable, never a file */
export const VARIANT_ID = /^(?!main$)[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;

/** the variants folder beside the config file (relative paths in, relative out) */
export const variantsDirOf = (configRel = "assets/config.json") => path.posix.join(path.posix.dirname(configRel), "variants");

export function variantPath(configRel, id) {
  if (!VARIANT_ID.test(id)) throw new Error(`not a variant name: ${JSON.stringify(id)}`);
  return path.posix.join(variantsDirOf(configRel), `${id}.json`);
}

/** a name as typed ("Fast drill") → a free id ("fast-drill"), never "main" or one already taken */
export function slugOf(name, taken = []) {
  let base = String(name).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || "variant";
  let id = base, n = 2;
  while (id === "main" || taken.includes(id)) id = `${base}-${n++}`;
  return id;
}

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };

/** one variant's file, or null when there is none; throws when the file is not a variant */
export function readVariant(projectDir, id, configRel = "assets/config.json") {
  const f = path.join(projectDir, variantPath(configRel, id));
  if (!fs.existsSync(f)) return null;
  const j = JSON.parse(fs.readFileSync(f, "utf8"));
  if (!j || typeof j !== "object" || Array.isArray(j)) throw new Error(`${id}: not a variant`);
  const values = j.values && typeof j.values === "object" && !Array.isArray(j.values) ? j.values : {};
  return { id, name: typeof j.name === "string" && j.name.trim() ? j.name.trim() : id, tests: typeof j.tests === "string" ? j.tests : "", values, suggested: j.suggested === true };
}

// ——— a setting's kind (REQ-67, Kai, 2026-12-01: "supporting more data types in the Variants section, such as Enum, Color,
// Animation Curve"): a number (the default: min, max, step), On/Off (`"type": "toggle"`, true/false in the config), a
// choice (`"type": "choice"`, `"options": ["Easy", "Hard"]` or `[{ "value": 2, "label": "Hard" }]`) or a colour
// (`"type": "color"`, "#rrggbb"). A spec written before has no type: it is read from the config's value (true/false is
// On/Off, "#rrggbb" a colour) or from its options. Used by Tune, Variants, the build and the preview's live Tune

/** a colour as the config holds it */
export const COLOR = /^#[0-9a-fA-F]{6}$/;
const KINDS = ["number", "toggle", "choice", "color"];

/** a setting's options, as { value, label } (a choice's values are strings or numbers) */
export function optionsOf(entry) {
  return (Array.isArray(entry?.options) ? entry.options : [])
    .map((o) => (o && typeof o === "object" ? { value: o.value, label: o.label === undefined ? String(o.value) : String(o.label) } : { value: o, label: String(o) }))
    .filter((o) => typeof o.value === "string" || (typeof o.value === "number" && Number.isFinite(o.value)));
}

/** "number" | "toggle" | "choice" | "color": the spec's `type`, else what its options and the config's value say */
export function kindOf(entry, current) {
  if (KINDS.includes(entry?.type)) return entry.type;
  if (optionsOf(entry).length) return "choice";
  if (typeof current === "boolean") return "toggle";
  if (typeof current === "string" && COLOR.test(current)) return "color";
  return "number";
}

/** an On/Off the config keeps as a number, 0 or 1 (the AI's rules asked for "the intro on or off as 0 / 1" before REQ-67):
 * it stays a number, On writing 1 and Off 0, so the game's code reading it is untouched (the review of 2026-12-02) */
const BIT = (v) => v === 0 || v === 1;
/** the same value: a colour's hex in either case (a colour picker gives lower case, a config may hold "#C0C0C0") */
export function sameValue(a, b) {
  return a === b || (typeof a === "string" && typeof b === "string" && COLOR.test(a) && COLOR.test(b) && a.toLowerCase() === b.toLowerCase());
}

/** whether the config holds a value of the setting's kind (when it does not, a later change removed or retyped it) */
export function holds(entry, current) {
  const k = kindOf(entry, current);
  if (k === "toggle") return typeof current === "boolean" || BIT(current);
  if (k === "color") return typeof current === "string" && COLOR.test(current);
  if (k === "choice") return typeof current === "string" || (typeof current === "number" && Number.isFinite(current));
  return typeof current === "number";
}

/** a value in words, as Tune and Variants show it: On / Off, a choice's label, a colour's hex, a number with its unit */
export function valueWords(entry, current, v) {
  const k = kindOf(entry, current);
  if (k === "toggle") return v === true || v === 1 ? "On" : v === false || v === 0 ? "Off" : String(v);
  if (k === "choice") return optionsOf(entry).find((o) => o.value === v)?.label ?? String(v);
  if (k === "color") return String(v).toLowerCase();
  return `${v}${entry?.unit ? ` ${entry.unit}` : ""}`;
}

/** why `v` cannot be the setting's value (null: it can), as { kind, message }: "not-number", "range", or "value" (not On or
 * Off, not one of the choice's options, not a colour) */
export function valueProblem(entry, current, v) {
  const label = entry?.label ?? "This setting", k = kindOf(entry, current);
  // a 0 / 1 On/Off takes 0 or 1, a true / false one true or false: never the other form, which the game's code does not read
  if (k === "toggle") return (typeof current === "number" ? BIT(v) : typeof v === "boolean") ? null : { kind: "value", message: `${label}: ${JSON.stringify(v)} is not On or Off` };
  if (k === "color") return typeof v === "string" && COLOR.test(v) ? null : { kind: "value", message: `${label}: ${JSON.stringify(v)} is not a colour (#rrggbb)` };
  if (k === "choice") {
    const opts = optionsOf(entry);
    return opts.some((o) => o.value === v) ? null : { kind: "value", message: `${label}: ${JSON.stringify(v)} is not one of ${opts.map((o) => o.label).join(", ")}` };
  }
  if (typeof v !== "number" || !Number.isFinite(v)) return { kind: "not-number", message: `${label}: ${JSON.stringify(v)} is not a number` };
  if ((entry?.min !== undefined && v < entry.min) || (entry?.max !== undefined && v > entry.max)) return { kind: "range", message: `${label}: ${v} is outside ${entry.min ?? "…"} – ${entry.max ?? "…"}` };
  return null;
}

/**
 * What is wrong with a variant's values against the settings list and the config as they are now, one entry per key:
 * kind "gone" (no longer a setting, or the config no longer holds a value of its kind: a later change removed or renamed
 * it), "not-tunable" (a setting Tune does not offer), "not-number", "range" (outside the setting's min – max), "value"
 * (not On or Off, not one of a choice's options, not a colour; REQ-67).
 */
export function variantProblems(spec, config, variant) {
  const out = [];
  for (const [key, v] of Object.entries(variant.values ?? {})) {
    const e = spec?.[key];
    if (!e || !holds(e, config?.[key])) { out.push({ key, kind: "gone", message: `${e?.label ?? wordsOf(key)} is no longer a setting of this playable` }); continue; }
    if (e.tune === false) { out.push({ key, kind: "not-tunable", message: `${e.label} is not a value a variant may change` }); continue; }
    const p = valueProblem(e, config[key], v);
    if (p) out.push({ key, ...p });
  }
  return out;
}

/** a key with no label left ("introLength", "_Camera_UseIntro") in words: "Intro length", "Camera use intro" */
export const wordsOf = (key) => { const w = String(key).replace(/^_+/, "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim().toLowerCase(); return w.charAt(0).toUpperCase() + w.slice(1); };

/** every variant of a project, in id order, each with its problems (a file that cannot be read is listed, kind "file") */
export function listVariants(projectDir, configRel = "assets/config.json") {
  const dir = path.join(projectDir, variantsDirOf(configRel));
  if (!fs.existsSync(dir)) return [];
  const spec = readJson(path.join(projectDir, path.posix.dirname(configRel), "config.spec.json")) ?? {};
  const config = readJson(path.join(projectDir, configRel)) ?? {};
  return fs.readdirSync(dir).filter((f) => f.endsWith(".json") && VARIANT_ID.test(f.slice(0, -5))).sort().map((f) => {
    const id = f.slice(0, -5);
    try {
      const v = readVariant(projectDir, id, configRel);
      return { ...v, problems: variantProblems(spec, config, v) };
    } catch (e) {
      return { id, name: id, tests: "", values: {}, suggested: false, problems: [{ key: null, kind: "file", message: `the file of ${id} cannot be read: ${e.message}` }] };
    }
  });
}

/** the config the game reads for a variant: a copy with the variant's values set */
export const applyVariant = (config, variant) => ({ ...config, ...(variant?.values ?? {}) });

/** a variant's file as written: name, tests, then only the values that differ from the config, in the settings list's order */
export function variantText(variant, spec, config) {
  const order = Object.keys(spec ?? {});
  const keys = Object.keys(variant.values ?? {}).filter((k) => !sameValue(variant.values[k], config?.[k]))
    .sort((a, b) => (order.indexOf(a) + 1 || 1e9) - (order.indexOf(b) + 1 || 1e9));
  const values = Object.fromEntries(keys.map((k) => [k, variant.values[k]]));
  return JSON.stringify({ name: variant.name, tests: variant.tests ?? "", ...variant.suggested === true && { suggested: true }, values }, null, 1) + "\n";
}

/** a shipped file's name, the Luna concepts' pattern (playable001_bulldozermaster_260323_low) + the network:
 * `<playable>_<variant>[_<network>].html`, the variant's id without dashes, Main as "main" */
export function fileNameOf({ playable, variant, network }) {
  const part = (s) => String(s).toLowerCase().replace(/[^a-z0-9_]+/g, "");
  return `${part(playable)}_${variant && variant !== "main" ? part(variant) : "main"}${network ? `_${part(network)}` : ""}.html`;
}
