/**
 * Abstract procedural Canvas screen textures for each of the 10 main rooms (Section A.4 & B).
 * No real logos, brands, faces, or copied text — pure abstract geometric indicators of each role's craft.
 * Screens glow alive when the agent is working and dim when idle.
 */
import * as THREE from "three";
import type { RoomPropKind } from "../layout";
import { makeCanvasTexture } from "../palette";

export function makeRoomScreenTexture(kind: RoomPropKind): THREE.CanvasTexture {
  return makeCanvasTexture(256, 160, (g) => {
    // Dark matte screen backdrop (not pure black)
    g.fillStyle = "#182030";
    g.fillRect(0, 0, 256, 160);

    // Subtle top chrome strip
    g.fillStyle = "#243046";
    g.fillRect(0, 0, 256, 18);
    for (let i = 0; i < 3; i++) {
      g.fillStyle = i === 0 ? "#e0735a" : i === 1 ? "#e6b84c" : "#4cc38a";
      g.beginPath();
      g.arc(14 + i * 11, 9, 3, 0, Math.PI * 2);
      g.fill();
    }

    switch (kind) {
      case "shoot": {
        // Abstract shot chart: half-court arc + make (green) / miss (orange) markers
        g.strokeStyle = "#5a82c4";
        g.lineWidth = 2;
        g.strokeRect(20, 26, 216, 118);
        g.beginPath();
        g.arc(128, 134, 72, Math.PI, 0);
        g.stroke();
        g.strokeRect(92, 92, 72, 52);
        const shots: [number, number, boolean][] = [
          [74, 86, true],
          [98, 66, true],
          [128, 56, true],
          [158, 72, false],
          [180, 96, true],
          [112, 108, true],
          [144, 102, false],
          [128, 82, true],
        ];
        for (const [x, y, made] of shots) {
          g.fillStyle = made ? "#4ade80" : "#f59e0b";
          g.beginPath();
          g.arc(x, y, 5, 0, Math.PI * 2);
          g.fill();
        }
        break;
      }

      case "coach": {
        // Video playback frame + scrubber progress bar
        g.fillStyle = "#22324c";
        g.fillRect(18, 28, 220, 90);
        // Abstract court trajectory inside frame
        g.strokeStyle = "#7bc2f5";
        g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(46, 100);
        g.quadraticCurveTo(120, 42, 198, 76);
        g.stroke();
        // Play triangle center
        g.fillStyle = "rgba(255,255,255,0.85)";
        g.beginPath();
        g.moveTo(120, 62);
        g.lineTo(120, 86);
        g.lineTo(140, 74);
        g.closePath();
        g.fill();
        // Timeline scrubber bar
        g.fillStyle = "#33435e";
        g.fillRect(18, 132, 220, 8);
        g.fillStyle = "#5ea6d8";
        g.fillRect(18, 132, 146, 8);
        g.fillStyle = "#f4f8ff";
        g.beginPath();
        g.arc(164, 136, 6, 0, Math.PI * 2);
        g.fill();
        break;
      }

      case "quality": {
        // Automated test rows turning green
        for (let r = 0; r < 5; r++) {
          const y = 30 + r * 24;
          g.fillStyle = r < 4 ? "#34d399" : "#38bdf8";
          g.beginPath();
          g.arc(28, y + 7, 5, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = "#32445e";
          g.fillRect(44, y + 2, 132 + ((r * 23) % 52), 10);
          g.fillStyle = r < 4 ? "#34d399" : "#38bdf8";
          g.fillRect(44, y + 2, 74 + ((r * 19) % 44), 10);
        }
        break;
      }

      case "social": {
        // Vertical mobile feed card blocks scrolling
        g.fillStyle = "#263145";
        g.fillRect(74, 24, 108, 126);
        g.fillStyle = "#e6b84c";
        g.fillRect(84, 34, 88, 42);
        g.fillStyle = "#485975";
        g.fillRect(84, 84, 68, 8);
        g.fillRect(84, 98, 88, 6);
        g.fillStyle = "#d9884e";
        g.fillRect(84, 114, 88, 28);
        break;
      }

      case "sponsor": {
        // Inbox message rows with unread peach highlight
        for (let r = 0; r < 5; r++) {
          const y = 30 + r * 24;
          g.fillStyle = r < 2 ? "#e89862" : "#34445e";
          g.fillRect(18, y, 220, 17);
          g.fillStyle = r < 2 ? "#fff6ed" : "#6b7e9c";
          g.fillRect(28, y + 5, 58, 6);
          g.fillRect(98, y + 5, 110, 6);
        }
        break;
      }

      case "store": {
        // Store listing card + verified badge
        g.fillStyle = "#25364a";
        g.fillRect(24, 30, 208, 112);
        g.fillStyle = "#48afa3";
        g.fillRect(38, 44, 52, 52);
        g.fillStyle = "#9ec8c3";
        g.fillRect(104, 48, 96, 12);
        g.fillStyle = "#526882";
        g.fillRect(104, 68, 76, 8);
        g.fillRect(104, 82, 64, 8);
        // Verified checkmark pill
        g.fillStyle = "#34d399";
        g.fillRect(104, 106, 68, 20);
        g.strokeStyle = "#142228";
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(128, 116);
        g.lineTo(136, 122);
        g.lineTo(148, 110);
        g.stroke();
        break;
      }

      case "tech": {
        // Abstract concentric radar sweep
        const cx = 128;
        const cy = 90;
        g.strokeStyle = "#7a6cc4";
        g.lineWidth = 1.8;
        for (const r of [18, 36, 54]) {
          g.beginPath();
          g.arc(cx, cy, r, 0, Math.PI * 2);
          g.stroke();
        }
        g.beginPath();
        g.moveTo(cx - 56, cy);
        g.lineTo(cx + 56, cy);
        g.moveTo(cx, cy - 56);
        g.lineTo(cx, cy + 56);
        g.stroke();
        // Sweep wedge
        g.fillStyle = "rgba(155, 134, 240, 0.38)";
        g.beginPath();
        g.moveTo(cx, cy);
        g.arc(cx, cy, 54, -0.75, -0.1);
        g.closePath();
        g.fill();
        // Blip dots
        g.fillStyle = "#c4b5fd";
        g.beginPath();
        g.arc(cx + 28, cy - 22, 4, 0, Math.PI * 2);
        g.arc(cx - 20, cy + 16, 3.5, 0, Math.PI * 2);
        g.fill();
        break;
      }

      case "video": {
        // 3D view: ground, a round character, a ball on its arc, and a keyframe timeline below
        g.fillStyle = "#2a3a54";
        g.fillRect(14, 26, 228, 88);
        g.fillStyle = "#5f7f3c";
        g.fillRect(14, 92, 228, 22);
        g.strokeStyle = "#d7e6b8";
        g.lineWidth = 2;
        g.setLineDash([5, 5]);
        g.beginPath();
        g.moveTo(84, 74);
        g.quadraticCurveTo(140, 14, 200, 66);
        g.stroke();
        g.setLineDash([]);
        g.fillStyle = "#e23b2e";
        g.fillRect(62, 72, 22, 26);
        g.fillStyle = "#f2c29b";
        g.beginPath();
        g.arc(73, 60, 14, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#f08a3c";
        g.beginPath();
        g.arc(146, 41, 8, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#33435e";
        g.fillRect(14, 122, 228, 6);
        g.fillRect(14, 136, 228, 6);
        g.fillStyle = "#a9cf6a";
        for (const x of [26, 58, 96, 120, 168, 214]) g.fillRect(x, 120, 6, 10);
        for (const x of [40, 84, 150, 196]) g.fillRect(x, 134, 6, 10);
        g.fillStyle = "#ff8c5a";
        g.fillRect(132, 116, 2, 32);
        break;
      }

      case "auditor": {
        // Audit checklist filling row by row
        for (let r = 0; r < 5; r++) {
          const y = 30 + r * 24;
          g.strokeStyle = "#d48a96";
          g.lineWidth = 2;
          g.strokeRect(24, y + 1, 14, 14);
          if (r < 4) {
            g.strokeStyle = "#4ade80";
            g.beginPath();
            g.moveTo(27, y + 8);
            g.lineTo(31, y + 12);
            g.lineTo(36, y + 4);
            g.stroke();
          }
          g.fillStyle = "#52627c";
          g.fillRect(48, y + 4, 150 - r * 12, 8);
        }
        break;
      }

      case "manager":
      default: {
        // Sliding workflow kanban columns
        const colCols = ["#e58a72", "#5ea6d8", "#48afa3"];
        for (let c = 0; c < 3; c++) {
          const x = 20 + c * 74;
          g.fillStyle = "#232e42";
          g.fillRect(x, 28, 64, 116);
          g.fillStyle = colCols[c];
          g.fillRect(x, 28, 64, 8);
          for (let card = 0; card < 3; card++) {
            g.fillStyle = "#364661";
            g.fillRect(x + 6, 44 + card * 30, 52, 22);
          }
        }
        break;
      }
    }
  });
}
