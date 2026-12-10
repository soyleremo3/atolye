/**
 * Frosted-glass HTML CSS2D cards for Office v4.
 * - Main team: larger frosted-glass card with name + status line (expands on hover with did/next)
 * - Side team: compact pill card (name + status dot; expands on hover; idle reads "yönetici iş verince")
 * - Non-agent furniture (`bridge`, `info`): subtle architectural furniture tag
 */
import { CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { WALL_HEIGHT, type AgentSlot } from "./layout";
import type { OfficeAgent, OfficeFilter } from "./types";

const escHtml = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Short compact label for Side Hall pills so 13 desks stay crisp and non-overlapping. */
const SIDE_SHORT_LABELS: Record<string, string> = {
  reporter: "Raporcu",
  design: "Tasarım",
  data: "Veri",
  build: "Build",
  github: "GitHub",
  drive: "Drive",
  colab: "Colab",
  marketing: "Pazarlama",
  budget: "Bütçe",
  ads: "Reklam",
  audience: "Kitle",
  feedback: "Geri bildirim",
  news: "Haberler",
};

export type CardEntry = {
  id: string;
  slot: AgentSlot;
  el: HTMLDivElement;
  obj: CSS2DObject;
};

export function createCard(
  slot: AgentSlot,
  agent: OfficeAgent,
  onClick: (id: string) => void,
  onHover: (id: string | null) => void,
): CardEntry {
  const el = document.createElement("div");
  el.className = "office-card";
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick(slot.id);
  });
  el.addEventListener("pointerenter", () => onHover(slot.id));
  el.addEventListener("pointerleave", () => onHover(null));

  const obj = new CSS2DObject(el);
  if (slot.kind === "atrium") {
    obj.position.set(slot.center.x, slot.elevation + WALL_HEIGHT + 0.95, slot.rect.z + 1.0);
  } else if (slot.kind === "main-room") {
    obj.position.set(slot.center.x, slot.elevation + WALL_HEIGHT + 0.72, slot.rect.z + 0.85);
  } else if (slot.kind === "furniture") {
    obj.position.set(slot.center.x, slot.elevation + 1.85, slot.center.z);
  } else {
    // Side hall desk
    obj.position.set(slot.desk.x, slot.elevation + 1.38, slot.desk.z);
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
  const st = agent.state;

  // Non-agent furniture tag (`bridge`, `info`)
  if (slot.kind === "furniture") {
    const tag = slot.furnitureKind === "server-rack" ? "Köprü · sunucu" : "Bilgi · kitaplık";
    el.className = `office-card v4-furn${selected ? " sel" : ""}${hovered ? " hov" : ""}`;
    el.title = `${agent.number} · ${agent.label} (${tag})`;
    el.innerHTML = `<b>${escHtml(tag)}</b>`;
    return;
  }

  const isSide = slot.tier === "side";
  const isUrgent = st === "working" || st === "blocked" || st === "failed";
  const isQuiet = !isUrgent && st !== "done";
  const mark =
    st === "working"
      ? '<i class="dot live"></i>'
      : st === "done"
        ? isSide
          ? '<i class="dot ready"></i>'
          : '<i class="ok">✓</i>'
        : st === "blocked"
          ? '<i class="warn">!</i>'
          : st === "failed"
            ? '<i class="bad">✗</i>'
            : st === "planned"
              ? '<i class="dot planned"></i>'
              : '<i class="dot ready"></i>';

  const statusLine =
    st === "planned"
      ? "yakında"
      : isSide && !isUrgent
        ? "yönetici iş verince"
        : agent.line;

  const extraDetail =
    hovered && (agent.did || agent.next || agent.blockedOn)
      ? `<small class="v4-card-extra">${escHtml(
          clip(
            agent.blockedOn
              ? `Takıldı: ${agent.blockedOn}`
              : agent.did
                ? `Son: ${agent.did}${agent.next ? ` · Sıradaki: ${agent.next}` : ""}`
                : agent.next || "",
            96,
          ),
        )}</small>`
      : "";

  // Side cards stay compact (dot + short name) unless actively working/blocked/failed or hovered/selected
  const compactSide = isSide && !isUrgent && !hovered && !selected;
  const displayName = compactSide ? (SIDE_SHORT_LABELS[slot.id] ?? agent.label.split(/\s+/)[0]) : agent.label;

  el.className = [
    "office-card",
    isSide ? "v4-side" : "v4-main",
    `st-${st}`,
    `pv-${agent.provider}`,
    compactSide ? "v4-compact" : "",
    isQuiet && !isSide ? "quiet" : "",
    selected ? "sel" : "",
    hovered ? "hov" : "",
  ]
    .filter(Boolean)
    .join(" ");

  el.title = `${agent.number} · ${agent.label} — ${statusLine}`;

  if (compactSide) {
    el.innerHTML = `<b>${mark}<span class="v4-lbl">${escHtml(displayName)}</span></b>`;
  } else {
    el.innerHTML = `<b>${escHtml(displayName)}</b><span>${mark}<span class="v4-line-txt">${escHtml(clip(statusLine, isSide ? 34 : 42))}</span></span>${extraDetail}`;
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
  const st = agent.state;
  const isSel = entry.id === opts.selected;
  const isHov = entry.id === opts.hovered;

  if (opts.filter === "main" && slot.tier === "side" && slot.kind !== "furniture") {
    obj.visible = false;
    return;
  }
  if (opts.filter === "side" && slot.tier === "main") {
    obj.visible = false;
    return;
  }
  if (slot.kind === "furniture") {
    obj.visible = opts.filter !== "side" && (opts.showAllLabels || opts.zoom > 1.35 || isSel || isHov);
    return;
  }

  const important = st === "working" || st === "blocked" || st === "failed" || st === "done" || !!agent.lead;
  obj.visible = opts.showAllLabels || opts.zoom > 1.45 || important || isSel || isHov;
}
