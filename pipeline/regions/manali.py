"""Manali: the old road to Rohtang Pass, the highway through the Atal Tunnel to Sissu, and the villages from Jagatsukh."""
ID, NAME = "manali-rohtang", "Manali to Rohtang Pass"
ORIGIN = 32.31, 77.20                        # of the local metre grid
# Map files, and the area asked for: south, west, north, east.
OSM = {"osm.json": "32.22,77.13,32.40,77.27",             # Manali and the old Rohtang road
       "osm_tunnel.json": "32.28,77.07,32.52,77.215",     # Solang, the Atal Tunnel and Sissu
       "osm_south.json": "32.18,77.17,32.23,77.23"}       # the left bank from Jagatsukh to Manali
DEM = {"N32E077.tif": "N32_00_E077"}
SATELLITE = "satellite.npz"

# The main road
PLACES = ["Manali", "Palchan", "Kothi", "Gulaba", "Marhi", "Rohtang Pass"]
SHORT = {}                                   # map names said shorter
END = None                                   # where the road stops, if that is no place
LEAVING = "Manali"
# Road character by distance, judged by eye from open photos taken along the road on 2022-09-07
# (Wikimedia Commons, "Rohtang Pass from Manali vrtmrgmpksk", Vinayaraj, CC BY-SA 4.0).
# OpenStreetMap has no width for this road, so widths are estimates.
STYLES = [
    {"from_km": 0.0, "name": "highway", "width_m": 7.0, "lines": True, "edge": "rail_striped"},
    {"from_km": 9.6, "name": "old road", "width_m": 5.5, "lines": False, "edge": "blocks"},
    {"from_km": 33.0, "name": "upper road", "width_m": 7.0, "lines": True, "edge": "blocks"},
]
STYLES_SOURCE = "estimated from open photos"


def is_main(t):
    """NH3 up to the Palchan fork, then the road tagged old_ref=NH3."""
    return t.get("ref") == "NH3" or t.get("old_ref") == "NH3"


# Streets. Boxes are west, south, east, north on the local grid.
TOWN = [(-2700, -8000, -430, -4250), (-700, -12620, 900, -7990)]     # Manali, and the villages from Jagatsukh up to it, east of the Beas
THROUGH = dict(road="Old Kulu Highway", town="Manali",               # a street in the making, a through road for the game
               villages=["Jagatsukh", "Mujuri", "Arjun Gupha", "Prini", "Aleo"])
RIVERS = {"Beas": 22.0, "Manalsu Nala": 13.0}                        # width in metres
BED = (-13220, -7990)                                                # south and north end of the valley floor outside town where they get a bed of their own
BRIDGES = {64980253: "truss"}      # the red steel bridge into Old Manali, known from a 2009 photo beside River Music and Gaurav guest house

# A second long road, from the main one to a far end.
HIGHWAY = dict(
    ref="NH3", end=(32.4801, 77.1260),                               # the last village of Sissu, before the next bridge
    name="Manali–Leh Highway", width=7.5,
    rivers={"Chandra": 42., "Chandra River": 42.},                   # width in metres, judged from the satellite picture
    places=["Solang Valley", "Dhundi", "Teling", "Sissu"],
    # Looks of the tunnel mouths, from photos on Wikimedia Commons (Atal Tunnel 01; Atal Tunnel Entrance (South Portal), Manali).
    portals={"Atal Tunnel": [dict(name="Atal Tunnel, south portal", text=["SOUTH PORTAL", "ATAL TUNNEL, ROHTANG"], look="canopy"),
                             dict(name="Atal Tunnel, north portal", text=["BORDER ROADS ORGANISATION", "ATAL TUNNEL, ROHTANG", "NORTH PORTAL"], look="hall")]})

# Ground
NEAR = dict(west=-9000, south=-14000, east=7000, north=20500, cell=10)
FAR = dict(west=-18000, south=-24000, east=20000, north=36000, cell=30)
# Late summer scenes with little cloud over the road, matching the season of the reference photos.
DATES = {"2021-08-17", "2024-09-20", "2025-09-20", "2026-09-25", "2023-09-26", "2025-09-27", "2024-09-30"}
SCENES = dict(bbox=[77.05, 32.1, 77.4, 32.6], season=("08-10", "10-01"), grid="/43/S/")

# Buildings out of town, this near the long roads
NEAR_BUILDING = 450
FILL = True                                  # houses the map misses are filled in along the streets
# Per road, in metres along it. busy: roadside stalls here. fronts: buildings that face the road get a shopfront.
# parking: from, to, how full. rows: open shops seen in a photo (side, start, widths).
DRESS = dict(busy=[(8600, 9780)], fronts=[(7000, 13000), (33700, 34400)], parking=[(8450, 9900, .5), (12150, 12950, .22), (33880, 34330, .5)], poles=[(7300, 11300)],
             rows=[(-1, 9058, (4.6, 5.4, 4.2, 5.0)), (1, 9078, (6.0, 4.4))])          # km 9.05, Palchan
DRESS_HIGHWAY = dict(near={"Solang Valley": 420, "Sissu": 380}, front=900)            # stalls this far, and shopfronts this far, around these places

# Town
BUSY = {"The Mall", "The Mall Road", "Peddler Street", "Manu Mandir Street", "Model Town Road", "Gurudwara Road", "School Road", "Vashisht Temple Road", "Ardarsh Market", "Siyali Mahadev Market"}
MARKS = {"Hadimba Devi Temple": dict(kind="hadimba", name="Hadimba Temple", clear=26)}
WIDE = {}                                    # streets with an estimated width of their own, metres
SURFACE = None                               # what streets are paved with where the map does not say: the game decides by street type
SQUARES = []                                 # open places kept free of trees
PADS = []                                    # buildings, by map id, whose yard is level with the street
CLEAR = [(-1792, -6832, 16)]                 # no houses here: the temple yard
EXPECT = dict(length_km=51, start_m=2050, finish_m=3978)   # what the brief says of the main road
STEEPEST_STREET = .20
STEEPEST = 9                                 # metres of slope a house may stand across
FLOORS = {"village": 2, "hotels": 3, "bazaar": 4}
# Start points: name, a point by the street, and a point to look towards.
SPOTS = [("Mall Road", (-985, -7180), (-1010, -7380)), ("Old Manali bridge", (-1912.5, -6339), (-1900.5, -6354)),
         ("Hadimba Temple", (-1700, -6915), (-1792, -6832)), ("Vashisht", (-1155, -5080), (-1152, -4949))]


def zone(e, n, street):
    if n < -7990 or n > -6400 and e < -1850 or n > -5150 and e > -1350 or e < -1950 and n < -7050 or e < -1300 and n < -7450:
        return "village"                              # Old Manali, Vashisht, Dhungri, Siyal: stone, timber and slate among the guest houses
    if -1420 < e < -880 and -7700 < n < -7000:
        return "bazaar"                               # Mall Road and Model Town: brick and plaster, three to five floors
    return "hotels"


# Fun
STOPS_AT = [34018]   # chosen by hand on the main road: flat ground just past the map's dhaba at Marhi
# ~ is a space that never breaks. Wanted kilometre, text, and what it should stand before (or None).
BOARDS = [
    (0.7, ["Peep peep, don't sleep.", "This is not a 9~am class."], None),
    (3.5, ["L-Square is 2,700~km", "behind you. Keep moving."], None),
    (7.0, ["Drive slow. Your CGPA", "already crashed."], None),
    (12.9, ["This climb is steeper than", "your learning curve."], "steep"),
    (16.5, ["Overtaking here", "has negative NPV."], None),
    (22.1, ["Sharp curve ahead.", "Relative grading applies."], "bend"),
    (24.0, ["Hairpin bend: please pivot", "your strategy."], "hairpin"),
    (29.0, ["Landslide zone. Like", "Day Zero, stay calm."], None),
    (33.4, ["Night canteen,", "3,300~m branch: 600~m"], None),
    (36.5, ["Drive slow. Your CGPA", "already crashed."], "hairpin"),
    (42.3, ["Overtaking here", "has negative NPV."], None),
    (46.0, ["Peep peep, don't sleep.", "This is not a 9~am class."], None),
    (50.36, ["Congratulations.", "You have been converted."], None),
]
JOKES = []           # besides the ones every place shares
