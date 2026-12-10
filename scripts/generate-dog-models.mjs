/**
 * Offline Implicit-Surface (SDF) Dog v2 Model Generator (Stage 1b).
 *
 * Builds 100% original, organic, watertight canine archetypes using:
 * 1. Smooth-min (smin) union of anatomical ellipsoids & tapered capsules:
 *    skull dome, cheeks, soft stop, 1/3-length muzzle, whisker pads, chin, recessed eye sockets,
 *    sculpted 3D mouth smile groove, neck, chest fluff, ribcage, waist tuck, hips,
 *    muscular shoulders & thighs, real elbow & angled canine hock, tapered wrists,
 *    rounded paws with sculpted toe-separation grooves & underside pads,
 *    thick-to-thin cupped ears (pointy / semi / floppy), and fluffy curved tails (curled / straight).
 * 2. Dual Surface Nets polygonization + Newton projection onto f(p) = 0.
 * 3. Shrink-free Taubin fairing (4 passes) + analytical SDF gradient normals (zero split normals!).
 * 4. Part-aware smooth distance-based skinning to the canonical 29-bone skeleton (max 4 influences).
 * 5. Packs all 6 (earStyle x tailStyle) welded indexed archetypes into public/models/dog-v2.glb.
 *
 * Zero external dependencies — pure Node + standard glTF 2.0 binary (.glb) writer.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

// Canonical 29-bone skeleton (must match src/lib/office/actor/dogModel.ts BONE_DEFS!)
const BONE_DEFS = [
  { name: "root", parent: null, p: [0, 0, 0] }, // 0
  { name: "spine0", parent: "root", p: [0, 0.365, -0.185] }, // 1
  { name: "spine1", parent: "spine0", p: [0, 0.375, -0.02] }, // 2
  { name: "spine2", parent: "spine1", p: [0, 0.388, 0.145] }, // 3
  { name: "neck", parent: "spine2", p: [0, 0.468, 0.215] }, // 4
  { name: "head", parent: "neck", p: [0, 0.568, 0.268] }, // 5
  { name: "jaw", parent: "head", p: [0, 0.518, 0.325] }, // 6
  { name: "earL", parent: "head", p: [0.082, 0.648, 0.262] }, // 7
  { name: "earR", parent: "head", p: [-0.082, 0.648, 0.262] }, // 8
  { name: "eyelidL", parent: "head", p: [0.05, 0.594, 0.347] }, // 9
  { name: "eyelidR", parent: "head", p: [-0.05, 0.594, 0.347] }, // 10
  { name: "browL", parent: "head", p: [0.048, 0.634, 0.348] }, // 11
  { name: "browR", parent: "head", p: [-0.048, 0.634, 0.348] }, // 12
  { name: "upperLegFL", parent: "spine2", p: [0.092, 0.395, 0.145] }, // 13
  { name: "lowerLegFL", parent: "upperLegFL", p: [0.098, 0.242, 0.104] }, // 14
  { name: "pawFL", parent: "lowerLegFL", p: [0.092, 0.052, 0.136] }, // 15
  { name: "upperLegFR", parent: "spine2", p: [-0.092, 0.395, 0.145] }, // 16
  { name: "lowerLegFR", parent: "upperLegFR", p: [-0.098, 0.242, 0.104] }, // 17
  { name: "pawFR", parent: "lowerLegFR", p: [-0.092, 0.052, 0.136] }, // 18
  { name: "tail0", parent: "spine0", p: [0, 0.405, -0.292] }, // 19
  { name: "tail1", parent: "tail0", p: [0, 0.468, -0.358] }, // 20
  { name: "tail2", parent: "tail1", p: [0, 0.548, -0.405] }, // 21
  { name: "tail3", parent: "tail2", p: [0, 0.625, -0.428] }, // 22
  { name: "upperLegBL", parent: "spine0", p: [0.096, 0.378, -0.175] }, // 23
  { name: "lowerLegBL", parent: "upperLegBL", p: [0.096, 0.145, -0.226] }, // 24
  { name: "pawBL", parent: "lowerLegBL", p: [0.094, 0.05, -0.2] }, // 25
  { name: "upperLegBR", parent: "spine0", p: [-0.096, 0.378, -0.175] }, // 26
  { name: "lowerLegBR", parent: "upperLegBR", p: [-0.096, 0.145, -0.226] }, // 27
  { name: "pawBR", parent: "lowerLegBR", p: [-0.094, 0.05, -0.2] }, // 28
];

const B = Object.fromEntries(BONE_DEFS.map((b, i) => [b.name, i]));

// ============================================================================
// SDF Primitives & Smooth Boolean Operators
// ============================================================================

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Polynomial smooth-min union (C1 smooth, organic clay blend). */
function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** Smooth subtraction: removes shape b from shape a with soft fillet k. */
function ssub(a, b, k) {
  return -smin(-a, b, k);
}

/** Smooth ellipsoid SDF (IQ approximation — accurate & smooth everywhere). */
function sdEllipsoid(px, py, pz, cx, cy, cz, rx, ry, rz) {
  const x = px - cx;
  const y = py - cy;
  const z = pz - cz;
  const k0x = x / rx;
  const k0y = y / ry;
  const k0z = z / rz;
  const k0 = Math.sqrt(k0x * k0x + k0y * k0y + k0z * k0z);
  if (k0 < 1e-6) return -Math.min(rx, ry, rz);
  const k1x = x / (rx * rx);
  const k1y = y / (ry * ry);
  const k1z = z / (rz * rz);
  const k1 = Math.sqrt(k1x * k1x + k1y * k1y + k1z * k1z);
  return (k0 * (k0 - 1)) / k1;
}

/** Tapered round-cone capsule from A(r1) to B(r2). */
function sdTaperedCapsule(px, py, pz, ax, ay, az, bx, by, bz, r1, r2) {
  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const baDot = bax * bax + bay * bay + baz * baz;
  const h = clamp((pax * bax + pay * bay + paz * baz) / (baDot || 1e-8), 0, 1);
  const dx = pax - bax * h;
  const dy = pay - bay * h;
  const dz = paz - baz * h;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (r1 + (r2 - r1) * h);
}

/** Tapered anisotropic capsule (flattened along local X or Y for cupped ears & oval muzzle). */
function sdOvalCapsule(px, py, pz, ax, ay, az, bx, by, bz, r1, r2, sx, sy, sz) {
  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const baDot = bax * bax + bay * bay + baz * baz;
  const h = clamp((pax * bax + pay * bay + paz * baz) / (baDot || 1e-8), 0, 1);
  const dx = (pax - bax * h) / sx;
  const dy = (pay - bay * h) / sy;
  const dz = (paz - baz * h) / sz;
  const scaleMin = Math.min(sx, sy, sz);
  return (Math.sqrt(dx * dx + dy * dy + dz * dz) - (r1 + (r2 - r1) * h)) * scaleMin;
}

/** Point-to-segment squared distance (for skinning). */
function distPointSegment(px, py, pz, ax, ay, az, bx, by, bz) {
  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const t = clamp((pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz || 1e-8), 0, 1);
  const dx = pax - bax * t;
  const dy = pay - bay * t;
  const dz = paz - baz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// ============================================================================
// Anatomical Puppy Dog SDF Evaluator
// ============================================================================

function evalEarSDF(px, py, pz, side, earStyle) {
  // Mirror to +X side so left & right ears are perfectly symmetric
  const x = px * side;
  const y = py;
  const z = pz;

  if (earStyle === "pointy") {
    // Plush thick-base to soft-rounded-tip upright puppy ear (Shiba / Husky / Shepherd)
    let d = sdOvalCapsule(x, y, z, 0.068, 0.635, 0.258, 0.095, 0.708, 0.274, 0.036, 0.03, 1.0, 1.0, 0.62);
    d = smin(d, sdOvalCapsule(x, y, z, 0.095, 0.708, 0.274, 0.114, 0.772, 0.285, 0.029, 0.016, 1.0, 1.0, 0.58), 0.016);
    // Gentle front inner-ear hollow scoop (cupped ear, stays smoothly below rounded tip!)
    const scoop = sdEllipsoid(x, y, z, 0.092, 0.694, 0.295, 0.018, 0.032, 0.015);
    d = ssub(d, scoop, 0.014);
    return { d, scoop };
  }

  if (earStyle === "semi") {
    // Perky puppy base arching softly forward & outward to a plush rounded folded tip!
    let d = sdOvalCapsule(x, y, z, 0.072, 0.635, 0.258, 0.106, 0.708, 0.278, 0.036, 0.03, 1.0, 1.0, 0.64);
    d = smin(d, sdOvalCapsule(x, y, z, 0.106, 0.708, 0.278, 0.132, 0.716, 0.314, 0.03, 0.026, 0.92, 0.72, 1.0), 0.018);
    d = smin(d, sdOvalCapsule(x, y, z, 0.132, 0.716, 0.314, 0.142, 0.674, 0.344, 0.025, 0.017, 0.92, 0.72, 0.92), 0.016);
    const scoop = sdEllipsoid(x, y, z, 0.102, 0.688, 0.298, 0.018, 0.028, 0.015);
    d = ssub(d, scoop, 0.014);
    return { d, scoop };
  }

  // Floppy: thick velvety Retriever / Beagle / Spaniel ear draping smoothly beside the cheek!
  let d = sdOvalCapsule(x, y, z, 0.082, 0.625, 0.26, 0.122, 0.608, 0.276, 0.034, 0.031, 0.74, 1.0, 1.05);
  d = smin(d, sdOvalCapsule(x, y, z, 0.122, 0.608, 0.276, 0.136, 0.545, 0.292, 0.032, 0.029, 0.6, 1.0, 1.15), 0.018);
  d = smin(d, sdOvalCapsule(x, y, z, 0.136, 0.545, 0.292, 0.132, 0.488, 0.304, 0.028, 0.018, 0.58, 1.0, 1.12), 0.016);
  const scoop = sdEllipsoid(x, y, z, 0.114, 0.548, 0.296, 0.016, 0.048, 0.024);
  return { d, scoop };
}

function evalTailSDF(px, py, pz, tailStyle) {
  if (tailStyle === "curled") {
    // Plush spitz plume curling smoothly up and gently forward over the rump
    let d = sdTaperedCapsule(px, py, pz, 0, 0.398, -0.282, 0, 0.468, -0.348, 0.032, 0.042);
    d = smin(d, sdTaperedCapsule(px, py, pz, 0, 0.468, -0.348, 0, 0.552, -0.354, 0.042, 0.05), 0.022);
    d = smin(d, sdTaperedCapsule(px, py, pz, 0, 0.552, -0.354, 0, 0.592, -0.292, 0.049, 0.044), 0.022);
    d = smin(d, sdTaperedCapsule(px, py, pz, 0, 0.592, -0.292, 0, 0.556, -0.232, 0.042, 0.022), 0.018);
    return d;
  }
  // Happy curved retriever saber plume (thicker & fluffier toward tip, soft rounded end!)
  let d = sdTaperedCapsule(px, py, pz, 0, 0.398, -0.282, 0, 0.465, -0.356, 0.032, 0.042);
  d = smin(d, sdTaperedCapsule(px, py, pz, 0, 0.465, -0.356, 0, 0.548, -0.408, 0.043, 0.048), 0.022);
  d = smin(d, sdTaperedCapsule(px, py, pz, 0, 0.548, -0.408, 0, 0.632, -0.432, 0.046, 0.032), 0.02);
  d = smin(d, sdTaperedCapsule(px, py, pz, 0, 0.632, -0.432, 0, 0.674, -0.434, 0.03, 0.015), 0.014);
  return d;
}

function evalFrontLegSDF(px, py, pz, side) {
  const x = px * side;
  // Muscular upper arm / shoulder sloping down-back to elbow
  let d = sdTaperedCapsule(x, py, pz, 0.088, 0.408, 0.148, 0.098, 0.242, 0.104, 0.06, 0.04);
  // Forearm tapering smoothly forward-down from elbow to slim wrist
  d = smin(d, sdTaperedCapsule(x, py, pz, 0.098, 0.242, 0.104, 0.092, 0.064, 0.132, 0.039, 0.026), 0.022);
  // Rounded plump canine forepaw
  const paw = sdEllipsoid(x, py, pz, 0.092, 0.028, 0.156, 0.036, 0.026, 0.046);
  d = smin(d, paw, 0.018);
  // Subtle sculpted toe-separation grooves on front of paw (3 soft toes!)
  const toeG1 = sdTaperedCapsule(x, py, pz, 0.08, 0.018, 0.172, 0.079, 0.026, 0.205, 0.0055, 0.006);
  const toeG2 = sdTaperedCapsule(x, py, pz, 0.104, 0.018, 0.172, 0.105, 0.026, 0.205, 0.0055, 0.006);
  d = ssub(d, Math.min(toeG1, toeG2), 0.007);
  // Flat ground contact (clips below y = 0.002 while keeping legs above y = 0.002 intact!)
  d = ssub(d, py - 0.002, 0.008);
  const pad = sdEllipsoid(x, py, pz, 0.092, 0.004, 0.156, 0.025, 0.008, 0.032);
  return { d, pad };
}

function evalHindLegSDF(px, py, pz, side) {
  const x = px * side;
  // Smooth muscular thigh curving organically down-forward to stifle (knee) — no lumpiness
  let d = sdTaperedCapsule(x, py, pz, 0.09, 0.38, -0.175, 0.102, 0.246, -0.13, 0.066, 0.046);
  // Lower thigh (gaskin) angling clearly backward to classic canine hock!
  d = smin(d, sdTaperedCapsule(x, py, pz, 0.102, 0.246, -0.13, 0.095, 0.145, -0.224, 0.044, 0.03), 0.03);
  // Slim tapered metatarsus angling gently forward-down to ankle
  d = smin(d, sdTaperedCapsule(x, py, pz, 0.095, 0.145, -0.224, 0.094, 0.056, -0.202, 0.029, 0.024), 0.022);
  // Rounded plump hindpaw
  const paw = sdEllipsoid(x, py, pz, 0.094, 0.027, -0.18, 0.035, 0.025, 0.045);
  d = smin(d, paw, 0.018);
  // Subtle toe-separation grooves
  const toeG1 = sdTaperedCapsule(x, py, pz, 0.082, 0.018, -0.164, 0.081, 0.025, -0.132, 0.0055, 0.006);
  const toeG2 = sdTaperedCapsule(x, py, pz, 0.106, 0.018, -0.164, 0.107, 0.025, -0.132, 0.0055, 0.006);
  d = ssub(d, Math.min(toeG1, toeG2), 0.007);
  d = ssub(d, py - 0.002, 0.008);
  const pad = sdEllipsoid(x, py, pz, 0.094, 0.004, -0.18, 0.024, 0.008, 0.031);
  return { d, pad };
}

/**
 * Evaluates full continuous SDF AND returns component distances for part-aware skinning & coloring.
 */
function evalDogComponents(px, py, pz, earStyle, tailStyle) {
  const ax = Math.abs(px);

  // ---- 1. HEAD (organic puppy dome + plush cheeks + soft stop + 1/3-length muzzle + chin) ----
  // Rounded main cranium (slightly egg-shaped, narrower on top, never boxy!)
  let dHead = sdEllipsoid(px, py, pz, 0, 0.582, 0.278, 0.104, 0.098, 0.108);
  // Soft rounded crown dome
  dHead = smin(dHead, sdEllipsoid(px, py, pz, 0, 0.62, 0.266, 0.084, 0.068, 0.094), 0.042);
  // Warm plush cheek fluff bulges (bilateral symmetry via ax!)
  dHead = smin(dHead, sdEllipsoid(ax, py, pz, 0.076, 0.542, 0.288, 0.056, 0.052, 0.066), 0.045);
  // Soft relaxed forehead brow arch (higher & gentler so neutral expression NEVER frowns!)
  dHead = smin(dHead, sdEllipsoid(ax, py, pz, 0.054, 0.635, 0.336, 0.032, 0.022, 0.032), 0.042);

  // Tapered canine muzzle (~1/3 of head length: stop at z=0.355 -> tip at z=0.452)
  const dMuzzleBridge = sdOvalCapsule(px, py, pz, 0, 0.558, 0.338, 0, 0.554, 0.428, 0.052, 0.035, 1.12, 0.88, 1.0);
  dHead = smin(dHead, dMuzzleBridge, 0.036);
  // Cute soft plump whisker pads flanking the philtrum (smooth grid-safe blend -> zero chin faceting!)
  const dWhisker = sdEllipsoid(ax, py, pz, 0.024, 0.542, 0.416, 0.031, 0.026, 0.035);
  dHead = smin(dHead, dWhisker, 0.028);

  // Smooth rounded lower jaw & chin tucked neatly beneath muzzle (plush thick blend -> zero chin faceting!)
  const dJaw = sdOvalCapsule(px, py, pz, 0, 0.527, 0.335, 0, 0.525, 0.414, 0.045, 0.031, 1.08, 0.88, 1.0);
  dHead = smin(dHead, dJaw, 0.036);

  // Deeper smooth orbital eye sockets so ~13% smaller eyes sit snugly & never bulge!
  const dSocket = sdEllipsoid(ax, py, pz, 0.05, 0.594, 0.351, 0.028, 0.026, 0.029);
  dHead = ssub(dHead, dSocket, 0.016);

  // Analytic distance to the gentle puppy smile arc (rendered via smooth vertex shading — NO sub-voxel mesh cut!)
  const dPhiltrum = sdTaperedCapsule(px, py, pz, 0, 0.553, 0.453, 0, 0.534, 0.445, 0.008, 0.008);
  const dSmileSide = sdTaperedCapsule(ax, py, pz, 0, 0.533, 0.443, 0.038, 0.541, 0.398, 0.009, 0.008);
  const dMouthGroove = Math.min(dPhiltrum, dSmileSide);

  // ---- 2. TORSO + NECK + CHEST FLUFF + WAIST TUCK + HIPS (extra-smooth blends!) ----
  // Graceful neck connecting skull to shoulders
  let dTorso = sdTaperedCapsule(px, py, pz, 0, 0.535, 0.242, 0, 0.392, 0.158, 0.078, 0.104);
  // Warm fluffy chest ruff bulge (smoothly blended into ribcage & neck — zero chest lumps!)
  dTorso = smin(dTorso, sdEllipsoid(px, py, pz, 0, 0.368, 0.205, 0.112, 0.102, 0.095), 0.066);
  // Deep barrel ribcage
  dTorso = smin(dTorso, sdEllipsoid(px, py, pz, 0, 0.382, 0.09, 0.122, 0.115, 0.15), 0.062);
  // Athletic mid-back & subtle canine waist tuck-up
  dTorso = smin(dTorso, sdTaperedCapsule(px, py, pz, 0, 0.396, 0.05, 0, 0.39, -0.145, 0.102, 0.096), 0.06);
  // Soft muscular pelvis / rump
  dTorso = smin(dTorso, sdEllipsoid(px, py, pz, 0, 0.376, -0.188, 0.118, 0.108, 0.122), 0.06);

  // ---- 3. EARS (left & right), TAIL, 4 ANATOMICAL LEGS ----
  const earL = evalEarSDF(px, py, pz, 1, earStyle);
  const earR = evalEarSDF(px, py, pz, -1, earStyle);
  const dTail = evalTailSDF(px, py, pz, tailStyle);
  const legFL = evalFrontLegSDF(px, py, pz, 1);
  const legFR = evalFrontLegSDF(px, py, pz, -1);
  const legBL = evalHindLegSDF(px, py, pz, 1);
  const legBR = evalHindLegSDF(px, py, pz, -1);

  // ---- 4. SEAMLESS ORGANIC UNION ----
  let d = smin(dTorso, dHead, 0.048);
  d = smin(d, earL.d, 0.016);
  d = smin(d, earR.d, 0.016);
  d = smin(d, dTail, 0.036);
  d = smin(d, legFL.d, 0.044);
  d = smin(d, legFR.d, 0.044);
  d = smin(d, legBL.d, 0.052);
  d = smin(d, legBR.d, 0.052);

  return {
    d,
    dHead,
    dJaw,
    dTorso,
    dEarL: earL.d,
    dEarR: earR.d,
    dEarScoopL: earL.scoop,
    dEarScoopR: earR.scoop,
    dTail,
    dLegFL: legFL.d,
    dLegFR: legFR.d,
    dLegBL: legBL.d,
    dLegBR: legBR.d,
    dPad: Math.min(legFL.pad, legFR.pad, legBL.pad, legBR.pad),
    dMouthGroove,
  };
}

function evalDogSDF(px, py, pz, earStyle, tailStyle) {
  return evalDogComponents(px, py, pz, earStyle, tailStyle).d;
}

function evalDogGradient(px, py, pz, earStyle, tailStyle, eps = 0.0022) {
  const dx = evalDogSDF(px + eps, py, pz, earStyle, tailStyle) - evalDogSDF(px - eps, py, pz, earStyle, tailStyle);
  const dy = evalDogSDF(px, py + eps, pz, earStyle, tailStyle) - evalDogSDF(px, py - eps, pz, earStyle, tailStyle);
  const dz = evalDogSDF(px, py, pz + eps, earStyle, tailStyle) - evalDogSDF(px, py, pz - eps, earStyle, tailStyle);
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
  return [dx / len, dy / len, dz / len];
}

// ============================================================================
// Dual Surface Nets Polygonizer + Taubin Smoothing + Analytical Normals
// ============================================================================

const CUBE_EDGES = [
  [0, 1], [2, 3], [4, 5], [6, 7],
  [0, 2], [1, 3], [4, 6], [5, 7],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

const CUBE_CORNERS = [
  [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
  [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
];

function polygonizeSurfaceNets(earStyle, tailStyle, h = 0.0148) {
  const minX = -0.23;
  const maxX = 0.23;
  const minY = -0.015;
  const maxY = 0.81;
  const minZ = -0.49;
  const maxZ = 0.49;

  const nx = Math.ceil((maxX - minX) / h) + 2;
  const ny = Math.ceil((maxY - minY) / h) + 2;
  const nz = Math.ceil((maxZ - minZ) / h) + 2;

  const field = new Float32Array(nx * ny * nz);
  const gIdx = (x, y, z) => x + nx * (y + ny * z);

  for (let z = 0; z < nz; z++) {
    const pz = minZ + z * h;
    for (let y = 0; y < ny; y++) {
      const py = minY + y * h;
      for (let x = 0; x < nx; x++) {
        const px = minX + x * h;
        field[gIdx(x, y, z)] = evalDogSDF(px, py, pz, earStyle, tailStyle);
      }
    }
  }

  // 1. Place one vertex inside each sign-changing voxel cell & Newton-project to exact f(p)=0
  const cellVert = new Int32Array(nx * ny * nz).fill(-1);
  const positions = [];

  for (let z = 0; z < nz - 1; z++) {
    for (let y = 0; y < ny - 1; y++) {
      for (let x = 0; x < nx - 1; x++) {
        let mask = 0;
        const vals = new Float32Array(8);
        for (let c = 0; c < 8; c++) {
          const [cx, cy, cz] = CUBE_CORNERS[c];
          const v = field[gIdx(x + cx, y + cy, z + cz)];
          vals[c] = v;
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;

        let sx = 0;
        let sy = 0;
        let sz = 0;
        let count = 0;
        for (const [a, b] of CUBE_EDGES) {
          const va = vals[a];
          const vb = vals[b];
          if ((va < 0) === (vb < 0)) continue;
          const t = clamp(va / (va - vb), 0, 1);
          const ca = CUBE_CORNERS[a];
          const cb = CUBE_CORNERS[b];
          sx += ca[0] + (cb[0] - ca[0]) * t;
          sy += ca[1] + (cb[1] - ca[1]) * t;
          sz += ca[2] + (cb[2] - ca[2]) * t;
          count++;
        }
        if (count === 0) continue;

        let vx = minX + (x + sx / count) * h;
        let vy = minY + (y + sy / count) * h;
        let vz = minZ + (z + sz / count) * h;

        // 2 Newton steps project vertex right onto exact implicit surface!
        for (let iter = 0; iter < 2; iter++) {
          const fv = evalDogSDF(vx, vy, vz, earStyle, tailStyle);
          const [gx, gy, gz] = evalDogGradient(vx, vy, vz, earStyle, tailStyle, 0.002);
          vx -= fv * gx * 0.75;
          vy -= fv * gy * 0.75;
          vz -= fv * gz * 0.75;
        }

        const vid = positions.length / 3;
        cellVert[gIdx(x, y, z)] = vid;
        positions.push(vx, vy, vz);
      }
    }
  }

  // 2. Emit outward-oriented quads for every interior sign-changing grid edge
  const indices = [];
  const emitQuad = (v0, v1, v2, v3, flip) => {
    if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) return;
    // Choose shorter diagonal for cleaner isotropic triangulation
    const d02 =
      (positions[v0 * 3] - positions[v2 * 3]) ** 2 +
      (positions[v0 * 3 + 1] - positions[v2 * 3 + 1]) ** 2 +
      (positions[v0 * 3 + 2] - positions[v2 * 3 + 2]) ** 2;
    const d13 =
      (positions[v1 * 3] - positions[v3 * 3]) ** 2 +
      (positions[v1 * 3 + 1] - positions[v3 * 3 + 1]) ** 2 +
      (positions[v1 * 3 + 2] - positions[v3 * 3 + 2]) ** 2;
    if (!flip) {
      if (d02 <= d13) indices.push(v0, v1, v2, v0, v2, v3);
      else indices.push(v0, v1, v3, v1, v2, v3);
    } else {
      if (d02 <= d13) indices.push(v0, v2, v1, v0, v3, v2);
      else indices.push(v0, v3, v1, v1, v3, v2);
    }
  };

  for (let z = 1; z < nz - 1; z++) {
    for (let y = 1; y < ny - 1; y++) {
      for (let x = 1; x < nx - 1; x++) {
        const v0 = field[gIdx(x, y, z)];
        // Edge along +X: shared by 4 cells around (x, y-1..y, z-1..z)
        if (x < nx - 1) {
          const vx = field[gIdx(x + 1, y, z)];
          if ((v0 < 0) !== (vx < 0)) {
            const c0 = cellVert[gIdx(x, y - 1, z - 1)];
            const c1 = cellVert[gIdx(x, y, z - 1)];
            const c2 = cellVert[gIdx(x, y, z)];
            const c3 = cellVert[gIdx(x, y - 1, z)];
            emitQuad(c0, c1, c2, c3, v0 >= 0);
          }
        }
        // Edge along +Y: shared by 4 cells around (x-1..x, y, z-1..z)
        if (y < ny - 1) {
          const vy = field[gIdx(x, y + 1, z)];
          if ((v0 < 0) !== (vy < 0)) {
            const c0 = cellVert[gIdx(x - 1, y, z - 1)];
            const c1 = cellVert[gIdx(x - 1, y, z)];
            const c2 = cellVert[gIdx(x, y, z)];
            const c3 = cellVert[gIdx(x, y, z - 1)];
            emitQuad(c0, c1, c2, c3, v0 >= 0);
          }
        }
        // Edge along +Z: shared by 4 cells around (x-1..x, y-1..y, z)
        if (z < nz - 1) {
          const vz = field[gIdx(x, y, z + 1)];
          if ((v0 < 0) !== (vz < 0)) {
            const c0 = cellVert[gIdx(x - 1, y - 1, z)];
            const c1 = cellVert[gIdx(x, y - 1, z)];
            const c2 = cellVert[gIdx(x, y, z)];
            const c3 = cellVert[gIdx(x - 1, y, z)];
            emitQuad(c0, c1, c2, c3, v0 >= 0);
          }
        }
      }
    }
  }

  // 3. Shrink-free Taubin Smoothing (eliminates any voxel ripple while keeping crisp anatomical contours!)
  const vCount = positions.length / 3;
  const pos = new Float32Array(positions);
  const adj = Array.from({ length: vCount }, () => new Set());
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i];
    const b = indices[i + 1];
    const c = indices[i + 2];
    adj[a].add(b);
    adj[a].add(c);
    adj[b].add(a);
    adj[b].add(c);
    adj[c].add(a);
    adj[c].add(b);
  }
  const neighbors = adj.map((s) => [...s]);
  const tmp = new Float32Array(pos.length);

  const smoothStep = (lambda) => {
    for (let i = 0; i < vCount; i++) {
      const nb = neighbors[i];
      if (nb.length === 0) {
        tmp[i * 3] = pos[i * 3];
        tmp[i * 3 + 1] = pos[i * 3 + 1];
        tmp[i * 3 + 2] = pos[i * 3 + 2];
        continue;
      }
      let ax = 0;
      let ay = 0;
      let az = 0;
      for (const j of nb) {
        ax += pos[j * 3];
        ay += pos[j * 3 + 1];
        az += pos[j * 3 + 2];
      }
      const inv = 1 / nb.length;
      tmp[i * 3] = pos[i * 3] + lambda * (ax * inv - pos[i * 3]);
      tmp[i * 3 + 1] = pos[i * 3 + 1] + lambda * (ay * inv - pos[i * 3 + 1]);
      tmp[i * 3 + 2] = pos[i * 3 + 2] + lambda * (az * inv - pos[i * 3 + 2]);
    }
    pos.set(tmp);
  };

  // 8 passes of shrink-free Taubin smoothing eliminates all chin/chest/hind-leg lumps completely!
  for (let pass = 0; pass < 8; pass++) {
    smoothStep(0.44);
    smoothStep(-0.465);
  }
  // Gentle final re-projection onto exact SDF zero-level
  for (let i = 0; i < vCount; i++) {
    const px = pos[i * 3];
    const py = pos[i * 3 + 1];
    const pz = pos[i * 3 + 2];
    const fv = evalDogSDF(px, py, pz, earStyle, tailStyle);
    const [gx, gy, gz] = evalDogGradient(px, py, pz, earStyle, tailStyle, 0.002);
    pos[i * 3] = px - fv * gx * 0.38;
    pos[i * 3 + 1] = Math.max(0, py - fv * gy * 0.38);
    pos[i * 3 + 2] = pz - fv * gz * 0.38;
  }

  // Surface Nets quad emission already enforces exact right-handed outward manifold winding (zero holes!)
  const idxArr = new Uint16Array(indices);

  // 4. Compute smooth area-weighted mesh normals + blend with analytical SDF normals (zero facets!)
  const meshNorm = new Float32Array(vCount * 3);
  for (let i = 0; i < idxArr.length; i += 3) {
    const a = idxArr[i], b = idxArr[i + 1], c = idxArr[i + 2];
    const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const vx = pos[c * 3] - pos[a * 3], vy = pos[c * 3 + 1] - pos[a * 3 + 1], vz = pos[c * 3 + 2] - pos[a * 3 + 2];
    const fnx = uy * vz - uz * vy;
    const fny = uz * vx - ux * vz;
    const fnz = ux * vy - uy * vx;
    for (const k of [a, b, c]) {
      meshNorm[k * 3] += fnx;
      meshNorm[k * 3 + 1] += fny;
      meshNorm[k * 3 + 2] += fnz;
    }
  }

  const normals = new Float32Array(vCount * 3);
  const uvs = new Float32Array(vCount * 2); // u = anatomical region code, v = SDF ambient occlusion
  const joints = new Uint8Array(vCount * 4);
  const weights = new Float32Array(vCount * 4);

  for (let i = 0; i < vCount; i++) {
    const px = pos[i * 3];
    const py = pos[i * 3 + 1];
    const pz = pos[i * 3 + 2];

    // Blend analytical SDF gradient normal (72%) with smooth mesh normal (28%)
    const [gx, gy, gz] = evalDogGradient(px, py, pz, earStyle, tailStyle, 0.0028);
    const ml = Math.sqrt(meshNorm[i * 3] ** 2 + meshNorm[i * 3 + 1] ** 2 + meshNorm[i * 3 + 2] ** 2) || 1;
    const nxv = gx * 0.72 + (meshNorm[i * 3] / ml) * 0.28;
    const nyv = gy * 0.72 + (meshNorm[i * 3 + 1] / ml) * 0.28;
    const nzv = gz * 0.72 + (meshNorm[i * 3 + 2] / ml) * 0.28;
    const nl = Math.sqrt(nxv * nxv + nyv * nyv + nzv * nzv) || 1;
    normals[i * 3] = nxv / nl;
    normals[i * 3 + 1] = nyv / nl;
    normals[i * 3 + 2] = nzv / nl;

    // 3-step SDF Ambient Occlusion along outward normal (soft crevice shading under chin/legs/smile/toes!)
    let occ = 0;
    let sca = 1;
    for (const step of [0.012, 0.028, 0.055]) {
      const ds = evalDogSDF(
        px + normals[i * 3] * step,
        py + normals[i * 3 + 1] * step,
        pz + normals[i * 3 + 2] * step,
        earStyle,
        tailStyle,
      );
      occ += (step - ds) * sca;
      sca *= 0.65;
    }
    const ao = clamp(1 - occ * 4.2, 0.52, 1.0);

    // Part-aware classification & smooth distance-based bone skinning (max 4 influences)
    const comp = evalDogComponents(px, py, pz, earStyle, tailStyle);
    const { regionCode, j4, w4 } = computeSkinAndRegion(px, py, pz, comp);

    uvs[i * 2] = regionCode;
    uvs[i * 2 + 1] = ao;
    for (let k = 0; k < 4; k++) {
      joints[i * 4 + k] = j4[k];
      weights[i * 4 + k] = w4[k];
    }
  }

  // 5. Two Laplacian skin-weight smoothing passes across welded edges so extreme poses
  // (curled sleep, sitting hips, play-bow, deep neck bend) deform smoothly with ZERO pinching/tearing!
  const isEarVert = (i) => {
    const r = uvs[i * 2];
    return (r > 0.15 && r < 0.35) || r > 0.75;
  };
  const isTailVert = (i) => {
    const r = uvs[i * 2];
    return r > 0.35 && r < 0.45;
  };
  for (let pass = 0; pass < 2; pass++) {
    const nextJ = new Uint8Array(joints.length);
    const nextW = new Float32Array(weights.length);
    for (let i = 0; i < vCount; i++) {
      const nb = neighbors[i];
      const selfEar = isEarVert(i);
      const selfTail = isTailVert(i);
      const map = new Map();
      for (let k = 0; k < 4; k++) {
        const w = weights[i * 4 + k];
        if (w > 1e-4) map.set(joints[i * 4 + k], (map.get(joints[i * 4 + k]) ?? 0) + w * 0.56);
      }
      let nbCount = 0;
      for (const j of nb) {
        // Keep ear & tail boundaries clean so floppy ears never grab cheeks and curled tails never grab backs
        if (selfEar !== isEarVert(j) || selfTail !== isTailVert(j)) continue;
        nbCount++;
      }
      if (nbCount > 0) {
        const share = 0.44 / nbCount;
        for (const j of nb) {
          if (selfEar !== isEarVert(j) || selfTail !== isTailVert(j)) continue;
          for (let k = 0; k < 4; k++) {
            const w = weights[j * 4 + k];
            if (w > 1e-4) map.set(joints[j * 4 + k], (map.get(joints[j * 4 + k]) ?? 0) + w * share);
          }
        }
      }
      const sorted = [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const sum = sorted.reduce((acc, [, w]) => acc + w, 0) || 1;
      for (let k = 0; k < sorted.length; k++) {
        nextJ[i * 4 + k] = sorted[k][0];
        nextW[i * 4 + k] = sorted[k][1] / sum;
      }
    }
    joints.set(nextJ);
    weights.set(nextW);
  }

  return { positions: pos, normals, uvs, joints, weights, indices: idxArr };
}

/**
 * Computes anatomical region code (for per-variant runtime fur painting) AND smooth,
 * part-aware distance-based 29-bone skinning (prevents floppy ears grabbing cheeks or curled tail grabbing back!).
 */
function computeSkinAndRegion(px, py, pz, comp) {
  // Determine dominant anatomical branch from component SDF distances
  const branches = [
    { key: "head", d: comp.dHead },
    { key: "torso", d: comp.dTorso },
    { key: "earL", d: comp.dEarL },
    { key: "earR", d: comp.dEarR },
    { key: "tail", d: comp.dTail },
    { key: "legFL", d: comp.dLegFL },
    { key: "legFR", d: comp.dLegFR },
    { key: "legBL", d: comp.dLegBL },
    { key: "legBR", d: comp.dLegBR },
  ];
  branches.sort((a, b) => a.d - b.d);
  const top = branches[0].key;

  // Region codes encoded in TEXCOORD_0.x (0..1):
  // 0.0 = torso, 0.1 = head, 0.2 = earL, 0.3 = earR, 0.4 = tail,
  // 0.5 = leg, 0.6 = paw pad, 0.7 = mouth groove, 0.8 = inner ear hollow
  let regionCode = 0.0;
  if (comp.dMouthGroove < 0.014 && pz > 0.38 && py < 0.558 && py > 0.515) {
    regionCode = 0.7;
  } else if (comp.dPad < 0.008 && py < 0.014) {
    regionCode = 0.6;
  } else if (top === "earL") {
    regionCode = comp.dEarScoopL < 0.012 ? 0.8 : 0.2;
  } else if (top === "earR") {
    regionCode = comp.dEarScoopR < 0.012 ? 0.8 : 0.3;
  } else if (top === "head") {
    regionCode = 0.1;
  } else if (top === "tail") {
    regionCode = 0.4;
  } else if (top.startsWith("leg")) {
    regionCode = 0.5;
  }

  // Smooth distance-based bone weights restricted to anatomically valid chain
  const accum = new Map();
  const addW = (boneIdx, w) => {
    if (w > 1e-4) accum.set(boneIdx, (accum.get(boneIdx) ?? 0) + w);
  };
  const gaussSeg = (bIdx, ax, ay, az, bx, by, bz, sigma) => {
    const d = distPointSegment(px, py, pz, ax, ay, az, bx, by, bz);
    addW(bIdx, Math.exp(-(d * d) / (2 * sigma * sigma)));
  };

  if (top === "earL" || top === "earR") {
    const side = top === "earL" ? 1 : -1;
    const earB = side > 0 ? B.earL : B.earR;
    // Blend cleanly into head at the ear root!
    const rootDist = Math.hypot(px - side * 0.078, py - 0.635, pz - 0.26);
    const earW = clamp((rootDist - 0.018) / 0.045, 0, 1);
    addW(earB, earW);
    addW(B.head, 1 - earW * 0.92);
  } else if (top === "tail") {
    gaussSeg(B.spine0, 0, 0.38, -0.22, 0, 0.405, -0.292, 0.052);
    gaussSeg(B.tail0, 0, 0.405, -0.292, 0, 0.468, -0.358, 0.058);
    gaussSeg(B.tail1, 0, 0.468, -0.358, 0, 0.548, -0.405, 0.064);
    gaussSeg(B.tail2, 0, 0.548, -0.405, 0, 0.625, -0.428, 0.068);
    gaussSeg(B.tail3, 0, 0.605, -0.35, 0, 0.56, -0.23, 0.075);
    gaussSeg(B.tail3, 0, 0.625, -0.428, 0, 0.675, -0.435, 0.07);
  } else if (top === "legFL" || top === "legFR") {
    const s = top === "legFL" ? 1 : -1;
    const uB = s > 0 ? B.upperLegFL : B.upperLegFR;
    const lB = s > 0 ? B.lowerLegFL : B.lowerLegFR;
    const pB = s > 0 ? B.pawFL : B.pawFR;
    gaussSeg(B.spine2, 0, 0.39, 0.145, s * 0.065, 0.395, 0.145, 0.065);
    gaussSeg(uB, s * 0.092, 0.395, 0.145, s * 0.098, 0.242, 0.104, 0.062);
    gaussSeg(lB, s * 0.098, 0.242, 0.104, s * 0.092, 0.058, 0.134, 0.058);
    gaussSeg(pB, s * 0.092, 0.052, 0.136, s * 0.092, 0.02, 0.18, 0.048);
  } else if (top === "legBL" || top === "legBR") {
    const s = top === "legBL" ? 1 : -1;
    const uB = s > 0 ? B.upperLegBL : B.upperLegBR;
    const lB = s > 0 ? B.lowerLegBL : B.lowerLegBR;
    const pB = s > 0 ? B.pawBL : B.pawBR;
    gaussSeg(B.spine0, 0, 0.375, -0.175, s * 0.065, 0.378, -0.175, 0.068);
    gaussSeg(uB, s * 0.096, 0.378, -0.175, s * 0.104, 0.245, -0.128, 0.065);
    gaussSeg(uB, s * 0.104, 0.245, -0.128, s * 0.096, 0.145, -0.226, 0.058);
    gaussSeg(lB, s * 0.096, 0.145, -0.226, s * 0.094, 0.052, -0.2, 0.054);
    gaussSeg(pB, s * 0.094, 0.05, -0.2, s * 0.094, 0.02, -0.16, 0.048);
  } else if (top === "head") {
    gaussSeg(B.head, 0, 0.568, 0.268, 0, 0.565, 0.42, 0.11);
    gaussSeg(B.neck, 0, 0.468, 0.215, 0, 0.53, 0.25, 0.065);
    // Lower jaw skinning for yawning/barking in Stage 2!
    if (comp.dJaw < 0.016 && py < 0.532 && pz > 0.315) {
      const jawFactor = clamp((0.532 - py) / 0.026, 0, 1) * clamp((pz - 0.315) / 0.04, 0, 1);
      addW(B.jaw, jawFactor * 1.4);
    }
    // Subtle organic brow skinning right on the brow ridge (NO floating stickers!)
    for (const s of [1, -1]) {
      const bd = Math.hypot(px - s * 0.048, py - 0.632, pz - 0.354);
      if (bd < 0.036) {
        addW(s > 0 ? B.browL : B.browR, Math.exp(-(bd * bd) / (2 * 0.018 * 0.018)) * 0.9);
      }
    }
  } else {
    // Torso & Neck chain (spine0 -> spine1 -> spine2 -> neck -> head)
    gaussSeg(B.spine0, 0, 0.37, -0.28, 0, 0.375, -0.12, 0.095);
    gaussSeg(B.spine1, 0, 0.38, -0.1, 0, 0.385, 0.06, 0.095);
    gaussSeg(B.spine2, 0, 0.385, 0.06, 0, 0.395, 0.21, 0.095);
    gaussSeg(B.neck, 0, 0.415, 0.195, 0, 0.525, 0.255, 0.072);
    gaussSeg(B.head, 0, 0.545, 0.262, 0, 0.585, 0.295, 0.068);
  }

  // Keep top 4 influences and normalize strictly to 1.0
  const sorted = [...accum.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = sorted.reduce((acc, [, w]) => acc + w, 0) || 1;
  const j4 = [0, 0, 0, 0];
  const w4 = [0, 0, 0, 0];
  sorted.forEach(([bIdx, w], k) => {
    j4[k] = bIdx;
    w4[k] = w / sum;
  });
  return { regionCode, j4, w4 };
}

// ============================================================================
// Pure-Node glTF 2.0 Binary (.glb) Packer (Zero external deps!)
// ============================================================================

function packGLB(namedMeshes) {
  const chunks = [];
  let byteOffset = 0;
  const bufferViews = [];
  const accessors = [];
  const meshes = [];
  const nodes = [];

  const pushTyped = (typedArr, target, componentType, type, computeMinMax = false, normalized = false) => {
    // Pad to 4-byte boundary
    const pad = (4 - (byteOffset % 4)) % 4;
    if (pad > 0) {
      chunks.push(Buffer.alloc(pad));
      byteOffset += pad;
    }
    const raw = Buffer.from(typedArr.buffer, typedArr.byteOffset, typedArr.byteLength);
    const bvIdx = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: raw.byteLength,
      ...(target ? { target } : {}),
    });
    chunks.push(raw);
    byteOffset += raw.byteLength;

    const comps = type === "SCALAR" ? 1 : type === "VEC2" ? 2 : type === "VEC3" ? 3 : 4;
    const count = typedArr.length / comps;
    const acc = {
      bufferView: bvIdx,
      componentType,
      count,
      type,
      ...(normalized ? { normalized: true } : {}),
    };
    if (computeMinMax) {
      const min = Array(comps).fill(Infinity);
      const max = Array(comps).fill(-Infinity);
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < comps; k++) {
          const v = typedArr[i * comps + k];
          if (v < min[k]) min[k] = v;
          if (v > max[k]) max[k] = v;
        }
      }
      acc.min = min;
      acc.max = max;
    }
    const accIdx = accessors.length;
    accessors.push(acc);
    return accIdx;
  };

  for (const m of namedMeshes) {
    const posAcc = pushTyped(m.positions, 34962, 5126, "VEC3", true);
    const normAcc = pushTyped(m.normals, 34962, 5126, "VEC3");
    const uvAcc = pushTyped(m.uvs, 34962, 5126, "VEC2");
    const jntAcc = pushTyped(m.joints, 34962, 5121, "VEC4");
    const wgtAcc = pushTyped(m.weights, 34962, 5126, "VEC4");
    const idxAcc = pushTyped(m.indices, 34963, 5123, "SCALAR");

    const meshIdx = meshes.length;
    meshes.push({
      name: m.name,
      primitives: [
        {
          attributes: {
            POSITION: posAcc,
            NORMAL: normAcc,
            TEXCOORD_0: uvAcc,
            JOINTS_0: jntAcc,
            WEIGHTS_0: wgtAcc,
          },
          indices: idxAcc,
          mode: 4,
        },
      ],
    });
    nodes.push({ name: m.name, mesh: meshIdx });
  }

  // Final pad of BIN chunk to 4 bytes
  const binPad = (4 - (byteOffset % 4)) % 4;
  if (binPad > 0) {
    chunks.push(Buffer.alloc(binPad));
    byteOffset += binPad;
  }
  const binBuf = Buffer.concat(chunks);

  const gltf = {
    asset: { version: "2.0", generator: "atolye-dog-v2-sdf-generator" },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binBuf.byteLength }],
  };

  const jsonStr = JSON.stringify(gltf);
  const jsonPad = (4 - (Buffer.byteLength(jsonStr, "utf8") % 4)) % 4;
  const jsonBuf = Buffer.from(jsonStr + " ".repeat(jsonPad), "utf8");

  const totalLen = 12 + 8 + jsonBuf.byteLength + 8 + binBuf.byteLength;
  const out = Buffer.alloc(totalLen);
  out.writeUInt32LE(0x46546c67, 0); // 'glTF'
  out.writeUInt32LE(2, 4); // version 2
  out.writeUInt32LE(totalLen, 8);

  // JSON chunk
  out.writeUInt32LE(jsonBuf.byteLength, 12);
  out.writeUInt32LE(0x4e4f534a, 16); // 'JSON'
  jsonBuf.copy(out, 20);

  // BIN chunk
  const binHead = 20 + jsonBuf.byteLength;
  out.writeUInt32LE(binBuf.byteLength, binHead);
  out.writeUInt32LE(0x004e4942, binHead + 4); // 'BIN\0'
  binBuf.copy(out, binHead + 8);

  return out;
}

// ============================================================================
// Generate all 6 archetypes & write public/models/dog-v2.glb
// ============================================================================

const EAR_STYLES = ["pointy", "semi", "floppy"];
const TAIL_STYLES = ["curled", "straight"];
const VOXEL_H = 0.0212;

const t0 = Date.now();
const generated = [];

for (const ear of EAR_STYLES) {
  for (const tail of TAIL_STYLES) {
    const name = `dog_${ear}_${tail}`;
    const mesh = polygonizeSurfaceNets(ear, tail, VOXEL_H);
    const verts = mesh.positions.length / 3;
    const tris = mesh.indices.length / 3;
    console.log(`  ${name.padEnd(20)} -> ${verts.toLocaleString("en")} verts, ${tris.toLocaleString("en")} tris`);
    generated.push({ name, ...mesh });
  }
}

const outDir = path.resolve("public", "models");
mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, "dog-v2.glb");
const glb = packGLB(generated);
writeFileSync(outFile, glb);

console.log(
  `dog-v2.glb: ${(glb.byteLength / 1024).toFixed(1)} KB (${generated.length} archetypes) generated in ${Date.now() - t0} ms`,
);
