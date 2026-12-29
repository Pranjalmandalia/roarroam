import { clamp } from "../data";

/** True on phones and tablets: a finger is the main pointer. They also draw a lighter world. */
export const handheld = matchMedia("(pointer: coarse)").matches;
const page = document.documentElement.classList;
page.toggle("touch", handheld);                                 // at once, so the loading screen already fits
export const touching = () => page.contains("touch");

/** Instructions written for a keyboard, reworded for the buttons on screen. */
export function words(text: string): string {
  if (!touching()) return text;
  return text.replace(/\b([Pp])ress ([A-Z])\b/g, (_, p: string, k: string) => `${p === "P" ? "Tap" : "tap"} ${document.querySelector(`[data-key="Key${k}"]`)?.textContent ?? "Menu"}`)
    .replace("Tap Eat to eat", "Tap Eat").replace("Press any riding key", "Move the stick").replace("clicked", "tapped").replace(/\bClick\b/g, "Tap");
}

/** Riding by touch: a stick under the left thumb, buttons under the right. The buttons stand in for keys. */
export class Touch {
  /** Where the stick is pushed, -1 to 1: right, and towards the rider. */
  private x = 0;
  private y = 0;

  constructor(press: (code: string) => void, lift: (code: string) => void, down: Set<string>) {
    addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") page.add("touch"); }, true);
    addEventListener("keydown", (e) => { if (/^(Key|Arrow|Space)/.test(e.code)) page.remove("touch"); });
    for (const b of document.querySelectorAll<HTMLElement>("[data-key]")) b.addEventListener("click", () => { b.blur(); press(b.dataset.key!); });
    for (const b of document.querySelectorAll<HTMLElement>("[data-hold]")) {
      const code = b.dataset.hold!, end = () => { if (down.delete(code)) lift(code); };
      b.addEventListener("pointerdown", (e) => { b.setPointerCapture(e.pointerId); down.add(code); press(code); });
      for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(t, end);
      b.addEventListener("contextmenu", (e) => e.preventDefault());
    }
    this.stick(press);
  }

  private stick(press: (code: string) => void) {
    const pad = document.getElementById("stick")!, base = pad.firstElementChild as HTMLElement, knob = base.firstElementChild as HTMLElement;
    let finger = -1, x0 = 0, y0 = 0, awake = false;
    const show = (dx: number, dy: number, reach: number) => {
      const far = Math.max(1, Math.hypot(dx, dy) / reach);
      this.x = dx / far / reach; this.y = dy / far / reach;
      knob.style.transform = `translate(${dx / far}px, ${dy / far}px)`;
    };
    pad.addEventListener("pointerdown", (e) => {
      if (finger >= 0) return;
      finger = e.pointerId; pad.setPointerCapture(finger); awake = false;
      const r = base.getBoundingClientRect();                     // the stick comes to the thumb
      x0 = e.clientX; y0 = e.clientY;
      base.style.transform = `translate(${x0 - r.x - r.width / 2}px, ${y0 - r.y - r.height / 2}px)`;
    });
    pad.addEventListener("pointermove", (e) => {
      if (e.pointerId !== finger) return;
      show(e.clientX - x0, e.clientY - y0, base.offsetWidth * 0.42);
      if (!awake && Math.hypot(this.x, this.y) > 0.25) { awake = true; press("ArrowUp"); }
    });
    const end = (e: PointerEvent) => { if (e.pointerId !== finger) return; finger = -1; show(0, 0, 1); base.style.transform = ""; };
    for (const t of ["pointerup", "pointercancel", "lostpointercapture"] as const) pad.addEventListener(t, end);
  }

  // Both ways reach full well before the rim, so a thumb held at a slant gives full throttle and a full turn.
  get throttle() { return clamp((-this.y - 0.15) / 0.45, 0, 1); }
  get brake() { return clamp((this.y - 0.3) / 0.4, 0, 1); }
  get steer() { return Math.sign(this.x) * clamp((Math.abs(this.x) - 0.12) / 0.63, 0, 1); }
}
