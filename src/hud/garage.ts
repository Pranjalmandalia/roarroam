import { COLOURS, HELMETS } from "../bike/helmets";
import type { BikeModel } from "../bike/model";
import { LOOKS, type Paint } from "../bike/looks";
import { SPECS, type BikeId, type Facts } from "../bike/specs";
import type { Orbit } from "../game/orbit";

const HELMET = "roarroam.helmet", PAINT = "roarroam.paint", BIKE = "roarroam.bike", $ = (id: string) => document.getElementById(id)!;
const css = (c: number) => `#${c.toString(16).padStart(6, "0")}`;
/** Every bike by company, then from the smallest engine to the largest. */
const IDS = (Object.keys(LOOKS) as BikeId[]).sort((a, b) => LOOKS[a].maker.localeCompare(LOOKS[b].maker) || SPECS[a].facts.cc - SPECS[b].facts.cc || LOOKS[a].name.localeCompare(LOOKS[b].name));
const line = (tag: string, text: string) => { const e = document.createElement(tag); e.textContent = text; return e; };

/** The bike chosen last time. */
export const chosen = (): BikeId => IDS.find((id) => id === localStorage.getItem(BIKE)) ?? "roadster-400";

/** The published numbers, engine first. */
const sheet = (f: Facts): [string, string][] => {
  const n = (v: number) => v.toLocaleString("en-IN");
  return [["Engine", `${n(f.cc)} cc ${f.layout.toLowerCase()}`], ["Cooling", f.cooling], ["Power", `${f.power[0]} PS at ${n(f.power[1])} rpm`], ["Torque", `${f.torque[0]} Nm at ${n(f.torque[1])} rpm`], ["Bore and stroke", `${f.bore} × ${f.stroke} mm`], ["Compression", `${f.squeeze}:1`],
    ["Gearbox", `${f.gears}-speed, ${f.drive.toLowerCase()}`], ["Weight", `${f.weight} kg`], ["Seat height", `${f.seat} mm`], ["Fuel tank", `${f.tank} litres`], ["Top speed", `${f.guess ? "about " : ""}${f.top} km/h`]];
};

/** The start screen's garage: the bike with its paint and numbers, and the helmet, seen from any side. Choices are kept for next time. */
export class Garage {
  open = false;
  /** Looking at the bike alone, without the rider. */
  bare = true;
  private kind: number;
  private colour: number;
  private paint = 0;

  /** ride puts another bike in the scene and returns its model. */
  constructor(private model: BikeModel, private readonly orbit: Orbit, private readonly ride: (id: BikeId) => BikeModel, private readonly moved: () => void) {
    const [kind, colour] = (localStorage.getItem(HELMET) ?? "0,0").split(",").map(Number);
    this.kind = HELMETS[kind] ? kind : 0; this.colour = COLOURS[colour] ? colour : 0;
    this.list();
    this.row("garage-kinds", HELMETS.map((h) => h.name), (i) => { this.kind = i; this.show(); });
    this.row("garage-colours", COLOURS.map(([name]) => name), (i) => { this.colour = i; this.show(); }).forEach((b, i) => { b.style.background = css(COLOURS[i][1]); });
    $("menu-garage").onclick = () => this.turn(true);
    $("garage-done").onclick = () => this.turn(false);
    $("garage-bike").onclick = () => this.look(true);
    $("garage-helmet").onclick = () => this.look(false);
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

  private turn(open: boolean) {
    this.open = open; $("garage").hidden = !open; $("menu").hidden = open;
    if (open) this.look(true); else this.orbit.leave();
    this.moved();
  }

  /** Show one of the two sections, from its own best side. */
  private look(bike: boolean) {
    this.bare = bike;
    if (bike) $("garage-bikes").querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "center", inline: "center" });
    $("garage-bike").setAttribute("aria-selected", String(bike)); $("garage-helmet").setAttribute("aria-selected", String(!bike));
    $("garage-bikes").hidden = $("garage-of-bike").hidden = !bike; $("garage-of-helmet").hidden = bike;
    this.orbit.show(bike ? { up: 0.42, far: 3.6, near: 1.5, most: 5.5, yaw: 1.75, pitch: 0.14 } : { up: 1.36, far: 1.7, near: 0.9, most: 3.5, yaw: 2.4, pitch: 0.12 });
  }

  private show() {
    const p = this.paints[this.paint];
    this.model.paint(p); this.model.wear(this.kind, this.colour);
    localStorage.setItem(this.kept, p.name); localStorage.setItem(HELMET, `${this.kind},${this.colour}`);
    $("garage-paint").textContent = [p.name, p.year].filter(Boolean).join(" · "); $("garage-colour").textContent = COLOURS[this.colour][0];
    for (const [id, on] of [["garage-paints", this.paint], ["garage-kinds", this.kind], ["garage-colours", this.colour]] as const) [...$(id).children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === on)));
    for (const b of $("garage-bikes").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.id === this.model.id));
  }
}
