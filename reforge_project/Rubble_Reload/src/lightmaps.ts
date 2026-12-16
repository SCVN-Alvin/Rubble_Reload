// The scenes' baked lighting (assets/lightmaps/<scene>/: Lightmap-0_comp_shadowmask.png and LightingData.json, made by the
// edit mode's Generate Lighting; kit scene/lightmap.ts). Their own module: the edit mode lays a new bake on itself, so the
// files it writes reload no editor page; any other page (the game, the play-test) reloads to read them again.
export const lightmapFiles = {
  data: import.meta.glob("../assets/lightmaps/**/LightingData.json", { import: "default", eager: true }) as Record<string, unknown>,
  pictures: import.meta.glob("../assets/lightmaps/**/*.png", { query: "?url", import: "default", eager: true }) as Record<string, string>,
};
if (import.meta.hot) import.meta.hot.accept(() => { if (!new URLSearchParams(location.search).has("edit")) location.reload(); });
