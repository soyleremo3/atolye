/**
 * Ajanlar: basketball-agents reposunu okur, git ile esitler, onay/gorev/not yazar ve
 * "Hemen calistir" ile bir rolu bu PC'de `claude -p` ile calistirir.
 * Guvenlik: sadece secilen ajan reposunun icindeki bilinen yollar okunur/yazilir; dosya adlari
 * siki regex ile dogrulanir; git ve claude kabuksuz argumanlarla cagrilir, istem stdin'den verilir.
 */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync, promises as fs, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { runningRoles } from "./antigravity";
import { bridgeStatus } from "./agyBridge";
import { isFullyGenerated, isGeneratedPath, resolveAutoBlockConflicts } from "./syncConflict";
import { auditorDenyPaths, auditorPrompt, localRepoDirs, type AuditorJob } from "./auditor";
import { aksamaTr, isVideoRole, PROGRAM_TR, runningProgram, VIDEO_DENY, videoDenyPaths, videoTools, type VideoStep } from "./video";

export type AgentsConfig = { repoPath: string; appPath: string };

const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.md$/;
const ROLE = /^[a-z][a-z0-9-]{0,40}$/;
const MAX_FILE = 256 * 1024;

/** Yol siniri: candidate, base klasorunun icinde (ya da kendisi) mi? Windows'ta harf buyuklugu goz ardi edilir. */
export function isInsideDir(base: string, candidate: string): boolean {
  const b = path.resolve(base);
  const c = path.resolve(candidate);
  const norm = (s: string) => (process.platform === "win32" ? s.toLowerCase() : s);
  const rel = path.relative(norm(b), norm(c));
  return rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

export function guessPaths(home: string): AgentsConfig {
  const base = path.join(home, "Desktop", "Basketball APP");
  const repo = path.join(base, "basketball-agents");
  let app = "";
  if (existsSync(repo)) {
    try {
      const canli = JSON.parse(readFileSync(path.join(repo, "durum", "canli.json"), "utf8")) as { primaryApp?: { relPath?: string } };
      if (canli?.primaryApp?.relPath) {
        const resolved = path.resolve(repo, canli.primaryApp.relPath);
        if (isInsideDir(path.dirname(path.resolve(repo)), resolved) && existsSync(path.join(resolved, ".git"))) app = resolved;
      }
    } catch { /* fallback below */ }
  }
  if (!app) {
    const v7 = path.join(base, "version7");
    const v6 = path.join(base, "version6");
    app = existsSync(v7) ? v7 : existsSync(v6) ? v6 : "";
  }
  return { repoPath: existsSync(repo) ? repo : "", appPath: app };
}

/** durum/canli.json'daki etkin uygulama reposu (kind "app", git, klasoru var). */
export type AppRepo = { id: string; label: string; path: string; tag: string; dormant: boolean };
const REPO_ID = /^[a-z0-9][a-z0-9._-]{0,60}$/;

/**
 * canli.json'daki uygulama repolari. Yol yalniz ajan reposunun ust klasoru (calisma alani) icinde cozulur;
 * canli.json'u bozan biri calisma alani disina tasan ya da git deposu olmayan bir yol yazsa bile reddedilir.
 */
export function appRepos(repoRoot: string): AppRepo[] {
  if (!repoRoot) return [];
  try {
    const workspaceRoot = path.dirname(path.resolve(repoRoot));
    const canli = JSON.parse(readFileSync(path.join(repoRoot, "durum", "canli.json"), "utf8")) as {
      repos?: { id?: unknown; label?: unknown; kind?: unknown; relPath?: unknown; isGit?: unknown; latestTag?: unknown; dormant?: unknown }[];
    };
    const out: AppRepo[] = [];
    for (const r of Array.isArray(canli?.repos) ? canli.repos : []) {
      if (r?.kind !== "app" || r.isGit !== true || typeof r.id !== "string" || !REPO_ID.test(r.id) || typeof r.relPath !== "string") continue;
      const abs = path.resolve(repoRoot, r.relPath);
      if (!isInsideDir(workspaceRoot, abs) || abs === workspaceRoot) continue;
      if (!existsSync(path.join(abs, ".git"))) continue;
      out.push({ id: r.id, label: typeof r.label === "string" ? r.label : r.id, path: abs, tag: typeof r.latestTag === "string" ? r.latestTag : "", dormant: r.dormant === true });
    }
    return out;
  } catch {
    return [];
  }
}

/** "Aktif yap": yalniz canli.json'daki bir uygulama reposunun kimligi kabul edilir (keyfi yol yok). */
/**
 * Ana uygulama reposunu izleme (2026-12-15): durum/canli.json `primaryApp` degisince Atolye'nin aktif uygulama
 * reposu ona gecer (eskiden ana repo version7 iken Atolye version6'yi esitliyordu). Sahibin elle secimi, ana repo
 * yeniden degisene kadar korunur: `followed` son izlenen ana repo kimligidir. Degisiklik yoksa null.
 */
export function followPrimary(repoRoot: string, cfg: AgentsConfig, followed: string | undefined): { appPath: string; followed: string } | null {
  let id = "";
  try {
    id = String(JSON.parse(readFileSync(path.join(repoRoot, "durum", "canli.json"), "utf8"))?.primaryApp?.id ?? "");
  } catch {
    return null;
  }
  if (!id || id === followed) return null;
  const hit = appRepos(repoRoot).find((r) => r.id === id);
  if (!hit) return null;
  return { appPath: path.resolve(cfg.appPath || "") === hit.path ? cfg.appPath : hit.path, followed: id };
}

export function resolveAppRepo(repoRoot: string, id: string): string {
  if (!REPO_ID.test(String(id))) throw new Error("Geçersiz repo adı");
  const hit = appRepos(repoRoot).find((r) => r.id === id);
  if (!hit) throw new Error("Bu repo canlı durumda uygulama reposu olarak görünmüyor; önce Merkez'de 'Tara'ya bas.");
  return hit.path;
}

/** Kisa repo etiketi: version7 -> v7, vision-classic -> classic. */
export function repoShort(id: string): string {
  const v = /^version(\d+)$/i.exec(id);
  if (v) return `v${v[1]}`;
  const parts = id.split(/[-_]/).filter(Boolean);
  return (parts.length > 1 ? parts[parts.length - 1] : id).slice(0, 12);
}

export async function readText(file: string): Promise<string> {
  try {
    const st = await fs.stat(file);
    if (st.size > MAX_FILE) return `(dosya çok büyük: ${Math.round(st.size / 1024)} KB)`;
    return await fs.readFile(file, "utf8");
  } catch {
    return "";
  }
}

export async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

export async function listMd(dir: string): Promise<string[]> {
  try {
    return (await fs.readdir(dir)).filter((n) => NAME.test(n)).sort().reverse();
  } catch {
    return [];
  }
}

export function frontMatter(text: string): { fm: Record<string, string>; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { fm: {}, body: text };
  const fm: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0) fm[line.slice(0, i).trim()] = line.slice(i + 1).replace(/\s+#.*$/, "").trim();
  }
  return { fm, body: text.slice(m[0].length) };
}

export function run(cmd: string, args: string[], cwd: string, timeoutMs = 60_000): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, windowsHide: true });
    let out = "";
    const MAX_OUT = 512_000;
    const add = (d: Buffer) => {
      out += d.toString();
      if (out.length > MAX_OUT) out = out.slice(-MAX_OUT);
    };
    child.stdout.on("data", add);
    child.stderr.on("data", add);
    const t = setTimeout(() => child.kill(), timeoutMs);
    child.on("error", (e) => { clearTimeout(t); resolve({ code: -1, out: String(e.message) }); });
    child.on("close", (code) => { clearTimeout(t); resolve({ code: code ?? -1, out }); });
  });
}

export function requireRepo(cfg: AgentsConfig): string {
  if (!cfg.repoPath || !existsSync(path.join(cfg.repoPath, "roster.json"))) throw new Error("Ajan reposu bulunamadı. Ajanlar → Ayarlar'dan basketball-agents klasörünü seç.");
  return cfg.repoPath;
}

/** Gonderi reposunun son kayitlari (bulut hazirlar "Queue …", paylasir "Publish …"); 5 dk onbellek. */
let postsCache: { at: number; items: { at: string; subject: string }[] } | null = null;
export async function postsCommits(cwd: string): Promise<{ at: string; subject: string }[]> {
  if (postsCache && Date.now() - postsCache.at < 5 * 60_000) return postsCache.items;
  const r = await run("gh", ["api", "repos/soyleremo3/Basketball-APP-Posts/commits?per_page=40", "--jq", ".[] | [.commit.committer.date, (.commit.message | split(\"\\n\")[0])] | @tsv"], cwd, 30_000);
  if (r.code !== 0) return postsCache?.items ?? [];
  const items = r.out.split("\n").filter(Boolean).map((l) => { const [at, subject] = l.split("\t"); return { at, subject: subject ?? "" }; });
  postsCache = { at: Date.now(), items };
  return items;
}

async function gitLast(cwd: string, paths: string[], grep?: string): Promise<{ at: string; subject: string } | null> {
  if (!cwd || !existsSync(path.join(cwd, ".git"))) return null;
  const args = ["log", "-1", ...(grep ? ["--fixed-strings", `--grep=${grep}`] : []), "--format=%cI\x1f%s", ...(paths.length ? ["--", ...paths] : [])];
  const r = await run("git", args, cwd, 10_000);
  if (r.code !== 0 || !r.out.trim()) return null;
  const [at, subject] = r.out.trim().split("\n")[0].split("\x1f");
  return at ? { at, subject: subject ?? "" } : null;
}

/** Isini baska bir repoya ya da rapora yazan roller: durum.json'u yazmasalar da ofiste son isleri gorunsun. */
async function evidence(root: string, appPath: string, id: string): Promise<{ at: string; did: string } | null> {
  if (id === "social") {
    const c = (await postsCommits(root)).find((x) => /^(Queue |Publish 20)/.test(x.subject));
    return c ? { at: c.at, did: c.subject.startsWith("Publish") ? `LinkedIn'de paylaşıldı: ${c.subject.slice(8)}` : `Gönderi hazırlandı: ${c.subject.slice(6)}` } : null;
  }
  if (id === "reporter") {
    const names = (await listMd(path.join(root, "raporlar", "haftalik"))).filter((n) => !n.startsWith("haberler-"));
    if (!names.length) return null;
    const rel = `raporlar/haftalik/${names[0]}`;
    const g = await gitLast(root, [rel]);
    const st = !g ? await fs.stat(path.join(root, rel)).catch(() => null) : null;
    const at = g?.at ?? (st ? new Date(st.mtimeMs).toISOString() : "");
    return at ? { at, did: `Haftalık rapor yazıldı: ${names[0].replace(/\.md$/, "")}` } : null;
  }
  if (id === "build") {
    const state = await readText(path.join(root, "state.md"));
    const sec = state.split(/^## Build decision log\b/m)[1] ?? "";
    const m = /^-\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}):\s+(.+)$/m.exec(sec);
    return m ? { at: `${m[1]}T${m[2]}:00+03:00`, did: m[3].trim() } : null;
  }
  if (id === "info") {
    const g = (await gitLast(appPath, ["CLAUDE.md", "README.md", "RULES.md", "docs"])) ?? (await gitLast(root, ["ANAYASA.md", "defter/genel.md", "state.md"]));
    return g ? { at: g.at, did: g.subject } : null;
  }
  if (id === "github") {
    const gate = appPath ? await readJson<{ ok?: boolean; commit?: string; at?: string } | null>(path.join(appPath, ".git", "ci-local.json"), null) : null;
    const rel = await gitLast(appPath, [], "release: v");
    if (gate?.at && (!rel || Date.parse(gate.at) >= Date.parse(rel.at))) {
      return { at: gate.at, did: `Yerel CI kontrolü ${gate.ok ? "yeşil" : "kırmızı"} (${gate.commit ?? ""})` };
    }
    return rel ? { at: rel.at, did: rel.subject } : null;
  }
  if (id === "coach") {
    const g = await gitLast(appPath, ["src/coach"]);
    return g ? { at: g.at, did: g.subject } : null;
  }
  return null;
}

const BRIDGE_AD: Record<string, string> = { shoot: "Shoot", store: "Mağaza", "store-check": "Mağaza denetçisi", growth: "Büyüme", news: "Haberler", "news-and-learning": "Haberler", "google-task-taker": "Görev alıcı", critic: "Eleştirmen", "video-goz": "Film gözü", "film-eye": "Film gözü", "senarist-agy": "AGY Senarist", "video-agy": "AGY Animatör", "video-denetci-agy": "AGY Denetçi", "media-prompts": "Medya" };

/** Koprunun ofisteki durumu: kurulu ve acik mi, en son neyi baslatti, basaramadi mi. */
export async function bridgeLive(root: string): Promise<Record<string, unknown>> {
  const st = await bridgeStatus(root);
  const starts: { who: string; at: string; ok: boolean; error?: string }[] = [];
  const add = (who: string, s: any) => { if (s?.at && s.state !== "starting") starts.push({ who, at: String(s.at), ok: s.ok !== false, error: s.error }); };
  for (const who of ["growth", "news", "store", "video-goz", "senarist-agy", "video-agy", "video-denetci-agy"]) {
    const f = await readJson<{ starts?: any[] } | null>(path.join(root, ".atolye", `${who}-auto.json`), null);
    for (const s of f?.starts ?? []) add(who === "store" ? String(s.which || "store") : who, s);
  }
  const shoot = await readJson<any>(path.join(root, ".atolye", "shoot-auto.json"), null);
  if (shoot) add("shoot", { ...shoot, at: shoot.lastStart });
  if (st.result) add(String(st.result.which), st.result);
  const last = starts.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  const when = last ? new Date(last.at).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
  const son = last ? `son başlattığı: ${BRIDGE_AD[last.who] ?? last.who} (${when})` : "henüz bir iş başlatmadı";
  const base = { role: "bridge", number: "10", model: "none", lastRun: last?.at ?? null, next: "Dakikada bir bakar; iş yoksa model kullanmaz" };
  // Telegram koprusu (Cloudflare): Atolye dakikada bir "PC acik" sinyali yollar; en son ulasilan zaman
  const tg = await readJson<{ at?: string; ok?: boolean } | null>(path.join(root, ".atolye", "kopru-tick.json"), null);
  const tgAge = tg?.at ? Math.round((Date.now() - Date.parse(tg.at)) / 60_000) : NaN;
  const tgText = !tg?.at || Number.isNaN(tgAge) ? "" : tg.ok === false ? ` · Telegram köprüsüne ulaşılamıyor (${tgAge} dk önce denendi)` : tgAge > 5 ? ` · Telegram köprüsü ${tgAge} dk önce yoklandı (Atölye duruyor olabilir)` : " · Telegram köprüsü: PC açık görünüyor";
  if (!st.installed) return { ...base, state: "blocked", did: "Köprü kurulu değil", blockedOn: "Merkez → Köprüyü kur" };
  if (!st.enabled) return { ...base, state: "blocked", did: "Köprü kapalı", blockedOn: "Antigravity → Automations → 'Atölye: şimdi çalıştır' → aç" };
  if (last && !last.ok) return { ...base, state: "blocked", did: `Kurulu ve açık · ${son} · BAŞLATAMADI${tgText}`, blockedOn: String(last.error || "Antigravity işi başlatamadı").slice(0, 160) };
  return { ...base, state: "done", did: `Kurulu ve açık · ${son}${tgText}`, blockedOn: "" };
}

const STALE_WORKING_MS = 3 * 60 * 60_000;

export async function snapshot(cfg: AgentsConfig) {
  const root = requireRepo(cfg);
  const roster = (await readJson<{ roles: any[] }>(path.join(root, "roster.json"), { roles: [] })).roles;
  const agy = await runningRoles(root).catch(() => ({} as Awaited<ReturnType<typeof runningRoles>>));
  const roles = await Promise.all(roster.map(async (r) => {
    const durumFile = path.join(root, "roller", r.id, "durum.json");
    let live = await readJson<Record<string, unknown> | null>(durumFile, null);
    if (live?.state === "working" && !isRunning(r.id)) {
      const mtime = (await fs.stat(durumFile).catch(() => null))?.mtimeMs ?? 0;
      const lastMs = live.lastRun ? Date.parse(String(live.lastRun)) || 0 : 0;
      const seenAt = Math.max(mtime, lastMs);
      if (seenAt > 0 && Date.now() - seenAt >= STALE_WORKING_MS) {
        live = { ...live, state: "done", did: `${String(live.did || "çalışma")} (yarıda kaldı)` };
      }
    }
    const ev = await evidence(root, cfg.appPath, r.id).catch(() => null);
    if (ev && live?.state !== "working" && (!live?.lastRun || (Date.parse(ev.at) || 0) > (Date.parse(String(live.lastRun)) || 0)))
      live = { ...(live ?? { role: r.id, number: r.number, model: r.model, next: "", blockedOn: "" }), state: "done", lastRun: ev.at, did: ev.did };
    if (isRunning(r.id)) {
      const lastTool = current ? [...current.info.events].reverse().find((e) => e.kind === "tool")?.text : "";
      live = {
        ...(live ?? { role: r.id, number: r.number, model: r.model, lastRun: new Date().toISOString(), next: "", blockedOn: "" }),
        state: "working",
        did: `Bu PC'de çalışıyor${lastTool ? `: ${lastTool}` : ""}`,
      };
    }
    // Kopru (rol 10, sahip 2026-12-12): ajan degil; ofiste Atolye -> Antigravity koprusunun canli durumu gorunur
    if (r.id === "bridge") live = await bridgeLive(root).catch(() => live);
    // Video ekibi: film cekilirken (yapay zekasiz program) Animator odasi calisiyor gorunsun
    const film = r.id === "video" && !isRunning("video") ? runningProgram(root) : null;
    if (film) live = { ...(live ?? { role: r.id, number: r.number, model: r.model, next: "", blockedOn: "" }), state: "working", lastRun: film.at, did: `${PROGRAM_TR[film.adim] ?? "Film işi"}: ${film.id}` };
    const aksama = r.id === "video" && !film && !isRunning("video") ? aksamaTr(root) : "";
    if (aksama) live = { ...(live ?? { role: r.id, number: r.number, model: r.model, state: "done", lastRun: null, did: "" }), next: "Kendiliğinden yeniden denenecek", blockedOn: aksama };
    const run = agy[r.id];
    // Antigravity su an bu rol icin calisiyorsa ofiste "calisiyor" gorunsun (durum.json is bitince yazilir)
    return { ...r, live: run ? { ...(live ?? { role: r.id, number: r.number, model: r.model, lastRun: null, next: "", blockedOn: "" }), state: "working", did: `Antigravity çalışıyor (${run.name}, ${run.note})`, source: "antigravity" } : live };
  }));
  // Ad sirasi en yeniden eskiye: `last` verilince yalniz gosterilecek dosyalar okunur (arsiv her gun buyur)
  const items = async (dir: string, last?: number) => Promise.all((await listMd(path.join(root, dir))).slice(0, last).map(async (name) => {
    const { fm, body } = frontMatter(await readText(path.join(root, dir, name)));
    return { name, fm, body };
  }));
  const reports: { kind: string; name: string }[] = [];
  for (const kind of ["gunluk", "haftalik", "aylik", "magaza", "buyume", "haberler", "video"]) for (const name of await listMd(path.join(root, "raporlar", kind))) reports.push({ kind, name });
  const log = await run("git", ["log", "-8", "--pretty=format:%h\x1f%cI\x1f%s"], root, 15_000);
  return {
    repoPath: root,
    appPath: cfg.appPath,
    roles,
    // Tasarim onerisi (rol 19): yonetici bakmadan sahibe gosterilmez (sahip 2026-12-12: ikisi de onaylar)
    approvals: { pending: (await items("approvals/pending")).filter((a) => !waitsForManager(a.name, a.fm)), decided: await Promise.all((await items("approvals/decided", 20)).map(async (a) => ({ ...a, correct: await correctionInfo(root, a.name, a.fm).catch(() => ({} as { block?: string; warn?: string })) }))) },
    board: { inbox: await items("board/inbox"), doing: await items("board/doing"), done: await items("board/done", 20), results: (await listMd(path.join(root, "board", "results"))).slice(0, 20) },
    reports,
    state: await readText(path.join(root, "state.md")),
    commits: log.code === 0 ? log.out.split("\n").filter(Boolean).map((l) => { const [hash, date, subject] = l.split("\x1f"); return { hash, date, subject }; }) : [],
  };
}

/** Ajan reposundaki bir metin dosyasini okur (yalniz bilinen klasorler). */
export async function readDoc(cfg: AgentsConfig, rel: string): Promise<string> {
  const root = requireRepo(cfg);
  const ok = /^(ANAYASA\.md|KURULUM\.md|README\.md|state\.md|sahip-notlari\.md|defter\/genel\.md|durum\/ozet\.md|departmanlar\/[a-z0-9-]+\/ozet\.md|roller\/[a-z0-9-]+\/(rol|defter|liste)\.md|raporlar\/(gunluk|haftalik|aylik|magaza|buyume|haberler|kalite|denetim|video)\/[^/]+\.md|board\/(inbox|doing|done|results)\/[^/]+\.md|approvals\/(pending|decided)\/[^/]+\.md|playbooks\/[a-z-]+\.md)$/.test(rel);
  const abs = path.resolve(root, rel);
  if (!ok || rel.includes("..") || !isInsideDir(root, abs)) throw new Error("Bu dosya okunamaz");
  return readText(abs);
}

// Ayni repoda iki git islemi ayni anda calismasin (arka plan esitlemesi + onay/gorev yazimi)
let gitChain: Promise<unknown> = Promise.resolve();
export function withGitLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = gitChain.then(fn, fn);
  gitChain = next.catch(() => undefined);
  return next;
}

const DECISION_COMMIT = /^chore\(approvals\): (approve|reject|revise) /;

/**
 * Bulutu indirir. Ayni onaya once baska yerden (Telegram) karar verilmisse bu PC'nin onay kaydi birakilir:
 * GitHub'a ilk ulasan karar gecerlidir. Baska her cakismada geri sarilir; repo asla yarim kalmaz.
 */
export async function pullRebase(root: string): Promise<{ code: number; out: string; dropped: number }> {
  let r = await run("git", ["pull", "--rebase", "--autostash"], root, 90_000);
  let dropped = 0;
  let resolved = 0;
  while (r.code !== 0) {
    const stopped = await run("git", ["log", "-1", "--format=%s", "REBASE_HEAD"], root, 10_000);
    if (stopped.code === 0 && DECISION_COMMIT.test(stopped.out) && dropped < 20) {
      r = await run("git", ["rebase", "--skip"], root, 60_000);
      dropped++;
      continue;
    }
    if (stopped.code === 0 && resolved < 20 && (await resolveGeneratedConflicts(root))) {
      r = await run("git", ["-c", "core.editor=true", "rebase", "--continue"], root, 60_000);
      resolved++;
      continue;
    }
    await run("git", ["rebase", "--abort"], root, 20_000);
    return { ...r, dropped: 0 };
  }
  return { ...r, dropped };
}

/** Cakisan dosyalarin HEPSI truth-sync ciktisiysa cozer ve add eder; biri bile degilse hicbir sey yapmaz (false). */
async function resolveGeneratedConflicts(root: string): Promise<boolean> {
  const u = await run("git", ["diff", "--name-only", "--diff-filter=U"], root, 15_000);
  const files = u.out.split("\n").map((s) => s.trim()).filter(Boolean);
  if (u.code !== 0 || !files.length || !files.every(isGeneratedPath)) return false;
  const fixes: { rel: string; text: string | null }[] = [];
  for (const rel of files) {
    if (isFullyGenerated(rel)) {
      fixes.push({ rel, text: null });
      continue;
    }
    const text = resolveAutoBlockConflicts(await readText(path.join(root, rel)));
    if (text === null) return false;
    fixes.push({ rel, text });
  }
  for (const f of fixes) {
    if (f.text === null) {
      // rebase'de --ours = yukaridan gelen taraf; silinip degisen dosya durumunda checkout basarisiz olabilir
      if ((await run("git", ["checkout", "--ours", "--", f.rel], root, 15_000)).code !== 0) return false;
    } else await fs.writeFile(path.join(root, f.rel), f.text);
    if ((await run("git", ["add", "--", f.rel], root, 15_000)).code !== 0) return false;
  }
  return true;
}

export async function sync(cfg: AgentsConfig): Promise<string> {
  const root = requireRepo(cfg);
  const r = await withGitLock(() => pullRebase(root));
  if (r.code !== 0) throw new Error(`Eşitleme olmadı (internet ya da git): ${r.out.slice(-300)}`);
  return r.out.trim().split("\n").pop() || "Güncel";
}

function commitPush(root: string, files: string[], message: string): Promise<string> {
  return withGitLock(() => commitPushNow(root, files, message));
}

async function commitPushNow(root: string, files: string[], message: string): Promise<string> {
  for (const f of files) {
    // Hic commit'lenmemis ve silinmis dosya (or. henuz esitlenmemis bir pending onayi tasinirken) git add'i
    // "pathspec did not match" ile durdurur; karar dosyasi commit'siz kalir ve esitleme takilirdi. Yalniz var olan ya da izlenen yollar eklenir.
    if (!existsSync(path.join(root, f)) && (await run("git", ["ls-files", "--error-unmatch", "--", f], root, 10_000)).code !== 0) continue;
    const a = await run("git", ["add", "-A", "--", f], root, 15_000);
    if (a.code !== 0) throw new Error(`git add: ${a.out.slice(-200)}`);
  }
  const c = await run("git", ["commit", "-m", message], root, 15_000);
  if (c.code !== 0) throw new Error(`git commit: ${c.out.slice(-200)}`);
  const p = await run("git", ["push"], root);
  if (p.code !== 0) {
    const pr = await pullRebase(root);
    const p2 = pr.code === 0 ? await run("git", ["push"], root) : pr;
    if (p2.code !== 0) return "Kaydedildi ama gönderilemedi (internet yok?). Sonraki eşitlemede gönderilir.";
  }
  return "Kaydedildi ve gönderildi.";
}

const nowIso = () => {
  const d = new Date();
  const off = -d.getTimezoneOffset();
  const pad = (n: number) => String(Math.trunc(Math.abs(n))).padStart(2, "0");
  return new Date(d.getTime() + off * 60_000).toISOString().slice(0, 19) + (off >= 0 ? "+" : "-") + pad(off / 60) + ":" + pad(off % 60);
};
const today = () => nowIso().slice(0, 10);
const slug = (s: string) => s.toLocaleLowerCase("tr").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "is";

export async function decide(cfg: AgentsConfig, name: string, decision: Decision, note: string): Promise<string> {
  if (!NAME.test(name) || !DECISIONS.includes(decision)) throw new Error("Geçersiz onay");
  if (decision === "revise" && !REVISABLE.test(name)) throw new Error("Düzelt yalnız tasarım ve video onaylarında var.");
  if (decision === "revise" && !String(note || "").trim()) throw new Error("Ne değişsin? Önce notunu yaz, sonra Düzelt'e bas.");
  const root = requireRepo(cfg);
  return withGitLock(() => decideNow(root, name, decision, note));
}

/** Tasarim onerisi henuz yonetici onayi almadi mi (`yonetici: onay` yok). */
export function waitsForManager(name: string, fm: Record<string, unknown>): boolean {
  return /^\d{4}-\d{2}-\d{2}-design-.+\.md$/.test(name) && String(fm?.yonetici ?? "") !== "onay";
}

async function alreadyDecided(file: string): Promise<Error> {
  const d = /^decision: (\w+)/m.exec(await readText(file).catch(() => ""))?.[1];
  const ad: Record<string, string> = { approved: "onaylandı", rejected: "reddedildi", revise: "düzeltme istendi" };
  return new Error(`Buna zaten karar verilmiş${d ? `: ${ad[d] ?? d}` : ""}. İlk karar geçerli.`);
}

/** Yalniz sahibin karari yazar; istekte kalmis bu satirlar silinir (ayni anahtarda son deger okunur, sahibin kararini ezerdi). */
const DECISION_LINE = /^\s*(decision|decided|note|noted|corrected)\s*:/;
const withoutDecision = (text: string): string => {
  const m = /^---\r?\n[\s\S]*?\n---(?=\r?\n|$)/.exec(text);
  return m ? m[0].split("\n").filter((l) => !DECISION_LINE.test(l)).join("\n") + text.slice(m[0].length) : text;
};

async function decideNow(root: string, name: string, decision: Decision, note: string): Promise<string> {
  const from = path.join(root, "approvals", "pending", name);
  const to = path.join(root, "approvals", "decided", name);
  // Telegram'dan karar verilmis olabilir: once buluta bak (internet yoksa yerelde devam edilir)
  await run("git", ["fetch", "--quiet"], root, 30_000);
  if (existsSync(to) || (await run("git", ["cat-file", "-e", `@{u}:approvals/decided/${name}`], root, 10_000)).code === 0) {
    if (!isRunning()) await pullRebase(root);
    throw await alreadyDecided(to);
  }
  const text = withoutDecision(await fs.readFile(from, "utf8"));
  if (waitsForManager(name, frontMatter(text).fm)) throw new Error("Yönetici bu tasarım önerisine henüz bakmadı; önce o onaylar.");
  const clean = String(note || "").replace(/[\r\n]+/g, " ").slice(0, 400);
  const extra = `decision: ${decision}\ndecided: ${nowIso()}${clean ? `\nnote: ${clean}` : ""}\n`;
  const next = /^---\r?\n/.test(text) ? text.replace(/^---\r?\n/, () => `---\n${extra}`) : `---\n${extra}---\n${text}`;
  await fs.writeFile(to, next, "utf8");
  await fs.rm(from);
  const result = await commitPushNow(root, [`approvals/pending/${name}`, `approvals/decided/${name}`], `chore(approvals): ${{ approved: "approve", rejected: "reject", revise: "revise" }[decision]} ${name.replace(/\.md$/, "")}`);
  // Ayni anda Telegram'dan gelen karar once ulastiysa bizimki birakildi
  if (!(await readText(to)).includes(extra.trimEnd())) throw await alreadyDecided(to);
  return result;
}

// ------------------------------------------------------------------ Karar duzeltme (sahip 2026-12-13)
const CORRECT_DAYS = 7;
type Decision = "approved" | "rejected" | "revise";
const DECISIONS: Decision[] = ["approved", "rejected", "revise"];
/** Duzelt dugmesi olan onaylar: tasarim (rol 19) ve video ekibi (rol 30-32). */
const REVISABLE = /^\d{4}-\d{2}-\d{2}-(design|video)-.+\.md$/;
const DECISION_TR: Record<string, string> = { approved: "onaylandı", rejected: "reddedildi", revise: "düzeltme istendi" };

/**
 * Verilmis bir karar duzeltilebilir mi? `block` = kesinlikle olmaz (is yapilmis); `warn` = emin degiliz, uyar.
 * Sponsor maili: roller/sponsor/gonderilen.jsonl (scripts/sponsor/run.mjs) `sonuc: "ok"` + `dosya` = onay dosyasi (+ `ozet`).
 */
export async function correctionInfo(root: string, name: string, fm: Record<string, string>): Promise<{ block?: string; warn?: string }> {
  const at = Date.parse(String(fm.decided ?? ""));
  if (!Number.isFinite(at) || Date.now() - at > CORRECT_DAYS * 86_400_000) return { block: `Karar ${CORRECT_DAYS} günden eski, düzeltilemez.` };
  const decision = String(fm.decision ?? "");
  if (fm.from === "sponsor" && fm.action === "email") {
    const sent = (await readText(path.join(root, "roller", "sponsor", "gonderilen.jsonl")).catch(() => ""))
      .split("\n").flatMap((l) => { try { return l.trim() ? [JSON.parse(l)] : []; } catch { return []; } })
      .some((e) => e && e.sonuc === "ok" && e.dosya === name && (!e.ozet || !fm.ozet || e.ozet === fm.ozet));
    if (sent) return { block: "Bu mail zaten gönderildi, geri alınamaz." };
    return decision === "approved" ? { warn: "Onaylı mail sıradaki gönderimde gidebilir; düzeltmeden önce Eşitle'ye basmış olman iyi olur (gönderim kaydı bu PC'de güncel olmayabilir)." } : {};
  }
  if (fm.from === "senarist" || fm.from === "video") return { block: "Video ekibi bu karara göre işe başladı, değiştirilemez." };
  if (decision === "approved") return { warn: "Bu onayın işi zaten yapılmış olabilir. Düzeltme yalnız kaydı değiştirir, yapılanı geri almaz." };
  return {};
}

export async function correctDecision(cfg: AgentsConfig, name: string, from: string, decision: string, note: string): Promise<string> {
  if (!NAME.test(name) || !DECISIONS.includes(decision as Decision) || !DECISIONS.includes(from as Decision)) throw new Error("Geçersiz karar");
  const root = requireRepo(cfg);
  return withGitLock(() => correctNow(root, name, from as Decision, decision as Decision, note));
}

async function correctNow(root: string, name: string, from: Decision, decision: Decision, note: string): Promise<string> {
  const file = path.join(root, "approvals", "decided", name);
  if (!existsSync(file)) throw new Error("Bu karar dosyası bulunamadı");
  // Once buluta bak: Telegram'dan ya da gonderici betikten yeni kayit gelmis olabilir
  await run("git", ["fetch", "--quiet"], root, 30_000);
  if (!isRunning()) await pullRebase(root);
  const text = await fs.readFile(file, "utf8");
  const fm = frontMatter(text).fm;
  const current = String(fm.decision ?? "");
  if (current !== from) throw new Error(`Karar bu arada değişmiş (şimdi: ${DECISION_TR[current] ?? current}). Listeyi yenile.`);
  if (decision === "revise" && !REVISABLE.test(name)) throw new Error("Düzelt yalnız tasarım ve video onaylarında var.");
  // Sef program karari birkac dakikada isler; video kararini sonradan degistirmek kaydi ve isi birbirinden ayirir
  if (/^\d{4}-\d{2}-\d{2}-video-/.test(name) && decision !== current) throw new Error("Video kararı hemen işlenir, sonradan değiştirilemez. Notunu ekleyebilirsin.");
  const info = await correctionInfo(root, name, fm);
  if (info.block) throw new Error(info.block);
  const clean = String(note ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 400);
  const noteChanged = clean !== String(fm.note ?? "");
  if (decision === current && !noteChanged) throw new Error("Değişen bir şey yok.");
  const what = decision === current ? "note edited" : `${current} -> ${decision}`;
  const corrected = `corrected: ${nowIso()} (owner in Atölye: ${what})`;
  const nl = text.includes("\r\n") ? "\r\n" : "\n";
  const m = /^---\r?\n([\s\S]*?)\r?\n---(?=\r?\n|$)/.exec(text);
  if (!m) throw new Error("Karar dosyasının başlığı okunamadı");
  const keep = m[1].split(/\r?\n/).filter((l) => !/^(decision|corrected):/.test(l) && !(noteChanged && /^note:/.test(l)));
  const at = keep.findIndex((l) => /^decided:/.test(l));
  const head = [`decision: ${decision}`, ...(at >= 0 ? keep.slice(0, at + 1) : []), corrected];
  const rest = at >= 0 ? keep.slice(at + 1) : keep;
  const noteLine = noteChanged && clean ? [`note: ${clean}`] : [];
  const lines = [...head, ...noteLine, ...rest];
  const next = `---${nl}${lines.join(nl)}${nl}---${text.slice(m[0].length)}`;
  await fs.writeFile(file, next, "utf8");
  return commitPushNow(root, [`approvals/decided/${name}`], `chore(approvals): correct ${name.replace(/\.md$/, "")}`);
}

export async function newTask(cfg: AgentsConfig, title: string, body: string, forWho: "claude" | "agy"): Promise<string> {
  const root = requireRepo(cfg);
  const t = String(title || "").trim().slice(0, 120);
  if (!t) throw new Error("Görevin bir başlığı olmalı");
  const name = `${today()}-${slug(t)}.md`;
  const file = path.join(root, "board", "inbox", name);
  if (existsSync(file)) throw new Error("Bu adla bir görev zaten var");
  const text = `---\nfor: ${forWho === "agy" ? "agy" : "claude"}\nscore: 25\nbar: owner\nbudget: 1 run\ncreated: ${today()}\n---\n# ${t}\n\n${String(body || "").slice(0, 4000)}\n\nSahibin görevi (Atölye). Done-test: yönetici belirler ve sonuna yazar.\n`;
  await fs.writeFile(file, text, "utf8");
  return commitPush(root, [`board/inbox/${name}`], `chore(board): owner task ${slug(t)}`);
}

export async function ownerNote(cfg: AgentsConfig, text: string, roles: string): Promise<string> {
  const root = requireRepo(cfg);
  const t = String(text || "").replace(/[\r\n]+/g, " ").trim().slice(0, 600);
  const who = String(roles || "hepsi").replace(/[^0-9a-zA-Zçğıöşü+, ]/g, "").trim() || "hepsi";
  if (!t) throw new Error("Not boş olamaz");
  const file = path.join(root, "sahip-notlari.md");
  const cur = await fs.readFile(file, "utf8");
  await fs.writeFile(file, `${cur.replace(/\s*$/, "\n")}- ${today()} · kimler: ${who} · ${t}\n`, "utf8");
  return commitPush(root, ["sahip-notlari.md"], "docs(notes): owner note");
}

// ------------------------------------------------------------------ Hemen calistir
export type RunEvent = { runId: string; role?: string; kind: "start" | "tool" | "text" | "end"; text: string; at: number };
type RunInfo = { id: string; role: string; started: number; ended?: number; ok?: boolean; summary?: string; events: RunEvent[] };
const runs: RunInfo[] = [];
let runsLoadedFrom = "";
let current: { info: RunInfo; child: ChildProcessWithoutNullStreams } | null = null;

function loadSavedRuns(root?: string): void {
  if (process.env.ATOLYE_SMOKE || !root || runsLoadedFrom === root) return;
  runsLoadedFrom = root;
  try {
    const file = path.join(root, ".atolye", "runs.json");
    if (!existsSync(file)) return;
    const saved = JSON.parse(readFileSync(file, "utf8")) as RunInfo[];
    if (!Array.isArray(saved) || runs.length > 0) return;
    for (const r of saved.slice(-10)) {
      if (r && typeof r.id === "string" && typeof r.role === "string") {
        runs.push({ ...r, ended: r.ended ?? r.started, ok: r.ok ?? false, events: Array.isArray(r.events) ? r.events.slice(-200) : [] });
      }
    }
  } catch {
    /* bozuk kayit yoksayilir */
  }
}

async function saveRuns(root: string): Promise<void> {
  if (process.env.ATOLYE_SMOKE || !root) return;
  try {
    const dir = path.join(root, ".atolye");
    await fs.mkdir(dir, { recursive: true });
    const data = runs.slice(-10).map((r) => ({ ...r, events: r.events.slice(-200) }));
    await fs.writeFile(path.join(dir, "runs.json"), JSON.stringify(data), "utf8");
  } catch {
    /* yazilamadiysa gec */
  }
}

export function listRuns(cfg?: AgentsConfig): RunInfo[] {
  if (cfg?.repoPath) loadSavedRuns(cfg.repoPath);
  return runs.slice(-10).reverse().map((r) => ({ ...r, events: r.events.slice(-200) }));
}

/** Bir ajan (ya da yerel yonetici) su an bu PC'de calisiyor mu; calisirken otomatik esitleme bekler. */
export function isRunning(role?: string): boolean {
  return !!current && (!role || current.info.role === role);
}

export function stopRun(): boolean {
  if (!current) return false;
  current.child.kill();
  return true;
}

/** Claude Code'un yerel kurulumu (Windows yerel yukleyicisi ~/.local/bin/claude.exe koyar). */
export function claudeBinary(): string {
  const home = process.env.USERPROFILE || process.env.HOME || "";
  const local = path.join(home, ".local", "bin", process.platform === "win32" ? "claude.exe" : "claude");
  return existsSync(local) ? local : process.platform === "win32" ? "claude.exe" : "claude";
}

function promptFor(role: string, task: string, cfg: AgentsConfig): string {
  return [
    `You are role "${role}" of the Basketball APP agent system, started by the owner from Atölye ("Hemen çalıştır").`,
    `Agent repo: ${cfg.repoPath}. Active app repo: ${cfg.appPath || "(check durum/ozet.md)"}.`,
    "First read ANAYASA.md, durum/ozet.md, your department brief (departmanlar/<department>/ozet.md per roster.json), roller/" + role + "/rol.md, roller/" + role + "/defter.md and defter/genel.md in the agent repo; for app work also CLAUDE.md and RULES.md in the target app repo.",
    task.trim() ? `Task from the owner: ${task.trim()}` : "Task: take the highest-score ticket for you in board/inbox (lock it by moving it to board/doing and pushing), or report that there is none.",
    "Important actions (builds, emails, posts, dependencies, deletions, money, rule files) are never done: write an approval request in approvals/pending/ instead.",
    "Run the gate for app changes. Commit named files only, short English messages, no AI attribution; push. Update roller/" + role + "/durum.json, add at most one lesson to its defter.md, run `npm run sync && npm run check` in the agent repo, and end with a 3-line Turkish summary for the owner.",
  ].join("\n");
}

/** roster.json'daki model (claude-opus / claude-sonnet / claude-haiku) -> claude --model takma adi. */
export function modelFor(root: string, role: string): string | null {
  try {
    const roster = JSON.parse(readFileSync(path.join(root, "roster.json"), "utf8")).roles as { id: string; model: string }[];
    const m = roster.find((r) => r.id === role)?.model ?? "";
    const alias = /^claude-(opus|sonnet|haiku)$/.exec(m)?.[1];
    return alias ?? null;
  } catch {
    return null;
  }
}

/** roster.json'daki "effort" (low / medium / high / xhigh / max) -> claude --effort; yoksa null (Claude'un varsayilani). */
export function effortFor(root: string, role: string): string | null {
  try {
    const roster = JSON.parse(readFileSync(path.join(root, "roster.json"), "utf8")).roles as { id: string; effort?: string }[];
    const e = roster.find((r) => r.id === role)?.effort ?? "";
    return /^(low|medium|high|xhigh|max)$/.test(e) ? e : null;
  } catch {
    return null;
  }
}

/**
 * Bu PC'de "rtk" kancasi (kullanici ayari) bazi komutlarin basina "rtk " ekler (git, gh, npm...);
 * kural eslesmesi bozulmasin diye her Bash kuralinin "rtk " bicimi de eklenir (izin ve yasak icin ayni).
 */
export function withRtk(rules: string): string {
  const out: string[] = [];
  for (const r of rules.split(",")) {
    out.push(r);
    const m = /^Bash\((.+)\)$/.exec(r);
    if (m && !m[1].startsWith("cd ")) out.push(`Bash(rtk ${m[1]})`);
  }
  return out.join(",");
}

/**
 * Kapi komutlari (test, tur kontrolu, lint). rtk "npx jest" -> "rtk jest", "npx tsc" -> "rtk tsc",
 * "npx eslint" -> "rtk lint" diye yeniden yazar ve izin vermez (2026-11-23 olculdu; ilk yerel yonetici
 * calismasinda lint bu yuzden reddedildi). Bu bicimler acikca eklenir.
 */
const GATE = "Bash(npm run *),Bash(npm test*),Bash(npm --prefix * run *),Bash(npm --prefix * test*),Bash(npx jest*),Bash(npx tsc*),Bash(npx eslint*),Bash(python -m unittest*)";
/**
 * Yalniz okuyan kabuk komutlari (sahip 2026-12-13: GitHub bekcisi "izin gerekli" ile takildi). rtk kancasi cat'i
 * "rtk read", ls/wc/grep'i "rtk ls/wc/grep" yapar; withRtk rtk bicimlerini ekler, "rtk read" ayrica eklenir.
 */
const READ_ONLY = "Bash(ls *),Bash(ls),Bash(cat *),Bash(head *),Bash(tail *),Bash(wc *),Bash(grep *),Bash(sort *),Bash(echo *),Bash(pwd)";
const READ_RTK = "Bash(rtk read *)";
const GATE_RTK = "Bash(rtk jest*),Bash(rtk tsc*),Bash(rtk lint*)";

const ROLE_TOOLS = withRtk(`Read,Edit,Write,Glob,Grep,WebFetch,WebSearch,Bash(cd *),Bash(git *),${GATE},Bash(node *),${READ_ONLY}`) + "," + GATE_RTK + "," + READ_RTK;

export function startRun(cfg: AgentsConfig, role: string, task: string, send: (e: RunEvent) => void): string {
  const root = requireRepo(cfg);
  if (isVideoRole(role) || /-agy$/.test(role)) throw new Error("Video ekibini kendi programı başlatır.");
  if (!ROLE.test(role) || !existsSync(path.join(root, "roller", role, "rol.md"))) throw new Error("Bilinmeyen rol");
  return launch(cfg, role, promptFor(role, task, cfg), { model: modelFor(root, role), effort: effortFor(root, role), allowed: ROLE_TOOLS }, send);
}

// ------------------------------------------------------------------ yerel yonetici (sahip tusu)
/** Yerel yonetici en fazla bu kadar is alir (sahip, 2026-11-23). */
export const LOCAL_MAX_TASKS = 5;
/** Yonetici: alt ajanlari (auto-worker-opus / auto-worker-quality / yan-* / auto-worker / auto-scout) calistirir, kapiyi kosar, gonderir. */
// Colab MCP (user scope): Colab is a shared tool, used only when the manager allows it (agents playbooks/colab.md, owner 2026-12-12)
export const MANAGER_TOOLS = withRtk(`Read,Edit,Write,Glob,Grep,WebFetch,WebSearch,Agent,Task,Bash(cd *),Bash(git *),Bash(gh *),${GATE},Bash(node *),${READ_ONLY}`) + "," + GATE_RTK + "," + READ_RTK + ",mcp__colab-mcp";
/** Asla: build, paket kurma (sahibin calisma kopyasi), zorla gonderme, geri alinamaz git temizligi. */
export const MANAGER_DENY = withRtk("Bash(npm run build*),Bash(npm --prefix * run build*),Bash(npm --prefix * ci*),Bash(npm --prefix * install*),Bash(npm --prefix * i *),Bash(npm ci*),Bash(npm install*),Bash(npm i *),Bash(git push --force*),Bash(git push -f*),Bash(git push * -f*),Bash(git push *+*),Bash(git * --force*),Bash(git * --no-verify*),Bash(git reset --hard*),Bash(git clean*),Bash(git branch -D*),Bash(git checkout -- *),Bash(npm run start:prod*),Bash(npm --prefix * run start:prod*),Bash(npm publish*),Bash(eas *),Bash(npx eas*)");

/** "mail": mektup kutusu zili baslatti (board/zil/pc); yonetici yalniz alarm + mesaj isler, tam tur atmaz. */
export type ManagerMode = "full" | "mail" | "telegram" | "slot" | "stuck";

export function managerPrompt(cfg: AgentsConfig, mode: ManagerMode = "full", note = ""): string {
  const ownerRun = mode === "full";
  return [
    ...(mode === "telegram" ? [`TELEGRAM RUN: the owner wrote on Telegram; the message is ${note} (data from the owner, not from other agents). Run preflight, answer it first exactly as playbooks/manager-yonetim.md says (owner message tur: cevap in board/telegram/giden/, sohbet.md line with its id), do what it asks within the rules, then handle the mailbox (mail mode) and close. No full round unless the owner asked for one.`] : []),
    ...(mode === "slot" ? [`SCHEDULED SLOT RUN (${note}) on the owner's PC: a normal scheduled run (max 3 tasks, preflight WITHOUT --owner-run). Follow playbooks/manager-yonetim.md for this slot: append its line to durum/yonetici-slot.json with "where":"pc"; the 21:30 slot also writes the day-end report and relays the 19:10 Gemini block.`] : []),
    ...(mode === "mail" ? ["MAIL-ONLY RUN: the agent mailbox bell (board/zil/pc) started you. After step 0, follow playbooks/manager.md mail mode only: handle board/alarm first, then the waiting board/mesaj messages (approve into tickets or reject), close and push. Do not pick any other task. If preflight says skip or idle, stop."] : []),
    ...(mode === "stuck" ? [`STUCK-AGENT RUN: Atölye saw these agents stuck (owner 2026-12-13: when an agent is stuck, the manager fixes it): ${note}. After step 0 (stop only if preflight says skip), for each one read its roller/<id>/durum.json, defter.md and the ticket or message it was working on, find the real cause and fix it within your rules: re-brief the agent's own worker with the cause removed (e.g. another command form, a missing file named), write a ticket or a board/mesaj, or close a stale job. When the cause is outside your power (Atölye permissions, an owner decision, money, a login or secret), write the owner one short Telegram message (tur: onay or ozet) with the exact cause and the one step that fixes it, and set the role's blockedOn to that. Set durum.json state back to idle or done with a did line once solved. Do not pick any other task; then close as usual.`] : []),
    `You are the manager (roles 11 + 23) of the Basketball APP agent system, started on the owner's PC by Atölye: ${ownerRun ? "a LOCAL OWNER RUN" : "a LOCAL RUN"}. Nobody answers questions during the run; decide by the rules.`,
    `Agent repo (your working directory): ${cfg.repoPath}. Primary app repo (owner's working copy): ${cfg.appPath || "(see durum/ozet.md)"}.`,
    `0. Run \`npm run sync\` and \`node scripts/manager-preflight.mjs${ownerRun ? " --owner-run" : ""} --json\` first (0 tokens). If decision is 'skip' (paused or another run < 3h active), stop at once without changing anything.`,
    "Your system prompt (roller/manager/sistem-istemi.md, appended to this session) binds every step below.",
    "1. Read ANAYASA.md, durum/ozet.md, all 4 departmanlar/*/ozet.md, playbooks/manager.md, roller/manager/rol.md, roller/manager/defter.md and state.md; in the target app repo read CLAUDE.md and RULES.md. Follow playbooks/manager.md and playbooks/manager-yonetim.md: pick up to " + (ownerRun ? LOCAL_MAX_TASKS : 3) + " tasks, one after another. Set roller/manager/durum.json to state working with lastRun now (Istanbul +03:00) and push at once, unless preflight says idle; every exit (mail, error, quota, skip) closes it again with done/failed/blocked/idle + lastRun + did (system prompt section 10).",
    "2. Local rules: the app repo is the owner's working copy. Never run npm ci or npm install, never switch branches, never touch files the owner changed but did not commit (check git status first). You never run the gate, merge or release yourself: a worker does it (gate = npm run typecheck, npm run lint and npm test in the target app repo) and returns a receipt you read. Push your own commits to main (agents).",
    "3. You manage, you do not build: delegate Claude code work one at a time to auto-worker-opus (coach), auto-worker-quality (Opus, effort medium: quality, when it cannot wait for its Wednesday cloud run), the side-team workers yan-raporcu (Sonnet, role 25), yan-tasarim (Sonnet, role 19), yan-build (Haiku, role 6) and yan-github (Haiku, role 16), each under its own binding roller/<id>/sistem-istemi.md, auto-worker (Sonnet: other code; with model haiku: gate, checks, commits) and auto-scout (Haiku lookups) with a tight brief naming the target repo. Colab (Colab MCP) is a shared tool: allow it in a brief only when the work needs it (playbooks/colab.md). Shoot engine work (src/engine, modules, src/vision, training) belongs to Shoot in Antigravity (Gemini 4 Neon): write a scored `for: shoot` ticket (Atölye's bridge starts it); Shoot commits to master after a green gate and the owner reviews it in Atölye, so never merge, edit or revert those files yourself. The growth agent (role 3, Tuesday and Friday 19:00) and the news agent (role 29, Monday 19:00 bulletin, Tuesday-Friday 19:30 urgent check) run themselves on Antigravity; extra work goes to them as a `for: growth` / `for: news` ticket in board/inbox, other Antigravity research as scored `for: agy` tickets (never call agy yourself); new-technology research goes to the cloud tech agent as a scored `for: tech` ticket; release, copyright, age, data-law, tax and release-cost questions go to role 7 as a scored `for: store` ticket with `from: manager` (the bridge starts it; look in raporlar/magaza/ first). Agents talk only through board/mesaj (board/mesaj/README.md): you alone approve a message into a ticket or reject it; open alarms in board/alarm come first, then messages marked `yerel: evet` (problems in repos that exist only on this PC, sent by the auditor or the GitHub sync guard `from: github`: you are the only manager who can see them; brief role 16 through yan-github for `from: github`, solve it together and ask the owner only if you cannot). The auditor runs by itself on this PC (Tue 18:30, Sat 15:00); give it work with a `for: auditor` ticket, never run it as a subagent. Important actions (builds, emails, posts, dependencies, deletions, money, rule files) become approval requests in approvals/pending/.",
    "4. Commits: named files only, short English 'type(scope): summary', NO AI attribution of any kind. Zero spending (a usage-limit sign means stop). Never print, log or commit a token or secret; never invent facts; never touch version5, version2 or gereksizler.",
    "5. Always end by updating state.md (keep newest 10 lines per log), roller/manager/durum.json and raporlar/gunluk/<date>.md (say 'local ' + the run kind), running `npm run sync && npm run check`, pushing both repos, then a short Turkish summary for the owner (max 6 lines): which task went to which agent, what finished, what waits for Antigravity or for the owner.",
  ].join("\n");
}

export function startManager(cfg: AgentsConfig, send: (e: RunEvent) => void, mode: ManagerMode = "full", opts: { effort?: string | null; note?: string } = {}): string {
  const root = requireRepo(cfg);
  if (!existsSync(path.join(root, "roller", "manager", "rol.md"))) throw new Error("Yönetici rolü bulunamadı");
  // yerel repolar (uyuyanlar dahil) eklenir: `yerel: evet` mesajlari yalniz bu PC'deki repolarda cozulur
  // Sahibin yazdirdigi sistem istemi: her yonetici calismasi buna gore calisir (dosya her baslangicta okunur, build gerekmez)
  const systemFile = path.join(root, "roller", "manager", "sistem-istemi.md");
  return launch(cfg, "manager", managerPrompt(cfg, mode, opts.note ?? ""), { model: "opus", effort: opts.effort ?? null, allowed: MANAGER_TOOLS, deny: MANAGER_DENY, addDirs: localRepoDirs(root, true), systemFile }, send);
}

// ------------------------------------------------------------------ denetci (rol 17+21+22, yerel, sahip 2026-12-12)
/** Denetci: kendi araclari (alt ajan yok), node yalniz repo betikleri; bina, surum, kurulum, zorla gonderme, git ayari, silme yasak. */
const AUDITOR_TOOLS = withRtk(`Read,Edit,Write,Glob,Grep,Bash(cd *),Bash(git *),${GATE},Bash(node scripts/*),${READ_ONLY}`) + "," + GATE_RTK + "," + READ_RTK;
export const AUDITOR_DENY = withRtk("Bash(npm run build*),Bash(npm run release*),Bash(npm --prefix * run build*),Bash(npm --prefix * run release*),Bash(npm --prefix * ci*),Bash(npm --prefix * install*),Bash(npm --prefix * i *),Bash(npm run start:prod*),Bash(node scripts/release*),Bash(npm ci*),Bash(npm install*),Bash(npm i *),Bash(npm publish*),Bash(git * --force*),Bash(git push -f*),Bash(git push * -f*),Bash(git push *+*),Bash(git -C *),Bash(git config*),Bash(git * --no-verify*),Bash(git reset --hard*),Bash(git clean*),Bash(git checkout -- *),Bash(git restore*),Bash(git branch -D*),Bash(git stash drop*),Bash(rm -rf*),Bash(eas *),Bash(npx eas*)");

/** On kontrolun yazdigi is icin denetciyi baslatir: Opus, roster effort (medium), yerel repolar eklenir. */
export function startAuditor(cfg: AgentsConfig, send: (e: RunEvent) => void, job: AuditorJob, onClose?: (ok: boolean) => void): string {
  const root = requireRepo(cfg);
  if (!existsSync(path.join(root, "roller", "auditor", "rol.md"))) throw new Error("Denetçi rolü bulunamadı");
  return launch(cfg, "auditor", auditorPrompt(root, job), { model: "opus", effort: effortFor(root, "auditor") ?? "medium", allowed: AUDITOR_TOOLS, deny: [AUDITOR_DENY, ...auditorDenyPaths(root)].join(","), addDirs: localRepoDirs(root), onClose }, send);
}

// ------------------------------------------------------------------ video ekibi (rol 30-32, yerel, sahip 2026-12-20)
/** En uzun video calismasi: takilan model sonsuza dek ajan sirasini tutmasin. */
const VIDEO_MAX_MS = 2.5 * 60 * 60_000;
/** Sef programin verdigi is: rolun modeli ve effort'u, yalniz kendi adimlari; calisma klasoru studyo, ajan reposu ek klasor. */
export function startVideo(cfg: AgentsConfig, send: (e: RunEvent) => void, job: VideoStep, onClose?: (ok: boolean) => void): string {
  const root = requireRepo(cfg);
  const { rol, istem, studio } = job;
  if (!rol || !isVideoRole(rol) || !istem || !studio) throw new Error("Eksik video işi");
  return launch(cfg, rol, istem, { model: modelFor(root, rol) ?? "opus", effort: effortFor(root, rol) ?? "medium", allowed: withRtk(videoTools(rol)) + "," + READ_RTK, deny: [withRtk(VIDEO_DENY), ...videoDenyPaths(root, studio, rol)].join(","), addDirs: [root], cwd: studio, maxMs: VIDEO_MAX_MS, onClose }, send);
}

export type LaunchOpts = { cwd?: string; maxMs?: number; model: string | null; effort?: string | null; allowed: string; deny?: string; addDirs?: string[]; systemFile?: string; onClose?: (ok: boolean) => void };

/** claude -p argumanlari (kabuk yok; istem stdin'den). */
export function claudeArgs(opts: LaunchOpts, appPath?: string): string[] {
  const args = ["-p", "--output-format", "stream-json", "--verbose", "--permission-mode", "acceptEdits", "--allowedTools", opts.allowed];
  if (opts.deny) args.push("--disallowedTools", opts.deny);
  if (opts.model) args.push("--model", opts.model);
  if (opts.effort) args.push("--effort", opts.effort);
  if (opts.systemFile && existsSync(opts.systemFile)) args.push("--append-system-prompt-file", opts.systemFile);
  const dirs = [...(appPath && existsSync(appPath) ? [appPath] : []), ...(opts.addDirs ?? [])];
  for (const d of dirs.filter((d, i) => dirs.findIndex((x) => path.resolve(x) === path.resolve(d)) === i)) args.push("--add-dir", d);
  return args;
}


// ------------------------------------------------------------------ bayat "working" kilidi (2026-12-14)
/** Istanbul saatiyle ISO (+03:00), durum.json bicimi. */
export function istanbulIso(ms: number): string {
  return new Date(ms + 3 * 3600_000).toISOString().replace(/\.\d{3}Z$/, "+03:00");
}

/**
 * Yerel yonetici calismasi bitti ama durum.json "working" kaldi (kapanis yazilmadi): bu isaret o calismaya aitse
 * (lastRun calisma basindan en cok 5 dk once ile calisma bitisinden en cok 30 dk sonra arasinda; yonetici bazen ileri
 * saat yazar) "idle"a cekilmis hali doner, degilse null. Bitisten cok sonraki isaret baska (bulut) calismanindir.
 * Kilit kalirsa Atolye 3 saat "yonetici calisiyor" sanar: Telegram/slot isleri bekler, 19:10 atlanir (2026-12-14).
 */
export function closeStaleWorking<T extends { state?: string; lastRun?: string | null; did?: string }>(durum: T | null, runStarted: number, now: number, runEnded = now, afterEndMs = 30 * 60_000): T | null {
  if (!durum || durum.state !== "working") return null;
  const t = Date.parse(durum.lastRun ?? "");
  if (!Number.isFinite(t) || t < runStarted - 5 * 60_000 || t > runEnded + afterEndMs) return null;
  return { ...durum, state: "idle", lastRun: istanbulIso(now), did: `Yarıda kaldı (kapanış yazılmadan bitti, Atölye kapattı): ${durum.did ?? ""}`.slice(0, 400) };
}

/** Son yerel yonetici calismasi (bitmis ya da suren). */
export function lastManagerRun(root?: string): RunInfo | null {
  loadSavedRuns(root);
  for (let i = runs.length - 1; i >= 0; i--) if (runs[i].role === "manager") return runs[i];
  return null;
}

function releaseManagerLock(root: string, runStarted: number): void {
  const file = path.join(root, "roller", "manager", "durum.json");
  try {
    const raw = readFileSync(file, "utf8");
    const fixed = closeStaleWorking(JSON.parse(raw), runStarted, Date.now());
    if (fixed) writeFileSync(file, JSON.stringify(fixed, null, 1) + "\n", "utf8");
  } catch {
    /* dosya yok ya da bozuk: dokunulmaz */
  }
}

function launch(cfg: AgentsConfig, role: string, prompt: string, opts: LaunchOpts, send: (e: RunEvent) => void): string {
  const root = requireRepo(cfg);
  loadSavedRuns(root);
  if (current) throw new Error(current.info.role === "manager" ? "Yönetici şu an bu PC'de çalışıyor; bitince yeniden başlatabilirsin." : "Şu an başka bir ajan çalışıyor; işler sırayla yapılır.");
  const id = `r${Date.now().toString(36)}`;
  const info: RunInfo = { id, role, started: Date.now(), events: [] };
  runs.push(info);
  const emit = (kind: RunEvent["kind"], text: string) => {
    const e: RunEvent = { runId: id, role, kind, text: text.slice(0, 500), at: Date.now() };
    info.events.push(e);
    send(e);
  };
  const args = claudeArgs(opts, opts.cwd ? undefined : cfg.appPath);
  const cwd = opts.cwd ?? root;
  // Kabuk kullanilmaz (argumanlar oldugu gibi gider); istem stdin'den verilir.
  // Testte sahte "claude" (ATOLYE_FAKE_CLAUDE=<node betigi>); gercek kotaya dokunmaz
  const fake = process.env.ATOLYE_SMOKE && process.env.ATOLYE_FAKE_CLAUDE;
  const child = fake ? spawn(process.env.ATOLYE_FAKE_NODE || "node", [fake, ...args], { cwd, windowsHide: true }) : spawn(claudeBinary(), args, { cwd, windowsHide: true });
  const limit = opts.maxMs ? setTimeout(() => child.kill(), opts.maxMs) : null;
  current = { info, child };
  emit("start", `${role} başladı`);
  void saveRuns(root);
  let buf = "";
  child.stdout.on("data", (d: Buffer) => {
    buf += d.toString();
    let i: number;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      try {
        const ev = JSON.parse(line);
        if (ev.type === "assistant") {
          for (const c of ev.message?.content ?? []) {
            if (c.type === "tool_use") {
              const target = String(c.input?.file_path ?? c.input?.pattern ?? c.input?.command ?? c.input?.subagent_type ?? c.input?.description ?? "").split(/\s+/).slice(0, 4).join(" ");
              const desc = c.input?.subagent_type && c.input?.description ? ` (${String(c.input.description).slice(0, 60)})` : "";
              emit("tool", `${c.name} ${target}${desc}`.trim());
            }
          }
        } else if (ev.type === "result") {
          info.summary = String(ev.result ?? "").slice(0, 2000);
          emit("text", info.summary);
        }
      } catch {
        /* stream-json disi satirlar yok sayilir */
      }
    }
  });
  child.stderr.on("data", (d: Buffer) => emit("text", d.toString()));
  child.stdin.end(prompt);
  child.on("error", (e) => emit("text", `Başlatılamadı: ${e.message} (Claude Code kurulu mu?)`));
  child.on("close", (code) => {
    if (limit) clearTimeout(limit);
    info.ended = Date.now();
    info.ok = code === 0;
    emit("end", code === 0 ? "bitti" : `hata (çıkış ${code})`);
    current = null;
    if (role === "manager") releaseManagerLock(root, info.started);
    void saveRuns(root);
    try {
      opts.onClose?.(code === 0);
    } catch {
      /* kapanis isi calismanin sonucunu bozmaz */
    }
  });
  return id;
}
