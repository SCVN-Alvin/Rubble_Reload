// Kit. Dev only (a dynamic import behind EDIT): Re:Forge, the editor's name (Tyler, 2026-11-30: "editor cần có 1 tên mới
// đại diện cho engine, và loading screen 1-2s khi bật lên, lấy tên Re:Forge"), and its loading screen. The screen shows
// as the edit mode's page starts, over the scene being built, and goes once the editor is ready: at least 1.5 s the
// first time this tab opens the editor, only as long as the loading takes on a reload (a duplicate, an undo of a save
// reload the page). Never in the game: start.ts imports it behind EDIT, a build-time false in production.
// Its tag reads "Engine" (Tyler, 2026-12-03: "đổi chữ Playable Editor thành Engine"). It opens with the flame first,
// the hexagon drawn round it, then the words below ("cho ngọn lửa hiện lên trước, sau đó hiện ra các text phía dưới");
// it leaves as the first version did, which Tyler chose back over a zoom into the flame ("trả về hiệu ứng này"): the bar
// fills, the flame gives one beat, the name and mark lift away, and the dark opens from the middle outward like an iris
// onto the editor already built behind it. (Tried and dropped: a zoom into the flame, the mark glided to the middle and
// grown past the screen into a warm glow.) Reduced motion (the system's setting): no iris, a short fade.

export const NAME = "Re:Forge";
const ACC = "#f0c65a";
/** the mark: a forge's hexagon with its flame */
export const markSvg = (px: number) => `<svg width="${px}" height="${px}" viewBox="0 0 32 32" aria-hidden="true"><path class="hex" pathLength="1" d="M16 2.5 27.7 9.25v13.5L16 29.5 4.3 22.75V9.25Z" fill="none" stroke="${ACC}" stroke-width="2.4" stroke-linejoin="round"/><path class="flame" d="M16.4 7.6c3.3 4 5.1 6.6 5.1 10.1a5.5 5.5 0 0 1-11 0c0-2.3 1.1-4 2.7-5.6.1 2 1 3.2 2.2 3.6-.3-3.2.2-5.4 1-8.1Z" fill="${ACC}"/></svg>`;
/** the name with its colon in the accent */
export const wordmark = () => `Re<span style="color:${ACC}">:</span>Forge`;
/** the line under the name, on the loading screen and in About */
export const TAGLINE = "Engine";

const CSS = `
@property --pk-iris { syntax: "<length>"; inherits: false; initial-value: 0px; }
#pk-splash { position: fixed; inset: 0; z-index: 2147483000; display: flex; align-items: center; justify-content: center;
  background: radial-gradient(ellipse at 50% 42%, #222a31 0%, #14181c 55%, #0d1013 100%); color: #e8ecef; font: 13px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif;
  user-select: none; --pk-iris: 0px;
  /* (the hole the editor shows through: none until it leaves (its soft edge inside it), then grown from the middle past
     the corners) */
  -webkit-mask: radial-gradient(circle at 50% 50%, transparent calc(var(--pk-iris) - 90px), #000 var(--pk-iris));
  mask: radial-gradient(circle at 50% 50%, transparent calc(var(--pk-iris) - 90px), #000 var(--pk-iris)); }
#pk-splash .card { display: flex; flex-direction: column; align-items: center; gap: 14px; transition: transform .38s cubic-bezier(.55,0,.75,.2), opacity .3s ease, filter .3s ease; }
/* in: the flame first (grown from its foot, one overshoot), the hexagon drawn round it, then the words one after another */
#pk-splash .mark { filter: drop-shadow(0 0 18px rgba(240,198,90,.35)); }
#pk-splash .mark .flame { transform-box: fill-box; transform-origin: 50% 92%; animation: pk-flame-in .55s cubic-bezier(.3,1.5,.5,1) both, pk-flame-idle 1.4s ease-in-out .6s infinite; }
#pk-splash .mark .hex { stroke-dasharray: 1; stroke-dashoffset: 1; animation: pk-hex-draw .6s .3s cubic-bezier(.6,0,.3,1) forwards; }
#pk-splash .name { font-size: 52px; font-weight: 800; letter-spacing: -.5px; line-height: 1; animation: pk-splash-in .5s .62s cubic-bezier(.2,.8,.3,1) both; }
#pk-splash .tag { color: #8a96a0; font-size: 12px; letter-spacing: 3px; text-transform: uppercase; animation: pk-splash-in .5s .76s cubic-bezier(.2,.8,.3,1) both; }
#pk-splash .bar { width: 220px; height: 3px; margin-top: 18px; border-radius: 2px; background: #2c333a; overflow: hidden; animation: pk-splash-in .45s .88s both; }
#pk-splash .bar i { display: block; height: 100%; width: 0; background: ${ACC}; border-radius: 2px; transition: width .3s ease; }
#pk-splash .what { color: #6f7b86; font-size: 11px; min-height: 15px; animation: pk-splash-in .45s .95s both; }
/* ready: the bar full and glowing, the flame's beat */
#pk-splash.ready .bar i { box-shadow: 0 0 10px ${ACC}; }
#pk-splash.ready .mark .flame { animation: pk-flame-beat .3s cubic-bezier(.3,1.6,.5,1); }
/* out: the name and mark lift away, the iris opens from the middle onto the editor */
#pk-splash.out { pointer-events: none; --pk-iris: calc(150vmax + 90px); transition: --pk-iris .62s cubic-bezier(.6,0,.3,1) .14s, opacity .2s ease .7s; opacity: 0; }
#pk-splash.out .card { opacity: 0; transform: translateY(-18px) scale(1.06); filter: blur(3px); }
@keyframes pk-splash-in { from { opacity: 0; transform: translateY(8px) scale(.96); } to { opacity: 1; transform: none; } }
@keyframes pk-flame-in { 0% { opacity: 0; transform: scale(0); } 50% { opacity: 1; } 100% { opacity: 1; transform: none; } }
@keyframes pk-flame-idle { 50% { transform: scale(1.05, 1.09); } }
@keyframes pk-flame-beat { 50% { transform: scale(1.18); } }
@keyframes pk-hex-draw { to { stroke-dashoffset: 0; } }
@media (prefers-reduced-motion: reduce) {
  #pk-splash, #pk-splash.out { -webkit-mask: none; mask: none; }
  #pk-splash .mark .flame, #pk-splash .mark .hex, #pk-splash.ready .mark .flame { animation: none; stroke-dashoffset: 0; }
  #pk-splash.out { transition: opacity .3s ease; }
  #pk-splash.out .card { transform: none; filter: none; }
}
`;
const KEY = "pk-reforge-seen";
let root: HTMLElement | null = null, bar: HTMLElement | null = null, shownAt = 0, firstTime = false, timer = 0, done = false;

/** the browser tab's icon: the mark on a dark rounded square (readable on a light or a dark tab bar) */
export function setTabIcon() {
  if (typeof document === "undefined") return;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#14181c"/><g transform="translate(3.2 3.2) scale(.8)">${markSvg(32).replace(/^<svg[^>]*>|<\/svg>$/g, "")}</g></svg>`;
  for (const l of document.querySelectorAll('link[rel~="icon"]')) l.remove();
  const link = document.createElement("link"); link.rel = "icon"; link.type = "image/svg+xml"; link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  document.head.append(link);
}

/** Help › About Re:Forge: its mark and name, the kit this project runs (version, the commit it came from), Babylon's,
 * Vite's and Node's versions, read from the dev server (GET /__edit/about) */
export async function showAbout(headers: Record<string, string>) {
  document.getElementById("pk-about")?.remove();
  if (!document.getElementById("pk-splash-css")) { const st = document.createElement("style"); st.id = "pk-splash-css"; st.textContent = CSS; document.head.append(st); }
  const back = document.createElement("div"); back.id = "pk-about";
  back.style.cssText = "position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;font:12px/1.5 system-ui,-apple-system,sans-serif;color:#e8ecef";
  const box = document.createElement("div"); box.setAttribute("role", "dialog"); box.setAttribute("aria-label", `About ${NAME}`);
  box.style.cssText = "width:340px;padding:24px 24px 18px;border-radius:12px;background:radial-gradient(ellipse at 50% 0%,#222a31,#14181c 70%);border:1px solid #3d464f;box-shadow:0 20px 60px rgba(0,0,0,.5);text-align:center";
  box.innerHTML = `<div style="filter:drop-shadow(0 0 12px rgba(240,198,90,.3))">${markSvg(56)}</div><div style="font-size:30px;font-weight:800;letter-spacing:-.4px;margin-top:6px">${wordmark()}</div><div style="color:#8a96a0;font-size:11px;letter-spacing:2.5px;text-transform:uppercase;margin:2px 0 14px">${TAGLINE}</div><div class="rows" style="display:grid;grid-template-columns:auto 1fr;gap:4px 12px;text-align:left;margin:0 auto 16px;max-width:280px;color:#c9d1d8">Reading the versions…</div>`;
  const ok = document.createElement("button"); ok.textContent = "OK"; ok.style.cssText = "font:inherit;padding:4px 22px;border-radius:4px;border:1px solid #d39a1c;background:#b07d10;color:#111;cursor:pointer";
  const close = () => { back.remove(); removeEventListener("keydown", esc, true); };
  const esc = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); close(); } };
  ok.onclick = close; back.onclick = (e) => { if (e.target === back) close(); }; addEventListener("keydown", esc, true);
  box.append(ok); back.append(box); document.body.append(back); ok.focus();
  const rows = box.querySelector(".rows") as HTMLElement;
  try {
    const a = await (await fetch("/__edit/about", { headers })).json() as { ok: boolean; kit?: { version: string | null; commit: string | null; dirty: boolean }; babylon?: string | null; vite?: string | null; node?: string };
    if (!a.ok) throw new Error("no answer");
    const line = (k: string, v: string, title = "") => `<span style="color:#8a96a0">${k}</span><span title="${title}" style="font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${v}</span>`;
    const c = a.kit?.commit;
    rows.innerHTML = line("Kit", a.kit?.version ? `playable-kit ${a.kit.version}` : "playable-kit")
      + line("Kit commit", c ? `${c.slice(0, 8)}${a.kit?.dirty ? " + changes" : ""}` : "unknown", c ? `${c}${a.kit?.dirty ? " (with changes not committed)" : ""}` : "")
      + line("Babylon.js", a.babylon ?? "unknown") + line("Vite", a.vite ?? "unknown") + line("Node", a.node ?? "unknown");
  } catch { rows.textContent = "The versions could not be read (the dev server did not answer)."; }
}

/** the loading screen, at once (the scene is built under it) */
export function showSplash(project = "") {
  setTabIcon();
  if (root || typeof document === "undefined") return;
  try { if (localStorage.getItem("pk-pref-splash") === "off") return; } catch { /* shown */ } // (Preferences › General)
  try { firstTime = sessionStorage.getItem(KEY) !== "1"; sessionStorage.setItem(KEY, "1"); } catch { firstTime = true; }
  const st = document.createElement("style"); st.id = "pk-splash-css"; st.textContent = CSS; document.head.append(st);
  root = document.createElement("div"); root.id = "pk-splash"; root.setAttribute("role", "status"); root.setAttribute("aria-label", `${NAME} is loading`);
  root.innerHTML = `<div class="card"><div class="mark">${markSvg(76)}</div><div class="name">${wordmark()}</div><div class="tag">${TAGLINE}</div><div class="bar"><i></i></div><div class="what"></div></div>`;
  (document.body ?? document.documentElement).append(root);
  bar = root.querySelector(".bar i");
  const what = root.querySelector(".what") as HTMLElement; what.textContent = project ? `Opening ${project}…` : "Opening the scene…";
  shownAt = performance.now();
  // the bar creeps toward 90 % while the editor loads (it has no count of its own), and fills when it is ready
  const t0 = shownAt;
  timer = window.setInterval(() => { if (bar) bar.style.width = `${Math.round(90 * (1 - Math.exp(-(performance.now() - t0) / 1800)))}%`; }, 120);
  // (a safety: an editor that failed to start does not leave the screen up; its error is in the console)
  window.setTimeout(() => hideSplash(), 20000);
}

/** the editor is ready: the bar filled, the flame's beat, then the iris onto the editor (after its least time the
 * first time) */
export function hideSplash() {
  if (!root || done) return;
  done = true;
  const wait = Math.max(0, (firstTime ? 1500 : 0) - (performance.now() - shownAt));
  window.setTimeout(() => {
    clearInterval(timer); if (bar) bar.style.width = "100%";
    window.setTimeout(() => root?.classList.add("ready"), 160);
    window.setTimeout(() => {
      root?.classList.add("out"); window.setTimeout(() => { root?.remove(); document.getElementById("pk-splash-css")?.remove(); root = null; }, 950);
    }, 420);
  }, wait);
}
