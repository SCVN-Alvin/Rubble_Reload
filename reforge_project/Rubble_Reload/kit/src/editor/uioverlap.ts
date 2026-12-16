// Kit. Dev only: the play-test says when the game's code still draws its own UI where a Canvas element is (Tyler,
// 2026-12-02: "sau khi update UI canvas thì các UI bằng code cũ nên bỏ đi để tránh tình trạng chồng chéo UI": after a
// move to the Canvas, the code's money pills still showed under the Canvas's, two of each in one place). A move's step 4
// deletes the HTML the code built; one left behind shows twice. Every 2 s while playing, each picture or word the code
// put on the page itself (in the game's #ui, not an element the screen UI knows) is compared with the Canvas's own
// elements on the screen; where one covers most of a Canvas element, the Console says so once for that element, with
// what the code drew there. Nothing is changed: the old UI is the code's to remove (or the Canvas element the director's).
import { screenUi } from "../ui/screenui";

const area = (r: DOMRect) => Math.max(0, r.width) * Math.max(0, r.height);
const cover = (a: DOMRect, b: DOMRect) => {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? (w * h) / Math.max(1, Math.min(area(a), area(b))) : 0;
};
const seen = (e: Element) => {
  const c = e as Element & { checkVisibility?: (o: object) => boolean };
  if (c.checkVisibility) return c.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const s = getComputedStyle(e); return s.display !== "none" && s.visibility !== "hidden" && Number(s.opacity) > 0;
};
/** what the code drew there, in a few words: its words, or its picture's file */
const what = (e: Element) => {
  const t = (e.textContent ?? "").trim();
  if (t) return `the words "${t.slice(0, 24)}"`;
  if (e instanceof HTMLImageElement) return `the picture ${decodeURIComponent(e.src.split("/").pop() ?? "").split("?")[0].slice(0, 40) || "(drawn)"}`;
  if (e.tagName.toLowerCase() === "svg") return "an SVG drawing";
  return `a ${e.tagName.toLowerCase()}${(e as HTMLElement).className && typeof (e as HTMLElement).className === "string" ? "." + (e as HTMLElement).className.split(" ")[0] : ""}`;
};

/** starts the watch; the returned function stops it */
export function watchDoubleUi(): () => void {
  const said = new Set<string>();
  // the pairs seen at the last check: one only counts when it is still there 2 s later (a world-anchored bubble passing
  // over a title is not the old UI)
  let last = new Set<string>();
  const check = () => {
    const root = document.getElementById("ui"); if (!root) return;
    const regs = [...screenUi.regs.values()];
    // the Canvas's own pictures and words on the screen now (an element it makes, with no element of its own in it)
    const made = regs.filter((r) => r.made && !said.has(r.id) && r.el.isConnected && seen(r.el) && !regs.some((k) => k !== r && k.made && r.el.contains(k.el)))
      .map((r) => ({ id: r.id, rect: r.el.getBoundingClientRect() })).filter((m) => m.rect.width >= 8 && m.rect.height >= 8);
    if (!made.length) { last = new Set(); return; }
    const known = regs.map((r) => r.el);
    // what the code drew itself: a picture, an SVG, words, or a coloured box, in none of the screen UI's elements
    const drawn = [...root.querySelectorAll("*")].filter((e) => {
      if (known.some((k) => k === e || k.contains(e)) || screenUi.host?.contains(e)) return false;
      const inSvg = e.closest("svg"), leaf = e.tagName === "IMG" || e.tagName.toLowerCase() === "svg" || !e.children.length;
      if (!leaf || (inSvg && inSvg !== e)) return false;
      const own = e.tagName === "IMG" || e.tagName.toLowerCase() === "svg" || !!(e.textContent ?? "").trim() || getComputedStyle(e).backgroundColor !== "rgba(0, 0, 0, 0)";
      return own && seen(e);
    });
    const now = new Set<string>(), hits: string[] = [];
    for (const m of made) for (const e of drawn) {
      const q = e.getBoundingClientRect(); if (q.width < 8 || q.height < 8) continue;
      // the same thing twice: most of one over the other, and about the same size (a hand over the joystick's ring, which
      // the hand points at, is twice its size or more)
      const k = area(q) / Math.max(1, area(m.rect));
      if (cover(m.rect, q) < 0.5 || k < 0.4 || k > 2.5) continue;
      const key = `${m.id}|${Math.round(q.left / 4)},${Math.round(q.top / 4)}`; now.add(key);
      if (last.has(key)) { said.add(m.id); hits.push(`"${m.id}" (${what(e)})`); break; }
    }
    last = now;
    if (hits.length) console.warn(`[ui] the game's code still draws its own UI under ${hits.length} Canvas element${hits.length === 1 ? "" : "s"}: ${hits.slice(0, 6).join(", ")}${hits.length > 6 ? ` and ${hits.length - 6} more` : ""}. The old UI shows under the new one: remove it from the code (step 4 of moving the UI to the Canvas), or those elements from the Canvas`);
  };
  const t = setInterval(check, 2000); setTimeout(check, 600);
  return () => clearInterval(t);
}
