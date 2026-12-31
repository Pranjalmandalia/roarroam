import type { Nav } from "../nav/nav";
import type { Bike } from "./physics";

export type Side = -1 | 0 | 1;
/** Seconds of one flash, on and off. */
const BEAT = 0.7;

/** The indicators: set by hand, or by themselves before a turn on the way to a destination and while turning round. */
export class Signals {
  /** Which side flashes, -1 for left. */
  side: Side = 0;
  private hand: Side = 0;
  private from = 0;
  private bent = false;
  private rest = 0;
  private time = 0;

  /** The switch on the bars. The same side again puts it out. */
  press(side: 1 | -1, bike: Pick<Bike, "heading">) { this.hand = this.hand === side ? 0 : side; this.from = bike.heading; this.bent = false; }

  update(bike: Pick<Bike, "heading" | "lean" | "speed" | "swinging">, nav: Pick<Nav, "turn">, dt: number) {
    if (this.hand) {                                             // goes out by itself once the bike has turned and stands up again
      const turned = (bike.heading - this.from) * this.hand;
      if (turned < 0) this.from = bike.heading;
      this.bent ||= turned > 0.6;
      if (this.bent && Math.abs(bike.lean) < 0.05) this.hand = 0;
    }
    const { turn } = nav, soon = !!turn && Math.abs(turn.angle) > 0.6 && turn.far < Math.max(25, bike.speed * 4);
    const wants = (this.hand || bike.swinging || (soon ? Math.sign(turn.angle) : 0)) as Side;
    this.rest = wants ? 0.8 : this.rest - dt;                    // a moment longer, so it does not stop in the middle of the bend
    const was = this.side;
    if (wants) this.side = wants; else if (this.rest <= 0 || !this.hand && bike.speed < 0.1) this.side = 0;
    this.time = this.side !== was ? 0 : this.time + dt;
  }

  /** The side whose lamps are bright at this moment. */
  get lit(): Side { return this.time % BEAT < BEAT / 2 ? this.side : 0; }
}
