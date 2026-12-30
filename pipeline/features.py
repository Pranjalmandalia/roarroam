"""Buildings and rivers near the road, from OpenStreetMap."""
import json
import numpy as np
from scipy.spatial import cKDTree
from common import OUT, R, load_osm, open_runs, to_local
from streets import in_bed, in_town

NEAR_RIVER = 800


class Ground:
    """Heights from the finished terrain tiles."""
    def __init__(self):
        i = json.loads((OUT / "terrain/index.json").read_text())
        self.t = i["tile_m"]
        self.z = {(k["east"], k["north"]): k["base_m"] + i["scale_m"] * np.fromfile(
            OUT / "terrain" / k["file"], "<u2").reshape(k["size"], k["size"]) for k in i["tiles"]}

    def at(self, e, n):
        a, b = e // self.t * self.t, n // self.t * self.t
        z = self.z.get((a, b))
        if z is None:
            return None
        c = self.t / (len(z) - 1)
        return float(z[round((n - b) / c), round((e - a) / c)])


def facing(c, a, size, road):
    """The way a building looks: out of the wall towards the road."""
    ax = [np.array([np.cos(a), np.sin(a)]), np.array([-np.sin(a), np.cos(a)])]
    k = int(np.argmax([abs((road - c) @ ax[i]) / size[i] for i in (0, 1)]))
    v = ax[k] * np.sign((road - c) @ ax[k] or 1)
    return round(float(np.arctan2(v[0], v[1])), 3)


def trim(c, a, size, roads):
    """Pull a box in where its corner, which the real outline may not have, would stand on a road. roads: east, north, half width."""
    turn = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]])
    q, half, lo, hi = (roads[:, :2] - c) @ turn, roads[:, 2] + 0.8, -size / 2, size / 2
    for _ in range(400):
        gap = np.maximum(0, np.maximum(lo - q, q - hi))
        over = half - np.hypot(*gap.T)
        i = int(over.argmax())
        if over[i] < 0.02:
            break
        k = max((0, 1), key=lambda k: abs(q[i, k]) / size[k])          # move the side the road is on
        if q[i, k] > 0:
            hi[k] -= 0.25
        else:
            lo[k] += 0.25
    return c + turn @ ((lo + hi) / 2), hi - lo


def main():
    route = json.loads((OUT / "route.json").read_text())
    lanes = json.loads((OUT / "streets.json").read_text())
    pts = np.vstack([p for p, _ in open_runs(route)] + [q for s in lanes["streets"] if s["kind"] == "highway" for q, _ in open_runs(s)])
    tree = cKDTree(pts[::5, :2])
    km, wide = np.arange(len(route["points"])) * route["step_m"] / 1000, np.zeros(len(route["points"]))
    for s in route["styles"]:
        wide[km >= s["from_km"]] = s["width_m"] / 2
    roads = np.vstack([np.column_stack([np.array(route["points"])[:, :2], wide])] +
                      [np.column_stack([np.array(s["points"])[:, :2], np.full(len(s["points"]), s["width_m"] / 2)]) for s in lanes["streets"]])
    nodes, ways = load_osm()
    ids = list(nodes)
    xy = dict(zip(ids, to_local([nodes[i]["lat"] for i in ids], [nodes[i]["lon"] for i in ids])))

    ground = Ground()
    buildings, rivers = [], []
    for w in ways.values():
        t = w.get("tags", {})
        g = np.array([xy[n] for n in w["nodes"] if n in xy])
        if "building" in t and len(g) >= 4:
            c = g[:-1].mean(0)
            d = tree.query(g)[0].min()
            if 5.5 < d < R.NEAR_BUILDING and not in_town(c)[0]:     # town.py builds the town itself
                # Smallest box around the footprint, turned to match it.
                best = None
                for e in np.diff(g, axis=0):
                    a = np.arctan2(e[1], e[0])
                    q = (g - c) @ np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]])
                    size = np.ptp(q, axis=0)
                    if best is None or size.prod() < best[0]:
                        best = (size.prod(), a, size)
                _, a, size = best
                close = roads[np.hypot(*(roads[:, :2] - c).T) < size.max() + 12]
                if len(close):
                    c, size = trim(c, a, size, close)
                feet = [ground.at(*q) for q in g[:-1]]
                if 2.5 < size.min() and size.max() < 90 and None not in feet:
                    levels = "1" if t.get("amenity") == "toilets" else t.get("building:levels", "")
                    buildings.append([round(float(c[0]), 1), round(float(c[1]), 1), round(float(size[0]), 1),
                                      round(float(size[1]), 1), round(float(a), 3),
                                      int(levels) if levels.isdigit() else 0,
                                      round(min(feet), 1), round(max(feet), 1), facing(c, a, size, pts[tree.query(c)[1] * 5, :2])])
        elif t.get("waterway") in ("river", "stream") and len(g) > 1:
            if t.get("name") not in (R.HIGHWAY or {}).get("rivers", ()) and tree.query(g)[0].min() < NEAR_RIVER:      # highway.py lays those out
                s = np.r_[0, np.cumsum(np.hypot(*np.diff(g, axis=0).T))]
                u = np.arange(0, s[-1] + 8, 8).clip(max=s[-1])
                p = np.column_stack([np.interp(u, s, g[:, k]) for k in (0, 1)])
                h = [ground.at(*q) for q in p]
                if t.get("name") in R.RIVERS:                          # streets.py draws these inside the town
                    h = [None if inside else v for v, inside in zip(h, in_bed(p))]
                keep = [i for i, v in enumerate(h) if v is not None]
                if len(keep) < 3:
                    continue
                p, h = p[keep], np.array([h[i] for i in keep])
                rivers.append({"width": 14 if t["waterway"] == "river" else 2.5, "name": t.get("name"),
                               "points": [[round(float(a), 1), round(float(b), 1), round(float(c), 1)] for (a, b), c in zip(p, h)]})
    (OUT / "features.json").write_text(json.dumps(
        {"source": "OpenStreetMap. Building heights (levels 0) and river widths are generated.",
         "building_fields": ["east", "north", "length", "depth", "angle", "levels", "lowest_ground", "highest_ground", "yaw"],
         "buildings": buildings, "rivers": rivers}, ensure_ascii=False, separators=(",", ":")))
    print(len(buildings), "buildings,", len(rivers), "rivers and streams")


if __name__ == "__main__":
    main()
