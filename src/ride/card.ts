import type { Route } from "../world/route";
import type { Stats } from "./stats";

const W = 1080, H = 1350, FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";

export const clock = (s: number) => { const m = Math.floor(s / 60), h = Math.floor(m / 60); return h ? `${h} h ${m % 60} min` : m ? `${m} min ${Math.floor(s % 60)} s` : `${Math.floor(s)} s`; };
const count = (n: number) => Math.round(n).toLocaleString("en-IN");

/** Draws the picture people share: the view, the climb, the numbers and the grade. */
export function drawCard(canvas: HTMLCanvasElement, view: HTMLCanvasElement, route: Route, stats: Stats, name: string, road: string) {
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext("2d")!, top = 640;
  g.fillStyle = "#14222a"; g.fillRect(0, 0, W, H);
  const k = Math.max(W / view.width, top / view.height), w = W / k, h = top / k;
  g.drawImage(view, (view.width - w) / 2, (view.height - h) / 2, w, h, 0, 0, W, top);
  const shade = g.createLinearGradient(0, 0, 0, top);
  shade.addColorStop(0, "rgba(10,20,28,.55)"); shade.addColorStop(0.32, "rgba(10,20,28,0)"); shade.addColorStop(0.6, "rgba(20,34,42,0)"); shade.addColorStop(1, "rgba(20,34,42,.9)");
  g.fillStyle = shade; g.fillRect(0, 0, W, top);
  const say = (text: string, x: number, y: number, size: number, weight = 600, colour = "#fff", align: CanvasTextAlign = "left", wide = 0) => {
    do { g.font = `${weight} ${size}px ${FONT}`; size -= 2; } while (wide && g.measureText(text).width > wide && size > 14);
    g.fillStyle = colour; g.textAlign = align; g.fillText(text, x, y);
  };
  say("RoarRoam", 56, 104, 64, 800);
  const who = name.trim();
  say(who ? `${who} rode ${road}` : road[0].toUpperCase() + road.slice(1), 56, top - 66, 54, 800, "#fff", "left", W - 112);
  say(stats.from === stats.to ? `Around ${stats.from}` : `${stats.from} to ${stats.to}`, 56, top - 16, 34, 500, "#dfe8ec", "left", W - 112);

  // Height of the whole road, with this ride picked out.
  const x0 = 56, x1 = W - 56, y0 = 856, tall = 146, { places } = route.file, low = route.at(0).h, high = route.at(route.length).h;
  const x = (s: number) => x0 + ((x1 - x0) * s) / route.length, y = (s: number) => y0 - ((route.at(s).h - low) / (high - low)) * tall;
  const shape = (a: number, b: number, colour: string) => {
    g.beginPath(); g.moveTo(x(a), y0 + 12);
    for (let i = 0; i <= 200; i++) { const s = a + ((b - a) * i) / 200; g.lineTo(x(s), y(s)); }
    g.lineTo(x(b), y0 + 12); g.fillStyle = colour; g.fill();
  };
  shape(0, route.length, "#2c434e");
  if (stats.high > stats.low) shape(stats.low, Math.max(stats.high, stats.low + route.length * 0.004), "#ffb547");
  say(`${places[0].name} ${count(low)} m`, x0, y0 + 48, 24, 500, "#b9c8cf"); say(`${places.at(-1)!.name} ${count(high)} m`, x1, y0 + 48, 24, 500, "#b9c8cf", "right");

  const cells: [string, string][] = [[`${(stats.distance / 1000).toFixed(1)} km`, "ridden"], [`${count(stats.climb)} m`, "climbed"], [clock(stats.seconds), "in the saddle"],
    [String(stats.hairpins), stats.hairpins === 1 ? "hairpin" : "hairpins"], [String(stats.plates), stats.plates === 1 ? "plate eaten" : "plates eaten"], [String(stats.honks), stats.honks === 1 ? "honk" : "honks"]];
  cells.forEach(([value, label], i) => {
    const cx = 56 + (i % 3) * 330, cy = 984 + Math.floor(i / 3) * 106;
    say(value, cx, cy, 50, 750, "#fff", "left", 300); say(label, cx, cy + 34, 26, 500, "#b9c8cf");
  });
  const { grade, remark } = stats.grade();
  g.fillStyle = "#ffb547"; g.fillRect(0, 1160, W, 126);
  say(grade, 56, 1250, 84, 850, "#1d1503");
  const gx = 56 + g.measureText(grade).width + 34;
  say("Relative grading applies", gx, 1210, 26, 650, "#4a3508"); say(remark, gx, 1250, 34, 700, "#1d1503", "left", W - gx - 48);
  say("Map © OpenStreetMap contributors · Heights: Copernicus WorldDEM-30 © DLR, Airbus · Contains modified Copernicus Sentinel data · © ESA WorldCover", W / 2, 1326, 19, 500, "#9fb1b9", "center", W - 80);
}

const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;

/** The dialog around the card. The picture is made on this computer and goes nowhere unless the rider shares it. */
export class Card {
  private readonly box = $<HTMLDialogElement>("card");
  private readonly canvas = $<HTMLCanvasElement>("card-picture");
  private readonly name = $<HTMLInputElement>("card-name");
  private readonly shot = document.createElement("canvas");

  private route!: Route;
  private road = "";

  constructor(private readonly stats: Stats, private readonly closed: () => void) {
    this.name.value = localStorage.getItem("roarroam.name") ?? "";
    this.name.oninput = () => { localStorage.setItem("roarroam.name", this.name.value); this.draw(); };
    this.box.addEventListener("keydown", (e) => e.stopPropagation());      // typing a name must not steer; releases still count
    this.box.addEventListener("close", () => this.closed());
    $("card-close").onclick = () => this.box.close();
    $("card-save").onclick = async () => {
      const a = document.createElement("a"), url = URL.createObjectURL(await this.picture());
      a.href = url; a.download = "roarroam-ride.png"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
      this.note("Saved to your downloads.");
    };
    const share = $<HTMLButtonElement>("card-share"), probe = new File([new Blob()], "ride.png", { type: "image/png" });
    const send = !!navigator.canShare?.({ files: [probe] });
    share.textContent = send ? "Share" : "Copy picture";
    share.onclick = async () => {
      try {
        if (send) await navigator.share({ files: [new File([await this.picture()], "roarroam-ride.png", { type: "image/png" })], title: "My RoarRoam ride" });
        else { await navigator.clipboard.write([new ClipboardItem({ "image/png": this.picture() })]); this.note("Copied. Paste it into a chat."); }
      } catch (e) { if ((e as Error).name !== "AbortError") this.note("That did not work here. Save the picture instead."); }
    };
  }

  get open() { return this.box.open; }

  show(view: HTMLCanvasElement) {
    this.shot.width = view.width; this.shot.height = view.height;
    this.shot.getContext("2d")!.drawImage(view, 0, 0);
    this.note(""); this.draw();
    if (!this.box.open) this.box.showModal();
  }

  enter(route: Route, road: string) { this.route = route; this.road = road; }

  private note(t: string) { $("card-note").textContent = t; }
  private draw() { drawCard(this.canvas, this.shot, this.route, this.stats, this.name.value, this.road); }
  private picture(): Promise<Blob> { return new Promise((ok, no) => this.canvas.toBlob((b) => (b ? ok(b) : no(new Error("no picture"))), "image/png")); }
}
