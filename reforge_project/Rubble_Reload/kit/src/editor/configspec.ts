// configspec.ts — the config's one description (Q-E-7, D-102): `assets/config.spec.json` beside the config file, read by
// the editor's Config form (here, through the dev server's GET /__edit/spec) and, from disk, by the Studio's Tune. Key
// order is display order; every field but `label` is optional:
//   { "<configKey>": { "label": "Move speed", "hint": "…", "group": "Gameplay", "min": 1, "max": 20, "step": 0.5,
//       "unit": "m/s", "low": "slow", "high": "fast",
//       "tune": true,        // false: a technical key, left out of Tune (the editor still shows it)
//       "restart": false,    // true: the game reads it only at start (Tune says "applies when you save")
//       "ref": "_Player_MoveSpeed", "factor": 1 } }   // the Unity config field behind it and ours = Unity × factor
// A setting that is not a number (REQ-67) says its kind: `"type": "toggle"` (true / false: On or Off), `"type": "choice"`
// with `"options": ["drill", "truck"]` or `[{ "value": 2, "label": "Hard" }]`, `"type": "color"` ("#rrggbb"); min, max and
// step are for numbers only. With no type, true / false reads as On/Off and "#rrggbb" as a colour (build/variants.mjs kindOf)
// Spec first, the start call's four edit options (configLabels, configHints, configRanges, configSections) fill the gaps,
// and a key in neither still shows as before (its name made readable). Never imported by the game: dev only.
import { editHeaders } from "./editpage";

export interface ConfigSpecEntry {
  label: string; hint?: string; group?: string;
  min?: number; max?: number; step?: number; unit?: string; low?: string; high?: string;
  tune?: boolean; restart?: boolean; ref?: string; factor?: number;
  /** REQ-67: a setting that is not a number */
  type?: "number" | "toggle" | "choice" | "color"; options?: (string | number | { value: string | number; label?: string })[];
}
export type ConfigSpec = Record<string, ConfigSpecEntry>;

/** what the Config form takes: the start call's four options, plus the spec's steps and order */
export interface ConfigForm {
  configLabels?: Record<string, string>; configHints?: Record<string, string>;
  configRanges?: Record<string, [number, number]>; configSections?: [string, string][];
  configSteps?: Record<string, number>; configOrder?: string[];
}

/** the project's spec from the dev server; null when it has none (or it cannot be read: the form is as before) */
export async function loadConfigSpec(): Promise<ConfigSpec | null> {
  try {
    const j = await (await fetch("/__edit/spec", { headers: editHeaders() })).json() as { ok: boolean; spec?: unknown; error?: string };
    if (!j.ok) { console.warn("[edit] config.spec.json not read:", j.error); return null; }
    return j.spec && typeof j.spec === "object" && !Array.isArray(j.spec) ? j.spec as ConfigSpec : null;
  } catch { return null; }
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;

/** the spec merged over the start call's options: a field the spec gives wins, one it leaves out comes from the options */
export function withSpec(spec: ConfigSpec | null, o: ConfigForm): ConfigForm {
  if (!spec) return o;
  const labels = { ...o.configLabels }, hints = { ...o.configHints }, ranges = { ...o.configRanges }, steps: Record<string, number> = {};
  const keys = Object.keys(spec).filter((k) => spec[k] && typeof spec[k] === "object");
  // a group's keys together where the group first comes, in the spec's order inside it (a key added at the end with an
  // earlier group, Pizza's cameraFollow after Technical, made a second "Camera" heading); a key with no group is in the
  // group before it. One heading per group, before its first key; the options' headings for the other keys
  const groupOf = new Map<string, string | undefined>(), groups: (string | undefined)[] = [];
  let carried: string | undefined;
  for (const k of keys) { const g = isStr(spec[k].group) ? spec[k].group : carried; carried = g; groupOf.set(k, g); if (!groups.includes(g)) groups.push(g); }
  const order = groups.flatMap((g) => keys.filter((k) => groupOf.get(k) === g));
  const sections: [string, string][] = [];
  let group: string | undefined;
  for (const k of order) {
    const s = spec[k];
    if (isStr(s.label)) labels[k] = s.label;
    // the tooltip carries what the form has no column for: the unit, the two ends, read-at-start
    const extra = [s.unit && `in ${s.unit}`, s.low && s.high && `${s.low} → ${s.high}`, s.restart && "the game reads it at start"].filter(Boolean).join(" · ");
    const hint = isStr(s.hint) ? s.hint : hints[k];
    if (hint || extra) hints[k] = [hint, extra].filter(Boolean).join(" · ");
    const min = isNum(s.min) ? s.min : ranges[k]?.[0], max = isNum(s.max) ? s.max : ranges[k]?.[1];
    if (isNum(min) && isNum(max) && max > min) ranges[k] = [min, max];
    if (isNum(s.step) && s.step > 0) steps[k] = s.step;
    const g = groupOf.get(k);
    if (isStr(g) && g !== group) sections.push([k, g]);
    group = g;
  }
  for (const [k, head] of o.configSections ?? []) if (!(k in spec)) sections.push([k, head]);
  return { configLabels: labels, configHints: hints, configRanges: ranges, configSections: sections, configSteps: steps, configOrder: order };
}
