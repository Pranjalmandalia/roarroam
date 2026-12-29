import * as T from "three";
import { Bench, box, cover, lettering, loft, pipe, rod, sheet, skin, turned, type Cut, type P } from "./shapes";
import { each, Kit, SIDES, type Build } from "./kit";
import type { Paint } from "./looks";

const TANK: Cut[] = [[-0.425, 0.8, 0.02, 0.01, 0.01, 2], [-0.41, 0.8, 0.07, 0.045, 0.045, 2.2], [-0.34, 0.8, 0.125, 0.115, 0.105, 2.5], [-0.24, 0.8, 0.15, 0.145, 0.122, 2.7], [-0.13, 0.8, 0.148, 0.138, 0.11, 2.7], [-0.03, 0.8, 0.122, 0.108, 0.085, 2.5], [0.05, 0.79, 0.095, 0.06, 0.05, 2.3], [0.09, 0.78, 0.05, 0.02, 0.02, 2.2]];

const LOW = Math.PI * 1.19, EDGE = 1e-4;      // where the front colour starts to run along the bottom edge, on both sides
/** Angles round the tank, with a clean break at both ends of the bottom edge. */
const ROUND = [...Array.from({ length: 57 }, (_, i) => (i / 56) * Math.PI * 2), LOW - EDGE, LOW + EDGE, 3 * Math.PI - LOW - EDGE, 3 * Math.PI - LOW + EDGE].sort((p, q) => p - q);

/** The tank in one paint: the main colour in front, a slanting stripe, and the second colour behind it. */
function tank({ wide = 0.036, sill }: Paint): T.BufferGeometry[] {
  const at = skin(TANK), N = 160;
  /** Where the slanting line, moved back by off, crosses the tank at an angle. */
  const cut = (a: number, off: number) => {
    if (sill && a > LOW && a < 3 * Math.PI - LOW) return 1;
    const over = (t: number) => { const [, y, z] = at(t, a); return z + 1.15 * (y - 0.737) - 0.026 - off; };
    for (let i = 1, was = over(0); i <= N; i++) { const now = over(i / N); if (now > 0) return (i - now / (now - was)) / N; was = now; }
    return 1;
  };
  const lines = [ROUND.map(() => 0), ROUND.map((a) => cut(a, 0)), ROUND.map((a) => cut(a, wide)), ROUND.map(() => 1)], last = ROUND.length - 1;
  return [28, 2, 18].map((n, k) => sheet((u, v) => { const i = Math.round(v * last), p = lines[k][i]; return at(p + (lines[k + 1][i] - p) * u, ROUND[i]); }, n, last));
}

/** The 398 cc single: dark cases, a nearly upright barrel whose five fins have bright edges, and a tall black head. Returns its exhaust port. */
export function engine400(k: Kit): P {
  const { body, black, matt, steel, cast, make } = k;
  body.add(cast, box(0.19, 0.23, 0.33, 0.05), [0, 0.345, -0.08]).add(cast, box(0.18, 0.13, 0.17, 0.04), [0, 0.43, 0.05]).add(matt, box(0.17, 0.05, 0.27, 0.02), [0, 0.222, -0.09]);
  const lean = 0.08, set = (d: number, x = 0, z = 0): P => [x, 0.45 + d * Math.cos(lean) + z * Math.sin(lean), -0.155 - d * Math.sin(lean) + z * Math.cos(lean)], tip0: P = [-lean, 0, 0];
  body.add(cast, box(0.168, 0.1, 0.185, 0.02), set(0.035), tip0).add(cast, box(0.186, 0.014, 0.205, 0.005), set(0.012), tip0).add(matt, box(0.15, 0.12, 0.17, 0.02), set(0.12), tip0);
  for (let i = 0; i < 5; i++) body.add(black, box(0.18, 0.01, 0.204, 0.004), set(0.086 + i * 0.0172), tip0).add(steel, box(0.184, 0.0042, 0.208, 0.002), set(0.086 + i * 0.0172), tip0);
  body.add(cast, box(0.172, 0.04, 0.198, 0.012), set(0.186), tip0).add(cast, box(0.166, 0.05, 0.18, 0.016), set(0.222), tip0);
  for (const z of [-0.047, 0.047]) { body.add(cast, new T.CylinderGeometry(0.04, 0.04, 0.17, 28), set(0.222, 0, z), [-lean, 0, Math.PI / 2]); each((x) => body.add(black, turned([[0, 0.004], [0.017, 0.004], [0.02, 0], [0.024, 0.004], [0.027, 0]], 24).rotateY(x > 0 ? 0 : Math.PI), set(0.222, x * 0.085, z))); }
  each((x) => { body.add(black, turned([[0, 0.012], [0.011, 0.012], [0.013, 0]], 14).rotateY(x > 0 ? 0 : Math.PI), set(0.186, x * 0.086, 0.01)); for (const z of [-0.08, 0.08]) body.add(steel, turned([[0, 0.006], [0.0055, 0.006], [0.0055, 0]], 6).rotateY(x > 0 ? 0 : Math.PI), set(0.186, x * 0.086, z)); });
  each((x) => body.add(make.make(0xffffff, 0.35, 0.5, { map: lettering("400 CC", "#1a1a1a", "#c9a55c", 128, 40) }), new T.PlaneGeometry(0.06, 0.017).rotateY((x * Math.PI) / 2), set(0.052, x * 0.0846), [-lean, 0, 0]));
  // Right: the three-cornered clutch cover and the gearbox behind it. Left: the long cover with its round boss.
  k.lid(1, [[-0.075, 0.385, 0.075], [-0.115, 0.315, 0.078], [-0.17, 0.375, 0.065]], 0.098, 0.036, 12, cast);
  body.add(cast, cover([[-0.2, 0.3, 0.05], [-0.195, 0.4, 0.045]], [[0, 0.05], [0, 0.1], [0.012, 0.108]], 1)).add(cast, cover([[0.06, 0.4, 0.07], [0.09, 0.33, 0.05]], [[0, 0.05], [0, 0.1], [0.012, 0.112], [0.03, 0.116]], 1)).add(black, turned([[0, 0.008], [0.015, 0.008], [0.019, 0.004], [0.021, -0.004]], 12), [0.108, 0.455, -0.215]);
  k.lid(-1, [[-0.02, 0.375, 0.118], [0.03, 0.35, 0.075], [-0.155, 0.345, 0.092]], 0.098, 0.034, 16, cast);
  body.add(cast, turned([[0, 0.014], [0.05, 0.014], [0.056, 0.008], [0.058, -0.02]], 40).rotateY(Math.PI), [-0.128, 0.345, -0.155]).add(steel, turned([[0, 0.006], [0.037, 0.006], [0.04, 0.002], [0.04, -0.004]], 40).rotateY(Math.PI), [-0.141, 0.345, -0.155]);
  return set(0.15, 0.045, -0.09);
}

/** A modern classic roadster. Its sizes come from the spec; it carries our own name, never a maker's. */
export const roadster: Build = (spec, make, to) => {
  const k = new Kit(spec, make, to), { size, stance } = spec, { axle, fr: front, rr: rear, steer, leg, body, arm, low, high, black, matt, rubber, alloy, steel, gold, cast, silver, grey, hide } = k, lead = axle - steer(front), z = size.rear;
  const paint = make.make(0xffffff, 0.2, 0.25), second = make.make(0xffffff, 0.24, 0.25), line = make.make(0xffffff, 0.35), trim = make.make(0xe9dfc8, 0.35), lens = make.make(0xd9d2c4, 0.15, 0.1, { emissive: 0x2a1a08 });

  const badge = make.make(0xffffff, 0.35, 0.2, { map: lettering("ROARROAM", "#fff", ""), transparent: true, polygonOffset: true, polygonOffsetFactor: -2 });

  const mark = make.make(0xffffff, 0.35, 0.2), shell = new T.Group();
  // Tank, with our own name on it
  to.body.add(shell);
  body.add(black, turned([[0, 0.01], [0.034, 0.01], [0.04, 0.004], [0.04, -0.02]]), [0, 0.944, -0.245], [0, 0, Math.PI / 2]).add(steel, new T.TorusGeometry(0.041, 0.005, 8, 28), [0, 0.944, -0.245], [Math.PI / 2, 0, 0]);
  each((x) => {
    const g = loft(TANK, 14, 6, x > 0 ? [0.03, 0.1] : [0.4, 0.47], 0.0015, [0.27, 0.53], true), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) { if (x > 0) uv.setX(i, 1 - uv.getX(i)); else uv.setY(i, 1 - uv.getY(i)); }
    body.add(badge, g);
    // A fine line over the name, turning down at its back end
    const on = skin(TANK), turn = (a: number) => (x > 0 ? a : 0.5 - a) * Math.PI * 2;
    body.add(mark, pipe(([[0.245, 0.112], [0.32, 0.118], [0.42, 0.122], [0.53, 0.124], [0.56, 0.118], [0.567, 0.1], [0.565, 0.085]] as const).map(([t, a]) => on(t, turn(a), 0.0004)), 0.0014, 40, 5));
  });
  // Seat: one long cushion, low for the rider and stepping up for a friend, with stitched ribs
  const top = size.seat, seat: Cut[] = [[0.07, top - 0.02, 0.05, 0.012, 0.012, 2.4], [0.1, top - 0.03, 0.09, 0.036, 0.03, 2.8], [0.22, top - 0.04, 0.135, 0.04, 0.044, 3], [0.36, top - 0.026, 0.138, 0.044, 0.05, 3], [0.47, top + 0.018, 0.122, 0.044, 0.05, 3], [0.6, top + 0.05, 0.108, 0.04, 0.036, 3], [0.71, top + 0.064, 0.094, 0.032, 0.026, 2.8], [0.76, top + 0.062, 0.05, 0.012, 0.012, 2.2]];
  body.add(hide, loft(seat, 44, 32));
  for (let i = 0; i < 15; i++) { const t = 0.26 + i * 0.041; body.add(hide, loft(seat, 1, 14, [0.07, 0.43], 0.002, [t, t + 0.025])); }
  for (const e of [0.045, 0.449]) body.add(trim, loft(seat, 44, 1, [e, e + 0.006], 0.0015, [0.14, 0.93]));
  // Tail: a grey cowl with a wide red lamp tucked under its lip, and a grab rail round the back
  body.add(grey, loft([[0.58, 0.795, 0.08, 0.02, 0.02, 2.6], [0.7, 0.812, 0.096, 0.024, 0.03, 3], [0.79, 0.832, 0.093, 0.02, 0.03, 3], [0.845, 0.845, 0.082, 0.008, 0.016, 2.8], [0.857, 0.846, 0.07, 0.003, 0.006, 2.4]], 18, 28))
    .add(make.make(0xa00a0c, 0.12, 0.1, { emissive: 0x5a0304 }), loft([[0.765, 0.802, 0.06, 0.012, 0.006, 2.6], [0.805, 0.808, 0.082, 0.022, 0.014, 3], [0.842, 0.816, 0.081, 0.024, 0.02, 3], [0.857, 0.82, 0.07, 0.016, 0.016, 2.8]], 14, 28))
    .add(make.make(0xff5040, 0.3, 0, { emissive: 0xff1c10, emissiveIntensity: 1.3 }), pipe([[-0.06, 0.826, 0.855], [-0.048, 0.81, 0.859], [0, 0.806, 0.861], [0.048, 0.81, 0.859], [0.06, 0.826, 0.855]], 0.003, 24, 6));
  body.add(black, pipe([[-0.104, 0.79, 0.62], [-0.112, 0.81, 0.71], [-0.112, 0.87, 0.79], [-0.09, 0.912, 0.835], [0, 0.922, 0.848], [0.09, 0.912, 0.835], [0.112, 0.87, 0.79], [0.112, 0.81, 0.71], [0.104, 0.79, 0.62]], 0.0125, 60));
  // Number plate on its long arm, with the indicators
  body.add(matt, pipe([[0, 0.775, 0.7], [0, 0.745, 0.85], [0, 0.72, 0.965]], 0.017, 16)).add(matt, box(0.17, 0.022, 0.04, 0.008), [0, 0.717, 0.965]).add(matt, box(0.236, 0.116, 0.007, 0.003), [0, 0.638, 0.992], [-0.42, 0, 0])
    .add(make.make(0xffffff, 0.6, 0, { map: lettering("RR 01 ROAM", "#111", "#f4f4ee", 256, 118) }), new T.PlaneGeometry(0.226, 0.105), [0, 0.6395, 0.9965], [-0.42, 0, 0]).add(make.make(0xb01010, 0.3, 0, { emissive: 0x300202 }), box(0.07, 0.016, 0.01, 0.004), [0, 0.706, 0.986]);
  each((x) => body.add(matt, rod([x * 0.08, 0.718, 0.965], [x * 0.125, 0.72, 0.965], 0.006)).add(lens, new T.SphereGeometry(0.02, 14, 8).scale(1.9, 0.62, 0.7), [x * 0.155, 0.72, 0.966]));

  // Frame: black under the tank, a pale strut each side up to the tail
  each((x) => body
    .add(black, pipe([[x * 0.03, 0.88, -0.42], [x * 0.07, 0.73, -0.3], [x * 0.1, 0.7, -0.1], [x * 0.115, 0.665, 0.01], [x * 0.118, 0.53, 0.11], [x * 0.11, 0.38, 0.2]], 0.019, 36))
    .add(black, pipe([[x * 0.025, 0.8, -0.44], [x * 0.06, 0.62, -0.36], [x * 0.085, 0.36, -0.28], [x * 0.075, 0.23, -0.2]], 0.014, 18))
    .add(grey, pipe([[x * 0.122, 0.485, 0.24], [x * 0.12, 0.6, 0.35], [x * 0.112, 0.72, 0.468], [x * 0.1, 0.772, 0.58], [x * 0.09, 0.795, 0.7]], 0.0145, 30))
    .add(steel, rod([x * 0.12, 0.485, 0.24], [x * 0.146, 0.485, 0.24], 0.015)).add(cast, cover([[0.2, 0.46, 0.05], [0.18, 0.38, 0.045], [0.25, 0.49, 0.03]], [[0, 0.06], [0, 0.112], [0.01, 0.12]], x))
    // Side panel with a pale name plate and two small grilles; the strip that joins it to the tank
    .add(black, cover([[0.31, 0.665, 0.026], [0.07, 0.672, 0.02], [0.2, 0.54, 0.028]], [[0, 0.06], [0, 0.112], [0.006, 0.122], [0.018, 0.126]], x)).add(silver, cover([[0.27, 0.67, 0.013], [0.1, 0.656, 0.013]], [[0, 0.12], [0, 0.128], [0.004, 0.13]], x))
    .add(grey, box(0.004, 0.013, 0.075, 0.0015), [x * 0.127, 0.612, 0.2], [0.05, 0, 0]).add(grey, box(0.004, 0.01, 0.045, 0.0015), [x * 0.127, 0.585, 0.2], [0.05, 0, 0])
    .add(matt, loft([[-0.12, 0.69, 0.012, 0.012, 0.012, 2.4], [-0.02, 0.705, 0.02, 0.022, 0.022, 3], [0.12, 0.712, 0.02, 0.018, 0.018, 3], [0.3, 0.708, 0.012, 0.01, 0.01, 2.4]], 14, 14), [x * 0.106, 0, 0])
    // Heel plate, footpeg and lever
    .add(silver, cover([[0.255, 0.45, 0.014], [0.15, 0.425, 0.014], [0.14, 0.34, 0.016]], [[0, 0.126], [0, 0.133], [0.003, 0.135]], x)).add(matt, cover([[0.212, 0.432, 0.01], [0.17, 0.422, 0.01], [0.166, 0.392, 0.009]], [[0, 0.13], [0, 0.1362]], x)).add(matt, cover([[0.163, 0.366, 0.008], [0.156, 0.35, 0.008]], [[0, 0.13], [0, 0.1362]], x))
    .add(black, rod([x * 0.12, 0.36, 0.14], [x * 0.135, stance.peg[1] - 0.095, 0.075], 0.013, 0.011)).add(silver, rod([x * 0.12, stance.peg[1] - 0.095, 0.07], [x * 0.235, stance.peg[1] - 0.095, 0.07], 0.01)).add(rubber, box(0.08, 0.018, 0.034, 0.005), [x * 0.205, stance.peg[1] - 0.093, 0.07])
    .add(silver, pipe([[x * 0.135, 0.27, 0.06], [x * 0.15, 0.245, -0.01], [x * 0.152, 0.25, -0.075]], 0.0075, 12, 8)).add(rubber, rod([x * 0.145, 0.252, -0.08], [x * 0.19, 0.252, -0.08], 0.0095)));
  body.add(black, rod([0, 0.93, steer(0.93)], [0, 0.74, steer(0.74)], 0.032));

  const out = engine400(k);
  // Radiator, the pale cover over the throttle body, belly guard and shock
  body.add(matt, box(0.235, 0.33, 0.032, 0.008), [0, 0.545, -0.385], [-0.24, 0, 0]);
  for (let i = 0; i < 17; i++) { const d = -0.144 + i * 0.018; body.add(black, box(0.2, 0.004, 0.006, 0.001), [0, 0.545 + d * 0.971 + 0.004, -0.402 - d * 0.238]); }
  each((x) => body.add(silver, cover([[-0.02, 0.63, 0.034], [0.055, 0.6, 0.032], [0.035, 0.57, 0.022]], [[0, 0.04], [0, 0.088], [0.006, 0.098], [0.016, 0.1]], x)).add(matt, cover([[-0.012, 0.628, 0.008], [0.03, 0.606, 0.008]], [[0, 0.09], [0, 0.1012]], x)));
  body.add(rubber, pipe([[-0.06, 0.69, -0.4], [-0.085, 0.675, -0.33], [-0.092, 0.6, -0.3], [-0.092, 0.48, -0.265], [-0.08, 0.44, -0.22]], 0.017, 30)).add(matt, rod([0, 0.63, -0.09], [0, 0.63, 0.08], 0.04, 0.05)).add(matt, sheet((u, v) => { const a = (v - 0.5) * 2; return [-a * 0.1, 0.33 - 0.15 * Math.min(1, u * 1.7) + 0.03 * a * a, -0.315 + u * 0.27]; }, 12, 8)).add(steel, rod([0, 0.44, 0.3], [0, 0.68, 0.22], 0.012));
  body.add(matt, pipe(Array.from({ length: 50 }, (_, i): P => { const t = i / 49, a = t * Math.PI * 13; return [Math.cos(a) * 0.031, 0.465 + t * 0.18, 0.29 - t * 0.06 + Math.sin(a) * 0.031]; }), 0.006, 150, 6));
  // Exhaust: one fat pipe curving down the front, a shield along the bottom right, and a short wedge of a silencer
  body.add(silver, pipe([out, [0.06, 0.56, -0.315], [0.082, 0.51, -0.35], [0.1, 0.42, -0.342], [0.108, 0.32, -0.305], [0.112, 0.235, -0.24], [0.118, 0.2, -0.15], [0.128, 0.198, 0.08], [0.138, 0.21, 0.22], [0.15, 0.27, 0.315]], 0.0235, 90, 18)).add(steel, new T.TorusGeometry(0.03, 0.007, 8, 24), out)
    .add(silver, loft([[-0.2, 0.2, 0.024, 0.028, 0.026, 2.4], [-0.17, 0.2, 0.031, 0.034, 0.03, 2.8], [0.17, 0.203, 0.031, 0.032, 0.028, 2.8], [0.21, 0.21, 0.024, 0.026, 0.024, 2.4]], 16, 24), [0.124, 0, 0]);
  for (const z of [-0.13, 0.03, 0.15]) body.add(steel, turned([[0, 0.005], [0.007, 0.005], [0.007, 0]], 6), [0.154, 0.206, z]);
  const can: Cut[] = [[0, 0, 0.03, 0.03, 0.03, 2], [0.035, 0, 0.043, 0.05, 0.048, 2.6], [0.1, 0.002, 0.049, 0.058, 0.056, 3], [0.3, 0.008, 0.055, 0.072, 0.074, 3.2], [0.385, 0.01, 0.056, 0.076, 0.08, 3.2], [0.44, 0.006, 0.05, 0.062, 0.066, 3], [0.455, 0.004, 0.036, 0.04, 0.042, 2.6]], at: P = [0.15, 0.262, 0.305], turn: P = [-0.59, 0.12, 0];
  body.add(silver, loft(can, 40, 36), at, turn).add(steel, loft(can, 1, 36, [0, 0.9999], 0.0015, [0.655, 0.675]), at, turn).add(steel, loft(can, 1, 36, [0, 0.9999], 0.0015, [0.18, 0.2]), at, turn).add(matt, turned([[0, 0.002], [0.026, 0.002], [0.031, 0.008], [0.034, 0]], 28).rotateY(-Math.PI / 2).translate(0, 0.004, 0.456), at, turn);
  for (const z of [0.29, 0.318]) body.add(matt, box(0.004, 0.05, 0.008, 0.0015).rotateX(0.5).translate(0.056, 0.026, z), at, turn);
  body.add(black, rod([0.185, 0.47, 0.5], [0.115, 0.6, 0.37], 0.009));

  // The arm, chain, rear brake and mudguard
  for (const x of SIDES) arm.add(black, pipe([[x * 0.078, 0.41, 0.14], [x * 0.105, 0.4, 0.33], [x * 0.11, rear + 0.01, z + 0.035]], 0.026, 16, 8)).add(alloy, turned([[0, 0.02], [0.018, 0.02], [0.022, 0.012], [0.022, -0.01]], 16).rotateY(x > 0 ? 0 : Math.PI), [x * 0.125, rear, z]);
  arm.add(black, rod([-0.08, 0.4, 0.2], [0.08, 0.4, 0.2], 0.026));
  for (const [y0, y1] of [[0.41, rear + 0.088], [0.335, rear - 0.088]] as const) arm.add(steel, rod([0.086, y0, 0.06], [0.086, y1, z], 0.0075, 0.0075, 6));
  arm.add(steel, turned([[0.05, -0.003], [0.092, -0.003], [0.092, 0.003], [0.05, 0.003]], 40), [0.086, rear, z]).add(black, sheet((u, v) => { const a = -1.25 + u * 1.15, x = v * 2 - 1; return [x * 0.07, rear + Math.cos(a) * (rear + 0.022 - 0.03 * x * x), z + Math.sin(a) * (rear + 0.022 - 0.03 * x * x)]; }, 14, 8)).add(black, box(0.03, 0.06, 0.09, 0.01), [-0.088, rear + 0.11, z - 0.05]);

  // Fork: gold outer tubes above, bright legs below, with the front brake and mudguard
  for (const x of SIDES) {
    low.add(steel, rod(leg(x * 0.095, 0.33), leg(x * 0.095, 0.66), 0.0205)).add(black, rod(leg(x * 0.095, 0.27), leg(x * 0.095, 0.39), 0.027, 0.024)).add(black, rod(leg(x * 0.09, 0.36), leg(x * 0.06, 0.62), 0.008, 0.006));
    high.add(gold, rod(leg(x * 0.095, 0.5), leg(x * 0.095, 0.955), 0.0265, 0.0265, 18)).add(black, rod(leg(x * 0.095, 0.485), leg(x * 0.095, 0.51), 0.029, 0.029, 18));
  }
  low.add(black, rod([-0.11, front, axle], [0.11, front, axle], 0.012)).add(black, box(0.034, 0.1, 0.055, 0.012), [-0.077, front + 0.09, axle + 0.095], [0.5, 0, 0]);
  const guard = (u: number, v: number, r: number): P => { const a = -0.42 + u * 1.55, x = (v - 0.5) * 2, drop = 0.03 * x * x; return [x * (0.066 - 0.012 * Math.abs(u - 0.5)), front + Math.cos(a) * (r - drop), axle + Math.sin(a) * (r - drop)]; };
  low.add(grey, sheet((u, v) => guard(u, 1 - v, front + 0.026), 24, 8)).add(matt, sheet((u, v) => guard(u, v, front + 0.023), 24, 8));
  for (const y of [0.77, 0.935]) high.add(black, box(0.25, 0.028, 0.075, 0.012), [0, y, steer(y) + lead * 0.5], [size.rake, 0, 0]);
  high.add(black, loft([[0, 0, 0.094, 0.094, 0.094, 2], [0.035, 0, 0.09, 0.09, 0.09, 2], [0.085, 0, 0.066, 0.066, 0.066, 2], [0.105, 0, 0.03, 0.03, 0.03, 2]], 12, 30), [0, 0.85, steer(0.85) - 0.16]);
  const lamp = steer(0.85) - 0.163;
  high.add(cast, new T.TorusGeometry(0.091, 0.007, 10, 40), [0, 0.85, lamp]).add(make.make(0x565b5f, 0.12, 0.7), new T.SphereGeometry(0.2, 28, 8, 0, Math.PI * 2, 0, 0.45).translate(0, -0.18, 0).rotateX(-Math.PI / 2), [0, 0.85, lamp + 0.002]);
  // Lamp: four bright bars from a dark middle, over a ribbed reflector
  const glow = make.make(0xffffff, 0.3, 0, { emissive: 0xfff0d0, emissiveIntensity: 1.1 }), [c, d] = [0.85, lamp - 0.017];
  for (const [x, y] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) high.add(glow, rod([x * 0.02, c + y * 0.008, d - 0.002], [x * 0.072, c + y * 0.03, d + 0.013], 0.003, 0.005, 8)).add(cast, rod([x * 0.02, c + y * 0.002, d], [x * 0.078, c + y * 0.012, d + 0.013], 0.003, 0.003, 6));
  for (let i = -4; i <= 4; i++) high.add(alloy, box(0.0025, 0.036, 0.004, 0.001), [i * 0.011, c + 0.054 - Math.abs(i) * 0.002, d + 0.008], [0.3, 0, 0]);
  high.add(cast, box(0.032, 0.03, 0.012, 0.005), [0, c, d]).add(alloy, box(0.05, 0.03, 0.004, 0.002), [0, c - 0.045, d + 0.007], [-0.3, 0, 0]);
  for (const x of SIDES) high.add(silver, cover([[steer(0.85) - 0.115, 0.85, 0.014], [steer(0.85) - 0.03, 0.885, 0.012], [steer(0.85) - 0.045, 0.8, 0.012]], [[0, 0.09], [0, 0.097], [0.003, 0.099]], x)).add(matt, cover([[steer(0.85) - 0.088, 0.85, 0.009], [steer(0.85) - 0.045, 0.862, 0.009], [steer(0.85) - 0.052, 0.825, 0.009]], [[0, 0.092], [0, 0.0998]], x));
  for (const x of SIDES) high.add(matt, rod([x * 0.12, 0.775, steer(0.775) - 0.02], [x * 0.155, 0.777, steer(0.775) - 0.024], 0.006)).add(lens, new T.SphereGeometry(0.02, 12, 8).scale(1.9, 0.62, 0.7), [x * 0.18, 0.779, steer(0.775) - 0.026]);
  // Handlebars, grips, levers, mirrors and cables
  const [, gy, gz] = stance.grip, tip = size.bars / 2;
  high.add(alloy, pipe([[-tip, gy - 0.01, gz + 0.03], [-0.2, gy + 0.005, gz - 0.03], [-0.09, gy - 0.03, gz - 0.075], [0, gy - 0.035, gz - 0.08], [0.09, gy - 0.03, gz - 0.075], [0.2, gy + 0.005, gz - 0.03], [tip, gy - 0.01, gz + 0.03]], 0.011, 60));
  for (const x of SIDES) {
    high.add(rubber, rod([x * (tip - 0.13), gy - 0.003, gz], [x * (tip - 0.012), gy - 0.009, gz + 0.027], 0.0175)).add(alloy, rod([x * (tip - 0.012), gy - 0.009, gz + 0.027], [x * (tip + 0.012), gy - 0.0105, gz + 0.032], 0.019)).add(black, box(0.045, 0.036, 0.04, 0.01), [x * (tip - 0.155), gy - 0.002, gz - 0.012])
      .add(alloy, pipe([[x * (tip - 0.16), gy - 0.004, gz - 0.035], [x * (tip - 0.1), gy - 0.008, gz - 0.062], [x * (tip - 0.02), gy - 0.014, gz - 0.035]], 0.0052, 14, 8))
      // Mirrors on the bar ends
      .add(black, pipe([[x * (tip + 0.004), gy - 0.01, gz + 0.03], [x * (tip + 0.012), gy + 0.03, gz + 0.012], [x * (tip + 0.004), gy + 0.09, gz - 0.008]], 0.0065, 12, 8))
      .add(black, turned([[0, 0.02], [0.022, 0.018], [0.044, 0.008], [0.051, -0.006]], 30).rotateY(Math.PI / 2), [x * tip, gy + 0.138, gz - 0.01], [0, x * 0.12, 0]).add(steel, new T.CircleGeometry(0.047, 28), [x * tip, gy + 0.138, gz - 0.003], [0.05, -x * 0.18, 0])
      .add(matt, pipe([[x * (tip - 0.16), gy - 0.01, gz - 0.03], [x * 0.16, gy - 0.02, gz - 0.13], [x * 0.05, 0.93, steer(0.93) - 0.05], [x * 0.03, 0.82, steer(0.82) - 0.02]], 0.0045, 20, 6));
  }
  for (const x of SIDES) high.add(black, rod([x * 0.03, 0.935, steer(0.935)], [x * 0.022, 0.995, -0.52], 0.008));

  k.dial(1.015, -0.515).foot(0.31, 0.12);
  const cast5 = { count: 5, thick: 0.0085, pair: 0.19 };
  k.wheel("rear", { inch: 17, disc: 0.115, on: [-1], cast: cast5 }).wheel("front", { inch: 17, disc: 0.15, on: [-1], cast: cast5 });
  const coat = (p: Paint) => {
    paint.color.set(p.main); second.color.set(p.second); line.color.set(p.stripe); badge.color.set(p.ink); mark.color.set(p.ink);
    for (const o of [...shell.children] as T.Mesh[]) { o.geometry.dispose(); o.removeFromParent(); }
    const bench = new Bench(); tank(p).forEach((g, i) => bench.add([paint, line, second][i], g)); bench.into(shell);
  };
  return { ...k.done(), paint: coat };
};
