// Kit. The edit mode's Project panel, Unity's Project window: the project's assets/ as a folder tree and a grid (or a
// list, the size slider at its left end), under the view between the hierarchy and the inspector, its height dragged at
// its top edge, folded to its header. A glb opens like a folder onto its meshes. A click selects (the footer gives the
// path, size and what uses it; the preview under the Inspector shows it: a mesh turning, a texture's pixels and size),
// a double-click opens a folder (or a scene: assets/scenes, each a layout of its own, one open at a time); a mesh, or a whole model (a group of its meshes), dragged onto the view or a hierarchy
// row is placed
// there, a texture onto a texture slot sets it (editor/assetdrag.ts). With the dev server's asset endpoints on
// (build/assets-edit.mjs) it also imports (files dropped from the desktop, or Import), renames (F2) and deletes (Delete),
// each a version in the Studio (D-103); without them those say why not. The files are the project's manifest's and its
// data files (files()), read as the panel opens: a file added or removed shows after the reload Vite makes for it.
import { ask, askChoice, askText, type AskExtra } from "./ask";
import { skeletonsOfGlb, mapHumanoid, defaultRig, REQUIRED, type RigFile } from "./humanoid";
import { clipsOfGlb } from "./glbclips";
import type { KeyClip } from "../scene/keyclips";
import { dragAsset, type Asset, draggedAssets, hideDragImage } from "./assetdrag";
import { saveDone } from "./studio";
import type { DockApi } from "./floatwin";
import { AssetPreview, PREVIEW_CSS, type MaterialSource, type PrefabView } from "./assetpreview";
import { meshThumb, prefabThumb } from "./meshthumb";
import { editHeaders } from "./editpage";
import { glbMaterialNames, glbOwnMaterials, renameGlbMaterials, stripGlbImages } from "./libglb";
import { importSettings } from "./importsettings";
import { vfxObjects, type VfxObject } from "./libvfx";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Material } from "@babylonjs/core/Materials/material";

/** the manifest's groups (build/gen-manifest.mjs): folder → extension */
const GROUPS: Record<string, string> = { models: "glb", textures: "webp", ui: "webp", fonts: "woff", audio: "mp3", env: "env" };
/** the data files a kit project may hold in assets/ */
const DATA = ["layout", "materials", "effects", "config", "config.spec", "notes", "provenance", "ship-images"];
/** the project's asset files (path → URL), read when the panel opens: its manifest (src/assets.manifest.ts, the files the
 * game loads) through the dev server, and the data files there. Not import.meta.glob: its URL imports would put every
 * file in the shipped build, though the edit mode is not in it */
async function files(): Promise<Map<string, string>> {
  const out = new Map<string, string>(), manifest = "/src/assets.manifest.ts";
  try {
    const m = await import(/* @vite-ignore */ manifest) as Record<string, Record<string, string> | undefined>;
    // the file's place from its URL (the dev server serves it where it is: a texture in assets/textures/FX/ too)
    for (const [dir, ext] of Object.entries(GROUPS)) for (const [n, url] of Object.entries(m[`${dir}Urls`] ?? {})) {
      const at = decodeURIComponent(new URL(url, location.href).pathname).replace(/^\//, "");
      out.set(at.startsWith(`assets/${dir}/`) && at.endsWith(`/${n}.${ext}`) ? at : `assets/${dir}/${n}.${ext}`, url);
    }
  } catch { /* no manifest: its folders empty */ }
  // (a missing file answers the page itself: text/html)
  await Promise.all(DATA.map(async (d) => { const r = await fetch(`/assets/${d}.json`, { method: "HEAD" }).catch(() => null); if (r?.ok && /json/.test(r.headers.get("content-type") ?? "")) out.set(`assets/${d}.json`, `/assets/${d}.json`); }));
  return new Map([...out].sort((a, b) => a[0].localeCompare(b[0])));
}
/** each folder the manifest reads: what it holds */
const KIND: Record<string, Asset["kind"]> = { textures: "texture", ui: "ui", models: "model", audio: "audio", fonts: "font", env: "env", scripts: "script", scenes: "scene" };
/** the Animation window's files (assets/animations): Unity's .anim clips and .controller Animator Controllers */
const ANIM_KIND: Record<string, Asset["kind"]> = { anim: "anim", controller: "controller", timeline: "timeline" };
/** each group's file extension (as the manifest and the asset endpoints take it) */
const EXT_OF: Record<string, string> = { textures: "webp", ui: "webp", models: "glb", audio: "mp3", fonts: "woff", env: "env", scripts: "js" };
/** where an imported file goes by its extension (a folder the panel shows takes its own kind first) */
const BY_EXT: [RegExp, string][] = [[/\.(png|jpe?g|webp|tga|bmp|gif)$/i, "textures"], [/\.(glb|fbx)$/i, "models"], [/\.mp3$/i, "audio"], [/\.(woff|ttf|otf)$/i, "fonts"], [/\.env$/i, "env"], [/\.js$/i, "scripts"], [/\.json$/i, "scenes"]];
/** the folders shown even when empty: assets/scripts keeps .js files (the game runs its code from src/ only; the manifest
 * does not list it: its files come from the dev server's asset endpoints, GET /__assets/list) */
const ALWAYS = ["assets/scripts", "assets/scenes", "assets/animations"];
/** the materials folder (not on disk: the materials of assets/materials.json, Unity's Materials folder) */
const MATS = "assets/materials";
/** the prefabs folder (not on disk either: the prefabs of the layout's own `prefabs`, Unity's .prefab files) */
const PREFABS = "assets/prefabs";
/** the VFX folder: the layout's FX prefabs (a prefab with a Particle System inside), as the Prefabs folder lists all of
 * them; the Asset Library's VFX come in here, each a prefab of its FX objects (editor/libvfx.ts) */
const VFX = "assets/vfx";
/** the AI's originals from the Asset Library (D-208): listed by the dev server, never loaded by the game */
const LIBRARY = "assets/library";
/** the assets folders' shown names (the disk keeps the kit's): a capital first, no short forms, ui as Sprites */
const SHOWN: Record<string, string> = { [LIBRARY]: "Library originals", "assets/vfx": "VFX", "assets/env": "Environment", "assets/materials": "Materials", "assets/prefabs": "Prefabs", "assets/models": "Models", "assets/scenes": "Scenes", "assets/scripts": "Scripts", "assets/animations": "Animations", "assets/textures": "Textures", "assets/ui": "Sprites", "assets/fonts": "Fonts", "assets/audio": "Audio" };
const byLabel = (a: string, b: string) => (SHOWN[a] ?? a.split("/").pop()!).localeCompare(SHOWN[b] ?? b.split("/").pop()!);
/** the folders that stay: the ones the game's manifest reads, the editor's own (scenes, scripts) and the materials */
/** the folders whose first tile opens the Asset Library on what they hold (Tyler, 2026-11-22: Models had it, Materials and
 * Textures did not): the library opens on that kind alone, and what is chosen lands in that folder */
type LibKind = "model" | "material" | "texture" | "vfx";
const LIB_FOLDERS: Record<string, { kind: LibKind; what: string; into: string }> = {
  "assets/models": { kind: "model", what: "the models of the Unity playables", into: "assets/models" },
  [MATS]: { kind: "material", what: "the Unity playables' materials (each made in materials.json, with its base texture)", into: "assets/materials.json" },
  "assets/textures": { kind: "texture", what: "the Unity playables' textures", into: "assets/textures" },
  [VFX]: { kind: "vfx", what: "the Unity playables' particle effects (each made a prefab of FX objects, its textures to Textures)", into: "assets/vfx" },
};
const FIXED = new Set(["assets/textures", "assets/ui", "assets/models", "assets/audio", "assets/fonts", "assets/env", "assets/scripts", "assets/scenes", "assets/animations", MATS, PREFABS, VFX]);

/** a replacement asked of the Asset Library: the objects, what they use now (its kind: null takes any) and a label */
export interface LibReplace { kind: "model" | "material" | "texture" | null; paths: string[]; label: string; old?: string; materials?: string[] }
/** what came of it: the model's glb (family), the material made, the texture imported */
export interface LibReplaced extends LibReplace { family?: string; texture?: string; material: string | null; said: string }
export interface ProjectHost {
  /** each model family's mesh names (the loaded glbs) */
  meshes(): Map<string, string[]>;
  /** a loaded mesh (the preview copies its geometry) and the material the scene draws it with (a copy's), if any */
  mesh(family: string, name: string): { mesh: Mesh; material: Material | null } | null;
  /** the scene a material's preview sphere is drawn in, and its materials */
  materialSource?: MaterialSource;
  /** what uses an asset, as short lines ("Map/Props/Crate A", "material M_WoodBox") */
  usedBy(a: Asset): string[];
  /** select the scene objects that use it (a mesh, a model, a texture through its materials): how many */
  selectUsers(a: Asset): number;
  /** a mesh (or a whole model: a group of its meshes) dropped on the view (a point on it) or on a hierarchy row
   * (`under`): placed there */
  place(a: Asset, at: { x: number; y: number } | null, under: string | null): void;
  status(msg: string): void;
  /** why the edit mode may not write now (the agent's lock, another page, unsaved edits), or null */
  holdWrites(): string | null;
  /** edits not saved yet; and a save of them (true once nothing is left unsaved) */
  unsaved(): boolean;
  save(): Promise<boolean>;
  /** the project's materials (assets/materials.json): the Project panel's materials folder, one asset each (Unity's .mat) */
  materials(): { name: string; color?: number[]; tex?: string | null }[];
  /** a new material (a copy of `base`, one on the texture `tex`, or a plain one), named by the project's rule
   * (M_<texture>), saved at once; its name, or null */
  /** the material of materials.json made from this source line before (null: none) */
  materialFrom?(source: string): string | null;
  /** whether a model's glb is loaded in this page (its meshes can be placed) */
  hasFamily?(family: string): boolean;
  /** the Asset Library's replacement done on the objects (their mesh, material or texture) */
  libraryReplace?(r: LibReplaced): Promise<void>;
  /** made: a ready definition and its name (the Asset Library's reading of a Unity material) */
  createMaterial(base: string | null, tex?: string | null, made?: { name: string; def: Record<string, unknown>; exact?: boolean }): Promise<string | null>;
  /** a click on a material: the Material tab shows it, to edit */
  showMaterial(name: string): void;
  /** the layout's prefabs (and variants): the Project panel's Prefabs folder, one asset each */
  prefabs?(): { name: string; uses: number; variantOf?: string; keptFrom?: string; fx?: boolean }[];
  /** a VFX of the Asset Library made a prefab of its FX objects (editor.ts): its id, or null when not made */
  makeVfxPrefab?(name: string, objects: VfxObject[]): Promise<string | null>;
  /** every instance of a kept copy put back on the prefab it came from */
  updateKept?(id: string): void;
  /** a prefab's preview under the Inspector: the objects of one instance of it (assetpreview.ts) */
  prefabView?(name: string): PrefabView | null;
  /** a prefab opened for editing (its first instance unpacked, Unity's Prefab Mode): its instance's path, or null */
  openPrefab?(name: string): string | null;
  /** a mesh or a model put on the selected objects: each keeps its name, place, children and components */
  putOnSelection?(a: Asset): void;
  /** why that cannot be done now (null: it can) */
  putOnWhy?(): string | null;
  /** a prefab renamed: its instances, variants and kept copies follow */
  renamePrefab?(id: string, to: string): Promise<boolean>;
  /** a prefab deleted (only one no instance stands on) */
  deletePrefab?(id: string): void;
  /** a prefab's instances selected (its tile's double-click, Select Objects Using It): how many */
  selectPrefab?(id: string): number;
  /** renamed in materials.json and on every object using it, saved at once */
  renameMaterial(from: string, to: string): Promise<boolean>;
  /** taken out of materials.json when nothing uses it, saved at once */
  deleteMaterial(name: string): Promise<boolean>;
  /** what an Animation window's file holds (a controller's clips, a clip's properties), as lines for the preview */
  describeAnim?(file: string): string[];
  /** a character's rig saved (assets/models/<rig>.rig.json) or removed (null), the skeleton drawn again from it */
  saveRig?(rig: string, file: RigFile | null): Promise<boolean>;
  /** a model's clips written as clips of the project's own (assets/animations/<folder>/<name>.anim; a name another clip
   * has gets a number); each one written (its name, the model's if renamed), or null when nothing could be */
  saveClips?(folder: string, clips: KeyClip[]): Promise<{ name: string; from: string; renamed: boolean }[] | null>;
  /** a double-click on an animation file: the object playing it selected, the Animation window on it */
  openAnim?(file: string): void;
  /** the Animation window's files made in the editor and not saved yet (their paths): shown in their folder, marked so */
  pendingAnim?(): string[];
  /** the project's files listed (read again): what offers its images and fonts (the Inspector's fields) shows them now */
  listed?(): void;
  /** the ones taken out in the editor (deleted, renamed) and still on disk until the next Save: not listed */
  goneAnim?(): string[];
  /** Unity's Create, Duplicate, Rename and Delete of .anim and .controller assets, in the editor (one undo step each, kept
   * for Save); an error says why not */
  /** Unity's Render Textures (assets/textures/<name>.renderTexture, scene/rendertex.ts): listed, made, opened (their
   * Inspector: Size, Filter Mode) and deleted, each written at once (as Unity's asset); an error says why not */
  renderTextures?: {
    files(): string[];
    create(name: string, dir: string): Promise<{ file?: string; error?: string }>;
    open(file: string): void;
    remove(file: string): Promise<string | null>;
  };
  animFiles?: {
    create(ext: "anim" | "controller" | "timeline", name: string, dir: string): { file?: string; error?: string };
    duplicate(file: string): { file?: string; error?: string };
    rename(file: string, to: string): string | null;
    remove(file: string): string | null;
  };
}
/** something the project has that can be put in the scene (the Basic editor's Add tab, sceneassets.ts): a model's mesh,
 * or a prefab. Its picture is the Project panel's own, drawn and kept by the same caches. */
export interface Placeable { kind: "mesh" | "prefab"; name: string; family?: string; file: string; thumb(): Promise<string | null> }

export interface ProjectPanel {
  el: HTMLElement;
  /** a file shown and marked (pinged) in the panel; false when no folder holds it */
  reveal(file: string): boolean;
  /** a folder shown in the panel (its tab, opened); false when there is no such folder */
  showFolder(dir: string): boolean;
  /** the files listed again (a file made, saved or taken out) */
  refresh(): void;
  /** a material's tile shown and marked in the Project panel (Unity's ping); false when no folder holds it */
  pingMaterial(name: string): boolean;
  /** a model's mesh shown and marked in the Project panel (Unity's ping of a Mesh Filter's mesh): its tile in the model's
   * folder, else the model's own; false when no folder holds it */
  pingMesh(family: string, name: string): boolean;
  /** before a save that writes the layout: an untitled layout is named and kept as a scene in assets/scenes (asked) */
  beforeSave(): Promise<void>;
  /** the panel's tabs, where the Animation and Animator windows dock (floatwin.ts) */
  dock: DockApi;
  /** the menu bar's Assets and File items (as the panel's own Import, Create and scene menu do them) */
  importAssets(): void;
  /** the Asset Library: the Unity playables' models to browse and import */
  openLibrary(): void;
  /** the Asset Library opened to replace an asset on objects (Replace Asset…, the Scene Assets window) */
  replaceFromLibrary(r: LibReplace): void;
  /** every file the panel shows (the ⌘K search), and one of them shown in it */
  allAssets(): { file: string; name: string; kind: string }[];
  /** what the project has to put in the scene: every model's meshes and every prefab, by name */
  placeables(): Placeable[];
  /** why the Asset Library cannot bring files into this project at all (its dev server writes no asset file), else null */
  libraryOff(): string | null;
  saveSceneAs(): void;
  /** the open scene's name (assets/scenes/<name>.json; null: an untitled layout) */
  openScene(): string | null;
  newFolder(): void;
  newMaterial(): void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const ICON: Record<string, string> = {
  folder: '<path fill="currentColor" d="M2 4h5l1.5 2H14v7H2z"/>', folderEmpty: '<path d="M2 4h5l1.5 2H14v7H2z"/>', model: '<path fill="currentColor" fill-opacity=".28" d="M1.5 3.5h5l1.5 2h6.5v8h-13z"/><path d="M1.5 3.5h5l1.5 2h6.5v8h-13z"/><path stroke="#cfe3f7" d="M8 7l2.3 1.3v2.6L8 12.2l-2.3-1.3V8.3z M5.7 8.3L8 9.6l2.3-1.3 M8 9.6v2.6"/>',
  mesh: '<path stroke="#86b6e6" d="M8 2l5.5 3v6L8 14l-5.5-3V5z M2.5 5L8 8l5.5-3 M8 8v6"/>', audio: '<path d="M4 6h2l3-3v10l-3-3H4z M11 5.5a3 3 0 010 5"/>',
  font: '<path d="M4 13L8 3l4 10 M5.5 9h5"/>', env: '<circle cx="8" cy="8" r="5.5"/><path d="M2.5 8h11 M8 2.5c-2 2-2 9 0 11 M8 2.5c2 2 2 9 0 11"/>',
  data: '<path d="M4 2h6l3 3v9H4z M10 2v3h3 M6 8h5 M6 10.5h5"/>', library: '<path d="M2.5 3h3v10h-3z M6.5 3h3v10h-3z"/><path d="M10.6 3.6l2.8-.8 2.1 9.6-2.8.8z"/>', material: '<circle cx="8" cy="8" r="5.5" fill="currentColor" fill-opacity=".85"/><path d="M5 6a3.5 3.5 0 013-1.5" stroke="#fff" stroke-opacity=".6"/>', scene: '<path d="M2.5 3.5h11v9h-11z"/><path stroke="#86b6e6" d="M2.5 10l3-3 2.5 2.5L10 7.5l3.5 3"/><circle cx="11" cy="5.5" r="1"/>', script: '<path d="M4 2h6l3 3v9H4z M10 2v3h3"/><path stroke="#e6c35c" d="M7 8.5L5.5 10 7 11.5 M9.5 8.5L11 10l-1.5 1.5"/>',
  anim: '<path d="M2.5 3.5h11v9h-11z"/><path stroke="#7bd88f" d="M4 10.5c2-5 4-5 5.5-2s2.5 1 3-2"/><path fill="#e8ecef" stroke="none" d="M4 9.6l.9.9-.9.9-.9-.9z M9.5 7.6l.9.9-.9.9-.9-.9z"/>',
  timeline: '<path d="M2 4h7 M5 8h8 M3 12h5"/><path stroke="#e08a3a" d="M11 2.5v11"/>',
  rendertexture: '<rect x="2" y="3" width="12" height="10" rx="1"/><path stroke="#6fb3f0" d="M5 10.5l2.5-3 2 2 1.5-1.5 1.5 2.5"/><circle cx="11" cy="6" r="1" fill="#6fb3f0" stroke="none"/>',
  prefab: '<path stroke="#6fb3f0" d="M8 1.8l5.6 3v6.4L8 14.2l-5.6-3V4.8z M2.4 4.8L8 7.9l5.6-3.1 M8 7.9v6.3"/><path fill="#6fb3f0" stroke="none" d="M8 1.8l5.6 3-2 1.1L6 2.9z"/>',
  controller: '<path d="M2 4.5h4.5v3H2z M9.5 4.5H14v3H9.5z M5.75 10.5h4.5v3h-4.5z"/><path stroke="#e08a3a" d="M6.5 6h3 M4.3 7.5L7 10.5 M11.7 7.5L9 10.5"/>', other: '<path d="M4 2h6l3 3v9H4z"/>',
};
const icon = (k: string) => `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round">${ICON[k] ?? ICON.other}</svg>`;

const CSS = `
.ed-proj { left: var(--ed-left); right: var(--ed-right); bottom: 24px; height: var(--ed-dock); display: flex; flex-direction: column; border-top: 1px solid #3d464f; z-index: 11; }
.ed-proj .ph { flex: none; height: 26px; display: flex; align-items: center; gap: 6px; padding: 0 6px; border-bottom: 1px solid #3d464f; min-width: 0; }
.ed-proj .ph .fold { padding: 0 4px; background: none; border: 0; color: #c9d1d8; }
.ed-proj .ph .title { font-weight: 600; color: #f0c65a; }
.ed-proj .dtabs { display: flex; align-items: stretch; align-self: stretch; gap: 1px; flex: none; }
.ed-proj .dtabs > span { display: flex; align-items: center; gap: 5px; padding: 0 9px; cursor: pointer; color: #9aa5b0; font-weight: 600; border-bottom: 2px solid transparent; user-select: none; white-space: nowrap; }
.ed-proj .dtabs > span:hover { color: #e8ecef; background: #232a31; } .ed-proj .dtabs > span.on { color: #f0c65a; border-bottom-color: #f0c65a; }
.ed-proj .dtabs > span .dx { color: #6f7b86; font-weight: 400; padding: 0 2px; border-radius: 2px; } .ed-proj .dtabs > span .dx:hover { color: #e8ecef; background: #3d464f; }
.ed-proj .pdock { flex: 1; min-height: 0; display: none; flex-direction: column; }
.ed-proj .pdock > * { flex: 1; min-height: 0; }
.ed-proj.dock-target { box-shadow: inset 0 0 0 2px #4fa3ff; } .ed-proj.dock-target .ph { background: #1d3550; }
.ed-proj .crumbs { display: flex; align-items: center; gap: 2px; min-width: 60px; overflow: hidden; white-space: nowrap; color: #9aa5b0; flex: 1; }
.ed-proj .crumbs span { cursor: pointer; padding: 0 2px; border-radius: 3px; } .ed-proj .crumbs span:hover { background: #2c333a; color: #e8ecef; }
.ed-proj .crumbs span:last-child { color: #e8ecef; font-weight: 600; }
.ed-proj .ph input.q { flex: 0 1 140px; min-width: 50px; }
.ed-proj .ph input.zoom { flex: 0 1 70px; min-width: 30px; padding: 0; }
.ed-proj .ph button { flex: none; }
.ed-proj .pb { flex: 1; display: flex; min-height: 0; }
.ed-proj .ptree { width: 170px; flex: none; overflow: auto; border-right: 1px solid #3d464f; padding: 3px 0; user-select: none; }
.ed-proj .ptree div { display: flex; align-items: center; gap: 4px; padding: 1px 6px; cursor: pointer; white-space: nowrap; }
.ed-proj .ptree div:hover { background: #262d34; } .ed-proj .ptree div.sel { background: #3a4552; }
.ed-proj .ptree svg, .ed-proj .tile svg { width: 14px; height: 14px; flex: none; color: #c9a54a; }
.ed-proj .pgrid { flex: 1; overflow: auto; padding: 6px; display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--tile, 72px), 1fr)); gap: 6px; align-content: start; outline: none; }
.ed-proj .pgrid.list { display: flex; flex-direction: column; gap: 0; padding: 2px 0; }
.ed-proj .pgrid.drop { box-shadow: inset 0 0 0 2px #d39a1c; }
.ed-proj .tile { display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 4px 2px; border-radius: 4px; cursor: default; min-width: 0; user-select: none; }
.ed-proj .tile .pic { width: var(--tile, 72px); max-width: 100%; aspect-ratio: 1; display: flex; align-items: center; justify-content: center; background: #12161a center/contain no-repeat; border-radius: 3px; }
.ed-proj .tile .pic svg { width: 46%; height: 46%; }
.ed-proj .tsel { font: inherit; font-size: 11px; color: inherit; background: #12161a; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 2px; max-width: 110px; }
.ed-proj .tile .sz { font-size: 10px; color: #8a96a3; line-height: 1.1; }
.ed-proj .list .tile .sz { margin-left: auto; padding-left: 8px; }
.ed-proj .budget { position: relative; display: flex; align-items: center; min-width: 150px; height: 18px; margin-left: 6px; border: 1px solid #3d464f; border-radius: 3px; background: #12161a; cursor: pointer; overflow: hidden; font-size: 11px; }
.ed-proj .budget .bar { position: absolute; left: 0; top: 0; bottom: 0; background: #2f6b3a; }
.ed-proj .budget.warn .bar { background: #8a6a14; } .ed-proj .budget.over .bar { background: #8a2a2a; }
.ed-proj .budget .t { position: relative; padding: 0 6px; white-space: nowrap; color: #e8ecef; }
.ed-proj .tile .pic { position: relative; }
.ed-proj .tile .pic img.th { width: 100%; height: 100%; object-fit: contain; display: block; }
.ed-proj .tile .pic .kindmark { position: absolute; right: 3px; bottom: 3px; width: 16px; height: 16px; color: #8ec2ff; background: rgba(18, 22, 26, .8); border-radius: 3px; display: flex; }
.ed-proj .tile .pic .kindmark svg { width: 100%; height: 100%; }
.ed-proj .list .tile .pic .kindmark { display: none; }
.ed-proj .tile .pic .ball { width: 62%; height: 62%; border-radius: 50%; background: #ccc center/220% repeat; background-blend-mode: multiply; box-shadow: inset -6px -8px 14px rgba(0,0,0,.45), inset 4px 4px 8px rgba(255,255,255,.18); }
.ed-proj .list .tile .pic .ball { width: 12px; height: 12px; box-shadow: none; }
.ed-proj .tile .nm { font-size: 11px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ed-proj .tile.sel { background: #2f5a8a; }
.ed-proj .tile.lib { cursor: pointer; } .ed-proj .tile.lib .pic { background: #1c2a3a; border: 1px dashed #4f7fb0; } .ed-proj .tile.lib .pic svg { color: #8ec2ff; }
.ed-proj .tile.lib .nm { color: #8ec2ff; } .ed-proj .tile.lib:hover .pic { background: #22344a; }
.ed-proj .tile.drop-into, .ed-proj .ptree div.drop-into { outline: 2px solid #e0b84a; outline-offset: -2px; background: #3a3420; }
.ed-proj .tile.ping { animation: ed-ping 1.2s ease-out; } @keyframes ed-ping { 0%, 40% { box-shadow: 0 0 0 2px #e0b84a; } 100% { box-shadow: 0 0 0 2px transparent; } }
.ed-proj .tile.open .nm { font-weight: 700; color: #f0c65a; }
.ed-proj .tile.pending .pic { opacity: .55; outline: 1px dashed #6f7b86; outline-offset: -3px; } .ed-proj .tile.pending .nm { font-style: italic; color: #9aa5b0; }
.ed-left .scene-row { display: flex; align-items: center; gap: 5px; margin: 0 6px 2px; padding: 3px 6px; border-radius: 3px; background: #252b31; font-weight: 600; color: #e8ecef; cursor: pointer; user-select: none; white-space: nowrap; overflow: hidden; }
.ed-left .scene-row:hover { background: #2c343c; } .ed-left .scene-row svg { width: 14px; height: 14px; flex: none; color: #c9a54a; }
.ed-left .scene-row input.rn { flex: 1; min-width: 0; font: inherit; color: #e8ecef; background: #1b2026; border: 1px solid #4a90d9; border-radius: 2px; padding: 0 3px; }
.ed-left .scene-row .arrow { width: 10px; color: #8a96a3; font-weight: 400; } .ed-left .scene-row .nm { overflow: hidden; text-overflow: ellipsis; }
.ed-proj .ph .scene { flex: none; color: #9aa5b0; cursor: pointer; padding: 0 4px; border-radius: 3px; white-space: nowrap; } .ed-proj .ph .scene:hover { background: #2c333a; color: #e8ecef; } .ed-proj .tile:hover:not(.sel) { background: #262d34; }
.ed-proj .list .tile { flex-direction: row; padding: 1px 8px; border-radius: 0; gap: 6px; }
.ed-proj .list .tile .pic { width: 16px; height: 16px; aspect-ratio: auto; background-color: transparent; } .ed-proj .list .tile .pic svg { width: 14px; height: 14px; }
.ed-proj .tile input.rn { width: 100%; font-size: 11px; }
.ed-proj .pf { flex: none; height: 20px; display: flex; align-items: center; gap: 10px; padding: 0 8px; border-top: 1px solid #3d464f; color: #9aa5b0; font-size: 11px; white-space: nowrap; overflow: hidden; }
.ed-proj .pf .path { color: #c9d1d8; overflow: hidden; text-overflow: ellipsis; }
.ed-proj .empty { color: #8a96a3; padding: 10px; }
.ed-proj .libnote { grid-column: 1 / -1; flex: 1 1 100%; width: 100%; box-sizing: border-box; color: #c9d1d8; background: #20262c; border: 1px solid #2c333a; border-radius: 4px; padding: 6px 8px; margin-bottom: 4px; line-height: 1.4; }
.ed-proj.folded .pb, .ed-proj.folded .pf { display: none; }
.ed-dock-split { position: fixed; z-index: 12; left: var(--ed-left); right: var(--ed-right); height: 6px; bottom: calc(24px + var(--ed-dock) - 3px); cursor: row-resize; }
.ed-dock-split:hover, .ed-dock-split.drag { background: rgba(211, 154, 28, .35); }
`;

/** the panel's height and whether it is open, kept per browser (a convenience: none saved is the default) */
const DOCK_KEY = "pk-edit-dock", UNSENT = "pk-assets-unsent", CARRY = "pk-assets-msg", REVEAL = "pk-assets-reveal";
const HEAD = 26, MIN_H = 110, MIN_VIEW = 160;

/** the asset tree from the files Vite sees: folder path → its folders and files */
function index(all: Map<string, string>, meshes: Map<string, string[]>, mats: { name: string }[] = [], dirs: string[] = [], prefabs: { name: string; uses: number; variantOf?: string; fx?: boolean }[] = []) {
  const folders = new Map<string, { dirs: Set<string>; files: Asset[] }>();
  const at = (p: string) => { let f = folders.get(p); if (!f) { f = { dirs: new Set(), files: [] }; folders.set(p, f); } return f; };
  at("assets");
  for (const d of dirs) { const parts = d.split("/"); for (let i = 1; i < parts.length; i++) at(parts.slice(0, i).join("/")).dirs.add(parts.slice(0, i + 1).join("/")); at(d); }
  // the materials folder: each material of assets/materials.json as an asset of its own (the file stays one: the game reads it)
  at("assets").dirs.add(MATS); const mf = at(MATS);
  for (const m of mats) mf.files.push({ kind: "material", name: m.name, file: `${MATS}/${m.name}` });
  // the prefabs folder: each prefab of the layout (Tyler: "prefab này đang nằm ở folder nào?" — in no folder before, they
  // live inside assets/layout.json), as the materials do
  at("assets").dirs.add(PREFABS); const pf = at(PREFABS);
  for (const x of prefabs) pf.files.push({ kind: "prefab", name: x.name, file: `${PREFABS}/${x.name}` });
  // the VFX folder: the FX prefabs again (a prefab is in one place in the layout: these are the same prefabs, shown by kind)
  at("assets").dirs.add(VFX); const vf = at(VFX);
  for (const x of prefabs) if (x.fx) vf.files.push({ kind: "prefab", name: x.name, file: `${VFX}/${x.name}` });
  for (const d of ALWAYS) { at(d); at("assets").dirs.add(d); }
  for (const [file, url] of all) {
    const parts = file.split("/"), name = parts.pop()!, dir = parts.join("/");
    for (let i = 1; i < parts.length; i++) at(parts.slice(0, i).join("/")).dirs.add(parts.slice(0, i + 1).join("/"));
    const top = parts[1], base = name.replace(/\.[^.]+$/, ""), ext = name.slice(base.length + 1);
    // a group's own kind in the folders inside it too (Models/Characters holds models), its scenes at its top only
    // assets/library: the AI's originals from the Asset Library (D-208), not loaded by the game: files to look at, not to
    // place (their converted copies in Models / Textures / Audio are)
    const kind: Asset["kind"] = ext === "renderTexture" ? "rendertexture" : top === "library" ? "other" : top === "animations" && ANIM_KIND[ext] ? ANIM_KIND[ext] : KIND[top] && (parts.length === 2 || (top !== "scenes" && EXT_OF[top] === ext)) ? KIND[top] : ext === "json" ? "data" : /^(webp|png|jpg)$/.test(ext) ? "texture" : "other";
    at(dir).files.push({ kind, name: kind === "data" || kind === "other" ? name : base, file, url });
    // a glb opens onto its meshes, as a folder of its own
    if (kind === "model") { const f = at(file); for (const m of meshes.get(base) ?? []) f.files.push({ kind: "mesh", name: m, file, family: base }); }
  }
  return folders;
}

export function buildProject(host: ProjectHost): ProjectPanel {
  const style = el("style"); style.textContent = CSS + PREVIEW_CSS; document.head.append(style);
  const root = document.documentElement.style;
  const dock = { h: 220, open: true, zoom: 72, pv: 240, pvOpen: true };
  try { Object.assign(dock, JSON.parse(localStorage.getItem(DOCK_KEY) ?? "{}")); } catch { /* the defaults */ }
  const keep = () => { try { localStorage.setItem(DOCK_KEY, JSON.stringify(dock)); } catch { /* not kept */ } };
  // its height on <html>: --ed-dock the panel, --ed-bottom what the view leaves below it (the status bar and the panel)
  const PV_HEAD = 25, PV_MIN = 90;
  // with no asset chosen in the Project panel there is nothing to preview: the Preview keeps only its header, so the
  // Inspector above it has the column (Tyler, 2026-11-25: the Sprite Renderer and Add Component were under a half-height
  // "Select an asset to preview it"); it opens again at its own height when an asset is chosen, or when its header is
  // clicked (the fold the user chose is kept apart: `dock.pvOpen`)
  let hasPv = false, pvForce = false;
  const pvShown = () => dock.pvOpen && (hasPv || pvForce);
  const applyPv = () => {
    const shown = pvShown(), h = shown ? Math.round(Math.max(PV_MIN, Math.min(dock.pv, innerHeight - 34 - 24 - 120))) : PV_HEAD;
    root.setProperty("--ed-pv", `${h}px`);
    pvDock.classList.toggle("folded", !shown); pvSplit.style.display = shown ? "" : "none";
    pvFold.textContent = shown ? "▾" : "▸";
    pvHint.textContent = !hasPv && !pvForce && dock.pvOpen ? "· choose an asset in the Project panel" : "";
  };
  // (its own resize event comes back to the window's resize listener below, which calls it again while the window is too
  // short for the panel: a window 600 px high overflowed the stack; the nested call is let go)
  let applying = false;
  const apply = () => {
    if (applying) return;
    const h = dock.open ? Math.round(Math.max(MIN_H, Math.min(dock.h, innerHeight - 34 - 24 - MIN_VIEW))) : HEAD;
    root.setProperty("--ed-dock", `${h}px`); root.setProperty("--ed-bottom", `${24 + h}px`);
    applying = true;
    try { window.dispatchEvent(new Event("resize")); } finally { applying = false; } // the engine and the overlays follow the view's new size
  };

  const box = el("div", "ed ed-proj"), head = el("div", "ph"), body = el("div", "pb"), foot = el("div", "pf");
  const fold = el("button", "fold"), title = el("span", "title", "Project"), crumbs = el("div", "crumbs");
  const q = el("input", "q") as HTMLInputElement; q.placeholder = "Search assets";
  const zoom = el("input", "zoom") as HTMLInputElement; zoom.type = "range"; zoom.min = "40"; zoom.max = "128"; zoom.value = String(dock.zoom);
  zoom.title = "tile size (at the left end: a list)";
  const imp = el("button", "", "Import…"); imp.title = "add files to the folder shown (or drop them from the desktop on any folder: they go into it)";
  // the open scene (assets/scenes): its name; a click saves the scene as a new one (Unity's File › Save As)
  const sceneEl = el("span", "scene");
  // the scene switcher in the toolbar (Unity's open scene, File › Open Scene): every scene, the open one chosen; another
  // chosen opens it, the edits saved first when asked; and Save Scene As…
  const switcher = el("select", "scenes") as HTMLSelectElement;
  switcher.style.cssText = "font:inherit;color:inherit;background:#2c333a;border:1px solid #3d464f;border-radius:4px;padding:2px 4px;max-width:180px;cursor:pointer";
  document.querySelector(".ed-bar .title")?.after(switcher);
  // the tabs: Project, then each docked window (floatwin.ts: the Animation and Animator windows)
  const dtabs = el("div", "dtabs"); dtabs.append(title); title.classList.add("on");
  // the build's size against its limit (Unity's Build Report, the playable's 3.5 MB, D-051): the last packed build, and
  // each tile's file size (a folder's its files'), read from the dev server (vite.mjs /__edit/sizes)
  const budget = el("span", "budget"), budgetBar = el("span", "bar"), budgetText = el("span", "t");
  budget.append(budgetBar, budgetText); budget.onclick = () => void loadSizes(true);
  // the search's type filter (Unity's t:Model, t:Texture…): a picker beside the field writes it, typed works too
  const typeSel = el("select", "tsel") as HTMLSelectElement;
  for (const [v, l] of [["", "All types"], ["model", "Models"], ["mesh", "Meshes"], ["texture", "Textures"], ["material", "Materials"], ["anim", "Animation clips"], ["controller", "Animator Controllers"], ["timeline", "Timelines"], ["scene", "Scenes"], ["audio", "Audio"], ["font", "Fonts"], ["script", "Scripts"]]) typeSel.append(new Option(l, v));
  typeSel.title = "show only one kind of asset, in every folder (the search's t:… filter, as Unity's)";
  typeSel.onchange = () => { const rest = q.value.replace(/\bt:\w+\s*/gi, "").trim(); q.value = `${typeSel.value ? `t:${typeSel.value} ` : ""}${rest}`.trim(); q.dispatchEvent(new Event("input")); };
  head.append(fold, dtabs, crumbs, sceneEl, typeSel, q, zoom, imp, budget);
  let openScene: string | null = null;
  const SAVE_AS = "\u0000save-as";
  const sceneNames = () => (folders.get("assets/scenes")?.files ?? []).filter((f) => f.kind === "scene").map((f) => f.name);
  const fillSwitcher = () => {
    const names = sceneNames(), off = writes === false ? OFF : null;
    switcher.replaceChildren(...(openScene ? [] : [new Option("Scene: (unsaved)", "")]), ...names.map((n) => new Option(`Scene: ${n}`, n)), new Option("Save Scene As…", SAVE_AS));
    switcher.value = openScene ?? ""; switcher.disabled = !!off;
    switcher.title = off ? `scenes: ${off}` : "the open scene: choose another to open it (assets/scenes)";
  };
  switcher.onchange = () => {
    const v = switcher.value; switcher.value = openScene ?? "";
    if (v === SAVE_AS) void saveSceneAs(); else if (v && v !== openScene) void switchTo(v);
  };
  // the open scene's row atop the hierarchy (Unity's): its name, a * while edits are not saved; a click shows its file in
  // the Project panel (assets/scenes/<name>.json, or the project's assets/layout.json while it is not kept as a scene),
  // the panel opened and the file marked, as Unity pings an asset; the arrow folds its objects
  const sceneRow = el("div", "scene-row"), sceneArrow = el("span", "arrow", "▾"), sceneIcon = el("span"), sceneName = el("span", "nm");
  sceneIcon.innerHTML = icon("scene"); sceneRow.append(sceneArrow, sceneIcon, sceneName);
  const leftTree = document.querySelector(".ed-left .tree") as HTMLElement | null;
  leftTree?.before(sceneRow);
  if (leftTree) leftTree.style.paddingLeft = "14px"; // its objects one step in, under the scene
  let treeShut = false;
  sceneArrow.onclick = (e) => { e.stopPropagation(); treeShut = !treeShut; if (leftTree) leftTree.style.display = treeShut ? "none" : ""; sceneArrow.textContent = treeShut ? "▸" : "▾"; };
  sceneArrow.title = "fold or open its objects";
  // right-click: Rename (in the row, as Unity's F2), Save Scene As…, Show in Project
  sceneRow.oncontextmenu = (e) => {
    e.preventDefault();
    const b = (text: string, key: string, run: () => void, off: string | null) => {
      const x = el("button"); x.append(el("span", "", text), el("kbd", "", key)); x.disabled = !!off; x.title = off ? `not now: ${off}` : "";
      x.onclick = () => { closePop(); run(); }; return x;
    };
    const off = writes === false ? OFF : null;
    pop.replaceChildren(
      b(openScene ? "Rename" : "Rename (keep as a scene)", "F2", () => renameRow(), off ?? (openScene ? writeHold() : sceneHold())),
      b("Save Scene As…", "", () => void saveSceneAs(), off ?? writeHold()),
      b("Show in Project", "", () => sceneRow.click(), null));
    pop.style.display = "block";
    const r = pop.getBoundingClientRect();
    pop.style.left = `${Math.max(4, Math.min(e.clientX, innerWidth - r.width - 4))}px`; pop.style.top = `${Math.max(4, Math.min(e.clientY, innerHeight - r.height - 4))}px`;
  };
  // the scene's name edited in its row: Enter renames the scene's file (assets/scenes/<name>.json, the open scene follows),
  // or keeps an untitled layout as a scene of that name; Esc leaves it
  let rowEditing = false;
  const renameRow = () => {
    if (rowEditing) return;
    rowEditing = true;
    const inp = el("input", "rn") as HTMLInputElement; inp.value = openScene ?? "Untitled";
    sceneName.replaceWith(inp); inp.focus(); inp.select();
    let done = false;
    const end = async (commit: boolean) => {
      if (done) return; done = true;
      const to = inp.value.trim(); inp.replaceWith(sceneName); rowEditing = false;
      if (!commit || !to || to === openScene) return;
      if (openScene) {
        const a = folders.get("assets/scenes")?.files.find((x) => x.file === `assets/scenes/${openScene}.json`);
        if (!a) { host.status(`not renamed: assets/scenes/${openScene}.json is not in the Project panel`); return; }
        await rename(a, to);
      } else await keepAsScene(to);
    };
    inp.onkeydown = (k) => { k.stopPropagation(); if (k.key === "Enter") void end(true); else if (k.key === "Escape") void end(false); };
    inp.onclick = (k) => k.stopPropagation();
    inp.onblur = () => void end(true);
  };
  window.addEventListener("keydown", (k) => {
    if (k.key !== "F2" || !sceneRow.matches(":hover") || writes !== true) return;
    k.preventDefault(); k.stopPropagation(); renameRow();
  }, true);
  sceneRow.onclick = () => {
    const file = openScene ? `assets/scenes/${openScene}.json` : "assets/layout.json";
    setOpen(true);
    if (!revealFile(file, true)) { host.status(`${file} is not in the Project panel`); return; }
    host.status(openScene ? `${file}: the open scene (the game plays it as assets/layout.json)`
      : writes ? `${file}: the open layout, not kept as a scene yet (Save Scene As… keeps it in assets/scenes)` : `${file}: the open layout`);
  };
  const showRow = () => {
    const n = openScene ?? (writes ? "Untitled" : "layout.json"), dirty = host.unsaved() ? "*" : "";
    if (sceneName.textContent !== n + dirty) sceneName.textContent = n + dirty;
    sceneRow.title = openScene ? `the open scene: assets/scenes/${openScene}.json (the project's layout.json)${dirty ? " · edits not saved" : ""} · click: show it in the Project panel`
      : writes ? "the open layout, assets/layout.json, is not kept as a scene yet: Save Scene As… (the toolbar's scene menu) · click: show it in the Project panel" : "the project's layout.json (scenes show once the dev server's asset endpoints are on) · click: show it in the Project panel";
  };
  setInterval(showRow, 500);
  const showScene = () => {
    showRow();
    fillSwitcher(); sceneEl.textContent = openScene ? `Scene: ${openScene}` : "Scene: (unsaved)"; sceneEl.title = `the open scene: the project's layout.json${openScene ? ` (kept as assets/scenes/${openScene}.json)` : ", not kept as a scene yet"} · click: Save Scene As…`; };
  const tree = el("div", "ptree"), grid = el("div", "pgrid"); grid.tabIndex = 0;
  // the selected asset under the Inspector (assetpreview.ts): a mesh turning in a view of its own, a picture, a sound;
  // its height dragged at its top edge (the Inspector above it shortens: --ed-pv), folded to its header
  const preview = new AssetPreview(host.mesh, host.materialSource, host.describeAnim, (n) => host.prefabView?.(n) ?? null);
  const pvDock = el("div", "ed ed-pvdock"), pvHead = el("div", "pvh"), pvFold = el("span", "", "▾");
  const pvHint = el("span", "", ""); pvHint.style.cssText = "font-weight:400;color:#7d8893;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
  pvHead.append(pvFold, el("span", "", "Preview"), pvHint); pvHead.title = "fold or open the preview";
  pvDock.append(pvHead, preview.el);
  const pvSplit = el("div", "ed-pv-split"); pvSplit.title = "drag to resize the preview · double-click for the default height";
  const dockArea = el("div", "pdock");
  body.append(tree, grid); box.append(head, body, dockArea, foot);
  // docked windows: a tab each beside Project, its element shown in place of the folders while its tab is on
  const docks = new Map<string, { tab: HTMLElement; win: HTMLElement }>();
  let activeTab = "project";
  const showTab = (id: string) => {
    activeTab = docks.has(id) ? id : "project";
    const p = activeTab === "project";
    for (const x of [crumbs, sceneEl, q, zoom, imp, body, foot]) x.style.display = p ? "" : "none";
    dockArea.style.display = p ? "none" : "flex";
    title.classList.toggle("on", p);
    for (const [k, d] of docks) { d.win.style.display = k === activeTab ? "" : "none"; d.tab.classList.toggle("on", k === activeTab); }
    if (!dock.open) setOpen(true);
  };
  const dockApi: DockApi = {
    add(id, label, win, onTabDown, onClose) {
      dockApi.remove(id);
      const tab = el("span", "", label), x = el("span", "dx", "×");
      x.title = `close the ${label} window`; tab.title = `${label}: drag the tab out of the panel to float the window`;
      tab.append(x);
      x.onpointerdown = (e) => e.stopPropagation(); x.onclick = (e) => { e.stopPropagation(); onClose(); };
      tab.onpointerdown = (e) => { showTab(id); onTabDown(e); };
      dtabs.append(tab); dockArea.append(win);
      docks.set(id, { tab, win });
    },
    remove(id) {
      const d = docks.get(id); if (!d) return;
      d.tab.remove(); d.win.remove(); d.win.style.display = ""; docks.delete(id);
      if (activeTab === id) showTab("project");
    },
    show: (id) => showTab(id),
    over(x, y) { const r = box.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top - 6 && y <= r.bottom; },
    mark(on) { box.classList.toggle("dock-target", on); },
  };
  let previewed = "";
  const split = el("div", "ed-dock-split"); split.title = "drag to resize the Project panel · double-click for the default height";

  let folders = index(new Map(), host.meshes(), host.materials());
  const pending = new Set<string>();
  let cwd = "assets", sel: Asset | null = null, renaming: string | null = null;
  // several tiles chosen (Unity's ⌘ / Ctrl + click, Shift + click a range, ⌘A): dragged together; `sel` is the last clicked
  const keyOf = (a: Asset) => `${a.file}|${a.name}`;
  let picked = new Set<string>(), anchor: string | null = null;
  const open = new Set(["assets"]);
  let writes: boolean | null = null; // the dev server's asset endpoints: unknown, on, off
  const hello = fetch("/__assets/hello", { headers: { "x-pk-edit": "1" } }).then((r) => r.json()).then((j: { on?: boolean }) => (writes = !!j.on)).catch(() => (writes = false));
  const OFF = "the dev server's asset endpoints are not on (build/assets-edit.mjs: the project's vite config turns them on)";

  // a folder with something in it drawn filled, an empty one as an outline (Unity's two folder icons)
  const folderIcon = (p: string) => { const f = folders.get(p); return f && (f.dirs.size || f.files.length) ? "folder" : "folderEmpty"; };
  // the names shown (Tyler, 2026-11-04: a capital first, no short forms, Sprites for the UI images): the folders on disk
  // keep their names, which the manifest, the start call and every project read (assets/ui stays assets/ui)
  const label = (p: string) => (p === "assets" ? "Assets" : SHOWN[p] ?? p.split("/").pop()!);
  const kidsOf = (p: string) => [...(folders.get(p)?.dirs ?? [])].sort(byLabel).concat((folders.get(p)?.files ?? []).filter((f) => f.kind === "model").map((f) => f.file));
  const renderTree = () => {
    tree.replaceChildren();
    if (favs.size) { const row = el("div", cwd === FAV ? "sel" : ""); row.style.paddingLeft = "6px"; const star = el("span", "", "★"); star.style.cssText = "width:10px;color:#f0c65a;margin-right:4px"; row.append(star, el("span", "", `Favourites (${favs.size})`)); row.onclick = () => go(FAV); tree.append(row); }
    const add = (p: string, depth: number) => {
      const row = el("div"), kids = kidsOf(p), isModel = p.endsWith(".glb");
      row.style.paddingLeft = `${6 + depth * 12}px`;
      const arrow = el("span", "", kids.length ? (open.has(p) ? "▾" : "▸") : " "); arrow.style.cssText = "width:10px;color:#8a96a3";
      arrow.onclick = (e) => { e.stopPropagation(); if (open.has(p)) open.delete(p); else open.add(p); renderTree(); };
      const ic = el("span"); ic.innerHTML = icon(isModel ? "model" : folderIcon(p));
      row.append(arrow, ic, el("span", "", isModel ? label(p).replace(/\.glb$/, "") : label(p)));
      if (p === cwd) row.classList.add("sel");
      row.onclick = () => go(p);
      if (!isModel) dropOnFolder(row, p);
      if (!isModel) row.oncontextmenu = (e) => { e.preventDefault(); menu({ kind: "folder", name: label(p), file: p }, e.clientX, e.clientY); };
      tree.append(row);
      if (open.has(p)) for (const k of kids) add(k, depth + 1);
    };
    add("assets", 0);
  };
  const go = (p: string) => { cwd = p; for (let s = p; s.includes("/"); s = s.slice(0, s.lastIndexOf("/"))) open.add(s.slice(0, s.lastIndexOf("/"))); open.add(p); q.value = ""; renderTree(); renderGrid(); };
  const renderCrumbs = () => {
    crumbs.replaceChildren();
    const parts = cwd.split("/");
    if (cwd === FAV) { crumbs.append(el("span", "", "★ Favourites")); return; }
    parts.forEach((_, i) => { const p = parts.slice(0, i + 1).join("/"); if (i) crumbs.append(el("i", "", "›")); const s = el("span", "", label(p).replace(/\.glb$/, "")); s.onclick = () => go(p); crumbs.append(s); });
  };

  // the footer: the selected asset's path, size and what uses it
  const sizes = new Map<string, string>();
  const showFoot = () => {
    const key = sel ? `${sel.file}|${sel.name}` : "";
    if (key !== previewed) {
      previewed = key; void preview.show(sel);
      const any = !!sel && sel.kind !== "folder";
      if (any !== hasPv) { hasPv = any; pvForce = false; applyPv(); }
    }
    foot.replaceChildren();
    if (!sel) { foot.append(el("span", "path", cwd + "/")); return; }
    const a = sel, used = a.kind === "folder" ? [] : host.usedBy(a);
    foot.append(el("span", "path", a.kind === "mesh" ? `${a.file} › ${a.name}` : a.file));
    const s = a.kind === "mesh" ? undefined : sizes.get(a.file); if (s) foot.append(el("span", "", s));
    if (pending.has(a.file)) foot.append(el("span", "", "not saved yet: the next Save (⌘S) writes it"));
    if (a.kind !== "folder") { const u = el("span", "", used.length ? `used by ${used.length}` : "not used in the data"); u.title = used.join("\n") || "no object, material or effect names it (the code may)"; foot.append(u); }
    if (!s && a.kind !== "folder" && a.kind !== "mesh" && a.url) {
      void fetch(a.url, { method: "HEAD" }).then((r) => { const n = +(r.headers.get("content-length") ?? 0); if (!n) return; const kb = n >= 1048576 ? `${(n / 1048576).toFixed(2)} MB` : `${(n / 1024).toFixed(1)} KB`;
        if (a.kind === "texture" || a.kind === "ui") { const im = new Image(); im.onload = () => { sizes.set(a.file, `${im.naturalWidth} × ${im.naturalHeight} px · ${kb}`); if (sel === a) showFoot(); }; im.src = a.url!; } else { sizes.set(a.file, kb); if (sel === a) showFoot(); } });
    }
  };

  // the search: its words in the name, its t:… kinds (Unity's), across every folder; ★ the favourites
  const TYPES: Record<string, Asset["kind"][]> = { model: ["model"], mesh: ["mesh"], texture: ["texture", "ui"], sprite: ["ui"], material: ["material"], anim: ["anim"], animation: ["anim"], clip: ["anim"], controller: ["controller"], animator: ["controller"], scene: ["scene"], audio: ["audio"], sound: ["audio"], font: ["font"], script: ["script"], data: ["data"] };
  const list = (): Asset[] => {
    const raw = q.value.trim().toLowerCase(), types = [...raw.matchAll(/\bt:(\w+)/g)].map((m) => m[1]), s = raw.replace(/\bt:\w+/g, "").trim();
    if (s || types.length) return [...folders.values()].flatMap((f) => f.files).filter((f, i, all) => (!s || f.name.toLowerCase().includes(s)) && (!types.length || types.some((t) => TYPES[t]?.includes(f.kind))) && all.findIndex((g) => g.file === f.file && g.name === f.name) === i);
    if (cwd === FAV) return [...favs].map((p) => folders.has(p) ? { kind: "folder" as const, name: label(p), file: p } : [...folders.values()].flatMap((f) => f.files).find((f) => f.file === p && f.kind !== "mesh")).filter((x): x is Asset => !!x);
    const f = folders.get(cwd);
    return [...[...(f?.dirs ?? [])].sort(byLabel).map((d) => ({ kind: "folder" as const, name: label(d), file: d })), ...(f?.files ?? [])];
  };
  // ---- sizes: each file's bytes (a folder: the files under it), the last build against its limit
  let fileBytes: Record<string, number> = {}, build: { bytes: number; at: number; file: string } | null = null, limit = 3_500_000;
  // the files the build never takes (kept beside the game: scenes, scripts, provenance, notes, the config's description)
  const NOT_SHIPPED = /^assets\/(scenes|scripts)\/|\/(provenance|notes|config\.spec)\.json$|\.md$/;
  const fmtSize = (b: number) => (b >= 1e6 ? `${(b / 1e6).toFixed(2)} MB` : b >= 1e3 ? `${Math.round(b / 1e3)} KB` : `${b} B`);
  const sizeOfAsset = (a: Asset): number | null => {
    if (a.kind === "mesh" || a.kind === "material") return null; // a part of a file, an entry of materials.json
    if (a.kind === "folder") { let n = 0, any = false; for (const [f, b] of Object.entries(fileBytes)) if (f.startsWith(`${a.file}/`) || f === a.file) { n += b; any = true; } return any ? n : null; }
    return a.file in fileBytes ? fileBytes[a.file] : null;
  };
  const showBudget = () => {
    const assets = Object.entries(fileBytes).filter(([f]) => !NOT_SHIPPED.test(f)).reduce((n, [, b]) => n + b, 0);
    const shown = build?.bytes ?? null, share = shown !== null ? shown / limit : 0;
    budgetBar.style.width = `${Math.min(100, share * 100)}%`;
    budget.classList.toggle("warn", shown !== null && shown > 3_000_000 && shown <= limit); budget.classList.toggle("over", shown !== null && shown > limit);
    budgetText.textContent = shown !== null ? `Build ${fmtSize(shown)} / ${fmtSize(limit)}` : `Assets ${fmtSize(assets)} · no build yet`;
    const when = build ? new Date(build.at).toLocaleString() : "";
    budget.title = `${shown !== null ? `the last packed build, ${build!.file}, ${fmtSize(shown)} of ${fmtSize(limit)} (${Math.round(share * 100)} %; D-051: ideally under 3 MB), built ${when}` : "no packed build yet: yarn build makes one, yarn budget measures it"} · the assets' files ${fmtSize(assets)} as they are (the build inlines them as base64, about a third more, with the game's code) · a click reads the sizes again`;
  };
  const loadSizes = async (said = false) => {
    try {
      const j = await (await fetch("/__edit/sizes", { headers: editHeaders() })).json() as { ok: boolean; files?: Record<string, number>; build?: typeof build; limit?: number };
      if (!j.ok) { budget.style.display = "none"; return; }
      fileBytes = j.files ?? {}; build = j.build ?? null; limit = j.limit ?? limit; budget.style.display = "";
      showBudget(); renderGrid();
      if (said) host.status(budget.title.split(" · ")[0]);
    } catch (e) { budget.style.display = "none"; console.warn("[edit] the sizes could not be read", e); }
  };
  /** a prefab's picture, once it is drawn (meshthumb.ts keeps the drawing; this keeps the scene walk out of a redraw) */
  const prefabPics = new Map<string, string>();
  /** a mesh's or a model's picture on its tile, drawn once and kept (meshthumb.ts) */
  const showThumb = (a: Asset, pic: HTMLElement) => {
    const family = a.kind === "mesh" ? a.family : a.file.split("/").pop()!.replace(/\.glb$/i, "");
    if (!family) return;
    let name: string | undefined = a.kind === "mesh" ? a.name : undefined;
    if (!name) { // a model: its biggest mesh
      let most = -1;
      for (const f of folders.get(a.file)?.files ?? []) { if (f.kind !== "mesh") continue; const n = host.mesh(family, f.name)?.mesh.getTotalVertices() ?? 0; if (n > most) { most = n; name = f.name; } }
    }
    const got = name ? host.mesh(family, name) : a.kind === "model" ? host.mesh(family, "") : null; // a character: its biggest mesh
    if (!got?.mesh || !got.mesh.getTotalVertices()) return;
    void meshThumb(`proj|${family}|${name ?? got.mesh.name}`, got.mesh, got.material).then((url) => {
      if (!url || !pic.isConnected) return;
      const im = el("img", "th") as HTMLImageElement; im.src = url; im.alt = name ?? got.mesh.name; im.draggable = false;
      if (a.kind === "model") { const mark = el("span", "kindmark"); mark.innerHTML = icon("model"); pic.replaceChildren(im, mark); } else pic.replaceChildren(im);
    });
  };
  // ★ Favourites (Unity's): folders and files pinned at the top of the folder tree, kept in this browser
  const FAV = "★", FAV_KEY = "pk-edit-favs";
  const favs = new Set<string>((() => { try { return JSON.parse(localStorage.getItem(FAV_KEY) ?? "[]") as string[]; } catch { return []; } })());
  const keepFavs = () => { try { localStorage.setItem(FAV_KEY, JSON.stringify([...favs])); } catch { /* this page only */ } };
  const toggleFav = (a: Asset) => { if (favs.has(a.file)) favs.delete(a.file); else favs.add(a.file); keepFavs(); renderTree(); renderGrid(); host.status(`${a.name} ${favs.has(a.file) ? "added to" : "taken out of"} Favourites`); };
  const tiles = new Map<Asset, HTMLElement>();
  const renderGrid = () => {
    renderCrumbs();
    grid.replaceChildren(); tiles.clear();
    grid.classList.toggle("list", dock.zoom <= 44);
    grid.style.setProperty("--tile", `${dock.zoom}px`);
    // the Asset Library in Models, Materials and Textures: the studio's Unity assets of that kind to browse and bring in
    // (Supercent-Vietnam/asset_library), the library opened on that kind
    const libHere = q.value ? undefined : LIB_FOLDERS[cwd];
    if (libHere) {
      const t = el("div", "tile lib"), pic = el("div", "pic");
      pic.innerHTML = icon("library");
      t.dataset.libKind = libHere.kind;
      t.append(pic, el("span", "nm", "Asset Library"));
      t.title = writes === false ? `Asset Library: not here: ${OFF}` : `Asset Library: ${libHere.what}, to browse and import into ${libHere.into} (${libraryUrl()})`;
      if (writes === false) t.style.opacity = "0.45";
      t.onclick = (e) => { e.stopPropagation(); void openLibrary(undefined, libHere.kind); };
      grid.append(t);
    }
    const items = list();
    // the AI's originals from the Asset Library: what they are, so an asset there is not taken for one the game uses
    if (cwd === LIBRARY && !q.value) {
      const note = el("div", "libnote", "The AI's originals from the team's Asset Library (D-208), kept as they came. The game uses the copies made from them in Models, Textures and Audio: place those. Each has a .json beside it saying where it came from.");
      grid.append(note);
    }
    if (!items.length) grid.append(el("div", "empty", cwd === LIBRARY && !q.value ? "None yet: when the AI brings an asset from the Asset Library, its original is kept here." : q.value ? "Nothing of that name." : cwd.endsWith(".glb") ? "No mesh of this model is loaded (the start call's families do not name it)."
      : cwd === "assets/scripts" || cwd === "assets/scenes" ? (!writes ? "Its files show once the dev server's asset endpoints are on (build/assets-edit.mjs)."
        : cwd === "assets/scripts" ? "No script yet: drop .js files here, or Import… (a place to keep them: the game runs its code from src/ only)." : "No scene yet: Save Scene As… (right-click, or the Scene name above) keeps the open layout as one.")
      : cwd === VFX ? "No VFX yet: the Asset Library tile brings the Unity playables' particle effects in, and right-click › Import Unity FX… a particle prefab of a Unity project, each a prefab to drag into the scene." : "This folder is empty."));
    for (const a of items) {
      const t = el("div", "tile"), pic = el("div", "pic"), nm = el("span", "nm", a.name);
      t.title = a.kind === "mesh" ? `${a.name} (${a.family}.glb)` : a.file;
      if (pending.has(a.file)) { t.classList.add("pending"); t.title = `${a.file}: not saved yet (the next Save, ⌘S, writes it; ⌘Z takes it back)`; }
      if ((a.kind === "texture" || a.kind === "ui") && a.url) pic.style.backgroundImage = `url("${a.url}")`;
      else pic.innerHTML = icon(a.kind === "folder" ? folderIcon(a.file) : a.kind);
      // a mesh drawn as it looks (meshthumb.ts: its geometry with the material the scene gives it), a model (glb) by its
      // biggest mesh with a small mark of its kind (Tyler: "cho tôi thumbnail của các 3d object/file ở đây để biết rõ hơn
      // đang chọn gì"); the icon stays until the picture is made, and when the model is not loaded
      if (a.kind === "mesh" || a.kind === "model") showThumb(a, pic);
      if (a.kind === "material") {
        // a ball of the material: its texture times its colour (Unity's material preview, flat)
        const m = host.materials().find((x) => x.name === a.name), c = m?.color ?? [0.8, 0.8, 0.8];
        const tex = m?.tex ? [...folders].filter(([p]) => p === "assets/textures" || p.startsWith("assets/textures/")).flatMap(([, f]) => f.files).find((f) => f.kind === "texture" && f.name === m.tex)?.url : undefined;
        const ball = el("span", "ball"); ball.style.backgroundColor = `rgb(${c.slice(0, 3).map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255)).join(",")})`;
        if (tex) ball.style.backgroundImage = `url("${tex}")`;
        pic.replaceChildren(ball);
        t.title = `${a.name}: a material of assets/materials.json${m?.tex ? ` (texture ${m.tex})` : ""} · drag it onto an object to put it on`;
      }
      if (a.kind === "prefab") {
        const x = (host.prefabs?.() ?? []).find((y) => y.name === a.name);
        t.title = `${a.name}: a prefab of this layout (assets/layout.json)${x?.variantOf ? `, a variant of ${x.variantOf}` : ""} · ${x?.uses ?? 0} instance(s) in the scene · click it for its preview, double-click opens it for editing (right-click: Select Its Instances)`;
        // its picture: the objects of one of its instances (Tyler: "click vào cũng không biết nó ra làm sao"), drawn
        // once and kept here too, so a redraw of the grid does not walk the scene for every prefab again
        const show = (url: string) => { const im = el("img", "th") as HTMLImageElement; im.src = url; im.alt = a.name; im.draggable = false; pic.replaceChildren(im); };
        const had = prefabPics.get(a.name);
        if (had) show(had);
        else {
          const view = host.prefabView?.(a.name) ?? null;
          if (view?.parts.length) void prefabThumb(`proj|prefab|${a.name}|${view.parts.length}`, view.parts).then((url) => {
            if (!url) return;
            prefabPics.set(a.name, url);
            if (pic.isConnected) show(url);
          });
        }
      }
      if (renaming === a.file && a.kind !== "mesh" && a.kind !== "folder") {
        // a material's name: the project's rule M_<texture>, the M_ suggested (put in front, the rest selected)
        const rn = el("input", "rn") as HTMLInputElement; rn.value = a.kind === "material" && !/^M_/.test(a.name) ? `M_${a.name}` : a.name;
        if (a.kind === "material") rn.title = "materials are named M_<texture> (M_WoodBox): M_ is added when left out";
        const done = (ok: boolean) => { if (renaming !== a.file) return; renaming = null; if (ok && rn.value.trim() && rn.value.trim() !== a.name) void rename(a, rn.value.trim()); else renderGrid(); };
        rn.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") done(true); else if (e.key === "Escape") done(false); };
        rn.onblur = () => done(true);
        t.append(pic, rn); setTimeout(() => { rn.focus(); if (a.kind === "material" && rn.value.startsWith("M_")) rn.setSelectionRange(2, rn.value.length); else rn.select(); });
      } else t.append(pic, nm);
      const bytes = sizeOfAsset(a); if (bytes !== null) t.append(el("span", "sz", fmtSize(bytes)));
      // (a prefab has no bytes of its own: how many instances it has instead)
      if (a.kind === "prefab") { const x = (host.prefabs?.() ?? []).find((y) => y.name === a.name); const n = el("span", "sz", `${x?.uses ?? 0}×${x?.variantOf ? " variant" : x?.keptFrom ? " kept" : ""}`); n.title = `${x?.uses ?? 0} instance(s)${x?.variantOf ? `, a variant of ${x.variantOf}` : ""}${x?.keptFrom ? `, kept from ${x.keptFrom} (right-click: Update All to ${x.keptFrom})` : ""}`; t.append(n); }
      if (picked.has(keyOf(a)) || (sel && sel.file === a.file && sel.name === a.name)) t.classList.add("sel");
      if (a.kind === "scene" && a.name === openScene) { t.classList.add("open"); t.title = `${a.file} (the open scene)`; }
      t.onclick = (e?: MouseEvent) => {
        const k = keyOf(a), order = [...tiles.keys()];
        if (e && (e.metaKey || e.ctrlKey)) { if (picked.has(k) && picked.size > 1) picked.delete(k); else picked.add(k); }
        else if (e?.shiftKey && anchor) { const i = order.findIndex((x) => keyOf(x) === anchor), j = order.indexOf(a); if (i >= 0 && j >= 0) { picked = new Set(order.slice(Math.min(i, j), Math.max(i, j) + 1).map(keyOf)); } }
        else picked = new Set([k]);
        if (!e?.shiftKey) anchor = k;
        sel = a; grid.focus(); for (const [x, el2] of tiles) el2.classList.toggle("sel", picked.has(keyOf(x)));
        showFoot(); if (picked.size === 1 && a.kind === "material") host.showMaterial(a.name);
        if (picked.size > 1) host.status(`${picked.size} assets selected: drag them onto a folder (or meshes into the scene)`);
      };
      t.ondblclick = () => { if (a.kind === "prefab") { const p = host.openPrefab?.(a.name) ?? null; if (!p) host.status(`${a.name} has no instance in the scene to open it on`); } else if (a.kind === "scene") void switchTo(a.name); else if (a.kind === "folder") go(a.file); else if (a.kind === "model") go(a.file); else if (a.kind === "mesh" || a.kind === "texture") { const n = host.selectUsers(a); host.status(n ? `selected ${n} object(s) using ${a.name}` : `no object uses ${a.name}`); } else if (a.kind === "anim" || a.kind === "controller" || a.kind === "timeline") host.openAnim?.(a.file); else if (a.kind === "rendertexture") host.renderTextures?.open(a.file); };
      t.oncontextmenu = (e) => { e.preventDefault(); if (!picked.has(keyOf(a))) t.onclick?.(e); menu(a, e.clientX, e.clientY); };
      // dragged out: a mesh to the view or the hierarchy, a texture to a texture slot, a material onto an object, a file
      // onto a folder (moved there)
      // (an original in Library originals stays put: moved into Models it would skip the conversion the game's copy had)
      t.draggable = a.kind !== "folder" && !a.file.startsWith(LIBRARY + "/");
      if (a.file.startsWith(LIBRARY + "/")) t.title = `${a.file}: the AI's original from the Asset Library (the game uses the copy made from it)`;
      t.ondragstart = (e) => {
        // a chosen tile drags every chosen one; another drags itself alone
        const many = picked.has(keyOf(a)) && picked.size > 1 ? [...tiles.keys()].filter((x) => picked.has(keyOf(x))) : [a];
        dragAsset(many);
        e.dataTransfer?.setData("text/plain", many.map((x) => (x.kind === "mesh" ? x.name : x.file)).join("\n"));
        // copy (into the scene, onto a slot) or move (onto a folder): the drop says which; one effect alone refuses the other
        if (e.dataTransfer) e.dataTransfer.effectAllowed = "copyMove";
        // models and meshes: no browser icon (the Scene view shows the model itself under the pointer, the editor a label
        // with its name elsewhere: editor.ts)
        if (e.dataTransfer && many.every((x) => x.kind === "model" || x.kind === "mesh" || x.kind === "material" || x.kind === "prefab")) { hideDragImage(e.dataTransfer); return; }
        if (many.length > 1 && e.dataTransfer) { const g = el("div", "", `${many.length} assets`); g.style.cssText = "position:fixed;top:-100px;left:0;padding:3px 8px;border-radius:4px;background:#2f5a8a;color:#fff;font:12px system-ui"; document.body.append(g); e.dataTransfer.setDragImage(g, 10, 10); setTimeout(() => g.remove()); }
      };
      t.ondragend = () => dragAsset(null);
      if (a.kind === "folder") dropOnFolder(t, a.file);
      grid.append(t); tiles.set(a, t);
    }
    showFoot();
  };

  // a small menu of its own (the hierarchy's is the inspector's): Unity's Project right-click, what applies here
  const pop = el("div", "ed ed-menu");
  const closePop = () => (pop.style.display = "none");
  window.addEventListener("pointerdown", (e) => { if (!pop.contains(e.target as Node)) closePop(); }, true);
  // the right-click menu, Unity's: what the folder takes first (its Create items: a material in Materials, a controller or
  // a clip in Animations, a scene in Scenes, a folder and an import in the others), then what the file chosen can do
  // (by its kind); the folder is the one clicked, the one shown (the grid's empty space) or the file's own
  const isAnimFile = (x: Asset) => x.kind === "anim" || x.kind === "controller" || x.kind === "timeline";
  let importWin: ReturnType<typeof importSettings> | null = null;
  const menu = (a: Asset, x: number, y: number, background = false) => {
    const item = (text: string, key: string, run: () => void, off: string | null = null) => {
      const b = el("button"); b.append(el("span", "", text), el("kbd", "", key)); b.disabled = !!off; b.title = off ? `not now: ${off}` : "";
      b.onclick = () => { closePop(); run(); }; return b;
    };
    const head = (text: string) => { const d = el("div", "", text); d.style.cssText = "padding:3px 8px 1px;color:#8a96a3;font-size:11px"; return d; };
    const dir = a.kind === "folder" ? a.file : a.kind === "material" ? MATS : a.file.replace(/\/[^/]+$/, "");
    const group = dir === MATS ? "materials" : dir.split("/")[1] ?? "";
    const create = [
      ...(group === "materials" ? [item("Create Material", "", () => void makeMaterial(null), matHold())] : []),
      ...(group === "animations" ? [item("Create Animator Controller", "", () => void newAnimFile("controller", dir), host.animFiles ? null : "the editor's animation files are off"),
        item("Create Animation Clip", "", () => void newAnimFile("anim", dir), host.animFiles ? null : "the editor's animation files are off"),
        item("Create Timeline", "", () => void newAnimFile("timeline", dir), host.animFiles ? null : "the editor's animation files are off")] : []),
      ...(group === "textures" ? [item("Create Render Texture", "", () => void newRenderTexture(dir), host.renderTextures ? null : "this project's start call reads no Render Textures (its src/main.ts: renderTextures)")] : []),
      ...(group === "scenes" ? [item("Save Scene As…", "", () => void saveSceneAs(), writeHold())] : []),
      ...(group !== "materials" && group !== "scenes" ? [item("Create Folder", "", () => void newFolder(dir), writeHold())] : []),
      ...(dir === VFX || dir === PREFABS ? [item("Import Unity FX…", "", () => void importUnityFx(), writeHold())]
        : group !== "materials" && group !== "animations" ? [item("Import Here…", "", () => pick(dir), writeHold())] : []),
    ];
    const serverFile = a.kind !== "folder" && a.kind !== "mesh" && a.kind !== "material" && !isAnimFile(a) && /^assets\/(textures\/(?:[^/]+\/)*|[a-z]+\/)[^/]+\.(webp|glb|mp3|woff|env|js|json)$/.test(a.file);
    const why = writeHold(), copyPath = item("Copy Path", "", () => void navigator.clipboard?.writeText(a.kind === "mesh" ? a.name : a.file).then(() => host.status(`copied ${a.kind === "mesh" ? a.name : a.file}`)));
    const own: HTMLElement[] = a.kind === "folder" ? [] : [
      ...(a.kind === "material" ? [item("Open", "", () => host.showMaterial(a.name)), item("Duplicate", "⌘D", () => void makeMaterial(a.name), matHold()), item("Rename", "F2", () => { renaming = a.file; renderGrid(); }, matHold()), item("Delete", "⌫", () => void remove(a), matHold()),
        item("Select Objects Using It", "", () => { const n = host.selectUsers(a); host.status(n ? `selected ${n} object(s) using ${a.name}` : `no object uses ${a.name}`); }),
        item("Copy Name", "", () => void navigator.clipboard?.writeText(a.name).then(() => host.status(`copied ${a.name}`)))] : []),
      ...(isAnimFile(a) ? [item(a.kind === "controller" ? "Open in Animator" : a.kind === "timeline" ? "Open in Timeline" : "Open in Animation", "", () => host.openAnim?.(a.file)), item("Duplicate", "⌘D", () => duplicateAnim(a)), item("Rename", "F2", () => { renaming = a.file; renderGrid(); }), item("Delete", "⌫", () => void remove(a)), copyPath] : []),
      ...(a.kind === "rendertexture" ? [item("Open", "", () => host.renderTextures?.open(a.file)), item("Delete", "⌫", () => void removeRenderTexture(a)), copyPath] : []),
      ...(a.kind === "texture" ? [item(`Create Material (M_${a.name.replace(/^T_/, "").replace(/_(D|N|SM)$/, "")})`, "", () => void makeMaterial(null, a.name), matHold())] : []),
      ...(a.kind === "prefab" ? [item("Place in Scene", "", () => host.place(a, null, null)),
        item("Select Its Instances", "", () => { const n = host.selectPrefab?.(a.name) ?? 0; host.status(n ? `selected ${n} instance(s) of ${a.name}` : `${a.name} has no instance in the scene`); }),
        item("Open Prefab", "", () => { const p = host.openPrefab?.(a.name) ?? null; if (!p) host.status(`${a.name} has no instance in the scene to open it on`); }),
        ...((host.prefabs?.() ?? []).find((y) => y.name === a.name)?.keptFrom ? [item(`Update All to ${(host.prefabs?.() ?? []).find((y) => y.name === a.name)!.keptFrom}`, "", () => host.updateKept?.(a.name))] : []),
        item("Rename", "F2", () => { renaming = a.file; renderGrid(); }, host.renamePrefab ? null : "not here"),
        item("Delete", "⌫", () => host.deletePrefab?.(a.name), host.deletePrefab ? null : "not here")] : []),
      ...(a.kind === "mesh" || a.kind === "texture" || a.kind === "model" ? [item("Select Objects Using It", "", () => { const n = host.selectUsers(a); host.status(n ? `selected ${n} object(s) using ${a.name}` : `no object uses ${a.name}`); })] : []),
      // Unity's Model Import Settings (importsettings.ts): the glb itself, a mesh's family file for a mesh
      ...((a.kind === "mesh" || a.kind === "model") && /\.glb$/i.test(a.file) ? [item("Import Settings…", "", () => void (importWin ??= importSettings({ status: host.status, post, hold: writeHold })).open(a.file))] : []),
      ...(a.kind === "mesh" || a.kind === "model" ? [item("Place in Scene", "", () => host.place(a, null, null)),
        item("Put on the Selection", "", () => host.putOnSelection?.(a), host.putOnSelection ? host.putOnWhy?.() ?? null : "not here")] : []),
      ...(a.kind === "scene" ? [item("Open Scene", "", () => void switchTo(a.name), a.name === openScene ? "it is the open scene" : writes ? null : writeHold())] : []),
      ...(serverFile ? [item("Rename", "F2", () => { renaming = a.file; renderGrid(); }, why), item("Delete", "⌫", () => void remove(a), why)] : []),
      ...(a.kind !== "material" && !isAnimFile(a) && a.kind !== "rendertexture" ? [copyPath] : []),
      ...(a.kind !== "mesh" ? [item(favs.has(a.file) ? "Remove from Favourites" : "Add to Favourites", "", () => toggleFav(a))] : []),
    ];
    const folderDel = a.kind === "folder" && !background && a.file !== "assets" && a.file !== MATS ? [item("Delete Folder", "⌫", () => void removeFolder(a.file), FIXED.has(a.file) ? "a folder the game or the editor reads: it stays" : writeHold())] : [];
    const label = (SHOWN[dir] ?? dir.split("/").pop() ?? "Assets").replace(/^assets$/, "Assets");
    // a folder (its tile or its row in the tree) pinned to Favourites too
    const folderFav = a.kind === "folder" && !background && a.file !== "assets" ? [item(favs.has(a.file) ? "Remove from Favourites" : "Add to Favourites", "", () => toggleFav(a))] : [];
    pop.replaceChildren(...own, ...(own.length && create.length ? [el("hr")] : []), ...(create.length ? [head(`Create in ${label}`), ...create] : []), ...(folderFav.length ? [el("hr"), ...folderFav] : []), ...(folderDel.length ? [el("hr"), ...folderDel] : []));
    pop.style.display = "block";
    const r = pop.getBoundingClientRect();
    pop.style.left = `${Math.max(4, Math.min(x, innerWidth - r.width - 4))}px`; pop.style.top = `${Math.max(4, Math.min(y, innerHeight - r.height - 4))}px`;
  };
  // the Animation window's files, made, duplicated, renamed and deleted in the editor (host.animFiles): no page reload, one
  // undo step each, kept for the next Save
  const showAnimFile = (file: string) => { void refresh().then(() => revealFile(file, true)); };
  const newAnimFile = async (ext: "anim" | "controller" | "timeline", dir: string) => {
    const name = await askText(ext === "controller" ? "The new Animator Controller's name:" : ext === "timeline" ? "The new timeline's name:" : "The new animation clip's name:", ext === "controller" ? "New Animator Controller" : ext === "timeline" ? "New Timeline" : "New Animation", "Create");
    if (!name?.trim() || !host.animFiles) return;
    const r = host.animFiles.create(ext, name.trim(), dir);
    if (r.error) { host.status(`not made: ${r.error}`); return; }
    showAnimFile(r.file!);
  };
  // Render Textures: made and deleted at once (their file written), as Unity's assets
  const newRenderTexture = async (dir: string) => {
    const name = (await askText("The new Render Texture's name:", "New Render Texture", "Create"))?.trim();
    if (!name || !host.renderTextures) return;
    const r = await host.renderTextures.create(name, dir);
    if (r.error) { host.status(`not made: ${r.error}`); return; }
    void refresh().then(() => revealFile(r.file!, true)); host.renderTextures.open(r.file!);
  };
  const removeRenderTexture = async (a: Asset) => {
    const err = await host.renderTextures?.remove(a.file);
    if (err) { host.status(`${a.name} not deleted: ${err}`); return; }
    host.status(`deleted ${a.file}`); void refresh();
  };
  const duplicateAnim = (a: Asset) => {
    const r = host.animFiles?.duplicate(a.file); if (!r) return;
    if (r.error) { host.status(`not duplicated: ${r.error}`); return; }
    showAnimFile(r.file!);
  };

  // the writes: the endpoints on, the edit mode free to write (no agent, the newest page, nothing unsaved: Vite reloads
  // the page after the files change, which would drop unsaved edits)
  const writeHold = (): string | null => (writes === false ? OFF : writes === null ? "asking the dev server" : host.holdWrites());
  /** a scene kept (assets/scenes/<name>.json, the open scene) writes no file the game imports, so no reload: unsaved edits
   * may stay (the next Save writes the layout, which the dev server copies into the open scene) */
  const sceneHold = (): string | null => { const h = writeHold(); return h && h.startsWith("unsaved edits") ? null : h; };
  /** the layout kept as the scene `name`, now the open one; asked before replacing another scene's file */
  const keepAsScene = async (name: string): Promise<boolean> => {
    const hold = sceneHold(); if (hold) { host.status(`not kept as a scene: ${hold}`); return false; }
    let j = await post("scene/save", { name });
    if (!j.ok && j.exists) { if (!await ask(`assets/scenes/${name}.json is there already. Replace it with this layout?`, "Replace", true)) return false; j = await post("scene/save", { name, replace: true }); }
    if (!j.ok) { host.status(`not kept as a scene: ${j.error}`); return false; }
    try { sessionStorage.removeItem(UNSENT); } catch { /* none */ }
    if (j.written?.length) saveDone(j.written, { option: null });
    openScene = name; showScene(); void refresh();
    host.status(`kept as the scene assets/scenes/${name}.json: it is the open scene`);
    return true;
  };
  const post = async (url: string, b: object) => {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    try { sessionStorage.setItem(UNSENT, id); } catch { /* the Studio may miss this version if the reload comes first */ }
    const r = await fetch(`/__assets/${url}`, { method: "POST", headers: { "x-pk-edit": "1", "content-type": "application/json" }, body: JSON.stringify({ ...b, id }) });
    const j = await r.json() as { ok: boolean; error?: string; written?: string[]; [k: string]: unknown };
    try { sessionStorage.removeItem(UNSENT); } catch { /* none */ }
    if (j.ok && j.written?.length) { saveDone(j.written, { option: null }); setTimeout(() => void refresh(), 600); }
    return j;
  };
  // the files read again: when the panel opens, and after a write that changed nothing Vite reloads for (a script)
  const refresh = () => Promise.all([files(), hello]).then(async ([all]) => {
    let dirs: string[] = [];
    if (writes) { try { const j = await (await fetch("/__assets/list", { headers: { "x-pk-edit": "1" } })).json() as { files?: string[]; dirs?: string[]; open?: string | null }; for (const f of j.files ?? []) all.set(f, "/" + f); dirs = j.dirs ?? []; openScene = j.open ?? null; } catch { /* none listed */ } }
    // the animation files made in the editor and not saved yet: shown where the next Save writes them, marked
    pending.clear();
    for (const f of host.goneAnim?.() ?? []) all.delete(f);
    for (const f of host.pendingAnim?.() ?? []) if (!all.has(f)) { all.set(f, ""); pending.add(f); }
    for (const f of [...all.keys()]) if (f.endsWith(".renderTexture")) all.delete(f);
    for (const f of host.renderTextures?.files() ?? []) all.set(f, "");
    showScene();
    folders = index(all, host.meshes(), host.materials(), dirs, host.prefabs?.() ?? []); if (!folders.has(cwd) && cwd !== FAV) cwd = "assets";
    if (sel && !folders.get(sel.file.replace(/\/[^/]+$/, ""))?.files.some((f) => f.file === sel!.file)) sel = null;
    renderTree(); renderGrid(); showScene();
    host.listed?.();
    void loadSizes();
  });
  // scenes: Save As keeps the layout as a new scene (the open one now); Open keeps the open scene's layout, then puts
  // the other's in layout.json (Vite reloads the page: unsaved edits are held, writeHold)
  const saveSceneAs = async () => {
    const hold = writeHold(); if (hold) { host.status(`not saved as a scene: ${hold}`); return; }
    const name = await askText("Save the open scene as (assets/scenes/<name>.json):", openScene ?? "Scene", "Save");
    if (!name) return;
    let j = await post("scene/save", { name });
    if (!j.ok && j.exists && await ask(`${j.error}. Replace it with this layout?`, "Replace", true)) j = await post("scene/save", { name, replace: true });
    if (!j.ok) { host.status(`not saved as a scene: ${j.error}`); return; }
    carry(`saved the scene as ${j.file}: it is the open scene`);
  };
  // another scene with edits not saved: asked (Unity's "Save the changes?"); saved, then opened (the save's own reload
  // carries the scene to open: sessionStorage)
  const NEXT = "pk-scene-next";
  const switchTo = async (name: string) => {
    if (name === openScene) return;
    if (host.unsaved()) {
      if (!await ask(`The open scene${openScene ? `, ${openScene},` : ""} has edits not saved.\nSave them, then open ${name}?`, "Save and open")) return;
      try { sessionStorage.setItem(NEXT, name); } catch { /* opened below, if the page stays */ }
      if (!await host.save()) { try { sessionStorage.removeItem(NEXT); } catch { /* none */ } host.status(`not opened: the edits were not saved`); return; }
      try { sessionStorage.removeItem(NEXT); } catch { /* none */ }
    }
    await openSceneAs(name);
  };
  const openSceneAs = async (name: string) => {
    if (name === openScene) { host.status(`${name} is the open scene`); return; }
    const hold = writeHold(); if (hold) { host.status(`not opened: ${hold}`); return; }
    const j = await post("scene/open", { name });
    if (!j.ok) { host.status(`not opened: ${j.error}`); return; }
    carry(`opened the scene ${name}${openScene ? ` (${openScene} kept in assets/scenes/${openScene}.json)` : " (the layout before it was not a scene: Save Scene As keeps one)"}`);
  };
  sceneEl.onclick = () => void saveSceneAs();
  const carry = (msg: string) => { host.status(msg); try { sessionStorage.setItem(CARRY, msg); } catch { /* shown once */ } };
  /** a material's writes go through the editor's Save (materials.json, the layout): the agent's lock holds them, unsaved
   * edits do not (they are saved with them) */
  const matHold = (): string | null => { const h = host.holdWrites(); return h && h.startsWith("unsaved edits") ? null : h; };
  const makeMaterial = async (base: string | null, tex: string | null = null) => {
    const hold = matHold(); if (hold) { host.status(`no material made: ${hold}`); return; }
    const name = await host.createMaterial(base, tex);
    if (name) { carry(`made the material ${name}${base ? ` (a copy of ${base})` : tex ? ` on the texture ${tex}` : ""}: assets/materials.json`); try { sessionStorage.setItem(REVEAL, `${MATS}/${name}`); } catch { /* shown once */ } }
  };
  const rename = async (a: Asset, to: string) => {
    if (isAnimFile(a) && host.animFiles) {
      const err = host.animFiles.rename(a.file, to);
      if (err) { host.status(`not renamed: ${err}`); renderGrid(); return; }
      showAnimFile(`${a.file.slice(0, a.file.lastIndexOf("/"))}/${to}.${a.kind === "anim" ? "anim" : a.kind === "timeline" ? "timeline" : "controller"}`); return;
    }
    if (a.kind === "prefab") {
      if (!(await host.renamePrefab?.(a.name, to))) renderGrid();
      return;
    }
    if (a.kind === "material") {
      const hold = matHold(); if (hold) { host.status(`not renamed: ${hold}`); renderGrid(); return; }
      if (await host.renameMaterial(a.name, to)) { carry(`renamed the material ${a.name} to ${to} (the objects using it follow)`); try { sessionStorage.setItem(REVEAL, `${MATS}/${to}`); } catch { /* shown once */ } } else renderGrid();
      return;
    }
    const hold = writeHold(); if (hold) { host.status(`not renamed: ${hold}`); renderGrid(); return; }
    const j = await post("rename", { file: a.file, to });
    if (!j.ok) { host.status(`not renamed: ${j.error}`); renderGrid(); return; }
    carry(`renamed ${a.name} to ${to}${(j.written?.length ?? 0) > 4 ? ` (${(j.written ?? []).filter((f) => f.endsWith(".json") && !f.endsWith("provenance.json")).join(", ")} follow)` : ""}`);
  };
  /** a file of the project's dropped on a folder (a tree row or a folder's tile): moved there (Unity's Project window);
   * files from the desktop dropped there: imported into it (when it takes them; else into their type's folder) */
  // (a mesh, a material and a prefab have no file of their own: nothing to move between folders)
  const movable = (a: Asset | null): a is Asset => !!a && a.kind !== "mesh" && a.kind !== "folder" && a.kind !== "material" && a.kind !== "prefab" && a.file.startsWith("assets/") && !a.file.endsWith(".json");
  function dropOnFolder(target: HTMLElement, dir: string) {
    if (dir === MATS) return;
    const goes = () => draggedAssets().filter((a) => movable(a) && a.file.slice(0, a.file.lastIndexOf("/")) !== dir);
    target.addEventListener("dragover", (e) => {
      if (hasFiles(e)) { e.preventDefault(); e.stopPropagation(); if (e.dataTransfer) e.dataTransfer.dropEffect = "copy"; grid.classList.remove("drop"); target.classList.add("drop-into"); return; }
      if (!goes().length) return; e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = "move"; target.classList.add("drop-into");
    });
    target.addEventListener("dragleave", () => target.classList.remove("drop-into"));
    target.addEventListener("drop", (e) => {
      target.classList.remove("drop-into");
      if (hasFiles(e)) { e.preventDefault(); e.stopPropagation(); grid.classList.remove("drop"); void importFiles([...(e.dataTransfer?.files ?? [])], dir); return; }
      const list = goes(); if (!list.length) return;
      e.preventDefault(); e.stopPropagation(); dragAsset(null);
      void moveFiles(list, dir);
    });
  }
  const moveFiles = async (list: Asset[], dir: string) => {
    const hold = writeHold(); if (hold) { host.status(`not moved: ${hold}`); return; }
    const j = await post("move", { files: [...new Set(list.map((a) => a.file))], to: dir }) as { ok: boolean; error?: string; file?: string; files?: string[]; written?: string[] };
    if (!j.ok) { host.status(`not moved: ${j.error}`); return; }
    if (!j.written?.length) return;
    picked = new Set();
    carry(`moved ${(j.files?.length ?? 1) > 1 ? `${j.files!.length} files` : list[0].name} to ${label(dir)}${(j.files?.length ?? 1) > 1 ? "" : ` (${j.file})`}`);
    try { sessionStorage.setItem(REVEAL, j.file!); } catch { /* shown once */ }
    setTimeout(() => void refresh().then(() => revealFile(j.file!, true)), 600); // a manifest rewrite reloads the page; else this shows it
  };
  /** Unity's Create › Folder: a name asked, the folder made (and opened) */
  const newFolder = async (parent: string) => {
    const hold = writeHold(); if (hold) { host.status(`no folder made: ${hold}`); return; }
    let stem = "New Folder", name = stem; for (let k = 1; folders.get(parent)?.dirs.has(`${parent}/${name}`); k++) name = `${stem} ${k}`;
    const raw = (await askText(`New folder in ${label(parent)} (${parent}/): a name with a capital first and no short forms (Shop, Characters, Effects)`, name, "Create"))?.trim();
    if (!raw) return;
    const asked = raw.charAt(0).toUpperCase() + raw.slice(1);
    const j = await post("folder/new", { parent, name: asked }) as { ok: boolean; error?: string; dir?: string; written?: string[]; loaded?: boolean };
    if (!j.ok) { host.status(`no folder made: ${j.error}`); return; }
    try { sessionStorage.removeItem(UNSENT); } catch { /* none */ }
    if (j.written?.length) saveDone(j.written, { option: null });
    await refresh(); go(j.dir!);
    const top = parent === "assets";
    host.status(`made ${j.dir}/${j.loaded ? "" : top ? " (the game loads files from assets/textures, ui, models, audio, fonts and env and the folders in them: this one keeps files for you)" : " (the game does not load files from it)"}`);
  };
  /** a folder deleted after a warning that says what it holds; refused while a file in it is used */
  const removeFolder = async (dir: string) => {
    const hold = writeHold(); if (hold) { host.status(`not deleted: ${hold}`); return; }
    if (FIXED.has(dir)) { host.status(`not deleted: ${dir} is a folder the game or the editor reads`); return; }
    let info: { ok: boolean; files?: number; dirs?: number; used?: string[]; list?: string[]; error?: string };
    try { info = await (await fetch(`/__assets/folder/info?dir=${encodeURIComponent(dir)}`, { headers: { "x-pk-edit": "1" } })).json(); } catch (e) { host.status(`not deleted: ${(e as Error).message}`); return; }
    if (!info.ok) { host.status(`not deleted: ${info.error}`); return; }
    if (info.used?.length) { host.status(`not deleted: files in it are used: ${info.used.slice(0, 3).join(", ")}${info.used.length > 3 ? ` and ${info.used.length - 3} more` : ""}`); return; }
    const n = info.files ?? 0, d = info.dirs ?? 0;
    const what = n || d ? `It holds ${n} file${n === 1 ? "" : "s"}${d ? ` and ${d} folder${d === 1 ? "" : "s"}` : ""}${n ? `:\n${(info.list ?? []).filter((f) => !f.endsWith("/")).slice(0, 8).map((f) => "  " + f).join("\n")}${n > 8 ? `\n  … and ${n - 8} more` : ""}` : ""}.` : "It is empty.";
    if (!await ask(`Are you sure you want to delete the folder ${dir}?\n\n${what}\n\nIt goes to the dev server's trash (node_modules/.cache/pk-assets), and the Studio keeps the version before.`, "Delete", true)) return;
    const j = await post("folder/delete", { dir }) as { ok: boolean; error?: string; kept?: string; written?: string[] };
    if (!j.ok) { host.status(`not deleted: ${j.error}`); return; }
    try { sessionStorage.removeItem(UNSENT); } catch { /* none */ }
    if (j.written?.length) saveDone(j.written, { option: null });
    if (cwd === dir || cwd.startsWith(dir + "/")) cwd = dir.slice(0, dir.lastIndexOf("/"));
    await refresh();
    host.status(`deleted the folder ${dir} (${n} file${n === 1 ? "" : "s"}; kept in ${j.kept})`);
  };
  const remove = async (a: Asset) => {
    // a prefab lives in layout.json, not in a file of its own: ⌫ on its tile is the menu's Delete (the file's own delete
    // below would have offered to delete the whole layout.json)
    if (a.kind === "prefab") { if (host.deletePrefab) host.deletePrefab(a.name); else host.status("not deleted: prefabs are deleted in the edit mode"); return; }
    if (isAnimFile(a) && host.animFiles) {
      const err = host.animFiles.remove(a.file);
      if (err) { host.status(`not deleted: ${err}`); return; }
      sel = null; void refresh(); return;
    }
    if (a.kind === "material") {
      const hold = matHold(); if (hold) { host.status(`not deleted: ${hold}`); return; }
      const used = host.usedBy(a);
      if (used.length) { host.status(`not deleted: ${a.name} is used by ${used.slice(0, 3).join(", ")}${used.length > 3 ? ` and ${used.length - 3} more` : ""}`); return; }
      if (!await ask(`Delete the material ${a.name}?\n\nIt is taken out of assets/materials.json (Undo save puts it back).`, "Delete", true)) return;
      if (await host.deleteMaterial(a.name)) carry(`deleted the material ${a.name} (Undo save puts it back)`);
      return;
    }
    const hold = writeHold(); if (hold) { host.status(`not deleted: ${hold}`); return; }
    const used = host.usedBy(a);
    if (used.length) { host.status(`not deleted: ${a.name} is used by ${used.slice(0, 3).join(", ")}${used.length > 3 ? ` and ${used.length - 3} more` : ""}`); return; }
    if (!await ask(`Delete ${a.file}?\n\nIt goes to the dev server's trash (node_modules/.cache/pk-assets), and the Studio keeps the version before.`, "Delete", true)) return;
    const j = await post("delete", { file: a.file });
    if (!j.ok) { host.status(`not deleted: ${j.error}`); return; }
    carry(`deleted ${a.file} (kept in ${j.kept})`);
  };
  // import: files from a picker or dropped from the desktop, into `into` (the folder they were dropped on, the one Import
  // Here… was asked on, else the one shown) and the folders in it when it takes them (an image into Textures or Sprites, a
  // glb or fbx into Models…), else into their type's folder, said so
  const importFiles = async (files: File[], into = cwd, provSeed = ""): Promise<string[] | null> => {
    const hold = writeHold(); if (hold) { host.status(`not imported: ${hold}`); return null; }
    if (!files.length) return null;
    const here = into.split("/")[1] ?? "", inside = into.startsWith(`assets/${here}/`) && here !== "scenes" ? into.slice(`assets/${here}/`.length) + "/" : "";
    const takes = (f: File) => !!KIND[here] && BY_EXT.some(([re, d]) => re.test(f.name) && (d === here || (d === "textures" && here === "ui")));
    const plan = files.map((f) => takes(f) ? { f, dir: here as string | undefined, sub: inside } : { f, dir: BY_EXT.find(([re]) => re.test(f.name))?.[1], sub: "" });
    const bad = plan.filter((p) => !p.dir).map((p) => p.f.name);
    if (bad.length) host.status(`skipped ${bad.join(", ")}: the project takes images, glb, fbx, mp3, woff / ttf / otf, env, js and scene (json) files`);
    const todo = plan.filter((p) => p.dir);
    if (!todo.length) return null;
    const prov = await askText(`Where ${todo.length > 1 ? `do these ${todo.length} files` : `does ${todo[0].f.name}`} come from? (D-041: every asset has a provenance line: a Unity branch and path, a Blender model you made, a file Will handed over…)`, provSeed, "Import");
    if (!prov) { host.status("not imported: a provenance line is needed"); return null; }
    const done: string[] = [], notes: string[] = [];
    for (const p of todo) if (into !== "assets" && !takes(p.f)) notes.push(`${p.f.name} went to ${label(`assets/${p.dir}`)}: ${label(into)} does not take it`);
    let presetFor: Preset | null = null;
    // every file read first, then all but the FBX sent at once: the first new file makes Vite reload the page, and a
    // file still waiting its turn here was never sent (a VFX's seven textures arrived three; Tyler, 2026-11-23). The
    // dev server writes each one it has whatever the page does meanwhile (an answer lost to the reload is asked for
    // after it: /__assets/result). An FBX is sent in its turn: its import may ask about its skeleton first
    const read = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, "")); r.onerror = () => no(r.error); r.readAsDataURL(f); });
    const bodies = await Promise.all(todo.map(async ({ f, dir, sub }) => ({ dir, sub, name: f.name, data: await read(f), provenance: prov } as Record<string, unknown>)));
    const early = todo.map(({ f }, i) => (/\.fbx$/i.test(f.name) ? null : post("import", bodies[i])));
    for (const [i, { f }] of todo.entries()) {
      const body = bodies[i];
      let j = await (early[i] ?? post("import", body));
      // an FBX with a skeleton: a character (its own clips, or a rig's of the project baked onto it) or a plain mesh
      if (!j.ok && j.needsRig) {
        const rigs = (j.rigs ?? []) as { file: string; name: string; clips: string[] }[];
        // the questions after the conversion asked here too (the workflow recording: four boxes for one import), kept for
        // the file the import makes: its rig when it is a humanoid, its own clips exported or not
        const extras: AskExtra[] = [
          { id: "rig", label: "If it is a humanoid", hint: "Unity's Avatar: Humanoid, found from its bones' names after the conversion", options: [["ikfk", "Auto rig: IK + FK"], ["fk", "Auto rig: FK only"], ["none", "No rig now (Inspector › Rig later)"]], value: "ikfk" },
          { id: "clips", label: "Its animation clips", hint: "Unity's Extract Animation clips: one .anim each in assets/animations/<name>/, to edit and add to an Animator; the model's own stay read only", options: [["keep", "Keep them read only"], ["export", "Export them to edit"]], value: "keep" },
        ];
        const pickRig = await askChoice(`${f.name} has a skeleton. Import it as:`, [
          { label: "A character, with its own animations", hint: "its rig and the clips in the FBX (none if it has none)", value: "own" },
          ...rigs.map((r) => ({ label: `A character, with the animations of ${r.name}`, hint: `${r.clips.length ? r.clips.join(", ") : "no clip"} · baked onto its bones by name (Mixamo-style names on both) · ${r.file}`, value: r.file })),
          { label: "A mesh (no skeleton)", hint: "as before: the model without its bones or clips", value: "mesh" },
        ], extras);
        presetFor = pickRig === "mesh" ? null : { rig: extras[0].value as "ikfk" | "fk" | "none", clips: extras[1].value === "export" };
        if (!pickRig) { notes.push(`${f.name}: not imported`); continue; }
        body.rig = pickRig; host.status(`importing ${f.name}${pickRig === "mesh" ? "" : " as a character"}: Blender is converting it…`);
        j = await post("import", body);
      }
      if (!j.ok && j.exists && await ask(`${j.error}. Replace it?`, "Replace", true)) j = await post("import", { ...body, replace: true });
      if (!j.ok) { notes.push(`${f.name}: ${j.error}`); continue; }
      done.push(`${j.file}${j.note ? ` (${j.note})` : ""}`); if (j.warn) notes.push(String(j.warn));
      // a humanoid character (Unity's Avatar: Humanoid): its rig offered, IK + FK chosen first (Tyler, 2026-11-09); asked
      // once this import is done, or after the reload Vite makes for the new file (kept in this tab until answered)
      if (typeof j.file === "string" && /\.glb$/i.test(j.file) && host.saveRig) { setRigAsk([...rigAsk().filter((x) => x !== j.file), String(j.file)]); if (presetFor) setPreset(String(j.file), presetFor); }
      presetFor = null;
    }
    carry(`${done.length ? `imported ${done.join(", ")}` : "nothing imported"}${notes.length ? ` · ${notes.join(" · ")}` : ""}`);
    void askRigs();
    return done.map((d) => d.split(" (")[0]);
  };
  // the imported glbs whose rig question is not answered yet (this tab: an import's reload would lose the question)
  const RIG_ASK = "pk-edit-rig-ask";
  // the answers given with "Import it as:" (its rig, its clips), by the file made: its questions not asked again
  type Preset = { rig: "ikfk" | "fk" | "none"; clips: boolean };
  const PRESETS = "pk-edit-import-presets";
  const presets = (): Record<string, Preset> => { try { return JSON.parse(sessionStorage.getItem(PRESETS) ?? "{}") as Record<string, Preset>; } catch { return {}; } };
  const setPreset = (file: string, p: Preset | null) => { const all = presets(); if (p) all[file] = p; else delete all[file]; try { sessionStorage.setItem(PRESETS, JSON.stringify(all)); } catch { /* asked instead */ } };
  const rigAsk = (): string[] => { try { return JSON.parse(sessionStorage.getItem(RIG_ASK) ?? "[]") as string[]; } catch { return []; } };
  const setRigAsk = (l: string[]) => { try { if (l.length) sessionStorage.setItem(RIG_ASK, JSON.stringify(l)); else sessionStorage.removeItem(RIG_ASK); } catch { /* asked now only */ } };
  let asking = false;
  const askRigs = async () => {
    if (asking || !host.saveRig) return;
    asking = true;
    try {
      for (let f = rigAsk()[0]; f; f = rigAsk()[0]) {
        // every question first, then the file off the list, then the writes: a reload the writes cause asks nothing twice
        const todo = await askImport(f);
        // its file not read yet (the dev server lists a new file a moment after it is written): kept, asked after the
        // reload Vite makes for it (or the next import); it was dropped unasked before (recorded workflow, 2026-11-11)
        if (todo === null) break;
        setRigAsk(rigAsk().filter((x) => x !== f));
        const said = await todo();
        if (said.length) carry(said.join(" · ")); // (kept over the reload new clip files make)
      }
    } finally { asking = false; }
  };
  window.setTimeout(() => void askRigs(), 1500); // after a reload: the questions an import left
  /** an imported glb's questions (Tyler, 2026-11-09): each humanoid skeleton "auto rig it?" (IK + FK first, FK only, not
   * now); its animation clips, when it has some, "export them to edit?" (a folder of .anim files named after the file);
   * the answers' writes, to run once every question is answered (what was done, as notes) */
  const askImport = async (file: string): Promise<(() => Promise<string[]>) | null> => {
    // the new file, tried for about 3 s (just written, the dev server may not serve it yet); null: not read (asked later)
    let buf: ArrayBuffer | null = null;
    for (let i = 0; i < 10 && !buf; i++) {
      try { const r = await fetch("/" + file, { cache: "no-store" }); if (r.ok && (r.headers.get("content-type") ?? "").includes("gltf")) buf = await r.arrayBuffer(); } catch { /* tried again */ }
      if (!buf) await new Promise((ok) => setTimeout(ok, 300));
    }
    if (!buf) return null;
    const preset = presets()[file] ?? null; setPreset(file, null);
    const rigs: { rig: string; file: RigFile }[] = [], notes: string[] = [];
    for (const sk of skeletonsOfGlb(buf)) {
      const hu = mapHumanoid(sk.bones);
      if (!hu.humanoid) continue;
      const pick = preset ? preset.rig : await askChoice(`Auto rig ${sk.rig} as a humanoid? (${REQUIRED.length} of ${REQUIRED.length} parts found in its ${sk.bones.length} bones)`, [
        { label: "Auto rig: IK + FK", hint: "a Target and a Hint on each hand and foot (the feet planted while the body moves), the other bones turned (FK); assets/models/" + sk.rig + ".rig.json", value: "ikfk" as const },
        { label: "FK only", hint: "the bones turned one by one, no IK handles", value: "fk" as const },
        { label: "Not now", hint: "the Inspector's Rig section sets it up later", value: "none" as const },
      ]);
      if (!pick || pick === "none") notes.push(`${sk.rig}: no rig (Inspector › Rig)`);
      else rigs.push({ rig: sk.rig, file: defaultRig(hu, pick === "ikfk") });
    }
    // its clips: exported as clips of the project's own, to edit (Unity's Extract Animation clips), in their own folder
    const { clips, skipped } = clipsOfGlb(buf), folder = (file.split("/").pop() ?? "Model").replace(/\.glb$/i, "").replace(/[^A-Za-z0-9_ ()-]/g, "_");
    let exportClips = false;
    if (clips.length && host.saveClips) {
      const list = clips.map((c) => c.name), shown = list.length > 6 ? `${list.slice(0, 6).join(", ")}…` : list.join(", ");
      exportClips = preset ? preset.clips : (await askChoice(`${file.split("/").pop()} has ${clips.length} animation clip${clips.length > 1 ? "s" : ""} (${shown}). Export ${clips.length > 1 ? "them" : "it"} to edit?`, [
        { label: "Export the clips", hint: `assets/animations/${folder}/: one .anim each (its keys, as Editable copy makes them), to edit in the Animation window and add to an Animator; the model's own clips stay as they are`, value: true },
        { label: "Not now", hint: "the model's clips stay read only (the Animation window's Editable copy makes one later)", value: false },
      ])) === true;
      if (!exportClips) notes.push(`${clips.length} clip(s) not exported`);
    }
    return async () => {
      const out = [...notes];
      for (const r of rigs) if (await host.saveRig!(r.rig, r.file)) out.push(`${r.rig}: rig set up (${r.file.ik.length ? "IK + FK" : "FK only"})`);
      if (exportClips) {
        const done = await host.saveClips!(folder, clips);
        if (done) out.push(`${done.length} clip(s) exported to assets/animations/${folder}/${done.some((d) => d.renamed) ? ` (${done.filter((d) => d.renamed).map((d) => `${d.from} as ${d.name}`).join(", ")}: the name was taken)` : ""}${skipped.length ? ` · not read: ${skipped.join(", ")}` : ""}`);
      }
      return out;
    };
  };
  // the Asset Library (Supercent-Vietnam/asset_library, run on this Mac: `python3 -m asset_finder library`): the models of the
  // Unity playables' branches, opened over the editor with the library's own SDK; the models applied come back as glb and
  // go through the import above, their provenance line written from the branch and path they were found at (D-041)
  const LIB_KEY = "pk-asset-library";
  const libraryUrl = () => { try { return localStorage.getItem(LIB_KEY) || "http://localhost:8767"; } catch { return "http://localhost:8767"; } };
  /** H3 (D-179): inside the Playable Studio, the Studio runs the library and says where (it starts it first when needed):
   * asked of the page that frames the editor, the answer taken only from it and only as an address on this Mac; outside
   * the Studio, or with no answer, the address above.
   * The answer also carries the team id of the project this editor belongs to, when the Studio knows it. The editor has
   * no way to that id of its own — it is a page served by a dev server and has never seen the team service — so it comes
   * the same way the address does. Given it, an Apply in the library is filed against that project; without it, the
   * library asks the person which project to file under (Tyler, 2026-11-18). */
  const libraryAddress = () => new Promise<{ url: string; studio: boolean; project: string | null }>((resolve) => {
    if (window.parent === window) return resolve({ url: libraryUrl(), studio: false, project: null });
    const done = (url: string, studio: boolean, project: string | null = null) => { removeEventListener("message", on); clearTimeout(t); resolve({ url, studio, project }); };
    const on = (e: MessageEvent) => {
      const d = e.data as { type?: unknown; url?: unknown; project?: unknown } | null;
      if (e.source !== window.parent || d?.type !== "pk-library") return;
      // an id as the team service writes them, and nothing else: it is put straight into the call to someone else's SDK
      const id = typeof d.project === "string" && /^[\w-]{1,64}$/.test(d.project) ? d.project : null;
      done(typeof d.url === "string" && /^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(d.url) ? d.url : "", true, id);
    };
    const t = setTimeout(() => done(libraryUrl(), false), 30000);
    addEventListener("message", on);
    window.parent.postMessage({ type: "pk-library" }, "*");
  });
  type LibInfo = { color?: number[]; texture?: string; shader?: string; texture_slots?: Record<string, string>; floats?: Record<string, number>;
    /** H3: run from packs, each material of the model's GLB, the Unity material it stands for and that one's base map */
    glb_materials?: { name: string; material?: string | null; texture?: string | null }[] };
  type LibDep = { id: string; kind: string; name: string; file: string; path?: string; branch?: string; commit?: string; info?: LibInfo };
  type LibAsset = { id: string; kind?: string; name: string; ext: string; file: string | null; glb?: ArrayBuffer | null; glb_file?: string | null; info?: LibInfo; dependencies?: LibDep[];
    occurrences: { playable: number; branch: string; commit?: string; path: string }[]; library?: { title?: string; repo?: string } };
  type LibSdk = { AssetLibrary: new (o: { url: string }) => { open(o: Record<string, unknown>): Promise<{ assets: LibAsset[] } | null> } };
  let libOpen = false;
  const short = (c?: string) => (c ? `@${c.slice(0, 9)}` : "");
  const fileName = (n: string) => n.replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_");
  /** the Asset Library opened over the editor: assets of one kind imported (`browse`: models from Models' tile and Assets ›
   * Asset Library…, materials from Materials', textures from Textures'), or, with a target, one model, material or texture
   * chosen to replace an asset on objects (Replace Asset…, the Scene Assets window) */
  /** what to ask the library for: a model as its GLB (the packs have no source); a material or a texture also "source", the
   * library's word for "with its dependencies": a library run from its clone sends a material's base texture only then (a
   * material came without its picture, plain white); run from the packs it sends them whatever is asked. A replacement of
   * any kind asks the same, as its choice may be a material */
  const libFormats = (kind?: string | null) => (kind === "model" ? ["glb"] : ["glb", "source"]);
  const openLibrary = async (replace?: LibReplace, browse: LibKind = "model") => {
    const hold = writeHold(); if (hold) { host.status(`Asset Library: ${hold}`); return; }
    if (libOpen) { host.status("the Asset Library is open already (its window is over the editor)"); return; }
    const where = await libraryAddress(), url = where.url.replace(/\/+$/, "");
    // in the Studio with no library to give (no GitHub linked, none of the person's games in it): its Assets tab says why
    if (where.studio && !url) { host.status("Asset Library: not available here yet. Open Assets in the Studio to see why"); return; }
    // the project the Apply is filed against; left out when the Studio did not say, and the library asks instead
    const forProject = where.project ? { project: where.project } : {};
    let sdk: LibSdk;
    try { sdk = await import(/* @vite-ignore */ `${url}/embed/asset-library.js`) as LibSdk; } catch {
      host.status(where.studio ? "Asset Library: it didn't answer. Open Assets in the Studio and try again"
        : `Asset Library: not running at ${url}. Start it in the asset_library clone: python3 -m asset_finder library (another address: localStorage "${LIB_KEY}")`);
      return;
    }
    libOpen = true;
    host.status(`Asset Library: opening${replace ? ` to replace ${replace.label}` : ""}…`);
    let res: { assets: LibAsset[] } | null = null;
    // No time limit of the editor's own: since the library's 2026-11-17 fix its open() always settles — it rejects by
    // itself when its window does not answer (15 s), does not finish loading (30 s more), is covered or is taken off the
    // page, and once the window is up it waits for the user, who may look through the library for as long as they like.
    // (The editor's own 25 s give-up, from when open() could hang, would have thrown that choice away.)
    try {
      res = await new sdk.AssetLibrary({ url }).open(replace
        ? { ...forProject, kinds: replace.kind ? [replace.kind] : ["model", "material", "texture"], formats: libFormats(replace.kind), multiple: false, title: `Replace ${replace.label}`, applyLabel: "Replace", target: { replace: replace.label, objects: replace.paths.length, page: location.pathname } }
        : (() => { const f = Object.values(LIB_FOLDERS).find((x) => x.kind === browse)!; return { ...forProject, kinds: [browse], formats: libFormats(browse), multiple: true, title: `Import ${browse === "vfx" ? "VFX" : `${browse}s`} into ${f.into}`, applyLabel: "Import", target: { folder: f.into, page: location.pathname } }; })());
    } catch (err) { host.status(`Asset Library: ${(err as Error).message}`); return; } // its message is written for the user
    finally { libOpen = false; }
    // every way out says something (Tyler, 2026-11-17: the button looked dead — the library answered nothing and the
    // editor returned without a word)
    if (!res) { host.status(`Asset Library: closed${replace ? ` without replacing ${replace.label}` : ""}`); return; }
    if (!res.assets.length) { host.status(`Asset Library: nothing chosen${replace ? `: ${replace.label} is as it was` : ""}`); return; }
    // H3 (D-179): a model as the library's packs give it (no Blender on the testers' Macs): its GLB as it is (no images in
    // it, quantized as the kit ships), each of its materials renamed to the Unity material it stands for (info.glb_materials)
    // so a mesh placed from it draws with that material; the base-colour textures (WebP ≤ 1024 px) to Textures (WebP at
    // ≤ 256 px there); each of those materials made in materials.json from its reading (toon for TCP2: colour, ramp, the
    // texture). A library run from its clone may hand over only the FBX: then, as before, the import's Blender conversion.
    // Normal and other data maps are left out: the import's WebP is lossy, theirs must not be (D-039). A material chosen
    // comes the same way (its base map, the material); a texture as itself.
    host.status(`Asset Library: fetching ${res.assets.length} asset${res.assets.length > 1 ? "s" : ""}…`);
    const files: File[] = [], from: string[] = [], seen = new Set<string>(), madeFrom = new Set<string>(), mats: PendingMat[] = [], left: string[] = [];
    const vfx: PendingVfx[] = [];
    const imgExt = (file: string) => (/\.(webp|png|jpe?g)(?=$|[?#])/i.exec(file)?.[0] ?? ".png").toLowerCase().replace(".jpeg", ".jpg");
    let family: string | undefined, texture: string | undefined;
    const get = async (file: string, name: string) => { const r = await fetch(new URL(file, `${url}/`)); if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`); return r.blob(); };
    for (const a of res.assets) {
      const kind = a.kind ?? "model", deps = a.dependencies ?? [], byId = new Map(deps.map((d) => [d.id, d])), o = a.occurrences[0];
      const got: File[] = [], texFrom: string[] = [];
      // a Unity material (the asset itself, or one of a model's): its base map imported, the material waiting to be made
      const material = async (m: LibDep, base?: string | null, bound = false) => {
        if (madeFrom.has(m.id)) return; madeFrom.add(m.id);
        const slots = m.info!.texture_slots ?? {}, baseId = base ?? slots._BaseMap ?? slots._MainTex ?? m.info!.texture ?? null;
        const t = baseId ? byId.get(baseId) : undefined, texName = t ? fileName(t.name) : null;
        if (t && texName && !seen.has(t.id)) {
          seen.add(t.id);
          got.push(new File([await get(t.file, t.name)], `${texName}${imgExt(t.file)}`));
          texFrom.push(`${t.name} ${t.branch ?? ""}${short(t.commit)}:${t.path ?? ""}`);
        }
        for (const [slot, id] of Object.entries(slots)) if (id !== baseId && !/^_(BaseMap|MainTex)$/.test(slot)) left.push(`${byId.get(id)?.name ?? id} (${m.name} ${slot})`);
        mats.push({ name: m.name, tex: texName, def: unityMaterial(m, texName), ...(bound ? { bound } : {}) });
      };
      try {
        if (kind === "model") {
          const base = fileName(a.name) || a.id;
          if (a.glb || a.glb_file) {
            const rename: Record<string, string> = {}, uses: [LibDep, string | null | undefined][] = [];
            for (const g of a.info?.glb_materials ?? []) {
              const m = g.material ? byId.get(g.material) : undefined;
              if (m?.info) { rename[g.name] = m.name; uses.push([m, g.texture]); }
            }
            const raw = a.glb ?? await (await get(a.glb_file!, a.name)).arrayBuffer(), named = renameGlbMaterials(raw, rename);
            for (const [m, tex] of uses) await material(m, tex, true);
            const unity = !!a.info?.glb_materials?.length || deps.some((d) => d.kind === "material" && d.info);
            if (!a.info?.glb_materials?.length) for (const m of deps.filter((d) => d.kind === "material" && d.info)) await material(m);
            // no Unity material read for it (the library converted its FBX in the browser): the model's own materials,
            // each made from the file itself, its colour and its picture (imported as a texture, 256 px as every
            // texture). Without them every mesh of it drew with M_Default, plain white: a pine tree came out a white
            // spike. Never one of the project's by the same name: that converter writes its UVs for its own picture
            // (stored flipped), so a project material made for the project's own model files does not fit them (a
            // counter came out with its wood on the wrong faces). Such a name is made the model's own in the file.
            let mine = named;
            if (!unity) {
              const taken = new Set(host.materials().map((x) => x.name)), rn: Record<string, string> = {};
              for (const m of glbOwnMaterials(named)) if (taken.has(m.name)) { let to = fileName(`${base}_${m.name}`); for (let i = 2; taken.has(to); i++) to = fileName(`${base}_${m.name}_${i}`); rn[m.name] = to; taken.add(to); }
              mine = renameGlbMaterials(named, rn);
            }
            if (!unity) for (const m of glbOwnMaterials(mine)) {
              if (madeFrom.has(`glb:${m.name}`)) continue; madeFrom.add(`glb:${m.name}`);
              const tex = m.image ? fileName(m.name.startsWith(`${base}_`) ? m.name : `${base}_${m.name}`) : null; // Counter_Counter, not Counter_Counter_Counter
              if (m.image && tex) { got.push(new File([m.image.data], `${tex}${m.image.ext}`)); texFrom.push(`${tex} (the picture inside ${a.name}'s model file)`); }
              mats.push({ name: m.name, tex, bound: true, def: {
                shader: "the model's own material", kind: "toon",
                source: `${o?.path ?? a.name} ${o?.branch ?? ""}${short(o?.commit)} (the model's own material: the Asset Library read no Unity material for it)`,
                color: m.color, ...(tex ? { tex } : {}), ramp: { threshold: 0.75, smoothing: 0.1 }, queue: 2000,
              } });
            }
            // its pictures out of the model file: a texture ships at 256 px, a picture inside a model at full size
            // the model first (its textures were added above as its materials were read): the import lists it first
            got.unshift(new File([stripGlbImages(mine)], `${base}.glb`));
          } else if (a.file && /^\.fbx$/i.test(a.ext)) {
            got.push(new File([await get(a.file, a.name)], `${base}.fbx`));
            for (const m of deps.filter((d) => d.kind === "material" && d.info)) await material(m);
          } else { host.status(`Asset Library: ${a.name} skipped: the library sent no model file for it`); continue; }
          family ??= base;
        } else if (kind === "material") {
          if (!a.info) throw new Error("the library sent no reading of it");
          await material({ id: a.id, kind, name: a.name, file: a.file ?? "", info: a.info, path: o?.path, branch: o?.branch, commit: o?.commit });
        } else if (kind === "texture") {
          const base = fileName(a.name) || a.id;
          if (!a.file) throw new Error("the library sent no file for it");
          got.push(new File([await get(a.file, a.name)], `${base}${imgExt(a.file)}`)); texture ??= base;
        } else if (kind === "vfx") {
          // a particle prefab as the library reads it (its systems): each system's picture to Textures (WebP at 256 px,
          // as every texture), then the FX objects made a prefab once the import has reloaded the page
          if (!a.file) throw new Error("the library sent no reading of it");
          const json = JSON.parse(await (await get(a.file, a.name)).text()) as Parameters<typeof vfxObjects>[0];
          const texName = new Map<string, string>();
          for (const id of new Set((json.systems ?? []).map((x) => x.material?.texture).filter((x): x is string => !!x))) {
            const t = byId.get(id); if (!t?.file) continue;
            const n = fileName(t.name); texName.set(id, n);
            if (seen.has(t.id)) continue; seen.add(t.id);
            got.push(new File([await get(t.file, t.name)], `${n}${imgExt(t.file)}`));
            texFrom.push(`${t.name} ${t.branch ?? ""}${short(t.commit)}:${t.path ?? ""}`);
          }
          const notes: string[] = [], objects = vfxObjects(json, (id) => (id ? texName.get(id) ?? null : null), notes);
          if (!objects.length) throw new Error("no particle system in it");
          vfx.push({ name: fileName(a.name) || a.id, objects, notes });
        } else { host.status(`Asset Library: ${a.name} skipped: a ${kind} is not imported here`); continue; }
      } catch (err) { host.status(`Asset Library: ${a.name} could not be fetched (${(err as Error).message})`); continue; }
      files.push(...got);
      from.push(`${o ? `${res.assets[0].library?.repo ?? "Unity"} ${o.branch}${short(o.commit)}:${o.path}${a.occurrences.length > 1 ? ` (+${a.occurrences.length - 1} more)` : ""}` : a.name}${texFrom.length ? `; its textures ${texFrom.join(", ")}` : ""}`);
    }
    if (!files.length && !mats.length && !vfx.length) return;
    // what is offered for import, for the editor's own check (edit-check E48): each file and a GLB's material names
    (window as { __pkLibFiles?: unknown }).__pkLibFiles = await Promise.all(files.map(async (f) => ({ name: f.name, materials: /\.glb$/i.test(f.name) ? glbMaterialNames(await f.arrayBuffer()) : undefined })));
    const rep = replace ? { ...replace, family, texture } : undefined;
    setPendingMats({ mats, left, done: [], expect: files.map((f) => f.name), replace: rep, ...(vfx.length ? { vfx } : {}) });
    const title = res.assets[0].library?.title ?? "Asset Library";
    // into assets: each file to its own folder by its extension (the models to Models, their textures to Textures)
    const done = files.length ? await importFiles(files, "assets", `${from.join(" · ")} · via the ${title} Asset Library (${res.assets.map((a) => a.id).join(", ")})`) : [];
    if (!done) { setPendingMats(null); return; }
    // the new files reload the page (the manifest changes): the materials are made after it, else here a moment later
    setPendingMats({ mats, left, done: done.length ? done : ["no file"], expect: files.map((f) => f.name), replace: rep, ...(vfx.length ? { vfx } : {}) });
    window.setTimeout(() => void makePendingMats(), files.length ? 3000 : 0);
  };
  // the Asset Library's materials waiting for their textures' import and the reload it brings (a material saved while the
  // page reloads is written but its call fails): kept in this tab, made once the import is done and the page settled; then
  // the replacement asked for (its model needs the page loaded with the new glb: the page reloads once more for it)
  /** bound: the model's GLB names it (its material renamed to it): one of that name already in materials.json is used */
  type PendingMat = { name: string; tex: string | null; def: Record<string, unknown>; bound?: boolean };
  /** `expect`: the files sent to the import. The import's own save reloads the page as soon as they land, so the line
   * after that await may never run — without this, the replacement waiting on it was lost without a word. */
  /** a VFX waiting for its textures' import: its FX objects, and what the reading left out or played otherwise */
  type PendingVfx = { name: string; objects: VfxObject[]; notes: string[] };
  type Pending = { mats: PendingMat[]; left: string[]; done: string[]; expect?: string[]; replace?: LibReplace & { family?: string; texture?: string }; vfx?: PendingVfx[] };
  const LIB_MATS = "pk-edit-lib-mats", LIB_REPL = "pk-edit-lib-replace";
  const pendingMats = (): Pending | null => { try { return JSON.parse(sessionStorage.getItem(LIB_MATS) ?? "null") as Pending | null; } catch { return null; } };
  const setPendingMats = (l: Pending | null) => { try { if (l) sessionStorage.setItem(LIB_MATS, JSON.stringify(l)); else sessionStorage.removeItem(LIB_MATS); } catch { /* made now only */ } };
  const makePendingMats = async () => {
    // the import's reload may have cut the line that wrote `done`: what was sent is enough to go on
    const l = pendingMats(); if (!l?.done.length && !l?.expect?.length) return; // not sent yet (or its question is open)
    setPendingMats(null);
    const made: string[] = [];
    // one already made from the same Unity material (its source line: the .mat @ commit) is used again, not copied
    const kept: string[] = [];
    for (const m of l.mats) {
      const had = host.materialFrom?.(String(m.def.source ?? "")) ?? (m.bound && host.materials().some((x) => x.name === m.name) ? m.name : null);
      if (had) { made.push(had); kept.push(had); continue; }
      const n = await host.createMaterial(null, null, { name: m.name, def: m.def, exact: m.bound }); if (n) made.push(n);
    }
    // the VFX: each a prefab of its FX objects (shown in the VFX folder)
    const fx: string[] = [];
    for (const v of l.vfx ?? []) {
      const id = await host.makeVfxPrefab?.(v.name, v.objects); if (id) fx.push(id);
      if (v.notes.length) console.info(`[Asset Library] ${v.name}: played as near as the kit can (the library's reading is approximate):\n  ${[...new Set(v.notes)].join("\n  ")}`);
    }
    if (fx.length && !l.replace) { carry(`Asset Library: ${fx.length > 1 ? `the VFX ${fx.join(", ")} made prefabs` : `the VFX ${fx[0]} made a prefab`} (in VFX: drag it into the scene)${(l.vfx ?? []).some((v) => v.notes.length) ? " · some of its settings played as near as the kit can: Console" : ""}`); try { sessionStorage.setItem(REVEAL, `${VFX}/${fx[0]}`); } catch { /* shown once */ } return; }
    const done = (l.done.length ? l.done : l.expect ?? []).filter((d) => d !== "no file");
    const said = `Asset Library: ${done.length ? `imported ${done.join(", ")}` : "nothing imported"}${made.length > kept.length ? ` · made ${made.filter((m) => !kept.includes(m)).join(", ")} in assets/materials.json (from the Unity materials)` : ""}${kept.length ? ` · ${kept.join(", ")} kept (already in assets/materials.json: the model uses it)` : ""}${l.mats.length && !made.length ? " · no material made" : ""}${l.left.length ? ` · not imported: ${l.left.join(", ")} (normal and data maps need a near-lossless encode, D-039)` : ""}`;
    if (!l.replace) {
      if (made.length) { try { sessionStorage.setItem(REVEAL, `${MATS}/${made[0]}`); } catch { /* shown once */ } void refresh().then(() => revealFile(`${MATS}/${made[0]}`, true)); }
      carry(said); return;
    }
    const r: LibReplaced = { ...l.replace, material: made[0] ?? null, said };
    if (r.family && !host.hasFamily?.(r.family)) { // the new glb is not loaded in this page yet
      try { sessionStorage.setItem(LIB_REPL, JSON.stringify(r)); } catch { /* lost */ }
      carry(`${said} · loading ${r.family} to put it on ${r.label}…`); location.reload(); return;
    }
    await host.libraryReplace?.(r);
  };
  const finishReplace = async () => {
    let r: LibReplaced | null = null; try { r = JSON.parse(sessionStorage.getItem(LIB_REPL) ?? "null") as LibReplaced | null; sessionStorage.removeItem(LIB_REPL); } catch { /* none */ }
    if (r) await host.libraryReplace?.(r);
  };
  window.setTimeout(() => { void makePendingMats(); void finishReplace(); }, 1800); // after an import's reload
  /** a Unity material as the library reads it → an entry of materials.json (TCP2's toon: StandardMaterial + the toon plugin;
   * Unity's Standard kept as it is, Babylon's PBR: Assets › Convert Standard Materials to Toony Colors turns it, asked for;
   * Will, 2026-12-01) */
  const unityMaterial = (m: LibDep, tex: string | null): Record<string, unknown> => {
    const i = m.info!, f = i.floats ?? {}, toon = /toony colors/i.test(i.shader ?? "");
    const c = (i.color ?? [1, 1, 1, 1]).slice(0, 3).map((v) => Math.round(v * 1e4) / 1e4);
    return {
      shader: i.shader ?? "Standard", kind: toon ? "toon" : "standard",
      source: `${m.path ?? m.name} ${m.branch ?? ""}${short(m.commit)} (the Asset Library's reading)`,
      color: c, ...(tex ? { tex } : {}),
      ...(toon ? { ramp: { threshold: f._RampThreshold ?? 0.75, smoothing: f._RampSmoothing ?? 0.1 } } : { glossiness: f._Glossiness ?? 0, metallic: f._Metallic ?? 0 }),
      queue: 2000,
    };
  };
  const picker = el("input") as HTMLInputElement; picker.type = "file"; picker.multiple = true; picker.style.display = "none"; box.append(picker);
  let pickInto = cwd;
  picker.onchange = () => { void importFiles([...(picker.files ?? [])], pickInto); picker.value = ""; };
  // a Unity particle prefab with all its Particle Systems (the root's and each child's) made a prefab of the layout, as
  // Unity's Import Package brings a prefab with what it uses: read from the Unity project's Git checkout (read-only,
  // D-041; build/assets-edit.mjs unity/fx, ship/unity-particles.mjs), the folder asked once and kept for the next
  const UNITY_KEY = "pk-unity-project";
  const importUnityFx = async () => {
    const hold = writeHold(); if (hold) { host.status(`not imported: ${hold}`); return; }
    let last = ""; try { last = localStorage.getItem(UNITY_KEY) ?? ""; } catch { /* asked each time */ }
    const repo = await askText("The Unity project's folder (its Git checkout: the prefab is read from its last commit, nothing in it changes):", last, "Next");
    if (!repo) return;
    host.status(`reading the particle prefabs of ${repo}…`);
    const l = await post("unity/prefabs", { repo }) as { ok: boolean; error?: string; repo?: string; ref?: string; branch?: string; prefabs?: string[] };
    if (!l.ok) { host.status(`not imported: ${l.error}`); return; }
    try { localStorage.setItem(UNITY_KEY, repo); } catch { /* not kept */ }
    if (!l.prefabs?.length) { host.status(`no prefab with a Particle System in ${l.repo} (${l.branch ?? ""} @ ${l.ref})`); return; }
    const path = await askChoice(`A particle prefab of ${l.repo!.split("/").pop()} (${l.branch && l.branch !== "HEAD" ? `${l.branch} @ ` : ""}${l.ref}): ${l.prefabs.length} with a Particle System`,
      l.prefabs.map((p) => ({ label: p.split("/").pop()!.replace(/\.prefab$/, ""), hint: p.split("/").slice(0, -1).join("/"), value: p })), [], { search: true });
    if (!path) return;
    host.status(`importing ${path.split("/").pop()}: reading its Particle Systems…`);
    const body = { repo: l.repo, path, ref: l.ref };
    let j = await post("unity/fx", body);
    if (!j.ok && j.exists && await ask(`${String(j.error).replace(/^./, (c) => c.toUpperCase())}. Replace it with this one? (Every instance in the scene plays the new one.)`, "Replace", true)) j = await post("unity/fx", { ...body, replace: true });
    if (!j.ok) { host.status(`not imported: ${j.error}`); return; }
    const warn = (j.warn as string[] | undefined) ?? [];
    if (warn.length) console.info(`[Import Unity FX] ${j.prefab}: what the kit plays otherwise or not:\n  ${warn.join("\n  ")}`);
    carry(`imported the VFX ${j.prefab} from ${path.split("/").pop()} (${j.note}): in VFX, drag it into the scene${warn.length ? ` · ${warn.length} note(s) in the console: ${warn[0]}${warn.length > 1 ? " …" : ""}` : ""}`);
  };
  const pick = (into = cwd) => { const hold = writeHold(); if (hold) { host.status(`not imported: ${hold}`); return; } pickInto = into; picker.click(); };
  imp.onclick = () => pick();
  // files from the desktop dropped on the panel
  const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes("Files");
  body.ondragover = (e) => { if (!hasFiles(e)) return; e.preventDefault(); grid.classList.add("drop"); };
  body.ondragleave = (e) => { if (!body.contains(e.relatedTarget as Node)) grid.classList.remove("drop"); };
  body.ondrop = (e) => { if (!hasFiles(e)) return; e.preventDefault(); grid.classList.remove("drop"); void importFiles([...(e.dataTransfer?.files ?? [])]); };

  // keys while the grid has the focus (the editor's own Delete / F2 act on the scene)
  grid.onkeydown = (e) => {
    if (renaming) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a") { e.preventDefault(); e.stopPropagation(); picked = new Set([...tiles.keys()].filter((x) => x.kind !== "folder").map(keyOf)); for (const [x, el2] of tiles) el2.classList.toggle("sel", picked.has(keyOf(x))); host.status(`${picked.size} assets selected`); return; }
    if (e.key === "Escape" && picked.size > 1) { e.preventDefault(); e.stopPropagation(); picked = new Set(sel ? [keyOf(sel)] : []); renderGrid(); return; }
    if (!sel) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d" && (isAnimFile(sel) || sel.kind === "material")) { e.preventDefault(); e.stopPropagation(); if (isAnimFile(sel)) duplicateAnim(sel); else void makeMaterial(sel.name); return; }
    if (e.key === "F2" || (e.key === "Enter" && !/^(folder|model)$/.test(sel.kind))) { e.preventDefault(); e.stopPropagation(); if (sel.kind === "folder" || sel.kind === "mesh") return; const hold = isAnimFile(sel) ? null : sel.kind === "material" ? matHold() : writeHold(); if (hold) { host.status(`not renamed: ${hold}`); return; } renaming = sel.file; renderGrid(); }
    else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); e.stopPropagation(); if (sel.kind !== "folder" && sel.kind !== "mesh") void remove(sel); }
    else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); go(sel.file); }
  };
  // Unity's rectangle selection in the Project window: a drag from the grid's empty space boxes tiles (⌘ / Ctrl or Shift:
  // added to the chosen ones)
  {
    const band = el("div"); band.style.cssText = "position:fixed;z-index:40;display:none;border:1px solid #6fb3ff;background:rgba(111,179,255,.12);pointer-events:none";
    document.body.append(band);
    let box: { x: number; y: number; base: Set<string>; on: boolean } | null = null;
    grid.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || (e.target !== grid && !(e.target as Element).classList?.contains("empty"))) return;
      box = { x: e.clientX, y: e.clientY, base: e.shiftKey || e.metaKey || e.ctrlKey ? new Set(picked) : new Set(), on: false };
      e.preventDefault(); grid.focus();
    });
    window.addEventListener("pointermove", (e) => {
      if (!box) return;
      if (!box.on && Math.hypot(e.clientX - box.x, e.clientY - box.y) < 4) return;
      box.on = true;
      const x0 = Math.min(box.x, e.clientX), x1 = Math.max(box.x, e.clientX), y0 = Math.min(box.y, e.clientY), y1 = Math.max(box.y, e.clientY);
      Object.assign(band.style, { display: "block", left: `${x0}px`, top: `${y0}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
      picked = new Set(box.base);
      for (const [a, t] of tiles) { const r = t.getBoundingClientRect(); if (r.right > x0 && r.left < x1 && r.bottom > y0 && r.top < y1 && a.kind !== "folder") picked.add(keyOf(a)); }
      for (const [x, t] of tiles) t.classList.toggle("sel", picked.has(keyOf(x)));
    });
    window.addEventListener("pointerup", () => {
      const b = box; box = null; band.style.display = "none";
      if (!b) return;
      if (!b.on) { if (!b.base.size) { picked = new Set(); sel = null; for (const t of tiles.values()) t.classList.remove("sel"); showFoot(); } return; }
      const last = [...tiles.keys()].filter((x) => picked.has(keyOf(x))).pop() ?? null;
      sel = last; anchor = last ? keyOf(last) : null; showFoot();
      host.status(picked.size ? `${picked.size} assets selected: drag them onto a folder (or meshes into the scene)` : "no asset in the box");
    });
  }
  grid.oncontextmenu = (e) => { if (e.target !== grid && !(e.target as Element).classList?.contains("empty")) return; e.preventDefault(); menu({ kind: "folder", name: label(cwd), file: cwd }, e.clientX, e.clientY, true); };
  q.oninput = renderGrid; q.onkeydown = (e) => e.stopPropagation();
  zoom.oninput = () => { dock.zoom = +zoom.value; keep(); renderGrid(); };
  const setOpen = (v: boolean) => { dock.open = v; box.classList.toggle("folded", !v); split.style.display = v ? "" : "none"; fold.textContent = v ? "▾" : "▸"; fold.title = v ? "fold the Project panel" : "open the Project panel"; apply(); keep(); };
  fold.onclick = () => setOpen(!dock.open); title.onclick = () => { if (activeTab !== "project") showTab("project"); else setOpen(!dock.open); }; title.style.cursor = "pointer";
  split.onpointerdown = (e) => {
    e.preventDefault(); split.setPointerCapture(e.pointerId); split.classList.add("drag");
    split.onpointermove = (m) => { dock.h = innerHeight - 24 - m.clientY; apply(); };
    split.onpointerup = () => { split.onpointermove = null; split.classList.remove("drag"); dock.h = Math.max(MIN_H, Math.min(dock.h, innerHeight - 34 - 24 - MIN_VIEW)); keep(); };
  };
  split.ondblclick = () => { dock.h = 220; apply(); keep(); };
  window.addEventListener("resize", () => { if (dock.open && dock.h > innerHeight - 34 - 24 - MIN_VIEW) apply(); });

  const setPv = (v: boolean) => { dock.pvOpen = v; applyPv(); keep(); };
  // its header: folds or opens it; with nothing chosen, opens it (empty) or puts it back to its header, for now only
  pvHead.onclick = () => { if (dock.pvOpen && !hasPv) { pvForce = !pvForce; applyPv(); } else setPv(!dock.pvOpen); };
  pvSplit.onpointerdown = (e) => {
    e.preventDefault(); pvSplit.setPointerCapture(e.pointerId); pvSplit.classList.add("drag");
    pvSplit.onpointermove = (m) => { dock.pv = innerHeight - 24 - m.clientY; applyPv(); };
    pvSplit.onpointerup = () => { pvSplit.onpointermove = null; pvSplit.classList.remove("drag"); dock.pv = Math.max(PV_MIN, Math.min(dock.pv, innerHeight - 34 - 24 - 120)); keep(); };
  };
  pvSplit.ondblclick = () => { dock.pv = 240; applyPv(); keep(); };
  window.addEventListener("resize", applyPv);

  document.body.append(box, split, pop, pvDock, pvSplit);
  setOpen(dock.open); setPv(dock.pvOpen);
  renderTree(); renderGrid();
  void refresh();
  // a write answered after Vite's reload: the Studio told of its files now; and its message shown
  void hello.then(async () => {
    let id: string | null = null, msg: string | null = null;
    try { id = sessionStorage.getItem(UNSENT); sessionStorage.removeItem(UNSENT); msg = sessionStorage.getItem(CARRY); sessionStorage.removeItem(CARRY); } catch { /* none */ }
    if (msg) host.status(msg);
    // a material just made or renamed: shown in its folder after the save's reload
    let rv: string | null = null;
    try { rv = sessionStorage.getItem(REVEAL); sessionStorage.removeItem(REVEAL); } catch { /* none */ }
    if (rv) { await refresh(); setOpen(true); revealFile(rv, true); if (rv.startsWith(MATS + "/")) host.showMaterial(rv.slice(MATS.length + 1)); }
    // a scene asked for before the save's reload: opened now
    let next: string | null = null;
    try { next = sessionStorage.getItem(NEXT); sessionStorage.removeItem(NEXT); } catch { /* none */ }
    if (next && writes) { await refresh(); if (!host.unsaved()) void openSceneAs(next); }
    if (id && writes) { const j = await (await fetch(`/__assets/result?id=${id}`, { headers: { "x-pk-edit": "1" } })).json() as { ok: boolean; written?: string[] }; if (j.ok && j.written?.length) saveDone(j.written, { option: null }); }
  });
  /** a file's folder opened in the Project panel and the file selected; `ping`: scrolled to and marked for a moment */
  function revealFile(file: string, ping = false, which?: (a: Asset) => boolean): boolean {
    const f = file.replace(/\/[^/]+$/, ""), a = folders.get(f)?.files.find((x) => x.file === file && (!which || which(x)));
    return !!a && showAsset(f, a, ping);
  }
  /** an asset of a folder shown: the folder opened, the asset selected; `ping`: scrolled to and marked for a moment */
  function showAsset(f: string, a: Asset, ping: boolean): boolean {
    if (activeTab !== "project") showTab("project"); // a docked window's tab on: the folders come back
    go(f); sel = a; renderGrid();
    const t = tiles.get(a) ?? [...tiles].find(([x]) => x.file === a.file && x.kind === a.kind && x.name === a.name)?.[1];
    if (ping && t) { t.scrollIntoView({ block: "nearest" }); t.classList.remove("ping"); void t.offsetWidth; t.classList.add("ping"); setTimeout(() => t.classList.remove("ping"), 1200); }
    return true;
  }
  return {
    el: box,
    dock: dockApi,
    importAssets: () => pick(),
    openLibrary: () => void openLibrary(),
    replaceFromLibrary: (r) => void openLibrary(r),
    // the Add tab's list: the meshes of the models and the prefabs, each with the picture the panel draws for its own tile
    placeables: () => [...folders.values()].flatMap((f) => f.files)
      .filter((a) => a.kind === "mesh" || a.kind === "prefab")
      .filter((a, i, l) => l.findIndex((b) => b.kind === a.kind && b.name === a.name && b.family === a.family) === i)
      .sort((x, y) => x.name.localeCompare(y.name))
      .map((a): Placeable => a.kind === "mesh"
        ? { kind: "mesh", name: a.name, family: a.family, file: a.file, thumb: async () => {
            const got = host.mesh(a.family ?? "", a.name);
            return got?.mesh && got.mesh.getTotalVertices() ? await meshThumb(`proj|${a.family ?? ""}|${a.name}`, got.mesh, got.material) : null;
          } }
        : { kind: "prefab", name: a.name, file: a.file, thumb: async () => {
            const had = prefabPics.get(a.name); if (had) return had;
            const view = host.prefabView?.(a.name) ?? null; if (!view?.parts.length) return null;
            const url = await prefabThumb(`proj|prefab|${a.name}|${view.parts.length}`, view.parts);
            if (url) prefabPics.set(a.name, url);
            return url;
          } }),
    allAssets: () => [...folders.values()].flatMap((f) => f.files).filter((a, i, l) => a.kind !== "mesh" && l.findIndex((b) => b.file === a.file) === i).map((a) => ({ file: a.file, name: a.name, kind: a.kind })),
    libraryOff: () => (writes === false ? OFF : null),
    saveSceneAs: () => void saveSceneAs(),
    openScene: () => openScene,
    newFolder: () => void newFolder(cwd),
    newMaterial: () => void makeMaterial(null),
    reveal(file: string) {
      setOpen(true);
      if (revealFile(file, true)) return true;
      // made a moment ago and not listed yet: listed, then shown
      if (host.pendingAnim?.().includes(file)) { void refresh().then(() => revealFile(file, true)); return true; }
      return false;
    },
    refresh() { void refresh(); },
    showFolder(dir: string) { if (!folders.has(dir)) return false; setOpen(true); showTab("project"); sel = null; go(dir); return true; },
    /** Unity's ping of an asset: a material's tile (whatever folder holds it) shown and marked, the panel opened */
    pingMaterial(name: string): boolean {
      for (const [, fo] of folders) { const a = fo.files.find((x) => x.kind === "material" && x.name === name); if (a) { setOpen(true); return revealFile(a.file, true); } }
      return false;
    },
    pingMesh(family: string, name: string): boolean {
      // (a glb opens onto its meshes as a folder of its own: the mesh's tile is in that one)
      for (const [dir, fo] of folders) {
        const a = fo.files.find((x) => x.kind === "mesh" && x.family === family && x.name === name);
        if (a) { setOpen(true); return showAsset(dir, a, true); }
      }
      for (const [dir, fo] of folders) { const a = fo.files.find((x) => x.kind === "model" && x.name === family); if (a) { setOpen(true); return showAsset(dir, a, true); } }
      return false;
    },
    async beforeSave() {
      // a project's first save (A6: the question came at the first step and means nothing to a non-developer): the layout
      // is kept as the scene Main without asking; Save Scene As… makes another, and the Scene name above opens them
      if (writes !== true || openScene) return;
      const taken = new Set(sceneNames());
      let name = "Main"; for (let i = 2; taken.has(name); i++) name = `Main ${i}`;
      await keepAsScene(name);
      host.status(`kept as the scene ${name} (Project › Scenes; Save Scene As… makes another)`);
    },
  };
}
