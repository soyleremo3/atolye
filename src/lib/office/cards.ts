/**
 * Frosted-glass HTML CSS2D cards for Office v4 with screen-space collision avoidance.
 *
 * Rules:
 * - Main cards: compact (max ~170px), anchored above each room's back-left wall corner.
 *   "Yönetici ve dağıtıcı" shortened to "Yönetici". Full card (did/next) only on hover or click.
 * - Side hall labels:
 *   - In "Hepsi" & "Ana ekip": visible ONLY for working / blocked / failed (or hovered/selected).
 *   - In "Yan ekip": all pills visible, small, above the desk's back edge.
 *   - Dot colors: idle/waiting = grey, working = pulsing orange, done = green,
 *     blocked = amber, failed = red, planned = dashed grey. Never green for an idle side role.
 * - Non-agent furniture (`bridge`, `info`): tags shown ONLY on hover (or selected).
 */
import * as THREE from "three";
import { CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { WALL_HEIGHT, type AgentSlot } from "./layout";
import { waitsForOwner } from "../ownerWait";
import { clipSafe, escHtml } from "./sanitize";
import type { OfficeAgent, OfficeFilter, OfficeState } from "./types";

const clip = clipSafe;

/** Recent completion window for main roles (24 h): older "done" shows grey "boşta · son iş ...". */
const MAIN_RECENT_DONE_MS = 24 * 60 * 60_000;
/** Recent completion window for side roles (10 min): older side "done" renders as idle/waiting (grey). */
const SIDE_RECENT_DONE_MS = 10 * 60_000;

const MAIN_CARD_LABELS: Record<string, string> = {
  manager: "Yönetici",
  shoot: "Shoot",
  coach: "Coach",
  quality: "Kalite",
  auditor: "Denetçi",
  social: "Sosyal medya",
  sponsor: "Sponsorluk",
  store: "Mağaza",
  tech: "Yeni teknoloji",
  video: "Video ekibi",
};

const SIDE_SHORT_LABELS: Record<string, string> = {
  reporter: "Raporcu",
  design: "Tasarım",
  build: "Build",
  github: "GitHub",
  growth: "Büyüme",
  feedback: "Geri bildirim",
  news: "Haberler",
  senarist: "Senarist",
  "video-denetci": "Film denetçisi",
  "video-goz": "Film gözü",
  "senarist-agy": "AGY Senarist",
  "video-agy": "AGY Animatör",
  "video-denetci-agy": "AGY Denetçi",
};

export type CardEntry = {
  id: string;
  slot: AgentSlot;
  el: HTMLDivElement;
  obj: CSS2DObject;
};

/**
 * Determines visual status for dots/lamps/badges:
 * - Main role "done" older than 24 h displays as grey "idle" (never green).
 * - Side role "done" older than 10 min displays as grey "idle" ("yönetici iş verince").
 */
export function displayStateOf(slot: AgentSlot, agent: OfficeAgent, nowMs = Date.now()): OfficeState {
  if (agent.state === "planned") return "planned";
  if (agent.state === "blocked" && waitsForOwner(agent)) return "idle";
  if (agent.state === "working" || agent.state === "blocked" || agent.state === "failed") return agent.state;
  if (agent.state === "done") {
    const t = agent.lastRun ? Date.parse(agent.lastRun) : NaN;
    const windowMs = slot.tier === "side" ? SIDE_RECENT_DONE_MS : MAIN_RECENT_DONE_MS;
    if (Number.isNaN(t) || nowMs - t > windowMs) return "idle";
  }
  return agent.state;
}

export function createCard(
  slot: AgentSlot,
  agent: OfficeAgent,
  onClick: (id: string) => void,
  onHover: (id: string | null) => void,
): CardEntry {
  const el = document.createElement("div");
  el.className = "office-card";
  el.setAttribute("role", "button");
  el.tabIndex = 0;
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick(slot.id);
  });
  el.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      onClick(slot.id);
    }
  });
  el.addEventListener("pointerenter", () => onHover(slot.id));
  el.addEventListener("pointerleave", () => onHover(null));

  const obj = new CSS2DObject(el);
  if (slot.kind === "atrium") {
    // Centered cleanly above the status monolith so it NEVER covers the bridge server rack or info shelf
    obj.position.set(slot.rect.x + slot.rect.w / 2, slot.elevation + WALL_HEIGHT + 0.34, slot.rect.z + 0.58);
  } else if (slot.kind === "main-room") {
    // Anchored above the room's back-left wall corner so the room floor stays completely clear
    obj.position.set(slot.rect.x + 0.45, slot.elevation + WALL_HEIGHT + 0.42, slot.rect.z + 0.42);
  } else if (slot.kind === "furniture") {
    obj.position.set(slot.center.x, slot.elevation + 1.85, slot.center.z);
  } else {
    // Anchored above the side desk's back edge so desks stay fully visible
    obj.position.set(slot.desk.x, slot.elevation + 1.04, slot.desk.z - 0.34);
  }

  const entry: CardEntry = { id: slot.id, slot, el, obj };
  updateCardContent(entry, agent, false, false);
  return entry;
}

export function updateCardContent(
  entry: CardEntry,
  agent: OfficeAgent,
  selected: boolean,
  hovered: boolean,
): void {
  const { slot, el } = entry;

  // Non-agent furniture tag (`bridge`, `info`) — visible only on hover/select
  if (slot.kind === "furniture") {
    const tag = slot.furnitureKind === "server-rack" ? "Köprü · sunucu" : "Bilgi · kitaplık";
    el.className = `office-card v4-furn${selected ? " sel" : ""}${hovered ? " hov" : ""}`;
    el.title = `${agent.number} · ${agent.label} (${tag})`;
    el.setAttribute("aria-label", `${agent.label}, ${tag}`);
    el.innerHTML = `<b>${escHtml(tag)}</b>`;
    return;
  }

  const isSide = slot.tier === "side";
  const st = displayStateOf(slot, agent);
  const isUrgent = st === "working" || st === "blocked" || st === "failed";
  const expanded = hovered || selected;

  const dotCls =
    st === "working"
      ? "dot st-dot-working"
      : st === "done"
        ? "dot st-dot-done"
        : st === "blocked"
          ? "dot st-dot-blocked"
          : st === "failed"
            ? "dot st-dot-failed"
            : st === "planned"
              ? "dot st-dot-planned"
              : "dot st-dot-idle";

  const mark = `<i class="${dotCls}"></i>`;

  const statusLine =
    st === "planned"
      ? "yakında"
      : isSide && st === "idle"
        ? "yönetici iş verince"
        : agent.line;

  const extraDetail =
    expanded && (agent.did || agent.next || agent.blockedOn)
      ? `<small class="v4-card-extra">${escHtml(
          clip(
            agent.blockedOn
              ? `Takıldı: ${agent.blockedOn}`
              : agent.did
                ? `Son: ${agent.did}${agent.next ? ` · Sıradaki: ${agent.next}` : ""}`
                : agent.next || "",
            110,
          ),
        )}</small>`
      : "";

  const compactSide = isSide && !isUrgent && !expanded;
  const displayName = isSide
    ? compactSide
      ? SIDE_SHORT_LABELS[slot.id] ?? agent.label.split(/\s+/)[0]
      : agent.label
    : MAIN_CARD_LABELS[slot.id] ?? agent.label;

  el.className = [
    "office-card",
    isSide ? "v4-side" : "v4-main",
    `st-${st}`,
    `pv-${agent.provider}`,
    compactSide ? "v4-compact" : "",
    expanded ? "hov" : "",
    selected ? "sel" : "",
  ]
    .filter(Boolean)
    .join(" ");

  el.title = `${agent.number} · ${agent.label} — ${statusLine}`;
  el.setAttribute("aria-label", `${displayName}, ${statusLine}`);

  if (compactSide) {
    el.innerHTML = `<b>${mark}<span class="v4-lbl">${escHtml(displayName)}</span></b>`;
  } else {
    el.innerHTML = `<b>${escHtml(displayName)}</b><span class="v4-status">${mark}<span class="v4-line-txt">${escHtml(clip(statusLine, isSide ? 30 : 34))}</span></span>${extraDetail}`;
  }
}

export function updateCardVisibility(
  entry: CardEntry,
  agent: OfficeAgent,
  opts: {
    filter: OfficeFilter;
    showAllLabels: boolean;
    zoom: number;
    selected: string | null;
    hovered: string | null;
  },
): void {
  const { slot, obj } = entry;
  const st = displayStateOf(slot, agent);
  const isSel = entry.id === opts.selected;
  const isHov = entry.id === opts.hovered;
  const isUrgent = st === "working" || st === "blocked" || st === "failed";

  // 1. Non-agent furniture (`bridge`, `info`): ONLY on hover or selection
  if (slot.kind === "furniture") {
    obj.visible = isHov || isSel;
    return;
  }

  // 2. Side hall labels:
  //    - In "Hepsi" & "Ana ekip": ONLY for working / blocked / failed (or hovered/selected)
  //    - In "Yan ekip": ALL side pills visible
  if (slot.tier === "side") {
    if (opts.filter === "side") {
      obj.visible = opts.showAllLabels || isUrgent || isHov || isSel;
    } else {
      obj.visible = isUrgent || isHov || isSel;
    }
    return;
  }

  // 3. Main team cards:
  //    - Hidden in "Yan ekip" filter unless hovered/selected
  if (opts.filter === "side") {
    obj.visible = isHov || isSel;
    return;
  }

  const important = isUrgent || st === "done" || !!agent.lead;
  obj.visible = opts.showAllLabels || opts.zoom > 1.35 || important || isSel || isHov;
}

type PlacedRect = { left: number; right: number; top: number; bottom: number };

function overlaps(a: PlacedRect, b: PlacedRect, pad = 4): boolean {
  return a.left < b.right + pad && a.right + pad > b.left && a.top < b.bottom + pad && a.bottom + pad > b.top;
}

/**
 * Simple screen-space collision avoidance for visible cards:
 * - Nudges colliding cards vertically via marginTop (never conflicts with CSS2DRenderer transform)
 * - At overview zoom ("all"), if a main card still overlaps after nudging, collapses to name-only
 */
export function resolveCardCollisions(
  cards: Map<string, CardEntry>,
  agents: Map<string, OfficeAgent>,
  camera: THREE.Camera,
  hostW: number,
  hostH: number,
  opts: { filter: OfficeFilter; selected: string | null; hovered: string | null },
): void {
  if (hostW <= 0 || hostH <= 0) return;

  type Item = {
    entry: CardEntry;
    sx: number;
    sy: number;
    w: number;
    h: number;
    priority: number;
    pinned: boolean;
  };

  const items: Item[] = [];
  const proj = new THREE.Vector3();

  for (const [id, entry] of cards) {
    entry.el.style.marginTop = "0px";
    entry.el.classList.remove("v4-name-only");
    if (!entry.obj.visible) continue;

    entry.obj.getWorldPosition(proj);
    proj.project(camera);
    const sx = (proj.x * 0.5 + 0.5) * hostW;
    const sy = (-proj.y * 0.5 + 0.5) * hostH;

    const rect = entry.el.getBoundingClientRect();
    const w = rect.width || entry.el.offsetWidth || (entry.slot.tier === "side" ? 74 : 122);
    const h = rect.height || entry.el.offsetHeight || (entry.slot.tier === "side" ? 20 : 32);
    const agent = agents.get(id);
    const st = agent ? displayStateOf(entry.slot, agent) : "idle";
    const pinned = id === opts.hovered || id === opts.selected || st === "working" || st === "blocked" || st === "failed";
    const priority = id === opts.hovered ? 0 : id === opts.selected ? 1 : st === "working" ? 2 : pinned ? 3 : 4;
    items.push({ entry, sx, sy, w, h, priority, pinned });
  }

  // Higher priority first, then top-to-bottom on screen
  items.sort((a, b) => a.priority - b.priority || a.sy - b.sy);

  const placed: PlacedRect[] = [];
  const rectAt = (it: Item, dy: number, hOverride?: number): PlacedRect => {
    const h = hOverride ?? it.h;
    return {
      left: it.sx - it.w / 2,
      right: it.sx + it.w / 2,
      top: it.sy - h / 2 + dy,
      bottom: it.sy + h / 2 + dy,
    };
  };

  const candidates = [0, -16, 16, -28, 28, -40, 40];

  for (const it of items) {
    if (it.pinned) {
      placed.push(rectAt(it, 0));
      continue;
    }

    let bestDy: number | null = null;
    for (const dy of candidates) {
      const r = rectAt(it, dy);
      if (!placed.some((p) => overlaps(r, p))) {
        bestDy = dy;
        break;
      }
    }

    if (bestDy !== null) {
      if (bestDy !== 0) it.entry.el.style.marginTop = `${bestDy}px`;
      placed.push(rectAt(it, bestDy));
      continue;
    }

    // Still overlapping at overview zoom -> collapse non-pinned main card to name-only
    if (opts.filter === "all" && it.entry.slot.tier === "main") {
      it.entry.el.classList.add("v4-name-only");
      const compactH = Math.min(it.h, 21);
      let compactDy = 0;
      for (const dy of [0, -12, 12, -22, 22]) {
        const r = rectAt(it, dy, compactH);
        if (!placed.some((p) => overlaps(r, p))) {
          compactDy = dy;
          break;
        }
      }
      if (compactDy !== 0) it.entry.el.style.marginTop = `${compactDy}px`;
      placed.push(rectAt(it, compactDy, compactH));
    } else {
      // Nudge slightly up as best effort
      it.entry.el.style.marginTop = "-16px";
      placed.push(rectAt(it, -16));
    }
  }
}
