/**
 * Dev-only Dog v2 Studio Preview (docs/ofis-v4-kopek.md Stage 1b).
 * Lazy-loaded from Settings -> Gelistirici -> "Kopek studyosu" (hidden in packaged builds).
 * Modes:
 * - "Döner tabla": single hero turntable (3/4, Ön, Yan, Yakın Yüz, Arka, İskelet)
 * - "Tüm varyantlar (13)": spacious 3-row non-overlapping grid of all 9 main + 4 side variants
 * - "Ofis ölçeği": side-by-side hero close-up + real Office v4 ~40 px silhouette check (Light & Dark)
 */
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { Moon, Sun, X } from "lucide-react";
import {
  areDogArchetypesLoaded,
  createDogV2,
  DOG_BONE_NAMES,
  preloadDogArchetypes,
  type BuiltDogV2,
} from "../lib/office/actor/dogModel";
import { listStudioDogVariants } from "../lib/office/actor/dogVariants";

type StudioMode = "single" | "lineup" | "officeScale";
type StudioAngle = "threeQuarter" | "front" | "side" | "face" | "back";
type StudioTheme = "light" | "dark";

type CameraPreset = {
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
};

const ANGLE_PRESETS: Record<StudioAngle, { label: string; cam: CameraPreset }> = {
  threeQuarter: { label: "3/4 Açı", cam: { pos: [1.14, 0.72, 1.28], target: [0, 0.39, 0.04], fov: 32 } },
  front: { label: "Ön", cam: { pos: [0, 0.54, 1.62], target: [0, 0.4, 0.05], fov: 30 } },
  side: { label: "Yan", cam: { pos: [1.62, 0.48, 0.0], target: [0, 0.39, 0.0], fov: 30 } },
  face: { label: "Yakın Yüz", cam: { pos: [0.19, 0.63, 0.94], target: [0, 0.57, 0.34], fov: 26 } },
  back: { label: "Arka", cam: { pos: [-0.46, 0.68, -1.55], target: [0, 0.4, -0.04], fov: 31 } },
};

// Elevated 3-row grid camera: every single one of the 13 dogs and labels has clean space (zero overlap!)
const LINEUP_CAM: CameraPreset = {
  pos: [0, 5.15, 8.2],
  target: [0, 0.2, 0.08],
  fov: 32,
};

export type DogStudioHandle = {
  isReady: () => boolean;
  setMode: (m: StudioMode) => void;
  setAngle: (a: StudioAngle) => void;
  setTheme: (t: StudioTheme) => void;
  setVariant: (id: string) => void;
  setShowSkeleton: (v: boolean) => void;
  getStats: () => {
    triangles: number;
    drawCalls: number;
    dogTriangles: number;
    dogDrawCalls: number;
    bones: number;
    variants: number;
  };
};

export default function DogStudioModal({ onClose }: { onClose: () => void }) {
  const variants = useMemo(() => listStudioDogVariants(), []);
  const [ready, setReady] = useState(() => areDogArchetypesLoaded());
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [mode, setMode] = useState<StudioMode>("single");
  const [angle, setAngle] = useState<StudioAngle>("threeQuarter");
  const [theme, setTheme] = useState<StudioTheme>("light");
  const [variantId, setVariantId] = useState<string>(variants[0]?.id ?? "manager");
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [hud, setHud] = useState({
    triangles: 0,
    drawCalls: 0,
    dogTriangles: 0,
    dogDrawCalls: 4,
    bones: DOG_BONE_NAMES.length,
  });

  const modeRef = useRef<StudioMode>(mode);
  modeRef.current = mode;

  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<{
    renderer: THREE.WebGLRenderer;
    labels: CSS2DRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    officeCam: THREE.PerspectiveCamera;
    controls: OrbitControls;
    world: THREE.Group;
    hemi: THREE.HemisphereLight;
    key: THREE.DirectionalLight;
    fill: THREE.DirectionalLight;
    rim: THREE.DirectionalLight;
    plinthMat: THREE.MeshStandardMaterial;
    dogs: BuiltDogV2[];
    extras: { dispose: () => void }[];
    renderNow: () => void;
  } | null>(null);

  // Preload SDF-generated dog-v2.glb once
  useEffect(() => {
    if (ready) return;
    let alive = true;
    preloadDogArchetypes()
      .then(() => {
        if (alive) setReady(true);
      })
      .catch((e) => {
        if (alive) setLoadErr(String(e));
      });
    return () => {
      alive = false;
    };
  }, [ready]);

  // Close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Expose automation handle for Stage 1b verification shots
  useEffect(() => {
    const w = window as unknown as { __dogStudio?: DogStudioHandle };
    w.__dogStudio = {
      isReady: () => ready && !!sceneRef.current && sceneRef.current.dogs.length > 0,
      setMode,
      setAngle,
      setTheme,
      setVariant: setVariantId,
      setShowSkeleton,
      getStats: () => {
        const s = sceneRef.current;
        const dogTriangles = s?.dogs[0]?.triangles ?? 0;
        return {
          triangles: s ? s.renderer.info.render.triangles : 0,
          drawCalls: s ? s.renderer.info.render.calls : 0,
          dogTriangles,
          dogDrawCalls: 4, // body SkinnedMesh + glossy eyes + wet nose + collar/tag
          bones: DOG_BONE_NAMES.length,
          variants: variants.length,
        };
      },
    };
    return () => {
      delete w.__dogStudio;
    };
  }, [ready, variants.length]);

  // Setup WebGL studio once
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);

    const labels = new CSS2DRenderer();
    labels.domElement.className = "dog-studio-labels";
    host.appendChild(labels.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.05, 60);
    // Dedicated secondary camera calibrated to real Office v4 overview distance (~40 px dog height!)
    const officeCam = new THREE.PerspectiveCamera(32, 1, 0.1, 80);
    officeCam.position.set(11.8, 12.6, 13.8);
    officeCam.lookAt(0, 0.36, 0);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false;
    controls.minDistance = 0.45;
    controls.maxDistance = 18;
    controls.maxPolarAngle = Math.PI * 0.49;

    const hemi = new THREE.HemisphereLight(0xfff9f0, 0xd8c3aa, 1.35);
    const key = new THREE.DirectionalLight(0xfff4e4, 1.85);
    key.position.set(2.4, 4.2, 3.2);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0005;

    const fill = new THREE.DirectionalLight(0xe4ecff, 0.65);
    fill.position.set(-3.2, 1.8, 1.6);

    const rim = new THREE.DirectionalLight(0xffe7c8, 0.78);
    rim.position.set(-1.6, 2.2, -3.4);

    scene.add(hemi, key, fill, rim);

    const plinthMat = new THREE.MeshStandardMaterial({ color: 0xf0e4d2, roughness: 0.9, metalness: 0.02 });
    const world = new THREE.Group();
    scene.add(world);

    let rendering = false;
    const renderNow = () => {
      if (rendering) return;
      rendering = true;
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);

      if (modeRef.current === "officeScale") {
        // Side-by-side split viewport: Left 58% = Hero Close-up 3/4, Right 42% = Real Office v4 (~40 px) view!
        const leftW = Math.floor(w * 0.58);
        const rightW = w - leftW;

        renderer.setScissorTest(true);

        // Left pane: Hero 3/4 close-up
        renderer.setViewport(0, 0, leftW, h);
        renderer.setScissor(0, 0, leftW, h);
        camera.aspect = leftW / h;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);

        // Right pane: Real Office v4 isometric distance (dog renders at ~40-44 px tall!)
        renderer.setViewport(leftW, 0, rightW, h);
        renderer.setScissor(leftW, 0, rightW, h);
        officeCam.aspect = rightW / h;
        officeCam.updateProjectionMatrix();
        renderer.render(scene, officeCam);

        renderer.setScissorTest(false);
        labels.render(scene, camera);
      } else {
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, w, h);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
        labels.render(scene, camera);
      }

      const s = sceneRef.current;
      setHud({
        triangles: renderer.info.render.triangles,
        drawCalls: renderer.info.render.calls,
        dogTriangles: s?.dogs[0]?.triangles ?? 0,
        dogDrawCalls: 4,
        bones: DOG_BONE_NAMES.length,
      });
      rendering = false;
    };

    const resize = () => {
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      labels.setSize(w, h);
      renderNow();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    controls.addEventListener("change", renderNow);

    sceneRef.current = {
      renderer,
      labels,
      scene,
      camera,
      officeCam,
      controls,
      world,
      hemi,
      key,
      fill,
      rim,
      plinthMat,
      dogs: [],
      extras: [],
      renderNow,
    };
    resize();

    return () => {
      ro.disconnect();
      controls.removeEventListener("change", renderNow);
      controls.dispose();
      const s = sceneRef.current;
      if (s) {
        for (const d of s.dogs) d.dispose();
        for (const ex of s.extras) ex.dispose();
      }
      plinthMat.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      labels.domElement.remove();
      sceneRef.current = null;
    };
  }, []);

  // Update lighting for Light / Dark studio
  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    if (theme === "dark") {
      s.renderer.toneMappingExposure = 1.04;
      s.hemi.color.setHex(0xcbd8f5);
      s.hemi.groundColor.setHex(0x283146);
      s.hemi.intensity = 1.1;
      s.key.color.setHex(0xfff0dc);
      s.key.intensity = 1.7;
      s.fill.color.setHex(0x88a8e6);
      s.fill.intensity = 0.78;
      s.rim.color.setHex(0xa8ccff);
      s.rim.intensity = 1.25;
      s.plinthMat.color.setHex(0x252d3f);
    } else {
      s.renderer.toneMappingExposure = 1.08;
      s.hemi.color.setHex(0xfffaf2);
      s.hemi.groundColor.setHex(0xd8c3aa);
      s.hemi.intensity = 1.44;
      s.key.color.setHex(0xfff4e2);
      s.key.intensity = 1.82;
      s.fill.color.setHex(0xe8effc);
      s.fill.intensity = 0.65;
      s.rim.color.setHex(0xffe9cc);
      s.rim.intensity = 0.8;
      s.plinthMat.color.setHex(0xefe3d0);
    }
    s.renderNow();
  }, [theme]);

  // Rebuild dogs & plinth whenever ready, mode, variant, or skeleton debug changes
  useEffect(() => {
    const s = sceneRef.current;
    if (!s || !ready) return;

    for (const d of s.dogs) d.dispose();
    for (const ex of s.extras) ex.dispose();
    s.dogs = [];
    s.extras = [];
    s.world.clear();

    const makeShadow = (radius: number) => {
      const c = document.createElement("canvas");
      c.width = 64;
      c.height = 64;
      const g = c.getContext("2d")!;
      const gr = g.createRadialGradient(32, 32, 4, 32, 32, 30);
      gr.addColorStop(0, "rgba(25, 20, 16, 0.34)");
      gr.addColorStop(0.6, "rgba(25, 20, 16, 0.12)");
      gr.addColorStop(1, "rgba(25, 20, 16, 0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(c);
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
      const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
      geo.rotateX(-Math.PI / 2);
      s.extras.push({
        dispose: () => {
          geo.dispose();
          mat.dispose();
          tex.dispose();
        },
      });
      return new THREE.Mesh(geo, mat);
    };

    if (mode === "single" || mode === "officeScale") {
      // Round turntable plinth (or room-sized floor tile in officeScale for authentic silhouette context!)
      if (mode === "officeScale") {
        const floorGeo = new THREE.BoxGeometry(3.4, 0.12, 3.4);
        const rugGeo = new THREE.CylinderGeometry(0.92, 0.92, 0.014, 36);
        const rugMat = new THREE.MeshStandardMaterial({ color: 0xd9c2a3, roughness: 0.92 });
        const floor = new THREE.Mesh(floorGeo, s.plinthMat);
        floor.position.y = -0.06;
        floor.receiveShadow = true;
        const rug = new THREE.Mesh(rugGeo, rugMat);
        rug.position.y = 0.007;
        s.world.add(floor, rug);
        s.extras.push({
          dispose: () => {
            floorGeo.dispose();
            rugGeo.dispose();
            rugMat.dispose();
          },
        });
      } else {
        const plinthGeo = new THREE.CylinderGeometry(0.62, 0.66, 0.08, 48);
        const rimGeo = new THREE.TorusGeometry(0.625, 0.012, 8, 48);
        rimGeo.rotateX(Math.PI / 2);
        const rimMat = new THREE.MeshStandardMaterial({ color: 0xc9b498, roughness: 0.6 });
        const plinth = new THREE.Mesh(plinthGeo, s.plinthMat);
        plinth.position.y = -0.04;
        plinth.receiveShadow = true;
        const rim = new THREE.Mesh(rimGeo, rimMat);
        rim.position.y = 0;
        s.world.add(plinth, rim);
        s.extras.push({
          dispose: () => {
            plinthGeo.dispose();
            rimGeo.dispose();
            rimMat.dispose();
          },
        });
      }

      const chosen = variants.find((v) => v.id === variantId) ?? variants[0];
      const dog = createDogV2({ ...chosen.spec, scale: 1.0 });
      s.world.add(dog.root);
      s.dogs.push(dog);

      const blob = makeShadow(0.4);
      blob.position.set(0, mode === "officeScale" ? 0.016 : 0.002, 0.01);
      s.world.add(blob);

      if (showSkeleton && mode === "single") {
        const helper = new THREE.SkeletonHelper(dog.skinnedMesh);
        s.world.add(helper);
        s.extras.push({ dispose: () => helper.dispose() });
      }
    } else {
      // Spacious 3-row non-overlapping grid: Row 1 (5 main), Row 2 (4 main), Row 3 (4 side)
      const stageGeo = new THREE.BoxGeometry(9.8, 0.1, 5.8);
      const stage = new THREE.Mesh(stageGeo, s.plinthMat);
      stage.position.set(0, -0.05, 0.08);
      stage.receiveShadow = true;
      s.world.add(stage);
      s.extras.push({ dispose: () => stageGeo.dispose() });

      const rows = [
        { list: variants.slice(0, 5), z: -1.9, spacing: 1.56 },
        { list: variants.slice(5, 9), z: 0.0, spacing: 1.72 },
        { list: variants.slice(9, 13), z: 1.9, spacing: 1.72 },
      ];

      for (const row of rows) {
        const x0 = -((row.list.length - 1) * row.spacing) / 2;
        row.list.forEach((v, i) => {
          const x = x0 + i * row.spacing;
          const dog = createDogV2(v.spec);
          dog.root.position.set(x, 0, row.z);
          dog.root.rotation.y = 0.38;
          s.world.add(dog.root);
          s.dogs.push(dog);

          const blob = makeShadow(0.36 * v.spec.scale);
          blob.position.set(x, 0.003, row.z);
          s.world.add(blob);

          const tagEl = document.createElement("div");
          tagEl.className = "dog-studio-tag";
          tagEl.textContent = v.spec.label;
          const lbl = new CSS2DObject(tagEl);
          lbl.position.set(x, -0.02, row.z + 0.48);
          s.world.add(lbl);
          s.extras.push({ dispose: () => lbl.removeFromParent() });
        });
      }
    }

    s.renderNow();
  }, [ready, mode, variantId, showSkeleton, variants]);

  // Update camera preset when mode or angle changes
  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    const preset =
      mode === "lineup"
        ? LINEUP_CAM
        : mode === "officeScale"
          ? ANGLE_PRESETS.threeQuarter.cam
          : ANGLE_PRESETS[angle].cam;
    s.camera.fov = preset.fov;
    s.camera.position.set(...preset.pos);
    s.controls.target.set(...preset.target);
    s.camera.updateProjectionMatrix();
    s.controls.update();
    s.renderNow();
  }, [mode, angle, ready]);

  const activeVariant = variants.find((v) => v.id === variantId) ?? variants[0];

  return (
    <div className="modal-backdrop dog-studio-backdrop" onMouseDown={onClose}>
      <div
        className={`dog-studio studio-${theme}`}
        role="dialog"
        aria-label="Köpek stüdyosu"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="dog-studio-head">
          <div className="dog-studio-title">
            <b>Köpek Stüdyosu (v2 · Aşama 1b · SDF)</b>
            <span className="dog-studio-meta">
              Köpek: {hud.dogTriangles.toLocaleString("tr")} üçgen · {hud.dogDrawCalls} draw call · {hud.bones} kemik
              {" · "}Sahne: {hud.triangles.toLocaleString("tr")} üçgen / {hud.drawCalls} draw call
            </span>
          </div>
          <div className="dog-studio-controls">
            <div className="dog-studio-seg" role="tablist">
              <button type="button" className={mode === "single" ? "on" : ""} onClick={() => setMode("single")}>
                Döner tabla
              </button>
              <button type="button" className={mode === "lineup" ? "on" : ""} onClick={() => setMode("lineup")}>
                Tüm varyantlar ({variants.length})
              </button>
              <button
                type="button"
                className={mode === "officeScale" ? "on" : ""}
                onClick={() => setMode("officeScale")}
              >
                Ofis ölçeği
              </button>
            </div>

            {mode === "single" && (
              <div className="dog-studio-seg">
                {(Object.keys(ANGLE_PRESETS) as StudioAngle[]).map((a) => (
                  <button key={a} type="button" className={angle === a ? "on" : ""} onClick={() => setAngle(a)}>
                    {ANGLE_PRESETS[a].label}
                  </button>
                ))}
              </div>
            )}

            {mode === "single" && (
              <button
                type="button"
                className={`dog-studio-btn${showSkeleton ? " on" : ""}`}
                onClick={() => setShowSkeleton((v) => !v)}
              >
                İskelet
              </button>
            )}

            <button
              type="button"
              className="dog-studio-btn"
              title={theme === "dark" ? "Gündüz" : "Gece"}
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            >
              {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
              <span>{theme === "dark" ? "Gündüz" : "Gece"}</span>
            </button>

            <button type="button" className="dog-studio-btn" aria-label="Kapat" onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </header>

        <div className="dog-studio-stage" ref={hostRef}>
          {!ready && !loadErr && <div className="dog-studio-loading">Köpek modelleri yükleniyor…</div>}
          {loadErr && <div className="dog-studio-loading">Model yüklenemedi: {loadErr}</div>}
          {mode === "officeScale" && ready && (
            <div className="dog-studio-split-overlay" aria-hidden="true">
              <div className="dog-studio-pane-label left">Yakın plan · 3/4 açı</div>
              <div className="dog-studio-split-line" />
              <div className="dog-studio-pane-label right">Gerçek ofis ölçeği (~40 px siluet)</div>
            </div>
          )}
        </div>

        {(mode === "single" || mode === "officeScale") && (
          <footer className="dog-studio-foot">
            <div className="dog-studio-variants">
              {variants.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className={`dog-studio-chip${v.id === variantId ? " on" : ""}`}
                  onClick={() => setVariantId(v.id)}
                >
                  <i style={{ background: `#${v.spec.coatHex.toString(16).padStart(6, "0")}` }} />
                  <span>{v.spec.label}</span>
                </button>
              ))}
            </div>
            {activeVariant && (
              <div className="dog-studio-spec">
                <span>
                  Kulak: <b>{activeVariant.spec.earStyle}</b>
                </span>
                <span>
                  Kuyruk: <b>{activeVariant.spec.tailStyle}</b>
                </span>
                <span>
                  Desen: <b>{activeVariant.spec.pattern}</b>
                </span>
              </div>
            )}
          </footer>
        )}
      </div>
    </div>
  );
}
