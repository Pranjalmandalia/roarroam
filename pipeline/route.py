"""Find the road in OpenStreetMap, fit a smooth line and a believable height profile."""
import heapq
import json
import numpy as np
from scipy.linalg import solveh_banded
from scipy.ndimage import gaussian_filter1d
from common import (Dem, LAT0, LOCAL, LON0, MAX_GRADE, MIN_RADIUS, OUT, STYLES, PLACES, STEP,
                    chainage, load_osm, to_local, to_lonlat)

MAIN = {"trunk", "primary", "secondary", "tertiary"}  # keeps the route off back lanes


def is_old_highway(t):
    """NH3 up to the Palchan fork, then the road tagged old_ref=NH3."""
    return t.get("ref") == "NH3" or t.get("old_ref") == "NH3"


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
            cost = d if is_old_highway(t) else 3 * d  # stay on the highway where there is one
            graph.setdefault(a, []).append((b, cost, w["id"]))
            graph.setdefault(b, [])
            if t.get("oneway") != "yes":
                graph[b].append((a, cost, w["id"]))
            if is_old_highway(t):
                highway |= {a, b}
    place = {n["tags"]["name"]: n for n in nodes.values()
             if n.get("tags", {}).get("name") in PLACES
             and ("place" in n["tags"] or "mountain_pass" in n["tags"])}
    stops = []
    for name in PLACES:
        p = to_local(place[name]["lat"], place[name]["lon"])[0]
        pool = graph if name == "Manali" else highway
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
    return path, used, stops, place, np.array([xy[i] for i in path])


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


def fit_heights(raw, step):
    """Smooth heights: a stiff curve that ignores outliers and never exceeds MAX_GRADE."""
    n = len(raw)
    lam = (90.0 / step) ** 4        # smoothing length of about 90 m
    w = np.ones(n)
    target, dual = np.zeros(n-1), np.zeros(n-1)
    rho = 200.0
    lim = MAX_GRADE * step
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
    dem = Dem().at(lon, lat)
    h = fit_heights(dem, step)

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
    for name, stop in zip(PLACES, stops):
        i = path.index(stop)
        t = place[name]["tags"]
        places.append({"name": name, "name_hi": t.get("name:hi"), "at_m": round(at[i], 1),
                       "height_m": round(float(np.interp(at[i], s, h)), 1),
                       "osm_node": place[name]["id"], "source": "osm"})

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "route.json").write_text(json.dumps({
        "id": "manali-rohtang", "name": "Manali to Rohtang Pass",
        "projection": LOCAL, "origin": {"lat": LAT0, "lon": LON0},
        "axes": "points are [east m, north m, height m]; interpolate with Catmull-Rom",
        "step_m": step, "length_m": round(float(s[-1]), 1),
        "points": [[round(float(x), 3), round(float(y), 3), round(float(z), 4)]
                   for (x, y), z in zip(line, h)],
        "segments": segments, "places": places,
        "styles": STYLES, "styles_source": "estimated from open photos",
        "osm_node_path": path}, ensure_ascii=False, separators=(",", ":")))
    np.savez(OUT.parent.parent.parent / "pipeline/cache/debug.npz", raw=raw, dem=dem, h=h, line=line)
    print(f"route {s[-1]/1000:.2f} km, {len(line)} points, {len(raw)} map vertices")
    for p in places:
        print(f"  {p['name']:13} {p['at_m']/1000:6.2f} km  {p['height_m']:7.1f} m")


if __name__ == "__main__":
    main()
