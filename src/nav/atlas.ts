import { touching, words } from "../input/touch";
import type { Bike } from "../bike/physics";
import { clamp, common, type India, type Index, type Section, type WorldFile } from "../data";
import { url } from "../files";
import type { Land } from "../game/lands";
import type { Journey, Way } from "./journey";
import { Legend, SECTIONS } from "./legend";
import { NEARBY, Search } from "./search";
import { metres, minutes, type Tree } from "./nav";
import { label, off, onto, Sheet, type Frame, type Poi } from "./sheet";

const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
type Leave = "" | "ride" | "auto" | "start";
/** A place chosen on the map; e and n on the grid of its own place, x and y on the map. */
export interface Pick { name: string; what: string; place: string; e: number; n: number; x: number; y: number; h?: number }
/** A way to what is chosen: how far, and the line on the map. */
interface Plan { way: Way; far: number; last: number; line: { x: number; y: number }[][] }
const LEAST = 0.0001, WIDE = 0.0015, OPEN = 30000, DETAIL = 0.035, SHEETS = 4;           // widest zoom, zoom below which only sections show, metres from a road within which a click still means it, zoom from which a place shows its streets, places kept in full

/** One map of every road in the game: drag, zoom, rest the cursor for details, click to choose where to go. */
export class Atlas {
  private readonly box = $<HTMLDialogElement>("atlas");
  private readonly canvas = $<HTMLCanvasElement>("atlas-map");
  private readonly note = $("atlas-note");
  private readonly find = $<HTMLInputElement>("atlas-find");
  private readonly found = $("atlas-found");
  private readonly pictures: { image: HTMLImageElement; at: WorldFile["pictures"][number] }[];
  /** The country round the roads, once it has arrived. */
  private india?: { land: Path2D; lines: Path2D; file: India };
  private coming?: Promise<void>;
  /** The sections as drawn on the widest view: the roads and the box with the name. */
  private pins: { section: Section; box: Frame }[] = [];
  /** Places shown with all their streets, the last used at the end. The rest show their main road. */
  private readonly sheets = new Map<string, Sheet>();
  private readonly loading = new Map<string, Promise<Sheet>>();
  private here!: Sheet;
  private pois: Poi[] = [];
  readonly legend: Legend;
  /** The markers on screen, as last drawn. */
  private shown: Poi[] = [];
  /** The middle of the view on the map, and pixels to a metre. */
  private view = { x: 0, y: 0, z: 0.06 };
  private tree?: Tree;
  private chosen?: Pick;
  private plans: Plan[] = [];
  private plan = 0;
  private timer = 0;
  private waiting = false;
  private readonly names: Search;
  /** Search only close to the bike. */
  private near = false;

  constructor(world: WorldFile, private readonly index: Index, private readonly journey: Journey, private readonly bike: Bike, private readonly closed: (go: Leave, at?: Pick) => void) {
    this.pictures = world.pictures.filter((p) => index.sections.some((s) => s.id === p.section)).map((at) => { const image = new Image(); image.onload = () => this.ask(); image.src = url(`routes/${at.file}`); return { image, at }; });
    this.legend = new Legend($("atlas-legend"), () => this.pois, (p) => metres(this.reach(p)), (p) => this.reach(p), (p) => this.visit(p), () => this.ask());

    this.box.addEventListener("keydown", (e) => {
      e.stopPropagation();                                              // keys here must not ride the bike
      if (e.target === this.find) { if (e.key === "Enter") this.found.querySelector("button")?.click(); return; }
      const d = 90 / this.view.z;
      if (e.code === "KeyN") this.box.close();
      else if (e.key === "+" || e.key === "=") this.zoom(1.5); else if (e.key === "-") this.zoom(1 / 1.5);
      else if (e.key === "ArrowUp") this.view.y += d; else if (e.key === "ArrowDown") this.view.y -= d;
      else if (e.key === "ArrowLeft") this.view.x -= d; else if (e.key === "ArrowRight") this.view.x += d;
      else return;
      e.preventDefault(); this.ask();
    });
    let result: Leave = "";
    this.box.addEventListener("close", () => { clearTimeout(this.timer); const r = result; result = ""; this.closed(r, this.chosen); });
    const leave = (r: "ride" | "auto") => { const p = this.chosen, plan = this.plans[this.plan]; if (!p || !plan) return; this.journey.start(p, plan.way, plan.last); result = r; this.box.close(); };
    $("atlas-start").onclick = () => { if (this.chosen) { result = "start"; this.box.close(); } };
    $("atlas-go").onclick = () => leave("ride"); $("atlas-auto").onclick = () => leave("auto");
    $("atlas-stop").onclick = () => { this.journey.stop(); this.here.nav.stop(); this.chosen = undefined; this.plans = []; this.panel(); this.ask(); };
    $("atlas-close").onclick = () => this.box.close();
    $("atlas-in").onclick = () => this.zoom(1.6); $("atlas-out").onclick = () => this.zoom(1 / 1.6);
    $("atlas-me").onclick = () => { this.view = { ...this.me, z: 0.7 }; this.ask(); };
    $("atlas-all").onclick = () => this.whole(this.section(this.here.site.id));
    $("atlas-india").onclick = () => void this.country().then(() => { if (this.india) this.fit(this.india.file.outline.flatMap((r) => r.flatMap((x, i) => (i % 2 ? [] : [{ x, y: r[i + 1] }])))); });
    this.names = new Search(world, index);
    this.find.oninput = () => { this.search(); void this.names.ready().then(() => { if (this.open && this.find.value) this.search(); }); };
    for (const b of $("atlas-where").querySelectorAll("button")) b.onclick = () => { this.near = b.dataset.set === "near"; this.search(); };
    this.pointers();
    addEventListener("resize", () => { if (this.open) this.ask(); });
  }

  get open() { return this.box.open; }
  private get me() { return onto(this.here.site, this.bike.e, this.bike.n); }

  /** The rider is in this place now. */
  enter(land: Land) {
    this.here = Sheet.of(this.journey.site(land.id), land);
    this.sheets.set(land.id, this.here); this.gather();
  }

  /** What stands close by, for the small map. */
  get around() { return this.here.pois; }

  private gather() {
    this.pois = this.index.places.flatMap(({ id }) => this.sheets.get(id)?.pois ?? this.journey.site(id).sights.map((s) => ({ ...s, place: id, ...onto(this.journey.site(id), s.e, s.n) })));
  }

  /** All of a place, read when it is first needed. */
  private sheet(id: string): Promise<Sheet> {
    const had = this.sheets.get(id);
    if (had) { this.sheets.delete(id); this.sheets.set(id, had); return Promise.resolve(had); }
    let job = this.loading.get(id);
    if (!job) {
      job = Sheet.open(this.journey.site(id), this.index).then((s) => {
        for (const old of this.sheets.keys()) if (this.sheets.size >= SHEETS && old !== this.here.site.id && old !== this.chosen?.place) this.sheets.delete(old);
        this.sheets.set(id, s); this.gather(); if (this.open) { this.legend.draw(); this.ask(); }
        return s;
      }).finally(() => this.loading.delete(id));
      this.loading.set(id, job);
    }
    return job;
  }

  show() {
    if (this.open) return;
    this.tree = this.here.nav.spread(this.here.nav.node(this.bike.way, this.bike.s));
    this.find.value = ""; this.found.replaceChildren(); $("atlas-where").hidden = true;
    this.chosen = undefined; this.plans = [];
    this.box.showModal(); this.canvas.focus();
    const { goal } = this.journey;
    if (goal) void this.choose({ ...goal, what: "Your destination", ...onto(this.journey.site(goal.place), goal.e, goal.n) }); else this.panel();
    this.view = { ...this.me, z: this.bike.way.long ? 0.16 : 0.5 };
    this.legend.draw();
    this.ask(); void this.country();
  }

  /** Metres by road: exact where the streets are open, a fair guess elsewhere. */
  private reach(p: Pick): number {
    const s = this.sheets.get(p.place), { site } = this.here;
    if (p.place === site.id) return this.tree?.cost[this.here.nav.nearest(p.e, p.n).node] ?? Infinity;
    return this.journey.ways(site.id, p.place).reduce((least, { legs, middle }) => {
      const before = legs[legs.length - 2], [e, n] = this.journey.site(p.place).doors[before].at, to = this.here.nav.nearest(site.doors[legs[1]].at[0], site.doors[legs[1]].at[1]).node;
      return Math.min(least, (this.tree?.cost[to] ?? Infinity) + middle + (s ? s.from(before).cost[s.nav.nearest(p.e, p.n).node] : Math.hypot(p.e - e, p.n - n) * 1.4));
    }, Infinity);
  }
  private visit(p: Pick) { void this.choose(p); this.view = { x: p.x, y: p.y, z: Math.max(this.view.z, 0.5) }; this.ask(); }

  private section(id: string) { return this.index.sections.find((s) => s.places.includes(id))!; }
  private country() { return this.coming ??= common<India>("india.json").then((file) => {
    const path = (all: number[][], close: boolean) => { const p = new Path2D(); for (const r of all) { for (let i = 0; i < r.length; i += 2) if (i) p.lineTo(r[i], r[i + 1]); else p.moveTo(r[0], r[1]); if (close) p.closePath(); } return p; };
    this.india ??= { land: path(file.outline, true), lines: path(file.lines, false), file }; this.ask();
  }).catch((error) => { console.error(error); this.coming = undefined; }); }

  private roads(section: Section) { return section.places.map((id) => { const s = this.journey.site(id); return s.main.map(([e, n]) => onto(s, e, n)); }); }
  /** Fit all roads and villages of a section. */
  private whole(section: Section) { this.fit([...this.roads(section).flat(), ...section.places.flatMap((id) => { const s = this.journey.site(id); return s.sights.map((q) => onto(s, q.e, q.n)); })]); }

  /** Show all these points, in the part of the map that the list beside it leaves free. */
  private fit(all: { x: number; y: number }[]) {
    const x = all.map((p) => p.x), y = all.map((p) => p.y), side = $("atlas-side").getBoundingClientRect(), { clientWidth: w, clientHeight: h } = this.canvas, below = side.width > w * 0.7, left = below ? 0 : side.right, top = below ? 84 : 0, low = below ? side.top : h - 60;
    const [a, b, c, d] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)], z = clamp(Math.min((w - left) / (b - a), (low - top) / (d - c)) * 0.88, LEAST, 9);
    this.view = { x: (a + b) / 2 - left / 2 / z, y: (c + d) / 2 + (top + low - h) / 2 / z, z };
    this.ask();
  }

  /** The section under the cursor on the widest view: its name or its roads. */
  private pinned(px: number, py: number): Section | undefined { return this.pins.find(({ box: [a, b, c, d] }) => px > a && px < c && py > b && py < d)?.section; }
  /** A section's name, state and length of road, beside its roads. */
  private pin(g: CanvasRenderingContext2D, section: Section, X: (x: number) => number, Y: (y: number) => number) {
    const ways = this.roads(section), all = ways.flat(), x = all.map((p) => X(p.x)), y = all.map((p) => Y(p.y)), right = Math.max(...x), at = (Math.min(...y) + Math.max(...y)) / 2;
    const km = ways.reduce((sum, w) => sum + w.reduce((s, p, i) => s + (i ? Math.hypot(p.x - w[i - 1].x, p.y - w[i - 1].y) : 0), 0), 0) / 1000, note = `${section.state} · ${Math.round(km)} km of road`;
    g.font = "700 15px system-ui, sans-serif"; const name = g.measureText(section.name).width; g.font = "13px system-ui, sans-serif";
    const wide = Math.max(name, g.measureText(note).width) + 24, a = Math.min(right + 16, this.canvas.clientWidth - wide - 6);
    g.strokeStyle = "#ffb547"; g.lineWidth = 2; g.beginPath(); g.moveTo(Math.min(right + 2, a), at); g.lineTo(a, at); g.stroke();
    g.fillStyle = "#ffb547"; g.beginPath(); g.roundRect(a, at - 23, wide, 46, 8); g.fill();
    g.fillStyle = "#221503"; g.font = "700 15px system-ui, sans-serif"; g.fillText(section.name, a + 12, at - 4); g.font = "13px system-ui, sans-serif"; g.fillText(note, a + 12, at + 14);
    this.pins.push({ section, box: [Math.min(...x) - 14, Math.min(at - 23, ...y) - 6, a + wide, Math.max(at + 23, ...y) + 6] });
  }

  private zoom(by: number, x = this.canvas.clientWidth / 2, y = this.canvas.clientHeight / 2) {
    const a = this.spot(x, y);
    this.view.z = clamp(this.view.z * by, LEAST, 9);
    const b = this.spot(x, y);
    this.view.x += a.x - b.x; this.view.y += a.y - b.y;
    this.hush(); this.ask();
  }

  private spot(x: number, y: number) { const v = this.view; return { x: v.x + (x - this.canvas.clientWidth / 2) / v.z, y: v.y - (y - this.canvas.clientHeight / 2) / v.z }; }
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
      } else { moved += Math.hypot(dx, dy); if (moved > 5) { this.view.x -= dx / this.view.z; this.view.y += dy / this.view.z; this.ask(); } }
      p.x = e.offsetX; p.y = e.offsetY;
    });
    const up = (e: PointerEvent) => {
      if (!held.delete(e.pointerId) || held.size || moved > 5 || e.type === "pointercancel") return;
      const at = this.pick(e.offsetX, e.offsetY, true);
      if (at) { void this.choose(at); this.ask(); return; }
      const section = this.pinned(e.offsetX, e.offsetY);
      this.chosen = undefined; this.plans = [];
      if (section) { this.panel(section.name, words(`${section.state}. Click a place or any road to ride there, or to start from there.`)); this.whole(section); } else { this.panel("No roads here yet", words(this.view.z < WIDE ? "Click one of the marked sections to see its roads." : "Click closer to a road, or zoom out and choose a section.")); this.ask(); }
    };
    c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up);
    c.addEventListener("pointerleave", () => this.hush());
    c.addEventListener("wheel", (e) => { e.preventDefault(); this.zoom(Math.exp(-clamp(e.deltaY, -120, 120) * (e.ctrlKey ? 0.012 : 0.0028)), e.offsetX, e.offsetY); }, { passive: false });
  }

  /** The point of a place's main road closest to a point on the map, for places whose streets are not open. */
  private along(id: string, x: number, y: number) {
    const site = this.journey.site(id), at = off(site, x, y);
    let best = site.main[0], d = Infinity;
    for (let i = 1; i < site.main.length; i++) {
      const [a, b] = [site.main[i - 1], site.main[i]], u = b[0] - a[0], v = b[1] - a[1], t = clamp(((at.e - a[0]) * u + (at.n - a[1]) * v) / (u * u + v * v || 1), 0, 1), q: [number, number] = [a[0] + u * t, a[1] + v * t], far = Math.hypot(q[0] - at.e, q[1] - at.n);
      if (far < d) { d = far; best = q; }
    }
    return { e: best[0], n: best[1], far: d };
  }

  /** What lies under the cursor. A click may also land on open ground; it then takes the nearest road. */
  private pick(px: number, py: number, click = false): Pick | undefined {
    const at = this.spot(px, py), z = this.view.z;
    let best: Poi | undefined, d = (touching() ? 24 : 14) / z;
    for (const p of this.shown) { const r = Math.hypot(p.x - at.x, p.y - at.y); if (r < d) { d = r; best = p; } }
    if (best) return best;
    if (z < WIDE) return undefined;
    // The place whose road is closest.
    const near = this.index.places.map(({ id }) => {
      const s = this.sheets.get(id), site = this.journey.site(id), q = off(site, at.x, at.y);
      if (!s) return { id, site, s, q, road: this.along(id, at.x, at.y) };
      const { node, far } = s.nav.nearest(q.e, q.n), p = s.nav.nodes[node];
      return { id, site, s, q, road: { e: p.e, n: p.n, h: p.h, far, way: p.way, m: p.s } };
    }).sort((a, b) => a.road.far - b.road.far)[0], { id, site, s, q, road } = near;
    if (z > 0.3 && s) for (const h of s.pack.town.houses) {
      const sin = Math.sin(h.yaw), c = Math.cos(h.yaw), a = q.e - h.e, b = q.n - h.n;
      if (Math.abs(a * c - b * sin) < h.width / 2 && Math.abs(a * sin + b * c) < h.depth / 2)
        return { name: h.name ?? "Building", what: h.name ? label(h.what) : h.generated ? "Filled in for the game, not on the map" : "On OpenStreetMap, no name given", place: id, e: h.e, n: h.n, ...onto(site, h.e, h.n), h: h.floor };
    }
    if (road.far > (click ? Math.max(OPEN, 12 / z) : 12 / z)) return undefined;
    const what = "way" in road && road.way ? road.way.long ? `${(road.m / 1000).toFixed(1)} km from ${road.way.file.places[0].name}` : `Street in ${site.town}` : `Road near ${site.town}`;
    return { name: "way" in road && road.way ? s!.roads.name(road.way, road.m) : this.index.places.find((p) => p.id === id)!.name, what: road.far < 12 / z ? what : words(`${what}, the nearest road to where you clicked`),
      place: id, e: road.e, n: road.n, ...onto(site, road.e, road.n), h: "h" in road ? road.h : undefined };
  }

  private facts(p: Pick) {
    const far = p === this.chosen && this.plans.length ? this.plans[this.plan].far : this.reach(p);
    return [p.what, p.h ? `${Math.round(p.h).toLocaleString("en-IN")} m high` : "", far < Infinity ? `${metres(far)} by road, about ${minutes(far, this.bike.mode.usual)}` : "No road joins it to where you are in the game yet. Choose Start here to ride there"].filter(Boolean);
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

  /** Take a place as the goal, and find the ways there. */
  private async choose(p: Pick) {
    this.chosen = p; this.plans = []; this.plan = 0; this.hush(); this.panel();
    const s = await this.sheet(p.place);
    if (this.chosen !== p) return;
    const { nav, site } = this.here, line = (o: Sheet, tree: Tree, node: number) => o.nav.follow(tree, node).map((q) => onto(o.site, q.e, q.n)), goal = s.nav.nearest(p.e, p.n).node, spot = s.nav.nodes[goal];
    this.chosen = { ...p, e: spot.e, n: spot.n };                      // the road beside it
    this.plans = this.journey.ways(site.id, p.place).map((way) => {
      const { legs, middle } = way;
      if (legs.length === 1) return { way, far: this.tree!.cost[goal], last: 0, line: [line(this.here, this.tree!, goal)] };
      const [e, n] = site.doors[legs[1]].at, door = nav.nearest(e, n).node, tree = s.from(legs[legs.length - 2]), last = tree.cost[goal];
      const between = legs.slice(1, -1).map((id, i) => { const o = this.journey.site(id); return o.doors[legs[i]].to[legs[i + 2]][1].map(([a, b]) => onto(o, a, b)); });
      return { way, last, far: this.tree!.cost[door] + middle + last, line: [line(this.here, this.tree!, door), ...between, line(s, tree, goal)] };
    }).filter((o) => o.far < Infinity).sort((a, b) => a.far - b.far);
    this.plans = this.plans.filter((o) => o.far < this.plans[0].far * 1.6 + 3000).slice(0, 3);
    const on = this.journey.goal?.place === p.place ? this.plans.findIndex((o) => o.way.legs[1] === this.journey.after(site.id)) : 0;
    this.plan = Math.max(0, on);
    this.panel(); this.ask();
  }

  private panel(name = "Where to?", facts = words("Click a place or any road to ride there, or to start from there.")) {
    const p = this.chosen;
    $("atlas-name").textContent = p ? p.name : name;
    $("atlas-facts").textContent = p ? this.facts(p).join(" · ") : facts;
    $("atlas-ways").replaceChildren(...(this.plans.length > 1 ? this.plans : []).map((o, i) => {
      const b = document.createElement("button");
      b.textContent = `${o.way.name || "Another road"}, ${metres(o.far)}`; b.setAttribute("aria-pressed", String(i === this.plan));
      b.onclick = () => { this.plan = i; this.panel(); this.ask(); };
      return b;
    }));
    for (const id of ["atlas-go", "atlas-auto"]) $<HTMLButtonElement>(id).disabled = !p || !this.plans.length;
    $<HTMLButtonElement>("atlas-start").disabled = !p;
    $("atlas-stop").hidden = !this.journey.goal;
  }

  private search() {
    const { value } = this.find, hits = this.names.find(value, this.me, this.near ? NEARBY : Infinity), text = (tag: string, t: string) => { const o = document.createElement(tag); o.textContent = t; return o; };
    $("atlas-where").hidden = !value.trim();
    for (const b of $("atlas-where").querySelectorAll("button")) b.setAttribute("aria-pressed", String((b.dataset.set === "near") === this.near));
    this.found.replaceChildren(...hits.map((p) => {
      const b = document.createElement("button");
      b.append(text("b", p.name), text("span", [p.what, p.name === p.town || p.what.includes(p.town) ? "" : p.town, p.away < NEARBY ? `${metres(p.away)} away` : ""].filter(Boolean).join(" · ")));
      b.onclick = () => { void this.choose(p); this.view = { x: p.x, y: p.y, z: Math.max(this.view.z, p.wide ? 0.3 : 1.4) }; this.found.replaceChildren(); this.find.value = p.name; $("atlas-where").hidden = true; this.ask(); };
      return b;
    }));
    if (!value.trim() || hits.length) return;
    this.found.textContent = this.near ? `Nothing by that name within ${NEARBY / 1000} km. Try the whole map.` : "No match on the whole map";
  }

  /** Draw once on the next frame, however many things changed. */
  private ask() { if (this.waiting) return; this.waiting = true; requestAnimationFrame(() => { this.waiting = false; if (this.open) this.draw(); }); }

  private draw() {
    const c = this.canvas, ratio = Math.min(2, devicePixelRatio), w = c.clientWidth, h = c.clientHeight, { x: mx, y: my, z } = this.view;
    if (c.width !== Math.round(w * ratio) || c.height !== Math.round(h * ratio)) { c.width = Math.round(w * ratio); c.height = Math.round(h * ratio); }
    const g = c.getContext("2d")!, X = (a: number) => w / 2 + (a - mx) * z, Y = (b: number) => h / 2 - (b - my) * z;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.fillStyle = "#223036"; g.fillRect(0, 0, w, h);
    const { india } = this, wide = z < WIDE;
    if (india) {
      g.save(); g.translate(X(0), Y(0)); g.scale(z, -z);
      g.fillStyle = "#4d6259"; g.fill(india.land); g.strokeStyle = "#a9bbb2"; g.lineWidth = 1.2 / z; g.stroke(india.lines); g.lineWidth = 1.8 / z; g.stroke(india.land);
      g.restore();
    }
    g.globalAlpha = clamp(z / WIDE - 1, 0, 1);                            // from afar the country, closer the land from above
    if (!wide) for (const { image, at } of this.pictures) if (image.complete && image.naturalWidth) g.drawImage(image, X(at.west), Y(at.north), (at.east - at.west) * z, (at.north - at.south) * z);
    g.globalAlpha = 1;
    g.fillStyle = `rgba(20,30,34,${clamp(0.42 + z * 0.4, 0.42, 0.86)})`; g.fillRect(0, 0, w, h);

    const west = mx - w / 2 / z, east = mx + w / 2 / z, south = my - h / 2 / z, north = my + h / 2 / z;
    const trace = (line: { x: number; y: number }[]) => { g.beginPath(); line.forEach((p, i) => { if (i) g.lineTo(X(p.x), Y(p.y)); else g.moveTo(X(p.x), Y(p.y)); }); };
    g.lineJoin = g.lineCap = "round";
    const seen: { sheet: Sheet; inside: (b: Frame) => boolean }[] = [];
    let fetch: string | undefined, middle = Infinity;
    for (const { id } of this.index.places) {
      const site = this.journey.site(id), c = off(site, mx, my), room = Math.hypot(w, h) / 2 / z, inside = (b: Frame) => b[0] < c.e + room && b[2] > c.e - room && b[1] < c.n + room && b[3] > c.n - room;
      if (!inside(site.box)) continue;
      const sheet = this.sheets.get(id);
      if (sheet && (z > DETAIL || id === this.here.site.id)) { this.paint(g, sheet, z, inside); seen.push({ sheet, inside }); continue; }
      const line = site.main.map(([a, b]) => onto(site, a, b)), far = line.reduce((least, p) => Math.min(least, Math.hypot(p.x - mx, p.y - my)), Infinity);
      trace(line); g.strokeStyle = "#10191d"; g.lineWidth = 6.5; g.stroke(); g.strokeStyle = "#f0b45a"; g.lineWidth = 3.4; g.stroke();
      if (z > DETAIL && far < middle && far < room) { middle = far; fetch = id; }
    }
    if (fetch && !this.loading.size) this.sheet(fetch).catch((error) => console.error(error));
    const now = this.here.nav.goal ? [this.here.nav.path.map((p) => onto(this.here.site, p.e, p.n))] : [], trail = this.plans.length ? this.plans[this.plan].line : now;
    this.plans.forEach((o, i) => { if (i !== this.plan) for (const l of o.line) { trace(l); g.strokeStyle = "rgba(126,178,240,.7)"; g.lineWidth = 3.5; g.stroke(); } });
    for (const l of trail) if (l.length) { trace(l); g.strokeStyle = "#2f8dff"; g.lineWidth = Math.max(5, 4.5 * z); g.stroke(); }

    // Names, biggest first, never on top of each other.
    const used: [number, number, number, number][] = [];
    const write = (text: string, x: number, y: number, size: number, colour: string) => {
      g.font = `650 ${size}px system-ui, sans-serif`;
      const t = g.measureText(text).width, r: [number, number, number, number] = [x - 2, y - size, x + t + 2, y + 5];
      if (x > w || r[2] < 0 || y < 0 || r[1] > h || used.some((u) => u[0] < r[2] && u[2] > r[0] && u[1] < r[3] && u[3] > r[1])) return;
      used.push(r); g.lineWidth = 4; g.strokeStyle = "rgba(12,20,24,.85)"; g.lineJoin = "round"; g.strokeText(text, x, y); g.fillStyle = colour; g.fillText(text, x, y);
    };
    const dot = (p: { x: number; y: number }, r: number, colour: string) => { g.beginPath(); g.arc(X(p.x), Y(p.y), r, 0, 7); g.fillStyle = colour; g.fill(); g.lineWidth = 2; g.strokeStyle = "#10191d"; g.stroke(); };
    // Markers, one section after another. Where two would cover each other the first one stays.
    this.shown = []; this.pins = [];
    const taken = new Set<string>(), room = 13;
    if (!wide) for (const s of SECTIONS) if (this.legend.shows(s.key) && z >= (s.key === "sight" ? 0 : Math.max(s.near, 0.012))) for (const p of this.pois) if (p.section === s.key && p.x > west && p.x < east && p.y > south && p.y < north) {
      const x = X(p.x), y = Y(p.y), cx = Math.round(x / room), cy = Math.round(y / room);
      let free = true;
      for (let a = -1; a <= 1 && free; a++) for (let b = -1; b <= 1; b++) if (taken.has(`${cx + a},${cy + b}`)) { free = false; break; }
      if (!free) continue;
      taken.add(`${cx},${cy}`); this.shown.push(p); used.push([x - 12, y - 12, x + 12, y + 12]);
      dot(p, 12, s.colour); g.font = "13px system-ui, sans-serif"; g.textAlign = "center"; g.fillText(s.icon, x, y + 4.5); g.textAlign = "left";
    }
    for (const p of this.shown) if (p.section === "sight") write(p.name, X(p.x) + 16, Y(p.y) + 5, 16, "#fff");
    if (z > 0.4) for (const { sheet, inside } of seen) for (const l of sheet.lines) if (!l.way.long && l.way.file.name && inside(l.box) && l.way.length * z > 90) { const q = l.way.at(l.way.length / 2), p = onto(sheet.site, q.e, q.n); write(l.way.file.name, X(p.x) + 6, Y(p.y) - 5, 13, "#ffe2ae"); }
    if (z > 1.1) for (const p of this.shown) if (p.section !== "sight" && p.section !== "joke") write(p.name, X(p.x) + 16, Y(p.y) + 4, 13, "#e9efec");
    if (this.chosen) {
      const x = X(this.chosen.x), y = Y(this.chosen.y);
      g.fillStyle = "#ff5a47"; g.strokeStyle = "#fff"; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y - 22, 11, Math.PI * 0.85, Math.PI * 0.15); g.lineTo(x, y); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y - 22, 4, 0, 7); g.fill();
    }
    g.save(); g.translate(X(this.me.x), Y(this.me.y)); g.rotate(this.bike.heading);
    g.fillStyle = "#2f8dff"; g.strokeStyle = "#fff"; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -14); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath(); g.stroke(); g.fill(); g.restore();
    if (wide) for (const s of this.index.sections) this.pin(g, s, X, Y);
    if (wide || z < 4 * WIDE) for (const [name, x, y] of india?.file.names ?? []) if (!wide || name.length < 25) { g.font = "650 13px system-ui, sans-serif"; const half = g.measureText(name).width / 2, u: Frame = [X(x) - half, Y(y) - 13, X(x) + half, Y(y) + 5]; if (!this.pins.some(({ box: b }) => b[0] < u[2] && b[2] > u[0] && b[1] < u[3] && b[3] > u[1])) write(name, u[0], Y(y), 13, "#c3d0ca"); }
    // Scale bar
    const size = [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000].find((s) => s * z > 60) ?? 500000;
    g.fillStyle = "#fff"; g.fillRect(16, h - 22, size * z, 3); g.font = "600 13px system-ui, sans-serif"; g.fillText(size < 1000 ? `${size} m` : `${size / 1000} km`, 16, h - 28);
  }

  /** The streets, houses and streams of one place, on its own grid. */
  private paint(g: CanvasRenderingContext2D, sheet: Sheet, z: number, inside: (b: Frame) => boolean) {
    const { at: [turn, e, n] } = sheet.site, { x, y } = this.view, { features, town } = sheet.pack;
    g.save();
    g.translate(this.canvas.clientWidth / 2, this.canvas.clientHeight / 2); g.scale(z, -z); g.translate(e - x, n - y); g.rotate(turn);
    g.strokeStyle = g.fillStyle = "#5fa3c4";
    g.fill(sheet.lakes);
    for (const r of sheet.water) { g.lineWidth = Math.max(r.width, 1.4 / z); g.stroke(r.path); }
    if (z > 0.22) {
      const block = (x: number, y: number, a: number, b: number, turn: number, fill: string) => {
        if (!inside([x - 30, y - 30, x + 30, y + 30])) return;
        const s = Math.sin(turn), k = Math.cos(turn);
        g.fillStyle = fill; g.beginPath();
        for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = (u * a) / 2, q = (v * b) / 2; g.lineTo(x + p * k - q * s, y + p * s + q * k); }
        g.fill();
      };
      for (const b of features.buildings) block(b[0], b[1], b[2], b[3], b[4], "#7d8a8c");
      for (const b of town.houses) block(b.e, b.n, b.width, b.depth, -b.yaw, b.generated ? "#56646a" : "#97a19d");
    }
    for (const [pad, main, street] of [[2.4, "#10191d", "#10191d"], [0, "#f0b45a", "#dfe5e2"]] as const) {
      for (const l of sheet.lines.slice().reverse()) if (inside(l.box)) {
        const big = l.way.long;
        if (!big && z < 0.05) continue;
        g.strokeStyle = big ? main : street; g.lineWidth = Math.max(l.way.half(0) * 2, (big ? 3.4 : 1.5) / z) + pad / z; g.stroke(l.path);
      }
    }
    g.strokeStyle = "#10191d"; g.lineCap = "butt";                       // tunnels are dashed
    for (const l of sheet.lines) for (const t of l.way.file.tunnels ?? []) if (!t.shed) {
      g.beginPath();
      for (let s = t.from_m; s < t.to_m; s += 40) { const q = l.way.at(s); if (s === t.from_m) g.moveTo(q.e, q.n); else g.lineTo(q.e, q.n); }
      g.lineWidth = Math.max(4, 2.4 / z); g.setLineDash([6 / z, 6 / z]); g.stroke(); g.setLineDash([]);
    }
    g.restore();
  }
}
