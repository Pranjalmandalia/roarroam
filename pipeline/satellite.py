"""Real ground colour (Sentinel-2) and land cover (ESA WorldCover) around the route.

Writes two colour pictures (near, 10 m; far, 30 m) and a land cover grid, all on the local metre grid.
Colour is the median of clear scenes, so clouds and their shadows drop out.
"""
import hashlib
import json
import re
import os
import urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", AWS_NO_SIGN_REQUEST="YES", GDAL_HTTP_TIMEOUT="150",
                  GDAL_HTTP_MAX_RETRY="4", GDAL_HTTP_RETRY_DELAY="2")
import rasterio
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
from scipy.ndimage import distance_transform_edt, gaussian_filter
from common import CACHE, LOCAL, OUT, R, open_runs

STAC = "https://earth-search.aws.element84.com/v1/search"
WORLDCOVER = ("https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"
              f"ESA_WorldCover_10m_2021_v200_N{R.ORIGIN[0] // 3 * 3:02.0f}E{R.ORIGIN[1] // 3 * 3:03.0f}_Map.tif")
NEAR, FAR = R.NEAR, R.FAR
SCENES_EACH = 5


def grid(b):
    return dict(crs=LOCAL, transform=from_origin(b["west"], b["north"], b["cell"], b["cell"]),
                width=(b["east"] - b["west"]) // b["cell"], height=(b["north"] - b["south"]) // b["cell"])


def read(url, b, method):
    """One picture on our grid. Kept on disk, so a broken download carries on where it stopped."""
    kept = CACHE / "scenes" / f"{hashlib.md5(json.dumps([url, b, method.name]).encode()).hexdigest()}.npz"
    if kept.exists():
        return np.load(kept)["a"]
    for _ in range(5):
        try:
            with rasterio.open("/vsicurl/" + url) as r, WarpedVRT(r, resampling=method, **grid(b)) as v:
                a = v.read()
        except rasterio.errors.RasterioError as e:
            error = e
            continue
        kept.parent.mkdir(exist_ok=True)
        np.savez_compressed(kept, a=a)
        return a
    raise error


def scenes():
    found = {}
    for y in sorted({d[:4] for d in R.DATES}):
        q = {"collections": ["sentinel-2-l2a"], "bbox": R.SCENES["bbox"], "limit": 200,
             "datetime": "{0}-{1}T00:00:00Z/{0}-{2}T00:00:00Z".format(y, *R.SCENES["season"])}
        req = urllib.request.Request(STAC, json.dumps(q).encode(), {"Content-Type": "application/json"})
        for f in json.load(urllib.request.urlopen(req, timeout=40))["features"]:
            url, date = f["assets"]["visual"]["href"], f["properties"]["datetime"][:10]
            tile = re.search(r"/(\d+/[A-Z]/[A-Z]{2})/", url)[1]
            if date in R.DATES and R.SCENES["grid"] in url:
                found[(date, tile)] = url
    return found


def clear_scenes():
    """For a road stage: the least cloudy autumn pictures of each satellite tile."""
    tiles = {}
    for y in range(2019, 2026):
        q = {"collections": ["sentinel-2-l2a"], "bbox": R.SCENES["bbox"], "limit": 200, "query": {"eo:cloud_cover": {"lt": 25}},
             "datetime": "{0}-{1}T00:00:00Z/{0}-{2}T00:00:00Z".format(y, *R.SCENES["season"])}
        req = urllib.request.Request(STAC, json.dumps(q).encode(), {"Content-Type": "application/json"})
        for f in json.load(urllib.request.urlopen(req, timeout=60))["features"]:
            url, p = f["assets"]["visual"]["href"], f["properties"]
            tile = re.search(r"/(\d+/[A-Z]/[A-Z]{2})/", url)[1]
            tiles.setdefault(tile, []).append((p["eo:cloud_cover"] + p.get("s2:nodata_pixel_percentage", 0), p["datetime"][:10], url))
    return {(day, tile): url for tile, rows in tiles.items() for _, day, url in sorted(rows)[:SCENES_EACH]}


def composite(urls, b):
    with ThreadPoolExecutor(5) as pool:
        stack = np.stack(list(pool.map(lambda u: read(u, b, Resampling.average if b["cell"] > 10 else Resampling.cubic), urls))).astype("f4")
    stack[np.repeat((stack.max(1, keepdims=True) == 0), 3, 1)] = np.nan
    lum = stack.mean(1)
    order = np.argsort(np.where(np.isnan(lum), 1e9, lum), 0)          # pick one real pixel, the median by brightness
    n = np.maximum(1, (~np.isnan(lum)).sum(0))
    k = np.take_along_axis(order, ((n - 1) // 2)[None], 0)
    return np.nan_to_num(np.take_along_axis(stack, k[:, None], 0)[0]).astype("u1")


def without_road(img, cover):
    """The road shows in the picture as grey pixels. Replace them with the hillside beside it."""
    route, lanes = (json.loads((OUT / f).read_text()) for f in ("route.json", "streets.json"))
    p = np.vstack([p for p, _ in open_runs(route)] + [q for s in lanes["streets"] if s["kind"] == "highway" for q, _ in open_runs(s)])
    row, col = (NEAR["north"] - p[:, 1]) / NEAR["cell"], (p[:, 0] - NEAR["west"]) / NEAR["cell"]
    road = np.ones(img.shape[1:], bool)
    road[row.astype(int), col.astype(int)] = False
    d = distance_transform_edt(road)
    hide = d < 2.3
    keep = (~hide & (cover != 50)).astype("f4")
    weight = gaussian_filter(keep, 3) + 1e-4
    fill = np.stack([gaussian_filter(c * keep, 3) / weight for c in img.astype("f4")])
    soft = np.clip(gaussian_filter(hide.astype("f4"), .7) * 1.6, 0, 1)
    return np.clip(img * (1 - soft) + fill * soft, 0, 255).astype("u1")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    store = CACHE / R.SATELLITE
    if store.exists():
        z = dict(np.load(store))
    else:
        urls = scenes() if R.DATES else clear_scenes()
        with ThreadPoolExecutor(3) as pool:
            near = pool.submit(composite, [u for (d, t), u in urls.items()], NEAR)
            far = pool.submit(composite, [u for (d, t), u in urls.items()], FAR)
            cover = pool.submit(read, WORLDCOVER, NEAR, Resampling.nearest)
            z = dict(near=near.result(), far=far.result(), cover=cover.result()[0])
        np.savez_compressed(store, **z)
    z["near"] = without_road(z["near"], z["cover"])
    import matplotlib.pyplot as plt
    for name in ("near", "far"):
        plt.imsave(OUT / f"ground-{name}.jpg", z[name].transpose(1, 2, 0), pil_kwargs={"quality": 88})
    z["cover"].astype("u1").tofile(OUT / "cover.bin")
    (OUT / "ground.json").write_text(json.dumps({
        "near": NEAR, "far": FAR, "cover": {**NEAR, "width": z["cover"].shape[1], "height": z["cover"].shape[0],
        "order": "rows north to south", "classes": {"10": "tree", "20": "shrub", "30": "grass", "40": "crop",
        "50": "built", "60": "bare", "70": "snow", "80": "water", "90": "wetland", "100": "moss"}}}))
    v, n = np.unique(z["cover"], return_counts=True)
    print("satellite", z["near"].shape, z["far"].shape, "cover %", dict(zip(v.tolist(), (100 * n / n.sum()).round(1).tolist())))


if __name__ == "__main__":
    main()
