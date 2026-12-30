"""Join the places into one world.
python joins.py level   after route.py of every stage: bring road ends that meet to one height and width
python joins.py coorg   the same for one place that no road joins to another
python joins.py         after everything else: neighbours' roads, borders and the map of the whole world"""
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from rasterio.warp import transform
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree

ROUTES = Path(__file__).parent.parent / "public/routes"
WORLD = "+proj=tmerc +lat_0=31.7 +lon_0=77.1 +k=1 +datum=WGS84 +units=m"
AHEAD = 1200                    # metres of the neighbour's road a place knows
REACH, CELL = 3600, 32          # half the side of the square around a join where land is divided, and its grid, metres
KNIT = 260                      # metres from a border within which the ground of both places grows into one
LAND = (77, 98, 89)              # colour of the country round a section, as the map draws it
PIXEL = 90                      # metres of the world map's picture


def read(place, name): return json.loads((ROUTES / place / f"{name}.json").read_text())
def write(place, name, data): (ROUTES / place / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))


def sights(place):
    """What the map can name in a place before its files are open: villages on every road, parts of town and landmarks."""
    route, lanes, town, region = (read(place, f) for f in ("route", "streets", "town", "region"))
    roads = [route, *lanes["streets"]]
    where = lambda road, m: road["points"][min(len(road["points"]) - 1, int(m / road["step_m"]))]
    kind = lambda n: "Mountain pass" if "Pass" in n else "Tunnel entrance" if "portal" in n else "Place on the road"
    # The town that a through road runs into is already there.
    found = [(q["name"], kind(q["name"]), where(road, q["at_m"])) for road in roads for q in (road.get("places") or [])[:-1 if road.get("through") else None]]
    found += [(q["name"], f"Part of {region['town']}", where(roads[0 if q.get("street") is None else q["street"] + 1], q["at_m"])) for q in town["spots"]]
    found += [(q["name"], q.get("what") or "Temple", (q["e"], q["n"], q["h"])) for q in town["marks"] if q.get("name")]
    first = {}
    for n, what, (e, n_, h) in found:
        first.setdefault(n, {"name": n, "what": what, "e": round(float(e), 1), "n": round(float(n_), 1), "h": round(float(h)), "section": "sight"})
    return list(first.values())


def names(place):
    """Everything else the search can find in a place: streets, food stops, and shops and stays by their kind. Name, kind, east, north, height."""
    route, lanes, town, bazaar, fun = (read(place, f) for f in ("route", "streets", "town", "bazaar", "fun"))
    streets, food, shops = {}, [], []
    for s in lanes["streets"]:
        if s["name"] and not s.get("places"):
            streets.setdefault(s["name"], [s["name"], "", *s["points"][len(s["points"]) // 2]])
    for s in fun["stops"]:
        road = route if s.get("street") is None else lanes["streets"][s["street"]]
        food.append([s["name"], fun["dishes"][s["dish"]]["name"], *road["points"][min(len(road["points"]) - 1, int(s["at_m"] / road["step_m"]))]])
    for h in town["houses"]:
        if h.get("name"): shops.append([h["name"], h.get("what") or "", h["e"], h["n"], h["floor"]])
    for s in bazaar["shops"]:
        if s.get("name"): shops.append([s["name"], s.get("what") or "", s["e"], s["n"], s["h"]])
    return {k: [[q[0], q[1], *(round(float(v)) for v in q[2:])] for q in v] for k, v in (("streets", streets.values()), ("food", food), ("shops", shops))}


INDEX = json.loads((ROUTES / "index.json").read_text())
TOWNS = {p["id"] for p in INDEX["places"] if not p.get("road")}


def neighbours():
    """{place: {other: 1 where the road goes on up to it, -1 where it comes from it}}, every pair that meets included."""
    out = {p["id"]: {} for p in INDEX["places"]}
    for t in INDEX["trips"]:
        for a, b in zip(t["legs"], t["legs"][1:]):
            out[a][b], out[b][a] = 1, -1
    met = {a: dict(o) for a, o in out.items()}
    for a in met:                                        # two roads that both run into a third meet there too
        for c in met[a]:
            for b in met:
                if b != a and met[b].get(c) == met[a][c] == 1 and a not in TOWNS and b not in TOWNS:
                    out[a].setdefault(b, 1)
    return out


NEXT = neighbours()


OWNERS = ["shimla", "manali-rohtang", "narkanda", "ani", "kullu", "jalori", "bilaspur", "mandi", "pandoh"]     # who keeps a street that two places have


def taken(place):
    """Points of the roads near this place that belong to its neighbours, on its own grid. None when nobody is next to it."""
    crs, out = read(place, "route")["projection"], []
    for o in NEXT.get(place, {}):
        r = read(o, "route")
        lines = [r["points"]] + ([s["points"] for s in read(o, "streets")["streets"] if not s.get("to")] if OWNERS.index(o) < OWNERS.index(place) else [])
        p = np.concatenate([np.array(x, float)[:, :2] for x in lines])
        lon, lat = transform(r["projection"], "EPSG:4326", p[:, 0], p[:, 1])
        out.append(np.column_stack(transform("EPSG:4326", crs, lon, lat)))
    return cKDTree(np.concatenate(out)) if out else None


def smooth(x): x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)


def level():
    routes = {p: read(p, "route") for p in NEXT}

    def end(place, other):
        """Height and width of a place's road where it meets another."""
        at = INDEX["doors"].get(place, {}).get(other)
        if at:
            ends = [(np.hypot(s["points"][k][0] - at[0], s["points"][k][1] - at[1]), s["points"][k][2], s["width_m"]) for s in read(place, "streets")["streets"] for k in (0, -1)]
            return min(ends)[1:]
        k = -1 if NEXT[place][other] == 1 else 0
        return routes[place]["points"][k][2], routes[place]["styles"][k]["width_m"]

    done = {p for p, r in routes.items() if p in TOWNS or r.get("levelled")}                 # a place that is built again takes the height the others have
    for place, r in routes.items():
        if place in done:
            continue
        r["levelled"] = True
        points, total = np.array(r["points"]), r["length_m"]
        s = np.arange(len(points)) * r["step_m"]
        for way in (1, -1):
            group = [o for o in NEXT[place] if NEXT[place][o] == way]
            if not group:
                continue
            met = {o: end(o, place) for o in group}
            # Everyone who meets here: the group, this place, and whoever else meets the group.
            town = next((o for o in group if o in done), None)
            if town:
                height, width = met[town]
            else:
                everyone = {o: met[o] for o in group} | {place: end(place, group[0])}
                height, width = float(np.mean([h for h, _ in everyone.values()])), max(w for _, w in everyone.values())
            LEVEL.setdefault(frozenset([place, *group]), (height, width))
            height, width = LEVEL[frozenset([place, *group])]
            gone = total - s if way == 1 else s
            off = height - points[-1 if way == 1 else 0, 2]
            points[:, 2] += off * smooth(1 - gone / max(400, abs(off) * 75))
            styles = r["styles"]
            if way == 1:
                styles.append({**styles[-1], "from_km": round((total - 32) / 1000, 4), "width_m": width})
            else:
                first = {**styles[0], "width_m": width}
                styles[0] = {**styles[0], "from_km": .032}
                styles.insert(0, first)
            print(f"{place} at {', '.join(group)}: {off:+.1f} m, {width} m wide")
        r["points"] = [[a, b, round(float(h), 3)] for (a, b, _), h in zip(r["points"], points[:, 2])]
    for place, r in routes.items():
        if place not in TOWNS:
            write(place, "route", r)


LEVEL = {}


class Place:
    def __init__(self, name):
        self.name, self.route, self.lanes, self.region = name, read(name, "route"), read(name, "streets"), read(name, "region")
        self.lanes["streets"] = [s for s in self.lanes["streets"] if not s.get("to")]
        self.crs = self.route["projection"]
        self.ways = [self.route, *self.lanes["streets"]]
        parts = [np.array(w["points"], float) for w in self.ways]
        self.at = np.concatenate(parts)
        self.way = np.repeat(np.arange(len(parts)), [len(p) for p in parts])
        self.s = np.concatenate([np.arange(len(p)) * w["step_m"] for p, w in zip(parts, self.ways)])
        self.open = np.ones(len(self.at), bool)
        for k, w in enumerate(self.ways):
            for t in w.get("tunnels") or []:
                if not t["shed"]:
                    self.open[(self.way == k) & (self.s > t["from_m"] + 20) & (self.s < t["to_m"] - 20)] = False

    def graph(self):
        """The road network the game itself finds its way over."""
        same = np.flatnonzero(np.diff(self.way) == 0)
        ends = np.r_[True, np.diff(self.way) != 0] | np.r_[np.diff(self.way) != 0, True]
        pairs = cKDTree(self.at[:, :2]).query_pairs(4.5, output_type="ndarray")
        a, b = pairs.T
        far = np.hypot(*(self.at[a, :2] - self.at[b, :2]).T)
        good = (self.way[a] != self.way[b]) & (np.abs(self.at[a, 2] - self.at[b, 2]) < 1.2) & ((far < 2) | ends[a] | ends[b])
        i, j = np.r_[same, a[good]], np.r_[same + 1, b[good]]
        cost = np.r_[np.hypot(*(self.at[same, :2] - self.at[same + 1, :2]).T), far[good] + 3]
        return coo_matrix((cost, (i, j)), shape=(len(self.at),) * 2).tocsr()

    def door(self, other):
        """The road point where this place meets another."""
        at = INDEX["doors"].get(self.name, {}).get(other)
        if at:
            return int(np.hypot(self.at[:, 0] - at[0], self.at[:, 1] - at[1]).argmin())
        return int(np.flatnonzero(self.way == 0)[-1 if NEXT[self.name][other] == 1 else 0])


def rigid(a, b, points):
    """The turn and shift that carry points of the grid a onto the grid b."""
    p = np.array(points, float)
    lon, lat = transform(a, "EPSG:4326", p[:, 0], p[:, 1])
    q = np.column_stack(transform("EPSG:4326", b, lon, lat))
    pc, qc = p.mean(0), q.mean(0)
    x, y = (p - pc).T
    u, v = (q - qc).T
    turn = float(np.arctan2((x * v - y * u).sum(), (x * u + y * v).sum()))
    c, s = np.cos(turn), np.sin(turn)
    return turn, qc - np.array([[c, -s], [s, c]]) @ pc


def carry(points, turn, shift):
    c, s = np.cos(turn), np.sin(turn)
    p = np.array(points, float)
    return np.column_stack([p[:, 0] * c - p[:, 1] * s + shift[0], p[:, 0] * s + p[:, 1] * c + shift[1]])


def follow(before, start, end):
    out = [end]
    while out[-1] != start:
        out.append(before[out[-1]])
    return out[::-1]


def resample(p, step=2.0):
    gone = np.r_[0, np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))]
    keep = np.r_[True, np.diff(gone) > .05]
    p, gone = p[keep], gone[keep]
    n = max(2, int(round(gone[-1] / step)) + 1)
    s = np.linspace(0, gone[-1], n)
    return np.column_stack([np.interp(s, gone, p[:, k]) for k in range(3)]), gone[-1] / (n - 1)


def split(rivers, mine):
    """Cut rivers where they leave the place's own land."""
    out = []
    for r in rivers:
        inside = mine(np.array([p[:2] for p in r["points"]]))
        inside = inside | np.r_[inside[1:], False] | np.r_[False, inside[:-1]]
        cut = np.flatnonzero(np.diff(inside.astype(int))) + 1
        for a, b in zip(np.r_[0, cut], np.r_[cut, len(inside)]):
            if inside[a] and b - a > 4:
                out.append({**r, "points": r["points"][a:b]})
    return out


def join(place, all_, links):
    if not NEXT[place]:                                  # a section of one place: all the land is its own
        (ROUTES / place / "border.bin").write_bytes(b"")
        write(place, "joins", {"joins": [], "borders": []})
        return
    me, groups = all_[place], {}
    for o in NEXT[place]:
        groups.setdefault(tuple(np.round(me.at[me.door(o), :2])), []).append(o)
    joins, grids = [], []
    for others in groups.values():
        seams = []
        for o in others:
            it, d, e = all_[o], me.door(o), all_[o].door(place)
            near = np.hypot(*(it.at[:, :2] - it.at[e, :2]).T) < 9000
            turn, shift = rigid(it.crs, me.crs, it.at[near][::25, :2])
            shift = shift + me.at[d, :2] - carry(it.at[e:e + 1, :2], turn, shift)[0]          # the ends meet exactly
            up = float(me.at[d, 2] - it.at[e, 2])
            seams.append((it, near, turn, shift))
            # The neighbour's road from here, along the way that leads on through it.
            path = np.array(links[o][place]["lead"])
            gone = np.r_[0, np.cumsum(np.hypot(*np.diff(it.at[path, :2], axis=0).T))]
            path = path[gone <= AHEAD]
            line = np.column_stack([carry(it.at[path, :2], turn, shift), it.at[path, 2] + up])
            line, step = resample(line)
            first = it.ways[it.way[e]]
            if it.way[e] == 0:
                long, back = first["length_m"], it.s[e] > 0
                stretch = [r for r in it.region["roads"] if r["from_km"] * 1000 <= (long if back else 0)][-1]
                styles = first["styles"]
                if back:
                    ends = [x["from_km"] for x in styles[1:]] + [long / 1000]
                    styles = [{**x, "from_km": round(long / 1000 - z, 4)} for x, z in zip(styles, ends)][::-1]
                styles = [x for x in styles if x["from_km"] < AHEAD / 1000]
            else:
                stretch, styles = it.region["highways"], [{"from_km": 0, "name": first["name"] or "", "width_m": first["width_m"], "lines": True, "edge": "none"}]
            joins.append({"to": o, "turn": round(turn, 7), "shift": [round(float(v), 3) for v in (*shift, up)],
                          "road": {"name": first["name"] or it.region["town"], "kind": "highway", "width_m": styles[0]["width_m"], "surface": "asphalt", "step_m": step, "bridges": [], "to": o,
                                   "styles": styles, "pace": {"cruise": stretch["cruise"], "traffic": stretch["traffic"]}, "points": np.round(line, 3).tolist()}})
        # Land belongs to whoever's road is closer.
        at = me.at[me.door(others[0]), :2]
        west, south, size = float(at[0] - REACH), float(at[1] - REACH), 2 * REACH // CELL + 1
        spots = np.column_stack([v.ravel() for v in np.meshgrid(west + np.arange(size) * CELL, south + np.arange(size) * CELL)])
        ours = cKDTree(me.at[me.open, :2]).query(spots)[0]
        for o, (it, near, turn, shift) in zip(others, seams):
            off = cKDTree(carry(it.at[near & it.open, :2], turn, shift)).query(spots)[0] - ours
            first_ = 1 if OWNERS.index(place) < OWNERS.index(o) else -1
            off = np.where(abs(off) < 6, 6. * first_, off)                   # as near to both roads: one of the two takes it
            grids.append({"to": o, "west": round(west, 2), "south": round(south, 2), "cell": CELL, "size": size, "own": np.clip(np.round(off / 4), -127, 127).astype(np.int8)})

    def own(p):
        p, out = np.array(p, float).reshape(-1, 2), np.full(len(p), 1e3)
        for g in grids:
            x, y = (p[:, 0] - g["west"]) / CELL, (p[:, 1] - g["south"]) / CELL
            inside = (x >= 0) & (y >= 0) & (x < g["size"] - 1) & (y < g["size"] - 1)
            x, y = x[inside], y[inside]
            i, j, z = x.astype(int), y.astype(int), g["own"].reshape(g["size"], -1).astype(float) * 4
            u, v = x - i, y - j
            out[inside] = np.minimum(out[inside], (z[j, i] * (1 - u) + z[j, i + 1] * u) * (1 - v) + (z[j + 1, i] * (1 - u) + z[j + 1, i + 1] * u) * v)
        return out

    mine = lambda p: own(p) > 0
    keep = lambda items, at, room=0: [i for i, o in zip(items, own([at(i) for i in items])) if o > room] if items else []
    # A stage's road is as wide at its ends as the road it meets: a house that stood close to it there has to go.
    r = read(place, "route")
    wide = max(r["styles"][0]["width_m"], r["styles"][-1]["width_m"]) / 2 if r.get("levelled") else 0
    ends = np.array(r["points"][:int(40 / r["step_m"])] + r["points"][-int(40 / r["step_m"]):])[:, :2]

    def clear(h):
        s, c, d = np.sin(h["yaw"]), np.cos(h["yaw"]), ends - (h["e"], h["n"])
        gap = np.hypot(np.maximum(0, abs(d[:, 0] * c - d[:, 1] * s) - h["width"] / 2), np.maximum(0, abs(d[:, 0] * s + d[:, 1] * c) - h["depth"] / 2))
        return gap.min() > wide + .5

    # Crash barriers and walls open where the neighbour's road comes in.
    mouth = np.concatenate([np.array(j["road"]["points"])[:int(90 / j["road"]["step_m"]), :2] for j in joins])
    mouth = cKDTree(mouth)
    line, step = np.array(r["points"]), r["step_m"]
    along = np.gradient(line[:, :2], axis=0)
    along /= np.hypot(*along.T)[:, None]
    for key in ("barriers", "walls"):
        kept = []
        for rail in r[key]:
            a, b = int(rail["from_m"] / step), min(len(line) - 1, int(rail["to_m"] / step))
            i, hand = np.arange(a, b + 1), 1 if rail["side"] == "right" else -1
            free = mouth.query(line[i, :2] + np.column_stack([along[i, 1], -along[i, 0]]) * hand * 4.6)[0] > 5.6
            if free.all():
                kept.append(rail)
                continue
            edge = np.flatnonzero(np.diff(np.r_[False, free, False].astype(int)))
            kept += [{**rail, "from_m": round(float((a + x) * step), 1), "to_m": round(float((a + y - 1) * step), 1)} for x, y in zip(edge[::2], edge[1::2]) if (y - x) * step > 6]
        r[key] = kept
    write(place, "route", r)

    dropped = {}
    for name, lists in (("features", ("buildings",)), ("bazaar", ("shops", "vehicles", "poles")), ("town", ("houses", "shops", "vehicles", "poles"))):
        data = read(place, name)
        for key in lists:
            had = data.get(key, [])
            data[key] = keep(had, (lambda b: b[:2]) if key == "buildings" else (lambda b: (b["e"], b["n"])), 8 if key in ("buildings", "houses") else 0)
            if key == "houses" and wide:
                data[key] = [h for h in data[key] if clear(h)]
            dropped[key] = dropped.get(key, 0) + len(had) - len(data[key])
        if "rivers" in data:
            data["rivers"] = split(data["rivers"], mine)
        write(place, name, data)
    me.lanes["rivers"] = split(me.lanes["rivers"], mine)
    write(place, "streets", me.lanes)
    (ROUTES / place / "border.bin").write_bytes(b"".join(g["own"].tobytes() for g in grids))
    write(place, "joins", {"joins": joins, "borders": [{k: g[k] for k in ("to", "west", "south", "cell", "size")} for g in grids]})
    print(place, "meets", ", ".join(f"{j['to']} (height {j['shift'][2]:+.2f} m)" for j in joins), "| given up:", dropped)


class Land:
    """The fine ground of a place."""
    def __init__(self, place):
        self.dir, self.index = ROUTES / place / "terrain", read(place, "terrain/index")
        self.tiles = {(t["east"], t["north"]): t for t in self.index["tiles"]}
        self.z = {}

    def grid(self, key):
        if key not in self.z:
            t = self.tiles[key]
            self.z[key] = t["base_m"] + np.fromfile(self.dir / t["file"], "<u2").reshape(t["size"], t["size"]) * .02
        return self.z[key]

    def heights(self, p):
        """Metres at points; nan where there is no fine ground."""
        out, cells = np.full(len(p), np.nan), np.floor(p / 512).astype(int)
        for c in np.unique(cells, axis=0):
            key = (int(c[0] * 512), int(c[1] * 512))
            if key not in self.tiles:
                continue
            k = (cells == c).all(1)
            z = self.grid(key)
            x, y = ((p[k] - key) / 512 * (len(z) - 1)).T
            i, j = x.astype(int).clip(0, len(z) - 2), y.astype(int).clip(0, len(z) - 2)
            u, v = x - i, y - j
            out[k] = (z[j, i] * (1 - u) + z[j, i + 1] * u) * (1 - v) + (z[j + 1, i] * (1 - u) + z[j + 1, i + 1] * u) * v
        return out

    def clear(self, place):
        """Lower the ground where it still reaches over the main road; the tiles changed."""
        road, open_ = place.at[place.way == 0], place.open[place.way == 0]
        along = np.gradient(road[:, :2], axis=0)
        along /= np.hypot(*along.T)[:, None]
        changed = set()
        for off in (-4.4, -2.2, 0, 2.2, 4.4) * 2:
            p = (road[:, :2] + off * np.column_stack([-along[:, 1], along[:, 0]]))[open_]
            over = self.heights(p) - road[open_, 2]
            cut = {}                                                          # the most any road point asks of a ground point
            for (e, n), h in zip(p[(over > 0) & (over < 1.5)], over[(over > 0) & (over < 1.5)]):
                key = (int(e // 512 * 512), int(n // 512 * 512))
                x, y = (int((v - k) / 512 * (len(self.grid(key)) - 1)) for v, k in zip((e, n), key))
                for spot in ((key, y, x), (key, y, x + 1), (key, y + 1, x), (key, y + 1, x + 1)):
                    cut[spot] = max(cut.get(spot, 0), h + .04)
            for (key, y, x), h in cut.items():
                self.grid(key)[y, x] -= h
                changed.add(key)
        return changed


def knit(all_):
    """Each place shaped the hills to its own road. Near a border both take one height, closest to that of the nearer road; houses keep their ground."""
    lands, shift = {p: Land(p) for p in all_}, {p: {} for p in all_}
    nets = {p: cKDTree(q.at[:, :2]) for p, q in all_.items()}
    for place, me in all_.items():
        file, raw = read(place, "joins"), np.fromfile(ROUTES / place / "border.bin", np.int8)
        homes = cKDTree([(h["e"], h["n"]) for h in read(place, "town")["houses"]] or [(1e9, 1e9)])
        at = 0
        for b in file["borders"]:
            own = raw[at:at + b["size"] ** 2].reshape(b["size"], -1) * 4.
            at += b["size"] ** 2
            j, it, (tw, ts) = next(j for j in file["joins"] if j["to"] == b["to"]), lands[b["to"]], (b["west"], b["south"])
            for key, t in lands[place].tiles.items():
                if not (tw - 512 < key[0] < tw + 2 * REACH and ts - 512 < key[1] < ts + 2 * REACH):
                    continue
                z, side = lands[place].grid(key), np.arange(t["size"]) * 512 / (t["size"] - 1)
                e, n = (v.ravel() for v in np.meshgrid(key[0] + side, key[1] + side))
                x, y = ((e - tw) / CELL).clip(0, b["size"] - 1.001), ((n - ts) / CELL).clip(0, b["size"] - 1.001)
                i, k = x.astype(int), y.astype(int)
                u, v = x - i, y - k
                d = (own[k, i] * (1 - u) + own[k, i + 1] * u) * (1 - v) + (own[k + 1, i] * (1 - u) + own[k + 1, i + 1] * u) * v
                rim = np.minimum(np.minimum(e - tw, tw + 2 * REACH - e), np.minimum(n - ts, ts + 2 * REACH - n))
                near = (abs(d) < KNIT) & (rim > 0)
                if not near.any():
                    continue
                p = np.column_stack([e, n])[near]
                q = carry(p - j["shift"][:2], -j["turn"], (0, 0))
                other = it.heights(q) + j["shift"][2]
                ours, theirs = ((net.query(at_)[0] - 6).clip(0) ** 2 for net, at_ in ((nets[place], p), (nets[b["to"]], q)))
                part = ours / np.maximum(ours + theirs, 1e-6) * smooth(((homes.query(p)[0] - 12) / 20).clip(0, 1)) * smooth((rim[near] / 300).clip(0, 1)) * smooth(1 - abs(d[near]) / KNIT) * ~np.isnan(other)
                full = np.zeros((2, z.size))
                move = np.nan_to_num(other - z.ravel()[near])
                part[(move < 0) & (ours < 100) & (ours <= theirs)] = 0           # the edge of the own road keeps its footing
                full[:, near] = move * part, part
                shift[place][key] = shift[place].get(key, 0) + full.reshape(2, *z.shape)
    for place, moved in shift.items():
        land, most = lands[place], 0
        for key, (move, part) in moved.items():
            move /= np.maximum(part, 1)                                      # where three places meet
            land.z[key], most = land.grid(key) + move, max(most, abs(move).max())
        cut = land.clear(all_[place])
        for key in moved.keys() | cut:
            t, z = land.tiles[key], land.z[key]
            t["base_m"] = round(float(np.floor(z.min())), 2)
            np.round((z - t["base_m"]) / .02).astype("<u2").tofile(land.dir / t["file"])
        write(place, "terrain/index", land.index)
        print(place, "ground knit in", len(moved), "tiles, by up to", round(float(most), 1), "m")


def picture(section, places):
    """The land of places that lie together, from above. Sections far from each other get one each."""
    corners, pictures = [], []
    for q in places:
        box = read(q["id"], "ground")["far"]
        image = np.array(Image.open(ROUTES / q["id"] / "ground-far.jpg"))
        pictures.append((q, box, image))
        corners.append(carry([(box["west"], box["south"]), (box["east"], box["south"]), (box["east"], box["north"]), (box["west"], box["north"])], q["at"][0], q["at"][1:]))
    low, high = np.concatenate(corners).min(0), np.concatenate(corners).max(0)
    fine = min(PIXEL, max(30, (high - low).max() / 1600))                    # small sections are seen from closer by
    w, h = np.ceil((high - low) / fine).astype(int)
    e, n = np.meshgrid(low[0] + (np.arange(w) + .5) * fine, high[1] - (np.arange(h) + .5) * fine)
    total, weight, share = np.zeros((h, w, 3)), np.full((h, w), 1e-6), np.zeros((h, w))
    for q, box, image in pictures:
        back = -q["at"][0]
        p = carry(np.column_stack([e.ravel() - q["at"][1], n.ravel() - q["at"][2]]), back, (0, 0))
        x, y = (p[:, 0] - box["west"]) / (box["east"] - box["west"]), (box["north"] - p[:, 1]) / (box["north"] - box["south"])
        k = np.minimum(np.minimum(x, 1 - x), np.minimum(y, 1 - y)).clip(0)
        inside = k > 0
        part = np.zeros((len(p), 3))
        part[inside] = image[(y[inside] * image.shape[0]).astype(int), (x[inside] * image.shape[1]).astype(int)]
        share = np.maximum(share, smooth(k / .08).reshape(h, w))
        k = (k ** 2).reshape(h, w)
        total += part.reshape(h, w, 3) * k[..., None]
        weight += k
    file = f"world-{section}.jpg"
    land = total / weight[..., None]
    dark = land[share > .5].mean()
    if dark < 60:                                                            # rainforest is nearly black from above
        land = 255 * (land / 255) ** (np.log(72 / 255) / np.log(dark / 255))
    seen = land * share[..., None] + np.array(LAND) * (1 - share[..., None])
    Image.fromarray(seen.clip(0, 255).astype(np.uint8)).save(ROUTES / file, quality=82)
    print(file, w, "x", h, (ROUTES / file).stat().st_size)
    return {"section": section, "file": file, "west": round(float(low[0])), "south": round(float(high[1] - h * fine)), "east": round(float(low[0] + w * fine)), "north": round(float(high[1]))}


def main(only=None):
    """only: a place that meets no other, done by itself; the rest stays as it is."""
    all_ = {p: Place(p) for p in ([only] if only else NEXT)}
    links, places = {}, []
    for name, p in all_.items():
        g, doors = p.graph(), {o: p.door(o) for o in NEXT[name]}
        links[name] = {}
        for o, d in doors.items():
            cost, before = dijkstra(g, directed=False, indices=d, return_predecessors=True)
            farthest = [x for x in doors.values() if np.hypot(*(p.at[x, :2] - p.at[d, :2])) > 100]
            goal = farthest[0] if farthest else int(np.flatnonzero(p.way == 0)[0])
            links[name][o] = {"lead": follow(before, d, goal), "to": {q: [float(cost[x]), follow(before, d, x)] for q, x in doors.items() if q != o}}
        turn, shift = rigid(p.crs, WORLD, p.at[::200, :2])
        thin = lambda path: [[round(float(v), 1) for v in p.at[i, :2]] for i in [*path[::20], path[-1]]]
        main_ = np.flatnonzero(p.way == 0)
        places.append({"id": name, "town": p.region["town"], **({"kind": p.region["kind"]} if "kind" in p.region else {}), "at": [round(turn, 7), round(float(shift[0]), 2), round(float(shift[1]), 2)],
                       "box": [round(float(v)) for v in (*p.at[:, :2].min(0), *p.at[:, :2].max(0))], "main": thin(main_), "sights": sights(name),
                       "doors": {o: {"at": [round(float(v), 1) for v in p.at[d]], "to": {q: [round(c), thin(path)] for q, (c, path) in links[name][o]["to"].items()}} for o, d in doors.items()}})
    kept, old = (json.loads((ROUTES / f).read_text()) if only else {} for f in ("names.json", "world.json"))
    (ROUTES / "names.json").write_text(json.dumps({**kept, **{name: names(name) for name in all_}}, ensure_ascii=False, separators=(",", ":")))
    for name in all_:
        join(name, all_, links)
    if not only:
        knit(all_)
    pictures = [picture(sec["id"], [q for q in places if q["id"] in sec["places"]]) for sec in INDEX["sections"] if not only or only in sec["places"]]
    if only:
        places = [q for q in old["places"] if q["id"] != only] + places
        pictures = [q for q in old["pictures"] if q["section"] != pictures[0]["section"]] + pictures
    (ROUTES / "world.json").write_text(json.dumps({"pictures": pictures, "places": places}, ensure_ascii=False, separators=(",", ":")))
    print("world", (ROUTES / "world.json").stat().st_size)


if __name__ == "__main__":
    level() if sys.argv[1:] == ["level"] else main(*sys.argv[1:])
