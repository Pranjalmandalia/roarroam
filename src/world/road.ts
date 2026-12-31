import * as T from "three";
import { clamp, random, type Range, type Sign } from "../data";
import { besideStones, setStones } from "./boulders";
import { CELLS, EARTH, reach } from "./dirt";
import { stones } from "./ground";
import type { Route } from "./route";
import { snow } from "./snow";
import { discard, once, signPicture } from "./textures";

const CHUNK = 96, VIEW = 1500, VERGE = 1.7;

/** Yellow and black, along the crash barriers. */
const stripes = once(() => {
  const g = document.createElement("canvas").getContext("2d")!;
  g.canvas.width = 64; g.canvas.height = 8;
  g.fillStyle = "#e7b416"; g.fillRect(0, 0, 32, 8); g.fillStyle = "#17181a"; g.fillRect(32, 0, 32, 8);
  const t = new T.CanvasTexture(g.canvas);
  t.wrapS = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace;
  return t;
});
/** Seen from behind, a sign is bare metal. */
const bare = (s: T.WebGLProgramParametersWithUniforms) => {
  s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\nif (!gl_FrontFacing) diffuseColor.rgb = vec3(.30, .31, .32);")
    .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\nif (!gl_FrontFacing) totalEmissiveRadiance = vec3(0.);");
};

/** From the photos: steel rail on some stretches, white blocks on others, much of the old road bare. i is the number of the barrier. */
const chance = (i: number) => random(i + 9)();
const stands = (way: Route, r: Range, i: number, a = r.from_m) => way.style(a).surface === "lane" ? chance(i) > 0.84 : !(way.style(a).edge === "blocks" && a < 27500 && chance(i) < 0.62);

/** The road surface, verges, barriers, walls and signs, built in short lengths around the rider. */
export class Road {
  readonly group = new T.Group();
  private readonly chunks = new Map<number, T.Group>();
  private readonly surface: T.MeshStandardMaterial;
  private readonly stone = new T.MeshStandardMaterial({ color: 0x8b8578, roughness: 1, side: T.DoubleSide });
  private readonly block = new T.MeshStandardMaterial({ color: 0xd9d6cc, roughness: 0.95 });
  private readonly steel = new T.MeshStandardMaterial({ color: 0xa9adb0, roughness: 0.45, metalness: 0.7 });
  private readonly striped: T.MeshStandardMaterial;
  private readonly pictures = new Map<string, { w: number; h: number; mat: T.Material }>();
  private readonly blockShape = new T.BoxGeometry(0.42, 0.62, 1.25);
  private readonly pebble = new T.IcosahedronGeometry(1, 0);
  private readonly rock = new T.MeshStandardMaterial({ roughness: 1, flatShading: true });
  private readonly postShape = new T.BoxGeometry(0.1, 0.8, 0.14);

  constructor(readonly route: Route, private readonly signs: Sign[], noise: T.Texture,
    /** Lowers a point that lies on a more important road, so the two surfaces never fight. */
    private readonly settle: (e: number, n: number, h: number) => number = (_e, _n, h) => h,
    /** Room for a bank of cleared snow at a point beside the road, 0 to 1. */
    private readonly room?: (e: number, n: number, h: number) => number,
    /** The height of the open land at a point, nothing where something is built. any: built on or not. */
    private readonly land?: (e: number, n: number, any?: boolean) => number | undefined) {
    this.blockShape.translate(0, 0.27, 0);
    this.postShape.translate(0, 0.3, 0);
    this.striped = new T.MeshStandardMaterial({ map: stripes(), roughness: 0.6, side: T.DoubleSide });
    this.steel.side = T.DoubleSide;

    this.surface = new T.MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
    if (route.earth.length) this.surface.defines!.EARTH = "";
    this.surface.onBeforeCompile = (s) => {
      s.uniforms.uNoise = { value: noise }; s.uniforms.uStones = stones;
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec4 road; varying vec4 vRoad;\n#ifdef EARTH\nattribute float earth; varying float vEarth;\n#endif")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRoad = road;\n#ifdef EARTH\nvEarth = earth;\n#endif");
      // road = metres from the centre, metres along, half width, surface: 0 old road, 1 painted lines, 2 concrete, 3 paving, 4 plain town asphalt, 5 a worn country lane
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec4 vRoad; uniform sampler2D uNoise;\n#ifdef EARTH\nuniform sampler2D uStones; varying float vEarth;\n" + CELLS + "\n#endif")
        .replace("#include <map_fragment>", `
          vec2 q = vRoad.xy; float half_ = vRoad.z, lines = smoothstep(.4, .6, vRoad.w) * step(vRoad.w, 1.5), town = step(1.5, vRoad.w) * step(vRoad.w, 4.5), lane = step(4.5, vRoad.w);
          vec4 a = texture2D(uNoise, q / vec2(18., 40.)), b = texture2D(uNoise, q / 3.1), c = texture2D(uNoise, q / .7);
          float x = abs(q.x);
          vec3 tar = mix(vec3(.17, .172, .17), vec3(.115, .118, .122), lines) * (.78 + .34 * a.r + .2 * (c.r - .4));
          // Wheel tracks are smoother and lighter, patches are darker.
          tar *= 1. + .13 * (exp(-pow((x - half_ * .5) / .45, 2.)));
          tar = mix(tar, tar * .62, smoothstep(.74, .77, texture2D(uNoise, q / vec2(9., 23.) + .37).a) * .7);
          tar *= 1. - .4 * smoothstep(.03, .0, abs(b.b - .5)) * smoothstep(.5, .7, a.g);
          float wear = smoothstep(.25, .55, c.g * .5 + b.r * .6);
          float dash = step(fract(q.y / 9.), .34) * smoothstep(.075, .06, x);
          float edge = smoothstep(.07, .055, abs(x - half_ + .28));
          tar = mix(tar, vec3(.72, .72, .68), max(dash, edge) * lines * (.55 + .4 * wear));
          // Town streets, as in the videos: worn concrete slabs, or grey and rust paving blocks.
          float close_ = 1. - smoothstep(12., 45., length(vViewPosition));
          if (vRoad.w > 1.5 && vRoad.w < 2.5) {
            vec2 slab = abs(fract(q / vec2(half_, 4.2)) - .5);
            tar = mix(vec3(.30, .285, .26), vec3(.43, .41, .375), a.r * .6 + b.r * .4) * (.82 + .25 * c.r);
            tar *= 1. - .45 * max(smoothstep(.485, .497, slab.y), smoothstep(.485, .497, slab.x) * .5);
            tar *= 1. - .5 * smoothstep(.035, .0, abs(b.b - .5)) * smoothstep(.45, .7, a.g);
            tar = mix(tar, tar * vec3(.55, .53, .5), smoothstep(.62, .8, a.a) * .6);
          } else if (vRoad.w > 2.5 && vRoad.w < 3.5) {
            vec2 u = q / vec2(.44, .22); u.x += .5 * step(1., mod(u.y, 2.));
            vec2 f = abs(fract(u) - .5); float id = fract(sin(dot(floor(u), vec2(12.99, 78.23))) * 43758.5);
            float band = step(.82, fract(q.y / 6.)) + step(half_ - .9, x);
            tar = mix(vec3(.33, .32, .30), vec3(.34, .20, .15), min(1., band) * .75) * (.8 + .3 * b.r) * mix(1., .82 + .3 * id, close_);
            tar *= 1. - .45 * close_ * max(smoothstep(.43, .49, f.x), smoothstep(.38, .47, f.y));
          }
          if (lane > .5) {
            // Thin tar, bleached nearly to the colour of its stones, sandy down the sides, with leaves blown over it.
            tar = mix(vec3(.175, .17, .162), vec3(.285, .275, .258), clamp(a.r * .75 + b.r * .5 - .1, 0., 1.)) * (.80 + .32 * c.r);
            tar *= 1. + .10 * exp(-pow((x - half_ * .5) / .4, 2.));
            tar = mix(tar, tar * .66, smoothstep(.71, .76, texture2D(uNoise, q / vec2(7., 17.) + .37).a) * .8);
            tar *= 1. - .35 * smoothstep(.03, .0, abs(b.b - .5)) * smoothstep(.45, .7, a.g);
            tar = mix(tar, vec3(.29, .195, .115) * (.75 + .5 * c.g), .65 * smoothstep(half_ - .75, half_ - .05, x + (b.g - .5) * .9));
            vec2 lf = q * 5.; vec2 li = floor(lf); float ld = fract(sin(dot(li, vec2(41.3, 289.1))) * 43758.5);
            float leaf = step(.80 + .2 * (1. - smoothstep(.42, .66, a.a)) - .06 * smoothstep(half_ - 1., half_, x), ld) * smoothstep(.34, .26, length((fract(lf) - vec2(.35 + .3 * fract(ld * 91.), .35 + .3 * fract(ld * 57.))) * vec2(1. + fract(ld * 13.), 2. - fract(ld * 13.)))) * close_;
            tar = mix(tar, mix(vec3(.20, .115, .05), vec3(.40, .30, .10), fract(ld * 33.)), leaf * .85);
          }
          vec3 grit = mix(vec3(.20, .175, .14), vec3(.33, .30, .25), c.r * .6 + b.g * .4);
          vec3 turf = mix(vec3(.075, .095, .03), vec3(.17, .18, .07), c.b * .7 + b.r * .3);
          float out_ = x - half_ + (b.g - .5) * mix(.55, .22, lines) + lane * ((a.b - .5) * .9 + (c.g - .5) * .22);
          vec3 verge = mix(mix(grit, vec3(.24, .13, .06) * (.7 + .6 * c.r), lane * smoothstep(.0, .3, out_)), turf, smoothstep(.25 + lane * .35, .9 + lane * .5, out_ + (a.b - .5) * 1.6 - town * .45) * smoothstep(3900., 3300., vHigh));
          #ifdef EARTH
          float soil = smoothstep(.3, .7, vEarth + ((b.r - .5) * .6 + (a.g - .5) * .5) * step(.001, vEarth) * step(vEarth, .999));
          if (soil > 0.) {
            ${EARTH}
            tar = mix(tar, mix(earth, vec3(dot(earth, vec3(.5, .4, .1))) * vec3(1.32, 1.2, 1.05), .75 * lane * (1. - smoothstep(.45, .95, vEarth))), soil);        // under the lane lies grey gravel, not earth
            // Grass creeps in from the sides and grows in tufts between the wheel tracks.
            out_ = mix(out_, max(x - half_ * .96 + (b.g - .5) * .9 + (a.r - .5) * .9, (a.b - .57) * 2.2 - x), soil);
            verge = mix(verge, mix(earth * .8, turf * 1.25, smoothstep(.0, .3, out_ + (c.g - .5) * .3)), soil);
          }
          #endif
          diffuseColor.rgb *= mix(tar, verge, smoothstep(-.03, .05, out_));`)
        .replace("varying vec4 vRoad;", "varying vec4 vRoad; varying float vHigh;");
      s.vertexShader = s.vertexShader.replace("varying vec4 vRoad;", "varying vec4 vRoad; varying float vHigh;")
        .replace("vRoad = road;", "vRoad = road; vHigh = position.y;");
    };
    snow.cover(this.surface, { up: "1.", share: "smoothstep(-.3, .2, out_)" });               // the tarmac is cleared, the verge is not
  }

  private middles?: { e: number; n: number }[];
  /** For all but the main road: build whatever lies within view of a place, and drop the rest. */
  around(e: number, n: number, view: number) {
    const missing: [number, number][] = [];
    this.middles ??= Array.from({ length: Math.ceil((this.route.length - 0.1) / CHUNK) }, (_, k) => this.route.at(Math.min(this.route.length, k * CHUNK + CHUNK / 2)));
    for (let k = 0; k < this.middles.length; k++) {
      const q = this.middles[k], d = view ? Math.hypot(q.e - e, q.n - n) : 1e9, had = this.chunks.get(k);
      if (had && d > view + 120) this.drop(k, had);
      else if (!had && d < view) missing.push([d, k]);
      if (!view && !this.chunks.size) return;
    }
    missing.sort((a, b) => a[0] - b[0]);
    for (const [, k] of missing.slice(0, 2)) this.build(k);
  }

  /** Give back what outlives the lengths of road: the pictures on the signs. */
  dispose() { for (const { mat } of this.pictures.values()) discard(mat); this.pictures.clear(); }

  private drop(k: number, g: T.Group) {
    g.traverse((o) => { if (o instanceof T.Mesh && !o.userData.shared) o.geometry.dispose(); if (o instanceof T.InstancedMesh) o.dispose(); });
    this.group.remove(g); this.chunks.delete(k);
  }

  update(s: number) {
    const from = Math.max(0, Math.floor((s - VIEW) / CHUNK)), to = Math.floor(Math.min(this.route.length - 0.1, s + VIEW) / CHUNK);
    for (const [k, g] of this.chunks) if (k < from - 1 || k > to + 1) this.drop(k, g);
    const mid = Math.floor(s / CHUNK), missing: number[] = [];
    if (this.route.earth.length) for (const [k, g] of this.chunks) for (const m of g.children) if (m.userData.near) m.visible = Math.abs(k - mid) < m.userData.near;
    if (this.land) for (let k = mid - 3; k <= mid + 3; k++) this.strew(k);
    for (let k = from; k <= to; k++) if (!this.chunks.has(k)) missing.push(k);
    missing.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
    for (const k of missing.slice(0, this.chunks.size < 6 ? 40 : 2)) this.build(k);
  }

  /** A strip through rows of points; each row is [side metres, height above road]. */
  private strip(k: number, from: number, to: number, rows: (s: number) => [number, number][], material: T.Material, uvLength = 0, step = 2): T.Mesh | undefined {
    const o = this.route.at(k * CHUNK), n = Math.max(1, Math.round((to - from) / step)), painted = material === this.surface, earth: number[] = [];
    if (to - from < 0.5) return;
    const pos: number[] = [], road: number[] = [], uv: number[] = [], ids: number[] = [];
    let w = 0;
    for (let i = 0; i <= n; i++) {
      const s = from + ((to - from) * i) / n, q = this.route.at(s), row = rows(s), style = this.route.made(s), line = style.lines ? 1 : style.surface ? { concrete: 2, paving: 3, asphalt: 4, dirt: 4, lane: 5 }[style.surface] : 0, soft = painted ? Math.max(this.route.dirt(s) + this.route.slabs(s), this.route.broken(s)) : 0;
      w = row.length;
      row.forEach(([x, y], j) => {
        const e = q.e + q.tn * x, n_ = q.n - q.te * x;
        pos.push(e - o.e, painted ? this.settle(e, n_, q.h + y) : q.h + y, -(n_ - o.n));
        road.push(x, s, q.half, line); earth.push(soft);
        uv.push(uvLength ? s / uvLength : 0, j / (w - 1));
      });
      if (i) for (let j = 0; j < w - 1; j++) {
        const a = (i - 1) * w + j, b = i * w + j;
        ids.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("road", new T.Float32BufferAttribute(road, 4));
    if (painted && this.route.earth.length) g.setAttribute("earth", new T.Float32BufferAttribute(earth, 1));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setIndex(ids); g.computeVertexNormals();
    const m = new T.Mesh(g, material);
    m.receiveShadow = true;
    return m;
  }

  private build(k: number) {
    const from = k * CHUNK, to = Math.min(this.route.length, from + CHUNK), o = this.route.at(from), group = new T.Group();
    group.position.set(o.e, 0, -o.n);
    const { route } = this, street = route.made(from).edge === "none";
    const add = (m?: T.Object3D) => { if (m) group.add(m); };
    const smooth = (s: number): [number, number][] => {
      const h = route.half(s);
      if (street) return [[-h - 0.9, -0.16], [-h, -0.02], [0, -0.01], [h, -0.02], [h + 0.9, -0.16]];
      return [[-h - VERGE, -0.22], [-h, -0.02], [0, 0.03], [h, -0.02], [h + VERGE, -0.22]];
    };
    // Earth has more rows of points, for its ruts.
    const rutted = (s: number): [number, number][] => {
      const [[edge, low], , [, top]] = smooth(s), h = route.half(s), d = route.dirt(s), out = -edge * (1 - d) + (h + 1.3) * d;
      return [[-out, low], ...[-1, -0.86, -0.72, -0.58, -0.45, -0.31, -0.15, 0, 0.15, 0.31, 0.45, 0.58, 0.72, 0.86, 1].map((u): [number, number] => [u * h, top - (top + 0.02) * Math.abs(u) + route.relief(s, u * h)]), [out, low]];
    };
    let at = from;
    for (const [a, b] of route.earth) {
      const start = clamp(a - reach, at, to), end = clamp(b + reach, start, to);
      add(this.strip(k, at, start, smooth, this.surface)); add(this.strip(k, start, end, rutted, this.surface, 0, 0.6)); add(this.rubble(k, start, end, o));
      if (end - start > 1) { for (const m of setStones(route, start, end, o)) add(m); if (this.land) group.userData.bare = [start, end]; }
      at = end;
    }
    add(this.strip(k, at, to, smooth, this.surface));

    if (this.room) for (const d of [-1, 1]) add(this.bank(k, from, to, d));
    const cut = (r: { from_m: number; to_m: number }): [number, number] => [Math.max(from, r.from_m), Math.min(to, r.to_m)];
    for (const w of this.route.file.walls) {
      const [a, b] = cut(w), d = w.side === "left" ? -1 : 1;
      if (b > a) add(this.strip(k, a, b, (s) => { const x = d * (this.route.half(s) + 0.1); return [[x, 0], [x, -(w.height_m ?? 2) - 1]]; }, this.stone));
    }
    for (const g of this.route.file.segments) {
      if (!g.bridge) continue;
      const [a, b] = cut({ from_m: g.from_m - 3, to_m: g.to_m + 3 });
      if (b > a) add(this.strip(k, a, b, (s) => { const h = this.route.half(s) + 0.6; return [[-h, -0.12], [-h, -0.75], [h, -0.75], [h, -0.12]]; }, this.stone));
      if (b > a && g.bridge === "yes") for (const d of [-1, 1]) {
        const x = (s: number) => d * (this.route.half(s) + 0.5);
        const wall = this.strip(k, a, b, (s) => [[x(s), -2.2], [x(s), 0.85], [x(s) + d * 0.25, 0.85], [x(s) + d * 0.25, -2.2]], this.block);
        if (wall) { (wall.material as T.MeshStandardMaterial).side = T.DoubleSide; wall.castShadow = true; add(wall); }
      }
    }
    this.route.file.barriers.forEach((r, i) => { const [a, b] = cut(r); if (b - a > 2) this.barrier(group, k, a, b, r, i, o); });
    for (const g of this.signs) if (g.at_m >= from && g.at_m < to) this.sign(group, g, o);
    this.group.add(group);
    this.chunks.set(k, group);
  }

  /** Put the boulders beside an earth track, once the land they stand on is here. */
  private strew(k: number) {
    const g = this.chunks.get(k), o = this.route.at(k * CHUNK); if (!g?.userData.bare) return;
    const [from, to] = g.userData.bare as [number, number], open = [from, to].every((s) => { const q = this.route.at(s); return this.land!(q.e, q.n, true) !== undefined; });
    if (!open) return;
    g.userData.bare = undefined;
    for (const m of besideStones(this.route, k, from, to, o, this.land!)) g.add(m);
  }

  /** Stones that lie loose on an earth track: many along its sides and crown, and only small ones where the wheels run. */
  private rubble(k: number, from: number, to: number, o: { e: number; n: number }): T.InstancedMesh | undefined {
    const { route } = this, n = Math.round((to - from) * 6), r = random(k * 7 + 3), t = new T.Object3D(), c = new T.Color();
    if (n < 4) return;
    const mesh = new T.InstancedMesh(this.pebble, this.rock, n);
    for (let j = 0; j < n; j++) {
      const s = from + r() * (to - from), q = route.at(s), u = r() < 0.62 ? (0.74 + r() * 0.42) * (r() < 0.5 ? -1 : 1) : (r() - 0.5) * 1.5, run = Math.abs(Math.abs(u) - 0.45) < 0.17, side = u * q.half;
      const size = (run ? 0.03 + r() * 0.05 : 0.06 + r() ** 3 * (Math.abs(u) > 0.8 ? 0.24 : 0.12)) * (route.dirt(s) > 0.5 ? 1 : 0.6), over = Math.max(0, Math.abs(u) - 1) * q.half * 0.12;
      t.position.set(q.e + q.tn * side - o.e, q.h - 0.02 - over + route.relief(s, side) + size * 0.12, -(q.n - q.te * side - o.n));
      t.rotation.set(r() * 0.7, r() * 6.28, r() * 0.7); t.scale.set(size, size * (0.5 + r() * 0.4), size * (0.7 + r() * 0.5)); t.updateMatrix(); mesh.setMatrixAt(j, t.matrix);
      const tone = 0.7 + r() * 0.5; mesh.setColorAt(j, c.setRGB(0.40 * tone, 0.285 * tone, 0.17 * tone));
    }
    mesh.receiveShadow = true; mesh.userData.shared = true; mesh.userData.near = 2; mesh.computeBoundingSphere();
    return mesh;
  }

  /** Snow pushed aside by the plough: uneven, lower where a rail stands, and open at bridges, tunnels and anything built. */
  private bank(k: number, from: number, to: number, d: number): T.Mesh | undefined {
    const { file } = this.route, on = (list: { from_m: number; to_m: number }[], s: number, past: number) => list.some((r) => s > r.from_m - past && s < r.to_m + past);
    const rails = file.barriers.filter((r) => (r.side === "left") === d < 0), bridges = file.segments.filter((g) => g.bridge);
    const stones = this.signs.filter((g) => g.type === "km_stone" && (g.side === "right") === d > 0).map((g) => ({ from_m: g.at_m, to_m: g.at_m }));      // kept clear, to be read
    let any = false;
    const m = this.strip(k, from, to, (s) => {
      const q = this.route.at(s), x = q.half + 1.4, wave = Math.sin(s * 0.31 + d) * 0.3 + Math.sin(s * 0.083 + d * 2) * 0.45 + Math.sin(s * 1.7) * 0.12;
      const room = on(bridges, s, 5) || on(stones, s, 3.5) || on(file.tunnels ?? [], s, 42) ? 0 : this.room!(q.e + q.tn * x * d, q.n - q.te * x * d, q.h);
      const top = room * Math.max(0.15, 0.62 + wave * 0.4) * (on(rails, s, 2) ? 0.55 : 1);
      any ||= top > 0.1;
      return ([[0.42, -0.12], [0.62, top * 0.62], [1.1, top], [1.7, top * 0.85], [2.5, top * 0.35 - 0.1], [3.3, -0.45]] as const).map(([a, h]): [number, number] => [d * (q.half + a), top > 0.1 ? h : -0.7]);
    }, snow.bank);
    return any ? m : undefined;
  }

  private barrier(group: T.Group, k: number, a: number, b: number, r: Range, i: number, o: { e: number; n: number }) {
    const d = r.side === "left" ? -1 : 1, style = this.route.style(a), roll = chance(i);
    if (!stands(this.route, r, i, a)) return;
    const rail = style.edge === "rail_striped" || roll > 0.84, x = (s: number) => d * (this.route.half(s) + 0.85);
    if (rail) {
      const m = this.strip(k, a, b, (s) => [[x(s), 0.32], [x(s) - d * 0.06, 0.42], [x(s), 0.5], [x(s) - d * 0.06, 0.58], [x(s), 0.68]],
        style.edge === "rail_striped" ? this.striped : this.steel, 1.6);
      if (m) { m.castShadow = true; group.add(m); }
    }
    const gap = rail ? 4 : 2.15, first = Math.ceil(a / gap), n = Math.floor(b / gap) - first + 1;
    if (n < 1) return;
    const mesh = new T.InstancedMesh(rail ? this.postShape : this.blockShape, rail ? this.steel : this.block, n), t = new T.Object3D();
    for (let j = 0; j < n; j++) {
      const s = (first + j) * gap, q = this.route.at(s), z = random(first + j)();
      const off = x(s) + d * (rail ? 0.08 : z * 0.12);
      t.position.set(q.e + q.tn * off - o.e, q.h - 0.12, -(q.n - q.te * off - o.n));
      t.rotation.set(0, Math.atan2(q.te, -q.tn) + (rail ? 0 : (z - 0.5) * 0.12), 0);
      t.updateMatrix(); mesh.setMatrixAt(j, t.matrix);
    }
    mesh.castShadow = mesh.receiveShadow = true; mesh.userData.shared = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }

  private sign(group: T.Group, g: Sign, o: { e: number; n: number }) {
    let kind = g.type, text: string[] = [];
    if (kind === "place_name") { kind = "board"; text = [g.name_hi, g.name].filter((v): v is string => !!v); }
    else if (kind === "distance") { kind = "board"; text = [g.name_hi, `${g.name}  ${g.km} km`].filter((v): v is string => !!v); }
    else if (kind === "km_stone") { kind = "stone"; text = [String(g.km)]; }
    else if (kind === "speed_limit") { kind = "speed"; text = [g.kmh ?? ""]; }
    else if (kind === "fun") text = g.lines ?? [];
    else if (g.percent) text = [`${g.percent}%`];
    const key = kind + text.join("|");
    let p = this.pictures.get(key);
    if (!p) {
      const s = signPicture(kind, text);
      p = { w: s.w, h: s.h, mat: new T.MeshStandardMaterial({ map: s.map, alphaTest: 0.5, roughness: 0.6, side: T.DoubleSide, ...(kind === "fun" ? { emissive: 0xffffff, emissiveMap: s.map, emissiveIntensity: 0.35 } : {}) }) };
      p.mat.onBeforeCompile = bare; this.pictures.set(key, p);
    }
    const q = this.route.at(g.at_m), low = kind === "stone", hand = g.side === "right" ? 1 : -1, small = kind === "fun" && q.half < 2.75 ? 0.72 : 1;
    const off = hand * (q.half + (low ? 0.75 : kind === "fun" ? (small < 1 ? 1.5 : 2.1) : 1.5));
    const node = new T.Group();
    node.position.set(q.e + q.tn * off - o.e, q.h - (low ? 0.26 : 0.1), -(q.n - q.te * off - o.n));
    node.rotation.y = Math.atan2(-q.te, q.tn) + (hand > 0 ? Math.PI : 0); node.scale.setScalar(small);      // face the riders who have it on their left
    const face = new T.Mesh(new T.PlaneGeometry(p.w, p.h), p.mat);
    face.position.y = low ? p.h / 2 : 1.7 + p.h / 2; face.castShadow = true;
    node.add(face);
    if (!low) for (const x of p.w > 2 ? [-p.w * 0.38, p.w * 0.38] : [0]) {
      const post = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 1.75 + p.h * 0.8, 6), this.steel);
      post.position.set(x, 0.87 + p.h * 0.4, -0.05); post.castShadow = true; node.add(post);
    }
    group.add(node);
  }
}
