/**
 * Wall-less Manager Atrium (Section B):
 * - Coral + cream palette, wide island executive desk (2.7w) + grand live status monolith
 * - Helpers: freestanding Kanban board stand, 2 sleek guest chairs facing desk,
 *   `bridge` server rack (not an agent), `info` bookshelf (not an agent)
 * - Architectural clock mounted on monolith side + status lamp column
 */
import * as THREE from "three";
import type { AgentSlot } from "../layout";
import { ROOM_ACCENTS, drawAtriumScreen, makeFloorLabelTexture, makeRugTexture, shadeColor } from "../palette";
import type { OfficeAgent } from "../types";
import { makeChair, makeDogBed, makeMainDesk, makePlant, makeStatusLamp, type BuildKit } from "./furniture";
import { buildAtriumClock, buildBridgeRack, buildInfoBookshelf } from "./props";
import { makeRoomScreenTexture } from "./screens";

export type BuiltAtrium = {
  id: string;
  slot: AgentSlot;
  group: THREE.Group;
  screenMat: THREE.MeshStandardMaterial;
  statusBulbMat: THREE.MeshStandardMaterial;
  selectOutline: THREE.LineSegments;
  hoverOutline: THREE.LineSegments;
  bridgeLeds: THREE.MeshStandardMaterial[];
  updateStatusBoard: (working: number, pending: number, mainCount: number, sideCount: number) => void;
  setApprovals: (count: number) => void;
  baseY: number;
};

export function buildAtrium(
  kit: BuildKit,
  slot: AgentSlot,
  _agent: OfficeAgent,
  bridgeSlot?: AgentSlot,
  infoSlot?: AgentSlot,
): BuiltAtrium {
  const { pal } = kit;
  const { w, d } = slot.rect;
  const accent = ROOM_ACCENTS.manager;

  const g = new THREE.Group();
  g.position.set(slot.rect.x, slot.elevation, slot.rect.z);

  // Open wall-less floor slab
  const floor = kit.rbox(w, 0.14, d, kit.mat(pal.atriumFloor, { roughness: 0.86 }), 0.05, false);
  floor.position.set(w / 2, 0.07, d / 2);
  g.add(floor);

  // Coral perimeter architectural border inlay
  const trimMat = kit.mat(shadeColor(accent, kit.isDark ? -0.1 : 0.04), { roughness: 0.65 });
  const borderN = kit.rbox(w - 0.36, 0.015, 0.06, trimMat, 0.005, false);
  borderN.position.set(w / 2, 0.145, 0.18);
  g.add(borderN);
  const borderS = kit.rbox(w - 0.36, 0.015, 0.06, trimMat, 0.005, false);
  borderS.position.set(w / 2, 0.145, d - 0.18);
  g.add(borderS);

  // Grand coral-cream diamond rug
  const rugTex = kit.trackTexture(makeRugTexture(accent, pal, "diamond"));
  const rugMat = kit.trackMaterial(new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.95 }));
  const rug = new THREE.Mesh(kit.planeGeo(5.4, 2.55), rugMat);
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(w / 2, 0.146, d * 0.56);
  rug.receiveShadow = true;
  g.add(rug);

  // Floor label along open front edge (clear of dog bed & guest chairs)
  const labelTex = kit.trackTexture(makeFloorLabelTexture("Yönetici Atriyumu", accent, pal, "center", 122));
  const labelMat = kit.trackMaterial(new THREE.MeshBasicMaterial({ map: labelTex, transparent: true, depthWrite: false }));
  const label = new THREE.Mesh(kit.planeGeo(5.4, 0.72), labelMat);
  label.rotation.x = -Math.PI / 2;
  label.position.set(w / 2, 0.149, d - 0.36);
  g.add(label);

  // Hero A: Grand freestanding architectural status monolith screen behind executive desk
  const screenCanvas = document.createElement("canvas");
  screenCanvas.width = 512;
  screenCanvas.height = 272;
  drawAtriumScreen(screenCanvas, 0, 0, 9, 15, pal);
  const boardTex = kit.trackTexture(new THREE.CanvasTexture(screenCanvas));
  boardTex.colorSpace = THREE.SRGBColorSpace;
  boardTex.anisotropy = 4;

  const monolith = new THREE.Group();
  monolith.position.set(w / 2, 0.14, 0.58);
  const plinth = kit.rbox(2.85, 0.2, 0.34, kit.mat(pal.woodDark, { roughness: 0.78 }), 0.03);
  plinth.position.y = 0.1;
  monolith.add(plinth);
  const frame = kit.rbox(2.76, 1.54, 0.11, kit.mat(pal.charcoal, { roughness: 0.55 }), 0.035);
  frame.position.y = 0.96;
  monolith.add(frame);
  const boardMat = kit.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: boardTex,
      emissiveMap: boardTex,
      emissive: 0xffffff,
      emissiveIntensity: kit.isDark ? 0.58 : 0.2,
      roughness: 0.35,
    }),
  );
  const display = new THREE.Mesh(kit.planeGeo(2.56, 1.36), boardMat);
  display.position.set(0, 0.96, 0.06);
  monolith.add(display);

  // Architectural wall clock mounted neatly on the right side of the monolith
  const clock = buildAtriumClock(kit);
  clock.position.set(1.68, 1.32, 0.02);
  monolith.add(clock);

  // Atrium status lamp mounted on the left edge of the monolith
  const { group: lampGroup, bulbMat: statusBulbMat } = makeStatusLamp(kit);
  lampGroup.position.set(-1.46, 1.46, 0.02);
  lampGroup.rotation.y = Math.PI;
  monolith.add(lampGroup);
  g.add(monolith);

  // Hero B: Wide island executive desk (2.7w) + abstract workflow screen
  const screenTex = kit.trackTexture(makeRoomScreenTexture("manager"));
  const deskX = slot.desk.x - slot.rect.x;
  const deskZ = slot.desk.z - slot.rect.z;
  const { group: deskGroup, screenMat } = makeMainDesk(kit, {
    width: 2.72,
    accent,
    screenTex,
    executive: true,
  });
  deskGroup.position.set(deskX, 0.14, deskZ);
  g.add(deskGroup);

  const chair = makeChair(kit, accent);
  chair.position.set(slot.chair.x - slot.rect.x, 0.14, slot.chair.z - slot.rect.z);
  g.add(chair);

  // Helper 1: 2 sleek guest chairs facing the island desk from the front-right side
  for (const gx of [-0.52, 0.52]) {
    const gc = makeChair(kit, shadeColor(accent, 0.12, -0.1), true);
    gc.position.set(deskX + gx, 0.14, deskZ - 0.88);
    gc.rotation.y = Math.PI;
    g.add(gc);
  }

  // Helper 2: Freestanding Kanban board stand on the right side of the Atrium
  const kanban = new THREE.Group();
  kanban.position.set(w - 2.25, 0.14, 2.35);
  kanban.rotation.y = -0.58;
  for (const sx of [-0.46, 0.46]) {
    const leg = kit.cyl(0.024, 0.024, 1.36, kit.mat(pal.woodDark), 8);
    leg.position.set(sx, 0.68, 0);
    kanban.add(leg);
  }
  const kPanel = kit.rbox(1.16, 0.78, 0.055, kit.mat(pal.offWhite, { roughness: 0.7 }), 0.02);
  kPanel.position.y = 1.06;
  kanban.add(kPanel);
  const kBorder = kit.rbox(1.2, 0.82, 0.035, kit.mat(pal.woodDark, { roughness: 0.78 }), 0.02, false);
  kBorder.position.set(0, 1.06, -0.015);
  kanban.add(kBorder);
  // 3 Kanban columns with sticky cards in coral / light-coral / neutral
  const kCols = [accent, shadeColor(accent, 0.16), pal.woodLight];
  kCols.forEach((col, ci) => {
    for (let r = 0; r < 2; r++) {
      const card = kit.rbox(0.26, 0.18, 0.02, kit.mat(col, { roughness: 0.8 }), 0.008, false);
      card.position.set(-0.34 + ci * 0.34, 1.2 - r * 0.24, 0.032);
      kanban.add(card);
    }
  });
  g.add(kanban);

  // Manager's dog bed (left side of atrium, sized for scaled Dog v2, clear of floor label)
  const bed = makeDogBed(kit, accent, 1.22);
  bed.position.set(slot.bed.x - slot.rect.x, 0.14, slot.bed.z - slot.rect.z);
  g.add(bed);

  // Two sculptural indoor trees framing the open atrium corners
  const plantL = makePlant(kit, 1.08, 0);
  plantL.position.set(0.75, 0.14, d - 0.75);
  g.add(plantL);
  const plantR = makePlant(kit, 1.08, 1);
  plantR.position.set(w - 0.75, 0.14, d - 0.75);
  g.add(plantR);

  // Selection / hover outlines
  const selGeo = kit.trackGeometry(new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.12, 0.04, d + 0.12)));
  const selMat = kit.trackMaterial(new THREE.LineBasicMaterial({ color: pal.selectColor }));
  const selectOutline = new THREE.LineSegments(selGeo, selMat);
  selectOutline.position.set(w / 2, 0.17, d / 2);
  selectOutline.visible = false;
  g.add(selectOutline);

  const hovGeo = kit.trackGeometry(new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.09, 0.03, d + 0.09)));
  const hovMat = kit.trackMaterial(new THREE.LineBasicMaterial({ color: pal.hoverColor, transparent: true, opacity: 0.7 }));
  const hoverOutline = new THREE.LineSegments(hovGeo, hovMat);
  hoverOutline.position.set(w / 2, 0.165, d / 2);
  hoverOutline.visible = false;
  g.add(hoverOutline);

  g.traverse((o) => {
    o.userData.agentId = slot.id;
  });

  // Non-agent corner furniture: `bridge` server rack (back-left)
  const { group: bridgeGroup, leds: bridgeLeds } = buildBridgeRack(kit);
  if (bridgeSlot) {
    bridgeGroup.position.set(bridgeSlot.center.x - slot.rect.x, 0.14, bridgeSlot.center.z - slot.rect.z);
    bridgeGroup.traverse((o) => {
      o.userData.agentId = bridgeSlot.id;
    });
  } else {
    bridgeGroup.position.set(0.84, 0.14, 0.82);
  }
  g.add(bridgeGroup);

  // Non-agent corner furniture: `info` bookshelf (back-right)
  const infoGroup = buildInfoBookshelf(kit);
  if (infoSlot) {
    infoGroup.position.set(infoSlot.center.x - slot.rect.x, 0.14, infoSlot.center.z - slot.rect.z);
    infoGroup.traverse((o) => {
      o.userData.agentId = infoSlot.id;
    });
  } else {
    infoGroup.position.set(w - 0.88, 0.14, 0.82);
  }
  g.add(infoGroup);

  // Dynamic approvals tray on executive desk
  const trayAnchor = new THREE.Group();
  trayAnchor.position.set(deskX - 0.96, 0.94, deskZ - 0.1);
  g.add(trayAnchor);

  const setApprovals = (count: number) => {
    while (trayAnchor.children.length) trayAnchor.remove(trayAnchor.children[0]);
    if (count <= 0) return;
    const tray = kit.rbox(
      0.44,
      0.075,
      0.32,
      kit.mat(0xf59e0b, { emissive: 0x8a5204, emissiveIntensity: kit.isDark ? 0.55 : 0.12 }),
      0.018,
    );
    trayAnchor.add(tray);
    for (let i = 0; i < Math.min(count, 4); i++) {
      const sheet = kit.rbox(0.36, 0.018, 0.26, kit.mat(pal.offWhite, { roughness: 0.9 }), 0.004, false);
      sheet.position.y = 0.055 + i * 0.024;
      trayAnchor.add(sheet);
    }
    trayAnchor.traverse((o) => {
      o.userData.approvals = true;
      delete o.userData.agentId;
    });
  };

  const updateStatusBoard = (working: number, pending: number, mainCount: number, sideCount: number) => {
    drawAtriumScreen(screenCanvas, working, pending, mainCount, sideCount, pal);
    boardTex.needsUpdate = true;
  };

  return {
    id: slot.id,
    slot,
    group: g,
    screenMat,
    statusBulbMat,
    selectOutline,
    hoverOutline,
    bridgeLeds,
    updateStatusBoard,
    setApprovals,
    baseY: slot.elevation,
  };
}
