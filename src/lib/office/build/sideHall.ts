/**
 * Side Team Hall (stepped-down front wing):
 * - 13+ shared open-office desks in 2 rows rendered via InstancedMesh for minimal draw calls
 * - Low frosted-glass desk dividers between neighbors
 * - Planned desk (`feedback`) rendered softly faded with a "YAKINDA" plaque
 * - Right lounge corner ("Dinlenme Minderleri") with woven rug, pastel floor cushions, and plants
 */
import * as THREE from "three";
import { SIDE_ELEVATION, type AgentSlot, type OfficeLayout } from "../layout";
import {
  DEPT_PASTELS,
  LOUNGE_CUSHION_COLORS,
  makeFloorLabelTexture,
  makeRugTexture,
  shadeColor,
} from "../palette";
import type { OfficeAgent } from "../types";
import { makePlant, type BuildKit } from "./furniture";

export type BuiltSideDesk = {
  id: string;
  slot: AgentSlot;
  selectOutline: THREE.LineSegments;
  hoverOutline: THREE.LineSegments;
};

export type BuiltSideHall = {
  group: THREE.Group;
  desks: Map<string, BuiltSideDesk>;
};

export function buildSideHall(
  kit: BuildKit,
  layout: OfficeLayout,
  agentMap: Map<string, OfficeAgent>,
): BuiltSideHall {
  const { pal } = kit;
  const { sideDeck } = layout;
  const g = new THREE.Group();
  const desks = new Map<string, BuiltSideDesk>();

  const sideSlots = layout.slots.filter((s) => s.kind === "side-desk");
  const n = sideSlots.length;
  const floorY = SIDE_ELEVATION + 0.08;

  // Hall floor slab
  const slab = kit.rbox(sideDeck.w, 0.14, sideDeck.d, kit.mat(pal.sideFloor, { roughness: 0.9 }), 0.04, false);
  slab.position.set(sideDeck.x + sideDeck.w / 2, SIDE_ELEVATION + 0.01, sideDeck.z + sideDeck.d / 2);
  g.add(slab);

  // Low back frosted-glass balustrade separating Main Deck from Side Hall
  const railGlassMat = kit.mat(pal.glass, { opacity: kit.isDark ? 0.28 : 0.44, roughness: 0.22 });
  const railFrameMat = kit.mat(pal.woodDark, { roughness: 0.72 });
  for (const [rx, rw] of [
    [-5.3, 8.6],
    [4.4, 8.8],
  ] as const) {
    const pane = kit.rbox(rw, 0.48, 0.05, railGlassMat, 0.01, false);
    pane.position.set(rx, floorY + 0.26, sideDeck.z + 0.12);
    g.add(pane);
    const cap = kit.rbox(rw + 0.06, 0.045, 0.08, railFrameMat, 0.01, false);
    cap.position.set(rx, floorY + 0.51, sideDeck.z + 0.12);
    g.add(cap);
  }

  // Architectural signage on hall floor
  const hallLabelTex = kit.trackTexture(makeFloorLabelTexture("YAN EKİP SALONU · YÖNETİCİ İŞ VERİNCE", pal.woodDark, pal, "left"));
  const hallLabelMat = kit.trackMaterial(new THREE.MeshBasicMaterial({ map: hallLabelTex, transparent: true, depthWrite: false }));
  const hallLabel = new THREE.Mesh(kit.planeGeo(7.6, 0.52), hallLabelMat);
  hallLabel.rotation.x = -Math.PI / 2;
  hallLabel.position.set(sideDeck.x + 4.2, floorY + 0.008, sideDeck.z + sideDeck.d - 0.34);
  g.add(hallLabel);

  // ---------------- InstancedMesh for all side desks, laptops, chairs, glass dividers ----------------
  if (n > 0) {
    const deskTopGeo = kit.rboxGeo(1.38, 0.06, 0.68, 0.025);
    const deskLegGeo = kit.cylGeo(0.024, 0.02, 0.62, 8);
    const laptopBaseGeo = kit.rboxGeo(0.42, 0.022, 0.28, 0.01);
    const laptopLidGeo = kit.rboxGeo(0.42, 0.26, 0.02, 0.01);
    const chairSeatGeo = kit.rboxGeo(0.46, 0.06, 0.42, 0.028);
    const chairBackGeo = kit.rboxGeo(0.44, 0.38, 0.055, 0.025);
    const chairPostGeo = kit.cylGeo(0.028, 0.028, 0.3, 8);
    const dividerGeo = kit.rboxGeo(0.035, 0.42, 0.68, 0.01);

    const topInst = new THREE.InstancedMesh(deskTopGeo, kit.mat(pal.wood, { roughness: 0.78 }), n);
    const legInst = new THREE.InstancedMesh(deskLegGeo, kit.mat(pal.woodDark, { roughness: 0.84 }), n * 4);
    const lbaseInst = new THREE.InstancedMesh(laptopBaseGeo, kit.mat(pal.metal, { roughness: 0.48, metalness: 0.2 }), n);
    const llidInst = new THREE.InstancedMesh(laptopLidGeo, kit.mat(pal.metal, { roughness: 0.48, metalness: 0.2 }), n);
    const seatInst = new THREE.InstancedMesh(chairSeatGeo, kit.mat(0xffffff, { roughness: 0.86 }), n);
    const backInst = new THREE.InstancedMesh(chairBackGeo, kit.mat(0xffffff, { roughness: 0.86 }), n);
    const postInst = new THREE.InstancedMesh(chairPostGeo, kit.mat(pal.charcoal, { roughness: 0.65 }), n);
    const divInst = new THREE.InstancedMesh(dividerGeo, railGlassMat, n);

    for (const im of [topInst, legInst, lbaseInst, llidInst, seatInst, backInst, postInst]) {
      im.castShadow = true;
      im.receiveShadow = true;
    }

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    sideSlots.forEach((slot, i) => {
      const agent = agentMap.get(slot.id);
      const planned = agent?.state === "planned";
      const deptCol = DEPT_PASTELS[slot.department] ?? 0x9ab0c8;
      const dx = slot.desk.x;
      const dz = slot.desk.z;
      const cx = slot.chair.x;
      const cz = slot.chair.z;

      // Tabletop
      dummy.position.set(dx, floorY + 0.64, dz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      topInst.setMatrixAt(i, dummy.matrix);

      // 4 legs
      const legOffsets: [number, number][] = [
        [-0.58, -0.25],
        [0.58, -0.25],
        [-0.58, 0.25],
        [0.58, 0.25],
      ];
      legOffsets.forEach(([ox, oz], li) => {
        dummy.position.set(dx + ox, floorY + 0.31, dz + oz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        legInst.setMatrixAt(i * 4 + li, dummy.matrix);
      });

      // Laptop (hidden for planned empty desk by scaling to 0)
      const lapScale = planned ? 0 : 1;
      dummy.position.set(dx, floorY + 0.682, dz + 0.03);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(lapScale);
      dummy.updateMatrix();
      lbaseInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(dx, floorY + 0.8, dz - 0.12);
      dummy.rotation.set(-0.24, 0, 0);
      dummy.scale.setScalar(lapScale);
      dummy.updateMatrix();
      llidInst.setMatrixAt(i, dummy.matrix);

      // Chair (colored softly by department)
      color.setHex(shadeColor(deptCol, planned ? (kit.isDark ? -0.24 : 0.24) : kit.isDark ? -0.14 : 0.04));
      dummy.position.set(cx, floorY + 0.36, cz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      seatInst.setMatrixAt(i, dummy.matrix);
      seatInst.setColorAt(i, color);

      dummy.position.set(cx, floorY + 0.58, cz + 0.19);
      dummy.updateMatrix();
      backInst.setMatrixAt(i, dummy.matrix);
      backInst.setColorAt(i, color);

      dummy.position.set(cx, floorY + 0.18, cz);
      dummy.updateMatrix();
      postInst.setMatrixAt(i, dummy.matrix);

      // Low frosted glass divider on left side of desk
      dummy.position.set(dx - 0.86, floorY + 0.72, dz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      divInst.setMatrixAt(i, dummy.matrix);

      // Per-slot invisible hit box for reliable raycasting
      const hitGeo = kit.trackGeometry(new THREE.BoxGeometry(slot.rect.w - 0.08, 1.05, slot.rect.d - 0.08));
      const hitMat = kit.trackMaterial(new THREE.MeshBasicMaterial({ visible: false }));
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.position.set(slot.rect.x + slot.rect.w / 2, floorY + 0.52, slot.rect.z + slot.rect.d / 2);
      hitMesh.userData.agentId = slot.id;
      g.add(hitMesh);

      // Thin department accent mat under each desk
      const matMesh = kit.rbox(
        slot.rect.w - 0.18,
        0.012,
        slot.rect.d - 0.18,
        kit.mat(shadeColor(deptCol, planned ? (kit.isDark ? -0.22 : 0.26) : kit.isDark ? -0.25 : 0.2), {
          roughness: 0.94,
          opacity: planned ? 0.45 : 0.72,
        }),
        0.04,
        false,
      );
      matMesh.position.set(slot.rect.x + slot.rect.w / 2, floorY + 0.008, slot.rect.z + slot.rect.d / 2);
      matMesh.userData.agentId = slot.id;
      g.add(matMesh);

      // Planned desk ("yakında") floor plaque
      if (planned) {
        const soonTex = kit.trackTexture(makeFloorLabelTexture("YAKINDA", pal.woodDark, pal, "center"));
        const soonMat = kit.trackMaterial(new THREE.MeshBasicMaterial({ map: soonTex, transparent: true, depthWrite: false }));
        const soon = new THREE.Mesh(kit.planeGeo(1.15, 0.28), soonMat);
        soon.rotation.x = -Math.PI / 2;
        soon.position.set(dx, floorY + 0.676, dz);
        g.add(soon);
      }

      // Selection & hover outlines
      const selGeo = kit.trackGeometry(new THREE.EdgesGeometry(new THREE.BoxGeometry(slot.rect.w - 0.04, 0.035, slot.rect.d - 0.04)));
      const selMat = kit.trackMaterial(new THREE.LineBasicMaterial({ color: pal.selectColor }));
      const selectOutline = new THREE.LineSegments(selGeo, selMat);
      selectOutline.position.set(slot.rect.x + slot.rect.w / 2, floorY + 0.025, slot.rect.z + slot.rect.d / 2);
      selectOutline.visible = false;
      g.add(selectOutline);

      const hovGeo = kit.trackGeometry(new THREE.EdgesGeometry(new THREE.BoxGeometry(slot.rect.w - 0.06, 0.028, slot.rect.d - 0.06)));
      const hovMat = kit.trackMaterial(new THREE.LineBasicMaterial({ color: pal.hoverColor, transparent: true, opacity: 0.75 }));
      const hoverOutline = new THREE.LineSegments(hovGeo, hovMat);
      hoverOutline.position.set(slot.rect.x + slot.rect.w / 2, floorY + 0.022, slot.rect.z + slot.rect.d / 2);
      hoverOutline.visible = false;
      g.add(hoverOutline);

      desks.set(slot.id, { id: slot.id, slot, selectOutline, hoverOutline });
    });

    topInst.instanceMatrix.needsUpdate = true;
    legInst.instanceMatrix.needsUpdate = true;
    lbaseInst.instanceMatrix.needsUpdate = true;
    llidInst.instanceMatrix.needsUpdate = true;
    seatInst.instanceMatrix.needsUpdate = true;
    backInst.instanceMatrix.needsUpdate = true;
    postInst.instanceMatrix.needsUpdate = true;
    divInst.instanceMatrix.needsUpdate = true;
    if (seatInst.instanceColor) seatInst.instanceColor.needsUpdate = true;
    if (backInst.instanceColor) backInst.instanceColor.needsUpdate = true;

    g.add(topInst, legInst, lbaseInst, llidInst, seatInst, backInst, postInst, divInst);
  }

  // ---------------- Lounge Corner ("Dinlenme Minderleri") ----------------
  const loungeRugTex = kit.trackTexture(makeRugTexture(0xd99b66, pal, "dots"));
  const loungeRugMat = kit.trackMaterial(new THREE.MeshStandardMaterial({ map: loungeRugTex, roughness: 0.96 }));
  const loungeRug = new THREE.Mesh(kit.planeGeo(4.3, 4.9), loungeRugMat);
  loungeRug.rotation.x = -Math.PI / 2;
  loungeRug.position.set(7.45, floorY + 0.01, 7.82);
  loungeRug.receiveShadow = true;
  g.add(loungeRug);

  const loungeLabelTex = kit.trackTexture(makeFloorLabelTexture("DİNLENME MİNDERLERİ", 0xd99b66, pal, "center"));
  const loungeLabelMat = kit.trackMaterial(new THREE.MeshBasicMaterial({ map: loungeLabelTex, transparent: true, depthWrite: false }));
  const loungeLabel = new THREE.Mesh(kit.planeGeo(3.9, 0.44), loungeLabelMat);
  loungeLabel.rotation.x = -Math.PI / 2;
  loungeLabel.position.set(7.45, floorY + 0.012, sideDeck.z + sideDeck.d - 0.34);
  g.add(loungeLabel);

  // Plush beanbag floor cushions (InstancedMesh)
  const cushionGeo = kit.cylGeo(0.38, 0.43, 0.14, 18);
  const cushionInst = new THREE.InstancedMesh(cushionGeo, kit.mat(0xffffff, { roughness: 0.94 }), layout.cushions.length);
  cushionInst.castShadow = true;
  cushionInst.receiveShadow = true;
  const cdummy = new THREE.Object3D();
  const ccol = new THREE.Color();
  layout.cushions.forEach((c, idx) => {
    cdummy.position.set(c.x, floorY + 0.075, c.z);
    cdummy.rotation.set(0, idx * 0.5, 0);
    cdummy.scale.set(1, 1, 1);
    cdummy.updateMatrix();
    cushionInst.setMatrixAt(idx, cdummy.matrix);
    const hex = LOUNGE_CUSHION_COLORS[idx % LOUNGE_CUSHION_COLORS.length];
    ccol.setHex(shadeColor(hex, kit.isDark ? -0.2 : 0.05));
    cushionInst.setColorAt(idx, ccol);
  });
  cushionInst.instanceMatrix.needsUpdate = true;
  if (cushionInst.instanceColor) cushionInst.instanceColor.needsUpdate = true;
  g.add(cushionInst);

  // Corner lounge plants & warm standing lamp
  const p1 = makePlant(kit, 0.96, 1);
  p1.position.set(9.32, floorY, 5.42);
  g.add(p1);
  const p2 = makePlant(kit, 0.85, 0);
  p2.position.set(-9.36, floorY, 5.38);
  g.add(p2);

  // Warm standing floor lamp in lounge corner
  const floorLamp = new THREE.Group();
  floorLamp.position.set(5.32, floorY, 5.45);
  const lFoot = kit.cyl(0.14, 0.16, 0.04, kit.mat(pal.charcoal), 12);
  lFoot.position.y = 0.02;
  floorLamp.add(lFoot);
  const lPole = kit.cyl(0.018, 0.02, 1.15, kit.mat(pal.charcoal), 8);
  lPole.position.y = 0.58;
  floorLamp.add(lPole);
  const lShadeGeo = kit.trackGeometry(new THREE.CylinderGeometry(0.12, 0.19, 0.24, 16, 1, true));
  const lShade = new THREE.Mesh(
    lShadeGeo,
    kit.mat(pal.lampShade, {
      emissive: pal.lampEmissive,
      emissiveIntensity: pal.lampIntensity,
      roughness: 0.45,
      side: THREE.DoubleSide,
    }),
  );
  lShade.position.y = 1.18;
  floorLamp.add(lShade);
  g.add(floorLamp);

  return { group: g, desks };
}
