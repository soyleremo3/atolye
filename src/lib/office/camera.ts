/**
 * Isometric orthographic camera rig with exact bounding-box framing into the visible canvas area
 * (respecting panel insets with ~6-7% margin), recomputed on resize, and smooth 700ms easeInOutCubic tweening.
 */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Box3Data, CameraTarget, OfficeLayout } from "./layout";
import type { OfficeFilter } from "./types";

const ISO_DIST = 64;
// Azimuth 45 deg, elevation ~35 deg
const ISO_OFFSET = new THREE.Vector3(
  ISO_DIST * Math.cos((35 * Math.PI) / 180) * Math.sin((45 * Math.PI) / 180),
  ISO_DIST * Math.sin((35 * Math.PI) / 180),
  ISO_DIST * Math.cos((35 * Math.PI) / 180) * Math.cos((45 * Math.PI) / 180),
);

/** Base frustum vertical span in world units at zoom = 1. */
const BASE_WORLD_H = 24;

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

type TweenState = {
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  fromZoom: number;
  toZoom: number;
  elapsed: number;
  duration: number;
};

export type SavedCameraState = {
  target: [number, number, number];
  position: [number, number, number];
  zoom: number;
};

export class OfficeCamera {
  readonly camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 400);
  readonly controls: OrbitControls;
  private tween: TweenState | null = null;
  private insets = { left: 16, right: 326, top: 64, bottom: 60 };
  private hostSize = { w: 1200, h: 720 };
  private activeBox: Box3Data | null = null;
  private activeMargin = 0.065;

  constructor(domElement: HTMLElement) {
    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minZoom = 0.45;
    this.controls.maxZoom = 4.5;
    this.controls.minPolarAngle = 0.56;
    this.controls.maxPolarAngle = 1.08;
    this.controls.screenSpacePanning = true;
  }

  get isTweening(): boolean {
    return this.tween !== null;
  }

  setInsets(left: number, right: number): void {
    this.insets.left = left;
    this.insets.right = right;
  }

  /**
   * Updates the orthographic projection matrix so that `controls.target` (camera-space origin)
   * always projects to the exact center of the usable canvas area (left of right panel, between top & bottom bars).
   */
  updateFrustum(host: HTMLElement): void {
    const w = Math.max(1, host.clientWidth || 1);
    const h = Math.max(1, host.clientHeight || 1);
    this.hostSize = { w, h };

    const { ux, uy } = this.usableRect(w, h);
    const worldPerPx = BASE_WORLD_H / h;

    // Keep frustum symmetric around 0 and apply pixel-space view offset so `controls.target`
    // stays dead-center at (ux, uy) at EVERY zoom level (Three.js scales asymmetric cx by zoom!).
    const halfW = (w * 0.5) * worldPerPx;
    const halfH = (h * 0.5) * worldPerPx;
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.setViewOffset(w, h, w * 0.5 - ux, h * 0.5 - uy, w, h);
    this.camera.updateProjectionMatrix();
  }

  private usableRect(w: number, h: number) {
    const x0 = Math.min(this.insets.left, w * 0.32);
    // Respect right-panel inset faithfully so single-room & dept focus never lands under the panel
    const x1 = w - Math.min(this.insets.right > 24 ? this.insets.right + 12 : this.insets.right, w * 0.48);
    const y0 = Math.min(this.insets.top, h * 0.16);
    const y1 = h - Math.min(this.insets.bottom, h * 0.16);
    const availW = Math.max(140, x1 - x0);
    const availH = Math.max(120, y1 - y0);
    return { x0, x1, y0, y1, availW, availH, ux: (x0 + x1) / 2, uy: (y0 + y1) / 2 };
  }

  /**
   * Computes exact target center & zoom so the given 3D world box fits inside the usable viewport
   * with `margin` fraction (~0.065 = 6.5%) breathing room on all sides.
   */
  computeTargetForBox(box: Box3Data, margin = 0.065): CameraTarget {
    const cx = (box.minX + box.maxX) / 2;
    const cy = (box.minY + box.maxY) / 2;
    const cz = (box.minZ + box.maxZ) / 2;

    const refCam = new THREE.OrthographicCamera();
    refCam.position.set(cx, cy, cz).add(ISO_OFFSET);
    refCam.lookAt(cx, cy, cz);
    refCam.updateMatrixWorld(true);

    let minVX = Infinity;
    let maxVX = -Infinity;
    let minVY = Infinity;
    let maxVY = -Infinity;
    const v = new THREE.Vector3();
    for (const x of [box.minX, box.maxX]) {
      for (const y of [box.minY, box.maxY]) {
        for (const z of [box.minZ, box.maxZ]) {
          v.set(x, y, z).applyMatrix4(refCam.matrixWorldInverse);
          minVX = Math.min(minVX, v.x);
          maxVX = Math.max(maxVX, v.x);
          minVY = Math.min(minVY, v.y);
          maxVY = Math.max(maxVY, v.y);
        }
      }
    }

    const spanX = Math.max(1, maxVX - minVX);
    const spanY = Math.max(1, maxVY - minVY);
    const { availW, availH } = this.usableRect(this.hostSize.w, this.hostSize.h);
    const fill = Math.max(0.5, 1 - margin * 2);
    const neededWorldPerPx = Math.max(spanX / (availW * fill), spanY / (availH * fill));
    const baseWorldPerPx = BASE_WORLD_H / Math.max(1, this.hostSize.h);
    const zoom = Math.max(0.5, Math.min(4.2, baseWorldPerPx / neededWorldPerPx));

    return { center: { x: cx, y: cy, z: cz }, zoom };
  }

  /** Resets camera immediately to fit the given filter preset box. */
  resetToFilter(layout: OfficeLayout, filter: OfficeFilter, host: HTMLElement): void {
    this.updateFrustum(host);
    const box = layout.presetBoxes[filter];
    const margin = filter === "all" ? 0.044 : filter === "main" ? 0.045 : 0.052;
    this.activeBox = box;
    this.activeMargin = margin;
    const t = this.computeTargetForBox(box, margin);
    this.controls.target.set(t.center.x, t.center.y, t.center.z);
    this.camera.position.copy(this.controls.target).add(ISO_OFFSET);
    this.camera.zoom = t.zoom;
    this.camera.updateProjectionMatrix();
    this.tween = null;
  }

  /** Recomputes frustum and preserves exact fit for the active preset on resize / inset change. */
  refit(host: HTMLElement): void {
    this.updateFrustum(host);
    if (!this.activeBox) return;
    const t = this.computeTargetForBox(this.activeBox, this.activeMargin);
    if (this.tween) {
      this.tween.toTarget.set(t.center.x, t.center.y, t.center.z);
      this.tween.toZoom = t.zoom;
    } else {
      const delta = new THREE.Vector3(t.center.x, t.center.y, t.center.z).sub(this.controls.target);
      this.controls.target.add(delta);
      this.camera.position.add(delta);
      this.camera.zoom = t.zoom;
      this.camera.updateProjectionMatrix();
    }
  }

  flyToBox(box: Box3Data, margin = 0.07, durationSec = 0.7, immediate = false): void {
    this.activeBox = box;
    this.activeMargin = margin;
    const target = this.computeTargetForBox(box, margin);
    this.flyTo(target, durationSec, immediate);
  }

  flyToFilter(layout: OfficeLayout, filter: OfficeFilter, immediate = false): void {
    const box = layout.presetBoxes[filter];
    const margin = filter === "all" ? 0.044 : filter === "main" ? 0.045 : 0.052;
    this.flyToBox(box, margin, 0.7, immediate);
  }

  flyTo(target: CameraTarget, durationSec = 0.7, immediate = false): void {
    const dest = new THREE.Vector3(target.center.x, target.center.y, target.center.z);
    if (immediate) {
      const delta = dest.clone().sub(this.controls.target);
      this.controls.target.add(delta);
      this.camera.position.add(delta);
      this.camera.zoom = target.zoom;
      this.camera.updateProjectionMatrix();
      this.tween = null;
      return;
    }
    this.tween = {
      fromTarget: this.controls.target.clone(),
      toTarget: dest,
      fromZoom: this.camera.zoom,
      toZoom: target.zoom,
      elapsed: 0,
      duration: Math.max(0.12, durationSec),
    };
  }

  clearActiveBox(): void {
    this.activeBox = null;
  }

  getState(): SavedCameraState {
    const t = this.controls.target;
    const p = this.camera.position;
    return {
      target: [t.x, t.y, t.z],
      position: [p.x, p.y, p.z],
      zoom: this.camera.zoom,
    };
  }

  setState(state: SavedCameraState, host: HTMLElement): void {
    this.activeBox = null;
    this.tween = null;
    this.controls.target.set(state.target[0], state.target[1], state.target[2]);
    this.camera.position.set(state.position[0], state.position[1], state.position[2]);
    this.camera.zoom = state.zoom;
    this.updateFrustum(host);
    this.controls.update();
  }

  /** Updates active tween and OrbitControls. Returns true if the camera moved. */
  update(dt: number): boolean {
    let moved = false;
    if (this.tween) {
      this.tween.elapsed += dt;
      const u = Math.min(1, this.tween.elapsed / this.tween.duration);
      const e = easeInOutCubic(u);
      const nextTarget = this.tween.fromTarget.clone().lerp(this.tween.toTarget, e);
      const delta = nextTarget.sub(this.controls.target);
      this.controls.target.add(delta);
      this.camera.position.add(delta);
      this.camera.zoom = this.tween.fromZoom + (this.tween.toZoom - this.tween.fromZoom) * e;
      this.camera.updateProjectionMatrix();
      moved = true;
      if (u >= 1) this.tween = null;
    }
    this.controls.update();
    return moved;
  }

  dispose(): void {
    this.controls.dispose();
  }
}
