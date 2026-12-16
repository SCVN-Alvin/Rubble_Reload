// Kit. Dev only: the Audio Mixer window (Window › Audio Mixer; Unity's Audio Mixer, as a playable needs it): the Master
// level, the groups an Audio Source's Output names (Music, SFX …: each a volume and a mute), and Ducking (one group made
// quieter while another sounds: the music under a cash sound). Saved with the scene (layout.json render.mixer); the
// play-test and the game hear it.
import { dockable, type DockApi } from "./floatwin";
import type { MixerDef } from "../fx/audio";

export interface MixerHost {
  /** the scene's mixer (`create`: made when it has none) */
  mixer(create: boolean): MixerDef | null;
  /** it changed (`live`: a slider being dragged; one undo step when it ends) */
  changed(what: string, live: boolean): void;
  dock?(): DockApi | null;
}
export interface MixerWindow { toggle(on?: boolean): void; isOpen(): boolean; refresh(): void }

const CSS = `
.pk-mx { position: fixed; z-index: 14; display: none; flex-direction: column; background: #1b2025; border: 1px solid #3d464f; border-radius: 5px;
  box-shadow: 0 6px 18px rgba(0,0,0,.45); font: 12px system-ui, sans-serif; color: #e8ecef; overflow: hidden; outline: none; }
.pk-mx.on { display: flex; }
.pk-mx .hd { display: flex; align-items: center; gap: 6px; padding: 5px 8px; border-bottom: 1px solid #2c333a; background: #20262c; }
.pk-mx .hd b { font-weight: 600; } .pk-mx .hd .sp { flex: 1; }
.pk-mx .x { font: inherit; background: none; border: 0; color: #8a96a3; cursor: pointer; }
.pk-mx .body { flex: 1; overflow: auto; padding: 8px 10px; display: grid; grid-template-columns: 1fr 1fr 40px 22px; gap: 6px 6px; align-content: start; align-items: center; }
.pk-mx .body h5 { grid-column: 1 / -1; margin: 6px 0 0; color: #9aa5b0; font: 600 11px system-ui; text-transform: uppercase; letter-spacing: .05em; }
.pk-mx input[type=text], .pk-mx select { font: inherit; color: inherit; background: #12161a; border: 1px solid #3d464f; border-radius: 3px; padding: 2px 4px; min-width: 0; }
.pk-mx input[type=range] { width: 100%; min-width: 0; }
.pk-mx .v { color: #8a96a3; text-align: right; font-variant-numeric: tabular-nums; }
.pk-mx button.sm { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 4px; padding: 2px 8px; cursor: pointer; }
.pk-mx .note { grid-column: 1 / -1; color: #6f7b86; font-size: 11px; }
`;

export function mixerWindow(h: MixerHost): MixerWindow {
  if (!document.getElementById("pk-mx-css")) { const s = document.createElement("style"); s.id = "pk-mx-css"; s.textContent = CSS; document.head.append(s); }
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const box = el("div", "ed pk-mx"); box.tabIndex = -1;
  const x = el("button", "x", "✕"), hd = el("div", "hd"), body = el("div", "body");
  x.title = "close the Audio Mixer";
  hd.append(el("b", "", "Audio Mixer"), el("span", "sp"), x);
  box.append(hd, body); document.body.append(box);
  for (const t of ["pointerdown", "wheel", "keydown"]) box.addEventListener(t, (e) => e.stopPropagation());

  const slider = (v: number, max: number, aria: string, set: (n: number, live: boolean) => void) => {
    const r = el("input") as HTMLInputElement; r.type = "range"; r.min = "0"; r.max = String(max); r.step = "0.01"; r.value = String(v); r.setAttribute("aria-label", aria);
    const out = el("span", "v", v.toFixed(2));
    r.oninput = () => { out.textContent = Number(r.value).toFixed(2); set(Number(r.value), true); };
    r.onchange = () => set(Number(r.value), false);
    return [r, out] as const;
  };
  const render = () => {
    body.replaceChildren();
    const m = h.mixer(false);
    const [mr, mo] = slider(m?.master ?? 1, 1, "Master volume", (n, live) => { h.mixer(true)!.master = n === 1 ? undefined : n; h.changed("Master volume", live); });
    body.append(el("h5", "", "Master"), mr, el("span"), mo, el("span"));
    body.append(el("h5", "", "Groups (an Audio Source's Output) · volume · mute"));
    const groups = m?.groups ?? [];
    groups.forEach((g, i) => {
      const nm = el("input") as HTMLInputElement; nm.type = "text"; nm.value = g.name; nm.setAttribute("aria-label", `Group ${i + 1} name`);
      nm.onchange = () => {
        const to = nm.value.trim(); if (!to || groups.some((o) => o !== g && o.name === to)) { nm.value = g.name; return; }
        const from = g.name; g.name = to; const d = h.mixer(true)!.duck; if (d) { if (d.group === from) d.group = to; if (d.by === from) d.by = to; }
        h.changed(`group ${from} renamed ${to}`, false);
      };
      nm.addEventListener("keydown", (e) => e.stopPropagation());
      const [r, o] = slider(g.volume ?? 1, 1, `${g.name} volume`, (n, live) => { g.volume = n === 1 ? undefined : n; h.changed(`${g.name} volume`, live); });
      const mu = el("input") as HTMLInputElement; mu.type = "checkbox"; mu.checked = !!g.mute; mu.title = "Mute"; mu.setAttribute("aria-label", `${g.name} mute`);
      mu.onchange = () => { if (mu.checked) g.mute = true; else delete g.mute; h.changed(`${g.name} ${mu.checked ? "muted" : "heard"}`, false); };
      const del = el("button", "x", "×"); del.title = "remove this group (its Audio Sources go to the Master)"; del.setAttribute("aria-label", `Remove ${g.name}`);
      del.onclick = () => { const mm = h.mixer(true)!; mm.groups = (mm.groups ?? []).filter((q) => q !== g); if (mm.duck && (mm.duck.group === g.name || mm.duck.by === g.name)) delete mm.duck; h.changed(`group ${g.name} removed`, false); render(); };
      const wrap = el("div"); wrap.style.cssText = "display:flex;gap:4px;align-items:center;min-width:0"; wrap.append(r, mu);
      body.append(nm, wrap, o, del);
    });
    const add = el("button", "sm", "+ Group"); add.setAttribute("aria-label", "Add group"); add.title = "a new group: Audio Sources pick it as their Output";
    add.onclick = () => { const mm = h.mixer(true)!, list = (mm.groups ??= []); const base = list.some((q) => q.name === "Music") ? (list.some((q) => q.name === "SFX") ? "Group" : "SFX") : "Music"; let n = base; for (let k = 2; list.some((q) => q.name === n); k++) n = `${base} ${k}`; list.push({ name: n }); h.changed(`group ${n} added`, false); render(); };
    const addRow = el("div"); addRow.style.gridColumn = "1 / -1"; addRow.append(add); body.append(addRow);
    // Ducking: Unity's Duck Volume, one group lowered while another sounds
    body.append(el("h5", "", "Ducking"));
    const names = groups.map((g) => g.name), d = m?.duck;
    const pick = (aria: string, v: string | undefined, set: (s: string | undefined) => void) => { const s = el("select") as HTMLSelectElement; s.setAttribute("aria-label", aria); s.append(new Option("(none)", "")); for (const n of names) s.append(new Option(n, n)); s.value = v ?? ""; s.onchange = () => set(s.value || undefined); return s; };
    const dg = pick("Duck group", d?.group, (s) => { const mm = h.mixer(true)!; if (!s) delete mm.duck; else mm.duck = { ...(mm.duck ?? { by: names.find((n) => n !== s) ?? s, to: 0.35 }), group: s }; h.changed(s ? `${s} ducks` : "no ducking", false); render(); });
    const db = pick("Ducked by", d?.by, (s) => { const mm = h.mixer(true)!; if (mm.duck && s) { mm.duck.by = s; h.changed(`ducked by ${s}`, false); } });
    db.disabled = !d;
    body.append(el("span", "", "Lower"), dg, el("span"), el("span"), el("span", "", "while"), db, el("span"), el("span"));
    if (d) { const [r, o] = slider(d.to, 1, "Duck to", (n, live) => { const mm = h.mixer(true)!; if (mm.duck) mm.duck.to = n; h.changed("duck level", live); }); body.append(el("span", "", "to"), r, o, el("span")); }
    body.append(el("div", "note", names.length ? "Pick an Audio Source's Output in its Inspector. The play-test and the game hear the levels; the editor's preview plays the source alone." : "No group yet: + Group makes one (Music, then SFX)."));
  };
  let open = false;
  const KEY = "pk-edit-mixer";
  const place = dockable({
    id: "audio-mixer", label: "Audio Mixer", box, handle: hd, dock: () => h.dock?.() ?? null,
    defaults: () => ({ x: Math.max(8, innerWidth - 340 - 330), y: 120, w: 340, h: 360 }),
    onClose: () => toggle(false),
  });
  const toggle = (on = !open) => {
    const was = open; open = on; box.classList.toggle("on", on);
    if (on && !was) { place.show(); render(); } else if (!on && was) place.hide();
    try { sessionStorage.setItem(KEY, open ? "1" : "0"); } catch { /* not kept */ }
  };
  x.onclick = () => toggle(false);
  try { if (sessionStorage.getItem(KEY) === "1") setTimeout(() => toggle(true), 300); } catch { /* closed */ }
  return { toggle, isOpen: () => open, refresh: () => { if (open) render(); } };
}
