// profile.js — in the page: Babylon calls that block the main thread for more than `minMs` (shader programs, effects,
// materials' readiness and forced compiles, the shadow map's readiness, particle systems, scene renders), each with its
// time, start and owner's name. Found which shader compiles froze 009's start on the iPhone XS (Q-003-23).
// window.__pkProf = [[label, ms, startSeconds, name], ...]; renders are labelled "scene.render".
(minMs = 25) => {
  const out = (window.__pkProf = []);
  const wrap = (obj, name, label) => {
    let p = obj; while (p && !Object.prototype.hasOwnProperty.call(p, name)) p = Object.getPrototypeOf(p);
    if (!p || p["__pkw_" + name]) return label + (p ? ":dup" : ":no");
    const f = p[name]; p["__pkw_" + name] = true;
    p[name] = function (...a) { const t = performance.now(); const r = f.apply(this, a); const d = performance.now() - t; if (d > minMs) out.push([label, Math.round(d), +(t / 1000).toFixed(2), String((this && this.name) || (a[0] && (a[0].name || a[0].key)) || "").slice(0, 40)]); return r; };
    return label + ":ok";
  };
  const sc = pk.scene, en = pk.engine, r = [];
  for (const n of ["_createShaderProgram", "createEffect", "_finalizePipelineContext", "createTexture", "_uploadImageToTexture"]) r.push(wrap(en, n, "engine." + n));
  const seen = new Set();
  for (const m of sc.materials) { const c = Object.getPrototypeOf(m); if (seen.has(c)) continue; seen.add(c); r.push(wrap(m, "isReadyForSubMesh", m.getClassName() + ".isReady")); r.push(wrap(m, "forceCompilationAsync", m.getClassName() + ".forceCompilation")); }
  for (const l of sc.lights) { const g = l.getShadowGenerator && l.getShadowGenerator(); if (g) { r.push(wrap(g, "isReady", "shadow.isReady")); break; } }
  if (sc.particleSystems[0]) r.push(wrap(sc.particleSystems[0], "isReady", "particles.isReady"));
  r.push(wrap(sc, "render", "scene.render"));
  return r.join(" ");
}
