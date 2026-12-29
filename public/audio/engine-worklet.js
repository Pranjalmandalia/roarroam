// Four-stroke engine of one, two or three cylinders, worked out live from its crank angle. No recordings.
// One cycle of a cylinder is 720 degrees: power 0-180, exhaust 180-360, intake 360-540, compression 540-720.
const ONE = [140];
const TAU = Math.PI * 2;

/** Rings at one frequency. */
class Ring {
  constructor(rate, hz, q) { const w = TAU * hz / rate, a = Math.sin(w) / (2 * q); this.b = a / (1 + a); this.c = -2 * Math.cos(w) / (1 + a); this.d = (1 - a) / (1 + a); this.x1 = this.x2 = this.y1 = this.y2 = 0; }
  run(x) { const y = this.b * (x - this.x2) - this.c * this.y1 - this.d * this.y2; this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y; return y; }
}

export class Engine {
  constructor(rate) {
    this.rate = rate; this.angle = 0; this.fires = 0; this.rpm = 1300; this.throttle = 0; this.speed = 0; this.gravel = 0; this.level = 0; this.near = 1;
    this.jog = 1; this.push = 0.3; this.t = 1; this.bang = 0; this.pop = 0; this.tick = 0; this.whine = 0;
    this.pipe = new Float32Array(1024); this.at = 0; this.back = 0;
    this.dc = 0; this.soft = 0; this.soft2 = 0; this.wind = [0, 0, 0, 0]; this.road = 0; this.gust = 0; this.gustTo = 0; this.stones = 0;
    this.size(398);
    this.air = new Ring(rate, 480, 1.3); this.metal = new Ring(rate, 3400, 2.2);
    this.seed = 1;
  }
  /** Bigger engines have wider pipes and larger silencers, which ring lower. */
  size(cc) { const k = (398 / cc) ** 0.22, { rate } = this; this.cc = cc; this.low = new Ring(rate, 92 * k, 1.6); this.mid = new Ring(rate, 215 * k, 1.4); this.high = new Ring(rate, 640 * k, 1.1); }
  noise() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0; return this.seed / 2147483648; }

  /** p: rpm, throttle, speed (m/s), gravel, on, near (0 to 1); fires, the crank angles of the exhaust bursts; cc. */
  render(left, right, p) {
    const fires = p.fires ?? ONE, many = fires.length, loud = many ** -0.45;
    if (p.cc && p.cc !== this.cc) this.size(p.cc);
    const dt = 1 / this.rate, ease = 1 - Math.exp(-dt / 0.02), slow = 1 - Math.exp(-dt / 0.08), reach = Math.round(this.rate * 0.0036);
    for (let i = 0; i < left.length; i++) {
      this.rpm += (p.rpm - this.rpm) * ease; this.throttle += (p.throttle - this.throttle) * ease;
      this.speed += (p.speed - this.speed) * slow; this.gravel += (p.gravel - this.gravel) * slow;
      this.level += (p.on - this.level) * slow; this.near += (p.near - this.near) * slow;
      const { rpm, throttle } = this, idle = Math.max(0, 1 - (rpm - 1000) / 2200);

      // The crank slows against compression and jumps after each firing, most of all at idle.
      const was = this.angle;
      this.angle += rpm * 6 * dt * this.jog * (1 + (0.16 / many) * idle * Math.sin((this.angle / 720) * TAU));
      if (this.angle >= 720) {
        this.angle -= 720;
        this.jog = 1 + idle * 0.045 * this.noise();
        this.push = (0.30 + 0.70 * throttle) * (1 + this.noise() * (0.05 + 0.16 * idle));
        this.pop = throttle < 0.05 && rpm > 3300 && this.noise() > 0.72 ? 0.7 + 0.8 * Math.abs(this.noise()) : 0;   // unburnt fuel going off in the pipe
        this.tick = 1;
      }
      for (const at of fires) if (was < at && this.angle >= at) { this.fires++; this.t = 0; this.bang = (this.push + this.pop) * loud; if (at !== fires[0]) this.tick = 0.8; }
      if ((was < 355 && this.angle >= 355) || (was < 545 && this.angle >= 545)) this.tick = 0.6;                    // valves closing

      // Pressure leaving the exhaust valve: a sharp burst, then the piston pushing out the rest.
      const a = 0.0011 - 0.0004 * Math.min(1, rpm / 9000), n = this.noise();
      const burst = this.bang * (this.t / a) * Math.exp(1 - this.t / a);
      const rest = this.angle > 180 && this.angle < 360 ? Math.sin(((this.angle - 180) / 180) * Math.PI) * 0.16 * this.push * loud : 0;
      this.t += dt;
      const out = burst * (1 + n * (0.10 + 0.35 * throttle + this.pop * 0.5)) + rest;
      // The pulse runs down the pipe and part of it returns upside down.
      this.back += (this.pipe[(this.at - reach) & 1023] - this.back) * 0.42;
      const wave = this.pipe[this.at] = out - 0.58 * this.back;
      this.at = (this.at + 1) & 1023;
      // Silencer: chambers ring, sharp edges are lost, more gets through with the throttle open.
      this.dc += (wave - this.dc) * 0.004;
      const raw = wave - this.dc, cut = 1 - Math.exp(-TAU * (700 + 2600 * throttle + rpm * 0.12) * dt);
      this.soft += (raw - this.soft) * cut; this.soft2 += (this.soft - this.soft2) * cut;
      let sound = this.soft2 * 0.55 + this.low.run(raw) * 1.5 + this.mid.run(raw) * 1.0 + this.high.run(raw) * (0.25 + 0.5 * throttle);
      sound = Math.tanh(sound * (0.85 + 0.35 * throttle)) * 0.62;

      // Intake breath, valve gear and primary gears.
      const sip = this.angle > 360 && this.angle < 560 ? Math.sin(((this.angle - 360) / 200) * Math.PI) : 0;
      sound += this.air.run(n * sip) * throttle * 0.55 * Math.min(1, rpm / 5000);
      this.tick *= 1 - 900 * dt;
      sound += this.metal.run(this.noise() * this.tick) * 0.16;
      this.whine = (this.whine + (rpm / 60) * 31 * dt) % 1;
      sound += Math.sin(this.whine * TAU) * 0.004 * (rpm / 6000);

      // Wind over the helmet and the tyres on the road, a little different in each ear.
      if (Math.random() < dt * 1.4) this.gustTo = Math.random();
      this.gust += (this.gustTo - this.gust) * dt * 1.2;
      const v = this.speed, blow = Math.min(0.42, v * v * 0.00042) * (0.75 + 0.5 * this.gust), k = 1 - Math.exp(-TAU * (180 + v * 22) * dt), w = this.wind;
      const nl = this.noise(), nr = this.noise();
      w[0] += (nl - w[0]) * k; w[1] += (w[0] - w[1]) * k; w[2] += (nr - w[2]) * k; w[3] += (w[2] - w[3]) * k;
      this.road += (this.noise() - this.road) * 0.11;
      if (Math.random() < v * this.gravel * dt * 26) this.stones = 0.5 + Math.random() * 0.5;
      this.stones *= 1 - 260 * dt;
      const floor = this.road * Math.min(1, v / 14) * (0.05 + 0.30 * this.gravel) + this.stones * n * 0.22 * this.gravel;
      const near = this.near, gain = this.level * 0.8;
      left[i] = gain * (sound * (0.12 + 0.88 * near) + near * (w[1] * blow * 2.4 + floor));
      right[i] = gain * (sound * (0.12 + 0.88 * near) + near * (w[3] * blow * 2.4 + floor));
    }
  }
}

if (typeof registerProcessor === "function") {
  registerProcessor("engine", class extends AudioWorkletProcessor {
    constructor() {
      super();
      this.engine = new Engine(sampleRate); this.state = { rpm: 1300, throttle: 0, speed: 0, gravel: 0, on: 0, near: 1 };
      this.port.onmessage = (e) => { Object.assign(this.state, e.data); };
    }
    process(_, outputs) {
      const o = outputs[0];
      this.engine.render(o[0], o[1] ?? o[0], this.state);
      return true;
    }
  });
}
