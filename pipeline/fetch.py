"""Download the inputs once and keep them in pipeline/cache."""
import urllib.parse
import urllib.request
from common import CACHE, DEM_FILE, OSM_FILE, OSM_SOUTH, OSM_TUNNEL, ROOT

UA = {"User-Agent": "route-pipeline/0.1"}
TILE = "Copernicus_DSM_COG_10_N32_00_E077_00_DEM"
DEM_URL = f"https://copernicus-dem-30m.s3.amazonaws.com/{TILE}/{TILE}.tif"
OVERPASS = "https://overpass-api.de/api/interpreter"


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    jobs = [(DEM_FILE, DEM_URL, None),
            *((file, OVERPASS, urllib.parse.urlencode({"data": (ROOT / "pipeline" / query).read_text()}).encode())
              for file, query in ((OSM_FILE, "overpass_query.ql"), (OSM_TUNNEL, "overpass_tunnel.ql"), (OSM_SOUTH, "overpass_south.ql")))]
    for path, url, data in jobs:
        if path.exists():
            print("cached", path.name)
            continue
        with urllib.request.urlopen(urllib.request.Request(url, data, UA), timeout=300) as r:
            path.write_bytes(r.read())
        print("fetched", path.name)


if __name__ == "__main__":
    main()
