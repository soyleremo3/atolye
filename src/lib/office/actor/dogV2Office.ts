/**
 * Office v4 Dog v2 Integration Controller (docs/ofis-v4-kopek.md Stage 3).
 *
 * Replaces the legacy placeholder InstancedMesh dog inside Office v4 ONLY (leaving src/lib/dogOffice.ts untouched).
 * Features:
 * - One fixed Dog v2 variant per main role + deterministic presets for side roles (shared GLB archetypes).
 * - Per-room real furniture heights (bed, chair, desk) calibrated via DogClipProfile so every room keeps
 *   <= 10 mm contact error and zero > 5 mm surface clipping.
 * - Full state machine: sleeping in bed (or daytime idle variations if active in last 30 min) -> wake ->
 *   smooth turn -> stride-locked walk along room waypoints -> sit -> work at desk; done celebration -> return
 *   to bed; blocked & failed cleanly on floor beside desk.
 * - Hover = look at camera + hover clip + soft collar jingle; click = click greeting + selection.
 * - Frustum culling + distance/screen-size LOD (far/small dogs skip look-at & update mixer at half rate).
 * - Gated WebAudio sound events via DogAudioEngine + full GPU cleanup in dispose().
 */
import * as THREE from "three";
import {
  getRoomFurnitureSurfaces,
  OFFICE_DOG_SCALE,
  officeDogScale,
  type AgentSlot,
  type RoomFurnitureSurfaces,
  type Vec3,
} from "../layout";
import { makeCanvasTexture } from "../palette";
import { safeState } from "../sanitize";
import type { OfficeAgent, OfficeState } from "../types";
import type { BubbleKind, DogPhase } from "./brain";
import { DogAudioEngine } from "./dogAudio";
import {
  DogAnimationBrain,
  DOG_WALK_SPEED,
  makeRoomClipProfile,
} from "./dogBrain";
import type { DogClipName } from "./dogClips";
import { areDogArchetypesLoaded, createDogV2, preloadDogArchetypes, type BuiltDogV2 } from "./dogModel";
import { selectDogVariant } from "./dogVariants";
import { shortestAngleDelta } from "./poses";

export type DogV2BubbleFrame = {
  x: number;
  y: number;
  z: number;
  bubble: BubbleKind;
  hopY: number;
};

export type DogV2OfficePhase =
  | "sleeping"
  | "idle-awake"
  | "waking"
  | "turning"
  | "walking-to-desk"
  | "sitting"
  | "working"
  | "celebrating"
  | "walking-to-bed"
  | "blocked"
  | "failed";

/** Maps our rich DogV2OfficePhase back to legacy DogPhase for Office.dogPhaseOf() compatibility. */
function toPublicPhase(p: DogV2OfficePhase): DogPhase {
  switch (p) {
    case "sleeping":
    case "idle-awake":
      return "sleeping";
    case "waking":
    case "turning":
      return "stretching";
    case "walking-to-desk":
    case "sitting":
      return "walking-to-desk";
    case "working":
      return "working";
    case "celebrating":
      return "celebrating";
    case "walking-to-bed":
      return "walking-to-bed";
    case "blocked":
      return "blocked";
    case "failed":
      return "failed";
  }
}

const RECENT_ACTIVE_MS = 30 * 60_000;
const DONE_RETURN_SEC = 20.0;
const WAKE_DURATION_SEC = 1.05;
const SIT_PREP_SEC = 0.32;
const TURN_SPEED_RAD = 7.5;

/** Checks if `nowMs` is daytime (08:00..22:00 Europe/Istanbul) for daytime idle variations. */
function isDaytimeIstanbul(nowMs: number): boolean {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Istanbul",
      hour: "2-digit",
      hour12: false,
    }).formatToParts(new Date(nowMs));
    const h = Number(parts.find((p) => p.type === "hour")?.value ?? 12) % 24;
    return h >= 8 && h < 22;
  } catch {
    const h = new Date(nowMs).getHours();
    return h >= 8 && h < 22;
  }
}

function shouldDaytimeIdle(agent: OfficeAgent, nowMs: number): boolean {
  if (!agent.lastRun) return false;
  const ts = Date.parse(agent.lastRun);
  if (!Number.isFinite(ts)) return false;
  return nowMs - ts >= 0 && nowMs - ts <= RECENT_ACTIVE_MS && isDaytimeIstanbul(nowMs);
}

function distXZ(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return Math.hypot(b.x - a.x, b.z - a.z);
}

/** Dog v2 faces +Z at yaw = 0, so heading toward (dx, dz) is atan2(dx, dz). */
function yawToward(dx: number, dz: number): number {
  return Math.atan2(dx, dz);
}

const DESK_YAW = Math.PI; // Facing -Z toward the desk/laptop!
const BED_YAW = 0.45; // Cozy curled orientation inside bed
const SIDE_DESK_FACE_YAW = 0.25; // Facing camera/room front when blocked/failed/done beside desk

type WalkSegment = {
  pts: Vec3[];
  segLens: number[];
  totalLen: number;
  traveled: number;
  afterPhase: DogV2OfficePhase;
  targetYaw: number;
};

type ActorEntry = {
  id: string;
  slot: AgentSlot;
  surfaces: RoomFurnitureSurfaces;
  agent: OfficeAgent;
  dog: BuiltDogV2;
  brain: DogAnimationBrain;
  logicalState: OfficeState;
  phase: DogV2OfficePhase;
  phaseElapsed: number;
  x: number;
  z: number;
  yaw: number;
  targetYaw: number;
  walk: WalkSegment | null;
  pendingTurnAfter: DogV2OfficePhase | null;
  hovered: boolean;
  lodTick: number;
  lodAccumDt: number;
  sphere: THREE.Sphere;
};

const MAX_SHADOW_INSTANCES = 48;

function makeBlobShadowTex(): THREE.CanvasTexture {
  return makeCanvasTexture(64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, "rgba(20, 14, 10, 0.44)");
    grad.addColorStop(0.55, "rgba(20, 14, 10, 0.21)");
    grad.addColorStop(1, "rgba(20, 14, 10, 0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
}

export class DogV2OfficeManager {
  readonly group = new THREE.Group();
  private actors = new Map<string, ActorEntry>();
  private shadowGeo: THREE.CircleGeometry;
  private shadowTex: THREE.CanvasTexture;
  private shadowMat: THREE.MeshBasicMaterial;
  private shadowInst: THREE.InstancedMesh;
  private shadowMat4 = new THREE.Matrix4();
  private shadowPos = new THREE.Vector3();
  private shadowQuat = new THREE.Quaternion();
  private shadowScale = new THREE.Vector3();
  private reducedMotion = false;
  private disposed = false;
  private loadingPromise: Promise<void> | null = null;
  private pendingBuild: { entries: { slot: AgentSlot; agent: OfficeAgent; displayState: OfficeState }[]; onReady?: () => void } | null = null;

  private frustum = new THREE.Frustum();
  private projScreenMat = new THREE.Matrix4();

  // Telemetry counters for Office.getStats()
  lastCulledCount = 0;
  lastLodHalfCount = 0;

  constructor(private audio: DogAudioEngine | null = null) {
    this.shadowGeo = new THREE.CircleGeometry(0.42, 16);
    this.shadowGeo.rotateX(-Math.PI / 2);
    this.shadowTex = makeBlobShadowTex();
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
    });
    this.shadowInst = new THREE.InstancedMesh(this.shadowGeo, this.shadowMat, MAX_SHADOW_INSTANCES);
    this.shadowInst.count = 0;
    this.shadowInst.renderOrder = 1;
    this.shadowInst.frustumCulled = false;
    this.group.add(this.shadowInst);
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = Boolean(reduced);
    for (const a of this.actors.values()) {
      a.brain.setReducedMotion(this.reducedMotion);
      if (this.reducedMotion) {
        if (a.phase === "waking" || a.phase === "turning" || a.phase === "walking-to-desk" || a.phase === "sitting") {
          const dest = a.walk?.afterPhase ?? a.pendingTurnAfter ?? "working";
          this.snapToPhase(a, dest, true);
        } else if (a.phase === "walking-to-bed") {
          this.snapToPhase(a, "sleeping", true);
        }
      }
    }
  }

  /**
   * Reconciles live Dog v2 actors against the current layout & agents.
   * Preserves in-progress states across theme rebuilds; handles async GLB preload gracefully.
   */
  syncRoster(
    entries: { slot: AgentSlot; agent: OfficeAgent; displayState: OfficeState }[],
    onReady?: () => void,
  ): void {
    if (this.disposed) return;

    if (!areDogArchetypesLoaded()) {
      this.pendingBuild = { entries, onReady };
      if (!this.loadingPromise) {
        this.loadingPromise = preloadDogArchetypes()
          .then(() => {
            this.loadingPromise = null;
            if (this.disposed || !this.pendingBuild) return;
            const pending = this.pendingBuild;
            this.pendingBuild = null;
            this.applyRoster(pending.entries);
            pending.onReady?.();
          })
          .catch(() => {
            this.loadingPromise = null;
          });
      }
      return;
    }

    this.pendingBuild = null;
    this.applyRoster(entries);
  }

  private applyRoster(entries: { slot: AgentSlot; agent: OfficeAgent; displayState: OfficeState }[]): void {
    const liveIds = new Set<string>();
    const nowMs = Date.now();
    let idx = 0;

    for (const { slot, agent, displayState } of entries) {
      liveIds.add(slot.id);
      const existing = this.actors.get(slot.id);
      const surfaces = getRoomFurnitureSurfaces(slot);

      if (existing) {
        existing.slot = slot;
        existing.surfaces = surfaces;
        existing.agent = agent;
        if (existing.logicalState !== displayState) {
          this.transitionActor(existing, displayState, nowMs);
        }
      } else {
        const baseSpec = selectDogVariant({
          id: agent.id,
          tier: slot.tier,
          department: slot.department,
          provider: agent.provider,
        });
        const spec = { ...baseSpec, scale: officeDogScale(baseSpec.scale, slot.tier) };
        const dog = createDogV2(spec, { officeMode: true });
        // Tag every mesh for click/hover raycasting back to this agent
        dog.root.traverse((o) => {
          o.userData.agentId = slot.id;
        });

        const profile = makeRoomClipProfile(slot.kind, surfaces, spec.scale);
        const brain = new DogAnimationBrain(dog, {
          seed: idx * 13 + 7,
          reducedMotion: this.reducedMotion,
          profile,
        });

        this.group.add(dog.root);

        const actor: ActorEntry = {
          id: slot.id,
          slot,
          surfaces,
          agent,
          dog,
          brain,
          logicalState: displayState,
          phase: "sleeping",
          phaseElapsed: 0,
          x: surfaces.bedPos.x,
          z: surfaces.bedPos.z,
          yaw: BED_YAW,
          targetYaw: BED_YAW,
          walk: null,
          pendingTurnAfter: null,
          hovered: false,
          lodTick: idx % 4,
          lodAccumDt: 0,
          sphere: new THREE.Sphere(
            new THREE.Vector3(surfaces.bedPos.x, surfaces.floorY + 0.55, surfaces.bedPos.z),
            0.78 * OFFICE_DOG_SCALE,
          ),
        };

        this.snapInitial(actor, displayState, nowMs);
        this.actors.set(slot.id, actor);
      }
      idx++;
    }

    // Dispose removed / planned actors cleanly
    for (const [id, actor] of [...this.actors.entries()]) {
      if (!liveIds.has(id)) {
        actor.brain.dispose();
        actor.dog.dispose();
        actor.dog.root.removeFromParent();
        this.actors.delete(id);
      }
    }
    this.rebuildShadowInstances();
  }

  /** Updates a single agent's display state smoothly without rebuilding meshes. */
  setAgentState(id: string, agent: OfficeAgent, displayState: OfficeState, nowMs = Date.now()): void {
    const actor = this.actors.get(id);
    if (!actor) return;
    actor.agent = agent;
    const safe = safeState(displayState);
    if (actor.logicalState === safe) return;
    this.transitionActor(actor, safe, nowMs);
  }

  private snapInitial(actor: ActorEntry, st: OfficeState, nowMs: number): void {
    actor.logicalState = st;
    if (st === "working") {
      this.snapToPhase(actor, "working", false);
    } else if (st === "blocked") {
      this.snapToPhase(actor, "blocked", false);
    } else if (st === "failed") {
      this.snapToPhase(actor, "failed", false);
    } else if (st === "done") {
      this.snapToPhase(actor, "celebrating", false);
    } else if (shouldDaytimeIdle(actor.agent, nowMs)) {
      this.snapToPhase(actor, "idle-awake", false);
    } else {
      this.snapToPhase(actor, "sleeping", false);
    }
    actor.brain.update(0.016);
  }

  private snapToPhase(actor: ActorEntry, phase: DogV2OfficePhase, fade: boolean): void {
    const s = actor.surfaces;
    const fadeSec = fade ? 0.25 : 0;
    actor.phase = phase;
    actor.phaseElapsed = 0;
    actor.walk = null;
    actor.pendingTurnAfter = null;
    actor.brain.setAutoIdleVariations(phase === "idle-awake");

    if (phase === "sleeping") {
      actor.x = s.bedPos.x;
      actor.z = s.bedPos.z;
      actor.yaw = BED_YAW;
      actor.targetYaw = BED_YAW;
      actor.brain.playClip("sleep", fadeSec);
    } else if (phase === "idle-awake") {
      actor.x = s.bedPos.x + (actor.slot.kind === "side-desk" ? 0 : 0.32);
      actor.z = s.bedPos.z;
      actor.yaw = SIDE_DESK_FACE_YAW;
      actor.targetYaw = SIDE_DESK_FACE_YAW;
      actor.brain.playClip("idle", fadeSec);
    } else if (phase === "working") {
      actor.x = s.chairPos.x;
      actor.z = s.chairPos.z;
      actor.yaw = DESK_YAW;
      actor.targetYaw = DESK_YAW;
      actor.brain.playClip("work", fadeSec);
    } else if (phase === "celebrating") {
      actor.x = s.nextToDeskPos.x;
      actor.z = s.nextToDeskPos.z;
      actor.yaw = SIDE_DESK_FACE_YAW;
      actor.targetYaw = SIDE_DESK_FACE_YAW;
      actor.brain.playClip("done", fadeSec, "idle");
    } else if (phase === "blocked") {
      actor.x = s.nextToDeskPos.x;
      actor.z = s.nextToDeskPos.z;
      actor.yaw = SIDE_DESK_FACE_YAW;
      actor.targetYaw = SIDE_DESK_FACE_YAW;
      actor.brain.playClip("blocked", fadeSec);
    } else if (phase === "failed") {
      actor.x = s.nextToDeskPos.x;
      actor.z = s.nextToDeskPos.z;
      actor.yaw = SIDE_DESK_FACE_YAW;
      actor.targetYaw = SIDE_DESK_FACE_YAW;
      actor.brain.playClip("failed", fadeSec);
    }
    this.syncTransform(actor, 0);
  }

  private beginWalk(actor: ActorEntry, pts: Vec3[], afterPhase: DogV2OfficePhase, targetYaw: number): void {
    if (this.reducedMotion) {
      this.snapToPhase(actor, afterPhase, true);
      return;
    }
    const segLens: number[] = [];
    let totalLen = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const len = distXZ(pts[i], pts[i + 1]);
      segLens.push(len);
      totalLen += len;
    }
    if (totalLen < 0.08) {
      this.snapToPhase(actor, afterPhase, true);
      return;
    }

    const firstDx = pts[1].x - pts[0].x;
    const firstDz = pts[1].z - pts[0].z;
    const firstYaw = yawToward(firstDx, firstDz);

    actor.walk = { pts, segLens, totalLen, traveled: 0, afterPhase, targetYaw };
    actor.targetYaw = firstYaw;
    actor.pendingTurnAfter = afterPhase === "sleeping" || afterPhase === "idle-awake" ? "walking-to-bed" : "walking-to-desk";

    // Turn smoothly before walking when heading differs noticeably!
    if (Math.abs(shortestAngleDelta(actor.yaw, firstYaw)) > 0.35) {
      actor.phase = "turning";
      actor.phaseElapsed = 0;
      actor.brain.playClip("idle", 0.22);
    } else {
      actor.phase = actor.pendingTurnAfter;
      actor.phaseElapsed = 0;
      const walkSpeed = DOG_WALK_SPEED * actor.dog.spec.scale * (actor.slot.kind === "side-desk" ? 2.1 : 1.55);
      actor.brain.setWalkSpeed(walkSpeed);
      actor.brain.playClip("walk", 0.24);
    }
  }

  private transitionActor(actor: ActorEntry, next: OfficeState, nowMs: number): void {
    const prev = actor.logicalState;
    actor.logicalState = next;
    actor.brain.setAutoIdleVariations(false);
    const s = actor.surfaces;

    if (next === "working") {
      this.audio?.trigger(actor.id, prev === "idle" ? "wake" : "start", nowMs);
      if (this.reducedMotion) {
        this.snapToPhase(actor, "working", true);
        return;
      }
      if (actor.phase === "sleeping") {
        // Wake up first -> then turn -> walk waypoints -> sit -> work!
        actor.phase = "waking";
        actor.phaseElapsed = 0;
        actor.walk = null;
        actor.brain.playClip("wake", 0.28);
        return;
      }
      if (distXZ(actor, s.chairPos) < 0.18) {
        actor.phase = "sitting";
        actor.phaseElapsed = 0;
        actor.x = s.chairPos.x;
        actor.z = s.chairPos.z;
        actor.targetYaw = DESK_YAW;
        actor.brain.playClip("sit", 0.24);
        return;
      }
      const cur: Vec3 = { x: actor.x, y: s.floorY, z: actor.z };
      const mid = actor.slot.waypoints.slice(1, -1).map((p) => ({ x: p.x, y: s.floorY, z: p.z }));
      const path = distXZ(actor, s.bedPos) < 0.55 ? [cur, ...mid, s.chairPos] : [cur, s.chairPos];
      this.beginWalk(actor, path, "working", DESK_YAW);
      return;
    }

    if (next === "done") {
      this.audio?.trigger(actor.id, "done", nowMs);
      if (this.reducedMotion) {
        this.snapToPhase(actor, "celebrating", true);
        return;
      }
      if (distXZ(actor, s.nextToDeskPos) < 1.1) {
        this.snapToPhase(actor, "celebrating", true);
      } else {
        const cur: Vec3 = { x: actor.x, y: s.floorY, z: actor.z };
        this.beginWalk(actor, [cur, s.nextToDeskPos], "celebrating", SIDE_DESK_FACE_YAW);
      }
      return;
    }

    if (next === "blocked" || next === "failed") {
      this.audio?.trigger(actor.id, "problem", nowMs);
      const targetPhase: DogV2OfficePhase = next === "blocked" ? "blocked" : "failed";
      if (this.reducedMotion || distXZ(actor, s.nextToDeskPos) < 0.35) {
        this.snapToPhase(actor, targetPhase, true);
      } else {
        const cur: Vec3 = { x: actor.x, y: s.floorY, z: actor.z };
        const mid = actor.slot.waypoints.slice(1, -1).map((p) => ({ x: p.x, y: s.floorY, z: p.z }));
        const path = distXZ(actor, s.bedPos) < 0.55 ? [cur, ...mid, s.nextToDeskPos] : [cur, s.nextToDeskPos];
        this.beginWalk(actor, path, targetPhase, SIDE_DESK_FACE_YAW);
      }
      return;
    }

    // idle / planned -> return to bed (or daytime idle variations if recently active)
    const restPhase: DogV2OfficePhase = shouldDaytimeIdle(actor.agent, nowMs) ? "idle-awake" : "sleeping";
    const restPos = restPhase === "idle-awake" ? { x: s.bedPos.x + (actor.slot.kind === "side-desk" ? 0 : 0.32), y: s.floorY, z: s.bedPos.z } : s.bedPos;
    if (this.reducedMotion || distXZ(actor, restPos) < 0.3) {
      this.snapToPhase(actor, restPhase, true);
    } else {
      const cur: Vec3 = { x: actor.x, y: s.floorY, z: actor.z };
      const revMid = [...actor.slot.waypoints.slice(1, -1)].reverse().map((p) => ({ x: p.x, y: s.floorY, z: p.z }));
      this.beginWalk(actor, [cur, ...revMid, restPos], restPhase, restPhase === "sleeping" ? BED_YAW : SIDE_DESK_FACE_YAW);
    }
  }

  /** Hover interaction: look at camera + hover clip + soft collar jingle. */
  setHovered(id: string | null, cameraPos: THREE.Vector3, nowMs = Date.now()): void {
    for (const actor of this.actors.values()) {
      const isHov = actor.id === id;
      if (actor.hovered === isHov) continue;
      actor.hovered = isHov;

      if (isHov) {
        this.audio?.trigger(actor.id, "interact", nowMs);
        actor.brain.setLookTarget(cameraPos);
        if (actor.phase === "idle-awake" || actor.phase === "celebrating") {
          actor.brain.playClip("hover", 0.24);
        }
      } else {
        actor.brain.setLookTarget(null);
        if (actor.phase === "idle-awake") {
          actor.brain.playClip("idle", 0.28);
        } else if (actor.phase === "celebrating") {
          actor.brain.playClip("idle", 0.28);
        }
      }
    }
  }

  /** Click interaction: greeting nod clip + soft collar jingle. */
  triggerClick(id: string, nowMs = Date.now()): void {
    const actor = this.actors.get(id);
    if (!actor) return;
    this.audio?.trigger(actor.id, "interact", nowMs);
    if (actor.phase === "idle-awake" || actor.phase === "celebrating") {
      actor.brain.playClip("click", 0.2, "idle");
    }
  }

  getPhaseOf(id: string): DogPhase | null {
    const a = this.actors.get(id);
    return a ? toPublicPhase(a.phase) : null;
  }

  getClipOf(id: string): DogClipName | null {
    return this.actors.get(id)?.brain.getCurrentClip() ?? null;
  }

  /** Advances all visible Dog v2 actors with frustum culling, distance LOD, and bubble anchors. */
  update(
    dt: number,
    camera: THREE.OrthographicCamera,
    hostH: number,
    roomLifts: ReadonlyMap<string, number>,
    selectedId: string | null,
    nowMs = Date.now(),
  ): {
    awakeCount: number;
    bubbles: Map<string, DogV2BubbleFrame>;
  } {
    this.projScreenMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreenMat);

    const viewWorldH = Math.max(1, (camera.top - camera.bottom) / Math.max(0.1, camera.zoom));
    const pxPerWorldUnit = Math.max(1, hostH) / viewWorldH;

    let awakeCount = 0;
    let culledCount = 0;
    let lodHalfCount = 0;
    let shadowCount = 0;
    const bubbles = new Map<string, DogV2BubbleFrame>();

    for (const actor of this.actors.values()) {
      const lift = roomLifts.get(actor.id) ?? 0;

      // 1. Advance locomotion / phase timers regardless of frustum so walks never freeze off-screen!
      this.stepLocomotion(actor, dt, nowMs);
      this.syncTransform(actor, lift);

      const isAwake = actor.phase !== "sleeping" || actor.hovered;
      if (isAwake) awakeCount++;

      // Bubble state
      const bubble: BubbleKind =
        actor.phase === "working"
          ? "working"
          : actor.phase === "celebrating"
            ? "done"
            : actor.phase === "blocked"
              ? "blocked"
              : "none";
      if (bubble !== "none") {
        bubbles.set(actor.id, {
          x: actor.x,
          y: actor.surfaces.floorY + lift,
          z: actor.z,
          bubble,
          hopY: 0,
        });
      }

      // 2. Frustum culling: hide off-screen dogs AND skip their animation mixer!
      actor.sphere.center.set(actor.x, actor.surfaces.floorY + lift + 0.55, actor.z);
      const inFrustum = this.frustum.intersectsSphere(actor.sphere);
      actor.dog.root.visible = inFrustum;
      if (!inFrustum) {
        culledCount++;
        continue;
      }

      // Pack visible blob shadow into the single InstancedMesh (1 draw call for all 21 dogs!)
      if (shadowCount < MAX_SHADOW_INSTANCES) {
        const floorY = actor.surfaces.floorY + lift;
        const shadowY =
          actor.phase === "sleeping"
            ? actor.surfaces.bedTopY + lift + 0.004
            : actor.phase === "working"
              ? actor.surfaces.chairSeatY + lift + 0.004
              : floorY + 0.005;
        this.shadowPos.set(actor.x, shadowY, actor.z);
        this.shadowScale.setScalar(actor.dog.spec.scale * 0.96);
        this.shadowMat4.compose(this.shadowPos, this.shadowQuat, this.shadowScale);
        this.shadowInst.setMatrixAt(shadowCount++, this.shadowMat4);
      }

      // 3. Distance / screen-size LOD: far/small dogs skip look-at & run at half rate (quarter rate while sleeping!)
      const approxPxH = 0.72 * actor.dog.spec.scale * pxPerWorldUnit;
      const isHero = actor.hovered || actor.id === selectedId || approxPxH >= 64;
      if (!isHero) {
        lodHalfCount++;
        const stride = actor.phase === "sleeping" ? 4 : 2;
        actor.lodTick = (actor.lodTick + 1) % stride;
        actor.lodAccumDt += dt;
        if (actor.lodTick !== 0) continue;
        actor.brain.update(actor.lodAccumDt, { skipLookAt: true });
        actor.lodAccumDt = 0;
      } else {
        if (actor.hovered) actor.brain.setLookTarget(camera.position);
        const stepDt = dt + actor.lodAccumDt;
        actor.lodAccumDt = 0;
        actor.brain.update(stepDt, { skipLookAt: false });
      }
    }

    this.shadowInst.count = shadowCount;
    this.shadowInst.instanceMatrix.needsUpdate = true;

    this.lastCulledCount = culledCount;
    this.lastLodHalfCount = lodHalfCount;
    return { awakeCount, bubbles };
  }

  private stepLocomotion(actor: ActorEntry, dt: number, nowMs: number): void {
    actor.phaseElapsed += dt;
    const s = actor.surfaces;

    if (actor.phase === "waking") {
      if (actor.phaseElapsed >= WAKE_DURATION_SEC) {
        const cur: Vec3 = { x: actor.x, y: s.floorY, z: actor.z };
        const mid = actor.slot.waypoints.slice(1, -1).map((p) => ({ x: p.x, y: s.floorY, z: p.z }));
        this.beginWalk(actor, [cur, ...mid, s.chairPos], "working", DESK_YAW);
      }
      return;
    }

    if (actor.phase === "turning") {
      const diff = shortestAngleDelta(actor.yaw, actor.targetYaw);
      const step = Math.sign(diff) * Math.min(Math.abs(diff), TURN_SPEED_RAD * dt);
      actor.yaw += step;
      if (Math.abs(diff) < 0.08 && actor.walk && actor.pendingTurnAfter) {
        actor.yaw = actor.targetYaw;
        actor.phase = actor.pendingTurnAfter;
        actor.phaseElapsed = 0;
        const walkSpeed = DOG_WALK_SPEED * actor.dog.spec.scale * (actor.slot.kind === "side-desk" ? 2.1 : 1.55);
        actor.brain.setWalkSpeed(walkSpeed);
        actor.brain.playClip("walk", 0.24);
      }
      return;
    }

    if ((actor.phase === "walking-to-desk" || actor.phase === "walking-to-bed") && actor.walk) {
      const w = actor.walk;
      const walkSpeed = DOG_WALK_SPEED * actor.dog.spec.scale * (actor.slot.kind === "side-desk" ? 2.1 : 1.55);
      actor.brain.setWalkSpeed(walkSpeed);
      w.traveled += walkSpeed * dt;

      if (w.traveled >= w.totalLen) {
        const endPt = w.pts[w.pts.length - 1];
        actor.x = endPt.x;
        actor.z = endPt.z;
        actor.yaw = w.targetYaw;
        actor.targetYaw = w.targetYaw;
        const nextPhase = w.afterPhase;
        actor.walk = null;
        if (nextPhase === "working") {
          actor.phase = "sitting";
          actor.phaseElapsed = 0;
          actor.brain.playClip("sit", 0.22);
        } else {
          this.snapToPhase(actor, nextPhase, true);
        }
        return;
      }

      // Sample exact world position along polyline at stride-locked distance!
      let rem = w.traveled;
      for (let i = 0; i < w.segLens.length; i++) {
        const len = w.segLens[i];
        if (rem <= len || i === w.segLens.length - 1) {
          const f = len > 1e-5 ? Math.max(0, Math.min(1, rem / len)) : 1;
          const a = w.pts[i];
          const b = w.pts[i + 1];
          actor.x = a.x + (b.x - a.x) * f;
          actor.z = a.z + (b.z - a.z) * f;
          const segYaw = yawToward(b.x - a.x, b.z - a.z);
          actor.yaw += shortestAngleDelta(actor.yaw, segYaw) * Math.min(1, dt * 10);
          break;
        }
        rem -= len;
      }
      return;
    }

    if (actor.phase === "sitting") {
      actor.yaw += shortestAngleDelta(actor.yaw, DESK_YAW) * Math.min(1, dt * 12);
      if (actor.phaseElapsed >= SIT_PREP_SEC) {
        this.snapToPhase(actor, "working", true);
      }
      return;
    }

    if (actor.phase === "celebrating" && actor.phaseElapsed >= DONE_RETURN_SEC) {
      const restPhase: DogV2OfficePhase = shouldDaytimeIdle(actor.agent, nowMs) ? "idle-awake" : "sleeping";
      const restPos = restPhase === "idle-awake" ? { x: s.bedPos.x + (actor.slot.kind === "side-desk" ? 0 : 0.32), y: s.floorY, z: s.bedPos.z } : s.bedPos;
      const cur: Vec3 = { x: actor.x, y: s.floorY, z: actor.z };
      const revMid = [...actor.slot.waypoints.slice(1, -1)].reverse().map((p) => ({ x: p.x, y: s.floorY, z: p.z }));
      this.beginWalk(actor, [cur, ...revMid, restPos], restPhase, restPhase === "sleeping" ? BED_YAW : SIDE_DESK_FACE_YAW);
    }
  }

  private rebuildShadowInstances(): void {
    let idx = 0;
    for (const actor of this.actors.values()) {
      if (idx >= MAX_SHADOW_INSTANCES) break;
      const shadowY =
        actor.phase === "sleeping"
          ? actor.surfaces.bedTopY + 0.004
          : actor.phase === "working"
            ? actor.surfaces.chairSeatY + 0.004
            : actor.surfaces.floorY + 0.005;
      this.shadowPos.set(actor.x, shadowY, actor.z);
      this.shadowScale.setScalar(actor.dog.spec.scale);
      this.shadowMat4.compose(this.shadowPos, this.shadowQuat, this.shadowScale);
      this.shadowInst.setMatrixAt(idx++, this.shadowMat4);
    }
    this.shadowInst.count = idx;
    this.shadowInst.instanceMatrix.needsUpdate = true;
  }

  private syncTransform(actor: ActorEntry, roomLift: number): void {
    const floorY = actor.surfaces.floorY + roomLift;
    actor.dog.root.position.set(actor.x, floorY, actor.z);
    actor.dog.root.rotation.set(0, actor.yaw, 0);
  }

  getActorCount(): number {
    return this.actors.size;
  }

  /** Computes each live dog's projected on-screen height (px) for the current camera & viewport. */
  measureScreenHeights(camera: THREE.OrthographicCamera, hostH: number): Record<string, number> {
    const out: Record<string, number> = {};
    const v0 = new THREE.Vector3();
    const v1 = new THREE.Vector3();
    const h = Math.max(1, hostH);
    for (const actor of this.actors.values()) {
      const standH = 0.72 * actor.dog.spec.scale;
      v0.set(actor.x, actor.surfaces.floorY, actor.z).project(camera);
      v1.set(actor.x, actor.surfaces.floorY + standH, actor.z).project(camera);
      out[actor.id] = +((Math.abs(v1.y - v0.y) * 0.5) * h).toFixed(1);
    }
    return out;
  }

  dispose(): void {
    this.disposed = true;
    this.pendingBuild = null;
    for (const actor of this.actors.values()) {
      actor.brain.dispose();
      actor.dog.dispose();
      actor.dog.root.removeFromParent();
    }
    this.actors.clear();
    this.shadowInst.removeFromParent();
    this.shadowInst.dispose();
    this.shadowGeo.dispose();
    this.shadowMat.dispose();
    this.shadowTex.dispose();
    this.group.clear();
  }
}
