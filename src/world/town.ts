import * as T from "three";
import { snow } from "./snow";
import { clamp, random, type BazaarFile, type Features, type House, type StreetsFile, type TownFile } from "../data";
import { BOX, Heap } from "./bazaar";
import { Cells, type Cell } from "./cells";
import { detail, type Ground } from "./ground";
import { house, Kit } from "./house";
import { landmark } from "./landmarks";
import { dusk } from "./sky";
import type { Route } from "./route";
import type { Streets } from "./streets";
import { facadePicture, railPicture, slatePicture, tilePicture, tinPicture } from "./textures";

const NEARBY = [1200, 700, 450], RUN = 250;                      // metres from which river stones are drawn; stones drawn together
const CELL = 256, SPAN = 16;
const deck = (e: number, n: number) => Math.floor(e / SPAN) * 65536 + Math.floor(n / SPAN);

/** Manali's houses, hotels, temples, rivers and the steel bridge. Footprints are the map's; looks are in house.ts. */
export class Town {
  readonly group = new T.Group();
  private readonly houses: Cells;
  /** Points along the middle of every bridge. */
  private readonly decks = new Map<number, { e: number; n: number; h: number; half: number }[]>();
  private readonly stones: { e: number; n: number; o: T.Object3D }[] = [];
  private readonly foam = { value: 0 };

  constructor(town: TownFile, file: StreetsFile, streets: Streets, private readonly ground: Ground, noise: T.Texture, features: Features, shops: BazaarFile["shops"]) {
    const white = (m: T.MeshStandardMaterial) => snow.cover(m, { up: "abs(normalize(vSnowUp).y)" });
    const wall = new T.MeshStandardMaterial({ map: facadePicture(), vertexColors: true, roughness: 0.9 });
    // Windows light up one room after another as it gets dark. The shader reads a second picture, of the glass alone, and only then.
    wall.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uGlass: { value: facadePicture().userData.glass }, uDark: dusk });
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float room; varying float vRoom;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRoom = room;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vRoom; uniform sampler2D uGlass; uniform float uDark;")
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          if (uDark > .05) {
            float home = smoothstep(vRoom, vRoom + .03, uDark * .55), warm = fract(vRoom * 57.3);
            totalEmissiveRadiance += home * texture2D(uGlass, vMapUv).r * mix(vec3(1., .43, .13), vec3(1., .72, .42), warm) * (.45 + .75 * fract(vRoom * 131.7)) * (1. + min(length(vViewPosition) / 250., 1.5));
          }`);
    };
    const tin = white(new T.MeshStandardMaterial({ map: tinPicture(), vertexColors: true, roughness: 0.5, metalness: 0.2, side: T.DoubleSide }));
    const slate = white(new T.MeshStandardMaterial({ map: slatePicture(), vertexColors: true, roughness: 0.95, side: T.DoubleSide }));
    const tile = new T.MeshStandardMaterial({ map: tilePicture(), vertexColors: true, roughness: 0.9, side: T.DoubleSide });
    const rail = new T.MeshStandardMaterial({ map: railPicture(), vertexColors: true, alphaTest: 0.5, side: T.DoubleSide, roughness: 0.7 });
    const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    const dress = (kit: Kit) => ([[kit.wall, wall], [kit.tin, tin], [kit.slate, slate], [kit.tile, tile], [kit.rail, rail], [kit.solid, paint]] as const).filter(([part]) => part.size).map(([part, m]) => part.mesh(m));
    const cells = new Map<string, House[]>();
    for (const h of squeeze([...town.houses, ...roadside(features, shops, streets.region.land === "ghats")], streets.ways)) { const key = `${Math.floor(h.e / CELL)},${Math.floor(h.n / CELL)}`; cells.set(key, [...(cells.get(key) ?? []), h]); }
    this.houses = new Cells([...cells].map(([key, list]): Cell => {
      const [e, n] = key.split(",").map((v) => Number(v) * CELL);
      return { e: e + CELL / 2, n: n + CELL / 2, *build() {
        const holder = new T.Group(), kit = new Kit();
        for (const h of list) { house(h, h.e - e, h.n - n, kit); yield; }
        holder.position.set(e, 0, -n);
        holder.add(...dress(kit));
        return holder;
      } };
    }), (o) => o.traverse((m) => { if (m instanceof T.Mesh) m.geometry.dispose(); }));
    this.group.add(this.houses.group);
    for (const m of town.marks) { const o = landmark(m, dress); if (o) this.group.add(o); }
    file.streets.forEach((s, k) => { for (const b of s.bridges) if (b.style === "truss") this.truss(streets.ways[k + 1], b, paint); });
    for (const w of streets.ways) for (const b of w.file.segments) if (b.bridge) for (let at = b.from_m - 6; at < b.to_m + 6; at += 3) { const { e, n, h, half } = w.at(clamp(at, 0, w.length)); const key = deck(e, n), had = this.decks.get(key); if (had) had.push({ e, n, h, half }); else this.decks.set(key, [{ e, n, h, half }]); }
    for (const r of file.rivers) this.river(r, noise);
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

  /** A bridge passes over this point, lower than top. */
  private crossed(e: number, n: number, top: number, room: number): boolean {
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) if (this.decks.get(deck(e + a * SPAN, n + b * SPAN))?.some((d) => top > d.h - 1 && Math.hypot(d.e - e, d.n - n) < d.half + room)) return true;
    return false;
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
      if (this.crossed(x3 + oe, on - z3, y3 + size * 0.5, 0.8 + size * 0.6)) continue;      // no stone stands up through a bridge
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

  /** Returns true once the houses in sight stand. */
  update(time: number, e: number, n: number, hurry: boolean): boolean {
    this.foam.value = time % 1000;
    for (const f of this.stones) f.o.visible = Math.hypot(f.e - e, f.n - n) < NEARBY[detail.level];
    return this.houses.update(e, n, [2600, 1300, 750][detail.level], hurry);
  }
}

/** Mark the houses with a road right at the wall: what stands out from those would hit a rider. */
export function squeeze(houses: House[], ways: Route[]): House[] {
  const size = 48, cells = new Map<string, House[]>();
  for (const h of houses) for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) {
    const key = `${Math.floor(h.e / size) + i},${Math.floor(h.n / size) + j}`, had = cells.get(key);
    if (had) had.push(h); else cells.set(key, [h]);
  }
  for (const way of ways) way.file.points.forEach(([e, n, up], i) => {
    for (const h of cells.get(`${Math.floor(e / size)},${Math.floor(n / size)}`) ?? []) {
      if (h.tight || up > h.high + 12 || up < h.low - 6) continue;
      const s = Math.sin(h.yaw), c = Math.cos(h.yaw), de = e - h.e, dn = n - h.n;
      h.tight = Math.hypot(Math.max(0, Math.abs(de * c - dn * s) - h.width / 2), Math.max(0, Math.abs(de * s + dn * c) - h.depth / 2)) < way.half(i * way.step) + 1.6;
    }
  });
  return houses;
}

/** The map's buildings along the roads out of town, as houses that face the road or their own shop door. */
export function roadside(f: Features, shops: BazaarFile["shops"], ghats = false): House[] {
  return f.buildings.map(([e, n, long, deep, angle, levels, low, high, yaw]) => {
    const reach = Math.hypot(long, deep) / 2 + 1, door = shops.find((s) => !s.depth && Math.abs(s.e - e) < reach && Math.abs(s.n - n) < reach && Math.hypot(s.e - e, s.n - n) < reach), face = door?.yaw ?? yaw;
    const across = Math.abs(Math.sin(face) * Math.cos(angle) + Math.cos(face) * Math.sin(angle)) > 0.7, area = long * deep;      // the front looks along the footprint's long side
    // On a slope the house starts low, at its shop door if it has one, and has more storeys on the side of the valley.
    const floor = door ? door.h : Math.min(high, low + 2.5), more = Math.max(0, Math.round((high - floor) / 3));
    return { e, n, yaw: face, width: across ? deep : long, depth: across ? long : deep, low, high, floor, levels: Math.min(7, (levels || (area < 60 ? 1 : area < 180 ? 2 : 3)) + more), zone: area > 260 ? (ghats ? "kodagu_town" : "hotels") : ghats ? "kodagu" : "village", shop: !!door, generated: false };
  });
}
