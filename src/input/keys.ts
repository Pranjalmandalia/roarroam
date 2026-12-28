import type { Controls } from "../bike/physics";
import { Touch } from "./touch";

export class Input {
  private readonly down = new Set<string>();
  private readonly touch: Touch;
  constructor(private readonly press: (code: string) => void, private readonly lift: (code: string) => void = () => {}) {
    this.touch = new Touch(press, lift, this.down);
    addEventListener("keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^(Space|Arrow|KeyG)/.test(e.code)) e.preventDefault();       // G opens a dialog and must not type into it
      this.down.add(e.code);
      if (!e.repeat) this.press(e.code);
    });
    addEventListener("keyup", (e) => { this.down.delete(e.code); this.lift(e.code); });
    addEventListener("blur", () => { for (const k of this.down) this.lift(k); this.down.clear(); });
  }
  read(): Controls {
    const on = (...k: string[]) => (k.some((c) => this.down.has(c)) ? 1 : 0);
    const c = { throttle: on("KeyW", "ArrowUp"), front: on("KeyS", "ArrowDown"), rear: on("Space"), steer: on("KeyD", "ArrowRight") - on("KeyA", "ArrowLeft") };
    const { throttle, brake, steer } = this.touch;
    c.throttle = Math.max(c.throttle, throttle); c.front = Math.max(c.front, brake); c.steer ||= steer;
    const pad = navigator.getGamepads?.().find((p) => p);
    if (pad) {
      c.throttle = Math.max(c.throttle, pad.buttons[7]?.value ?? 0);
      c.front = Math.max(c.front, pad.buttons[6]?.value ?? 0);
      c.rear = Math.max(c.rear, pad.buttons[0]?.value ?? 0);
      const x = pad.axes[0] ?? 0;
      if (Math.abs(x) > 0.1) c.steer = x;
    }
    return c;
  }
}
