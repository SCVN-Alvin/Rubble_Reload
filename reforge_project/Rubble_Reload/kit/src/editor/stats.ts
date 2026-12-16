// Kit. Dev only: Unity's Stats (the Game view's overlay) for the edit mode and the play-test: frames per second and the
// frame's time, draw calls per frame (the shadow pass included: Babylon's own counter, set back at each frame's start),
// the triangles and meshes drawn, the materials and textures held. Next to the budget it reads against: the playable's
// draws baseline (yarn budget) and the 30 fps floor on the iPhone XS (D-069) are measured on the phone and the packed
// file, not here; in the edit mode the editor's own helpers (zones, grid, outlines) are drawn and counted too.

import type { Scene } from "@babylonjs/core/scene";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";

const KEY = "pk-edit-stats";
const CSS = `
.pk-stats { position: fixed; z-index: 12; display: none; min-width: 168px; padding: 6px 9px; border-radius: 4px; cursor: pointer; user-select: none;
  font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: #e8ecef; background: rgba(14, 17, 20, .78); border: 1px solid #3d464f; }
.pk-stats.on { display: block; } .pk-stats b { font-weight: 600; color: #9ad0ff; }
.pk-stats .hd { display: flex; align-items: center; gap: 8px; } .pk-stats .hd b { flex: 1; }
.pk-stats .x { color: #8a96a3; padding: 0 3px; border-radius: 3px; } .pk-stats .x:hover { background: #2c333a; color: #e8ecef; }
.pk-stats.small { min-width: 0; padding: 2px 4px 2px 8px; background: rgba(14, 17, 20, .55); border-color: transparent; }
.pk-stats.small .line { white-space: nowrap; color: #c9d1d8; }
.pk-stats .r { display: flex; justify-content: space-between; gap: 12px; } .pk-stats .k { color: #9aa5b0; }
.pk-stats .slow { color: #ff8f7e; } .pk-stats .pf { color: #9ad0ff; text-decoration: underline dotted; } .pk-stats .note { margin-top: 3px; color: #6f7b86; font-family: system-ui, sans-serif; font-size: 10px; }
`;

type PerfCounter = { current: number; fetchNewFrame(): void };

export interface Stats { el: HTMLElement; on(): boolean; toggle(v?: boolean): void; onToggle?: (on: boolean) => void }

/** the overlay, placed with `at` (CSS position values); its on / off kept in this browser */
export function stats(engine: AbstractEngine, scene: Scene, at: Partial<CSSStyleDeclaration>, note = "",
  /** the Draw calls window (editor/drawprofiler.ts): one frame's draws by object and material, opened from the list */
  draws?: () => void): Stats {
  if (!document.getElementById("pk-stats-css")) { const s = document.createElement("style"); s.id = "pk-stats-css"; s.textContent = CSS; document.head.append(s); }
  const el = document.createElement("div"); el.className = "pk-stats"; Object.assign(el.style, at);
  document.body.append(el);
  const calls = (engine as unknown as { _drawCalls?: PerfCounter })._drawCalls;
  let lastCalls = 0, frames = 0, msSum = 0, last = performance.now(), shown = 0, small = true;
  // a frame's draws: counted from its start (the shadow pass first) to its end
  engine.onBeginFrameObservable.add(() => calls?.fetchNewFrame());
  engine.onEndFrameObservable.add(() => {
    lastCalls = calls?.current ?? 0;
    const now = performance.now(); msSum += now - last; last = now; frames++;
    if (!el.classList.contains("on") || now - shown < 250) return;
    shown = now;
    const ms = msSum / Math.max(1, frames), fps = 1000 / Math.max(0.001, ms); msSum = 0; frames = 0;
    const tris = Math.round(scene.getActiveIndices() / 3), active = scene.getActiveMeshes().length;
    const row = (k: string, v: string, slow = false) => `<div class="r"><span class="k">${k}</span><span${slow ? ' class="slow"' : ""}>${v}</span></div>`;
    const triS = tris >= 10000 ? `${(tris / 1000).toFixed(1)}k` : String(tris);
    // small (the default): one line, out of the way; a click opens the whole list, ✕ hides it (the Stats button too)
    if (small) { el.innerHTML = `<div class="hd"><span class="line"><span${fps < 30 ? ' class="slow"' : ""}>${fps.toFixed(0)} fps</span> · ${lastCalls} draws · ${triS} tris</span><span class="x" title="hide the stats (the Stats button shows them again)">✕</span></div>`; return; }
    el.innerHTML = `<div class="hd"><b>Stats</b><span class="x" title="hide the stats (the Stats button shows them again)">✕</span></div>`
      + row("FPS", `${fps.toFixed(0)}  (${ms.toFixed(1)} ms)`, fps < 30)
      + row("Draw calls", draws ? `<span class="pf" title="which objects and materials make them (one frame)">${lastCalls} · by object ›</span>` : String(lastCalls))
      + row("Triangles", tris >= 10000 ? `${(tris / 1000).toFixed(1)}k` : String(tris))
      + row("Meshes drawn", `${active} / ${scene.meshes.length}`)
      + row("Materials", String(scene.materials.length))
      + row("Textures", String(scene.textures.length))
      + (note ? `<div class="note">${note}</div>` : "");
  });
  let on = false;
  try { on = localStorage.getItem(KEY) === "1"; small = localStorage.getItem(KEY + ":full") !== "1"; } catch { /* off, small */ }
  const box: Stats = { el, on: () => on, toggle: (v = !on) => { on = v; el.classList.toggle("on", on); shown = 0; try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* this page only */ } box.onToggle?.(on); } };
  for (const t of ["pointerdown", "pointerup", "wheel"]) el.addEventListener(t, (e) => e.stopPropagation());
  el.addEventListener("click", (e) => {
    if ((e.target as Element).closest(".x")) { box.toggle(false); return; }
    if ((e.target as Element).closest(".pf")) { draws?.(); return; }
    small = !small; el.classList.toggle("small", small); shown = 0;
    try { localStorage.setItem(KEY + ":full", small ? "0" : "1"); } catch { /* this page only */ }
  });
  el.title = "click: the whole list or one line · ✕: hide";
  el.classList.toggle("small", small);
  box.toggle(on);
  return box;
}
