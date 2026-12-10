/**
 * Dog v2 Animation State Controller & Mixer Brain (docs/ofis-v4-kopek.md Stage 2).
 *
 * Bridges agent states / studio commands -> THREE.AnimationMixer with smooth 0.2-0.4 s crossFadeTo,
 * anti-stacking flip-flop protection, idle variation scheduler with cooldowns (no back-to-back repeats),
 * post-mixer DogLookLayer (look-at + additive blinks + ear twitches), and prefers-reduced-motion.
 */
import * as THREE from "three";
import {
  DOG_CLIP_NAMES,
  DOG_WALK_SPEED,
  getDogClipLibrary,
  IDLE_VARIATION_CLIPS,
  STUDIO_CLIP_PROFILE,
  type DogClipMeta,
  type DogClipName,
  type DogClipProfile,
} from "./dogClips";
import { DogLookLayer } from "./dogLook";
import { createHeadlessDogRig, type BuiltDogV2 } from "./dogModel";
export { createHeadlessDogRig };
export {
  DOG_CLIP_NAMES,
  DOG_WALK_CYCLE_S,
  DOG_WALK_SPEED,
  IDLE_VARIATION_CLIPS,
  makeRoomClipProfile,
  STUDIO_CLIP_PROFILE,
  type DogClipProfile,
} from "./dogClips";

export type DogSemanticState =
  | "idle"
  | "sleeping"
  | "waking"
  | "walking"
  | "sitting"
  | "working"
  | "done"
  | "blocked"
  | "failed"
  | "hover"
  | "click";

/** Pure deterministic mapping from agent state/phase to the exact Dog v2 AnimationClip. */
export function selectClipForState(state: DogSemanticState, reducedMotion = false): DogClipName {
  switch (state) {
    case "sleeping":
      return "sleep";
    case "waking":
      return "wake";
    case "walking":
      return reducedMotion ? "idle" : "walk";
    case "sitting":
      return "sit";
    case "working":
      return "work";
    case "done":
      return "done";
    case "blocked":
      return "blocked";
    case "failed":
      return "failed";
    case "hover":
      return "hover";
    case "click":
      return "click";
    case "idle":
    default:
      return "idle";
  }
}

/**
 * Pure, testable idle variation scheduler:
 * - Picks randomly from the 5 idle variations (`idle_lookAround`, `idle_earScratch`, `idle_sniff`, `idle_yawn`, `idle_shift`).
 * - Enforces a per-variation cooldown (default 14 s) AND never picks the same variation twice in a row.
 */
export class IdleVariationScheduler {
  private lastPlayed: DogClipName | null = null;
  private lastUsedAt = new Map<DogClipName, number>();
  private rngState: number;
  readonly cooldownSec: number;

  constructor(seed = 7, cooldownSec = 14) {
    this.rngState = (seed * 2654435761) >>> 0 || 42;
    this.cooldownSec = cooldownSec;
  }

  private rand(): number {
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return (this.rngState & 0xfffffff) / 0x10000000;
  }

  /** Returns the next eligible idle variation clip at time `nowSec`, or `null` if all are on cooldown. */
  pickNext(nowSec: number): DogClipName | null {
    const eligible = IDLE_VARIATION_CLIPS.filter((name) => {
      if (name === this.lastPlayed) return false;
      const last = this.lastUsedAt.get(name);
      if (last !== undefined && nowSec - last < this.cooldownSec) return false;
      return true;
    });
    if (eligible.length === 0) return null;
    const chosen = eligible[Math.floor(this.rand() * eligible.length)];
    this.lastPlayed = chosen;
    this.lastUsedAt.set(chosen, nowSec);
    return chosen;
  }

  reset(): void {
    this.lastPlayed = null;
    this.lastUsedAt.clear();
  }
}

export type TransitionTestStep = {
  clip: DogClipName;
  durationSec: number;
  fadeSec: number;
};

/** Full Stage 2 studio transition sequence: idle -> wake -> walk -> sit -> work -> done -> walk -> sleep. */
export const TRANSITION_TEST_STEPS: readonly TransitionTestStep[] = [
  { clip: "idle", durationSec: 1.0, fadeSec: 0.25 },
  { clip: "wake", durationSec: 2.2, fadeSec: 0.28 },
  { clip: "walk", durationSec: 2.2, fadeSec: 0.28 },
  { clip: "sit", durationSec: 0.7, fadeSec: 0.25 },
  { clip: "work", durationSec: 2.4, fadeSec: 0.28 },
  { clip: "done", durationSec: 2.1, fadeSec: 0.25 },
  { clip: "walk", durationSec: 2.0, fadeSec: 0.28 },
  { clip: "sleep", durationSec: 2.4, fadeSec: 0.38 },
];

export class DogAnimationBrain {
  readonly dog: BuiltDogV2;
  readonly mixer: THREE.AnimationMixer;
  readonly look: DogLookLayer;
  readonly idleScheduler: IdleVariationScheduler;

  private reducedMotion = false;
  private profile: DogClipProfile = STUDIO_CLIP_PROFILE;
  private library: Record<DogClipName, DogClipMeta>;
  private actions = new Map<DogClipName, THREE.AnimationAction>();
  private currentClip: DogClipName = "idle";
  private activeAction: THREE.AnimationAction | null = null;
  private fadingAction: THREE.AnimationAction | null = null;
  private fadeRemaining = 0;

  private timeScale = 1.0;
  private elapsedSec = 0;
  private autoIdleVariations = false;
  private nextIdleVarAt = 4.5;
  private oneShotReturnClip: DogClipName | null = null;
  private oneShotRemaining = 0;

  private lookTarget: THREE.Vector3 | null = null;

  // Transition test sequence state
  private seqIndex = -1;
  private seqStepElapsed = 0;
  private onStepChange?: (clip: DogClipName, seqStep: number, seqTotal: number) => void;

  constructor(dog: BuiltDogV2, opts?: { seed?: number; reducedMotion?: boolean; profile?: DogClipProfile }) {
    this.dog = dog;
    this.reducedMotion = !!opts?.reducedMotion;
    this.profile = opts?.profile ?? STUDIO_CLIP_PROFILE;
    this.mixer = new THREE.AnimationMixer(dog.skinnedMesh);
    this.look = new DogLookLayer(opts?.seed ?? 1);
    this.idleScheduler = new IdleVariationScheduler((opts?.seed ?? 1) + 17, 14);
    this.library = getDogClipLibrary(this.reducedMotion, this.profile);
    this.buildActions();
    this.playClip("idle", 0);
  }

  private buildActions(): void {
    this.mixer.stopAllAction();
    this.actions.clear();
    for (const name of DOG_CLIP_NAMES) {
      const meta = this.library[name];
      const act = this.mixer.clipAction(meta.clip);
      act.setLoop(meta.loop ? THREE.LoopRepeat : THREE.LoopOnce, meta.loop ? Infinity : 1);
      act.clampWhenFinished = !meta.loop;
      this.actions.set(name, act);
    }
    this.activeAction = null;
    this.fadingAction = null;
    this.fadeRemaining = 0;
  }

  setReducedMotion(enabled: boolean): void {
    if (this.reducedMotion === enabled) return;
    const prevClip = this.currentClip;
    this.reducedMotion = enabled;
    this.library = getDogClipLibrary(enabled, this.profile);
    this.buildActions();
    this.playClip(prevClip, 0.2);
  }

  isReducedMotion(): boolean {
    return this.reducedMotion;
  }

  setTimeScale(scale: number): void {
    this.timeScale = Math.max(0, Math.min(4, Number.isFinite(scale) ? scale : 1));
  }

  /** Scales walk clip playback cleanly to match actual world speed (zero foot sliding). */
  setWalkSpeed(worldSpeed: number): void {
    const walkAct = this.actions.get("walk");
    if (!walkAct) return;
    const scaledBase = DOG_WALK_SPEED * Math.max(0.2, this.dog.spec.scale);
    walkAct.timeScale = Math.max(0.25, Math.min(3.0, worldSpeed / scaledBase));
  }

  setLookTarget(target: THREE.Vector3 | null): void {
    this.lookTarget = target;
  }

  setAutoIdleVariations(enabled: boolean): void {
    this.autoIdleVariations = enabled;
    if (enabled) this.nextIdleVarAt = this.elapsedSec + 3.5;
  }

  getCurrentClip(): DogClipName {
    return this.currentClip;
  }

  /** Returns number of currently running actions inside the mixer (for flip-flop anti-stacking tests!). */
  getRunningActionCount(): number {
    let n = 0;
    for (const act of this.actions.values()) {
      if (act.isRunning() && act.getEffectiveWeight() > 0.001) n++;
    }
    return n;
  }

  /**
   * Smoothly crossfades to `name` over `fadeSec` (0.2-0.4 s) with strict anti-stacking protection:
   * rapid flip-flops cleanly stop superseded outgoing actions so clips never stack or produce NaN.
   */
  playClip(name: DogClipName, fadeSec = 0.28, returnTo: DogClipName | null = null): void {
    const targetAct = this.actions.get(name);
    const meta = this.library[name];
    if (!targetAct || !meta) return;

    const safeFade = Math.max(0, Math.min(0.6, Number.isFinite(fadeSec) ? fadeSec : 0.28));

    // If re-triggering the exact same looping clip already active, keep it smooth without restarting
    if (this.activeAction === targetAct && meta.loop && !this.fadingAction) {
      this.currentClip = name;
      return;
    }

    // Anti-stacking: immediately stop any OLDER fading-out action (never allow > 2 overlapping clips!)
    if (this.fadingAction && this.fadingAction !== targetAct) {
      this.fadingAction.stop();
      this.fadingAction = null;
      this.fadeRemaining = 0;
    }
    for (const [k, act] of this.actions.entries()) {
      if (k !== name && act !== this.activeAction && act.isRunning()) {
        act.stop();
      }
    }

    const prev = this.activeAction;
    targetAct.reset();
    targetAct.enabled = true;
    targetAct.setEffectiveWeight(1);
    targetAct.play();

    if (prev && prev !== targetAct && safeFade > 0.01) {
      prev.crossFadeTo(targetAct, safeFade, false);
      this.fadingAction = prev;
      this.fadeRemaining = safeFade;
    } else {
      if (prev && prev !== targetAct) prev.stop();
      this.fadingAction = null;
      this.fadeRemaining = 0;
    }

    this.activeAction = targetAct;
    this.currentClip = name;

    // Schedule return to base clip after one-shot clips (wake, done, click, idle variations)
    if (!meta.loop && returnTo) {
      this.oneShotReturnClip = returnTo;
      this.oneShotRemaining = Math.max(0.15, meta.clip.duration - 0.12);
    } else {
      this.oneShotReturnClip = null;
      this.oneShotRemaining = 0;
    }
  }

  /** Transitions to the clip matching a high-level semantic agent state. */
  setState(state: DogSemanticState, fadeSec = 0.28): DogClipName {
    this.stopTransitionTest();
    const clip = selectClipForState(state, this.reducedMotion);
    const ret = state === "click" ? "idle" : null;
    this.playClip(clip, fadeSec, ret);
    return clip;
  }

  /** Runs the full Stage 2 transition test: idle -> wake -> walk -> sit -> work -> done -> walk -> sleep. */
  startTransitionTest(onStep?: (clip: DogClipName, stepIndex: number, total: number) => void): void {
    this.onStepChange = onStep;
    this.seqIndex = 0;
    this.seqStepElapsed = 0;
    const first = TRANSITION_TEST_STEPS[0];
    this.playClip(first.clip, first.fadeSec);
    this.onStepChange?.(first.clip, 0, TRANSITION_TEST_STEPS.length);
  }

  stopTransitionTest(): void {
    this.seqIndex = -1;
    this.seqStepElapsed = 0;
    this.onStepChange = undefined;
  }

  isTransitionTestRunning(): boolean {
    return this.seqIndex >= 0;
  }

  getTransitionTestStatus(): { running: boolean; step: number; total: number; clip: DogClipName } {
    return {
      running: this.seqIndex >= 0,
      step: Math.max(0, this.seqIndex),
      total: TRANSITION_TEST_STEPS.length,
      clip: this.currentClip,
    };
  }

  /** Advances mixer, crossfade cleanup, transition sequence, idle variations, and post-mixer look-at/blink/twitch. */
  update(dt: number, opts?: { skipLookAt?: boolean }): void {
    const rawDt = Number.isFinite(dt) ? Math.max(0, Math.min(0.1, dt)) : 0;
    const scaledDt = rawDt * this.timeScale;
    this.elapsedSec += scaledDt;

    // 1. Cleanly stop outgoing action once crossFadeTo completes
    if (this.fadingAction) {
      this.fadeRemaining -= scaledDt;
      if (this.fadeRemaining <= 0) {
        this.fadingAction.stop();
        this.fadingAction = null;
        this.fadeRemaining = 0;
      }
    }

    // 2. Advance transition test sequence if active
    if (this.seqIndex >= 0) {
      this.seqStepElapsed += scaledDt;
      const curStep = TRANSITION_TEST_STEPS[this.seqIndex];
      if (this.seqStepElapsed >= curStep.durationSec) {
        this.seqIndex++;
        this.seqStepElapsed = 0;
        if (this.seqIndex >= TRANSITION_TEST_STEPS.length) {
          this.seqIndex = -1;
          this.onStepChange?.(this.currentClip, TRANSITION_TEST_STEPS.length, TRANSITION_TEST_STEPS.length);
        } else {
          const next = TRANSITION_TEST_STEPS[this.seqIndex];
          this.playClip(next.clip, next.fadeSec);
          this.onStepChange?.(next.clip, this.seqIndex, TRANSITION_TEST_STEPS.length);
        }
      }
    } else if (this.oneShotReturnClip) {
      // 3. Return from one-shot clip (e.g. idle variation or click)
      this.oneShotRemaining -= scaledDt;
      if (this.oneShotRemaining <= 0) {
        const ret = this.oneShotReturnClip;
        this.oneShotReturnClip = null;
        this.playClip(ret, 0.28);
      }
    } else if (this.autoIdleVariations && this.currentClip === "idle" && !this.reducedMotion) {
      // 4. Random idle variations with cooldown & no back-to-back repeats
      if (this.elapsedSec >= this.nextIdleVarAt) {
        const nextVar = this.idleScheduler.pickNext(this.elapsedSec);
        if (nextVar) {
          this.playClip(nextVar, 0.25, "idle");
          this.nextIdleVarAt = this.elapsedSec + this.library[nextVar].clip.duration + 3.5;
        } else {
          this.nextIdleVarAt = this.elapsedSec + 2.0;
        }
      }
    }

    // 5. Remove previous frame's post-mixer additive offsets, then update THREE.AnimationMixer
    this.look.unapply(this.dog.bones);
    this.mixer.update(scaledDt);

    // 6. Apply separate post-mixer look-at + additive blink + additive ear-twitch layer (skipped for far LOD dogs!)
    if (!opts?.skipLookAt) {
      const meta = this.library[this.currentClip];
      this.look.apply(rawDt, this.dog.root, this.dog.bones, {
        lookTarget: this.lookTarget,
        allowLookAt: meta.allowLookAt,
        allowBlink: meta.allowBlink,
        reducedMotion: this.reducedMotion,
      });
    }
  }

  dispose(): void {
    this.stopTransitionTest();
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.dog.skinnedMesh);
    this.actions.clear();
  }
}
