import type { Sound } from "../audio/sound";
import type { Bike } from "../bike/physics";
import type { Point } from "../game/cameras";
import { BITES } from "../world/stall";
import type { Stop, Stops } from "../world/stops";
import type { Stats } from "./stats";

/** Stopping to eat: what is on the plate, and what the screen says about food nearby. */
export class Meal {
  /** Bites taken, or -1 when not eating. */
  private bites = -1;
  private table?: Stop;

  /** moved: the rider sat down or got up. */
  constructor(private stops: Stops, private readonly bike: Bike, private readonly stats: Stats, private readonly sound: Sound,
    private readonly tell: (text: string, seconds: number) => void, private readonly moved: () => void) {}

  enter(stops: Stops) { this.stops = stops; }

  get on() { return this.bites >= 0; }
  /** Where the eyes and the plate are while eating. */
  get seat(): { eye: Point; at: Point } | null { return this.on && this.table?.stall ? { eye: this.table.stall.eye, at: this.table.stall.plate } : null; }
  /** Standing by a stall that can serve. */
  get offered() { return this.bike.speed <= 0.6 && !!this.stops.here(this.bike.way, this.bike.s)?.stall; }

  /** Sit down, or take the next bite. */
  eat() {
    if (!this.on) {
      if (!this.offered) return;
      this.table = this.stops.here(this.bike.way, this.bike.s)!;
      this.bites = 0; this.table.stall!.serve(0); this.moved(); this.tell(this.table.dish.serve, 60);
      return;
    }
    const { dish, stall } = this.table!, n = ++this.bites;
    stall!.serve(n); this.sound.bite();
    if (n < BITES) { this.tell(dish.bites[n - 1], 60); return; }
    this.stats.plates++; this.leave(); this.sound.bite(true);
    this.tell(dish.done, 5);
  }

  leave() { this.bites = -1; this.moved(); }

  tip(facing: number): string {
    if (this.on) return "";
    const { bike, stops } = this, here = stops.here(bike.way, bike.s);
    if (here) return bike.speed > 0.6 ? `Brake for ${here.dish.name} at ${here.name}` : `Press F for hot ${here.dish.name} at ${here.name}`;
    const next = stops.ahead(bike.way, bike.s, facing < 0 ? -1 : 1);
    return next ? `${next.stop.name}: ${next.stop.dish.name}, on the ${next.left ? "left" : "right"} in ${Math.round(next.far / 10) * 10} m` : "";
  }
}
