/**
 * Shared 3D status bubbles above dog heads ("…" working, "!" blocked, "✓" done).
 * Uses only 3 shared CanvasTextures across the entire office for minimal GPU memory.
 */
import * as THREE from "three";
import type { BubbleKind, DogFrame } from "../actor/brain";
import type { AgentSlot } from "../layout";
import { makeCanvasTexture } from "../palette";

function makeBubbleTex(symbol: string, bg: string, fg: string, border: string): THREE.CanvasTexture {
  return makeCanvasTexture(128, 128, (g) => {
    // Rounded speech-bubble pill with subtle tail triangle
    g.fillStyle = bg;
    g.strokeStyle = border;
    g.lineWidth = 6;
    g.beginPath();
    g.roundRect(14, 16, 100, 82, 34);
    g.fill();
    g.stroke();

    // Pointer tail
    g.beginPath();
    g.moveTo(52, 96);
    g.lineTo(64, 114);
    g.lineTo(76, 96);
    g.closePath();
    g.fill();

    g.fillStyle = fg;
    g.font = '800 54px "Segoe UI", system-ui, sans-serif';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(symbol, 64, 59);
  });
}

export class BubbleSystem {
  readonly group = new THREE.Group();
  private textures: THREE.Texture[] = [];
  private mats: Record<Exclude<BubbleKind, "none">, THREE.SpriteMaterial>;
  private sprites = new Map<string, THREE.Sprite>();

  constructor(isDark: boolean) {
    const workTex = makeBubbleTex(
      "…",
      isDark ? "rgba(28, 36, 52, 0.94)" : "rgba(255, 252, 247, 0.96)",
      isDark ? "#ff8c5a" : "#e86538",
      isDark ? "#ff8c5a" : "#e86538",
    );
    const doneTex = makeBubbleTex("✓", "#2fa862", "#ffffff", "#248c4f");
    const blockTex = makeBubbleTex("!", "#e59618", "#ffffff", "#c47c0c");

    this.textures.push(workTex, doneTex, blockTex);
    this.mats = {
      working: new THREE.SpriteMaterial({ map: workTex, transparent: true, depthWrite: false }),
      done: new THREE.SpriteMaterial({ map: doneTex, transparent: true, depthWrite: false }),
      blocked: new THREE.SpriteMaterial({ map: blockTex, transparent: true, depthWrite: false }),
    };
  }

  sync(
    frames: ReadonlyMap<string, Pick<DogFrame, "x" | "z" | "bubble" | "hopY">>,
    slots: ReadonlyMap<string, AgentSlot>,
    roomLiftY: ReadonlyMap<string, number>,
    t: number,
    reducedMotion: boolean,
  ): void {
    const activeIds = new Set<string>();

    for (const [id, f] of frames) {
      if (f.bubble === "none") continue;
      const slot = slots.get(id);
      if (!slot) continue;
      activeIds.add(id);

      let sp = this.sprites.get(id);
      if (!sp) {
        sp = new THREE.Sprite(this.mats[f.bubble]);
        this.group.add(sp);
        this.sprites.set(id, sp);
      } else if (sp.material !== this.mats[f.bubble]) {
        sp.material = this.mats[f.bubble];
      }

      const lift = roomLiftY.get(id) ?? 0;
      const baseFloorY = slot.elevation + (slot.kind === "atrium" ? 0.14 : slot.kind === "main-room" ? 0.12 : 0.08);
      const bob =
        reducedMotion
          ? 0
          : f.bubble === "blocked"
            ? Math.abs(Math.sin(t * 5.2)) * 0.12
            : Math.sin(t * 3.2) * 0.045;
      const scale = slot.tier === "side" ? 0.44 : 0.54;
      const yOff = (f.bubble === "working" ? 1.88 : 1.56) * (slot.tier === "side" ? 0.84 : 1.0);

      sp.visible = true;
      sp.position.set(f.x, baseFloorY + lift + yOff + f.hopY + bob, f.z);
      sp.scale.set(scale, scale, 1);
    }

    for (const [id, sp] of this.sprites) {
      if (!activeIds.has(id)) sp.visible = false;
    }
  }

  dispose(): void {
    for (const sp of this.sprites.values()) sp.removeFromParent();
    this.sprites.clear();
    for (const m of Object.values(this.mats)) m.dispose();
    for (const t of this.textures) t.dispose();
    this.textures = [];
    this.group.clear();
  }
}
