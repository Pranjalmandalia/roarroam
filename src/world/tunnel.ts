import * as T from "three";
import { snow } from "./snow";
import type { Tunnel } from "../data";
import type { Route } from "./route";
import { menuPicture, once } from "./textures";

const PIECE = 64, LAMPS = 8, EXITS = 500;
/** How far in the open world stops being drawn. */
const BURIED = 260;
/** Half the lining, from the kerb up to the middle of the flat ceiling: metres from the kerb line, height above the road. */
const HALF: [number, number][] = [[0, -0.1], [0, 0.24], [1.1, 0.26], [1.24, 1.5], [1.12, 3.1], [0.62, 4.5], [-0.1, 5.35], [-0.35, 5.45]];
const LONG = { hall: 22, canopy: 17 };

interface Mouth { e: number; n: number; h: number; te: number; tn: number }        // te, tn point into the hill
interface Bore { way: Route; tunnel: Tunnel; pieces: Map<number, T.Group>; ends: { at: Mouth; group?: T.Group }[] }

/** Road tunnels: a lit concrete lining built around the rider, the buildings at the mouths, and snow sheds. */
export class Tunnels {
  readonly group = new T.Group();
  /** Where the hillside has to open. */
  readonly mouths: Mouth[] = [];
  private readonly bores: Bore[] = [];
  private readonly lining: T.MeshBasicMaterial;
  private readonly lamp = new T.MeshBasicMaterial({ color: new T.Color(7, 7, 6.6) });
  private readonly pipe = new T.MeshBasicMaterial({ color: 0x4a1c14, side: T.DoubleSide });
  private readonly concrete = new T.MeshStandardMaterial({ color: 0x9c988e, roughness: 0.95, side: T.DoubleSide });
  private readonly shed = snow.cover(new T.MeshStandardMaterial({ color: 0x9c988e, roughness: 0.95, side: T.DoubleSide }), { up: "abs(normalize(vSnowUp).y)" });
  private readonly exit = new T.MeshBasicMaterial({ map: exits() });
  private readonly lampShape = new T.BoxGeometry(0.22, 0.07, 1.1);

  constructor(ways: Route[], noise: T.Texture) {
    for (const way of ways) for (const tunnel of way.file.tunnels ?? []) {
      const ends = [tunnel.from_m, tunnel.to_m].map((s, k) => { const q = way.at(s), d = k ? -1 : 1; return { at: { e: q.e, n: q.n, h: q.h, te: q.te * d, tn: q.tn * d } }; });
      this.bores.push({ way, tunnel, pieces: new Map(), ends });
      if (!tunnel.shed) this.mouths.push(...ends.map((m) => m.at));
    }
    this.lining = new T.MeshBasicMaterial({ side: T.DoubleSide });
    this.lining.shadowSide = T.DoubleSide;
    this.lining.onBeforeCompile = (s) => {
      s.uniforms.uNoise = { value: noise };
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 lay; varying vec4 vLay; varying float vFar;").replace("#include <project_vertex>", "#include <project_vertex>\nvLay = lay; vFar = -mvPosition.z;");
      // lay = metres from the middle, metres along, height, metres round the lining
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec4 vLay; varying float vFar; uniform sampler2D uNoise;").replace("#include <map_fragment>", `
        float x = abs(vLay.x), s_ = vLay.y, y = vLay.z, r = vLay.w;
        vec4 a = texture2D(uNoise, vec2(s_, r) / 14.), b = texture2D(uNoise, vec2(s_, r) / 2.3);
        vec3 c = mix(vec3(.19, .187, .178), vec3(.29, .283, .27), a.r * .6 + b.g * .25);
        float close_ = 1. - smoothstep(30., 110., vFar);
        float joint = smoothstep(.03, .0, abs(fract(s_ / 6.) - .5) * 6.) + smoothstep(.025, .0, abs(y - 1.95)) + smoothstep(.025, .0, abs(y - 3.4));
        c *= 1. - .45 * min(1., joint) * close_ * step(.4, y);
        c *= 1. - .22 * smoothstep(.55, .8, texture2D(uNoise, vec2(s_ / 3., r / 30.)).b) * step(.4, y);            // damp streaks
        float tray = smoothstep(.09, .06, abs(y - 2.7)) + smoothstep(.05, .03, abs(y - 4.15));                       // cable trays
        c = mix(c, vec3(.07), min(1., tray) * .8);
        float roof = step(5.3, y);
        vec2 v = vec2(abs(fract(s_ / 8.) - .5) * 8., abs(x - 1.5));
        c = mix(c, vec3(.05), roof * step(v.x, 1.1) * step(v.y, .42) * (.55 + .45 * step(.5, fract(v.x * 6.))));          // air vents
        float kerb = step(y, .22);
        c = mix(c, mix(vec3(.04), vec3(.75), step(.5, fract(s_ / 2.))), kerb * .9);
        float d = (fract(s_ / ${LAMPS.toFixed(1)}) - .5) * ${LAMPS.toFixed(1)};
        float glow = exp(-d * d / 7.) * exp(-pow((y - 5.) / 2.6, 2.)) * smoothstep(0.6, 3.4, x);
        diffuseColor.rgb = c * (vec3(.42, .415, .40) + vec3(1.15, 1.13, 1.05) * glow + .16 * smoothstep(0., 3., y));`);
    };
  }

  /** The named tunnel over a place on a road, reaching a little past its ends. */
  over(way: Route, s: number, past = 0): Tunnel | undefined { return way.file.tunnels?.find((t) => s > t.from_m - past && s < t.to_m + past); }
  /** Metres to the nearest way out; 0 in the open and under a snow shed. */
  depth(way: Route, s: number): number { const t = this.over(way, s); return t && !t.shed ? Math.min(s - t.from_m, t.to_m - s) : 0; }
  static hides(depth: number) { return depth > BURIED; }

  update(e: number, n: number, inside: boolean) {
    for (const b of this.bores) {
      const { from_m: from, to_m: to } = b.tunnel, view = inside ? 900 : 520, count = Math.ceil((to - from) / PIECE);
      let built = 0;
      for (let k = 0; k < count; k++) {
        const q = b.way.at(from + (k + 0.5) * PIECE), d = Math.hypot(q.e - e, q.n - n), had = b.pieces.get(k);
        if (had && d > view + 150) { had.traverse((o) => { if (o instanceof T.InstancedMesh) o.dispose(); else if (o instanceof T.Mesh) o.geometry.dispose(); }); this.group.remove(had); b.pieces.delete(k); }
        else if (!had && d < view && built < 3) { const g = this.piece(b, from + k * PIECE, Math.min(to, from + (k + 1) * PIECE)); b.pieces.set(k, g); this.group.add(g); built++; }
      }
      b.ends.forEach((end, k) => {
        const d = Math.hypot(end.at.e - e, end.at.n - n);
        if (!end.group && d < 2600) { end.group = this.front(b, end.at, k); this.group.add(end.group); }
        if (end.group) end.group.visible = d < 2600;
      });
    }
  }

  private profile(half: number): [number, number][] {
    const right = HALF.map(([x, y]): [number, number] => [half + x, y]);
    return [...right.slice().map(([x, y]): [number, number] => [-x, y]), ...right.reverse()];
  }

  /** Carry a cross-section along the road. */
  private sweep(way: Route, from: number, to: number, rows: [number, number][], material: T.Material, o: { e: number; n: number }): T.Mesh {
    const steps = Math.max(1, Math.round((to - from) / 4)), w = rows.length, pos: number[] = [], lay: number[] = [], ids: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const s = from + ((to - from) * i) / steps, q = way.at(s);
      let round = 0;
      rows.forEach(([x, y], j) => {
        if (j) round += Math.hypot(x - rows[j - 1][0], y - rows[j - 1][1]);
        pos.push(q.e + q.tn * x - o.e, q.h + y, -(q.n - q.te * x - o.n)); lay.push(x, s, y, round);
        if (i && j) { const a = (i - 1) * w + j - 1, b = i * w + j - 1; ids.push(a, a + 1, b, a + 1, b + 1, b); }
      });
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("lay", new T.Float32BufferAttribute(lay, 4));
    g.setIndex(ids); g.computeVertexNormals();
    return new T.Mesh(g, material);
  }

  private piece(b: Bore, from: number, to: number): T.Group {
    const { way, tunnel } = b, group = new T.Group(), o = way.at(from), half = way.half(from), wall = half + 1.1;
    group.position.set(o.e, 0, -o.n);
    const skin = this.sweep(way, from, to, this.profile(half), this.lining, o);
    skin.castShadow = true; group.add(skin);
    if (tunnel.shed) {
      const shell = this.sweep(way, from, to, [[-half - 2.2, -2], [-half - 2.2, 6.3], [half + 2.2, 6.3], [half + 2.2, -2]], this.shed, o);
      shell.castShadow = shell.receiveShadow = true; group.add(shell);
    }
    const ring: [number, number][] = [];
    for (let i = 0; i <= 8; i++) ring.push([-wall + 0.3 + Math.cos((i * Math.PI) / 4) * 0.13, 3.72 + Math.sin((i * Math.PI) / 4) * 0.13]);
    group.add(this.sweep(way, from, to, ring, this.pipe, o));
    const first = Math.ceil((from - LAMPS / 2) / LAMPS), n = Math.floor((to - LAMPS / 2 - 0.01) / LAMPS) - first + 1, t = new T.Object3D();
    if (n > 0) {
      const lamps = new T.InstancedMesh(this.lampShape, this.lamp, n * 2);
      for (let i = 0; i < n * 2; i++) {
        const q = way.at((first + (i >> 1) + 0.5) * LAMPS), x = (i % 2 ? 1 : -1) * (half - 0.42);
        t.position.set(q.e + q.tn * x - o.e, q.h + 5.36, -(q.n - q.te * x - o.n)); t.rotation.y = Math.atan2(q.te, -q.tn); t.updateMatrix(); lamps.setMatrixAt(i, t.matrix);
      }
      lamps.computeBoundingSphere(); group.add(lamps);
    }
    for (let s = Math.ceil(from / EXITS) * EXITS; s < to && !tunnel.shed; s += EXITS) {
      const q = way.at(s), x = -wall + 0.1, board = new T.Mesh(new T.PlaneGeometry(1.5, 0.75), this.exit);
      board.position.set(q.e + q.tn * x - o.e, q.h + 1.95, -(q.n - q.te * x - o.n)); board.rotation.y = Math.atan2(q.tn, q.te);
      group.add(board);
    }
    return group;
  }

  /** The outside of a mouth. Local z points out of the hill, y up. */
  private front(b: Bore, m: Mouth, k: number): T.Group {
    const group = new T.Group(), half = b.way.half(0), portal = b.tunnel.portals[k];
    group.position.set(m.e, m.h, -m.n); group.rotation.y = Math.atan2(-m.te, m.tn);
    const wide = portal ? 10.5 : half + 2.2, high = portal ? 9 : 6.3, face = new T.Shape();
    face.moveTo(-wide, -2.5); face.lineTo(-wide, high); face.lineTo(wide, high); face.lineTo(wide, -2.5); face.closePath();
    const hole = new T.Path(), rim = this.profile(half);
    rim.forEach(([x, y], i) => { if (i) hole.lineTo(x, Math.max(-2.4, i === rim.length - 1 ? -2.4 : y)); else hole.moveTo(x, -2.4); });
    hole.closePath(); face.holes.push(hole);
    const put = (g: T.BufferGeometry, mat: T.Material | T.Material[], x: number, y: number, z: number) => { const o = new T.Mesh(g, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; group.add(o); return o; };
    put(new T.ShapeGeometry(face), this.concrete, 0, 0, 0);
    if (!portal) return group;

    const stone = new T.MeshStandardMaterial({ map: bands(), roughness: 0.95 }), wood = new T.MeshStandardMaterial({ map: planks(), roughness: 0.7, side: T.DoubleSide });
    const green = snow.cover(new T.MeshStandardMaterial({ color: 0x2f6f4d, roughness: 0.55, metalness: 0.25, side: T.DoubleSide }), { up: "abs(normalize(vSnowUp).y)" }), lit = new T.MeshBasicMaterial({ color: 0xc9a24f, side: T.DoubleSide });
    const box = (x: number, y: number, z: number) => new T.BoxGeometry(x, y, z), long = LONG[portal.look], in_ = 7.4;
    for (const x of [-1, 1]) {
      put(box(0.9, 9, long), this.concrete, x * (in_ + 0.45), 2, long / 2);
      put(new T.PlaneGeometry(long, 6.2), lit, x * (in_ - 0.02), 3.1, long / 2).rotation.y = (-x * Math.PI) / 2;
      put(box(1.9, 9.2, 1.7), stone, x * (in_ + 0.95), 2, long - 0.5);
    }
    put(new T.PlaneGeometry(in_ * 2, long), wood, 0, 6.35, long / 2).rotation.x = Math.PI / 2;
    for (const x of [-5.6, 5.6]) for (let z = 1.5; z < long - 1; z += 2.4) put(box(0.3, 0.08, 1), this.lamp, x, 6.28, z).castShadow = false;
    const roof = (pts: [number, number][], z0: number, z1: number, mat: T.Material) => {
      const s = new T.Shape(); pts.forEach(([x, y], i) => { if (i) s.lineTo(x, y); else s.moveTo(x, y); }); s.closePath();
      return put(new T.ExtrudeGeometry(s, { depth: z1 - z0, bevelEnabled: false }), mat, 0, 0, z0);
    };
    const words = (w: number, h: number, y: number, tilt = 0) => {
      const o = put(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: lettering(portal.text), transparent: true, roughness: 0.6 }), 0, y, long + 1.24);
      o.rotation.z = tilt; o.castShadow = false;
    };
    if (portal.look === "hall") {                              // a tall house with a green gable roof
      roof([[-11, 6], [-10.7, 5.8], [0, 13.6], [10.7, 5.8], [11, 6], [0, 14.1]], -1, long + 2, green);
      roof([[-9.6, 6.3], [9.6, 6.3], [0, 13.3]], long - 0.4, long + 1.2, wood);
      roof([[-9.6, 6.3], [9.6, 6.3], [0, 13.3]], -0.6, 0, this.concrete);
      put(box(6.4, 5.2, long - 5), stone, -11.6, 0.6, long / 2 - 1.5);
      const lean = put(box(7.4, 0.2, long - 3.6), green, -11.8, 3.9, long / 2 - 1.5); lean.rotation.z = 0.24;
      words(11, 5.2, 8.7);
    } else {                                                   // a low wooden canopy that rises to the right, between concrete walls
      roof([[-10.6, 6.2], [10.6, 6.2], [10.6, 9.9], [-10.6, 7.9]], long - 0.6, long + 1.2, wood);
      roof([[-10.9, 7.9], [10.9, 9.95], [10.9, 10.25], [-10.9, 8.2]], -1, long + 1.7, green);
      put(box(26, 7, 0.8), this.concrete, 0, 9.2, -1.4);
      const side = put(box(0.7, 8, 30), this.concrete, 11.2, 2.2, long + 13); side.rotation.y = 0.04;
      put(box(5.6, 4.6, 6), stone, -11.8, 0.4, long - 4);
      words(12.5, 2.4, 7.55, 0.055);
    }
    return group;
  }
}

function picture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): T.CanvasTexture {
  const g = document.createElement("canvas").getContext("2d")!;
  g.canvas.width = w; g.canvas.height = h; draw(g);
  const t = new T.CanvasTexture(g.canvas);
  t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}
const exits = once(() => menuPicture(["← EXIT →"], 384, 192, "#0d8a72", "#f2fffb"));
/** Grey stone with pale bands, as on the pillars. */
const bands = once(() => picture(128, 512, (g) => {
  for (let y = 0; y < 512; y += 16) for (let x = -16; x < 128; x += 32) {
    const pale = Math.floor(y / 64) % 3 === 2, v = (pale ? 196 : 104) + ((x * 7 + y * 13) % 31) - 12;
    g.fillStyle = `rgb(${v},${v - 4},${v - 12})`; g.fillRect(x + (y % 32 ? 16 : 0), y, 31, 15);
  }
}));
const planks = once(() => {
  const t = picture(256, 256, (g) => {
    for (let y = 0; y < 256; y += 21) { const v = (y * 37) % 23; g.fillStyle = `rgb(${134 + v},${72 + v * 0.6},${42 + v * 0.4})`; g.fillRect(0, y, 256, 21); g.fillStyle = "rgba(40,18,10,.6)"; g.fillRect(0, y, 256, 2); }
  });
  t.repeat.set(0.35, 0.35);
  return t;
});
const lettering = (lines: string[]) => picture(1024, lines.length > 2 ? 484 : 196, (g) => {
  const big = lines.reduce((a, t, i) => (t.length > 14 && i ? i : a), lines.length - 1), room = g.canvas.height / (lines.length + 0.6);
  g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#f3f4f4"; g.shadowColor = "rgba(0,0,0,.55)"; g.shadowOffsetX = g.shadowOffsetY = 4;
  lines.forEach((t, i) => { let s = i === big ? 92 : 56; do g.font = `800 ${s}px Arial,sans-serif`; while (g.measureText(t).width > 980 && (s -= 2)); g.fillText(t, 512, room * (i + 0.8)); });
});
