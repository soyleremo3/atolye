/**
 * Section B Room Identity Kit — Handcrafted, unmistakable hero props, 2-3 helpers, and 1 wall decor
 * for every main room + Atrium furniture (`bridge` server rack, `info` bookshelf).
 *
 * Design discipline (Section A):
 * - Hero prop sized and angled to be immediately readable at "Hepsi" zoom
 * - Strict 3-color harmony: room primary + light tone + shared neutrals (wood, cream, off-white/charcoal)
 * - >= 40% free floor maintained so characters walk unobstructed in Phase 3
 */
import * as THREE from "three";
import { WALL_THICKNESS, type RoomPropKind } from "../layout";
import { makeClockTexture, makeCourtBoardTexture, makeWallDecorTexture, shadeColor } from "../palette";
import type { BuildKit } from "./furniture";

function makeFramedWallDecor(
  kit: BuildKit,
  kind: "chart" | "court" | "calendar" | "testgrid" | "socialgrid" | "leads" | "rules" | "radar",
  accent: number,
  w = 0.96,
  h = 0.7,
): THREE.Group {
  const g = new THREE.Group();
  const frame = kit.rbox(w, h, 0.045, kit.mat(kit.pal.woodDark, { roughness: 0.76 }), 0.014, false);
  g.add(frame);
  const tex = kit.trackTexture(makeWallDecorTexture(kind, accent, kit.isDark));
  const artMat = kit.trackMaterial(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 }));
  const surface = new THREE.Mesh(kit.planeGeo(w - 0.1, h - 0.1), artMat);
  surface.position.z = 0.025;
  g.add(surface);
  return g;
}

/** Builds each main room's signature hero prop + helpers + single wall decor (local room space). */
export function buildRoomProp(
  kit: BuildKit,
  prop: RoomPropKind,
  w: number,
  _d: number,
  accent: number,
): THREE.Group {
  const g = new THREE.Group();
  const { pal } = kit;
  const floorY = 0.12;
  const lightAccent = shadeColor(accent, kit.isDark ? 0.12 : 0.22, -0.08);
  const deepAccent = shadeColor(accent, -0.15);

  switch (prop) {
    // ------------------------------------------------------------------ 1. SHOOT (Navy-blue)
    // Hero: prominent mini basketball hoop + large wooden ball rack holding 5 orange basketballs
    // Helpers: dual monitor (on desk), sleek video camera on tripod aimed at the hoop
    // Wall decor: court blueprint poster
    case "shoot": {
      // Hero A: Prominent basketball hoop mounted clearly on left wall facing the room & camera
      const hoop = new THREE.Group();
      hoop.position.set(WALL_THICKNESS + 0.05, 1.56, 1.75);
      hoop.rotation.y = Math.PI / 2;

      const backboard = kit.rbox(1.16, 0.82, 0.05, kit.mat(pal.offWhite, { roughness: 0.5 }), 0.02);
      hoop.add(backboard);
      const outerFrame = kit.rbox(1.2, 0.86, 0.03, kit.mat(deepAccent, { roughness: 0.6 }), 0.02, false);
      outerFrame.position.z = -0.015;
      hoop.add(outerFrame);

      const shooterSquare = kit.rbox(0.42, 0.3, 0.058, kit.mat(0xd96136, { roughness: 0.55 }), 0.008, false);
      shooterSquare.position.set(0, -0.1, 0.002);
      hoop.add(shooterSquare);
      const innerSquare = kit.rbox(0.33, 0.21, 0.062, kit.mat(pal.offWhite, { roughness: 0.5 }), 0.006, false);
      innerSquare.position.set(0, -0.1, 0.003);
      hoop.add(innerSquare);

      const rimGeo = kit.trackGeometry(new THREE.TorusGeometry(0.22, 0.025, 10, 22));
      const rim = new THREE.Mesh(rimGeo, kit.mat(0xe8642c, { roughness: 0.42, metalness: 0.2 }));
      rim.rotation.x = Math.PI / 2;
      rim.position.set(0, -0.22, 0.26);
      rim.castShadow = true;
      hoop.add(rim);

      const netGeo = kit.trackGeometry(new THREE.CylinderGeometry(0.21, 0.12, 0.34, 12, 1, true));
      const net = new THREE.Mesh(
        netGeo,
        kit.mat(pal.offWhite, { opacity: 0.72, roughness: 0.9, side: THREE.DoubleSide }),
      );
      net.position.set(0, -0.39, 0.26);
      hoop.add(net);
      g.add(hoop);

      // Hero B: Sturdy wooden ball rack / basket right under the hoop holding 5 basketballs
      const basket = new THREE.Group();
      basket.position.set(0.76, floorY, 1.75);
      const bin = kit.rbox(0.68, 0.48, 0.86, kit.mat(pal.woodDark, { roughness: 0.84 }), 0.03);
      bin.position.y = 0.24;
      basket.add(bin);
      const ballMat = kit.mat(0xe0682c, { roughness: 0.68 });
      const ballCoords: [number, number, number][] = [
        [-0.14, 0.52, -0.2],
        [0.14, 0.52, -0.16],
        [-0.12, 0.52, 0.18],
        [0.15, 0.52, 0.16],
        [0.0, 0.68, 0.0],
      ];
      for (const [bx, by, bz] of ballCoords) {
        const ball = kit.sph(0.145, ballMat, [1, 1, 1], 14);
        ball.position.set(bx, by, bz);
        basket.add(ball);
      }
      g.add(basket);

      // Helper: Vision tracking camera on sleek tripod near right edge pointing toward hoop
      const cam = new THREE.Group();
      cam.position.set(w - 0.72, floorY, 2.35);
      cam.rotation.y = -1.35;
      const darkM = kit.mat(pal.charcoal, { roughness: 0.5, metalness: 0.25 });
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const leg = kit.cyl(0.015, 0.014, 0.82, darkM, 8);
        leg.position.set(Math.cos(a) * 0.16, 0.37, Math.sin(a) * 0.16);
        leg.rotation.z = Math.cos(a) * 0.36;
        leg.rotation.x = -Math.sin(a) * 0.36;
        cam.add(leg);
      }
      const body = kit.rbox(0.24, 0.16, 0.3, darkM, 0.02);
      body.position.y = 0.86;
      cam.add(body);
      const lens = kit.cyl(0.055, 0.06, 0.12, kit.mat(pal.metal, { metalness: 0.45, roughness: 0.35 }), 12);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0, 0.86, 0.19);
      cam.add(lens);
      g.add(cam);

      // Wall decor (1): Court blueprint poster on back wall
      const poster = makeFramedWallDecor(kit, "court", accent, 1.05, 0.72);
      poster.position.set(1.38, 1.56, WALL_THICKNESS + 0.03);
      g.add(poster);
      break;
    }

    // ------------------------------------------------------------------ 2. COACH (Sky blue)
    // Hero: Large freestanding tactical whiteboard easel (X/O plays) clearly angled toward camera
    // Helpers: 4 training cones on floor, whistle hanger on wall
    // Wall decor: Training calendar board
    case "coach": {
      // Hero: Large freestanding whiteboard easel on left side (very readable at Hepsi zoom!)
      const easel = new THREE.Group();
      easel.position.set(1.02, floorY, 1.85);
      easel.rotation.y = 1.18;

      // Sturdy wooden A-frame legs
      for (const sx of [-0.52, 0.52]) {
        const leg = kit.cyl(0.026, 0.026, 1.48, kit.mat(pal.woodDark, { roughness: 0.82 }), 8);
        leg.position.set(sx, 0.72, 0);
        leg.rotation.x = -0.1;
        easel.add(leg);
      }
      const boardFrame = kit.rbox(1.48, 0.96, 0.06, kit.mat(pal.woodDark, { roughness: 0.74 }), 0.02);
      boardFrame.position.set(0, 1.2, 0.04);
      easel.add(boardFrame);

      const tex = kit.trackTexture(makeCourtBoardTexture(kit.isDark, accent));
      const boardMat = kit.trackMaterial(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.48 }));
      const face = new THREE.Mesh(kit.planeGeo(1.36, 0.84), boardMat);
      face.position.set(0, 1.2, 0.073);
      easel.add(face);

      const tray = kit.rbox(0.92, 0.04, 0.09, kit.mat(pal.metal, { roughness: 0.5 }), 0.008, false);
      tray.position.set(0, 0.71, 0.09);
      easel.add(tray);
      g.add(easel);

      // Helper 1: Set of 4 bright training cones near front-right
      const coneGeo = kit.trackGeometry(new THREE.ConeGeometry(0.11, 0.28, 12));
      const coneMat = kit.mat(0xe07b42, { roughness: 0.72 });
      const coneBaseMat = kit.mat(pal.offWhite, { roughness: 0.8 });
      const conePos: [number, number][] = [
        [w - 0.65, 2.3],
        [w - 0.98, 2.55],
        [w - 0.62, 2.75],
        [w - 1.0, 2.95],
      ];
      for (const [cx, cz] of conePos) {
        const base = kit.rbox(0.22, 0.03, 0.22, coneBaseMat, 0.008, false);
        base.position.set(cx, floorY + 0.015, cz);
        g.add(base);
        const cone = new THREE.Mesh(coneGeo, coneMat);
        cone.position.set(cx, floorY + 0.16, cz);
        cone.castShadow = true;
        g.add(cone);
      }

      // Helper 2: Whistle hanger plaque on left wall
      const hanger = kit.rbox(0.05, 0.26, 0.26, kit.mat(pal.wood, { roughness: 0.8 }), 0.01, false);
      hanger.position.set(WALL_THICKNESS + 0.03, 1.48, 0.88);
      g.add(hanger);
      const whistle = kit.cyl(0.04, 0.04, 0.12, kit.mat(pal.metal, { metalness: 0.5, roughness: 0.35 }), 10, false);
      whistle.position.set(WALL_THICKNESS + 0.09, 1.44, 0.88);
      g.add(whistle);

      // Wall decor (1): Training calendar board on back wall
      const cal = makeFramedWallDecor(kit, "calendar", accent, 1.06, 0.72);
      cal.position.set(1.4, 1.56, WALL_THICKNESS + 0.03);
      g.add(cal);
      break;
    }

    // ------------------------------------------------------------------ 3. QUALITY (Cyan)
    // Hero: Test workbench + prominent chrome magnifying glass
    // Helpers: Shield badge stand, compact test server cube
    // Wall decor: Green/red test status grid
    case "quality": {
      // Hero: Lab test workbench with oversized chrome magnifying lens
      const bench = new THREE.Group();
      bench.position.set(0.84, floorY, 1.88);

      const top = kit.rbox(0.84, 0.07, 1.48, kit.mat(pal.offWhite, { roughness: 0.6 }), 0.025);
      top.position.y = 0.75; // real-world 0.75 desk height
      bench.add(top);
      for (const [lx, lz] of [
        [-0.34, -0.64],
        [0.34, -0.64],
        [-0.34, 0.64],
        [0.34, 0.64],
      ]) {
        const leg = kit.cyl(0.028, 0.028, 0.72, kit.mat(pal.charcoal), 8);
        leg.position.set(lx, 0.36, lz);
        bench.add(leg);
      }

      // Oversized articulated magnifying lens (immediately recognizable from overview!)
      const post = kit.cyl(0.024, 0.03, 0.62, kit.mat(pal.metal, { metalness: 0.5, roughness: 0.35 }), 10);
      post.position.set(-0.22, 1.06, 0.16);
      post.rotation.z = -0.35;
      bench.add(post);

      const ringGeo = kit.trackGeometry(new THREE.TorusGeometry(0.28, 0.036, 12, 24));
      const ring = new THREE.Mesh(ringGeo, kit.mat(pal.metal, { metalness: 0.6, roughness: 0.3 }));
      ring.rotation.x = Math.PI / 2 - 0.18;
      ring.position.set(0.06, 1.32, 0.16);
      ring.castShadow = true;
      bench.add(ring);

      const lensGeo = kit.trackGeometry(new THREE.CircleGeometry(0.255, 22));
      const lens = new THREE.Mesh(
        lensGeo,
        kit.mat(lightAccent, { opacity: 0.45, roughness: 0.12, side: THREE.DoubleSide }),
      );
      lens.rotation.x = -Math.PI / 2 - 0.18;
      lens.position.set(0.06, 1.32, 0.16);
      bench.add(lens);

      // Helper 1: Compact test server cube on bench with green status LEDs
      const cube = kit.rbox(0.42, 0.3, 0.44, kit.mat(pal.charcoal, { roughness: 0.55 }), 0.025);
      cube.position.set(-0.08, 0.93, -0.4);
      bench.add(cube);
      for (let i = 0; i < 3; i++) {
        const led = kit.sph(
          0.028,
          kit.mat(0x34d399, { emissive: 0x10b981, emissiveIntensity: kit.isDark ? 1.4 : 0.75 }),
          [1, 1, 1],
          8,
        );
        led.position.set(0.14, 0.96, -0.52 + i * 0.12);
        bench.add(led);
      }
      g.add(bench);

      // Helper 2: Quality shield badge on pedestal (front-right corner)
      const ped = kit.cyl(0.18, 0.22, 0.56, kit.mat(pal.woodLight, { roughness: 0.8 }), 12);
      ped.position.set(w - 0.68, floorY + 0.28, 2.55);
      g.add(ped);
      const shield = kit.rbox(0.32, 0.38, 0.08, kit.mat(accent, { roughness: 0.45, metalness: 0.15 }), 0.03);
      shield.position.set(w - 0.68, floorY + 0.76, 2.55);
      shield.rotation.y = -0.5;
      g.add(shield);

      // Wall decor (1): Green/red test status matrix on back wall
      const grid = makeFramedWallDecor(kit, "testgrid", accent, 1.08, 0.74);
      grid.position.set(1.42, 1.56, WALL_THICKNESS + 0.03);
      g.add(grid);
      break;
    }

    // ------------------------------------------------------------------ 4. SOCIAL (Mustard yellow)
    // Hero: Tall luminous creator ring light on tripod + smartphone mount
    // Helpers: Mini studio softbox light, desk content calendar stand
    // Wall decor: 3x3 social post squares grid
    case "social": {
      // Hero: Prominent tall studio ring light + mounted phone
      const tripod = new THREE.Group();
      tripod.position.set(1.02, floorY, 1.9);
      tripod.rotation.y = 0.72;

      const darkM = kit.mat(pal.charcoal, { roughness: 0.5, metalness: 0.25 });
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const leg = kit.cyl(0.018, 0.016, 0.78, darkM, 8);
        leg.position.set(Math.cos(a) * 0.2, 0.34, Math.sin(a) * 0.2);
        leg.rotation.z = Math.cos(a) * 0.4;
        leg.rotation.x = -Math.sin(a) * 0.4;
        tripod.add(leg);
      }
      const pole = kit.cyl(0.022, 0.025, 0.92, darkM, 8);
      pole.position.y = 1.04;
      tripod.add(pole);

      const ringGeo = kit.trackGeometry(new THREE.TorusGeometry(0.35, 0.045, 12, 28));
      const ring = new THREE.Mesh(
        ringGeo,
        kit.mat(0xfff7e2, {
          emissive: 0xffdf94,
          emissiveIntensity: kit.isDark ? 1.65 : 0.78,
          roughness: 0.28,
        }),
      );
      ring.position.y = 1.72;
      ring.castShadow = true;
      tripod.add(ring);

      const phone = kit.rbox(0.12, 0.22, 0.024, darkM, 0.01);
      phone.position.set(0, 1.72, 0.025);
      tripod.add(phone);
      const pScreen = new THREE.Mesh(
        kit.planeGeo(0.095, 0.19),
        kit.mat(accent, { emissive: accent, emissiveIntensity: kit.isDark ? 0.8 : 0.35 }),
      );
      pScreen.position.set(0, 1.72, 0.04);
      tripod.add(pScreen);
      g.add(tripod);

      // Helper 1: Studio softbox light box near right corner
      const softbox = new THREE.Group();
      softbox.position.set(w - 0.75, floorY, 2.45);
      softbox.rotation.y = -0.85;
      const sbPole = kit.cyl(0.018, 0.022, 1.05, darkM, 8);
      sbPole.position.y = 0.52;
      softbox.add(sbPole);
      const sbHead = kit.rbox(0.42, 0.34, 0.24, darkM, 0.02);
      sbHead.position.y = 1.15;
      softbox.add(sbHead);
      const sbDiff = new THREE.Mesh(
        kit.planeGeo(0.36, 0.28),
        kit.mat(0xfffaf0, { emissive: 0xffe8b5, emissiveIntensity: kit.isDark ? 1.2 : 0.5 }),
      );
      sbDiff.position.set(0, 1.15, 0.125);
      softbox.add(sbDiff);
      g.add(softbox);

      // Helper 2: Mini tabletop content calendar stand
      const calStand = kit.rbox(0.34, 0.26, 0.14, kit.mat(lightAccent, { roughness: 0.78 }), 0.015);
      calStand.position.set(0.62, floorY + 0.13, 0.85);
      g.add(calStand);

      // Wall decor (1): 3x3 social posts collage grid on back wall
      const collage = makeFramedWallDecor(kit, "socialgrid", accent, 1.06, 0.74);
      collage.position.set(1.36, 1.56, WALL_THICKNESS + 0.03);
      g.add(collage);
      break;
    }

    // ------------------------------------------------------------------ VIDEO (Pistachio green)
    // Hero: classic film camera with two reels on a tripod, aimed at a little stage with a basketball
    // Helpers: clapperboard on a wooden box, studio lamp
    // Wall decor: storyboard grid
    case "video": {
      const darkM = kit.mat(pal.charcoal, { roughness: 0.5, metalness: 0.25 });
      const bodyM = kit.mat(accent, { roughness: 0.55 });
      const cam = new THREE.Group();
      cam.position.set(1.0, floorY, 1.95);
      cam.rotation.y = 0.72;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const leg = kit.cyl(0.026, 0.02, 0.98, darkM, 8);
        leg.position.set(Math.cos(a) * 0.22, 0.46, Math.sin(a) * 0.22);
        leg.rotation.z = Math.cos(a) * 0.42;
        leg.rotation.x = -Math.sin(a) * 0.42;
        cam.add(leg);
      }
      const body = kit.rbox(0.3, 0.36, 0.56, bodyM, 0.04);
      body.position.y = 1.14;
      cam.add(body);
      const lens = kit.cyl(0.1, 0.13, 0.26, darkM, 18);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0, 1.14, 0.4);
      cam.add(lens);
      const glass = kit.cyl(0.085, 0.085, 0.02, kit.mat(0xbfe0f2, { roughness: 0.12, metalness: 0.3 }), 18);
      glass.rotation.x = Math.PI / 2;
      glass.position.set(0, 1.14, 0.535);
      cam.add(glass);
      for (const [z, y, r] of [[-0.17, 1.55, 0.24], [0.2, 1.5, 0.19]] as const) {
        const reel = kit.cyl(r, r, 0.07, darkM, 24);
        reel.rotation.z = Math.PI / 2;
        reel.position.set(0, y, z);
        cam.add(reel);
        const hub = kit.cyl(r * 0.34, r * 0.34, 0.09, kit.mat(lightAccent, { roughness: 0.6 }), 16);
        hub.rotation.z = Math.PI / 2;
        hub.position.set(0, y, z);
        cam.add(hub);
      }
      g.add(cam);

      // Helper 1: clapperboard leaning on a wooden box near the right corner
      const box = kit.rbox(0.5, 0.34, 0.36, kit.mat(pal.woodDark, { roughness: 0.78 }), 0.02);
      box.position.set(w - 0.62, floorY + 0.17, 2.6);
      g.add(box);
      const clap = new THREE.Group();
      clap.position.set(w - 0.62, floorY + 0.5, 2.6);
      clap.rotation.set(-0.18, -0.5, 0);
      clap.add(kit.rbox(0.46, 0.3, 0.03, darkM, 0.01));
      for (let i = 0; i < 5; i++) {
        const st = kit.rbox(0.092, 0.07, 0.034, kit.mat(i % 2 ? pal.charcoal : pal.offWhite, { roughness: 0.6 }), 0.004, false);
        st.position.set(-0.184 + i * 0.092, 0.22 + i * 0.014, 0);
        st.rotation.z = 0.15;
        clap.add(st);
      }
      g.add(clap);

      // Helper 2: the star of every film, a basketball on the floor in front of the camera
      const star = new THREE.Mesh(kit.trackGeometry(new THREE.SphereGeometry(0.15, 20, 14)), kit.mat(0xe8813a, { roughness: 0.7 }));
      star.position.set(w - 1.15, floorY + 0.15, 3.35);
      star.castShadow = true;
      g.add(star);

      const board = makeFramedWallDecor(kit, "socialgrid", accent, 1.06, 0.74);
      board.position.set(1.36, 1.56, WALL_THICKNESS + 0.03);
      g.add(board);
      break;
    }

    // ------------------------------------------------------------------ 5. SPONSOR (Peach-orange)
    // Hero: Tall mail/envelope organizer rack + classic standing mailbox with red flag
    // Helpers: Handshake framed plaque, wooden business-card holder
    // Wall decor: Sponsor leads pinboard
    case "sponsor": {
      // Hero A: Tall mail/envelope cubby rack along left wall
      const rack = new THREE.Group();
      rack.position.set(0.64, floorY, 1.5);
      const body = kit.rbox(0.62, 1.28, 1.06, kit.mat(pal.wood, { roughness: 0.8 }), 0.03);
      body.position.y = 0.64;
      rack.add(body);
      for (let row = 0; row < 3; row++) {
        const y = 0.28 + row * 0.36;
        const shelf = kit.rbox(0.66, 0.04, 0.98, kit.mat(pal.woodDark, { roughness: 0.82 }), 0.01, false);
        shelf.position.set(0.02, y, 0);
        rack.add(shelf);
        for (let col = 0; col < 2; col++) {
          const env = kit.rbox(
            0.3,
            0.2,
            0.38,
            kit.mat((row + col) % 2 === 0 ? pal.offWhite : lightAccent, { roughness: 0.84 }),
            0.01,
          );
          env.position.set(0.22, y + 0.12, -0.24 + col * 0.48);
          env.rotation.z = -0.14;
          rack.add(env);
        }
      }
      g.add(rack);

      // Hero B: Classic standing mailbox beside rack (unmistakable silhouette at Hepsi zoom!)
      const mbox = new THREE.Group();
      mbox.position.set(0.95, floorY, 2.48);
      const post = kit.cyl(0.045, 0.055, 0.86, kit.mat(pal.woodDark, { roughness: 0.82 }), 10);
      post.position.y = 0.43;
      mbox.add(post);
      const boxBody = kit.rbox(0.46, 0.3, 0.34, kit.mat(deepAccent, { roughness: 0.55, metalness: 0.15 }), 0.06);
      boxBody.position.y = 0.96;
      mbox.add(boxBody);
      const flag = kit.rbox(0.03, 0.22, 0.09, kit.mat(0xd9534f, { roughness: 0.5 }), 0.008);
      flag.position.set(0.24, 1.08, 0.08);
      mbox.add(flag);
      g.add(mbox);

      // Helper: Business-card holder + handshake emblem stand near right side
      const cardHolder = kit.rbox(0.32, 0.24, 0.14, kit.mat(pal.woodLight, { roughness: 0.78 }), 0.015);
      cardHolder.position.set(w - 0.75, floorY + 0.12, 2.35);
      g.add(cardHolder);

      // Wall decor (1): Sponsor leads pinboard on back wall
      const board = makeFramedWallDecor(kit, "leads", accent, 1.14, 0.76);
      board.position.set(1.55, 1.56, WALL_THICKNESS + 0.03);
      g.add(board);
      break;
    }

    // ------------------------------------------------------------------ 6. STORE (Turquoise)
    // Hero: Tall glass display vitrine + prominent badge wall
    // Helpers: Shield/lock security emblem on pedestal, upright smartphone mockup display
    // Wall decor: Store rules checklist board
    case "store": {
      // Hero A: Boutique glass display vitrine (tall & crisp)
      const vitrine = new THREE.Group();
      vitrine.position.set(0.74, floorY, 1.82);

      const base = kit.rbox(0.76, 0.68, 1.32, kit.mat(pal.woodLight, { roughness: 0.78 }), 0.03);
      base.position.y = 0.34;
      vitrine.add(base);

      const glassBox = kit.rbox(
        0.68,
        0.64,
        1.22,
        kit.mat(pal.glass, { opacity: 0.32, roughness: 0.14 }),
        0.025,
        false,
      );
      glassBox.position.y = 1.0;
      vitrine.add(glassBox);

      const topTrim = kit.rbox(0.74, 0.06, 1.28, kit.mat(accent, { roughness: 0.55 }), 0.02);
      topTrim.position.y = 1.34;
      vitrine.add(topTrim);

      // Trophy & star inside vitrine
      const goldMat = kit.mat(0xe6b645, {
        roughness: 0.36,
        metalness: 0.35,
        emissive: 0x8a6110,
        emissiveIntensity: kit.isDark ? 0.45 : 0.1,
      });
      const cup = kit.cyl(0.14, 0.08, 0.28, goldMat, 12);
      cup.position.set(0, 0.86, -0.3);
      vitrine.add(cup);
      const gemGeo = kit.trackGeometry(new THREE.OctahedronGeometry(0.14, 0));
      const gem = new THREE.Mesh(gemGeo, goldMat);
      gem.position.set(0, 0.94, 0.28);
      vitrine.add(gem);
      g.add(vitrine);

      // Hero B: Badge trophy plaques on left wall above vitrine (in 3-color room harmony)
      const badgeTones = [accent, lightAccent, 0xe6b645, accent];
      badgeTones.forEach((col, i) => {
        const badge = kit.cyl(0.14, 0.14, 0.04, kit.mat(col, { roughness: 0.48 }), 16, false);
        badge.rotation.z = Math.PI / 2;
        badge.position.set(WALL_THICKNESS + 0.03, 1.72, 1.22 + i * 0.38);
        g.add(badge);
      });

      // Helper: Upright smartphone store-preview display stand on right
      const kiosk = new THREE.Group();
      kiosk.position.set(w - 0.78, floorY, 2.35);
      kiosk.rotation.y = -0.55;
      const kBase = kit.rbox(0.42, 0.1, 0.34, kit.mat(pal.woodDark, { roughness: 0.8 }), 0.02);
      kBase.position.y = 0.05;
      kiosk.add(kBase);
      const phoneBody = kit.rbox(0.34, 0.64, 0.05, kit.mat(pal.charcoal, { roughness: 0.5 }), 0.025);
      phoneBody.position.y = 0.44;
      kiosk.add(phoneBody);
      const phoneScreen = new THREE.Mesh(
        kit.planeGeo(0.28, 0.54),
        kit.mat(lightAccent, { emissive: accent, emissiveIntensity: kit.isDark ? 0.65 : 0.22 }),
      );
      phoneScreen.position.set(0, 0.44, 0.028);
      kiosk.add(phoneScreen);
      // Lock icon badge above kiosk
      const lock = kit.rbox(0.14, 0.14, 0.05, goldMat, 0.015);
      lock.position.set(0, 0.86, 0);
      kiosk.add(lock);
      g.add(kiosk);

      // Wall decor (1): Store rules checklist board on back wall
      const rules = makeFramedWallDecor(kit, "rules", accent, 1.14, 0.76);
      rules.position.set(1.55, 1.56, WALL_THICKNESS + 0.03);
      g.add(rules);
      break;
    }

    // ------------------------------------------------------------------ 7. TECH (Lavender-purple)
    // Hero: Prominent brass & slate telescope on tall tripod + tall 4-shelf research bookcase
    // Helpers: Globe on brass stand, green PCB circuit board display
    // Wall decor: Radar sweep poster
    case "tech": {
      // Hero A: Tall research bookcase along left wall (3-color disciplined tones)
      const shelf = new THREE.Group();
      shelf.position.set(0.56, floorY, 1.5);
      const frame = kit.rbox(0.5, 1.56, 1.14, kit.mat(pal.woodDark, { roughness: 0.82 }), 0.03);
      frame.position.y = 0.78;
      shelf.add(frame);
      const bookCols = [accent, lightAccent, pal.offWhite, deepAccent, pal.woodLight];
      for (let r = 0; r < 4; r++) {
        const sy = 0.2 + r * 0.35;
        for (let b = 0; b < 5; b++) {
          const bh = 0.22 + ((r + b) % 2) * 0.05;
          const book = kit.rbox(0.26, bh, 0.14, kit.mat(bookCols[(r * 2 + b) % bookCols.length], { roughness: 0.8 }), 0.01);
          book.position.set(0.13, sy + bh / 2, -0.38 + b * 0.19);
          shelf.add(book);
        }
      }
      g.add(shelf);

      // Hero B: Prominent observatory telescope on tall wooden tripod (readable at Hepsi zoom!)
      const scope = new THREE.Group();
      scope.position.set(w - 0.85, floorY, 2.38);
      scope.rotation.y = -0.6;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const leg = kit.cyl(0.02, 0.018, 0.96, kit.mat(pal.wood, { roughness: 0.8 }), 8);
        leg.position.set(Math.cos(a) * 0.2, 0.44, Math.sin(a) * 0.2);
        leg.rotation.z = Math.cos(a) * 0.34;
        leg.rotation.x = -Math.sin(a) * 0.34;
        scope.add(leg);
      }
      const tube = kit.cyl(0.105, 0.072, 0.88, kit.mat(deepAccent, { roughness: 0.42, metalness: 0.32 }), 14);
      tube.position.set(0, 1.08, 0);
      tube.rotation.x = 0.92;
      scope.add(tube);
      const brassCollar = kit.cyl(0.115, 0.115, 0.12, kit.mat(0xdba84b, { roughness: 0.35, metalness: 0.55 }), 14);
      brassCollar.position.set(0, 1.32, 0.32);
      brassCollar.rotation.x = 0.92;
      scope.add(brassCollar);
      g.add(scope);

      // Helper: Globe on stand + PCB circuit plaque on small side table
      const globeStand = kit.cyl(0.14, 0.16, 0.08, kit.mat(pal.woodDark), 12);
      globeStand.position.set(0.84, floorY + 0.04, 2.45);
      g.add(globeStand);
      const globe = kit.sph(0.2, kit.mat(lightAccent, { roughness: 0.5 }), [1, 1, 1], 14);
      globe.position.set(0.84, floorY + 0.32, 2.45);
      g.add(globe);

      // Wall decor (1): Radar drawing poster on back wall
      const radar = makeFramedWallDecor(kit, "radar", accent, 1.06, 0.74);
      radar.position.set(1.36, 1.56, WALL_THICKNESS + 0.03);
      g.add(radar);
      break;
    }

    // ------------------------------------------------------------------ 8. AUDITOR (Dusty rose)
    // Hero: Tall 4-drawer archival filing cabinet + articulated magnifying reading lamp
    // Helpers: Checklist clipboard stand, wooden stamp + ink pad
    // Wall decor: Framed audit schedule chart
    case "auditor": {
      // Hero A: Tall 4-drawer dusty-rose archival filing cabinet (1.52h — distinct at Hepsi zoom!)
      const cab = new THREE.Group();
      cab.position.set(0.68, floorY, 1.72);
      const cabMat = kit.mat(shadeColor(accent, kit.isDark ? -0.14 : 0.08, -0.06), { roughness: 0.58, metalness: 0.14 });
      const box = kit.rbox(0.66, 1.48, 0.84, cabMat, 0.03);
      box.position.y = 0.74;
      cab.add(box);
      const handleMat = kit.mat(0xd9a84c, { roughness: 0.38, metalness: 0.45 });
      for (let i = 0; i < 4; i++) {
        const dy = 0.22 + i * 0.34;
        const face = kit.rbox(0.035, 0.28, 0.74, kit.mat(lightAccent, { roughness: 0.62 }), 0.01, false);
        face.position.set(0.33, dy, 0);
        cab.add(face);
        const handle = kit.rbox(0.045, 0.032, 0.18, handleMat, 0.008, false);
        handle.position.set(0.36, dy + 0.03, 0);
        cab.add(handle);
      }
      g.add(cab);

      // Hero B: Articulated magnifying reading lamp standing next to cabinet
      const magLamp = new THREE.Group();
      magLamp.position.set(w - 0.75, floorY, 2.38);
      const base = kit.cyl(0.16, 0.18, 0.04, kit.mat(pal.charcoal), 12);
      base.position.y = 0.02;
      magLamp.add(base);
      const stem = kit.cyl(0.02, 0.022, 1.12, kit.mat(pal.metal, { metalness: 0.45, roughness: 0.35 }), 8);
      stem.position.y = 0.58;
      magLamp.add(stem);
      const ringGeo = kit.trackGeometry(new THREE.TorusGeometry(0.18, 0.03, 10, 20));
      const head = new THREE.Mesh(
        ringGeo,
        kit.mat(pal.lampShade, {
          emissive: pal.lampEmissive,
          emissiveIntensity: kit.isDark ? 1.3 : 0.55,
          roughness: 0.35,
        }),
      );
      head.rotation.x = Math.PI / 2 - 0.25;
      head.position.set(-0.14, 1.16, 0);
      magLamp.add(head);
      g.add(magLamp);

      // Helper: Wooden stamp + ink pad on cabinet top
      const stampBase = kit.rbox(0.16, 0.05, 0.12, kit.mat(pal.woodDark), 0.01);
      stampBase.position.set(0.68, floorY + 1.51, 1.56);
      g.add(stampBase);
      const stampKnob = kit.cyl(0.035, 0.022, 0.12, kit.mat(pal.woodDark), 10);
      stampKnob.position.set(0.68, floorY + 1.58, 1.56);
      g.add(stampKnob);
      const inkPad = kit.rbox(0.18, 0.035, 0.14, kit.mat(deepAccent), 0.01);
      inkPad.position.set(0.68, floorY + 1.5, 1.88);
      g.add(inkPad);

      // Wall decor (1): Framed audit schedule chart on back wall
      const chart = makeFramedWallDecor(kit, "chart", accent, 1.06, 0.74);
      chart.position.set(1.36, 1.56, WALL_THICKNESS + 0.03);
      g.add(chart);
      break;
    }

    default:
      break;
  }

  return g;
}

/** Builds the `bridge` non-agent Server Rack for the Manager Atrium corner. */
export function buildBridgeRack(kit: BuildKit): { group: THREE.Group; leds: THREE.MeshStandardMaterial[] } {
  const g = new THREE.Group();
  const leds: THREE.MeshStandardMaterial[] = [];

  const body = kit.rbox(0.76, 1.52, 0.66, kit.mat(0x283042, { roughness: 0.52, metalness: 0.22 }), 0.04);
  body.position.y = 0.76;
  g.add(body);

  const cap = kit.rbox(0.8, 0.06, 0.7, kit.mat(0x3a455e, { roughness: 0.5 }), 0.02);
  cap.position.y = 1.53;
  g.add(cap);

  const ledColors = [0x34d399, 0x38bdf8, 0x34d399, 0x60a5fa, 0xfbbf24];
  for (let i = 0; i < 5; i++) {
    const y = 0.34 + i * 0.24;
    const blade = kit.rbox(0.62, 0.16, 0.03, kit.mat(0x1f2634, { roughness: 0.6 }), 0.008, false);
    blade.position.set(0, y, 0.335);
    g.add(blade);

    const ledMat = kit.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: ledColors[i],
        emissive: ledColors[i],
        emissiveIntensity: kit.isDark ? 1.45 : 0.85,
        roughness: 0.3,
      }),
    );
    leds.push(ledMat);
    const ledBar = new THREE.Mesh(kit.planeGeo(0.28, 0.032), ledMat);
    ledBar.position.set(-0.1, y, 0.354);
    g.add(ledBar);

    const dot = new THREE.Mesh(kit.planeGeo(0.04, 0.04), ledMat);
    dot.position.set(0.22, y, 0.354);
    g.add(dot);
  }

  return { group: g, leds };
}

/** Builds the `info` non-agent Library Bookshelf for the Manager Atrium corner. */
export function buildInfoBookshelf(kit: BuildKit): THREE.Group {
  const { pal } = kit;
  const g = new THREE.Group();

  const back = kit.rbox(1.02, 1.52, 0.08, kit.mat(pal.woodDark, { roughness: 0.82 }), 0.02);
  back.position.set(0, 0.76, -0.2);
  g.add(back);

  for (const sx of [-0.48, 0.48]) {
    const side = kit.rbox(0.08, 1.52, 0.46, kit.mat(pal.wood, { roughness: 0.78 }), 0.02);
    side.position.set(sx, 0.76, 0);
    g.add(side);
  }

  const bookPalette = [0xdf7b63, 0x5ea6d8, 0xd8aa45, 0x8d79cc, 0x48afa3, 0xc77a86];
  for (let row = 0; row < 4; row++) {
    const sy = 0.14 + row * 0.35;
    const plank = kit.rbox(0.96, 0.045, 0.44, kit.mat(pal.wood, { roughness: 0.78 }), 0.012);
    plank.position.set(0, sy, 0);
    g.add(plank);

    if (row < 3) {
      for (let b = 0; b < 6; b++) {
        const bh = 0.22 + ((row * 3 + b) % 3) * 0.032;
        const bw = 0.1 + ((row + b) % 2) * 0.025;
        const book = kit.rbox(bw, bh, 0.28, kit.mat(bookPalette[(row * 5 + b) % bookPalette.length], { roughness: 0.8 }), 0.01);
        book.position.set(-0.36 + b * 0.142, sy + 0.022 + bh / 2, 0.02);
        g.add(book);
      }
    }
  }

  const crown = kit.rbox(1.08, 0.06, 0.5, kit.mat(pal.woodDark, { roughness: 0.76 }), 0.02);
  crown.position.set(0, 1.53, 0);
  g.add(crown);

  return g;
}

/** Builds a freestanding analog architectural clock column for the Manager Atrium (Section B). */
export function buildAtriumClock(kit: BuildKit): THREE.Group {
  const g = new THREE.Group();
  const bezel = kit.cyl(0.28, 0.28, 0.06, kit.mat(kit.pal.woodDark, { roughness: 0.7 }), 22, false);
  bezel.rotation.x = Math.PI / 2;
  g.add(bezel);
  const clockTex = kit.trackTexture(makeClockTexture(kit.isDark));
  const faceMat = kit.trackMaterial(new THREE.MeshStandardMaterial({ map: clockTex, roughness: 0.55 }));
  const dialGeo = kit.trackGeometry(new THREE.CircleGeometry(0.24, 22));
  const dial = new THREE.Mesh(dialGeo, faceMat);
  dial.position.z = 0.033;
  g.add(dial);
  return g;
}
