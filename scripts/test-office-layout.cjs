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
const { computeLayout, ROOM_HERO_PROPS, escHtml, sanitizeAgent, safeState } = mod;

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

// 4. Compact cozy lounge beds (2 rows, inside loungeRect)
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
check(
  "compact cozy lounge beds (2 rows, no overlap, ~half footprint)",
  layout.cushions.length === 13 && minCushionDist >= 0.52 && allInsideLounge && loungeArea <= 12,
  `count=${layout.cushions.length}, minDist=${minCushionDist.toFixed(2)}, area=${loungeArea.toFixed(1)}`,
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
