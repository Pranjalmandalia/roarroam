import * as T from "three";
import { Bench, box, loft, rod, type Cut, type Finishes, type P } from "./shapes";
import type { Spec } from "./specs";

export interface Limb { from: T.Vector3; upper: T.Object3D; lower: T.Object3D; end: T.Object3D; long: [number, number]; side: number }

/** A part drawn standing up: cuts are given from low to high, and forward is -z. */
const tall = (cuts: Cut[], along: number, round: number, ...more: [([number, number])?, number?, ([number, number])?]) => loft(cuts, along, round, ...more).rotateX(-Math.PI / 2);

/** The rider's clothes: a padded jacket, jeans, gloves and boots. The torso leans from the hip. */
export function clothe(spec: Spec, make: Finishes, to: { torso: T.Object3D; arms: T.Object3D; legs: T.Object3D }): { arms: Limb[]; legs: Limb[] } {
  const { shoulder: [sx, sy, sz], hip: [hx, hy, hz] } = spec.stance;
  const coat = make.make(0x24292e, 0.85), pad = make.make(0x15181b, 0.6), stripe = make.make(0xc9bfa6, 0.7), jean = make.make(0x27344a, 1), hide = make.make(0x1c1815, 0.6), sole = make.make(0x0d0d0d, 0.95);
  const body = new Bench(), tilt = -Math.atan2(hz - sz, sy - hy);
  // From the hip up: each cut is [height, middle forward, half width, front, back, squareness]
  const trunk: Cut[] = [[-0.1, 0, 0.12, 0.09, 0.11, 2.4], [-0.05, 0, 0.165, 0.115, 0.135, 2.5], [0.05, 0, 0.158, 0.11, 0.115, 2.5], [0.2, 0.01, 0.168, 0.115, 0.115, 2.5], [0.34, 0.012, 0.196, 0.122, 0.122, 2.6], [0.45, 0.008, 0.21, 0.108, 0.115, 2.7], [0.51, 0.008, 0.19, 0.088, 0.1, 2.5], [0.55, 0.014, 0.112, 0.072, 0.082, 2.2], [0.575, 0.02, 0.078, 0.066, 0.07, 2], [0.615, 0.03, 0.074, 0.062, 0.066, 2]];
  const place = (g: T.BufferGeometry) => g.rotateX(tilt).translate(0, hy, hz);
  body.add(coat, place(tall(trunk, 32, 32))).add(pad, place(tall(trunk, 14, 18, [0.6, 0.9], 0.006, [0.38, 0.68]))).add(pad, place(tall(trunk, 3, 32, [0, 1], 0.004, [0.17, 0.215]))).add(stripe, place(tall(trunk, 3, 32, [0, 1], 0.0025, [0.49, 0.515])));
  for (const x of [-1, 1]) body.add(coat, new T.SphereGeometry(0.079, 20, 14), [x * (sx - 0.008), sy - 0.004, sz]);
  body.into(to.torso);

  /** A tapering piece of sleeve or leg, a to b along +y, with a guard over the far joint. */
  const piece = (l: number, r: [number, number, number], m: T.Material, on: T.Object3D, guard = 0, band = false) => {
    const b = new Bench(), g = new T.Group(), [r0, r1, r2] = r, h = l / 2;
    b.add(m, new T.LatheGeometry([[0, -h - r0 * 0.8], [r0 * 0.7, -h - r0 * 0.5], [r0, -h], [r1, 0], [r2, h], [r2 * 0.7, h + r2 * 0.5], [0, h + r2 * 0.8]].map(([x, y]) => new T.Vector2(x, y)), 18));
    if (guard) b.add(m, new T.SphereGeometry(guard, 18, 12), [0, h, 0]);
    if (band) b.add(stripe, new T.CylinderGeometry(r1 * 1.03, r1 * 1.035, 0.03, 18, 1, true), [0, 0, 0]);
    on.add(b.into(g));
    return g;
  };
  const arms: Limb[] = [], legs: Limb[] = [];
  for (const x of [-1, 1]) {
    const glove = new Bench(), boot = new Bench(), g = (p: P): P => [x * p[0], p[1], p[2]];
    glove.add(hide, box(0.085, 0.034, 0.075, 0.015), g([0.005, 0.02, 0.008]), [0.35, 0, 0]).add(pad, box(0.07, 0.012, 0.03, 0.005), g([0.005, 0.04, -0.004]), [0.3, 0, 0]);
    for (let i = 0; i < 4; i++) glove.add(hide, rod(g([-0.028 + i * 0.022, 0.026, -0.024]), g([-0.028 + i * 0.022, -0.012, -0.03]), 0.0105, 0.0095, 8)).add(hide, rod(g([-0.028 + i * 0.022, -0.012, -0.03]), g([-0.028 + i * 0.022, -0.026, -0.004]), 0.0095, 0.008, 8));
    glove.add(hide, rod(g([-0.036, 0.012, 0.018]), g([-0.05, -0.016, -0.012]), 0.012, 0.009, 8)).add(hide, rod([0, 0.026, 0.03], [0, 0.036, 0.085], 0.034, 0.042, 14));
    boot.add(hide, loft([[-0.185, -0.066, 0.03, 0.02, 0.018, 2.4], [-0.15, -0.058, 0.044, 0.032, 0.026, 2.6], [-0.07, -0.045, 0.047, 0.052, 0.038, 2.6], [0.0, -0.03, 0.044, 0.075, 0.053, 2.6], [0.06, -0.035, 0.041, 0.07, 0.048, 2.5], [0.08, -0.045, 0.028, 0.045, 0.034, 2.2]], 18, 20)).add(hide, rod([0, -0.03, 0.012], [0, 0.05, 0.008], 0.05, 0.052, 18)).add(sole, box(0.092, 0.018, 0.265, 0.008), [0, -0.088, -0.052]);
    arms.push({ side: x, from: new T.Vector3(x * sx, sy, sz), long: [0.31, 0.29], upper: piece(0.31, [0.07, 0.059, 0.051], coat, to.arms, 0.0525, true), lower: piece(0.29, [0.05, 0.047, 0.037], coat, to.arms), end: glove.into(new T.Group()) });
    legs.push({ side: x, from: new T.Vector3(x * hx, hy, hz), long: [0.42, 0.42], upper: piece(0.42, [0.095, 0.084, 0.067], jean, to.legs, 0.0685), lower: piece(0.42, [0.066, 0.066, 0.061], jean, to.legs), end: boot.into(new T.Group()) });
  }
  for (const l of arms) to.arms.add(l.end);
  for (const l of legs) to.legs.add(l.end);
  return { arms, legs };
}
