import * as T from "three";
import type { Air } from "../world/sky";
import { surface, type Grain } from "./surface";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type P = [x: number, y: number, z: number];
/** One cut through a body: where, height of its middle, half width, reach up and down, and squareness (2 is an ellipse). */
export type Cut = [z: number, y: number, wide: number, up: number, down: number, square: number];

/** A surface from a function of two numbers, each 0 to 1. */
export function sheet(f: (u: number, v: number) => P, nu: number, nv: number, uv = false): T.BufferGeometry {
  const at: number[] = [], map: number[] = [], index: number[] = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { at.push(...f(i / nu, j / nv)); map.push(i / nu, j / nv); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; index.push(a, a + 1, b, a + 1, b + 1, b); }
  let g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(at, 3)); g.setIndex(index);
  if (uv) g.setAttribute("uv", new T.Float32BufferAttribute(map, 2)); else g = mergeVertices(g, 1e-5);      // welded, so no seam shows
  g.computeVertexNormals();
  return g;
}

const bow = (c: number, k: number) => Math.sign(c) * Math.abs(c) ** (2 / k);
/** The skin of a smooth body through a list of cuts: t runs along it, a is the angle (0 right, a quarter turn up), grow lifts off it. */
export function skin(cuts: Cut[]) {
  const lines = [0, 1, 2, 3, 4, 5].map((k) => (t: number) => {
    const x = t * (cuts.length - 1), i = Math.min(cuts.length - 2, Math.floor(x)), u = x - i, c = (j: number) => cuts[Math.min(cuts.length - 1, Math.max(0, j))][k], m = (c(i + 1) - c(i - 1)) / 2, n = (c(i + 2) - c(i)) / 2;
    return (2 * u ** 3 - 3 * u * u + 1) * c(i) + (u ** 3 - 2 * u * u + u) * m + (3 * u * u - 2 * u ** 3) * c(i + 1) + (u ** 3 - u * u) * n;
  });
  return (t: number, a: number, grow = 0, shut = 1): P => {
    const [z, y, w, up, down, k] = lines.map((f) => f(t)), s = Math.sin(a);
    return [(w + grow) * bow(Math.cos(a), k) * shut, y + ((s > 0 ? up : down) + grow) * bow(s, k) * shut, z];
  };
}
/** A smooth body through a list of cuts. arc keeps only part of the way round, span only part of the length. */
export function loft(cuts: Cut[], along = 24, round = 28, arc: [number, number] = [0, 1], grow = 0, span: [number, number] = [0, 1], uv = false): T.BufferGeometry {
  const whole = arc[1] - arc[0] === 1 && !uv, at = skin(cuts);
  return sheet((u, v) => at(span[0] + (span[1] - span[0]) * (whole ? Math.min(1, Math.max(0, (u * (along + 2) - 1) / along)) : u), (arc[0] + (arc[1] - arc[0]) * v) * Math.PI * 2, grow, whole && (u === 0 || u === 1) ? 0 : 1), whole ? along + 2 : along, round, uv);
}

/** A round corner of a cover, seen from the side. */
export type Corner = [z: number, y: number, r: number];
/** The outline drawn tight round some corners, in the direction a. */
const rim = (corners: Corner[], a: number, inset = 0): [z: number, y: number] => {
  const c = Math.cos(a), s = Math.sin(a), [z, y, r] = corners.reduce((p, q) => (q[0] * c + q[1] * s + q[2] > p[0] * c + p[1] * s + p[2] ? q : p));
  return [z + (r - inset) * c, y + (r - inset) * s];
};
/** A cover on the side of a bike: tight round its corners, rising outwards in steps of inset and x, then closed. */
export function cover(corners: Corner[], steps: [inset: number, x: number][], side: number): T.BufferGeometry {
  const mid = [0, 1].map((k) => corners.reduce((sum, c) => sum + c[k], 0) / corners.length), n = steps.length;
  return sheet((u, v) => {
    const i = Math.round(u * n), [inset, x] = steps[Math.min(i, n - 1)], [z, y] = i === n ? mid : rim(corners, -side * v * Math.PI * 2, inset);
    return [side * x, y, z];
  }, n, 72);
}
/** Places for bolts, evenly spaced round a cover. */
export function round(corners: Corner[], count: number, inset: number): [z: number, y: number][] {
  const line = Array.from({ length: 361 }, (_, i) => rim(corners, (i / 180) * Math.PI, inset)), far = [0];
  for (let i = 1; i < line.length; i++) far.push(far[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  return Array.from({ length: count }, (_, k) => { const d = (k / count) * far[360], i = Math.max(1, far.findIndex((f) => f >= d)), t = (d - far[i - 1]) / (far[i] - far[i - 1] || 1), [p, q] = [line[i - 1], line[i]]; return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; });
}

/** A flat part with soft edges, from its outline seen from the side. bend moves it sideways. */
export function slab(line: [z: number, y: number][], x0: number, x1: number, soft = 0.004, bend?: (z: number, y: number) => number): T.BufferGeometry {
  const g = new T.ExtrudeGeometry(new T.Shape(line.map(([z, y]) => new T.Vector2(-z, y))), { depth: x1 - x0 - 2 * soft, bevelThickness: soft, bevelSize: soft, bevelOffset: -soft, bevelSegments: 2, curveSegments: 1 }).rotateY(Math.PI / 2).translate(x0 + soft, 0, 0);
  if (bend) { const at = g.attributes.position; for (let i = 0; i < at.count; i++) at.setX(i, at.getX(i) + bend(at.getZ(i), at.getY(i))); g.computeVertexNormals(); }
  return g;
}
/** An outline with its corners rounded off. */
export const soft = (line: [z: number, y: number][], count = 40): [z: number, y: number][] => new T.CatmullRomCurve3(line.map(([z, y]) => new T.Vector3(z, y, 0)), true, "centripetal").getPoints(count).slice(0, -1).map((v) => [v.x, v.y]);
/** The same part for the other side of the bike. */
export function mirror(g: T.BufferGeometry): T.BufferGeometry {
  const m = g.clone().scale(-1, 1, 1);
  if (!m.index) m.setIndex([...Array(m.attributes.position.count).keys()]);
  const index = m.index!; for (let i = 0; i < index.count; i += 3) { const a = index.getX(i); index.setX(i, index.getX(i + 1)); index.setX(i + 1, a); }
  return m;
}

export const box = (w: number, h: number, d: number, r = 0.01) => new RoundedBoxGeometry(w, h, d, r > 0.015 ? 3 : 1, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
/** A turned part on the x axis from pairs of radius and x, in either order. */
export function turned(line: [r: number, x: number][], round = 28) {
  const area = line.reduce((sum, [r, x], i) => { const [q, y] = line[(i + 1) % line.length]; return sum + r * y - q * x; }, 0);
  return new T.LatheGeometry((area < 0 ? [...line].reverse() : line).map(([r, x]) => new T.Vector2(r, x)), round).rotateZ(-Math.PI / 2);
}
/** A bent pipe through points. */
export const pipe = (points: P[], r: number, along = points.length * 6, round = 10) => new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), along, r, round);
/** A straight rod, thinner at the far end if asked. */
export function rod(a: P, b: P, r: number, end = r, round = 12): T.BufferGeometry {
  const u = new T.Vector3(...a), d = new T.Vector3(...b).sub(u), l = d.length();
  return new T.CylinderGeometry(end, r, l, round).applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize())).translate(...u.addScaledVector(d, l / 2).toArray());
}

/** A run of chain from one point to another, a link at a time: every second one sits outside its neighbours. */
export function links(a: P, b: P, pitch = 0.0145): T.BufferGeometry {
  const from = new T.Vector3(...a), way = new T.Vector3(...b).sub(from), n = Math.round(way.length() / pitch), turn = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), way.clone().normalize());
  return mergeGeometries(Array.from({ length: n }, (_, i) => new T.BoxGeometry(i % 2 ? 0.0165 : 0.011, i % 2 ? 0.0135 : 0.011, pitch * 1.12).applyQuaternion(turn).translate(...from.clone().addScaledVector(way, (i + 0.5) / n).toArray())));
}

const OFF = new T.Vector3();
/** Collects parts, then makes one mesh for each material, so a detailed bike is still quick to draw. */
export class Bench {
  private readonly parts = new Map<T.Material, T.BufferGeometry[]>();
  /** Moves every part added from now on. */
  shift: P = [0, 0, 0];
  add(m: T.Material, g: T.BufferGeometry, at: P = [0, 0, 0], turn: P = [0, 0, 0]) {
    g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(...at).add(OFF.set(...this.shift)), new T.Quaternion().setFromEuler(new T.Euler(...turn)), new T.Vector3(1, 1, 1)));
    if (!(m as T.MeshStandardMaterial).map) g.deleteAttribute("uv");
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    const list = this.parts.get(m); if (list) list.push(g); else this.parts.set(m, [g]);
    return this;
  }
  into<G extends T.Object3D>(to: G): G {
    for (const [m, list] of this.parts) { const mesh = new T.Mesh(mergeGeometries(list), m); mesh.castShadow = true; mesh.receiveShadow = true; to.add(mesh); for (const g of list) g.dispose(); }
    this.parts.clear();
    return to;
  }
}

/** What paint and metal reflect: a bright sky, a horizon and dark ground. */
export function skylit(renderer: T.WebGLRenderer, { shine: [low, top], flare, sun, dark }: Air): T.Texture {
  const scene = new T.Scene(), maker = new T.PMREMGenerator(renderer);
  scene.add(new T.Mesh(new T.SphereGeometry(10, 32, 24), new T.ShaderMaterial({ side: T.BackSide, uniforms: { uLow: { value: low }, uTop: { value: top }, uSpot: { value: flare.clone().lerp(new T.Color(1, 1, 1), 1 - dark).multiplyScalar(7 * (1 - dark)) }, uSun: { value: dark ? sun : new T.Vector3(0.5, 0.7, 0.3).normalize() } },
    vertexShader: "varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: "varying vec3 d; uniform vec3 uLow, uTop, uSpot, uSun;" + `
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y); }
      float rough(vec2 p) { return soft(p) * .5 + soft(p * 2.1 + 7.) * .3 + soft(p * 4.7 + 3.) * .2; }
      void main() { vec3 n = normalize(d); vec3 c = mix(uLow, uTop, smoothstep(0., .7, n.y));
        c = mix(c, uLow * 1.15 + .05 * uTop, .75 * smoothstep(.46, .66, rough(n.xz / (abs(n.y) + .22) * 1.5)) * smoothstep(.02, .25, n.y));
        float ridge = .05 + .17 * rough(vec2(atan(n.x, n.z) * 2.5, 1.)) + .02 * soft(vec2(atan(n.x, n.z) * 40., 4.));
        c = mix(mix(uLow * vec3(.16, .2, .13), uLow * vec3(.24, .3, .32), smoothstep(0., ridge, n.y)), c, smoothstep(ridge - .012, ridge + .012, n.y));
        c = mix(uLow * vec3(.2, .18, .15) * (.6 + .6 * rough(n.xz / (abs(n.y) + .1) * 2.)), c, smoothstep(-.03, .0, n.y)); ` + " gl_FragColor = vec4(c + uSpot * pow(max(0., dot(n, uSun)), 180.), 1.); }" })));
  const { texture } = maker.fromScene(scene, 0.01);
  maker.dispose();
  return texture;
}

/** What the lamps of a bike do now. side: the indicators that are bright, -1 for left. */
export interface Lamps { head: boolean; brake: boolean; side: number; dark: number }

/** The finishes shared by bikes, helmets and riders. */
export class Finishes {
  private readonly all = new Set<T.MeshStandardMaterial>();
  private share = 1;
  /** The lamps, each with its brightness by day, and which sides of the indicators are lit. */
  private readonly heads = new Map<T.MeshStandardMaterial, number>();
  private readonly tails = new Map<T.MeshStandardMaterial, number>();
  private readonly sides = { value: new T.Vector2() };
  constructor(private sky: T.Texture) {}
  /** grain: what it is made of, or else guessed from how it shines. */
  make(color: number, roughness: number, metalness = 0, more: T.MeshStandardMaterialParameters = {}, grain?: Grain) {
    const m = new T.MeshStandardMaterial({ color, roughness, metalness, envMap: this.sky, envMapIntensity: 0.9 * this.share, ...more });
    surface(m, grain ?? (more.map || more.emissive !== undefined || more.transparent || roughness < 0.14 ? "plain" : metalness > 0.55 ? "metal" : roughness > 0.7 ? "matt" : roughness <= 0.3 ? "paint" : "cast"));
    this.all.add(m); m.addEventListener("dispose", () => this.all.delete(m));
    return m;
  }
  /** White light at the front. */
  head() { const m = this.make(0xffffff, 0.3, 0, { emissive: 0xfff0d0, emissiveIntensity: 1.1 }); this.heads.set(m, 1.1); return m; }
  /** Red at the back. glow: brightness of the lens by day, with nobody braking. */
  tail(color: number, roughness: number, metalness: number, emissive: number, glow = 1) { const m = this.make(color, roughness, metalness, { emissive, emissiveIntensity: glow }); this.tails.set(m, glow); return m; }
  /** Indicator glass. One mesh holds all of them, so the shader tells left from right. */
  blinker(color: number, roughness: number, metalness: number, emissive: number) {
    const m = this.make(color, roughness, metalness, { emissive });
    m.onBeforeCompile = (s) => {
      s.uniforms.uSides = this.sides;
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying float vAcross;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAcross = position.x;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vAcross; uniform vec2 uSides;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(2.2, .55, 0.) * (vAcross < 0. ? uSides.x : uSides.y);");
    };
    m.customProgramCacheKey = () => "blinker";
    return m;
  }
  /** Set every lamp. dark: how far they outshine the day. */
  light({ head, brake, side, dark }: Lamps) {
    for (const [m, glow] of this.heads) m.emissiveIntensity = head ? glow * (1 + 3 * dark) : 0.12;
    for (const [m, glow] of this.tails) m.emissiveIntensity = glow * (brake ? 9 : 1 + 2 * dark);
    this.sides.value.set(side < 0 ? 1 : 0, side > 0 ? 1 : 0);
  }
  /** Where a kind of lamp sits in a group, or nothing if the group has none. */
  find(kind: "heads" | "tails", group: T.Object3D): T.Box3 | undefined {
    const box = new T.Box3();
    for (const o of group.children) if (o instanceof T.Mesh && this[kind].has(o.material)) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox); }
    return box.isEmpty() ? undefined : box;
  }
  /** Something else to reflect. */
  under(sky: T.Texture) { if (sky === this.sky) return; this.sky = sky; for (const m of this.all) m.envMap = sky; }
  /** Less to reflect inside a tunnel. */
  dim(share: number) { if (share === this.share) return; this.share = share; for (const m of this.all) m.envMapIntensity = 0.9 * share; }
}

/** Lettering for a badge or plate. */
export function lettering(text: string, ink: string, back: string, w = 256, h = 64): T.Texture {
  const c = document.createElement("canvas"), g = c.getContext("2d")!;
  c.width = w; c.height = h;
  if (back) { g.fillStyle = back; g.fillRect(0, 0, w, h); }
  g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `800 ${h * 0.62}px system-ui, sans-serif`;
  g.fillText(text, w / 2, h * 0.54, w * 0.94);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Tyre rubber: grooves slanting away from the middle. Repeats round the wheel. */
export function tread(): T.Texture {
  const c = document.createElement("canvas"), g = c.getContext("2d")!;
  c.width = 64; c.height = 256;                                // round the wheel, across the tyre
  g.fillStyle = "#1b1b1c"; g.fillRect(0, 0, 64, 256); g.lineCap = "round";
  g.strokeStyle = "#101011"; g.lineWidth = 1.5; for (const y of [22, 30, 38, 218, 226, 234]) { g.beginPath(); g.moveTo(0, y); g.lineTo(64, y); g.stroke(); }      // rings on the side walls
  g.strokeStyle = "#030303"; g.lineWidth = 6; for (const y of [122, 134]) { g.lineWidth = 2; g.beginPath(); g.moveTo(0, y); g.lineTo(64, y); g.stroke(); } g.lineWidth = 6;
  for (const [x, y0, y1] of [[4, 114, 72], [36, 142, 184], [30, 92, 66], [62, 164, 190], [-2, 164, 190]]) { g.beginPath(); g.moveTo(x, y0); g.lineTo(x + 18, y1); g.stroke(); }
  const t = new T.CanvasTexture(c); t.wrapS = T.RepeatWrapping; t.repeat.x = 18; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
