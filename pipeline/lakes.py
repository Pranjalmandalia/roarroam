"""Reservoirs and lakes: where the height data is perfectly level and OpenStreetMap has water."""
import json
import numpy as np
from scipy.ndimage import binary_dilation, binary_propagation, label, maximum_filter, minimum_filter
from common import OUT, R, Dem, load_osm, to_local, to_lonlat

CELL, SMALLEST = 30, 10          # metres; hectares
LIFT = 1.5                       # metres the water stands above the height data, so that no rough ground shows through


def find():
    """[(water level, mask)] on a grid over all the land in sight, with its west and south edge."""
    w, s = R.NEAR["west"] - 6000, R.NEAR["south"] - 6000
    x, y = np.arange(w, R.NEAR["east"] + 6000, CELL), np.arange(s, R.NEAR["north"] + 6000, CELL)
    z = Dem().at(*to_lonlat(*np.meshgrid(x + CELL / 2, y + CELL / 2)), order=1).reshape(len(y), len(x))
    nodes, ways = load_osm()
    ids = sorted({i for v in ways.values() if v.get("tags", {}).get("natural") == "water" or v.get("tags", {}).get("waterway") == "river" for i in v["nodes"] if i in nodes})
    wet = np.zeros(z.shape, bool)
    if ids:
        i, j = ((to_local([nodes[k]["lat"] for k in ids], [nodes[k]["lon"] for k in ids]) - (w, s)) // CELL).astype(int).T
        ok = (i >= 0) & (j >= 0) & (i < len(x)) & (j < len(y))
        wet[j[ok], i[ok]] = True
    parts, _ = label(maximum_filter(z, 3) - minimum_filter(z, 3) < .02)
    sizes, out = np.bincount(parts.ravel()), []
    for k in sorted(set(parts[wet]) - {0}, key=lambda k: -sizes[k]):
        if sizes[k] * CELL ** 2 >= SMALLEST * 1e4 and not any(m[parts == k].any() for _, m in out):       # the arms of a lake belong to it
            still = float(np.median(z[parts == k]))
            # The water spreads to where the shore rises above it, but never down the far side of a dam. Its own pictures differ by a metre or so.
            held = z > still - 3
            shore = binary_dilation(binary_propagation(parts == k, mask=held & (z < still + LIFT)), np.ones((3, 3))) & (minimum_filter(z, 3) > still - 3)
            out.append((round(still + LIFT, 2), shore))
    return out, w, s


def main():
    lakes, w, s = find()
    data = {f: json.loads((OUT / f"{f}.json").read_text()) for f in ("features", "streets", "town", "bazaar", "ground", "route")}

    def drowned(e, n, h):
        i, j = int((e - w) // CELL), int((n - s) // CELL)
        return any(m[j, i] and h < level for level, m in lakes if 0 <= j < m.shape[0] and 0 <= i < m.shape[1])

    for name in ("features", "streets"):                         # rivers end where they run into the lake
        rivers = []
        for r in data[name]["rivers"]:
            dry = np.array([not drowned(*p) for p in r["points"]])
            cut = np.flatnonzero(np.diff(dry.astype(int))) + 1
            rivers += [{**r, "points": r["points"][a:b]} for a, b in zip(np.r_[0, cut], np.r_[cut, len(dry)]) if dry[a] and b - a > 4]
        data[name]["rivers"] = rivers
    had = len(data["features"]["buildings"]) + len(data["town"]["houses"])
    data["features"]["buildings"] = [b for b in data["features"]["buildings"] if not drowned(b[0], b[1], b[6])]
    data["town"]["houses"] = [h for h in data["town"]["houses"] if not drowned(h["e"], h["n"], h["floor"])]
    roads = [p for st in (data["route"], *data["streets"]["streets"]) for p in st["points"]]
    assert not any(drowned(*p) for p in roads), "a road is under water"

    out = []
    for level, m in lakes:
        edge = np.diff(np.pad(m, ((0, 0), (1, 1))).astype(int), axis=1)
        out.append(dict(level=level, rows=[[int(s + j * CELL), int(w + a * CELL), int(w + b * CELL)] for j in range(len(m)) for a, b in zip(np.flatnonzero(edge[j] == 1), np.flatnonzero(edge[j] == -1))]))
    data["features"].update(lakes=out, lake_rows="south edge, west end, east end", lake_cell=CELL)

    c = data["ground"]["cover"]                                  # nothing grows in the water
    cover = np.fromfile(OUT / "cover.bin", "u1").reshape(c["height"], c["width"])
    i, j = ((c["west"] + (np.arange(c["width"]) + .5) * c["cell"] - w) // CELL).astype(int), ((c["north"] - (np.arange(c["height"]) + .5) * c["cell"] - s) // CELL).astype(int)
    for _, m in lakes:
        cover[m[np.ix_(j, i)]] = 80
    cover.tofile(OUT / "cover.bin")
    for name in ("features", "streets", "town"):
        (OUT / f"{name}.json").write_text(json.dumps(data[name], ensure_ascii=False, separators=(",", ":")))
    print(f"{R.ID}: lakes at", [f"{level} m, {m.sum() * CELL ** 2 / 1e4:.0f} ha" for level, m in lakes], "| houses given up:", had - len(data["features"]["buildings"]) - len(data["town"]["houses"]))


if __name__ == "__main__":
    main()
