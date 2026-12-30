import * as T from "three";
import { random } from "../data";
import { canvas, finish, leaves, once } from "./textures";

type Card = { at: [number, number, number]; w: number; h: number; ry: number; rx?: number; rz?: number };
/** The trees of the Western Ghats. forest: two evergreens of the rainforest. oak: silver oak, grown for shade over coffee. bent: small ones on the windy tops. */
export const TREE = { FOREST: 0, FOREST2: 1, OAK: 2, BENT: 3, PALM: 4, BANANA: 5 };

/** Tall trunk under a heavy, rounded crown made of domes. */
const forest = once((seed: number): T.CanvasTexture => {
  const g = canvas(256, 384), r = random(seed), hue = 98 + (seed % 3) * 5;
  g.strokeStyle = "#8a8272"; g.lineCap = "round"; g.lineWidth = 9; g.beginPath(); g.moveTo(128, 384); g.lineTo(127, 170); g.stroke();
  for (let i = 0; i < 6; i++) { g.lineWidth = 4; g.beginPath(); g.moveTo(128, 236 - i * 6); g.lineTo(40 + r() * 176, 110 + r() * 60); g.stroke(); }
  const domes = Array.from({ length: 20 }, () => { const a = r() * 6.283, q = Math.sqrt(r()); return [128 + Math.cos(a) * q * 88, 122 + Math.sin(a) * q * 82]; }).sort((a, b) => a[1] - b[1]);
  for (const [x, y] of domes) leaves(g, x, y, 38, 30, 260, r, hue, 5, 0.52 + (1 - y / 230) * 0.3);
  return finish(g, "#1c2d16");
});
const oak = once((): T.CanvasTexture => {
  const g = canvas(192, 384), r = random(62);
  g.fillStyle = "#7d776c"; g.beginPath(); g.moveTo(92, 384); g.lineTo(101, 384); g.lineTo(97, 20); g.lineTo(95, 20); g.fill();
  for (let i = 0; i < 46; i++) { const t = i / 46, y = 24 + t * 262, wide = (12 + 46 * Math.sin(Math.min(1, t * 1.25 + 0.12) * 2.6)) * (0.6 + r() * 0.5); leaves(g, 96 + (r() - 0.5) * wide * 1.6, y, 22, 13, 64, r, 100, 3.4, 1.05); }
  return finish(g, "#4b5a3a");
});
const bent = once((): T.CanvasTexture => {
  const g = canvas(256, 256), r = random(63);
  g.strokeStyle = "#5a5044"; g.lineCap = "round"; g.lineWidth = 11; g.beginPath(); g.moveTo(110, 256); g.quadraticCurveTo(112, 170, 150, 110); g.stroke();
  for (let i = 0; i < 13; i++) leaves(g, 66 + r() * 140, 92 + (r() - 0.5) * 54, 34, 20, 190, r, 92, 5, 0.75);
  return finish(g, "#2b3a1c");
});
/** One feathered palm leaf, or a torn banana leaf, stalk on the left. */
const frond = once((banana: boolean): T.CanvasTexture => {
  const g = canvas(256, 96), r = random(64);
  for (let i = 0, n = banana ? 78 : 36; i < n; i++) {
    const t = i / n, x = 6 + t * 240, l = (banana ? 34 * Math.max(0, Math.sin(Math.min(1, t * 0.95 + 0.07) * 3)) ** 0.5 : 44 * Math.sin(t * 2.7 + 0.35));
    for (const s of [-1, 1]) { g.strokeStyle = `hsl(${88 + r() * 14},${banana ? 48 : 42}%,${(banana ? 27 : 17) + r() * 12}%)`; g.lineWidth = banana ? 4 : 2.4; if (banana && r() < 0.07) continue; g.beginPath(); g.moveTo(x, 48); g.lineTo(x + (banana ? 9 : 26), 48 + s * l); g.stroke(); }
  }
  g.strokeStyle = "#9aa860"; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 48); g.lineTo(250, 48); g.stroke();
  return finish(g, "#2f4a1e");
});
const tuft = once((banana: boolean): T.CanvasTexture => {
  const g = canvas(192, 384), r = random(65), leaf = frond(banana).image as HTMLCanvasElement, top = banana ? 250 : 92;
  g.fillStyle = banana ? "#6f8a46" : "#a39c88"; g.fillRect(banana ? 88 : 93, top, banana ? 16 : 7, 384 - top);
  if (!banana) { g.fillStyle = "#5f8a3c"; g.fillRect(92, top, 9, 40); }
  for (let i = 0; i < 13; i++) { g.save(); g.translate(96, top + 6); g.rotate(-Math.PI / 2 + ((i - 6) / 6) * (banana ? 1.25 : 2) + (r() - 0.5) * 0.2); g.drawImage(leaf, 0, -18, banana ? 122 : 92, banana ? 40 : 34); g.restore(); }
  return finish(g, "#2f4a1e");
});

const r = random(66);
/** Leaf cards over a set of domes: middle, radius across and up. */
const domes = (list: [x: number, y: number, z: number, wide: number, tall: number][], each: number, size: number): Card[] => list.flatMap(([x, y, z, wide, tall]) => Array.from({ length: each }, () => {
  const a = r() * 6.28, v = r() * 1.5 - 0.5, q = Math.sqrt(Math.max(0, 1 - v * v)) * (0.75 + r() * 0.3);
  return { at: [x + Math.cos(a) * q * wide, y + v * tall, z + Math.sin(a) * q * wide] as Card["at"], w: size, h: size * 0.9, ry: r() * 6.28, rx: (r() - 0.5) * 1.5 };
}));
const fronds = (n: number, y: number, long: number, wide: number, low: number, high: number): Card[] => Array.from({ length: n }, (_, i) => {
  const a = i * 2.4, up = low + (high - low) * (i / n), l = long * (0.85 + r() * 0.3);
  return { at: [Math.cos(a) * Math.cos(up) * l * 0.5, y + Math.sin(up) * l * 0.5, -Math.sin(a) * Math.cos(up) * l * 0.5] as Card["at"], w: l, h: wide, ry: a, rz: up, rx: i % 2 ? -1.1 : -0.7 };
});

/**
 * How each tree is drawn: its picture from afar, the picture's width for a height of one; close by its leaves, what they wear, and its trunk's width and height.
 * lean: how far the wind has bent it.
 */
export const trees = () => {
  const crown = [[0, 0.8, 0, 0.17, 0.17], [0.16, 0.68, 0.05, 0.14, 0.13], [-0.14, 0.7, 0.1, 0.15, 0.13], [0.02, 0.66, -0.17, 0.15, 0.12], [-0.12, 0.62, -0.1, 0.12, 0.1], [0.08, 0.6, 0.17, 0.12, 0.1]] as Parameters<typeof domes>[0];
  const slim = Array.from({ length: 11 }, (_, i): [number, number, number, number, number] => [(r() - 0.5) * 0.05, 0.3 + i * 0.062, (r() - 0.5) * 0.05, 0.035 + 0.075 * Math.sin(Math.min(1, (11 - i) / 9) * 1.9), 0.05]);
  const big = { cards: domes(crown, 34, 0.125), wear: "dark", stem: [0.72, 0.66] }, palm = fronds(15, 0.78, 0.27, 0.12, -0.6, 1.2);
  return [{ map: forest(71), wide: 0.667, ...big }, { map: forest(72), wide: 0.667, ...big }, { map: oak(), wide: 0.5, cards: domes(slim, 13, 0.075), wear: "pale", stem: [0.65, 0.95] },
    { map: bent(), wide: 1, cards: domes([[0.06, 0.66, 0, 0.3, 0.14], [0.26, 0.62, 0.08, 0.2, 0.11], [-0.12, 0.6, -0.08, 0.2, 0.1]], 34, 0.17), wear: "dark", stem: [1.7, 0.62], lean: -0.28 },
    { map: tuft(false), wide: 0.5, cards: palm, wear: frond(false), stem: [0.6, 0.8] }, { map: tuft(true), wide: 0.5, cards: fronds(10, 0.4, 0.62, 0.2, 0.25, 1.35), wear: frond(true), stem: [2.6, 0.42] }] as { map: T.Texture; wide: number; cards: Card[]; wear: "dark" | "pale" | T.Texture; stem: [number, number]; lean?: number }[];
};

/** Pepper vine up the lower half of a trunk. */
export const pepper = (): Card[] => Array.from({ length: 30 }, (_, i) => { const a = i * 2.4; return { at: [Math.cos(a) * 0.017, 0.03 + (i / 30) * 0.4, Math.sin(a) * 0.017], w: 0.052, h: 0.06, ry: a + 1.57, rx: (r() - 0.5) * 0.5 }; });

/** Nine coffee bushes, three to a row, for a square of 8 m. */
export const coffee = (light: boolean): Card[] => [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => {
  const x = i * 2.67 + (r() - 0.5) * 0.4, z = j * 2.67 + (r() - 0.5) * 0.4, s = 0.85 + r() * 0.3;
  return Array.from({ length: light ? 3 : 5 }, (_, k): Card => ({ at: [x + (r() - 0.5) * 0.5, s * (0.55 + (k % 3) * 0.35), z + (r() - 0.5) * 0.5], w: 1.75 * s, h: 1.3 * s, ry: k * 1.25 + r() * 0.5, rx: k % 2 ? -0.6 : 0.2 }));
}));

/** Coffee estates lie among the forest in patches. */
const estate = (e: number, n: number) => Math.sin(e / 170 + Math.sin(n / 230) * 1.7) + Math.sin(n / 150 + Math.sin(e / 310) * 1.9) > -0.35;
export const LOW = 1170;                    // metres up to which coffee is grown; above it the forest is lower and grass takes over

/** What grows on one square of land. cover is the class of the land cover map, built: houses stand close by. */
export function grows({ e, n, h, cover, slope, room, built }: { e: number; n: number; h: number; cover: number; slope: number; room: number; built: boolean }, r: () => number): { tree?: { kind: number; size: number }; bush?: number; coffee?: boolean } {
  const low = h < LOW, wood = cover === 10 || low && cover === 40, size = r(), pick = r();
  if (cover === 80 || cover === 70) return {};
  if (built && low && r() < 0.13) return room > 2 ? { tree: pick < 0.6 ? { kind: TREE.PALM, size: 9 + size * 6 } : { kind: TREE.BANANA, size: 3 + size * 1.6 } } : {};
  if (cover === 50) return r() < 0.05 && room > 4 ? { tree: low ? { kind: TREE.FOREST, size: 9 + size * 6 } : { kind: TREE.BENT, size: 3 + size * 3 } } : {};
  const fern = r() < (room < 9 ? 0.85 : wood ? 0.48 : cover === 20 ? 0.4 : low ? 0.12 : 0.025) && room > 1.7 ? 0.6 + size * (wood || low ? 1.5 : 0.7) : undefined;
  if (wood && low && estate(e, n) && slope < 0.9) {
    const shade = r() < 0.36 && room > 3.4 ? pick < 0.55 ? { kind: TREE.OAK, size: 15 + size * 10 } : { kind: pick < 0.8 ? TREE.FOREST : TREE.FOREST2, size: 13 + size * 9 } : undefined;
    return { tree: shade, coffee: true };
  }
  if (wood) return { tree: r() < 0.7 && slope < 1.8 && room > 3.4 ? { kind: pick < 0.5 ? TREE.FOREST : TREE.FOREST2, size: low ? 14 + size * size * 18 : 8 + size * 9 } : undefined, bush: fern };
  if (r() < (cover === 20 ? 0.12 : 0.012) && room > 3.2) return { tree: low ? { kind: TREE.FOREST2, size: 8 + size * 8 } : { kind: TREE.BENT, size: 3 + size * 3 } };
  return { bush: fern };
}
