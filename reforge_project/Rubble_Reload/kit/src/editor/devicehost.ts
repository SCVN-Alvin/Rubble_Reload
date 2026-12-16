// devicehost.ts — the play-test on a phone (Unity's Device Simulator): ?play&device=<id>&side=portrait|landscape|both.
// This page runs no game of its own: it shows the play-test (?play&framed) in one frame per side, each at the phone's own
// size in CSS points (the game lays its camera and its screen UI out for that screen), scaled to fit, with the phone's
// rounded corners, its cut-out and its safe area (given to the game as --pk-safe-top … as the Studio's preview gives it,
// scene/studioframe.ts; a frame has no env(safe-area-inset-*) of its own). The phones are the kit's devices.json, the
// Studio's list. Dev only (src/editor): imported by the start call behind import.meta.env.DEV.
import { DEVICES_LIST, type Device } from "./gameframe";
import { CANVAS_KEY } from "./uitune";

type Side = "portrait" | "landscape";
const KEY = "pk-play-device";
const PAUSE_KEY = "pk-play-paused"; // the play bar's Pause toggle (editor/playbar.ts): the phones start paused with it lit
const CSS = `
html, body { margin: 0; height: 100%; background: #15181b; overflow: hidden; }
body > canvas { display: none !important; }
.pk-dev { position: fixed; inset: 0; display: flex; flex-direction: column; font: 12px system-ui, sans-serif; color: #e8ecef; }
.pk-dev .bar { display: flex; align-items: center; gap: 6px; padding: 6px 10px; background: #20262c; border-bottom: 1px solid #2c333a; flex-wrap: wrap; }
.pk-dev .bar .sp { flex: 1; }
.pk-dev button, .pk-dev select { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 3px; padding: 2px 8px; cursor: pointer; }
.pk-dev button.on { background: #3a6ea5; border-color: #4f86c0; }
.pk-dev label { display: flex; gap: 4px; align-items: center; color: #9aa5b0; }
.pk-dev .stage { flex: 1; display: flex; align-items: center; justify-content: center; gap: 28px; min-height: 0; padding: 16px; }
.pk-dev .slot { display: flex; flex-direction: column; align-items: center; gap: 6px; min-width: 0; }
.pk-dev .phone { position: relative; overflow: hidden; background: #000; box-shadow: 0 0 0 1px #4a545e, 0 8px 30px rgba(0,0,0,.5); flex: none; }
.pk-dev .phone iframe { position: absolute; left: 0; top: 0; border: 0; transform-origin: 0 0; background: #000; }
.pk-dev .cut { position: absolute; background: #000; pointer-events: none; z-index: 2; }
.pk-dev .safe { position: absolute; border: 1px dashed rgba(240,198,90,.8); pointer-events: none; z-index: 2; box-sizing: border-box; }
.pk-dev .cap { color: #8a96a3; font-size: 11px; white-space: nowrap; }
`;

/** the device page: its bar, and one phone per side, kept fitted to the window */
export function deviceHost() {
  const q = new URLSearchParams(location.search);
  const dev = DEVICES_LIST.find((d) => d.id === q.get("device")) ?? DEVICES_LIST[0];
  const sideQ = q.get("side"), sides: Side[] = sideQ === "both" ? ["portrait", "landscape"] : [sideQ === "landscape" ? "landscape" : "portrait"];
  try { localStorage.setItem(KEY, JSON.stringify({ device: dev.id, side: sideQ ?? "portrait" })); } catch { /* not kept */ }
  const style = document.createElement("style"); style.textContent = CSS; document.head.append(style);
  document.title = `Play-test · ${dev.name}`;
  const root = document.createElement("div"); root.className = "pk-dev";
  const el = <K extends keyof HTMLElementTagNameMap>(t: K, cls = "", text = "") => { const e = document.createElement(t); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const go = (o: { device?: string; side?: string | null; device_off?: boolean }) => {
    const n = new URLSearchParams(location.search);
    if (o.device_off) { n.delete("device"); n.delete("side"); } else { if (o.device) n.set("device", o.device); if (o.side) n.set("side", o.side); }
    location.search = n.toString().replace(/=(?=&|$)/g, "");
  };
  // the bar: back to edit, the phone, the side(s), Restart, the safe area, the plain play-test
  const bar = el("div", "bar");
  const back = el("button", "back", "◀ Edit"); back.title = "back to the edit mode";
  back.onclick = () => { const o = q.get("option"); location.search = "?edit" + (o ? `&option=${encodeURIComponent(o)}` : ""); };
  const pick = el("select", "device") as HTMLSelectElement; for (const d of DEVICES_LIST) pick.append(new Option(`${d.name} · ${d.w} × ${d.h}`, d.id));
  pick.value = dev.id; pick.title = "the phone (the Studio's preview's list, the kit's devices.json)"; pick.onchange = () => go({ device: pick.value });
  const sideBtn = (v: string, t: string) => { const b = el("button", `side-${v}`, t); b.classList.toggle("on", (sideQ ?? "portrait") === v); b.onclick = () => go({ side: v }); return b; };
  const restart = el("button", "restart", "↻ Restart"); restart.title = "play the game again from its start in every phone";
  const safeLab = el("label"), safeCb = el("input") as HTMLInputElement; safeCb.type = "checkbox"; safeCb.checked = true; safeCb.className = "showsafe";
  safeLab.append(safeCb, "Safe area"); safeLab.title = "the dashed line: the screen's safe area (the notch, the home bar); buttons and text belong inside it";
  // Pause (P, ⌘⇧P): every phone stops on its frame, pressed again they go on (Tyler, 2026-11-26: "Cho phím P chạy cả
  // trong cửa sổ Device"); kept as the play bar keeps it, so the edit mode's Pause and the plain play-test agree
  let paused = (() => { try { return sessionStorage.getItem(PAUSE_KEY) === "1"; } catch { return false; } })();
  const pauseBtn = el("button", "pause", "⏸ Pause"); pauseBtn.title = "Pause (P or ⌘⇧P): every phone stops on this frame; again: they go on";
  // Step, as the play bar's: one frame in every phone, then paused (Tyler, 2026-11-26: "Thêm nút Step … giống thanh play")
  const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+", ALT = MOD === "⌘" ? "⌥" : "Alt+";
  const stepBtn = el("button", "step", "⏭ Step"); stepBtn.title = `Step (${MOD}${ALT}P): one frame in every phone, then paused`;
  const plain = el("button", "window", "Window"); plain.title = "the play-test in the whole browser window again (Stats, Tune, the Inspector, the Console)"; plain.onclick = () => go({ device_off: true });
  // Jump: the playable's stages (systems/stages.ts), in every phone at once
  const jump = el("select", "jump") as HTMLSelectElement; jump.title = "Jump: put the game in every phone at one of the playable's stages (an end card, a tutorial step)"; jump.style.display = "none";
  // the screen UI: back to the editor's Canvas, its Game view on this phone (upright, or the one side shown)
  const uiBtn = el("button", "uitune", "UI"); uiBtn.title = "back to the editor's Canvas, its Game view on this phone: the screen UI is placed, sized and animated there";
  uiBtn.onclick = () => {
    const side = sides.length === 1 ? sides[0] : "portrait", shape = dev.id === "iphone-xs" ? `xs-${side}` : `${dev.id}-${side}`;
    try { sessionStorage.setItem(CANVAS_KEY, JSON.stringify({ shape })); } catch { /* none */ }
    back.click();
  };;
  bar.append(back, el("b", "", "Play-test on"), pick, sideBtn("portrait", "Portrait"), sideBtn("landscape", "Landscape"), sideBtn("both", "Both"), restart, pauseBtn, stepBtn, jump, uiBtn, safeLab, el("span", "sp"), plain);
  const stage = el("div", "stage");
  root.append(bar, stage); document.body.append(root);
  // one phone per side: the frame at the phone's own size in points, scaled down to fit
  const frameUrl = () => { const n = new URLSearchParams(location.search); n.delete("device"); n.delete("side"); n.set("framed", ""); return "?" + n.toString().replace(/=(?=&|$)/g, ""); };
  const phones = sides.map((side) => makePhone(dev, side, frameUrl(), stage));
  const fit = () => {
    const r = stage.getBoundingClientRect(), n = phones.length, gap = 28 * (n - 1);
    const total = phones.reduce((a, p) => a + p.w, 0), tall = Math.max(...phones.map((p) => p.h));
    const k = Math.min(1, (r.width - 32 - gap) / total, (r.height - 32 - 20) / tall);
    for (const p of phones) p.scale(k);
  };
  addEventListener("resize", fit); fit();
  restart.onclick = () => { for (const p of phones) p.reload(); };
  type Pk = { stages?: { names(): string[]; go(n: string): Promise<boolean> } };
  const pkOf = (f: HTMLIFrameElement) => { try { return (f.contentWindow as unknown as { pk?: Pk } | null)?.pk ?? null; } catch { return null; } };
  type PkPlay = { paused(): boolean; pause(on: boolean): void; step?(): void };
  const playOf = (f: HTMLIFrameElement) => { try { return (f.contentWindow as unknown as { pkPlay?: PkPlay } | null)?.pkPlay ?? null; } catch { return null; } };
  /** every phone as `paused` says (a phone that loads later, or after Restart, is put right at the next check) */
  const syncPause = () => { for (const p of phones) { const pp = playOf(p.frame); if (pp && pp.paused() !== paused) pp.pause(paused); } };
  const setPaused = (on: boolean) => {
    paused = on; pauseBtn.classList.toggle("on", on); pauseBtn.textContent = on ? "▶ Resume" : "⏸ Pause";
    try { if (on) sessionStorage.setItem(PAUSE_KEY, "1"); else sessionStorage.removeItem(PAUSE_KEY); } catch { /* not kept */ }
    syncPause();
  };
  pauseBtn.onclick = () => { setPaused(!paused); pauseBtn.blur(); };
  /** one frame in every phone: paused first if they were playing (the play bar's Step) */
  const step = () => { if (!paused) setPaused(true); for (const p of phones) playOf(p.frame)?.step?.(); };
  stepBtn.onclick = () => { step(); stepBtn.blur(); };
  setPaused(paused);
  setInterval(syncPause, 250);
  let listed = "";
  setInterval(() => {
    const names = pkOf(phones[0].frame)?.stages?.names() ?? [], key = names.join("|");
    if (key === listed) return; listed = key;
    jump.textContent = ""; jump.append(new Option("Jump to…", "")); for (const n of names) jump.append(new Option(n, n));
    jump.style.display = names.length ? "" : "none";
  }, 500);
  jump.onchange = () => { const n = jump.value; jump.value = ""; jump.blur(); if (n) for (const p of phones) void pkOf(p.frame)?.stages?.go(n); };
  safeCb.onchange = () => { for (const p of phones) p.showSafe(safeCb.checked); };
  // the edit mode's keys still work here: ⌘P / Ctrl+P back to the edit mode, ⌘⇧P and P alone pause or resume, ⌘⌥P steps
  addEventListener("keydown", (e) => {
    if (e.code !== "KeyP" || e.repeat) return;
    const mod = e.metaKey || e.ctrlKey;
    if (e.altKey) { if (mod && !e.shiftKey) { e.preventDefault(); step(); } return; } // ⌘⌥P: Step (⌥P types π on a Mac: by the key)
    if (mod && !e.shiftKey) { e.preventDefault(); back.click(); return; }
    if ((mod && e.shiftKey) || (!mod && !e.shiftKey)) {
      if (!mod && (e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]")) return;
      e.preventDefault(); setPaused(!paused);
    }
  });
  // tests and tools: the frames; a phone hands its own P here (scene/start.ts)
  (window as unknown as { pkDevice: unknown }).pkDevice = { device: dev.id, sides, frames: () => phones.map((p) => p.frame), paused: () => paused, togglePause: () => setPaused(!paused), step };
}

/** the phone held one way: its frame, cut-out and safe area; the safe area given to the game in it */
function makePhone(dev: Device, side: Side, url: string, stage: HTMLElement) {
  const w = side === "portrait" ? dev.w : dev.h, h = side === "portrait" ? dev.h : dev.w, ins = dev.safe[side];
  const slot = document.createElement("div"); slot.className = `slot ${side}`;
  const phone = document.createElement("div"); phone.className = "phone";
  const frame = document.createElement("iframe"); frame.src = url; frame.width = String(w); frame.height = String(h); frame.title = `${dev.name} ${side}`;
  frame.allow = "autoplay";
  const cut = document.createElement("div"); cut.className = "cut";
  const safe = document.createElement("div"); safe.className = "safe";
  const cap = document.createElement("div"); cap.className = "cap";
  cap.textContent = `${dev.name} ${side === "portrait" ? "Portrait" : "Landscape"} · ${w} × ${h} pt${ins.some((v) => v > 0) ? ` · safe area ${ins.join("/")}` : ""}`;
  phone.append(frame, cut, safe); slot.append(phone, cap); stage.append(slot);
  // the safe area in the game, as the Studio's preview gives it (the kit's screen UI reads --pk-safe-*)
  const tellSafe = () => { try { const d = frame.contentDocument?.documentElement; if (d) ["top", "right", "bottom", "left"].forEach((k, i) => d.style.setProperty(`--pk-safe-${k}`, `${ins[i]}px`)); } catch { /* not the same origin */ } };
  frame.addEventListener("load", tellSafe);
  const scale = (k: number) => {
    frame.style.transform = `scale(${k})`;
    Object.assign(phone.style, { width: `${w * k}px`, height: `${h * k}px`, borderRadius: `${dev.radius * k}px` });
    const c = dev.cutout;
    if (c) {
      const cw = c.w * k, ch = c.h * k, at = c.top * k, up = side === "portrait";
      const round = c.kind === "notch" ? (up ? `0 0 ${ch * 0.6}px ${ch * 0.6}px` : `0 ${ch * 0.6}px ${ch * 0.6}px 0`) : `${Math.min(cw, ch) / 2}px`;
      Object.assign(cut.style, up ? { left: `${(w * k - cw) / 2}px`, top: `${at}px`, width: `${cw}px`, height: `${ch}px` } : { top: `${(h * k - cw) / 2}px`, left: `${at}px`, width: `${ch}px`, height: `${cw}px` }, { borderRadius: round, display: "" });
    } else cut.style.display = "none";
    Object.assign(safe.style, { top: `${ins[0] * k}px`, right: `${ins[1] * k}px`, bottom: `${ins[2] * k}px`, left: `${ins[3] * k}px` });
  };
  let safeOn = true;
  const showSafe = (on: boolean) => { safeOn = on; safe.style.display = on && ins.some((v) => v > 0) ? "" : "none"; };
  showSafe(safeOn);
  return { w, h, frame, scale, showSafe, reload: () => { frame.src = url; } };
}

/** the device page's address for the play-test now (the phone and side picked last, else the iPhone XS upright) */
export function deviceUrl(): string {
  let last: { device?: string; side?: string } = {};
  try { last = JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { /* none */ }
  const n = new URLSearchParams(location.search); n.delete("framed");
  n.set("device", last.device ?? DEVICES_LIST[0].id); n.set("side", last.side ?? "portrait");
  return "?" + n.toString().replace(/=(?=&|$)/g, "");
}
