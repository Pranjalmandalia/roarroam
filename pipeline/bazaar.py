"""Shopfronts, roadside stalls, parked vehicles and power lines around Palchan.

Shop names come only from OpenStreetMap. Everything the map does not have is marked "generated": true.
"""
import json
import numpy as np
from scipy.spatial import cKDTree
from common import OUT, half_widths, load_osm, to_local
from features import Ground

# Per road, in metres along it. busy: roadside stalls here. fronts: buildings that face the road get a shopfront.
# parking: from, to, how full. rows: open shops seen in a photo (side, start, widths).
MAIN = dict(busy=[(8600, 9780)], fronts=[(7000, 13000), (33700, 34400)], parking=[(8450, 9900, .5), (12150, 12950, .22), (33880, 34330, .5)], poles=[(7300, 11300)],
            rows=[(-1, 9058, (4.6, 5.4, 4.2, 5.0)), (1, 9078, (6.0, 4.4))])          # km 9.05, Palchan
HIGHWAY = dict(near={"Solang Valley": 420, "Sissu": 380}, front=900)                   # stalls this far, and shopfronts this far, around these places
KINDS = ("shop", "amenity", "tourism")
SELLS = {"restaurant", "cafe", "fast_food", "general", "convenience", "supermarket", "bakery"}


def dress(route, half, plan, rng):
    """Shops, vehicles and poles beside one road. Takes its barriers away from shop doors."""
    p, step = np.array(route["points"]), route["step_m"]
    t = np.gradient(p[:, :2], axis=0)
    t /= np.hypot(*t.T)[:, None]
    right = np.column_stack([t[:, 1], -t[:, 0]])
    tree, ground = cKDTree(p[:, :2]), Ground()
    buildings = json.loads((OUT / "features.json").read_text())["buildings"]
    b = np.array(buildings)
    centres = cKDTree(b[:, :2])

    def inside(q, gap=0.):
        """Building that covers a point, or None."""
        for k in centres.query_ball_point(q, 45):
            a, d = b[k, 4], q - b[k, :2]
            if abs(d @ [np.cos(a), np.sin(a)]) < b[k, 2] / 2 + gap and abs(d @ [-np.sin(a), np.cos(a)]) < b[k, 3] / 2 + gap:
                return k
        return None

    # Named shops, cafes and guest houses on the map.
    nodes, ways = load_osm()
    named = []
    for kind, items in (("node", nodes), ("way", ways)):
        for key, o in items.items():
            g = o.get("tags", {})
            what = next((g[k] for k in KINDS if k in g), None)
            if not what or what in ("viewpoint", "toilets", "parking", "information", "attraction", "picnic_site", "atm", "police") or not g.get("name"):
                continue
            ll = [nodes[i] for i in o["nodes"] if i in nodes] if kind == "way" else [o]
            if not ll:
                continue
            q = np.mean(to_local([v["lat"] for v in ll], [v["lon"] for v in ll]), 0)
            d, i = tree.query(q)
            if d < 32 and any(a < i * step < z for a, z in plan["fronts"]):
                k = inside(q, 6)
                named.append(dict(name=g["name"], what=what, i=int(i), k=k, q=q, osm=f"{kind}/{key}"))
    by_building = {}
    for m in named:
        if m["k"] is not None:
            by_building.setdefault(m["k"], m)

    shops, taken = [], []          # taken = (side, from, to) along the road
    for k, (e, n, l, d, a, *_rest) in enumerate(buildings):
        dist, i = tree.query([e, n])
        s, m = i * step, by_building.get(k)
        if dist > 30 or not any(x < s < y for x, y in plan["fronts"]):
            continue
        out = p[i, :2] - [e, n]
        ax = np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]])
        c = np.array([ax[0] @ out, ax[1] @ out]) / np.hypot(*out)
        j = int(np.argmax(np.abs(c)))
        normal, wide, deep = ax[j] * np.sign(c[j]), (d, l)[j], (l, d)[j]
        front = np.array([e, n]) + normal * deep / 2
        j2 = tree.query(front)[1]
        gap, z = np.hypot(*(p[j2, :2] - front)) - half[j2], ground.at(*(front + normal * .8))
        if z is None or gap < 1.2 or not m and (gap > 14 or abs(z - p[j2, 2]) > 2.2 or rng.random() < .15):
            continue
        shops.append(dict(e=front[0], n=front[1], h=z, yaw=np.arctan2(normal[0], normal[1]), width=min(wide, 14), depth=0,
                          name=m and m["name"], what=m["what"] if m else None, osm=m and m["osm"], generated=not m))
        side = 1 if (front - p[j2, :2]) @ right[j2] > 0 else -1
        if gap < 6:
            taken.append((side, j2 * step - wide / 2 - 1, j2 * step + wide / 2 + 1))

    def stall(s, side, w, name=None, what=None, osm=None):
        i = int(round(s / step))
        off = half[i] + 2.35 + rng.random() * .5
        front = p[i, :2] + right[i] * side * off
        for u in (-w / 2 - .3, w / 2 + .3):
            for v in (0, 2.4):
                q = front + t[i] * u + right[i] * side * v
                z = ground.at(*q)
                if inside(q, .5) is not None or z is None or not -4 < z - p[i, 2] < 5:
                    return False
        x = -right[i] * side
        shops.append(dict(e=front[0], n=front[1], h=p[i, 2] - .12, yaw=np.arctan2(x[0], x[1]), width=w, depth=2.4,
                          name=name, what=what, osm=osm, generated=name is None))
        taken.append((side, s - w / 2 - .4, s + w / 2 + .4))
        return True

    free = lambda side, a, z: all(q != side or z < x or a > y for q, x, y in taken)
    bridge = lambda s: any(g["from_m"] - 12 < s < g["to_m"] + 12 for g in plan["closed"])
    lost = [m["name"] for m in named if m["k"] is None or by_building[m["k"]] is not m]
    for side, s, widths in plan["rows"]:
        for w in widths:
            stall(s + w / 2, side, w)
            s += w + .4
    for side, (first, last) in ((d, b) for b in plan["busy"] for d in (-1, 1)):
        s, run = first, 0
        while s < last:
            if run <= 0:
                s += rng.uniform(22, 95)
                run = int(rng.integers(2, 6))
            w = rng.uniform(3.2, 6.2)
            if free(side, s, s + w) and not bridge(s):
                stall(s + w / 2, side, w)
            s += w + .5
            run -= 1

    # Rails would block the shop doors.
    left = {-1: "left", 1: "right"}
    kept = []
    for r in route["barriers"]:
        spans = [(r["from_m"], r["to_m"])]
        for q, x, y in taken:
            if left[q] == r["side"]:
                spans = [c for a, z in spans for c in ((a, min(z, x - 1)), (max(a, y + 1), z)) if c[1] - c[0] > 6]
        kept += [{**r, "from_m": round(a, 1), "to_m": round(z, 1)} for a, z in spans]
    route["barriers"] = kept

    vehicles = []
    for a, z, busy in plan["parking"]:
        for side in (-1, 1):
            s = a + rng.uniform(0, 15)
            while s < z:
                kind = str(rng.choice(["hatch", "jeep", "van", "pickup"], p=[.42, .32, .12, .14]))
                long = {"hatch": 3.6, "jeep": 4.4, "van": 5.4, "pickup": 4.8}[kind]
                i = int(s / step)
                q = p[i, :2] + right[i] * side * (half[i] + 1.5)
                railed = any(r["side"] == left[side] and r["from_m"] - 4 < s < r["to_m"] + 4 for r in kept)
                turn = np.arccos(np.clip(t[i] @ t[min(i + 6, len(t) - 1)], -1, 1))
                if rng.random() < busy and free(side, s - long / 2, s + long / 2) and not railed and not bridge(s) and inside(q, 1.3) is None and turn < .35:
                    way = t[i] * (-side if rng.random() < .85 else side)        # traffic keeps left, so parked cars face that way
                    vehicles.append(dict(kind=kind, e=q[0], n=q[1], h=p[i, 2] - .17, yaw=np.arctan2(way[0], way[1]) + rng.normal(0, .035),
                                         pitch=float(np.arcsin(np.clip((p[i+1, 2] - p[i-1, 2]) / (2 * step), -.2, .2)) * np.sign(way @ t[i])), generated=True))
                s += long + rng.uniform(.9, 16)

    poles = []
    for s, last in plan["poles"]:
        while s < last:
            for shift in (0, 5, -5, 9, -9):
                i = int((s + shift) / step)
                q = p[i, :2] + right[i] * (half[i] + 2.05)
                z = ground.at(*q)
                if free(1, s + shift - .6, s + shift + .6) and inside(q, .6) is None and not bridge(s + shift) and z is not None:
                    poles.append(dict(e=q[0], n=q[1], h=min(z, p[i, 2]), generated=True))
                    break
            s += 38
    print(f"  {route.get('name')}: {len(shops)} shopfronts, {len(vehicles)} vehicles; named:", ", ".join(o["name"] for o in shops if o["name"]), "| no building on the map:", ", ".join(lost) or "none")
    return shops, vehicles, poles


def main():
    rng = np.random.default_rng(21)
    route, lanes = (json.loads((OUT / f).read_text()) for f in ("route.json", "streets.json"))
    got = [dress(route, half_widths(np.arange(len(route["points"])) * route["step_m"]), {**MAIN, "closed": [g for g in route["segments"] if g.get("bridge") == "yes"]}, rng)]
    for st in lanes["streets"]:
        if st["kind"] == "highway" and not st.get("through"):      # town.py dresses the village road
            at = {q["name"]: q["at_m"] for q in st["places"]}
            around = lambda far: [(at[k] - v, at[k] + v) for k, v in far.items()]
            busy = around(HIGHWAY["near"])
            got.append(dress(st, np.full(len(st["points"]), st["width_m"] / 2), dict(busy=busy, fronts=around({k: HIGHWAY["front"] for k in HIGHWAY["near"]}),
                             parking=[(a, z, .4) for a, z in busy], poles=busy, rows=[], closed=st["bridges"] + st["tunnels"]), rng))
    shops, vehicles, poles = (sum((g[k] for g in got), []) for k in range(3))
    for f, d in (("route.json", route), ("streets.json", lanes)):
        (OUT / f).write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")))

    def tidy(o):
        return {k: round(float(v), 3 if k in ("yaw", "pitch") else 2) if isinstance(v, (float, np.floating)) else v for k, v in o.items() if v is not None}
    (OUT / "bazaar.json").write_text(json.dumps({
        "source": "Shop names, and buildings with depth 0, are from OpenStreetMap. Items marked generated are invented to fill the scene.",
        "shops": [tidy(o) for o in shops], "vehicles": [tidy(o) for o in vehicles], "poles": [tidy(o) for o in poles]},
        ensure_ascii=False, separators=(",", ":")))
    print(len(shops), "shopfronts,", sum(o["depth"] > 0 for o in shops), "of them generated stalls,", len(vehicles), "vehicles,", len(poles), "poles")


if __name__ == "__main__":
    main()
