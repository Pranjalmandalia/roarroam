import * as T from "three";
import { Bench, box, cover, lettering, loft, mirror, pipe, rod, round, sheet, slab, tread, turned, type Corner, type Cut, type Finishes, type P } from "./shapes";
import { Livery, type Draw } from "./livery";
import type { Paint } from "./looks";
import type { Spec } from "./specs";

/** Where the parts of a bike go: on the springs, turning with the bars, sliding up the fork, and on the rear arm. */
export interface Mounts { body: T.Object3D; bars: T.Object3D; slider: T.Object3D; arm: T.Object3D }
/** What the moving model needs back from a drawing. */
export interface Built { wheels: T.Group[]; needle: T.Mesh; stand: T.Object3D; paint: (p: Paint) => void }
export type Build = (spec: Spec, make: Finishes, to: Mounts) => Built;

export type Spot = [z: number, y: number];
export const SIDES = [-1, 1] as const;
export const each = (f: (x: -1 | 1) => void) => SIDES.forEach(f);
/** Cuts from outlines read off a side view: where, top edge, bottom edge, half width, squareness. */
export const hull = (line: [z: number, top: number, bottom: number, half: number, square?: number][], widest = 0.45): Cut[] =>
  [...line].sort((a, b) => a[0] - b[0]).map(([z, top, bottom, half, square = 2.6]) => { const y = bottom + (top - bottom) * widest; return [z, y, half, top - y, y - bottom, square]; });

export interface WheelLook {
  /** Rim size in inches, and the brake disc's radius and sides (-1 left, 1 right). */
  inch: number; disc: number; on: (-1 | 1)[];
  /** Spokes in a cast wheel, their half thickness, and the angle that splits each into a pair. Leave out for wire spokes. */
  cast?: { count: number; thick: number; pair?: number };
}

/** The parts that motorcycles share, sized by the spec. Each bike picks from these and adds what only it has. */
export class Kit {
  readonly body = new Bench(); readonly arm = new Bench(); readonly low = new Bench(); readonly high = new Bench();
  readonly axle: number; readonly rear: number; readonly fr: number; readonly rr: number;
  private readonly tan: number;
  private own?: Livery;
  readonly main; readonly second; readonly stripe; readonly rim; readonly frame; readonly hide; readonly cases; readonly shine;
  readonly black; readonly matt; readonly rubber; readonly tyre; readonly alloy; readonly steel; readonly gold; readonly cast; readonly silver; readonly grey; readonly lens; readonly red; readonly glow; readonly glass; readonly mirrorGlass;
  private needle!: T.Mesh;
  private stand!: T.Object3D;
  private readonly wheels: T.Group[] = [];

  constructor(readonly spec: Spec, readonly make: Finishes, readonly to: Mounts) {
    const { size, tyres } = spec, m = (c: number, r: number, metal = 0, more = {}) => make.make(c, r, metal, more);
    this.axle = size.rear - size.base; this.rear = size.rear; this.tan = Math.tan(size.rake); this.fr = tyres.front[0]; this.rr = tyres.rear[0];
    this.main = m(0xffffff, 0.24, 0.25); this.second = m(0xffffff, 0.3, 0.25); this.stripe = m(0xffffff, 0.35, 0.2);      // these take the colours of the chosen paint
    this.rim = m(0x17181a, 0.4, 0.4); this.frame = m(0x17181a, 0.45, 0.3); this.hide = m(0x1c1c1e, 0.72); this.cases = m(0x2c2c2d, 0.5, 0.3); this.shine = m(0xc9ccd0, 0.16, 1);
    this.black = m(0x17181a, 0.5, 0.3); this.matt = m(0x101112, 0.85); this.rubber = m(0x121212, 0.92); this.tyre = m(0xffffff, 0.9, 0, { map: tread() });
    this.alloy = m(0x9a9da0, 0.38, 0.85); this.steel = m(0xc9ccd0, 0.16, 1); this.gold = m(0xc08a24, 0.3, 0.9); this.cast = m(0x39393a, 0.55, 0.2); this.silver = m(0x8f8c86, 0.5, 0.6); this.grey = m(0x5d5e5f, 0.42, 0.35);
    this.lens = m(0xd07018, 0.2, 0.1, { emissive: 0x2a1204 }); this.red = m(0xa00a0c, 0.12, 0.1, { emissive: 0x5a0304 }); this.glow = m(0xffffff, 0.3, 0, { emissive: 0xfff0d0, emissiveIntensity: 1.1 });
    this.glass = m(0xb8c4ca, 0.05, 0, { transparent: true, opacity: 0.28, side: T.DoubleSide, depthWrite: false }); this.mirrorGlass = m(0xa8b4bc, 0.08, 1);
  }

  /** The painted picture, made only for bikes that carry one. */
  get livery() { return (this.own ??= new Livery(this.make)); }

  /** The steering line, and a point on a fork leg at a height. */
  steer = (y: number) => this.axle - this.spec.size.trail + y * this.tan;
  leg = (x: number, y: number): P => [x, y, this.axle + (y - this.fr) * this.tan];

  /** A part and its mirror image. */
  both(b: Bench, m: T.Material, g: T.BufferGeometry) { const other = mirror(g); b.add(m, g).add(m, other); return this; }
  /** A flat panel on each side, from its outline seen from the side; bend moves it in or out along its length. */
  panel(m: T.Material, line: Spot[], x: number, thick: number, bend?: (z: number, y: number) => number, b = this.body) { return this.both(b, m, slab(line, x, x + thick, Math.min(0.006, thick * 0.3), bend)); }
  /** The same, carrying the painted scheme. */
  skinned(line: Spot[], x: number, thick: number, bend?: (z: number, y: number) => number, b = this.body) { const g = slab(line, x, x + thick, Math.min(0.006, thick * 0.3), bend); b.add(this.livery.skin, this.livery.wrap(g)); b.add(this.livery.skin, this.livery.wrap(mirror(g))); return this; }
  /** A smooth painted body. */
  shell(cuts: Cut[], along = 32, round = 32, b = this.body) { b.add(this.livery.skin, this.livery.wrap(loft(cuts, along, round))); return this; }
  tubes(m: T.Material, r: number, ...lines: P[][]) { for (const line of lines) this.both(this.body, m, pipe(line, r)); return this; }

  /** A case cover with its ring of bolts. */
  lid(x: -1 | 1, corners: Corner[], from: number, high: number, bolts: number, m: T.Material = this.cases, b = this.body) {
    b.add(m, cover(corners, [[-0.004, from - 0.04], [-0.004, from + 0.006], [0.016, from + 0.008], [0.022, from + high * 0.7], [0.032, from + high * 0.93], [0.048, from + high]], x));
    for (const [z, y] of round(corners, bolts, 0.006)) b.add(this.steel, turned([[0, 0.007], [0.0058, 0.007], [0.0062, 0]], 6).rotateY(x > 0 ? 0 : Math.PI), [x * (from + 0.007), y, z]);
    return this;
  }
  /** A round cap lying on a side. */
  cap(m: T.Material, x: number, y: number, z: number, r: number, high = 0.014, b = this.body) { b.add(m, turned([[0, high], [r * 0.86, high], [r, high * 0.5], [r, -0.02]], 32).rotateY(x > 0 ? 0 : Math.PI), [x, y, z]); return this; }
  /** A finned barrel leaning forward from its foot: width, depth, height, and how many of its top fins have bright edges. */
  barrel(foot: P, lean: number, [w, d, h]: P, fins: number, bright: number, m: T.Material = this.cases, soft = 0.03) {
    const at = (up: number): P => [foot[0], foot[1] + up * Math.cos(lean), foot[2] - up * Math.sin(lean)], turn: P = [-lean, 0, 0];
    this.body.add(m, box(w * 0.82, h, d * 0.82, soft), at(h / 2), turn);
    for (let i = 0; i < fins; i++) { const up = ((i + 0.5) / fins) * h, lit = i >= fins - bright; this.body.add(m, box(w, 0.0055, d, 0.0025), at(up), turn); if (lit) this.body.add(this.steel, box(w * 1.012, 0.003, d * 1.012, 0.0014), at(up), turn); }
    return at;
  }
  /** A coil spring round a damper. */
  shock(b: Bench, from: P, to: P, r: number, spring: T.Material, top: T.Material = this.black) {
    const a = new T.Vector3(...from), d = new T.Vector3(...to).sub(a), n = d.clone().normalize(), u = new T.Vector3(1, 0, 0), v = n.clone().cross(u), at = (t: number) => a.clone().addScaledVector(d, t);
    b.add(this.steel, rod(from, to, r * 0.32)).add(top, rod(from, at(0.24).toArray() as P, r * 0.82, r * 0.82, 16)).add(this.black, rod(at(0.86).toArray() as P, to, r * 0.7, r * 0.6, 16));
    b.add(spring, pipe(Array.from({ length: 56 }, (_, i): P => { const t = i / 55, w = t * Math.PI * 14; return at(0.2 + t * 0.66).addScaledVector(u, Math.cos(w) * r).addScaledVector(v, Math.sin(w) * r).toArray() as P; }), r * 0.17, 170, 6));
    return this;
  }
  radiator(y: number, z: number, w: number, h: number, tilt = -0.24) {
    this.body.add(this.matt, box(w, h, 0.034, 0.008), [0, y, z], [tilt, 0, 0]);
    for (let i = 0, n = Math.round(h / 0.02); i < n; i++) { const d = (i / n - 0.47) * h * 0.94; this.body.add(this.black, box(w * 0.86, 0.004, 0.006, 0.001), [0, y + d * Math.cos(tilt) + 0.004, z - 0.018 + d * Math.sin(tilt)]); }
    return this;
  }
  /** Footpegs with the brake and gear levers, and pegs for a passenger. */
  pegs(back?: Spot) {
    const [, y, z] = this.spec.stance.peg, h = y - 0.095;
    each((x) => { this.body.add(this.black, rod([x * 0.1, h + 0.03, z + 0.04], [x * 0.14, h, z - 0.02], 0.013)).add(this.silver, rod([x * 0.12, h, z - 0.03], [x * 0.235, h, z - 0.03], 0.01)).add(this.rubber, box(0.08, 0.018, 0.034, 0.005), [x * 0.205, h + 0.002, z - 0.03]).add(this.silver, pipe([[x * 0.135, h + 0.01, z], [x * 0.15, h - 0.01, z - 0.09], [x * 0.152, h + 0.005, z - 0.17]], 0.0075, 12, 8)).add(this.rubber, rod([x * 0.145, h + 0.007, z - 0.17], [x * 0.19, h + 0.007, z - 0.17], 0.0095));
      if (back) this.body.add(this.silver, rod([x * 0.11, back[1], back[0]], [x * 0.21, back[1], back[0]], 0.009)).add(this.rubber, rod([x * 0.15, back[1], back[0]], [x * 0.225, back[1], back[0]], 0.014)); });
    return this;
  }

  /** The rear arm from its pivot, with the chain on one side. */
  swing(pivot: Spot, r: number, m: T.Material = this.black, chain: -1 | 0 | 1 = -1, sprocket = 0.092) {
    const [z, y] = pivot, { arm, rr, rear } = this;
    each((x) => arm.add(m, pipe([[x * 0.078, y, z], [x * 0.108, y - 0.01, z + 0.2], [x * 0.112, rr + 0.008, rear + 0.035]], r, 16, 10)).add(this.alloy, turned([[0, 0.02], [0.018, 0.02], [0.022, 0.012], [0.022, -0.01]], 16).rotateY(x > 0 ? 0 : Math.PI), [x * 0.127, rr, rear]));
    arm.add(m, rod([-0.09, y, z + 0.05], [0.09, y, z + 0.05], r));
    if (!chain) return this;
    const x = chain * 0.086;
    for (const s of [1, -1]) arm.add(this.steel, rod([x, y + s * 0.036, z - 0.06], [x, rr + s * (sprocket - 0.004), rear], 0.0075, 0.0075, 6));
    arm.add(this.steel, turned([[sprocket - 0.042, -0.003], [sprocket, -0.003], [sprocket, 0.003], [sprocket - 0.042, 0.003]], 40), [x, rr, rear]).add(this.matt, rod([x, y + 0.062, z + 0.05], [x, rr + sprocket + 0.02, rear - 0.06], 0.012, 0.01));
    return this;
  }

  /** A mudguard round a wheel between two angles, 0 at the top and negative to the front. drop pulls its edges down. */
  guard(end: "front" | "rear", [from, to]: [number, number], lift: number, half: number, m: T.Material | "skin", drop = 0.03, b = end === "front" ? this.low : this.body, tail = 0) {
    const r = (end === "front" ? this.fr : this.rr) + lift, y0 = end === "front" ? this.fr : this.rr, z0 = end === "front" ? this.axle : this.rear;
    const f = (u: number, v: number, out: number): P => { const a = from + u * (to - from), x = (v - 0.5) * 2, d = r + out - drop * Math.abs(x) ** 2.6 + tail * Math.max(0, u - 0.7) ** 2; return [x * half * (1 - 0.25 * Math.max(0, Math.abs(u - 0.5) * 2 - 0.75) * 2), y0 + Math.cos(a) * d, z0 + Math.sin(a) * d]; };
    const outer = sheet((u, v) => f(u, 1 - v, 0.0035), 36, 12);
    if (m === "skin") b.add(this.livery.skin, this.livery.wrap(outer)); else b.add(m, outer);
    b.add(this.matt, sheet((u, v) => f(u, v, 0), 36, 12));
    return this;
  }

  /** Fork legs: thick outer tubes on top (usd) or below, joined by two clamps. */
  fork({ x = 0.095, top, join, usd, outer, inner = this.steel, clamps }: { x?: number; top: number; join: number; usd: boolean; outer: T.Material; inner?: T.Material; clamps: [number, number] }) {
    const { low, high, leg, fr } = this, foot = fr - 0.05;
    each((s) => {
      if (usd) { low.add(inner, rod(leg(s * x, foot + 0.05), leg(s * x, join + 0.12), 0.0205)).add(this.black, rod(leg(s * x, foot), leg(s * x, foot + 0.12), 0.028, 0.025)); high.add(outer, rod(leg(s * x, join), leg(s * x, top), 0.0275, 0.0275, 20)).add(this.black, rod(leg(s * x, join - 0.014), leg(s * x, join + 0.012), 0.03, 0.03, 20)); }
      else { low.add(outer, rod(leg(s * x, foot), leg(s * x, join), 0.029, 0.027, 20)).add(this.black, rod(leg(s * x, join - 0.004), leg(s * x, join + 0.02), 0.0285, 0.0285, 20)); high.add(inner, rod(leg(s * x, join - 0.12), leg(s * x, top), 0.0205, 0.0205, 20)); }
    });
    low.add(this.black, rod([-x - 0.02, fr, this.axle], [x + 0.02, fr, this.axle], 0.013));
    for (const y of clamps) { const z = (this.steer(y) + leg(0, y)[2]) / 2; high.add(this.black, box(x * 2 + 0.066, 0.03, 0.078, 0.012), [0, y, z], [this.spec.size.rake, 0, 0]); }
    this.body.add(this.black, rod([0, clamps[1] - 0.01, this.steer(clamps[1])], [0, clamps[0], this.steer(clamps[0])], 0.032));
    return this;
  }
  /** Brake calipers on the fork legs. */
  calipers(on: (-1 | 1)[], disc: number, m: T.Material = this.black) { for (const x of on) this.low.add(m, box(0.036, 0.1, 0.055, 0.012), [x * 0.082, this.fr + disc * 0.62, this.axle + disc * 0.7], [0.6, 0, 0]); return this; }

  /** Bars to the rider's hands with grips and levers, then mirrors on stems or on the bar ends. */
  bars({ rise, m = this.black, mirrors, guards, tall = 0.16 }: { rise: number; m?: T.Material; mirrors?: "round" | "end" | "wedge"; guards?: T.Material; tall?: number }) {
    const { high } = this, [, y, z] = this.spec.stance.grip, tip = this.spec.size.bars / 2, mid = y - rise, stem = this.steer(mid);
    high.add(m, pipe([[-tip, y - 0.01, z + 0.03], [-tip * 0.52, y + 0.004, z - 0.03], [-0.09, mid, stem - 0.005], [0, mid, stem - 0.01], [0.09, mid, stem - 0.005], [tip * 0.52, y + 0.004, z - 0.03], [tip, y - 0.01, z + 0.03]], 0.0115, 60)).add(this.black, box(0.09, 0.034, 0.05, 0.01), [0, mid, stem - 0.008]);
    for (const x of SIDES) {
      high.add(this.rubber, rod([x * (tip - 0.13), y - 0.003, z], [x * (tip - 0.012), y - 0.009, z + 0.027], 0.0175)).add(this.alloy, rod([x * (tip - 0.012), y - 0.009, z + 0.027], [x * (tip + 0.012), y - 0.0105, z + 0.032], 0.018)).add(this.black, box(0.05, 0.04, 0.045, 0.01), [x * (tip - 0.155), y - 0.002, z - 0.012])
        .add(this.alloy, pipe([[x * (tip - 0.16), y - 0.004, z - 0.035], [x * (tip - 0.1), y - 0.008, z - 0.062], [x * (tip - 0.02), y - 0.014, z - 0.035]], 0.0052, 14, 8))
        .add(this.matt, pipe([[x * (tip - 0.16), y - 0.01, z - 0.03], [x * 0.17, y - 0.03, z - 0.13], [x * 0.06, mid - 0.06, stem - 0.07], [x * 0.03, mid - 0.18, stem - 0.02]], 0.0045, 20, 6));
      if (guards) high.add(guards, sheet((u, v) => { const a = u * 1.9 - 0.25, h = (v - 0.5) * (0.1 - 0.035 * u); return [x * (tip + 0.012 - 0.03 * Math.max(0, a - 0.9) - u * u * 0.1), y + 0.005 + h, z + 0.03 - Math.sin(Math.min(1.57, a)) * 0.12 - 0.01 * Math.cos(v * 6)]; }, 14, 8)).add(guards, sheet((u, v) => { const a = u * 1.9 - 0.25, h = (0.5 - v) * (0.1 - 0.035 * u); return [x * (tip + 0.009 - 0.03 * Math.max(0, a - 0.9) - u * u * 0.1), y + 0.005 + h, z + 0.033 - Math.sin(Math.min(1.57, a)) * 0.12]; }, 14, 8));
      if (!mirrors) continue;
      const [mx, my, mz]: P = mirrors === "end" ? [x * tip, y + 0.13, z - 0.01] : [x * (tip - 0.06), y + tall, z - 0.0];
      high.add(this.black, pipe(mirrors === "end" ? [[x * (tip + 0.004), y - 0.01, z + 0.03], [x * (tip + 0.012), y + 0.03, z + 0.012], [mx, my - 0.045, mz]] : [[x * (tip - 0.16), y + 0.01, z - 0.015], [x * (tip - 0.155), y + tall * 0.5, z - 0.02], [mx, my - 0.02, mz - 0.012]], 0.0065, 14, 8));
      if (mirrors === "wedge") high.add(this.black, box(0.135, 0.078, 0.026, 0.024), [mx, my, mz], [0, x * 0.12, x * 0.12]).add(this.mirrorGlass, box(0.12, 0.064, 0.003, 0.0014), [mx, my, mz + 0.0135], [0, x * 0.12, x * 0.12]);
      else high.add(this.black, turned([[0, 0.02], [0.022, 0.018], [0.044, 0.008], [0.053, -0.006]], 30).rotateY(Math.PI / 2), [mx, my, mz], [0, x * 0.12, 0]).add(this.mirrorGlass, new T.CircleGeometry(0.049, 28), [mx, my, mz + 0.0075], [0.05, x * 0.12, 0]);
    }
    return this;
  }

  /** The rev counter: a round clock, or a flat screen. */
  dial(y: number, z: number, screen = false, tilt = -0.75, x = 0, on = this.to.bars) {
    const { make, spec: { engine } } = this, dial = new T.Group(), ink = [make.make(0xffffff, 0.6, 0, { emissive: 0x666666 }), make.make(0xff4422, 0.6, 0, { emissive: 0x551100 })], face = new Bench(), marks = engine.dial * 2, last = engine.up[1] / 500;
    dial.position.set(x, y, z); dial.rotation.x = tilt; on.add(dial);
    if (screen) face.add(this.black, box(0.17, 0.108, 0.024, 0.01), [0, 0, 0.004]).add(make.make(0x0b1118, 0.12, 0.2, { emissive: 0x05090e }), box(0.156, 0.094, 0.003, 0.0012), [0, 0, 0.0165]);
    else face.add(this.black, new T.CylinderGeometry(0.06, 0.056, 0.03, 32), [0, 0, 0.004], [Math.PI / 2, 0, 0]).add(this.black, new T.SphereGeometry(0.056, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1), [0, 0, -0.011], [-Math.PI / 2, 0, 0]).add(this.steel, new T.TorusGeometry(0.059, 0.0035, 8, 36), [0, 0, 0.0195]);
    const r = screen ? 0.038 : 0.047;
    for (let i = 0; i <= marks; i++) { const a = 2.2 - (i * 4.9) / marks, big = i % 2 === 0; face.add(ink[i > last ? 1 : 0], new T.BoxGeometry(big ? 0.0035 : 0.0018, big ? 0.012 : 0.007, 0.002), [Math.sin(-a) * r, Math.cos(a) * r, 0.021], [0, 0, a]); }
    face.into(dial);
    const hand = new T.BoxGeometry(0.004, r - 0.003, 0.002); hand.translate(0, r * 0.43, 0);
    this.needle = new T.Mesh(hand, new T.MeshBasicMaterial({ color: 0xff5a36 })); this.needle.position.z = 0.024; dial.add(this.needle);
    return this;
  }
  /** A round headlamp: rim, lens, and an inner ring of light. */
  lamp(y: number, z: number, r: number, bucket: T.Material, ring: T.Material, deep = 0.12, x = 0, b = this.high) {
    b.add(bucket, loft([[0, 0, r * 0.98, r * 0.98, r * 0.98, 2], [deep * 0.35, 0, r * 0.96, r * 0.96, r * 0.96, 2], [deep * 0.8, 0, r * 0.7, r * 0.7, r * 0.7, 2], [deep, 0, r * 0.3, r * 0.3, r * 0.3, 2]], 12, 30), [x, y, z]).add(ring, new T.TorusGeometry(r * 0.97, r * 0.08, 10, 40), [x, y, z])
      .add(this.reflector, new T.SphereGeometry(r * 2.1, 28, 8, 0, Math.PI * 2, 0, 0.47).translate(0, -r * 1.87, 0).rotateX(-Math.PI / 2), [x, y, z + 0.002]).add(this.glow, new T.TorusGeometry(r * 0.72, r * 0.035, 6, 40), [x, y, z - r * 0.155]).add(this.glow, box(r * 0.9, r * 0.1, 0.006, 0.002), [x, y, z - r * 0.24]).add(this.cast, box(r * 0.5, r * 0.34, 0.01, 0.004), [x, y - r * 0.3, z - r * 0.2]);
    return this;
  }
  private get reflector() { return (this.mirrored ??= this.make.make(0x565b5f, 0.12, 0.7)); }
  private mirrored?: T.MeshStandardMaterial;

  /** Indicators on short stalks. */
  blinkers(b: Bench, y: number, z: number, x: number, from = 0.08) { each((s) => b.add(this.matt, rod([s * from, y, z], [s * (x - 0.02), y, z], 0.006)).add(this.lens, new T.SphereGeometry(0.019, 14, 8).scale(1.7, 0.75, 0.8), [s * x, y, z])); return this; }
  /** The number plate with its lamp, on an arm from a point under the tail. */
  plate(from: P, at: Spot, tilt = -0.42, b = this.body) {
    const [z, y] = at;
    b.add(this.matt, pipe([from, [0, (from[1] + y + 0.08) / 2 + 0.02, (from[2] + z) / 2], [0, y + 0.075, z - 0.02]], 0.016, 16)).add(this.matt, box(0.2, 0.116, 0.007, 0.003), [0, y, z], [tilt, 0, 0]).add(this.make.make(0xffffff, 0.6, 0, { map: lettering("RR 01 ROAM", "#111", "#f4f4ee", 256, 118) }), new T.PlaneGeometry(0.19, 0.105), [0, y + 0.0015, z + 0.0045], [tilt, 0, 0]);
    return this;
  }
  /** The filler cap on top of the tank. */
  filler(y: number, z: number, m: T.Material = this.steel, tilt = 0) { this.body.add(m, turned([[0, 0.012], [0.036, 0.012], [0.043, 0.004], [0.043, -0.02]], 32).rotateZ(Math.PI / 2), [0, y, z], [tilt, 0, 0]); return this; }
  /** A seat with stitched ribs between two shares of its length. */
  seat(cuts: Cut[], ribs = 0, [from, to]: [number, number] = [0.1, 0.9]) {
    this.body.add(this.hide, loft(cuts, 44, 32));
    for (let i = 0; i < ribs; i++) { const t = from + ((i + 0.2) * (to - from)) / ribs; this.body.add(this.hide, loft(cuts, 1, 14, [0.06, 0.44], 0.0025, [t, t + ((to - from) / ribs) * 0.62])); }
    return this;
  }
  /** A clear screen: from its foot to its top edge. */
  screen(foot: Spot, top: Spot, half: number, bow = 0.07, b = this.body) { b.add(this.glass, sheet((u, v) => { const x = (v - 0.5) * 2, w = half * (1 - 0.32 * u * u); return [x * w, foot[1] + (top[1] - foot[1]) * u - 0.02 * x * x * u, foot[0] + (top[0] - foot[0]) * u ** 1.25 + bow * x * x]; }, 14, 16)); return this; }

  wheel(end: "front" | "rear", { inch, disc, on, cast }: WheelLook) {
    const [radius, width] = this.spec.tyres[end], g = new T.Group(), b = new Bench(), rim = inch * 0.0127 + 0.004, side = (radius - rim) / 1.416, w = width * 0.36, hub = cast ? 0.05 : 0.034;
    g.position.set(0, radius, end === "front" ? this.axle : this.rear);
    b.add(this.tyre, turned(Array.from({ length: 19 }, (_, i): [number, number] => { const a = (i / 9 - 1) * 2; return [radius - side * (1 - Math.cos(a)), (width / 2) * Math.sin(a)]; }), 56));
    b.add(this.rim, turned([[rim + 0.004, w], [rim - 0.012, w], [rim - 0.022, w * 0.5], [rim - 0.026, 0], [rim - 0.022, -w * 0.5], [rim - 0.012, -w], [rim + 0.004, -w]], 48));
    b.add(this.black, turned([[0.02, 0.06], [hub - 0.008, 0.055], [hub, 0.03], [hub, -0.03], [hub - 0.008, -0.055], [0.02, -0.06]], 24));
    if (cast) {
      const { count, thick, pair = 0 } = cast;
      for (let i = 0; i < count; i++) for (const s of pair ? SIDES : [0]) { const a = (i / count) * Math.PI * 2, c = a + s * pair, h = a + s * pair * 1.6; b.add(this.rim, rod([0, Math.cos(h) * 0.045, Math.sin(h) * 0.045], [0, Math.cos(c) * (rim - 0.02), Math.sin(c) * (rim - 0.02)], thick * 1.25, thick, 8)); }
    } else for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2, x = i % 2 ? 0.045 : -0.045, c = a + (i % 4 < 2 ? 0.42 : -0.42); b.add(this.steel, rod([x, Math.cos(c) * 0.036, Math.sin(c) * 0.036], [x * 0.2, Math.cos(a) * (rim - 0.02), Math.sin(a) * (rim - 0.02)], 0.0019, 0.0019, 5)); }
    for (const s of on) {
      const x = s * 0.074;
      b.add(this.steel, turned([[disc - 0.036, 0.0025], [disc, 0.0025], [disc, -0.0025], [disc - 0.036, -0.0025], [disc - 0.036, 0.0025]], 48), [x, 0, 0]);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; b.add(this.black, rod([s * 0.06, Math.cos(a) * 0.036, Math.sin(a) * 0.036], [x, Math.cos(a + 0.3) * (disc - 0.03), Math.sin(a + 0.3) * (disc - 0.03)], 0.006, 0.006, 6)); }
      for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2, d = disc - 0.01 - (i % 3) * 0.008; b.add(this.matt, new T.CylinderGeometry(0.0028, 0.0028, 0.0062, 6).rotateZ(Math.PI / 2), [x, Math.cos(a) * d, Math.sin(a) * d]); }
    }
    (end === "front" ? this.to.slider : this.to.arm).add(b.into(g));
    this.wheels[end === "front" ? 1 : 0] = g;
    return this;
  }

  /** The side stand, shown when parked without a rider. */
  foot(y: number, z: number) {
    this.stand = new Bench().add(this.black, rod([-0.1, y, z], [-0.1 - y * 0.44, 0.035, z - 0.07], 0.011)).add(this.black, box(0.06, 0.008, 0.04, 0.003), [-0.105 - y * 0.44, 0.034, z - 0.072], [0, 0, -0.14]).into(new T.Group());
    this.to.body.add(this.stand);
    return this;
  }

  /** Put everything on the bike. draw paints the scheme; tint colours whatever else follows it. */
  done(draw?: Draw, tint?: (p: Paint) => void): Built {
    const { to } = this;
    this.body.into(to.body); this.arm.into(to.arm); this.low.into(to.slider); this.high.into(to.bars);
    return { wheels: this.wheels, needle: this.needle, stand: this.stand, paint: (p) => {
      this.main.color.set(p.main); this.second.color.set(p.second); this.stripe.color.set(p.stripe);
      if (p.rim !== undefined) this.rim.color.set(p.rim); else this.rim.color.set(0x17181a);
      this.hide.color.set(p.hide ?? 0x1c1c1e);
      tint?.(p); if (draw) this.livery.paint(p, draw);
    } };
  }
}
