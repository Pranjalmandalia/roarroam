"""The highway from the Palchan fork past Solang and through the Atal Tunnel to Sissu, added to the end of streets.json.

The line, names, bridges, tunnels and speed limit are OpenStreetMap's. The width is an estimate (marked generated).
"""
import heapq
import json
import numpy as np
from scipy.spatial import cKDTree
from common import Dem, OUT, chainage, load_osm, to_local, to_lonlat
from streets import river_record, rivers
from route import fit_heights, runs, smooth_line

REF, END = "NH3", (32.4801, 77.1260)       # the last village of Sissu, before the next bridge
NAME, WIDTH = "Manali–Leh Highway", 7.5
RIVERS = {"Chandra": 42., "Chandra River": 42.}          # width in metres, judged from the satellite picture
PLACES = ["Solang Valley", "Dhundi", "Teling", "Sissu"]
# Looks of the tunnel mouths, from photos on Wikimedia Commons (Atal Tunnel 01; Atal Tunnel Entrance (South Portal), Manali).
PORTALS = {"Atal Tunnel": [dict(name="Atal Tunnel, south portal", text=["SOUTH PORTAL", "ATAL TUNNEL, ROHTANG"], look="canopy"),
                           dict(name="Atal Tunnel, north portal", text=["BORDER ROADS ORGANISATION", "ATAL TUNNEL, ROHTANG", "NORTH PORTAL"], look="hall")]}


def follow(nodes, ways, goals):
    """Shortest way along the highway from its far end back to the first road point in goals."""
    graph = {}
    for w in ways.values():
        if w.get("tags", {}).get("ref") == REF:
            for a, b in zip(w["nodes"], w["nodes"][1:]):
                graph.setdefault(a, []).append((b, w["id"]))
                graph.setdefault(b, []).append((a, w["id"]))
    ids = [i for i in graph if i in nodes]
    xy = dict(zip(ids, to_local([nodes[i]["lat"] for i in ids], [nodes[i]["lon"] for i in ids])))
    start = min(ids, key=lambda i: np.hypot(*(xy[i] - to_local(*END)[0])))
    best, prev, heap = {start: 0.}, {}, [(0., start)]
    while heap:
        c, u = heapq.heappop(heap)
        if u in goals:
            break
        for v, w in graph[u]:
            d = c + np.hypot(*(xy[v] - xy[u]))
            if d < best.get(v, 1e18):
                best[v], prev[v] = d, (u, w)
                heapq.heappush(heap, (d, v))
    path, used = [u], []
    while path[-1] != start:
        n, w = prev[path[-1]]
        path.append(n)
        used.append(w)
    return path, used, np.array([xy[i] for i in path])


def main():
    route, lanes = (json.loads((OUT / f).read_text()) for f in ("route.json", "streets.json"))
    nodes, ways = load_osm()
    path, used, raw = follow(nodes, ways, set(route["osm_node_path"]))
    line = smooth_line(raw)
    s = chainage(line)
    step = float(s[-1] / (len(line) - 1))
    raw_s = chainage(raw) * s[-1] / chainage(raw)[-1]
    at, k = [], 0
    for p, near in zip(raw, raw_s):
        a, b = max(k, int(near / step) - 150), int(near / step) + 150
        k = a + int(np.argmin(np.hypot(*(line[a:b] - p).T)))
        at.append(k * step)
    spans = [(at[a], at[b], ways[w]) for a, b, w in runs(used)]

    # Heights: straight across bridges and through tunnels, where the height data shows something else.
    z = Dem().at(*to_lonlat(line[:, 0], line[:, 1]))
    for a, b, w in spans:
        if "bridge" in w["tags"] or "tunnel" in w["tags"]:
            i, j = max(0, int(a / step) - 4), min(len(z) - 1, int(b / step) + 4)
            z[i:j + 1] = np.linspace(z[i], z[j], j - i + 1)
    main_p = np.array(route["points"])
    d, near = cKDTree(main_p[:, :2]).query(line)
    fork = int(np.argmax(d > 7.5))                         # still on the old road's asphalt before this point
    z[:fork] = main_p[near[:fork], 2]
    h = fit_heights(z, step)
    gap = np.zeros(len(h))
    gap[:fork] = main_p[near[:fork], 2] - .012 - h[:fork]
    gap[fork:] = gap[fork - 1] * np.exp(-(np.arange(len(h) - fork) * step / 60) ** 2)
    h += gap

    tunnels, bridges = [], []
    for a, b, w in spans:
        t = w["tags"]
        if "tunnel" in t:
            tunnels.append(dict(name=t.get("name"), from_m=round(a, 1), to_m=round(b, 1), maxspeed=t.get("maxspeed"), osm_way=w["id"],
                                shed=bool((Dem().at(*to_lonlat(*line[int(a / step):int(b / step)].T)) - h[int(a / step):int(b / step)]).max() < 6),      # no hill above: a roof against snow
                                portals=PORTALS.get(t.get("name"), [])))
        if "bridge" in t:
            bridges.append(dict(from_m=round(a, 1), to_m=round(b, 1), river=None, osm_way=w["id"]))
    places = []
    for name in PLACES:
        n = next(n for n in nodes.values() if n.get("tags", {}).get("name") == name and "place" in n["tags"])
        off = np.hypot(*(line - to_local(n["lat"], n["lon"])[0]).T)
        i = int(off.argmin())
        places.append(dict(name=name, name_hi=n["tags"].get("name:hi"), at_m=round(i * step, 1), height_m=round(float(h[i]), 1), osm_node=n["id"], source="osm"))
        print(f"  {name:14} {i * step / 1000:6.2f} km {h[i]:7.0f} m, {off[i]:.0f} m from the road")
    for t in tunnels:
        for q, i in zip(t["portals"], (t["from_m"] - 60, t["to_m"] + 60)):
            places.append(dict(name=q["name"], name_hi=None, at_m=round(i, 1), height_m=round(float(np.interp(i, s, h)), 1), osm_way=t["osm_way"], source="osm"))
    places.sort(key=lambda q: q["at_m"])
    lanes["streets"] = [x for x in lanes["streets"] if x["kind"] != "highway"] + [dict(
        name=NAME, kind="highway", width_m=WIDTH, width_source="generated", surface="asphalt", step_m=step, bridges=bridges, tunnels=tunnels, places=places,
        points=[[round(float(x), 2), round(float(y), 2), round(float(v), 3)] for (x, y), v in zip(line, h)])]
    ids = list(nodes)
    xy = dict(zip(ids, to_local([nodes[i]["lat"] for i in ids], [nodes[i]["lon"] for i in ids])))
    beside = cKDTree(line)
    water = rivers(ways, xy, Dem(), RIVERS, lambda q: beside.query(q)[0] < 1600)
    lanes["rivers"] = [r for r in lanes["rivers"] if r["name"] not in RIVERS] + [river_record(r) for r in water]
    (OUT / "streets.json").write_text(json.dumps(lanes, ensure_ascii=False, separators=(",", ":")))
    print(f"{NAME}: {s[-1] / 1000:.2f} km, heights {h.min():.0f} to {h.max():.0f} m, steepest {np.abs(np.diff(h)).max() / step:.1%}, {len(bridges)} bridges")
    for t in tunnels:
        i, j = int(t["from_m"] / step), int(t["to_m"] / step)
        over = Dem().at(*to_lonlat(line[i:j, 0], line[i:j, 1])) - h[i:j]
        print(f"  tunnel {t['name']}: km {t['from_m'] / 1000:.2f} to {t['to_m'] / 1000:.2f}, {(t['to_m'] - t['from_m']) / 1000:.2f} km, floor {h[i]:.0f} to {h[j]:.0f} m, rock above up to {over.max():.0f} m, "
              f"first 100 m {over[:50:10].round()}, last 100 m {over[-50::10].round()}")


if __name__ == "__main__":
    main()
