"""Cut and fill the hillside to meet the road, then write 512 m tiles and the distant mountains."""
import json
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates, zoom
from scipy.spatial import cKDTree
from common import Dem, OUT, half_widths, open_runs, to_lonlat
from satellite import FAR

CELL = 2.0                 # metres between terrain points in tiles the road touches
COARSE = 4                 # other tiles keep every 4th point
TILE = 512.0
REACH = 900.0              # tiles further than this from the road are not written
SHELF = 1.5 * CELL         # ground stays level with the road this far past its edge
SINK = 0.15                # terrain sits this far under the road surface
FILL = 1.1                 # steepest slope of an embankment

EASE = 3.5                 # a cutting starts gently at its foot, like the scree below rock, then steepens


def cut_slope(height):
    """Steepest slope of a cutting: earth and grass in the forest belt, rock above and below it."""
    return float(np.interp(height, (2050, 2350, 3250, 3550), (1.7, 1.35, 1.35, 2.3)))
BLEND = 90.0
MOUTH, YARD, ROOF = 40.0, 9.0, 8.5     # level ground before a tunnel: length and extra width; height of the earth over its road


def rough(shape, rng):
    """Fractal noise from about 60 m down to 4 m. Stands in for relief the 30 m grid cannot show."""
    out = np.zeros(shape, "f4")
    for size, amp in ((32, 1.0), (16, .55), (8, .3), (4, .16)):
        g = rng.standard_normal((shape[0] // size + 3, shape[1] // size + 3)).astype("f4")
        n = zoom(g, size, order=3)[size:size + shape[0], size:size + shape[1]]
        out += amp * (1 - 2 * np.abs(np.tanh(n)))          # ridged
    return out


def legs(route, town):
    """Every road out in the open, as pieces with their width, level ground and bridges. The main road comes first."""
    def piece(name, p, step, half, bridges, first=0, mouths=(), sheds=()):
        s = (first + np.arange(len(p))) * step
        deck = np.zeros(len(p), bool)
        for g in bridges:
            deck[max(0, int(g["from_m"] / step) - first):max(0, int(g["to_m"] / step) + 1 - first)] = True
        flat = half.copy()
        for m in mouths:                                   # room for the building at a tunnel mouth
            flat = np.maximum(flat, half + YARD * np.clip((MOUTH + 12 - np.abs(s - m)) / 12, 0, 1))
        return dict(road=name, p=p, step=step, s=s, half=half, flat=flat, deck=deck, mouths=mouths, sheds=sheds)
    p = np.array(route["points"])
    out = [piece(None, p, route["step_m"], half_widths(np.arange(len(p)) * route["step_m"]), [g for g in route["segments"] if g.get("bridge") == "yes"])]
    for k, st in enumerate(town["streets"]):
        mouths = [m for t in st.get("tunnels", []) if not t["shed"] for m in (t["from_m"], t["to_m"])]
        for q, first in open_runs(st):
            out.append(piece(k, q, st["step_m"], np.full(len(q), st["width_m"] / 2), st["bridges"], first, mouths,
                             [(t["from_m"], t["to_m"]) for t in st.get("tunnels", []) if t["shed"]]))
    return out


def areas(pieces):
    """Group the pieces whose surroundings overlap, so that each group is shaped on a grid of its own."""
    groups = []
    for o in pieces:
        g = dict(lo=o["p"][:, :2].min(0) - REACH - TILE, hi=o["p"][:, :2].max(0) + REACH + TILE, items=[o])
        for other in [q for q in groups if (q["lo"] < g["hi"]).all() and (g["lo"] < q["hi"]).all()]:
            groups.remove(other)
            g = dict(lo=np.minimum(g["lo"], other["lo"]), hi=np.maximum(g["hi"], other["hi"]), items=other["items"] + g["items"])
        groups.append(g)
    return [g["items"] for g in groups]


def shape(pieces, rivers, covers, out):
    """Shape the ground of one area and write its tiles. Returns them with a function that reads the finished ground."""
    pts = np.vstack([o["p"] for o in pieces])
    half, flat, on_bridge = (np.concatenate([o[k] for o in pieces]) for k in ("half", "flat", "deck"))
    side_step = [np.zeros(1)]
    for o in pieces:
        side_step.append(side_step[-1][-1] + 1000 + np.arange(len(o["p"])) * o["step"])
    along = np.concatenate(side_step[1:])

    lo = np.floor((pts[:, :2].min(0) - REACH) / TILE).astype(int)
    hi = np.ceil((pts[:, :2].max(0) + REACH) / TILE).astype(int)
    per = int(TILE / CELL)
    nx, ny = (hi - lo) * per + 1
    x, y = lo[0] * TILE + np.arange(nx) * CELL, lo[1] * TILE + np.arange(ny) * CELL

    # Heights on an 8 m grid first, then smoothly up to 2 m.
    ex, ey = np.meshgrid(x[::4], y[::4])
    lon, lat = to_lonlat(ex, ey)
    z8 = Dem().at(lon, lat, order=3).reshape(ex.shape)
    slope = np.hypot(*np.gradient(gaussian_filter(z8, 1.5), 8.0))
    yy, xx = np.mgrid[0:ny, 0:nx].astype("f4") / 4
    z = map_coordinates(z8, [yy, xx], order=3, mode="nearest").astype("f4")
    steep = map_coordinates(slope, [yy, xx], order=1, mode="nearest").astype("f4")
    del yy, xx

    seeds = np.ones(z.shape, bool)
    seeds[np.round((pts[:, 1] - y[0]) / CELL).astype(int), np.round((pts[:, 0] - x[0]) / CELL).astype(int)] = False
    far = (distance_transform_edt(seeds) * CELL).astype("f4")
    z += rough(z.shape, np.random.default_rng(3)) * np.clip(steep * 3.2 - .5, .15, 3.2) * np.clip((far - 14) / 40, 0, 1)

    # River beds in town, with banks, so that the bridges stand clear of the water.
    for w in rivers:
        q = np.array(w["points"])
        for a, b, bed in q[::2]:
            c, d = int((a - x[0]) / CELL), int((b - y[0]) / CELL)
            win = np.s_[max(0, d-20):d+21, max(0, c-20):c+21]
            away = np.hypot(x[win[1]][None] - a, y[win[0]][:, None] - b)
            z[win] = np.where(away < 38, np.minimum(z[win], bed + 1.0 * np.maximum(0, away - w["width"] / 2 - 1)), z[win])

    near = far < BLEND + 12
    iy, ix = np.nonzero(near)
    d, idx = cKDTree(pts[:, :2]).query(np.column_stack([x[ix], y[iy]]), workers=-1)
    dist, leg = np.full(z.shape, np.inf, "f4"), np.zeros(z.shape, "i4")
    dist[near], leg[near] = d, idx

    # Every road point within reach limits how high or low the ground may be.
    top, low = np.full(z.shape, np.inf, "f4"), np.full(z.shape, -np.inf, "f4")
    under = np.full(z.shape, np.inf, "f4")      # lowest road whose surface a terrain point can touch
    r = int(BLEND / CELL)
    for i in range(0, len(pts), 2):
        c, w = int((pts[i, 0] - x[0]) / CELL), int((pts[i, 1] - y[0]) / CELL)
        win = np.s_[max(0, w-r):w+r+2, max(0, c-r):c+r+2]
        full = np.hypot(x[win[1]][None] - pts[i, 0], y[win[0]][:, None] - pts[i, 1])
        q = np.maximum(0, full - flat[i] - SHELF)
        base = pts[i, 2] - SINK
        np.minimum(top[win], base + cut_slope(base) * q * q / (q + EASE), out=top[win])
        u = under[win]
        other = (full <= half[i] + CELL * 1.45) & (np.abs(along[leg[win]] - along[i]) > 25)
        u[other] = np.minimum(u[other], base)
        if not on_bridge[i]:
            np.maximum(low[win], base - FILL * q, out=low[win])
    shaped = np.minimum(np.maximum(z, low), top)      # a cutting wins where two legs disagree
    core = (dist <= flat[leg] + SHELF) & ~on_bridge[leg]
    # Follow the slope between road points, so steep streets do not come out as steps.
    way, rise = np.zeros((len(pts), 2)), np.zeros(len(pts))
    ends = np.cumsum([0] + [len(o["p"]) for o in pieces])
    for a, b in zip(ends, ends[1:]):
        v = np.gradient(pts[a:b], axis=0)
        run = np.maximum(np.hypot(v[:, 0], v[:, 1]), 1e-6)
        way[a:b], rise[a:b] = v[:, :2] / run[:, None], v[:, 2] / run
    cy, cx = np.nonzero(core)
    k = leg[core]
    on = np.clip((x[cx] - pts[k, 0]) * way[k, 0] + (y[cy] - pts[k, 1]) * way[k, 1], -1.2, 1.2)
    shaped[core] = np.minimum(pts[k, 2] + on * rise[k] - SINK, under[core])


    # Earth over the first metres of a tunnel, where the hill is still lower than its roof.
    for q, to in covers:
        c, w = int((q[0] - x[0]) / CELL), int((q[1] - y[0]) / CELL)
        if not (20 < c < nx - 20 and 20 < w < ny - 20):
            continue
        win = np.s_[w-16:w+17, c-16:c+17]
        a, b = x[win[1]][None] - q[0], y[win[0]][:, None] - q[1]
        ahead, across = a * to[0] + b * to[1], np.abs(a * to[1] - b * to[0])
        lid = q[2] + ROOF - FILL * np.maximum(0, across - 7)
        shaped[win] = np.where((np.abs(ahead) <= CELL) & (across < 26), np.maximum(shaped[win], lid), shaped[win])

    def ground(q):
        return map_coordinates(shaped, [(q[:, 1] - y[0]) / CELL, (q[:, 0] - x[0]) / CELL], order=1)
    tiles = []
    for ty in range(hi[1] - lo[1]):
        for tx in range(hi[0] - lo[0]):
            s = np.s_[ty*per:(ty+1)*per+1, tx*per:(tx+1)*per+1]
            gap = far[s].min()
            if gap > REACH:
                continue
            t = shaped[s] if gap < BLEND + 12 else shaped[s][::COARSE, ::COARSE]
            base = float(np.floor(t.min()))
            name = f"{tx+lo[0]}_{ty+lo[1]}.bin"
            np.round((t - base) * 50).astype("<u2").tofile(out / name)
            tiles.append({"file": name, "east": float(x[tx*per]), "north": float(y[ty*per]),
                          "base_m": base, "size": t.shape[0]})
    for o, a, b in zip(pieces, ends, ends[1:]):
        o["way"] = way[a:b]
    return tiles, ground


def edges(o, ground, low, join, pad):
    """Walls where the road's edge stands above the ground."""
    out = []
    for side, sign in (("left", 1), ("right", -1)):
        drop = o["p"][:, 2] - ground(o["p"][:, :2] + sign * o["half"][:, None] * np.column_stack([-o["way"][:, 1], o["way"][:, 0]]))
        hit = np.where((drop > low) & ~o["deck"])[0]
        for g in np.split(hit, np.where(np.diff(hit) > join)[0] + 1) if len(hit) else []:
            out.append({"from_m": round(float(o["s"][max(0, g[0] - pad)]), 1), "to_m": round(float(o["s"][min(len(drop) - 1, g[-1] + pad)]), 1),
                        "side": side, "height_m": round(float(drop[g].max()), 1), "source": "generated"})
    return sorted(out, key=lambda w: w["from_m"])


def barriers(o, ground):
    """Barriers go where the ground falls away, but not in front of a tunnel's building or inside a snow shed."""
    out = []
    for side, sign in (("left", 1), ("right", -1)):
        nrm = sign * np.column_stack([-o["way"][:, 1], o["way"][:, 0]])
        f = gaussian_filter(o["p"][:, 2] - ground(o["p"][:, :2] + (o["half"] + 14)[:, None] * nrm), 6)
        shut = np.zeros(len(f), bool)
        for m in o["mouths"]:
            shut |= np.abs(o["s"] - m) < MOUTH + 6
        for a, b in o["sheds"]:
            shut |= (o["s"] > a - 3) & (o["s"] < b + 3)
        hit = np.where((f > 4.5) & ~shut)[0]
        for g in np.split(hit, np.where(np.diff(hit) > 12)[0] + 1) if len(hit) else []:
            if len(g) * o["step"] > 24:
                out.append({"from_m": round(float(o["s"][g[0]]), 1), "to_m": round(float(o["s"][g[-1]]), 1), "side": side, "source": "generated"})
    return sorted(out, key=lambda w: w["from_m"])


def main():
    route, town = (json.loads((OUT / f).read_text()) for f in ("route.json", "streets.json"))
    out = OUT / "terrain"
    out.mkdir(exist_ok=True)
    for f in out.glob("*.bin"):
        f.unlink()
    covers = []
    for st in town["streets"]:
        p, step = np.array(st["points"]), st["step_m"]
        for t in st.get("tunnels", []):
            if not t["shed"]:
                a, b = int(np.ceil(t["from_m"] / step)), int(t["to_m"] / step)
                for i in [*range(a + 2, a + 150), *range(b - 150, b - 1)]:
                    v = p[i + 1, :2] - p[i - 1, :2]
                    covers.append((p[i], v / np.hypot(*v)))
    tiles, done = [], []
    for group in areas(legs(route, town)):
        got, ground = shape(group, town["rivers"], covers, out)
        tiles += got
        done += [(o, edges(o, ground, .5, 5, 2) if o["road"] is None else edges(o, ground, .45, 4, 1), barriers(o, ground)) for o in group]
        del ground
    (out / "index.json").write_text(json.dumps(
        {"tile_m": TILE, "scale_m": 0.02,
         "format": "uint16 little endian, size x size, rows south to north, height = base_m + value * scale_m",
         "tiles": tiles}, separators=(",", ":")))
    for st in town["streets"]:
        st["walls"], st["barriers"] = [], []
    # Roads built up above their neighbours stand on stone walls. Town streets have no barriers.
    for o, walls, rails in done:
        at = route if o["road"] is None else town["streets"][o["road"]]
        if o["road"] is None:
            at["walls"], at["barriers"] = walls, rails
        else:
            at["walls"] += walls
            if at["kind"] == "highway":
                at["barriers"] += rails
    for f, d in (("route.json", route), ("streets.json", town)):
        (OUT / f).write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")))

    # Distant mountains, one coarse grid.
    fe, fn = np.arange(FAR["west"], FAR["east"] + 1, 120.), np.arange(FAR["south"], FAR["north"] + 1, 120.)
    lon, lat = to_lonlat(*np.meshgrid(fe, fn))
    fz = Dem().at(lon, lat, order=1).reshape(len(fn), len(fe))
    np.round(fz * 5).astype("<u2").tofile(OUT / "mountains.bin")
    (OUT / "mountains.json").write_text(json.dumps({"west": FAR["west"], "south": FAR["south"], "cell_m": 120,
        "width": len(fe), "height": len(fn), "scale_m": 0.2, "order": "rows south to north"}))
    walls, rails = route["walls"], route["barriers"]
    print(f"{len(tiles)} terrain tiles, main road: {len(walls)} retaining walls, tallest {max([w['height_m'] for w in walls], default=0)} m, "
          f"{sum(w['to_m'] - w['from_m'] for w in rails) / 1000:.1f} km of barrier; highway: "
          + ", ".join(f"{len(s['walls'])} walls, {sum(w['to_m'] - w['from_m'] for w in s['barriers']) / 1000:.1f} km of barrier" for s in town["streets"] if s["kind"] == "highway"))


if __name__ == "__main__":
    main()
