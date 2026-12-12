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
