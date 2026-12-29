"""Every street in town a bike can ride, from OpenStreetMap: lines, heights, bridges, tunnels and the rivers.

The map gives the lines, names, bridges and some surfaces. Widths are estimates by street type (marked generated).
"""
import json
from collections import defaultdict
from functools import lru_cache
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree
from joins import taken
from common import Dem, OUT, R, chainage, half_widths, load_osm, open_runs, to_local, to_lonlat

WIDTH = dict(trunk=7.0, trunk_link=6.0, primary=6.5, secondary=6.5, tertiary=5.6, unclassified=4.8, residential=4.2, living_street=3.6, pedestrian=7.0, service=3.6)
RANK = {k: i for i, k in enumerate(WIDTH)}
PROPER = {"trunk", "trunk_link", "primary", "secondary", "tertiary"}
STEP, HEADROOM = 2.0, 5.0
CLEAR = 4.3                                             # metres from any deck down to the river bed, at least
BURROW = 40                                        # shorter tunnels are left open to the sky
GRADE = dict(trunk=.07, trunk_link=.09, primary=.09, secondary=.09, tertiary=.12)                # steepest slope by street type
STIFF = dict(trunk=1500., trunk_link=600., primary=700., secondary=700., tertiary=250.)         # how much the heights are smoothed


def in_boxes(p, boxes):
    p = np.atleast_2d(p)
    return np.any([(p[:, 0] > w) & (p[:, 0] < e) & (p[:, 1] > s) & (p[:, 1] < n) for w, s, e, n in boxes], axis=0)


@lru_cache
def villages():
    """Squares round the villages a road stage passes."""
    route = OUT / "route.json"
    return [(e - 300, n - 300, e + 300, n + 300) for e, n in json.loads(route.read_text()).get("villages", [])]


def in_town(p):
    return in_boxes(p, [*R.TOWN, *villages()])


def in_reach(p, kind):
    """All streets of the town, and the proper roads between the villages round it."""
    return in_town(p) | (in_boxes(p, R.AROUND) if kind in PROPER and getattr(R, "AROUND", None) else False)


@lru_cache
def by_road():
    return cKDTree(np.array(json.loads((OUT / "route.json").read_text())["points"])[::5, :2])


def in_bed(p):
    """Where the rivers get a bed of their own: all through the town, and below the villages, or all along a road stage."""
    p = np.atleast_2d(p)
    if R.BED == "road":
        return by_road().query(p)[0] < 1300
    return in_town(p) | ((p[:, 1] > R.BED[0]) & (p[:, 1] < R.BED[1]) if R.BED else False)


def through(street, nodes, ways):
    """Turn the village road into a through road: it runs up to the town and knows its villages."""
    p = np.array(street["points"])[::-1]
    long = (len(p) - 1) * street["step_m"]
    places = []
    for name in R.THROUGH["villages"]:
        n = next(n for n in nodes.values() if n.get("tags", {}).get("name") == name and n["tags"].get("place") == "village")
        off = np.hypot(*(p[:, :2] - to_local(n["lat"], n["lon"])[0]).T)
        i = int(off.argmin())
        places.append(dict(name=name, name_hi=n["tags"].get("name:hi"), at_m=round(i * street["step_m"], 1), height_m=round(float(p[i, 2]), 1), osm_node=n["id"], source="osm"))
        print(f"  {name:14} {i * street['step_m'] / 1000:6.2f} km {p[i, 2]:7.0f} m, {off[i]:.0f} m from the road")
    town = next(n for n in nodes.values() if n.get("tags", {}).get("name") == R.THROUGH["town"] and "place" in n["tags"])
    limit = next(dict(from_m=0, maxspeed=w["tags"]["maxspeed"], osm_way=w["id"]) for w in ways.values() if w.get("tags", {}).get("name") == R.THROUGH["road"] and "maxspeed" in w["tags"])
    places.append(dict(name=R.THROUGH["town"], name_hi=town["tags"].get("name:hi"), at_m=round(long - 40, 1), height_m=round(float(p[-1, 2]), 1), source="osm"))
    street.update(kind="highway", through=True, tunnels=[], limits=[limit], points=p.tolist(), places=places,
                  bridges=[{**b, "from_m": round(long - b["to_m"], 1), "to_m": round(long - b["from_m"], 1)} for b in street["bridges"][::-1]])


def smooth(p):
    """Round the corners of a map line, keeping both ends."""
    s = chainage(p)
    p, s = p[np.r_[True, np.diff(s) > .01]], s[np.r_[True, np.diff(s) > .01]]
    g = np.linspace(0, s[-1], max(3, int(s[-1] / .5) + 1))
    f = np.column_stack([np.interp(g, s, p[:, k]) for k in (0, 1)])
    pad = min(24, len(f) - 1)
    ext = np.vstack([2*f[0] - f[pad:0:-1], f, 2*f[-1] - f[-2:-pad-2:-1]])
    out = gaussian_filter1d(ext, 5, axis=0)[pad:-pad]
    s = chainage(out)
    g = np.linspace(0, s[-1], max(2, int(round(s[-1] / STEP))) + 1)
    return np.column_stack([np.interp(g, s, out[:, k]) for k in (0, 1)])


def rivers(ways, xy, dem, widths, near):
    """River lines where near(points) holds, with a bed that only ever falls downstream."""
    out = []
    for w in ways.values():
        t = w.get("tags", {})
        if t.get("waterway") != "river" or t.get("name") not in widths:
            continue
        g = np.array([xy[i] for i in w["nodes"] if i in xy])
        s = chainage(g)
        u = np.arange(0, s[-1], 4.)
        p = np.column_stack([np.interp(u, s, g[:, k]) for k in (0, 1)])
        p = p[near(p)]
        if len(p) < 10:
            continue
        v = np.gradient(p, axis=0)
        v /= np.hypot(*v.T)[:, None]
        side = np.column_stack([-v[:, 1], v[:, 0]])
        z = np.min([dem.at(*to_lonlat(*(p + side * k).T)) for k in (-18, -9, 0, 9, 18)], axis=0)
        z = np.minimum.accumulate(gaussian_filter1d(z, 6))
        out.append(dict(name=t["name"], width=widths[t["name"]], p=p, bed=gaussian_filter1d(z, 5) - 1.2))
    return out


def river_record(r):
    return dict(name=r["name"], width=r["width"], points=[[round(float(a), 1), round(float(b), 1), round(float(c), 2)] for (a, b), c in zip(r["p"], r["bed"])])


def chains(nodes, ways, xy, route):
    """Street lines: map ways split at junctions, without the main route, then joined where a street runs on."""
    legs = set()
    for a, b in zip(route["osm_node_path"], route["osm_node_path"][1:]):
        legs |= {(a, b), (b, a)}
    keep = [w for w in ways.values() if w.get("tags", {}).get("highway") in WIDTH and w["tags"].get("access") not in ("private", "no")]
    seen = defaultdict(int)
    for w in keep:
        for i in w["nodes"]:
            seen[i] += 1
    ids = [i for i in seen if i in xy]
    spot = np.array([xy[i] for i in ids])
    inside, wide = dict(zip(ids, in_town(spot))), dict(zip(ids, in_reach(spot, "trunk")))
    parts = []
    for w in keep:
        run = []
        for i in w["nodes"]:
            if i not in inside or not (inside[i] or w["tags"]["highway"] in PROPER and wide[i]):
                if len(run) > 1:
                    parts.append((run, w))
                run = []
                continue
            if run and (run[-1], i) in legs:
                if len(run) > 1:
                    parts.append((run, w))
                run = []
            run.append(i)
            if seen[i] > 1 and len(run) > 1:
                parts.append((run, w))
                run = [i]
        if len(run) > 1:
            parts.append((run, w))
    others = taken(OUT.name)
    if others:                                             # a street that two places have is built by one of them
        def foreign(run):
            p = np.array([xy[i] for i in run])
            p = np.vstack([a + (b - a) * np.linspace(0, 1, 9)[:, None] for a, b in zip(p, p[1:])])
            return (others.query(p)[0] < 6).mean() > .7
        parts = [(run, w) for run, w in parts if not foreign(run)]
    items = {k: dict(n=list(r), t=w["tags"], legs=[(r, w)]) for k, (r, w) in enumerate(parts)}
    ends = defaultdict(set)
    for k, o in items.items():
        ends[o["n"][0]].add(k)
        ends[o["n"][-1]].add(k)
    way = lambda o, i: (lambda a, b: (b - a) / max(1e-6, np.hypot(*(b - a))))(xy[i], xy[o["n"][1] if o["n"][0] == i else o["n"][-2]])
    for i in list(ends):
        while True:
            best = None
            ks = sorted(ends[i])
            for a in range(len(ks)):
                for b in range(a + 1, len(ks)):
                    A, B = items[ks[a]], items[ks[b]]
                    if A["t"]["highway"] != B["t"]["highway"] or A["n"][0] == A["n"][-1] or B["n"][0] == B["n"][-1]:
                        continue
                    c = -float(way(A, i) @ way(B, i)) + .3 * (A["t"].get("name") == B["t"].get("name"))
                    if c > .6 and (best is None or c > best[0]):
                        best = (c, ks[a], ks[b])
            if not best:
                break
            _, a, b = best
            A, B = items[a], items.pop(b)
            na = A["n"] if A["n"][-1] == i else A["n"][::-1]
            nb = B["n"] if B["n"][0] == i else B["n"][::-1]
            for q in (A["n"][0], A["n"][-1]):
                ends[q].discard(a)
            for q in (B["n"][0], B["n"][-1]):
                ends[q].discard(b)
            A["n"], A["legs"] = na + nb[1:], A["legs"] + B["legs"]
            if not A["t"].get("name") and B["t"].get("name"):
                A["t"] = B["t"]
            ends[A["n"][0]].add(a)
            ends[A["n"][-1]].add(a)
    # Only streets that connect to the main road can be reached.
    reach, todo, by = set(), list(route["osm_node_path"]), defaultdict(set)
    for k, o in items.items():
        for i in o["n"]:
            by[i].add(k)
    while todo:
        for k in by.pop(todo.pop(), ()):
            if k not in reach:
                reach.add(k)
                todo += items[k]["n"]
    return [items[k] for k in sorted(reach)], len(items) - len(reach)


def main():
    route = json.loads((OUT / "route.json").read_text())
    nodes, ways = load_osm()
    ids = list(nodes)
    xy = dict(zip(ids, to_local([nodes[i]["lat"] for i in ids], [nodes[i]["lon"] for i in ids])))
    dem = Dem()
    water = rivers(ways, xy, dem, R.RIVERS, in_bed)
    lines, lost = chains(nodes, ways, xy, route)
    lines = [o for o in lines if chainage(np.array([xy[i] for i in o["n"]]))[-1] > 14]
    lines.sort(key=lambda o: (RANK[o["t"]["highway"]], -len(o["n"])))

    runs_ = open_runs(route)
    main_p, main_half = np.vstack([p for p, _ in runs_]), half_widths(np.concatenate([first + np.arange(len(p)) for p, first in runs_]) * route["step_m"])
    streets, at = [], 0
    for o in lines:
        raw = np.array([xy[i] for i in o["n"]])
        p, kind = smooth(raw), o["t"]["highway"]
        st = dict(name=next((w["tags"]["name"] for _, w in o["legs"] if w["tags"].get("name")), None), kind=kind, p=p, first=at, half=WIDTH[kind] / 2, bridges=[], tunnels=[], under=np.zeros(len(p), bool))
        st["half"] = R.WIDE.get(st["name"], WIDTH[kind]) / 2
        if kind == "trunk" and all(w["tags"].get("oneway") != "yes" for _, w in o["legs"]):
            st["half"] = 3.75
        found = [w["tags"]["surface"] for _, w in o["legs"] if "surface" in w["tags"]]
        st["surface"] = found[0] if found else R.SURFACE[1] if R.SURFACE and (kind in R.SURFACE[0] or st["name"] in R.WIDE) else None
        tree = cKDTree(p)
        for run, w in o["legs"]:
            if "bridge" in w["tags"]:
                a, b = sorted(tree.query([xy[run[0]], xy[run[-1]]])[1])
                over = min(water, key=lambda r: cKDTree(r["p"]).query(p[(a+b)//2])[0], default=None)
                gap = cKDTree(over["p"]).query(p[(a+b)//2])[0] if over else 1e9
                st["bridges"].append((int(a), int(b), over if gap < 25 else None, w["id"]))
            elif w["tags"].get("tunnel") == "yes":
                a, b = sorted(tree.query([xy[run[0]], xy[run[-1]]])[1])
                if (b - a) * STEP >= BURROW:
                    st["tunnels"].append((int(a), int(b), w))
                    st["under"][a:b + 1] = True
        at += len(p)
        streets.append(st)

    # Heights: one smooth surface through all streets. The main road is fixed, junctions agree, grades stay rideable.
    P = np.vstack([s["p"] for s in streets])
    lon, lat = to_lonlat(P[:, 0], P[:, 1])
    raw, weight, rows = dem.at(lon, lat), np.ones(at), []
    for s in streets:
        for a, b, over, _ in s["bridges"] + [(a, b, None, 0) for a, b, _ in s["tunnels"]]:
            i = s["first"] + np.arange(max(0, a - 3), min(len(s["p"]), b + 4))
            weight[i] = .02
            if over:
                d, k = cKDTree(over["p"]).query(P[i])
                ends = i[[0, -1]]
                raw[ends] = np.maximum(raw[ends], over["bed"][k].max() + HEADROOM)
                weight[ends] = 6
    fixed_tree, tie = cKDTree(main_p[:, :2]), []
    for k, s in enumerate(streets):
        i = s["first"] + np.arange(len(s["p"]))
        d, q = fixed_tree.query(s["p"])
        hit = (d < main_half[q] + .6) & ~s["under"]
        tie += [(a, None, main_p[b, 2] - .012) for a, b in zip(i[hit], q[hit])]
        if k:
            before = np.vstack([t["p"] for t in streets[:k]])
            widths = np.concatenate([np.where(t["under"], -9., t["half"]) for t in streets[:k]])      # what runs above a tunnel does not meet it
            d, q = cKDTree(before).query(s["p"])
            on = (d < widths[q] + .3) & ~hit & ~s["under"]
            tie += [(a, int(b), -.012) for a, b in zip(i[on], q[on])]
    A = []                                          # (row entries, target, weight)
    r = c = 0
    I, J, V, T, W = [], [], [], [], []
    def row(js, vs, target, w):
        nonlocal r
        I.extend([r] * len(js)); J.extend(js); V.extend(vs); T.append(target); W.append(w); r += 1
    for j in range(at):
        row([j], [1.], raw[j], weight[j])
    for s in streets:
        for j in range(s["first"] + 1, s["first"] + len(s["p"]) - 1):
            row([j - 1, j, j + 1], [1., -2., 1.], 0., STIFF.get(s["kind"], 120.))
    for a, b, v in tie:
        row([a] if b is None else [a, b], [1.] if b is None else [1., -1.], v, 3e4)
    g0 = r
    for s in streets:
        for j in range(s["first"], s["first"] + len(s["p"]) - 1):
            row([j, j + 1], [-1., 1.], 0., 40.)
    M = coo_matrix((V, (I, J)), (r, at)).tocsr()
    T, W = np.array(T), np.array(W)
    def slope(s):
        """Steepest allowed rise per step: by street type, and nearly level through a tight hairpin."""
        lim = np.full(len(s["p"]) - 1, GRADE.get(s["kind"], .16) * STEP)
        v = np.diff(np.asarray(s["p"])[:, :2], axis=0)
        a = np.unwrap(np.arctan2(v[:, 1], v[:, 0]))
        for i in range(len(a)):
            if abs(a[min(len(a) - 1, i + 3)] - a[max(0, i - 3)]) > 1.9:          # over 110 degrees in 12 m
                lim[i] = min(lim[i], .05 * STEP)
        return lim
    lim = np.concatenate([slope(s) for s in streets])
    h, dual = raw.copy(), np.zeros(r - g0)
    for it in range(150):
        if it % 15 == 0 and it < 60:
            W[:at] = weight / np.maximum(1, np.abs(raw - h) / 3)      # roofs and trees in the height data count less
            solve = splu((M.T @ M.multiply(W[:, None]).tocsr()).tocsc()).solve
        T[g0:] = np.clip(M[g0:] @ h + dual, -lim, lim) - dual
        h = solve(M.T @ (W * T))
        dh = M[g0:] @ h
        dual += dh - np.clip(dh + dual, -lim, lim)
    out, worst = [], 0
    for s in streets:
        z = h[s["first"]:s["first"] + len(s["p"])]
        step = float(chainage(s["p"])[-1] / (len(z) - 1))
        worst = max(worst, float(np.abs(np.diff(z)).max() / step))
        out.append(dict(name=s["name"], kind=s["kind"], width_m=s["half"] * 2, width_source="generated", surface=s["surface"], step_m=step,
                        bridges=[dict(from_m=round(a * step, 1), to_m=round(b * step, 1), river=o and o["name"], osm_way=i, **({"style": R.BRIDGES[i]} if i in R.BRIDGES else {})) for a, b, o, i in s["bridges"]],
                        **({"tunnels": [dict(name=w["tags"].get("name"), from_m=round(a * step, 1), to_m=round(b * step, 1), shed=False, maxspeed=None, osm_way=w["id"], portals=[]) for a, b, w in s["tunnels"]]} if s["tunnels"] else {}),
                        points=[[round(float(x), 2), round(float(y), 2), round(float(v), 3)] for (x, y), v in zip(s["p"], z)]))
    # Some decks are held low by the streets they join. The river makes room there, deepest under the bridge.
    for s, o in zip(streets, out):
        for (a, b, over, _) in s["bridges"]:
            if over:
                d, k = cKDTree(over["p"]).query(s["p"][a:b + 1])
                i, along = k[d.argmin()], chainage(over["p"])
                dug = o["points"][a + int(d.argmin())][2] - CLEAR + .02 * np.maximum(0, np.abs(along - along[i]) - 30)
                over["bed"] = np.minimum.accumulate(np.minimum(over["bed"], dug))
    if R.THROUGH:
        through(max((s for s in out if s["name"] == R.THROUGH["road"]), key=lambda s: len(s["points"])), nodes, ways)
    (OUT / "streets.json").write_text(json.dumps(dict(source="OpenStreetMap lines, names and bridges. Widths are generated.", streets=out,
        rivers=[river_record(r) for r in water]),
        ensure_ascii=False, separators=(",", ":")))
    print(f"{len(out)} streets, {sum(len(s['p']) for s in streets) * STEP / 1000:.1f} km, steepest {worst:.1%}, {lost} unreachable pieces left out, rivers {[r['name'] for r in water]}")
    for s, o in zip(streets, out):
        for b in o["bridges"]:
            if b["river"]:
                print("  bridge", o["name"], o["kind"], b, "deck", round(o["points"][int(b["from_m"] / o["step_m"])][2], 1))


if __name__ == "__main__":
    main()
