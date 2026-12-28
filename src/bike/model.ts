import * as T from "three";

/** Plain placeholder motorcycle and rider, not a copy of any real design. */
export class BikeModel {
  readonly root = new T.Group();
  readonly rider = new T.Group();
  private readonly tilt = new T.Group();
  private readonly fork = new T.Group();
  private readonly wheels: T.Group[] = [];
  private readonly needle: T.Mesh;

  constructor() {
    const mat = (color: number, roughness = 0.6, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness });
    const black = mat(0x1a1b1d, 0.7), metal = mat(0x8d9296, 0.35, 0.8), paint = mat(0x8e1f1c, 0.3, 0.2), rubber = mat(0x141414, 0.95), hide = mat(0x2b2521, 0.85), cloth = mat(0x33404a, 0.95), denim = mat(0x2a3342, 1);
    const add = (g: T.BufferGeometry, m: T.Material, p: [number, number, number], r: [number, number, number] = [0, 0, 0], to: T.Object3D = this.tilt) => {
      const q = new T.Mesh(g, m);
      q.position.set(...p); q.rotation.set(...r); q.castShadow = true; to.add(q);
      return q;
    };
    const tube = (a: [number, number, number], b: [number, number, number], w: number, m: T.Material, to: T.Object3D = this.tilt) => {
      const u = new T.Vector3(...a), v = new T.Vector3(...b), d = v.clone().sub(u);
      const q = add(new T.CapsuleGeometry(w, d.length(), 4, 10), m, [0, 0, 0], [0, 0, 0], to);
      q.position.copy(u).addScaledVector(d, 0.5); q.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
      return q;
    };
    this.root.add(this.tilt);
    // Forward is -z. The wheelbase is 1.377 m.
    const wheel = (w: number, to: T.Object3D, z: number) => {
      const g = new T.Group();
      g.position.set(0, 0.3, z);
      add(new T.TorusGeometry(0.25, w, 12, 36), rubber, [0, 0, 0], [0, Math.PI / 2, 0], g);
      add(new T.TorusGeometry(0.205, 0.014, 8, 32), metal, [0, 0, 0], [0, Math.PI / 2, 0], g);
      add(new T.CylinderGeometry(0.045, 0.045, 0.14, 14), metal, [0, 0, 0], [0, 0, Math.PI / 2], g);
      add(new T.CylinderGeometry(0.13, 0.13, 0.006, 24), metal, [0.07, 0, 0], [0, 0, Math.PI / 2], g);
      for (let i = 0; i < 5; i++) add(new T.BoxGeometry(0.03, 0.2, 0.035), black, [0, Math.cos(i * 1.257) * 0.11, Math.sin(i * 1.257) * 0.11], [i * 1.257, 0, 0], g);
      to.add(g); this.wheels.push(g);
    };
    wheel(0.075, this.tilt, 0.64);
    this.fork.position.set(0, 0, 0); this.tilt.add(this.fork);
    wheel(0.055, this.fork, -0.737);
    for (const x of [-0.095, 0.095]) {
      tube([x, 0.32, -0.735], [x, 0.93, -0.5], 0.024, metal, this.fork);
      tube([x, 0.3, 0.64], [x * 0.9, 0.42, 0.12], 0.024, black);
      tube([x, 0.44, 0.45], [x, 0.74, 0.32], 0.02, metal);
      tube([x, 0.45, -0.36], [x, 0.4, 0.15], 0.018, black);
      tube([x, 0.86, -0.46], [x, 0.72, 0.4], 0.018, black);
    }
    add(new T.BoxGeometry(0.25, 0.3, 0.34), black, [0, 0.46, -0.04]);
    add(new T.CylinderGeometry(0.085, 0.095, 0.3, 16), metal, [0, 0.68, -0.14], [0.35, 0, 0]);
    tube([0.1, 0.5, -0.28], [0.15, 0.3, 0.1], 0.026, metal); tube([0.15, 0.3, 0.1], [0.17, 0.42, 0.66], 0.045, metal);
    const tank = add(new T.SphereGeometry(0.5, 24, 16), paint, [0, 0.87, -0.2]); tank.scale.set(0.3, 0.27, 0.56);
    const seat = add(new T.CapsuleGeometry(0.11, 0.44, 6, 14), hide, [0, 0.79, 0.32], [Math.PI / 2, 0, 0]); seat.scale.set(1.1, 1, 0.55);
    add(new T.CylinderGeometry(0.09, 0.075, 0.1, 20), black, [0, 0.9, -0.62], [Math.PI / 2, 0, 0], this.fork);
    add(new T.CircleGeometry(0.08, 20), new T.MeshStandardMaterial({ color: 0xfff6dd, emissive: 0x665f4c }), [0, 0.9, -0.671], [0, Math.PI, 0], this.fork);
    add(new T.BoxGeometry(0.1, 0.04, 0.03), new T.MeshStandardMaterial({ color: 0xa01010, emissive: 0x500000 }), [0, 0.76, 0.66]);
    // Bars, mirrors and a single dial
    tube([-0.36, 1.04, -0.36], [-0.14, 1.03, -0.47], 0.013, black, this.fork); tube([0.36, 1.04, -0.36], [0.14, 1.03, -0.47], 0.013, black, this.fork); tube([-0.14, 1.03, -0.47], [0.14, 1.03, -0.47], 0.013, black, this.fork);
    for (const x of [-1, 1]) {
      tube([x * 0.3, 1.04, -0.39], [x * 0.38, 1.04, -0.35], 0.019, rubber, this.fork);
      tube([x * 0.24, 1.05, -0.42], [x * 0.34, 1.2, -0.44], 0.006, black, this.fork);
      const mirror = add(new T.CylinderGeometry(0.055, 0.055, 0.015, 20), metal, [x * 0.36, 1.23, -0.44], [Math.PI / 2, 0, 0], this.fork); mirror.scale.x = 1.25;
    }
    const dial = new T.Group();
    dial.position.set(0, 1.09, -0.5); dial.rotation.x = -0.75; this.fork.add(dial);
    add(new T.CylinderGeometry(0.06, 0.055, 0.04, 28), black, [0, 0, 0], [Math.PI / 2, 0, 0], dial);
    for (let i = 0; i < 10; i++) { const a = 2.2 - i * 0.49; add(new T.BoxGeometry(0.004, 0.012, 0.002), mat(i > 7 ? 0xff4422 : 0xffffff), [Math.sin(-a) * 0.047, Math.cos(a) * 0.047, 0.021], [0, 0, a], dial); }
    const hand = new T.BoxGeometry(0.004, 0.044, 0.002); hand.translate(0, 0.02, 0);
    this.needle = add(hand, new T.MeshBasicMaterial({ color: 0xff5a36 }), [0, 0, 0.024], [0, 0, 0], dial);

    this.tilt.add(this.rider);
    const body = add(new T.CapsuleGeometry(0.17, 0.36, 8, 18), cloth, [0, 1.13, 0.17], [-0.32, 0, 0], this.rider); body.scale.set(1.12, 1, 0.8);
    add(new T.SphereGeometry(0.145, 24, 18), mat(0xe9e6dd, 0.3), [0, 1.55, 0.02], [0, 0, 0], this.rider).scale.set(0.9, 1.02, 1.08);
    const visor = add(new T.SphereGeometry(0.146, 24, 12, Math.PI * 1.1, Math.PI * 0.8, 1.15, 0.62), mat(0x101418, 0.12, 0.4), [0, 1.55, 0.012], [0, 0, 0], this.rider); visor.scale.set(0.92, 1.02, 1.1);
    for (const x of [-1, 1]) {
      tube([x * 0.2, 1.34, 0.08], [x * 0.33, 1.13, -0.12], 0.052, cloth); tube([x * 0.33, 1.13, -0.12], [x * 0.33, 1.06, -0.33], 0.043, cloth);
      add(new T.SphereGeometry(0.05, 12, 10), hide, [x * 0.33, 1.06, -0.37]);
      tube([x * 0.1, 0.86, 0.26], [x * 0.2, 0.76, -0.14], 0.075, denim, this.rider); tube([x * 0.2, 0.74, -0.12], [x * 0.18, 0.38, 0.1], 0.055, denim, this.rider);
      add(new T.BoxGeometry(0.085, 0.09, 0.25), hide, [x * 0.18, 0.31, 0.05], [0, 0, 0], this.rider);
    }
  }

  pose(b: { heading: number; lean: number; pitch: number; grade: number; wheel: number; rpm: number; steer: number; speed: number }) {
    this.root.rotation.set(Math.atan(b.grade) + b.pitch, -b.heading, 0, "YXZ");
    this.tilt.rotation.z = -b.lean;
    this.fork.rotation.y = -(b.lean * 0.12 + b.steer * 0.25 * Math.max(0, 1 - b.speed / 6));
    for (const w of this.wheels) w.rotation.x = -b.wheel;
    this.needle.rotation.z = 2.2 - (b.rpm / 1000) * 0.49;
  }
}
