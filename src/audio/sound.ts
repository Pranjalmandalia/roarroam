import { url } from "../files";
export interface EngineState { rpm: number; throttle: number; speed: number; gravel: number; on: number; near: number; room: number; fires: number[]; cc: number }

/** Engine, wind, horn and small effects. Starts on the first click, as browsers require. */
export class Sound {
  muted = localStorage.getItem("roarroam.muted") === "1";
  private ac?: AudioContext;
  private master?: GainNode;
  private engine?: AudioWorkletNode;
  private hoot?: GainNode;
  private side?: StereoPannerNode;
  private ring?: GainNode;

  async start() {
    if (this.ac) { void this.ac.resume(); return; }
    const ac = this.ac = new AudioContext({ latencyHint: "interactive" });
    const master = this.master = ac.createGain(), limit = ac.createDynamicsCompressor();
    master.gain.value = this.muted ? 0 : 0.9;
    limit.threshold.value = -8; limit.ratio.value = 8;
    master.connect(limit).connect(ac.destination);

    // Concrete walls throw the sound back.
    const ring = this.ring = ac.createGain(), dull = ac.createBiquadFilter();
    ring.gain.value = 0; dull.type = "lowpass"; dull.frequency.value = 1500; dull.connect(ring).connect(limit);
    for (const [wait, back] of [[0.061, 0.52], [0.097, 0.46], [0.143, 0.42]]) {
      const d = ac.createDelay(0.5), g = ac.createGain(); d.delayTime.value = wait; g.gain.value = back; master.connect(d).connect(g).connect(d); d.connect(dull);
    }

    // Horn: two buzzing reeds, with the valley answering.
    const hoot = this.hoot = ac.createGain(), tone = ac.createBiquadFilter(), echo = ac.createDelay(1), back = ac.createGain(), far = ac.createBiquadFilter();
    hoot.gain.value = 0; tone.type = "bandpass"; tone.frequency.value = 1150; tone.Q.value = 0.7;
    for (const hz of [408, 511]) { const o = ac.createOscillator(); o.type = "sawtooth"; o.frequency.value = hz; o.connect(tone); o.start(); }
    echo.delayTime.value = 0.46; back.gain.value = 0.24; far.type = "lowpass"; far.frequency.value = 900;
    tone.connect(hoot).connect(master); hoot.connect(echo).connect(far).connect(back).connect(master); back.connect(echo);
    try {
      await ac.audioWorklet.addModule(url("audio/engine-worklet.js"));
      this.engine = new AudioWorkletNode(ac, "engine", { numberOfInputs: 0, outputChannelCount: [2] });
      this.side = ac.createStereoPanner();
      this.engine.connect(this.side).connect(master);
    } catch (e) { console.error("Engine sound is unavailable", e); }
    void ac.resume();
    document.addEventListener("visibilitychange", () => void (document.hidden ? ac.suspend() : ac.resume()));
  }

  update(s: EngineState, pan = 0) {
    if (this.ring && this.ac) this.ring.gain.setTargetAtTime(s.room * 0.34, this.ac.currentTime, 0.25);
    this.engine?.port.postMessage(s);
    if (this.side && this.ac) this.side.pan.setTargetAtTime(pan, this.ac.currentTime, 0.05);
  }

  horn(on: boolean) { if (this.ac) this.hoot!.gain.setTargetAtTime(on ? 0.24 : 0, this.ac.currentTime, 0.012); }

  toggle(): boolean {
    this.muted = !this.muted;
    localStorage.setItem("roarroam.muted", this.muted ? "1" : "0");
    if (this.ac) this.master!.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ac.currentTime, 0.03);
    return this.muted;
  }

  /** A slurp, or the clink of a finished plate. */
  bite(last = false) {
    const ac = this.ac;
    if (!ac) return;
    const t = ac.currentTime, g = ac.createGain();
    g.connect(this.master!);
    if (last) for (const [hz, wait] of [[2350, 0], [3140, 0.09]]) {
      const o = ac.createOscillator(), v = ac.createGain();
      o.frequency.value = hz; v.gain.setValueAtTime(0.12, t + wait); v.gain.exponentialRampToValueAtTime(0.0005, t + wait + 0.5);
      o.connect(v).connect(g); o.start(t + wait); o.stop(t + wait + 0.55);
      continue;
    }
    const n = ac.createBufferSource(), b = ac.createBuffer(1, ac.sampleRate * 0.45, ac.sampleRate), d = b.getChannelData(0), f = ac.createBiquadFilter();
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.sin(i / 260));
    n.buffer = b; f.type = "bandpass"; f.Q.value = 5; f.frequency.setValueAtTime(700, t); f.frequency.exponentialRampToValueAtTime(2600, t + 0.4);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.1); g.gain.exponentialRampToValueAtTime(0.001, t + 0.44);
    n.connect(f).connect(g); n.start(t);
  }
}
