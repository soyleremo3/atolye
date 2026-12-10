/**
 * Shared low-poly articulated dog character system for Office v4.
 *
 * Performance architecture:
 * - Every dog has a full articulated Object3D rig (root -> body -> head -> ears/eyes, tail, pawL/pawR, blobShadow).
 * - All dogs render through a SINGLE shared set of InstancedMeshes (~13 draw calls total for ALL 21 dogs!).
 * - Zero real shadows cast by dogs (castShadow = false); soft radial gradient blob shadow underneath.
 * - Collar + provider tag color: Claude = orange (#e8603c), Google = blue (#4f7be0), None = grey (#9aa0a6).
 * - Scales: main = 1.0 (manager = 1.12), side = 0.8.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { AgentSlot } from "../layout";
import { makeCanvasTexture } from "../palette";
import type { OfficeAgent } from "../types";
import type { DogFrame } from "./brain";

const PROVIDER_PALETTE = {
  claude: {
    coat: 0xe39a4f,
    belly: 0xfbe5c8,
    dark: 0xa65e29,
    collar: 0xe8603c,
    tag: 0xff8a4c,
  },
  google: {
    coat: 0x8ea4c2,
    belly: 0xf0f4fa,
    dark: 0x4c5f7a,
    collar: 0x4f7be0,
    tag: 0x6ea3ff,
  },
  none: {
    coat: 0xc9bfae,
    belly: 0xf5f0e6,
    dark: 0x8a8070,
    collar: 0x9aa0a6,
    tag: 0xd9c27e,
  },
} as const;

type DogRigEntry = {
  id: string;
  slot: AgentSlot;
  provider: OfficeAgent["provider"];
  scale: number;
  root: THREE.Object3D;
  body: THREE.Object3D;
  head: THREE.Object3D;
  earL: THREE.Object3D;
  earR: THREE.Object3D;
  tail: THREE.Object3D;
  pawL: THREE.Object3D;
  pawR: THREE.Object3D;
  eyesOpenNode: THREE.Object3D;
  eyesShutNode: THREE.Object3D;
  shadowNode: THREE.Object3D;
  visible: boolean;
};

/** Helper to normalize & bake vertex colors into a merged sub-assembly geometry. */
function buildPartGeo(parts: { geo: THREE.BufferGeometry; pos?: [number, number, number]; rot?: [number, number, number]; scale?: [number, number, number]; color?: number }[]): THREE.BufferGeometry {
  const list: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const c = new THREE.Color();

  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    part.geo.dispose();
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== "position" && attr !== "normal") g.deleteAttribute(attr);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    p.set(...(part.pos ?? [0, 0, 0]));
    e.set(...(part.rot ?? [0, 0, 0]));
    q.setFromEuler(e);
    s.set(...(part.scale ?? [1, 1, 1]));
    m.compose(p, q, s);
    g.applyMatrix4(m);

    if (part.color !== undefined) {
      c.setHex(part.color);
      const count = g.attributes.position.count;
      const arr = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        arr[i * 3] = c.r;
        arr[i * 3 + 1] = c.g;
        arr[i * 3 + 2] = c.b;
      }
      g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    }
    list.push(g);
  }
  const merged = mergeGeometries(list, false)!;
  for (const g of list) g.dispose();
  return merged;
}

function makeBlobShadowTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, "rgba(28, 22, 18, 0.34)");
    grad.addColorStop(0.55, "rgba(28, 22, 18, 0.14)");
    grad.addColorStop(1, "rgba(28, 22, 18, 0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
}

const ZERO_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);

/**
 * Renders all office dogs via shared InstancedMeshes while updating each dog's articulated rig.
 */
export class DogRenderer {
  readonly group = new THREE.Group();
  private rigs = new Map<string, DogRigEntry>();
  private ordered: DogRigEntry[] = [];

  private geos: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];
  private tex: THREE.Texture[] = [];

  // Shared InstancedMeshes (13 total draw calls for all dogs combined!)
  private torsoInst!: THREE.InstancedMesh;
  private bellyInst!: THREE.InstancedMesh;
  private collarInst!: THREE.InstancedMesh;
  private tagInst!: THREE.InstancedMesh;
  private headInst!: THREE.InstancedMesh;
  private muzzleInst!: THREE.InstancedMesh;
  private eyesOpenInst!: THREE.InstancedMesh;
  private eyesShutInst!: THREE.InstancedMesh;
  private pointyEarInst!: THREE.InstancedMesh;
  private floppyEarInst!: THREE.InstancedMesh;
  private tailInst!: THREE.InstancedMesh;
  private pawInst!: THREE.InstancedMesh;
  private shadowInst!: THREE.InstancedMesh;

  private maxDogs = 0;

  constructor(slots: readonly { slot: AgentSlot; agent: OfficeAgent }[]) {
    const active = slots.filter(
      ({ slot, agent }) =>
        (slot.kind === "main-room" || slot.kind === "atrium" || slot.kind === "side-desk") &&
        agent.state !== "planned",
    );
    this.maxDogs = Math.max(1, active.length);
    this.buildSharedMeshes(this.maxDogs);

    for (const { slot, agent } of active) {
      this.registerDog(slot, agent);
    }
    this.applyColors();
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.mats.push(m);
    return m;
  }

  private buildSharedMeshes(n: number): void {
    const coatMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 }));
    const accentMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62 }));
    const tagMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38, metalness: 0.3 }));
    const detailMat = this.trackMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }));

    // 1. Torso + rear hips (coat-colored)
    const torsoGeo = this.trackGeo(
      buildPartGeo([
        { geo: new THREE.SphereGeometry(0.28, 14, 10), pos: [0, 0.3, 0.04], scale: [1, 0.86, 1.2] },
        { geo: new THREE.SphereGeometry(0.12, 10, 8), pos: [-0.16, 0.16, 0.2], scale: [0.9, 1, 1.1] },
        { geo: new THREE.SphereGeometry(0.12, 10, 8), pos: [0.16, 0.16, 0.2], scale: [0.9, 1, 1.1] },
      ]),
    );
    this.torsoInst = this.makeInst(torsoGeo, coatMat, n);

    // 2. Belly + rear feet (belly-colored)
    const bellyGeo = this.trackGeo(
      buildPartGeo([
        { geo: new THREE.SphereGeometry(0.2, 12, 8), pos: [0, 0.28, -0.15], scale: [1, 0.9, 0.95] },
        { geo: new THREE.SphereGeometry(0.07, 8, 6), pos: [-0.16, 0.035, 0.1], scale: [1, 0.6, 1.35] },
        { geo: new THREE.SphereGeometry(0.07, 8, 6), pos: [0.16, 0.035, 0.1], scale: [1, 0.6, 1.35] },
      ]),
    );
    this.bellyInst = this.makeInst(bellyGeo, coatMat, n);

    // 3. Collar (provider-colored)
    const collarGeo = this.trackGeo(
      buildPartGeo([
        { geo: new THREE.TorusGeometry(0.165, 0.036, 8, 18), pos: [0, 0.48, -0.22], rot: [1.18, 0, 0] },
      ]),
    );
    this.collarInst = this.makeInst(collarGeo, accentMat, n);

    // 4. Provider tag hanging from collar
    const tagGeo = this.trackGeo(
      buildPartGeo([
        { geo: new THREE.SphereGeometry(0.048, 10, 8), pos: [0, 0.38, -0.35], scale: [1.1, 1.1, 0.55] },
      ]),
    );
    this.tagInst = this.makeInst(tagGeo, tagMat, n);

    // 5. Head sphere (coat-colored)
    const headGeo = this.trackGeo(
      buildPartGeo([{ geo: new THREE.SphereGeometry(0.26, 14, 10), scale: [1.05, 0.95, 1] }]),
    );
    this.headInst = this.makeInst(headGeo, coatMat, n);

    // 6. Muzzle + nose + rosy cheeks (vertex-colored detail assembly)
    const muzzleGeo = this.trackGeo(
      buildPartGeo([
        { geo: new THREE.SphereGeometry(0.145, 12, 8), pos: [0, -0.065, -0.18], scale: [1.1, 0.82, 1.05], color: 0xfaf0e2 },
        { geo: new THREE.SphereGeometry(0.048, 10, 8), pos: [0, -0.015, -0.315], scale: [1.25, 0.85, 1], color: 0x2b2523 },
        { geo: new THREE.SphereGeometry(0.038, 8, 6), pos: [-0.155, -0.04, -0.19], scale: [1, 0.75, 0.4], color: 0xf4a59e },
        { geo: new THREE.SphereGeometry(0.038, 8, 6), pos: [0.155, -0.04, -0.19], scale: [1, 0.75, 0.4], color: 0xf4a59e },
      ]),
    );
    this.muzzleInst = this.makeInst(muzzleGeo, detailMat, n);

    // 7. Eyes open (dark pupils + white glint)
    const eyesOpenGeo = this.trackGeo(
      buildPartGeo([
        { geo: new THREE.SphereGeometry(0.042, 10, 8), pos: [-0.095, 0.058, -0.215], scale: [1, 1.15, 0.7], color: 0x26201e },
        { geo: new THREE.SphereGeometry(0.042, 10, 8), pos: [0.095, 0.058, -0.215], scale: [1, 1.15, 0.7], color: 0x26201e },
        { geo: new THREE.SphereGeometry(0.014, 6, 6), pos: [-0.083, 0.072, -0.244], color: 0xffffff },
        { geo: new THREE.SphereGeometry(0.014, 6, 6), pos: [0.107, 0.072, -0.244], color: 0xffffff },
      ]),
    );
    this.eyesOpenInst = this.makeInst(eyesOpenGeo, detailMat, n);

    // 8. Eyes shut (sleep/blink arcs)
    const eyesShutGeo = this.trackGeo(
      buildPartGeo([
        { geo: new THREE.TorusGeometry(0.034, 0.009, 6, 10, Math.PI), pos: [-0.095, 0.052, -0.228], rot: [0, 0, Math.PI], color: 0x26201e },
        { geo: new THREE.TorusGeometry(0.034, 0.009, 6, 10, Math.PI), pos: [0.095, 0.052, -0.228], rot: [0, 0, Math.PI], color: 0x26201e },
      ]),
    );
    this.eyesShutInst = this.makeInst(eyesShutGeo, detailMat, n);

    // 9. Pointy ears (Claude Shiba-style, 2 per dog)
    const pointyGeo = this.trackGeo(
      buildPartGeo([{ geo: new THREE.ConeGeometry(0.088, 0.2, 4), pos: [0, 0.08, 0] }]),
    );
    this.pointyEarInst = this.makeInst(pointyGeo, coatMat, n * 2);

    // 10. Floppy ears (Google / None style, 2 per dog)
    const floppyGeo = this.trackGeo(
      buildPartGeo([{ geo: new THREE.SphereGeometry(0.095, 10, 8), pos: [0, -0.075, 0], scale: [0.46, 1.15, 0.8] }]),
    );
    this.floppyEarInst = this.makeInst(floppyGeo, coatMat, n * 2);

    // 11. Tail
    const tailGeo = this.trackGeo(
      buildPartGeo([{ geo: new THREE.CapsuleGeometry(0.046, 0.2, 4, 8), pos: [0, 0.11, 0.07], rot: [-0.75, 0, 0] }]),
    );
    this.tailInst = this.makeInst(tailGeo, coatMat, n);

    // 12. Front paws (2 per dog: limb + cream paw)
    const pawGeo = this.trackGeo(
      buildPartGeo([
        { geo: new THREE.CylinderGeometry(0.05, 0.054, 0.27, 8), pos: [0, -0.135, 0] },
        { geo: new THREE.SphereGeometry(0.064, 8, 6), pos: [0, -0.27, -0.025], scale: [1, 0.65, 1.3] },
      ]),
    );
    this.pawInst = this.makeInst(pawGeo, coatMat, n * 2);

    // 13. Soft blob shadow decal (no real shadow map cost!)
    const blobTex = makeBlobShadowTexture();
    this.tex.push(blobTex);
    const shadowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: blobTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.9,
      }),
    );
    const shadowGeo = this.trackGeo(new THREE.PlaneGeometry(0.92, 0.92));
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadowInst = this.makeInst(shadowGeo, shadowMat, n);
  }

  private makeInst(geo: THREE.BufferGeometry, mat: THREE.Material, count: number): THREE.InstancedMesh {
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.castShadow = false; // Zero shadow-map cost per spec!
    inst.receiveShadow = true;
    inst.frustumCulled = false;
    for (let i = 0; i < count; i++) inst.setMatrixAt(i, ZERO_MATRIX);
    inst.instanceMatrix.needsUpdate = true;
    this.group.add(inst);
    return inst;
  }

  private registerDog(slot: AgentSlot, agent: OfficeAgent): void {
    const root = new THREE.Object3D();
    const body = new THREE.Object3D();
    root.add(body);

    const head = new THREE.Object3D();
    head.position.set(0, 0.62, -0.24);
    body.add(head);

    const eyesOpenNode = new THREE.Object3D();
    const eyesShutNode = new THREE.Object3D();
    head.add(eyesOpenNode, eyesShutNode);

    const earL = new THREE.Object3D();
    earL.position.set(-0.16, 0.16, 0.02);
    const earR = new THREE.Object3D();
    earR.position.set(0.16, 0.16, 0.02);
    head.add(earL, earR);

    const tail = new THREE.Object3D();
    tail.position.set(0, 0.34, 0.35);
    body.add(tail);

    const pawL = new THREE.Object3D();
    pawL.position.set(-0.115, 0.32, -0.22);
    const pawR = new THREE.Object3D();
    pawR.position.set(0.115, 0.32, -0.22);
    body.add(pawL, pawR);

    const shadowNode = new THREE.Object3D();

    // Scale: main = 1.0 (manager = 1.12), side = 0.8
    const scale = slot.kind === "atrium" ? 1.12 : slot.tier === "main" ? 1.0 : 0.8;
    root.scale.setScalar(scale);

    const entry: DogRigEntry = {
      id: slot.id,
      slot,
      provider: agent.provider,
      scale,
      root,
      body,
      head,
      earL,
      earR,
      tail,
      pawL,
      pawR,
      eyesOpenNode,
      eyesShutNode,
      shadowNode,
      visible: true,
    };
    this.rigs.set(slot.id, entry);
    this.ordered.push(entry);
  }

  private applyColors(): void {
    const c = new THREE.Color();
    this.ordered.forEach((entry, i) => {
      const p = PROVIDER_PALETTE[entry.provider];
      c.setHex(p.coat);
      this.torsoInst.setColorAt(i, c);
      this.headInst.setColorAt(i, c);
      this.pawInst.setColorAt(i * 2, c);
      this.pawInst.setColorAt(i * 2 + 1, c);

      c.setHex(p.belly);
      this.bellyInst.setColorAt(i, c);

      c.setHex(entry.provider === "claude" ? p.belly : p.coat);
      this.tailInst.setColorAt(i, c);

      c.setHex(p.dark);
      this.pointyEarInst.setColorAt(i * 2, c);
      this.pointyEarInst.setColorAt(i * 2 + 1, c);
      this.floppyEarInst.setColorAt(i * 2, c);
      this.floppyEarInst.setColorAt(i * 2 + 1, c);

      c.setHex(p.collar);
      this.collarInst.setColorAt(i, c);

      c.setHex(p.tag);
      this.tagInst.setColorAt(i, c);
    });

    for (const im of [
      this.torsoInst,
      this.bellyInst,
      this.collarInst,
      this.tagInst,
      this.headInst,
      this.pointyEarInst,
      this.floppyEarInst,
      this.tailInst,
      this.pawInst,
    ]) {
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  }

  /** Applies evaluated DogFrame poses to every dog rig and uploads InstancedMesh matrices. */
  syncFrames(frames: ReadonlyMap<string, DogFrame>, roomLiftY: ReadonlyMap<string, number>): void {
    const n = this.ordered.length;
    for (let i = 0; i < n; i++) {
      const e = this.ordered[i];
      const f = frames.get(e.id);
      if (!f || !e.visible) {
        this.hideIndex(i);
        continue;
      }

      const lift = roomLiftY.get(e.id) ?? 0;
      const p = f.pose;
      const baseFloorY = e.slot.elevation + (e.slot.kind === "atrium" ? 0.14 : e.slot.kind === "main-room" ? 0.12 : 0.08);
      // Raise dog onto chair seat (0.45) smoothly as `sit` approaches 1
      const seatLift = p.sit * 0.36;
      const groundY = baseFloorY + lift;

      e.root.position.set(f.x, groundY + seatLift + f.hopY + f.stepBob, f.z);
      e.root.rotation.set(0, f.yaw, 0);
      e.root.scale.setScalar(e.scale * (0.85 + 0.15 * f.opacity));

      // Body posture: curl + breathe + stretch
      const sx = 1 + p.curl * 0.14 - p.stretch * 0.08;
      const sy = (1 - p.curl * 0.28 + p.stretch * 0.1) * f.breathScale;
      const sz = 1 - p.curl * 0.12 + p.stretch * 0.22;
      e.body.scale.set(sx, sy, sz);
      e.body.rotation.x = p.sit * 0.58 - p.stretch * 0.24;

      // Head posture
      e.head.position.set(0, 0.62 - p.curl * 0.2, -0.24 - p.stretch * 0.06);
      e.head.rotation.set(p.headPitch - p.sit * 0.45, 0, p.headTilt);

      // Ears (droop + random twitch)
      const isPointy = e.provider === "claude";
      const baseSpread = isPointy ? 0.18 : 0.06;
      e.earL.rotation.set(p.earDroop * 0.45, 0, baseSpread + p.earDroop * 0.7 + f.earTwitch);
      e.earR.rotation.set(p.earDroop * 0.45, 0, -(baseSpread + p.earDroop * 0.7) - f.earTwitch * 0.5);

      // Tail wag + vertical lift
      e.tail.rotation.set(-p.tailLift, f.tailWag, 0);

      // Paws (typing / walking stride / stretching)
      e.pawL.rotation.set(f.pawL, 0, 0);
      e.pawR.rotation.set(f.pawR, 0, 0);

      // Compute world matrices for articulated hierarchy
      e.root.updateMatrixWorld(true);

      // Upload to shared InstancedMeshes
      this.torsoInst.setMatrixAt(i, e.body.matrixWorld);
      this.bellyInst.setMatrixAt(i, e.body.matrixWorld);
      this.collarInst.setMatrixAt(i, e.body.matrixWorld);
      this.tagInst.setMatrixAt(i, e.body.matrixWorld);
      this.headInst.setMatrixAt(i, e.head.matrixWorld);
      this.muzzleInst.setMatrixAt(i, e.head.matrixWorld);

      if (f.eyesClosed) {
        this.eyesOpenInst.setMatrixAt(i, ZERO_MATRIX);
        this.eyesShutInst.setMatrixAt(i, e.eyesShutNode.matrixWorld);
      } else {
        this.eyesOpenInst.setMatrixAt(i, e.eyesOpenNode.matrixWorld);
        this.eyesShutInst.setMatrixAt(i, ZERO_MATRIX);
      }

      if (isPointy) {
        this.pointyEarInst.setMatrixAt(i * 2, e.earL.matrixWorld);
        this.pointyEarInst.setMatrixAt(i * 2 + 1, e.earR.matrixWorld);
        this.floppyEarInst.setMatrixAt(i * 2, ZERO_MATRIX);
        this.floppyEarInst.setMatrixAt(i * 2 + 1, ZERO_MATRIX);
      } else {
        this.pointyEarInst.setMatrixAt(i * 2, ZERO_MATRIX);
        this.pointyEarInst.setMatrixAt(i * 2 + 1, ZERO_MATRIX);
        this.floppyEarInst.setMatrixAt(i * 2, e.earL.matrixWorld);
        this.floppyEarInst.setMatrixAt(i * 2 + 1, e.earR.matrixWorld);
      }

      this.tailInst.setMatrixAt(i, e.tail.matrixWorld);
      this.pawInst.setMatrixAt(i * 2, e.pawL.matrixWorld);
      this.pawInst.setMatrixAt(i * 2 + 1, e.pawR.matrixWorld);

      // Soft blob shadow directly on floor (shrinks subtly while hopping)
      const shadowScale = e.scale * Math.max(0.55, 1 - f.hopY * 0.9);
      e.shadowNode.position.set(f.x, groundY + 0.015, f.z);
      e.shadowNode.scale.setScalar(shadowScale);
      e.shadowNode.updateMatrixWorld(true);
      this.shadowInst.setMatrixAt(i, e.shadowNode.matrixWorld);
    }

    for (const im of [
      this.torsoInst,
      this.bellyInst,
      this.collarInst,
      this.tagInst,
      this.headInst,
      this.muzzleInst,
      this.eyesOpenInst,
      this.eyesShutInst,
      this.pointyEarInst,
      this.floppyEarInst,
      this.tailInst,
      this.pawInst,
      this.shadowInst,
    ]) {
      im.instanceMatrix.needsUpdate = true;
    }
  }

  private hideIndex(i: number): void {
    this.torsoInst.setMatrixAt(i, ZERO_MATRIX);
    this.bellyInst.setMatrixAt(i, ZERO_MATRIX);
    this.collarInst.setMatrixAt(i, ZERO_MATRIX);
    this.tagInst.setMatrixAt(i, ZERO_MATRIX);
    this.headInst.setMatrixAt(i, ZERO_MATRIX);
    this.muzzleInst.setMatrixAt(i, ZERO_MATRIX);
    this.eyesOpenInst.setMatrixAt(i, ZERO_MATRIX);
    this.eyesShutInst.setMatrixAt(i, ZERO_MATRIX);
    this.pointyEarInst.setMatrixAt(i * 2, ZERO_MATRIX);
    this.pointyEarInst.setMatrixAt(i * 2 + 1, ZERO_MATRIX);
    this.floppyEarInst.setMatrixAt(i * 2, ZERO_MATRIX);
    this.floppyEarInst.setMatrixAt(i * 2 + 1, ZERO_MATRIX);
    this.tailInst.setMatrixAt(i, ZERO_MATRIX);
    this.pawInst.setMatrixAt(i * 2, ZERO_MATRIX);
    this.pawInst.setMatrixAt(i * 2 + 1, ZERO_MATRIX);
    this.shadowInst.setMatrixAt(i, ZERO_MATRIX);
  }

  dispose(): void {
    for (const im of [
      this.torsoInst,
      this.bellyInst,
      this.collarInst,
      this.tagInst,
      this.headInst,
      this.muzzleInst,
      this.eyesOpenInst,
      this.eyesShutInst,
      this.pointyEarInst,
      this.floppyEarInst,
      this.tailInst,
      this.pawInst,
      this.shadowInst,
    ]) {
      im?.dispose();
    }
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    for (const t of this.tex) t.dispose();
    this.geos = [];
    this.mats = [];
    this.tex = [];
    this.rigs.clear();
    this.ordered = [];
    this.group.clear();
  }
}
