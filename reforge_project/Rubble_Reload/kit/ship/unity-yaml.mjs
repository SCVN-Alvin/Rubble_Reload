// unity-yaml.mjs — a Unity serialised asset (a .prefab, .mat, .unity) read as data: the `--- !u!<class> &<fileID>`
// documents, each a mapping in the YAML subset Unity writes (block mappings, sequences at their key's indent, flow
// mappings like {x: 0, y: 1} and {fileID: 0, guid: …}, one Unity wrapped onto the next line too, plain scalars).
// Numbers come back as numbers, a fileID too long for one as its digits; nothing is written.
// usage (to look at one): node kit/ship/unity-yaml.mjs <file> [class name] [--keys]
import fs from "node:fs";

/** the asset's documents: { classId, fileId, type (GameObject, Transform, ParticleSystem…), body } */
export function parseUnityYaml(text) {
  const docs = [];
  const parts = text.split(/^--- !u!(\d+) &(-?\d+)[^\n]*$/m);
  for (let i = 1; i < parts.length; i += 3) {
    // a long flow mapping Unity wrapped ("{fileID: …, guid: …," then "type: 3}" a line below) joined back into one line
    // (Tyler's, editor/particles-align: also inside a sequence entry, "- {fileID: …,")
    const open = (s) => (s.match(/\{/g)?.length ?? 0) - (s.match(/\}/g)?.length ?? 0), flow = [];
    for (const l of parts[i + 2].split("\n").filter((l) => l.trim() && !l.startsWith("%"))) {
      if (flow.length && open(flow[flow.length - 1]) > 0) flow[flow.length - 1] += " " + l.trim(); else flow.push(l);
    }
    const raw = flow.map((l) => ({ ind: l.length - l.trimStart().length, text: l.trim() }));
    // a long value Unity wraps onto more deeply indented lines ("…OnboardingManager," then "Assembly-CSharp") is one
    // value: joined, or the rest of the document was cut off (006's prefab placements lost their source)
    const lines = [];
    for (const l of raw) {
      const prev = lines[lines.length - 1], pv = prev && /^(- )?[^\s{][^:]*: (.+)$/.exec(prev.text);
      if (prev && pv && l.ind > prev.ind + (prev.text.startsWith("- ") ? 2 : 0) && !l.text.startsWith("- ") && (!/^[\w.\[\]]+:( |$)/.test(l.text) || /^[{\[]/.test(pv[2])) && (!/^[{\[]/.test(pv[2]) || (pv[2].split("{").length > pv[2].split("}").length || pv[2].split("[").length > pv[2].split("]").length))) { prev.text += " " + l.text; continue; }
      lines.push(l);
    }
    if (!lines.length) continue;
    const [value] = parseNode(lines, 0, lines[0].ind);
    const type = Object.keys(value)[0];
    docs.push({ classId: Number(parts[i]), fileId: parts[i + 1], type, body: value[type] ?? {} });
  }
  return docs;
}

function scalar(s) {
  if (s === "") return null;
  if (s.startsWith("{") && s.endsWith("}")) {
    const o = {}, inner = s.slice(1, -1).trim();
    if (!inner) return o;
    for (const part of inner.split(/,\s*/)) { const k = part.indexOf(":"); o[part.slice(0, k).trim()] = scalar(part.slice(k + 1).trim()); }
    return o;
  }
  if (s === "[]") return [];
  if (/^-?\d{16,}$/.test(s)) return s; // a fileID: more digits than a number keeps exactly
  // a guid stays text: Unity's built-in assets' 0000000000000000e000000000000000 read as a number was 0 (S6a, 2026-11-02)
  if (/^[0-9a-f]{32}$/i.test(s)) return s;
  if (/^-?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return Number(s);
  if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"'))) return s.slice(1, -1);
  return s;
}
const keyOf = (text) => { const i = text.indexOf(": "); return i < 0 ? (text.endsWith(":") ? [text.slice(0, -1), ""] : [text, null]) : [text.slice(0, i), text.slice(i + 2)]; };

function parseNode(lines, i, indent) {
  return lines[i].text.startsWith("- ") || lines[i].text === "-" ? parseSeq(lines, i, indent) : parseMap(lines, i, indent);
}
function parseMap(lines, i, indent) {
  const o = {};
  while (i < lines.length && lines[i].ind === indent && !lines[i].text.startsWith("- ")) {
    const [k, rest] = keyOf(lines[i].text);
    i++;
    if (rest) { o[k] = scalar(rest); continue; }
    if (i < lines.length && lines[i].ind > indent) [o[k], i] = parseNode(lines, i, lines[i].ind);
    else if (i < lines.length && lines[i].ind === indent && lines[i].text.startsWith("- ")) [o[k], i] = parseSeq(lines, i, indent);
    else o[k] = null;
  }
  return [o, i];
}
function parseSeq(lines, i, indent) {
  const a = [];
  while (i < lines.length && lines[i].ind === indent && lines[i].text.startsWith("- ")) {
    const item = lines[i].text.slice(2);
    const [, rest] = keyOf(item);
    if (rest !== null && !item.startsWith("{")) { lines[i] = { ind: indent + 2, text: item }; const [v, j] = parseMap(lines, i, indent + 2); a.push(v); i = j; }
    else { a.push(scalar(item)); i++; }
  }
  return [a, i];
}

if (process.argv[1] && import.meta.filename === fs.realpathSync(process.argv[1])) {
  const [file, cls] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const docs = parseUnityYaml(fs.readFileSync(file, "utf8")).filter((d) => !cls || d.type === cls);
  if (process.argv.includes("--keys")) for (const d of docs) console.log(d.type, d.fileId, Object.keys(d.body).join(" "));
  else console.log(JSON.stringify(docs, null, 1));
}
