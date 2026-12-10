/**
 * Pure architectural layout data for Atolye Agent Office v4.
 * Zero Three.js or DOM imports so it can be unit-tested directly in Node.
 *
 * Layout (top-down, -Z = back/upper-right, +Z = front/lower-left, -X = left, +X = right):
 *
 *                [   shoot   ] [   coach   ] [  quality  ]      (Row 0: Engineering)
 *  [ auditor ]   [        MANAGER ATRIUM (open)          ]  [ social ]  (Row 1)
 *  [  tech   ]   [    sponsor    ]  [    store    ]  [stairs]   (Row 2: Growth & Intel)
 *  ────────────────────────────────────────────────────────────────────
 *  [   SIDE TEAM HALL: 13 desks (2 rows) + lounge cushions   ]  (Lower terrace, y = -0.36)
 */
import { deptOf, tierOf, type DeptId, type TierId } from "../departments";
import type { OfficeAgent, OfficeFilter } from "./types";

export type Vec3 = { x: number; y: number; z: number };
export type Rect = { x: number; z: number; w: number; d: number };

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
  /** Resting bed / lounge cushion position (where idle dog sleeps). */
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
  /** Cushion index inside Side Hall lounge when kind === "side-desk". */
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
  /** Total diorama footprint including border padding. */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number; w: number; d: number };
  /** Static lounge cushion positions in Side Hall. */
  cushions: Vec3[];
  /** Camera presets for filters and departments. */
  presets: Record<OfficeFilter, CameraTarget>;
  deptPresets: Record<DeptId, CameraTarget>;
};

export const MAIN_ELEVATION = 0;
export const SIDE_ELEVATION = -0.36;
export const WALL_HEIGHT = 1.65;
export const WALL_THICKNESS = 0.16;

const DECK_W = 19.6;
const HALF_W = DECK_W / 2; // 9.8
const GAP = 0.44;

/** Main deck occupies z in [-10.5, +4.2], side deck occupies z in [+4.85, +10.85]. */
export const MAIN_DECK: Rect & { elevation: number } = {
  x: -HALF_W,
  z: -10.5,
  w: DECK_W,
  d: 14.7,
  elevation: MAIN_ELEVATION,
};

export const SIDE_DECK: Rect & { elevation: number } = {
  x: -HALF_W,
  z: 4.85,
  w: DECK_W,
  d: 6.0,
  elevation: SIDE_ELEVATION,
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

const ROW0_Z = -10.3;
const ROW0_D = 4.4;
const ROW0_W = 4.9;
const ROW0_X0 = -(ROW0_W * 3 + GAP * 2) / 2; // -7.79

const ROW1_Z = -5.46;
const ROW1_D = 4.6;

const ROW2_Z = -0.42;
const ROW2_D = 4.4;

export const MAIN_ROOM_SPECS: readonly MainRoomSpec[] = [
  // Row 0 — Engineering (back row, centered)
  {
    id: "shoot",
    kind: "main-room",
    department: "muhendislik",
    rect: { x: ROW0_X0, z: ROW0_Z, w: ROW0_W, d: ROW0_D },
    deskLocal: [2.75, 1.35],
    chairLocal: [2.75, 2.08],
    bedLocal: [1.15, 3.25],
    waypointLocal: [2.15, 2.8],
  },
  {
    id: "coach",
    kind: "main-room",
    department: "muhendislik",
    rect: { x: ROW0_X0 + ROW0_W + GAP, z: ROW0_Z, w: ROW0_W, d: ROW0_D },
    deskLocal: [2.75, 1.35],
    chairLocal: [2.75, 2.08],
    bedLocal: [1.15, 3.25],
    waypointLocal: [2.15, 2.8],
  },
  {
    id: "quality",
    kind: "main-room",
    department: "muhendislik",
    rect: { x: ROW0_X0 + (ROW0_W + GAP) * 2, z: ROW0_Z, w: ROW0_W, d: ROW0_D },
    deskLocal: [2.75, 1.35],
    chairLocal: [2.75, 2.08],
    bedLocal: [1.15, 3.25],
    waypointLocal: [2.15, 2.8],
  },
  // Row 1 — Auditor | Manager Atrium (wall-less) | Social
  {
    id: "auditor",
    kind: "main-room",
    department: "yonetim",
    rect: { x: -HALF_W, z: ROW1_Z, w: 4.6, d: ROW1_D },
    deskLocal: [2.65, 1.4],
    chairLocal: [2.65, 2.12],
    bedLocal: [1.1, 3.35],
    waypointLocal: [2.05, 2.85],
  },
  {
    id: "manager",
    kind: "atrium",
    department: "yonetim",
    rect: { x: -4.76, z: ROW1_Z, w: 9.52, d: ROW1_D },
    deskLocal: [4.76, 1.95],
    chairLocal: [4.76, 2.75],
    bedLocal: [2.15, 3.45],
    waypointLocal: [3.55, 3.1],
  },
  {
    id: "social",
    kind: "main-room",
    department: "buyume",
    rect: { x: 5.2, z: ROW1_Z, w: 4.6, d: ROW1_D },
    deskLocal: [2.65, 1.4],
    chairLocal: [2.65, 2.12],
    bedLocal: [1.1, 3.35],
    waypointLocal: [2.05, 2.85],
  },
  // Row 2 — Tech | Sponsor | Store (+ right staircase terrace)
  {
    id: "tech",
    kind: "main-room",
    department: "istihbarat",
    rect: { x: -HALF_W, z: ROW2_Z, w: 4.6, d: ROW2_D },
    deskLocal: [2.65, 1.35],
    chairLocal: [2.65, 2.08],
    bedLocal: [1.1, 3.25],
    waypointLocal: [2.05, 2.78],
  },
  {
    id: "sponsor",
    kind: "main-room",
    department: "buyume",
    rect: { x: -4.76, z: ROW2_Z, w: 5.68, d: ROW2_D },
    deskLocal: [3.15, 1.35],
    chairLocal: [3.15, 2.08],
    bedLocal: [1.25, 3.25],
    waypointLocal: [2.35, 2.78],
  },
  {
    id: "store",
    kind: "main-room",
    department: "buyume",
    rect: { x: 1.36, z: ROW2_Z, w: 5.68, d: ROW2_D },
    deskLocal: [3.15, 1.35],
    chairLocal: [3.15, 2.08],
    bedLocal: [1.25, 3.25],
    waypointLocal: [2.35, 2.78],
  },
];

const MAIN_SPEC_BY_ID = new Map<string, MainRoomSpec>(MAIN_ROOM_SPECS.map((s) => [s.id, s]));

/** Non-agent roles rendered as physical furniture in the Manager Atrium corners. */
const FURNITURE_SPECS: Record<string, { furnitureKind: FurnitureKind; rect: Rect }> = {
  bridge: {
    furnitureKind: "server-rack",
    rect: { x: -4.45, z: ROW1_Z + 0.35, w: 1.05, d: 0.95 },
  },
  info: {
    furnitureKind: "bookshelf",
    rect: { x: 3.35, z: ROW1_Z + 0.35, w: 1.15, d: 0.95 },
  },
};

/** Preferred deterministic ordering for the 13 side-hall desks (Row A: Eng+Yonetim, Row B: Growth+Intel). */
const SIDE_DESK_ORDER = [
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
  "feedback",
  "news",
];

const SIDE_DESK_W = 1.65;
const SIDE_DESK_D = 1.95;
const SIDE_DESK_STEP_X = 2.05;
const SIDE_ROW_A_Z = 5.45;
const SIDE_ROW_B_Z = 8.15;
const SIDE_X0 = -9.15;

/** Pre-allocated 13 lounge cushion positions in the right corner of the Side Hall. */
export const LOUNGE_CUSHIONS: readonly Vec3[] = [
  // 3 cols x 4 rows in lounge corner (x: 6.1..8.8, z: 5.95..9.7)
  { x: 6.1, y: SIDE_ELEVATION + 0.08, z: 5.95 },
  { x: 7.45, y: SIDE_ELEVATION + 0.08, z: 5.95 },
  { x: 8.8, y: SIDE_ELEVATION + 0.08, z: 5.95 },
  { x: 6.1, y: SIDE_ELEVATION + 0.08, z: 7.2 },
  { x: 7.45, y: SIDE_ELEVATION + 0.08, z: 7.2 },
  { x: 8.8, y: SIDE_ELEVATION + 0.08, z: 7.2 },
  { x: 6.1, y: SIDE_ELEVATION + 0.08, z: 8.45 },
  { x: 7.45, y: SIDE_ELEVATION + 0.08, z: 8.45 },
  { x: 8.8, y: SIDE_ELEVATION + 0.08, z: 8.45 },
  { x: 6.1, y: SIDE_ELEVATION + 0.08, z: 9.7 },
  { x: 7.45, y: SIDE_ELEVATION + 0.08, z: 9.7 },
  { x: 8.8, y: SIDE_ELEVATION + 0.08, z: 9.7 },
  // 13th cushion along lounge rug border (used if 13 active side agents exist)
  { x: 4.85, y: SIDE_ELEVATION + 0.08, z: 9.7 },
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
    // 14th slot sits neatly at Row B, column 6 (x = +3.15)
    return { x: SIDE_X0 + 6 * SIDE_DESK_STEP_X, z: SIDE_ROW_B_Z, w: SIDE_DESK_W, d: SIDE_DESK_D };
  }
  // Overflow row in front of side hall (never clashes)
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
    x: 5.9 + (extra % 3) * 1.35,
    y: SIDE_ELEVATION + 0.08,
    z: 10.65 + Math.floor(extra / 3) * 1.15,
  };
}

export type LayoutRoleInput = Pick<OfficeAgent, "id" | "team" | "department" | "tier" | "agent">;

/**
 * Computes deterministic, collision-free slots for all provided roles.
 * Main roles (9) map to their dedicated main rooms / atrium.
 * Non-agent roles (`bridge`, `info`) map to Atrium furniture slots.
 * Side roles and any unknown IDs map to the Side Team Hall.
 */
export function computeLayout(roles: readonly LayoutRoleInput[]): OfficeLayout {
  const slots: AgentSlot[] = [];
  const byId = new Map<string, AgentSlot>();
  const usedMainIds = new Set<string>();
  const sideDeskRoles: { role: LayoutRoleInput; department: DeptId }[] = [];

  for (const r of roles) {
    if (byId.has(r.id)) continue; // guard against duplicate ids in input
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
        center: { x: cx, y: MAIN_ELEVATION + 0.7, z: cz },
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
        center: { x: rect.x + rect.w / 2, y: y + 0.6, z: rect.z + rect.d / 2 },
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

  // Deterministic ordering inside Side Hall: known roles first in grouped order, then unknowns alphabetically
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

    // Corridor waypoint at z = 7.62 (between Row A & Row B) so dogs walk cleanly around desks
    const aisleZ = idx < 7 ? 7.62 : 10.3;
    const wp1: Vec3 = { x: Math.min(bed.x, 5.2), y: y + 0.1, z: aisleZ };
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

  // Compute total bounds (handles overflow side rows gracefully)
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

  // Camera presets for filters
  const presets: Record<OfficeFilter, CameraTarget> = {
    all: { center: { x: 0, y: 0, z: (minZ + maxZ) / 2 }, zoom: 1.05 },
    main: { center: { x: 0, y: 0.25, z: -3.1 }, zoom: 1.24 },
    side: { center: { x: -0.35, y: SIDE_ELEVATION + 0.2, z: 7.8 }, zoom: 1.38 },
  };

  // Department camera presets (computed from main rooms of each department, falling back to all roles)
  const deptPresets = {} as Record<DeptId, CameraTarget>;
  const depts: DeptId[] = ["yonetim", "muhendislik", "buyume", "istihbarat"];
  for (const d of depts) {
    const mainMatches = slots.filter((s) => s.department === d && s.tier === "main");
    const matches = mainMatches.length ? mainMatches : slots.filter((s) => s.department === d);
    if (!matches.length) {
      deptPresets[d] = { ...presets.all };
      continue;
    }
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const m of matches) {
      x0 = Math.min(x0, m.rect.x);
      x1 = Math.max(x1, m.rect.x + m.rect.w);
      z0 = Math.min(z0, m.rect.z);
      z1 = Math.max(z1, m.rect.z + m.rect.d);
    }
    const span = Math.max(x1 - x0, z1 - z0);
    deptPresets[d] = {
      center: { x: (x0 + x1) / 2, y: 0.4, z: (z0 + z1) / 2 },
      zoom: span <= 6 ? 2.35 : span <= 12 ? 1.8 : 1.55,
    };
  }

  return {
    slots,
    byId,
    mainDeck: MAIN_DECK,
    sideDeck,
    bounds,
    cushions,
    presets,
    deptPresets,
  };
}
