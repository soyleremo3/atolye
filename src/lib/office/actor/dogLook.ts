/**
 * Separate post-mixer look-at, additive blink, and additive ear-twitch layer for Dog v2
 * (docs/ofis-v4-kopek.md Stage 2).
 *
 * Applied cleanly AFTER `AnimationMixer.update(dt)` via local quaternion offsets so blinks,
 * ear flicks, and camera/screen gaze work seamlessly in every clip without conflicting with crossfades.
 */
import * as THREE from "three";
import type { DogBoneName } from "./dogModel";

const _invParentQuat = new THREE.Quaternion();
const _worldPos = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _qOffset = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, "XYZ");

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export class DogLookLayer {
  private yaw = 0;
  private pitch = 0;
  private blinkTimer: number;
  private blinkPhase = -1; // -1 = open, 0..1 = active blink curve
  private twitchTimer: number;
  private twitchPhase = -1;
  private twitchSide: 1 | -1 = 1;
  private rngState: number;

  // Track exact additive offsets applied last frame so unapply() restores pure mixer state
  // even when Three.js PropertyMixer skips rewriting constant tracks!
  private prevNeckOffset = new THREE.Quaternion();
  private prevHeadOffset = new THREE.Quaternion();
  private prevLidOffset = new THREE.Quaternion();
  private prevEarOffset = new THREE.Quaternion();
  private prevEarSide: 1 | -1 = 1;
  private hasApplied = false;

  constructor(seed = 1) {
    this.rngState = (seed * 2654435761) >>> 0 || 1337;
    this.blinkTimer = 1.6 + this.rand() * 3.0;
    this.twitchTimer = 2.4 + this.rand() * 3.8;
  }

  private rand(): number {
    // Fast deterministic xorshift32
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return (this.rngState & 0xfffffff) / 0x10000000;
  }

  /** Must be called right BEFORE `mixer.update(dt)` to remove last frame's additive offsets cleanly. */
  unapply(bones: Record<DogBoneName, THREE.Bone>): void {
    if (!this.hasApplied) return;
    _qOffset.copy(this.prevNeckOffset).invert();
    bones.neck.quaternion.multiply(_qOffset);
    _qOffset.copy(this.prevHeadOffset).invert();
    bones.head.quaternion.multiply(_qOffset);
    _qOffset.copy(this.prevLidOffset).invert();
    bones.eyelidL.quaternion.multiply(_qOffset);
    bones.eyelidR.quaternion.multiply(_qOffset);
    _qOffset.copy(this.prevEarOffset).invert();
    (this.prevEarSide > 0 ? bones.earL : bones.earR).quaternion.multiply(_qOffset);
    this.prevNeckOffset.identity();
    this.prevHeadOffset.identity();
    this.prevLidOffset.identity();
    this.prevEarOffset.identity();
    this.hasApplied = false;
  }

  /**
   * Advances look-at smoothing, blink timer, and ear-twitch timer, then applies additive bone offsets
   * on top of the current AnimationMixer pose.
   */
  apply(
    dt: number,
    root: THREE.Object3D,
    bones: Record<DogBoneName, THREE.Bone>,
    opts: {
      lookTarget?: THREE.Vector3 | null;
      allowLookAt: boolean;
      allowBlink: boolean;
      reducedMotion: boolean;
    },
  ): void {
    const safeDt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
    this.prevNeckOffset.identity();
    this.prevHeadOffset.identity();
    this.prevLidOffset.identity();
    this.prevEarOffset.identity();

    // 1. Smooth critically-damped gaze tracking toward world-space lookTarget (camera, screen, cursor)
    let targetYaw = 0;
    let targetPitch = 0;
    if (opts.allowLookAt && opts.lookTarget) {
      root.updateMatrixWorld(true);
      bones.head.getWorldPosition(_worldPos);
      _dir.subVectors(opts.lookTarget, _worldPos);
      if (_dir.lengthSq() > 1e-4) {
        // Transform direction into dog-root local space (dog faces +Z, left is +X, up is +Y)
        root.getWorldQuaternion(_invParentQuat).invert();
        _dir.applyQuaternion(_invParentQuat).normalize();
        const rawYaw = Math.atan2(_dir.x, _dir.z);
        if (Math.abs(rawYaw) < Math.PI * 0.72) {
          targetYaw = clamp(rawYaw, -0.58, 0.58); // ±33 deg natural canine turn
          targetPitch = clamp(-Math.asin(clamp(_dir.y, -0.95, 0.95)), -0.32, 0.32); // ±18 deg
        }
      }
    }

    const lookSmooth = opts.reducedMotion ? 1 : 1 - Math.exp(-safeDt * 7.5);
    this.yaw += (targetYaw - this.yaw) * lookSmooth;
    this.pitch += (targetPitch - this.pitch) * lookSmooth;

    if (Math.abs(this.yaw) > 1e-4 || Math.abs(this.pitch) > 1e-4) {
      // Split gaze naturally 35% neck / 65% head
      _euler.set(this.pitch * 0.35, this.yaw * 0.35, 0, "XYZ");
      this.prevNeckOffset.setFromEuler(_euler);
      bones.neck.quaternion.multiply(this.prevNeckOffset);

      _euler.set(this.pitch * 0.65, this.yaw * 0.65, -this.yaw * 0.1, "XYZ");
      this.prevHeadOffset.setFromEuler(_euler);
      bones.head.quaternion.multiply(this.prevHeadOffset);
    }

    // 2. Additive random blink layer (~0.16 s quick smooth close & reopen every 2.8-5.8 s)
    if (opts.allowBlink && !opts.reducedMotion) {
      if (this.blinkPhase >= 0) {
        this.blinkPhase += safeDt / 0.16;
        if (this.blinkPhase >= 1) {
          this.blinkPhase = -1;
          this.blinkTimer = 2.8 + this.rand() * 3.0;
        }
      } else {
        this.blinkTimer -= safeDt;
        if (this.blinkTimer <= 0) {
          this.blinkPhase = 0;
        }
      }
    } else {
      this.blinkPhase = -1;
    }

    if (this.blinkPhase >= 0) {
      const close = Math.sin(this.blinkPhase * Math.PI) * 1.05;
      _euler.set(close, 0, 0, "XYZ");
      this.prevLidOffset.setFromEuler(_euler);
      bones.eyelidL.quaternion.multiply(this.prevLidOffset);
      bones.eyelidR.quaternion.multiply(this.prevLidOffset);
    }

    // 3. Additive subtle ear-twitch micro-life layer every 3.5-7.5 s
    if (!opts.reducedMotion) {
      if (this.twitchPhase >= 0) {
        this.twitchPhase += safeDt / 0.24;
        if (this.twitchPhase >= 1) {
          this.twitchPhase = -1;
          this.twitchTimer = 3.5 + this.rand() * 4.0;
        }
      } else {
        this.twitchTimer -= safeDt;
        if (this.twitchTimer <= 0) {
          this.twitchPhase = 0;
          this.twitchSide = this.rand() > 0.5 ? 1 : -1;
        }
      }
    } else {
      this.twitchPhase = -1;
    }

    if (this.twitchPhase >= 0) {
      const flick = Math.sin(this.twitchPhase * Math.PI * 2) * Math.sin(this.twitchPhase * Math.PI) * 0.16;
      this.prevEarSide = this.twitchSide;
      _euler.set(flick * 0.4, 0, this.twitchSide * flick, "XYZ");
      this.prevEarOffset.setFromEuler(_euler);
      (this.twitchSide > 0 ? bones.earL : bones.earR).quaternion.multiply(this.prevEarOffset);
    }

    this.hasApplied = true;
  }

  reset(): void {
    this.yaw = 0;
    this.pitch = 0;
    this.blinkPhase = -1;
    this.twitchPhase = -1;
    this.prevNeckOffset.identity();
    this.prevHeadOffset.identity();
    this.prevLidOffset.identity();
    this.prevEarOffset.identity();
    this.hasApplied = false;
  }
}
