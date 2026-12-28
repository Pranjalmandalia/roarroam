import type { ViewFile } from "../data";
import type { Route } from "./route";

export interface View { way: Route; at: number; name: string; named: boolean; e: number; n: number; h: number; target: { e: number; n: number; h: number } }

const SOON = 4.2, LATE = 5, LEAST = 7;                         // seconds before and after the spot, metres added to both

/** Places with a wide view to one side. Auto ride looks that way while it goes by. */
export class Views {
  readonly all: View[];
  constructor(ways: Route[], file: ViewFile) {
    this.all = file.views.map((v) => {
      const way = ways[v.street === undefined ? 0 : v.street + 1], q = way.at(v.at_m);
      return { way, at: v.at_m, name: v.name, named: v.named, e: q.e, n: q.n, h: q.h, target: { e: v.target[0], n: v.target[1], h: v.target[2] } };
    });
  }

  /** The view being passed. facing: above 0 when riding the way the road is measured. */
  here(way: Route, s: number, facing: number, speed: number): View | undefined {
    return this.all.find((v) => { const far = (v.at - s) * Math.sign(facing); return v.way === way && far < speed * SOON + LEAST && far > -speed * LATE - LEAST; });
  }
}
