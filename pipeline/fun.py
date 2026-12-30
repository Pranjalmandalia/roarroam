"""Joke boards and food stops for every road, in town and out. All invented, and kept apart from the map's signs.

Runs after town.py. Stops and boards stand near each start point first, then spread evenly over the rest, on level ground
clear of mapped buildings, bridges and rivers. Buildings, vehicles and poles that were only filled in make way for them.
"""
import json
from itertools import cycle
import numpy as np
from scipy.spatial import cKDTree
from common import OUT, R, half_widths, load_osm, to_local
from features import Ground

TOWN_STOP, TOWN_BOARD = getattr(R, "TOWN_STOP", 420), getattr(R, "TOWN_BOARD", 230)        # metres between neighbours in town
ROAD_STOP, ROAD_BOARD = getattr(R, "ROAD_STOP", 8000), getattr(R, "ROAD_BOARD", 1800)      # and along the main road
STALL, BOARD = (3.9, 1.5, 2.3), (1.15, .3, 1.5)         # half length, half depth, distance of the middle from the road edge
# ~ is a space that never breaks. Shared out over all other boards, the same one never close to itself.
JOKES = [
    ["Parking here is harder than", "a shortlist on Day~Zero."], ["Cold call ahead.", "It is 4~degrees."], ["No honking. The professor", "is still on slide~3."],
    ["Narrow lane. Please align", "with stakeholders."], ["Steep road. Sunk costs", "roll downhill."], ["Your attendance here is", "100%. For once."],
    ["Shawl prices: a live case", "study in anchoring."], ["One more caf\u00e9 and you can", "call it fieldwork."], ["Group project rule: one", "rides, four take selfies."],
    ["Bargain like procurement.", "Tip like an alum."], ["Weak Wi-Fi. Network", "with people instead."], ["Buffer time is not a", "strategy. Slow down."],
    ["This view needs no", "executive summary."], ["Peep peep, don't sleep.", "This is not a 9~am class."], ["Overtaking here", "has negative NPV."],
    ["Drive slow. Your CGPA", "already crashed."], ["Deadline extended.", "Take the scenic route."], ["Keep left. Circle back", "on the next bend."], *R.JOKES,
]
if getattr(R, "ONLY_JOKES", False):
    JOKES = R.JOKES
# What a stop serves. look tells the game which plate to build.
DISHES = {
    "maggi": {"name": "Maggi", "look": "noodles", "menu": ["Plain Maggi", "Cheese Maggi", "Case-study Maggi", "(no right answer)", "Chai"],
              "serve": "Hot Maggi in the hills. Press F to eat.", "done": "Plate cleared. Return on Maggi: infinite.",
              "bites": ["Bite 1: hypothesis forming.", "Bite 2: the data supports more Maggi.", "Bite 3: synergy with chai identified.",
                        "Bite 4: diminishing returns not yet observed.", "Bite 5: sunk cost, so finish it."]},
    "momos": {"name": "momos", "look": "dumplings", "menu": ["Veg momos", "Paneer momos", "Group-project momos", "(one does the work)", "Chai"],
              "serve": "Six hot momos, zero case prep. Press F to eat.", "done": "All six gone. Portfolio fully liquidated.",
              "bites": ["Momo 1: strong opening position.", "Momo 2: market share growing.", "Momo 3: the red chutney was not priced in.",
                        "Momo 4: half your team wants one. Decline.", "Momo 5: exit strategy forming."]},
    "thukpa": {"name": "thukpa", "look": "soup", "menu": ["Veg thukpa", "Egg thukpa", "Liquidity thukpa", "(mostly current assets)", "Chai"],
               "serve": "Thukpa, served hot and liquid. Press F to eat.", "done": "Bowl empty. Liquidity crisis averted.",
               "bites": ["Spoon 1: warmth is trickling down.", "Spoon 2: noodles fully vested.", "Spoon 3: your nose is now a leading indicator.",
                         "Spoon 4: strong cash flow, mostly broth.", "Spoon 5: approaching the bottom line."]},
    "siddu": {"name": "siddu", "look": "siddu", "menu": ["Siddu with ghee", "Walnut siddu", "First-mover siddu", "(steamed, not disrupted)", "Chai"],
              "serve": "Siddu with ghee, a true local advantage. Press F to eat.", "done": "Siddu finished. Core competency confirmed.",
              "bites": ["Piece 1: excellent fundamentals.", "Piece 2: the ghee is doing the heavy lifting.", "Piece 3: hard for competitors to copy.",
                        "Piece 4: walnut found. Upside surprise.", "Piece 5: no plans to diversify."]},
    "paratha": {"name": "aloo paratha", "look": "paratha", "menu": ["Aloo paratha", "Gobi paratha", "Pie-chart paratha", "(six equal segments)", "Chai"],
                "serve": "Aloo paratha, cut like a pie chart. Press F to eat.", "done": "All segments captured. Total market: eaten.",
                "bites": ["Slice 1: low-hanging fruit, but potato.", "Slice 2: butter is a moat.", "Slice 3: halfway. Mid-term review.",
                          "Slice 4: segment four is the most profitable.", "Slice 5: one slice short of a monopoly."]},
    "rajma": {"name": "rajma chawal", "look": "rice", "menu": ["Rajma chawal", "Extra ghee", "Mess-food benchmark", "(exceeds expectations)", "Chai"],
              "serve": "Rajma chawal, better than the mess. Press F to eat.", "done": "Plate cleared. Nap is now the critical path.",
              "bites": ["Spoon 1: beats the benchmark.", "Spoon 2: rice and rajma, a merger that worked.", "Spoon 3: scaling nicely.",
                        "Spoon 4: capacity constraints ahead.", "Spoon 5: consensus reached. Finish it."]},
}
# Made-up stalls, and what each is good at.
STALLS = [("Case Method Maggi Point", "maggi"), ("Blue Ocean Momos", "momos"), ("Pivot Point Parathas", "paratha"), ("Long Tail Thukpa", "thukpa"), ("Dean's List Dhaba", "rajma"),
          ("Core Competency Siddu", "siddu"), ("Night Canteen, Himalaya Branch", "maggi"), ("Cold Call Chai & Thukpa", "thukpa"), ("Free Cash Flow Dhaba", "rajma"), ("Two by Two Momos", "momos"),
          ("Porter's Five Parathas", "paratha"), ("Day Zero Dhaba", "maggi"), ("First Mover Siddu", "siddu"), ("Sunk Cost Snacks", "maggi"), ("Elevator Pitch Eatery", "thukpa"),
          ("Relative Grading Rajma", "rajma"), ("Quorum Momo Corner", "momos"), ("Guesstimate Parathas", "paratha"),
          ("Annual Appraisal Siddu", "siddu"), ("Stakeholder Snacks", "maggi"), ("Bottom Line Broth", "thukpa"), ("Work From Hills Café", "maggi"), ("Bell Curve Bhojanalaya", "rajma"), ("Vertical Integration Momos", "momos"),
          ("Apple Season Parathas", "paratha"), ("Pine Cone Café", "maggi"), ("Second Gear Dhaba", "rajma"), ("Low Fuel High Chai", "maggi"), ("Hairpin Siddu House", "siddu"), ("Horn OK Momos", "momos"),
          ("Cloud Nine Thukpa", "thukpa"), ("Pahadi Lunch Break", "rajma"), ("Milestone Maggi", "maggi"), ("Deodar Dhaba", "rajma"), ("Off Site Siddu", "siddu"), ("Handbrake Parathas", "paratha"),
          ("Last Bend Broth", "thukpa"), ("Exit Interview Eatery", "momos"), ("Mist & Momos", "momos"), ("Out of Office Café", "maggi")]
if hasattr(R, "DISHES"):                    # a place with a kitchen of its own
    DISHES, STALLS = R.DISHES, R.STALLS
# Real places to eat, from OpenStreetMap: a stop stands by their door and takes their name.
EATERIES, DOOR, REAL_GAP = {"cafe", "restaurant", "fast_food", "dhaba"}, 24, 110


def inside(q, box, grow=0.):
    """Which of the points q lie in a box (east, north, half width, half depth, sin, cos of the way it faces)."""
    x, y, w, d, s, c = box
    a, b = q[:, 0] - x, q[:, 1] - y
    return (np.abs(a * c - b * s) < w + grow) & (np.abs(a * s + b * c) < d + grow)


def footprint(q, along, right, size, grow=0.):
    u, v = np.meshgrid(np.linspace(-size[0] - grow, size[0] + grow, 9), np.linspace(-size[1] - grow, size[1] + grow, 4))
    return q + u.reshape(-1, 1) * along + v.reshape(-1, 1) * right


class World:
    """Every road, and everything that can stand in the way beside it."""
    def __init__(self, route, lanes, town, bazaar, buildings):
        self.ground, self.town, self.bazaar = Ground(), town, bazaar
        p = np.array(route["points"])
        self.roads = {None: (p, route["step_m"], half_widths(np.arange(len(p)) * route["step_m"]))}
        self.closed = {None: [(b["from_m"], b["to_m"], None) for b in route["segments"] if b.get("bridge")] + [(b["from_m"] - 50, b["to_m"] + 50, None) for b in route.get("tunnels", [])] + [(b["from_m"], b["to_m"], b["side"]) for b in route["barriers"] + route["walls"]]}
        for k, s in enumerate(lanes["streets"]):
            self.roads[k] = (np.array(s["points"]), s["step_m"], np.full(len(s["points"]), s["width_m"] / 2))
            self.closed[k] = [(b["from_m"], b["to_m"], None) for b in s["bridges"]] + [(b["from_m"] - 50, b["to_m"] + 50, None) for b in s.get("tunnels", [])] + [(b["from_m"], b["to_m"], b["side"]) for b in s["walls"] + s["barriers"]]
        self.way = {}
        for k, (p, _, _) in self.roads.items():
            v = np.gradient(p[:, :2], axis=0)
            self.way[k] = v / np.maximum(np.hypot(*v.T), 1e-6)[:, None]
        self.near_road = cKDTree(np.concatenate([p[:, :2] for p, _, _ in self.roads.values()]))
        self.road_half = np.concatenate([h for _, _, h in self.roads.values()])
        water = np.array([[*q[:2], r["width"] / 2] for r in lanes["rivers"] for q in r["points"]] or [[1e6, 1e6, 0]])
        self.water, self.water_half = cKDTree(water[:, :2]), water[:, 2]
        fixed = [(h["e"], h["n"], h["width"] / 2, h["depth"] / 2, np.sin(h["yaw"]), np.cos(h["yaw"])) for h in town["houses"] if not h["generated"]]
        fixed += [(b[0], b[1], b[2] / 2, b[3] / 2, -np.sin(b[4]), np.cos(b[4])) for b in buildings]
        fixed += [(s["e"], s["n"], s["width"] / 2, 2.5, np.sin(s["yaw"]), np.cos(s["yaw"])) for f in (town, bazaar) for s in f["shops"] if not s["generated"]]
        fixed += [(m["e"], m["n"], m.get("length", 15) if m["kind"] in ("fort", "courthouse", "museum") else 15, m.get("depth", 15) if m["kind"] in ("fort", "courthouse", "museum") else 15, m.get("angle") or 0, 1) for m in town["marks"]]
        self.fixed, self.fixed_at = fixed, cKDTree([f[:2] for f in fixed])
        self.filled = [h for h in town["houses"] if h["generated"]]
        self.filled_at = cKDTree([[h["e"], h["n"]] for h in self.filled])

    def spot(self, road, i, side, size):
        """Middle of a stall or board beside point i, with its directions, or None where it does not fit."""
        p, step, half = self.roads[road]
        s, sign = i * step, 1 if side == "right" else -1
        if any(a - 9 < s < b + 9 and x in (None, side) for a, b, x in self.closed[road]):
            return None
        along = self.way[road][i]
        right = np.array([along[1], -along[0]])
        q = p[i, :2] + right * sign * (half[i] + size[2])
        f = footprint(q, along, right, size)
        d, j = self.near_road.query(f)
        w, m = self.water.query(f)
        if (d < self.road_half[j] + .35).any() or (w < self.water_half[m] + 1.5).any():
            return None
        lie = [self.ground.at(*c) for c in f[[0, 4, 8, 27, 31, 35]]]
        if any(z is None or not -.85 < z - p[i, 2] < .22 for z in lie):
            return None
        if any(inside(f, self.fixed[k], .4).any() for k in self.fixed_at.query_ball_point(q, 32)):
            return None
        return q, along, right

    def crowd(self, at, size):
        """Filled-in houses that would have to go."""
        q, along, right = at
        f = footprint(q, along, right, size, .5)
        return [self.filled[k] for k in self.filled_at.query_ball_point(q, 32) if inside(f, box(self.filled[k]), .3).any()]


def box(h):
    return h["e"], h["n"], h["width"] / 2, h["depth"] / 2, np.sin(h["yaw"]), np.cos(h["yaw"])


def spread(options, taken, gap, starts, ahead):
    """Pick well-spaced options: one by each start point, then always the one furthest from those already picked."""
    picked, xy = [], np.array([o["q"] for o in options])
    if not len(xy):
        return picked
    cost = np.array([o["cost"] for o in options])
    near = np.full(len(xy), 1e9)
    for t in taken:
        near = np.minimum(near, np.hypot(*(xy - t).T))

    def take(k):
        picked.append(options[k])
        near[:] = np.minimum(near, np.hypot(*(xy - xy[k]).T))
    for s in starts:
        d = np.hypot(*(xy - s).T)
        good = (d > ahead[0]) & (d < ahead[1]) & (near > gap * .4)
        if good.any():
            take(int(np.argmin(np.where(good, d + cost, 1e9))))
    while near.max() > gap:
        take(int(np.argmax(np.where(near > gap, np.minimum(near, gap * 2) - cost, -1e9))))
    return picked


def fill(rows, picked, road, gap, along):
    """Add options along one long road, always in the middle of its longest stretch without any."""
    along = along + [o["at_m"] for o in picked if o["road"] == road]
    while rows:
        far = [min([abs(o["at_m"] - a) for a in along], default=1e6) - o["cost"] for o in rows]
        k = int(np.argmax(far))
        if far[k] < gap * .6:
            break
        picked.append(rows[k])
        along.append(rows[k]["at_m"])


def main():
    read = lambda f: json.loads((OUT / f).read_text())
    route, lanes, town, bazaar = read("route.json"), read("streets.json"), read("town.json"), read("bazaar.json")
    signs = read("signs.json")["signs"]
    world = World(route, lanes, town, bazaar, read("features.json")["buildings"])
    long = [k for k, s in enumerate(lanes["streets"]) if s["kind"] == "highway"]
    starts = [world.roads[p["street"]][0][int(p["at_m"] / world.roads[p["street"]][1]), :2] for p in town["spots"]] or [np.array(route["points"][0][:2])]
    main_p, step, _ = world.roads[None]
    streets = [k for k in world.roads if k is not None and k not in long]
    in_town = cKDTree(np.concatenate([world.roads[k][0][:, :2] for k in streets])).query(main_p[:, :2])[0] < 150

    real = [dict(name=o["name"], q=np.array([o["e"], o["n"]]) + out * np.array([np.sin(o["yaw"]), np.cos(o["yaw"])]))
            for o, out in [(h, h["depth"] / 2) for h in town["houses"]] + [(s, 0) for s in bazaar["shops"]] if o.get("name") and o.get("what") in EATERIES]
    nodes, _ = load_osm()                                   # and the ones on the highway, which have no building on the map
    ids = [n for n in nodes.values() if n.get("tags", {}).get("name") and n["tags"].get("amenity") in EATERIES]
    known = {o["name"] for o in real} | {h.get("name") for h in town["houses"]}
    real += [dict(name=n["tags"]["name"], q=q) for n, q in zip(ids, to_local([n["lat"] for n in ids], [n["lon"] for n in ids])) if n["tags"]["name"] not in known]
    doors = cKDTree([o["q"] for o in real])

    def eatery(q):
        """The closest real place to eat, if its door is right here."""
        d, k = doors.query(q)
        return real[k]["name"] if d < DOOR and len(real[k]["name"]) < 30 else None

    def options(roads, size, every, straight):
        out = []
        for road in roads:
            p, st, _ = world.roads[road]
            w, back = world.way[road], max(1, int(14 / st))
            for i in range(int(12 / st), len(p) - int(12 / st), max(1, int(every / st))):
                if road is None and in_town[i]:
                    continue
                for side in ("left", "right"):
                    k = i - back if side == "left" else i + back
                    if straight and not (0 <= k < len(p) and w[k] @ w[i] > .97):          # readable on the way up to it
                        continue
                    at = world.spot(road, i, side, size)
                    if at:
                        out.append(dict(road=road, at_m=round(float(i * st), 1), side=side, q=at[0], at=at, size=size, name=size is STALL and eatery(at[0]) or None))
                        out[-1]["cost"] = 45. * len(world.crowd(at, size)) - (260 if out[-1]["name"] else 0)
        return out

    # Food stops
    def fixed(at_m):
        i = int(at_m / step)
        a = world.way[None][i]
        r = np.array([a[1], -a[0]])
        q = main_p[i, :2] - r * (world.roads[None][2][i] + STALL[2])
        return dict(road=None, at_m=at_m, side="left", q=q, at=(q, a, r), size=STALL, name=eatery(q))
    stops = [fixed(s) for s in R.STOPS_AT]
    rows = options(streets, STALL, 5, False)
    for o in sorted((o for o in rows if o["name"]), key=lambda o: min(np.hypot(*(o["q"] - s)) for s in starts)):       # real places first
        if all(np.hypot(*(o["q"] - s["q"])) > REAL_GAP and o["name"] != s["name"] for s in stops):
            stops.append(o)
    stops += spread([o for o in rows if not o["name"]], [s["q"] for s in stops], TOWN_STOP, starts, (22, 170))
    for road in [None, *long]:
        rows = options([road], STALL, 24, False)
        if road is not None:                              # one at each village and sight of the highway first
            for place in lanes["streets"][road]["places"]:
                near = [o for o in rows if 30 < abs(o["at_m"] - place["at_m"]) < 450 and all(o["road"] != s["road"] or abs(o["at_m"] - s["at_m"]) > 900 for s in stops)]
                if near:
                    stops.append(min(near, key=lambda o: abs(o["at_m"] - place["at_m"]) + o["cost"]))
        fill(rows, stops, road, ROAD_STOP, [0.])
    seen, spare, kinds_ = set(), cycle(STALLS), list(DISHES)
    for n, s in enumerate(stops):
        s["real"] = bool(s["name"]) and s["name"] not in seen
        if s["real"]:
            low = s["name"].lower()
            s["dish"] = next((k for k in kinds_ if k in low), kinds_[n % len(kinds_)])
        else:
            s["name"], s["dish"] = next(spare)
        seen.add(s["name"])

    # Boards: the written ones first
    kinds = {"hairpin": ("hairpin_left", "hairpin_right"), "bend": ("bend_left", "bend_right", "series_of_bends"), "steep": ("steep_ascent",)}
    parked = cKDTree([[o["e"], o["n"]] for k in ("shops", "vehicles") for o in bazaar[k]] or [[1e6, 1e6]])
    busy = [s["at_m"] for s in signs if "street" not in s] + [s["at_m"] for s in stops if s["road"] is None]
    boards, t = [], world.way[None]
    for km, text, before in R.BOARDS:
        want = km * 1000
        if before:                                       # stand 25 m before the matching road sign nearest to the wanted place
            want = min((s["at_m"] for s in signs if "street" not in s and s["type"] in kinds[before]), key=lambda a: abs(a - want)) - 25
        for shift in sorted(range(-300, 301, 4), key=abs):
            s = want + shift
            i = int(s / step)
            if not 0 < i < len(main_p) - 40:
                continue
            q = main_p[i, :2] - np.array([t[i, 1], -t[i, 0]]) * (world.roads[None][2][i] + 2)
            if t[i - 15] @ t[i] > .985 and min(abs(s - b) for b in busy) > 18 and parked.query(q)[0] > 9:
                break
        else:
            raise SystemExit(f"no room for a board near km {km}")
        busy.append(s)
        boards.append(dict(road=None, at_m=round(float(s), 1), side="left", q=q, lines=text))
    # then the rest
    for road in [None, *long]:
        busy = [s["at_m"] for s in signs if s.get("street") == road] + [s["at_m"] for s in stops + boards if s["road"] == road]
        rows = [o for o in options([road], BOARD, 20, True) if o["cost"] == 0 and parked.query(o["q"])[0] > 6 and min(abs(o["at_m"] - b) for b in busy) > 25]
        fill(rows, boards, road, ROAD_BOARD, [])
    clear = [o for o in options(streets, BOARD, 6, True) if min(np.hypot(*(o["q"] - s["q"])) for s in stops) > 14]
    boards += spread(clear, [b["q"] for b in boards], TOWN_BOARD, starts, (18, 130))
    told = [b for b in boards if "lines" in b]
    use = {json.dumps(j): 0 for j in JOKES}
    for b in boards:
        if "lines" not in b:
            apart = lambda j: min([np.hypot(*(b["q"] - o["q"])) for o in told if o["lines"] == j], default=1e9)
            b["lines"] = max(JOKES, key=lambda j: (min(apart(j), 900), -use[json.dumps(j)]))
            use[json.dumps(b["lines"])] += 1
            told.append(b)

    # Filled-in things make way.
    gone = 0
    for o in stops + [b for b in boards if "at" in b]:
        homes = {id(h) for h in world.crowd(o["at"], o["size"])}
        f = footprint(*o["at"], o["size"], .6)
        lost = [box(h) for h in town["houses"] if id(h) in homes]
        town["houses"] = [h for h in town["houses"] if id(h) not in homes]
        gone += len(homes)
        room = 10 if o["size"] is STALL else 3.5
        for data in (town, bazaar):
            data["shops"] = [s for s in data["shops"] if not s["generated"] or not (
                inside(f, (s["e"], s["n"], s["width"] / 2, 2.2, np.sin(s["yaw"]), np.cos(s["yaw"])), .3).any()
                or any(inside(np.array([[s["e"], s["n"]]]), b, 1.5)[0] for b in lost))]
            data["vehicles"] = [v for v in data["vehicles"] if np.hypot(v["e"] - o["q"][0], v["n"] - o["q"][1]) > room]
            data["poles"] = [p for p in data["poles"] if np.hypot(f[:, 0] - p["e"], f[:, 1] - p["n"]).min() > 1.2]

    def place(o):
        return {**({} if o["road"] is None else {"street": o["road"]}), "at_m": o["at_m"], "side": o["side"]}
    dump = lambda f, d, **k: (OUT / f).write_text(json.dumps(d, ensure_ascii=False, **k))
    dump("fun.json", {"note": "Jokes and stalls made up for the game. Not real signs or shops, not from any map or road authority.", "dishes": DISHES,
        "signs": [{"type": "fun", **place(b), "lines": b["lines"], "source": "generated"} for b in boards],
        "stops": [{**place(s), "name": s["name"], "real": s["real"], "dish": s["dish"], "source": "name from OpenStreetMap, menu made up" if s["real"] else "generated"} for s in stops]}, indent=1)
    dump("town.json", town, separators=(",", ":"))
    dump("bazaar.json", bazaar, separators=(",", ":"))
    count = lambda l: (sum(o["road"] in streets for o in l), sum(o["road"] not in streets for o in l))
    print("  real names:", ", ".join(s["name"] for s in stops if s["real"]))
    print("  made up:", ", ".join(s["name"] for s in stops if not s["real"]))
    print("food stops: %d in town, %d on the long roads | joke boards: %d in town, %d on the long roads" % (*count(stops), *count(boards)), "|", gone, "filled-in houses made way")
    for p, s in zip(town["spots"], starts):
        print(" ", p["name"], "| nearest stop %.0f m, nearest board %.0f m" % tuple(min(np.hypot(*(o["q"] - s)) for o in l) for l in (stops, boards)))


if __name__ == "__main__":
    main()
