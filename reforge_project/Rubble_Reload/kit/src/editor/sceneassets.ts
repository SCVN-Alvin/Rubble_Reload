// Kit. Dev only: the Scene Assets window (Window › Scene Assets): every asset the open scene uses — its models (each mesh
// the objects draw), their materials, those materials' textures — as a grid like the Asset Library's: a thumbnail, the
// name, how many objects use it (a click selects them), and Replace Asset…, which opens the Asset Library and puts what is
// chosen in its place on every object that uses it (the imported files go to Models, Textures and Materials).
import { dockable, type DockApi } from "./floatwin";
import { editMode } from "./basic";
import { dragAsset, hideDragImage } from "./assetdrag";
import type { Placeable } from "./project";

export type SceneAssetKind = "model" | "material" | "texture";
export interface SceneAsset {
  kind: SceneAssetKind;
  name: string;
  /** a model's glb (family) */
  family?: string;
  /** the objects using it (their paths) */
  users: string[];
  /** a texture's materials (the ones it is replaced in) */
  materials?: string[];
  /** the thumbnail: an image URL, a material's colour and texture, or one drawn later */
  thumb: { url?: string; color?: string; tex?: string; later?: () => Promise<string> };
  /** why it cannot be replaced (a character, a prefab's part, a primitive…) */
  off?: string | null;
  /** Basic: the thing it is a part of (the whole object a click picks), for grouping a model's parts under one heading */
  thing?: string;
}

/** a file's name as words, for Basic (Tyler, 2026-11-24: "Bulldozer_Wheel_B…" was a name only its maker reads): the
 * technical prefix off (SM_, M_, T_…), the underscores and dashes as spaces, words split where the case turns; and the
 * artist's low-poly mark off the end (Tyler, 2026-11-24, the timed test's dry run: MetalBarrierlp read "Metal
 * Barrierlp"): _lp, _Low, _LOD0 as its own word, or "lp" glued after a consonant
 * in a camel-case name (MetalBarrierlp; SeaKelp, Help, Gulp stay: English words end in a vowel + lp) */
export function niceName(n: string): string {
  const t = n.replace(/^(SM|SK|M|T|P|FX|Mesh)_/, "")
    .replace(/[_\- ]+(lp|low|lod\d*)$/i, "")
    .replace(/^(?=.*[a-z][A-Z])(.*[b-df-hj-km-np-tv-z])lp$/, "$1");
  const s = t.replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim();
  return s || n;
}
export interface SceneAssetsHost {
  scan(): SceneAsset[];
  replace(a: SceneAsset): void;
  /** the same objects given a model the project already has (no Asset Library in it) */
  fromProject?(a: SceneAsset): void;
  /** what the project has to put in the scene (the Add tab); left out: the window has the one tab it always had */
  addables?(): Placeable[];
  /** one of them placed without a drag (a double-click on its tile): in front of the camera */
  place?(a: Placeable): void;
  /** the object chosen in the view, for the Replace row: the name to say and why its model cannot be changed */
  picked?(): { label: string; why: string | null } | null;
  /** that one object's model replaced — the selection alone, never every object drawing the same model */
  replacePicked?(from: "scene" | "project" | "library"): void;
  /** the colour of the thing in hand: the material it draws with, how many others draw with it, and whether it has a
   * texture the colour tints rather than replaces */
  colour?(): { mat: string; hex: string; users: number; tinted: boolean } | null;
  /** the thing in hand's real size, in metres (one unit is one metre: the scale the props are built at): across, deep,
   * and how tall. Basic shows no numbers anywhere else, and a height checked against the character standard has to be
   * read somewhere (Tyler, 2026-11-20) */
  size?(): { w: number; d: number; h: number } | null;
  /** the colours this playable already uses, offered before any other */
  palette?(): string[];
  /** the material the thing draws with, recoloured. Every object drawing it changes, which the row says first: the
   * alternative, a copy of the material for this object alone, was taken out — on a thing built of parts (a crate of
   * six panels) it recoloured one panel and left the other five, which is not what anyone means by "this one"
   * (Tyler, 2026-11-19: "nếu không bake được vào prefab thì nên đổi màu material có sẵn thôi"). */
  setColour?(hex: string): void;
  /** a textured thing's main colour changed where it is drawn (Tyler's list, 2026-11-24: an atlas's region recoloured):
   * the picture's pixels under this thing's UVs that have its main colour take the new one, its marks, dirt and other
   * colours kept; the picture is a new file, the material moved onto it (the Advanced Material tab's change) */
  areaColour?(hex: string): void;
  /** the Asset Library opened to bring models into the project (the Add tab lists what the project already has) */
  importFromLibrary?(): void;
  select(paths: string[]): void;
  /** one of a model's objects chosen and brought into view: Basic has no hierarchy, so a thing that is off screen or
   * behind something else can be reached no other way (Tyler, 2026-11-20) */
  show?(path: string): void;
  status(msg: string): void;
  dock?(): DockApi | null;
  /** more tabs after In the scene and Add (Basic's Numbers): each draws its own body; the Replace row and the search
   * are the asset tabs' own, so they are off while one of these is shown */
  pages?: { id: string; label: string; title: string; render(body: HTMLElement): void }[];
  /** a note for the AI on the thing in hand (Basic's Ask the AI): kept in assets/notes.json with Save, where the agent
   * reads it; null when nothing is in hand */
  ask?(text: string): void;
  /** Basic: the thing in hand's own values, its gameplay components' plain fields (and its parts'); [] when it has none */
  values?(): ThingValues[];
  /** one of them changed (one undo step) */
  setValue?(path: string, type: string, key: string, value: unknown): void;
}
/** one plain field of a component on the thing in hand, as Basic shows it */
export interface ThingValue { key: string; label: string; kind: "number" | "bool" | "text" | "choice" | "color"; value: unknown;
  min?: number; max?: number; step?: number; unit?: string; choices?: [string, string][]; hint?: string }
/** a component on the thing in hand (or on one of its parts: `part`), its plain fields, and how many more Advanced has */
export interface ThingValues { path: string; type: string; label: string; part: string | null; fields: ThingValue[]; more: number }
export interface SceneAssetsWindow { toggle(on?: boolean): void; isOpen(): boolean; refresh(): void;
  /** the selection changed: the Replace row says what is chosen now (the grid is left as it is) */
  pickChanged(): void }

const CSS = `
.pk-sa { position: fixed; z-index: 14; display: none; flex-direction: column; background: #1b2025; border: 1px solid #3d464f; border-radius: 5px;
  box-shadow: 0 6px 18px rgba(0,0,0,.45); font: 12px system-ui, sans-serif; color: #e8ecef; overflow: hidden; outline: none; }
.pk-sa.on { display: flex; }
.pk-sa .hd { display: flex; align-items: center; gap: 6px; padding: 5px 8px; border-bottom: 1px solid #2c333a; background: #20262c; flex-wrap: wrap; }
.pk-sa .hd b { font-weight: 600; } .pk-sa .hd .sp { flex: 1; } .pk-sa .hd .n { color: #8a96a3; }
.pk-sa button { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 7px; cursor: pointer; }
.pk-sa button:hover { background: #36404a; } .pk-sa button.on { background: #3a6ea5; border-color: #4f86c0; } .pk-sa .x { background: none; border: 0; color: #8a96a3; }
.pk-sa button:disabled { opacity: .45; cursor: default; }
.pk-sa input { font: inherit; color: inherit; background: #12161a; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 6px; width: 140px; }
.pk-sa .body { flex: 1; overflow: auto; padding: 6px 8px 10px; }
.pk-sa .grp { color: #8a96a3; font-size: 11px; margin: 8px 2px 4px; text-transform: uppercase; letter-spacing: .04em; }
.pk-sa .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 8px; }
.pk-sa .tile { display: flex; flex-direction: column; background: #22292f; border: 1px solid #2c333a; border-radius: 5px; overflow: hidden; }
.pk-sa .tile:hover { border-color: #4f86c0; }
.pk-sa .pic { position: relative; aspect-ratio: 1; background: repeating-conic-gradient(#2a3036 0 25%, #20252a 0 50%) 0 0 / 16px 16px; background-size: cover; background-position: center; }
.pk-sa .pic img { width: 100%; height: 100%; object-fit: contain; display: block; }
/* a picture takes a moment to make, and some models never get one. Bare, the tile showed the checks of its own
   background and read as broken (Tyler, 2026-11-19). Now it says which it is. */
.pk-sa .pic .wait, .pk-sa .pic .nopic { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: #6d7a87; }
.pk-sa .pic .wait { background: #22272c; }   /* over the checks, which on their own read as a broken picture */
.pk-sa .pic .wait::after { content: ""; width: 46%; height: 46%; border-radius: 8px; background: #3d4751; animation: pk-sa-wait 1.1s ease-in-out infinite; }
@keyframes pk-sa-wait { 0%, 100% { opacity: .5; } 50% { opacity: 1; } }
.pk-sa .pic .nopic { font: 10px system-ui, sans-serif; letter-spacing: .02em; }
.pk-sa .pic .ball { position: absolute; inset: 14%; border-radius: 50%; background-size: cover; background-blend-mode: multiply;
  box-shadow: inset -10px -12px 22px rgba(0,0,0,.55), inset 6px 6px 14px rgba(255,255,255,.18); }
.pk-sa .pic .kind { position: absolute; left: 5px; top: 5px; font-size: 9px; font-weight: 700; padding: 1px 4px; border-radius: 3px; background: #e0a83a; color: #1b1b1b; }
.pk-sa .pic .kind.material { background: #7cc4ff; } .pk-sa .pic .kind.texture { background: #9be08a; }
.pk-sa .meta { padding: 5px 6px 6px; display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.pk-sa .meta .nm { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pk-sa .meta .us { color: #8a96a3; font-size: 11px; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pk-sa .meta .us:hover { color: #9ad0ff; text-decoration: underline; }
.pk-sa .meta button { margin-top: 2px; }
.pk-sa .none { color: #8a96a3; padding: 10px; }
/* the two tabs: what the scene uses, and what there is to add to it (the Basic editor's way of placing things) */
.pk-sa .tabs { display: flex; gap: 2px; padding: 4px 8px 0; background: #1b2025; border-bottom: 1px solid #2c333a; }
.pk-sa .tabs button { background: none; border: 0; border-bottom: 2px solid transparent; border-radius: 4px 4px 0 0;
  padding: 3px 10px; color: #9aa5b0; font-weight: 600; }
.pk-sa .tabs button:hover { background: #232a31; color: #e8ecef; }
.pk-sa .tabs button.on { color: #f0c65a; border-bottom-color: #f0c65a; background: #22292f; }
/* the Replace row: what is chosen in the view, and the three places its model can come from (this one object only) */
.pk-sa .pick, .pk-sa .get { display: none; align-items: center; gap: 6px; flex-wrap: wrap; padding: 6px 8px; border-bottom: 1px solid #2c333a; background: #1e242a; }
.pk-sa .pick.on, .pk-sa .get.on { display: flex; }
.pk-sa .get .lab { color: #8a96a3; }
.pk-sa .get button { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 4px; padding: 2px 8px; cursor: pointer; }
.pk-sa .get button:hover { background: #36404a; }
.pk-sa .pick .who { font-weight: 600; max-width: 40%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pk-sa .pick .lab { color: #8a96a3; }
.pk-sa .pick .no { color: #c9a24a; font-size: 11px; }
/* the size of the thing in hand, on a line of its own under the colours */
.pk-sa .pick .size { flex-basis: 100%; display: flex; gap: 8px; align-items: baseline; }
.pk-sa .pick .size .v { font-variant-numeric: tabular-nums; color: #e8ecef; }
/* a model's own objects, by name: the only way in Basic to reach one that cannot be clicked in the view */
.pk-sa .meta .line { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.pk-sa .meta .line .us { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.pk-sa .meta .more { flex: none; padding: 1px 7px; font: 11px system-ui, sans-serif; color: #c9d1d8;
  background: #2c333a; border: 1px solid #3d464f; border-radius: 3px; cursor: pointer; }
.pk-sa .meta .more:hover { background: #36404a; color: #fff; }
.pk-sa .objs { display: none; margin-top: 4px; max-height: 148px; overflow: auto; }
.pk-sa .objs.on { display: block; }
.pk-sa .objs .obj { display: block; width: 100%; text-align: left; padding: 3px 6px; margin-bottom: 2px;
  font: 11px system-ui, sans-serif; color: #c9d1d8; background: #232a30; border: 1px solid #2c333a; border-radius: 3px;
  cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pk-sa .objs .obj:hover { background: #2f3942; color: #fff; }
/* the colours of this playable, and one that opens the system's picker */
.pk-sa .sw { width: 20px; height: 20px; padding: 0; border-radius: 4px; border: 1px solid #5a646e; cursor: pointer; }
.pk-sa .sw.on { outline: 2px solid #f0c65a; outline-offset: 1px; }
.pk-sa .pick input[type=color] { width: 24px; height: 22px; padding: 0; background: none; border: 1px solid #5a646e; border-radius: 4px; cursor: pointer; }
.pk-sa .pick .shared { color: #c9a24a; font-size: 11px; }
.pk-sa .pic .kind.prefab { background: #c9a2ff; }
.pk-sa .tile.add { cursor: grab; }
.pk-sa .tile.add:active { cursor: grabbing; }
.pk-sa .tile.add:hover { border-color: #e0a83a; }
.pk-sa .tile.add .how { color: #6f7b86; font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Basic: a lighter ground under the models' pictures (a black tyre vanished on the dark checks) */
html.pk-basic .pk-sa .pic { background: repeating-conic-gradient(#6b7580 0 25%, #606a74 0 50%) 0 0 / 16px 16px; }
html.pk-basic .pk-sa .pic .wait { background: #5d6670; }
/* Basic: a thing of several models, folded under its name */
.pk-sa button.thing { display: block; width: 100%; text-align: left; margin: 8px 0 4px; padding: 5px 8px; background: #22292f; border: 1px solid #2c333a; border-radius: 5px; font-weight: 600; }
.pk-sa button.thing:hover { border-color: #4f86c0; }
/* the colour's two modes on a textured thing */
.pk-sa .pick .modes { display: inline-flex; gap: 0; }
.pk-sa .pick .modes button { border-radius: 0; padding: 1px 7px; } .pk-sa .pick .modes button:first-child { border-radius: 4px 0 0 4px; } .pk-sa .pick .modes button:last-child { border-radius: 0 4px 4px 0; border-left: 0; }
/* Ask the AI, under the thing in hand: a note in the user's words */
.pk-sa .pick .vals { flex-basis: 100%; display: flex; flex-direction: column; gap: 4px; padding: 6px 0 2px; border-top: 1px solid #2c333a; }
.pk-sa .pick .vals .vh { color: #9aa5b0; font-size: 11px; display: flex; gap: 6px; align-items: baseline; }
.pk-sa .pick .vals .vh b { color: #e8ecef; font-weight: 600; font-size: 12px; }
.pk-sa .pick .vals .vr { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 8px; align-items: center; }
.pk-sa .pick .vals .vr > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #c9d1d8; }
.pk-sa .pick .vals .vr .ctl { display: flex; gap: 6px; align-items: center; justify-content: flex-end; }
.pk-sa .pick .vals input[type=range] { width: 96px; accent-color: #c9a54a; }
.pk-sa .pick .vals input[type=number] { width: 58px; }
.pk-sa .pick .vals input[type=text] { width: 140px; }
.pk-sa .pick .vals input[type=number], .pk-sa .pick .vals input[type=text], .pk-sa .pick .vals select { font: inherit; color: #e8ecef; background: #12161a; border: 1px solid #3d464f; border-radius: 3px; padding: 2px 5px; box-sizing: border-box; }
.pk-sa .pick .vals input[type=checkbox] { accent-color: #c9a54a; margin: 0; }
.pk-sa .pick .vals input[type=color] { width: 32px; height: 20px; padding: 0; border: 1px solid #3d464f; background: none; }
.pk-sa .pick .vals .u { color: #8a96a3; font-size: 11px; min-width: 22px; }
.pk-sa .pick .vals .more { color: #8a96a3; font-size: 11px; }
.pk-sa .pick .ask { flex-basis: 100%; display: flex; flex-wrap: wrap; gap: 6px; align-items: flex-start; }
.pk-sa .pick .ask textarea { flex: 1 1 100%; font: inherit; color: inherit; background: #12161a; border: 1px solid #3d464f; border-radius: 4px; padding: 4px 6px; resize: vertical; }
.pk-sa .pick .ask .hint { color: #8a96a3; font-size: 11px; flex: 1; align-self: center; }
.pk-sa button.go { background: #c9a54a; border-color: #c9a54a; color: #1b2026; font-weight: 600; }
/* Basic's Numbers: the game's values, a row each (as Tune draws them while playing) */
.pk-sa .nrow { padding: 6px 2px; border-bottom: 1px solid #262d33; }
.pk-sa .nrow .t { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.pk-sa .nrow .t input { width: 72px; text-align: right; }
.pk-sa .nrow.moved .t span:first-child { color: #ffd27a; }
.pk-sa .nrow input[type=range] { width: 100%; margin: 3px 0 0; accent-color: #c9a54a; background: none; border: 0; padding: 0; }
.pk-sa .nrow .lh { display: flex; justify-content: space-between; color: #6f7b86; font-size: 10px; }
.pk-sa .nrow .rs { color: #8a96a3; font-size: 10px; }
.pk-sa .nlead { color: #8a96a3; font-size: 11px; margin: 2px 2px 6px; }
`;

export function sceneAssetsWindow(h: SceneAssetsHost): SceneAssetsWindow {
  if (!document.getElementById("pk-sa-css")) { const s = document.createElement("style"); s.id = "pk-sa-css"; s.textContent = CSS; document.head.append(s); }
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const box = el("div", "ed pk-sa"); box.tabIndex = -1;
  const count = el("span", "n", ""), q = el("input") as HTMLInputElement, again = el("button", "", "↻ Rescan"), x = el("button", "x", "✕");
  q.placeholder = "Search assets"; again.title = "scan the scene again (after objects or materials change)"; x.title = "close Scene Assets";
  // Basic shows models and nothing else: it has no Inspector, so a material or a texture listed here leads nowhere
  // (Tyler, 2026-11-18: "dọn cột phải"). The filter buttons and the scan button go with them.
  const plain = editMode() === "basic";
  const kinds: SceneAssetKind[] = plain ? ["model"] : ["model", "material", "texture"];
  const shown = new Set<SceneAssetKind>(kinds);
  const filt = kinds.map((k) => { const b = el("button", "on", k === "model" ? "Models" : k === "material" ? "Materials" : "Textures"); b.onclick = () => { if (shown.has(k)) shown.delete(k); else shown.add(k); b.classList.toggle("on", shown.has(k)); render(); }; return b; });
  const hd = el("div", "hd");
  hd.append(el("b", "", "Scene Assets"), count, el("span", "sp"), ...(plain ? [] : filt), q, ...(plain ? [] : [again]), x);
  const body = el("div", "body");
  // the tabs, only where the host has something to place (the editor always does; a test host may not)
  let tab: string = "scene";
  const page = () => h.pages?.find((x) => x.id === tab) ?? null;
  const tabs = el("div", "tabs");
  const tabBtn = (id: string, label: string, title: string) => {
    const b = el("button", id === tab ? "on" : "", label) as HTMLButtonElement;
    b.title = title;
    b.onclick = () => { tab = id; for (const o of tabs.children) o.classList.toggle("on", o === b); refresh(); };
    return b;
  };
  if (h.addables) tabs.append(
    tabBtn("scene", "In the scene", "every model, material and texture the scene draws"),
    tabBtn("add", "Add", "what this project has to put in the scene: drag one into the view"),
    ...(h.pages ?? []).map((x) => tabBtn(x.id, x.label, x.title)),
  );
  // the Replace row: the object chosen in the view, and the three places a new model for it can come from. It replaces on
  // that one object (Tyler: "chọn object trong scene để replace"), unlike a tile's Replace Asset…, which changes every
  // object drawing that model.
  const pick = el("div", "pick");
  const get = el("div", "get");   // the Add tab's row. Its own class, never "pick": the Replace row is found by that
  /** the Add tab lists what this project already has, and said nothing about where more comes from (Tyler,
   * 2026-11-19). The Asset Library brings models into the project; after an import they are in this list. */
  const renderGet = () => {
    get.replaceChildren();
    const on = tab === "add" && !!h.importFromLibrary;
    get.classList.toggle("on", on);
    if (!on) return;
    get.append(el("span", "lab", "Bring more in from"));
    const b = el("button", "", "the Asset Library") as HTMLButtonElement;
    b.title = "the Asset Library: what is chosen there is brought into this project, then it is here to place";
    b.onclick = () => h.importFromLibrary?.();
    get.append(b);
  };
  const renderPick = () => {
    const p = page() ? null : h.picked?.() ?? null;
    pick.classList.toggle("on", !!p && !!h.replacePicked);
    if (!p) return;
    pick.replaceChildren(el("span", "lab", "Replace"), el("span", "who", p.label));
    if (p.why) { pick.append(el("span", "no", p.why)); renderSize(); renderValues(); renderAsk(p.label); return; }
    pick.append(el("span", "lab", "with a model from"));
    for (const [from, label, title] of [
      ["scene", "this scene", "a model another object of this scene already draws"],
      ["project", "the project", "a model this project has in assets/models"],
      ["library", "the Asset Library", "the Asset Library: what is chosen there is brought into the project first"],
    ] as const) {
      const b = el("button", "", label) as HTMLButtonElement;
      b.title = `put ${title} on ${p.label} (only this object)`;
      b.onclick = () => h.replacePicked?.(from);
      pick.append(b);
    }
    renderColour(p.label);
    renderSize();
    renderValues();
    renderAsk(p.label);
  };
  /** the thing in hand's own values (Tyler, 2026-11-24: "chỉnh các giá trị riêng của vật đang chọn"): a pad's price, a
   * pile's worth, the player's speed, each where the thing is, not in the Inspector Basic does not have. A change is one
   * undo step; the box is read again when something else changes them (an undo), unless the user is typing in it */
  let valsBox: HTMLElement | null = null, valsSig = "";
  const fillValues = (box: HTMLElement, list: ThingValues[]) => {
    valsSig = JSON.stringify(list);
    box.replaceChildren();
    for (const c of list) {
      const hd = el("div", "vh"); hd.append(el("b", "", c.label)); if (c.part) hd.append(el("span", "", `on ${c.part}`));
      box.append(hd);
      for (const f of c.fields) {
        const row = el("label", "vr"), name = el("span", "", f.label), ctl = el("span", "ctl");
        row.title = f.hint ? `${f.label}: ${f.hint}` : f.label;
        const set = (v: unknown) => { h.setValue?.(c.path, c.type, f.key, v); valsSig = JSON.stringify(h.values?.() ?? []); };
        if (f.kind === "number") {
          const num = el("input") as HTMLInputElement; num.type = "number"; num.step = String(f.step ?? "any"); num.value = String(f.value ?? "");
          if (f.min !== undefined) num.min = String(f.min); if (f.max !== undefined) num.max = String(f.max);
          if (f.min !== undefined && f.max !== undefined && f.max - f.min <= 1000) {
            const r = el("input") as HTMLInputElement; r.type = "range"; r.min = String(f.min); r.max = String(f.max); r.step = String(f.step ?? (f.max - f.min) / 100); r.value = num.value;
            r.oninput = () => { num.value = r.value; };
            r.onchange = () => set(Number(r.value));
            num.addEventListener("change", () => { r.value = num.value; });
            ctl.append(r);
          }
          num.onchange = () => { const v = Number(num.value); if (num.value.trim() !== "" && Number.isFinite(v)) set(v); else num.value = String(f.value ?? ""); };
          ctl.append(num, el("span", "u", (f.unit ?? "").replace(/^u(?=$|\/)/, "m")));   // one unit is one metre, as the Size line says
        } else if (f.kind === "bool") {
          const cb = el("input") as HTMLInputElement; cb.type = "checkbox"; cb.checked = !!f.value; cb.onchange = () => set(cb.checked); ctl.append(cb);
        } else if (f.kind === "choice") {
          const sel = el("select") as HTMLSelectElement;
          for (const [v, l] of f.choices ?? []) { const o = el("option", "", l) as HTMLOptionElement; o.value = v; sel.append(o); }
          sel.value = String(f.value ?? ""); sel.onchange = () => set(sel.value); ctl.append(sel);
        } else if (f.kind === "color" && /^#[0-9a-f]{6}$/i.test(String(f.value ?? ""))) {
          const ci = el("input") as HTMLInputElement; ci.type = "color"; ci.value = String(f.value); ci.onchange = () => set(ci.value); ctl.append(ci);
        } else {
          const t = el("input") as HTMLInputElement; t.type = "text"; t.value = String(f.value ?? ""); t.onchange = () => set(t.value); ctl.append(t);
        }
        for (const i of ctl.querySelectorAll("input, select")) i.addEventListener("keydown", (e) => { e.stopPropagation(); if ((e as KeyboardEvent).key === "Enter") (i as HTMLElement).blur(); });
        row.append(name, ctl); box.append(row);
      }
      if (c.more) box.append(el("span", "more", `${c.more} more (other objects, sounds, pictures) in the Advanced editor`));
    }
  };
  const renderValues = () => {
    valsBox = null;
    const list = h.values?.() ?? []; if (!list.length) return;
    const box = el("div", "vals"); valsBox = box;
    fillValues(box, list);
    pick.append(box);
  };
  setInterval(() => {
    const box = valsBox; if (!box?.isConnected || box.contains(document.activeElement)) return;
    const list = h.values?.() ?? [], sig = JSON.stringify(list);
    if (sig !== valsSig) { if (list.length) fillValues(box, list); else renderPick(); }
  }, 500);
  /** Ask the AI (Tyler, 2026-11-24, Basic's first package): what should change about the thing in hand, in the user's
   * words, kept as a note on it for the agent. Basic cannot make everything; it can point at the right thing */
  let askOpen = false;
  const renderAsk = (label: string) => {
    if (!h.ask) return;
    const row = el("div", "ask");
    const open = el("button", askOpen ? "on" : "", "Ask the AI…") as HTMLButtonElement;
    open.title = `tell the AI what should change about ${label}: a note on it, which the AI reads`;
    row.append(open);
    if (askOpen) {
      const t = el("textarea") as HTMLTextAreaElement; t.rows = 2; t.placeholder = `What should change about ${label}? e.g. "make it bounce when the player touches it"`;
      const send = el("button", "go", "Add note") as HTMLButtonElement;
      const add = () => { const v = t.value.trim(); if (!v) { t.focus(); return; } h.ask?.(v); askOpen = false; renderPick(); };
      send.onclick = add;
      t.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) add(); if (e.key === "Escape") { askOpen = false; renderPick(); } };
      row.append(t, send, el("span", "hint", "Save keeps it; the AI reads it the next time you write to it in the chat."));
      setTimeout(() => t.focus(), 0);
    }
    open.onclick = () => { askOpen = !askOpen; renderPick(); };
    pick.append(row);
  };
  /** the size line, kept current: a drag, an undo, the turn buttons, a resize all change it, and there is no one place
   * every one of those passes through — so the line reads it a few times a second while it is on screen */
  let sizeV: HTMLElement | null = null;
  const sizeText = () => {
    const z = h.size?.() ?? null;
    if (!z) return "";
    const f = (v: number) => (v >= 10 ? v.toFixed(1) : v.toFixed(2));
    return `${f(z.w)} × ${f(z.d)} m · ${z.h < 0.01 ? "flat" : `${f(z.h)} m tall`}`;   // a ground plate has no height to report
  };
  const renderSize = () => {
    if (!h.size) return;
    const t = sizeText(); if (!t) return;
    const row = el("div", "size");
    sizeV = el("span", "v", t);
    row.append(el("span", "lab", "Size"), sizeV);
    pick.append(row);
  };
  setInterval(() => { if (sizeV?.isConnected) { const t = sizeText(); if (t && sizeV.textContent !== t) sizeV.textContent = t; } }, 300);
  /** the colour line under the Replace line: this playable's own colours, the system's picker, and — when the material
   * is shared — what changing it reaches and the way to change this one alone */
  /** the colours offered, held still while one object is in hand. They are read from the project, so picking one can
   * leave the colour that object had used by nothing — the list then loses an entry and every swatch after it shifts
   * under the pointer. Kept per object instead, and rebuilt when a colour it does not hold turns up. */
  let palHeld: { key: string; list: string[] } | null = null;
  const paletteFor = (key: string, current: string) => {
    const fresh = () => {
      const list = [...(h.palette?.() ?? [])];
      if (!list.some((x) => x.toLowerCase() === current.toLowerCase())) list.push(current);
      return list;
    };
    if (!palHeld || palHeld.key !== key || !palHeld.list.some((x) => x.toLowerCase() === current.toLowerCase())) {
      palHeld = { key, list: fresh() };
    }
    return palHeld.list;
  };
  /** the colour row's mode on a textured thing: Tint (the material's colour over the whole picture) or Main colour (the
   * picture's main colour where this thing is drawn) */
  // kept for the tab: a Main colour reloads the page (a new picture), and the row came back on Tint
  let areaMode = (() => { try { return sessionStorage.getItem("pk-sa-area") === "1"; } catch { return false; } })();
  const renderColour = (label: string) => {
    const c = h.colour?.() ?? null; if (!c || !h.setColour) return;
    const area = areaMode && c.tinted && !!h.areaColour;
    pick.append(el("span", "lab", "Colour"));
    if (c.tinted && h.areaColour) {
      const modes = el("span", "modes");
      for (const [on, text, title] of [[false, "Tint", "the colour over its whole picture: every part of it, the dark ones a little"], [true, "Main colour", "only the picture's main colour where this is drawn: its marks, dirt and other colours stay"]] as const) {
        const b = el("button", area === on ? "on" : "", text) as HTMLButtonElement; b.title = title;
        b.onclick = () => { areaMode = on; try { sessionStorage.setItem("pk-sa-area", on ? "1" : "0"); } catch { /* this page only */ } renderPick(); };
        modes.append(b);
      }
      pick.append(modes);
    }
    const swatches: HTMLButtonElement[] = [];
    for (const hex of paletteFor(`${label}|${c.mat}`, c.hex)) {
      const b = el("button", "sw") as HTMLButtonElement;
      b.style.background = hex; b.title = area ? `${hex}: its main colour becomes this` : `${hex}${c.tinted ? " (over its texture)" : ""}`;
      b.classList.toggle("on", !area && hex.toLowerCase() === c.hex.toLowerCase());
      b.onclick = () => (area ? h.areaColour?.(hex) : h.setColour?.(hex));
      swatches.push(b); pick.append(b);
    }
    const any = el("input") as HTMLInputElement;
    any.type = "color"; any.value = c.hex; any.title = "any other colour";
    // a picked colour, not every step of the drag: each Main colour is a picture made and saved
    if (area) any.onchange = () => h.areaColour?.(any.value); else any.oninput = () => h.setColour?.(any.value);
    pick.append(any);
    if (area) pick.append(el("span", "lab", "· its main colour, where it is drawn; marks and other colours stay"));
    else if (c.tinted) pick.append(el("span", "lab", "· over its texture"));
    // said before the click, not after: this reaches every object drawing the same material
    if (c.users > 1 && !area) pick.append(el("span", "shared", `· changes ${c.users} things that share this colour`));
    if (area && c.users > 1) pick.append(el("span", "shared", "· other things drawn from the same part of the picture change too"));
    void label; void swatches;
  };
  box.append(hd, ...(h.addables ? [tabs] : []), get, pick, body);
  document.body.append(box);
  for (const t of ["pointerdown", "wheel", "keydown"]) box.addEventListener(t, (e) => e.stopPropagation());

  let list: SceneAsset[] = [], adds: Placeable[] = [];
  const openThings = new Set<string>(); // Basic's things unfolded
  const LABEL: Record<SceneAssetKind, string> = { model: "Models", material: "Materials", texture: "Textures" };
  const tile = (a: SceneAsset) => {
    const t = el("div", "tile"), pic = el("div", "pic"), meta = el("div", "meta");
    t.dataset.kind = a.kind; t.dataset.name = a.name;
    if (a.thumb.url) { const im = el("img") as HTMLImageElement; im.src = a.thumb.url; im.alt = a.name; pic.append(im); }
    else if (a.kind === "material") { const b = el("span", "ball"); b.style.backgroundColor = a.thumb.color ?? "#ccc"; if (a.thumb.tex) b.style.backgroundImage = `url("${a.thumb.tex}")`; pic.append(b); }
    else if (a.thumb.later) { const w = el("span", "wait"); pic.append(w); void a.thumb.later().then((u) => { w.remove(); if (!u) { pic.append(el("span", "nopic", "no picture")); return; } const im = el("img") as HTMLImageElement; im.src = u; im.alt = a.name; pic.prepend(im); }); }
    else pic.append(el("span", "nopic", "no picture"));
    pic.append(el("span", `kind ${a.kind}`, a.kind.toUpperCase()));
    const nm = el("span", "nm", plain ? niceName(a.name) : a.name); nm.title = a.family ? `${a.name} · ${a.family}.glb` : a.materials?.length ? `${a.name} · in ${a.materials.join(", ")}` : a.name;
    const us = el("span", "us", `${a.users.length} object${a.users.length === 1 ? "" : "s"}`);
    us.title = `select them: ${a.users.map((p) => p.split("/").pop()).join(", ")}`;
    us.onclick = () => h.select(a.users);
    // and each of them by name, for finding one that cannot be clicked in the view
    const objs = el("div", "objs");
    const more = el("button", "more", "▸") as HTMLButtonElement;
    more.title = `the ${a.users.length} object${a.users.length === 1 ? "" : "s"} drawing ${a.name}, by name — click one and the view goes to it`;
    more.onclick = () => {
      const open = objs.classList.toggle("on");
      more.textContent = open ? "▾" : "▸";
      if (!open || objs.childElementCount) return;
      objs.append(...a.users.map((path) => {
        const r = el("button", "obj", path.split("/").pop()!) as HTMLButtonElement;
        r.title = `${path} — take me to it`;
        r.onclick = () => h.show?.(path);
        return r;
      }));
    };
    // the two buttons name where a replacement comes from, not what they do to it (Tyler, 2026-11-18: "chữ replace
    // asset thay bằng Asset Library"); the tile's own "N objects" above them says how far the swap reaches
    const rep = el("button", "", "Asset Library") as HTMLButtonElement;
    rep.disabled = !!a.off; rep.title = a.off ?? `open the Asset Library and put the ${a.kind} chosen there in place of ${a.name} on ${a.users.length === 1 ? "its object" : `all ${a.users.length} objects`}`;
    rep.onclick = () => h.replace(a);
    // the same swap with a model the project already has: no library needed
    const own = el("button", "", "From the project") as HTMLButtonElement;
    own.disabled = a.kind !== "model" || !h.fromProject;
    own.title = a.kind !== "model" ? "models only" : `put a model this project already has in place of ${a.name} on ${a.users.length === 1 ? "its object" : `all ${a.users.length} objects`}`;
    own.onclick = () => h.fromProject?.(a);
    const line = el("div", "line"); line.append(us, more);   // the count and the way to the names, on one row
    meta.append(nm, line, rep, own, objs);
    t.append(pic, meta);
    return t;
  };
  // a thing to place: its picture, its name, and the drag itself. The drag is the Project panel's (assetdrag.ts), so the
  // view's own ghost, its drop point and the undo step are the ones that panel's tiles already use.
  const addTile = (a: Placeable) => {
    const t = el("div", "tile add"), pic = el("div", "pic"), meta = el("div", "meta");
    t.dataset.kind = a.kind; t.dataset.name = a.name;
    const wait = el("span", "wait"); pic.append(wait);
    void a.thumb().then((u) => {
      wait.remove();
      if (!pic.isConnected) return;
      if (!u) { pic.append(el("span", "nopic", "no picture")); return; }
      const im = el("img") as HTMLImageElement; im.src = u; im.alt = a.name; im.draggable = false; pic.prepend(im);
    });
    pic.append(el("span", `kind ${a.kind === "prefab" ? "prefab" : "model"}`, a.kind === "prefab" ? "PREFAB" : "MODEL"));
    const nm = el("span", "nm", plain ? niceName(a.name) : a.name);
    nm.title = a.kind === "prefab" ? `${a.name}: a prefab of this project` : `${a.name} · ${a.family ?? ""}.glb`;
    meta.append(nm, el("span", "how", "drag into the view"));
    t.append(pic, meta);
    t.draggable = true;
    t.title = `drag ${a.name} into the view and let go where it should stand (double-click: in front of the camera)`;
    t.ondragstart = (e) => {
      dragAsset({ kind: a.kind, name: a.name, file: a.file, family: a.family });
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "copy"; e.dataTransfer.setData("text/plain", a.name);
        // no browser picture under the pointer (Tyler, 2026-12-01: "kéo object 3D thật ra ngoài"): the Scene view shows
        // the model itself there, as Unity's drag does, and a label with its name elsewhere (editor.ts), as the Project panel's
        hideDragImage(e.dataTransfer);
      }
    };
    t.ondragend = () => dragAsset(null);
    t.ondblclick = () => h.place?.(a);
    return t;
  };

  const render = () => {
    for (const b of filt) b.style.display = tab === "add" ? "none" : ""; // the kinds belong to the scene's tab
    const pg = page();
    q.style.display = pg ? "none" : "";
    if (pg) { body.replaceChildren(); count.textContent = ""; pg.render(body); return; }
    if (tab === "add") {
      body.replaceChildren();
      const s = q.value.trim().toLowerCase(), l = adds.filter((a) => !s || a.name.toLowerCase().includes(s));
      count.textContent = plain && l.length === adds.length ? `${l.length} to place` : `${l.length} of ${adds.length}`;
      if (!adds.length) { body.append(el("div", "none", "This project has nothing to place yet: it has no model and no prefab.")); return; }
      for (const [k, label] of [["mesh", "Models"], ["prefab", "Prefabs"]] as const) {
        const g = l.filter((a) => a.kind === k); if (!g.length) continue;
        const grid = el("div", "grid"); grid.append(...g.map(addTile));
        body.append(el("div", "grp", `${label} · ${g.length}`), grid);
      }
      if (!l.length) body.append(el("div", "none", `Nothing here is called "${q.value.trim()}".`));
      return;
    }
    body.replaceChildren();
    const s = q.value.trim().toLowerCase(), l = list.filter((a) => shown.has(a.kind) && (!s || a.name.toLowerCase().includes(s)));
    const all = plain ? list.filter((a) => shown.has(a.kind)).length : list.length;
    count.textContent = plain && l.length === all ? `${l.length} model${l.length === 1 ? "" : "s"}` : `${l.length} of ${all}`;
    if (!list.length) { body.append(el("div", "none", "The scene draws no model yet.")); return; }
    // Basic: a thing made of several models (the bulldozer: body, saw, four wheels) under one folded heading, then every
    // thing of one model in one grid (Tyler, 2026-11-24: seven tiles for one bulldozer, where a click picks it whole)
    if (plain) {
      const groups = new Map<string, SceneAsset[]>();
      for (const a of l.filter((x) => x.kind === "model")) { const k = a.thing ?? a.name; groups.set(k, [...(groups.get(k) ?? []), a]); }
      const many = [...groups].filter(([, g]) => g.length > 1).sort(([x], [y]) => x.localeCompare(y)), one = [...groups].filter(([, g]) => g.length === 1).flatMap(([, g]) => g);
      for (const [thing, g] of many) {
        const open = !!q.value.trim() || openThings.has(thing);
        const head = el("button", "thing", `${open ? "▾" : "▸"} ${niceName(thing)} · ${g.length} parts`) as HTMLButtonElement;
        head.title = `${thing}: the ${g.length} models it is made of`;
        head.onclick = () => { if (openThings.has(thing)) openThings.delete(thing); else openThings.add(thing); render(); };
        body.append(head);
        if (open) { const grid = el("div", "grid"); grid.append(...g.map(tile)); body.append(grid); }
      }
      // the rest straight after, with no heading (Basic's column has none: 2026-11-18, "dọn cột phải")
      if (one.length) { const grid = el("div", "grid"); grid.append(...one.map(tile)); body.append(grid); }
      return;
    }
    for (const k of kinds) {
      const g = l.filter((a) => a.kind === k); if (!g.length) continue;
      const grid = el("div", "grid"); grid.append(...g.map(tile));
      // one kind only (Basic): the heading would say again what the title already says
      if (kinds.length > 1) body.append(el("div", "grp", `${LABEL[k]} · ${g.length}`));
      body.append(grid);
    }
  };
  const refresh = () => { if (!open) return; if (tab === "add") adds = h.addables?.() ?? []; else if (!page()) list = h.scan(); renderGet(); renderPick(); render(); };
  q.oninput = render;
  again.onclick = () => { refresh(); h.status(tab === "add" ? `Scene Assets: ${adds.length} model(s) and prefab(s) to place` : `Scene Assets: ${list.length} assets in the scene`); };

  let open = false;
  const KEY = "pk-edit-scene-assets";
  const place = dockable({
    id: "scene-assets", label: "Scene Assets", box, handle: hd, dock: () => h.dock?.() ?? null,
    // Basic has no menu to open this again, so it cannot be dragged loose, floated or closed from here
    fixed: plain,
    defaults: () => ({ x: Math.max(8, innerWidth - 600 - 330), y: 90, w: 600, h: 470 }),
    onClose: () => toggle(false),
  });
  const toggle = (on = !open) => {
    const was = open; open = on; box.classList.toggle("on", on);
    if (on && !was) { place.show(); refresh(); } else if (!on && was) place.hide();
    try { sessionStorage.setItem(KEY, open ? "1" : "0"); } catch { /* not kept */ }
  };
  x.onclick = () => toggle(false);
  try { if (sessionStorage.getItem(KEY) === "1") setTimeout(() => toggle(true), 300); } catch { /* closed */ }
  return { toggle, isOpen: () => open, refresh, pickChanged: () => { askOpen = false; if (open) renderPick(); } };
}
