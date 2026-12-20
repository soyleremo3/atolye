/**
 * Main-team room builder (Section A & B):
 * - 3-color discipline: 1 primary wall color (back) + 1 lighter tone (left wall + rug) + shared neutrals
 * - Status lamp at door/wall corner matching agent state color
 * - Abstract per-room canvas screen content (dims when idle, glows when working)
 * - Floor label positioned cleanly on the front-right/center edge, never overlapping the dog bed
 * - Hero prop + helpers + single wall decor, >= 40% free floor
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
import {
  makeChair,
  makeDogBed,
  makeMainDesk,
  makePlant,
  makeStatusLamp,
  type BuildKit,
} from "./furniture";
import { buildRoomProp } from "./props";
import { makeRoomScreenTexture } from "./screens";

export type BuiltRoom = {
  id: string;
  slot: AgentSlot;
  group: THREE.Group;
  screenMat: THREE.MeshStandardMaterial;
  statusBulbMat: THREE.MeshStandardMaterial;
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

const FLOOR_NAMES: Record<string, string> = {
  shoot: "Shoot Motoru",
  coach: "Coach",
  quality: "Kalite Kontrol",
  auditor: "Denetçi",
  social: "Sosyal Medya",
  tech: "Yeni Teknoloji",
  sponsor: "Sponsorluk",
  store: "Mağaza",
  video: "Video Stüdyosu",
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

  // Color discipline (Section A.1): back wall = primary room color; left wall = lighter tone
  const backColor = shadeColor(accent, faded ? (kit.isDark ? -0.1 : 0.2) : pal.wallDelta);
  const sideColor = shadeColor(backColor, kit.isDark ? 0.06 : 0.09, -0.05);
  const backWallMat = kit.trackMaterial(new THREE.MeshStandardMaterial({ color: backColor, roughness: 0.86 }));
  const leftWallMat = kit.trackMaterial(new THREE.MeshStandardMaterial({ color: sideColor, roughness: 0.86 }));
  const lowerWallMat = kit.mat(pal.wainscot, { roughness: 0.88 });
  const trimMat = kit.mat(shadeColor(backColor, kit.isDark ? 0.14 : -0.14), { roughness: 0.72 });

  const wainscotH = 0.72;
  const upperH = WALL_HEIGHT - wainscotH;

  // Back wall
  const backLow = kit.rbox(w, wainscotH, WALL_THICKNESS, lowerWallMat, 0.02);
  backLow.position.set(w / 2, 0.12 + wainscotH / 2, WALL_THICKNESS / 2);
  g.add(backLow);
  const backUp = kit.rbox(w, upperH, WALL_THICKNESS, backWallMat, 0.03);
  backUp.position.set(w / 2, 0.12 + wainscotH + upperH / 2, WALL_THICKNESS / 2);
  g.add(backUp);
  const backRail = kit.rbox(w, 0.045, WALL_THICKNESS + 0.035, trimMat, 0.015, false);
  backRail.position.set(w / 2, 0.12 + wainscotH, WALL_THICKNESS / 2);
  g.add(backRail);
  const backCap = kit.rbox(w, 0.06, WALL_THICKNESS + 0.045, trimMat, 0.02, false);
  backCap.position.set(w / 2, 0.12 + WALL_HEIGHT + 0.025, WALL_THICKNESS / 2);
  g.add(backCap);

  // Left wall (lighter tone)
  const leftLow = kit.rbox(WALL_THICKNESS, wainscotH, d, lowerWallMat, 0.02);
  leftLow.position.set(WALL_THICKNESS / 2, 0.12 + wainscotH / 2, d / 2);
  g.add(leftLow);
  const leftUp = kit.rbox(WALL_THICKNESS, upperH, d, leftWallMat, 0.03);
  leftUp.position.set(WALL_THICKNESS / 2, 0.12 + wainscotH + upperH / 2, d / 2);
  g.add(leftUp);
  const leftRail = kit.rbox(WALL_THICKNESS + 0.035, 0.045, d, trimMat, 0.015, false);
  leftRail.position.set(WALL_THICKNESS / 2, 0.12 + wainscotH, d / 2);
  g.add(leftRail);
  const leftCap = kit.rbox(WALL_THICKNESS + 0.045, 0.06, d, trimMat, 0.02, false);
  leftCap.position.set(WALL_THICKNESS / 2, 0.12 + WALL_HEIGHT + 0.025, d / 2);
  g.add(leftCap);

  // Wall-floor AO strips
  const aoBack = kit.aoStrip(w - WALL_THICKNESS, 0.36);
  aoBack.position.set(w / 2 + WALL_THICKNESS / 2, 0.123, WALL_THICKNESS + 0.18);
  g.add(aoBack);
  const aoLeft = kit.aoStrip(d - WALL_THICKNESS, 0.36);
  aoLeft.rotation.z = Math.PI / 2;
  aoLeft.position.set(WALL_THICKNESS + 0.18, 0.123, d / 2 + WALL_THICKNESS / 2);
  g.add(aoLeft);

  // Patterned rug (positioned cleanly under center/desk zone so >=40% cream floor & front label stay clear)
  const rugPattern = DEPT_RUG[slot.department] ?? "diamond";
  const rugTex = kit.trackTexture(makeRugTexture(accent, pal, rugPattern));
  const rugMat = kit.trackMaterial(new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.96 }));
  const rugW = Math.min(2.65, w * 0.52);
  const rug = new THREE.Mesh(kit.planeGeo(rugW, 1.48), rugMat);
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(w * 0.56, 0.126, d * 0.57);
  rug.receiveShadow = true;
  g.add(rug);

  // Bold floor name label along the open front edge (completely clear of dog bed & props!)
  const floorTitle = FLOOR_NAMES[slot.id] ?? agent.label;
  const labelTex = kit.trackTexture(makeFloorLabelTexture(floorTitle, accent, pal, "right", 118));
  const labelMat = kit.trackMaterial(new THREE.MeshBasicMaterial({ map: labelTex, transparent: true, depthWrite: false }));
  const labelW = Math.min(w - 1.15, 3.85);
  const labelMesh = new THREE.Mesh(kit.planeGeo(labelW, 0.72), labelMat);
  labelMesh.rotation.x = -Math.PI / 2;
  labelMesh.position.set(w - labelW / 2 - 0.22, 0.129, d - 0.36);
  g.add(labelMesh);

  // Status lamp mounted at front end of left wall (door/entry corner, visible at Hepsi zoom!)
  const { group: lampGroup, bulbMat: statusBulbMat } = makeStatusLamp(kit);
  lampGroup.position.set(WALL_THICKNESS + 0.02, 1.56, d - 0.38);
  g.add(lampGroup);

  // Desk + abstract per-room screen content + chair
  const screenTex = kit.trackTexture(makeRoomScreenTexture(slot.prop ?? "shoot"));
  const deskX = slot.desk.x - slot.rect.x;
  const deskZ = slot.desk.z - slot.rect.z;
  const { group: deskGroup, screenMat } = makeMainDesk(kit, {
    width: Math.min(1.92, w * 0.37),
    accent,
    screenTex,
    dualMonitor: slot.id === "shoot" || slot.department === "muhendislik",
  });
  deskGroup.position.set(deskX, 0.12, deskZ);
  g.add(deskGroup);

  const chair = makeChair(kit, accent);
  chair.position.set(slot.chair.x - slot.rect.x, 0.12, slot.chair.z - slot.rect.z);
  g.add(chair);

  // Dog bed (tucked neatly at front-left, sized for scaled Dog v2, clear of floor label!)
  const bed = makeDogBed(kit, accent, 1.12);
  bed.position.set(slot.bed.x - slot.rect.x, 0.12, slot.bed.z - slot.rect.z);
  g.add(bed);

  // Compact potted plant in back-right corner
  const plant = makePlant(kit, 0.88, index);
  plant.position.set(w - 0.44, 0.12, 0.52);
  g.add(plant);

  // Section B room hero prop + helpers + single wall decor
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
    statusBulbMat,
    selectOutline,
    hoverOutline,
    wallMats: [backWallMat, leftWallMat],
    baseY: slot.elevation,
  };
}
