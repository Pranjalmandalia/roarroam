import type { Pace, Region, StreetsFile } from "../data";
import { Route } from "./route";

const PAVED: Record<string, "asphalt" | "concrete" | "paving"> = { asphalt: "asphalt", concrete: "concrete", paved: "asphalt", paving_stones: "paving" };

/** The main road and the streets of a place, by name and speed: enough to find a way over them. */
export class Roads {
  /** The main road, the streets as numbered in the file, and last the starts of the neighbours' roads. */
  readonly ways: Route[];

  constructor(readonly main: Route, readonly region: Region, file: StreetsFile) {
    this.ways = [main, ...file.streets.map((s) => {
      const surface = s.kind === "pedestrian" ? "concrete" : PAVED[s.surface ?? ""] ?? (["highway", "trunk", "primary", "secondary", "tertiary"].includes(s.kind) ? "asphalt" : "concrete");
      return new Route({
        name: s.name ?? "", step_m: s.step_m, length_m: (s.points.length - 1) * s.step_m, points: s.points,
        segments: s.bridges.map((b) => ({ from_m: b.from_m, to_m: b.to_m, bridge: b.style ?? "yes" })),
        places: s.places ?? [], walls: s.walls ?? [], barriers: s.barriers ?? [], tunnels: s.tunnels, through: s.through, to: s.to, pace: s.pace,
        styles: s.styles ?? [{ from_km: 0, name: s.name ?? "", width_m: s.width_m, lines: s.kind === "trunk" || s.kind === "highway", edge: s.kind === "highway" ? "rail_striped" : "none", surface }],
      });
    })];
  }

  private stretch(s: number) { return this.region.roads.reduce((a, r) => (s >= r.from_km * 1000 ? r : a)); }
  name(way: Route, s: number): string { return way === this.main ? this.stretch(s).name : way.file.name || `${this.region.town} lane`; }
  pace(way: Route, s: number): Pace { return way.file.pace ?? (way === this.main ? this.stretch(s) : way.long ? this.region.highways : this.region.streets); }
}
