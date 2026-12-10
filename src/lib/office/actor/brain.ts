/**
 * Pure per-dog animation state machine for Office v4 (docs/ofis-v4-plan.md Section 3).
 * Zero Three.js or DOM imports so transitions, flip-flops, reduced-motion, and walk paths
 * are fully unit-tested in Node (npm run test:office).
 */
import type { AgentSlot, Vec3 } from "../layout";
import { safeState } from "../sanitize";
import type { OfficeState } from "../types";
import {
  TARGET_POSES,
  easeInOutCubic,
  shortestAngleDelta,
  springStep,
  type DogPose,
  type PoseKey,
  type SpringChannel,
} from "./poses";

export type DogPhase =
  | "sleeping"
  | "stretching"
  | "walking-to-desk"
  | "working"
  | "celebrating"
  | "walking-to-bed"
  | "blocked"
  | "failed";

export type BubbleKind = "none" | "working" | "done" | "blocked";

export type DogFrame = {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pose: DogPose;
  /** Vertical hop height (0 when grounded). */
  hopY: number;
  /** Vertical step bob while walking. */
  stepBob: number;
  /** Breathing Y scale factor (1..1.03 over 3 s when sleeping). */
  breathScale: number;
  /** Eye closed flag (sleeping or random blink). */
  eyesClosed: boolean;
  /** Ear twitch offset in radians. */
  earTwitch: number;
  /** Tail wag yaw angle in radians. */
  tailWag: number;
  /** Left/right paw typing / walking stride angles. */
  pawL: number;
  pawR: number;
  /** Current 3D bubble above head. */
  bubble: BubbleKind;
  /** Reduced-motion short transition opacity (0..1). */
  opacity: number;
  /** Current machine phase. */
  phase: DogPhase;
  /** True when the dog is awake or mid-transition (keeps render loop running). */
  isAwake: boolean;
  /** True when springs & motion have fully settled. */
  isSettled: boolean;
};

export const STRETCH_DURATION_SEC = 0.4;
export const WALK_DURATION_SEC = 1.2;
export const HOP_DURATION_SEC = 0.72;
export const DONE_RETURN_SEC = 20.0;
export const REDUCED_FADE_SEC = 0.22;

const SPRING_OMEGA = 16; // ~350 ms critically damped settling
const DESK_YAW = 0; // Facing -Z (local dog forward is -Z towards desk)
const BED_YAW = 0.65; // Curled cozy facing front-right

function distXZ(a: Vec3, b: Vec3): number {
  return Math.hypot(b.x - a.x, b.z - a.z);
}

/** Samples position & heading along a polyline at normalized progress u in [0, 1]. */
function samplePolyline(pts: readonly Vec3[], u: number): { x: number; y: number; z: number; yaw: number } {
  if (pts.length === 0) return { x: 0, y: 0, z: 0, yaw: 0 };
  if (pts.length === 1) return { x: pts[0].x, y: pts[0].y, z: pts[0].z, yaw: 0 };

  let total = 0;
  const segs: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distXZ(pts[i], pts[i + 1]);
    segs.push(d);
    total += d;
  }
  if (total < 1e-4) {
    const last = pts[pts.length - 1];
    return { x: last.x, y: last.y, z: last.z, yaw: DESK_YAW };
  }

  let target = Math.max(0, Math.min(1, u)) * total;
  for (let i = 0; i < segs.length; i++) {
    const d = segs[i];
    if (target <= d || i === segs.length - 1) {
      const f = d > 1e-5 ? Math.max(0, Math.min(1, target / d)) : 1;
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      // Dog model faces -Z at yaw = 0, so heading toward (dx, dz) is atan2(-dx, -dz)
      const yaw = Math.hypot(dx, dz) > 1e-4 ? Math.atan2(-dx, -dz) : DESK_YAW;
      return {
        x: a.x + dx * f,
        y: a.y + (b.y - a.y) * f,
        z: a.z + dz * f,
        yaw,
      };
    }
    target -= d;
  }
  const last = pts[pts.length - 1];
  return { x: last.x, y: last.y, z: last.z, yaw: DESK_YAW };
}

export class DogBrain {
  private logicalState: OfficeState = "idle";
  private phase: DogPhase = "sleeping";
  private reducedMotion = false;

  private x: number;
  private y: number;
  private z: number;
  private yaw = BED_YAW;

  private phaseElapsed = 0;
  private clockTime = 0;
  private seed: number;

  // Walk state
  private walkPath: Vec3[] = [];
  private walkDuration = WALK_DURATION_SEC;
  private walkElapsed = 0;
  private afterWalkPhase: DogPhase = "working";

  // Single non-stacking celebration hop
  private hopTimer = -1;

  // Random blink & ear twitch timers
  private nextBlinkAt = 3.5;
  private blinkEndAt = 0;
  private nextTwitchAt = 4.2;
  private twitchEndAt = 0;

  // Reduced-motion short fade timer
  private fadeTimer = -1;

  // Critically damped springs for every pose channel
  private springs: Record<keyof DogPose, SpringChannel>;

  constructor(private slot: AgentSlot, initialState: OfficeState = "idle", seed = 0) {
    this.seed = seed;
    this.x = slot.bed.x;
    this.y = slot.bed.y;
    this.z = slot.bed.z;

    const p0 = TARGET_POSES.sleeping;
    this.springs = {
      curl: { value: p0.curl, vel: 0 },
      sit: { value: p0.sit, vel: 0 },
      stretch: { value: p0.stretch, vel: 0 },
      headPitch: { value: p0.headPitch, vel: 0 },
      headTilt: { value: p0.headTilt, vel: 0 },
      earDroop: { value: p0.earDroop, vel: 0 },
      tailLift: { value: p0.tailLift, vel: 0 },
    };

    this.nextBlinkAt = 3.0 + ((seed * 1.7) % 3.0);
    this.nextTwitchAt = 4.0 + ((seed * 2.3) % 4.0);

    // Initialize cleanly to initial state without mid-walk start
    this.snapInitial(safeState(initialState));
  }

  get currentPhase(): DogPhase {
    return this.phase;
  }

  get currentState(): OfficeState {
    return this.logicalState;
  }

  get position(): Vec3 {
    return { x: this.x, y: this.y, z: this.z };
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) {
      this.hopTimer = -1;
      if (this.phase === "stretching" || this.phase === "walking-to-desk") {
        this.teleportToDesk(this.afterWalkPhase);
      } else if (this.phase === "walking-to-bed") {
        this.teleportToBed();
      }
    }
  }

  /** Updates the slot coordinates if layout ever shifts (e.g. role list change). */
  updateSlot(slot: AgentSlot): void {
    this.slot = slot;
    if (this.phase === "sleeping") {
      this.x = slot.bed.x;
      this.y = slot.bed.y;
      this.z = slot.bed.z;
    } else if (this.phase === "working" || this.phase === "blocked" || this.phase === "celebrating") {
      this.x = slot.chair.x;
      this.y = slot.chair.y;
      this.z = slot.chair.z;
    }
  }

  private snapInitial(st: OfficeState): void {
    this.logicalState = st;
    if (st === "working") {
      this.phase = "working";
      this.x = this.slot.chair.x;
      this.y = this.slot.chair.y;
      this.z = this.slot.chair.z;
      this.yaw = DESK_YAW;
      this.snapSprings(TARGET_POSES.working);
    } else if (st === "blocked") {
      this.phase = "blocked";
      this.x = this.slot.chair.x;
      this.y = this.slot.chair.y;
      this.z = this.slot.chair.z;
      this.yaw = DESK_YAW;
      this.snapSprings(TARGET_POSES.blocked);
    } else if (st === "failed") {
      this.phase = "failed";
      this.x = this.slot.chair.x;
      this.y = this.slot.chair.y;
      this.z = this.slot.chair.z;
      this.yaw = DESK_YAW;
      this.snapSprings(TARGET_POSES.failed);
    } else if (st === "done") {
      // Fresh done (< 24h) starts seated in celebrating pose; walks back after DONE_RETURN_SEC
      this.phase = "celebrating";
      this.phaseElapsed = 0;
      this.x = this.slot.chair.x;
      this.y = this.slot.chair.y;
      this.z = this.slot.chair.z;
      this.yaw = DESK_YAW;
      this.snapSprings(TARGET_POSES.celebrating);
    } else {
      this.phase = "sleeping";
      this.x = this.slot.bed.x;
      this.y = this.slot.bed.y;
      this.z = this.slot.bed.z;
      this.yaw = BED_YAW;
      this.snapSprings(TARGET_POSES.sleeping);
    }
  }

  private snapSprings(target: DogPose): void {
    (Object.keys(target) as (keyof DogPose)[]).forEach((k) => {
      this.springs[k].value = target[k];
      this.springs[k].vel = 0;
    });
  }

  private teleportToDesk(targetPhase: DogPhase): void {
    this.phase = targetPhase;
    this.phaseElapsed = 0;
    this.x = this.slot.chair.x;
    this.y = this.slot.chair.y;
    this.z = this.slot.chair.z;
    this.yaw = DESK_YAW;
    this.fadeTimer = 0;
  }

  private teleportToBed(): void {
    this.phase = "sleeping";
    this.phaseElapsed = 0;
    this.x = this.slot.bed.x;
    this.y = this.slot.bed.y;
    this.z = this.slot.bed.z;
    this.yaw = BED_YAW;
    this.fadeTimer = 0;
  }

  private isNearChair(): boolean {
    return distXZ({ x: this.x, y: this.y, z: this.z }, this.slot.chair) < 0.22;
  }

  private isNearBed(): boolean {
    return distXZ({ x: this.x, y: this.y, z: this.z }, this.slot.bed) < 0.22;
  }

  private startWalkToDesk(after: DogPhase): void {
    if (this.reducedMotion) {
      this.teleportToDesk(after);
      return;
    }
    this.afterWalkPhase = after;
    if (this.isNearChair()) {
      this.phase = after;
      this.phaseElapsed = 0;
      return;
    }
    const cur: Vec3 = { x: this.x, y: this.y, z: this.z };
    const mid = this.slot.waypoints.slice(1, -1);
    this.walkPath = this.isNearBed() ? [cur, ...mid, this.slot.chair] : [cur, this.slot.chair];
    const dist = this.pathLength(this.walkPath);
    this.walkDuration = Math.max(0.35, Math.min(1.6, dist > 3.5 ? 1.45 : WALK_DURATION_SEC));
    this.walkElapsed = 0;
    this.phase = "walking-to-desk";
    this.phaseElapsed = 0;
  }

  private startWalkToBed(): void {
    if (this.reducedMotion) {
      this.teleportToBed();
      return;
    }
    if (this.isNearBed()) {
      this.phase = "sleeping";
      this.phaseElapsed = 0;
      return;
    }
    const cur: Vec3 = { x: this.x, y: this.y, z: this.z };
    const mid = [...this.slot.waypoints.slice(1, -1)].reverse();
    this.walkPath = this.isNearChair() ? [cur, ...mid, this.slot.bed] : [cur, this.slot.bed];
    const dist = this.pathLength(this.walkPath);
    this.walkDuration = Math.max(0.35, Math.min(1.6, dist > 3.5 ? 1.45 : WALK_DURATION_SEC));
    this.walkElapsed = 0;
    this.phase = "walking-to-bed";
    this.phaseElapsed = 0;
  }

  private pathLength(pts: readonly Vec3[]): number {
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) total += distXZ(pts[i], pts[i + 1]);
    return total;
  }

  /** Transitions cleanly to a new logical state without snapping or stacking animations. */
  setState(rawState: OfficeState): void {
    const next = safeState(rawState);
    if (next === this.logicalState) return;
    const prev = this.logicalState;
    this.logicalState = next;

    if (next === "working") {
      // Cancel any hop cleanly on flip-flop (working -> done -> working)
      this.hopTimer = -1;
      if (this.reducedMotion) {
        this.teleportToDesk("working");
        return;
      }
      if (this.phase === "sleeping") {
        // idle -> working: stand up & stretch 0.4s, then walk waypoints to chair
        this.phase = "stretching";
        this.phaseElapsed = 0;
        this.afterWalkPhase = "working";
      } else if (this.phase === "stretching") {
        this.afterWalkPhase = "working";
      } else {
        // Already awake or mid-walk/celebrating: walk smoothly from current position to chair
        this.startWalkToDesk("working");
      }
      return;
    }

    if (next === "done") {
      // Single non-stacking celebration hop when transitioning from working/blocked/idle into done
      if (!this.reducedMotion && prev !== "done" && this.hopTimer < 0) {
        this.hopTimer = 0;
      }
      if (this.reducedMotion) {
        this.teleportToDesk("celebrating");
        return;
      }
      if (this.isNearChair() || this.phase === "working" || this.phase === "blocked") {
        this.phase = "celebrating";
        this.phaseElapsed = 0;
      } else if (this.phase === "walking-to-desk" || this.phase === "walking-to-bed") {
        // Settle right where we are to celebrate briefly, then return to bed
        this.phase = "celebrating";
        this.phaseElapsed = 0;
      } else {
        this.phase = "celebrating";
        this.phaseElapsed = 0;
      }
      return;
    }

    if (next === "blocked") {
      this.hopTimer = -1;
      this.startWalkToDesk("blocked");
      return;
    }

    if (next === "failed") {
      this.hopTimer = -1;
      this.startWalkToDesk("failed");
      return;
    }

    // idle / planned -> return to bed smoothly
    this.hopTimer = -1;
    this.startWalkToBed();
  }

  /** Advances timers, walk progress, springs, and returns the evaluated frame. */
  step(dtRaw: number): DogFrame {
    const dt = Math.max(0, Math.min(0.1, Number.isFinite(dtRaw) ? dtRaw : 0));
    this.clockTime += dt;
    this.phaseElapsed += dt;

    // 1. Advance state machine phases
    if (this.phase === "stretching") {
      const targetYaw = Math.atan2(-(this.slot.chair.x - this.x), -(this.slot.chair.z - this.z));
      this.yaw += shortestAngleDelta(this.yaw, targetYaw) * Math.min(1, dt * 8);
      if (this.phaseElapsed >= STRETCH_DURATION_SEC) {
        this.startWalkToDesk(this.afterWalkPhase);
      }
    } else if (this.phase === "walking-to-desk" || this.phase === "walking-to-bed") {
      this.walkElapsed += dt;
      const u = Math.min(1, this.walkElapsed / Math.max(0.05, this.walkDuration));
      const eased = easeInOutCubic(u);
      const sample = samplePolyline(this.walkPath, eased);
      this.x = sample.x;
      this.y = sample.y;
      this.z = sample.z;
      this.yaw += shortestAngleDelta(this.yaw, sample.yaw) * Math.min(1, dt * 14);
      if (u >= 1) {
        if (this.phase === "walking-to-desk") {
          this.phase = this.afterWalkPhase;
          this.x = this.slot.chair.x;
          this.y = this.slot.chair.y;
          this.z = this.slot.chair.z;
        } else {
          this.phase = "sleeping";
          this.x = this.slot.bed.x;
          this.y = this.slot.bed.y;
          this.z = this.slot.bed.z;
        }
        this.phaseElapsed = 0;
      }
    } else if (this.phase === "celebrating") {
      this.yaw += shortestAngleDelta(this.yaw, DESK_YAW + 0.35) * Math.min(1, dt * 8);
      if (this.phaseElapsed >= DONE_RETURN_SEC) {
        this.startWalkToBed();
      }
    } else if (this.phase === "working" || this.phase === "blocked" || this.phase === "failed") {
      this.yaw += shortestAngleDelta(this.yaw, DESK_YAW) * Math.min(1, dt * 10);
    } else if (this.phase === "sleeping") {
      this.yaw += shortestAngleDelta(this.yaw, BED_YAW) * Math.min(1, dt * 6);
    }

    // 2. Single celebration hop (parabolic, non-stacking)
    let hopY = 0;
    if (this.hopTimer >= 0) {
      this.hopTimer += dt;
      if (this.hopTimer >= HOP_DURATION_SEC) {
        this.hopTimer = -1;
      } else {
        const u = this.hopTimer / HOP_DURATION_SEC;
        hopY = Math.sin(u * Math.PI) * 0.34;
      }
    }

    // 3. Reduced-motion short fade
    let opacity = 1;
    if (this.fadeTimer >= 0) {
      this.fadeTimer += dt;
      if (this.fadeTimer >= REDUCED_FADE_SEC) {
        this.fadeTimer = -1;
      } else {
        opacity = 0.35 + 0.65 * (this.fadeTimer / REDUCED_FADE_SEC);
      }
    }

    // 4. Critically damped spring pose blending
    const poseKey: PoseKey =
      this.phase === "walking-to-desk" || this.phase === "walking-to-bed" ? "walking" : this.phase;
    const goal = TARGET_POSES[poseKey];
    const pose: DogPose = {
      curl: springStep(this.springs.curl, goal.curl, SPRING_OMEGA, dt),
      sit: springStep(this.springs.sit, goal.sit, SPRING_OMEGA, dt),
      stretch: springStep(this.springs.stretch, goal.stretch, SPRING_OMEGA, dt),
      headPitch: springStep(this.springs.headPitch, goal.headPitch, SPRING_OMEGA, dt),
      headTilt: springStep(this.springs.headTilt, goal.headTilt, SPRING_OMEGA, dt),
      earDroop: springStep(this.springs.earDroop, goal.earDroop, SPRING_OMEGA, dt),
      tailLift: springStep(this.springs.tailLift, goal.tailLift, SPRING_OMEGA, dt),
    };

    // Check if all springs & yaw have settled cleanly
    let maxSpringErr = 0;
    (Object.keys(goal) as (keyof DogPose)[]).forEach((k) => {
      maxSpringErr = Math.max(maxSpringErr, Math.abs(this.springs[k].value - goal[k]) + Math.abs(this.springs[k].vel) * 0.05);
    });
    const yawGoal = this.phase === "sleeping" ? BED_YAW : DESK_YAW;
    const yawErr = Math.abs(shortestAngleDelta(this.yaw, yawGoal));

    // 5. Procedural secondary motion (breathing, blink 3-6s, ear twitch, typing paws, walk bob, tail wag)
    const ph = this.clockTime + this.seed;
    const isWalking = this.phase === "walking-to-desk" || this.phase === "walking-to-bed";
    const stepBob = isWalking && !this.reducedMotion ? Math.abs(Math.sin(this.walkElapsed * 12)) * 0.07 : 0;

    // Breathing: 1.0 -> 1.03 over 3.0 s cycle when sleeping
    const breathScale =
      this.reducedMotion
        ? 1
        : this.phase === "sleeping"
          ? 1 + (0.5 + 0.5 * Math.sin((ph * Math.PI * 2) / 3.0)) * 0.03
          : 1 + Math.sin(ph * 2.2) * 0.012;

    // Random blink (3-6 s) when awake, closed eyes when curled asleep
    if (this.clockTime >= this.nextBlinkAt) {
      this.blinkEndAt = this.clockTime + 0.14;
      const pseudo = Math.abs(Math.sin(this.clockTime * 12.9898 + this.seed * 78.233));
      this.nextBlinkAt = this.clockTime + 3.0 + (pseudo % 1) * 3.0;
    }
    const eyesClosed = pose.curl > 0.65 || (!this.reducedMotion && this.clockTime < this.blinkEndAt);

    // Occasional ear twitch
    if (this.clockTime >= this.nextTwitchAt) {
      this.twitchEndAt = this.clockTime + 0.24;
      const pseudo = Math.abs(Math.sin(this.clockTime * 7.31 + this.seed * 31.7));
      this.nextTwitchAt = this.clockTime + 3.5 + (pseudo % 1) * 4.5;
    }
    const earTwitch =
      !this.reducedMotion && this.clockTime < this.twitchEndAt
        ? Math.sin(((this.twitchEndAt - this.clockTime) / 0.24) * Math.PI * 2) * 0.22
        : 0;

    // Tail wag
    const wagFreq =
      this.reducedMotion
        ? 0
        : this.phase === "celebrating"
          ? 11
          : this.phase === "working"
            ? 4.2
            : isWalking
              ? 6.5
              : this.phase === "stretching"
                ? 5
                : 0;
    const wagAmp = this.phase === "celebrating" ? 0.72 : this.phase === "working" ? 0.32 : 0.45;
    const tailWag = wagFreq > 0 ? Math.sin(ph * wagFreq) * wagAmp : 0;

    // Paws: alternating typing when working, alternating stride when walking
    let pawL = pose.sit * 0.45;
    let pawR = pose.sit * 0.45;
    if (this.phase === "working" && !this.reducedMotion) {
      pawL += Math.max(0, Math.sin(ph * 13)) * 0.34;
      pawR += Math.max(0, Math.sin(ph * 13 + Math.PI)) * 0.34;
    } else if (isWalking && !this.reducedMotion) {
      pawL = Math.sin(this.walkElapsed * 12) * 0.42;
      pawR = Math.sin(this.walkElapsed * 12 + Math.PI) * 0.42;
    } else if (this.phase === "stretching") {
      pawL = -0.55 * pose.stretch;
      pawR = -0.55 * pose.stretch;
    }

    const bubble: BubbleKind =
      this.phase === "working"
        ? "working"
        : this.phase === "celebrating"
          ? "done"
          : this.phase === "blocked"
            ? "blocked"
            : "none";

    const isSettled = maxSpringErr < 0.01 && yawErr < 0.02 && this.hopTimer < 0 && this.fadeTimer < 0;
    const isAwake = this.phase !== "sleeping" || !isSettled;

    return {
      x: this.x,
      y: this.y,
      z: this.z,
      yaw: this.yaw,
      pose,
      hopY,
      stepBob,
      breathScale,
      eyesClosed,
      earTwitch,
      tailWag,
      pawL,
      pawR,
      bubble,
      opacity,
      phase: this.phase,
      isAwake,
      isSettled,
    };
  }
}
