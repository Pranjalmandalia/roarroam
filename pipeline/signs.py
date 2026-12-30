"""Signs for riders leaving town, on the main road and the highway. Every entry says where it came from."""
import json
import numpy as np
from common import OUT, R, hairpins, tarmac


def along(p, step, places, speeds, tunnels=(), **where):
    """All signs of one road. No bend or place signs stand inside its tunnels."""
    signs = []

    def add(kind, at, source, **kw):
        if any(t["from_m"] < at < t["to_m"] for t in tunnels):
            return
        signs.append({**where, "type": kind, "at_m": round(float(max(0, at)), 1), "side": "left",
                      "source": source, **kw})

    d = np.gradient(p[:, :2], axis=0)
    turn = np.degrees(np.gradient(np.unwrap(np.arctan2(d[:, 1], d[:, 0]))))
    pins = hairpins(p)
    for s, a in pins:
        add("hairpin_left" if a > 0 else "hairpin_right", s - 90, "calculated", feature_at_m=round(s, 1))

    bends, i = [], 0
    tight = np.abs(np.radians(turn)) / step > 1 / 60          # radius under 60 m
    while i < len(p):
        j = i
        while j < len(p) and tight[j] and np.sign(turn[j]) == np.sign(turn[i]):
            j += 1
        total = turn[i:j].sum()
        mid = (i + j) / 2 * step
        if abs(total) >= 40 and all(abs(mid - s) > 60 for s, _ in pins):
            bends.append((mid, total))
        i = max(j, i + 1)
    group = []
    for b in bends + [(1e9, 0)]:
        if group and b[0] - group[-1][0] > 90:
            if len(group) >= 3:
                add("series_of_bends", group[0][0] - 70, "calculated", count=len(group))
            else:
                for s, a in group:
                    add("bend_left" if a > 0 else "bend_right", s - 70, "calculated")
            group = []
        group.append(b)

    n = int(100 / step)
    grade = (p[n:, 2] - p[:-n, 2]) / (n * step)               # mean over 100 m
    i = 0
    while i < len(grade):
        j = i
        while j < len(grade) and abs(grade[j]) >= 0.08 and np.sign(grade[j]) == np.sign(grade[i]):
            j += 1
        if j - i >= n:
            add("steep_ascent" if grade[i] > 0 else "steep_descent", i * step - 50, "calculated",
                percent=round(float(np.abs(grade[i:j]).max()) * 100))
        i = max(j, i + 1)

    pl = places
    for a, b in zip(pl, pl[1:] + [None]):
        add("place_name", a["at_m"], "osm", name=a["name"], name_hi=a["name_hi"], **{k: a[k] for k in ("osm_node", "osm_way") if k in a})
        if b:
            add("distance", a["at_m"] + 150, "calculated", name=b["name"], name_hi=b["name_hi"],
                name_source="osm", km=round((b["at_m"] - a["at_m"] - 150) / 1000))
    for km in range(1, int((len(p) - 1) * step // 1000) + 1):
        add("km_stone", km * 1000, "calculated", km=km)
    last = None
    for g in speeds:
        if g.get("maxspeed") and g["maxspeed"] != last:
            add("speed_limit", max(0, g["from_m"] - (45 if tunnels else 0)), "osm", kmh=g["maxspeed"], osm_way=g["osm_way"])
        last = g.get("maxspeed")

    return sorted(signs, key=lambda s: s["at_m"])


def main():
    route, lanes = (json.loads((OUT / f).read_text()) for f in ("route.json", "streets.json"))
    signs = along(np.array(route["points"]), route["step_m"], route["places"], route["segments"], route.get("tunnels", []))
    for k, s in enumerate(lanes["streets"]):
        if s["kind"] == "highway":
            signs += along(np.array(s["points"]), s["step_m"], s["places"], s.get("limits", s["tunnels"]), s["tunnels"], street=k)
    signs = [s for s in signs if s["at_m"] < tarmac(route) or "street" in s or s["type"] == "place_name"]           # nobody signs a track
    (OUT / "signs.json").write_text(json.dumps(
        {"direction": f"Leaving {R.LEAVING}", "signs": signs}, ensure_ascii=False, indent=1))
    (OUT / "attribution.json").write_text(json.dumps({"credits": [
        {"data": "Roads, places, buildings and rivers", "short": "© OpenStreetMap contributors",
         "text": "© OpenStreetMap contributors",
         "licence": "ODbL 1.0", "url": "https://www.openstreetmap.org/copyright"},
        {"data": "Elevation, modified: smoothed along the road, with cut and fill and added fine relief",
         "short": "Elevation: Copernicus WorldDEM-30 © DLR, Airbus",
         "text": "Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and "
                 "Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; "
                 "all rights reserved",
         "url": "https://registry.opendata.aws/copernicus-dem/"},
        {"data": "Ground colour, median of cloud-free scenes",
         "short": "Contains modified Copernicus Sentinel data 2021-2026",
         "text": "Contains modified Copernicus Sentinel data 2021-2026",
         "url": "https://registry.opendata.aws/sentinel-2-l2a-cogs/"},
        {"data": "Land cover, used to place trees, bushes and rocks", "short": "© ESA WorldCover 2021",
         "text": "© ESA WorldCover project / Contains modified Copernicus Sentinel data (2021) processed by "
                 "ESA WorldCover consortium", "licence": "CC BY 4.0", "url": "https://esa-worldcover.org/"},
        {"data": "Rock and loose stone surfaces: marble_cliff_02, rock_ground_02", "short": "Textures: Poly Haven (CC0)",
         "text": "marble_cliff_02 and rock_ground_02 by Poly Haven", "licence": "CC0", "url": "https://polyhaven.com/license"}]}, ensure_ascii=False, indent=1))
    kinds = {}
    for s in signs:
        kinds[s["type"]] = kinds.get(s["type"], 0) + 1
    print(len(signs), "signs", kinds)


if __name__ == "__main__":
    main()
