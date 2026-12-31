import type { Bike, Controls } from "../bike/physics";
import { clamp } from "../data";
import type { Streets } from "../world/streets";
import type { Nav } from "./nav";
import type { Traffic } from "./traffic";

const G = 9.81, AHEAD = 90, FASTER = 4, OVER = 0.6;         // points of the route looked at, about 2 m apart, and how many more for each m/s; a deep lean, radians

/** An unhurried rider: keeps left, slows early for bends, follows traffic and passes only when the road is clear. */
export class Auto {
  on = false;
  passing = false;
  private shift = 0;
  private throttle = 0;
  private brake = 0;

  constructor(private nav: Nav, private readonly traffic: Traffic, private streets: Streets) {}

  /** The road goes on in another place. */
  enter(nav: Nav, streets: Streets) { this.nav = nav; this.streets = streets; }

  start() { this.on = true; this.passing = false; this.shift = this.throttle = this.brake = 0; }

  controls(b: Bike, dt: number): Controls {
    const rest = { throttle: 0, front: 0.35, rear: 0.2, steer: 0, lean: 0 };
    // Even out the corners where one road hands over to the next.
    const p: { e: number; n: number; half: number; earth: boolean; soft: number }[] = [];
    for (const q of this.nav.path) {
      const last = p[p.length - 1];
      if (last && Math.hypot(q.e - last.e, q.n - last.n) < 1) continue;
      p.push({ e: q.e, n: q.n, half: q.way.half(q.s), earth: q.way.dirt(q.s) > 0.3, soft: 1 - 0.3 * q.way.slabs(q.s) });
      if (p.length > AHEAD + b.speed * FASTER) break;
    }
    if (p.length < 3) return rest;
    for (let k = 0; k < 3; k++) {
      let e = p[0].e, n = p[0].n;
      for (let i = 1; i < p.length - 1; i++) { const a = p[i].e, c = p[i].n; p[i].e = (e + 2 * a + p[i + 1].e) / 4; p[i].n = (n + 2 * c + p[i + 1].n) / 4; e = a; n = c; }
    }
    const far = [0], te: number[] = [], tn: number[] = [], bend: number[] = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[Math.max(0, i - 1)], c = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(c.e - a.e, c.n - a.n) || 1;
      te.push((c.e - a.e) / l); tn.push((c.n - a.n) / l);
      if (i) far.push(far[i - 1] + Math.hypot(p[i].e - p[i - 1].e, p[i].n - p[i - 1].n));
    }
    for (let i = 0; i < p.length; i++) { const a = Math.max(0, i - 1), c = Math.min(p.length - 1, i + 1); bend.push(Math.abs(te[a] * tn[c] - tn[a] * te[c]) / Math.max(1, far[c] - far[a])); }

    // Pointing the wrong way: slow down and turn back.
    const facing = Math.atan2(te[2], tn[2]) - b.heading, off = Math.atan2(Math.sin(facing), Math.cos(facing));
    if (b.turning) return rest;
    if (Math.abs(off) > 1.75) { if (b.speed < 2) b.turnBack(); return rest; }

    const { mode } = b, cruise = this.streets.pace(b.way, b.s).cruise * mode.cruise;
    let safe = Infinity;                          // what the bends, the sight ahead and the goal allow
    const soft = p[0].earth;                      // brakes and tyres hold less on earth
    for (let i = 0; i < p.length; i++) {
      const a = Math.max(0, i - 1), c = Math.min(p.length - 1, i + 1), brake = soft ? Math.min(mode.brake, 2) : mode.brake, left = te[a] * tn[c] - tn[a] * te[c] > 0 ? p[i].half * 0.5 - this.shift : 0;      // the left lane is the tight one in a left bend
      const pace = (p[i].earth ? Math.min(mode.bend, 2.4) : mode.bend) / Math.max(bend[i] / Math.max(0.3, 1 - bend[i] * left), 1e-4);
      safe = Math.min(safe, Math.sqrt((p[i].earth ? Math.min(pace, (mode.dirt * p[i].soft) ** 2) : pace) + 2 * brake * Math.max(0, far[i] - 2 - b.speed * mode.early)));
    }
    safe = Math.min(safe, Math.sqrt(25 + 2 * mode.brake * far[far.length - 1]));      // never faster than it can slow down in the road it sees
    if (this.nav.left < 120) safe = Math.min(safe, Math.sqrt(2 * 1.2 * Math.max(0, this.nav.left - 3)));      // roll to a stop at the goal
    let speed = Math.min(cruise, safe);

    // Read the traffic along the route.
    const side = (i: number, x: number, y: number) => x * tn[i] - y * te[i];
    const here = side(0, b.e - p[0].e, b.n - p[0].n);
    let slow = Infinity, slowGap = Infinity, coming = Infinity, beside = false, held = false;
    for (const c of this.traffic.cars) {
      if (!c.alive || Math.abs(c.h - b.h) > 14 || Math.hypot(c.e - b.e, c.n - b.n) > 190) continue;
      let i = 0, d = Infinity;
      for (let k = 0; k < p.length; k++) { const r = (p[k].e - c.e) ** 2 + (p[k].n - c.n) ** 2; if (r < d) { d = r; i = k; } }
      if (d > 30) continue;
      const x = side(i, c.e - p[i].e, c.n - p[i].n), same = Math.sin(c.yaw) * te[i] + Math.cos(c.yaw) * tn[i];
      const mine = -p[i].half * 0.5 + this.shift, gap = far[i] - this.traffic.long(c) / 2 - 1.1;
      if (same < -0.3) coming = Math.min(coming, gap);
      if (i === 0) { if (same > 0 && Math.hypot(c.e - b.e, c.n - b.n) < this.traffic.long(c) / 2 + 4) beside = true; continue; }
      if (same > -0.3 && x < 0.4 && gap < slowGap) { slow = Math.max(0, c.v * same); slowGap = gap; }
      if (this.passing && same > 0 && gap < 5) beside = true;
      const room = this.traffic.wide(c) / 2 + 0.45, over = Math.max(0, x + room - here);          // still to move across before going by
      if (this.passing && same > 0 ? over > 0 && gap < 4 + (Math.max(0, b.speed - c.v) * over) / (mode.swerve * 0.35) : Math.abs(x - mine) < room) {
        held = true;
        speed = Math.min(speed, Math.max(0, Math.max(0, c.v * same) + (gap - 3.5 - b.speed * 0.9) * mode.close));
      }
    }
    if (this.passing && this.shift > p[0].half * 0.35 && slowGap < Math.max(0, b.speed - slow) ** 2 / 9 + 3) beside = true;       // too late to drop back: finish it
    // Go by along the middle of the road, which leaves room for others on both sides.
    // Pass a slower vehicle only on a wide, straight, empty stretch.
    let straight = true;
    for (let i = 0; i < p.length && far[i] < 85; i++) if (bend[i] > mode.blind) { straight = false; break; }
    const close = 14 + b.speed * mode.eager;
    if (!this.passing) this.passing = straight && coming > mode.clear && slowGap < close && slow < cruise - 2 && p[0].half > 2.6 && b.speed > 2 && this.nav.left > 200;
    else if (!beside && (slowGap > Math.max(30, close + 6) || coming < mode.clear / 2 || !straight)) this.passing = false;
    if (this.passing) this.traffic.asked = 0.5;
    const want = this.passing ? p[0].half * 0.5 + 0.1 : 0;
    this.shift += clamp(want - this.shift, -mode.swerve * dt, mode.swerve * dt);
    if (this.passing && !held && this.shift > p[0].half * 0.4) speed = Math.min(safe, Math.max(speed, Math.min(cruise + 2.5, slow + mode.pass)));

    // Steer for a point a little ahead in the lane.
    // In a tight bend the point is closer, or the bike would cut across the inside.
    let reach = 4 + b.speed * 0.75, k = 1;
    for (let i = 0; i < p.length && far[i] < reach; i++) reach = Math.min(reach, Math.max(4, b.speed * 0.4, Math.sqrt(2.4 / Math.max(bend[i], 1e-4))));
    while (k < p.length - 1 && far[k] < reach) k++;
    const lane = -p[k].half * 0.5 + this.shift, x = p[k].e + tn[k] * lane - b.e, y = p[k].n - te[k] * lane - b.n;
    const l = Math.max(2.5, Math.hypot(x, y)), angle = Math.atan2(x, y) - b.heading, turn = (2 * Math.sin(Math.atan2(Math.sin(angle), Math.cos(angle)))) / l;
    const lean = Math.atan((b.speed * turn * Math.max(b.speed, 1.6)) / G);

    // Leaned right over there is no grip to spare: ease off until the bike stands up again.
    if (Math.abs(lean) > OVER) speed = Math.min(speed, b.speed * Math.sqrt(Math.tan(OVER) / Math.tan(Math.min(1.5, Math.abs(lean)))));
    const miss = speed - b.speed, ease = 1 - Math.exp(-dt * 6);
    this.throttle += (clamp(miss * 0.3 + (speed > 0.5 ? 0.12 + Math.max(0, b.climb) * 5 : 0), 0, 0.85) - this.throttle) * ease;
    this.brake += (clamp((-miss - 0.35) * mode.bite + (speed < 0.3 ? 0.15 : 0), 0, 0.9) - this.brake) * (miss < -3 ? 1 : ease);
    return { throttle: this.brake > 0.03 ? 0 : this.throttle, front: this.brake, rear: this.brake * 0.5, steer: 0, lean };
  }
}
