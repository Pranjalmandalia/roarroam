import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { bundle, data, places } from "./track.mjs";

const { Crossing } = await bundle([new URL("../src/game/crossing.ts", import.meta.url).pathname]);
const packs = Object.fromEntries(await Promise.all(places.map(async (p) => [p, { ...(await data("joins", p)), route: await data("route", p), streets: (await data("streets", p)).streets }])));
const { trips } = JSON.parse(await readFile(new URL("../public/routes/index.json", import.meta.url), "utf8"));
const point = ([e, n, h]) => ({ e, n, h });

for (const { name, legs } of trips) test(`${name}: every stage knows the next one, both ways`, () => {
  for (let i = 1; i < legs.length; i++) for (const [a, b] of [[legs[i - 1], legs[i]], [legs[i], legs[i - 1]]]) assert.ok(packs[a].joins.some((j) => j.to === b), `${a} to ${b}`);
});

test("a neighbour's road starts at the end of a road, and lies where the neighbour has it", () => {
  for (const [place, { joins, route, streets }] of Object.entries(packs)) for (const j of joins) {
    const lines = (p, s) => [p.points, ...s.map((o) => o.points)], [first] = j.road.points, there = lines(packs[j.to].route, packs[j.to].streets).flat(), over = new Crossing(j);
    const end = Math.min(...lines(route, streets).flatMap((l) => [l[0], l.at(-1)]).map((p) => Math.hypot(p[0] - first[0], p[1] - first[1], p[2] - first[2])));
    assert.ok(end < 0.05, `${place} to ${j.to}: ${end.toFixed(2)} m from the end of a road`);
    for (const p of j.road.points.slice(0, 60)) {
      const q = over.spot(point(p)), far = there.reduce((least, o) => Math.min(least, Math.hypot(o[0] - q.e, o[1] - q.n, o[2] - q.h)), Infinity);
      assert.ok(far < 1.2, `${place} to ${j.to}: ${far.toFixed(2)} m off`);
    }
  }
});

test("going over and coming back ends on the same spot", () => {
  for (const [place, { joins }] of Object.entries(packs)) for (const j of joins) {
    const p = point(j.road.points[15]), q = new Crossing(packs[j.to].joins.find((k) => k.to === place)).spot(new Crossing(j).spot(p));
    assert.ok(Math.hypot(p.e - q.e, p.n - q.n, p.h - q.h) < 0.05, `${place} to ${j.to}`);
  }
});

test("at a join the road goes on, and does not double back", () => {
  for (const [place, { joins, route, streets }] of Object.entries(packs)) for (const j of joins) {
    const [a, , , b] = j.road.points, near = (p) => Math.hypot(p[0] - a[0], p[1] - a[1]) < 0.05;
    const ends = [route.points, ...streets.map((s) => s.points)].flatMap((l) => (near(l[0]) ? [l[3]] : near(l.at(-1)) ? [l.at(-4)] : []));
    const turn = (p) => { const x = Math.atan2(a[0] - p[0], a[1] - p[1]) - Math.atan2(b[0] - a[0], b[1] - a[1]); return Math.abs(Math.atan2(Math.sin(x), Math.cos(x))); };
    assert.ok(Math.min(...ends.map(turn)) < 2.1, `${place} to ${j.to}`);
  }
});
