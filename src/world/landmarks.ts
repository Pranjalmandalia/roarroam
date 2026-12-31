import * as T from "three";
import { shine } from "./lamps";
import type { TownFile } from "../data";
import { BALL, BOX, TUBE } from "./bazaar";
import { courthouse, fort, museum, foresthut, railing, trackgate } from "./fort";
import { cell, Kit, PLAIN, type Corners, type Shell } from "./house";
import { FACADE } from "./textures";

export type Mark = TownFile["marks"][number];
type V = [number, number, number];
type Paint = T.ColorRepresentation;

/** Builds one famous building in its own space: x along the mapped footprint, y up from the ground, z to the south side of it. */
export class Mason extends Kit {
  /** Lamps that shine when it is dark: x, y and z of each, one after another. */
  readonly lights: number[] = [];
  private readonly m = new T.Matrix4(); private readonly q = new T.Quaternion(); private readonly e = new T.Euler();
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, c: Paint) { this.solid.add(BOX, this.m.makeScale(sx, sy, sz).setPosition(x, y, z), c); }
  /** Any simple shape, turned and stretched. */
  put(g: T.BufferGeometry, at: V, size: V, c: Paint, turn: V = [0, 0, 0]) { this.solid.add(g, this.m.compose(new T.Vector3(...at), this.q.setFromEuler(this.e.set(...turn)), new T.Vector3(...size)), c); }

  /** A flat piece seen from the side where its corners go round anticlockwise. Shells of the houses go the other way. */
  face(on: Shell, p: V[], uv: Corners, c: Paint) { const swap = <A>([a, b, d, e]: A[]) => (e === undefined ? [b, a, d] : [b, a, e, d]); on.quad(swap(p), swap(uv), c); }

  /** Four walls, storey by storey. rows: which row of the facade picture each storey wears, and whether it has openings. */
  walls(x0: number, z0: number, x1: number, z1: number, y0: number, rows: { row: number; tall: number; open?: number[] }[], tint: Paint, bay = 3.2) {
    const sides: [V, V][] = [[[x0, 0, z1], [x1, 0, z1]], [[x1, 0, z1], [x1, 0, z0]], [[x1, 0, z0], [x0, 0, z0]], [[x0, 0, z0], [x0, 0, z1]]];
    for (const [a, b] of sides) {
      const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / bay));
      let y = y0;
      for (const { row, tall, open = [0] } of rows) {
        for (let i = 0; i < n; i++) {
          const p = (t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t], [ux, uz] = p(i / n), [vx, vz] = p((i + 1) / n);
          this.face(this.wall, [[ux, y, uz], [vx, y, vz], [vx, y + tall, vz], [ux, y + tall, uz]], cell(open[i % open.length], row), tint);
        }
        y += tall;
      }
    }
  }
  /** A gable roof whose ridge runs along x, or along z, with its end walls. */
  gable(x0: number, z0: number, x1: number, z1: number, y: number, rise: number, along: boolean, tint: Paint, roof: Paint, end = FACADE.PLASTER) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, L = (along ? x1 - x0 : z1 - z0) / 2, W = (along ? z1 - z0 : x1 - x0) / 2, over = 0.6, drop = (rise * over) / W, u = L / 1.5;
    const g = (a: number, h: number, b: number): V => along ? [cx + a, h, cz + b] : [cx + b, h, cz - a];
    for (const q of [-1, 1]) {
      this.face(this.slate, [g(-(L + 0.4) * q, y - drop, (W + over) * q), g((L + 0.4) * q, y - drop, (W + over) * q), g((L + 0.4) * q, y + rise, 0), g(-(L + 0.4) * q, y + rise, 0)], [[0, 0], [u, 0], [u, W / 1.6], [0, W / 1.6]], roof);
      const [a, b, d] = cell(PLAIN, end);
      this.face(this.wall, [g(L * q, y, W * q), g(L * q, y, -W * q), g(L * q, y + rise, 0)], [a, b, [(a[0] + b[0]) / 2, d[1]]], tint);
    }
  }
  /** An eight-sided tower with a window to each side. */
  octagon(x: number, z: number, r: number, y0: number, floors: number, tall: number, row: number, tint: Paint) {
    const p = (i: number): [number, number] => [x + Math.sin(((i + 0.5) * Math.PI) / 4) * r, z + Math.cos(((i + 0.5) * Math.PI) / 4) * r];
    for (let f = 0; f < floors; f++) for (let i = 0; i < 8; i++) { const [ax, az] = p(i - 1), [bx, bz] = p(i), y = y0 + f * tall; this.face(this.wall, [[ax, y, az], [bx, y, bz], [bx, y + tall, bz], [ax, y + tall, az]], cell(0, row), tint); }
  }
  /** A roof with four slopes that rise to a ridge along x. */
  hip(x0: number, z0: number, x1: number, z1: number, y: number, rise: number, roof: Paint, on: Shell = this.tin) {
    const cz = (z0 + z1) / 2, W = (z1 - z0) / 2, a = Math.min(x0 + W, (x0 + x1) / 2), b = Math.max(x1 - W, (x0 + x1) / 2), l = (x1 - x0) / 1.6, w = W / 1.2, top = y + rise;
    this.face(on, [[x0, y, z1], [x1, y, z1], [b, top, cz], [a, top, cz]], [[0, 0], [l, 0], [l * 0.75, w], [l * 0.25, w]], roof); this.face(on, [[x1, y, z0], [x0, y, z0], [a, top, cz], [b, top, cz]], [[0, 0], [l, 0], [l * 0.75, w], [l * 0.25, w]], roof);
    this.face(on, [[x1, y, z1], [x1, y, z0], [b, top, cz]], [[0, 0], [w * 2, 0], [w, w]], roof); this.face(on, [[x0, y, z0], [x0, y, z1], [a, top, cz]], [[0, 0], [w * 2, 0], [w, w]], roof);
  }
  /** A small gable that looks out of a roof towards z. back: how far it reaches into the roof. */
  dormer(x: number, y: number, z: number, w: number, rise: number, back: number, wall: Paint, roof: Paint, end: number) {
    const [a, b, d] = cell(PLAIN, end), at = z + 0.25;
    this.face(this.wall, [[x - w / 2, y, z], [x + w / 2, y, z], [x, y + rise, z]], [a, b, [(a[0] + b[0]) / 2, d[1]]], wall);
    this.face(this.slate, [[x + w / 2 + 0.2, y - 0.15, at], [x + w / 2 + 0.2, y - 0.15, z - back], [x, y + rise + 0.1, z - back], [x, y + rise + 0.1, at]], [[0, 0], [back / 1.5, 0], [back / 1.5, 1], [0, 1]], roof);
    this.face(this.slate, [[x - w / 2 - 0.2, y - 0.15, z - back], [x - w / 2 - 0.2, y - 0.15, at], [x, y + rise + 0.1, at], [x, y + rise + 0.1, z - back]], [[0, 0], [back / 1.5, 0], [back / 1.5, 1], [0, 1]], roof);
  }
  /** A line of balusters. */
  balusters(x0: number, x1: number, y: number, z: number, c: Paint) { this.face(this.rail, [[x0, y, z], [x1, y, z], [x1, y + 1, z], [x0, y + 1, z]], [[0, 2 / 3], [(x1 - x0) / 1.6, 2 / 3], [(x1 - x0) / 1.6, 1], [0, 1]], c); }
  /** Teeth along the top of a square tower or a parapet. */
  battlement(x: number, z: number, w: number, d: number, y: number, c: Paint) {
    for (const [along, across, turn] of [[w, d, 0], [d, w, 1]] as const) for (const q of [-1, 1]) for (let i = 0, n = Math.max(2, Math.round(along / 1.5)); i <= n; i++) {
      const a = -along / 2 + (along * i) / n, b = (q * across) / 2; this.box(x + (turn ? b : a), y + 0.4, z + (turn ? a : b), turn ? 0.3 : 0.75, 0.8, turn ? 0.75 : 0.3, c);
    }
  }
  /** A thin stone point, as on the corners of a church tower. */
  pinnacle(x: number, y: number, z: number, w: number, tall: number, c: Paint) { this.box(x, y + tall * 0.2, z, w, tall * 0.4, w, c); this.put(SPIKE, [x, y + tall * 0.7, z], [w * 0.75, tall * 0.6, w * 0.75], c, [0, Math.PI / 4, 0]); }
}
const SPIKE = new T.CylinderGeometry(0.04, 0.95, 1, 4), CONE = new T.CylinderGeometry(0.02, 1, 1, 16), DOME = new T.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);

/** Christ Church on the Ridge, 1857: a cream Gothic church with a clock tower over its west porch. After an open photo. */
function church(k: Mason, m: Mark) {
  const L = m.length! / 2, CREAM = 0xfcf0c6, TRIM = 0xf2e4b4, SLATE = 0x9aa4ad, west = -L + 6, half = 8.6;
  const lancet = (x: number, y: number, z: number, w: number, h: number, side: "x" | "z", q: number) => {       // a pointed window
    const s: V = side === "z" ? [w, h, 0.14] : [0.14, h, w], o = 0.05 * q, at = (up: number): V => side === "z" ? [x, up, z + o] : [x + o, up, z];
    k.put(BOX, at(y), side === "z" ? [w + 0.35, h + 0.2, 0.12] : [0.12, h + 0.2, w + 0.35], TRIM); k.put(BOX, at(y).map((v, i) => v + (i === (side === "z" ? 2 : 0) ? 0.06 * q : 0)) as V, s, 0x2b3a46);
    k.put(BOX, at(y + h / 2).map((v, i) => v + (i === (side === "z" ? 2 : 0) ? 0.06 * q : 0)) as V, side === "z" ? [w * 0.71, w * 0.71, 0.13] : [0.13, w * 0.71, w * 0.71], 0x2b3a46, side === "z" ? [0, 0, Math.PI / 4] : [Math.PI / 4, 0, 0]);
  };
  k.box(0, -1.6, 0, L * 2 - 8, 3.6, half * 2 + 1.2, 0x8f8a80);
  k.walls(west, -half, L - 5, half, 0, [{ row: FACADE.PLASTER, tall: 6.2, open: [PLAIN] }], CREAM, 4.4);
  k.gable(west, -half, L - 5, half, 6.2, 6.6, true, CREAM, SLATE);
  for (const q of [-1, 1]) for (let i = 0; i < 8; i++) {
    const x = west + 3.4 + i * 4.4;
    lancet(x, 3.1, q * half, 1.15, 3, "z", q); k.box(x + 2.2, 3, q * (half + 0.45), 0.6, 6, 0.9, TRIM); k.pinnacle(x + 2.2, 6, q * (half + 0.45), 0.55, 2.4, CREAM);
  }
  // The tower, its clock and belfry, and the porch below.
  const tx = west - 0.4, w = 6.4;
  k.walls(tx - w / 2, -w / 2, tx + w / 2, w / 2, 0, [{ row: FACADE.PLASTER, tall: 20, open: [PLAIN] }], CREAM, 9);
  for (const y of [6.4, 11.6, 15.2, 20]) k.box(tx, y, 0, w + 0.5, 0.35, w + 0.5, TRIM);
  for (const [side, q] of [["x", -1], ["x", 1], ["z", -1], ["z", 1]] as const) {
    const at = (d: number, y: number): V => side === "x" ? [tx + q * (w / 2 + d), y, 0] : [tx, y, q * (w / 2 + d)], flat: V = side === "x" ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0];
    k.put(TUBE, at(0.06, 13.4), [2.5, 0.12, 2.5], 0x3a3a36, flat); k.put(TUBE, at(0.1, 13.4), [2.2, 0.12, 2.2], 0xf6f3e6, flat);
    k.put(BOX, [at(0.18, 13.75)[0], 13.75, at(0.18, 13.75)[2]], side === "x" ? [0.05, 0.75, 0.12] : [0.12, 0.75, 0.05], 0x1b1c1e); k.put(BOX, at(0.18, 13.4), side === "x" ? [0.05, 0.12, 0.6] : [0.6, 0.12, 0.05], 0x1b1c1e);
    for (const o of [-1.25, 1.25]) lancet(side === "x" ? tx + q * (w / 2) : tx + o, 17.4, side === "x" ? o : q * (w / 2), 1.2, 2.7, side, q);
    lancet(side === "x" ? tx + q * (w / 2) : tx, 9, side === "x" ? 0 : q * (w / 2), 1.7, 3, side, q);
  }
  k.battlement(tx, 0, w, w, 20.1, CREAM);
  for (const a of [-1, 1]) for (const b of [-1, 1]) { k.box(tx + a * (w / 2), 10, b * (w / 2), 0.95, 20, 0.95, CREAM); k.pinnacle(tx + a * (w / 2), 20, b * (w / 2), 0.95, 5.2, CREAM); }
  k.walls(tx - w / 2 - 3.6, -2.6, tx - w / 2, 2.6, 0, [{ row: FACADE.ARCH, tall: 4.6, open: [PLAIN] }], CREAM, 6); k.gable(tx - w / 2 - 3.6, -2.6, tx - w / 2, 2.6, 4.6, 2.4, true, CREAM, SLATE);
  lancet(tx - w / 2 - 3.6, 1.9, 0, 2.3, 3.6, "x", -1);
}

/** The Viceregal Lodge, 1888, now the Indian Institute of Advanced Study: warm grey stone under red tiles, two floors of open arches above the lawn, eight-sided corner towers. The plan is the map's; the looks follow open photos, simplified. */
function lodge(k: Mason, m: Mark) {
  const x = (u: number) => u - m.length! / 2, z = (v: number) => m.depth! / 2 - v, STONE = 0xf4e8d2, PALE = 0xa39579, RED = 0xa4503c, LEAD = 0x59646a, { STONE: S, ARCH: A } = FACADE, F = 4.2;
  const block = (u0: number, v0: number, u1: number, v1: number, floors: number, rise: number, arches = false) => {
    const cx = (x(u0) + x(u1)) / 2, cz = (z(v0) + z(v1)) / 2, w = u1 - u0, d = v1 - v0;
    k.box(cx, -2.2, cz, w + 0.5, 5, d + 0.5, PALE);
    k.walls(x(u0), z(v1), x(u1), z(v0), 0.2, Array.from({ length: floors }, () => ({ row: arches ? A : S, tall: F, open: arches ? [1, 0] : [0, 1, 0] })), arches ? 0xa89a7d : STONE, 4);
    for (let i = 1; i <= floors; i++) k.box(cx, i * F + 0.2, cz, w + 0.6, 0.3, d + 0.6, PALE);
    if (rise) { if (w > d) k.hip(x(u0) - 0.4, z(v1) - 0.4, x(u1) + 0.4, z(v0) + 0.4, floors * F + 0.3, rise, RED); else k.gable(x(u0), z(v1), x(u1), z(v0), floors * F + 0.3, rise, false, STONE, RED, S); }
  };
  block(4, 7, 98, 38, 3, 6); block(98, 3, 139, 24, 2, 4.5); block(45, 38, 70, 86, 2, 5); block(70, 38, 99, 51, 2, 3.4);
  // Two floors of arches with balustrades, and a terrace on top.
  block(12, 2.5, 60, 7.5, 2, 0, true); block(76, 2.5, 92, 7.5, 2, 0, true);
  for (const [a, b] of [[12, 60], [76, 92]]) for (const y of [0.3, F + 0.4, 2 * F + 0.4]) k.balusters(x(a), x(b), y, z(2.5) + 0.12, 0xb8a98a);
  // The front block with its parapet of stone points, and the porch.
  block(60, 1.5, 76, 9, 3, 0);
  k.box(x(68), 3 * F + 1, z(1.6), 16.6, 1.5, 0.5, STONE);
  for (let u = 60.3; u < 76; u += 1.75) k.pinnacle(x(u), 3 * F + 1.7, z(1.6), 0.42, 1.8, STONE);
  k.dormer(x(68), 3 * F + 1.7, z(1.5), 5.5, 3.4, 1, STONE, PALE, S);
  k.walls(x(63), z(2), x(73), z(-4), 0, [{ row: A, tall: 4.6, open: [0] }], 0xa89a7d, 5); k.box(x(68), 4.8, z(-1), 10.6, 0.5, 6.6, PALE); k.dormer(x(68), 5, z(-4.1), 6, 2.6, 1, STONE, PALE, S);
  // Corner towers with lead domes.
  for (const [u, v, r] of [[5, 5.5, 4], [97, 5.5, 3], [138, 4.5, 2.6]]) {
    const n = u < 100 ? 4 : 2, top = n * F + 0.2;
    k.octagon(x(u), z(v), r, 0.2, n, F, S, STONE); k.put(TUBE, [x(u), -2, z(v)], [r * 2.1, 5, r * 2.1], PALE, [0, Math.PI / 8, 0]);
    for (let f = 1; f <= n; f++) k.put(TUBE, [x(u), f * F + 0.2, z(v)], [r * 2.12, 0.35, r * 2.12], PALE, [0, Math.PI / 8, 0]);
    k.put(DOME, [x(u), top, z(v)], [r * 0.95, r * 0.8, r * 0.95], LEAD); k.put(CONE, [x(u), top + r * 0.8 + 1, z(v)], [0.35, 2.6, 0.35], LEAD);
  }
  for (const u of [18, 28, 40, 52, 84, 91]) k.dormer(x(u), 3 * F + 0.3, z(6.9), 3.4, 3, 4, STONE, RED, S);
  for (const [u, v] of [[12, 22], [23, 14], [34, 22], [46, 14], [83, 22], [92, 16], [110, 13], [124, 13], [57, 60]]) { const y = u > 98 || v > 38 ? 2 * F : 3 * F; k.box(x(u), y + 4.4, z(v), 2.4, 7, 1.1, STONE); k.box(x(u), y + 8, z(v), 2.8, 0.35, 1.5, PALE); }
  // The square tower over the middle.
  const u = 66, v = 22, w = 9.5, h = 26;
  k.walls(x(u) - w / 2, z(v) - w / 2, x(u) + w / 2, z(v) + w / 2, h - 3 * F, [0, 1, 2].map(() => ({ row: S, tall: F, open: [0, 1] })), STONE, 4.8);
  k.box(x(u), h, z(v), w + 0.7, 0.5, w + 0.7, PALE); k.battlement(x(u), z(v), w, w, h, STONE);
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.pinnacle(x(u) + (a * w) / 2, h, z(v) + (b * w) / 2, 0.7, 3.2, STONE);
  for (const q of [-1, 1]) k.dormer(x(u) + q * 0.01, h + 0.2, z(v) + w / 2 + 0.2, 4.4, 2.6, 0.5, STONE, PALE, S);
  k.box(x(u), h + 3.4, z(v), 0.12, 6.4, 0.12, 0xdddddd);
}

/** The Gaiety Theatre, 1887: warm stone, a tall gabled wing, steep slates with small white dormers, arches on the street. After an open photo. */
function gaiety(k: Mason, m: Mark) {
  const X = m.length! / 2, Z = m.depth! / 2, STONE = 0xd8c09a, WHITE = 0xf2eee2, SLATE = 0xa9b4bd, { STONE: S, ARCH: A } = FACADE, wing = -X + 11, F = 3.8;
  k.box(0, -7, 0, X * 2, 14.2, Z * 2, 0xa79578);
  k.walls(wing, -Z, X, Z - 3, 0, [{ row: S, tall: F, open: [0, 1] }, { row: S, tall: F, open: [0, 0, 1] }, { row: S, tall: F, open: [0] }], STONE, 3.8);
  k.gable(wing, -Z, X, Z - 3, 3 * F, 7, true, STONE, SLATE, S);
  k.walls(-X, -Z, wing, Z - 1.5, 0, [{ row: S, tall: F, open: [PLAIN, 0] }, { row: S, tall: F, open: [0] }, { row: S, tall: F, open: [0] }], STONE, 3.7);
  k.gable(-X, -Z, wing, Z - 1.5, 3 * F, 7.4, false, STONE, SLATE, FACADE.HALF);
  // The lower front along the street, with two gabled bays and a balcony between.
  k.walls(wing, Z - 4, X - 1, Z, 0, [{ row: A, tall: F, open: [0, 1] }, { row: S, tall: F, open: [0, 1] }], STONE, 3.8); k.box((wing + X - 1) / 2, 2 * F + 0.1, Z - 1.9, X - 1 - wing + 0.6, 0.3, 4.4, WHITE);
  for (const a of [wing + 5, X - 7]) { k.walls(a - 3, Z - 2, a + 3, Z + 0.5, 0, [{ row: A, tall: F, open: [0] }, { row: S, tall: F, open: [1] }], STONE, 6); k.dormer(a, 2 * F, Z + 0.55, 6.4, 4.2, 5, STONE, SLATE, S); }
  const mid = (wing + X) / 2 - 1; k.box(mid, F, Z + 0.4, 4.4, 0.3, 1.2, WHITE); k.balusters(mid - 2.2, mid + 2.2, F + 0.1, Z + 0.95, 0x25282a);
  const slope = 7 / (Z - 1.5), at = Z - 4.6;
  for (let i = 0; i < 3; i++) k.dormer(wing + ((i + 0.5) * (X - wing)) / 3, 3 * F + 1.6 * slope, at, 2.8, 2.4, 3, 0xffffff, SLATE, FACADE.HALF);
  for (const [x0, x1, z] of [[wing, X, Z - 3], [-X, wing, Z - 1.5]]) k.box((x0 + x1) / 2, 3 * F + 0.05, z + 0.3, x1 - x0 + 0.6, 0.32, 0.5, WHITE);
}

/** The Town Hall, 1908: rough stone below, an ochre timber floor above, and a tall gable over a round arch. After an open photo. */
function hall(k: Mason, m: Mark) {
  const X = m.length! / 2, Z = m.depth! / 2, STONE = 0xc9bda6, OCHRE = 0xf0bf72, SLATE = 0xa3b1b8, { STONE: S, HALF } = FACADE, F = 4.6;
  k.box(0, -5, 0, X * 2 + 0.3, 10.3, Z * 2 + 0.3, 0x8d8372);
  k.walls(-X, -Z, X, Z, 0, [{ row: S, tall: F, open: [0] }], STONE, 3.4); k.walls(-X - 0.25, -Z - 0.25, X + 0.25, Z + 0.25, F, [{ row: HALF, tall: 3, open: [1] }], OCHRE, 3.4);
  k.box(0, F, 0, X * 2 + 0.7, 0.3, Z * 2 + 0.7, 0x6d6352);
  k.gable(-X - 0.25, -Z - 0.25, X + 0.25, Z + 0.25, F + 3, 6, true, OCHRE, SLATE, HALF);
  k.walls(-4.2, 0, 4.2, Z + 1.6, 0, [{ row: S, tall: F, open: [PLAIN] }, { row: S, tall: 3.6, open: [1] }], STONE, 8.4); k.dormer(0, F + 3.6, Z + 1.7, 9, 7, Z + 1, OCHRE, SLATE, HALF);
  k.put(TUBE, [0, 2.4, Z + 1.55], [3.6, 0.3, 3.6], 0x2a211a, [Math.PI / 2, 0, 0]); k.box(0, 1.2, Z + 1.55, 3.6, 2.4, 0.3, 0x2a211a);
  for (const q of [-1, 1]) for (const a of [0.45, 0.75]) k.dormer(q * a * X, F + 4.4, Z - 1.2, 2.4, 1.7, 2, 0xffffff, SLATE, HALF);
  for (const a of [-0.8, -0.3, 0.3, 0.9]) { k.box(a * X, F + 8.2, -0.4, 1.5, 4.6, 0.9, 0x9b4f3c); k.box(a * X, F + 10.6, -0.4, 1.8, 0.3, 1.2, 0xc9bda6); }
}

/** The Hanuman statue on Jakhoo Hill, 33 m tall: he stands with both hands on a mace set on the ground. The orange temple is beside him. After open photos. */
function hanuman(k: Mason) {
  const RED = 0xe8614a, DARK = 0xcb4838, GOLD = 0xb8963f, LIMB = new T.CapsuleGeometry(0.5, 1, 6, 14);
  const limb = (a: V, b: V, r: number, c: Paint, r2 = r) => { const p = new T.Vector3(...a), q = new T.Vector3(...b), d = q.clone().sub(p), l = d.length(), turn = new T.Euler().setFromQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize())); k.put(LIMB, p.add(q).multiplyScalar(0.5).toArray() as V, [r * 2, l / 1.35, r2 * 2], c, [turn.x, turn.y, turn.z]); };
  k.box(0, -0.6, 0.8, 10, 4.4, 9, 0x24262a); k.box(0, 1.75, 0.8, 10.4, 0.3, 9.4, 0x3a3d42);
  for (const q of [-1, 1]) {
    limb([q * 1.35, 2.4, 0], [q * 1.35, 10.5, 0], 1.05, RED, 1.15); limb([q * 1.35, 9.5, 0], [q * 1.2, 17.5, 0], 1.5, RED, 1.5); k.put(BALL, [q * 1.5, 2.5, 1.2], [2.2, 1.5, 4.6], RED); k.put(TUBE, [q * 1.35, 4.2, 0], [2.6, 0.55, 2.7], GOLD);
    k.put(CONE, [q * 2.5, 13, -0.5], [1, 9.5, 1.5], DARK, [Math.PI, 0, q * 0.06]);                                  // the ends of his robe
  }
  k.put(CONE, [0, 14.6, -0.1], [3.1, 7.4, 2.3], RED); k.box(0, 12.6, 1.75, 1.5, 8, 0.35, DARK);
  k.put(TUBE, [0, 18.2, 0], [4.7, 1, 3.6], GOLD); k.put(BALL, [0, 20.4, 0], [5.3, 6.4, 3.9], RED); k.put(BALL, [0, 23.2, 0.1], [7, 4.6, 4.3], RED);
  for (const q of [-1, 1]) {
    k.put(BALL, [q * 3.3, 24.1, 0], [2.7, 2.7, 2.8], RED);
    limb([q * 3.5, 24, 0], [q * 3.9, 19.6, 0.6], 0.95, RED); limb([q * 3.9, 19.6, 0.6], [q * 0.55, 17.4, 3.5], 0.72, RED); k.put(BALL, [q * 0.3, 17.3, 3.6], [1.5, 1.2, 1.3], RED);
    k.put(TUBE, [q * 3.62, 22.4, 0.2], [2.15, 0.6, 2.15], GOLD); k.put(TUBE, [q * 1.3, 17.8, 3], [1.5, 0.9, 1.5], GOLD, [0.5, 0, q * 0.9]);
  }
  k.put(new T.TorusGeometry(1, 0.12, 6, 20), [0, 22.4, 1.5], [1.9, 2.8, 1.6], DARK, [-0.35, 0, 0]);
  limb([0, 6.5, 3.8], [0, 17.6, 3.7], 0.32, GOLD); k.put(BALL, [0, 5, 3.8], [4.4, 4.6, 4.4], GOLD); k.put(TUBE, [0, 7.4, 3.8], [1.7, 0.6, 1.7], 0xd8b65a); k.put(TUBE, [0, 2.6, 3.8], [1.3, 1.3, 1.3], 0xd8b65a); k.put(BALL, [0, 18.2, 3.7], [1, 1, 1], GOLD);
  for (let i = 0; i < 6; i++) k.put(new T.TorusGeometry(1, 0.035, 5, 24), [0, 5, 3.8], [2.2, 2.3, 2.2], 0xd8b65a, [0, (i * Math.PI) / 6, 0]);
  // Head: face, muzzle, eyes, long hair and a gold crown.
  k.put(TUBE, [0, 26, 0.1], [1.9, 1.6, 1.9], RED); k.put(BALL, [0, 28.1, 0.3], [3.3, 4, 3.4], RED); k.put(BALL, [0, 27.3, 1.6], [2.1, 1.7, 1.6], 0xe8735a); k.box(0, 27.05, 2.36, 1, 0.13, 0.13, 0x8e2a20); k.put(BALL, [0, 27.2, -0.9], [3.6, 5, 2.2], DARK);
  for (const q of [-1, 1]) { k.put(BALL, [q * 0.6, 28.4, 1.75], [0.62, 0.4, 0.4], 0xf7f3ea); k.put(BALL, [q * 0.6, 28.4, 1.92], [0.24, 0.26, 0.16], 0x1a1a1a); k.put(BALL, [q * 1.7, 27.9, 0.2], [0.5, 1.3, 0.9], RED); k.put(BALL, [q * 1.85, 27, 0.2], [0.5, 0.8, 0.5], GOLD); }
  k.put(TUBE, [0, 29.5, 0.2], [3.6, 0.8, 3.6], GOLD); k.put(DOME, [0, 29.8, 0.2], [1.75, 1.9, 1.75], 0xd8c98e); k.put(CONE, [0, 32.4, 0.2], [0.35, 1.6, 0.35], GOLD);
  for (let i = 0; i < 9; i++) { const p = (v: number): V => [1.2 + Math.sin(v * 2.6) * 2.6, 15 - v * 12, -1.4 - Math.sin(v * 3.1) * 2]; limb(p(i / 9), p((i + 1) / 9), 0.34, DARK); }
  // The temple.
  k.box(0, -1.5, -17, 17, 4, 13, 0xb8402e); k.walls(-7, -22, 7, -12, 0.4, [{ row: FACADE.ARCH, tall: 4.4, open: [1, 2, 1] }], 0xd9503a, 4.7); k.hip(-8, -23, 8, -11, 4.7, 4.6, 0xee7f22);
  k.walls(-1.6, -18.6, 1.6, -15.4, 7.8, [{ row: FACADE.PLASTER, tall: 2, open: [PLAIN] }], 0xf3ead8, 4); k.put(SPIKE, [0, 11.8, -17], [2.3, 4.2, 2.3], 0xee7f22, [0, Math.PI / 4, 0]); k.dormer(0, 4.6, -10.9, 5, 3, 3, 0xc23f30, 0xee7f22, FACADE.PLASTER);
  k.box(0, 15.4, -17, 0.1, 3.4, 0.1, 0x8a5a34); k.box(0.7, 16.6, -17, 1.4, 0.8, 0.05, 0xe0452a);
}

/** Hadimba Temple: three square timber roofs, one above the other, and a cone on top. */
function hadimba(k: Mason) {
  k.box(0, -0.6, 0, 19, 3, 19, 0x8d877b); k.box(0, 1.3, 0, 15.5, 0.8, 15.5, 0x9a9386);
  k.box(0, 3.4, 0, 8, 4.6, 8, 0xcabfa6); k.box(0, 3, 4.05, 2.1, 2.6, 0.2, 0x2f2118);
  for (let i = 0; i <= 5; i++) for (const q of [-1, 1]) { const u = -6.6 + i * 2.64; k.box(u, 3.4, q * 6.6, 0.34, 3.8, 0.34, 0x5a4230); k.box(q * 6.6, 3.4, u, 0.34, 3.8, 0.34, 0x5a4230); }
  k.box(0, 7.6, 0, 6.4, 3, 6.4, 0x4c3728); k.box(0, 10.9, 0, 4, 2.4, 4, 0x4c3728);
  for (const [wide, inner, lo, hi] of [[8.6, 3.5, 5, 7.6], [6, 2.2, 8.4, 10.6], [4, 0.9, 11.6, 13.4]]) for (let i = 0; i < 4; i++) {
    const c = Math.cos((i * Math.PI) / 2), s = Math.sin((i * Math.PI) / 2), p = (x: number, y: number, z: number): V => [x * c + z * s, y, -x * s + z * c];
    k.face(k.tin, [p(-wide, lo, wide), p(wide, lo, wide), p(inner, hi, inner), p(-inner, hi, inner)], [[0, 0], [wide * 1.1, 0], [wide * 1.1, 1.5], [0, 1.5]], 0x8a7a66);
  }
  k.put(new T.CylinderGeometry(0.05, 1.7, 2.6, 20), [0, 14.5, 0], [1, 1, 1], 0xb9b6ac);
}

/** The pavilion of Raja's Seat, where the kings of Kodagu watched the sun go down: four cream walls with a wide arch in each, under a band of lattice. After an open photo. */
function rajaseat(k: Mason) {
  const CREAM = 0xede2c4, TRIM = 0xf7f0da, DARK = 0x5a5040, w = 3.6, tall = 5.6;
  k.box(0, -2.7, 0, 11, 6, 11, 0xa89c86); k.box(0, 0.36, 0, 9, 0.24, 9, 0xc3b79c);
  for (const [c, s] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const at = (x: number, y: number, z: number): V => [x * c + z * s, y, -x * s + z * c], turn: V = [0, Math.atan2(s, c), 0], bar = (x: number, y: number, z: number, sx: number, sy: number, sz: number, paint: Paint, tip = 0) => k.put(BOX, at(x, y, z), [sx, sy, sz], paint, [0, turn[1], tip]);
    for (const q of [-1, 1]) { bar(q * 2.85, 1.9 + 0.4, w, 1.5, 3.6, 0.6, CREAM); bar(q * 2.05, 3.05, w, 0.2, 0.2, 0.75, TRIM); }
    for (let i = 0; i < 24; i++) { const x = -2.1 + (i + 0.5) * 0.175, y = 3 + Math.sqrt(1 - (x / 2.1) ** 2) * 1.55; bar(x, (y + tall - 1) / 2, w, 0.176, Math.max(0.2, tall - 1 - y), 0.6, CREAM); }
    bar(0, tall - 0.95, w, 7.5, 0.22, 0.8, TRIM); bar(0, tall + 0.1, w, 7.5, 0.2, 0.8, TRIM); bar(0, tall - 0.42, w - 0.05, 7.1, 0.95, 0.12, DARK);
    for (let i = 0; i < 9; i++) for (const q of [-1, 1]) bar(-3 + i * 0.75, tall - 0.42, w + 0.12, 0.09, 1.15, 0.12, CREAM, q * 0.7);
  }
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(a * w, 2.95, b * w, 0.9, 5.5, 0.9, CREAM);
}

/** An onion dome on a drum, with a gilded point. */
function dome(k: Mason, x: number, y: number, z: number, r: number, c: Paint) {
  k.put(TUBE, [x, y + r * 0.2, z], [r * 2, r * 0.45, r * 2], c); k.put(BALL, [x, y + r * 0.85, z], [r * 2.15, r * 1.9, r * 2.15], c); k.put(CONE, [x, y + r * 1.95, z], [r * 0.3, r * 0.6, r * 0.3], 0xc9a33c); k.put(BALL, [x, y + r * 2.25, z], [r * 0.2, r * 0.2, r * 0.2], 0xd8b65a);
}
/** A slim eight-sided minaret with a little dome. */
function minaret(k: Mason, x: number, z: number, tall: number, r: number, c: Paint) { k.put(TUBE, [x, tall / 2 - 0.5, z], [r * 2, tall + 1, r * 2], c); for (const y of [tall * 0.55, tall]) k.put(TUBE, [x, y, z], [r * 2.7, 0.18, r * 2.7], 0xe9dcb8); dome(k, x, tall, z, r * 0.95, c); }

/** Gaddige, the tomb of a king of Kodagu: a square cream building in the Indo-Saracenic style, a big dome in the middle and a turret at every corner. */
function gaddige(k: Mason) {
  const CREAM = 0xf0e2bb, TRIM = 0xfbf3da, w = 7;
  k.box(0, -1.2, 0, 19, 3.4, 19, 0xa59b88); k.box(0, 0.62, 0, 17.5, 0.24, 17.5, 0xc7bca4);
  k.walls(-w, -w, w, w, 0.7, [{ row: FACADE.ARCH, tall: 5, open: [0, 2, 0] }], CREAM, 4.7);
  k.box(0, 5.8, 0, w * 2 + 1, 0.3, w * 2 + 1, TRIM); k.box(0, 6.25, 0, w * 2 + 0.2, 0.8, w * 2 + 0.2, CREAM);
  for (let i = 0; i < 9; i++) for (const q of [-1, 1]) { const u = -w + 0.9 + (i * (w * 2 - 1.8)) / 8; k.box(u, 6.9, q * w, 0.5, 0.6, 0.3, TRIM); k.box(q * w, 6.9, u, 0.3, 0.6, 0.5, TRIM); }
  k.box(0, 7.2, 0, 7.6, 1.6, 7.6, CREAM); dome(k, 0, 8, 0, 3.4, TRIM);
  for (const a of [-1, 1]) for (const b of [-1, 1]) minaret(k, a * w, b * w, 9.4, 0.85, CREAM);
}

/** Omkareshwara, 1820: a white temple with a dome in the middle and four small minarets, in a walled court. Its tank lies down the slope to the east, with a shrine out in the water. */
function omkareshwara(k: Mason) {
  const WHITE = 0xf4f1e6, RED = 0xb4553c, STONE = 0xb9ad97, w = 6.5, court = 20, far = 59, half = 20, water = -5;
  k.box(0, -2.1, 0, court * 2, 6, court * 2, 0xa59b88); k.box(0, 1.1, 0, 18, 0.8, 18, STONE);
  for (const q of [-1, 1]) { k.box(0, 1.9, q * court, court * 2, 2, 0.5, WHITE); k.box(0, 2.95, q * court, court * 2 + 0.3, 0.16, 0.8, RED); k.box(q * court, 1.9, q > 0 ? -11 : 0, 0.5, 2, q > 0 ? 18 : court * 2, WHITE); }
  k.box(court, 1.9, 11, 0.5, 2, 18, WHITE); for (const q of [-1, 1]) { k.box(court, 2.6, q * 2.2, 1.1, 3.6, 1.1, WHITE); dome(k, court, 4.4, q * 2.2, 0.5, WHITE); }
  k.walls(-w, -w, w, w, 1.5, [{ row: FACADE.ARCH, tall: 4.6, open: [0, 2, 0] }], WHITE, 4.3);
  k.box(0, 6.2, 0, w * 2 + 1.2, 0.28, w * 2 + 1.2, RED); k.box(0, 6.6, 0, w * 2, 0.6, w * 2, WHITE); k.box(0, 7.4, 0, 6.4, 1.4, 6.4, WHITE); dome(k, 0, 8, 0, 2.9, WHITE);
  for (const a of [-1, 1]) for (const b of [-1, 1]) minaret(k, a * w, b * w, 8.8, 0.65, WHITE);
  for (let i = 0; i < 14; i++) k.box(court + 0.65 + i * 1.3, 0.7 - i * 0.4 - 1.5, 0, 1.3, 3, 4, STONE);           // steps down to the water
  k.box(far, water - 1.5, 0, half * 2, 3, half * 2, 0x35594d);
  for (const i of [0, 1, 2]) for (const q of [-1, 1]) { const e = half - 0.5 + i, y = water + 0.2 + i * 0.22; k.box(far, y - 1.8, q * e, e * 2 + 1, 3.6, 1, STONE); k.box(far + q * e, y - 1.8, 0, 1, 3.6, e * 2 + 1, STONE); }
  k.box(far + half / 2, water, 0, half, 0.6, 2, STONE); k.box(far, water + 0.1, 0, 6.4, 0.8, 6.4, STONE);          // causeway and shrine
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(far + a * 1.9, water + 1.8, b * 1.9, 0.4, 2.8, 0.4, WHITE);
  k.box(far, water + 3.3, 0, 5, 0.3, 5, RED); dome(k, far, water + 3.4, 0, 1.4, WHITE);
}

/** The iron lamps of the Ridge, with two lanterns each, and its 30 m flag. */
function square(k: Mason, m: Mark) {
  const IRON = 0x1f2724, local = ([e, n, h]: V): V => [e - m.e, h - m.h, m.n - n];
  for (const at of m.lamps ?? []) {
    const [x, y, z] = local(at);
    k.put(TUBE, [x, y + 2, z], [0.13, 4.6, 0.13], IRON); k.put(TUBE, [x, y + 0.2, z], [0.34, 1.6, 0.34], IRON); k.box(x, y + 4.1, z, 1.7, 0.07, 0.07, IRON); k.put(CONE, [x, y + 4.5, z], [0.1, 0.6, 0.1], IRON);
    for (const q of [-0.8, 0.8]) { k.lights.push(x + q, y + 3.65, z); k.put(TUBE, [x + q, y + 3.65, z], [0.36, 0.5, 0.36], 0xfdf3d0); k.put(CONE, [x + q, y + 4, z], [0.26, 0.26, 0.26], IRON); k.put(TUBE, [x + q, y + 3.37, z], [0.2, 0.08, 0.2], IRON); }
  }
  if (!m.flag) return;
  const [x, y, z] = local(m.flag);
  k.box(x, y + 0.3, z, 2.6, 1.4, 2.6, 0xb9b2a4); k.put(new T.CylinderGeometry(0.09, 0.2, 30, 10), [x, y + 15.5, z], [1, 1, 1], 0xd9dcde);
  for (let i = 0; i < 12; i++) for (const [row, c] of [[1, 0xff8a1f], [0, 0xf7f7f2], [-1, 0x12803a]] as const) k.put(BOX, [x + 0.3 + i * 0.45, y + 28 + row * 1.6 - i * 0.05, z + i * 0.45 + Math.sin(i * 0.75) * 0.2], [0.72, 1.6, 0.06], c, [0, -Math.PI / 4, 0]);
  k.put(new T.TorusGeometry(0.62, 0.07, 6, 24), [x + 2.8, y + 27.75, z + 2.5], [1, 1, 5], 0x1c2f8c, [0, -Math.PI / 4, 0]);
}

const PLANS: Record<string, { build: (k: Mason, m: Mark) => void; turn?: number }> = { hadimba: { build: hadimba, turn: -0.35 }, church: { build: church }, lodge: { build: lodge }, square: { build: square }, gaiety: { build: gaiety }, hall: { build: hall }, hanuman: { build: hanuman, turn: -2 }, fort: { build: fort }, courthouse: { build: courthouse }, museum: { build: museum }, foresthut: { build: foresthut }, trackgate: { build: trackgate }, railing: { build: railing }, rajaseat: { build: rajaseat }, gaddige: { build: gaddige }, omkareshwara: { build: omkareshwara, turn: 0 } };

/** A famous building, made one by one rather than from the kit in house.ts. */
export function landmark(m: Mark, dress: (k: Kit) => T.Object3D[]): T.Object3D | undefined {
  const plan = PLANS[m.kind];
  if (!plan) return undefined;
  const k = new Mason(), o = new T.Group();
  plan.build(k, m); o.add(...dress(k)); if (k.lights.length) o.add(shine(k.lights));
  o.position.set(m.e, m.h, -m.n); o.rotation.y = plan.turn ?? m.angle ?? 0;
  return o;
}
