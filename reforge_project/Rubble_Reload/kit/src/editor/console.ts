// Kit. The edit mode's Console (Unity's Console window): the page's log, warning and error lines, uncaught errors,
// promises rejected with no catch and files that failed to load, kept across the reloads Vite makes after a save
// (sessionStorage, the last 300), with a separator per page load. Dev only: the start call imports it in the edit
// mode and the play-test page, never in the shipped file. The status bar's button shows the counts and opens the list;
// the toggles show or hide each kind (Unity's three), Collapse folds the same line into one with its count, a row
// opens its stack, Clear empties it. The counts are this page load's (the lines of earlier loads are shown dimmed below
// their separators, an hour at most); Clear on Reload (Unity's Clear on Play) starts each load empty.

export type Level = "log" | "warn" | "error" | "page";
type Entry = { t: number; level: Level; text: string; stack?: string; n: number };

const KEY = "pk-console", PREFS = "pk-console-prefs", MAX = 300, TEXT_MAX = 4000;
let entries: Entry[] = [];
const listeners = new Set<() => void>();
let installed = false, saveTimer = 0;

const keep = () => {
  if (saveTimer) return;
  saveTimer = window.setTimeout(() => { saveTimer = 0; try { sessionStorage.setItem(KEY, JSON.stringify(entries)); } catch { /* full or off: this page only */ } }, 250);
};
const tell = () => { for (const f of listeners) f(); };

function show(v: unknown): string {
  if (typeof v === "string") return v;
  if (v instanceof Error) return `${v.name}: ${v.message}`;
  if (v === undefined) return "undefined";
  try { const s = JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? `${x}n` : x)); return s === undefined ? String(v) : s; } catch { return String(v); }
}

/** a line added (the same as the last one: its count grows, as Unity's Collapse does for neighbours) */
export function push(level: Level, text: string, stack?: string): void {
  text = text.length > TEXT_MAX ? text.slice(0, TEXT_MAX) + " …" : text;
  const last = entries[entries.length - 1];
  if (last && last.level === level && last.text === text && last.stack === stack) last.n++;
  else { entries.push({ t: Date.now(), level, text, stack, n: 1 }); if (entries.length > MAX) entries.splice(0, entries.length - MAX); }
  keep(); tell();
}

/** catch the page's lines from now on (once): console.log / info / debug as log, warn, error; uncaught errors, rejected
 * promises and failed loads as errors */
export function capture(): void {
  if (installed) return;
  installed = true;
  try { entries = JSON.parse(sessionStorage.getItem(KEY) ?? "[]") as Entry[]; } catch { entries = []; }
  // an earlier load's lines: none with Clear on Reload, else the last hour's (a tab kept open for days kept its errors)
  let clearOnReload = false; try { clearOnReload = !!JSON.parse(localStorage.getItem(PREFS) ?? "{}").clearOnReload; } catch { /* default */ }
  const since = Date.now() - 3600_000;
  entries = clearOnReload ? [] : entries.filter((e) => e.t >= since);
  push("page", `page loaded: ${location.pathname}${location.search}`);
  const c = console as unknown as Record<string, (...a: unknown[]) => void>;
  for (const [m, level] of [["log", "log"], ["info", "log"], ["debug", "log"], ["warn", "warn"], ["error", "error"]] as const) {
    const orig = c[m].bind(console);
    c[m] = (...a: unknown[]) => {
      orig(...a);
      try {
        const err = a.find((x): x is Error => x instanceof Error);
        push(level, a.map(show).join(" "), level === "error" ? (err?.stack ?? new Error().stack?.split("\n").slice(2).join("\n")) : err?.stack);
      } catch { /* never break the page's own logging */ }
    };
  }
  window.addEventListener("error", (e) => {
    const t = e.target as (HTMLElement & { src?: string; href?: string }) | null;
    if (t && t !== (window as unknown as EventTarget) && (t.src || t.href)) { push("error", `failed to load ${t.tagName.toLowerCase()} ${t.src || t.href}`); return; }
    // the browser's own note that a ResizeObserver skipped a frame (the panels resizing): harmless, not the page's error
    if (/^ResizeObserver loop/.test(e.message ?? "")) return;
    const where = e.filename ? ` (${e.filename.replace(location.origin, "")}:${e.lineno}:${e.colno})` : "";
    push("error", `Uncaught ${e.message}${where}`, (e.error as Error | undefined)?.stack);
  }, true);
  window.addEventListener("unhandledrejection", (e) => {
    const r = e.reason as unknown;
    push("error", `Uncaught (in promise) ${show(r)}`, r instanceof Error ? r.stack : undefined);
  });
}

export const clear = (): void => { entries = []; keep(); tell(); };
/** where this page load's lines start (after the last separator) */
const thisLoad = () => { for (let i = entries.length - 1; i >= 0; i--) if (entries[i].level === "page") return i; return 0; };
/** the lines of each kind: this page load's (`all`: every line kept) */
export const counts = (all = false) => {
  const c = { log: 0, warn: 0, error: 0 };
  for (const e of all ? entries : entries.slice(thisLoad())) if (e.level !== "page") c[e.level] += e.n;
  return c;
};

const CSS = `
.pk-con-btn { flex: none; display: inline-flex; gap: 6px; align-items: center; cursor: pointer; color: #9aa5b0; padding: 0 6px; border-radius: 3px; user-select: none; }
.pk-con-btn:hover { background: #2c333a; color: #e8ecef; } .pk-con-btn.open { background: #2f3a45; color: #e8ecef; }
.pk-con-btn .w { color: #e0b84a; } .pk-con-btn .e { color: #e06c5a; } .pk-con-btn.err { color: #ffb4a8; }
.pk-con { position: fixed; z-index: 30; left: 0; right: 0; bottom: 24px; height: 240px; display: none; flex-direction: column;
  font: 12px/1.4 system-ui, sans-serif; color: #e8ecef; background: rgba(22, 26, 30, .97); border-top: 1px solid #3d464f; }
.pk-con.open { display: flex; }
.pk-con .hd { flex: none; display: flex; gap: 6px; align-items: center; padding: 4px 8px; border-bottom: 1px solid #2c333a; }
.pk-con .hd b { margin-right: 6px; } .pk-con .hd .sp { flex: 1; }
.pk-con .hd button { font: inherit; color: #c9d1d8; background: #2a3138; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 8px; cursor: pointer; }
.pk-con .hd button.off { opacity: .45; } .pk-con .hd button:hover { background: #333c45; }
.pk-con .hd input[type=search] { font: inherit; width: 180px; color: #e8ecef; background: #1b2026; border: 1px solid #3d464f; border-radius: 3px; padding: 1px 6px; }
.pk-con .hd label { display: inline-flex; gap: 4px; align-items: center; color: #9aa5b0; }
.pk-con .ls { flex: 1; overflow: auto; font: 11.5px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace; }
.pk-con .row.earlier { opacity: .45; }
.pk-con .row { display: flex; gap: 8px; padding: 2px 8px; border-bottom: 1px solid #22282e; cursor: default; }
.pk-con .row:hover { background: #20262c; } .pk-con .row .ic { flex: none; width: 12px; text-align: center; }
.pk-con .row .tm { flex: none; color: #6f7b86; } .pk-con .row .tx { flex: 1; min-width: 0; white-space: pre-wrap; word-break: break-word; }
.pk-con .row .n { flex: none; min-width: 18px; padding: 0 5px; border-radius: 8px; background: #3a4552; color: #c9d1d8; text-align: center; }
.pk-con .row.warn .ic, .pk-con .row.warn .tx { color: #e8c46a; } .pk-con .row.error .ic, .pk-con .row.error .tx { color: #ff8f7e; }
.pk-con .row.warn { background: rgba(224, 184, 74, .05); } .pk-con .row.error { background: rgba(224, 108, 90, .07); }
.pk-con .row.page { color: #6f7b86; justify-content: center; font-style: italic; }
.pk-con .st { margin: 2px 0 0; color: #8a96a3; white-space: pre-wrap; }
.pk-con .none { padding: 10px; color: #6f7b86; }
`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const time = (t: number) => new Date(t).toTimeString().slice(0, 8);

/** the Console's button (for a status bar or the play bar) and its panel, added to the page */
export function consoleButton(): HTMLElement {
  capture();
  if (!document.getElementById("pk-con-css")) { const s = el("style"); s.id = "pk-con-css"; s.textContent = CSS; document.head.append(s); }
  let prefs = { log: true, warn: true, error: true, collapse: false, clearOnReload: false };
  try { prefs = { ...prefs, ...JSON.parse(localStorage.getItem(PREFS) ?? "{}") }; } catch { /* defaults */ }
  const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* this page only */ } };

  const btn = el("span", "pk-con-btn"); btn.title = "Console: the page's log, warnings and errors (click to open)";
  const panel = el("div", "pk-con"), hd = el("div", "hd"), ls = el("div", "ls"); panel.dataset.pkNotap = "";
  const tLog = el("button"), tWarn = el("button"), tErr = el("button");
  const coll = el("label"), collBox = el("input") as HTMLInputElement; collBox.type = "checkbox"; coll.append(collBox, "Collapse");
  const cor = el("label"), corBox = el("input") as HTMLInputElement; corBox.type = "checkbox"; cor.append(corBox, "Clear on Reload");
  cor.title = "each page load starts with an empty Console (Unity's Clear on Play); off: an earlier load's lines stay, dimmed, for an hour";
  const q = el("input") as HTMLInputElement; q.type = "search"; q.placeholder = "Search the console";
  const clearBtn = el("button", "", "Clear"), copyBtn = el("button", "", "Copy"), closeBtn = el("button", "", "✕");
  hd.append(el("b", "", "Console"), clearBtn, coll, cor, copyBtn, el("span", "sp"), q, tLog, tWarn, tErr, closeBtn);
  panel.append(hd, ls);
  for (const t of ["pointerdown", "pointerup", "pointermove", "wheel"]) panel.addEventListener(t, (e) => e.stopPropagation());
  q.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Escape") { q.value = ""; render(); } };
  document.body.append(panel);
  const opened = new Set<number>();

  const visible = (): Entry[] => {
    const f = q.value.trim().toLowerCase();
    const from = thisLoad();
    const list = entries.map((e, i) => (i < from && e.level !== "page" ? { ...e, earlier: true } : e) as Entry & { earlier?: boolean })
      .filter((e) => e.level === "page" ? !f : prefs[e.level] && (!f || e.text.toLowerCase().includes(f)));
    if (!prefs.collapse) return list;
    const by = new Map<string, Entry & { earlier?: boolean }>(), out: (Entry & { earlier?: boolean })[] = [];
    for (const e of list) {
      if (e.level === "page") { out.push(e); continue; }
      const k = e.level + "\u0000" + e.text, had = by.get(k);
      if (had) had.n += e.n; else { const c = { ...e }; by.set(k, c); out.push(c); }
    }
    return out;
  };
  const render = () => {
    const c = counts();
    btn.replaceChildren(el("span", "", "Console"), el("span", "", `ⓘ ${c.log}`), el("span", "w", `⚠ ${c.warn}`), el("span", "e", `✖ ${c.error}`));
    const all = counts(true), older = all.error + all.warn - c.error - c.warn;
    btn.title = `Console: this page load's log, warnings and errors (click to open)${older ? `; ${older} warning(s) or error(s) of earlier loads shown dimmed` : ""}`;
    btn.classList.toggle("err", c.error > 0); btn.classList.toggle("open", panel.classList.contains("open"));
    tLog.textContent = `ⓘ ${c.log}`; tWarn.textContent = `⚠ ${c.warn}`; tErr.textContent = `✖ ${c.error}`;
    tLog.classList.toggle("off", !prefs.log); tWarn.classList.toggle("off", !prefs.warn); tErr.classList.toggle("off", !prefs.error);
    tLog.title = "show or hide log lines"; tWarn.title = "show or hide warnings"; tErr.title = "show or hide errors";
    collBox.checked = prefs.collapse; corBox.checked = prefs.clearOnReload;
    if (!panel.classList.contains("open")) return;
    const atEnd = ls.scrollTop + ls.clientHeight >= ls.scrollHeight - 4;
    const rows = visible().map((e, i) => {
      if (e.level === "page") return el("div", "row page", `— ${e.text} · ${time(e.t)} —`);
      const r = el("div", `row ${e.level}${(e as { earlier?: boolean }).earlier ? " earlier" : ""}`), tx = el("div", "tx", e.text);
      if ((e as { earlier?: boolean }).earlier) r.title = "from an earlier page load (not counted)";
      r.append(el("span", "ic", e.level === "error" ? "✖" : e.level === "warn" ? "⚠" : "ⓘ"), el("span", "tm", time(e.t)), tx);
      if (e.n > 1) r.append(el("span", "n", String(e.n)));
      if (e.stack) { r.title = "click: the stack"; r.style.cursor = "pointer"; if (opened.has(i)) tx.append(el("pre", "st", e.stack)); r.onclick = () => { if (opened.has(i)) opened.delete(i); else opened.add(i); render(); }; }
      return r;
    });
    ls.replaceChildren(...(rows.length ? rows : [el("div", "none", "Nothing logged.")]));
    if (atEnd) ls.scrollTop = ls.scrollHeight;
  };
  const toggle = (v = !panel.classList.contains("open")) => { panel.classList.toggle("open", v); opened.clear(); render(); if (v) ls.scrollTop = ls.scrollHeight; };
  btn.onclick = () => toggle();
  closeBtn.onclick = () => toggle(false);
  clearBtn.onclick = () => { opened.clear(); clear(); };
  copyBtn.onclick = () => void navigator.clipboard?.writeText(visible().map((e) => `${time(e.t)} ${e.level}${e.n > 1 ? ` ×${e.n}` : ""} ${e.text}${e.stack ? "\n" + e.stack : ""}`).join("\n"));
  tLog.onclick = () => { prefs.log = !prefs.log; savePrefs(); render(); };
  tWarn.onclick = () => { prefs.warn = !prefs.warn; savePrefs(); render(); };
  tErr.onclick = () => { prefs.error = !prefs.error; savePrefs(); render(); };
  collBox.onchange = () => { prefs.collapse = collBox.checked; savePrefs(); render(); };
  corBox.onchange = () => { prefs.clearOnReload = corBox.checked; savePrefs(); render(); };
  q.oninput = () => render();
  window.addEventListener("keydown", (e) => { if (e.key === "Escape" && panel.classList.contains("open") && document.activeElement !== q) toggle(false); });
  let queued = false;
  listeners.add(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; render(); }); });
  render();
  return btn;
}
