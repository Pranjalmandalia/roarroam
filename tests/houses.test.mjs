import test from "node:test";
import assert from "node:assert/strict";
import { data, loadHouses, places } from "./track.mjs";

const { house, Kit, roadside, squeeze, Route } = await loadHouses();
const plain = (s) => new Route({ ...s, name: s.name ?? "", segments: [], places: [], styles: [{ from_km: 0, name: "", width_m: s.width_m }] });
/** The corners and faces of one house, placed on the map. */
const shape = (h) => { const kit = new Kit(); house(h, 0, 0, kit); return Object.values(kit).map((part) => part.mesh().geometry); };

for (const place of places) {
const [town, features, bazaar, streets, main] = await Promise.all(["town", "features", "bazaar", "streets", "route"].map((f) => data(f, place)));
const all = squeeze([...town.houses, ...roadside(features, bazaar.shops)], [new Route(main), ...streets.streets.map(plain)]);

test(`${place}: every building has a whole, finite shape that stays close to its footprint`, () => {
  for (const h of all) for (const g of shape(h)) {
    const p = g.attributes.position.array, q = g.attributes.normal.array, reach = Math.hypot(h.width, h.depth) / 2 + 2.7;
    assert.ok(p.every(Number.isFinite) && q.every(Number.isFinite), `broken shape at ${h.e}, ${h.n}`);
    for (let i = 0; i < p.length; i += 3) assert.ok(Math.hypot(p[i], p[i + 2]) < reach && p[i + 1] > Math.min(h.low, h.floor) - 1 && p[i + 1] < h.floor + h.levels * 3 + 16, `stray corner at ${h.e}, ${h.n}`);
  }
});

test(`${place}: balconies and jutting floors leave the road clear for a rider`, () => {
  const cells = new Map(), key = (e, n) => `${Math.floor(e / 8)},${Math.floor(n / 8)}`;
  const half = (km) => main.styles.filter((s) => s.from_km <= km).at(-1).width_m / 2;
  const roads = [{ points: main.points, half: (i) => half((i * main.step_m) / 1000) }, ...streets.streets.map((s) => ({ points: s.points, half: () => s.width_m / 2 }))];
  for (const r of roads) r.points.forEach(([e, n, h], i) => { const k = key(e, n); cells.set(k, [...(cells.get(k) ?? []), [e, n, h, r.half(i)]]); });
  const bad = new Map();
  for (const h of all) {
    if (![-2, -1, 0, 1, 2].some((i) => [-2, -1, 0, 1, 2].some((j) => cells.has(key(h.e + i * 8, h.n + j * 8))))) continue;
    for (const g of shape(h)) {
      const p = g.attributes.position.array, ids = g.index.array;
      for (let t = 0; t < ids.length; t += 3) for (let k = 0; k < 3; k++) {
        const a = ids[t + k] * 3, b = ids[t + ((k + 1) % 3)] * 3, n = Math.ceil(Math.hypot(p[b] - p[a], p[b + 2] - p[a + 2]) / 0.8) || 1;
        for (let i = 0; i < n; i++) {
          const f = i / n, e = h.e + p[a] + (p[b] - p[a]) * f, north = h.n - p[a + 2] - (p[b + 2] - p[a + 2]) * f, up = p[a + 1] + (p[b + 1] - p[a + 1]) * f;
          for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (const [re, rn, rh, w] of cells.get(key(e + u * 8, north + v * 8)) ?? []) {
            const over = w - Math.hypot(re - e, rn - north);
            if (over > 0.15 && up > rh + 0.1 && up < rh + 2.4) bad.set(h, Math.max(over, bad.get(h) ?? 0));
          }
        }
      }
    }
  }
  assert.deepEqual([...bad].map(([h, over]) => `${h.e}, ${h.n}: ${over.toFixed(2)} m over the road`), []);
});
}
