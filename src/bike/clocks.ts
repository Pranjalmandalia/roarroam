import { disc, plate, poly, type Dot, type Face, type Guide, type Pen, type Reading } from "./pen";
import type { BikeId } from "./specs";

/* The instruments of each bike, drawn by eye from photos of the real ones, without names or badges. Notes on each are in docs/bike-looks.md. */

const GREEN = "#2fd45a", RED = "#ff3b30", AMBER = "#ffa21f", WHITE = "#f4f6f8";
const upTo = (last: number, step: number) => Array.from({ length: last / step + 1 }, (_, i) => i * step);
const mix = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));
const whole = (v: number) => String(Math.round(v)), km = (v: number) => v.toFixed(1), high = (v: number) => `${Math.round(v).toLocaleString("en-IN")} m`;
/** Lamps that light only when they mean something; the rest stay dark. */
const lamp = (p: Pen, text: string, x: number, y: number, ink: string, on: boolean, size = 4) => p.say(text, x, y, size, on ? ink : "#34383b");
const gear = (r: Reading, ink = WHITE) => (r.gear === "N" ? GREEN : r.gear === "R" ? AMBER : ink);
/** A block between two circles. */
const wedge = (p: Pen, x: number, y: number, r0: number, r1: number, a: number, b: number): Dot[] => [p.at(x, y, r0, a), p.at(x, y, r1, a), p.at(x, y, r1, b), p.at(x, y, r0, b)];

/** The 400s: a needle for speed, and a grey screen in a pod at its side with the gear and a column of rev blocks. */
const twin400 = (): Face => {
  const x = -13, y = 1, from = 180, to = 390, ink = "#1b2426", off = "rgb(27 36 38 / .13)";
  return {
    size: [128, 104], parts: [disc(x, y, 49), plate(0, -39, 61, 55, 11)],
    back: (p) => {
      p.area(plate(0, -39, 61, 55, 11), p.fade(-39, 16, "#c9ccd0", "#6e7276")).area(plate(0, -36.5, 58, 50, 9), "#141618").area(plate(22, -37, 34, 9, 3), p.fade(-37, -28, "#d6d8da", "#94989c"));
      for (let i = 0; i < 3; i++) p.area(plate(28 + i * 8, -35.5, 2.6, 6, 1), "#3a3d40");
      p.area(disc(x, y, 47), "#101214").ring(x, y, 47, 4, 104, 392).ticks(x, y, 43, from, to, 36, 2.4, 0.5, WHITE).ticks(x, y, 43, from, to, 9, 4.5, 1, WHITE).marks(upTo(180, 20), x, y, 33.5, from, to, 5.4, WHITE).say("km/h", x - 9, y - 19, 3.4, "#aab0b4").area(plate(3, -24, 53, 36, 2.5), p.fade(-24, 12, "#b9c8c8", "#a3b3b4"));
    },
    live: (p, r) => {
      p.say(r.gear, 10, -8, 14, ink).blocks(16, r.rpm / 10000, (i) => plate(20 + 3 * Math.sin((i / 16) * 3), 8.6 - i * 1.95, 5, 1.5, 0.2), () => ink, off);
      for (const n of [2, 4, 6, 8, 10]) p.say(String(n), 30, 9.6 - n * 3.05, 3, ink);
      p.say("TRIP", 35, -20, 3, ink, "left").digits(km(r.trip), 54, -11, 9, ink, off, 4).say(r.clock, 54, 0, 4.4, ink, "right").blocks(8, 0.75, (i) => plate(35 + i * 2.4, 5, 1.9, 4, 0.2), () => ink, off);
      lamp(p, "N", x + 7, y + 22, GREEN, r.gear === "N", 5); lamp(p, "ABS", x - 9, y + 20, AMBER, r.gear === "N", 3.6);
      p.needle(x, y, mix(from, to, r.speed / 180), 38, 2.4, "#e9ebec").area(disc(x, y, 5), "#c3c7ca");
    },
  };
};

/** A wide metal frame round a glowing disc: revs by needle, speed in three figures, red at the end of the scale. */
const rocket = (): Face => {
  const from = -62, to = 128, ink = "#16324f", wing: Dot[] = [[-73, -22], [73, -22], [62, 32], [-62, 32]];
  return {
    size: [156, 100], parts: [disc(0, 0, 47), poly(wing, 14)],
    back: (p) => {
      const m = p.fade(-46, 46, "#a9adb1", "#4d5154"); p.area(poly(wing, 14), m).area(disc(0, 0, 47), m).area(poly(wing.map(([x, y]) => [x * 0.93, y * 0.88]), 11), "#131517").area(disc(0, 0, 42.5), "#131517");
      for (const s of [-1, 1]) p.area(poly([[s * 38, -14], [s * 61, -14], [s * 54, 22], [s * 37, 22]], 4), p.fade(-14, 22, "#cfe3ee", "#a5c4d6"));
      p.area(disc(0, 0, 35), p.fade(-35, 35, "#f3f6f7", "#cfd9de")).ring(0, 0, 36, 3.4).arc(0, 0, 30, mix(from, to, 6 / 7), to, 4, RED).ticks(0, 0, 32, from, to, 28, 2, 0.4, ink).ticks(0, 0, 32, from, to, 7, 4, 0.9, ink).marks(upTo(7, 1), 0, 0, 24.5, from, to, 5, ink);
    },
    live: (p, r) => {
      const a = mix(from, to, r.rpm / 7000);
      p.arc(0, 0, 30, from, a, 1.6, r.warn ? RED : "#2f7fc0").needle(0, 0, a, 29, 1.8, r.warn ? RED : "#1f5f9c", 0).area(disc(0, 0, 2), ink).say(r.gear, -17, 1, 9.5, r.gear === "N" ? "#1fa345" : ink).say(whole(r.speed).padStart(3, "0"), -8, 13, 12.5, ink).say("km/h", 4, 21, 3.4, ink, "left").say(r.mode, -8, 22, 4, ink);
      p.say(r.clock, 48.5, -7, 4.6, ink).say(high(r.height), 48, 4, 4, ink).say(km(r.trip), 46.5, 14, 4.6, ink).say("Fuel", -48, -7, 3.8, ink).blocks(6, 0.7, (i) => plate(-52, 15 - i * 3, 8, 2.2, 0.4), () => ink, "rgb(22 50 79 / .2)");
    },
  };
};

/** One black glass disc: white rev blocks round the top half, bright figures, and a small screen below the line. */
const glassDisc = (last: number, from: number, to: number, colour: boolean): Face => ({
  size: [106, 106], parts: [disc(0, 0, 51)],
  back: (p) => {
    p.area(disc(0, 0, 51), p.fade(-51, 51, "#26292c", "#090a0b")).area(disc(0, 0, 47.5), "#08090b").arc(0, 0, 40.5, from, to, 0.5, "#c8d2da").ticks(0, 0, 40.5, from, to, last, 2, 0.6, "#dfe6ea").marks(["", ...upTo(last, 1).slice(1)], 0, 0, 44, from, to, 3.7, "#dfe6ea").line([[-34, 1.5], [34, 1.5]], "#8a949b", 0.5);
    if (colour) p.area(plate(-23, 5, 46, 33, 2), p.fade(5, 38, "#101c33", "#0a1220"));
  },
  live: (p, r) => {
    const n = last * 4; p.blocks(n, r.rpm / (last * 1000), (i) => wedge(p, 0, 0, 29 + 4 * (i / n), 38.5, from + ((to - from) * (i + 0.12)) / n, from + ((to - from) * (i + 0.88)) / n), () => "#eef6ff", "rgb(255 255 255 / .06)");
    p.digits(whole(r.speed), colour ? 14 : 13, -10.5, 13, WHITE, "rgb(255 255 255 / .06)", 3).say("km/h", 16, -6, 3.5, WHITE, "left");
    if (colour) p.say(r.gear, -25, -6, 8, gear(r)).say("Trip", 0, 10, 3.4, "#9fb0bd").say(`${km(r.trip)} km`, 0, 17.5, 7.5, "#53b8ff").say(r.clock, -20, 27, 4.4, WHITE, "left").say(high(r.height), 20, 27, 4.4, WHITE, "right").say(r.mode, 0, 34, 3.8, "#9fb0bd");
    else p.say(r.gear, 0, 14, 16, gear(r)).say(r.clock, -13, 27, 4.8, WHITE).say(high(r.height), 13, 27, 4.8, WHITE).say(`${km(r.trip)} km`, 0, 35.5, 4.6, "#53b8ff");
    lamp(p, "ABS", -33, 12, AMBER, r.gear === "N", 3.6); lamp(p, "N", 33, 12, GREEN, r.gear === "N", 4.6);
  },
});

/** An angular carbon frame: rev bars climb a V on both sides of big three-figure speed, and change colour when it is time to shift. */
const triple = (): Face => {
  const shape: Dot[] = [[-74, -8], [-55, -43], [55, -43], [74, -8], [55, 42], [-55, 42]];
  return {
    size: [154, 92], parts: [poly(shape, 12)],
    back: (p) => {
      p.area(poly(shape, 12), "#1a1c1e"); for (let i = -30; i < 30; i++) p.line([[i * 5, -46], [i * 5 + 40, 46]], i % 2 ? "#222528" : "#151719", 2);
      p.area(poly([[-49, -36], [49, -36], [49, 31], [-49, 31]], 4), "#050608"); for (const s of [-1, 1]) p.line([[s * 45, -19], [s * 24, 22], [0, 22]], "#5b1d2a", 0.8);
    },
    live: (p, r) => {
      const n = 26, share = r.rpm / 13000, hot = r.warn === 2 ? (r.blink ? RED : "#ff9d97") : r.warn ? AMBER : "";
      for (const s of [-1, 1]) p.blocks(n, share, (i) => { const t = i / n, x = 24 + 20 * t, y = 19 - 37 * t; return [[s * (x - 1), y], [s * (x - 5 - 5 * t), y], [s * (x - 5 - 5 * t), y - 1], [s * (x - 1), y - 1]]; }, (at) => hot || (at > 0.86 ? RED : at > 0.7 ? "#ff8b80" : WHITE), "#1b1e22");
      p.say(whole(r.speed).padStart(3, "0"), 0, -8, 22, WHITE).say("km/h", 0, 5, 4, "#a9b2b8").say(r.gear, 0, 14, 11, gear(r)).say(r.clock, -45, -30, 4.4, WHITE, "left").say(r.mode, 0, -30, 4.6, "#ffd23c").say(high(r.height), 45, -30, 4.4, WHITE, "right").say(`${km(r.trip)} km`, 0, 27, 4, "#a9b2b8");
      if (hot) p.area(poly([[-6, -26.5], [6, -26.5], [4, -23.5], [-4, -23.5]], 1), hot);
      lamp(p, "ABS", -60, -2, AMBER, r.gear === "N"); lamp(p, "N", 60, -2, GREEN, r.gear === "N", 5);
    },
  };
};

/** The tourer's car-like panel: a speed clock, a wide blue screen, and a rev clock with the gear in blue under it. */
const grand = (): Face => {
  const shape: Dot[] = [[-130, 14], [-98, -38], [-48, -50], [48, -50], [98, -38], [130, 14], [112, 46], [-112, 46]], s = -78, y = -1, sf = 190, st = 440, rf = -58, rt = 122, blue = "#2b46d8";
  return {
    size: [264, 104], parts: [poly(shape, 16)], rings: [[s, y, 34], [-s, y, 34]],
    back: (p) => {
      p.area(poly(shape, 16), p.fade(-50, 46, "#2a2d30", "#101214")).line(poly([[-112, 41], [-40, 33], [40, 33], [112, 41]], 6).slice(9, 27), "#b9bdc1", 2.5);
      for (const x of [s, -s]) p.area(disc(x, y, 34), "#0d0f11").ring(x, y, 34, 3);
      p.ticks(s, y, 31, sf, st, 44, 2, 0.4, WHITE).ticks(s, y, 31, sf, st, 11, 4, 0.9, WHITE).marks(upTo(220, 20), s, y, 23, sf, st, 4.6, WHITE).say("km/h", s + 12, y + 9, 3.2, "#aab0b4");
      p.arc(-s, y, 29.5, mix(rf, rt, 6.2 / 7), rt, 3, RED).ticks(-s, y, 31, rf, rt, 28, 2, 0.4, WHITE).ticks(-s, y, 31, rf, rt, 7, 4, 0.9, WHITE).marks(upTo(7, 1), -s, y, 23.5, rf, rt, 4.8, WHITE).say("x1000", -s, y - 11, 3, "#aab0b4").area(plate(-s - 27, y + 9, 45, 17, 2), blue);
      p.area(plate(-41, -39, 82, 58, 2.5), p.fade(-39, 19, "#10133a", "#3d55ff")).line([[-41, -29], [41, -29]], "#8f9dff", 0.4);
    },
    live: (p, r) => {
      p.say("Trip", 0, -34, 4.6, WHITE).say(`${km(r.trip)} km`, 0, -15, 14, WHITE).say(high(r.height), -36, 3, 6, WHITE, "left").say(r.clock, 36, 3, 6, WHITE, "right").say(`Riding mode: ${r.mode}`, 0, 13, 4.2, "#c9d2ff");
      p.needle(s, y, mix(sf, st, r.speed / 220), 28, 1.8, WHITE).area(disc(s, y, 5), "#25282b").needle(-s, y, mix(rf, rt, r.rpm / 7000), 28, 1.8, WHITE, 0).area(disc(-s, y, 5), "#25282b").say(r.gear, -s - 18, y + 18, 14, WHITE).say(r.mode.toUpperCase(), -s + 3, y + 18, 5.4, WHITE);
    },
  };
};

/** A tall tablet of a screen: revs sweep a ring that glows red on its right, round the speed and gear. */
const tiger = (): Face => {
  const from = -140, to = 140, shape: Dot[] = [[-78, -38], [-62, -52], [62, -52], [78, -38], [74, 50], [-74, 50]];
  return {
    size: [160, 108], parts: [poly(shape, 9)],
    back: (p) => {
      p.area(poly(shape, 9), "#17191c").area(poly([[-67, -43], [67, -43], [65, 40], [-65, 40]], 4), p.fade(-43, 40, "#0b1030", "#05060f")).area(disc(0, -2, 38), "#090b16").ring(0, -2, 38, 0.9).marks(upTo(11, 1), 0, -2, 25.5, from, to, 4.2, "#cfd6e4");
    },
    live: (p, r) => {
      const n = 44; p.blocks(n, r.rpm / 11000, (i) => wedge(p, 0, -2, 29.5, 36, from + ((to - from) * (i + 0.1)) / n, from + ((to - from) * (i + 0.9)) / n), (at) => (r.warn === 2 && r.blink ? WHITE : at > 0.62 ? RED : at > 0.45 ? "#ff8b80" : WHITE), "#20243a");
      p.say(whole(r.speed), 0, -8, 16, WHITE).say("km/h", 0, 2, 3.6, "#a9b2c8").say(r.gear, 0, 12, 13, gear(r)).say(r.clock, -60, -35, 5, WHITE, "left").say(high(r.height), 60, -35, 5, WHITE, "right").say(r.mode, -60, 33, 5, WHITE, "left").say(`${km(r.trip)} km`, 60, 33, 5, WHITE, "right");
    },
  };
};

/** The orange bikes: revs run up a curved band and along the top. Near the limit the band and then the whole screen flash red. */
const orange = (shape: Dot[], screen: [x: number, y: number, w: number, h: number], tall: boolean): Face => {
  const [x, y, w, h] = screen, line: Dot[] = [], cx = x + 33, cy = y + 32, r0 = 20, n = 40;
  for (let i = 0; i <= 14; i++) line.push([cx - r0, cy + 12 - (i * 12) / 14]);
  for (let i = 1; i <= 20; i++) line.push([cx - r0 * Math.cos((i * Math.PI) / 40), cy - r0 * Math.sin((i * Math.PI) / 40)]);
  const reach = x + w - 32; for (let i = 1; i <= 24; i++) line.push([cx + ((reach - cx) * i) / 24, cy - r0]);
  const far = [0]; for (let i = 1; i < line.length; i++) far.push(far[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const along = (t: number): [Dot, Dot] => { const d = Math.min(t, 1) * far[far.length - 1], i = Math.max(1, far.findIndex((f) => f >= d - 1e-6)), a = line[i - 1], b = line[i], k = (d - far[i - 1]) / (far[i] - far[i - 1]), l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [[a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]]; };
  const band = (a: number, b: number, half: number): Dot[] => { const [p, u] = along(a), [q, v] = along(b); return [[p[0] + u[0] * half, p[1] + u[1] * half], [q[0] + v[0] * half, q[1] + v[1] * half], [q[0] - v[0] * half, q[1] - v[1] * half], [p[0] - u[0] * half, p[1] - u[1] * half]]; };
  return {
    size: tall ? [132, 116] : [146, 98], parts: [poly(shape, 6)],
    back: (p) => p.area(poly(shape, 6), p.fade(-58, 58, "#2b2d2f", "#131415")).area(plate(x, y, w, h, 2.5), "#040506"),
    live: (p, r) => {
      const alarm = r.warn === 2 || (r.warn === 1 && r.blink), hot = r.warn === 2 && r.blink ? "#ffd9d4" : RED;
      if (r.warn) { const m = p.g.createRadialGradient(x + w / 2, y + h / 2, h * 0.2, x + w / 2, y + h / 2, w * 0.62); m.addColorStop(0, r.warn === 2 && r.blink ? "rgb(190 16 8 / .7)" : "rgb(120 8 4 / .25)"); m.addColorStop(1, alarm ? "rgb(230 24 10 / .9)" : "rgb(150 12 6 / .55)"); p.area(plate(x, y, w, h, 2.5), m); }
      for (let i = 0; i < n; i++) p.area(band(i / n, (i + 1.04) / n, 5), i / n > 0.9 ? "#4a1512" : "#1c2126");
      p.blocks(n, r.rpm / 11000, (i) => band(i / n, (i + 1.04) / n, 5), (at) => (r.warn ? hot : at > 0.9 ? RED : "#e8edf0"), "#0000");
      for (let i = 1; i <= 10; i++) { const [[a, b]] = along(i / 11); p.say(String(i), a, b, 4, r.rpm / 1000 > i ? "#14181b" : "#8d979e"); }
      p.say(r.gear, x + w - 13, y + 14, 19, gear(r, AMBER)).say(whole(r.speed), x + w - 27, y + 37, tall ? 23 : 21, WHITE, "right", 800).say("km/h", x + w - 24, y + 42, 3.6, "#a9b2b8", "left").area(plate(x + w - 24, y + 28, 21, 7.5, 1.5), r.warn ? "#5c100b" : "#2a333a").say(r.mode, x + w - 13.5, y + 32, 4.2, WHITE).say(r.clock, x + 4, y + 5, 4, WHITE, "left");
      const row: [string, string][] = [["Trip 1", `${km(r.trip)} km`], ["Altitude", high(r.height)], ["Engine", `${Math.round(r.rpm / 100) * 100} rpm`]]; p.line([[x + 4, y + h - 14], [x + w - 4, y + h - 14]], "#59646b", 0.4);
      row.forEach(([a, b], i) => { const c = x + (w * (i + 0.5)) / 3; p.say(a, c, y + h - 10.5, 3.4, "#a9b2b8").say(b, c, y + h - 5, 4.4, WHITE); });
    },
  };
};

/** The two 350s share one real clock: an orange needle for speed, a blue window with the gear, and warning lamps in a pod. They have no rev counter. */
const heritage = (): Face => {
  const x = -15, y = 0, from = 205, to = 400;
  return {
    size: [130, 100], parts: [disc(x, y, 48), plate(0, -35, 62, 64, 15)], rings: [[x, y, 45.5]],
    back: (p) => {
      p.area(plate(0, -35, 62, 64, 15), "#101113").area(disc(x, y, 48), "#101113").ring(x, y, 45.5, 5).area(disc(x, y, 43), "#0c0d0f").arc(x, y, 41, from, to, 1, WHITE).ticks(x, y, 41, from, to, 32, 2.6, 0.5, WHITE).ticks(x, y, 41, from, to, 8, 5, 1.2, WHITE).marks(upTo(160, 20), x, y, 31, from, to, 6, WHITE).say("km/h", x, y - 17, 3.8, WHITE);
      p.area(plate(x + 9, y + 3, 25, 31, 2), p.fade(y + 3, y + 34, "#2c3cc4", "#1a2590"));
    },
    live: (p, r) => {
      const lx = x + 21.5; p.say("TRIP", x + 11, y + 6.5, 2.8, WHITE, "left").digits(km(r.trip), x + 32, y + 12, 5, WHITE, "", 4).say(r.gear, x + 14.5, y + 24.5, 11, WHITE).say(r.clock, x + 33, y + 21, 3.9, WHITE, "right").blocks(5, 0.8, (i) => plate(lx + i * 2.3, y + 27, 1.7, 4, 0.2), () => WHITE, "rgb(255 255 255 / .2)");
      lamp(p, "N", 46, 2, GREEN, r.gear === "N", 7); lamp(p, "ABS", 46, -11, AMBER, r.gear === "N", 4.6); lamp(p, "ECO", 46, 14, GREEN, r.eco, 4.6);
      p.needle(x, y, mix(from, to, r.speed / 160), 38, 2.6, "#ff5a2c", 9).area(disc(x, y, 5.5), "#1b1c1e");
    },
  };
};

/** The mountain bikes' round colour screen: revs climb the rim, and a pocket in the middle holds the gear and speed. */
const mountain = (night: boolean): Face => {
  const from = -138, to = night ? 75 : 62, ink = night ? WHITE : "#15191b", dim = night ? "#4b565e" : "#9aa29d", last = night ? 8 : 9, red = night ? 7.2 : 8.4;
  return {
    size: [114, 114], parts: [disc(0, 0, 55)],
    back: (p) => {
      p.area(disc(0, 0, 55), "#111315").area(disc(0, 0, 49), night ? p.fade(-49, 49, "#0d1518", "#070a0b") : p.fade(-49, 49, "#e6e9e3", "#c9cec7")).area([...disc(0, 0, 49).filter(([, y]) => y > 37)], "#111315");
      p.arc(0, 0, 45, from, to, 1.2, dim).arc(0, 0, 45, mix(from, to, red / last), to, 3, RED).ticks(0, 0, 45, from, to, last, 4.5, 0.9, ink).marks(upTo(last, 1), 0, 0, 36.5, from, to, 6, ink).say("rpm x1000", 0, -24, 3, ink);
      if (night) p.area(plate(-20, -17, 40, 32, 3), "#12343a");
      else p.line([[47, -11], [-8, -11], ...Array.from({ length: 15 }, (_, i): Dot => [-8 - 12 * Math.sin((i * Math.PI) / 14), 1 - 12 * Math.cos((i * Math.PI) / 14)]), [47, 13]], ink, 1);
    },
    live: (p, r) => {
      const a = mix(from, to, r.rpm / (last * 1000));
      p.arc(0, 0, 45, from, a, 3.4, night ? "#d9f0ff" : "#2a3135").line([p.at(0, 0, 29, a), p.at(0, 0, 48, a)], ink, 1.6);
      if (night) p.say(r.gear, -9, -1, 22, gear(r)).say(whole(r.speed), 44, 8, 15, WHITE, "right").say("km/h", 44, 18, 3.6, WHITE, "right").say(r.mode.toUpperCase(), 0, 21, 5, "#ffd23c").say(`${r.clock}  |  ${km(r.trip)} km`, 0, 29, 4.6, WHITE);
      else p.say(r.gear, -8, 1.5, 13, r.gear === "N" ? "#1d9a40" : ink).say(whole(r.speed), 38, 1.5, 19, ink, "right").say("km/h", 47, 6, 3.2, ink, "right").say(`${r.clock}  |  ${high(r.height)}`, 10, -15, 4, ink).say(`Trip ${km(r.trip)} km`, 5, 20, 5, ink).say(r.mode, 5, 28, 4.6, ink);
      if (r.warn === 1 || (r.warn && r.blink)) p.area([[night ? 8 : 1.5, night ? 2 : 3], [night ? 12 : 5, night ? -6 : -3], [night ? 16 : 8.5, night ? 2 : 3]], GREEN);
    },
  };
};

/** The old-school 350: a chrome clock with a red needle, a small grey window under it, a clock at the right and the key at the left. No rev counter. */
const vintage = (): Face => {
  const y = -18, from = 240, to = 480, ink = "#1c2620", tab: Dot[] = [[-22, 10], [22, 10], [17, 44], [-17, 44]];
  return {
    size: [124, 118], parts: [disc(0, y, 39), poly(tab, 5), disc(41, 23, 18), disc(-41, 23, 15)], rings: [[0, y, 37], [41, 23, 16.5]],
    back: (p) => {
      p.area(poly(tab, 5), p.fade(10, 44, "#8b8f93", "#e2e4e6")).area(disc(0, y, 39), "#17191b").ring(0, y, 37, 4).area(disc(0, y, 35), "#121416").ticks(0, y, 33.5, from, to, 32, 2, 0.4, WHITE).ticks(0, y, 33.5, from, to, 8, 4, 1, WHITE).marks(upTo(160, 20), 0, y, 25, from, to, 5.2, WHITE).say("km/h", 0, y - 12, 3.2, WHITE).area(poly([[-16, 23], [16, 23], [13.5, 41], [-13.5, 41]], 2), "#a9b7a6");
      p.area(disc(41, 23, 18), "#17191b").ring(41, 23, 16.5, 3).area(disc(41, 23, 15), "#070809").area(disc(-41, 23, 15), p.fade(8, 38, "#d3d5d8", "#8f9396")).area(disc(-41, 23, 8), "#26282a").area(plate(-42.2, 16, 2.4, 14, 1), "#c9ccd0");
    },
    live: (p, r) => {
      p.digits(km(r.trip), 13, 28, 5.6, ink, "rgb(28 38 32 / .12)", 4).say(r.gear, -9.5, 32, 9, ink).blocks(6, 0.7, (i) => plate(-3 + i * 2.7, 34.5, 2, 3.6, 0.2), () => ink, "rgb(28 38 32 / .15)").say(r.clock, 41, 23, 8.4, WHITE);
      lamp(p, "N", 0, y + 17, GREEN, r.gear === "N", 5); lamp(p, "ABS", -11, y + 21, AMBER, r.gear === "N", 3); p.needle(0, y, mix(from, to, r.speed / 160), 30, 2.2, "#f0342a", 6).area(disc(0, y, 4), "#1b1c1e");
    },
  };
};

/** A round colour screen that plays an old clock: a red needle for revs in hundreds, a mileage window, and a pocket that turns amber while the mode changes. With a destination it becomes a map with the next turn. */
const retro = (): Face => {
  const from = -128, to = 108, at = (hundreds: number) => mix(from, to, hundreds / 110), edge = (a: number, b: number): Dot[] => Array.from({ length: 33 }, (_, i): Dot => [38.5 * Math.sin(((a + ((b - a) * i) / 32) * Math.PI) / 180), -38.5 * Math.cos(((a + ((b - a) * i) / 32) * Math.PI) / 180)]);
  const SCALE = "#ece8dc", DEEP = "#a3161a", GREY = "#aab0b4", view = edge(-118, 118);
  const foot = (p: Pen, r: Reading) => {
    p.say(r.clock, -17.5, 25.5, 4.2, WHITE).say(high(r.height), 18.5, 25.5, 3.6, WHITE).say(r.gear, 2.4, 25.5, 9.5, r.gear === "R" ? AMBER : GREEN, "center", 500).say("E", -18, 33.5, 3.4, WHITE).say("F", 18, 33.5, 3.4, WHITE).blocks(8, 0.75, (i) => plate(-15.2 + i * 3.85, 33, 3.2, 0.9, 0.1), () => WHITE, "#4a4e52");
    const { g } = p; g.save(); g.translate(-4, 25.5); g.rotate(-Math.PI / 2); p.say("GEAR", 0, 0, 2.8, WHITE); g.restore();
    if (r.gear === "N") p.say("ABS", -26, 10, 3, AMBER).say("TC", 26, 1, 3, AMBER);
  };
  const clock = (p: Pen, r: Reading) => {
    p.arc(0, 0, 38, from, at(90), 0.7, SCALE).arc(0, 0, 34.6, from, at(90), 0.5, SCALE).arc(0, 0, 38, at(90), to, 0.7, DEEP).arc(0, 0, 34.6, at(90), to, 0.5, DEEP);
    for (let i = 0; i <= 110; i++) { const a = at(i), ink = i > 90 ? DEEP : SCALE; if (i % 10 === 0) p.line([p.at(0, 0, 38.3, a), p.at(0, 0, 32.6, a)], ink, 1); else if (i % 10 === 5) p.area([p.at(0, 0, 38, a - 1.9), p.at(0, 0, 38, a + 1.9), p.at(0, 0, 34.4, a)], ink); else p.line([p.at(0, 0, 37.6, a), p.at(0, 0, 35, a)], ink, 0.35); }
    for (let i = 10; i <= 110; i += 10) { const [x, y] = p.at(0, 0, 28.8, at(i)); p.say(String(i), x, y, 4.2, WHITE); }
    p.say("RPM x100", -23.5, 18.2, 1.9, GREY).say(whole(r.speed), 0, -20.4, 8.8, WHITE, "center", 400).say("km/h", 0, -14.2, 3, WHITE);
    p.arc(0, 0, 17.6, -118, -28, 0.3, "#5d6266").arc(0, 0, 17.6, 28, 118, 0.3, "#5d6266").area(disc(0, 0, 15.6), p.fade(-15.6, 15.6, "#24465c", "#0c1a24")).arc(0, 0, 15.6, 0, 360, 0.35, "#5f8096").area(plate(-5.5, -17, 11, 4.6, 1), "#060708").say("km/h", 0, -14.2, 3, WHITE);
    if (r.fresh) p.area([[0, 0], ...Array.from({ length: 25 }, (_, i): Dot => p.at(0, 0, 15.2, 92 + i * 7))], p.fade(0, 15, "#5e3206", "#c26a12")).say("\u2039", -9, 8.6, 4.4, WHITE).say("\u203A", 9, 8.6, 4.4, WHITE);
    p.area(plate(-9.6, -8.6, 19.2, 4.3, 0.3), "#030405"); [...whole(r.trip).padStart(6, "0")].forEach((c, i) => p.say(c, -8 + i * 3.2, -6.4, 3.5, WHITE)); p.say(r.mode.toUpperCase(), 0, 8.6, 3.5, WHITE);
    p.needle(0, 0, at(r.rpm / 100), 36, 1.5, "#ff2a1c", 0).needle(0, 0, at(r.rpm / 100) + 180, 6.5, 2.2, "#d92018", 0).area(disc(0, 0, 2.7), "#30363a").area(disc(0, 0, 1.6), "#e0281c");
  };
  const arrow = (p: Pen, turn: number | undefined) => {
    const { g } = p; g.save(); g.translate(-16.5, -11.5);
    if (turn === undefined) p.area([...Array.from({ length: 17 }, (_, i): Dot => p.at(0, -0.8, 1.9, -115 + i * 14.4)), [0, 3]], WHITE).area(disc(0, -0.8, 0.8), "#22a81a");
    else { const s = Math.sign(turn), sharp = Math.abs(turn) > 1, tip: Dot = sharp ? [2.4 * s, -1.6] : [1.7 * s, -2.4]; p.line([[-1 * s, 3], [-1 * s, sharp ? -1.6 : 0.4], tip], WHITE, 0.95, "round"); g.translate(...tip); g.rotate(sharp ? s * Math.PI / 2 : s * 0.75); p.line([[-1.4, 1.1], [0, -0.4], [1.4, 1.1]], WHITE, 0.95, "round"); }
    g.restore();
  };
  const chart = (p: Pen, r: Reading, w: Guide) => {
    const { g } = p, k = 0.24, y = 11, spot = (line: Dot[]) => line.map(([a, b]): Dot => [a * k, y - b * k]);
    g.save(); g.beginPath(); view.forEach(([a, b]) => g.lineTo(a, b)); g.closePath(); g.clip(); p.area(view, "#101215");
    for (const road of w.roads) p.line(spot(road), "#53585d", 1.1, "round"); p.line([[0, y], ...spot(w.path)], "#f3ead8", 1.7, "round"); g.restore();
    p.area([...edge(-90, 90)], p.fade(-32, -14, "#07080a", "#07080a00")).area(disc(0, y, 3.5), "#e88a1e").area([[0, y - 2.1], [1.7, y + 1.6], [0, y + 0.7], [-1.7, y + 1.6]], WHITE).area(disc(-24, 13, 2.9), "#16191c").arc(-24, 13, 2.9, 0, 360, 0.35, GREY).say(w.compass, -24, 13, 2.8, WHITE);
    for (let i = 0; i < 11; i++) { const on = r.rpm / 1000 > i, ink = i >= 8 ? RED : i >= 6 ? AMBER : WHITE; g.globalAlpha = on ? 1 : 0.45; p.arc(0, 0, 38.6, at(i * 10) + 0.6, at(i * 10 + 10) - 0.6, on ? 1.5 : 0.7, ink); } g.globalAlpha = 1;
    p.say(r.mode.toUpperCase(), 0, -34, 3.2, WHITE).say(whole(r.speed), 0, -26.6, 8, WHITE, "center", 500).say("km/h", 0, -20.6, 2.7, WHITE).area(plate(-20.5, -17, 41, 10.6, 1.8), "#22a81a").say(w.far, -12, -14.3, 3, WHITE, "left").say(w.onto.length > 18 ? `${w.onto.slice(0, 17)}…` : w.onto, -12, -10, 3.5, WHITE, "left"); arrow(p, w.turn);
  };
  return {
    size: [106, 106], maps: true, parts: [disc(0, 0, 51)],
    back: (p) => p.area(disc(0, 0, 51), p.fade(-51, 51, "#1d1f21", "#0d0e10")).area(disc(0, 0, 48.5), "#060708"),
    live: (p, r) => { if (r.guide) chart(p, r, r.guide); else clock(p, r); foot(p, r); },
  };
};

/** The scooter's small colour screen in a black frame: a curve and a row of blocks for revs, the speed, and no gear, as it has none. */
const scooter = (): Face => {
  const x = -38, y = -23, w = 76, h = 46, bow = (t: number, r: number): Dot => [x + 28 - r * Math.cos(t * Math.PI / 2), y + 25 - r * 0.72 * Math.sin(t * Math.PI / 2)];
  return {
    size: [118, 68], parts: [plate(-56, -31, 112, 62, 5)],
    back: (p) => {
      p.area(plate(-56, -31, 112, 62, 5), "#17181a").area(plate(-53, -28, 106, 56, 3), "#060708").area(plate(x, y, w, h, 1.5), p.fade(y, y + h, "#0a1420", "#04070b")).area(plate(x, y + h - 8, w, 8, 1), "#14334a");
      for (let i = 0; i <= 8; i++) p.say(String(i), x + 28 + i * 5, y + 3.4, 2.8, "#aeb9c2");
    },
    live: (p, r) => {
      const n = 12, m = 20, share = r.rpm / 8000;
      p.blocks(n, share * 2.4, (i) => [bow(i / n, 26), bow((i + 0.85) / n, 26), bow((i + 0.85) / n, 20), bow(i / n, 20)], () => WHITE, "#1a2a38").blocks(m, (share - 0.4) / 0.6, (i) => plate(x + 29 + i * 2.05, y + 6, 1.6, 4.2, 0.2), (at) => (at > 0.85 ? RED : WHITE), "#1a2a38");
      p.say(whole(r.speed), x + 53, y + 23, 18, WHITE, "right").say("km/h", x + 55, y + 28, 3.6, "#aeb9c2", "left").say(high(r.height), x + 4, y + 34, 3.8, "#aeb9c2", "left").say(`${km(r.trip)} km`, x + 4, y + h - 4, 4.4, WHITE, "left").say(r.clock, x + w - 4, y + h - 4, 4.4, WHITE, "right");
      lamp(p, "ECO", x + 9, y + 4, GREEN, r.eco, 4.2); lamp(p, "\u25C0", -46, -16, GREEN, r.side < 0); lamp(p, "\u25B6", 46, -16, GREEN, r.side > 0); lamp(p, "ABS", 46, 2, AMBER, false, 3);
    },
  };
};

export const CLOCKS: Record<BikeId, Face> = {
  "roadster-400": twin400(), "scrambler-400": twin400(), "muscle-2500": rocket(), "twin-1200": glassDisc(8, -100, 62, false), "triple-660": glassDisc(13, -82, 82, true), "triple-765": triple(), "grand-1800": grand(), "rally-900": tiger(),
  "street-390": orange([[-71, -44], [-50, -47], [50, -47], [71, -44], [69, 46], [-69, 46]], [-62, -38, 124, 76], false), "adventure-390": orange([[-64, -38], [-50, -56], [50, -56], [64, -38], [60, 56], [-60, 56]], [-56, -40, 112, 78], true),
  "heritage-350": heritage(), "heritage-350-rs": heritage(), "mountain-450": mountain(false), "mountain-750": mountain(true), "vintage-350": vintage(), "scooter-125": scooter(), "retro-350": retro(),
};
