/** Slow is the real bike ridden gently. Fast has nearly twice the engine and a rider in a hurry. */
export interface Mode {
  name: string;
  /** Times the real engine. */
  power: number;
  /** Auto ride: times the usual speed of the road, sideways and braking pull in m/s2, how hard it closes on traffic, how much quicker it goes by, the sharpest bend it passes on, and how fast it pulls out, m/s. */
  cruise: number; bend: number; brake: number; close: number; pass: number; blind: number; swerve: number;
  /** Usual speed over a whole trip, metres a second. */
  usual: number;
}
export const MODES: Record<"slow" | "fast", Mode> = {
  slow: { name: "Slow ride", power: 1, cruise: 1, bend: 1.9, brake: 1.3, close: 0.45, pass: 4, blind: 0.016, swerve: 1.5, usual: 10 },
  fast: { name: "Fast ride", power: 2, cruise: 1.6, bend: 4.4, brake: 3, close: 0.34, pass: 10, blind: 0.024, swerve: 2.6, usual: 12.5 },
};
