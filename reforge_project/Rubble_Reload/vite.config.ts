import { defineConfig } from "vite";
// @ts-expect-error plain ES module from the shared kit (no type declarations)
import { kitConfig } from "./kit/build/vite.mjs";
// @ts-expect-error plain ES module from the shared kit (no type declarations)
import { assetsEdit } from "./kit/build/assets-edit.mjs";

// The kit's setup (one chunk, assets as files, `__pkAsset` URLs, WebGL only, the kit's sources as @pk/, edit-save for the
// data files the edit mode writes; the Project panel's asset writes and scenes, assets-edit.mjs, on for the starter and
// the projects made from it: Tyler, 2026-11-04, Q-E-14 B until Will decides). Port 5200: 003 (frozen) keeps 5190.
export default defineConfig(kitConfig({ port: 5200, plugins: [assetsEdit()], editable: { layout: "assets/layout.json", materials: "assets/materials.json", config: "assets/config.json", effects: "assets/effects.json", notes: "assets/notes.json", ui: "assets/ui.json" } }));
