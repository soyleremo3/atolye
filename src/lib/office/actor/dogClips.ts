/**
 * Procedural AnimationClip library for Dog v2 (docs/ofis-v4-kopek.md Stage 2).
 *
 * Every clip is built cleanly in code using QuaternionKeyframeTrack / VectorKeyframeTrack
 * targeting the canonical 29-bone skeleton (DOG_BONE_NAMES).
 *
 * Coordinate convention: ground y = 0, dog faces +Z, dog's left = +X.
 * Right-hand rule:
 * - Legs hang along -Y -> -rotX swings forward (+Z), +rotX swings backward (-Z).
 * - Head/jaw extend along +Z -> +rotX pitches down / opens jaw, -rotX pitches up.
 * - Eyelids sit on top (+Y) -> +rotX rotates down to close eyes (+0.88 = closed, -0.16 = wide open).
 */
import * as THREE from "three";
import type { DogBoneName } from "./dogModel";

export const DOG_CLIP_NAMES = [
  "idle",
  "sleep",
  "wake",
  "walk",
  "sit",
  "stand",
  "work",
  "done",
  "blocked",
  "failed",
  "idle_lookAround",
  "idle_earScratch",
  "idle_sniff",
  "idle_yawn",
  "idle_shift",
  "hover",
  "click",
] as const;

export type DogClipName = (typeof DOG_CLIP_NAMES)[number];

export const IDLE_VARIATION_CLIPS: readonly DogClipName[] = [
  "idle_lookAround",
  "idle_earScratch",
  "idle_sniff",
  "idle_yawn",
  "idle_shift",
] as const;

export const DOG_CLIP_LABELS_TR: Record<DogClipName, string> = {
  idle: "Bekleme",
  sleep: "Uyku",
  wake: "Uyanma",
  walk: "Yürüyüş",
  sit: "Oturma",
  stand: "Kalkma",
  work: "Çalışma",
  done: "İş bitti",
  blocked: "Takıldı",
  failed: "Hata",
  idle_lookAround: "Etrafa bakma",
  idle_earScratch: "Kulak kaşıma",
  idle_sniff: "Koklama",
  idle_yawn: "Esneme",
  idle_shift: "Pozisyon değiştirme",
  hover: "Hover (bakış)",
  click: "Tıklama (selam)",
};

/** Calibrated walk gait constants so paw stance velocity matches forward world speed (zero foot sliding). */
export const DOG_WALK_STRIDE = 0.36; // world units per full gait cycle (at dog scale 1.0)
export const DOG_WALK_CYCLE_S = 0.64; // seconds per full gait cycle
export const DOG_WALK_SPEED = DOG_WALK_STRIDE / DOG_WALK_CYCLE_S; // 0.5625 units/s at scale 1.0

export type DogClipMeta = {
  clip: THREE.AnimationClip;
  loop: boolean;
  /** Whether the look-at layer should remain active during this clip. */
  allowLookAt: boolean;
  /** Whether additive blinks should remain active (false when eyes are shut in sleep). */
  allowBlink: boolean;
};

type EulerTuple = [number, number, number];
type BoneTrackMap = Partial<Record<DogBoneName, EulerTuple[]>>;
type RootPosSamples = [number, number, number][];

const _e = new THREE.Euler(0, 0, 0, "XYZ");
const _q = new THREE.Quaternion();

/** Builds a clean AnimationClip from sampled time arrays and per-bone XYZ Euler keyframe arrays. */
function makeClip(
  name: string,
  times: number[],
  rotations: BoneTrackMap,
  rootPos?: RootPosSamples,
): THREE.AnimationClip {
  const tracks: THREE.KeyframeTrack[] = [];

  if (rootPos) {
    const posVals = new Float32Array(times.length * 3);
    for (let i = 0; i < times.length; i++) {
      const p = rootPos[i];
      posVals[i * 3] = p[0];
      posVals[i * 3 + 1] = p[1];
      posVals[i * 3 + 2] = p[2];
    }
    tracks.push(new THREE.VectorKeyframeTrack("root.position", times, posVals));
  }

  for (const [bone, samples] of Object.entries(rotations) as [DogBoneName, EulerTuple[]][]) {
    const qVals = new Float32Array(times.length * 4);
    for (let i = 0; i < times.length; i++) {
      const [rx, ry, rz] = samples[i];
      _e.set(rx, ry, rz, "XYZ");
      _q.setFromEuler(_e);
      qVals[i * 4] = _q.x;
      qVals[i * 4 + 1] = _q.y;
      qVals[i * 4 + 2] = _q.z;
      qVals[i * 4 + 3] = _q.w;
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, qVals));
  }

  return new THREE.AnimationClip(name, times[times.length - 1], tracks);
}

/** Convenience: uniformly sample `n` frames over `[0, duration]` using a pose callback. */
function sampleClip(
  name: string,
  duration: number,
  steps: number,
  bones: readonly DogBoneName[],
  evalPose: (u: number) => { rootPos?: [number, number, number]; rot: Partial<Record<DogBoneName, EulerTuple>> },
  includeRootPos = false,
): THREE.AnimationClip {
  const times: number[] = [];
  const rotMap: BoneTrackMap = {};
  for (const b of bones) rotMap[b] = [];
  const rootPos: RootPosSamples | undefined = includeRootPos ? [] : undefined;

  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    times.push(u * duration);
    const frame = evalPose(u);
    if (rootPos) rootPos.push(frame.rootPos ?? [0, 0, 0]);
    for (const b of bones) {
      rotMap[b]!.push(frame.rot[b] ?? [0, 0, 0]);
    }
  }
  return makeClip(name, times, rotMap, rootPos);
}

const ALL_ACTIVE_BONES: readonly DogBoneName[] = [
  "root",
  "spine0",
  "spine1",
  "spine2",
  "neck",
  "head",
  "jaw",
  "earL",
  "earR",
  "eyelidL",
  "eyelidR",
  "browL",
  "browR",
  "upperLegFL",
  "lowerLegFL",
  "pawFL",
  "upperLegFR",
  "lowerLegFR",
  "pawFR",
  "tail0",
  "tail1",
  "tail2",
  "tail3",
  "upperLegBL",
  "lowerLegBL",
  "pawBL",
  "upperLegBR",
  "lowerLegBR",
  "pawBR",
];

function smooth(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

function lerpEuler(a: EulerTuple, b: EulerTuple, t: number): EulerTuple {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function lerpPose(
  a: Partial<Record<DogBoneName, EulerTuple>>,
  b: Partial<Record<DogBoneName, EulerTuple>>,
  t: number,
): Partial<Record<DogBoneName, EulerTuple>> {
  const out: Partial<Record<DogBoneName, EulerTuple>> = {};
  for (const k of ALL_ACTIVE_BONES) {
    const va = a[k] ?? [0, 0, 0];
    const vb = b[k] ?? [0, 0, 0];
    if (va[0] || va[1] || va[2] || vb[0] || vb[1] || vb[2]) {
      out[k] = lerpEuler(va, vb, t);
    }
  }
  return out;
}

// ============================================================================
// Canonical Base Poses (shared across sit/stand/work/blocked/sleep/failed)
// ============================================================================

const POSE_STAND: Partial<Record<DogBoneName, EulerTuple>> = {};

/** Clean seated pose: rump & hind paws grounded cleanly at y = 0, front paws planted! */
const POSE_SIT_ROOT: [number, number, number] = [0, -0.175, -0.02];
const POSE_SIT: Partial<Record<DogBoneName, EulerTuple>> = {
  spine0: [-0.46, 0, 0],
  spine1: [-0.22, 0, 0],
  spine2: [0.22, 0, 0],
  neck: [0.28, 0, 0],
  head: [0.16, 0, 0],
  upperLegFL: [0.42, 0, 0],
  lowerLegFL: [-0.14, 0, 0],
  pawFL: [-0.24, 0, 0],
  upperLegFR: [0.42, 0, 0],
  lowerLegFR: [-0.14, 0, 0],
  pawFR: [-0.24, 0, 0],
  upperLegBL: [-0.92, 0, 0.1],
  lowerLegBL: [0.68, 0, 0],
  pawBL: [0.24, 0, 0],
  upperLegBR: [-0.92, 0, -0.1],
  lowerLegBR: [0.68, 0, 0],
  pawBR: [0.24, 0, 0],
  tail0: [-0.55, 0.25, 0],
  tail1: [-0.25, 0.25, 0],
};

/** Cozy curled sleeping pose on bed: spine curves into a ball, legs tuck, tail wraps over nose, eyelids shut. */
const POSE_SLEEP_ROOT: [number, number, number] = [0, -0.205, 0];
const POSE_SLEEP: Partial<Record<DogBoneName, EulerTuple>> = {
  spine0: [0.08, 0.34, 0.06],
  spine1: [0.05, 0.38, 0.04],
  spine2: [0.1, 0.28, -0.04],
  neck: [0.34, 0.32, -0.08],
  head: [0.28, 0.22, -0.14],
  eyelidL: [1.05, 0, 0],
  eyelidR: [1.05, 0, 0],
  earL: [-0.22, 0, -0.18],
  earR: [-0.22, 0, 0.18],
  upperLegFL: [-1.12, 0.15, 0.16],
  lowerLegFL: [0.62, 0, 0],
  pawFL: [0.4, 0, 0],
  upperLegFR: [-1.08, -0.1, -0.16],
  lowerLegFR: [0.58, 0, 0],
  pawFR: [0.38, 0, 0],
  upperLegBL: [-1.14, 0.2, 0.18],
  lowerLegBL: [0.74, 0, 0],
  pawBL: [0.34, 0, 0],
  upperLegBR: [-1.1, -0.12, -0.18],
  lowerLegBR: [0.72, 0, 0],
  pawBR: [0.34, 0, 0],
  // Tail curls warmly around toward the nose!
  tail0: [-0.48, 0.68, 0.18],
  tail1: [-0.18, 0.64, 0.14],
  tail2: [-0.08, 0.56, 0.1],
  tail3: [0, 0.44, 0.05],
};

/** Flat belly lie-down for `failed`: ears pinned back, chin resting low on outstretched paws. */
const POSE_FAILED_ROOT: [number, number, number] = [0, -0.245, 0];
const POSE_FAILED: Partial<Record<DogBoneName, EulerTuple>> = {
  spine0: [0.06, 0, 0],
  spine1: [0.04, 0, 0],
  spine2: [0.12, 0, 0],
  neck: [0.42, 0, 0],
  head: [0.22, 0, 0.06],
  eyelidL: [0.34, 0, 0],
  eyelidR: [0.34, 0, 0],
  earL: [-0.58, 0, -0.32],
  earR: [-0.58, 0, 0.32],
  upperLegFL: [-1.28, 0, 0.08],
  lowerLegFL: [0.18, 0, 0],
  pawFL: [0.95, 0, 0],
  upperLegFR: [-1.28, 0, -0.08],
  lowerLegFR: [0.18, 0, 0],
  pawFR: [0.95, 0, 0],
  upperLegBL: [-1.12, 0, 0.18],
  lowerLegBL: [0.68, 0, 0],
  pawBL: [0.35, 0, 0],
  upperLegBR: [-1.12, 0, -0.18],
  lowerLegBR: [0.68, 0, 0],
  pawBR: [0.35, 0, 0],
  tail0: [-0.72, 0, 0],
  tail1: [-0.32, 0, 0],
};

// ============================================================================
// Individual Clip Builders
// ============================================================================

function buildIdleClip(reduced: boolean): DogClipMeta {
  const clip = sampleClip(
    "idle",
    3.0,
    reduced ? 2 : 16,
    ALL_ACTIVE_BONES,
    (u) => {
      const s = reduced ? 0 : Math.sin(u * Math.PI * 2);
      const s2 = reduced ? 0 : Math.sin(u * Math.PI * 4);
      return {
        rootPos: [0, s * 0.004, 0],
        rot: {
          spine1: [s * 0.02, 0, 0],
          spine2: [-s * 0.025, 0, 0],
          neck: [s * 0.02, 0, 0],
          head: [-s * 0.02, Math.sin(u * Math.PI * 2) * (reduced ? 0 : 0.03), 0],
          tail0: [0.06 + s * 0.04, s2 * 0.14, s2 * 0.05],
          tail1: [0.04, s2 * 0.18, s2 * 0.06],
          tail2: [0, s2 * 0.16, 0],
          earL: [0, 0, s * 0.03],
          earR: [0, 0, -s * 0.03],
        },
      };
    },
    true,
  );
  return { clip, loop: true, allowLookAt: true, allowBlink: true };
}

function buildSleepClip(reduced: boolean): DogClipMeta {
  const clip = sampleClip(
    "sleep",
    3.6,
    reduced ? 2 : 24,
    ALL_ACTIVE_BONES,
    (u) => {
      const breath = reduced ? 0 : Math.sin(u * Math.PI * 2);
      // Occasional soft dream twitch (paw + ear flutter around u = 0.68..0.78)
      const twitchWin = !reduced && u > 0.65 && u < 0.8 ? Math.sin(((u - 0.65) / 0.15) * Math.PI) : 0;
      const twitch = twitchWin * Math.sin(u * 90);
      return {
        rootPos: [POSE_SLEEP_ROOT[0], POSE_SLEEP_ROOT[1] + breath * 0.006, POSE_SLEEP_ROOT[2]],
        rot: {
          ...POSE_SLEEP,
          spine1: [POSE_SLEEP.spine1![0] + breath * 0.035, POSE_SLEEP.spine1![1], POSE_SLEEP.spine1![2]],
          spine2: [POSE_SLEEP.spine2![0] - breath * 0.03, POSE_SLEEP.spine2![1], POSE_SLEEP.spine2![2]],
          earL: [POSE_SLEEP.earL![0], 0, POSE_SLEEP.earL![2] + twitch * 0.12],
          pawFL: [POSE_SLEEP.pawFL![0] + twitch * 0.18, 0, 0],
          tail2: [POSE_SLEEP.tail2![0], POSE_SLEEP.tail2![1] + breath * 0.05, POSE_SLEEP.tail2![2]],
        },
      };
    },
    true,
  );
  return { clip, loop: true, allowLookAt: false, allowBlink: false };
}

function buildWakeClip(reduced: boolean): DogClipMeta {
  if (reduced) {
    const clip = sampleClip(
      "wake",
      0.4,
      2,
      ALL_ACTIVE_BONES,
      (u) => ({
        rootPos: [0, POSE_SLEEP_ROOT[1] * (1 - smooth(u)), 0],
        rot: lerpPose(POSE_SLEEP, POSE_STAND, smooth(u)),
      }),
      true,
    );
    return { clip, loop: false, allowLookAt: true, allowBlink: true };
  }

  // Full wake sequence (2.2 s):
  // 0.00..0.22: eyes open & lift up from sleep -> stand
  // 0.22..0.46: big cute yawn (jaw opens wide, head lifts)
  // 0.46..0.74: classic play-bow stretch (chest drops, front paws reach forward, rump stays up, tail wags!)
  // 0.74..0.90: joyful shake-off wiggle (spine/head/ears)
  // 0.90..1.00: settle cleanly into standing
  const playBow: Partial<Record<DogBoneName, EulerTuple>> = {
    spine0: [0.34, 0, 0],
    spine1: [0.22, 0, 0],
    spine2: [0.16, 0, 0],
    neck: [-0.42, 0, 0],
    head: [-0.26, 0, 0],
    upperLegFL: [-0.95, 0, 0.08],
    lowerLegFL: [0.42, 0, 0],
    pawFL: [0.45, 0, 0],
    upperLegFR: [-0.95, 0, -0.08],
    lowerLegFR: [0.42, 0, 0],
    pawFR: [0.45, 0, 0],
    upperLegBL: [0.15, 0, 0],
    lowerLegBL: [-0.1, 0, 0],
    upperLegBR: [0.15, 0, 0],
    lowerLegBR: [-0.1, 0, 0],
    tail0: [0.38, 0, 0],
    tail1: [0.18, 0, 0],
  };

  const clip = sampleClip(
    "wake",
    2.2,
    36,
    ALL_ACTIVE_BONES,
    (u) => {
      if (u < 0.22) {
        const t = smooth(u / 0.22);
        return {
          rootPos: [0, POSE_SLEEP_ROOT[1] * (1 - t), 0],
          rot: lerpPose(POSE_SLEEP, POSE_STAND, t),
        };
      }
      if (u < 0.46) {
        const t = (u - 0.22) / 0.24;
        const yawn = Math.sin(t * Math.PI);
        return {
          rootPos: [0, yawn * 0.01, 0],
          rot: {
            neck: [-0.22 * yawn, 0, 0],
            head: [-0.18 * yawn, 0, 0],
            jaw: [0.58 * yawn, 0, 0],
            eyelidL: [0.45 * yawn, 0, 0],
            eyelidR: [0.45 * yawn, 0, 0],
            earL: [-0.25 * yawn, 0, -0.14 * yawn],
            earR: [-0.25 * yawn, 0, 0.14 * yawn],
            tail0: [0.18 * yawn, 0, 0],
          },
        };
      }
      if (u < 0.74) {
        const t = (u - 0.46) / 0.28;
        const bow = Math.sin(t * Math.PI);
        const wag = Math.sin(t * Math.PI * 6) * 0.22 * bow;
        const pose = lerpPose(POSE_STAND, playBow, bow);
        pose.tail0 = [(pose.tail0?.[0] ?? 0), wag, 0];
        pose.tail1 = [(pose.tail1?.[0] ?? 0), wag * 1.2, 0];
        return { rootPos: [0, -0.065 * bow, 0], rot: pose };
      }
      if (u < 0.92) {
        const t = (u - 0.74) / 0.18;
        const env = Math.sin(t * Math.PI);
        const sh = Math.sin(t * Math.PI * 10) * env;
        return {
          rootPos: [0, 0, 0],
          rot: {
            spine1: [0, 0, sh * 0.18],
            spine2: [0, 0, -sh * 0.22],
            neck: [0.08 * env, 0, sh * 0.28],
            head: [0.06 * env, 0, sh * 0.34],
            earL: [0, 0, -sh * 0.45],
            earR: [0, 0, -sh * 0.45],
            tail0: [0.15 * env, sh * 0.35, 0],
          },
        };
      }
      return { rootPos: [0, 0, 0], rot: POSE_STAND };
    },
    true,
  );
  return { clip, loop: false, allowLookAt: false, allowBlink: true };
}

/**
 * Exact 4-leg diagonal-pair walk/trot gait calibrated so stance paw world-Z velocity = 0 (no foot sliding!).
 */
function buildWalkClip(reduced: boolean): DogClipMeta {
  if (reduced) return buildIdleClip(true);

  const Hf = 0.365; // front shoulder-to-ground vertical reach
  const Hb = 0.348; // hind hip-to-ground vertical reach
  const halfStep = DOG_WALK_STRIDE * 0.25; // ±0.09 m around neutral during 50% stance -> 0.18 m per half-cycle

  const evalFrontLeg = (phase: number): { up: EulerTuple; lo: EulerTuple; pw: EulerTuple } => {
    const p = ((phase % 1) + 1) % 1;
    if (p < 0.5) {
      // STANCE: paw planted on ground, moves linearly backward from +halfStep to -halfStep
      const s = p * 2; // 0..1
      const zLocal = halfStep * (1 - 2 * s); // +0.09 -> -0.09
      const thUp = Math.asin(Math.max(-0.85, Math.min(0.85, -zLocal / Hf)));
      const kneeFlex = Math.sin(s * Math.PI) * 0.08;
      return {
        up: [thUp - kneeFlex * 0.4, 0, 0],
        lo: [kneeFlex, 0, 0],
        pw: [-thUp - kneeFlex * 0.6, 0, 0],
      };
    }
    // SWING: smooth arc lifting paw cleanly forward from -halfStep back to +halfStep
    const s = (p - 0.5) * 2; // 0..1
    const swingEase = 0.5 - 0.5 * Math.cos(s * Math.PI);
    const zLocal = -halfStep + 2 * halfStep * swingEase;
    const thUp = Math.asin(Math.max(-0.85, Math.min(0.85, -zLocal / Hf)));
    const lift = Math.sin(s * Math.PI);
    return {
      up: [thUp - lift * 0.28, 0, 0],
      lo: [lift * 0.62, 0, 0],
      pw: [lift * 0.22, 0, 0],
    };
  };

  const evalHindLeg = (phase: number): { up: EulerTuple; lo: EulerTuple; pw: EulerTuple } => {
    const p = ((phase % 1) + 1) % 1;
    if (p < 0.5) {
      const s = p * 2;
      const zLocal = halfStep * (1 - 2 * s);
      const thUp = Math.asin(Math.max(-0.85, Math.min(0.85, -zLocal / Hb)));
      const hockFlex = Math.sin(s * Math.PI) * 0.07;
      return {
        up: [thUp + hockFlex * 0.35, 0, 0],
        lo: [-hockFlex, 0, 0],
        pw: [-thUp + hockFlex * 0.65, 0, 0],
      };
    }
    const s = (p - 0.5) * 2;
    const swingEase = 0.5 - 0.5 * Math.cos(s * Math.PI);
    const zLocal = -halfStep + 2 * halfStep * swingEase;
    const thUp = Math.asin(Math.max(-0.85, Math.min(0.85, -zLocal / Hb)));
    const lift = Math.sin(s * Math.PI);
    return {
      up: [thUp - lift * 0.22, 0, 0],
      lo: [-lift * 0.48, 0, 0],
      pw: [lift * 0.35, 0, 0],
    };
  };

  const clip = sampleClip(
    "walk",
    DOG_WALK_CYCLE_S,
    24,
    ALL_ACTIVE_BONES,
    (u) => {
      // Diagonal pairs: (FL + BR) at phase u, (FR + BL) at phase u + 0.5!
      const fl = evalFrontLeg(u);
      const br = evalHindLeg(u);
      const fr = evalFrontLeg(u + 0.5);
      const bl = evalHindLeg(u + 0.5);

      const bob = Math.sin(u * Math.PI * 4) * 0.009;
      const sway = Math.sin(u * Math.PI * 2);

      return {
        rootPos: [0, bob, 0],
        rot: {
          spine0: [bob * 1.4, sway * 0.055, sway * 0.025],
          spine1: [0, -sway * 0.05, 0],
          spine2: [-bob * 1.2, -sway * 0.045, -sway * 0.025],
          neck: [-0.04 + bob * 1.6, sway * 0.04, 0],
          head: [0.04 - bob * 1.8, sway * 0.03, -sway * 0.02],
          earL: [bob * 2.5, 0, -bob * 2.2],
          earR: [bob * 2.5, 0, bob * 2.2],
          upperLegFL: fl.up,
          lowerLegFL: fl.lo,
          pawFL: fl.pw,
          upperLegFR: fr.up,
          lowerLegFR: fr.lo,
          pawFR: fr.pw,
          upperLegBL: bl.up,
          lowerLegBL: bl.lo,
          pawBL: bl.pw,
          upperLegBR: br.up,
          lowerLegBR: br.lo,
          pawBR: br.pw,
          tail0: [0.16, sway * 0.26, sway * 0.08],
          tail1: [0.08, sway * 0.32, sway * 0.1],
          tail2: [0, sway * 0.28, 0],
        },
      };
    },
    true,
  );
  return { clip, loop: true, allowLookAt: true, allowBlink: true };
}

function buildSitClip(reduced: boolean): DogClipMeta {
  const clip = sampleClip(
    "sit",
    reduced ? 0.25 : 0.55,
    reduced ? 2 : 12,
    ALL_ACTIVE_BONES,
    (u) => {
      const t = smooth(u);
      return {
        rootPos: [POSE_SIT_ROOT[0] * t, POSE_SIT_ROOT[1] * t, POSE_SIT_ROOT[2] * t],
        rot: lerpPose(POSE_STAND, POSE_SIT, t),
      };
    },
    true,
  );
  return { clip, loop: false, allowLookAt: true, allowBlink: true };
}

function buildStandClip(reduced: boolean): DogClipMeta {
  const clip = sampleClip(
    "stand",
    reduced ? 0.25 : 0.5,
    reduced ? 2 : 12,
    ALL_ACTIVE_BONES,
    (u) => {
      const t = smooth(u);
      return {
        rootPos: [POSE_SIT_ROOT[0] * (1 - t), POSE_SIT_ROOT[1] * (1 - t), POSE_SIT_ROOT[2] * (1 - t)],
        rot: lerpPose(POSE_SIT, POSE_STAND, t),
      };
    },
    true,
  );
  return { clip, loop: false, allowLookAt: true, allowBlink: true };
}

function buildWorkClip(reduced: boolean): DogClipMeta {
  const clip = sampleClip(
    "work",
    2.4,
    reduced ? 2 : 30,
    ALL_ACTIVE_BONES,
    (u) => {
      const typeL = reduced ? 0 : Math.max(0, Math.sin(u * Math.PI * 12));
      const typeR = reduced ? 0 : Math.max(0, Math.sin(u * Math.PI * 12 + Math.PI));
      // Occasional cute "thinking" head tilt around u = 0.55..0.85
      const thinkWin = !reduced && u > 0.52 && u < 0.88 ? Math.sin(((u - 0.52) / 0.36) * Math.PI) : 0;
      const wag = reduced ? 0 : Math.sin(u * Math.PI * 4) * 0.14;

      return {
        rootPos: [POSE_SIT_ROOT[0], POSE_SIT_ROOT[1] + 0.015, POSE_SIT_ROOT[2]],
        rot: {
          ...POSE_SIT,
          spine2: [0.28, 0, 0],
          neck: [0.16, 0, 0],
          head: [0.18 - thinkWin * 0.06, thinkWin * 0.1, thinkWin * 0.26],
          earL: [0.06, 0, 0.12 + thinkWin * 0.14],
          earR: [0.06, 0, -0.12 - thinkWin * 0.06],
          // Front legs raised cleanly to desk/keyboard height typing alternately!
          upperLegFL: [-0.82 - typeL * 0.16, 0, 0.06],
          lowerLegFL: [0.46 + typeL * 0.2, 0, 0],
          pawFL: [0.42 - typeL * 0.26, 0, 0],
          upperLegFR: [-0.82 - typeR * 0.16, 0, -0.06],
          lowerLegFR: [0.46 + typeR * 0.2, 0, 0],
          pawFR: [0.42 - typeR * 0.26, 0, 0],
          tail0: [-0.45, wag, 0],
          tail1: [-0.2, wag * 1.25, 0],
        },
      };
    },
    true,
  );
  return { clip, loop: true, allowLookAt: true, allowBlink: true };
}

function buildDoneClip(reduced: boolean): DogClipMeta {
  if (reduced) {
    // Reduced-motion: happy proud standing pose, perked ears & bright lifted head, no spin/hop
    const clip = sampleClip(
      "done",
      0.4,
      2,
      ALL_ACTIVE_BONES,
      () => ({
        rootPos: [0, 0, 0],
        rot: {
          neck: [-0.14, 0, 0],
          head: [-0.12, 0, 0.08],
          earL: [0.08, 0, 0.22],
          earR: [0.08, 0, -0.22],
          tail0: [0.36, 0.18, 0],
          tail1: [0.16, 0.22, 0],
        },
      }),
      true,
    );
    return { clip, loop: false, allowLookAt: true, allowBlink: true };
  }

  // Celebratory done sequence (2.1 s):
  // 0.00..0.14: crouch anticipation
  // 0.14..0.64: energetic 360-degree happy spin + hop!
  // 0.64..0.92: triumphant landing + short joyful bark pose + super-fast tail wag
  // 0.92..1.00: settle into proud standing
  const clip = sampleClip(
    "done",
    2.1,
    36,
    ALL_ACTIVE_BONES,
    (u) => {
      const wag = Math.sin(u * Math.PI * 22);
      let rootY = 0;
      let spinY = 0;
      let crouch = 0;
      let hop = 0;
      let bark = 0;

      if (u < 0.14) {
        crouch = Math.sin((u / 0.14) * Math.PI);
        rootY = -0.045 * crouch;
      } else if (u < 0.64) {
        const t = (u - 0.14) / 0.5;
        hop = Math.sin(t * Math.PI);
        rootY = hop * 0.14;
        spinY = smooth(t) * Math.PI * 2;
      } else if (u < 0.9) {
        const t = (u - 0.64) / 0.26;
        bark = Math.sin(t * Math.PI);
        rootY = Math.sin(t * Math.PI) * 0.02;
      }

      return {
        rootPos: [0, rootY, 0],
        rot: {
          root: [0, spinY, 0],
          spine0: [crouch * 0.18 - hop * 0.14, 0, 0],
          spine2: [-crouch * 0.12 - hop * 0.16, 0, 0],
          neck: [-0.14 - bark * 0.22 - hop * 0.12, 0, 0],
          head: [-0.12 - bark * 0.18, 0, 0],
          jaw: [bark * 0.44, 0, 0],
          earL: [0.12 + hop * 0.2, 0, 0.22],
          earR: [0.12 + hop * 0.2, 0, -0.22],
          upperLegFL: [-hop * 0.45 + crouch * 0.25, 0, 0],
          lowerLegFL: [hop * 0.65 - crouch * 0.35, 0, 0],
          upperLegFR: [-hop * 0.45 + crouch * 0.25, 0, 0],
          lowerLegFR: [hop * 0.65 - crouch * 0.35, 0, 0],
          upperLegBL: [hop * 0.38 - crouch * 0.25, 0, 0],
          lowerLegBL: [-hop * 0.42 + crouch * 0.3, 0, 0],
          upperLegBR: [hop * 0.38 - crouch * 0.25, 0, 0],
          lowerLegBR: [-hop * 0.42 + crouch * 0.3, 0, 0],
          tail0: [0.35, wag * 0.42, wag * 0.14],
          tail1: [0.16, wag * 0.48, wag * 0.14],
          tail2: [0.08, wag * 0.44, 0],
        },
      };
    },
    true,
  );
  return { clip, loop: false, allowLookAt: false, allowBlink: true };
}

function buildBlockedClip(reduced: boolean): DogClipMeta {
  const clip = sampleClip(
    "blocked",
    2.6,
    reduced ? 2 : 20,
    ALL_ACTIVE_BONES,
    (u) => {
      const s = reduced ? 0 : Math.sin(u * Math.PI * 2);
      const whine = !reduced && u > 0.35 && u < 0.65 ? Math.sin(((u - 0.35) / 0.3) * Math.PI) : 0;
      return {
        rootPos: [...POSE_SIT_ROOT],
        rot: {
          ...POSE_SIT,
          neck: [0.22 + whine * 0.06, 0, 0.06],
          head: [0.1 + whine * 0.05, 0.08, 0.34 + s * 0.05], // curious head tilt!
          jaw: [whine * 0.16, 0, 0],
          browL: [-0.25, 0, 0.14],
          browR: [-0.25, 0, -0.14],
          earL: [0.08, 0, 0.2],
          earR: [-0.14, 0, 0.18],
          tail0: [-0.62, s * 0.06, 0],
          tail1: [-0.28, s * 0.08, 0],
        },
      };
    },
    true,
  );
  return { clip, loop: true, allowLookAt: true, allowBlink: true };
}

function buildFailedClip(reduced: boolean): DogClipMeta {
  const clip = sampleClip(
    "failed",
    3.0,
    reduced ? 2 : 16,
    ALL_ACTIVE_BONES,
    (u) => {
      const breath = reduced ? 0 : Math.sin(u * Math.PI * 2);
      return {
        rootPos: [POSE_FAILED_ROOT[0], POSE_FAILED_ROOT[1] + breath * 0.005, POSE_FAILED_ROOT[2]],
        rot: {
          ...POSE_FAILED,
          spine1: [POSE_FAILED.spine1![0] + breath * 0.028, 0, 0],
          spine2: [POSE_FAILED.spine2![0] - breath * 0.022, 0, 0],
        },
      };
    },
    true,
  );
  return { clip, loop: true, allowLookAt: false, allowBlink: true };
}

function buildIdleLookAroundClip(reduced: boolean): DogClipMeta {
  if (reduced) return buildIdleClip(true);
  const clip = sampleClip(
    "idle_lookAround",
    2.2,
    20,
    ALL_ACTIVE_BONES,
    (u) => {
      // Smoothly glance left -> right -> center
      const look = Math.sin(u * Math.PI * 2) * Math.sin(u * Math.PI);
      return {
        rootPos: [0, 0, 0],
        rot: {
          neck: [-0.04, look * 0.24, 0],
          head: [-0.03, look * 0.36, -look * 0.08],
          earL: [0.06, 0, 0.14 + Math.max(0, look) * 0.1],
          earR: [0.06, 0, -0.14 - Math.max(0, -look) * 0.1],
          tail0: [0.1, look * 0.15, 0],
        },
      };
    },
    true,
  );
  return { clip, loop: false, allowLookAt: false, allowBlink: true };
}

function buildIdleEarScratchClip(reduced: boolean): DogClipMeta {
  if (reduced) return buildIdleClip(true);
  const clip = sampleClip(
    "idle_earScratch",
    2.0,
    24,
    ALL_ACTIVE_BONES,
    (u) => {
      const enter = u < 0.22 ? smooth(u / 0.22) : u > 0.78 ? smooth((1 - u) / 0.22) : 1;
      const scr = u > 0.22 && u < 0.78 ? Math.sin(((u - 0.22) / 0.56) * Math.PI * 10) : 0;
      const base = lerpPose(POSE_STAND, POSE_SIT, enter * 0.85);
      return {
        rootPos: [0, POSE_SIT_ROOT[1] * 0.85 * enter, 0],
        rot: {
          ...base,
          neck: [0.22 * enter, -0.22 * enter, -0.26 * enter],
          head: [0.16 * enter, -0.18 * enter, -0.32 * enter],
          earR: [-0.12 * enter, 0, 0.28 * enter + scr * 0.12],
          upperLegBR: [-1.35 * enter + scr * 0.18, -0.22 * enter, -0.24 * enter],
          lowerLegBR: [0.55 * enter - scr * 0.25, 0, 0],
          pawBR: [0.25 * enter, 0, 0],
        },
      };
    },
    true,
  );
  return { clip, loop: false, allowLookAt: false, allowBlink: true };
}

function buildIdleSniffClip(reduced: boolean): DogClipMeta {
  if (reduced) return buildIdleClip(true);
  const clip = sampleClip(
    "idle_sniff",
    1.9,
    22,
    ALL_ACTIVE_BONES,
    (u) => {
      const dip = u < 0.2 ? smooth(u / 0.2) : u > 0.8 ? smooth((1 - u) / 0.2) : 1;
      const scan = Math.sin(u * Math.PI * 4) * dip;
      const bob = Math.sin(u * Math.PI * 14) * dip;
      return {
        rootPos: [0, -0.025 * dip, 0],
        rot: {
          spine2: [0.14 * dip, 0, 0],
          neck: [0.52 * dip, scan * 0.22, 0],
          head: [0.34 * dip + bob * 0.05, scan * 0.18, 0],
          earL: [0.18 * dip, 0, -0.08 * dip],
          earR: [0.18 * dip, 0, 0.08 * dip],
          tail0: [0.2 * dip, scan * 0.18, 0],
        },
      };
    },
    true,
  );
  return { clip, loop: false, allowLookAt: false, allowBlink: true };
}

function buildIdleYawnClip(reduced: boolean): DogClipMeta {
  if (reduced) return buildIdleClip(true);
  const clip = sampleClip(
    "idle_yawn",
    2.1,
    22,
    ALL_ACTIVE_BONES,
    (u) => {
      const env = Math.sin(u * Math.PI);
      const wide = smooth(Math.min(1, env * 1.35));
      return {
        rootPos: [0, 0.008 * wide, 0],
        rot: {
          neck: [-0.2 * wide, 0, 0],
          head: [-0.16 * wide, 0, 0],
          jaw: [0.62 * wide, 0, 0],
          eyelidL: [0.55 * wide, 0, 0],
          eyelidR: [0.55 * wide, 0, 0],
          earL: [-0.3 * wide, 0, -0.18 * wide],
          earR: [-0.3 * wide, 0, 0.18 * wide],
          tail0: [0.14 * wide, 0, 0],
        },
      };
    },
    true,
  );
  return { clip, loop: false, allowLookAt: false, allowBlink: false };
}

function buildIdleShiftClip(reduced: boolean): DogClipMeta {
  if (reduced) return buildIdleClip(true);
  const clip = sampleClip(
    "idle_shift",
    1.8,
    18,
    ALL_ACTIVE_BONES,
    (u) => {
      const sway = Math.sin(u * Math.PI * 2) * Math.sin(u * Math.PI);
      const stepL = u > 0.2 && u < 0.5 ? Math.sin(((u - 0.2) / 0.3) * Math.PI) : 0;
      const stepR = u > 0.52 && u < 0.82 ? Math.sin(((u - 0.52) / 0.3) * Math.PI) : 0;
      return {
        rootPos: [sway * 0.015, 0, 0],
        rot: {
          spine1: [0, sway * 0.1, sway * 0.05],
          spine2: [0, -sway * 0.08, -sway * 0.04],
          upperLegFL: [-stepL * 0.24, 0, 0],
          lowerLegFL: [stepL * 0.36, 0, 0],
          upperLegFR: [-stepR * 0.24, 0, 0],
          lowerLegFR: [stepR * 0.36, 0, 0],
          tail0: [0.12, sway * 0.28, 0],
          tail1: [0.06, sway * 0.32, 0],
        },
      };
    },
    true,
  );
  return { clip, loop: false, allowLookAt: true, allowBlink: true };
}

function buildHoverClip(reduced: boolean): DogClipMeta {
  const clip = sampleClip(
    "hover",
    1.4,
    reduced ? 2 : 16,
    ALL_ACTIVE_BONES,
    (u) => {
      const wag = reduced ? 0.12 : Math.sin(u * Math.PI * 6) * 0.34;
      return {
        rootPos: [0, reduced ? 0 : Math.abs(Math.sin(u * Math.PI * 2)) * 0.006, 0],
        rot: {
          neck: [-0.14, 0, 0],
          head: [-0.08, 0, 0.08],
          eyelidL: [-0.14, 0, 0],
          eyelidR: [-0.14, 0, 0],
          earL: [0.14, 0, 0.26],
          earR: [0.14, 0, -0.26],
          tail0: [0.3, wag, wag * 0.3],
          tail1: [0.14, wag * 1.2, wag * 0.3],
          tail2: [0.06, wag * 1.1, 0],
        },
      };
    },
    true,
  );
  return { clip, loop: true, allowLookAt: true, allowBlink: true };
}

function buildClickClip(reduced: boolean): DogClipMeta {
  const clip = sampleClip(
    "click",
    reduced ? 0.35 : 0.9,
    reduced ? 2 : 14,
    ALL_ACTIVE_BONES,
    (u) => {
      const nod = reduced ? 0.6 : Math.sin(u * Math.PI * 2) * Math.sin(u * Math.PI);
      const tilt = Math.sin(u * Math.PI);
      const wag = reduced ? 0.16 : Math.sin(u * Math.PI * 10) * 0.42 * tilt;
      return {
        rootPos: [0, reduced ? 0 : tilt * 0.018, 0],
        rot: {
          neck: [-0.12 * tilt + nod * 0.14, 0, 0],
          head: [nod * 0.24, 0, tilt * 0.22],
          earL: [0.14 * tilt, 0, 0.24 * tilt],
          earR: [0.14 * tilt, 0, -0.24 * tilt],
          tail0: [0.34 * tilt, wag, 0],
          tail1: [0.18 * tilt, wag * 1.2, 0],
        },
      };
    },
    true,
  );
  return { clip, loop: false, allowLookAt: true, allowBlink: true };
}

const fullLibraryCache = new Map<boolean, Record<DogClipName, DogClipMeta>>();

/**
 * Returns the cached complete Dog v2 AnimationClip library (shared cleanly across all dogs!).
 */
export function getDogClipLibrary(reducedMotion = false): Record<DogClipName, DogClipMeta> {
  const cached = fullLibraryCache.get(reducedMotion);
  if (cached) return cached;

  const lib: Record<DogClipName, DogClipMeta> = {
    idle: buildIdleClip(reducedMotion),
    sleep: buildSleepClip(reducedMotion),
    wake: buildWakeClip(reducedMotion),
    walk: buildWalkClip(reducedMotion),
    sit: buildSitClip(reducedMotion),
    stand: buildStandClip(reducedMotion),
    work: buildWorkClip(reducedMotion),
    done: buildDoneClip(reducedMotion),
    blocked: buildBlockedClip(reducedMotion),
    failed: buildFailedClip(reducedMotion),
    idle_lookAround: buildIdleLookAroundClip(reducedMotion),
    idle_earScratch: buildIdleEarScratchClip(reducedMotion),
    idle_sniff: buildIdleSniffClip(reducedMotion),
    idle_yawn: buildIdleYawnClip(reducedMotion),
    idle_shift: buildIdleShiftClip(reducedMotion),
    hover: buildHoverClip(reducedMotion),
    click: buildClickClip(reducedMotion),
  };

  fullLibraryCache.set(reducedMotion, lib);
  return lib;
}
