/**
 * Dev-only Dog v2 Studio Preview (docs/ofis-v4-kopek.md Stage 1b + Stage 2).
 * Lazy-loaded from Settings -> Gelistirici -> "Kopek studyosu" (hidden in packaged builds).
 * Modes:
 * - "Döner tabla": single hero turntable (3/4, Ön, Yan, Yakın Yüz, Arka, İskelet) + full Stage 2 animation controls
 *   (17-clip picker, "Geçiş testi", speed control, pause/play, reduced-motion, calibrated foot-slide ground grid)
 * - "Tüm varyantlar (13)": spacious 3-row non-overlapping grid of all 9 main + 4 side variants
 * - "Ofis ölçeği": side-by-side hero close-up + real Office v4 ~40 px silhouette check (Light & Dark)
 */
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { Grid, Moon, Pause, Play, Sparkles, Sun, X } from "lucide-react";
import {
  areDogArchetypesLoaded,
  createDogV2,
  DOG_BONE_NAMES,
  preloadDogArchetypes,
  type BuiltDogV2,
} from "../lib/office/actor/dogModel";
import { listStudioDogVariants } from "../lib/office/actor/dogVariants";
import {
  DOG_CLIP_LABELS_TR,
  DOG_CLIP_NAMES,
  DOG_WALK_SPEED,
  type DogClipName,
} from "../lib/office/actor/dogClips";
import { DogAnimationBrain, TRANSITION_TEST_STEPS } from "../lib/office/actor/dogBrain";

import {
  STUDIO_BED_TOP_Y,
  STUDIO_CHAIR_SEAT_Y,
  STUDIO_DESK_TOP_Y,
} from "../lib/office/actor/dogIK";

type StudioMode = "single" | "lineup" | "officeScale";
type StudioAngle = "threeQuarter" | "front" | "side" | "top" | "face" | "back";
type StudioTheme = "light" | "dark";
type StudioProp = "auto" | "none" | "desk" | "bed";

type CameraPreset = {
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
};

const ANGLE_PRESETS: Record<StudioAngle, { label: string; cam: CameraPreset }> = {
  threeQuarter: { label: "3/4 Açı", cam: { pos: [1.14, 0.72, 1.28], target: [0, 0.39, 0.04], fov: 32 } },
  front: { label: "Ön", cam: { pos: [0, 0.54, 1.62], target: [0, 0.4, 0.05], fov: 30 } },
  side: { label: "Yan", cam: { pos: [1.85, 0.48, 0.0], target: [0, 0.36, 0.0], fov: 31 } },
  top: { label: "Üst", cam: { pos: [0.02, 2.25, 0.24], target: [0.0, 0.14, 0.04], fov: 34 } },
  face: { label: "Yakın Yüz", cam: { pos: [0.18, 0.62, 0.9], target: [0, 0.57, 0.34], fov: 26 } },
  back: { label: "Arka", cam: { pos: [-0.46, 0.68, -1.55], target: [0, 0.4, -0.04], fov: 31 } },
};

const LINEUP_CAM: CameraPreset = {
  pos: [0, 5.15, 8.2],
  target: [0, 0.2, 0.08],
  fov: 32,
};

const SPEED_OPTIONS = [0.25, 0.5, 1, 1.5, 2] as const;

export type DogStudioHandle = {
  isReady: () => boolean;
  setMode: (m: StudioMode) => void;
  setAngle: (a: StudioAngle) => void;
  setTheme: (t: StudioTheme) => void;
  setVariant: (id: string) => void;
  setShowSkeleton: (v: boolean) => void;
  setShowGrid: (v: boolean) => void;
  setPropMode: (p: StudioProp) => void;
  setClip: (clip: DogClipName, fadeSec?: number) => void;
  setSpeed: (s: number) => void;
  setPaused: (p: boolean) => void;
  setReducedMotion: (rm: boolean) => void;
  startTransitionTest: () => void;
  stopTransitionTest: () => void;
  resetWalkPosition: (z?: number) => void;
  /** Deterministically advances animation by `dtSec` seconds (in small 1/60 steps) & renders one frame. */
  step: (dtSec: number) => {
    clip: DogClipName;
    rootZ: number;
    paws: Record<"FL" | "FR" | "BL" | "BR", [number, number, number]>;
    seq: { running: boolean; step: number; total: number; clip: DogClipName };
  };
  /** Benchmarks real CPU update cost (ms) for 1 dog and for 21 dogs animating simultaneously. */
  benchmark21Dogs: (frames?: number) => {
    perDogMs: number;
    dogs21Ms: number;
    frames: number;
    hasNaN: boolean;
  };
  getStats: () => {
    triangles: number;
    drawCalls: number;
    dogTriangles: number;
    dogDrawCalls: number;
    bones: number;
    variants: number;
    animMs: number;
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
  const [showGrid, setShowGrid] = useState(false);
  const [propMode, setPropMode] = useState<StudioProp>("auto");

  // Stage 2 animation state
  const [clip, setClipState] = useState<DogClipName>("idle");
  const [speed, setSpeed] = useState<number>(1);
  const [paused, setPaused] = useState<boolean>(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const [seqInfo, setSeqInfo] = useState<{ running: boolean; step: number; total: number; clip: DogClipName }>({
    running: false,
    step: 0,
    total: TRANSITION_TEST_STEPS.length,
    clip: "idle",
  });

  const [hud, setHud] = useState({
    triangles: 0,
    drawCalls: 0,
    dogTriangles: 0,
    dogDrawCalls: 4,
    bones: DOG_BONE_NAMES.length,
    animMs: 0,
  });

  const modeRef = useRef<StudioMode>(mode);
  modeRef.current = mode;
  const pausedRef = useRef<boolean>(paused);
  pausedRef.current = paused;
  const speedRef = useRef<number>(speed);
  speedRef.current = speed;
  const reducedRef = useRef<boolean>(reducedMotion);
  reducedRef.current = reducedMotion;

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
    brains: DogAnimationBrain[];
    extras: { dispose: () => void }[];
    propExtras: { dispose: () => void }[];
    propRoot: THREE.Group;
    shadowMesh: THREE.Mesh | null;
    walkZ: number;
    lastAnimMs: number;
    renderNow: () => void;
    advanceAnimation: (dt: number) => void;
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

  const applyClip = (nextClip: DogClipName, fadeSec = 0.28) => {
    const s = sceneRef.current;
    setClipState(nextClip);
    setSeqInfo((prev) => ({ ...prev, running: false, clip: nextClip }));
    if (nextClip === "walk") setShowGrid(true);
    if (!s) return;
    s.walkZ = nextClip === "walk" ? -0.45 : 0;
    for (const b of s.brains) {
      b.stopTransitionTest();
      b.playClip(nextClip, fadeSec);
      if (modeRef.current === "single" || modeRef.current === "officeScale") {
        b.dog.root.position.z = s.walkZ;
        if (s.shadowMesh) s.shadowMesh.position.z = s.walkZ + 0.01;
      }
    }
    s.renderNow();
  };

  const handleToggleTransitionTest = () => {
    const s = sceneRef.current;
    if (!s || s.brains.length === 0) return;
    const primary = s.brains[0];
    if (primary.isTransitionTestRunning()) {
      primary.stopTransitionTest();
      setSeqInfo((p) => ({ ...p, running: false }));
      return;
    }
    setPaused(false);
    setShowGrid(true);
    s.walkZ = 0;
    primary.dog.root.position.z = 0;
    primary.startTransitionTest((c, step, total) => {
      setClipState(c);
      setSeqInfo({ running: step < total, step: Math.min(step + 1, total), total, clip: c });
      if (c !== "walk") {
        s.walkZ = 0;
        primary.dog.root.position.z = 0;
      }
    });
    setSeqInfo({ running: true, step: 1, total: TRANSITION_TEST_STEPS.length, clip: TRANSITION_TEST_STEPS[0].clip });
  };

  // Expose automation handle for Stage 2 verification recordings, foot-slide checks, & 21-dog benchmark
  useEffect(() => {
    const w = window as unknown as { __dogStudio?: DogStudioHandle };
    const tmpV = new THREE.Vector3();

    w.__dogStudio = {
      isReady: () => ready && !!sceneRef.current && sceneRef.current.dogs.length > 0,
      setMode,
      setAngle,
      setTheme,
      setVariant: setVariantId,
      setShowSkeleton,
      setShowGrid,
      setPropMode,
      setClip: applyClip,
      setSpeed: (sp) => {
        setSpeed(sp);
        speedRef.current = sp;
        const s = sceneRef.current;
        if (s) for (const b of s.brains) b.setTimeScale(sp);
      },
      setPaused: (p) => {
        setPaused(p);
        pausedRef.current = p;
      },
      setReducedMotion: (rm) => {
        setReducedMotion(rm);
        reducedRef.current = rm;
        const s = sceneRef.current;
        if (s) for (const b of s.brains) b.setReducedMotion(rm);
      },
      startTransitionTest: () => {
        const s = sceneRef.current;
        if (!s || s.brains.length === 0) return;
        const primary = s.brains[0];
        setShowGrid(true);
        s.walkZ = 0;
        primary.dog.root.position.z = 0;
        primary.startTransitionTest((c, step, total) => {
          setClipState(c);
          setSeqInfo({ running: step < total, step: Math.min(step + 1, total), total, clip: c });
          if (c !== "walk") {
            s.walkZ = 0;
            primary.dog.root.position.z = 0;
          }
        });
        setSeqInfo({ running: true, step: 1, total: TRANSITION_TEST_STEPS.length, clip: TRANSITION_TEST_STEPS[0].clip });
      },
      stopTransitionTest: () => {
        const s = sceneRef.current;
        if (s) for (const b of s.brains) b.stopTransitionTest();
        setSeqInfo((p) => ({ ...p, running: false }));
      },
      resetWalkPosition: (z = -0.45) => {
        const s = sceneRef.current;
        if (!s) return;
        s.walkZ = z;
        if (s.dogs[0]) s.dogs[0].root.position.z = z;
        if (s.shadowMesh) s.shadowMesh.position.z = z + 0.01;
        s.renderNow();
      },
      step: (dtSec: number) => {
        const s = sceneRef.current!;
        const subSteps = Math.max(1, Math.ceil(Math.abs(dtSec) / (1 / 60)));
        const subDt = dtSec / subSteps;
        for (let i = 0; i < subSteps; i++) {
          s.advanceAnimation(subDt);
        }
        s.renderNow();
        const dog = s.dogs[0];
        const brain = s.brains[0];
        dog.root.updateMatrixWorld(true);
        const readPaw = (b: THREE.Bone): [number, number, number] => {
          b.getWorldPosition(tmpV);
          return [+tmpV.x.toFixed(4), +tmpV.y.toFixed(4), +tmpV.z.toFixed(4)];
        };
        return {
          clip: brain.getCurrentClip(),
          rootZ: +dog.root.position.z.toFixed(4),
          paws: {
            FL: readPaw(dog.bones.pawFL),
            FR: readPaw(dog.bones.pawFR),
            BL: readPaw(dog.bones.pawBL),
            BR: readPaw(dog.bones.pawBR),
          },
          seq: brain.getTransitionTestStatus(),
        };
      },
      benchmark21Dogs: (frames = 120) => {
        // Real 21-dog simultaneous AnimationMixer + look-at benchmark (5 working, 3 walking, 2 done, 1 blocked, 10 idle/sleep)
        const testDogs: BuiltDogV2[] = [];
        const testBrains: DogAnimationBrain[] = [];
        const clips: DogClipName[] = [
          "work", "work", "work", "work", "work",
          "walk", "walk", "walk",
          "done", "done",
          "blocked",
          "sleep", "sleep", "sleep", "sleep", "sleep", "sleep", "sleep",
          "idle", "idle", "hover",
        ];
        const target = new THREE.Vector3(2, 1.5, 4);
        for (let i = 0; i < 21; i++) {
          const v = variants[i % variants.length];
          const d = createDogV2(v.spec);
          const br = new DogAnimationBrain(d, { seed: i + 1 });
          br.setLookTarget(target);
          br.playClip(clips[i], 0);
          testDogs.push(d);
          testBrains.push(br);
        }
        // Warmup 5 frames
        for (let f = 0; f < 5; f++) {
          for (const br of testBrains) br.update(1 / 30);
        }
        const t0 = performance.now();
        for (let f = 0; f < frames; f++) {
          for (let i = 0; i < testBrains.length; i++) {
            testBrains[i].update(1 / 30);
            testDogs[i].root.updateMatrixWorld(true);
          }
        }
        const totalMs = performance.now() - t0;
        let hasNaN = false;
        for (const d of testDogs) {
          for (const b of d.skeleton.bones) {
            if (
              !Number.isFinite(b.position.x) ||
              !Number.isFinite(b.position.y) ||
              !Number.isFinite(b.position.z) ||
              !Number.isFinite(b.quaternion.x) ||
              !Number.isFinite(b.quaternion.y) ||
              !Number.isFinite(b.quaternion.z) ||
              !Number.isFinite(b.quaternion.w)
            ) {
              hasNaN = true;
            }
          }
        }
        for (const br of testBrains) br.dispose();
        for (const d of testDogs) d.dispose();

        const dogs21Ms = +(totalMs / frames).toFixed(3);
        const perDogMs = +(dogs21Ms / 21).toFixed(4);
        return { perDogMs, dogs21Ms, frames, hasNaN };
      },
      getStats: () => {
        const s = sceneRef.current;
        const dogTriangles = s?.dogs[0]?.triangles ?? 0;
        return {
          triangles: s ? s.renderer.info.render.triangles : 0,
          drawCalls: s ? s.renderer.info.render.calls : 0,
          dogTriangles,
          dogDrawCalls: 4,
          bones: DOG_BONE_NAMES.length,
          variants: variants.length,
          animMs: s ? +s.lastAnimMs.toFixed(3) : 0,
        };
      },
    };
    return () => {
      delete w.__dogStudio;
    };
  }, [ready, variants]);

  // Setup WebGL studio once + smooth 30-60 fps animation loop when playing
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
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
    const propRoot = new THREE.Group();
    scene.add(world, propRoot);

    let rendering = false;
    let hudTick = 0;

    const renderNow = () => {
      if (rendering) return;
      rendering = true;
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);

      if (modeRef.current === "officeScale") {
        const leftW = Math.floor(w * 0.58);
        const rightW = w - leftW;
        renderer.setScissorTest(true);

        renderer.setViewport(0, 0, leftW, h);
        renderer.setScissor(0, 0, leftW, h);
        camera.aspect = leftW / h;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);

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
      hudTick++;
      if (hudTick % 12 === 1) {
        setHud({
          triangles: renderer.info.render.triangles,
          drawCalls: renderer.info.render.calls,
          dogTriangles: s?.dogs[0]?.triangles ?? 0,
          dogDrawCalls: 4,
          bones: DOG_BONE_NAMES.length,
          animMs: s ? +s.lastAnimMs.toFixed(3) : 0,
        });
      }
      rendering = false;
    };

    const advanceAnimation = (dt: number) => {
      const s = sceneRef.current;
      if (!s || s.brains.length === 0) return;
      const t0 = performance.now();
      for (const b of s.brains) {
        // Point look-at target at camera for `hover`/`click`/`idle`
        b.setLookTarget(b.getCurrentClip() === "hover" || b.getCurrentClip() === "click" ? s.camera.position : null);
        b.update(dt);
      }
      // During `walk` in single turntable mode, move dog physically along stationary calibrated grid at exact stride speed!
      if ((modeRef.current === "single" || modeRef.current === "officeScale") && s.brains[0]) {
        const primary = s.brains[0];
        if (primary.getCurrentClip() === "walk" && !reducedRef.current) {
          s.walkZ += DOG_WALK_SPEED * speedRef.current * dt;
          if (s.walkZ > 0.62) s.walkZ = -0.62;
          primary.dog.root.position.z = s.walkZ;
          if (s.shadowMesh) s.shadowMesh.position.z = s.walkZ + 0.01;
        }
      }
      s.lastAnimMs = performance.now() - t0;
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
      brains: [],
      extras: [],
      propExtras: [],
      propRoot,
      shadowMesh: null,
      walkZ: 0,
      lastAnimMs: 0,
      renderNow,
      advanceAnimation,
    };
    resize();

    let raf = 0;
    let lastTs = performance.now();
    const loop = (ts: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;
      if (pausedRef.current || document.hidden) return;
      const s = sceneRef.current;
      if (!s || s.brains.length === 0) return;
      advanceAnimation(dt);
      renderNow();
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.removeEventListener("change", renderNow);
      controls.dispose();
      const s = sceneRef.current;
      if (s) {
        for (const b of s.brains) b.dispose();
        for (const d of s.dogs) d.dispose();
        for (const ex of s.extras) ex.dispose();
        for (const ex of s.propExtras) ex.dispose();
      }
      plinthMat.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      labels.domElement.remove();
      sceneRef.current = null;
    };
  }, []);

  // Sync speed & reduced-motion changes to live brains
  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    for (const b of s.brains) {
      b.setTimeScale(speed);
      b.setReducedMotion(reducedMotion);
    }
    s.renderNow();
  }, [speed, reducedMotion]);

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

  // Rebuild dogs, animation brains, plinth & calibrated ground grid whenever ready/mode/variant/skeleton/grid changes
  useEffect(() => {
    const s = sceneRef.current;
    if (!s || !ready) return;

    for (const b of s.brains) b.dispose();
    for (const d of s.dogs) d.dispose();
    for (const ex of s.extras) ex.dispose();
    s.brains = [];
    s.dogs = [];
    s.extras = [];
    s.shadowMesh = null;
    s.walkZ = 0;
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
      } else if (showGrid) {
        // Calibrated metric runway floor + grid (16 divisions over 2.88 m -> exact 0.18 m half-stride squares!)
        const floorGeo = new THREE.BoxGeometry(3.0, 0.08, 3.0);
        const floor = new THREE.Mesh(floorGeo, s.plinthMat);
        floor.position.y = -0.04;
        floor.receiveShadow = true;
        const grid = new THREE.GridHelper(2.88, 16, 0xc86b3a, 0xa89b8a);
        grid.position.y = 0.002;
        s.world.add(floor, grid);
        s.extras.push({
          dispose: () => {
            floorGeo.dispose();
            grid.geometry.dispose();
            (grid.material as THREE.Material).dispose();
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

      const brain = new DogAnimationBrain(dog, { seed: 11, reducedMotion: reducedRef.current });
      brain.setTimeScale(speedRef.current);
      brain.playClip(clip, 0);
      brain.update(0.001);
      s.brains.push(brain);

      const blob = makeShadow(0.4);
      blob.position.set(0, mode === "officeScale" ? 0.016 : 0.003, 0.01);
      s.world.add(blob);
      s.shadowMesh = blob;

      if (showSkeleton && mode === "single") {
        const helper = new THREE.SkeletonHelper(dog.skinnedMesh);
        s.world.add(helper);
        s.extras.push({ dispose: () => helper.dispose() });
      }
    } else {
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

      let seedIdx = 1;
      for (const row of rows) {
        const x0 = -((row.list.length - 1) * row.spacing) / 2;
        row.list.forEach((v, i) => {
          const x = x0 + i * row.spacing;
          const dog = createDogV2(v.spec);
          dog.root.position.set(x, 0, row.z);
          dog.root.rotation.y = 0.38;
          s.world.add(dog.root);
          s.dogs.push(dog);

          const brain = new DogAnimationBrain(dog, { seed: seedIdx++, reducedMotion: reducedRef.current });
          brain.playClip("idle", 0);
          brain.update(seedIdx * 0.2);
          s.brains.push(brain);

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
  }, [ready, mode, variantId, showSkeleton, showGrid, variants]);

  // Swap stand-in studio furniture independently (never interrupts running animations or transition test!)
  const activeProp: "none" | "desk" | "bed" =
    mode !== "single"
      ? "none"
      : propMode === "auto"
        ? clip === "work"
          ? "desk"
          : clip === "sleep"
            ? "bed"
            : "none"
        : propMode;

  useEffect(() => {
    const s = sceneRef.current;
    if (!s || !ready) return;
    for (const ex of s.propExtras) ex.dispose();
    s.propExtras = [];
    s.propRoot.clear();

    if (activeProp === "desk") {
      const woodMat = new THREE.MeshStandardMaterial({ color: 0xd9b991, roughness: 0.75 });
      const legMat = new THREE.MeshStandardMaterial({ color: 0x5c6270, roughness: 0.5, metalness: 0.3 });
      const chairMat = new THREE.MeshStandardMaterial({ color: 0x6f84a3, roughness: 0.8 });
      const lapMat = new THREE.MeshStandardMaterial({ color: 0x383e4a, roughness: 0.35, metalness: 0.4 });
      const scrMat = new THREE.MeshStandardMaterial({
        color: 0x93c5fd,
        emissive: 0x3b82f6,
        emissiveIntensity: 0.35,
        roughness: 0.25,
      });

      const geos: THREE.BufferGeometry[] = [];
      const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
        const g = new THREE.BoxGeometry(w, h, d);
        geos.push(g);
        const m = new THREE.Mesh(g, mat);
        m.position.set(x, y, z);
        m.receiveShadow = true;
        s.propRoot.add(m);
        return m;
      };

      // Office chair: seat top at EXACT STUDIO_CHAIR_SEAT_Y (0.45)
      const seatThick = 0.05;
      addBox(0.44, seatThick, 0.44, 0, STUDIO_CHAIR_SEAT_Y - seatThick / 2, -0.08, chairMat);
      addBox(0.4, 0.3, 0.04, 0, STUDIO_CHAIR_SEAT_Y + 0.15, -0.32, chairMat);
      const stemGeo = new THREE.CylinderGeometry(0.03, 0.03, STUDIO_CHAIR_SEAT_Y - seatThick, 12);
      const baseGeo = new THREE.CylinderGeometry(0.2, 0.22, 0.03, 18);
      geos.push(stemGeo, baseGeo);
      const stem = new THREE.Mesh(stemGeo, legMat);
      stem.position.set(0, (STUDIO_CHAIR_SEAT_Y - seatThick) / 2, -0.08);
      const base = new THREE.Mesh(baseGeo, legMat);
      base.position.set(0, 0.015, -0.08);
      s.propRoot.add(stem, base);

      // Office desk: top at EXACT STUDIO_DESK_TOP_Y (0.75), front edge at z = +0.20
      const topThick = 0.045;
      addBox(0.96, topThick, 0.56, 0, STUDIO_DESK_TOP_Y - topThick / 2, 0.48, woodMat);
      for (const lx of [-0.42, 0.42]) {
        for (const lz of [0.24, 0.72]) {
          addBox(0.04, STUDIO_DESK_TOP_Y - topThick, 0.04, lx, (STUDIO_DESK_TOP_Y - topThick) / 2, lz, legMat);
        }
      }

      // Laptop right under dog's typing front paws (z = 0.275)
      addBox(0.32, 0.016, 0.2, 0, STUDIO_DESK_TOP_Y + 0.008, 0.34, lapMat);
      const lid = addBox(0.32, 0.21, 0.014, 0, STUDIO_DESK_TOP_Y + 0.11, 0.455, lapMat);
      lid.rotation.x = 0.22;
      const scr = addBox(0.28, 0.17, 0.005, 0, STUDIO_DESK_TOP_Y + 0.11, 0.446, scrMat);
      scr.rotation.x = 0.22;
      if (s.shadowMesh) s.shadowMesh.position.set(0, STUDIO_CHAIR_SEAT_Y + 0.002, -0.06);

      s.propExtras.push({
        dispose: () => {
          for (const g of geos) g.dispose();
          woodMat.dispose();
          legMat.dispose();
          chairMat.dispose();
          lapMat.dispose();
          scrMat.dispose();
        },
      });
    } else if (activeProp === "bed") {
      // Cozy dog bed: spacious cushion top at EXACT STUDIO_BED_TOP_Y (0.06) so curled dog + tail fit inside bolster!
      const padGeo = new THREE.CylinderGeometry(0.5, 0.52, STUDIO_BED_TOP_Y, 36);
      const rimGeo = new THREE.TorusGeometry(0.49, 0.058, 12, 36);
      rimGeo.rotateX(Math.PI / 2);
      const padMat = new THREE.MeshStandardMaterial({ color: 0xe6d4be, roughness: 0.92 });
      const rimMat = new THREE.MeshStandardMaterial({ color: 0xc29e7a, roughness: 0.88 });
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.position.set(0.02, STUDIO_BED_TOP_Y / 2, -0.02);
      pad.receiveShadow = true;
      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.position.set(0.02, STUDIO_BED_TOP_Y + 0.014, -0.02);
      s.propRoot.add(pad, rim);
      if (s.shadowMesh) s.shadowMesh.position.set(0.02, STUDIO_BED_TOP_Y + 0.002, -0.02);
      s.propExtras.push({
        dispose: () => {
          padGeo.dispose();
          rimGeo.dispose();
          padMat.dispose();
          rimMat.dispose();
        },
      });
    } else if (s.shadowMesh) {
      s.shadowMesh.position.set(0, mode === "officeScale" ? 0.016 : 0.003, s.walkZ + 0.01);
    }

    s.renderNow();
  }, [ready, mode, activeProp]);

  // Update camera preset when mode, angle, or active furniture height changes
  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    const isDeskView = activeProp === "desk";
    let preset: CameraPreset =
      mode === "lineup"
        ? LINEUP_CAM
        : mode === "officeScale"
          ? ANGLE_PRESETS.threeQuarter.cam
          : ANGLE_PRESETS[angle].cam;

    if (isDeskView && angle === "threeQuarter") {
      preset = { pos: [1.58, 1.24, 1.56], target: [0, 0.68, 0.14], fov: 33 };
    } else if (isDeskView && angle === "side") {
      preset = { pos: [2.32, 0.88, 0.14], target: [0, 0.68, 0.14], fov: 32 };
    }

    s.camera.fov = preset.fov;
    s.camera.position.set(...preset.pos);
    s.controls.target.set(...preset.target);
    s.camera.updateProjectionMatrix();
    s.controls.update();
    s.renderNow();
  }, [mode, angle, activeProp, ready]);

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
            <b>Köpek Stüdyosu (v2 · Aşama 2c · IK + Poz Doğrulama)</b>
            <span className="dog-studio-meta">
              Köpek: {hud.dogTriangles.toLocaleString("tr")} üçgen · {hud.dogDrawCalls} draw call · {hud.bones} kemik
              {" · "}Güncelleme: {hud.animMs.toFixed(2)} ms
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
              <>
                <button
                  type="button"
                  className={`dog-studio-btn${showGrid ? " on" : ""}`}
                  title="Ayak kayması kontrolü için zemin ızgarası (0.18 m kareler)"
                  onClick={() => setShowGrid((v) => !v)}
                >
                  <Grid size={13} />
                  <span>Izgara</span>
                </button>
                <button
                  type="button"
                  className={`dog-studio-btn${showSkeleton ? " on" : ""}`}
                  onClick={() => setShowSkeleton((v) => !v)}
                >
                  İskelet
                </button>
              </>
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

        {(mode === "single" || mode === "officeScale") && (
          <div className="dog-studio-animbar">
            <label className="dog-studio-field">
              <span>Klip:</span>
              <select
                value={clip}
                onChange={(e) => applyClip(e.target.value as DogClipName)}
                aria-label="Animasyon klibi seç"
              >
                {DOG_CLIP_NAMES.map((name) => (
                  <option key={name} value={name}>
                    {DOG_CLIP_LABELS_TR[name]} ({name})
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              className={`dog-studio-btn${seqInfo.running ? " on" : ""}`}
              onClick={handleToggleTransitionTest}
            >
              <Sparkles size={13} />
              <span>
                {seqInfo.running
                  ? `Geçiş testi (${seqInfo.step}/${seqInfo.total} · ${DOG_CLIP_LABELS_TR[seqInfo.clip]})`
                  : "Geçiş testi"}
              </span>
            </button>

            <button
              type="button"
              className="dog-studio-btn"
              onClick={() => setPaused((p) => !p)}
              title={paused ? "Oynat" : "Duraklat"}
            >
              {paused ? <Play size={13} /> : <Pause size={13} />}
              <span>{paused ? "Oynat" : "Duraklat"}</span>
            </button>

            <div className="dog-studio-seg" aria-label="Oynatma hızı">
              {SPEED_OPTIONS.map((sp) => (
                <button key={sp} type="button" className={speed === sp ? "on" : ""} onClick={() => setSpeed(sp)}>
                  {sp}x
                </button>
              ))}
            </div>

            <button
              type="button"
              className={`dog-studio-btn${reducedMotion ? " on" : ""}`}
              onClick={() => setReducedMotion((v) => !v)}
              title="prefers-reduced-motion kipi"
            >
              Azaltılmış hareket
            </button>

            {mode === "single" && (
              <label className="dog-studio-field">
                <span>Mobilya:</span>
                <select
                  value={propMode}
                  onChange={(e) => setPropMode(e.target.value as StudioProp)}
                  aria-label="Stüdyo mobilyası"
                >
                  <option value="auto">Otomatik</option>
                  <option value="desk">Masa + Sandalye</option>
                  <option value="bed">Yatak</option>
                  <option value="none">Yok</option>
                </select>
              </label>
            )}
          </div>
        )}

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
