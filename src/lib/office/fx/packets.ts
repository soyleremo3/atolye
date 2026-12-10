/**
 * Work packets flowing from Manager desk to each working agent's desk along high-clearance cubic Bezier arcs.
 * - Steep vertical takeoff/landing above desks so arcs soar cleanly OVER all 2.22-unit walls and whiteboards
 *   (never clipping through walls or room props)
 * - Screen-space size capped against camera.zoom so orbs stay readable at overview zoom without becoming blobs when zoomed in
 * - ONE single InstancedMesh draw call for all orbs/trails + 1 subtle dashed LineSegments draw call; 0 draw calls when idle
 */
import * as THREE from "three";
import type { AgentSlot } from "../layout";
import type { OfficeAgent } from "../types";

const ORBS_PER_AGENT = 3;
const TRAIL_STEPS = 4; // 1 subtle glowing head + 3 short fading trail beads
const MAX_WORKING_TARGETS = 24;
const MAX_INSTANCES = MAX_WORKING_TARGETS * ORBS_PER_AGENT * TRAIL_STEPS;
const DASHES_PER_ARC = 18;
const MAX_GUIDE_VERTS = MAX_WORKING_TARGETS * DASHES_PER_ARC * 2;

const HEAD_COLOR = new THREE.Color(0xff843d);
const TRAIL_COLORS = [
  new THREE.Color(0xff843d),
  new THREE.Color(0xffa057),
  new THREE.Color(0xffbe7d),
  new THREE.Color(0xffdcb0),
];

export class PacketSystem {
  readonly group = new THREE.Group();
  readonly mesh: THREE.InstancedMesh;
  private guide: THREE.LineSegments;
  private guideGeo: THREE.BufferGeometry;
  private guideMat: THREE.LineBasicMaterial;
  private guidePositions: Float32Array;
  private geo: THREE.BufferGeometry;
  private mat: THREE.MeshBasicMaterial;
  private elapsed = 0;

  // Reusable scratch objects (zero GC allocations per frame)
  private p0 = new THREE.Vector3();
  private c1 = new THREE.Vector3();
  private c2 = new THREE.Vector3();
  private p3 = new THREE.Vector3();
  private pos = new THREE.Vector3();
  private posB = new THREE.Vector3();
  private dummy = new THREE.Object3D();

  constructor(isDark = false) {
    // Refined orb geometry; world radius scales inversely with camera.zoom to cap screen-space size
    this.geo = new THREE.SphereGeometry(0.13, 12, 10);
    this.mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.84,
      toneMapped: false,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, MAX_INSTANCES);
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.frustumCulled = false;

    // Subtle dashed Bezier guide arc (1 draw call for all active arcs, hidden when nobody works)
    this.guidePositions = new Float32Array(MAX_GUIDE_VERTS * 3);
    this.guideGeo = new THREE.BufferGeometry();
    this.guideGeo.setAttribute("position", new THREE.BufferAttribute(this.guidePositions, 3));
    this.guideGeo.setDrawRange(0, 0);
    this.guideMat = new THREE.LineBasicMaterial({
      color: isDark ? 0xffa064 : 0xd96832,
      transparent: true,
      opacity: isDark ? 0.28 : 0.22,
      depthWrite: false,
    });
    this.guide = new THREE.LineSegments(this.guideGeo, this.guideMat);
    this.guide.visible = false;
    this.guide.frustumCulled = false;

    this.group.add(this.guide, this.mesh);
  }

  /** Evaluates a high-clearance cubic Bezier arc (p0 -> c1 -> c2 -> p3). */
  private evalCubic(u: number, out: THREE.Vector3): THREE.Vector3 {
    const inv = 1 - u;
    const inv2 = inv * inv;
    const u2 = u * u;
    const b0 = inv2 * inv;
    const b1 = 3 * inv2 * u;
    const b2 = 3 * inv * u2;
    const b3 = u2 * u;
    out.set(
      b0 * this.p0.x + b1 * this.c1.x + b2 * this.c2.x + b3 * this.p3.x,
      b0 * this.p0.y + b1 * this.c1.y + b2 * this.c2.y + b3 * this.p3.y,
      b0 * this.p0.z + b1 * this.c1.z + b2 * this.c2.z + b3 * this.p3.z,
    );
    return out;
  }

  /**
   * Advances staggered Bezier work packets & guide arcs. Returns true when at least one packet is visible.
   */
  update(
    dt: number,
    managerSlot: AgentSlot | undefined,
    slots: ReadonlyMap<string, AgentSlot>,
    agents: ReadonlyMap<string, OfficeAgent>,
    reducedMotion: boolean,
    cameraZoom = 1,
  ): boolean {
    if (reducedMotion || !managerSlot) {
      this.mesh.count = 0;
      this.mesh.visible = false;
      this.guide.visible = false;
      this.guideGeo.setDrawRange(0, 0);
      return false;
    }

    const targets: AgentSlot[] = [];
    for (const [id, agent] of agents) {
      if (id === managerSlot.id || agent.state !== "working") continue;
      const s = slots.get(id);
      if (s && s.kind !== "furniture") targets.push(s);
    }

    if (targets.length === 0) {
      this.mesh.count = 0;
      this.mesh.visible = false;
      this.guide.visible = false;
      this.guideGeo.setDrawRange(0, 0);
      return false;
    }

    // Cap screen-space size: crisp at overview zoom (~0.9), shrinks proportionally when zoomed into a room!
    const zClamped = Math.max(0.75, cameraZoom);
    const zoomSizeFactor = Math.min(1.12, 0.96 / Math.pow(zClamped, 0.88));

    this.elapsed += dt * 0.4;
    this.p0.set(managerSlot.desk.x, managerSlot.desk.y + 0.42, managerSlot.desk.z);

    let idx = 0;
    let vIdx = 0;
    for (const target of targets) {
      if (idx + ORBS_PER_AGENT * TRAIL_STEPS > MAX_INSTANCES) break;
      this.p3.set(target.desk.x, target.desk.y + 0.36, target.desk.z);
      const dist = this.p0.distanceTo(this.p3);
      // Cubic control points lift straight up above Manager desk & target desk, clearing 2.22u walls + whiteboards cleanly!
      const peakY = Math.max(3.85, Math.max(this.p0.y, this.p3.y) + 2.95 + Math.min(1.1, dist * 0.08));
      this.c1.set(
        this.p0.x + (this.p3.x - this.p0.x) * 0.08,
        peakY,
        this.p0.z + (this.p3.z - this.p0.z) * 0.08,
      );
      this.c2.set(
        this.p3.x - (this.p3.x - this.p0.x) * 0.08,
        peakY,
        this.p3.z - (this.p3.z - this.p0.z) * 0.08,
      );

      // Dashed faint guide segments along the high-clearance arc
      for (let d = 0; d < DASHES_PER_ARC; d++) {
        const uA = 0.04 + (d / DASHES_PER_ARC) * 0.92;
        const uB = Math.min(0.96, uA + (0.92 / DASHES_PER_ARC) * 0.48);
        this.evalCubic(uA, this.pos);
        this.evalCubic(uB, this.posB);
        this.guidePositions[vIdx++] = this.pos.x;
        this.guidePositions[vIdx++] = this.pos.y;
        this.guidePositions[vIdx++] = this.pos.z;
        this.guidePositions[vIdx++] = this.posB.x;
        this.guidePositions[vIdx++] = this.posB.y;
        this.guidePositions[vIdx++] = this.posB.z;
      }

      for (let orb = 0; orb < ORBS_PER_AGENT; orb++) {
        const uHead = (this.elapsed + orb / ORBS_PER_AGENT) % 1;
        for (let step = 0; step < TRAIL_STEPS; step++) {
          const u = uHead - step * 0.028;
          if (u < 0 || u > 1) {
            this.dummy.scale.setScalar(0);
            this.dummy.updateMatrix();
            this.mesh.setMatrixAt(idx, this.dummy.matrix);
            idx++;
            continue;
          }
          this.evalCubic(u, this.pos);
          const env = Math.sin(u * Math.PI);
          const trailScale = (1 - step * 0.21) * (0.48 + 0.56 * env) * zoomSizeFactor;
          this.dummy.position.copy(this.pos);
          this.dummy.scale.setScalar(Math.max(0.01, trailScale));
          this.dummy.updateMatrix();
          this.mesh.setMatrixAt(idx, this.dummy.matrix);
          this.mesh.setColorAt(idx, step === 0 ? HEAD_COLOR : TRAIL_COLORS[step]);
          idx++;
        }
      }
    }

    this.mesh.count = idx;
    this.mesh.visible = idx > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;

    const vertCount = vIdx / 3;
    this.guideGeo.setDrawRange(0, vertCount);
    (this.guideGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.guide.visible = vertCount > 0;

    return idx > 0;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.mesh.dispose();
    this.geo.dispose();
    this.mat.dispose();
    this.guideGeo.dispose();
    this.guideMat.dispose();
  }
}
