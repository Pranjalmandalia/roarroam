import * as T from "three";
import { glow, shine } from "./lamps";
import { air } from "./sky";
import type { Stop } from "./stops";
import { menuPicture, once } from "./textures";

/** One soft cloud of steam. */
const puff = once(() => {
  const g = document.createElement("canvas").getContext("2d")!;
  g.canvas.width = g.canvas.height = 64;
  const f = g.createRadialGradient(32, 32, 2, 32, 32, 32); f.addColorStop(0, "rgba(255,255,255,.55)"); f.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = f; g.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(g.canvas);
});

export const BITES = 6;
const WARM = new T.Color(1, 0.75, 0.45);
type Put = (g: T.BufferGeometry, m: T.Material, x: number, y: number, z: number, parent?: T.Object3D) => T.Mesh;
type Paint = (color: number, roughness?: number, metalness?: number) => T.MeshStandardMaterial;

/** A roadside food stall: a canopy, a stove, and a table with a hot plate waiting. */
export class Stall {
  readonly group = new T.Group();
  /** Where the eater looks from, and at. */
  readonly eye = { e: 0, n: 0, h: 0 };
  readonly plate = { e: 0, n: 0, h: 0 };
  private readonly food = new T.Group();
  private readonly pieces: T.Object3D[] = [];
  private readonly fork = new T.Group();
  private readonly steam: T.Sprite[] = [];
  /** What the bulb of the stall shines on. */
  private readonly lit: T.MeshStandardMaterial[] = [];
  private lift = 0;

  constructor({ way, at, left, name, dish, e, n, h }: Stop) {
    const q = way.at(at);
    this.group.position.set(e, h - 0.14, -n);
    this.group.rotation.y = Math.atan2(q.tn, q.te) + (left ? 0 : Math.PI);      // local +z faces the road
    this.group.updateMatrixWorld();

    const mat = (color: number, roughness = 0.8, metalness = 0) => { const m = new T.MeshStandardMaterial({ color, roughness, metalness, emissive: new T.Color(color).multiply(WARM), emissiveIntensity: 0 }); this.lit.push(m); return m; };
    const wood = mat(0x7a5434), steel = mat(0xc4c8ca, 0.3, 0.7), blue = mat(0x2360a5), yellow = mat(0xe3b21f), dark = mat(0x23201d), red = mat(0xb5232a);
    const put = (g: T.BufferGeometry, m: T.Material, x: number, y: number, z: number, parent: T.Object3D = this.group) => {
      const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o;
    };
    const box = (a: number, b: number, c: number) => new T.BoxGeometry(a, b, c), can = (r: number, h: number, s = 20, r2 = r) => new T.CylinderGeometry(r, r2, h, s);

    put(new T.BoxGeometry(8.2, 1, 3.3), mat(0x8f897d), 0.65, -0.5, -0.45);      // stone floor, level where the ground is not

    // Canopy of striped cloth on four poles.
    for (const x of [-2.4, 0.9]) for (const z of [-1.7, 0.35]) put(can(0.035, 2.5, 8), steel, x, 1.25, z);
    for (let i = 0; i < 8; i++) { const c = put(box(0.425, 0.03, 2.5), i % 2 ? yellow : blue, -2.24 + i * 0.425, 2.52, -0.65); c.rotation.x = 0.1; }
    const board = new T.Mesh(new T.PlaneGeometry(3, 0.62), new T.MeshStandardMaterial({ map: menuPicture([name], 768, 160, "#b5232a", "#ffe9a8"), roughness: 0.7 }));
    board.position.set(-0.75, 2.62, 0.62); board.material.emissiveMap = board.material.map; board.material.emissive = glow.board; this.group.add(board);
    const slate = new T.Mesh(new T.PlaneGeometry(0.7, 0.95), new T.MeshStandardMaterial({ map: menuPicture(["TODAY", ...dish.menu], 384, 520, "#22302b", "#f1efe4"), roughness: 0.9 }));
    slate.material.emissiveMap = slate.material.map; slate.material.emissive = glow.board; slate.position.set(1.25, 0.62, 0.55); slate.rotation.x = -0.16; this.group.add(slate);
    put(box(0.76, 1.02, 0.03), wood, 1.25, 0.62, 0.525).rotation.x = -0.16;

    put(can(0.05, 0.12, 8), steel, -0.75, 2.3, -0.3); this.group.add(shine([-0.75, 2.2, -0.3], true));

    // Kitchen counter: stove, big pot, kettle, plates, packets.
    put(box(3, 0.86, 0.6), blue, -0.75, 0.43, -0.95); put(box(3.1, 0.05, 0.7), wood, -0.75, 0.88, -0.95);
    put(can(0.17, 0.07), dark, -1.6, 0.94, -0.95); put(can(0.23, 0.26), steel, -1.6, 1.1, -0.95);
    put(can(0.13, 0.05), dark, -0.95, 0.93, -0.95); put(can(0.09, 0.2, 16, 0.13), steel, -0.95, 1.05, -0.95);
    for (let i = 0; i < 7; i++) put(can(0.12, 0.012, 18, 0.09), steel, -0.35, 0.92 + i * 0.014, -0.9);
    for (let i = 0; i < 12; i++) put(box(0.11, 0.13, 0.03), i % 3 ? yellow : red, 0.02 + (i % 6) * 0.115, 0.97 + Math.floor(i / 6) * 0.135, -1.1);

    // Table by the road, two stools.
    const table = new T.Group(); table.position.set(2.7, 0, -0.2); this.group.add(table);
    put(box(1.15, 0.045, 0.72), wood, 0, 0.74, 0, table);
    for (const x of [-0.5, 0.5]) for (const z of [-0.3, 0.3]) put(box(0.05, 0.72, 0.05), wood, x, 0.36, z, table);
    for (const x of [-0.95, 0.95]) { put(can(0.17, 0.05), red, x, 0.45, 0, table); for (const a of [0, 2.1, 4.2]) put(can(0.018, 0.44, 6), steel, x + Math.cos(a) * 0.12, 0.22, Math.sin(a) * 0.12, table); }

    const plate = new T.Group(); plate.position.set(-0.12, 0.765, 0.02); table.add(plate);
    put(can(0.17, 0.05, 32, 0.11), mat(0xf2efe6, 0.35), 0, 0.022, 0, plate);
    const curl = new T.TorusGeometry(0.014, 0.004, 6, 16), strand = mat(0xe8bd55, 0.42);
    if (dish.look === "noodles" || dish.look === "soup") this.noodles(put, plate, mat, strand, can, box, dish.look === "soup");
    else if (dish.look === "rice") this.rice(put, plate, mat); else this.servings(put, plate, mat, dish.look);
    plate.add(this.food);
    put(can(0.036, 0.085, 16, 0.028), new T.MeshStandardMaterial({ color: 0xa8622c, roughness: 0.12 }), 0.33, 0.808, 0.1, table);
    put(can(0.038, 0.012, 16), mat(0xd9ddde, 0.1), 0.33, 0.855, 0.1, table);

    for (let i = 0; i < 4; i++) put(box(0.0035, 0.0025, 0.05), steel, (i - 1.5) * 0.007, 0, -0.025, this.fork);
    put(box(0.026, 0.0025, 0.02), steel, 0, 0, 0.008, this.fork); put(box(0.009, 0.003, 0.13), steel, 0, 0, 0.08, this.fork);
    if (dish.look === "noodles" || dish.look === "soup") for (let i = 0; i < 5; i++) put(curl, strand, 0, 0, -0.03 + i * 0.006, this.fork).rotation.y = 0.15 * i;
    plate.add(this.fork);

    for (let i = 0; i < 16; i++) {
      const s = new T.Sprite(new T.SpriteMaterial({ map: puff(), transparent: true, depthWrite: false, opacity: 0 }));
      s.userData.from = i < 10 ? new T.Vector3(2.58, 0.85, -0.18) : new T.Vector3(-1.6, 1.25, -0.95);
      s.userData.size = i < 10 ? 0.09 : 0.3;
      s.material.color = air.mist; this.steam.push(s); this.group.add(s);
    }
    const spot = (o: { e: number; n: number; h: number }, x: number, y: number, z: number) => { const v = this.group.localToWorld(new T.Vector3(x, y, z)); o.e = v.x; o.n = -v.z; o.h = v.y; };
    spot(this.eye, 1.98, 1.3, 0.02); spot(this.plate, 2.66, 0.86, -0.17);
    this.serve(0);
  }

  private noodles(put: Put, plate: T.Object3D, mat: Paint, strand: T.Material, can: (r: number, h: number, s?: number, r2?: number) => T.BufferGeometry, box: (a: number, b: number, c: number) => T.BufferGeometry, soup: boolean) {
    if (soup) put(new T.CylinderGeometry(0.172, 0.12, 0.085, 32, 1, true), mat(0xe9e4d6, 0.3), 0, 0.045, 0, plate).material = new T.MeshStandardMaterial({ color: 0xe9e4d6, roughness: 0.3, side: T.DoubleSide });
    put(can(soup ? 0.166 : 0.145, 0.012, 32), mat(soup ? 0xa8521a : 0xb8691c, soup ? 0.08 : 0.25), 0, soup ? 0.07 : 0.044, 0, plate);     // the broth, or the masala
    // Noodles: many curled strands piled in a dome.
    for (let i = 0; i < 46; i++) {
      const pts: T.Vector3[] = [], a0 = i * 2.4, r0 = 0.02 + 0.105 * ((i * 0.618) % 1), up = 0.05 + 0.05 * (1 - (r0 / 0.125) ** 2) * ((i * 0.37) % 1);
      for (let k = 0; k < 14; k++) { const a = a0 + k * 0.55, r = r0 + 0.022 * Math.sin(k * 2.1 + i); pts.push(new T.Vector3(Math.cos(a) * r, up + 0.008 * Math.sin(k * 3 + i), Math.sin(a) * r)); }
      put(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 34, 0.0042, 5), strand, 0, 0, 0, this.food);
    }
    for (let i = 0; i < 22; i++) {                                            // peas, carrot, coriander
      const a = i * 2.4, r = 0.11 * Math.sqrt((i + 0.5) / 22), m = put(i % 3 ? new T.SphereGeometry(0.0085, 8, 6) : box(0.016, 0.012, 0.016), i % 3 === 1 ? mat(0x4f8f2c) : i % 3 ? mat(0x2f6e22) : mat(0xd9691e), Math.cos(a) * r, 0.104 - r * r * 2.6, Math.sin(a) * r, this.food);
      m.rotation.y = a;
    }
  }

  /** Rice beside red bean curry, eaten together. */
  private rice(put: Put, plate: T.Object3D, mat: Paint) {
    const grain = new T.CapsuleGeometry(0.0022, 0.007, 2, 5), white = mat(0xf4efe0, 0.6), many = new T.InstancedMesh(grain, white, 900), o = new T.Object3D();
    put(new T.SphereGeometry(0.075, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), white, -0.045, 0.05, 0, this.food).scale.set(1, 0.62, 1.25);
    for (let i = 0; i < 900; i++) {
      const a = i * 2.4, r = Math.sqrt((i + 0.5) / 900);
      o.position.set(-0.045 + Math.cos(a) * r * 0.077, 0.052 + 0.047 * Math.sqrt(1 - r * r * 0.96), Math.sin(a) * r * 0.096); o.rotation.set(i * 1.7, i * 2.9, i * 0.8); o.updateMatrix(); many.setMatrixAt(i, o.matrix);
    }
    this.food.add(many);
    put(new T.SphereGeometry(0.06, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x7a2410, 0.18), 0.068, 0.05, 0, this.food).scale.set(0.95, 0.3, 1.5);
    const bean = new T.SphereGeometry(0.0105, 10, 7), dark = mat(0x4e130c, 0.2);
    for (let i = 0; i < 30; i++) { const a = i * 2.4, r = Math.sqrt((i + 0.5) / 30), m = put(bean, dark, 0.068 + Math.cos(a) * r * 0.05, 0.053 + 0.018 * (1 - r * r), Math.sin(a) * r * 0.08, this.food); m.scale.set(1.5, 0.8, 0.9); m.rotation.y = i; }
  }

  /** Six pieces round a small bowl. They go one by one. */
  private servings(put: Put, plate: T.Object3D, mat: Paint, look: string) {
    const siddu = look === "siddu", paratha = look === "paratha", dough = mat(paratha ? 0xc88a3c : siddu ? 0xe6d3a4 : 0xf0e4cc, paratha ? 0.6 : 0.45);
    const body = new T.SphereGeometry(0.036, 16, 10), pleat = new T.CapsuleGeometry(0.0035, 0.024, 3, 6), slice = new T.CylinderGeometry(0.128, 0.13, 0.013, 14, 1, false, 0.03, Math.PI / 3 - 0.06), char = mat(0x6b3a14, 0.7);
    const bowl = paratha ? [0.12, 0.13] : [0, 0];
    put(new T.CylinderGeometry(0.036, 0.026, 0.03, 20), mat(0xe9ecee, 0.3), bowl[0], 0.06 + (paratha ? 0.01 : 0), bowl[1], plate);
    put(new T.CylinderGeometry(0.031, 0.031, 0.004, 20), mat(paratha ? 0xf5f1e6 : siddu ? 0xd9a520 : 0xb3240f, 0.2), bowl[0], 0.075 + (paratha ? 0.01 : 0), bowl[1], plate);      // curd, ghee or chutney
    for (let i = 0; i < BITES; i++) {
      const one = new T.Group(), a = (i * Math.PI) / 3 + 0.3;
      this.pieces.push(one); this.food.add(one);
      if (paratha) {
        put(slice, dough, 0, 0.057, 0, one); one.rotation.y = a;
        for (let k = 0; k < 7; k++) { const t = 0.15 + ((k * 0.618) % 1) * 0.74, r = 0.035 + ((k * 0.37 + i * 0.2) % 1) * 0.08; put(new T.CylinderGeometry(0.006 + (k % 3) * 0.003, 0.007, 0.002, 9), char, Math.sin(t) * r, 0.0645, Math.cos(t) * r, one); }
        continue;
      }
      one.position.set(Math.cos(a) * 0.092, 0.066, Math.sin(a) * 0.092); one.rotation.y = siddu ? -a : i;
      put(body, dough, 0, 0, 0, one).scale.set(siddu ? 0.72 : 1, siddu ? 0.6 : 0.72, siddu ? 1.12 : 1);
      if (!siddu) for (let k = 0; k < 9; k++) { const t = (k * Math.PI * 2) / 9, m = put(pleat, dough, Math.cos(t) * 0.014, 0.021, Math.sin(t) * 0.014, one); m.rotation.set(Math.sin(t) * 1.1, 0, -Math.cos(t) * 1.1 + 0.4); }
    }
  }

  /** Show the plate after this many bites. */
  serve(bites: number) {
    const left = 1 - bites / BITES;
    this.food.visible = left > 0;
    if (this.pieces.length) this.pieces.forEach((p, i) => { p.visible = i >= bites; });
    else this.food.scale.set(0.45 + 0.55 * left, Math.max(0.12, left), 0.45 + 0.55 * left);
    if (bites) this.lift = 1;
  }

  update(time: number, dt: number) {
    for (const m of this.lit) m.emissiveIntensity = glow.stall;
    this.lift = Math.max(0, this.lift - dt * 1.3);
    const up = Math.sin(this.lift * Math.PI);
    this.fork.position.set(0.02 - up * 0.10, 0.085 + up * 0.17, 0.03); this.fork.rotation.set(-0.7 + up * 0.55, 1.25, 0);
    this.steam.forEach((s, i) => {
      const t = (time * 0.32 + i * 0.097) % 1, f = s.userData.from as T.Vector3, k = s.userData.size as number;
      s.position.set(f.x + Math.sin(i * 4 + time * 0.9) * k * 0.5 * (0.4 + t), f.y + t * k * 4.2, f.z + Math.cos(i * 7 + time * 0.7) * k * 0.4);
      s.scale.setScalar(k * (0.7 + t * 1.6)); (s.material as T.SpriteMaterial).opacity = 0.34 * Math.sin(t * Math.PI) * (i < 10 && !this.food.visible ? 0 : 1);
    });
  }
}
