// Kit. Dev only: the Shader Graph window (Window › Shader Graph; Unity's Shader Graph editor) for a toon material: its nodes as boxes on a board (dragged by their title, the board panned by dragging it, zoomed by the wheel),
// a wire drawn from an output's dot to an input's dot (an input takes one wire; a click on a wired input's dot takes it
// off), a right-click on the board (or + Node) adds a node there, × deletes one. Every change shows on the material at
// once (scene/shadergraph.ts compiles it) and is one undo step; saved with materials.json.
import { dockable, type DockApi } from "./floatwin";
import { NODE_KINDS, kindOf, compileGraph, type ShaderGraph, type GraphNode } from "../scene/shadergraph";

export interface GraphHost {
  /** the materials a graph can go on, and the one the selection uses */
  materials(): string[];
  selectedMaterial(): string | null;
  /** a material's graph (null: none); `make`: a new one made on it */
  graph(name: string, make?: boolean): ShaderGraph | null;
  removeGraph(name: string): void;
  /** the material changed (`rebuild` false: only the nodes' places moved; `live`: being dragged or typed) */
  changed(name: string, what: string, live: boolean, rebuild?: boolean): void;
  textures(): string[];
  status(msg: string): void;
  dock?(): DockApi | null;
}
export interface GraphWindow { toggle(on?: boolean): void; isOpen(): boolean; refresh(): void; show(material: string): void }

const CSS = `
.pk-sg { position: fixed; z-index: 14; display: none; flex-direction: column; background: #15191d; border: 1px solid #3d464f; border-radius: 5px;
  box-shadow: 0 6px 18px rgba(0,0,0,.45); font: 12px system-ui, sans-serif; color: #e8ecef; overflow: hidden; outline: none; }
.pk-sg.on { display: flex; }
.pk-sg .hd { display: flex; align-items: center; gap: 6px; padding: 5px 8px; border-bottom: 1px solid #2c333a; background: #20262c; }
.pk-sg .hd b { font-weight: 600; } .pk-sg .hd .sp { flex: 1; }
.pk-sg .x { font: inherit; background: none; border: 0; color: #8a96a3; cursor: pointer; }
.pk-sg select, .pk-sg input { font: inherit; color: inherit; background: #0f1215; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 4px; min-width: 0; }
.pk-sg button.sm { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 4px; padding: 1px 8px; cursor: pointer; white-space: nowrap; }
.pk-sg .view { position: relative; flex: 1; overflow: hidden; cursor: grab; background-color: #121518;
  background-image: linear-gradient(#1c2126 1px, transparent 1px), linear-gradient(90deg, #1c2126 1px, transparent 1px); background-size: 24px 24px; }
.pk-sg .board { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
.pk-sg svg.wires { position: absolute; left: 0; top: 0; overflow: visible; pointer-events: none; }
.pk-sg .node { position: absolute; width: 168px; background: #1f252b; border: 1px solid #3d464f; border-radius: 6px; box-shadow: 0 3px 10px rgba(0,0,0,.35); cursor: default; }
.pk-sg .node.sel { border-color: #f0c65a; }
.pk-sg .node .t { display: flex; align-items: center; gap: 4px; padding: 3px 6px; border-radius: 6px 6px 0 0; font-weight: 600; cursor: move; }
.pk-sg .node .t .x { margin-left: auto; }
.pk-sg .node[data-group="Input"] .t { background: #2d4a3a; } .pk-sg .node[data-group="Math"] .t { background: #2f3d55; }
.pk-sg .node[data-group="UV"] .t { background: #4a3d2a; } .pk-sg .node[data-group="Output"] .t { background: #5a4a1a; }
.pk-sg .ports { display: flex; justify-content: space-between; padding: 3px 0; }
.pk-sg .col { display: flex; flex-direction: column; gap: 3px; }
.pk-sg .port { display: flex; align-items: center; gap: 4px; font-size: 11px; color: #c3ccd4; height: 16px; }
.pk-sg .col.o .port { flex-direction: row-reverse; }
.pk-sg .dot { width: 10px; height: 10px; border-radius: 50%; border: 2px solid #8aa0b4; background: #121518; cursor: crosshair; box-sizing: border-box; }
.pk-sg .col.i .dot { margin-left: -6px; } .pk-sg .col.o .dot { margin-right: -6px; }
.pk-sg .dot.on { background: #8aa0b4; }
.pk-sg .ty { color: #6f7b86; font-size: 10px; }
.pk-sg .params { display: flex; flex-direction: column; gap: 3px; padding: 3px 6px 6px; border-top: 1px solid #2c333a; }
.pk-sg .params label { display: flex; align-items: center; gap: 4px; font-size: 11px; color: #9aa5b0; }
.pk-sg .params label input, .pk-sg .params label select { flex: 1; width: 0; }
.pk-sg .params input[type=color] { padding: 0; height: 18px; }
.pk-sg .menu { position: absolute; z-index: 3; background: #1b2025; border: 1px solid #3d464f; border-radius: 5px; padding: 4px 0; max-height: 300px; overflow: auto; box-shadow: 0 6px 18px rgba(0,0,0,.45); }
.pk-sg .menu h6 { margin: 4px 10px 2px; color: #9aa5b0; font: 600 10px system-ui; text-transform: uppercase; }
.pk-sg .menu button { display: block; width: 100%; text-align: left; font: inherit; color: inherit; background: none; border: 0; padding: 2px 14px; cursor: pointer; }
.pk-sg .menu button:hover { background: #2c4a6a; }
.pk-sg .foot { padding: 3px 8px; border-top: 1px solid #2c333a; color: #6f7b86; font-size: 11px; min-height: 16px; }
.pk-sg .foot.bad { color: #f0a35a; }
.pk-sg .empty { position: absolute; inset: 0; display: flex; flex-direction: column; gap: 8px; align-items: center; justify-content: center; color: #8a96a3; }
`;
const hex = (c: unknown) => { const a = Array.isArray(c) ? c : [1, 1, 1]; return "#" + a.slice(0, 3).map((v) => Math.round(Math.min(1, Math.max(0, Number(v) || 0)) * 255).toString(16).padStart(2, "0")).join(""); };
const rgbOf = (h: string) => [1, 3, 5].map((i) => +(parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3));

export function graphWindow(h: GraphHost): GraphWindow {
  if (!document.getElementById("pk-sg-css")) { const s = document.createElement("style"); s.id = "pk-sg-css"; s.textContent = CSS; document.head.append(s); }
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const box = el("div", "ed pk-sg"); box.tabIndex = -1;
  const hd = el("div", "hd"), x = el("button", "x", "✕"), view = el("div", "view"), board = el("div", "board"), foot = el("div", "foot");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.classList.add("wires");
  board.append(svg); view.append(board);
  const matSel = el("select") as HTMLSelectElement; matSel.setAttribute("aria-label", "Graph material");
  const addBtn = el("button", "sm", "+ Node"), rmBtn = el("button", "sm", "Remove graph");
  addBtn.setAttribute("aria-label", "Add node"); rmBtn.title = "the material without its graph (as it was)";
  hd.append(el("b", "", "Shader Graph"), matSel, el("span", "sp"), addBtn, rmBtn, x);
  box.append(hd, view, foot); document.body.append(box);
  for (const t of ["pointerdown", "wheel", "keydown", "contextmenu"]) box.addEventListener(t, (e) => e.stopPropagation());
  let mat: string | null = null, pan = { x: 20, y: 20 }, zoom = 1, chosen: string | null = null;
  const g = () => (mat ? h.graph(mat) : null);
  const newId = (gr: ShaderGraph, type: string) => { let i = 1; const base = type.toLowerCase().slice(0, 6); while (gr.nodes.some((n) => n.id === `${base}${i}`)) i++; return `${base}${i}`; };
  const place = () => { board.style.transform = `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`; };
  const commit = (what: string, live = false, rebuild = true) => { if (mat) h.changed(mat, what, live, rebuild); };

  // ---- the add menu (at a board point)
  let menu: HTMLElement | null = null;
  const closeMenu = () => { menu?.remove(); menu = null; };
  const openMenu = (cx: number, cy: number, at: { x: number; y: number }) => {
    closeMenu(); const gr = g(); if (!gr) return;
    menu = el("div", "menu"); const r = view.getBoundingClientRect();
    menu.style.left = `${Math.min(cx - r.left, r.width - 190)}px`; menu.style.top = `${Math.max(0, Math.min(cy - r.top, r.height - 300))}px`;
    for (const group of ["Input", "UV", "Math"] as const) {
      menu.append(el("h6", "", group));
      for (const k of NODE_KINDS.filter((q) => q.group === group)) {
        const b = el("button", "", k.label); b.title = k.hint;
        b.onclick = () => { const id = newId(gr, k.type); gr.nodes.push({ id, type: k.type, x: Math.round(at.x), y: Math.round(at.y) }); chosen = id; closeMenu(); commit(`${k.label} added`); render(); };
        menu.append(b);
      }
    }
    view.append(menu);
  };
  const boardAt = (cx: number, cy: number) => { const r = view.getBoundingClientRect(); return { x: (cx - r.left - pan.x) / zoom, y: (cy - r.top - pan.y) / zoom }; };
  addBtn.onclick = (e) => { const r = view.getBoundingClientRect(); openMenu(r.left + 20, r.top + 10, boardAt(r.left + r.width / 2, r.top + r.height / 2)); e.stopPropagation(); };
  view.addEventListener("contextmenu", (e) => { e.preventDefault(); if ((e.target as Element).closest(".node")) return; openMenu(e.clientX, e.clientY, boardAt(e.clientX, e.clientY)); });

  // ---- the board: pan, zoom
  view.addEventListener("pointerdown", (e) => {
    if ((e.target as Element).closest(".node, .menu")) return;
    closeMenu(); if (e.button !== 0) return;
    if (chosen) { chosen = null; render(); }
    const sx = e.clientX, sy = e.clientY, p0 = { ...pan };
    const mv = (m: PointerEvent) => { pan = { x: p0.x + m.clientX - sx, y: p0.y + m.clientY - sy }; place(); };
    const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); };
    addEventListener("pointermove", mv); addEventListener("pointerup", up);
  });
  view.addEventListener("wheel", (e) => {
    e.preventDefault(); const r = view.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    const z = Math.min(2, Math.max(0.35, zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
    pan = { x: mx - ((mx - pan.x) * z) / zoom, y: my - ((my - pan.y) * z) / zoom }; zoom = z; place();
  }, { passive: false });
  box.addEventListener("keydown", (e) => {
    if ((e.key === "Delete" || e.key === "Backspace") && chosen && !(e.target as Element).closest("input, select")) { e.preventDefault(); removeNode(chosen); }
  });

  // ---- the wires: an SVG curve from each output dot to its input dot
  const dots = new Map<string, HTMLElement>(); // "id:o:name" / "id:i:name"
  const centre = (d: HTMLElement) => { const r = d.getBoundingClientRect(), b = board.getBoundingClientRect(); return { x: (r.left + r.width / 2 - b.left) / zoom, y: (r.top + r.height / 2 - b.top) / zoom }; };
  const curve = (a: { x: number; y: number }, b: { x: number; y: number }) => { const k = Math.max(40, Math.abs(b.x - a.x) / 2); return `M${a.x},${a.y} C${a.x + k},${a.y} ${b.x - k},${b.y} ${b.x},${b.y}`; };
  let dragWire: SVGPathElement | null = null;
  const drawWires = () => {
    const gr = g(); svg.replaceChildren(); if (!gr) return;
    for (const l of gr.links) {
      const a = dots.get(`${l.from}:o:${l.out}`), b = dots.get(`${l.to}:i:${l.in}`); if (!a || !b) continue;
      const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
      p.setAttribute("d", curve(centre(a), centre(b))); p.setAttribute("fill", "none"); p.setAttribute("stroke", "#8aa0b4"); p.setAttribute("stroke-width", "2");
      svg.append(p);
    }
    if (dragWire) svg.append(dragWire);
  };
  const startWire = (from: GraphNode, out: string, dot: HTMLElement, e: PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    const a = centre(dot);
    dragWire = document.createElementNS("http://www.w3.org/2000/svg", "path"); dragWire.setAttribute("fill", "none"); dragWire.setAttribute("stroke", "#f0c65a"); dragWire.setAttribute("stroke-width", "2"); dragWire.setAttribute("stroke-dasharray", "5 4");
    const mv = (m: PointerEvent) => { const b = board.getBoundingClientRect(); dragWire?.setAttribute("d", curve(a, { x: (m.clientX - b.left) / zoom, y: (m.clientY - b.top) / zoom })); };
    const up = (m: PointerEvent) => {
      removeEventListener("pointermove", mv); removeEventListener("pointerup", up); dragWire = null;
      const t = document.elementFromPoint(m.clientX, m.clientY) as HTMLElement | null, inDot = t?.closest?.(".dot[data-in]") as HTMLElement | null;
      const gr = g();
      if (inDot && gr && inDot.dataset.node !== from.id) {
        const to = inDot.dataset.node!, inName = inDot.dataset.in!;
        gr.links = gr.links.filter((l) => !(l.to === to && l.in === inName));
        gr.links.push({ from: from.id, out, to, in: inName });
        commit(`${kindOf(from.type)?.label}.${out} → ${kindOf(gr.nodes.find((n) => n.id === to)?.type ?? "")?.label}.${inName}`); render(); return;
      }
      drawWires();
    };
    addEventListener("pointermove", mv); addEventListener("pointerup", up); mv(e);
  };
  const removeNode = (id: string) => {
    const gr = g(); if (!gr) return; const n = gr.nodes.find((q) => q.id === id); if (!n || n.type === "Output") return;
    gr.nodes = gr.nodes.filter((q) => q.id !== id); gr.links = gr.links.filter((l) => l.from !== id && l.to !== id);
    chosen = null; commit(`${kindOf(n.type)?.label} removed`); render();
  };

  // ---- the window drawn
  const render = () => {
    closeMenu();
    const names = h.materials();
    matSel.replaceChildren(...names.map((n) => new Option(`${n}${h.graph(n) ? " (graph)" : ""}`, n)));
    if (mat && !names.includes(mat)) mat = null;
    matSel.value = mat ?? ""; rmBtn.disabled = addBtn.disabled = !g();
    for (const n of [...board.children]) if (n !== svg) n.remove();
    view.querySelector(".empty")?.remove(); dots.clear();
    const gr = g();
    if (!mat || !gr) {
      const e = el("div", "empty");
      if (!mat) e.append(el("div", "", "Pick a toon material above, or select an object that has one."));
      else { e.append(el("div", "", `${mat} has no graph: its fields in the Material tab make its look.`)); const mk = el("button", "sm", "Make a graph"); mk.setAttribute("aria-label", "Make a graph"); mk.onclick = () => { h.graph(mat!, true); commit("a graph made"); render(); }; e.append(mk); }
      view.append(e); svg.replaceChildren(); foot.textContent = ""; return;
    }
    for (const n of gr.nodes) {
      const k = kindOf(n.type); if (!k) continue;
      const nb = el("div", `node${chosen === n.id ? " sel" : ""}`); nb.dataset.group = k.group; nb.dataset.id = n.id; nb.title = k.hint;
      nb.style.left = `${n.x}px`; nb.style.top = `${n.y}px`;
      const t = el("div", "t", k.label);
      if (n.type !== "Output") { const rx = el("button", "x", "×"); rx.title = "delete this node"; rx.setAttribute("aria-label", `Delete ${k.label}`); rx.onclick = (e) => { e.stopPropagation(); removeNode(n.id); }; t.append(rx); }
      t.addEventListener("pointerdown", (e) => {
        if ((e.target as Element).closest("button")) return; e.stopPropagation(); chosen = n.id; box.focus();
        for (const q of board.querySelectorAll(".node.sel")) q.classList.remove("sel"); nb.classList.add("sel");
        const sx = e.clientX, sy = e.clientY, x0 = n.x, y0 = n.y; let moved = false;
        const mv = (m: PointerEvent) => { n.x = Math.round(x0 + (m.clientX - sx) / zoom); n.y = Math.round(y0 + (m.clientY - sy) / zoom); nb.style.left = `${n.x}px`; nb.style.top = `${n.y}px`; moved = true; drawWires(); };
        const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); if (moved) commit(`${k.label} moved`, false, false); };
        addEventListener("pointermove", mv); addEventListener("pointerup", up);
      });
      nb.append(t);
      const ports = el("div", "ports"), ci = el("div", "col i"), co = el("div", "col o");
      for (const [name, ty] of k.ins) {
        const row = el("div", "port"), d = el("div", "dot"); d.dataset.node = n.id; d.dataset.in = name;
        const wired = gr.links.some((l) => l.to === n.id && l.in === name); if (wired) { d.classList.add("on"); d.title = "click: take its wire off"; }
        d.onclick = () => { if (!wired) return; gr.links = gr.links.filter((l) => !(l.to === n.id && l.in === name)); commit(`${k.label}.${name} unwired`); render(); };
        row.append(d, el("span", "", name), el("span", "ty", ty === "auto" ? "" : ty)); ci.append(row); dots.set(`${n.id}:i:${name}`, d);
      }
      for (const [name, ty] of k.outs) {
        const row = el("div", "port"), d = el("div", "dot"); d.dataset.node = n.id; d.dataset.out = name; d.title = "drag to an input";
        if (gr.links.some((l) => l.from === n.id && l.out === name)) d.classList.add("on");
        d.addEventListener("pointerdown", (e) => startWire(n, name, d, e));
        row.append(d, el("span", "", name), el("span", "ty", ty === "auto" ? "" : ty)); co.append(row); dots.set(`${n.id}:o:${name}`, d);
      }
      ports.append(ci, co); nb.append(ports);
      if (k.params?.length) {
        const ps = el("div", "params"); n.p ??= {};
        for (const q of k.params) {
          const lab = el("label", "", q.label), cur = n.p[q.key] ?? q.def;
          const set = (v: unknown, live: boolean) => { n.p![q.key] = v; commit(`${k.label} ${q.label}`, live); if (!live) foot.textContent = ""; };
          if (q.kind === "float") { const i = el("input") as HTMLInputElement; i.type = "number"; i.step = "0.1"; i.value = String(cur); i.setAttribute("aria-label", `${k.label} ${q.label}`); i.oninput = () => set(Number(i.value) || 0, true); i.onchange = () => set(Number(i.value) || 0, false); lab.append(i); }
          else if (q.kind === "color") { const i = el("input") as HTMLInputElement; i.type = "color"; i.value = hex(cur); i.setAttribute("aria-label", `${k.label} ${q.label}`); i.oninput = () => set(rgbOf(i.value), true); i.onchange = () => set(rgbOf(i.value), false); lab.append(i); }
          else if (q.kind === "vec2" || q.kind === "vec3") {
            const arr = (Array.isArray(cur) ? [...cur] : [...(q.def as number[])]) as number[];
            arr.forEach((v, j) => { const i = el("input") as HTMLInputElement; i.type = "number"; i.step = "0.1"; i.value = String(v); i.setAttribute("aria-label", `${k.label} ${q.label} ${"xyz"[j]}`); i.oninput = () => { arr[j] = Number(i.value) || 0; set([...arr], true); }; i.onchange = () => { arr[j] = Number(i.value) || 0; set([...arr], false); }; lab.append(i); });
          } else if (q.kind === "texture") {
            const s = el("select") as HTMLSelectElement; s.setAttribute("aria-label", `${k.label} ${q.label}`);
            s.append(new Option("(pick a texture)", ""), ...h.textures().map((t2) => new Option(t2, t2))); s.value = String(cur ?? ""); s.onchange = () => set(s.value, false); lab.append(s);
          }
          ps.append(lab);
        }
        nb.append(ps);
      }
      board.append(nb);
    }
    place();
    requestAnimationFrame(drawWires);
    const c = compileGraph(gr), outs = [...c.ports];
    foot.className = `foot${c.errors.length ? " bad" : ""}`;
    foot.textContent = c.errors.length ? `⚠ ${c.errors.join("; ")}` : outs.length ? `drives ${outs.join(", ")} · right-click the board to add a node · drag from an output's dot to an input's` : "nothing wired into Output yet: drag from a node's output dot to one of Output's inputs";
  };
  matSel.onchange = () => { mat = matSel.value || null; chosen = null; render(); };
  rmBtn.onclick = () => { if (!mat || !confirm(`Remove ${mat}'s graph? Its fields in the Material tab make its look again.`)) return; h.removeGraph(mat); commit("its graph removed"); render(); };

  let open = false;
  const KEY = "pk-edit-graph";
  const placeWin = dockable({
    id: "shadergraph", label: "Shader Graph", box, handle: hd, dock: () => h.dock?.() ?? null,
    defaults: () => ({ x: Math.max(8, innerWidth / 2 - 420), y: 90, w: 840, h: 480 }),
    onClose: () => toggle(false),
  });
  const toggle = (on = !open) => {
    const was = open; open = on; box.classList.toggle("on", on);
    if (on && !was) { placeWin.show(); mat ??= h.selectedMaterial() ?? h.materials()[0] ?? null; render(); } else if (!on && was) { placeWin.hide(); closeMenu(); }
    try { sessionStorage.setItem(KEY, open ? mat ?? "" : "-"); } catch { /* not kept */ }
  };
  x.onclick = () => toggle(false);
  try { const was = sessionStorage.getItem(KEY); if (was && was !== "-") { mat = was || null; setTimeout(() => toggle(true), 300); } } catch { /* closed */ }
  return { toggle, isOpen: () => open, refresh: () => { if (open) render(); }, show: (m) => { mat = m; if (!open) toggle(true); else render(); } };
}
