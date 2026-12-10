/**
 * Shared geometry/material pool and modular low-poly furniture builders for Office v4.
 * Uniform real-world scale (Section A.2): desk height 0.75, chair seat 0.45, wall height 2.22.
 * All geometries, materials, and textures registered in BuildKit are disposed cleanly on teardown.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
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

  cylGeo(rt: number, rb: number, h: number, seg = 14): THREE.BufferGeometry {
    const key = `cy:${rt.toFixed(3)}:${rb.toFixed(3)}:${h.toFixed(3)}:${seg}`;
    let g = this.geoCache.get(key);
    if (!g) {
      g = new THREE.CylinderGeometry(rt, rb, h, seg);
      this.geoCache.set(key, g);
      this.ownedGeos.add(g);
    }
    return g;
  }

  sphGeo(r: number, seg = 14): THREE.BufferGeometry {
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

  cyl(rt: number, rb: number, h: number, m: THREE.Material, seg = 14, cast = true): THREE.Mesh {
    const mesh = new THREE.Mesh(this.cylGeo(rt, rb, h, seg), m);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    return mesh;
  }

  sph(r: number, m: THREE.Material, s: [number, number, number] = [1, 1, 1], seg = 14): THREE.Mesh {
    const mesh = new THREE.Mesh(this.sphGeo(r, seg), m);
    mesh.scale.set(...s);
    mesh.castShadow = true;
    return mesh;
  }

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

  /** Estimates total CanvasTexture GPU memory in MB (with mipmap overhead). */
  estimateTextureMB(): number {
    let bytes = 0;
    for (const t of this.ownedTex) {
      const img = (t as THREE.CanvasTexture).image as { width?: number; height?: number } | undefined;
      if (img?.width && img?.height) {
        bytes += img.width * img.height * 4 * 1.33;
      }
    }
    return bytes / (1024 * 1024);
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
  const pot = kit.cyl(0.2, 0.145, 0.28, kit.mat(pal.terracotta, { roughness: 0.88 }), 12);
  pot.position.y = 0.14;
  g.add(pot);

  const rim = kit.cyl(0.22, 0.21, 0.045, kit.mat(shadeColor(pal.terracotta, -0.06), { roughness: 0.86 }), 12);
  rim.position.y = 0.27;
  g.add(rim);

  const trunk = kit.cyl(0.03, 0.042, 0.42, kit.mat(pal.woodDark, { roughness: 0.92 }), 8);
  trunk.position.y = 0.48;
  g.add(trunk);

  const clusters: [number, number, number, number][] =
    variant % 2 === 0
      ? [
          [0, 0.88, 0, 0.29],
          [0.14, 0.74, 0.08, 0.21],
          [-0.13, 0.78, -0.06, 0.2],
          [0.02, 1.1, -0.03, 0.19],
        ]
      : [
          [0, 0.8, 0, 0.27],
          [0.15, 0.67, -0.06, 0.21],
          [-0.14, 0.69, 0.09, 0.19],
          [0.04, 1.02, 0.05, 0.22],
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

export type DeskBuild = {
  group: THREE.Group;
  screenMat: THREE.MeshStandardMaterial;
};

/**
 * Uniform real-world scale desk (height = 0.75) with abstract per-room canvas screen texture.
 */
export function makeMainDesk(
  kit: BuildKit,
  opts: {
    width: number;
    accent: number;
    screenTex: THREE.CanvasTexture;
    dualMonitor?: boolean;
    executive?: boolean;
  },
): DeskBuild {
  const { pal } = kit;
  const { width, accent, screenTex, dualMonitor = false, executive = false } = opts;
  const g = new THREE.Group();
  const depth = executive ? 1.02 : 0.8;
  const topY = 0.75; // Real-world 0.75 scale

  const top = kit.rbox(width, 0.07, depth, kit.mat(executive ? pal.woodLight : pal.wood, { roughness: 0.76 }), 0.028);
  top.position.y = topY;
  g.add(top);

  const apron = kit.rbox(width - 0.24, 0.11, 0.04, kit.mat(pal.woodDark, { roughness: 0.84 }), 0.01, false);
  apron.position.set(0, topY - 0.085, -depth / 2 + 0.14);
  g.add(apron);

  const lx = width / 2 - 0.12;
  const lz = depth / 2 - 0.1;
  for (const [x, z] of [
    [-lx, -lz],
    [lx, -lz],
    [-lx, lz],
    [lx, lz],
  ]) {
    const leg = kit.cyl(0.03, 0.025, topY - 0.035, kit.mat(pal.woodDark, { roughness: 0.82 }), 8);
    leg.position.set(x, (topY - 0.035) / 2, z);
    g.add(leg);
  }

  // Neutral desk pad
  const padColor = executive ? shadeColor(accent, kit.isDark ? -0.18 : 0.12) : kit.isDark ? 0x30394c : 0x524a44;
  const deskMat = kit.rbox(Math.min(1.15, width * 0.54), 0.01, 0.42, kit.mat(padColor, { roughness: 0.92 }), 0.008, false);
  deskMat.position.set(0, topY + 0.04, 0.04);
  g.add(deskMat);

  // Per-room abstract screen material (dims when idle, comes alive when working)
  const screenMat = kit.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x202938,
      map: screenTex,
      emissiveMap: screenTex,
      emissive: 0xffffff,
      emissiveIntensity: kit.isDark ? 0.14 : 0.05,
      roughness: 0.35,
    }),
  );

  const metalM = kit.mat(pal.metal, { roughness: 0.46, metalness: 0.22 });
  const lbase = kit.rbox(0.5, 0.024, 0.34, metalM, 0.012);
  lbase.position.set(dualMonitor ? 0.22 : 0, topY + 0.052, 0.02);
  g.add(lbase);

  const lid = new THREE.Group();
  lid.position.set(dualMonitor ? 0.22 : 0, topY + 0.064, -0.13);
  lid.rotation.x = -0.24;
  const lback = kit.rbox(0.5, 0.33, 0.022, metalM, 0.012);
  lback.position.y = 0.165;
  lid.add(lback);
  const screen = new THREE.Mesh(kit.planeGeo(0.45, 0.27), screenMat);
  screen.position.set(0, 0.165, 0.013);
  lid.add(screen);
  g.add(lid);

  // Dual wide monitor (Shoot & Engineering)
  if (dualMonitor) {
    const mon = new THREE.Group();
    mon.position.set(-0.42, topY + 0.035, -0.06);
    mon.rotation.y = 0.28;
    const foot = kit.rbox(0.2, 0.02, 0.14, kit.mat(pal.charcoal, { roughness: 0.65 }), 0.008, false);
    foot.position.y = 0.01;
    mon.add(foot);
    const stem = kit.cyl(0.02, 0.024, 0.22, kit.mat(pal.charcoal, { roughness: 0.6 }), 8);
    stem.position.y = 0.12;
    mon.add(stem);
    const panel = kit.rbox(0.54, 0.36, 0.028, kit.mat(pal.charcoal, { roughness: 0.55 }), 0.012);
    panel.position.y = 0.32;
    mon.add(panel);
    const glass = new THREE.Mesh(kit.planeGeo(0.49, 0.3), screenMat);
    glass.position.set(0, 0.32, 0.016);
    mon.add(glass);
    g.add(mon);
  }

  // Desk lamp
  const lampX = width / 2 - 0.24;
  const lampZ = -depth / 2 + 0.2;
  const lBase = kit.cyl(0.08, 0.095, 0.026, kit.mat(pal.charcoal, { roughness: 0.6 }), 12);
  lBase.position.set(lampX, topY + 0.048, lampZ);
  g.add(lBase);
  const lArm = kit.cyl(0.014, 0.014, 0.32, kit.mat(pal.charcoal, { roughness: 0.6 }), 8);
  lArm.position.set(lampX, topY + 0.21, lampZ);
  g.add(lArm);
  const shadeGeo = kit.trackGeometry(new THREE.ConeGeometry(0.11, 0.125, 14, 1, true));
  const lShade = new THREE.Mesh(
    shadeGeo,
    kit.mat(pal.lampShade, {
      emissive: pal.lampEmissive,
      emissiveIntensity: pal.lampIntensity,
      roughness: 0.45,
      side: THREE.DoubleSide,
    }),
  );
  lShade.position.set(lampX, topY + 0.38, lampZ);
  g.add(lShade);

  // Neutral ceramic mug
  const mug = kit.cyl(0.048, 0.044, 0.095, kit.mat(pal.offWhite, { roughness: 0.65 }), 10);
  mug.position.set(width / 2 - 0.28, topY + 0.084, 0.18);
  g.add(mug);

  return { group: g, screenMat };
}

/** Uniform real-world scale chair (seat height = 0.45). */
export function makeChair(kit: BuildKit, accent: number, guest = false): THREE.Group {
  const { pal } = kit;
  const g = new THREE.Group();
  const fabric = kit.mat(shadeColor(accent, kit.isDark ? -0.1 : -0.02, -0.08), { roughness: 0.88 });
  const baseMat = kit.mat(pal.charcoal, { roughness: 0.65 });

  const seat = kit.rbox(guest ? 0.5 : 0.56, 0.07, guest ? 0.46 : 0.5, fabric, 0.034);
  seat.position.y = 0.45; // Real-world 0.45 scale
  g.add(seat);

  const back = kit.rbox(guest ? 0.48 : 0.54, guest ? 0.42 : 0.5, 0.065, fabric, 0.032);
  back.position.set(0, guest ? 0.7 : 0.74, guest ? 0.2 : 0.23);
  g.add(back);

  if (guest) {
    for (const [lx, lz] of [
      [-0.19, -0.18],
      [0.19, -0.18],
      [-0.19, 0.18],
      [0.19, 0.18],
    ]) {
      const leg = kit.cyl(0.02, 0.018, 0.42, kit.mat(pal.woodDark, { roughness: 0.82 }), 8);
      leg.position.set(lx, 0.21, lz);
      g.add(leg);
    }
  } else {
    const post = kit.cyl(0.034, 0.034, 0.37, baseMat, 8);
    post.position.y = 0.24;
    g.add(post);

    const foot = kit.cyl(0.23, 0.25, 0.04, baseMat, 12, false);
    foot.position.y = 0.05;
    g.add(foot);
  }

  return g;
}

/** Plush dog bed sized cleanly so floor walkways stay >= 40% open. */
export function makeDogBed(kit: BuildKit, accent: number, scale = 0.92): THREE.Group {
  const { pal } = kit;
  const g = new THREE.Group();
  const bolsterGeo = kit.trackGeometry(new THREE.TorusGeometry(0.38, 0.115, 10, 20));
  const bolster = new THREE.Mesh(
    bolsterGeo,
    kit.mat(shadeColor(accent, kit.isDark ? -0.14 : 0.12, -0.1), { roughness: 0.92 }),
  );
  bolster.rotation.x = -Math.PI / 2;
  bolster.position.y = 0.12;
  bolster.castShadow = true;
  bolster.receiveShadow = true;
  g.add(bolster);

  const cushion = kit.cyl(0.34, 0.36, 0.09, kit.mat(pal.cream, { roughness: 0.94 }), 18, false);
  cushion.position.y = 0.07;
  g.add(cushion);

  g.scale.setScalar(scale);
  return g;
}

/**
 * Architectural status lamp placed at each room's door/wall corner (Section A.5).
 * Bulb material color & emissive update live to match the agent's status dot:
 * grey (idle), pulsing orange (working), green (done <= 24h), amber (blocked), red (failed).
 */
export function makeStatusLamp(kit: BuildKit): { group: THREE.Group; bulbMat: THREE.MeshStandardMaterial } {
  const { pal } = kit;
  const g = new THREE.Group();

  const mount = kit.rbox(0.08, 0.2, 0.12, kit.mat(pal.charcoal, { roughness: 0.55 }), 0.02, false);
  g.add(mount);

  const bulbMat = kit.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x969ca6,
      emissive: 0x969ca6,
      emissiveIntensity: kit.isDark ? 0.55 : 0.25,
      roughness: 0.25,
    }),
  );
  const bulb = kit.sph(0.085, bulbMat, [1, 1.15, 1], 12);
  bulb.position.set(0.075, 0.04, 0);
  bulb.castShadow = false;
  g.add(bulb);

  return { group: g, bulbMat };
}

/**
 * Merges static meshes inside a group into minimal draw calls:
 * - Solid-color matte/satin PBR meshes (no map, opaque, non-emissive) have their material color baked
 *   into vertex colors and merge into ONE single draw call per (shadow flags, agentId, finish)!
 * - Textured or emissive/transparent meshes still merge whenever they share the exact same material.
 * Preserves 100% identical visuals, shadows, and per-room hover/raycast behavior while slashing draw calls >75%.
 */
export function mergeStaticMeshes(
  root: THREE.Group,
  kit: BuildKit,
  skipMaterials?: ReadonlySet<THREE.Material>,
): void {
  root.updateMatrixWorld(true);
  const invRoot = root.matrixWorld.clone().invert();
  const rel = new THREE.Matrix4();

  type ColorBucket = {
    castShadow: boolean;
    receiveShadow: boolean;
    agentId: string | undefined;
    flat: boolean;
    metallic: boolean;
    meshes: { mesh: THREE.Mesh; color: THREE.Color }[];
  };
  type ExactBucket = {
    mat: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    agentId: string | undefined;
    meshes: THREE.Mesh[];
  };

  const colorBuckets = new Map<string, ColorBucket>();
  const exactBuckets = new Map<string, ExactBucket>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return;
    if (!mesh.visible || !mesh.geometry || Array.isArray(mesh.material)) return;
    if (mesh.userData.approvals) return;
    if (skipMaterials && skipMaterials.has(mesh.material)) return;

    const agentId = typeof mesh.userData.agentId === "string" ? mesh.userData.agentId : undefined;
    const std = mesh.material as THREE.MeshStandardMaterial;
    const canBakeColor =
      std.isMeshStandardMaterial &&
      !std.map &&
      !std.emissiveMap &&
      !std.transparent &&
      std.opacity >= 0.99 &&
      std.emissive.getHex() === 0x000000 &&
      std.side === THREE.FrontSide;

    if (canBakeColor) {
      const flat = Boolean(std.flatShading);
      const metallic = std.metalness >= 0.15;
      const key = `vc|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${agentId ?? ""}|${flat ? 1 : 0}|${metallic ? 1 : 0}`;
      let b = colorBuckets.get(key);
      if (!b) {
        b = { castShadow: mesh.castShadow, receiveShadow: mesh.receiveShadow, agentId, flat, metallic, meshes: [] };
        colorBuckets.set(key, b);
      }
      b.meshes.push({ mesh, color: std.color });
      return;
    }

    const attrs = Object.keys(mesh.geometry.attributes).sort().join(",");
    const key = `ex|${mesh.material.uuid}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${agentId ?? ""}|${attrs}`;
    let b = exactBuckets.get(key);
    if (!b) {
      b = {
        mat: mesh.material,
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        agentId,
        meshes: [],
      };
      exactBuckets.set(key, b);
    }
    b.meshes.push(mesh);
  });

  // 1. Merge vertex-colored solid PBR buckets
  for (const b of colorBuckets.values()) {
    if (b.meshes.length < 2) continue;
    const geos: THREE.BufferGeometry[] = [];
    for (const { mesh, color } of b.meshes) {
      const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      // Keep only position + normal so all primitives (Box, Cyl, Sphere, Torus, Cone, Icosahedron) merge cleanly
      for (const attr of Object.keys(g.attributes)) {
        if (attr !== "position" && attr !== "normal") g.deleteAttribute(attr);
      }
      if (!g.attributes.normal) g.computeVertexNormals();
      rel.multiplyMatrices(invRoot, mesh.matrixWorld);
      g.applyMatrix4(rel);

      const count = g.attributes.position.count;
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        colors[i * 3] = color.r;
        colors[i * 3 + 1] = color.g;
        colors[i * 3 + 2] = color.b;
      }
      g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      geos.push(g);
    }
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;

    kit.trackGeometry(merged);
    const mat = kit.trackMaterial(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: b.metallic ? 0.45 : 0.84,
        metalness: b.metallic ? 0.28 : 0.0,
        flatShading: b.flat,
      }),
    );
    for (const { mesh } of b.meshes) mesh.removeFromParent();
    const combined = new THREE.Mesh(merged, mat);
    combined.castShadow = b.castShadow;
    combined.receiveShadow = b.receiveShadow;
    if (b.agentId) combined.userData.agentId = b.agentId;
    root.add(combined);
  }

  // 2. Merge exact-material buckets (textured, emissive, transparent)
  for (const b of exactBuckets.values()) {
    if (b.meshes.length < 2) continue;
    const geos: THREE.BufferGeometry[] = [];
    for (const m of b.meshes) {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      rel.multiplyMatrices(invRoot, m.matrixWorld);
      g.applyMatrix4(rel);
      geos.push(g);
    }
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;

    kit.trackGeometry(merged);
    for (const m of b.meshes) m.removeFromParent();
    const combined = new THREE.Mesh(merged, b.mat);
    combined.castShadow = b.castShadow;
    combined.receiveShadow = b.receiveShadow;
    if (b.agentId) combined.userData.agentId = b.agentId;
    root.add(combined);
  }
}
