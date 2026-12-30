"""Coorg: Madikeri, the lanes round it, the road past Hebbettageri and Mukkodlu, and the jeep track up to Mandalpatti."""
ID, NAME = "coorg", "Madikeri to Mandalpatti"
ORIGIN = 12.48, 75.73                        # of the local metre grid
OSM = {"osm_coorg.json": "12.36,75.64,12.60,75.82"}
DEM = {"N12E075.tif": "N12_00_E075"}
SATELLITE = "satellite_coorg.npz"
LAND = "ghats"

# The main road
TRACK = 16.69                                   # km at which the tarmac ends
VIA = [(12.4142, 75.7372), (12.4201, 75.7390), (12.4450, 75.7336), (12.4824, 75.7339), (12.5208, 75.7207), (12.5424, 75.7037)]
GRADE = dict(unclassified=.13, track=.18)
ALSO = {"unclassified", "residential", "track"}      # the end of the road is a lane, then a track
CLASS = dict(primary=1, secondary=1.1, tertiary=1.2, unclassified=1.4, residential=1.8)
PLACES = ["Madikeri", "Hebbettageri", "Mukkodlu", "Mandalpatti last jeep point"]
SHORT = {"Mandalpatti last jeep point": "Mandalpatti"}
END = None
LEAVING = "Raja's Seat"
STYLES = [{"from_km": 0.0, "name": "Madikeri", "width_m": 6.5, "lines": False, "edge": "none"}, {"from_km": 2.3, "name": "Mandalpatti road", "width_m": 4.4, "lines": False, "edge": "none", "surface": "lane",
           "broken": [[3.95, 4.2, .5], [5.1, 5.18, .42], [7.3, 7.36, .4], [8.3, 8.62, .52], [10.4, 10.47, .42], [12.4, 12.75, .5], [14.2, 14.28, .42], [14.9, 15.2, .48], [15.97, 16.69, .47]]},
          {"from_km": TRACK, "name": "Jeep track", "width_m": 8.5, "lines": False, "edge": "none", "surface": "dirt"},      # wide bare ground where the jeeps wait, at both ends
          {"from_km": TRACK + .1, "name": "Jeep track", "width_m": 4.2, "lines": False, "edge": "none", "surface": "dirt", "slabs": [[17.2, 17.34], [17.62, 17.9], [18.3, 18.42], [18.62, 18.95], [19.15, 19.45], [19.68, 19.8]]},
          {"from_km": 19.83, "name": "Jeep track", "width_m": 8.5, "lines": False, "edge": "none", "surface": "dirt"}]      # roughly where riders' videos show bare rock
STYLES_SOURCE = "estimated from open photos and riders' videos"


def is_main(t):
    return True


# Streets. Boxes are west, south, east, north on the local grid.
TOWN = [(-900, -8000, 2100, -5000)]
AROUND = [(-5500, -9500, 6500, 8500)]
BLOCKS = True
THROUGH = HIGHWAY = None
BED = "road"
RIVERS, BRIDGES = {"Harangi": 9.0, "Avandi": 8.0}, {}

JEEPS = [(16.7, 1, 6), (16.67, -1, 4), (19.84, 1, 7), (19.86, -1, 7)]      # where the videos show them waiting

# Ground
NEAR = dict(west=-6500, south=-11000, east=7500, north=10000, cell=10)
FAR = dict(west=-21000, south=-24000, east=21000, north=24000, cell=30)
DATES = None                                 # the clearest days after the rains, while the hills are green
SCENES = dict(bbox=[75.66, 12.38, 75.80, 12.57], season=("10-20", "12-31"))

PARK_AT_HOMES = True                         # no cars left along the forest lanes
NEAR_BUILDING = 500
FILL = True                                  # the map has few of the town's houses
DRESS = dict(near={"Hebbettageri": 120, "Mukkodlu": 90}, front=0)
DRESS_HIGHWAY = None

# Town
WIDE, SURFACE, PADS, CLEAR, EXPECT = {}, None, [], [], None
BUSY = {"Main Road", "College Road", "Mahatma Gandhi Road", "Ganapathi Street"}
MARKS = {"Raja Seat": dict(kind="rajaseat", what="Garden and viewpoint", name="Raja's Seat", clear=14),
         "Gaddige": dict(kind="gaddige", what="Royal tomb", name="Raja's Tomb (Gaddige)", clear=16, way=1378701480, box=True),
         "Gaddige, second": dict(kind="gaddige", what="Royal tomb", name="Second royal tomb", clear=16, way=1378701479, box=True),
         "Omkareshwara Temple": dict(kind="omkareshwara", name="Omkareshwara Temple", clear=0, box=True),
         "Madikeri Museum": dict(kind="museum", what="Museum in the old church", name="Madikeri Museum", clear=0, box=True)}
SQUARES = [dict(kind="fort", name="Madikeri Fort", what="Palace and old fort", e=943.5, n=-6524, angle=0, length=55, depth=56, yard=(936, -6531, 196, 184), osm="relation/6432141",
                wall=[(1026, -6618), (1030, -6540), (1012, -6478), (975, -6442), (915, -6440), (840, -6482), (836, -6560), (880, -6606), (930, -6620), (1026, -6618)],      # an estimate
                gates=[(979, -6621)], statues=[(1023, -6556), (1023, -6563)]),
           dict(kind="courthouse", name="Old Courthouse", what="Old fort building", e=877, n=-6522, angle=0, length=40, depth=62, osm="relation/19888565"),
           # At the two ends of the track, as riders' videos show them. Where exactly they stand is an estimate.
           dict(kind="foresthut", what="Forest check post", e=-1070.2, n=4544.3, angle=0.875, length=8, depth=8, generated=True),
           dict(kind="trackgate", what="Gate to the viewpoint", e=-2663.7, n=6823.7, angle=0.974, length=9, depth=3, generated=True),
           dict(kind="railing", what="Viewpoint", e=-2842.0, n=6845.7, angle=1.568, length=14, depth=20, generated=True)]
STEEPEST_STREET, STEEPEST = .30, 14
FLOORS = {"kodagu_town": 2, "kodagu": 1}
SPOTS = [("Raja's Seat", (761, -7316), (700, -7100)), ("Madikeri Fort", (985, -6625), (1090, -6580)), ("Omkareshwara Temple", (1229, -6577), (1180, -6540)), ("Raja's Tomb (Gaddige)", (1090, -5140), (1000, -5000)), ("Abbi Falls", (-1130, -2380), (-1300, -2450))]


def zone(e, n, street):
    return "kodagu_town" if 650 < e < 1450 and -6950 < n < -5900 or street in BUSY else "kodagu"


# Fun
TOWN_STOP, TOWN_BOARD = 850, 420             # many of its lanes run through forest
ROAD_STOP, ROAD_BOARD = 3200, 1100           # a short road, so its stops stand closer
STOPS_AT = []
BOARDS = []
ONLY_JOKES = True                            # none of the jokes about snow and shawls
JOKES = [["Coffee estate ahead.", "Productivity expected."], ["This mist is not a", "forecast. Slow down."], ["Leeches: the original", "equity investors."], ["Bean to cup: fully", "integrated supply chain."],
         ["Elephants have right", "of way. And of refusal."], ["Rain today. Rain", "tomorrow. Nice trend line."], ["Four hours from campus.", "Attendance not guaranteed."], ["Bengaluru traffic", "cannot hurt you here."],
         ["Bannerghatta Road,", "but with oxygen."], ["Off-site strategy: go", "off-road instead."], ["Pepper on every tree.", "Diversified portfolio."], ["Filter coffee beats", "every slide deck."],
         ["Network lost.", "Networking continues."], ["Overtaking here", "has negative NPV."], ["Keep left. Circle back", "on the next bend."], ["This view needs no", "executive summary."],
         ["Homestay ahead. Work", "from there at own risk."], ["Potholes: agile roads,", "released in sprints."], ["Honey here is organic.", "So is this road."], ["Your 9~am class misses", "you. Briefly."]]
DISHES = {
    "coffee": {"name": "filter coffee", "look": "soup", "menu": ["Filter coffee", "Strong coffee", "Consultant coffee", "(black, billed hourly)", "Banana chips"],
               "serve": "Coorg filter coffee, grown next door. Press F to drink.", "done": "Cup empty. Productivity up 300 percent.",
               "bites": ["Sip 1: strong fundamentals.", "Sip 2: froth is pure goodwill.", "Sip 3: the pipeline is filling up.", "Sip 4: energy at an all-time high.", "Sip 5: refill under consideration."]},
    "kadambuttu": {"name": "kadambuttu", "look": "dumplings", "menu": ["Kadambuttu", "Kadambuttu with curry", "Rolling-forecast rice balls", "(always round numbers)", "Coffee"],
                   "serve": "Kadambuttu, steamed rice balls of Coorg. Press F to eat.", "done": "All rolled up. A clean consolidation.",
                   "bites": ["Ball 1: a well-rounded start.", "Ball 2: soaking up the curry market.", "Ball 3: steady growth, mostly yours.", "Ball 4: no corners cut. None exist.", "Ball 5: one left. Scarcity pricing."]},
    "akki": {"name": "akki otti", "look": "paratha", "menu": ["Akki otti", "Akki otti with chutney", "Flat-organisation otti", "(no hierarchy at all)", "Coffee"],
             "serve": "Akki otti, the rice flatbread of Coorg. Press F to eat.", "done": "Otti gone. The flat structure worked.",
             "bites": ["Piece 1: lean and flat.", "Piece 2: chutney adds real value.", "Piece 3: halfway. Mid-term review.", "Piece 4: butter is a moat.", "Piece 5: last piece, first-mover wins."]},
    "nooputtu": {"name": "nooputtu", "look": "noodles", "menu": ["Nooputtu", "Nooputtu with curry", "String-of-emails nooputtu", "(please see below)", "Coffee"],
                 "serve": "Nooputtu, soft rice strings. Press F to eat.", "done": "Every thread closed. Inbox zero.",
                 "bites": ["Bite 1: many strings attached.", "Bite 2: the network effect is real.", "Bite 3: untangling the org chart.", "Bite 4: loose ends tied up.", "Bite 5: thread closed."]},
    "curry": {"name": "bamboo shoot curry", "look": "rice", "menu": ["Bamboo shoot curry", "Rice", "Growth-stage curry", "(fast-growing asset)", "Coffee"],
              "serve": "Bamboo shoot curry and rice, a monsoon special. Press F to eat.", "done": "Plate cleared. Nap is now the critical path.",
              "bites": ["Spoon 1: green shoots of recovery.", "Spoon 2: pepper is doing the heavy lifting.", "Spoon 3: scaling nicely.", "Spoon 4: capacity constraints ahead.", "Spoon 5: consensus reached. Finish it."]},
}
STALLS = [("Case Study Coffee Stall", "coffee"), ("Round Table Kadambuttu", "kadambuttu"), ("Flat Structure Akki Otti", "akki"), ("Loose Ends Nooputtu", "nooputtu"), ("Green Shoots Curry House", "curry"), ("Bean Counter Coffee", "coffee"),
          ("Silver Oak Snacks", "akki"), ("Misty Bend Coffee", "coffee"), ("Pepper Vine Kitchen", "curry"), ("Rolling Average Rice Balls", "kadambuttu"), ("Second Cup, First Gear", "coffee"), ("Plan B Nooputtu", "nooputtu"),
          ("Mud on Boots Café", "coffee"), ("Elevator Pitch Otti", "akki"), ("Estate Planning Eatery", "curry"), ("Monsoon Margin Meals", "kadambuttu"), ("Cardamom Corner", "nooputtu"), ("Last Tarmac Tea & Coffee", "coffee"),
          ("Ridge Line Rotis", "akki"), ("Sunrise Slot Coffee", "coffee"), ("Areca Avenue Meals", "curry"), ("Robusta Returns", "coffee"), ("Arabica Arbitrage", "coffee"), ("Steam Room Kadambuttu", "kadambuttu"),
          ("Threadbare Budget Nooputtu", "nooputtu"), ("Fern Gully Kitchen", "curry"), ("Hornbill Halt", "akki"), ("Orange County Office Hours", "coffee"), ("Banana Leaf Balance Sheet", "curry"), ("Quiet Quarter Coffee", "coffee"),
          ("Rice Flour Holdings", "akki"), ("Valley Fog Canteen", "nooputtu"), ("Jackfruit Junction", "curry"), ("Slow Drip Strategy", "coffee"), ("Ghat Section Snacks", "kadambuttu"), ("Wet Boots Welcome", "coffee"),
          ("Paddy Field Pantry", "akki"), ("Drizzle & Dosa Dreams", "akki"), ("Curry Forward Losses", "curry"), ("Honey Harvest Halt", "coffee"), ("Estate Gate Eatery", "nooputtu"), ("Peak Season Kadambuttu", "kadambuttu"),
          ("Clutch & Coffee", "coffee"), ("Low Gear Lunches", "curry"), ("Cloud Cover Café", "coffee"), ("Bamboo Bridge Meals", "curry"), ("Fresh Pot Forecast", "coffee"), ("Rolling Hills Rice Balls", "kadambuttu"), ("Tangled Threads Tiffin", "nooputtu"),
          ("Green Bean Growth Fund", "coffee"), ("Spice Garden Snacks", "akki"), ("Puddle Jumper Pantry", "nooputtu"), ("Rain Check Restaurant", "curry"), ("Shade Grown Stories", "coffee"), ("Backbencher's Brew", "coffee"), ("Term Break Tiffins", "akki")]

ABOUT = dict(town="Coorg", kind="Hill district", land=LAND, start=dict(name="Raja's Seat", at_m=40), intro="Coffee, mist and rain-green hills: from Madikeri past Abbi Falls to the rough jeep track up Mandalpatti.",
             card="Madikeri to Mandalpatti", finish="Mandalpatti! End of the track. Press G for your ride card.",
             roads=[dict(from_km=0, name="Madikeri", cruise=8, traffic=7), dict(from_km=2.3, name="Mandalpatti road", cruise=10, traffic=7), dict(from_km=TRACK, name="Jeep track", cruise=6, traffic=5)],
             streets=dict(cruise=7, traffic=6), highways=dict(cruise=10, traffic=9))
