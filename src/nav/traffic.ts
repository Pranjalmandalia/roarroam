import * as T from "three";
import type { Bike } from "../bike/physics";
import { clamp } from "../data";
import { vehicleModels } from "../world/bazaar";
import { detail } from "../world/ground";
import type { Route } from "../world/route";
import type { Streets } from "../world/streets";
import type { Crossing } from "../game/crossing";
import type { Nav } from "./nav";

const COUNT = 22, OUT = 470, WIDE_ENOUGH = 5.4, TRACK = 5.5;            // and metres a second on an earth track

export interface Car { way: Route; s: number; dir: 1 | -1; v: number; kind: number; colour: number; x: number; want: number; stuck: number; e: number; n: number; h: number; yaw: number; tilt: number; alive: boolean }

/** Cars, vans and jeeps moving on the wider roads near the rider. How many there are is made up, not measured. */
export class Traffic {
  readonly group = new T.Group();
  readonly cars: Car[] = [];
  private readonly models = vehicleModels();
  private readonly meshes: { mesh: T.InstancedMesh; tinted: boolean }[][];
  private roads!: Route[];
  private fresh = true;
  /** Seconds for which the rider wants past, by horn or by pulling out: those near keep to the edge and ease off. */
  asked = 0;

  constructor(private streets: Streets, private nav: Nav) {
    this.settle(streets, nav);
    this.meshes = this.models.map((k) => k.parts.map(([m, tinted]) => {
      const mesh = new T.InstancedMesh(m.geometry, m.material, COUNT);
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0;
      this.group.add(mesh);
      return { mesh, tinted };
    }));
    for (let i = 0; i < COUNT; i++) this.cars.push({ way: streets.main, s: 0, dir: 1, v: 0, kind: 0, colour: 0, x: 0, want: 0, stuck: 0, e: 0, n: 0, h: 0, yaw: 0, tilt: 0, alive: false });
  }

  settle(streets: Streets, nav: Nav) { this.streets = streets; this.nav = nav; this.roads = streets.ways.filter((w) => w === streets.main || w.half(0) * 2 >= WIDE_ENOUGH && w.length > 120); }

  /** Everyone drives on in the next place, on the same roads under their new names. */
  enter(streets: Streets, nav: Nav, over: Crossing) {
    this.settle(streets, nav);
    for (const c of this.cars) {
      if (!c.alive) continue;
      Object.assign(c, over.spot(c)); c.yaw += over.turn;
      const on = streets.find(c.e, c.n, c.h);
      if (!on || on.inside < 0 || !this.roads.includes(on.way)) { c.alive = false; continue; }
      const q = on.way.at(on.s), was = c.dir;
      c.way = on.way; c.s = on.s; c.dir = Math.sin(c.yaw) * q.te + Math.cos(c.yaw) * q.tn < 0 ? -1 : 1; c.x = on.side; c.want *= was * c.dir;
    }
  }

  /** The rider was moved somewhere else: bring the traffic along. */
  reset() { for (const c of this.cars) c.alive = false; this.fresh = true; }

  long(c: Car) { return this.models[c.kind].long; }
  wide(c: Car) { return this.models[c.kind].wide; }

  private spawn(c: Car, b: Bike) {
    const near = this.fresh ? 45 : 230;
    let way = this.streets.main, s = 0;
    if (Math.random() < 0.55 && this.roads.includes(b.way)) { way = b.way; s = b.s + (Math.random() < 0.5 ? -1 : 1) * (near + Math.random() * (OUT - 40 - near)); }
    else { way = this.roads[Math.floor(Math.random() * this.roads.length)]; s = Math.random() * way.length; if (way === this.streets.main) s = this.streets.main.nearest(b.e, b.n) + (Math.random() - 0.5) * 900; }
    if (s < 8 || s > way.length - 8) return;
    if (way.dirt(s) && Math.random() > 0.06) return;               // hardly anybody drives there
    const q = way.at(s), far = Math.hypot(q.e - b.e, q.n - b.n);
    if (far < near || far > OUT - 30) return;
    if (this.cars.some((o) => o.alive && Math.hypot(o.e - q.e, o.n - q.n) < 24)) return;
    const kind = Math.floor(Math.random() * this.models.length), dir = way.dirt(s) ? ((b.e - q.e) * q.te + (b.n - q.n) * q.tn > 0 ? 1 : -1) : Math.random() < 0.5 ? -1 : 1;      // too narrow to be passed on a track, so there they only come the other way
    Object.assign(c, { way, s, dir, v: 5, kind, colour: this.models[kind].colours[Math.floor(Math.random() * this.models[kind].colours.length)], stuck: 0, alive: true });
    c.x = c.want = -q.half * 0.5 * dir;
    c.e = q.e + q.tn * c.x; c.n = q.n - q.te * c.x; c.h = q.h; c.yaw = Math.atan2(q.te * dir, q.tn * dir); c.tilt = Math.atan(q.grade * dir);
  }

  private step(c: Car, i: number, b: Bike, dt: number) {
    const q = c.way.at(c.s), fe = q.te * c.dir, fn = q.tn * c.dir;
    // How sharply the road turns ahead sets the speed.
    let sharp = 0;
    for (const d of [5, 11, 18, 27]) { const p = c.way.at(c.s + d * c.dir), z = c.way.at(c.s + (d - 5) * c.dir); sharp = Math.max(sharp, Math.abs(p.te * z.tn - p.tn * z.te) / 5); }
    const bx = b.e - c.e, by = b.n - c.n, ahead = bx * fe + by * fn, meets = Math.sin(b.heading) * fe + Math.cos(b.heading) * fn;
    const heard = clamp(b.speed * 5, 50, 140);                    // the faster the rider comes, the sooner they are heard
    const aside = this.asked > 0 && c.stuck < 3.5 && Math.abs(b.h - c.h) < 6 && Math.abs(bx * fn - by * fe) < 14 && (meets > 0.3 ? ahead < 6 && ahead > -heard : meets < -0.3 && ahead > 0 && ahead < Math.max(120, heard));
    const cruise = this.streets.pace(c.way, c.s).traffic * (aside ? 0.6 : 1), top = Math.min(cruise * (0.88 + (i % 5) * 0.06), Math.sqrt(1.9 / Math.max(sharp, 1e-3)), c.way.dirt(c.s + (c.v * 1.5 + 3) * c.dir) > 0.3 ? TRACK : 99);
    let gap = 200, lead = top;
    const see = (e: number, n: number, room: number, v: number, half: number) => {
      const x = e - c.e, y = n - c.n, on = x * fe + y * fn - this.long(c) / 2 - half, off = Math.abs(x * fn - y * fe);
      if (on > -1 && on < 45 && off < this.wide(c) / 2 + room && on < gap) { gap = Math.max(0.1, on); lead = v; return true; }
      return false;
    };
    this.cars.forEach((o, j) => {
      if (o === c || !o.alive || Math.abs(o.h - c.h) > 2.5) return;
      const same = Math.sin(o.yaw) * fe + Math.cos(o.yaw) * fn;
      if (same > 0.3) see(o.e, o.n, 0.7, o.v * same, this.long(o) / 2);
      else if (same > -0.6 && j < i && Math.hypot(o.e - c.e, o.n - c.n) < 11) see(o.e, o.n, 0.9, 0, this.long(o) / 2);       // a crossing: one of the two waits
    });
    const rider = Math.sin(b.heading) * fe + Math.cos(b.heading) * fn;
    const held = Math.abs(b.h - c.h) < 2.5 && see(b.e, b.n, 0.55, Math.max(0, b.speed * rider), 1);
    // Wait behind a parked rider for a moment, then go round.
    c.stuck = held && c.v < 0.6 && b.speed < 0.6 ? c.stuck + dt : Math.max(0, c.stuck - dt * 0.25);
    const lane = -q.half * 0.5 * c.dir, round = c.stuck > 3.5 || (c.want !== lane && !aside && Math.hypot(b.e - c.e, b.n - c.n) < 14 && c.stuck > 0);
    c.want = round ? (b.side > 0 ? -1 : 1) * q.half * 0.62 : aside ? -Math.max(q.half * 0.5, q.half - this.wide(c) / 2 - 0.1) * c.dir : lane;
    if (round) { gap = Math.max(gap, 12); lead = 2; }
    const space = 2.5 + c.v * 1.1 + (c.v * (c.v - lead)) / 4;
    let a = 1.5 * (1 - (c.v / Math.max(top, 0.5)) ** 4 - (Math.max(0, space) / gap) ** 2);
    if (round) a = Math.max(a, c.v < 1.8 ? 1 : -1);
    c.v = Math.max(0, c.v + clamp(a, -7, 1.5) * dt);
    c.x += clamp(c.want - c.x, -0.35 * Math.max(0.6, c.v) * dt, 0.35 * Math.max(0.6, c.v) * dt);
    c.s += c.v * c.dir * dt;
    if (c.s < 0 || c.s > c.way.length) this.onward(c);
    const p = c.way.at(c.s), t = 1 - Math.exp(-dt * 5), e = p.e + p.tn * c.x, n = p.n - p.te * c.x;
    c.e += c.v * Math.sin(c.yaw) * dt; c.n += c.v * Math.cos(c.yaw) * dt;
    c.e += (e - c.e) * t; c.n += (n - c.n) * t; c.h += (p.h + c.way.relief(c.s, c.x) - c.h) * Math.min(1, t * 1.6);
    const turn = Math.atan2(p.te * c.dir, p.tn * c.dir) - c.yaw;
    c.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * t; c.tilt += (Math.atan(p.grade * c.dir) - c.tilt) * t;
  }

  /** At the end of a road, carry on along one that joins it, or turn back. */
  private onward(c: Car) {
    const end = clamp(c.s, 0, c.way.length), at = this.nav.node(c.way, end);
    for (let k = 0; k < 4; k++) for (const j of this.nav.joins(at - k * c.dir)) {
      const q = this.nav.nodes[j];
      if (!this.roads.includes(q.way)) continue;
      const p = q.way.at(q.s), along = Math.sin(c.yaw) * p.te + Math.cos(c.yaw) * p.tn;
      let dir: 1 | -1 = Math.abs(along) > 0.35 ? (along > 0 ? 1 : -1) : Math.random() < 0.5 ? 1 : -1;
      if (q.s < 6) dir = 1; else if (q.s > q.way.length - 6) dir = -1;
      c.way = q.way; c.s = q.s; c.dir = dir; c.x = c.want = -p.half * 0.5 * dir;
      return;
    }
    c.s = end; c.dir = c.dir > 0 ? -1 : 1; c.v = Math.min(c.v, 2);
  }

  /** Move everything. Returns true when the bike has just run into something. */
  update(b: Bike, dt: number): boolean {
    this.asked = Math.max(0, this.asked - dt);
    this.cars.forEach((c, i) => {
      const far = Math.hypot(c.e - b.e, c.n - b.n), spare = i >= [COUNT, 14, 8][detail.level];
      if (c.alive && (far > OUT || (spare && far > 200) || (i % 11 && far > 160 && c.way.dirt(c.s) > 0.5))) c.alive = false;
      if (spare && !c.alive) return;
      if (!c.alive) for (let k = 0; k < (this.fresh ? 12 : 1) && !c.alive; k++) this.spawn(c, b);
      else this.step(c, i, b, dt);
    });
    this.fresh = false;
    let hit = false;
    for (const c of this.cars) {
      if (!c.alive || Math.abs(c.h - b.h) > 2) continue;
      const x = b.e - c.e, y = b.n - c.n, fe = Math.sin(c.yaw), fn = Math.cos(c.yaw), on = x * fe + y * fn, off = x * fn - y * fe;
      if (Math.abs(on) > this.long(c) / 2 + 0.95 || Math.abs(off) > this.wide(c) / 2 + 0.3) continue;
      const he = Math.sin(b.heading), hn = Math.cos(b.heading);
      if (x * he + y * hn > 0) b.reverse = 0;                                 // backing into it
      if (-(x * he + y * hn) <= 0) continue;                                 // already riding away from it
      const allowed = Math.max(0, c.v * (he * fe + hn * fn));
      if (b.speed > allowed) { hit ||= b.speed - allowed > 1.5; b.speed = allowed; }
    }
    this.draw();
    return hit;
  }

  private readonly o = new T.Object3D();
  private readonly tint = new T.Color();
  private draw() {
    const count = this.models.map(() => 0);
    this.o.rotation.order = "YXZ";
    for (const c of this.cars) if (c.alive) {
      this.o.position.set(c.e, c.h, -c.n); this.o.rotation.set(c.tilt, -c.yaw, 0); this.o.updateMatrix();
      const i = count[c.kind]++;
      for (const { mesh, tinted } of this.meshes[c.kind]) { mesh.setMatrixAt(i, this.o.matrix); if (tinted) mesh.setColorAt(i, this.tint.set(c.colour)); }
    }
    this.meshes.forEach((parts, k) => { for (const { mesh } of parts) { mesh.count = count[k]; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; } });
  }
}
