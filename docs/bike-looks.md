# What every bike must get right

This list is fixed and in order, most recognisable first. It covers looks only. Riding numbers (power, weight, gears, brakes) are in `src/bike/specs.ts`, joined to the looks by the bike's id.

Compare the drawing with photos of the real bike from the right, left, front, back and both sides of the engine. Mark each item **Good**, **Close** or **To do**. Never use a maker's name, logo or badge without permission.

| # | Feature | What to compare |
|---|---|---|
| 1 | Engine | Outline of the covers on each side, cylinder angle, number and finish of the fins, head shape, colour |
| 2 | Tank | Outline from the side and above, where the colours divide, filler cap |
| 3 | Exhaust | Path of the header pipe, silencer shape, angle, length and end |
| 4 | Tail | Lamp shape and light pattern, cowl, grab rail, number plate arm |
| 5 | Front | Headlamp face, fork colour and thickness, dial, bars, mirrors |
| 6 | Seat and side | Seat line and step, stitching, rear struts, side panels |
| 7 | Wheels | Number and shape of spokes, discs, chain and sprocket on the correct sides, tyre width |
| 8 | Stance | Wheelbase, seat height, fork angle, how the wheels fill the guards |
| 9 | Paint | Each official scheme: colours, where they go on the tank, guards and frame |
| 10 | Small parts | Radiator, pegs, levers, indicators, hoses, bolts |

## roadster-400

Based on the size and shape of the Triumph Speed 400, and unbranded.

| # | State | Still different |
|---|---|---|
| 1 | Close | Covers are smoother than the real castings; no wiring |
| 2 | Close | No knee dents; carries our own name |
| 3 | Close | The silencer's end cap and slots are simpler |
| 4 | Close | Light pattern is simplified |
| 5 | Close | The real dial pod is lopsided, with a small screen; the mirror backs are plainer |
| 6 | Close | Side panels are simpler |
| 7 | Close | Spokes are straight rods, and the chain is two plain bars |
| 8 | Good | Wheelbase, seat height, fork angle and tyre sizes are the published ones |
| 9 | Close | Tank colours, stripe and lettering colour follow photos of each scheme, with shades matched by eye. Mudguards, tail, struts and wheel stickers are the same on all ten; the real ones vary |
| 10 | Close | No cables at the engine, no fork reflectors |

## The other sixteen

All are unbranded, built from the published wheelbase, seat height, fork angle and tyre sizes, and matched by eye to photos. Items 4 to 7 and 10 are **Close** on every one: lamps, bars, wheels, chain and pegs come from shared parts in `src/bike/kit.ts`, sized and picked for each bike. Item 8 is **Good** and item 9 **Close**: shades are matched by eye. The table lists what is still different in items 1 and 3, and anything else that stands out.

| Id | Modelled on | Engine | Exhaust | Also |
|---|---|---|---|---|
| `scrambler-400` | Triumph Scrambler 400 X | Same block as the Roadster, set 65 mm higher | Round shield on the silencer is plainer | Grab rails and tail are one simpler shape |
| `triple-660` | Triumph Trident 660 (2026) | Covers are smooth, with no hoses | Header pipes are drawn as three plain tubes | Stripes carry our lettering; the 2025 colours use a simplified pattern |
| `triple-765` | Triumph Street Triple 765 RS | Covers are smooth, with no hoses | Silencer has two pieces, not four | Lamps are two rings; the real ones are teardrop shaped |
| `rally-900` | Triumph Tiger 900 Rally Pro | Lower half is plain; no pump or hoses | No heat shield pattern | Screen has no wind deflectors |
| `twin-1200` | Triumph Speed Twin 1200 | Fin count is approximate | Megaphones have no welded joints | Fuel cap has no hinge |
| `muscle-2500` | Triumph Rocket 3 R | Side casting is flatter | The third, lower outlet is on the left only | Single-sided arm is simplified |
| `retro-350` | Triumph Bonneville T40 and T4 (349 cc, India) | Covers are smooth, with no hoses | One clean pipe, with no welded joints | Tank badge and side panel carry our lettering. The T4 colours use the same body as the T40. Top speed is estimated |
| `street-390` | KTM 390 Duke R (399 cc) | Barrel is simpler | Belly box is one smooth shape | Lamp is an outline of light, not split segments |
| `adventure-390` | KTM 390 Adventure (399 cc) | Mostly hidden, drawn plain | Header is brighter than the real one | Lamps are two light bars |
| `heritage-350` | Honda H'ness CB350 | Fins are square cut, not rounded | Chrome shield is missing | Tank badge replaced by our name |
| `heritage-350-rs` | Honda CB350RS | Fins are square cut, not rounded | Slots are plain | Side plate carries our lettering |
| `scooter-125` | Honda Activa 125 | Belt case and fan cover are plainer | Heat shield is one smooth shape | Badges replaced by our lettering. The belt gearbox has no steps, so the engine note stays level as it gathers speed |
| `grand-1800` | Honda Gold Wing Tour, automatic | Covers are plain boxes with a metal strip | One smooth outlet each side | Body is built from about ten panels, against dozens on the real one. No exact side photo was available, so proportions are judged from angled ones |
| `mountain-450` | Royal Enfield Himalayan 450 | Covers are smooth | End cap is simpler | Tank camouflage is generated, not the real print |
| `mountain-750` | Royal Enfield Himalayan 750 | Fin count is approximate | Heat shield is simpler | Drawn without the luggage shown in most photos |
| `vintage-350` | Royal Enfield Classic 350 | Black engines are drawn only on Stealth Black | Close to the real pipe | Wire wheels on every colour; the real Stealth Black has cast ones |

## Instruments

Each bike has its own working instruments, drawn by eye from photos and without names or badges. The same picture is on the bike and on the screen. The drawings are in `src/bike/clocks.ts`, the drawing tools in `pen.ts`, and `dash.ts` mounts them and keeps them up to date.

| Bike | Speed | Revs | Gear | When revs get high |
|---|---|---|---|---|
| roadster-400, scrambler-400 | Needle, 0 to 180 | Column of blocks on the grey screen | Left of the screen | Nothing special |
| muscle-2500 | Three figures | Needle on a glowing disc | Beside the needle | Needle and arc turn red (assumed from the maker's other screens) |
| twin-1200 | Figures | White blocks round the top | Large, below the line | Nothing special |
| triple-660 | Figures | White blocks, to 13 | Left end of the blocks | Nothing special |
| triple-765 | Large figures | Bars climbing a V | Under the speed | Bars change colour, as an owner describes |
| grand-1800 | Needle | Needle | Blue window under the revs | Red mark on the scale |
| rally-900 | Figures in the ring | Ring round the speed | Under the speed | Ring glows red on its right |
| street-390, adventure-390 | Large figures | Curved band along the top | Top right | Band flashes red, then changes colour, as the 2024 manual says; the red wash over the whole screen is ours |
| heritage-350, heritage-350-rs | Needle, 0 to 160 | None on the real bike | Blue window | Nothing special |
| mountain-450 | Figures in the pocket | Round the rim | Left of the speed | Green arrow by the gear, as the manual says |
| mountain-750 | Figures, right | Round the rim | Middle | As the 450. Drawn from photos of a test bike |
| vintage-350 | Needle, 0 to 160 | None on the real bike | Grey window | Nothing special |
| scooter-125 | Figures | A curve and a row of blocks | None, it is automatic | Last blocks turn red (assumed) |
| retro-350 | Figures | Needle, in hundreds, red from 90 | Green, at the bottom | Red mark on the scale |

The screen of `retro-350` follows owners' videos of the real one in its Heritage theme. The pocket in the middle turns amber while the riding mode changes. With a destination set it becomes a map, as the real one does with a phone: the roads around, the way in white, a green strip with the next turn and a compass. The real map also shows the speed limit; ours leaves it out because the map data has none.

Altitude and riding mode stand where the real screens show things the game does not have, such as temperature. The fuel bars do not move.
