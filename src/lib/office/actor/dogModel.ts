/**
 * Stylized-realistic cute Dog v2 character loader & variant painter (Stage 1b, docs/ofis-v4-kopek.md).
 *
 * Architecture (zero new npm dependencies, 100% original assets):
 * - Loads our own offline SDF-generated welded/indexed archetypes from `models/dog-v2.glb`
 *   (produced by `scripts/generate-dog-models.mjs`: smooth-min implicit surface -> Dual Surface Nets ->
 *   Taubin fairing -> analytical SDF gradient normals -> part-aware 29-bone skinning).
 * - Clones the matching welded archetype geometry (never splitting normals!) and paints rich organic
 *   vertex colors per variant (4 coat patterns: solid/mask/spots/saddle, back-to-belly countershading,
 *   painted brow marks — no floating stickers, darkened 3D mouth groove — no floating wire,
 *   pink inner-ear hollows, darker ear tips/muzzle where variant calls for it, paw pads, and baked SDF AO).
 * - Uses MeshPhysicalMaterial with soft coat-tinted fur sheen (`sheen: 0.44, roughness: 0.82`).
 * - Attaches glossy almond-round Eyes (70% colored iris, 40%-of-iris pupil, thin dark limbal rim,
 *   two bright catchlights), wet leather sculpted Nose (~1/3 muzzle width, low roughness + clearcoat),
 *   hidden blinkable Eyelids (0 draw calls when open), and snug Collar + Provider Tag (4 draw calls total).
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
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

type BoneDef = {
  name: DogBoneName;
  parent: DogBoneName | null;
  worldPos: [number, number, number];
};

/** Canonical standing 29-bone skeleton (ground y = 0, dog faces +Z, dog's left = +X). Matches generate-dog-models.mjs. */
export const BONE_DEFS: readonly BoneDef[] = [
  { name: "root", parent: null, worldPos: [0, 0, 0] },
  { name: "spine0", parent: "root", worldPos: [0, 0.365, -0.185] },
  { name: "spine1", parent: "spine0", worldPos: [0, 0.375, -0.02] },
  { name: "spine2", parent: "spine1", worldPos: [0, 0.388, 0.145] },
  { name: "neck", parent: "spine2", worldPos: [0, 0.468, 0.215] },
  { name: "head", parent: "neck", worldPos: [0, 0.568, 0.268] },
  { name: "jaw", parent: "head", worldPos: [0, 0.518, 0.325] },
  { name: "earL", parent: "head", worldPos: [0.082, 0.648, 0.262] },
  { name: "earR", parent: "head", worldPos: [-0.082, 0.648, 0.262] },
  { name: "eyelidL", parent: "head", worldPos: [0.05, 0.594, 0.347] },
  { name: "eyelidR", parent: "head", worldPos: [-0.05, 0.594, 0.347] },
  { name: "browL", parent: "head", worldPos: [0.048, 0.634, 0.348] },
  { name: "browR", parent: "head", worldPos: [-0.048, 0.634, 0.348] },
  { name: "upperLegFL", parent: "spine2", worldPos: [0.092, 0.395, 0.145] },
  { name: "lowerLegFL", parent: "upperLegFL", worldPos: [0.098, 0.242, 0.104] },
  { name: "pawFL", parent: "lowerLegFL", worldPos: [0.092, 0.052, 0.136] },
  { name: "upperLegFR", parent: "spine2", worldPos: [-0.092, 0.395, 0.145] },
  { name: "lowerLegFR", parent: "upperLegFR", worldPos: [-0.098, 0.242, 0.104] },
  { name: "pawFR", parent: "lowerLegFR", worldPos: [-0.092, 0.052, 0.136] },
  { name: "tail0", parent: "spine0", worldPos: [0, 0.405, -0.292] },
  { name: "tail1", parent: "tail0", worldPos: [0, 0.468, -0.358] },
  { name: "tail2", parent: "tail1", worldPos: [0, 0.548, -0.405] },
  { name: "tail3", parent: "tail2", worldPos: [0, 0.625, -0.428] },
  { name: "upperLegBL", parent: "spine0", worldPos: [0.096, 0.378, -0.175] },
  { name: "lowerLegBL", parent: "upperLegBL", worldPos: [0.096, 0.145, -0.226] },
  { name: "pawBL", parent: "lowerLegBL", worldPos: [0.094, 0.05, -0.2] },
  { name: "upperLegBR", parent: "spine0", worldPos: [-0.096, 0.378, -0.175] },
  { name: "lowerLegBR", parent: "upperLegBR", worldPos: [-0.096, 0.145, -0.226] },
  { name: "pawBR", parent: "lowerLegBR", worldPos: [-0.094, 0.05, -0.2] },
];

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

// ============================================================================
// Archetype GLB Loader & Shared Cache (loaded once from local public/models/dog-v2.glb)
// ============================================================================

let archetypeCache: Map<string, THREE.BufferGeometry> | null = null;
let archetypePromise: Promise<Map<string, THREE.BufferGeometry>> | null = null;

/** Preloads and caches all 6 SDF-generated dog archetype geometries from local `models/dog-v2.glb`. */
export function preloadDogArchetypes(): Promise<Map<string, THREE.BufferGeometry>> {
  if (archetypeCache) return Promise.resolve(archetypeCache);
  if (archetypePromise) return archetypePromise;

  archetypePromise = new Promise((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.load(
      "models/dog-v2.glb",
      (gltf) => {
        const map = new Map<string, THREE.BufferGeometry>();
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.geometry) {
            map.set(obj.name, obj.geometry);
          }
        });
        archetypeCache = map;
        resolve(map);
      },
      undefined,
      (err) => {
        archetypePromise = null;
        reject(err);
      },
    );
  });
  return archetypePromise;
}

export function areDogArchetypesLoaded(): boolean {
  return archetypeCache !== null;
}

// ============================================================================
// Shared Glossy Eye CanvasTexture (70% colored iris, 40%-of-iris pupil, thin limbal rim, 2 catchlights)
// ============================================================================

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
  const irisBright = iris.clone().offsetHSL(0.015, 0.16, 0.24);
  const irisRich = iris.clone().offsetHSL(0, 0.1, 0.08);
  const irisRim = iris.clone().multiplyScalar(0.32);

  // Soft warm sclera background
  g.fillStyle = "#faf6f0";
  g.fillRect(0, 0, 256, 256);

  // Subtle shading around far sclera edge
  const scGrad = g.createRadialGradient(128, 128, 74, 128, 128, 128);
  scGrad.addColorStop(0, "rgba(255,252,248,0)");
  scGrad.addColorStop(0.75, "rgba(210,196,184,0.2)");
  scGrad.addColorStop(1, "rgba(140,124,112,0.45)");
  g.fillStyle = scGrad;
  g.fillRect(0, 0, 256, 256);

  // Thin dark limbal ring framing the large colored iris (almost no eye white visible!)
  const irisR = 98;
  g.beginPath();
  g.arc(128, 128, irisR + 5, 0, Math.PI * 2);
  g.fillStyle = `#${irisRim.getHexString()}`;
  g.fill();

  // Rich luminous colored iris (fills nearly the entire visible eye aperture!)
  const iGrad = g.createRadialGradient(126, 148, 10, 128, 128, irisR);
  iGrad.addColorStop(0, `#${irisBright.getHexString()}`);
  iGrad.addColorStop(0.58, `#${irisRich.getHexString()}`);
  iGrad.addColorStop(0.88, `#${iris.clone().multiplyScalar(0.55).getHexString()}`);
  iGrad.addColorStop(1, `#${irisRim.getHexString()}`);
  g.beginPath();
  g.arc(128, 128, irisR, 0, Math.PI * 2);
  g.fillStyle = iGrad;
  g.fill();

  // Delicate painterly radial iris fibers for lifelike warmth
  g.save();
  g.translate(128, 128);
  for (let i = 0; i < 48; i++) {
    const ang = (i / 48) * Math.PI * 2;
    g.rotate(ang);
    g.strokeStyle = i % 2 === 0 ? "rgba(255, 240, 205, 0.2)" : "rgba(28, 16, 10, 0.14)";
    g.lineWidth = 2.0;
    g.beginPath();
    g.moveTo(24, 0);
    g.lineTo(irisR - 4, 0);
    g.stroke();
    g.rotate(-ang);
  }
  g.restore();

  // Warm lower-iris bounce glow (expressive animated-film sparkle)
  const glowGrad = g.createRadialGradient(128, 168, 6, 128, 166, 58);
  glowGrad.addColorStop(0, "rgba(255, 244, 212, 0.68)");
  glowGrad.addColorStop(0.6, "rgba(255, 228, 174, 0.3)");
  glowGrad.addColorStop(1, "rgba(255, 215, 150, 0)");
  g.beginPath();
  g.arc(128, 128, irisR - 2, 0, Math.PI * 2);
  g.fillStyle = glowGrad;
  g.fill();

  // Crisp velvety dark pupil (~40% of visible projected iris diameter: r = 24!)
  g.beginPath();
  g.arc(128, 127, 24, 0, Math.PI * 2);
  g.fillStyle = "#110d0b";
  g.fill();

  // Soft upper-lid contact shadow across top rim of eye
  const topSh = g.createLinearGradient(0, 34, 0, 82);
  topSh.addColorStop(0, "rgba(26, 18, 14, 0.2)");
  topSh.addColorStop(1, "rgba(26, 18, 14, 0)");
  g.fillStyle = topSh;
  g.fillRect(0, 0, 256, 86);

  // Two crisp bright catchlights (primary upper-left oval + tiny lower-right jewel sparkle)
  g.beginPath();
  g.ellipse(110, 104, 13.5, 10.5, -0.4, 0, Math.PI * 2);
  g.fillStyle = "rgba(255, 255, 255, 0.97)";
  g.fill();

  g.beginPath();
  g.arc(148, 148, 5.8, 0, Math.PI * 2);
  g.fillStyle = "rgba(255, 253, 248, 0.9)";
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

// ============================================================================
// Organic Coat Vertex Painting (No stickers, no floating lines — pure soft fur!)
// ============================================================================

function paintDogCoat(geo: THREE.BufferGeometry, spec: DogVariantSpec): void {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  const count = pos.count;

  const colors = new Float32Array(count * 3);
  const coat = new THREE.Color(spec.coatHex);
  const sec = new THREE.Color(spec.secondaryHex);
  const belly = new THREE.Color(spec.bellyHex);
  const noseCol = new THREE.Color(spec.noseHex);
  const earPink = new THREE.Color(0xe8b5a6);
  const padCol = new THREE.Color(0x4b3630);
  const blushCol = new THREE.Color(0xf0a096);
  const c = new THREE.Color();

  // Subtle per-variant parametric shaping on welded vertices (preserves smooth normals!)
  const snoutDelta = (spec.snoutScale - 1.0) * 0.032;
  const fluffDelta = (spec.fluff - 0.65) * 0.014;

  for (let i = 0; i < count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Subtle parametric snout length & cheek/chest fluff sculpting
    if (Math.abs(snoutDelta) > 1e-4 && z > 0.35 && y > 0.49 && y < 0.62) {
      const w = smoothstep(0.35, 0.44, z);
      z += snoutDelta * w;
      pos.setZ(i, z);
    }
    if (Math.abs(fluffDelta) > 1e-4) {
      const chestW = Math.exp(-(((z - 0.2) ** 2) / 0.012 + ((y - 0.365) ** 2) / 0.012));
      const cheekW = Math.exp(-(((Math.abs(x) - 0.085) ** 2) / 0.005 + ((z - 0.28) ** 2) / 0.008 + ((y - 0.545) ** 2) / 0.006));
      const push = (chestW + cheekW * 0.85) * fluffDelta;
      if (push !== 0) {
        x += norm.getX(i) * push;
        y += norm.getY(i) * push;
        z += norm.getZ(i) * push;
        pos.setXYZ(i, x, y, z);
      }
    }

    const ny = norm.getY(i);
    const region = uv ? uv.getX(i) : 0;
    const ao = uv ? uv.getY(i) : 1;

    // Region codes:
    // 0.0 = torso, 0.1 = head, 0.2 = earL, 0.3 = earR, 0.4 = tail,
    // 0.5 = leg, 0.6 = paw pad, 0.7 = mouth groove, 0.8 = inner ear hollow
    c.copy(coat);

    if (region > 0.55 && region < 0.65) {
      // Paw pads underneath
      c.copy(padCol);
    } else if (region > 0.75) {
      // Soft pink-tan inner ear hollow
      const earBase = spec.pattern === "saddle" ? sec : coat;
      c.copy(earBase).lerp(earPink, 0.62);
    } else if (region > 0.15 && region < 0.35) {
      // Outer ears: darker lush tips & variant spot/saddle color
      const isLeft = region < 0.25;
      const baseEar = spec.pattern === "spots" && isLeft ? sec : spec.pattern === "saddle" ? sec : coat;
      const tipFactor =
        spec.earStyle === "floppy"
          ? smoothstep(0.61, 0.49, y)
          : spec.earStyle === "semi"
            ? smoothstep(0.08, 0.14, Math.abs(x))
            : smoothstep(0.65, 0.77, y);
      c.copy(baseEar).lerp(sec, tipFactor * 0.58);
    } else if (region > 0.35 && region < 0.45) {
      // Plush feathered tail: warm mid-body transitioning to bright cream brush tip!
      const tailDist = Math.hypot(y - 0.405, z + 0.292);
      const tipLight = smoothstep(0.14, 0.26, tailDist);
      const underLight = smoothstep(0.05, -0.7, ny);
      c.lerp(sec, smoothstep(0.04, 0.15, tailDist) * (1 - tipLight) * 0.36);
      c.lerp(belly, Math.max(tipLight * 0.82, underLight * 0.45));
    } else if (region > 0.45 && region < 0.55) {
      // Anatomical legs: coat color seamlessly on thigh/shoulder -> soft cream socks toward paws
      const sock = smoothstep(0.18, 0.04, y);
      c.lerp(belly, sock * (spec.pattern === "solid" ? 0.68 : 0.88));
      // Gentle subtle shadow inside paw toe-separation grooves
      if (y < 0.042 && ao < 0.84) {
        c.multiplyScalar(0.84 + 0.16 * ao);
      }
    } else if (region > 0.05 && region < 0.15 || (region > 0.65 && region < 0.75)) {
      // HEAD + FACE (including soft mouth groove region 0.7!)
      const lx = x;
      const ly = y - 0.568;
      const lz = z - 0.268;

      const crownDark = smoothstep(0.03, 0.12, ly) * (1 - smoothstep(0.06, 0.15, lz));
      const muzzleLight = smoothstep(0.075, 0.155, lz) * smoothstep(0.05, -0.04, ly);
      const cheekLight =
        smoothstep(-0.01, 0.09, lz) * smoothstep(0.015, -0.05, ly) * smoothstep(0.04, 0.105, Math.abs(lx));
      const chinLight = smoothstep(-0.025, -0.06, ly) * smoothstep(0.04, 0.14, lz);

      if (spec.pattern === "mask") {
        c.lerp(sec, crownDark * 0.38);
        const faceMask = Math.max(muzzleLight * 0.94, cheekLight * 0.9, chinLight * 0.92);
        const blaze = Math.exp(-(lx * lx) / 0.0009) * smoothstep(0.04, 0.11, lz) * smoothstep(0.11, 0.02, ly);
        c.lerp(belly, clamp01(Math.max(faceMask, blaze * 0.82)));
      } else if (spec.pattern === "spots") {
        // Adorable mocha eye patch on right side (-X)
        const patch = Math.exp(
          -(((lx + 0.055) ** 2) / 0.0038 + ((ly - 0.028) ** 2) / 0.0032 + ((lz - 0.082) ** 2) / 0.0065),
        );
        c.lerp(sec, smoothstep(0.36, 0.58, patch) * 0.94);
        c.lerp(belly, Math.max(muzzleLight * 0.52, chinLight * 0.65));
      } else if (spec.pattern === "saddle") {
        c.lerp(sec, crownDark * 0.42);
        c.lerp(belly, Math.max(muzzleLight * 0.65, chinLight * 0.78));
        // Subtle darker snout bridge shading for saddle dogs (shepherd/corgi charm)
        const bridgeDark = smoothstep(0.09, 0.165, lz) * smoothstep(0.005, 0.032, ly) * Math.exp(-(lx * lx) / 0.0012);
        c.lerp(sec, bridgeDark * 0.32);
      } else {
        c.lerp(sec, crownDark * 0.18);
        c.lerp(belly, Math.max(muzzleLight * 0.5, cheekLight * 0.34, chinLight * 0.65));
      }

      // Relaxed, slightly raised friendly brow pips painted smoothly into coat (NEVER frowning!)
      const browL = Math.exp(
        -(((lx - 0.048) ** 2) / 0.00036 + ((ly - 0.072) ** 2) / 0.00016 + ((lz - 0.082) ** 2) / 0.00042),
      );
      const browR = Math.exp(
        -(((lx + 0.048) ** 2) / 0.00036 + ((ly - 0.072) ** 2) / 0.00016 + ((lz - 0.082) ** 2) / 0.00042),
      );
      const browMask = smoothstep(0.32, 0.72, Math.max(browL, browR));
      const browTint = spec.pattern === "spots" ? coat.clone().lerp(sec, 0.16) : belly;
      c.lerp(browTint, browMask * (spec.pattern === "solid" ? 0.45 : 0.72));

      // Gentle soft orbital lining around the deeper eye socket (softer so neutral face stays sweet!)
      const eyeRimL = Math.hypot(lx - 0.05, ly - 0.026, lz - 0.081);
      const eyeRimR = Math.hypot(lx + 0.05, ly - 0.026, lz - 0.081);
      const eyeRim = 1 - smoothstep(0.024, 0.034, Math.min(eyeRimL, eyeRimR));
      c.lerp(noseCol, eyeRim * 0.24);

      // Gentle rosy cheek warmth
      const blush = Math.max(
        Math.exp(-(((lx - 0.072) ** 2) / 0.001 + ((ly + 0.01) ** 2) / 0.0008 + ((lz - 0.082) ** 2) / 0.0014)),
        Math.exp(-(((lx + 0.072) ** 2) / 0.001 + ((ly + 0.01) ** 2) / 0.0008 + ((lz - 0.082) ** 2) / 0.0014)),
      );
      c.lerp(blushCol, clamp01(blush) * 0.14);

      // Soft sculpted smiling mouth crease shading (smooth gradient, zero jaggedness or floating wire!)
      if (region > 0.65 && region < 0.75) {
        c.lerp(noseCol, 0.38);
      }
    } else {
      // TORSO + NECK + CHEST FLUFF
      const dorsal = smoothstep(0.15, 0.9, ny);
      const ventral = smoothstep(-0.05, -0.75, ny);
      c.lerp(sec, dorsal * (spec.pattern === "solid" ? 0.22 : 0.3));
      c.lerp(belly, ventral * 0.88);

      // Fluffy warm cream chest ruff
      const chestRuff = smoothstep(0.08, 0.24, z) * smoothstep(0.46, 0.31, y) * smoothstep(0.55, -0.35, ny);
      c.lerp(belly, chestRuff * 0.86);

      if (spec.pattern === "saddle") {
        const saddle =
          smoothstep(-0.22, -0.06, z) * (1 - smoothstep(0.06, 0.18, z)) * smoothstep(-0.1, 0.45, ny);
        c.lerp(sec, saddle * 0.92);
      } else if (spec.pattern === "spots") {
        const p1 = Math.exp(-((x - 0.085) ** 2 / 0.01 + (z - 0.03) ** 2 / 0.014 + (y - 0.41) ** 2 / 0.012));
        const p2 = Math.exp(-((x + 0.088) ** 2 / 0.012 + (z + 0.14) ** 2 / 0.015 + (y - 0.39) ** 2 / 0.012));
        const p3 = Math.exp(-((x - 0.035) ** 2 / 0.008 + (z + 0.22) ** 2 / 0.01 + (y - 0.405) ** 2 / 0.01));
        const spot = smoothstep(0.4, 0.58, Math.max(p1, p2, p3));
        c.lerp(sec, spot * 0.94);
      }
    }

    // Soft natural SDF ambient occlusion (never harsh — keeps pastel warmth!)
    const aoFactor = 0.72 + 0.28 * ao;
    c.multiplyScalar(aoFactor);

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  pos.needsUpdate = true;
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

// ============================================================================
// Glossy Almond-Round Eyes + Wet Sculpted Nose + Snug Collar & Provider Tag
// ============================================================================

/**
 * Builds soft curved upper eyelids covering the top ~15% of each eye at rest (friendly, sweet gaze)
 * and rotating smoothly over the eyeball when eyelidL/R bones animate during blinks & sleep.
 * Merged directly into `bodyGeo` (0 extra draw calls, same velvety fur sheen!).
 */
function buildSkinnedEyelidsGeo(spec: DogVariantSpec): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const coat = new THREE.Color(spec.coatHex);
  const sec = new THREE.Color(spec.secondaryHex);

  for (const side of [1, -1] as const) {
    const boneIdx = side > 0 ? 9 : 10; // eyelidL / eyelidR
    // Soft upper eyelid covering ~8-10% of the top of the eye at rest, lifted slightly at the outer corner
    // (+rotZ on +X left eye lifts outer corner UP -> friendly, happy, relaxed expression, never sad!)
    const g = new THREE.SphereGeometry(0.0274, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.36);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(side * 0.05, 0.594, 0.347),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.68, side * 0.14, side * 0.11)),
      new THREE.Vector3(1.04, 1.0, 0.96),
    );
    g.applyMatrix4(m);
    g.computeVertexNormals();

    // Ensure matching attribute set with bodyGeo (position, normal, uv, color, skinIndex, skinWeight)
    const count = g.attributes.position.count;
    const lidColor =
      spec.pattern === "spots" && side < 0 ? sec.clone() : coat.clone().lerp(sec, 0.12);
    const cols = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2);
    const si = new Uint8Array(count * 4);
    const sw = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      cols[i * 3] = lidColor.r;
      cols[i * 3 + 1] = lidColor.g;
      cols[i * 3 + 2] = lidColor.b;
      uvs[i * 2] = 0.1;
      uvs[i * 2 + 1] = 0.95;
      si[i * 4] = boneIdx;
      sw[i * 4] = 1;
    }
    g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    g.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4));
    g.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
    parts.push(g);
  }
  const merged = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  return merged;
}

function buildEyesMesh(
  spec: DogVariantSpec,
  sharedMat?: THREE.Material,
): {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  ownsMat: boolean;
} {
  const parts: THREE.BufferGeometry[] = [];
  const headOrigin = new THREE.Vector3(0, 0.568, 0.268);

  for (const side of [1, -1] as const) {
    // ~13% smaller & set deeper inside orbital socket so eyes NEVER bulge ("bug-eyed" fixed!)
    const g = new THREE.SphereGeometry(0.0258, 14, 10);
    g.rotateY(-Math.PI / 2);
    const localPos = new THREE.Vector3(side * 0.05, 0.594, 0.347).sub(headOrigin);
    const m = new THREE.Matrix4().compose(
      localPos,
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.03, side * 0.14, side * -0.04)),
      new THREE.Vector3(1.03, 1.0, 0.92),
    );
    g.applyMatrix4(m);
    parts.push(g);
  }

  const geo = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  const mat =
    sharedMat ??
    new THREE.MeshPhysicalMaterial({
      map: acquireEyeTexture(spec.irisHex),
      roughness: 0.08,
      metalness: 0.02,
      clearcoat: 0.85,
      clearcoatRoughness: 0.06,
    });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "dog-eyes";
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return { mesh, geo, mat, ownsMat: !sharedMat };
}

/**
 * Builds a sleek, slightly wet sculpted canine nose (~1/3 of muzzle width) with subtle nostril contour.
 * Parented to `head` bone (1 draw call).
 */
function buildWetNoseMesh(
  spec: DogVariantSpec,
  sharedMat?: THREE.Material,
): {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  ownsMat: boolean;
} {
  const snoutDelta = (spec.snoutScale - 1.0) * 0.032;
  const headOrigin = new THREE.Vector3(0, 0.568, 0.268);
  const nosePos = new THREE.Vector3(0, 0.561, 0.453 + snoutDelta).sub(headOrigin);

  // Sculpted inverted-heart canine nose built from one smooth deformed sphere (welded indexed!)
  const geo = new THREE.SphereGeometry(0.0205, 12, 10);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // Wider rounded top pad, narrower soft tapered lower bridge (classic dog-nose heart silhouette)
    const yNorm = y / 0.0195; // -1..+1
    const widthScale = 1.06 + 0.14 * yNorm;
    x *= widthScale;
    y *= 0.72;
    z *= 0.82;
    // Subtle central nasal septum dimple on front lower edge
    if (z > 0.004 && y < 0.002) {
      z -= Math.exp(-(x * x) / 0.00003) * 0.0022;
    }
    // Subtle twin nostril recesses on upper-front sides
    const nDist = Math.min(
      Math.hypot(x - 0.0085, y - 0.001, z - 0.013),
      Math.hypot(x + 0.0085, y - 0.001, z - 0.013),
    );
    if (nDist < 0.006) {
      z -= (1 - nDist / 0.006) * 0.0025;
    }
    pos.setXYZ(i, x + nosePos.x, y + nosePos.y, z + nosePos.z);
  }
  geo.computeVertexNormals();

  const mat =
    sharedMat ??
    new THREE.MeshPhysicalMaterial({
      color: spec.noseHex,
      roughness: 0.2,
      metalness: 0.04,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
    });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "dog-nose";
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return { mesh, geo, mat, ownsMat: !sharedMat };
}

/**
 * Builds the snug contoured Collar + Metallic Clasp Ring + Hanging Provider Tag as ONE merged mesh
 * (1 draw call!) aligned directly around the puppy neck axis (parented to `neck` bone).
 */
function buildCollarMesh(
  spec: DogVariantSpec,
  sharedMat?: THREE.Material,
): {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  ownsMat: boolean;
} {
  // Local to `neck` bone at (0, 0.468, 0.215); neck cross-section center at (0, 0.460, 0.205)
  const collarCenter = new THREE.Vector3(0, -0.008, -0.006);
  // Neck rises along (0, +0.84, +0.54) — torus local +Z aligns directly with neck axis!
  const neckAxis = new THREE.Vector3(0, 0.84, 0.54).normalize();
  const collarQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), neckAxis);
  const collarRadius = 0.098;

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

  // 1. Snug contoured collar band wrapping the neck cleanly
  const band = paintPart(
    new THREE.TorusGeometry(collarRadius, 0.015, 8, 20),
    collarCenter,
    collarQuat,
    new THREE.Vector3(1.0, 1.04, 1.0),
    spec.collarHex,
  );

  // Exact bottom-front point of collar band
  const frontDir = new THREE.Vector3(0, -1, 0).applyQuaternion(collarQuat).normalize();
  const claspPos = collarCenter.clone().addScaledVector(frontDir, collarRadius + 0.014);
  const claspQuat = new THREE.Quaternion();

  // 2. Metallic clasp loop
  const clasp = paintPart(
    new THREE.TorusGeometry(0.012, 0.0036, 6, 10),
    claspPos,
    claspQuat,
    new THREE.Vector3(1, 1, 1),
    0xdce0e8,
  );

  // 3. Beveled circular provider tag hanging directly from clasp
  const tagPos = claspPos.clone().add(new THREE.Vector3(0, -0.028, 0.006));
  const tagQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, 0, 0));
  const tagDiskRaw = new THREE.CylinderGeometry(0.025, 0.025, 0.008, 14);
  tagDiskRaw.rotateX(Math.PI / 2);
  const tagDisk = paintPart(tagDiskRaw, tagPos, tagQuat, new THREE.Vector3(1, 1, 1), spec.tagHex);

  // 4. Metallic rim framing the tag
  const tagRim = paintPart(
    new THREE.TorusGeometry(0.025, 0.0032, 6, 14),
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

  const mat =
    sharedMat ??
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.42,
      metalness: 0.16,
    });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "dog-collar";
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return { mesh, geo, mat, ownsMat: !sharedMat };
}

export type BuiltDogV2 = {
  /** Root container scaled by spec.scale (ground at y = 0, faces +Z). */
  root: THREE.Group;
  /** Main articulated SkinnedMesh (welded indexed implicit surface, 1 draw call). */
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
 * Builds a lightweight headless 29-bone Dog v2 skeleton rig (no DOM / Canvas / GLB required)
 * for Node unit testing of AnimationMixer crossfades, flip-flop safety, and walk foot-sliding.
 */
export function createHeadlessDogRig(spec: DogVariantSpec): BuiltDogV2 {
  const root = new THREE.Group();
  root.name = `dog-v2-headless-${spec.variantId}`;
  const boneList: THREE.Bone[] = [];
  const bones = {} as Record<DogBoneName, THREE.Bone>;
  const worldMap = new Map<DogBoneName, [number, number, number]>();
  for (const def of BONE_DEFS) {
    const bone = new THREE.Bone();
    bone.name = def.name;
    worldMap.set(def.name, def.worldPos);
    if (def.parent) {
      const pPos = worldMap.get(def.parent)!;
      bone.position.set(def.worldPos[0] - pPos[0], def.worldPos[1] - pPos[1], def.worldPos[2] - pPos[2]);
      bones[def.parent].add(bone);
    } else {
      bone.position.set(...def.worldPos);
    }
    boneList.push(bone);
    bones[def.name] = bone;
  }
  const skeleton = new THREE.Skeleton(boneList);
  const geo = new THREE.BufferGeometry();
  const mat = new THREE.MeshBasicMaterial();
  const skinnedMesh = new THREE.SkinnedMesh(geo, mat);
  skinnedMesh.add(bones.root);
  skinnedMesh.bind(skeleton);
  root.add(skinnedMesh);
  root.scale.setScalar(spec.scale);
  root.updateMatrixWorld(true);
  return {
    root,
    skinnedMesh,
    skeleton,
    bones,
    spec,
    triangles: 0,
    dispose: () => {
      skeleton.dispose();
      geo.dispose();
      mat.dispose();
      root.clear();
    },
  };
}

// Ref-counted shared materials for Office v4 (21 dogs share lightweight Standard materials, zero GPU leaks!)
let officeBodyMat: THREE.MeshStandardMaterial | null = null;
let officeCollarMat: THREE.MeshStandardMaterial | null = null;
let officeNoseMat: THREE.MeshStandardMaterial | null = null;
let officeSharedRefCount = 0;
const officeEyeMats = new Map<number, { mat: THREE.MeshStandardMaterial; refs: number }>();

function acquireOfficeSharedMats(irisHex: number): {
  body: THREE.MeshStandardMaterial;
  collar: THREE.MeshStandardMaterial;
  nose: THREE.MeshStandardMaterial;
  eye: THREE.MeshStandardMaterial;
} {
  if (!officeBodyMat) {
    officeBodyMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.0,
    });
  }
  if (!officeCollarMat) {
    officeCollarMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.42,
      metalness: 0.16,
    });
  }
  if (!officeNoseMat) {
    officeNoseMat = new THREE.MeshStandardMaterial({
      color: 0x261d18,
      roughness: 0.18,
      metalness: 0.05,
    });
  }
  officeSharedRefCount++;

  let eyeEntry = officeEyeMats.get(irisHex);
  if (!eyeEntry) {
    const tex = acquireEyeTexture(irisHex);
    eyeEntry = {
      mat: new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.12,
        metalness: 0.02,
      }),
      refs: 0,
    };
    officeEyeMats.set(irisHex, eyeEntry);
  }
  eyeEntry.refs++;

  return { body: officeBodyMat, collar: officeCollarMat, nose: officeNoseMat, eye: eyeEntry.mat };
}

function releaseOfficeSharedMats(irisHex: number): void {
  officeSharedRefCount = Math.max(0, officeSharedRefCount - 1);
  if (officeSharedRefCount === 0) {
    officeBodyMat?.dispose();
    officeBodyMat = null;
    officeCollarMat?.dispose();
    officeCollarMat = null;
    officeNoseMat?.dispose();
    officeNoseMat = null;
  }
  const eyeEntry = officeEyeMats.get(irisHex);
  if (eyeEntry) {
    eyeEntry.refs--;
    if (eyeEntry.refs <= 0) {
      eyeEntry.mat.dispose();
      officeEyeMats.delete(irisHex);
      releaseEyeTexture(irisHex);
    }
  }
}

/**
 * Builds a complete, articulated stylized-realistic Dog v2 SkinnedMesh from the cached SDF archetypes.
 * Requires `await preloadDogArchetypes()` to have completed first.
 * Pass `{ officeMode: true }` in Office v4 to share lightweight PBR materials across all 21 dogs.
 */
export function createDogV2(spec: DogVariantSpec, opts?: { officeMode?: boolean }): BuiltDogV2 {
  if (!archetypeCache) {
    throw new Error("Dog v2 archetypes not loaded — call preloadDogArchetypes() first.");
  }
  const archKey = `dog_${spec.earStyle}_${spec.tailStyle}`;
  const templateGeo = archetypeCache.get(archKey) ?? archetypeCache.values().next().value;
  if (!templateGeo) {
    throw new Error(`Missing Dog v2 archetype geometry: ${archKey}`);
  }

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

  // 2. Clone welded indexed SDF geometry, paint organic coat colors, & merge soft blinkable eyelids (0 extra draw calls!)
  const paintedBody = templateGeo.clone();
  paintDogCoat(paintedBody, spec);
  const eyelidsGeo = buildSkinnedEyelidsGeo(spec);
  // Ensure matching index & skinIndex types (Uint16 / Uint8) before indexed merge
  const bodySkinIdx = paintedBody.attributes.skinIndex;
  if (bodySkinIdx && !(bodySkinIdx.array instanceof Uint8Array)) {
    const u8 = new Uint8Array(bodySkinIdx.array.length);
    for (let i = 0; i < u8.length; i++) u8[i] = bodySkinIdx.array[i];
    paintedBody.setAttribute("skinIndex", new THREE.BufferAttribute(u8, 4));
  }
  const bodyGeo = mergeGeometries([paintedBody, eyelidsGeo], false)!;
  paintedBody.dispose();
  eyelidsGeo.dispose();

  const officeMode = Boolean(opts?.officeMode);
  const sharedOffice = officeMode ? acquireOfficeSharedMats(spec.irisHex) : null;

  // Soft velvety fur material (Studio: Physical+sheen; Office: shared Standard for <=6ms 21-dog budget!)
  const bodyMat: THREE.Material = sharedOffice
    ? sharedOffice.body
    : new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        roughness: 0.82,
        metalness: 0.0,
        sheen: 0.44,
        sheenRoughness: 0.65,
        sheenColor: new THREE.Color(spec.coatHex).lerp(new THREE.Color(0xfffaf2), 0.58),
      });

  const skinnedMesh = new THREE.SkinnedMesh(bodyGeo, bodyMat);
  skinnedMesh.name = "dog-body";
  skinnedMesh.castShadow = false;
  skinnedMesh.receiveShadow = !officeMode;
  skinnedMesh.frustumCulled = false;
  skinnedMesh.add(bones.root);
  skinnedMesh.bind(skeleton);
  root.add(skinnedMesh);

  // 3. Attach glossy Eyes mesh to `head` bone (1 draw call)
  const eyes = buildEyesMesh(spec, sharedOffice?.eye);
  bones.head.add(eyes.mesh);

  // 4. Attach wet sculpted Nose mesh to `head` bone (1 draw call)
  const nose = buildWetNoseMesh(spec, sharedOffice?.nose);
  bones.head.add(nose.mesh);

  // 5. Attach snug Collar + Provider Tag mesh to `neck` bone (1 draw call)
  const collar = buildCollarMesh(spec, sharedOffice?.collar);
  bones.neck.add(collar.mesh);

  root.scale.setScalar(spec.scale);
  root.updateMatrixWorld(true);

  const countTris = (g: THREE.BufferGeometry) =>
    g.index ? g.index.count / 3 : g.attributes.position.count / 3;
  const triangles = Math.round(
    countTris(bodyGeo) + countTris(eyes.geo) + countTris(nose.geo) + countTris(collar.geo),
  );

  const dispose = () => {
    skeleton.dispose();
    bodyGeo.dispose();
    if (!sharedOffice) bodyMat.dispose();
    eyes.geo.dispose();
    if (eyes.ownsMat) {
      eyes.mat.dispose();
      releaseEyeTexture(spec.irisHex);
    }
    nose.geo.dispose();
    if (nose.ownsMat) nose.mat.dispose();
    collar.geo.dispose();
    if (collar.ownsMat) collar.mat.dispose();
    if (sharedOffice) releaseOfficeSharedMats(spec.irisHex);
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
