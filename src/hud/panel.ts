import type { MODES } from "../bike/modes";

const $ = (id: string) => document.getElementById(id)!;
export type Pace = keyof typeof MODES;

/** What the panel can change, and how things stand now. */
export interface Knobs {
  pace(set?: Pace): Pace; assist(set?: boolean): boolean; drone(set?: boolean): boolean; sound(set?: boolean): boolean;
  riding(): boolean; card(): void; leave(): void; closed(): void;
}

/** Everything a rider changes now and then, one tap away, so the riding screen can stay clear. The ride waits while it is open. */
export class Panel {
  private readonly box = $("panel") as HTMLDialogElement;

  constructor(private readonly knobs: Knobs) {
    const act = (id: string, then: () => void) => { $(id).onclick = () => { this.box.close(); then(); }; };
    this.each("pace", (b) => knobs.pace(b.dataset.set as Pace)); this.each("help", (b) => knobs.assist(b.dataset.set === "assisted"));
    for (const k of ["drone", "sound"] as const) $(k).onclick = () => { knobs[k](!knobs[k]()); this.show(); };
    act("panel-ride", () => {}); act("panel-card", knobs.card); act("panel-leave", knobs.leave);
    this.box.addEventListener("click", (e) => { if (e.target === this.box) this.box.close(); });      // outside the panel
    this.box.addEventListener("keydown", (e) => e.stopPropagation());                                  // keys here must not ride the bike
    this.box.addEventListener("close", () => knobs.closed());
  }

  private each(group: string, then: (b: HTMLElement) => void) { for (const b of $(group).querySelectorAll("button")) b.onclick = () => { then(b); this.show(); }; }

  get open() { return this.box.open; }

  show() {
    const { knobs } = this, riding = knobs.riding(), now: Record<string, string> = { pace: knobs.pace(), help: knobs.assist() ? "assisted" : "manual" };
    for (const group of ["pace", "help"]) for (const b of $(group).querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.set === now[group]));
    for (const k of ["drone", "sound"] as const) $(k).setAttribute("aria-checked", String(knobs[k]()));
    $("panel-name").textContent = riding ? "Paused" : "Settings"; $("panel-ride").textContent = riding ? "Keep riding" : "Done";
    $("drone").hidden = $("panel-more").hidden = !riding;
    if (!this.box.open) { this.box.showModal(); this.box.focus(); this.box.scrollTop = 0; }
  }
}
