/**
 * Pure pose definitions and critically damped spring integrator for Office v4 dogs.
 * Zero Three.js / DOM dependencies so poses & transitions can be unit-tested in Node.
 */

export type DogPose = {
  /** Body curl amount: 1 = curled asleep on bed, 0 = upright/sitting. */
  curl: number;
  /** Seated upright torso pitch: 1 = sitting on chair, 0 = standing/lying. */
  sit: number;
  /** Stretch extension during idle->working wake-up (0..1). */
  stretch: number;
  /** Head forward/down pitch (radians). */
  headPitch: number;
  /** Head sideways tilt (radians, e.g. blocked inquisitive tilt). */
  headTilt: number;
  /** Ear droop amount (0 = alert, 1 = drooped low for failed). */
  earDroop: number;
  /** Tail vertical tuck/raise (-0.4 tucked for failed, +0.4 raised for happy). */
  tailLift: number;
};

export type PoseKey =
  | "sleeping"
  | "stretching"
  | "walking"
  | "working"
  | "celebrating"
  | "blocked"
  | "failed";

export const TARGET_POSES: Record<PoseKey, DogPose> = {
  sleeping: {
    curl: 1,
    sit: 0,
    stretch: 0,
    headPitch: 0.42,
    headTilt: 0.14,
    earDroop: 0.35,
    tailLift: -0.25,
  },
  stretching: {
    curl: 0.15,
    sit: 0,
    stretch: 1,
    headPitch: -0.25,
    headTilt: 0,
    earDroop: 0.05,
    tailLift: 0.35,
  },
  walking: {
    curl: 0,
    sit: 0.1,
    stretch: 0,
    headPitch: -0.06,
    headTilt: 0,
    earDroop: 0.08,
    tailLift: 0.25,
  },
  working: {
    curl: 0,
    sit: 1,
    stretch: 0,
    headPitch: 0.18,
    headTilt: 0,
    earDroop: 0.02,
    tailLift: 0.12,
  },
  celebrating: {
    curl: 0,
    sit: 0.85,
    stretch: 0,
    headPitch: -0.18,
    headTilt: 0.08,
    earDroop: 0,
    tailLift: 0.45,
  },
  blocked: {
    curl: 0,
    sit: 0.95,
    stretch: 0,
    headPitch: 0.06,
    headTilt: 0.38,
    earDroop: 0.18,
    tailLift: -0.05,
  },
  failed: {
    curl: 0.35,
    sit: 0.45,
    stretch: 0,
    headPitch: 0.52,
    headTilt: -0.12,
    earDroop: 1.0,
    tailLift: -0.45,
  },
};

export type SpringChannel = { value: number; vel: number };

/**
 * Critically damped spring step (exact analytical solution — unconditionally stable for any dt).
 * omega = 16 rad/s settles to 99% in ~350 ms (inside the 250-400 ms spec window).
 */
export function springStep(ch: SpringChannel, target: number, omega: number, dt: number): number {
  const x = ch.value - target;
  const e = Math.exp(-omega * dt);
  const c1 = x;
  const c2 = ch.vel + omega * x;
  const nextX = (c1 + c2 * dt) * e;
  const nextVel = (c2 - omega * (c1 + c2 * dt)) * e;
  ch.value = target + nextX;
  ch.vel = nextVel;
  return ch.value;
}

export function easeInOutCubic(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

export function shortestAngleDelta(from: number, to: number): number {
  let d = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
