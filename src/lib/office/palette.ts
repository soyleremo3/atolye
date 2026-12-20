/**
 * Theme palettes, Section B room identity colors, and procedural Canvas textures for Office v4.
 * Color discipline (Section A.1): each room = 1 primary wall color + 1 lighter tone (rug/accent)
 * + shared neutrals (cream floor, light wood, off-white/grey fixtures). Max 3 colors per room.
 */
import * as THREE from "three";
import type { DeptId } from "../departments";
import { clipSafe } from "./sanitize";
import type { OfficeTheme } from "./types";

export type OfficePalette = {
  deckTop: number;
  deckSide: number;
  plinth: number;
  baseRim: number;
  baseRimEmissive: number;
  baseRimIntensity: number;
  walkway: number;
  sideFloor: number;
  roomFloor: number;
  plannedFloor: number;
  atriumFloor: number;
  wainscot: number;
  wood: number;
  woodDark: number;
  woodLight: number;
  cream: number;
  offWhite: number;
  charcoal: number;
  metal: number;
  glass: number;
  lampShade: number;
  lampEmissive: number;
  lampIntensity: number;
  foliage: [number, number, number];
  terracotta: number;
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
    wallDelta: 0.04,
    rugDelta: 0.12,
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

/** Section B room identity colors — distinct, professional, muted-pastel (no pure neon primaries). */
export const ROOM_ACCENTS: Record<string, number> = {
  manager: 0xdf7b63, // coral + cream
  auditor: 0xc77a86, // dusty rose (gül kurusu)
  shoot: 0x4f6fa8, // navy-blue (lacivert-mavi)
  coach: 0x5ea6d8, // sky blue (gök mavisi)
  quality: 0x49a4b0, // cyan (camgöbeği)
  social: 0xd8aa45, // mustard yellow (hardal sarı)
  sponsor: 0xe39460, // peach-orange (şeftali-turuncu)
  store: 0x48afa3, // turquoise (turkuaz)
  tech: 0x8d79cc, // lavender-purple (lavanta-mor)
  video: 0x86a84f, // pistachio green (fıstık yeşili)
};

export const DEPT_PASTELS: Record<DeptId, number> = {
  yonetim: 0xdf7b63,
  muhendislik: 0x5b95cf,
  buyume: 0xdea64b,
  istihbarat: 0x8d79cc,
};

/** Muted side-hall palette for cozy low-profile dog beds. */
export const LOUNGE_BED_COLORS = [
  0xd9cbb6,
  0xcfc2ae,
  0xdcc3ae,
  0xc6c9bc,
  0xd5beaa,
  0xc8c3bd,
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
    Math.max(0.04, Math.min(0.88, hsl.s + deltaS)),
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

export function makeRugTexture(accent: number, pal: OfficePalette, pattern: RugPattern): THREE.CanvasTexture {
  const base = shadeColor(accent, pal.rugDelta, -0.1);
  const light = shadeColor(base, 0.14, -0.06);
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
      for (let y = 62; y < 270; y += 44) g.fillRect(46, y, 420, 14);
      g.fillStyle = hexStr(deep);
      for (let y = 84; y < 260; y += 44) g.fillRect(62, y, 388, 5);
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

/** Bold architectural floor label (text clipped safely for canvas rendering). */
export function makeFloorLabelTexture(
  text: string,
  accent: number,
  pal: OfficePalette,
  align: CanvasTextAlign = "center",
  fontSize = 112,
): THREE.CanvasTexture {
  const safe = clipSafe(text, 28).toLocaleUpperCase("tr");
  return makeCanvasTexture(1024, 184, (g) => {
    g.font = `900 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
    g.fillStyle = hexStr(shadeColor(accent, pal.floorTextDelta, 0.04));
    g.globalAlpha = pal.floorTextAlpha;
    g.textBaseline = "middle";
    g.textAlign = align;
    const x = align === "center" ? 512 : align === "right" ? 996 : 24;
    g.fillText(safe, x, 94, 976);
  });
}

// ------------------------------------------------------------------ Section B procedural wall art textures

export function makeCourtBoardTexture(isDark: boolean, accent: number): THREE.CanvasTexture {
  return makeCanvasTexture(512, 320, (g) => {
    g.fillStyle = isDark ? "#232c3d" : "#fdfbf6";
    g.fillRect(0, 0, 512, 320);
    g.strokeStyle = hexStr(shadeColor(accent, isDark ? 0.12 : -0.15));
    g.lineWidth = 4;
    g.strokeRect(20, 20, 472, 280);
    g.strokeRect(180, 20, 152, 130);
    g.beginPath();
    g.arc(256, 150, 52, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(256, 62, 185, 0.14 * Math.PI, 0.86 * Math.PI);
    g.stroke();
    g.strokeStyle = "#d96c43";
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(120, 225);
    g.quadraticCurveTo(190, 155, 240, 110);
    g.stroke();
    g.fillStyle = hexStr(accent);
    g.font = "900 34px sans-serif";
    g.fillText("X", 108, 242);
    g.fillText("X", 365, 225);
    g.fillStyle = "#d96c43";
    g.fillText("O", 242, 118);
    g.fillText("O", 322, 148);
  });
}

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
    g.fillStyle = "#df7b63";
    g.beginPath();
    g.arc(128, 128, 9, 0, Math.PI * 2);
    g.fill();
  });
}

export function makeWallDecorTexture(
  kind: "chart" | "court" | "calendar" | "testgrid" | "socialgrid" | "leads" | "rules" | "radar",
  accent: number,
  isDark: boolean,
): THREE.CanvasTexture {
  const bg = isDark ? "#262f42" : "#fcf9f2";
  const ink = isDark ? "#d8e0f0" : "#4a423b";
  const muted = isDark ? "#66748f" : "#c4b7a4";
  const acc = hexStr(accent);
  const accSoft = hexStr(shadeColor(accent, isDark ? -0.05 : 0.2));

  return makeCanvasTexture(256, 192, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, 256, 192);
    g.strokeStyle = muted;
    g.lineWidth = 4;
    g.strokeRect(8, 8, 240, 176);

    if (kind === "chart") {
      // Framed audit bar/schedule chart
      g.fillStyle = acc;
      g.fillRect(20, 20, 216, 18);
      for (let i = 0; i < 4; i++) {
        const y = 52 + i * 30;
        g.fillStyle = muted;
        g.fillRect(24, y, 42, 12);
        g.fillStyle = i % 2 === 0 ? acc : accSoft;
        g.fillRect(76, y, 60 + i * 28, 12);
      }
    } else if (kind === "court") {
      // Minimal basketball half-court blueprint
      g.strokeStyle = acc;
      g.lineWidth = 3;
      g.strokeRect(24, 24, 208, 144);
      g.strokeRect(92, 24, 72, 68);
      g.beginPath();
      g.arc(128, 92, 26, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.arc(128, 42, 84, 0.15 * Math.PI, 0.85 * Math.PI);
      g.stroke();
    } else if (kind === "calendar") {
      // Training calendar grid
      g.fillStyle = acc;
      g.fillRect(18, 18, 220, 28);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 5; c++) {
          g.fillStyle = (r + c) % 3 === 0 ? accSoft : muted;
          g.fillRect(24 + c * 42, 58 + r * 36, 34, 26);
        }
      }
    } else if (kind === "testgrid") {
      // Green / red QA status matrix
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 6; c++) {
          const fail = r === 2 && c === 4;
          g.fillStyle = fail ? "#d96b6b" : "#4fa87e";
          g.fillRect(22 + c * 36, 26 + r * 36, 26, 26);
        }
      }
    } else if (kind === "socialgrid") {
      // 3x3 post squares collage
      const cols = [acc, accSoft, muted];
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          g.fillStyle = cols[(r * 2 + c) % 3];
          g.fillRect(36 + c * 62, 20 + r * 52, 52, 42);
        }
      }
    } else if (kind === "leads") {
      // Sponsor leads pinboard cards
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          const x = 22 + c * 74;
          const y = 26 + r * 74;
          g.fillStyle = (r + c) % 2 === 0 ? accSoft : bg;
          g.fillRect(x, y, 62, 58);
          g.strokeStyle = acc;
          g.lineWidth = 2;
          g.strokeRect(x, y, 62, 58);
          g.fillStyle = acc;
          g.beginPath();
          g.arc(x + 31, y + 8, 4, 0, Math.PI * 2);
          g.fill();
        }
      }
    } else if (kind === "rules") {
      // Store rules checklist board
      g.fillStyle = acc;
      g.fillRect(20, 20, 216, 20);
      for (let i = 0; i < 4; i++) {
        const y = 54 + i * 30;
        g.fillStyle = acc;
        g.beginPath();
        g.arc(32, y + 6, 6, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = ink;
        g.fillRect(48, y + 2, 168 - i * 16, 8);
      }
    } else {
      // Tech radar poster
      const cx = 128;
      const cy = 96;
      g.strokeStyle = acc;
      g.lineWidth = 2.5;
      for (const r of [22, 44, 66]) {
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2);
        g.stroke();
      }
      g.beginPath();
      g.moveTo(cx - 72, cy);
      g.lineTo(cx + 72, cy);
      g.moveTo(cx, cy - 72);
      g.lineTo(cx, cy + 72);
      g.stroke();
      g.fillStyle = acc;
      g.beginPath();
      g.arc(cx + 34, cy - 24, 6, 0, Math.PI * 2);
      g.arc(cx - 26, cy + 18, 5, 0, Math.PI * 2);
      g.fill();
    }
  });
}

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
