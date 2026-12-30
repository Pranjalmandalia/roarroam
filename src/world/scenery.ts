import * as T from "three";
import { snow } from "./snow";
import { clamp, mix, random, type Features } from "../data";
import { coffee, grows, LOW, pepper, TREE, trees } from "./ghats";
import { detail, Ground, TILE, type Tile } from "./ground";
import type { Streets } from "./streets";
import { branchPicture, broadleafPicture, coniferPicture, grassPicture, leafPicture } from "./textures";

interface Plant { e: number; n: number; y: number; size: number; turn: number; kind: number; tint: number; /** The lie of the land under a square of coffee. */ east?: number; north?: number }
/** One sort of tree: picture and its shape, which full model it has, how wide and tall its trunk is, how far it leans. */
interface Sort { picture: T.Material; shape: T.BufferGeometry; close: number; stem: [number, number]; lean: number }
const NEAR = 95;             // trees closer than this are drawn as full models
const GRASS_CELL = 8, GRASS_VIEW = 40, GRASS_MAX = 24000;

function cards(list: { at: [number, number, number]; w: number; h: number; ry: number; rx?: number; rz?: number }[], up = 0.75): T.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], ids: number[] = [], v = new T.Vector3(), m = new T.Matrix4(), e = new T.Euler();
  list.forEach((c, i) => {
    m.makeRotationFromEuler(e.set(c.rx ?? 0, c.ry, c.rz ?? 0, "YXZ"));
    for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
      v.set(x * c.w, y * c.h, 0).applyMatrix4(m);
      pos.push(v.x + c.at[0], v.y + c.at[1], v.z + c.at[2]);
      const o = new T.Vector3(v.x + c.at[0], 0, v.z + c.at[2]).normalize().multiplyScalar(1 - up).add(new T.Vector3(0, up, 0)).normalize();
      nor.push(o.x, o.y, o.z); uv.push(x + 0.5, y + 0.5);
    }
    ids.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(ids);
  return g;
}


/** Trees, bushes, boulders and grass, placed from the land cover map; streams from OpenStreetMap. */
export class Scenery {
  readonly group = new T.Group();
  private readonly plants = new Map<Tile, Plant[]>();
  private readonly coffee = new Map<Tile, Plant[]>();
  private readonly sorts: Sort[];
  private readonly ghats: boolean;
  private readonly vine?: T.InstancedMesh;
  private readonly rows?: { shape: T.BufferGeometry; mat: T.Material };
  private readonly cross = cards([0, 1, 2].map((i) => ({ at: [0, 0.5, 0], w: 0.5, h: 1, ry: (i * Math.PI) / 3 })), 0.6);
  private readonly wide = cards([0, 1, 2].map((i) => ({ at: [0, 0.5, 0], w: 1, h: 1, ry: (i * Math.PI) / 3 })), 0.6);
  private readonly bushShape: T.BufferGeometry;
  private readonly rockShapes: T.BufferGeometry[] = [];
  private readonly pebbles: T.BufferGeometry[] = [0, 1, 2].map((k) => {                    // loose stones: 20 faces are enough
    const g = new T.IcosahedronGeometry(0.5, 0), p = g.attributes.position, r = random(k + 70), jog = new Map<string, number[]>();
    for (let i = 0; i < p.count; i++) {
      const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(2)).join();
      if (!jog.has(key)) jog.set(key, [0.9 + r() * 0.8, 0.55 + r() * 0.5, 0.7 + r() * 0.6]);
      const q = jog.get(key)!;
      p.setXYZ(i, p.getX(i) * q[0], p.getY(i) * q[1], p.getZ(i) * q[2]);
    }
    g.computeVertexNormals();
    return g;
  });
  private readonly rockMat: T.MeshStandardMaterial;
  private readonly bushMat: T.MeshStandardMaterial;
  private readonly close: { trunk: T.InstancedMesh; leaf: T.InstancedMesh }[] = [];
  private readonly grass: T.InstancedMesh;
  private grassAt = "";
  private readonly patches = new Map<string, { at: Float32Array; color: Float32Array }>();
  private treesAt = new T.Vector2(1e9, 0);
  private readonly eye = { value: new T.Vector3() };

  constructor(private readonly ground: Ground, private readonly route: Pick<Streets, "clearance" | "region">, features: Features) {
    const leafy = (map: T.Texture, fade: boolean) => {
      const m = new T.MeshStandardMaterial({ map, alphaTest: 0.42, side: T.DoubleSide, roughness: 1 });
      m.onBeforeCompile = (s) => {
        if (fade) {
          s.uniforms.uEye = this.eye;
          s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform vec3 uEye;")
            .replace("#include <project_vertex>", `#ifdef USE_INSTANCING
              if (distance((modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xz, uEye.xz) < ${NEAR.toFixed(1)}) transformed *= 0.;
              #endif
              #include <project_vertex>`);
        }
        // A tree drawn as a picture has no shadows of its own: darken it towards the foot and the edges, as the full models are.
        if (fade) s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb *= vec3(.94, 1.05, .86) * mix(.32, .78, vMapUv.y * vMapUv.y * .5 + vMapUv.y * .5) * (1. - .35 * abs(vMapUv.x * 2. - 1.));");
        // Leaves are lit by their outward direction on both faces, and glow a little when lit from behind.
        s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;");
      };
      m.customProgramCacheKey = () => "leaf" + fade;
      return snow.cover(m, { up: "1.", share: "(.8 * smoothstep(.38, .62, texture2D(uSnowNoise, vMapUv * 1.3 + vSnowAt.xz / 90.).b))" });
    };
    this.ghats = route.region.land === "ghats";
    const wild = this.ghats ? trees() : undefined;
    this.sorts = wild ? wild.map((t, i) => ({ picture: leafy(t.map, true), shape: this.cross.clone().scale(t.wide * 2, 1, t.wide * 2), close: i && i - 1, stem: t.stem, lean: t.lean ?? 0 }))
      : [...[1, 2].map(coniferPicture), ...[3, 4].map(broadleafPicture)].map((t, i) => ({ picture: leafy(t, true), shape: i < 2 ? this.cross : this.wide, close: i < 2 ? 0 : 1, stem: i < 2 ? [1, 1] : [0.9, 0.6], lean: 0 }));
    this.bushMat = leafy(wild ? leafPicture(98, 0.8) : leafPicture(), false);
    if (wild) this.rows = { shape: cards(coffee(detail.light), 0.7), mat: Object.assign(leafy(leafPicture(112, 0.62, 6.5), false), { roughness: 0.55 }) };

    let r = random(5);
    this.bushShape = cards(Array.from({ length: 11 }, () => {
      const a = r() * 6.28, q = r() * 0.38;
      return { at: [Math.cos(a) * q, 0.2 + r() * 0.4, Math.sin(a) * q] as [number, number, number], w: 0.7, h: 0.6, ry: r() * 6.28, rx: (r() - 0.5) * 0.8 };
    }));
    for (let k = 0; k < 6; k++) {
      const g = new T.IcosahedronGeometry(0.5, k < 3 || detail.light ? 1 : 3), p = g.attributes.position, seed = random(k + 40);
      const cut = Array.from({ length: 9 }, () => ({ n: new T.Vector3(seed() - 0.5, (seed() - 0.5) * 1.4, seed() - 0.5).normalize(), d: 0.2 + seed() * 0.16 })), v = new T.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        for (const c of cut) { const o = v.dot(c.n) - c.d; if (o > 0) v.addScaledVector(c.n, -o); }
        p.setXYZ(i, v.x * 1.5, v.y, v.z * 1.15);
      }
      g.computeVertexNormals();
      this.rockShapes.push(g);
    }
    // Boulders wear the same rock as the cliffs, laid on from three sides.
    this.rockMat = new T.MeshStandardMaterial({ roughness: 1, flatShading: true });
    this.rockMat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uRock: { value: ground.rock.rock }, uShape: { value: ground.rock.shape } });
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vOwn; varying vec3 vSide;")
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          vSide = normal; vOwn = position;
          #ifdef USE_INSTANCING
          vOwn = position * vec3(length(instanceMatrix[0]), length(instanceMatrix[1]), length(instanceMatrix[2])) + fract(instanceMatrix[3].xyz * .37) * 9.;
          #endif`);
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vOwn; varying vec3 vSide; uniform sampler2D uRock, uShape;")
        .replace("#include <map_fragment>", `
          vec3 k = pow(abs(normalize(vSide)), vec3(6.)); k /= k.x + k.y + k.z;
          const vec2 BED = vec2(18., 9.) * .45;
          vec3 stone = texture2D(uRock, vOwn.zy / BED).rgb * k.x + texture2D(uRock, vOwn.xz / BED).rgb * k.y + texture2D(uRock, vOwn.xy / BED).rgb * k.z;
          vec3 dent = texture2D(uShape, vOwn.zy / BED).rgb * k.x + texture2D(uShape, vOwn.xz / BED).rgb * k.y + texture2D(uShape, vOwn.xy / BED).rgb * k.z;
          diffuseColor.rgb *= mix(stone, vec3(stone.g), .5) * 1.9 + .06;`)
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(dent.r * 2. - 1., dent.g * 2. - 1., dent.r - dent.g, 0.)).xyz * .5);");
    };

    snow.cover(this.rockMat, { from: 0.3, to: 0.6 });

    const trunk = new T.MeshStandardMaterial({ color: 0x4b3e33, roughness: 1 }), stem = new T.CylinderGeometry(0.004, 0.018, 1, 7);
    stem.translate(0, 0.5, 0); stem.scale(1, 0.94, 1);
    r = random(6);
    const fir: Parameters<typeof cards>[0] = [];
    for (let i = 0; i < 20; i++) for (let j = 0; j < 6; j++) {
      const t = i / 20, l = 0.27 * (1 - t) ** 0.8 * (0.7 + r() * 0.45) + 0.03, a = j * 1.047 + i * 0.7 + r() * 0.5, droop = -0.22 - r() * 0.25;
      fir.push({ at: [Math.cos(a) * l * 0.5, 0.13 + t * 0.85 + droop * l * 0.4, -Math.sin(a) * l * 0.5], w: l * 1.08, h: l * 0.72 + 0.02, ry: a, rz: droop, rx: j % 2 ? -1.2 : -0.45 });
    }
    const oak = Array.from({ length: 170 }, () => {
      const a = r() * 6.28, z = r() * 2 - 1, q = Math.sqrt(1 - z * z) * (0.65 + r() * 0.35);
      return { at: [Math.cos(a) * q * 0.36, 0.62 + z * 0.3, Math.sin(a) * q * 0.36] as [number, number, number], w: 0.19, h: 0.18, ry: r() * 6.28, rx: (r() - 0.5) * 1.4 };
    });
    const models: [T.BufferGeometry, T.Material][] = wild ? wild.slice(1).map((t) => [cards(t.cards, 0.5), t.wear === "dark" ? leafy(leafPicture(102, 0.78, 5), false) : t.wear === "pale" ? leafy(leafPicture(96, 1.05, 2.6), false) : leafy(t.wear, false)])
      : [[cards(fir, 0.6), leafy(branchPicture(), false)], [cards(oak, 0.5), this.bushMat]];
    if (wild) {
      trunk.color.set(0xa0967f);
      this.vine = new T.InstancedMesh(cards(pepper(), 0.6), models[0][1], 420);
      this.vine.castShadow = this.vine.receiveShadow = true; this.vine.frustumCulled = false; this.vine.count = 0; this.group.add(this.vine);
    }
    for (const [shape, mat] of models) {
      const a = new T.InstancedMesh(stem, trunk, 420), b = new T.InstancedMesh(shape, mat, 420);
      for (const m of [a, b]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; this.group.add(m); }
      this.close.push({ trunk: a, leaf: b });
    }

    this.grass = new T.InstancedMesh(cards([0, 1].map((i) => ({ at: [0, 0.45, 0], w: 1, h: 1, ry: i * 1.57 })), 0.95), leafy(grassPicture(), false), GRASS_MAX);
    this.grass.frustumCulled = false; this.grass.receiveShadow = true;
    this.group.add(this.grass);
    this.rivers(features); this.lakes(features);
    ground.onLoad = (t) => this.fill(t);
    ground.onDrop = (t) => this.clear(t);
  }

  private fill(t: Tile) {
    const { east, north } = t.info, r = random(Math.abs(east * 7 + north * 13) + 1), list: Plant[] = [];
    const rocks: Plant[] = [], bushes: Plant[] = [], crop: Plant[] = [];
    for (let y = 0; y < TILE; y += 8) for (let x = 0; x < TILE; x += 8) {
      const u = x + r() * 8, v = y + r() * 8, e = east + u, n = north + v, roll = r(), size = r(), pick = r(), turn = r() * 6.28;
      if (!this.ground.mine(e, n)) continue;
      const c = this.ground.coverAt(e, n), h = Ground.sample(t, u, v);
      const slope = Math.hypot(Ground.sample(t, u + 2, v) - h, Ground.sample(t, u, v + 2) - h) / 2;
      const room = this.route.clearance(e, n);
      if (this.ghats) {
        const near = (a: number, b: number) => this.ground.coverAt(e + a, n + b) === 50, p: Plant = { e, n, y: h, size, turn, kind: 0, tint: pick };
        const g = grows({ e, n, h, cover: c, slope, room, built: near(0, 0) || near(20, 0) || near(-20, 0) || near(0, 20) || near(0, -20) }, r);
        if (g.tree) list.push({ ...p, ...g.tree, y: h - 0.3, turn: this.sorts[g.tree.kind].lean ? (turn - 3.14) * 0.12 : turn });
        if (g.bush) bushes.push({ ...p, size: g.bush });
        else if (roll > 0.985 && room > 1.6 && slope < 1) rocks.push({ ...p, size: Math.min(0.3 + size ** 5 * 1.8, room * 0.35) });
        if (g.coffee && room < 7.2) {                                 // a hedge of single bushes along the road
          for (const i of [1.4, 4, 6.6]) for (const j of [1.4, 4, 6.6]) if (this.route.clearance(east + x + i, north + y + j) > 1.9) bushes.push({ ...p, e: east + x + i, n: north + y + j, y: Ground.sample(t, x + i, y + j), size: 1.6 + r() * 0.6, turn: r() * 6.28 });
        } else if (g.coffee) {                                               // laid on the square itself, so that the rows run on from one to the next
          const a = x + 4, b = y + 4, at = (i: number, j: number) => Ground.sample(t, a + i, b + j);
          crop.push({ ...p, e: east + a, n: north + b, y: at(0, 0) - 0.05, turn: turn < 3.14 ? 1 : -1, east: (at(4, 0) - at(-4, 0)) / 8, north: (at(0, 4) - at(0, -4)) / 8 });
        }
        continue;
      }
      const high = clamp((h - 3150) / 350, 0, 1);
      const tree = c === 10 ? 0.62 * (1 - high) : c === 20 ? 0.12 * (1 - high) : c === 30 ? 0.03 * (1 - high) : c === 50 ? 0.05 : 0;
      const p: Plant = { e, n, y: h, size, turn, kind: 0, tint: pick };
      if (roll < tree && slope < 1.7 && room > 3.2) {
        const leafy = pick < (h < 2300 ? 0.13 : h < 3000 ? 0.36 : 0.12);
        p.kind = leafy ? 2 + (pick * 97 % 1 < 0.5 ? 0 : 1) : pick * 53 % 1 < 0.5 ? 0 : 1;
        p.size = leafy ? 6 + size * 8 : 10 + size * size * 20;
        p.y -= 0.3; list.push(p);
      } else if (roll > 0.72 && slope < 1.9 && room > 1.9 && h < 3650 && r() < (slope > 0.7 && h < 3400 ? 0.85 : c === 10 ? 0.5 : c === 20 ? 0.8 : c === 30 ? 0.24 * (1 - high * 0.75) : 0.05)) {
        p.size = 0.7 + size * 1.9; bushes.push(p);
      } else if (roll > (high > 0.4 && room < 60 ? 0.08 : 0.4) && roll < 0.66 && room > 1.6 && slope < 1.05) {
        // Boulders thin out below the tree line and litter the slopes above Marhi.
        const want = (h > 3250 ? 0.8 : h > 2600 ? 0.2 : 0.06) + (c === 60 || c === 100 ? 0.25 : 0) + clamp(slope - 0.7, 0, 0.5) * 0.4;
        if (r() < want) { p.size = Math.min(0.25 + size ** 6 * 3.4 + size * 0.55, room * 0.35); rocks.push(p); }
      }
      if (room > 1.2 && room < 7 && h > 3300) {                       // rubble fallen from the rock above the road
        const above = Math.max(...[[5, 0], [-5, 0], [0, 5], [0, -5]].map(([a, b]) => Ground.sample(t, clamp(u + a, 0, TILE), clamp(v + b, 0, TILE)))) - h;
        if (above > 2.5) for (let k = 0; k < 24; k++) {
          const a = clamp(u + (r() - 0.5) * 7, 0, TILE), b = clamp(v + (r() - 0.5) * 7, 0, TILE), q = this.route.clearance(east + a, north + b);
          if (q > 0.9) rocks.push({ e: east + a, n: north + b, y: Ground.sample(t, a, b), size: Math.min(0.16 + r() ** 3 * 1.5, q * 0.42), turn: r() * 6.28, kind: 0, tint: r() });
        }
      }
      if (high > 0.4 && room > 1 && room < 45 && slope < 1.05) for (let k = 0; k < 5; k++) {      // loose stones on the open slopes
        const a = clamp(x + r() * 8, 0, TILE), b = clamp(y + r() * 8, 0, TILE);
        if (this.route.clearance(east + a, north + b) > 0.7) rocks.push({ e: east + a, n: north + b, y: Ground.sample(t, a, b), size: 0.12 + r() ** 3 * 0.6, turn: r() * 6.28, kind: 0, tint: r() });
      }
    }
    const holder = new T.Group();
    holder.position.set(east, 0, -north);
    const o = new T.Object3D(), tint = new T.Color();
    const put = (items: Plant[], shape: T.BufferGeometry, mat: T.Material, kind: "tree" | "bush" | "rock" | "coffee") => {
      if (!items.length) return;
      const m = new T.InstancedMesh(shape, mat, items.length);
      items.forEach((p, i) => {
        o.position.set(p.e - east, p.y - (kind === "rock" ? -p.size * 0.12 : 0), -(p.n - north));
        o.rotation.set(kind === "rock" ? p.tint * 0.7 : 0, p.turn, 0);
        o.scale.set(p.size, p.size * (kind === "rock" ? 0.7 + p.tint * 0.5 : 1), p.size);
        o.updateMatrix();
        if (kind === "coffee") o.matrix.set(p.turn, 0, 0, o.position.x, p.east! * p.turn, 1, -p.north! * p.turn, o.position.y, 0, 0, p.turn, o.position.z, 0, 0, 0, 1);
        m.setMatrixAt(i, o.matrix); m.setColorAt(i, this.tint(p, kind, tint));
      });
      m.receiveShadow = true; m.castShadow = kind !== "tree";
      m.computeBoundingSphere(); m.userData.reach = kind === "coffee" ? (detail.light ? 130 : 260) : this.pebbles.includes(shape) ? (detail.light ? 150 : 420) : kind === "bush" || kind === "rock" ? (detail.light ? 600 : 1300) : 1e9;
      holder.add(m);
    };
    this.sorts.forEach((s, k) => put(list.filter((p) => p.kind === k), s.shape, s.picture, "tree"));
    if (this.rows) put(crop, this.rows.shape, this.rows.mat, "coffee");
    put(bushes, this.bushShape, this.bushMat, "bush");
    for (let k = 0; k < 3; k++) {
      const mine = rocks.filter((_, i) => i % 3 === k);
      put(mine.filter((p) => p.size < 0.9), this.pebbles[k], this.rockMat, "rock");
      put(mine.filter((p) => p.size >= 0.9), this.rockShapes[k + 3], this.rockMat, "rock");
    }
    t.scenery = holder;
    this.group.add(holder);
    this.plants.set(t, list); this.coffee.set(t, crop);
    this.treesAt.set(1e9, 0);
    if (this.grassAt) {                                         // squares grown before this ground arrived were left empty
      const [a, b] = this.grassAt.split(",").map((v) => Number(v) * GRASS_CELL);
      if (Math.abs(east + 256 - a) < 256 + GRASS_VIEW * 2 && Math.abs(north + 256 - b) < 256 + GRASS_VIEW * 2) { this.patches.clear(); this.grassAt = ""; }
    }
  }

  private tint(p: Plant, kind: "tree" | "bush" | "rock" | "coffee", c: T.Color): T.Color {
    if (kind === "rock") return this.ghats ? c.setRGB(1, 0.8, 0.66).multiplyScalar(0.6 + p.tint * 0.3) : c.setScalar(0.7 + p.tint * 0.4);
    if (this.ghats) { const young = p.tint * 97 % 1; return c.setRGB(0.92 + young * 0.35, 1.04, 0.86).multiplyScalar(0.8 + (Math.abs(p.turn) * 0.37 % 1) * 0.4); }
    const autumn = p.kind > 1 || kind === "bush" ? p.tint * 97 % 1 : 0;
    return c.setRGB(1 + autumn * 0.4, 1.05 + autumn * 0.1, 0.95 - autumn * 0.25).multiplyScalar((p.kind < 2 && kind === "tree" ? 1.05 : 0.72) + (p.turn / 6.28) * 0.35);
  }

  private clear(t: Tile) {
    if (t.scenery) { this.group.remove(t.scenery); t.scenery.traverse((o) => { if (o instanceof T.InstancedMesh) o.dispose(); }); }
    for (const m of [this.plants, this.coffee]) m.delete(t);
  }

  update(e: number, n: number, camera: T.Vector3) {
    this.eye.value.copy(camera);
    if (Math.hypot(this.treesAt.x - e, this.treesAt.y - n) > 6) { this.treesAt.set(e, n); this.closeTrees(e, n); this.thin(e, n); }
    const key = `${Math.floor(e / GRASS_CELL)},${Math.floor(n / GRASS_CELL)}`;
    if (key !== this.grassAt) { this.grassAt = key; this.sow(Math.floor(e / GRASS_CELL), Math.floor(n / GRASS_CELL)); }
  }

  /** Hide small things on far tiles, where they are smaller than a pixel. */
  private thin(e: number, n: number) {
    for (const t of this.plants.keys()) {
      const d = Math.hypot(Math.max(t.info.east - e, 0, e - t.info.east - TILE), Math.max(t.info.north - n, 0, n - t.info.north - TILE));
      for (const m of t.scenery!.children) { m.visible = d < m.userData.reach; m.castShadow = d < (detail.light ? 1 : 90) && m.userData.reach < 1e8 && m.userData.reach > (detail.light ? 150 : 0); }
    }
  }

  private closeTrees(e: number, n: number) {
    let vines = 0;
    const count = this.close.map(() => 0), o = new T.Object3D(), c = new T.Color();
    for (const [t, list] of this.plants) {
      if (Math.abs(t.info.east + 256 - e) > 256 + NEAR + 20 || Math.abs(t.info.north + 256 - n) > 256 + NEAR + 20) continue;
      for (const p of list) {
        if (Math.hypot(p.e - e, p.n - n) > NEAR + 9) continue;
        const s = this.sorts[p.kind], k = s.close, i = count[k];
        if (i >= 420) continue;
        count[k]++;
        o.position.set(p.e, p.y, -p.n); o.rotation.set(0, p.turn, s.lean); o.scale.setScalar(p.size); o.updateMatrix();
        this.close[k].leaf.setMatrixAt(i, o.matrix);
        this.close[k].leaf.setColorAt(i, this.tint(p, "tree", c));
        if (this.vine && p.kind <= TREE.OAK && p.y < LOW && p.tint * 53 % 1 < 0.45 && vines < 420) this.vine.setMatrixAt(vines++, o.matrix);
        o.scale.set(p.size * s.stem[0], p.size * s.stem[1], p.size * s.stem[0]); o.updateMatrix();
        this.close[k].trunk.setMatrixAt(i, o.matrix);
      }
    }
    if (this.vine) { this.vine.count = vines; this.vine.instanceMatrix.needsUpdate = true; }
    this.close.forEach((m, k) => { for (const q of [m.trunk, m.leaf]) { q.count = count[k]; q.instanceMatrix.needsUpdate = true; if (q.instanceColor) q.instanceColor.needsUpdate = true; } });
  }

  private sow(ci: number, cj: number) {
    const w = Math.ceil(GRASS_VIEW / GRASS_CELL), used = new Set<string>();
    const place = this.grass.instanceMatrix.array as Float32Array;
    this.grass.instanceColor ??= new T.InstancedBufferAttribute(new Float32Array(GRASS_MAX * 3), 3);
    const color = this.grass.instanceColor.array as Float32Array;
    let i = 0;
    for (let a = -w; a <= w; a++) for (let b = -w; b <= w; b++) {
      if (Math.hypot(a, b) * GRASS_CELL > GRASS_VIEW) continue;
      const key = `${ci + a},${cj + b}`;
      let patch = this.patches.get(key);
      if (!patch) this.patches.set(key, patch = this.grow(ci + a, cj + b));
      used.add(key);
      const n = Math.min(patch.at.length / 16, GRASS_MAX - i);
      place.set(patch.at.subarray(0, n * 16), i * 16); color.set(patch.color.subarray(0, n * 3), i * 3);
      i += n;
    }
    for (const key of this.patches.keys()) if (!used.has(key)) this.patches.delete(key);
    this.grass.count = i; this.grass.instanceMatrix.needsUpdate = this.grass.instanceColor.needsUpdate = true;
  }

  /** Grass for one square, kept until the rider has passed. */
  private grow(ci: number, cj: number): { at: Float32Array; color: Float32Array } {
    const r = random(Math.abs(ci * 7919 + cj * 104729) + 3), o = new T.Object3D(), c = new T.Color(), at: number[] = [], color: number[] = [];
    for (let k = 0; k < 260; k++) {
      const e = (ci + r()) * GRASS_CELL, n = (cj + r()) * GRASS_CELL, size = r(), turn = r(), dry = r();
      const h = this.ground.height(e, n);
      if (h === undefined) continue;
      if (snow.at(this.route.region, e, n, h) > 0.3 || !this.ground.mine(e, n)) continue;
      const cover = this.ground.coverAt(e, n), high = clamp((h - 3300) / 500, 0, 1);
      if (dry > mix(1, 0.3, high) || (cover === 60 && dry > (h < 3300 ? 0.75 : 0.25)) || (cover === 50 && dry > 0.35)) continue;
      const steepest = h < 3300 ? 1.8 : 0.8;
      if (Math.abs((this.ground.height(e + 1, n) ?? h) - h) > steepest || Math.abs((this.ground.height(e, n + 1) ?? h) - h) > steepest) continue;
      if (this.route.clearance(e, n) < 0.55 + size * 0.5) continue;
      const tops = this.ghats && h > LOW && cover !== 10, s = (0.16 + size * size * 0.42) * mix(1, 0.5, high) * (tops ? 1.35 : 1);
      o.position.set(e, h - 0.03, -n); o.rotation.set(0, turn * 6.28, 0); o.scale.set(s * 1.3, s, s * 1.3); o.updateMatrix();
      at.push(...o.matrix.elements);
      if (high > 0.55 && turn > 0.45) c.setRGB(1.25, 0.6, 0.42); else if (tops) c.setRGB(1.02 + dry * 0.3, 0.98, 0.5); else if (this.ghats) c.setRGB(0.5 + dry * 0.2, 0.86, 0.42); else c.setRGB(0.60 + dry * 0.34, 0.86, 0.56);
      c.multiplyScalar(0.75 + size * 0.3);
      color.push(c.r, c.g, c.b);
    }
    return { at: new Float32Array(at), color: new Float32Array(color) };
  }

  private rivers(f: Features) {
    const water = new T.MeshStandardMaterial({ color: 0x9fb4b4, roughness: 0.25, metalness: 0.1, side: T.DoubleSide });
    for (const r of f.rivers) {
      const pos: number[] = [], ids: number[] = [], [oe, on] = r.points[0], half = r.width / 2;
      const banks = r.points.map(([e, n, h], i) => {
        const a = r.points[Math.max(0, i - 1)], b = r.points[Math.min(r.points.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return { e, n, h, x: ((b[1] - a[1]) / l) * half, y: (-(b[0] - a[0]) / l) * half };
      });
      // A stream goes under a road through a pipe, so its water stops at both edges.
      const open = (e: number, n: number, room: number) => r.width > 4 || this.route.clearance(e, n) > room;
      for (let i = 1; i < banks.length; i++) {
        const a = banks[i - 1], b = banks[i], long = Math.hypot(b.e - a.e, b.n - a.n), cuts = open((a.e + b.e) / 2, (a.n + b.n) / 2, long / 2 + half) ? 1 : Math.max(1, Math.ceil(long / 1.5));
        for (let k = 0; k <= cuts; k++) {
          const t = k / cuts, e = mix(a.e, b.e, t), n = mix(a.n, b.n, t), h = mix(a.h, b.h, t) + 0.35, x = mix(a.x, b.x, t), y = mix(a.y, b.y, t), v = pos.length / 3;
          pos.push(e - x - oe, h, -(n - y - on), e + x - oe, h, -(n + y - on));
          if (k && (cuts === 1 || open(e, n, half + 0.3))) ids.push(v - 2, v - 1, v, v - 1, v + 1, v);
        }
      }
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setIndex(ids); g.computeVertexNormals();
      const m = new T.Mesh(g, water);
      m.position.set(oe, 0, -on); m.receiveShadow = true;
      this.group.add(m);
    }
  }

  /** Reservoirs: level sheets that reach into the shore, which hides their edge. */
  private lakes(f: Features) {
    if (!f.lakes.length) return;
    const water = new T.MeshStandardMaterial({ color: 0x4d7f80, roughness: 0.22, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });      // seen from far, the lake bed must not flicker through
    water.onBeforeCompile = (p) => {
      p.uniforms.uNoise = { value: this.ground.noise };
      p.vertexShader = p.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vLake;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvLake = position.xz;");
      p.fragmentShader = p.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vLake; uniform sampler2D uNoise;")
        .replace("#include <map_fragment>", `
          // Deep green when looked into, sky where it is seen at a flat angle, with darker patches where the wind touches it.
          vec4 wide = texture2D(uNoise, vLake / 410.), fine = texture2D(uNoise, vLake / vec2(37., 23.) + wide.rg * .3);
          float flat_ = pow(1. - abs(dot(normalize(vViewPosition), normalize(vNormal))), 4.), wind = smoothstep(.35, .7, wide.g * .65 + fine.r * .35);
          diffuseColor.rgb = mix(vec3(.045, .15, .15), vec3(.33, .50, .60), flat_) * (.8 + wind * .35);`);
    };
    for (const { level, rows } of f.lakes) {
      const pos: number[] = [], ids: number[] = [], [[on, oe]] = rows;
      for (const [s, w, e] of rows) {
        const v = pos.length / 3, n = s + f.lake_cell;
        pos.push(w - oe, 0, on - s, e - oe, 0, on - s, e - oe, 0, on - n, w - oe, 0, on - n); ids.push(v, v + 1, v + 2, v, v + 2, v + 3);
      }
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setIndex(ids); g.computeVertexNormals();
      const m = new T.Mesh(g, water);
      m.position.set(oe, level, -on); m.receiveShadow = true;
      this.group.add(m);
    }
  }
}
