// Kit (edit mode). What looks wrong in a component's data, a line each, shown at the top of its card in the Inspector:
// the mistakes the 009 rebuild only found on video (a part of a block 1.25 u below the block it replaces, a queue that
// ran through its counter because the counter was turned, an FX name nobody had made). Every field that names an object,
// an image, a font, an effect or a sound is looked up; a few components also check their geometry.
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { ComponentSpec } from "./componentspec";

export interface CheckEnv {
  /** the scene's object at a path (the edit view's node) */
  node(path: string): TransformNode | undefined;
  /** an object's component types (its own and its prefab's) */
  types(path: string): string[];
  /** some object under `path` has a component of `type` */
  hasUnder(path: string, type: string): boolean;
  /** an object has an Audio Source */
  hasAudio(path: string): boolean;
  ui: Set<string>; fonts: Set<string>;
  /** effects.json's names and the FX objects' names and paths */
  fx: Set<string>;
  /** a field's choices by kind (the Inspector's ▾): "clip" an object's clips, "param" the Animator parameters, "material" */
  pick?(kind: string, path: string): string[];
}

const box = (n: TransformNode) => { n.computeWorldMatrix(true); const { min, max } = n.getHierarchyBoundingVectors(true); return isFinite(min.x) && isFinite(max.x) ? { min, max } : null; };
const r1 = (v: number) => Math.round(v * 10) / 10;

/** the problems of one component on the object at `path` */
export function componentProblems(spec: ComponentSpec | undefined, def: Record<string, unknown>, path: string, env: CheckEnv): string[] {
  const out: string[] = [];
  if (!spec) return out;
  // a path as the component reads it: "./x" inside this object, "." itself
  const abs = (p: string) => (p === "." ? path : p.startsWith("./") ? `${path}/${p.slice(2)}` : p);
  for (const f of spec.fields) {
    const v = def[f.key];
    if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) continue;
    // an FX field: effects or FX objects by name, several with commas
    if (/Fx$/.test(f.key) && typeof v === "string") {
      for (const n of v.split(",").map((x) => x.trim()).filter(Boolean)) if (!env.fx.has(n) && !env.node(abs(n))) out.push(`${f.label}: no effect or FX object "${n}"`);
      continue;
    }
    if (f.kind === "node" && typeof v === "string") {
      // (several with commas where the field takes them: each looked up on its own)
      const parts = f.many ? v.split(",").map((x) => x.trim()).filter(Boolean) : [v];
      const gone = parts.filter((x) => !env.node(abs(x)));
      if (gone.length) out.push(`${f.label}: no object ${gone.map((x) => `"${x}"`).join(", ")}`);
      else if (/[sS]ound$/.test(f.key) && !env.hasAudio(abs(v))) out.push(`${f.label}: "${v}" has no Audio Source (Add Component › Audio Source)`);
    } else if (f.kind === "blends" && Array.isArray(v)) {
      // (a Custom Blend's From / To: a camera's path or **ANY CAMERA**; an empty To never matches)
      const ends = (v as { from?: unknown; to?: unknown }[]).flatMap((r, k) => [["From", r?.from], ["To", r?.to]].map(([w, x]) => ({ k, w: String(w), x: typeof x === "string" ? x : "" })));
      const gone = ends.filter((e) => e.x && e.x !== "**ANY CAMERA**" && !env.node(abs(e.x))), empty = ends.filter((e) => !e.x);
      if (gone.length) out.push(`${f.label}: no object ${gone.map((e) => `"${e.x}" (row ${e.k + 1}, ${e.w})`).join(", ")}`);
      if (empty.length) out.push(`${f.label}: row ${[...new Set(empty.map((e) => e.k + 1))].join(", ")} names no camera in ${[...new Set(empty.map((e) => e.w))].join(" and ")} (pick one, or **ANY CAMERA**): it never matches`);
    } else if (f.kind === "steps" && Array.isArray(v)) {
      // (a Quest List's steps: what a pad, place or on / off step names, and each one's Arrow at)
      const rows = v as { when?: string; target?: string; guide?: string }[];
      const gone = rows.flatMap((r, k) => [["padPaid", "processed", "reached", "on", "off"].includes(String(r?.when)) && r?.target && !env.node(abs(r.target)) ? `"${r.target}" (step ${k + 1})` : "", r?.guide && !env.node(abs(r.guide)) ? `"${r.guide}" (step ${k + 1}, Arrow at)` : ""]).filter(Boolean);
      const blank = rows.map((r, k) => (["padPaid", "reached", "on", "off"].includes(String(r?.when)) && !r?.target ? k + 1 : 0)).filter(Boolean);
      if (gone.length) out.push(`${f.label}: no object ${gone.join(", ")}`);
      if (blank.length) out.push(`${f.label}: step ${blank.join(", ")} names no object: it is never done`);
    } else if (f.kind === "nodes" && Array.isArray(v)) {
      const missing = (v as string[]).filter((p) => typeof p === "string" && p && !env.node(abs(p)));
      if (missing.length) out.push(`${f.label}: no object ${missing.map((m) => `"${m}"`).join(", ")}`);
    } else if (f.kind === "sprite" && typeof v === "string" && !env.ui.has(v)) out.push(`${f.label}: no image "${v}" in assets/ui`);
    else if (f.kind === "font" && typeof v === "string" && !env.fonts.has(v)) out.push(`${f.label}: no font "${v}" in assets/fonts`);
    else if (f.kind === "rendertexture" && env.pick && typeof v === "string" && v && !env.pick("rendertexture", path).includes(v)) out.push(`${f.label}: no Render Texture "${v}" in assets/textures (Project › Create › Render Texture)`);
    else if (env.pick && typeof v === "string" && (f.kind === "clip" || f.kind === "param" || f.kind === "material") && !env.pick(f.kind, path).includes(v))
      out.push(f.kind === "clip" ? `${f.label}: this object has no clip "${v}" (pick one with ▾)` : f.kind === "param" ? `${f.label}: no Animator has a parameter "${v}"` : `${f.label}: no material "${v}"`);
  }

  // ---- a Constraint's source in itself or under it: it would follow what it moves (Unity warns of the same loop)
  if (spec.type.endsWith("Constraint") && Array.isArray(def.sources)) {
    const loop = (def.sources as string[]).filter((q) => typeof q === "string" && q && (abs(q) === path || abs(q).startsWith(path + "/")));
    if (loop.length) out.push(`Sources: ${loop.map((q) => `"${q.split("/").pop()}"`).join(", ")} ${loop.length > 1 ? "are" : "is"} this object or under it: it would follow what it moves itself (pick an object outside it)`);
  }
  // ---- a joint tied to itself or to something under it: it would hold on to what it moves (a Fixed Joint: never moves)
  if (spec.type === "Rigidbody" && def.joint !== "none" && def.joint !== "hinge" && typeof def.connected === "string" && def.connected) {
    const q = abs(def.connected);
    if (q === path || q.startsWith(path + "/")) out.push(`Connected to: "${def.connected.split("/").pop()}" is this object or under it: the joint would hold on to what it moves itself (pick an object outside it, or leave it empty for where it stands)`);
  }
  // ---- a part that stands in for another (Mineable's cracked for its whole): it should cover it
  if (spec.type === "Mineable" && typeof def.cracked === "string" && typeof def.whole === "string" && def.cracked && def.whole) {
    const c = env.node(abs(def.cracked)), w = env.node(abs(def.whole)), cb = c && box(c), wb = w && box(w);
    if (cb && wb) {
      const cc = cb.min.add(cb.max).scale(0.5), wc = wb.min.add(wb.max).scale(0.5), d = cc.subtract(wc), size = Math.max(wb.max.x - wb.min.x, wb.max.y - wb.min.y, wb.max.z - wb.min.z, 0.1);
      if (d.length() > size * 0.25) {
        const way = Math.abs(d.y) >= Math.max(Math.abs(d.x), Math.abs(d.z)) ? (d.y < 0 ? "below" : "above") : "beside";
        out.push(`Cracked part sits ${r1(d.length())} u ${way} the whole one: it shows in its place after the first hit (move it onto it: the same position as "${def.whole}")`);
      }
    }
  }
  // ---- a queue: enough people, and its line clear of its counter (a turned counter turns its Queue and Way in points too)
  if (spec.type === "Customers") {
    const people = Array.isArray(def.customers) ? (def.customers as string[]).length : 0, queued = Number(def.queued ?? 0);
    if (queued > people) out.push(`In the queue at the start: ${queued}, but only ${people} customer${people === 1 ? "" : "s"}`);
    // (2026-12-09: Price by kind tuned in Master Cat, nothing changed in the game: with Services set every pet pays its order)
    const listed = (k: string) => typeof def[k] === "string" && (def[k] as string).split(",").some((x) => /\S+\s+\d/.test(x.trim()));
    if (listed("services") && listed("petPrices")) out.push("Price by kind: not used while Services is set (each pet pays its order's sum, Services' prices); it applies only to a pet handed over while no Station offers a service");
    const front = typeof def.queueAt === "string" && def.queueAt ? env.node(abs(def.queueAt)) : undefined;
    const entry = Array.isArray(def.entry) ? (def.entry as string[]).map((p) => env.node(abs(p))).filter((n): n is TransformNode => !!n) : [];
    const counter = env.node(abs(typeof def.counter === "string" && def.counter ? def.counter : path)), cb = counter && box(counter);
    if (front && entry.length && cb) {
      const f = front.getAbsolutePosition(), back = entry[entry.length - 1].getAbsolutePosition().subtract(f); back.y = 0;
      if (back.lengthSquared() > 1e-6) {
        back.normalize();
        const n = Math.max(2, Number(def.maxQueue) || people || 4), sp = Number(def.spacing) || 1.4;
        for (let k = 0; k < n; k++) {
          const p = f.add(back.scale(k * sp));
          if (p.x > cb.min.x - 0.3 && p.x < cb.max.x + 0.3 && p.z > cb.min.z - 0.3 && p.z < cb.max.z + 0.3) { out.push(`The queue runs through its counter (place ${k + 1} is on it): its line goes from Queue front toward the last Way in point; move those out on the open side`); break; }
        }
      }
    }
  }
  // ---- 009's pad look needs its sprites
  if (spec.type === "UnlockPad" && def.look === "sprite" && (!env.ui.has("Node_Outline") || !env.ui.has("Node_Fill"))) out.push(`Look 009's pad: assets/ui has no ${["Node_Outline", "Node_Fill"].filter((n) => !env.ui.has(n)).join(" or ")} (the drawn plate shows instead)`);
  // ---- what enemies attack must have a Health (or hold some)
  if (spec.type === "EnemySpawner" && typeof def.target === "string" && def.target) {
    const t = abs(def.target);
    if (env.node(t) && !env.types(t).includes("Health") && !env.hasUnder(t, "Health")) out.push(`Target "${def.target}" has no Health, nor anything under it: the enemies walk up and stand there`);
  }
  return out;
}
