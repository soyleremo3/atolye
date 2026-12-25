// Kopru testi (npm run test:bridge): sahte Antigravity evi + sahte agentapi, gecici klasorde.
// Gercek Antigravity'ye ve gercek ajan reposuna dokunmaz.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const T = fs.mkdtempSync(path.join(os.tmpdir(), "atolye-bridge-"));
let failed = 0;
process.on("exit", () => { if (failed) process.exitCode = 1; });
const HOME = path.join(T, "home");
const REPO = path.join(T, "repo");
const BIN = path.join(T, "bin");
fs.rmSync(HOME, { recursive: true, force: true });
fs.rmSync(REPO, { recursive: true, force: true });
fs.mkdirSync(path.join(HOME, "config", "sidecars", "google-task-taker"), { recursive: true });
fs.mkdirSync(REPO, { recursive: true });
fs.mkdirSync(BIN, { recursive: true });
const PROMPT = "Read ANAYASA.md first; it binds you.\nTake the \"highest\" ticket.";
fs.writeFileSync(path.join(HOME, "config", "sidecars", "google-task-taker", "sidecar.json"), JSON.stringify({ display_name: "Google task taker", args: ["CRON_TZ=Europe/Istanbul 0 19 * * 1-5", "agentapi", "new-conversation", "--model=gemini-4-argon-high", "--", PROMPT] }));
fs.writeFileSync(path.join(HOME, "config", "config.json"), JSON.stringify({ sidecars: { "atolye-now": { enabled: true } } }));
// sahte agentapi: argumanlari kaydeder, conversationId doner
fs.writeFileSync(path.join(BIN, "agentapi"), `require("fs").appendFileSync(${JSON.stringify(path.join(T, "calls.jsonl"))}, JSON.stringify(process.argv.slice(2)) + "\\n"); console.log(JSON.stringify({ response: { newConversation: { conversationId: "abcdef01-2345-6789-abcd-ef0123456789" } } }));`);
fs.rmSync(path.join(T, "calls.jsonl"), { force: true });

process.env.ATOLYE_AGY_HOME = HOME;
const b = require(path.resolve(process.argv[2]));
const check = (name, ok, detail = "") => { if (!ok) failed++; console.log(`${ok ? "GEÇTİ" : "KALDI"}  ${name}${detail ? "  — " + detail : ""}`); };
const bridge = () => spawnSync(process.execPath, [path.join(HOME, "config", "sidecars", "atolye-now", "atolye-now.cjs"), REPO], { cwd: BIN, encoding: "utf8", env: { ...process.env, ATOLYE_AGY_HOME: HOME, ATOLYE_AGENTAPI_EXE: process.execPath } });
const calls = () => { try { return fs.readFileSync(path.join(T, "calls.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
const result = () => JSON.parse(fs.readFileSync(path.join(REPO, ".atolye", "agy-now-result.json"), "utf8"));

(async () => {
  await b.installBridge(REPO);
  const sc = JSON.parse(fs.readFileSync(path.join(HOME, "config", "sidecars", "atolye-now", "sidecar.json"), "utf8"));
  check("kurulum: belgelenmiş schedule otomasyonu, dakikada bir, adı doğru", sc.builtin === "schedule" && sc.args[0] === "CRON_TZ=Europe/Istanbul * * * * *" && sc.display_name === "Atölye: şimdi çalıştır" && sc.args[3] === REPO, JSON.stringify(sc.args.slice(0, 2)));
  check("kurulum: izinler yalnız ajan reposu (diğerleriyle aynı biçim)", /^file:\/\/\//.test(sc.agent_permissions.workspace_uris[0]) && sc.agent_permissions.access_grants.length === 2, sc.agent_permissions.workspace_uris[0]);

  // hedef otomasyonun izinleri (Shoot: version7) kopruye eklenir; kopru baslattigi isi kendi izniyle calistirir
  const V7 = "file:///c:/x/version7";
  fs.mkdirSync(path.join(HOME, "config", "sidecars", "shoot"), { recursive: true });
  fs.writeFileSync(path.join(HOME, "config", "sidecars", "shoot", "sidecar.json"), JSON.stringify({ args: ["CRON_TZ=Europe/Istanbul 0 4 1 1 *", "agentapi", "new-conversation", "--model=gemini-4-neon-high", "--", "shoot"], agent_permissions: { workspace_uris: [sc.agent_permissions.workspace_uris[0], V7], access_grants: ["read_file(c:/x/version7)", "command(git push)", sc.agent_permissions.access_grants[0]] } }));
  await b.installBridge(REPO);
  const sc2 = JSON.parse(fs.readFileSync(path.join(HOME, "config", "sidecars", "atolye-now", "sidecar.json"), "utf8"));
  check("kurulum: Shoot'un izinleri köprüye eklenir, tekrar yok", sc2.agent_permissions.workspace_uris.length === 2 && sc2.agent_permissions.workspace_uris[1] === V7 && sc2.agent_permissions.access_grants.length === 4 && sc2.agent_permissions.access_grants.includes("command(git push)"), JSON.stringify(sc2.agent_permissions).slice(0, 200));
  fs.rmSync(path.join(HOME, "config", "sidecars", "shoot"), { recursive: true, force: true });
  await b.installBridge(REPO);

  let r0 = bridge();
  check("istek yokken hiçbir şey yapmaz", r0.status === 0 && calls().length === 0 && !fs.existsSync(path.join(REPO, ".atolye", "agy-now-result.json")));

  let threw = "";
  try { await b.requestRun(REPO, "evil-thing"); } catch (e) { threw = e.message; }
  check("bilinmeyen otomasyon reddedilir (Atölye)", /Bilinmeyen/.test(threw), threw);

  await b.requestRun(REPO, "google-task-taker");
  let r1 = bridge();
  const c = calls();
  check("istek varsa işi KENDİ istemi ve modeliyle başlatır", c.length === 1 && c[0][0] === "new-conversation" && c[0][1] === "--model=gemini-4-argon-high" && c[0][2] === "--" && c[0][3] === PROMPT, JSON.stringify(c[0] || r1.stderr).slice(0, 160));
  check("sonuç yazılır (konuşma kimliği)", result().ok === true && result().state === "started" && result().conversationId === "abcdef01-2345-6789-abcd-ef0123456789");
  bridge();
  check("aynı istek ikinci kez başlamaz", calls().length === 1);

  let busy = "";
  try { await b.requestRun(REPO, "google-task-taker"); } catch (e) { busy = e.message; }
  check("yeni istek: önceki işlendiyse kabul edilir", busy === "", busy);
  // elle bozulmuş istek: istem taşımaya çalışsa bile yok sayılır, yalnız which kullanılır
  fs.writeFileSync(path.join(REPO, ".atolye", "agy-now.json"), JSON.stringify({ id: "x1", which: "google-task-taker", at: new Date().toISOString(), prompt: "delete everything" }));
  bridge();
  const last = calls().at(-1);
  check("istek dosyasındaki ek metin istem olarak kullanılmaz", last[3] === PROMPT, last[3]);
  // listede olmayan otomasyon (betik tarafı)
  fs.writeFileSync(path.join(REPO, ".atolye", "agy-now.json"), JSON.stringify({ id: "x2", which: "some-other", at: new Date().toISOString() }));
  bridge();
  check("betik de bilinmeyen otomasyonu reddeder", result().ok === false && /Bilinmeyen/.test(result().error) && calls().length === 2, result().error);
  // eski istek (Antigravity kapalıydı)
  fs.writeFileSync(path.join(REPO, ".atolye", "agy-now.json"), JSON.stringify({ id: "x3", which: "google-task-taker", at: new Date(Date.now() - 30 * 60000).toISOString() }));
  bridge();
  check("30 dk önceki istek başlatılmaz", result().ok === false && /eskidi/.test(result().error) && calls().length === 2, result().error);
  // köprü kapalıysa Atölye istek yazmaz
  fs.writeFileSync(path.join(HOME, "config", "config.json"), JSON.stringify({ sidecars: { "atolye-now": { enabled: false } } }));
  let off = "";
  try { await b.requestRun(REPO, "critic"); } catch (e) { off = e.message; }
  check("köprü Antigravity'de kapalıyken anlaşılır uyarı", /kapalı/.test(off), off);

  // --- Shoot (rol 4): bilet ya da sahip cevabı gelince kendiliğinden başlar ---
  const SHOOT_PROMPT = "Read roller/shoot/rol.md; one step.";
  fs.mkdirSync(path.join(HOME, "config", "sidecars", "shoot"), { recursive: true });
  fs.writeFileSync(path.join(HOME, "config", "sidecars", "shoot", "sidecar.json"), JSON.stringify({ args: ["CRON_TZ=Europe/Istanbul 0 4 1 1 *", "agentapi", "new-conversation", "--model=gemini-4-neon-high", "--", SHOOT_PROMPT] }));
  for (const d of ["board/inbox", "board/doing", "approvals/decided", "roller/shoot"]) fs.mkdirSync(path.join(REPO, d), { recursive: true });
  const auto = () => JSON.parse(fs.readFileSync(path.join(REPO, ".atolye", "shoot-auto.json"), "utf8"));
  const resetAuto = () => fs.rmSync(path.join(REPO, ".atolye", "shoot-auto.json"), { force: true });
  const durum = (o) => fs.writeFileSync(path.join(REPO, "roller", "shoot", "durum.json"), JSON.stringify(Object.assign({ role: "shoot", lastRun: new Date(Date.now() - 3600000).toISOString() }, o)));
  const shootCalls = () => calls().filter((c) => c[c.length - 1] === SHOOT_PROMPT).length;
  durum({ state: "done" });
  fs.writeFileSync(path.join(REPO, "board", "inbox", "2026-12-09-agy-x.md"), "---\nfor: agy\nrole: tech\n---\n# x\n");
  bridge();
  check("Shoot: başka rolün bileti Shoot'u başlatmaz", shootCalls() === 0);
  fs.writeFileSync(path.join(REPO, "board", "inbox", "2026-12-09-engine.md"), "---\nfor: shoot\nrole: shoot\nscore: 20\n---\n# e\n");
  bridge();
  check("Shoot: yeni for: shoot bileti Shoot'u kendi istemi ve modeliyle başlatır", shootCalls() === 1 && calls().at(-1)[1] === "--model=gemini-4-neon-high" && auto().ok === true && auto().why === "yeni iş", JSON.stringify(auto()));
  bridge();
  check("Shoot: 15 dk içinde ikinci kez başlamaz", shootCalls() === 1);
  resetAuto(); durum({ state: "working", lastRun: new Date().toISOString() });
  bridge();
  check("Shoot: çalışırken yeniden başlamaz", shootCalls() === 1);
  resetAuto(); durum({ state: "blocked" });
  bridge();
  check("Shoot: sahibin cevabını beklerken başlamaz", shootCalls() === 1);
  fs.writeFileSync(path.join(REPO, "approvals", "decided", "2026-12-09-shoot-q.md"), "---\ndecision: approved\nfrom: shoot\naction: question\n---\n# q\n");
  bridge();
  check("Shoot: sahip cevaplayınca başlar", shootCalls() === 2 && auto().why === "sahip cevapladı", JSON.stringify(auto()));
  resetAuto(); durum({ state: "done", lastRun: new Date(Date.now() + 60000).toISOString() });
  fs.rmSync(path.join(REPO, "board", "inbox", "2026-12-09-engine.md"));
  bridge();
  check("Shoot: iş yokken model kullanmaz", shootCalls() === 2);
  fs.writeFileSync(path.join(REPO, ".atolye", "shoot-auto.json"), JSON.stringify({ lastStart: new Date(Date.now() - 3600000).toISOString(), day: new Date().toISOString().slice(0, 10), count: 6 }));
  fs.writeFileSync(path.join(REPO, "board", "inbox", "2026-12-09-engine2.md"), "---\nfor: shoot\n---\n# e2\n");
  bridge();
  check("Shoot: günde en fazla 6 kez başlar", shootCalls() === 2);
  // Eski bilet inbox'ta kaldi (Shoot yapamadi): son calismadan sonra degismedikce tekrar baslatmaz
  resetAuto(); durum({ state: "done", lastRun: new Date(Date.now() + 60000).toISOString() });
  bridge();
  check("Shoot: son çalışmadan eski bilet yüzünden yeniden başlamaz", shootCalls() === 2, JSON.stringify(calls().slice(-1)));
  // "İşe devam": doing'deki bilete son başlatmadan beri dokunulmadıysa ilerleme yok, boşuna başlamaz
  fs.rmSync(path.join(REPO, "board", "inbox", "2026-12-09-engine2.md"), { force: true });
  fs.rmSync(path.join(REPO, "approvals", "decided", "2026-12-09-shoot-q.md"), { force: true });
  const doingF = path.join(REPO, "board", "doing", "2026-12-09-engine3.md");
  fs.writeFileSync(doingF, "---\nfor: shoot\nrole: shoot\n---\n# e3\n");
  const ago = (ms) => new Date(Date.now() - ms);
  const setAuto = () => fs.writeFileSync(path.join(REPO, ".atolye", "shoot-auto.json"), JSON.stringify({ lastStart: ago(3600000).toISOString(), day: new Date().toISOString().slice(0, 10), count: 1 }));
  durum({ state: "done", lastRun: ago(1800000).toISOString() });
  setAuto();
  fs.utimesSync(doingF, ago(7200000), ago(7200000));
  bridge();
  check("Shoot: doing bileti son başlatmadan beri değişmediyse 'işe devam' başlatmaz", shootCalls() === 2, JSON.stringify(auto()));
  fs.utimesSync(doingF, new Date(), new Date());
  bridge();
  check("Shoot: doing biletine dokunulduysa 'işe devam' başlar", shootCalls() === 3 && auto().why === "işe devam", JSON.stringify(auto()));
  fs.rmSync(doingF, { force: true });
  // Shoot çalışırken gelen bilet (son başlatmadan sonra, Shoot kapanış yazmadan önce): Shoot onu görmedi, bitince başlar
  const midF = path.join(REPO, "board", "inbox", "2026-12-09-engine4.md");
  fs.writeFileSync(midF, "---\nfor: shoot\n---\n# e4\n");
  fs.utimesSync(midF, ago(2700000), ago(2700000));
  durum({ state: "done", lastRun: ago(1800000).toISOString() });
  setAuto();
  bridge();
  check("Shoot: çalışırken gelen bilet bitince Shoot'u başlatır", shootCalls() === 4 && auto().why === "yeni iş", JSON.stringify(auto()));
  fs.rmSync(midF, { force: true });

  // --- Mağaza (rol 7): is.json'daki iş, saati gelince ---
  const HOUR = 3600000;
  const side = (id, model, prompt) => {
    fs.mkdirSync(path.join(HOME, "config", "sidecars", id), { recursive: true });
    fs.writeFileSync(path.join(HOME, "config", "sidecars", id, "sidecar.json"), JSON.stringify({ args: ["CRON_TZ=Europe/Istanbul 0 4 1 1 *", "agentapi", "new-conversation", `--model=${model}`, "--", prompt] }));
  };
  side("store", "gemini-4-neon-high", "store run");
  side("store-check", "claude-sonnet-5-5-medium", "store check");
  fs.mkdirSync(path.join(REPO, "roller", "store", "kaynak"), { recursive: true });
  const startsF = path.join(REPO, ".atolye", "store-auto.json");
  const job = (o) => fs.writeFileSync(path.join(REPO, "roller", "store", "is.json"), JSON.stringify({ calistir: "store", anahtar: "bir#1#x", enErken: new Date(Date.now() - 60000).toISOString(), bitis: "roller/store/kaynak/bir.json", deneme: 1, ...o }));
  const starts = (list) => fs.writeFileSync(startsF, JSON.stringify({ starts: list.map(([anahtar, ago]) => ({ anahtar, at: new Date(Date.now() - ago).toISOString(), ok: true })) }));
  const log = () => JSON.parse(fs.readFileSync(startsF, "utf8")).starts;
  const storeCalls = () => calls().filter((c) => /^store /.test(c[c.length - 1])).length;
  const tick = () => { const n = storeCalls(); bridge(); return storeCalls() - n; };
  check("Mağaza: is.json yokken başlamaz", tick() === 0);
  job({ calistir: null });
  check("Mağaza: iş yokken model kullanmaz", tick() === 0);
  job({ enErken: new Date(Date.now() + HOUR).toISOString() });
  check("Mağaza: saati gelmeden başlamaz", tick() === 0);
  job({ enErken: "bozuk" });
  check("Mağaza: bozuk tarihle başlamaz", tick() === 0);
  job({ calistir: "critic" });
  check("Mağaza: iş dosyası başka otomasyon başlatamaz", tick() === 0);
  job({});
  check("Mağaza: saati gelince kendi istemi ve modeliyle başlar", tick() === 1 && calls().at(-1)[1] === "--model=gemini-4-neon-high" && log().length === 1 && log()[0].ok === true && log()[0].anahtar === "bir#1#x", JSON.stringify(log()));
  check("Mağaza: sonraki dakikada ikinci kez başlamaz", tick() === 0);
  job({ calistir: "store-check", anahtar: "bir#2#x", bitis: "roller/store/denetim/bir.json", deneme: 2 });
  check("Mağaza: araştırma başladıktan hemen sonra denetçi başlamaz (5 dk)", tick() === 0);
  starts([["bir#1#x", 10 * 60000]]);
  check("Mağaza: denetçi Sonnet ile başlar", tick() === 1 && calls().at(-1)[1] === "--model=claude-sonnet-5-5-medium");
  job({}); starts([["bir#1#x", 2 * HOUR]]);
  check("Mağaza: 90 dakika sonra bitmemişse yeniden dener", tick() === 1 && log().length === 2);
  starts([["bir#1#x", 6 * HOUR], ["bir#1#x", 4 * HOUR], ["bir#1#x", 2 * HOUR]]);
  check("Mağaza: aynı iş en çok 3 kez başlar", tick() === 0);
  starts(Array.from({ length: 8 }, (_, i) => [`k${i}`, (i + 1) * HOUR]));
  check("Mağaza: günde en çok 8 başlatma", tick() === 0);
  starts([]);
  fs.writeFileSync(path.join(REPO, "roller", "store", "kaynak", "bir.json"), JSON.stringify({ bolum: "bir", deneme: 1, bitti: true }));
  check("Mağaza: biten iş yeniden başlamaz", tick() === 0);
  job({ deneme: 2, anahtar: "bir#2#x" });
  check("Mağaza: eski denemenin dosyası yeni denemeyi durdurmaz", tick() === 1);
  // elle "Şimdi": saati beklemez ama sayaca girer; iş yoksa anlaşılır hata
  fs.rmSync(path.join(REPO, "roller", "store", "kaynak", "bir.json")); starts([]);
  job({ enErken: new Date(Date.now() + HOUR).toISOString() });
  const ask = (id) => fs.writeFileSync(path.join(REPO, ".atolye", "agy-now.json"), JSON.stringify({ id, which: "store", at: new Date().toISOString() }));
  ask("m1");
  check("Mağaza: elle başlatma tek iş başlatır ve sayılır", tick() === 1 && result().ok === true && log().length === 1);
  job({ calistir: null }); ask("m2");
  check("Mağaza: iş yokken elle başlatma model kullanmaz, nedenini söyler", tick() === 0 && result().ok === false && /işi yok/.test(result().error), result().error);

  // --- Büyüme (rol 3): is.json'daki iş (salı/cuma 19:00 ya da bilet); sayfaları ve işi akış programı yazar ---
  job({ calistir: null }); starts([]);
  side("growth", "gemini-4-neon-high", "growth run");
  fs.mkdirSync(path.join(REPO, "roller", "growth", "kaynak"), { recursive: true });
  const gF = path.join(REPO, ".atolye", "growth-auto.json");
  const gJob = (o) => fs.writeFileSync(path.join(REPO, "roller", "growth", "is.json"), JSON.stringify({ calistir: "growth", anahtar: "2026-12-11#1", enErken: new Date(Date.now() - 60000).toISOString(), kaynak: "roller/growth/kaynak/2026-12-11.json", deneme: 1, ...o }));
  const gStarts = (list) => fs.writeFileSync(gF, JSON.stringify({ starts: list.map(([anahtar, ago]) => ({ anahtar, at: new Date(Date.now() - ago).toISOString(), ok: true })) }));
  const gLog = () => JSON.parse(fs.readFileSync(gF, "utf8")).starts;
  const gCalls = () => calls().filter((c) => /^growth /.test(c[c.length - 1])).length;
  const gTick = () => { const n = gCalls(); bridge(); return gCalls() - n; };
  check("Büyüme: is.json yokken başlamaz", gTick() === 0);
  gJob({ calistir: "" });
  check("Büyüme: iş yokken model kullanmaz", gTick() === 0);
  gJob({ calistir: "store" });
  check("Büyüme: iş dosyası başka otomasyon başlatamaz", gTick() === 0);
  gJob({});
  check("Büyüme: iş gelince kendi istemi ve modeliyle başlar", gTick() === 1 && calls().at(-1)[1] === "--model=gemini-4-neon-high" && gLog().length === 1 && gLog()[0].ok === true, JSON.stringify(gLog()));
  check("Büyüme: sonraki dakikada ikinci kez başlamaz", gTick() === 0);
  gStarts([["2026-12-11#1", 2 * HOUR]]);
  check("Büyüme: 60 dakika sonra bitmemişse bir kez daha dener", gTick() === 1 && gLog().length === 2);
  gStarts([["2026-12-11#1", 4 * HOUR], ["2026-12-11#1", 2 * HOUR]]);
  check("Büyüme: aynı deneme en çok 2 kez başlar", gTick() === 0);
  gJob({ anahtar: "2026-12-11#2", deneme: 2 });
  check("Büyüme: düzeltme turu yeni deneme olarak başlar", gTick() === 1);
  gStarts([]); gJob({});
  fs.writeFileSync(path.join(REPO, "roller", "growth", "kaynak", "2026-12-11.json"), JSON.stringify({ deneme: 1, bitti: true }));
  check("Büyüme: ajan bitirince yeniden başlamaz", gTick() === 0);
  gStarts(Array.from({ length: 6 }, (_, i) => [`g${i}`, (i + 1) * HOUR]));
  gJob({ anahtar: "2026-12-11#3", deneme: 3 });
  check("Büyüme: günde en çok 6 başlatma", gTick() === 0);
  gStarts([]); gJob({ calistir: "" });
  fs.writeFileSync(path.join(REPO, ".atolye", "agy-now.json"), JSON.stringify({ id: "g1", which: "growth", at: new Date().toISOString() }));
  check("Büyüme: iş yokken elle başlatma model kullanmaz, nedenini söyler", gTick() === 0 && result().ok === false && /işi yok/.test(result().error), result().error);
  gJob({ anahtar: "2026-12-11#4", deneme: 4 });
  fs.writeFileSync(path.join(REPO, ".atolye", "agy-now.json"), JSON.stringify({ id: "g2", which: "growth", at: new Date().toISOString() }));
  check("Büyüme: elle başlatma işi başlatır ve sayılır", gTick() === 1 && result().ok === true && gLog().length === 1);

  // --- Haberler (rol 29): aynı iş dosyası düzeni, otomasyon klasörü news-and-learning ---
  gJob({ calistir: "" });
  side("news-and-learning", "gemini-4-neon-high", "news run");
  const nF = path.join(REPO, ".atolye", "news-auto.json");
  const nJob = (o) => fs.writeFileSync(path.join(REPO, "roller", "news", "is.json"), JSON.stringify({ calistir: "news", anahtar: "2026-12-15-acil#1", enErken: new Date(Date.now() - 60000).toISOString(), kaynak: "roller/news/kaynak/2026-12-15-acil.json", deneme: 1, ...o }));
  const nCalls = () => calls().filter((c) => /^news /.test(c[c.length - 1])).length;
  const nTick = () => { const n = nCalls(); bridge(); return nCalls() - n; };
  fs.mkdirSync(path.join(REPO, "roller", "news", "kaynak"), { recursive: true });
  check("Haberler: is.json yokken başlamaz", nTick() === 0);
  nJob({ calistir: "growth" });
  check("Haberler: iş dosyası başka otomasyon başlatamaz", nTick() === 0);
  nJob({});
  check("Haberler: iş gelince news-and-learning otomasyonuyla başlar", nTick() === 1 && calls().at(-1)[1] === "--model=gemini-4-neon-high" && JSON.parse(fs.readFileSync(nF, "utf8")).starts.length === 1);
  check("Haberler: sonraki dakikada ikinci kez başlamaz", nTick() === 0);
  fs.writeFileSync(path.join(REPO, "roller", "news", "kaynak", "2026-12-15-acil.json"), JSON.stringify({ deneme: 1, bitti: true, haber: false }));
  fs.writeFileSync(nF, JSON.stringify({ starts: [] }));
  check("Haberler: ajan bitirince yeniden başlamaz", nTick() === 0);
  nJob({ calistir: "" });
  fs.writeFileSync(path.join(REPO, ".atolye", "agy-now.json"), JSON.stringify({ id: "n1", which: "news-and-learning", at: new Date().toISOString() }));
  check("Haberler: iş yokken elle başlatma model kullanmaz, nedenini söyler", nTick() === 0 && result().ok === false && /Haberler ajanının şu an işi yok/.test(result().error), result().error);
  // --- AGY video ekibi (rol 34-36): uzun iş, tek başlatma; yeniden denemeyi şef program yeni numarayla ister ---
  side("video-agy", "gemini-4-neon-high", "videoagy run");
  fs.mkdirSync(path.join(REPO, "roller", "video-agy"), { recursive: true });
  const vF = path.join(REPO, ".atolye", "video-agy-auto.json");
  const vJob = (o) => fs.writeFileSync(path.join(REPO, "roller", "video-agy", "is.json"), JSON.stringify({ calistir: "video-agy", anahtar: "a#1", enErken: new Date(Date.now() - 60000).toISOString(), kaynak: ".atolye/video-agy/video-agy-1.json", deneme: 1, tekrarYok: true, ...o }));
  const vStarts = (list) => fs.writeFileSync(vF, JSON.stringify({ starts: list.map(([anahtar, ago]) => ({ anahtar, at: new Date(Date.now() - ago).toISOString(), ok: true })) }));
  const vCalls = () => calls().filter((c) => /^videoagy /.test(c[c.length - 1])).length;
  const vTick = () => { const n = vCalls(); bridge(); return vCalls() - n; };
  vJob({}); check("AGY video: iş gelince kendi istemi ve modeliyle başlar", vTick() === 1);
  vStarts([["a#1", 5 * HOUR]]); check("AGY video: uzun iş ikinci kez başlatılmaz", vTick() === 0);
  vJob({ anahtar: "a#2", deneme: 2, kaynak: ".atolye/video-agy/video-agy-2.json" }); check("AGY video: şefin yeni denemesi başlar", vTick() === 1);
  vStarts(Array.from({ length: 8 }, (_, i) => [`v${i}`, (i + 1) * HOUR])); vJob({ anahtar: "a#3", deneme: 3 }); check("AGY video: günde en çok 8 başlatma", vTick() === 0);
  vJob({ calistir: "" });
  // --- Görev alıcı: cron yok; yalnız `for: agy` bileti varsa başlar (sahip 2026-12-15) ---
  const taskCalls = () => calls().filter((c) => c[c.length - 1] === PROMPT && c[1] === "--model=gemini-4-argon-high").length;
  const tF = path.join(REPO, ".atolye", "task-auto.json");
  const tickF = path.join(REPO, "board", "inbox", "2026-12-15-agy-research.md");
  fs.rmSync(path.join(REPO, ".atolye", "agy-now.json"), { force: true });
  fs.rmSync(path.join(REPO, "board", "inbox", "2026-12-09-agy-x.md"), { force: true });
  const t0 = taskCalls();
  bridge();
  check("Görev alıcı: for: agy bileti yokken model açılmaz", taskCalls() === t0 && !fs.existsSync(tF));
  fs.writeFileSync(path.join(REPO, "board", "inbox", "2026-12-15-tech-x.md"), "---\nfor: agy\nrole: tech\n---\n# t\n");
  fs.writeFileSync(path.join(REPO, "board", "inbox", "2026-12-15-claude.md"), "---\nfor: claude\nrole: coach\n---\n# c\n");
  bridge();
  check("Görev alıcı: role: tech ya da başka hedefli bilet onu başlatmaz", taskCalls() === t0);
  fs.writeFileSync(tickF, "---\nfor: agy\nrole: growth\nfrom: manager\n---\n# r\n");
  bridge();
  check("Görev alıcı: for: agy bileti gelince kendi istemi ve modeliyle başlar", taskCalls() === t0 + 1 && JSON.parse(fs.readFileSync(tF, "utf8")).starts[0].ok === true);
  bridge();
  check("Görev alıcı: aynı bilet için ikinci dakikada başlamaz", taskCalls() === t0 + 1);
  const old = (m) => new Date(Date.now() - m * 60000).toISOString();
  const keyOf = JSON.parse(fs.readFileSync(tF, "utf8")).starts[0].anahtar;
  fs.writeFileSync(tF, JSON.stringify({ starts: [{ anahtar: keyOf, at: old(90), ok: true }] }));
  bridge();
  check("Görev alıcı: 60 dk sonra bilet hâlâ duruyorsa bir kez daha dener", taskCalls() === t0 + 2);
  fs.writeFileSync(tF, JSON.stringify({ starts: [{ anahtar: keyOf, at: old(300), ok: true }, { anahtar: keyOf, at: old(200), ok: true }] }));
  bridge();
  check("Görev alıcı: aynı bilet için en çok 2 deneme (model işleyemezse döngü yok)", taskCalls() === t0 + 2);
  check("Köprü betiği Görev alıcı işaretini taşır", /taskAuto\(\);/.test(b.BRIDGE_SCRIPT));
  check("Köprü betiği Büyüme ve Haberler işaretlerini taşır", /jobAuto\("growth", "growth"\)/.test(b.BRIDGE_SCRIPT) && /jobAuto\("news", "news-and-learning"\)/.test(b.BRIDGE_SCRIPT));
  check("Köprü betiği Film gözünü de başlatır", /jobAuto\("video-goz", "film-eye"\)/.test(b.BRIDGE_SCRIPT) && /"video-goz":"film-eye"/.test(b.BRIDGE_SCRIPT));
})();
