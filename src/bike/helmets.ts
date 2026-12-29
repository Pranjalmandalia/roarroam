import * as T from "three";
import { Bench, box, sheet, type Finishes, type P } from "./shapes";

/** Shape of a shell round the head, metres and radians; a helmet of our own design, no maker's. */
interface Shell {
  name: string;
  /** Half width, height above and below, and depth. */
  size: [wide: number, up: number, deep: number];
  /** How far the chin and the back stand out. */
  chin: number; tail: number;
  /** The opening: half its width as an angle, its lower and upper edge, and squareness. */
  port: { wide: number; low: number; high: number; square: number };
  visor: number; peak?: boolean; vents?: boolean; lines: "sides" | "middle" | "band";
}
export const HELMETS: Shell[] = [
  { name: "Full-face", size: [0.128, 0.137, 0.158], chin: 0.03, tail: 0.012, port: { wide: 1.4, low: -0.2, high: 0.44, square: 5 }, visor: 0x0c1420, vents: true, lines: "sides" },
  { name: "Retro", size: [0.127, 0.14, 0.15], chin: 0.02, tail: 0, port: { wide: 1.2, low: -0.3, high: 0.42, square: 3 }, visor: 0x2a1d10, lines: "middle" },
  { name: "Adventure", size: [0.128, 0.138, 0.158], chin: 0.055, tail: 0.008, port: { wide: 1.42, low: -0.24, high: 0.46, square: 4 }, visor: 0x101a1c, peak: true, vents: true, lines: "band" },
];
export const COLOURS = [["White", 0xe9e6dd], ["Black", 0x16181b], ["Red", 0x9c1b17], ["Teal", 0x0f5964], ["Orange", 0xd2570f], ["Yellow", 0xe0a80f]] as const;

const BOTTOM = -0.98, smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** One helmet, centred on the head and facing -z. */
export function helmet(kind: number, colour: number, make: Finishes): T.Group {
  const shell = HELMETS[kind], { port, size: [wide, up, deep] } = shell, ink = COLOURS[colour][1], bright = colour === 0 || colour === 5;
  const coat = make.make(ink, shell.lines === "middle" ? 0.16 : 0.24, 0.15), line = make.make(bright ? 0x1b1d20 : 0xe9dfc8, 0.3), dark = make.make(0x0c0d0e, 0.8), glass = make.make(shell.visor, 0.04, 0.65), grey = make.make(0x3a3d40, 0.45, 0.4);
  const bench = new Bench();
  /** A point of the shell: a is the angle round from straight ahead, e up from level, out how far above the surface. */
  const at = (a: number, e: number, out = 0): P => {
    const c = Math.cos(e), f = Math.max(0, Math.cos(a)), under = smooth(-0.05, -0.55, e) * (1 - smooth(-0.8, -1.3, e) * 0.5), tuck = 1 - 0.1 * smooth(-0.45, -1, e);
    const x = Math.sin(a) * c * wide * tuck * (1 - 0.1 * under * f * f), y = Math.sin(e) * up, z = -Math.cos(a) * c * deep * tuck;
    const back = shell.tail * Math.max(0, -Math.cos(a)) ** 3 * smooth(-0.2, 0.35, e) * smooth(1.1, 0.5, e), l = Math.hypot(x, y, z) || 1;
    return [x * (1 + out / l), y * (1 + out / l), (z - shell.chin * under * f ** 1.5 + back) * (1 + out / l)];
  };
  const mid = (port.low + port.high) / 2, open = (a: number, grow = 0) => { const k = Math.abs(a) / (port.wide + grow); return k >= 1 ? 0 : (1 - k ** port.square) ** (1 / 2.4) * ((port.high - port.low) / 2 + grow); };
  const turn = (u: number) => { const t = u * 2 - 1; return Math.PI * (0.55 * t + 0.45 * t * t * t); };           // closer together at the front
  bench.add(coat, sheet((u, v) => { const a = turn(u), e0 = mid + open(a); return at(a, e0 + (Math.PI / 2 - e0) * v); }, 72, 22))
    .add(coat, sheet((u, v) => { const a = turn(u), e1 = mid - open(a); return at(a, BOTTOM + (e1 - BOTTOM) * v); }, 72, 16));
  // Visor, its rubber edge and the pivots
  bench.add(glass, sheet((u, v) => { const a = (u * 2 - 1) * port.wide * 0.995, h = open(a, 0.02); return at(a, mid + (v * 2 - 1) * h, shell.peak ? -0.002 : 0.002); }, 44, 14));
  const ring = (f: (t: number) => P, r: number, n = 90) => new T.TubeGeometry(new T.CatmullRomCurve3(Array.from({ length: n }, (_, i) => new T.Vector3(...f((i / n) * Math.PI * 2))), true), n, r, 6, true);
  bench.add(dark, ring((t) => { const a = Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** (2 / port.square) * port.wide, h = open(a); return at(a, mid + Math.sign(Math.sin(t)) * h, 0.0012); }, 0.0032));
  bench.add(dark, ring((t) => at(t, BOTTOM, -0.001), 0.007, 60)).add(dark, sheet((u, v) => at((u * 2 - 1) * Math.PI, BOTTOM + v * 0.02, -0.004 - v * 0.05), 40, 2)).add(dark, new T.SphereGeometry(0.088, 18, 12).scale(1, 1.05, 1.1), [0, -0.025, 0.012]);
  for (const x of [-1, 1]) { const p = at(x * (port.wide + 0.13), mid, 0.002); bench.add(grey, new T.CylinderGeometry(0.017, 0.02, 0.007, 20), p, [0, 0, Math.PI / 2]); }

  // Colour lines. A stripe is a strip of the shell, lifted a hair.
  const strip = (a: (t: number) => number, e: (t: number) => number, half: (t: number) => number, m = line) => bench.add(m, sheet((u, v) => at(a(u), e(u) + (v * 2 - 1) * half(u), 0.0012), 30, 3));
  if (shell.lines === "sides") for (const x of [-1, 1]) {
    const a = (t: number) => x * (x > 0 ? 1.72 + t * 1.3 : 3.02 - t * 1.3), p = (t: number) => (x > 0 ? t : 1 - t);
    strip(a, (t) => 0.12 + p(t) * 0.34, (t) => 0.055 * Math.sin(Math.PI * Math.min(1, 0.1 + p(t) * 0.9)) + 0.004); strip(a, (t) => -0.08 + p(t) * 0.26, (t) => 0.022 * Math.sin(Math.PI * (0.1 + p(t) * 0.88)) + 0.002);
  }
  if (shell.lines === "band") for (const x of [-1, 1]) strip((t) => x * (x > 0 ? 1.7 + t * 1.44 : 3.14 - t * 1.44), () => -0.36, (t) => 0.05 + 0.03 * (x > 0 ? t : 1 - t));
  if (shell.lines === "middle") for (const [x, w] of [[0, 0.016], [-0.031, 0.004], [0.031, 0.004]] as const) bench.add(line, sheet((v, u) => {
    const t = port.high + 0.06 + u * (Math.PI - port.high - 0.36), dx = (x + (v * 2 - 1) * w) / wide, dy = Math.sin(t), dz = -Math.cos(t), l = Math.hypot(dx, dy, dz);
    return at(Math.atan2(dx, -dz), Math.asin(dy / l), 0.0012);
  }, 2, 40).toNonIndexed());

  // Air: slots in the chin and on top, and a small wing at the back
  const slot = (a: number, e: number, w: number, h: number, m = dark) => { const g = box(w, h, 0.012, 0.004), p = at(a, e, -0.001); g.rotateX(e * 0.9).rotateY(-a); bench.add(m, g, p); };
  if (shell.vents) { slot(0, -0.52, 0.05, 0.014); slot(-0.36, -0.5, 0.026, 0.011); slot(0.36, -0.5, 0.026, 0.011); if (!shell.peak) for (const x of [-1, 1]) slot(x * 0.42, 0.88, 0.026, 0.01); }
  else for (let i = -2; i <= 2; i++) slot(i * 0.12, -0.54, 0.006, 0.026);
  if (shell.peak) {
    const top = (u: number, v: number, d: number): P => { const x = (u * 2 - 1), w = 0.098 - 0.022 * v * v, r = 1 - Math.abs(x) ** 4 * 0.16; return [x * w, 0.098 + 0.034 * Math.sin(v * 1.9) - 0.026 * x * x - d, -0.085 - v * 0.17 * r]; };
    bench.add(coat, sheet((u, v) => top(u, 1 - v, 0), 18, 14).toNonIndexed()).add(dark, sheet((u, v) => top(u, v, 0.005), 18, 14));
    for (const x of [-1, 1]) bench.add(coat, sheet((u, v) => { const p = top(x > 0 ? 1 : 0, x > 0 ? 1 - u : u, 0); return [p[0], p[1] - v * 0.005, p[2]]; }, 10, 1)).add(line, sheet((u, v) => { const p = top(0.5 + x * (0.24 + 0.05 * u), 0.9 - v * 0.75, 0); return [p[0], p[1] + 0.0012, p[2]]; }, 2, 14));
  }
  return bench.into(new T.Group());
}
