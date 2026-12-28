import { json, openPack, type BazaarFile, type Features, type FunFile, type GroundFile, type Region, type RouteFile, type Sign, type StreetsFile, type TownFile, type ViewFile } from "../data";

/** Everything that makes one route: the engine itself knows no place names. Add a folder under public/routes to add a route. */
export interface Pack {
  region: Region; route: RouteFile; signs: Sign[]; features: Features; credits: string; bazaar: BazaarFile; fun: FunFile; lanes: StreetsFile; town: TownFile; ground: GroundFile; views: ViewFile;
}

/** Opens the route named in the address (?route=...), or the first one listed. */
export async function loadPack(): Promise<Pack> {
  await openPack(new URLSearchParams(location.search).get("route"));
  const [region, route, signs, features, credits, bazaar, fun, lanes, town, ground, views] = await Promise.all([
    json<Region>("region.json"), json<RouteFile>("route.json"), json<{ signs: Sign[] }>("signs.json"), json<Features>("features.json"),
    json<{ credits: { short: string }[] }>("attribution.json"), json<BazaarFile>("bazaar.json"), json<FunFile>("fun.json"),
    json<StreetsFile>("streets.json"), json<TownFile>("town.json"), json<GroundFile>("ground.json"), json<ViewFile>("views.json")]);
  return { region, route, signs: signs.signs, features, credits: credits.credits.map((c) => c.short).join(" · "), bazaar, fun, lanes, town, ground, views };
}
