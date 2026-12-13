// Zil + effort testi (npm run test:agents): gecici klasorlerle, gercek repolara ve kotaya dokunmaz.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { effortFor, claudeArgs, managerPrompt, pendingBells, pendingLocal, markBellsSeen } = require(path.resolve(process.argv[2]));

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

fs.rmSync(T, { recursive: true, force: true });
console.log(failed ? `${failed} hata` : "hepsi yesil");
process.exitCode = failed ? 1 : 0;
