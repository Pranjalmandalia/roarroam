import { watch, Missing } from "../files";

/** Every file the start needs: its size, and its size as sent, bytes (vite.config.ts). */
declare const SIZES: Record<string, [size: number, sent: number]>;
/** Bytes the server sends before a place can open. */
export const weight = (path: string) => Object.entries(SIZES).reduce((sum, [file, [, sent]]) => sum + (file.startsWith(path) ? sent : 0), 0);
const $ = (id: string) => document.getElementById(id)!;
const LINES = [
  "Checking tyre pressure. And peer pressure.",
  "Asking the mountain for a deadline extension.",
  "Warming the engine, and the chai.",
  "Horn OK please. Bar chart also OK please.",
  "Straightening the road. The road said no.",
  "Synergising the hairpin bends.",
];
const mb = (bytes: number) => (bytes / 1e6).toFixed(1);
const wait = (seconds: number) => (seconds < 5 ? "a few seconds left" : seconds < 55 ? `about ${Math.ceil(seconds / 5) * 5} s left` : `about ${Math.max(1, Math.round(seconds / 60))} min left`);

/** Say that it went wrong, and keep saying it. */
export function failed(error: unknown) {
  watch(); $("menu").classList.add("loading");
  $("loading-text").textContent = error instanceof Missing ? "Loading stopped. Check your connection, then reload the page." : "Something went wrong in the game while loading. Reload the page to try again.";
}

/** The first screen: how much has arrived, and how long the rest will take. */
export class Loading {
  private readonly got = new Map<string, number>();
  private readonly total: number;
  private built = false;
  private readonly from = performance.now();
  private line = Math.floor(Math.random() * LINES.length);
  private readonly turn = setInterval(() => this.joke(), 4000);

  constructor(route: string, private readonly packed: boolean) {
    this.total = weight(route) + weight("shared/"); $("menu").classList.add("loading");
    this.joke();
    watch((file, bytes) => { const size = SIZES[file]; if (size) { this.got.set(file, size[1] * Math.min(1, bytes / size[0])); this.show(); } });
  }

  private joke() { $("loading-line").textContent = LINES[this.line++ % LINES.length]; }

  private show() {
    const done = [...this.got.values()].reduce((a, b) => a + b, 0), share = Math.min(1, done / this.total), spent = (performance.now() - this.from) / 1000;
    $("loading").style.setProperty("--done", String(share)); $("loading").setAttribute("aria-valuenow", String(Math.round(share * 100)));
    if (this.packed) return;
    const left = spent > 1.5 && share > 0.02 ? `, ${wait((spent / share) * (1 - share))}` : "";
    $("loading-text").textContent = `Downloading ${mb(done)} of ${mb(this.total)} MB${left}`;
  }

  /** All here: say so, and let the page draw it before the heavy work begins. */
  async build() {
    if (this.built) return;
    this.built = true;
    watch(); $("loading").style.setProperty("--done", "1"); $("loading").setAttribute("aria-valuenow", "100");
    $("loading-text").textContent = "Building the valley";
    await new Promise((r) => setTimeout(r, 60));
  }

  end() { clearInterval(this.turn); $("menu").classList.remove("loading"); }
}
