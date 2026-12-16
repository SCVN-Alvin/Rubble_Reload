// ui-to-canvas.mjs — a playable's screen UI made in its own code (HTML and CSS: an earlier playable's HUD, its end card)
// read off the running game and written as the editor's Canvas data, assets/ui.json (kit/src/ui/screenui.ts), so the
// director edits it in the Canvas: its pictures, words, places and animations (Tyler, 2026-12-01: "chuyển tất cả UI của
// playable trước đó về canvas UI"). The game is opened headless upright and sideways; each root (an element the code
// registered with screenUi.register, or one named by a CSS selector) is walked:
//   an <img>                      → an image (a button when it takes a press: cursor pointer), its box kept (Preserve Aspect)
//   an element with only words    → a text: size, colour, weight, its outline or shadow from its text-shadow
//   an element holding others     → a panel (its colour, corners; a picture covering it all is its picture), what it holds
//                                   its elements (`parent`), each anchored at its middle in the panel's box
// A root's place: anchored to the screen's nearest corner, edge or middle (thirds), its pivot the same point, so it keeps
// its margin there on every phone (as the code's left / right / top / bottom did); a place per orientation when the code
// laid it out apart sideways. Its CSS animations: a scale pulse → `loop: pulse`, a pop or fade in → `in`, a move by
// keyframes (left / top / translate) → `loop: keys`; anything else is said and left out. What the code drew rather than
// showed as a picture (the Raft Hero test, 2026-12-02: its pills, sparks and icons came out as empty panels) is made a
// picture of assets/ui (`--pictures`, see-through WebP at 2 px per CSS px, one file per look): an inline SVG → an image;
// a box drawn by CSS (a border, a gradient, a ::before / ::after shape) → its plate, a Sliced picture (the corners kept,
// the middle stretched) under what it holds, a button when it takes a press; a <br> in words → the Canvas's <br>.
// Nothing is changed in the code:
// the AI then removes the HTML the code made and drives the new elements by id (screenUi.show / setCount / onPress), as
// the screen-ui skill's "Moving an earlier playable's UI into the Canvas" says.
// usage: node kit/capture/ui-to-canvas.mjs <game url> [--out assets/ui.canvas.json] [--ids hud.logo,hud.money]
//          [--root "End Card=#end"] [--name hud.logo=Logo] [--inactive "End Card"] [--eval "<js before reading>"]
//          [--portrait 390x844] [--landscape 844x390] [--pictures assets/ui] (none: `--pictures ""`)
// prints a JSON report: the ids written, each one's kind, and what was not carried over (`left`)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { openPage } from "./page.mjs";

const argv = process.argv.slice(2), url = argv.find((a) => !a.startsWith("--") && /^https?:/.test(a));
const many = (k) => { const out = []; argv.forEach((a, i) => { if (a === k && argv[i + 1]) out.push(argv[i + 1]); }); return out; };
const one = (k, d) => many(k)[0] ?? d;
if (!url) { console.error("usage: node kit/capture/ui-to-canvas.mjs <game url> [--out file] [--ids a,b] [--root 'Name=#sel'] [--name id=Name] [--inactive Name] [--eval js]"); process.exit(2); }
const OUT = one("--out", "assets/ui.canvas.json");
const IDS = one("--ids", "").split(",").map((s) => s.trim()).filter(Boolean);
const ROOTS = many("--root").map((r) => { const i = r.indexOf("="); return { name: r.slice(0, i), sel: r.slice(i + 1) }; });
const NAMES = Object.fromEntries(many("--name").map((r) => { const i = r.indexOf("="); return [r.slice(0, i), r.slice(i + 1)]; }));
const INACTIVE = new Set(many("--inactive"));
const EVAL = many("--eval");
const size = (s, d) => { const m = /^(\d+)x(\d+)$/.exec(s ?? ""); return m ? [Number(m[1]), Number(m[2])] : d; };
const PORT = size(one("--portrait"), [390, 844]), LAND = size(one("--landscape"), [844, 390]);
const PICS = one("--pictures", "assets/ui"), PIC_PX = 2; // (a picture's pixels per CSS px)
const round = (v, k = 1) => Math.round(v / k) * k;
const r1 = (v) => Math.round(v * 10) / 10, r3 = (v) => Math.round(v * 1000) / 1000;

// ---- the page side: the roots' trees as measured now (CSS px), their pictures by assets/ui name, their animations' keyframes
const SNAP = `(async (IDS, ROOTS) => {
  // (the module the game loaded, by the very URL it loaded it as: the @pk alias can give it another than /kit/src/…, and a
  // second copy of it would have no elements)
  const loaded = (tail) => performance.getEntriesByType("resource").map((x) => x.name).find((n) => n.split("?")[0].endsWith(tail));
  // (the test handle carries it since 2026-12-01; an older kit's: the module by the URL the page loaded it as)
  const su = window.pk?.screenUi ? { screenUi: window.pk.screenUi, unitPx: window.pk.unitPx } : await import(loaded("/ui/screenui.ts") ?? "/kit/src/ui/screenui.ts");
  const M = await import(loaded("/assets.manifest.ts") ?? "/src/assets.manifest.ts").catch(() => ({}));
  const urls = M.uiUrls ?? {}, byUrl = new Map(Object.entries(urls).map(([n, u]) => [new URL(u, location.href).href, n]));
  const pic = (src) => byUrl.get(new URL(src, location.href).href) ?? null;
  const frames = (name) => { for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules; } catch { continue; } for (const r of rules) if (r.type === 7 && r.name === name) return [...r.cssRules].map((k) => ({ at: k.keyText, style: Object.fromEntries([...k.style].map((p) => [p, k.style.getPropertyValue(p)])) })); } return null; };
  const shown = (e) => { const cs = getComputedStyle(e); return cs.display !== "none" && cs.visibility !== "hidden"; };
  let capN = 0;
  // drawn by CSS, not a picture: a border, a gradient or an SVG backdrop, a ::before / ::after shape
  const pseudo = (e, w) => { const p = getComputedStyle(e, w); return p.content !== "none" && p.content !== "normal" && p.display !== "none" && (parseFloat(p.width) > 0 || parseFloat(p.height) > 0 || p.backgroundColor !== "rgba(0, 0, 0, 0)" || p.backgroundImage !== "none" || parseFloat(p.borderTopWidth) > 0); };
  const drawnBy = (e, cs) => ["Top", "Right", "Bottom", "Left"].some((k) => parseFloat(cs["border" + k + "Width"]) > 0)
    || (cs.backgroundImage !== "none" && (!cs.backgroundImage.startsWith("url(") || cs.backgroundImage.startsWith('url("data:image/svg')))
    || pseudo(e, "::before") || pseudo(e, "::after");
  const walk = (e) => {
    const svg = e.tagName.toLowerCase() === "svg";
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e), kids = svg ? [] : [...e.children].filter((c) => c.tagName !== "STYLE" && c.tagName !== "SCRIPT" && c.tagName !== "BR" && shown(c));
    // its words, a <br> between them kept as the Canvas's <br>
    // (no regular expressions here: this page script is a template literal, which drops their backslashes)
    const ws = (t) => t.split(String.fromCharCode(10)).join(" ").split(String.fromCharCode(9)).join(" ").split(" ").filter(Boolean).join(" ");
    let own = svg ? "" : [...e.childNodes].map((n) => (n.nodeType === 3 ? ws(n.textContent) : n.nodeName === "BR" ? "<br>" : "")).filter(Boolean).join(" ").split(" <br> ").join("<br>").split("<br> ").join("<br>").split(" <br>").join("<br>");
    while (own.startsWith("<br>")) own = own.slice(4);
    while (own.endsWith("<br>")) own = own.slice(0, -4);
    const loose = e.tagName === "IMG" && !pic(e.src);
    const drawn = !svg && e.tagName !== "IMG" && drawnBy(e, cs);
    const cap = svg || drawn || loose ? capN++ : null;
    // its own words' box where it holds other elements too (a title over its swoosh): those words are a text of their own
    let textRect = null;
    if (own && kids.length) {
      const rg = document.createRange(); let l = 1e9, t = 1e9, rr = -1e9, b = -1e9;
      for (const n of e.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { rg.selectNodeContents(n); const q = rg.getBoundingClientRect(); l = Math.min(l, q.left); t = Math.min(t, q.top); rr = Math.max(rr, q.right); b = Math.max(b, q.bottom); }
      if (rr > l) textRect = [l, t, rr - l, b - t];
    }
    if (cap !== null) e.dataset.pkCap = String(cap);
    const names = cs.animationName.split(",").map((s) => s.trim()).filter((s) => s && s !== "none");
    const list = (v) => v.split(",").map((s) => s.trim());
    // a picture's drawn rectangle: object-fit contain draws it smaller than its box, centred (its box is \`box\`)
    let rect = [r.left, r.top, r.width, r.height];
    if (e.tagName === "IMG" && cs.objectFit === "contain" && e.naturalWidth && e.naturalHeight) {
      const ar = e.naturalWidth / e.naturalHeight, w = Math.min(r.width, r.height * ar), h = w / ar;
      rect = [r.left + (r.width - w) / 2, r.top + (r.height - h) / 2, w, h];
    }
    return { tag: e.tagName.toLowerCase(), cls: e.className && typeof e.className === "string" ? e.className : "", id: e.id || "", svg: svg || loose, drawn, cap, textRect, border: Math.max(...["Top", "Right", "Bottom", "Left"].map((k) => parseFloat(cs["border" + k + "Width"]) || 0)),
      rect, box: [r.left, r.top, r.width, r.height], press: cs.cursor === "pointer" && (!e.parentElement || getComputedStyle(e.parentElement).cursor !== "pointer"), img: e.tagName === "IMG" ? pic(e.src) : null, src: e.tagName === "IMG" ? e.src.slice(-60) : null, text: own || null,
      style: { fontSize: parseFloat(cs.fontSize), letterSpacing: parseFloat(cs.letterSpacing) || 0, fontWeight: cs.fontWeight, fontFamily: cs.fontFamily, color: cs.color, textShadow: cs.textShadow, stroke: cs.webkitTextStrokeWidth, strokeColor: cs.webkitTextStrokeColor,
        bg: cs.backgroundColor, bgImage: cs.backgroundImage, radius: (cs.borderTopLeftRadius.endsWith("%") ? (parseFloat(cs.borderTopLeftRadius) / 100) * r.width : parseFloat(cs.borderTopLeftRadius)) || 0, cursor: cs.cursor, objectFit: cs.objectFit, filter: cs.filter, boxShadow: cs.boxShadow, opacity: cs.opacity, mask: cs.webkitMaskImage || cs.maskImage || "none", transform: cs.transform },
      anims: names.map((n, i) => ({ name: n, dur: parseFloat(list(cs.animationDuration)[i] ?? list(cs.animationDuration)[0]), delay: parseFloat(list(cs.animationDelay)[i] ?? "0") || 0, count: list(cs.animationIterationCount)[i] ?? list(cs.animationIterationCount)[0], frames: frames(n) })),
      kids: kids.map(walk) };
  };
  // measured at rest: each loop at its first frame, each entrance finished (a pulse caught mid-way read 5 % too big)
  for (const a of document.getAnimations()) { try { const t = a.effect?.getComputedTiming?.(); if (t && t.iterations === Infinity) { a.pause(); a.currentTime = 0; } else a.finish(); } catch { /* one that cannot */ } }
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const roots = [];
  for (const [id, reg] of su.screenUi.regs) if ((!IDS.length || IDS.includes(id)) && !reg.made && reg.el.isConnected && shown(reg.el)) roots.push({ key: id, label: reg.label, tree: walk(reg.el) });
  for (const r of ROOTS) { const e = document.querySelector(r.sel); if (e && shown(e)) roots.push({ key: r.name, label: r.name, tree: walk(e) }); }
  const out = { roots, unit: su.unitPx(), W: innerWidth, H: innerHeight };
  for (const a of document.getAnimations()) { try { a.play(); } catch { /* finished */ } }
  return out;
})`;

const p = await openPage({ size: PORT, dpr: 1 });
/** each drawn element alone (everything else hidden, its own shadow and filter off: they are the Shadow component's),
 * its loops at their first frame; its bytes by its mark */
const shots = new Map();
async function takePictures(R) {
  const caps = []; const find = (n) => { if (n.cap !== null && n.cap !== undefined) caps.push(n); for (const k of n.kids) find(k); };
  for (const r of R.roots) find(r.tree);
  for (const n of caps) {
    const sel = `[data-pk-cap="${n.cap}"]`;
    const iso = `html, body { background: transparent !important } * { visibility: hidden !important }
      ${sel}${n.svg ? `, ${sel} *` : ""} { visibility: visible !important }
      ${sel} { box-shadow: none !important; filter: none !important${n.svg ? "" : "; color: transparent !important; -webkit-text-stroke-color: transparent !important; text-shadow: none !important"} }`;
    const box = await p.eval(`(() => {
      for (const a of document.getAnimations()) { try { const t = a.effect?.getComputedTiming?.(); if (t && t.iterations === Infinity) { a.pause(); a.currentTime = 0; } else a.finish(); } catch { /* one that cannot */ } }
      const s = document.createElement("style"); s.id = "pk-cap-iso"; s.textContent = ${JSON.stringify(iso)}; document.head.append(s);
      const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null;
      const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
    if (box && box[2] >= 2 && box[3] >= 2) { await new Promise((r) => setTimeout(r, 120)); shots.set(n.cap, await p.shotClip(box.map((v, i) => (i < 2 ? Math.floor(v) : Math.ceil(v))), { scale: PIC_PX })); }
    await p.eval(`(() => { document.getElementById("pk-cap-iso")?.remove(); for (const a of document.getAnimations()) { try { a.play(); } catch { /* finished */ } } })()`);
  }
}
const read = async (w, h) => {
  await p.resize(w, h); await new Promise((r) => setTimeout(r, 900));
  return p.eval(`${SNAP}(${JSON.stringify(IDS)}, ${JSON.stringify(ROOTS)})`);
};
let up, side;
try {
  await p.nav(url); await p.waitFor("!!window.pk && pk.frames() > 10", 120000); await new Promise((r) => setTimeout(r, 1200));
  for (const js of EVAL) await p.eval(`(async () => { ${js} })()`);
  await new Promise((r) => setTimeout(r, 1500)); // (entrance animations finished)
  up = await read(...PORT);
  if (PICS) await takePictures(up);
  side = await read(...LAND);
} finally { await p.close(); }

// ---- the Canvas data from the two readings
const left = [], out = {}, report = [];
const said = (id, what) => left.push(`${id}: ${what}`);
// the pictures written (one per look: the same bytes, the same file), by their content's hash
const written = new Map(), pictures = [];
const slug = (s) => s.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "Picture";
/** the picture of a drawn element, written once: its name in assets/ui */
function picFor(n, id) {
  const bytes = shots.get(n.cap); if (!bytes) return null;
  const h = crypto.createHash("sha1").update(bytes).digest("hex");
  if (written.has(h)) return written.get(h);
  fs.mkdirSync(PICS, { recursive: true });
  let name = `UI_${slug(id)}`; for (let i = 2; fs.existsSync(path.join(PICS, `${name}.webp`)) || [...written.values()].includes(name); i++) name = `UI_${slug(id)}_${i}`;
  fs.writeFileSync(path.join(PICS, `${name}.webp`), bytes); written.set(h, name); pictures.push(`${PICS}/${name}.webp`);
  return name;
}
/** a drawn plate as a Sliced picture: its corners (its radius or border, the larger) kept, the middle stretched */
function plate(n, u) {
  const [, , w, h] = n.rect, k = (n.style.radius || 0) > n.border ? n.style.radius : n.border;
  const s = Math.max(1, Math.min(Math.ceil((k + 1) * PIC_PX), Math.floor((Math.min(w, h) * PIC_PX) / 2) - 1));
  return { slice: [s, s, s, s], sliceScale: r3(1 / (PIC_PX * u)) };
}
const nameOf = (key, label) => NAMES[key] ?? (label && label !== key ? label : key);
const css = (c) => c;
const transparent = (c) => !c || c === "transparent" || /rgba\([^)]*,\s*0\)$/.test(c);
/** a text's look from its CSS: outline (eight 0-blur shadows round it, or a stroke), a drop shadow, its weight */
function letters(st, u, id) {
  const m = { size: r1(st.fontSize / u) };
  if (Number(st.fontWeight) < 600) m.bold = false;
  if (st.letterSpacing) m.charSpacing = r1((st.letterSpacing / st.fontSize) * 100); // (TextMeshPro's Character Spacing: hundredths of the letters' height)
  m.color = css(st.color); // (the caller puts it on the entry: a text's colour is the entry's `color`, not its make's)
  const fam = st.fontFamily.split(",")[0].trim().replace(/^["']|["']$/g, "");
  if (!/^(arial rounded mt bold|system-ui|-apple-system|sans-serif)$/i.test(fam)) { m.font = fam; said(id, `font ${fam}: kept by name (a font of the phone; where it has none, the kit's heavy sans-serif): put its file in assets/fonts for the same letters everywhere`); }
  const sh = st.textShadow && st.textShadow !== "none" ? st.textShadow.split(/,(?![^(]*\))/).map((s) => s.trim()) : [];
  const parsed = sh.map((s) => { const col = /(rgba?\([^)]*\)|#[0-9a-f]+)/i.exec(s)?.[1] ?? "#000", nums = s.replace(col, "").trim().split(/\s+/).map(parseFloat); return { col, x: nums[0] || 0, y: nums[1] || 0, blur: nums[2] || 0 }; });
  const ring = parsed.filter((q) => q.blur === 0 && (q.x !== 0 || q.y !== 0));
  if (parseFloat(st.stroke) > 0) { m.outline = st.strokeColor; m.outlineWidth = r3(parseFloat(st.stroke) / st.fontSize); }
  else if (ring.length >= 4) { m.outline = ring[0].col; m.outlineWidth = r3(Math.max(...ring.map((q) => Math.hypot(q.x, q.y))) / st.fontSize); }
  else m.outlineWidth = 0;
  const drop = parsed.filter((q) => !ring.includes(q) || ring.length < 4).find((q) => q.y > 0 && Math.abs(q.x) <= q.y);
  if (drop && ring.length < 4) { m.shadow = drop.col; m.shadowOffset = [r3(drop.x / st.fontSize), r3(drop.y / st.fontSize)]; if (drop.blur) m.shadowSoftness = r3(drop.blur / st.fontSize); }
  // a shadow with no offset and a blur round the letters: TextMeshPro's Glow
  const glow = parsed.find((q) => q.x === 0 && q.y === 0 && q.blur > 0);
  if (glow) { m.glow = glow.col; m.glowSize = r3(glow.blur / st.fontSize); }
  // no drop shadow in the page: none on the canvas either (screenui's default would add one); a drop shadow found above is
  // kept, glow or not (the final review since 0.5.36: every drop shadow was wiped, a glow-only text got the default)
  if (!m.shadow) m.shadow = "rgba(0,0,0,0)";
  return m;
}
const parsedShadows = (t) => (t && t !== "none" ? t.split(/,(?![^(]*\))/).length : 0);
const at0 = (k) => (k === "from" ? 0 : k === "to" ? 1 : parseFloat(k) / 100);
/** the CSS animations an element runs, as the Canvas's: in (pop, fade), a pulse, a move by keyframes */
function anims(n, u, parentW, parentH, id) {
  const a = {};
  for (const x of n.anims) {
    const f = (x.frames ?? []).flatMap((k) => k.at.split(",").map((at) => ({ ...k, at: at.trim() }))).sort((a, b) => at0(a.at) - at0(b.at)), inf = x.count === "infinite", at = (k) => (k === "from" ? 0 : k === "to" ? 1 : parseFloat(k) / 100);
    const scales = f.map((k) => { const t = k.style.transform ?? ""; const m = /scale\(([\d.]+)\)/.exec(t); return m ? Number(m[1]) : null; });
    const lefts = f.map((k) => (k.style.left ?? "").endsWith("%") ? parseFloat(k.style.left) : null), tops = f.map((k) => (k.style.top ?? "").endsWith("%") ? parseFloat(k.style.top) : null);
    const ops = f.map((k) => (k.style.opacity === undefined ? null : Number(k.style.opacity)));
    if (!f.length) { said(id, `animation ${x.name}: its keyframes not found (left out)`); continue; }
    if (inf && scales.every((s) => s !== null) && Math.min(...scales) === 1) { a.loop = { kind: "pulse", amount: r3(Math.max(...scales) - 1), period: x.dur }; continue; }
    if (!inf && scales[0] === 0 && scales.at(-1) === 1) { a.in = { kind: "pop", time: x.dur, ...(x.delay ? { delay: x.delay } : {}) }; continue; }
    if (!inf && ops[0] === 0 && ops.at(-1) === 1) { a.in = { kind: "fade", time: x.dur, ...(x.delay ? { delay: x.delay } : {}) }; continue; }
    if (inf && (lefts.some((v) => v !== null) || tops.some((v) => v !== null))) {
      const l0 = lefts.find((v) => v !== null) ?? 0, t0 = tops.find((v) => v !== null) ?? 0;
      a.loop = { kind: "keys", period: x.dur, keys: f.map((k, i) => ({ t: r3(at(k.at) * x.dur), ...(lefts[i] !== null ? { x: r1(((lefts[i] - l0) / 100) * parentW / u) } : {}), ...(tops[i] !== null ? { y: r1(((tops[i] - t0) / 100) * parentH / u) } : {}) })) };
      continue;
    }
    said(id, `animation ${x.name} (${f.map((k) => k.at).join(" ")}): not one the Canvas plays as it is (left out; its Loop › Keyframes can make it)`);
  }
  return Object.keys(a).length ? a : null;
}
/** one element and what it holds; `par` its panel (null: a root) */
function convert(n, u, id, par) {
  const st = n.style, [x, y, w, h] = n.rect, e = {};
  const press = !!n.press; // (where a press starts: its cursor a pointer, its panel's not)
  // a CSS drop-shadow (or a box-shadow) is Unity's Shadow component; the first one taken, any other said
  const dsm = /drop-shadow\((rgba?\([^)]*\)|#[0-9a-f]+)\s+(-?[\d.]+)px\s+(-?[\d.]+)px(?:\s+([\d.]+)px)?\)/i.exec(st.filter ?? "");
  const bsm = !dsm && st.boxShadow && st.boxShadow !== "none" ? /(rgba?\([^)]*\)|#[0-9a-f]+)\s+(-?[\d.]+)px\s+(-?[\d.]+)px(?:\s+([\d.]+)px)?/i.exec(st.boxShadow) : null;
  const shm = dsm ?? bsm, extraShadow = { color: "", distance: [0, 0], softness: 0 };
  if (shm) { extraShadow.color = shm[1]; extraShadow.distance = [r1(Number(shm[2]) / u), r1(Number(shm[3]) / u)]; extraShadow.softness = r1(Number(shm[4] ?? 0) / u); }
  const restFilter = (st.filter ?? "none").replace(dsm?.[0] ?? "\u0000", "").trim();
  if (restFilter && restFilter !== "none" && (!dsm || (st.filter.match(/drop-shadow/g) ?? []).length > 1 || /blur|brightness|contrast|saturate|hue|grayscale|sepia|invert/.test(restFilter))) said(id, `CSS filter ${st.filter.slice(0, 60)}: ${dsm ? "its first drop-shadow kept as the Shadow, the rest left out" : "left out (a picture with it baked in, or none)"}`);
  if (bsm) said(id, `box-shadow kept as the Shadow component (it follows the picture's shape, not its box)`);
  if (st.mask && st.mask !== "none") said(id, `CSS mask (a picture tinted through it: left out, the picture itself is used if it is one)`);
  // an inline SVG: a picture of it
  const svgPic = n.svg ? picFor(n, id) : null;
  if (n.svg && !svgPic) { said(id, "an inline SVG that could not be made a picture (left out)"); return null; }
  if (svgPic) {
    e.make = { kind: press ? "button" : "image", image: svgPic, size: r1(w / u), ...(press ? { text: "" } : { rect: [r1(w / u), r1(h / u)], aspect: true }) };
  } else if (n.drawn && !n.kids.length && n.text && picFor(n, id)) {
    // words on a box drawn by CSS: a button (it takes a press) on its plate, else the plate with the words in it
    const pic = picFor(n, id), L = letters(st, u, id), sl = plate(n, u);
    if (press) {
      e.color = L.color; L.color = undefined;
      e.make = { kind: "button", image: pic, ...sl, box: [r1(w / u), r1(h / u)], text: n.text, textSize: L.size };
      for (const k of ["outline", "outlineWidth", "shadow", "shadowOffset", "shadowSoftness", "bold", "font", "charSpacing", "glow", "glowSize"]) if (L[k] !== undefined) e.make[k] = L[k];
    } else {
      e.make = { kind: "panel", box: [r1(w / u), r1(h / u)], fill: "rgba(0,0,0,0)", radius: 0, image: pic, ...sl };
      e._kids = [{ ...n, id: "", cls: "", svg: false, drawn: false, cap: null, press: false, anims: [], kids: [], style: { ...st, bg: "rgba(0, 0, 0, 0)", bgImage: "none", boxShadow: "none", filter: "none", radius: 0 } }];
    }
  } else if (n.img || (!n.kids.length && st.mask !== "none" && st.bgImage === "none" && !n.text)) {
    if (!n.img) { said(id, "a masked box with no picture of assets/ui (left out)"); return null; }
    e.make = { kind: press ? "button" : "image", image: n.img, size: r1(w / u), ...(press ? { text: "" } : { rect: [r1(w / u), r1(h / u)], aspect: st.objectFit === "contain" || undefined }) };
    if (press) e.make.rect = undefined;
  } else if (!n.kids.length && n.text) {
    const L = letters(st, u, id); e.color = L.color; L.color = undefined;
    e.make = { kind: "text", text: n.text, ...L };
    if (parsedShadows(st.textShadow) > 2) said(id, `text-shadow with ${parsedShadows(st.textShadow)} shadows: its drop shadow and its glow kept, the rest left out`);
  } else {
    // a panel: a picture covering it all is its own picture
    const cover = n.kids.find((k) => k.img && Math.abs(k.box[0] - x) < 2 && Math.abs(k.box[1] - y) < 2 && Math.abs(k.box[2] - w) < 2 && Math.abs(k.box[3] - h) < 2);
    const rest = n.kids.filter((k) => k !== cover), lbl = rest.length === 1 && !rest[0].kids.length && rest[0].text ? rest[0] : null;
    e.make = cover && lbl ? { kind: "button", image: cover.img, size: r1(cover.rect[2] / u) } // (a picture with its label on it: a CTA; its size the picture's as drawn)
      : { kind: "panel", box: [r1(w / u), r1(h / u)], fill: transparent(st.bg) ? "rgba(0,0,0,0)" : st.bg, radius: r1(st.radius / u), ...(cover ? { image: cover.img } : {}) };
    if (press && e.make.kind === "panel") said(id, "takes a press as a whole (the code's: screenUi.regs.get(id).el, or a rule on a button over it)");
    const drawnPic = e.make.kind === "panel" && !cover && n.drawn ? picFor(n, id) : null;
    if (drawnPic) Object.assign(e.make, { fill: "rgba(0,0,0,0)", radius: 0, image: drawnPic, ...plate(n, u) });
    else if (st.bgImage && st.bgImage !== "none" && !/^url/.test(st.bgImage)) { e.make.fill = st.bgImage; said(id, "a gradient backdrop: kept as its CSS in `fill`"); }
    e._kids = n.kids.filter((k) => k !== cover);
    if (n.text && n.textRect && e.make.kind === "panel") e._kids.unshift({ ...n, id: "", cls: "", svg: false, drawn: false, cap: null, press: false, anims: [], kids: [], textRect: null, rect: n.textRect, box: n.textRect,
      style: { ...st, bg: "rgba(0, 0, 0, 0)", bgImage: "none", boxShadow: "none", filter: "none", radius: 0 } });
    if (e.make.kind === "button") { e.make.text = lbl.text; e.make.textSize = r1(lbl.style.fontSize / u); const L = letters(lbl.style, u, id); for (const k of ["outline", "outlineWidth", "shadow", "shadowOffset", "shadowSoftness", "bold", "font", "charSpacing", "glow", "glowSize"]) if (L[k] !== undefined) e.make[k] = L[k]; e.color = L.color; e._kids = []; }
  }
  if (n.img && st.radius > 0 && (e.make.kind === "image")) e.make.radius = r1(st.radius / u); // (the picture's rounded corners)
  if (extraShadow.color) e.dropShadow = { color: extraShadow.color, distance: extraShadow.distance, ...(extraShadow.softness ? { softness: extraShadow.softness } : {}) };
  for (const k of Object.keys(e.make)) if (e.make[k] === undefined) delete e.make[k];
  if (Number(st.opacity) < 1) e.group = { alpha: r3(Number(st.opacity)) };
  const an = anims(n, u, par ? par.rect[2] : w, par ? par.rect[3] : h, id); if (an) e.anim = an;
  return e;
}
const third = (v) => (v < 1 / 3 ? 0 : v > 2 / 3 ? 1 : 0.5);
/** a root's place on the screen: its nearest corner, edge or middle, its pivot that point, the margin from it */
function rootPlace(r, W, H, u) {
  const [x, y, w, h] = r, ax = third((x + w / 2) / W), ay = third((y + h / 2) / H);
  return { ax, ay, pivot: ax === 0.5 && ay === 0.5 ? undefined : [ax, ay], dx: r1((x + ax * w - ax * W) / u), dy: r1((y + ay * h - ay * H) / u) };
}
const tidy = (q) => { for (const k of Object.keys(q)) if (q[k] === undefined || (Array.isArray(q[k]) && q[k] === undefined)) delete q[k]; return q; };
const fullScreen = (r, W, H) => r[0] <= 2 && r[1] <= 2 && r[2] >= W - 4 && r[3] >= H - 4;
/** the same node in the sideways reading (by its place among its panel's elements) */
const twin = (S, path) => path.reduce((n, i) => n?.kids?.[i] ?? null, S);
const mid = (r) => [r[0] + r[2] / 2, r[1] + r[3] / 2];
for (const R of up.roots) {
  const S = side.roots.find((x) => x.key === R.key), id = nameOf(R.key, R.label);
  const e = convert(R.tree, up.unit, id, null); if (!e) continue;
  // a backdrop over the whole screen: stretched over it, past the safe area (Unity's stretch anchors, its margins 0)
  const full = fullScreen(R.tree.rect, up.W, up.H);
  let kL = 1;
  if (full) { e.place = { ax: 0.5, ay: 0.5, stretch: "xy", l: 0, r: 0, t: 0, b: 0 }; e.safe = false; if (e.make.kind === "panel") delete e.make.box; }
  else {
    const pu = tidy(rootPlace(R.tree.rect, up.W, up.H, up.unit));
    if (S) {
      const pl = tidy(rootPlace(S.tree.rect, side.W, side.H, side.unit)); kL = (S.tree.rect[2] / side.unit) / (R.tree.rect[2] / up.unit);
      if (Math.abs(kL - 1) > 0.03) pl.scale = r3(kL); else kL = 1;
      if (JSON.stringify(pu) === JSON.stringify(pl)) e.place = pu; else { e.portrait = pu; e.landscape = pl; }
    } else { e.place = pu; said(id, "not on show sideways (its place there is the upright one)"); }
  }
  if (INACTIVE.has(id)) e.active = false;
  const kids = e._kids ?? []; delete e._kids;
  out[id] = e; report.push({ id, from: R.key, kind: e.make.kind });
  // what it holds: each anchored at its panel's middle, its offset from there in the panel's units, upright and sideways
  // (its own place and scale sideways where the code laid it out apart: an end card's column smaller sideways)
  const used = new Set(Object.keys(out));
  const add = (n, par, parId, path, sL) => {
    const base = `${parId} ${n.id || n.cls.split(" ")[0] || (n.img ? "Image" : n.text ? "Text" : n.tag)}`.trim();
    let cid = base.replace(/\s+/g, " "); for (let i = 2; used.has(cid); i++) cid = `${base} ${i}`; used.add(cid);
    const c = convert(n, up.unit, cid, par); if (!c) return;
    const [cx, cy] = mid(n.rect), [pcx, pcy] = mid(par.rect);
    const pp = { ax: 0.5, ay: 0.5, dx: r1((cx - pcx) / up.unit), dy: r1((cy - pcy) / up.unit) };
    const nL = S ? twin(S.tree, path) : null, parL = S ? twin(S.tree, path.slice(0, -1)) : null;
    let k = 1;
    // in a backdrop over the whole screen (stretched over it): anchored at the screen's nearest corner, edge or middle as a
    // root is, so it keeps its margin on every phone (anchored at the backdrop's middle, a caption 300 px under the middle
    // of a 390 x 844 reading fell off a 390 x 693 phone: the Raft Hero test)
    if (full && par === R.tree) {
      const pu = tidy(rootPlace(n.rect, up.W, up.H, up.unit));
      if (nL) {
        const pl = tidy(rootPlace(nL.rect, side.W, side.H, side.unit)); k = (nL.rect[2] / side.unit) / (n.rect[2] / up.unit);
        if (Math.abs(k - 1) > 0.03) pl.scale = r3(k); else k = 1;
        if (JSON.stringify(pu) === JSON.stringify(pl)) c.place = pu; else { c.portrait = pu; c.landscape = pl; }
      } else c.place = pu;
    } else if (nL && parL) {
      const [lx, ly] = mid(nL.rect), [plx, ply] = mid(parL.rect), u = side.unit * sL;
      const pl = { ax: 0.5, ay: 0.5, dx: r1((lx - plx) / u), dy: r1((ly - ply) / u) };
      k = (nL.rect[2] / u) / (n.rect[2] / up.unit); if (Math.abs(k - 1) > 0.03) pl.scale = r3(k); else k = 1;
      if (JSON.stringify(pp) === JSON.stringify(pl) || (Math.abs(pp.dx - pl.dx) <= 1 && Math.abs(pp.dy - pl.dy) <= 1 && k === 1)) c.place = pp; else { c.portrait = pp; c.landscape = pl; }
    } else c.place = pp;
    c.parent = parId;
    const sub = c._kids ?? []; delete c._kids;
    out[cid] = c; report.push({ id: cid, from: `${R.key} › ${n.tag}${n.cls ? "." + n.cls.split(" ")[0] : ""}`, kind: c.make.kind });
    for (const q of sub) add(q, n, cid, [...path, n.kids.indexOf(q)], sL * k);
  };
  for (const q of kids) add(q, R.tree, id, [R.tree.kids.indexOf(q)], kL);
}
const file = { elements: out };
fs.writeFileSync(OUT, JSON.stringify(file, null, 1) + "\n");
// (the pictures it made: the game's asset list knows them once it is written again, `node kit/build/gen-manifest.mjs`)
console.log(JSON.stringify({ wrote: OUT, units: { portrait: r3(up.unit), landscape: r3(side.unit) }, pictures, ...(pictures.length ? { next: "node kit/build/gen-manifest.mjs (the new pictures in the asset list), then merge the data into assets/ui.json" } : {}), elements: report, left }, null, 1));
