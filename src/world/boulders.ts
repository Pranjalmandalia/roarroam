import * as T from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { clamp, random } from "../data";
import { dome, PLOT } from "./dirt";
import { crag } from "./ground";
import type { Route } from "./route";

type Origin = { e: number; n: number };
/** Made when first needed, then kept. */
const kept = <V>(make: (kind: number) => V) => { const had: V[] = []; return (kind = 0) => (had[kind] ??= make(kind)); };
const RINGS = [0, 0.5, 0.8, 0.95, 1], SIDES = 8, KINDS = 4;

/** A worn stone set in the ground: one across, one tall, in just the shape the wheels feel, with a skirt that goes into the earth. */
const cobble = kept((kind: number): T.BufferGeometry => {
  const r = random(kind * 31 + 5), pos = [0, 1, 0], ids: number[] = [], reach = Array.from({ length: SIDES }, () => 0.86 + r() * 0.24), last = RINGS.length - 1;
  for (let i = 1; i <= RINGS.length; i++) for (let j = 0; j < SIDES; j++) {
    const out = i > last ? 1.02 : RINGS[i], a = ((j + r() * 0.35) / SIDES) * Math.PI * 2, wide = out * (out > 0.7 ? reach[j] : 1);
    pos.push(Math.cos(a) * wide, i > last ? -1.2 : dome(out) * (0.9 + r() * 0.14), Math.sin(a) * wide);
    const k = 1 + (i - 1) * SIDES, next = (j + 1) % SIDES;
    if (i === 1) ids.push(0, 1 + next, 1 + j); else ids.push(k - SIDES + j, k - SIDES + next, k + j, k - SIDES + next, k + next, k + j);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setIndex(ids);
  return toCreasedNormals(g, 0.45);
});

/** A boulder about one metre in radius: a lump that has split along flat faces, sharp where it broke and worn on top. */
const boulder = kept((kind: number): T.BufferGeometry => {
  const g = new T.IcosahedronGeometry(1, 6), p = g.attributes.position, r = random(kind * 57 + 11), v = new T.Vector3();
  const cuts = Array.from({ length: 13 }, () => { const n = new T.Vector3(r() - 0.5, (r() - 0.35) * 0.8, r() - 0.5).normalize(); return { n, d: 0.6 + r() * 0.26 }; });
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let far = 1.02;
    for (const { n, d } of cuts) { const dot = v.dot(n); if (dot > 0.01) far = Math.min(far, d / dot); }
    // Beds of rock, a few across its height, stand out by turns; small dents all over.
    const bed = Math.sin(v.y * far * 8 + v.x * 1.7 + kind) * 0.022, dent = Math.sin(v.x * 7 + kind) * Math.sin(v.y * 9) * Math.sin(v.z * 8 + 1) * 0.045;
    v.multiplyScalar(far + bed + dent); p.setXYZ(i, v.x, v.y, v.z);
  }
  return toCreasedNormals(g, 0.4);
});

/** Rock pictures laid on from three sides, in metres, with dirt at the foot and moss on what faces up. */
const rocky = (moss: number, scale: number) => {
  const m = new T.MeshStandardMaterial({ roughness: 0.96 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uCrag = crag;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt; varying vec3 vWay;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = (instanceMatrix * vec4(position, 1.)).xyz; vWay = normalize(mat3(instanceMatrix) * (normal / vec3(dot(instanceMatrix[0], instanceMatrix[0]), dot(instanceMatrix[1], instanceMatrix[1]), dot(instanceMatrix[2], instanceMatrix[2]))));");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt; varying vec3 vWay; uniform sampler2D uCrag; vec3 crag_;")
      .replace("#include <map_fragment>", `
        vec3 w = pow(abs(vWay), vec3(5.)); w /= w.x + w.y + w.z; vec3 at = vAt / ${scale.toFixed(2)};
        crag_ = texture2D(uCrag, at.zy).rgb * w.x + texture2D(uCrag, at.xz).rgb * w.y + texture2D(uCrag, at.xy).rgb * w.z;
        float dark = dot(crag_, vec3(.33)), patch_ = texture2D(uCrag, vAt.xz / 7.3 + vAt.y * .05).g;
        vec3 broad = texture2D(uCrag, at.zy * .31, 1.).rgb * w.x + texture2D(uCrag, at.xz * .31, 1.).rgb * w.y + texture2D(uCrag, at.xy * .31, 1.).rgb * w.z;
        diffuseColor.rgb *= .42 + crag_ * .9 + broad * 1.5; crag_ = mix(crag_, broad, .55);
        float green = ${moss.toFixed(2)} * smoothstep(.35, .8, vWay.y * .8 + (patch_ - .2) * 2.2);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.075, .10, .028) * (.6 + dark * 2.), clamp(green, 0., .85));`)
      // The light and dark of the picture stand in for its bumps.
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        float high = dot(crag_, vec3(.33)); vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), a_ = cross(py, normal), b_ = cross(normal, px); float det = dot(px, a_);
        normal = normalize(abs(det) * normal - sign(det) * (dFdx(high) * a_ + dFdy(high) * b_) * ${(scale * 0.016).toFixed(3)});`);
  };
  return m;
};
const SET = kept(() => rocky(0.15, 3.4)), BIG = kept(() => rocky(0.8, 5.5));

/** One mesh for each kind of stone. near: how many lengths of road away it is still drawn. */
function meshes(shape: (kind: number) => T.BufferGeometry, mat: T.Material, put: { at: T.Matrix4; tone: T.Color }[], near: number): T.InstancedMesh[] {
  return Array.from({ length: KINDS }, (_, kind) => {
    const mine = put.filter((_, i) => i % KINDS === kind), m = new T.InstancedMesh(shape(kind), mat, mine.length);
    mine.forEach(({ at, tone }, i) => { m.setMatrixAt(i, at); m.setColorAt(i, tone); });
    m.castShadow = m.receiveShadow = true; m.userData.shared = true; m.userData.near = near; m.computeBoundingSphere();
    return m;
  }).filter((m) => m.count);
}

const X = new T.Vector3(), Y = new T.Vector3(0, 1, 0), Z = new T.Vector3();

/** The stones in the track itself, just where the wheels meet them. */
export function setStones(route: Route, from: number, to: number, o: Origin): T.InstancedMesh[] {
  const put: { at: T.Matrix4; tone: T.Color }[] = [];
  for (let i = Math.ceil(from / PLOT.along - 0.5); (i + 0.5) * PLOT.along < to; i++) for (let j = -6; j < 6; j++) {
    const k = route.rock(i, j); if (!k) continue;
    const q = route.at(k.s), c = Math.cos(k.turn), d = Math.sin(k.turn), x = k.side, tone = 0.8 + (Math.sin(i * 12.9 + j * 78.2) * 0.5 + 0.5) * 0.4;
    // Across and along the stone, from right of the road and forward on it.
    X.set(q.tn * c - q.te * d, 0, q.te * c + q.tn * d); Z.crossVectors(X, Y);
    const at = new T.Matrix4().makeBasis(X.multiplyScalar(k.across), new T.Vector3(0, k.tall, 0), Z.multiplyScalar(k.along));
    put.push({ at: at.setPosition(q.e + q.tn * x - o.e, q.h + 0.03 - 0.05 * Math.min(1, Math.abs(x) / q.half) + k.foot, -(q.n - q.te * x - o.n)), tone: new T.Color(0.5 * tone, 0.37 * tone, 0.25 * tone) });
  }
  return meshes(cobble, SET(), put, 2);
}

/** Boulders beside the track, some as tall as the bike, with smaller ones that broke off them. land: the height of the ground there, or nothing where none may stand. */
export function besideStones(route: Route, seed: number, from: number, to: number, o: Origin, land: (e: number, n: number) => number | undefined): T.InstancedMesh[] {
  const put: { at: T.Matrix4; tone: T.Color }[] = [], r = random(seed * 13 + 1), turn = new T.Quaternion();
  const add = (s: number, x: number, size: number) => {
    const q = route.at(s), e = q.e + q.tn * x, n = q.n - q.te * x, ground = land(e, n);
    if (ground === undefined || q.half > 3 || route.dirt(s) < 0.95) return;
    const drop = q.h - ground, big = size * clamp(1.15 - Math.max(0, drop) * 0.45, 0.45, 1), y = Math.min(ground, q.h) + big * 0.28, tone = 0.8 + r() * 0.35;
    if (drop > 2.2) return;
    const at = new T.Matrix4().compose(new T.Vector3(e - o.e, y, -(n - o.n)), turn.setFromEuler(new T.Euler((r() - 0.5) * 0.35, r() * 6.28, (r() - 0.5) * 0.35)), new T.Vector3(big * (0.85 + r() * 0.3), big * (0.8 + r() * 0.45), big * (0.85 + r() * 0.3)));
    put.push({ at, tone: new T.Color(0.36 * tone, 0.32 * tone, 0.265 * tone) });
  };
  for (let s = from + r() * 5; s < to; s += 3 + r() * 7) for (const d of [-1, 1]) {
    if (r() > 0.2 + 0.36 * route.slabs(s)) continue;
    const size = 0.55 + r() ** 1.8 * 1.1, edge = route.half(s) + 0.75;
    add(s, d * (edge + size * 1.05), size);
    for (let i = Math.floor(r() * 4); i > 0; i--) { const small = 0.16 + r() * 0.26; add(s + (r() - 0.5) * size * 3.4, d * (edge + small + r() * 0.5), small); }
  }
  return meshes(boulder, BIG(), put, 4);
}
