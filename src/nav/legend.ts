import type { Poi } from "./sheet";

export type Section = "food" | "view" | "joke" | "sight" | "stay" | "cafe" | "shop";
/** The sections of the map, most important first: where two markers collide, the earlier one is drawn. */
export const SECTIONS: { key: Section; name: string; icon: string; colour: string; near: number }[] = [      // near: zoom from which every marker shows
  { key: "sight", name: "Places and sights", icon: "⛰️", colour: "#2c7a52", near: 0 },
  { key: "food", name: "Food stops", icon: "🍜", colour: "#e4572e", near: 0 },
  { key: "view", name: "Good views", icon: "📷", colour: "#1f8fb8", near: 0 },
  { key: "joke", name: "Joke boards", icon: "😄", colour: "#f7c81e", near: 0.03 },
  { key: "stay", name: "Hotels and stays", icon: "🛏️", colour: "#5b6bd6", near: 0.35 },
  { key: "cafe", name: "Cafés and restaurants", icon: "☕", colour: "#a8642a", near: 0.35 },
  { key: "shop", name: "Shops and services", icon: "🛍️", colour: "#8a4fa3", near: 0.35 },
];
const STAYS = new Set(["hotel", "guest_house", "hostel", "apartment", "wilderness_hut", "camp_site"]), CAFES = new Set(["restaurant", "cafe", "fast_food", "pub", "bar", "food_court", "ice_cream"]);
const SIGHTS = new Set(["museum", "place_of_worship", "attraction"]);
export const sectionOf = (what = ""): Section => (STAYS.has(what) ? "stay" : CAFES.has(what) ? "cafe" : SIGHTS.has(what) ? "sight" : "shop");

const LISTED = 12;

/** The list beside the map: switch a section on or off, or open it to see what is closest. */
export class Legend {
  private readonly off = new Set<Section>(JSON.parse(localStorage.getItem("roarroam.map.off") ?? "[]") as Section[]);
  private opened?: Section;

  constructor(private readonly box: HTMLElement, private readonly pois: () => Poi[], private readonly far: (p: Poi) => string, private readonly metres: (p: Poi) => number,
    private readonly pick: (p: Poi) => void, private readonly changed: () => void) {}

  shows(s: Section) { return !this.off.has(s); }

  draw() {
    this.box.replaceChildren(...SECTIONS.map((s) => {
      const all = this.pois().filter((p) => p.section === s.key), open = this.opened === s.key;
      const row = document.createElement("div"), eye = document.createElement("input"), title = document.createElement("button"), count = document.createElement("span");
      row.className = "section";
      eye.type = "checkbox"; eye.checked = this.shows(s.key); eye.setAttribute("aria-label", `Show ${s.name.toLowerCase()} on the map`);
      eye.onchange = () => { if (eye.checked) this.off.delete(s.key); else this.off.add(s.key); localStorage.setItem("roarroam.map.off", JSON.stringify([...this.off])); this.changed(); };
      title.textContent = `${s.icon} ${s.name}`; title.setAttribute("aria-expanded", String(open)); count.textContent = String(all.length); title.append(count);
      title.onclick = () => { this.opened = open ? undefined : s.key; this.draw(); };
      row.append(eye, title);
      if (open) {
        const list = document.createElement("div");
        list.className = "nearest";
        const near = all.map((p) => ({ p, d: this.metres(p) })).filter((o) => o.d < Infinity).sort((a, b) => a.d - b.d).slice(0, LISTED);
        list.append(...near.map(({ p }) => {
          const b = document.createElement("button"), d = document.createElement("span");
          b.textContent = p.section === "joke" ? p.what : p.name; d.textContent = this.far(p); b.append(d);
          b.onclick = () => this.pick(p);
          return b;
        }));
        row.append(list);
      }
      return row;
    }));
  }
}
