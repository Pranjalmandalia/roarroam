import * as T from "three";
import { random } from "../data";

/** Draw a picture once and share it: every place that is opened later uses the same one. */
export function once<A extends unknown[], P extends T.Texture>(draw: (...of: A) => P): (...of: A) => P {
  const done = new Map<string, P>();
  return (...of) => {
    const key = of.join();
    let p = done.get(key);
    if (!p) { p = draw(...of); p.userData.shared = true; done.set(key, p); }
    return p;
  };
}
/** Give back a material, with its picture unless others use that too. */
export function discard(m: T.Material) {
  const { map } = m as T.MeshStandardMaterial;
  if (map && !map.userData.shared) map.dispose();
  m.dispose();
}

export function canvas(w: number, h: number): CanvasRenderingContext2D {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c.getContext("2d")!;
}

/** Four channels of smooth noise that repeats without a seam. */
export function noiseTexture(size = 256): T.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let ch = 0; ch < 4; ch++) {
    const sum = new Float32Array(size * size);
    for (let o = 0, cells = 4 << (ch & 1); o < 5; o++, cells *= 2) {
      const r = random(ch * 97 + o + 5), g = Float32Array.from({ length: cells * cells }, r);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const u = (x / size) * cells, v = (y / size) * cells, a = Math.floor(u), b = Math.floor(v);
        const f = (u - a) ** 2 * (3 - 2 * (u - a)), k = (v - b) ** 2 * (3 - 2 * (v - b));
        const at = (i: number, j: number) => g[((b + j) % cells) * cells + ((a + i) % cells)];
        sum[y * size + x] += ((at(0, 0) * (1 - f) + at(1, 0) * f) * (1 - k) + (at(0, 1) * (1 - f) + at(1, 1) * f) * k) * 0.6 ** o;
      }
    }
    let lo = 9, hi = -9;
    for (const v of sum) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    sum.forEach((v, i) => { data[i * 4 + ch] = ((v - lo) / (hi - lo)) * 255; });
  }
  const t = new T.DataTexture(data, size, size);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** Fill see-through pixels with the leaf colour so edges do not turn dark when shrunk. */
export function finish(g: CanvasRenderingContext2D, back: string): T.CanvasTexture {
  const { width: w, height: h } = g.canvas, img = g.getImageData(0, 0, w, h), d = img.data;
  const c = new T.Color(back), rgb = [c.r, c.g, c.b].map((v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = 1; }
  g.putImageData(img, 0, 0);
  const t = new T.CanvasTexture(g.canvas);
  t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function needles(g: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number, size: number, r: () => number, light: number) {
  const n = Math.max(8, Math.hypot(dx, dy) / 1.6);
  for (let i = 0; i < n; i++) {
    const t = i / n, px = x + dx * t, py = y + dy * t + size * 0.5 * t * t;
    for (const side of [-1, 1]) {
      const v = 26 + r() * 30 + light * 30;
      g.strokeStyle = `rgb(${v * 0.62},${v * 1.12},${v * 0.6})`;
      g.lineWidth = 1.3;
      g.beginPath(); g.moveTo(px, py);
      g.lineTo(px + Math.sign(dx || 1) * size * 0.5 * r() + side * 2, py + side * size * (0.3 + r() * 0.5) * (1 - t * 0.6) + size * 0.25);
      g.stroke();
    }
  }
}

/** A soft round glow: dust, and the shine of lamps. */
export const puff = once(() => {
  const g = document.createElement("canvas").getContext("2d")!;
  g.canvas.width = g.canvas.height = 64;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,.8)"); r.addColorStop(0.5, "rgba(255,255,255,.3)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(g.canvas);
});

export const coniferPicture = once((seed: number): T.CanvasTexture => {
  const g = canvas(256, 512), r = random(seed);
  g.fillStyle = "#4a3b2e"; g.beginPath(); g.moveTo(121, 512); g.lineTo(135, 512); g.lineTo(129, 20); g.lineTo(127, 20); g.fill();
  const slim = 0.75 + r() * 0.3;
  for (let y = 16; y < 480; y += 6.5) {
    const t = (y - 10) / 470, reach = (6 + 108 * t ** 0.8 * (1 - Math.max(0, t - 0.86) * 4)) * slim;
    for (const side of [-1, 1, r() < 0.5 ? -1 : 1]) {
      if (r() < 0.12) continue;
      const l = reach * (0.55 + r() * 0.5);
      needles(g, 128, y + r() * 5, side * l, 6 + l * 0.22, 7 + 8 * t, r, 1 - t * 0.6 + r() * 0.4);
    }
  }
  return finish(g, "#2b3a25");
});

export const branchPicture = once((): T.CanvasTexture => {
  const g = canvas(256, 128), r = random(12);
  g.strokeStyle = "#4a3b2e"; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 50); g.quadraticCurveTo(120, 48, 246, 78); g.stroke();
  for (let i = 0; i < 26; i++) {
    const t = i / 26, x = t * 240, y = 50 + t * t * 26, l = 52 * (1 - t * 0.7);
    for (const s of [-1, 1]) needles(g, x, y, l * 0.6, s * l * 0.62, 9, r, r());
  }
  needles(g, 0, 50, 246, 14, 12, r, 0.6);
  return finish(g, "#2b3a25");
});

export function leaves(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, n: number, r: () => number, hue: number, size = 5, light = 1) {
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, q = Math.sqrt(r()), px = x + Math.cos(a) * q * rx, py = y + Math.sin(a) * q * ry;
    const up = 0.5 - (py - y) / ry / 2, l = (13 + up * 17 + r() * 9) * light;
    g.fillStyle = `hsl(${hue + r() * 16 - 8},${36 + r() * 16}%,${l}%)`;
    g.beginPath(); g.ellipse(px, py, size * (0.6 + r() * 0.6), size * 0.55, r() * 3.14, 0, 6.283); g.fill();
  }
}

export const broadleafPicture = once((seed: number): T.CanvasTexture => {
  const g = canvas(256, 256), r = random(seed);
  g.strokeStyle = "#54473a"; g.lineCap = "round";
  g.lineWidth = 10; g.beginPath(); g.moveTo(128, 256); g.lineTo(126, 150); g.stroke();
  for (let i = 0; i < 7; i++) { g.lineWidth = 4; g.beginPath(); g.moveTo(127, 195 - i * 8); g.lineTo(60 + r() * 136, 60 + r() * 90); g.stroke(); }
  for (let i = 0; i < 17; i++) {
    const a = r() * 6.283, q = Math.sqrt(r());
    leaves(g, 128 + Math.cos(a) * q * 78, 105 + Math.sin(a) * q * 66, 34, 26, 210, r, 82 + seed % 9);
  }
  return finish(g, "#4a5c2a");
});

export const leafPicture = once((hue: number = 86, light: number = 1, size: number = 3.6): T.CanvasTexture => {
  const g = canvas(128, 128), r = random(31);
  for (let i = 0; i < 9; i++) leaves(g, 64 + (r() - 0.5) * 60, 64 + (r() - 0.5) * 60, 28, 26, 60, r, hue, size, light);
  return finish(g, light < 1 ? "#24361a" : "#4a5c2a");
});

export const grassPicture = once((): T.CanvasTexture => {
  const g = canvas(128, 128), r = random(8);
  for (let i = 0; i < 130; i++) {
    const x = 20 + r() * 88, h = 40 + r() * 80, lean = (r() - 0.5) * 46;
    g.strokeStyle = `hsl(${62 + r() * 28},${28 + r() * 16}%,${20 + r() * 20}%)`;
    g.lineWidth = 1.4 + r() * 1.4;
    g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x + lean * 0.2, 128 - h * 0.6, x + lean, 128 - h); g.stroke();
  }
  return finish(g, "#6a7038");
});

/** Road signs follow the shapes and colours of IRC:67. */
export function signPicture(kind: string, text: string[]): { map: T.CanvasTexture; w: number; h: number } {
  const done = (g: CanvasRenderingContext2D, w: number, h: number) => {
    const map = new T.CanvasTexture(g.canvas);
    map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8;
    return { map, w, h };
  };
  if (kind === "board") {
    const g = canvas(512, 224);
    g.fillStyle = "#0b6b3a"; g.fillRect(0, 0, 512, 224);
    g.strokeStyle = "#fff"; g.lineWidth = 7; g.strokeRect(10, 10, 492, 204);
    g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
    text.forEach((t, i) => {
      let size = 84;
      do { g.font = `600 ${size}px "Noto Sans Devanagari","Kohinoor Devanagari",Arial,sans-serif`; size -= 4; } while (g.measureText(t).width > 460);
      g.fillText(t, 256, text.length === 1 ? 116 : 66 + i * 94);
    });
    return done(g, 2.4, 1.05);
  }
  if (kind === "fun") {                                                       // yellow roadside board, black capitals
    const words = text.join(" ").toUpperCase().split(" ").map((w) => w.replaceAll("~", " ")), g = canvas(1024, 640), ink = "800 100px Arial,sans-serif";
    g.font = ink;
    // Break into the number of lines that lets the letters be largest.
    const wrap = (wide: number) => words.reduce<string[]>((l, w) => { const t = `${l[l.length - 1]} ${w}`; if (l[l.length - 1] && g.measureText(t).width <= wide) l[l.length - 1] = t; else l.push(w); return l; }, [""]).filter(Boolean);
    let best = { size: 0, lines: words };
    for (let wide = 400; wide < 2400; wide += 40) {
      const lines = wrap(wide), size = Math.min(150, 92000 / Math.max(...lines.map((t) => g.measureText(t).width)), 540 / lines.length / 1.14);
      if (size >= best.size) best = { size, lines };
    }
    g.fillStyle = "#f7c81e"; g.fillRect(0, 0, 1024, 640);
    g.strokeStyle = "#15161a"; g.lineWidth = 12; g.strokeRect(18, 18, 988, 604);
    g.fillStyle = "#15161a"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `800 ${best.size}px Arial,sans-serif`;
    best.lines.forEach((t, i) => g.fillText(t, 512, 326 + (i - (best.lines.length - 1) / 2) * best.size * 1.14));
    return done(g, 3.0, 1.875);
  }
  if (kind === "stone") {
    const g = canvas(128, 192);
    g.fillStyle = "#efece2"; g.beginPath(); g.moveTo(0, 192); g.lineTo(0, 64); g.arc(64, 64, 64, Math.PI, 0); g.lineTo(128, 192); g.fill();
    g.fillStyle = "#f0b90b"; g.beginPath(); g.arc(64, 64, 64, Math.PI, 0); g.fill();
    g.fillStyle = "#16181a"; g.textAlign = "center"; g.font = "700 58px Arial"; g.fillText(text[0], 64, 134);
    g.font = "600 26px Arial"; g.fillText("km", 64, 168);
    return done(g, 0.42, 0.63);
  }
  if (kind === "speed") {
    const g = canvas(256, 256);
    g.fillStyle = "#fff"; g.beginPath(); g.arc(128, 128, 120, 0, 6.3); g.fill();
    g.strokeStyle = "#c8202a"; g.lineWidth = 24; g.beginPath(); g.arc(128, 128, 110, 0, 6.3); g.stroke();
    g.fillStyle = "#111"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "700 110px Arial"; g.fillText(text[0], 128, 136);
    return done(g, 0.75, 0.75);
  }
  const g = canvas(256, 232);
  g.lineJoin = "round";
  g.fillStyle = "#fff"; g.strokeStyle = "#c8202a"; g.lineWidth = 22;
  g.beginPath(); g.moveTo(128, 18); g.lineTo(240, 214); g.lineTo(16, 214); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = g.fillStyle = "#111"; g.lineWidth = 14; g.lineCap = "butt";
  g.save();
  if (kind.endsWith("left")) { g.translate(256, 0); g.scale(-1, 1); }
  const head = (x: number, y: number, a: number) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, -20); g.lineTo(17, 8); g.lineTo(-17, 8); g.fill(); g.restore(); };
  g.beginPath();
  if (kind.startsWith("hairpin")) { g.moveTo(108, 196); g.lineTo(108, 124); g.arc(130, 124, 22, Math.PI, 0); g.lineTo(152, 158); g.stroke(); head(152, 166, Math.PI); }
  else if (kind.startsWith("bend")) { g.moveTo(112, 196); g.lineTo(112, 150); g.quadraticCurveTo(112, 124, 142, 118); g.stroke(); head(150, 116, 1.3); }
  else if (kind === "series_of_bends") { g.moveTo(128, 200); g.bezierCurveTo(90, 172, 168, 152, 128, 118); g.stroke(); head(122, 104, -0.4); }
  else { g.moveTo(58, 196); g.lineTo(198, 196); g.lineTo(198, 136); g.closePath(); g.fill(); g.font = "700 30px Arial"; g.textAlign = "center"; g.fillText(text[0] ?? "", 122, 134); }
  g.restore();
  return done(g, 0.9, 0.82);
}

/** Shop stock. Top half: four shelves of packets, jars and bottles. Bottom half: four tea-stall and kitchen walls. No brands. */
export const goodsPicture = once((): T.CanvasTexture => {
  const g = canvas(1024, 1024), r = random(91), colours = ["#c8322b", "#e0a21f", "#2c66ad", "#2f8a4e", "#e9e4d6", "#8b3a86", "#d9641e", "#f0d24a", "#1f8a94", "#5b3a26"];
  const pick = () => colours[Math.floor(r() * colours.length)];
  g.fillStyle = "#1d1812"; g.fillRect(0, 0, 1024, 1024);
  for (let bay = 0; bay < 4; bay++) {
    const x0 = bay * 256;
    for (let row = 0; row < 6; row++) {
      const base = 78 + row * 84;
      for (let x = x0 + 4; x < x0 + 246;) {
        const kind = r(), c = pick(), run = 2 + Math.floor(r() * 4), w = 14 + r() * 16, h = 34 + r() * 32;
        for (let i = 0; i < run && x < x0 + 248 - w; i++, x += w + 1) {
          g.fillStyle = c;
          if (kind < 0.55) { g.fillRect(x, base - h, w, h); g.fillStyle = "rgba(255,255,255,.55)"; g.fillRect(x + 2, base - h * 0.62, w - 4, h * 0.24); }
          else if (kind < 0.8) { g.fillRect(x + w * 0.1, base - h * 0.75, w * 0.8, h * 0.75); g.fillRect(x + w * 0.34, base - h, w * 0.32, h * 0.3); g.fillStyle = "#eee"; g.fillRect(x + w * 0.1, base - h * 0.45, w * 0.8, h * 0.2); }
          else { g.beginPath(); g.ellipse(x + w / 2, base - h * 0.32, w / 2, h * 0.32, 0, 0, 6.3); g.fill(); g.fillStyle = "#d8d8d2"; g.fillRect(x + w * 0.2, base - h * 0.74, w * 0.6, h * 0.14); }
        }
        x += 3;
      }
      g.fillStyle = "#6f5236"; g.fillRect(x0, base, 256, 6);
      const shade = g.createLinearGradient(0, base - 76, 0, base - 20);
      shade.addColorStop(0, "rgba(0,0,0,.6)"); shade.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = shade; g.fillRect(x0, base - 76, 256, 56);
    }
    g.fillStyle = ["#7f9d94", "#b39a6b", "#8797a5", "#a08672"][bay]; g.fillRect(x0, 512, 256, 512);
    g.fillStyle = "rgba(20,14,8,.45)"; g.fillRect(x0, 512, 256, 512);
    g.fillStyle = "#5a422c"; g.fillRect(x0 + 14, 660, 228, 7); g.fillRect(x0 + 14, 740, 228, 7);
    for (const y of [660, 740]) for (let i = 0; i < 9; i++) { g.fillStyle = r() < 0.6 ? "#c9ccce" : pick(); const h = 18 + r() * 30; g.fillRect(x0 + 20 + i * 24, y - h, 18, h); }
    g.fillStyle = "#4a3626"; g.fillRect(x0 + 24, 880, 208, 12); g.fillRect(x0 + 34, 892, 8, 90); g.fillRect(x0 + 212, 892, 8, 90);
    g.fillStyle = "#b8bcbe"; g.beginPath(); g.ellipse(x0 + 80, 866, 26, 16, 0, 0, 6.3); g.ellipse(x0 + 160, 860, 20, 22, 0, 0, 6.3); g.fill();
  }
  const t = new T.CanvasTexture(g.canvas);
  t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  return t;
});

export function boardPicture(name: string): T.CanvasTexture {
  const g = canvas(768, 136), dark = name.length % 2 === 0;
  g.fillStyle = dark ? "#a3201f" : "#f1eee4"; g.fillRect(0, 0, 768, 136);
  g.strokeStyle = dark ? "#f3e3b0" : "#24507f"; g.lineWidth = 6; g.strokeRect(9, 9, 750, 118);
  g.fillStyle = dark ? "#fff7e0" : "#1d3f68"; g.textAlign = "center"; g.textBaseline = "middle";
  let size = 82;
  do { g.font = `700 ${size}px "Noto Sans Devanagari","Kohinoor Devanagari",Arial,sans-serif`; size -= 3; } while (g.measureText(name).width > 700);
  g.fillText(name, 384, 72);
  const t = new T.CanvasTexture(g.canvas);
  t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** A painted menu or stall board. */
export function menuPicture(lines: string[], w: number, h: number, back: string, ink: string): T.CanvasTexture {
  const g = canvas(w, h), r = random(w + h);
  g.fillStyle = back; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(255,255,255,${r() * 0.05})`; g.fillRect(r() * w, r() * h, 1 + r() * 24, 2); }
  g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "middle";
  const row = h / (lines.length + (lines.length > 1 ? 0.5 : 0));
  lines.forEach((t, i) => {
    let size = Math.min(row * 0.68, 110);
    do { g.font = `700 ${size}px "Chalkboard SE","Segoe Print","Comic Sans MS",sans-serif`; size -= 2; } while (g.measureText(t).width > w * 0.9);
    g.fillText(t, w / 2, row * (i + (lines.length > 1 ? 0.75 : 0.52)));
  });
  const t = new T.CanvasTexture(g.canvas);
  t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** Rows of the facade picture. */
export const FACADE = { BRICK: 0, PLASTER: 1, STONE: 2, PLANK: 3, TIMBER: 4, GALLERY: 5, ARCH: 6, HALF: 7, ROWS: 8 };

/** House walls, one bay and one storey per square. Rows: brick, plaster, stone, planks, timber and stone layers. Columns: window, wide window, door, blank. */
export const facadePicture = once((): T.CanvasTexture => {
  const S = 256, g = canvas(S * 4, S * FACADE.ROWS), glow = canvas(S * 2, (S * FACADE.ROWS) / 2), r = random(123);
  glow.fillStyle = "#000"; glow.fillRect(0, 0, S * 4, S * FACADE.ROWS); glow.scale(0.5, 0.5);
  const frames = ["#c98a3c", "#6b3f22", "#c4622d", "#3d6e93", "#5a3a24"];
  for (let row = 0; row < FACADE.ROWS; row++) for (let col = 0; col < 4; col++) {
    const x = col * S, y = row * S, box = (a: number, b: number, w: number, h: number, c: string) => { g.fillStyle = c; g.fillRect(x + a, y + b, w, h); };
    /** A piece of glass with a room behind it, how bright from 0 to 1. */
    const lit = (a: number, b: number, w: number, h: number, v: number) => { glow.fillStyle = `rgb(${v * 255},${v * 255},${v * 255})`; glow.fillRect(x + a, y + b, w, h); };
    g.save(); g.beginPath(); g.rect(x, y, S, S); g.clip();
    if (row === 0) {
      box(0, 0, S, S, "#a59686");
      for (let j = 0; j < 32; j++) for (let i = -1; i < 11; i++) box(i * 25 + (j % 2) * 12, j * 8, 23.5, 6.8, `hsl(${10 + r() * 10},${38 + r() * 14}%,${34 + r() * 13}%)`);
    } else if (row === 1 || row === 6) {
      box(0, 0, S, S, "#ece8df");
      for (let i = 0; i < 260; i++) box(r() * S, r() * S, 2 + r() * 3, 10 + r() * 46, `rgba(90,82,70,${r() * 0.05})`);
      box(0, S - 26, S, 26, "rgba(90,80,68,.16)");
    } else if (row === 2) {
      box(0, 0, S, S, "#6f6c67");
      for (let j = 0; j < 14; j++) for (let i = -r() * 40; i < S;) { const w = 22 + r() * 40; box(i, j * 18.3, w - 2.5, 16.2, `hsl(${28 + r() * 20},${3 + r() * 7}%,${44 + r() * 24}%)`); i += w; }
    } else if (row === 3) {
      for (let i = 0; i < 13; i++) { const v = 205 + r() * 45; box(i * 20, 0, 19, S, `rgb(${v},${v - 6},${v - 14})`); box(i * 20 + 18, 0, 2, S, "#6d6459"); }
      for (let i = 0; i < 90; i++) box(r() * S, r() * S, 1.5, 20 + r() * 60, "rgba(70,55,40,.13)");
    } else if (row === 5) {                                                    // carved boards under a beam, as on the upper floor of an old house
      for (let i = 0; i < 9; i++) { box(i * 29, 0, 28, S, `hsl(${16 + r() * 9},${34 + r() * 14}%,${27 + r() * 11}%)`); box(i * 29 + 27, 0, 3, S, "#22130b"); }
      for (let i = 0; i < 80; i++) box(r() * S, r() * S, 1.5, 20 + r() * 70, "rgba(20,10,5,.16)");
      box(0, 0, S, 26, "#4a2d1b"); box(0, 26, S, 5, "#1f120a"); box(0, S - 20, S, 20, "#4a2d1b"); box(0, S - 88, S, 9, "#5d3a22");
    } else if (row === 7) {                                                    // cream panels between dark timbers, as in a British hill station
      box(0, 0, S, S, "#efe8d6");
      for (let i = 0; i < 160; i++) box(r() * S, r() * S, 2 + r() * 3, 8 + r() * 30, `rgba(90,82,70,${r() * 0.06})`);
      for (const a of [0, 60, 122, 184, 246]) box(a, 0, 11, S, "#33261d");
      for (const b of [0, 52, 186, 244]) box(0, b, S, 13, "#33261d");
      g.strokeStyle = "#33261d"; g.lineWidth = 10; g.beginPath();
      for (const [a, b] of [[11, 71], [195, 133]]) { g.moveTo(x + a, y + 244); g.lineTo(x + b, y + 192); }
      if (col === 3) for (const [a, b] of [[11, 71], [71, 11], [195, 133], [133, 195]]) { g.moveTo(x + a, y + 186); g.lineTo(x + b, y + 62); }
      g.stroke();
    } else {
      for (let j = 0; j < 6; j++) {
        for (let i = -r() * 30; i < S;) { const w = 20 + r() * 34; box(i, j * 43, w - 2, 14, `hsl(${32 + r() * 12},8%,${52 + r() * 20}%)`); box(i + 6, j * 43 + 15, w - 2, 13, `hsl(${32 + r() * 12},8%,${50 + r() * 20}%)`); i += w; }
        box(0, j * 43 + 29, S, 14, `hsl(26,${30 + r() * 10}%,${32 + r() * 9}%)`); box(0, j * 43 + 29, S, 2, "#2a1b10");
      }
    }
    const frame = frames[row === 1 || row === 6 ? Math.floor(r() * 5) : row === 2 ? 2 : row === 4 ? 4 : row === 7 ? 1 : Math.floor(r() * 3)];
    const pane = (a: number, b: number, w: number, h: number, cols: number) => {
      box(a - 9, b - 9, w + 18, h + 18, "rgba(0,0,0,.25)"); box(a - 7, b - 7, w + 14, h + 14, frame);
      for (let i = 0; i < cols; i++) {
        const k = w / cols, u = a + i * k + 3, glass = g.createLinearGradient(x + u, y + b, x + u + k, y + b + h);
        glass.addColorStop(0, "#5c7686"); glass.addColorStop(0.45, "#1f2b33"); glass.addColorStop(1, "#33434c");
        g.fillStyle = glass; g.fillRect(x + u, y + b, k - 6, h);
        lit(u, b, k - 6, h, 0.8); lit(u, b, k - 6, h * 0.3, 1);
        if (r() < 0.45) { const w_ = (k - 6) * (0.3 + r() * 0.5); box(u, b, w_, h, `hsla(${r() * 360},30%,62%,.55)`); lit(u, b, w_, h, 0.42); }           // curtain
        box(u, b + h * 0.3, k - 6, 5, frame); lit(u, b + h * 0.3, k - 6, 5, 0);
      }
      box(a - 14, b + h + 7, w + 28, 8, "#b8b1a4");
    };
    /** An opening with a round top. */
    const arch = (a: number, b: number, w: number, h: number, c: string) => { g.fillStyle = c; g.beginPath(); g.moveTo(x + a, y + b + h); g.lineTo(x + a, y + b + w / 2); g.arc(x + a + w / 2, y + b + w / 2, w / 2, Math.PI, 0); g.lineTo(x + a + w, y + b + h); g.fill(); };
    if (row === 5) for (const a of [[92], [22, 92, 162], [36, 148], []][col]) {
      arch(a - 8, 42, 88, 126, "#7a4a2a"); arch(a, 50, 72, 118, "#120c09");
      lit(a + 8, 74, 56, 94, 0.5);
      if (r() < 0.3) arch(a + 8, 74, 56, 94, "#a9803f");                                                        // hay put up for the winter
      for (let i = 0; i < 7; i++) box(a - 6 + i * 13, S - 80, 7, 60, "#8a5a34");
    } else if (row === 6) for (const [a, w, b] of [[[78, 100, 0]], [[20, 96, 0], [140, 96, 0]], [[26, 96, 1], [156, 74, 0]], []][col]) {
      const down = b ? 206 : 134;
      arch(a - 12, 50 - 12, w + 24, down + 12, "#cfc4b0"); arch(a, 50, w, down, frame); arch(a + 7, 57, w - 14, down - (b ? 7 : 14), b ? "#5a3a24" : "#25323a");
      if (!b) lit(a + 7, 50 + w / 2 - 14, w - 14, down - w / 2, 0.8);
      lit(a + w / 2 - 3, 50, 6, down, 0); if (!b) lit(a, 50 + w / 2, w, 6, 0);
      box(a + w / 2 - 3, 50, 6, down, frame); if (!b) { box(a, 50 + w / 2, w, 6, frame); box(a - 14, 50 + down, w + 28, 9, "#b8b1a4"); }
    } else {
      if (col === 0) pane(72, 74, 112, 104, 2);
      if (col === 1) pane(30, 62, 196, 118, 4);
      if (col === 2) {
        box(40, 46, 84, 210, frame); box(47, 53, 70, 203, row === 4 ? "#3b2617" : "#7a4d2b"); box(52, 60, 60, 74, "#27343c"); box(80, 60, 4, 74, frame); lit(52, 60, 60, 74, 0.7); lit(80, 60, 4, 74, 0); box(104, 158, 7, 7, "#d8c27a");
        pane(150, 74, 78, 104, 2);
      }
    }
    box(0, 0, S, 5, "rgba(0,0,0,.22)");
    g.restore();
  }
  const t = new T.CanvasTexture(g.canvas);
  t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  const light = new T.CanvasTexture(glow.canvas); light.anisotropy = 4; light.userData.shared = true; t.userData.glass = light;
  return t;
});

export const tinPicture = once((): T.CanvasTexture => {
  const g = canvas(256, 256), r = random(9);
  for (let x = 0; x < 256; x += 16) { const s = g.createLinearGradient(x, 0, x + 16, 0); s.addColorStop(0, "#9b9b9b"); s.addColorStop(0.35, "#ffffff"); s.addColorStop(1, "#8b8b8b"); g.fillStyle = s; g.fillRect(x, 0, 16, 256); }
  for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(96,58,30,${r() * 0.16})`; g.fillRect(r() * 256, r() * 256, 3 + r() * 12, 10 + r() * 60); }
  g.fillStyle = "rgba(0,0,0,.3)"; g.fillRect(0, 0, 256, 3);
  return wrapped(g);
});

/** Big, uneven roofing slates, as on the old houses. */
export const slatePicture = once((): T.CanvasTexture => {
  const g = canvas(512, 512), r = random(19);
  g.fillStyle = "#35322e"; g.fillRect(0, 0, 512, 512);
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
    const x = i * 64 + (j % 2) * 32 + (r() - 0.5) * 10, y = j * 64 + (r() - 0.5) * 8;
    for (const o of [0, -512]) { g.fillStyle = `hsl(${30 + r() * 25},${5 + r() * 9}%,${34 + r() * 24}%)`; g.fillRect(x + o, y, 60, 66 + r() * 6); }
    g.fillStyle = "rgba(0,0,0,.4)"; g.fillRect(x, y + 60, 62, 5);
  }
  return wrapped(g);
});

/** Rows of red Mangalore tiles, weathered darker in places. */
export const tilePicture = once((): T.CanvasTexture => {
  const g = canvas(512, 512), r = random(27);
  for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
    const x = i * 32, y = j * 32, s = g.createLinearGradient(x, 0, x + 32, 0), hue = 14 + r() * 9, l = 34 + r() * 12;
    s.addColorStop(0, `hsl(${hue},48%,${l * 0.6}%)`); s.addColorStop(0.35, `hsl(${hue},52%,${l * 1.15}%)`); s.addColorStop(1, `hsl(${hue},48%,${l * 0.75}%)`);
    g.fillStyle = s; g.fillRect(x, y, 32, 32); g.fillStyle = "rgba(30,8,4,.5)"; g.fillRect(x, y + 27, 32, 5);
  }
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(28,22,16,${r() * 0.16})`; g.fillRect(r() * 512, r() * 512, 20 + r() * 60, 30 + r() * 80); }
  return wrapped(g);
});

/** Balcony rails: turned wood, steel bars, wooden panels. */
export const railPicture = once((): T.CanvasTexture => {
  const g = canvas(256, 384);
  g.clearRect(0, 0, 256, 384); g.fillStyle = "#fff";
  g.fillRect(0, 0, 256, 16); g.fillRect(0, 108, 256, 12);
  for (let x = 4; x < 256; x += 32) g.fillRect(x, 0, 15, 128);
  g.fillStyle = "#c9ced1"; for (const y of [130, 160, 190, 220, 246]) g.fillRect(0, y, 256, 9);
  for (let x = 0; x < 256; x += 128) g.fillRect(x, 128, 12, 128);
  g.fillStyle = "#fff"; g.fillRect(0, 258, 256, 14); g.fillRect(0, 370, 256, 14);
  for (let x = 0; x < 256; x += 64) { g.fillRect(x, 256, 12, 128); g.beginPath(); g.moveTo(x + 12, 284); g.lineTo(x + 24, 272); g.lineTo(x + 64, 358); g.lineTo(x + 52, 370); g.fill(); g.beginPath(); g.moveTo(x + 52, 272); g.lineTo(x + 64, 284); g.lineTo(x + 24, 370); g.lineTo(x + 12, 358); g.fill(); }
  return wrapped(g);
});

function wrapped(g: CanvasRenderingContext2D): T.CanvasTexture {
  const t = new T.CanvasTexture(g.canvas);
  t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8;
  return t;
}
