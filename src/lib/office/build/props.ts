/**
 * Role-specific handcrafted 3D props for the 8 main rooms + Atrium non-agent furniture (bridge, info).
 * Built from scratch with Three.js primitives and shared BuildKit resources.
 */
import * as THREE from "three";
import { WALL_HEIGHT, WALL_THICKNESS, type RoomPropKind } from "../layout";
import { makeClockTexture, makeCourtBoardTexture, shadeColor } from "../palette";
import type { BuildKit } from "./furniture";

/** Adds the role-specific signature prop to a main room (local room coordinates: x in [0,w], z in [0,d]). */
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

  switch (prop) {
    case "shoot": {
      // Mini basketball hoop mounted on left wall + ball basket with 3 orange basketballs
      const hoop = new THREE.Group();
      hoop.position.set(WALL_THICKNESS + 0.04, 1.24, 1.95);
      hoop.rotation.y = Math.PI / 2;

      const board = kit.rbox(0.84, 0.56, 0.04, kit.mat(pal.offWhite, { roughness: 0.55 }), 0.015);
      hoop.add(board);
      const borderMat = kit.mat(0xe05a3a, { roughness: 0.6 });
      const shooterBox = kit.rbox(0.32, 0.22, 0.048, borderMat, 0.008, false);
      shooterBox.position.set(0, -0.06, 0.002);
      hoop.add(shooterBox);
      const innerWhite = kit.rbox(0.25, 0.15, 0.052, kit.mat(pal.offWhite, { roughness: 0.55 }), 0.006, false);
      innerWhite.position.set(0, -0.06, 0.003);
      hoop.add(innerWhite);

      const rimGeo = kit.trackGeometry(new THREE.TorusGeometry(0.16, 0.018, 10, 20));
      const rim = new THREE.Mesh(rimGeo, kit.mat(0xeb642b, { roughness: 0.45, metalness: 0.25 }));
      rim.rotation.x = Math.PI / 2;
      rim.position.set(0, -0.15, 0.19);
      rim.castShadow = true;
      hoop.add(rim);

      const netGeo = kit.trackGeometry(new THREE.CylinderGeometry(0.15, 0.09, 0.22, 12, 1, true));
      const net = new THREE.Mesh(
        netGeo,
        kit.mat(pal.offWhite, { opacity: 0.55, roughness: 0.9, side: THREE.DoubleSide }),
      );
      net.position.set(0, -0.26, 0.19);
      hoop.add(net);
      g.add(hoop);

      // Ball basket on floor near left wall
      const basket = new THREE.Group();
      basket.position.set(0.62, floorY, 1.95);
      const bin = kit.cyl(0.28, 0.22, 0.34, kit.mat(pal.woodDark, { roughness: 0.85 }), 12);
      bin.position.y = 0.17;
      basket.add(bin);
      const ballMat = kit.mat(0xe36b2c, { roughness: 0.72 });
      const ballOffsets: [number, number, number][] = [
        [-0.08, 0.37, -0.05],
        [0.09, 0.38, 0.04],
        [0.0, 0.44, -0.02],
      ];
      for (const [bx, by, bz] of ballOffsets) {
        const ball = kit.sph(0.115, ballMat, [1, 1, 1], 14);
        ball.position.set(bx, by, bz);
        basket.add(ball);
      }
      g.add(basket);
      break;
    }

    case "coach": {
      // Tactical coaching whiteboard mounted on left wall with basketball court play diagram
      const wb = new THREE.Group();
      wb.position.set(WALL_THICKNESS + 0.05, 1.05, 1.95);
      wb.rotation.y = Math.PI / 2;

      const frame = kit.rbox(1.32, 0.84, 0.05, kit.mat(pal.woodDark, { roughness: 0.72 }), 0.015);
      wb.add(frame);

      const tex = kit.trackTexture(makeCourtBoardTexture(kit.isDark));
      const boardMat = kit.trackMaterial(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 }));
      const surface = new THREE.Mesh(kit.planeGeo(1.22, 0.74), boardMat);
      surface.position.z = 0.027;
      wb.add(surface);

      const tray = kit.rbox(0.8, 0.035, 0.08, kit.mat(pal.metal, { roughness: 0.5 }), 0.008, false);
      tray.position.set(0, -0.43, 0.05);
      wb.add(tray);

      for (const [mx, col] of [
        [-0.22, 0xe86538],
        [-0.06, 0x4f86d9],
        [0.1, 0x34b86a],
      ] as const) {
        const marker = kit.cyl(0.012, 0.012, 0.11, kit.mat(col), 8, false);
        marker.rotation.z = Math.PI / 2;
        marker.position.set(mx, -0.405, 0.06);
        wb.add(marker);
      }
      g.add(wb);
      break;
    }

    case "quality": {
      // Inspection test bench with mounted magnifying glass + green/amber status rig
      const bench = new THREE.Group();
      bench.position.set(0.62, floorY, 1.95);

      const top = kit.rbox(0.66, 0.06, 1.18, kit.mat(pal.woodLight, { roughness: 0.76 }), 0.02);
      top.position.y = 0.66;
      bench.add(top);
      for (const [lx, lz] of [
        [-0.26, -0.5],
        [0.26, -0.5],
        [-0.26, 0.5],
        [0.26, 0.5],
      ]) {
        const leg = kit.cyl(0.024, 0.024, 0.64, kit.mat(pal.charcoal), 8);
        leg.position.set(lx, 0.32, lz);
        bench.add(leg);
      }

      // Test unit box with glowing check LEDs
      const rig = kit.rbox(0.32, 0.2, 0.38, kit.mat(pal.charcoal, { roughness: 0.55 }), 0.02);
      rig.position.set(-0.08, 0.79, -0.28);
      bench.add(rig);
      for (let i = 0; i < 3; i++) {
        const led = kit.sph(
          0.022,
          kit.mat(i === 2 ? 0xf59e0b : 0x34d399, {
            emissive: i === 2 ? 0xd97706 : 0x10b981,
            emissiveIntensity: kit.isDark ? 1.4 : 0.75,
          }),
          [1, 1, 1],
          8,
        );
        led.position.set(0.085, 0.82, -0.38 + i * 0.1);
        bench.add(led);
      }

      // Articulated magnifying glass over inspection mat
      const arm = kit.cyl(0.015, 0.018, 0.42, kit.mat(pal.metal, { metalness: 0.4, roughness: 0.4 }), 8);
      arm.position.set(-0.14, 0.88, 0.26);
      arm.rotation.z = -0.32;
      bench.add(arm);

      const ringGeo = kit.trackGeometry(new THREE.TorusGeometry(0.16, 0.022, 10, 22));
      const ring = new THREE.Mesh(ringGeo, kit.mat(pal.metal, { metalness: 0.55, roughness: 0.35 }));
      ring.rotation.x = Math.PI / 2 - 0.15;
      ring.position.set(0.02, 1.06, 0.26);
      ring.castShadow = true;
      bench.add(ring);

      const lensGeo = kit.trackGeometry(new THREE.CircleGeometry(0.145, 20));
      const lens = new THREE.Mesh(
        lensGeo,
        kit.mat(0x9ee3f7, { opacity: 0.42, roughness: 0.12, side: THREE.DoubleSide }),
      );
      lens.rotation.x = -Math.PI / 2 - 0.15;
      lens.position.set(0.02, 1.06, 0.26);
      bench.add(lens);

      g.add(bench);
      break;
    }

    case "social": {
      // Creator ring light on tripod + mounted smartphone
      const tripod = new THREE.Group();
      tripod.position.set(0.86, floorY, 1.9);
      tripod.rotation.y = 0.65;

      const darkMetal = kit.mat(pal.charcoal, { roughness: 0.5, metalness: 0.25 });
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const leg = kit.cyl(0.014, 0.014, 0.62, darkMetal, 8);
        leg.position.set(Math.cos(a) * 0.15, 0.27, Math.sin(a) * 0.15);
        leg.rotation.z = Math.cos(a) * 0.42;
        leg.rotation.x = -Math.sin(a) * 0.42;
        tripod.add(leg);
      }
      const pole = kit.cyl(0.018, 0.02, 0.74, darkMetal, 8);
      pole.position.y = 0.85;
      tripod.add(pole);

      const ringGeo = kit.trackGeometry(new THREE.TorusGeometry(0.24, 0.032, 12, 28));
      const ring = new THREE.Mesh(
        ringGeo,
        kit.mat(0xfff6e0, {
          emissive: 0xffdf9e,
          emissiveIntensity: kit.isDark ? 1.55 : 0.7,
          roughness: 0.3,
        }),
      );
      ring.position.y = 1.4;
      ring.castShadow = true;
      tripod.add(ring);

      const phone = kit.rbox(0.09, 0.17, 0.018, darkMetal, 0.008);
      phone.position.set(0, 1.4, 0.02);
      tripod.add(phone);
      const pScreen = new THREE.Mesh(
        kit.planeGeo(0.072, 0.145),
        kit.mat(0x69b8f5, { emissive: 0x3b82f6, emissiveIntensity: kit.isDark ? 0.8 : 0.35 }),
      );
      pScreen.position.set(0, 1.4, 0.03);
      tripod.add(pScreen);
      g.add(tripod);
      break;
    }

    case "sponsor": {
      // Wooden mail / envelope organizer rack along the left wall
      const rack = new THREE.Group();
      rack.position.set(0.56, floorY, 1.85);

      const body = kit.rbox(0.54, 1.02, 0.96, kit.mat(pal.wood, { roughness: 0.8 }), 0.025);
      body.position.y = 0.51;
      rack.add(body);

      // Horizontal cubbies + colorful envelopes peeking out
      const envColors = [0xfefcf8, 0xf7d794, 0xf3a683, 0x9ec5eb, 0xfefcf8, 0xf7d794];
      for (let row = 0; row < 3; row++) {
        const y = 0.24 + row * 0.29;
        const shelf = kit.rbox(0.58, 0.035, 0.9, kit.mat(pal.woodDark, { roughness: 0.82 }), 0.008, false);
        shelf.position.set(0.02, y, 0);
        rack.add(shelf);
        for (let col = 0; col < 2; col++) {
          const env = kit.rbox(0.26, 0.16, 0.34, kit.mat(envColors[(row * 2 + col) % envColors.length], { roughness: 0.85 }), 0.008);
          env.position.set(0.18, y + 0.1, -0.22 + col * 0.44);
          env.rotation.z = -0.14;
          rack.add(env);
          // Red wax seal dot
          const seal = kit.sph(0.026, kit.mat(0xd9534f, { roughness: 0.5 }), [0.5, 1, 1], 8);
          seal.position.set(0.315, y + 0.1, -0.22 + col * 0.44);
          rack.add(seal);
        }
      }
      g.add(rack);
      break;
    }

    case "store": {
      // Boutique showcase pedestal + badge trophy wall
      const showcase = new THREE.Group();
      showcase.position.set(0.62, floorY, 1.9);

      const base = kit.rbox(0.64, 0.62, 1.15, kit.mat(pal.woodLight, { roughness: 0.78 }), 0.03);
      base.position.y = 0.31;
      showcase.add(base);

      // Glass display case on top
      const glassCase = kit.rbox(
        0.54,
        0.44,
        1.02,
        kit.mat(pal.glass, { opacity: 0.32, roughness: 0.15 }),
        0.02,
        false,
      );
      glassCase.position.y = 0.84;
      showcase.add(glassCase);

      // Golden app trophy + colorful store badges inside display
      const trophyMat = kit.mat(0xf2be42, {
        roughness: 0.38,
        metalness: 0.35,
        emissive: 0x8a6110,
        emissiveIntensity: kit.isDark ? 0.45 : 0.12,
      });
      const cup = kit.cyl(0.11, 0.06, 0.2, trophyMat, 12);
      cup.position.set(0, 0.76, -0.25);
      showcase.add(cup);
      const starGeo = kit.trackGeometry(new THREE.OctahedronGeometry(0.1, 0));
      const star = new THREE.Mesh(starGeo, trophyMat);
      star.position.set(0, 0.82, 0.25);
      showcase.add(star);
      g.add(showcase);

      // Badge plaques on left wall above showcase
      const badgeColors = [0x4f86d9, 0x34b86a, 0xe86538, 0xf2bb52];
      badgeColors.forEach((col, i) => {
        const badge = kit.cyl(0.11, 0.11, 0.03, kit.mat(col, { roughness: 0.5 }), 16, false);
        badge.rotation.z = Math.PI / 2;
        badge.position.set(WALL_THICKNESS + 0.025, 1.32, 1.45 + i * 0.32);
        g.add(badge);
      });
      break;
    }

    case "tech": {
      // Brass telescope on wooden tripod + research bookshelf along left wall
      const shelf = new THREE.Group();
      shelf.position.set(0.46, floorY, 1.55);
      const frame = kit.rbox(0.42, 1.24, 0.92, kit.mat(pal.woodDark, { roughness: 0.82 }), 0.025);
      frame.position.y = 0.62;
      shelf.add(frame);
      const bookCols = [0x7b6cd5, 0x4f86d9, 0x34b86a, 0xf2bb52, 0xe86538];
      for (let r = 0; r < 3; r++) {
        const sy = 0.24 + r * 0.36;
        for (let b = 0; b < 5; b++) {
          const bh = 0.22 + ((r + b) % 2) * 0.05;
          const book = kit.rbox(0.24, bh, 0.12, kit.mat(bookCols[(r + b) % bookCols.length], { roughness: 0.8 }), 0.01);
          book.position.set(0.11, sy + bh / 2, -0.32 + b * 0.16);
          shelf.add(book);
        }
      }
      g.add(shelf);

      // Telescope standing near front-right corner of tech room
      const scope = new THREE.Group();
      scope.position.set(w - 0.8, floorY, 2.55);
      scope.rotation.y = -0.55;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const leg = kit.cyl(0.016, 0.014, 0.72, kit.mat(pal.wood, { roughness: 0.8 }), 8);
        leg.position.set(Math.cos(a) * 0.15, 0.33, Math.sin(a) * 0.15);
        leg.rotation.z = Math.cos(a) * 0.35;
        leg.rotation.x = -Math.sin(a) * 0.35;
        scope.add(leg);
      }
      const tube = kit.cyl(0.075, 0.055, 0.62, kit.mat(0x4a5d82, { roughness: 0.42, metalness: 0.3 }), 14);
      tube.position.set(0, 0.82, 0);
      tube.rotation.x = 0.95;
      scope.add(tube);
      const brass = kit.cyl(0.082, 0.082, 0.09, kit.mat(0xdba84b, { roughness: 0.35, metalness: 0.5 }), 14);
      brass.position.set(0, 0.98, 0.22);
      brass.rotation.x = 0.95;
      scope.add(brass);
      g.add(scope);
      break;
    }

    case "auditor": {
      // 3-drawer metal filing cabinet + analog wall clock
      const cab = new THREE.Group();
      cab.position.set(0.56, floorY, 1.85);
      const cabMat = kit.mat(shadeColor(accent, kit.isDark ? -0.14 : 0.12), { roughness: 0.58, metalness: 0.15 });
      const box = kit.rbox(0.54, 1.06, 0.64, cabMat, 0.025);
      box.position.y = 0.53;
      cab.add(box);
      const handleMat = kit.mat(0xd9a84c, { roughness: 0.4, metalness: 0.45 });
      for (let i = 0; i < 3; i++) {
        const dy = 0.22 + i * 0.31;
        const face = kit.rbox(0.03, 0.26, 0.56, kit.mat(shadeColor(accent, kit.isDark ? -0.06 : 0.18), { roughness: 0.62 }), 0.01, false);
        face.position.set(0.27, dy, 0);
        cab.add(face);
        const handle = kit.rbox(0.04, 0.03, 0.16, handleMat, 0.008, false);
        handle.position.set(0.295, dy + 0.03, 0);
        cab.add(handle);
      }
      g.add(cab);

      // Wall clock mounted on back wall
      const clock = new THREE.Group();
      clock.position.set(1.05, WALL_HEIGHT - 0.42, WALL_THICKNESS + 0.03);
      const bezel = kit.cyl(0.25, 0.25, 0.05, kit.mat(pal.woodDark, { roughness: 0.7 }), 24, false);
      bezel.rotation.x = Math.PI / 2;
      clock.add(bezel);
      const clockTex = kit.trackTexture(makeClockTexture(kit.isDark));
      const faceMat = kit.trackMaterial(new THREE.MeshStandardMaterial({ map: clockTex, roughness: 0.6 }));
      const dialGeo = kit.trackGeometry(new THREE.CircleGeometry(0.22, 24));
      const dial = new THREE.Mesh(dialGeo, faceMat);
      dial.position.z = 0.028;
      clock.add(dial);
      g.add(clock);
      break;
    }

    default:
      break;
  }

  return g;
}

/**
 * Builds the `bridge` non-agent Server Rack (with LED indicator bars) for the Manager Atrium corner.
 * Returns the root group and the LED mesh materials so Office can subtly blink them.
 */
export function buildBridgeRack(kit: BuildKit): { group: THREE.Group; leds: THREE.MeshStandardMaterial[] } {
  const g = new THREE.Group();
  const leds: THREE.MeshStandardMaterial[] = [];

  const body = kit.rbox(0.76, 1.48, 0.66, kit.mat(0x283042, { roughness: 0.52, metalness: 0.22 }), 0.04);
  body.position.y = 0.74;
  g.add(body);

  // Top vent cap
  const cap = kit.rbox(0.8, 0.06, 0.7, kit.mat(0x3a455e, { roughness: 0.5 }), 0.02);
  cap.position.y = 1.49;
  g.add(cap);

  // 5 server blade faces + glowing LED indicators
  const ledColors = [0x34d399, 0x38bdf8, 0x34d399, 0x60a5fa, 0xfbbf24];
  for (let i = 0; i < 5; i++) {
    const y = 0.32 + i * 0.24;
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

/**
 * Builds the `info` non-agent Library Bookshelf for the Manager Atrium corner.
 */
export function buildInfoBookshelf(kit: BuildKit): THREE.Group {
  const { pal } = kit;
  const g = new THREE.Group();

  const back = kit.rbox(1.02, 1.48, 0.08, kit.mat(pal.woodDark, { roughness: 0.82 }), 0.02);
  back.position.set(0, 0.74, -0.2);
  g.add(back);

  for (const sx of [-0.48, 0.48]) {
    const side = kit.rbox(0.08, 1.48, 0.46, kit.mat(pal.wood, { roughness: 0.78 }), 0.02);
    side.position.set(sx, 0.74, 0);
    g.add(side);
  }

  const bookPalette = [0xe0735a, 0x4f86d9, 0xd99a1e, 0x8b6fd6, 0x4fa67c, 0xd47a92];
  for (let row = 0; row < 4; row++) {
    const sy = 0.14 + row * 0.34;
    const plank = kit.rbox(0.96, 0.045, 0.44, kit.mat(pal.wood, { roughness: 0.78 }), 0.012);
    plank.position.set(0, sy, 0);
    g.add(plank);

    if (row < 3) {
      for (let b = 0; b < 6; b++) {
        const bh = 0.21 + ((row * 3 + b) % 3) * 0.032;
        const bw = 0.1 + ((row + b) % 2) * 0.025;
        const book = kit.rbox(bw, bh, 0.28, kit.mat(bookPalette[(row * 5 + b) % bookPalette.length], { roughness: 0.8 }), 0.01);
        book.position.set(-0.36 + b * 0.142, sy + 0.022 + bh / 2, 0.02);
        g.add(book);
      }
    }
  }

  const crown = kit.rbox(1.08, 0.06, 0.5, kit.mat(pal.woodDark, { roughness: 0.76 }), 0.02);
  crown.position.set(0, 1.49, 0);
  g.add(crown);

  return g;
}
