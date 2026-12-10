/**
 * Isometric orthographic camera rig with smooth 700ms easeInOutCubic tweening
 * and viewport fitting that respects floating UI panel insets.
 */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { WALL_HEIGHT, type CameraTarget, type OfficeLayout } from "./layout";
import type { OfficeFilter } from "./types";

const ISO_DIST = 64;
// Azimuth 45 deg, elevation ~35 deg (true isometric proportion)
const ISO_OFFSET = new THREE.Vector3(
  ISO_DIST * Math.cos((35 * Math.PI) / 180) * Math.sin((45 * Math.PI) / 180),
  ISO_DIST * Math.sin((35 * Math.PI) / 180),
  ISO_DIST * Math.cos((35 * Math.PI) / 180) * Math.cos((45 * Math.PI) / 180),
);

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

export class OfficeCamera {
  readonly camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 400);
  readonly controls: OrbitControls;
  private tween: TweenState | null = null;
  private insets = { left: 296, right: 326 };
  private bounds = { minX: -11, maxX: 11, minZ: -11.5, maxZ: 12 };
  private overviewCenter = new THREE.Vector3(0, 0, 0);

  constructor(domElement: HTMLElement) {
    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minZoom = 0.55;
    this.controls.maxZoom = 3.4;
    this.controls.minPolarAngle = 0.56;
    this.controls.maxPolarAngle = 1.08;
    this.controls.screenSpacePanning = true;
  }

  get isTweening(): boolean {
    return this.tween !== null;
  }

  setInsets(left: number, right: number): void {
    this.insets = { left, right };
  }

  setBounds(layout: OfficeLayout): void {
    this.bounds = { ...layout.bounds };
    const c = layout.presets.all.center;
    this.overviewCenter.set(c.x, c.y, c.z);
  }

  resetToOverview(layout: OfficeLayout, host: HTMLElement): void {
    this.setBounds(layout);
    const p = layout.presets.all;
    this.controls.target.set(p.center.x, p.center.y, p.center.z);
    this.camera.position.copy(this.controls.target).add(ISO_OFFSET);
    this.camera.zoom = p.zoom;
    this.tween = null;
    this.fit(host);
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

  flyToFilter(layout: OfficeLayout, filter: OfficeFilter, immediate = false): void {
    this.flyTo(layout.presets[filter], 0.7, immediate);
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

  /** Fits the entire diorama bounding box neatly inside the available center viewport. */
  fit(host: HTMLElement): void {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    // Project bounds using the canonical overview camera pose so panning/zooming never skews frustum centering
    const refCam = new THREE.OrthographicCamera();
    refCam.position.copy(this.overviewCenter).add(ISO_OFFSET);
    refCam.lookAt(this.overviewCenter);
    refCam.updateMatrixWorld(true);

    const pad = 1.45;
    const xs = [this.bounds.minX - pad, this.bounds.maxX + pad];
    const zs = [this.bounds.minZ - pad, this.bounds.maxZ + pad];
    const ys = [-1.1, WALL_HEIGHT + 1.8];

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const v = new THREE.Vector3();
    for (const x of xs) {
      for (const z of zs) {
        for (const y of ys) {
          v.set(x, y, z).applyMatrix4(refCam.matrixWorldInverse);
          minX = Math.min(minX, v.x);
          maxX = Math.max(maxX, v.x);
          minY = Math.min(minY, v.y);
          maxY = Math.max(maxY, v.y);
        }
      }
    }

    const x0 = Math.min(this.insets.left, w * 0.28);
    const x1 = w - Math.min(this.insets.right, w * 0.28);
    const y0 = 64;
    const y1 = h - 58;
    const scale = Math.max(
      (maxX - minX) / Math.max(80, x1 - x0),
      (maxY - minY) / Math.max(80, y1 - y0),
    );
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    this.camera.left = cx - ((x0 + x1) / 2) * scale;
    this.camera.right = this.camera.left + w * scale;
    this.camera.top = cy + ((y0 + y1) / 2) * scale;
    this.camera.bottom = this.camera.top - h * scale;
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.controls.dispose();
  }
}
