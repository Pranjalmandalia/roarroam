import test from "node:test";
import assert from "node:assert/strict";
import { flat, load, network, rohtang } from "./track.mjs";

const { Bike, Route, Auto, MODES, SPECS } = await load(), NONE = { throttle: 0, front: 0, rear: 0, steer: 0 }, STEP = 1 / 120;
const road = network(new Route(flat(12000))), way = new Route(await rohtang()), hill = network(way);
/** Ride with these controls until done, and tell how long it took. */
const until = (b, c, done, most = 120) => { let t = 0; while (!done() && t < most) { b.step({ ...NONE, ...c }, STEP); t += STEP; } return t; };
const start = (id, kmh = 0) => { const b = new Bike(road, id); b.mode = MODES.slow; b.place(100); b.speed = kmh / 3.6; b.gear = kmh > 50 ? 4 : 1; return b; };

const sheet = {};
for (const id of Object.keys(SPECS)) {
  const b = start(id), launch = until(b, { throttle: 1 }, () => b.speed >= 100 / 3.6);
  until(b, { throttle: 1 }, () => false, 90);
  const top = b.speed * 3.6, s = start(id, 100), from = s.n; until(s, { front: 1, rear: 1 }, () => s.speed < 0.05);
  const l = start(id, 50), tip = until(l, { steer: 1, throttle: 0.2 }, () => l.lean > 0.35);
  sheet[id] = { launch, top, stop: s.n - from, tip };
}
if (process.env.SHOW) console.table(Object.fromEntries(Object.entries(sheet).map(([id, r]) => [id, { ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, +v.toFixed(2)])), goal: SPECS[id].facts.top }])));

test("every bike reaches its own top speed", () => {
  for (const [id, { top }] of Object.entries(sheet)) assert.ok(Math.abs(top - SPECS[id].facts.top) < 4, `${id}: ${top.toFixed(0)} km/h`);
});

test("no two bikes ride the same", () => {
  const all = Object.entries(sheet);
  for (const [i, [a, x]] of all.entries()) for (const [b, y] of all.slice(i + 1)) assert.ok(["launch", "top", "stop", "tip"].some((k) => Math.abs(x[k] / y[k] - 1) > 0.015), `${a} and ${b}`);
});

test("more power for the weight means quicker to 100 km/h, and heavy bikes tip in slowly", () => {
  const l = (id) => sheet[id].launch, tip = (id) => sheet[id].tip;
  assert.ok(l("triple-765") < l("triple-660") && l("triple-660") < l("mountain-750") && l("mountain-750") < l("roadster-400") && l("roadster-400") < l("heritage-350") && l("heritage-350") < l("vintage-350"));
  assert.ok(tip("triple-765") < tip("roadster-400") && tip("roadster-400") < tip("muscle-2500") && tip("muscle-2500") < tip("grand-1800"));
});

test("every bike keeps to the hairpins of the Rohtang road by itself, in every mode", () => {
  for (const id of Object.keys(SPECS)) for (const mode of Object.values(MODES)) {
    const nav = { path: [], left: 1e5 }, auto = new Auto(nav, { cars: [], asked: 0, long: () => 4, wide: () => 2 }, hill), b = new Bike(hill, id);
    b.mode = mode; b.place(29000); auto.start();
    for (let t = 0; t < 45; t += 1 / 60) {
      nav.path = Array.from({ length: 95 }, (_, i) => { const s = b.s + i * 2, q = way.at(s); return { e: q.e, n: q.n, way, s }; });
      const c = auto.controls(b, 1 / 60); b.step(c, STEP); b.step(c, STEP);
      assert.ok(Math.abs(b.side) < way.half(b.s) + 0.4, `${id}, ${mode.name}, at ${b.s.toFixed(0)} m`);
    }
    assert.ok(b.s > 29250, `${id}, ${mode.name}: only ${(b.s - 29000).toFixed(0)} m`);
  }
});

/** Seconds until the front stays within 5 mm after being pressed down 5 cm at a standstill. */
const settles = (id) => { const b = start(id); until(b, {}, () => false, 1); const rest = b.front; b.front += 0.05; let last = 0; for (let t = 0; t < 4; t += STEP) { b.step(NONE, STEP); if (Math.abs(b.front - rest) > 0.005) last = t; } return last; };

test("sport bikes settle soon after a bump, tourers and classics float", () => {
  const all = Object.fromEntries(Object.keys(SPECS).map((id) => [id, settles(id)]));
  if (process.env.SHOW) console.table(all);
  assert.equal(new Set(Object.values(SPECS).map((o) => o.springs.damp)).size, Object.keys(SPECS).length);
  assert.ok(all["triple-765"] < all["triple-660"] && all["triple-660"] < all["roadster-400"] && all["roadster-400"] < all["mountain-450"] && all["mountain-450"] < all["grand-1800"]);
});

test("springs move the bike, not its grip: stopping and tipping in stay the same", () => {
  for (const id of Object.keys(SPECS)) {
    const go = () => { const s = start(id, 100), from = s.n; until(s, { front: 1, rear: 1 }, () => s.speed < 0.05); const l = start(id, 50); return [s.n - from, until(l, { steer: 1, throttle: 0.2 }, () => l.lean > 0.35)]; };
    const { springs } = SPECS[id], own = springs.damp, now = go();
    springs.damp = 0.42; const before = go(); springs.damp = own;
    assert.deepEqual(now, before, id);
  }
});

test("rash is the quickest way to ride every bike", () => {
  for (const id of Object.keys(SPECS)) {
    const [slow, fast, rash] = ["slow", "fast", "rash"].map((k) => { const b = start(id); b.mode = MODES[k]; until(b, { throttle: 1 }, () => false, 12); return b.n; });
    assert.ok(rash > fast + 3 && fast > slow + 3, `${id}: ${[slow, fast, rash].map(Math.round)} m in 12 s`);
  }
});
