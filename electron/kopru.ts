/**
 * Yonetici Telegram koprusu (Cloudflare Worker, sahip 2026-12-13) <-> bu PC.
 * Dakikada bir: POST /pc (PC_SECRET) = "PC acik" sinyali + bekleyen isler. Isler:
 *  - telegram (opus): mesaj board/telegram/gelen/'e yazilir, yerel yonetici "telegram" kipinde, istenen effort ile baslar.
 *  - telegram (gemini): mesaj yazilir, Antigravity koprusu "manager-gemini"yi baslatir.
 *  - slot 19:10 (gemini): Antigravity koprusu "manager-gemini"yi baslatir (Antigravity yeni otomasyon saatini
 *    ancak yeniden acilinca okur; bu yuzden saati kopru tutar, otomasyonun kendi saati uyur).
 *  - slot (opus 11:30 / 21:30): yerel yonetici "slot" kipinde baslar. Gemini 19:10 slotunu Antigravity kendi saatiyle yapar.
 * Yonetici (yerel ya da bulut) calisiyorsa is bekler; 60 dakikadan eski slot isi atlanir (kopru sahibe "atlandi" der).
 * Sirlar %APPDATA%/Atolye/kopru-sirlar.json'da (git disi, agents repo kopru/sirlar.mjs yazar); asla kaydedilmez.
 */
import { app } from "electron";
import { existsSync, promises as fs } from "node:fs";
import path from "node:path";

export const KOPRU_URL = "https://yonetici-kopru.unityclaude1.workers.dev";
export const SLOT_STALE_MIN = 60;

export type KopruJob = { id: string; type: "telegram" | "slot"; model: "opus" | "gemini"; effort: "medium" | "high"; key: string; text?: string; kind?: string; slot?: string };
export type Starter = {
  /** Gemini isi Antigravity'de calisir: yalniz yonetici calisiyorsa bekler; Opus isi yerelde herhangi bir ajan calisirken de bekler. */
  busy: (job: KopruJob) => Promise<boolean>;
  startManager: (mode: "telegram" | "slot", effort: string, note: string) => void;
  startGemini: () => Promise<void>;
};

async function secret(): Promise<string | null> {
  try {
    const j = JSON.parse(await fs.readFile(path.join(app.getPath("userData"), "kopru-sirlar.json"), "utf8"));
    return typeof j.PC_SECRET === "string" ? j.PC_SECRET : null;
  } catch {
    return null;
  }
}

/** Is tarihi (Istanbul) + kimlik: bulut yolu ile ayni dosya adi. */
export function gelenPath(repo: string, job: KopruJob, now = Date.now()): string {
  const date = new Date(now + 3 * 3600_000).toISOString().slice(0, 10);
  return path.join(repo, "board", "telegram", "gelen", `${date}-${job.id}.md`);
}

export function gelenText(job: KopruJob, now = Date.now()): string {
  return `---\nid: ${job.id}\ntur: ${job.kind ?? "mesaj"}\nmodel: ${job.key}\nat: ${new Date(now).toISOString()}\nyer: pc\n---\n${job.text ?? ""}\n`;
}

/** Saf karar: bir is simdi ne yapilsin? */
export function decideJob(job: KopruJob, busy: boolean, ageMin: number): "start" | "wait" | "skip" {
  if (job.type === "slot" && ageMin > SLOT_STALE_MIN) return "skip";
  return busy ? "wait" : "start";
}

/**
 * Slot isinin saati: kimlik `slot-YYYY-MM-DD-HHMM` (Istanbul, kopru cron'u yazar). PC kapanip acilinca dunku bekleyen slot
 * ilk gorulus aninda "yeni" sayilip ertesi sabah baslamasin: yas, slot saatinden de olculur.
 */
export function slotBornAt(id: string): number | null {
  const m = /^slot-(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})$/.exec(id);
  if (!m) return null;
  const t = Date.parse(`${m[1]}T${m[2]}:${m[3]}:00+03:00`);
  return Number.isFinite(t) ? t : null;
}

let first: Record<string, number> = {};
/** Ids already started here: if the ack post failed, the bridge sends the job again and it must not start twice. */
const handled = new Set<string>();

export async function tick(repo: string, starter: Starter, fetchImpl: typeof fetch = fetch): Promise<{ ok: boolean; started: string[] }> {
  const key = await secret();
  if (!key) return { ok: false, started: [] };
  // started: kopru slot kontrolu "basladi" bilgisini buradan alir (yonetici kaydini ancak bitince yazar)
  const post = (ack: string[], started: string[] = []) => fetchImpl(`${KOPRU_URL}/pc`, {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ ack, started }), signal: AbortSignal.timeout(15_000),
  }).then((r) => r.json() as Promise<{ ok: boolean; jobs?: KopruJob[] }>);
  let res: { ok: boolean; jobs?: KopruJob[] };
  try {
    res = await post([]);
  } catch {
    return { ok: false, started: [] };
  }
  const ack: string[] = [];
  const started: string[] = [];
  for (const job of res.jobs ?? []) {
    if (handled.has(job.id)) { ack.push(job.id); continue; }
    first[job.id] ??= Date.now();
    const born = job.type === "slot" ? slotBornAt(job.id) : null;
    const since = born != null ? Math.min(first[job.id], born) : first[job.id];
    const what = decideJob(job, await starter.busy(job), (Date.now() - since) / 60_000);
    if (what === "wait") break; // sira korunur
    if (what === "start") {
      if (job.type === "telegram") {
        const f = gelenPath(repo, job);
        await fs.mkdir(path.dirname(f), { recursive: true });
        if (!existsSync(f)) await fs.writeFile(f, gelenText(job), "utf8");
      }
      if (job.model === "gemini") await starter.startGemini();
      else starter.startManager(job.type, job.effort, job.type === "slot" ? `slot ${job.slot}` : path.relative(repo, gelenPath(repo, job)).replace(/\\/g, "/"));
      started.push(job.id);
      handled.add(job.id);
      if (handled.size > 200) handled.delete(handled.values().next().value as string);
    }
    ack.push(job.id);
    delete first[job.id];
    if (what === "start") break; // bir seferde bir yonetici
  }
  if (ack.length) await post(ack, started).catch(() => undefined);
  return { ok: !!res.ok, started };
}

/** Testler icin. */
export function _reset(): void {
  first = {};
  handled.clear();
}
