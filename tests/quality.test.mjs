import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";

/** The real quality control, with stand-ins for the browser. frame(step) gives the seconds a frame takes at a step. */
async function ride(seconds, frame) {
  Object.assign(globalThis, { document: { hidden: false }, devicePixelRatio: 3, innerWidth: 844, innerHeight: 390, handheld: true, detail: { level: 0 } });
  const code = stripTypeScriptTypes((await readFile(new URL("../src/game/quality.ts", import.meta.url), "utf8")).replace(/^import .*$/gm, "").replace("private readonly changed: () => void", "changed").replace("constructor(changed) {", "constructor(changed) { this.changed = changed;"), { mode: "strip" });
  const { Quality } = await import("data:text/javascript," + encodeURIComponent(code)), q = new Quality(() => {}), steps = [];
  for (let t = 0, i = 0; t < seconds; i++) { const dt = frame(q.step, t, i); q.pace(dt); t += dt; steps.push(q.step); }
  return { end: steps.at(-1), worst: Math.max(...steps), low: steps.filter((s) => s > 0).length / steps.length };
}

test("a fast phone with hitches keeps full detail", async () => assert.equal((await ride(120, (s, t, i) => (i % 40 === 0 ? 0.12 : 1 / 60))).worst, 0));
test("a slow phone settles on less detail", async () => { const r = await ride(60, (s) => [0.045, 0.04, 0.034, 0.026, 0.022, 0.02][s]); assert.equal(r.end, 3); });
test("a phone held at 30 frames a second gets its detail back", async () => { const r = await ride(200, () => 1 / 30); assert.equal(r.end, 0); assert.ok(r.low < 0.1, `${r.low}`); });
test("detail returns when the load passes", async () => assert.equal((await ride(90, (s, t) => (t < 12 ? 0.045 : 1 / 60))).end, 0));
test("a phone near 40 frames a second gets a softer picture, with nothing left out", async () => assert.equal((await ride(60, (s) => [0.026, 0.024, 0.021, 0.018, 0.017, 0.016, 0.015][s])).end, 2));
