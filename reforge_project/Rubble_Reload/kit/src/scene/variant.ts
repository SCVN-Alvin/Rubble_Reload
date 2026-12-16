// Dev only (a dynamic import behind VARIANT, so never in the shipped file). ?variant=<id> on a game page plays that A/B
// variant (build/variants.mjs): its values are set on the config the game reads, in place, before anything is built from
// it, the way ?option=<name> swaps the data files. A value that no longer fits the settings list is left out and said on
// the console (the Studio's Variants tab names it too); the build refuses such a variant outright.
type Problem = { key: string | null; kind: string; message: string };
type Answer = { ok: boolean; error?: string; variant?: { id: string; name: string; values: Record<string, unknown> }; problems?: Problem[] };

export async function applyVariant(id: string, config: Record<string, unknown>): Promise<string[]> {
  const r = await (await fetch(`/__edit/variant?id=${encodeURIComponent(id)}`, { headers: { "x-pk-edit": "1" } })).json() as Answer;
  if (!r.ok || !r.variant) throw new Error(`variant ${id}: ${r.error}`);
  const bad = new Set((r.problems ?? []).map((p) => p.key));
  const set: string[] = [];
  for (const [k, v] of Object.entries(r.variant.values)) if (!bad.has(k)) { config[k] = v; set.push(k); }
  for (const p of r.problems ?? []) console.warn(`[variant] ${r.variant.name}: ${p.message} (left out)`);
  console.log(`[variant] ${r.variant.name}: ${set.length ? set.map((k) => `${k} ${config[k]}`).join(", ") : "no change"}`);
  return set;
}
