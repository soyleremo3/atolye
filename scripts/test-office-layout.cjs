// Office v4 layout, room identity & robustness unit test (npm run test:office).
// Pure Node check against bundled src/lib/office/layout.ts (+ sanitize.ts):
// - 9 main roles in their dedicated rooms (manager in atrium) + hero prop defined for every main room
// - 15 side roles (13 in side hall desks + 2 atrium furniture: bridge, info)
// - zero slot/rect/bed clashes
// - unknown role id falls into side hall without clash
// - fallback MAIN_IDS works when roster omits tier
// - robustness: empty roster, broken/missing durum.json, unknown state, 500+ char strings, escHtml single quote
const fs = require("fs");
const path = require("path");

const mod = require(path.resolve(process.argv[2]));
const {
  computeLayout,
  ROOM_HERO_PROPS,
  escHtml,
  sanitizeAgent,
  safeState,
  DogBrain,
  STRETCH_DURATION_SEC,
  WALK_DURATION_SEC,
  HOP_DURATION_SEC,
  DONE_RETURN_SEC,
  REDUCED_FADE_SEC,
  buildOfficeFeed,
  computeTodayCounts,
  deriveOfficeCounters,
  isNoiseCommit,
  istanbulDayKey,
  istanbulGreeting,
  templateHeadline,
  selectDogVariant,
  listStudioDogVariants,
} = mod;

let failed = 0;
process.on("exit", () => {
  if (failed) process.exitCode = 1;
});
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "GEÇTİ" : "KALDI"}  ${name}${detail ? "  — " + detail : ""}`);
};

const EXPECTED_MAIN = ["manager", "auditor", "shoot", "coach", "quality", "social", "sponsor", "store", "tech"];
const EXPECTED_SIDE_DESKS = [
  "reporter",
  "design",
  "data",
  "build",
  "github",
  "drive",
  "colab",
  "marketing",
  "budget",
  "ads",
  "audience",
  "news",
  "feedback",
];
const EXPECTED_FURNITURE = ["bridge", "info"];

const FIXTURE_ROLES = [
  { id: "manager", team: "lead", department: "yonetim", tier: "main" },
  { id: "auditor", team: "lead", department: "yonetim", tier: "main" },
  { id: "reporter", team: "lead", department: "yonetim", tier: "side" },
  { id: "shoot", team: "developer", department: "muhendislik", tier: "main" },
  { id: "coach", team: "developer", department: "muhendislik", tier: "main" },
  { id: "quality", team: "developer", department: "muhendislik", tier: "main" },
  { id: "design", team: "developer", department: "muhendislik", tier: "side" },
  { id: "data", team: "developer", department: "muhendislik", tier: "side" },
  { id: "build", team: "developer", department: "muhendislik", tier: "side" },
  { id: "github", team: "general", department: "muhendislik", tier: "side" },
  { id: "drive", team: "general", department: "muhendislik", tier: "side" },
  { id: "info", team: "lead", department: "yonetim", tier: "side", agent: false },
  { id: "bridge", team: "developer", department: "muhendislik", tier: "side", agent: false },
  { id: "social", team: "general", department: "buyume", tier: "main", agent: false },
  { id: "sponsor", team: "sales", department: "buyume", tier: "main" },
  { id: "marketing", team: "sales", department: "buyume", tier: "side" },
  { id: "budget", team: "sales", department: "buyume", tier: "side" },
  { id: "ads", team: "sales", department: "buyume", tier: "side" },
  { id: "audience", team: "sales", department: "buyume", tier: "side" },
  { id: "colab", team: "developer", department: "muhendislik", tier: "side" },
  { id: "tech", team: "developer", department: "istihbarat", tier: "main" },
  { id: "store", team: "general", department: "buyume", tier: "main" },
  { id: "feedback", team: "general", department: "buyume", tier: "side" },
  { id: "news", team: "general", department: "istihbarat", tier: "side" },
];

const realRosterPath = path.resolve(__dirname, "..", "..", "..", "Basketball APP", "basketball-agents", "roster.json");
const roles = fs.existsSync(realRosterPath)
  ? JSON.parse(fs.readFileSync(realRosterPath, "utf8")).roles
  : FIXTURE_ROLES;

function rectsOverlap(a, b, eps = 1e-4) {
  return a.x < b.x + b.w - eps && a.x + a.w > b.x + eps && a.z < b.z + b.d - eps && a.z + a.d > b.z + eps;
}

function distXZ(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

const layout = computeLayout(roles);

// 1. Main team: 9 roles in dedicated rooms / atrium
const mainSlots = layout.slots.filter((s) => s.tier === "main");
const mainIds = mainSlots.map((s) => s.id).sort();
check(
  "9 main roles in their own rooms (manager in atrium)",
  mainSlots.length === 9 &&
    JSON.stringify(mainIds) === JSON.stringify([...EXPECTED_MAIN].sort()) &&
    layout.byId.get("manager")?.kind === "atrium" &&
    EXPECTED_MAIN.filter((id) => id !== "manager").every((id) => layout.byId.get(id)?.kind === "main-room"),
  `main=${mainSlots.length}`,
);

// 1b. Every one of the 9 main rooms has a registered hero prop (Section B & F.1)
const allHaveHero = EXPECTED_MAIN.every(
  (id) => typeof ROOM_HERO_PROPS[id] === "string" && ROOM_HERO_PROPS[id].length > 0 && layout.byId.get(id)?.prop === id,
);
check("all 9 main rooms have defined hero props", allHaveHero, `props=${Object.keys(ROOM_HERO_PROPS).length}`);

// 2. Side team: 15 roles (13 desks + 2 atrium furniture)
const sideSlots = layout.slots.filter((s) => s.tier === "side");
const sideDesks = sideSlots.filter((s) => s.kind === "side-desk");
const furnitureSlots = sideSlots.filter((s) => s.kind === "furniture");
check(
  "15 side roles (13 side hall desks + 2 atrium furniture: bridge, info)",
  sideSlots.length === 15 &&
    sideDesks.length === 13 &&
    sideDesks.every((s) => s.zone === "side-hall") &&
    EXPECTED_SIDE_DESKS.every((id) => layout.byId.get(id)?.kind === "side-desk") &&
    furnitureSlots.length === 2 &&
    EXPECTED_FURNITURE.every((id) => layout.byId.get(id)?.kind === "furniture") &&
    layout.byId.get("bridge")?.furnitureKind === "server-rack" &&
    layout.byId.get("info")?.furnitureKind === "bookshelf",
  `side=${sideSlots.length} (desks=${sideDesks.length}, furniture=${furnitureSlots.length})`,
);

// 3. No overlapping main rooms or side desks
const roomClashes = [];
for (let i = 0; i < mainSlots.length; i++) {
  for (let j = i + 1; j < mainSlots.length; j++) {
    if (rectsOverlap(mainSlots[i].rect, mainSlots[j].rect)) roomClashes.push(`${mainSlots[i].id}<->${mainSlots[j].id}`);
  }
}
check("no overlapping main rooms", roomClashes.length === 0, roomClashes.join(", "));

const deskClashes = [];
for (let i = 0; i < sideDesks.length; i++) {
  for (let j = i + 1; j < sideDesks.length; j++) {
    if (rectsOverlap(sideDesks[i].rect, sideDesks[j].rect)) deskClashes.push(`${sideDesks[i].id}<->${sideDesks[j].id}`);
  }
}
check("no overlapping side desks", deskClashes.length === 0, deskClashes.join(", "));

// 4. Loose 3-row lounge beds (13 beds, min distance >= 0.90, inside loungeRect, clear of side desks)
let minCushionDist = Infinity;
for (let i = 0; i < layout.cushions.length; i++) {
  for (let j = i + 1; j < layout.cushions.length; j++) {
    minCushionDist = Math.min(minCushionDist, distXZ(layout.cushions[i], layout.cushions[j]));
  }
}
const lr = layout.loungeRect;
const loungeArea = lr.w * lr.d;
const allInsideLounge = layout.cushions.every(
  (c) => c.x >= lr.x && c.x <= lr.x + lr.w && c.z >= lr.z && c.z <= lr.z + lr.d,
);
const distinctLoungeRows = new Set(layout.cushions.map((c) => Math.round(c.z))).size;
const loungeClearOfDesks = sideDesks.every((d) => !rectsOverlap(lr, d.rect));
check(
  "loose 3-row lounge beds (min dist >= 0.90, no dog pile-up, clear of desks)",
  layout.cushions.length === 13 &&
    minCushionDist >= 0.9 &&
    allInsideLounge &&
    distinctLoungeRows >= 3 &&
    loungeClearOfDesks,
  `count=${layout.cushions.length}, minDist=${minCushionDist.toFixed(2)}, rows=${distinctLoungeRows}, area=${loungeArea.toFixed(1)}, clearDesks=${loungeClearOfDesks}`,
);

// 5. Atrium furniture clear of manager desk
const mgr = layout.byId.get("manager");
const bridge = layout.byId.get("bridge");
const info = layout.byId.get("info");
check(
  "atrium furniture does not clash with manager desk or each other",
  !rectsOverlap(bridge.rect, info.rect) &&
    distXZ(bridge.center, mgr.desk) > 2.5 &&
    distXZ(info.center, mgr.desk) > 2.5,
  `dBridge=${distXZ(bridge.center, mgr.desk).toFixed(2)}, dInfo=${distXZ(info.center, mgr.desk).toFixed(2)}`,
);

// 6. Unknown role ids fall into side hall without clash
const withUnknown = computeLayout([
  ...roles,
  { id: "mystery-agent", team: "general", department: "buyume" },
  { id: "extra-helper", team: "developer" },
]);
const unk1 = withUnknown.byId.get("mystery-agent");
const unk2 = withUnknown.byId.get("extra-helper");
const allSide2 = withUnknown.slots.filter((s) => s.kind === "side-desk");
let unkClash = false;
for (let i = 0; i < allSide2.length; i++) {
  for (let j = i + 1; j < allSide2.length; j++) {
    if (rectsOverlap(allSide2[i].rect, allSide2[j].rect)) unkClash = true;
  }
}
check(
  "unknown role ids fall into side hall with unique non-clashing slots",
  unk1?.tier === "side" &&
    unk1?.zone === "side-hall" &&
    unk1?.kind === "side-desk" &&
    unk2?.tier === "side" &&
    unk2?.zone === "side-hall" &&
    !unkClash,
  `mystery=${unk1?.deskIndex}, extra=${unk2?.deskIndex}, clash=${unkClash}`,
);

// 7. Fallback MAIN_IDS when tier omitted
const stripped = FIXTURE_ROLES.map(({ tier, ...rest }) => rest);
const fallbackLayout = computeLayout(stripped);
const fbMain = fallbackLayout.slots.filter((s) => s.tier === "main").map((s) => s.id).sort();
const fbSide = fallbackLayout.slots.filter((s) => s.tier === "side");
check(
  "tierOf fallback MAIN_IDS produces exact 9 main / 15 side split when tier omitted",
  JSON.stringify(fbMain) === JSON.stringify([...EXPECTED_MAIN].sort()) && fbSide.length === 15,
  `main=${fbMain.length}, side=${fbSide.length}`,
);

// 8. Robustness tests (Section C.3 & E)
const emptyLayout = computeLayout([]);
check(
  "robustness: empty roster produces valid empty layout without throwing",
  emptyLayout.slots.length === 0 && emptyLayout.byId.size === 0 && Number.isFinite(emptyLayout.bounds.w),
  `slots=${emptyLayout.slots.length}`,
);

const brokenSanitized = sanitizeAgent(null);
const badStateSanitized = sanitizeAgent({
  id: "coach",
  state: "exploded_state",
  line: "",
  lastRun: null,
});
check(
  "robustness: missing/broken durum.json and unknown state fall back safely to idle and '—'",
  brokenSanitized.state === "idle" &&
    brokenSanitized.line === "—" &&
    badStateSanitized.state === "idle" &&
    safeState(123) === "idle" &&
    safeState(undefined) === "idle",
  `broken=${brokenSanitized.state}/${brokenSanitized.line}, badState=${badStateSanitized.state}`,
);

const longStr = "A".repeat(650) + " <script>alert('xss')</script>";
const longSanitized = sanitizeAgent({
  id: "coach",
  label: longStr,
  line: longStr,
  did: longStr,
  next: longStr,
  blockedOn: longStr,
});
const escaped = escHtml(`<img src="x" onerror='alert(1)'> & "ok"`);
check(
  "robustness: 500+ char text safely clipped and escHtml escapes single quotes & HTML",
  longSanitized.label.length <= 48 &&
    longSanitized.line.length <= 80 &&
    (longSanitized.did?.length ?? 0) <= 160 &&
    !escaped.includes("<") &&
    !escaped.includes("'") &&
    escaped.includes("&#39;") &&
    escaped.includes("&quot;") &&
    escaped.includes("&amp;"),
  `labelLen=${longSanitized.label.length}, didLen=${longSanitized.did?.length}`,
);

// 9. Phase 3 DogBrain state machine tests (transitions, flip-flop, unknown state, reduced motion, side lounge)
function advanceBrain(brain, seconds, dt = 1 / 30) {
  let frame = brain.step(0);
  const steps = Math.max(1, Math.round(seconds / dt));
  for (let i = 0; i < steps; i++) frame = brain.step(dt);
  return frame;
}

const coachSlot = layout.byId.get("coach");
const designSlot = layout.byId.get("design");

// 9a. idle -> working: sleeping -> stretching (0.4s) -> walking-to-desk (~1.2s) -> working
const bCoach = new DogBrain(coachSlot, "idle", 1.0);
const fIdle = bCoach.step(1 / 30);
bCoach.setState("working");
const fStretch = advanceBrain(bCoach, 0.2);
const fWalkMid = advanceBrain(bCoach, STRETCH_DURATION_SEC + 0.4);
const fWork = advanceBrain(bCoach, WALK_DURATION_SEC + 0.8);
check(
  "state machine: idle -> stretch (0.4s) -> walk waypoints -> working at chair",
  fIdle.phase === "sleeping" &&
    !fIdle.isAwake &&
    fStretch.phase === "stretching" &&
    fWalkMid.phase === "walking-to-desk" &&
    fWalkMid.stepBob >= 0 &&
    fWork.phase === "working" &&
    fWork.bubble === "working" &&
    distXZ(fWork, coachSlot.chair) < 0.05,
  `phases=${fIdle.phase}->${fStretch.phase}->${fWalkMid.phase}->${fWork.phase}, distChair=${distXZ(fWork, coachSlot.chair).toFixed(3)}`,
);

// 9b. working -> done: single hop, green check bubble, returns to bed after 20s
bCoach.setState("done");
const fHop = advanceBrain(bCoach, HOP_DURATION_SEC * 0.5);
const fAfterHop = advanceBrain(bCoach, HOP_DURATION_SEC + 0.3);
const fReturning = advanceBrain(bCoach, DONE_RETURN_SEC + 0.2);
const fBackInBed = advanceBrain(bCoach, WALK_DURATION_SEC + 1.5);
check(
  "state machine: working -> done hop + check bubble -> walk back to bed after 20s",
  fHop.phase === "celebrating" &&
    fHop.hopY > 0.15 &&
    fHop.bubble === "done" &&
    fAfterHop.hopY === 0 &&
    (fReturning.phase === "walking-to-bed" || fReturning.phase === "sleeping") &&
    fBackInBed.phase === "sleeping" &&
    distXZ(fBackInBed, coachSlot.bed) < 0.05,
  `hopY=${fHop.hopY.toFixed(2)}, after=${fAfterHop.hopY.toFixed(2)}, return=${fReturning.phase}->${fBackInBed.phase}`,
);

// 9c. Rapid flip-flop (working -> done -> working within 1s) must not glitch, stack hops, or produce NaN
const bFlip = new DogBrain(coachSlot, "working", 2.0);
bFlip.step(1 / 30);
bFlip.setState("done");
const flip1 = advanceBrain(bFlip, 0.25);
bFlip.setState("working");
const flip2 = advanceBrain(bFlip, 0.15);
bFlip.setState("done");
const flip3 = advanceBrain(bFlip, 0.2);
bFlip.setState("working");
const flipEnd = advanceBrain(bFlip, 0.8);
const flipValid =
  Number.isFinite(flipEnd.x) &&
  Number.isFinite(flipEnd.y) &&
  Number.isFinite(flipEnd.z) &&
  Number.isFinite(flipEnd.hopY) &&
  flip1.hopY > 0 &&
  flip2.hopY === 0 &&
  flip3.hopY <= 0.35 &&
  flipEnd.phase === "working" &&
  distXZ(flipEnd, coachSlot.chair) < 0.05;
check(
  "state machine: rapid flip-flop (working->done->working within 1s) cancels hop cleanly without NaN",
  flipValid,
  `hop1=${flip1.hopY.toFixed(2)}, hop2=${flip2.hopY.toFixed(2)}, end=${flipEnd.phase}`,
);

// 9d. blocked, failed, and unknown state fallback
const bEdge = new DogBrain(coachSlot, "working", 3.0);
bEdge.setState("blocked");
const fBlocked = advanceBrain(bEdge, 0.6);
bEdge.setState("failed");
const fFailed = advanceBrain(bEdge, 0.6);
bEdge.setState("totally_unknown_state");
const fUnknown = advanceBrain(bEdge, WALK_DURATION_SEC + 1.5);
check(
  "state machine: blocked (head tilt + !), failed (ears droop), unknown state -> safe idle sleep",
  fBlocked.phase === "blocked" &&
    fBlocked.bubble === "blocked" &&
    fBlocked.pose.headTilt > 0.25 &&
    fFailed.phase === "failed" &&
    fFailed.pose.earDroop > 0.8 &&
    bEdge.currentState === "idle" &&
    fUnknown.phase === "sleeping",
  `tilt=${fBlocked.pose.headTilt.toFixed(2)}, droop=${fFailed.pose.earDroop.toFixed(2)}, unknown=${bEdge.currentState}/${fUnknown.phase}`,
);

// 9e. prefers-reduced-motion: no walk, no hop, short opacity fade
const bReduced = new DogBrain(coachSlot, "idle", 4.0);
bReduced.setReducedMotion(true);
bReduced.setState("working");
const fRed1 = bReduced.step(0.05);
const fRed2 = advanceBrain(bReduced, REDUCED_FADE_SEC + 0.1);
bReduced.setState("done");
const fRedDone = advanceBrain(bReduced, 0.2);
check(
  "state machine: prefers-reduced-motion skips walk & hop with short fade",
  fRed1.phase === "working" &&
    fRed1.opacity < 1 &&
    fRed2.opacity === 1 &&
    distXZ(fRed1, coachSlot.chair) < 0.01 &&
    fRedDone.hopY === 0 &&
    fRedDone.bubble === "done",
  `op1=${fRed1.opacity.toFixed(2)}, op2=${fRed2.opacity.toFixed(2)}, hop=${fRedDone.hopY}`,
);

// 9f. Side dog starts on lounge bed and walks to Side Hall desk only when working
const bSide = new DogBrain(designSlot, "idle", 5.0);
const fSideIdle = bSide.step(1 / 30);
bSide.setState("working");
const fSideWalk = advanceBrain(bSide, STRETCH_DURATION_SEC + 0.5);
const fSideWork = advanceBrain(bSide, 2.0);
check(
  "state machine: side dog rests on lounge bed and walks to desk when working",
  distXZ(fSideIdle, designSlot.bed) < 0.01 &&
    fSideIdle.phase === "sleeping" &&
    fSideWalk.phase === "walking-to-desk" &&
    fSideWork.phase === "working" &&
    distXZ(fSideWork, designSlot.chair) < 0.05,
  `bedDist=${distXZ(fSideIdle, designSlot.bed).toFixed(2)} -> walk=${fSideWalk.phase} -> chairDist=${distXZ(fSideWork, designSlot.chair).toFixed(2)}`,
);

// 10. Phase 4 Live Feed tests (noise filter, merge repeats, ordering, templates, clipping/escaping, today counts)
check(
  "feed: noise filter hides chore(sync), truth-sync, and pure status commits while keeping real work",
  isNoiseCommit("chore(sync): refresh live truth, quotas and department briefs") &&
    isNoiseCommit("chore(truth-sync): nightly state refresh") &&
    isNoiseCommit("update durum.json for shoot") &&
    isNoiseCommit("chore(status): sync status files") &&
    !isNoiseCommit("chore(shoot): finish referee QAT export and request owner review") &&
    !isNoiseCommit("chore(approvals): approve 2026-12-10-shoot-review"),
);

check(
  "feed: template headlines match every event kind cleanly in Turkish (owner approval wording)",
  templateHeadline("start") === "işe başladı" &&
    templateHeadline("step", 3) === "3 adım" &&
    templateHeadline("done") === "işi bitirdi" &&
    templateHeadline("blocked") === "takıldı" &&
    templateHeadline("approval_pending") === "onay istiyor" &&
    templateHeadline("approval_decided") === "sahip onayladı" &&
    templateHeadline("approval_decided", 2) === "sahip onayladı (2)" &&
    templateHeadline("approval_rejected") === "sahip reddetti" &&
    templateHeadline("manager_done", 1, "4 iş seçildi ve panoya eklendi") === "yönetici koşusu bitti · 4 iş",
);

const tBase = Date.parse("2026-12-10T11:00:00Z"); // 14:00 Europe/Istanbul
const feedItems = buildOfficeFeed({
  roles: roles.map((r) => ({ ...r, live: null })),
  runEvents: [
    { role: "shoot", kind: "tool", text: "Read roster.json", at: tBase - 12 * 60_000 },
    { role: "shoot", kind: "tool", text: "Edit engine.ts", at: tBase - 8 * 60_000 },
    { role: "shoot", kind: "tool", text: "Run pytest", at: tBase - 4 * 60_000 },
    // Equal timestamp tie-break: side role vs main role -> main must appear first
    { role: "design", kind: "start", text: "side task", at: tBase },
    { role: "coach", kind: "start", text: "main task", at: tBase },
  ],
  commits: [
    { hash: "n1", date: new Date(tBase + 1000).toISOString(), subject: "chore(sync): refresh live truth" },
    { hash: "n2", date: new Date(tBase + 2000).toISOString(), subject: "chore(truth-sync): update durum.json" },
    { hash: "r1", date: new Date(tBase - 2 * 60_000).toISOString(), subject: "chore(approvals): approve 2026-12-10-shoot-qat" },
  ],
  approvals: {
    pending: [
      {
        name: "2026-12-10-coach-plan.md",
        fm: { from: "coach", created: new Date(tBase - 1000).toISOString() },
        body: "# " + "X".repeat(250) + " <script>alert('x')</script>",
      },
    ],
  },
});

const shootMerged = feedItems.find((i) => i.roleId === "shoot" && i.kind === "step");
const approvalFeed = feedItems.find((i) => i.kind === "approval_pending");
const noiseLeaked = feedItems.some((i) => /truth|chore\(sync\)/i.test(i.detail + i.headline));
check(
  "feed: merges repeats within 30 min ('3 adım'), main first on equal timestamps, clips long text & hides noise",
  !noiseLeaked &&
    shootMerged?.count === 3 &&
    shootMerged?.headline === "3 adım" &&
    feedItems[0]?.roleId === "coach" &&
    feedItems[1]?.roleId === "design" &&
    approvalFeed?.headline === "onay istiyor" &&
    (approvalFeed?.detail.length ?? 999) <= 96 &&
    !escHtml(approvalFeed?.detail ?? "").includes("<script>"),
  `top2=${feedItems[0]?.roleId},${feedItems[1]?.roleId}, shootSteps=${shootMerged?.count}, detailLen=${approvalFeed?.detail.length}`,
);

const todayCounts = computeTodayCounts(
  [
    { id: "shoot", number: "4", name: "Shoot", model: "gemini", team: "developer", tier: "main", schedule: "", status: "active", live: { role: "shoot", number: "4", model: "gemini", state: "done", lastRun: "2026-12-10T09:00:00Z", did: "a", next: "", blockedOn: "" } },
    { id: "coach", number: "18", name: "Coach", model: "claude", team: "developer", tier: "main", schedule: "", status: "active", live: { role: "coach", number: "18", model: "claude", state: "working", lastRun: "2026-12-10T10:00:00Z", did: "b", next: "", blockedOn: "" } },
    { id: "design", number: "19", name: "Design", model: "claude", team: "developer", tier: "side", schedule: "", status: "active", live: { role: "design", number: "19", model: "claude", state: "done", lastRun: "2026-12-10T08:30:00Z", did: "c", next: "", blockedOn: "" } },
    { id: "quality", number: "12", name: "Quality", model: "claude", team: "developer", tier: "main", schedule: "", status: "active", live: { role: "quality", number: "12", model: "claude", state: "done", lastRun: "2026-12-08T08:30:00Z", did: "old", next: "", blockedOn: "" } },
  ],
  3,
  null,
  [],
  tBase,
);
check(
  "feed: Europe/Istanbul greeting and today main/side completion counts ignore stale days",
  istanbulDayKey(tBase) === "2026-12-10" &&
    istanbulGreeting(tBase) === "İyi günler" &&
    todayCounts.mainDone === 1 &&
    todayCounts.sideDone === 1 &&
    todayCounts.working === 1 &&
    todayCounts.pending === 3,
  JSON.stringify(todayCounts),
);

// 11. Phase 5 single-source-of-truth counters test: N working roles -> every counter equals N
const mockAgents = [
  { id: "shoot", number: "4", label: "Shoot", team: "developer", department: "muhendislik", tier: "main", provider: "google", lead: false, state: "working", line: "çalışıyor", lastRun: "2026-12-10T10:00:00Z" },
  { id: "coach", number: "18", label: "Coach", team: "developer", department: "muhendislik", tier: "main", provider: "claude", lead: false, state: "working", line: "çalışıyor", lastRun: "2026-12-10T10:00:00Z" },
  { id: "quality", number: "12", label: "Kalite", team: "developer", department: "muhendislik", tier: "main", provider: "claude", lead: false, state: "working", line: "çalışıyor", lastRun: "2026-12-10T10:00:00Z" },
  { id: "design", number: "19", label: "Tasarım", team: "developer", department: "muhendislik", tier: "side", provider: "claude", lead: false, state: "working", line: "çalışıyor", lastRun: "2026-12-10T10:00:00Z" },
  { id: "marketing", number: "3", label: "Pazarlama", team: "sales", department: "buyume", tier: "side", provider: "google", lead: false, state: "working", line: "çalışıyor", lastRun: "2026-12-10T10:00:00Z" },
  { id: "manager", number: "11", label: "Yönetici", team: "lead", department: "yonetim", tier: "main", provider: "claude", lead: true, state: "done", line: "bitti", lastRun: "2026-12-10T09:00:00Z" },
  { id: "bridge", number: "10", label: "Köprü", team: "developer", department: "muhendislik", tier: "side", agent: false, provider: "none", lead: false, state: "done", line: "—", lastRun: "2026-12-10T09:00:00Z" },
];
const unified = deriveOfficeCounters(mockAgents, 2, [], tBase);
const deptWorkingSum = Object.values(unified.byDept).reduce((acc, d) => acc + d.working, 0);
check(
  "counters: single source of truth (5 working -> top badge, greeting, dept sum, side badge all match)",
  unified.working === 5 &&
    deptWorkingSum === 5 &&
    unified.byDept.muhendislik.working === 4 &&
    unified.byDept.buyume.working === 1 &&
    unified.sideWorking === 2 &&
    unified.mainDone === 1 &&
    unified.sideDone === 0 &&
    unified.pending === 2,
  `working=${unified.working}, deptSum=${deptWorkingSum}, sideWorking=${unified.sideWorking}, mainDone=${unified.mainDone}, sideDone=${unified.sideDone}`,
);

// 12. Dog v2 deterministic variant selection tests (Section 7)
const vManager1 = selectDogVariant({ id: "manager", tier: "main", department: "yonetim", provider: "claude" });
const vManager2 = selectDogVariant({ id: "manager", tier: "main", department: "yonetim", provider: "claude" });
const vShoot = selectDogVariant({ id: "shoot", tier: "main", department: "muhendislik", provider: "google" });
const vSide1a = selectDogVariant({ id: "design", tier: "side", department: "muhendislik", provider: "claude" });
const vSide1b = selectDogVariant({ id: "design", tier: "side", department: "muhendislik", provider: "claude" });
const vUnknown = selectDogVariant({ id: "unknown-dog-99" });
const mainVariantIds = new Set(
  EXPECTED_MAIN.map((id) => selectDogVariant({ id, tier: "main", department: "muhendislik", provider: "claude" }).variantId),
);
const studioCatalog = listStudioDogVariants();
check(
  "dog-v2: deterministic variant selection (same id = same dog, 9 distinct main dogs, 4 side presets)",
  JSON.stringify(vManager1) === JSON.stringify(vManager2) &&
    JSON.stringify(vSide1a) === JSON.stringify(vSide1b) &&
    mainVariantIds.size === 9 &&
    vManager1.tagHex === 0xe8603c &&
    vShoot.tagHex === 0x4f7be0 &&
    vSide1a.scale < vManager1.scale &&
    typeof vUnknown.variantId === "string" &&
    studioCatalog.length === 13,
  `distinctMain=${mainVariantIds.size}, studioCount=${studioCatalog.length}, designVariant=${vSide1a.variantId}`,
);

// 13. Dog v2 Stage 2 AnimationMixer tests (crossfade NaN check, state mapping, flip-flop, cooldowns, walk foot-sliding)
const brainModPath = process.argv[3];
if (brainModPath) {
  const {
    createHeadlessDogRig,
    DogAnimationBrain,
    DOG_CLIP_NAMES,
    DOG_WALK_CYCLE_S,
    DOG_WALK_SPEED,
    IdleVariationScheduler,
    selectClipForState,
  } = require(path.resolve(brainModPath));

  // 13a. Clip chosen per semantic state (normal + reduced-motion)
  check(
    "dog-v2 anim: clip chosen per state is exact (normal + reduced-motion)",
    selectClipForState("sleeping") === "sleep" &&
      selectClipForState("waking") === "wake" &&
      selectClipForState("walking", false) === "walk" &&
      selectClipForState("walking", true) === "idle" &&
      selectClipForState("sitting") === "sit" &&
      selectClipForState("working") === "work" &&
      selectClipForState("done") === "done" &&
      selectClipForState("blocked") === "blocked" &&
      selectClipForState("failed") === "failed" &&
      selectClipForState("hover") === "hover" &&
      selectClipForState("click") === "click" &&
      DOG_CLIP_NAMES.length === 17,
    `clips=${DOG_CLIP_NAMES.length}`,
  );

  // 13b. Crossfading across every clip pair never produces NaN in any bone position or quaternion
  const rig = createHeadlessDogRig(vManager1);
  const animBrain = new DogAnimationBrain(rig, { seed: 42 });
  const hasAnyNaN = () =>
    rig.skeleton.bones.some(
      (b) =>
        !Number.isFinite(b.position.x) ||
        !Number.isFinite(b.position.y) ||
        !Number.isFinite(b.position.z) ||
        !Number.isFinite(b.quaternion.x) ||
        !Number.isFinite(b.quaternion.y) ||
        !Number.isFinite(b.quaternion.z) ||
        !Number.isFinite(b.quaternion.w),
    );
  let crossfadeNaN = false;
  for (const name of DOG_CLIP_NAMES) {
    animBrain.playClip(name, 0.28);
    for (let s = 0; s < 12; s++) {
      animBrain.update(1 / 30);
      if (hasAnyNaN()) crossfadeNaN = true;
    }
  }
  // Also test reduced-motion crossfades
  animBrain.setReducedMotion(true);
  for (const name of ["sleep", "work", "done", "blocked", "failed", "idle"]) {
    animBrain.playClip(name, 0.25);
    for (let s = 0; s < 10; s++) {
      animBrain.update(1 / 30);
      if (hasAnyNaN()) crossfadeNaN = true;
    }
  }
  animBrain.setReducedMotion(false);
  check(
    "dog-v2 anim: crossfade across all 17 clips + reduced-motion never produces NaN",
    !crossfadeNaN,
    `checkedClips=${DOG_CLIP_NAMES.length}, hasNaN=${crossfadeNaN}`,
  );

  // 13c. Rapid flip-flop (working -> done -> working -> blocked -> working in < 1 s) never stacks clips
  let maxRunningDuringFlip = 0;
  const flipSeq = ["working", "done", "working", "blocked", "done", "working"];
  for (const st of flipSeq) {
    animBrain.setState(st, 0.25);
    animBrain.update(0.08);
    maxRunningDuringFlip = Math.max(maxRunningDuringFlip, animBrain.getRunningActionCount());
  }
  // Settle past crossfade duration -> must collapse strictly to 1 active clip!
  for (let i = 0; i < 15; i++) animBrain.update(1 / 30);
  const settledCount = animBrain.getRunningActionCount();
  check(
    "dog-v2 anim: rapid flip-flop never stacks clips (<=2 during fade, settles to 1, no NaN)",
    maxRunningDuringFlip <= 2 && settledCount === 1 && !hasAnyNaN() && animBrain.getCurrentClip() === "work",
    `maxDuringFade=${maxRunningDuringFlip}, settled=${settledCount}, clip=${animBrain.getCurrentClip()}`,
  );

  // 13d. Idle variations respect per-variation cooldowns and NEVER repeat back-to-back
  const sched = new IdleVariationScheduler(19, 14);
  const picks = [];
  let repeatBackToBack = false;
  let cooldownViolated = false;
  const seenAt = new Map();
  for (let t = 0; t <= 120; t += 4) {
    const pick = sched.pickNext(t);
    if (!pick) continue;
    if (picks.length > 0 && picks[picks.length - 1] === pick) repeatBackToBack = true;
    if (seenAt.has(pick) && t - seenAt.get(pick) < 14) cooldownViolated = true;
    seenAt.set(pick, t);
    picks.push(pick);
  }
  check(
    "dog-v2 anim: idle variations respect 14s cooldowns and never repeat back-to-back",
    picks.length >= 15 && !repeatBackToBack && !cooldownViolated && seenAt.size === 5,
    `picks=${picks.length}, unique=${seenAt.size}, backToBack=${repeatBackToBack}, cooldownViolated=${cooldownViolated}`,
  );

  // 13e. Walk gait foot-sliding check: during FL stance (u in [0.05..0.45]), planted paw world-Z drift stays minimal!
  const walkRig = createHeadlessDogRig({ ...vManager1, scale: 1.0 });
  const walkBrain = new DogAnimationBrain(walkRig, { seed: 3 });
  walkBrain.playClip("walk", 0);
  const stanceZs = [];
  let worldZ = 0;
  const dt = DOG_WALK_CYCLE_S / 40;
  for (let i = 0; i <= 20; i++) {
    walkRig.root.position.z = worldZ;
    walkBrain.update(i === 0 ? 0.0001 : dt);
    walkRig.root.updateMatrixWorld(true);
    if (i >= 2 && i <= 18) {
      // Stance interior (u = 0.05..0.45)
      const zWorld = walkRig.bones.pawFL.matrixWorld.elements[14];
      stanceZs.push(zWorld);
    }
    worldZ += DOG_WALK_SPEED * dt;
  }
  const minZ = Math.min(...stanceZs);
  const maxZ = Math.max(...stanceZs);
  const drift = maxZ - minZ;
  walkBrain.dispose();
  walkRig.dispose();
  animBrain.dispose();
  rig.dispose();

  // 13f. Post-mixer look-at layer stays bounded on constant-track clips (hover) over 90 frames (no spin accumulation!)
  const lookRig = createHeadlessDogRig(vManager1);
  const lookBrain = new DogAnimationBrain(lookRig, { seed: 5 });
  lookBrain.playClip("hover", 0);
  lookBrain.setLookTarget({ x: 1.14, y: 0.72, z: 1.28 });
  let maxHeadAngle = 0;
  for (let i = 0; i < 90; i++) {
    lookBrain.update(1 / 60);
    // Quaternion angle = 2 * acos(|w|)
    const w = Math.min(1, Math.abs(lookRig.bones.head.quaternion.w));
    const ang = 2 * Math.acos(w);
    if (ang > maxHeadAngle) maxHeadAngle = ang;
  }
  lookBrain.dispose();
  lookRig.dispose();
  check(
    "dog-v2 anim: hover look-at stays bounded (< 1.1 rad) over 90 frames (no additive spin drift)",
    Number.isFinite(maxHeadAngle) && maxHeadAngle > 0.15 && maxHeadAngle < 1.1,
    `maxHeadAngle=${maxHeadAngle.toFixed(3)} rad`,
  );

  check(
    "dog-v2 anim: walk stance foot-sliding drift <= 0.025 m across full stance phase",
    Number.isFinite(drift) && drift <= 0.025,
    `stanceSamples=${stanceZs.length}, drift=${(drift * 1000).toFixed(1)} mm`,
  );

  // 14. Stage 2b Strict Quantitative Pose Checks on REAL skinned SDF mesh vertices (public/models/dog-v2.glb)
  const glbBuf = fs.readFileSync(path.resolve(__dirname, "..", "public", "models", "dog-v2.glb"));
  const jsonLen = glbBuf.readUInt32LE(12);
  const gltf = JSON.parse(glbBuf.subarray(20, 20 + jsonLen).toString("utf8"));
  const binStart = 20 + jsonLen + 8;
  const readAcc = (accIdx) => {
    const acc = gltf.accessors[accIdx];
    const bv = gltf.bufferViews[acc.bufferView];
    const off = binStart + (bv.byteOffset || 0);
    const comps = acc.type === "SCALAR" ? 1 : acc.type === "VEC2" ? 2 : acc.type === "VEC3" ? 3 : 4;
    if (acc.componentType === 5126) return new Float32Array(glbBuf.buffer, glbBuf.byteOffset + off, acc.count * comps);
    if (acc.componentType === 5121) return new Uint8Array(glbBuf.buffer, glbBuf.byteOffset + off, acc.count * comps);
    return new Uint16Array(glbBuf.buffer, glbBuf.byteOffset + off, acc.count * comps);
  };
  const prim0 = gltf.meshes.find((m) => m.name === "dog_semi_straight").primitives[0];
  const restPos = readAcc(prim0.attributes.POSITION);
  const skinJ = readAcc(prim0.attributes.JOINTS_0);
  const skinW = readAcc(prim0.attributes.WEIGHTS_0);
  const vCount = restPos.length / 3;

  const THREE = require("three");
  const poseRig = createHeadlessDogRig({ ...vManager1, scale: 1.0 });
  const poseBrain = new DogAnimationBrain(poseRig, { seed: 9 });
  const invBinds = poseRig.skeleton.boneInverses;

  /** Computes true Linear-Blend-Skinned min Y across all 3,400+ real mesh vertices in current bone pose. */
  const computeSkinnedMinY = () => {
    poseRig.root.updateMatrixWorld(true);
    poseRig.skeleton.update();
    const boneMats = poseRig.skeleton.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, invBinds[i]));
    let minY = Infinity;
    for (let i = 0; i < vCount; i++) {
      const vx = restPos[i * 3];
      const vy = restPos[i * 3 + 1];
      const vz = restPos[i * 3 + 2];
      let py = 0;
      for (let k = 0; k < 4; k++) {
        const w = skinW[i * 4 + k];
        if (w <= 0) continue;
        const e = boneMats[skinJ[i * 4 + k]].elements;
        // Row 1 of column-major Matrix4: e[1]*x + e[5]*y + e[9]*z + e[13]
        py += w * (e[1] * vx + e[5] * vy + e[9] * vz + e[13]);
      }
      if (py < minY) minY = py;
    }
    return minY;
  };

  const samplePoseAt = (clipName, tSec) => {
    poseBrain.playClip("idle", 0);
    poseBrain.playClip(clipName, 0);
    const steps = Math.max(1, Math.ceil(tSec / (1 / 60)));
    for (let i = 0; i < steps; i++) poseBrain.update(tSec / steps);
    poseRig.root.updateMatrixWorld(true);
  };

  const getBonePos = (name) => new THREE.Vector3().setFromMatrixPosition(poseRig.bones[name].matrixWorld);

  // 14a. No vertex > 5 mm below its support surface across ALL key poses!
  const surfaceCases = [
    { name: "idle", clip: "idle", t: 0.5, surfaceY: 0.0 },
    { name: "sit", clip: "sit", t: 0.55, surfaceY: 0.0 },
    { name: "blocked", clip: "blocked", t: 0.8, surfaceY: 0.0 },
    { name: "work(chair)", clip: "work", t: 0.2, surfaceY: 0.45 },
    { name: "sleep(bed)", clip: "sleep", t: 0.5, surfaceY: 0.06 },
    { name: "failed(sphinx)", clip: "failed", t: 0.5, surfaceY: 0.0 },
    { name: "wake(play-bow)", clip: "wake", t: 1.3, surfaceY: 0.0 },
    { name: "walk(stance)", clip: "walk", t: 0.16, surfaceY: 0.0 },
    { name: "done(land)", clip: "done", t: 1.75, surfaceY: 0.0 },
  ];
  const minYReport = [];
  let worstBelowMm = 0;
  for (const c of surfaceCases) {
    samplePoseAt(c.clip, c.t);
    const minY = computeSkinnedMinY();
    const belowMm = (c.surfaceY - minY) * 1000;
    if (belowMm > worstBelowMm) worstBelowMm = belowMm;
    minYReport.push(`${c.name}:${((minY - c.surfaceY) * 1000).toFixed(1)}mm`);
  }
  check(
    "dog-v2 pose: no vertex > 5 mm below support surface in any key pose",
    worstBelowMm <= 5.0,
    `worstBelow=${worstBelowMm.toFixed(1)}mm (${minYReport.join(", ")})`,
  );

  // 14b. Planted contacts within 10 mm of support surfaces (floor 0, bed 0.06, chair 0.45, desk 0.75)
  const contactErrors = [];
  const checkContact = (label, boneName, soleOff, expectedY) => {
    const y = getBonePos(boneName).y - soleOff;
    const errMm = Math.abs(y - expectedY) * 1000;
    contactErrors.push({ label, errMm });
  };
  samplePoseAt("sit", 0.55);
  checkContact("sit.FL", "pawFL", 0.05, 0.0);
  checkContact("sit.FR", "pawFR", 0.05, 0.0);
  checkContact("sit.BL", "pawBL", 0.048, 0.0);
  checkContact("sit.BR", "pawBR", 0.048, 0.0);
  samplePoseAt("work", 0.01);
  checkContact("work.FL(desk)", "pawFL", 0.05, 0.75);
  checkContact("work.FR(desk)", "pawFR", 0.05, 0.75);
  checkContact("work.BL(seat)", "pawBL", 0.048, 0.45);
  checkContact("work.BR(seat)", "pawBR", 0.048, 0.45);
  samplePoseAt("sleep", 0.5);
  checkContact("sleep.FL(bed)", "pawFL", 0.05, 0.06);
  checkContact("sleep.FR(bed)", "pawFR", 0.05, 0.06);
  checkContact("sleep.BL(bed)", "pawBL", 0.048, 0.06);
  checkContact("sleep.BR(bed)", "pawBR", 0.048, 0.06);
  samplePoseAt("failed", 0.5);
  checkContact("failed.FL", "pawFL", 0.05, 0.0);
  checkContact("failed.FR", "pawFR", 0.05, 0.0);
  checkContact("failed.BL", "pawBL", 0.048, 0.0);
  samplePoseAt("wake", 1.3);
  checkContact("playbow.FL", "pawFL", 0.05, 0.0);
  checkContact("playbow.BL", "pawBL", 0.048, 0.0);

  const maxContactErrMm = Math.max(...contactErrors.map((e) => e.errMm));
  const worstContact = contactErrors.reduce((a, b) => (b.errMm > a.errMm ? b : a));
  check(
    "dog-v2 pose: planted paw contacts within 10 mm of support surfaces (floor/bed/chair/desk)",
    maxContactErrMm <= 10.0,
    `maxErr=${maxContactErrMm.toFixed(1)}mm (${worstContact.label})`,
  );

  // 14c. Geometric elbow & hock bend angles stay strictly anatomical across ALL 17 clips!
  // Signed sagittal hinge angle: cross(upperSeg, lowerSeg) . parentLeftAxis <= 0 means anatomical forward bend;
  // positive > +0.35 rad would mean an unnatural backward-bending (hyper-extended) elbow or hock!
  let worstHyperExt = -Infinity;
  let worstJointName = "";
  const legQuads = [
    ["spine2", "upperLegFL", "lowerLegFL", "pawFL"],
    ["spine2", "upperLegFR", "lowerLegFR", "pawFR"],
    ["spine0", "upperLegBL", "lowerLegBL", "pawBL"],
    ["spine0", "upperLegBR", "lowerLegBR", "pawBR"],
  ];
  const qParentW = new THREE.Quaternion();
  const sideW = new THREE.Vector3();
  const vU = new THREE.Vector3();
  const vL = new THREE.Vector3();
  const vCross = new THREE.Vector3();
  for (const name of DOG_CLIP_NAMES) {
    poseBrain.playClip("idle", 0);
    poseBrain.playClip(name, 0);
    for (let s = 0; s < 12; s++) {
      poseBrain.update(0.15);
      poseRig.root.updateMatrixWorld(true);
      for (const [par, up, lo, pw] of legQuads) {
        const pUp = getBonePos(up);
        const pLo = getBonePos(lo);
        const pPw = getBonePos(pw);
        vU.subVectors(pLo, pUp).normalize();
        vL.subVectors(pPw, pLo).normalize();
        poseRig.bones[par].getWorldQuaternion(qParentW);
        sideW.set(1, 0, 0).applyQuaternion(qParentW).normalize();
        vCross.crossVectors(vU, vL);
        const sinAng = vCross.dot(sideW);
        const cosAng = Math.max(-1, Math.min(1, vU.dot(vL)));
        // signedAngle < 0 = normal forward elbow/hock bend (< shape facing +Z); > 0 = backward hyper-extension!
        const signedAngle = Math.atan2(sinAng, cosAng);
        if (signedAngle > worstHyperExt) {
          worstHyperExt = signedAngle;
          worstJointName = `${name}.${lo}`;
        }
      }
    }
  }
  check(
    "dog-v2 pose: elbow & hock joint angles stay within anatomical limits (no backward hyper-extension)",
    worstHyperExt <= 0.4,
    `maxHyperExt=${worstHyperExt.toFixed(3)} rad (${worstJointName})`,
  );

  // 14d. Front legs stay clear of chest (no self-intersection beyond tolerance in sit, work, failed, play-bow, walk)
  let minChestClearance = Infinity;
  let worstClearPose = "";
  for (const [label, clip, t] of [
    ["sit", "sit", 0.55],
    ["work", "work", 0.5],
    ["failed", "failed", 0.5],
    ["play-bow", "wake", 1.3],
    ["walk", "walk", 0.16],
  ]) {
    samplePoseAt(clip, t);
    const chestX = getBonePos("spine2").x;
    for (const [bName, side] of [
      ["lowerLegFL", 1],
      ["pawFL", 1],
      ["lowerLegFR", -1],
      ["pawFR", -1],
    ]) {
      const clearance = (getBonePos(bName).x - chestX) * side;
      if (clearance < minChestClearance) {
        minChestClearance = clearance;
        worstClearPose = `${label}.${bName}`;
      }
    }
  }
  check(
    "dog-v2 pose: front legs clear of chest (no self-intersection / splay collapse)",
    minChestClearance >= 0.068,
    `minLateralClearance=${(minChestClearance * 1000).toFixed(1)} mm (${worstClearPose})`,
  );

  poseBrain.dispose();
  poseRig.dispose();
}
