import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../public/audio/engine-worklet.js";

const RATE = 48000;
function run(state, seconds) {
  const e = new Engine(RATE), l = new Float32Array(RATE * seconds), r = new Float32Array(l.length);
  e.rpm = state.rpm; e.render(l, r, { speed: 0, gravel: 0, on: 1, near: 1, throttle: 0, ...state });
  return { e, l, r };
}
/** Strength of one frequency in the last second. */
function tone(x, hz) {
  let a = 0, b = 0;
  for (let i = x.length - RATE; i < x.length; i++) { a += x[i] * Math.cos(2 * Math.PI * hz * i / RATE); b += x[i] * Math.sin(2 * Math.PI * hz * i / RATE); }
  return Math.hypot(a, b) / RATE;
}
const level = (x) => Math.sqrt(x.slice(-RATE).reduce((s, v) => s + v * v, 0) / RATE);

test("fires 50 times a second at 6,000 rpm, and half of rpm/60 at other speeds", () => {
  for (const rpm of [1300, 3000, 6000, 9000]) {
    const { e } = run({ rpm, throttle: 0.6 }, 10), want = rpm / 120;
    assert.ok(Math.abs(e.fires / 10 - want) < want * 0.02 + 0.1, `${rpm} rpm: ${e.fires / 10} a second, expected ${want}`);
  }
});

test("the sound itself repeats at the firing rate", () => {
  const { l } = run({ rpm: 6000, throttle: 1 }, 3);
  assert.ok(tone(l, 50) > 8 * tone(l, 63), "50 Hz should stand clear of what lies between the harmonics");
  assert.ok(tone(l, 100) > 8 * tone(l, 113));
});

test("never clips or breaks, and grows with throttle", () => {
  for (const s of [{ rpm: 1300 }, { rpm: 9600, throttle: 1, speed: 40, gravel: 1 }, { rpm: 6000, throttle: 0, speed: 25 }]) {
    const { l, r } = run(s, 3);
    let top = 0;
    for (const x of [l, r]) for (const v of x) { assert.ok(Number.isFinite(v)); top = Math.max(top, Math.abs(v)); }
    assert.ok(top < 1, `peak ${top}`);
  }
  assert.ok(level(run({ rpm: 5000, throttle: 1 }, 3).l) > 1.3 * level(run({ rpm: 5000, throttle: 0.1 }, 3).l));
  assert.ok(level(run({ rpm: 1300 }, 3).l) > 0.01, "idle can be heard");
});

test("idle is uneven, steady revs are not", () => {
  const spread = (rpm) => {
    const e = new Engine(RATE), one = new Float32Array(16), at = [];
    let seen = 0;
    e.rpm = rpm;
    for (let i = 0; i < RATE * 6 / 16; i++) { e.render(one, one, { rpm, throttle: 0.1, speed: 0, gravel: 0, on: 1, near: 1 }); if (e.fires > seen) { seen = e.fires; at.push(i * 16 / RATE); } }
    const gaps = at.slice(1).map((v, i) => v - at[i]), mean = gaps.reduce((a, b) => a + b) / gaps.length;
    return Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length) / mean;
  };
  assert.ok(spread(1300) > 0.015 && spread(1300) < 0.08, `idle ${spread(1300)}`);
  assert.ok(spread(6000) < 0.02, `6,000 rpm ${spread(6000)}`);
});

test("twins, triples and the six fire once for every cylinder, without clipping", () => {
  for (const [fires, cc, rpm] of [[[140, 410], 1200, 4000], [[140, 380, 620], 2458, 5000], [[20, 140, 260, 380, 500, 620], 1833, 4000]]) {
    const { e, l } = run({ rpm, throttle: 1, fires, cc }, 5), want = (rpm / 120) * fires.length;
    assert.ok(Math.abs(e.fires / 5 - want) < want * 0.03, `${fires.length} cylinders: ${e.fires / 5} a second, expected ${want}`);
    assert.ok(l.every((v) => Math.abs(v) < 1) && level(l) > 0.02);
  }
});
