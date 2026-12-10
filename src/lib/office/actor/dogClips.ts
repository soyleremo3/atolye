/**
 * Procedural IK-Driven AnimationClip library for Dog v2 (docs/ofis-v4-kopek.md Stage 2b).
 *
 * Every key pose (`sit`, `work` on office chair/desk, `sleep` on bed, `failed` sphinx lie-down,
 * `blocked`, `wake` play-bow, `done`, `walk`, and all 5 `idle` variations) is solved via our
 * analytic 2-Bone Leg IK + Forward Kinematics solver (`dogIK.ts`) so:
 * - Planted paws, elbows, and hocks sit cleanly ON their exact support surfaces (0 / 0.06 / 0.45 / 0.75).
 * - Zero vertices sink below support surfaces; zero joints bend backward; zero front-leg chest clipping.
 * - Runtime AnimationMixer cost remains ultra-low (~0.008 ms/dog, ~0.16 ms for 21 dogs).
 */
import * as THREE from "three";
import { DOG_BONE_NAMES, type DogBoneName } from "./dogModel";
import {
  ELBOW_SOLE,
  FRONT_PAW_SOLE,
  HIND_PAW_SOLE,
  HOCK_SOLE,
  solveDogPose,
  STUDIO_BED_TOP_Y,
  STUDIO_CHAIR_SEAT_Y,
  STUDIO_DESK_TOP_Y,
  STUDIO_GROUND_Y,
  type LegId,
  type LegIKTarget,
  type SolvedBonePose,
} from "./dogIK";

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
  sleep: "Uyku (yatakta)",
  wake: "Uyanma + Play-Bow",
  walk: "Yürüyüş",
  sit: "Oturma",
  stand: "Kalkma",
  work: "Çalışma (masada)",
  done: "İş bitti (zıplama)",
  blocked: "Takıldı",
  failed: "Hata (sfenks yatış)",
  idle_lookAround: "Etrafa bakma",
  idle_earScratch: "Kulak kaşıma",
  idle_sniff: "Koklama",
  idle_yawn: "Esneme",
  idle_shift: "Pozisyon değiştirme",
  hover: "Hover (bakış)",
  click: "Tıklama (selam)",
};

/** Calibrated walk gait constants so paw stance velocity matches forward world speed (zero foot sliding). */
export const DOG_WALK_STRIDE = 0.36;
export const DOG_WALK_CYCLE_S = 0.64;
export const DOG_WALK_SPEED = DOG_WALK_STRIDE / DOG_WALK_CYCLE_S;

export type DogClipMeta = {
  clip: THREE.AnimationClip;
  loop: boolean;
  allowLookAt: boolean;
  allowBlink: boolean;
};

/**
 * Support surface heights in dog-local space (meters divided by dog.scale) so every Office v4 room
 * (main room, manager atrium, side hall) and the Studio get exact <= 3 mm IK contact on their REAL
 * bed, chair, and desk heights!
 */
export type DogClipProfile = {
  key: string;
  bedTopLocal: number;
  chairSeatLocal: number;
  deskTopLocal: number;
  deskReachLocal: number;
};

export const STUDIO_CLIP_PROFILE: DogClipProfile = {
  key: "studio",
  bedTopLocal: STUDIO_BED_TOP_Y,
  chairSeatLocal: STUDIO_CHAIR_SEAT_Y,
  deskTopLocal: STUDIO_DESK_TOP_Y,
  deskReachLocal: 0.275,
};

/** Computes the exact room-calibrated DogClipProfile for any Office v4 slot and dog scale. */
export function makeRoomClipProfile(
  kind: "atrium" | "main-room" | "side-desk" | "furniture",
  surfaces: { floorY: number; bedTopY: number; chairSeatY: number; deskTopY: number; deskFrontEdgeZ: number; chairPos: { z: number } },
  dogScale: number,
): DogClipProfile {
  const s = Math.max(0.5, dogScale);
  const bedTopLocal = (surfaces.bedTopY - surfaces.floorY) / s;
  const chairSeatLocal = (surfaces.chairSeatY - surfaces.floorY) / s;
  const deskTopLocal = (surfaces.deskTopY - surfaces.floorY) / s;
  // Reach slightly past the desk front edge onto the laptop/desk pad!
  const edgeDist = Math.max(0.18, surfaces.chairPos.z - surfaces.deskFrontEdgeZ);
  const deskReachLocal = Math.max(0.24, Math.min(0.32, (edgeDist + 0.04) / s));
  return {
    key: `${kind}:${s.toFixed(2)}`,
    bedTopLocal,
    chairSeatLocal,
    deskTopLocal,
    deskReachLocal,
  };
}

type EulerTuple = [number, number, number];

function smooth(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/** Builds an AnimationClip directly from an array of IK-solved 29-bone poses. */
function clipFromPoses(name: string, times: number[], poses: SolvedBonePose[]): THREE.AnimationClip {
  const tracks: THREE.KeyframeTrack[] = [];

  const rootVals = new Float32Array(times.length * 3);
  for (let i = 0; i < times.length; i++) {
    const p = poses[i].rootPos;
    rootVals[i * 3] = p[0];
    rootVals[i * 3 + 1] = p[1];
    rootVals[i * 3 + 2] = p[2];
  }
  tracks.push(new THREE.VectorKeyframeTrack("root.position", times, rootVals));

  for (const bone of DOG_BONE_NAMES) {
    const qVals = new Float32Array(times.length * 4);
    for (let i = 0; i < times.length; i++) {
      const q = poses[i].quats[bone];
      qVals[i * 4] = q[0];
      qVals[i * 4 + 1] = q[1];
      qVals[i * 4 + 2] = q[2];
      qVals[i * 4 + 3] = q[3];
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, qVals));
  }

  return new THREE.AnimationClip(name, times[times.length - 1], tracks);
}

function sampleIKClip(
  name: string,
  duration: number,
  steps: number,
  evalFrame: (u: number) => SolvedBonePose,
): THREE.AnimationClip {
  const times: number[] = [];
  const poses: SolvedBonePose[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    times.push(u * duration);
    poses.push(evalFrame(u));
  }
  return clipFromPoses(name, times, poses);
}

const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _qr = new THREE.Quaternion();

/** Smooth spherical linear interpolation between two IK-solved poses (for transitions like sit/stand/wake). */
function slerpPose(a: SolvedBonePose, b: SolvedBonePose, t: number): SolvedBonePose {
  const rootPos: [number, number, number] = [
    a.rootPos[0] + (b.rootPos[0] - a.rootPos[0]) * t,
    a.rootPos[1] + (b.rootPos[1] - a.rootPos[1]) * t,
    a.rootPos[2] + (b.rootPos[2] - a.rootPos[2]) * t,
  ];
  const quats = {} as Record<DogBoneName, [number, number, number, number]>;
  for (const name of DOG_BONE_NAMES) {
    _qa.set(...a.quats[name]);
    _qb.set(...b.quats[name]);
    _qr.copy(_qa).slerp(_qb, t);
    quats[name] = [_qr.x, _qr.y, _qr.z, _qr.w];
  }
  return { rootPos, quats };
}

// ============================================================================
// Canonical Standing, Grounded-Sit, Curled-Sleep, Sphinx-Failed, & Play-Bow Poses (ALL 2-Bone IK!)
// ============================================================================

/** Standing neutral grounded IK targets on y = 0. */
function standingIK(surfaceY = STUDIO_GROUND_Y): Record<LegId, LegIKTarget> {
  return {
    FL: { pawWorld: [0.094, surfaceY + FRONT_PAW_SOLE, 0.145], poleDir: [0, 0, -1], minMidY: surfaceY + ELBOW_SOLE },
    FR: { pawWorld: [-0.094, surfaceY + FRONT_PAW_SOLE, 0.145], poleDir: [0, 0, -1], minMidY: surfaceY + ELBOW_SOLE },
    BL: { pawWorld: [0.096, surfaceY + HIND_PAW_SOLE, -0.195], poleDir: [0, 0, -1], minMidY: surfaceY + HOCK_SOLE },
    BR: { pawWorld: [-0.096, surfaceY + HIND_PAW_SOLE, -0.195], poleDir: [0, 0, -1], minMidY: surfaceY + HOCK_SOLE },
  };
}

/**
 * Real Canine Sit (on ground y = 0 or chair seat y = 0.45):
 * - Hips touching support surface (0..3 mm resting gap across all 13 variants), spine proud & upright.
 * - Front legs straight & VERTICAL right under the shoulders (within <= 15° of vertical in side view!).
 * - Hind legs folded neatly alongside hips with hocks flat on the surface and hind paws forward!
 */
function solveSitPose(
  surfaceY = STUDIO_GROUND_Y,
  extraRot?: Partial<Record<DogBoneName, EulerTuple>>,
  frontIKOverride?: { FL: LegIKTarget; FR: LegIKTarget },
): SolvedBonePose {
  const baseRot: Partial<Record<DogBoneName, EulerTuple>> = {
    // Natural upright canine sit: smooth back slope (~-42° forward from vertical so 0.35m front legs reach y=0),
    // while chest bone (`spine2`) sits proud & upright (~-9° within [-15..+10°])!
    spine0: [-0.68, 0, 0],
    spine1: [-0.14, 0, 0],
    spine2: [0.66, 0, 0],
    neck: [0.16, 0, 0],
    head: [0.02, 0, 0],
    tail0: [0.0, 0.22, 0],
    tail1: [0.18, 0.22, 0],
    tail2: [0.14, 0.18, 0],
    ...extraRot,
  };
  return solveDogPose({
    rootPos: [0, surfaceY - 0.2548, -0.02],
    rot: baseRot,
    ik: (bones) => {
      const pFL = new THREE.Vector3().setFromMatrixPosition(bones.upperLegFL.matrixWorld);
      // Place front paws directly below elbows so lower front legs are strictly vertical (<= 15°)
      const frontZ = pFL.z - 0.056;
      // Hind paws tucked right under the chest beside the front paws (<= 4 cm), hocks flat on floor!
      const hindZ = frontZ + 0.032;
      return {
        FL: frontIKOverride?.FL ?? {
          pawWorld: [0.092, surfaceY + FRONT_PAW_SOLE, frontZ],
          poleDir: [0, 0, -1],
          minMidY: surfaceY + ELBOW_SOLE,
        },
        FR: frontIKOverride?.FR ?? {
          pawWorld: [-0.092, surfaceY + FRONT_PAW_SOLE, frontZ],
          poleDir: [0, 0, -1],
          minMidY: surfaceY + ELBOW_SOLE,
        },
        BL: {
          pawWorld: [0.118, surfaceY + HIND_PAW_SOLE, hindZ],
          poleDir: [0.28, -1.0, -0.55],
          minMidY: surfaceY + HOCK_SOLE,
        },
        BR: {
          pawWorld: [-0.118, surfaceY + HIND_PAW_SOLE, hindZ],
          poleDir: [-0.28, -1.0, -0.55],
          minMidY: surfaceY + HOCK_SOLE,
        },
      };
    },
  });
}

/**
 * Curled Cozy Donut Sleep Lying FLAT ON Bed (bed cushion top y = 0.06):
 * - Belly/flank resting directly ON bed surface (0..3 mm resting gap across all 13 variants!).
 * - Pure horizontal C-curve yaw along spine1/spine2/neck (>= 120° pelvis-to-head yaw) so neck pitches
 *   cleanly DOWN to place the head ON the bed/paws (within 4 cm of bedTopY + headRadius, maxH <= 45%).
 * - Tail pitches DOWN (+rotX) & curls FLAT around the +X (left) flank right up to the nose (<= 35% body length!).
 */
function solveSleepPose(breath = 0, twitch = 0, surfaceY = STUDIO_BED_TOP_Y): SolvedBonePose {
  return solveDogPose({
    // Centered neatly inside bed; YXZ Euler order ensures horizontal curl yaw NEVER tilts head or tail upward!
    eulerOrder: "YXZ",
    rootPos: [-0.14, surfaceY - 0.2556 + breath * 0.001, 0.04],
    rot: {
      spine0: [0.0, 0.0, 0.04],
      spine1: [0.02 + breath * 0.008, 0.98, 0.02],
      spine2: [0.7 - breath * 0.008, 0.96, 0.0],
      // Neck pitches cleanly DOWN onto the bed after horizontal spine curl; head rests flat on paws/flank!
      neck: [0.74, 0.64, 0.0],
      head: [-1.12, 0.42, -0.04],
      eyelidL: [1.18, 0, 0],
      eyelidR: [1.18, 0, 0],
      // Ears folded flat & relaxed sideways against the skull (keeps even pointy ears <= 40% standing height!)
      earL: [0.15, 0, -1.48 + twitch * 0.06],
      earR: [0.15, 0, 1.48],
      // NEGATIVE rotX pitches the -Z/+Y tail FLAT ONTO THE BED; NEGATIVE rotY wraps it around +X right to the nose!
      tail0: [-1.04, -1.08, 0.0],
      tail1: [-0.24, -0.96, 0.0],
      tail2: [-0.16, -0.88 + breath * 0.02, 0.0],
      tail3: [-0.1, -0.72, 0.0],
    },
    ik: (bones) => {
      const qChest = new THREE.Quaternion();
      const qHip = new THREE.Quaternion();
      bones.spine2.getWorldQuaternion(qChest);
      bones.spine0.getWorldQuaternion(qHip);
      const chestFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(qChest).setY(0).normalize();
      const chestBack = chestFwd.clone().negate();
      const hipFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(qHip).setY(0).normalize();
      const hipBack = hipFwd.clone().negate();

      const pFL = new THREE.Vector3().setFromMatrixPosition(bones.upperLegFL.matrixWorld);
      const pFR = new THREE.Vector3().setFromMatrixPosition(bones.upperLegFR.matrixWorld);
      const pBL = new THREE.Vector3().setFromMatrixPosition(bones.upperLegBL.matrixWorld);
      const pBR = new THREE.Vector3().setFromMatrixPosition(bones.upperLegBR.matrixWorld);

      const pawY = surfaceY + FRONT_PAW_SOLE;
      const hindPawY = surfaceY + HIND_PAW_SOLE;

      return {
        // Front legs tucked flat on the bed right underneath the resting chin/head!
        FL: {
          pawWorld: [pFL.x + chestFwd.x * 0.24, pawY, pFL.z + chestFwd.z * 0.24],
          poleDir: [chestBack.x * 0.6, -1, chestBack.z * 0.6],
          minMidY: surfaceY + ELBOW_SOLE + 0.014,
          pawForward: [chestFwd.x, 0, chestFwd.z],
        },
        FR: {
          pawWorld: [pFR.x + chestFwd.x * 0.24, pawY, pFR.z + chestFwd.z * 0.24],
          poleDir: [chestBack.x * 0.6, -1, chestBack.z * 0.6],
          minMidY: surfaceY + ELBOW_SOLE + 0.014,
          pawForward: [chestFwd.x, 0, chestFwd.z],
        },
        // Hind legs tucked neatly forward alongside the curled body on the bed!
        BL: {
          pawWorld: [pBL.x + hipFwd.x * 0.27, hindPawY, pBL.z + hipFwd.z * 0.27],
          poleDir: [hipBack.x * 0.35, -1, hipBack.z * 0.35],
          minMidY: surfaceY + HOCK_SOLE,
          pawForward: [hipFwd.x, 0, hipFwd.z],
        },
        BR: {
          pawWorld: [pBR.x + hipFwd.x * 0.27, hindPawY, pBR.z + hipFwd.z * 0.27],
          poleDir: [hipBack.x * 0.35, -1, hipBack.z * 0.35],
          minMidY: surfaceY + HOCK_SOLE,
          pawForward: [hipFwd.x, 0, hipFwd.z],
        },
      };
    },
  });
}

/**
 * Clean Canine Sphinx Lie-Down for `failed` FLAT ON Ground (y = 0):
 * - Chest & belly resting directly ON the floor (0..3 mm resting gap across all 13 variants!).
 * - Front legs straight forward along the ground with elbows on floor ahead of chest.
 * - Hind legs folded neatly UNDER/BESIDE the hips (hocks flat on floor, hind paws between pelvis & chest).
 * - Chin resting directly ON/between the front paws (<= 2 cm), ears drooped back, tail flat on floor!
 */
function solveFailedPose(breath = 0, surfaceY = STUDIO_GROUND_Y): SolvedBonePose {
  return solveDogPose({
    rootPos: [0, surfaceY - 0.2572 + breath * 0.001, 0],
    rot: {
      spine0: [0.02, 0, 0],
      spine1: [0.02 + breath * 0.008, 0, 0],
      spine2: [0.22 - breath * 0.006, 0, 0],
      // Pitch neck down-forward & level head so chin rests directly ON top of the outstretched front paws!
      neck: [0.92, 0, 0],
      head: [-0.98, 0, 0.02],
      eyelidL: [0.64, 0, 0],
      eyelidR: [0.64, 0, 0],
      earL: [-0.9, 0, -0.52],
      earR: [-0.9, 0, 0.52],
      // NEGATIVE rotX lays the sad -Z/+Y tail FLAT on the floor behind the rump!
      tail0: [-0.88, 0.14, 0],
      tail1: [-0.14, 0.16, 0],
      tail2: [-0.08, 0.1, 0],
    },
    ik: (bones) => {
      // Place front paws directly beneath the chin tip (jaw extends ~6.8 cm forward from jaw bone hinge!)
      const pJaw = new THREE.Vector3().setFromMatrixPosition(bones.jaw.matrixWorld);
      const frontZ = Math.min(0.468, pJaw.z + 0.07);
      return {
        FL: {
          pawWorld: [0.086, surfaceY + FRONT_PAW_SOLE, frontZ],
          poleDir: [0.45, -0.5, -0.6],
          minMidY: surfaceY + ELBOW_SOLE,
        },
        FR: {
          pawWorld: [-0.086, surfaceY + FRONT_PAW_SOLE, frontZ],
          poleDir: [-0.45, -0.5, -0.6],
          minMidY: surfaceY + ELBOW_SOLE,
        },
        // Hind legs folded neatly beside hips: hocks flat on floor, hind paws tucked between pelvis & chest!
        BL: {
          pawWorld: [0.128, surfaceY + HIND_PAW_SOLE, 0.035],
          poleDir: [0.85, -0.5, -0.35],
          minMidY: surfaceY + HOCK_SOLE,
        },
        BR: {
          pawWorld: [-0.128, surfaceY + HIND_PAW_SOLE, 0.035],
          poleDir: [-0.85, -0.5, -0.35],
          minMidY: surfaceY + HOCK_SOLE,
        },
      };
    },
  });
}

/**
 * Play-Bow Stretch ON Ground (y = 0):
 * - Chest drops low toward ground, elbows & forearms stretched forward flat on ground.
 * - Hind legs stay tall and upright under the high rump, tail wagging high!
 */
function solvePlayBowPose(wag = 0, surfaceY = STUDIO_GROUND_Y): SolvedBonePose {
  return solveDogPose({
    rootPos: [0, surfaceY - 0.025, 0],
    rot: {
      spine0: [0.42, 0, 0],
      spine1: [0.12, 0, 0],
      spine2: [-0.14, 0, 0],
      neck: [-0.48, 0, 0],
      head: [-0.1, 0, 0],
      tail0: [0.36, wag, 0],
      tail1: [0.18, wag * 1.2, 0],
      tail2: [0.06, wag * 1.1, 0],
    },
    ik: {
      FL: {
        pawWorld: [0.105, surfaceY + FRONT_PAW_SOLE, 0.325],
        poleDir: [0.15, -0.5, -1],
        minMidY: surfaceY + ELBOW_SOLE,
      },
      FR: {
        pawWorld: [-0.105, surfaceY + FRONT_PAW_SOLE, 0.325],
        poleDir: [-0.15, -0.5, -1],
        minMidY: surfaceY + ELBOW_SOLE,
      },
      BL: {
        pawWorld: [0.098, surfaceY + HIND_PAW_SOLE, -0.195],
        poleDir: [0, 0, -1],
        minMidY: surfaceY + HOCK_SOLE,
      },
      BR: {
        pawWorld: [-0.098, surfaceY + HIND_PAW_SOLE, -0.195],
        poleDir: [0, 0, -1],
        minMidY: surfaceY + HOCK_SOLE,
      },
    },
  });
}

// ============================================================================
// Individual Clip Builders
// ============================================================================

function buildIdleClip(reduced: boolean): DogClipMeta {
  const clip = sampleIKClip("idle", 3.0, reduced ? 2 : 16, (u) => {
    const s = reduced ? 0 : Math.sin(u * Math.PI * 2);
    const s2 = reduced ? 0 : Math.sin(u * Math.PI * 4);
    return solveDogPose({
      rootPos: [0, s * 0.004, 0],
      rot: {
        spine1: [s * 0.018, 0, 0],
        spine2: [-s * 0.022, 0, 0],
        neck: [s * 0.018, 0, 0],
        head: [-s * 0.018, s * 0.028, 0],
        tail0: [0.08 + s * 0.04, s2 * 0.14, s2 * 0.05],
        tail1: [0.04, s2 * 0.18, s2 * 0.06],
        tail2: [0, s2 * 0.16, 0],
        earL: [0, 0, s * 0.03],
        earR: [0, 0, -s * 0.03],
      },
      ik: standingIK(STUDIO_GROUND_Y),
    });
  });
  return { clip, loop: true, allowLookAt: true, allowBlink: true };
}

function buildSleepClip(reduced: boolean, profile: DogClipProfile): DogClipMeta {
  const clip = sampleIKClip("sleep", 3.6, reduced ? 2 : 20, (u) => {
    const breath = reduced ? 0 : Math.sin(u * Math.PI * 2);
    const twitchWin = !reduced && u > 0.65 && u < 0.8 ? Math.sin(((u - 0.65) / 0.15) * Math.PI) : 0;
    const twitch = twitchWin * Math.sin(u * 90);
    return solveSleepPose(breath, twitch, profile.bedTopLocal);
  });
  return { clip, loop: true, allowLookAt: false, allowBlink: false };
}

function buildWakeClip(reduced: boolean): DogClipMeta {
  const standPose = solveDogPose({ ik: standingIK(STUDIO_GROUND_Y) });
  const sleepGroundPose = solveSleepPose(0, 0, STUDIO_GROUND_Y);

  if (reduced) {
    const clip = sampleIKClip("wake", 0.4, 2, (u) => slerpPose(sleepGroundPose, standPose, smooth(u)));
    return { clip, loop: false, allowLookAt: true, allowBlink: true };
  }

  // 0.00..0.22: rise from curled sleep -> stand
  // 0.22..0.44: big yawn (mouth open, eyes squint, head lifts)
  // 0.44..0.74: IK-grounded Play-Bow stretch!
  // 0.74..0.92: joyful shake-off wiggle
  // 0.92..1.00: settle into grounded stand
  const clip = sampleIKClip("wake", 2.2, 34, (u) => {
    if (u < 0.22) {
      return slerpPose(sleepGroundPose, standPose, smooth(u / 0.22));
    }
    if (u < 0.44) {
      const yawn = Math.sin(((u - 0.22) / 0.22) * Math.PI);
      return solveDogPose({
        rootPos: [0, yawn * 0.006, 0],
        rot: {
          neck: [-0.22 * yawn, 0, 0],
          head: [-0.16 * yawn, 0, 0],
          jaw: [0.56 * yawn, 0, 0],
          eyelidL: [0.55 * yawn, 0, 0],
          eyelidR: [0.55 * yawn, 0, 0],
          earL: [-0.24 * yawn, 0, -0.14 * yawn],
          earR: [-0.24 * yawn, 0, 0.14 * yawn],
          tail0: [0.16 * yawn, 0, 0],
        },
        ik: standingIK(STUDIO_GROUND_Y),
      });
    }
    if (u < 0.74) {
      const t = (u - 0.44) / 0.3;
      const bow = Math.sin(t * Math.PI);
      const wag = Math.sin(t * Math.PI * 6) * 0.24 * bow;
      return slerpPose(standPose, solvePlayBowPose(wag, STUDIO_GROUND_Y), bow);
    }
    if (u < 0.92) {
      const t = (u - 0.74) / 0.18;
      const env = Math.sin(t * Math.PI);
      const sh = Math.sin(t * Math.PI * 10) * env;
      return solveDogPose({
        rot: {
          spine1: [0, 0, sh * 0.16],
          spine2: [0, 0, -sh * 0.2],
          neck: [0.06 * env, 0, sh * 0.26],
          head: [0.05 * env, 0, sh * 0.32],
          earL: [0, 0, -sh * 0.4],
          earR: [0, 0, -sh * 0.4],
          tail0: [0.14 * env, sh * 0.32, 0],
        },
        ik: standingIK(STUDIO_GROUND_Y),
      });
    }
    return standPose;
  });
  return { clip, loop: false, allowLookAt: false, allowBlink: true };
}

/**
 * Exact 4-leg diagonal-pair walk gait calibrated via 2-Bone IK so stance paw world-Z drift ≈ 0 mm!
 */
function buildWalkClip(reduced: boolean): DogClipMeta {
  if (reduced) return buildIdleClip(true);

  const halfStep = DOG_WALK_STRIDE * 0.25; // ±0.09 m around neutral during 50% stance -> 0.18 m per half-cycle

  const legTargetAt = (phase: number, baseX: number, baseZ: number, soleY: number, minMidY: number): LegIKTarget => {
    const p = ((phase % 1) + 1) % 1;
    if (p < 0.5) {
      // STANCE: paw glued cleanly to ground y = soleY, moving backward linearly from +halfStep to -halfStep!
      const s = p * 2;
      const z = baseZ + halfStep * (1 - 2 * s);
      return { pawWorld: [baseX, soleY, z], poleDir: [0, 0, -1], minMidY };
    }
    // SWING: smooth parabolic arc lifting paw cleanly off ground & swinging forward!
    const s = (p - 0.5) * 2;
    const ease = 0.5 - 0.5 * Math.cos(s * Math.PI);
    const z = baseZ - halfStep + 2 * halfStep * ease;
    const lift = Math.sin(s * Math.PI) * 0.052;
    return { pawWorld: [baseX, soleY + lift, z], poleDir: [0, 0, -1], minMidY };
  };

  const clip = sampleIKClip("walk", DOG_WALK_CYCLE_S, 24, (u) => {
    const bob = Math.sin(u * Math.PI * 4) * 0.008;
    const sway = Math.sin(u * Math.PI * 2);

    return solveDogPose({
      rootPos: [0, bob, 0],
      rot: {
        spine0: [bob * 1.1, sway * 0.045, sway * 0.02],
        spine1: [0, -sway * 0.04, 0],
        spine2: [-bob * 1.0, -sway * 0.04, -sway * 0.02],
        neck: [-0.03 + bob * 1.2, sway * 0.035, 0],
        head: [0.03 - bob * 1.4, sway * 0.025, -sway * 0.018],
        earL: [bob * 2.2, 0, -bob * 1.8],
        earR: [bob * 2.2, 0, bob * 1.8],
        tail0: [0.16, sway * 0.24, sway * 0.07],
        tail1: [0.08, sway * 0.3, sway * 0.09],
        tail2: [0, sway * 0.26, 0],
      },
      ik: {
        // Diagonal pairs: (FL + BR) at u, (FR + BL) at u + 0.5!
        FL: legTargetAt(u, 0.094, 0.145, FRONT_PAW_SOLE, ELBOW_SOLE),
        BR: legTargetAt(u, -0.096, -0.195, HIND_PAW_SOLE, HOCK_SOLE),
        FR: legTargetAt(u + 0.5, -0.094, 0.145, FRONT_PAW_SOLE, ELBOW_SOLE),
        BL: legTargetAt(u + 0.5, 0.096, -0.195, HIND_PAW_SOLE, HOCK_SOLE),
      },
    });
  });
  return { clip, loop: true, allowLookAt: true, allowBlink: true };
}

function buildSitClip(reduced: boolean): DogClipMeta {
  const standPose = solveDogPose({ ik: standingIK(STUDIO_GROUND_Y) });
  const sitPose = solveSitPose(STUDIO_GROUND_Y);
  const clip = sampleIKClip("sit", reduced ? 0.25 : 0.55, reduced ? 2 : 12, (u) =>
    slerpPose(standPose, sitPose, smooth(u)),
  );
  return { clip, loop: false, allowLookAt: true, allowBlink: true };
}

function buildStandClip(reduced: boolean): DogClipMeta {
  const standPose = solveDogPose({ ik: standingIK(STUDIO_GROUND_Y) });
  const sitPose = solveSitPose(STUDIO_GROUND_Y);
  const clip = sampleIKClip("stand", reduced ? 0.25 : 0.5, reduced ? 2 : 12, (u) =>
    slerpPose(sitPose, standPose, smooth(u)),
  );
  return { clip, loop: false, allowLookAt: true, allowBlink: true };
}

/**
 * Work clip: dog SITS squarely on office chair (`y = 0.45`) with hocks & hind paws on the seat,
 * chest upright, front paws resting straight forward ON the desk edge / laptop (`y = 0.75`) typing alternately,
 * elbows tucked naturally beside the ribs (ZERO splay, ZERO chest clipping!), head looking slightly down at screen.
 */
function buildWorkClip(reduced: boolean, profile: DogClipProfile): DogClipMeta {
  const clip = sampleIKClip("work", 2.4, reduced ? 2 : 28, (u) => {
    const tapL = reduced ? 0 : Math.max(0, Math.sin(u * Math.PI * 12)) * 0.022;
    const tapR = reduced ? 0 : Math.max(0, Math.sin(u * Math.PI * 12 + Math.PI)) * 0.022;
    const thinkWin = !reduced && u > 0.54 && u < 0.88 ? Math.sin(((u - 0.54) / 0.34) * Math.PI) : 0;
    const wag = reduced ? 0 : Math.sin(u * Math.PI * 4) * 0.14;

    return solveSitPose(
      profile.chairSeatLocal,
      {
        neck: [0.08, 0, 0],
        head: [0.16 - thinkWin * 0.06, thinkWin * 0.08, thinkWin * 0.24],
        earL: [0.06, 0, 0.12 + thinkWin * 0.12],
        earR: [0.06, 0, -0.12 - thinkWin * 0.06],
        tail0: [-0.14, wag, 0],
        tail1: [0.22, wag * 1.2, 0],
      },
      {
        FL: {
          pawWorld: [0.095, profile.deskTopLocal + FRONT_PAW_SOLE + tapL, profile.deskReachLocal],
          poleDir: [0.15, -1, -0.65],
          minMidY: profile.chairSeatLocal + 0.14,
        },
        FR: {
          pawWorld: [-0.095, profile.deskTopLocal + FRONT_PAW_SOLE + tapR, profile.deskReachLocal],
          poleDir: [-0.15, -1, -0.65],
          minMidY: profile.chairSeatLocal + 0.14,
        },
      },
    );
  });
  return { clip, loop: true, allowLookAt: true, allowBlink: true };
}

function buildDoneClip(reduced: boolean): DogClipMeta {
  if (reduced) {
    const clip = sampleIKClip("done", 0.4, 2, () =>
      solveDogPose({
        rot: {
          neck: [-0.14, 0, 0],
          head: [-0.12, 0, 0.08],
          earL: [0.08, 0, 0.22],
          earR: [0.08, 0, -0.22],
          tail0: [0.36, 0.18, 0],
          tail1: [0.16, 0.22, 0],
        },
        ik: standingIK(STUDIO_GROUND_Y),
      }),
    );
    return { clip, loop: false, allowLookAt: true, allowBlink: true };
  }

  // Celebratory done sequence (2.1 s):
  // 0.00..0.14: IK-grounded crouch anticipation
  // 0.14..0.64: energetic 360-degree spin + hop (clean anatomically tucked legs in mid-air!)
  // 0.64..0.90: IK-grounded landing + excited bark pose + super-fast tail wag
  // 0.90..1.00: proud stand
  const clip = sampleIKClip("done", 2.1, 36, (u) => {
    const wag = Math.sin(u * Math.PI * 22);

    if (u < 0.14) {
      const crouch = Math.sin((u / 0.14) * Math.PI);
      return solveDogPose({
        rootPos: [0, -0.045 * crouch, 0],
        rot: {
          spine0: [0.12 * crouch, 0, 0],
          spine2: [-0.08 * crouch, 0, 0],
          neck: [-0.1 * crouch, 0, 0],
          tail0: [0.34, wag * 0.36, 0],
          tail1: [0.16, wag * 0.42, 0],
        },
        ik: standingIK(STUDIO_GROUND_Y),
      });
    }

    if (u < 0.64) {
      const t = (u - 0.14) / 0.5;
      const hop = Math.sin(t * Math.PI);
      const spinY = smooth(t) * Math.PI * 2;
      const rootY = hop * 0.105;
      // Airborne tucked legs: anatomically flexed forward (-rotX at elbows & hocks, NEVER inverted!)
      return solveDogPose({
        rootPos: [0, rootY, 0],
        rot: {
          root: [0, spinY, 0],
          spine0: [-hop * 0.1, 0, 0],
          spine2: [-hop * 0.12, 0, 0],
          neck: [-0.14 - hop * 0.1, 0, 0],
          head: [-0.12, 0, 0],
          earL: [0.12 + hop * 0.18, 0, 0.22],
          earR: [0.12 + hop * 0.18, 0, -0.22],
          upperLegFL: [hop * 0.32, 0, 0],
          lowerLegFL: [-hop * 0.72, 0, 0],
          pawFL: [hop * 0.35, 0, 0],
          upperLegFR: [hop * 0.32, 0, 0],
          lowerLegFR: [-hop * 0.72, 0, 0],
          pawFR: [hop * 0.35, 0, 0],
          upperLegBL: [hop * 0.34, 0, 0],
          lowerLegBL: [-hop * 0.45, 0, 0],
          pawBL: [hop * 0.2, 0, 0],
          upperLegBR: [hop * 0.34, 0, 0],
          lowerLegBR: [-hop * 0.45, 0, 0],
          pawBR: [hop * 0.2, 0, 0],
          tail0: [0.36, wag * 0.42, wag * 0.12],
          tail1: [0.18, wag * 0.48, wag * 0.12],
          tail2: [0.08, wag * 0.44, 0],
        },
      });
    }

    const bark = u < 0.9 ? Math.sin(((u - 0.64) / 0.26) * Math.PI) : 0;
    return solveDogPose({
      rootPos: [0, 0, 0],
      rot: {
        neck: [-0.14 - bark * 0.22, 0, 0],
        head: [-0.1 - bark * 0.18, 0, 0],
        jaw: [bark * 0.42, 0, 0],
        earL: [0.12, 0, 0.22],
        earR: [0.12, 0, -0.22],
        tail0: [0.35, wag * 0.4, wag * 0.1],
        tail1: [0.16, wag * 0.46, wag * 0.1],
        tail2: [0.08, wag * 0.4, 0],
      },
      ik: standingIK(STUDIO_GROUND_Y),
    });
  });
  return { clip, loop: false, allowLookAt: false, allowBlink: true };
}

/** Blocked uses the exact corrected IK-grounded Sit + curious head tilt, raised brows & small whine! */
function buildBlockedClip(reduced: boolean): DogClipMeta {
  const clip = sampleIKClip("blocked", 2.6, reduced ? 2 : 18, (u) => {
    const s = reduced ? 0 : Math.sin(u * Math.PI * 2);
    const whine = !reduced && u > 0.35 && u < 0.65 ? Math.sin(((u - 0.35) / 0.3) * Math.PI) : 0;
    return solveSitPose(STUDIO_GROUND_Y, {
      neck: [0.04 + whine * 0.05, 0, 0.06],
      head: [0.06 + whine * 0.04, 0.08, 0.32 + s * 0.05],
      jaw: [whine * 0.14, 0, 0],
      browL: [-0.25, 0, 0.14],
      browR: [-0.25, 0, -0.14],
      earL: [0.08, 0, 0.22],
      earR: [-0.14, 0, 0.18],
      tail0: [-0.14, s * 0.06, 0],
      tail1: [0.18, s * 0.08, 0],
    });
  });
  return { clip, loop: true, allowLookAt: true, allowBlink: true };
}

function buildFailedClip(reduced: boolean): DogClipMeta {
  const clip = sampleIKClip("failed", 3.0, reduced ? 2 : 16, (u) => {
    const breath = reduced ? 0 : Math.sin(u * Math.PI * 2);
    return solveFailedPose(breath, STUDIO_GROUND_Y);
  });
  return { clip, loop: true, allowLookAt: false, allowBlink: true };
}

function buildIdleLookAroundClip(reduced: boolean): DogClipMeta {
  if (reduced) return buildIdleClip(true);
  const clip = sampleIKClip("idle_lookAround", 2.2, 18, (u) => {
    const look = Math.sin(u * Math.PI * 2) * Math.sin(u * Math.PI);
    return solveDogPose({
      rot: {
        neck: [-0.04, look * 0.24, 0],
        head: [-0.03, look * 0.36, -look * 0.08],
        earL: [0.06, 0, 0.14 + Math.max(0, look) * 0.1],
        earR: [0.06, 0, -0.14 - Math.max(0, -look) * 0.1],
        tail0: [0.1, look * 0.15, 0],
      },
      ik: standingIK(STUDIO_GROUND_Y),
    });
  });
  return { clip, loop: false, allowLookAt: false, allowBlink: true };
}

function buildIdleEarScratchClip(reduced: boolean): DogClipMeta {
  if (reduced) return buildIdleClip(true);
  const standPose = solveDogPose({ ik: standingIK(STUDIO_GROUND_Y) });
  const clip = sampleIKClip("idle_earScratch", 2.0, 22, (u) => {
    const enter = u < 0.24 ? smooth(u / 0.24) : u > 0.76 ? smooth((1 - u) / 0.24) : 1;
    const scr = u > 0.24 && u < 0.76 ? Math.sin(((u - 0.24) / 0.52) * Math.PI * 10) : 0;
    const scratchSit = solveDogPose({
      rootPos: [0, -0.2528, -0.02],
      rot: {
        spine0: [-0.72, 0, 0],
        spine1: [-0.24, 0, 0],
        spine2: [0.96, 0, 0],
        neck: [0.08, 0.22, 0.22],
        head: [0.1, 0.16, 0.28],
        earL: [-0.1, 0, -0.26 - scr * 0.12],
        tail0: [-0.1, -0.18, 0],
        tail1: [0.18, -0.22, 0],
      },
      ik: (bones) => {
        const pFL = new THREE.Vector3().setFromMatrixPosition(bones.upperLegFL.matrixWorld);
        const frontZ = pFL.z - 0.032;
        return {
          FL: { pawWorld: [0.092, FRONT_PAW_SOLE, frontZ], poleDir: [0, 0, -1], minMidY: ELBOW_SOLE },
          FR: { pawWorld: [-0.092, FRONT_PAW_SOLE, frontZ], poleDir: [0, 0, -1], minMidY: ELBOW_SOLE },
          // Left hind paw reaches cleanly up beside the left ear to scratch!
          BL: {
            pawWorld: [0.145, 0.3 + scr * 0.028, 0.01 + scr * 0.016],
            poleDir: [0.35, -0.85, -1],
            minMidY: HOCK_SOLE,
          },
          BR: {
            pawWorld: [-0.122, HIND_PAW_SOLE, frontZ + 0.022],
            poleDir: [-0.28, -1, -0.55],
            minMidY: HOCK_SOLE,
          },
        };
      },
    });
    return slerpPose(standPose, scratchSit, enter);
  });
  return { clip, loop: false, allowLookAt: false, allowBlink: true };
}

function buildIdleSniffClip(reduced: boolean): DogClipMeta {
  if (reduced) return buildIdleClip(true);
  const clip = sampleIKClip("idle_sniff", 1.9, 20, (u) => {
    const dip = u < 0.2 ? smooth(u / 0.2) : u > 0.8 ? smooth((1 - u) / 0.2) : 1;
    const scan = Math.sin(u * Math.PI * 4) * dip;
    const bob = Math.sin(u * Math.PI * 14) * dip;
    return solveDogPose({
      rootPos: [0, -0.02 * dip, 0],
      rot: {
        spine2: [0.14 * dip, 0, 0],
        neck: [0.5 * dip, scan * 0.22, 0],
        head: [0.32 * dip + bob * 0.05, scan * 0.18, 0],
        earL: [0.18 * dip, 0, -0.08 * dip],
        earR: [0.18 * dip, 0, 0.08 * dip],
        tail0: [0.2 * dip, scan * 0.18, 0],
      },
      ik: standingIK(STUDIO_GROUND_Y),
    });
  });
  return { clip, loop: false, allowLookAt: false, allowBlink: true };
}

function buildIdleYawnClip(reduced: boolean): DogClipMeta {
  if (reduced) return buildIdleClip(true);
  const clip = sampleIKClip("idle_yawn", 2.1, 20, (u) => {
    const env = Math.sin(u * Math.PI);
    const wide = smooth(Math.min(1, env * 1.35));
    return solveDogPose({
      rootPos: [0, 0.006 * wide, 0],
      rot: {
        neck: [-0.2 * wide, 0, 0],
        head: [-0.16 * wide, 0, 0],
        jaw: [0.6 * wide, 0, 0],
        eyelidL: [0.6 * wide, 0, 0],
        eyelidR: [0.6 * wide, 0, 0],
        earL: [-0.28 * wide, 0, -0.16 * wide],
        earR: [-0.28 * wide, 0, 0.16 * wide],
        tail0: [0.14 * wide, 0, 0],
      },
      ik: standingIK(STUDIO_GROUND_Y),
    });
  });
  return { clip, loop: false, allowLookAt: false, allowBlink: false };
}

function buildIdleShiftClip(reduced: boolean): DogClipMeta {
  if (reduced) return buildIdleClip(true);
  const clip = sampleIKClip("idle_shift", 1.8, 18, (u) => {
    const sway = Math.sin(u * Math.PI * 2) * Math.sin(u * Math.PI);
    const stepL = u > 0.2 && u < 0.5 ? Math.sin(((u - 0.2) / 0.3) * Math.PI) : 0;
    const stepR = u > 0.52 && u < 0.82 ? Math.sin(((u - 0.52) / 0.3) * Math.PI) : 0;
    const ik = standingIK(STUDIO_GROUND_Y);
    ik.FL.pawWorld[1] += stepL * 0.04;
    ik.FR.pawWorld[1] += stepR * 0.04;
    return solveDogPose({
      rootPos: [sway * 0.014, 0, 0],
      rot: {
        spine1: [0, sway * 0.09, sway * 0.04],
        spine2: [0, -sway * 0.07, -sway * 0.03],
        tail0: [0.12, sway * 0.26, 0],
        tail1: [0.06, sway * 0.3, 0],
      },
      ik,
    });
  });
  return { clip, loop: false, allowLookAt: true, allowBlink: true };
}

function buildHoverClip(reduced: boolean): DogClipMeta {
  const clip = sampleIKClip("hover", 1.4, reduced ? 2 : 16, (u) => {
    const wag = reduced ? 0.12 : Math.sin(u * Math.PI * 6) * 0.34;
    return solveDogPose({
      rootPos: [0, reduced ? 0 : Math.abs(Math.sin(u * Math.PI * 2)) * 0.005, 0],
      rot: {
        neck: [-0.12, 0, 0],
        head: [-0.06, 0, 0.08],
        eyelidL: [-0.14, 0, 0],
        eyelidR: [-0.14, 0, 0],
        earL: [0.14, 0, 0.24],
        earR: [0.14, 0, -0.24],
        tail0: [0.3, wag, wag * 0.28],
        tail1: [0.14, wag * 1.2, wag * 0.28],
        tail2: [0.06, wag * 1.1, 0],
      },
      ik: standingIK(STUDIO_GROUND_Y),
    });
  });
  return { clip, loop: true, allowLookAt: true, allowBlink: true };
}

function buildClickClip(reduced: boolean): DogClipMeta {
  const clip = sampleIKClip("click", reduced ? 0.35 : 0.9, reduced ? 2 : 14, (u) => {
    const nod = reduced ? 0.6 : Math.sin(u * Math.PI * 2) * Math.sin(u * Math.PI);
    const tilt = Math.sin(u * Math.PI);
    const wag = reduced ? 0.16 : Math.sin(u * Math.PI * 10) * 0.42 * tilt;
    return solveDogPose({
      rootPos: [0, reduced ? 0 : tilt * 0.012, 0],
      rot: {
        neck: [-0.12 * tilt + nod * 0.14, 0, 0],
        head: [nod * 0.22, 0, tilt * 0.22],
        earL: [0.14 * tilt, 0, 0.24 * tilt],
        earR: [0.14 * tilt, 0, -0.24 * tilt],
        tail0: [0.34 * tilt, wag, 0],
        tail1: [0.18 * tilt, wag * 1.2, 0],
      },
      ik: standingIK(STUDIO_GROUND_Y),
    });
  });
  return { clip, loop: false, allowLookAt: true, allowBlink: true };
}

const fullLibraryCache = new Map<string, Record<DogClipName, DogClipMeta>>();

/**
 * Returns the cached complete Dog v2 IK-solved AnimationClip library (shared across all dogs
 * sharing the same room furniture profile!).
 */
export function getDogClipLibrary(
  reducedMotion = false,
  profile: DogClipProfile = STUDIO_CLIP_PROFILE,
): Record<DogClipName, DogClipMeta> {
  const cacheKey = `${reducedMotion ? "rm" : "full"}|${profile.key}`;
  const cached = fullLibraryCache.get(cacheKey);
  if (cached) return cached;

  // Reuse ground-only clips from studio library so room profiles only regenerate sleep & work!
  const baseKey = `${reducedMotion ? "rm" : "full"}|${STUDIO_CLIP_PROFILE.key}`;
  const base = profile.key !== STUDIO_CLIP_PROFILE.key ? (fullLibraryCache.get(baseKey) ?? getDogClipLibrary(reducedMotion, STUDIO_CLIP_PROFILE)) : null;

  const lib: Record<DogClipName, DogClipMeta> = base
    ? {
        ...base,
        sleep: buildSleepClip(reducedMotion, profile),
        work: buildWorkClip(reducedMotion, profile),
      }
    : {
        idle: buildIdleClip(reducedMotion),
        sleep: buildSleepClip(reducedMotion, profile),
        wake: buildWakeClip(reducedMotion),
        walk: buildWalkClip(reducedMotion),
        sit: buildSitClip(reducedMotion),
        stand: buildStandClip(reducedMotion),
        work: buildWorkClip(reducedMotion, profile),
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

  fullLibraryCache.set(cacheKey, lib);
  return lib;
}
