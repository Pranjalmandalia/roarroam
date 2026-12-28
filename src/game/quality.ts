import { handheld } from "../input/touch";
import { detail } from "../world/ground";

// Pixel ratio, and how much of the world is left out.
const STEPS = handheld ? [[2, 1], [1.6, 1], [1.3, 1], [1.2, 2], [1, 2], [0.75, 2]] : [[1.5, 0], [1.2, 0], [1, 1], [0.8, 1], [0.8, 2], [0.6, 2]];
const MOST = 2.6e6;                         // pixels drawn in a frame at the very most, however large the window
const SLOW = 1 / 34, EASY = 1 / 52;

/** Keeps the game above 30 frames a second by drawing less, one step at a time, and counts the frames. */
export class Quality {
  step = 0;
  private usual = 1 / 60;
  private slow = 0;
  private easy = 0;
  private floor = 0;
  private tried = false;
  private frames = 0;
  private since = performance.now();

  constructor(private readonly changed: () => void) { detail.level = STEPS[0][1]; }

  get pixels() { return Math.min(devicePixelRatio, STEPS[this.step][0], Math.max(1, Math.sqrt(MOST / (innerWidth * innerHeight)))); }
  get shadows() { return STEPS[this.step][1] < 2; }

  set(step: number) { this.step = step; detail.level = STEPS[step][1]; this.slow = this.easy = 0; this.usual = 1 / 45; this.changed(); }

  /** Feed with the time of every frame ridden. */
  pace(dt: number) {
    if (document.hidden) return;
    this.usual += (Math.min(dt, 0.1) - this.usual) * 0.05;
    this.slow = this.usual > SLOW ? this.slow + dt : 0;
    this.easy = this.usual < EASY ? this.easy + dt : 0;
    if (this.slow > 1.2 && this.step < STEPS.length - 1) { if (this.tried) this.floor = this.step + 1; this.set(this.step + 1); this.tried = false; }
    else if (this.step > 0 && this.easy > (this.step > this.floor ? 25 : 120)) { this.set(this.step - 1); this.tried = true; }      // more detail again; if that proved too much before, wait longer
  }

  /** Frames a second, twice a second. */
  count(now: number, show: (fps: number) => void) {
    this.frames++;
    if (now - this.since < 500) return;
    show(Math.round((this.frames * 1000) / (now - this.since)));
    this.since = now; this.frames = 0;
  }
}
