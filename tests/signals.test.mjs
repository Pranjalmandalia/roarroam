import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { bundle } from "./track.mjs";

const { Signals } = await bundle([fileURLToPath(new URL("../src/bike/signals.ts", import.meta.url))]);
const bike = (more = {}) => ({ heading: 0, lean: 0, speed: 8, swinging: 0, ...more }), run = (s, b, nav, seconds) => { for (let t = 0; t < seconds; t += 1 / 60) s.update(b, nav, 1 / 60); };

test("an indicator flashes on its own side until the switch is pressed again", () => {
  const s = new Signals(), b = bike(), seen = new Set(); s.press(-1, b);
  for (let i = 0; i < 90; i++) { s.update(b, {}, 1 / 60); seen.add(s.lit); }
  assert.deepEqual([...seen].sort(), [-1, 0]);
  s.press(-1, b); run(s, b, {}, 1); assert.equal(s.side, 0);
});

test("it goes out by itself after the turn, but not half way through", () => {
  const s = new Signals(), b = bike(); s.press(1, b); run(s, b, {}, 0.5);
  Object.assign(b, { heading: 1, lean: 0.3 }); run(s, b, {}, 2); assert.equal(s.side, 1);
  b.lean = 0; run(s, b, {}, 1); assert.equal(s.side, 0);
});

test("on the way to a destination it comes on before a turn, not for a gentle bend or a far one", () => {
  const side = (turn) => { const s = new Signals(); run(s, bike(), { turn }, 0.5); return s.side; };
  assert.equal(side({ angle: -1.4, far: 20 }), -1); assert.equal(side({ angle: 1.4, far: 20 }), 1);
  assert.equal(side({ angle: 0.3, far: 20 }), 0); assert.equal(side({ angle: 1.4, far: 200 }), 0);
  const s = new Signals(); run(s, bike({ swinging: 1 }), {}, 0.2); assert.equal(s.side, 1);
});
