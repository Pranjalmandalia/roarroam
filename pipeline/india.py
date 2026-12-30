"""India for the map of the world: its outline, the lines between its states and their names, in the metres of world.json.

From Natural Earth (public domain). The outline is India's own official view of its borders. A line inside it is drawn only where two Indian
states meet, so nothing else is ever shown as a border.
"""
import json
import urllib.request
from collections import defaultdict
import numpy as np
from rasterio.warp import transform
from common import CACHE
from joins import ROUTES, WORLD

URL = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/"
COARSE = 2200                     # metres a line may be off


def features(name):
    path = CACHE / "india" / f"{name}.geojson"
    if not path.exists():
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(urllib.request.urlopen(URL + path.name, timeout=120).read())
    return json.loads(path.read_text())["features"]


def rings(f):
    g = f["geometry"]
    return [r for p in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]) for r in p]


def project(points):
    lon, lat = np.array(points, float)[:, :2].T
    return np.column_stack(transform("EPSG:4326", WORLD, lon, lat))


def simple(p, off=COARSE):
    """Fewer points, none of the dropped ones further off the line than this (Douglas-Peucker)."""
    keep, jobs = {0, len(p) - 1}, [(0, len(p) - 1)]
    while jobs:
        a, b = jobs.pop()
        if b - a < 2:
            continue
        q, d = p[a + 1:b] - p[a], p[b] - p[a]
        t = np.clip((q * d).sum(1) / max((d * d).sum(), 1e-9), 0, 1)
        far = np.hypot(*(q - t[:, None] * d).T)
        k = int(far.argmax())
        if far[k] > off:
            keep.add(a + 1 + k)
            jobs += [(a, a + 1 + k), (a + 1 + k, b)]
    return p[sorted(keep)]


def chains(edges):
    """Join single edges into lines that end where three meet."""
    at = defaultdict(set)
    for a, b in edges:
        at[a].add(b)
        at[b].add(a)
    left, out = {frozenset(e) for e in edges}, []
    for start in sorted(at, key=lambda n: len(at[n]) == 2):              # real ends first, closed loops last
        for n in list(at[start]):
            line = [start]
            while frozenset((line[-1], n)) in left:
                left.remove(frozenset((line[-1], n)))
                line.append(n)
                on = at[n] - {line[-2]}
                if len(on) != 1:
                    break
                n = next(iter(on))
            if len(line) > 1:
                out.append(line)
    return out


def area(p): return abs((p[:-1, 0] * p[1:, 1] - p[1:, 0] * p[:-1, 1]).sum()) / 2


def middle(p):
    k = p[:-1, 0] * p[1:, 1] - p[1:, 0] * p[:-1, 1]
    return ((p[:-1] + p[1:]) * k[:, None]).sum(0) / (3 * k.sum())


def main():
    country = next(f for f in features("ne_10m_admin_0_countries_ind") if f["properties"]["ADMIN"] == "India")
    states = [f for f in features("ne_10m_admin_1_states_provinces") if f["properties"]["admin"] == "India"]
    outline = []
    for r in rings(country):
        p = project(r)
        half = len(p) // 2                                                  # a ring has no ends of its own
        outline.append(np.vstack([simple(p[:half + 1], min(COARSE, area(p) ** .5 / 8)), simple(p[half:], min(COARSE, area(p) ** .5 / 8))[1:]]))
    owners = defaultdict(set)
    for f in states:
        for r in rings(f):
            q = [tuple(np.round(x[:2], 6)) for x in r]
            for e in zip(q, q[1:]):
                if e[0] != e[1]:
                    owners[frozenset(e)].add(f["properties"]["name"])
    lines = [simple(project(c)) for c in chains([tuple(e) for e, who in owners.items() if len(who) > 1])]
    names = []
    for f in states:
        big = max((project(r) for r in rings(f)), key=area)
        x, y = middle(big)
        names.append((area(big), [f["properties"]["name"], round(float(x)), round(float(y))]))
    flat = lambda ps: [np.round(p).astype(int).ravel().tolist() for p in ps]
    path = ROUTES / "india.json"
    path.write_text(json.dumps({"outline": flat(outline), "lines": flat(lines), "names": [n for _, n in sorted(names, key=lambda x: -x[0])]}, ensure_ascii=False, separators=(",", ":")))
    print("india", len(outline), "rings,", len(lines), "lines between states,", path.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
