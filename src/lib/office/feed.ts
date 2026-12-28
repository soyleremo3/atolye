/**
 * Pure live activity feed, noise filtering, repeat merging, and Europe/Istanbul greeting/count helpers
 * for Agent Office v4 (docs/ofis-v4-plan.md Section 4).
 *
 * Zero Three.js or DOM imports so every rule is unit-tested directly in Node (npm run test:office).
 * Binding rules:
 * - No invented data, no machine translation: Turkish template headline from event kind + original clipped text.
 * - Hides chore(sync), truth-sync, and pure status/state-file noise commits.
 * - Merges repeats of the same role and kind within 30 min into one line with count ("Shoot · 3 adım").
 * - Main team events first when equal in time; capped at 20 lines.
 */
import type { AgentItem, AgentRole, AgentRunEvent } from "../../api";
import { deptOf, tierOf, type DeptId, type TierId } from "../departments";
import { waitsForOwner } from "../ownerWait";
import { clipSafe } from "./sanitize";
import type { OfficeAgent } from "./types";

export type FeedEventKind =
  | "start"
  | "step"
  | "done"
  | "manager_done"
  | "waiting_owner"
  | "blocked"
  | "failed"
  | "approval_pending"
  | "approval_decided"
  | "approval_rejected"
  | "commit";

export type FeedTone = "ok" | "bad" | "warn" | "live" | "neutral";

export type FeedItem = {
  id: string;
  roleId: string;
  roleName: string;
  tier: TierId;
  department: DeptId;
  dotColor: string;
  kind: FeedEventKind;
  headline: string;
  detail: string;
  at: number;
  count: number;
  tone: FeedTone;
};

export type FeedRunEventInput = Pick<AgentRunEvent, "kind" | "text" | "at"> & {
  role: string;
};

export type FeedCommitInput = {
  hash: string;
  date: string;
  subject: string;
};

export type FeedBuildInput = {
  roles: readonly AgentRole[];
  runEvents?: readonly FeedRunEventInput[];
  approvals?: {
    pending?: readonly AgentItem[];
    decided?: readonly AgentItem[];
  };
  commits?: readonly FeedCommitInput[];
  maxItems?: number;
};

export type TodayCounts = {
  mainDone: number;
  sideDone: number;
  working: number;
  pending: number;
};

export type OfficeCounters = TodayCounts & {
  idle: number;
  done: number;
  blocked: number;
  failed: number;
  planned: number;
  sideWorking: number;
  byDept: Record<DeptId, { total: number; working: number }>;
};

export const MERGE_WINDOW_MS = 30 * 60_000;

/** Harmonized dot colors per role / department (matching 3D room & dept palette). */
export const ROLE_DOT_HEX: Record<string, string> = {
  manager: "#e06c43",
  auditor: "#c96272",
  shoot: "#3e69b8",
  coach: "#488ab8",
  quality: "#2d9292",
  social: "#d49a2a",
  sponsor: "#d97a38",
  store: "#2f9e73",
  tech: "#7e5eb8",
  video: "#6f9140",
};

const DEPT_DOT_HEX: Record<DeptId, string> = {
  yonetim: "#d46a4c",
  muhendislik: "#4a7cc7",
  buyume: "#d49530",
  istihbarat: "#8366b8",
};

export function roleDotColor(roleId: string, department: DeptId): string {
  return ROLE_DOT_HEX[roleId] ?? DEPT_DOT_HEX[department] ?? "#8c7f72";
}

const SHORT_FEED_NAMES: Record<string, string> = {
  manager: "Yönetici",
  shoot: "Shoot",
  coach: "Coach",
  quality: "Kalite",
  auditor: "Denetçi",
  social: "Sosyal medya",
  sponsor: "Sponsorluk",
  store: "Mağaza",
  tech: "Yeni teknoloji",
  reporter: "Raporcu",
  design: "Tasarım",
  build: "Build",
  github: "GitHub",
  growth: "Büyüme",
  feedback: "Geri bildirim",
  news: "Haberler",
  video: "Video ekibi",
  senarist: "Senarist",
  "video-denetci": "Film denetçisi",
  "video-goz": "Film gözü",
  "senarist-agy": "AGY Senarist",
  "video-agy": "AGY Animatör",
  "video-denetci-agy": "AGY Denetçi",
};

function shortRoleLabel(role: Pick<AgentRole, "id" | "ad" | "name">): string {
  if (SHORT_FEED_NAMES[role.id]) return SHORT_FEED_NAMES[role.id];
  const raw = role.ad ?? role.name ?? role.id;
  return raw.replace(/\s*\(.*\)\s*$/, "").split(/\s+/).slice(0, 3).join(" ");
}

/** Formats YYYY-MM-DD in Europe/Istanbul timezone. */
export function istanbulDayKey(ms: number): string {
  if (!Number.isFinite(ms)) return "";
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Istanbul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

/** Formats HH:MM clock in Europe/Istanbul timezone. */
export function istanbulClock(ms = Date.now()): string {
  try {
    return new Intl.DateTimeFormat("tr-TR", {
      timeZone: "Europe/Istanbul",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(ms));
  } catch {
    const d = new Date(ms);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
}

/** Returns Turkish time-of-day greeting in Europe/Istanbul without hard-coded names. */
export function istanbulGreeting(ms = Date.now()): "Günaydın" | "İyi günler" | "İyi akşamlar" {
  let hour = new Date(ms).getHours();
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Istanbul",
      hour: "2-digit",
      hour12: false,
    }).formatToParts(new Date(ms));
    const h = Number(parts.find((p) => p.type === "hour")?.value);
    if (Number.isFinite(h)) hour = h % 24;
  } catch {
    /* fallback to local hour */
  }
  if (hour >= 5 && hour < 12) return "Günaydın";
  if (hour >= 12 && hour < 18) return "İyi günler";
  return "İyi akşamlar";
}

const NON_AGENT_FURNITURE = new Set(["bridge", "info"]);

/**
 * Computes today's real completion counts (Europe/Istanbul) for main & side teams.
 * Never invents counts: only counts real agent roles (excludes non-agent furniture bridge/info)
 * with state === "done" today (or board/done items today).
 */
export function computeTodayCounts(
  roles: readonly AgentRole[],
  pendingCount: number,
  runningRoleId: string | null = null,
  boardDone: readonly AgentItem[] = [],
  nowMs = Date.now(),
): TodayCounts {
  const today = istanbulDayKey(nowMs);
  const roleTier = new Map<string, TierId>();
  let mainDone = 0;
  let sideDone = 0;
  let working = 0;

  const countedMainRoles = new Set<string>();
  const countedSideRoles = new Set<string>();

  for (const r of roles) {
    const t = tierOf(r);
    roleTier.set(r.id, t);
    if (NON_AGENT_FURNITURE.has(r.id)) continue;
    const live = r.live;
    const isWorking = r.status !== "planned" && (runningRoleId === r.id || live?.state === "working");
    if (isWorking) working++;

    if (live?.state === "done" && live.lastRun) {
      const ts = Date.parse(live.lastRun);
      if (Number.isFinite(ts) && istanbulDayKey(ts) === today) {
        if (t === "main") countedMainRoles.add(r.id);
        else countedSideRoles.add(r.id);
      }
    }
  }

  let boardMain = 0;
  let boardSide = 0;
  for (const item of boardDone) {
    const rawDate = item.fm?.done ?? item.fm?.completed ?? item.fm?.updated ?? item.fm?.date ?? "";
    const ts = rawDate ? Date.parse(rawDate) : NaN;
    const nameDateMatch = item.name.match(/(\d{4}-\d{2}-\d{2})/);
    const day = Number.isFinite(ts) ? istanbulDayKey(ts) : nameDateMatch ? nameDateMatch[1] : "";
    if (day !== today) continue;
    const who = (item.fm?.for ?? item.fm?.owner ?? item.fm?.role ?? item.fm?.from ?? "").trim().toLowerCase();
    const tier = roleTier.get(who) ?? (who ? tierOf({ id: who }) : "main");
    if (tier === "main") boardMain++;
    else boardSide++;
  }

  mainDone = Math.max(countedMainRoles.size, boardMain);
  sideDone = Math.max(countedSideRoles.size, boardSide);

  return {
    mainDone,
    sideDone,
    working,
    pending: Number.isFinite(pendingCount) ? Math.max(0, Math.floor(pendingCount)) : 0,
  };
}

/**
 * Single source of truth for EVERY office counter (top badge, greeting card, department dock badges,
 * side-team badge, and 3D office). All counters derive directly from the exact rendered OfficeAgent[].
 */
export function deriveOfficeCounters(
  agents: readonly OfficeAgent[],
  pendingCount: number,
  boardDone: readonly AgentItem[] = [],
  nowMs = Date.now(),
): OfficeCounters {
  const today = istanbulDayKey(nowMs);
  const byDept: Record<DeptId, { total: number; working: number }> = {
    yonetim: { total: 0, working: 0 },
    muhendislik: { total: 0, working: 0 },
    buyume: { total: 0, working: 0 },
    istihbarat: { total: 0, working: 0 },
  };
  const roleTier = new Map<string, TierId>();
  const countedMainDone = new Set<string>();
  const countedSideDone = new Set<string>();

  let working = 0;
  let idle = 0;
  let done = 0;
  let blocked = 0;
  let failed = 0;
  let planned = 0;
  let sideWorking = 0;

  for (const a of agents) {
    const tier = tierOf({ id: a.id, tier: a.tier });
    const dept = deptOf({ department: a.department as DeptId | undefined, team: a.team });
    roleTier.set(a.id, tier);
    byDept[dept].total++;

    if (a.state === "working") {
      working++;
      byDept[dept].working++;
      if (tier === "side") sideWorking++;
    } else if (a.state === "idle") {
      idle++;
    } else if (a.state === "done") {
      done++;
    } else if (a.state === "blocked") {
      if (waitsForOwner(a)) idle++;
      else blocked++;
    } else if (a.state === "failed") {
      failed++;
    } else if (a.state === "planned") {
      planned++;
    }

    if (!NON_AGENT_FURNITURE.has(a.id) && a.state === "done" && a.lastRun) {
      const ts = Date.parse(a.lastRun);
      if (Number.isFinite(ts) && istanbulDayKey(ts) === today) {
        if (tier === "main") countedMainDone.add(a.id);
        else countedSideDone.add(a.id);
      }
    }
  }

  let boardMain = 0;
  let boardSide = 0;
  for (const item of boardDone) {
    const rawDate = item.fm?.done ?? item.fm?.completed ?? item.fm?.updated ?? item.fm?.date ?? "";
    const ts = rawDate ? Date.parse(rawDate) : NaN;
    const nameDateMatch = item.name.match(/(\d{4}-\d{2}-\d{2})/);
    const day = Number.isFinite(ts) ? istanbulDayKey(ts) : nameDateMatch ? nameDateMatch[1] : "";
    if (day !== today) continue;
    const who = (item.fm?.for ?? item.fm?.owner ?? item.fm?.role ?? item.fm?.from ?? "").trim().toLowerCase();
    const tier = roleTier.get(who) ?? (who ? tierOf({ id: who }) : "main");
    if (tier === "main") boardMain++;
    else boardSide++;
  }

  return {
    mainDone: Math.max(countedMainDone.size, boardMain),
    sideDone: Math.max(countedSideDone.size, boardSide),
    working,
    pending: Number.isFinite(pendingCount) ? Math.max(0, Math.floor(pendingCount)) : 0,
    idle,
    done,
    blocked,
    failed,
    planned,
    sideWorking,
    byDept,
  };
}

const NOISE_COMMIT_PATTERNS: readonly RegExp[] = [
  /^\s*chore\(\s*(?:sync|truth-sync|status|state|durum)\s*\)/i,
  /\btruth[-_\s]?sync\b/i,
  /\brefresh\s+live\s+truth\b/i,
  /\bauto[-_\s]?sync\b/i,
  /\b(?:update|sync|refresh)\s+(?:durum|state|status|canli|usage)(?:\.json)?\b/i,
  /\bdurum\.json\s+güncelle/i,
  /^\s*sync:\s*/i,
  /^\s*status:\s*sync\b/i,
];

/** Returns true for noisy sync / truth-sync / pure status-file commits that should be hidden. */
export function isNoiseCommit(subject: string): boolean {
  const s = String(subject ?? "").trim();
  if (!s) return true;
  return NOISE_COMMIT_PATTERNS.some((re) => re.test(s));
}

/** Extracts an honest task count if already written in a manager run summary (e.g. "4 iş" or "5 tasks"). */
function extractManagerJobCount(rawText?: string): number | null {
  if (!rawText) return null;
  const m = rawText.match(/(?:^|[\s(])(\d{1,2})\s*(?:iş|is|görev|gorev|tasks?|jobs?)(?=$|[\s.,;:!?)])/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Short Turkish TEMPLATE headline built strictly from event kind & repeat count (no translation). */
export function templateHeadline(kind: FeedEventKind, count = 1, rawText?: string): string {
  const n = Math.max(1, Math.floor(count));
  switch (kind) {
    case "start":
      return n > 1 ? `${n} kez işe başladı` : "işe başladı";
    case "step":
      return n > 1 ? `${n} adım` : "adım attı";
    case "done":
      return n > 1 ? `${n} iş bitirdi` : "işi bitirdi";
    case "manager_done": {
      const jobs = extractManagerJobCount(rawText);
      const base = jobs ? `yönetici koşusu bitti · ${jobs} iş` : "yönetici koşusu bitti";
      return n > 1 ? `${base} (${n}x)` : base;
    }
    case "waiting_owner":
      return n > 1 ? `${n} konuda kararını bekliyor` : "kararını bekliyor";
    case "blocked":
      return n > 1 ? `${n} kez takıldı` : "takıldı";
    case "failed":
      return n > 1 ? `${n} hata aldı` : "hata aldı";
    case "approval_pending":
      return n > 1 ? `${n} onay istiyor` : "onay istiyor";
    case "approval_decided":
      return n > 1 ? `sahip onayladı (${n})` : "sahip onayladı";
    case "approval_rejected":
      return n > 1 ? `sahip reddetti (${n})` : "sahip reddetti";
    case "commit":
      return n > 1 ? `${n} güncelleme` : "güncelleme kaydetti";
  }
}

function toneForKind(kind: FeedEventKind): FeedTone {
  if (kind === "done" || kind === "manager_done" || kind === "approval_decided") return "ok";
  if (kind === "failed" || kind === "approval_rejected") return "bad";
  if (kind === "blocked" || kind === "approval_pending") return "warn";
  if (kind === "start" || kind === "step") return "live";
  return "neutral";
}

function detectRoleInText(text: string, knownIds: readonly string[]): string {
  const scopeMatch = text.match(/^[a-z]+\(\s*([a-z0-9_-]+)\s*\):/i);
  if (scopeMatch) {
    const scope = scopeMatch[1].toLowerCase();
    if (knownIds.includes(scope)) return scope;
  }
  const lower = text.toLowerCase();
  for (const id of knownIds) {
    if (id.length < 3) continue;
    const re = new RegExp(`(?:^|[^a-z0-9])${id}(?:$|[^a-z0-9])`, "i");
    if (re.test(lower)) return id;
  }
  return "manager";
}

function extractApprovalTitle(item: AgentItem): string {
  const h1 = item.body?.match(/^#\s+(.+)$/m)?.[1]?.trim();
  if (h1) return h1;
  return item.name.replace(/\.md$/i, "");
}

function clipDetail(s: string | null | undefined, max = 96): string {
  const clean = String(s ?? "").replace(/\s+/g, " ").trim();
  return clean ? clipSafe(clean, max) : "";
}

function parseTimestamp(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

type RawFeedEntry = {
  id: string;
  roleId: string;
  kind: FeedEventKind;
  detail: string;
  at: number;
  rawText?: string;
};

/**
 * Builds the clean, deduplicated, noise-filtered Turkish office activity feed.
 */
export function buildOfficeFeed(input: FeedBuildInput): FeedItem[] {
  const roles = Array.isArray(input.roles) ? input.roles : [];
  const roleMap = new Map<string, AgentRole>(roles.map((r) => [r.id, r]));
  const knownIds = roles.map((r) => r.id);
  const maxItems = Math.max(1, Math.min(50, input.maxItems ?? 20));

  const raw: RawFeedEntry[] = [];

  // 1. Live run events ("Hemen çalıştır")
  for (let i = 0; i < (input.runEvents?.length ?? 0); i++) {
    const e = input.runEvents![i];
    if (!e || (e.kind !== "start" && e.kind !== "tool" && e.kind !== "end")) continue;
    const roleId = roleMap.has(e.role) ? e.role : detectRoleInText(e.text ?? "", knownIds);
    const kind: FeedEventKind =
      e.kind === "start"
        ? "start"
        : e.kind === "tool"
          ? "step"
          : e.text === "bitti" || /bitti|done/i.test(e.text)
            ? roleId === "manager"
              ? "manager_done"
              : "done"
            : "failed";
    raw.push({
      id: `run-${i}-${e.at}`,
      roleId,
      kind,
      detail: clipDetail(e.text === "bitti" ? "" : e.text, 96),
      rawText: e.text,
      at: Number.isFinite(e.at) ? e.at : 0,
    });
  }

  // 2. durum.json live state records (working / done / blocked / failed; skip non-agent furniture)
  for (const r of roles) {
    const live = r.live;
    if (!live || r.status === "planned" || NON_AGENT_FURNITURE.has(r.id)) continue;
    const ts = parseTimestamp(live.lastRun);
    if (!ts && live.state === "idle") continue;
    if (live.state === "idle") continue;

    let kind: FeedEventKind;
    let detailSrc = "";
    if (live.state === "working") {
      kind = "start";
      detailSrc = live.did || live.next || "";
    } else if (live.state === "blocked") {
      kind = waitsForOwner(live) ? "waiting_owner" : "blocked";
      detailSrc = live.blockedOn || live.did || "";
    } else if (live.state === "failed") {
      kind = "failed";
      detailSrc = live.did || live.blockedOn || "";
    } else {
      kind = r.id === "manager" ? "manager_done" : "done";
      detailSrc = live.did || live.next || "";
    }

    raw.push({
      id: `durum-${r.id}-${ts}`,
      roleId: r.id,
      kind,
      detail: clipDetail(detailSrc, 96),
      rawText: detailSrc,
      at: ts,
    });
  }

  // 3. Approvals (pending & decided)
  for (const a of input.approvals?.pending ?? []) {
    const from = (a.fm?.from ?? "").trim().toLowerCase();
    const roleId = roleMap.has(from) ? from : detectRoleInText(`${a.name} ${a.body}`, knownIds);
    const ts = parseTimestamp(a.fm?.created ?? a.fm?.date);
    raw.push({
      id: `ap-p-${a.name}`,
      roleId,
      kind: "approval_pending",
      detail: clipDetail(extractApprovalTitle(a), 96),
      at: ts,
    });
  }
  for (const a of input.approvals?.decided ?? []) {
    const from = (a.fm?.from ?? "").trim().toLowerCase();
    const roleId = roleMap.has(from) ? from : detectRoleInText(`${a.name} ${a.body}`, knownIds);
    const ts = parseTimestamp(a.fm?.decided ?? a.fm?.updated ?? a.fm?.created);
    const rejected = (a.fm?.decision ?? "").toLowerCase() === "rejected";
    raw.push({
      id: `ap-d-${a.name}`,
      roleId,
      kind: rejected ? "approval_rejected" : "approval_decided",
      detail: clipDetail(extractApprovalTitle(a), 96),
      at: ts,
    });
  }

  // 4. Agent-repo commits (filtered for sync/truth-sync/status noise)
  for (const c of input.commits ?? []) {
    if (!c || isNoiseCommit(c.subject)) continue;
    const ts = parseTimestamp(c.date);
    const roleId = detectRoleInText(c.subject, knownIds);
    let kind: FeedEventKind = "commit";
    if (/^\s*chore\(\s*approvals?\s*\):/i.test(c.subject)) {
      kind = /\breject/i.test(c.subject) ? "approval_rejected" : "approval_decided";
    } else if (/\b(?:finish|complete|done)\b/i.test(c.subject)) {
      kind = roleId === "manager" ? "manager_done" : "done";
    }
    // Strip conventional prefix from secondary detail line for cleaner reading without translating
    const cleanDetail = c.subject.replace(/^[a-z]+(?:\([^)]*\))?:\s*/i, "").trim();
    raw.push({
      id: `git-${c.hash}`,
      roleId,
      kind,
      detail: clipDetail(cleanDetail || c.subject, 96),
      rawText: c.subject,
      at: ts,
    });
  }

  // Sort newest first; main team before side team when equal in time
  const resolveTier = (roleId: string): TierId => {
    const r = roleMap.get(roleId);
    return r ? tierOf(r) : tierOf({ id: roleId });
  };
  raw.sort((a, b) => {
    if (b.at !== a.at) return b.at - a.at;
    const ta = resolveTier(a.roleId) === "main" ? 0 : 1;
    const tb = resolveTier(b.roleId) === "main" ? 0 : 1;
    if (ta !== tb) return ta - tb;
    return a.id.localeCompare(b.id);
  });

  // Merge repeats of the same roleId + kind within 30 min window (keeping newest timestamp & detail)
  const merged: (RawFeedEntry & { count: number })[] = [];
  for (const entry of raw) {
    const existing = merged.find(
      (m) => m.roleId === entry.roleId && m.kind === entry.kind && Math.abs(m.at - entry.at) <= MERGE_WINDOW_MS,
    );
    if (existing) {
      existing.count++;
      if (!existing.detail && entry.detail) existing.detail = entry.detail;
      if (!existing.rawText && entry.rawText) existing.rawText = entry.rawText;
    } else {
      merged.push({ ...entry, count: 1 });
    }
  }

  // Final sort guarantee (newest first, main team first when equal in time) & cap
  merged.sort((a, b) => {
    if (b.at !== a.at) return b.at - a.at;
    const ta = resolveTier(a.roleId) === "main" ? 0 : 1;
    const tb = resolveTier(b.roleId) === "main" ? 0 : 1;
    if (ta !== tb) return ta - tb;
    return a.id.localeCompare(b.id);
  });

  return merged.slice(0, maxItems).map((m) => {
    const role = roleMap.get(m.roleId);
    const tier = resolveTier(m.roleId);
    const department: DeptId = role ? deptOf(role) : "yonetim";
    const name = role ? shortRoleLabel(role) : m.roleId;
    return {
      id: m.id,
      roleId: m.roleId,
      roleName: name,
      tier,
      department,
      dotColor: roleDotColor(m.roleId, department),
      kind: m.kind,
      headline: templateHeadline(m.kind, m.count, m.rawText ?? m.detail),
      detail: m.detail,
      at: m.at,
      count: m.count,
      tone: toneForKind(m.kind),
    };
  });
}
