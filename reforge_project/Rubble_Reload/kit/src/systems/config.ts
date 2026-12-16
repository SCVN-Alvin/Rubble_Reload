// Kit (lifted from 009's config.ts). A project's tunables as data (assets/config.json, written by the edit mode) can be
// overridden from the address: ?key=value for any key the config already has, typed after its current value (numbers,
// "0" / "false" for booleans, strings as given). It is how a reviewer tries a value on the live demo with no build (009:
// Will tried the mining cadence as ?hitInterval=0.4&grindPulse=0.2 before choosing it, D-077).
export function applyUrlOverrides(config: Record<string, unknown>, search = location.search): string[] {
  const p = new URLSearchParams(search), changed: string[] = [];
  for (const [k, v] of p) {
    if (!(k in config)) continue;
    const cur = config[k];
    if (typeof cur === "object" && cur !== null) continue; // arrays and objects stay as authored
    config[k] = typeof cur === "boolean" ? v !== "0" && v !== "false" : typeof cur === "string" ? v : Number(v);
    changed.push(k);
  }
  return changed;
}
