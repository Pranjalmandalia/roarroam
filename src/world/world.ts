import * as T from "three";
import type { Pack } from "../game/pack";
import type { Point } from "../game/cameras";
import { Bazaar } from "./bazaar";
import { Cliffs } from "./cliffs";
import { Ground } from "./ground";
import { Road } from "./road";
import { Route } from "./route";
import { Scenery } from "./scenery";
import { snow } from "./snow";
import { Stops } from "./stops";
import { Streets } from "./streets";
import { Town } from "./town";
import { Tunnels } from "./tunnel";
import { Views } from "./views";

type Spot = Pick<Point, "e" | "n">;

/** Everything that stands still in one route pack. It is given a place and keeps what is around it ready; it knows nothing of bikes or screens. */
export class World {
  readonly group = new T.Group();
  private readonly road: Road;
  private readonly houses: Town;
  private readonly stalls: Bazaar[];
  private readonly outdoors: T.Object3D[];

  private constructor(pack: Pack, noise: T.DataTexture, readonly route: Route, readonly ground: Ground, readonly streets: Streets, readonly stops: Stops, readonly views: Views,
    readonly tunnels: Tunnels, private readonly scenery: Scenery, readonly cliffs: Cliffs) {
    const { signs, fun, town, lanes, bazaar } = pack;
    this.road = new Road(route, [...signs, ...fun.signs].filter((s) => s.street === undefined), noise);
    this.houses = new Town(town, lanes, streets, ground, noise);
    this.stalls = [new Bazaar(bazaar), new Bazaar(town)];
    this.outdoors = [ground, scenery, cliffs, this.houses, ...this.stalls].map((p) => p.group);
    this.group.add(...this.outdoors, ...[this.road, streets, stops, tunnels].map((p) => p.group));
  }

  /** arrived runs when all files are here, before the heavy work. */
  static async load(pack: Pack, noise: T.DataTexture, arrived: () => Promise<void>): Promise<World> {
    const { region, route: file, signs, features, bazaar, fun, lanes, town } = pack, route = new Route(file), ground = new Ground(noise);
    await ground.load(); await arrived();
    const streets = new Streets(route, region, lanes, town, fun, [...signs, ...fun.signs], noise, [...bazaar.shops, ...bazaar.vehicles].map((o) => [o.e, o.n]));
    const stops = new Stops(streets.ways, fun), scenery = new Scenery(ground, streets, features), cliffs = new Cliffs(ground, streets);
    snow.lay(region, streets.ways, noise, ground.origin);
    const tunnels = new Tunnels(streets.ways, noise);
    ground.open(tunnels.mouths);
    const world = new World(pack, noise, route, ground, streets, stops, new Views(streets.ways, pack.views), tunnels, scenery, cliffs);
    snow.show(!!region.snow); scenery.resow();
    return world;
  }

  /** Draw around this point: far from the map's own origin, numbers get too coarse for the graphics chip. */
  centre(p: Spot) { this.group.position.set(-p.e, 0, p.n); this.ground.origin.value.set(p.e, 0, -p.n); }

  /** Take the buildings and shops away, so nothing stands between the camera and the bike in the garage. Lasts until the next update. */
  clear() { for (const o of [this.houses, ...this.stalls]) o.group.visible = false; }

  /**
   * Keep the surroundings up to date. eye is what is looked at, rider where the bike is, mark its place along the main road, depth how far it is inside
   * a tunnel. hurry: nobody is riding yet, so build faster. Returns true once all that is close by stands.
   */
  update(eye: Spot, rider: Spot, mark: number, depth: number, camera: T.Vector3, now: number, dt: number, hurry: boolean): boolean {
    for (const o of this.outdoors) o.visible = !Tunnels.hides(depth);
    this.tunnels.update(eye.e, eye.n, depth > 0);
    let ready = this.ground.update(rider.e, rider.n);
    this.road.update(mark); this.streets.update(rider.e, rider.n); this.houses.update(now / 1000, eye.e, eye.n);
    for (const b of this.stalls) ready = b.update(eye.e, eye.n, hurry) && ready;
    this.stops.update(eye.e, eye.n, now / 1000, dt); this.cliffs.update(eye.e, eye.n); this.scenery.update(eye.e, eye.n, camera);
    return ready;
  }
}
