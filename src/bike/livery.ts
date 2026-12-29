import * as T from "three";
import type { Paint } from "./looks";
import type { Finishes } from "./shapes";

type Spot = [z: number, y: number];
const SIZE = 2048, Z = 1.1, Y = 0.15, SCALE = SIZE / (2 * Z);      // the canvas shows the right side above the left, from 1.1 m in front to 1.1 m behind

/** Draws on both sides of a bike at once, in the bike's own metres. */
export interface Pen {
  fill(color: number): void;
  /** A patch by its corners, or by a smooth line through them. */
  patch(color: number, line: Spot[], smooth?: boolean): void;
  line(color: number, wide: number, line: Spot[], smooth?: boolean): void;
  /** Lettering centred on a point, high metres tall. */
  text(words: string, at: Spot, high: number, color: number, turn?: number, font?: string): void;
  /** Broken blotches inside a patch. */
  camo(colors: number[], line: Spot[], size: number): void;
}
export type Draw = (pen: Pen, p: Paint) => void;

const css = (c: number) => `#${c.toString(16).padStart(6, "0")}`;

/** The painted scheme of a bike: one picture wrapped over its tank, panels and mudguards from each side. */
export class Livery {
  readonly skin: T.MeshStandardMaterial;
  private readonly g: CanvasRenderingContext2D;
  private readonly map: T.CanvasTexture;

  constructor(make: Finishes) {
    const c = document.createElement("canvas"); c.width = c.height = SIZE;
    this.g = c.getContext("2d")!; this.map = new T.CanvasTexture(c); this.map.colorSpace = T.SRGBColorSpace; this.map.anisotropy = 4;
    this.skin = make.make(0xffffff, 0.24, 0.2, { map: this.map });
  }

  /** Give a part its place in the picture. Triangles are kept apart, so left and right never mix. */
  wrap(part: T.BufferGeometry): T.BufferGeometry {
    const g = part.index ? part.toNonIndexed() : part, at = g.attributes.position, uv = new Float32Array(at.count * 2);
    for (let i = 0; i < at.count; i += 3) {
      const left = at.getX(i) + at.getX(i + 1) + at.getX(i + 2) < 0;
      for (let k = i; k < i + 3; k++) { uv[k * 2] = (left ? Z + at.getZ(k) : Z - at.getZ(k)) / (2 * Z); uv[k * 2 + 1] = (left ? 0 : 0.5) + (at.getY(k) - Y) / (2 * Z); }
    }
    g.setAttribute("uv", new T.BufferAttribute(uv, 2));
    return g;
  }

  paint(p: Paint, draw: Draw) {
    const { g } = this;
    this.skin.roughness = p.matt ? 0.55 : 0.22;
    for (const side of [1, -1]) {
      const at = ([z, y]: Spot): [number, number] => [(Z - side * z) * SCALE, (side > 0 ? SIZE / 2 : SIZE) - (y - Y) * SCALE];
      const trace = (line: Spot[], smooth: boolean, closed: boolean) => {
        const q = line.map(at), n = q.length, mid = (i: number): [number, number] => [(q[i % n][0] + q[(i + 1) % n][0]) / 2, (q[i % n][1] + q[(i + 1) % n][1]) / 2];
        g.beginPath();
        if (!smooth) q.forEach((s) => g.lineTo(...s));
        else if (closed) { g.moveTo(...mid(n - 1)); for (let i = 0; i < n; i++) g.quadraticCurveTo(...q[i], ...mid(i)); }
        else { g.moveTo(...q[0]); for (let i = 1; i < n - 1; i++) g.quadraticCurveTo(...q[i], ...(i === n - 2 ? q[n - 1] : mid(i))); }
        if (closed) g.closePath();
      };
      g.save(); g.beginPath(); g.rect(0, side > 0 ? 0 : SIZE / 2, SIZE, SIZE / 2); g.clip();
      draw({
        fill: (c) => { g.fillStyle = css(c); g.fillRect(0, 0, SIZE, SIZE); },
        patch: (c, line, smooth = false) => { trace(line, smooth, true); g.fillStyle = css(c); g.fill(); },
        line: (c, wide, line, smooth = false) => { trace(line, smooth, false); g.strokeStyle = css(c); g.lineWidth = wide * SCALE; g.lineCap = "butt"; g.lineJoin = "round"; g.stroke(); },
        text: (words, s, high, c, turn = 0, font = "italic 800") => { const [x, y] = at(s); g.save(); g.translate(x, y); g.rotate(-turn * side); g.fillStyle = css(c); g.textAlign = "center"; g.textBaseline = "middle"; g.font = `${font} ${high * SCALE * 1.35}px system-ui, sans-serif`; g.fillText(words, 0, 0); g.restore(); },
        camo: (colors, line, size) => {
          let seed = 7; const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647, zs = line.map((s) => s[0]), ys = line.map((s) => s[1]), low = [Math.min(...zs), Math.min(...ys)], far = [Math.max(...zs) - low[0], Math.max(...ys) - low[1]];
          g.save(); trace(line, true, true); g.clip();
          for (let i = 0; i < 90; i++) { const z = low[0] + next() * far[0], y = low[1] + next() * far[1]; g.fillStyle = css(colors[i % colors.length]); for (let k = 0; k < 9; k++) { const [x, v] = at([z + (next() - 0.5) * size, y + (next() - 0.5) * size * 0.8]), d = size * SCALE * (0.1 + next() * 0.2); g.fillRect(x, v, d * 1.5, d); } }
          g.restore();
        },
      }, p);
      g.restore();
    }
    this.map.needsUpdate = true;
  }
}
