// Kit (new in 003, M6, D-059 2). Whether the ad is in the background: the page hidden (a tab or the app switched away),
// the page being left, or an MRAID container saying it is not viewable. While it is, the project stops its game clock
// and silences its audio; `onChange` tells it when the state flips.
export class Lifecycle {
  private hidden = false;
  private notViewable = false;

  constructor(private onChange: (paused: boolean) => void) {
    const sync = () => this.set(document.hidden, this.notViewable);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pagehide", () => this.set(true, this.notViewable));
    window.addEventListener("pageshow", sync);
    const mraid = (window as unknown as { mraid?: { addEventListener(e: string, f: (v: boolean) => void): void; isViewable?(): boolean } }).mraid;
    if (mraid) {
      mraid.addEventListener("viewableChange", (viewable: boolean) => this.set(this.hidden, !viewable));
      if (mraid.isViewable && !mraid.isViewable()) this.notViewable = true;
    }
    this.hidden = document.hidden;
  }

  /** the ad is in the background: no game time passes, no sound plays */
  get paused() { return this.hidden || this.notViewable; }

  private set(hidden: boolean, notViewable: boolean) {
    const was = this.paused;
    this.hidden = hidden; this.notViewable = notViewable;
    if (this.paused !== was) this.onChange(this.paused);
  }
}
