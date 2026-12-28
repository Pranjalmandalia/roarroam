import * as T from "three";
import type { FunFile } from "../data";
import type { Route } from "./route";
import { Stall } from "./stall";

const REACH = 16, SEEN = 420;

export interface Stop { way: Route; at: number; left: boolean; name: string; real: boolean; dish: FunFile["dishes"][string]; e: number; n: number; h: number; stall?: Stall }

/** All the food stops of a route. A stall is only built once the rider comes near it. */
export class Stops {
  readonly group = new T.Group();
  readonly all: Stop[];

  constructor(ways: Route[], file: FunFile) {
    this.all = file.stops.map((s) => {
      const way = ways[s.street === undefined ? 0 : s.street + 1], q = way.at(s.at_m), left = s.side === "left", off = (left ? -1 : 1) * (q.half + 2.3);
      return { way, at: s.at_m, left, name: s.name, real: s.real, dish: file.dishes[s.dish], e: q.e + q.tn * off, n: q.n - q.te * off, h: q.h };
    });
  }

  /** The stop the bike is standing at. */
  here(way: Route, s: number): Stop | undefined { return this.all.find((o) => o.way === way && Math.abs(o.at - s) < REACH); }

  /** The next stop up the road, how far it is, and whether it is on the rider's left. */
  ahead(way: Route, s: number, facing: number): { stop: Stop; far: number; left: boolean } | undefined {
    let best: { stop: Stop; far: number; left: boolean } | undefined;
    for (const o of this.all) {
      const far = (o.at - s) * facing;
      if (o.way === way && far > REACH && far < 220 && (!best || far < best.far)) best = { stop: o, far, left: o.left === facing > 0 };
    }
    return best;
  }

  update(e: number, n: number, time: number, dt: number) {
    let built = false;
    for (const o of this.all) {
      const near = Math.hypot(o.e - e, o.n - n) < SEEN;
      if (near && !o.stall && !built) { o.stall = new Stall(o); this.group.add(o.stall.group); built = true; }
      if (!o.stall) continue;
      o.stall.group.visible = near;
      if (near) o.stall.update(time, dt);
    }
  }
}
