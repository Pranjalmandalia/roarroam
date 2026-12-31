import * as T from "three";
import { random, type House } from "../data";
import { BOX, Heap } from "./bazaar";
import { detail } from "./ground";
import { FACADE } from "./textures";

const STOREY = 3, BAY = 3;
type V = [number, number, number];
type P2 = [number, number];
export type Corners = [number, number][];

/** Flat faces with their own corner of a picture, gathered into one mesh. Corners go clockwise as seen from the side that shows. */
export class Shell {
  private readonly pos: number[] = []; private readonly nor: number[] = []; private readonly uv: number[] = []; private readonly col: number[] = []; private readonly ids: number[] = [];
  private readonly room: number[] = []; private now = 0;
  /** rooms: every window belongs to a room, which has a number from 0 to 1 that decides when its light goes on. */
  constructor(private readonly rooms = false) {}
  private readonly a = new T.Vector3(); private readonly b = new T.Vector3(); private readonly c = new T.Color();
  /** bend gives the corners their own directions, so that a row of narrow faces looks round. */
  quad(p: V[], uv: Corners, colour: T.ColorRepresentation, bend?: V[]) {
    const at = this.pos.length / 3;
    this.a.set(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]); this.b.set(p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]);
    this.b.cross(this.a).normalize(); this.c.set(colour);
    if (this.rooms) {                                           // narrow faces that share one window share its room
      const u = uv[0][0] * 4 % 1;
      if (!bend || u < 0.02) { const v = Math.sin(p[0][0] * 12.99 + p[0][1] * 78.23 + p[0][2] * 37.72) * 43758.5; this.now = v - Math.floor(v); }
      for (const _ of p) this.room.push(this.now * 255);
    }
    p.forEach((q, i) => { this.pos.push(...q); this.nor.push(...(bend?.[i] ?? [this.b.x, this.b.y, this.b.z])); this.uv.push(...uv[i]); this.col.push(this.c.r, this.c.g, this.c.b); });
    this.ids.push(at, at + 2, at + 1);
    if (p.length > 3) this.ids.push(at, at + 3, at + 2);
  }
  get size() { return this.ids.length; }
  mesh(m: T.Material): T.Mesh {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.pos, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2)); g.setAttribute("color", new T.Float32BufferAttribute(this.col, 3)); g.setIndex(this.ids);
    if (this.rooms) g.setAttribute("room", new T.BufferAttribute(new Uint8Array(this.room), 1, true));
    const o = new T.Mesh(g, m);
    o.castShadow = o.receiveShadow = true;
    return o;
  }
}

/** What the houses of one square are gathered into: a mesh for each material. */
export class Kit { readonly wall = new Shell(true); readonly tin = new Shell(); readonly slate = new Shell(); readonly tile = new Shell(); readonly rail = new Shell(); readonly solid = new Heap(); }

const { BRICK, PLASTER, STONE, PLANK, TIMBER, GALLERY, ARCH, HALF, ROWS } = FACADE;
export const PLAIN = 3;                                                      // the column of the facade picture without a window
/** One bay of a storey: a column and a row of the facade picture. */
export const cell = (col: number, row: number): Corners => {
  const a = col / 4 + 0.004, b = (col + 1) / 4 - 0.004, lo = 1 - (row + 1) / ROWS + 0.003, hi = 1 - row / ROWS - 0.003;
  return [[a, lo], [b, lo], [b, hi], [a, hi]];
};
export const DOT: Corners = cell(PLAIN, PLASTER).map(([u, v]) => [u * 0.1 + 0.8, v * 0.1 + (1 - 1.5 / ROWS) * 0.9]);      // a scrap of plain plaster for mouldings and slabs

/** A corner of the floor plan and the way out from it, per metre. */
interface Stake { p: P2; out: P2 }
/** A wall seen from outside, left to right. A round one shows a single bay. */
interface Wall { stakes: Stake[]; front: boolean; round: boolean }

const line = (a: P2, b: P2, out: P2): Stake[] => [{ p: a, out }, { p: b, out }];
const arc = (x: number, z: number, r: number, from: number, to: number, n: number): Stake[] =>
  Array.from({ length: n + 1 }, (_, i) => { const t = from + ((to - from) * i) / n, o: P2 = [Math.sin(t), Math.cos(t)]; return { p: [x + r * o[0], z + r * o[1]], out: o }; });
const QUARTER = Math.PI / 2;

/** A rectangle whose front corners may be round. */
function plan(X: number, Z: number, left: number, right: number, n: number): Wall[] {
  const flat = (a: P2, b: P2, out: P2, front = false): Wall => ({ stakes: line(a, b, out), front, round: false }), walls = [flat([-X + left, Z], [X - right, Z], [0, 1], true)];
  if (right) walls.push({ stakes: arc(X - right, Z - right, right, 0, QUARTER, n), front: true, round: true });
  walls.push(flat([X, Z - right], [X, -Z], [1, 0]), flat([X, -Z], [-X, -Z], [0, -1]), flat([-X, -Z], [-X, Z - left], [-1, 0]));
  if (left) walls.push({ stakes: arc(-X + left, Z - left, left, -QUARTER, 0, n), front: true, round: true });
  return walls;
}
/** The whole way round, closed, with the corners cut so that anything built outwards meets. */
function round(walls: Wall[]): Stake[] {
  const all: Stake[] = [];
  for (const w of walls) for (const s of w.stakes) {
    const last = all[all.length - 1];
    if (last && Math.hypot(last.p[0] - s.p[0], last.p[1] - s.p[1]) < 0.01) { if (last.out[0] * s.out[0] + last.out[1] * s.out[1] < 0.5) last.out = [last.out[0] + s.out[0], last.out[1] + s.out[1]]; } else all.push({ p: s.p, out: s.out });
  }
  const a = all[0], z = all[all.length - 1];
  if (a.out[0] * z.out[0] + a.out[1] * z.out[1] < 0.5) a.out = [a.out[0] + z.out[0], a.out[1] + z.out[1]];
  all[all.length - 1] = a;
  return all;
}

/**
 * One house. The footprint is the map's; the rest follows photos of the valley: old houses with a wooden floor standing out over a stone and timber base
 * under heavy slates, painted village houses with galleries, hill-station houses with steep gables and timber fronts, and town hotels with round corners,
 * bow windows, corner towers and unfinished roofs.
 */
export function house(h: House, x: number, y: number, kit: Kit) {
  const r = random(Math.round(h.e * 17 + h.n * 5)), pick = <X,>(list: X[]) => list[Math.floor(r() * list.length)], chance = (p: number) => r() < p;
  const s = Math.sin(h.yaw), c = Math.cos(h.yaw), y0 = h.floor, X = h.width / 2, Z = h.depth / 2, home = h.zone === "kodagu", shops = h.zone === "kodagu_town", levels = home ? Math.min(h.levels, 2) : h.levels, top = y0 + levels * STOREY, fine = detail.light ? 3 : 6;
  // Local: +x along the front, +z towards the street.
  const at = (a: number, up: number, z: number): V => [x + a * c + z * s, up, -(y - a * s + z * c)], dir = ([a, z]: P2): V => [a * c + z * s, 0, a * s - z * c];
  const off = (k: Stake, d: number, up: number) => at(k.p[0] + k.out[0] * d, up, k.p[1] + k.out[1] * d);
  const m = new T.Matrix4(), turn = new T.Matrix4().makeBasis(new T.Vector3(c, 0, s), new T.Vector3(0, 1, 0), new T.Vector3(-s, 0, c)).setPosition(x, 0, -y);
  const box = (a: number, up: number, z: number, sx: number, sy: number, sz: number, colour: T.ColorRepresentation) =>
    kit.solid.add(BOX, m.makeScale(sx, sy, sz).setPosition(a, up, -z).premultiply(turn), colour);

  const village = h.zone === "village", hill = h.zone === "old", old = village && levels > 1 && !h.shop && Math.min(X, Z) < 7 && chance(0.42) && !h.tight;
  const row = home || shops ? PLASTER : old ? pick([TIMBER, TIMBER, TIMBER, STONE]) : hill ? pick([PLASTER, STONE, HALF, HALF, PLASTER, STONE]) : village ? pick([TIMBER, STONE, STONE, BRICK, PLASTER, PLASTER, PLASTER, PLASTER, PLANK]) : h.zone === "flats" ? pick([PLASTER, PLASTER, PLASTER, PLASTER, PLASTER, PLASTER, PLASTER, BRICK]) : h.zone === "bazaar" ? pick([BRICK, BRICK, PLASTER, PLASTER, PLASTER, STONE]) : pick([PLASTER, PLASTER, PLASTER, STONE, BRICK, PLANK]);
  const tint = new T.Color(home || shops ? pick(home ? [0xffffff, 0xffffff, 0xfaf1da, 0xf3e6c4, 0xdfeadb, 0xbfd8ea, 0xf4dcd0] : [0xffffff, 0xf6ecd2, 0xf3dd9c, 0xcfe3d8, 0xf0cdbd, 0xcfdcea, 0xe8d6e6]) : row === PLASTER ? pick(h.zone === "flats" ? [0xffffff, 0xf7efdc, 0xf4cfc6, 0xefb9ae, 0xf6e3b4, 0xdfe6d2, 0xf2d9c4, 0xe6e4de] : [0xffffff, 0xf6e7bd, 0xf1cfa2, 0xc9dc86, 0xe9b7a0, 0xbfd9d6, 0xffffff, 0xf3d777]) : row === PLANK ? pick([0x6fa8d6, 0xc99a62, 0x9fc7a4, 0xb9875a]) : 0xffffff).multiplyScalar(0.86 + r() * 0.14);
  const upper = hill ? (chance(0.75) ? HALF : row) : levels > 2 && h.zone !== "flats" && !shops && chance(0.35) ? pick([PLASTER, PLANK, BRICK]) : row, porch = hill ? pick([STONE, STONE, ARCH, BRICK]) : row === PLASTER && chance(0.4) ? ARCH : row, trim = hill ? pick([0x33261d, 0x2f5a44, 0x7a2a22, 0xf2eee4]) : pick([0xf2eee4, 0xf2eee4, 0xb23a2e, 0xd9c9a5, 0x8a5a36]);

  /** A band along the walls from one distance out to another: slabs, mouldings and parapets. */
  const band = (path: Stake[], from: number, to: number | ((i: number) => number), lo: number, hi: number, colour: T.ColorRepresentation, inside = false) => {
    const d = typeof to === "number" ? () => to : to;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1], p = d(i), q = d(i + 1);
      kit.wall.quad([off(a, p, lo), off(b, q, lo), off(b, q, hi), off(a, p, hi)], DOT, colour);
      kit.wall.quad([off(a, p, hi), off(b, q, hi), off(b, from, hi), off(a, from, hi)], DOT, colour);
      if (inside) kit.wall.quad([off(b, from, lo), off(a, from, lo), off(a, from, hi), off(b, from, hi)], DOT, colour); else kit.wall.quad([off(a, from, lo), off(b, from, lo), off(b, q, lo), off(a, p, lo)], DOT, colour);
    }
  };
  const storey = (walls: Wall[], lo: number, line: number, ground: boolean, tone: T.ColorRepresentation) => {
    for (const w of walls) {
      const a = w.stakes[0].p, b = w.stakes[w.stakes.length - 1].p, long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (long < 0.05) continue;
      if (w.round) {
        const uv = cell(ground && line !== ARCH ? pick([0, PLAIN]) : pick([0, 1, 1]), line), n = w.stakes.length - 1, u = (i: number) => uv[0][0] + ((uv[1][0] - uv[0][0]) * i) / n;
        for (let i = 0; i < n; i++) {
          const p = w.stakes[i], q = w.stakes[i + 1], np = dir(p.out), nq = dir(q.out);
          kit.wall.quad([off(p, 0, lo), off(q, 0, lo), off(q, 0, lo + STOREY), off(p, 0, lo + STOREY)], [[u(i), uv[0][1]], [u(i + 1), uv[0][1]], [u(i + 1), uv[2][1]], [u(i), uv[2][1]]], tone, [np, nq, nq, np]);
        }
        continue;
      }
      const bays = Math.max(1, Math.round(long / BAY)), p = (t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      for (let i = 0; i < bays; i++) {
        const u = p(i / bays), v = p((i + 1) / bays);
        const col = line === GALLERY ? pick(w.front ? [0, 1, 1, 2] : [0, 1, PLAIN]) : w.front ? (ground ? pick([0, 2, line === ARCH ? 2 : PLAIN]) : i % 2 && chance(0.7) ? 2 : chance(0.5) ? 1 : 0) : chance(0.45) ? PLAIN : 0;
        kit.wall.quad([at(u[0], lo, u[1]), at(v[0], lo, v[1]), at(v[0], lo + STOREY, v[1]), at(u[0], lo + STOREY, u[1])], cell(col, line), tone);
      }
    }
  };
  /** A stone footing down to the lowest ground. On a steep slope there are whole storeys below the street. */
  const footing = (walls: Wall[]) => {
    const drop = y0 - h.low + 0.7, deep = Math.max(0, Math.floor((drop - 1.6) / STOREY)), lot = random(Math.round(h.n * 13 + h.e * 7)), style = row === TIMBER || row === HALF ? STONE : row;
    for (const w of walls) for (let k = 0; k < w.stakes.length - 1; k++) {
      const a = w.stakes[k].p, b = w.stakes[k + 1].p, n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3)), p = (t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      for (let i = 0; i < n; i++) for (let l = 0; l < drop; l += STOREY) {
        const u = p(i / n), v = p((i + 1) / n), hi = y0 - l, lo = Math.max(y0 - drop, hi - STOREY), lived = l < deep * STOREY;
        kit.wall.quad([at(u[0], lo, u[1]), at(v[0], lo, v[1]), at(v[0], hi, v[1]), at(u[0], hi, u[1])], lived ? cell(lot() < 0.4 ? PLAIN : 0, style) : cell(PLAIN, STONE), lived ? tint : 0xcfc8bc);
      }
    }
  };
  /** A sloping roof over a rectangle: two gables, or four slopes, with a small window standing in the front one. */
  const roof = (A: number, B: number, up: number, slate: boolean, hip: boolean, wall: T.ColorRepresentation) => {
    const tiled = home || shops, kind = tiled ? kit.tile : slate ? kit.slate : kit.tin, colour = tiled ? pick([0xffffff, 0xf2dcd2, 0xd9bdb2, 0xffe6d8]) : slate ? 0xffffff : pick([0x3f9a6b, 0x2f8f86, 0xb8453a, 0xb8453a, 0xa8adb0, 0x3d6fa8, 0xc7cbcc, 0xc27b86]);
    const over = h.tight ? 0.25 : 0.9, along = A >= B, half = along ? B : A, L = (along ? A : B) + over * (hip ? 1 : 0.7), W = half + over, rise = Math.min(W * (slate ? 0.5 : 0.56), 2 + W * 0.16) * (hill ? 1.7 : 1), eave = up - over * (rise / W) * 0.6 + 0.02;
    const g = (a: number, v: number, b: number) => along ? at(a, v, b) : at(b, v, -a), ridge = hip ? Math.max(0.02, L - W) : L, peak = eave + rise;
    for (const q of [-1, 1]) {
      const u = L / 1.5, k = ridge / 1.5;
      kind.quad([g(-L * q, eave, W * q), g(L * q, eave, W * q), g(ridge * q, peak, 0), g(-ridge * q, peak, 0)], [[0, 0], [u, 0], [(u + k) / 2, 1.4], [(u - k) / 2, 1.4]], colour);
      if (hip) kind.quad([g(L * q, eave, W * q), g(L * q, eave, -W * q), g(ridge * q, peak, 0)], [[0, 0], [W / 1.5, 0], [W / 3, 1.4]], colour);
      else { const end = (along ? A : B) * q, [a, b, d] = cell(PLAIN, hill ? HALF : tiled ? PLASTER : PLANK); kit.wall.quad([g(end, up, half * q), g(end, up, -half * q), g(end, peak - 0.04, 0)], [a, b, [(a[0] + b[0]) / 2, d[1]]], hill ? 0xffffff : tiled ? wall : 0xd8a56c); }
    }
    if (hip) box(0, peak, 0, along ? ridge * 2 + 0.2 : 0.22, 0.12, along ? 0.22 : ridge * 2 + 0.2, tiled ? 0x7d3524 : colour);
    if (!tiled && along && rise > 1.7 && A > 2.6 && chance(hip ? 0.6 : 0.3)) for (const a of ridge > 4 && chance(0.6) ? [-ridge * 0.6, ridge * 0.6] : [0]) {
      const wide = 0.42 * rise + 0.15, lo = eave + rise * 0.3, mid = eave + rise * 0.62, hi = eave + rise * 0.9, back = (v: number) => W * (1 - (v - eave) / rise), front = back(lo), uv = cell(0, ARCH), lip = front + 0.22;
      kit.wall.quad([at(a - wide, lo, front), at(a + wide, lo, front), at(a + wide, mid, front), at(a - wide, mid, front)], uv, wall);
      kit.wall.quad([at(a - wide, mid, front), at(a + wide, mid, front), at(a, hi, front)], DOT, wall);
      for (const q of [-1, 1]) {
        const side = a + wide * q, tip = [at(side, lo, front), at(side, mid, front), at(side, mid, back(mid))];
        kit.wall.quad(q > 0 ? [tip[0], tip[2], tip[1]] : tip, DOT, wall);
        const far = a + (wide + 0.2) * q, low = mid - ((hi - mid) * 0.2) / wide, slope = [at(far, low, lip), at(a, hi, lip), at(a, hi, back(hi)), at(far, low, back(low))];
        kind.quad(q > 0 ? slope : [slope[1], slope[0], slope[3], slope[2]], [[0, 0], [0, 0.8], [1, 0.8], [1, 0]], colour);
      }
    }
  };

  // Old house: the top floor is wood and stands out all round.
  if (old) {
    const out = 0.7 + r() * 0.25, base = plan(X, Z, 0, 0, 1), room = plan(X + out, Z + out, 0, 0, 1), lo = top - STOREY, wood = new T.Color(pick([0xffffff, 0xe9d3bd, 0xd9c0a6, 0x9fd0cd])).multiplyScalar(0.9 + r() * 0.1);
    footing(base);
    for (let l = 0; l < levels - 1; l++) storey(base, y0 + l * STOREY, row, !l, tint);
    storey(room, lo, GALLERY, false, wood);
    box(0, lo - 0.08, 0, (X + out) * 2 + 0.1, 0.2, (Z + out) * 2 + 0.1, 0x5b3b24);
    for (const q of [-1, 1]) for (let i = 0, n = Math.round(X); i <= n; i++) box(-X + (i * 2 * X) / n, lo - 0.28, q * (Z + out / 2), 0.16, 0.2, out + 0.3, 0x4a3020);
    for (const a of [-1, 1]) for (const z of [-1, 1]) box(a * (X + out), lo + STOREY / 2, z * (Z + out), 0.2, STOREY, 0.2, 0x5b3b24);
    roof(X + out, Z + out, top, !chance(0.2), chance(0.35), wood);
    return;
  }

  // House of the coffee country: pale walls under a big tiled roof, the ground floor set back behind a veranda on pillars.
  if (home) {
    const deep = h.shop ? 0 : Math.min(2.1, Z * 0.6), walls = plan(X, Z, 0, 0, 1), wood = pick([0x6b3f22, 0x7a2a22, 0x4a3020]), RED = 0x8a3b2a, edge = Z - 0.18, n = Math.max(2, Math.round(X * 2 / 2.6));
    footing(walls);
    storey(plan(X, Z - deep / 2, 0, 0, 1).map((w) => ({ ...w, stakes: w.stakes.map((k): Stake => ({ p: [k.p[0], k.p[1] - deep / 2], out: k.out })) })), y0, PLASTER, true, tint);
    for (let l = 1; l < levels; l++) storey(walls, y0 + l * STOREY, PLASTER, false, tint);
    box(0, y0 + 0.25, -deep / 2, X * 2 + 0.06, 0.5, Z * 2 - deep + 0.06, RED);                    // red oxide along the foot of the wall
    roof(X, Z, top, false, chance(0.65), tint);
    if (!deep) return;
    box(0, y0 - 0.1, Z - deep / 2, X * 2 + 0.1, 0.36, deep + 0.1, RED); box(0, y0 + STOREY - 0.06, Z - deep / 2, X * 2, 0.12, deep, 0xe8e0cc); box(0, y0 + STOREY - 0.25, edge, X * 2, 0.3, 0.2, wood);
    for (let i = 0; i <= n; i++) { const a = -X + 0.18 + (i * (X * 2 - 0.36)) / n; box(a, y0 + STOREY / 2, edge, 0.24, STOREY, 0.24, 0xf4efe2); box(a, y0 + 0.45, edge, 0.36, 0.8, 0.36, 0xf4efe2); }
    return;
  }

  const large = Math.min(X, Z) > 7, flat = levels > 1 && !hill && (large ? chance(0.7) : chance(h.zone === "bazaar" || shops ? 0.6 : h.zone === "hotels" || h.zone === "flats" ? 0.45 : 0.1));
  // Round corners, on town houses above all. A shop needs its whole front.
  const most = Math.min(3, X * 0.85, Z * 0.85), bend = !h.shop && levels > 1 && most > 1.5 && chance(village || shops ? 0.16 : 0.5) ? most * (0.75 + r() * 0.25) : 0, sides = bend ? pick([[1, 0], [0, 1], [1, 1]]) : [0, 0];
  const left = X - bend * 2 < 0.6 && sides[0] && sides[1] ? 0 : bend * sides[0], right = bend * sides[1], walls = plan(X, Z, left, right, fine), whole = round(walls);
  const small = flat && !village && levels > 3 && chance(0.4), body = small ? levels - 1 : levels, roofAt = y0 + body * STOREY;
  footing(walls);
  for (let l = 0; l < body; l++) storey(walls, y0 + l * STOREY, l ? (l === levels - 1 ? upper : row) : porch, !l, tint);
  if (!village && row !== PLANK && chance(0.6)) for (let l = 1; l < body; l++) band(whole, 0, 0.1, y0 + l * STOREY - 0.14, y0 + l * STOREY + 0.06, trim);

  // The front: a bow window up the wall, or balconies: straight, curved outwards, or a gallery right round.
  const span = X * 2 - left - right, mid = (left - right) / 2, bow = !h.tight && levels > 1 && span > 5 && chance(village || shops ? 0.14 : hill ? 0.35 : 0.3);
  if (bow) {
    const wide = Math.min(1.9, span * 0.3), deep = 0.95, a0 = mid + (chance(0.5) ? 0 : pick([-1, 1]) * (span / 2 - wide - 0.4)), n = fine + 2, lo = y0 + STOREY, hi = roofAt - (flat ? 0 : 0.35), tin = pick([0x3f9a6b, 0xb8453a, 0x3d6fa8, 0xa8adb0]);
    const ring = arc(0, 0, 1, -QUARTER, QUARTER, n).map(({ p, out }): Stake => ({ p: [a0 + p[0] * wide, Z + p[1] * deep], out }));
    for (let v = lo; v < hi - 0.5; v += STOREY) {
      const tall = Math.min(STOREY, hi - v), uv = cell(1, row === PLASTER ? PLASTER : row), u = (i: number) => uv[0][0] + ((uv[1][0] - uv[0][0]) * i) / n;
      for (let i = 0; i < n; i++) { const p = ring[i], q = ring[i + 1], np = dir(p.out), nq = dir(q.out); kit.wall.quad([off(p, 0, v), off(q, 0, v), off(q, 0, v + tall), off(p, 0, v + tall)], [[u(i), uv[0][1]], [u(i + 1), uv[0][1]], [u(i + 1), uv[2][1]], [u(i), uv[2][1]]], tint, [np, nq, nq, np]); }
      band(ring, -0.1, 0.09, v - 0.1, v + 0.08, trim);
    }
    for (let i = 0; i < n; i++) {
      kit.wall.quad([at(a0, lo - 0.9, Z), off(ring[i + 1], 0, lo), off(ring[i], 0, lo)], DOT, trim);
      if (flat) kit.tin.quad([off(ring[i], 0.2, hi), off(ring[i + 1], 0.2, hi), at(a0, hi + 0.9, Z)], [[i / 2, 0], [i / 2 + 0.5, 0], [i / 2 + 0.25, 0.6]], tin);
    }
  } else if (levels > 1 && chance(0.82)) {
    const deep = h.tight ? 0.12 : 0.85 + r() * 0.35, style = village ? pick([0, 0, 2]) : pick([0, 1, 1, 2]), rc = style === 1 ? 0xffffff : pick([0xd9a45e, 0xb9793f, 0xffffff, 0x8a4f2c, 0x4fa39b]), v0 = 1 - (style + 1) / 3, v1 = 1 - style / 3;
    const shape = !h.shop && chance(village ? 0.3 : 0.15) ? "wrap" : !left && !right && chance(village ? 0.12 : 0.45) ? "curve" : "front", n = shape === "curve" ? (detail.light ? 5 : 10) : 0;
    const path = shape === "wrap" ? whole : shape === "curve" ? Array.from({ length: n + 1 }, (_, i): Stake => ({ p: [-X + (2 * X * i) / n, Z], out: [0, 1] })) : [...(left ? walls[walls.length - 1].stakes : []), ...walls[0].stakes, ...(right ? walls[1].stakes : [])];
    const reach = (i: number) => shape === "curve" ? (h.tight ? 0 : 0.35) + (deep + 0.2) * Math.sin((Math.PI * i) / n) ** 0.7 : deep;
    for (let l = 1; l < body; l++) {
      const lo = y0 + l * STOREY;
      band(path, 0, (i) => reach(i) + 0.03, lo - 0.16, lo + 0.05, trim);
      let u = 0;
      for (let i = 0; i < path.length - 1; i++) {
        const a = off(path[i], reach(i), lo + 0.05), b = off(path[i + 1], reach(i + 1), lo + 0.05), to = u + Math.hypot(b[0] - a[0], b[2] - a[2]) / 1.6;
        if (to - u > 0.02) kit.rail.quad([a, b, [b[0], lo + 1, b[2]], [a[0], lo + 1, a[2]]], [[u, v0], [to, v0], [to, v1], [u, v1]], rc);
        u = to;
      }
      if (shape !== "wrap") for (const i of [0, path.length - 1]) { const a = off(path[i], 0, lo + 0.05), b = off(path[i], reach(i), lo + 0.05); kit.rail.quad([a, b, [b[0], lo + 1, b[2]], [a[0], lo + 1, a[2]]], [[0, v0], [0.6, v0], [0.6, v1], [0, v1]], rc); }
      if (shape !== "curve" && (village || l === body - 1 && !flat && chance(0.4))) { const posts = Math.max(1, Math.round(span / 3)); for (let i = 0; i <= posts; i++) box(-X + left + 0.08 + (i * (span - 0.16)) / posts, lo + STOREY / 2, Z + deep - 0.08, 0.12, STOREY, 0.12, 0x7a4d2b); }
    }
  }

  if (!flat) {
    const slate = village && (row === TIMBER || chance(0.3));
    /** Steep front gables with timber fronts standing a little out of the wall, and brick chimneys. */
    const gables = () => {
      const steep = Math.min((Z + 0.9) * 0.56, 2 + (Z + 0.9) * 0.16) * 1.7, wide = Math.min(2.6, X * 0.42), out = h.tight || h.shop ? 0.06 : 0.7, from = h.shop ? y0 + STOREY : y0, tall = Math.min(wide * 1.5, steep * 0.95 + (X < Z ? 9 : 0)), colour = pick([0x2f6b4a, 0x9c3a2c, 0x7d868f]);
      if (X >= Z) for (const a of X > 6.5 ? [-X * 0.55, X * 0.55] : [pick([-1, 0, 1]) * (X - wide - 0.2)]) {
        for (let v = from; v < top - 0.1; v += STOREY) {
          const last = v + STOREY > top - 0.1, f = Z + out;
          kit.wall.quad([at(a - wide, v, f), at(a + wide, v, f), at(a + wide, v + STOREY, f), at(a - wide, v + STOREY, f)], cell(1, last ? HALF : row === HALF ? HALF : row), last || row === HALF ? 0xffffff : tint);
          for (const q of [-1, 1]) { const e = a + wide * q, s_ = [at(e, v, f), at(e, v, Z), at(e, v + STOREY, Z), at(e, v + STOREY, f)]; kit.wall.quad(q > 0 ? s_ : [s_[1], s_[0], s_[3], s_[2]], DOT, last ? 0xefe8d6 : tint); }
        }
        const [p, q_, d] = cell(PLAIN, HALF), f = Z + out, lip = f + 0.45, over = 0.35, back = Math.max(0, (Z + 0.9) * (1 - tall / steep)), low = top - (tall * over) / wide;
        kit.wall.quad([at(a - wide, top, f), at(a + wide, top, f), at(a, top + tall, f)], [p, q_, [(p[0] + q_[0]) / 2, d[1]]], 0xffffff);
        for (const q of [-1, 1]) { const e = a + (wide + over) * q, s_ = [at(e, low, lip), at(a, top + tall, lip), at(a, top + tall, back), at(e, low, Z - 0.6)]; kit.tin.quad(q > 0 ? s_ : [s_[1], s_[0], s_[3], s_[2]], q > 0 ? [[0, 0], [0, 2], [2, 2], [2, 0]] : [[0, 2], [0, 0], [2, 0], [2, 2]], colour); }
        box(a, top + tall + 0.5, lip - 0.1, 0.09, 1.3, 0.09, trim);
      }
      const c0 = (r() - 0.5) * X; box(c0, top + steep * 0.8, -Z * 0.35, 1.1, steep * 0.9 + 1, 0.8, 0x9b5a45); box(c0, top + steep * 1.25 + 0.6, -Z * 0.35, 1.3, 0.2, 1, 0xcfc4b0);
    };
    const hip = chance(village ? 0.35 : hill ? 0.25 : 0.5);
    roof(X, Z, top, slate || hill && chance(0.25), hip, row === PLASTER ? tint : 0xf2eee4);
    if (hill) gables();
    if (!slate && !hill && !shops && chance(0.4)) kit.solid.add(DRUM, new T.Matrix4().makeScale(1, 1.2, 1).setPosition(...at(X + 0.7, top - 1.2, -Z + 1)), 0x15171a);
    return;
  }
  // Flat roof: a parapet, then what families put up there.
  for (let i = 0; i < whole.length - 1; i++) kit.slate.quad([off(whole[i], 0, roofAt), off(whole[i + 1], 0, roofAt), at(0, roofAt, 0)], [[0, 0], [0.1, 0], [0.05, 0.1]], 0xc9c4b8);
  band(whole, -0.14, 0.06, roofAt - 0.12, roofAt + 0.75, tint, true); band(whole, -0.2, 0.14, roofAt + 0.75, roofAt + 0.85, trim);
  if (small) {                                                         // a smaller top floor, set back behind a terrace
    const A = X * 0.68, B = Z * 0.66;
    const attic = plan(A, B, 0, 0, 1).map((w) => ({ ...w, stakes: w.stakes.map((k): Stake => ({ p: [k.p[0], k.p[1] - Z * 0.2], out: k.out })) }));
    storey(attic, roofAt, upper, false, tint);
    box(0, top + 0.08, -Z * 0.2, A * 2 + 1, 0.18, B * 2 + 1, trim);
  }
  if (bend && !small && chance(0.55)) {                                // a tower over the round corner
    const q = right ? 1 : -1, cx = q * (X - bend), cz = Z - bend, ring = arc(cx, cz, bend, 0, Math.PI * 2, fine * 3), n = ring.length - 1, hi = roofAt + 2.7, colour = pick([0x3f9a6b, 0xb8453a, 0x3d6fa8, 0x8a5a36]);
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[i + 1], uv = cell(0, ARCH), t = (4 * i) / n, k = Math.floor(t), u = (f: number) => uv[0][0] + (uv[1][0] - uv[0][0]) * f, na = dir(a.out), nb = dir(b.out);
      kit.wall.quad([off(a, 0, roofAt), off(b, 0, roofAt), off(b, 0, hi), off(a, 0, hi)], [[u(t - k), uv[0][1]], [u(t - k + 4 / n), uv[0][1]], [u(t - k + 4 / n), uv[2][1]], [u(t - k), uv[2][1]]], row === PLASTER ? tint : 0xf2eee4, [na, nb, nb, na]);
      kit.tin.quad([off(a, 0.5, hi - 0.15), off(b, 0.5, hi - 0.15), at(cx, hi + bend * 0.95, cz)], [[i / 2, 0], [i / 2 + 0.5, 0], [i / 2 + 0.25, 1.2]], colour, [na, nb, na]);
    }
  } else if (!small && chance(0.55)) {                                 // the head of the stairs
    const a = (r() - 0.5) * X, z = -Z * 0.35; box(a, roofAt + 1.2, z, 2.4, 2.4, 2.6, tint); box(a, roofAt + 2.45, z, 2.9, 0.14, 3.1, trim); box(a, roofAt + 1, z + 1.31, 0.9, 1.9, 0.04, 0x5a3a24);
  }
  const deck = small ? top + 0.17 : roofAt;
  for (let i = 0; i < 1 + r() * 2; i++) { const a = (r() - 0.5) * X, z = (r() - 0.8) * Z * 0.5; box(a, deck + 0.5, z, 1.3, 1, 1.3, 0x9b958a); kit.solid.add(DRUM, new T.Matrix4().makeScale(1.15, 1.35, 1.15).setPosition(...at(a, deck + 1.65, z)), chance(0.75) ? 0x15171a : 0xe8e8e2); }
  if (!bend && !small && chance(0.35)) for (const a of [-X + 0.2, 0, X - 0.2]) for (const z of [-Z + 0.2, Z - 0.2]) {                        // the next floor, some day
    box(a, roofAt + 0.9, z, 0.26, 1.9, 0.26, 0xa19c90);
    for (const [i, j] of [[-0.08, 0.08], [0.08, -0.08], [0.08, 0.08]]) box(a + i, roofAt + 2.2, z + j, 0.025, 0.8, 0.025, 0x6b3a22);
  }
}

const DRUM = new T.CylinderGeometry(0.5, 0.5, 1, 12);
