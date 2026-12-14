/**
 * Mektup kutusu zili (bu PC). Ajan repo'sunda board/zil/ayar.json "pc" ya da "ikisi" ise, board/zil/pc/ altina
 * yeni bir zil dosyasi gelince (yalniz scripts/mesaj.mjs yazar) yerel yonetici "yalniz posta" kipinde baslar.
 * Gorulen ziller userData'daki dosyada durur; ilk calismada mevcut ziller calmadan "goruldu" sayilir.
 * Tasarim: basketball-agents docs/superpowers/specs/2026-12-12-agent-messaging-design.md
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const KEEP = 300;

export function bellMode(repo: string): string {
  try {
    const mod = JSON.parse(readFileSync(path.join(repo, "board", "zil", "ayar.json"), "utf8")).mod;
    return typeof mod === "string" ? mod : "kapali";
  } catch {
    return "kapali";
  }
}

function readSeen(seenFile: string): string[] | null {
  try {
    const j = JSON.parse(readFileSync(seenFile, "utf8"));
    return Array.isArray(j.seen) ? j.seen.map(String) : [];
  } catch {
    return null;
  }
}

export function markBellsSeen(seenFile: string, names: string[]): void {
  const seen = [...new Set([...(readSeen(seenFile) ?? []), ...names])].slice(-KEEP);
  writeFileSync(seenFile, JSON.stringify({ seen }, null, 2));
}

/** Yeni (henuz gorulmemis) PC zilleri; zil kapaliysa ya da ilk calismaysa bos (ilk calismada hepsi goruldu yazilir). */
export function pendingBells(repo: string, seenFile: string): string[] {
  const dir = path.join(repo, "board", "zil", "pc");
  const all = existsSync(dir) ? readdirSync(dir).filter((f) => /^[A-Za-z0-9._-]+\.json$/.test(f)).sort() : [];
  const seen = readSeen(seenFile);
  if (seen === null) {
    markBellsSeen(seenFile, all);
    return [];
  }
  if (!["pc", "ikisi"].includes(bellMode(repo))) return [];
  return all.filter((f) => !seen.includes(f));
}

/**
 * Yalniz bu PC'nin cozebilecegi mesajlar (`yerel: evet`: Denetci, GitHub esitleme bekcisi): zil kipinden bagimsiz,
 * henuz gorulmemis olanlar. Bulut bunlari goremez; yerel yonetici posta kipinde baslar (sahip 2026-12-12: once
 * yonetici ile ajan aralarinda cozer, cozemezlerse sahibe sorulur). Ilk calismada da bekleyenler doner.
 */
export function pendingLocal(seenFile: string, waiting: string[]): string[] {
  const seen = readSeen(seenFile) ?? [];
  return waiting.filter((m) => !seen.includes(m));
}

/** Sahibi bekleyen "blocked" (takilma degil): `owner: ...`, `sahibin onayi ...`, `waiting for owner ...`, `sahip cevabi bekleniyor`. */
const OWNER_WAIT = /^(owner\b|sahip|sahib|(waiting|awaiting|bekle\w*)\W+(for\W+)?(the\W+)?(owner\b|sahip|sahib))/i;

/** Calisiyor gorunup bu kadar suredir ses vermeyen ajan takilmis sayilir. */
export const STUCK_WORKING_MS = 6 * 60 * 60_000;
/** Bir gunde takilma yuzunden en cok bu kadar yonetici calismasi (dongu olmasin). */
export const STUCK_DAILY_MAX = 3;

/**
 * Takilan ajanlar (sahip 2026-12-13): durum.json "blocked" (sahibi bekleyenler haric: blockedOn "owner"/"sahip" ile
 * baslar) ya da 6 saattir "working". Anahtar `rol|durum|neden`: ayni takilma bir kez, nedeni degisirse yeniden.
 * Yonetici ve ajan olmayan roller (kopru, bilgi) haric.
 */
export function stuckAgents(repo: string, now = Date.now()): { key: string; line: string }[] {
  let roles: { id: string; agent?: boolean }[] = [];
  try {
    roles = JSON.parse(readFileSync(path.join(repo, "roster.json"), "utf8")).roles ?? [];
  } catch {
    return [];
  }
  const out: { key: string; line: string }[] = [];
  for (const r of roles) {
    if (r.id === "manager" || r.agent === false) continue;
    let d: Record<string, unknown>;
    try {
      d = JSON.parse(readFileSync(path.join(repo, "roller", r.id, "durum.json"), "utf8"));
    } catch {
      continue;
    }
    const why = String(d.blockedOn ?? "").trim();
    const last = Date.parse(String(d.lastRun ?? "")) || 0;
    if (d.state === "blocked" && why && !OWNER_WAIT.test(why)) {
      out.push({ key: `${r.id}|blocked|${why.slice(0, 120)}`, line: `${r.id} blocked: ${why.slice(0, 200)}` });
    } else if (d.state === "working" && last > 0 && now - last >= STUCK_WORKING_MS) {
      out.push({ key: `${r.id}|working|${String(d.lastRun)}`, line: `${r.id} working since ${String(d.lastRun)} without finishing: ${String(d.did ?? "").slice(0, 160)}` });
    }
  }
  return out;
}

/** Bugun kac takilma calismasi basladi; sinira geldiyse false. Basladiysa sayaci artirir. */
export function takeStuckSlot(countFile: string, today: string): boolean {
  let j: { day?: string; n?: number } = {};
  try {
    j = JSON.parse(readFileSync(countFile, "utf8"));
  } catch {
    /* ilk */
  }
  const n = j.day === today ? Number(j.n) || 0 : 0;
  if (n >= STUCK_DAILY_MAX) return false;
  writeFileSync(countFile, JSON.stringify({ day: today, n: n + 1 }));
  return true;
}
