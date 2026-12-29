import { clamp } from "../data";

/** Metres and radians: the height looked at, the distance and its limits, and the first angle, 0 being behind the bike. */
export interface Stand { up: number; far: number; near: number; most: number; yaw: number; pitch: number }
const RIDE: Stand = { up: 0.8, far: 4.2, near: 2, most: 9, yaw: 0, pitch: 0.16 };
const REST = 3;                                // seconds after the last touch before the view goes back behind the bike

/** Turning the view round the bike: drag, scroll or pinch, or hold Q and E. */
export class Orbit {
  yaw = 0; pitch = RIDE.pitch; far = RIDE.far;
  /** How much this view has taken over, 0 to 1. */
  blend = 0;
  private stand = RIDE;
  /** In the garage. */
  shown = false;
  /** Turning by itself, until touched. */
  private idle = false;
  private wait = 0;
  private spin = 0;
  /** From the rider's own eyes: the head turns, the eye stays. */
  first = false;
  private readonly fingers = new Map<number, { x: number; y: number }>();

  constructor(view: HTMLElement, private readonly free: () => boolean) {
    view.addEventListener("pointerdown", (e) => { if (e.button || !this.usable) return; view.setPointerCapture(e.pointerId); this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
    view.addEventListener("pointermove", (e) => {
      const f = this.fingers.get(e.pointerId);
      if (!f) return;
      const dx = e.clientX - f.x, dy = e.clientY - f.y, other = [...this.fingers].find(([id]) => id !== e.pointerId)?.[1];
      if (other) this.zoom(Math.hypot(f.x - other.x, f.y - other.y) / Math.max(20, Math.hypot(e.clientX - other.x, e.clientY - other.y)));
      else { this.touched(); this.yaw -= dx * 0.008; this.pitch = clamp(this.pitch + dy * 0.005, -0.12, 1.35); }
      f.x = e.clientX; f.y = e.clientY;
    });
    for (const t of ["pointerup", "pointercancel", "lostpointercapture"] as const) view.addEventListener(t, (e) => this.fingers.delete(e.pointerId));
    view.addEventListener("wheel", (e) => { if (!this.usable) return; e.preventDefault(); this.zoom(Math.exp(clamp(e.deltaY, -60, 60) * 0.004)); }, { passive: false });
    addEventListener("keydown", (e) => { if (!(e.target instanceof HTMLInputElement) && !e.metaKey && !e.ctrlKey && this.usable) this.spin = e.code === "KeyQ" ? 1 : e.code === "KeyE" ? -1 : this.spin; });
    addEventListener("keyup", (e) => { if (e.code === "KeyQ" || e.code === "KeyE") this.spin = 0; });
    addEventListener("blur", () => { this.spin = 0; this.fingers.clear(); });
  }

  private get usable() { return this.shown || this.free(); }
  private touched() { this.wait = REST; this.idle = false; }
  private zoom(by: number) { this.touched(); this.far = clamp(this.far * by, this.stand.near, this.stand.most); }

  /** Stand in front of something in the garage and turn slowly round it. */
  show(stand: Stand) { Object.assign(this, { stand, yaw: stand.yaw, pitch: stand.pitch, far: stand.far, shown: true, idle: true, blend: 1 }); }
  leave() { Object.assign(this, { stand: RIDE, yaw: 0, pitch: RIDE.pitch, far: RIDE.far, shown: false, idle: false, blend: 0, wait: 0 }); }

  update(dt: number, moving: boolean) {
    if (this.spin) { this.touched(); this.yaw += (this.first && !this.shown ? -1 : 1) * this.spin * 1.9 * dt; }
    if (this.first && !this.shown) { this.yaw = clamp(this.yaw, -2.5, 2.5); this.pitch = clamp(this.pitch, RIDE.pitch - 0.7, RIDE.pitch + 0.8); }
    if (this.fingers.size) this.wait = Math.max(this.wait, 0.5);
    if (this.shown) { if (this.idle && !matchMedia("(prefers-reduced-motion: reduce)").matches) this.yaw += 0.22 * dt; return; }
    if (moving || !this.free()) this.wait -= dt;                 // stopped, the view stays where it was put
    const on = this.wait > 0, was = this.blend;
    this.blend = clamp(was + (on ? 5 : -1.6) * dt, 0, 1);
    if (!this.blend && was) this.leave();
  }

  /** How far the head is turned, to the right and up. The land follows the finger. */
  get head() { const k = this.blend ** 2 * (3 - 2 * this.blend); return { right: this.yaw * k, up: (this.pitch - RIDE.pitch) * k }; }

  /** Eye and target in map metres. */
  view(b: { e: number; n: number; h: number; heading: number }) {
    const a = b.heading + Math.PI + this.yaw, flat = Math.cos(this.pitch) * this.far, { up } = this.stand;
    return { eye: { e: b.e + Math.sin(a) * flat, n: b.n + Math.cos(a) * flat, h: b.h + up + Math.sin(this.pitch) * this.far }, at: { e: b.e, n: b.n, h: b.h + up } };
  }
}
