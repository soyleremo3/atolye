/**
 * Theme palettes, department color families, and procedural Canvas textures for Office v4.
 * Warm cream isometric diorama in Light mode, architectural twilight studio with crisp base rim in Dark mode.
 * Pastel palette with zero pure black.
 */
import * as THREE from "three";
import type { DeptId } from "../departments";
import type { OfficeTheme } from "./types";

export type OfficePalette = {
  /** Main tabletop diorama upper surface. */
  deckTop: number;
  /** Diorama thick side bevel. */
  deckSide: number;
  /** Recessed plinth under the diorama. */
  plinth: number;
  /** Soft rim trim / bevel edge separating diorama base from background (especially crisp in Dark theme). */
  baseRim: number;
  baseRimEmissive: number;
  baseRimIntensity: number;
  /** Lighter walkway path strip between main rooms. */
  walkway: number;
  /** Lower stepped Side Hall floor. */
  sideFloor: number;
  /** Main room interior cream floor. */
  roomFloor: number;
  /** Faded planned room/desk tint. */
  plannedFloor: number;
  /** Manager atrium warm oak inlay floor. */
  atriumFloor: number;
  /** Lower wainscoting wall tone (two-tone walls). */
  wainscot: number;
  /** Primary warm oak wood. */
  wood: number;
  /** Darker walnut trim / legs. */
  woodDark: number;
  /** Light maple / birch accent wood. */
  woodLight: number;
  /** Soft cream fabric / cushions. */
  cream: number;
  /** Off-white frames, papers, trims. */
  offWhite: number;
  /** Soft dark charcoal (never pure black). */
  charcoal: number;
  /** Metallic laptop shell. */
  metal: number;
  /** Frosted glass tint for side hall partitions. */
  glass: number;
  /** Warm lamp shade & glow. */
  lampShade: number;
  lampEmissive: number;
  lampIntensity: number;
  /** Low-poly foliage palette. */
  foliage: [number, number, number];
  terracotta: number;
  /** Lighting rig. */
  hemiSky: number;
  hemiGround: number;
  hemiInt: number;
  sunColor: number;
  sunInt: number;
  fillColor: number;
  fillInt: number;
  rimColor: number;
  rimInt: number;
  exposure: number;
  /** Selection and hover accents. */
  selectColor: number;
  hoverColor: number;
  wallDelta: number;
  rugDelta: number;
  floorTextAlpha: number;
  floorTextDelta: number;
  screenBg: string;
  screenFg: string;
  screenMuted: string;
  screenAccent: string;
  aoColor: string;
  aoOpacity: number;
};

export const PALETTES: Record<OfficeTheme, OfficePalette> = {
  light: {
    deckTop: 0xefe2cc,
    deckSide: 0xdec8a9,
    plinth: 0xcab08c,
    baseRim: 0xf7eee0,
    baseRimEmissive: 0x000000,
    baseRimIntensity: 0,
    walkway: 0xfbf5ea,
    sideFloor: 0xf0e4cf,
    roomFloor: 0xfaf3e8,
    plannedFloor: 0xede5d7,
    atriumFloor: 0xf5e8d2,
    wainscot: 0xf8f1e4,
    wood: 0xd6ad80,
    woodDark: 0x9c724c,
    woodLight: 0xe7cca8,
    cream: 0xfdf8ef,
    offWhite: 0xfefcf8,
    charcoal: 0x3b3532,
    metal: 0xdcd7cf,
    glass: 0xe6eff5,
    lampShade: 0xfae6b8,
    lampEmissive: 0x7c5d22,
    lampIntensity: 0.55,
    foliage: [0x74b868, 0x5c9f58, 0x90c878],
    terracotta: 0xd48358,
    hemiSky: 0xfffaf2,
    hemiGround: 0xd9c2a5,
    hemiInt: 1.38,
    sunColor: 0xfff3df,
    sunInt: 1.95,
    fillColor: 0xffe5cc,
    fillInt: 0.45,
    rimColor: 0xfff6e8,
    rimInt: 0.25,
    exposure: 1.03,
    selectColor: 0xe86538,
    hoverColor: 0xd9734a,
    wallDelta: 0.05,
    rugDelta: 0.02,
    floorTextAlpha: 0.86,
    floorTextDelta: -0.34,
    screenBg: "#252c3b",
    screenFg: "#f5efe6",
    screenMuted: "#9aa6be",
    screenAccent: "#f4976c",
    aoColor: "rgba(92, 68, 44, 0.22)",
    aoOpacity: 0.55,
  },
  dark: {
    deckTop: 0x222938,
    deckSide: 0x1a202e,
    plinth: 0x131824,
    baseRim: 0x5c6e8f,
    baseRimEmissive: 0x3b4d70,
    baseRimIntensity: 0.65,
    walkway: 0x313a4e,
    sideFloor: 0x1e2534,
    roomFloor: 0x262e40,
    plannedFloor: 0x1f2534,
    atriumFloor: 0x2a3346,
    wainscot: 0x30394e,
    wood: 0x7e5f46,
    woodDark: 0x523d2d,
    woodLight: 0x9c795c,
    cream: 0x394258,
    offWhite: 0xd6deec,
    charcoal: 0x222836,
    metal: 0x4b566e,
    glass: 0x4f6887,
    lampShade: 0xffdc92,
    lampEmissive: 0xe09134,
    lampIntensity: 1.35,
    foliage: [0x4c9460, 0x3a7a4f, 0x62ae74],
    terracotta: 0xa66242,
    hemiSky: 0xbdd5ff,
    hemiGround: 0x1f273a,
    hemiInt: 1.02,
    sunColor: 0xdce8ff,
    sunInt: 1.42,
    fillColor: 0xffbc82,
    fillInt: 0.55,
    rimColor: 0x9ec0ff,
    rimInt: 0.85,
    exposure: 1.14,
    selectColor: 0xff8452,
    hoverColor: 0xffa072,
    wallDelta: -0.17,
    rugDelta: -0.22,
    floorTextAlpha: 0.92,
    floorTextDelta: 0.28,
    screenBg: "#171d29",
    screenFg: "#edf2fb",
    screenMuted: "#8d9bb6",
    screenAccent: "#ff8c5a",
    aoColor: "rgba(10, 14, 24, 0.45)",
    aoOpacity: 0.7,
  },
};

/** Pastel wall base hues derived from DEPTS colors. */
export const ROOM_ACCENTS: Record<string, number> = {
  manager: 0xe58a72, // yonetim warm coral
  auditor: 0xdf947d, // yonetim muted salmon
  shoot: 0x729ee0, // muhendislik sky cobalt
  coach: 0x67b0d6, // muhendislik ocean mist
  quality: 0x7f95de, // muhendislik periwinkle
  social: 0xebaa56, // buyume warm apricot
  sponsor: 0xebb955, // buyume butter gold
  store: 0xe69f58, // buyume amber honey
  tech: 0x9c86d6, // istihbarat soft lavender
};

export const DEPT_PASTELS: Record<DeptId, number> = {
  yonetim: 0xe58a72,
  muhendislik: 0x70a2df,
  buyume: 0xebb255,
  istihbarat: 0x9c86d6,
};

/** Muted side-hall palette for cozy low-profile dog beds (warm oat, linen, stone, soft clay, muted sage). */
export const LOUNGE_BED_COLORS = [
  0xd9cbb6, // warm oat
  0xcfc2ae, // soft stone
  0xdcc3ae, // muted peach sand
  0xc6c9bc, // dusty sage linen
  0xd5beaa, // warm clay
  0xc8c3bd, // dove grey-beige
];

export function hexStr(n: number): string {
  return `#${(n & 0xffffff).toString(16).padStart(6, "0")}`;
}

export function shadeColor(n: number, deltaL: number, deltaS = 0): number {
  const c = new THREE.Color(n);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(
    hsl.h,
    Math.max(0.04, Math.min(0.92, hsl.s + deltaS)),
    Math.max(0.08, Math.min(0.94, hsl.l + deltaL)),
  );
  return c.getHex();
}

export function makeCanvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  draw(ctx);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Shared wall-to-floor ambient occlusion gradient strip texture. */
export function makeAoTexture(pal: OfficePalette): THREE.CanvasTexture {
  return makeCanvasTexture(64, 64, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, pal.aoColor);
    grad.addColorStop(0.5, "rgba(0,0,0,0.05)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
}

export type RugPattern = "diamond" | "stripes" | "chevron" | "dots" | "woven";

/** Procedural woven rug texture with department accent pattern. */
export function makeRugTexture(accent: number, pal: OfficePalette, pattern: RugPattern): THREE.CanvasTexture {
  const base = shadeColor(accent, pal.rugDelta, -0.06);
  const light = shadeColor(base, 0.16, -0.05);
  const deep = shadeColor(base, -0.1, 0.02);

  return makeCanvasTexture(512, 320, (g) => {
    g.fillStyle = hexStr(base);
    g.fillRect(0, 0, 512, 320);

    g.strokeStyle = hexStr(light);
    g.lineWidth = 10;
    g.strokeRect(18, 18, 476, 284);
    g.strokeStyle = hexStr(deep);
    g.lineWidth = 3;
    g.strokeRect(30, 30, 452, 260);

    if (pattern === "diamond") {
      for (let i = 0; i < 4; i++) {
        const cx = 96 + i * 106;
        g.fillStyle = hexStr(light);
        g.beginPath();
        g.moveTo(cx, 84);
        g.lineTo(cx + 42, 160);
        g.lineTo(cx, 236);
        g.lineTo(cx - 42, 160);
        g.closePath();
        g.fill();
        g.fillStyle = hexStr(deep);
        g.beginPath();
        g.moveTo(cx, 124);
        g.lineTo(cx + 20, 160);
        g.lineTo(cx, 196);
        g.lineTo(cx - 20, 160);
        g.closePath();
        g.fill();
      }
    } else if (pattern === "stripes") {
      g.fillStyle = hexStr(light);
      for (let y = 62; y < 270; y += 44) {
        g.fillRect(46, y, 420, 14);
      }
      g.fillStyle = hexStr(deep);
      for (let y = 84; y < 260; y += 44) {
        g.fillRect(62, y, 388, 5);
      }
    } else if (pattern === "chevron") {
      g.strokeStyle = hexStr(light);
      g.lineWidth = 10;
      for (let y = 78; y <= 242; y += 42) {
        g.beginPath();
        for (let x = 44; x <= 468; x += 48) {
          const dy = ((x - 44) / 48) % 2 === 0 ? -12 : 12;
          if (x === 44) g.moveTo(x, y + dy);
          else g.lineTo(x, y + dy);
        }
        g.stroke();
      }
    } else if (pattern === "woven") {
      // Calm, understated woven mat for the cozy lounge corner
      g.strokeStyle = hexStr(light);
      g.lineWidth = 3;
      for (let y = 52; y <= 268; y += 22) {
        g.beginPath();
        g.moveTo(44, y);
        g.lineTo(468, y);
        g.stroke();
      }
      g.strokeStyle = hexStr(deep);
      g.lineWidth = 2;
      for (let x = 64; x <= 448; x += 48) {
        g.beginPath();
        g.moveTo(x, 44);
        g.lineTo(x, 276);
        g.stroke();
      }
    } else {
      g.fillStyle = hexStr(light);
      for (let x = 72; x <= 440; x += 52) {
        for (let y = 74; y <= 246; y += 44) {
          g.beginPath();
          g.arc(x + ((y / 44) % 2 ? 18 : 0), y, 8, 0, Math.PI * 2);
          g.fill();
        }
      }
    }

    g.fillStyle = hexStr(light);
    for (let y = 24; y < 296; y += 14) {
      g.fillRect(4, y, 10, 4);
      g.fillRect(498, y, 10, 4);
    }
  });
}

/** Bold, high-contrast architectural floor label readable even at overview ("Hepsi") zoom. */
export function makeFloorLabelTexture(
  text: string,
  accent: number,
  pal: OfficePalette,
  align: CanvasTextAlign = "center",
  fontSize = 112,
): THREE.CanvasTexture {
  return makeCanvasTexture(1024, 184, (g) => {
    g.font = `900 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
    g.fillStyle = hexStr(shadeColor(accent, pal.floorTextDelta, 0.04));
    g.globalAlpha = pal.floorTextAlpha;
    g.textBaseline = "middle";
    g.textAlign = align;
    const x = align === "center" ? 512 : align === "right" ? 996 : 24;
    g.fillText(text.toLocaleUpperCase("tr"), x, 94, 976);
  });
}

/** Coach tactical whiteboard basketball half-court texture. */
export function makeCourtBoardTexture(isDark: boolean): THREE.CanvasTexture {
  return makeCanvasTexture(512, 320, (g) => {
    g.fillStyle = isDark ? "#232a38" : "#fdfbf6";
    g.fillRect(0, 0, 512, 320);
    g.strokeStyle = isDark ? "#5d7399" : "#c7b8a3";
    g.lineWidth = 4;
    g.strokeRect(20, 20, 472, 280);
    g.strokeRect(180, 20, 152, 130);
    g.beginPath();
    g.arc(256, 150, 52, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(256, 62, 185, 0.14 * Math.PI, 0.86 * Math.PI);
    g.stroke();
    g.strokeStyle = "#e86538";
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(120, 225);
    g.quadraticCurveTo(190, 155, 240, 110);
    g.stroke();
    g.fillStyle = "#4f86d9";
    g.font = "800 32px sans-serif";
    g.fillText("X", 108, 242);
    g.fillText("X", 365, 225);
    g.fillStyle = "#e86538";
    g.fillText("O", 242, 118);
    g.fillText("O", 322, 148);
  });
}

/** Auditor wall clock dial texture. */
export function makeClockTexture(isDark: boolean): THREE.CanvasTexture {
  return makeCanvasTexture(256, 256, (g) => {
    g.fillStyle = isDark ? "#2c3446" : "#fffdf8";
    g.beginPath();
    g.arc(128, 128, 120, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = isDark ? "#9aa8c4" : "#5a4d42";
    g.lineWidth = 8;
    g.stroke();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.beginPath();
      g.moveTo(128 + Math.cos(a) * 88, 128 + Math.sin(a) * 88);
      g.lineTo(128 + Math.cos(a) * 106, 128 + Math.sin(a) * 106);
      g.lineWidth = i % 3 === 0 ? 7 : 3;
      g.stroke();
    }
    g.strokeStyle = isDark ? "#edf2fb" : "#342d2a";
    g.lineWidth = 9;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(128, 128);
    g.lineTo(84, 96);
    g.stroke();
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(128, 128);
    g.lineTo(176, 86);
    g.stroke();
    g.fillStyle = "#e86538";
    g.beginPath();
    g.arc(128, 128, 9, 0, Math.PI * 2);
    g.fill();
  });
}

/** Manager Atrium live status screen canvas updater. */
export function drawAtriumScreen(
  canvas: HTMLCanvasElement,
  workingCount: number,
  pendingApprovals: number,
  mainCount: number,
  sideCount: number,
  pal: OfficePalette,
): void {
  const g = canvas.getContext("2d")!;
  const w = canvas.width;
  const h = canvas.height;
  g.fillStyle = pal.screenBg;
  g.fillRect(0, 0, w, h);

  g.fillStyle = pal.screenAccent;
  g.fillRect(0, 0, w, 14);

  g.fillStyle = pal.screenMuted;
  g.font = '700 22px "Segoe UI", system-ui, sans-serif';
  g.textBaseline = "top";
  g.fillText("ATÖLYE · YÖNETİCİ PANOSU", 28, 30);

  g.fillStyle = workingCount > 0 ? "#4ade80" : pal.screenFg;
  g.font = '800 72px "Segoe UI", system-ui, sans-serif';
  g.fillText(String(workingCount), 30, 74);
  g.fillStyle = pal.screenMuted;
  g.font = '600 22px "Segoe UI", system-ui, sans-serif';
  g.fillText("ÇALIŞAN AJAN", 30, 154);

  g.fillStyle = "rgba(255,255,255,0.12)";
  g.fillRect(256, 72, 2, 114);

  g.fillStyle = pendingApprovals > 0 ? "#fbbf24" : pal.screenFg;
  g.font = '800 72px "Segoe UI", system-ui, sans-serif';
  g.fillText(String(pendingApprovals), 286, 74);
  g.fillStyle = pal.screenMuted;
  g.font = '600 22px "Segoe UI", system-ui, sans-serif';
  g.fillText("BEKLEYEN ONAY", 286, 154);

  g.fillStyle = "rgba(255,255,255,0.08)";
  g.fillRect(28, 204, w - 56, 40);
  g.fillStyle = pal.screenFg;
  g.font = '600 20px "Segoe UI", system-ui, sans-serif';
  g.fillText(`ANA EKİP: ${mainCount}    ·    YAN EKİP: ${sideCount}`, 44, 214);
}
