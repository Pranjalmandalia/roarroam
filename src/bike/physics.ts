import { MODES, type Mode } from "./modes";
import { clamp } from "../data";
import type { Route } from "../world/route";
import type { Footing, Streets } from "../world/streets";

const PRIMARY = 88 / 31, FINAL = 43 / 15, GEARS = [34 / 12, 29 / 15, 27 / 19, 24 / 21, 22 / 23, 21 / 25];
const WHEEL = 0.306, MASS = 245, G = 9.81;          // wheel radius m; bike and rider kg
export const STEP = 1 / 120;

export interface Controls { throttle: number; front: number; rear: number; steer: number; lean?: number }

/** Torque in Nm: 37.5 at 6,500 rpm and 40 hp at 8,000 rpm. */
function torque(rpm: number): number {
  const pts = [[0, 0], [1200, 20], [3000, 30], [5000, 35.5], [6500, 37.5], [8000, 35.6], [9000, 30], [9600, 0]];
  for (let i = 1; i < pts.length; i++) if (rpm <= pts[i][0]) {
    const [a, x] = pts[i - 1], [b, y] = pts[i];
    return x + ((y - x) * (rpm - a)) / (b - a);
  }
  return 0;
}

/** A simple rider for phase 2: real gearing and climb, automatic gearbox, no stalling or wheel slip yet. */
export class Bike {
  e = 0; n = 0; h = 0; heading = 0; speed = 0; lean = 0; pitch = 0; s = 0; side = 0; steer = 0; wheel = 0;
  gear = 1; rpm = 1300; grade = 0;
  /** The road under the wheels; s and side are measured on it. */
  way: Route;
  /** Metres a second backwards, pushed along with the feet. */
  reverse = 0;
  mode: Mode = MODES.fast;
  private hold = 0;
  private waited = 0;
  /** While turning round: the heading to end on, which hand to swing to, and the pace, which a slope cannot take away. */
  private swing?: { aim: number; hand: 1 | -1; pace: number };

  constructor(private readonly net: Streets) { this.way = net.main; }

  /** Put the bike in the left lane, facing along the road or back down it. */
  place(s: number, way = this.net.main, back = false) {
    this.way = way;
    this.s = clamp(s, Math.min(2, way.length / 2), Math.max(way.length - 2, way.length / 2));
    const q = way.at(this.s), d = back ? -1 : 1;
    this.side = -q.half * 0.5 * d;
    this.e = q.e + q.tn * this.side; this.n = q.n - q.te * this.side; this.h = q.h;
    this.heading = Math.atan2(q.te * d, q.tn * d);
    this.speed = this.lean = this.steer = this.reverse = 0; this.gear = 1; this.swing = undefined;
  }

  private facing(): 1 | -1 { const q = this.way.at(this.s); return Math.sin(this.heading) * q.te + Math.cos(this.heading) * q.tn >= 0 ? 1 : -1; }

  get turning() { return !!this.swing; }

  /** Slow down and swing round to ride back the other way, across whichever side has more room. */
  turnBack() {
    if (this.swing) return;
    const now = this.facing(), q = this.way.at(this.s);
    this.swing = { aim: Math.atan2(-q.te * now, -q.tn * now), hand: this.side * now <= 0 ? 1 : -1, pace: 0 };
    this.reverse = 0;
  }

  /** A tight walking-pace half circle that ends in the correct lane. */
  private swingRound() {
    const q = this.way.at(this.s), { aim, hand } = this.swing!, off = aim - this.heading;
    const left = Math.atan2(Math.sin(off), Math.cos(off));
    if (Math.abs(left) < 0.05) { this.swing = undefined; return; }
    this.swing!.pace = Math.min(1.7, Math.max(this.swing!.pace, this.speed) + 1.5 * STEP);
    this.speed = this.swing!.pace;
    this.heading += (hand * this.speed * STEP) / clamp(q.half * 0.52, 1.2, 1.9);
    this.lean += (hand * 0.16 - this.lean) * 0.03;
  }

  /** Holding the front brake at a standstill walks the bike backwards. */
  private back(c: Controls) {
    const asked = c.lean === undefined && !this.swing && this.speed < 0.1 && c.throttle < 0.05 && c.front > 0.5;
    this.waited = asked ? this.waited + STEP : 0;
    const want = this.waited > 0.5 ? 1.5 : 0;
    this.reverse += clamp(want - this.reverse, -4 * STEP, 1.2 * STEP);
    this.heading -= this.steer * this.reverse * 0.45 * STEP;
  }

  private ratio(gear: number) { return GEARS[gear - 1] * PRIMARY * FINAL; }

  step(given: Controls) {
    const c = this.swing ? { throttle: 0, front: this.speed > 2.2 ? 0.6 : 0, rear: 0, steer: 0 } : given;
    const v = this.speed;
    // Engine
    const turning = (v / WHEEL) * this.ratio(this.gear) * 9.549;
    this.rpm += (Math.max(turning, 1300 + c.throttle * 2600 * clamp(1 - v / 4, 0, 1)) - this.rpm) * 0.12;
    this.hold = Math.max(0, this.hold - STEP);
    if (!this.hold) {
      const up = 3600 + 4300 * c.throttle, down = 2100 + 2300 * c.throttle;
      if (turning > up && this.gear < 6) { this.gear++; this.hold = 0.35; }
      else if (turning < down && this.gear > 1 && turning * (this.ratio(this.gear - 1) / this.ratio(this.gear)) < up * 0.92) { this.gear--; this.hold = 0.25; }
    }
    const air = Math.exp(-this.h / 8400);                         // thin air: about two thirds at the pass
    const drive = this.hold > 0.22 ? 0 : (c.throttle * this.mode.power * torque(this.rpm) * air * this.ratio(this.gear) * 0.92) / WHEEL;
    const engineBrake = v > 0.5 ? (1 - c.throttle) * (14 + this.rpm * 0.0035) * this.ratio(this.gear) * 0.35 : 0;
    // Resistance
    const drag = 0.5 * 1.225 * air * 0.55 * v * v, roll = v > 0.05 ? MASS * G * 0.016 : 0, climb = MASS * G * this.grade;
    const verge = Math.abs(this.side) > this.way.half(this.s) - 0.1 ? 1 : 0, grip = verge ? 0.5 : 0.95;
    const brake = Math.min(grip, c.front * 0.72 + c.rear * 0.34) * MASS * G;
    let a = (drive - engineBrake - drag - roll - climb - verge * 260 * Math.min(1, v / 4)) / MASS;
    const stop = brake / MASS;
    if (v < 0.4 && c.throttle < 0.05 && (stop > 0 || Math.abs(climb) < MASS * G * 0.12)) a = -v / STEP;   // hold still when stopped
    this.speed = Math.max(0, v + a * STEP);
    this.speed = Math.max(0, this.speed - stop * STEP);
    this.pitch += ((-a + stop) * 0.004 - this.pitch) * 0.06;

    // Steering: the rider asks for a lean, the lean makes the turn.
    this.steer += (c.steer - this.steer) * 0.045;
    const road = this.way.at(this.s), look = this.way.at(this.s + 3 + v * 0.45), along = Math.sin(this.heading) * road.te + Math.cos(this.heading) * road.tn >= 0 ? 1 : -1;
    const limit = Math.min(0.75, Math.atan((v * v) / (4 * G)) + 0.02);
    let want = this.steer * limit;
    // Beginner help: with the steering released, ease towards the direction of the road.
    if (v > 1) {
      const aim = along > 0 ? look : this.way.at(this.s - 3 - v * 0.45);
      let off = Math.atan2(aim.te * along, aim.tn * along) - this.heading;
      off = Math.atan2(Math.sin(off), Math.cos(off));
      want += Math.atan((off * v * 1.5) / G) * 0.75 * (1 - Math.abs(this.steer) * 0.65);
    }
    if (c.lean !== undefined) want = c.lean;                      // auto ride steers for itself
    if (this.swing && this.speed < 2.3) this.swingRound();
    else {
      this.lean += (clamp(want, -0.8, 0.8) - this.lean) * 0.07;
      const yaw = v > 0.3 ? Math.min(1.9, (G * Math.tan(Math.abs(this.lean))) / Math.max(v, 1.6)) * Math.sign(this.lean) : 0;
      this.heading += yaw * STEP * clamp(v / 1.5, 0, 1);
    }
    this.back(c);
    const ground = this.speed - this.reverse;
    this.e += Math.sin(this.heading) * ground * STEP;
    this.n += Math.cos(this.heading) * ground * STEP;

    // Roads overlap where they meet. Take the one that best fits the way the bike points, and prefer the one it is on.
    const near = this.net.around(this.e, this.n, this.h, this.way, this.s);
    let on = near[0], best = -1;
    for (const f of near) {
      if (f.inside < 0.15) continue;
      const q = f.way.at(f.s), fit = Math.abs(Math.sin(this.heading) * q.te + Math.cos(this.heading) * q.tn) + (f === near[0] ? 0.22 : 0);
      if (fit > best) { best = fit; on = f; }
    }
    if (best < 0) for (const f of near) if (f.inside > on.inside) on = f;
    const q = on.way.at(on.s), ahead = Math.sin(this.heading) * q.te + Math.cos(this.heading) * q.tn >= 0 ? 1 : -1, edge = q.half + 0.45;
    this.way = on.way; this.s = on.s; this.side = on.side;
    if (on.inside < 0) {                                          // off every road: the edge or the end holds the bike
      const past = (this.e - q.e) * q.te + (this.n - q.n) * q.tn;
      if ((on.s > on.way.length - 0.05 && past > 0) || (on.s < 0.05 && past < 0)) {
        this.e -= past * q.te; this.n -= past * q.tn;
        if (past * ahead > 0 && !this.swing) this.speed = 0;
      }
      if (Math.abs(on.side) > edge) {                             // scrape along, never fall
        const x = Math.sign(on.side) * edge;
        this.e = q.e + q.tn * x; this.n = q.n - q.te * x; this.side = x;
        this.speed *= 1 - 0.9 * STEP;
        if (this.swing || this.reverse) return this.settle(near, on);
        const dir = Math.atan2(q.te * ahead, q.tn * ahead);
        this.heading += Math.atan2(Math.sin(dir - this.heading), Math.cos(dir - this.heading)) * 0.05;
      }
    }
    this.settle(near, on);
  }

  /** Sit on the surface. Height is shared between overlapping roads, so there is no step from one to the next. */
  private settle(near: Footing[], on: Footing) {
    this.grade = on.way.at(on.s).grade * this.facing();
    let sum = 0, height = 0;
    for (const f of near) {
      if (f.inside <= 0 && f !== on) continue;
      const p = f.way.at(f.s), w = Math.max(0.02, f.inside) ** 2, over = Math.max(0, Math.abs(f.side) - p.half);
      sum += w; height += w * (p.h + 0.03 - 0.05 * Math.min(1, Math.abs(f.side) / p.half) - over * 0.118);
    }
    // Inside a tight hairpin the closest point can leap from one leg to the other; the bike still rises and falls smoothly.
    const rise = 0.012 + (this.speed + this.reverse) * STEP * 0.3;
    this.h += clamp(height / sum - this.h, -rise, rise);
    this.wheel += ((this.speed - this.reverse) * STEP) / WHEEL;
  }
}
