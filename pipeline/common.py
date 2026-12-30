"""Shared settings and geometry helpers for the map pipeline."""
import importlib
import json
import os
from pathlib import Path
import numpy as np
import rasterio
from rasterio.merge import merge
from rasterio.warp import transform as warp
from regions.stages import STAGES

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "pipeline/cache"
SHARED = ROOT / "public/shared"          # pictures that every route uses
PLACE = os.environ.get("REGION", "manali")
R = STAGES.get(PLACE) or importlib.import_module("regions." + PLACE)      # everything that is particular to one place
OUT = ROOT / "public/routes" / R.ID

LAT0, LON0 = R.ORIGIN                     # of the local metre grid
LOCAL = f"+proj=tmerc +lat_0={LAT0} +lon_0={LON0} +k=1 +datum=WGS84 +units=m"

STEP = 2.0            # metres between stored route points
FINE = 0.25           # metres between road samples the game evaluates
MAX_GRADE = 0.10      # design limit used when fitting (check limit is 0.15)
MIN_RADIUS = 4.2      # metres, centre line
HALF_WIDTH = 3.5      # metres, widest style


def half_widths(s):
    """Half the road width at each distance in metres, easing over 60 m where the style changes."""
    x, y = [0.0], [R.STYLES[0]["width_m"] / 2]
    for a, b in zip(R.STYLES, R.STYLES[1:]):
        x += [b["from_km"] * 1000 - 30, b["from_km"] * 1000 + 30]
        y += [a["width_m"] / 2, b["width_m"] / 2]
    return np.interp(s, x, y)


def tarmac(route):
    """Metres along the main road where the tarmac ends and a track goes on, if one does."""
    return next((q["from_km"] * 1000 for q in route["styles"] if q.get("surface") == "dirt"), np.inf)


def to_local(lat, lon):
    e, n = warp("EPSG:4326", LOCAL, list(np.atleast_1d(lon)), list(np.atleast_1d(lat)))
    return np.column_stack([e, n])


def to_lonlat(e, n):
    lon, lat = warp(LOCAL, "EPSG:4326", list(np.ravel(e)), list(np.ravel(n)))
    return np.array(lon), np.array(lat)


def load_osm():
    """Nodes and ways by id. The reply repeats some ways without tags, so keep the tagged copy."""
    nodes, ways = {}, {}
    for el in (e for f in R.OSM for e in json.loads((CACHE / f).read_text())["elements"]):
        store = nodes if el["type"] == "node" else ways if el["type"] == "way" else None
        if store is not None and (el["id"] not in store or "tags" in el):
            store[el["id"]] = el
    return nodes, ways


def open_runs(street):
    """The parts of a street that are not in a tunnel: [(points, index of the first)]."""
    p, st = np.array(street["points"]), street["step_m"]
    inside = np.zeros(len(p), bool)
    for t in street.get("tunnels", []):
        if t["shed"]:
            continue
        inside[int(np.ceil(t["from_m"] / st)):int(t["to_m"] / st) + 1] = True
    cut = np.where(np.diff(inside.astype(int)))[0] + 1
    return [(p[a:b], int(a)) for a, b in zip(np.r_[0, cut], np.r_[cut, len(p)]) if not inside[a]]


class Dem:
    """Heights of the bare map, from as many one-degree tiles as the place needs."""
    def __init__(self):
        box = R.FAR
        lon, lat = to_lonlat([box["west"], box["east"], box["west"], box["east"]], [box["south"], box["south"], box["north"], box["north"]])
        files = [CACHE / f for f in R.DEM]
        z, t = merge(files, bounds=(lon.min() - .01, lat.min() - .01, lon.max() + .01, lat.max() + .01)) if len(files) > 1 else (None, None)
        if z is None:
            with rasterio.open(files[0]) as r:
                z, t = r.read(), r.transform
        self.z, self.inv = z[0].astype(float), ~t

    def at(self, lon, lat, order=1):
        from scipy.ndimage import map_coordinates
        col, row = self.inv * (np.asarray(lon), np.asarray(lat))
        return map_coordinates(self.z, [row - 0.5, col - 0.5], order=order, mode="nearest")


def hermite(y, step, s):
    """Catmull-Rom interpolation of evenly spaced values. The game must use the same formula."""
    y = np.asarray(y, float)
    i = np.clip((s / step).astype(int), 0, len(y) - 2)
    t = s / step - i
    if y.ndim > 1:
        t = t[:, None]
    m = np.gradient(y, axis=0)
    t2, t3 = t * t, t ** 3
    return ((2*t3 - 3*t2 + 1) * y[i] + (t3 - 2*t2 + t) * m[i]
            + (3*t2 - 2*t3) * y[i+1] + (t3 - t2) * m[i+1])


def chainage(p):
    return np.r_[0, np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))]


def hairpins(p, window=80.0, turn=140.0):
    """Places where the heading swings at least `turn` degrees within `window` metres.

    Works on any polyline, so the raw map line and the fitted road get the same test.
    Returns (chainage, signed turn) for each.
    """
    s = chainage(p)
    keep = np.r_[True, np.diff(s) > 1e-6]
    p, s = p[keep], s[keep]
    d = np.diff(p[:, :2], axis=0)
    h = np.degrees(np.unwrap(np.arctan2(d[:, 1], d[:, 0])))
    q = np.arange(0, s[-1] - window, 1.0)
    # A segment's heading belongs to its midpoint. Interpolating between midpoints keeps the
    # window at its true length however far apart the map points are.
    mid = (s[1:] + s[:-1]) / 2
    sw = np.interp(q + window, mid, h) - np.interp(q, mid, h)
    out, i = [], 0
    hot = np.abs(sw) >= turn
    while i < len(q):
        if not hot[i]:
            i += 1
            continue
        j = i
        # Two hits in the same direction whose windows overlap are one hairpin.
        while True:
            ahead = [m for m in range(j + 1, min(j + 1 + int(window), len(q)))
                     if hot[m] and np.sign(sw[m]) == np.sign(sw[i])]
            if not ahead:
                break
            j = ahead[0] if ahead[0] == j + 1 else ahead[-1]
        k = i + int(np.argmax(np.abs(sw[i:j+1])))
        out.append(((q[i] + q[j] + window) / 2, float(sw[k])))
        i = j + 1
    return out
