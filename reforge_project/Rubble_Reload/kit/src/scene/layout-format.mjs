// The layout file's text form: one node, prefab node or zone per line, so an edit shows as the lines it changed. Shared
// by the edit mode's save and a project's seed scripts (plain JS: Node runs it as it is). Parsing is plain JSON.
/** @param {Record<string, unknown>} layout */
export function formatLayout(layout) {
  const lines = (arr) => "[\n" + arr.map((v) => " " + JSON.stringify(v)).join(",\n") + "\n]";
  const parts = Object.entries(layout).map(([k, v]) => {
    if (Array.isArray(v)) return JSON.stringify(k) + ": " + lines(v);
    if ((k === "prefabs" || k === "prefabComponents") && v && typeof v === "object") return JSON.stringify(k) + ": {\n" + Object.entries(v).map(([id, list]) => JSON.stringify(id) + ": " + lines(list)).join(",\n") + "\n}";
    return JSON.stringify(k) + ": " + JSON.stringify(v);
  });
  return "{\n" + parts.join(",\n") + "\n}\n";
}
