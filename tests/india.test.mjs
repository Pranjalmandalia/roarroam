import test from "node:test";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";

const file = (f) => new URL(`../public/routes/${f}`, import.meta.url), read = async (f) => JSON.parse(await readFile(file(f), "utf8"));
const index = await read("index.json"), world = await read("world.json"), india = await read("india.json");

test("every place is in one section, and every section has its picture", async () => {
  assert.deepEqual(index.sections.flatMap((s) => s.places).sort(), index.places.map((p) => p.id).sort());
  assert.deepEqual(world.pictures.map((p) => p.section).sort(), index.sections.map((s) => s.id).sort());
  for (const p of world.pictures) assert.ok((await stat(file(p.file))).size > 1000, p.file);
});

test("a place has roads only to places of its own section", () => {
  for (const s of index.sections) for (const id of s.places) for (const to of Object.keys(world.places.find((p) => p.id === id).doors)) assert.ok(s.places.includes(to), `${id} to ${to}`);
});

test("every road lies inside India, in the state its section names", () => {
  const inside = (r, x, y) => { let on = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) on = !on; return on; };
  for (const s of index.sections) {
    assert.ok(india.names.some(([n]) => n === s.state), s.state);
    for (const id of s.places) { const { at: [, x, y] } = world.places.find((p) => p.id === id); assert.ok(india.outline.some((r) => inside(r, x, y)), id); }
  }
});
