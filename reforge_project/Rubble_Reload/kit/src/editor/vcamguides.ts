// vcamguides.ts — Unity's Cinemachine Game View Guides, over the Game view while a Cinemachine Camera is selected: its
// Screen Position (a small cross), its target where the camera sees it (a yellow square) and, with a Look At Target, the
// Rotation Composer's zones round the Screen Position: the Dead Zone clear, the Soft Zone blue, past it red (Unity's hard
// limits). Interactive as Unity's: a zone's edge dragged sets its Width or Height (both sides alike), the Dead Zone (or the
// cross) dragged moves the Screen Position; one undo step a drag. Unity's three modes (Cinemachine 3's Game View Guides:
// Interactive, Passive, Disabled), kept in this browser, from the small menu at the frame's top left. Dev only.
// Not as Unity: Unity draws them over the live camera's view; the edit mode runs no Brain, so the Game view shows the
// selected camera's own (as Unity's Solo) while it is selected (editor.ts).

export type GuideMode = "interactive" | "passive" | "disabled";
/** what the guides draw, in shares of the frame from its centre (x right, y up, as the component's fields) */
export interface GuideState {
  name: string;
  screenX: number; screenY: number;
  /** the Rotation Composer's zones (a Look At Target), else none */
  zones: { deadWidth: number; deadHeight: number; softWidth: number; softHeight: number } | null;
  /** where its target is on the screen now (the Look At Target, else the Tracking Target), null: behind the camera */
  target: [number, number] | null;
}
/** the fields a drag sets (a live drag `done` false; its last call `done` true: one undo step) */
export type GuideEdit = Partial<Pick<GuideState, "screenX" | "screenY"> & NonNullable<GuideState["zones"]>>;

const KEY = "pk-edit-vcam-guides";
const MODES: [GuideMode, string][] = [["interactive", "Interactive"], ["passive", "Passive"], ["disabled", "Disabled"]];
const SVG = "http://www.w3.org/2000/svg";
const r2 = (v: number) => Math.round(v * 100) / 100;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class VcamGuides {
  mode: GuideMode = "interactive";
  private root: HTMLDivElement;
  private svg: SVGSVGElement;
  private menu: HTMLSelectElement;
  private st: GuideState | null = null;
  private rect: [number, number, number, number] = [0, 0, 1, 1];
  private drag: { kind: string; u0: number; v0: number; from: GuideState } | null = null;

  constructor(private onEdit: (e: GuideEdit, done: boolean, what: string) => void) {
    try { const m = localStorage.getItem(KEY); if (m === "passive" || m === "disabled" || m === "interactive") this.mode = m; } catch { /* this page only */ }
    this.root = document.createElement("div");
    this.root.className = "ed-vcam-guides";
    // (over the frame, clipped to it; only the handles take the pointer, so the view's own clicks go through elsewhere)
    Object.assign(this.root.style, { position: "fixed", overflow: "hidden", pointerEvents: "none", zIndex: "1", display: "none" });
    this.svg = document.createElementNS(SVG, "svg");
    Object.assign(this.svg.style, { position: "absolute", inset: "0", width: "100%", height: "100%", overflow: "visible" });
    this.menu = document.createElement("select");
    this.menu.setAttribute("aria-label", "Game View Guides");
    this.menu.title = "Cinemachine's Game View Guides (Unity's): Interactive, drag a zone's edge or the Dead Zone; Passive, drawn only; Disabled, none";
    Object.assign(this.menu.style, { position: "absolute", left: "6px", top: "6px", pointerEvents: "auto", font: "11px system-ui, sans-serif", color: "#dfe6ec", background: "rgba(27,31,35,.85)", border: "1px solid #4a545e", borderRadius: "6px", padding: "1px 4px" });
    for (const [v, label] of MODES) this.menu.append(new Option(`Guides: ${label}`, v));
    this.menu.value = this.mode;
    this.menu.addEventListener("change", () => { this.mode = this.menu.value as GuideMode; try { localStorage.setItem(KEY, this.mode); } catch { /* this page only */ } this.draw(); });
    this.root.append(this.svg, this.menu);
    document.body.append(this.root);
    addEventListener("pointermove", (e) => this.move(e));
    addEventListener("pointerup", () => this.end());
    addEventListener("pointercancel", () => this.end());
  }

  /** shown over `rect` (viewport CSS px: left, top, width, height) with `st`; null hides them */
  show(rect: [number, number, number, number] | null, st: GuideState | null) {
    if (!rect || !st) { if (this.drag) this.end(); this.st = null; this.root.style.display = "none"; return; }
    const moved = rect.some((v, i) => Math.abs(v - this.rect[i]) > 0.5);
    const same = !moved && this.st && JSON.stringify(st) === JSON.stringify(this.st);
    this.rect = rect; this.st = st;
    if (moved) Object.assign(this.root.style, { left: `${rect[0]}px`, top: `${rect[1]}px`, width: `${rect[2]}px`, height: `${rect[3]}px` });
    this.root.style.display = "";
    if (!same) this.draw();
  }
  get shown() { return this.root.style.display !== "none" && !!this.st && this.mode !== "disabled"; }
  /** the guides as drawn (the checks read them): each part's box in frame px */
  parts(): Record<string, [number, number, number, number]> {
    const out: Record<string, [number, number, number, number]> = {};
    for (const el of this.svg.querySelectorAll<SVGGraphicsElement>("[data-part]")) { const b = el.getBBox(); out[el.dataset.part!] = [r2(b.x), r2(b.y), r2(b.width), r2(b.height)]; }
    return out;
  }

  /** a share across (x right) or up (y up) as px in the frame */
  private px(x: number, y: number): [number, number] { const [, , w, h] = this.rect; return [w / 2 + x * w, h / 2 - y * h]; }

  private draw() {
    const s = this.st, svg = this.svg; svg.replaceChildren();
    this.menu.style.display = s ? "" : "none";
    if (!s || this.mode === "disabled") return;
    const [, , W, H] = this.rect, live = this.mode === "interactive";
    const el = (tag: string, a: Record<string, string | number>, part?: string) => {
      const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v));
      if (part) e.setAttribute("data-part", part); svg.append(e); return e;
    };
    const [cx, cy] = this.px(s.screenX, s.screenY);
    const box = (w: number, h: number): [number, number, number, number] => [cx - (w * W) / 2, cy - (h * H) / 2, w * W, h * H];
    const rectPath = (b: [number, number, number, number]) => `M${b[0]},${b[1]}h${b[2]}v${b[3]}h${-b[2]}Z`;
    let dead: [number, number, number, number] | null = null, soft: [number, number, number, number] | null = null;
    if (s.zones) {
      const z = s.zones;
      dead = box(z.deadWidth, z.deadHeight); soft = box(Math.max(z.softWidth, z.deadWidth), Math.max(z.softHeight, z.deadHeight));
      // (past the Soft Zone red, the Soft Zone blue, the Dead Zone clear: each the area between two boxes)
      el("path", { d: `M-4000,-4000h${W + 8000}v${H + 8000}h${-(W + 8000)}Z${rectPath(soft)}`, "fill-rule": "evenodd", fill: "rgba(255,40,40,.22)" }, "hard");
      el("path", { d: rectPath(soft) + rectPath(dead), "fill-rule": "evenodd", fill: "rgba(40,120,255,.22)" }, "soft");
      el("rect", { x: soft[0], y: soft[1], width: soft[2], height: soft[3], fill: "none", stroke: "rgba(90,160,255,.9)", "stroke-width": 1 });
      el("rect", { x: dead[0], y: dead[1], width: dead[2], height: dead[3], fill: "none", stroke: "rgba(255,255,255,.55)", "stroke-width": 1, "stroke-dasharray": "3 3" }, "dead");
    }
    // the Screen Position: a small cross
    el("path", { d: `M${cx - 7},${cy}h14M${cx},${cy - 7}v14`, stroke: "rgba(255,255,255,.9)", "stroke-width": 1.5 }, "screen");
    // the target where the camera sees it now: Unity's small yellow square
    if (s.target) { const [tx, ty] = this.px(s.target[0], s.target[1]); el("rect", { x: tx - 3.5, y: ty - 3.5, width: 7, height: 7, fill: "#ffd21a", stroke: "rgba(0,0,0,.6)", "stroke-width": 1 }, "target"); }
    if (!live) return;
    // the handles (Interactive): the Soft Zone's edges, the Dead Zone (or a square round the cross) to move it, the Dead
    // Zone's edges on top (a Dead Zone of 0 is widened from the Inspector, or by its edge beside the cross)
    const handle = (d: string, kind: string, cursor: string, fill = false, wide = 10) => {
      const e = el("path", { d, fill: fill ? "rgba(0,0,0,0)" : "none", stroke: "rgba(0,0,0,0)", "stroke-width": fill ? 0 : wide, "pointer-events": fill ? "all" : "stroke" });
      e.setAttribute("data-handle", kind); (e as SVGElement).style.cursor = cursor; (e as SVGElement).style.pointerEvents = fill ? "all" : "stroke";
      e.addEventListener("pointerdown", (ev) => this.start(ev as PointerEvent, kind));
    };
    const edges = (b: [number, number, number, number], z: string) => {
      handle(`M${b[0]},${b[1]}v${b[3]}`, `${z}W`, "ew-resize"); handle(`M${b[0] + b[2]},${b[1]}v${b[3]}`, `${z}W`, "ew-resize");
      handle(`M${b[0]},${b[1]}h${b[2]}`, `${z}H`, "ns-resize"); handle(`M${b[0]},${b[1] + b[3]}h${b[2]}`, `${z}H`, "ns-resize");
    };
    if (soft) edges(soft, "soft");
    // (a small Dead Zone, its default 0 among them: its edges held at least 10 px from the cross, so they can be pulled
    // out; the middle 12 px moves it)
    const big = !!dead && dead[2] >= 24 && dead[3] >= 24;
    handle(rectPath(big ? dead! : box(12 / W, 12 / H)), "move", "move", true);
    if (dead) {
      const hw = Math.max(dead[2] / 2, 10), hh = Math.max(dead[3] / 2, 10), wide = big ? 10 : 8;
      handle(`M${cx - hw},${cy - hh}v${2 * hh}`, "deadW", "ew-resize", false, wide); handle(`M${cx + hw},${cy - hh}v${2 * hh}`, "deadW", "ew-resize", false, wide);
      handle(`M${cx - hw},${cy - hh}h${2 * hw}`, "deadH", "ns-resize", false, wide); handle(`M${cx - hw},${cy + hh}h${2 * hw}`, "deadH", "ns-resize", false, wide);
    }
  }

  private at(e: PointerEvent): [number, number] { const [l, t, w, h] = this.rect; return [(e.clientX - l) / w - 0.5, 0.5 - (e.clientY - t) / h]; }
  private start(e: PointerEvent, kind: string) {
    if (!this.st || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const [u, v] = this.at(e); this.drag = { kind, u0: u, v0: v, from: structuredClone(this.st) };
  }
  private values(e: PointerEvent): [GuideEdit, string] | null {
    const d = this.drag; if (!d) return null;
    const [u, v] = this.at(e), f = d.from, z = f.zones;
    if (d.kind === "move") return [{ screenX: r2(clamp(f.screenX + u - d.u0, -1.5, 1.5)), screenY: r2(clamp(f.screenY + v - d.v0, -1.5, 1.5)) }, "Screen Position dragged"];
    if (!z) return null;
    const across = r2(clamp(2 * Math.abs(u - f.screenX), 0, 1)), up = r2(clamp(2 * Math.abs(v - f.screenY), 0, 1));
    // (the Soft Zone never inside the Dead Zone: a Dead Zone widened past it takes it along, as Unity's)
    if (d.kind === "deadW") return [{ deadWidth: across, softWidth: Math.max(z.softWidth, across) }, "Dead Zone Width dragged"];
    if (d.kind === "deadH") return [{ deadHeight: up, softHeight: Math.max(z.softHeight, up) }, "Dead Zone Height dragged"];
    if (d.kind === "softW") return [{ softWidth: Math.max(across, z.deadWidth) }, "Soft Zone Width dragged"];
    if (d.kind === "softH") return [{ softHeight: Math.max(up, z.deadHeight) }, "Soft Zone Height dragged"];
    return null;
  }
  private last: [GuideEdit, string] | null = null;
  private move(e: PointerEvent) {
    if (!this.drag) return;
    const v = this.values(e); if (!v) return;
    this.last = v; this.onEdit(v[0], false, v[1]);
  }
  private end() {
    if (!this.drag) return;
    this.drag = null;
    const v = this.last; this.last = null;
    if (v) this.onEdit(v[0], true, v[1]);
  }
}
