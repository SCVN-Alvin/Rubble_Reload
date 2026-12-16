// The project's Render Textures (assets/textures/<name>.renderTexture: Size, Filter Mode; kit scene/rendertex.ts), as text.
// Their own module: the edit mode makes and changes them itself, so a file it writes reloads no editor page; any other
// page (the game, the play-test) reloads to read them again.
export const renderTextureFiles = import.meta.glob("../assets/textures/**/*.renderTexture", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
if (import.meta.hot) import.meta.hot.accept(() => { if (!new URLSearchParams(location.search).has("edit")) location.reload(); });
