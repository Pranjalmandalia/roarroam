import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));

/** The real bike, auto rider and roads, bundled for tests. bike: another copy of physics.ts to compare with. */
export async function load(bike = root + "src/bike/physics.ts") {
  const id = "virtual:track", code = ["src/world/route.ts", "src/nav/auto.ts", "src/bike/modes.ts", "src/bike/specs.ts"].map((f) => `export * from ${JSON.stringify(root + f)};`).join("") + `export * from ${JSON.stringify(bike)};`;
  const out = await build({ root, configFile: false, publicDir: false, logLevel: "error", plugins: [{ name: "track", resolveId: (x) => (x === id ? "\0" + id : null), load: (x) => (x === "\0" + id ? code : null) }],
    build: { write: false, minify: false, ssr: true, rollupOptions: { input: id } } });
  const chunk = [out].flat()[0].output.find((o) => o.type === "chunk");
  return import("data:text/javascript," + encodeURIComponent(chunk.code));
}

/** The Rohtang road as recorded in the game's own data. */
export async function rohtang() {
  const dir = root + "public/routes/", [pack] = JSON.parse(await readFile(dir + "index.json", "utf8"));
  const file = (await readdir(dir + pack)).find((f) => f === "route.json");
  return JSON.parse(await readFile(`${dir}${pack}/${file}`, "utf8"));
}

/** One road as the whole network. */
export function network(way) {
  const footing = (e, n, near, reach) => { const { s, side } = way.track(e, n, near, reach); return { way, s, side, inside: way.half(s) + 0.45 - Math.abs(side) }; };
  return { main: way, ways: [way], around: (e, n, h, on, s) => [footing(e, n, s, 4)], pace: () => ({ cruise: 12, traffic: 9 }) };
}

/** A straight, level road. */
export const flat = (length = 3000) => ({ name: "flat", step_m: 2, length_m: length, points: Array.from({ length: length / 2 + 1 }, (_, i) => [0, i * 2, 100]), segments: [], places: [], walls: [], barriers: [], styles: [{ from_km: 0, name: "", width_m: 40, lines: true, edge: "none" }] });
