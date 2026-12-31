import { MODES, type Mode } from "./modes";
import { SPECS, type BikeId, type Spec } from "./specs";
import { clamp } from "../data";
import type { Crossing } from "../game/crossing";
import type { Route } from "../world/route";
import type { Footing, Streets } from "../world/streets";

const G = 9.81;
/** The longest step, seconds. */
export const STEP = 1 / 120;
/** Metres the ground shakes the wheels. */
const ROUGH = { asphalt: 0.002, concrete: 0.004, paving: 0.006, lane: 0.0045, dirt: 0.016, verge: 0.012 };
/** An earth track: how well it holds and how much it drags, in g, and how much more for each m/s. */
const EARTH = { grip: 0.47, drag: 0.036, slog: 0.007 };
/** How ground holds, drags and shakes, the first two in g and the last in metres. */
interface Soil { grip: number; drag: number; rough: number }
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const bump = (x: number) => 0.5 * Math.sin(x * 0.6) + 0.4 * Math.sin(x * 1.9) + 0.3 * Math.sin(x * 4.7 + 1);

export interface Controls { throttle: number; front: number; rear: number; steer: number; lean?: number }

/** A value read off a line drawn through points. */
function along(line: [number, number][], x: number): number {
  for (let i = 1; i < line.length; i++) if (x <= line[i][0]) {
    const [a, y] = line[i - 1], [b, z] = line[i];
    return y + ((z - y) * (x - a)) / (b - a);
  }
  return line[line.length - 1][1];
}

/** What can be seen of a moving bike. Enough to draw it and its instruments, whoever rides it. */
export type Motion = Pick<Bike, "speed" | "reverse" | "heading" | "grade" | "cross" | "lean" | "bars" | "front" | "rear" | "nose" | "wheel" | "spun" | "stand" | "heave" | "h" | "gear" | "rpm" | "mode" | "spec" | "braking">;

/** Real gearing and climb with an automatic gearbox. It leans, dives and squats like a bike, but never stalls, slides or falls. */
export class Bike {
  e = 0; n = 0; h = 0; heading = 0; speed = 0; lean = 0; s = 0; side = 0; steer = 0; wheel = 0;
  gear = 1; rpm = 1300; grade = 0;
  /** Metres the front and the back are pressed down on their springs, and the turn of the handlebars, radians to the right. */
  front = 0; rear = 0; bars = 0;
  /** The road under the wheels; s and side are measured on it. */
  way: Route;
  /** Metres a second backwards, pushed along with the feet. */
  reverse = 0;
  mode: Mode = MODES.fast;
  /** Assisted: the bike follows bends and keeps off the edge by itself. Otherwise only the rider steers, and let go it stands up and runs straight. */
  assist = false;
  private dt = STEP;
  /** Radians that ruts and stones tip the bike to one side. */
  cross = 0;
  /** The part of the slope that is only ruts and stones. */
  private humps = 0;
  /** The slope of the road itself. */
  get climb() { return this.grade - this.humps; }
  /** How much further than the ground the back wheel has turned, radians, and how much it spins now, 0 to 1. */
  spun = 0; skid = 0;
  /** How far the rider has stood up on the pegs for rough ground, 0 to 1, and metres the ground just threw the bike up. */
  stand = 0; heave = 0;
  /** Metres the ground lies above a smooth road under each wheel, the same evened out, and the push of a stone on the front wheel. */
  private readonly under = { front: 0, rear: 0, calm: 0, kick: 0, fresh: true };
  /** What the hands really do: a key is pressed at once, a lever is not. */
  private readonly hand = { throttle: 0, front: 0, rear: 0 };
  private readonly rate = { lean: 0, front: 0, rear: 0 };
  private trip = 0;
  private hold = 0;
  private waited = 0;
  /** Radians the back has stepped out: the bike points this much further into the bend than it goes. */
  private slide = 0;
  /** While turning round: the heading to end on, which hand to swing to, and the pace, which a slope cannot take away. */
  private swing?: { aim: number; hand: 1 | -1; pace: number };


  constructor(private net: Streets, private kind: BikeId = "roadster-400") { this.way = net.main; }

  get id() { return this.kind; }
  get spec(): Spec { return SPECS[this.kind]; }
  /** Swap to another motorcycle, standing where this one stands. */
  ride(id: BikeId) { this.kind = id; this.gear = 1; this.rpm = this.spec.engine.idle; }

  /** Ride on in the next place: the same spot on the same road, on that place's grid. */
  enter(net: Streets, over: Crossing) {
    Object.assign(this, over.spot(this)); this.heading += over.turn; if (this.swing) this.swing.aim += over.turn;
    this.net = net;
    const on = net.find(this.e, this.n, this.h)!;
    this.way = on.way; this.s = on.s; this.side = on.side;
  }

  /** Stand somewhere else altogether; place() follows. */
  moveTo(net: Streets) { this.net = net; }

  /** Put the bike in the left lane, facing along the road or back down it. */
  place(s: number, way = this.net.main, back = false) {
    this.way = way; this.under.fresh = true;
    this.s = clamp(s, Math.min(2, way.length / 2), Math.max(way.length - 2, way.length / 2));
    const q = way.at(this.s), d = back ? -1 : 1;
    this.side = -q.half * 0.5 * d;
    this.e = q.e + q.tn * this.side; this.n = q.n - q.te * this.side; this.h = q.h;
    this.heading = Math.atan2(q.te * d, q.tn * d); this.slope(q);
    this.halt();
  }

  /** Stand still, upright and settled, wherever the bike is. */
  halt() {
    this.speed = this.lean = this.steer = this.reverse = this.front = this.rear = this.bars = this.slide = 0; this.gear = 1;
    Object.assign(this.hand, { throttle: 0, front: 0, rear: 0 }); Object.assign(this.rate, { lean: 0, front: 0, rear: 0 }); this.swing = undefined;
  }

  private facing(): 1 | -1 { const q = this.way.at(this.s); return Math.sin(this.heading) * q.te + Math.cos(this.heading) * q.tn >= 0 ? 1 : -1; }

  /** The share of a change to make in this step. */
  private ease(speed: number) { return 1 - Math.exp(-speed * this.dt); }

  /** Roll towards a lean with some weight behind it: it builds up, and settles without a jerk. */
  private roll(want: number, quick: number) {
    this.rate.lean += (quick * quick * (want - this.lean) - 1.8 * quick * this.rate.lean) * this.dt;
    this.lean += this.rate.lean * this.dt;
  }

  get turning() { return !!this.swing; }
  /** The side it swings to while turning round, -1 for left. */
  get swinging() { return this.swing?.hand ?? 0; }
  /** Any brake is on, as the back light shows. */
  get braking() { return Math.max(this.hand.front, this.hand.rear) > 0.06; }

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
    const left = wrap(off);
    if (Math.abs(left) < 0.05) { this.swing = undefined; return; }
    this.swing!.pace = Math.min(1.7, Math.max(this.swing!.pace, this.speed) + 1.5 * this.dt);
    this.speed = this.swing!.pace;
    this.heading += (hand * this.speed * this.dt) / clamp(q.half * 0.52, 1.2, 1.9);
    this.roll(hand * 0.16, 6);
  }

  /** Holding the front brake at a standstill walks the bike backwards. */
  private back(c: Controls) {
    const asked = c.lean === undefined && !this.swing && this.speed < 0.1 && c.throttle < 0.05 && c.front > 0.5;
    this.waited = asked ? this.waited + this.dt : 0;
    const want = this.waited > 0.5 ? 1.5 : 0;
    this.reverse += clamp(want - this.reverse, -4 * this.dt, 1.2 * this.dt);
    this.heading -= this.steer * this.reverse * 0.45 * this.dt;
  }

  private ratio(gear: number) { const { primary, gears, final } = this.spec.drive; return gears[gear - 1] * primary * final; }
  /** The ratio a belt slides to, so that the engine turns at this speed. */
  private belt(rpm: number) { const { gears: [low, top], final } = this.spec.drive, { tyres: { rear: [wheel] } } = this.spec; return clamp(rpm / Math.max(0.1, (this.speed / wheel) * 9.549), top * final, low * final); }

  /** How far the nose points above the road, radians: the springs at work. */
  get nose() { return (this.rear - this.front) / this.spec.size.base; }

  /** Throttle and brakes follow the keys as hands do. Auto ride is already gentle. */
  private hands(given: Controls): Controls {
    const c = this.swing ? { throttle: 0, front: this.speed > 2.2 ? 0.6 : 0, rear: 0, steer: 0 } : given, { hand } = this;
    if (c.lean !== undefined) { Object.assign(hand, { throttle: c.throttle, front: c.front, rear: c.rear }); return c; }
    for (const k of ["throttle", "front", "rear"] as const) hand[k] += (c[k] - hand[k]) * this.ease(c[k] < hand[k] ? 16 : k === "throttle" ? 6 : 8);
    return { ...c, ...hand };
  }

  /** The ground under the wheels on an earth track. Long travel, as on the bikes made for it, holds better and shakes less. */
  private soil(): Soil | undefined {
    const loose = this.way.dirt(this.s), { front, rear } = this.spec.springs, made = clamp(((front + rear) / 2 - 0.11) / 0.1, 0, 1);
    if (!loose) return;
    const firm = this.spec.brakes.both, plain = ROUGH.lane;
    return { grip: firm + (EARTH.grip * (0.85 + 0.3 * made) - firm) * loose, drag: 0.016 + (EARTH.drag - 0.016 + EARTH.slog * this.speed) * loose, rough: plain + (ROUGH.dirt * (1.1 - 0.4 * made) - plain) * loose };
  }

  /** Ride for dt seconds, at most STEP. */
  step(given: Controls, dt = STEP) {
    this.dt = dt;
    const c = this.hands(given), v = this.speed, was = this.heading, soil = this.soil();
    const { engine, facts, mass, brakes, handling, size, tyres: { rear: [wheel] } } = this.spec, kg = mass.wet + mass.rider;
    // Engine
    const [up, down] = [engine.up, engine.down].map(([shut, open]) => shut + (open - shut) * c.throttle), belt = facts.drive === "Belt", ratio = belt ? this.belt(up) : this.ratio(this.gear), turning = (v / wheel) * ratio * 9.549;
    this.rpm += (Math.max(turning, engine.idle + c.throttle * 2600 * clamp(1 - v / 4, 0, 1)) - this.rpm) * this.ease(15);
    this.hold = Math.max(0, this.hold - dt);
    if (!this.hold && !belt) {
      if (turning > up && this.gear < this.spec.drive.gears.length) { this.gear++; this.hold = 0.35; }
      else if (turning < down && this.gear > 1 && turning * (this.ratio(this.gear - 1) / this.ratio(this.gear)) < up * 0.92) { this.gear--; this.hold = 0.25; }
    }
    const air = Math.exp(-this.h / 8400);                         // thin air: about two thirds at the pass
    const push = this.hold > 0.22 ? 0 : Math.min(kg * G * handling.launch * this.mode.launch, (c.throttle * this.mode.power * along(engine.torque, this.rpm) * air * ratio * 0.92) / wheel), holds = soil ? kg * G * soil.grip * 0.92 : Infinity;
    // More power than loose ground can take spins the wheel, which then pushes less than one that grips.
    this.skid += ((soil && this.speed < 14 ? clamp(push / holds - 1, 0, 1) : 0) - this.skid) * this.ease(9);
    const drive = Math.min(push, holds * (1 - 0.14 * this.skid)); this.spun += this.skid * 16 * dt;
    const engineBrake = v > 0.5 ? (1 - c.throttle) * (14 + this.rpm * 0.0035) * (facts.cc / 398) * ratio * 0.35 : 0;
    // Resistance
    const drag = 0.5 * 1.225 * air * this.spec.drag * v * v, roll = v > 0.05 ? kg * G * (soil?.drag ?? 0.016) : 0, climb = kg * G * (this.climb + clamp(this.humps, -0.3, 0.3) * 0.45);      // tyres and springs swallow half of each stone
    const verge = !soil && Math.abs(this.side) > this.way.half(this.s) - 0.1 ? 1 : 0, grip = soil?.grip ?? (verge ? 0.5 : brakes.both);
    const brake = Math.min(grip * Math.cos(this.lean), c.front * brakes.front + c.rear * brakes.rear) * kg * G;
    let a = (drive - engineBrake - drag - roll - climb - verge * 260 * Math.min(1, v / 4)) / kg;
    const stop = brake / kg;
    if (v < 0.4 && c.throttle < 0.05 && (stop > 0 || Math.abs(climb) < kg * G * 0.12)) a = -v / dt;   // hold still when stopped
    this.speed = Math.max(0, v + a * dt);
    this.speed = Math.max(0, this.speed - stop * dt);
    const pull = clamp((this.speed - v) / dt, -9, 9);

    // Steering: the rider asks for a lean, the lean makes the turn. A quick tap at speed moves the bike less than at walking pace.
    this.steer += (c.steer - this.steer) * this.ease(Math.abs(c.steer) < Math.abs(this.steer) ? 11 : 6.5);
    const limit = Math.min(handling.lean - 0.004 * v, Math.atan((v * v) / (4 * G)) + 0.02);
    let want = this.steer * (soil ? Math.min(limit, Math.atan(soil.grip)) : limit);
    if (this.assist && v > 1) want += this.follow(v) * (1 - Math.min(1, Math.abs(this.steer)) * 0.8);
    if (c.lean !== undefined) want = c.lean;                      // auto ride steers for itself
    if (this.swing && this.speed < 2.3) this.swingRound();
    else {
      this.roll(clamp(want, -0.8, 0.8), c.lean !== undefined ? 13 : handling.roll - 0.06 * v);
      const yaw = v > 0.3 ? Math.min(1.9, (G * Math.tan(Math.abs(this.lean))) / Math.max(v, 1.6)) * Math.sign(this.lean) : 0;
      this.heading += yaw * dt * clamp(v / 1.5, 0, 1);
    }
    this.back(c);
    // Hard on the throttle in a bend on earth, the back steps out a little and comes back by itself.
    const spin = soil && c.lean === undefined && !this.swing ? clamp(drive / (kg * G * soil.grip) - 0.5, 0, 0.5) * 0.44 * clamp(this.lean * 4, -1, 1) * clamp(v / 5, 0, 1) : 0, slid = (spin - this.slide) * this.ease(5);
    this.slide += slid; this.heading += slid;
    const ground = this.speed - this.reverse, turned = wrap(this.heading - was - slid) / dt, goes = this.heading - this.slide;
    // The bars point into the bend, but first flick the other way to tip the bike in.
    const bars = ground > 0.5 ? Math.atan((size.base * turned) / Math.max(ground, 1)) - this.rate.lean * 0.05 * clamp(v / 8, 0, 1) : this.steer * 0.4;
    this.bars += (clamp(bars - this.slide + this.under.kick, -0.55, 0.55) - this.bars) * this.ease(14);
    this.stand += ((soil && ground > 1.2 && !this.swing ? 1 : 0) - this.stand) * this.ease(3.5);
    this.springs(pull, soil?.rough ?? ROUGH[verge ? "verge" : this.way.style(this.s).surface ?? "asphalt"] + this.way.broken(this.s) * 0.022);
    this.e += Math.sin(goes) * ground * dt;
    this.n += Math.cos(goes) * ground * dt;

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
        this.speed *= 1 - 0.9 * dt;
        if (this.swing || this.reverse) return this.settle(near, on);
        const away = wrap(Math.atan2(q.te * ahead, q.tn * ahead) - this.heading);
        if (this.assist || c.lean !== undefined) this.heading += away * this.ease(6);
        else if (away * x * ahead < 0) {                          // riding into the edge: the wheel skids along it and loses speed; steering away is up to the rider
          this.speed *= 1 - 2 * Math.abs(Math.sin(away)) * dt;
          this.heading += (away - clamp(away, -0.3, 0.3)) * this.ease(8);
        }
      }
    }
    this.settle(near, on);
  }

  /** The help when assisted: with the steering released, the lean that keeps to the bend, and away from the edge. */
  private follow(v: number): number {
    const d = this.facing(), at = (far: number) => { const q = this.way.at(this.s + far * d); return Math.atan2(q.te * d, q.tn * d); };
    const near = 1 + v * 0.22, here = at(near), bend = wrap(at(near + 3) - at(near - 3)) / 6;
    const edge = this.side * d, close = Math.max(0, Math.abs(edge) - this.way.half(this.s) + 1.1);
    const off = wrap(here - this.heading) - Math.sign(edge) * Math.min(0.2, close * 0.22);
    return Math.atan((v * v * bend + v * off * 1.9) / G);
  }

  /** Braking presses the front down and lifts the back, the throttle does the opposite; bends, dips and rough ground press both. */
  private springs(pull: number, rough: number) {
    const { rate, dt, spec: { springs, size } } = this, heavy = (1 / Math.cos(this.lean) - 1) * 0.06;
    this.trip += (this.speed - this.reverse) * dt;
    const spring = (end: "front" | "rear", aim: number) => {
      rate[end] += (springs.bounce ** 2 * (aim - this[end]) - 2 * springs.damp * springs.bounce * rate[end]) * dt;
      this[end] = clamp(this[end] + rate[end] * dt, -0.35 * springs[end], 0.65 * springs[end]);
    };
    // A wheel that a stone throws up presses its spring first; the bike follows.
    const { front, rear, calm } = this.under;
    spring("front", heavy - pull * springs.dive + bump(this.trip) * rough + (front - calm) * 0.45);
    spring("rear", heavy + pull * springs.squat + bump(this.trip - size.base) * rough + (rear - calm) * 0.45);
  }

  /** How steeply the road rises the way the bike points. */
  private slope(road: { grade: number; te: number; tn: number }) { this.grade = road.grade * (Math.sin(this.heading) * road.te + Math.cos(this.heading) * road.tn); }

  /** Metres that a wheel standing here is lifted: a round tyre meets a stone before it is over it. */
  private lift(way: Route, s: number, side: number, r: number) {
    let most = -1;
    for (const x of [0, -0.4, 0.4, -0.75, 0.75]) most = Math.max(most, way.bed(s + x * r, side) - r * (1 - Math.sqrt(1 - x * x)));
    return most;
  }

  /** Set both wheels on an earth track. Gives the metres that lifts the bike. */
  private wheels({ way, s, side }: Footing): number {
    const { under, spec: { size: { base }, tyres } } = this, loose = way.dirt(s);
    if (!loose) { this.humps = this.heave = under.front = under.rear = under.calm = under.kick = 0; this.cross -= this.cross * this.ease(12); return 0; }
    const q = way.at(s), fe = Math.sin(this.heading), fn = Math.cos(this.heading), ds = ((fe * q.te + fn * q.tn) * base) / 2, dx = ((fe * q.tn - fn * q.te) * base) / 2, hand = this.facing(), v = this.speed, was = under.front;
    under.front = this.lift(way, s + ds, side + dx, tyres.front[0]); under.rear = this.lift(way, s - ds, side - dx, tyres.rear[0]);
    const mean = (under.front + under.rear) / 2;
    if (under.fresh) { under.fresh = false; under.calm = mean; }
    else if (under.front > was) this.speed = Math.max(Math.min(v, 0.6), v - (under.front - was) * 1.7 * clamp(v / 4, 0, 1));      // every knock costs some speed
    under.calm += (mean - under.calm) * this.ease(4); this.heave = mean - under.calm;
    this.humps = clamp((under.front - under.rear) / base, -0.4, 0.4); this.grade += this.humps;
    // A stone under one side of a tyre tips the bike, turns the bars and pushes the front wheel aside, and the next one brings it back.
    const tilt = (at: number, x: number, w: number) => clamp((way.bed(at, x + w) - way.bed(at, x - w)) / (2 * w), -0.5, 0.5) * hand;
    under.kick += (tilt(s + ds, side + dx, 0.1) * 0.34 * clamp(v / 3, 0, 1) - under.kick) * this.ease(16);
    const knock = (Math.atan(tilt(s + ds, side + dx, 0.28) + tilt(s - ds, side - dx, 0.28)) / 2 - this.cross) * this.ease(12);
    this.cross += knock; this.heading -= knock * Math.min(1, v / 6) * 0.22;
    return mean;
  }

  /** Sit on the surface. Height is shared between overlapping roads, so there is no step from one to the next. */
  private settle(near: Footing[], on: Footing) {
    this.slope(on.way.at(on.s));
    const lifted = this.wheels(on);
    let sum = 0, height = 0;
    for (const f of near) {
      if (f.inside <= 0 && f !== on) continue;
      const p = f.way.at(f.s), w = Math.max(0.02, f.inside) ** 2, over = Math.max(0, Math.abs(f.side) - p.half);
      sum += w; height += w * (p.h + 0.03 - 0.05 * Math.min(1, Math.abs(f.side) / p.half) - over * 0.118 + (f === on ? lifted : f.way.relief(f.s, f.side)));
    }
    // Inside a tight hairpin the closest point can leap from one leg to the other; the bike still rises and falls smoothly.
    const rise = 1.44 * this.dt + (this.speed + this.reverse) * this.dt * (lifted ? 1.5 : 0.3);
    this.h += clamp(height / sum - this.h, -rise, rise);
    this.wheel += ((this.speed - this.reverse) * this.dt) / this.spec.tyres.rear[0];
  }
}
