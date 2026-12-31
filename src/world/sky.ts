import * as T from "three";

/** One time of day: where the sun stands and what colour everything takes from it. */
export interface Air {
  sun: T.Vector3; beam: T.Color; power: number;
  /** Light from the whole sky, and what the ground throws back. */
  above: T.Color; below: T.Color; fill: number;
  haze: T.Color; top: T.Color; cloud: T.Color; flare: T.Color;
  /** How strong the sun's disc, the glow along the horizon and the stars are, 0 to 1. */
  disc: number; band: number; stars: number;
  /** How far the lamps of a bike outshine the day, 0 to 1. */
  dark: number;
  /** Light on dust and steam, which the sun does not reach. */
  mist: T.Color;
  /** What paint and metal reflect: the horizon and the sky overhead. */
  shine: [T.Color, T.Color];
}
export type Hour = "day" | "evening" | "dusk";
const c = (r: number, g: number, b: number) => new T.Color(r, g, b), at = (e: number, up: number, s: number) => new T.Vector3(e, up, s).normalize();

export const HOURS: Record<Hour, Air> = {
  // Late morning, from the south-east.
  day: { sun: at(0.42, 0.72, 0.52), beam: new T.Color(0xfff0d8), power: 3.7, above: new T.Color(0xc6d4ea), below: new T.Color(0x8f8766), fill: 1.5, haze: c(0.42, 0.56, 0.76), top: c(0.025, 0.12, 0.43), cloud: c(0.92, 0.95, 1), flare: c(1, 0.85, 0.6),
    disc: 1, band: 0, stars: 0, dark: 0, mist: c(1, 1, 1), shine: [c(0.75, 0.85, 0.95), c(0.16, 0.34, 0.68)] },
  // The last hour of sun, low in the west.
  evening: { sun: at(-0.9, 0.27, 0.32), beam: c(1, 0.5, 0.2), power: 5.2, above: c(0.46, 0.48, 0.72), below: c(0.36, 0.24, 0.16), fill: 1.25, haze: c(0.5, 0.36, 0.38), top: c(0.045, 0.1, 0.32), cloud: c(0.95, 0.55, 0.42), flare: c(1, 0.48, 0.16),
    disc: 0.7, band: 0.6, stars: 0, dark: 0.28, mist: c(0.85, 0.62, 0.48), shine: [c(0.95, 0.55, 0.32), c(0.14, 0.18, 0.4)] },
  // The sun has set: a red band behind the ridges, and the first stars.
  dusk: { sun: at(-0.94, 0.22, 0.25), beam: c(0.75, 0.36, 0.42), power: 0.8, above: c(0.27, 0.33, 0.6), below: c(0.14, 0.12, 0.16), fill: 1.35, haze: c(0.17, 0.15, 0.26), top: c(0.006, 0.014, 0.06), cloud: c(0.17, 0.115, 0.19), flare: c(0.85, 0.24, 0.1),
    disc: 0, band: 0.75, stars: 1, dark: 1, mist: c(0.16, 0.15, 0.2), shine: [c(0.26, 0.15, 0.18), c(0.02, 0.035, 0.1)] },
};

/** The light at this moment, on its way to the hour that was chosen. Uniforms and materials hold on to its colours. */
export const air: Air = { ...HOURS.day, sun: HOURS.day.sun.clone(), shine: HOURS.day.shine };
const COLOURS = ["beam", "above", "below", "haze", "top", "cloud", "flare", "mist"] as const, LEVELS = ["power", "fill", "disc", "band", "stars", "dark"] as const;
for (const k of COLOURS) air[k] = HOURS.day[k].clone();

/** air.dark for shaders. */
export const dusk = { value: 0 };

/** Bring the light closer to an hour. share: how much of the way, 1 for at once. */
export function drift(to: Hour, share: number) {
  const goal = HOURS[to];
  air.sun.lerp(goal.sun, share).normalize();
  for (const k of COLOURS) air[k].lerp(goal[k], share);
  for (const k of LEVELS) air[k] += (goal[k] - air[k]) * share;
  dusk.value = air.dark;
}

/** High-altitude sky with cumulus sitting on the ridges, as in the September photos. */
export function sky(noise: T.Texture): T.Mesh {
  const m = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    uniforms: { uNoise: { value: noise }, uSun: { value: air.sun }, uTime: { value: 0 }, uHaze: { value: air.haze }, uTop: { value: air.top }, uCloud: { value: air.cloud }, uFlare: { value: air.flare }, uLevel: { value: new T.Vector3() } },
    vertexShader: "varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); gl_Position.z = gl_Position.w * .999999; }",
    fragmentShader: `
      varying vec3 d; uniform sampler2D uNoise; uniform vec3 uSun, uHaze, uTop, uCloud, uFlare, uLevel; uniform float uTime;
      float cloud(vec2 p) { return texture2D(uNoise, p).r * .56 + texture2D(uNoise, p * 2.7 + .3).g * .28 + texture2D(uNoise, p * 7.1).b * .16; }
      void main() {
        vec3 v = normalize(d); float y = max(v.y, 0.);
        vec3 c = mix(uHaze * 1.12, uTop, pow(smoothstep(0., .62, y), .55));
        float s = max(dot(v, uSun), 0.), west = pow(.5 + .5 * dot(normalize(v.xz + 1e-5), normalize(uSun.xz)), 3.);
        c += uFlare * (pow(s, 1800.) * 40. * uLevel.x + pow(s, 24.) * (.10 + .35 * uLevel.y) + uLevel.y * west * exp(-y * 6.5));
        if (uLevel.z > .01) {
          vec3 g = v * 170., cell = floor(g); float h = fract(sin(dot(cell, vec3(12.99, 78.23, 37.72))) * 43758.5);
          c += uLevel.z * step(.9965, h) * smoothstep(.42, .1, length(fract(g) - .5)) * smoothstep(.12, .5, y) * (.25 + .6 * fract(h * 7919.));
        }
        vec2 p = v.xz / (y + .16) * .075 + uTime * .00025;
        float low = smoothstep(.0, .10, y) * (1. - smoothstep(.26, .62, y));
        float n = cloud(p), k = smoothstep(.48 - low * .10, .62, n) * smoothstep(-.01, .06, v.y) * (.25 + .75 * low);
        float lit = clamp((n - cloud(p + uSun.xz * .012)) * 5. + .72, .45, 1.1);
        c = mix(c, (uCloud + uFlare * uLevel.y * west * .5) * lit, k * .92);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(new T.SphereGeometry(100, 32, 16), m);
  mesh.frustumCulled = false; mesh.renderOrder = 3;                                          // last, only where nothing else was drawn
  mesh.onBeforeRender = () => { m.uniforms.uLevel.value.set(air.disc, air.band, air.stars); };
  return mesh;
}
