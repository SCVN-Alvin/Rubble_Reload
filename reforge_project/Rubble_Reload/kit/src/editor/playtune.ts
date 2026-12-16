// Kit. Dev only: Tune while playing, in the play-test (?play). Unity drops what was changed in Play mode when it stops;
// here the game's numbers (assets/config.spec.json's tunable keys: Move speed, Game speed, the camera's sizes…) are
// changed on the config object the game reads, at once, while it plays, and Keep values writes them into
// assets/config.json (the editor's own save endpoint: the agent's lock holds it; a version for the Studio), after which
// the play-test starts again with them. Reset puts the values the play-test started with back. Keys the spec marks
// `restart: true` are read only at start: they show it, and take effect after Keep values.

import { loadConfigSpec, type ConfigSpec } from "./configspec";
import { saveDone, saveStarted } from "./studio";

const CSS = `
.pk-tune { position: fixed; z-index: 31; top: 44px; right: 8px; width: 300px; max-height: calc(100% - 60px); display: none; flex-direction: column;
  font: 12px/1.4 system-ui, sans-serif; color: #e8ecef; background: rgba(22, 26, 30, .95); border: 1px solid #3d464f; border-radius: 6px; }
.pk-tune.open { display: flex; }
.pk-tune .hd { display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-bottom: 1px solid #2c333a; } .pk-tune .hd b { flex: 1; }
.pk-tune .bd { overflow: auto; padding: 4px 10px 8px; }
.pk-tune h5 { margin: 8px 0 2px; font-size: 10px; letter-spacing: .06em; text-transform: uppercase; color: #8a96a3; }
.pk-tune .k { padding: 5px 0; border-bottom: 1px solid #22282e; } .pk-tune .k .t { display: flex; justify-content: space-between; gap: 8px; }
.pk-tune .k.moved .t span:first-child { color: #ffd27a; } .pk-tune .k .t input { width: 64px; font: inherit; color: #e8ecef; background: #1b2026; border: 1px solid #3d464f; border-radius: 3px; padding: 0 4px; text-align: right; }
.pk-tune .k input[type=range] { width: 100%; margin: 2px 0 0; accent-color: #c9a54a; }
.pk-tune .k .lh { display: flex; justify-content: space-between; color: #6f7b86; font-size: 10px; } .pk-tune .k .rs { color: #8a96a3; font-size: 10px; }
.pk-tune .ft { display: flex; gap: 6px; align-items: center; padding: 6px 10px; border-top: 1px solid #2c333a; } .pk-tune .ft .msg { flex: 1; color: #9aa5b0; font-size: 11px; }
.pk-tune button { font: inherit; color: #e8ecef; background: #2a3138; border: 1px solid #3d464f; border-radius: 3px; padding: 2px 9px; cursor: pointer; }
.pk-tune button.go { background: #c9a54a; border-color: #c9a54a; color: #1b2026; font-weight: 600; } .pk-tune button:disabled { opacity: .45; cursor: default; }
`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const round = (v: number, step: number) => { const d = Math.max(0, -Math.floor(Math.log10(step || 1))); return +v.toFixed(Math.min(6, d + 1)); };

/** the Tune button (for the play bar) and its panel; `changed` redoes what reads the config at once (the camera's size) */
export function tuneButton(config: Record<string, unknown>, changed: () => void): HTMLButtonElement {
  if (!document.getElementById("pk-tune-css")) { const s = el("style"); s.id = "pk-tune-css"; s.textContent = CSS; document.head.append(s); }
  const btn = el("button", "", "Tune"); btn.title = "change the game's numbers while it plays; Keep values writes them to config.json";
  btn.style.cssText = "width:auto;padding:0 7px;white-space:nowrap"; // "Tune (2)" on one line (it wrapped in two)
  const panel = el("div", "pk-tune"), hd = el("div", "hd"), bd = el("div", "bd"), ft = el("div", "ft"); panel.dataset.pkNotap = "";
  const close = el("button", "", "✕"), reset = el("button", "", "Reset"), keep = el("button", "go", "Keep values"), msg = el("span", "msg");
  hd.append(el("b", "", "Tune while playing"), close); ft.append(msg, reset, keep); panel.append(hd, bd, ft);
  for (const t of ["pointerdown", "pointerup", "pointermove", "wheel", "keydown"]) panel.addEventListener(t, (e) => e.stopPropagation());
  document.body.append(panel);
  const start: Record<string, number> = {};
  for (const [k, v] of Object.entries(config)) if (typeof v === "number") start[k] = v;
  let spec: ConfigSpec | null = null, built = false;
  const moved = () => Object.keys(start).filter((k) => config[k] !== start[k]);
  const showState = () => { const n = moved().length; keep.disabled = reset.disabled = !n; msg.textContent = n ? `${n} changed, not kept yet` : "the values the play-test started with"; btn.textContent = n ? `Tune (${n})` : "Tune"; };
  const rows = new Map<string, () => void>();
  const build = () => {
    built = true; bd.replaceChildren();
    const keys = Object.keys(spec ?? {}).filter((k) => spec![k].tune !== false && typeof config[k] === "number");
    const plain = Object.keys(start).filter((k) => !keys.includes(k) && !(spec && k in spec));
    if (!keys.length && !plain.length) { bd.append(el("div", "rs", "This project's config has no numbers to tune.")); return; }
    let group = "";
    for (const k of [...keys, ...plain]) {
      const s = spec?.[k], g = s?.group ?? (keys.includes(k) ? "" : "Other");
      if (g && g !== group) { group = g; bd.append(el("h5", "", g)); }
      const v0 = start[k], step = s?.step ?? (Math.abs(v0) >= 10 ? 1 : 0.1);
      const min = s?.min ?? Math.min(0, v0 * 2), max = s?.max ?? Math.max(1, v0 * 2);
      const row = el("div", "k"), top = el("div", "t"), name = el("span", "", s?.label ?? k), num = el("input") as HTMLInputElement, range = el("input") as HTMLInputElement;
      num.type = "number"; num.step = String(step); range.type = "range"; range.min = String(min); range.max = String(max); range.step = String(step);
      top.append(name, num); row.append(top, range);
      if (s?.low || s?.high) { const lh = el("div", "lh"); lh.append(el("span", "", s.low ?? ""), el("span", "", s.high ?? "")); row.append(lh); }
      if (s?.restart) row.append(el("div", "rs", "read at start: takes effect after Keep values"));
      if (s?.hint) row.title = s.hint;
      const show = () => { const v = config[k] as number; num.value = String(round(v, step)); range.value = String(v); row.classList.toggle("moved", v !== start[k]); };
      const set = (raw: string) => { const v = Number(raw); if (raw.trim() === "" || !Number.isFinite(v)) { show(); return; } config[k] = v; changed(); show(); showState(); };
      range.oninput = () => set(range.value); num.onchange = () => set(num.value);
      rows.set(k, show); show(); bd.append(row);
    }
  };
  const toggle = (v = !panel.classList.contains("open")) => {
    panel.classList.toggle("open", v); btn.style.background = v ? "#c9a54a" : ""; btn.style.color = v ? "#1b2026" : "";
    if (v && !built) void loadConfigSpec().then((sp) => { spec = sp; build(); showState(); });
  };
  btn.onclick = () => toggle(); close.onclick = () => toggle(false);
  reset.onclick = () => { for (const [k, v] of Object.entries(start)) config[k] = v; changed(); for (const f of rows.values()) f(); showState(); };
  keep.onclick = async () => {
    keep.disabled = true; msg.textContent = "keeping…";
    try {
      // the file as it is on disk, with the moved keys only (another writer's change to other keys stays)
      const disk = await (await fetch(`/assets/config.json?t=${Date.now()}`, { cache: "no-store" })).json() as Record<string, unknown>;
      for (const k of moved()) disk[k] = config[k];
      const kind = { option: null }, id = saveStarted(kind);
      const r = await fetch("/__edit/save", { method: "POST", headers: { "x-pk-edit": "1", "content-type": "application/json" }, body: JSON.stringify({ id, writes: [{ file: "config", text: JSON.stringify(disk, null, 1) + "\n" }] }) });
      const j = await r.json() as { ok: boolean; error?: string; written?: string[] };
      if (!j.ok) { saveDone([], kind); msg.textContent = `not kept: ${j.error ?? r.status}`; keep.disabled = false; return; }
      saveDone(j.written ?? [], kind);
      msg.textContent = "kept in config.json: the play-test starts again with them";
    } catch (e) { msg.textContent = `not kept: ${(e as Error).message}`; keep.disabled = false; }
  };
  showState();
  return btn;
}
