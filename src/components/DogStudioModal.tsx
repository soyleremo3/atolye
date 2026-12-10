/**
 * Dev-only Dog v2 Studio Preview (docs/ofis-v4-kopek.md Stage 1).
 * Lazy-loaded from Settings -> Gelistirici -> "Kopek studyosu" (hidden in packaged builds).
 * Displays turntable inspection (front / side / 3-4 / face close-up / back) and all 13 variants side-by-side
 * in Light & Dark studio lighting. No animation in Stage 1.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { Moon, Sun, X } from "lucide-react";
import { createDogV2, DOG_BONE_NAMES, type BuiltDogV2 } from "../lib/office/actor/dogModel";
import { listStudioDogVariants } from "../lib/office/actor/dogVariants";

type StudioMode = "single" | "lineup";
type StudioAngle = "threeQuarter" | "front" | "side" | "face" | "back";
type StudioTheme = "light" | "dark";

type CameraPreset = {
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
};

const ANGLE_PRESETS: Record<StudioAngle, { label: string; cam: CameraPreset }> = {
  threeQuarter: { label: "3/4 Açı", cam: { pos: [1.18, 0.78, 1.38], target: [0, 0.42, 0.04], fov: 33 } },
  front: { label: "Ön", cam: { pos: [0, 0.56, 1.72], target: [0, 0.43, 0.04], fov: 31 } },
  side: { label: "Yan", cam: { pos: [1.72, 0.52, 0.0], target: [0, 0.42, 0.0], fov: 31 } },
  face: { label: "Yakın Yüz", cam: { pos: [0.22, 0.67, 1.0], target: [0, 0.6, 0.36], fov: 28 } },
  back: { label: "Arka", cam: { pos: [-0.52, 0.72, -1.65], target: [0, 0.42, -0.04], fov: 32 } },
};

const LINEUP_CAM: CameraPreset = {
  pos: [0, 2.38, 7.65],
  target: [0, 0.44, 0.02],
  fov: 32,
};

export type DogStudioHandle = {
  setMode: (m: StudioMode) => void;
  setAngle: (a: StudioAngle) => void;
  setTheme: (t: StudioTheme) => void;
  setVariant: (id: string) => void;
  setShowSkeleton: (v: boolean) => void;
  getStats: () => { triangles: number; drawCalls: number; bones: number; variants: number };
};

export default function DogStudioModal({ onClose }: { onClose: () => void }) {
  const variants = useMemo(() => listStudioDogVariants(), []);
  const [mode, setMode] = useState<StudioMode>("single");
  const [angle, setAngle] = useState<StudioAngle>("threeQuarter");
  const [theme, setTheme] = useState<StudioTheme>("light");
  const [variantId, setVariantId] = useState<string>(variants[0]?.id ?? "manager");
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [hud, setHud] = useState({ triangles: 0, drawCalls: 0, bones: DOG_BONE_NAMES.length });

  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<{
    renderer: THREE.WebGLRenderer;
    labels: CSS2DRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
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

  // Close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Expose automation handle for Stage 1 verification shots
  useEffect(() => {
    const w = window as unknown as { __dogStudio?: DogStudioHandle };
    w.__dogStudio = {
      setMode,
      setAngle,
      setTheme,
      setVariant: setVariantId,
      setShowSkeleton,
      getStats: () => {
        const s = sceneRef.current;
        return {
          triangles: s ? s.renderer.info.render.triangles : 0,
          drawCalls: s ? s.renderer.info.render.calls : 0,
          bones: DOG_BONE_NAMES.length,
          variants: variants.length,
        };
      },
    };
    return () => {
      delete w.__dogStudio;
    };
  }, [variants.length]);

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
    const camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.05, 40);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false;
    controls.minDistance = 0.5;
    controls.maxDistance = 14;
    controls.maxPolarAngle = Math.PI * 0.49;

    const hemi = new THREE.HemisphereLight(0xfff9f0, 0xd8c3aa, 1.35);
    const key = new THREE.DirectionalLight(0xfff4e4, 1.85);
    key.position.set(2.4, 4.2, 3.2);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0005;

    const fill = new THREE.DirectionalLight(0xe4ecff, 0.65);
    fill.position.set(-3.2, 1.8, 1.6);

    const rim = new THREE.DirectionalLight(0xffe7c8, 0.72);
    rim.position.set(-1.6, 2.2, -3.4);

    scene.add(hemi, key, fill, rim);

    const plinthMat = new THREE.MeshStandardMaterial({ color: 0xf0e4d2, roughness: 0.9, metalness: 0.02 });
    const world = new THREE.Group();
    scene.add(world);

    let rendering = false;
    const renderNow = () => {
      if (rendering) return;
      rendering = true;
      renderer.render(scene, camera);
      labels.render(scene, camera);
      setHud({
        triangles: renderer.info.render.triangles,
        drawCalls: renderer.info.render.calls,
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
      s.renderer.toneMappingExposure = 1.02;
      s.hemi.color.setHex(0xcbd8f5);
      s.hemi.groundColor.setHex(0x283146);
      s.hemi.intensity = 1.05;
      s.key.color.setHex(0xfff0dc);
      s.key.intensity = 1.65;
      s.fill.color.setHex(0x88a8e6);
      s.fill.intensity = 0.72;
      s.rim.color.setHex(0x9ec4ff);
      s.rim.intensity = 1.15;
      s.plinthMat.color.setHex(0x252d3f);
    } else {
      s.renderer.toneMappingExposure = 1.08;
      s.hemi.color.setHex(0xfffaf2);
      s.hemi.groundColor.setHex(0xd8c3aa);
      s.hemi.intensity = 1.42;
      s.key.color.setHex(0xfff4e2);
      s.key.intensity = 1.8;
      s.fill.color.setHex(0xe8effc);
      s.fill.intensity = 0.62;
      s.rim.color.setHex(0xffe9cc);
      s.rim.intensity = 0.72;
      s.plinthMat.color.setHex(0xefe3d0);
    }
    s.renderNow();
  }, [theme]);

  // Rebuild dogs & plinth whenever mode, variant, or skeleton debug changes
  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;

    for (const d of s.dogs) d.dispose();
    for (const ex of s.extras) ex.dispose();
    s.dogs = [];
    s.extras = [];
    s.world.clear();

    // Soft blob shadow helper texture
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

    if (mode === "single") {
      // Round turntable plinth
      const plinthGeo = new THREE.CylinderGeometry(0.66, 0.7, 0.08, 48);
      const rimGeo = new THREE.TorusGeometry(0.665, 0.012, 8, 48);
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

      const chosen = variants.find((v) => v.id === variantId) ?? variants[0];
      // Studio single preview displays at canonical 1.0 scale for consistent framing across variants
      const dog = createDogV2({ ...chosen.spec, scale: 1.0 });
      s.world.add(dog.root);
      s.dogs.push(dog);

      const blob = makeShadow(0.42);
      blob.position.set(0, 0.002, 0.02);
      s.world.add(blob);

      if (showSkeleton) {
        const helper = new THREE.SkeletonHelper(dog.skinnedMesh);
        s.world.add(helper);
        s.extras.push({ dispose: () => helper.dispose() });
      }
    } else {
      // Wide studio gallery stage: 2 balanced staggered rows (7 back + 6 front) so all 13 fit cleanly!
      const stageGeo = new THREE.BoxGeometry(8.8, 0.1, 3.6);
      const stage = new THREE.Mesh(stageGeo, s.plinthMat);
      stage.position.set(0, -0.05, 0.05);
      stage.receiveShadow = true;
      s.world.add(stage);
      s.extras.push({ dispose: () => stageGeo.dispose() });

      const backRow = variants.slice(0, 7);
      const frontRow = variants.slice(7);

      const placeRow = (list: typeof variants, zPos: number, spacing: number, labelAbove: boolean) => {
        const x0 = -((list.length - 1) * spacing) / 2;
        list.forEach((v, i) => {
          const x = x0 + i * spacing;
          const dog = createDogV2(v.spec);
          dog.root.position.set(x, 0, zPos);
          // Slight welcoming 3/4 turn so muzzle, ears, collar & tail all read clearly!
          dog.root.rotation.y = 0.34;
          s.world.add(dog.root);
          s.dogs.push(dog);

          const blob = makeShadow(0.36 * v.spec.scale);
          blob.position.set(x, 0.003, zPos);
          s.world.add(blob);

          const tagEl = document.createElement("div");
          tagEl.className = "dog-studio-tag";
          tagEl.textContent = v.spec.label;
          const lbl = new CSS2DObject(tagEl);
          lbl.position.set(x, labelAbove ? 0.98 : -0.04, labelAbove ? zPos : zPos + 0.44);
          s.world.add(lbl);
          s.extras.push({ dispose: () => lbl.removeFromParent() });
        });
      };

      // Back row: 7 main dogs (labels above); Front row: 2 remaining main + 4 side dogs (labels below)
      placeRow(backRow, -0.84, 1.06, true);
      placeRow(frontRow, 0.86, 1.16, false);
    }

    s.renderNow();
  }, [mode, variantId, showSkeleton, variants]);

  // Update camera preset when mode or angle changes
  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    const preset = mode === "lineup" ? LINEUP_CAM : ANGLE_PRESETS[angle].cam;
    s.camera.fov = preset.fov;
    s.camera.position.set(...preset.pos);
    s.controls.target.set(...preset.target);
    s.camera.updateProjectionMatrix();
    s.controls.update();
    s.renderNow();
  }, [mode, angle]);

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
            <b>Köpek Stüdyosu (v2 · Aşama 1)</b>
            <span className="dog-studio-meta">
              {hud.triangles.toLocaleString("tr")} üçgen · {hud.drawCalls} draw call · {hud.bones} kemik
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

        <div className="dog-studio-stage" ref={hostRef} />

        {mode === "single" && (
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
                <span>Kulak: <b>{activeVariant.spec.earStyle}</b></span>
                <span>Kuyruk: <b>{activeVariant.spec.tailStyle}</b></span>
                <span>Desen: <b>{activeVariant.spec.pattern}</b></span>
              </div>
            )}
          </footer>
        )}
      </div>
    </div>
  );
}
