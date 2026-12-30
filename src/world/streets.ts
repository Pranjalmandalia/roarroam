import * as T from "three";
import { snow } from "./snow";
import { clamp, type FunFile, type Region, type Sign, type StreetsFile, type TownFile } from "../data";
import { Road } from "./road";
import type { Route } from "./route";
import { Roads } from "./roads";

const CELL = 16, VIEW = 620, FAR_VIEW = 1500;

/** Where the bike stands on one road: distance along, metres right of the centre, and metres inside the edge. */
export interface Footing { way: Route; s: number; side: number; inside: number }

/** The main road and every town street as one network the bike can turn through. */
export class Streets extends Roads {
  readonly group = new T.Group();
  private readonly roads: { road: Road; box: T.Box2 }[] = [];
  private readonly cells = new Map<number, number[]>();                 // way, point, way, point ...
  /** Metres a road reaches past its start and end: a little where another road carries on, nothing at a dead end. */
  private readonly slack = new Map<Route, [number, number]>();
  private readonly blocked = new Map<number, number[][]>();             // houses: centre, half sizes, direction
  private readonly wet = new Map<number, number[]>();

  constructor(main: Route, region: Region, file: StreetsFile, town: TownFile, fun: FunFile, boards: Sign[], noise: T.Texture, private readonly busy: number[][]) {
    super(main, region, file);
    this.ways.forEach((way, k) => {
      const box = new T.Box2();
      way.file.points.forEach(([e, n], i) => {
        if (k === 0 && i % 2) return;
        const key = this.key(e, n), list = this.cells.get(key);
        if (list) list.push(k, i); else this.cells.set(key, [k, i]);
        box.expandByPoint(new T.Vector2(e, n));
      });
      if (k) { const road = new Road(way, boards.filter((s) => s.street === k - 1), noise, (e, n, h) => this.settle(k, e, n, h), way.long ? (e, n, h) => this.bankRoom(k, e, n, h) : undefined); this.roads.push({ road, box }); this.group.add(road.group); }
    });
    this.ways.forEach((way, k) => this.slack.set(way, [0, way.length].map((s) => {
      const q = way.at(s);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const list = this.cells.get(this.key(q.e + a * CELL, q.n + b * CELL)) ?? [];
        for (let i = 0; i < list.length; i += 2) {
          const p = this.ways[list[i]].file.points[list[i + 1]];
          if (list[i] !== k && Math.hypot(p[0] - q.e, p[1] - q.n) < 4.5 && Math.abs(p[2] - q.h) < 1.2) return 2.5;
        }
      }
      return 0;
    }) as [number, number]));
    // Open ground around the temples,
    const yards = town.marks.map((m) => ({ e: m.e, n: m.n, width: m.length ?? 30, depth: m.depth ?? 30, yaw: -(m.angle ?? 0) }));
    for (const m of town.marks) if (m.kind === "omkareshwara") yards.push({ e: m.e + 59, n: m.n, width: 46, depth: 46, yaw: 0 });      // its tank, down the slope
    for (const s of fun.stops) {                       // room to sit at the food stalls,
      const q = this.ways[s.street === undefined ? 0 : s.street + 1].at(s.at_m), off = (s.side === "left" ? -1 : 1) * (q.half + 2.3);
      yards.push({ e: q.e + q.tn * off, n: q.n - q.te * off, width: 4, depth: 8.6, yaw: Math.atan2(q.te, q.tn) });
    }
    for (const h of [...town.houses, ...yards]) {
      const r = Math.hypot(h.width, h.depth) / 2 + 2, item = [h.e, h.n, h.width / 2, h.depth / 2, Math.sin(h.yaw), Math.cos(h.yaw)];
      for (let a = Math.floor((h.e - r) / CELL); a <= Math.floor((h.e + r) / CELL); a++) for (let b = Math.floor((h.n - r) / CELL); b <= Math.floor((h.n + r) / CELL); b++) {
        const key = a * 65536 + b, list = this.blocked.get(key);
        if (list) list.push(item); else this.blocked.set(key, [item]);
      }
    }
    for (const way of this.ways) for (const t of way.file.tunnels ?? []) if (!t.shed) for (const [s, d] of [[t.from_m, -1], [t.to_m, 1]]) {      // the buildings at tunnel mouths
      const q = way.at(s + d * 14);
      yards.push({ e: q.e, n: q.n, width: 32, depth: 34, yaw: Math.atan2(q.te, q.tn) });
    }
    for (const r of file.rivers) for (const [e, n] of r.points) {
      const key = this.key(e, n), list = this.wet.get(key);
      if (list) list.push(e, n, r.width / 2 + 1.5); else this.wet.set(key, [e, n, r.width / 2 + 1.5]);
    }
  }

  dispose() { for (const { road } of this.roads) road.dispose(); }

  private key(e: number, n: number) { return Math.floor(e / CELL) * 65536 + Math.floor(n / CELL); }

  private footing(way: Route, e: number, n: number, near: number, reach = 16): Footing {
    const { s, side } = way.track(e, n, near, reach), q = way.at(s);
    const along = (e - q.e) * q.te + (n - q.n) * q.tn;
    const [before, after] = this.slack.get(way)!, past = s > way.length - 0.05 ? along - after : s < 0.05 ? -along - before : 0;
    return { way, s, side, inside: Math.min(q.half + 0.45 - Math.abs(side), past > 0 ? -past : 1e9) };
  }

  private settle(own: number, e: number, n: number, h: number): number {
    const found = new Map<number, number>(), near = new Map<number, number>();
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const list = this.cells.get(this.key(e + a * CELL, n + b * CELL));
      if (list) for (let i = 0; i < list.length; i += 2) if (list[i] < own) {
        const p = this.ways[list[i]].file.points[list[i + 1]], d = Math.hypot(p[0] - e, p[1] - n);
        if (d < 8 && Math.abs(p[2] - h) < 1.2 && d < (near.get(list[i]) ?? 99)) { near.set(list[i], d); found.set(list[i], list[i + 1]); }
      }
    }
    for (const [k, i] of found) {
      const f = this.footing(this.ways[k], e, n, i * this.ways[k].step), q = this.ways[k].at(f.s);
      if (f.inside > 0.1) h = Math.min(h, q.h - 0.05 - 0.03 * Math.max(0, Math.abs(f.side) / q.half));
    }
    return h;
  }

  /** How high cleared snow may lie at a point: none on other roads, at buildings, stalls and parked cars. */
  private bankRoom(own: number, e: number, n: number, h: number): number {
    if (this.settle(own, e, n, h) !== h || (this.blocked.get(this.key(e, n)) ?? []).some(([x, y, w, l]) => Math.hypot(e - x, n - y) < Math.hypot(w, l) + 2) || this.busy.some(([x, y]) => Math.abs(e - x) < 7 && Math.abs(n - y) < 7)) return 0;
    return clamp((snow.at(this.region, e, n, h) - 0.3) * 2, 0, 1);
  }

  /** The road under a point, the place's own rather than a neighbour's. */
  find(e: number, n: number, h: number): Footing | undefined {
    const near = new Map<number, [number, number]>();
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const list = this.cells.get(this.key(e + a * CELL, n + b * CELL)) ?? [];
      for (let i = 0; i < list.length; i += 2) {
        const p = this.ways[list[i]].file.points[list[i + 1]], d = Math.hypot(p[0] - e, p[1] - n);
        if (Math.abs(p[2] - h) < 3 && d < (near.get(list[i])?.[1] ?? 12)) near.set(list[i], [list[i + 1], d]);
      }
    }
    const all = [...near].map(([k, [i]]) => this.footing(this.ways[k], e, n, i * this.ways[k].step)).sort((a, b) => b.inside - a.inside);
    return all.find((f) => !f.way.file.to && f.inside > 0) ?? all[0];
  }

  /** Every road within reach of a point at about the same height, so a bend below is never taken for a junction. */
  around(e: number, n: number, h: number, on: Route, s: number): Footing[] {
    const best = new Map<number, [number, number]>();
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const list = this.cells.get(this.key(e + a * CELL, n + b * CELL));
      if (list) for (let i = 0; i < list.length; i += 2) {
        const way = this.ways[list[i]];
        if (way === on) continue;
        const p = way.file.points[list[i + 1]];
        if (Math.abs(p[2] - h) > 1.2) continue;
        const d = Math.hypot(p[0] - e, p[1] - n), had = best.get(list[i]);
        if (d < 9 && (!had || d < had[1])) best.set(list[i], [list[i + 1], d]);
      }
    }
    return [this.footing(on, e, n, s, 4), ...[...best].map(([k, [i]]) => this.footing(this.ways[k], e, n, i * this.ways[k].step, 4))];
  }

  /** Metres of free ground around a point: negative on roads, in houses and in the rivers. */
  clearance(e: number, n: number): number {
    let d = this.main.clearance(e, n);
    const c = this.key(e, n);
    for (const [x, y, w, l, fe, fn] of this.blocked.get(c) ?? []) {
      const a = Math.abs((e - x) * fn - (n - y) * fe) - w, b = Math.abs((e - x) * fe + (n - y) * fn) - l;
      if (a < 1.4 && b < 1.4) return -1;
    }
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const key = this.key(e + a * CELL, n + b * CELL), list = this.cells.get(key), wet = this.wet.get(key);
      if (list) for (let i = 0; i < list.length; i += 2) if (list[i]) {
        const way = this.ways[list[i]];
        if (way.file.tunnels?.some((t) => !t.shed && list[i + 1] * way.step > t.from_m && list[i + 1] * way.step < t.to_m)) continue;
        const p = way.file.points[list[i + 1]];
        d = Math.min(d, Math.hypot(p[0] - e, p[1] - n) - way.half(0));
      }
      if (wet) for (let i = 0; i < wet.length; i += 3) d = Math.min(d, Math.hypot(wet[i] - e, wet[i + 1] - n) - wet[i + 2]);
    }
    return d;
  }

  /** The first stretch of a neighbour's road is drawn from here until that neighbour is open. */
  yield(to?: string) { for (const { road } of this.roads) if (road.route.file.to) road.group.visible = road.route.file.to !== to; }

  update(e: number, n: number) {
    const p = new T.Vector2(e, n);
    for (const { road, box } of this.roads) { const view = road.route.long ? FAR_VIEW : VIEW; road.around(e, n, box.distanceToPoint(p) < view ? view : 0); }
  }
}
