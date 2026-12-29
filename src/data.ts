import { load } from "./files";

let folder = "";
/** A file of the open route. */
export const at = (file: string) => `routes/${folder}/${file}`;
/** Opens a route by its folder, or the first one listed, and tells where it is. */
export async function openPack(name: string | null): Promise<string> {
  const all = JSON.parse(await (await load("routes/index.json")).text()) as string[];
  folder = name && all.includes(name) ? name : all[0];
  return at("");
}

/** Names and speeds of one route. Speeds are metres a second: auto ride and moving traffic. */
export interface Pace { cruise: number; traffic: number }
export interface Region { town: string; /** Where rides begin, on the main road unless another is named. */ start: { name: string; road?: string; at_m: number }; intro: string; card: string; finish: string; roads: (Pace & { from_km: number; name: string })[]; streets: Pace; highways: Pace; snow?: { road: string; from_km: number; full_km: number; reach: number; fade: number } }

export interface Style { from_km: number; name: string; width_m: number; lines: boolean; edge: "rail_striped" | "blocks" | "none"; surface?: "asphalt" | "concrete" | "paving" }
export interface Range { from_m: number; to_m: number; side: "left" | "right"; height_m?: number }
export interface Place { name: string; name_hi: string | null; at_m: number; height_m: number }
/** A shed is a roof against snow: it stands in the open. */
export interface Tunnel { name: string | null; from_m: number; to_m: number; shed: boolean; maxspeed: string | null; portals: { name: string; text: string[]; look: "hall" | "canopy" }[] }
export interface RouteFile {
  name: string; step_m: number; length_m: number; points: [number, number, number][];
  segments: { from_m: number; to_m: number; bridge?: string }[];
  places: Place[]; styles: Style[]; walls: Range[]; barriers: Range[]; tunnels?: Tunnel[];
  /** Joins another road at its far end, so arriving there is no finish. */ through?: boolean;
}
export interface Sign {
  type: string; at_m: number; side: "left" | "right"; street?: number; name?: string; name_hi?: string | null; km?: number; percent?: number; kmh?: string; feature_at_m?: number; lines?: string[];
}
export interface Box { west: number; south: number; east: number; north: number; cell: number }
export interface GroundFile { near: Box; far: Box; cover: Box & { width: number; height: number } }
export interface TileInfo { file: string; east: number; north: number; base_m: number; size: number }
export interface Features {
  buildings: [number, number, number, number, number, number, number, number][];
  rivers: { width: number; points: [number, number, number][] }[];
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
  streets: { name: string | null; kind: string; width_m: number; surface: string | null; step_m: number; points: [number, number, number][]; bridges: { from_m: number; to_m: number; river: string | null; osm_way: number; style?: string }[]; through?: boolean; walls?: Range[]; barriers?: Range[]; tunnels?: Tunnel[]; places?: Place[] }[];
  rivers: { name: string; width: number; points: [number, number, number][] }[];
}
export interface House { e: number; n: number; yaw: number; width: number; depth: number; low: number; high: number; floor: number; levels: number; zone: "village" | "bazaar" | "hotels"; shop: boolean; name?: string; what?: string; generated: boolean }
export interface TownFile extends BazaarFile { houses: House[]; marks: { kind: string; name: string; e: number; n: number; h: number }[]; spots: { name: string; street: number; at_m: number; back: boolean }[] }

export async function json<T>(file: string): Promise<T> {
  return JSON.parse(await (await load(at(file))).text()) as T;
}
export async function binary(file: string): Promise<ArrayBuffer> {
  return (await load(at(file))).arrayBuffer();
}
export const blob = (file: string) => load(at(file));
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
