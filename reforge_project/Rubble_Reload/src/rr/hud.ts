// Rubble Reload's HUD and input (v0.6 drawHud, drawPanel, drawTut, drawHand, pointer handlers).
// Static and text parts are assets/ui.json elements (pills, panel labels, aim hint, toast, tutorial card, end screen):
// this file only sets their words and shows or hides them by id. The parts that move or redraw every frame are drawn on
// two canvas overlays in v0.6's logical 405 × 720 pixels, registered with the screen UI so the editor can hide them:
//  - "HUD Under" (below the ui.json elements): lower panel backdrop, Fuse meter, loadout cards, chain label, armor labels,
//    "+3 ×2" floaters, CHAIN banner, Fuse flame flights, blast flash.
//  - "HUD Over" (above them): tutorial pointer hand and highlights, bot demo hand.
import { screenUi } from "@pk/ui/screenui";
import { config } from "../config";
import { LEVELS, type ShotKey } from "./levels";
import { ARMOR, CARD_H, CARD_W, CARD_Y, FIELD, H, MET_H, MET_W, MET_X, MET_Y, NUM_X, NUM_Y, W, cardX, type Game } from "./game";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

const CSS: Record<ShotKey, string> = { R: "#b3363f", B: "#3b82f6", Y: "#facc15", G: "#6b7280" };
const FONT = "Fredoka,Arial";
const HAND_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 134"><ellipse cx="56" cy="128" rx="26" ry="5" fill="rgba(0,0,0,.28)"/><rect x="41" y="110" width="36" height="16" rx="6" fill="#dfe6ee" stroke="#1f2937" stroke-width="4.5"/><path d="M40 62 V15 a10 10 0 0 1 20 0 V52 a8 8 0 0 1 16 0 V56 a8 8 0 0 1 15 4 V88 C91 106 79 118 61 118 H50 C38 118 30 111 24 101 L9 78 a8 8 0 0 1 13 -9 L40 88 Z" fill="#ffffff" stroke="#1f2937" stroke-width="4.5" stroke-linejoin="round"/><path d="M60 52 V66 M76 56 V68" stroke="#1f2937" stroke-width="3.5" stroke-linecap="round"/></svg>`;

export class Hud {
  private under: HTMLCanvasElement; private over: HTMLCanvasElement;
  private ux: CanvasRenderingContext2D; private ox: CanvasRenderingContext2D;
  private handImg = new Image();
  private shown = new Map<string, boolean>();
  private said = new Map<string, string>();
  private drag: { x0: number; y0: number } | null = null;
  private cssW = W; private cssH = H; private dpr = 1;

  constructor(private game: Game, private gameCanvas: HTMLCanvasElement) {
    const mk = (z: number) => { const c = document.createElement("canvas"); c.style.cssText = `position:fixed;left:0;top:0;pointer-events:none;z-index:${z}`; document.body.append(c); return c; };
    this.under = mk(5); this.over = mk(7);
    this.ux = this.under.getContext("2d")!; this.ox = this.over.getContext("2d")!;
    screenUi.register("HUD Under", this.under, { label: "HUD Under (canvas: meter, cards, floaters)" });
    screenUi.register("HUD Over", this.over, { label: "HUD Over (canvas: tutorial and bot hand)" });
    this.handImg.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(HAND_SVG);
    this.fit(); window.addEventListener("resize", () => this.fit());
    new ResizeObserver(() => this.fit()).observe(gameCanvas);
    this.input();
  }

  private fit() {
    const r = this.gameCanvas.getBoundingClientRect(); this.cssW = r.width || W; this.cssH = r.height || H; this.dpr = Math.min(2, devicePixelRatio || 1);
    for (const c of [this.under, this.over]) { c.style.left = r.left + "px"; c.style.top = r.top + "px"; c.style.width = this.cssW + "px"; c.style.height = this.cssH + "px"; c.width = Math.round(this.cssW * this.dpr); c.height = Math.round(this.cssH * this.dpr); }
  }
  private toLogical(e: PointerEvent): [number, number] { const r = this.gameCanvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; }

  // ---------- input (v0.6 pointer handlers)
  private input() {
    const g = this.game;
    window.addEventListener("pointerdown", (e) => {
      if (g.bot) return; const [x, y] = this.toLogical(e); if (x < 0 || x > W || y < 0 || y > H) return; const S = g.S;
      if (S.state !== "play") { if (S.t - S.endT > 0.8) { if (S.state === "win") g.LV = (g.LV + 1) % LEVELS.length; g.newGame(); } return; }
      if (y >= CARD_Y) { for (let i = 0; i < g.SHOTS.length; i++) if (x >= cardX(i) && x <= cardX(i) + CARD_W) g.pick(g.SHOTS[i].k); return; }
      if (y < FIELD && g.canAfford(S.sel) && g.settled()) { this.drag = { x0: x, y0: y }; S.aim = { yaw: 0, speed: config.speedStart }; }
    });
    window.addEventListener("pointermove", (e) => {
      if (!this.drag) return; const [x, y] = this.toLogical(e), d = this.drag;
      g.S.aim = { yaw: Math.max(-config.yawMax, Math.min(config.yawMax, (x - d.x0) * 0.0042)), speed: Math.max(config.speedMin, Math.min(config.speedMax, config.speedStart + (y - d.y0) * 0.075)) };
    });
    const up = () => { if (!this.drag) return; this.drag = null; const S = g.S; if (S.aim) { g.fire(S.aim.yaw, S.aim.speed); S.aim = null; } };
    window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  }

  // ---------- ui.json elements
  private show(id: string, on: boolean) { if (this.shown.get(id) === on) return; this.shown.set(id, on); screenUi.show(id, on); }
  private say(id: string, words: string) { if (this.said.get(id) === words) return; this.said.set(id, words); screenUi.setText(id, words); }

  /** after each frame: the ui.json words and visibility, then both canvases */
  draw(dt: number) {
    const g = this.game, S = g.S, L = LEVELS[g.LV];
    const left = g.goblins().filter((o) => o.alive).length;
    this.say("Goblins Text", `Goblins ${left}`); this.say("Level Text", `Lv ${g.LV + 1}`); this.say("Shots Text", `Shots ${S.shotsFired}`);
    this.say("Max Label", `max ${config.fuseCap}`);
    const tut = L.tut || [], tutOn = !g.bot && S.state === "play" && S.step < tut.length;
    // the card's height follows its lines (v0.6: words wrapped at W - 70 in 700 17px Fredoka): one or two lines
    const lines = tutOn ? this.lines(tut[S.step].t) : 0;
    this.show("Tutorial Card", tutOn && lines < 2); this.show("Tutorial Card Tall", tutOn && lines >= 2);
    if (tutOn) this.say(lines < 2 ? "Tutorial Text" : "Tutorial Text Tall", tut[S.step].t);
    this.show("Toast", !!S.toast); if (S.toast) this.say("Toast Text", S.toast.t);
    const hintOn = !(!g.bot && S.step < tut.length) && g.canAfford(S.sel) && g.settled() && S.state === "play" && !S.aim && !g.bot && S.shotsFired < 1;
    this.show("Aim Hint", hintOn);
    const endOn = S.state !== "play" && S.t - S.endT > 0.3;
    this.show("End Screen", endOn);
    if (endOn) {
      this.show("Win Title", S.state === "win"); this.show("Lose Title", S.state === "lose");
      if (S.state === "win") { const st = g.stars(); this.say("End Info", `${S.fuse} Fuse left · ${"★".repeat(st)}${"☆".repeat(3 - st)}`); this.show("End Chain", S.bestChain >= 3); this.say("End Chain", `Best chain: ${S.bestChain}`); }
      else { this.say("End Info", "Farm more Fuse before your finisher"); this.show("End Chain", false); }
      this.say("End Tap", S.state === "win" ? (g.LV < LEVELS.length - 1 ? "Tap for the next level" : "Tutorial done! Tap to replay") : "Tap to retry");
    }
    this.drawUnder(dt); this.drawOver();
  }

  private lines(t: string) { const x = this.ox; x.font = `700 17px ${FONT}`; const ls = [""]; for (const w of t.split(" ")) { const tr = (ls[ls.length - 1] + " " + w).trim(); if (x.measureText(tr).width > W - 70) ls.push(w); else ls[ls.length - 1] = tr; } return ls.length; }

  // ---------- canvas helpers (v0.6)
  private begin(x: CanvasRenderingContext2D) { x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); x.clearRect(0, 0, this.cssW, this.cssH); const s = this.cssW / W; x.scale(s, s); x.textBaseline = "middle"; x.textAlign = "center"; }
  private rr(x: CanvasRenderingContext2D, a: number, b: number, w: number, h: number, r: number) { x.beginPath(); x.roundRect(a, b, w, h, r); }
  private ball(hx: CanvasRenderingContext2D, x: number, y: number, c: ShotKey, r = 18) { const g = hx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.2, x, y, r); g.addColorStop(0, "#fff"); g.addColorStop(0.25, CSS[c]); g.addColorStop(1, "#00000055"); hx.fillStyle = CSS[c]; hx.beginPath(); hx.arc(x, y, r, 0, 7); hx.fill(); hx.fillStyle = g; hx.globalAlpha = 0.55; hx.beginPath(); hx.arc(x, y, r, 0, 7); hx.fill(); hx.globalAlpha = 1; }
  private flame(hx: CanvasRenderingContext2D, x: number, y: number, s: number, col = "#e58f3c") {
    hx.save(); hx.translate(x, y); hx.scale(s / 20, s / 20); hx.fillStyle = col; hx.beginPath(); hx.moveTo(0, -11); hx.bezierCurveTo(7, -3, 9, 2, 9, 5); hx.bezierCurveTo(9, 11, 4, 14, 0, 14); hx.bezierCurveTo(-4, 14, -9, 11, -9, 5); hx.bezierCurveTo(-9, 0, -4, -2, 0, -11); hx.fill();
    hx.fillStyle = "#f6d18a"; hx.beginPath(); hx.moveTo(0, 1); hx.bezierCurveTo(4, 5, 5, 7, 5, 9); hx.bezierCurveTo(5, 12, 2, 13, 0, 13); hx.bezierCurveTo(-2, 13, -5, 12, -5, 9); hx.bezierCurveTo(-5, 7, -3, 5, 0, 1); hx.fill(); hx.restore();
  }
  private lockIcon(hx: CanvasRenderingContext2D, x: number, y: number) { hx.strokeStyle = "#bcc6d6"; hx.lineWidth = 3; hx.beginPath(); hx.arc(x, y - 6, 6, Math.PI, 0); hx.stroke(); hx.fillStyle = "#bcc6d6"; this.rr(hx, x - 9, y - 6, 18, 14, 3); hx.fill(); }
  private handAt(hx: CanvasRenderingContext2D, x: number, y: number, p: number) { if (!this.handImg.complete) return; const w = 44, h = w * 1.34; hx.save(); hx.translate(x, y + 3 * p); hx.rotate(-0.18); hx.scale(1 - 0.1 * p, 1 - 0.1 * p); hx.drawImage(this.handImg, -w * 0.5, -h * 0.03, w, h); hx.restore(); }

  // ---------- "HUD Under"
  private drawUnder(dt: number) {
    const hx = this.ux, g = this.game, S = g.S, LV = g.LV; this.begin(hx);
    const cap = config.fuseCap;
    // lower panel (labels FUSE, max, LOADOUT and tap to load are ui.json elements)
    hx.fillStyle = "rgba(68,82,106,.9)"; this.rr(hx, 0, FIELD, W, H - FIELD, 0); hx.fill(); hx.fillStyle = "rgba(255,255,255,.13)"; hx.fillRect(0, FIELD, W, 1);
    hx.font = `700 14px ${FONT}`; hx.textAlign = "right";
    if (S.wasted) { hx.fillStyle = "#d98a80"; hx.fillText(`${S.wasted} wasted`, W - 72, FIELD + 17); }
    if (S.t - S.chainT <= config.chainWindow && S.chainN >= 2) { hx.textAlign = "left"; hx.fillStyle = "#e9b866"; hx.font = `700 15px ${FONT}`; hx.fillText(`CHAIN ${S.chainN} · ×${g.chainMult(S.chainN)}`, 62, FIELD + 17); }
    hx.textAlign = "left";
    this.flame(hx, 24, NUM_Y - 2, 30); hx.fillStyle = "#e8ecf2"; hx.font = `700 30px ${FONT}`; hx.fillText(String(S.fuse), 42, NUM_Y + 1);
    const segs = cap, sw = (MET_W - (segs - 1) * 3) / segs, cost = g.SH(S.sel).cost;
    for (let i = 0; i < segs; i++) {
      const x = MET_X + i * (sw + 3), on = i < S.fuse, spend = on && i >= S.fuse - cost && g.canAfford(S.sel);
      hx.fillStyle = on ? (spend ? "#f2c46a" : "#e58f3c") : "#ffffff1e"; this.rr(hx, x, MET_Y, sw, MET_H, 5); hx.fill();
      if (spend) { hx.strokeStyle = "#fff"; hx.lineWidth = 2; this.rr(hx, x + 1, MET_Y + 1, sw - 2, MET_H - 2, 4); hx.stroke(); }
    }
    if (S.fuse >= cap) { hx.globalAlpha = 0.5 + 0.5 * Math.sin(S.t * 8); hx.strokeStyle = "#d98a80"; hx.lineWidth = 3; this.rr(hx, MET_X - 3, MET_Y - 3, MET_W + 6, MET_H + 6, 8); hx.stroke(); hx.globalAlpha = 1; }
    // loadout cards
    hx.textAlign = "center";
    const fresh = LV > 0 ? new Set(LEVELS[LV].unlock.filter((k) => !LEVELS[LV - 1].unlock.includes(k))) : new Set(LEVELS[0].unlock);
    g.SHOTS.forEach((s, i) => {
      const x = cardX(i), y = CARD_Y, un = g.unlocked(s.k), ok = g.canAfford(s.k), sel = S.sel === s.k && ok; let shake = 0;
      if ((S.cardFx[s.k] ?? 0) > 0) { S.cardFx[s.k]! -= dt; shake = Math.sin(S.t * 60) * 4; }
      hx.save(); hx.translate(shake, sel ? -4 : 0);
      if (!un) {
        hx.fillStyle = "#ffffff0e"; this.rr(hx, x, y, CARD_W, CARD_H, 16); hx.fill(); hx.strokeStyle = "#ffffff30"; hx.lineWidth = 2; this.rr(hx, x, y, CARD_W, CARD_H, 16); hx.stroke();
        this.lockIcon(hx, x + CARD_W / 2, y + 40); hx.fillStyle = "#9aa5b6"; hx.font = `700 15px ${FONT}`; hx.fillText(s.name, x + CARD_W / 2, y + 76); hx.font = `600 13px ${FONT}`; hx.fillText("locked", x + CARD_W / 2, y + CARD_H - 26); hx.restore(); return;
      }
      hx.globalAlpha = ok ? 1 : 0.4;
      hx.fillStyle = sel ? "#e9b8661f" : "#ffffff14"; this.rr(hx, x, y, CARD_W, CARD_H, 16); hx.fill();
      hx.strokeStyle = sel ? "#e9b866" : "#ffffff3a"; hx.lineWidth = sel ? 3.5 : 2; this.rr(hx, x, y, CARD_W, CARD_H, 16); hx.stroke();
      this.ball(hx, x + CARD_W / 2, y + 36, s.k, s.k === "B" ? 22 : 18);
      if (s.k === "Y") { this.ball(hx, x + CARD_W / 2 - 20, y + 42, "Y", 9); this.ball(hx, x + CARD_W / 2 + 20, y + 42, "Y", 9); }
      hx.fillStyle = "#e8ecf2"; hx.font = `700 15px ${FONT}`; hx.fillText(s.name, x + CARD_W / 2, y + 76);
      const py = y + CARD_H - 26; hx.fillStyle = ok ? "#2a344c99" : "#2a344c66"; this.rr(hx, x + 12, py - 13, CARD_W - 24, 26, 13); hx.fill();
      this.flame(hx, x + CARD_W / 2 - 10, py - 1, 16); hx.fillStyle = ok ? "#f0c27a" : "#d98a80"; hx.font = `700 17px ${FONT}`; hx.fillText(String(s.cost), x + CARD_W / 2 + 9, py + 1);
      hx.globalAlpha = 1;
      if (fresh.has(s.k) && S.shotsFired < 2) { hx.fillStyle = "#d9534f"; this.rr(hx, x + CARD_W - 40, y - 8, 44, 20, 10); hx.fill(); hx.fillStyle = "#fff"; hx.font = `700 12px ${FONT}`; hx.fillText("NEW", x + CARD_W - 18, y + 2); }
      hx.restore();
    });
    S.fuseFx = S.fuseFx.filter((f) => { f.t += dt; const k = Math.min(1, f.t / 0.55), x1 = NUM_X - 14, y1 = NUM_Y; const x = f.x + (x1 - f.x) * k, y = f.y + (y1 - f.y) * k - Math.sin(Math.PI * k) * 50; this.flame(hx, x, y, 14 + 8 * (1 - k)); return f.t < 0.55; });
    // armor labels above bunkers and vaults
    hx.textAlign = "center";
    for (const o of g.goblins()) if (o.armor && o.alive) {
      const [x, y] = g.project(new Vector3(o.b.position.x, o.b.position.y + 1.6, o.b.position.z));
      const need = ARMOR[o.armor].need, c = need === "Bomb" ? "#e0574f" : "#5b8def"; hx.font = `700 13px ${FONT}`; const tw = hx.measureText(need).width + 14;
      hx.fillStyle = "rgba(66,80,104,.84)"; this.rr(hx, x - tw / 2, y - 11, tw, 22, 11); hx.fill(); hx.fillStyle = c; hx.beginPath(); hx.arc(x - tw / 2 + 9, y, 5, 0, 7); hx.fill(); hx.fillStyle = "#fff"; hx.fillText(need, x + 4, y + 1);
    }
    // floaters
    for (const f of g.floaters) { f.t += dt; const [x, y] = g.project(f.pos); hx.globalAlpha = Math.max(0, 1 - f.t / 1.1); hx.font = `700 26px ${FONT}`; hx.lineWidth = 6; hx.strokeStyle = "#7c2d12"; hx.fillStyle = f.col; hx.strokeText(f.txt, x, y - f.t * 40); hx.fillText(f.txt, x, y - f.t * 40); hx.globalAlpha = 1; }
    for (let i = g.floaters.length - 1; i >= 0; i--) if (g.floaters[i].t > 1.1) g.floaters.splice(i, 1);
    // chain banner
    if (S.chainFx) {
      S.chainFx.t += dt; const f = S.chainFx, k = Math.min(1, f.t / 0.2), a = 1 - Math.max(0, (f.t - 0.9) / 0.4);
      if (a <= 0) S.chainFx = null;
      else {
        hx.save(); hx.globalAlpha = a; hx.translate(W / 2, FIELD - 120); hx.scale(0.6 + 0.4 * k + 0.1 * Math.sin(f.t * 12) * (1 - k), 0.6 + 0.4 * k); hx.font = `700 44px ${FONT}`; hx.lineWidth = 9; hx.strokeStyle = "#7c2d12"; hx.fillStyle = f.m === 3 ? "#ff7a1a" : "#ffd23f";
        hx.strokeText(`CHAIN ×${f.m}!`, 0, 0); hx.fillText(`CHAIN ×${f.m}!`, 0, 0); hx.restore();
      }
    }
    const V = g.V; if (V.flash > 0) { V.flash = Math.max(0, V.flash - dt * 2); hx.fillStyle = `rgba(255,240,200,${V.flash * 0.5})`; hx.fillRect(0, 0, W, H); }
  }

  // ---------- "HUD Over": tutorial pointer (the card itself is ui.json) and the bot hand
  private drawOver() {
    const hx = this.ox, g = this.game, S = g.S; this.begin(hx);
    const tut = LEVELS[g.LV].tut || [];
    if (!g.bot && S.state === "play" && S.step < tut.length && !S.aim) {
      const st = tut[S.step], ph = (S.t % 1.6) / 1.6; let x = 0, y = 0, p = 0, ok = true;
      if (st.p === "aim") {
        if (!g.settled()) ok = false;
        else { const k = Math.min(1, Math.max(0, (ph - 0.2) / 0.6)); x = W / 2; y = 300 + k * 90; p = ph > 0.15 && ph < 0.85 ? 1 : 0;
          if (p) { hx.strokeStyle = "#ffffffaa"; hx.lineWidth = 4; hx.setLineDash([6, 8]); hx.beginPath(); hx.moveTo(W / 2, 300); hx.lineTo(x, y); hx.stroke(); hx.setLineDash([]); } }
      } else if (st.p === "meter") { x = MET_X + MET_W - 20; y = MET_Y + 10; p = ph < 0.3 ? 1 : 0; hx.strokeStyle = "#e9b866"; hx.lineWidth = 3; this.rr(hx, MET_X - 4, MET_Y - 4, MET_W + 8, MET_H + 8, 9); hx.stroke(); }
      else if (typeof st.p === "string" && st.p.startsWith("card:")) {
        const i = g.SHOTS.findIndex((s) => s.k === (st.p as string).slice(5)); x = cardX(i) + CARD_W / 2 + 4; y = CARD_Y + CARD_H * 0.45; p = ph < 0.3 ? 1 : 0;
        hx.strokeStyle = "#e9b866"; hx.lineWidth = 3; hx.globalAlpha = 0.5 + 0.5 * Math.sin(S.t * 6); this.rr(hx, cardX(i) - 4, CARD_Y - 4, CARD_W + 8, CARD_H + 8, 19); hx.stroke(); hx.globalAlpha = 1;
      } else if (Array.isArray(st.p)) {
        [x, y] = g.project(new Vector3(st.p[0], st.p[1], st.p[2]));
        hx.strokeStyle = "#f2c46a"; hx.lineWidth = 3; hx.globalAlpha = 0.6 + 0.4 * Math.sin(S.t * 6); hx.beginPath(); hx.arc(x, y, 24 + 6 * Math.sin(S.t * 4), 0, 7); hx.stroke(); hx.globalAlpha = 1; y += 18; p = ph < 0.3 ? 1 : 0;
      } else ok = false;
      if (ok) this.handAt(hx, x, y, p);
    }
    const h = g.HAND;
    if (g.bot && S.state === "play") {
      const p = h.press > 0 ? 1 : 0;
      if (h.ripple !== undefined) { const r = h.ripple / 0.5; hx.strokeStyle = `rgba(255,255,255,${1 - r})`; hx.lineWidth = 4; hx.beginPath(); hx.arc(h.x, h.y, 8 + r * 26, 0, 7); hx.stroke(); }
      this.handAt(hx, h.x, h.y, p);
    }
  }
}
