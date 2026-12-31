import { clamp } from "../data";

/** Metres over which tarmac gives way to earth. */
const BLEND = 15;
export const reach = BLEND / 2;

/** How far a point s lies into a stretch of earth that begins and ends there: 0 tarmac, 1 earth. */
export function share(s: number, from: number, to: number): number {
  const t = clamp(Math.min(s - from, to - s) / BLEND + 0.5, 0, 1);
  return t * t * (3 - 2 * t);
}

/** Where rain has cut a gully across the track at s, as a share of the half width, and how deep it is there, 0 to 1. The road's shader has the same two lines. */
const gully = (s: number) => [0.62 * Math.sin(s * 0.045) + 0.25 * Math.sin(s * 0.13), Math.max(0, Math.sin(s * 0.021) + 0.25) / 1.25];
/** How stony the track is at s, from packed sand, 0, to rubble, 1. The shader has it too. */
const stony = (s: number) => clamp(0.55 + 0.45 * Math.sin(s * 0.027 + 1.3) + 0.3 * Math.sin(s * 0.071), 0.12, 1);
const hash = (x: number, y: number) => { const v = Math.sin(x * 12.99 + y * 78.23) * 43758.5; return v - Math.floor(v); };
/** Broken rock: flat tops at uneven heights with short steps between them, -0.5 to 0.5. */
function ledges(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y), step = (f: number) => { const t = clamp((f - 0.5) * 2.6 + 0.5, 0, 1); return t * t * (3 - 2 * t); }, u = step(x - i), v = step(y - j);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v - 0.5;
}

/** Metres the earth lies above or below a smooth road: sunk wheel tracks, gullies, holes, embedded stones, and ledges where rock lies bare. The road is drawn with it and the bike rides on it. slabs: how much bare rock, 0 to 1. */
export function relief(s: number, side: number, half: number, slabs = 0): number {
  const u = side / half, [at, deep] = gully(s), rough = Math.max(stony(s), slabs);
  const track = 0.085 * Math.exp(-(((Math.abs(u) - 0.45) / 0.2) ** 2)) * (0.7 + 0.3 * Math.sin(s * 0.17 + Math.sign(u))) * (1 - 0.6 * slabs);
  const cut = 0.13 * deep * Math.exp(-(((u - at) / 0.17) ** 2)) * (1 - 0.4 * slabs);
  const lumps = 0.03 * Math.sin(s * 0.83 + side * 1.4) + 0.024 * Math.sin(s * 0.41 - side * 0.9 + 2);
  const holes = 0.045 * rough * Math.sin(s * 1.9 + side * 1.1) * Math.sin(s * 0.53 - side * 2.3 + 1), stones = 0.05 * rough * ledges(s / 0.75, side / 0.6);
  const h = 0.04 + lumps + holes + stones + 0.15 * slabs * ledges(s / 1.7 + 0.2 * side, side / 1.15) - track - cut;
  return (h < -0.1 ? -0.1 + (h + 0.1) * 0.35 : h) * clamp((1.35 - Math.abs(u)) / 0.35, 0, 1);      // shallower at the bottom: the land lies just under the road
}

/** A stone that stands out of the track, in metres on the road: where, how far it reaches along and across, how it is turned, how high its foot and how tall it is. */
export interface Rock { s: number; side: number; along: number; across: number; turn: number; foot: number; tall: number }
/** The track is a grid of places for stones: metres along and across each. */
export const PLOT = { along: 1.1, across: 0.95 };
/** Height of a stone at a share of its reach from the middle: a worn top with steep sides. The drawn stones have this shape too. */
export const dome = (out: number) => Math.sqrt(Math.max(0, 1 - out ** 5));
/** Does a row of stones cross the whole track here, as a step? */
const stair = (i: number) => hash(i, 7.3) < 0.13 && hash(i - 1, 7.3) >= 0.13;

/** The stone in one place of the grid, if there is one, before it is set into the ground. */
export function stone(i: number, j: number, slabs: number): Omit<Rock, "foot"> | undefined {
  const row = slabs > 0.6 && stair(i), s = (i + 0.5) * PLOT.along, h = (k: number) => hash(i + k * 17.7, j * 3.1 + k), size = h(1);
  if (!row && h(0) > 0.07 + 0.12 * stony(s) + 0.4 * slabs) return;
  return { s: s + (h(2) - 0.5) * (row ? 0.25 : 0.6), side: (j + 0.5) * PLOT.across + (h(3) - 0.5) * (row ? 0.15 : 0.5), turn: (h(4) - 0.5) * (row ? 0.5 : 3), along: (row ? 0.42 : 0.24) + 0.26 * size, across: (row ? 0.55 : 0.22) + (row ? 0.12 : 0.3) * h(5),
    tall: row ? 0.17 + 0.07 * h(6) : 0.05 + (0.05 + 0.1 * slabs) * size * (0.5 + h(6) * 0.5) };
}
/** Metres the earth lies higher just behind a step, running out over the next few. */
export function terrace(s: number, slabs: number): number {
  if (slabs < 0.6) return 0;
  let most = 0;
  for (let i = Math.floor(s / PLOT.along), k = 0; k < 7; k++) if (stair(i - k)) { const past = s - (i - k + 0.5) * PLOT.along; if (past > 0) most = Math.max(most, 0.15 * Math.min(1, past / 0.3) * Math.max(0, 1 - past / 6)); }
  return most * Math.min(1, (slabs - 0.6) * 4);
}

/** Crazy paving for the shader: distance to the nearest joint, a number for the stone, and how far its middle is. */
export const CELLS = `
  vec2 hash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5); }
  vec3 cells(vec2 p) {
    vec2 g = floor(p), f = p - g; float a = 9., b = 9., id = 0.;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 o = vec2(i, j), h = hash2(mod(g + o, 211.)), d = o + h * .86 - f; float l = dot(d, d); if (l < a) { b = a; a = l; id = h.x + h.y * .37; } else if (l < b) b = l; }
    a = sqrt(a); return vec3(sqrt(b) - a, fract(id * 7.3), a);
  }`;

/** The colour of sandy laterite with the stones that lie in it. Needs q, half_, a, b, c, uNoise, uStones and vEarth from the road's shader; above 1, vEarth is the share of bare rock. */
export const EARTH = `
  float u = q.x / half_, wash = max(0., sin(q.y * .021) + .25) / 1.25 * exp(-pow((u - .62 * sin(q.y * .045) - .25 * sin(q.y * .13)) / .17, 2.));
  float track = exp(-pow((abs(u) - .45) / .19, 2.)), stony = clamp(.55 + .45 * sin(q.y * .027 + 1.3) + .3 * sin(q.y * .071), .12, 1.), bare = clamp(vEarth - 1., 0., 1.);
  float near_ = 1. - smoothstep(16., 55., length(vViewPosition));
  vec3 earth = mix(vec3(.24, .085, .022), vec3(.42, .19, .055), clamp(a.r * .9 + b.r * .5 - .2, 0., 1.)) * (.68 + .56 * c.r);
  earth = mix(earth, vec3(.44, .23, .08) * (.82 + .3 * b.r), track * .5);                                                     // packed pale by the wheels
  earth = mix(earth, vec3(.25, .09, .036) * (.7 + .5 * c.g), wash * .75);                                                      // cut down to wet red earth
  // Stones of a hand's width, packed close where the track is stony and on the crowns beside the wheel tracks.
  vec3 loose = texture2D(uStones, q / 2.4).rgb; float grain = loose.g / .19;
  earth *= mix(1., grain, .3 + .25 * stony);
  float want = stony * 1.15 - track * .3 + wash * .3 + (texture2D(uNoise, q / vec2(6., 15.) + .63).b - .5) * 1.5;
  if (want > .1) {
    vec3 k = cells(q * 5.2 + (b.rb - .5) * .8); float lies = step(fract(k.y * 5.1), want) * smoothstep(.06, .2, k.x);
    vec3 pebble = mix(vec3(.25, .155, .08), vec3(.46, .335, .21), k.y) * (.62 + .5 * smoothstep(.55, .0, k.z) + .2 * (c.g - .5));
    earth = mix(earth, mix(vec3(.36, .20, .085) * grain, mix(earth * .5, pebble, lies), near_), max(lies, .55 * smoothstep(.2, .02, k.x) * step(fract(k.y * 5.1), want)) * mix(.5, 1., near_));
  }
  earth *= vec3(.98, .94, .86);
  // Now and then a rock as big as a helmet, or bigger, sits in the ground. On bare rock they fill the whole width.
  vec3 r_ = cells(q * vec2(1.25, 1.05) + (b.rg - .5) * .5 + (c.rg - .5) * .1); float slab = step(1. - max(.16 * stony, bare * 1.05 - .12 * step(.93, abs(u))), fract(r_.y * 3.7)) * smoothstep(.05, .13, r_.x);
  vec3 rock = mix(vec3(.27, .185, .11), vec3(.46, .35, .225), r_.y * .7 + b.g * .3) * (.66 + .42 * c.r + .22 * (b.b - .5)) * (1. - .28 * smoothstep(.03, .0, abs(b.g - .5)));
  earth = mix(earth, earth * .55, bare * .7 * (1. - slab) * near_);
  earth = mix(earth, rock, slab * mix(.7, 1., near_));`;
