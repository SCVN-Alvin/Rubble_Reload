// Dev only (a dynamic import behind OPTION, so never in the shipped file; D-081 step 4). An option is a named copy of the
// project's data files (layout, materials, config, effects) under assets/options/<name>/, served by the dev server
// (build/vite.mjs, /__edit/opt/*). Opening the project with ?option=<name> replaces the loaded data with that copy, in
// place, before anything is built from it: the same game, the other numbers. The edit mode saves into the option then.
type Obj = Record<string, unknown>;

const replace = (dst: Obj, src: Obj) => { for (const k of Object.keys(dst)) delete dst[k]; Object.assign(dst, src); };

/** the data objects the project loaded (the same objects the game and the edit mode use) */
export interface OptionTargets { layout: Obj; materials: Obj; config: Obj; effects?: Obj }

export async function applyOption(name: string, t: OptionTargets): Promise<void> {
  const r = await (await fetch(`/__edit/opt/get?name=${encodeURIComponent(name)}`, { headers: { "x-pk-edit": "1" } })).json() as { ok: boolean; error?: string } & Partial<Record<keyof OptionTargets, Obj>>;
  if (!r.ok) throw new Error(`option ${name}: ${r.error}`);
  for (const k of ["layout", "materials", "config", "effects"] as const) if (r[k] && t[k]) replace(t[k]!, r[k]!);
  console.log(`[option] ${name}: ${(["layout", "materials", "config", "effects"] as const).filter((k) => r[k]).join(", ")}`);
}
