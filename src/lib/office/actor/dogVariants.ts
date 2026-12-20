/**
 * Pure deterministic dog variant & identity definitions for Office v4 Dog v2
 * (docs/ofis-v4-kopek.md Section 1).
 *
 * Zero Three.js or DOM imports so deterministic selection can be unit-tested directly in Node.
 * - Each of the 10 main agents has one fixed, memorable, hand-crafted dog identity.
 * - Side team agents deterministically map to 4 shared variants with department-colored collars.
 */
import { deptOf, tierOf, type DeptId, type TierId } from "../../departments";

export type EarStyle = "pointy" | "semi" | "floppy";
export type TailStyle = "curled" | "straight";
export type CoatPattern = "solid" | "mask" | "spots" | "saddle";
export type ProviderKind = "claude" | "google" | "none";

export type DogVariantSpec = {
  /** Stable identifier for this coat/morphology preset. */
  variantId: string;
  /** Turkish short display name for studio preview. */
  label: string;
  earStyle: EarStyle;
  tailStyle: TailStyle;
  pattern: CoatPattern;
  /** Primary fur coat hex color. */
  coatHex: number;
  /** Secondary fur color (dorsal saddle, mask darks, or organic patches). */
  secondaryHex: number;
  /** Soft light belly, chest ruff, muzzle, and sock hex color. */
  bellyHex: number;
  /** Nose & paw pad dark leather hex color. */
  noseHex: number;
  /** Warm iris hex color for bright stylized eyes. */
  irisHex: number;
  /** Collar band hex color (provider for main, department for side). */
  collarHex: number;
  /** Hanging metallic tag hex color (Claude orange, Google blue, gold fallback). */
  tagHex: number;
  /** Subtle morph proportions (snout length 0..1, fluffiness 0..1, head scale ~1.0). */
  snoutScale: number;
  fluff: number;
  /** World character scale (main = 1.0, manager = 1.08, side = 0.82). */
  scale: number;
};

export const PROVIDER_TAG_HEX: Record<ProviderKind, number> = {
  claude: 0xe8603c, // Claude orange
  google: 0x4f7be0, // Google blue
  none: 0xd9b86c,
};

export const DEPT_COLLAR_HEX: Record<DeptId, number> = {
  yonetim: 0xd46a4c,
  muhendislik: 0x4a7cc7,
  buyume: 0xd49530,
  istihbarat: 0x8366b8,
};

type BaseDogPreset = Omit<DogVariantSpec, "collarHex" | "tagHex" | "scale">;

/** 10 fixed, distinct dog identities — one per main agent. */
export const MAIN_DOG_PRESETS: Readonly<Record<string, BaseDogPreset>> = {
  manager: {
    variantId: "main-manager",
    label: "Yönetici · Altın",
    earStyle: "semi",
    tailStyle: "straight",
    pattern: "solid",
    coatHex: 0xdfa255,
    secondaryHex: 0xc27b35,
    bellyHex: 0xfdf1dc,
    noseHex: 0x2c221e,
    irisHex: 0x6b3e1e,
    snoutScale: 1.02,
    fluff: 0.72,
  },
  auditor: {
    variantId: "main-auditor",
    label: "Denetçi · Gümüş Maske",
    earStyle: "pointy",
    tailStyle: "curled",
    pattern: "mask",
    coatHex: 0x8e9bb0,
    secondaryHex: 0x5c687d,
    bellyHex: 0xf4f6fa,
    noseHex: 0x252830,
    irisHex: 0x3b6696,
    snoutScale: 1.0,
    fluff: 0.85,
  },
  shoot: {
    variantId: "main-shoot",
    label: "Shoot · Kızıl Tilki",
    earStyle: "pointy",
    tailStyle: "curled",
    pattern: "mask",
    coatHex: 0xd4713f,
    secondaryHex: 0xab4e25,
    bellyHex: 0xfcf1e1,
    noseHex: 0x261f1d,
    irisHex: 0x59341a,
    snoutScale: 0.96,
    fluff: 0.78,
  },
  coach: {
    variantId: "main-coach",
    label: "Coach · Karamel Sırt",
    earStyle: "semi",
    tailStyle: "straight",
    pattern: "saddle",
    coatHex: 0xd6934c,
    secondaryHex: 0x674939,
    bellyHex: 0xf9ebd4,
    noseHex: 0x29201c,
    irisHex: 0x633b1d,
    snoutScale: 1.04,
    fluff: 0.55,
  },
  quality: {
    variantId: "main-quality",
    label: "Kalite · Benekli",
    earStyle: "floppy",
    tailStyle: "straight",
    pattern: "spots",
    coatHex: 0xf3eadc,
    secondaryHex: 0x7b5842,
    bellyHex: 0xfcf8f0,
    noseHex: 0x33241d,
    irisHex: 0x5c361c,
    snoutScale: 0.95,
    fluff: 0.62,
  },
  video: {
    variantId: "main-video",
    label: "Video · Siyah Beyaz",
    earStyle: "semi",
    tailStyle: "curled",
    pattern: "saddle",
    coatHex: 0xf6f1ea,
    secondaryHex: 0x3a363d,
    bellyHex: 0xffffff,
    noseHex: 0x1f1c20,
    irisHex: 0x4f7f9c,
    snoutScale: 0.98,
    fluff: 0.82,
  },
  social: {
    variantId: "main-social",
    label: "Sosyal · Şeftali Krem",
    earStyle: "semi",
    tailStyle: "curled",
    pattern: "solid",
    coatHex: 0xe8b27c,
    secondaryHex: 0xd18e54,
    bellyHex: 0xfff6e8,
    noseHex: 0x362722,
    irisHex: 0x693f22,
    snoutScale: 0.88,
    fluff: 0.95,
  },
  sponsor: {
    variantId: "main-sponsor",
    label: "Sponsorluk · Bisküvi",
    earStyle: "floppy",
    tailStyle: "straight",
    pattern: "saddle",
    coatHex: 0xdeb985,
    secondaryHex: 0x5a4438,
    bellyHex: 0xfaf0df,
    noseHex: 0x2c221d,
    irisHex: 0x58341b,
    snoutScale: 0.98,
    fluff: 0.52,
  },
  store: {
    variantId: "main-store",
    label: "Mağaza · Tarçın",
    earStyle: "pointy",
    tailStyle: "curled",
    pattern: "mask",
    coatHex: 0xc97e48,
    secondaryHex: 0x9c5a2c,
    bellyHex: 0xfbf0e0,
    noseHex: 0x2a211d,
    irisHex: 0x62391d,
    snoutScale: 0.92,
    fluff: 0.7,
  },
  tech: {
    variantId: "main-tech",
    label: "Teknoloji · Mavi Gri",
    earStyle: "semi",
    tailStyle: "straight",
    pattern: "mask",
    coatHex: 0x798ca8,
    secondaryHex: 0x4b5c78,
    bellyHex: 0xf2f5fb,
    noseHex: 0x252a33,
    irisHex: 0x3b5d85,
    snoutScale: 0.98,
    fluff: 0.72,
  },
};

/** 4 shared harmonious side-team variants (collar color comes from department). */
export const SIDE_DOG_PRESETS: readonly BaseDogPreset[] = [
  {
    variantId: "side-cream",
    label: "Yan 1 · Krem Yavru",
    earStyle: "floppy",
    tailStyle: "straight",
    pattern: "solid",
    coatHex: 0xe6cda6,
    secondaryHex: 0xc9a87a,
    bellyHex: 0xfcf5e8,
    noseHex: 0x352923,
    irisHex: 0x633c20,
    snoutScale: 0.92,
    fluff: 0.65,
  },
  {
    variantId: "side-cocoa-spots",
    label: "Yan 2 · Kakao Benekli",
    earStyle: "semi",
    tailStyle: "straight",
    pattern: "spots",
    coatHex: 0xf0e4d2,
    secondaryHex: 0x8f664b,
    bellyHex: 0xfbf5eb,
    noseHex: 0x31231c,
    irisHex: 0x5c371e,
    snoutScale: 0.94,
    fluff: 0.55,
  },
  {
    variantId: "side-honey-mask",
    label: "Yan 3 · Bal Maske",
    earStyle: "pointy",
    tailStyle: "curled",
    pattern: "mask",
    coatHex: 0xd99b59,
    secondaryHex: 0xb07234,
    bellyHex: 0xfbf0de,
    noseHex: 0x2c221d,
    irisHex: 0x633b1d,
    snoutScale: 0.94,
    fluff: 0.72,
  },
  {
    variantId: "side-slate-saddle",
    label: "Yan 4 · Taş Sırt",
    earStyle: "floppy",
    tailStyle: "straight",
    pattern: "saddle",
    coatHex: 0xc2b5a3,
    secondaryHex: 0x69646b,
    bellyHex: 0xf5efe6,
    noseHex: 0x2b282c,
    irisHex: 0x4c4034,
    snoutScale: 0.96,
    fluff: 0.6,
  },
];

/** Stable FNV-1a 32-bit string hash for deterministic side-variant mapping. */
function stableHash(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

export type DogVariantRoleInput = {
  id: string;
  tier?: TierId;
  department?: DeptId;
  team?: string;
  provider?: ProviderKind;
};

/**
 * Deterministically resolves the exact dog variant for any role ID.
 * Same ID always returns the exact same dog across launches.
 */
export function selectDogVariant(role: DogVariantRoleInput): DogVariantSpec {
  const id = String(role.id || "unknown").trim().toLowerCase();
  const tier = tierOf({ id, tier: role.tier });
  const dept = deptOf({ department: role.department, team: role.team ?? "" });
  const prov: ProviderKind = role.provider === "claude" || role.provider === "google" ? role.provider : "none";
  const tagHex = PROVIDER_TAG_HEX[prov];

  if (tier === "main" && MAIN_DOG_PRESETS[id]) {
    const base = MAIN_DOG_PRESETS[id];
    return {
      ...base,
      collarHex: prov === "none" ? DEPT_COLLAR_HEX[dept] : tagHex,
      tagHex,
      scale: id === "manager" ? 1.08 : 1.0,
    };
  }

  const idx = stableHash(id) % SIDE_DOG_PRESETS.length;
  const base = SIDE_DOG_PRESETS[idx];
  return {
    ...base,
    collarHex: DEPT_COLLAR_HEX[dept],
    tagHex,
    scale: 0.82,
  };
}

/** Ordered catalog of all 14 studio showcase variants (10 main + 4 side). */
export function listStudioDogVariants(): { id: string; spec: DogVariantSpec; group: "main" | "side" }[] {
  const mainOrder: { id: string; provider: ProviderKind; department: DeptId }[] = [
    { id: "manager", provider: "claude", department: "yonetim" },
    { id: "auditor", provider: "claude", department: "yonetim" },
    { id: "shoot", provider: "google", department: "muhendislik" },
    { id: "coach", provider: "claude", department: "muhendislik" },
    { id: "quality", provider: "claude", department: "muhendislik" },
    { id: "video", provider: "claude", department: "buyume" },
    { id: "social", provider: "claude", department: "buyume" },
    { id: "sponsor", provider: "google", department: "buyume" },
    { id: "store", provider: "google", department: "buyume" },
    { id: "tech", provider: "google", department: "istihbarat" },
  ];
  const mainList = mainOrder.map((m) => ({
    id: m.id,
    group: "main" as const,
    spec: selectDogVariant({ id: m.id, tier: "main", department: m.department, provider: m.provider }),
  }));

  const sideDepts: DeptId[] = ["muhendislik", "buyume", "yonetim", "istihbarat"];
  const sideProvs: ProviderKind[] = ["claude", "google", "claude", "google"];
  const sideList = SIDE_DOG_PRESETS.map((preset, i) => ({
    id: preset.variantId,
    group: "side" as const,
    spec: {
      ...preset,
      collarHex: DEPT_COLLAR_HEX[sideDepts[i]],
      tagHex: PROVIDER_TAG_HEX[sideProvs[i]],
      scale: 0.86,
    },
  }));

  return [...mainList, ...sideList];
}
