/**
 * Denetci (rol 17+21+22, sahip karari 2026-12-12): bu PC'de Sali 18:30 ve Cumartesi 15:00, kacan yuva PC acilinca
 * bir kez, yonetici bileti (`for: auditor`) gelince hemen. Karar yapay zekasiz on kontroldedir
 * (ajan reposu `scripts/auditor/onkontrol.mjs`); is yoksa model hic acilmaz. Bu dosya yalniz o programi cagirir,
 * istemi kurar, eklenecek yerel repolari bulur ve "yerel Yonetici gerekli" mesajlarini sayar.
 */
import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export type AuditorJob = { anahtar: string; sebep: "yuva" | "bilet"; yuva: string | null; bilet: string | null; yeniBulgular: string[]; toplamBulgu: number; acikMesaj?: number; enErken?: string };
export type Preflight = { decision: "run" | "clean" | "skip" | "idle"; reason: string; job: AuditorJob | null };

const SCRIPT = ["scripts", "auditor", "onkontrol.mjs"];

function node(repo: string, args: string[], timeoutMs: number): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    execFile("node", [path.join(repo, ...SCRIPT), ...args], { cwd: repo, windowsHide: true, timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
      resolve({ code: err ? 1 : 0, out: String(stdout ?? "") });
    });
  });
}

/** On kontrol (0 token). Program yoksa ya da bozuk cikti verirse "idle": hicbir sey baslamaz. */
export async function preflight(repo: string): Promise<Preflight> {
  if (!existsSync(path.join(repo, ...SCRIPT))) return { decision: "idle", reason: "on kontrol programi yok", job: null };
  const r = await node(repo, ["--json"], 120_000);
  try {
    const p = JSON.parse(r.out.trim().split("\n").pop() || "") as Preflight;
    return p && typeof p.decision === "string" ? p : { decision: "idle", reason: "bos cikti", job: null };
  } catch {
    return { decision: "idle", reason: `on kontrol calismadi (cikis ${r.code})`, job: null };
  }
}

/** Model gercekten basladi: yalniz gercek baslangiclar deneme ve gunluk sinira sayilir. Is bitince sonraki on kontrol
 *  durum.json'a bakip isi kendisi kapatir (done/blocked ve isten yeni lastRun); baslayamayan calisma yeniden denenir. */
export async function markStarted(repo: string, anahtar: string): Promise<boolean> {
  return (await node(repo, ["--started", anahtar], 30_000)).code === 0;
}

/** Isi elle kapatir (normalde gerekmez; sonraki on kontrol kapatir). */
export async function markDone(repo: string, anahtar: string): Promise<boolean> {
  return (await node(repo, ["--done", anahtar], 120_000)).code === 0;
}

/** Mutlak yol -> Claude izin kurali koku (//c/Users/...). Edit(...) kurallari Write dahil butun duzenlemeleri kapsar
 *  (2026-12-12 Haiku ile denendi: src/ engellendi, docs/*.md yazildi). */
export function ruleRoot(abs: string): string {
  return "//" + path.resolve(abs).replace(/\\/g, "/").replace(/^([A-Za-z]):/, (_m, d: string) => d.toLowerCase()).replace(/^\/+/, "");
}

/** Sinir B'yi zorla uygular: oteki repolarda kod/ayar dosyasi ve kod klasoru duzenlenemez (yalniz .md metin);
 *  ajan reposunda ANAYASA.md ve sahip-notlari.md. */
export const CODE_GLOBS = ["src/**", "modules/**", "training/**", "scripts/**", "electron/**", "android/**", "ios/**", ".github/**", "**/*.ts", "**/*.tsx", "**/*.js", "**/*.jsx", "**/*.mjs", "**/*.cjs", "**/*.json", "**/*.py", "**/*.ipynb", "**/*.kt", "**/*.gradle", "**/*.yml", "**/*.yaml"];
export function auditorDenyPaths(repo: string): string[] {
  const out = ["ANAYASA.md", "sahip-notlari.md"].map((f) => `Edit(${ruleRoot(path.join(repo, f))})`);
  for (const dir of localRepoDirs(repo)) for (const g of CODE_GLOBS) out.push(`Edit(${ruleRoot(dir)}/${g})`);
  return out;
}

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

/** Istem: roller/auditor/istem.md + bu calismanin isi (dosyadan; sahip istemi repoda degistirebilir). */
export function auditorPrompt(repo: string, job: AuditorJob): string {
  const base = existsSync(path.join(repo, "roller", "auditor", "istem.md"))
    ? readFileSync(path.join(repo, "roller", "auditor", "istem.md"), "utf8")
    : "You are the Auditor. Follow roller/auditor/rol.md and playbooks/auditor.md.";
  const why = job.sebep === "bilet" ? `a ticket from the manager or the owner: ${job.bilet}` : `the scheduled slot ${job.yuva} (Istanbul)`;
  return `${base.trim()}\n\nThis run: ${why}. Job key: ${job.anahtar}. New finding ids: ${job.yeniBulgular.length}; all findings: ${job.toplamBulgu} (details in .atolye/denetci/is.json). Open auditor messages already: ${job.acikMesaj ?? 0} of 5.`;
}

/**
 * Denetcinin gorecegi yerel repolar (durum/canli.json): git, uyumayan, dondurulmamis, bu PC'de var olan.
 * withDormant: yerel yonetici uyuyan repolari da gorur (GitHub bekcisi orada kaydedilmemis is bulabilir, 2026-12-12).
 */
export function localRepoDirs(repo: string, withDormant = false): string[] {
  const canli = readJson<{ repos?: { relPath?: string; isGit?: boolean; dormant?: boolean; kind?: string }[] }>(path.join(repo, "durum", "canli.json"), {});
  const frozen = new Set(readJson<{ frozen?: string[] }>(path.join(repo, "workspace.json"), {}).frozen ?? []);
  const out: string[] = [];
  for (const r of canli.repos ?? []) {
    if (!r.isGit || (r.dormant && !withDormant) || r.kind === "agents" || !r.relPath) continue;
    const abs = path.resolve(repo, r.relPath);
    if (frozen.has(path.basename(abs)) || !existsSync(abs) || out.includes(abs)) continue;
    out.push(abs);
  }
  return out;
}

const WAITS = new Set(["bekliyor", "soru", "yeniden"]);

/** Yonetici bekleyen, yalniz bu PC'deki repoya ait (yerel: evet) mesajlar: Denetci ve GitHub esitleme bekcisi. */
export function localManagerNeeded(repo: string): string[] {
  const dir = path.join(repo, "board", "mesaj");
  let names: string[] = [];
  try {
    names = readdirSync(dir).filter((n) => n.endsWith(".md")).sort();
  } catch {
    return [];
  }
  return names.filter((n) => {
    let text = "";
    try {
      text = readFileSync(path.join(dir, n), "utf8");
    } catch {
      return false; // bir esitleme dosyayi az once kaldirdiysa
    }
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? "";
    const get = (k: string) => new RegExp(`^${k}:\\s*(\\S+)`, "m").exec(fm)?.[1] ?? "";
    return get("yerel") === "evet" && WAITS.has(get("durum"));
  }).map((n) => `board/mesaj/${n}`);
}
