// Yonetici tur kayitlari (durum/yonetici-slot.json) ve "Yarida kaldi" okunusu. Gercek dosya varsa onunla da denenir.
const fs = require("fs");
const path = require("path");
const m = require(path.resolve(process.argv[2]));
let failed = 0;
const check = (name, ok, detail = "") => { console.log(`${ok ? "ok  " : "HATA"} ${name}${ok ? "" : ` :: ${detail}`}`); if (!ok) failed++; };

check("tamam/kismen/bos/basarisiz/atlandi tonlari",
  m.slotTone("tamam (bulut): x") === "ok" && m.slotTone("kismen: y") === "part" && m.slotTone("bos: preflight idle") === "idle" &&
  m.slotTone("basarisiz: kota doldu") === "fail" && m.slotTone("Başarısız: kota") === "fail" && m.slotTone("atlandı: PC kapalı") === "skip" && m.slotTone("") === "idle");
check("ayrinti iki noktadan sonra", m.slotDetail("kismen: v7 iPad") === "v7 iPad" && m.slotDetail("tamam") === "");
check("Telegram etiketi", m.slotLabel("telegram-14:15") === "Telegram 14:15" && m.slotLabel("21:30") === "21:30");
check("slotAt Istanbul ISO", m.slotAt({ date: "2026-12-14", slot: "21:30", where: "pc", result: "" }) === "2026-12-14T21:30:00+03:00" && m.slotAt({ date: "2026-12-14", slot: "x", where: "pc", result: "" }) === null);
check("Yarida kaldi iki bicimde", m.interrupted("Yarıda kaldı (kapanış yazılmadan bitti, Atölye kapattı): x") && m.interrupted("iş (yarıda kaldı)") && !m.interrupted("Local 21:30 slot done"));

// 2026-12-14 20:00 Istanbul = 17:00Z
const now = Date.parse("2026-12-14T17:00:00Z");
const runs = [
  { date: "2026-12-13", slot: "21:30", where: "pc", result: "kismen: dun" },
  { date: "2026-12-14", slot: "11:30", where: "cloud", result: "bos: preflight idle" },
  { date: "2026-12-14", slot: "telegram-14:20", where: "pc", result: "tamam: not" },
];
const chips = m.slotChips(runs, now);
check("3 planli tur + telegram", chips.length === 4 && chips.map((c) => c.label).join() === "11:30,19:10,21:30,Telegram 14:20", chips.map((c) => c.label).join());
check("11:30 bitti(bos), 19:10 kayit yok (saati gecti), 21:30 bekliyor",
  chips[0].state === "done" && chips[0].tone === "idle" && chips[1].state === "missed" && chips[2].state === "waiting");
check("dunun 21:30'u bugune sayilmaz", chips[2].run === null);
check("lastSlotAt yer filtresi", m.lastSlotAt(runs, "11:30", "cloud") === "2026-12-14T11:30:00+03:00" && m.lastSlotAt(runs, "11:30", "pc") === null && m.lastSlotAt(runs, "21:30") === "2026-12-13T21:30:00+03:00");
check("gece yarisi: 21:30Z (00:30 ertesi gun) yeni gun", m.istanbulDay(Date.parse("2026-12-14T21:30:00Z")) === "2026-12-15");

// calisan tur: kaydi tur bitince yazilir; durum.json "working" + lastRun tur saatinden sonra => "calisiyor"
const work = (state, lastRun) => ({ state, lastRun });
const runsNoNight = runs.filter((r) => r.slot !== "11:30");
let w = m.slotChips(runsNoNight, now, work("working", "2026-12-14T19:12:00+03:00"));
check("working + lastRun 19:12: 19:10 turu calisiyor, 11:30 hala kayit yok", w[1].state === "running" && w[0].state === "missed" && w[2].state === "waiting", w.map((c) => c.state).join());
w = m.slotChips(runsNoNight, now, work("done", "2026-12-14T19:12:00+03:00"));
check("done ise calisiyor denmez", w[1].state === "missed");
w = m.slotChips(runsNoNight, now, work("working", "2026-12-14T15:00:00+03:00"));
check("3 saatten eski working kilidi calisiyor sayilmaz", w[1].state === "missed" && w[0].state === "missed", w.map((c) => c.state).join());
w = m.slotChips(runsNoNight, now, work("working", "2026-12-13T19:12:00+03:00"));
check("dunun working kaydi bugunun turunu calisiyor yapmaz", w.every((c) => c.state !== "running"));
w = m.slotChips(runs, now, work("working", "2026-12-14T19:12:00+03:00"));
check("kaydi olan tur calisiyor olmaz (kayit onceliklidir)", w[0].state === "done" && w[1].state === "running");
w = m.slotChips(runsNoNight, now, work("working", "2026-12-14T19:05:00+03:00"));
check("lastRun 19:10 turundan once ise o tur calisiyor sayilmaz, 11:30 sayilir", w[1].state === "missed" && w[0].state === "running", w.map((c) => c.state).join());
check("work verilmezse eski davranis", m.slotChips(runsNoNight, now)[1].state === "missed");

const real = path.resolve(process.argv[3] || path.join(__dirname, "..", "..", "..", "Basketball APP", "basketball-agents"), "durum", "yonetici-slot.json");
if (fs.existsSync(real)) {
  const runsReal = JSON.parse(fs.readFileSync(real, "utf8")).runs;
  const c = m.slotChips(runsReal, now);
  check(`gercek kayit: ${runsReal.length} satir, her satirin tonu/zamani cozuluyor`, runsReal.every((r) => typeof m.slotTone(r.result) === "string" && (m.slotAt(r) || /^\d{2}:\d{2}$/.test(r.slot) === false)), "");
  console.log("   bugun (kayitla) rozetler:", c.map((x) => `${x.label}=${x.state}${x.tone ? "/" + x.tone : ""}`).join(" "));
}
if (failed) { console.log(`${failed} hata`); process.exit(1); }
console.log("yonetici tur testi gecti");
