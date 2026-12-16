// Kit. A playable's stages: each a name and what puts the game there (a tutorial step, the win end card, the fail one,
// a camera move), so the director jumps to one in the play-test (its Jump menu, editor/playbar.ts; every phone of the
// device page, editor/devicehost.ts) instead of playing up to it, and the milestone review's evidence states reach it by
// name (`await pk.stages.go("Win card")`). The project adds them after its start, in dev only when they are cheats:
//   if (import.meta.env.DEV) s.stages.add("Win card", () => game.win());
// A stage of the same name replaces the earlier one.
export type StageRun = () => void | Promise<void>;

export class Stages {
  private all: { name: string; run: StageRun }[] = [];
  /** called after each add (the play-test's menu lists them again) */
  onChange: (() => void) | null = null;

  add(name: string, run: StageRun) {
    const i = this.all.findIndex((s) => s.name === name);
    if (i >= 0) this.all[i] = { name, run }; else this.all.push({ name, run });
    this.onChange?.();
  }
  names(): string[] { return this.all.map((s) => s.name); }
  /** the game put at that stage; false when the project has none of that name */
  async go(name: string): Promise<boolean> {
    const s = this.all.find((x) => x.name === name);
    if (!s) { console.warn(`[stages] no stage ${name} (${this.names().join(", ") || "none added"})`); return false; }
    await s.run();
    return true;
  }
}
