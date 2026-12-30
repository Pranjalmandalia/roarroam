/** Slow is the real bike ridden gently. Fast has twice the engine and a rider in a hurry. Rash has three times the engine and goes flat out wherever the road allows. */
export interface Mode {
  name: string;
  /** Times the real engine. */
  power: number;
  /** Times the hardest pull the bike takes without lifting its front wheel. */
  launch: number;
  /** Auto ride: times the usual speed of the road, sideways and braking pull in m/s2, how firmly and how many seconds early it brakes, how hard it closes on traffic, how much quicker it goes by, the sharpest bend it passes on, the empty road it wants before passing, metres, how many seconds behind it pulls out, and how fast it pulls out, m/s. */
  cruise: number; bend: number; brake: number; bite: number; early: number; close: number; pass: number; blind: number; clear: number; eager: number; swerve: number;
  /** Auto ride on an earth track, metres a second. */
  dirt: number;
  /** Usual speed over a whole trip, metres a second. */
  usual: number;
}
export const MODES: Record<"slow" | "fast" | "rash", Mode> = {
  slow: { name: "Slow ride", power: 1, launch: 1, cruise: 1, bend: 1.9, brake: 1.3, bite: 0.16, early: 0, close: 0.45, pass: 4, blind: 0.016, clear: 165, eager: 0.9, swerve: 1.5, dirt: 4.4, usual: 10 },
  fast: { name: "Fast ride", power: 2, launch: 1, cruise: 1.6, bend: 4.4, brake: 3, bite: 0.16, early: 0, close: 0.34, pass: 10, blind: 0.024, clear: 165, eager: 0.9, swerve: 2.6, dirt: 6, usual: 12.5 },
  rash: { name: "Rash ride", power: 3, launch: 1.35, cruise: 9, bend: 7, brake: 5, bite: 0.6, early: 0.3, close: 0.5, pass: 22, blind: 0.05, clear: 105, eager: 2, swerve: 4, dirt: 8, usual: 20 },
};
