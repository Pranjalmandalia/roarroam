"""Real ground colour (Sentinel-2) and land cover (ESA WorldCover) around the route.

Writes two colour pictures (near, 10 m; far, 30 m) and a land cover grid, all on the local metre grid.
Colour is the median of late-summer scenes, so clouds and their shadows drop out.
"""
import hashlib
import json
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
from common import CACHE, LOCAL, OUT, open_runs

STAC = "https://earth-search.aws.element84.com/v1/search"
WORLDCOVER = ("https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"
              "ESA_WorldCover_10m_2021_v200_N30E075_Map.tif")
NEAR = dict(west=-9000, south=-14000, east=7000, north=20500, cell=10)
FAR = dict(west=-18000, south=-24000, east=20000, north=36000, cell=30)
# Late summer scenes with little cloud over the road, matching the season of the reference photos.
DATES = {"2021-08-17", "2024-09-20", "2025-09-20", "2026-09-25", "2023-09-26", "2025-09-27", "2024-09-30"}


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
    for y in sorted({d[:4] for d in DATES}):
        q = {"collections": ["sentinel-2-l2a"], "bbox": [77.05, 32.1, 77.4, 32.6], "limit": 200,
             "datetime": f"{y}-08-10T00:00:00Z/{y}-10-01T00:00:00Z"}
        req = urllib.request.Request(STAC, json.dumps(q).encode(), {"Content-Type": "application/json"})
        for f in json.load(urllib.request.urlopen(req, timeout=40))["features"]:
            url, date = f["assets"]["visual"]["href"], f["properties"]["datetime"][:10]
            if date in DATES:
                found[(date, url.split("/43/S/")[1][:2])] = url
    return found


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
    p = np.vstack([route["points"]] + [q for s in lanes["streets"] if s["kind"] == "highway" for q, _ in open_runs(s)])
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
    store = CACHE / "satellite.npz"
    if store.exists():
        z = dict(np.load(store))
    else:
        urls = scenes()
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
