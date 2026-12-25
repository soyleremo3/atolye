// Video ekibi testi (npm run test:agents): gecici klasor + sahte claude; gercek repoya, stüdyoya ve kotaya dokunmaz.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { startVideo, isRunning, video, ruleRoot, isSafePath, decide } = require(path.resolve(process.argv[2]));
const T = fs.mkdtempSync(path.join(os.tmpdir(), "atolye-video-"));
let failed = 0;
const check = (name, ok, detail = "") => { console.log(`${ok ? "ok  " : "HATA"} ${name}${ok ? "" : ` :: ${detail}`}`); if (!ok) failed++; };
const w = (root, rel, v) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), typeof v === "string" ? v : JSON.stringify(v)); };

(async () => {
  const repo = path.join(T, "basketball-agents"), studio = path.join(T, "video-studio");
  fs.mkdirSync(repo, { recursive: true });
  check("program yoksa durur", (await video.next(repo)).karar === "dur");
  w(repo, "scripts/video/akis.mjs", "console.log('bozuk');");
  check("bozuk cikti: hicbir sey baslamaz", (await video.next(repo)).karar === "bos");
  w(repo, "scripts/video/akis.mjs", "console.log(JSON.stringify({karar:'model',rol:'manager',anahtar:'x',istem:'y',studio:'z'}));");
  check("video ekibi disinda bir rol baslatilamaz", (await video.next(repo)).karar === "bos");

  // Gercek sef program, gecici kopyada: tus pencereyi acar, senarist istenir, basladi/bitti kaydi
  const src = process.env.ATOLYE_AGENTS_SRC || path.resolve(__dirname, "..", "..", "..", "Basketball APP", "basketball-agents");
  if (!fs.existsSync(path.join(src, "scripts", "video", "akis.mjs"))) console.log("atla gercek sef program: ajan reposu bulunamadi");
  else {
    fs.rmSync(path.join(repo, "scripts"), { recursive: true, force: true });
    fs.cpSync(path.join(src, "scripts"), path.join(repo, "scripts"), { recursive: true });
    fs.cpSync(path.join(src, "kopru", "src"), path.join(repo, "kopru", "src"), { recursive: true });
    for (const r of video.VIDEO_ROLES) fs.cpSync(path.join(src, "roller", r), path.join(repo, "roller", r), { recursive: true });
    w(repo, "package.json", { type: "module" });
    w(repo, "state.md", "- paused: no\n");
    w(repo, "roller/video/isler.json", { version: 1, isler: [] });
    w(studio, "toolkit/studio.mjs", "console.log('{}')");
    const s = await video.next(repo, true);
    check("tus: senarist isi cikar", s.karar === "model" && s.rol === "senarist" && s.studio === studio, JSON.stringify(s).slice(0, 300));
    await video.started(repo, s.anahtar);
    check("basladiktan sonra ikinci is yok", (await video.next(repo)).karar === "bos");
    await video.finished(repo, s.anahtar, false);
    check("yarida kalan is hemen yeniden baslamaz", (await video.next(repo)).karar === "bos");
    w(repo, "state.md", "- paused: yes\n");
    check("duraklatilmissa durur", (await video.next(repo, true)).karar === "dur");
  }

  // Her rolun araclari ve yasaklari
  for (const rol of video.VIDEO_ROLES) {
    const tools = video.videoTools(rol), deny = video.videoDenyPaths(repo, studio, rol);
    check(`${rol}: film uretimi ve git araclarda yok`, !/studio\.mjs (uret|montaj)/.test(tools) && !/Bash\(git/.test(tools) && !/Bash\(\*\)/.test(tools) && !/Bash\(node \*\)/.test(tools), tools);
    check(`${rol}: ajan reposunun programlari ve oteki roller yasak`, deny.includes(`Edit(${ruleRoot(repo)}/scripts/**)`) && deny.includes(`Edit(${ruleRoot(repo)}/state.md)`) && deny.some((d) => d.includes("/roller/") && d.endsWith("/**)") && !d.includes(`/${rol}/**`)) && !deny.includes(`Edit(${ruleRoot(repo)}/roller/${rol}/**)`));
    check(`${rol}: kendi defteri acik`, !deny.some((d) => d.includes(`roller/${rol}/defter.md`)));
    check(`${rol}: ornek filmler ve SKILL.md korunur`, deny.includes(`Edit(${ruleRoot(studio)}/examples/**)`) && deny.includes(`Edit(${ruleRoot(studio)}/SKILL.md)`));
  }
  check("Senarist sahne yazamaz, Animator yazar", video.videoDenyPaths(repo, studio, "senarist").some((d) => d.endsWith("scene.py)")) && !video.videoDenyPaths(repo, studio, "video").some((d) => d.endsWith("scene.py)")));
  check("Denetci senaryo ve sahneye dokunamaz", ["scene.py)", "script.json)"].every((e) => video.videoDenyPaths(repo, studio, "video-denetci").some((d) => d.endsWith(e))));

  check("gozler ve kulaklar: Animator ve Denetci filme yakindan bakar ve sesi okur", ["video", "video-denetci"].every((r) => ["dinle", "denetle"].every((s) => video.videoTools(r).includes(`studio.mjs ${s} *)`))) && !video.videoTools("senarist").includes("dinle"));

  // Dosya esitleme ve film acma
  check("esitleme: video kayitlari gider", ["roller/video/isler.json", "roller/senarist/durum.json", "roller/video-denetci/defter.md", "roller/video/dersler.json", "roller/video-goz/durum.json", "roller/video-goz/defter.md", "roller/video-goz/karne.json", "roller/video-agy/durum.json", "roller/senarist-agy/defter.md", "roller/video-denetci-agy/durum.json", "approvals/pending/2026-12-25-video-senaryo-bir-top.md", "raporlar/video/2026-12-26-stok-bir-top.md"].every(isSafePath));
  check("esitleme: rol ve program dosyasi gitmez", !["roller/video/rol.md", "roller/video-agy/rol.md", "roller/senarist/istem.md", "scripts/video/akis.mjs", "approvals/decided/2026-12-25-video-film-bir-top.md"].some(isSafePath));
  check("telegram: onay filmi ve biten film yollanir, cekim yollanmaz", video.needsTelegram("bir-top:film-gonder") && video.needsTelegram("bir-top:master") && !video.needsTelegram("bir-top:render") && !video.needsTelegram(undefined));
  const isler = (aksama, durum = "render") => w(repo, "roller/video/isler.json", JSON.stringify({ version: 1, isler: [{ id: "bir-top", baslik: "Bir top", durum, aksama }] }));
  isler({ adim: "render", n: 2, sebep: "Blender 4 kez çöktü" });
  check("aksama sahibin dilinde gorunur", /^Çizim durdu \(2\. kez\), kendiliğinden yeniden denenecek: Bir top\. Neden: Blender 4 kez çöktü$/.test(video.aksamaTr(repo)), video.aksamaTr(repo));
  isler({ adim: "render", n: 0, sebep: "low memory" }); check("mesgul bilgisayar aksama degil, bekleme", /^Çizim bekliyor/.test(video.aksamaTr(repo)));
  isler({ adim: "render", n: 2, sebep: "x" }, "goz"); check("biten adimin aksamasi gorunmez", video.aksamaTr(repo) === ""); isler(undefined); check("aksama yoksa bos", video.aksamaTr(repo) === "");
  w(studio, "out/bir-top/film.mp4", "x");
  check("film adi onaydan bulunur", video.filmOf(repo, "2026-12-26-video-film-bir-top.md") === path.join(studio, "out", "bir-top", "film.mp4") && !!video.filmOf(repo, "2026-12-26-video-film-bir-top-2.md"));
  check("film yolu disari cikamaz", video.filmOf(repo, "2026-12-26-video-film-..-x.md") === null && video.filmOf(repo, "2026-12-26-video-film-yok-olan.md") === null && video.filmOf(repo, "../a.md") === null);
  const err = async (f) => { try { await f(); return ""; } catch (e) { return String(e.message || e); } };
  check("Duzelt notsuz olmaz", /Ne değişsin/.test(await err(() => decide({ repoPath: repo, appPath: "" }, "2026-12-26-video-film-bir-top.md", "revise", " "))));
  check("Duzelt baska onaylarda yok", /yalnız tasarım ve video/.test(await err(() => decide({ repoPath: repo, appPath: "" }, "2026-12-26-build-x.md", "revise", "not"))));

  // Calisan program gorunumu
  check("program yokken bos", video.runningProgram(repo) === null);
  w(repo, ".atolye/video/program.json", { id: "bir-top", adim: "render", pid: process.pid, at: new Date().toISOString() });
  check("film cekimi gorunur", video.runningProgram(repo)?.adim === "render");
  w(repo, ".atolye/video/sonuc.json", { ok: true });
  check("sonuc yazilinca biter", video.runningProgram(repo) === null);

  // Sahte claude ile baslatma
  const argsFile = path.join(T, "args.json"), fake = path.join(T, "fake-claude.cjs");
  fs.writeFileSync(fake, `require("fs").writeFileSync(${JSON.stringify(argsFile)}, JSON.stringify({a:process.argv.slice(2),cwd:process.cwd()}));\nprocess.stdin.resume();process.stdin.on("end",()=>{console.log(JSON.stringify({type:"result",result:"tamam"}));});`);
  Object.assign(process.env, { ATOLYE_SMOKE: "1", ATOLYE_FAKE_CLAUDE: fake, ATOLYE_FAKE_NODE: process.execPath });
  w(repo, "roster.json", { roles: [{ id: "video", model: "claude-opus", effort: "high" }] });
  const job = { karar: "model", sebep: "x", rol: "video", anahtar: "video:bir-top:sahne:0.0", istem: "Build.", studio };
  const closed = new Promise((res) => startVideo({ repoPath: repo, appPath: path.join(T, "uygulama") }, () => undefined, job, res));
  let locked = false;
  try { startVideo({ repoPath: repo, appPath: "" }, () => undefined, job); } catch { locked = true; }
  check("ayni anda tek ajan", locked && isRunning("video"));
  const ok = await closed, got = JSON.parse(fs.readFileSync(argsFile, "utf8")), line = got.a.join(" ");
  check("sahte claude: opus + high, calisma klasoru studyo", line.includes("--model opus --effort high") && fs.realpathSync(got.cwd) === fs.realpathSync(studio), `${got.cwd} ${line.slice(0, 200)}`);
  check("sahte claude: ajan reposu ek klasor, uygulama reposu yok", got.a[got.a.indexOf("--add-dir") + 1] === repo && !line.includes("uygulama"), line.slice(0, 400));
  check("sahte claude: git ve film uretimi yasak listesinde", /Bash\(git \*\)/.test(line) && /studio\.mjs uret\*/.test(line));
  check("kapaninca kilit acilir", ok === true && !isRunning());
  fs.rmSync(T, { recursive: true, force: true });
  console.log(failed ? `${failed} hata` : "hepsi yesil");
  process.exitCode = failed ? 1 : 0;
})();
