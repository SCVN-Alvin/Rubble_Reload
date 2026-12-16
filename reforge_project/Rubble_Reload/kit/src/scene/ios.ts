// Kit: iOS WebKit workarounds (every browser and ad web view on iOS is WebKit).

/** iPhone, iPod, iPad (iPadOS reports itself as a Mac with touch) */
export const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/**
 * Keep WebGL's KHR_parallel_shader_compile switched off on iOS: call before creating the engine. On an iPhone XS with
 * iOS 15.6 and Safari's experimental WebKit features all switched on (009, 2026-10-21) the page stalled about 30 s while
 * the first programs compiled, then the WebGL context was lost and Safari reloaded the page ("A problem repeatedly
 * occurred"). Enabling the extension is what did it: clearing Babylon's cap after the engine had asked for it still
 * crashed; hiding it fixed every load. At Safari's default settings the extension loads fine and costs or saves nothing
 * measurable (first frame 2.7–2.9 s with it, 2.5–3.0 s without; warm-up ≈ 8.5 s both), so hiding it is a cheap guard.
 */
export function serialShadersOnIOS(): boolean {
  if (!isIOS()) return false;
  for (const C of [globalThis.WebGL2RenderingContext, globalThis.WebGLRenderingContext]) {
    if (!C) continue;
    const proto = C.prototype as unknown as { getExtension: (this: unknown, name: string) => unknown };
    const get = proto.getExtension;
    proto.getExtension = function (name) { return name === "KHR_parallel_shader_compile" ? null : get.call(this, name); };
  }
  return true;
}
