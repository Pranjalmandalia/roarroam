import * as T from "three";
import type { Bike } from "../bike/physics";
import { clamp, type Index } from "../data";
import { rate } from "../files";
import { Nav } from "../nav/nav";
import type { Route } from "../world/route";
import { World } from "../world/world";
import type { Point } from "./cameras";
import { Crossing } from "./crossing";
import { weight } from "./loading";
import { loadPack, type Pack } from "./pack";

const SIGHT = 2900, SPARE = 8, KEEP = 1200;   // metres from which the next place shows, seconds to build it, metres it stays past the point where it was wanted
const OVER = 30;                              // metres along the neighbour's road at which its grid takes over

/** One open place: what stands there, and the ways through it. */
export class Land {
  private constructor(readonly id: string, readonly pack: Pack, readonly world: World, readonly nav: Nav) {}

  static async open(id: string, index: Index, noise: T.DataTexture, pause: () => Promise<void>) {
    const pack = await loadPack(id, index), world = await World.load(pack, noise, pause);
    await pause();
    return new Land(id, pack, world, await Nav.open(world.streets, pause));
  }

  get route() { return this.world.route; }
  /** The start of a neighbour's road, as far as it is known here. */
  road(to: string): Route | undefined { return this.world.streets.ways.find((w) => w.file.to === to); }
  join(to: string) { return this.pack.joins.find((j) => j.to === to); }
}

/**
 * The place the rider is in, and the one the road leads to. The next place is fetched so early that, at the present speed and with the present
 * connection, it stands before it comes into view. Riding over is then only a change of numbers.
 */
export class Lands {
  here!: Land;
  next?: Land;
  private wanted = "";
  private odd = false;
  /** The next place stands, so this one leaves its land to it. */
  private met = false;

  /** warm: get a finished place onto the graphics chip before it is shown. */
  constructor(private readonly scene: T.Scene, private readonly noise: T.DataTexture, private readonly index: Index, private readonly warm: (land: Land) => Promise<void>) {}

  /** Open a place and nothing else. */
  async start(id: string, arrived: () => Promise<void>) {
    const land = await Land.open(id, this.index, this.noise, arrived);
    this.close(); if (this.here) this.here.world.dispose();
    this.here = land; this.scene.add(land.world.group); land.world.beside(true);
  }

  private close() { this.next?.world.dispose(); this.next = undefined; this.wanted = ""; this.here?.world.beside(true); }

  /** Fetch the next place in time, and let go of the last one once it is far behind. to: where the ride leads, if that is known. */
  watch(bike: Bike, to?: string) {
    const { here } = this;
    const near = here.pack.joins.map((j) => { const [e, n] = j.road.points[0]; return { to: j.to, far: bike.way.file.to === j.to ? 0 : Math.hypot(e - bike.e, n - bike.n) }; }).sort((a, b) => a.far - b.far);
    const early = (place: string) => SIGHT + bike.speed * (SPARE + (1.6 * weight(`routes/${place}/`)) / rate());
    const close = near.filter((d) => d.far < early(d.to)), pick = (close.find((d) => d.to === bike.way.file.to) ?? close.find((d) => d.to === to) ?? close.find((d) => d.to === this.wanted) ?? close[0])?.to;
    if (this.wanted && pick !== this.wanted) {
      const d = near.find((o) => o.to === this.wanted);
      if (pick || !d || d.far > early(d.to) + KEEP) this.close();
    }
    if (pick && !this.wanted) void this.open(pick);
  }

  private async open(id: string) {
    this.wanted = id;
    const calm = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r)));
    try {
      const land = await Land.open(id, this.index, this.noise, calm);
      if (this.wanted === id) await this.warm(land);
      if (this.wanted !== id || !this.here.join(id)) { land.world.dispose(); return; }       // the rider went elsewhere
      this.next = land; this.met = false; this.scene.add(land.world.group); land.world.beside(false, { world: this.here.world, join: land.join(this.here.id)! });
    } catch (error) {
      console.error(error);
      setTimeout(() => { if (this.wanted === id && !this.next) this.wanted = ""; }, 4000);        // try again
    }
  }

  /** Each of the two shows its own land. */
  private meet() {
    const { here, next } = this;
    if (!next) return;
    here.world.beside(true, { world: next.world, join: here.join(next.id)! }); next.world.beside(false, { world: here.world, join: next.join(here.id)! });
    this.met = true;
  }

  centre(home: { e: number; n: number }) { this.here.world.centre(home); if (this.next) this.next.world.centre(home, this.here.join(this.next.id)); }

  /** The rider stands on a neighbour's road that is not there yet. */
  lost(bike: Bike) { const { to } = bike.way.file; return !!to && this.next?.id !== to && bike.s > OVER; }

  /** Takes the rider over when their wheels are on the neighbour's road. Returns how to carry everything else along. */
  cross(bike: Bike): Crossing | undefined {
    const { to } = bike.way.file, { here, next } = this;
    if (!to || next?.id !== to || bike.s < OVER) return;
    const over = new Crossing(here.join(to)!);
    this.here = next; this.next = here; this.wanted = here.id; this.meet();
    return over;
  }

  /** Keep the place next door up to date as well, at half the pace. */
  update(eye: Point, bike: Bike, depth: number, camera: T.Vector3, now: number, dt: number) {
    const { here, next } = this;
    this.odd = !this.odd;
    if (!next || this.odd) return;
    const over = new Crossing(here.join(next.id)!), at = over.spot(eye), rider = over.spot(bike);
    const ready = next.world.update(at, rider, clamp(next.route.nearest(rider.e, rider.n), 0, next.route.length), depth, camera, now, dt * 2, false);
    if (ready && !this.met) this.meet();
  }
}
