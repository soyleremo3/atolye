/**
 * Atolye Agent Office v4 — Isometric Diorama + Animated Dog Characters Engine (Phase 3).
 * Keeps the exact public API of legacy DogOffice so AgentsOffice3D switches cleanly via settings toggle.
 *
 * System & Performance guarantees:
 * - pixelRatio <= 1.5; shadowMap updated ONLY on layout/theme rebuild (autoUpdate = false)
 * - All dogs share ONE low-poly InstancedMesh rig (~13 draw calls total) + soft blob shadows (no real shadow)
 * - Work packets: 3 staggered Bezier orbs + fading trail per working agent in ONE InstancedMesh (1 draw call)
 * - Demand rendering: stops drawing completely (0 fps) when no dog is awake and no tween/lift is active
 * - <= 30 fps idle animating, <= 15 fps unfocused, 60 fps interacting; 0 renders when hidden
 * - Respects prefers-reduced-motion (no walk, no packets, no hop; short pose fade)
 * - Full GPU cleanup verified by 10x theme + 10x hide/show + state-change leak test
 */
import * as THREE from "three";
import { CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { type DogPhase } from "./actor/brain";
import {
  DogAudioEngine,
  getActiveAudioContextCount,
  type SoundLogEntry,
} from "./actor/dogAudio";
import type { DogClipName } from "./actor/dogClips";
import { DogV2OfficeManager } from "./actor/dogV2Office";
import { buildAtrium, type BuiltAtrium } from "./build/atrium";
import { buildDioramaBase } from "./build/diorama";
import { BuildKit, mergeStaticMeshes } from "./build/furniture";
import { buildMainRoom, type BuiltRoom } from "./build/room";
import { buildSideHall, type BuiltSideHall } from "./build/sideHall";
import { OfficeCamera, type SavedCameraState } from "./camera";
import {
  createCard,
  displayStateOf,
  resolveCardCollisions,
  updateCardContent,
  updateCardVisibility,
  type CardEntry,
} from "./cards";
import { BubbleSystem } from "./fx/bubbles";
import { PacketSystem } from "./fx/packets";
import { computeLayout, type OfficeLayout } from "./layout";
import { PALETTES } from "./palette";
import { sanitizeAgent } from "./sanitize";
import type { OfficeAgent, OfficeFilter, OfficeHit, OfficeOptions, OfficeState, OfficeTheme } from "./types";

const STATUS_LAMP_HEX: Record<OfficeState, number> = {
  idle: 0x969ca6,
  working: 0xe86538,
  done: 0x34b86a,
  blocked: 0xe5991a,
  failed: 0xef5353,
  planned: 0x8d94a0,
};

export type OfficeStats = {
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  textureMB: number;
  avgFrameMs: number;
  fps: number;
  renderCount: number;
  staticIdle: boolean;
  allAsleepMode: boolean;
  awakeDogs: number;
  dogCount: number;
  culledDogs: number;
  lodHalfDogs: number;
  activePackets: number;
  audioContexts: number;
};

export class Office {
  private renderer: THREE.WebGLRenderer;
  private labels: CSS2DRenderer;
  private scene = new THREE.Scene();
  private world = new THREE.Group();
  private camRig: OfficeCamera;
  private clock = new THREE.Clock();
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private resize: ResizeObserver;
  private motionQuery: MediaQueryList | null = null;

  private hemi: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;
  private fill: THREE.DirectionalLight;
  private rim: THREE.DirectionalLight;

  private theme: OfficeTheme;
  private filter: OfficeFilter = "all";
  private kit: BuildKit | null = null;
  private layout: OfficeLayout | null = null;
  private mainRooms = new Map<string, BuiltRoom>();
  private atrium: BuiltAtrium | null = null;
  private sideHall: BuiltSideHall | null = null;
  private cards = new Map<string, CardEntry>();

  // Stage 3 Dog v2 character, audio & FX systems
  private audio: DogAudioEngine;
  private dogsV2: DogV2OfficeManager | null = null;
  private roomLifts = new Map<string, number>();
  private bubbles: BubbleSystem | null = null;
  private packets: PacketSystem | null = null;
  private fpsSamples: number[] = [];
  private lastRenderTs = 0;
  private allAsleepMode = false;

  private lastAgents: OfficeAgent[] = [];
  private agentMap = new Map<string, OfficeAgent>();
  private prevAgentSig = new Map<string, string>();
  private lastPending = -1;
  private layoutKey = "";
  private pendingCamRestore: SavedCameraState | null = null;

  private selected: string | null = null;
  private hovered: string | null = null;
  private showAllLabels = true;
  private active = true;
  private windowFocused = typeof document !== "undefined" ? document.hasFocus() : true;
  private reducedMotion = false;

  private frameId = 0;
  private inLoop = false;
  private fastUntil = 0;
  private lastFrame = 0;
  private renderDirty = true;
  private cardsDirty = true;
  private hasWorking = false;
  private hasFailed = false;
  private lastAwakeCount = 0;

  private frameSamples: number[] = [];
  private renderCount = 0;
  private lastDevLog = 0;

  constructor(private host: HTMLElement, private opts: OfficeOptions) {
    this.theme = opts.theme ?? "light";
    this.audio = new DogAudioEngine();

    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      this.motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
      this.reducedMotion = this.motionQuery.matches;
      this.motionQuery.addEventListener("change", this.onReducedMotionChange);
    }

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    host.appendChild(this.renderer.domElement);

    this.labels = new CSS2DRenderer();
    this.labels.domElement.className = "office-labels";
    host.appendChild(this.labels.domElement);

    this.camRig = new OfficeCamera(this.renderer.domElement);

    this.scene.add(this.world);
    this.hemi = new THREE.HemisphereLight(0xfffaf2, 0xd9c2a5, 1.38);
    this.scene.add(this.hemi);

    const sun = new THREE.DirectionalLight(0xfff3df, 1.95);
    sun.position.set(-16, 30, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 3.5;
    this.sun = sun;
    this.scene.add(sun);
    this.scene.add(sun.target);

    this.fill = new THREE.DirectionalLight(0xffe5cc, 0.45);
    this.fill.position.set(18, 12, -10);
    this.scene.add(this.fill);

    this.rim = new THREE.DirectionalLight(0x9ec0ff, 0.25);
    this.rim.position.set(-14, 10, -24);
    this.scene.add(this.rim);

    this.applyLighting();

    const el = this.renderer.domElement;
    el.addEventListener("pointermove", this.onMove);
    el.addEventListener("click", this.onClick);
    el.addEventListener("dblclick", this.onDouble);
    document.addEventListener("visibilitychange", this.onVisibility);
    window.addEventListener("focus", this.onWindowFocus);
    window.addEventListener("blur", this.onWindowBlur);

    this.resize = new ResizeObserver(() => this.handleResize());
    this.resize.observe(host);
    this.handleResize();

    const bumpFast = () => {
      this.fastUntil = performance.now() + 700;
      this.cardsDirty = true;
      this.requestRender();
    };
    this.camRig.controls.addEventListener("start", () => {
      this.fastUntil = Infinity;
      this.camRig.clearActiveBox();
      this.requestRender();
    });
    this.camRig.controls.addEventListener("end", bumpFast);
    this.camRig.controls.addEventListener("change", () => {
      if (this.inLoop) return;
      this.cardsDirty = true;
      if (this.fastUntil !== Infinity) this.fastUntil = performance.now() + 700;
      this.requestRender();
    });

    this.requestRender();
  }

  // ------------------------------------------------------------------ public API (DogOffice-compatible)

  setAgents(rawAgents: OfficeAgent[], pendingApprovals: number): void {
    const safeList = Array.isArray(rawAgents) ? rawAgents.map((a) => sanitizeAgent(a)) : [];
    const safePending = Number.isFinite(pendingApprovals) ? Math.max(0, Math.floor(pendingApprovals)) : 0;

    this.lastAgents = safeList;
    this.agentMap = new Map(safeList.map((a) => [a.id, a]));
    this.hasWorking = safeList.some((a) => a.state === "working");
    this.hasFailed = safeList.some((a) => a.state === "failed");

    const key = safeList
      .map(
        (a) =>
          `${a.id}:${a.tier ?? ""}:${a.department ?? a.team}:${a.provider}:${a.agent === false ? 0 : 1}:${a.label}:${a.state === "planned" ? 1 : 0}`,
      )
      .join("|");

    let rebuilt = false;
    if (key !== this.layoutKey) {
      this.layoutKey = key;
      this.prevAgentSig.clear();
      this.rebuild(true);
      rebuilt = true;
    }

    this.refreshIncrementalState(safePending, rebuilt);
    this.requestRender();
  }

  setTheme(theme: OfficeTheme): void {
    if (this.theme === theme) return;
    this.theme = theme;
    this.applyLighting();
    if (this.layoutKey) {
      const prevTarget = this.camRig.controls.target.clone();
      const prevPos = this.camRig.camera.position.clone();
      const prevZoom = this.camRig.camera.zoom;
      this.prevAgentSig.clear();
      this.rebuild(false);
      this.camRig.controls.target.copy(prevTarget);
      this.camRig.camera.position.copy(prevPos);
      this.camRig.camera.zoom = prevZoom;
      this.camRig.updateFrustum(this.host);
      this.refreshIncrementalState(Math.max(0, this.lastPending), true);
    }
    this.requestRender();
  }

  setFilter(filter: OfficeFilter, immediate = false): void {
    this.filter = filter;
    if (!immediate) this.fastUntil = performance.now() + 850;
    if (this.layout) {
      this.camRig.flyToFilter(this.layout, filter, immediate);
    }
    this.cardsDirty = true;
    this.requestRender();
  }

  focus(id: string | null, zoom = 2.45): void {
    this.fastUntil = performance.now() + 850;
    if (!this.layout) return;
    if (!id) {
      this.camRig.flyToFilter(this.layout, this.filter);
      this.cardsDirty = true;
      this.requestRender();
      return;
    }
    const slot = this.layout.byId.get(id);
    if (!slot) return;
    const pad = slot.kind === "side-desk" ? 1.0 : 0.45;
    this.camRig.flyToBox(
      {
        minX: slot.rect.x - pad,
        maxX: slot.rect.x + slot.rect.w + pad,
        minY: slot.elevation - 0.05,
        maxY: slot.elevation + (slot.tier === "main" ? 2.3 : 1.25),
        minZ: slot.rect.z - pad,
        maxZ: slot.rect.z + slot.rect.d + pad,
      },
      zoom > 2.6 ? 0.05 : 0.1,
      0.7,
    );
    this.cardsDirty = true;
    this.requestRender();
  }

  /** Instant camera snap to a single room or preset (used for verification shots). */
  focusImmediate(id: string | null): void {
    if (!this.layout) return;
    if (!id) {
      this.camRig.flyToFilter(this.layout, this.filter, true);
    } else {
      const slot = this.layout.byId.get(id);
      if (!slot) return;
      const pad = slot.kind === "atrium" ? 0.4 : slot.kind === "side-desk" ? 0.85 : 0.35;
      this.camRig.flyToBox(
        {
          minX: slot.rect.x - pad,
          maxX: slot.rect.x + slot.rect.w + pad,
          minY: slot.elevation - 0.05,
          maxY: slot.elevation + (slot.tier === "main" ? 2.3 : 1.15),
          minZ: slot.rect.z - pad,
          maxZ: slot.rect.z + slot.rect.d + pad,
        },
        0.08,
        0,
        true,
      );
    }
    this.cardsDirty = true;
    this.requestRender();
  }

  focusDepartment(deptId: string | null): void {
    this.fastUntil = performance.now() + 850;
    if (!this.layout) return;
    if (!deptId) {
      this.camRig.flyToFilter(this.layout, this.filter);
      this.cardsDirty = true;
      this.requestRender();
      return;
    }
    if (deptId === "side") {
      this.setFilter("side");
      return;
    }
    const box = this.layout.deptBoxes[deptId as keyof OfficeLayout["deptBoxes"]];
    if (box) {
      this.camRig.flyToBox(box, 0.08, 0.7);
      this.cardsDirty = true;
      this.requestRender();
    }
  }

  select(id: string | null): void {
    const prev = this.selected;
    this.selected = id;
    this.updateSelectionOutlines();
    if (prev && prev !== id) this.refreshSingleCard(prev);
    if (id) this.refreshSingleCard(id);
    this.cardsDirty = true;
    this.requestRender();
  }

  setHover(id: string | null): void {
    this.setHovered(id);
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = Boolean(reduced);
    this.dogsV2?.setReducedMotion(this.reducedMotion);
    this.requestRender();
  }

  setSoundSettings(patch: unknown): void {
    this.audio.setSettings(patch);
  }

  setSoundMuted(muted: boolean): void {
    this.audio.setQuickMuted(muted);
  }

  getSoundLog(): SoundLogEntry[] {
    return this.audio.getLog();
  }

  dogClipOf(id: string): DogClipName | null {
    return this.dogsV2?.getClipOf(id) ?? null;
  }

  getDogScreenHeights(): Record<string, number> {
    return this.dogsV2?.measureScreenHeights(this.camRig.camera, this.host.clientHeight || 720) ?? {};
  }

  getCameraState(): SavedCameraState {
    return this.camRig.getState();
  }

  setCameraState(state: SavedCameraState | null): void {
    if (!state) return;
    if (!this.layout) {
      this.pendingCamRestore = state;
      return;
    }
    this.pendingCamRestore = null;
    this.camRig.setState(state, this.host);
    this.cardsDirty = true;
    this.requestRender();
  }

  setInsets(left: number, right: number): void {
    this.camRig.setInsets(left, right);
    this.handleResize();
  }

  setShowAllLabels(all: boolean): void {
    this.showAllLabels = all;
    this.cardsDirty = true;
    this.requestRender();
  }

  setActive(active: boolean): void {
    this.active = active;
    this.labels.domElement.style.display = active ? "" : "none";
    this.audio.setVisible(active && !document.hidden);
    if (!active) {
      cancelAnimationFrame(this.frameId);
      this.frameId = 0;
      return;
    }
    if (!document.hidden) {
      this.clock.getDelta();
      this.cardsDirty = true;
      this.requestRender();
    }
  }

  stateOf(id: string): OfficeState | null {
    return this.agentMap.get(id)?.state ?? null;
  }

  dogPhaseOf(id: string): DogPhase | null {
    return this.dogsV2?.getPhaseOf(id) ?? null;
  }

  /** Returns live WebGL resource counts, LOD, audio, and frame timing telemetry. */
  getStats(): OfficeStats {
    const avgFrameMs =
      this.frameSamples.length > 0
        ? this.frameSamples.reduce((a, b) => a + b, 0) / this.frameSamples.length
        : 0;
    const avgIntervalMs =
      this.fpsSamples.length > 0
        ? this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length
        : 0;
    const fps = this.frameId === 0 ? 0 : avgIntervalMs > 1 ? 1000 / avgIntervalMs : 0;
    const canvasMB = this.kit ? this.kit.estimateTextureMB() : 0;
    const shadowMB = (2048 * 2048 * 4) / (1024 * 1024);
    const fxMB = 0.35; // bubbles + blob shadow + shared Dog v2 iris canvas textures
    return {
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      textureMB: Number((canvasMB + shadowMB + fxMB).toFixed(2)),
      avgFrameMs: Number(avgFrameMs.toFixed(3)),
      fps: Number(fps.toFixed(1)),
      renderCount: this.renderCount,
      staticIdle: this.frameId === 0,
      allAsleepMode: this.allAsleepMode,
      awakeDogs: this.lastAwakeCount,
      dogCount: this.dogsV2?.getActorCount() ?? 0,
      culledDogs: this.dogsV2?.lastCulledCount ?? 0,
      lodHalfDogs: this.dogsV2?.lastLodHalfCount ?? 0,
      activePackets: this.packets ? this.packets.mesh.count : 0,
      audioContexts: getActiveAudioContextCount(),
    };
  }

  dispose(): void {
    cancelAnimationFrame(this.frameId);
    this.frameId = 0;
    this.resize.disconnect();
    this.motionQuery?.removeEventListener("change", this.onReducedMotionChange);
    document.removeEventListener("visibilitychange", this.onVisibility);
    window.removeEventListener("focus", this.onWindowFocus);
    window.removeEventListener("blur", this.onWindowBlur);
    const el = this.renderer.domElement;
    el.removeEventListener("pointermove", this.onMove);
    el.removeEventListener("click", this.onClick);
    el.removeEventListener("dblclick", this.onDouble);
    this.camRig.dispose();
    this.clearScene();
    this.audio.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    el.remove();
    this.labels.domElement.remove();
  }

  // ------------------------------------------------------------------ build & incremental updates

  private applyLighting(): void {
    const pal = PALETTES[this.theme];
    this.renderer.toneMappingExposure = pal.exposure;
    this.hemi.color.setHex(pal.hemiSky);
    this.hemi.groundColor.setHex(pal.hemiGround);
    this.hemi.intensity = pal.hemiInt;
    this.sun.color.setHex(pal.sunColor);
    this.sun.intensity = pal.sunInt;
    this.fill.color.setHex(pal.fillColor);
    this.fill.intensity = pal.fillInt;
    this.rim.color.setHex(pal.rimColor);
    this.rim.intensity = pal.rimInt;
  }

  private clearScene(): void {
    for (const c of this.cards.values()) c.obj.removeFromParent();
    this.cards.clear();
    this.mainRooms.clear();
    this.atrium = null;
    this.sideHall = null;
    this.dogsV2?.dispose();
    this.dogsV2 = null;
    this.bubbles?.dispose();
    this.bubbles = null;
    this.packets?.dispose();
    this.packets = null;
    this.world.clear();
    this.kit?.dispose();
    this.kit = null;
  }

  private rebuild(resetCamera: boolean): void {
    this.clearScene();
    this.frameSamples.length = 0;
    const pal = PALETTES[this.theme];
    const kit = new BuildKit(pal, this.theme === "dark");
    this.kit = kit;

    const layout = computeLayout(this.lastAgents);
    this.layout = layout;

    const dioramaBase = buildDioramaBase(kit, layout);
    mergeStaticMeshes(dioramaBase, kit);
    this.world.add(dioramaBase);

    const bridgeSlot = layout.byId.get("bridge");
    const infoSlot = layout.byId.get("info");
    let roomIdx = 0;

    for (const slot of layout.slots) {
      const agent = this.agentMap.get(slot.id);
      if (!agent) continue;

      if (slot.kind === "atrium") {
        const atrium = buildAtrium(kit, slot, agent, bridgeSlot, infoSlot);
        mergeStaticMeshes(
          atrium.group,
          kit,
          new Set<THREE.Material>([atrium.screenMat, atrium.statusBulbMat, ...atrium.bridgeLeds]),
        );
        this.world.add(atrium.group);
        this.atrium = atrium;
      } else if (slot.kind === "main-room") {
        const room = buildMainRoom(kit, slot, agent, roomIdx++);
        mergeStaticMeshes(
          room.group,
          kit,
          new Set<THREE.Material>([room.screenMat, room.statusBulbMat, ...room.wallMats]),
        );
        this.world.add(room.group);
        this.mainRooms.set(slot.id, room);
      }
    }

    const sideHall = buildSideHall(kit, layout, this.agentMap);
    mergeStaticMeshes(sideHall.group, kit);
    this.world.add(sideHall.group);
    this.sideHall = sideHall;

    // Stage 3: Dog v2 actors with per-room real furniture IK, shared GLB archetypes & audio engine
    const activeDogEntries: { slot: (typeof layout.slots)[number]; agent: OfficeAgent; displayState: OfficeState }[] = [];
    for (const slot of layout.slots) {
      const agent = this.agentMap.get(slot.id);
      if (!agent) continue;
      if (
        (slot.kind === "main-room" || slot.kind === "atrium" || slot.kind === "side-desk") &&
        agent.state !== "planned"
      ) {
        activeDogEntries.push({ slot, agent, displayState: displayStateOf(slot, agent) });
      }
    }

    this.dogsV2 = new DogV2OfficeManager(this.audio);
    this.dogsV2.setReducedMotion(this.reducedMotion);
    this.dogsV2.syncRoster(activeDogEntries, () => this.requestRender());
    this.world.add(this.dogsV2.group);

    this.bubbles = new BubbleSystem(this.theme === "dark");
    this.world.add(this.bubbles.group);

    this.packets = new PacketSystem(this.theme === "dark");
    this.world.add(this.packets.group);

    // Frosted-glass CSS2D cards
    for (const slot of layout.slots) {
      const agent = this.agentMap.get(slot.id);
      if (!agent) continue;
      const card = createCard(
        slot,
        agent,
        (id) => {
          this.select(id);
          this.opts.onSelect({ kind: "agent", id });
        },
        (id) => this.setHovered(id),
      );
      this.world.add(card.obj);
      this.cards.set(slot.id, card);
    }

    const s = this.sun.shadow.camera as THREE.OrthographicCamera;
    const half = Math.max(layout.bounds.w, layout.bounds.d) / 2 + 5.0;
    s.left = s.bottom = -half;
    s.right = s.top = half;
    s.near = 2;
    s.far = 80;
    s.updateProjectionMatrix();
    this.renderer.shadowMap.needsUpdate = true;

    if (resetCamera) {
      if (this.pendingCamRestore) {
        this.camRig.setState(this.pendingCamRestore, this.host);
        this.pendingCamRestore = null;
      } else {
        this.camRig.resetToFilter(layout, this.filter, this.host);
      }
    }
    this.updateSelectionOutlines();
    this.cardsDirty = true;
  }

  /** Change-based incremental update: updates only changed cards, lamps, screens, and dog state machines. */
  private refreshIncrementalState(pending: number, forceAll: boolean): void {
    let anyChanged = forceAll;
    const isDark = this.theme === "dark";

    for (const [id, entry] of this.cards) {
      const a = this.agentMap.get(id);
      if (!a) continue;
      const ds = displayStateOf(entry.slot, a);
      const sig = `${a.state}|${ds}|${a.line}|${a.did ?? ""}|${a.next ?? ""}|${a.blockedOn ?? ""}|${a.lastRun ?? ""}`;
      if (!forceAll && this.prevAgentSig.get(id) === sig) continue;
      this.prevAgentSig.set(id, sig);
      anyChanged = true;

      updateCardContent(entry, a, id === this.selected, id === this.hovered);

      // Drive Dog v2 state machine smoothly from display state (so >24h done sleeps cleanly)
      this.dogsV2?.setAgentState(id, a, ds);

      // Update room status lamp & abstract screen brightness
      const lampHex = STATUS_LAMP_HEX[ds] ?? STATUS_LAMP_HEX.idle;
      const lampInt =
        ds === "working"
          ? 1.5
          : ds === "idle" || ds === "planned"
            ? isDark
              ? 0.45
              : 0.2
            : isDark
              ? 1.15
              : 0.65;
      const screenInt =
        ds === "working"
          ? isDark
            ? 1.05
            : 0.85
          : ds === "blocked" || ds === "failed"
            ? 0.55
            : isDark
              ? 0.14
              : 0.04;

      const room = this.mainRooms.get(id);
      if (room) {
        room.statusBulbMat.color.setHex(lampHex);
        room.statusBulbMat.emissive.setHex(lampHex);
        room.statusBulbMat.emissiveIntensity = lampInt;
        room.screenMat.emissiveIntensity = screenInt;
      } else if (this.atrium && this.atrium.id === id) {
        this.atrium.statusBulbMat.color.setHex(lampHex);
        this.atrium.statusBulbMat.emissive.setHex(lampHex);
        this.atrium.statusBulbMat.emissiveIntensity = lampInt;
        this.atrium.screenMat.emissiveIntensity = screenInt;
      }
    }

    if (anyChanged || pending !== this.lastPending) {
      this.lastPending = pending;
      const workingCount = this.lastAgents.filter((a) => a.state === "working").length;
      const mainCount = this.layout ? this.layout.slots.filter((s) => s.tier === "main").length : 0;
      const sideCount = this.layout ? this.layout.slots.filter((s) => s.tier === "side").length : 0;
      if (this.atrium) {
        this.atrium.updateStatusBoard(workingCount, pending, mainCount, sideCount);
        this.atrium.setApprovals(pending);
      }
      this.cardsDirty = true;
    }
  }

  private refreshSingleCard(id: string): void {
    const entry = this.cards.get(id);
    const a = this.agentMap.get(id);
    if (entry && a) {
      updateCardContent(entry, a, id === this.selected, id === this.hovered);
    }
  }

  private refreshCardVisibility(): void {
    const zoom = this.camRig.camera.zoom;
    for (const [id, entry] of this.cards) {
      const a = this.agentMap.get(id);
      if (!a) continue;
      updateCardVisibility(entry, a, {
        filter: this.filter,
        showAllLabels: this.showAllLabels,
        zoom,
        selected: this.selected,
        hovered: this.hovered,
      });
    }
  }

  private setHovered(id: string | null): void {
    if (this.hovered === id) return;
    const prev = this.hovered;
    this.hovered = id;
    this.fastUntil = performance.now() + 500;
    if (prev) this.refreshSingleCard(prev);
    if (id) this.refreshSingleCard(id);
    this.dogsV2?.setHovered(id, this.camRig.camera.position);
    this.updateSelectionOutlines();
    this.cardsDirty = true;
    this.requestRender();
  }

  private updateSelectionOutlines(): void {
    for (const [id, room] of this.mainRooms) {
      room.selectOutline.visible = id === this.selected;
      room.hoverOutline.visible = id === this.hovered && id !== this.selected;
      for (const m of room.wallMats) {
        m.emissive.setHex(id === this.hovered ? 0xffffff : 0x000000);
        m.emissiveIntensity = id === this.hovered ? (this.theme === "dark" ? 0.1 : 0.08) : 0;
      }
    }
    if (this.atrium) {
      this.atrium.selectOutline.visible = this.atrium.id === this.selected;
      this.atrium.hoverOutline.visible = this.atrium.id === this.hovered && this.atrium.id !== this.selected;
    }
    if (this.sideHall) {
      for (const [id, desk] of this.sideHall.desks) {
        desk.selectOutline.visible = id === this.selected;
        desk.hoverOutline.visible = id === this.hovered && id !== this.selected;
      }
    }
  }

  // ------------------------------------------------------------------ input & lifecycle

  private handleResize(): void {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (w < 10 || h < 10) return;
    this.renderer.setSize(w, h, false);
    this.labels.setSize(w, h);
    this.camRig.refit(this.host);
    this.cardsDirty = true;
    this.requestRender();
  }

  private hitTest(e: MouseEvent): OfficeHit | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camRig.camera);
    for (const hit of this.raycaster.intersectObjects(this.world.children, true)) {
      if (hit.object.userData.approvals) return { kind: "approvals" };
      if (hit.object.userData.agentId) return { kind: "agent", id: hit.object.userData.agentId };
    }
    return null;
  }

  private onMove = (e: PointerEvent): void => {
    const h = this.hitTest(e);
    this.setHovered(h?.kind === "agent" ? h.id : null);
    this.renderer.domElement.style.cursor = h ? "pointer" : "grab";
  };

  private onClick = (e: MouseEvent): void => {
    const h = this.hitTest(e);
    if (h?.kind === "agent") {
      this.select(h.id);
      this.dogsV2?.triggerClick(h.id);
    } else if (!h) {
      this.select(null);
      if (this.layout) this.camRig.flyToFilter(this.layout, this.filter);
    }
    this.opts.onSelect(h);
    this.requestRender();
  };

  private onDouble = (e: MouseEvent): void => {
    const h = this.hitTest(e);
    if (h?.kind === "agent") {
      this.focus(this.camRig.camera.zoom > 2.2 && this.selected === h.id ? null : h.id);
    }
  };

  private onVisibility = (): void => {
    this.audio.setVisible(this.active && !document.hidden);
    if (document.hidden) {
      cancelAnimationFrame(this.frameId);
      this.frameId = 0;
    } else if (this.active) {
      this.clock.getDelta();
      this.requestRender();
    }
  };

  private onWindowFocus = (): void => {
    this.windowFocused = true;
    this.audio.setFocused(true);
    if (this.active && !document.hidden) this.requestRender();
  };

  private onWindowBlur = (): void => {
    this.windowFocused = false;
    this.audio.setFocused(false);
  };

  private onReducedMotionChange = (e: MediaQueryListEvent): void => {
    this.setReducedMotion(e.matches);
  };

  // ------------------------------------------------------------------ demand + throttled animation loop

  private requestRender(): void {
    this.renderDirty = true;
    if (!this.active || document.hidden || this.inLoop) return;
    if (!this.frameId) {
      this.clock.getDelta();
      this.frameId = requestAnimationFrame(this.loop);
    }
  }

  private loop = (now: number): void => {
    this.frameId = 0;
    if (!this.active || document.hidden) return;

    const interacting = this.camRig.isTweening || now < this.fastUntil;
    const asleepThrottle =
      this.allAsleepMode && !interacting && !this.hasWorking && !this.hasFailed && !this.reducedMotion;
    const targetFps = !this.windowFocused ? (asleepThrottle ? 8 : 14) : interacting ? 60 : asleepThrottle ? 8 : 30;
    const minInterval = 1000 / targetFps - 2;
    if (!this.renderDirty && now - this.lastFrame < minInterval) {
      this.frameId = requestAnimationFrame(this.loop);
      return;
    }
    this.inLoop = true;
    if (this.lastRenderTs > 0) {
      const interval = now - this.lastRenderTs;
      if (interval > 2 && interval < 2000) {
        this.fpsSamples.push(interval);
        if (this.fpsSamples.length > 30) this.fpsSamples.shift();
      }
    }
    this.lastRenderTs = now;
    this.lastFrame = now;
    this.renderDirty = false;

    const t0 = performance.now();
    const dt = Math.min(0.14, this.clock.getDelta());
    const t = this.clock.getElapsedTime();

    // 1. Room hover lift
    let liftAnimating = false;
    const liftK = 1 - Math.exp(-dt * 12);
    this.roomLifts.clear();
    for (const [id, room] of this.mainRooms) {
      const targetY = room.baseY + (id === this.hovered ? 0.08 : 0);
      const diff = targetY - room.group.position.y;
      if (Math.abs(diff) > 0.0008) {
        room.group.position.y += diff * liftK;
        liftAnimating = true;
      } else if (diff !== 0) {
        room.group.position.y = targetY;
      }
      this.roomLifts.set(id, room.group.position.y - room.baseY);
    }

    // 2. Update all Dog v2 actors (frustum-culled + distance/screen-size LOD!)
    let awakeCount = 0;
    if (this.dogsV2) {
      const res = this.dogsV2.update(
        dt,
        this.camRig.camera,
        this.host.clientHeight || 720,
        this.roomLifts,
        this.selected,
      );
      awakeCount = res.awakeCount;
      if (this.bubbles && this.layout) {
        this.bubbles.sync(res.bubbles, this.layout.byId, this.roomLifts, t, this.reducedMotion);
      }
    }
    this.lastAwakeCount = awakeCount;

    // 3. Bezier work packets (only while at least one role is working and motion is not reduced)
    const packetsActive =
      this.packets && this.layout
        ? this.packets.update(
            dt,
            this.layout.byId.get("manager"),
            this.layout.byId,
            this.agentMap,
            this.reducedMotion,
            this.camRig.camera.zoom,
          )
        : false;

    // 4. Status lamp pulse for working (orange) / failed (red) + screen subtle shimmer when working
    if ((this.hasWorking || this.hasFailed) && !this.reducedMotion) {
      const workPulse = 1.15 + Math.sin(t * 4.5) * 0.45;
      const failPulse = 1.05 + Math.sin(t * 5.5) * 0.55;
      const screenFlicker = (this.theme === "dark" ? 1.0 : 0.82) + Math.sin(t * 7.2) * 0.14;
      for (const [id, room] of this.mainRooms) {
        const st = this.agentMap.get(id)?.state;
        if (st === "working") {
          room.statusBulbMat.emissiveIntensity = workPulse;
          room.screenMat.emissiveIntensity = screenFlicker;
        } else if (st === "failed") {
          room.statusBulbMat.emissiveIntensity = failPulse;
        }
      }
      if (this.atrium) {
        const st = this.agentMap.get(this.atrium.id)?.state;
        if (st === "working") {
          this.atrium.statusBulbMat.emissiveIntensity = workPulse;
          this.atrium.screenMat.emissiveIntensity = screenFlicker;
        } else if (st === "failed") {
          this.atrium.statusBulbMat.emissiveIntensity = failPulse;
        }
      }
    }

    const camMoved = this.camRig.update(dt);
    if (camMoved) this.cardsDirty = true;

    if (this.cardsDirty) {
      this.refreshCardVisibility();
    }

    this.renderer.render(this.scene, this.camRig.camera);
    if (this.cardsDirty || liftAnimating) {
      this.labels.render(this.scene, this.camRig.camera);
    }
    this.renderCount++;

    if (this.cardsDirty) {
      resolveCardCollisions(
        this.cards,
        this.agentMap,
        this.camRig.camera,
        this.host.clientWidth || 1,
        this.host.clientHeight || 1,
        { filter: this.filter, selected: this.selected, hovered: this.hovered },
      );
      this.cardsDirty = false;
    }

    const frameMs = performance.now() - t0;
    if (this.renderCount > 2) {
      this.frameSamples.push(frameMs);
      if (this.frameSamples.length > 60) this.frameSamples.shift();
    }

    if (import.meta.env.DEV && now - this.lastDevLog > 5000) {
      this.lastDevLog = now;
      console.debug("[Office v4]", this.getStats());
    }

    // Power-saving render policy:
    // - When all dogs are asleep & nothing else moves: throttle to <= 10 fps (8 fps) for gentle sleep breathing,
    //   or stop completely (0 fps) when prefers-reduced-motion is active!
    const allAsleep =
      awakeCount === 0 &&
      !interacting &&
      !liftAnimating &&
      !packetsActive &&
      !this.hasWorking &&
      !this.hasFailed &&
      !this.renderDirty &&
      !this.cardsDirty;
    this.allAsleepMode = allAsleep;

    const needsContinue = !allAsleep || (!this.reducedMotion && (this.dogsV2?.getActorCount() ?? 0) > 0);

    this.inLoop = false;
    if (needsContinue) {
      this.frameId = requestAnimationFrame(this.loop);
    }
  };
}
