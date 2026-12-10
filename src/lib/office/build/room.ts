/**
 * Main-team room builder: two-tone walls (wainscoting + pastel upper + cap + wall-floor AO),
 * patterned woven rug, floor label along front edge, desk + laptop (+ dual screen for Engineering),
 * chair, dog bed, plant, wall frames, and role-specific signature prop.
 */
import * as THREE from "three";
import { WALL_HEIGHT, WALL_THICKNESS, type AgentSlot } from "../layout";
import {
  DEPT_PASTELS,
  ROOM_ACCENTS,
  makeFloorLabelTexture,
  makeRugTexture,
  shadeColor,
  type RugPattern,
} from "../palette";
import type { OfficeAgent } from "../types";
import { makeChair, makeDogBed, makeMainDesk, makePlant, makeWallFrame, type BuildKit } from "./furniture";
import { buildRoomProp } from "./props";

export type BuiltRoom = {
  id: string;
  slot: AgentSlot;
  group: THREE.Group;
  screenMat: THREE.MeshStandardMaterial;
  selectOutline: THREE.LineSegments;
  hoverOutline: THREE.LineSegments;
  wallMats: THREE.MeshStandardMaterial[];
  baseY: number;
};

const DEPT_RUG: Record<string, RugPattern> = {
  yonetim: "diamond",
  muhendislik: "stripes",
  buyume: "chevron",
  istihbarat: "dots",
};

/** Short, crisp architectural room names stamped on each main room's front floor edge. */
const FLOOR_NAMES: Record<string, string> = {
  shoot: "Shoot Motoru",
  coach: "Coach",
  quality: "Kalite Kontrol",
  auditor: "Denetçi",
  social: "Sosyal Medya",
  tech: "Yeni Teknoloji",
  sponsor: "Sponsorluk",
  store: "Mağaza",
};

export function buildMainRoom(kit: BuildKit, slot: AgentSlot, agent: OfficeAgent, index: number): BuiltRoom {
  const { pal } = kit;
  const { w, d } = slot.rect;
  const accent = ROOM_ACCENTS[slot.id] ?? DEPT_PASTELS[slot.department] ?? 0xc9b8a4;
  const faded = agent.state === "planned";

  const g = new THREE.Group();
  g.position.set(slot.rect.x, slot.elevation, slot.rect.z);

  // Cream floor slab
  const floorMat = kit.mat(faded ? pal.plannedFloor : pal.roomFloor, { roughness: 0.9 });
  const floor = kit.rbox(w, 0.12, d, floorMat, 0.04, false);
  floor.position.set(w / 2, 0.06, d / 2);
  g.add(floor);

  // Two-tone walls (back wall + left wall): lower cream wainscoting + upper pastel accent + trim cap
  const upperColor = shadeColor(accent, faded ? (kit.isDark ? -0.1 : 0.2) : pal.wallDelta);
  const upperWallMat = kit.trackMaterial(
    new THREE.MeshStandardMaterial({ color: upperColor, roughness: 0.86 }),
  );
  const lowerWallMat = kit.mat(pal.wainscot, { roughness: 0.88 });
  const trimMat = kit.mat(shadeColor(upperColor, kit.isDark ? 0.14 : -0.14), { roughness: 0.72 });

  const wainscotH = 0.72;
  const upperH = WALL_HEIGHT - wainscotH;

  // Back wall
  const backLow = kit.rbox(w, wainscotH, WALL_THICKNESS, lowerWallMat, 0.02);
  backLow.position.set(w / 2, 0.12 + wainscotH / 2, WALL_THICKNESS / 2);
  g.add(backLow);
  const backUp = kit.rbox(w, upperH, WALL_THICKNESS, upperWallMat, 0.03);
  backUp.position.set(w / 2, 0.12 + wainscotH + upperH / 2, WALL_THICKNESS / 2);
  g.add(backUp);
  const backRail = kit.rbox(w, 0.045, WALL_THICKNESS + 0.035, trimMat, 0.015, false);
  backRail.position.set(w / 2, 0.12 + wainscotH, WALL_THICKNESS / 2);
  g.add(backRail);
  const backCap = kit.rbox(w, 0.06, WALL_THICKNESS + 0.045, trimMat, 0.02, false);
  backCap.position.set(w / 2, 0.12 + WALL_HEIGHT + 0.025, WALL_THICKNESS / 2);
  g.add(backCap);

  // Left wall
  const leftLow = kit.rbox(WALL_THICKNESS, wainscotH, d, lowerWallMat, 0.02);
  leftLow.position.set(WALL_THICKNESS / 2, 0.12 + wainscotH / 2, d / 2);
  g.add(leftLow);
  const leftUp = kit.rbox(WALL_THICKNESS, upperH, d, upperWallMat, 0.03);
  leftUp.position.set(WALL_THICKNESS / 2, 0.12 + wainscotH + upperH / 2, d / 2);
  g.add(leftUp);
  const leftRail = kit.rbox(WALL_THICKNESS + 0.035, 0.045, d, trimMat, 0.015, false);
  leftRail.position.set(WALL_THICKNESS / 2, 0.12 + wainscotH, d / 2);
  g.add(leftRail);
  const leftCap = kit.rbox(WALL_THICKNESS + 0.045, 0.06, d, trimMat, 0.02, false);
  leftCap.position.set(WALL_THICKNESS / 2, 0.12 + WALL_HEIGHT + 0.025, d / 2);
  g.add(leftCap);

  // Wall-floor fake AO strips along back & left seams
  const aoBack = kit.aoStrip(w - WALL_THICKNESS, 0.36);
  aoBack.position.set(w / 2 + WALL_THICKNESS / 2, 0.123, WALL_THICKNESS + 0.18);
  g.add(aoBack);

  const aoLeft = kit.aoStrip(d - WALL_THICKNESS, 0.36);
  aoLeft.rotation.z = Math.PI / 2;
  aoLeft.position.set(WALL_THICKNESS + 0.18, 0.123, d / 2 + WALL_THICKNESS / 2);
  g.add(aoLeft);

  // Patterned woven rug
  const rugPattern = DEPT_RUG[slot.department] ?? "diamond";
  const rugTex = kit.trackTexture(makeRugTexture(accent, pal, rugPattern));
  const rugMat = kit.trackMaterial(new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.96 }));
  const rugW = Math.min(2.85, w * 0.56);
  const rug = new THREE.Mesh(kit.planeGeo(rugW, 1.55), rugMat);
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(w * 0.48, 0.126, d * 0.67);
  rug.receiveShadow = true;
  g.add(rug);

  // Room name printed large & bold along front edge of floor (readable at "Hepsi" zoom)
  const floorTitle = FLOOR_NAMES[slot.id] ?? agent.label;
  const labelTex = kit.trackTexture(makeFloorLabelTexture(floorTitle, accent, pal, "center", 122));
  const labelMat = kit.trackMaterial(new THREE.MeshBasicMaterial({ map: labelTex, transparent: true, depthWrite: false }));
  const labelMesh = new THREE.Mesh(kit.planeGeo(Math.min(w - 0.35, 4.35), 0.78), labelMat);
  labelMesh.rotation.x = -Math.PI / 2;
  labelMesh.position.set(w / 2, 0.129, d - 0.38);
  g.add(labelMesh);

  // Desk + chair
  const deskX = slot.desk.x - slot.rect.x;
  const deskZ = slot.desk.z - slot.rect.z;
  const { group: deskGroup, screenMat } = makeMainDesk(kit, {
    width: Math.min(2.0, w * 0.38),
    accent,
    dualMonitor: slot.department === "muhendislik",
  });
  deskGroup.position.set(deskX, 0.12, deskZ);
  g.add(deskGroup);

  const chair = makeChair(kit, accent);
  chair.position.set(slot.chair.x - slot.rect.x, 0.12, slot.chair.z - slot.rect.z);
  g.add(chair);

  // Dog bed
  const bed = makeDogBed(kit, accent, 1.0);
  bed.position.set(slot.bed.x - slot.rect.x, 0.12, slot.bed.z - slot.rect.z);
  g.add(bed);

  // Potted low-poly plant in back-right corner
  const plant = makePlant(kit, index % 2 === 0 ? 1.08 : 0.94, index);
  plant.position.set(w - 0.48, 0.12, 0.56);
  g.add(plant);

  // Wall art frames on back wall (raised for taller walls)
  const frameCount = w >= 5.2 ? 2 : 1;
  for (let i = 0; i < frameCount; i++) {
    const f = makeWallFrame(kit, accent, i === 0 && frameCount === 1);
    f.position.set(w * 0.42 + i * 0.76, 1.56, WALL_THICKNESS + 0.025);
    g.add(f);
  }

  // Role-specific custom 3D prop
  if (slot.prop) {
    g.add(buildRoomProp(kit, slot.prop, w, d, accent));
  }

  // Selection & hover outline rings
  const selGeo = kit.trackGeometry(new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.12, 0.04, d + 0.12)));
  const selMat = kit.trackMaterial(new THREE.LineBasicMaterial({ color: pal.selectColor }));
  const selectOutline = new THREE.LineSegments(selGeo, selMat);
  selectOutline.position.set(w / 2, 0.15, d / 2);
  selectOutline.visible = false;
  g.add(selectOutline);

  const hovGeo = kit.trackGeometry(new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.09, 0.03, d + 0.09)));
  const hovMat = kit.trackMaterial(new THREE.LineBasicMaterial({ color: pal.hoverColor, transparent: true, opacity: 0.7 }));
  const hoverOutline = new THREE.LineSegments(hovGeo, hovMat);
  hoverOutline.position.set(w / 2, 0.145, d / 2);
  hoverOutline.visible = false;
  g.add(hoverOutline);

  g.traverse((o) => {
    o.userData.agentId = slot.id;
  });

  return {
    id: slot.id,
    slot,
    group: g,
    screenMat,
    selectOutline,
    hoverOutline,
    wallMats: [upperWallMat],
    baseY: slot.elevation,
  };
}
