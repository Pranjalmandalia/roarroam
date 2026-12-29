"""The roads from Shimla to Manali, cut into stages. Each stage is a place of its own and joins the next at its end.

All stages run from the Shimla side to the Manali side. box: south, west, north, east. via: points the road goes through, from its start to
its end. towns: places whose streets can be ridden, with metres round them. The rest of a stage is worked out here, the same way for all.
"""
from types import SimpleNamespace
import numpy as np
from rasterio.warp import transform

FAGU, AUT, MANDI, MANALI = (31.0872616, 77.3032488), (31.7435573, 77.2083804), (31.69097, 76.93515), (32.2378588, 77.1897227)
ROADS = {
    "narkanda": dict(town="Narkanda", name="Hindustan–Tibet Road, Fagu to Narkanda", box=(31.055, 77.27, 31.29, 77.50), via=[FAGU, (31.120, 77.357), (31.208, 77.400), (31.2575, 77.4600)],
                     places=["Fagu", "Theog", "Sandhu", "Matiana", "Shilaru", "Narkanda"], towns={"Theog": 900, "Matiana": 450, "Narkanda": 700},
                     intro="Apple country: along the high ridge from Fagu through Theog to Narkanda.", width=8.0),
    "ani": dict(town="Ani", name="Narkanda to Ani by the Sutlej", box=(31.225, 77.34, 31.47, 77.50), via=[(31.2575, 77.4600), (31.318, 77.448), (31.3405, 77.4400), (31.4345, 77.4190)],
                places=["Narkanda", "Kumarsain", "Sainj", "Luhri", "Anni"], short={"Anni": "Ani"}, towns={"Narkanda": 700, "Kumarsain": 500, "Luhri": 350, "Anni": 700},
                intro="From apple orchards down to the hot Sutlej gorge, and up again on the narrow road to Ani.", width=6.5),
    "jalori": dict(town="Banjar", name="Jalori Pass road", box=(31.405, 77.17, 31.775, 77.47), via=[(31.4345, 77.4190), (31.5350, 77.3720), (31.6370, 77.3450), (31.6890, 77.2800), AUT],
                   places=["Anni", "Kamand", "Jalori Galu", "Shoja", "Jibhi", "Banjar", "Balichowki", "Aut"], short={"Anni": "Ani", "Jalori Galu": "Jalori Pass"}, towns={"Anni": 700, "Jibhi": 400, "Banjar": 700, "Aut": 400},
                   intro="Over Jalori Pass: steep, narrow and full of deodar forest, then down by Jibhi and Banjar to the Beas.", width=5.5),
    "bilaspur": dict(town="Bilaspur", name="Shimla to Bilaspur", box=(31.07, 76.72, 31.37, 77.15), via=[(31.11420, 77.10200), (31.2070, 76.9760), (31.2490, 76.8860), (31.3300, 76.7600)],
                     places=["Ghanaharet", "Dharog", "Bangora", "Bharaighat", "Namhol", "Bilaspur"], towns={"Bilaspur": 1300, "Namhol": 350},
                     intro="Down from the pine hills of Shimla to the wide Sutlej at Bilaspur.", width=8.0),
    "mandi": dict(town="Mandi", name="Bilaspur to Mandi", box=(31.31, 76.72, 31.74, 76.98), via=[(31.3300, 76.7600), (31.4580, 76.8600), (31.5310, 76.8960), MANDI],
                  places=["Bilaspur", "Dahar", "Kathwaharn", "Sundarnagar", "Dhanotu", "Bhangrotu", "Gutkar", "Mandi"], short={"Sundarnagar": "Sundernagar"}, towns={"Bilaspur": 1300, "Sundarnagar": 1000, "Mandi": 1300},
                  intro="Low green hills and the plain of Sundernagar, on to the old temple town of Mandi on the Beas.", width=9.0),
    "pandoh": dict(town="Pandoh", name="Beas gorge, Mandi to Aut", box=(31.64, 76.89, 31.775, 77.24), via=[MANDI, (31.6690, 77.0560), AUT],
                   places=["Mandi", "Pandoh", "Thalout", "Aut"], towns={"Mandi": 1300, "Pandoh": 500, "Aut": 400},
                   intro="Up the gorge of the Beas, past Pandoh dam and through the long tunnels to Aut.", width=9.0),
    "kullu": dict(town="Kullu", name="Kullu valley, Aut to Manali", box=(31.71, 77.04, 32.25, 77.25), via=[AUT, (31.8980, 77.1510), (31.9700, 77.1130), (32.1180, 77.1470), MANALI],
                  places=["Aut", "Panarsa", "Nagwain", "Bhuntar", "Dhalpur", "Kullu", "Raison", "Katrain", "Patlikuhal", "Kalath", "Chhyal"], towns={"Aut": 400, "Bhuntar": 700, "Kullu": 1300, "Patlikuhal": 450},
                  intro="Up the wide Kullu valley beside the Beas, between orchards, with the snow peaks ahead.", width=9.0),
}
TOWN_AT = {"Theog": (31.120, 77.357), "Matiana": (31.208, 77.400), "Narkanda": (31.2560, 77.4605), "Kumarsain": (31.318, 77.448), "Luhri": (31.341, 77.429), "Anni": (31.4345, 77.4190), "Jibhi": (31.592, 77.353),
           "Banjar": (31.637, 77.345), "Aut": (31.743, 77.208), "Bilaspur": (31.335, 76.760), "Namhol": (31.260, 76.866), "Sundarnagar": (31.530, 76.892), "Mandi": (31.708, 76.932), "Pandoh": (31.670, 77.055),
           "Bhuntar": (31.880, 77.150), "Kullu": (31.960, 77.110), "Patlikuhal": (32.118, 77.147)}
JOKES = [["Next chai: 2 km.", "Next network: who knows."], ["Apple season. Better", "margins than your case."], ["This road is older", "than your syllabus."],
         ["Truck ahead. Patience", "is also a strategy."], ["Slow down. The view", "has no deadline."], ["Bends ahead. Unlike", "your plan A."]]


def settings(key, r):
    south, west, north, east = r["box"]
    lat, lon = round((south + north) / 2, 3), round((west + east) / 2, 3)
    grid = f"+proj=tmerc +lat_0={lat} +lon_0={lon} +k=1 +datum=WGS84 +units=m"
    local = lambda pts: np.column_stack(transform("EPSG:4326", grid, [p[1] for p in pts], [p[0] for p in pts]))
    (w, s), (e, n) = local([(south, west), (north, east)])
    near = lambda v, m, up: int((np.ceil if up else np.floor)(v / m) * m)
    NEAR = dict(west=near(w, 500, 0), south=near(s, 500, 0), east=near(e, 500, 1), north=near(n, 500, 1), cell=10)
    FAR = dict(west=near(w - 12000, 1200, 0), south=near(s - 12000, 1200, 0), east=near(e + 12000, 1200, 1), north=near(n + 12000, 1200, 1), cell=30)
    x, y = transform(grid, "EPSG:4326", [FAR["west"], FAR["east"]] * 2, [FAR["south"]] * 2 + [FAR["north"]] * 2)
    tiles = [(a, b) for a in range(int(min(y)), int(max(y)) + 1) for b in range(int(min(x)), int(max(x)) + 1)]
    at = dict(zip(r["towns"], local([TOWN_AT[t] for t in r["towns"]])))
    boxes = [(c[0] - m, c[1] - m, c[0] + m, c[1] + m) for c, m in zip(at.values(), r["towns"].values())]
    short = r.get("short", {})
    pace = 15 if r["width"] >= 8 else 11
    return SimpleNamespace(
        ID=key, NAME=r["name"], ORIGIN=(lat, lon), OSM={f"osm_{key}.json": f"{south},{west},{north},{east}"},
        DEM={f"N{a}E{b:03}.tif": f"N{a}_00_E{b:03}" for a, b in tiles}, SATELLITE=f"satellite_{key}.npz",
        VIA=r["via"], PLACES=r["places"], SHORT=short, END=None, LEAVING=r["places"][0], is_main=lambda t: True,
        CLASS=dict(trunk=1, trunk_link=1, primary=1.05, secondary=1.25, tertiary=1.6),
        STYLES=[{"from_km": 0.0, "name": r["name"], "width_m": r["width"], "lines": True, "edge": "rail_striped"}], STYLES_SOURCE="estimated",
        TOWN=boxes, AROUND=None, THROUGH=None, HIGHWAY=None, BRIDGES={}, BED="road", BLOCKS=True,
        RIVERS={"Beas": 38.0, "Beas River": 38.0, "Satluj": 55.0, "Sutlej": 55.0, "Satluj River": 55.0, "Sutlej River": 55.0, "Parvati River": 26.0, "Tirthan River": 14.0, "Sainj River": 16.0},
        NEAR=NEAR, FAR=FAR, DATES=None, SCENES=dict(bbox=[west, south, east, north], season=("09-20", "11-05")),
        NEAR_BUILDING=500, FILL=True, DRESS=dict(near={}, front=0), DRESS_HIGHWAY=None,
        WIDE={}, SURFACE=None, SQUARES=[], PADS=[], MARKS={}, CLEAR=[], BUSY=set(), EXPECT=None, STEEPEST_STREET=.30, STEEPEST=14,
        FLOORS={"flats": 3, "bazaar": 3, "village": 2}, SPOTS=[], STOPS_AT=[], BOARDS=[], JOKES=JOKES,
        zone=lambda e, n, street: next(("flats" if m >= 900 else "bazaar" if m >= 600 and np.hypot(e - c[0], n - c[1]) < 250 else "village" for c, m in zip(at.values(), r["towns"].values()) if max(abs(e - c[0]), abs(n - c[1])) <= m), "village"),
        ABOUT=dict(town=r["town"], start=dict(name=short.get(r["places"][0], r["places"][0]), at_m=60), intro=r["intro"], card=r["name"], finish="You made it. Press G for your ride card.",
                   roads=[dict(from_km=0, name=r["name"], cruise=pace, traffic=pace - 1)], streets=dict(cruise=7, traffic=6), highways=dict(cruise=10, traffic=9)))


STAGES = {k: settings(k, r) for k, r in ROADS.items()}
