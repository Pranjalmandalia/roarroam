import * as T from "three";
import { clamp } from "../data";
import { handheld } from "../input/touch";
import { air, drift, sky, type Hour } from "../world/sky";
import { Quality } from "./quality";

const LAMPLIGHT = new T.Color(0xe6e0d0), BRIGHT = 120, BEAM = 62;            // metres into a tunnel over which daylight fades

/** The picture: canvas, camera, sun and sky. Whatever is put in the scene is lit and drawn the same way. */
export class Stage {
  readonly renderer: T.WebGLRenderer;
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(62, 1, 0.2, 45000);
  readonly quality: Quality;
  private readonly dome: T.Mesh;
  private readonly skylight = new T.HemisphereLight();
  private readonly sun = new T.DirectionalLight();
  /** The headlamp of the bike. It is in the scene only when it is dark enough to matter, as every surface then works out one light more. */
  readonly beam = new T.SpotLight(0xffe2b8, 0, 130, 0.66, 1, 1);
  private hour?: Hour;

  constructor(canvas: HTMLCanvasElement, noise: T.Texture) {
    const r = this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" }), { sun, scene } = this;
    r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap;
    scene.fog = new T.FogExp2(air.haze, 0.000042);
    this.dome = sky(noise);
    sun.castShadow = true; sun.shadow.mapSize.setScalar(handheld ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 600 });
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06;
    scene.add(this.dome, this.skylight, sun, sun.target, this.beam, this.beam.target);
    this.quality = new Quality(() => { sun.castShadow = this.quality.shadows; this.size(); });
    addEventListener("resize", () => this.size()); this.size();
  }

  private size() {
    const { renderer, camera } = this;
    renderer.setPixelRatio(this.quality.pixels); renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  }

  /** The light of the hour, or the lamps this many metres inside a tunnel. */
  light(hour: Hour, dt: number, depth: number, buried: boolean) {
    const t = clamp(depth / BRIGHT, 0, 1), { sun, skylight, scene } = this;
    drift(hour, this.hour ? 1 - Math.exp(-2.5 * dt) : 1); this.hour = hour;
    this.dome.visible = !buried; sun.intensity = buried ? 0 : air.power; sun.color.copy(air.beam); sun.shadow.normalBias = 0.06 / Math.max(0.35, air.sun.y);      // a low sun grazes the road
    skylight.intensity = air.fill + (2 - air.fill) * t; skylight.color.copy(air.above).lerp(LAMPLIGHT, t); skylight.groundColor.copy(air.below);
    (scene.fog as T.FogExp2).color.copy(air.haze);
  }

  /** Shine the headlamp. at and to: where it sits and what it points at. */
  shine(on: boolean, night: boolean, at: T.Vector3, to: T.Vector3) {
    const { beam } = this;
    beam.visible = night; beam.intensity = on ? BEAM * air.dark : 0;
    beam.position.copy(at); beam.target.position.copy(to);
  }

  /** Bring the sky and the shadows to the camera, and draw. */
  draw(now: number) {
    const { camera, sun, dome } = this, snap = 0.5, at = camera.position;
    dome.position.copy(at); (dome.material as T.ShaderMaterial).uniforms.uTime.value = now / 1000;
    sun.target.position.set(Math.round(at.x / snap) * snap, at.y, Math.round(at.z / snap) * snap);
    sun.position.copy(sun.target.position).addScaledVector(air.sun, 300);
    this.renderer.render(this.scene, camera);
  }
}
