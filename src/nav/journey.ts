import type { Bike } from "../bike/physics";
import type { Index, WorldFile } from "../data";
import type { Land } from "../game/lands";

/** Where to ride to: a point on the grid of a place. Without a name it is a spot on the road. */
export interface Goal { name: string; place: string; e: number; n: number }
/** One way of getting to a place: the places it leads through, and the metres between its first and its last join. */
export interface Way { legs: string[]; middle: number; name: string }

/** The ride from place to place. Inside a place Nav finds the way; this knows which place comes next. */
export class Journey {
  goal?: Goal;
  private way?: Way;
  /** Metres from the last join to the goal. */
  private last = 0;

  constructor(private readonly world: WorldFile, private readonly index: Index) {}

  site(id: string) { return this.world.places.find((p) => p.id === id)!; }

  /** Every way from one place to another, without going round in circles. */
  ways(from: string, to: string): Way[] {
    const out: Way[] = [], known = new Set(this.index.places.map((p) => p.id));
    const go = (legs: string[], middle: number) => {
      const id = legs[legs.length - 1], { doors } = this.site(id), before = legs[legs.length - 2];
      if (id === to) { out.push({ legs, middle, name: this.index.trips.find((t) => legs.length > 1 && legs.every((l) => t.legs.includes(l)))?.name ?? "" }); return; }
      for (const next of Object.keys(doors)) {
        if (!known.has(next) || legs.includes(next)) continue;
        const across = before ? doors[before].to[next][0] : 0;
        if (before && across < 100) continue;                              // both roads leave from the same spot: they meet each other directly
        go([...legs, next], middle + across);
      }
    };
    go([from], 0);
    return out;
  }

  start(goal: Goal, way: Way, last: number) { this.goal = goal; this.way = way; this.last = last; }
  stop() { this.goal = this.way = undefined; }

  /** The place that follows this one on the ride. */
  after(id: string) { const l = this.way?.legs ?? []; return l.includes(id) ? l[l.indexOf(id) + 1] : undefined; }

  /** Point the way in the place the rider is in now. */
  lead(land: Land, bike: Bike) {
    const { goal } = this;
    if (!goal) return;
    if (goal.place === land.id) { land.nav.start(goal.name, land.nav.nearest(goal.e, goal.n).node, bike); return; }
    if (!this.after(land.id)) this.way = this.ways(land.id, goal.place).sort((a, b) => a.middle - b.middle)[0];
    const next = this.after(land.id), road = next && land.road(next);
    if (!next || !road) { this.stop(); return; }
    // From the join on: the places in between, then the rest.
    const l = this.way!.legs.slice(this.way!.legs.indexOf(land.id));
    let rest = this.last;
    for (let i = 1; i < l.length - 1; i++) rest += this.site(l[i]).doors[l[i - 1]].to[l[i + 1]][0];
    land.nav.start(goal.name, land.nav.node(road, road.length), bike, rest - road.length);
  }
}
