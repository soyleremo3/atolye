// node scripts/test-kopru.cjs dist-test/kopru.cjs — Yonetici Telegram koprusu (electron/kopru.ts)
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Module = require("node:module");
const userData = fs.mkdtempSync(path.join(os.tmpdir(), "kopru-ud-"));
const origLoad = Module._load;
Module._load = function (req, ...rest) { return req === "electron" ? { app: { getPath: () => userData } } : origLoad.call(this, req, ...rest); };
const k = require(path.resolve(process.argv[2]));

(async () => {
  // decideJob
  assert.equal(k.decideJob({ type: "slot", model: "gemini" }, false, 0), "start");
  assert.equal(k.decideJob({ type: "slot", model: "gemini" }, false, 90), "skip");
  assert.equal(k.decideJob({ type: "slot", model: "opus" }, false, 61), "skip");
  assert.equal(k.decideJob({ type: "slot", model: "opus" }, true, 5), "wait");
  assert.equal(k.decideJob({ type: "telegram", model: "opus" }, false, 500), "start");

  // tick without secret file: no call
  let calls = 0;
  const fake = (jobs) => async (url, init) => { calls++; const b = JSON.parse(init.body); fake.acks.push(...b.ack); fake.starts.push(...(b.started ?? [])); return { json: async () => ({ ok: true, jobs: b.ack.length ? [] : jobs }) }; };
  fake.acks = []; fake.starts = [];
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "kopru-repo-"));
  const started = [];
  const starter = (busy = false) => ({ busy: async () => busy, startManager: (m, e, n) => started.push([m, e, n]), startGemini: async () => started.push(["gemini"]) });
  let r = await k.tick(repo, starter(), fake([]));
  assert.equal(r.ok, false); assert.equal(calls, 0);

  fs.writeFileSync(path.join(userData, "kopru-sirlar.json"), JSON.stringify({ PC_SECRET: "x" }));
  const tg = { id: "abcd1234", type: "telegram", model: "opus", effort: "high", key: "opus-high", text: "selam" };
  // busy: waits, no ack
  k._reset();
  r = await k.tick(repo, starter(true), fake([tg]));
  assert.deepEqual(r.started, []); assert.deepEqual(fake.acks, []);
  // free: writes gelen, starts telegram manager with effort high, acks
  r = await k.tick(repo, starter(false), fake([tg, { id: "s1", type: "slot", model: "opus", effort: "medium", key: "opus-medium", slot: "11:30" }]));
  assert.deepEqual(r.started, ["abcd1234"]);
  assert.deepEqual(fake.acks, ["abcd1234"]);
  assert.deepEqual(fake.starts, ["abcd1234"]); // kopru "basladi" bilgisini alir
  assert.equal(started[0][0], "telegram"); assert.equal(started[0][1], "high"); assert.match(started[0][2], /^board\/telegram\/gelen\/\d{4}-\d\d-\d\d-abcd1234\.md$/);
  const gelen = fs.readdirSync(path.join(repo, "board", "telegram", "gelen"));
  assert.equal(gelen.length, 1);
  assert.match(fs.readFileSync(path.join(repo, "board", "telegram", "gelen", gelen[0]), "utf8"), /id: abcd1234[\s\S]*selam/);
  // gemini slot job: starts the Antigravity bridge
  fake.acks = []; started.length = 0;
  r = await k.tick(repo, starter(false), fake([{ id: "g1", type: "slot", model: "gemini", effort: "high", key: "gemini", slot: "19:10" }]));
  assert.deepEqual(r.started, ["g1"]); assert.deepEqual(fake.acks, ["g1"]); assert.deepEqual(started, [["gemini"]]);
  // gemini telegram job: starts bridge
  fake.acks = []; started.length = 0;
  r = await k.tick(repo, starter(false), fake([{ id: "g2", type: "telegram", model: "gemini", effort: "high", key: "gemini", text: "araştır" }]));
  assert.deepEqual(started, [["gemini"]]); assert.deepEqual(fake.acks, ["g2"]);
  // eski slot isi: atlanir, ack'lenir ama "basladi" denmez (kopru "atlandi" der)
  fake.acks = []; fake.starts = []; started.length = 0; k._reset();
  const old = { id: "s9", type: "slot", model: "opus", effort: "high", key: "opus-high", slot: "21:30" };
  r = await k.tick(repo, starter(true), fake([old]));
  const realNow = Date.now; Date.now = () => realNow() + 61 * 60_000;
  r = await k.tick(repo, starter(false), fake([old]));
  Date.now = realNow;
  assert.deepEqual(fake.acks, ["s9"]); assert.deepEqual(fake.starts, []); assert.deepEqual(started, []);
  // ack failed earlier: the bridge sends the same job again; it is acked, not started twice
  fake.acks = []; fake.starts = []; started.length = 0;
  const again = { id: "r1", type: "telegram", model: "opus", effort: "medium", key: "opus-medium", text: "bir" };
  r = await k.tick(repo, starter(false), fake([again]));
  assert.equal(started.length, 1);
  r = await k.tick(repo, starter(false), fake([again]));
  assert.equal(started.length, 1); assert.deepEqual(r.started, []); assert.deepEqual(fake.acks, ["r1", "r1"]);
  // PC kapaliyken bekleyen dunku slot isi: ilk goruldugu an yeni sayilmaz, saati gectigi icin atlanir (sabah baslamaz)
  fake.acks = []; fake.starts = []; started.length = 0; k._reset();
  const ist = (ms) => new Date(ms + 3 * 3600_000).toISOString();
  const slotId = (ms) => `slot-${ist(ms).slice(0, 10)}-${ist(ms).slice(11, 13)}${ist(ms).slice(14, 16)}`;
  assert.equal(k.slotBornAt("slot-2026-12-14-2130"), Date.parse("2026-12-14T21:30:00+03:00"));
  assert.equal(k.slotBornAt("s1"), null);
  const yesterday = { id: slotId(Date.now() - 11 * 3600_000), type: "slot", model: "opus", effort: "high", key: "opus-high", slot: "21:30" };
  r = await k.tick(repo, starter(false), fake([yesterday]));
  assert.deepEqual(started, []); assert.deepEqual(fake.starts, []); assert.deepEqual(fake.acks, [yesterday.id]);
  const fresh = { ...yesterday, id: slotId(Date.now() - 10 * 60_000) };
  r = await k.tick(repo, starter(false), fake([fresh]));
  assert.equal(started.length, 1); assert.deepEqual(fake.starts, [fresh.id]);
  console.log("kopru: all tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
