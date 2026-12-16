// Kit. Dev only: Unity's Frame Debugger / Profiler › Rendering for a playable: one frame's draw calls, each named by what
// drew it, and the totals by object and by material, the costliest first. A capture listens to the next frame only: every
// draw a mesh makes (Babylon's Mesh._draw: the main view, the shadow map, any other render target) is put to that mesh's
// object in the layout (a part of a model to its object, a thin-instance batch to its model with how many it draws, the
// merged scenery to its material's batch), each particle system's to its FX object, and the rest (post-processes, the
// screen outline, sprites) to "other". The sum is checked against Babylon's own counter, the one Stats shows. Nothing is
// changed: the hooks are put back when the frame ends. In the edit mode the editor's helpers draw too (the gizmo's own
// scene, zones, the grid) and are listed as such; the game's own numbers are the play-test's.
import type { Scene } from "@babylonjs/core/scene";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { World } from "../scene/world";
import { dockable } from "./floatwin";

/** one draw call: what drew it, with which material, in which pass, how many triangles (instances included) */
export interface DrawRecord { key: string; label: string; path: string | null; material: string; pass: string; tris: number; instances: number }
export interface Capture { draws: DrawRecord[]; counted: number; babylon: number; ms: number }

type Engine = AbstractEngine & { _drawCalls?: { current: number }; _currentRenderTarget?: unknown; drawElementsType(...a: unknown[]): void; drawArraysType(...a: unknown[]): void };

/** the object a mesh draws for: its layout path when it has one, else a readable name and kind */
function owner(world: World | null, scene: Scene) {
  const byMesh = new Map<AbstractMesh, string>(), byNode = new Map<TransformNode, string>(), thinCount = new Map<Mesh, { n: number; first: string }>();
  if (world) {
    for (const [p, m] of world.meshes) byMesh.set(m, p);
    for (const [p, n] of world.nodes) byNode.set(n, p);
    for (const [p, r] of world.thin) { const t = thinCount.get(r.master); if (t) t.n++; else thinCount.set(r.master, { n: 1, first: p }); }
  }
  // a model's part (Body under Machine): the placed object that holds it, the topmost below the scene's groups
  const placedOf = (p: string) => { let q: string | null = p; while (q && world?.byPath.get(q)?.bone) q = world.byPath.get(q)!.parent; return q ?? p; };
  // a shared model's master is named by its library key ("farm|Fence_Wood|M_Fence|0||i"): its model's name
  const nice = (n: string) => (n.includes("|") ? n.split("|")[1] || n : n);
  return (m: AbstractMesh): { key: string; label: string; path: string | null } => {
    if (m.getScene() !== scene) return { key: "editor:gizmo", label: "editor gizmo / helper (its own scene)", path: null };
    const thin = thinCount.get(m as Mesh);
    if (thin) return { key: "thin:" + m.uniqueId, label: `${nice(m.name)} · thin instances ×${thin.n} (e.g. ${thin.first})`, path: placedOf(thin.first) };
    // a master drawn for its instances (one draw for all of them): named by its model and how many it draws
    const inst = (m as Mesh).instances?.filter((i) => byMesh.has(i)) ?? [];
    if (inst.length) { const first = byMesh.get(inst[0])!; return { key: "inst:" + m.uniqueId, label: `${nice(m.name)} · instances ×${inst.length} (e.g. ${first})`, path: inst.length === 1 ? placedOf(first) : null }; }
    if (m.name.startsWith("static:")) return { key: m.name, label: `merged scenery · ${m.name.slice(7)}`, path: null };
    for (let n: TransformNode | null = m; n; n = n.parent as TransformNode | null) {
      const p = byMesh.get(n as AbstractMesh) ?? byNode.get(n);
      if (p) { const o = placedOf(p); return { key: "obj:" + o, label: o, path: o }; }
    }
    const edit = /^(edit|pk-edit|ed:|gizmo|grid|zone|outline)/i.test(m.name);
    return { key: "mesh:" + m.name, label: edit ? `editor helper · ${m.name}` : `${nice(m.name)} (not in the layout: made by the game's code)`, path: null };
  };
}

/** listens to the next frame's draws; resolves when it ends */
export function captureFrame(engine: AbstractEngine, scene: Scene, world: World | null): Promise<Capture> {
  const e = engine as Engine, who = owner(world, scene);
  // the render targets by name (the shadow map, any other), for the pass a draw is in
  const passOf = new Map<unknown, string>();
  const add = (rtt: { renderTarget?: unknown; name: string } | null | undefined, name?: string) => { if (rtt?.renderTarget) passOf.set(rtt.renderTarget, name ?? rtt.name); };
  for (const l of scene.lights) add((l.getShadowGenerator?.() as { getShadowMap?(): { renderTarget?: unknown; name: string } } | null)?.getShadowMap?.(), "shadow map");
  for (const r of scene.customRenderTargets) add(r as unknown as { renderTarget?: unknown; name: string });
  for (const c of scene.cameras) for (const r of c.customRenderTargets ?? []) add(r as unknown as { renderTarget?: unknown; name: string });
  // the main view: the screen, or the target the scene is drawn into for its post-processes (the screen outline)
  const pass = () => { const t = e._currentRenderTarget; return (t && passOf.get(t)) || "main"; };

  return new Promise((resolve) => {
    const draws: DrawRecord[] = [];
    let inMesh: { m: AbstractMesh; instances: number } | null = null, fx: string | null = null, counted = 0, t0 = 0, babylon0 = 0;
    const origDraw = Mesh.prototype._draw, origEl = e.drawElementsType, origArr = e.drawArraysType;
    const psRender = new Map<object, () => number>();
    const record = (count: number, instances: unknown) => {
      counted++;
      const n = Math.max(1, Number(instances) || 1), tris = Math.round((count / 3) * n);
      if (inMesh) {
        const o = who(inMesh.m), mat = (inMesh.m.material?.name ?? "(no material)");
        draws.push({ ...o, material: mat, pass: pass(), tris, instances: n });
      } else draws.push({ key: fx ? "fx:" + fx : "other", label: fx ? `FX · ${fx}` : "other (post-process, screen outline, sprites)", path: fx, material: fx ? "particles" : "—", pass: pass(), tris, instances: n });
    };
    const begin = () => {
      t0 = performance.now(); babylon0 = e._drawCalls?.current ?? 0;
      Mesh.prototype._draw = function (this: Mesh, subMesh, fillMode, instancesCount) { const was = inMesh; inMesh = { m: this, instances: instancesCount ?? 1 }; try { return origDraw.call(this, subMesh, fillMode, instancesCount); } finally { inMesh = was; } };
      e.drawElementsType = function (fill: unknown, start: unknown, count: unknown, inst: unknown) { record(Number(count) || 0, inst); return origEl.call(e, fill, start, count, inst); };
      e.drawArraysType = function (fill: unknown, start: unknown, count: unknown, inst: unknown) { record(Number(count) || 0, inst); return origArr.call(e, fill, start, count, inst); };
      // each particle system's own draws (they draw without a mesh): named by the system
      for (const ps of scene.particleSystems as unknown as { name: string; render(): number }[]) {
        const r = ps.render; psRender.set(ps, r);
        ps.render = function () { const was = fx; fx = ps.name; try { return r.call(ps); } finally { fx = was; } };
      }
    };
    const end = () => {
      Mesh.prototype._draw = origDraw; e.drawElementsType = origEl; e.drawArraysType = origArr;
      for (const [ps, r] of psRender) (ps as { render(): number }).render = r;
      // Babylon's counter over the same frame (Stats sets it back at the frame's start, before this capture began)
      resolve({ draws, counted, babylon: Math.max(0, (e._drawCalls?.current ?? 0) - babylon0), ms: performance.now() - t0 });
    };
    // from the frame's start (the shadow pass comes first) to its end, as Stats counts it
    engine.onBeginFrameObservable.addOnce(() => { begin(); engine.onEndFrameObservable.addOnce(end); });
  });
}

// ---- the window

const CSS = `
.pk-dp { position: fixed; z-index: 32; display: none; flex-direction: column; font: 12px/1.4 system-ui, sans-serif; color: #e8ecef; background: rgba(22, 26, 30, .97); border: 1px solid #3d464f; border-radius: 6px; overflow: hidden; }
.pk-dp.on { display: flex; }
.pk-dp .hd { display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-bottom: 1px solid #2c333a; } .pk-dp .hd b { flex: 1; }
.pk-dp button { font: inherit; color: #e8ecef; background: #2a3138; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 8px; cursor: pointer; }
.pk-dp button.on { background: #b07d10; border-color: #d39a1c; color: #111; }
.pk-dp .sum { padding: 6px 10px; color: #c9d1d8; border-bottom: 1px solid #2c333a; } .pk-dp .sum .bad { color: #ff8f7e; }
.pk-dp .bd { flex: 1; overflow: auto; }
.pk-dp table { width: 100%; border-collapse: collapse; font: 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; }
.pk-dp th { position: sticky; top: 0; background: #1b2026; color: #8a96a3; font-weight: 500; text-align: right; padding: 3px 6px; }
.pk-dp th:first-child, .pk-dp td:first-child { text-align: left; }
.pk-dp td { padding: 2px 6px; text-align: right; border-bottom: 1px solid #22282e; white-space: nowrap; }
.pk-dp td:first-child { max-width: 260px; overflow: hidden; text-overflow: ellipsis; }
.pk-dp tr.go td:first-child { color: #9ad0ff; cursor: pointer; } .pk-dp tr.go:hover td { background: #22303c; }
.pk-dp .bar { display: inline-block; height: 6px; background: #c9a54a; border-radius: 2px; vertical-align: middle; margin-right: 4px; }
.pk-dp .note { padding: 6px 10px; color: #6f7b86; font-size: 11px; border-top: 1px solid #2c333a; }
`;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const x = document.createElement(tag); if (cls) x.className = cls; if (text) x.textContent = text; return x; };
const k = (n: number) => (n >= 10000 ? `${(n / 1000).toFixed(1)}k` : String(n));

export interface DrawProfiler { open(): void; toggle(on?: boolean): void; isOpen(): boolean }

export function drawProfiler(h: { engine: AbstractEngine; scene: Scene; world: World | null; select?(path: string): void; note?: string }): DrawProfiler {
  if (!document.getElementById("pk-dp-css")) { const s = el("style"); s.id = "pk-dp-css"; s.textContent = CSS; document.head.append(s); }
  const box = el("div", "pk-dp"), hd = el("div", "hd"), sum = el("div", "sum"), bd = el("div", "bd"), note = el("div", "note");
  const byObj = el("button", "on", "By object"), byMat = el("button", "", "By material"), inOrder = el("button", "", "In order"), again = el("button", "", "Capture"), close = el("button", "", "✕");
  byObj.title = "draw calls added up by the object that makes them, the costliest first";
  byMat.title = "by material: objects sharing a material can be merged or instanced into fewer draws";
  inOrder.title = "every draw of the frame in the order the GPU got them (Unity's Frame Debugger): the shadow pass first";
  again.title = "capture the next frame again";
  hd.append(el("b", "", "Draw calls"), byObj, byMat, inOrder, again, close); hd.title = "drag to move the window";
  note.textContent = h.note ?? "One frame. Draws = calls the GPU gets (Stats' number); each object's shadow is a draw of its own in the shadow map. Click a name to select it.";
  box.append(hd, sum, bd, note);
  for (const t of ["pointerdown", "pointerup", "wheel", "keydown"]) box.addEventListener(t, (e) => e.stopPropagation());
  document.body.append(box);

  let mode: "obj" | "mat" | "order" = "obj", cap: Capture | null = null, open = false;
  const setMode = (m: typeof mode) => { mode = m; byObj.classList.toggle("on", m === "obj"); byMat.classList.toggle("on", m === "mat"); inOrder.classList.toggle("on", m === "order"); show(); };
  byObj.onclick = () => setMode("obj"); byMat.onclick = () => setMode("mat"); inOrder.onclick = () => setMode("order");

  const show = () => {
    if (!cap) { sum.textContent = "capturing the next frame…"; bd.replaceChildren(); return; }
    if (!cap.counted) { sum.textContent = "nothing was drawn in that frame (a paused play-test draws nothing: Step or play, then Capture)"; bd.replaceChildren(); return; }
    const main = cap.draws.filter((d) => d.pass === "main").length, shadow = cap.draws.filter((d) => d.pass === "shadow map").length, tris = cap.draws.filter((d) => d.pass === "main").reduce((n, d) => n + d.tris, 0);
    const match = cap.counted === cap.babylon;
    sum.innerHTML = `<b>${cap.counted}</b> draws · main ${main} · shadow map ${shadow}${cap.counted - main - shadow ? ` · other passes ${cap.counted - main - shadow}` : ""} · ${k(tris)} tris on screen`
      + (match ? ` <span title="the same as Babylon's own counter (Stats)">✓ = Stats</span>` : ` <span class="bad" title="Babylon's counter for the same frame">Stats counted ${cap.babylon}</span>`);
    const table = el("table"), head = el("tr");
    const go = (tr: HTMLTableRowElement, path: string | null) => { if (path && h.select) { tr.classList.add("go"); (tr.firstChild as HTMLElement).onclick = () => h.select!(path); } };
    if (mode === "order") {
      for (const t of ["#  object", "material", "pass", "tris"]) head.append(el("th", "", t));
      table.append(head);
      cap.draws.forEach((d, i) => { const tr = el("tr"); tr.append(el("td", "", `${i + 1}  ${d.label}`), el("td", "", d.material), el("td", "", d.pass), el("td", "", k(d.tris) + (d.instances > 1 ? ` ×${d.instances}` : ""))); (tr.firstChild as HTMLElement).title = d.label; go(tr, d.path); table.append(tr); });
    } else {
      const groups = new Map<string, { label: string; path: string | null; draws: number; main: number; shadow: number; tris: number; mats: Set<string>; objs: Set<string> }>();
      for (const d of cap.draws) {
        const key = mode === "obj" ? d.key : d.material, g = groups.get(key) ?? groups.set(key, { label: mode === "obj" ? d.label : d.material, path: mode === "obj" ? d.path : null, draws: 0, main: 0, shadow: 0, tris: 0, mats: new Set(), objs: new Set() }).get(key)!;
        g.draws++; if (d.pass === "main") { g.main++; g.tris += d.tris; } else if (d.pass === "shadow map") g.shadow++;
        g.mats.add(d.material); g.objs.add(d.label);
      }
      const list = [...groups.values()].sort((a, b) => b.draws - a.draws || b.tris - a.tris), top = list[0]?.draws ?? 1;
      for (const t of [mode === "obj" ? "object" : "material", "draws", "main", "shadow", "tris", mode === "obj" ? "materials" : "objects"]) head.append(el("th", "", t));
      table.append(head);
      for (const g of list) {
        const tr = el("tr"), name = el("td", "", g.label); name.title = mode === "obj" ? `${g.label}\nmaterials: ${[...g.mats].join(", ")}` : `${g.label}\nobjects: ${[...g.objs].join(", ")}`;
        const dr = el("td"); const bar = el("span", "bar"); bar.style.width = `${Math.max(2, (g.draws / top) * 40)}px`; dr.append(bar, document.createTextNode(String(g.draws)));
        tr.append(name, dr, el("td", "", String(g.main)), el("td", "", String(g.shadow)), el("td", "", k(g.tris)), el("td", "", String(mode === "obj" ? g.mats.size : g.objs.size)));
        go(tr, g.path); table.append(tr);
      }
    }
    bd.replaceChildren(table);
  };
  const capture = () => { cap = null; show(); void captureFrame(h.engine, h.scene, h.world).then((c) => { cap = c; show(); }); };
  again.onclick = capture;

  const place = dockable({ id: "draw-profiler", label: "Draw calls", box, handle: hd, dock: () => null,
    defaults: () => ({ x: Math.max(8, innerWidth - 880), y: 70, w: 540, h: Math.min(460, innerHeight - 100) }), onClose: () => api.toggle(false) });
  const api: DrawProfiler = {
    open: () => { api.toggle(true); capture(); },
    toggle(on = !open) { const was = open; open = on; box.classList.toggle("on", on); if (on && !was) place.show(); else if (!on && was) place.hide(); },
    isOpen: () => open,
  };
  close.onclick = () => api.toggle(false);
  return api;
}
