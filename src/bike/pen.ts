/* The drawing tools for instruments, kept apart from the bikes that use them. */

export type Dot = [x: number, y: number];
/** What the instruments can show. Warn runs from 0 to 2: nothing, change up soon, change up now. */
export interface Reading { speed: number; rpm: number; gear: string; trip: number; height: number; clock: string; mode: string; warn: 0 | 1 | 2; blink: boolean; eco: boolean;
  /** The riding mode was changed a moment ago. */
  fresh: boolean;
  /** The way to the destination, for screens that can show a map. */
  guide?: Guide;
  /** The indicator that is bright now, -1 for left. */
  side: number }
/** The next turn and the roads around, in metres to the right of the bike and ahead of it. */
export interface Guide { turn?: number; far: string; onto: string; compass: string; path: Dot[]; roads: Dot[][] }
/** One bike's instruments, in millimetres from the middle, y down. Back is painted once, live whenever a reading changes. */
export interface Face { size: [w: number, h: number]; maps?: boolean; parts: Dot[][]; rings?: [x: number, y: number, r: number][]; back: (p: Pen) => void; live: (p: Pen, r: Reading) => void }

const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif", rad = Math.PI / 180;
/** Which of the seven bars each digit lights: top, upper right, lower right, bottom, lower left, upper left, middle. */
const BARS: Record<string, number> = { 0: 63, 1: 6, 2: 91, 3: 79, 4: 102, 5: 109, 6: 125, 7: 7, 8: 127, 9: 111, "-": 64 };

export const disc = (x: number, y: number, r: number): Dot[] => Array.from({ length: 64 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 32), y + r * Math.sin((i * Math.PI) / 32)]);
/** A many-sided outline with its corners rounded. */
export const poly = (line: Dot[], r: number): Dot[] => line.flatMap((b, i) => {
  const a = line[(i + line.length - 1) % line.length], c = line[(i + 1) % line.length], cut = (p: Dot): Dot => { const d = Math.hypot(p[0] - b[0], p[1] - b[1]), k = Math.min(r, d / 2) / d; return [b[0] + (p[0] - b[0]) * k, b[1] + (p[1] - b[1]) * k]; }, p = cut(a), q = cut(c);
  return Array.from({ length: 9 }, (_, j): Dot => { const t = j / 8, u = 1 - t; return [u * u * p[0] + 2 * u * t * b[0] + t * t * q[0], u * u * p[1] + 2 * u * t * b[1] + t * t * q[1]]; });
});
export const plate = (x: number, y: number, w: number, h: number, r = 2): Dot[] => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], r);

/** Draws instruments. Angles are in degrees, clockwise from twelve o'clock. */
export class Pen {
  constructor(readonly g: CanvasRenderingContext2D) {}
  at = (x: number, y: number, r: number, a: number): Dot => [x + r * Math.sin(a * rad), y - r * Math.cos(a * rad)];
  area(line: Dot[], fill: string | CanvasGradient) { const { g } = this; g.beginPath(); line.forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); g.fillStyle = fill; g.fill(); return this; }
  line(line: Dot[], ink: string, wide: number, cap: CanvasLineCap = "butt") { const { g } = this; g.beginPath(); line.forEach(([x, y]) => g.lineTo(x, y)); g.strokeStyle = ink; g.lineWidth = wide; g.lineCap = cap; g.lineJoin = "round"; g.stroke(); return this; }
  arc(x: number, y: number, r: number, from: number, to: number, wide: number, ink: string | CanvasGradient) { const { g } = this; g.beginPath(); g.arc(x, y, r, (from - 90) * rad, (to - 90) * rad); g.strokeStyle = ink; g.lineWidth = wide; g.lineCap = "butt"; g.stroke(); return this; }
  /** A metal ring that catches the light from above. */
  ring(x: number, y: number, r: number, wide: number, from = 0, to = 360) { const m = this.fade(y - r, y + r, "#e4e6e8", "#74787c"); return this.arc(x, y, r, from, to, wide, m); }
  fade(top: number, bottom: number, a: string, b: string) { const m = this.g.createLinearGradient(0, top, 0, bottom); m.addColorStop(0, a); m.addColorStop(1, b); return m; }
  ticks(x: number, y: number, r: number, from: number, to: number, count: number, long: number, wide: number, ink: string) { for (let i = 0; i <= count; i++) { const a = from + ((to - from) * i) / count; this.line([this.at(x, y, r, a), this.at(x, y, r - long, a)], ink, wide); } return this; }
  marks(all: (string | number)[], x: number, y: number, r: number, from: number, to: number, size: number, ink: string) { all.forEach((t, i) => { const [a, b] = this.at(x, y, r, from + ((to - from) * i) / (all.length - 1)); this.say(String(t), a, b, size, ink); }); return this; }
  needle(x: number, y: number, a: number, long: number, wide: number, ink: string, tail = 7) { const s = this.at(0, 0, wide / 2, a + 90), e = this.at(x, y, long, a), b = this.at(x, y, -tail, a); return this.area([[b[0] + s[0], b[1] + s[1]], [e[0] + s[0] * 0.4, e[1] + s[1] * 0.4], [e[0] - s[0] * 0.4, e[1] - s[1] * 0.4], [b[0] - s[0], b[1] - s[1]]], ink); }
  say(text: string, x: number, y: number, size: number, ink: string, align: CanvasTextAlign = "center", weight = 700) { const { g } = this; g.font = `${weight} ${size}px ${FONT}`; g.textAlign = align; g.textBaseline = "middle"; g.fillStyle = ink; g.fillText(text, x, y + size * 0.05); return this; }
  /** Seven-bar numbers, y at the middle and x at the right end; ghost shows the unlit bars. */
  digits(text: string, x: number, y: number, h: number, ink: string, ghost = "", places = text.replace(".", "").length) {
    const w = h * 0.52, step = w * 1.36, t = h * 0.13, a = h / 2, dot = text.indexOf("."), all = text.replace(".", "").padStart(places, " ");
    if (dot >= 0) { const at = x - (text.length - 1 - dot) * step + (step - w) / 2; this.area(plate(at - t * 0.8, y + a - t * 0.9, t * 1.6, t * 1.6, 0.2), ink); }
    for (let i = 0; i < places; i++) {
      const l = x - w - (places - 1 - i) * step, on = BARS[all[i]] ?? 0, m = l + w, o = t * 0.35;
      const bars: Dot[][] = [[[l + o, y - a], [m - o, y - a]], [[m, y - a + o], [m, y - o]], [[m, y + o], [m, y + a - o]], [[l + o, y + a], [m - o, y + a]], [[l, y + o], [l, y + a - o]], [[l, y - a + o], [l, y - o]], [[l + o, y], [m - o, y]]];
      bars.forEach((b, k) => { const lit = (on >> k) & 1; if (lit || ghost) this.line(b, lit ? ink : ghost, t); });
    }
    return this;
  }
  /** A row of blocks lit up to a share. */
  blocks(count: number, share: number, where: (i: number) => Dot[], on: (at: number) => string, off: string) { for (let i = 0; i < count; i++) this.area(where(i), (i + 0.5) / count <= share ? on(i / count) : off); return this; }
}
