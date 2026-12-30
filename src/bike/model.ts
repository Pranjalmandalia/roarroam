import * as T from "three";
import { clamp } from "../data";
import type { Motion } from "./physics";
import { Dash } from "./dash";
import { helmet } from "./helmets";
import { clothe, type Limb, type Outfit } from "./rider";
import { LOOKS, type Paint } from "./looks";
import { Finishes } from "./shapes";
import { SPECS, type BikeId, type Spec } from "./specs";

const DOWN = new T.Vector3(0, -1, 0), OUT = new T.Vector3(), HAND = new T.Vector3(), JOINT = new T.Vector3(), LINE = new T.Vector3(), OVER = new T.Vector3(), FACE = new T.Vector3(), TURN = new T.Matrix4();
const STAND = 0.06;                            // how far the bike leans on the foot when stopped, radians

/** Set a tube between two joints, its front towards pole. */
function span(m: T.Object3D, a: T.Vector3, b: T.Vector3, long: number, pole: T.Vector3) {
  LINE.subVectors(b, a); m.position.copy(a).addScaledVector(LINE, 0.5);
  m.scale.y = LINE.length() / long; LINE.normalize(); OVER.crossVectors(LINE, pole).normalize(); FACE.crossVectors(OVER, LINE);
  m.quaternion.setFromRotationMatrix(TURN.makeBasis(OVER, LINE, FACE));
}

/** Bend a limb to reach a point, with the elbow or knee pushed towards pole. */
function reach(l: Limb, from: T.Vector3, to: T.Vector3, pole: T.Vector3) {
  const [a, b] = l.long, far = from.distanceTo(to), d = Math.min(far, (a + b) * 0.999), x = (d * d + a * a - b * b) / (2 * d);
  LINE.subVectors(to, from).normalize();
  pole.addScaledVector(LINE, -pole.dot(LINE)).normalize();
  JOINT.copy(from).addScaledVector(LINE, x * (far / d)).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - x * x)));
  span(l.upper, from, JOINT, a, pole); span(l.lower, JOINT, to, b, pole); l.end.position.copy(to);
}

/** The bike and its rider, moving as one: springs, steering, leaning, and hands and feet that stay where they belong. */
export class BikeModel {
  readonly root = new T.Group();
  readonly rider = new T.Group();
  private readonly tilt = new T.Group();
  /** All that rides on the springs. */
  private readonly sprung = new T.Group();
  private readonly fork = new T.Group();
  /** The lower legs and front wheel, which slide up the fork, and the arm that carries the rear wheel. */
  private readonly slider = new T.Group();
  private readonly arm = new T.Group();
  private readonly torso = new T.Group();
  private readonly head = new T.Group();
  private readonly axis: T.Vector3;
  private readonly wheels: T.Group[];
  private arms: Limb[] = [];
  private legs: Limb[] = [];
  private clothes: T.Object3D[] = [];
  private mane?: T.Object3D;
  private readonly waist: T.Group;
  private readonly skull: T.Group;
  private lid?: T.Group;
  private readonly stand: T.Object3D;
  /** Paint the bike in one of its colour schemes. */
  readonly paint: (p: Paint) => void;
  private readonly make: Finishes;
  /** The working instruments, also shown on the screen. */
  readonly dash: Dash;
  /** How the rider sits, eased: forward, into the bend, looking round it, and a foot on the ground. */
  private readonly sit = { tuck: 0, roll: 0, look: 0, foot: 1 };

  private readonly spec: Spec;

  constructor(readonly id: BikeId, sky: T.Texture) {
    const spec = this.spec = SPECS[id];
    const { size, stance } = spec, axle = size.rear - size.base, tan = Math.tan(size.rake), hip = new T.Vector3(0, stance.hip[1], stance.hip[2]);
    this.make = new Finishes(sky);
    this.axis = new T.Vector3(0, 1, tan).normalize();
    /** A group that turns about a point, with its parts still placed in the bike's own metres. */
    const hinge = (g: T.Group, p: T.Vector3, to: T.Object3D) => { const inner = new T.Group(); g.position.copy(p); inner.position.copy(p).negate(); g.add(inner); to.add(g); return inner; };
    this.root.add(this.tilt); this.tilt.add(this.sprung); this.sprung.add(this.rider);
    const bars = hinge(this.fork, new T.Vector3(0, 0.9, axle - size.trail + 0.9 * tan), this.sprung), arm = hinge(this.arm, new T.Vector3(0, 0.42, 0.12), this.sprung);
    bars.add(this.slider);
    this.dash = new Dash(id);
    const { wheels, stand, paint } = LOOKS[id].build(spec, this.make, { body: this.sprung, bars, slider: this.slider, arm, dash: this.dash });
    this.wheels = wheels; this.stand = stand; this.paint = paint;
    const torso = this.waist = hinge(this.torso, hip, this.rider);
    this.skull = hinge(this.head, new T.Vector3(0, stance.shoulder[1] + 0.09, stance.shoulder[2] - 0.02), torso);
    this.grip = new T.Vector3(...stance.grip);
  }

  /** Put a rider in this gear on the bike. */
  dress(outfit: Outfit) {
    for (const part of this.clothes) { part.removeFromParent(); part.traverse((o) => { if (o instanceof T.Mesh) { o.geometry.dispose(); o.material.dispose(); } }); }
    const { arms, legs, mane, parts } = clothe(this.spec, this.make, { torso: this.waist, arms: this.sprung, legs: this.rider }, outfit);
    this.arms = arms; this.legs = legs; this.mane = mane; this.clothes = parts;
  }

  /** Put on a helmet, by its place in the lists of shapes and colours. */
  wear(kind: number, colour: number) {
    this.lid?.removeFromParent(); this.lid?.traverse((o) => { if (o instanceof T.Mesh) { o.geometry.dispose(); o.material.dispose(); } });
    this.lid = helmet(kind, colour, this.make);
    this.lid.position.set(0, this.head.position.y + 0.125, this.head.position.z - 0.03);
    this.skull.add(this.lid);
  }

  /** Take the bike out of the scene and free all it used. */
  dispose() {
    this.root.removeFromParent(); this.dash.dispose();
    this.root.traverse((o) => { if (!(o instanceof T.Mesh)) return; o.geometry.dispose(); (o.material as T.MeshStandardMaterial).map?.dispose(); (o.material as T.Material).dispose(); });
  }

  /** Leave the bike on its side stand, with nobody on it. eyes: seen by the rider, who would look into their own sleeves. */
  park(on: boolean, eyes = false) { this.stand.visible = on; for (const l of this.arms) l.upper.visible = l.lower.visible = l.end.visible = !on; if (eyes) for (const l of this.arms) l.upper.visible = false; if (on) this.rider.visible = false; }

  /** Less to reflect inside a tunnel. */
  shade(share: number) { this.make.dim(share); }

  /** Where the right hand holds the bars. */
  private readonly grip: T.Vector3;

  pose(b: Motion, dt: number) {
    const { spec, sit } = this, { size, stance } = spec, ease = (k: number) => 1 - Math.exp(-k * dt), still = Math.max(b.speed, b.reverse) < 0.9 || b.reverse > 0.05;
    this.root.rotation.set(Math.atan(b.grade), -b.heading, 0, "YXZ");
    sit.foot += ((still ? 1 : 0) - sit.foot) * ease(still ? 9 : 5);
    sit.tuck += (Math.min(0.2, b.speed * 0.006) + clamp((b.front - b.rear) * 1.5, -0.08, 0.16) - sit.tuck) * ease(7);
    sit.roll += (b.lean * 0.2 - sit.roll) * ease(5);
    sit.look += (clamp(b.lean * 0.5 + b.bars * 0.8, -0.6, 0.6) - sit.look) * ease(6);
    this.tilt.rotation.z = -b.lean + b.cross * 0.75 + (this.stand.visible ? 0.14 : this.rider.visible && b.reverse < 0.05 ? STAND * sit.foot : 0);

    // Springs: the body moves, the wheels stay on the road.
    this.sprung.rotation.x = b.nose; this.sprung.position.y = size.rear * b.nose - b.rear;
    this.slider.position.copy(this.axis).multiplyScalar(b.front * Math.cos(size.rake));
    this.arm.rotation.x = -Math.atan(b.rear / (size.rear - this.arm.position.z));
    this.fork.quaternion.setFromAxisAngle(this.axis, -b.bars);
    this.wheels.forEach((w, i) => { w.rotation.x = (-b.wheel * spec.tyres.rear[0]) / (i ? spec.tyres.front[0] : spec.tyres.rear[0]); });
    this.dash.show(b);

    // The rider: the head stays level and looks into the bend, the hands stay on the bars, the left foot holds the bike up.
    this.torso.rotation.set(-sit.tuck, -sit.look * 0.2, -sit.roll);
    this.head.rotation.set(sit.tuck * 0.8, -sit.look, sit.roll + b.lean * 0.55, "YXZ");
    this.torso.updateMatrix();
    // The wind lifts the hair, more so at speed, and it never hangs quite still.
    if (this.mane) { const now = performance.now() / 1000, wind = Math.min(1, b.speed / 28); this.mane.rotation.set(-0.42 * wind - 0.05 * wind * Math.sin(now * 7), 0, -b.lean * 0.25 + (0.012 + 0.05 * wind) * Math.sin(now * 4.3)); }
    for (const l of this.arms) {
      OUT.copy(l.from).sub(this.torso.position).applyMatrix4(this.torso.matrix);
      HAND.set(this.grip.x * l.side, this.grip.y, this.grip.z).sub(this.fork.position).applyQuaternion(this.fork.quaternion).add(this.fork.position);
      reach(l, OUT, HAND, DOWN.set(l.side * 0.7, -1, 0.2));
    }
    for (const l of this.legs) {
      const f = l.side < 0 || b.reverse > 0.05 ? sit.foot : 0, walk = b.reverse > 0.05 ? Math.sin(b.wheel * 1.2 + (l.side > 0 ? Math.PI : 0)) : 0, [x, y, z] = stance.peg;
      HAND.set(l.side * (x + (0.32 - x) * f), y + (0.1 + Math.max(0, walk) * 0.08 - y) * f - this.sprung.position.y * f, z + (0.02 + walk * 0.14) * f);
      reach(l, l.from, HAND, DOWN.set(l.side * 0.3, 0.35, -1));
    }
  }
}
