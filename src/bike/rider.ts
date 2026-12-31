import * as T from "three";
import { Bench, box, loft, rod, type Cut, type Finishes, type P } from "./shapes";
import type { Spec } from "./specs";

export interface Limb { from: T.Vector3; upper: T.Object3D; lower: T.Object3D; end: T.Object3D; long: [number, number]; side: number }

/** Proportions against the plain figure: widths of shoulders, chest, waist and hips, thickness of limbs, and size of hands and feet. bust: how much further forward the chest comes, in metres. */
interface Body { name: string; shoulders: number; chest: number; waist: number; hips: number; limbs: number; hands: number; bust: number }
export const BODIES: Body[] = [
  { name: "Unisex", shoulders: 1, chest: 1, waist: 0.96, hips: 1, limbs: 1, hands: 1, bust: 0 },
  { name: "Female", shoulders: 0.9, chest: 0.94, waist: 0.78, hips: 1.08, limbs: 0.88, hands: 0.9, bust: 0.044 },
  { name: "Male", shoulders: 1.07, chest: 1.06, waist: 1.02, hips: 0.98, limbs: 1.07, hands: 1.04, bust: 0 },
];
/** Hair below the helmet. Like all gear, it goes with every body. */
export const HAIR = ["Tucked in", "Ponytail", "Braid", "Loose waves"] as const;
export const JACKETS = [["Charcoal", 0x24292e], ["Black", 0x101214], ["Stone", 0xb9b2a2], ["Olive", 0x474d31], ["Red", 0x8f1d1a], ["Orange", 0xc2571a], ["Blue", 0x1f4a7c], ["Teal", 0x15616a], ["Purple", 0x4d3269], ["Pink", 0xb5587a]] as const;
export const TROUSERS = [["Denim", 0x27344a], ["Black", 0x141619], ["Grey", 0x4c5054], ["Sand", 0x9a8a6a], ["Olive", 0x434a31], ["Brown", 0x4a3626]] as const;
/** Gloves and boots. */
export const LEATHERS = [["Dark brown", 0x1c1815], ["Black", 0x0f1011], ["Tan", 0x7d5230], ["Grey", 0x5b5f62], ["White", 0xcfcbc0], ["Red", 0x86211c]] as const;

/** What a rider wears, each by its place in the lists above. */
export interface Outfit { body: number; hair: number; jacket: number; trousers: number; leather: number }

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** A part drawn standing up: cuts are given from low to high, and forward is -z. */
const tall = (cuts: Cut[], along: number, round: number, ...more: [([number, number])?, number?, ([number, number])?]) => loft(cuts, along, round, ...more).rotateX(-Math.PI / 2);

/** The rider in full gear: armoured jacket, riding trousers, gloves and boots. The torso leans from the hip. Returns the limbs, and every part so it can be taken off again. */
export function clothe(spec: Spec, make: Finishes, to: { torso: T.Object3D; arms: T.Object3D; legs: T.Object3D }, wear: Outfit): { arms: Limb[]; legs: Limb[]; mane: T.Object3D; parts: T.Object3D[] } {
  const { shoulder: [wide, sy, sz], hip: [hx, hy, hz] } = spec.stance, body = BODIES[wear.body], sx = wide * body.shoulders;
  const dye = JACKETS[wear.jacket][1], light = new T.Color(dye).getHSL({ h: 0, s: 0, l: 0 }).l;
  const coat = make.make(dye, 0.8), pad = make.make(0x15181b, 0.6), trim = make.make(light < 0.09 ? 0x3a4046 : new T.Color(dye).multiplyScalar(0.45).getHex(), 0.7), stripe = make.make(0xd6d2c4, 0.45), metal = make.make(0x8d9194, 0.3, 0.8), steel = make.make(0x2f3539, 0.5);
  const cloth = make.make(TROUSERS[wear.trousers][1], 0.95), hide = make.make(LEATHERS[wear.leather][1], 0.55, 0, {}, "hide"), sole = make.make(0x0d0d0d, 0.95), hair = make.make(0x1d120c, 0.45), shine = make.make(0x3a2316, 0.4);
  const trunk = new Bench(), tilt = -Math.atan2(hz - sz, sy - hy), { shoulders: S, chest: C, waist: W, hips: H, bust: B } = body;
  // From the hip up: each cut is [height, middle forward, half width, front, back, squareness]
  const seat: Cut[] = [[-0.13, 0.01, 0.1 * H, 0.07, 0.09, 2.15], [-0.08, 0, 0.16 * H, 0.102, 0.128, 2.2], [0, 0, 0.162 * H, 0.106, 0.122, 2.2], [0.035, 0, 0.14 * W, 0.085, 0.09, 2.15]];
  const jacket: Cut[] = [[-0.045, 0, 0.176 * H, 0.13, 0.138, 2.3], [0.02, 0, 0.172 * (H + W) / 2, 0.13, 0.125, 2.3], [0.1, 0.004, 0.158 * W, 0.11 * W, 0.108, 2.2], [0.2, 0.01, 0.17 * (W + C) / 2, 0.115 + B * 0.15, 0.115, 2.2], [0.34, 0.012, 0.196 * C, 0.124 + B, 0.124, 2.25],
    [0.45, 0.008, 0.21 * S, 0.11 + B * 0.4, 0.117, 2.3], [0.51, 0.008, 0.198 * S, 0.094, 0.106, 2.2], [0.55, 0.014, 0.138 * S, 0.076, 0.088, 2.1], [0.575, 0.02, 0.076, 0.066, 0.07, 2]];
  const collar: Cut[] = [[0.565, 0.018, 0.078, 0.068, 0.074, 2], [0.6, 0.026, 0.074, 0.066, 0.07, 2], [0.625, 0.032, 0.071, 0.062, 0.066, 2]];
  const place = (g: T.BufferGeometry) => g.rotateX(tilt).translate(0, hy, hz), band = (m: T.Material, from: number, till: number, out: number) => trunk.add(m, place(tall(jacket, 3, 36, [0, 1], out, [from, till])));
  trunk.add(cloth, place(tall(seat, 10, 28))).add(coat, place(tall(jacket, 36, 36))).add(trim, place(tall(collar, 8, 24))).add(pad, place(new T.CylinderGeometry(0.058, 0.064, 0.1, 18).translate(0, 0.62, -0.03)));
  // A hem, a bright band round the chest, the back protector with its ribs, side panels and a zip.
  band(trim, 0, 0.055, 0.003); band(stripe, 0.52, 0.55, 0.0025);
  trunk.add(pad, place(tall(jacket, 18, 18, [0.64, 0.86], 0.006, [0.22, 0.72])));
  for (let i = 0; i < 4; i++) trunk.add(trim, place(tall(jacket, 2, 14, [0.67, 0.83], 0.01, [0.29 + i * 0.1, 0.33 + i * 0.1])));
  for (const a of [0.97, 0.47]) trunk.add(trim, place(tall(jacket, 20, 5, [a, a + 0.06], 0.002, [0.08, 0.6])));
  trunk.add(metal, place(tall(jacket, 30, 2, [0.247, 0.253], 0.003, [0.03, 0.97])));
  for (const x of [-1, 1]) {
    const at = x > 0 ? 0.15 : 0.31;
    trunk.add(trim, place(tall(jacket, 3, 5, [at, at + 0.04], 0.003, [0.3, 0.32])))                                                      // pocket
      .add(coat, new T.SphereGeometry(0.075 * body.limbs, 20, 14), [x * (sx - 0.012), sy - 0.006, sz])
      .add(coat, place(new T.SphereGeometry(0.1, 24, 16).scale(1, 0.86, 0.98).rotateZ(-x * 0.35).translate(x * (sx - 0.075), 0.462, 0)))
      .add(pad, new T.SphereGeometry(0.0775 * body.limbs, 18, 10, 0, Math.PI * 2, 0, 1.05).scale(1, 0.95, 1.06), [x * (sx - 0.004), sy - 0.001, sz], [tilt * 0.5, 0, -x * 0.55]);
  }
  // Hair comes out under the helmet and lies on the back. It hangs from the nape, so the wind can lift it.
  const locks = new Bench(), mane = new T.Group(), nape = new T.Vector3(0, 0.64, 0.05).applyAxisAngle(new T.Vector3(1, 0, 0), tilt).add(new T.Vector3(0, hy, hz));
  const hang = (g: T.BufferGeometry) => place(g).translate(-nape.x, -nape.y, -nape.z);
  if (wear.hair === 1) locks.add(hair, hang(tall([[0.27, -0.128, 0.004, 0.003, 0.003, 2], [0.32, -0.134, 0.021, 0.01, 0.01, 2], [0.41, -0.135, 0.035, 0.016, 0.016, 2], [0.5, -0.122, 0.034, 0.018, 0.018, 2], [0.57, -0.094, 0.024, 0.017, 0.017, 2], [0.63, -0.062, 0.02, 0.016, 0.016, 2], [0.7, -0.04, 0.018, 0.015, 0.015, 2]], 34, 16))).add(trim, hang(new T.TorusGeometry(0.021, 0.006, 8, 18).rotateX(1).translate(0, 0.6, 0.079)));
  if (wear.hair === 2) {
    const path = new T.CatmullRomCurve3([[0.7, 0.04], [0.62, 0.068], [0.55, 0.106], [0.47, 0.13], [0.36, 0.136], [0.25, 0.13]].map(([y, z]) => new T.Vector3(0, y, z)));
    for (let i = 0; i < 26; i++) { const t = i / 25, k = i % 2 ? 1 : -1, r = 0.0215 - t * 0.0085, q = path.getPointAt(t); locks.add(hair, hang(new T.SphereGeometry(r, 12, 8).scale(0.78, 1.3, 0.72).rotateZ(k * 0.62).translate(k * r * 0.36, q.y, q.z))); }
    locks.add(trim, hang(new T.CylinderGeometry(0.013, 0.013, 0.016, 12).translate(0, 0.25, 0.13))).add(hair, hang(new T.ConeGeometry(0.014, 0.05, 10).rotateX(Math.PI).translate(0, 0.22, 0.129)));
  }
  if (wear.hair === 3) {
    // Overlapping locks, each a tapering tube that keeps clear of the body. Neighbours wave nearly in step, so they read as one head of hair.
    const lock = (from: P, to_: P, r: number, turn: number, front: number) => {
      const line = Array.from({ length: 15 }, (_, i) => {
        const t = i / 14, y = mix(from[1], to_[1], t), wave = turn + t * 13, swing = 0.016 * Math.min(1, t * 2.2);
        const x = mix(from[0], to_[0], Math.min(1, t * 1.7) ** 0.8) + Math.sin(wave) * swing, deep = (front < 0 ? 0.124 + B : 0.13) * Math.sqrt(Math.max(0.1, 1 - (x / 0.21) ** 2)) + from[2];
        return new T.Vector3(x, y, front * mix(0.045, deep, Math.min(1, t * 2.6)) + Math.cos(wave) * swing * 0.45 * front);
      });
      const path = new T.CatmullRomCurve3(line), g = new T.TubeGeometry(path, 36, r, 7), at = g.attributes.position, v = new T.Vector3();
      for (let i = 0; i <= 36; i++) { const t = i / 36, c = path.getPointAt(t), k = Math.min(1, 0.6 + t * 1.6) * Math.sqrt(1 - t * 0.985); for (let q = 0; q < 8; q++) { v.fromBufferAttribute(at, i * 8 + q).sub(c).multiplyScalar(k).add(c); at.setXYZ(i * 8 + q, v.x, v.y, v.z); } }
      return g;
    };
    for (let i = 0; i < 26; i++) { const a = (i % 13) / 6 - 1, top = i > 12, odd = Math.sin(i * 7.3); locks.add(i % 3 === 1 ? shine : hair, hang(lock([a * 0.07, 0.68, top ? 0.026 : 0.012], [a * 0.15, 0.2 + a * a * 0.07 + odd * 0.02 + (top ? 0.05 : 0), 0], 0.0175, a * 1.1 + (top ? 0.9 : 0), 1))); }
    // Two locks fall forward over each shoulder.
    for (const x of [-1, 1]) for (const i of [0, 1]) trunk.add(i ? shine : hair, place(lock([x * 0.078, 0.655, 0.008 + i * 0.006], [x * (0.098 + i * 0.026), 0.31 + i * 0.045, 0], 0.0145, x + i * 0.7, -1)));
  }
  locks.into(mane); mane.position.copy(nape);
  const parts: T.Object3D[] = [trunk.into(new T.Group()), mane];
  to.torso.add(...parts);

  /** A sleeve or trouser leg, a to b along +y, from its radius at even steps. Its joint bends towards +z, where the guard sits. */
  const piece = (l: number, radii: number[], m: T.Material, more?: (b: Bench, h: number, r: number[]) => void) => {
    const b = new Bench(), g = new T.Group(), h = l / 2, r = radii.map((x) => x * body.limbs), n = r.length - 1;
    const line = new T.SplineCurve([new T.Vector2(r[0] * 0.7, -h - r[0] * 0.5), ...r.map((x, i) => new T.Vector2(x, -h + (l * i) / n)), new T.Vector2(r[n] * 0.7, h + r[n] * 0.5)]).getPoints(16);
    b.add(m, new T.LatheGeometry([new T.Vector2(0, -h - r[0] * 0.8), ...line, new T.Vector2(0, h + r[n] * 0.8)], 20));
    more?.(b, h, r);
    b.into(g); to[m === coat ? "arms" : "legs"].add(g); parts.push(g);
    return g;
  };
  /** A shaped cup over an elbow or a knee. */
  const guard = (b: Bench, y: number, r: number, long: number) => b.add(pad, new T.SphereGeometry(r, 16, 12, 0, Math.PI).scale(0.86, long, 0.62), [0, y, r * 0.55]).add(steel, new T.SphereGeometry(r * 0.62, 12, 8, 0, Math.PI).scale(0.8, long, 0.6), [0, y, r * 0.86]);
  const arms: Limb[] = [], legs: Limb[] = [];
  for (const x of [-1, 1]) {
    const glove = new Bench(), boot = new Bench(), g = (p: P): P => [x * p[0], p[1], p[2]];
    glove.add(hide, box(0.085, 0.034, 0.075, 0.015), g([0.005, 0.02, 0.008]), [0.35, 0, 0]).add(pad, box(0.07, 0.014, 0.026, 0.006), g([0.005, 0.041, -0.008]), [0.3, 0, 0]).add(pad, box(0.05, 0.008, 0.03, 0.003), g([0.005, 0.039, 0.03]), [0.4, 0, 0]);
    for (let i = 0; i < 4; i++) glove.add(hide, rod(g([-0.028 + i * 0.022, 0.026, -0.024]), g([-0.028 + i * 0.022, -0.012, -0.03]), 0.0105, 0.0095, 8)).add(hide, rod(g([-0.028 + i * 0.022, -0.012, -0.03]), g([-0.028 + i * 0.022, -0.026, -0.004]), 0.0095, 0.008, 8));
    glove.add(hide, rod(g([-0.036, 0.012, 0.018]), g([-0.05, -0.016, -0.012]), 0.012, 0.009, 8)).add(hide, rod([0, 0.026, 0.03], [0, 0.036, 0.085], 0.034, 0.044, 16)).add(pad, rod([0, 0.0285, 0.043], [0, 0.031, 0.056], 0.0375, 0.0395, 16));
    boot.add(hide, loft([[-0.185, -0.066, 0.03, 0.02, 0.018, 2.4], [-0.15, -0.058, 0.044, 0.032, 0.026, 2.6], [-0.07, -0.045, 0.047, 0.052, 0.038, 2.6], [0.0, -0.03, 0.044, 0.075, 0.053, 2.6], [0.06, -0.035, 0.041, 0.07, 0.048, 2.5], [0.08, -0.045, 0.028, 0.045, 0.034, 2.2]], 18, 20)).add(hide, rod([0, -0.03, 0.012], [0, 0.11, 0.006], 0.05, 0.061, 20)).add(pad, rod([0, 0.1, 0.0065], [0, 0.118, 0.0055], 0.0635, 0.0645, 20))
      .add(sole, box(0.092, 0.018, 0.265, 0.008), [0, -0.088, -0.052]).add(sole, box(0.09, 0.026, 0.07, 0.006), [0, -0.09, 0.045]).add(pad, loft([[-0.188, -0.064, 0.031, 0.021, 0.018, 2.4], [-0.15, -0.057, 0.0455, 0.0335, 0.026, 2.6], [-0.11, -0.051, 0.047, 0.042, 0.03, 2.6]], 8, 18));
    for (const y of [0.012, 0.062]) boot.add(pad, new T.TorusGeometry(0.0545 + y * 0.09, 0.0045, 6, 22).rotateX(Math.PI / 2 - 0.05), [0, y, 0.009]).add(metal, box(0.006, 0.02, 0.022, 0.002), [x * (0.058 + y * 0.09), y, 0.004]);
    const hand = glove.into(new T.Group()), foot = boot.into(new T.Group());
    hand.scale.setScalar(body.hands); foot.scale.setScalar(body.hands);
    to.arms.add(hand); to.legs.add(foot); parts.push(hand, foot);
    arms.push({ side: x, from: new T.Vector3(x * sx, sy, sz), long: [0.31, 0.29], end: hand,
      upper: piece(0.31, [0.067, 0.064, 0.057, 0.052, 0.05], coat, (b, h, r) => { b.add(coat, new T.SphereGeometry(r[4] * 1.03, 18, 12), [0, h, 0]).add(stripe, new T.CylinderGeometry(r[2] * 1.05, r[2] * 1.05, 0.026, 20, 1, true), [0, 0, 0]); guard(b, h, r[4] * 1.02, 1.25); }),
      lower: piece(0.29, [0.051, 0.054, 0.05, 0.043, 0.037], coat, (b, h, r) => b.add(trim, new T.CylinderGeometry(r[4] * 1.1, r[4] * 1.16, 0.03, 18, 1, true), [0, h - 0.045, 0])) });
    legs.push({ side: x, from: new T.Vector3(x * hx, hy, hz), long: [0.42, 0.42], end: foot,
      upper: piece(0.42, [0.097, 0.095, 0.086, 0.074, 0.066], cloth, (b, h, r) => { b.add(cloth, new T.SphereGeometry(r[4] * 1.02, 18, 12), [0, h, 0]); guard(b, h, r[4] * 1.03, 1.3); }),
      lower: piece(0.42, [0.065, 0.071, 0.069, 0.06, 0.054], cloth) });
  }
  return { arms, legs, mane, parts };
}
