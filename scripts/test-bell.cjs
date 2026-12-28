// Zil + effort testi (npm run test:agents): gecici klasorlerle, gercek repolara ve kotaya dokunmaz.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { effortFor, claudeArgs, managerPrompt, pendingBells, pendingLocal, markBellsSeen, stuckAgents, takeStuckSlot, STUCK_DAILY_MAX, MANAGER_TOOLS, MANAGER_DENY } = require(path.resolve(process.argv[2]));

const T = fs.mkdtempSync(path.join(os.tmpdir(), "atolye-bell-"));
let failed = 0;
const check = (name, ok, detail = "") => { console.log(`${ok ? "ok  " : "HATA"} ${name}${ok ? "" : ` :: ${detail}`}`); if (!ok) failed++; };
const repo = path.join(T, "agents");
fs.mkdirSync(path.join(repo, "board", "zil", "pc"), { recursive: true });
fs.writeFileSync(path.join(repo, "roster.json"), JSON.stringify({ roles: [{ id: "quality", model: "claude-opus", effort: "medium" }, { id: "coach", model: "claude-opus" }, { id: "x", effort: "turbo" }] }));
const ayar = (mod) => fs.writeFileSync(path.join(repo, "board", "zil", "ayar.json"), JSON.stringify({ mod }));
const ring = (name) => fs.writeFileSync(path.join(repo, "board", "zil", "pc", `${name}.json`), JSON.stringify({ msg: `board/mesaj/${name}.md` }));
const seen = path.join(T, "zil-seen.json");

check("effort: roster'daki medium okunur", effortFor(repo, "quality") === "medium");
check("effort: yoksa ya da gecersizse null", effortFor(repo, "coach") === null && effortFor(repo, "x") === null && effortFor(repo, "yok") === null);
const a = claudeArgs({ model: "opus", effort: "medium", allowed: "Read" });
check("claude argumanlari --model opus --effort medium", a.join(" ").includes("--model opus --effort medium"), a.join(" "));
check("effort yoksa --effort eklenmez", !claudeArgs({ model: "opus", allowed: "Read" }).includes("--effort"));
check("sistem istemi dosyasi varsa eklenir", claudeArgs({ model: "opus", allowed: "Read", systemFile: __filename }).join(" ").includes("--append-system-prompt-file " + __filename));
check("sistem istemi dosyasi yoksa eklenmez", !claudeArgs({ model: "opus", allowed: "Read", systemFile: __filename + ".yok" }).includes("--append-system-prompt-file"));
const cfg = { repoPath: repo, appPath: "" };
check("yonetici posta kipi istemi: yalniz alarm + mesaj", /MAIL-ONLY RUN/.test(managerPrompt(cfg, "mail")) && !/MAIL-ONLY RUN/.test(managerPrompt(cfg)));
check("yonetici istemi kaliteyi auto-worker-quality'ye verir", /auto-worker-quality/.test(managerPrompt(cfg)) && !/Sonnet: quality/.test(managerPrompt(cfg)));
check("yonetici istemi yan ekibi kendi iscilerine verir", ["yan-raporcu", "yan-tasarim", "yan-build", "yan-github", "sistem-istemi.md"].every((w) => managerPrompt(cfg).includes(w)) && !/auto-worker \(Sonnet: design, reporter/.test(managerPrompt(cfg)));

ayar("pc");
ring("eski");
check("ilk calisma: eski zil calmaz (goruldu yazilir)", pendingBells(repo, seen).length === 0 && JSON.parse(fs.readFileSync(seen, "utf8")).seen.includes("eski.json"));
ring("yeni");
check("yeni zil bulunur", JSON.stringify(pendingBells(repo, seen)) === '["yeni.json"]');
markBellsSeen(seen, ["yeni.json"]);
check("goruldu yazilinca ikinci kez calmaz", pendingBells(repo, seen).length === 0);
ring("uc");
ayar("bulut");
check("zil bulutta ya da kapaliyken PC calmaz", pendingBells(repo, seen).length === 0);
ayar("ikisi");
check("ikisi kipinde PC calar", JSON.stringify(pendingBells(repo, seen)) === '["uc.json"]');
fs.writeFileSync(path.join(repo, "board", "zil", "pc", "kotu ad;.json"), "{}");
check("garip adli dosya yok sayilir", !pendingBells(repo, seen).some((f) => f.includes(";")));

const ys = path.join(T, "yerel-seen.json");
const w = ["board/mesaj/2026-12-12-github-manager-esitleme-posts.md"];
check("yerel mesaj: zil bulutta da bulunur, ilk calismada da", JSON.stringify(pendingLocal(ys, w)) === JSON.stringify(w));
markBellsSeen(ys, w);
check("yerel mesaj: goruldu yazilinca tekrar baslatmaz", pendingLocal(ys, w).length === 0);
check("yerel mesaj: yenisi bulunur", pendingLocal(ys, [...w, "board/mesaj/x.md"]).join() === "board/mesaj/x.md");

// Takilan ajan -> yonetici (sahip 2026-12-13)
const S = path.join(T, "stuck");
const durum = (id, d) => { fs.mkdirSync(path.join(S, "roller", id), { recursive: true }); fs.writeFileSync(path.join(S, "roller", id, "durum.json"), JSON.stringify(d)); };
fs.mkdirSync(S, { recursive: true });
fs.writeFileSync(path.join(S, "roster.json"), JSON.stringify({ roles: [{ id: "manager" }, { id: "github" }, { id: "design" }, { id: "build" }, { id: "news" }, { id: "bridge", agent: false }, { id: "reporter" }, { id: "tech" }, { id: "store" }] }));
const now = Date.parse("2026-12-14T12:00:00Z");
durum("manager", { state: "blocked", blockedOn: "npm izni" });
durum("github", { state: "blocked", blockedOn: "Worker shell permission for npm in vision-classic", lastRun: "2026-12-13T21:30:00+03:00" });
durum("design", { state: "blocked", blockedOn: "owner: Onayla / Düzelt / Reddet" });
durum("build", { state: "blocked", blockedOn: "sahip cevabı bekleniyor" });
durum("news", { state: "working", lastRun: "2026-12-14T03:00:00Z", did: "bülten" });
durum("bridge", { state: "blocked", blockedOn: "kurulu değil" });
durum("tech", { state: "blocked", blockedOn: "Sahibin onayı bekleniyor (sponsor taslakları)" });
durum("store", { state: "blocked", blockedOn: "waiting for owner answer" });
durum("reporter", { state: "working", lastRun: "2026-12-14T10:00:00Z" });
const st = stuckAgents(S, now);
check("takilan ajan: teknik engel ve 6 saatlik calisma bulunur", st.map((s) => s.key.split("|")[0]).join() === "github,news", JSON.stringify(st));
check("takilan ajan: sahibi bekleyen, yonetici, ajan olmayan, yeni calisan haric", !st.some((s) => /^(design|build|manager|bridge|reporter|tech|store)\|/.test(s.key)));
check("takilan ajan: neden yonetici notunda", /vision-classic/.test(st[0].line));
const cf = path.join(T, "takilma-gun.json");
const takes = Array.from({ length: STUCK_DAILY_MAX + 1 }, () => takeStuckSlot(cf, "2026-12-14"));
check("takilma: gunde en cok 3 yonetici calismasi", takes.filter(Boolean).length === STUCK_DAILY_MAX && !takes[STUCK_DAILY_MAX]);
check("takilma: ertesi gun sayac sifirlanir", takeStuckSlot(cf, "2026-12-15"));
const sp = managerPrompt({ repoPath: repo, appPath: "" }, "stuck", "github blocked: x");
check("yonetici takilma kipi: duzeltir, gucunun disindaysa sahibe yazar", /STUCK-AGENT RUN/.test(sp) && /github blocked: x/.test(sp) && /outside your power/.test(sp));
check("izinler: npm --prefix kapisi, WebFetch/WebSearch, python unittest ve salt okunur komutlar (rtk bicimiyle)", ["WebFetch", "WebSearch", "Bash(python -m unittest*)", "Bash(rtk python -m unittest*)", "Bash(npm --prefix * run *)", "Bash(tail *)", "Bash(rtk read *)", "Bash(rtk ls *)", "Bash(rtk wc *)"].every((r) => MANAGER_TOOLS.split(",").includes(r)), MANAGER_TOOLS);
check("izinler: npm --prefix ile build ve kurulum yasak", ["Bash(npm --prefix * run build*)", "Bash(npm --prefix * install*)"].every((r) => MANAGER_DENY.split(",").includes(r)));
check("izinler: yonetici start:prod, zorla push, hook atlama ve dal silmeyi de yapamaz (sahip 2026-12-15)", ["Bash(npm run start:prod*)", "Bash(npm --prefix * run start:prod*)", "Bash(git push *+*)", "Bash(git * --force*)", "Bash(git * --no-verify*)", "Bash(git branch -D*)", "Bash(git checkout -- *)"].every((r) => MANAGER_DENY.split(",").includes(r)) && !MANAGER_DENY.split(",").some((r) => /release|git pull|git push\)|git push \*\)/.test(r)));
check("yonetici istemi: kilit kurali (working + lastRun, her cikista kapat)", /state working with lastRun now/.test(managerPrompt(cfg)) && /section 10/.test(managerPrompt(cfg)));

fs.rmSync(T, { recursive: true, force: true });
console.log(failed ? `${failed} hata` : "hepsi yesil");
process.exitCode = failed ? 1 : 0;
