"""The town's buildings, shopfronts, parked vehicles and power lines along the streets.

Footprints and names come from OpenStreetMap. The map has no heights or looks, and misses many houses: those are
filled in and marked generated. Styles follow open photos and street videos of each part of town, by eye.
"""
import json
from collections import defaultdict
import numpy as np
from scipy.spatial import cKDTree
from common import OUT, R, half_widths, load_osm, to_local
from features import Ground
from streets import in_boxes, in_town

KINDS = ("shop", "amenity", "tourism")
SKIP = {"viewpoint", "toilets", "parking", "information", "attraction", "picnic_site", "atm", "caravan_site", "drinking_water", "bench", "shelter", "place_of_worship", "school", "hospital"}


def box_of(g):
    c, best = g[:-1].mean(0), None
    for e in np.diff(g, axis=0):
        a = np.arctan2(e[1], e[0])
        R = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]])
        q = g @ R
        size = np.ptp(q, axis=0)
        if best is None or size.prod() < best[0]:
            best = (size.prod(), a, size, R @ ((q.max(0) + q.min(0)) / 2))
    return best[3], best[1], best[2]


def corners(c, a, size, grow=0.):
    u, v = np.array([np.cos(a), np.sin(a)]), np.array([-np.sin(a), np.cos(a)])
    l, d = size[0] / 2 + grow, size[1] / 2 + grow
    return np.array([c + u * x + v * y for x, y in ((-l, -d), (l, -d), (l, d), (-l, d))])


def rim(c, a, size):
    k = corners(c, a, size)
    return np.vstack([k[i] + (k[(i + 1) % 4] - k[i]) * t for i in range(4) for t in np.linspace(0, 1, 7)[:-1]])


def clash(A, B):
    for P in (A, B):
        for i in (0, 1):
            ax = P[i + 1] - P[i]
            x, y = A @ ax, B @ ax
            if x.max() <= y.min() or y.max() <= x.min():
                return False
    return True


def main():
    rng = np.random.default_rng(42)
    town = json.loads((OUT / "streets.json").read_text())
    route = json.loads((OUT / "route.json").read_text())
    rp = np.array(route["points"])
    rh = half_widths(np.arange(len(rp)) * route["step_m"])
    keep, step = in_town(rp), route["step_m"]
    for t in route.get("tunnels", []):
        keep[int(t["from_m"] / step):int(t["to_m"] / step) + 2] = False
    kept = np.flatnonzero(keep)
    local = lambda m: float(np.searchsorted(kept, m / step) * step)        # the main road may pass through town in several pieces
    gaps = [(k * step, k * step) for k in np.flatnonzero(np.diff(kept) > 1)]
    lines = [dict(name=route["name"], kind="trunk", p=rp[keep], half=rh[keep][0], bridges=gaps + [(local(g["from_m"]), local(g["to_m"])) for g in route["segments"] if g.get("bridge") == "yes"], step=step)]
    lines += [dict(name=s["name"], kind=s["kind"], p=np.array(s["points"]), half=s["width_m"] / 2, bridges=[(b["from_m"], b["to_m"]) for b in s["bridges"]], step=s["step_m"]) for s in town["streets"] if s["kind"] != "highway" or s.get("through")]
    P = np.vstack([s["p"] for s in lines])
    H = np.concatenate([np.full(len(s["p"]), s["half"]) for s in lines])
    who = np.concatenate([np.full(len(s["p"]), k) for k, s in enumerate(lines)])
    first = np.cumsum([0] + [len(s["p"]) for s in lines])
    tree, ground = cKDTree(P[:, :2]), Ground()
    wet = np.vstack([np.array(r["points"])[:, :2] for r in town["rivers"]] or [[[1e6, 1e6]]])
    wet_half = np.concatenate([np.full(len(r["points"]), r["width"] / 2) for r in town["rivers"]] or [[0.]])
    river = cKDTree(wet)
    spec = json.loads((OUT / "ground.json").read_text())["cover"]
    cover = np.fromfile(OUT / "cover.bin", "u1").reshape(spec["height"], spec["width"])

    def zone(q):
        return R.zone(*q, lines[who[tree.query(q)[1]]]["name"])

    def cover_at(q):
        return cover[int((spec["north"] - q[1]) / spec["cell"]), int((q[0] - spec["west"]) / spec["cell"])]

    def room(q):
        """Metres from each point to the nearest street edge."""
        d, i = tree.query(q, k=12)
        return (d - H[i]).min(1)

    nodes, ways = load_osm()
    ids = list(nodes)
    xy = dict(zip(ids, to_local([nodes[i]["lat"] for i in ids], [nodes[i]["lon"] for i in ids])))
    houses, shapes, moved, dropped = [], [], 0, 0
    blocks = defaultdict(list)                       # outlines by 60 m square, to find neighbours quickly

    def close(q):
        a, b = (q // 60).astype(int)
        return [s for x in (a - 1, a, a + 1) for y in (b - 1, b, b + 1) for s in blocks[x, y]]

    def add(c, a, size, levels, name, what, osm, generated, face=None):
        feet = [ground.at(*q) for q in rim(c, a, size)]
        if None in feet or max(feet) - min(feet) > R.STEEPEST:
            return None
        i = int(tree.query(c)[1])
        out = (P[i, :2] if face is None else face) - c
        ax = [np.array([np.cos(a), np.sin(a)]), np.array([-np.sin(a), np.cos(a)])]
        k = int(np.argmax([abs(out @ ax[0]) / size[0], abs(out @ ax[1]) / size[1]]))
        normal = ax[k] * np.sign(out @ ax[k] or 1)
        front = c + normal * size[k] / 2
        j = int(tree.query(front)[1])
        o = dict(e=c[0], n=c[1], yaw=np.arctan2(normal[0], normal[1]), width=size[1 - k], depth=size[k], low=min(feet), high=max(feet), levels=levels,
                 zone=zone(c), gap=float(np.hypot(*(P[j, :2] - front)) - H[j]), road=float(P[j, 2]), street=int(who[j]), name=name, what=what, osm=osm, generated=generated)
        houses.append(o)
        shapes.append(corners(c, a, size))
        blocks[tuple((shapes[-1][0] // 60).astype(int))].append(shapes[-1])
        return o

    own = {m.get("way") for m in R.MARKS.values()}
    for key, w in ways.items():
        t = w.get("tags", {})
        g = np.array([xy[i] for i in w["nodes"] if i in xy])
        if "building" not in t or len(g) < 4 or not in_town(g.mean(0))[0]:
            continue
        c, a, size = box_of(g)
        if size.min() < 2.5 or size.max() > 90:
            continue
        if t.get("name") in R.MARKS or key in own or any(np.hypot(c[0] - e, c[1] - n) < r for e, n, r in R.CLEAR):
            continue
        # Map footprints and estimated street widths can overlap a little: trim, then nudge the house back.
        need = .25 - room(rim(c, a, size)).min()
        if need > 0:
            i = tree.query(c)[1]
            away = (c - P[i, :2]) / max(.1, np.hypot(*(c - P[i, :2])))
            for step in np.arange(.5, 5.1, .5):
                small = np.maximum(size - min(step, 2.0), 2.6)
                if room(rim(c + away * step, a, small)).min() > .2:
                    c, size, need = c + away * step, small, 0
                    moved += 1
                    break
            if need > 0:
                dropped += 1
                continue
        levels = t.get("building:levels", "")
        area = size.prod()
        z = zone(c)
        guess = 1 if area < 45 else R.FLOORS[z] - (area < 90) + int(rng.random() < .35)
        add(c, a, size, int(levels) if levels.isdigit() else guess, t.get("name"), None, f"way/{key}", False)
    real = len(houses)

    # Famous buildings, made one by one in the game. The footprint is a better guide than a pin.
    marks, pois, yards = [], [], []
    for name, m in R.MARKS.items():
        found = [(kind, key, o) for kind, items in (("way", ways), ("node", nodes)) for key, o in items.items() if o.get("tags", {}).get("name") == name]
        kind, key, o = ("way", m["way"], ways[m["way"]]) if "way" in m else ("node", m["node"], nodes[m["node"]]) if "node" in m else found[0]
        g = np.array([xy[i] for i in o["nodes"] if i in xy] if kind == "way" else [xy[key]])
        q = g.mean(0)
        marks.append(dict(kind=m["kind"], name=m["name"], what=m.get("what"), e=q[0], n=q[1], h=ground.at(*q), osm=f"{kind}/{key}"))
        if m.get("box"):
            c, a, size = box_of(g)
            marks[-1].update(e=c[0], n=c[1], angle=a, length=size[0], depth=size[1])
            yards.append(corners(c, a, size))
        if "yard" in m:                                                 # kept free of trees
            marks[-1].update(length=m["yard"], depth=m["yard"])
        if "way" in m:                                                  # stands on the street, its front to it
            c, a, size = box_of(g)
            i = tree.query(rim(c, a, size))[1]
            i = i[np.argmin(np.hypot(*(P[i, :2] - rim(c, a, size)).T) - H[i])]
            a += np.pi * ((P[i, :2] - c) @ [-np.sin(a), np.cos(a)] > 0)
            marks[-1].update(e=c[0], n=c[1], h=P[i, 2], angle=a, length=size[0], depth=size[1])
            yards.append(corners(c, a, size))
    for kind, items in (("node", nodes), ("way", ways)):
        for key, o in items.items():
            t = o.get("tags", {})
            what = next((t[k] for k in KINDS if k in t), None)
            if not what or not t.get("name"):
                continue
            ll = [xy[i] for i in o["nodes"] if i in xy] if kind == "way" else [xy[key]]
            if not ll or not in_town(np.mean(ll, 0))[0]:
                continue
            q = np.mean(ll, 0)
            if t["name"] in R.MARKS:
                continue
            elif what not in SKIP:
                pois.append(dict(name=t.get("name:en", t["name"]), what=what, q=q, osm=f"{kind}/{key}"))

    yards += [corners(np.array(q.get("yard", (q["e"], q["n"]))[:2]), q["angle"], q.get("yard", (0, 0, q["length"], q["depth"]))[2:]) for q in R.SQUARES]

    whole = cKDTree(rp[:, :2])

    def fits(c, a, size, gap=.35):
        box = corners(c, a, size, gap)
        if room(rim(c, a, size)).min() < .6:
            return False
        d, i = whole.query(rim(c, a, size))                                 # the main road beyond the town too
        if (d < rh[i] + .6).any():
            return False
        d, i = river.query(rim(c, a, size))
        if (d < wet_half[i] + 3).any():
            return False
        return not any(abs(s.mean(0) - box[0]).max() < 20 + np.ptp(s, 0).max() and clash(s, box) for s in close(box[0]) + yards) and all(np.hypot(m["e"] - c[0], m["n"] - c[1]) > R.MARKS[k]["clear"] for k, m in zip(R.MARKS, marks))

    def tangent(i):
        s = lines[who[i]]["p"]
        k = np.clip(i - first[who[i]], 1, len(s) - 2)
        v = s[k + 1, :2] - s[k - 1, :2]
        return v / np.hypot(*v)

    # A name goes on the house it stands in, else the nearest free house, else on a new one.
    placed = lost = 0
    for m in pois:
        centre = np.array([[h["e"], h["n"]] for h in houses])
        size = np.array([max(h["width"], h["depth"]) / 2 for h in houses])
        d = np.hypot(*(centre - m["q"]).T) - size
        ok = [k for k in np.argsort(d)[:6] if d[k] < 6 and not houses[k]["what"]]
        if ok:
            houses[ok[0]].update(name=m["name"], what=m["what"], osm=m["osm"])
            placed += 1
            continue
        d, i = tree.query(m["q"])
        done = False
        if d < 40:
            v = tangent(i)
            nrm = np.array([-v[1], v[0]])
            nrm *= np.sign((m["q"] - P[i, :2]) @ nrm or 1)
            for shift in (0, 5, -5, 10, -10, 15, -15):
                for w, dep in ((8.5, 8.), (6., 6.5), (4.6, 5.)):
                    c = P[i, :2] + v * shift + nrm * (max(H[i] + 1.4 + dep / 2, d if d > H[i] + 5 else 0))
                    a = np.arctan2(v[1], v[0])
                    if fits(c, a, np.array([w, dep])) and add(c, a, np.array([w, dep]), min(3, R.FLOORS[zone(c)]), m["name"], m["what"], m["osm"], True):
                        placed, done = placed + 1, True
                        break
                if done:
                    break
        lost += not done

    # Houses the map misses, along streets in built-up ground.
    mapped = cKDTree([[h["e"], h["n"]] for h in houses[:real]]) if real else None
    for k, s in enumerate(lines if R.FILL else []):
        if s["kind"] in ("trunk", "trunk_link") and k:
            continue
        for side in (-1, 1):
            u = rng.uniform(2, 8)
            while u < (len(s["p"]) - 3) * s["step"]:
                i = first[k] + int(u / s["step"])
                q, v = P[i, :2], tangent(i)
                nrm = np.array([v[1], -v[0]]) * side
                w, dep, back = rng.uniform(6, 11.5), rng.uniform(6.5, 9.5), rng.uniform(1.1, 2.4)
                near = len(mapped.query_ball_point(q, 45)) if real else 0
                built = near + 2 * (cover_at(q + nrm * 12) == 50)
                if isinstance(R.FILL, tuple) and in_boxes(q, [R.FILL])[0]:      # the map has all the houses here
                    u += 10
                    continue
                want = .95 if s["name"] in R.BUSY else .75 if built >= 4 else .45 if built >= 2 else 0
                bridge = any(a - 9 < u < b + 9 for a, b in s["bridges"])
                c = q + nrm * (s["half"] + back + dep / 2)
                a = np.arctan2(v[1], v[0])
                if rng.random() < want and not bridge and fits(c, a, np.array([w, dep])):
                    base = max(2, R.FLOORS[zone(c)] - 1)
                    add(c, a, np.array([w, dep]), base + int(rng.random() < .5) - int(rng.random() < .25), None, None, None, True, face=q)
                u += w + rng.uniform(.5, 2.5) if s["name"] in R.BUSY else w + rng.uniform(1, 9)

    # Open shops: ground floors on the busy streets, and anything with a name on the map.
    shops = []
    for h in houses:
        name = lines[h["street"]]["name"]
        open_ = h["what"] or name in R.BUSY and rng.random() < .85 or h["zone"] in ("bazaar", "kodagu_town") and rng.random() < .5
        h["shop"] = bool(open_ and h["gap"] < (22 if h["what"] else 7) and abs(h["road"] - h["low"]) < 3.2 and h["width"] > 3.4)
        nx, ny = np.sin(h["yaw"]), np.cos(h["yaw"])
        f = np.array([h["e"] + nx * h["depth"] / 2, h["n"] + ny * h["depth"] / 2])
        z = ground.at(*(f + np.array([nx, ny]) * .8))
        h["floor"] = max(h["low"], min(h["road"] + .1, h["high"] + .3)) if h["gap"] < 7 else h["high"]
        if h["floor"] - h["low"] > 9 or R.STEEPEST > 9:                        # on a steep slope part of the storeys lie below the street
            h["levels"] = max(1 + (h["gap"] < 7), h["levels"] - int((h["floor"] - h["low"]) / 4))
        if h["shop"] and z is not None:
            what = h["what"] or str(rng.choice(["clothes", "general", "gift", "cafe", "clothes"]))
            shops.append(dict(e=f[0], n=f[1], h=h["floor"], yaw=h["yaw"], width=min(h["width"], 13), depth=0, name=h["name"] if h["what"] else None, what=what, osm=h["osm"], generated=not h["what"]))

    # No railing across the mouth of a side street, nor in front of a house.
    fronts, reach = cKDTree(np.array([[h["e"], h["n"]] for h in houses])), np.array([max(h["width"], h["depth"]) / 2 for h in houses])
    def clear_rails(road, p, half, others, doors, last):
        kept = []
        for r in road["barriers"]:
            sign = 1 if r["side"] == "right" else -1
            run = None
            for m in np.arange(r["from_m"], r["to_m"] + .1, 2.):
                i = min(int(m / road["step_m"]), len(p) - 2)
                v = p[i + 1, :2] - p[i, :2]
                v = v / np.hypot(*v)
                q = p[i, :2] + np.array([v[1], -v[0]]) * sign * (half[i] + .9)
                clear = m > last or others.query(q)[0] > 3.4
                if clear and doors:
                    d, k = fronts.query(q)
                    clear = d > reach[k] + 2.5
                if clear and run is None:
                    run = m
                if run is not None and (not clear or m + 2 > r["to_m"]):
                    if m - run > 6:
                        kept.append({**r, "from_m": round(float(run), 1), "to_m": round(float(m), 1)})
                    run = None
        road["barriers"] = kept
    clear_rails(route, rp, rh, cKDTree(P[first[1]:, :2]), False, np.inf)
    for k, s in enumerate(town["streets"]):
        if s.get("through"):
            p = np.array(s["points"])
            clear_rails(s, p, np.full(len(p), s["width_m"] / 2), cKDTree(P[who != k + 1][:, :2]), True, np.inf)
    for f, d in (("route.json", route), ("streets.json", town)):
        (OUT / f).write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")))

    H2 = cKDTree(np.array([[h["e"], h["n"]] for h in houses]))
    vehicles, poles = [], []
    for k, s in enumerate(lines):
        long_ = (len(s["p"]) - 1) * s["step"]
        if s["kind"] != "trunk" and long_ > 60:
            for side in (-1, 1):
                u = rng.uniform(8, 30)
                while u < long_ - 8:
                    i = first[k] + int(u / s["step"])
                    v = tangent(i)
                    nrm = np.array([v[1], -v[0]]) * side
                    kind = str(rng.choice(["hatch", "jeep", "van", "pickup"], p=[.52, .28, .1, .1]))
                    q = P[i, :2] + nrm * (s["half"] + 1.0)
                    free = not any(clash(shapes[j], corners(q, np.arctan2(v[1], v[0]), np.array([4.8, 1.9]))) for j in H2.query_ball_point(q, 30))
                    z = ground.at(*q)
                    other = [j for j in tree.query_ball_point(q, 5) if who[j] != k]
                    bridge = any(a - 8 < u < b + 8 for a, b in s["bridges"])
                    if free and not other and not bridge and z is not None and abs(z - P[i, 2]) < .7 and rng.random() < (.5 if s["name"] in R.BUSY or s["kind"] == "tertiary" else .22) and s["kind"] != "pedestrian" and ((s["kind"] != "highway" and not getattr(R, "PARK_AT_HOMES", False)) or H2.query(q)[0] < 14):
                        way = v * (-side if rng.random() < .75 else side)
                        j = min(i + 1, first[k + 1] - 1)
                        slope = (P[j, 2] - P[max(first[k], i - 1), 2]) / (2 * s["step"])
                        vehicles.append(dict(kind=kind, e=q[0], n=q[1], h=P[i, 2] - .12, yaw=np.arctan2(way[0], way[1]) + rng.normal(0, .04), pitch=float(np.arcsin(np.clip(slope, -.2, .2)) * np.sign(way @ v)), generated=True))
                    u += rng.uniform(9, 34)
        if s["kind"] in ("tertiary", "unclassified", "living_street", "pedestrian", "residential") and long_ > 90:
            u = 12.
            while u < long_ - 6:
                i = first[k] + int(u / s["step"])
                v = tangent(i)
                q = P[i, :2] + np.array([v[1], -v[0]]) * (s["half"] + .55)
                z = ground.at(*q)
                inside = any(clash(shapes[j], corners(q, 0, np.array([.5, .5]))) for j in H2.query_ball_point(q, 30))
                if z is not None and not inside and room(q[None])[0] > .3 and not any(a - 3 < u < b + 3 for a, b in s["bridges"]):
                    poles.append(dict(e=q[0], n=q[1], h=min(z, P[i, 2]), line=k, generated=True))
                u += 32

    spots = []
    # Jeeps that wait for riders at the ends of a track, side by side with their backs to the slope.
    for at_km, side, count in getattr(R, "JEEPS", []):
        for j in range(count):
            i = int((at_km * 1000 + j * 3.2) / route["step_m"])
            v = rp[i + 1, :2] - rp[i, :2]
            v = v / np.hypot(*v)
            nrm = np.array([v[1], -v[0]]) * side
            q = rp[i, :2] + nrm * (rh[i] + 3.1)
            if ground.at(*q) is not None and abs(ground.at(*q) - rp[i, 2]) < 1.3:
                vehicles.append(dict(kind="jeep", e=q[0], n=q[1], h=float(ground.at(*q)), yaw=np.arctan2(-nrm[0], -nrm[1]) + rng.normal(0, .06), pitch=0., generated=True))
            else:
                print("  no level ground for a jeep at km", at_km)

    def spot(label, q, look):
        """Start on the street closest to q, facing the way that leads towards look."""
        i = int(cKDTree(P[first[1]:, :2]).query(q)[1]) + first[1]
        k = who[i]
        spots.append(dict(name=label, street=int(k - 1), at_m=round(float((i - first[k]) * lines[k]["step"]), 1), back=bool(tangent(i) @ (np.array(look) - P[i, :2]) < 0)))
    for name, at, look in R.SPOTS:
        spot(name, at, look)

    def within(q):
        """Heights for a building, and for the wall, gates and statues of a fort. The wall stops short of streets and houses."""
        up = lambda p: [round(float(v), 2) for v in (*p, ground.at(*p))]
        x, y = q["length"] / 2, q["depth"] / 2
        q["h"] = max(float(ground.at(q["e"] + a * x, q["n"] + b * y)) for a in (-1, 0, 1) for b in (-1, 0, 1))
        if "wall" in q:
            line, runs = q.pop("wall"), [[]]
            for a, b in zip(line, line[1:]):
                a, b = np.array(a, float), np.array(b, float)
                for t in np.arange(0, 1, 5 / np.hypot(*(b - a))):
                    p = a + (b - a) * t
                    if room([p]).min() > 1.6 and not any(clash(corners(p, 0., np.array([2., 2.])), s) for s in close(p)):
                        runs[-1].append(up(p))
                    elif runs[-1]:
                        runs.append([])
            q["walls"] = [r for r in runs if len(r) > 1]
        if "gates" in q:
            at = [int(tree.query(g)[1]) for g in q["gates"]]
            q["gates"] = [[round(float(v), 2) for v in (*P[i, :3], np.arctan2(*tangent(i)[::-1]), H[i])] for i in at]
        if "statues" in q:
            q["statues"] = [up(p) for p in q["statues"]]
        return q

    # Open squares, with lamps along both long sides where no road runs.
    squares = []
    for q in R.SQUARES:
        c = np.array([q["e"], q["n"]])
        if q["kind"] != "square":                                          # a building inside a yard of its own
            squares.append(within({k: v for k, v in q.items() if k != "yard"}))
            continue
        rows = [c + [x, side * (q["depth"] / 2 - 4)] for side in (-1, 1) for x in np.arange(6 - q["length"] / 2, q["length"] / 2, 18)]
        squares.append(dict(q, h=ground.at(*c), lamps=[[round(float(v), 2) for v in (*p, ground.at(*p))] for p in rows if room([p]).min() > .8],
                            flag=[*q["flag"], round(float(ground.at(*q["flag"])), 2)]))
        print("  flag stands", round(float(room([q["flag"]]).min()), 1), "m from the road")

    def tidy(o):
        return {k: round(float(v), 3 if k in ("yaw", "pitch") else 2) if isinstance(v, (float, np.floating)) else int(v) if isinstance(v, np.integer) else v for k, v in o.items() if v is not None}
    for h in houses:
        for k in ("gap", "road", "street"):
            h.pop(k)
    (OUT / "town.json").write_text(json.dumps(dict(
        source="OpenStreetMap footprints and names. Floors, styles and items marked generated are invented to fill the scene.",
        spots=spots, marks=[tidy(m) for m in marks + squares], houses=[tidy(h) for h in houses], shops=[tidy(o) for o in shops], vehicles=[tidy(o) for o in vehicles], poles=[tidy(o) for o in poles]),
        ensure_ascii=False, separators=(",", ":")))
    print(f"{len(houses)} buildings in town: {real} from the map ({moved} trimmed off the street, {dropped} left out), {len(houses) - real} filled in; "
          f"{placed} named places, {lost} with no room; {len(shops)} shopfronts, {len(vehicles)} parked vehicles, {len(poles)} poles")
    print("  start points:", spots, "| landmarks:", [m["kind"] for m in marks])


if __name__ == "__main__":
    main()
