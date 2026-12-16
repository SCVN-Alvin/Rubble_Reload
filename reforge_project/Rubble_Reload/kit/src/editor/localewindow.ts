// Kit. Dev only: the Localization window (Window › Localization; Unity's String Table editor): the languages across, a
// row per key, each cell its words in that language; + Language, + Key, a row removed; the language the Game view shows
// picked here (the phone's by default, as the game picks it). Saved to assets/strings.json; a Canvas text names a key in
// its Inspector (ui/locale.ts).
import { dockable, type DockApi } from "./floatwin";
import { strings, pickLang, lang, type StringsFile } from "../ui/locale";

export interface LocaleHost {
  /** the table changed (`live`: being typed; one undo step when it ends) */
  changed(what: string, live: boolean): void;
  status(msg: string): void;
  dock?(): DockApi | null;
}
export interface LocaleWindow { toggle(on?: boolean): void; isOpen(): boolean; refresh(): void }

const CSS = `
.pk-lo { position: fixed; z-index: 14; display: none; flex-direction: column; background: #1b2025; border: 1px solid #3d464f; border-radius: 5px;
  box-shadow: 0 6px 18px rgba(0,0,0,.45); font: 12px system-ui, sans-serif; color: #e8ecef; overflow: hidden; outline: none; }
.pk-lo.on { display: flex; }
.pk-lo .hd { display: flex; align-items: center; gap: 6px; padding: 5px 8px; border-bottom: 1px solid #2c333a; background: #20262c; }
.pk-lo .hd b { font-weight: 600; } .pk-lo .hd .sp { flex: 1; }
.pk-lo .x { font: inherit; background: none; border: 0; color: #8a96a3; cursor: pointer; }
.pk-lo .bar { display: flex; gap: 6px; align-items: center; padding: 6px 8px; border-bottom: 1px solid #2c333a; }
.pk-lo .body { flex: 1; overflow: auto; padding: 6px 8px; }
.pk-lo table { border-collapse: collapse; width: 100%; }
.pk-lo th { text-align: left; color: #9aa5b0; font-weight: 600; padding: 2px 4px; white-space: nowrap; }
.pk-lo td { padding: 2px 3px; }
.pk-lo input, .pk-lo select { font: inherit; color: inherit; background: #12161a; border: 1px solid #3d464f; border-radius: 3px; padding: 2px 4px; width: 100%; box-sizing: border-box; min-width: 70px; }
.pk-lo td.missing input { border-color: #b07d10; }
.pk-lo button.sm { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 4px; padding: 2px 8px; cursor: pointer; white-space: nowrap; }
.pk-lo .note { color: #6f7b86; font-size: 11px; padding: 6px 8px; }
`;

export function localeWindow(h: LocaleHost): LocaleWindow {
  if (!document.getElementById("pk-lo-css")) { const s = document.createElement("style"); s.id = "pk-lo-css"; s.textContent = CSS; document.head.append(s); }
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const box = el("div", "ed pk-lo"); box.tabIndex = -1;
  const x = el("button", "x", "✕"), hd = el("div", "hd"), bar = el("div", "bar"), body = el("div", "body"), note = el("div", "note");
  x.title = "close the Localization window";
  hd.append(el("b", "", "Localization"), el("span", "sp"), x);
  box.append(hd, bar, body, note); document.body.append(box);
  for (const t of ["pointerdown", "wheel", "keydown"]) box.addEventListener(t, (e) => e.stopPropagation());
  let showing: string | null = null; // (the language the Game view shows: null, the phone's)

  const render = () => {
    const tb: StringsFile = strings();
    bar.replaceChildren();
    const show = el("select") as HTMLSelectElement; show.setAttribute("aria-label", "Show language"); show.title = "the language the Game view shows (the game takes ?lang= or the phone's)";
    show.append(new Option(`the phone's (${lang() || "none"})`, ""));
    for (const l of tb.languages) show.append(new Option(l, l));
    show.value = showing ?? ""; show.style.width = "auto";
    show.onchange = () => { showing = show.value || null; pickLang(showing); h.status(`the Game view shows ${showing ?? "the phone's language"}`); };
    const addL = el("button", "sm", "+ Language"); addL.setAttribute("aria-label", "Add language");
    addL.onclick = () => {
      const code = (prompt("A language code (en, vi, ja, pt-BR …):") ?? "").trim(); if (!code) return;
      if (tb.languages.includes(code)) { h.status(`${code} is in the table already`); return; }
      tb.languages.push(code); h.changed(`language ${code} added`, false); render();
    };
    const addK = el("button", "sm", "+ Key"); addK.setAttribute("aria-label", "Add key");
    addK.onclick = () => { let k = "new_text"; for (let i = 2; tb.strings[k]; i++) k = `new_text_${i}`; tb.strings[k] = {}; h.changed(`key ${k} added`, false); render(); };
    bar.append(el("span", "", "Show"), show, el("span", "sp"), addL, addK);
    body.replaceChildren();
    const table = el("table"), head = el("tr");
    head.append(el("th", "", "Key"));
    for (const l of tb.languages) {
      const th = el("th", "", l); const rm = el("button", "x", "×"); rm.title = `remove ${l} and its words`; rm.setAttribute("aria-label", `Remove ${l}`);
      rm.onclick = () => { if (!confirm(`Remove ${l} and its words from every key?`)) return; tb.languages = tb.languages.filter((q) => q !== l); for (const r of Object.values(tb.strings)) delete r[l]; h.changed(`language ${l} removed`, false); render(); };
      th.append(rm); head.append(th);
    }
    head.append(el("th"));
    table.append(head);
    for (const key of Object.keys(tb.strings)) {
      const tr = el("tr"), kc = el("td"), ki = el("input"); ki.value = key; ki.setAttribute("aria-label", `Key ${key}`);
      ki.onchange = () => {
        const to = ki.value.trim(); if (!to || to === key || tb.strings[to]) { ki.value = key; return; }
        const next: Record<string, Record<string, string>> = {}; for (const [k, v] of Object.entries(tb.strings)) next[k === key ? to : k] = v; tb.strings = next;
        h.changed(`key ${key} renamed ${to} (texts naming it: rename them too)`, false); render();
      };
      kc.append(ki); tr.append(kc);
      for (const l of tb.languages) {
        const td = el("td", tb.strings[key][l] ? "" : "missing"), i = el("input"); i.value = tb.strings[key][l] ?? ""; i.placeholder = "—"; i.setAttribute("aria-label", `${key} ${l}`);
        i.oninput = () => { if (i.value) tb.strings[key][l] = i.value; else delete tb.strings[key][l]; td.className = i.value ? "" : "missing"; h.changed(`${key} in ${l}`, true); };
        i.onchange = () => h.changed(`${key} in ${l}`, false);
        td.append(i); tr.append(td);
      }
      const del = el("td"), rm = el("button", "x", "×"); rm.title = "remove this key"; rm.setAttribute("aria-label", `Remove ${key}`);
      rm.onclick = () => { delete tb.strings[key]; h.changed(`key ${key} removed`, false); render(); };
      del.append(rm); tr.append(del); table.append(tr);
    }
    body.append(table);
    const n = Object.keys(tb.strings).length;
    note.textContent = !tb.languages.length ? "No language yet: + Language (en first: the words used where another language has none)." : n ? "A Canvas Text or Button names a key in its Inspector (Localized key). Empty cells (amber): the first language's words are shown." : "No key yet: + Key, then name it from a Canvas Text.";
  };
  let open = false;
  const KEY = "pk-edit-locale";
  const place = dockable({
    id: "localization", label: "Localization", box, handle: hd, dock: () => h.dock?.() ?? null,
    defaults: () => ({ x: Math.max(8, innerWidth - 520 - 330), y: 110, w: 520, h: 340 }),
    onClose: () => toggle(false),
  });
  const toggle = (on = !open) => {
    const was = open; open = on; box.classList.toggle("on", on);
    if (on && !was) { place.show(); render(); } else if (!on && was) { place.hide(); }
    try { sessionStorage.setItem(KEY, open ? "1" : "0"); } catch { /* not kept */ }
  };
  x.onclick = () => toggle(false);
  try { if (sessionStorage.getItem(KEY) === "1") setTimeout(() => toggle(true), 300); } catch { /* closed */ }
  return { toggle, isOpen: () => open, refresh: () => { if (open) render(); } };
}
