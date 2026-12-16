// Kit. Localization (Unity's Localization package, its String Table, as a playable needs it): assets/strings.json holds
// the languages and, for each key, its words in each; a screen UI text names a key (ui.json `key`) and shows the words of
// the language the page plays in: `?lang=vi` (the play-test, a store page's link), else the phone's language when the
// table has it, else the table's first. A project without the file shows its texts as written.
export interface StringsFile { languages: string[]; strings: Record<string, Record<string, string>> }

// (found from the project's root on the dev server and in the build: no import to add in a project)
const found = Object.values(import.meta.glob("/assets/strings.json", { import: "default", eager: true }))[0] as StringsFile | undefined;
let table: StringsFile = found && Array.isArray(found.languages) ? found : { languages: [], strings: {} };
let picked: string | null = null;
const listeners = new Set<() => void>();

/** the language the page shows now */
export function lang(): string {
  if (picked && table.languages.includes(picked)) return picked;
  const asked = typeof location !== "undefined" ? new URLSearchParams(location.search).get("lang") : null;
  if (asked && table.languages.includes(asked)) return asked;
  const phone = typeof navigator !== "undefined" ? (navigator.languages ?? [navigator.language]).map((l) => l.toLowerCase()) : [];
  for (const l of phone) { const hit = table.languages.find((x) => x.toLowerCase() === l || x.toLowerCase() === l.split("-")[0]); if (hit) return hit; }
  return table.languages[0] ?? "";
}
/** the words of `key` in the language now (missing there: the first language's, else `fallback`) */
export function t(key: string, fallback = ""): string {
  const row = table.strings[key]; if (!row) return fallback;
  return row[lang()] ?? row[table.languages[0]] ?? fallback;
}
/** the table (the editor's Localization window edits it in place) */
export function strings(): StringsFile { return table; }
/** dev only: the table replaced (an undo) or the language picked (the editor's preview), every text shown again */
export function setStrings(f: StringsFile | null) { table = f && Array.isArray(f.languages) ? f : { languages: [], strings: {} }; for (const l of listeners) l(); }
export function pickLang(l: string | null) { picked = l; for (const f of listeners) f(); }
/** told when the table or the language changes (the screen UI lays its texts out again) */
export function onStrings(f: () => void) { listeners.add(f); }
