/**
 * Stepped tabletop diorama base, soft rim border (cleanly separates dark studio diorama from backdrop),
 * visible lighter walkway paths between rooms, wooden stairs, and perimeter corner trees.
 */
import * as THREE from "three";
import { MAIN_ELEVATION, SIDE_ELEVATION, type OfficeLayout } from "../layout";
import { makePlant, type BuildKit } from "./furniture";

export function buildDioramaBase(kit: BuildKit, layout: OfficeLayout): THREE.Group {
  const { pal } = kit;
  const { mainDeck, bounds, walkways } = layout;
  const g = new THREE.Group();

  const pad = 1.15;
  const fullW = bounds.w + pad * 2;
  const fullD = bounds.d + pad * 2;
  const midX = (bounds.minX + bounds.maxX) / 2;
  const midZ = (bounds.minZ + bounds.maxZ) / 2;

  // Recessed bottom plinth supporting the tabletop model
  const plinth = kit.rbox(fullW + 0.5, 0.4, fullD + 0.5, kit.mat(pal.plinth, { roughness: 0.94 }), 0.2, false);
  plinth.position.set(midX, SIDE_ELEVATION - 0.64, midZ);
  g.add(plinth);

  // Subtle rim edge frame wrapping the outer diorama base (gives crisp separation on dark background)
  const rimMat = kit.mat(pal.baseRim, {
    roughness: 0.55,
    metalness: kit.isDark ? 0.18 : 0.04,
    emissive: pal.baseRimEmissive,
    emissiveIntensity: pal.baseRimIntensity,
  });
  const baseRim = kit.rbox(fullW + 0.14, 0.08, fullD + 0.14, rimMat, 0.08, false);
  baseRim.position.set(midX, SIDE_ELEVATION - 0.02, midZ);
  g.add(baseRim);

  // Lower deck thick slab spanning the full footprint
  const lowerSlab = kit.rbox(fullW, 0.52, fullD, kit.mat(pal.deckSide, { roughness: 0.9 }), 0.26, false);
  lowerSlab.position.set(midX, SIDE_ELEVATION - 0.26, midZ);
  g.add(lowerSlab);

  // Upper Main Deck raised platform + crisp rim strip along its top bevel
  const upperD = mainDeck.d + pad + 0.35;
  const upperZ = mainDeck.z - pad + upperD / 2;
  const upperSlab = kit.rbox(fullW - 0.16, 0.42, upperD, kit.mat(pal.deckTop, { roughness: 0.88 }), 0.22, false);
  upperSlab.position.set(midX, MAIN_ELEVATION - 0.21, upperZ);
  g.add(upperSlab);

  if (kit.isDark) {
    const upperRim = kit.rbox(fullW - 0.06, 0.055, upperD + 0.08, rimMat, 0.06, false);
    upperRim.position.set(midX, MAIN_ELEVATION - 0.03, upperZ);
    g.add(upperRim);
  }

  // Visible lighter walkway paths between main rooms
  const walkMat = kit.mat(pal.walkway, { roughness: 0.86 });
  for (const w of walkways) {
    const strip = kit.rbox(w.w, 0.04, w.d, walkMat, 0.02, false);
    strip.position.set(w.x + w.w / 2, MAIN_ELEVATION + 0.02, w.z + w.d / 2);
    g.add(strip);
  }

  // Front architectural step curb between Main and Side decks
  const curb = kit.rbox(mainDeck.w + 0.4, 0.065, 0.16, kit.mat(pal.woodLight, { roughness: 0.78 }), 0.02, false);
  curb.position.set(0, MAIN_ELEVATION + 0.015, mainDeck.z + mainDeck.d + 0.14);
  g.add(curb);

  // Central wooden staircase stepping down from Main Atrium to Side Hall
  const stepMat = kit.mat(pal.wood, { roughness: 0.8 });
  const steps = 3;
  for (let i = 0; i < steps; i++) {
    const t = (i + 1) / (steps + 1);
    const y = MAIN_ELEVATION - t * (MAIN_ELEVATION - SIDE_ELEVATION);
    const step = kit.rbox(2.1, 0.09, 0.26, stepMat, 0.02);
    step.position.set(-0.3, y, mainDeck.z + mainDeck.d + 0.18 + i * 0.23);
    g.add(step);
  }

  // Right terrace beside `store`: warm timber landing + stairs down to cozy lounge
  const landing = kit.rbox(2.45, 0.08, 4.35, kit.mat(pal.woodLight, { roughness: 0.84 }), 0.04, false);
  landing.position.set(9.52, MAIN_ELEVATION + 0.04, 1.69);
  g.add(landing);

  for (let i = 0; i < steps; i++) {
    const t = (i + 1) / (steps + 1);
    const y = MAIN_ELEVATION - t * (MAIN_ELEVATION - SIDE_ELEVATION);
    const step = kit.rbox(1.6, 0.09, 0.26, stepMat, 0.02);
    step.position.set(9.52, y, mainDeck.z + mainDeck.d + 0.18 + i * 0.23);
    g.add(step);
  }

  // Sculptural corner trees framing Row 0 Engineering + right landing
  const treePositions: [number, number, number, number][] = [
    [-9.85, MAIN_ELEVATION, -10.2, 1.32],
    [-9.75, MAIN_ELEVATION, -8.1, 0.96],
    [9.85, MAIN_ELEVATION, -10.2, 1.30],
    [9.75, MAIN_ELEVATION, -8.1, 0.96],
    [9.55, MAIN_ELEVATION + 0.08, 0.55, 1.18],
  ];
  treePositions.forEach(([x, y, z, s], i) => {
    const t = makePlant(kit, s, i);
    t.position.set(x, y, z);
    g.add(t);
  });

  // Decorative wooden bench on right landing
  const bench = kit.rbox(0.58, 0.34, 1.28, kit.mat(pal.wood, { roughness: 0.8 }), 0.03);
  bench.position.set(9.56, MAIN_ELEVATION + 0.25, 2.38);
  g.add(bench);

  return g;
}
