// Kit (VID, D-200). Scenarios (assets/scenarios.json): one map, several flows. A video's scenarios are the brief's
// "01. Default Giant Gem", "02. Human Worker"…. A scenario is its config overrides on the shared map and an optional
// opening timeline played before control. (A playable's A/B variants are D-198's: assets/variants, build/variants.mjs.)
// Chosen by ?pkScenario=<id> (the dev server, or the person recording) or at build time (PK_SCENARIO=<id> yarn build, a
// build for one scenario: build/vite.mjs __PK_SCENARIO__).
export interface Scenario { id: string; name: string; config?: Record<string, unknown>; opening?: string }
export interface ScenarioFile { scenarios: Scenario[] }

/** the scenario this page runs: the URL's, else the build's, else none (the map as its data says) */
export function pickScenario(file: ScenarioFile | undefined, search: string, built: string): Scenario | null {
  if (!file?.scenarios?.length) return null;
  const id = new URLSearchParams(search).get("pkScenario") || built;
  return id ? file.scenarios.find((s) => s.id === id) ?? null : null;
}

/** the scenario's overrides onto the project's config (shallow: a key replaces the config's value) */
export function applyScenario(config: Record<string, unknown>, s: Scenario | null) {
  if (!s?.config) return [];
  const changed = Object.keys(s.config).filter((k) => config[k] !== s.config![k]);
  Object.assign(config, s.config);
  return changed;
}
