// assets.test.mjs — the kit's glTF loading registers its animation support itself (Will's review, 2026-11-10).
// Babylon 9's glTF loader imports its animation support lazily (a dynamic import) and registers it from there; Vite's
// dependency bundle for a project's live preview can give that lazy module its own copy of the registry, so the loader
// finds nothing for a node's translation and the game stops at its first animated character ("Could not find
// interpolation properties for target path (translation)": Ore Grind Gate 2). Importing glTFLoaderAnimation with the
// loader registers it in the loader's own copy. The failure depends on how Vite splits one project's dependencies and
// cannot be reproduced in one bundle, so this test guards the import itself.
// usage: node --test kit/src/scene/assets.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

test("assets.ts imports the glTF loader's animation support with the loader", () => {
  const src = fs.readFileSync(path.join(import.meta.dirname, "assets.ts"), "utf8");
  const imports = [...src.matchAll(/^import "([^"]+)";/gm)].map((m) => m[1]);
  assert.ok(imports.includes("@babylonjs/loaders/glTF/2.0/glTFLoader"), "the loader");
  assert.ok(imports.includes("@babylonjs/loaders/glTF/2.0/glTFLoaderAnimation"), "its animation support, registered up front");
});
