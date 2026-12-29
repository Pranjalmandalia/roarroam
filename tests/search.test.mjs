import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { data, places } from "./track.mjs";

const read = async (f) => JSON.parse(await readFile(new URL(`../public/routes/${f}.json`, import.meta.url), "utf8")), world = await read("world"), names = await read("names");

test("the map of the world names every village on every road", async () => {
  for (const id of places) {
    const { streets } = await data("streets", id), known = new Set(world.places.find((p) => p.id === id).sights.map((s) => s.name));
    for (const road of [await data("route", id), ...streets]) for (const p of (road.places ?? []).slice(0, road.through ? -1 : undefined)) assert.ok(known.has(p.name), `${p.name} in ${id}`);
  }
});

test("the search knows the food stops of every place", async () => {
  for (const id of places) assert.equal(names[id].food.length, (await data("fun", id)).stops.length, id);
});
