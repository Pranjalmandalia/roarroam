import * as T from "three";
import { BALL, BOX, TUBE } from "./bazaar";
import type { Mason, Mark } from "./landmarks";
import { cell, PLAIN } from "./house";
import { FACADE } from "./textures";

type V = [number, number, number];
const STONE = 0xa9a59c, COPING = 0x6f675b, WHITE = 0xf3f0e6, TILE = 0xa8563a, WOOD = 0x6b4128, TUSK = 0xf4efdc, HIDE = 0x26282b;
const SPIRE = new T.CylinderGeometry(0.03, 1, 1, 8);

/** A straight block of rough stone from one point on the ground to another, thick metres deep. */
function masonry(k: Mason, a: [number, number], b: [number, number], low: number, top: number, thick: number, tint = STONE) {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / long, (b[1] - a[1]) / long], w = [-u[1] * thick / 2, u[0] * thick / 2], rim = [[a[0] + w[0], a[1] + w[1]], [b[0] + w[0], b[1] + w[1]], [b[0] - w[0], b[1] - w[1]], [a[0] - w[0], a[1] - w[1]]];
  const turn: V = [0, -Math.atan2(u[1], u[0]), 0], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], rows = Math.max(1, Math.round((top - low) / 3));
  for (let i = 0; i < 4; i++) for (let r = 0; r < rows; r++) {
    const [p, q] = [rim[i], rim[(i + 1) % 4]], y0 = low + ((top - low) * r) / rows, y1 = low + ((top - low) * (r + 1)) / rows;
    k.face(k.wall, [[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], cell(PLAIN, FACADE.STONE), tint);
  }
  k.put(BOX, [mid[0], top + 0.12, mid[1]], [long + 0.3, 0.26, thick + 0.3], COPING, turn);
}

/** Four wings round a court, as [west, north, east, south] outside and in, under tiled roofs that meet along one ridge. */
function wings(k: Mason, out: number[], court: number[], rows: { row: number; tall: number; open?: number[] }[], rise: number, tint: number) {
  const [x0, z0, x1, z1] = out, [a0, c0, a1, c1] = court, top = rows.reduce((sum, r) => sum + r.tall, 0.4);
  for (const [w, n, e, s] of [[x0, z0, x1, c0], [x0, c1, x1, z1], [x0, c0, a0, c1], [a1, c0, x1, c1]]) k.box((w + e) / 2, -1.8, (n + s) / 2, e - w + 0.6, 4.4, s - n + 0.6, 0x8c8374);
  k.walls(x0, z0, x1, z1, 0.4, rows, tint, 3.4); k.walls(a1, c0, a0, c1, 0.4, rows, tint, 3.4);                    // the second time round they face the court
  const ring = (t: number, y: number, over = 0): V[] => { const m = (a: number, b: number) => a + (b - a) * t; return [[m(x0, a0) - over, y, m(z1, c1) + over], [m(x1, a1) + over, y, m(z1, c1) + over], [m(x1, a1) + over, y, m(z0, c0) - over], [m(x0, a0) - over, y, m(z0, c0) - over]]; };
  const eave = ring(0, top - 0.25, 0.8), ridge = ring(0.5, top + rise), lip = ring(1, top - 0.25, -0.8);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, l = Math.hypot(eave[j][0] - eave[i][0], eave[j][2] - eave[i][2]) / 1.5;
    k.face(k.slate, [eave[i], eave[j], ridge[j], ridge[i]], [[0, 0], [l, 0], [l * 0.8, 5], [l * 0.2, 5]], TILE); k.face(k.slate, [lip[j], lip[i], ridge[i], ridge[j]], [[l * 0.6, 0], [l * 0.4, 0], [l * 0.2, 5], [l * 0.8, 5]], TILE);
  }
}

/** One of the two life-size black elephants that stand by the wall, its head towards -x. */
function elephant(k: Mason, x: number, y: number, z: number) {
  k.box(x, y, z, 4.6, 0.9, 3, COPING);
  k.put(BALL, [x + 0.3, y + 2.35, z], [3, 1.9, 1.65], HIDE); k.put(BALL, [x - 1.35, y + 2.85, z], [1.25, 1.35, 1.1], HIDE);
  for (const a of [-0.65, 1.2]) for (const q of [-0.42, 0.42]) k.put(TUBE, [x + a, y + 1.2, z + q], [0.52, 1.7, 0.52], HIDE);
  for (const q of [-1, 1]) { k.put(BALL, [x - 1.05, y + 2.8, z + q * 0.7], [0.75, 1.15, 0.16], 0x303236, [0, q * 0.5, 0]); k.put(SPIRE, [x - 2.1, y + 2.1, z + q * 0.27], [0.08, 0.9, 0.08], TUSK, [0, 0, 1.9]); }
  for (const [dx, dy, r, tip] of [[-1.95, 2.4, 0.42, 0.35], [-2.15, 1.75, 0.33, 0.1], [-2.12, 1.15, 0.26, -0.25]]) k.put(TUBE, [x + dx, y + dy, z], [r, 0.8, r], HIDE, [0, 0, -tip]);
}

/** Madikeri Fort: the white palace of the kings of Kodagu on its mapped outline, a dark stone rampart, the gate and the two elephants. After riders' and visitors' videos; the line of the rampart is an estimate. */
export function fort(k: Mason, m: Mark) {
  const L = m.length! / 2, D = m.depth! / 2, local = ([e, n, h]: number[]): V => [e - m.e, h - m.h, m.n - n];
  wings(k, [-L, -D, L, D], [-11.5, -12, 10.5, 11], [{ row: FACADE.ARCH, tall: 4.8, open: [0] }, { row: FACADE.PLASTER, tall: 4.4, open: [0] }], 4.6, WHITE);
  k.box(0, 5.2, 0, L * 2 + 0.5, 0.25, D * 2 + 0.5, WHITE);
  k.box(L + 1.3, 6.9, 0, 2.6, 3, 6.2, WOOD); k.box(L + 1.3, 5.25, 0, 3, 0.3, 6.8, WHITE); k.box(L + 1.4, 8.6, 0, 3.4, 0.3, 7.2, TILE);          // the wooden bay over the way in
  for (let i = 0; i < 6; i++) k.box(L + 2.63, 7.2, -2.5 + i, 0.08, 1.5, 0.7, 0x2a2320);
  for (const z of [-2.8, 2.8]) k.box(L + 2.3, 2.4, z, 0.6, 5.4, 0.6, WHITE);

  for (const run of m.walls ?? []) for (let i = 1; i < run.length; i++) {
    const [ax, ay, az] = local(run[i - 1]), [bx, by, bz] = local(run[i]);
    masonry(k, [ax, az], [bx, bz], Math.min(ay, by) - 1.5, Math.max(ay, by) + 3.7, 1.7);
  }
  for (const [e, n, h, along, half] of m.gates ?? []) {
    const [x, y, z] = local([e, n, h]), c = Math.cos(along), s = Math.sin(along), open = half + 0.9, spring = 3.4;                                  // along: the way the road runs, anticlockwise from east
    const at = (side: number, on: number): [number, number] => [x + side * s + on * c, z + side * c - on * s];
    for (const q of [-1, 1]) masonry(k, at(q * (open + 1.5), -3), at(q * (open + 1.5), 3), y - 2, y + 7.2, 3);
    for (let i = 0; i < 40; i++) { const u = -open + ((i + 0.5) * open) / 20, y0 = spring + Math.sqrt(1 - (u / open) ** 2) * 2, [px, pz] = at(u, 0); k.put(BOX, [px, y + (y0 + 7.2) / 2, pz], [6, 7.2 - y0, open / 20 + 0.01], 0x6b6458, [0, along, 0]); }
    for (let i = -3; i <= 3; i++) for (const q of [-1, 1]) { const [px, pz] = at((i * (open + 2.6)) / 3, q * 2.8); k.put(BOX, [px, y + 7.7, pz], [0.5, 0.9, 0.9], COPING, [0, along, 0]); }
  }
  for (const at of m.statues ?? []) elephant(k, ...local(at));
}

/** The old courthouse beside the palace: two low floors round a court, on its mapped outline. */
export function courthouse(k: Mason, m: Mark) {
  const L = m.length! / 2, D = m.depth! / 2;
  wings(k, [-L, -D, L, D], [-4, -16.5, 9, 16.5], [{ row: FACADE.PLASTER, tall: 4.2, open: [0, 1] }], 3, 0xe9dcc0);
}

/** St Mark's, 1855, now the museum: cream walls, a tiled roof and a tower with a tall spire. */
export function museum(k: Mason, m: Mark) {
  const L = m.length! / 2, D = m.depth! / 2 - 0.6, CREAM = 0xf0dda6, TRIM = 0xfaf0cf, t = 2.5, x = L - t;
  k.box(0, -1.8, 0, L * 2, 4.4, D * 2 + 0.8, 0x8c8374);
  k.walls(-L, -D, L - 4, D, 0.4, [{ row: FACADE.PLASTER, tall: 5.2, open: [1] }], CREAM, 3.6); k.gable(-L, -D, L - 4, D, 5.6, 4.6, true, CREAM, TILE);
  k.box(x, 5.6, 0, t * 2, 12, t * 2, CREAM); for (const y of [5.6, 8.6, 11.6]) k.box(x, y, 0, t * 2 + 0.4, 0.3, t * 2 + 0.4, TRIM);
  for (const q of [-1, 1]) for (const y of [7.1, 10.1]) { k.box(x + q * t, y, 0, 0.1, 1.7, 1, 0x3a3027); k.box(x, y, q * t, 1, 1.7, 0.1, 0x3a3027); }
  k.box(L, 1.8, 0, 0.12, 3, 1.7, 0x4a3020);
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.put(SPIRE, [x + a * (t - 0.2), 12.9, b * (t - 0.2)], [0.38, 2.4, 0.38], TRIM);
  k.put(SPIRE, [x, 15.4, 0], [1.9, 7.4, 1.9], CREAM); k.box(x, 19.5, 0, 0.1, 1.2, 0.1, 0x55504a); k.box(x, 19.6, 0, 0.1, 0.1, 0.6, 0x55504a);
}

/** The forest post where the tarmac ends: a small tiled house on a plinth, with two notice boards. Facing +x, the track. */
export function foresthut(k: Mason) {
  k.box(0, -0.6, 0, 6, 2, 5.4, 0x8c8374); for (const i of [0, 1]) k.box(3.3 + i * 0.35, -0.55 - i * 0.2, 0, 0.5, 1.7 - i * 0.2, 1.6, COPING);
  k.walls(-2.6, -2.3, 2.6, 2.3, 0.4, [{ row: FACADE.PLASTER, tall: 2.6 }], 0xe6d9b4, 2.4); k.gable(-2.6, -2.3, 2.6, 2.3, 3, 1.3, false, 0xe6d9b4, TILE);
  for (const [z, c] of [[-4.6, 0x24538c], [4.6, 0xd9a821]] as const) { for (const q of [-0.8, 0.8]) k.box(3.4, 0.6, z + q, 0.08, 3, 0.08, STONE); k.box(3.46, 1.6, z, 0.06, 1, 1.9, c); k.box(3.5, 1.6, z, 0.02, 0.8, 1.7, 0xf1eee2); }
}

/** Two tall trunks beside the track, carved in rings, each with a small board. */
export function trackgate(k: Mason) {
  for (const q of [-1, 1]) {
    k.put(TUBE, [q * 3.3, 1.6, 0], [0.5, 5.2, 0.5], WOOD); k.put(BALL, [q * 3.3, 4.3, 0], [0.62, 0.7, 0.62], WOOD);
    for (const y of [1, 1.9, 2.8, 3.7]) k.put(TUBE, [q * 3.3, y, 0], [0.62, 0.16, 0.62], 0x4a2c1b);
    k.put(TUBE, [q * 4, 0.3, 0.1], [0.26, 2.4, 0.26], 0x7a5034); k.box(q * 3.95, 1.9, 0.32, 1, 0.55, 0.05, 0x3f6b3a);
  }
}

/** Black iron railing round the end of the ridge, open towards the track. */
export function railing(k: Mason) {
  const rim: [number, number][] = [[-6, 9], [-6, -5], [-2.5, -7.5], [2.5, -7.5], [6, -5], [6, 9]];
  rim.slice(1).forEach(([x1, z1], i) => {
    const [x0, z0] = rim[i], long = Math.hypot(x1 - x0, z1 - z0), turn: V = [0, -Math.atan2(z1 - z0, x1 - x0), 0], n = Math.round(long / 1.8);
    for (const y of [0.45, 0.8, 1.15]) k.put(BOX, [(x0 + x1) / 2, y, (z0 + z1) / 2], [long, 0.05, 0.05], HIDE, turn);
    for (let j = 0; j < n; j++) k.box(x0 + ((x1 - x0) * j) / n, 0, z0 + ((z1 - z0) * j) / n, 0.07, 2.4, 0.07, HIDE);
  });
}
