/**
 * Pure architectural layout data for Atolye Agent Office v4.
 * Zero Three.js or DOM imports so it can be unit-tested directly in Node.
 *
 * Layout (top-down, -Z = back/upper-right, +Z = front/lower-left, -X = left, +X = right):
 *
 *  [  shoot  ]   [  coach  ]   [ quality ]   [  video  ]            (Row 0: Engineering + video studio)
 *  ─────────────────────────── walkway ───────────────────────────
 *  [ auditor ]   [          MANAGER ATRIUM (open)            ]   [ social ]  (Row 1)
 *  ─────────────────────────── walkway ───────────────────────────
 *  [  tech   ]   [    sponsor    ]   [    store    ]   [stairs]    (Row 2: Growth & Intel)
 *  ═══════════════════════════════════════════════════════════════
 *  [  SIDE TEAM HALL: 13 desks (2 rows)  |  cozy lounge (2 rows) ] (Lower terrace, y = -0.36)
 */
import { deptOf, tierOf, type DeptId, type TierId } from "../departments";
import type { OfficeAgent, OfficeFilter } from "./types";
export { clipSafe, escHtml, ROOM_HERO_PROPS, safeState, sanitizeAgent } from "./sanitize";
export {
  DogBrain,
  DONE_RETURN_SEC,
  HOP_DURATION_SEC,
  REDUCED_FADE_SEC,
  STRETCH_DURATION_SEC,
  WALK_DURATION_SEC,
} from "./actor/brain";
export {
  listStudioDogVariants,
  MAIN_DOG_PRESETS,
  selectDogVariant,
  SIDE_DOG_PRESETS,
} from "./actor/dogVariants";
export {
  DEFAULT_DOG_SOUND_SETTINGS,
  isInQuietHours,
  isMinuteInQuietRange,
  parseHHMM,
  sanitizeDogSoundSettings,
  TIME_HHMM_RE,
  type DogSoundSettings,
} from "./soundSettings";
export {
  ALL_DOG_SOUND_KINDS,
  DogSoundGate,
  GLOBAL_COOLDOWN_MS,
  PER_DOG_COOLDOWN_MS,
  STARTUP_SILENCE_MS,
} from "./actor/dogAudio";
export {
  buildOfficeFeed,
  computeTodayCounts,
  deriveOfficeCounters,
  isNoiseCommit,
  istanbulClock,
  istanbulDayKey,
  istanbulGreeting,
  MERGE_WINDOW_MS,
  roleDotColor,
  templateHeadline,
} from "./feed";

export type Vec3 = { x: number; y: number; z: number };
export type Rect = { x: number; z: number; w: number; d: number };
export type Box3Data = { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };

export type SlotKind = "atrium" | "main-room" | "side-desk" | "furniture";
export type FurnitureKind = "server-rack" | "bookshelf";

export type RoomPropKind =
  | "shoot"
  | "coach"
  | "quality"
  | "social"
  | "sponsor"
  | "store"
  | "tech"
  | "video"
  | "auditor"
  | "manager";

export type AgentSlot = {
  id: string;
  tier: TierId;
  department: DeptId;
  kind: SlotKind;
  zone: "main" | "side-hall" | "atrium";
  /** Footprints in world space (for collision checks, floor slabs, hit testing). */
  rect: Rect;
  /** Floor surface elevation. */
  elevation: number;
  /** Center point for camera focus and card anchor. */
  center: Vec3;
  /** Chair position (where the dog sits when working/blocked). */
  chair: Vec3;
  /** Desk top center (target for work packets & laptop placement). */
  desk: Vec3;
  /** Resting bed / lounge bed position (where idle dog sleeps). */
  bed: Vec3;
  /** Ordered walk waypoints from bed to chair (in world space). */
  waypoints: Vec3[];
  /** Character scale (1.0 main, 1.15 manager, 0.8 side). */
  actorScale: number;
  /** Role-specific prop id for main rooms. */
  prop?: RoomPropKind;
  /** Furniture type for non-agent roles (bridge, info). */
  furnitureKind?: FurnitureKind;
  /** Desk index inside Side Hall InstancedMesh (0..N-1) when kind === "side-desk". */
  deskIndex?: number;
  /** Bed index inside Side Hall lounge when kind === "side-desk". */
  cushionIndex?: number;
};

export type CameraTarget = {
  center: Vec3;
  zoom: number;
};

export type OfficeLayout = {
  slots: AgentSlot[];
  byId: Map<string, AgentSlot>;
  mainDeck: Rect & { elevation: number };
  sideDeck: Rect & { elevation: number };
  /** Walkway path strips between main rooms. */
  walkways: Rect[];
  /** Cozy lounge footprint inside the Side Hall. */
  loungeRect: Rect;
  /** Total diorama footprint. */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number; w: number; d: number };
  /** Static low-profile dog bed positions in the Side Hall cozy corner. */
  cushions: Vec3[];
  /** Exact 3D bounding boxes for camera preset framing. */
  presetBoxes: Record<OfficeFilter, Box3Data>;
  deptBoxes: Record<DeptId, Box3Data>;
  /** Legacy fallback center/zoom presets. */
  presets: Record<OfficeFilter, CameraTarget>;
  deptPresets: Record<DeptId, CameraTarget>;
};

export const MAIN_ELEVATION = 0;
export const SIDE_ELEVATION = -0.36;
export const WALL_HEIGHT = 2.22;
export const WALL_THICKNESS = 0.22;

const DECK_W = 21.6;
const HALF_W = DECK_W / 2; // 10.8
const GAP = 0.92;

/** Main deck occupies z in [-11.6, +4.2], side deck occupies z in [+5.05, +11.0]. */
export const MAIN_DECK: Rect & { elevation: number } = {
  x: -HALF_W,
  z: -11.6,
  w: DECK_W,
  d: 15.8,
  elevation: MAIN_ELEVATION,
};

export const SIDE_DECK: Rect & { elevation: number } = {
  x: -HALF_W,
  z: 5.05,
  w: DECK_W,
  d: 5.95,
  elevation: SIDE_ELEVATION,
};

/** Loose 3-row cozy lounge in Side Hall (13 beds spaced >= 0.90 apart so dogs never pile up). */
export const LOUNGE_RECT: Rect = {
  x: 5.25,
  z: 5.85,
  w: 5.05,
  d: 3.85,
};

type MainRoomSpec = {
  id: RoomPropKind;
  kind: "atrium" | "main-room";
  rect: Rect;
  department: DeptId;
  /** Local offsets inside rect (x from rect.x, z from rect.z). */
  deskLocal: [number, number];
  chairLocal: [number, number];
  bedLocal: [number, number];
  waypointLocal: [number, number];
};

const ROW0_Z = -11.35;
const ROW0_D = 4.4;
const ROW0_W = 4.7;
const ROW0_X0 = -(ROW0_W * 4 + GAP * 3) / 2; // -10.78 (4 rooms since the video team, 2026-12-20)

const ROW1_Z = ROW0_Z + ROW0_D + GAP; // -6.03
const ROW1_D = 4.6;

const ROW2_Z = ROW1_Z + ROW1_D + GAP; // -0.51
const ROW2_D = 4.4;

export const MAIN_ROOM_SPECS: readonly MainRoomSpec[] = [
  // Row 0 — Engineering (back row, centered)
  {
    id: "shoot",
    kind: "main-room",
    department: "muhendislik",
    rect: { x: ROW0_X0, z: ROW0_Z, w: ROW0_W, d: ROW0_D },
    deskLocal: [2.72, 1.4],
    chairLocal: [2.72, 2.12],
    bedLocal: [0.95, 2.95],
    waypointLocal: [2.05, 2.75],
  },
  {
    id: "coach",
    kind: "main-room",
    department: "muhendislik",
    rect: { x: ROW0_X0 + ROW0_W + GAP, z: ROW0_Z, w: ROW0_W, d: ROW0_D },
    deskLocal: [2.72, 1.4],
    chairLocal: [2.72, 2.12],
    bedLocal: [0.95, 2.95],
    waypointLocal: [2.05, 2.75],
  },
  {
    id: "quality",
    kind: "main-room",
    department: "muhendislik",
    rect: { x: ROW0_X0 + (ROW0_W + GAP) * 2, z: ROW0_Z, w: ROW0_W, d: ROW0_D },
    deskLocal: [2.72, 1.4],
    chairLocal: [2.72, 2.12],
    bedLocal: [0.95, 2.95],
    waypointLocal: [2.05, 2.75],
  },
  {
    id: "video",
    kind: "main-room",
    department: "buyume",
    rect: { x: ROW0_X0 + (ROW0_W + GAP) * 3, z: ROW0_Z, w: ROW0_W, d: ROW0_D },
    deskLocal: [2.72, 1.4],
    chairLocal: [2.72, 2.12],
    bedLocal: [0.95, 2.95],
    waypointLocal: [2.05, 2.75],
  },
  // Row 1 — Auditor | Manager Atrium (wall-less) | Social
  {
    id: "auditor",
    kind: "main-room",
    department: "yonetim",
    rect: { x: -HALF_W, z: ROW1_Z, w: 4.7, d: ROW1_D },
    deskLocal: [2.72, 1.44],
    chairLocal: [2.72, 2.16],
    bedLocal: [0.95, 3.05],
    waypointLocal: [2.05, 2.8],
  },
  {
    id: "manager",
    kind: "atrium",
    department: "yonetim",
    rect: { x: -HALF_W + 4.7 + GAP, z: ROW1_Z, w: 10.36, d: ROW1_D },
    deskLocal: [5.18, 1.98],
    chairLocal: [5.18, 2.78],
    bedLocal: [1.95, 3.18],
    waypointLocal: [3.6, 3.0],
  },
  {
    id: "social",
    kind: "main-room",
    department: "buyume",
    rect: { x: HALF_W - 4.7, z: ROW1_Z, w: 4.7, d: ROW1_D },
    deskLocal: [2.72, 1.44],
    chairLocal: [2.72, 2.16],
    bedLocal: [0.95, 3.05],
    waypointLocal: [2.05, 2.8],
  },
  // Row 2 — Tech | Sponsor | Store (+ right staircase landing)
  {
    id: "tech",
    kind: "main-room",
    department: "istihbarat",
    rect: { x: -HALF_W, z: ROW2_Z, w: 4.7, d: ROW2_D },
    deskLocal: [2.72, 1.4],
    chairLocal: [2.72, 2.12],
    bedLocal: [0.95, 2.92],
    waypointLocal: [2.05, 2.72],
  },
  {
    id: "sponsor",
    kind: "main-room",
    department: "buyume",
    rect: { x: -HALF_W + 4.7 + GAP, z: ROW2_Z, w: 5.8, d: ROW2_D },
    deskLocal: [3.2, 1.4],
    chairLocal: [3.2, 2.12],
    bedLocal: [1.1, 2.95],
    waypointLocal: [2.35, 2.72],
  },
  {
    id: "store",
    kind: "main-room",
    department: "buyume",
    rect: { x: -HALF_W + 4.7 + GAP + 5.8 + GAP, z: ROW2_Z, w: 5.8, d: ROW2_D },
    deskLocal: [3.2, 1.4],
    chairLocal: [3.2, 2.12],
    bedLocal: [1.1, 2.95],
    waypointLocal: [2.35, 2.72],
  },
];

const MAIN_SPEC_BY_ID = new Map<string, MainRoomSpec>(MAIN_ROOM_SPECS.map((s) => [s.id, s]));

/** Walkway strips between rooms for crisp architectural separation. */
const WALKWAYS: Rect[] = [
  // Horizontal corridor between Row 0 and Row 1
  { x: -HALF_W + 0.15, z: ROW0_Z + ROW0_D + 0.08, w: DECK_W - 0.3, d: GAP - 0.16 },
  // Horizontal corridor between Row 1 and Row 2
  { x: -HALF_W + 0.15, z: ROW1_Z + ROW1_D + 0.08, w: DECK_W - 0.3, d: GAP - 0.16 },
  // Vertical walkways inside Row 0
  { x: ROW0_X0 + ROW0_W + 0.08, z: ROW0_Z + 0.1, w: GAP - 0.16, d: ROW0_D - 0.1 },
  { x: ROW0_X0 + ROW0_W * 2 + GAP + 0.08, z: ROW0_Z + 0.1, w: GAP - 0.16, d: ROW0_D - 0.1 },
  { x: ROW0_X0 + ROW0_W * 3 + GAP * 2 + 0.08, z: ROW0_Z + 0.1, w: GAP - 0.16, d: ROW0_D - 0.1 },
  // Vertical walkways flanking Manager Atrium
  { x: -HALF_W + 4.7 + 0.08, z: ROW1_Z, w: GAP - 0.16, d: ROW1_D + GAP + ROW2_D },
  { x: HALF_W - 4.7 - GAP + 0.08, z: ROW1_Z, w: GAP - 0.16, d: ROW1_D },
  // Vertical walkway between Sponsor and Store
  { x: -HALF_W + 4.7 + GAP + 5.8 + 0.08, z: ROW2_Z, w: GAP - 0.16, d: ROW2_D },
  // Vertical walkway between Store and right stairs landing
  { x: -HALF_W + 4.7 + GAP + 5.8 * 2 + GAP + 0.08, z: ROW2_Z, w: GAP - 0.16, d: ROW2_D },
];

/** Non-agent roles rendered as physical furniture in the Manager Atrium corners. */
const FURNITURE_SPECS: Record<string, { furnitureKind: FurnitureKind; rect: Rect }> = {
  bridge: {
    furnitureKind: "server-rack",
    rect: { x: -4.85, z: ROW1_Z + 0.38, w: 1.05, d: 0.95 },
  },
  info: {
    furnitureKind: "bookshelf",
    rect: { x: 3.75, z: ROW1_Z + 0.38, w: 1.15, d: 0.95 },
  },
};

/** Preferred deterministic ordering for the side-hall desks (7 since Drive, Data and Colab were removed and marketing, budget, ads and audience merged into growth, 2026-12-12) (Row A: Eng+Yonetim, Row B: Growth+Intel). */
const SIDE_DESK_ORDER = [
  "reporter",
  "design",
  "build",
  "github",
  "growth",
  "feedback",
  "news",
  "senarist",
  "video-denetci",
  "video-goz",
  "senarist-agy",
  "video-agy",
  "video-denetci-agy",
];

const SIDE_DESK_W = 1.68;
const SIDE_DESK_D = 1.92;
const SIDE_DESK_STEP_X = 2.15;
const SIDE_ROW_A_Z = 5.65;
const SIDE_ROW_B_Z = 8.35;
const SIDE_X0 = -9.95;

/**
 * 13 low-profile dog beds loosely arranged in 3 organic rows inside the Side Hall lounge.
 * Minimum pairwise distance >= 0.95 so curled side dogs never overlap.
 */
export const LOUNGE_CUSHIONS: readonly Vec3[] = [
  // Row 1 (5 beds, organic stagger)
  { x: 5.72, y: SIDE_ELEVATION + 0.08, z: 6.35 },
  { x: 6.72, y: SIDE_ELEVATION + 0.08, z: 6.48 },
  { x: 7.72, y: SIDE_ELEVATION + 0.08, z: 6.32 },
  { x: 8.72, y: SIDE_ELEVATION + 0.08, z: 6.46 },
  { x: 9.72, y: SIDE_ELEVATION + 0.08, z: 6.34 },
  // Row 2 (4 beds, staggered between Row 1)
  { x: 6.05, y: SIDE_ELEVATION + 0.08, z: 7.74 },
  { x: 7.20, y: SIDE_ELEVATION + 0.08, z: 7.86 },
  { x: 8.35, y: SIDE_ELEVATION + 0.08, z: 7.72 },
  { x: 9.50, y: SIDE_ELEVATION + 0.08, z: 7.84 },
  // Row 3 (4 beds, front loose row)
  { x: 5.82, y: SIDE_ELEVATION + 0.08, z: 9.12 },
  { x: 6.97, y: SIDE_ELEVATION + 0.08, z: 9.02 },
  { x: 8.12, y: SIDE_ELEVATION + 0.08, z: 9.16 },
  { x: 9.27, y: SIDE_ELEVATION + 0.08, z: 9.04 },
];

function sideDeskRect(index: number): Rect {
  if (index < 7) {
    return { x: SIDE_X0 + index * SIDE_DESK_STEP_X, z: SIDE_ROW_A_Z, w: SIDE_DESK_W, d: SIDE_DESK_D };
  }
  if (index < 13) {
    const col = index - 7;
    return { x: SIDE_X0 + col * SIDE_DESK_STEP_X, z: SIDE_ROW_B_Z, w: SIDE_DESK_W, d: SIDE_DESK_D };
  }
  if (index === 13) {
    // 14th slot sits neatly at Row B, column 6
    return { x: SIDE_X0 + 6 * SIDE_DESK_STEP_X, z: SIDE_ROW_B_Z, w: SIDE_DESK_W, d: SIDE_DESK_D };
  }
  const extra = index - 14;
  const col = extra % 7;
  const row = Math.floor(extra / 7);
  return {
    x: SIDE_X0 + col * SIDE_DESK_STEP_X,
    z: SIDE_ROW_B_Z + 2.5 + row * 2.3,
    w: SIDE_DESK_W,
    d: SIDE_DESK_D,
  };
}

function cushionPosition(index: number): Vec3 {
  if (index < LOUNGE_CUSHIONS.length) return { ...LOUNGE_CUSHIONS[index] };
  const extra = index - LOUNGE_CUSHIONS.length;
  return {
    x: 6.2 + (extra % 6) * 0.62,
    y: SIDE_ELEVATION + 0.08,
    z: 9.15 + Math.floor(extra / 6) * 0.85,
  };
}

export type LayoutRoleInput = Pick<OfficeAgent, "id" | "team" | "department" | "tier" | "agent">;

/**
 * Computes deterministic, collision-free slots for all provided roles.
 * Main roles (10) map to their dedicated main rooms / atrium.
 * Non-agent roles (`bridge`, `info`) map to Atrium furniture slots.
 * Side roles and any unknown IDs map to the Side Team Hall.
 */
export function computeLayout(roles: readonly LayoutRoleInput[]): OfficeLayout {
  const slots: AgentSlot[] = [];
  const byId = new Map<string, AgentSlot>();
  const usedMainIds = new Set<string>();
  const sideDeskRoles: { role: LayoutRoleInput; department: DeptId }[] = [];

  for (const r of roles) {
    if (byId.has(r.id)) continue;
    const tier = tierOf({ id: r.id, tier: r.tier });
    const department = deptOf({ department: r.department as DeptId | undefined, team: r.team });

    // 1. Non-agent Atrium furniture (bridge = server rack, info = bookshelf)
    const furn = FURNITURE_SPECS[r.id];
    if (furn && (r.agent === false || tier === "side")) {
      const cx = furn.rect.x + furn.rect.w / 2;
      const cz = furn.rect.z + furn.rect.d / 2;
      const slot: AgentSlot = {
        id: r.id,
        tier: "side",
        department,
        kind: "furniture",
        zone: "atrium",
        rect: { ...furn.rect },
        elevation: MAIN_ELEVATION,
        center: { x: cx, y: MAIN_ELEVATION + 0.75, z: cz },
        desk: { x: cx, y: MAIN_ELEVATION + 0.85, z: cz },
        chair: { x: cx, y: MAIN_ELEVATION + 0.12, z: cz + 0.6 },
        bed: { x: cx, y: MAIN_ELEVATION + 0.12, z: cz + 0.6 },
        waypoints: [{ x: cx, y: MAIN_ELEVATION + 0.12, z: cz + 0.6 }],
        actorScale: 0,
        furnitureKind: furn.furnitureKind,
      };
      slots.push(slot);
      byId.set(r.id, slot);
      continue;
    }

    // 2. Known Main Team room or Manager Atrium
    const mainSpec = MAIN_SPEC_BY_ID.get(r.id);
    if (tier === "main" && mainSpec && !usedMainIds.has(mainSpec.id)) {
      usedMainIds.add(mainSpec.id);
      const { rect } = mainSpec;
      const y = MAIN_ELEVATION;
      const desk: Vec3 = { x: rect.x + mainSpec.deskLocal[0], y: y + 0.86, z: rect.z + mainSpec.deskLocal[1] };
      const chair: Vec3 = { x: rect.x + mainSpec.chairLocal[0], y: y + 0.12, z: rect.z + mainSpec.chairLocal[1] };
      const bed: Vec3 = { x: rect.x + mainSpec.bedLocal[0], y: y + 0.16, z: rect.z + mainSpec.bedLocal[1] };
      const wp: Vec3 = { x: rect.x + mainSpec.waypointLocal[0], y: y + 0.14, z: rect.z + mainSpec.waypointLocal[1] };

      const slot: AgentSlot = {
        id: r.id,
        tier: "main",
        department,
        kind: mainSpec.kind,
        zone: mainSpec.kind === "atrium" ? "atrium" : "main",
        rect: { ...rect },
        elevation: y,
        center: { x: rect.x + rect.w / 2, y: y + 0.7, z: rect.z + rect.d / 2 },
        desk,
        chair,
        bed,
        waypoints: [bed, wp, chair],
        actorScale: mainSpec.kind === "atrium" ? 1.15 : 1.0,
        prop: mainSpec.id,
      };
      slots.push(slot);
      byId.set(r.id, slot);
      continue;
    }

    // 3. Side team roles (and any unknown / overflow roles) go to the Side Hall
    sideDeskRoles.push({ role: r, department });
  }

  sideDeskRoles.sort((a, b) => {
    const ia = SIDE_DESK_ORDER.indexOf(a.role.id);
    const ib = SIDE_DESK_ORDER.indexOf(b.role.id);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return a.role.id.localeCompare(b.role.id);
  });

  const cushions = LOUNGE_CUSHIONS.map((c) => ({ ...c }));

  sideDeskRoles.forEach(({ role: r, department }, idx) => {
    const rect = sideDeskRect(idx);
    const y = SIDE_ELEVATION;
    const deskX = rect.x + rect.w / 2;
    const deskZ = rect.z + 0.52;
    const chairZ = rect.z + 1.24;
    const bed = cushionPosition(idx);
    if (idx >= cushions.length) cushions.push({ ...bed });

    const aisleZ = idx < 7 ? 7.82 : 10.45;
    const wp1: Vec3 = { x: Math.min(bed.x, 4.95), y: y + 0.1, z: aisleZ };
    const wp2: Vec3 = { x: deskX, y: y + 0.1, z: aisleZ };
    const chair: Vec3 = { x: deskX, y: y + 0.1, z: chairZ };

    const slot: AgentSlot = {
      id: r.id,
      tier: "side",
      department,
      kind: "side-desk",
      zone: "side-hall",
      rect,
      elevation: y,
      center: { x: deskX, y: y + 0.45, z: rect.z + rect.d / 2 },
      desk: { x: deskX, y: y + 0.72, z: deskZ },
      chair,
      bed,
      waypoints: [bed, wp1, wp2, chair],
      actorScale: 0.8,
      deskIndex: idx,
      cushionIndex: idx,
    };
    slots.push(slot);
    byId.set(r.id, slot);
  });

  let minX = MAIN_DECK.x;
  let maxX = MAIN_DECK.x + MAIN_DECK.w;
  let minZ = MAIN_DECK.z;
  let maxZ = SIDE_DECK.z + SIDE_DECK.d;
  for (const s of slots) {
    minX = Math.min(minX, s.rect.x);
    maxX = Math.max(maxX, s.rect.x + s.rect.w);
    minZ = Math.min(minZ, s.rect.z);
    maxZ = Math.max(maxZ, s.rect.z + s.rect.d);
  }
  const sideDeck: Rect & { elevation: number } = {
    x: SIDE_DECK.x,
    z: SIDE_DECK.z,
    w: SIDE_DECK.w,
    d: Math.max(SIDE_DECK.d, maxZ - SIDE_DECK.z + 0.5),
    elevation: SIDE_ELEVATION,
  };
  maxZ = sideDeck.z + sideDeck.d;

  const bounds = { minX, maxX, minZ, maxZ, w: maxX - minX, d: maxZ - minZ };

  // Exact 3D framing boxes for each filter preset ("all" ~10% tighter, equal top/bottom margins)
  const presetBoxes: Record<OfficeFilter, Box3Data> = {
    all: {
      minX: bounds.minX + 0.45,
      maxX: bounds.maxX - 0.45,
      minY: SIDE_ELEVATION - 0.35,
      maxY: WALL_HEIGHT - 0.15,
      minZ: bounds.minZ + 0.45,
      maxZ: bounds.maxZ - 0.45,
    },
    main: {
      minX: MAIN_DECK.x + 1.0,
      maxX: MAIN_DECK.x + MAIN_DECK.w - 1.0,
      minY: MAIN_ELEVATION,
      maxY: WALL_HEIGHT + 0.25,
      minZ: MAIN_DECK.z + 0.6,
      maxZ: MAIN_DECK.z + MAIN_DECK.d - 0.8,
    },
    side: {
      minX: sideDeck.x + 0.6,
      maxX: sideDeck.x + sideDeck.w - 0.6,
      minY: SIDE_ELEVATION - 0.15,
      maxY: SIDE_ELEVATION + 1.0,
      minZ: sideDeck.z + 0.15,
      maxZ: sideDeck.z + sideDeck.d - 0.15,
    },
  };

  const deptBoxes = {} as Record<DeptId, Box3Data>;
  const deptPresets = {} as Record<DeptId, CameraTarget>;
  const depts: DeptId[] = ["yonetim", "muhendislik", "buyume", "istihbarat"];
  for (const d of depts) {
    const mainMatches = slots.filter((s) => s.department === d && s.tier === "main");
    const matches = mainMatches.length ? mainMatches : slots.filter((s) => s.department === d);
    if (!matches.length) {
      deptBoxes[d] = { ...presetBoxes.all };
      deptPresets[d] = { center: { x: 0, y: 0, z: (minZ + maxZ) / 2 }, zoom: 1.0 };
      continue;
    }
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const m of matches) {
      x0 = Math.min(x0, m.rect.x);
      x1 = Math.max(x1, m.rect.x + m.rect.w);
      z0 = Math.min(z0, m.rect.z);
      z1 = Math.max(z1, m.rect.z + m.rect.d);
    }
    deptBoxes[d] = {
      minX: x0 - 0.7,
      maxX: x1 + 0.7,
      minY: MAIN_ELEVATION - 0.1,
      maxY: WALL_HEIGHT + 0.65,
      minZ: z0 - 0.7,
      maxZ: z1 + 0.7,
    };
    const span = Math.max(x1 - x0, z1 - z0);
    deptPresets[d] = {
      center: { x: (x0 + x1) / 2, y: 0.4, z: (z0 + z1) / 2 },
      zoom: span <= 6 ? 2.2 : span <= 12 ? 1.7 : 1.45,
    };
  }

  const presets: Record<OfficeFilter, CameraTarget> = {
    all: { center: { x: 0, y: 0, z: (minZ + maxZ) / 2 }, zoom: 1.0 },
    main: { center: { x: 0, y: 0.3, z: MAIN_DECK.z + MAIN_DECK.d / 2 }, zoom: 1.35 },
    side: { center: { x: 0, y: SIDE_ELEVATION + 0.2, z: sideDeck.z + sideDeck.d / 2 }, zoom: 1.65 },
  };

  return {
    slots,
    byId,
    mainDeck: MAIN_DECK,
    sideDeck,
    walkways: WALKWAYS,
    loungeRect: LOUNGE_RECT,
    bounds,
    cushions,
    presetBoxes,
    deptBoxes,
    presets,
    deptPresets,
  };
}

export type RoomFurnitureSurfaces = {
  /** Exact world Y of the room floor slab top. */
  floorY: number;
  /** Exact world Y of the room's dog bed cushion top. */
  bedTopY: number;
  /** Exact world Y of the room's office chair seat top. */
  chairSeatY: number;
  /** Exact world Y of the room's desk tabletop. */
  deskTopY: number;
  /** World Z of the desk edge closest to the chair (front edge facing +Z). */
  deskFrontEdgeZ: number;
  /** World chair center (X, floorY, Z) where the dog sits when working. */
  chairPos: Vec3;
  /** World bed center (X, floorY, Z) where the dog sleeps. */
  bedPos: Vec3;
  /** Open floor position right beside the desk/chair for blocked / failed / done poses (zero chair overlap!). */
  nextToDeskPos: Vec3;
};

/**
 * Office v4 display scale multiplier for Dog v2 actors so every main & side dog
 * reads clearly at default overview zoom (>= 18 px on screen at 1280x800).
 * Real room furniture IK adapts automatically to `officeDogScale(baseScale, tier)`.
 */
export const OFFICE_DOG_SCALE = 1.52;

/** Returns the effective Office v4 world scale for a dog (main slightly larger than side, both >= 18 px at 1280x800). */
export function officeDogScale(baseScale: number, tier: "main" | "side"): number {
  const rel = tier === "side" ? Math.max(0.94, baseScale) : baseScale;
  return rel * OFFICE_DOG_SCALE;
}

/**
 * Computes exact real-world furniture surface heights and contact positions for ANY Office v4 slot
 * (matching build/room.ts, build/atrium.ts, build/sideHall.ts, and build/furniture.ts down to the millimeter!).
 */
export function getRoomFurnitureSurfaces(slot: AgentSlot): RoomFurnitureSurfaces {
  if (slot.kind === "atrium") {
    const floorY = slot.elevation + 0.14;
    // makeDogBed(..., 1.22): cushion top = (0.07 + 0.045) * 1.22 = 0.1403
    const bedTopY = floorY + 0.1403;
    // makeChair: seat center 0.45 + half-thickness 0.035 = 0.485
    const chairSeatY = floorY + 0.485;
    // makeMainDesk(executive): top center 0.75 + half-thickness 0.035 = 0.785, depth = 1.02
    const deskTopY = floorY + 0.785;
    const deskFrontEdgeZ = slot.desk.z + 0.51;
    return {
      floorY,
      bedTopY,
      chairSeatY,
      deskTopY,
      deskFrontEdgeZ,
      chairPos: { x: slot.chair.x, y: floorY, z: slot.chair.z },
      bedPos: { x: slot.bed.x, y: floorY, z: slot.bed.z },
      nextToDeskPos: { x: slot.chair.x - 1.15, y: floorY, z: slot.chair.z + 0.14 },
    };
  }

  if (slot.kind === "side-desk") {
    const floorY = slot.elevation + 0.08;
    // sideHall lounge pad: center floorY + 0.032, height 0.045 -> top = floorY + 0.0545
    const bedTopY = floorY + 0.0545;
    // sideHall chair seat: center floorY + 0.36, height 0.06 -> top = floorY + 0.39
    const chairSeatY = floorY + 0.39;
    // sideHall desk top: center floorY + 0.64, height 0.06 -> top = floorY + 0.67, depth = 0.68
    const deskTopY = floorY + 0.67;
    const deskFrontEdgeZ = slot.desk.z + 0.34;
    return {
      floorY,
      bedTopY,
      chairSeatY,
      deskTopY,
      deskFrontEdgeZ,
      chairPos: { x: slot.chair.x, y: floorY, z: slot.chair.z },
      bedPos: { x: slot.bed.x, y: floorY, z: slot.bed.z },
      nextToDeskPos: { x: slot.chair.x + 0.52, y: floorY, z: slot.chair.z + 0.24 },
    };
  }

  // Main room (8 main rooms)
  const floorY = slot.elevation + 0.12;
  // makeDogBed(..., 1.12): cushion top = (0.07 + 0.045) * 1.12 = 0.1288
  const bedTopY = floorY + 0.1288;
  const chairSeatY = floorY + 0.485;
  const deskTopY = floorY + 0.785;
  const deskFrontEdgeZ = slot.desk.z + 0.4;
  return {
    floorY,
    bedTopY,
    chairSeatY,
    deskTopY,
    deskFrontEdgeZ,
    chairPos: { x: slot.chair.x, y: floorY, z: slot.chair.z },
    bedPos: { x: slot.bed.x, y: floorY, z: slot.bed.z },
    nextToDeskPos: { x: slot.chair.x - 0.88, y: floorY, z: slot.chair.z + 0.16 },
  };
}
