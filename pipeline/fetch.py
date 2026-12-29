"""Download the inputs of one place once and keep them in pipeline/cache."""
import urllib.parse
import urllib.request
from common import CACHE, R, ROOT

UA = {"User-Agent": "route-pipeline/0.1"}
DEM_URL = "https://copernicus-dem-30m.s3.amazonaws.com/{0}/{0}.tif"
OVERPASS = "https://overpass-api.de/api/interpreter"


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    query = (ROOT / "pipeline/overpass.ql").read_text()
    jobs = [(name, DEM_URL.format(f"Copernicus_DSM_COG_10_{tile}_00_DEM"), None) for name, tile in R.DEM.items()]
    jobs += [(name, OVERPASS, urllib.parse.urlencode({"data": query.replace("BBOX", box)}).encode()) for name, box in R.OSM.items()]
    for name, url, data in jobs:
        path = CACHE / name
        if path.exists():
            print("cached", name)
            continue
        with urllib.request.urlopen(urllib.request.Request(url, data, UA), timeout=300) as r:
            path.write_bytes(r.read())
        print("fetched", name)


if __name__ == "__main__":
    main()
