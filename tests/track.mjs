import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));

/** Parts of the game's own code, bundled for tests. */
export async function bundle(files) {
  const id = "virtual:track", code = files.map((f) => `export * from ${JSON.stringify(f)};`).join("");
  const out = await build({ root, configFile: false, publicDir: false, logLevel: "error", plugins: [{ name: "track", resolveId: (x) => (x === id ? "\0" + id : null), load: (x) => (x === "\0" + id ? code : null) }],
    ssr: { noExternal: true }, build: { write: false, minify: false, ssr: true, rollupOptions: { input: id } } });
  const chunk = [out].flat()[0].output.find((o) => o.type === "chunk");
  return import("data:text/javascript," + encodeURIComponent(chunk.code));
}

/** The real bike, auto rider and roads. bike: another copy of physics.ts to compare with. */
export const load = (bike = root + "src/bike/physics.ts") => bundle([...["src/world/route.ts", "src/nav/auto.ts", "src/bike/modes.ts", "src/bike/specs.ts"].map((f) => root + f), bike]);

/** The buildings, as a computer with a mouse draws them. */
export const loadHouses = () => (Object.assign(globalThis, { matchMedia: () => ({ matches: false }), document: { documentElement: { classList: { toggle() {} } } } }), bundle(["src/world/route.ts", "src/world/house.ts", "src/world/town.ts"].map((f) => root + f)));

const dir = root + "public/routes/", read = async (file) => JSON.parse(await readFile(dir + file, "utf8"));
/** The folders of the places to ride. */
export const places = (await read("index.json")).places.map((p) => p.id);
/** One file of a place's map data. */
export const data = (name, place = places[0]) => read(`${place}/${name}.json`);

/** The Rohtang road as recorded there. */
export const rohtang = () => data("route", "manali-rohtang");

/** One road as the whole network. */
export function network(way) {
  const footing = (e, n, near, reach) => { const { s, side } = way.track(e, n, near, reach); return { way, s, side, inside: way.half(s) + 0.45 - Math.abs(side) }; };
  return { main: way, ways: [way], around: (e, n, h, on, s) => [footing(e, n, s, 4)], pace: () => ({ cruise: 12, traffic: 9 }) };
}

/** A straight, level road. */
export const flat = (length = 3000) => ({ name: "flat", step_m: 2, length_m: length, points: Array.from({ length: length / 2 + 1 }, (_, i) => [0, i * 2, 100]), segments: [], places: [], walls: [], barriers: [], styles: [{ from_km: 0, name: "", width_m: 40, lines: true, edge: "none" }] });
