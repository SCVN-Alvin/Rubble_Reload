// benchmarks.mjs — QA's feel standards for one game, from the newest `benchmarks/*.json` beside the game packs (V1b
// task 2; the first file is Ryan's Benchmark Gallery, 104 playables QA holds up, D-137). It prints, in Markdown: the
// game's own standards (gold = the team's, title = the game's), the playables QA held this game's playables to (by how
// often), the gold standards of its genre and the record of each reference the brief names, each with whether a game
// pack studied it (its folder) and what it was built from. QA citations say what reviewers hold up, not what spends.
// usage: node kit/report/benchmarks.mjs --packs <game packs folder> --game <pack id or game name> [--ref 002,013] [--genre "Arcade idle"] [--out <file.md>]
//   --out also writes the Markdown to that file (its folder made if missing)
import fs from "node:fs";
import path from "node:path";

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
const pad = (n) => (/^\d+$/.test(n) ? n.padStart(3, "0") : n);
const titleOf = (cite) => cite.replace(/\s+\S+$/, "");

/** the newest benchmark file in <packs>/benchmarks (by name: each starts with its date) */
function newest(packs) {
  const dir = path.join(packs, "benchmarks");
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort() : [];
  return files.length ? path.join(dir, files.at(-1)) : null;
}

/** the pack's study folder of a playable (`studies/p026long/` for 026), or null */
function study(packs, pack, number) {
  if (!pack || !/^\d+$/.test(number)) return null;
  const dir = path.join(packs, pack, "studies");
  const hit = fs.existsSync(dir) && fs.readdirSync(dir).find((f) => new RegExp(`^p${pad(number)}(?!\\d)`).test(f));
  return hit ? `${pack}/studies/${hit}/` : null;
}

export function benchmarks({ packs, game, refs = [], genre }) {
  const file = newest(packs);
  if (!file) throw new Error(`no benchmarks in ${path.join(packs, "benchmarks")}`);
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  const all = data.benchmarks ?? [];
  const aliases = data.aliases ?? {};
  // the game's names: its records' names (matched by pack id or name) and the names QA gives it elsewhere
  const names = new Set(all.filter((b) => b.pack === game || norm(b.game) === norm(game)).map((b) => b.game));
  for (const [alias, real] of Object.entries(aliases)) if (names.has(real)) names.add(alias);
  const name = [...names].find((n) => !aliases[n]) ?? game;
  const ofGame = (b) => names.has(b.game);
  const forGame = (b) => (b.cited_by ?? []).filter((c) => names.has(titleOf(c)));

  const line = (b, extra = "") => {
    const where = study(packs, b.pack, b.number);
    const built = b.slack?.based_on ? ` · built from ${b.slack.based_on}` : "";
    const level = b.level || "untiered";
    const ext = b.external ? " · an outside game" : "";
    const out = [`- ${b.game}${b.number ? ` ${b.number}` : ""} · ${level}${ext} · ${b.cites} QA citations${extra} · ${where ? `studied: \`${where}\`` : "not studied"}${built}`];
    if (b.copy?.length) out.push(`  - QA copies: ${b.copy.join("; ")}`);
    for (const q of (b.quotes ?? []).slice(0, 3)) out.push(`  - QA wrote: "${q}"`);
    return out.join("\n");
  };
  const list = (rows) => (rows.length ? rows.join("\n") : "- none");

  const own = all.filter((b) => ofGame(b) && b.level).sort((a, b) => (a.level === b.level ? b.cites - a.cites : a.level === "golden" ? -1 : 1));
  const held = all.map((b) => ({ b, c: forGame(b) })).filter((x) => x.c.length).sort((x, y) => y.c.length - x.c.length || y.b.cites - x.b.cites).slice(0, 12);
  const genres = all.filter(ofGame).map((b) => b.genre).filter(Boolean);
  const g = genre ?? genres.sort((a, b) => genres.filter((x) => x === b).length - genres.filter((x) => x === a).length)[0];
  const gold = g ? all.filter((b) => b.genre === g && b.level === "golden") : [];
  const named = refs.map((r) => {
    const b = all.find((x) => ofGame(x) && pad(x.number) === pad(r));
    return b ? line(b, b.cited_by?.length ? ` · cited for ${b.cited_by.join(", ")}` : "") : `- ${name} ${pad(r)}: no record (QA has not cited it)`;
  });

  return [
    `# Benchmarks for ${name} (${data.source ?? path.basename(file)}, data ${data.data ?? "?"})`,
    "",
    "## How to read this",
    "",
    "QA's standards: the playables reviewers name when they ask for a fix (\"match 026's selling speed\"). They say what QA holds up as the feel, not what the networks spend on (the pack's rankings say that). A studied one is read from its study; one not studied is read from its Luna build when the brief turns on it.",
    "",
    `## This game's standards (gold: the team's; title: ${name}'s own)`,
    "",
    list(own.map((b) => line(b))),
    "",
    `## What QA held ${name}'s playables to (most cited first)`,
    "",
    list(held.map(({ b, c }) => line(b, ` · cited for ${c.join(", ")}`))),
    "",
    `## Gold standards of the genre (${g ?? "no genre known: pass --genre"})`,
    "",
    list(gold.map((b) => line(b))),
    "",
    "## The references the brief names",
    "",
    list(named),
    "",
  ].join("\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const opt = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith("--")) opt[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
  if (typeof opt.packs !== "string" || typeof opt.game !== "string") {
    console.error('usage: node kit/report/benchmarks.mjs --packs <game packs folder> --game <pack id or game name> [--ref 002,013] [--genre "Arcade idle"] [--out <file.md>]');
    process.exit(2);
  }
  try {
    const md = benchmarks({ packs: opt.packs, game: opt.game, refs: typeof opt.ref === "string" ? opt.ref.split(",").map((s) => s.trim()).filter(Boolean) : [], genre: typeof opt.genre === "string" ? opt.genre : undefined });
    if (typeof opt.out === "string") { fs.mkdirSync(path.dirname(opt.out), { recursive: true }); fs.writeFileSync(opt.out, md); }
    process.stdout.write(md);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
