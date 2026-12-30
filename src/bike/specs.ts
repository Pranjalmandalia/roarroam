type At = [x: number, y: number, z: number];

/** Every bike's fixed id. It joins the two halves of a bike: how it rides (SPECS, here) and how it looks (LOOKS, in looks.ts). */
export type BikeId = "roadster-400" | "scrambler-400" | "muscle-2500" | "twin-1200" | "rally-900" | "street-390" | "adventure-390" | "heritage-350" | "heritage-350-rs" | "mountain-450" | "mountain-750" | "vintage-350" | "triple-660" | "triple-765" | "grand-1800" | "scooter-125" | "retro-350";

/** The published sheet of the real bike, as the garage shows it. */
export interface Facts {
  layout: "Single" | "Parallel twin" | "Inline triple" | "Flat six"; cooling: "Liquid" | "Air" | "Air and oil";
  /** Cubic centimetres, bore and stroke in mm, and compression to one. */
  cc: number; bore: number; stroke: number; squeeze: number;
  /** Peak power in PS and peak torque in Nm, each with its rpm. */
  power: [ps: number, rpm: number]; torque: [nm: number, rpm: number];
  /** A belt has no gears: it changes its ratio by itself, between the two ends in Spec.drive.gears. */
  gears: number; drive: "Chain" | "Shaft" | "Belt";
  /** Ready to ride, kg; seat height, mm; tank, litres; top speed, km/h, as published or reported, or estimated where nobody has. */
  weight: number; seat: number; tank: number; top: number; guess?: true;
}

/** How a motorcycle rides, with the measurements that its drawing and the rider's pose share. */
export interface Spec {
  facts: Facts;
  /** Crank angles at which it fires in two turns, for its sound. */
  fires: number[];
  /** Torque in Nm by engine speed, idle speed, and when the gearbox shifts with the throttle closed and fully open, all rpm. */
  engine: { torque: [rpm: number, nm: number][]; idle: number; up: [number, number]; down: [number, number] };
  /** Turns of the engine for each turn of the rear wheel: primary x gear x final. */
  drive: { primary: number; gears: number[]; final: number };
  /** Kilograms, and drag area times drag coefficient, m2. */
  mass: { wet: number; rider: number }; drag: number;
  /** Metres and radians. Rear is how far the rear axle sits behind the middle; bars is the full width. */
  size: { base: number; rear: number; rake: number; trail: number; seat: number; bars: number };
  /** Metres: outer radius and width. */
  tyres: { front: [radius: number, width: number]; rear: [radius: number, width: number] };
  /** Hardest braking of each lever and of the tyres together, in g. */
  brakes: { front: number; rear: number; both: number };
  /** Travel in metres, how fast it bounces, rad/s, how soon that dies out, and metres pressed for each m/s2. */
  springs: { front: number; rear: number; bounce: number; damp: number; dive: number; squat: number };
  /** Rad/s: how quickly the bike rolls into a lean; the most it leans for the rider, radians; and the hardest it pulls away, in g, before the front wheel would lift. */
  handling: { roll: number; lean: number; launch: number };
  /** Where the right side of the rider touches the bike; forward is -z. The left mirrors it. */
  stance: { hip: At; shoulder: At; grip: At; peg: At };
}

/** Radius of a tyre from its size: 150/60 R17 is tyre(150, 60, 17). */
const tyre = (width: number, share: number, rim: number): [number, number] => [(rim * 0.0254) / 2 + (width * share) / 1e5, width / 1000];
const RIDER = 75, TWIN = [140, 410], TRIPLE = [140, 380, 620], SIX_EVEN = [20, 140, 260, 380, 500, 620];      // a twin with its cranks 270 degrees apart, and an even triple

/** What a maker prints, plus the few things nobody does. */
interface Sheet {
  facts: Facts; fires?: number[];
  /** Tuned: the share of peak torque at half its rpm, and where the engine stops pulling. */
  low: number; red: number; idle: number;
  /** Tuned: how the gears are spread, from first to top. */
  gears: number[];
  size: { base: number; rake: number; trail: number; bars: number }; tyres: Spec["tyres"];
  brakes: Spec["brakes"]; handling: Spec["handling"];
  /** Travel, front and rear, metres; how stiff it feels, 1 for a roadster; how soon a bounce dies out: 0.3 floats like a tourer, 0.64 settles like a sport bike. */
  travel: [number, number]; firm: number; damp: number;
  hip: number; grip: At; peg: At;
}

/**
 * A bike from its sheet. The torque curve runs through both published peaks, top gear meets peak power at top speed, and drag is what
 * holds the bike to that speed. So power, torque, weight and top speed are the real ones, and only what lies between is tuned.
 */
function build({ facts, fires = [140], low, red, idle, gears, size, tyres, brakes, handling, travel, firm, damp, hip, grip, peg }: Sheet): Spec {
  const [ps, peak] = facts.power, [nm, best] = facts.torque, watts = ps * 735.5, v = facts.top / 3.6, kg = facts.weight + RIDER, wheel = tyres.rear[0];
  const seat = facts.seat / 1000, y = seat + 0.07, reach = 0.53, trunk = 0.52;
  let lean = 0.08, shoulder: At = [0.2, y, hip];                                      // sit up as far as the arms allow
  for (; lean < 0.9; lean += 0.01) { shoulder = [0.2, y + trunk * Math.cos(lean), hip - trunk * Math.sin(lean)]; if (Math.hypot(grip[0] - 0.2, grip[1] - shoulder[1], grip[2] - shoulder[2]) < reach) break; }
  return {
    facts, fires, drag: ((watts * 0.92) / v - kg * 9.81 * 0.016) / (0.5 * 1.225 * Math.exp(-100 / 8400) * v * v),
    engine: { torque: [[0, 0], [idle * 0.9, nm * low * 0.7], [best / 2, nm * low], [best, nm], [peak, (watts * 9.549) / peak], [red, ((watts * 9.549) / peak) * 0.84], [red + 400, 0]], idle, up: [peak * 0.45, peak * 0.99], down: [peak * 0.26, peak * 0.55] },
    drive: { primary: 1, gears: gears.map((g) => g / gears[gears.length - 1]), final: (peak * Math.PI * wheel) / (30 * v) },
    mass: { wet: facts.weight, rider: RIDER }, tyres, brakes, handling,
    size: { ...size, rear: size.base * 0.465, seat },
    springs: { front: travel[0], rear: travel[1], bounce: 13 * Math.sqrt(firm), damp, dive: 0.0085 / firm, squat: 0.0055 / firm },
    stance: { hip: [0.1, y, hip], shoulder, grip, peg },
  };
}

/**
 * Triumph Speed 400. Published: peak torque and power, ratios, weight, sizes, rake, trail, tyres and suspension travel.
 * Tuned, because nobody publishes them: the rest of the torque curve, drag, brakes, springs, handling and the rider's joints.
 */
const ROADSTER_400: Spec = {
  facts: { layout: "Single", cooling: "Liquid", cc: 398, bore: 89, stroke: 64, squeeze: 12, power: [40, 8000], torque: [37.5, 6500], gears: 6, drive: "Chain", weight: 170, seat: 790, tank: 13, top: 145 }, fires: [140],
  engine: { torque: [[0, 0], [1200, 20], [3000, 30], [5000, 35.5], [6500, 37.5], [8000, 35.6], [9000, 30], [9600, 0]], idle: 1300, up: [3600, 7900], down: [2100, 4400] },
  drive: { primary: 88 / 31, gears: [34 / 12, 29 / 15, 27 / 19, 24 / 21, 22 / 23, 21 / 25], final: 43 / 15 },
  mass: { wet: 170, rider: RIDER }, drag: 0.62,
  size: { base: 1.377, rear: 0.64, rake: 0.4294, trail: 0.102, seat: 0.79, bars: 0.814 },
  tyres: { front: tyre(110, 70, 17), rear: tyre(150, 60, 17) },
  brakes: { front: 0.7, rear: 0.32, both: 0.92 },
  springs: { front: 0.14, rear: 0.13, bounce: 13, damp: 0.47, dive: 0.0085, squat: 0.0055 },
  handling: { roll: 8.5, lean: 0.66, launch: 0.7 },
  stance: { hip: [0.1, 0.86, 0.26], shoulder: [0.2, 1.34, 0.06], grip: [0.35, 1.05, -0.37], peg: [0.18, 0.38, 0.1] },
};

const deg = Math.PI / 180, SIX = [2.83, 1.93, 1.42, 1.14, 0.957, 0.84], CLOSE = [2.5, 1.85, 1.47, 1.22, 1.06, 0.95], FIVE = [2.62, 1.71, 1.24, 0.98, 0.8];
/** One entry for each bike, modelled on the real one named beside it. */
export const SPECS: Record<BikeId, Spec> = {
  "roadster-400": ROADSTER_400,
  // Triumph Scrambler 400 X, 398 cc
  "scrambler-400": build({
    facts: { layout: "Single", cooling: "Liquid", cc: 398, bore: 89, stroke: 64, squeeze: 12, power: [40, 8000], torque: [37.5, 6500], gears: 6, drive: "Chain", weight: 179, seat: 835, tank: 13, top: 140, guess: true },
    low: 0.8, red: 9200, idle: 1300, gears: SIX, size: { base: 1.418, rake: 23.2 * deg, trail: 0.108, bars: 0.86 }, tyres: { front: tyre(100, 90, 19), rear: tyre(140, 80, 17) },
    brakes: { front: 0.66, rear: 0.31, both: 0.88 }, handling: { roll: 7.6, lean: 0.62, launch: 0.7 }, travel: [0.15, 0.15], firm: 0.85, damp: 0.41, hip: 0.24, grip: [0.37, 1.19, -0.27], peg: [0.18, 0.42, 0.1] }),
  // Triumph Rocket 3 R
  "muscle-2500": build({
    facts: { layout: "Inline triple", cooling: "Liquid", cc: 2458, bore: 110.2, stroke: 85.9, squeeze: 10.8, power: [167, 6000], torque: [221, 4000], gears: 6, drive: "Shaft", weight: 304, seat: 773, tank: 18, top: 220 }, fires: TRIPLE,
    low: 0.88, red: 6900, idle: 850, gears: [2.6, 1.86, 1.42, 1.15, 0.97, 0.85], size: { base: 1.677, rake: 27.9 * deg, trail: 0.135, bars: 0.84 }, tyres: { front: tyre(150, 80, 17), rear: tyre(240, 50, 16) },
    brakes: { front: 0.82, rear: 0.42, both: 1 }, handling: { roll: 5, lean: 0.58, launch: 1.0 }, travel: [0.12, 0.107], firm: 1.15, damp: 0.5, hip: 0.3, grip: [0.36, 1.08, -0.3], peg: [0.2, 0.4, -0.06] }),
  // Triumph Speed Twin 1200
  "twin-1200": build({
    facts: { layout: "Parallel twin", cooling: "Liquid", cc: 1200, bore: 97.6, stroke: 80, squeeze: 12.1, power: [105, 7750], torque: [112, 4250], gears: 6, drive: "Chain", weight: 216, seat: 805, tank: 14.5, top: 215, guess: true }, fires: TWIN,
    low: 0.86, red: 8200, idle: 1050, gears: [2.5, 1.77, 1.36, 1.12, 0.96, 0.85], size: { base: 1.413, rake: 22.4 * deg, trail: 0.091, bars: 0.77 }, tyres: { front: tyre(120, 70, 17), rear: tyre(160, 60, 17) },
    brakes: { front: 0.84, rear: 0.3, both: 1 }, handling: { roll: 7.6, lean: 0.7, launch: 0.9 }, travel: [0.12, 0.116], firm: 1.15, damp: 0.52, hip: 0.25, grip: [0.33, 1.04, -0.34], peg: [0.18, 0.42, 0.17] }),
  // Triumph Bonneville T40 as sold in India, where the engine is 349 cc
  "retro-350": build({
    facts: { layout: "Single", cooling: "Liquid", cc: 349, bore: 89, stroke: 56.1, squeeze: 12.1, power: [29, 7000], torque: [31.2, 5500], gears: 6, drive: "Chain", weight: 195, seat: 790, tank: 14, top: 130, guess: true },
    low: 0.82, red: 9000, idle: 1300, gears: SIX, size: { base: 1.418, rake: 25.4 * deg, trail: 0.1, bars: 0.81 }, tyres: { front: tyre(100, 90, 18), rear: tyre(150, 70, 17) },
    brakes: { front: 0.66, rear: 0.3, both: 0.9 }, handling: { roll: 7, lean: 0.6, launch: 0.66 }, travel: [0.13, 0.13], firm: 0.92, damp: 0.36, hip: 0.29, grip: [0.35, 1.075, -0.255], peg: [0.18, 0.39, 0.12] }),
  // Triumph Trident 660, 2026
  "triple-660": build({
    facts: { layout: "Inline triple", cooling: "Liquid", cc: 660, bore: 74, stroke: 51.1, squeeze: 12, power: [95, 11250], torque: [68, 8250], gears: 6, drive: "Chain", weight: 195, seat: 810, tank: 14, top: 210, guess: true }, fires: TRIPLE,
    low: 0.84, red: 12000, idle: 1250, gears: CLOSE, size: { base: 1.402, rake: 24.5 * deg, trail: 0.108, bars: 0.795 }, tyres: { front: tyre(120, 70, 17), rear: tyre(180, 55, 17) },
    brakes: { front: 0.8, rear: 0.33, both: 0.98 }, handling: { roll: 8.2, lean: 0.7, launch: 0.86 }, travel: [0.12, 0.13], firm: 1.05, damp: 0.55, hip: 0.22, grip: [0.34, 1.0, -0.32], peg: [0.18, 0.44, 0.17] }),
  // Triumph Street Triple 765 RS
  "triple-765": build({
    facts: { layout: "Inline triple", cooling: "Liquid", cc: 765, bore: 78, stroke: 53.4, squeeze: 13.25, power: [130, 12000], torque: [80, 9500], gears: 6, drive: "Chain", weight: 188, seat: 836, tank: 15, top: 220, guess: true }, fires: TRIPLE,
    low: 0.82, red: 12650, idle: 1300, gears: CLOSE, size: { base: 1.399, rake: 23.2 * deg, trail: 0.0969, bars: 0.792 }, tyres: { front: tyre(120, 70, 17), rear: tyre(180, 55, 17) },
    brakes: { front: 0.92, rear: 0.33, both: 1.06 }, handling: { roll: 9.8, lean: 0.8, launch: 0.94 }, travel: [0.115, 0.131], firm: 1.3, damp: 0.64, hip: 0.2, grip: [0.34, 1.0, -0.33], peg: [0.18, 0.47, 0.2] }),
  // Honda Gold Wing Tour with the seven-speed automatic gearbox
  "grand-1800": build({
    facts: { layout: "Flat six", cooling: "Liquid", cc: 1833, bore: 73, stroke: 73, squeeze: 10.5, power: [126, 5500], torque: [170, 4500], gears: 7, drive: "Shaft", weight: 390, seat: 745, tank: 21.1, top: 180, guess: true }, fires: SIX_EVEN,
    low: 0.9, red: 6200, idle: 700, gears: [3.3, 2.3, 1.7, 1.33, 1.08, 0.9, 0.77], size: { base: 1.695, rake: 30.5 * deg, trail: 0.109, bars: 0.8 }, tyres: { front: tyre(130, 70, 18), rear: tyre(200, 55, 16) },
    brakes: { front: 0.76, rear: 0.45, both: 0.92 }, handling: { roll: 4.3, lean: 0.52, launch: 0.72 }, travel: [0.11, 0.105], firm: 0.75, damp: 0.3, hip: 0.36, grip: [0.35, 1.03, -0.08], peg: [0.23, 0.36, 0.12] }),
  // Triumph Tiger 900 Rally Pro
  "rally-900": build({
    facts: { layout: "Inline triple", cooling: "Liquid", cc: 888, bore: 78, stroke: 61.9, squeeze: 13, power: [108, 9500], torque: [90, 6850], gears: 6, drive: "Chain", weight: 228, seat: 860, tank: 20, top: 200, guess: true }, fires: [140, 320, 590],
    low: 0.86, red: 10200, idle: 1200, gears: [2.75, 1.9, 1.45, 1.17, 0.98, 0.85], size: { base: 1.551, rake: 24.4 * deg, trail: 0.117, bars: 0.9 }, tyres: { front: tyre(90, 90, 21), rear: tyre(150, 70, 17) },
    brakes: { front: 0.76, rear: 0.33, both: 0.92 }, handling: { roll: 6.6, lean: 0.64, launch: 0.86 }, travel: [0.24, 0.23], firm: 0.62, damp: 0.45, hip: 0.2, grip: [0.38, 1.2, -0.34], peg: [0.19, 0.43, 0.09] }),
  // KTM 390 Duke R, the 399 cc one
  "street-390": build({
    facts: { layout: "Single", cooling: "Liquid", cc: 399, bore: 89, stroke: 64, squeeze: 12.6, power: [45, 8500], torque: [39, 6500], gears: 6, drive: "Chain", weight: 165, seat: 820, tank: 15, top: 167 },
    low: 0.74, red: 10200, idle: 1500, gears: SIX, size: { base: 1.357, rake: 24 * deg, trail: 0.1, bars: 0.78 }, tyres: { front: tyre(110, 70, 17), rear: tyre(150, 60, 17) },
    brakes: { front: 0.8, rear: 0.33, both: 1 }, handling: { roll: 9.6, lean: 0.74, launch: 0.78 }, travel: [0.15, 0.15], firm: 1.2, damp: 0.6, hip: 0.23, grip: [0.34, 1.02, -0.35], peg: [0.18, 0.43, 0.15] }),
  // KTM 390 Adventure, the 399 cc one
  "adventure-390": build({
    facts: { layout: "Single", cooling: "Liquid", cc: 399, bore: 89, stroke: 64, squeeze: 12.6, power: [45, 8500], torque: [39, 7000], gears: 6, drive: "Chain", weight: 182, seat: 830, tank: 14.5, top: 155, guess: true },
    low: 0.74, red: 10000, idle: 1500, gears: SIX, size: { base: 1.464, rake: 26 * deg, trail: 0.11, bars: 0.84 }, tyres: { front: tyre(90, 90, 21), rear: tyre(130, 80, 17) },
    brakes: { front: 0.7, rear: 0.32, both: 0.88 }, handling: { roll: 7.9, lean: 0.64, launch: 0.72 }, travel: [0.2, 0.205], firm: 0.72, damp: 0.43, hip: 0.22, grip: [0.37, 1.13, -0.27], peg: [0.18, 0.42, 0.14] }),
  // Honda Activa 125, with the front disc. Its belt keeps the engine at the speed that suits the throttle
  "scooter-125": build({
    facts: { layout: "Single", cooling: "Air", cc: 124, bore: 50, stroke: 63.1, squeeze: 10, power: [8.4, 6500], torque: [10.5, 5000], gears: 1, drive: "Belt", weight: 106, seat: 765, tank: 5.3, top: 90 },
    low: 0.8, red: 7800, idle: 1700, gears: [3.1, 1], size: { base: 1.26, rake: 26.5 * deg, trail: 0.08, bars: 0.6 }, tyres: { front: tyre(90, 90, 12), rear: tyre(90, 100, 10) },
    brakes: { front: 0.5, rear: 0.3, both: 0.76 }, handling: { roll: 8.6, lean: 0.56, launch: 0.3 }, travel: [0.09, 0.08], firm: 0.95, damp: 0.34, hip: 0.22, grip: [0.24, 0.985, -0.21], peg: [0.12, 0.428, -0.17] }),
  // Honda H'ness CB350
  "heritage-350": build({
    facts: { layout: "Single", cooling: "Air", cc: 348, bore: 70, stroke: 90.5, squeeze: 9.5, power: [21.1, 5500], torque: [30, 3000], gears: 5, drive: "Chain", weight: 181, seat: 800, tank: 15, top: 125 },
    low: 0.86, red: 6400, idle: 1100, gears: FIVE, size: { base: 1.441, rake: 27 * deg, trail: 0.12, bars: 0.789 }, tyres: { front: tyre(100, 90, 19), rear: tyre(130, 70, 18) },
    brakes: { front: 0.62, rear: 0.3, both: 0.84 }, handling: { roll: 6.8, lean: 0.55, launch: 0.6 }, travel: [0.12, 0.1], firm: 0.9, damp: 0.35, hip: 0.28, grip: [0.34, 1.06, -0.22], peg: [0.18, 0.39, 0.1] }),
  // Honda CB350RS
  "heritage-350-rs": build({
    facts: { layout: "Single", cooling: "Air", cc: 348, bore: 70, stroke: 90.5, squeeze: 9.5, power: [21.1, 5500], torque: [30, 3000], gears: 5, drive: "Chain", weight: 180, seat: 800, tank: 15, top: 122 },
    low: 0.86, red: 6400, idle: 1100, gears: FIVE, size: { base: 1.441, rake: 27 * deg, trail: 0.12, bars: 0.782 }, tyres: { front: tyre(100, 90, 19), rear: tyre(150, 70, 17) },
    brakes: { front: 0.63, rear: 0.3, both: 0.88 }, handling: { roll: 7.2, lean: 0.6, launch: 0.6 }, travel: [0.12, 0.1], firm: 1, damp: 0.39, hip: 0.26, grip: [0.34, 1.05, -0.27], peg: [0.18, 0.4, 0.2] }),
  // Royal Enfield Himalayan 450
  "mountain-450": build({
    facts: { layout: "Single", cooling: "Liquid", cc: 452, bore: 84, stroke: 81.5, squeeze: 11.5, power: [40, 8000], torque: [40, 5500], gears: 6, drive: "Chain", weight: 196, seat: 825, tank: 17, top: 165 },
    low: 0.82, red: 8700, idle: 1250, gears: [2.95, 2, 1.47, 1.17, 0.97, 0.84], size: { base: 1.51, rake: 26.5 * deg, trail: 0.108, bars: 0.852 }, tyres: { front: tyre(90, 90, 21), rear: tyre(140, 80, 17) },
    brakes: { front: 0.66, rear: 0.32, both: 0.86 }, handling: { roll: 6.9, lean: 0.6, launch: 0.7 }, travel: [0.2, 0.2], firm: 0.7, damp: 0.4, hip: 0.24, grip: [0.38, 1.13, -0.3], peg: [0.19, 0.38, 0.14] }),
  // Royal Enfield Himalayan 750
  "mountain-750": build({
    facts: { layout: "Parallel twin", cooling: "Air and oil", cc: 743, bore: 83.5, stroke: 67.8, squeeze: 9.5, power: [55, 7000], torque: [63, 5000], gears: 6, drive: "Chain", weight: 224, seat: 815, tank: 17.8, top: 170, guess: true }, fires: TWIN,
    low: 0.86, red: 7600, idle: 1150, gears: [2.6, 1.8, 1.37, 1.12, 0.96, 0.85], size: { base: 1.522, rake: 27.9 * deg, trail: 0.1215, bars: 0.84 }, tyres: { front: tyre(110, 80, 19), rear: tyre(150, 70, 17) },
    brakes: { front: 0.74, rear: 0.32, both: 0.9 }, handling: { roll: 6.1, lean: 0.58, launch: 0.72 }, travel: [0.19, 0.175], firm: 0.74, damp: 0.37, hip: 0.22, grip: [0.37, 1.12, -0.3], peg: [0.19, 0.38, 0.12] }),
  // Royal Enfield Classic 350
  "vintage-350": build({
    facts: { layout: "Single", cooling: "Air and oil", cc: 349, bore: 72, stroke: 85.8, squeeze: 9.5, power: [20.4, 6100], torque: [27, 4000], gears: 5, drive: "Chain", weight: 195, seat: 805, tank: 13, top: 115 },
    low: 0.88, red: 6700, idle: 1050, gears: FIVE, size: { base: 1.39, rake: 26 * deg, trail: 0.11, bars: 0.785 }, tyres: { front: tyre(100, 90, 19), rear: tyre(120, 80, 18) },
    brakes: { front: 0.58, rear: 0.28, both: 0.8 }, handling: { roll: 6.2, lean: 0.5, launch: 0.55 }, travel: [0.13, 0.09], firm: 0.85, damp: 0.32, hip: 0.27, grip: [0.34, 1.02, -0.26], peg: [0.18, 0.36, 0.04] }),
};
