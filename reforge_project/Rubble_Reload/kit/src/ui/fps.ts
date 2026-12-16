// fps.ts — REQ-81 (Alvin, 2026-12-02: "FPS counter in mobile development build"): the frames per second in a corner, for a
// Development build played on a phone. Only in a build made with PK_FPS=1 (build/vite.mjs __PK_FPS__, Export's FPS counter,
// off by default); a Release build carries none of this. Generic: no playable's names.
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";

/** a small label over the game, top left inside the safe area, updated twice a second: the engine's frame rate, coloured
 * against the 30 fps floor (D-069): green at 55 and over, amber from 30, red under 30. It never takes a touch */
export function showFps(engine: AbstractEngine): () => void {
  const el = document.createElement("div");
  el.setAttribute("aria-hidden", "true");
  el.dataset.pk = "fps";
  Object.assign(el.style, {
    position: "fixed", left: "calc(env(safe-area-inset-left, 0px) + 6px)", top: "calc(env(safe-area-inset-top, 0px) + 6px)",
    zIndex: "2147483000", pointerEvents: "none", padding: "2px 6px", borderRadius: "6px", background: "rgba(0,0,0,.6)",
    font: "600 12px/1.4 ui-monospace, Menlo, monospace", color: "#7CFC9A", letterSpacing: ".02em",
  } as Partial<CSSStyleDeclaration>);
  document.body.appendChild(el);
  const tick = () => {
    const fps = Math.round(engine.getFps());
    el.textContent = `${Number.isFinite(fps) ? fps : 0} fps`;
    el.style.color = fps >= 55 ? "#7CFC9A" : fps >= 30 ? "#FFC21A" : "#FF6B6B";
  };
  tick();
  const id = setInterval(tick, 500);
  return () => { clearInterval(id); el.remove(); };
}
