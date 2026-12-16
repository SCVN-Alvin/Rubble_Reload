// soundmap.mjs — which sound plays on which action, and how often (S9 part 4, D-124: video was the study's weakest part;
// the models take no audio). From a logged playback (play.mjs: every buffer start with its buffer's own id, the page's
// inputs, the player's marks): each sound's count, length and regular interval, and what each start follows within
// 400 ms (a tap, a key, a mark) or "by itself" (the game's own timing: a loop, a timer, a reward that lands later).
// Written as sounds.md beside the clip, so a study reads "s3 (0.15 s) after a tap, s1 every 0.5 s" instead of guessing.
const PAIR_MS = 400;

const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const word = (i) => (i.type === "pointerdown" ? "a tap" : i.type === "keydown" ? `the key ${i.key ?? ""}`.trim() : i.type);
const clock = (ms) => { const s = Math.max(0, ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${(s % 60).toFixed(2).padStart(5, "0")}`; };

/** starts: [{ t, id, key?, dur, loop? }] · inputs: [{ t, type, x?, y?, key? }] · timeline: [{ t, what }] (one clock, ms) */
export function soundMap({ starts = [], inputs = [], timeline = [], t0 = 0 }) {
  const acts = [...inputs.filter((i) => i.type === "pointerdown" || i.type === "keydown").map((i) => ({ t: i.t, what: word(i) })), ...timeline.filter((m) => m.what && !/^(start|stop)\b/.test(m.what)).map((m) => ({ t: m.t, what: `“${m.what}”` }))].sort((a, b) => a.t - b.t);
  const pairs = [];
  for (const s of starts) {
    const before = acts.filter((a) => a.t <= s.t && s.t - a.t <= PAIR_MS).pop();
    if (before) pairs.push({ t: s.t, sound: s.id, after: before.what, delayMs: Math.round(s.t - before.t) });
  }
  const ids = [...new Set(starts.map((s) => s.id))];
  const sounds = ids.map((id) => {
    const mine = starts.filter((s) => s.id === id).sort((a, b) => a.t - b.t);
    const gaps = mine.slice(1).map((s, i) => s.t - mine[i].t);
    const every = median(gaps);
    const regular = every !== null && gaps.length >= 2 && gaps.filter((g) => Math.abs(g - every) <= 60).length >= gaps.length * 0.6;
    const paired = pairs.filter((p) => p.sound === id);
    const byWhat = Object.entries(paired.reduce((m, p) => ({ ...m, [p.after.replace(/^“.*”$/, "a mark")]: (m[p.after.replace(/^“.*”$/, "a mark")] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
    const after = paired.length >= Math.max(1, mine.length * 0.5) && byWhat.length ? `after ${byWhat[0][0]}` : "by itself";
    return { id, key: mine.find((s) => s.key)?.key ?? null, dur: mine[0].dur ?? null, loop: !!mine[0].loop, count: mine.length, first: mine[0].t, everyMs: regular ? Math.round(every) : null, after, delayMs: median(paired.map((p) => p.delayMs)) };
  }).sort((a, b) => a.first - b.first);
  const lines = sounds.map((s) => `| ${s.id}${s.key ? ` (${s.key})` : ""} | ${s.dur !== null ? `${+s.dur.toFixed(2)} s` : "?"}${s.loop ? ", loops" : ""} | ${s.count} | ${clock(s.first - t0)} | ${s.everyMs !== null ? `every ${(s.everyMs / 1000).toFixed(1)} s` : "irregular"} | ${s.after}${s.after !== "by itself" && s.delayMs !== null ? ` (+${s.delayMs} ms)` : ""} |`);
  const markdown = `# Sounds and what they follow\n\nEach sound is one buffer (the same id each time it plays). "After" is what a start follows within ${PAIR_MS} ms most of the time; "by itself" is the game's own timing.\n\n| Sound | Length | Plays | First | Rhythm | After |\n|---|---|---|---|---|---|\n${lines.join("\n")}\n\n## Each sound after an action\n\n${pairs.map((p) => `- ${clock(p.t - t0)} ${p.sound} after ${p.after} (+${p.delayMs} ms)`).join("\n") || "- none"}\n`;
  return { sounds, pairs, markdown };
}
