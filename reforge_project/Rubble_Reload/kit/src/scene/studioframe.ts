// Kit, dev only (S4, D-098 Q-S4-7). The Studio shows a project's dev server in its own frames on another origin, so its
// page cannot read the canvas, pause the game or mute it. This answers the Studio's postMessages, and only those from the
// frame's parent at the origin the Studio named in the preview's URL (?studio=…&studioOrigin=…):
//   { type: "pk-hello" }                → { type: "pk-ready", frames }
//   { type: "pk-capture", id }          → { type: "pk-captured", id, png, w, h } (the canvas as it is drawn now)
//   { type: "pk-pause" } / "pk-resume"  → the game and the render loop stop / go on ({ type: "pk-paused", paused, frames })
//   { type: "pk-step" }                 → one frame at the 60 fps cap, then paused ({ type: "pk-paused", paused, frames })
//   { type: "pk-speed", speed }         → game time runs at that speed (0.1 to 4; 1 is normal), on top of the config's
//                                          timeScale → { type: "pk-speed:ok", speed }
//   { type: "pk-mute", muted }          → every kit Audio silent / back ({ type: "pk-muted", muted })
//   { type: "pk-safe", insets }       → the device's safe area [top, right, bottom, left] in CSS px as --pk-safe-top … (the
//                                          Studio's device picker, S7: a frame has no env(safe-area-inset-*) of its own)
//                                          → { type: "pk-safe:ok", insets }
//   { type: "pk-pick", id, x, y }      → what is under that point of the frame (x, y from 0 to 1), the Studio's Point at
//                                          object (S7b): { type: "pk-picked", id, path, ui } (the layout path of the 3D
//                                          object hit, or the screen UI element over it, else both null)
//   { type: "pk-tune:set", key, value } → Tune's live preview (Q-E-7, D-102): config[key] = value on the config object the
//                                          game reads, nothing written to disk → { type: "pk-tune:ok", key, value }, or
//                                          { type: "pk-tune:error", key, error } (a key the config has no number for, a
//                                          value that is not a finite number, or the edit mode, which has its own form)
// It also says, unasked, when the person uses the game: { type: "pk-input" } at most every 15 s on a click, a touch, a key,
// the wheel or the mouse moving in the frame (the Studio's page cannot see input inside the frame; the pilot's hands-on
// minutes, D-170, Codex's V4 audit 4).
// And every key pressed in the frame, outside the game's own text fields, so the Studio's shortcuts (P, C, E, Esc, ⌘Z) work
// while the playable has the focus: { type: "pk-key", key, code, meta, ctrl, alt, shift } (Ryan, 2026-11-29); a key the
// game's own handler took (preventDefault) is not sent.
// Imported only behind import.meta.env.DEV (start.ts), so none of it reaches the shipped file (budget's markers check).
import type { Scene } from "@babylonjs/core/scene";
import "@babylonjs/core/Culling/ray"; // scene.pick for Point at object (this file is dev only, never shipped)
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Node } from "@babylonjs/core/node";
import { Audio } from "../fx/audio";

export type StudioFrame = { paused: boolean; step?: boolean; speed?: number };

export function studioOrigin(search = location.search): string | null {
  const q = new URLSearchParams(search);
  if (!q.has("studio")) return null;
  return q.get("studioOrigin") || "http://127.0.0.1:5300";
}

/** `tune`: the config the game reads and what to redo after a change (the camera's size is computed on resize); null in
 * the edit mode */
export type Tune = { config: Record<string, unknown>; changed: (key: string) => void } | null;

/** the placements drawn as thin instances have no scene node: the world's table names them */
type PickWorld = { thin: Map<string, { master: Mesh; index: number }> };

export function attachStudioFrame(o: { scene: Scene; canvas: HTMLCanvasElement; frames: () => number; origin: string; state: StudioFrame; tune?: Tune; world?: PickWorld }): () => void {
  const reply = (m: Record<string, unknown>) => window.parent.postMessage(m, o.origin);
  const onMessage = (e: MessageEvent) => {
    if (e.source !== window.parent || e.origin !== o.origin) return;
    const m = e.data as { type?: string; id?: unknown; muted?: unknown; key?: unknown; value?: unknown };
    if (!m || typeof m.type !== "string" || !m.type.startsWith("pk-")) return;
    if (m.type === "pk-hello") reply({ type: "pk-ready", frames: o.frames(), paused: o.state.paused });
    if (m.type === "pk-capture") {
      // the drawing buffer is not preserved: read it right after a render (a paused game renders its frame once more)
      const grab = () => reply({ type: "pk-captured", id: m.id, png: o.canvas.toDataURL("image/png"), w: o.canvas.width, h: o.canvas.height });
      if (o.state.paused) { o.scene.render(); grab(); }
      else o.scene.onAfterRenderObservable.addOnce(grab);
    }
    if (m.type === "pk-pause" || m.type === "pk-resume") { o.state.paused = m.type === "pk-pause"; reply({ type: "pk-paused", paused: o.state.paused, frames: o.frames() }); }
    if (m.type === "pk-step") {
      o.state.paused = true; o.state.step = true;
      o.scene.onAfterRenderObservable.addOnce(() => reply({ type: "pk-paused", id: m.id, paused: true, frames: o.frames() }));
    }
    if (m.type === "pk-speed") {
      const v = Number((m as { speed?: unknown }).speed);
      if (!Number.isFinite(v) || v < 0.1 || v > 4) return;
      o.state.speed = v; reply({ type: "pk-speed:ok", id: m.id, speed: v });
    }
    if (m.type === "pk-safe") {
      const ins = (m as { insets?: unknown }).insets;
      if (!Array.isArray(ins) || ins.length !== 4 || !ins.every((v) => typeof v === "number" && Number.isFinite(v) && v >= 0)) return;
      ["top", "right", "bottom", "left"].forEach((k, i) => document.documentElement.style.setProperty(`--pk-safe-${k}`, `${ins[i]}px`));
      reply({ type: "pk-safe:ok", insets: ins });
    }
    if (m.type === "pk-pick") reply({ type: "pk-picked", id: m.id, ...pickAt(o, Number((m as { x?: unknown }).x), Number((m as { y?: unknown }).y)) });
    if (m.type === "pk-mute") { const muted = m.muted === true; Audio.frameMutedAll = muted; for (const a of Audio.all) a.setMuted(muted); reply({ type: "pk-muted", muted }); }
    if (m.type === "pk-tune:set") {
      const error = tuneError(o.tune ?? null, m.key, m.value);
      if (error) { reply({ type: "pk-tune:error", key: m.key, error }); return; }
      const key = m.key as string, value = m.value as number | boolean | string;
      o.tune!.config[key] = value; o.tune!.changed(key);
      reply({ type: "pk-tune:ok", key, value });
    }
  };
  window.addEventListener("message", onMessage);
  let saidAt = 0;
  const used = () => { const t = Date.now(); if (t - saidAt >= 15_000) { saidAt = t; reply({ type: "pk-input" }); } };
  const inputs = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;
  for (const ev of inputs) window.addEventListener(ev, used, { passive: true, capture: true });
  const key = (e: KeyboardEvent) => {
    if (e.repeat || e.isComposing) return;
    const t = e.target as HTMLElement | null;
    if (t?.closest?.("input, textarea, select, [contenteditable]")) return;
    // only a key the game left alone: one its own handler took (preventDefault: the starter's Space, the joystick's keys)
    // is the game's, never also the Studio's shortcut (the final review of #25/#22/#27: a game's E toggled Fill). Read
    // after every handler of this press has run
    setTimeout(() => { if (!e.defaultPrevented) reply({ type: "pk-key", key: e.key, code: e.code, meta: e.metaKey, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey }); }, 0);
  };
  window.addEventListener("keydown", key, true);
  reply({ type: "pk-ready", frames: o.frames(), paused: false });
  return () => { window.removeEventListener("message", onMessage); window.removeEventListener("keydown", key, true); for (const ev of inputs) window.removeEventListener(ev, used, { capture: true }); };
}

/** what is under a point of the frame: a screen UI element over the canvas first (the money pill, a button), else the 3D
 * object the ray hits first, as its layout path (a node's own path, or the thin placement's from the world's table) */
function pickAt(o: { scene: Scene; canvas: HTMLCanvasElement; world?: PickWorld }, x: number, y: number): { path: string | null; ui: string | null } {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { path: null, ui: null };
  const el = document.elementFromPoint(x * innerWidth, y * innerHeight);
  if (el && el !== o.canvas && !el.contains(o.canvas)) {
    const text = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 30);
    const name = el.id ? `#${el.id}` : typeof el.className === "string" && el.className.trim() ? `.${el.className.trim().split(/\s+/)[0]}` : el.tagName.toLowerCase();
    return { path: null, ui: text ? `${name} "${text}"` : name };
  }
  const thin = new Map<AbstractMesh, Map<number, string>>();
  for (const [path, r] of o.world?.thin ?? []) {
    let byIndex = thin.get(r.master);
    if (!byIndex) { byIndex = new Map(); thin.set(r.master, byIndex); r.master.thinInstanceEnablePicking = true; }
    byIndex.set(r.index, path);
  }
  const r = o.canvas.getBoundingClientRect();
  const hit = o.scene.pick(x * r.width, y * r.height, (mm) => mm.isEnabled() && mm.isVisible && mm.isPickable);
  const mesh = hit?.pickedMesh ?? null;
  if (!mesh) return { path: null, ui: null };
  const idx = hit?.thinInstanceIndex ?? -1;
  if (idx >= 0) for (const c of [mesh, mesh.parent]) { const p = c && thin.get(c as AbstractMesh)?.get(idx); if (p) return { path: p, ui: null }; }
  for (let n: Node | null = mesh; n; n = n.parent) { const p = (n.metadata as { path?: string } | null)?.path; if (p) return { path: p, ui: null }; }
  return { path: null, ui: null };
}

/** why a tune cannot apply (null: it can): a key the config already holds takes a value of the same kind (a finite number;
 * REQ-67: On/Off as true/false, a choice or a colour as text, or a choice's number) */
/** a colour as the config holds it (build/variants.mjs COLOR) */
const COLOR = /^#[0-9a-fA-F]{6}$/;

function tuneError(tune: Tune, key: unknown, value: unknown): string | null {
  if (!tune) return "the edit mode tunes through its Config form";
  if (typeof key !== "string" || !Object.prototype.hasOwnProperty.call(tune.config, key)) return `unknown config key ${JSON.stringify(key)}`;
  const now = tune.config[key];
  if (!["number", "boolean", "string"].includes(typeof now)) return `${key} is not a value Tune can change in the config`;
  if (typeof value !== typeof now || (typeof value === "number" && !Number.isFinite(value))) return `${key} takes a ${typeof now === "boolean" ? "true or false" : typeof now === "string" ? "text" : "number"}, not ${JSON.stringify(value)}`;
  // a colour stays a colour (the review of 2026-12-02); a choice's options are the Studio's to check (the frame has only the
  // config, not its settings list)
  if (typeof now === "string" && COLOR.test(now) && !COLOR.test(value as string)) return `${key} takes a colour (#rrggbb), not ${JSON.stringify(value)}`;
  return null;
}
