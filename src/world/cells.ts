import * as T from "three";

/** A square of the map and how to build it, in small steps so that no frame waits for all of it. Metres, at its middle. */
export interface Cell { e: number; n: number; build: () => Generator<void, T.Object3D> }

const AHEAD = 150, BEHIND = 400;              // metres past where it can be seen: built from here, thrown away from there
const CALM = 2, HURRY = 14;                   // milliseconds of building in a frame: while riding, and behind the loading screen

/** Keeps only the squares near the rider, so a bigger map costs no more memory and no longer start. */
export class Cells {
  readonly group = new T.Group();
  private readonly built = new Map<Cell, T.Object3D>();
  private work?: { cell: Cell; steps: Generator<void, T.Object3D> };

  /** free gives back what a square alone used. */
  constructor(private readonly all: Cell[], private readonly free: (o: T.Object3D) => void) {}

  /** Returns true once every square that can be seen stands. */
  update(e: number, n: number, reach: number, hurry: boolean): boolean {
    const far = (c: Cell) => Math.hypot(c.e - e, c.n - n);
    for (const [c, o] of this.built) {
      const d = far(c);
      o.visible = d < reach;
      if (d > reach + BEHIND) { this.group.remove(o); this.free(o); this.built.delete(c); }
    }
    if (this.work && far(this.work.cell) > reach + BEHIND) this.work = undefined;
    const end = performance.now() + (hurry ? HURRY : CALM);
    do {
      if (!this.work) {
        const next = this.all.filter((c) => !this.built.has(c) && far(c) < reach + AHEAD).sort((a, b) => far(a) - far(b))[0];
        if (!next) return true;
        this.work = { cell: next, steps: next.build() };
      }
      const { cell, steps } = this.work, step = steps.next();
      if (step.done) { step.value.visible = far(cell) < reach; this.group.add(step.value); this.built.set(cell, step.value); this.work = undefined; }
    } while (performance.now() < end);
    return !this.all.some((c) => !this.built.has(c) && far(c) < reach);
  }
}
