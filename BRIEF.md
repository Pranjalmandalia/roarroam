# Himalayan Rider: game brief and build plan

Working title. A browser motorcycle game on real Indian roads. The first route is the old highway from Manali to Rohtang Pass. More North India routes follow, then the rest of India.

## 1. What we are building

- Ride a Triumph Speed 400 on the real road: true bends, true climb, real place names.
- Gears, clutch, separate front and rear brakes, and an engine that can stall.
- GPS map at the side with route line, next turn and distance left.
- Indian road signs placed from map data.
- Engine sound calculated live from the engine's own motion, not a looped recording.
- See-through engine view.
- Runs in Chrome, Edge and Safari on Mac and Windows. Phone support comes after the desktop version is good.

`starter/index.html` is a working prototype. Reuse its ideas for the see-through engine, trackside camera, times of day and touch controls. Its road is invented, its physics are simple and its sound is a loop, so replace those three.

## 2. Rules

1. **Map data:** OpenStreetMap only. Never extract, trace or scrape Google Maps. Show "© OpenStreetMap contributors" on the map and in the credits.
2. **Elevation:** Copernicus DEM GLO-30. Include the credit its licence asks for.
3. **Bike model:** use only a file I supply with a licence that allows use in games. Until then use a plain placeholder bike. Do not trace the design or logos from photos.
4. **Tarnside** (tarnside.app) is inspiration only. Do not copy its code, models or sound.
5. **Never invent map facts.** If a speed limit, name or sign is missing from the data, leave it out or mark it as generated in the data file.
6. Finish and check one phase before starting the next. Show me a screenshot or a playable link at the end of each phase.

## 3. Technology

| Part | Choice |
|---|---|
| Game | TypeScript, Vite, three.js, WebGL 2 |
| Physics | Own bike model at a fixed 120 steps per second, separate from drawing |
| Sound | AudioWorklet |
| Map pipeline | Python, run once per route, writes small files that the game loads |
| Hosting | Static files, no server |

Suggested folders: `pipeline/`, `public/routes/manali-rohtang/`, `src/{bike,world,audio,hud,input}/`, `tests/`, `starter/`.

## 4. Route 1: Manali to Rohtang Pass

- About 51 km, climbing from roughly 2,050 m to 3,978 m.
- Order of places: Manali, Palchan, Kothi, Gulaba, Marhi, Rohtang Pass.
- At Palchan the road forks. Left goes to Solang. Our route takes the old road up through Kothi. It must not go through the Atal Tunnel.
- Published distances between places disagree with each other, so measure them from the map data.
- Landscape: green valley and pine forest near Manali, a gorge at Kothi, open slopes near Gulaba, bare ground at Marhi, snow near the top.

**Build the Gulaba to Marhi section first** (roughly 11 to 12 km, winding mountain road). Extend to the full route once it rides well.

## 5. Map pipeline

1. Fetch OpenStreetMap roads, buildings, rivers, forest areas and place names for this box: south 32.22, west 77.13, north 32.40, east 77.27. Use one Overpass request and save the reply locally. For more regions later, use the Geofabrik Northern Zone extract (about 206 MB).
2. Build a road graph. Find the route through the place names above, then draw it on a plain map image so I can confirm it by eye.
3. Fetch the elevation tile covering 32 to 33 N, 77 to 78 E from the public bucket `copernicus-dem-30m`.
4. Convert to local metres. Fit a smooth curve through the road points without cutting off hairpins.
5. Give the road a believable height profile. The elevation grid is 30 m wide and includes trees and buildings, so raw heights will make the road jump. Smooth along the road, limit the gradient, then cut and fill the hillside to meet the road edge.
6. Split into tiles of about 500 m. Load tiles ahead of the rider and drop tiles behind.
7. Keep world coordinates near zero by shifting the origin as the rider moves.

Output per route: `route.json` (points, height, width, surface, names), terrain tiles, `signs.json`, `attribution.json`.

**Checks**

- Route length within 5 percent of 51 km.
- Start and finish heights within 60 m of the figures above.
- No gradient over 15 percent and no height step over 5 cm between neighbouring road samples.
- Hairpin count matches the source map.

## 6. Road signs

| Sign | Source |
|---|---|
| Bend, hairpin, series of bends | Calculated from road curvature |
| Steep climb or descent | Calculated from the height profile |
| Place name board, distance to next place | OpenStreetMap names and measured distance |
| Kilometre stones | Measured distance |
| Speed limit | Only where OpenStreetMap has it |

Follow Indian sign shapes and colours from the IRC:67 standard. Names in Hindi and English where the map has both. Traffic keeps left. Every entry in `signs.json` records whether it came from the map or was calculated.

## 7. Bike

Published Speed 400 figures:

| Item | Value |
|---|---|
| Engine | 398.15 cc single, 4 valve, DOHC, liquid cooled |
| Bore x stroke | 89 x 64 mm |
| Compression | 12:1 |
| Power | 40 hp at 8,000 rpm |
| Torque | 37.5 Nm at 6,500 rpm |
| Primary drive | 88/31 (2.839) |
| Gears 1 to 6 | 34/12, 29/15, 27/19, 24/21, 22/23, 21/25 |
| Final drive | 43/15 teeth |
| Tyres | 110/70 R17 front, 150/60 R17 rear |
| Wheelbase | 1,377 mm |
| Seat height | 790 mm |
| Wet weight | 170 kg |
| Top speed | 145 km/h |

**Conflict to know about:** one online copy of the manual prints the final drive as 3.36:1 next to 43/15, but 43/15 is 2.87. Use 2.87. It puts 145 km/h at about 8,600 rpm in sixth, which is believable. A ratio of 3.36 would need over 10,000 rpm. Confirm it in the owner's manual.

Expected speed per 1,000 rpm, for a unit test: 5.0, 7.3, 10.0, 12.4, 14.8, 16.9 km/h in gears 1 to 6.

**Behaviour**

- Three gearbox modes: automatic, manual with automatic clutch, full manual with stalling.
- Separate front and rear brakes, weight transfer, grip limits and ABS that can be turned off.
- Counter-steering and lean, with a steering help setting for beginners.
- Gravel, wet and snow patches reduce grip.
- Thin air: scale engine torque with air density. At the pass it is roughly two thirds of sea level.

## 8. Engine sound

1. Model the four strokes from crank angle, throttle and rpm.
2. Each firing sends a pressure pulse through a simple exhaust pipe and silencer model.
3. Add intake noise, valve and chain noise, wind, and overrun pops when the throttle closes.
4. Uneven idle, with small random differences between firings, is what gives the thump.
5. Tune against a recording of a real Speed 400 that I supply. Compare idle, steady 4,000 rpm and a full pull through the gears, using spectrograms.
6. The see-through engine and the sound must read the same crank angle.

**Check:** at 6,000 rpm the engine must fire 50 times per second.

## 9. Screen and controls

- Instruments: speed, rpm, gear, fuel, neutral light, turn signals.
- GPS panel at the side: map turning with the bike, route line, next bend or junction, distance left, altitude.
- Cameras: rider, chase, trackside, engine.

| Key | Action |
|---|---|
| W / S | Throttle / front brake |
| Space | Rear brake |
| A / D | Steer |
| E / Q | Gear up / down |
| Shift | Clutch |
| X | See-through engine |
| C | Camera |
| N | GPS size |
| Z, H, P | Hazards, horn, pause |

Gamepad support uses analogue triggers for throttle and brake.

## 10. Phases

| Phase | Result | Done when |
|---|---|---|
| 0 | Project set up, starter running | Opens on Mac and Windows |
| 1 | Map pipeline for the whole route | All checks in section 5 pass and I confirm the route image |
| 2 | Gulaba to Marhi rideable, placeholder bike | I can ride it end to end with no gaps, floating road or falling through |
| 3 | Bike physics, gears, clutch, brakes | Gear speed test passes; 0 to 100 km/h time is close to a published road test |
| 4 | GPS and signs | Turn prompts match the road; no invented signs |
| 5 | Calculated sound | Firing rate test passes and I approve it by ear |
| 6 | Licensed Speed 400 model, see-through engine | Wheels, bars, chain and suspension move correctly |
| 7 | Full 51 km, traffic, weather, scenery | Steady 60 frames per second on my Mac, at least 30 on a mid-range Windows laptop |
| 8 | Public release | Credits present, model licence and Triumph name use checked |

Later routes to consider: Shimla to Kaza, Srinagar to Leh, Rishikesh to Badrinath.

## 11. What I will supply

- [ ] Speed 400 model and its licence, before phase 6
- [ ] Clean recording of a real Speed 400: idle, steady revs, full pull, closed throttle, before phase 5
- [ ] Confirmation of the route image in phase 1

## Sources

- Route: https://travelcoffee.in/blog/manali-to-rohtang-pass-distance-route-travel-time
- Bike figures: https://www.triumphmotorcycles.co.uk/motorcycles/classic/speed-400/speed-400-2024 and https://www.1000ps.com/en-us/model/11976/triumph-speed-400
- Gear ratios: https://www.manuals.co.uk/triumph/speed-400-2024/manual?p=178
- Weight and top speed: https://triumph-leipzig.de/en/triumph-modell-triumph-speed-400-11976-2024
- Map licence: https://osmfoundation.org/wiki/Licence_and_Legal_FAQ
- Map extract: https://download.geofabrik.de/asia/india.html
- Elevation: https://registry.opendata.aws/copernicus-dem/
