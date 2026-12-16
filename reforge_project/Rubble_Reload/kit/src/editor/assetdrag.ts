// Kit. An asset dragged out of the Project panel (editor/project.ts), for the places it may land: a texture slot (a
// material's, a particle's), the view and the hierarchy (a mesh placed there). The browser hides a drag's data until the
// drop, so the panel keeps what is dragged here.

/** an asset as the Project panel lists it: `file` its path in the project (assets/…), a mesh's the glb it sits in */
export interface Asset {
  kind: "folder" | "texture" | "ui" | "model" | "mesh" | "audio" | "font" | "env" | "script" | "scene" | "data" | "material" | "prefab" | "anim" | "controller" | "timeline" | "rendertexture" | "other";
  name: string;
  file: string;
  url?: string;
  /** a mesh's model family (its glb's name) */
  family?: string;
}

let dragged: Asset[] = [];
/** what the Project panel drags: one asset, or several (the selected tiles) */
export const dragAsset = (a: Asset | Asset[] | null) => { dragged = a ? (Array.isArray(a) ? a : [a]) : []; };
/** the asset being dragged from the Project panel (the first of several), or null */
export const draggedAsset = (): Asset | null => dragged[0] ?? null;
/** every asset being dragged */
export const draggedAssets = (): Asset[] => dragged;
/** what is dragged, named: a prefab (it is placed alone), else the asset, else how many */
export const dragName = (): string => { const pf = dragged.find((x) => x.kind === "prefab"); return pf ? pf.name : dragged.length > 1 ? `${dragged.length} assets` : dragged[0]?.name ?? ""; };
/** the browser's own drag picture hidden (the Scene view shows the model itself under the pointer, the label elsewhere).
 * A loaded image, kept in the page: Chrome draws a drag image from an element only when it is in the document, so the
 * detached 1 px canvas used before fell back to the tile's own picture over the model (Tyler's recording, 2026-12-01) */
let blank: HTMLImageElement | null = null;
export function hideDragImage(dt: DataTransfer | null) {
  if (!dt) return;
  if (!blank) {
    blank = new Image(1, 1);
    blank.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
    blank.alt = ""; blank.setAttribute("aria-hidden", "true");
    Object.assign(blank.style, { position: "fixed", left: "-10px", top: "-10px", width: "1px", height: "1px", pointerEvents: "none" });
    document.body.append(blank);
  }
  dt.setDragImage(blank, 0, 0);
}
// made as the editor opens, so the image is loaded before the first drag (one not yet loaded is not used either)
if (typeof document !== "undefined") queueMicrotask(() => { try { hideDragImage({ setDragImage() {} } as unknown as DataTransfer); } catch { /* at the first drag */ } });

// the label by the pointer while an asset is dragged where it shows no picture of itself (off the Scene view: the
// Hierarchy, the panels); the browser's own drag picture is hidden for these (project.ts)
let chip: HTMLDivElement | null = null;
/** the label at the pointer (`text` null: hidden) */
export function dragChip(text: string | null, x = 0, y = 0) {
  if (!text) { if (chip) chip.style.display = "none"; return; }
  if (!chip) {
    chip = document.createElement("div");
    chip.style.cssText = "position:fixed;z-index:50;pointer-events:none;display:none;padding:3px 8px;border-radius:4px;background:#2f5a8a;color:#fff;font:12px system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.4);white-space:nowrap";
    document.body.append(chip);
  }
  chip.textContent = text; chip.style.display = "block"; chip.style.left = `${x + 12}px`; chip.style.top = `${y + 10}px`;
}
