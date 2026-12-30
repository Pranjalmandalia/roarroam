"""Find the road in OpenStreetMap, fit a smooth line and a believable height profile."""
import heapq
import json
import numpy as np
from scipy.linalg import solveh_banded
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
from common import (Dem, LAT0, LOCAL, LON0, MAX_GRADE, MIN_RADIUS, OUT, R, STEP,
                    chainage, load_osm, to_local, to_lonlat)

SHORT_BORE, LONG_BRIDGE = 40, 100                      # metres
MAIN = {"trunk", "primary", "secondary", "tertiary", *getattr(R, "ALSO", ())}  # keeps the route off back lanes


def find_route(nodes, ways):
    ids = {n for w in ways.values() if w.get("tags", {}).get("highway") in MAIN for n in w["nodes"]}
    ids = [i for i in ids if i in nodes]
    xy = dict(zip(ids, to_local([nodes[i]["lat"] for i in ids], [nodes[i]["lon"] for i in ids])))
    graph, highway = {}, set()
    for w in ways.values():
        t = w.get("tags", {})
        if t.get("highway") not in MAIN or t.get("motor_vehicle") == "no":
            continue
        for a, b in zip(w["nodes"], w["nodes"][1:]):
            d = float(np.hypot(*(xy[a] - xy[b])))
            cost = d * R.CLASS.get(t["highway"], 2) if hasattr(R, "CLASS") else d if R.is_main(t) else 3 * d  # stay on the highway where there is one
            graph.setdefault(a, []).append((b, cost, w["id"]))
            graph.setdefault(b, [])
            if t.get("oneway") != "yes":
                graph[b].append((a, cost, w["id"]))
            if R.is_main(t):
                highway |= {a, b}
    place = {n["tags"]["name"]: n for n in nodes.values()
             if n.get("tags", {}).get("name") in R.PLACES
             and ("place" in n["tags"] or "mountain_pass" in n["tags"] or n["tags"].get("amenity") == "bus_station")}
    stops = []
    for at in getattr(R, "VIA", None) or [(place[name]["lat"], place[name]["lon"]) for name in R.PLACES] + ([R.END] if R.END else []):
        p = to_local(*at)[0]
        pool = highway if stops else graph
        stops.append(min(pool, key=lambda i: np.hypot(*(xy[i] - p))))

    path, used = [stops[0]], []
    for a, b in zip(stops, stops[1:]):
        best, prev, heap = {a: 0}, {}, [(0, a)]
        while heap:
            c, u = heapq.heappop(heap)
            if u == b:
                break
            if c > best[u]:
                continue
            for v, d, w in graph[u]:
                if c + d < best.get(v, 1e18):
                    best[v] = c + d
                    prev[v] = (u, w)
                    heapq.heappush(heap, (c + d, v))
        leg = []
        while b != a:
            u, w = prev[b]
            leg.append((b, w))
            b = u
        for n, w in reversed(leg):
            path.append(n)
            used.append(w)
    if hasattr(R, "VIA"):                               # a point on the way may lie off the road: leave out the trip there and back
        first, k = {}, 0
        while k < len(path):
            if path[k] in first:
                j = first[path[k]]
                for n in path[j + 1:k]:
                    first.pop(n, None)
                del path[j + 1:k + 1], used[j:k]
                k = j
            first[path[k]] = k
            k += 1
    return path, used, stops, place, np.array([xy[i] for i in path])


def passed(nodes, line, step, h):
    """The named places a road stage goes by, each where it is closest."""
    out = []
    for name in R.PLACES:
        near = []
        for n in nodes.values():
            t = n.get("tags", {})
            if t.get("name") == name and ("place" in t or "mountain_pass" in t or t.get("natural") == "saddle" or t.get("tourism") == "attraction"):
                d = np.hypot(*(line - to_local(n["lat"], n["lon"])[0]).T)
                near.append((float(d.min()), int(d.argmin()), n))
        if not near or min(near, key=lambda q: q[0])[0] > 900:
            print("  not by the road:", name)
            continue
        _, i, n = min(near, key=lambda q: q[0])
        out.append({"name": R.SHORT.get(name, name), "name_hi": n["tags"].get("name:hi"), "at_m": round(i * step, 1),
                    "height_m": round(float(h[i]), 1), "osm_node": n["id"], "source": "osm"})
    return sorted(out, key=lambda p: p["at_m"])


def smooth_line(p):
    """Centripetal Catmull-Rom through every map point, then a light 3 m blur, evenly spaced."""
    keep = [0]
    for i in range(1, len(p)):
        if np.hypot(*(p[i] - p[keep[-1]])) > 2.0 or i == len(p) - 1:
            keep.append(i)
    p = p[keep]
    q = np.vstack([2*p[0] - p[1], p, 2*p[-1] - p[-2]])
    out = []
    for a, b, c, d in zip(q, q[1:], q[2:], q[3:]):
        t1 = np.sqrt(np.hypot(*(b-a)))
        t2 = t1 + np.sqrt(np.hypot(*(c-b)))
        t3 = t2 + np.sqrt(np.hypot(*(d-c)))
        t = np.linspace(t1, t2, max(2, int(np.hypot(*(c-b)) * 2)), endpoint=False)[:, None]
        A1 = (t1-t)/t1*a + t/t1*b
        A2 = (t2-t)/(t2-t1)*b + (t-t1)/(t2-t1)*c
        A3 = (t3-t)/(t3-t2)*c + (t-t2)/(t3-t2)*d
        B1 = (t2-t)/t2*A1 + t/t2*A2
        B2 = (t3-t)/(t3-t1)*A2 + (t-t1)/(t3-t1)*A3
        out.append((t2-t)/(t2-t1)*B1 + (t-t1)/(t2-t1)*B2)
    out = np.vstack(out + [p[-1:]])

    def even(x, step):
        s = chainage(x)
        n = int(round(s[-1] / step))
        g = np.linspace(0, s[-1], n + 1)
        return np.column_stack([np.interp(g, s, x[:, k]) for k in (0, 1)])

    fine = even(out, 0.5)
    ends = fine[0].copy(), fine[-1].copy()
    pad = 60
    ext = np.vstack([2*fine[0] - fine[pad:0:-1], fine, 2*fine[-1] - fine[-2:-pad-2:-1]])
    fine = gaussian_filter1d(ext, 3.0 / 0.5, axis=0)[pad:-pad]
    fine[0], fine[-1] = ends
    # Ease only the few spots where the map line is tighter than a bike or car could turn.
    for _ in range(200):
        fine = even(fine, 0.5)
        v = np.gradient(fine, axis=0)
        k = np.abs(np.gradient(np.unwrap(np.arctan2(v[:, 1], v[:, 0])))) / 0.5
        k = gaussian_filter1d(k, 2)
        tight = np.where(k > 1 / MIN_RADIUS)[0]
        if not len(tight):
            break
        mask = np.zeros(len(fine))
        for i in tight:
            mask[max(0, i-16):i+17] = 1
        mask = gaussian_filter1d(mask, 6)[:, None]
        mask[0] = mask[-1] = 0
        # Blur, then push back out, so the tip widens instead of retreating (Taubin smoothing).
        blur = gaussian_filter1d(fine, 3, axis=0, mode="nearest")
        blur -= 0.95 * (gaussian_filter1d(blur, 3, axis=0, mode="nearest") - blur)
        fine = fine * (1 - mask) + blur * mask
    return even(fine, STEP)


def fit_heights(raw, step, grade=MAX_GRADE):
    """Smooth heights: a stiff curve that ignores outliers and never exceeds the steepest slope, one for all or one for each point."""
    n = len(raw)
    lam = (90.0 / step) ** 4        # smoothing length of about 90 m
    w = np.ones(n)
    target, dual = np.zeros(n-1), np.zeros(n-1)
    rho = 200.0
    lim = np.broadcast_to(grade, n)[1:] * step
    d2 = np.zeros((3, n))           # banded matrix of the second-difference penalty
    c = np.array([1., -2., 1.])
    for a in range(3):
        for b in range(a, 3):
            d2[2-(b-a), b:n-2+b] += lam * c[a] * c[b]
    h = raw.copy()
    for it in range(400):
        if it < 40:                 # trees, buildings and cliffs count for less
            w = 1 / np.maximum(1, np.abs(raw - h) / 4)
            w[0] = w[-1] = 50
        ab = d2.copy()
        ab[2] += w
        ab[2, :-1] += rho
        ab[2, 1:] += rho
        ab[1, 1:] -= rho
        g = target - dual
        rhs = w * raw
        rhs[:-1] -= rho * g
        rhs[1:] += rho * g
        h = solveh_banded(ab, rhs)
        dh = np.diff(h)
        target = np.clip(dh + dual, -lim, lim)
        dual += dh - target
    return h


def runs(values):
    """[(start index, end index, value)] for consecutive equal values."""
    out, a = [], 0
    for i in range(1, len(values) + 1):
        if i == len(values) or values[i] != values[a]:
            out.append((a, i, values[a]))
            a = i
    return out


def main():
    nodes, ways = load_osm()
    path, used, stops, place, raw = find_route(nodes, ways)
    line = smooth_line(raw)
    s = chainage(line)
    step = float(s[-1] / (len(line) - 1))
    lon, lat = to_lonlat(line[:, 0], line[:, 1])
    # Chainage on the fitted line of each map vertex, searched forwards only so that
    # neighbouring legs of a switchback are never confused.
    raw_s, at, k = chainage(raw), [], 0
    scale = s[-1] / raw_s[-1]
    for i, p in enumerate(raw):
        mid = int(raw_s[i] * scale / step)
        lo, hi = max(k, mid - 150), min(len(line), mid + 150)
        k = lo + int(np.argmin(np.hypot(*(line[lo:hi] - p).T)))
        at.append(k * step)
    at[-1] = s[-1]

    # Heights: straight through tunnels and over long bridges, where the height data shows something else.
    dem, tunnels = Dem().at(lon, lat), []
    for a, b, wid in runs(used):
        t, a, b = ways[wid]["tags"], at[a], at[b]
        bore = t.get("tunnel") == "yes" and b - a > SHORT_BORE
        if bore or t.get("bridge") and b - a > LONG_BRIDGE:
            i, j = max(0, int(a / step) - 4), min(len(dem) - 1, int(b / step) + 4)
            dem[i:j + 1] = np.linspace(dem[i], dem[j], j - i + 1)
        if bore and tunnels and a - tunnels[-1]["to_m"] < 5:
            tunnels[-1]["to_m"] = round(b, 1)
        elif bore:
            tunnels.append(dict(name=t.get("name"), from_m=round(a, 1), to_m=round(b, 1), maxspeed=t.get("maxspeed"), osm_way=wid, shed=False, portals=[]))
    grade = np.full(len(dem), MAX_GRADE)
    for a, b, wid in runs(used):
        grade[int(at[a] / step):int(at[b] / step) + 1] = getattr(R, "GRADE", {}).get(ways[wid]["tags"]["highway"], MAX_GRADE)
    h = fit_heights(dem, step, grade)

    segments = []
    for a, b, wid in runs(used):
        t = ways[wid]["tags"]
        seg = {"from_m": round(at[a], 1), "to_m": round(at[b], 1), "osm_way": wid,
               "highway": t["highway"],
               "surface": t.get("surface", "asphalt"),
               "surface_source": "osm" if "surface" in t else "generated",
               }
        for key in ("name", "name:en", "name:hi", "old_name", "ref", "old_ref", "maxspeed", "bridge"):
            if key in t:
                seg[key] = t[key]
        segments.append(seg)

    places = []
    for name, stop in zip(R.PLACES, stops) if not hasattr(R, "VIA") else ():
        i = path.index(stop)
        t = place[name]["tags"]
        places.append({"name": R.SHORT.get(name, name), "name_hi": t.get("name:hi"), "at_m": round(at[i], 1),
                       "height_m": round(float(np.interp(at[i], s, h)), 1),
                       "osm_node": place[name]["id"], "source": "osm"})

    villages = []
    if hasattr(R, "VIA"):
        places = passed(nodes, line, step, h)
        homes = [n for n in nodes.values() if n.get("tags", {}).get("place") in ("town", "village", "hamlet", "suburb")]
        q = to_local([n["lat"] for n in homes], [n["lon"] for n in homes])
        villages = q[cKDTree(line).query(q)[0] < 260].round().tolist()
        print(f"  {len(villages)} villages by the road")

    OUT.mkdir(parents=True, exist_ok=True)
    if hasattr(R, "ABOUT"):
        (OUT / "region.json").write_text(json.dumps(R.ABOUT, ensure_ascii=False, indent=2) + "\n")
    (OUT / "route.json").write_text(json.dumps({
        "id": R.ID, "name": R.NAME,
        "projection": LOCAL, "origin": {"lat": LAT0, "lon": LON0},
        "axes": "points are [east m, north m, height m]; interpolate with Catmull-Rom",
        "step_m": step, "length_m": round(float(s[-1]), 1),
        "points": [[round(float(x), 3), round(float(y), 3), round(float(z), 4)]
                   for (x, y), z in zip(line, h)],
        "segments": segments, "places": places, **({"tunnels": tunnels} if tunnels else {}), **({"villages": villages} if villages else {}),
        "styles": R.STYLES, "styles_source": R.STYLES_SOURCE,
        "osm_node_path": path}, ensure_ascii=False, separators=(",", ":")))
    np.savez(OUT.parent.parent.parent / "pipeline/cache/debug.npz", raw=raw, dem=dem, h=h, line=line)
    print(f"route {s[-1]/1000:.2f} km, {len(line)} points, {len(raw)} map vertices")
    for t in tunnels:
        print(f"  tunnel {t['name']} km {t['from_m'] / 1000:.2f} to {t['to_m'] / 1000:.2f}")
    for p in places:
        print(f"  {p['name']:13} {p['at_m']/1000:6.2f} km  {p['height_m']:7.1f} m")


if __name__ == "__main__":
    main()
