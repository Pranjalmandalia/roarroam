import test from "node:test";
import assert from "node:assert/strict";
import { flat, load, network } from "./track.mjs";

const { Bike, Route, Auto, MODES, SPECS } = await load(), NONE = { throttle: 0, front: 0, rear: 0, steer: 0 }, STEP = 1 / 120;
/** A straight road that climbs, all of earth or none of it, or earth from from_km on. */
const road = (climb, surface, from_km = 0, width_m = 4.2) => { const f = flat(3000); f.points = f.points.map(([e, n, h]) => [e, n, h + n * climb]); f.styles = [{ ...f.styles[0], width_m, lines: false }, { from_km, name: "Jeep track", width_m, lines: false, edge: "none", surface }].slice(from_km ? 0 : 1); return new Route(f); };
const on = (way, id, kmh = 0) => { const b = new Bike(network(way), id); b.mode = MODES.slow; b.place(100); b.speed = kmh / 3.6; return b; };
const ride = (b, seconds, c) => { for (let t = 0; t < seconds; t += STEP) { b.step({ ...NONE, ...c }, STEP); assert.ok([b.e, b.n, b.h, b.speed, b.lean, b.grade, b.front, b.rear, b.heading].every(Number.isFinite)); } return b; };
const ids = Object.keys(SPECS), earth = road(0, "dirt"), tar = road(0, "asphalt");
const stop = (way, id) => { const b = on(way, id, 50), from = b.n; ride(b, 8, { front: 1, rear: 1 }); assert.equal(b.speed, 0); return b.n - from; };

test("every bike needs more road to stop on earth, and long springs help", () => {
  for (const id of ids) assert.ok(stop(earth, id) > stop(tar, id) * 1.25, id);
  assert.ok(stop(earth, "rally-900") < stop(earth, "muscle-2500") && stop(earth, "mountain-450") < stop(earth, "grand-1800"));
});

test("every bike climbs a steep earth track with its real power", () => {
  const up = road(0.15, "dirt");
  for (const id of ids) { const b = on(up, id); ride(b, 12, { throttle: 1 }); assert.ok(b.speed > 5, `${id}: ${(b.speed * 3.6).toFixed(0)} km/h`); }
});

test("earth shakes a bike, less with long springs", () => {
  const shake = (way, id) => { const b = on(way, id, 30); ride(b, 1, { throttle: 0.2 }); let sum = 0; for (let i = 0; i < 80; i++) { const f = b.front, r = b.rear; ride(b, 0.025, { throttle: 0.2 }); sum += Math.abs(b.front - f) + Math.abs(b.rear - r); } return sum; };
  for (const id of ids) assert.ok(shake(earth, id) > shake(tar, id) * 1.5, id);
});

test("the back steps out under power in a bend, only a little, and comes back", () => {
  const way = road(0, "dirt", 0, 40), b = on(way, "triple-765", 25); b.mode = MODES.fast;
  let most = 0;
  for (let i = 0; i < 30; i++) { ride(b, 0.05, { throttle: 1, steer: 0.6 }); most = Math.max(most, Math.abs(b.slide)); }
  assert.ok(most > 0.03 && most < 0.23, String(most));
  ride(b, 1.5, {}); assert.ok(Math.abs(b.slide) < 0.005);
});

test("auto ride slows down before the earth and keeps to it", () => {
  const way = road(0, "dirt", 1), net = network(way);
  for (const mode of Object.values(MODES)) {
    const nav = { path: [], left: 1e5 }, auto = new Auto(nav, { cars: [], asked: 0, long: () => 4, wide: () => 2 }, net), b = new Bike(net); b.mode = mode; b.place(700); auto.start();
    for (let t = 0; t < 70; t += 2 * STEP) {
      nav.path = Array.from({ length: 200 }, (_, i) => { const s = b.s + i * 2, q = way.at(s); return { e: q.e, n: q.n, way, s }; });
      const c = auto.controls(b, 2 * STEP); b.step(c, STEP); b.step(c, STEP);
      assert.ok(Math.abs(b.side) < way.half(b.s));
      if (b.s > 1015) assert.ok(b.speed < mode.dirt + 1.2, `${mode.name}: ${(b.speed * 3.6).toFixed(0)} km/h`);
    }
    assert.ok(b.s > 1050, `${mode.name} ${b.s}`);
  }
});

test("ruts are the same for the road and the bike, and fade out where the tarmac begins", () => {
  const way = road(0, "dirt", 1); let most = 0;
  assert.equal(way.relief(900, 1), 0);
  for (let s = 1010; s < 2500; s += 0.5) for (let x = -2; x <= 2; x += 0.5) most = Math.max(most, Math.abs(way.relief(s, x)));
  assert.ok(most > 0.12 && most < 0.36, String(most));
  const b = on(way, "roadster-400", 20); b.place(1500); b.speed = 5; ride(b, 3, { throttle: 0.2 });
  assert.ok(Math.abs(b.h - 100 - 0.03 + 0.05 * Math.abs(b.side) / 2.1 - way.relief(b.s, b.side)) < 0.02);
});

test("bare rock is rougher than packed earth, and every bike gets over it", () => {
  const f = flat(1000), style = { from_km: 0, name: "Jeep track", width_m: 4.2, lines: false, edge: "none", surface: "dirt" };
  f.styles = [{ ...style, slabs: [[0.4, 0.6]] }]; f.points = f.points.map(([e, n, h]) => [e, n, h + n * 0.1]);
  const way = new Route(f), steps = (from) => { let sum = 0; for (let s = from; s < from + 100; s += 0.5) sum += Math.abs(way.relief(s + 0.5, 0.2) - way.relief(s, 0.2)); return sum; };
  assert.equal(way.slabs(300), 0); assert.equal(way.slabs(500), 1); assert.ok(steps(450) > steps(200) * 1.15);
  for (const id of ids) { const b = on(way, id, 10); b.place(420); b.assist = true; ride(b, 25, { throttle: 0.7 }); assert.ok(b.s > 520, `${id} ${b.s}`); }
});

test("the wheels climb each stone: the bike rises with it, pitches, tips and turns its bars, and the rider stands up", () => {
  const f = flat(1000); f.styles = [{ from_km: 0, name: "Jeep track", width_m: 4.2, lines: false, edge: "none", surface: "dirt", slabs: [[0.1, 0.9]] }];
  const way = new Route(f), b = on(way, "mountain-450", 15); b.assist = true; b.place(300); b.speed = 4;
  let pitch = 0, tip = 0, bars = 0, high = 0, gap = 0;
  for (let i = 0; i < 600; i++) {
    ride(b, 1 / 60, { throttle: 0.3 });
    pitch = Math.max(pitch, Math.abs(b.grade)); tip = Math.max(tip, Math.abs(b.cross)); bars = Math.max(bars, Math.abs(b.bars)); high = Math.max(high, b.h - 100);
    const half = b.spec.size.base / 2, road = 100.03 - 0.05 * Math.abs(b.side) / 2.1, mean = (way.bed(b.s + half, b.side) + way.bed(b.s - half, b.side)) / 2;
    gap = Math.max(gap, road + mean - b.h);
  }
  assert.ok(pitch > 0.15 && tip > 0.08 && bars > 0.05 && high > 0.12, [pitch, tip, bars, high].map((v) => v.toFixed(2)).join());
  assert.ok(gap < 0.07, `sinks ${gap.toFixed(3)} m into a stone`); assert.ok(b.stand > 0.9 && b.s > 320);
});

test("too much throttle spins the back wheel on earth, never on tarmac", () => {
  const spins = (way, id, throttle) => { const b = on(way, id, 10); ride(b, 1, { throttle }); return b.spun; };
  assert.ok(spins(earth, "muscle-2500", 1) > 1 && spins(earth, "muscle-2500", 0.15) < 0.1); assert.equal(spins(tar, "muscle-2500", 1), 0);
});
