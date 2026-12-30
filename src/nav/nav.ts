import type { Dot, Guide } from "../bike/pen";
import type { Bike } from "../bike/physics";
import type { Route } from "../world/route";
import type { Roads } from "../world/roads";

const HOP = 3;                                   // metres added for changing road, so a route never weaves between overlapping ones

export interface Node { e: number; n: number; h: number; way: Route; s: number }
export interface Tree { cost: Float64Array; toward: Int32Array }
export interface Turn { angle: number; far: number; onto: string }

/** Finds the way over every road the bike can ride, and calls the turns. */
export class Nav {
  readonly nodes: Node[] = [];
  private readonly first = new Map<Route, number>();
  private readonly links = new Map<number, number[]>();
  private tree?: Tree;
  /** Points on the place's own roads; those of its neighbours come after. */
  private own = 0;
  goal?: { name: string; node: number };
  /** Auto ride without a destination: the path is simply the road ahead. */
  roaming = false;
  /** Points from the bike to the goal, about 2 m apart, with the metres still to go. */
  path: Node[] = [];
  left = 0;
  /** Metres of the ride that lie past the end of this path, in the places after this one. */
  beyond = 0;
  turn?: Turn;

  /** gradual: leave the work to open(). */
  constructor(private readonly streets: Roads, gradual = false) { if (!gradual) for (const _ of this.build()); }

  /** Ready the network a little at a time, so a ride can go on meanwhile. */
  static async open(streets: Roads, pause: () => Promise<void>): Promise<Nav> {
    const nav = new Nav(streets, true);
    let since = performance.now();
    for (const _ of nav.build()) if (performance.now() - since > 6) { await pause(); since = performance.now(); }
    return nav;
  }

  private *build(): Generator<void> {
    const { streets } = this;
    const cells = new Map<number, number[]>(), key = (e: number, n: number) => Math.floor(e / 5) * 65536 + Math.floor(n / 5);
    for (const way of streets.ways) {
      if (!way.file.to) this.own = this.nodes.length + way.file.points.length;
      this.first.set(way, this.nodes.length);
      for (const [i, [e, n, h]] of way.file.points.entries()) {
        if (i % 500 === 499) yield;
        const k = key(e, n), list = cells.get(k);
        if (list) list.push(this.nodes.length); else cells.set(k, [this.nodes.length]);
        this.nodes.push({ e, n, h, way, s: i * way.step });
      }
    }
    for (const [i, p] of this.nodes.entries()) {
      if (i % 200 === 199) yield;
      if (p.way === streets.main) continue;                        // links run both ways, so streets make them all
      const end = p.s === 0 || i + 1 === this.nodes.length || this.nodes[i + 1].way !== p.way;
      const near = new Map<Route, [number, number]>();
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of cells.get(key(p.e + a * 5, p.n + b * 5)) ?? []) {
        const q = this.nodes[j], d = Math.hypot(q.e - p.e, q.n - p.n);
        if (q.way !== p.way && d < (end ? 4.5 : 2) && Math.abs(q.h - p.h) < 1.2 && d < (near.get(q.way)?.[1] ?? 99)) near.set(q.way, [j, d]);
      }
      for (const [j] of near.values()) { this.link(i, j); this.link(j, i); }
    }
  }

  private link(a: number, b: number) { const l = this.links.get(a); if (!l) this.links.set(a, [b]); else if (!l.includes(b)) l.push(b); }

  /** Roads joined to a node. */
  joins(node: number): number[] { return this.links.get(node) ?? []; }

  node(way: Route, s: number): number { return this.first.get(way)! + Math.min(way.file.points.length - 1, Math.max(0, Math.round(s / way.step))); }

  nearest(e: number, n: number): { node: number; far: number } {
    let node = 0, far = Infinity;
    for (let i = 0; i < this.own; i++) { const d = (this.nodes[i].e - e) ** 2 + (this.nodes[i].n - n) ** 2; if (d < far) { far = d; node = i; } }
    return { node, far: Math.sqrt(far) };
  }

  /** Shortest way from one node to all others. */
  spread(from: number): Tree {
    const N = this.nodes, cost = new Float64Array(N.length).fill(Infinity), toward = new Int32Array(N.length).fill(-1), heap: [number, number][] = [[0, from]];
    cost[from] = 0;
    const push = (c: number, i: number) => {
      let k = heap.length;
      heap.push([c, i]);
      while (k) { const up = (k - 1) >> 1; if (heap[up][0] <= c) break; heap[k] = heap[up]; k = up; }
      heap[k] = [c, i];
    };
    const pop = () => {
      const top = heap[0], x = heap.pop()!;
      if (heap.length) {
        let k = 0;
        for (;;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= x[0]) break; heap[k] = heap[c]; k = c; }
        heap[k] = x;
      }
      return top;
    };
    while (heap.length) {
      const [c, i] = pop();
      if (c > cost[i]) continue;
      const reach = (j: number, extra: number) => { const d = c + Math.hypot(N[j].e - N[i].e, N[j].n - N[i].n) + extra; if (d < cost[j]) { cost[j] = d; toward[j] = i; push(d, j); } };
      if (i && N[i - 1].way === N[i].way) reach(i - 1, 0);
      if (i + 1 < N.length && N[i + 1].way === N[i].way) reach(i + 1, 0);
      for (const j of this.joins(i)) reach(j, HOP);
    }
    return { cost, toward };
  }

  /** Follow a tree from a node back to where it began. */
  follow(tree: Tree, node: number): Node[] {
    const out: Node[] = [];
    if (tree.cost[node] < Infinity) for (let i = node; i >= 0; i = tree.toward[i]) out.push(this.nodes[i]);
    return out;
  }

  start(name: string, node: number, bike: Bike, beyond = 0) { this.roaming = false; this.beyond = beyond; this.goal = { name, node }; this.tree = this.spread(node); this.update(bike); }
  /** Carry on along the road, the way the bike points. */
  roam(bike: Bike) { this.stop(); this.roaming = true; this.update(bike); }
  stop() { this.roaming = false; this.goal = this.tree = this.turn = undefined; this.path = []; this.left = this.beyond = 0; }

  /** The route follows the bike wherever it goes, so a missed turn simply gives a new route. */
  update(bike: Bike) {
    const at = this.node(bike.way, bike.s);
    if (this.roaming) this.ahead(at, bike.heading);
    if (!this.tree) return;
    this.path = this.follow(this.tree, at); this.left = this.tree.cost[at];
    this.turn = undefined;
    const p = this.path, toward = (a: number, b: number) => Math.atan2(p[b].e - p[a].e, p[b].n - p[a].n);
    let far = 0;
    for (let i = 1; i < p.length - 1; i++) {
      far += Math.hypot(p[i].e - p[i - 1].e, p[i].n - p[i - 1].n);
      if (p[i].way === p[i - 1].way) continue;
      const a = Math.max(0, i - 7), b = Math.min(p.length - 1, i + 7);
      if (i - 1 <= a || b <= i) continue;
      const d = toward(i, b) - toward(a, i - 1), angle = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(angle) < 0.44) continue;
      this.turn = { angle, far, onto: this.streets.name(p[b].way, p[b].s) }; break;
    }
  }

  /** The road ahead for some 800 m. Where a road ends, it goes on along the one that bends away least; left is finite only when a dead end is in sight. */
  private ahead(at: number, heading: number) {
    const N = this.nodes, out = [N[at]], seen = new Set([N[at].way]);
    const off = (i: number, step: number, to: number) => { const a = N[i], b = N[i + step]; if (!b || b.way !== a.way) return Infinity; const d = Math.atan2(b.e - a.e, b.n - a.n) - to; return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); };
    let i = at, step = off(at, 1, heading) < Math.PI / 2 || off(at, -1, heading) > Math.PI / 2 ? 1 : -1;
    this.left = 0;
    while (out.length < 400) {
      const next = N[i + step];
      if (next && next.way === N[i].way) { i += step; this.left += Math.hypot(next.e - out[out.length - 1].e, next.n - out[out.length - 1].n); out.push(next); continue; }
      const back = out[Math.max(0, out.length - 5)], to = out.length > 1 ? Math.atan2(N[i].e - back.e, N[i].n - back.n) : heading;
      let least = 2.2, on: [number, number] | undefined;
      for (const j of this.joins(i)) if (!seen.has(N[j].way)) for (const d of [1, -1]) { const turn = off(j, d, to); if (turn < least) { least = turn; on = [j, d]; } }
      if (!on) { this.path = out; return; }
      [i, step] = on; seen.add(N[i].way); out.push(N[i]);
    }
    this.path = out; this.left = Infinity;
  }

  /** What the bike's own screen shows on the way to a destination: the next turn and the roads within reach. */
  guide(bike: Bike, reach = 190): Guide | undefined {
    if (!this.goal) return;
    const cos = Math.cos(bike.heading), sin = Math.sin(bike.heading), near = (e: number, n: number) => Math.hypot(e - bike.e, n - bike.n) < reach;
    const place = (e: number, n: number): Dot => [(e - bike.e) * cos - (n - bike.n) * sin, (e - bike.e) * sin + (n - bike.n) * cos], path: Dot[] = [], roads: Dot[][] = [];
    for (const p of this.path) { if (!near(p.e, p.n)) break; path.push(place(p.e, p.n)); }
    for (const { file: { points, step_m } } of this.streets.ways) {
      const [e, n] = points[0]; if (Math.hypot(e - bike.e, n - bike.n) > reach + points.length * step_m) continue;
      let part: Dot[] | undefined;
      for (let i = 0; i < points.length; i += 3) { const [x, y] = points[i]; if (!near(x, y)) { part = undefined; continue; } if (!part) roads.push(part = []); part.push(place(x, y)); }
    }
    const { turn } = this, compass = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][((Math.round(bike.heading / (Math.PI / 4)) % 8) + 8) % 8];
    return { turn: turn?.angle, far: metres(turn?.far ?? this.left + this.beyond), onto: turn ? turn.onto : this.goal.name, compass, path, roads };
  }

  /** True when the bike points away from the route. */
  backwards(bike: Bike): boolean {
    const p = this.path, k = Math.min(5, p.length - 1);
    return k > 1 && Math.sin(bike.heading) * (p[k].e - p[0].e) + Math.cos(bike.heading) * (p[k].n - p[0].n) < -2;
  }
}

export const metres = (m: number) => (m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`);
export const minutes = (m: number, speed: number) => { const t = Math.max(1, Math.round(m / speed / 60)); return t < 60 ? `${t} min` : `${Math.floor(t / 60)} h ${t % 60} min`; };
