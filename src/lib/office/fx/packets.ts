/**
 * Work packets flowing from Manager desk to each working agent's desk along raised quadratic Bezier arcs.
 * - 3 glowing staggered orbs per working agent, each with a 3-dot fading comet trail
 * - Rendered in ONE single InstancedMesh (1 draw call total for all packets + trails!)
 * - 0 orbs drawn when nobody is working or when prefers-reduced-motion is enabled
 */
import * as THREE from "three";
import type { AgentSlot } from "../layout";
import type { OfficeAgent } from "../types";

const ORBS_PER_AGENT = 3;
const TRAIL_STEPS = 4; // 1 head + 3 fading trail dots
const MAX_WORKING_TARGETS = 24;
const MAX_INSTANCES = MAX_WORKING_TARGETS * ORBS_PER_AGENT * TRAIL_STEPS;

const HEAD_COLOR = new THREE.Color(0xff8c4a);
const TRAIL_COLORS = [
  new THREE.Color(0xff8c4a),
  new THREE.Color(0xf7a55c),
  new THREE.Color(0xf2be78),
  new THREE.Color(0xedd6a4),
];

export class PacketSystem {
  readonly mesh: THREE.InstancedMesh;
  private geo: THREE.BufferGeometry;
  private mat: THREE.MeshBasicMaterial;
  private elapsed = 0;

  // Reusable scratch objects (zero GC allocations per frame)
  private p0 = new THREE.Vector3();
  private p1 = new THREE.Vector3();
  private p2 = new THREE.Vector3();
  private pos = new THREE.Vector3();
  private dummy = new THREE.Object3D();

  constructor() {
    this.geo = new THREE.SphereGeometry(0.112, 10, 8);
    this.mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
    });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, MAX_INSTANCES);
    this.mesh.count = 0;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.frustumCulled = false;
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
   * Advances staggered Bezier work packets. Returns true when at least one packet is visible.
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
      return false;
    }

    this.elapsed += dt * 0.42;
    this.p0.set(managerSlot.desk.x, managerSlot.desk.y + 0.36, managerSlot.desk.z);

    let idx = 0;
    for (const target of targets) {
      if (idx + ORBS_PER_AGENT * TRAIL_STEPS > MAX_INSTANCES) break;
      this.p2.set(target.desk.x, target.desk.y + 0.32, target.desk.z);
      const dist = this.p0.distanceTo(this.p2);
      const arcH = Math.max(this.p0.y, this.p2.y) + 2.1 + dist * 0.1;
      this.p1.set((this.p0.x + this.p2.x) * 0.5, arcH, (this.p0.z + this.p2.z) * 0.5);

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
          const trailScale = (1 - step * 0.22) * (0.45 + 0.72 * env);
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
    return idx > 0;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.geo.dispose();
    this.mat.dispose();
  }
}
