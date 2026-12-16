// The project's data and asset URLs: layout and material data (JSON) and the generated manifest of everything under assets/
// (the kit's build/gen-manifest.mjs).
import layoutJson from "../assets/layout.json";
import materialsJson from "../assets/materials.json";
import effectsJson from "../assets/effects.json";
import type { Layout } from "@pk/scene/layout";
import type { MaterialDef } from "@pk/scene/materials";
import type { EffectFile } from "@pk/fx/effectdata";
export { modelsUrls, texturesUrls, envUrls, uiUrls, audioUrls, fontsUrls, riggedModels } from "./assets.manifest";

export const layout = layoutJson as unknown as Layout;
export const materialDefs = materialsJson as unknown as Record<string, MaterialDef>;
export const effectsFile = effectsJson as unknown as EffectFile;
/** the Animation window's clips and Animator Controllers (assets/animations, Unity's .anim and .controller), as text */
export const animationFiles = import.meta.glob("../assets/animations/**/*.{anim,controller,timeline}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
/** the screen UI's placement per orientation (assets/ui.json, the play-test's UI tuning; none: as the code puts it) */
export const screenUiFile = Object.values(import.meta.glob("../assets/ui.json", { import: "default", eager: true }))[0] as import("@pk/ui/screenui").UiFile | undefined;
/** render quality (assets/render.json, VID): a video's Draft and Hero, or a playable's own effects; none: as drawn */
export const renderFile = Object.values(import.meta.glob("../assets/render.json", { import: "default", eager: true }))[0] as import("@pk/scene/quality").RenderFile | undefined;
/** scenarios (assets/scenarios.json, VID): a video's flows on one map (A/B variants are assets/variants); none: the map as its data says */
export const scenariosFile = Object.values(import.meta.glob("../assets/scenarios.json", { import: "default", eager: true }))[0] as import("@pk/scene/scenarios").ScenarioFile | undefined;
/** shots and event keys (assets/shots.json, VID), written by the AI from the brief's cheat-key table */
export const shotsFile = Object.values(import.meta.glob("../assets/shots.json", { import: "default", eager: true }))[0] as import("@pk/systems/shots").ShotsFile | undefined;
