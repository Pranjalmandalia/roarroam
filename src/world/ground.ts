import { handheld } from "../input/touch";
import * as T from "three";
import { shared, type Folder, type GroundFile, type Join, type JoinsFile, type TileInfo } from "../data";
import { snow } from "./snow";

export const TILE = 512;
/** How much of the world is drawn: 0 all of it, 1 less, 2 little. Lowered when the computer cannot keep up. */
export const detail = { level: 0, light: handheld };             // light: phones and tablets draw coarser ground and fewer pebbles
const MASK = 128, MOUTHS = 4;                       // tiles across the mask of loaded ground; tunnel mouths the shader can open
const FAR_TILES = [2600, 1700, 1100];
const SHARP = handheld ? 4 : 8;                      // how carefully slanting ground is read; on a small screen 4 looks the same

export interface Tile { info: TileInfo; z: Float32Array; cell: number; mesh?: T.Mesh; stride: number; scenery?: T.Object3D }

/** Unpacked beside the game, so handing it to the graphics chip holds up nobody. The first row is the lowest. */
async function picture(file: string, from: (file: string) => Promise<Blob>): Promise<T.Texture> {
  const t = new T.Texture(await createImageBitmap(await from(file), { imageOrientation: "flipY", colorSpaceConversion: "none" }));
  t.flipY = false; t.needsUpdate = true;
  return t;
}

const tiled = async (file: string, wrap: T.Wrapping, colour = false, from = shared) => {
  const t = await picture(file, from);
  t.wrapS = t.wrapT = wrap; t.anisotropy = SHARP;
  if (colour) t.colorSpace = T.SRGBColorSpace;
  return t;
};
/** Rock, stones and turf, loaded once for every place. */
let surfaces: Promise<T.Texture[]> | undefined;
const NONE = new T.DataTexture(new Uint8Array(4), 1, 1);
NONE.needsUpdate = true;
/** The picture of loose stones, for every material that shows some. Here from the first place that loads. */
export const stones = { value: NONE as T.Texture };
/** The picture of solid rock, likewise. */
export const crag = { value: NONE as T.Texture };

/** Streams 512 m terrain tiles around the rider, with one coarse grid for the distant mountains. */
export class Ground {
  readonly group = new T.Group();
  readonly tiles = new Map<string, Tile>();
  onLoad: (t: Tile) => void = () => {};
  onDrop: (t: Tile) => void = () => {};
  private index: TileInfo[] = [];
  private busy = new Set<string>();
  private mask!: T.DataTexture;
  private near!: T.MeshStandardMaterial;
  /** As near, for the few tiles with a tunnel mouth. Cutting holes keeps the graphics chip from skipping hidden ground. */
  private pierced!: T.MeshStandardMaterial;
  /** For the fine rock faces laid over steep ground. */
  raised!: T.MeshStandardMaterial;
  /** From where things are drawn to the place's own grid. */
  readonly land = { value: new T.Matrix4() };
  /** The place next door: which ground it has loaded, and how to get onto its grid (turn as cosine and sine, shift). */
  private readonly beyond = { value: NONE as T.Texture };
  private readonly across = { value: new T.Vector4(1, 0, 0, 0) };
  private hills!: T.Mesh;
  /** The neighbour that is open: only to that one is land given up. */
  private ceded?: string;
  private borders: (JoinsFile["borders"][number] & { own: Int8Array })[] = [];
  private pictures!: { rock: T.Texture; shape: T.Texture; turf: T.Texture; scree: T.Texture; screeShape: T.Texture; relief: T.Texture };
  private maskAt = { e: 0, n: 0, size: MASK };
  private cover!: Uint8Array;
  private box!: GroundFile;

  private holes: { e: number; n: number; h: number; te: number; tn: number }[] = [];
  private readonly mouths = { value: Array.from({ length: MOUTHS }, () => new T.Vector4()) };
  private readonly floors = { value: new Array<number>(MOUTHS).fill(-1e6) };

  constructor(readonly noise: T.DataTexture, private readonly files: Folder, private readonly ghats = false) {}

  /** Cut the hillside open where a tunnel goes in. */
  open(mouths: { e: number; n: number; h: number; te: number; tn: number }[]) {
    this.holes = mouths; this.nearMouths(0, 0);
  }

  /** The shader knows the closest few. */
  private nearMouths(e: number, n: number) {
    if (this.holes.length > MOUTHS) this.holes.sort((a, b) => Math.hypot(a.e - e, a.n - n) - Math.hypot(b.e - e, b.n - n));
    this.holes.slice(0, MOUTHS).forEach((m, i) => { this.mouths.value[i].set(m.e, m.n, m.te, m.tn); this.floors.value[i] = m.h; });
  }

  get rock() { return this.pictures; }
  get nearBox() { return this.box.near; }

  async load(): Promise<void> {
    const { files } = this;
    surfaces ??= Promise.all([tiled("rock-color.jpg", T.RepeatWrapping, true), tiled("rock-shape.jpg", T.RepeatWrapping), tiled("turf.jpg", T.RepeatWrapping),
      tiled("scree.jpg", T.RepeatWrapping, true), tiled("scree-shape.jpg", T.RepeatWrapping)]);
    surfaces.catch(() => { surfaces = undefined; });
    const [[rock, shape, turf, scree, screeShape], relief] = await Promise.all([surfaces, tiled("relief.jpg", T.MirroredRepeatWrapping, false, files.blob)]);
    stones.value = scree; crag.value = rock;
    this.pictures = { rock, shape, turf, scree, screeShape, relief };
    const [index, box, cover, near, far, { borders }, own] = await Promise.all([
      files.json<{ tiles: TileInfo[] }>("terrain/index.json"), files.json<GroundFile>("ground.json"), files.binary("cover.bin"),
      picture("ground-near.jpg", files.blob), picture("ground-far.jpg", files.blob), files.json<JoinsFile>("joins.json"), files.binary("border.bin")]);
    this.borders = borders.map((b, k) => ({ ...b, own: new Int8Array(own, borders.slice(0, k).reduce((sum, o) => sum + o.size ** 2, 0), b.size ** 2) }));
    this.index = index.tiles.filter((t) => { for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) if (this.borders.length < 2 ? this.own(t.east + a * 128, t.north + b * 128) > -90 : this.borders.some((o) => this.own(t.east + a * 128, t.north + b * 128, o.to) > -90)) return true; return false; });
    this.box = box; this.cover = new Uint8Array(cover);
    for (const t of [near, far]) { t.colorSpace = T.SRGBColorSpace; t.anisotropy = SHARP; }
    this.maskAt = { e: -(MASK / 2) * TILE, n: -(MASK / 2) * TILE, size: MASK };
    this.mask = new T.DataTexture(new Uint8Array(MASK * MASK * 4), MASK, MASK);
    this.mask.needsUpdate = true;
    this.near = this.material(near, false);
    this.pierced = this.material(near, false, false, true);
    this.raised = this.material(near, false, true, true);
    await this.mountains(this.material(far, true));
  }

  /** far: the distant mountains. raised: the fine rock faces, which carry the slope they stand on in "base". */
  private material(map: T.Texture, far: boolean, raised = false, holes = false): T.MeshStandardMaterial {
    const { ghats } = this, edge = !raised && (far || holes);                       // knows where the place's own land ends
    const m = new T.MeshStandardMaterial({ map, roughness: 1, metalness: 0 }), f = this.box.far;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uNoise: { value: this.noise }, uMask: { value: this.mask }, uLand: this.land, uBeyond: this.beyond, uAcross: this.across, uFar: { value: new T.Vector4(f.west, f.south, f.east - f.west, f.north - f.south) }, uMouth: this.mouths, uFloor: this.floors,
        uRock: { value: this.pictures.rock }, uShape: { value: this.pictures.shape }, uTurf: { value: this.pictures.turf },
        uScree: { value: this.pictures.scree }, uScreeShape: { value: this.pictures.screeShape }, uRelief: { value: this.pictures.relief } });
      s.vertexShader = s.vertexShader
        .replace("#include <common>", `#include <common>
          varying vec3 vSpot; varying vec3 vUp; varying vec3 vFace; uniform mat4 uLand; ${raised ? "attribute vec3 base;" : ""}
          ${edge ? "attribute float own; varying float vOwn;" : ""}`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          ${edge ? "vOwn = own;" : ""}
          vSpot = (uLand * (modelMatrix * vec4(position, 1.))).xyz; vFace = normal; vUp = ${raised ? "base" : "normal"};`);
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", `#include <common>
          varying vec3 vSpot; varying vec3 vUp; varying vec3 vFace;
          uniform sampler2D uNoise, uMask, uRock, uShape, uTurf, uScree, uScreeShape, uRelief;
          uniform vec4 uMouth[${MOUTHS}], uFar, uAcross; uniform float uFloor[${MOUTHS}]; ${edge ? "varying float vOwn;" : ""} uniform sampler2D uBeyond;
          #define FAR_AT uFar.xy
          #define FAR_SIZE uFar.zw`)
        .replace("#include <map_fragment>", `
          vec2 en = vec2(vSpot.x, -vSpot.z);
          ${far ? `vec2 there = en - uAcross.zw, cellAt = ((vOwn > 0. ? en : vec2(there.x * uAcross.x + there.y * uAcross.y, there.y * uAcross.x - there.x * uAcross.y)) + ${((MASK / 2) * TILE).toFixed(1)}) / ${(MASK * TILE).toFixed(1)};
          if (cellAt.x > 0. && cellAt.y > 0. && cellAt.x < 1. && cellAt.y < 1. && (vOwn > 0. ? texture2D(uMask, cellAt).r : texture2D(uBeyond, cellAt).r) > .5) discard;` : edge ? "if (vOwn < 0.) discard;" : ""}
          ${holes ? `for (int i = 0; i < ${MOUTHS}; i++) {
            vec2 to = en - uMouth[i].xy; float in_ = dot(to, uMouth[i].zw), off = abs(to.x * uMouth[i].w - to.y * uMouth[i].z), up = vSpot.y - uFloor[i];
            if (in_ > -9. && in_ < 34. && off < 5.6 && up > -2. && up < 7.6) discard;
          }` : ""}
          float dist = length(vViewPosition);
          vec3 up_ = normalize(vUp), face = normalize(vFace);

          // Distant slopes take their light from the 30 m heights, not from the coarse mesh.
          vec3 lie = texture2D(uRelief, (en - FAR_AT) / FAR_SIZE).rgb;
          vec2 tip = lie.rg * 2. - 1.;
          vec3 hill = normalize(vec3(tip.x, sqrt(max(.04, 1. - dot(tip, tip))), -tip.y));
          float away = ${far ? "1." : "smoothstep(250., 800., dist)"};
          up_ = normalize(mix(up_, hill, away)); face = normalize(mix(face, hill, away));
          // Real valleys look alike at every size, so the same slopes, shrunk, stand in for the gullies the data misses.
          vec2 turned = mat2(.8, .6, -.6, .8) * en;
          vec3 gully = texture2D(uRelief, turned / FAR_SIZE * 9.).rgb, rill = texture2D(uRelief, turned.yx / FAR_SIZE.yx * 41.).rgb;
          float tilt = 1. - up_.y, broken = smoothstep(.03, .22, tilt) * smoothstep(120., 600., dist);
          face = normalize(face + broken * (vec3(gully.r * 2. - 1., 0., 1. - gully.g * 2.) * .55 + vec3(rill.r * 2. - 1., 0., 1. - rill.g * 2.) * .35));

          vec3 sat = texture2D(map, vMapUv).rgb;
          float lum = dot(sat, vec3(.3, .55, .15));
          // The satellite picture is dark and already shaded by the sun: lift it and flatten its shadows.
          vec3 ground = sat / (lum + .001) * (.035 + pow(lum, .78) * .60);
          ground = mix(ground, vec3(dot(ground, vec3(.3, .55, .15))), .26);
          ground *= mix(vec3(1.), vec3(.84, 1.05, .80), smoothstep(-.06, .04, sat.g - sat.r) * (1. - smoothstep(.45, .7, lum)));   // September grass
          ${ghats ? "ground *= mix(vec3(1.), vec3(.78, 1.10, .66), smoothstep(-.01, .012, sat.r - sat.g));   // the picture is from the dry months: grass brown on it is golden green in the season" : ""}
          vec4 a = texture2D(uNoise, en / 128.), b = texture2D(uNoise, en / 16.);
          float closeUp = 1. - smoothstep(60., 420., dist); bool near_ = dist < 430.;             // fine detail is only read where it can be seen
          float green = ${ghats ? "1." : "smoothstep(3450., 3150., vSpot.y) * step(1800., vSpot.y)"};   // cuttings in the forest belt are grown over
          float cliff = smoothstep(${far ? ".36, .50" : ".30, .42"}, tilt - green * .17 + (b.r - .5) * .16 + (a.g - .5) * .14 + (rill.b - .5) * .3 * broken);
          float high = smoothstep(3250., 3700., vSpot.y);

          // Bedded rock, laid on from the side so steep faces do not smear.
          vec3 way = abs(up_); float turn = smoothstep(.4, .6, way.x / (way.x + way.z + .001));
          vec2 w1 = vec2(vSpot.x, vSpot.y), w2 = vec2(vSpot.z + 7., vSpot.y);
          const vec2 BED = vec2(18., 9.);
          vec3 rock = vec3(.25), wideRock = vec3(.25), s1 = vec3(.5), s2 = vec3(.5);
          if (cliff + broken > .004) {
            wideRock = mix(texture2D(uRock, w1 / BED / 5.3).rgb, texture2D(uRock, w2 / BED / 5.3).rgb, turn);
            rock = wideRock;
            if (near_) { rock = mix(texture2D(uRock, w1 / BED).rgb, texture2D(uRock, w2 / BED).rgb, turn); s1 = texture2D(uShape, w1 / BED).rgb; s2 = texture2D(uShape, w2 / BED).rgb; }
          }
          rock = mix(rock, wideRock, .25 + .5 * smoothstep(80., 400., dist)) * (.62 + .7 * wideRock.g);
          rock = mix(rock, vec3(rock.g), .35) * mix(vec3(1.22, 1.24, 1.22), vec3(1.32, 1.22, 1.06), a.b);
          ${ghats ? `// No crags here: road cuts and bare patches are red laterite, washed into runnels by the monsoon.
          vec3 earth = vec3(.36, .125, .050) * (.55 + .5 * b.g + .45 * texture2D(uNoise, vec2(w1.x + w2.x, vSpot.y * .35) / 5.).r) * (.8 + .5 * a.r);
          rock = mix(earth, rock * vec3(1.1, .55, .32), .22);` : "rock = mix(rock, rock * vec3(.72, .82, .60), green * .7);"}
          vec3 bumps = mix(vec3(s1.r * 2. - 1., s1.g * 2. - 1., 0.), vec3(0., s2.g * 2. - 1., s2.r * 2. - 1.), turn);

          // Low plants: every clump is lit and shaded on its own. On steep banks pictures are laid on from the side, or they would smear.
          float steep = smoothstep(.17, .27, tilt), side = smoothstep(.35, .65, way.x / (way.x + way.z + .001));
          // Flat ground needs one reading of a picture, not three.
          #define LAID(tex, size) (steep > 0. ? mix(texture2D(tex, en / size).rgb, mix(texture2D(tex, w1 / size).rgb, texture2D(tex, w2 / size).rgb, side), steep) : texture2D(tex, en / size).rgb)
          vec3 turf = vec3(.5), turf2 = vec3(.5);
          if (near_) { turf = LAID(uTurf, 4.); turf2 = texture2D(uTurf, turned / 11.).rgb; }
          // Two sizes of tufts take turns, so a bank does not look knitted. Right by the road real grass stands on the ground, which stays calm.
          if (near_ && steep > .004) turf = mix(turf, LAID(uTurf, 9.7), smoothstep(.38, .62, texture2D(uNoise, turned / 41.).g * .6 + b.r * .4) * steep);
          float clumps = (1. - smoothstep(25., 160., dist)) * mix(.45, 1., smoothstep(8., 45., dist));
          ground *= mix(1., (.30 + 1.25 * turf.b) * (.55 + .85 * turf2.b), mix(.25, 1., clumps) * closeUp);
          ground = mix(ground, vec3(.125, .165, .055) * (.55 + .95 * turf.b) * (.45 + .9 * b.g + .3 * (a.r - .5)), green * closeUp * smoothstep(.16, .3, tilt) * .75);
          // Further off the tufts blur together: bigger ones and dark patches of scrub carry on to where the satellite picture is sharp enough.
          float mid = smoothstep(50., 220., dist) * (1. - smoothstep(2500., 7000., dist));
          vec3 mid1 = vec3(.5), mid2 = vec3(.5);
          if (mid > .004) {
            mid1 = texture2D(uTurf, turned / 31.).rgb; mid2 = texture2D(uTurf, en / 137.).rgb;
            float scrub = smoothstep(.53, .60, texture2D(uNoise, turned / 83.).g * .5 + texture2D(uNoise, en / 23.).r * .3 + mid1.b * .2) * smoothstep(3900., 3500., vSpot.y);
            ground *= mix(1., (.30 + 1.25 * mid1.b) * (.42 + 1.05 * mid2.b), mid * .85);
            ground = mix(ground, vec3(.050, .072, .030) * (.5 + mid1.b), scrub * mid * .6);
          }
          // Rusty autumn plants on the high moor.
          float rust = smoothstep(3500., 3750., vSpot.y) * smoothstep(.50, .60, texture2D(uNoise, turned / 173.).g * .4 + texture2D(uNoise, en.yx / 61.).r * .35 + turf2.b * .25);      // sizes and turns that never line up into a grid
          ground = mix(ground, vec3(.105, .046, .032) * (.3 + 1.4 * turf.b), rust * closeUp * .75);
          ground = mix(ground, ground * vec3(1.12, 1.03, .78), closeUp * a.a * .5);
          // Loose stones gather below the rock and in bare patches higher up.
          float loose = max(smoothstep(.13, .24, tilt + (b.g - .5) * .14) * (1. - green), smoothstep(.60, .72, b.g * .5 + a.b * .5) * high * .8) * (1. - cliff);
          vec3 stones = vec3(.4), lump = vec3(.5);
          if (loose > .004) { stones = LAID(uScree, 3.) * 1.5; lump = LAID(uScreeShape, 3.); }
          ground = mix(ground, stones, loose * mix(.35, 1., closeUp) * smoothstep(.15, .5, lump.b + b.r * .35));
          // Break up the 10 m and 30 m pixels with scrub, scree and gullies at a distance.
          float veins = (lie.b - .5) * .9 + (gully.b - .5) * .7 + (rill.b - .5) * .55;
          ground *= mix(1., clamp(1. + veins * 1.3, .4, 1.7), smoothstep(40., 500., dist));
          ${ghats ? "ground = mix(ground, earth * 1.2, closeUp * smoothstep(.62, .72, a.g * .55 + b.r * .45) * .6);" : ""}
          ground = mix(ground, rock * 1.15, ${ghats ? "0. *" : ""} broken * smoothstep(.62, .75, gully.b * .5 + rill.b * .5 + high * .06) * (.15 + .35 * high));
          ground = mix(ground, rock, cliff);
          ground *= mix(1., .55 + .45 * smoothstep(.0, .35, mix(s1.b, s2.b, turn)), cliff * closeUp);
          face = normalize(face + cliff * bumps * 1.1 * (1. - smoothstep(150., 500., dist))
            + loose * clumps * vec3(lump.r * 2. - 1., 0., 1. - lump.g * 2.) * .8
            + (1. - cliff) * mid * (vec3(mid1.r * 2. - 1., 0., 1. - mid1.g * 2.) * .6 + vec3(mid2.r * 2. - 1., 0., 1. - mid2.g * 2.) * .5)
            + (1. - cliff) * (1. - loose) * clumps * (vec3(turf.r * 2. - 1., 0., 1. - turf.g * 2.) * .75 + vec3(turf2.r * 2. - 1., 0., 1. - turf2.g * 2.) * .35));
          diffuseColor.rgb *= ground;`)
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(face, 0.)).xyz);");
    };
    m.customProgramCacheKey = () => `ground-${far}-${raised}-${holes}-${ghats}`;
    // Steep rock stays bare, and snow smooths the ground it lies on.
    return snow.cover(m, { up: "mix(up_.y, face.y, .3) - cliff * .25", from: 0.46, to: 0.74, after: "float bare = smoothstep(.1, .5, deep) * (1. - snow); diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(.35, .5, .15)) * vec3(1.25, 1.02, .78), bare * .85); face = normalize(mix(face, up_, snow * .75));" });
  }

  private async mountains(material: T.Material): Promise<void> {
    const [i, raw] = await Promise.all([
      this.files.json<{ west: number; south: number; cell_m: number; width: number; height: number; scale_m: number }>("mountains.json"), this.files.binary("mountains.bin")]);
    const z = new Uint16Array(raw), w = i.width, h = i.height, f = this.box.far;
    const pos = new Float32Array(w * h * 3), uv = new Float32Array(w * h * 2), own = new Float32Array(w * h), ids = new Uint32Array((w - 1) * (h - 1) * 6);
    for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k++) {
      const e = i.west + x * i.cell_m, n = i.south + y * i.cell_m;
      pos.set([e, z[k] * i.scale_m, -n], k * 3); own[k] = 999;
      uv.set([(e - f.west) / (f.east - f.west), (n - f.south) / (f.north - f.south)], k * 2);
    }
    let q = 0;
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
      const a = y * w + x;
      ids.set([a, a + 1, a + w, a + 1, a + w + 1, a + w], q); q += 6;
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(pos, 3));
    g.setAttribute("uv", new T.BufferAttribute(uv, 2)); g.setAttribute("own", new T.BufferAttribute(own, 1));
    g.setIndex(new T.BufferAttribute(ids, 1));
    g.computeVertexNormals();
    const mesh = this.hills = new T.Mesh(g, material);
    mesh.frustumCulled = false; mesh.renderOrder = 2;
    this.group.add(mesh);
  }

  /** Metres inside the place's own land; below 0 a neighbour's road is closer. to: count this neighbour only. */
  private own(e: number, n: number, to?: string): number {
    let least = 999;
    for (const b of this.borders) {
      if (to && b.to !== to) continue;
      const x = (e - b.west) / b.cell, y = (n - b.south) / b.cell, i = Math.floor(x), j = Math.floor(y), k = j * b.size + i, f = x - i, g = y - j;
      if (i >= 0 && j >= 0 && i < b.size - 1 && j < b.size - 1) least = Math.min(least, 4 * ((b.own[k] * (1 - f) + b.own[k + 1] * f) * (1 - g) + (b.own[k + b.size] * (1 - f) + b.own[k + b.size + 1] * f) * g));
    }
    return least;
  }
  private drawn(e: number, n: number) { return this.ceded ? this.own(e, n, this.ceded) : 999; }
  mine(e: number, n: number) { return this.own(e, n) > 0; }

  /** Show the distant mountains, or leave them to the place the rider is in. next: the open neighbour, whose ground takes their place too. */
  front(on: boolean, next?: { ground: Ground; join: Join }) {
    if (this.ceded !== next?.join.to) {
      this.ceded = next?.join.to;
      const at = this.hills.geometry.attributes, own = at.own as T.BufferAttribute;
      for (let k = 0; k < own.count; k++) own.array[k] = this.drawn(at.position.getX(k), -at.position.getZ(k));
      own.needsUpdate = true;
      for (const t of this.tiles.values()) if (t.mesh) this.edge(t);
    }
    this.hills.visible = on; this.beyond.value = next?.ground.mask ?? NONE;
    if (next) { const { turn, shift: [e, n] } = next.join; this.across.value.set(Math.cos(turn), Math.sin(turn), e, n); }
  }

  /** The big pictures of this place alone, to be sent to the graphics chip one at a time. */
  get large() { return [this.near.map!, (this.hills.material as T.MeshStandardMaterial).map!, this.pictures.relief]; }

  dispose() {
    for (const t of [...this.large, this.mask]) t.dispose();
    for (const m of [this.near, this.pierced, this.raised]) m.dispose();
    this.tiles.clear(); this.index = [];
  }

  /** Land cover class at a point, 0 outside the grid. */
  coverAt(e: number, n: number): number {
    const c = this.box.cover, x = Math.floor((e - c.west) / c.cell), y = Math.floor((c.north - n) / c.cell);
    return x < 0 || y < 0 || x >= c.width || y >= c.height ? 0 : this.cover[y * c.width + x];
  }

  height(e: number, n: number): number | undefined {
    const te = Math.floor(e / TILE) * TILE, tn = Math.floor(n / TILE) * TILE, t = this.tiles.get(`${te},${tn}`);
    return t && Ground.sample(t, e - te, n - tn);
  }

  static sample(t: Tile, x: number, y: number): number {
    const s = t.info.size, u = Math.min(s - 1.001, Math.max(0, x / t.cell)), v = Math.min(s - 1.001, Math.max(0, y / t.cell));
    const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, z = t.z, k = j * s + i;
    return (z[k] * (1 - f) + z[k + 1] * f) * (1 - g) + (z[k + s] * (1 - f) + z[k + s + 1] * f) * g;
  }

  private distance(i: TileInfo, e: number, n: number) {
    return Math.hypot(Math.max(i.east - e, 0, e - i.east - TILE), Math.max(i.north - n, 0, n - i.north - TILE));
  }

  /** Load ahead of the rider, drop behind. Returns true once everything close by is in place. */
  update(e: number, n: number): boolean {
    if (this.holes.length > MOUTHS) this.nearMouths(e, n);
    let ready = true;
    const wanted = this.index.map((i) => ({ i, d: this.distance(i, e, n) })).filter((q) => q.d < FAR_TILES[detail.level]).sort((a, b) => a.d - b.d);
    for (const { i, d } of wanted) {
      const key = `${i.east},${i.north}`;
      if (this.tiles.has(key)) continue;
      if (d < 700) ready = false;
      if (this.busy.size >= 6) break;
      if (this.busy.has(key)) continue;
      this.busy.add(key);
      this.files.binary("terrain/" + i.file).then((raw) => {
        if (!this.index.length) return;                            // closed meanwhile
        const z = Float32Array.from(new Uint16Array(raw), (v) => i.base_m + v * 0.02);
        this.tiles.set(key, { info: i, z, cell: TILE / (i.size - 1), stride: 0 });
      }).catch((err) => console.error(err)).finally(() => this.busy.delete(key));
    }
    let built = 0;
    for (const [key, t] of this.tiles) {
      const d = this.distance(t.info, e, n);
      if (d > FAR_TILES[detail.level] + 300) {
        this.drop(t); this.onDrop(t); this.tiles.delete(key); this.setMask(t.info, 0);
        continue;
      }
      const best = t.info.size < 200 ? 1 : d < (detail.light ? 60 : 380) ? 1 : d < (detail.light ? 420 : 1000) ? 2 : 4;
      const keep = t.stride && (t.stride === best || (t.stride < best && d < (detail.light ? (best === 2 ? 130 : 520) : best === 2 ? 480 : 1150)));
      if (!keep && (built < 1 || !t.mesh && d < 700 && built < 4)) {
        const first = !t.mesh;
        this.drop(t); this.build(t, best); built++;
        if (first) { this.setMask(t.info, 255); this.onLoad(t); }
      }
      if (!t.mesh && d < 700) ready = false;
    }
    return ready;
  }

  private setMask(i: TileInfo, v: number) {
    const m = this.maskAt, x = (i.east - m.e) / TILE, y = (i.north - m.n) / TILE;
    (this.mask.image.data as Uint8Array)[(y * m.size + x) * 4] = v;
    this.mask.needsUpdate = true;
  }

  private drop(t: Tile) {
    if (t.mesh) { this.group.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh = undefined; }
  }

  /** Mark where a tile leaves off: at the land of the open neighbour, and at tunnel mouths. */
  private edge(t: Tile) {
    const { east, north } = t.info, mesh = t.mesh!, at = mesh.geometry.attributes.position;
    let cut = this.holes.some((m) => m.e > east - 40 && m.e < east + TILE + 40 && m.n > north - 40 && m.n < north + TILE + 40);
    const own = new Float32Array(at.count);
    for (let k = 0; k < own.length; k++) { own[k] = this.drawn(east + at.getX(k), north - at.getZ(k)); cut ||= own[k] <= 0; }
    if (cut) mesh.geometry.setAttribute("own", new T.BufferAttribute(own, 1));
    mesh.material = cut ? this.pierced : this.near;
  }

  private build(t: Tile, stride: number) {
    const s = t.info.size, m = (s - 1) / stride + 1, c = t.cell * stride, w = m + 2, b = this.box.near;
    const pos = new Float32Array(w * w * 3), nor = new Float32Array(w * w * 3), uv = new Float32Array(w * w * 2);
    const ids = new Uint32Array((w - 1) * (w - 1) * 6);
    const { east, north } = t.info;
    const at = (x: number, y: number) => {
      if (x >= 0 && y >= 0 && x < s && y < s) return t.z[y * s + x];
      return this.height(east + x * t.cell, north + y * t.cell);
    };
    for (let y = 0, k = 0; y < w; y++) for (let x = 0; x < w; x++, k++) {
      // The outer ring hangs down as a skirt, hiding cracks between detail levels.
      const i = Math.min(m - 1, Math.max(0, x - 1)) * stride, j = Math.min(m - 1, Math.max(0, y - 1)) * stride;
      const skirt = x === 0 || y === 0 || x === w - 1 || y === w - 1 ? 7 : 0, h = t.z[j * s + i];
      pos[k * 3] = i * t.cell; pos[k * 3 + 1] = h - skirt; pos[k * 3 + 2] = -j * t.cell;
      const l = at(i - stride, j), r = at(i + stride, j), d = at(i, j - stride), u = at(i, j + stride);
      const gx = ((r ?? h) - (l ?? h)) / (c * ((r === undefined ? 0 : 1) + (l === undefined ? 0 : 1)));
      const gy = ((u ?? h) - (d ?? h)) / (c * ((u === undefined ? 0 : 1) + (d === undefined ? 0 : 1)));
      const q = 1 / Math.hypot(gx, gy, 1);
      nor[k * 3] = -gx * q; nor[k * 3 + 1] = q; nor[k * 3 + 2] = gy * q;
      uv[k * 2] = (east + i * t.cell - b.west) / (b.east - b.west); uv[k * 2 + 1] = (north + j * t.cell - b.south) / (b.north - b.south);
    }
    let q = 0;
    for (let y = 0; y < w - 1; y++) for (let x = 0; x < w - 1; x++) {
      const a = y * w + x;
      ids[q++] = a; ids[q++] = a + 1; ids[q++] = a + w; ids[q++] = a + 1; ids[q++] = a + w + 1; ids[q++] = a + w;
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(pos, 3));
    g.setAttribute("normal", new T.BufferAttribute(nor, 3));
    g.setAttribute("uv", new T.BufferAttribute(uv, 2));
    g.setIndex(new T.BufferAttribute(ids, 1));
    t.mesh = new T.Mesh(g, this.near);
    this.edge(t);
    t.mesh.renderOrder = 1;                                       // after whatever stands in front of it, so hidden ground costs nothing
    t.mesh.position.set(east, 0, -north);
    t.mesh.receiveShadow = true;
    t.mesh.castShadow = stride === 1 && !detail.light;
    t.stride = stride;
    this.group.add(t.mesh);
  }
}
