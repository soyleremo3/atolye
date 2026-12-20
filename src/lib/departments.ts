/**
 * Ajan sistemi v2: 4 departman (roster.json "department"). Kartlar, 3B ofis ve Merkez ayni tanimi kullanir.
 * Eski roster'larda department yoksa team alanindan tahmin edilir (lead/developer/sales/general).
 * Model adlari (claude-opus, gemini-4-neon-high, google-deep-research...) kisa ve sade rozetlere cevrilir.
 */
import type { AgentRole } from "../api";

export type DeptId = "yonetim" | "muhendislik" | "buyume" | "istihbarat";
export type TierId = "main" | "side";

/** Fallback set of core team roles when roster.json lacks an explicit tier field. */
export const MAIN_IDS = new Set<string>([
  "manager",
  "auditor",
  "shoot",
  "coach",
  "quality",
  "social",
  "sponsor",
  "store",
  "tech",
  "video",
]);

export function isTier(v: unknown): v is TierId {
  return v === "main" || v === "side";
}

export function tierOf(r: Pick<AgentRole, "id" | "tier">): TierId {
  if (isTier(r.tier)) return r.tier;
  return MAIN_IDS.has(r.id) ? "main" : "side";
}

export type Dept = {
  id: DeptId;
  /** Kisa ad (serit, 3B zemin yazisi). */
  short: string;
  /** Uzun baslik (kart gorunumu). */
  title: string;
  /** Tek satir aciklama. */
  hint: string;
  /** Arayuz rengi (koyu ve acik temada okunur). */
  color: string;
};

export const DEPTS: Dept[] = [
  { id: "yonetim", short: "Yönetim", title: "Yönetim & Denetim", hint: "Yönetici, denetçi, raporcu", color: "#e0735a" },
  { id: "muhendislik", short: "Mühendislik", title: "Mühendislik, Motor & Veri", hint: "Şut motoru, koç, kalite, tasarım, veri, build", color: "#4f86d9" },
  { id: "buyume", short: "Büyüme", title: "Büyüme & Sosyal Medya", hint: "Sosyal medya, video ekibi, sponsor, reklam, mağaza, geri bildirim", color: "#d99a1e" },
  { id: "istihbarat", short: "İstihbarat", title: "İstihbarat & Eleştirmen", hint: "Teknoloji takibi, haberler, eleştirmen", color: "#8b6fd6" },
];

const DEPT_IDS = new Set<string>(DEPTS.map((d) => d.id));

/** Eski "team" -> v2 departman (geriye uyum). */
const TEAM_TO_DEPT: Record<string, DeptId> = { lead: "yonetim", developer: "muhendislik", sales: "buyume", general: "buyume" };

export function isDept(v: unknown): v is DeptId {
  return typeof v === "string" && DEPT_IDS.has(v);
}

export function deptOf(r: Pick<AgentRole, "department" | "team">): DeptId {
  if (isDept(r.department)) return r.department;
  return TEAM_TO_DEPT[r.team] ?? "buyume";
}

export function deptInfo(id: DeptId): Dept {
  return DEPTS.find((d) => d.id === id) ?? DEPTS[0];
}

export const deptBriefPath = (id: DeptId) => `departmanlar/${id}/ozet.md`;

// ------------------------------------------------------------------ modeller
const EFFORT: Record<string, string> = { low: "düşük", medium: "orta", high: "yüksek", max: "en yüksek" };
const cap = (s: string) => s.replace(/^./, (c) => c.toLocaleUpperCase("tr"));

/** Model adini kisa, anlasilir rozete cevirir. Bilinmeyen ad oldugu gibi kalir. */
export function modelLabel(m: string): string {
  const id = String(m || "").trim().toLowerCase();
  if (!id || id === "none") return "ajan değil";
  if (id === "script/default" || id === "script") return "betik";
  // claude-opus · claude-sonnet-5-5-medium
  let x = /^claude-(opus|sonnet|haiku|fable)(?:-(\d+)-(\d+))?(?:-(low|medium|high|max))?$/.exec(id);
  if (x) return `Claude ${cap(x[1])}${x[2] ? ` ${x[2]}.${x[3]}` : ""}${x[4] ? ` · ${EFFORT[x[4]]}` : ""}`;
  // gemini-4-neon-high · gemini-4-carbon-medium
  x = /^gemini-(\d+(?:\.\d+)?)-([a-z]+)(?:-(low|medium|high|max))?$/.exec(id);
  if (x) return `Gemini ${x[1]} ${cap(x[2])}${x[3] ? ` · ${EFFORT[x[3]]}` : ""}`;
  if (id === "google-deep-research") return "Google derin araştırma";
  x = /^google-antigravity-([a-z]+)$/.exec(id);
  if (x) return x[1] === "colab" ? "Antigravity · Colab" : `Antigravity ${cap(x[1])}`;
  if (id.startsWith("google-")) return `Google · ${id.slice(7).replace(/-/g, " ")}`;
  return m;
}

/** Saglayici: kart kenar rengi ve kopek rengi. */
export function provider(m: string): "claude" | "google" | "none" {
  const id = String(m || "").toLowerCase();
  if (id.startsWith("claude-")) return "claude";
  if (id.startsWith("google-") || id.startsWith("gemini-")) return "google";
  return "none";
}
