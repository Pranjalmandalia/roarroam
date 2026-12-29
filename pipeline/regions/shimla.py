"""Shimla: Cart Road from the bus stand to Sanjauli and on by Dhalli and Kufri to Fagu, the streets of the town, and the villages round it."""
ID, NAME = "shimla", "Cart Road and Kufri road, Shimla"
ORIGIN = 31.10, 77.172                       # of the local metre grid
OSM = {"osm_shimla_wide.json": "31.035,77.090,31.195,77.320"}
DEM = {"N31E077.tif": "N31_00_E077", "N31E076.tif": "N31_00_E076", "N30E077.tif": "N30_00_E077", "N30E076.tif": "N30_00_E076"}
SATELLITE = "satellite_shimla_wide.npz"

# The main road
PLACES = ["ISBT Shimla (New Bus Stand)", "Old ISBT", "The Lift", "Chota Shimla", "Sanjauli", "Dhalli", "Kufri", "Fagu"]
SHORT = {"ISBT Shimla (New Bus Stand)": "ISBT Shimla", "Old ISBT": "Old Bus Stand"}
END = None
LEAVING = "the bus stand"
STYLES = [{"from_km": 0.0, "name": "Cart Road", "width_m": 7.0, "lines": True, "edge": "rail_striped"}, {"from_km": 12.5, "name": "Hindustan–Tibet Road", "width_m": 7.5, "lines": True, "edge": "rail_striped"}]
STYLES_SOURCE = "estimated"


def is_main(t):
    return t.get("name") in ("Cart Road", "Sanjauli Bazar", "Shimla Bypass", "Dhalli Tunnel") or t.get("ref") in ("NH5", "NH22")


# Streets. Boxes are west, south, east, north on the local grid.
TOWN = [(-6700, -4600, 4900, 2300), (4500, 2300, 6100, 4600), (6500, 700, 7900, 2000), (7900, -700, 9600, 900), (-400, 2000, 1300, 3300), (11900, -2100, 13200, -900)]      # Jutogh to Dhalli, Mashobra, Charabra, Kufri, Bharari, Fagu
AROUND = [(-6700, -6000, 13200, 9800)]        # proper roads between the villages, as far as Naldehra and Baldeyan
BLOCKS = True
THROUGH = HIGHWAY = None
RIVERS, BED, BRIDGES = {}, None, {}

# Ground
NEAR = dict(west=-8000, south=-7500, east=14500, north=11000, cell=10)
FAR = dict(west=-20000, south=-18000, east=26800, north=24000, cell=30)
# Clear autumn days after the rains, with the slopes still green.
DATES = {"2019-10-22", "2020-10-01", "2020-10-06", "2020-10-11", "2020-10-16", "2021-10-16", "2021-10-21"}
SCENES = dict(bbox=[77.0, 31.0, 77.35, 31.2], season=("09-25", "10-31"), grid="/43/R/")

NEAR_BUILDING = 1500                         # whole hillsides of houses face the town
FILL = (-3430, -4000, 2790, 1830)            # the map has all the houses in this box; outside it the gaps are filled in
DRESS = dict(near={}, front=0)               # all of its villages lie in the boxes above
DRESS_HIGHWAY = None

# Town
OLD = {"Mall Road", "The Ridge", "off the Ridge", "Lakkar Bazaar Road", "Ridge Sanjauli Road", "Vice Regal Road", "Jakhoo Temple Road", "DC Office Road", "Ripon Hospital Road", "Nabha"}
BUSY = {"Mall Road", "Lower Bazaar", "Lakkar Bazaar Road", "Sanjauli Bazar", "The Ridge"}
MARKS = {"Christ Church": dict(kind="church", what="Church", name="Christ Church", clear=16, box=True), "Rashtrapati Niwas": dict(kind="lodge", what="Historic building", name="Viceregal Lodge", clear=0, box=True),
         "Jakhoo Temple": dict(kind="hanuman", name="Jakhoo Temple", clear=22, yard=64),
         "Gaiety Theater": dict(kind="gaiety", what="Theatre", name="Gaiety Theatre", clear=0, way=1096760038), "Municipal Corporation": dict(kind="hall", what="Historic building", name="Town Hall", clear=0, way=155957577)}
WIDE = {"The Ridge": 16, "Mall Road": 6.5}    # the Ridge is a paved square rather than a street
SURFACE = {"unclassified", "living_street", "service"}, "asphalt"
SQUARES = [dict(kind="square", name="The Ridge", what="Town square", e=235, n=522, angle=0, length=130, depth=46, flag=(196, 546))]
PADS = [86866970, 86866129]                  # Christ Church and the Viceregal Lodge
CLEAR = []
EXPECT = None                                # no outside figures to compare the main road with
STEEPEST_STREET = .30                        # some lanes climb straight up the hill
STEEPEST = 17
FLOORS = {"old": 2, "bazaar": 4, "flats": 4, "village": 2}
SPOTS = [("The Ridge", (264, 527), (365, 490)), ("Mall Road", (150, 520), (250, 480)), ("Viceregal Lodge", (-2860, 330), (-2958, 361)), ("Jakhoo Temple", (1110, 140), (1140, 125)), ("Sanjauli", (2100, 330), (2300, 380)), ("Mashobra", (5261, 3415), (5287, 4013)), ("Kufri", (8718, 77), (9300, -300))]


def zone(e, n, street):
    if street in OLD:
        return "old"                                  # the hill station: gables, timber fronts and verandas
    if street in ("Lower Bazaar", "Sanjauli Bazar") or -400 < e < 700 and 250 < n < 600:
        return "flats" if e > 700 else "bazaar"
    if e > 4900 or n > 2300 or e < -5000:
        return "village"                              # the country round it
    return "flats"                                    # pale plastered houses of four and five floors


# Fun
STOPS_AT = []
BOARDS = []
JOKES = [["This town has more bends", "than your career plan."], ["The Mall ahead. Window", "shopping has zero CAPEX."], ["Monkeys here negotiate", "better than you."],
         ["Every road goes up.", "Unlike your CGPA."], ["Toy train: slow, steady,", "still ahead of your report."]]
