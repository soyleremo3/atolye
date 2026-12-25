/**
 * Merkez: sahibin her seyi tek yerden gordugu ve yonettigi ekranin ana sureci.
 *  - Otomatik esitleme: Antigravity'nin bu PC'de yazdigi sonuclari kaydedip gonderir (Antigravity'nin
 *    korumali alani .git'e yazamaz), buluttaki degisiklikleri ajan reposuna ve uygulama reposuna indirir.
 *  - Robotlar: schedule.json'daki her robotun bir sonraki ve son calismasi.
 *  - Raporlar: buluttaki (Claude) ve bu PC'deki (Antigravity) tum raporlar tek listede.
 *  - GitHub: uygulama reposunun acik issue'lari (haftalik rapor), son surum, CI.
 * Guvenlik: yalniz bilinen klasorlerdeki dosyalar kaydedilir; uygulama reposuna yalniz ileri sarma
 * (fast-forward) yapilir, yerelde kaydedilmemis ya da gonderilmemis is varsa dokunulmaz.
 */
import { existsSync, promises as fs } from "node:fs";
import path from "node:path";
import { isRunning, listMd, postsCommits, pullRebase, readJson, requireRepo, run, withGitLock, type AgentsConfig } from "./agents";
import { robotRuns, type AgyRun } from "./antigravity";
import { PROGRAM_TR, runningProgram, VIDEO_ROLES } from "./video";
import { lastSlotAt, type SlotRun } from "../src/lib/managerSlots";

// ---------------------------------------------------------------- otomatik esitleme
/** Antigravity rolleri (Shoot dahil: PC'de git calistiramaz, kaydi buradan gider) ve yerel truth-sync ciktisi (Claude rollerine asla otomatik commit atilmaz;
 *  istisnalar: denetcinin durum.json'u ("temiz" kararini modelsiz on kontrol yazar) ve video ekibi (kaydi modelsiz sef program tutar, modeller git kullanmaz); ajan calisirken esitleme zaten durur).
 *  Ajan mesajlari ve bulut zili (board/mesaj, board/zil/bulut; sahip 2026-12-12): git'siz ajan da Yoneticiye yazabilsin
 *  (or. Shoot build ister); bicimi ajan reposunun `npm run check`i denetler. */
const AGY_ROLES = "growth|news|shoot|sponsor|store|tech";
const SAFE = new RegExp(
  `^(board\\/(inbox|doing|done|results)\\/[^/]+\\.md|board\\/mesaj\\/\\d{4}-\\d{2}-\\d{2}-[a-z0-9-]+\\.md|board\\/zil\\/bulut\\/[^/]+\\.json|board\\/telegram\\/(gelen|giden)\\/[^/]+\\.md|board\\/telegram\\/(sohbet|acik-konular)\\.md|durum\\/yonetici-slot\\.json|roller\\/manager\\/durum\\.json|roller\\/(${AGY_ROLES})\\/(durum\\.json|defter\\.md)|roller\\/auditor\\/durum\\.json|roller\\/(video|senarist|video-denetci|video-goz|video-agy|senarist-agy|video-denetci-agy)\\/(durum\\.json|defter\\.md)|roller\\/video-goz\\/karne\\.json|roller\\/video\\/(isler|dersler)\\.json|approvals\\/pending\\/\\d{4}-\\d{2}-\\d{2}-video-(senaryo|film)-[a-z0-9-]+\\.md|raporlar\\/video\\/[^/]+\\.md|roller\\/shoot\\/pc\\/[^/]+\\.md|roller\\/store\\/(plan\\.json|is\\.json|liste\\.md|taslak\\/[^/]+\\.md|(kaynak|denetim)\\/[^/]+\\.json)|roller\\/growth\\/(is\\.json|taslak\\/[^/]+\\.md|kaynak\\/[^/]+\\.json)|roller\\/news\\/(is\\.json|gecmis\\.json|taslak\\/[^/]+\\.md|kaynak\\/[^/]+\\.json)|approvals\\/pending\\/\\d{4}-\\d{2}-\\d{2}-(store|growth|shoot)-[a-z0-9-]+\\.md|raporlar\\/(gunluk|haftalik|aylik|magaza|buyume|haberler)\\/[^/]+\\.md|durum\\/(canli\\.json|usage\\.json|ozet\\.md|audit-latest\\.json)|departmanlar\\/[a-z0-9-]+\\/ozet\\.md|tasarim\\/[a-z0-9-]+\\/(once|sonra)\\.png)$`
);

export const isSafePath = (p: string): boolean => SAFE.test(p);
/** Sahibin bekledigi dosyalar: onay dugmesi ve haber ancak GitHub'a gidince Telegram'a duser. Baska bir oturum dosya duzenlese de beklemez
 *  (2026-12-20: taninmayan bir kayit dosyasi filmin dugmelerini 36 dakika geciktirdi). Kayit yalniz kendi yollariyla yapilir. */
export const isUrgentPath = (p: string): boolean => SAFE.test(p) && /^(approvals\/pending\/|raporlar\/video\/|board\/telegram\/giden\/)/.test(p);

export type RepoSync = { ok: boolean; text: string; at: string };
export type SyncStatus = { agents: RepoSync; app: RepoSync | null; saved: number; at: string };

let lastStatus: SyncStatus | null = null;
export const getSyncStatus = () => lastStatus;

/** `git status --porcelain -z` ciktisindaki yollar (yeniden adlandirmada iki yol da). */
function porcelainPaths(out: string): string[] {
  const parts = out.split("\0").filter(Boolean);
  const paths: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const code = parts[i].slice(0, 2);
    paths.push(parts[i].slice(3));
    if (code.startsWith("R") || code.startsWith("C")) paths.push(parts[++i]);
  }
  return paths;
}

/** Son 30 dk icinde degisen guvenli-liste disi dosyalar (canli bir harici oturumun isareti). */
const EXTERNAL_FRESH_MS = 30 * 60_000;
async function activeExternal(root: string, files: string[]): Promise<string[]> {
  const fresh: string[] = [];
  for (const p of files) {
    const st = await fs.stat(path.join(root, p)).catch(() => null);
    if (st && Date.now() - st.mtimeMs < EXTERNAL_FRESH_MS) fresh.push(p);
  }
  return fresh;
}

async function syncAgents(root: string): Promise<{ r: RepoSync; saved: number }> {
  const at = new Date().toISOString();
  if (isRunning()) return { r: { ok: true, text: "Bu PC'de ajan çalışıyor; bitince eşitlenecek", at }, saved: 0 };
  const st = await run("git", ["-c", "core.quotePath=false", "status", "--porcelain", "-z", "-uall"], root, 20_000);
  if (st.code !== 0) return { r: { ok: false, text: `git okunamadı: ${st.out.slice(-160)}`, at }, saved: 0 };
  const allDirty = [...new Set(porcelainPaths(st.out))];
  const externalEdits = allDirty.filter((p) => !SAFE.test(p));
  // Harici bir oturum (or. terminaldeki Claude Code) baska dosyalari duzenliyorsa otomatik commit'i ertele;
  // yabanci dosya eskiyse (unutulmus) esitleme sonsuza dek donmasin: guvenli dosyalar yine yalniz kendi yollariyla kaydedilir.
  const active = await activeExternal(root, externalEdits);
  const mine = allDirty.filter(active.length ? isUrgentPath : isSafePath);
  let saved = 0;
  if (mine.length) {
    const add = await run("git", ["add", "-A", "--", ...mine], root, 20_000);
    if (add.code === 0) {
      const onlyTruth = mine.every((p) => p.startsWith("durum/") || p.startsWith("departmanlar/"));
      const isVideo = (p: string) => /^(roller\/(video|senarist|video-denetci|video-goz|video-agy|senarist-agy|video-denetci-agy)\/|raporlar\/video\/|approvals\/pending\/\d{4}-\d{2}-\d{2}-video-)/.test(p);
      const onlyVideo = mine.some(isVideo) && mine.every((p) => isVideo(p) || p.startsWith("durum/") || p.startsWith("departmanlar/"));
      const msg = onlyVideo
        ? "chore(video): save the video team's state and approvals"
        : onlyTruth
        ? "chore(sync): refresh live truth, quotas and department briefs"
        : "chore(board): save Antigravity results from the owner's PC";
      // Yol listesiyle: baska bir oturumun kendi staged ettigi dosyalar bu commit'e girmez
      const c = await run("git", ["commit", "-m", msg, "--", ...mine], root, 20_000);
      if (c.code === 0) saved = mine.length;
    }
  }
  const pull = await pullRebase(root);
  if (pull.code !== 0) {
    return { r: { ok: false, text: "İnternet yok ya da çakışma var; yerel dosyalar güvende, sonra yeniden denenecek", at }, saved };
  }
  const ahead = await run("git", ["rev-list", "--count", "@{u}..HEAD"], root, 10_000);
  if (ahead.code === 0 && Number(ahead.out.trim()) > 0) {
    const push = await run("git", ["push"], root, 90_000);
    if (push.code !== 0) return { r: { ok: false, text: "Kaydedildi ama gönderilemedi (internet?); sonra yeniden denenecek", at }, saved };
  }
  const base = saved ? `${saved} dosya buluta gönderildi, bulut indirildi` : "Bulutla aynı";
  const note = externalEdits.length
    ? ` · ${externalEdits.length} yabancı dosya kayıt dışı (${active.length ? "başka oturum düzenliyor, kayıtlar bekliyor" : "eski; kayıtlar yine gönderildi"}): ${externalEdits.slice(0, 2).join(", ")}`
    : "";
  return { r: { ok: true, text: base + note, at }, saved };
}

async function syncApp(root: string): Promise<RepoSync> {
  const at = new Date().toISOString();
  const dirty = await run("git", ["status", "--porcelain", "--untracked-files=no"], root, 20_000);
  if (dirty.code !== 0) return { ok: false, text: "git okunamadı", at };
  const fetch = await run("git", ["fetch", "--quiet"], root, 90_000);
  if (fetch.code !== 0) return { ok: false, text: "İnternet yok; sonra yeniden denenecek", at };
  const count = async (range: string) => Number((await run("git", ["rev-list", "--count", range], root, 10_000)).out.trim()) || 0;
  const behind = await count("HEAD..@{u}");
  const ahead = await count("@{u}..HEAD");
  if (!behind) return { ok: true, text: ahead ? `Güncel (${ahead} kayıt gönderilmeyi bekliyor)` : "Bulutla aynı", at };
  if (dirty.out.trim()) return { ok: false, text: `Buluttan ${behind} yeni kayıt var ama bu PC'de kaydedilmemiş değişiklik var; dokunulmadı`, at };
  if (ahead) return { ok: false, text: `Buluttan ${behind} yeni kayıt var ama bu PC'de gönderilmemiş ${ahead} kayıt var; dokunulmadı`, at };
  const ff = await run("git", ["merge", "--ff-only", "@{u}"], root, 60_000);
  return ff.code === 0 ? { ok: true, text: `Buluttan ${behind} yeni kayıt indirildi`, at } : { ok: false, text: "İleri sarılamadı; dokunulmadı", at };
}

let lastTruthSyncMs = 0;
const TRUTH_INTERVAL_MS = 10 * 60_000;

async function runTruthSyncScript(root: string, offline = false): Promise<void> {
  const script = path.join(root, "scripts", "truth-sync.mjs");
  if (!existsSync(script)) return;
  const args = [script, ...(offline ? ["--offline"] : [])];
  await run("node", args, root, 25_000);
  lastTruthSyncMs = Date.now();
}

/**
 * Magaza ajaninin (rol 7) is akisi: yapay zekasiz program siradaki isi yazar, biten taslagi kontrol edip yayinlar.
 * "ilerlet" yalniz dosya isidir (git kilidi icinde); "ag" resmi sayfalari indirir, uzun surebilir, kilidin disinda kosar.
 */
async function storeStep(root: string, step: "ilerlet" | "ag"): Promise<boolean> {
  const script = path.join(root, "scripts", "store", "akis.mjs");
  if (!existsSync(script)) return true;
  return (await run("node", [script, step], root, step === "ag" ? 15 * 60_000 : 25_000)).code === 0;
}
let storeNet: Promise<unknown> | null = null;

/** Iki repoyu esitler (sirayla, git kilidiyle). Hata atmaz; durumu dondurur. */
export async function autoSync(cfg: AgentsConfig): Promise<SyncStatus> {
  const st = await autoSyncLocked(cfg);
  if (!isRunning()) storeNet ??= storeStep(requireRepo(cfg), "ag").catch(() => false).finally(() => { storeNet = null; });
  return st;
}

function autoSyncLocked(cfg: AgentsConfig): Promise<SyncStatus> {
  return withGitLock(async () => {
    const root = requireRepo(cfg);
    const storeOk = isRunning() || (await storeStep(root, "ilerlet").catch(() => false));
    if (!isRunning() && Date.now() - lastTruthSyncMs >= TRUTH_INTERVAL_MS) {
      await runTruthSyncScript(root, false).catch(() => undefined);
    }
    const a = await syncAgents(root);
    if (!storeOk) a.r.text += " · Mağaza ajanının akışı çalışmadı (scripts/store/akis.mjs)";
    const app = cfg.appPath && existsSync(path.join(cfg.appPath, ".git")) ? await syncApp(cfg.appPath) : null;
    lastStatus = { agents: a.r, app, saved: a.saved, at: new Date().toISOString() };
    return lastStatus;
  });
}

export type LiveTruth = { canli: Record<string, any> | null; usage: Record<string, any> | null };

export async function liveTruth(cfg: AgentsConfig, refresh = false): Promise<LiveTruth> {
  const root = requireRepo(cfg);
  const canliFile = path.join(root, "durum", "canli.json");
  const usageFile = path.join(root, "durum", "usage.json");
  const st = await fs.stat(canliFile).catch(() => null);
  const stale = !st || Date.now() - st.mtimeMs >= TRUTH_INTERVAL_MS;
  if (refresh || stale) {
    await runTruthSyncScript(root, false).catch(() => undefined);
  }
  const [canli, usage] = await Promise.all([
    readJson<Record<string, any> | null>(canliFile, null),
    readJson<Record<string, any> | null>(usageFile, null),
  ]);
  return { canli, usage };
}

const MANUAL_SERVICES = new Set(["claudePro", "antigravity", "eas", "colab"]);

export async function saveManualUsage(
  cfg: AgentsConfig,
  service: string,
  remainingPct: number | null,
  note = ""
): Promise<LiveTruth> {
  if (!MANUAL_SERVICES.has(service)) throw new Error("Bilinmeyen kota servisi");
  const root = requireRepo(cfg);
  const usageFile = path.join(root, "durum", "usage.json");
  const current = await readJson<Record<string, any>>(usageFile, { services: {} });
  if (!current.services || typeof current.services !== "object") current.services = {};
  const prev = current.services[service] ?? {};
  const pct = remainingPct === null || Number.isNaN(Number(remainingPct)) ? null : Math.max(0, Math.min(100, Math.round(Number(remainingPct))));
  current.services[service] = {
    ...prev,
    manualRemainingPct: pct,
    manualNote: String(note ?? "").trim().slice(0, 140),
    manualUpdatedAt: new Date().toISOString(),
  };
  await fs.mkdir(path.dirname(usageFile), { recursive: true });
  await fs.writeFile(usageFile, JSON.stringify(current, null, 2) + "\n", "utf8");
  await runTruthSyncScript(root, true).catch(() => undefined);
  return liveTruth(cfg, false);
}

// ---------------------------------------------------------------- robotlar
type Robot = { id: string; ad: string; where: "cloud" | "pc"; cron: string; model: string; what: string; sidecar?: string; last: { commit?: string; file?: string; roles?: string[]; posts?: string } | null };
export type RobotView = Omit<Robot, "last"> & { next: string | null; last: string | null; live: AgyRun | null };

function field(spec: string, min: number, max: number): Set<number> {
  const out = new Set<number>();
  for (const part of spec.split(",")) {
    const [range, stepText] = part.split("/");
    const step = Math.max(1, Number(stepText) || 1);
    let lo: number;
    let hi: number;
    if (range === "*") [lo, hi] = [min, max];
    else if (range.includes("-")) [lo, hi] = range.split("-").map(Number) as [number, number];
    else [lo, hi] = [Number(range), stepText ? max : Number(range)];
    for (let v = lo; v <= hi; v += step) out.add(v);
  }
  return out;
}

/**
 * 5 alanli cron'un (dakika saat gun ay haftagunu) bir sonraki zamani. schedule.json saatleri Europe/Istanbul'dur
 * (sabit +03:00); hesap bu PC'nin saat dilimine bagli degil. Gun ve haftagunu ikisi de kisitliysa cron gibi "ya da".
 */
export function nextRun(cron: string, from = new Date()): Date | null {
  const parts = cron.replace(/^CRON_TZ=\S+\s+/, "").trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const [m, h, dom, mon, dow] = parts;
  const M = field(m, 0, 59), H = field(h, 0, 23), D = field(dom, 1, 31), Mo = field(mon, 1, 12), W = field(dow, 0, 7);
  if (W.has(7)) W.add(0);
  const OFFSET = 3 * 3600_000;
  // d'nin UTC alanlari Istanbul duvar saatini tasir
  const d = new Date(from.getTime() + OFFSET);
  d.setUTCSeconds(0, 0);
  d.setUTCMinutes(d.getUTCMinutes() + 1);
  for (let i = 0; i < 60 * 24 * 9; i++) {
    const dayOk = dom === "*" && dow === "*" ? true : dom === "*" ? W.has(d.getUTCDay()) : dow === "*" ? D.has(d.getUTCDate()) : D.has(d.getUTCDate()) || W.has(d.getUTCDay());
    if (Mo.has(d.getUTCMonth() + 1) && dayOk && H.has(d.getUTCHours()) && M.has(d.getUTCMinutes())) return new Date(d.getTime() - OFFSET);
    d.setUTCMinutes(d.getUTCMinutes() + 1);
  }
  return null;
}

async function lastOf(root: string, last: Robot["last"]): Promise<string | null> {
  if (!last) return null;
  if (last.commit) {
    const r = await run("git", ["log", "-1", "--fixed-strings", `--grep=${last.commit}`, "--format=%cI"], root, 10_000);
    return r.code === 0 && r.out.trim() ? r.out.trim() : null;
  }
  if (last.file) {
    const dir = path.join(root, path.dirname(last.file));
    const prefix = path.basename(last.file);
    const names = (await listMd(dir)).filter((n) => n.startsWith(prefix));
    let best = 0;
    for (const n of names) {
      const st = await fs.stat(path.join(dir, n)).catch(() => null);
      if (st && st.mtimeMs > best) best = st.mtimeMs;
    }
    return best ? new Date(best).toISOString() : null;
  }
  // gonderi reposu (sosyal medya): mesaji bu onekle baslayan en yeni kayit
  if (last.posts) {
    const hit = (await postsCommits(root)).find((c) => c.subject.startsWith(last.posts!));
    return hit?.at ?? null;
  }
  if (last.roles) {
    let best = "";
    for (const id of last.roles) {
      const live = await readJson<{ lastRun?: string } | null>(path.join(root, "roller", id, "durum.json"), null);
      if (live?.lastRun && new Date(live.lastRun).getTime() > new Date(best || 0).getTime()) best = live.lastRun;
    }
    return best || null;
  }
  return null;
}

export async function robots(cfg: AgentsConfig): Promise<RobotView[]> {
  const root = requireRepo(cfg);
  const list = (await readJson<{ robots: Robot[] }>(path.join(root, "schedule.json"), { robots: [] })).robots;
  const runs = await robotRuns(root).catch(() => ({} as Record<string, AgyRun>));
  // Buluttaki yonetici: durum.json "working" ve son 3 saatte degismis -> su an calisiyor (zamanlanmis ya da tusla)
  const mgrFile = path.join(root, "roller", "manager", "durum.json");
  const mgr = await readJson<{ state?: string; did?: string; lastRun?: string | null } | null>(mgrFile, null);
  const mgrAt = (await fs.stat(mgrFile).catch(() => null))?.mtimeMs ?? 0;
  // Denetci bu PC'de calisiyorsa iki robot satiri da (Sali, Cumartesi) canli gorunsun
  if (isRunning("auditor")) {
    const at = new Date().toISOString();
    for (const id of ["auditor", "auditor-sat"]) runs[id] = { sidecar: "", name: "Denetçi", state: "running", started: at, updated: at, model: "opus", note: "bu PC'de, sistemi denetliyor" };
  }
  const film = runningProgram(root), videoRole = VIDEO_ROLES.find((r) => isRunning(r));
  if (film || videoRole) {
    const at = new Date().toISOString(), who = { video: "Animatör sahneyi yapıyor", senarist: "Senarist yazıyor", "video-denetci": "Film denetleniyor" };
    runs.video = { sidecar: "", name: "Video ekibi", state: "running", started: film?.at ?? at, updated: at, model: videoRole ? "opus" : null, note: videoRole ? `bu PC'de, ${who[videoRole]}` : `bu PC'de, ${PROGRAM_TR[film!.adim] ?? "film işi"}` };
  }
  if (isRunning("manager")) {
    const at = new Date().toISOString();
    runs.manager = { sidecar: "", name: "Claude yönetici", state: "running", started: at, updated: at, model: "opus", note: "bu PC'de, işleri dağıtıyor" };
  } else if (mgr?.state === "working" && Date.now() - mgrAt < 3 * 60 * 60_000) {
    const at = new Date(mgrAt).toISOString();
    runs.manager = { sidecar: "", name: "Claude yönetici", state: "running", started: at, updated: at, model: null, note: mgr.did || "işleri dağıtıyor" };
  }
  const slotRuns = (await readJson<{ runs?: SlotRun[] } | null>(path.join(root, "durum", "yonetici-slot.json"), null))?.runs ?? [];
  return Promise.all(list.map(async (r) => {
    const run = runs[r.id] ?? null;
    let last = await lastOf(root, r.last);
    if (r.id === "manager" && mgr?.lastRun && (!last || (Date.parse(mgr.lastRun) || 0) > (Date.parse(last) || 0))) last = mgr.lastRun;
    // Antigravity'nin kendi kaydi daha yeniyse son calisma odur (rapor dosyasi yazilmasa da)
    if (run && run.state !== "running" && (!last || (Date.parse(run.updated) || 0) > (Date.parse(last) || 0))) last = run.updated;
    // Yonetici tur satirlari (19:10 Gemini PC, 20:00 Gemini bulut, 21:30): son calisma kendi turunun kaydidir
    // (yoksa hepsi ayni dosya saatini ya da en yeni yonetici commit'ini gosterirdi)
    const slotKey = r.id === "manager-gemini" ? (["19:10", "pc"] as const) : r.id === "manager-gemini-cloud" ? (["19:10", "cloud"] as const) : r.id === "manager-night" ? (["21:30", undefined] as const) : null;
    if (slotKey) {
      const at = lastSlotAt(slotRuns, slotKey[0], slotKey[1]);
      if (at) last = at;
      else if (r.last?.file === "durum/yonetici-slot.json") last = null;
    }
    // Bulut robotu su an bu PC'de calisiyorsa (yonetici tusu) "Nerede" o anki yeri gostersin
    const where = r.id === "manager" && isRunning("manager") ? "pc" : r.where;
    return { id: r.id, ad: r.ad, where, cron: r.cron, model: r.model, what: r.what, sidecar: r.sidecar, next: nextRun(r.cron)?.toISOString() ?? null, last, live: run };
  }));
}

// ---------------------------------------------------------------- tum raporlar
export type ReportItem = { rel: string; title: string; kind: string; origin: "cloud" | "pc"; pending: boolean; date: string };

function kindOf(rel: string): string {
  const name = path.basename(rel);
  if (rel.startsWith("raporlar/gunluk/")) return "Günlük rapor";
  if (rel.startsWith("raporlar/aylik/")) return "Aylık rapor";
  if (rel.startsWith("raporlar/magaza/")) return "Yayın ve telif";
  if (rel.startsWith("raporlar/kalite/")) return "Kalite raporu";
  if (rel.startsWith("raporlar/denetim/")) return "Denetim raporu";
  if (rel.startsWith("raporlar/buyume/")) return "Büyüme raporu";
  if (rel.startsWith("raporlar/haberler/")) return name.endsWith("-acil.md") ? "ACİL haber" : "Haberler";
  if (rel.startsWith("raporlar/video/")) return "Video ekibi";
  if (rel.startsWith("board/alarm/")) return "ACİL alarm";
  if (rel.startsWith("raporlar/haftalik/")) return name.startsWith("haberler-") ? "Haberler" : "Haftalık rapor";
  if (name.startsWith("critic-")) return "Eleştirmen";
  if (name.startsWith("media-")) return "Medya istemleri";
  return "Araştırma sonucu";
}

export async function allReports(cfg: AgentsConfig): Promise<ReportItem[]> {
  const root = requireRepo(cfg);
  const dirs = ["raporlar/gunluk", "raporlar/haftalik", "raporlar/aylik", "raporlar/magaza", "raporlar/buyume", "raporlar/haberler", "raporlar/kalite", "raporlar/denetim", "raporlar/video", "board/alarm", "board/results"];
  const files: string[] = [];
  for (const d of dirs) for (const n of await listMd(path.join(root, d))) files.push(`${d}/${n}`);
  // her dosyanin son kaydi: yazar (Claude = bulut) ve tarih; tek git cagrisi
  const log = await run("git", ["-c", "core.quotePath=false", "log", "-300", "--format=%x1e%an%x1f%cI", "--name-only", "--", ...dirs], root, 20_000);
  const seen = new Map<string, { author: string; date: string }>();
  for (const block of log.out.split("\x1e").slice(1)) {
    const [head, ...names] = block.split("\n");
    const [author, date] = head.split("\x1f");
    for (const n of names.map((x) => x.trim()).filter(Boolean)) if (!seen.has(n)) seen.set(n, { author, date });
  }
  const st = await run("git", ["-c", "core.quotePath=false", "status", "--porcelain", "-z", "-uall", "--", ...dirs], root, 20_000);
  const pendingSet = new Set(porcelainPaths(st.out));
  const out: ReportItem[] = [];
  for (const rel of files) {
    const info = seen.get(rel);
    const stat = await fs.stat(path.join(root, rel)).catch(() => null);
    const name = path.basename(rel);
    const isClaudeReport = rel.startsWith("raporlar/gunluk/") || rel.startsWith("raporlar/kalite/") || rel.startsWith("board/alarm/") || (rel.startsWith("raporlar/haftalik/") && !name.startsWith("haberler-"));
    const isAgyReport = name.startsWith("critic-") || name.startsWith("media-") || name.startsWith("haberler-") || rel.startsWith("raporlar/magaza/") || rel.startsWith("raporlar/buyume/") || rel.startsWith("raporlar/haberler/");
    out.push({
      rel,
      title: path.basename(rel, ".md"),
      kind: kindOf(rel),
      origin: isAgyReport ? "pc" : isClaudeReport || (info && /claude/i.test(info.author)) ? "cloud" : "pc",
      pending: pendingSet.has(rel),
      date: info?.date ?? (stat ? new Date(stat.mtimeMs).toISOString() : ""),
    });
  }
  return out.sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
}

// ---------------------------------------------------------------- GitHub (gh)
export type GhIssue = { number: number; title: string; labels: string[]; updatedAt: string; url: string; repo: "app" | "agents" };
/** Son yerel kontrol (uygulamanin scripts/ci-local.mjs'i .git/ci-local.json'a yazar). GitHub CI ucretsiz planda kapali. */
export type GateInfo = { ok: boolean; step: string; commit: string; at: string; behind: number };
export type GhInfo = { ok: boolean; error?: string; issues: GhIssue[]; release: { tag: string; date: string; url: string } | null; gate: GateInfo | null };

async function localGate(app: string): Promise<GateInfo | null> {
  const g = await readJson<{ ok?: boolean; step?: string; commit?: string; at?: string } | null>(path.join(app, ".git", "ci-local.json"), null);
  if (!g?.at || !g.commit) return null;
  // kontrolden sonra gelen degisiklik sayisi: 0 degilse sonuc eskidir
  const r = await run("git", ["rev-list", "--count", `${g.commit}..HEAD`], app, 10_000);
  return { ok: !!g.ok, step: g.step ?? "", commit: g.commit, at: g.at, behind: r.code === 0 ? Number(r.out.trim()) || 0 : 0 };
}

async function localRelease(app: string, remoteUrl = ""): Promise<{ tag: string; date: string; url: string } | null> {
  const t = await run("git", ["tag", "-l", "v*", "--sort=-v:refname"], app, 10_000);
  const tag = t.code === 0 ? t.out.split(/\r?\n/).map((x) => x.trim()).find(Boolean) : "";
  if (!tag) return null;
  const d = await run("git", ["log", "-1", "--format=%cI", tag], app, 10_000);
  const date = d.code === 0 && d.out.trim() ? d.out.trim() : "";
  let base = remoteUrl;
  if (!base) {
    const r = await run("git", ["remote", "get-url", "origin"], app, 10_000);
    base = r.code === 0 ? r.out.trim().replace(/\.git$/, "").replace(/^git@github\.com:/, "https://github.com/") : "";
  }
  return date ? { tag, date, url: base ? `${base}/releases/tag/${tag}` : "" } : null;
}

let ghCache: { at: number; data: GhInfo } | null = null;
/** Aktif uygulama reposu degisince eski reponun issue/surum/kontrol bilgisi gosterilmesin. */
export function resetGithubCache(): void {
  ghCache = null;
}

async function gh(args: string[], cwd: string): Promise<unknown> {
  const r = await run("gh", args, cwd, 30_000);
  if (r.code !== 0) throw new Error(r.out.slice(-200) || "gh çalışmadı");
  return JSON.parse(r.out || "null");
}

export async function github(cfg: AgentsConfig, force = false): Promise<GhInfo> {
  if (!force && ghCache && Date.now() - ghCache.at < 120_000) return ghCache.data;
  const root = requireRepo(cfg);
  const data: GhInfo = { ok: true, issues: [], release: null, gate: null };
  const appDir = cfg.appPath && existsSync(cfg.appPath) ? cfg.appPath : "";
  let remoteUrl = "";
  try {
    const issueArgs = ["issue", "list", "--state", "open", "--limit", "20", "--json", "number,title,labels,updatedAt,url"];
    const toIssue = (repo: "app" | "agents") => (x: { number: number; title: string; labels: { name: string }[]; updatedAt: string; url: string }): GhIssue => ({ number: x.number, title: x.title, labels: x.labels.map((l) => l.name), updatedAt: x.updatedAt, url: x.url, repo });
    type RawIssue = Parameters<ReturnType<typeof toIssue>>[0];
    // tum gh cagrilari ayni anda (sirayla ~6 sn surer)
    const [agentIssues, appIssues, rel, remote] = await Promise.all([
      gh(issueArgs, root) as Promise<RawIssue[]>,
      appDir ? (gh(issueArgs, appDir) as Promise<RawIssue[]>) : Promise.resolve([] as RawIssue[]),
      appDir ? (gh(["release", "list", "-L", "1", "--json", "tagName,publishedAt"], appDir) as Promise<{ tagName: string; publishedAt: string }[]>) : Promise.resolve([]),
      appDir ? run("gh", ["repo", "view", "--json", "url", "-q", ".url"], appDir, 20_000).then((r) => r.out.trim()) : Promise.resolve(""),
    ]);
    remoteUrl = remote;
    data.issues.push(...agentIssues.map(toIssue("agents")), ...appIssues.map(toIssue("app")));
    if (rel[0]) data.release = { tag: rel[0].tagName, date: rel[0].publishedAt, url: `${remote}/releases/tag/${rel[0].tagName}` };
    data.issues.sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
  } catch (e) {
    data.ok = false;
    data.error = `GitHub okunamadı (internet ya da gh girişi): ${String((e as Error).message || e).slice(0, 160)}`;
  }
  // Yerel git etiketi GitHub Release'den daha yeniyse (or. GitHub 500 hatasi) ya da cevrimdisiysa yerel etiketi goster
  if (appDir) {
    const localRel = await localRelease(appDir, remoteUrl).catch(() => null);
    if (localRel && (!data.release || (Date.parse(localRel.date) || 0) > (Date.parse(data.release.date) || 0))) {
      data.release = localRel;
    }
    data.gate = await localGate(appDir).catch(() => null);
  }
  ghCache = { at: Date.now(), data };
  return data;
}

/** Bir issue'nun metni (haftalik rapor gibi) — Atolye icinde okumak icin. */
export async function issueBody(cfg: AgentsConfig, repo: "app" | "agents", n: number): Promise<string> {
  const cwd = repo === "app" ? cfg.appPath : requireRepo(cfg);
  if (!cwd || !Number.isInteger(n) || n <= 0) throw new Error("Geçersiz issue");
  const x = (await gh(["issue", "view", String(n), "--json", "title,body,url"], cwd)) as { title: string; body: string; url: string };
  return `# ${x.title}\n\n${x.body}`;
}
