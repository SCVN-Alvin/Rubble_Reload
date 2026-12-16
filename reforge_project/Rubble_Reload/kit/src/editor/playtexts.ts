// Kit. Dev only: Basic's Texts, in the play-test (Tyler, 2026-11-24, Basic's first package: "chữ hướng dẫn, tiêu đề và
// nút end card, nhãn giá"). The words the game shows on the screen live only while it runs: each element the game
// registered with a text (ui/screenui.ts: 'Drag to Move', the end card's title and button, a project's own) is listed
// with its words; a change shows at once, Keep writes assets/ui.json (the UI tuner's file, the same entry: `text`), and
// Back to the game's own words drops it. The end card's words are listed when the end card is on the screen. Placement,
// size and colour stay the Advanced editor's Canvas.
import { screenUi } from "../ui/screenui";
import { saveUiFile } from "./uitune";

const CSS = `
.pk-texts { position: fixed; z-index: 31; top: 44px; right: 8px; width: 300px; max-height: calc(100% - 60px); display: none; flex-direction: column;
  font: 12px/1.4 system-ui, sans-serif; color: #e8ecef; background: rgba(22, 26, 30, .95); border: 1px solid #3d464f; border-radius: 6px; }
.pk-texts.open { display: flex; }
.pk-texts .hd { display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-bottom: 1px solid #2c333a; } .pk-texts .hd b { flex: 1; }
.pk-texts .bd { overflow: auto; padding: 6px 10px 8px; display: flex; flex-direction: column; gap: 8px; }
.pk-texts .k .l { color: #9aa5b0; font-size: 11px; margin-bottom: 2px; display: flex; justify-content: space-between; gap: 6px; }
.pk-texts .k.moved .l span:first-child { color: #ffd27a; }
.pk-texts .k input { width: 100%; box-sizing: border-box; font: inherit; color: #e8ecef; background: #12161a; border: 1px solid #3d464f; border-radius: 3px; padding: 3px 6px; }
.pk-texts .k .back { background: none; border: 0; color: #8fb8e8; cursor: pointer; font: inherit; font-size: 11px; padding: 0; }
.pk-texts .note { color: #8a96a3; font-size: 11px; }
.pk-texts .cards { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.pk-texts .ft { display: flex; gap: 6px; align-items: center; padding: 6px 10px; border-top: 1px solid #2c333a; } .pk-texts .ft .msg { flex: 1; color: #9aa5b0; font-size: 11px; }
.pk-texts button { font: inherit; color: #e8ecef; background: #2a3138; border: 1px solid #3d464f; border-radius: 3px; padding: 2px 9px; cursor: pointer; }
.pk-texts button.go { background: #c9a54a; border-color: #c9a54a; color: #1b2026; font-weight: 600; } .pk-texts button:disabled { opacity: .45; cursor: default; }
`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

/** the Texts button (for Basic's play bar) and its panel */
/** the playable's stages (the play bar's Jump): an end card's words are listed only while it is on the screen, so the
 * panel can bring one out without playing to the end */
export interface TextStages { names(): string[]; go(name: string): Promise<boolean> }

export function textsButton(stages?: TextStages): HTMLButtonElement {
  if (!document.getElementById("pk-texts-css")) { const s = el("style"); s.id = "pk-texts-css"; s.textContent = CSS; document.head.append(s); }
  const btn = el("button", "", "Texts"); btn.title = "change the words on the screen; Keep writes them to ui.json";
  btn.style.cssText = "width:auto;padding:0 7px;white-space:nowrap"; // "Texts (1)" on one line, as the bar's UI and Device
  const panel = el("div", "pk-texts"), hd = el("div", "hd"), bd = el("div", "bd"), ft = el("div", "ft"); panel.dataset.pkNotap = "";
  const close = el("button", "", "✕"), keep = el("button", "go", "Keep"), msg = el("span", "msg");
  hd.append(el("b", "", "Texts on the screen"), close); ft.append(msg, keep); panel.append(hd, bd, ft);
  for (const t of ["pointerdown", "pointerup", "pointermove", "wheel", "keydown"]) panel.addEventListener(t, (e) => e.stopPropagation());
  document.body.append(panel);
  // the words as the file had them when the play-test started: what Keep compares with
  const kept = new Map<string, string | undefined>();
  for (const [id, e] of Object.entries(screenUi.data.elements)) kept.set(id, e.text);
  const moved = () => [...screenUi.regs.keys()].filter((id) => (screenUi.data.elements[id]?.text) !== kept.get(id));
  const showState = () => { const n = moved().length; keep.disabled = !n; msg.textContent = n ? `${n} changed, not kept yet` : "the words the game started with"; btn.textContent = n ? `Texts (${n})` : "Texts"; };
  const setText = (id: string, v: string | undefined) => {
    const r = screenUi.regs.get(id); if (!r) return;
    const e = (screenUi.data.elements[id] ??= {});
    if (v === undefined || (!r.made && v === (r.text0 ?? ""))) delete e.text; else e.text = v;
    if (r.made) screenUi.make(id); else screenUi.apply(id);
  };
  let sig = "";
  const build = () => {
    const regs = [...screenUi.regs.values()].filter((r) => r.textEl);
    sig = regs.map((r) => r.id).join("|");
    bd.replaceChildren();
    if (!regs.length) bd.append(el("div", "note", "No words on the screen right now."));
    for (const r of regs) {
      const row = el("div", "k"), l = el("div", "l"), input = el("input") as HTMLInputElement, back = el("button", "back", "the game's own");
      const now = () => screenUi.data.elements[r.id]?.text ?? r.text0 ?? "";
      input.value = now();
      back.title = `back to the words the game's code writes: "${r.text0 ?? ""}"`;
      l.append(el("span", "", r.label.replace(/^'(.*)'$/, "$1")), back);
      row.append(l, input);
      const mark = () => { row.classList.toggle("moved", screenUi.data.elements[r.id]?.text !== kept.get(r.id)); back.style.visibility = screenUi.data.elements[r.id]?.text !== undefined && !r.made ? "" : "hidden"; };
      input.oninput = () => { setText(r.id, input.value); mark(); showState(); };
      back.onclick = () => { setText(r.id, undefined); input.value = now(); mark(); showState(); };
      mark(); bd.append(row);
    }
    // the end cards: brought out here, their words then listed (Tyler, 2026-11-24: the end card's words needed a play to
    // the end first)
    const cards = (stages?.names() ?? []).filter((n) => /card|end/i.test(n));
    if (cards.length) {
      const row = el("div", "cards"); row.append(el("span", "note", "Show:"));
      for (const n of cards) {
        const b = el("button", "", n); b.title = `bring out ${n} now, to change its words`;
        b.onclick = () => { b.disabled = true; void stages!.go(n).then(() => setTimeout(() => build(), 900)); };
        row.append(b);
      }
      bd.append(row);
    } else if (regs.length) bd.append(el("div", "note", "The end card's words show here when it is on the screen."));
  };
  // an element that comes or goes (the end card) changes the list
  setInterval(() => { if (!panel.classList.contains("open")) return; const s = [...screenUi.regs.values()].filter((r) => r.textEl).map((r) => r.id).join("|"); if (s !== sig) build(); }, 500);
  const toggle = (v = !panel.classList.contains("open")) => {
    panel.classList.toggle("open", v); btn.style.background = v ? "#c9a54a" : ""; btn.style.color = v ? "#1b2026" : "";
    if (v) { build(); showState(); }
  };
  btn.onclick = () => toggle(); close.onclick = () => toggle(false);
  keep.onclick = async () => {
    keep.disabled = true; msg.textContent = "keeping…";
    const r = await saveUiFile();
    if (!r.ok) { msg.textContent = `not kept: ${r.error}`; keep.disabled = false; return; }
    for (const id of screenUi.regs.keys()) kept.set(id, screenUi.data.elements[id]?.text);
    msg.textContent = "kept in ui.json"; build(); showState();
  };
  showState();
  return btn;
}
