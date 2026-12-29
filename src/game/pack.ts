import { Folder, type BazaarFile, type Features, type FunFile, type GroundFile, type Index, type Join, type JoinsFile, type Region, type RouteFile, type Sign, type StreetsFile, type TownFile, type ViewFile } from "../data";

/** Everything that makes one route: the engine itself knows no place names. Add a folder under public/routes to add a route. */
export interface Pack {
  region: Region; route: RouteFile; signs: Sign[]; features: Features; credits: string; bazaar: BazaarFile; fun: FunFile; lanes: StreetsFile; town: TownFile; ground: GroundFile; views: ViewFile; joins: Join[]; files: Folder;
}

/** Reads one place. Neighbours' roads count as its last streets, as far as those neighbours are part of the game. */
export async function loadPack(id: string, { places }: Index): Promise<Pack> {
  const files = new Folder(id), json = <T>(file: string) => files.json<T>(file);
  const [region, route, signs, features, credits, bazaar, fun, lanes, town, ground, views, all] = await Promise.all([
    json<Region>("region.json"), json<RouteFile>("route.json"), json<{ signs: Sign[] }>("signs.json"), json<Features>("features.json"),
    json<{ credits: { short: string }[] }>("attribution.json"), json<BazaarFile>("bazaar.json"), json<FunFile>("fun.json"),
    json<StreetsFile>("streets.json"), json<TownFile>("town.json"), json<GroundFile>("ground.json"), json<ViewFile>("views.json"), json<JoinsFile>("joins.json")]);
  const joins = all.joins.filter((j) => places.some((p) => p.id === j.to));
  lanes.streets.push(...joins.map((j) => j.road));
  return { region, route, signs: signs.signs, features, credits: credits.credits.map((c) => c.short).join(" · "), bazaar, fun, lanes, town, ground, views, joins, files };
}
