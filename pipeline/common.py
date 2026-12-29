"""Shared settings and geometry helpers for the map pipeline."""
import json
from pathlib import Path
import numpy as np
import rasterio
from rasterio.warp import transform as warp

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "pipeline/cache"
OUT = ROOT / "public/routes/manali-rohtang"
SHARED = ROOT / "public/shared"          # pictures that every route uses
OSM_FILE = CACHE / "osm.json"             # Manali and the old Rohtang road
OSM_TUNNEL = CACHE / "osm_tunnel.json"    # Solang, the Atal Tunnel and Sissu
OSM_SOUTH = CACHE / "osm_south.json"      # the left bank from Jagatsukh to Manali
DEM_FILE = CACHE / "N32E077.tif"

LAT0, LON0 = 32.31, 77.20  # origin of the local metre grid
LOCAL = f"+proj=tmerc +lat_0={LAT0} +lon_0={LON0} +k=1 +datum=WGS84 +units=m"
PLACES = ["Manali", "Palchan", "Kothi", "Gulaba", "Marhi", "Rohtang Pass"]

STEP = 2.0            # metres between stored route points
FINE = 0.25           # metres between road samples the game evaluates
MAX_GRADE = 0.10      # design limit used when fitting (check limit is 0.15)
MIN_RADIUS = 4.2      # metres, centre line
# Road character by distance, judged by eye from open photos taken along the road on 2022-09-07
# (Wikimedia Commons, "Rohtang Pass from Manali vrtmrgmpksk", Vinayaraj, CC BY-SA 4.0).
# OpenStreetMap has no width for this road, so widths are estimates.
STYLES = [
    {"from_km": 0.0, "name": "highway", "width_m": 7.0, "lines": True, "edge": "rail_striped"},
    {"from_km": 9.6, "name": "old road", "width_m": 5.5, "lines": False, "edge": "blocks"},
    {"from_km": 33.0, "name": "upper road", "width_m": 7.0, "lines": True, "edge": "blocks"},
]
HALF_WIDTH = 3.5      # metres, widest style


def half_widths(s):
    """Half the road width at each distance in metres, easing over 60 m where the style changes."""
    x, y = [0.0], [STYLES[0]["width_m"] / 2]
    for a, b in zip(STYLES, STYLES[1:]):
        x += [b["from_km"] * 1000 - 30, b["from_km"] * 1000 + 30]
        y += [a["width_m"] / 2, b["width_m"] / 2]
    return np.interp(s, x, y)


def to_local(lat, lon):
    e, n = warp("EPSG:4326", LOCAL, list(np.atleast_1d(lon)), list(np.atleast_1d(lat)))
    return np.column_stack([e, n])


def to_lonlat(e, n):
    lon, lat = warp(LOCAL, "EPSG:4326", list(np.ravel(e)), list(np.ravel(n)))
    return np.array(lon), np.array(lat)


def load_osm():
    """Nodes and ways by id. The reply repeats some ways without tags, so keep the tagged copy."""
    nodes, ways = {}, {}
    for el in (e for f in (OSM_FILE, OSM_TUNNEL, OSM_SOUTH) for e in json.loads(f.read_text())["elements"]):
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
    def __init__(self):
        with rasterio.open(DEM_FILE) as r:
            self.z, self.inv = r.read(1).astype(float), ~r.transform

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
