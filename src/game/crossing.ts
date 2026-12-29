import type { Join } from "../data";
import type { Point } from "./cameras";

/** From the grid of one place to that of the place next door. */
export class Crossing {
  readonly turn: number;
  constructor(private readonly join: Join) { this.turn = join.turn; }
  spot(p: Point): Point {
    const { turn, shift: [e, n, h] } = this.join, x = p.e - e, y = p.n - n, c = Math.cos(turn), s = Math.sin(turn);
    return { e: x * c + y * s, n: y * c - x * s, h: p.h - h };
  }
}
