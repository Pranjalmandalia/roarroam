import * as T from "three";
import type { Join } from "../data";
import type { Pack } from "../game/pack";
import type { Point } from "../game/cameras";
import { Bazaar } from "./bazaar";
import { Cliffs } from "./cliffs";
import { Ground } from "./ground";
import { Road } from "./road";
import { Route } from "./route";
import { Scenery } from "./scenery";
import { Lamps, lamplight } from "./lamps";
import { air } from "./sky";
import { snow } from "./snow";
import { Stops } from "./stops";
import { Streets } from "./streets";
import { Town } from "./town";
import { Tunnels } from "./tunnel";
import { Views } from "./views";
import { discard } from "./textures";

type Spot = Pick<Point, "e" | "n">;

/** Everything that stands still in one route pack. It is given a place and keeps what is around it ready; it knows nothing of bikes or screens. */
export class World {
  readonly group = new T.Group();
  private readonly road: Road;
  private readonly outdoors: T.Object3D[];

  private constructor(private readonly pack: Pack, noise: T.DataTexture, readonly route: Route, readonly ground: Ground, readonly streets: Streets, readonly stops: Stops, readonly views: Views,
    readonly tunnels: Tunnels, private readonly scenery: Scenery, readonly cliffs: Cliffs, private readonly houses: Town, private readonly stalls: Bazaar[]) {
    const { signs, fun } = pack;
    this.road = new Road(route, [...signs, ...fun.signs].filter((s) => s.street === undefined), noise, undefined, undefined, (e, n, any) => (!any && streets.clearance(e, n) < 0.4 ? undefined : ground.height(e, n)));
    this.outdoors = [ground, scenery, cliffs, this.houses, ...this.stalls].map((p) => p.group);
    this.group.add(...this.outdoors, ...[this.road, streets, stops, tunnels].map((p) => p.group));
  }

  /** pause runs when all files are here and between the heavy steps, so a ride can go on meanwhile. */
  static async load(pack: Pack, noise: T.DataTexture, pause: () => Promise<void>): Promise<World> {
    const { region, route: file, signs, features, bazaar, fun, lanes, town } = pack, route = new Route(file), ground = new Ground(noise, pack.files, region.land === "ghats");
    await ground.load(); await pause();
    const streets = new Streets(route, region, lanes, town, fun, [...signs, ...fun.signs], noise, [...bazaar.shops, ...bazaar.vehicles].map((o) => [o.e, o.n]));
    await pause();
    const stops = new Stops(streets.ways, fun), scenery = new Scenery(ground, streets, features);
    await pause();
    const cliffs = new Cliffs(ground, streets);
    await pause();
    snow.lay(region, streets.ways, noise);
    const tunnels = new Tunnels(streets.ways, noise);
    ground.open(tunnels.mouths);
    await pause();
    const houses = new Town(town, lanes, streets, ground, noise, features, bazaar.shops);
    await pause();
    const stalls: Bazaar[] = [], lamps = new Lamps(streets, [...town.houses.map((h): [number, number] => [h.e, h.n]), ...features.buildings.map(([e, n]): [number, number] => [e, n])]);
    for (const place of [bazaar, town]) { stalls.push(new Bazaar(place, lamps)); await pause(); }
    return new World(pack, noise, route, ground, streets, stops, new Views(streets.ways, pack.views), tunnels, scenery, cliffs, houses, stalls);
  }

  /** Draw around this point: far from the map's own origin, numbers get too coarse for the graphics chip. With a join, the point is on the grid of the place next door. */
  centre(p: Spot, join?: Join) {
    const { group, ground } = this, [e, n, h] = join?.shift ?? [0, 0, 0];
    group.position.set(e - p.e, h, p.n - n); group.rotation.y = join?.turn ?? 0; group.updateMatrixWorld();
    ground.land.value.copy(group.matrixWorld).invert(); snow.centre(this.pack.region, ground.land.value);
  }

  /** Give the memory back. Shapes and pictures that places share find their way to the graphics chip again by themselves. */
  dispose() {
    this.group.removeFromParent(); this.ground.dispose(); this.road.dispose(); this.streets.dispose(); snow.melt(this.pack.region);
    this.group.traverse((o) => { if (o instanceof T.Points || o instanceof T.Line) o.geometry.dispose(); if (!(o instanceof T.Mesh)) return; o.geometry.dispose(); if (o instanceof T.InstancedMesh) o.dispose(); for (const m of [o.material].flat() as T.Material[]) discard(m); });
  }

  /** Make room for the place next door, or without one show the land up to the edge. far: draw the distant mountains. */
  beside(far: boolean, next?: { world: World; join: Join }) { this.ground.front(far, next && { ground: next.world.ground, join: next.join }); this.streets.yield(next?.join.to); }

  /** Take the buildings and shops away, so nothing stands between the camera and the bike in the garage. Lasts until the next update. */
  clear() { for (const o of [this.houses, ...this.stalls]) o.group.visible = false; }

  /**
   * Keep the surroundings up to date. eye is what is looked at, rider where the bike is, mark its place along the main road, depth how far it is inside
   * a tunnel. hurry: nobody is riding yet, so build faster. Returns true once all that is close by stands.
   */
  update(eye: Spot, rider: Spot, mark: number, depth: number, camera: T.Vector3, now: number, dt: number, hurry: boolean): boolean {
    for (const o of this.outdoors) o.visible = !Tunnels.hides(depth);
    this.tunnels.update(eye.e, eye.n, depth > 0); lamplight(air.dark);
    let ready = this.ground.update(rider.e, rider.n);
    this.road.update(mark); this.streets.update(rider.e, rider.n); ready = this.houses.update(now / 1000, eye.e, eye.n, hurry) && ready;
    for (const b of this.stalls) ready = b.update(eye.e, eye.n, hurry) && ready;
    this.stops.update(eye.e, eye.n, now / 1000, dt); if (this.pack.region.land !== "ghats") this.cliffs.update(eye.e, eye.n); this.scenery.update(eye.e, eye.n, camera);
    return ready;
  }
}
