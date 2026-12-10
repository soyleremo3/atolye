/**
 * Stepped tabletop diorama base, recessed plinth, wooden stairs between Main & Side decks,
 * and decorative perimeter corner trees.
 */
import * as THREE from "three";
import { MAIN_ELEVATION, SIDE_ELEVATION, type OfficeLayout } from "../layout";
import { makePlant, type BuildKit } from "./furniture";

export function buildDioramaBase(kit: BuildKit, layout: OfficeLayout): THREE.Group {
  const { pal } = kit;
  const { mainDeck, bounds } = layout;
  const g = new THREE.Group();

  const pad = 1.25;
  const fullW = bounds.w + pad * 2;
  const fullD = bounds.d + pad * 2;
  const midX = (bounds.minX + bounds.maxX) / 2;
  const midZ = (bounds.minZ + bounds.maxZ) / 2;

  // Recessed bottom plinth supporting the whole tabletop model
  const plinth = kit.rbox(fullW + 0.55, 0.42, fullD + 0.55, kit.mat(pal.plinth, { roughness: 0.94 }), 0.22, false);
  plinth.position.set(midX, SIDE_ELEVATION - 0.66, midZ);
  g.add(plinth);

  // Lower deck thick cream slab spanning the full footprint (forms the stepped lower terrace)
  const lowerSlab = kit.rbox(fullW, 0.54, fullD, kit.mat(pal.deckSide, { roughness: 0.9 }), 0.28, false);
  lowerSlab.position.set(midX, SIDE_ELEVATION - 0.26, midZ);
  g.add(lowerSlab);

  // Upper Main Deck raised cream platform (gives the unmistakable architectural 2-level step!)
  const upperD = mainDeck.d + pad + 0.35;
  const upperZ = mainDeck.z - pad + upperD / 2;
  const upperSlab = kit.rbox(fullW - 0.16, 0.42, upperD, kit.mat(pal.deckTop, { roughness: 0.88 }), 0.24, false);
  upperSlab.position.set(midX, MAIN_ELEVATION - 0.21, upperZ);
  g.add(upperSlab);

  // Front architectural step riser accent bar between Main and Side decks
  const curb = kit.rbox(mainDeck.w + 0.4, 0.06, 0.14, kit.mat(pal.woodLight, { roughness: 0.8 }), 0.02, false);
  curb.position.set(0, MAIN_ELEVATION + 0.01, mainDeck.z + mainDeck.d + 0.15);
  g.add(curb);

  // Central wooden staircase stepping down from Main Atrium to Side Hall (x = -0.5, z = 4.25..4.95)
  const stepMat = kit.mat(pal.wood, { roughness: 0.8 });
  const steps = 3;
  for (let i = 0; i < steps; i++) {
    const t = (i + 1) / (steps + 1);
    const y = MAIN_ELEVATION - t * (MAIN_ELEVATION - SIDE_ELEVATION);
    const step = kit.rbox(1.9, 0.09, 0.26, stepMat, 0.02);
    step.position.set(-0.45, y, mainDeck.z + mainDeck.d + 0.16 + i * 0.22);
    g.add(step);
  }

  // Right terrace beside `store` (x = 7.45..9.8, z = -0.42..3.98): warm timber landing + stairs down to Lounge
  const landing = kit.rbox(2.25, 0.08, 4.25, kit.mat(pal.woodLight, { roughness: 0.84 }), 0.04, false);
  landing.position.set(8.62, MAIN_ELEVATION + 0.04, 1.78);
  g.add(landing);

  for (let i = 0; i < steps; i++) {
    const t = (i + 1) / (steps + 1);
    const y = MAIN_ELEVATION - t * (MAIN_ELEVATION - SIDE_ELEVATION);
    const step = kit.rbox(1.5, 0.09, 0.26, stepMat, 0.02);
    step.position.set(8.62, y, mainDeck.z + mainDeck.d + 0.16 + i * 0.22);
    g.add(step);
  }

  // Sculptural corner trees on the back-left & back-right terraces (framing Row 0 Engineering) + right landing
  const treePositions: [number, number, number, number][] = [
    [-8.95, MAIN_ELEVATION, -9.3, 1.28],
    [-8.85, MAIN_ELEVATION, -7.2, 0.92],
    [8.95, MAIN_ELEVATION, -9.3, 1.26],
    [8.85, MAIN_ELEVATION, -7.2, 0.94],
    [8.68, MAIN_ELEVATION + 0.08, 0.72, 1.15],
  ];
  treePositions.forEach(([x, y, z, s], i) => {
    const t = makePlant(kit, s, i);
    t.position.set(x, y, z);
    g.add(t);
  });

  // Subtle decorative bench on right landing
  const bench = kit.rbox(0.56, 0.34, 1.25, kit.mat(pal.wood, { roughness: 0.8 }), 0.03);
  bench.position.set(8.7, MAIN_ELEVATION + 0.25, 2.45);
  g.add(bench);

  return g;
}
