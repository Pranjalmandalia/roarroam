import { load } from "./files";

/** A long road through several places, named in the order they are ridden. */
export interface Trip { id: string; name: string; from: string; to: string; legs: string[] }
/** The places of the world, the first one to start in. */
export interface Index { places: { id: string; name: string }[]; sections: Section[]; trips: Trip[] }
/** Places whose roads join, far from those of other sections. */
export interface Section { id: string; name: string; state: string; places: string[] }
/** One place on the map of the whole world. at: turn and shift onto that map. Points are metres on the place's own grid. */
export interface Site {
  id: string; town: string; /** What the town is, where it is not a town. */ kind?: string; at: [turn: number, e: number, n: number]; box: [number, number, number, number]; main: [number, number][];
  sights: { name: string; what: string; e: number; n: number; h: number; section: "sight" }[];
  /** Where its roads meet other places, and the way from there to each other door: metres and line. */
  doors: Record<string, { at: [number, number, number]; to: Record<string, [number, [number, number][]]> }>;
}
export interface WorldFile { pictures: { section: string; file: string; west: number; south: number; east: number; north: number }[]; places: Site[] }
/** The country, in metres of the map of the world: rings and lines as east, north, east, north..., and the names of its states, the largest first. */
export interface India { outline: number[][]; lines: number[][]; names: [string, number, number][] }
/** How a neighbour's grid lies on this one (turned, then moved), and the first stretch of its road. */
export interface Join { to: string; turn: number; shift: [number, number, number]; road: StreetsFile["streets"][number] }
export interface JoinsFile { joins: Join[]; /** Squares, in border.bin one after another, that say where land is this place's own and not that neighbour's. */ borders: { to: string; west: number; south: number; cell: number; size: number }[] }

export const common = async <T>(file: string) => JSON.parse(await (await load(`routes/${file}`)).text()) as T;

/** The files of one place. */
export class Folder {
  constructor(readonly id: string) {}
  at(file: string) { return `routes/${this.id}/${file}`; }
  readonly blob = (file: string) => load(this.at(file));
  async json<T>(file: string) { return JSON.parse(await (await this.blob(file)).text()) as T; }
  async binary(file: string) { return (await this.blob(file)).arrayBuffer(); }
}

/** Names and speeds of one route. Speeds are metres a second: auto ride and moving traffic. */
export interface Pace { cruise: number; traffic: number }
export interface Region { town: string; /** Where rides begin: on the main road unless another is named, or without at_m at the town's starting point of that name. */ start: { name: string; road?: string; at_m?: number; back?: boolean }; intro: string; card: string; finish: string; roads: (Pace & { from_km: number; name: string })[]; streets: Pace; highways: Pace; snow?: { road: string; from_km: number; full_km: number; reach: number; fade: number }; /** The kind of country: Himalayan unless it is the Western Ghats, with rainforest, coffee, grassy tops and red earth. */ land?: "ghats" }

export interface Style { from_km: number; name: string; width_m: number; lines: boolean; edge: "rail_striped" | "blocks" | "none"; surface?: "asphalt" | "concrete" | "paving" | "dirt" | "lane";
  /** Stretches of a track, in km, where the rock lies bare in broken slabs. */ slabs?: [number, number][];
  /** Stretches where the tarmac has broken away, in km, and how much of it, 0 to 1. */ broken?: [number, number, number][] }
export interface Range { from_m: number; to_m: number; side: "left" | "right"; height_m?: number }
export interface Place { name: string; name_hi: string | null; at_m: number; height_m: number }
/** A shed is a roof against snow: it stands in the open. */
export interface Tunnel { name: string | null; from_m: number; to_m: number; shed: boolean; maxspeed: string | null; portals: { name: string; text: string[]; look: "hall" | "canopy" }[] }
export interface RouteFile {
  name: string; step_m: number; length_m: number; points: [number, number, number][];
  segments: { from_m: number; to_m: number; bridge?: string }[];
  places: Place[]; styles: Style[]; walls: Range[]; barriers: Range[]; tunnels?: Tunnel[];
  /** Joins another road at its far end, so arriving there is no finish. */ through?: boolean;
  /** The start of a neighbour's road, drawn by that neighbour. */ to?: string; pace?: Pace;
}
export interface Sign {
  type: string; at_m: number; side: "left" | "right"; street?: number; name?: string; name_hi?: string | null; km?: number; percent?: number; kmh?: string; feature_at_m?: number; lines?: string[];
}
export interface Box { west: number; south: number; east: number; north: number; cell: number }
export interface GroundFile { near: Box; far: Box; cover: Box & { width: number; height: number } }
export interface TileInfo { file: string; east: number; north: number; base_m: number; size: number }
export interface Features {
  /** East, north, length, depth, angle, storeys (0 unknown), lowest and highest ground, and the way the front faces. */
  buildings: [number, number, number, number, number, number, number, number, number][];
  rivers: { width: number; points: [number, number, number][] }[];
  /** Still water: its height, and strips one cell deep given as south edge, west end, east end. */
  lakes: { level: number; rows: [number, number, number][] }[];
  lake_cell: number;
}

export interface FunFile {
  signs: Sign[];
  stops: { street?: number; at_m: number; side: "left" | "right"; dish: string; name: string; real: boolean }[];
  dishes: Record<string, { name: string; look: "noodles" | "soup" | "dumplings" | "siddu" | "paratha" | "rice"; menu: string[]; serve: string; done: string; bites: string[] }>;
}
export interface ViewFile { views: { street?: number; at_m: number; name: string; named: boolean; target: [number, number, number] }[] }
export interface BazaarFile {
  shops: { e: number; n: number; h: number; yaw: number; width: number; depth: number; name?: string; what?: string; generated: boolean }[];
  vehicles: { kind: string; e: number; n: number; h: number; yaw: number; pitch: number }[];
  poles: { e: number; n: number; h: number; line?: number }[];
}
export interface StreetsFile {
  streets: { name: string | null; kind: string; width_m: number; surface: string | null; step_m: number; points: [number, number, number][]; bridges: { from_m: number; to_m: number; river: string | null; osm_way: number; style?: string }[]; through?: boolean; walls?: Range[]; barriers?: Range[]; tunnels?: Tunnel[]; places?: Place[]; to?: string; pace?: Pace; styles?: Style[] }[];
  rivers: { name: string; width: number; points: [number, number, number][] }[];
}
export interface House { e: number; n: number; yaw: number; width: number; depth: number; low: number; high: number; floor: number; levels: number; /** old: a British hill station. flats: pale houses of several floors stacked on a slope. kodagu: tiled houses with a veranda. kodagu_town: painted shop houses. */ zone: "village" | "bazaar" | "hotels" | "old" | "flats" | "kodagu" | "kodagu_town"; shop: boolean; name?: string; what?: string; generated: boolean; /** A road runs along the wall, so nothing may stand out from it. */ tight?: boolean }
export interface TownFile extends BazaarFile { houses: House[]; /** Famous buildings, some with their footprint. */ marks: { kind: string; name: string; what?: string; e: number; n: number; h: number; angle?: number; length?: number; depth?: number; lamps?: [number, number, number][]; flag?: [number, number, number]; /** A fort's rampart in stretches, its gates as [e, n, h, way of the road, its half width], and its statues. */ walls?: [number, number, number][][]; gates?: number[][]; statues?: number[][] }[]; spots: { name: string; street: number; at_m: number; back: boolean }[] }

/** A file that every route uses: rock, stones and turf look the same in any valley. */
export const shared = (file: string) => load(`shared/${file}`);

/** Repeatable random numbers, so the same place always looks the same. */
export function random(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
