import * as T from "three";
import { Cells, type Cell } from "./cells";
import { glow, shine, type Lamps } from "./lamps";
import { snow } from "./snow";
import { detail } from "./ground";
import { random, type BazaarFile } from "../data";
import { boardPicture, goodsPicture } from "./textures";

type Shop = BazaarFile["shops"][number];

/** Collects simple shapes into one mesh, coloured per corner. */
export class Heap {
  private readonly pos: number[] = []; private readonly nor: number[] = []; private readonly col: number[] = []; private readonly uv: number[] = [];
  private readonly ids: number[] = []; private readonly n = new T.Matrix3(); private readonly v = new T.Vector3(); private readonly c = new T.Color();
  add(g: T.BufferGeometry, m: T.Matrix4, colour: T.ColorRepresentation, uv?: [number, number, number, number]) {
    const at = this.pos.length / 3, p = g.attributes.position, q = g.attributes.normal, t = g.attributes.uv;
    this.n.getNormalMatrix(m); this.c.set(colour);
    for (let i = 0; i < p.count; i++) {
      this.v.fromBufferAttribute(p, i).applyMatrix4(m); this.pos.push(this.v.x, this.v.y, this.v.z);
      this.v.fromBufferAttribute(q, i).applyMatrix3(this.n).normalize(); this.nor.push(this.v.x, this.v.y, this.v.z);
      this.col.push(this.c.r, this.c.g, this.c.b);
      this.uv.push(uv ? uv[0] + t.getX(i) * uv[2] : t.getX(i), uv ? uv[1] + t.getY(i) * uv[3] : t.getY(i));
    }
    if (g.index) for (const i of g.index.array) this.ids.push(at + i); else for (let i = 0; i < p.count; i++) this.ids.push(at + i);
  }
  get size() { return this.ids.length; }
  mesh(material: T.Material, shadow = true): T.Mesh {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new T.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(this.col, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.ids);
    const m = new T.Mesh(g, material);
    m.castShadow = shadow; m.receiveShadow = true;
    return m;
  }
}

export const BOX = new T.BoxGeometry(1, 1, 1), PLANE = new T.PlaneGeometry(1, 1), TUBE = new T.CylinderGeometry(0.5, 0.5, 1, 8), BALL = new T.IcosahedronGeometry(0.5, 1);
const CELL = 256;                              // shops this close together share a mesh

/** Sorted into the squares of the map they stand in, with the south-west corner of each. */
function squares<V extends { e: number; n: number }>(all: V[]): [number, number, V[]][] {
  const found = new Map<string, [number, number, V[]]>();
  for (const v of all) {
    const a = Math.floor(v.e / CELL), b = Math.floor(v.n / CELL), key = `${a},${b}`, had = found.get(key);
    if (had) had[2].push(v); else found.set(key, [a * CELL, b * CELL, [v]]);
  }
  return [...found.values()];
}

/** Shopfronts, stalls, parked vehicles and power lines. Only names from OpenStreetMap are written on the boards. */
export class Bazaar {
  readonly group = new T.Group();
  private readonly shops: Cells;
  private readonly parked: Cells;
  private readonly lines: Cells;

  constructor(file: BazaarFile, private readonly lamps?: Lamps) {
    const paint = snow.cover(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: T.DoubleSide }), { from: 0.75, to: 0.95 });
    const goods = new T.MeshStandardMaterial({ vertexColors: true, map: goodsPicture(), emissiveMap: goodsPicture(), roughness: 0.75 });
    goods.emissive = glow.goods;
    this.shops = new Cells(squares(file.shops).map(([e, n, list]): Cell => {
      const shop = this.shop.bind(this);
      return { e: e + CELL / 2, n: n + CELL / 2, *build() {
        const solid = new Heap(), stock = new Heap(), bulbs: number[] = [], holder = new T.Group();
        holder.position.set(e, 0, -n);
        for (const s of list) { shop(s, s.e - e, s.n - n, solid, stock, bulbs, holder); yield; }
        holder.add(solid.mesh(paint, !detail.light)); yield;
        holder.add(stock.mesh(goods, false));
        if (bulbs.length) holder.add(shine(bulbs, true));
        const lit = lamps?.before(list); if (lit?.length) holder.add(lamps!.patches(lit, { e, n }));
        return holder;
      } };
    }), (o) => o.traverse((m) => {
      if (!(m instanceof T.Mesh || m instanceof T.Points)) return;
      m.geometry.dispose();
      if (m.name === "board") { m.material.map.dispose(); m.material.dispose(); }      // its name board
    }));
    this.parked = new Cells(squares(file.vehicles).map(([e, n, list]): Cell => ({ e: e + CELL / 2, n: n + CELL / 2, build: () => this.vehicles(list) })), (o) => { for (const m of o.children as T.InstancedMesh[]) m.dispose(); });
    const pole = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }), wire = new T.LineBasicMaterial({ color: 0x202326, transparent: true, opacity: 0.75 });
    this.lines = new Cells(squares(file.poles.map((p, i) => ({ e: p.e, n: p.n, i }))).map(([e, n, list]): Cell => ({ e: e + CELL / 2, n: n + CELL / 2, build: () => this.wires(file.poles, list.map((p) => p.i), pole, wire) })),
      (o) => { for (const m of o.children as T.Mesh[]) m.geometry.dispose(); });
    this.group.add(this.shops.group, this.parked.group, this.lines.group);
  }

  /** Shop goods and parked cars are too small to see from far off. Returns true once the shops in sight stand. */
  update(e: number, n: number, hurry: boolean): boolean {
    const reach = [900, 520, 330][detail.level];
    this.lines.update(e, n, reach * 1.5, hurry);
    return this.parked.update(e, n, reach, hurry) && this.shops.update(e, n, reach, hurry);
  }

  private shop(s: Shop, x: number, y: number, solid: Heap, stock: Heap, bulbs: number[], holder: T.Group) {
    const r = random(Math.round(s.e * 13 + s.n * 7)), stall = s.depth > 0;
    const place = new T.Matrix4().makeRotationY(Math.PI - s.yaw).setPosition(x, s.h, -y);      // local +z faces the road
    const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler();
    const put = (heap: Heap, g: T.BufferGeometry, at: [number, number, number], size: [number, number, number], colour: T.ColorRepresentation,
      turn: [number, number, number] = [0, 0, 0], uv?: [number, number, number, number]) => {
      m.compose(new T.Vector3(...at), q.setFromEuler(e.set(...turn)), new T.Vector3(...size)).premultiply(place);
      heap.add(g, m, colour, uv);
    };
    const pick = <V,>(list: V[]) => list[Math.floor(r() * list.length)];
    const w = s.width - 0.3, high = 2.55 + r() * 0.35, food = ["restaurant", "cafe", "fast_food", "dhaba"].includes(s.what ?? "");
    const trim = pick([0x2a6fb0, 0x2a6fb0, 0x2f8a6a, 0xb9402f, 0x8f9aa0, 0x3b5f8f]), wallColour = pick([0xd9d2c0, 0xbfcad0, 0xcfc09a, 0x9fb7a8]);
    const inner = stall ? 1.15 : 0.12, bays = Math.max(1, Math.round(w / 2.9)), bay = w / bays;
    put(solid, BOX, [0, -0.75, stall ? -0.9 : 0.45], [w + 0.3, 1.8, stall ? 2.7 : 1.1], 0x8d877b);                  // plinth
    if (stall) {
      for (const d of [-1, 1]) put(solid, BOX, [d * w / 2, high / 2, -s.depth / 2], [0.1, high, s.depth], wallColour);
      put(solid, BOX, [0, high / 2, -s.depth], [w, high, 0.1], wallColour);
      const rust = pick([0x8b8f92, 0x7c6a5c, 0x9aa0a2, 0x3f7f6a, 0x9a4a36]);
      for (let i = 0; i < Math.ceil(w / 0.8); i++) {                                                                 // tin sheets, a little uneven
        const a = -w / 2 - 0.2 + (i + 0.5) * ((w + 0.4) / Math.ceil(w / 0.8));
        put(solid, BOX, [a, high + 0.17 + r() * 0.03, -s.depth / 2 + 0.35], [0.86, 0.035, s.depth + 1.5], new T.Color(rust).multiplyScalar(0.8 + r() * 0.35), [0.09 + r() * 0.012, 0, 0]);
      }
    }
    // Dark room behind, stocked shelves, posts between the bays, some shutters half down.
    for (let i = 0; i < bays; i++) {
      const a = -w / 2 + (i + 0.5) * bay, shut = !s.name && r() < 0.2, back = stall ? -inner : 0.06;
      if (shut) {
        put(solid, BOX, [a, high * 0.42, 0.1], [bay - 0.2, high * 0.84, 0.05], pick([0x7f8a90, 0x4d7f9a, 0x6e8a6a]));
        for (let k = 0; k < 9; k++) put(solid, BOX, [a, 0.14 + k * high * 0.09, 0.135], [bay - 0.22, 0.025, 0.03], 0x59636a);
        continue;
      }
      put(solid, PLANE, [a, high / 2, back - 0.02], [bay, high, 1], 0x17140f);
      bulbs.push(...new T.Vector3(a, high - 0.3, stall ? -0.3 : 0.42).applyMatrix4(place).toArray());
      const tone = food ? 0.7 : 1;
      put(stock, PLANE, [a, high * 0.47, back], [bay - 0.2, high * 0.86, 1], new T.Color(tone, tone, tone * 0.95), [0, 0, 0], [Math.floor(r() * 4) / 4, food ? 0 : 0.5, 0.25 * Math.min(1, bay / 2.9), 0.5]);
      put(solid, BOX, [a, 0.42, stall ? -0.25 : 0.55], [bay * 0.55, 0.84, 0.45], pick([0x7a5a3c, 0xb8b2a4, 0x3f6f8f]));          // counter
      if (r() < 0.75) put(stock, PLANE, [a, 0.55, (stall ? -0.25 : 0.55) + 0.231], [bay * 0.5, 0.5, 1], 0xffffff, [0, 0, 0], [r() * 0.7, 0.55, 0.18, 0.2]);
      if (!food) for (let k = 0; k < 4; k++) if (r() < 0.7) {                                                                      // strips of packets
        const px = a - bay * 0.4 + r() * bay * 0.8, l = 0.6 + r() * 0.5;
        put(stock, PLANE, [px, high - 0.12 - l / 2, stall ? 0.08 : 0.4], [0.16, l, 1], 0xffffff, [0, 0, 0], [r() * 0.9, 0.52, 0.05, 0.2]);
      }
    }
    for (let i = 0; i <= bays; i++) put(solid, BOX, [-w / 2 + i * bay, high / 2, stall ? 0.02 : 0.12], [0.16, high, 0.16], trim);
    // Signboard: a name only where the map gives one, otherwise plain paint.
    const top = high + (stall ? 0.42 : 0.3), tall = 0.62, out = stall ? 0.62 : 0.3;
    if (s.name) {
      const board = boardPicture(s.name), wide = Math.min(w, 4.8);
      const face = new T.Mesh(new T.PlaneGeometry(wide, 0.85), new T.MeshStandardMaterial({ map: board, emissiveMap: board, roughness: 0.6 }));
      face.name = "board"; face.material.emissive = glow.board;
      face.applyMatrix4(new T.Matrix4().makeTranslation(0, top + 0.12, out + 0.05).premultiply(place));
      holder.add(face);
      put(solid, BOX, [0, top + 0.12, out], [wide + 0.08, 0.92, 0.07], 0x4a4a48);
    } else if (r() < 0.85) for (let i = 0; i < bays; i++) if (r() < 0.8) {
      const c = pick([0xb5232a, 0xc8c8c0, 0x1f5fa8, 0xd9a21c, 0xb5232a, 0x2b7a4b, 0xe5e1d6]);
      put(solid, BOX, [-w / 2 + (i + 0.5) * bay, top, out], [bay - 0.08, tall, 0.05], c);
      put(solid, BOX, [-w / 2 + (i + 0.5) * bay, top, out + 0.03], [bay - 0.3, tall * 0.55, 0.01], new T.Color(c).lerp(new T.Color(0xffffff), 0.55));
    }
    // Awning: tin or striped cloth.
    if (!stall || r() < 0.45) {
      const strips = Math.ceil(w / 0.55), cloth = r() < 0.6, one = pick([0x2d6fb0, 0xb7352d, 0x2f8058, 0xd08a24]), deep = 1.1 + r() * 0.5;
      for (let i = 0; i < strips; i++) put(solid, BOX, [-w / 2 + (i + 0.5) * (w / strips), high - 0.02 - deep * 0.13, (stall ? 0.5 : 0.1) + deep / 2], [w / strips, 0.025, deep],
        cloth ? (i % 2 ? 0xe9e4d8 : one) : new T.Color(0x8b9194).multiplyScalar(0.8 + r() * 0.3), [0.27, 0, 0]);
      for (const d of [-1, 1]) put(solid, TUBE, [d * (w / 2 - 0.05), (high - 0.35) / 2, (stall ? 0.5 : 0.1) + deep - 0.05], [0.045, high - 0.35, 0.045], 0x5d6468);
    }
    if (s.what === "clothes" || s.what === "gift") {                      // shawls, shirts and bags hung across the front, as all over Old Manali
      for (let a = -w / 2 + 0.2; a < w / 2 - 0.2; a += 0.2 + r() * 0.16) {
        const l = 0.6 + r() * 0.75, c = new T.Color().setHSL(r(), 0.2 + r() * 0.5, 0.12 + r() * 0.4);
        put(solid, BOX, [a, high - 0.1 - l / 2, 0.62 + r() * 0.5], [0.2 + r() * 0.2, l, 0.05], c, [0, (r() - 0.5) * 0.9, 0]);
        if (r() < 0.6) put(solid, BOX, [a, 0.75, 0.5 + r() * 0.2], [0.3, 0.7 + r() * 0.4, 0.08], c.offsetHSL(0.3, 0, 0), [0.1, 0, 0]);
      }
    }
    // Goods outside: sacks, crates of fruit, cans, chairs.
    const front = stall ? 0.3 : 0.95;
    for (let i = 0, n = Math.round(w * 1.1); i < n; i++) {
      const a = -w / 2 + 0.3 + r() * (w - 0.6), z = front + r() * 0.45, kind = r(), turn = (r() - 0.5) * 0.5;
      if (food && kind < 0.55) {
        const c = pick([0xb5232a, 0x2360a5, 0xe6e6e2]);
        put(solid, BOX, [a, 0.55, z], [0.44, 0.04, 0.42], c, [0, turn, 0]); put(solid, BOX, [a, 0.82, z - 0.2], [0.42, 0.5, 0.04], c, [0.12, turn, 0]);
        for (const [dx, dz] of [[-0.18, -0.17], [0.18, -0.17], [-0.18, 0.17], [0.18, 0.17]]) put(solid, BOX, [a + dx, 0.34, z + dz], [0.04, 0.42, 0.04], c);
      } else if (kind < 0.3) {
        for (let k = 0; k < 1 + r() * 2; k++) put(solid, BALL, [a + k * 0.1, 0.33 + k * 0.28, z], [0.62, 0.42, 0.42], pick([0xcdbf9d, 0xe3ddcc, 0xb9a77f]), [0, turn, 0]);
      } else if (kind < 0.65) {
        const c = pick([0xd9691e, 0xc23a24, 0x7d9b2f, 0xd9b23a]);
        put(solid, BOX, [a, 0.3, z], [0.52, 0.32, 0.36], pick([0x8a6a45, 0x2d5f95, 0xa03028]), [0.12, turn, 0]);
        for (let k = 0; k < 9; k++) put(solid, BALL, [a - 0.18 + (k % 3) * 0.18, 0.48, z - 0.11 + Math.floor(k / 3) * 0.11], [0.15, 0.15, 0.15], new T.Color(c).multiplyScalar(0.8 + r() * 0.4));
      } else if (kind < 0.82) put(solid, TUBE, [a, 0.42, z], [0.34, 0.56, 0.34], pick([0x2f6db0, 0xc0c4c6, 0xb23a2a]));
      else put(stock, BOX, [a, 0.36, z], [0.5, 0.44, 0.36], 0xffffff, [0, turn, 0], [r() * 0.7, 0.55, 0.2, 0.18]);
    }
  }

  private *vehicles(all: BazaarFile["vehicles"]): Generator<void, T.Object3D> {
    const o = new T.Object3D(), c = new T.Color(), holder = new T.Group(), at = all[0];
    holder.position.set(at.e, 0, -at.n); o.rotation.order = "YXZ";
    for (const k of vehicleModels()) {
      const list = all.filter((v) => v.kind === k.kind);
      if (list.length) for (const [mesh, tinted] of k.parts) {
        const m = new T.InstancedMesh(mesh.geometry, mesh.material, list.length);
        list.forEach((v, i) => {
          o.position.set(v.e - at.e, v.h, at.n - v.n); o.rotation.set(v.pitch, -v.yaw, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
          if (tinted) m.setColorAt(i, c.set(k.colours[Math.floor(random(Math.round(v.e * 11 + v.n)) () * k.colours.length)]));
        });
        m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); holder.add(m); yield;
      }
    }
    return holder;
  }

  /** mine: which of all the poles stand here. */
  private *wires(all: BazaarFile["poles"], mine: number[], pole: T.Material, wire: T.Material): Generator<void, T.Object3D> {
    const n = all.length, heap = new Heap(), m = new T.Matrix4(), at: number[] = [], holder = new T.Group();
    const { e: oe, n: on } = all[mine[0]], q = new T.Quaternion(), none = new T.Vector3(1, 1, 1);
    const lit: NonNullable<ReturnType<Lamps["on"]>>[] = [];
    for (const i of mine) {
      const p = all[i], a = all[Math.min(n - 1, i + 1)], b = all[Math.max(0, i - 1)], yaw = Math.atan2(a.e - b.e, a.n - b.n);
      const x = p.e - oe, z = -(p.n - on), arm = new T.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
      heap.add(TUBE, m.compose(new T.Vector3(x, p.h + 3.8, z), q.identity(), none.clone().set(0.17, 8.6, 0.17)), 0x8c9094);
      q.setFromEuler(new T.Euler(0, -yaw, 0));
      heap.add(BOX, m.compose(new T.Vector3(x, p.h + 7.7, z), q, new T.Vector3(1.5, 0.08, 0.08)), 0x70757a);
      if (i % 6 === 3) heap.add(BOX, m.compose(new T.Vector3(x, p.h + 5.6, z), q, new T.Vector3(0.8, 0.95, 0.6)), 0x6f7d78);
      const lamp = this.lamps?.on(p, i);
      if (lamp) {
        lit.push(lamp); q.setFromEuler(new T.Euler(0.12, Math.PI - lamp.yaw, 0, "YXZ"));
        heap.add(BOX, m.compose(new T.Vector3((x + lamp.e - oe) / 2, lamp.h, (z - lamp.n + on) / 2), q, new T.Vector3(0.05, 0.05, lamp.arm)), 0x70757a);
        heap.add(BOX, m.compose(new T.Vector3(lamp.e - oe, lamp.h + 0.02, on - lamp.n), q, new T.Vector3(0.2, 0.08, 0.5)), 0xc9ccce); q.setFromEuler(new T.Euler(0, -yaw, 0));
      }
      for (const d of [-0.65, 0, 0.65]) {
        heap.add(TUBE, m.compose(new T.Vector3(x + arm.x * d, p.h + 7.82, z + arm.z * d), q, new T.Vector3(0.07, 0.18, 0.07)), 0x7a3b2a);
        const next = all[i + 1];
        if (!next || next.line !== p.line || Math.hypot(next.e - p.e, next.n - p.n) > 75) continue;
        const nx = next.e - oe, nz = -(next.n - on), after = all[Math.min(n - 1, i + 2)], turn = Math.atan2(after.e - p.e, after.n - p.n);
        const from = [x + arm.x * d, p.h + 7.9, z + arm.z * d], to = [nx + Math.cos(turn) * d, next.h + 7.9, nz + Math.sin(turn) * d];
        for (let k = 0; k < 10; k++) for (const u of [k / 10, (k + 1) / 10]) at.push(...from.map((v, j) => v + (to[j] - v) * u - (j === 1 ? 4 * 0.7 * u * (1 - u) : 0)));
      }
      yield;
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(at, 3));
    holder.position.set(oe, 0, -on); holder.add(heap.mesh(pole), new T.LineSegments(g, wire));
    if (lit.length) holder.add(shine(lit.flatMap((l) => [l.e - oe, l.h - 0.06, on - l.n])), this.lamps!.patches(lit, { e: oe, n: on }));
    return holder;
  }
}

export interface Model { kind: string; long: number; wide: number; colours: number[]; parts: [T.Mesh, boolean][] }

let models: Model[] | undefined;
/** Shapes shared by parked and moving vehicles. The flag marks the part that takes the body colour. */
export function vehicleModels(): Model[] {
    if (models) return models;
    models = [];
    const side = (points: [number, number][], width: number, bevel: number) => {
      const g = new T.ExtrudeGeometry(new T.Shape(points.map(([a, b]) => new T.Vector2(a, b))), { depth: width - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, steps: 1 });
      g.translate(0, 0, -(width - bevel * 2) / 2); g.rotateY(Math.PI / 2);         // the nose points along -z
      return g;
    };
    // Side outlines, nose to the right. Plain shapes, not any maker's design.
    const makes: Record<string, { long: number; wide: number; wheel: number; axles: [number, number]; body: [number, number][]; glass: [number, number][]; roof: [number, number][]; colours: number[] }> = {
      hatch: { long: 3.6, wide: 1.55, wheel: 0.29, axles: [-1.12, 1.15], colours: [0xe9ebea, 0xe9ebea, 0xb9bdbf, 0x9d2323, 0x35506e, 0x5c6063],
        body: [[-1.72, 0.3], [1.66, 0.3], [1.72, 0.62], [1.5, 0.84], [0.88, 0.94], [-1.62, 0.98], [-1.74, 0.7]],
        glass: [[-1.5, 0.94], [0.84, 0.92], [0.26, 1.4], [-1.28, 1.42]], roof: [[-1.32, 1.41], [0.28, 1.39], [0.1, 1.46], [-1.2, 1.48]] },
      jeep: { long: 4.4, wide: 1.75, wheel: 0.37, axles: [-1.32, 1.38], colours: [0xe9ebea, 0x23282b, 0x8c1f1f, 0x54604a, 0xb9bdbf, 0xe9ebea],
        body: [[-2.1, 0.42], [2.05, 0.42], [2.1, 0.98], [1.95, 1.08], [0.95, 1.14], [-2.08, 1.16], [-2.14, 0.8]],
        glass: [[-1.98, 1.12], [0.88, 1.12], [0.48, 1.7], [-1.92, 1.72]], roof: [[-1.98, 1.7], [0.5, 1.69], [0.4, 1.79], [-1.92, 1.81]] },
      van: { long: 5.4, wide: 1.9, wheel: 0.35, axles: [-1.6, 1.75], colours: [0xe9ebea, 0xe9ebea, 0xc9b98a],
        body: [[-2.62, 0.38], [2.55, 0.38], [2.66, 0.85], [2.3, 1.2], [2.12, 1.24], [-2.62, 1.24]],
        glass: [[-2.58, 1.2], [2.16, 1.2], [1.72, 1.98], [-2.52, 1.98]], roof: [[-2.62, 1.92], [1.78, 1.92], [1.58, 2.3], [-2.56, 2.32]] },
      pickup: { long: 4.8, wide: 1.7, wheel: 0.35, axles: [-1.45, 1.5], colours: [0xe9ebea, 0xe9ebea, 0xd8c07a],
        body: [[-2.35, 0.5], [2.25, 0.42], [2.32, 0.95], [2.15, 1.08], [1.2, 1.12], [-0.3, 1.12], [-0.3, 0.98], [-2.35, 0.98]],
        glass: [[-0.22, 1.08], [1.18, 1.08], [0.72, 1.66], [-0.18, 1.68]], roof: [[-0.27, 1.66], [0.74, 1.65], [0.62, 1.74], [-0.24, 1.75]] },
    };
    const shiny = new T.MeshStandardMaterial({ roughness: 0.32, metalness: 0.25 }), glass = new T.MeshStandardMaterial({ color: 0x12181c, roughness: 0.08, metalness: 0.6 });
    const trim = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), id = new T.Matrix4();
    for (const [kind, k] of Object.entries(makes)) {
      const parts = new Heap(), paint = new Heap();
      const bit = (g: T.BufferGeometry, at: [number, number, number], size: [number, number, number], colour: number, turn: [number, number, number] = [0, 0, 0], heap = parts) =>
        heap.add(g, id.compose(new T.Vector3(...at), new T.Quaternion().setFromEuler(new T.Euler(...turn)), new T.Vector3(...size)), colour);
      paint.add(side(k.body, k.wide, 0.07), id.identity(), 0xffffff); paint.add(side(k.roof, k.wide - 0.22, 0.05), id.identity(), 0xffffff);
      const front = k.long / 2, belt = k.glass[0][1], top = k.glass[2][1], h = k.body[2][1] * 0.85;
      for (const d of [-1, 1]) {
        for (const a of k.axles) {
          bit(TUBE, [d * (k.wide / 2 - 0.09), k.wheel, -a], [k.wheel * 2, 0.2, k.wheel * 2], 0x17181a, [0, 0, Math.PI / 2]);
          bit(TUBE, [d * (k.wide / 2 + 0.005), k.wheel, -a], [k.wheel * 1.2, 0.03, k.wheel * 1.2], 0x9a9ea1, [0, 0, Math.PI / 2]);
          bit(TUBE, [d * (k.wide / 2 - 0.02), k.wheel + 0.03, -a], [k.wheel * 2.35, 0.05, k.wheel * 2.35], 0x101112, [0, 0, Math.PI / 2]);
        }
        bit(BOX, [d * k.wide * 0.36, h, -front + 0.09], [0.3, 0.15, 0.06], 0xdfe6ea); bit(BOX, [d * k.wide * 0.42, h + 0.05, front - 0.1], [0.14, 0.24, 0.06], 0xa01818);
        bit(BOX, [d * (k.wide / 2 + 0.08), belt + 0.05, -k.glass[1][0] + 0.12], [0.16, 0.12, 0.08], 0x1c1e20);
        const span = k.glass[3][0] - k.glass[2][0];
        for (const f of kind === "van" ? [0.02, 0.27, 0.52, 0.8] : [0.05, 0.5]) bit(BOX, [d * (k.wide / 2 - 0.08), (belt + top) / 2, -(k.glass[2][0] + span * f)], [0.05, top - belt, 0.07], 0x26292b);
        bit(BOX, [d * (k.wide / 2 + 0.002), belt - 0.16, -(k.axles[0] * 0.3)], [0.02, 0.03, 0.14], 0x33373a);
      }
      bit(BOX, [0, h - 0.02, -front + 0.08], [k.wide * 0.42, 0.13, 0.05], 0x1b1d1f);
      bit(BOX, [0, 0.42, -front + 0.07], [k.wide * 0.92, 0.2, 0.12], 0x2a2c2e); bit(BOX, [0, 0.42, front - 0.07], [k.wide * 0.92, 0.2, 0.12], 0x2a2c2e);
      for (const z of [-front - 0.0, front + 0.0]) bit(BOX, [0, 0.46, z], [0.46, 0.11, 0.02], 0xe6c21c);
      if (kind === "jeep") bit(TUBE, [0.1, 0.95, front], [0.66, 0.2, 0.66], 0x17181a, [Math.PI / 2, 0, 0]);
      if (kind === "pickup") for (const d of [-1, 1]) bit(BOX, [d * (k.wide / 2 - 0.1), 1.12, 1.3], [0.05, 0.05, 2], 0x7a8084);
      const groups: [T.Mesh, boolean][] = [[paint.mesh(shiny), true], [new T.Mesh(side(k.glass, k.wide - 0.14, 0.04), glass), false], [parts.mesh(trim), false]];
      models.push({ kind, long: k.long, wide: k.wide, colours: k.colours, parts: groups });
    }
    return models;
}
