import * as T from "three";
import { snow } from "./snow";
import { clamp, random, type House, type StreetsFile, type TownFile } from "../data";
import { BOX, Heap } from "./bazaar";
import { detail, type Ground } from "./ground";
import type { Route } from "./route";
import type { Streets } from "./streets";
import { facadePicture, railPicture, slatePicture, tinPicture } from "./textures";

const NEARBY = [1200, 700, 450], RUN = 250;                      // metres from which river stones are drawn; stones drawn together
const CELL = 256, STOREY = 3, BAY = 3;
type V = [number, number, number];

/** Flat faces with their own corner of a picture, gathered into one mesh. Corners go clockwise as seen from the side that shows. */
class Shell {
  private readonly pos: number[] = []; private readonly nor: number[] = []; private readonly uv: number[] = []; private readonly col: number[] = []; private readonly ids: number[] = [];
  private readonly a = new T.Vector3(); private readonly b = new T.Vector3(); private readonly c = new T.Color();
  quad(p: V[], uv: [number, number][], colour: T.ColorRepresentation) {
    const at = this.pos.length / 3;
    this.a.set(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]); this.b.set(p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]);
    this.b.cross(this.a).normalize(); this.c.set(colour);
    p.forEach((q, i) => { this.pos.push(...q); this.nor.push(this.b.x, this.b.y, this.b.z); this.uv.push(...uv[i]); this.col.push(this.c.r, this.c.g, this.c.b); });
    this.ids.push(at, at + 2, at + 1);
    if (p.length > 3) this.ids.push(at, at + 3, at + 2);
  }
  mesh(m: T.Material): T.Mesh {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.pos, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2)); g.setAttribute("color", new T.Float32BufferAttribute(this.col, 3)); g.setIndex(this.ids);
    const o = new T.Mesh(g, m);
    o.castShadow = o.receiveShadow = true;
    return o;
  }
}

// Rows of the facade picture.
const BRICK = 0, PLASTER = 1, STONE = 2, PLANK = 3, TIMBER = 4, ROWS = 5;

/** Manali's houses, hotels, temples, rivers and the steel bridge. Footprints are the map's; looks follow photos and street videos of each quarter. */
export class Town {
  readonly group = new T.Group();
  private readonly far: { e: number; n: number; o: T.Object3D }[] = [];
  /** Points along the middle of every bridge. */
  private readonly decks: { e: number; n: number; h: number; half: number }[] = [];
  private readonly stones: { e: number; n: number; o: T.Object3D }[] = [];
  private readonly foam = { value: 0 };

  constructor(town: TownFile, file: StreetsFile, streets: Streets, private readonly ground: Ground, noise: T.Texture) {
    const wall = new T.MeshStandardMaterial({ map: facadePicture(), vertexColors: true, roughness: 0.9 });
    const tin = new T.MeshStandardMaterial({ map: tinPicture(), vertexColors: true, roughness: 0.5, metalness: 0.2, side: T.DoubleSide });
    const slate = new T.MeshStandardMaterial({ map: slatePicture(), vertexColors: true, roughness: 0.95, side: T.DoubleSide });
    const rail = new T.MeshStandardMaterial({ map: railPicture(), vertexColors: true, alphaTest: 0.5, side: T.DoubleSide, roughness: 0.7 });
    const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    const cells = new Map<string, House[]>();
    for (const h of town.houses) { const key = `${Math.floor(h.e / CELL)},${Math.floor(h.n / CELL)}`; cells.set(key, [...(cells.get(key) ?? []), h]); }
    for (const [key, list] of cells) {
      const [e, n] = key.split(",").map((v) => Number(v) * CELL), holder = new T.Group();
      const kit = { wall: new Shell(), tin: new Shell(), slate: new Shell(), rail: new Shell(), solid: new Heap() };
      list.forEach((h) => this.house(h, h.e - e, h.n - n, kit));
      holder.position.set(e, 0, -n);
      holder.add(kit.wall.mesh(wall), kit.tin.mesh(tin), kit.slate.mesh(slate), kit.rail.mesh(rail), kit.solid.mesh(paint));
      this.group.add(holder); this.far.push({ e: e + CELL / 2, n: n + CELL / 2, o: holder });
    }
    for (const m of town.marks) if (m.kind === "hadimba") this.hadimba(m, tin, paint);
    file.streets.forEach((s, k) => { for (const b of s.bridges) if (b.style === "truss") this.truss(streets.ways[k + 1], b, paint); });
    for (const w of streets.ways) for (const b of w.file.segments) if (b.bridge) for (let at = b.from_m - 6; at < b.to_m + 6; at += 3) { const { e, n, h, half } = w.at(clamp(at, 0, w.length)); this.decks.push({ e, n, h, half }); }
    for (const r of file.rivers) this.river(r, noise);
  }

  private house(h: House, x: number, y: number, kit: { wall: Shell; tin: Shell; slate: Shell; rail: Shell; solid: Heap }) {
    const r = random(Math.round(h.e * 17 + h.n * 5)), pick = <X,>(list: X[]) => list[Math.floor(r() * list.length)];
    const s = Math.sin(h.yaw), c = Math.cos(h.yaw), w = h.width, d = h.depth, y0 = h.floor, top = y0 + h.levels * STOREY;
    // Local: +x along the front, +z towards the street.
    const at = (a: number, up: number, z: number): V => [x + a * c + z * s, up, -(y - a * s + z * c)];
    const m = new T.Matrix4(), turn = new T.Matrix4().makeBasis(new T.Vector3(c, 0, s), new T.Vector3(0, 1, 0), new T.Vector3(-s, 0, c)).setPosition(x, 0, -y);
    const box = (a: number, up: number, z: number, sx: number, sy: number, sz: number, colour: T.ColorRepresentation) =>
      kit.solid.add(BOX, m.makeScale(sx, sy, sz).setPosition(a, up, -z).premultiply(turn), colour);

    const row = h.zone === "village" ? pick([TIMBER, TIMBER, STONE, STONE, BRICK, PLASTER, PLASTER, PLASTER, PLASTER, PLANK]) : h.zone === "bazaar" ? pick([BRICK, BRICK, PLASTER, PLASTER, PLASTER, STONE]) : pick([PLASTER, PLASTER, STONE, STONE, BRICK, PLANK]);
    const tint = new T.Color(row === PLASTER ? pick([0xffffff, 0xf6e7bd, 0xf1cfa2, 0xc9dc86, 0xe9b7a0, 0xbfd9d6, 0xffffff, 0xf3d777]) : row === PLANK ? pick([0x6fa8d6, 0xc99a62, 0x9fc7a4, 0xb9875a]) : 0xffffff).multiplyScalar(0.86 + r() * 0.14);
    const upper = h.levels > 2 && r() < 0.35 ? pick([PLASTER, PLANK, BRICK]) : row;
    const cell = (col: number, line: number): [number, number][] => {
      const a = col / 4 + 0.004, b = (col + 1) / 4 - 0.004, lo = 1 - (line + 1) / ROWS + 0.003, hi = 1 - line / ROWS - 0.003;
      return [[a, lo], [b, lo], [b, hi], [a, hi]];
    };
    const face = (from: [number, number], to: [number, number], front: boolean) => {
      const long = Math.hypot(to[0] - from[0], to[1] - from[1]), bays = Math.max(1, Math.round(long / BAY));
      for (let l = 0; l < h.levels; l++) for (let i = 0; i < bays; i++) {
        const u = i / bays, v = (i + 1) / bays, p = (t: number): [number, number] => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t], a = p(u), b = p(v), lo = y0 + l * STOREY;
        const col = front ? (l ? (i % 2 && r() < 0.7 ? 2 : r() < 0.5 ? 1 : 0) : pick([0, 2, 3])) : r() < 0.45 ? 3 : 0;
        kit.wall.quad([at(a[0], lo, a[1]), at(b[0], lo, b[1]), at(b[0], lo + STOREY, b[1]), at(a[0], lo + STOREY, a[1])], cell(col, l && l === h.levels - 1 ? upper : row), tint);
      }
      // Stone footing down to the lowest ground.
      const n = Math.max(1, Math.round(long / 3)), drop = y0 - h.low + 0.7;
      if (drop > 0.05) for (let i = 0; i < n; i++) for (let l = 0; l < drop; l += STOREY) {
        const p = (t: number): [number, number] => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t], a = p(i / n), b = p((i + 1) / n), hi = y0 - l, lo = Math.max(y0 - drop, hi - STOREY);
        kit.wall.quad([at(a[0], lo, a[1]), at(b[0], lo, b[1]), at(b[0], hi, b[1]), at(a[0], hi, a[1])], cell(3, STONE), 0xcfc8bc);
      }
    };
    const X = w / 2, Z = d / 2;
    face([-X, Z], [X, Z], true); face([X, Z], [X, -Z], false); face([X, -Z], [-X, -Z], false); face([-X, -Z], [-X, Z], false);

    // Balconies run the whole front on most houses here.
    if (h.levels > 1 && r() < 0.78) {
      const deep = 0.85 + r() * 0.35, edge = pick([0xf2eee4, 0xb23a2e, 0xf2eee4, 0xd9c9a5]), style = h.zone === "village" ? pick([0, 0, 2]) : pick([0, 1, 1, 2]), rc = style === 1 ? 0xffffff : pick([0xd9a45e, 0xb9793f, 0xffffff, 0x8a4f2c]);
      for (let l = 1; l < h.levels; l++) {
        const lo = y0 + l * STOREY, u = Math.max(1, Math.round(w / 1.6)), v0 = 1 - (style + 1) / 3, v1 = 1 - style / 3;
        box(0, lo - 0.04, Z + deep / 2, w, 0.16, deep, 0xd8d3c6); box(0, lo - 0.02, Z + deep, w + 0.04, 0.24, 0.06, edge);
        kit.rail.quad([at(-X, lo + 0.05, Z + deep), at(X, lo + 0.05, Z + deep), at(X, lo + 1, Z + deep), at(-X, lo + 1, Z + deep)], [[0, v0], [u, v0], [u, v1], [0, v1]], rc);
        for (const q of [-X, X]) kit.rail.quad([at(q, lo + 0.05, Z), at(q, lo + 0.05, Z + deep), at(q, lo + 1, Z + deep), at(q, lo + 1, Z)], [[0, v0], [0.6, v0], [0.6, v1], [0, v1]], rc);
        if (h.zone === "village" || r() < 0.4) for (let i = 0; i <= Math.round(w / 3); i++) box(-X + 0.08 + (i * (w - 0.16)) / Math.round(w / 3), lo + STOREY / 2, Z + deep - 0.08, 0.12, STOREY, 0.12, 0x7a4d2b);
      }
    }

    const flat = h.levels > 1 && r() < (h.zone === "bazaar" ? 0.55 : h.zone === "hotels" ? 0.28 : 0.1);
    if (flat) {
      kit.slate.quad([at(-X, top, Z), at(X, top, Z), at(X, top, -Z), at(-X, top, -Z)], [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]], 0xc9c4b8);
      for (const [a, z, sx, sz] of [[0, Z, w, 0.14], [0, -Z, w, 0.14], [X, 0, 0.14, d], [-X, 0, 0.14, d]]) box(a, top + 0.4, z, sx, 0.8, sz, tint);
      for (let i = 0; i < 1 + r() * 2; i++) { const a = (r() - 0.5) * w * 0.6, z = (r() - 0.6) * d * 0.5; box(a, top + 0.5, z, 1.3, 1, 1.3, 0x9b958a); kit.solid.add(DRUM, new T.Matrix4().makeScale(1.15, 1.35, 1.15).setPosition(...at(a, top + 1.65, z)), 0x15171a); }
      if (r() < 0.35) for (const a of [-X + 0.2, X - 0.2]) for (const z of [-Z + 0.2, Z - 0.2]) box(a, top + 0.9, z, 0.25, 1.9, 0.25, 0xa19c90);
    } else {
      const old = h.zone === "village" && (row === TIMBER || r() < 0.3), kind = old ? kit.slate : kit.tin, colour = old ? 0xffffff : pick([0x3f9a6b, 0x2f8f86, 0xb8453a, 0xa8adb0, 0x3d6fa8, 0xc7cbcc, 0xc27b86]);
      const over = 0.9, along = w >= d, L = (along ? X : Z) + over * 0.7, B = (along ? Z : X) + over, half = along ? Z : X, rise = B * (old ? 0.5 : 0.55), eave = top - over * (rise / B) * 0.6 + 0.02;
      const g = (a: number, up: number, b: number) => along ? at(a, up, b) : at(b, up, -a);
      for (const q of [-1, 1]) {
        const p: V[] = [g(-L * q, eave, B * q), g(L * q, eave, B * q), g(L * q, eave + rise, 0), g(-L * q, eave + rise, 0)], u = (2 * L) / 3;
        kind.quad(p, [[0, 0], [u, 0], [u, 1.4], [0, 1.4]], colour);
        const end = (along ? X : Z) * q, peak = eave + rise * (1 - 0.02);
        kit.wall.quad([g(end, top, half * q), g(end, top, -half * q), g(end, peak, 0)], [[0.8, 0.22], [0.95, 0.22], [0.87, 0.38]], 0xd8a56c);
      }
      if (!old && r() < 0.4) kit.solid.add(DRUM, new T.Matrix4().makeScale(1, 1.2, 1).setPosition(...at(X + 0.7, top - 1.2, -Z + 1)), 0x15171a);
    }
  }

  /** Hadimba Temple: three square timber roofs, one above the other, and a cone on top. */
  private hadimba(m: { e: number; n: number; h: number }, tin: T.Material, paint: T.Material) {
    const heap = new Heap(), roof = new Shell(), a = new T.Matrix4(), node = new T.Group();
    const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number, c: number) => heap.add(BOX, a.makeScale(sx, sy, sz).setPosition(x, y, z), c);
    box(0, -0.6, 0, 19, 3, 19, 0x8d877b); box(0, 1.3, 0, 15.5, 0.8, 15.5, 0x9a9386);
    box(0, 3.4, 0, 8, 4.6, 8, 0xcabfa6); box(0, 3, 4.05, 2.1, 2.6, 0.2, 0x2f2118);
    for (let i = 0; i <= 5; i++) for (const q of [-1, 1]) { const u = -6.6 + i * 2.64; box(u, 3.4, q * 6.6, 0.34, 3.8, 0.34, 0x5a4230); box(q * 6.6, 3.4, u, 0.34, 3.8, 0.34, 0x5a4230); }
    box(0, 7.6, 0, 6.4, 3, 6.4, 0x4c3728); box(0, 10.9, 0, 4, 2.4, 4, 0x4c3728);
    for (const [wide, inner, lo, hi] of [[8.6, 3.5, 5, 7.6], [6, 2.2, 8.4, 10.6], [4, 0.9, 11.6, 13.4]]) for (let k = 0; k < 4; k++) {
      const c = Math.cos((k * Math.PI) / 2), s = Math.sin((k * Math.PI) / 2), p = (x: number, y: number, z: number): V => [x * c + z * s, y, -x * s + z * c];
      roof.quad([p(-wide, lo, wide), p(wide, lo, wide), p(inner, hi, inner), p(-inner, hi, inner)], [[0, 0], [wide * 1.1, 0], [wide * 1.1, 1.5], [0, 1.5]], 0x8a7a66);
    }
    heap.add(new T.CylinderGeometry(0.05, 1.7, 2.6, 20), a.makeTranslation(0, 14.5, 0), 0xb9b6ac);
    node.position.set(m.e, m.h, -m.n); node.rotation.y = -0.35;
    node.add(heap.mesh(paint), roof.mesh(tin));
    this.group.add(node);
  }

  /** A rust-red steel truss bridge. */
  private truss(way: Route, b: { from_m: number; to_m: number }, paint: T.Material) {
    const heap = new Heap(), a = Math.max(0, b.from_m), z = Math.min(way.length, b.to_m), o = way.at((a + z) / 2), n = Math.max(6, Math.round((z - a) / 2.4)), RED = 0x7c352b;
    const spot = (s: number, side: number, up: number) => { const q = way.at(s), x = side * (q.half + 0.3); return new T.Vector3(q.e + q.tn * x - o.e, q.h + up, -(q.n - q.te * x - o.n)); };
    const beam = (p: T.Vector3, q: T.Vector3, w: number, h: number, c: number) => {
      const v = q.clone().sub(p), l = v.length();
      const m = new T.Matrix4().lookAt(new T.Vector3(), v, new T.Vector3(0, 1, 0)).scale(new T.Vector3(w, h, l)).setPosition(p.clone().add(q).multiplyScalar(0.5));
      heap.add(BOX, m, c);
    };
    for (const side of [-1, 1]) {
      const s = (i: number) => a + ((z - a) * i) / n, tall = 1.75;
      for (let i = 0; i < n; i++) {
        beam(spot(s(i), side, -0.25), spot(s(i + 1), side, -0.25), 0.26, 0.34, RED);
        if (i > 0 && i < n - 1) beam(spot(s(i), side, tall), spot(s(i + 1), side, tall), 0.28, 0.26, RED);
        if (i > 0) beam(spot(s(i), side, -0.2), spot(s(i), side, tall), 0.16, 0.16, RED);
        const up = i % 2 === 0;
        if (i > 0 && i < n - 1) beam(spot(s(i), side, up ? 0 : tall), spot(s(i + 1), side, up ? tall : 0), 0.13, 0.15, RED);
      }
      for (const [low, high] of [[0, 1], [n, n - 1]]) {                                        // sloping ends with white and black warning bands
        const p = spot(s(low), side, 0), q = spot(s(high), side, tall);
        for (let k = 0; k < 7; k++) beam(p.clone().lerp(q, k / 7), p.clone().lerp(q, (k + 1) / 7), 0.32, 0.28, k % 2 ? 0xe9e6dc : 0x1b1c1e);
      }
    }
    for (let i = 0; i <= n; i++) beam(spot(a + ((z - a) * i) / n, -1, -0.5), spot(a + ((z - a) * i) / n, 1, -0.5), 0.2, 0.36, RED);
    const mesh = heap.mesh(paint);
    mesh.position.set(o.e, 0, -o.n);
    this.group.add(mesh);
  }

  /** Fast white water over boulders. */
  private river(r: StreetsFile["rivers"][number], noise: T.Texture) {
    const pos: number[] = [], flow: number[] = [], ids: number[] = [], [oe, on] = r.points[0], half = r.width / 2 + 1.6;
    r.points.forEach(([e, n, h], i) => {
      const a = r.points[Math.max(0, i - 1)], b = r.points[Math.min(r.points.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (b[1] - a[1]) / l, y = -(b[0] - a[0]) / l;
      for (let k = 0; k < 5; k++) { const q = (k / 2 - 1) * half; pos.push(e + x * q - oe, h + 0.75, -(n + y * q - on)); flow.push(q, i * 4); }
      if (i) for (let k = 0; k < 4; k++) { const p = (i - 1) * 5 + k, q = i * 5 + k; ids.push(p, p + 1, q, p + 1, q + 1, q); }
    });
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("flow", new T.Float32BufferAttribute(flow, 2)); g.setIndex(ids); g.computeVertexNormals();
    const m = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, side: T.DoubleSide });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uNoise: { value: noise }, uTime: this.foam });
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 flow; varying vec2 vFlow;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvFlow = flow;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vFlow; uniform sampler2D uNoise; uniform float uTime;")
        .replace("#include <map_fragment>", `
          // Slow, large shapes bend the small ones and make rapids and calm pools, so no pattern repeats when seen from above.
          vec4 c = texture2D(uNoise, vec2(vFlow.x / 71., vFlow.y / 163.)), d = texture2D(uNoise, vec2(vFlow.x / 29. + c.g, vFlow.y / 57. - uTime * .02));
          vec4 a = texture2D(uNoise, vec2(vFlow.x / 9. + c.r * 1.7, vFlow.y / 34. + d.g * .6 - uTime * .11)), b = texture2D(uNoise, vec2(vFlow.x / 2.6 + a.r * .4 + d.r * 1.9, vFlow.y / 8. + c.b * 2.3 - uTime * .33));
          float white = smoothstep(.42, .72, a.g * .5 + b.r * .55 + (c.r + d.g - 1.) * .55);
          diffuseColor.rgb = mix(vec3(.17, .25, .25), vec3(.80, .85, .86), white);`);
    };
    const water = new T.Mesh(g, m);
    water.position.set(oe, 0, -on); water.receiveShadow = true; this.group.add(water);
    const rand = random(r.points.length), rocks: T.Matrix4[] = [], q = new T.Quaternion(), e3 = new T.Euler();
    for (let i = 2; i < r.points.length - 2; i++) for (let k = 0; k < 5; k++) {
      const [e, n, h] = r.points[i], edge = rand() < 0.7, x = (edge ? (rand() < 0.5 ? -1 : 1) * (half - 2 + rand() * 4.5) : (rand() - 0.5) * half), b = r.points[i + 1], l = Math.hypot(b[0] - e, b[1] - n) || 1, size = 0.5 + rand() ** 3 * 3.4;
      const z = rand() * 4;
      const x3 = e + ((b[1] - n) / l) * x + ((b[0] - e) / l) * z - oe, y3 = h + 0.4 + size * 0.12, z3 = -(n - ((b[0] - e) / l) * x + ((b[1] - n) / l) * z - on);
      if (this.decks.some((d) => y3 + size * 0.5 > d.h - 1 && Math.hypot(d.e - oe - x3, on - d.n - z3) < d.half + 0.8 + size * 0.6)) continue;      // no stone stands up through a bridge
      rocks.push(new T.Matrix4().compose(new T.Vector3(x3, y3, z3), q.setFromEuler(e3.set(rand() * 3, rand() * 6, rand() * 3)), new T.Vector3(size * 1.3, size, size)));
    }
    const shape = new T.IcosahedronGeometry(0.5, 1), coat = snow.cover(new T.MeshStandardMaterial({ map: this.ground.rock.rock, roughness: 1, flatShading: true }), { from: 0.3, to: 0.6 }), tone = new T.Color(), mid = new T.Vector3();
    for (let from = 0; from < rocks.length; from += RUN) {
      const run = rocks.slice(from, from + RUN), stone = new T.InstancedMesh(shape, coat, run.length);
      run.forEach((v, i) => { stone.setMatrixAt(i, v); stone.setColorAt(i, tone.setScalar(1.5 + ((from + i) * 0.37 % 1) * 0.9)); });
      stone.position.copy(water.position); stone.castShadow = stone.receiveShadow = true; stone.computeBoundingSphere();
      mid.setFromMatrixPosition(run[run.length >> 1]);
      this.stones.push({ e: oe + mid.x, n: on - mid.z, o: stone }); this.group.add(stone);
    }
  }

  update(time: number, e: number, n: number) {
    this.foam.value = time % 1000;
    for (const f of this.far) f.o.visible = Math.hypot(f.e - e, f.n - n) < [2600, 1300, 750][detail.level];
    for (const f of this.stones) f.o.visible = Math.hypot(f.e - e, f.n - n) < NEARBY[detail.level];
  }
}

const DRUM = new T.CylinderGeometry(0.5, 0.5, 1, 14);
