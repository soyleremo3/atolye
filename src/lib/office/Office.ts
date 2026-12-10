/**
 * Atolye Agent Office v4 — Isometric Diorama Engine (Phase 2: static diorama + lighting + props + cards).
 * Keeps the exact public API of legacy DogOffice so AgentsOffice3D switches cleanly via settings toggle.
 *
 * Performance commitments:
 * - pixelRatio <= 1.5
 * - shadow map updated only when layout or theme changes (autoUpdate = false)
 * - shared geometry/material pool (BuildKit) + InstancedMesh for Side Hall desks
 * - 30 fps idle / 60 fps during camera interaction or tweening; 0 fps when hidden/inactive
 * - full GPU resource disposal in dispose()
 */
import * as THREE from "three";
import { CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { buildAtrium, type BuiltAtrium } from "./build/atrium";
import { buildDioramaBase } from "./build/diorama";
import { BuildKit } from "./build/furniture";
import { buildMainRoom, type BuiltRoom } from "./build/room";
import { buildSideHall, type BuiltSideHall } from "./build/sideHall";
import { OfficeCamera } from "./camera";
import { createCard, updateCardContent, updateCardVisibility, type CardEntry } from "./cards";
import { computeLayout, type OfficeLayout } from "./layout";
import { PALETTES } from "./palette";
import type { OfficeAgent, OfficeFilter, OfficeHit, OfficeOptions, OfficeState, OfficeTheme } from "./types";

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

  private hemi: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;
  private fill: THREE.DirectionalLight;

  private theme: OfficeTheme;
  private filter: OfficeFilter = "all";
  private kit: BuildKit | null = null;
  private layout: OfficeLayout | null = null;
  private mainRooms = new Map<string, BuiltRoom>();
  private atrium: BuiltAtrium | null = null;
  private sideHall: BuiltSideHall | null = null;
  private cards = new Map<string, CardEntry>();

  private lastAgents: OfficeAgent[] = [];
  private agentMap = new Map<string, OfficeAgent>();
  private lastPending = 0;
  private layoutKey = "";

  private selected: string | null = null;
  private hovered: string | null = null;
  private showAllLabels = true;
  private active = true;
  private frameId = 0;
  private fastUntil = 0;
  private lastFrame = 0;

  constructor(private host: HTMLElement, private opts: OfficeOptions) {
    this.theme = opts.theme ?? "light";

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
    sun.position.set(-15, 28, 13);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 3.5;
    this.sun = sun;
    this.scene.add(sun);
    this.scene.add(sun.target);

    this.fill = new THREE.DirectionalLight(0xffe5cc, 0.45);
    this.fill.position.set(18, 11, -10);
    this.scene.add(this.fill);
    this.applyLighting();

    const el = this.renderer.domElement;
    el.addEventListener("pointermove", this.onMove);
    el.addEventListener("click", this.onClick);
    el.addEventListener("dblclick", this.onDouble);
    document.addEventListener("visibilitychange", this.onVisibility);

    this.resize = new ResizeObserver(() => this.handleResize());
    this.resize.observe(host);
    this.handleResize();

    const bumpFast = () => {
      this.fastUntil = performance.now() + 900;
    };
    this.camRig.controls.addEventListener("start", () => {
      this.fastUntil = Infinity;
    });
    this.camRig.controls.addEventListener("end", bumpFast);
    this.camRig.controls.addEventListener("change", () => {
      if (this.fastUntil !== Infinity) bumpFast();
    });

    this.frameId = requestAnimationFrame(this.loop);
  }

  // ------------------------------------------------------------------ public API (DogOffice-compatible)

  setAgents(agents: OfficeAgent[], pendingApprovals: number): void {
    this.lastAgents = agents;
    this.lastPending = pendingApprovals;
    this.agentMap = new Map(agents.map((a) => [a.id, a]));

    const key = agents
      .map((a) => `${a.id}:${a.tier ?? ""}:${a.department ?? a.team}:${a.agent === false ? 0 : 1}:${a.label}:${a.state === "planned" ? 1 : 0}`)
      .join("|");

    if (key !== this.layoutKey) {
      this.layoutKey = key;
      this.rebuild(true);
    }

    this.refreshDynamicState();
  }

  setTheme(theme: OfficeTheme): void {
    if (this.theme === theme) return;
    this.theme = theme;
    this.applyLighting();
    if (this.lastAgents.length) {
      const prevTarget = this.camRig.controls.target.clone();
      const prevPos = this.camRig.camera.position.clone();
      const prevZoom = this.camRig.camera.zoom;
      this.rebuild(false);
      this.camRig.controls.target.copy(prevTarget);
      this.camRig.camera.position.copy(prevPos);
      this.camRig.camera.zoom = prevZoom;
      this.handleResize();
      this.refreshDynamicState();
    }
  }

  setFilter(filter: OfficeFilter, immediate = false): void {
    this.filter = filter;
    this.fastUntil = performance.now() + 900;
    if (this.layout) {
      this.camRig.flyToFilter(this.layout, filter, immediate);
    }
    this.refreshCardVisibility();
  }

  focus(id: string | null, zoom = 2.45): void {
    this.fastUntil = performance.now() + 900;
    if (!this.layout) return;
    if (!id) {
      this.camRig.flyToFilter(this.layout, this.filter);
      return;
    }
    const slot = this.layout.byId.get(id);
    if (!slot) return;
    const z = slot.kind === "atrium" ? Math.min(zoom, 1.95) : slot.kind === "side-desk" ? Math.max(zoom, 2.55) : zoom;
    this.camRig.flyTo({ center: slot.center, zoom: z }, 0.7);
  }

  focusDepartment(deptId: string | null): void {
    this.fastUntil = performance.now() + 900;
    if (!this.layout) return;
    if (!deptId) {
      this.camRig.flyToFilter(this.layout, this.filter);
      return;
    }
    if (deptId === "side") {
      this.setFilter("side");
      return;
    }
    const preset = this.layout.deptPresets[deptId as keyof OfficeLayout["deptPresets"]];
    if (preset) this.camRig.flyTo(preset, 0.7);
  }

  select(id: string | null): void {
    const prev = this.selected;
    this.selected = id;
    this.updateSelectionOutlines();
    if (prev && prev !== id) this.refreshSingleCard(prev);
    if (id) this.refreshSingleCard(id);
  }

  setInsets(left: number, right: number): void {
    this.camRig.setInsets(left, right);
    this.handleResize();
  }

  setShowAllLabels(all: boolean): void {
    this.showAllLabels = all;
    this.refreshCardVisibility();
  }

  setActive(active: boolean): void {
    this.active = active;
    this.labels.domElement.style.display = active ? "" : "none";
    if (active && !document.hidden) {
      this.clock.getDelta();
      if (!this.frameId) this.frameId = requestAnimationFrame(this.loop);
    }
  }

  stateOf(id: string): OfficeState | null {
    return this.agentMap.get(id)?.state ?? null;
  }

  dispose(): void {
    cancelAnimationFrame(this.frameId);
    this.frameId = 0;
    this.resize.disconnect();
    document.removeEventListener("visibilitychange", this.onVisibility);
    const el = this.renderer.domElement;
    el.removeEventListener("pointermove", this.onMove);
    el.removeEventListener("click", this.onClick);
    el.removeEventListener("dblclick", this.onDouble);
    this.camRig.dispose();
    this.clearScene();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    el.remove();
    this.labels.domElement.remove();
  }

  // ------------------------------------------------------------------ build & theme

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
  }

  private clearScene(): void {
    for (const c of this.cards.values()) c.obj.removeFromParent();
    this.cards.clear();
    this.mainRooms.clear();
    this.atrium = null;
    this.sideHall = null;
    this.world.clear();
    this.kit?.dispose();
    this.kit = null;
  }

  private rebuild(resetCamera: boolean): void {
    this.clearScene();
    const pal = PALETTES[this.theme];
    const kit = new BuildKit(pal, this.theme === "dark");
    this.kit = kit;

    const layout = computeLayout(this.lastAgents);
    this.layout = layout;

    // 1. Stepped diorama base, plinth, stairs, corner trees
    this.world.add(buildDioramaBase(kit, layout));

    // 2. Main rooms & wall-less Manager Atrium
    const bridgeSlot = layout.byId.get("bridge");
    const infoSlot = layout.byId.get("info");
    let roomIdx = 0;

    for (const slot of layout.slots) {
      const agent = this.agentMap.get(slot.id);
      if (!agent) continue;

      if (slot.kind === "atrium") {
        const atrium = buildAtrium(kit, slot, agent, bridgeSlot, infoSlot);
        this.world.add(atrium.group);
        this.atrium = atrium;
      } else if (slot.kind === "main-room") {
        const room = buildMainRoom(kit, slot, agent, roomIdx++);
        this.world.add(room.group);
        this.mainRooms.set(slot.id, room);
      }
    }

    // 3. Lower-terrace Side Team Hall (InstancedMesh desks + lounge cushions)
    const sideHall = buildSideHall(kit, layout, this.agentMap);
    this.world.add(sideHall.group);
    this.sideHall = sideHall;

    // 4. Frosted-glass CSS2D cards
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

    // Fit directional shadow frustum tightly around diorama bounds & refresh shadow map once
    const s = this.sun.shadow.camera as THREE.OrthographicCamera;
    const half = Math.max(layout.bounds.w, layout.bounds.d) / 2 + 4.5;
    s.left = s.bottom = -half;
    s.right = s.top = half;
    s.near = 2;
    s.far = 75;
    s.updateProjectionMatrix();
    this.renderer.shadowMap.needsUpdate = true;

    if (resetCamera) {
      this.camRig.resetToOverview(layout, this.host);
      if (this.filter !== "all") {
        this.camRig.flyToFilter(layout, this.filter, true);
      }
    } else {
      this.camRig.setBounds(layout);
    }

    this.updateSelectionOutlines();
  }

  private refreshDynamicState(): void {
    const workingCount = this.lastAgents.filter((a) => a.state === "working").length;
    const mainCount = this.layout ? this.layout.slots.filter((s) => s.tier === "main").length : 0;
    const sideCount = this.layout ? this.layout.slots.filter((s) => s.tier === "side").length : 0;

    if (this.atrium) {
      this.atrium.updateStatusBoard(workingCount, this.lastPending, mainCount, sideCount);
      this.atrium.setApprovals(this.lastPending);
    }

    for (const [id, entry] of this.cards) {
      const a = this.agentMap.get(id);
      if (!a) continue;
      updateCardContent(entry, a, id === this.selected, id === this.hovered);
    }
    this.refreshCardVisibility();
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
    this.updateSelectionOutlines();
    this.refreshCardVisibility();
  }

  private updateSelectionOutlines(): void {
    for (const [id, room] of this.mainRooms) {
      room.selectOutline.visible = id === this.selected;
      room.hoverOutline.visible = id === this.hovered && id !== this.selected;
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

  // ------------------------------------------------------------------ input & resize

  private handleResize(): void {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.labels.setSize(w, h);
    this.camRig.fit(this.host);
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
    } else if (!h) {
      this.select(null);
      if (this.layout) this.camRig.flyToFilter(this.layout, this.filter);
    }
    this.opts.onSelect(h);
  };

  private onDouble = (e: MouseEvent): void => {
    const h = this.hitTest(e);
    if (h?.kind === "agent") {
      this.focus(this.camRig.camera.zoom > 2.0 && this.selected === h.id ? null : h.id);
    }
  };

  private onVisibility = (): void => {
    if (!document.hidden && this.active && !this.frameId) {
      this.clock.getDelta();
      this.frameId = requestAnimationFrame(this.loop);
    }
  };

  // ------------------------------------------------------------------ render loop

  private loop = (now: number): void => {
    if (!this.active || document.hidden) {
      this.frameId = 0;
      return;
    }
    this.frameId = requestAnimationFrame(this.loop);

    const fast = this.camRig.isTweening || now < this.fastUntil;
    if (!fast && now - this.lastFrame < 1000 / 30 - 2) return;
    this.lastFrame = now;

    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.getElapsedTime();

    // Subtle room hover lift (0.08 units)
    const liftK = 1 - Math.exp(-dt * 12);
    for (const [id, room] of this.mainRooms) {
      const targetY = room.baseY + (id === this.hovered ? 0.08 : 0);
      room.group.position.y += (targetY - room.group.position.y) * liftK;
    }

    // Subtle bridge server rack LED shimmer (non-agent hardware indicator)
    if (this.atrium) {
      const baseInt = this.theme === "dark" ? 1.35 : 0.75;
      this.atrium.bridgeLeds.forEach((m, i) => {
        m.emissiveIntensity = baseInt + Math.sin(t * (2.4 + i * 0.7) + i * 1.9) * 0.3;
      });
    }

    this.camRig.update(dt);
    this.refreshCardVisibility();
    this.renderer.render(this.scene, this.camRig.camera);
    this.labels.render(this.scene, this.camRig.camera);
  };
}
