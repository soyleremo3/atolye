// Denetci testi (npm run test:agents): gecici klasorlerle, sahte claude ile; gercek repolara ve kotaya dokunmaz.
// Ajan reposunun gercek on kontrol programi (scripts/) gecici bir kopyada calistirilir (ATOLYE_AGENTS_SRC ya da komsu klasor).
const fs = require("fs");
const os = require("os");
const path = require("path");
const mod = require(path.resolve(process.argv[2]));
const { claudeArgs, managerPrompt, startAuditor, isRunning, preflight, markDone, finishedOk, auditorPrompt, localRepoDirs, localManagerNeeded } = mod;

const T = fs.mkdtempSync(path.join(os.tmpdir(), "atolye-auditor-"));
let failed = 0;
const check = (name, ok, detail = "") => { console.log(`${ok ? "ok  " : "HATA"} ${name}${ok ? "" : ` :: ${detail}`}`); if (!ok) failed++; };
const w = (root, rel, v) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), typeof v === "string" ? v : JSON.stringify(v)); };

(async () => {
  // 1) yerel repolar, istem, yerel yonetici sayaci
  const repo = path.join(T, "ws", "agents");
  for (const d of ["v7", "posts", "version5"]) fs.mkdirSync(path.join(T, "ws", d), { recursive: true });
  w(repo, "durum/canli.json", { repos: [
    { id: "basketball-agents", kind: "agents", relPath: ".", isGit: true },
    { id: "version7", kind: "app", relPath: "../v7", isGit: true },
    { id: "posts", kind: "social", relPath: "../posts", isGit: true },
    { id: "old", kind: "app", relPath: "../version5", isGit: true },
    { id: "gone", kind: "app", relPath: "../gone", isGit: true },
    { id: "sleep", kind: "app", relPath: "../v7", isGit: true, dormant: true },
  ] });
  w(repo, "workspace.json", { frozen: ["version5"] });
  const dirs = localRepoDirs(repo).map((d) => path.basename(d));
  check("yerel repolar: kendi, dondurulmus, olmayan, uyuyan disarida", JSON.stringify(dirs) === '["v7","posts"]', JSON.stringify(dirs));
  const a = claudeArgs({ model: "opus", effort: "medium", allowed: "Read", addDirs: [path.join(T, "ws", "v7"), path.join(T, "ws", "posts")] }, path.join(T, "ws", "v7"));
  check("--add-dir her repo icin bir kez", a.filter((x) => x === "--add-dir").length === 2, a.join(" "));
  w(repo, "roller/auditor/istem.md", "You are the Auditor. ISTEM-DOSYASI");
  const job = { anahtar: "yuva:2026-12-15T18:30", sebep: "yuva", yuva: "2026-12-15T18:30", bilet: null, yeniBulgular: ["a"], toplamBulgu: 3 };
  const p = auditorPrompt(repo, job);
  check("istem dosyadan gelir ve isi tasir", p.includes("ISTEM-DOSYASI") && p.includes("yuva:2026-12-15T18:30"), p);
  const msg = (durum, yerel) => `---\nfrom: auditor\nto: manager\n${yerel ? "yerel: evet\n" : ""}durum: ${durum}\n---\n## Yöneticiye\nx\n`;
  w(repo, "board/mesaj/2026-12-15-auditor-manager-a.md", msg("bekliyor", true));
  w(repo, "board/mesaj/2026-12-15-auditor-manager-b.md", msg("onaylandi", true));
  w(repo, "board/mesaj/2026-12-15-auditor-coach-c.md", msg("bekliyor", false));
  check("yerel yonetici: yalniz bekleyen yerel mesajlar", JSON.stringify(localManagerNeeded(repo)) === '["board/mesaj/2026-12-15-auditor-manager-a.md"]');
  const mp = managerPrompt({ repoPath: repo, appPath: "" });
  check("yerel yonetici istemi once yerel mesajlari isler, denetciyi alt ajan yapmaz", /yerel: evet/.test(mp) && /never run it as a subagent/.test(mp) && !/Sonnet: design, data, auditor/.test(mp));
  w(repo, "roller/auditor/durum.json", { state: "done" });
  check("bitti okunur", finishedOk(repo) === true);
  w(repo, "roller/auditor/durum.json", { state: "failed" });
  check("hata bitti sayilmaz", finishedOk(repo) === false);

  // 2) on kontrol sarmalayicisi: program yok / bozuk cikti -> idle
  check("program yoksa idle", (await preflight(repo)).decision === "idle");
  w(repo, "scripts/auditor/onkontrol.mjs", "console.log('bozuk');");
  check("bozuk cikti idle", (await preflight(repo)).decision === "idle");

  // 3) gercek on kontrol programi (ajan reposundan kopya)
  const src = process.env.ATOLYE_AGENTS_SRC || path.resolve(__dirname, "..", "..", "..", "Basketball APP", "basketball-agents");
  if (!fs.existsSync(path.join(src, "scripts", "auditor", "onkontrol.mjs"))) {
    console.log("atla gercek on kontrol: ajan reposu bulunamadi (ATOLYE_AGENTS_SRC)");
  } else {
    const real = path.join(T, "real");
    fs.cpSync(path.join(src, "scripts"), path.join(real, "scripts"), { recursive: true });
    w(real, "package.json", { type: "module" });
    w(real, "state.md", "- paused: no\n");
    w(real, "roller/auditor/takip.json", { slots: {}, starts: [], lastFindings: [], heads: {}, mesaj: {} });
    w(real, "board/inbox/2026-12-15-denetle.md", "---\nfor: auditor\nfrom: manager\n---\n# Denetle\n");
    const r = await preflight(real);
    check("gercek on kontrol: yonetici bileti -> run", r.decision === "run" && r.job && r.job.sebep === "bilet", JSON.stringify(r).slice(0, 300));
    check("is dosyasi yazildi", fs.existsSync(path.join(real, "roller", "auditor", "is.json")));
    const again = await preflight(real);
    check("ayni is 60 dk icinde ikinci kez baslamaz", again.decision === "idle", JSON.stringify(again));
    check("--done is dosyasini siler", (await markDone(real, r.job.anahtar)) && !fs.existsSync(path.join(real, "roller", "auditor", "is.json")));
  }

  // 4) sahte claude ile baslatma: Opus + medium + yerel repolar, tek ajan kilidi, kapanis
  const argsFile = path.join(T, "args.json");
  const fake = path.join(T, "fake-claude.cjs");
  fs.writeFileSync(fake, `require("fs").writeFileSync(${JSON.stringify(argsFile)}, JSON.stringify(process.argv.slice(2)));\nprocess.stdin.resume();process.stdin.on("end",()=>{console.log(JSON.stringify({type:"result",result:"tamam"}));});`);
  process.env.ATOLYE_SMOKE = "1";
  process.env.ATOLYE_FAKE_CLAUDE = fake;
  process.env.ATOLYE_FAKE_NODE = process.execPath;
  w(repo, "roller/auditor/rol.md", "# Auditor");
  w(repo, "roster.json", { roles: [{ id: "auditor", model: "claude-opus", effort: "medium" }] });
  const closed = new Promise((res) => startAuditor({ repoPath: repo, appPath: "" }, () => undefined, job, (ok) => res(ok)));
  let locked = false;
  try { startAuditor({ repoPath: repo, appPath: "" }, () => undefined, job); } catch { locked = true; }
  check("calisirken ikinci ajan baslamaz", locked && isRunning("auditor"));
  const ok = await closed;
  const got = JSON.parse(fs.readFileSync(argsFile, "utf8")).join(" ");
  check("sahte claude: --model opus --effort medium", got.includes("--model opus --effort medium"), got);
  check("sahte claude: yerel repolar eklendi", got.includes(path.join(T, "ws", "v7")) && got.includes(path.join(T, "ws", "posts")), got);
  check("sahte claude: build/kurulum/zorla gonderme yasak", /npm install\*/.test(got) && /git push --force\*/.test(got) && /rm -rf\*/.test(got));
  check("kapanista onClose(ok) cagrilir ve kilit acilir", ok === true && !isRunning());

  fs.rmSync(T, { recursive: true, force: true });
  console.log(failed ? `${failed} hata` : "hepsi yesil");
  process.exitCode = failed ? 1 : 0;
})();
