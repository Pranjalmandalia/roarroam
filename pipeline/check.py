"""Section 5 checks. Reads the files the game will load, plus the raw map for comparison."""
import json
import sys
import numpy as np
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree
from common import FINE, HALF_WIDTH, OUT, chainage, hairpins, half_widths, hermite, load_osm, to_local

rows = []


def check(name, ok, detail, brief=True):
    rows.append({"check": name, "pass": bool(ok), "detail": detail, "from_brief": brief})


def main():
    route = json.loads((OUT / "route.json").read_text())
    nodes, ways = load_osm()
    pts, step = np.array(route["points"]), route["step_m"]
    ids = route["osm_node_path"]
    raw = to_local([nodes[i]["lat"] for i in ids], [nodes[i]["lon"] for i in ids])

    s = np.arange(0, (len(pts) - 1) * step, FINE)
    road = hermite(pts, step, s)
    length = chainage(road)[-1] / 1000
    raw_km = chainage(raw)[-1] / 1000
    check("Route length within 5% of 51 km", abs(length / 51 - 1) <= .05,
          f"{length:.2f} km ({(length/51-1)*100:+.1f}%); raw map line {raw_km:.2f} km")
    a, b = road[0, 2], road[-1, 2]
    check("Start height within 60 m of 2,050 m", abs(a - 2050) <= 60, f"{a:.0f} m ({a-2050:+.0f} m)")
    check("Finish height within 60 m of 3,978 m", abs(b - 3978) <= 60, f"{b:.0f} m ({b-3978:+.0f} m)")
    dh, ds = np.diff(road[:, 2]), np.hypot(*np.diff(road[:, :2], axis=0).T)
    g = np.abs(dh / ds)
    check("No gradient over 15%", g.max() <= .15,
          f"steepest {g.max()*100:.1f}% at km {s[g.argmax()]/1000:.1f}; {(g > .08).mean()*100:.1f}% of road is over 8%")
    check("No height step over 5 cm between road samples", np.abs(dh).max() <= .05,
          f"largest {np.abs(dh).max()*100:.1f} cm, samples {FINE} m apart")
    # A bend counts as a hairpin if it turns 140 degrees within 80 m on either line, and it
    # matches if the other line has it too, same place and direction, to within 10 degrees.
    k = raw_km / length
    src, fit = hairpins(raw), hairpins(pts)
    src_loose, fit_loose = hairpins(raw, turn=130), hairpins(pts, turn=130)
    lost = [q for q, t in src if not any(abs(q/k - r) < 40 and t*u > 0 for r, u in fit_loose)]
    extra = [r for r, u in fit if not any(abs(q/k - r) < 40 and t*u > 0 for q, t in src_loose)]
    only_map = sum(not any(abs(q/k - r) < 40 and t*u > 0 for r, u in fit) for q, t in src)
    check("Hairpin count matches source map", not lost and not extra,
          f"{len(fit) + only_map} hairpins on both, {len(lost)} lost, {len(extra)} added; "
          f"strict 140 degree cut-off gives map {len(src)}, road {len(fit)}")
    alt = {t: (len(hairpins(raw, turn=t)), len(hairpins(pts, turn=t))) for t in (120, 130, 150, 160)}
    print("hairpins map/road at other thresholds:", alt)

    # Extra checks, not in the brief
    d = cKDTree(road[::2, :2]).query(raw)[0]
    check("Road stays on the map line", d.max() <= 2, f"furthest map point {d.max():.2f} m from the road, median {np.median(d):.2f} m", False)
    v = np.gradient(pts[:, :2], axis=0)
    turn = np.abs(np.gradient(np.unwrap(np.arctan2(v[:, 1], v[:, 0])))) / step
    check("No bend too tight for the road width", 1 / turn.max() > HALF_WIDTH,
          f"tightest centre-line radius {1/turn.max():.1f} m at km {turn.argmax()*step/1000:.2f}, half width {HALF_WIDTH} m", False)
    path_ways = {q["osm_way"] for q in route["segments"]}
    tags = [ways[w]["tags"] for w in path_ways]
    order = [p["at_m"] for p in route["places"]]
    check("Places in order, no tunnel, not via Solang",
          order == sorted(order) and not any("tunnel" in t for t in tags)
          and not any(w in path_ways for w in (62062063, 406136392)),
          " > ".join(f"{p['name']} {p['at_m']/1000:.1f}" for p in route["places"]) + " km", False)

    idx = json.loads((OUT / "terrain/index.json").read_text())
    T = idx["tile_m"]
    tiles = {(t["east"], t["north"]): t["base_m"] + idx["scale_m"] *
             np.fromfile(OUT / "terrain" / t["file"], "<u2").reshape(t["size"], t["size"]) for t in idx["tiles"]}
    seam = 0.
    for (e, n), z in tiles.items():
        for o, i, j in (((e+T, n), np.s_[:, -1], np.s_[:, 0]), ((e, n+T), np.s_[-1, :], np.s_[0, :])):
            if o in tiles:
                p, q = z[i], tiles[o][j]          # compare the points both tiles have
                m = min(len(p), len(q)) - 1
                seam = max(seam, np.abs(p[::(len(p)-1)//m] - q[::(len(q)-1)//m]).max())
    check("Terrain tiles meet at their edges", seam <= .03, f"{len(tiles)} tiles, largest gap {seam*100:.0f} cm", False)

    bridge = np.zeros(len(s), bool)
    for q in route["segments"]:
        if q.get("bridge") == "yes":
            bridge |= (s >= q["from_m"] - 15) & (s <= q["to_m"] + 15)
    nv = np.gradient(road[:, :2], axis=0)
    nv /= np.hypot(*nv.T)[:, None]
    for w in route["walls"]:
        bridge |= (s >= w["from_m"] - 2) & (s <= w["to_m"] + 2)
    gap = []
    wide = half_widths(s)[:, None]
    for off in (-wide, 0, wide):
        q = (road[:, :2] + off * np.column_stack([-nv[:, 1], nv[:, 0]]))[::4]
        key = np.floor(q / T) * T
        h = np.full(len(q), np.nan)
        for e, n in {tuple(x) for x in key}:
            m = (key == (e, n)).all(1)
            z = tiles[(e, n)]
            C = T / (len(z) - 1)
            h[m] = map_coordinates(z, [(q[m, 1]-n)/C, (q[m, 0]-e)/C], order=1)
        gap.append(road[::4, 2] - h)
    gap = np.array(gap)
    flat = gap[:, ~bridge[::4]]
    over, under = (gap < 0).any(0), (flat > 1).any(0)
    check("Ground never covers the road", not over.any(), f"{over.sum()} of {len(over)} positions; worst {-gap.min():.2f} m above", False)
    check("Road never floats more than 1 m, bridges and walls aside", not under.any(), f"{under.sum()} of {len(under)} positions; worst {flat.max():.2f} m", False)

    for r in rows:
        print("PASS" if r["pass"] else "FAIL", "" if r["from_brief"] else "(extra)", r["check"], "|", r["detail"])
    (OUT.parent.parent.parent / "pipeline/checks.json").write_text(json.dumps(rows, indent=1, ensure_ascii=False))
    return all(r["pass"] for r in rows)


if __name__ == "__main__":
    sys.exit(0 if main() else 1)
