/**
 * Shared geometry/material pool and modular low-poly furniture builders for Office v4.
 * All geometries, materials, and textures registered in BuildKit are disposed cleanly on teardown.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { makeAoTexture, shadeColor, type OfficePalette } from "../palette";

export type MatExtra = {
  flat?: boolean;
  emissive?: number;
  emissiveIntensity?: number;
  opacity?: number;
  roughness?: number;
  metalness?: number;
  side?: THREE.Side;
};

export class BuildKit {
  private matCache = new Map<string, THREE.MeshStandardMaterial>();
  private geoCache = new Map<string, THREE.BufferGeometry>();
  private ownedMats = new Set<THREE.Material>();
  private ownedGeos = new Set<THREE.BufferGeometry>();
  private ownedTex = new Set<THREE.Texture>();
  private aoTex: THREE.CanvasTexture | null = null;
  private aoMat: THREE.MeshBasicMaterial | null = null;

  constructor(public pal: OfficePalette, public isDark: boolean) {}

  trackTexture<T extends THREE.Texture>(t: T): T {
    this.ownedTex.add(t);
    return t;
  }

  trackMaterial<T extends THREE.Material>(m: T): T {
    this.ownedMats.add(m);
    return m;
  }

  trackGeometry<T extends THREE.BufferGeometry>(g: T): T {
    this.ownedGeos.add(g);
    return g;
  }

  mat(color: number, extra: MatExtra = {}): THREE.MeshStandardMaterial {
    const rough = extra.roughness ?? 0.85;
    const metal = extra.metalness ?? 0;
    const op = extra.opacity ?? 1;
    const key = `${color}|${extra.flat ? 1 : 0}|${extra.emissive ?? ""}|${extra.emissiveIntensity ?? 1}|${op}|${rough}|${metal}|${extra.side ?? 0}`;
    let m = this.matCache.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color,
        roughness: rough,
        metalness: metal,
        flatShading: !!extra.flat,
        emissive: extra.emissive ?? 0x000000,
        emissiveIntensity: extra.emissiveIntensity ?? 1,
        transparent: op < 1,
        opacity: op,
        side: extra.side ?? THREE.FrontSide,
      });
      this.matCache.set(key, m);
      this.ownedMats.add(m);
    }
    return m;
  }

  rboxGeo(w: number, h: number, d: number, r = 0.04, seg = 2): THREE.BufferGeometry {
    const radius = Math.min(r, w / 2, h / 2, d / 2);
    const key = `rb:${w.toFixed(3)}:${h.toFixed(3)}:${d.toFixed(3)}:${radius.toFixed(3)}:${seg}`;
    let g = this.geoCache.get(key);
    if (!g) {
      g = new RoundedBoxGeometry(w, h, d, seg, radius);
      this.geoCache.set(key, g);
      this.ownedGeos.add(g);
    }
    return g;
  }

  cylGeo(rt: number, rb: number, h: number, seg = 16): THREE.BufferGeometry {
    const key = `cy:${rt.toFixed(3)}:${rb.toFixed(3)}:${h.toFixed(3)}:${seg}`;
    let g = this.geoCache.get(key);
    if (!g) {
      g = new THREE.CylinderGeometry(rt, rb, h, seg);
      this.geoCache.set(key, g);
      this.ownedGeos.add(g);
    }
    return g;
  }

  sphGeo(r: number, seg = 16): THREE.BufferGeometry {
    const key = `sp:${r.toFixed(3)}:${seg}`;
    let g = this.geoCache.get(key);
    if (!g) {
      g = new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7));
      this.geoCache.set(key, g);
      this.ownedGeos.add(g);
    }
    return g;
  }

  planeGeo(w: number, h: number): THREE.BufferGeometry {
    const key = `pl:${w.toFixed(3)}:${h.toFixed(3)}`;
    let g = this.geoCache.get(key);
    if (!g) {
      g = new THREE.PlaneGeometry(w, h);
      this.geoCache.set(key, g);
      this.ownedGeos.add(g);
    }
    return g;
  }

  rbox(w: number, h: number, d: number, m: THREE.Material, r = 0.04, cast = true): THREE.Mesh {
    const mesh = new THREE.Mesh(this.rboxGeo(w, h, d, r), m);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    return mesh;
  }

  cyl(rt: number, rb: number, h: number, m: THREE.Material, seg = 16, cast = true): THREE.Mesh {
    const mesh = new THREE.Mesh(this.cylGeo(rt, rb, h, seg), m);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    return mesh;
  }

  sph(r: number, m: THREE.Material, s: [number, number, number] = [1, 1, 1], seg = 16): THREE.Mesh {
    const mesh = new THREE.Mesh(this.sphGeo(r, seg), m);
    mesh.scale.set(...s);
    mesh.castShadow = true;
    return mesh;
  }

  /** Shared wall-floor ambient occlusion decal material. */
  aoStrip(length: number, width = 0.36): THREE.Mesh {
    if (!this.aoTex) {
      this.aoTex = this.trackTexture(makeAoTexture(this.pal));
      this.aoMat = this.trackMaterial(
        new THREE.MeshBasicMaterial({
          map: this.aoTex,
          transparent: true,
          opacity: this.pal.aoOpacity,
          depthWrite: false,
        }),
      );
    }
    const mesh = new THREE.Mesh(this.planeGeo(length, width), this.aoMat!);
    mesh.rotation.x = -Math.PI / 2;
    mesh.receiveShadow = false;
    return mesh;
  }

  dispose(): void {
    for (const g of this.ownedGeos) g.dispose();
    for (const m of this.ownedMats) m.dispose();
    for (const t of this.ownedTex) t.dispose();
    this.ownedGeos.clear();
    this.ownedMats.clear();
    this.ownedTex.clear();
    this.matCache.clear();
    this.geoCache.clear();
    this.aoTex = null;
    this.aoMat = null;
  }
}

// ------------------------------------------------------------------ reusable furniture builders

export function makePlant(kit: BuildKit, scale = 1, variant = 0): THREE.Group {
  const { pal } = kit;
  const g = new THREE.Group();
  const pot = kit.cyl(0.21, 0.15, 0.3, kit.mat(pal.terracotta, { roughness: 0.88 }), 14);
  pot.position.y = 0.15;
  g.add(pot);

  const rim = kit.cyl(0.23, 0.22, 0.05, kit.mat(shadeColor(pal.terracotta, -0.06), { roughness: 0.86 }), 14);
  rim.position.y = 0.29;
  g.add(rim);

  const soil = kit.cyl(0.19, 0.19, 0.03, kit.mat(pal.woodDark, { roughness: 0.95 }), 12, false);
  soil.position.y = 0.285;
  g.add(soil);

  const trunk = kit.cyl(0.032, 0.045, 0.44, kit.mat(pal.woodDark, { roughness: 0.92 }), 8);
  trunk.position.y = 0.5;
  g.add(trunk);

  const clusters: [number, number, number, number][] =
    variant % 2 === 0
      ? [
          [0, 0.92, 0, 0.3],
          [0.14, 0.76, 0.08, 0.22],
          [-0.13, 0.8, -0.06, 0.21],
          [0.02, 1.14, -0.03, 0.2],
        ]
      : [
          [0, 0.82, 0, 0.28],
          [0.16, 0.68, -0.06, 0.22],
          [-0.14, 0.7, 0.1, 0.2],
          [0.04, 1.04, 0.05, 0.23],
          [-0.06, 1.18, -0.05, 0.16],
        ];

  clusters.forEach(([x, y, z, r], i) => {
    const geo = kit.trackGeometry(new THREE.IcosahedronGeometry(r, 0));
    const leaf = new THREE.Mesh(geo, kit.mat(pal.foliage[i % 3], { flat: true, roughness: 0.84 }));
    leaf.position.set(x, y, z);
    leaf.rotation.set(i * 0.9, i * 1.6, i * 0.4);
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    g.add(leaf);
  });

  g.scale.setScalar(scale);
  return g;
}

export function makeWallFrame(kit: BuildKit, accent: number, wide = false): THREE.Group {
  const { pal } = kit;
  const g = new THREE.Group();
  const fw = wide ? 0.68 : 0.46;
  const fh = wide ? 0.5 : 0.58;
  g.add(kit.rbox(fw, fh, 0.04, kit.mat(pal.woodDark, { roughness: 0.78 }), 0.012, false));

  const matBoard = new THREE.Mesh(kit.planeGeo(fw - 0.08, fh - 0.08), kit.mat(pal.offWhite, { roughness: 0.92 }));
  matBoard.position.z = 0.021;
  g.add(matBoard);

  const art = new THREE.Mesh(
    kit.planeGeo(fw - 0.15, fh - 0.16),
    kit.mat(shadeColor(accent, kit.isDark ? -0.05 : 0.16), { roughness: 0.9 }),
  );
  art.position.z = 0.023;
  g.add(art);

  const sunGeo = kit.trackGeometry(new THREE.CircleGeometry(0.075, 16));
  const sun = new THREE.Mesh(sunGeo, kit.mat(shadeColor(accent, -0.18), { roughness: 0.85 }));
  sun.position.set(0.05, 0.05, 0.025);
  g.add(sun);

  return g;
}

export type DeskBuild = {
  group: THREE.Group;
  screenMat: THREE.MeshStandardMaterial;
};

/**
 * Builds a main-room or executive desk facing +Z (person sits on +Z side looking toward -Z/back wall).
 */
export function makeMainDesk(
  kit: BuildKit,
  opts: { width: number; accent: number; dualMonitor?: boolean; executive?: boolean },
): DeskBuild {
  const { pal } = kit;
  const { width, accent, dualMonitor = false, executive = false } = opts;
  const g = new THREE.Group();
  const depth = executive ? 0.96 : 0.82;
  const topY = 0.76;

  // Tabletop
  const top = kit.rbox(width, 0.075, depth, kit.mat(executive ? pal.woodLight : pal.wood, { roughness: 0.76 }), 0.028);
  top.position.y = topY;
  g.add(top);

  // Modesty apron under tabletop
  const apron = kit.rbox(width - 0.24, 0.12, 0.04, kit.mat(pal.woodDark, { roughness: 0.84 }), 0.01, false);
  apron.position.set(0, topY - 0.09, -depth / 2 + 0.14);
  g.add(apron);

  // Four legs
  const lx = width / 2 - 0.12;
  const lz = depth / 2 - 0.1;
  for (const [x, z] of [
    [-lx, -lz],
    [lx, -lz],
    [-lx, lz],
    [lx, lz],
  ]) {
    const leg = kit.cyl(0.032, 0.026, topY - 0.04, kit.mat(pal.woodDark, { roughness: 0.82 }), 10);
    leg.position.set(x, (topY - 0.04) / 2, z);
    g.add(leg);
  }

  // Desk mat
  const matColor = executive ? 0xd98a42 : kit.isDark ? 0x30394c : 0x524a44;
  const deskMat = kit.rbox(Math.min(1.05, width * 0.56), 0.01, 0.44, kit.mat(matColor, { roughness: 0.92 }), 0.008, false);
  deskMat.position.set(0, topY + 0.042, 0.04);
  g.add(deskMat);

  // Screen material (unique per room so phase 3 can pulse/glow independently)
  const screenMat = kit.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x1d2534,
      emissive: 0x74d8c8,
      emissiveIntensity: kit.isDark ? 0.16 : 0.04,
      roughness: 0.35,
    }),
  );

  // Laptop (centered, lid facing +Z towards the seated agent)
  const metalM = kit.mat(pal.metal, { roughness: 0.46, metalness: 0.22 });
  const lbase = kit.rbox(0.52, 0.026, 0.35, metalM, 0.012);
  lbase.position.set(dualMonitor ? 0.16 : 0, topY + 0.056, 0.02);
  g.add(lbase);

  const lid = new THREE.Group();
  lid.position.set(dualMonitor ? 0.16 : 0, topY + 0.068, -0.14);
  lid.rotation.x = -0.24;
  const lback = kit.rbox(0.52, 0.34, 0.022, metalM, 0.012);
  lback.position.y = 0.17;
  lid.add(lback);
  const screen = new THREE.Mesh(kit.planeGeo(0.46, 0.28), screenMat);
  screen.position.set(0, 0.17, 0.013);
  lid.add(screen);
  g.add(lid);

  // Engineering dual side monitor
  if (dualMonitor) {
    const mon = new THREE.Group();
    mon.position.set(-0.46, topY + 0.04, -0.06);
    mon.rotation.y = 0.32;
    const foot = kit.rbox(0.2, 0.02, 0.14, kit.mat(pal.charcoal, { roughness: 0.65 }), 0.008, false);
    foot.position.y = 0.01;
    mon.add(foot);
    const stem = kit.cyl(0.02, 0.024, 0.22, kit.mat(pal.charcoal, { roughness: 0.6 }), 8);
    stem.position.y = 0.12;
    mon.add(stem);
    const panel = kit.rbox(0.5, 0.34, 0.028, kit.mat(pal.charcoal, { roughness: 0.55 }), 0.012);
    panel.position.y = 0.31;
    mon.add(panel);
    const glass = new THREE.Mesh(kit.planeGeo(0.45, 0.28), screenMat);
    glass.position.set(0, 0.31, 0.016);
    mon.add(glass);
    g.add(mon);
  }

  // Desk lamp on right corner
  const lampX = width / 2 - 0.26;
  const lampZ = -depth / 2 + 0.22;
  const lBase = kit.cyl(0.085, 0.1, 0.028, kit.mat(pal.charcoal, { roughness: 0.6 }), 12);
  lBase.position.set(lampX, topY + 0.052, lampZ);
  g.add(lBase);
  const lArm = kit.cyl(0.014, 0.014, 0.34, kit.mat(pal.charcoal, { roughness: 0.6 }), 8);
  lArm.position.set(lampX, topY + 0.22, lampZ);
  g.add(lArm);
  const shadeGeo = kit.trackGeometry(new THREE.ConeGeometry(0.115, 0.13, 14, 1, true));
  const lShade = new THREE.Mesh(
    shadeGeo,
    kit.mat(pal.lampShade, {
      emissive: pal.lampEmissive,
      emissiveIntensity: pal.lampIntensity,
      roughness: 0.45,
      side: THREE.DoubleSide,
    }),
  );
  lShade.position.set(lampX, topY + 0.4, lampZ);
  g.add(lShade);

  // Ceramic mug
  const mug = kit.cyl(0.05, 0.045, 0.1, kit.mat(shadeColor(accent, 0.14), { roughness: 0.65 }), 12);
  mug.position.set(width / 2 - 0.3, topY + 0.088, 0.18);
  g.add(mug);

  return { group: g, screenMat };
}

/** Ergonomic swivel office chair facing -Z (towards the desk). */
export function makeChair(kit: BuildKit, accent: number): THREE.Group {
  const { pal } = kit;
  const g = new THREE.Group();
  const fabric = kit.mat(shadeColor(accent, kit.isDark ? -0.1 : -0.04), { roughness: 0.88 });
  const baseMat = kit.mat(pal.charcoal, { roughness: 0.65 });

  const seat = kit.rbox(0.58, 0.075, 0.52, fabric, 0.036);
  seat.position.y = 0.44;
  g.add(seat);

  const back = kit.rbox(0.56, 0.52, 0.07, fabric, 0.035);
  back.position.set(0, 0.74, 0.24);
  g.add(back);

  const post = kit.cyl(0.036, 0.036, 0.36, baseMat, 8);
  post.position.y = 0.24;
  g.add(post);

  const foot = kit.cyl(0.24, 0.26, 0.04, baseMat, 14, false);
  foot.position.y = 0.05;
  g.add(foot);

  return g;
}

/** Plush dog bed (donut bolster + cream cushion). */
export function makeDogBed(kit: BuildKit, accent: number, scale = 1): THREE.Group {
  const { pal } = kit;
  const g = new THREE.Group();
  const bolsterGeo = kit.trackGeometry(new THREE.TorusGeometry(0.42, 0.135, 12, 24));
  const bolster = new THREE.Mesh(bolsterGeo, kit.mat(shadeColor(accent, kit.isDark ? -0.14 : 0.06), { roughness: 0.92 }));
  bolster.rotation.x = -Math.PI / 2;
  bolster.position.y = 0.14;
  bolster.castShadow = true;
  bolster.receiveShadow = true;
  g.add(bolster);

  const cushion = kit.cyl(0.38, 0.4, 0.1, kit.mat(pal.cream, { roughness: 0.94 }), 20, false);
  cushion.position.y = 0.08;
  g.add(cushion);

  g.scale.setScalar(scale);
  return g;
}
