/**
 * Work packets flowing from Manager desk to each working agent's desk along raised quadratic Bezier arcs.
 * - 3 glowing staggered orbs (~1.6x size, vivid self-lit tone) + 4 fading trail beads per working agent
 *   rendered in ONE single InstancedMesh (1 draw call for all orbs/trails!)
 * - Faint dashed guide line along each active arc while the role works (1 LineSegments draw call total)
 * - 0 draw calls (visible = false, count = 0) when nobody is working or prefers-reduced-motion is enabled
 */
import * as THREE from "three";
import type { AgentSlot } from "../layout";
import type { OfficeAgent } from "../types";

const ORBS_PER_AGENT = 3;
const TRAIL_STEPS = 5; // 1 glowing head + 4 fading trail beads
const MAX_WORKING_TARGETS = 24;
const MAX_INSTANCES = MAX_WORKING_TARGETS * ORBS_PER_AGENT * TRAIL_STEPS;
const DASHES_PER_ARC = 16;
const MAX_GUIDE_VERTS = MAX_WORKING_TARGETS * DASHES_PER_ARC * 2;

const HEAD_COLOR = new THREE.Color(0xff7a2e);
const TRAIL_COLORS = [
  new THREE.Color(0xff7a2e),
  new THREE.Color(0xff9842),
  new THREE.Color(0xffb562),
  new THREE.Color(0xffcf88),
  new THREE.Color(0xffe2b3),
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
  private p1 = new THREE.Vector3();
  private p2 = new THREE.Vector3();
  private pos = new THREE.Vector3();
  private posB = new THREE.Vector3();
  private dummy = new THREE.Object3D();

  constructor(isDark = false) {
    // ~1.6x larger luminous orb for crisp readability at "Hepsi" overview zoom
    this.geo = new THREE.SphereGeometry(0.18, 12, 10);
    this.mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      toneMapped: false,
    });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, MAX_INSTANCES);
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.frustumCulled = false;

    // Faint dashed Bezier guide arc (1 draw call for all active arcs, hidden when nobody works)
    this.guidePositions = new Float32Array(MAX_GUIDE_VERTS * 3);
    this.guideGeo = new THREE.BufferGeometry();
    this.guideGeo.setAttribute("position", new THREE.BufferAttribute(this.guidePositions, 3));
    this.guideGeo.setDrawRange(0, 0);
    this.guideMat = new THREE.LineBasicMaterial({
      color: isDark ? 0xff9b5e : 0xd95d28,
      transparent: true,
      opacity: isDark ? 0.42 : 0.34,
      depthWrite: false,
    });
    this.guide = new THREE.LineSegments(this.guideGeo, this.guideMat);
    this.guide.visible = false;
    this.guide.frustumCulled = false;

    this.group.add(this.guide, this.mesh);
  }

  private evalBezier(u: number, out: THREE.Vector3): THREE.Vector3 {
    const inv = 1 - u;
    out.set(
      inv * inv * this.p0.x + 2 * inv * u * this.p1.x + u * u * this.p2.x,
      inv * inv * this.p0.y + 2 * inv * u * this.p1.y + u * u * this.p2.y,
      inv * inv * this.p0.z + 2 * inv * u * this.p1.z + u * u * this.p2.z,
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

    this.elapsed += dt * 0.42;
    this.p0.set(managerSlot.desk.x, managerSlot.desk.y + 0.42, managerSlot.desk.z);

    let idx = 0;
    let vIdx = 0;
    for (const target of targets) {
      if (idx + ORBS_PER_AGENT * TRAIL_STEPS > MAX_INSTANCES) break;
      this.p2.set(target.desk.x, target.desk.y + 0.36, target.desk.z);
      const dist = this.p0.distanceTo(this.p2);
      // Raised arc cleanly clears 2.22-unit room walls and reads clearly at "Hepsi" overview zoom
      const arcH = Math.max(this.p0.y, this.p2.y) + 3.05 + dist * 0.14;
      this.p1.set((this.p0.x + this.p2.x) * 0.5, arcH, (this.p0.z + this.p2.z) * 0.5);

      // Dashed faint guide segments along the arc
      for (let d = 0; d < DASHES_PER_ARC; d++) {
        const uA = 0.03 + (d / DASHES_PER_ARC) * 0.94;
        const uB = Math.min(0.97, uA + (0.94 / DASHES_PER_ARC) * 0.52);
        this.evalBezier(uA, this.pos);
        this.evalBezier(uB, this.posB);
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
          const u = uHead - step * 0.032;
          if (u < 0 || u > 1) {
            this.dummy.scale.setScalar(0);
            this.dummy.updateMatrix();
            this.mesh.setMatrixAt(idx, this.dummy.matrix);
            idx++;
            continue;
          }
          this.evalBezier(u, this.pos);
          const env = Math.sin(u * Math.PI);
          const trailScale = (1 - step * 0.17) * (0.58 + 0.62 * env);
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
