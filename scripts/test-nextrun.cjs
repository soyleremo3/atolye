// Siradaki calisma saati (hub.nextRun): schedule.json saatleri Istanbul (+03:00), PC saat diliminden bagimsiz.
// Gercek schedule.json (basketball-agents) okunur; yoksa yalniz sabit durumlar denenir.
const fs = require("fs");
const path = require("path");
const { nextRun } = require(path.resolve(process.argv[2]));
let failed = 0;
const check = (name, ok, detail = "") => { console.log(`${ok ? "ok  " : "HATA"} ${name}${ok ? "" : ` :: ${detail}`}`); if (!ok) failed++; };
const ist = (iso) => { const r = nextRun(iso.cron, new Date(iso.from)); return r ? new Date(r.getTime() + 3 * 3600_000).toISOString().slice(0, 16) : null; };
// 2026-12-14 Pazartesi 10:00 Istanbul = 07:00Z
const mon10 = "2026-12-14T07:00:00Z";
check("her gun 11:30", ist({ cron: "30 11 * * *", from: mon10 }) === "2026-12-14T11:30");
check("gecmis saat yarina kayar", ist({ cron: "0 9,20 * * *", from: mon10 }) === "2026-12-14T20:00");
check("hafta ici 1-5: cuma 10:00 -> 10:10", ist({ cron: "10 10,11 * * 1-5", from: "2026-12-18T06:00:00Z" }) === "2026-12-18T10:10");
check("hafta ici 1-5: cuma 12:00'dan sonra pazartesi", ist({ cron: "10 10,11 * * 1-5", from: "2026-12-18T09:00:00Z" }) === "2026-12-21T10:10");
check("2,5 sali ve cuma", ist({ cron: "0 19 * * 2,5", from: mon10 }) === "2026-12-15T19:00");
check("cumartesi 15:00 (6)", ist({ cron: "0 15 * * 6", from: mon10 }) === "2026-12-19T15:00");
check("pazar 0 ve 7", ist({ cron: "0 4 * * 0", from: mon10 }) === "2026-12-20T04:00" && ist({ cron: "0 4 * * 7", from: mon10 }) === "2026-12-20T04:00");
check("Istanbul gece yarisi gunu dogru (21:30Z = 00:30 ertesi gun)", ist({ cron: "0 4 * * 1", from: "2026-12-13T21:30:00Z" }) === "2026-12-14T04:00");
check("CRON_TZ oneki yok sayilir", ist({ cron: "CRON_TZ=Europe/Istanbul 30 21 * * *", from: mon10 }) === "2026-12-14T21:30");
check("bozuk cron cokmez", nextRun("@daily") === null && nextRun("") === null && nextRun("x y z a b") === null);
const sched = path.resolve(process.argv[3] || path.join(__dirname, "..", "..", "..", "Basketball APP", "basketball-agents"), "schedule.json");
if (fs.existsSync(sched)) {
  const robots = JSON.parse(fs.readFileSync(sched, "utf8")).robots;
  for (const r of robots) {
    // "0 4 1 1 *" = uyuyan cron (Antigravity sidecar'i kapali, robot bilet/kopru ile baslar): sonraki saati yok sayilir
    if (r.cron === "0 4 1 1 *") { check(`schedule.json ${r.id} uyuyan cron cokmez`, nextRun(r.cron, new Date(mon10)) === null || nextRun(r.cron, new Date(mon10)) instanceof Date); continue; }
    const n = nextRun(r.cron, new Date(mon10));
    check(`schedule.json ${r.id} (${r.cron}) sonraki var`, !!n && n.getTime() > Date.parse(mon10) && n.getTime() - Date.parse(mon10) <= 8 * 86400_000, String(n));
  }
}
if (failed) { console.log(`${failed} hata`); process.exit(1); }
console.log("siradaki calisma testi gecti");
