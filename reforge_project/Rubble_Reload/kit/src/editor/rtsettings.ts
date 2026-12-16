// Kit. Dev only: a Render Texture's Inspector (Unity's, for an asset of assets/textures/<name>.renderTexture): its Size and
// Filter Mode, set at once and saved at once (as Unity's asset), its picture now, and what uses it (the Cameras drawing into
// it, the materials and Raw Images showing it). Opened from the Project panel (a double-click, or right-click › Settings…).
import { dockable } from "./floatwin";
import { IMP_CSS } from "./importsettings";
import { RENDER_TEXTURE_DEFAULTS, RENDER_TEXTURE_SIZES, type RenderTextureDef } from "../scene/rendertex";

export interface RtSettingsHost {
  def(name: string): RenderTextureDef | null;
  /** its new settings: shown now and written to its file; an error says why not */
  set(name: string, d: RenderTextureDef): Promise<string | null>;
  /** its picture now on the canvas; false when nothing draws it */
  picture(name: string, c: HTMLCanvasElement): boolean;
  /** what uses it: "Camera on Map/Minimap Cam", "material M_TV", "Raw Image Minimap" */
  users(name: string): string[];
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

export function rtSettings(h: RtSettingsHost) {
  if (!document.getElementById("pk-imp-css")) { const s = el("style"); s.id = "pk-imp-css"; s.textContent = IMP_CSS; document.head.append(s); }
  const box = el("div", "pk-imp"), hd = el("div", "hd"), title = el("b"), close = el("button", "", "✕"), bd = el("div", "bd");
  box.dataset.win = "render-texture";
  close.setAttribute("aria-label", "Close");
  hd.append(title, close); box.append(hd, bd);
  for (const t of ["pointerdown", "pointerup", "wheel", "keydown"]) box.addEventListener(t, (e) => e.stopPropagation());
  document.body.append(box);
  const place = dockable({ id: "render-texture", label: "Render Texture", box, handle: hd, dock: () => null,
    defaults: () => ({ x: Math.max(8, innerWidth - 300 - 360), y: 90, w: 340, h: Math.min(520, innerHeight - 140) }), onClose: () => hide() });
  let name = "", timer = 0;
  const hide = () => { box.classList.remove("on"); place.hide(); clearInterval(timer); timer = 0; };
  close.onclick = hide;
  const row = (label: string, ctrl: HTMLElement, tip = "") => { const r = el("div", "row"), l = el("span", "", label); l.title = tip; r.append(l, ctrl); return r; };

  const draw = () => {
    const d = { ...RENDER_TEXTURE_DEFAULTS, ...h.def(name) };
    title.textContent = `${name} (Render Texture)`;
    bd.replaceChildren();
    const msg = el("div", "note");
    const save = async (next: RenderTextureDef, what: string) => {
      const err = await h.set(name, next);
      msg.textContent = err ? `not saved: ${err}` : `${what}: saved`; msg.className = err ? "note warn" : "note";
      if (!err) draw();
    };
    const size = (k: "width" | "height") => {
      const s = el("select") as HTMLSelectElement; s.dataset.field = k;
      for (const n of new Set([...RENDER_TEXTURE_SIZES, d[k]])) s.append(new Option(String(n), String(n)));
      s.value = String(d[k]);
      s.onchange = () => void save({ ...d, [k]: Number(s.value) }, `${k === "width" ? "Width" : "Height"} ${s.value}`);
      return s;
    };
    const wh = el("div"); wh.style.cssText = "display:flex;gap:6px;align-items:center";
    wh.append(size("width"), el("span", "", "×"), size("height"));
    const f = el("select") as HTMLSelectElement; f.dataset.field = "filter";
    for (const [v, l] of [["point", "Point (no filter)"], ["bilinear", "Bilinear"], ["trilinear", "Trilinear"]]) f.append(new Option(l, v));
    f.value = d.filter ?? "bilinear"; f.onchange = () => void save({ ...d, filter: f.value as RenderTextureDef["filter"] }, `Filter Mode ${f.value}`);
    bd.append(el("h5", "", "Render Texture"), row("Size", wh, "its pixels across and down (Unity's Size)"), row("Filter Mode", f, "how its pixels are smoothed where it is shown bigger or smaller"));
    if (d.width > 256 || d.height > 256) bd.append(el("div", "note warn", "Over 256 px: the playable's textures are 256 at most (D-028). A camera drawing it costs more on a phone, and Will approves anything larger."));
    // its picture now (rows bottom first: turned over)
    const pic = el("canvas"); pic.dataset.part = "picture"; pic.style.cssText = "display:block;max-width:100%;max-height:220px;margin:6px auto;transform:scaleY(-1);image-rendering:auto;background:#000;border:1px solid #2c333a";
    const none = el("div", "note", "Nothing draws into it now: give a Camera this Target Texture.");
    bd.append(el("h5", "", "Preview"), pic, none);
    const used = h.users(name);
    bd.append(el("h5", "", "Used by"), ...(used.length ? used.map((u) => el("div", "", u)) : [el("div", "note", "nothing yet: a Camera's Target Texture, a material's texture or a Raw Image's Texture names it")]));
    bd.append(msg);
    const tick = () => { const on = h.picture(name, pic); pic.style.display = on ? "block" : "none"; none.style.display = on ? "none" : "block"; };
    tick(); clearInterval(timer); timer = window.setInterval(() => { if (!box.isConnected || !box.classList.contains("on")) { clearInterval(timer); timer = 0; return; } tick(); }, 200);
  };
  return {
    open(n: string) { name = n; box.classList.add("on"); place.show(); draw(); },
    hide,
    get name() { return box.classList.contains("on") ? name : null; },
  };
}
