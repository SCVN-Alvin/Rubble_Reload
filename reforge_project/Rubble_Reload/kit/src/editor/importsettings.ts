// Kit. Dev only: Unity's Model Import Settings for a glb of assets/models (the Project panel's right-click on a model or
// one of its meshes: Import Settings…). What the model is, read by the asset server (build/assets-edit.mjs, ship/
// model-settings.mjs): its size on disk, its meshes with their triangles and sizes in metres, its embedded textures, its
// clips, its skin; and what Apply does to the glb itself (there is no source to import again from: an FBX was converted
// on import): a Scale Factor, a share of the triangles kept, the textures' largest side, a clip renamed or taken out.
// The version before is kept in the dev server's trash (and the Studio keeps it); the provenance line says what was done.
// The page reloads afterwards, as after an import: the game loads its models at start.
import { dockable } from "./floatwin";

export const IMP_CSS = `
.pk-imp { position: fixed; z-index: 33; display: none; flex-direction: column; font: 12px/1.4 system-ui, sans-serif; color: #e8ecef; background: rgba(22, 26, 30, .97); border: 1px solid #3d464f; border-radius: 6px; overflow: hidden; }
.pk-imp.on { display: flex; }
.pk-imp .hd { display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-bottom: 1px solid #2c333a; } .pk-imp .hd b { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pk-imp .bd { flex: 1; overflow: auto; padding: 6px 10px 10px; }
.pk-imp h5 { margin: 10px 0 4px; font-size: 10px; letter-spacing: .06em; text-transform: uppercase; color: #8a96a3; }
.pk-imp .row { display: grid; grid-template-columns: 120px 1fr; gap: 6px; align-items: center; padding: 2px 0; }
.pk-imp .row > span:first-child { color: #b9c2ca; }
.pk-imp input, .pk-imp select { font: inherit; color: inherit; background: #12161a; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 4px; min-width: 0; }
.pk-imp table { width: 100%; border-collapse: collapse; font: 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; }
.pk-imp td, .pk-imp th { padding: 1px 4px; text-align: right; border-bottom: 1px solid #22282e; white-space: nowrap; } .pk-imp th { color: #8a96a3; font-weight: 500; }
.pk-imp td:first-child, .pk-imp th:first-child { text-align: left; max-width: 200px; overflow: hidden; text-overflow: ellipsis; }
.pk-imp .note { color: #8a96a3; font-size: 11px; } .pk-imp .warn { color: #f0c65a; }
.pk-imp .ft { display: flex; gap: 6px; align-items: center; padding: 6px 10px; border-top: 1px solid #2c333a; } .pk-imp .ft .msg { flex: 1; color: #9aa5b0; font-size: 11px; }
.pk-imp button { font: inherit; color: #e8ecef; background: #2a3138; border: 1px solid #3d464f; border-radius: 3px; padding: 2px 9px; cursor: pointer; }
.pk-imp button.go { background: #c9a54a; border-color: #c9a54a; color: #1b2026; font-weight: 600; } .pk-imp button:disabled { opacity: .45; cursor: default; }
`;

interface Info {
  ok: boolean; error?: string; file: string; bytes: number; tris: number; skins: number; used: number;
  meshes: { name: string; tris: number; size: number[] | null }[];
  textures: { name: string; mime: string; size: number[] | null; bytes: number }[];
  clips: { name: string; seconds: number }[];
  size: number[] | null;
}
export interface ImportSettingsHost {
  status(msg: string): void;
  /** the Project panel's write (POST /__assets/<url>: the Studio's version, the agent's lock) */
  post(url: string, body: object): Promise<{ ok: boolean; error?: string; [k: string]: unknown }>;
  /** why the files cannot be written now (the AI is working), or null */
  hold(): string | null;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const kb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(2)} MB` : `${(n / 1024).toFixed(1)} KB`);
const m3 = (s: number[] | null, k = 1) => (s ? s.map((v) => (v * k).toFixed(v * k >= 10 ? 1 : 2)).join(" × ") + " m" : "—");

export function importSettings(h: ImportSettingsHost) {
  if (!document.getElementById("pk-imp-css")) { const s = el("style"); s.id = "pk-imp-css"; s.textContent = IMP_CSS; document.head.append(s); }
  const box = el("div", "pk-imp"), hd = el("div", "hd"), title = el("b"), close = el("button", "", "✕"), bd = el("div", "bd"), ft = el("div", "ft"), msg = el("span", "msg"), apply = el("button", "go", "Apply");
  hd.append(title, close); hd.title = "drag to move the window"; ft.append(msg, apply); box.append(hd, bd, ft);
  for (const t of ["pointerdown", "pointerup", "wheel", "keydown"]) box.addEventListener(t, (e) => e.stopPropagation());
  document.body.append(box);
  const place = dockable({ id: "import-settings", label: "Import Settings", box, handle: hd, dock: () => null,
    defaults: () => ({ x: Math.max(8, innerWidth - 300 - 440), y: 80, w: 420, h: Math.min(620, innerHeight - 120) }), onClose: () => hide() });
  const hide = () => { box.classList.remove("on"); place.hide(); };
  close.onclick = hide;

  let info: Info | null = null;
  // the settings chosen (applied together)
  let scale = 1, keep = 100, maxTex = 0; const clips = new Map<string, string | null>();
  const row = (label: string, ctrl: HTMLElement, title = "") => { const r = el("div", "row"), l = el("span", "", label); l.title = title; r.append(l, ctrl); return r; };

  const draw = () => {
    bd.replaceChildren();
    if (!info) { bd.append(el("div", "note", "reading the model…")); return; }
    const i = info;
    title.textContent = `Import Settings · ${i.file.split("/").pop()}`;
    // what it is (Unity's preview's line, and its Meshes / Materials / Animation tabs' lists)
    bd.append(el("h5", "", "Model"),
      row("File", el("span", "", `${kb(i.bytes)}${i.used ? ` · used by ${i.used} object(s)` : " · not in the scene"}`)),
      row("Triangles", el("span", "", `${i.tris.toLocaleString()} in ${i.meshes.length} mesh${i.meshes.length === 1 ? "" : "es"}`)),
      row("Size", el("span", "", i.meshes.length > 1 ? "each mesh's below (a family: each in its own space)" : m3(i.size)), "its bounds, in metres (a Unity unit is a metre)"),
      row("Skin", el("span", "", i.skins ? `${i.skins} (a character: its bones and clips)` : "none")));
    if (i.meshes.length) {
      const t = el("table"), head = el("tr"); for (const x of ["mesh", "tris", "size (m)"]) head.append(el("th", "", x)); t.append(head);
      for (const m of i.meshes.slice(0, 40)) { const r = el("tr"); r.append(el("td", "", m.name), el("td", "", String(m.tris)), el("td", "", m.size ? m.size.map((v) => v.toFixed(2)).join(" × ") : "—")); (r.firstChild as HTMLElement).title = m.name; t.append(r); }
      bd.append(t);
      if (i.meshes.length > 40) bd.append(el("div", "note", `and ${i.meshes.length - 40} more`));
    }

    // Scale Factor (Unity's Model tab)
    bd.append(el("h5", "", "Scale"));
    const sc = el("input") as HTMLInputElement; sc.type = "number"; sc.step = "0.01"; sc.min = "0.001"; sc.value = String(scale);
    const after = el("span", "note");
    const showAfter = () => { after.textContent = scale !== 1 ? `→ ${i.meshes.length === 1 ? m3(i.size, scale) : `every mesh × ${scale}`}` : ""; };
    sc.onchange = () => { const n = Number(sc.value); scale = n > 0 ? n : 1; sc.value = String(scale); showAfter(); state(); };
    const sw = el("div"); sw.style.cssText = "display:flex;gap:8px;align-items:center"; sw.append(sc, after); sc.style.width = "80px";
    if (i.skins) { sc.disabled = true; sc.title = "a character: its bind poses would need the scale too; scale its object in the scene instead"; }
    bd.append(row("Scale Factor", sw, "Unity's Scale Factor: the model's geometry and its parts' places × this (an FBX in centimetres: 0.01)"));
    showAfter();
    if (i.skins) bd.append(el("div", "note", "A character: scale its object in the scene (its bind poses stay as they are)."));

    // the triangles kept (Unity's Mesh Compression / LOD, as far as a playable needs it)
    bd.append(el("h5", "", "Mesh"));
    const kp = el("input") as HTMLInputElement; kp.type = "range"; kp.min = "5"; kp.max = "100"; kp.step = "5"; kp.value = String(keep); kp.style.cssText = "flex:1;accent-color:#c9a54a";
    const kv = el("span", "", ""); kv.style.cssText = "width:150px;text-align:right";
    const showKeep = () => { kv.textContent = keep === 100 ? "all (as it is)" : `${keep} % ≈ ${Math.round((i.tris * keep) / 100).toLocaleString()} tris`; };
    kp.oninput = () => { keep = Number(kp.value); showKeep(); state(); };
    const kw = el("div"); kw.style.cssText = "display:flex;gap:8px;align-items:center"; kw.append(kp, kv); showKeep();
    bd.append(row("Keep triangles", kw, "meshoptimizer, as the kit's simplify-glb: seams and borders kept; a small mesh keeps more where cutting would change its shape"));
    bd.append(el("div", "note", "A target: where cutting more would change a shape past 0.2 % of its size, more are kept. Check it at the game camera."));

    // its embedded textures (the kit's own models use assets/textures: these are a downloaded model's)
    bd.append(el("h5", "", "Textures"));
    if (!i.textures.length) bd.append(el("div", "note", "None in the file: its materials use assets/textures (≤ 256 px, D-028)."));
    else {
      const t = el("table"), head = el("tr"); for (const x of ["texture", "px", "size"]) head.append(el("th", "", x)); t.append(head);
      for (const x of i.textures) { const r = el("tr"); r.append(el("td", "", x.name), el("td", "", x.size ? `${x.size[0]} × ${x.size[1]}` : "?"), el("td", "", kb(x.bytes))); t.append(r); }
      const mx = el("select") as HTMLSelectElement;
      for (const [v, l] of [["0", "as they are"], ["1024", "1024 px"], ["512", "512 px"], ["256", "256 px (the kit's limit, D-028)"], ["128", "128 px"]]) mx.append(new Option(l, v));
      mx.value = String(maxTex); mx.onchange = () => { maxTex = Number(mx.value); state(); };
      bd.append(t, row("Max Size", mx, "Unity's Max Size: a texture larger than this made smaller, its format kept"));
      if (i.textures.some((x) => x.size && Math.max(...x.size) > 256)) bd.append(el("div", "note warn", "Larger than the kit's 256 px: the budget counts every byte."));
    }

    // clips (Unity's Animation tab): renamed, or taken out
    bd.append(el("h5", "", "Animation clips"));
    if (!i.clips.length) bd.append(el("div", "note", "None."));
    for (const c of i.clips) {
      const r = el("div", "row"), on = el("input") as HTMLInputElement, name = el("input") as HTMLInputElement;
      on.type = "checkbox"; on.checked = clips.get(c.name) !== null; on.title = "kept (untick: taken out of the file)";
      name.value = clips.get(c.name) ?? c.name; name.disabled = !on.checked; name.title = "its name: the game's code and an Animator play it by this";
      on.onchange = () => { if (on.checked) clips.delete(c.name); else clips.set(c.name, null); name.disabled = !on.checked; state(); };
      name.onchange = () => { const v = name.value.trim(); if (!v || v === c.name) clips.delete(c.name); else clips.set(c.name, v); state(); };
      const left = el("span"); left.style.cssText = "display:flex;gap:6px;align-items:center"; left.append(on, el("span", "note", `${c.seconds.toFixed(2)} s`));
      r.append(left, name); bd.append(r);
    }
    if (i.clips.length) bd.append(el("div", "note", "A clip the game's code or an Animator names keeps working only under its name: rename it there too."));
    state();
  };
  const changes = () => [scale !== 1 && `scale × ${scale}`, keep < 100 && `keep ${keep} % of the triangles`, maxTex > 0 && `textures ≤ ${maxTex} px`, ...[...clips].map(([k, v]) => (v === null ? `take out ${k}` : `${k} → ${v}`))].filter(Boolean) as string[];
  const state = () => {
    const c = changes(), hold = h.hold();
    apply.disabled = !c.length || !!hold;
    msg.textContent = hold ?? (c.length ? c.join(" · ") : "nothing changed yet");
  };
  apply.onclick = async () => {
    if (!info) return;
    apply.disabled = true; msg.textContent = "applying…";
    const j = await h.post("model/apply", { file: info.file, scale: scale !== 1 ? scale : undefined, simplify: keep < 100 ? keep / 100 : undefined, maxTexture: maxTex || undefined, clips: Object.fromEntries(clips) });
    if (!j.ok) { msg.textContent = `not applied: ${j.error}`; apply.disabled = false; return; }
    const done = (j.done as string[] | undefined) ?? [];
    h.status(`${info.file.split("/").pop()}: ${done.join(", ") || "nothing to change"}${j.kept ? ` (the version before kept in ${j.kept})` : ""}; the page reloads to load it`);
    msg.textContent = done.join(" · ") || "nothing to change";
    // the game loads its models at start: the page again (Vite may reload it first)
    if (done.length) setTimeout(() => location.reload(), 1200);
  };

  return {
    async open(file: string) {
      info = null; scale = 1; keep = 100; maxTex = 0; clips.clear();
      title.textContent = `Import Settings · ${file.split("/").pop()}`;
      box.classList.add("on"); place.show(); draw();
      try {
        const r = await fetch(`/__assets/model/info?file=${encodeURIComponent(file)}`, { headers: { "x-pk-edit": "1" } });
        const j = await r.json() as Info;
        if (!j.ok) { bd.replaceChildren(el("div", "note warn", j.error ?? "not read")); msg.textContent = ""; apply.disabled = true; return; }
        info = j; draw();
      } catch (e) { bd.replaceChildren(el("div", "note warn", `not read: ${(e as Error).message}`)); }
    },
  };
}
