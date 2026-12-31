import * as T from "three";
import type { Motion } from "./physics";
import { Pen, type Face, type Guide, type Reading } from "./pen";
import { CLOCKS } from "./clocks";
import type { BikeId } from "./specs";

/** Picture dots for each millimetre, and the shortest time between two pictures. */
const FINE = 4, LIFE = 66;

/** A bike's working instruments: one picture, shown on the bike and on the screen. */
export class Dash {
  readonly canvas = document.createElement("canvas");
  private readonly face: Face;
  private readonly still = document.createElement("canvas");
  private readonly pen: Pen;
  private readonly map: T.CanvasTexture;
  /** The speed the picture shows now, in km/h, for anything that shows it again beside. */
  speed = 0;
  /** Set by whoever knows the way, for bikes whose screen can show it. */
  guide?: Guide;
  /** The indicator that is bright now, -1 for left. */
  side = 0;
  readonly maps: boolean;
  private mode = "";
  private changed = -Infinity;
  private last = "";
  private due = 0;

  constructor(readonly id: BikeId) {
    const face = this.face = CLOCKS[id], [w, h] = face.size;
    this.maps = !!face.maps;
    for (const c of [this.canvas, this.still]) { c.width = w * FINE; c.height = h * FINE; }
    const set = (c: HTMLCanvasElement) => { const g = c.getContext("2d")!; g.setTransform(FINE, 0, 0, FINE, (w / 2) * FINE, (h / 2) * FINE); return new Pen(g); }, back = set(this.still);
    const { g } = back; g.beginPath(); for (const part of face.parts) { part.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); } g.clip();
    face.back(back); this.pen = set(this.canvas);
    this.map = new T.CanvasTexture(this.canvas); this.map.colorSpace = T.SRGBColorSpace; this.map.anisotropy = 4;
  }

  /** The case with the picture on its front, in metres. */
  build(shell: T.Material, metal: T.Material): T.Group {
    const { face, map } = this, [w, h] = face.size, all = new T.Group(), mm = 0.001;
    const add = (g: T.BufferGeometry, m: T.Material, z: number) => { g.scale(mm, mm, mm).translate(0, 0, z); const mesh = new T.Mesh(g, m); mesh.castShadow = true; all.add(mesh); };
    for (const part of face.parts) add(new T.ExtrudeGeometry(new T.Shape(part.map(([x, y]) => new T.Vector2(x, -y))), { depth: 20, bevelSize: 1.5, bevelThickness: 1.5, bevelSegments: 2 }), shell, 0);
    for (const [x, y, r] of face.rings ?? []) add(new T.TorusGeometry(r, 2.2, 10, 56).translate(x, -y, 0), metal, 0.0215);
    add(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map, alphaTest: 0.5, fog: false, toneMapped: false }), 0.0222);
    return all;
  }

  /** Bring the picture up to date, a few times a second at most. */
  show(b: Motion) {
    const now = performance.now();
    if (now < this.due) return;
    const { up } = b.spec.engine, still = Math.max(b.speed, b.reverse) < 0.3, time = new Date(), top = up[1];
    if (b.mode.name !== this.mode) { if (this.mode) this.changed = now; this.mode = b.mode.name; }
    const { guide } = this, r: Reading = {
      speed: (b.speed + b.reverse) * 3.6, rpm: b.rpm, gear: b.reverse > 0.05 ? "R" : still ? "N" : String(b.gear), trip: Math.abs(b.wheel * b.spec.tyres.rear[0]) / 1000, height: b.h, mode: b.mode.name.split(" ")[0],
      clock: `${time.getHours()}:${String(time.getMinutes()).padStart(2, "0")}`, warn: b.rpm > top * 0.95 ? 2 : b.rpm > top * 0.86 ? 1 : 0, blink: Math.floor(now / 100) % 2 === 0, eco: !still && b.rpm < top * 0.5, fresh: now - this.changed < 3000, guide, side: this.side,
    };
    const key = [Math.round(r.speed * 2), Math.round(r.rpm / 40), r.gear, r.trip.toFixed(1), Math.round(r.height), r.mode, r.clock, r.warn, r.warn && r.blink, r.eco, r.fresh, r.side, guide && [guide.far, guide.onto, guide.compass, guide.path.slice(0, 3).map((p) => p.map((v) => v.toFixed(1)))]].join();
    if (key === this.last) return;
    this.last = key; this.due = now + LIFE; this.speed = Math.round(r.speed);
    const { g } = this.pen; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.canvas.width, this.canvas.height); g.drawImage(this.still, 0, 0); g.restore();
    this.face.live(this.pen, r); this.map.needsUpdate = true;
  }

  dispose() { this.canvas.remove(); this.map.dispose(); }
}
