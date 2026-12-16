// sortinglayers.test.mjs — the Sorting Layers window's edit reaches everything that names a layer (the review of
// 2026-11-26: a rename moved the sprites only; the FX particles and the Sprite Masks' ranges stayed on the old name)
import { test } from "node:test";
import assert from "node:assert/strict";
import { layersAfter, remapLayer } from "./sortinglayers.ts";

const edit = { layers: ["Back", "Default", "FX"], renamed: { Effects: "FX" }, removed: ["Old"] };

test("a renamed layer's things follow it, a removed one's go to Default, the rest stay", () => {
  assert.equal(remapLayer("Effects", edit), "FX");
  assert.equal(remapLayer("Old", edit), null);
  assert.equal(remapLayer("Back", edit), "Back");
  assert.equal(remapLayer(null, edit), null);
  assert.equal(remapLayer("Effects", { ...edit, renamed: { Effects: "Default" } }), null);
});

test("sprites, FX particles and mask ranges all move together", () => {
  const before = {
    layers: ["Back", "Default", "Effects", "Old"],
    by: { "Map/Bush": "Effects", "Map/Sign": "Old", "Map/Ground": null },
    fx: { "FX/Sparkle": "Effects", "FX/Dust": "Old", "FX/Smoke": null },
    masks: { "Map/Window": ["Effects", "Old"], "Map/Hole": [null, "Back"] },
  };
  const after = layersAfter(before, edit);
  assert.deepEqual(after.layers, ["Back", "Default", "FX"]);
  assert.deepEqual(after.by, { "Map/Bush": "FX", "Map/Sign": null, "Map/Ground": null });
  assert.deepEqual(after.fx, { "FX/Sparkle": "FX", "FX/Dust": null, "FX/Smoke": null });
  assert.deepEqual(after.masks, { "Map/Window": ["FX", null], "Map/Hole": [null, "Back"] });
  // the state before is untouched (it is the undo step's)
  assert.equal(before.fx["FX/Sparkle"], "Effects");
});

test("an undo step recorded before FX and masks were kept (no fx, no masks) stays without them", () => {
  const after = layersAfter({ layers: null, by: { a: "Effects" } }, edit);
  assert.deepEqual(after, { layers: ["Back", "Default", "FX"], by: { a: "FX" } });
});
