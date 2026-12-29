import * as T from "three";
import { clamp } from "../data";
import { Ground, TILE, type Tile } from "./ground";

const CELLS = 16, NEAR = 42, VIEW = 135;      // a patch is 16 x 16 terrain cells (32 m)
const WIDE = 512, TALL = 256;                 // size of the height picture kept in memory

/** Real relief for steep rock near the rider: ledges, blocks and overhangs standing out from the smooth terrain. */
export class Cliffs {
  readonly group = new T.Group();
  private readonly patches = new Map<string, { tile: Tile; detail: number; mesh?: T.Mesh; e: number; n: number }>();
  private readonly shape: Uint8ClampedArray;
  private readonly noise: Uint8Array;

  constructor(private readonly ground: Ground, private readonly route: { clearance(e: number, n: number): number }) {
    const g = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    g.canvas.width = WIDE; g.canvas.height = TALL;
    g.drawImage(ground.rock.shape.image as ImageBitmap, 0, 0, WIDE, TALL);
    this.shape = g.getImageData(0, 0, WIDE, TALL).data;
    this.noise = ground.noise.image.data as Uint8Array;
  }

  /** How far the rock picture stands out at a point on it, 0 to 1. */
  private out(u: number, v: number): number {
    const x = (u - Math.floor(u)) * WIDE, y = (v - Math.floor(v)) * TALL, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, d = this.shape;
    const at = (a: number, b: number) => d[((b & (TALL - 1)) * WIDE + (a & (WIDE - 1))) * 4 + 2];
    return ((at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g) / 255;
  }

  private rough(e: number, n: number, size: number, ch: number): number {
    const x = Math.floor((e / size - Math.floor(e / size)) * 256), y = Math.floor((n / size - Math.floor(n / size)) * 256);
    return this.noise[((y & 255) * 256 + (x & 255)) * 4 + ch] / 255;
  }

  update(e: number, n: number) {
    const size = CELLS * 2, ci = Math.floor(e / size), cj = Math.floor(n / size), reach = Math.ceil(VIEW / size);
    let next: { key: string; i: number; j: number; d: number; detail: number } | undefined;
    for (const [key, p] of this.patches) if (Math.hypot(p.e - e, p.n - n) > VIEW + 60 || this.ground.tiles.get(`${p.tile.info.east},${p.tile.info.north}`) !== p.tile) this.drop(key);
    for (let i = ci - reach; i <= ci + reach; i++) for (let j = cj - reach; j <= cj + reach; j++) {
      const d = Math.hypot(Math.max(i * size - e, 0, e - (i + 1) * size), Math.max(j * size - n, 0, n - (j + 1) * size));
      if (d > VIEW) continue;
      const key = `${i},${j}`, have = this.patches.get(key), detail = d < NEAR ? 8 : 4;
      if (have && (have.detail >= detail && (have.detail === detail || d < NEAR + 20 || !have.mesh) || !have.mesh)) continue;
      if (!next || d < next.d) next = { key, i, j, d, detail };
    }
    if (next) this.build(next.key, next.i * size, next.j * size, next.detail);
  }

  private drop(key: string) {
    const p = this.patches.get(key);
    if (p?.mesh) { this.group.remove(p.mesh); p.mesh.geometry.dispose(); }
    this.patches.delete(key);
  }

  private build(key: string, east: number, north: number, detail: number) {
    const te = Math.floor(east / TILE) * TILE, tn = Math.floor(north / TILE) * TILE, t = this.ground.tiles.get(`${te},${tn}`);
    if (!t) return;
    this.drop(key);
    const entry: { tile: Tile; detail: number; mesh?: T.Mesh; e: number; n: number } = { tile: t, detail, e: east + CELLS, n: north + CELLS };
    this.patches.set(key, entry);
    if (t.cell > 2.1) return;                 // coarse tiles are far from the road

    // Slope, rockiness and room beside the road at the terrain points.
    const w = CELLS + 1, node = new Float32Array(w * w * 5), x0 = east - te, y0 = north - tn;
    let rocky = false;
    const h = (x: number, y: number) => (x < 0 || y < 0 || x > TILE || y > TILE ? this.ground.height(te + x, tn + y) : undefined) ?? Ground.sample(t, x, y);
    // Measured one point beyond the patch on every side, then averaged, so the foot of the rock runs smoothly.
    const o = w + 2, raw = new Float32Array(o * o * 4);
    for (let y = 0, k = 0; y < o; y++) for (let x = 0; x < o; x++, k += 4) {
      const a = x0 + (x - 1) * 2, b = y0 + (y - 1) * 2, gx = (h(a + 2, b) - h(a - 2, b)) / 4, gy = (h(a, b + 2) - h(a, b - 2)) / 4, q = 1 / Math.hypot(gx, gy, 1);
      const e = te + a, n = tn + b, z = h(a, b), green = clamp((3450 - z) / 300, 0, 1) * (z > 2100 ? 1 : 0);
      raw.set([-gx * q, q, gy * q, 1 - q - green * 0.17 + (this.rough(e, n, 16, 0) - 0.5) * 0.16 + (this.rough(e, n, 128, 1) - 0.5) * 0.14], k);
    }
    for (let y = 0, k = 0; y < w; y++) for (let x = 0; x < w; x++, k += 5) {
      const sum = [0, 0, 0, 0];
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
        const at = ((y + j) * o + x + i) * 4, share = (i === 1 ? 2 : 1) * (j === 1 ? 2 : 1) / 16;
        for (let c = 0; c < 4; c++) sum[c] += raw[at + c] * share;
      }
      const c = clamp((sum[3] - 0.3) / 0.12, 0, 1);
      node.set([sum[0], sum[1], sum[2], c, c > 0 ? this.route.clearance(east + x * 2, north + y * 2) : 0], k);
      rocky ||= c > 0.25;
    }
    if (!rocky) return;

    const side = CELLS * detail + 1, ids: number[] = [], index = new Int32Array(side * side).fill(-1);
    const pos: number[] = [], base: number[] = [], uv: number[] = [], box = this.ground.nearBox, v = [0, 0, 0, 0, 0];
    const vertex = (i: number, j: number): number => {
      const at = j * side + i;
      if (index[at] >= 0) return index[at];
      const u = i / detail, w_ = j / detail, a = Math.min(CELLS - 1, Math.floor(u)), b = Math.min(CELLS - 1, Math.floor(w_)), f = u - a, g = w_ - b;
      const k = (b * w + a) * 5, up = w * 5;
      for (let c = 0; c < 5; c++) v[c] = (node[k + c] * (1 - f) + node[k + 5 + c] * f) * (1 - g) + (node[k + up + c] * (1 - f) + node[k + up + 5 + c] * f) * g;
      const x = x0 + u * 2, y = y0 + w_ * 2, e = te + x, n = tn + y, z = Ground.sample(t, x, y);
      // The same two side views the surface picture uses, so shape and picture agree.
      const ax = Math.abs(v[0]), az = Math.abs(v[2]), s = clamp((ax / (ax + az + 0.001) - 0.4) / 0.2, 0, 1), turn = s * s * (3 - 2 * s);
      let out = 0;
      if (turn < 1) out += (1 - turn) * (this.out(e / 18, z / 9) * 1.15 + this.out(e / 71 + 0.3, z / 36) * 2.1);
      if (turn > 0) out += turn * (this.out((-n + 7) / 18, z / 9) * 1.15 + this.out((-n + 7) / 71 + 0.3, z / 36) * 2.1);
      const room = clamp((v[4] - 1.6) * 0.75, 0, 3);
      const d = v[3] * Math.min(out, room) - (1 - v[3]) * 0.5, l = 1 / Math.hypot(v[0], v[1] * 0.45, v[2]);
      pos.push(x - x0 + v[0] * l * d, z + v[1] * 0.45 * l * d, -(y - y0) + v[2] * l * d);
      base.push(v[0], v[1], v[2]);
      uv.push((e - box.west) / (box.east - box.west), (n - box.south) / (box.north - box.south));
      return (index[at] = pos.length / 3 - 1);
    };
    for (let y = 0; y < CELLS; y++) for (let x = 0; x < CELLS; x++) {
      const k = (y * w + x) * 5 + 3;
      if (Math.max(node[k], node[k + 5], node[k + w * 5], node[k + w * 5 + 5]) < 0.05 || !this.ground.mine(east + x * 2 + 1, north + y * 2 + 1)) continue;
      for (let j = y * detail; j < (y + 1) * detail; j++) for (let i = x * detail; i < (x + 1) * detail; i++) {
        const a = vertex(i, j), b = vertex(i + 1, j), c = vertex(i, j + 1), d = vertex(i + 1, j + 1);
        ids.push(a, b, c, b, d, c);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("base", new T.Float32BufferAttribute(base, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setIndex(ids); g.computeVertexNormals();
    const m = entry.mesh = new T.Mesh(g, this.ground.raised);
    m.position.set(east, 0, -north);
    m.castShadow = m.receiveShadow = true;
    this.group.add(m);
  }
}
