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
  getRoomFurnitureSurfaces,
  OFFICE_DOG_SCALE,
  officeDogScale,
  WALL_HEIGHT,
  DEFAULT_DOG_SOUND_SETTINGS,
  sanitizeDogSoundSettings,
  isInQuietHours,
  isMinuteInQuietRange,
  DogSoundGate,
} = mod;

let failed = 0;
process.on("exit", () => {
  if (failed) process.exitCode = 1;
});
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "GEÇTİ" : "KALDI"}  ${name}${detail ? "  — " + detail : ""}`);
};

const EXPECTED_MAIN = ["manager", "auditor", "shoot", "coach", "quality", "social", "sponsor", "store", "tech", "video"];
const EXPECTED_SIDE_DESKS = [
  "reporter",
  "design",
  "build",
  "github",
  "growth",
  "news",
  "feedback",
  "senarist",
  "video-denetci",
  "video-goz",
  "senarist-agy",
  "video-agy",
  "video-denetci-agy",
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
  { id: "build", team: "developer", department: "muhendislik", tier: "side" },
  { id: "github", team: "general", department: "muhendislik", tier: "side" },
  { id: "info", team: "lead", department: "yonetim", tier: "side", agent: false },
  { id: "bridge", team: "developer", department: "muhendislik", tier: "side", agent: false },
  { id: "social", team: "general", department: "buyume", tier: "main", agent: false },
  { id: "video", team: "general", department: "buyume", tier: "main" },
  { id: "senarist", team: "general", department: "buyume", tier: "side" },
  { id: "video-denetci", team: "general", department: "buyume", tier: "side" },
  { id: "video-goz", team: "general", department: "buyume", tier: "side" },
  { id: "senarist-agy", team: "general", department: "buyume", tier: "side" },
  { id: "video-agy", team: "general", department: "buyume", tier: "side" },
  { id: "video-denetci-agy", team: "general", department: "buyume", tier: "side" },
  { id: "sponsor", team: "sales", department: "buyume", tier: "main" },
  { id: "growth", team: "sales", department: "buyume", tier: "side" },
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

// 1. Main team: 10 roles in dedicated rooms / atrium
const mainSlots = layout.slots.filter((s) => s.tier === "main");
const mainIds = mainSlots.map((s) => s.id).sort();
check(
  "10 main roles in their own rooms (manager in atrium)",
  mainSlots.length === 10 &&
    JSON.stringify(mainIds) === JSON.stringify([...EXPECTED_MAIN].sort()) &&
    layout.byId.get("manager")?.kind === "atrium" &&
    EXPECTED_MAIN.filter((id) => id !== "manager").every((id) => layout.byId.get(id)?.kind === "main-room"),
  `main=${mainSlots.length}`,
);

// 1b. Every one of the 10 main rooms has a registered hero prop (Section B & F.1)
const allHaveHero = EXPECTED_MAIN.every(
  (id) => typeof ROOM_HERO_PROPS[id] === "string" && ROOM_HERO_PROPS[id].length > 0 && layout.byId.get(id)?.prop === id,
);
check("all 10 main rooms have defined hero props", allHaveHero, `props=${Object.keys(ROOM_HERO_PROPS).length}`);

// 2. Side team: 11 roles (9 desks + 2 atrium furniture)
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
  "tierOf fallback MAIN_IDS produces exact 10 main / 15 side split when tier omitted",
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
    templateHeadline("waiting_owner") === "kararını bekliyor" &&
    templateHeadline("blocked") === "takıldı" &&
    templateHeadline("approval_pending") === "onay istiyor" &&
    templateHeadline("approval_decided") === "sahip onayladı" &&
    templateHeadline("approval_decided", 2) === "sahip onayladı (2)" &&
    templateHeadline("approval_rejected") === "sahip reddetti" &&
    templateHeadline("manager_done", 1, "4 iş seçildi ve panoya eklendi") === "yönetici koşusu bitti · 4 iş",
);

const ownerWaitFeed = buildOfficeFeed({
  roles: [
    { id: "coach", number: "18", name: "Coach", model: "claude", team: "developer", tier: "main", schedule: "", status: "active", live: { role: "coach", number: "18", model: "claude", state: "blocked", lastRun: "2026-12-10T10:00:00Z", did: "a", next: "", blockedOn: "owner: approve page access" } },
    { id: "shoot", number: "4", name: "Shoot", model: "gemini", team: "developer", tier: "main", schedule: "", status: "active", live: { role: "shoot", number: "4", model: "gemini", state: "blocked", lastRun: "2026-12-10T09:00:00Z", did: "b", next: "", blockedOn: "git push HTTP 403" } },
  ],
});
const ownerWaitCounters = deriveOfficeCounters([
  { id: "coach", number: "18", label: "Coach", team: "developer", department: "muhendislik", tier: "main", provider: "claude", lead: false, state: "blocked", line: "senin kararını bekliyor", blockedOn: "owner: approve", lastRun: "2026-12-10T10:00:00Z" },
  { id: "shoot", number: "4", label: "Shoot", team: "developer", department: "muhendislik", tier: "main", provider: "google", lead: false, state: "blocked", line: "takıldı", blockedOn: "git push HTTP 403", lastRun: "2026-12-10T09:00:00Z" },
], 0, [], Date.parse("2026-12-10T11:00:00Z"));
check(
  "feed & counters: owner-wait blocked is 'kararını bekliyor' and not counted as stuck",
  ownerWaitFeed.find((i) => i.roleId === "coach")?.kind === "waiting_owner" &&
    ownerWaitFeed.find((i) => i.roleId === "coach")?.headline === "kararını bekliyor" &&
    ownerWaitFeed.find((i) => i.roleId === "shoot")?.kind === "blocked" &&
    ownerWaitCounters.blocked === 1 &&
    ownerWaitCounters.idle === 1,
  JSON.stringify({ feed: ownerWaitFeed.map((i) => [i.roleId, i.kind]), blocked: ownerWaitCounters.blocked, idle: ownerWaitCounters.idle }),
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
  { id: "growth", number: "3", label: "Büyüme", team: "sales", department: "buyume", tier: "side", provider: "google", lead: false, state: "working", line: "çalışıyor", lastRun: "2026-12-10T10:00:00Z" },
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
  "dog-v2: deterministic variant selection (same id = same dog, 10 distinct main dogs, 4 side presets)",
  JSON.stringify(vManager1) === JSON.stringify(vManager2) &&
    JSON.stringify(vSide1a) === JSON.stringify(vSide1b) &&
    mainVariantIds.size === 10 &&
    vManager1.tagHex === 0xe8603c &&
    vShoot.tagHex === 0x4f7be0 &&
    vSide1a.scale < vManager1.scale &&
    typeof vUnknown.variantId === "string" &&
    studioCatalog.length === 14,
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
    makeRoomClipProfile,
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

  // 14. Stage 2c Strict Quantitative Pose & Shape Checks across ALL 13 Studio Variants (real skinned SDF GLB!)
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

  const smoothstep01 = (e0, e1, x) => {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };

  // Pre-build exact sculpted rest-pose vertex buffers for all 13 studio variants (matching dogModel.ts paintDogCoat!)
  const variantMeshes = studioCatalog.map((entry) => {
    const spec = entry.spec;
    const archName = `dog_${spec.earStyle}_${spec.tailStyle}`;
    const prim = gltf.meshes.find((m) => m.name === archName).primitives[0];
    const basePos = readAcc(prim.attributes.POSITION);
    const baseNorm = readAcc(prim.attributes.NORMAL);
    const skinJ = readAcc(prim.attributes.JOINTS_0);
    const skinW = readAcc(prim.attributes.WEIGHTS_0);
    const restPos = new Float32Array(basePos);
    const vCount = restPos.length / 3;

    // Apply exact per-variant snout & fluff shaping from dogModel.ts
    const snoutDelta = (spec.snoutScale - 1.0) * 0.032;
    const fluffDelta = (spec.fluff - 0.65) * 0.014;
    let standMinY = Infinity;
    let standMaxY = -Infinity;
    let standMinZ = Infinity;
    let standMaxZ = -Infinity;
    let noseIdx = 0;
    let maxNoseZ = -Infinity;
    for (let i = 0; i < vCount; i++) {
      let x = restPos[i * 3];
      let y = restPos[i * 3 + 1];
      let z = restPos[i * 3 + 2];
      if (Math.abs(snoutDelta) > 1e-4 && z > 0.35 && y > 0.49 && y < 0.62) {
        z += snoutDelta * smoothstep01(0.35, 0.44, z);
      }
      if (Math.abs(fluffDelta) > 1e-4) {
        const chestW = Math.exp(-(((z - 0.2) ** 2) / 0.012 + ((y - 0.365) ** 2) / 0.012));
        const cheekW = Math.exp(-(((Math.abs(x) - 0.085) ** 2) / 0.005 + ((z - 0.28) ** 2) / 0.008 + ((y - 0.545) ** 2) / 0.006));
        const push = (chestW + cheekW * 0.85) * fluffDelta;
        if (push !== 0) {
          x += baseNorm[i * 3] * push;
          y += baseNorm[i * 3 + 1] * push;
          z += baseNorm[i * 3 + 2] * push;
        }
      }
      restPos[i * 3] = x;
      restPos[i * 3 + 1] = y;
      restPos[i * 3 + 2] = z;
      if (y < standMinY) standMinY = y;
      if (y > standMaxY) standMaxY = y;
      if (z < standMinZ) standMinZ = z;
      if (z > standMaxZ) standMaxZ = z;
      if (z > maxNoseZ && y > 0.5 && y < 0.6) {
        maxNoseZ = z;
        noseIdx = i;
      }
    }
    return {
      id: entry.id,
      archName,
      spec,
      restPos,
      skinJ,
      skinW,
      vCount,
      standHeight: standMaxY - Math.min(0, standMinY),
      bodyLength: standMaxZ - standMinZ,
      noseIdx,
    };
  });

  const THREE = require("three");
  const poseRig = createHeadlessDogRig({ ...vManager1, scale: 1.0 });
  const poseBrain = new DogAnimationBrain(poseRig, { seed: 9 });
  const invBinds = poseRig.skeleton.boneInverses;
  const boneIndex = {};
  poseRig.skeleton.bones.forEach((b, i) => {
    boneIndex[b.name] = i;
  });

  const EAR_TAIL_SET = new Set([
    boneIndex.earL,
    boneIndex.earLTip,
    boneIndex.earR,
    boneIndex.earRTip,
    boneIndex.tail0,
    boneIndex.tail1,
    boneIndex.tail2,
    boneIndex.tail3,
  ]);
  const BODY_TRUNK_SET = new Set([boneIndex.root, boneIndex.spine0, boneIndex.spine1, boneIndex.spine2]);
  const HIPS_SET = new Set([boneIndex.root, boneIndex.spine0, boneIndex.upperLegBL, boneIndex.upperLegBR]);
  const TAIL_TIP_SET = new Set([boneIndex.tail2, boneIndex.tail3]);
  const JAW_SET = new Set([boneIndex.jaw]);

  const computeBoneMats = () => {
    poseRig.root.updateMatrixWorld(true);
    poseRig.skeleton.update();
    return poseRig.skeleton.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, invBinds[i]));
  };

  /** Evaluates true Linear-Blend-Skinned vertex metrics for one variant in the current skeleton pose. */
  const evalSkinnedVariant = (vm, boneMats) => {
    let minY = Infinity;
    let maxY = -Infinity;
    let maxYNoEarTail = -Infinity;
    let minBodyY = Infinity;
    let minHipsY = Infinity;
    let nosePos = new THREE.Vector3();
    let tailTipPos = new THREE.Vector3();
    let tailTipCount = 0;
    let minChinY = Infinity;
    let chinPos = new THREE.Vector3();

    const { restPos, skinJ, skinW, vCount, noseIdx } = vm;
    for (let i = 0; i < vCount; i++) {
      const vx = restPos[i * 3];
      const vy = restPos[i * 3 + 1];
      const vz = restPos[i * 3 + 2];
      let px = 0;
      let py = 0;
      let pz = 0;
      let domBone = skinJ[i * 4];
      let domW = -1;
      let trunkW = 0;
      let hipsW = 0;
      let tailTipW = 0;
      let jawW = 0;
      for (let k = 0; k < 4; k++) {
        const w = skinW[i * 4 + k];
        if (w <= 0) continue;
        const j = skinJ[i * 4 + k];
        if (w > domW) {
          domW = w;
          domBone = j;
        }
        if (BODY_TRUNK_SET.has(j)) trunkW += w;
        if (HIPS_SET.has(j)) hipsW += w;
        if (TAIL_TIP_SET.has(j)) tailTipW += w;
        if (JAW_SET.has(j)) jawW += w;
        const e = boneMats[j].elements;
        px += w * (e[0] * vx + e[4] * vy + e[8] * vz + e[12]);
        py += w * (e[1] * vx + e[5] * vy + e[9] * vz + e[13]);
        pz += w * (e[2] * vx + e[6] * vy + e[10] * vz + e[14]);
      }
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      if (!EAR_TAIL_SET.has(domBone) && py > maxYNoEarTail) maxYNoEarTail = py;
      if (trunkW >= 0.45 && py < minBodyY) minBodyY = py;
      if (hipsW >= 0.45 && py < minHipsY) minHipsY = py;
      if (i === noseIdx) nosePos.set(px, py, pz);
      if (tailTipW >= 0.6) {
        tailTipPos.x += px;
        tailTipPos.y += py;
        tailTipPos.z += pz;
        tailTipCount++;
      }
      if (jawW >= 0.35 && py < minChinY) {
        minChinY = py;
        chinPos.set(px, py, pz);
      }
    }
    if (tailTipCount > 0) tailTipPos.multiplyScalar(1 / tailTipCount);
    return { minY, maxY, maxYNoEarTail, minBodyY, minHipsY, nosePos, tailTipPos, chinPos };
  };

  const samplePoseAt = (clipName, tSec) => {
    poseBrain.playClip("idle", 0);
    poseBrain.playClip(clipName, 0);
    const steps = Math.max(1, Math.ceil(tSec / (1 / 60)));
    for (let i = 0; i < steps; i++) poseBrain.update(tSec / steps);
    return computeBoneMats();
  };

  const getBonePos = (name) => new THREE.Vector3().setFromMatrixPosition(poseRig.bones[name].matrixWorld);
  const getBoneFwd = (name) => {
    const q = new THREE.Quaternion();
    poseRig.bones[name].getWorldQuaternion(q);
    return new THREE.Vector3(0, 0, 1).applyQuaternion(q).normalize();
  };

  // 14a. No vertex > 5 mm below its support surface across ALL 13 variants & ALL 9 key poses!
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
  let worstBelowMm = 0;
  let worstBelowWho = "";
  const restGaps = [];
  for (const c of surfaceCases) {
    const mats = samplePoseAt(c.clip, c.t);
    for (const vm of variantMeshes) {
      const ev = evalSkinnedVariant(vm, mats);
      const belowMm = (c.surfaceY - ev.minY) * 1000;
      if (belowMm > worstBelowMm) {
        worstBelowMm = belowMm;
        worstBelowWho = `${c.name}/${vm.id}`;
      }
      // Track resting body-part gap specifically for sit, blocked, work, sleep, failed!
      if (c.clip === "sit" || c.clip === "blocked" || c.clip === "work") {
        restGaps.push({ pose: c.name, variant: vm.id, gapMm: (ev.minHipsY - c.surfaceY) * 1000 });
      } else if (c.clip === "sleep" || c.clip === "failed") {
        restGaps.push({ pose: c.name, variant: vm.id, gapMm: (ev.minBodyY - c.surfaceY) * 1000 });
      }
    }
  }
  check(
    "dog-v2 pose (13 variants): no vertex > 5 mm below support surface in any key pose",
    worstBelowMm <= 5.0,
    `worstBelow=${worstBelowMm.toFixed(1)}mm (${worstBelowWho || "none"})`,
  );

  // 14a-2. Resting body-part gap within 0..3 mm (hips on floor/chair, body on bed, chest/belly on floor) across ALL 13 variants!
  const worstPosGap = restGaps.reduce((a, b) => (b.gapMm > a.gapMm ? b : a));
  const worstNegGap = restGaps.reduce((a, b) => (b.gapMm < a.gapMm ? b : a));
  const gapSummaryByPose = ["sit", "blocked", "work(chair)", "sleep(bed)", "failed(sphinx)"].map((p) => {
    const list = restGaps.filter((g) => g.pose === p).map((g) => g.gapMm);
    return `${p}:[${Math.min(...list).toFixed(1)}..${Math.max(...list).toFixed(1)}mm]`;
  });
  check(
    "dog-v2 pose (13 variants): resting body gap within 0..3 mm (sit/blocked/work hips, sleep body, failed chest)",
    worstPosGap.gapMm <= 3.0 && worstNegGap.gapMm >= 0.0,
    `range=[${worstNegGap.gapMm.toFixed(1)}..${worstPosGap.gapMm.toFixed(1)}mm] (${gapSummaryByPose.join(", ")})`,
  );

  // 14e. Sleep donut shape checks across ALL 13 variants!
  const sleepMats = samplePoseAt("sleep", 0.5);
  const sleepHeadPos = getBonePos("head");
  const sleepHeadFwd = getBoneFwd("head").setY(0).normalize();
  const sleepPelvisFwd = getBoneFwd("spine0").setY(0).normalize();
  const sleepYawDeg = (Math.acos(Math.max(-1, Math.min(1, sleepHeadFwd.dot(sleepPelvisFwd)))) * 180) / Math.PI;
  const HEAD_RADIUS = 0.098;
  const sleepHeadErrCm = Math.abs(sleepHeadPos.y - (0.06 + HEAD_RADIUS)) * 100;
  let worstSleepHeightRatio = 0;
  let worstSleepHeightVar = "";
  let worstSleepCurlRatio = 0;
  let worstSleepCurlVar = "";
  for (const vm of variantMeshes) {
    const ev = evalSkinnedVariant(vm, sleepMats);
    const hRatio = (ev.maxY - 0.06) / vm.standHeight;
    if (hRatio > worstSleepHeightRatio) {
      worstSleepHeightRatio = hRatio;
      worstSleepHeightVar = vm.id;
    }
    const noseTailDist = ev.nosePos.distanceTo(ev.tailTipPos);
    const curlRatio = noseTailDist / vm.bodyLength;
    if (curlRatio > worstSleepCurlRatio) {
      worstSleepCurlRatio = curlRatio;
      worstSleepCurlVar = vm.id;
    }
  }
  check(
    "dog-v2 sleep (13 variants): curled donut (height<=45%, head<=4cm of bed+r, nose-tail<=35%, yaw>=120°)",
    worstSleepHeightRatio <= 0.45 &&
      sleepHeadErrCm <= 4.0 &&
      worstSleepCurlRatio <= 0.35 &&
      sleepYawDeg >= 120,
    `maxH=${(worstSleepHeightRatio * 100).toFixed(1)}%(${worstSleepHeightVar}), headErr=${sleepHeadErrCm.toFixed(1)}cm, noseTail=${(worstSleepCurlRatio * 100).toFixed(1)}%(${worstSleepCurlVar}), yaw=${sleepYawDeg.toFixed(1)}°`,
  );

  // 14f. Sphinx (`failed`) shape checks across ALL 13 variants!
  const sphinxMats = samplePoseAt("failed", 0.5);
  const pelvisZ = getBonePos("spine0").z;
  const chestZ = getBonePos("spine2").z;
  const pawFLp = getBonePos("pawFL");
  const pawFRp = getBonePos("pawFR");
  const pawBLp = getBonePos("pawBL");
  const pawBRp = getBonePos("pawBR");
  const frontPawMid = pawFLp.clone().add(pawFRp).multiplyScalar(0.5);
  const hindBetween = pawBLp.z > pelvisZ && pawBLp.z < chestZ && pawBRp.z > pelvisZ && pawBRp.z < chestZ;
  const frontAhead = pawFLp.z > chestZ && pawFRp.z > chestZ;
  let worstSphinxHRatio = 0;
  let worstSphinxHVar = "";
  let worstChinDistCm = 0;
  let worstChinVar = "";
  for (const vm of variantMeshes) {
    const ev = evalSkinnedVariant(vm, sphinxMats);
    const hRatio = ev.maxYNoEarTail / vm.standHeight;
    if (hRatio > worstSphinxHRatio) {
      worstSphinxHRatio = hRatio;
      worstSphinxHVar = vm.id;
    }
    // Distance from lowest chin/jaw vertex to top surface of front paws (pawMid with paw top y = pawY + 0.025)
    const pawTop = frontPawMid.clone();
    pawTop.y += 0.025;
    const chinDistCm = Math.max(0, ev.chinPos.distanceTo(pawTop)) * 100;
    if (chinDistCm > worstChinDistCm) {
      worstChinDistCm = chinDistCm;
      worstChinVar = vm.id;
    }
  }
  check(
    "dog-v2 sphinx (13 variants): flat sphinx (height<=55%, hind between pelvis-chest, front ahead, chin<=2cm of paws)",
    worstSphinxHRatio <= 0.55 && hindBetween && frontAhead && worstChinDistCm <= 2.0,
    `maxH=${(worstSphinxHRatio * 100).toFixed(1)}%(${worstSphinxHVar}), hindZ=${pawBLp.z.toFixed(3)} in [${pelvisZ.toFixed(2)},${chestZ.toFixed(2)}], frontZ=${pawFLp.z.toFixed(3)}, chinToPaws=${worstChinDistCm.toFixed(1)}cm(${worstChinVar})`,
  );

  // 14g. Sit / blocked / ear-scratch anatomy:
  // - Front lower legs vertical (<= 15° from -Y)
  // - Hind paws tucked within 4 cm of front paws along body Z axis
  // - Chest uprightness (`chestLeanBackDeg`): angle of chest (`spine2`) local +Y axis vs world +Y in sagittal plane:
  //     +deg = chest leaning BACKWARD (-Z), -deg = chest leaning FORWARD (+Z), 0° = strictly upright.
  //     Asserted in [-15°, +10°] for a proud upright chest.
  // - Pelvis-to-chest back slope (`spineSlopeDeg`): angle of (spine2 - spine0) vs world +Y:
  //     +deg = leaning backward (-Z), -deg = sloping forward (+Z). Because spine length (~0.36m) & front leg (~0.35m)
  //     form a right triangle with grounded pelvis & front paws, a real sitting dog's back slopes forward in [-48°, -25°].
  samplePoseAt("sit", 0.55);
  const downVec = new THREE.Vector3(0, -1, 0);
  const flDir = getBonePos("pawFL").sub(getBonePos("lowerLegFL")).normalize();
  const frDir = getBonePos("pawFR").sub(getBonePos("lowerLegFR")).normalize();
  const sitFlDeg = (Math.acos(Math.max(-1, Math.min(1, flDir.dot(downVec)))) * 180) / Math.PI;
  const sitFrDeg = (Math.acos(Math.max(-1, Math.min(1, frDir.dot(downVec)))) * 180) / Math.PI;
  const sitPelvis = getBonePos("spine0");
  const sitChest = getBonePos("spine2");
  const sitSpineSlopeDeg = (Math.atan2(-(sitChest.z - sitPelvis.z), sitChest.y - sitPelvis.y) * 180) / Math.PI;
  const qSitChest = new THREE.Quaternion();
  poseRig.bones.spine2.getWorldQuaternion(qSitChest);
  const chestUpW = new THREE.Vector3(0, 1, 0).applyQuaternion(qSitChest).normalize();
  // +deg = chest leaning backward (-Z), -deg = chest leaning forward (+Z), 0° = upright
  const sitChestLeanBackDeg = (Math.atan2(-chestUpW.z, chestUpW.y) * 180) / Math.PI;
  const sitHindFrontZCm =
    Math.max(
      Math.abs(getBonePos("pawBL").z - getBonePos("pawFL").z),
      Math.abs(getBonePos("pawBR").z - getBonePos("pawFR").z),
    ) * 100;
  samplePoseAt("blocked", 0.8);
  const blkHindFrontZCm =
    Math.max(
      Math.abs(getBonePos("pawBL").z - getBonePos("pawFL").z),
      Math.abs(getBonePos("pawBR").z - getBonePos("pawFR").z),
    ) * 100;
  samplePoseAt("idle_earScratch", 0.95);
  const earHindFrontZCm = Math.abs(getBonePos("pawBR").z - getBonePos("pawFR").z) * 100;
  check(
    "dog-v2 sit/blocked/earScratch: vertical front legs (<=15°), hind<=4cm of front, upright chest in [-15..+10°] & canine back slope [-48..-25°]",
    sitFlDeg <= 15.0 &&
      sitFrDeg <= 15.0 &&
      sitChestLeanBackDeg >= -15.0 &&
      sitChestLeanBackDeg <= 10.0 &&
      sitSpineSlopeDeg >= -48.0 &&
      sitSpineSlopeDeg <= -25.0 &&
      sitHindFrontZCm <= 4.0 &&
      blkHindFrontZCm <= 4.0 &&
      earHindFrontZCm <= 4.0,
    `FL=${sitFlDeg.toFixed(1)}°, chestLeanBack=${sitChestLeanBackDeg.toFixed(1)}° (+back/-fwd in [-15..+10°]), spineSlope=${sitSpineSlopeDeg.toFixed(1)}° (pelvis->chest), hindToFrontZ(sit=${sitHindFrontZCm.toFixed(1)}cm, blk=${blkHindFrontZCm.toFixed(1)}cm, ear=${earHindFrontZCm.toFixed(1)}cm)`,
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

  // 15. Stage 3 Per-Room REAL Furniture Contact Test (every room/desk in real Office v4 layout!)
  // Verifies sleep-on-real-bed and work-at-real-chair/desk stay within <= 10 mm contact error
  // and ZERO vertices go more than 5 mm below the room's real bed or chair surface!
  let worstRoomContactErrMm = 0;
  let worstRoomContactLabel = "";
  let worstRoomBelowMm = 0;
  let worstRoomBelowLabel = "";
  let roomsTested = 0;

  const dogSlots = layout.slots.filter((s) => s.kind === "main-room" || s.kind === "atrium" || s.kind === "side-desk");
  for (const slot of dogSlots) {
    const a = roles.find((x) => x.id === slot.id);
    if (!a || a.status === "planned") continue;
    const surfaces = getRoomFurnitureSurfaces(slot);
    const baseSpec = selectDogVariant({
      id: a.id,
      tier: slot.tier,
      department: slot.department,
      provider: a.model && /gemini|google/i.test(a.model) ? "google" : "claude",
    });
    const spec = { ...baseSpec, scale: officeDogScale(baseSpec.scale, slot.tier) };
    const vm = variantMeshes.find((m) => m.archName === `dog_${spec.earStyle}_${spec.tailStyle}`) || variantMeshes[0];
    const profile = makeRoomClipProfile(slot.kind, surfaces, spec.scale);
    const rRig = createHeadlessDogRig(spec);
    const rBrain = new DogAnimationBrain(rRig, { seed: 3, profile });
    const rInv = rRig.skeleton.boneInverses;

    const evalRoomPose = (clip, tSec) => {
      rRig.root.position.set(0, surfaces.floorY, 0);
      rBrain.playClip("idle", 0);
      rBrain.playClip(clip, 0);
      const steps = Math.max(1, Math.ceil(tSec / (1 / 60)));
      for (let i = 0; i < steps; i++) rBrain.update(tSec / steps);
      rRig.root.updateMatrixWorld(true);
      rRig.skeleton.update();
      const mats = rRig.skeleton.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, rInv[i]));
      let minY = Infinity;
      for (let i = 0; i < vm.vCount; i++) {
        const vx = vm.restPos[i * 3];
        const vy = vm.restPos[i * 3 + 1];
        const vz = vm.restPos[i * 3 + 2];
        let py = 0;
        for (let k = 0; k < 4; k++) {
          const w = vm.skinW[i * 4 + k];
          if (w <= 0) continue;
          const e = mats[vm.skinJ[i * 4 + k]].elements;
          py += w * (e[1] * vx + e[5] * vy + e[9] * vz + e[13]);
        }
        if (py < minY) minY = py;
      }
      const boneY = (n) => new THREE.Vector3().setFromMatrixPosition(rRig.bones[n].matrixWorld).y;
      return { minY, boneY };
    };

    // Check 1: Sleep on room's REAL bed cushion
    const sl = evalRoomPose("sleep", 0.5);
    const bedBelowMm = (surfaces.bedTopY - sl.minY) * 1000;
    const bedGapMm = Math.abs(sl.minY - surfaces.bedTopY) * 1000;
    if (bedBelowMm > worstRoomBelowMm) {
      worstRoomBelowMm = bedBelowMm;
      worstRoomBelowLabel = `${slot.id}.sleep(bed)`;
    }
    if (bedGapMm > worstRoomContactErrMm) {
      worstRoomContactErrMm = bedGapMm;
      worstRoomContactLabel = `${slot.id}.sleep(bed)`;
    }

    // Check 2: Work on room's REAL chair seat + REAL desk top
    const wk = evalRoomPose("work", 0.01);
    const seatBelowMm = (surfaces.chairSeatY - wk.minY) * 1000;
    const seatGapMm = Math.abs(wk.minY - surfaces.chairSeatY) * 1000;
    const deskPawErrMm = Math.abs(wk.boneY("pawFL") - 0.05 * spec.scale - surfaces.deskTopY) * 1000;
    if (seatBelowMm > worstRoomBelowMm) {
      worstRoomBelowMm = seatBelowMm;
      worstRoomBelowLabel = `${slot.id}.work(chair)`;
    }
    if (seatGapMm > worstRoomContactErrMm) {
      worstRoomContactErrMm = seatGapMm;
      worstRoomContactLabel = `${slot.id}.work(chair)`;
    }
    if (deskPawErrMm > worstRoomContactErrMm) {
      worstRoomContactErrMm = deskPawErrMm;
      worstRoomContactLabel = `${slot.id}.work(desk)`;
    }

    rBrain.dispose();
    rRig.dispose();
    roomsTested++;
  }

  check(
    "dog-v2 office rooms: every room real bed/chair/desk contact <= 10 mm and no vertex > 5 mm below support (at scaled office size)",
    roomsTested >= 15 && // 7 side desks since Drive, Data, Colab were removed and 4 growth roles merged (2026-12-12)
    worstRoomContactErrMm <= 10.0 && worstRoomBelowMm <= 5.0,
    `rooms=${roomsTested}, officeScale=${OFFICE_DOG_SCALE}, maxContactErr=${worstRoomContactErrMm.toFixed(1)}mm (${worstRoomContactLabel}), worstBelow=${worstRoomBelowMm.toFixed(1)}mm (${worstRoomBelowLabel || "none"})`,
  );

  // 15b. Stage 4 Overview visibility & readability at 1280x800 default camera:
  // Every dog's projected on-screen height >= 18 px AND zero dogs hidden behind any room wall!
  {
    const box = layout.presetBoxes.all;
    const ISO_DIST = 64;
    const elRad = (35 * Math.PI) / 180;
    const azRad = (45 * Math.PI) / 180;
    const dx = Math.cos(elRad) * Math.sin(azRad);
    const dy = Math.sin(elRad);
    const dz = Math.cos(elRad) * Math.cos(azRad);
    const refCam = new THREE.OrthographicCamera();
    const cx = (box.minX + box.maxX) / 2;
    const cy = (box.minY + box.maxY) / 2;
    const cz = (box.minZ + box.maxZ) / 2;
    refCam.position.set(cx + ISO_DIST * dx, cy + ISO_DIST * dy, cz + ISO_DIST * dz);
    refCam.lookAt(cx, cy, cz);
    refCam.updateMatrixWorld(true);
    let minVX = Infinity;
    let maxVX = -Infinity;
    let minVY = Infinity;
    let maxVY = -Infinity;
    const vTmp = new THREE.Vector3();
    for (const x of [box.minX, box.maxX]) {
      for (const y of [box.minY, box.maxY]) {
        for (const z of [box.minZ, box.maxZ]) {
          vTmp.set(x, y, z).applyMatrix4(refCam.matrixWorldInverse);
          minVX = Math.min(minVX, vTmp.x);
          maxVX = Math.max(maxVX, vTmp.x);
          minVY = Math.min(minVY, vTmp.y);
          maxVY = Math.max(maxVY, vTmp.y);
        }
      }
    }
    // 1280x800 viewport with right panel inset (326+12) & top/bottom bars (64+60)
    const availW = 1280 - 338;
    const availH = 800 - 124;
    const fill = 1 - 0.058 * 2;
    const worldPerPx = Math.max((maxVX - minVX) / (availW * fill), (maxVY - minVY) / (availH * fill));
    const vertPxPerUnit = (1 / worldPerPx) * Math.cos(elRad);

    const walls = [];
    for (const s of layout.slots) {
      if (s.kind === "main-room") {
        walls.push({ owner: s.id, axis: "z", val: s.rect.z, min: s.rect.x, max: s.rect.x + s.rect.w, y0: s.elevation, y1: s.elevation + WALL_HEIGHT });
        walls.push({ owner: s.id, axis: "x", val: s.rect.x, min: s.rect.z, max: s.rect.z + s.rect.d, y0: s.elevation, y1: s.elevation + WALL_HEIGHT });
      }
    }

    let minDogPxH = Infinity;
    let minDogId = "";
    const occluded = [];
    for (const s of dogSlots) {
      const a = roles.find((x) => x.id === s.id);
      if (!a || a.status === "planned") continue;
      const baseSpec = selectDogVariant({ id: a.id, tier: s.tier, department: s.department, provider: "claude" });
      const pxH = 0.72 * officeDogScale(baseSpec.scale, s.tier) * vertPxPerUnit;
      if (pxH < minDogPxH) {
        minDogPxH = pxH;
        minDogId = s.id;
      }
      const surf = getRoomFurnitureSurfaces(s);
      for (const [spot, pt] of [
        ["bed", { x: surf.bedPos.x, y: surf.bedTopY + 0.16, z: surf.bedPos.z }],
        ["chair", { x: surf.chairPos.x, y: surf.chairSeatY + 0.25, z: surf.chairPos.z }],
      ]) {
        for (const w of walls) {
          if (w.owner === s.id) continue;
          const t = w.axis === "z" ? (w.val - pt.z) / dz : (w.val - pt.x) / dx;
          if (t <= 0.05) continue;
          const hx = pt.x + t * dx;
          const hy = pt.y + t * dy;
          const hz = pt.z + t * dz;
          const inSpan = w.axis === "z" ? hx >= w.min && hx <= w.max : hz >= w.min && hz <= w.max;
          if (inSpan && hy >= w.y0 && hy <= w.y1) {
            occluded.push(`${s.id}.${spot}->${w.owner}`);
          }
        }
      }
    }
    check(
      "dog-v2 overview (1280x800): every dog on-screen height >= 18 px and zero dogs hidden behind walls",
      minDogPxH >= 18.0 && occluded.length === 0,
      `minPxH=${minDogPxH.toFixed(1)}px (${minDogId}), occluded=${occluded.length ? occluded.join(",") : "none"}`,
    );
  }

  // 16. Stage 3 DogSoundGate unit tests (all rules: focus, visibility, 5s startup, quiet hours incl. midnight, cooldowns, max 1, toggles, mute)
  // Pick a clean daytime timestamp: 2026-12-10T11:00:00Z = 14:00 Europe/Istanbul
  const dayStart = Date.parse("2026-12-10T11:00:00Z");
  const gate = new DogSoundGate({ openedAtMs: dayStart, visible: true, focused: true, timeZone: "Europe/Istanbul" });

  // Startup silence (first 5 s)
  const rStartEarly = gate.tryAcquire("coach", "start", dayStart + 2000);
  // Sleep & walk never make sound even after startup
  const rSleep = gate.tryAcquire("coach", "sleep", dayStart + 6000);
  const rWalk = gate.tryAcquire("coach", "walk", dayStart + 6000);
  // Hidden / unfocused block
  gate.setVisible(false);
  const rHidden = gate.tryAcquire("coach", "start", dayStart + 6000);
  gate.setVisible(true);
  gate.setFocused(false);
  const rBlur = gate.tryAcquire("coach", "start", dayStart + 6000);
  gate.setFocused(true);
  // First valid sound plays!
  const rOk1 = gate.tryAcquire("coach", "done", dayStart + 6000);
  // Max 1 at a time (busy within 440 ms)
  const rBusy = gate.tryAcquire("shoot", "start", dayStart + 6100);
  // Global 3 s cooldown blocks other dog at +1500 ms
  const rGlobalCd = gate.tryAcquire("shoot", "start", dayStart + 7500);
  // Other dog allowed after >= 3 s
  const rOk2 = gate.tryAcquire("shoot", "start", dayStart + 9200);
  // Same dog ("coach") still blocked by per-dog 10 s cooldown at +13000 ms (only 7 s since 6000)
  const rDogCd = gate.tryAcquire("coach", "start", dayStart + 13000);
  // Same dog ("coach") allowed after >= 10 s (at +16500 ms)
  const rOk3 = gate.tryAcquire("coach", "start", dayStart + 16500);

  // Per-event toggle off blocks that event only (including dedicated `wake` toggle!)
  gate.setSettings({ events: { start: true, wake: false, done: false, problem: true, interact: true } });
  const rEvOff = gate.tryAcquire("manager", "done", dayStart + 20000);
  const rWakeOff = gate.tryAcquire("manager", "wake", dayStart + 20100);
  gate.setSettings({ events: { start: true, wake: true, done: true, problem: true, interact: true } });

  // Quick mute & disabled & volume 0 block
  gate.setQuickMuted(true);
  const rMuted = gate.tryAcquire("manager", "done", dayStart + 21000);
  gate.setQuickMuted(false);
  gate.setSettings({ enabled: false });
  const rDisabled = gate.tryAcquire("manager", "done", dayStart + 22000);
  gate.setSettings({ enabled: true, volume: 0 });
  const rZeroVol = gate.tryAcquire("manager", "done", dayStart + 23000);
  gate.setSettings({ volume: 0.4 });

  // Quiet hours (midnight-crossing 23:00-08:00 Europe/Istanbul!)
  // 2026-12-10T20:30:00Z = 23:30 Istanbul; 2026-12-10T23:15:00Z = 02:15 Istanbul; 2026-12-11T05:05:00Z = 08:05 Istanbul
  const quietGate = new DogSoundGate({ openedAtMs: Date.parse("2026-12-10T10:00:00Z"), timeZone: "Europe/Istanbul" });
  const rQuiet2330 = quietGate.tryAcquire("coach", "start", Date.parse("2026-12-10T20:30:00Z"));
  const rQuiet0215 = quietGate.tryAcquire("coach", "start", Date.parse("2026-12-10T23:15:00Z"));
  const rAfter0805 = quietGate.tryAcquire("coach", "start", Date.parse("2026-12-11T05:05:00Z"));
  const daytimeQuietOk =
    isMinuteInQuietRange(14 * 60, 13 * 60, 15 * 60) === true &&
    isMinuteInQuietRange(16 * 60, 13 * 60, 15 * 60) === false &&
    isInQuietHours(Date.parse("2026-12-10T20:30:00Z"), "23:00", "08:00", "Europe/Istanbul") === true;

  check(
    "dog-audio gate: startup 5s, hidden/blur, sleep/walk silent, 3s global & 10s dog cooldown, max 1, toggles, mute & midnight quiet hours",
    rStartEarly.reason === "startup-silence" &&
      rSleep.reason === "no-sound-event" &&
      rWalk.reason === "no-sound-event" &&
      rHidden.reason === "hidden" &&
      rBlur.reason === "unfocused" &&
      rOk1.allowed === true &&
      rBusy.reason === "busy" &&
      rGlobalCd.reason === "global-cooldown" &&
      rOk2.allowed === true &&
      rDogCd.reason === "dog-cooldown" &&
      rOk3.allowed === true &&
      rEvOff.reason === "event-off" &&
      rWakeOff.reason === "event-off" &&
      rMuted.reason === "muted" &&
      rDisabled.reason === "disabled" &&
      rZeroVol.reason === "muted" &&
      rQuiet2330.reason === "quiet-hours" &&
      rQuiet0215.reason === "quiet-hours" &&
      rAfter0805.allowed === true &&
      daytimeQuietOk,
    `ok1=${rOk1.allowed}, busy=${rBusy.reason}, globalCd=${rGlobalCd.reason}, dogCd=${rDogCd.reason}, quiet2330=${rQuiet2330.reason}, quiet0215=${rQuiet0215.reason}, after0805=${rAfter0805.allowed}`,
  );

  // 17. Stage 3 Settings IPC validator tests (rejects bad types, clamps volume, rejects bad HH:MM, drops unknown keys!)
  const badPatch = {
    enabled: "yes",
    volume: 4.7,
    quietEnabled: 123,
    quietStart: "25:99",
    quietEnd: "8:00",
    hackerKey: "drop-me",
    events: { start: false, wake: "bad", done: "nope", problem: 1, interact: false, injected: true },
  };
  const clean1 = sanitizeDogSoundSettings(badPatch, DEFAULT_DOG_SOUND_SETTINGS);
  const cleanWakeOff = sanitizeDogSoundSettings({ events: { wake: false } }, DEFAULT_DOG_SOUND_SETTINGS);
  const cleanNegVol = sanitizeDogSoundSettings({ volume: -0.9, quietStart: "22:30", quietEnd: "07:15" }, DEFAULT_DOG_SOUND_SETTINGS);
  const cleanNaNVol = sanitizeDogSoundSettings({ volume: NaN }, DEFAULT_DOG_SOUND_SETTINGS);
  const hasUnknownKeys =
    "hackerKey" in clean1 ||
    "injected" in clean1.events ||
    Object.keys(clean1).length !== 6 ||
    Object.keys(clean1.events).length !== 5;

  check(
    "settings IPC validator: rejects wrong types & bad times, clamps volume 0..1, validates wake toggle, drops unknown keys",
    clean1.enabled === true &&
      clean1.volume === 1 &&
      clean1.quietEnabled === true &&
      clean1.quietStart === "23:00" &&
      clean1.quietEnd === "08:00" &&
      clean1.events.start === false &&
      clean1.events.wake === true &&
      cleanWakeOff.events.wake === false &&
      clean1.events.done === true &&
      clean1.events.problem === true &&
      clean1.events.interact === false &&
      cleanNegVol.volume === 0 &&
      cleanNegVol.quietStart === "22:30" &&
      cleanNegVol.quietEnd === "07:15" &&
      cleanNaNVol.volume === 0.3 &&
      !hasUnknownKeys,
    `volHi=${clean1.volume}, volLo=${cleanNegVol.volume}, wakeBad=${clean1.events.wake}, wakeOff=${cleanWakeOff.events.wake}, qStart=${clean1.quietStart}->${cleanNegVol.quietStart}, unknownDropped=${!hasUnknownKeys}`,
  );
}
