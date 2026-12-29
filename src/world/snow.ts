import * as T from "three";
import { clamp, type Region } from "../data";
import type { Route } from "./route";

const SIZE = 160, LOW = 2250, FULL = 2600;             // cells across the map of the snow; heights over which it thickens
const ease = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** How a surface takes snow. GLSL: up is how far it faces the sky (1 flat), share is how much of it can turn white. */
export interface Lie { up?: string; from?: number; to?: number; share?: string; after?: string }

/** Winter snow around one road of the route, as its region file asks. Depth and extent are judged from photos, not measured. */
class Snow {
  /** Cleared snow piled up beside the road. */
  readonly bank = new T.MeshStandardMaterial({ color: 0xc9d2de, roughness: 0.95, side: T.DoubleSide });
  private readonly uniforms = {
    uSnowMap: { value: null as T.Texture | null }, uSnowNoise: { value: null as T.Texture | null }, uSnowBox: { value: new T.Vector4(0, 0, 1, 1) },
    uSnowOn: { value: 0 }, uSnowLand: { value: new T.Matrix4() },
  };
  private readonly map = new Uint8Array(SIZE * SIZE);
  /** The place with the snow, when it is open. */
  private of?: Region;

  lay(region: Region, ways: Route[], noise: T.Texture) {
    const plan = region.snow, way = ways.find((w) => w.long && w.file.name === plan?.road);
    this.uniforms.uSnowNoise.value = noise;
    if (!plan || !way) return;
    this.of = region; this.show(true);
    const road: number[][] = [], other: number[][] = [], edge = plan.reach + plan.fade;
    for (let s = plan.from_km * 1000; s < way.length; s += 120) {
      if (way.file.tunnels?.some((t) => !t.shed && s > t.from_m && s < t.to_m)) continue;
      const q = way.at(s); road.push([q.e, q.n, ease(s, plan.from_km * 1000, plan.full_km * 1000)]);
    }
    for (let s = 0; s < ways[0].length; s += 120) { const q = ways[0].at(s); other.push([q.e, q.n]); }
    const es = road.map((q) => q[0]), ns = road.map((q) => q[1]), west = Math.min(...es) - edge, south = Math.min(...ns) - edge, wide = Math.max(...es) + edge - west, tall = Math.max(...ns) + edge - south;
    for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
      const e = west + ((i + 0.5) / SIZE) * wide, n = south + ((j + 0.5) / SIZE) * tall;
      let most = 0, near = 1e9;
      for (const q of road) most = Math.max(most, q[2] * (1 - ease(Math.hypot(q[0] - e, q[1] - n), plan.reach, edge)));
      if (most) for (const q of other) near = Math.min(near, Math.hypot(q[0] - e, q[1] - n));
      this.map[j * SIZE + i] = 255 * most * ease(near, 200, 1300);          // the other road keeps its autumn
    }
    const t = new T.DataTexture(this.map, SIZE, SIZE, T.RedFormat);
    t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true;
    this.uniforms.uSnowMap.value?.dispose(); this.uniforms.uSnowMap.value = t; this.uniforms.uSnowBox.value.set(west, south, wide, tall);
  }

  /** A place moved: where the picture lies on its grid. */
  centre(region: Region, land: T.Matrix4) { if (region === this.of) this.uniforms.uSnowLand.value.copy(land); }
  /** A place was closed. */
  melt(region: Region) { if (region === this.of) { this.of = undefined; this.show(false); } }
  private show(on: boolean) { this.uniforms.uSnowOn.value = on ? 1 : 0; this.bank.visible = on; }

  /** Depth from 0 to 1 at a point of a place. */
  at(region: Region, e: number, n: number, h: number): number {
    if (region !== this.of) return 0;
    const b = this.uniforms.uSnowBox.value, i = Math.floor(((e - b.x) / b.z) * SIZE), j = Math.floor(((n - b.y) / b.w) * SIZE);
    return i < 0 || j < 0 || i >= SIZE || j >= SIZE ? 0 : (this.map[j * SIZE + i] / 255) * ease(h, LOW, FULL);
  }

  /** Let snow settle on a material. Keeps what the material already does. */
  cover<M extends T.MeshStandardMaterial>(m: M, { up = "normalize(vSnowUp).y", from = 0.45, to = 0.75, share = "1.", after = "" }: Lie = {}): M {
    const before = m.onBeforeCompile, key = m.customProgramCacheKey();
    m.onBeforeCompile = (s, r) => {
      before.call(m, s, r);
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vSnowAt; varying vec3 vSnowUp; uniform mat4 uSnowLand;")
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          { vec4 at_ = vec4(position, 1.); vec3 up_ = normal;
          #ifdef USE_INSTANCING
          at_ = instanceMatrix * at_; mat3 im_ = mat3(instanceMatrix); up_ = im_ * (up_ / vec3(dot(im_[0], im_[0]), dot(im_[1], im_[1]), dot(im_[2], im_[2])));
          #endif
          vSnowAt = (uSnowLand * (modelMatrix * at_)).xyz; vSnowUp = mat3(modelMatrix) * up_; }`);
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vSnowAt; varying vec3 vSnowUp; uniform sampler2D uSnowMap, uSnowNoise; uniform vec4 uSnowBox; uniform float uSnowOn;")
        .replace("#include <color_fragment>", `#include <color_fragment>
          float snow = 0.;
          vec2 snowUv = (vec2(vSnowAt.x, -vSnowAt.z) - uSnowBox.xy) / uSnowBox.zw;
          if (uSnowOn > .5 && snowUv.x > 0. && snowUv.y > 0. && snowUv.x < 1. && snowUv.y < 1.) {
            float deep = texture2D(uSnowMap, snowUv).r * smoothstep(${LOW}., ${FULL}., vSnowAt.y);
            // Small drifts close by, wide ones far off, where small ones would show as a repeating pattern.
            float wide_ = smoothstep(150., 900., length(vViewPosition));
            vec2 slant = mat2(.8, .6, -.6, .8) * vSnowAt.xz;
            float drift = mix(texture2D(uSnowNoise, vSnowAt.xz / 37.).r * .6 + texture2D(uSnowNoise, vSnowAt.xz / 4.3).g * .4, texture2D(uSnowNoise, slant / 2900.).r * .55 + texture2D(uSnowNoise, vSnowAt.xz / 790.).g * .45, wide_);
            snow = smoothstep(${from.toFixed(2)}, ${to.toFixed(2)}, ${up} + (drift - .5) * .35) * smoothstep(.12, .55, deep + (drift - .5) * .5) * ${share};
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.70, .745, .81) * (.9 + .2 * drift), snow);
            ${after}
          }`);
    };
    m.customProgramCacheKey = () => `${key}|snow|${up}|${from}|${to}|${share}|${after}`;
    return m;
  }
}
export const snow = new Snow();
