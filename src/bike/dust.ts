import * as T from "three";
import type { Bike } from "./physics";
import { once } from "../world/textures";

const COUNT = 28, LIFE = 1.3;
const puff = once(() => {
  const g = document.createElement("canvas").getContext("2d")!;
  g.canvas.width = g.canvas.height = 64;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,.8)"); r.addColorStop(0.5, "rgba(255,255,255,.3)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(g.canvas);
});

/** What the back wheel throws up from an earth road: a few soft puffs, used again and again. */
export class Dust {
  readonly points: T.Points<T.BufferGeometry, T.PointsMaterial>;
  private readonly at = new Float32Array(COUNT * 3);
  private readonly tint = new Float32Array(COUNT * 4);
  private readonly age = new Float32Array(COUNT).fill(LIFE);
  private next = 0;
  private due = 0;

  constructor() {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(this.at, 3)); g.setAttribute("color", new T.BufferAttribute(this.tint, 4));
    this.points = new T.Points(g, new T.PointsMaterial({ map: puff(), vertexColors: true, transparent: true, depthWrite: false, size: 1.7 }));
    this.points.frustumCulled = false; this.points.visible = false;
  }

  /** bike: where it stands in the scene. */
  update(b: Bike, bike: T.Vector3, dt: number) {
    const share = b.way.dirt(b.s) * Math.min(1, b.speed / 9);
    if (!share && !this.points.visible) return;
    this.due += dt * share * (14 + b.speed);
    if (this.due > 1) {
      this.due = 0;
      const i = this.next = (this.next + 1) % COUNT;
      this.age[i] = 0; this.at.set([bike.x - Math.sin(b.heading) * b.spec.size.rear + Math.random() * 0.3 - 0.15, bike.y + 0.12, bike.z + Math.cos(b.heading) * b.spec.size.rear + Math.random() * 0.3 - 0.15], i * 3);
    }
    let any = false;
    for (let i = 0; i < COUNT; i++) {
      const t = (this.age[i] += dt) / LIFE;
      any ||= t < 1;
      this.at[i * 3 + 1] += dt * 0.55 * (1 - t);
      this.tint.set([0.62, 0.4, 0.25, Math.max(0, 1 - t) * Math.min(1, t * 6) * 0.6], i * 4);
    }
    this.points.visible = any;
    this.points.geometry.attributes.position.needsUpdate = this.points.geometry.attributes.color.needsUpdate = true;
  }
}
