"""Buildings and rivers near the road, from OpenStreetMap."""
import json
import numpy as np
from scipy.spatial import cKDTree
from common import OUT, load_osm, open_runs, to_local
import highway
from streets import RIVERS, in_bed, in_town

NEAR_BUILDING, NEAR_RIVER = 450, 800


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


def main():
    route = json.loads((OUT / "route.json").read_text())
    lanes = json.loads((OUT / "streets.json").read_text())
    pts = np.vstack([route["points"]] + [q for s in lanes["streets"] if s["kind"] == "highway" for q, _ in open_runs(s)])
    tree = cKDTree(pts[::5, :2])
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
            if 5.5 < d < NEAR_BUILDING and not in_town(c)[0]:     # town.py builds Manali itself
                # Smallest box around the footprint, turned to match it.
                best = None
                for e in np.diff(g, axis=0):
                    a = np.arctan2(e[1], e[0])
                    q = (g - c) @ np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]])
                    size = np.ptp(q, axis=0)
                    if best is None or size.prod() < best[0]:
                        best = (size.prod(), a, size)
                _, a, size = best
                feet = [ground.at(*q) for q in g[:-1]]
                if 2.5 < size.min() and size.max() < 90 and None not in feet:
                    levels = t.get("building:levels", "")
                    buildings.append([round(float(c[0]), 1), round(float(c[1]), 1), round(float(size[0]), 1),
                                      round(float(size[1]), 1), round(float(a), 3),
                                      int(levels) if levels.isdigit() else 0,
                                      round(min(feet), 1), round(max(feet), 1)])
        elif t.get("waterway") in ("river", "stream") and len(g) > 1:
            if t.get("name") not in highway.RIVERS and tree.query(g)[0].min() < NEAR_RIVER:      # highway.py lays those out
                s = np.r_[0, np.cumsum(np.hypot(*np.diff(g, axis=0).T))]
                u = np.arange(0, s[-1] + 8, 8).clip(max=s[-1])
                p = np.column_stack([np.interp(u, s, g[:, k]) for k in (0, 1)])
                h = [ground.at(*q) for q in p]
                if t.get("name") in RIVERS:                          # streets.py draws these two inside Manali
                    h = [None if inside else v for v, inside in zip(h, in_bed(p))]
                keep = [i for i, v in enumerate(h) if v is not None]
                if len(keep) < 3:
                    continue
                p, h = p[keep], np.array([h[i] for i in keep])
                rivers.append({"width": 14 if t["waterway"] == "river" else 2.5, "name": t.get("name"),
                               "points": [[round(float(a), 1), round(float(b), 1), round(float(c), 1)] for (a, b), c in zip(p, h)]})
    (OUT / "features.json").write_text(json.dumps(
        {"source": "OpenStreetMap. Building heights (levels 0) and river widths are generated.",
         "building_fields": ["east", "north", "length", "depth", "angle", "levels", "lowest_ground", "highest_ground"],
         "buildings": buildings, "rivers": rivers}, ensure_ascii=False, separators=(",", ":")))
    print(len(buildings), "buildings,", len(rivers), "rivers and streams")


if __name__ == "__main__":
    main()
