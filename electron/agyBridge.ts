/**
 * Atolye -> Antigravity "simdi calistir" koprusu (hesap icin guvenli yol).
 *
 * Atolye Antigravity'yi ASLA kendisi calistirmaz (Antigravity SSS: agy'yi baska bir uygulamanin icinden
 * calistirmak tuketici planlarinda desteklenmiyor). Bunun yerine:
 *  1. Atolye ajan reposuna kucuk bir istek dosyasi yazar: .atolye/agy-now.json {id, which, at}.
 *  2. Antigravity'nin KENDI zamanlayicisi (belgelenmis "schedule" otomasyonu, sahip Automations
 *     sekmesinden acar) dakikada bir kucuk bir node betigi calistirir. Istek yoksa hicbir sey yapmaz,
 *     model kullanmaz. Istek varsa secilen otomasyonun (yalniz bilinenler) kendi istemi ve modeliyle
 *     Antigravity'nin kendi araci `agentapi new-conversation` ile isi baslatir; sonucu
 *     .atolye/agy-now-result.json'a yazar.
 * Istem ve model her zaman o otomasyonun sidecar.json'undan okunur: istek dosyasi istem tasiyamaz.
 */
import { existsSync, promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { agyRuns } from "./antigravity";

export const BRIDGE_ID = "atolye-now";
export const BRIDGE_TARGETS = ["google-task-taker", "critic", "media-prompts", "news-and-learning", "shoot", "store", "store-check", "growth", "manager-gemini", "film-eye", "senarist-agy", "video-agy", "video-denetci-agy"] as const;
/** Shoot (rol 4) bilet ya da sahip cevabi gelince kendiliginden baslar; kota korumalari. */
export const SHOOT_GAP_MIN = 15;
export const SHOOT_LOCK_MIN = 180;
export const SHOOT_DAILY_MAX = 6;
/** Magaza (rol 7): roller/store/is.json'daki is icin en cok 3 deneme, denemeler arasi 90 dk, gunde 8 baslatma. */
export const STORE_MAX_TRIES = 3;
export const STORE_RETRY_MIN = 90;
export const STORE_GAP_MIN = 5;
export const STORE_DAILY_MAX = 8;
/** Is dosyasiyla calisan ajanlar (sahip 2026-12-12): rol -> Antigravity otomasyonu. Isi ajan reposundaki yapay zekasiz
 *  program (scripts/<rol>/akis.mjs) roller/<rol>/is.json'a yazar; her deneme en cok 2 kez, 60 dk arayla; rol basina gunde 6. */
export const JOB_AGENTS = { growth: "growth", news: "news-and-learning", "video-goz": "film-eye", "senarist-agy": "senarist-agy", "video-agy": "video-agy", "video-denetci-agy": "video-denetci-agy" } as const;
export const JOB_MAX_TRIES = 2;
export const JOB_RETRY_MIN = 60;
export const JOB_DAILY_MAX = 6;
/** AGY video ekibi (rol 34-36, sahip 2026-12-25): asil gunluk siniri sef program tutar (scripts/video/agy.mjs, 8). */
export const JOB_LONG_DAILY_MAX = 8;
/** Gorev alici (google-task-taker): cron yok; panoda `for: agy` bileti varsa baslar. Bilet basina en cok 2 deneme, 60 dk arayla, gunde 4. */
export const TASK_MAX_TRIES = 2;
export const TASK_RETRY_MIN = 60;
export const TASK_DAILY_MAX = 4;
export type BridgeTarget= (typeof BRIDGE_TARGETS)[number];
/** Antigravity kapaliyken basilan istek, sonradan acilinca beklenmedik is baslatmasin. */
const STALE_MIN = 10;

export type BridgeStatus = {
  installed: boolean;
  enabled: boolean;
  request: { id: string; which: string; at: string } | null;
  result: { id: string; which: string; at: string; ok: boolean; state?: string; error?: string; conversationId?: string } | null;
};

function agyHome(): string {
  return process.env.ATOLYE_AGY_HOME || path.join(os.homedir(), ".gemini");
}
const bridgeDir = () => path.join(agyHome(), "config", "sidecars", BRIDGE_ID);
const reqFile = (repo: string) => path.join(repo, ".atolye", "agy-now.json");
const resFile = (repo: string) => path.join(repo, ".atolye", "agy-now-result.json");

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch {
    return null;
  }
}

/** Antigravity'nin zamanlayicisinin dakikada bir calistirdigi betik (CommonJS, bagimlilik yok). */
export const BRIDGE_SCRIPT = `// Atolye -> Antigravity koprusu. Antigravity'nin zamanlayicisi dakikada bir calistirir.
// Istek ya da is yoksa hicbir sey yapmaz (model kullanmaz). Yalniz bilinen otomasyonlari, KENDI istemi ve modeliyle baslatir.
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawnSync } = require("child_process");
const REPO = process.argv[2];
const ALLOWED = ${JSON.stringify(BRIDGE_TARGETS)};
const STALE_MS = ${STALE_MIN} * 60 * 1000;
const SHOOT_GAP_MS = ${SHOOT_GAP_MIN} * 60 * 1000;
const SHOOT_LOCK_MS = ${SHOOT_LOCK_MIN} * 60 * 1000;
const SHOOT_DAILY_MAX = ${SHOOT_DAILY_MAX};
const STORE_MAX_TRIES = ${STORE_MAX_TRIES};
const STORE_RETRY_MS = ${STORE_RETRY_MIN} * 60 * 1000;
const STORE_GAP_MS = ${STORE_GAP_MIN} * 60 * 1000;
const STORE_DAILY_MAX = ${STORE_DAILY_MAX};
const JOB_AGENTS = ${JSON.stringify(JOB_AGENTS)};
const JOB_MAX_TRIES = ${JOB_MAX_TRIES};
const JOB_RETRY_MS = ${JOB_RETRY_MIN} * 60 * 1000;
const JOB_DAILY_MAX = ${JOB_DAILY_MAX};
const JOB_LONG_DAILY_MAX = ${JOB_LONG_DAILY_MAX};
const TASK_MAX_TRIES = ${TASK_MAX_TRIES};
const TASK_RETRY_MS = ${TASK_RETRY_MIN} * 60 * 1000;
const TASK_DAILY_MAX = ${TASK_DAILY_MAX};
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const home = process.env.ATOLYE_AGY_HOME || path.join(os.homedir(), ".gemini");
const exe = process.env.ATOLYE_AGENTAPI_EXE || path.join(process.env.LOCALAPPDATA || "", "Programs", "Antigravity", "resources", "bin", "language_server.exe");
// Otomasyonu kendi sidecar.json istemi ve modeliyle baslatir: {ok, conversationId} ya da {ok:false, error}
function start(which) {
  const sc = read(path.join(home, "config", "sidecars", which, "sidecar.json"));
  const args = (sc && sc.args) || [];
  const i = args.indexOf("new-conversation");
  if (i < 0) return { ok: false, error: "Otomasyon ayarı okunamadı" };
  const out = spawnSync(exe, ["agentapi"].concat(args.slice(i)), { encoding: "utf8", timeout: 120000, windowsHide: true });
  const m = /"conversationId":\\s*"([0-9a-f-]{36})"/.exec(String(out.stdout || ""));
  if (m) return { ok: true, state: "started", conversationId: m[1] };
  return { ok: false, error: ("Antigravity işi başlatamadı: " + String(out.stderr || out.stdout || (out.error && out.error.message) || "")).slice(0, 300) };
}
// 1) Sahibin "simdi calistir" istegi
function manual() {
  const reqF = path.join(REPO, ".atolye", "agy-now.json");
  const resF = path.join(REPO, ".atolye", "agy-now-result.json");
  const r = read(reqF);
  if (!r || !r.id) return;
  const prev = read(resF);
  if (prev && prev.id === r.id) return;
  const write = (o) => fs.writeFileSync(resF, JSON.stringify(Object.assign({ id: r.id, which: r.which, at: new Date().toISOString() }, o)));
  if (!ALLOWED.includes(r.which)) return write({ ok: false, error: "Bilinmeyen otomasyon" });
  if (!(Date.now() - new Date(r.at).getTime() < STALE_MS)) return write({ ok: false, error: "İstek eskidi (Antigravity kapalıydı); yeniden bas" });
  write({ ok: true, state: "starting" }); // ayni istek ikinci kez baslamasin
  if (r.which === "shoot") { // elle baslatilan Shoot da otomatik sayaca girer: ayni dakikada ikinci kez baslamaz
    const autoF = path.join(REPO, ".atolye", "shoot-auto.json");
    const a = read(autoF) || {};
    const day = new Date().toISOString().slice(0, 10);
    fs.writeFileSync(autoF, JSON.stringify({ lastStart: new Date().toISOString(), day, count: (a.day === day ? a.count || 0 : 0) + 1, why: "sahip elle başlattı" }));
  }
  if (r.which === "store" || r.which === "store-check") { // elle baslatma da denemelere sayilir: ayni is ikinci kez baslamaz
    const job = read(path.join(REPO, "roller", "store", "is.json"));
    if (!job || job.calistir !== r.which) return write({ ok: false, error: "Mağaza ajanının şu an böyle bir işi yok" });
    return write(storeStart(job));
  }
  const role = Object.keys(JOB_AGENTS).find((k) => JOB_AGENTS[k] === r.which);
  if (role) { // Buyume, Haberler ve Film gozu yalniz is.json'daki isi yapar; elle baslatma da sayilir
    const job = read(path.join(REPO, "roller", role, "is.json"));
    if (!job || job.calistir !== role || !job.anahtar) return write({ ok: false, error: role === "video-goz" ? "Film gözünün şu an izleyeceği film yok" : /-agy$/.test(role) ? "AGY video ekibinin şu an işi yok (pazar 08:00 - cuma 17:00 arasında, sırası gelince olur)" : role === "growth" ? "Büyüme ajanının şu an işi yok (salı ve cuma 19:00'da ya da yönetici bileti gelince olur)" : "Haberler ajanının şu an işi yok (pazartesi 19:00, salı-cuma 19:30 ya da yönetici bileti gelince olur)" });
    return write(jobStart(role, job));
  }
  write(start(r.which));
}
// 2) Shoot (rol 4, sahip karari 2026-12-09): yonetici "for: shoot" bileti yazinca, sahip Shoot'un sorusunu
//    cevaplayinca ya da cok adimli is devam ederken kendiliginden baslar. Is yoksa model kullanmaz.
function shootAuto() {
  const now = Date.now();
  const fm = (f) => { try { const m = /^---\\r?\\n([\\s\\S]*?)\\r?\\n---/.exec(fs.readFileSync(f, "utf8")); return m ? m[1] : ""; } catch { return ""; } };
  const mds = (d) => { try { return fs.readdirSync(path.join(REPO, d)).filter((f) => f.endsWith(".md")).map((f) => path.join(REPO, d, f)); } catch { return []; } };
  const forShoot = (f) => /^for:\\s*shoot\\s*$/m.test(fm(f));
  const st = read(path.join(REPO, "roller", "shoot", "durum.json")) || {};
  const last = Date.parse(st.lastRun || "") || 0;
  const autoF = path.join(REPO, ".atolye", "shoot-auto.json");
  const a = read(autoF) || {};
  const lastStart = Date.parse(a.lastStart || "") || 0;
  const day = new Date(now).toISOString().slice(0, 10);
  const count = a.day === day ? a.count || 0 : 0;
  if (now - lastStart < SHOOT_GAP_MS) return; // ust uste baslatma yok
  if (count >= SHOOT_DAILY_MAX) return; // gunluk kota korumasi
  if (st.state === "working" && now - last < SHOOT_LOCK_MS) return; // zaten calisiyor
  if (lastStart > last && now - lastStart < SHOOT_LOCK_MS) return; // onceki calisma durumunu henuz yazmadi
  // "Yeni is": Shoot'un son calismasindan sonra gelen/degisen bilet. Eski bilet inbox'ta kalmissa (Shoot yapamayip Buluta
  // devretti) her 15 dakikada yeniden baslatilmaz: 2026-12-14'te boylece gunluk 6 baslatma bosa harcandi.
  // "Ise devam" da ilerleme ister: doing biletine son baslatmadan beri dokunulmadiysa (Shoot bir sey yapamadi) tekrar baslamaz.
  // Shoot inbox'a son basladiginda bakar: calisirken gelen bilet (son baslatmadan sonra, kapanistan once) da yeni istir.
  const seenAt = lastStart ? Math.min(last, lastStart) : last;
  const answered = mds("approvals/decided").some((f) => /^from:\\s*shoot\\s*$/m.test(fm(f)) && fs.statSync(f).mtimeMs > last);
  const why = answered ? "sahip cevapladı" : st.state === "blocked" ? "" : mds("board/inbox").some((f) => forShoot(f) && fs.statSync(f).mtimeMs > seenAt) ? "yeni iş" : st.state === "done" && mds("board/doing").some((f) => forShoot(f) && fs.statSync(f).mtimeMs > lastStart) ? "işe devam" : "";
  if (!why) return;
  fs.mkdirSync(path.dirname(autoF), { recursive: true });
  const rec = { lastStart: new Date(now).toISOString(), day, count: count + 1, why };
  fs.writeFileSync(autoF, JSON.stringify(Object.assign({ state: "starting" }, rec)));
  fs.writeFileSync(autoF, JSON.stringify(Object.assign(rec, start("shoot"))));
}
// 3) Magaza (rol 7, sahip karari 2026-12-11): roller/store/is.json'daki isi saati gelince baslatir (Pazartesi 18:40,
//    yonetici bileti hemen). PC kapaliyken kacan is acilinca bir kez baslar. Is yoksa model kullanmaz.
const storeF = () => path.join(REPO, ".atolye", "store-auto.json");
const storeStarts = () => { const a = read(storeF()); return (a && Array.isArray(a.starts) ? a.starts : []); };
function storeStart(job) {
  const at = new Date().toISOString();
  const save = (o) => fs.writeFileSync(storeF(), JSON.stringify({ starts: storeStarts().filter((s) => s.at !== at).concat([Object.assign({ anahtar: job.anahtar, which: job.calistir, at }, o)]).slice(-60) }));
  fs.mkdirSync(path.dirname(storeF()), { recursive: true });
  save({ ok: false, state: "starting" }); // once kaydet: ayni dakikada ikinci kez baslamasin
  const r = start(job.calistir);
  save(r);
  return r;
}
function storeAuto() {
  const job = read(path.join(REPO, "roller", "store", "is.json"));
  if (!job || !job.anahtar || (job.calistir !== "store" && job.calistir !== "store-check")) return;
  const now = Date.now();
  if (!(now >= Date.parse(job.enErken))) return; // saati gelmedi (ya da tarih bozuk)
  const out = read(path.join(REPO, String(job.bitis)));
  if (out && out.bitti === true && out.deneme === job.deneme) return; // is bitmis, Atolye henuz islememis
  const starts = storeStarts().map((s) => ({ k: s.anahtar, t: Date.parse(s.at) || 0 }));
  const mine = starts.filter((s) => s.k === job.anahtar);
  if (mine.length >= STORE_MAX_TRIES) return;
  if (mine.some((s) => now - s.t < STORE_RETRY_MS)) return; // hala calisiyor olabilir
  if (starts.some((s) => now - s.t < STORE_GAP_MS)) return;
  if (starts.filter((s) => now - s.t < 24 * 3600 * 1000).length >= STORE_DAILY_MAX) return;
  storeStart(job);
}
// 4) Is dosyasiyla calisan ajanlar (sahip karari 2026-12-12): Buyume (rol 3) sali ve cuma 19:00, Haberler (rol 29)
//    pazartesi 19:00 + sali-cuma 19:30, ya da yonetici bileti. Isi ve kaynak sayfalarini yapay zekasiz program
//    (scripts/<rol>/akis.mjs) yazar; burada yalniz baslatilir. Is yoksa model kullanmaz.
const jobF = (role) => path.join(REPO, ".atolye", role + "-auto.json");
const jobStarts = (role) => { const a = read(jobF(role)); return (a && Array.isArray(a.starts) ? a.starts : []); };
function jobStart(role, job) {
  const at = new Date().toISOString();
  const save = (o) => fs.writeFileSync(jobF(role), JSON.stringify({ starts: jobStarts(role).filter((s) => s.at !== at).concat([Object.assign({ anahtar: job.anahtar, at }, o)]).slice(-60) }));
  fs.mkdirSync(path.dirname(jobF(role)), { recursive: true });
  save({ ok: false, state: "starting" }); // once kaydet: ayni dakikada ikinci kez baslamasin
  const r = start(JOB_AGENTS[role]);
  save(r);
  return r;
}
function jobAuto(role, sidecar) {
  if (JOB_AGENTS[role] !== sidecar) return;
  const job = read(path.join(REPO, "roller", role, "is.json"));
  if (!job || job.calistir !== role || !job.anahtar) return;
  const now = Date.now();
  if (!(now >= Date.parse(job.enErken))) return; // saati gelmedi (ya da tarih bozuk)
  const k = job.kaynak ? read(path.join(REPO, String(job.kaynak))) : null;
  if (k && k.bitti === true && Number(k.deneme) === Number(job.deneme)) return; // ajan bitirdi, program kontrol edecek
  const starts = jobStarts(role).map((s) => ({ k: s.anahtar, t: Date.parse(s.at) || 0 }));
  const mine = starts.filter((s) => s.k === job.anahtar);
  if (job.tekrarYok && mine.length) return; // uzun is (AGY video ekibi): ikinci kez baslatmaz, bitisi ve yeniden denemeyi sef program izler
  if (mine.length >= JOB_MAX_TRIES) return;
  if (mine.some((s) => now - s.t < JOB_RETRY_MS)) return; // hala calisiyor olabilir
  if (starts.some((s) => now - s.t < STORE_GAP_MS)) return;
  if (!job.sinirsiz && starts.filter((s) => now - s.t < 24 * 3600 * 1000).length >= (job.tekrarYok ? JOB_LONG_DAILY_MAX : JOB_DAILY_MAX)) return;
  jobStart(role, job);
}
// 5) Gorev alici (sahip karari 2026-12-15, bos yere calismasin): eskiden hafta ici 19:00 cron her gun Gemini aciyordu, oysa
//    16 gundur "for: agy" bileti yoktu. Simdi yalniz panoda "for: agy" bileti (role: tech degil) varsa baslar. Is yoksa model kullanmaz.
const taskF = () => path.join(REPO, ".atolye", "task-auto.json");
const taskStarts = () => { const a = read(taskF()); return (a && Array.isArray(a.starts) ? a.starts : []); };
function taskAuto() {
  const inbox = path.join(REPO, "board", "inbox");
  let names = [];
  try { names = fs.readdirSync(inbox).filter((f) => f.endsWith(".md")); } catch { return; }
  const tickets = names.filter((f) => {
    try {
      const m = /^---\\r?\\n([\\s\\S]*?)\\r?\\n---/.exec(fs.readFileSync(path.join(inbox, f), "utf8"));
      const head = m ? m[1] : "";
      return /^for:\\s*agy\\s*$/m.test(head) && !/^role:\\s*tech\\s*$/m.test(head);
    } catch { return false; }
  }).map((f) => f + "@" + Math.floor(fs.statSync(path.join(inbox, f)).mtimeMs));
  if (!tickets.length) return; // is yok: model acilmaz
  const key = tickets.sort().join("|");
  const now = Date.now();
  const starts = taskStarts().map((s) => ({ k: s.anahtar, t: Date.parse(s.at) || 0 }));
  const mine = starts.filter((s) => s.k === key);
  if (mine.length >= TASK_MAX_TRIES) return;
  if (mine.some((s) => now - s.t < TASK_RETRY_MS)) return; // hala calisiyor olabilir
  if (starts.some((s) => now - s.t < STORE_GAP_MS)) return;
  if (starts.filter((s) => now - s.t < 24 * 3600 * 1000).length >= TASK_DAILY_MAX) return;
  const at = new Date().toISOString();
  const save = (o) => fs.writeFileSync(taskF(), JSON.stringify({ starts: taskStarts().filter((s) => s.at !== at).concat([Object.assign({ anahtar: key, at }, o)]).slice(-60) }));
  fs.mkdirSync(path.dirname(taskF()), { recursive: true });
  save({ ok: false, state: "starting" }); // once kaydet: ayni dakikada ikinci kez baslamasin
  save(start("google-task-taker"));
}
manual();
shootAuto();
taskAuto();
storeAuto();
jobAuto("growth", "growth");
jobAuto("news", "news-and-learning");
jobAuto("video-goz", "film-eye"); // rol 33 (sahip 2026-12-20): bitmis filmi izler ve dinler; isi scripts/video/akis.mjs yazar
for (const r of ["senarist-agy", "video-agy", "video-denetci-agy"]) jobAuto(r, r); // AGY video ekibi (sahip 2026-12-25)
`;

const fwd = (p: string) => p.replace(/\\/g, "/").replace(/^([A-Za-z]):/, (_m, d: string) => `${d.toLowerCase()}:`);

type AgentPerms = { workspace_uris?: string[]; access_grants?: string[] };

/**
 * sidecar.json: belgelenmis "schedule" otomasyonu; Automations sekmesinde "Paused" olarak gorunur, sahip acar.
 * Kopru baslattigi konusmaya KENDI izinlerini verir (agentapi'de klasor secimi yok), bu yuzden
 * hedef otomasyonlarin izinleri (or. Shoot'un version7 erisimi) kopru izinlerine eklenir.
 */
export function bridgeSidecar(repo: string, nodeExe: string, targetPerms: AgentPerms[] = []): unknown {
  const ws = [`file:///${repo.replace(/\\/g, "/").replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/").replace(/^([A-Za-z])%3A/, (_m, d: string) => `${d.toLowerCase()}:`)}`];
  const grants = [`read_file(${fwd(repo)})`, `write_file(${fwd(repo)})`];
  for (const p of targetPerms) {
    for (const u of p.workspace_uris ?? []) if (typeof u === "string" && !ws.includes(u)) ws.push(u);
    for (const g of p.access_grants ?? []) if (typeof g === "string" && !grants.includes(g)) grants.push(g);
  }
  return {
    builtin: "schedule",
    args: ["CRON_TZ=Europe/Istanbul * * * * *", nodeExe, path.join(bridgeDir(), "atolye-now.cjs"), repo],
    restart_policy: "always",
    display_name: "Atölye: şimdi çalıştır",
    description: "Dakikada bir Atölye'nin isteğine, Shoot'un ve mağaza ajanının işine bakar. İş yoksa hiçbir şey yapmaz ve model kullanmaz. İstek varsa seçilen otomasyonu (görev alıcı, eleştirmen, medya, haberler, Shoot) kendi istemi ve modeliyle hemen başlatır; panoda for: agy bileti varsa görev alıcıyı, panoda Shoot bileti ya da Shoot'a verilmiş bir cevap varsa Shoot'u, saati gelince mağaza araştırmasını ve denetçisini, Büyüme, Haberler, Film gözü ve AGY video ekibi ajanlarını işleri gelince başlatır.",
    // diger otomasyonlarla ayni bicim: kucuk surucu harfi, egik cizgi
    agent_permissions: { workspace_uris: ws, access_grants: grants },
  };
}

/** node.exe yolu (Antigravity'nin zamanlayicisi PATH'e guvenmesin diye tam yol). */
function nodeExe(): string {
  const candidates = [path.join(process.env.ProgramFiles || "C:\\Program Files", "nodejs", "node.exe"), path.join(process.env.LOCALAPPDATA || "", "Programs", "nodejs", "node.exe")];
  return candidates.find((c) => existsSync(c)) ?? "node";
}

/** Kopruyu kurar ya da gunceller (Antigravity'de AcIK hale getirmez; bunu sahip yapar). */
export async function installBridge(repo: string): Promise<void> {
  await fs.mkdir(bridgeDir(), { recursive: true });
  await fs.writeFile(path.join(bridgeDir(), "atolye-now.cjs"), BRIDGE_SCRIPT, "utf8");
  const perms: AgentPerms[] = [];
  for (const t of BRIDGE_TARGETS) {
    const sc = await readJson<{ agent_permissions?: AgentPerms }>(path.join(agyHome(), "config", "sidecars", t, "sidecar.json"));
    if (sc?.agent_permissions) perms.push(sc.agent_permissions);
  }
  await fs.writeFile(path.join(bridgeDir(), "sidecar.json"), JSON.stringify(bridgeSidecar(repo, nodeExe(), perms), null, 2) + "\n", "utf8");
  await fs.mkdir(path.join(repo, ".atolye"), { recursive: true });
}

export async function bridgeStatus(repo: string): Promise<BridgeStatus> {
  const cfg = await readJson<{ sidecars?: Record<string, { enabled?: boolean }> }>(path.join(agyHome(), "config", "config.json"));
  return {
    installed: existsSync(path.join(bridgeDir(), "sidecar.json")) && existsSync(path.join(bridgeDir(), "atolye-now.cjs")),
    enabled: !!cfg?.sidecars?.[BRIDGE_ID]?.enabled,
    request: await readJson(reqFile(repo)),
    result: await readJson(resFile(repo)),
  };
}

/** Sahibin "simdi calistir" istegi: yalniz istek dosyasi yazilir; isi Antigravity'nin kendisi baslatir. */
export async function requestRun(repo: string, which: string): Promise<BridgeStatus> {
  if (!(BRIDGE_TARGETS as readonly string[]).includes(which)) throw new Error("Bilinmeyen Antigravity otomasyonu");
  const st = await bridgeStatus(repo);
  if (!st.installed) throw new Error("Antigravity köprüsü kurulu değil (Merkez → Robotlar → Köprüyü kur).");
  if (!st.enabled) throw new Error("Antigravity'de 'Atölye: şimdi çalıştır' otomasyonu kapalı: Antigravity → Automations → Paused → aç.");
  if (st.request && (!st.result || st.result.id !== st.request.id) && Date.now() - new Date(st.request.at).getTime() < STALE_MIN * 60_000) {
    throw new Error("Önceki istek henüz Antigravity'ye ulaşmadı; 1–2 dakika bekle (Antigravity açık mı?).");
  }
  const runs = await agyRuns();
  if (runs[which]?.state === "running") throw new Error("Bu Antigravity işi zaten çalışıyor.");
  await fs.mkdir(path.join(repo, ".atolye"), { recursive: true });
  const request = { id: `q${Date.now().toString(36)}`, which, at: new Date().toISOString() };
  await fs.writeFile(reqFile(repo), JSON.stringify(request), "utf8");
  return { ...st, request };
}
