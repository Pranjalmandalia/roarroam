import type { Index, Site } from "../data";
import type { Land } from "../game/lands";
import { loadPack, type Pack } from "../game/pack";
import { Roads } from "../world/roads";
import { Route } from "../world/route";
import { Stops } from "../world/stops";
import { Views } from "../world/views";
import { sectionOf, type Section } from "./legend";
import { Nav, type Tree } from "./nav";

const KINDS: Record<string, string> = { guest_house: "Guest house", fast_food: "Fast food", place_of_worship: "Temple or shrine", yes: "Shop", clothes: "Clothes shop", hostel: "Hostel", hotel: "Hotel", cafe: "Café", restaurant: "Restaurant" };
export const label = (what?: string) => (what ? KINDS[what] ?? what[0].toUpperCase() + what.slice(1).replace(/_/g, " ") : "Building");

/** Something to ride to. e and n are on the grid of its place, x and y on the map of the world. */
export interface Poi { name: string; what: string; place: string; e: number; n: number; x: number; y: number; h?: number; section: Section }
export type Frame = [number, number, number, number];

/** Metres on a place's grid to metres on the map of the world, and back. */
export const onto = ({ at: [turn, e, n] }: Site, a: number, b: number) => ({ x: a * Math.cos(turn) - b * Math.sin(turn) + e, y: a * Math.sin(turn) + b * Math.cos(turn) + n });
export const off = ({ at: [turn, e, n] }: Site, x: number, y: number) => ({ e: (x - e) * Math.cos(turn) + (y - n) * Math.sin(turn), n: (y - n) * Math.cos(turn) - (x - e) * Math.sin(turn) });

/** Everything the map shows of one place, whether or not the rider is there. */
export class Sheet {
  readonly lines: { way: Route; box: Frame; path: Path2D }[];
  readonly water: { path: Path2D; width: number }[];
  readonly lakes = new Path2D();
  readonly pois: Poi[] = [];
  private readonly trees = new Map<string, Tree>();

  constructor(readonly site: Site, readonly pack: Pack, readonly roads: Roads, readonly nav: Nav, stops = new Stops(roads.ways, pack.fun), views = new Views(roads.ways, pack.views)) {
    const { features, lanes, fun, town, bazaar } = pack, { ways } = roads;
    const add = (section: Section, name: string, what: string, e: number, n: number, h?: number) => this.pois.push({ name, what, place: site.id, e, n, ...onto(site, e, n), h, section });
    for (const way of ways) for (const p of way.sights) { const q = way.at(p.at_m); add("sight", p.name, p.name.includes("Pass") ? "Mountain pass" : p.name.includes("portal") ? "Tunnel entrance" : "Place on the road", q.e, q.n, q.h); }
    for (const s of stops.all) add("food", s.name, `Stop here for ${s.dish.name}. ${s.real ? "Real place on OpenStreetMap, menu made up" : "Stall made up for the game"}`, s.e, s.n, s.h);
    for (const j of fun.signs) { const q = ways[j.street === undefined ? 0 : j.street + 1].at(j.at_m); add("joke", "Joke board", (j.lines ?? []).join(" ").replaceAll("~", " "), q.e, q.n, q.h); }
    for (const v of views.all) add("view", v.name, `Auto ride looks this way as it goes by. ${v.named ? "Name from OpenStreetMap" : "Found from the shape of the land"}`, v.e, v.n, v.h);
    for (const t of town.marks) if (t.name) add("sight", t.name, t.what ?? "Temple", t.e, t.n, t.h);
    for (const p of town.spots) if (!town.marks.some((t) => t.name === p.name)) { const q = ways[p.street + 1].at(p.at_m); add("sight", p.name, `Part of ${roads.region.town}`, q.e, q.n, q.h); }
    for (const h of town.houses) if (h.name) add(sectionOf(h.what), h.name, label(h.what), h.e, h.n, h.floor);
    for (const s of bazaar.shops) if (s.name) add(sectionOf(s.what), s.name, label(s.what), s.e, s.n, s.h);
    this.lines = ways.filter((w) => !w.file.to).map((way) => {
      const path = new Path2D(), b: Frame = [1e9, 1e9, -1e9, -1e9];
      way.file.points.forEach(([e, n], i) => { if (i) path.lineTo(e, n); else path.moveTo(e, n); b[0] = Math.min(b[0], e); b[1] = Math.min(b[1], n); b[2] = Math.max(b[2], e); b[3] = Math.max(b[3], n); });
      return { way, box: b, path };
    });
    this.water = [...features.rivers, ...lanes.rivers].map((r) => {
      const path = new Path2D();
      let pen = false;
      for (const [e, n, h] of r.points) { if (h === null) { pen = false; continue; } if (pen) path.lineTo(e, n); else path.moveTo(e, n); pen = true; }
      return { path, width: r.width };
    });
    for (const { rows } of features.lakes) for (const [s, w, e] of rows) this.lakes.rect(w, s, e - w, features.lake_cell);
  }

  /** The sheet of a place that is open. */
  static of(site: Site, { pack, world, nav }: Land) { return new Sheet(site, pack, world.streets, nav, world.stops, world.views); }
  /** The sheet of any other place, read from its files. */
  static async open(site: Site, index: Index) {
    const pack = await loadPack(site.id, index), roads = new Roads(new Route(pack.route), pack.region, pack.lanes);
    return new Sheet(site, pack, roads, new Nav(roads));
  }

  /** The ways from the join with another place to everywhere here. */
  from(place: string): Tree {
    let t = this.trees.get(place);
    if (!t) { const [e, n] = this.site.doors[place].at; this.trees.set(place, t = this.nav.spread(this.nav.nearest(e, n).node)); }
    return t;
  }
}
