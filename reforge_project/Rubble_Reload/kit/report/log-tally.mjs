// log-tally.mjs — the research numbers from a tracker's log (the lightweight mode's PLAN.md, D-012): entries, logged
// time ("≈ 1 h 10 min" / "≈ 25 min" in an entry's first line) and human interventions ("Human interventions:** N" or "**Interventions:** N", or a
// numbered "1. Will …" list), in total and per group. Lifted from 009's close (≈ 75.8 h, ≥ 115 interventions in 130
// entries). Counts are a floor: interventions written only in prose are not found.
// usage: node log-tally.mjs <PLAN.md> [--groups "M2=^M2,M3=^M3,QA=QA round|^M6-QA1,Hosting=Drive|Demo"] [--who Will]
//   a group is name=regex matched against an entry's title (the second " · " field); first match wins; the rest is "other"
import fs from "node:fs";
import { args } from "../capture/page.mjs";

const { pos: [file], opt } = args();
if (!file) { console.error('usage: node log-tally.mjs <PLAN.md> [--groups "name=regex,..."] [--who Will]'); process.exit(2); }
const s = fs.readFileSync(file, "utf8");
const i = s.indexOf("## Log");
if (i < 0) { console.error("no '## Log' section"); process.exit(1); }
const entries = s.slice(i).split(/\n- (?=\d{4}-\d{2}-\d{2})/).slice(1);
const who = opt.who ?? "Will";
const groups = String(opt.groups ?? "").split(",").filter(Boolean).map((g) => { const [n, ...r] = g.split("="); return [n.trim(), new RegExp(r.join("="))]; });
const minutes = (head) => {
  for (const p of head.split(" · ").slice(2, 4)) {
    const m = p.match(/≈\s*(?:(\d+)\s*h)?\s*(?:(\d+)\s*min)?/);
    if (m && (m[1] || m[2])) return (+(m[1] ?? 0)) * 60 + +(m[2] ?? 0);
  }
  return 0;
};
const interventions = (e) => {
  const n = e.match(/(?:Human i|\*\*I)nterventions:\*\*\s*(\d+)/);
  if (n) return +n[1];
  const m = e.match(/(?:Human i|\*\*I)nterventions:\*\*([\s\S]*)/);
  if (!m || /^\s*none/.test(m[1])) return 0;
  return (m[1].slice(0, 3000).match(new RegExp(`(?:^|\\s)\\d+\\.\\s+(?:${who}|The|A )`, "g")) ?? []).length;
};
const tot = { n: 0, min: 0, hi: 0 }, by = new Map();
for (const e of entries) {
  const head = e.split("\n")[0], title = head.split(" · ")[1] ?? head;
  const g = groups.find(([, r]) => r.test(title))?.[0] ?? "other";
  const row = by.get(g) ?? { n: 0, min: 0, hi: 0 }; by.set(g, row);
  const mn = minutes(head), h = interventions(e);
  row.n++; row.min += mn; row.hi += h; tot.n++; tot.min += mn; tot.hi += h;
}
for (const [g, r] of by) console.log(`${g.padEnd(16)} ${(r.min / 60).toFixed(1).padStart(6)} h  ${String(r.hi).padStart(4)} interventions  ${String(r.n).padStart(4)} entries`);
console.log(`${"total".padEnd(16)} ${(tot.min / 60).toFixed(1).padStart(6)} h  ${String(tot.hi).padStart(4)} interventions  ${String(tot.n).padStart(4)} entries`);
