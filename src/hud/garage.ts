import { COLOURS, HELMETS } from "../bike/helmets";
import type { BikeModel } from "../bike/model";
import { BODIES, HAIR, JACKETS, LEATHERS, TROUSERS, type Outfit } from "../bike/rider";
import { LOOKS, type Paint } from "../bike/looks";
import { SPECS, type BikeId, type Facts } from "../bike/specs";
import type { Orbit } from "../game/orbit";

const HELMET = "roarroam.helmet", RIDER = "roarroam.rider", PAINT = "roarroam.paint", BIKE = "roarroam.bike", $ = (id: string) => document.getElementById(id)!;
const css = (c: number) => `#${c.toString(16).padStart(6, "0")}`;
/** Every bike by company, then from the smallest engine to the largest. */
const IDS = (Object.keys(LOOKS) as BikeId[]).sort((a, b) => LOOKS[a].maker.localeCompare(LOOKS[b].maker) || SPECS[a].facts.cc - SPECS[b].facts.cc || LOOKS[a].name.localeCompare(LOOKS[b].name));
const line = (tag: string, text: string) => { const e = document.createElement(tag); e.textContent = text; return e; };

/** What can be chosen for the rider. Every choice goes with every other. Those with a colour are shown as dots. */
const WARDROBE: { key: keyof Outfit; title: string; all: readonly (readonly [name: string, colour?: number])[] }[] = [
  { key: "body", title: "Rider", all: BODIES.map((b) => [b.name] as const) }, { key: "hair", title: "Hair", all: HAIR.map((h) => [h] as const) },
  { key: "jacket", title: "Jacket", all: JACKETS }, { key: "trousers", title: "Trousers", all: TROUSERS }, { key: "leather", title: "Gloves and boots", all: LEATHERS },
];
const PARTS = ["bike", "helmet", "rider"] as const;
type Part = (typeof PARTS)[number];
/** Where to stand to look at each. */
const STANDS: Record<Part, Parameters<Orbit["show"]>[0]> = {
  bike: { up: 0.42, far: 3.6, near: 1.5, most: 5.5, yaw: 1.75, pitch: 0.14 }, helmet: { up: 1.36, far: 1.7, near: 0.9, most: 3.5, yaw: 2.4, pitch: 0.12 }, rider: { up: 0.92, far: 2.7, near: 1.2, most: 4.5, yaw: 0.75, pitch: 0.16 },
};

/** The bike chosen last time. */
export const chosen = (): BikeId => IDS.find((id) => id === localStorage.getItem(BIKE)) ?? "roadster-400";

/** The published numbers, engine first. */
const sheet = (f: Facts): [string, string][] => {
  const n = (v: number) => v.toLocaleString("en-IN");
  return [["Engine", `${n(f.cc)} cc ${f.layout.toLowerCase()}`], ["Cooling", f.cooling], ["Power", `${f.power[0]} PS at ${n(f.power[1])} rpm`], ["Torque", `${f.torque[0]} Nm at ${n(f.torque[1])} rpm`], ["Bore and stroke", `${f.bore} × ${f.stroke} mm`], ["Compression", `${f.squeeze}:1`],
    ["Gearbox", f.drive === "Belt" ? "Automatic, belt" : `${f.gears}-speed, ${f.drive.toLowerCase()}`], ["Weight", `${f.weight} kg`], ["Seat height", `${f.seat} mm`], ["Fuel tank", `${f.tank} litres`], ["Top speed", `${f.guess ? "about " : ""}${f.top} km/h`]];
};

/** The garage, open from the start screen or in the middle of a ride: the bike with its paint and numbers, the helmet, and the rider's gear, seen from any side. Choices are kept for next time. */
export class Garage {
  open = false;
  /** Looking at the bike alone, without the rider. */
  bare = true;
  /** The screen it was opened from, and goes back to. */
  private from = "menu";
  private kind: number;
  private colour: number;
  private paint = 0;
  private readonly outfit: Outfit = { body: 0, hair: 0, jacket: 0, trousers: 0, leather: 0 };

  /** ride puts another bike in the scene and returns its model. */
  constructor(private model: BikeModel, private readonly orbit: Orbit, private readonly ride: (id: BikeId) => BikeModel, private readonly moved: () => void) {
    const [kind, colour] = (localStorage.getItem(HELMET) ?? "0,0").split(",").map(Number);
    this.kind = HELMETS[kind] ? kind : 0; this.colour = COLOURS[colour] ? colour : 0;
    const worn = (localStorage.getItem(RIDER) ?? "").split(",").map(Number);
    WARDROBE.forEach(({ key, all }, i) => { if (all[worn[i]]) this.outfit[key] = worn[i]; });
    this.list(); this.wardrobe();
    this.row("garage-kinds", HELMETS.map((h) => h.name), (i) => { this.kind = i; this.show(); });
    this.row("garage-colours", COLOURS.map(([name]) => name), (i) => { this.colour = i; this.show(); }).forEach((b, i) => { b.style.background = css(COLOURS[i][1]); });
    $("menu-garage").onclick = () => this.visit("menu");
    $("garage-done").onclick = () => this.turn(false);
    for (const part of PARTS) $(`garage-${part}`).onclick = () => this.look(part);
    addEventListener("keydown", (e) => { if (this.open && e.code === "Escape") this.turn(false); });
    this.load();
  }

  /** The bikes under their companies' names, each with its type and engine size. */
  private list() {
    const groups = new Map<string, HTMLElement>();
    for (const id of IDS) {
      const { maker, name, kind } = LOOKS[id], b = document.createElement("button");
      if (!groups.has(maker)) { const g = document.createElement("section"); g.append(line("h3", maker)); groups.set(maker, g); }
      b.dataset.id = id; b.title = name; b.append(line("b", name), line("small", `${kind} · ${SPECS[id].facts.cc.toLocaleString("en-IN")} cc`));
      b.onclick = () => { if (id === this.model.id) return; this.model = this.ride(id); localStorage.setItem(BIKE, id); this.load(); };
      groups.get(maker)!.append(b);
    }
    $("garage-bikes").replaceChildren(...groups.values());
  }

  /** The rider's choices, one row each. */
  private wardrobe() {
    $("garage-of-rider").replaceChildren(...WARDROBE.flatMap(({ key, title, all }) => {
      const head = line("h3", title), row = document.createElement("div");
      row.id = `garage-${key}`; row.className = all[0][1] === undefined ? "kinds" : "dots";
      if (row.className === "dots") head.append(line("span", ""));
      return [head, row];
    }));
    for (const { key, all } of WARDROBE) this.row(`garage-${key}`, all.map(([name]) => name), (i) => { this.outfit[key] = i; this.show(); }).forEach((b, i) => { const c = all[i][1]; if (c !== undefined) b.style.background = css(c); });
  }

  private row(id: string, names: string[], pick: (i: number) => void): HTMLElement[] {
    const all = names.map((name, i) => { const b = document.createElement("button"); b.textContent = b.title = name; b.onclick = () => pick(i); return b; });
    $(id).replaceChildren(...all);
    return all;
  }

  private get paints(): Paint[] { return LOOKS[this.model.id].paints; }
  /** Each bike remembers its own paint. */
  private get kept() { return `${PAINT}.${this.model.id}`; }

  /** Lay out the paints and numbers of the bike now in the garage. */
  private load() {
    const { paints } = this;
    this.paint = Math.max(0, paints.findIndex((p) => p.name === localStorage.getItem(this.kept)));
    this.row("garage-paints", paints.map((p) => p.name), (i) => { this.paint = i; this.show(); }).forEach((b, i) => { b.style.background = `linear-gradient(135deg, ${css(paints[i].main)} 50%, ${css(paints[i].second)} 50%)`; });
    $("garage-specs").replaceChildren(...sheet(SPECS[this.model.id].facts).map(([name, value]) => { const d = document.createElement("div"); d.append(line("dt", name), line("dd", value)); return d; }));
    const { name, maker, kind } = LOOKS[this.model.id];
    $("garage-name").textContent = name; $("garage-kind").textContent = `${kind}, modelled on a ${maker}`;
    this.show();
  }

  visit(from: "menu" | "hud") { this.from = from; this.turn(true); }

  private turn(open: boolean) {
    this.open = open; $("garage").hidden = !open; $(this.from).hidden = open;
    if (open) this.look("bike"); else this.orbit.leave();
    this.moved();
  }

  /** Show one of the sections, from its own best side. */
  private look(part: Part) {
    this.bare = part === "bike"; $("garage-bikes").hidden = !this.bare;
    for (const p of PARTS) { $(`garage-${p}`).setAttribute("aria-selected", String(p === part)); $(`garage-of-${p}`).hidden = p !== part; }
    if (this.bare) $("garage-bikes").querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "center", inline: "center" });
    this.orbit.show(STANDS[part]);
  }

  private show() {
    const p = this.paints[this.paint];
    this.model.paint(p); this.model.wear(this.kind, this.colour); this.model.dress(this.outfit);
    localStorage.setItem(this.kept, p.name); localStorage.setItem(HELMET, `${this.kind},${this.colour}`); localStorage.setItem(RIDER, WARDROBE.map(({ key }) => this.outfit[key]).join());
    $("garage-paint").textContent = [p.name, p.year].filter(Boolean).join(" · "); $("garage-colour").textContent = COLOURS[this.colour][0];
    for (const [id, on] of [["garage-paints", this.paint], ["garage-kinds", this.kind], ["garage-colours", this.colour], ...WARDROBE.map(({ key }) => [`garage-${key}`, this.outfit[key]] as const)] as const) [...$(id).children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === on)));
    for (const { key, all } of WARDROBE) { const said = $(`garage-${key}`).previousElementSibling!.querySelector("span"); if (said) said.textContent = ` · ${all[this.outfit[key]][0]}`; }
    for (const b of $("garage-bikes").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.id === this.model.id));
  }
}
