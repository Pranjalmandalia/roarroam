import { touching, words } from "../input/touch";
import type { Bike } from "../bike/physics";
import { at, clamp, type BazaarFile, type Box, type Features, type Sign, type GroundFile, type StreetsFile, type TownFile } from "../data";
import { url } from "../files";
import type { Route } from "../world/route";
import type { Stop } from "../world/stops";
import type { View } from "../world/views";
import type { Streets } from "../world/streets";
import { Legend, SECTIONS, sectionOf, type Section } from "./legend";
import { metres, minutes, type Nav, type Node, type Tree } from "./nav";

const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const KINDS: Record<string, string> = { guest_house: "Guest house", fast_food: "Fast food", place_of_worship: "Temple or shrine", yes: "Shop", clothes: "Clothes shop", hostel: "Hostel", hotel: "Hotel", cafe: "Café", restaurant: "Restaurant" };
const label = (what?: string) => (what ? KINDS[what] ?? what[0].toUpperCase() + what.slice(1).replace(/_/g, " ") : "Building");

export interface Poi { name: string; what: string; e: number; n: number; h?: number; section: Section; node?: number }
type Leave = "" | "ride" | "auto" | "start";
interface Pick { name: string; what: string; e: number; n: number; h?: number; node: number }

/** The full map: drag, zoom, rest the cursor for details, click to choose where to go. */
export class Atlas {
  private readonly box = $<HTMLDialogElement>("atlas");
  private readonly canvas = $<HTMLCanvasElement>("atlas-map");
  private readonly note = $("atlas-note");
  private readonly find = $<HTMLInputElement>("atlas-find");
  private readonly found = $("atlas-found");
  private readonly pictures: { image: HTMLImageElement; box: Box }[] = [];
  readonly pois: Poi[] = [];
  readonly legend: Legend;
  /** The markers on screen, as last drawn. */
  private shown: Poi[] = [];
  private readonly lines: { way: Route; box: [number, number, number, number]; path: Path2D }[];
  private readonly water: { path: Path2D; width: number }[];
  private view = { e: 0, n: 0, z: 0.06 };
  private tree?: Tree;
  private chosen?: Pick;
  private preview: Node[] = [];
  private timer = 0;
  private waiting = false;

  constructor(private readonly route: Route, private readonly streets: Streets, private readonly nav: Nav, private readonly bike: Bike, private readonly town: TownFile, bazaar: BazaarFile,
    private readonly features: Features, lanes: StreetsFile, ground: GroundFile, stops: Stop[], jokes: Sign[], views: View[], private readonly closed: (go: Leave, at: { name: string; way: Route; s: number }) => void) {
    for (const [file, box] of [["ground-far.jpg", ground.far], ["ground-near.jpg", ground.near]] as const) {
      const image = new Image();
      image.onload = () => this.ask(); image.src = url(at(file)); this.pictures.push({ image, box });
    }
    for (const way of streets.ways) for (const p of way.sights) { const q = way.at(p.at_m); this.pois.push({ name: p.name, what: p.name.includes("Pass") ? "Mountain pass" : p.name.includes("portal") ? "Tunnel entrance" : "Place on the road", e: q.e, n: q.n, h: p.height_m, section: "sight" }); }
    for (const s of stops) this.pois.push({ name: s.name, what: `Stop here for ${s.dish.name}. ${s.real ? "Real place on OpenStreetMap, menu made up" : "Stall made up for the game"}`, e: s.e, n: s.n, h: s.h, section: "food" });
    for (const j of jokes) { const q = streets.ways[j.street === undefined ? 0 : j.street + 1].at(j.at_m); this.pois.push({ name: "Joke board", what: (j.lines ?? []).join(" ").replaceAll("~", " "), e: q.e, n: q.n, h: q.h, section: "joke" }); }
    for (const v of views) this.pois.push({ name: v.name, what: `Auto ride looks this way as it goes by. ${v.named ? "Name from OpenStreetMap" : "Found from the shape of the land"}`, e: v.e, n: v.n, h: v.h, section: "view" });
    for (const t of town.marks) this.pois.push({ name: t.name, what: "Temple", e: t.e, n: t.n, h: t.h, section: "sight" });
    for (const p of town.spots) if (!town.marks.some((t) => t.name === p.name)) { const q = streets.ways[p.street + 1].at(p.at_m); this.pois.push({ name: p.name, what: `Part of ${streets.region.town}`, e: q.e, n: q.n, h: q.h, section: "sight" }); }
    for (const h of town.houses) if (h.name) this.pois.push({ name: h.name, what: label(h.what), e: h.e, n: h.n, h: h.floor, section: sectionOf(h.what) });
    for (const s of bazaar.shops) if (s.name) this.pois.push({ name: s.name, what: label(s.what), e: s.e, n: s.n, h: s.h, section: sectionOf(s.what) });
    this.lines = streets.ways.map((way) => {
      const path = new Path2D(), b: [number, number, number, number] = [1e9, 1e9, -1e9, -1e9];
      way.file.points.forEach(([e, n], i) => { if (i) path.lineTo(e, n); else path.moveTo(e, n); b[0] = Math.min(b[0], e); b[1] = Math.min(b[1], n); b[2] = Math.max(b[2], e); b[3] = Math.max(b[3], n); });
      return { way, box: b, path };
    });
    this.water = [...features.rivers, ...lanes.rivers].map((r) => {
      const path = new Path2D();
      let pen = false;
      for (const [e, n, h] of r.points) { if (h === null) { pen = false; continue; } if (pen) path.lineTo(e, n); else path.moveTo(e, n); pen = true; }
      return { path, width: r.width };
    });

    this.legend = new Legend($("atlas-legend"), this.pois, (p) => metres(this.reach(p)), (p) => this.reach(p), (p) => this.visit(p), () => this.ask());

    this.box.addEventListener("keydown", (e) => {
      e.stopPropagation();                                              // keys here must not ride the bike
      if (e.target === this.find) { if (e.key === "Enter") this.found.querySelector("button")?.click(); return; }
      const d = 90 / this.view.z;
      if (e.code === "KeyN") this.box.close();
      else if (e.key === "+" || e.key === "=") this.zoom(1.5); else if (e.key === "-") this.zoom(1 / 1.5);
      else if (e.key === "ArrowUp") this.view.n += d; else if (e.key === "ArrowDown") this.view.n -= d;
      else if (e.key === "ArrowLeft") this.view.e -= d; else if (e.key === "ArrowRight") this.view.e += d;
      else return;
      e.preventDefault(); this.ask();
    });
    let result: Leave = "";
    this.box.addEventListener("close", () => { clearTimeout(this.timer); const r = result, q = this.nav.nodes[this.chosen?.node ?? 0]; result = ""; this.closed(r, { name: this.chosen?.name ?? "", way: q.way, s: q.s }); });
    const leave = (r: "ride" | "auto") => { if (!this.chosen) return; this.nav.start(this.chosen.name, this.chosen.node, this.bike); result = r; this.box.close(); };
    $("atlas-start").onclick = () => { if (this.chosen) { result = "start"; this.box.close(); } };
    $("atlas-go").onclick = () => leave("ride"); $("atlas-auto").onclick = () => leave("auto");
    $("atlas-stop").onclick = () => { this.nav.stop(); this.chosen = undefined; this.preview = []; this.panel(); this.ask(); };
    $("atlas-close").onclick = () => this.box.close();
    $("atlas-in").onclick = () => this.zoom(1.6); $("atlas-out").onclick = () => this.zoom(1 / 1.6);
    $("atlas-me").onclick = () => { this.view = { e: this.bike.e, n: this.bike.n, z: 0.7 }; this.ask(); };
    $("atlas-all").onclick = () => this.whole();
    this.find.oninput = () => this.search();
    this.pointers();
    addEventListener("resize", () => { if (this.open) this.ask(); });
  }

  get open() { return this.box.open; }
  private get street() { return `Street in ${this.streets.region.town}`; }

  show() {
    if (this.open) return;
    this.tree = this.nav.spread(this.nav.node(this.bike.way, this.bike.s));
    this.find.value = ""; this.found.replaceChildren();
    const goal = this.nav.goal;
    this.chosen = undefined; this.preview = [];
    this.box.showModal(); this.canvas.focus();
    if (goal) { const q = this.nav.nodes[goal.node]; this.choose({ name: goal.name, what: "Your destination", e: q.e, n: q.n, h: q.h, node: goal.node }); } else this.panel();
    this.view = { e: this.bike.e, n: this.bike.n, z: this.bike.way.long ? 0.16 : 0.5 };
    this.legend.draw();
    this.ask();
  }

  /** The road point beside a place, found once. */
  private node(p: Poi) { return p.node ??= this.nav.nearest(p.e, p.n).node; }
  private reach(p: Poi) { return this.tree?.cost[this.node(p)] ?? Infinity; }
  private visit(p: Poi) { this.choose({ ...p, node: this.node(p) }); this.view = { e: p.e, n: p.n, z: Math.max(this.view.z, 0.5) }; this.ask(); }

  /** Fit every long road. */
  private whole() {
    const all = this.lines.filter((l) => l.way.long).map((l) => l.box), b = [0, 1, 2, 3].map((k) => all.map((o) => o[k]).reduce((x, y) => (k < 2 ? Math.min(x, y) : Math.max(x, y)))), w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    this.view = { e: (b[0] + b[2]) / 2, n: (b[1] + b[3]) / 2, z: Math.min(w / (b[2] - b[0]), h / (b[3] - b[1])) * 0.88 };
    this.ask();
  }

  private zoom(by: number, x = this.canvas.clientWidth / 2, y = this.canvas.clientHeight / 2) {
    const a = this.spot(x, y);
    this.view.z = clamp(this.view.z * by, 0.02, 9);
    const b = this.spot(x, y);
    this.view.e += a.e - b.e; this.view.n += a.n - b.n;
    this.hush(); this.ask();
  }

  private spot(x: number, y: number) { const v = this.view; return { e: v.e + (x - this.canvas.clientWidth / 2) / v.z, n: v.n - (y - this.canvas.clientHeight / 2) / v.z }; }
  private hush() { clearTimeout(this.timer); this.note.hidden = true; }

  private pointers() {
    const c = this.canvas, held = new Map<number, { x: number; y: number }>();
    let moved = 0;
    c.addEventListener("pointerdown", (e) => { c.setPointerCapture(e.pointerId); if (!held.size) moved = 0; held.set(e.pointerId, { x: e.offsetX, y: e.offsetY }); this.hush(); });
    c.addEventListener("pointermove", (e) => {
      const p = held.get(e.pointerId);
      if (!p) {
        this.hush();
        const x = e.offsetX, y = e.offsetY;
        this.timer = window.setTimeout(() => this.tell(x, y), 450);
        return;
      }
      const dx = e.offsetX - p.x, dy = e.offsetY - p.y;
      if (held.size === 2) {
        const o = [...held].find(([k]) => k !== e.pointerId)![1], a = Math.hypot(p.x - o.x, p.y - o.y), b = Math.hypot(e.offsetX - o.x, e.offsetY - o.y);
        if (a > 8 && b > 8) this.zoom(b / a, o.x, o.y);
        moved += 9;
      } else { moved += Math.hypot(dx, dy); if (moved > 5) { this.view.e -= dx / this.view.z; this.view.n += dy / this.view.z; this.ask(); } }
      p.x = e.offsetX; p.y = e.offsetY;
    });
    const up = (e: PointerEvent) => {
      if (!held.delete(e.pointerId) || held.size || moved > 5 || e.type === "pointercancel") return;
      const at = this.pick(e.offsetX, e.offsetY, true);
      if (at) { this.choose(at); this.ask(); }
    };
    c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up);
    c.addEventListener("pointerleave", () => this.hush());
    c.addEventListener("wheel", (e) => { e.preventDefault(); this.zoom(Math.exp(-clamp(e.deltaY, -120, 120) * (e.ctrlKey ? 0.012 : 0.0028)), e.offsetX, e.offsetY); }, { passive: false });
  }

  /** What lies under the cursor. A click may also land on open ground; it then takes the nearest road. */
  private pick(x: number, y: number, click = false): Pick | undefined {
    const at = this.spot(x, y), z = this.view.z, road = this.nav.nearest(at.e, at.n), q = this.nav.nodes[road.node];
    let best: Poi | undefined, d = (touching() ? 24 : 14) / z;
    for (const p of this.shown) { const r = Math.hypot(p.e - at.e, p.n - at.n); if (r < d) { d = r; best = p; } }
    if (best) return { ...best, node: this.node(best) };
    if (z > 0.3) for (const h of this.town.houses) {
      const s = Math.sin(h.yaw), c = Math.cos(h.yaw), a = at.e - h.e, b = at.n - h.n;
      if (Math.abs(a * c - b * s) < h.width / 2 && Math.abs(a * s + b * c) < h.depth / 2)
        return { name: h.name ?? "Building", what: h.name ? label(h.what) : h.generated ? "Filled in for the game, not on the map" : "On OpenStreetMap, no name given", e: h.e, n: h.n, h: h.floor, node: this.nav.nearest(h.e, h.n).node };
    }
    if (click || road.far < 12 / z) {
      const on = this.streets.name(q.way, q.s), what = q.way === this.route ? `${(q.s / 1000).toFixed(1)} km from ${this.route.file.places[0].name}` : q.way.file.through ? `${((q.way.length - q.s) / 1000).toFixed(1)} km from ${this.route.file.places[0].name}` : q.way.long ? `${(q.s / 1000).toFixed(1)} km from where it leaves the old road` : this.street;
      return { name: on, what: road.far < 12 / z ? what : words(`${what}, the nearest road to where you clicked`), e: q.e, n: q.n, h: q.h, node: road.node };
    }
    return undefined;
  }

  private facts(p: Pick) {
    const far = this.tree?.cost[p.node] ?? Infinity;
    return [p.what, p.h ? `${Math.round(p.h).toLocaleString("en-IN")} m high` : "", far < Infinity ? `${metres(far)} by road, about ${minutes(far, this.bike.mode.usual)}` : "No road there from here"].filter(Boolean);
  }

  private tell(x: number, y: number) {
    const p = this.pick(x, y);
    if (!p) return;
    const name = document.createElement("b");
    name.textContent = p.name;
    this.note.replaceChildren(name, ...this.facts(p).map((t) => { const s = document.createElement("span"); s.textContent = t; return s; }));
    this.note.hidden = false;
    this.note.style.left = `${Math.min(x + 16, this.canvas.clientWidth - this.note.offsetWidth - 8)}px`;
    this.note.style.top = `${Math.min(y + 16, this.canvas.clientHeight - this.note.offsetHeight - 8)}px`;
  }

  private choose(p: Pick) { this.chosen = p; this.preview = this.tree ? this.nav.follow(this.tree, p.node) : []; this.hush(); this.panel(); }

  private panel() {
    const p = this.chosen;
    $("atlas-name").textContent = p ? p.name : "Where to?";
    $("atlas-facts").textContent = p ? this.facts(p).join(" · ") : words("Click a place or any road to ride there, or to start from there.");
    for (const id of ["atlas-go", "atlas-auto"]) $<HTMLButtonElement>(id).disabled = !p || !this.preview.length;
    $<HTMLButtonElement>("atlas-start").disabled = !p;
    $("atlas-stop").hidden = !this.nav.goal;
  }

  private search() {
    const t = this.find.value.trim().toLowerCase();
    const streets = this.streets.ways.filter((w) => !w.long && w.file.name).map((w) => { const q = w.at(w.length / 2); return { name: w.file.name, what: this.street, e: q.e, n: q.n, h: q.h, section: undefined }; });
    const seen = new Set<string>(), hits = t ? [...this.pois.filter((p) => p.section !== "joke"), ...streets].filter((p) => p.name.toLowerCase().includes(t) && !seen.has(p.name) && seen.add(p.name))
      .sort((a, b) => Number(b.name.toLowerCase().startsWith(t)) - Number(a.name.toLowerCase().startsWith(t))).slice(0, 7) : [];
    this.found.replaceChildren(...hits.map((p) => {
      const b = document.createElement("button");
      b.textContent = p.name;
      b.onclick = () => { this.choose({ ...p, node: this.nav.nearest(p.e, p.n).node }); this.view = { e: p.e, n: p.n, z: Math.max(this.view.z, p.section === "sight" ? 0.3 : 1.4) }; this.found.replaceChildren(); this.find.value = p.name; this.ask(); };
      return b;
    }));
    if (t && !hits.length) this.found.textContent = "No match on this map";
  }

  /** Draw once on the next frame, however many things changed. */
  private ask() { if (this.waiting) return; this.waiting = true; requestAnimationFrame(() => { this.waiting = false; if (this.open) this.draw(); }); }

  private draw() {
    const c = this.canvas, ratio = Math.min(2, devicePixelRatio), w = c.clientWidth, h = c.clientHeight, { e, n, z } = this.view;
    if (c.width !== Math.round(w * ratio) || c.height !== Math.round(h * ratio)) { c.width = Math.round(w * ratio); c.height = Math.round(h * ratio); }
    const g = c.getContext("2d")!, X = (a: number) => w / 2 + (a - e) * z, Y = (b: number) => h / 2 - (b - n) * z;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.fillStyle = "#223036"; g.fillRect(0, 0, w, h);
    for (const { image, box } of this.pictures) if (image.complete && image.naturalWidth) g.drawImage(image, X(box.west), Y(box.north), (box.east - box.west) * z, (box.north - box.south) * z);
    g.fillStyle = `rgba(20,30,34,${clamp(0.42 + z * 0.4, 0.42, 0.86)})`; g.fillRect(0, 0, w, h);

    const west = e - w / 2 / z, east = e + w / 2 / z, south = n - h / 2 / z, north = n + h / 2 / z;
    const inside = (b: [number, number, number, number]) => b[0] < east && b[2] > west && b[1] < north && b[3] > south;
    g.save();
    g.translate(w / 2, h / 2); g.scale(z, -z); g.translate(-e, -n);
    g.lineJoin = g.lineCap = "round";
    g.strokeStyle = "#5fa3c4";
    for (const r of this.water) { g.lineWidth = Math.max(r.width, 1.4 / z); g.stroke(r.path); }
    if (z > 0.22) {
      const block = (x: number, y: number, a: number, b: number, turn: number, fill: string) => {
        if (x < west - 30 || x > east + 30 || y < south - 30 || y > north + 30) return;
        const s = Math.sin(turn), k = Math.cos(turn);
        g.fillStyle = fill; g.beginPath();
        for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = (u * a) / 2, q = (v * b) / 2; g.lineTo(x + p * k - q * s, y + p * s + q * k); }
        g.fill();
      };
      for (const b of this.features.buildings) block(b[0], b[1], b[2], b[3], b[4], "#7d8a8c");
      for (const b of this.town.houses) block(b.e, b.n, b.width, b.depth, -b.yaw, b.generated ? "#56646a" : "#97a19d");
    }
    for (const [k, pad, main, street] of [[0, 2.4, "#10191d", "#10191d"], [1, 0, "#f0b45a", "#dfe5e2"]] as const) {
      void k;
      for (const l of this.lines.slice().reverse()) if (inside(l.box)) {
        const big = l.way.long;
        if (!big && z < 0.05) continue;
        g.strokeStyle = big ? main : street; g.lineWidth = Math.max(l.way.half(0) * 2, (big ? 3.4 : 1.5) / z) + pad / z; g.stroke(l.path);
      }
    }
    g.strokeStyle = "#10191d"; g.lineCap = "butt";                       // tunnels are dashed
    for (const l of this.lines) for (const t of l.way.file.tunnels ?? []) if (!t.shed) {
      g.beginPath();
      for (let s = t.from_m; s < t.to_m; s += 40) { const q = l.way.at(s); if (s === t.from_m) g.moveTo(q.e, q.n); else g.lineTo(q.e, q.n); }
      g.lineWidth = Math.max(4, 2.4 / z); g.setLineDash([6 / z, 6 / z]); g.stroke(); g.setLineDash([]);
    }
    g.lineCap = "round";
    const trail = this.preview.length ? this.preview : this.nav.goal ? this.nav.path : [];
    if (trail.length) { g.beginPath(); trail.forEach((p, i) => { if (i) g.lineTo(p.e, p.n); else g.moveTo(p.e, p.n); }); g.strokeStyle = "#2f8dff"; g.lineWidth = Math.max(4.5, 5 / z); g.stroke(); }
    g.restore();

    // Names, biggest first, never on top of each other.
    const used: [number, number, number, number][] = [];
    const write = (text: string, x: number, y: number, size: number, colour: string) => {
      g.font = `650 ${size}px system-ui, sans-serif`;
      const t = g.measureText(text).width, r: [number, number, number, number] = [x - 2, y - size, x + t + 2, y + 5];
      if (x > w || r[2] < 0 || y < 0 || r[1] > h || used.some((u) => u[0] < r[2] && u[2] > r[0] && u[1] < r[3] && u[3] > r[1])) return;
      used.push(r); g.lineWidth = 4; g.strokeStyle = "rgba(12,20,24,.85)"; g.lineJoin = "round"; g.strokeText(text, x, y); g.fillStyle = colour; g.fillText(text, x, y);
    };
    const dot = (p: { e: number; n: number }, r: number, colour: string) => { g.beginPath(); g.arc(X(p.e), Y(p.n), r, 0, 7); g.fillStyle = colour; g.fill(); g.lineWidth = 2; g.strokeStyle = "#10191d"; g.stroke(); };
    // Markers, one section after another. Where two would cover each other the first one stays.
    this.shown = [];
    const taken = new Set<string>(), room = 13;
    for (const s of SECTIONS) if (this.legend.shows(s.key) && z >= s.near) for (const p of this.pois) if (p.section === s.key && p.e > west && p.e < east && p.n > south && p.n < north) {
      const x = X(p.e), y = Y(p.n), cx = Math.round(x / room), cy = Math.round(y / room);
      let free = true;
      for (let a = -1; a <= 1 && free; a++) for (let b = -1; b <= 1; b++) if (taken.has(`${cx + a},${cy + b}`)) { free = false; break; }
      if (!free) continue;
      taken.add(`${cx},${cy}`); this.shown.push(p); used.push([x - 12, y - 12, x + 12, y + 12]);
      dot(p, 12, s.colour); g.font = "13px system-ui, sans-serif"; g.textAlign = "center"; g.fillText(s.icon, x, y + 4.5); g.textAlign = "left";
    }
    for (const p of this.shown) if (p.section === "sight") write(p.name, X(p.e) + 16, Y(p.n) + 5, 16, "#fff");
    if (z > 0.4) for (const l of this.lines) if (!l.way.long && l.way.file.name && inside(l.box) && l.way.length * z > 90) { const q = l.way.at(l.way.length / 2); write(l.way.file.name, X(q.e) + 6, Y(q.n) - 5, 13, "#ffe2ae"); }
    if (z > 1.1) for (const p of this.shown) if (p.section !== "sight" && p.section !== "joke") write(p.name, X(p.e) + 16, Y(p.n) + 4, 13, "#e9efec");
    if (this.chosen) {
      const x = X(this.chosen.e), y = Y(this.chosen.n);
      g.fillStyle = "#ff5a47"; g.strokeStyle = "#fff"; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y - 22, 11, Math.PI * 0.85, Math.PI * 0.15); g.lineTo(x, y); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y - 22, 4, 0, 7); g.fill();
    }
    g.save(); g.translate(X(this.bike.e), Y(this.bike.n)); g.rotate(this.bike.heading);
    g.fillStyle = "#2f8dff"; g.strokeStyle = "#fff"; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -14); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath(); g.stroke(); g.fill(); g.restore();
    // Scale bar
    const size = [50, 100, 200, 500, 1000, 2000, 5000].find((s) => s * z > 60) ?? 5000;
    g.fillStyle = "#fff"; g.fillRect(16, h - 22, size * z, 3); g.font = "600 13px system-ui, sans-serif"; g.fillText(size < 1000 ? `${size} m` : `${size / 1000} km`, 16, h - 28);
  }
}
