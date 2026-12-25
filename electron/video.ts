/**
 * Video ekibi (rol 30 Animator, 31 Senarist, 32 Film denetcisi; sahip 2026-12-20). Karar yapay zekasiz sef programdadir
 * (ajan reposu `scripts/video/akis.mjs`): sirada ne var, pencere (cuma 17:00 - pazar 08:00), haftada 3 film, deneme sinirlari.
 * Bu dosya yalniz sefe sorar, dedigi modeli izinleriyle hazirlar ya da dedigi programi (cekim, Telegram'a film, 1080p) ayri surecte baslatir.
 */
import { execFile, spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { ruleRoot } from "./auditor";

export const VIDEO_ROLES = ["video", "senarist", "video-denetci"] as const;
export type VideoRole = (typeof VIDEO_ROLES)[number];
export const isVideoRole = (id: string): id is VideoRole => (VIDEO_ROLES as readonly string[]).includes(id);
export type VideoStep = { karar: "model" | "program" | "bos" | "dur"; sebep: string; rol?: VideoRole; anahtar?: string; istem?: string; studio?: string };

const DIR = ["scripts", "video"];
const script = (repo: string, f: string) => path.join(repo, ...DIR, f);

function node(repo: string, args: string[], timeoutMs: number): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    execFile("node", [script(repo, "akis.mjs"), ...args], { cwd: repo, windowsHide: true, timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => resolve({ code: err ? 1 : 0, out: String(stdout ?? "") }));
  });
}

/** Sefe sor (0 token). `simdi`: sahip tusa basti, pencere 12 saat acilir. Bozuk cikti = hicbir sey baslamaz. */
export async function next(repo: string, simdi = false): Promise<VideoStep> {
  if (!existsSync(script(repo, "akis.mjs"))) return { karar: "dur", sebep: "video programi yok" };
  const r = await node(repo, ["--json", ...(simdi ? ["--simdi"] : [])], 5 * 60_000);
  try {
    const s = JSON.parse(r.out.trim().split("\n").pop() || "") as VideoStep;
    if (s.karar === "model" && !(s.rol && isVideoRole(s.rol) && s.anahtar && s.istem && s.studio && existsSync(s.studio))) return { karar: "bos", sebep: "eksik is" };
    return typeof s?.karar === "string" ? s : { karar: "bos", sebep: "bos cikti" };
  } catch {
    return { karar: "bos", sebep: `sef program calismadi (cikis ${r.code})` };
  }
}
export const started = (repo: string, anahtar: string) => node(repo, ["--basladi", anahtar], 60_000);
export const finished = (repo: string, anahtar: string, ok: boolean) => node(repo, ["--bitti", anahtar, ok ? "ok" : "hata"], 10 * 60_000);

/** Filmi Telegram'a yollayan adimlar: onay filmi ve biten 1080p film (sahip 2026-12-20: yol degil, videonun kendisi gelsin). */
export const needsTelegram = (anahtar?: string): boolean => /:(film-gonder|master)$/.test(anahtar ?? "");

/** Uzun program adimi: ayri surec, Atolye kapansa da surer; sonucu dosyaya yazar, sef sonraki bakista okur. */
export function startProgram(repo: string, env: Record<string, string>): void {
  const c = spawn("node", [script(repo, "program.mjs")], { cwd: repo, windowsHide: true, detached: true, stdio: "ignore", env: { ...process.env, ...env } });
  c.on("error", () => undefined);
  c.unref();
}

/** Calisan program adimi (ofis ve robot listesi icin). */
export function runningProgram(repo: string): { id: string; adim: string; at: string } | null {
  try {
    const p = JSON.parse(readFileSync(path.join(repo, ".atolye", "video", "program.json"), "utf8")) as { id: string; adim: string; at: string; pid: number };
    if (existsSync(path.join(repo, ".atolye", "video", "sonuc.json"))) return null;
    if (p.pid) process.kill(p.pid, 0);
    else if (Date.now() - Date.parse(p.at) > 3 * 60_000) return null;
    return p;
  } catch {
    return null;
  }
}
export const PROGRAM_TR: Record<string, string> = { render: "Film çekiliyor", "film-gonder": "Film Telegram'a gönderiliyor", master: "Yüksek kaliteli film hazırlanıyor" };

/** Aksayan program adimi: neden durdu, kacinci kez (sef isler.json'a yazar, adim bitince siler). Sahip ofiste gorur; bos = aksama yok. */
export function aksamaTr(repo: string): string {
  try {
    const { isler } = JSON.parse(readFileSync(path.join(repo, "roller", "video", "isler.json"), "utf8")) as { isler: { baslik: string; durum: string; aksama?: { adim: string; n: number; sebep: string } }[] };
    const x = isler.find((i) => i.aksama && i.durum === i.aksama.adim);
    if (!x?.aksama) return "";
    const ad = { render: "Çizim", master: "Yüksek kaliteli çizim", "film-gonder": "Telegram'a gönderme" }[x.aksama.adim] ?? "Film işi";
    return `${ad} ${x.aksama.n ? `durdu (${x.aksama.n}. kez)` : "bekliyor"}, kendiliğinden yeniden denenecek: ${x.baslik}. Neden: ${x.aksama.sebep}`;
  } catch {
    return "";
  }
}

/** Sefin sebebi, sahibin dilinde ("Çalıştır" tusuna cevap). */
export function sebepTr(s: string): string {
  if (/^program running/.test(s)) return "Film şu an bilgisayarda hazırlanıyor.";
  if (/^waiting for the owner/.test(s)) return "Video ekibi senin onayını bekliyor.";
  if (/model starts in 24 h/.test(s)) return "Bugünkü çalışma sınırı doldu, yarın devam eder.";
  if (/^waiting for /.test(s)) return "Yönetici ya da Denetçi birazdan başlayacak; video ekibi ondan sonra.";
  if (/^\S+-agy is working$/.test(s)) return "AGY video ekibi çalışıyor; bitince sıradaki iş başlar.";
  if (/^handed to the bridge/.test(s)) return "İş AGY video ekibine verildi; Antigravity açıksa birkaç dakikada başlar.";
  if (/ is working$/.test(s)) return "Video ekibi zaten çalışıyor.";
  if (/^saving first/.test(s)) return "Yeni onay ya da haber kaydediliyor; video ekibi birkaç dakika içinde devam eder.";
  if (/^nothing to do/.test(s)) return "Video ekibinin şu an yapacak işi yok.";
  return `Video ekibi başlamadı: ${s}`;
}

// ------------------------------------------------------------------ araclar ve sinirlar
const STEPS: Record<VideoRole, string[]> = {
  senarist: ["gecmis", "yeni", "senaryo", "durum"],
  video: ["gecmis", "senaryo", "ses", "hareket", "kare", "dinle", "denetle", "durum"],
  "video-denetci": ["denetle", "dinle", "durum"],
};
const EXTRA: Record<VideoRole, string[]> = {
  senarist: ["WebSearch"],
  video: ["WebSearch", "WebFetch", "Bash(bash toolkit/kos.sh examples/*)", "Bash(npm test*)"],
  "video-denetci": [],
};
/** Her rol yalniz kendi adimlarini calistirir; film uretimi (uret, montaj) ve git hicbirinde yok. */
export function videoTools(rol: VideoRole): string {
  return ["Read", "Edit", "Write", "Glob", "Grep", "Bash(cd *)", "Bash(ls *)", "Bash(ls)", "Bash(cat *)", "Bash(head *)", "Bash(tail *)", "Bash(wc *)", "Bash(grep *)", ...STEPS[rol].flatMap((s) => [`Bash(node toolkit/studio.mjs ${s})`, `Bash(node toolkit/studio.mjs ${s} *)`]), ...EXTRA[rol]].join(",");
}
export const VIDEO_DENY = ["Bash(git *)", "Bash(gh *)", "Bash(rm *)", "Bash(curl *)", "Bash(npm install*)", "Bash(npm i *)", "Bash(npm ci*)", "Bash(node toolkit/studio.mjs uret*)", "Bash(node toolkit/studio.mjs montaj*)"].join(",");

/** Yazma yasaklari: ajan reposunda yalniz kendi defteri; studyoda rolun kendi dosyalari disi. */
export function videoDenyPaths(repo: string, studio: string, rol: VideoRole): string[] {
  const e = (root: string, g: string) => `Edit(${ruleRoot(root)}/${g})`;
  const out: string[] = [];
  let names: string[] = [];
  try {
    names = readdirSync(repo).filter((n) => n !== ".git" && n !== "node_modules" && n !== "roller");
  } catch { /* repo okunamadi: calisma zaten baslamaz */ }
  for (const n of names) out.push(e(repo, n), e(repo, `${n}/**`));
  let roles: string[] = [];
  try {
    roles = readdirSync(path.join(repo, "roller"));
  } catch { /* yok */ }
  for (const r of roles.filter((x) => x !== rol)) out.push(e(repo, `roller/${r}/**`));
  for (const f of ["rol.md", "istem.md", "sistem-istemi.md", "durum.json", "isler.json"]) out.push(e(repo, `roller/${rol}/${f}`));
  const no: Record<VideoRole, string[]> = {
    senarist: ["toolkit/**", "references/**", "examples/**", "assets/**", "SKILL.md", "episodes/*/scene.py", "episodes/*/denetim.json"],
    video: ["examples/**", "assets/**", "SKILL.md", "references/owner-feedback.md", "references/quality-gate.md", "references/story-rules.md", "episodes/*/denetim.json"],
    "video-denetci": ["toolkit/**", "references/**", "examples/**", "assets/**", "SKILL.md", "episodes/*/scene.py", "episodes/*/script.json"],
  };
  for (const g of no[rol]) out.push(e(studio, g));
  return out;
}

/** Onay adi -> filmi (onay kartindaki "Filmi ac"): yalniz kendi bolum klasorundeki film. */
export function filmOf(repo: string, name: string, studio = path.resolve(repo, "..", "video-studio")): string | null {
  const id = /^\d{4}-\d{2}-\d{2}-video-film-([a-z0-9-]{3,60}?)(?:-\d{1,2})?\.md$/.exec(name)?.[1];
  if (!id) return null;
  const f = path.join(studio, "out", id, "film.mp4");
  return existsSync(f) ? f : null;
}
