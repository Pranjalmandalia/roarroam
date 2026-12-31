import * as T from "three";

/** What a part is made of, which decides how its surface looks from close by. */
export type Grain = "paint" | "metal" | "cast" | "matt" | "hide" | "plain";

/** Metres one tile of the pattern covers, how far it tilts the light, and what it does to colour and roughness. */
const LOOK: Record<Exclude<Grain, "plain">, { tile: number; bump: number; tone: number; rough: number; gloss: number }> = {
  paint: { tile: 0.035, bump: 0.05, tone: 0.1, rough: 0, gloss: 0.45 },
  metal: { tile: 0.11, bump: 0.05, tone: 0.1, rough: 0.2, gloss: 1 },
  cast: { tile: 0.045, bump: 0.3, tone: 0.25, rough: 0.25, gloss: 0.95 },
  matt: { tile: 0.03, bump: 0.26, tone: 0.3, rough: 0.2, gloss: 1 },
  hide: { tile: 0.065, bump: 0.6, tone: 0.4, rough: 0.3, gloss: 0.8 },
};
const SIZE = 256;

/** Smooth random hills that repeat at the edge: cells across, and stretched along x by long. */
function hills(cells: number, long = 1, seed = 1): (x: number, y: number) => number {
  const nx = Math.max(1, Math.round(cells / long)), at = (i: number, j: number) => { const v = Math.sin((((i % nx) + nx) % nx) * 127.1 + (((j % cells) + cells) % cells) * 311.7 + seed * 74.7) * 43758.5453; return v - Math.floor(v); };
  const soft = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const u = (x / SIZE) * nx, v = (y / SIZE) * cells, i = Math.floor(u), j = Math.floor(v), a = soft(u - i), b = soft(v - j);
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
}
/** Pebbles with creases between them, as leather has: far from the middle of a pebble is low. */
function pebbles(cells: number): (x: number, y: number) => number {
  const at = hills(cells, 1, 5), to = hills(cells, 1, 9), one = SIZE / cells;
  return (x, y) => {
    const i = Math.floor(x / one), j = Math.floor(y / one); let a = 9, b = 9;
    for (let p = i - 1; p <= i + 1; p++) for (let q = j - 1; q <= j + 1; q++) {
      const px = ((p + cells) % cells) * one, py = ((q + cells) % cells) * one, d = Math.hypot(x / one - p - at(px, py), y / one - q - to(px, py));
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    return Math.min(1, (b - a) * 2.4);
  };
}

const kept = new Map<Grain, T.DataTexture>();
/** Red and green tilt the light, blue is the height. Drawn once for all bikes. */
function pattern(kind: Exclude<Grain, "plain">): T.DataTexture {
  const old = kept.get(kind);
  if (old) return old;
  const [wide, mid, fine] = [hills(9), hills(38, 1, 2), hills(110, 1, 3)], streak = [hills(128, 24, 4), hills(64, 10, 6)], skin = pebbles(26);
  const height = { paint: (x: number, y: number) => hills(128, 1, 8)(x, y), metal: (x: number, y: number) => streak[0](x, y) * 0.65 + streak[1](x, y) * 0.35,
    cast: (x: number, y: number) => wide(x, y) * 0.25 + mid(x, y) * 0.4 + fine(x, y) * 0.35, matt: (x: number, y: number) => mid(x, y) * 0.35 + fine(x, y) * 0.65, hide: (x: number, y: number) => skin(x, y) * 0.75 + wide(x, y) * 0.25 }[kind];
  const h = new Float32Array(SIZE * SIZE), data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) h[y * SIZE + x] = height(x, y);
  const get = (x: number, y: number) => h[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)], byte = (v: number) => Math.max(0, Math.min(255, 127.5 + v * 127.5));
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) data.set([byte((get(x - 1, y) - get(x + 1, y)) * 2.2), byte((get(x, y - 1) - get(x, y + 1)) * 2.2), get(x, y) * 255, 255], (y * SIZE + x) * 4);
  const t = new T.DataTexture(data, SIZE, SIZE);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  kept.set(kind, t);
  return t;
}

/** Give a material the surface of what it is made of, and let it go dark deep inside the bike. One picture is read for each pixel; from far away it fades out by itself. */
export function surface(m: T.MeshStandardMaterial, kind: Grain) {
  const look = kind === "plain" ? undefined : LOOK[kind];
  m.onBeforeCompile = (s) => {
    if (kind !== "plain") s.uniforms.uGrain = { value: pattern(kind) };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float deep; varying float vDeep; varying vec3 vSpot, vSide;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvDeep = deep; vSpot = position; vSide = normal;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vDeep; varying vec3 vSpot, vSide; uniform sampler2D uGrain; uniform mat3 normalMatrix;")
      .replace("#include <aomap_fragment>", `float open = 1. - vDeep; reflectedLight.indirectDiffuse *= open; reflectedLight.indirectSpecular *= open * open;
        reflectedLight.directDiffuse *= .45 + .55 * open; reflectedLight.directSpecular *= open;`);
    if (look) s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      vec3 facing = abs(vSide); bool across = facing.x >= facing.y && facing.x >= facing.z, over = !across && facing.y >= facing.z;
      vec3 grain = texture2D(uGrain, (across ? vSpot.zy : over ? vSpot.zx : vSpot.xy) / ${look.tile.toFixed(3)}).rgb; vec2 tip = (grain.rg * 2. - 1.) * ${look.bump.toFixed(3)};
      normal = normalize(normal + normalMatrix * (across ? vec3(0., tip.yx) : over ? vec3(tip.y, 0., tip.x) : vec3(tip, 0.)));
      diffuseColor.rgb *= 1. + (grain.b - .5) * ${look.tone.toFixed(3)}; roughnessFactor = clamp(roughnessFactor * ${look.gloss.toFixed(3)} + (grain.b - .5) * ${look.rough.toFixed(3)}, .04, 1.);`);
  };
  m.customProgramCacheKey = () => `bike-${kind}`;
}

const CELL = 0.03;
/** How closely the parts of a bike stand together, on a coarse grid. From this every corner learns how little of the sky it sees, once, so it costs nothing while riding. */
export class Depth {
  private readonly from = new T.Vector3();
  private readonly n: [number, number, number];
  private readonly full: Float32Array;

  constructor(meshes: T.Mesh[]) {
    const box = new T.Box3(), v = [new T.Vector3(), new T.Vector3(), new T.Vector3()], p = new T.Vector3();
    for (const m of meshes) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld)); }
    this.from.copy(box.min).subScalar(CELL * 3);
    this.n = box.getSize(p).toArray().map((l) => Math.ceil(l / CELL) + 7) as [number, number, number];
    const raw = new Float32Array(this.n[0] * this.n[1] * this.n[2]);
    for (const m of meshes) {
      const at = m.geometry.attributes.position, index = m.geometry.index!;
      for (let i = 0; i < index.count; i += 3) {
        v.forEach((c, k) => c.fromBufferAttribute(at, index.getX(i + k)).applyMatrix4(m.matrixWorld));
        const steps = Math.min(24, Math.ceil(Math.max(v[0].distanceTo(v[1]), v[1].distanceTo(v[2]), v[2].distanceTo(v[0])) / (CELL * 0.8)));
        for (let a = 0; a <= steps; a++) for (let b = 0; a + b <= steps; b++) { p.copy(v[0]).multiplyScalar((steps - a - b) / steps).addScaledVector(v[1], a / steps).addScaledVector(v[2], b / steps); raw[this.cell(p.x, p.y, p.z)] = 1; }
      }
    }
    // Soften, so a corner is dark by how much stands near it and not by which cell it falls in.
    const [nx, ny] = this.n; let was = raw;
    for (const step of [1, nx, nx * ny]) { const now = new Float32Array(raw.length); for (let i = step; i < raw.length - step; i++) now[i] = (was[i - step] + was[i] * 2 + was[i + step]) / 4; was = now; }
    this.full = was;
  }

  private cell(x: number, y: number, z: number) { const { from: f, n } = this, c = (v: number, k: number) => Math.max(0, Math.min(n[k] - 1, Math.floor(v / CELL))); return c(x - f.x, 0) + n[0] * (c(y - f.y, 1) + n[1] * c(z - f.z, 2)); }
  /** Smooth between the middles of the cells. */
  private near(x: number, y: number, z: number) {
    const h = CELL / 2; let sum = 0;
    for (let i = 0; i < 8; i++) sum += this.full[this.cell(x + (i & 1 ? h : -h), y + (i & 2 ? h : -h), z + (i & 4 ? h : -h))];
    return sum / 8;
  }

  /** Write into every corner of a part how deep inside it lies, 0 to 0.85. place: where the part stands on the parked bike. */
  mark(m: T.Mesh, place: T.Matrix4) {
    const { position: at, normal } = m.geometry.attributes, deep = new Float32Array(at.count), p = new T.Vector3(), d = new T.Vector3();
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i).applyMatrix4(place); d.fromBufferAttribute(normal, i).transformDirection(place);
      const look = (far: number) => this.near(p.x + d.x * far, p.y + d.y * far, p.z + d.z * far);
      deep[i] = Math.min(0.85, Math.max(0, look(0.045) - 0.12) * 0.6 + look(0.085) * 0.45 + look(0.15) * 0.36);
    }
    m.geometry.setAttribute("deep", new T.BufferAttribute(deep, 1));
  }
}
