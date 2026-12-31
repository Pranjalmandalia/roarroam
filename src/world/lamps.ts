import * as T from "three";
import type { Route } from "./route";
import type { Streets } from "./streets";
import { puff } from "./textures";

const WARM = new T.Color(1, 0.5, 0.16), GRID = 48;
/** Metres the light of a lamp reaches along the road and across it, and how high the lamp hangs. */
const LONG = 9, WIDE = 5.5, HIGH = 6.6;

/* Real lights would cost every surface in sight. A shine round each lamp and a bright patch on the road look the same from a bike. */
const halo = new T.PointsMaterial({ size: 4, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false });
/** Bulbs under the roofs of shops. */
const bulb = new T.PointsMaterial({ size: 1.5, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false });
const patch = new T.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });

/** How brightly lit goods and boards glow by themselves. Materials hold on to these very colours. */
export const glow = { goods: new T.Color(0, 0, 0), board: new T.Color(0, 0, 0), stall: 0 };

/** Set all lamps of streets and shops. dark: how far lamps outshine the day, 0 to 1. They come on only when the sun is almost gone. */
export function lamplight(dark: number) {
  const on = Math.min(1, Math.max(0, (dark - 0.2) / 0.6));
  halo.visible = bulb.visible = patch.visible = on > 0.01;
  halo.color.copy(WARM).multiplyScalar(0.95 * on); patch.color.copy(WARM).multiplyScalar(0.5 * on); bulb.color.set(1, 0.72, 0.4).multiplyScalar(on);
  glow.goods.set(1, 0.68, 0.38).multiplyScalar(0.55 * on); glow.board.set(1, 0.85, 0.65).multiplyScalar(0.4 * on); glow.stall = 0.3 * on;
}

/** The shine round lamps at these points. small: bulbs rather than street lamps. */
export function shine(at: number[], small = false): T.Points {
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(at, 3));
  halo.map = bulb.map = puff();
  return new T.Points(g, small ? bulb : halo);
}

/** Light on a road: where along it, metres right of its middle, and how far it reaches. */
interface Pool { way: Route; s: number; side: number; long?: number; wide?: number }

/** Street lamps on the power poles of towns and villages: every second pole, where houses stand close by and a road runs past. */
export class Lamps {
  private readonly lived = new Map<string, number>();

  constructor(private readonly streets: Streets, homes: [e: number, n: number][]) {
    for (const [e, n] of homes) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const key = `${Math.floor(e / GRID) + a},${Math.floor(n / GRID) + b}`; this.lived.set(key, (this.lived.get(key) ?? 0) + 1); }
  }

  /** The lamp of pole number i, if it has one: where it hangs, metres on the map, and the way its arm points. */
  on(p: { e: number; n: number; h: number }, i: number) {
    if (i % 2 || (this.lived.get(`${Math.floor(p.e / GRID)},${Math.floor(p.n / GRID)}`) ?? 0) < 3) return;
    const road = this.streets.find(p.e, p.n, p.h);
    if (!road || road.way.dirt(road.s) > 0.5) return;
    const q = road.way.at(road.s), away = Math.sign(road.side) || 1, arm = Math.min(2.2, Math.max(1.1, Math.abs(road.side) - q.half + 0.9)), e = -q.tn * away, n = q.te * away;
    return { way: road.way, s: road.s, side: road.side - away * arm, e: p.e + e * arm, n: p.n + n * arm, h: p.h + HIGH, arm, yaw: Math.atan2(e, n) };
  }

  /** Where the light of these shops falls on the road: once every few metres, as neighbours share it. */
  before(shops: { e: number; n: number; h: number }[]): Pool[] {
    const found = new Map<string, Pool>();
    for (const p of shops) {
      const road = this.streets.find(p.e, p.n, p.h); if (!road) continue;
      const { way, s, side } = road, edge = way.half(s), key = `${this.streets.ways.indexOf(way)},${Math.round(s / 7)},${side > 0}`;
      if (Math.abs(side) < edge + 6 && !found.has(key)) found.set(key, { way, s, side: Math.sign(side) * edge, long: 5.5, wide: 4 });
    }
    return [...found.values()];
  }

  /** The bright patches on the road, bent and sloped with it. o: the point that the mesh is measured from. */
  patches(pools: Pool[], o: { e: number; n: number }): T.Mesh {
    const pos: number[] = [], uv: number[] = [], ids: number[] = [], LS = 8, LX = 3;
    for (const { way, s, side, long = LONG, wide = WIDE } of pools) {
      const from = pos.length / 3;
      for (let i = 0; i <= LS; i++) {
        const u = i / LS, at = Math.min(way.length, Math.max(0, s + (u * 2 - 1) * long)), q = way.at(at), a = Math.max(side - wide, -q.half - 0.3), b = Math.min(side + wide, q.half + 0.3);
        for (let k = 0; k <= LX; k++) {
          const x = a + ((b - a) * k) / LX;
          pos.push(q.e + q.tn * x - o.e, q.h + 0.05, -(q.n - q.te * x - o.n)); uv.push((at - s) / long / 2 + 0.5, (x - side) / wide / 2 + 0.5);
          if (i && k) { const c = from + i * (LX + 1) + k; ids.push(c, c - 1, c - LX - 1, c - 1, c - LX - 2, c - LX - 1); }
        }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); g.setIndex(ids);
    patch.map = puff();
    const m = new T.Mesh(g, patch); m.renderOrder = 1;
    return m;
  }
}
