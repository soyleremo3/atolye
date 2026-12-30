// Onay + esitleme testi (npm run test:agents): gecici git repolariyla. Gercek repolara dokunmaz.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const { snapshot, pullRebase, resolveAutoBlockConflicts, decide, correctionInfo, readDoc, isSafePath, autoSync, waitsForManager, bridgeLive, closeStaleWorking, istanbulIso, followPrimary, isOwnerWait, waitsForOwner } = require(path.resolve(process.argv[2]));

const T = fs.mkdtempSync(path.join(os.tmpdir(), "atolye-agents-"));
let failed = 0;
const check = (name, ok, detail = "") => { console.log(`${ok ? "ok  " : "HATA"} ${name}${ok ? "" : ` :: ${detail}`}`); if (!ok) failed++; };
const git = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const NAME = "2026-12-16-tech-edge-x.md";
const BODY = `---\nfrom: tech\naction: tech\n---\n# Try Edge X?\n${Array.from({ length: 10 }, (_, i) => `line ${i}`).join("\n")}\n`;
const ident = (dir) => { git(dir, "config", "user.name", "t"); git(dir, "config", "user.email", "t@t"); git(dir, "config", "core.autocrlf", "false"); };

/** Uzak repo + sahibin kopyasi + "Telegram" kopyasi. */
function setup(id) {
  const base = path.join(T, id);
  fs.mkdirSync(base);
  const origin = path.join(base, "origin.git");
  git(base, "init", "-q", "--bare", "-b", "main", origin);
  const pc = path.join(base, "pc");
  git(base, "clone", "-q", origin, pc);
  ident(pc);
  for (const d of ["approvals/pending", "approvals/decided", "roller/tech"]) fs.mkdirSync(path.join(pc, d), { recursive: true });
  fs.writeFileSync(path.join(pc, "approvals", "decided", ".gitkeep"), "");
  fs.writeFileSync(path.join(pc, "approvals", "pending", NAME), BODY);
  fs.writeFileSync(path.join(pc, "roster.json"), "{}");
  fs.writeFileSync(path.join(pc, "roller", "tech", "liste.md"), "# Technology list\n");
  fs.writeFileSync(path.join(pc, "other.txt"), "a\n");
  git(pc, "checkout", "-q", "-B", "main"); git(pc, "add", "-A"); git(pc, "commit", "-qm", "0"); git(pc, "push", "-q", "-u", "origin", "main");
  const bot = path.join(base, "bot");
  // autocrlf kapali: yoksa "Telegram" kaydi other.txt'nin satir sonlarini da degistirir
  git(base, "clone", "-q", "-c", "core.autocrlf=false", "-b", "main", origin, bot);
  ident(bot);
  return { pc, bot, cfg: { repoPath: pc, appPath: "" } };
}
function telegramDecides(bot) {
  fs.writeFileSync(path.join(bot, "approvals", "decided", NAME), BODY.replace("---\n", "---\ndecision: rejected\ndecided: 2026-12-16T09:10:00+03:00\n"));
  fs.rmSync(path.join(bot, "approvals", "pending", NAME));
  git(bot, "add", "-A"); git(bot, "commit", "-qm", "telegram"); git(bot, "push", "-q");
}
const clean = (pc) => !fs.existsSync(path.join(pc, ".git", "rebase-merge")) && !fs.existsSync(path.join(pc, ".git", "rebase-apply"));
const onGithub = (pc) => { git(pc, "fetch", "-q"); return git(pc, "show", `origin/main:approvals/decided/${NAME}`); };
const onGithubFile = (pc, n) => { git(pc, "fetch", "-q"); return git(pc, "show", `origin/main:approvals/decided/${n}`).replace(/\r/g, ""); };
const attempt =async (f) => { try { return { text: await f() }; } catch (e) { return { error: e.message }; } };

(async () => {
  {
    const { pc, cfg } = setup("normal");
    const r = await attempt(() => decide(cfg, NAME, "approved", "costs $& a day"));
    check("karar kaydedilir ve gonderilir", /gönderildi/.test(r.text || ""), JSON.stringify(r));
    check("karar ve not GitHub'da", /^decision: approved$/m.test(onGithub(pc)) && onGithub(pc).includes("note: costs $& a day"), onGithub(pc).slice(0, 120));
  }
  {
    // Istekte unutulmus "decision: approved" satiri sahibin "Reddet"ini ezmemeli (ayni anahtarda son deger okunur)
    const { pc, cfg } = setup("hazir-karar");
    const N3 = "2026-12-16-tech-hazir.md";
    fs.writeFileSync(path.join(pc, "approvals", "pending", N3), BODY.replace("action: tech\n", "action: tech\ndecision: approved\nnote: sahibin sozu degil\n"));
    const r = await attempt(() => decide(cfg, N3, "rejected", ""));
    const t = onGithubFile(pc, N3);
    check("istekteki hazir karar sahibin kararini ezmez", /gönderildi/.test(r.text || "") && (t.match(/^decision: .*$/gm) || []).join() === "decision: rejected" && !/^note:/m.test(t), `${JSON.stringify(r)} ${t.slice(0, 160)}`);
  }
  {
    const { pc, bot, cfg } = setup("telegram-once");
    telegramDecides(bot);
    fs.writeFileSync(path.join(pc, "other.txt"), "sahibin kaydedilmemis isi\n");
    const r = await attempt(() => decide(cfg, NAME, "approved", ""));
    check("Telegram'dan karar verilmisse soylenir", /zaten karar verilmiş/.test(r.error || ""), JSON.stringify(r));
    check("ilk karar kalir", /^decision: rejected$/m.test(onGithub(pc)));
    check("repo temiz, sahibin isi duruyor", clean(pc) && fs.readFileSync(path.join(pc, "other.txt"), "utf8").startsWith("sahibin"));
  }
  {
    // Ayni saniyede: kontrolden sonra, gondermeden hemen once Telegram karari GitHub'a ulasir.
    const { pc, bot, cfg } = setup("ayni-an");
    fs.writeFileSync(path.join(bot, "approvals", "decided", NAME), BODY.replace("---\n", "---\ndecision: rejected\ndecided: 2026-12-16T09:10:00+03:00\n"));
    fs.rmSync(path.join(bot, "approvals", "pending", NAME));
    git(bot, "add", "-A"); git(bot, "commit", "-qm", "telegram");
    const mark = path.join(T, "pushed").replace(/\\/g, "/");
    fs.writeFileSync(path.join(pc, ".git", "hooks", "pre-push"), `#!/bin/sh\nif [ ! -f "${mark}" ]; then touch "${mark}"; unset GIT_DIR; git -C "${bot.replace(/\\/g, "/")}" push -q; fi\nexit 0\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(pc, "other.txt"), "sahibin kaydedilmemis isi\n");
    const r = await attempt(() => decide(cfg, NAME, "approved", ""));
    check("ayni anda iki karar: sahip bilgilendirilir", /zaten karar verilmiş/.test(r.error || ""), JSON.stringify(r));
    check("ayni anda iki karar: ilk karar kalir", /^decision: rejected$/m.test(onGithub(pc)) && /^decision: rejected$/m.test(fs.readFileSync(path.join(pc, "approvals", "decided", NAME), "utf8")));
    check("ayni anda iki karar: repo yarim kalmaz", clean(pc) && git(pc, "rev-list", "--count", "@{u}..HEAD") === "0");
    check("ayni anda iki karar: sahibin isi duruyor", fs.readFileSync(path.join(pc, "other.txt"), "utf8").startsWith("sahibin"));
  }
  {
    const { pc, cfg } = setup("internet-yok");
    git(pc, "remote", "set-url", "origin", path.join(T, "yok.git"));
    const r = await attempt(() => decide(cfg, NAME, "approved", ""));
    check("internet yokken karar yerelde kalir", /Sonraki eşitlemede/.test(r.text || "") && fs.existsSync(path.join(pc, "approvals", "decided", NAME)) && clean(pc), JSON.stringify(r));
  }
  {
    // Pending onay hic commit'lenmemisken (esitleme henuz almamis) karar verilir: karar dosyasi commit'siz kalmamali
    const { pc, cfg } = setup("pending-izlenmiyor");
    const N2 = "2026-12-16-store-yeni.md";
    fs.writeFileSync(path.join(pc, "approvals", "pending", N2), BODY);
    const r = await attempt(() => decide(cfg, N2, "approved", ""));
    check("hic commit'lenmemis pending onayina karar verilir", /gönderildi/.test(r.text || ""), JSON.stringify(r));
    check("karar GitHub'da, repo temiz", onGithubFile(pc, N2).includes("decision: approved") && git(pc, "status", "--porcelain").trim() === "", git(pc, "status", "--porcelain"));
  }
  {
    // Yabanci (guvenli liste disi) eski dosya esitlemeyi dondurmaz; taze olan dondurur
    const { pc, cfg } = setup("yabanci-dosya");
    fs.mkdirSync(path.join(pc, "board", "results"), { recursive: true });
    fs.writeFileSync(path.join(pc, "board", "results", "a.md"), "sonuc\n");
    const foreign = path.join(pc, "yabanci.txt");
    fs.writeFileSync(foreign, "x\n");
    let s = await autoSync(cfg);
    check("taze yabanci dosya varken guvenli dosya bekler", s.saved === 0 && /başka oturum düzenliyor/.test(s.agents.text), JSON.stringify(s.agents));
    // Sahibin bekledigi onay beklemez (2026-12-20: film dugmeleri 36 dk gecikti)
    fs.writeFileSync(path.join(pc, "approvals", "pending", "2026-12-20-video-film-bir-top.md"), BODY);
    s = await autoSync(cfg);
    git(pc, "fetch", "-q");
    const gh = git(pc, "ls-tree", "-r", "--name-only", "origin/main").split("\n");
    check("onay dosyasi yabanci dosya tazeyken de gider, gerisi bekler", s.saved === 1 && gh.includes("approvals/pending/2026-12-20-video-film-bir-top.md") && !gh.includes("board/results/a.md") && !gh.includes("yabanci.txt"), JSON.stringify(s.agents));
    const old = new Date(Date.now() - 2 * 3600_000);
    fs.utimesSync(foreign, old, old);
    s = await autoSync(cfg);
    check("eski yabanci dosya varken guvenli dosya kaydedilir ve gonderilir", s.saved === 1 && /yabancı dosya/.test(s.agents.text) , JSON.stringify(s.agents));
    git(pc, "fetch", "-q");
    check("yabanci dosya commit'e girmedi, guvenli dosya GitHub'da", git(pc, "ls-tree", "-r", "--name-only", "origin/main").split("\n").includes("board/results/a.md") && !git(pc, "ls-tree", "-r", "--name-only", "origin/main").includes("yabanci.txt"));
  }
  {
    const { cfg } = setup("liste");
    const r = await attempt(() => readDoc(cfg, "roller/tech/liste.md"));
    check("teknoloji listesi acilir", /Technology list/.test(r.text || ""), JSON.stringify(r));
    check("baska dosya hala acilmaz", !!(await attempt(() => readDoc(cfg, "roller/tech/durum.json"))).error);
  }
  check("tasarim onerisi yonetici onayi olmadan sahibe gosterilmez", waitsForManager("2026-12-20-design-x.md", { yonetici: "bekliyor" }) && !waitsForManager("2026-12-20-design-x.md", { yonetici: "onay" }) && !waitsForManager("2026-12-20-store-x.md", {}));
  for (const p of ["roller/shoot/durum.json", "roller/shoot/defter.md", "roller/shoot/pc/2026-12-11-etiket.md", "board/results/critic-2026-12-10.md", "roller/tech/durum.json", "roller/store/plan.json", "roller/store/is.json", "roller/store/liste.md", "roller/store/taslak/tr-a.md", "roller/store/kaynak/tr-a.json", "roller/store/denetim/tr-a.json", "raporlar/magaza/01-a.md", "approvals/pending/2026-12-14-store-tr-a.md", "board/mesaj/2026-12-14-shoot-build-hakem-modeli.md", "board/zil/bulut/2026-12-14-shoot-build-hakem-modeli.json", "tasarim/2026-12-20-yavas-telefon/once.png", "tasarim/2026-12-20-yavas-telefon/sonra.png", "roller/growth/is.json", "roller/growth/durum.json", "roller/growth/defter.md", "roller/growth/taslak/2026-12-11.md", "roller/growth/kaynak/2026-12-11.json", "raporlar/buyume/2026-12-11.md", "approvals/pending/2026-12-11-growth-meta-reklam.md", "approvals/pending/2026-12-15-shoot-mobilenetv4-licence.md", "roller/news/is.json", "roller/news/gecmis.json", "roller/news/durum.json", "roller/news/taslak/2026-12-15-acil.md", "roller/news/kaynak/2026-12-14.json", "raporlar/haberler/2026-12-14.md", "raporlar/haberler/2026-12-15-acil.md"]) check(`otomatik kaydedilir: ${p}`, isSafePath(p));
  for (const p of ["roller/shoot/rol.md", "roller/coach/durum.json", "scripts/check.mjs", "approvals/decided/x.md", "roller/tech/pc/x.md", "roller/store/rol.md", "roller/store/bolumler.json", "scripts/store/akis.mjs", "approvals/pending/2026-12-14-build.md", "approvals/decided/2026-12-14-store-tr-a.md", "board/mesaj/README.md", "board/zil/ayar.json", "tasarim/2026-12-20-yavas-telefon/sonra.html", "tasarim/tur.json", "tasarim/x/../../a.png", "roller/growth/rol.md", "roller/growth/kaynaklar.json", "scripts/growth/akis.mjs", "roller/marketing/durum.json", "roller/growth/taslak/x/y.md", "roller/news/rol.md", "roller/news/kaynaklar.json", "scripts/news/akis.mjs"]) check(`otomatik kaydedilmez: ${p}`, !isSafePath(p));
  {
    // Karar duzeltme
    const { correctDecision } = require(path.resolve(process.argv[2]));
    const { pc, cfg } = setup("duzelt");
    const iso = new Date().toISOString();
    const DN = "2026-12-13-sponsor-mail-x-ilk.md";
    const dec = (extra = "") => `---\ndecision: approved\ndecided: ${iso}\n${extra}from: sponsor\naction: email\nozet: abc123\n---\n# Mail\n\nGovde\n`;
    const put = (n, t) => { fs.writeFileSync(path.join(pc, "approvals", "decided", n), t); git(pc, "add", "-A"); git(pc, "commit", "-qm", "x"); git(pc, "push", "-q"); };
    put(DN, dec("note: eski\n"));
    const r1 = await attempt(() => correctDecision(cfg, DN, "approved", "rejected", "Resmi dil olsun"));
    const t1 = onGithubFile(pc, DN);
    check("duzeltme gonderilir", /gönderildi/.test(r1.text || ""), JSON.stringify(r1));
    check("karar degisir, decided kalir, corrected eklenir, not guncellenir", /^decision: rejected$/m.test(t1) && t1.includes(`decided: ${iso}`) && /^corrected: \S+ \(owner in Atölye: approved -> rejected\)$/m.test(t1) && /^note: Resmi dil olsun$/m.test(t1) && !t1.includes("note: eski") && t1.includes("# Mail\n\nGovde") && t1.includes("ozet: abc123"), t1);
    check("duzeltme yalniz o dosyayi commit'ler", git(pc, "show", "--name-only", "--format=%s", "HEAD").trim() === `chore(approvals): correct ${DN.replace(/\.md$/, "")}\n\napprovals/decided/${DN}`, git(pc, "show", "--name-only", "--format=%s", "HEAD"));
    const r2 = await attempt(() => correctDecision(cfg, DN, "approved", "rejected", ""));
    check("karar bu arada degistiyse reddedilir", /değişmiş/.test(r2.error || ""), JSON.stringify(r2));
    const r3 = await attempt(() => correctDecision(cfg, DN, "rejected", "rejected", "Resmi dil olsun"));
    check("degisiklik yoksa reddedilir", /Değişen bir şey yok/.test(r3.error || ""), JSON.stringify(r3));
    const r4 = await attempt(() => correctDecision(cfg, DN, "rejected", "approved", ""));
    const t4 = onGithubFile(pc, DN);
    check("ikinci duzeltme corrected'i yeniler (tek satir), not temizlenir", /rejected -> approved/.test(t4) && (t4.match(/^corrected:/gm) || []).length === 1 && !/^note:/m.test(t4), t4);
    const r5 = await attempt(() => correctDecision(cfg, DN, "approved", "revise", ""));
    check("Duzelt yalniz tasarimda", /yalnız tasarım/.test(r5.error || ""), JSON.stringify(r5));
    // Sponsor maili gonderilmisse engellenir
    const SENT = path.join(pc, "roller", "sponsor");
    fs.mkdirSync(SENT, { recursive: true });
    fs.writeFileSync(path.join(SENT, "gonderilen.jsonl"), `${JSON.stringify({ zaman: iso, kime: "a@b.c", konu: "k", dosya: DN, ozet: "abc123", sonuc: "ok" })}\n`);
    git(pc, "add", "-A"); git(pc, "commit", "-qm", "sent"); git(pc, "push", "-q");
    const r6 = await attempt(() => correctDecision(cfg, DN, "approved", "rejected", ""));
    check("gonderilmis sponsor maili duzeltilemez", /zaten gönderildi/.test(r6.error || "") && /^decision: approved$/m.test(onGithubFile(pc, DN)), JSON.stringify(r6));
    // Sponsor: baska dosyanin / hata kaydinin gonderim sayilmamasi, eski karar
    const DN2 = "2026-12-13-sponsor-mail-y-ilk.md";
    put(DN2, dec());
    fs.appendFileSync(path.join(SENT, "gonderilen.jsonl"), `${JSON.stringify({ zaman: iso, dosya: DN2, ozet: "abc123", sonuc: "hata" })}\n`);
    const i2 = await correctionInfo(pc, DN2, { decision: "approved", decided: iso, from: "sponsor", action: "email", ozet: "abc123" });
    check("hata kaydi gonderim sayilmaz, uyari verilir", !i2.block && !!i2.warn, JSON.stringify(i2));
    const i3 = await correctionInfo(pc, "2026-12-01-x.md", { decision: "approved", decided: "2026-12-01T10:00:00+03:00" });
    check("7 gunden eski karar engellenir", /7 günden eski/.test(i3.block || ""), JSON.stringify(i3));
    const i4 = await correctionInfo(pc, "2026-12-13-tech-x.md", { decision: "approved", decided: iso, from: "tech" });
    check("diger turlerde onayli karar uyari alir", !i4.block && !!i4.warn, JSON.stringify(i4));
    check("duzeltme sonrasi repo temiz", clean(pc) && git(pc, "rev-list", "--count", "@{u}..HEAD") === "0");
  }
  fs.rmSync(T, { recursive: true, force: true });
  console.log(failed ? `${failed} hata` : "hepsi yesil");
  // Kopru (rol 10): ofiste canli durum (sahip 2026-12-12)
  const AGY = path.join(T, "agy"), BR = path.join(T, "br");
  process.env.ATOLYE_AGY_HOME = AGY;
  fs.mkdirSync(path.join(BR, ".atolye"), { recursive: true });
  let b = await bridgeLive(BR);
  check("kopru kurulu degilse ofiste uyari", b.state === "blocked" && /kurulu değil/.test(b.did), JSON.stringify(b));
  fs.mkdirSync(path.join(AGY, "config", "sidecars", "atolye-now"), { recursive: true });
  fs.writeFileSync(path.join(AGY, "config", "sidecars", "atolye-now", "sidecar.json"), "{}");
  fs.writeFileSync(path.join(AGY, "config", "sidecars", "atolye-now", "atolye-now.cjs"), "");
  b = await bridgeLive(BR);
  check("kopru kapaliysa ofiste uyari ve nasil acilacagi", b.state === "blocked" && /kapalı/.test(b.did) && /Automations/.test(b.blockedOn), JSON.stringify(b));
  fs.writeFileSync(path.join(AGY, "config", "config.json"), JSON.stringify({ sidecars: { "atolye-now": { enabled: true } } }));
  fs.writeFileSync(path.join(BR, ".atolye", "growth-auto.json"), JSON.stringify({ starts: [{ anahtar: "a#1", at: "2026-12-12T18:37:19.225Z", ok: true, state: "started" }] }));
  fs.writeFileSync(path.join(BR, ".atolye", "news-auto.json"), JSON.stringify({ starts: [{ anahtar: "b#1", at: "2026-12-12T18:38:00.000Z", ok: true, state: "started" }] }));
  b = await bridgeLive(BR);
  check("kopru acik: son baslattigi is ve saati", b.state === "done" && /Kurulu ve açık · son başlattığı: Haberler/.test(b.did) && b.lastRun === "2026-12-12T18:38:00.000Z", JSON.stringify(b));
  fs.writeFileSync(path.join(BR, ".atolye", "store-auto.json"), JSON.stringify({ starts: [{ anahtar: "c#1", which: "store", at: "2026-12-12T19:00:00.000Z", ok: false, error: "Antigravity işi başlatamadı: x" }] }));
  b = await bridgeLive(BR);
  check("kopru isi baslatamadiysa ofiste uyari", b.state === "blocked" && /Mağaza/.test(b.did) && /BAŞLATAMADI/.test(b.did) && /başlatamadı/.test(b.blockedOn), JSON.stringify(b));
  delete process.env.ATOLYE_AGY_HOME;
  // Bayat "working" kilidi (2026-12-14): 18:47 posta turu kapanis yazmadan bitti, Atolye 3 saat yoneticiyi "calisiyor" sandi
  const runStart = Date.parse("2026-12-14T15:47:00Z");
  const end = Date.parse("2026-12-14T15:52:29Z");
  const w = { state: "working", lastRun: "2026-12-14T18:48:00+03:00", did: "Local mail run started", next: "19:10" };
  const fixed = closeStaleWorking(w, runStart, end);
  check("bitmis calismanin working isareti idle olur", fixed && fixed.state === "idle" && fixed.next === "19:10" && /Yarıda kaldı/.test(fixed.did) && fixed.lastRun === "2026-12-14T18:52:29+03:00", JSON.stringify(fixed));
  check("baska (eski/bulut) calismanin isaretine dokunulmaz", closeStaleWorking({ ...w, lastRun: "2026-12-14T16:00:00+03:00" }, runStart, end) === null);
  check("kapanmis durum.json'a dokunulmaz", closeStaleWorking({ ...w, state: "idle" }, runStart, end) === null && closeStaleWorking(null, runStart, end) === null);
  // 20:00 bulut Gemini yonetici, 18:52'de biten yerel calismadan sonra "working" yazdi: o gercek kilittir, bayat sayilmaz
  const cloudMark = { ...w, lastRun: "2026-12-14T20:00:00+03:00", did: "Gemini cloud run" };
  check("yerel calisma bittikten sonra baslayan bulut isareti bayat sayilmaz (durum ekrani)", closeStaleWorking(cloudMark, runStart, Date.parse("2026-12-14T17:05:00Z"), end, 5 * 60_000) === null);
  check("yerel calisma bittikten sonra baslayan bulut isareti kapanista da ezilmez", closeStaleWorking(cloudMark, runStart, end) === null);
  check("ileri saat yazilmis kendi isareti (bitis + 17 dk) yine kapanir", !!closeStaleWorking({ ...w, lastRun: "2026-12-14T19:09:00+03:00" }, runStart, end));
  check("istanbulIso +03:00", istanbulIso(Date.parse("2026-12-14T19:13:38.488Z")) === "2026-12-14T22:13:38+03:00");
  {
    // Ana uygulama reposu izleme (2026-12-15): Atolye version6'yi esitliyordu, ana repo version7'ydi
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), "ws-"));
    const ag = path.join(ws, "basketball-agents");
    for (const d of ["version6", "version7"]) fs.mkdirSync(path.join(ws, d, ".git"), { recursive: true });
    fs.mkdirSync(path.join(ag, "durum"), { recursive: true });
    const canli = (id) => fs.writeFileSync(path.join(ag, "durum", "canli.json"), JSON.stringify({ primaryApp: { id }, repos: ["version6", "version7"].map((r) => ({ id: r, kind: "app", isGit: true, relPath: `../${r}` })) }));
    canli("version7");
    const cfg = { repoPath: ag, appPath: path.join(ws, "version6") };
    const f = followPrimary(ag, cfg, undefined);
    check("ana repo degisince aktif uygulama reposu ona gecer", f && f.followed === "version7" && f.appPath === path.join(ws, "version7"), JSON.stringify(f));
    check("sahibin elle secimi ana repo degismedikce korunur", followPrimary(ag, cfg, "version7") === null);
    canli("version9");
    check("bilinmeyen ana repo dokunmaz", followPrimary(ag, cfg, "version7") === null);
  }
  // Ofis "takıldı" yerine "senin kararını bekliyor" (2026-12-15, Shoot lisans karari)
  check("sahip karari bekleyen blocked takilma sayilmaz", waitsForOwner({ state: "blocked", blockedOn: "Owner decision on approvals/pending/2026-12-15-shoot-mobilenetv4-licence.md" }) && isOwnerWait("sahibin onayı bekleniyor") && isOwnerWait("waiting for the owner"));
  check("gercek takilma sahip beklemesi sayilmaz", !waitsForOwner({ state: "blocked", blockedOn: "git pull failed" }) && !waitsForOwner({ state: "done", blockedOn: "owner" }));
  check("yonetici durum.json otomatik kaydedilir", isSafePath("roller/manager/durum.json") && !isSafePath("roller/manager/rol.md"));
  // Truth-sync ciktilari cakisinca rebase kendi cozulur (2026-12-16); baska dosya cakisirsa temiz iptal
  {
    const AUTO = (n) => `# Dept\nhand text\n<!-- AUTO:START -->\nline ${n}\n<!-- AUTO:END -->\nmore hand text\n`;
    const mk = (id, files) => {
      const base = path.join(T, id);
      fs.mkdirSync(base);
      const origin = path.join(base, "origin.git");
      git(base, "init", "-q", "--bare", "-b", "main", origin);
      const a = path.join(base, "a"), b = path.join(base, "b");
      git(base, "clone", "-q", origin, a); ident(a);
      for (const [f, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(a, f)), { recursive: true }); fs.writeFileSync(path.join(a, f), c(0)); }
      git(a, "add", "-A"); git(a, "commit", "-qm", "base"); git(a, "push", "-q", "origin", "main");
      git(base, "clone", "-q", origin, b); ident(b);
      const edit = (dir, n, msg) => { for (const [f, c] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), c(n)); git(dir, "commit", "-qam", msg); };
      return { a, b, edit };
    };
    const gen = { "durum/canli.json": (n) => `{"n":${n}}\n`, "durum/usage.json": (n) => `{"u":${n}}\n`, "departmanlar/x/ozet.md": AUTO };
    const w = mk("conf1", gen);
    w.edit(w.a, 1, "chore(sync): cloud"); git(w.a, "push", "-q", "origin", "main");
    w.edit(w.b, 2, "chore(sync): pc");
    const r = await pullRebase(w.b);
    check("yalniz uretilmis dosyalar cakisinca rebase biter", r.code === 0, r.out.slice(-200));
    check("... 0 geride, rebase yok", git(w.b, "rev-list", "--count", "HEAD..origin/main") === "0" && !fs.existsSync(path.join(w.b, ".git", "rebase-merge")) && !fs.existsSync(path.join(w.b, ".git", "rebase-apply")));
    check("... elle yazilmis metin korunur", fs.readFileSync(path.join(w.b, "departmanlar/x/ozet.md"), "utf8") === AUTO(1) || fs.readFileSync(path.join(w.b, "departmanlar/x/ozet.md"), "utf8") === AUTO(2));

    const w2 = mk("conf2", { ...gen, "state.md": (n) => `s${n}\n` });
    w2.edit(w2.a, 1, "chore(sync): cloud"); git(w2.a, "push", "-q", "origin", "main");
    w2.edit(w2.b, 2, "chore(sync): pc");
    const headB = git(w2.b, "rev-parse", "HEAD");
    const r2 = await pullRebase(w2.b);
    check("state.md cakismasi temiz iptal eder", r2.code !== 0 && !fs.existsSync(path.join(w2.b, ".git", "rebase-merge")) && !fs.existsSync(path.join(w2.b, ".git", "rebase-apply")) && git(w2.b, "rev-parse", "HEAD") === headB && git(w2.b, "status", "--porcelain") === "", r2.out.slice(-200));

    const w3 = mk("conf3", { "departmanlar/x/ozet.md": AUTO });
    const hand = (n) => AUTO(0).replace("hand text", `hand ${n}`);
    fs.writeFileSync(path.join(w3.a, "departmanlar/x/ozet.md"), hand(1)); git(w3.a, "commit", "-qam", "cloud"); git(w3.a, "push", "-q", "origin", "main");
    fs.writeFileSync(path.join(w3.b, "departmanlar/x/ozet.md"), hand(2)); git(w3.b, "commit", "-qam", "pc");
    const r3 = await pullRebase(w3.b);
    check("AUTO blogu disindaki elle yazilmis cakisma iptal eder (metin kaybolmaz)", r3.code !== 0 && fs.readFileSync(path.join(w3.b, "departmanlar/x/ozet.md"), "utf8") === hand(2) && !fs.existsSync(path.join(w3.b, ".git", "rebase-merge")));
    check("resolveAutoBlockConflicts: blok ici cozulur, blok disi null", resolveAutoBlockConflicts("a\n<!-- AUTO:START -->\n<<<<<<< x\nU\n=======\nP\n>>>>>>> y\n<!-- AUTO:END -->\nb\n") === "a\n<!-- AUTO:START -->\nU\n<!-- AUTO:END -->\nb\n" && resolveAutoBlockConflicts("a\n<<<<<<< x\nU\n=======\nP\n>>>>>>> y\n") === null && resolveAutoBlockConflicts("temiz\n") === null);
  }
  {
    // Ofis 20 saniyede bir yenilenir: yalniz gosterilen son 20 karar ve biten is diskten okunur, arsivin tamami degil
    const { pc, cfg } = setup("goruntu");
    fs.mkdirSync(path.join(pc, "board", "done"), { recursive: true });
    const names = Array.from({ length: 60 }, (_, i) => `2026-12-16-tech-${String(i).padStart(2, "0")}.md`);
    for (const n of names) for (const d of ["approvals/decided", "board/done"]) fs.writeFileSync(path.join(pc, d, n), BODY);
    fs.writeFileSync(path.join(pc, "roster.json"), JSON.stringify({ roles: [] }));
    const real = fs.promises.readFile, seen = [];
    fs.promises.readFile = (f, ...a) => { seen.push(String(f)); return real.call(fs.promises, f, ...a); };
    const s = await snapshot(cfg).finally(() => { fs.promises.readFile = real; });
    const last = names.slice(-20).reverse().join();
    check("goruntu en yeni 20 karari ve biten isi verir", s.approvals.decided.map((a) => a.name).join() === last && s.board.done.map((a) => a.name).join() === last && s.board.done[0].body.includes("Try Edge X"));
    const old = seen.filter((f) => /[\\/](decided|done)[\\/]/.test(f)).length;
    check("goruntu eski karar ve isleri okumaz", old === 40, `${old} dosya okundu`);
  }
  process.exitCode = failed ? 1 : 0;
})();
