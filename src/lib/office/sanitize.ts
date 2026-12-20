/**
 * Pure sanitization, escaping, and room-identity contract helpers for Office v4.
 * Zero Three.js or DOM imports so it is directly unit-tested in Node (npm run test:office).
 */
import type { RoomPropKind } from "./layout";
import type { OfficeAgent, OfficeState } from "./types";

const VALID_STATES = new Set<OfficeState>(["idle", "working", "done", "failed", "blocked", "planned"]);

/** Escapes all HTML-significant characters including single quotes. */
export function escHtml(raw: unknown): string {
  return String(raw ?? "").replace(/[&<>"']/g, (c) => {
    switch (c) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return c;
    }
  });
}

/** Clips potentially very long untrusted strings safely for cards and canvas drawing. */
export function clipSafe(raw: unknown, maxLen: number): string {
  const s = String(raw ?? "").replace(/[\r\n\t]+/g, " ").trim();
  if (!s) return "";
  return s.length > maxLen ? `${s.slice(0, Math.max(1, maxLen - 1))}…` : s;
}

/** Normalizes an untrusted state string into a valid OfficeState (defaults safely to "idle"). */
export function safeState(raw: unknown): OfficeState {
  return typeof raw === "string" && VALID_STATES.has(raw as OfficeState) ? (raw as OfficeState) : "idle";
}

/**
 * Sanitizes an arbitrary or partially malformed OfficeAgent record so broken/missing durum.json,
 * unknown state, missing fields, or 500+ char text never crash rendering or cards.
 */
export function sanitizeAgent(raw: Partial<OfficeAgent> | null | undefined): OfficeAgent {
  const id = clipSafe(raw?.id || "unknown", 48) || "unknown";
  const label = clipSafe(raw?.label || id, 48) || id;
  const number = clipSafe(raw?.number || "—", 16) || "—";
  const team = clipSafe(raw?.team || "general", 24) || "general";
  const provider = raw?.provider === "claude" || raw?.provider === "google" ? raw.provider : "none";
  const state = safeState(raw?.state);
  const line = clipSafe(raw?.line || "—", 80) || "—";
  const did = raw?.did ? clipSafe(raw.did, 160) : undefined;
  const next = raw?.next ? clipSafe(raw.next, 160) : undefined;
  const blockedOn = raw?.blockedOn ? clipSafe(raw.blockedOn, 160) : undefined;
  const lastRun = typeof raw?.lastRun === "string" && raw.lastRun.trim() ? raw.lastRun.trim().slice(0, 48) : null;

  return {
    id,
    number,
    label,
    team,
    department: typeof raw?.department === "string" ? raw.department : undefined,
    tier: raw?.tier === "main" || raw?.tier === "side" ? raw.tier : undefined,
    agent: raw?.agent === false ? false : undefined,
    provider,
    state,
    lead: Boolean(raw?.lead),
    line,
    did,
    next,
    blockedOn,
    lastRun,
  };
}

/**
 * Canonical hero prop registry for all 10 main rooms (docs/ofis-v4-oda-ve-sistem.md Section B).
 * Tested by npm run test:office so every main room is guaranteed an unmistakable hero prop.
 */
export const ROOM_HERO_PROPS: Record<RoomPropKind, string> = {
  manager: "island-desk-and-status-monolith",
  auditor: "filing-cabinet-and-magnifying-lamp",
  shoot: "basketball-hoop-and-ball-rack",
  coach: "tactical-whiteboard-easel",
  quality: "test-workbench-and-magnifying-lens",
  social: "studio-ring-light-and-tripod",
  sponsor: "envelope-rack-and-standing-mailbox",
  store: "glass-vitrine-and-badge-wall",
  tech: "brass-telescope-and-research-bookshelf",
  video: "film-camera-with-reels-and-clapperboard",
};
