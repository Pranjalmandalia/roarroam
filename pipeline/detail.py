"""Surface detail made from code: layered rock, low plants, and the light and shade of distant slopes.

rock-color.jpg / rock-shape.jpg   18 x 9 m of bedded rock: beds and joints from code, surface from Poly Haven
                                  "marble_cliff_02" (CC0). Shape holds the tilt (red, green) and height (blue).
scree.jpg / scree-shape.jpg       3 x 3 m of loose stones, Poly Haven "rock_ground_02" (CC0).
turf.jpg                          4 x 4 m of low plants, packed the same way.
relief.jpg                        slope of the real height data every 30 m, on the grid of ground-far.jpg.
relief.jpg comes from the Copernicus heights.
"""
import json
import urllib.request
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from common import CACHE, Dem, OUT, R, SHARED, to_lonlat
from satellite import FAR

W, H = 2048, 1024
rng = np.random.default_rng(11)


def noise(w, h, cells, octaves=5, fall=.55):
    """Smooth noise that repeats without a seam. cells = (across, down)."""
    out, amp = np.zeros((h, w)), 1.
    for o in range(octaves):
        cx, cy = cells[0] << o, cells[1] << o
        if cx > w // 2 or cy > h // 2:
            break
        g = rng.standard_normal((cy, cx))
        yy, xx = np.meshgrid(np.arange(h) * cy / h, np.arange(w) * cx / w, indexing="ij")
        out += amp * map_coordinates(g, [yy, xx], order=3, mode="grid-wrap")
        amp *= fall
    return out / out.std()


def beds(w, h, thick, long, warp):
    """Blocks stacked in beds. Returns how far each block stands out, a tone, and distance to its edge."""
    y, x = np.meshgrid(np.arange(h, dtype=float), np.arange(w, dtype=float), indexing="ij")
    y = (y + warp * noise(w, h, (2, 1), 6)) % h
    cuts = np.cumsum(rng.lognormal(0, .65, int(h / thick)))
    cuts = np.r_[0, cuts / cuts[-1] * h]
    bed = np.clip(np.searchsorted(cuts, y, "right") - 1, 0, len(cuts) - 2)
    height = np.zeros((h, w)); tone = np.zeros((h, w)); edge = np.zeros((h, w))
    lean = .22 * noise(w, h, (8, 4), 4) * thick
    dy = np.minimum(y - cuts[bed], cuts[bed + 1] - y)
    for b in range(len(cuts) - 1):
        m = bed == b
        t = cuts[b + 1] - cuts[b]
        n = max(3, int(w / (long * (.5 + t / thick * .6))))
        c = np.sort(rng.uniform(0, w, n))
        px = (x[m] + lean[m] * 1.6 + (y[m] - cuts[b]) * rng.normal(0, .45)) % w
        k = np.searchsorted(c, px) % n
        left = (px - c[k - 1]) % w
        right = (c[k] - px) % w
        out = rng.uniform(-1, 1) * .55 + rng.uniform(-1, 1, n) * .6
        tilt = rng.normal(0, .5, (n, 2))
        f = left / (left + right + 1e-6) - .5
        g = (y[m] - cuts[b]) / t - .5
        height[m] = out[k] + tilt[k, 0] * f + tilt[k, 1] * g
        tone[m] = rng.uniform(-1, 1) * .5 + rng.uniform(-1, 1, n)[k] * .6
        edge[m] = np.minimum(left, right)
    return height, tone, np.minimum(edge, dy)


def slopes(z, metres):
    """Tilt to the right and upwards for a repeating height picture."""
    return ((np.roll(z, -1, 1) - np.roll(z, 1, 1)) / (2 * metres), (np.roll(z, 1, 0) - np.roll(z, -1, 0)) / (2 * metres))


def packed(z, metres, strength, third):
    sx, sy = slopes(z, metres)
    n = 1 / np.sqrt(1 + (sx * strength) ** 2 + (sy * strength) ** 2)
    return np.stack([.5 - .5 * sx * strength * n, .5 - .5 * sy * strength * n, np.clip(third, 0, 1)], -1)


def save(name, a, quality=90, to=SHARED):
    Image.fromarray((np.clip(a, 0, 1) * 255).astype("u1")).save(to / name, quality=quality, subsampling=0)


PHOTOS = {"marble_cliff_02": "2k", "rock_ground_02": "1k"}


def photo(name, kind):
    f = CACHE / "polyhaven" / f"{name}_{kind}.jpg"
    if not f.exists():
        def get(u):
            return urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "route-pipeline/0.1"}), timeout=40).read()
        f.parent.mkdir(exist_ok=True)
        f.write_bytes(get(json.loads(get(f"https://api.polyhaven.com/files/{name}"))[kind][PHOTOS[name]]["jpg"]["url"]))
    return np.asarray(Image.open(f), dtype=float)


def rock():
    metres = 18 / W
    big, tone1, e1 = beds(W, H, 110, 260, 15)
    mid, tone2, e2 = beds(W, H, 34, 100, 11)
    small, tone3, e3 = beds(W, H, 12, 60, 8)
    rough = noise(W, H, (32, 16), 6, .65)
    show = np.clip(.5 + .5 * noise(W, H, (4, 2), 4), .1, 1)           # thin beds only in places
    z = .34 * big + .15 * mid + .055 * small * show
    z -= .22 * np.exp(-(e1 / 5) ** 2) + .09 * np.exp(-(e2 / 3) ** 2) + .03 * np.exp(-(e3 / 1.6) ** 2) * show
    z = .55 * z + .45 * gaussian_filter(z, 1.6, mode="wrap") + .012 * rough
    # Each block shows a different piece of the photographed rock, so it never repeats in rows.
    pic, up = photo("marble_cliff_02", "Diffuse").mean(-1) / 255, photo("marble_cliff_02", "Displacement")
    up = (up if up.ndim == 2 else up[..., 0]) / 255
    pic, up = pic / gaussian_filter(pic, 120, mode="wrap"), up - gaussian_filter(up, 60, mode="wrap")
    n = pic.shape[0]
    yy, xx = np.mgrid[0:H, 0:W]
    row = (yy * n * 2 // H + (tone1 * 611 + tone2 * 377).astype(int)) % n
    col = (xx * n * 3 // W + (tone1 * 907 + tone2 * 541).astype(int)) % n
    grain, bump = pic[row, col], up[row, col]
    z += .45 * bump
    hollow = np.clip((gaussian_filter(z, 14, mode="wrap") - z) * 2.6, -.5, 1) + np.clip((gaussian_filter(z, 4, mode="wrap") - z) * 3, -.3, 1)
    v = .50 + .075 * tone1 + .07 * tone2 + .045 * tone3 * show + .02 * rough - .30 * hollow
    v = v * np.clip(grain, .35, 1.8) ** .85
    warm = np.clip(.5 + .32 * noise(W, H, (4, 2), 5) + .22 * tone2, 0, 1)[..., None]
    c = np.clip(v, .05, .95)[..., None] * (np.array([.97, .985, .98]) * (1 - warm) + np.array([1.07, .99, .86]) * warm)
    pale = np.clip(noise(W, H, (8, 4), 6, .7) - 1.3, 0, 1)[..., None]
    c = c * (1 - .5 * pale) + np.array([.72, .70, .62]) * .5 * pale
    h = (z - np.percentile(z, .5)) / (np.percentile(z, 99.5) - np.percentile(z, .5))
    save("rock-color.jpg", c, 86)
    save("rock-shape.jpg", packed(z, metres, .8, h), 88)
    return float(np.percentile(z, 99.5) - np.percentile(z, .5))


def scree():
    c, up = photo("rock_ground_02", "Diffuse") / 255, photo("rock_ground_02", "Displacement")
    up = (up if up.ndim == 2 else up[..., 0]) / 255
    grey = c.mean(-1, keepdims=True)
    save("scree.jpg", (c * .35 + grey * .65) * 1.15, 84)
    save("scree-shape.jpg", packed(up * .16, 3 / len(up), 1, up), 84)


def turf(n=1024, metres=4.0):
    z, tone = np.zeros((n, n)), np.zeros((n, n))
    y, x = np.mgrid[0:n, 0:n] * metres / n
    p = np.column_stack([x.ravel(), y.ravel()])
    for count, r, up in ((260, .19, .11), (2200, .07, .05), (9000, .032, .022)):
        c = rng.uniform(0, metres, (count, 2))
        size, shade = r * rng.uniform(.6, 1.5, count), rng.uniform(-1, 1, count)
        d, k = cKDTree(c, boxsize=metres).query(p % metres, k=3, workers=-1)
        dome = np.clip(1 - (d / size[k]) ** 2, 0, None) ** .6 * size[k] / r * up
        best = dome.argmax(1)[:, None]
        z += np.take_along_axis(dome, best, 1).reshape(n, n)
        tone += (np.take_along_axis(shade[k], best, 1).reshape(n, n)) * .09
    z += .006 * noise(n, n, (64, 64), 3)
    hollow = gaussian_filter(z, 9, mode="wrap") - z
    save("turf.jpg", packed(z, metres / n, .8, .55 + tone - 3.4 * hollow), 86)


def relief():
    b = FAR
    e = np.arange(b["west"] + 15, b["east"], 30.)
    n = np.arange(b["north"] - 15, b["south"], -30.)
    lon, lat = to_lonlat(*np.meshgrid(e, n))
    z = Dem().at(lon, lat, order=3).reshape(len(n), len(e))
    gy, gx = np.gradient(gaussian_filter(z, .5), 30.)
    k = 1 / np.sqrt(1 + gx ** 2 + gy ** 2)
    hollow = np.clip(.5 - (gaussian_filter(z, 5) - z) / 90, 0, 1)          # ridges bright, gullies dark
    save("relief.jpg", np.stack([.5 - .5 * gx * k, .5 + .5 * gy * k, hollow], -1), 88, OUT)


def main():
    if R.ID != "manali-rohtang":                                           # the rest is shared, and made with the first place
        relief()
        return
    depth = rock()
    turf()
    scree()
    relief()
    (SHARED / "detail.json").write_text(json.dumps({"rock_m": [18, 9], "rock_depth_m": round(depth, 3), "turf_m": 4,
        "source": "Turf is generated. Rock combines generated beds with Poly Haven marble_cliff_02, scree is Poly Haven rock_ground_02 (both CC0). Relief is from Copernicus GLO-30."}))
    print("surface detail, rock stands out", round(depth, 2), "m;",
          ", ".join(f"{p.name} {p.stat().st_size // 1000} kB" for p in (*(SHARED / f for f in ("rock-color.jpg", "rock-shape.jpg", "scree.jpg", "scree-shape.jpg", "turf.jpg")), OUT / "relief.jpg")))


if __name__ == "__main__":
    main()
