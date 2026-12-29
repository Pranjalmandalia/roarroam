import test from "node:test";
import assert from "node:assert/strict";
import { flat, load, network, rohtang } from "./track.mjs";

const { Bike, Route, Auto, MODES } = await load(), NONE = { throttle: 0, front: 0, rear: 0, steer: 0 };
const onFlat = (kmh = 0) => { const b = new Bike(network(new Route(flat()))); b.mode = MODES.slow; b.place(100); b.speed = kmh / 3.6; b.gear = kmh > 50 ? 4 : 1; return b; };
const ride = (b, seconds, c, dt = 1 / 120) => { for (let t = 0; t < seconds; t += dt) b.step({ ...NONE, ...c }, dt); return b; };
const until = (b, c, done) => { let t = 0; while (!done() && t < 60) { b.step({ ...NONE, ...c }, 1 / 120); t += 1 / 120; } return t; };

test("pulls like a Speed 400: 100 km/h in 6.57 s in a road test, 145 km/h flat out", () => {
  const b = onFlat(), t = until(b, { throttle: 1 }, () => b.speed >= 100 / 3.6);
  assert.ok(Math.abs(t - 6.57) < 0.4, `${t.toFixed(2)} s`);
  ride(b, 45, { throttle: 1 });
  assert.ok(Math.abs(b.speed * 3.6 - 145) < 4, `${(b.speed * 3.6).toFixed(0)} km/h`);
});

test("stops from 60 km/h in a believable distance", () => {
  const b = onFlat(60), from = b.n;
  until(b, { front: 1, rear: 1 }, () => b.speed < 0.05);
  assert.ok(b.n - from > 14 && b.n - from < 18, `${(b.n - from).toFixed(1)} m`);
});

test("dives under the brakes, squats under power, and settles level", () => {
  assert.ok(ride(onFlat(60), 0.5, { front: 1 }).nose < -0.04);
  assert.ok(ride(onFlat(), 0.5, { throttle: 1 }).nose > 0.02);
  assert.ok(Math.abs(ride(onFlat(60), 6, { front: 1 }).nose) < 0.005);
});

test("a tap on the steering is a nudge, not a jerk, and moves it less the faster it goes", () => {
  const tap = (kmh) => { const b = onFlat(kmh); ride(b, 0.25, { steer: 1, throttle: 0.2 }); const lean = b.lean; ride(b, 2, { throttle: 0.2 }); return { lean, moved: b.e - onFlat().e }; };
  assert.ok(tap(70).moved > 0.3 && tap(70).moved < 1.2 && tap(70).lean < 0.35);
  assert.ok(tap(100).moved < tap(25).moved);
});

test("rides the same at any screen rate", () => {
  const at = (dt) => { const b = onFlat(40); ride(b, 1, { throttle: 0.5, steer: 0.5 }, dt); return ride(b, 1, { front: 0.4 }, dt); }, a = at(1 / 120), b = at(1 / 240);
  assert.ok(Math.hypot(a.e - b.e, a.n - b.n) < 0.4, `${Math.hypot(a.e - b.e, a.n - b.n).toFixed(2)} m apart`);
});

const way = new Route(await rohtang()), net = network(way);
test("keeps to the Rohtang road with the steering released", () => {
  for (const from of [3000, 17000, 27000, 35000, 45000]) {
    const b = new Bike(net); b.place(from); let off = 0;
    for (let i = 0; i < 4800; i++) { b.step({ ...NONE, throttle: b.speed < 9 ? 0.6 : 0, front: b.speed > 10 ? 0.3 : 0 }, 1 / 120); if (Math.abs(b.side) > way.half(b.s)) off++; }
    assert.ok(off / 4800 < 0.03 && b.s > from + 250, `from ${from}: ${off} steps on the verge`);
  }
});

test("auto ride stays on the road through the hairpins in every mode", () => {
  for (const mode of ["slow", "fast", "rash"]) for (const from of [2000, 22000, 29000, 46000]) {
    const nav = { path: [], left: 1e5 }, auto = new Auto(nav, { cars: [], asked: 0, long: () => 4, wide: () => 2 }, net), b = new Bike(net);
    b.mode = MODES[mode]; b.place(from); auto.start();
    for (let t = 0; t < 60; t += 1 / 60) {
      nav.path = Array.from({ length: 95 }, (_, i) => { const s = b.s + i * 2, q = way.at(s); return { e: q.e, n: q.n, way, s }; });
      const c = auto.controls(b, 1 / 60); b.step(c, 1 / 120); b.step(c, 1 / 120);
      assert.ok(Math.abs(b.side) < way.half(b.s) + 0.4, `${mode} at ${b.s.toFixed(0)} m`);
    }
    assert.ok(b.s > from + 400);
  }
});
