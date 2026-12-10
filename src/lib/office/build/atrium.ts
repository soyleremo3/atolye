/**
 * Wall-less Manager Atrium at the heart of the diorama.
 * Includes executive desk, live status monolith screen (working count + pending approvals),
 * clickable approval tray, `bridge` server rack (not an agent), `info` bookshelf (not an agent),
 * manager dog bed, atrium rug, and architectural planter trees.
 */
import * as THREE from "three";
import type { AgentSlot } from "../layout";
import { ROOM_ACCENTS, drawAtriumScreen, makeFloorLabelTexture, makeRugTexture, shadeColor } from "../palette";
import type { OfficeAgent } from "../types";
import { makeChair, makeDogBed, makeMainDesk, makePlant, type BuildKit } from "./furniture";
import { buildBridgeRack, buildInfoBookshelf } from "./props";

export type BuiltAtrium = {
  id: string;
  slot: AgentSlot;
  group: THREE.Group;
  screenMat: THREE.MeshStandardMaterial;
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

  // Open wall-less floor slab with warm inlaid timber border
  const floor = kit.rbox(w, 0.14, d, kit.mat(pal.atriumFloor, { roughness: 0.86 }), 0.05, false);
  floor.position.set(w / 2, 0.07, d / 2);
  g.add(floor);

  // Subtle brass architectural perimeter inlay (marks open atrium boundary without walls)
  const trimMat = kit.mat(shadeColor(accent, kit.isDark ? -0.1 : 0.05), { roughness: 0.65 });
  const borderN = kit.rbox(w - 0.36, 0.015, 0.06, trimMat, 0.005, false);
  borderN.position.set(w / 2, 0.145, 0.18);
  g.add(borderN);
  const borderS = kit.rbox(w - 0.36, 0.015, 0.06, trimMat, 0.005, false);
  borderS.position.set(w / 2, 0.145, d - 0.18);
  g.add(borderS);

  // Grand central woven rug
  const rugTex = kit.trackTexture(makeRugTexture(accent, pal, "diamond"));
  const rugMat = kit.trackMaterial(new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.95 }));
  const rug = new THREE.Mesh(kit.planeGeo(5.2, 2.55), rugMat);
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(w / 2, 0.146, d * 0.56);
  rug.receiveShadow = true;
  g.add(rug);

  // Floor label along front edge (large & bold)
  const labelTex = kit.trackTexture(makeFloorLabelTexture("Yönetici Atriyumu", accent, pal, "center", 122));
  const labelMat = kit.trackMaterial(new THREE.MeshBasicMaterial({ map: labelTex, transparent: true, depthWrite: false }));
  const label = new THREE.Mesh(kit.planeGeo(5.6, 0.78), labelMat);
  label.rotation.x = -Math.PI / 2;
  label.position.set(w / 2, 0.149, d - 0.38);
  g.add(label);

  // Freestanding architectural status monolith screen behind executive desk
  const screenCanvas = document.createElement("canvas");
  screenCanvas.width = 512;
  screenCanvas.height = 272;
  drawAtriumScreen(screenCanvas, 0, 0, 9, 15, pal);
  const boardTex = kit.trackTexture(new THREE.CanvasTexture(screenCanvas));
  boardTex.colorSpace = THREE.SRGBColorSpace;
  boardTex.anisotropy = 4;

  const monolith = new THREE.Group();
  monolith.position.set(w / 2, 0.14, 0.62);
  const plinth = kit.rbox(2.55, 0.18, 0.32, kit.mat(pal.woodDark, { roughness: 0.78 }), 0.03);
  plinth.position.y = 0.09;
  monolith.add(plinth);
  const frame = kit.rbox(2.48, 1.38, 0.1, kit.mat(pal.charcoal, { roughness: 0.55 }), 0.03);
  frame.position.y = 0.87;
  monolith.add(frame);
  const boardMat = kit.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: boardTex,
      emissiveMap: boardTex,
      emissive: 0xffffff,
      emissiveIntensity: kit.isDark ? 0.55 : 0.18,
      roughness: 0.35,
    }),
  );
  const display = new THREE.Mesh(kit.planeGeo(2.3, 1.22), boardMat);
  display.position.set(0, 0.87, 0.054);
  monolith.add(display);
  g.add(monolith);

  // Executive desk & chair
  const deskX = slot.desk.x - slot.rect.x;
  const deskZ = slot.desk.z - slot.rect.z;
  const { group: deskGroup, screenMat } = makeMainDesk(kit, {
    width: 2.35,
    accent,
    executive: true,
  });
  deskGroup.position.set(deskX, 0.14, deskZ);
  g.add(deskGroup);

  const chair = makeChair(kit, accent);
  chair.position.set(slot.chair.x - slot.rect.x, 0.14, slot.chair.z - slot.rect.z);
  g.add(chair);

  // Manager's plush dog bed
  const bed = makeDogBed(kit, accent, 1.12);
  bed.position.set(slot.bed.x - slot.rect.x, 0.14, slot.bed.z - slot.rect.z);
  g.add(bed);

  // Two sculptural indoor olive/ficus trees framing the open atrium
  const plantL = makePlant(kit, 1.16, 0);
  plantL.position.set(0.75, 0.14, d - 0.78);
  g.add(plantL);
  const plantR = makePlant(kit, 1.16, 1);
  plantR.position.set(w - 0.75, 0.14, d - 0.78);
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

  // Mark base atrium meshes with manager agentId
  g.traverse((o) => {
    o.userData.agentId = slot.id;
  });

  // Non-agent corner furniture: `bridge` server rack (back-left corner)
  const { group: bridgeGroup, leds: bridgeLeds } = buildBridgeRack(kit);
  if (bridgeSlot) {
    bridgeGroup.position.set(
      bridgeSlot.center.x - slot.rect.x,
      0.14,
      bridgeSlot.center.z - slot.rect.z,
    );
    bridgeGroup.traverse((o) => {
      o.userData.agentId = bridgeSlot.id;
    });
  } else {
    bridgeGroup.position.set(0.84, 0.14, 0.82);
  }
  g.add(bridgeGroup);

  // Non-agent corner furniture: `info` bookshelf (back-right corner)
  const infoGroup = buildInfoBookshelf(kit);
  if (infoSlot) {
    infoGroup.position.set(
      infoSlot.center.x - slot.rect.x,
      0.14,
      infoSlot.center.z - slot.rect.z,
    );
    infoGroup.traverse((o) => {
      o.userData.agentId = infoSlot.id;
    });
  } else {
    infoGroup.position.set(w - 0.88, 0.14, 0.82);
  }
  g.add(infoGroup);

  // Dynamic approvals tray on executive desk
  const trayAnchor = new THREE.Group();
  trayAnchor.position.set(deskX - 0.8, 0.94, deskZ - 0.12);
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
    selectOutline,
    hoverOutline,
    bridgeLeds,
    updateStatusBoard,
    setApprovals,
    baseY: slot.elevation,
  };
}
