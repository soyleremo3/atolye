/**
 * Procedural stylized-realistic cute dog character builder (Dog v2, docs/ofis-v4-kopek.md).
 *
 * Technical architecture (zero new npm dependencies, 100% original geometry & textures):
 * - Single unified SkinnedMesh body (1 draw call): Catmull-Rom smoothed torso/neck loft,
 *   rounded dome skull + soft cheeks + stop + tapered snout, articulated jaw + hidden tongue,
 *   4 seamless anatomical 3-segment legs with elbow/stifle/hock curves & paw pads,
 *   feathered 4-bone tail, open rested eyelids + lash rim, flush expressive eyebrows, and 3 ear styles.
 * - Full 29-bone Skeleton ready for Stage 2 AnimationMixer clips & Stage 3 look-at layer.
 * - Separate glossy Eyes mesh (1 draw call, shared 256x256 radial-fiber iris + double-catchlight CanvasTexture)
 *   parented to `head` bone, and merged snug Collar + Provider Tag mesh (1 draw call) parented to `neck` bone.
 * - Total per dog: 3 draw calls (21 dogs in Office v4 = 63 draw calls, well inside the +90 / <=300 budget).
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { DogVariantSpec } from "./dogVariants";

export const DOG_BONE_NAMES = [
  "root", // 0
  "spine0", // 1 (pelvis)
  "spine1", // 2 (mid-torso)
  "spine2", // 3 (chest/shoulders)
  "neck", // 4
  "head", // 5
  "jaw", // 6
  "earL", // 7
  "earR", // 8
  "eyelidL", // 9
  "eyelidR", // 10
  "browL", // 11
  "browR", // 12
  "upperLegFL", // 13
  "lowerLegFL", // 14
  "pawFL", // 15
  "upperLegFR", // 16
  "lowerLegFR", // 17
  "pawFR", // 18
  "tail0", // 19
  "tail1", // 20
  "tail2", // 21
  "tail3", // 22
  "upperLegBL", // 23
  "lowerLegBL", // 24
  "pawBL", // 25
  "upperLegBR", // 26
  "lowerLegBR", // 27
  "pawBR", // 28
] as const;

export type DogBoneName = (typeof DOG_BONE_NAMES)[number];

const B: Record<DogBoneName, number> = Object.fromEntries(
  DOG_BONE_NAMES.map((n, i) => [n, i]),
) as Record<DogBoneName, number>;

type BoneDef = {
  name: DogBoneName;
  parent: DogBoneName | null;
  worldPos: [number, number, number];
};

/** Canonical standing skeleton (ground y = 0, dog faces +Z, dog's left = +X). */
const BONE_DEFS: readonly BoneDef[] = [
  { name: "root", parent: null, worldPos: [0, 0, 0] },
  { name: "spine0", parent: "root", worldPos: [0, 0.36, -0.18] },
  { name: "spine1", parent: "spine0", worldPos: [0, 0.37, 0.0] },
  { name: "spine2", parent: "spine1", worldPos: [0, 0.395, 0.16] },
  { name: "neck", parent: "spine2", worldPos: [0, 0.475, 0.235] },
  { name: "head", parent: "neck", worldPos: [0, 0.585, 0.285] },
  { name: "jaw", parent: "head", worldPos: [0, 0.528, 0.34] },
  { name: "earL", parent: "head", worldPos: [0.104, 0.692, 0.268] },
  { name: "earR", parent: "head", worldPos: [-0.104, 0.692, 0.268] },
  { name: "eyelidL", parent: "head", worldPos: [0.068, 0.622, 0.41] },
  { name: "eyelidR", parent: "head", worldPos: [-0.068, 0.622, 0.41] },
  { name: "browL", parent: "head", worldPos: [0.066, 0.674, 0.408] },
  { name: "browR", parent: "head", worldPos: [-0.066, 0.674, 0.408] },
  { name: "upperLegFL", parent: "spine2", worldPos: [0.112, 0.34, 0.162] },
  { name: "lowerLegFL", parent: "upperLegFL", worldPos: [0.105, 0.205, 0.146] },
  { name: "pawFL", parent: "lowerLegFL", worldPos: [0.102, 0.044, 0.18] },
  { name: "upperLegFR", parent: "spine2", worldPos: [-0.112, 0.34, 0.162] },
  { name: "lowerLegFR", parent: "upperLegFR", worldPos: [-0.105, 0.205, 0.146] },
  { name: "pawFR", parent: "lowerLegFR", worldPos: [-0.102, 0.044, 0.18] },
  { name: "tail0", parent: "spine0", worldPos: [0, 0.395, -0.28] },
  { name: "tail1", parent: "tail0", worldPos: [0, 0.468, -0.348] },
  { name: "tail2", parent: "tail1", worldPos: [0, 0.555, -0.39] },
  { name: "tail3", parent: "tail2", worldPos: [0, 0.635, -0.4] },
  { name: "upperLegBL", parent: "spine0", worldPos: [0.114, 0.348, -0.162] },
  { name: "lowerLegBL", parent: "upperLegBL", worldPos: [0.11, 0.172, -0.214] },
  { name: "pawBL", parent: "lowerLegBL", worldPos: [0.108, 0.044, -0.194] },
  { name: "upperLegBR", parent: "spine0", worldPos: [-0.114, 0.348, -0.162] },
  { name: "lowerLegBR", parent: "upperLegBR", worldPos: [-0.11, 0.172, -0.214] },
  { name: "pawBR", parent: "lowerLegBR", worldPos: [-0.108, 0.044, -0.194] },
];

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Shared high-res glossy dog eye CanvasTexture (warm sclera + radial-fiber iris + crisp pupil + 2 bright catchlights). */
const sharedEyeTexCache = new Map<number, THREE.CanvasTexture>();
const sharedEyeRefCount = new Map<number, number>();

function acquireEyeTexture(irisHex: number): THREE.CanvasTexture {
  const existing = sharedEyeTexCache.get(irisHex);
  if (existing) {
    sharedEyeRefCount.set(irisHex, (sharedEyeRefCount.get(irisHex) ?? 0) + 1);
    return existing;
  }
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d")!;

  const iris = new THREE.Color(irisHex);
  const irisLight = iris.clone().offsetHSL(0.015, 0.14, 0.22);
  const irisMid = iris.clone().offsetHSL(0, 0.08, 0.06);
  const irisDark = iris.clone().multiplyScalar(0.38);

  // Clean warm sclera
  g.fillStyle = "#fbf7f1";
  g.fillRect(0, 0, 256, 256);

  // Soft outer sclera edge shading
  const scGrad = g.createRadialGradient(128, 128, 68, 128, 128, 128);
  scGrad.addColorStop(0, "rgba(255,252,248,0)");
  scGrad.addColorStop(0.74, "rgba(210,196,182,0.18)");
  scGrad.addColorStop(1, "rgba(135,120,108,0.42)");
  g.fillStyle = scGrad;
  g.fillRect(0, 0, 256, 256);

  // Dark outer limbal ring (large expressive puppy iris)
  g.beginPath();
  g.arc(128, 128, 92, 0, Math.PI * 2);
  g.fillStyle = `#${irisDark.getHexString()}`;
  g.fill();

  // Rich radial iris base
  const iGrad = g.createRadialGradient(126, 142, 16, 128, 128, 86);
  iGrad.addColorStop(0, `#${irisLight.getHexString()}`);
  iGrad.addColorStop(0.55, `#${irisMid.getHexString()}`);
  iGrad.addColorStop(0.88, `#${irisDark.getHexString()}`);
  iGrad.addColorStop(1, "#18110e");
  g.beginPath();
  g.arc(128, 128, 86, 0, Math.PI * 2);
  g.fillStyle = iGrad;
  g.fill();

  // Subtle painterly radial iris fibers for close-up warmth
  g.save();
  g.translate(128, 128);
  for (let i = 0; i < 42; i++) {
    const ang = (i / 42) * Math.PI * 2;
    g.rotate(ang);
    g.strokeStyle = i % 2 === 0 ? "rgba(255, 232, 190, 0.14)" : "rgba(25, 16, 10, 0.14)";
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(36, 0);
    g.lineTo(80, 0);
    g.stroke();
    g.rotate(-ang);
  }
  g.restore();

  // Bright warm lower-iris crescent bounce light (signature stylized-film soulfulness)
  const glowGrad = g.createRadialGradient(128, 168, 4, 128, 164, 54);
  glowGrad.addColorStop(0, "rgba(255, 232, 185, 0.58)");
  glowGrad.addColorStop(0.6, "rgba(255, 214, 150, 0.22)");
  glowGrad.addColorStop(1, "rgba(255, 210, 140, 0)");
  g.beginPath();
  g.arc(128, 128, 82, 0, Math.PI * 2);
  g.fillStyle = glowGrad;
  g.fill();

  // Subtle upper-lid soft shadow cast on top of eyeball
  const topShadow = g.createLinearGradient(0, 26, 0, 118);
  topShadow.addColorStop(0, "rgba(28, 20, 16, 0.34)");
  topShadow.addColorStop(1, "rgba(28, 20, 16, 0)");
  g.fillStyle = topShadow;
  g.fillRect(0, 0, 256, 120);

  // Velvety dark pupil (sized cleanly so the rich iris ring shines clearly!)
  g.beginPath();
  g.arc(128, 126, 42, 0, Math.PI * 2);
  g.fillStyle = "#100c0a";
  g.fill();

  // Primary bright upper-left catchlight
  g.beginPath();
  g.ellipse(102, 96, 19, 14.5, -0.42, 0, Math.PI * 2);
  g.fillStyle = "rgba(255, 255, 255, 0.96)";
  g.fill();

  // Secondary crisp lower-right sparkle
  g.beginPath();
  g.arc(154, 152, 7.5, 0, Math.PI * 2);
  g.fillStyle = "rgba(255, 252, 246, 0.88)";
  g.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  sharedEyeTexCache.set(irisHex, tex);
  sharedEyeRefCount.set(irisHex, 1);
  return tex;
}

function releaseEyeTexture(irisHex: number): void {
  const count = (sharedEyeRefCount.get(irisHex) ?? 0) - 1;
  if (count <= 0) {
    sharedEyeTexCache.get(irisHex)?.dispose();
    sharedEyeTexCache.delete(irisHex);
    sharedEyeRefCount.delete(irisHex);
  } else {
    sharedEyeRefCount.set(irisHex, count);
  }
}

type SkinTuple = {
  indices: [number, number, number, number];
  weights: [number, number, number, number];
};

function skin1(b0: number): SkinTuple {
  return { indices: [b0, 0, 0, 0], weights: [1, 0, 0, 0] };
}

function skin2(b0: number, w0: number, b1: number, w1: number): SkinTuple {
  const s = w0 + w1 || 1;
  return { indices: [b0, b1, 0, 0], weights: [w0 / s, w1 / s, 0, 0] };
}

function blendSkin(a: SkinTuple, b: SkinTuple, t: number): SkinTuple {
  const map = new Map<number, number>();
  for (let i = 0; i < 4; i++) {
    if (a.weights[i] > 0) map.set(a.indices[i], (map.get(a.indices[i]) ?? 0) + a.weights[i] * (1 - t));
    if (b.weights[i] > 0) map.set(b.indices[i], (map.get(b.indices[i]) ?? 0) + b.weights[i] * t);
  }
  const entries = [...map.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4);
  const sum = entries.reduce((acc, e) => acc + e[1], 0) || 1;
  const indices: [number, number, number, number] = [0, 0, 0, 0];
  const weights: [number, number, number, number] = [0, 0, 0, 0];
  entries.forEach(([idx, w], k) => {
    indices[k] = idx;
    weights[k] = w / sum;
  });
  return { indices, weights };
}

type RingSample = {
  cx: number;
  cy: number;
  cz: number;
  /** Ring tangent / forward direction (auto-derived if resampled). */
  tx: number;
  ty: number;
  tz: number;
  /** Up hint vector to keep cross-section frame twist-free. */
  ux?: number;
  uy?: number;
  uz?: number;
  /** Half-width (left/right) and half-height (up/down). */
  rx: number;
  ryTop: number;
  ryBot: number;
  /** Optional cross-section shape function multiplier given cos(theta), sin(theta). */
  shape?: (ct: number, st: number) => [number, number];
  /** Skinning assignment for vertices on this ring. */
  skin: SkinTuple;
  /** Longitudinal parameter u in [0, 1] for fur coloring. */
  u: number;
};

/**
 * Smoothly upsamples control rings along a centripetal Catmull-Rom curve so every anatomical
 * curve (skull stop, ears, legs, waist, tail) is silky-smooth without kinks or polygonal ridges.
 */
function resampleRings(controls: readonly RingSample[], stepsPerSpan: number): RingSample[] {
  const n = controls.length;
  if (n < 2 || stepsPerSpan <= 1) return [...controls];

  const pts = controls.map((r) => new THREE.Vector3(r.cx, r.cy, r.cz));
  const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal", 0.5);
  const totalSegs = (n - 1) * stepsPerSpan;

  // Helper for scalar Catmull-Rom interpolation clamped safely to positive values
  const catmullScalar = (vals: number[], idx: number, t: number): number => {
    const p0 = vals[Math.max(0, idx - 1)];
    const p1 = vals[idx];
    const p2 = vals[Math.min(n - 1, idx + 1)];
    const p3 = vals[Math.min(n - 1, idx + 2)];
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      0.5 *
      (2 * p1 +
        (-p0 + p2) * t +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
        (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
    );
  };

  const rxVals = controls.map((r) => r.rx);
  const ryTVals = controls.map((r) => r.ryTop);
  const ryBVals = controls.map((r) => r.ryBot);

  const out: RingSample[] = [];
  for (let i = 0; i <= totalSegs; i++) {
    const globalT = i / totalSegs;
    const spanF = globalT * (n - 1);
    const idx = Math.min(n - 2, Math.floor(spanF));
    const localT = spanF - idx;
    const a = controls[idx];
    const b = controls[idx + 1];

    const pos = curve.getPoint(globalT);
    const tan = curve.getTangent(globalT).normalize();
    const ux = (a.ux ?? 0) * (1 - localT) + (b.ux ?? 0) * localT;
    const uy = (a.uy ?? 1) * (1 - localT) + (b.uy ?? 1) * localT;
    const uz = (a.uz ?? 0) * (1 - localT) + (b.uz ?? 0) * localT;

    const rx = Math.max(0.005, catmullScalar(rxVals, idx, localT));
    const ryTop = Math.max(0.005, catmullScalar(ryTVals, idx, localT));
    const ryBot = Math.max(0.005, catmullScalar(ryBVals, idx, localT));
    const u = a.u * (1 - localT) + b.u * localT;

    const shapeA = a.shape;
    const shapeB = b.shape;
    const shape =
      shapeA && shapeB
        ? (ct: number, st: number): [number, number] => {
            const [ax, ay] = shapeA(ct, st);
            const [bx, by] = shapeB(ct, st);
            return [ax * (1 - localT) + bx * localT, ay * (1 - localT) + by * localT];
          }
        : shapeA
          ? (ct: number, st: number): [number, number] => {
              const [ax, ay] = shapeA(ct, st);
              return [ax * (1 - localT) + localT, ay * (1 - localT) + localT];
            }
          : shapeB
            ? (ct: number, st: number): [number, number] => {
                const [bx, by] = shapeB(ct, st);
                return [(1 - localT) + bx * localT, (1 - localT) + by * localT];
              }
            : undefined;

    out.push({
      cx: pos.x,
      cy: pos.y,
      cz: pos.z,
      tx: tan.x,
      ty: tan.y,
      tz: tan.z,
      ux,
      uy,
      uz,
      rx,
      ryTop,
      ryBot,
      shape,
      skin: blendSkin(a.skin, b.skin, localT),
      u,
    });
  }
  return out;
}

type PartKind =
  | "torso"
  | "head"
  | "jaw"
  | "earL"
  | "earR"
  | "legFL"
  | "legFR"
  | "legBL"
  | "legBR"
  | "tail"
  | "eyelid"
  | "lash"
  | "brow"
  | "nose"
  | "mouth"
  | "pad"
  | "tongue";

/**
 * Evaluates stylized-realistic organic fur color at any vertex using anatomical coordinates.
 * Smooth countershading, chest ruff, eyebrow pips, pink inner ears, and 4 coat patterns.
 */
function evalFurColor(
  x: number,
  y: number,
  z: number,
  part: PartKind,
  u: number,
  theta: number,
  spec: DogVariantSpec,
  out: THREE.Color,
): THREE.Color {
  const coat = new THREE.Color(spec.coatHex);
  const sec = new THREE.Color(spec.secondaryHex);
  const belly = new THREE.Color(spec.bellyHex);
  const nose = new THREE.Color(spec.noseHex);

  if (part === "nose") return out.copy(nose);
  if (part === "mouth" || part === "lash") return out.copy(nose).multiplyScalar(0.92);
  if (part === "pad") return out.setHex(0x4a342e);
  if (part === "tongue") return out.setHex(0xe8878f);

  if (part === "brow") {
    // Soft warm expressive puppy eyebrow pips
    out.copy(spec.pattern === "mask" || spec.pattern === "saddle" ? coat.clone().lerp(belly, 0.78) : coat.clone().lerp(belly, 0.52));
    return out;
  }

  if (part === "eyelid") {
    out.copy(coat).lerp(sec, 0.18);
    return out;
  }

  const st = Math.sin(theta);
  out.copy(coat);

  if (part === "torso") {
    const dorsal = smoothstep(0.18, 0.92, st);
    const ventral = smoothstep(-0.08, -0.78, st);
    out.lerp(sec, dorsal * (spec.pattern === "solid" ? 0.2 : 0.28));
    out.lerp(belly, ventral * 0.88);
    // Warm fluffy chest ruff in front
    const chestFront = smoothstep(0.06, 0.26, z) * smoothstep(0.28, -0.45, st);
    out.lerp(belly, chestFront * 0.85);

    if (spec.pattern === "saddle") {
      const saddleMask =
        smoothstep(-0.23, -0.08, z) * (1 - smoothstep(0.06, 0.19, z)) * smoothstep(-0.1, 0.45, st);
      out.lerp(sec, saddleMask * 0.92);
    } else if (spec.pattern === "spots") {
      const p1 = Math.exp(-((x - 0.105) ** 2 / 0.015 + (z - 0.03) ** 2 / 0.02 + (y - 0.415) ** 2 / 0.018));
      const p2 = Math.exp(-((x + 0.11) ** 2 / 0.016 + (z + 0.13) ** 2 / 0.02 + (y - 0.395) ** 2 / 0.018));
      const p3 = Math.exp(-((x - 0.04) ** 2 / 0.011 + (z + 0.22) ** 2 / 0.013 + (y - 0.41) ** 2 / 0.014));
      const spot = smoothstep(0.42, 0.58, Math.max(p1, p2, p3));
      out.lerp(sec, spot * 0.95);
    }
    const ao = 1 - smoothstep(-0.4, -1.0, st) * 0.09;
    out.multiplyScalar(ao);
    return out;
  }

  if (part === "head" || part === "jaw") {
    const lx = x;
    const ly = y - 0.585;
    const lz = z - 0.285;
    const muzzleMask = smoothstep(0.08, 0.18, lz) * smoothstep(0.06, -0.04, ly);
    const cheekMask =
      smoothstep(0.02, 0.11, lz) * smoothstep(0.03, -0.05, ly) * smoothstep(0.04, 0.13, Math.abs(lx));
    const crownDark = smoothstep(0.05, 0.15, ly) * (1 - smoothstep(0.08, 0.18, lz));

    if (spec.pattern === "mask") {
      out.lerp(sec, crownDark * 0.34);
      const faceLight = Math.max(muzzleMask * 0.94, cheekMask * 0.9);
      const blaze = Math.exp(-((lx * lx) / 0.0013)) * smoothstep(0.02, 0.12, lz) * smoothstep(0.14, 0.02, ly);
      out.lerp(belly, clamp01(Math.max(faceLight, blaze * 0.85)));
    } else if (spec.pattern === "spots") {
      const eyePatch = Math.exp(
        -(((lx + 0.072) ** 2) / 0.007 + ((ly - 0.038) ** 2) / 0.006 + ((lz - 0.092) ** 2) / 0.011),
      );
      out.lerp(sec, smoothstep(0.38, 0.58, eyePatch) * 0.95);
      out.lerp(belly, muzzleMask * 0.52);
    } else if (spec.pattern === "saddle") {
      out.lerp(sec, crownDark * 0.4);
      out.lerp(belly, muzzleMask * 0.68);
    } else {
      out.lerp(sec, crownDark * 0.16);
      out.lerp(belly, Math.max(muzzleMask * 0.5, cheekMask * 0.35));
    }

    if (part === "jaw") {
      out.lerp(belly, 0.8);
      out.multiplyScalar(0.95);
    }

    // Soft warm cheek blush for Pixar/stylized warmth
    const blushL = Math.exp(-(((lx - 0.098) ** 2) / 0.0018 + ((ly + 0.014) ** 2) / 0.0014 + ((lz - 0.112) ** 2) / 0.0022));
    const blushR = Math.exp(-(((lx + 0.098) ** 2) / 0.0018 + ((ly + 0.014) ** 2) / 0.0014 + ((lz - 0.112) ** 2) / 0.0022));
    const blush = clamp01(Math.max(blushL, blushR)) * 0.16;
    out.lerp(new THREE.Color(0xf29f96), blush);
    return out;
  }

  if (part === "earL" || part === "earR") {
    const isFront = smoothstep(0.22, 0.85, Math.sin(theta));
    const innerHollow = isFront * smoothstep(0.08, 0.3, u) * (1 - smoothstep(0.65, 0.92, u));
    const baseEar = spec.pattern === "spots" && part === "earL" ? sec : spec.pattern === "saddle" ? sec : coat;
    out.copy(baseEar).lerp(sec, smoothstep(0.32, 0.95, u) * 0.45);
    out.lerp(new THREE.Color(0xebb5a6), innerHollow * 0.66);
    return out;
  }

  if (part === "legFL" || part === "legFR" || part === "legBL" || part === "legBR") {
    // Seamless coat match at upper shoulder/thigh transitioning into cute creamy socks on lower shin & paws
    const sock = smoothstep(0.56, 0.88, u);
    const upperBlend = smoothstep(0.0, 0.35, u);
    out.lerp(belly, sock * (spec.pattern === "solid" ? 0.65 : 0.88));
    // Softly blend upper leg underside with torso countershading
    out.multiplyScalar(0.96 + 0.04 * upperBlend);
    return out;
  }

  if (part === "tail") {
    const tipLight = smoothstep(0.6, 0.94, u);
    const underLight = smoothstep(0.0, -0.75, st);
    out.lerp(sec, smoothstep(0.1, 0.58, u) * (1 - tipLight) * 0.32);
    out.lerp(belly, Math.max(tipLight * 0.84, underLight * 0.52));
    return out;
  }

  return out;
}

/** Builds a smooth closed-end lofted BufferGeometry with smooth vertex normals, colors & skin weights. */
function buildLoft(
  rings: readonly RingSample[],
  radialSegs: number,
  part: PartKind,
  spec: DogVariantSpec,
  capStart = true,
  capEnd = true,
): THREE.BufferGeometry {
  const nRings = rings.length;
  const cols = radialSegs;

  const positions: number[] = [];
  const colors: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  const indices: number[] = [];

  const fwd = new THREE.Vector3();
  const upHint = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const c = new THREE.Color();

  for (let r = 0; r < nRings; r++) {
    const ring = rings[r];
    fwd.set(ring.tx, ring.ty, ring.tz).normalize();
    upHint.set(ring.ux ?? 0, ring.uy ?? 1, ring.uz ?? 0);
    if (upHint.lengthSq() < 1e-4) upHint.set(0, 1, 0);
    upHint.normalize();
    if (Math.abs(fwd.dot(upHint)) > 0.96) upHint.set(0, 0, 1);
    right.crossVectors(upHint, fwd).normalize();
    up.crossVectors(fwd, right).normalize();

    for (let s = 0; s < cols; s++) {
      const theta = (s / cols) * Math.PI * 2;
      const ct = Math.cos(theta);
      const st = Math.sin(theta);
      let sx = ct * ring.rx;
      let sy = st * (st >= 0 ? ring.ryTop : ring.ryBot);
      if (ring.shape) {
        const [mx, my] = ring.shape(ct, st);
        sx *= mx;
        sy *= my;
      }
      const px = ring.cx + right.x * sx + up.x * sy;
      const py = ring.cy + right.y * sx + up.y * sy;
      const pz = ring.cz + right.z * sx + up.z * sy;

      positions.push(px, py, pz);
      evalFurColor(px, py, pz, part, ring.u, theta, spec, c);
      colors.push(c.r, c.g, c.b);
      skinIndices.push(...ring.skin.indices);
      skinWeights.push(...ring.skin.weights);
    }
  }

  for (let r = 0; r < nRings - 1; r++) {
    const rowA = r * cols;
    const rowB = (r + 1) * cols;
    for (let s = 0; s < cols; s++) {
      const sNext = (s + 1) % cols;
      const a = rowA + s;
      const b = rowA + sNext;
      const d = rowB + s;
      const e = rowB + sNext;
      indices.push(a, b, d, b, e, d);
    }
  }

  if (capStart) {
    const r0 = rings[0];
    const centerIdx = positions.length / 3;
    positions.push(r0.cx, r0.cy, r0.cz);
    evalFurColor(r0.cx, r0.cy, r0.cz, part, r0.u, 0, spec, c);
    colors.push(c.r, c.g, c.b);
    skinIndices.push(...r0.skin.indices);
    skinWeights.push(...r0.skin.weights);
    for (let s = 0; s < cols; s++) {
      const sNext = (s + 1) % cols;
      indices.push(centerIdx, sNext, s);
    }
  }

  if (capEnd) {
    const rLast = rings[nRings - 1];
    const lastRow = (nRings - 1) * cols;
    const centerIdx = positions.length / 3;
    positions.push(rLast.cx, rLast.cy, rLast.cz);
    evalFurColor(rLast.cx, rLast.cy, rLast.cz, part, rLast.u, 0, spec, c);
    colors.push(c.r, c.g, c.b);
    skinIndices.push(...rLast.skin.indices);
    skinWeights.push(...rLast.skin.weights);
    for (let s = 0; s < cols; s++) {
      const sNext = (s + 1) % cols;
      indices.push(centerIdx, lastRow + s, lastRow + sNext);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals(); // Smooth normals computed BEFORE toNonIndexed()!
  return geo;
}

/**
 * Transforms, computes SMOOTH vertex normals while still indexed, then converts to non-indexed
 * with vertex colors and skin weights for seamless merging into the main SkinnedMesh.
 */
function makeSkinnedPrimitive(
  rawGeo: THREE.BufferGeometry,
  pos: [number, number, number],
  rot: [number, number, number],
  scale: [number, number, number],
  skin: SkinTuple,
  part: PartKind,
  spec: DogVariantSpec,
): THREE.BufferGeometry {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...pos),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
    new THREE.Vector3(...scale),
  );
  rawGeo.applyMatrix4(m);
  rawGeo.computeVertexNormals(); // Smooth normals preserved across shared vertices!

  const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  rawGeo.dispose();
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== "position" && attr !== "normal") g.deleteAttribute(attr);
  }

  const count = g.attributes.position.count;
  const posAttr = g.attributes.position;
  const cols = new Float32Array(count * 3);
  const si = new Uint16Array(count * 4);
  const sw = new Float32Array(count * 4);
  const c = new THREE.Color();

  for (let i = 0; i < count; i++) {
    evalFurColor(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i), part, 0.5, 0, spec, c);
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
    for (let k = 0; k < 4; k++) {
      si[i * 4 + k] = skin.indices[k];
      sw[i * 4 + k] = skin.weights[k];
    }
  }
  g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  g.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4));
  g.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
  return g;
}

/** 1. Seamless sculpted Torso + Chest Ruff + Neck loft along the spine. */
function buildTorsoNeckGeo(spec: DogVariantSpec): THREE.BufferGeometry {
  const fl = 1 + (spec.fluff - 0.6) * 0.13;
  const controls: RingSample[] = [
    { cx: 0, cy: 0.362, cz: -0.312, tx: 0, ty: 0.02, tz: 1, rx: 0.036, ryTop: 0.036, ryBot: 0.036, skin: skin1(B.spine0), u: 0.0 },
    { cx: 0, cy: 0.364, cz: -0.28, tx: 0, ty: 0.02, tz: 1, rx: 0.122 * fl, ryTop: 0.1, ryBot: 0.105, skin: skin1(B.spine0), u: 0.08 },
    { cx: 0, cy: 0.366, cz: -0.215, tx: 0, ty: 0.01, tz: 1, rx: 0.158 * fl, ryTop: 0.124, ryBot: 0.13, skin: skin1(B.spine0), u: 0.18 },
    { cx: 0, cy: 0.368, cz: -0.14, tx: 0, ty: 0.01, tz: 1, rx: 0.158 * fl, ryTop: 0.12, ryBot: 0.12, skin: skin2(B.spine0, 0.68, B.spine1, 0.32), u: 0.3 },
    { cx: 0, cy: 0.372, cz: -0.05, tx: 0, ty: 0.02, tz: 1, rx: 0.146 * fl, ryTop: 0.116, ryBot: 0.11, skin: skin1(B.spine1), u: 0.44 },
    { cx: 0, cy: 0.382, cz: 0.045, tx: 0, ty: 0.05, tz: 1, rx: 0.16 * fl, ryTop: 0.126, ryBot: 0.142, skin: skin2(B.spine1, 0.48, B.spine2, 0.52), u: 0.58 },
    { cx: 0, cy: 0.396, cz: 0.14, tx: 0, ty: 0.12, tz: 1, rx: 0.172 * fl, ryTop: 0.132, ryBot: 0.162 * fl, skin: skin1(B.spine2), u: 0.7 },
    { cx: 0, cy: 0.418, cz: 0.212, tx: 0, ty: 0.38, tz: 0.92, rx: 0.152 * fl, ryTop: 0.122, ryBot: 0.15 * fl, skin: skin2(B.spine2, 0.55, B.neck, 0.45), u: 0.8 },
    { cx: 0, cy: 0.474, cz: 0.248, tx: 0, ty: 0.8, tz: 0.6, rx: 0.12 * fl, ryTop: 0.116, ryBot: 0.122 * fl, skin: skin1(B.neck), u: 0.89 },
    { cx: 0, cy: 0.542, cz: 0.275, tx: 0, ty: 0.9, tz: 0.44, rx: 0.108, ryTop: 0.102, ryBot: 0.102, skin: skin2(B.neck, 0.42, B.head, 0.58), u: 0.96 },
    { cx: 0, cy: 0.58, cz: 0.285, tx: 0, ty: 0.96, tz: 0.28, rx: 0.08, ryTop: 0.078, ryBot: 0.078, skin: skin1(B.head), u: 1.0 },
  ];
  return buildLoft(resampleRings(controls, 2), 16, "torso", spec, true, true);
}

/** 2. Sculpted Stylized-Realistic Head (plump dome cranium + plush cheeks + soft stop + friendly snout). */
function buildHeadGeo(spec: DogVariantSpec): THREE.BufferGeometry {
  const s = spec.snoutScale;
  const fl = 1 + (spec.fluff - 0.6) * 0.11;
  const hz = 0.285;
  const hy = 0.585;

  const cheekShape = (ct: number, st: number): [number, number] => {
    const cheek = st < 0.18 ? 1 + (1 - Math.abs(st + 0.22)) * 0.11 * fl : 1;
    const crown = st > 0.38 ? 1 - (st - 0.38) * 0.06 : 1;
    return [cheek * (0.99 + 0.03 * Math.abs(ct)), crown];
  };

  const muzzleShape = (ct: number, st: number): [number, number] => {
    const whiskerPad = st < 0.18 && st > -0.65 ? 1 + 0.13 * Math.abs(ct) : 1;
    return [whiskerPad, 1];
  };

  const controls: RingSample[] = [
    { cx: 0, cy: hy + 0.026, cz: hz - 0.142, tx: 0, ty: 0, tz: 1, rx: 0.028, ryTop: 0.028, ryBot: 0.028, skin: skin1(B.head), u: 0.0 },
    { cx: 0, cy: hy + 0.026, cz: hz - 0.118, tx: 0, ty: 0, tz: 1, rx: 0.104, ryTop: 0.108, ryBot: 0.092, skin: skin1(B.head), u: 0.12 },
    { cx: 0, cy: hy + 0.024, cz: hz - 0.058, tx: 0, ty: 0, tz: 1, rx: 0.148 * fl, ryTop: 0.144, ryBot: 0.12, shape: cheekShape, skin: skin1(B.head), u: 0.28 },
    // Widest rounded puppy dome + warm plush cheeks
    { cx: 0, cy: hy + 0.02, cz: hz + 0.018, tx: 0, ty: 0, tz: 1, rx: 0.156 * fl, ryTop: 0.148, ryBot: 0.122, shape: cheekShape, skin: skin1(B.head), u: 0.45 },
    // Brow plane (eyes sit neatly ahead of this ring)
    { cx: 0, cy: hy + 0.012, cz: hz + 0.086, tx: 0, ty: -0.04, tz: 1, rx: 0.134 * fl, ryTop: 0.122, ryBot: 0.104, shape: cheekShape, skin: skin1(B.head), u: 0.6 },
    // Soft anatomical stop
    { cx: 0, cy: hy - 0.012, cz: hz + 0.128, tx: 0, ty: -0.06, tz: 1, rx: 0.096, ryTop: 0.068, ryBot: 0.072, shape: muzzleShape, skin: skin1(B.head), u: 0.73 },
    // Friendly plush muzzle (wider & softer than before)
    { cx: 0, cy: hy - 0.018, cz: hz + 0.172 * s, tx: 0, ty: -0.03, tz: 1, rx: 0.078, ryTop: 0.055, ryBot: 0.054, shape: muzzleShape, skin: skin1(B.head), u: 0.85 },
    // Rounded snout tip supporting glossy nose
    { cx: 0, cy: hy - 0.016, cz: hz + 0.214 * s, tx: 0, ty: 0, tz: 1, rx: 0.058, ryTop: 0.043, ryBot: 0.038, shape: muzzleShape, skin: skin1(B.head), u: 0.94 },
    { cx: 0, cy: hy - 0.015, cz: hz + 0.232 * s, tx: 0, ty: 0, tz: 1, rx: 0.022, ryTop: 0.02, ryBot: 0.018, skin: skin1(B.head), u: 1.0 },
  ];
  return buildLoft(resampleRings(controls, 2), 16, "head", spec, true, true);
}

/** 3. Articulated Lower Jaw + Soft Chin + Hidden Pink Tongue. */
function buildJawGeo(spec: DogVariantSpec): THREE.BufferGeometry {
  const s = spec.snoutScale;
  const hz = 0.285;
  const hy = 0.585;
  const controls: RingSample[] = [
    { cx: 0, cy: hy - 0.062, cz: hz + 0.062, tx: 0, ty: 0, tz: 1, rx: 0.058, ryTop: 0.022, ryBot: 0.032, skin: skin1(B.jaw), u: 0.0 },
    { cx: 0, cy: hy - 0.062, cz: hz + 0.125, tx: 0, ty: 0.02, tz: 1, rx: 0.058, ryTop: 0.02, ryBot: 0.03, skin: skin1(B.jaw), u: 0.45 },
    { cx: 0, cy: hy - 0.054, cz: hz + 0.184 * s, tx: 0, ty: 0.04, tz: 1, rx: 0.045, ryTop: 0.016, ryBot: 0.024, skin: skin1(B.jaw), u: 0.85 },
    { cx: 0, cy: hy - 0.048, cz: hz + 0.205 * s, tx: 0, ty: 0.05, tz: 1, rx: 0.018, ryTop: 0.01, ryBot: 0.012, skin: skin1(B.jaw), u: 1.0 },
  ];
  const jawMesh = buildLoft(controls, 10, "jaw", spec, true, true);
  const tongue = makeSkinnedPrimitive(
    new THREE.SphereGeometry(0.03, 10, 8),
    [0, hy - 0.046, hz + 0.148 * s],
    [0.08, 0, 0],
    [0.92, 0.32, 1.48],
    skin1(B.jaw),
    "tongue",
    spec,
  );
  const merged = mergeGeometries([jawMesh.toNonIndexed(), tongue], false)!;
  jawMesh.dispose();
  tongue.dispose();
  return merged;
}

/** 4. Smooth Sculpted Heart-Shaped Dog Nose + Gentle W-Smile Seam. */
function buildNoseAndMouthGeo(spec: DogVariantSpec): THREE.BufferGeometry {
  const s = spec.snoutScale;
  const hz = 0.285;
  const hy = 0.585;
  const nz = hz + 0.228 * s;
  const ny = hy - 0.005;

  // Smooth rounded heart-shaped canine nose (two subtle upper lobes + soft lower tip)
  const noseMain = makeSkinnedPrimitive(
    new THREE.SphereGeometry(0.036, 14, 10),
    [0, ny + 0.002, nz],
    [0.14, 0, 0],
    [1.18, 0.78, 0.86],
    skin1(B.head),
    "nose",
    spec,
  );
  const noseLower = makeSkinnedPrimitive(
    new THREE.SphereGeometry(0.024, 10, 8),
    [0, ny - 0.014, nz - 0.004],
    [0.08, 0, 0],
    [0.74, 0.7, 0.85],
    skin1(B.head),
    "nose",
    spec,
  );

  // Delicate vertical philtrum + cozy visible W-smile curve tucked neatly along the whisker pad
  const philtrum = makeSkinnedPrimitive(
    new THREE.CylinderGeometry(0.004, 0.004, 0.024, 6),
    [0, ny - 0.026, nz - 0.002],
    [0.14, 0, 0],
    [1, 1, 1],
    skin1(B.head),
    "mouth",
    spec,
  );
  const smileL = makeSkinnedPrimitive(
    new THREE.TorusGeometry(0.023, 0.0042, 6, 12, Math.PI * 0.76),
    [0.021, ny - 0.03, nz - 0.013],
    [0.08, 0.34, Math.PI * 1.12],
    [1.14, 0.75, 1],
    skin1(B.head),
    "mouth",
    spec,
  );
  const smileR = makeSkinnedPrimitive(
    new THREE.TorusGeometry(0.023, 0.0042, 6, 12, Math.PI * 0.76),
    [-0.021, ny - 0.03, nz - 0.013],
    [0.08, -0.34, Math.PI * 1.1],
    [1.14, 0.75, 1],
    skin1(B.head),
    "mouth",
    spec,
  );

  const merged = mergeGeometries([noseMain, noseLower, philtrum, smileL, smileR], false)!;
  noseMain.dispose();
  noseLower.dispose();
  philtrum.dispose();
  smileL.dispose();
  smileR.dispose();
  return merged;
}

/** 5. Wide-Open Rested Eyelids + Soft Flush Eyebrow Pips. */
function buildEyelidsAndBrowsGeo(spec: DogVariantSpec): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [1, -1] as const) {
    const lidBone = side > 0 ? B.eyelidL : B.eyelidR;
    const browBone = side > 0 ? B.browL : B.browR;

    // Upper eyelid tucked high & back in rest pose (-0.72 rad) so eyes stay wide open, bright & joyful!
    // Rotating eyelidL/R bone forward (+0.95 rad) in Stage 2 smoothly closes the eye for blinks/sleep.
    const lidGeo = new THREE.SphereGeometry(0.044, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.34);
    parts.push(
      makeSkinnedPrimitive(
        lidGeo,
        [side * 0.068, 0.622, 0.41],
        [-0.72, side * 0.14, side * -0.04],
        [1.03, 1.03, 1.01],
        skin1(lidBone),
        "eyelid",
        spec,
      ),
    );

    // Soft flush oval eyebrow pips nestled gently against the brow ridge (smooth normals, warm & cute)
    parts.push(
      makeSkinnedPrimitive(
        new THREE.SphereGeometry(0.0185, 10, 8),
        [side * 0.066, 0.674, 0.409],
        [0.16, side * 0.2, side * -0.16],
        [1.24, 0.56, 0.48],
        skin1(browBone),
        "brow",
        spec,
      ),
    );
  }
  const merged = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * 6. Smooth Catmull-Rom Parametric Ears (pointy / semi / floppy) with cupped inner hollow & rounded tips.
 */
function buildEarRingSamples(side: 1 | -1, style: "pointy" | "semi" | "floppy"): RingSample[] {
  const bx = side * 0.104;
  const by = 0.692;
  const bz = 0.268;
  const bone = side > 0 ? B.earL : B.earR;

  const earShape = (_ct: number, st: number): [number, number] => [1, st > 0 ? 0.62 : 1.0];

  if (style === "pointy") {
    const ctrl: RingSample[] = [
      { cx: bx - side * 0.008, cy: by - 0.022, cz: bz, tx: side * 0.25, ty: 0.95, tz: 0.15, ux: 0, uy: 0, uz: 1, rx: 0.056, ryTop: 0.026, ryBot: 0.028, shape: earShape, skin: skin1(bone), u: 0.0 },
      { cx: bx + side * 0.014, cy: by + 0.025, cz: bz + 0.008, tx: side * 0.24, ty: 0.96, tz: 0.16, ux: 0, uy: 0, uz: 1, rx: 0.053, ryTop: 0.022, ryBot: 0.024, shape: earShape, skin: skin1(bone), u: 0.25 },
      { cx: bx + side * 0.03, cy: by + 0.07, cz: bz + 0.017, tx: side * 0.2, ty: 0.97, tz: 0.15, ux: 0, uy: 0, uz: 1, rx: 0.042, ryTop: 0.018, ryBot: 0.02, shape: earShape, skin: skin1(bone), u: 0.54 },
      { cx: bx + side * 0.042, cy: by + 0.114, cz: bz + 0.024, tx: side * 0.16, ty: 0.98, tz: 0.13, ux: 0, uy: 0, uz: 1, rx: 0.026, ryTop: 0.013, ryBot: 0.014, shape: earShape, skin: skin1(bone), u: 0.8 },
      { cx: bx + side * 0.048, cy: by + 0.142, cz: bz + 0.028, tx: side * 0.12, ty: 0.99, tz: 0.1, ux: 0, uy: 0, uz: 1, rx: 0.012, ryTop: 0.008, ryBot: 0.009, shape: earShape, skin: skin1(bone), u: 1.0 },
    ];
    return resampleRings(ctrl, 2);
  }

  if (style === "semi") {
    // Silky smooth puppy-ear arch folding softly forward-outward (zero origami creases!)
    const ctrl: RingSample[] = [
      { cx: bx - side * 0.008, cy: by - 0.022, cz: bz, tx: side * 0.3, ty: 0.94, tz: 0.16, ux: 0, uy: 0, uz: 1, rx: 0.056, ryTop: 0.026, ryBot: 0.028, shape: earShape, skin: skin1(bone), u: 0.0 },
      { cx: bx + side * 0.018, cy: by + 0.028, cz: bz + 0.01, tx: side * 0.38, ty: 0.88, tz: 0.28, ux: 0, uy: 0, uz: 1, rx: 0.053, ryTop: 0.022, ryBot: 0.024, shape: earShape, skin: skin1(bone), u: 0.26 },
      { cx: bx + side * 0.048, cy: by + 0.062, cz: bz + 0.036, tx: side * 0.45, ty: 0.22, tz: 0.86, ux: 0, uy: 1, uz: 0.2, rx: 0.046, ryTop: 0.018, ryBot: 0.02, shape: earShape, skin: skin1(bone), u: 0.54 },
      { cx: bx + side * 0.072, cy: by + 0.046, cz: bz + 0.074, tx: side * 0.32, ty: -0.58, tz: 0.74, ux: 0, uy: 0.7, uz: 0.7, rx: 0.035, ryTop: 0.014, ryBot: 0.016, shape: earShape, skin: skin1(bone), u: 0.8 },
      { cx: bx + side * 0.082, cy: by + 0.016, cz: bz + 0.094, tx: side * 0.18, ty: -0.82, tz: 0.54, ux: 0, uy: 0.4, uz: 0.9, rx: 0.018, ryTop: 0.009, ryBot: 0.01, shape: earShape, skin: skin1(bone), u: 1.0 },
    ];
    return resampleRings(ctrl, 2);
  }

  // Floppy: soft plush rounded teardrop ear curving gracefully from skull down beside the cheek
  const ctrl: RingSample[] = [
    { cx: bx - side * 0.012, cy: by - 0.024, cz: bz + 0.006, tx: side * 0.85, ty: 0.38, tz: 0.2, ux: 0, uy: 0.6, uz: 0.8, rx: 0.052, ryTop: 0.024, ryBot: 0.026, shape: earShape, skin: skin1(bone), u: 0.0 },
    { cx: bx + side * 0.036, cy: by - 0.022, cz: bz + 0.02, tx: side * 0.55, ty: -0.78, tz: 0.22, ux: 0, uy: 0.1, uz: 1, rx: 0.056, ryTop: 0.021, ryBot: 0.023, shape: earShape, skin: skin1(bone), u: 0.25 },
    { cx: bx + side * 0.062, cy: by - 0.078, cz: bz + 0.034, tx: side * 0.18, ty: -0.96, tz: 0.18, ux: 0, uy: 0, uz: 1, rx: 0.054, ryTop: 0.019, ryBot: 0.021, shape: earShape, skin: skin1(bone), u: 0.54 },
    { cx: bx + side * 0.069, cy: by - 0.138, cz: bz + 0.044, tx: side * 0.06, ty: -0.98, tz: 0.15, ux: 0, uy: 0, uz: 1, rx: 0.044, ryTop: 0.016, ryBot: 0.017, shape: earShape, skin: skin1(bone), u: 0.8 },
    { cx: bx + side * 0.068, cy: by - 0.174, cz: bz + 0.05, tx: 0, ty: -0.99, tz: 0.12, ux: 0, uy: 0, uz: 1, rx: 0.022, ryTop: 0.01, ryBot: 0.011, shape: earShape, skin: skin1(bone), u: 1.0 },
  ];
  return resampleRings(ctrl, 2);
}

function buildEarsGeo(spec: DogVariantSpec): THREE.BufferGeometry {
  const left = buildLoft(buildEarRingSamples(1, spec.earStyle), 10, "earL", spec, true, true);
  const right = buildLoft(buildEarRingSamples(-1, spec.earStyle), 10, "earR", spec, true, true);
  const merged = mergeGeometries([left.toNonIndexed(), right.toNonIndexed()], false)!;
  left.dispose();
  right.dispose();
  return merged;
}

/** 7. Four Seamless Anatomical 3-Bone Legs (tucked smoothly into ribcage/pelvis -> elbow/hock -> rounded paws). */
function buildLegsGeo(spec: DogVariantSpec): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const fl = 1 + (spec.fluff - 0.6) * 0.09;

  for (const side of [1, -1] as const) {
    const upB = side > 0 ? B.upperLegFL : B.upperLegFR;
    const loB = side > 0 ? B.lowerLegFL : B.lowerLegFR;
    const pwB = side > 0 ? B.pawFL : B.pawFR;
    const partF: PartKind = side > 0 ? "legFL" : "legFR";

    // Top ring tucked cleanly INSIDE ribcage so shoulder emerges organically with zero shelf!
    const frontCtrl: RingSample[] = [
      { cx: side * 0.072, cy: 0.39, cz: 0.156, tx: side * 0.4, ty: -0.9, tz: 0.04, ux: 0, uy: 0, uz: 1, rx: 0.046 * fl, ryTop: 0.058 * fl, ryBot: 0.058 * fl, skin: skin2(B.spine2, 0.7, upB, 0.3), u: 0.0 },
      { cx: side * 0.108, cy: 0.312, cz: 0.158, tx: 0, ty: -0.99, tz: -0.1, ux: 0, uy: 0, uz: 1, rx: 0.052 * fl, ryTop: 0.058 * fl, ryBot: 0.058 * fl, skin: skin1(upB), u: 0.22 },
      { cx: side * 0.106, cy: 0.214, cz: 0.148, tx: 0, ty: -0.99, tz: 0.12, ux: 0, uy: 0, uz: 1, rx: 0.043 * fl, ryTop: 0.046 * fl, ryBot: 0.045 * fl, skin: skin2(upB, 0.45, loB, 0.55), u: 0.48 },
      { cx: side * 0.103, cy: 0.122, cz: 0.165, tx: 0, ty: -0.98, tz: 0.18, ux: 0, uy: 0, uz: 1, rx: 0.038, ryTop: 0.04, ryBot: 0.04, skin: skin1(loB), u: 0.74 },
      { cx: side * 0.102, cy: 0.05, cz: 0.178, tx: 0, ty: -0.98, tz: 0.18, ux: 0, uy: 0, uz: 1, rx: 0.036, ryTop: 0.038, ryBot: 0.038, skin: skin2(loB, 0.35, pwB, 0.65), u: 0.92 },
      { cx: side * 0.102, cy: 0.016, cz: 0.185, tx: 0, ty: -0.98, tz: 0.18, ux: 0, uy: 0, uz: 1, rx: 0.028, ryTop: 0.028, ryBot: 0.028, skin: skin1(pwB), u: 1.0 },
    ];
    const fLoft = buildLoft(resampleRings(frontCtrl, 2), 10, partF, spec, true, true);
    parts.push(fLoft.toNonIndexed());
    fLoft.dispose();

    // Smooth rounded forepaw + subtle underside toe beans
    parts.push(
      makeSkinnedPrimitive(
        new THREE.SphereGeometry(0.046, 12, 8),
        [side * 0.102, 0.028, 0.204],
        [0, 0, 0],
        [0.94, 0.62, 1.24],
        skin1(pwB),
        partF,
        spec,
      ),
    );
    parts.push(
      makeSkinnedPrimitive(
        new THREE.SphereGeometry(0.02, 8, 6),
        [side * 0.102, 0.007, 0.194],
        [0, 0, 0],
        [1.05, 0.3, 0.95],
        skin1(pwB),
        "pad",
        spec,
      ),
    );
    for (const tx of [-0.019, 0, 0.019]) {
      parts.push(
        makeSkinnedPrimitive(
          new THREE.SphereGeometry(0.009, 6, 5),
          [side * 0.102 + tx, 0.007, 0.224 - Math.abs(tx) * 0.35],
          [0, 0, 0],
          [0.88, 0.3, 1.15],
          skin1(pwB),
          "pad",
          spec,
        ),
      );
    }

    // HIND LEG: tucked smoothly inside pelvis -> plush thigh/stifle -> angled hock -> rounded hindpaw
    const bUp = side > 0 ? B.upperLegBL : B.upperLegBR;
    const bLo = side > 0 ? B.lowerLegBL : B.lowerLegBR;
    const bPw = side > 0 ? B.pawBL : B.pawBR;
    const partB: PartKind = side > 0 ? "legBL" : "legBR";

    const backCtrl: RingSample[] = [
      { cx: side * 0.068, cy: 0.376, cz: -0.172, tx: side * 0.42, ty: -0.9, tz: 0.08, ux: 0, uy: 0, uz: 1, rx: 0.042 * fl, ryTop: 0.06 * fl, ryBot: 0.06 * fl, skin: skin2(B.spine0, 0.7, bUp, 0.3), u: 0.0 },
      { cx: side * 0.112, cy: 0.278, cz: -0.15, tx: 0, ty: -0.94, tz: -0.34, ux: 0, uy: 0, uz: 1, rx: 0.054 * fl, ryTop: 0.065 * fl, ryBot: 0.062 * fl, skin: skin1(bUp), u: 0.28 },
      { cx: side * 0.11, cy: 0.174, cz: -0.212, tx: 0, ty: -0.98, tz: 0.14, ux: 0, uy: 0, uz: 1, rx: 0.04, ryTop: 0.048, ryBot: 0.043, skin: skin2(bUp, 0.42, bLo, 0.58), u: 0.56 },
      { cx: side * 0.109, cy: 0.102, cz: -0.202, tx: 0, ty: -0.99, tz: 0.1, ux: 0, uy: 0, uz: 1, rx: 0.035, ryTop: 0.039, ryBot: 0.037, skin: skin1(bLo), u: 0.78 },
      { cx: side * 0.108, cy: 0.048, cz: -0.194, tx: 0, ty: -0.99, tz: 0.1, ux: 0, uy: 0, uz: 1, rx: 0.035, ryTop: 0.037, ryBot: 0.037, skin: skin2(bLo, 0.35, bPw, 0.65), u: 0.92 },
      { cx: side * 0.108, cy: 0.016, cz: -0.188, tx: 0, ty: -0.99, tz: 0.1, ux: 0, uy: 0, uz: 1, rx: 0.027, ryTop: 0.027, ryBot: 0.027, skin: skin1(bPw), u: 1.0 },
    ];
    const bLoft = buildLoft(resampleRings(backCtrl, 2), 10, partB, spec, true, true);
    parts.push(bLoft.toNonIndexed());
    bLoft.dispose();

    parts.push(
      makeSkinnedPrimitive(
        new THREE.SphereGeometry(0.044, 12, 8),
        [side * 0.108, 0.027, -0.168],
        [0, 0, 0],
        [0.94, 0.6, 1.22],
        skin1(bPw),
        partB,
        spec,
      ),
    );
    parts.push(
      makeSkinnedPrimitive(
        new THREE.SphereGeometry(0.019, 8, 6),
        [side * 0.108, 0.007, -0.178],
        [0, 0, 0],
        [1.0, 0.3, 0.95],
        skin1(bPw),
        "pad",
        spec,
      ),
    );
  }

  const merged = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  return merged;
}

/** 8. Silky Catmull-Rom 4-Bone Feathered Tail (curled spitz plume OR happy saber tail). */
function buildTailGeo(spec: DogVariantSpec): THREE.BufferGeometry {
  const fl = 1 + (spec.fluff - 0.6) * 0.24;
  const curled = spec.tailStyle === "curled";

  const controls: RingSample[] = curled
    ? [
        { cx: 0, cy: 0.39, cz: -0.275, tx: 0, ty: 0.68, tz: -0.73, rx: 0.04, ryTop: 0.04, ryBot: 0.04, skin: skin2(B.spine0, 0.35, B.tail0, 0.65), u: 0.0 },
        { cx: 0, cy: 0.455, cz: -0.34, tx: 0, ty: 0.9, tz: -0.43, rx: 0.054 * fl, ryTop: 0.058 * fl, ryBot: 0.054 * fl, skin: skin1(B.tail0), u: 0.22 },
        { cx: 0, cy: 0.542, cz: -0.362, tx: 0, ty: 0.94, tz: 0.34, rx: 0.062 * fl, ryTop: 0.066 * fl, ryBot: 0.062 * fl, skin: skin1(B.tail1), u: 0.48 },
        { cx: 0, cy: 0.598, cz: -0.305, tx: 0, ty: 0.22, tz: 0.97, rx: 0.056 * fl, ryTop: 0.058 * fl, ryBot: 0.054 * fl, skin: skin1(B.tail2), u: 0.72 },
        { cx: 0, cy: 0.578, cz: -0.232, tx: 0, ty: -0.45, tz: 0.89, rx: 0.038 * fl, ryTop: 0.04 * fl, ryBot: 0.038 * fl, skin: skin1(B.tail3), u: 0.9 },
        { cx: 0, cy: 0.548, cz: -0.205, tx: 0, ty: -0.65, tz: 0.75, rx: 0.015, ryTop: 0.015, ryBot: 0.015, skin: skin1(B.tail3), u: 1.0 },
      ]
    : [
        { cx: 0, cy: 0.39, cz: -0.275, tx: 0, ty: 0.55, tz: -0.83, rx: 0.038, ryTop: 0.038, ryBot: 0.038, skin: skin2(B.spine0, 0.35, B.tail0, 0.65), u: 0.0 },
        { cx: 0, cy: 0.448, cz: -0.348, tx: 0, ty: 0.72, tz: -0.69, rx: 0.05 * fl, ryTop: 0.052 * fl, ryBot: 0.056 * fl, skin: skin1(B.tail0), u: 0.24 },
        { cx: 0, cy: 0.526, cz: -0.405, tx: 0, ty: 0.84, tz: -0.54, rx: 0.053 * fl, ryTop: 0.053 * fl, ryBot: 0.062 * fl, skin: skin1(B.tail1), u: 0.5 },
        { cx: 0, cy: 0.608, cz: -0.442, tx: 0, ty: 0.92, tz: -0.38, rx: 0.044 * fl, ryTop: 0.044 * fl, ryBot: 0.05 * fl, skin: skin1(B.tail2), u: 0.76 },
        { cx: 0, cy: 0.676, cz: -0.46, tx: 0, ty: 0.96, tz: -0.25, rx: 0.025 * fl, ryTop: 0.025 * fl, ryBot: 0.027 * fl, skin: skin1(B.tail3), u: 0.92 },
        { cx: 0, cy: 0.712, cz: -0.466, tx: 0, ty: 0.98, tz: -0.18, rx: 0.011, ryTop: 0.011, ryBot: 0.011, skin: skin1(B.tail3), u: 1.0 },
      ];

  return buildLoft(resampleRings(controls, 2), 10, "tail", spec, true, true);
}

/** Builds the glossy Eyes mesh (1 draw call, parented directly to the `head` bone). */
function buildEyesMesh(spec: DogVariantSpec): {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  mat: THREE.MeshStandardMaterial;
} {
  const eyeTex = acquireEyeTexture(spec.irisHex);
  const parts: THREE.BufferGeometry[] = [];
  const headOrigin = new THREE.Vector3(0, 0.585, 0.285);

  for (const side of [1, -1] as const) {
    // Rotate sphere UV so front iris faces +Z; positioned cleanly forward of the brow bridge
    const g = new THREE.SphereGeometry(0.0415, 16, 12);
    g.rotateY(-Math.PI / 2);
    const localPos = new THREE.Vector3(side * 0.068, 0.622, 0.41).sub(headOrigin);
    const m = new THREE.Matrix4().compose(
      localPos,
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.02, side * 0.14, 0)),
      new THREE.Vector3(1.0, 1.04, 0.94),
    );
    g.applyMatrix4(m);
    parts.push(g.toNonIndexed());
    g.dispose();
  }

  const geo = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  const mat = new THREE.MeshStandardMaterial({
    map: eyeTex,
    roughness: 0.08,
    metalness: 0.04,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "dog-eyes";
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return { mesh, geo, mat };
}

/**
 * Builds the snug contoured Collar + Metallic Clasp Ring + Hanging Provider Tag as ONE merged mesh
 * (1 draw call!) aligned exactly around the neck cross-section (parented to `neck` bone).
 */
function buildCollarMesh(spec: DogVariantSpec): {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  mat: THREE.MeshStandardMaterial;
} {
  const fl = 1 + (spec.fluff - 0.6) * 0.13;
  // Local to `neck` bone at (0, 0.475, 0.235); neck ring center is at (0, 0.470, 0.246)
  const collarCenter = new THREE.Vector3(0, -0.005, 0.011);
  // Neck axis rises along (0, +0.84, +0.54) — torus local +Z aligns directly with neck axis!
  const neckAxis = new THREE.Vector3(0, 0.84, 0.54).normalize();
  const collarQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), neckAxis);
  const collarRadius = 0.123 * fl;

  const paintPart = (
    raw: THREE.BufferGeometry,
    pos: THREE.Vector3,
    quat: THREE.Quaternion,
    scale: THREE.Vector3,
    hex: number,
  ): THREE.BufferGeometry => {
    const m = new THREE.Matrix4().compose(pos, quat, scale);
    raw.applyMatrix4(m);
    raw.computeVertexNormals();
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    raw.dispose();
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== "position" && attr !== "normal") g.deleteAttribute(attr);
    }
    const col = new THREE.Color(hex);
    const count = g.attributes.position.count;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = col.r;
      arr[i * 3 + 1] = col.g;
      arr[i * 3 + 2] = col.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    return g;
  };

  // 1. Snug collar band hugging the neck fur cleanly
  const band = paintPart(
    new THREE.TorusGeometry(collarRadius, 0.017, 10, 22),
    collarCenter,
    collarQuat,
    new THREE.Vector3(1.0, 1.02, 1.0),
    spec.collarHex,
  );

  // Exact bottom-front point of the snug collar band (local (0, -1, 0) rotated by collarQuat)
  const frontDir = new THREE.Vector3(0, -1, 0).applyQuaternion(collarQuat).normalize();
  const claspPos = collarCenter.clone().addScaledVector(frontDir, collarRadius + 0.015);
  const claspQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0));

  // 2. Metallic clasp ring attached right to the collar front
  const clasp = paintPart(
    new THREE.TorusGeometry(0.014, 0.004, 6, 12),
    claspPos,
    claspQuat,
    new THREE.Vector3(1, 1, 1),
    0xdce0e8,
  );

  // 3. Beveled circular provider tag hanging directly from the clasp ring
  const tagPos = claspPos.clone().add(new THREE.Vector3(0, -0.032, 0.006));
  const tagQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, 0, 0));
  const tagDiskRaw = new THREE.CylinderGeometry(0.029, 0.029, 0.009, 16);
  tagDiskRaw.rotateX(Math.PI / 2);
  const tagDisk = paintPart(tagDiskRaw, tagPos, tagQuat, new THREE.Vector3(1, 1, 1), spec.tagHex);

  // 4. Metallic rim framing the provider tag
  const tagRim = paintPart(
    new THREE.TorusGeometry(0.029, 0.0036, 6, 16),
    tagPos,
    tagQuat,
    new THREE.Vector3(1, 1, 1),
    0xdce0e8,
  );

  const geo = mergeGeometries([band, clasp, tagDisk, tagRim], false)!;
  band.dispose();
  clasp.dispose();
  tagDisk.dispose();
  tagRim.dispose();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.42,
    metalness: 0.16,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "dog-collar";
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return { mesh, geo, mat };
}

export type BuiltDogV2 = {
  /** Root container scaled by spec.scale (ground at y = 0, faces +Z). */
  root: THREE.Group;
  /** Main articulated SkinnedMesh (1 draw call). */
  skinnedMesh: THREE.SkinnedMesh;
  /** Full 29-bone skeleton ready for AnimationMixer & look-at layer. */
  skeleton: THREE.Skeleton;
  /** Fast named bone lookup map. */
  bones: Record<DogBoneName, THREE.Bone>;
  /** Spec used to create this dog. */
  spec: DogVariantSpec;
  /** Triangle count across all meshes of this dog. */
  triangles: number;
  /** Releases all GPU geometries, materials, and shared texture ref-count. */
  dispose: () => void;
};

/**
 * Builds a complete, articulated stylized-realistic Dog v2 SkinnedMesh with 29-bone skeleton.
 */
export function createDogV2(spec: DogVariantSpec): BuiltDogV2 {
  const root = new THREE.Group();
  root.name = `dog-v2-${spec.variantId}`;

  // 1. Construct 29-bone anatomical skeleton hierarchy
  const boneList: THREE.Bone[] = [];
  const bones = {} as Record<DogBoneName, THREE.Bone>;
  const worldMap = new Map<DogBoneName, [number, number, number]>();

  for (const def of BONE_DEFS) {
    const bone = new THREE.Bone();
    bone.name = def.name;
    worldMap.set(def.name, def.worldPos);
    if (def.parent) {
      const pPos = worldMap.get(def.parent)!;
      bone.position.set(
        def.worldPos[0] - pPos[0],
        def.worldPos[1] - pPos[1],
        def.worldPos[2] - pPos[2],
      );
      bones[def.parent].add(bone);
    } else {
      bone.position.set(...def.worldPos);
    }
    boneList.push(bone);
    bones[def.name] = bone;
  }

  const skeleton = new THREE.Skeleton(boneList);

  // 2. Build and merge all skinned body parts into ONE cohesive SkinnedMesh (1 draw call!)
  const torso = buildTorsoNeckGeo(spec).toNonIndexed();
  const head = buildHeadGeo(spec).toNonIndexed();
  const jaw = buildJawGeo(spec);
  const noseMouth = buildNoseAndMouthGeo(spec);
  const lidsBrows = buildEyelidsAndBrowsGeo(spec);
  const ears = buildEarsGeo(spec);
  const legs = buildLegsGeo(spec);
  const tail = buildTailGeo(spec).toNonIndexed();

  const bodyParts = [torso, head, jaw, noseMouth, lidsBrows, ears, legs, tail];
  const bodyGeo = mergeGeometries(bodyParts, false)!;
  for (const g of bodyParts) g.dispose();

  const bodyMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.02,
  });

  const skinnedMesh = new THREE.SkinnedMesh(bodyGeo, bodyMat);
  skinnedMesh.name = "dog-body";
  skinnedMesh.castShadow = false;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;
  skinnedMesh.add(bones.root);
  skinnedMesh.bind(skeleton);
  root.add(skinnedMesh);

  // 3. Attach glossy Eyes mesh to `head` bone (1 draw call)
  const eyes = buildEyesMesh(spec);
  bones.head.add(eyes.mesh);

  // 4. Attach snug Collar + Provider Tag mesh to `neck` bone (1 draw call)
  const collar = buildCollarMesh(spec);
  bones.neck.add(collar.mesh);

  root.scale.setScalar(spec.scale);
  root.updateMatrixWorld(true);

  const countTris = (g: THREE.BufferGeometry) =>
    g.index ? g.index.count / 3 : g.attributes.position.count / 3;
  const triangles = Math.round(countTris(bodyGeo) + countTris(eyes.geo) + countTris(collar.geo));

  const dispose = () => {
    bodyGeo.dispose();
    bodyMat.dispose();
    eyes.geo.dispose();
    eyes.mat.dispose();
    releaseEyeTexture(spec.irisHex);
    collar.geo.dispose();
    collar.mat.dispose();
    root.clear();
  };

  return {
    root,
    skinnedMesh,
    skeleton,
    bones,
    spec,
    triangles,
    dispose,
  };
}
