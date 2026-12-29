import * as T from "three";
import { clamp } from "../data";
import { handheld } from "../input/touch";
import { HAZE, SUN, sky } from "../world/sky";
import { Quality } from "./quality";

const DAY = new T.Color(0xc6d4ea), LAMPLIGHT = new T.Color(0xe6e0d0), BRIGHT = 120;            // metres into a tunnel over which daylight fades

/** The picture: canvas, camera, sun and sky. Whatever is put in the scene is lit and drawn the same way. */
export class Stage {
  readonly renderer: T.WebGLRenderer;
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(62, 1, 0.2, 45000);
  readonly quality: Quality;
  private readonly dome: T.Mesh;
  private readonly skylight = new T.HemisphereLight(DAY.getHex(), 0x8f8766, 1.5);
  private readonly sun = new T.DirectionalLight(0xfff0d8, 3.7);

  constructor(canvas: HTMLCanvasElement, noise: T.Texture) {
    const r = this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" }), { sun, scene } = this;
    r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap;
    scene.fog = new T.FogExp2(HAZE.clone(), 0.000042);
    this.dome = sky(noise);
    sun.castShadow = true; sun.shadow.mapSize.setScalar(handheld ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 600 });
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06;
    scene.add(this.dome, this.skylight, sun, sun.target);
    this.quality = new Quality(() => { sun.castShadow = this.quality.shadows; this.size(); });
    addEventListener("resize", () => this.size()); this.size();
  }

  private size() {
    const { renderer, camera } = this;
    renderer.setPixelRatio(this.quality.pixels); renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  }

  /** Daylight, or the lamps this many metres inside a tunnel. */
  light(depth: number, buried: boolean) {
    const t = clamp(depth / BRIGHT, 0, 1);
    this.dome.visible = !buried; this.sun.intensity = buried ? 0 : 3.7;
    this.skylight.intensity = 1.5 + 0.5 * t; this.skylight.color.copy(DAY).lerp(LAMPLIGHT, t);
  }

  /** Bring the sky and the shadows to the camera, and draw. */
  draw(now: number) {
    const { camera, sun, dome } = this, snap = 0.5, at = camera.position;
    dome.position.copy(at); (dome.material as T.ShaderMaterial).uniforms.uTime.value = now / 1000;
    sun.target.position.set(Math.round(at.x / snap) * snap, at.y, Math.round(at.z / snap) * snap);
    sun.position.copy(sun.target.position).addScaledVector(SUN, 300);
    this.renderer.render(this.scene, camera);
  }
}
