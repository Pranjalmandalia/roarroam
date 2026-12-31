import type { Dash } from "../bike/dash";
import type { Bike } from "../bike/physics";
import type { Route } from "../world/route";
import type { Streets } from "../world/streets";
import type { Poi } from "../nav/sheet";
import { SECTIONS, type Section } from "../nav/legend";
import { metres, minutes, type Nav } from "../nav/nav";
import { touching, words } from "../input/touch";

/** Metres across the small map. The last one shows the whole road. */
const SPANS = [450, 900, 2600, 8000, 0];

/** What the small map marks, and the widest view, in metres, that still shows it. The last drawn lies on top. */
const MARKS: Partial<Record<Section, number>> = { joke: 900, view: 1e9, food: 1e9 };
const LOOKS = new Map(SECTIONS.map((s) => [s.key, s]));

/** Metres before a turn at which the arrow begins to point into it. */
const SOON = 250;

const low = (a: number[]) => a.reduce((x, y) => Math.min(x, y));
const $ = (id: string) => document.getElementById(id)!;

export class Hud {
  private readonly map = $("map") as HTMLCanvasElement;
  private line: { e: number; n: number; s: number }[] = [];
  private route!: Route;
  private streets!: Streets;
  private nav!: Nav;
  private dash?: Dash;
  private level = 1;
  private beat = 0;
  private readonly icons = new Map<Section, HTMLCanvasElement>();
  private marks: Poi[] = [];
  private shows: (s: Section) => boolean = () => true;

  /** Show another place. */
  enter(streets: Streets, nav: Nav) {
    const route = streets.main;
    this.streets = streets; this.route = route; this.nav = nav; this.line = []; this.bounds = undefined;
    for (let s = 0; s <= route.length; s += 12) { const q = route.at(s); this.line.push({ e: q.e, n: q.n, s }); }
  }

  /** Places to stop at, and whether the big map has their section switched on. */
  mark(all: Poi[], shows: (s: Section) => boolean) {
    const order = Object.keys(MARKS);
    this.marks = all.filter((p) => p.section in MARKS).sort((a, b) => order.indexOf(a.section) - order.indexOf(b.section)); this.shows = shows;
  }

  /** Show the instruments of the bike being ridden. */
  clocks(dash: Dash) { this.dash = dash; $("clocks").replaceChildren(dash.canvas); }

  tip(said: string) { const text = words(said), t = $("tip"); if (t.textContent !== text) t.textContent = text; }

  /** Step the small map from a close view out to the whole road. */
  zoom() { this.level = (this.level + 1) % SPANS.length; this.map.classList.toggle("big", !SPANS[this.level]); }

  /** With a destination: an arrow for where to go, and the words for it under the small map. */
  private guide(b: Bike) {
    const goal = this.nav.goal, box = $("guide");
    box.hidden = $("turn").hidden = !goal;
    if (!goal) return;
    const t = this.nav.turn, back = this.nav.backwards(b), right = !!t && t.angle > 0, sharp = t ? Math.abs(t.angle) : 0;
    box.textContent = back ? "↶" : !t || t.far > SOON ? "↑" : sharp > 2.4 ? (right ? "↷" : "↶") : sharp > 1 ? (right ? "→" : "←") : right ? "↗" : "↖";
    const text = back ? words("Turn around, press U") : t ? `${sharp > 1 ? "Turn" : "Keep"} ${right ? "right" : "left"} ${t.far < 18 ? "now" : `in ${metres(t.far)}`}${t.onto ? `, ${t.onto}` : ""}` : "";
    $("turn").textContent = text; box.setAttribute("aria-label", text || "Straight on");
    $("next").textContent = `${goal.name} in ${metres(this.nav.left + this.nav.beyond)}`; $("done").textContent = `about ${minutes(this.nav.left + this.nav.beyond, b.mode.usual)}`;
  }

  /** side: the indicator that is bright now, -1 for left. */
  update(b: Bike, side: number) {
    $("left").classList.toggle("lit", side < 0); $("right").classList.toggle("lit", side > 0);
    $("speed").textContent = String(this.dash?.speed ?? 0);
    $("altitude").textContent = `${Math.round(b.h).toLocaleString("en-IN")} m`;
    const way = b.way, places = way.file.places, q = way.at(b.s), on = Math.sin(b.heading) * q.te + Math.cos(b.heading) * q.tn >= 0;
    const next = on ? places.find((p) => p.at_m > b.s + 20) : places.slice().reverse().find((p) => p.at_m < b.s - 20);
    $("next").textContent = !way.long ? this.streets.name(way, b.s) : next ? `${next.name} in ${(Math.abs(next.at_m - b.s) / 1000).toFixed(1)} km` : this.streets.name(way, b.s);
    $("done").textContent = touching() ? "" : !way.long ? this.streets.region.town : `${(b.s / 1000).toFixed(1)} of ${(way.length / 1000).toFixed(1)} km`;
    if (way.dirt(b.s) > 0.5 && next) $("done").textContent = way.style(b.s).name;
    this.guide(b);
    if (this.beat % 3 === 1 && this.dash?.maps) this.dash.guide = this.nav.guide(b);
    if (this.beat++ % 3 === 0) this.draw(b);                // the small map costs more than the rest together, and 20 times a second is enough
  }

  private bounds?: [number, number, number, number];
  private draw(b: Bike) {
    const c = this.map, ratio = Math.min(2, devicePixelRatio), w = c.clientWidth, h = c.clientHeight;
    if (c.width !== w * ratio) { c.width = w * ratio; c.height = h * ratio; }
    const g = c.getContext("2d")!, span = SPANS[this.level], whole = !span;
    if (!this.bounds) { const all = this.streets.ways.filter((o) => o.long).flatMap((o) => o.file.points), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]); this.bounds = [low(xs), -low(xs.map((x) => -x)), low(ys), -low(ys.map((y) => -y))]; }
    const [x0, x1, y0, y1] = this.bounds, k = whole ? Math.min(w / (x1 - x0), h / (y1 - y0)) * 0.86 : w / span;
    const mid = whole ? { e: (x0 + x1) / 2, n: (y0 + y1) / 2 } : b, turn = whole ? 0 : b.heading, foot = whole ? h / 2 : h * 0.64;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);
    g.translate(w / 2, foot); g.rotate(-turn); g.scale(k, -k); g.translate(-mid.e, -mid.n);
    const reach = whole ? 1e9 : span * 1.2;
    const path = (from: number, to: number, color: string, wide: number) => {
      g.beginPath();
      let pen = false;
      for (const p of this.line) {
        if (p.s < from || p.s > to || Math.hypot(p.e - b.e, p.n - b.n) > reach) { pen = false; continue; }
        if (pen) g.lineTo(p.e, p.n); else g.moveTo(p.e, p.n);
        pen = true;
      }
      g.strokeStyle = color; g.lineWidth = wide / k; g.lineJoin = g.lineCap = "round"; g.stroke();
    };
    g.beginPath();
    for (const w of this.streets.ways) if (w !== this.route && (w.long || k > 0.025)) {
      const p = w.file.points;
      if (Math.min(Math.hypot(p[0][0] - b.e, p[0][1] - b.n), Math.hypot(p[p.length - 1][0] - b.e, p[p.length - 1][1] - b.n)) > reach + w.length) continue;
      for (let i = 0; i < p.length; i += 4) if (i) g.lineTo(p[i][0], p[i][1]); else g.moveTo(p[0][0], p[0][1]);
      g.lineTo(p[p.length - 1][0], p[p.length - 1][1]);
    }
    g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 2.5 / k; g.lineJoin = g.lineCap = "round"; g.stroke();
    path(0, this.route.length, "rgba(255,255,255,.55)", 4);
    if (this.nav.goal) {
      g.beginPath();
      const every = whole ? 8 : 2, p = this.nav.path;
      for (let i = 0; i < p.length; i += every) { if (Math.hypot(p[i].e - b.e, p[i].n - b.n) > reach) break; if (i) g.lineTo(p[i].e, p[i].n); else g.moveTo(p[i].e, p[i].n); }
      g.strokeStyle = "#3d97ff"; g.lineWidth = 5.5 / k; g.stroke();
    }
    for (const w of this.streets.ways) if (w.long) for (const p of w.sights) {
      const q = w.at(p.at_m);
      g.save(); g.translate(q.e, q.n); g.scale(1 / k, -1 / k); g.rotate(turn);
      g.fillStyle = "#fff"; g.beginPath(); g.arc(0, 0, 4, 0, 7); g.fill();
      g.font = "600 13px system-ui"; g.fillText(p.name, 8, 4); g.restore();
    }
    this.stops(g, b, mid, k, turn, w, h, foot, ratio);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.translate(w / 2 + (b.e - mid.e) * k * (whole ? 1 : 0), foot - (b.n - mid.n) * k * (whole ? 1 : 0)); g.rotate(whole ? b.heading : 0);
    g.fillStyle = "#fff"; g.beginPath(); g.moveTo(0, -11); g.lineTo(7, 7); g.lineTo(-7, 7); g.fill();
  }

  /** Markers of the places to stop at. The closest food stop waits at the edge when it is off the map. */
  private stops(g: CanvasRenderingContext2D, b: Bike, mid: { e: number; n: number }, k: number, turn: number, w: number, h: number, foot: number, ratio: number) {
    const cos = Math.cos(turn), sin = Math.sin(turn), across = w / k, small = across > 3000, edge = 13;
    const away = (p: Poi) => Math.hypot(p.e - b.e, p.n - b.n);
    let closest: Poi | undefined;
    for (const p of this.marks) if (p.section === "food" && (!closest || away(p) < away(closest))) closest = p;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    for (const p of this.marks) {
      if (across > MARKS[p.section]! || !this.shows(p.section)) continue;
      const e = (p.e - mid.e) * k, n = (p.n - mid.n) * k;
      let x = w / 2 + e * cos - n * sin, y = foot - e * sin - n * cos;
      if (x < edge || x > w - edge || y < edge || y > h - edge) {
        if (p !== closest) continue;
        const f = Math.min(...[[x - w / 2, w / 2 - edge], [y - foot, y > foot ? h - edge - foot : foot - edge]].map(([d, room]) => room / Math.max(Math.abs(d), 1e-6)));
        x = w / 2 + (x - w / 2) * f; y = foot + (y - foot) * f;
      }
      const look = LOOKS.get(p.section)!;
      if (!small) { g.drawImage(this.icon(p.section), x - 12, y - 12, 24, 24); continue; }
      g.fillStyle = look.colour; g.strokeStyle = "#fff"; g.lineWidth = 1.5;
      g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.fill(); g.stroke();
    }
  }

  /** A round marker, drawn once and kept. */
  private icon(section: Section) {
    let c = this.icons.get(section);
    if (c) return c;
    const look = LOOKS.get(section)!, g = (c = document.createElement("canvas")).getContext("2d")!;
    c.width = c.height = 48; g.scale(2, 2);
    g.fillStyle = look.colour; g.strokeStyle = "#fff"; g.lineWidth = 1.5; g.beginPath(); g.arc(12, 12, 10, 0, 7); g.fill(); g.stroke();
    g.textAlign = "center"; g.textBaseline = "middle"; g.font = "12px system-ui"; g.fillStyle = "#fff"; g.fillText(look.icon, 12, 13);
    this.icons.set(section, c);
    return c;
  }
}
