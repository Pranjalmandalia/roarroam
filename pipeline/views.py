"""Finds the places along every road with a wide open view to one side, and what is seen there. Writes views.json.

A view is worked out from the heights: rays go out all round, trees and houses in the way count, and a good one shows
far slopes, a deep valley or high snow. Names come from OpenStreetMap only: peaks in plain sight, and mapped viewpoints.
"""
import json
import numpy as np
from common import OUT, Dem, load_osm, open_runs, to_local, to_lonlat

EVERY = 40                                   # metres between the spots tried
APART, APART_TOWN = 1300, 500                # metres along the road, and as the crow flies, between the views kept
GOOD = 0.6                                   # lowest score kept
AZ = np.radians(np.arange(0, 360, 5))
FAR = np.geomspace(28, 19000, 64)
TREE, HOUSE, EYE = 13, 9, 3                  # metres
ASIDE = np.sin(np.radians(38))               # straight ahead needs no turn of the head
WIDE = np.radians(18)


def roads():
    """[(street index or None, distances, points, long road, roofed parts)], tunnels left out."""
    main = json.loads((OUT / "route.json").read_text())
    roofs = [(t["from_m"], t["to_m"]) for t in main.get("tunnels", [])]
    out = [(None, main["step_m"], p, a, True, roofs) for p, a in open_runs(main)]
    for k, s in enumerate(json.loads((OUT / "streets.json").read_text())["streets"]):
        out += [(k, s["step_m"], p, a, s["kind"] == "highway", [(t["from_m"], t["to_m"]) for t in s.get("tunnels", [])]) for p, a in open_runs(s)]
    return out


class Land:
    """Heights with trees and houses standing on them."""

    def __init__(self):
        self.dem, self.box = Dem(), json.loads((OUT / "ground.json").read_text())["cover"]
        cover = np.fromfile(OUT / "cover.bin", "u1").reshape(self.box["height"], self.box["width"])
        self.tall = np.where(cover == 10, TREE, 0).astype(float)
        homes = [(h["e"], h["n"]) for h in json.loads((OUT / "town.json").read_text())["houses"]]
        homes += [tuple(b[:2]) for b in json.loads((OUT / "features.json").read_text())["buildings"]]
        r, c, ok = self.cell(*np.array(homes).T)
        self.tall[r[ok], c[ok]] = HOUSE

    def cell(self, e, n):
        r, c = ((self.box["north"] - n) / self.box["cell"]).astype(int), ((e - self.box["west"]) / self.box["cell"]).astype(int)
        return r, c, (r >= 0) & (c >= 0) & (r < self.box["height"]) & (c < self.box["width"])

    def at(self, e, n):
        z = self.dem.at(*[a.reshape(e.shape) for a in to_lonlat(e, n)])
        r, c, ok = self.cell(e, n)
        top = z.copy()
        top[ok] += self.tall[r[ok], c[ok]]
        return z, top


def look(land, q):
    """For each spot and direction: how good the view is, and the middle of what is seen (distance, height)."""
    e, n = (q[:, None, None, k] + f(AZ)[None, :, None] * FAR for k, f in ((0, np.sin), (1, np.cos)))
    z, top = land.at(e, n)
    eye = q[:, 2, None, None] + EYE
    slope = (top - eye) / FAR
    before = np.concatenate([np.full(slope.shape[:2] + (1,), -9.), np.maximum.accumulate(slope, 2)[..., :-1]], 2)
    seen = ((z - eye) / FAR >= before) & (FAR > 250)
    share = seen.mean(2) / (FAR > 250).mean()
    drop = np.where(seen, eye - z, 0).max(2)
    snow = np.where(seen & (FAR > 1500), z, 0).max(2)
    score = share + .8 * np.clip(drop / 350, 0, 1) + .7 * np.clip((snow - 4000) / 1000, 0, 1) - 2 * np.clip(slope.max(2) - .6, 0, 1)
    score = sum(np.roll(score, k, 1) for k in range(-3, 4)) / 7
    order = np.cumsum(seen, 2)
    mid = np.argmax(order >= np.maximum(1, order[..., -1:] * .6), 2)
    return score, drop, snow, FAR[mid], np.take_along_axis(z, mid[..., None], 2)[..., 0]


def clear(land, a, b):
    """Nothing stands between the eye at a and the top b."""
    far = np.hypot(*(b[:2] - a[:2]))
    t = np.linspace(28 / far, .97, 220)
    _, top = land.at(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
    return bool((top < a[2] + EYE + (b[2] - a[2] - EYE) * t + 4).all())


def main():
    land, (nodes, _) = Land(), load_osm()
    marked = [(o["tags"], *to_local(o["lat"], o["lon"])[0]) for o in nodes.values() if o.get("tags", {}).get("natural") == "peak" or o.get("tags", {}).get("tourism") == "viewpoint"]
    peaks = [(t["name"], np.array([e, n, land.at(np.array([e]), np.array([n]))[0][0]])) for t, e, n in marked if t.get("natural") == "peak" and t.get("name")]
    posts = [(t.get("name"), np.array([e, n])) for t, e, n in marked if t.get("tourism") == "viewpoint"]
    found = []
    for road, step, p, first, long, roofs in roads():
        i = np.arange(int(25 / step), len(p) - int(25 / step), max(1, int(EVERY / step)))
        for part in (i[k:k + 150] for k in range(0, len(i), 150)):
            q, way = p[part], p[np.minimum(part + 3, len(p) - 1), :2] - p[np.maximum(part - 3, 0), :2]
            score, drop, snow, mid, high = look(land, q)
            line = np.arctan2(way[:, 0], way[:, 1])
            score[np.abs(np.sin(AZ[None] - line[:, None])) < ASIDE] = -9
            for k in range(len(part)):
                at_m = (part[k] + first) * step
                if any(a - 110 < at_m < b + 110 for a, b in roofs):
                    continue
                post = min(posts, key=lambda o: np.hypot(*(o[1] - q[k, :2])), default=(None, np.array([1e9, 1e9])))
                by = np.hypot(*(post[1] - q[k, :2])) < 90
                a = int(score[k].argmax())
                found.append(dict(street=road, long=long, at_m=round(float(at_m), 1), q=q[k], line=line[k], az=AZ[a], score=score[k, a] + .35 * by, scores=score[k], drop=drop[k, a], snow=snow[k, a],
                                  target=[*(q[k, :2] + mid[k, a] * np.array([np.sin(AZ[a]), np.cos(AZ[a])])), high[k, a]], post=post[0] if by else None))

    kept = []
    for v in sorted(found, key=lambda v: -v["score"]):
        if v["score"] < GOOD:
            break
        if any(np.hypot(*(v["q"][:2] - o["q"][:2])) < APART_TOWN or (v["long"] and v["street"] == o["street"] and abs(v["at_m"] - o["at_m"]) < APART) for o in kept):
            continue
        kept.append(v)
        for name, top in sorted(peaks, key=lambda o: -o[1][2]):       # the highest named peak in that direction, or close to as good a one
            d = top[:2] - v["q"][:2]
            az, far = np.arctan2(*d), np.hypot(*d)
            if far < 17000 and abs(np.sin(az - v["line"])) > ASIDE and v["scores"][int(round(np.degrees(az) % 360 / 5)) % len(AZ)] > v["scores"].max() - .45 and clear(land, v["q"], top):
                v["peak"], v["target"] = name.replace("  ", " "), [*top[:2], v["q"][2] + (top[2] - v["q"][2]) * .72]        # a little below the top, so the valley shows too
                break
    kept.sort(key=lambda v: (v["street"] is not None, v["street"] or 0, v["at_m"]))
    rows = []
    for v in kept:
        name = v["post"] or (v.get("peak") and f"View of {v['peak']}") or ("Valley view" if v["drop"] > 200 else "Snow peaks" if v["snow"] > 4700 else "Mountain view")
        rows.append({**({} if v["street"] is None else {"street": v["street"]}), "at_m": v["at_m"], "name": name, "named": bool(v["post"] or v.get("peak")), "target": [round(float(x), 1) for x in v["target"]]})
    (OUT / "views.json").write_text(json.dumps({"note": "Worked out from the heights. Names are from OpenStreetMap where named is true.", "views": rows}, ensure_ascii=False, indent=1))
    for where, some in (("main road", [r for r in rows if "street" not in r]), ("highway", [r for r, v in zip(rows, kept) if v["long"] and "street" in r]), ("town", [r for r, v in zip(rows, kept) if not v["long"]])):
        print(f"{len(some)} views, {where}:", ", ".join(f"{r['at_m'] / 1000:.1f} {r['name']}" for r in some))


if __name__ == "__main__":
    main()
