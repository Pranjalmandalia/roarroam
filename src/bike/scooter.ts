import { each, hull, Kit, type Build, type Spot } from "./kit";
import { box, lettering, loft, mirror, pipe, rod, sheet, skin, slab, type Cut, type P } from "./shapes";
import * as T from "three";

/** A body that stands up. Cuts run from low to high, evenly spaced: height, where its edge is, half width, reach to the front and to the back, squareness. */
const upright = (line: [y: number, z: number, half: number, front: number, back: number, square: number][]): Cut[] => line.map(([y, z, half, front, back, square]) => [y, -z, half, front, back, square]);
const stood = (cuts: Cut[], along = 26, round = 36) => loft(cuts, along, round).rotateX(-Math.PI / 2);

/** A family scooter: a painted shield before the knees, a flat floor for the feet, a long seat over a full body, and engine and belt drive in one piece with the rear wheel. */
export const scooter: Build = (spec, make, to) => {
  const k = new Kit(spec, make, to), { body, arm, high, low, main, second, black, matt, steel, cast, silver, lens, red, glow, rear, rr } = k;
  const chrome = make.make(0xd9dbdc, 0.2, 0.55), clear = make.make(0x8b969b, 0.1, 0.5), rail = make.make(0x2b2d2f, 0.45, 0.4);

  // Shield: a pointed painted prow above the wheel, a wing on each side of it, and a brown inside with a pocket
  const prow = upright([[0.6, -0.45, 0.196, 0.2, 0.02, 1.75], [0.66, -0.44, 0.2, 0.225, 0.02, 1.75], [0.72, -0.415, 0.2, 0.22, 0.02, 1.75], [0.78, -0.385, 0.197, 0.205, 0.02, 1.8], [0.84, -0.355, 0.19, 0.18, 0.02, 1.9], [0.9, -0.335, 0.165, 0.135, 0.03, 2.1], [0.945, -0.345, 0.075, 0.07, 0.04, 2.2]]);
  body.add(main, stood(prow, 34, 44));
  each((x) => {      // towards the top each wing closes in to the prow, so that no step shows
    const wing = stood(upright([[0.185, -0.36, 0.02, 0.03, 0.03, 3], [0.275, -0.395, 0.026, 0.045, 0.04, 3], [0.365, -0.43, 0.028, 0.05, 0.045, 3], [0.455, -0.465, 0.029, 0.058, 0.055, 3], [0.545, -0.495, 0.029, 0.075, 0.06, 3], [0.635, -0.515, 0.026, 0.09, 0.07, 3]]), 34).translate(0.171, 0, 0), at = wing.attributes.position;
    for (let i = 0; i < at.count; i++) { const near = Math.min(1, Math.max(0, (at.getY(i) - 0.42) / 0.17)), far = Math.min(1, Math.max(0, (-0.45 - at.getZ(i)) / 0.2)), edge = 0.194 * (1 - far ** 1.75) ** (1 / 1.75), v = at.getX(i); at.setX(i, v + (Math.min(v, edge) - v) * near); }
    wing.computeVertexNormals(); body.add(main, x > 0 ? wing : mirror(wing));
  });
  body.add(matt, box(0.3, 0.42, 0.08, 0.02), [0, 0.42, -0.42], [-0.22, 0, 0]);
  body.add(second, stood(upright([[0.27, -0.345, 0.178, 0.01, 0.055, 4], [0.37, -0.375, 0.192, 0.01, 0.065, 4], [0.47, -0.4, 0.197, 0.01, 0.07, 4], [0.57, -0.43, 0.197, 0.01, 0.085, 4], [0.67, -0.425, 0.196, 0.01, 0.09, 4], [0.77, -0.38, 0.192, 0.01, 0.08, 4], [0.87, -0.335, 0.172, 0.01, 0.065, 3.5]]), 30, 44));
  body.add(second, stood(upright([[0.42, -0.34, 0.035, 0.02, 0.018, 3], [0.52, -0.345, 0.05, 0.02, 0.035, 3], [0.62, -0.345, 0.058, 0.02, 0.045, 3], [0.7, -0.33, 0.058, 0.02, 0.045, 3]]), 14, 26), [-0.105, 0, 0]).add(matt, box(0.095, 0.008, 0.045, 0.003), [-0.105, 0.699, -0.31])
    .add(cast, box(0.055, 0.06, 0.012, 0.005), [0.095, 0.8, -0.303], [-0.42, 0, 0]).add(steel, rod([0.045, 0.7, -0.34], [0.045, 0.71, -0.318], 0.013)).add(steel, pipe([[0, 0.605, -0.35], [0, 0.6, -0.315], [0, 0.575, -0.31], [0, 0.57, -0.33]], 0.005, 14, 8));

  /** A patch that lies on the prow, from one bearing to another, right or left of the middle. */
  const on = skin(prow), patch = (m: T.Material, s: 1 | -1, [from, till]: [number, number], floor: Spot, roof: Spot, out: number) => body.add(m, sheet((u, v): P => {
    const w = s > 0 ? v : 1 - v, a = floor[0] + (floor[1] - floor[0]) * u, b = roof[0] + (roof[1] - roof[0]) * u, [x, y, z] = on((a + (b - a) * w - 0.6) / 0.345, Math.PI / 2 - s * (from + (till - from) * u), out); return [x, z, -y];
  }, 14, 6));
  each((s) => {
    patch(chrome, s, [0, 0.3], [0.603, 0.615], [0.685, 0.72], 0.007); patch(chrome, s, [0.3, 0.62], [0.655, 0.735], [0.72, 0.765], 0.007);
    patch(chrome, s, [0.28, 1.2], [0.612, 0.79], [0.765, 0.838], 0.0025); patch(clear, s, [0.3, 1.16], [0.622, 0.795], [0.755, 0.83], 0.005); patch(glow, s, [0.36, 0.86], [0.637, 0.725], [0.643, 0.731], 0.0065); patch(lens, s, [0.74, 1.02], [0.76, 0.795], [0.785, 0.818], 0.007);
  });

  // Floor for the feet, with ribs, over painted sills
  body.add(main, loft(hull([[-0.4, 0.265, 0.19, 0.13, 3.4], [-0.33, 0.28, 0.182, 0.18, 3.6], [-0.2, 0.29, 0.176, 0.186, 3.8], [-0.07, 0.3, 0.172, 0.186, 3.8], [0.06, 0.315, 0.235, 0.184, 3.6], [0.2, 0.33, 0.26, 0.15, 3]]), 26, 32))
    .add(second, loft(hull([[-0.355, 0.32, 0.25, 0.165, 5], [-0.25, 0.325, 0.255, 0.175, 5], [-0.12, 0.33, 0.265, 0.175, 5], [0.02, 0.34, 0.28, 0.165, 5]]), 12, 32));
  for (let i = 0; i < 6; i++) each((x) => body.add(matt, box(0.115, 0.004, 0.006, 0.002), [x * 0.085, 0.3275 + i * 0.0018, -0.27 + i * 0.04]));

  // Body: brown under the front of the seat, then painted flanks that close in to the tail
  body.add(second, stood(upright([[0.3, 0.12, 0.168, 0.15, 0.1, 4], [0.38, 0.12, 0.156, 0.135, 0.1, 4], [0.46, 0.12, 0.148, 0.115, 0.1, 4], [0.54, 0.13, 0.144, 0.125, 0.1, 4], [0.62, 0.14, 0.125, 0.18, 0.08, 4]]), 20, 36));
  const [z0, z1] = [0, 0.88], flank = hull([[z0, 0.365, 0.315, 0.168], [0.11, 0.51, 0.318, 0.2], [0.22, 0.595, 0.335, 0.217], [0.33, 0.635, 0.352, 0.227], [0.44, 0.665, 0.352, 0.231], [0.55, 0.692, 0.365, 0.23], [0.66, 0.715, 0.395, 0.222], [0.77, 0.703, 0.44, 0.2], [z1, 0.65, 0.5, 0.15]].map(([z, a, b, w]): [number, number, number, number, number] => [z, a, b, w, 2.9]), 0.42), side = skin(flank);
  body.add(main, loft(flank, 48, 44));
  /** Half the width of the body at a point seen from the side. */
  const wide = (z: number, y: number) => { let a = -1.5, b = 1.5; const t = (z - z0) / (z1 - z0); for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (side(t, m)[1] < y) a = m; else b = m; } return side(t, a)[0]; };
  k.panel(second, [[0.02, 0.325], [0.16, 0.36], [0.3, 0.388], [0.36, 0.375], [0.5, 0.352], [0.44, 0.33], [0.3, 0.335], [0.12, 0.3]], -0.012, 0.018, (z, y) => wide(z, Math.max(y, 0.36)));
  /** A strip lying on the flank from front to back, or the other way round. */
  const strip = (x: number, [from, till]: Spot, y: (z: number) => Spot, out: number) => sheet((u, v): P => { const z = from + (till - from) * u, [a, b] = y(z), h = a + (b - a) * v; return [x * (wide(z, h) + out), h, z]; }, 24, 4, true);
  const name = make.make(0xffffff, 0.4, 0, { map: lettering("ROAM 125", "#15171a", "", 512, 80), transparent: true, side: T.DoubleSide }), middle = (z: number) => 0.442 + 0.225 * (z - 0.32);
  each((x) => body.add(chrome, strip(x, x > 0 ? [0.32, 0.735] : [0.735, 0.32], (z) => { const m = middle(z), h = 0.021 * Math.min(1, (z - 0.315) / 0.05, (0.75 - z) / 0.05); return [m - h, m + h]; }, 0.004)).add(name, strip(x, x > 0 ? [0.65, 0.44] : [0.44, 0.65], (z) => [middle(z) - 0.0165, middle(z) + 0.0165], 0.006)));
  each((x) => body.add(steel, rod([x * 0.19, 0.292, 0.19], [x * 0.19, 0.32, 0.33], 0.011)).add(black, box(0.05, 0.03, 0.03, 0.008), [x * 0.175, 0.31, 0.26]));
  k.seat(hull([[-0.075, 0.69, 0.61, 0.085, 2.8], [-0.04, 0.755, 0.575, 0.128, 3], [0.03, 0.783, 0.57, 0.145, 3], [0.14, 0.768, 0.59, 0.152, 3], [0.26, 0.776, 0.605, 0.157, 3], [0.4, 0.812, 0.645, 0.153, 3], [0.55, 0.84, 0.69, 0.148, 3], [0.67, 0.852, 0.73, 0.13, 3], [0.725, 0.835, 0.765, 0.095, 2.8]]));
  body.add(rail, pipe([[0.17, 0.695, 0.5], [0.172, 0.735, 0.62], [0.165, 0.785, 0.72], [0.135, 0.86, 0.785], [0.09, 0.885, 0.805], [0, 0.888, 0.81], [-0.09, 0.885, 0.805], [-0.135, 0.86, 0.785], [-0.165, 0.785, 0.72], [-0.172, 0.735, 0.62], [-0.17, 0.695, 0.5]], 0.0155, 90, 12));
  k.panel(rail, [[0.47, 0.683], [0.62, 0.738], [0.72, 0.788], [0.775, 0.85], [0.79, 0.84], [0.745, 0.755], [0.7, 0.725], [0.56, 0.69]], 0.15, 0.024, (z) => -0.12 * Math.max(0, z - 0.68));

  // Tail: clear corners that wrap round the sides, a red band and a red lower half, with a bright bar between
  const tail = hull([[0.74, 0.69, 0.655, 0.2, 2.6], [0.8, 0.69, 0.575, 0.19, 2.8], [0.86, 0.672, 0.525, 0.168, 3], [0.9, 0.648, 0.53, 0.14, 3], [0.912, 0.63, 0.545, 0.11, 3]]);
  body.add(red, loft(tail, 16, 36)).add(main, loft(tail, 14, 16, [0.13, 0.37], 0.003, [0, 0.7])).add(main, loft(tail, 14, 16, [0.62, 0.88], 0.003, [0, 0.9])).add(chrome, box(0.21, 0.013, 0.012, 0.004), [0, 0.6, 0.911]);
  each((x) => { const arc = (a: number, b: number): [number, number] => (x > 0 ? [a, b] : [0.5 - b, 0.5 - a]); body.add(clear, loft(tail, 18, 12, arc(-0.1, 0.115), 0.004, [0.12, 0.98])).add(chrome, loft(tail, 18, 2, arc(0.105, 0.125), 0.006, [0.1, 0.98])).add(lens, loft(tail, 6, 6, arc(-0.07, 0.03), 0.006, [0.72, 0.9])).add(clear, box(0.02, 0.07, 0.01, 0.004), [x * 0.098, 0.589, 0.911], [0, 0, x * -0.3]); });
  const flap: Spot[] = [[0.7, 0.47], [0.8, 0.475], [0.835, 0.4], [0.86, 0.32], [0.91, 0.25], [0.875, 0.258], [0.825, 0.33], [0.78, 0.42]];
  body.add(matt, slab(flap, -0.062, 0.062)); k.plate([0, 0.46, 0.79], [0.868, 0.375], -0.3).guard("rear", [-0.9, 0.9], 0.028, 0.062, matt, 0.02);

  // Engine, belt case and wheel swing together: the belt on the left, the fan and silencer on the right
  arm.add(silver, box(0.15, 0.13, 0.2, 0.03), [0, 0.235, 0.27]).add(cast, box(0.12, 0.11, 0.12, 0.02), [0, 0.245, 0.13]);
  for (let i = 0; i < 6; i++) arm.add(cast, box(0.15, 0.13, 0.005, 0.002), [0, 0.245, 0.08 + i * 0.017]);
  k.lid(-1, [[0.27, 0.235, 0.075], [rear, rr, 0.085]], 0.085, 0.062, 9, black, arm); k.cap(cast, -0.147, 0.235, 0.27, 0.045, 0.012, arm).cap(cast, -0.147, rr, rear, 0.05, 0.012, arm).cap(cast, 0.075, 0.24, 0.27, 0.078, 0.04, arm).cap(matt, 0.112, 0.24, 0.27, 0.052, 0.006, arm);
  arm.add(black, box(0.07, 0.1, 0.23, 0.028), [-0.115, 0.345, 0.47], [0.1, 0, 0]).add(silver, box(0.05, 0.05, 0.2, 0.014), [0.068, 0.217, 0.47]);
  k.shock(arm, [-0.1, 0.235, 0.63], [-0.1, 0.43, 0.56], 0.024, steel);
  arm.add(black, pipe([[0.04, 0.19, 0.12], [0.08, 0.14, 0.16], [0.13, 0.145, 0.27], [0.15, 0.2, 0.36], [0.15, 0.235, 0.42]], 0.015, 30, 12))
    .add(black, loft(hull([[0.36, 0.285, 0.205, 0.035, 2.8], [0.4, 0.32, 0.18, 0.052, 3], [0.55, 0.342, 0.19, 0.056, 3], [0.68, 0.342, 0.215, 0.05, 3], [0.725, 0.32, 0.24, 0.034, 2.8]]), 20, 28), [0.152, 0, 0])
    .add(cast, slab([[0.4, 0.27], [0.43, 0.3], [0.62, 0.285], [0.7, 0.25], [0.69, 0.225], [0.5, 0.215], [0.42, 0.235]], 0.196, 0.214)).add(silver, rod([0.17, 0.262, 0.725], [0.17, 0.258, 0.755], 0.012));
  for (const z of [0.47, 0.6]) arm.add(steel, rod([0.21, 0.257, z], [0.219, 0.257, z], 0.009));
  body.add(black, pipe([[-0.09, 0.2, 0.17], [-0.12, 0.12, 0.3], [-0.12, 0.09, 0.42]], 0.011, 14, 10)).add(black, pipe([[0.09, 0.2, 0.17], [0.12, 0.12, 0.3], [0.12, 0.09, 0.42]], 0.011, 14, 10));

  // Front wheel, fork and mudguard
  k.fork({ x: 0.08, top: 0.6, join: 0.36, usd: false, outer: black, inner: black, clamps: [0.58, 0.55] }).calipers([-1], 0.095);
  high.add(main, loft(hull([[-0.885, 0.462, 0.444, 0.03, 2.4], [-0.855, 0.497, 0.44, 0.062, 2.4], [-0.8, 0.542, 0.44, 0.084, 2.4], [-0.72, 0.58, 0.442, 0.098, 2.5], [-0.64, 0.598, 0.445, 0.104, 2.5], [-0.57, 0.585, 0.46, 0.1, 2.5], [-0.53, 0.55, 0.485, 0.08, 2.4]], 0.2), 30, 32)).add(matt, loft(hull([[-0.892, 0.457, 0.436, 0.034, 2.4], [-0.86, 0.466, 0.433, 0.065, 2.4], [-0.81, 0.46, 0.434, 0.082, 2.4]]), 8, 24));
  each((x) => low.add(lens, rod([x * 0.1, 0.425, -0.645], [x * 0.115, 0.425, -0.645], 0.024, 0.021, 20)));

  // Handlebars in a painted cowl with a bright band over the lamp, and brown behind it round the screen
  const cowl: Cut[] = [[-0.437, 1.01, 0.075, 0.045, 0.05, 2.6], [-0.4, 1.015, 0.112, 0.078, 0.07, 2.4], [-0.355, 1.02, 0.142, 0.108, 0.086, 2.3], [-0.31, 1.02, 0.168, 0.132, 0.098, 2.2], [-0.265, 1.015, 0.176, 0.12, 0.1, 2.2]];
  high.add(main, loft(cowl, 26, 40)).add(second, loft([[-0.275, 1.015, 0.177, 0.124, 0.102, 2.2], [-0.25, 1.012, 0.174, 0.115, 0.1, 2.3], [-0.215, 1.005, 0.155, 0.088, 0.084, 2.6], [-0.198, 1, 0.13, 0.066, 0.066, 2.8]], 14, 40)).add(second, rod([0, 0.85, -0.325], [0, 0.96, -0.272], 0.062, 0.078, 24));
  for (const arc of [[0.075, 0.135], [0.365, 0.425]] as [number, number][]) high.add(chrome, loft(cowl, 18, 5, arc, 0.004, [0.12, 0.84]));
  high.add(chrome, loft(cowl, 5, 20, [0.08, 0.42], 0.004, [0.05, 0.3])).add(black, box(0.15, 0.098, 0.03, 0.022), [0, 1.003, -0.428], [0.12, 0, 0]).add(clear, box(0.134, 0.084, 0.03, 0.02), [0, 1.003, -0.436], [0.12, 0, 0]).add(glow, box(0.09, 0.012, 0.006, 0.002), [0, 1.018, -0.451], [0.12, 0, 0]).add(glow, box(0.05, 0.02, 0.006, 0.003), [0, 0.99, -0.449], [0.12, 0, 0]);
  each((x) => high.add(main, rod([x * 0.1, 0.99, -0.285], [x * 0.185, 0.985, -0.245], 0.06, 0.042, 22)).add(second, rod([x * 0.1, 0.99, -0.245], [x * 0.183, 0.984, -0.222], 0.055, 0.036, 22)).add(matt, box(0.024, 0.05, 0.012, 0.004), [x * 0.128, 0.995, -0.2]));
  k.bars({ rise: 0.004, mirrors: "wedge", tall: 0.19 }).dial(1.03, -0.197, -0.42).foot(0.2, 0.1);
  k.wheel("rear", { inch: 10, disc: 0.06, on: [], cast: { count: 5, thick: 0.012 } }).wheel("front", { inch: 12, disc: 0.095, on: [-1], cast: { count: 5, thick: 0.012 } });
  return k.done();
};
