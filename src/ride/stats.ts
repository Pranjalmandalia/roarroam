import type { Bike } from "../bike/physics";
import type { Route } from "../world/route";
import type { Sign } from "../data";

/** What happened on this ride. Kept in the browser only. */
export class Stats {
  distance = 0; climb = 0; seconds = 0; top = 0; hairpins = 0; plates = 0; honks = 0; from = ""; to = "";
  private last = 0;
  private height = 0;
  private pins: number[] = [];
  private readonly passed = new Set<number>();
  private route!: Route;
  private town = "";

  /** Ride in another place; what was counted so far stays. */
  enter(route: Route, town: string, signs: Sign[]) {
    this.route = route; this.town = town; this.passed.clear(); this.last = NaN; this.low = Infinity; this.high = -Infinity;
    this.pins = signs.filter((s) => s.street === undefined && s.type.startsWith("hairpin") && s.feature_at_m !== undefined).map((s) => s.feature_at_m!);
  }

  private where(b: Bike): string {
    if (!b.way.long) return b.way.file.name || this.town;
    const near = b.way.file.places.reduce((a, p) => Math.abs(p.at_m - b.s) < Math.abs(a.at_m - b.s) ? p : a);
    return Math.abs(near.at_m - b.s) < 700 ? near.name : b.way === this.route ? `km ${(b.s / 1000).toFixed(1)}` : b.way.file.name;
  }

  /** The stretch of the main road covered on this ride. */
  low = Infinity; high = -Infinity;

  reset(b: Bike) {
    this.distance = this.climb = this.seconds = this.top = this.hairpins = this.plates = this.honks = 0;
    this.from = this.to = this.where(b); this.last = b.way === this.route ? b.s : NaN; this.low = Infinity; this.high = -Infinity; this.height = b.h; this.passed.clear();
  }

  /** The bike was put back on the road: carry on from there without counting the hop. */
  moved(b: Bike) { this.last = b.way === this.route ? b.s : NaN; this.height = b.h; }

  update(b: Bike, dt: number) {
    const main = b.way === this.route;
    this.distance += b.speed * dt;
    if (main) { this.low = Math.min(this.low, b.s); this.high = Math.max(this.high, b.s); }
    for (const p of this.pins) if (main && (this.last - p) * (b.s - p) <= 0 && b.s !== this.last && !this.passed.has(p)) { this.passed.add(p); this.hairpins++; }
    this.last = main ? b.s : NaN; this.to = this.where(b);
    const h = b.h;
    if (h > this.height + 1) { this.climb += h - this.height; this.height = h; } else if (h < this.height - 1) this.height = h;
    if (b.speed > 0.3) this.seconds += dt;
    this.top = Math.max(this.top, b.speed * 3.6);
  }

  /** A grade, on a curve. For fun: it rewards distance, bends and food, not speed. */
  grade(): { grade: string; remark: string } {
    const score = this.distance / 1000 + this.hairpins * 0.5 + this.plates * 5;
    const steps: [number, string, string][] = [[45, "A", "Converted. See you at convocation."], [26, "A-", "Strong case. Excellent use of hairpins."], [14, "B+", "Good class participation. Speak up on the bends."],
      [6, "B", "Meets expectations. So does everyone."], [2, "C+", "The curve was not kind. Neither were the curves."], [0, "I", "Incomplete. Extension granted till 11:59 pm."]];
    const [, grade, remark] = steps.find(([least]) => score >= least)!;
    return { grade, remark };
  }
}
