# RoarRoam

Ride a motorcycle on real Himalayan roads, in your browser. All of Manali, the old climb to Rohtang Pass, and the highway through the Atal Tunnel to Sissu.

![Riding out of Manali](docs/ride.jpg)

## Play

**[Play in the browser](https://pranjalmandalia.github.io/roarroam/)**: nothing to install. It starts after about 11 MB, and the rest of the road arrives as you ride. The loading screen shows how much has come and about how long is left.

**[Download RoarRoam.html](https://github.com/Pranjalmandalia/roarroam/releases/latest/download/RoarRoam.html)** (40 MB) to play without internet: double-click the file.

Works on laptops, phones and tablets; best on a laptop in Chrome. The game draws less by itself on slower machines to stay smooth.

## How to play

1. Press **Ride**. You start on Mall Road, Manali. To start somewhere else, press **Choose start on map**, click a place or road, then **Start here**.
2. Press **N** for the map. Click any place or road, then **Start navigation**, or **Auto ride there** to sit back and watch.
3. Stop at a food stall and press **F** to eat. Press **G** for your ride card.
4. The tunnel road has winter snow. For the September look, turn off **Snow at the tunnel** on the start screen.

| Key | Does | Key | Does |
|---|---|---|---|
| W | Throttle | T | Auto ride on or off |
| S | Brake; hold when stopped to reverse | C | Change camera |
| A, D | Steer | N | Map |
| Space | Rear brake | Z | Zoom the small map |
| U | Turn around | F | Eat at a food stop |
| R | Back to the lane | G | Ride card |
| H | Horn | M | Sound on or off |
| P | Pause | Esc | Menu |
| V | Slow, fast or rash ride | B | Drone view |
| Drag, or hold Q and E | Look round the bike | Scroll | Closer or further |

**Three ways to ride:** Slow uses the bike's real power, Fast doubles it, and Rash triples it and goes flat out wherever the road allows, on auto ride too.

On a phone or tablet: push the stick up to go, sideways to steer, and back to brake. Hold it back when stopped to reverse. **Turn** turns around, **Lane** puts you back on the road, **View** changes the camera, dragging the picture looks round the bike and pinching zooms, and a tap on the small map opens the full one. Holding the phone sideways shows more of the road.

![The Atal Tunnel](docs/tunnel.jpg)

## Garage

![The garage: bikes by company, colours and engine numbers](docs/garage.jpg)

Press **Garage** on the start screen. It has 15 bikes grouped by the company whose bike each is modelled on, with its type, engine numbers and official colours. Each one rides by its own numbers. Pick a helmet too, and turn the bike to see it from any side. The bikes are our own unbranded drawings and RoarRoam is not connected with any of these companies.

![All 15 bikes](docs/bikes.jpg)

## What's new

**1.2.0** (29 December 2026)
- Garage with 15 bikes from four companies, each with its own looks, colours, engine numbers, sound and handling, and three helmets
- Rash mode, beside Slow and Fast
- Loading screen with download progress and time left; the first download is now about 11 MB
- New steering, leaning, braking and suspension, and a new rider
- Look all round the bike by dragging
- Better scenery outside Manali and on the Rohtang road, and safer overtaking on auto ride

**1.1.0** (29 December 2026): phones and tablets, with a stick, touch buttons and lighter graphics.

**1.0.0** (28 December 2026): all of Manali, the old Rohtang road and the highway through the Atal Tunnel to Sissu, with a map, auto ride, drone view, food stops, joke boards and the ride card.

## What is real

Roads, bridges, place names and named cafés and shops come from OpenStreetMap. Heights and ground colours come from satellite data.
Joke boards, menus, some stalls, parked vehicles and many filler houses are made up, and are marked `generated` in the data files. The winter snow around the tunnel is an estimate, not a record.
This is a game, not a map to travel by.

## Credits

- © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The route data made from it is under the ODbL 1.0.
- Heights: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; all rights reserved.
- Contains modified Copernicus Sentinel data 2021-2026.
- © ESA WorldCover project 2021, contains modified Copernicus Sentinel data (CC BY 4.0).
- Rock and ground textures: Poly Haven (CC0). 3D library: three.js (MIT).

Full list: `public/routes/manali-rohtang/attribution.json`.

## For developers

Needs Node 22 or newer.

    npm install
    npm run dev

Then open http://localhost:5173. `npm run build` writes the site to `dist/`, `npm run pack` also makes the one-file download, and `npm test` checks how every bike rides, auto ride, picture quality and the engine sound.
Pushing a tag like `v1.0.0` publishes both (`.github/workflows/publish.yml`).

## How the code is laid out

The game code knows no place names. Everything about one route is a folder of data in `public/routes/`.

- `src/game/`: loads a route pack, sets picture quality to hold the frame rate, runs the cameras
- `src/bike/`, `src/audio/`: how the bike rides, looks and sounds. Each bike has one id with two halves: how it rides in `src/bike/specs.ts` and how it looks in `src/bike/looks.ts`. [docs/bike-looks.md](docs/bike-looks.md) lists what every drawn bike must get right
- `src/nav/`: road network and turns (`nav.ts`), map page (`atlas.ts`), moving traffic, auto ride
- `src/world/`: roads, ground, plants, houses, rivers, shops
- `src/hud/`, `src/ride/`, `src/input/`: on-screen display, ride card and stats, keys
- `src/main.ts`: joins these together

### Add a route

1. Make a folder in `public/routes/` with the same files as `manali-rohtang`. `region.json` holds its names, words and road speeds.
2. Add the folder name to `public/routes/index.json`. The first one listed opens by default; `?route=name` opens another.
3. Every route has food stops, joke boards and the ride card. `pipeline/fun.py` places them by rule on every street and long road, near each start and village first. The map lists them by itself.
   `pipeline/views.py` finds the places with a wide view; auto ride rises to a drone view and looks that way as it goes by.

`snow` in `region.json` asks for winter snow around one road; the switch is on the start screen. `src/world/snow.ts` lays it on every surface.

A long road beside the main one (like the highway to Sissu) is a street in `streets.json` with `places`; it may have `tunnels`. `pipeline/highway.py` makes
one from a road number, an end point and a list of places. The game draws a lit lining for each tunnel, a building at each named mouth, and a roof where
the map has a tunnel but no hill above it.

The scripts in `pipeline/` are still written for Manali: area, start points and landmarks are set at the top of `streets.py`, `highway.py` and in `town.py`,
and need changing for a new place.

## Rebuild the route files

Needs Python 3.9 or newer. The results are already in `public/routes/`.
The world comes from open data only: OpenStreetMap (road, houses, rivers), Copernicus DEM (heights),
Sentinel-2 (ground colour) and ESA WorldCover (where trees, grass and rock are). Rock surfaces are Poly Haven textures (CC0).
The joke boards, stall names and menus are in `pipeline/fun.py`; edit the lines there and run that file.
Shops, stalls, parked vehicles and poles marked `generated` in `bazaar.json` are invented; shop names come only
from OpenStreetMap. Road width, barriers and
surface were judged by eye from openly licensed photos on Wikimedia Commons.

    python3 -m venv pipeline/.venv
    pipeline/.venv/bin/pip install -r pipeline/requirements.txt
    pipeline/.venv/bin/python pipeline/run.py

On Windows use `pipeline\.venv\Scripts\` in place of `pipeline/.venv/bin/`.
Pictures for checking go to `review/`, check results to `pipeline/checks.json`.
