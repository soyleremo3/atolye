/**
 * Analytic 2-Bone Leg IK + Canonical Skeleton Forward-Kinematics Pose Solver for Dog v2
 * (docs/ofis-v4-kopek.md Stage 2b).
 *
 * Solves exact local bone quaternions for all 4 canine legs (shoulder->elbow->paw and hip->hock->paw)
 * so planted paws, elbows, and hocks sit cleanly ON support surfaces (ground y=0, chair y=0.45,
 * desk y=0.75, bed y=0.06) without sinking, splaying, twisting, or bending joints backward.
 */
import * as THREE from "three";
import { BONE_DEFS, DOG_BONE_NAMES, type DogBoneName } from "./dogModel";

/** Office v4 canonical support surface heights (dog scale = 1.0). */
export const STUDIO_GROUND_Y = 0.0;
export const STUDIO_BED_TOP_Y = 0.06;
export const STUDIO_CHAIR_SEAT_Y = 0.45;
export const STUDIO_DESK_TOP_Y = 0.75;

/** Vertical offset from bone center to bottom SDF mesh surface (keeps every vertex >= surfaceY - 5mm). */
export const FRONT_PAW_SOLE = 0.05;
export const HIND_PAW_SOLE = 0.048;
export const ELBOW_SOLE = 0.052;
export const HOCK_SOLE = 0.048;

export type LegId = "FL" | "FR" | "BL" | "BR";

export type LegIKTarget = {
  /** Desired world-space position of the paw bone center. */
  pawWorld: [number, number, number];
  /** Preferred world-space pole direction for the mid-joint (elbow or hock — naturally backward -Z). */
  poleDir: [number, number, number];
  /** Optional minimum world Y for the mid-joint (keeps elbows/hocks cleanly on top of floor/chair/bed!). */
  minMidY?: number;
  /** Optional world-space direction the paw should point (defaults to parent-forward flat on surface). */
  pawForward?: [number, number, number];
};

export type SolvedBonePose = {
  rootPos: [number, number, number];
  quats: Record<DogBoneName, [number, number, number, number]>;
};

type EulerTuple = [number, number, number];

type LegChainSpec = {
  parent: DogBoneName;
  upper: DogBoneName;
  lower: DogBoneName;
  paw: DogBoneName;
  side: 1 | -1;
  isFront: boolean;
};

const LEG_CHAINS: Record<LegId, LegChainSpec> = {
  FL: { parent: "spine2", upper: "upperLegFL", lower: "lowerLegFL", paw: "pawFL", side: 1, isFront: true },
  FR: { parent: "spine2", upper: "upperLegFR", lower: "lowerLegFR", paw: "pawFR", side: -1, isFront: true },
  BL: { parent: "spine0", upper: "upperLegBL", lower: "lowerLegBL", paw: "pawBL", side: 1, isFront: false },
  BR: { parent: "spine0", upper: "upperLegBR", lower: "lowerLegBR", paw: "pawBR", side: -1, isFront: false },
};

class CanonicalPoseRig {
  readonly rootGroup = new THREE.Group();
  readonly bones = {} as Record<DogBoneName, THREE.Bone>;
  readonly restLocalPos = {} as Record<DogBoneName, THREE.Vector3>;

  constructor() {
    const worldMap = new Map<DogBoneName, [number, number, number]>();
    for (const def of BONE_DEFS) {
      const b = new THREE.Bone();
      b.name = def.name;
      worldMap.set(def.name, def.worldPos);
      if (def.parent) {
        const p = worldMap.get(def.parent)!;
        b.position.set(def.worldPos[0] - p[0], def.worldPos[1] - p[1], def.worldPos[2] - p[2]);
        this.bones[def.parent].add(b);
      } else {
        b.position.set(...def.worldPos);
        this.rootGroup.add(b);
      }
      this.bones[def.name] = b;
      this.restLocalPos[def.name] = b.position.clone();
    }
    this.rootGroup.updateMatrixWorld(true);
  }

  reset(): void {
    for (const name of DOG_BONE_NAMES) {
      this.bones[name].position.copy(this.restLocalPos[name]);
      this.bones[name].quaternion.identity();
      this.bones[name].scale.set(1, 1, 1);
    }
    this.rootGroup.updateMatrixWorld(true);
  }
}

let sharedRig: CanonicalPoseRig | null = null;
function getRig(): CanonicalPoseRig {
  if (!sharedRig) sharedRig = new CanonicalPoseRig();
  return sharedRig;
}

const _e = new THREE.Euler(0, 0, 0, "XYZ");
const _vA = new THREE.Vector3();
const _vT = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _vU = new THREE.Vector3();
const _vPole = new THREE.Vector3();
const _vV = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vDir1 = new THREE.Vector3();
const _vDir2 = new THREE.Vector3();
const _vRest1 = new THREE.Vector3();
const _vRest2 = new THREE.Vector3();
const _vLocalDir = new THREE.Vector3();
const _vSideAxis = new THREE.Vector3();
const _vLocalSide = new THREE.Vector3();
const _qParent = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();
const _qUpperWorld = new THREE.Quaternion();
const _qLowerWorld = new THREE.Quaternion();
const _qDelta = new THREE.Quaternion();
const _qTwist = new THREE.Quaternion();
const _mBasis = new THREE.Matrix4();
const _mRestBasis = new THREE.Matrix4();

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Computes an exact twist-free rotation mapping `restDir` (with local +X side axis) to `targetDir`
 * while keeping the leg's sagittal plane aligned with `sideAxis` (prevents roll/splay even when curled!).
 */
function alignBoneWithSide(
  restDir: THREE.Vector3,
  targetDir: THREE.Vector3,
  sideAxis: THREE.Vector3,
  outQuat: THREE.Quaternion,
): void {
  const ry = restDir.clone().normalize();
  const rx = new THREE.Vector3(1, 0, 0);
  rx.addScaledVector(ry, -rx.dot(ry)).normalize();
  const rz = new THREE.Vector3().crossVectors(rx, ry).normalize();
  _mRestBasis.makeBasis(rx, ry, rz);

  const ty = targetDir.clone().normalize();
  const tx = sideAxis.clone();
  tx.addScaledVector(ty, -tx.dot(ty));
  if (tx.lengthSq() < 1e-5) tx.set(1, 0, 0).addScaledVector(ty, -ty.x);
  tx.normalize();
  const tz = new THREE.Vector3().crossVectors(tx, ty).normalize();
  _mBasis.makeBasis(tx, ty, tz);

  _mRestBasis.transpose();
  _mBasis.multiply(_mRestBasis);
  outQuat.setFromRotationMatrix(_mBasis);
}

/**
 * Solves exact analytic 2-Bone IK for one canine leg on `rig`, placing `paw` directly at `target.pawWorld`
 * and keeping the elbow/hock cleanly on or above `target.minMidY` in the anatomical bend direction!
 */
function solveOneLegIK(rig: CanonicalPoseRig, legId: LegId, target: LegIKTarget): void {
  const spec = LEG_CHAINS[legId];
  const parentBone = rig.bones[spec.parent];
  const upperBone = rig.bones[spec.upper];
  const lowerBone = rig.bones[spec.lower];
  const pawBone = rig.bones[spec.paw];

  rig.rootGroup.updateMatrixWorld(true);
  upperBone.getWorldPosition(_vA);
  parentBone.getWorldQuaternion(_qParent);
  _qParentInv.copy(_qParent).invert();

  const vRestUpper = rig.restLocalPos[spec.lower];
  const vRestLower = rig.restLocalPos[spec.paw];
  const L1 = vRestUpper.length();
  const L2 = vRestLower.length();

  _vT.set(...target.pawWorld);
  _vD.subVectors(_vT, _vA);
  const rawDist = _vD.length();
  const minReach = Math.abs(L1 - L2) + 0.008;
  const maxReach = L1 + L2 - 0.003;
  const d = clamp(rawDist, minReach, maxReach);
  if (rawDist < 1e-5) _vU.set(0, -1, 0);
  else _vU.copy(_vD).multiplyScalar(1 / rawDist);

  // Law of cosines for exact shoulder/hip angle alpha
  const cosA = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  // Orthogonalize anatomical pole vector (elbow & hock point backward in parent frame!)
  _vPole.set(...target.poleDir).normalize();
  _vV.copy(_vPole).addScaledVector(_vU, -_vPole.dot(_vU));
  if (_vV.lengthSq() < 1e-5) {
    _vV.set(0, 0, -1).applyQuaternion(_qParent);
    _vV.addScaledVector(_vU, -_vV.dot(_vU));
  }
  _vV.normalize();

  // Exact world position of mid-joint B (elbow or hock)
  _vB.copy(_vA).addScaledVector(_vU, L1 * cosA).addScaledVector(_vV, L1 * sinA);

  // If elbow/hock dips below support surface, solve exact 2D circle-circle intersection on plane y = minMidY
  // so BOTH |B - A| == L1 AND |T - B| == L2 hold simultaneously (ZERO paw overshoot on flat floor/bed/chair!).
  if (target.minMidY !== undefined && _vB.y < target.minMidY) {
    const midY = target.minMidY;
    const dy1 = midY - _vA.y;
    const dy2 = _vT.y - midY;
    const r1Sq = L1 * L1 - dy1 * dy1;
    const r2Sq = L2 * L2 - dy2 * dy2;
    const dx = _vT.x - _vA.x;
    const dz = _vT.z - _vA.z;
    const dh = Math.hypot(dx, dz);
    if (r1Sq > 1e-5 && r2Sq > 1e-5 && dh > 1e-5) {
      const r1 = Math.sqrt(r1Sq);
      const r2 = Math.sqrt(r2Sq);
      const dClamped = clamp(dh, Math.abs(r1 - r2) + 1e-4, r1 + r2 - 1e-4);
      const a = (r1 * r1 + dClamped * dClamped - r2 * r2) / (2 * dClamped);
      const h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
      const ux = dx / dh;
      const uz = dz / dh;
      // Two candidate intersections on plane y = midY; pick the one aligned with poleDir!
      const px = -uz;
      const pz = ux;
      const sideSign = px * target.poleDir[0] + pz * target.poleDir[2] >= 0 ? 1 : -1;
      _vB.set(_vA.x + ux * a + px * h * sideSign, midY, _vA.z + uz * a + pz * h * sideSign);
    } else if (r1Sq > 1e-5) {
      const horizR = Math.sqrt(r1Sq);
      const bx = _vB.x - _vA.x;
      const bz = _vB.z - _vA.z;
      const hLen = Math.hypot(bx, bz) || 1;
      _vB.set(_vA.x + (bx / hLen) * horizR, midY, _vA.z + (bz / hLen) * horizR);
    } else {
      _vB.y = midY;
    }
  }

  _vDir1.subVectors(_vB, _vA).normalize();
  _vDir2.subVectors(_vT, _vB);
  if (_vDir2.lengthSq() < 1e-6) _vDir2.set(0, -1, 0);
  else _vDir2.normalize();

  // Natural sagittal side axis = parent spine's +X axis (automatically follows curled sleep & 360 spin!)
  _vSideAxis.set(1, 0, 0).applyQuaternion(_qParent).normalize();

  // 1. Solve upper leg local quaternion
  _vLocalDir.copy(_vDir1).applyQuaternion(_qParentInv).normalize();
  _vLocalSide.copy(_vSideAxis).applyQuaternion(_qParentInv).normalize();
  _vRest1.copy(vRestUpper).normalize();
  alignBoneWithSide(_vRest1, _vLocalDir, _vLocalSide, upperBone.quaternion);

  // 2. Solve lower leg local quaternion (exact paw reach — NO post-clamp breaking IK!)
  rig.rootGroup.updateMatrixWorld(true);
  upperBone.getWorldQuaternion(_qUpperWorld);
  _qDelta.copy(_qUpperWorld).invert();
  _vLocalDir.copy(_vDir2).applyQuaternion(_qDelta).normalize();
  _vLocalSide.copy(_vSideAxis).applyQuaternion(_qDelta).normalize();
  _vRest2.copy(vRestLower).normalize();
  alignBoneWithSide(_vRest2, _vLocalDir, _vLocalSide, lowerBone.quaternion);

  // 3. Align paw cleanly flat with support surface
  rig.rootGroup.updateMatrixWorld(true);
  lowerBone.getWorldQuaternion(_qLowerWorld);
  const fwd = target.pawForward
    ? new THREE.Vector3(...target.pawForward).normalize()
    : new THREE.Vector3(0, 0, 1).applyQuaternion(_qParent).setY(0).normalize();
  if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, 1);
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(up, fwd).normalize();
  const realUp = new THREE.Vector3().crossVectors(fwd, right).normalize();
  _mBasis.makeBasis(right, realUp, fwd);
  _qTwist.setFromRotationMatrix(_mBasis);
  pawBone.quaternion.copy(_qLowerWorld).invert().multiply(_qTwist);
}

/**
 * Solves a full 29-bone Dog v2 pose given root offset, spine/head/ear/tail Euler angles,
 * and optional world-space 2-Bone IK targets (either static or computed dynamically from the posed spine!).
 */
export function solveDogPose(opts: {
  rootPos?: [number, number, number];
  rot?: Partial<Record<DogBoneName, EulerTuple>>;
  eulerOrder?: THREE.EulerOrder;
  ik?:
    | Partial<Record<LegId, LegIKTarget>>
    | ((bones: Record<DogBoneName, THREE.Bone>) => Partial<Record<LegId, LegIKTarget>>);
}): SolvedBonePose {
  const rig = getRig();
  rig.reset();

  const rp = opts.rootPos ?? [0, 0, 0];
  rig.bones.root.position.set(rp[0], rp[1], rp[2]);

  const order = opts.eulerOrder ?? "XYZ";
  if (opts.rot) {
    for (const [name, euler] of Object.entries(opts.rot) as [DogBoneName, EulerTuple][]) {
      _e.set(euler[0], euler[1], euler[2], order);
      rig.bones[name].quaternion.setFromEuler(_e);
    }
  }

  rig.rootGroup.updateMatrixWorld(true);

  const ikMap = typeof opts.ik === "function" ? opts.ik(rig.bones) : opts.ik;
  if (ikMap) {
    for (const legId of ["FL", "FR", "BL", "BR"] as const) {
      const t = ikMap[legId];
      if (t) solveOneLegIK(rig, legId, t);
    }
  }

  const quats = {} as Record<DogBoneName, [number, number, number, number]>;
  for (const name of DOG_BONE_NAMES) {
    const q = rig.bones[name].quaternion;
    quats[name] = [q.x, q.y, q.z, q.w];
  }
  return { rootPos: [rp[0], rp[1], rp[2]], quats };
}
