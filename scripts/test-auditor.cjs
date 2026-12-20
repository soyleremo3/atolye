// Denetci testi (npm run test:agents): gecici klasorlerle, sahte claude ile; gercek repolara ve kotaya dokunmaz.
// Ajan reposunun gercek on kontrol programi (scripts/) gecici bir kopyada calistirilir (ATOLYE_AGENTS_SRC ya da komsu klasor).
const fs = require("fs");
const os = require("os");
const path = require("path");
const mod = require(path.resolve(process.argv[2]));
const { claudeArgs, managerPrompt, startAuditor, isRunning, preflight, markDone, markStarted, ruleRoot, auditorDenyPaths, auditorPrompt, localRepoDirs, localManagerNeeded } = mod;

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
  check("yerel yonetici uyuyan repolari da gorur (tekrarsiz)", JSON.stringify(localRepoDirs(repo, true).map((d) => path.basename(d))) === '["v7","posts"]');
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
  check("yerel yonetici Colab MCP kullanabilir (yonetici izin verince)", /Colab MCP/.test(mp));
  check("yerel yonetici istemi once yerel mesajlari isler, denetciyi alt ajan yapmaz", /yerel: evet/.test(mp) && /never run it as a subagent/.test(mp) && !/Sonnet: design, data, auditor/.test(mp));
  check("kural koku //c/... bicimi", ruleRoot("C:\\Users\\a b\\x") === "//c/Users/a b/x", ruleRoot("C:\\Users\\a b\\x"));
  const deny = auditorDenyPaths(repo);
  const v7 = ruleRoot(path.join(T, "ws", "v7"));
  check("sinir B: oteki repoda kod klasoru ve kod dosyasi yasak", deny.includes(`Edit(${v7}/src/**)`) && deny.includes(`Edit(${v7}/**/*.json)`) && deny.includes(`Edit(${ruleRoot(path.join(T, "ws", "posts"))}/**/*.ts)`));
  check("sinir B: .md yasak degil, ajan reposunda yalniz ANAYASA ve sahip notlari", !deny.some((d) => /\.md\)$/.test(d) && !/ANAYASA\.md|sahip-notlari\.md/.test(d)) && deny.includes(`Edit(${ruleRoot(path.join(repo, "ANAYASA.md"))})`));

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
    // scripts/ artik kopru/src/core.mjs (ortak mantik) icinden de import ediyor
    if (fs.existsSync(path.join(src, "kopru", "src"))) fs.cpSync(path.join(src, "kopru", "src"), path.join(real, "kopru", "src"), { recursive: true });
    w(real, "package.json", { type: "module" });
    w(real, "state.md", "- paused: no\n");
    w(real, ".atolye/denetci/takip.json", { slots: {}, starts: [], lastFindings: [], heads: {}, mesaj: {} });
    w(real, "board/inbox/2026-12-15-denetle.md", "---\nfor: auditor\nfrom: manager\n---\n# Denetle\n");
    // On kontrol once GitHub ile esit mi diye bakar (2026-12-19): gecici repo, gecici yerel "uzak" depo
    const git = (...x) => require("child_process").execFileSync("git", x, { cwd: real, stdio: "pipe" });
    require("child_process").execFileSync("git", ["init", "--bare", "-b", "main", path.join(T, "uzak.git")], { stdio: "pipe" });
    git("init", "-b", "main"); git("config", "user.email", "t@example.com"); git("config", "user.name", "t"); git("config", "core.autocrlf", "false");
    fs.writeFileSync(path.join(real, ".gitignore"), ".atolye/\n");
    git("add", "-A"); git("commit", "-qm", "t"); git("remote", "add", "origin", path.join(T, "uzak.git")); git("push", "-qu", "origin", "main");
    const r = await preflight(real);
    check("gercek on kontrol: yonetici bileti -> run", r.decision === "run" && r.job && r.job.sebep === "bilet", JSON.stringify(r).slice(0, 300));
    check("is dosyasi PC'ye ozel klasorde", fs.existsSync(path.join(real, ".atolye", "denetci", "is.json")));
    check("baslamadan sayilmaz: hala run", (await preflight(real)).decision === "run");
    check("--started kaydeder", await markStarted(real, r.job.anahtar));
    const again = await preflight(real);
    check("ayni is 60 dk icinde ikinci kez baslamaz", again.decision === "idle", JSON.stringify(again));
    w(real, "roller/auditor/durum.json", { state: "done", lastRun: new Date(Date.now() + 60_000).toISOString() });
    const closed = await preflight(real);
    check("bitince sonraki on kontrol isi kapatir", /closed/.test(closed.reason) && !fs.existsSync(path.join(real, ".atolye", "denetci", "is.json")), JSON.stringify(closed));
    check("--done elle de calisir", await markDone(real, r.job.anahtar));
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
  check("sahte claude: build/surum/kurulum/zorla gonderme/git ayari yasak", /npm install\*/.test(got) && /git \* --force\*/.test(got) && /npm run release\*/.test(got) && /git config\*/.test(got) && /node scripts\/release\*/.test(got));
  check("sahte claude: node yalniz repo betikleri", /Bash\(node scripts\/\*\)/.test(got) && !/Bash\(node \*\)/.test(got));
  check("sahte claude: sinir B yol yasaklari geciyor", got.includes(`Edit(${v7}/src/**)`));
  check("kapanista onClose(ok) cagrilir ve kilit acilir", ok === true && !isRunning());

  fs.rmSync(T, { recursive: true, force: true });
  console.log(failed ? `${failed} hata` : "hepsi yesil");
  process.exitCode = failed ? 1 : 0;
})();
