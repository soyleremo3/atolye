import type { DeptId, TierId } from "../departments";

export type OfficeState = "idle" | "working" | "done" | "failed" | "blocked" | "planned";
export type OfficeTheme = "light" | "dark";
export type OfficeTier = TierId;
export type OfficeFilter = "all" | "main" | "side";

export type OfficeAgent = {
  id: string;
  number: string;
  label: string;
  team: string;
  /** Department id; derived from team if missing. */
  department?: DeptId | string;
  /** Main team (own room) or side team (shared side hall / atrium furniture). */
  tier?: OfficeTier;
  /** False for non-agent furniture roles (bridge, info). */
  agent?: boolean;
  provider: "claude" | "google" | "none";
  state: OfficeState;
  lead?: boolean;
  /** Primary card status line (e.g. "uyuyor · son iş 3 sa önce" or "çalışıyor: ..."). */
  line: string;
  /** Optional rich fields for hover card expansion (all from real snapshot). */
  did?: string;
  next?: string;
  blockedOn?: string;
  lastRun?: string | null;
};

export type OfficeHit = { kind: "agent"; id: string } | { kind: "approvals" };

export type OfficeOptions = {
  onSelect: (hit: OfficeHit | null) => void;
  theme?: OfficeTheme;
};
