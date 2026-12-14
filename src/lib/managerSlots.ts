/**
 * Yoneticinin gunluk turlari (durum/yonetici-slot.json) ve durum.json "did" metninin sade okunusu.
 * Saf fonksiyonlar: Electron ve ekran ayni kodu kullanir (test: scripts/test-manager-slots.cjs).
 * Tur saatleri Europe/Istanbul (+03:00). Sonuc metni ajanin yazdigi serbest Turkce/Ingilizce satirdir.
 */
export type SlotRun = { date: string; slot: string; where: string; model?: string; result: string };
export type SlotTone = "ok" | "part" | "idle" | "skip" | "fail";

/** Planli turlar (ANAYASA / playbooks/manager.md): 11:30 Opus, 19:10 Gemini, 21:30 Opus. */
export const PLANNED_SLOTS = ["11:30", "19:10", "21:30"] as const;

const IST = 3 * 3600_000;
export const istanbulDay = (ms: number): string => new Date(ms + IST).toISOString().slice(0, 10);
export const istanbulHm = (ms: number): string => new Date(ms + IST).toISOString().slice(11, 16);

const fold = (s: string) => s.toLocaleLowerCase("tr").replace(/ı/g, "i").replace(/ş/g, "s").replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ö/g, "o").replace(/ç/g, "c");

/** Sonuc satirinin ilk kelimesinden renk/durum. Bilinmeyen: "part" degil "ok" sanilmaz, "idle" (notr). */
export function slotTone(result: string): SlotTone {
  const w = fold(String(result || "").trim()).split(/[\s:;,.(]/)[0];
  if (w === "tamam" || w === "ok" || w === "done") return "ok";
  if (w === "kismen" || w === "yarida" || w === "partial") return "part";
  if (w === "basarisiz" || w === "hata" || w === "failed") return "fail";
  if (w === "atlandi" || w === "atla" || w === "skipped") return "skip";
  return "idle";
}
export const SLOT_TONE_TR: Record<SlotTone, string> = { ok: "tamam", part: "kısmen", idle: "iş yoktu", skip: "atlandı", fail: "başarısız" };

/** "kismen: ..." -> iki kisim; ayrinti yoksa "". */
export function slotDetail(result: string): string {
  const s = String(result || "");
  const i = s.indexOf(":");
  return (i >= 0 ? s.slice(i + 1) : "").trim();
}

export function slotLabel(slot: string): string {
  const m = /^telegram-(\d{2}:\d{2})$/.exec(slot);
  return m ? `Telegram ${m[1]}` : slot;
}

/** Tur satirinin zamani (Istanbul ISO); "HH:MM" ya da "telegram-HH:MM" degilse null. */
export function slotAt(r: SlotRun): string | null {
  const m = /(\d{2}:\d{2})$/.exec(String(r.slot || ""));
  return m && /^\d{4}-\d{2}-\d{2}$/.test(String(r.date)) ? `${r.date}T${m[1]}:00+03:00` : null;
}

/** Belirli bir turun (ve istenirse yerin) en yeni kaydinin zamani. */
export function lastSlotAt(runs: SlotRun[], slot: string, where?: string): string | null {
  let best: string | null = null;
  for (const r of runs) {
    if (r.slot !== slot || (where && r.where !== where)) continue;
    const at = slotAt(r);
    if (at && (!best || Date.parse(at) > Date.parse(best))) best = at;
  }
  return best;
}

/** Bugunun (Istanbul) tur kayitlari, eskiden yeniye. */
export function todaySlots(runs: SlotRun[], nowMs: number): SlotRun[] {
  const day = istanbulDay(nowMs);
  return runs.filter((r) => r.date === day).sort((a, b) => (Date.parse(slotAt(a) ?? "") || 0) - (Date.parse(slotAt(b) ?? "") || 0));
}

export type SlotChip = { slot: string; label: string; state: "done" | "waiting" | "missed" | "running"; run: SlotRun | null; tone: SlotTone | null };

/** Turun kaydi tur BITINCE yazilir. Yonetici durum.json "working" ise ve lastRun bir turun saatinden sonraysa, kaydi olmayan en yeni
 *  bu tur "calisiyor" gorunur ("kayit yok" degil). 3 saatten eski "working" kilit sayilmaz (bayat kilit). */
export const WORKING_MAX_MS = 3 * 3600_000;
export type ManagerWork = { state?: string | null; lastRun?: string | null };

/** Bugunku 3 planli tur + varsa ekstra (Telegram) turlar icin rozet listesi. */
export function slotChips(runs: SlotRun[], nowMs: number, work?: ManagerWork | null): SlotChip[] {
  const today = todaySlots(runs, nowMs);
  const nowHm = istanbulHm(nowMs);
  const chips: SlotChip[] = PLANNED_SLOTS.map((slot) => {
    // ayni tur iki kez yazildiysa (PC + bulut yedegi) sonuncusu
    const mine = today.filter((r) => r.slot === slot);
    const run = mine.length ? mine[mine.length - 1] : null;
    const state = run ? "done" : nowHm >= slot ? "missed" : "waiting";
    return { slot, label: slot, state, run, tone: run ? slotTone(run.result) : null };
  });
  const lastRunMs = work && work.state === "working" ? Date.parse(String(work.lastRun ?? "")) : NaN;
  if (Number.isFinite(lastRunMs) && nowMs - lastRunMs < WORKING_MAX_MS && istanbulDay(lastRunMs) === istanbulDay(nowMs)) {
    const hmRun = istanbulHm(lastRunMs);
    let pick: SlotChip | null = null;
    for (const c of chips) if (c.state === "missed" && c.slot <= hmRun) pick = c; // en yeni, kaydi olmayan, saati lastRun oncesi tur
    if (pick) pick.state = "running";
  }
  for (const r of today) {
    if ((PLANNED_SLOTS as readonly string[]).includes(r.slot)) continue;
    chips.push({ slot: r.slot, label: slotLabel(r.slot), state: "done", run: r, tone: slotTone(r.result) });
  }
  return chips;
}

/** durum.json "did": Atolye kilit kapatinca "Yarida kaldi ..." yazar, bayat kontrol "(yarida kaldi)" ekler. */
export function interrupted(did: string | null | undefined): boolean {
  const s = fold(String(did || ""));
  return s.startsWith("yarida kaldi") || s.includes("(yarida kaldi)");
}
