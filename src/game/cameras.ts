import * as T from "three";
import type { Bike } from "../bike/physics";
import { clamp, mix } from "../data";
import type { Ground } from "../world/ground";
import type { Crossing } from "./crossing";
import type { Orbit } from "./orbit";

export interface Fixed { e: number; n: number; h: number; dir: number; pitch: number }
export interface Point { e: number; n: number; h: number }
const LENS = 62, ACROSS = 46;             // degrees up and down, and the least side to side, for a phone held upright
const SIDE = 1.95, SWING = 0.9;            // the most the head turns, radians, and how fast
const UPRIGHT = new T.Vector3(0, 1, 0);
const NAMES = ["Chase", "Rider", "Trackside", "Drone"] as const;
export const DRONE = 3;
const BACK = 36, UP = 25, CLEAR = 24;      // where the drone flies: metres behind, above the bike, and least above the ground, over the trees

/** The ways to watch the ride, plus close-ups. Works in map metres around a moving origin. */
export class Cameras {
  mode = 0;
  origin = { e: 0, n: 0 };
  private started = false;
  private readonly smooth = { e: 0, n: 0, h: 0 };
  private post: Point & { s: number; way?: unknown } = { e: 0, n: 0, h: 0, s: 0 };
  private tilt = 0;
  /** 0 behind the bike, 1 up with the drone, eased. */
  private lift = 0;
  private sway = 0;
  /** The slope the rider's head follows: all of the road's, and some of each stone's, a moment later. */
  private pitch = 0;
  private readonly eye = new T.Vector3();
  private readonly aim = new T.Vector3();
  private readonly away = new T.Vector3();

  /** How far the head is turned from straight ahead, eased. */
  private turn = 0;

  constructor(readonly camera: T.PerspectiveCamera, private readonly bike: Bike, private readonly ground: Pick<Ground, "height">, readonly orbit: Orbit) {}

  get name() { return NAMES[this.mode]; }
  set(mode: number, glide = false) { this.mode = mode % NAMES.length; this.orbit.first = this.mode === 1; if (!this.orbit.shown) this.orbit.leave(); if (!glide) this.cut(); }      // a view asked for wins over looking round
  /** Jump to the new view instead of gliding there. */
  cut() { this.started = false; this.post.way = undefined; }

  /** The ride goes on on another grid: bring the eye along. */
  enter(over: Crossing) { Object.assign(this.smooth, over.spot(this.smooth)); this.post.way = undefined; }

  local(v: T.Vector3, p: Point) { return v.set(p.e - this.origin.e, p.h, -(p.n - this.origin.n)); }

  update(dt: number, riding: boolean, fixed: Fixed | null, close: { eye: Point; at: Point } | null, look?: Point, roof = false) {
    const { bike, eye, aim, camera } = this, fe = Math.sin(bike.heading), fn = Math.cos(bike.heading);
    camera.up.set(0, 1, 0);
    this.pitch += (bike.climb + (bike.grade - bike.climb) * 0.45 - this.pitch) * (1 - Math.exp(-dt * 14));
    const up = !roof && (this.mode === DRONE || (this.mode === 0 && !!look)) ? 1 : 0;
    this.lift += clamp((up - this.lift) * (1 - Math.exp(-dt * 1.6)), -0.6 * dt, 0.6 * dt);
    if (roof) this.lift = Math.max(0, this.lift - dt * 1.2);
    let want = 0;
    if (look) { const off = Math.atan2(look.e - bike.e, look.n - bike.n) - bike.heading; want = clamp(Math.atan2(Math.sin(off), Math.cos(off)), -SIDE, SIDE); }
    this.turn += clamp((want - this.turn) * (1 - Math.exp(-dt * 1.3)), -SWING * dt, SWING * dt);
    if (look) this.tilt = clamp((look.h - bike.h - 2) / Math.hypot(look.e - bike.e, look.n - bike.n), -0.35, 0.3);
    if (fixed) {
      this.local(eye, fixed);
      aim.set(eye.x + Math.sin(fixed.dir), eye.y + Math.tan(fixed.pitch), eye.z - Math.cos(fixed.dir));
    } else if (close) {
      this.local(eye, close.eye); this.local(aim, close.at);
    } else if (this.mode === 0 || this.mode === DRONE) {
      this.chase(dt, riding ? 4.6 : 5.6);
      this.sway += (bike.lean * 0.14 * (1 - this.lift) - this.sway) * (1 - Math.exp(-dt * 4));      // the horizon tips a little into the bend
      camera.up.set(Math.sin(this.sway) * fn, Math.cos(this.sway), Math.sin(this.sway) * fe);
      this.jolt(0.45 * (1 - this.lift));
    }
    else if (this.mode === 1) {
      const lean = Math.sin(bike.lean) * 1.45, [, tall, neck] = bike.spec.stance.shoulder, eyes = tall + 0.16, back = neck + 0.07 + eyes * (this.pitch + bike.nose * 0.6);      // the head tips back and forth with the bike
      this.local(eye, { e: bike.e + fn * lean - fe * back, h: bike.h + eyes * Math.cos(bike.lean) - (bike.front + bike.rear) * 0.5 + bike.stand * 0.1 - bike.heave * 0.45, n: bike.n - fe * lean - fn * back });
      this.local(aim, { e: bike.e + fe * 12 + fn * lean, h: bike.h + eyes - 2.3 - bike.stand * 1.9 + (this.pitch + Math.min(0, bike.nose) * 0.5) * 12, n: bike.n + fn * 12 - fe * lean });
      this.glance(1);
      const { right, up } = this.orbit.head;
      if (right || up) {
        const x = aim.x - eye.x, z = aim.z - eye.z, flat = Math.hypot(x, z), tilt = Math.atan2(aim.y - eye.y, flat) + up, c = Math.cos(right), s = Math.sin(right);
        aim.set(eye.x + x * c - z * s, eye.y + Math.tan(clamp(tilt, -1.3, 1.3)) * flat, eye.z + x * s + z * c);
      }
      camera.up.set(Math.sin(bike.lean * 0.55) * fn, Math.cos(bike.lean * 0.55), Math.sin(bike.lean * 0.55) * fe);
      this.jolt(0.7);
    } else this.trackside(fe, fn);
    if (this.orbit.blend && !fixed && !close && (this.mode !== 1 || this.orbit.shown)) {
      const v = this.orbit.view(bike), k = this.orbit.blend ** 2 * (3 - 2 * this.orbit.blend);
      v.eye.h = Math.max(v.eye.h, (this.ground.height(v.eye.e, v.eye.n) ?? -1e9) + 0.35, bike.h + 0.2);
      eye.lerp(this.local(this.away, v.eye), k); aim.lerp(this.local(this.away, v.at), k); camera.up.lerp(UPRIGHT, k).normalize();
    }
    // A wider lens at speed: the road rushes by.
    const tall = 2 * Math.atan(Math.tan((ACROSS * Math.PI) / 360) / camera.aspect) * (180 / Math.PI), lens = clamp(tall, this.orbit.shown ? 44 : LENS, 80) + (fixed || close || this.mode === 2 ? 0 : (tall > LENS ? 6 : 14) * clamp((bike.speed - 9) / 24, 0, 1));
    if (Math.abs(lens - camera.fov) > 0.05) { camera.fov += (lens - camera.fov) * (this.started ? 1 - Math.exp(-dt * 2) : 1); camera.updateProjectionMatrix(); }
    if (this.orbit.shown && innerHeight <= 500) camera.setViewOffset(innerWidth, innerHeight, innerWidth * 0.22, 0, innerWidth, innerHeight);
    else if (this.orbit.shown && innerWidth <= 760) camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * 0.22, innerWidth, innerHeight);
    else if (camera.view?.enabled) camera.clearViewOffset();
    this.started = true;
    camera.position.copy(eye); camera.lookAt(aim);
  }

  /** Rough ground shakes the picture: up and down with the springs, and over to the side that a rut tips the bike. */
  private jolt(share: number) {
    const { bike, eye, aim, camera } = this, loose = bike.way.dirt(bike.s);
    if (!loose || !share) return;
    const up = -(bike.front + bike.rear) * 0.8 * share * loose, over = -bike.cross * share * loose;
    eye.y += up; aim.y += up * 0.4;
    camera.up.x += over * Math.cos(bike.heading); camera.up.z += over * Math.sin(bike.heading); camera.up.normalize();
  }

  /** Turn the line of sight towards the view, keeping the eye where it is. */
  private glance(share: number, pitch = 1) {
    const { eye, aim } = this, a = this.turn * share, x = aim.x - eye.x, z = aim.z - eye.z, k = Math.min(1, Math.abs(this.turn) / 0.8) * pitch;
    aim.set(eye.x + x * Math.cos(a) - z * Math.sin(a), aim.y + (eye.y + this.tilt * Math.hypot(x, z) - aim.y) * k, eye.z + x * Math.sin(a) + z * Math.cos(a));
  }

  /** Behind the bike, rising to the drone as lift goes from 0 to 1. */
  private chase(dt: number, near: number) {
    const { bike, smooth, ground } = this, l = this.lift * this.lift * (3 - 2 * this.lift), t = this.started ? 1 - Math.exp(-dt * mix(7, 3, l)) : 1;
    // Looking aside, the eye goes most of the way round too, so the bike stays in the picture.
    const share = mix(0.6, 0.85, l), dir = bike.heading + this.turn * share, ce = Math.sin(dir), cn = Math.cos(dir), back = mix(near, BACK, l);
    smooth.e += (bike.e - ce * back - smooth.e) * t; smooth.n += (bike.n - cn * back - smooth.n) * t;
    const under = ground.height(smooth.e, smooth.n) ?? -1e9;
    const floor = mix(Math.max(bike.h - bike.climb * near, under) + 1.75, Math.max(bike.h + UP, under + CLEAR), l);
    smooth.h = Math.max(smooth.h + (floor - smooth.h) * t, floor - mix(0.8, 6, l));
    this.local(this.eye, smooth);
    this.local(this.aim, { e: bike.e + ce * 3.5, h: bike.h - bike.heave * 0.6 + 1.15 + bike.climb * 3.5, n: bike.n + cn * 3.5 });
    // The drone looks only a little down: the skyline at the top of the picture, the bike near the bottom.
    const { eye, aim } = this, flat = Math.hypot(aim.x - eye.x, aim.z - eye.z), down = Math.atan((eye.y - aim.y) / flat);
    aim.y = mix(aim.y, eye.y - Math.tan(Math.max(0.19, down - 0.4)) * flat, l);
    this.glance(1 - share, 1 - l);
  }

  private trackside(fe: number, fn: number) {
    const { bike } = this;
    if (this.post.way !== bike.way || Math.abs(bike.s - this.post.s) > 42) {
      const at = bike.way.at(bike.s), d = fe * at.te + fn * at.tn < 0 ? -1 : 1;
      const s = clamp(bike.s + 34 * d, 0, bike.way.length), q = bike.way.at(s), x = (q.half + 1.2) * d;
      this.post = { e: q.e + q.tn * x, n: q.n - q.te * x, h: q.h + 1.5, s, way: bike.way };
    }
    this.local(this.eye, { ...this.post, h: Math.max(this.post.h, (this.ground.height(this.post.e, this.post.n) ?? -1e9) + 0.6) });
    this.local(this.aim, { e: bike.e, h: bike.h + 0.9, n: bike.n });
  }
}
