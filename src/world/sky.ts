import * as T from "three";

export const SUN = new T.Vector3(0.42, 0.72, 0.52).normalize();   // late morning, from the south-east
export const HAZE = new T.Color(0.42, 0.56, 0.76);

/** Deep blue high-altitude sky with cumulus sitting on the ridges, as in the September photos. */
export function sky(noise: T.Texture): T.Mesh {
  const m = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    uniforms: { uNoise: { value: noise }, uSun: { value: SUN }, uTime: { value: 0 }, uHaze: { value: HAZE } },
    vertexShader: "varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); gl_Position.z = gl_Position.w * .999999; }",
    fragmentShader: `
      varying vec3 d; uniform sampler2D uNoise; uniform vec3 uSun; uniform vec3 uHaze; uniform float uTime;
      float cloud(vec2 p) { return texture2D(uNoise, p).r * .56 + texture2D(uNoise, p * 2.7 + .3).g * .28 + texture2D(uNoise, p * 7.1).b * .16; }
      void main() {
        vec3 v = normalize(d); float y = max(v.y, 0.);
        vec3 c = mix(uHaze * 1.12, vec3(.025, .12, .43), pow(smoothstep(0., .62, y), .55));
        float s = max(dot(v, uSun), 0.);
        c += vec3(1., .85, .6) * (pow(s, 1800.) * 40. + pow(s, 24.) * .10);
        vec2 p = v.xz / (y + .16) * .075 + uTime * .00025;
        float low = smoothstep(.0, .10, y) * (1. - smoothstep(.26, .62, y));
        float n = cloud(p), k = smoothstep(.48 - low * .10, .62, n) * smoothstep(-.01, .06, v.y) * (.25 + .75 * low);
        float lit = clamp((n - cloud(p + uSun.xz * .012)) * 5. + .72, .45, 1.1);
        c = mix(c, vec3(.92, .95, 1.) * lit, k * .92);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(new T.SphereGeometry(100, 32, 16), m);
  mesh.frustumCulled = false; mesh.renderOrder = 3;                                          // last, only where nothing else was drawn
  return mesh;
}
