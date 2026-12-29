import { handheld } from "../input/touch";
import { detail } from "../world/ground";

// Pixel ratio, how much of the world is left out, and whether things cast shadows.
type Step = [pixels: number, left: number, shadows: boolean];
const STEPS: Step[] = handheld
  ? [[2, 0, true], [1.7, 0, true], [1.4, 0, true], [1.4, 1, true], [1.2, 1, true], [1.1, 2, true], [0.9, 2, false]]
  : [[1.5, 0, true], [1.2, 0, true], [1, 1, true], [0.9, 1, true], [0.8, 2, true], [0.65, 2, false]];
const MOST = 2.6e6;                         // pixels drawn in a frame at the very most, however large the window
const SLOW = 1 / 34, EASY = 1 / 50;
const SMOOTH = 1 / 45;                      // below this a softer picture is worth it, but nothing is left out of the world for it
const TRIES = 3, REST = 240;                // steps down without gain before giving up, and seconds until the next attempt

/** Keeps the game above 30 frames a second by drawing less, one step at a time, and counts the frames. */
export class Quality {
  step = 0;
  private usual = 1 / 60;
  private slow = 0;
  private easy = 0;
  private floor = 0;
  private tried = false;
  /** Where the present run of steps down began. */
  private began?: { step: number; usual: number };
  private rest = 0;
  private frames = 0;
  private since = performance.now();

  constructor(private readonly changed: () => void) { detail.level = STEPS[0][1]; }

  get pixels() { return Math.min(devicePixelRatio, STEPS[this.step][0], Math.max(1, Math.sqrt(MOST / (innerWidth * innerHeight)))); }
  get shadows() { return STEPS[this.step][2]; }

  set(step: number) { this.step = step; detail.level = STEPS[step][1]; this.slow = this.easy = 0; this.usual = 1 / 45; this.changed(); }

  /** Feed with the time of every frame ridden. */
  pace(dt: number) {
    if (document.hidden) return;
    // One long frame, while new land loads, is a hitch and not a slow computer.
    this.usual += (Math.min(dt, this.usual * 1.6) - this.usual) * 0.05;
    const softer = this.step < STEPS.length - 1 && STEPS[this.step + 1][1] === STEPS[0][1];
    this.slow = this.usual > (softer ? SMOOTH : SLOW) ? this.slow + dt : 0;
    this.easy = this.usual < EASY ? this.easy + dt : 0;
    this.rest -= dt;
    if (this.slow > 2 && this.rest <= 0) this.less();
    else if (this.step > 0 && this.easy > (this.step > this.floor ? 6 : 60)) { this.began = undefined; this.set(this.step - 1); this.tried = true; }      // more detail again; if that proved too much before, wait longer
  }

  private less() {
    this.began ??= { step: this.step, usual: this.usual };
    // Some phones are held at 30 frames a second to save power. Drawing less is no help there, so the detail comes back.
    if ((this.step - this.began.step >= TRIES || this.step === STEPS.length - 1) && this.usual > this.began.usual * 0.88) { this.rest = REST; this.set(this.began.step); this.began = undefined; return; }
    if (this.step === STEPS.length - 1) return;
    if (this.tried) this.floor = this.step + 1;
    this.tried = false; this.set(this.step + 1);
  }

  /** Frames a second, twice a second. */
  count(now: number, show: (fps: number) => void) {
    this.frames++;
    if (now - this.since < 500) return;
    show(Math.round((this.frames * 1000) / (now - this.since)));
    this.since = now; this.frames = 0;
  }
}
