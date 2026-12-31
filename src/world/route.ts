import { clamp, type RouteFile, type Style } from "../data";
import { dome, PLOT, relief, share, stone, terrace, type Rock } from "./dirt";

export interface Spot { e: number; n: number; h: number; te: number; tn: number; grade: number; half: number }

/** A road centre line. Distances are metres from its start; east and north are metres on the local grid. */
export class Route {
  readonly step: number;
  readonly length: number;
  private readonly p: Float64Array;
  private readonly count: number;
  private readonly cells = new Map<number, number[]>();

  /** A road that leads somewhere, with places along it, rather than a town street. */
  readonly long: boolean;
  /** The stretches of earth on it, as [from, to] in metres. */
  readonly earth: [number, number][] = [];
  /** The places this road puts on the map. The town a through road runs into is already there. */
  get sights() { const p = this.file.places; return this.file.through ? p.slice(0, -1) : p; }

  constructor(readonly file: RouteFile) {
    this.long = file.places.length > 0;
    this.step = file.step_m;
    this.count = file.points.length;
    this.length = (this.count - 1) * this.step;
    this.p = new Float64Array(this.count * 3);
    file.styles.forEach((o, i, all) => {
      if (o.surface !== "dirt") return;
      const from = i ? o.from_km * 1000 : -1e9, to = i + 1 < all.length ? all[i + 1].from_km * 1000 : 1e9, last = this.earth[this.earth.length - 1];
      if (last?.[1] === from) last[1] = to; else this.earth.push([from, to]);
    });
    file.points.forEach((q, i) => {
      this.p.set(q, i * 3);
      const key = this.key(q[0], q[1]);
      const list = this.cells.get(key);
      if (list) list.push(i); else this.cells.set(key, [i]);
    });
  }

  private key(e: number, n: number) { return Math.floor(e / 16) * 65536 + Math.floor(n / 16); }

  private axis(k: number, i: number, t: number): [number, number] {
    const p = this.p, last = this.count - 1;
    const at = (j: number) => p[clamp(j, 0, last) * 3 + k];
    const a = at(i), b = at(i + 1);
    const m0 = i === 0 ? b - a : (b - at(i - 1)) / 2, m1 = i + 1 === last ? b - a : (at(i + 2) - a) / 2;
    const t2 = t * t, t3 = t2 * t;
    return [(2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b + (t3 - t2) * m1,
      (6 * t2 - 6 * t) * a + (3 * t2 - 4 * t + 1) * m0 + (6 * t - 6 * t2) * b + (3 * t2 - 2 * t) * m1];
  }

  at(s: number): Spot {
    const u = clamp(s, 0, this.length) / this.step, i = Math.min(this.count - 2, Math.floor(u)), t = u - i;
    const [e, de] = this.axis(0, i, t), [n, dn] = this.axis(1, i, t), [h, dh] = this.axis(2, i, t);
    const l = Math.hypot(de, dn) || 1;
    return { e, n, h, te: de / l, tn: dn / l, grade: dh / l, half: this.half(s) };
  }

  style(s: number): Style {
    const all = this.file.styles;
    let k = 0;
    while (k + 1 < all.length && s >= all[k + 1].from_km * 1000) k++;
    return all[k];
  }

  /** How much of the road here is earth, 0 to 1. */
  dirt(s: number): number {
    let most = 0;
    for (const [from, to] of this.earth) most = Math.max(most, share(s, from, to));
    return most;
  }
  /** How much of the tarmac here has broken away, 0 to 1. */
  broken(s: number): number { let most = 0; for (const [a, b, much] of this.style(s).broken ?? []) most = Math.max(most, much * share(s, a * 1000, b * 1000)); return most; }
  /** How much of a track here is bare, broken rock, 0 to 1. */
  slabs(s: number): number { let most = 0; for (const [a, b] of this.style(s).slabs ?? []) most = Math.max(most, share(s, a * 1000, b * 1000)); return most; }
  /** Metres that ruts and mounds lift the road here, side metres right of its middle. */
  relief(s: number, side: number): number {
    const d = this.dirt(s); if (!d) return 0;
    const half = this.half(s), slabs = this.slabs(s);
    return d * (relief(s, side, half, slabs) + terrace(s, slabs) * clamp((1.35 - Math.abs(side) / half) / 0.35, 0, 1));
  }
  private readonly rocks = new Map<number, Rock | null>();
  /** The stone that stands in one place of the track's grid. */
  rock(i: number, j: number): Rock | null {
    const key = i * 64 + j + 32, had = this.rocks.get(key);
    if (had !== undefined) return had;
    const s = (i + 0.5) * PLOT.along, r = this.dirt(s) > 0.95 ? stone(i, j, this.slabs(s)) : undefined, rock = r && Math.abs(r.side) < this.half(r.s) + 0.2 ? { ...r, foot: this.relief(r.s, r.side) - 0.03 } : null;
    this.rocks.set(key, rock);
    return rock;
  }
  /** Metres that the ground under a wheel lies above a smooth road: ruts, mounds, and the stones that stand in them. */
  bed(s: number, side: number): number {
    let h = this.relief(s, side);
    if (!h && !this.dirt(s)) return 0;
    const i = Math.floor(s / PLOT.along), j = Math.floor(side / PLOT.across);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
      const r = this.rock(a, b); if (!r) continue;
      const x = s - r.s, y = side - r.side, c = Math.cos(r.turn), d = Math.sin(r.turn), out = Math.hypot((x * c + y * d) / r.along, (y * c - x * d) / r.across);
      if (out < 1) h = Math.max(h, r.foot + r.tall * dome(out));
    }
    return h;
  }
  /** The style of the made road here, or of the one that an earth stretch joins on to. */
  made(s: number): Style {
    const on = this.style(s), k = this.file.styles.indexOf(on);
    return on.surface !== "dirt" ? on : this.file.styles.slice(0, k).reverse().find((o) => o.surface !== "dirt") ?? this.file.styles.slice(k).find((o) => o.surface !== "dirt") ?? on;
  }

  half(s: number): number {
    const all = this.file.styles;
    for (let k = 1; k < all.length; k++) {
      const t = (s - all[k].from_km * 1000 + 30) / 60;
      if (t > 0 && t < 1) return (all[k - 1].width_m * (1 - t) + all[k].width_m * t) / 2;
    }
    return this.style(s).width_m / 2;
  }

  /** Follow the road from a known distance, so a nearby leg of a switchback is never picked up. */
  track(e: number, n: number, near: number, reach = 16): { s: number; side: number } {
    let best = near, d = Infinity;
    for (let w = reach, c = near; w > 0.02; w /= 4, c = best) {
      for (let k = -4; k <= 4; k++) {
        const s = clamp(c + (k * w) / 4, 0, this.length), q = this.at(s), r = Math.hypot(q.e - e, q.n - n);
        if (r < d) { d = r; best = s; }
      }
    }
    const q = this.at(best);
    return { s: best, side: (e - q.e) * q.tn - (n - q.n) * q.te };
  }

  /** Distance along the road of the point closest to a place, wherever that is. */
  nearest(e: number, n: number): number {
    let d = Infinity, at = 0;
    for (let i = 0; i < this.count; i += 3) { const r = (this.p[i * 3] - e) ** 2 + (this.p[i * 3 + 1] - n) ** 2; if (r < d) { d = r; at = i; } }
    return this.track(e, n, at * this.step).s;
  }

  /** Metres to the nearest road edge, up to about 30. */
  clearance(e: number, n: number): number {
    let d = 1e9, at = 0;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      for (const i of this.cells.get(this.key(e + a * 16, n + b * 16)) ?? []) {
        const r = (this.p[i * 3] - e) ** 2 + (this.p[i * 3 + 1] - n) ** 2;
        if (r < d) { d = r; at = i; }
      }
    }
    return d > 1e8 ? 99 : Math.sqrt(d) - this.half(at * this.step);
  }
}
