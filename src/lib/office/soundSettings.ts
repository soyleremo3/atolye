/**
 * Pure Dog Sound Settings schema, defaults, strict validator, and quiet-hours helper.
 * Zero Electron / DOM / Three.js imports so it is shared by electron/main.ts IPC validation,
 * renderer DogAudioEngine, and Node unit tests.
 */

export type DogSoundEventToggles = {
  start: boolean;
  wake: boolean;
  done: boolean;
  problem: boolean;
  interact: boolean;
};

export type DogSoundSettings = {
  enabled: boolean;
  /** Master volume in [0, 1]. Default 0.30 (30%). */
  volume: number;
  events: DogSoundEventToggles;
  quietEnabled: boolean;
  /** 24h HH:MM string (default "23:00"). */
  quietStart: string;
  /** 24h HH:MM string (default "08:00"). */
  quietEnd: string;
};

export const TIME_HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const DEFAULT_DOG_SOUND_SETTINGS: DogSoundSettings = {
  enabled: true,
  volume: 0.3,
  events: {
    start: true,
    wake: true,
    done: true,
    problem: true,
    interact: true,
  },
  quietEnabled: true,
  quietStart: "23:00",
  quietEnd: "08:00",
};

/**
 * Strictly validates and merges an untrusted patch into `base`, dropping all unknown keys,
 * rejecting wrong types / invalid time strings, and clamping volume to [0, 1].
 */
export function sanitizeDogSoundSettings(
  raw: unknown,
  base: DogSoundSettings = DEFAULT_DOG_SOUND_SETTINGS,
): DogSoundSettings {
  const next: DogSoundSettings = {
    enabled: base.enabled,
    volume: base.volume,
    events: { ...base.events },
    quietEnabled: base.quietEnabled,
    quietStart: base.quietStart,
    quietEnd: base.quietEnd,
  };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return next;

  const p = raw as Record<string, unknown>;
  if (typeof p.enabled === "boolean") next.enabled = p.enabled;
  if (typeof p.volume === "number" && Number.isFinite(p.volume)) {
    next.volume = Math.max(0, Math.min(1, p.volume));
  }
  if (typeof p.quietEnabled === "boolean") next.quietEnabled = p.quietEnabled;
  if (typeof p.quietStart === "string" && TIME_HHMM_RE.test(p.quietStart)) {
    next.quietStart = p.quietStart;
  }
  if (typeof p.quietEnd === "string" && TIME_HHMM_RE.test(p.quietEnd)) {
    next.quietEnd = p.quietEnd;
  }

  if (p.events && typeof p.events === "object" && !Array.isArray(p.events)) {
    const ev = p.events as Record<string, unknown>;
    if (typeof ev.start === "boolean") next.events.start = ev.start;
    if (typeof ev.wake === "boolean") next.events.wake = ev.wake;
    if (typeof ev.done === "boolean") next.events.done = ev.done;
    if (typeof ev.problem === "boolean") next.events.problem = ev.problem;
    if (typeof ev.interact === "boolean") next.events.interact = ev.interact;
  }

  return next;
}

/** Parses a validated "HH:MM" string into minutes since midnight [0..1439], or null if invalid. */
export function parseHHMM(str: string): number | null {
  if (typeof str !== "string" || !TIME_HHMM_RE.test(str)) return null;
  const h = Number(str.slice(0, 2));
  const m = Number(str.slice(3, 5));
  return h * 60 + m;
}

/**
 * Checks whether `minuteOfDay` [0..1439] falls inside `[startMin, endMin)`,
 * handling both daytime ranges (e.g. 13:00-15:00) and midnight-crossing ranges (e.g. 23:00-08:00).
 */
export function isMinuteInQuietRange(minuteOfDay: number, startMin: number, endMin: number): boolean {
  const m = ((Math.floor(minuteOfDay) % 1440) + 1440) % 1440;
  if (startMin === endMin) return false;
  if (startMin < endMin) {
    return m >= startMin && m < endMin;
  }
  // Crosses midnight (e.g., 23:00 -> 08:00): quiet if >= 23:00 OR < 08:00
  return m >= startMin || m < endMin;
}

/** Evaluates quiet hours at `nowMs` in the given IANA timeZone (defaults to Europe/Istanbul). */
export function isInQuietHours(
  nowMs: number,
  quietStart: string,
  quietEnd: string,
  timeZone = "Europe/Istanbul",
): boolean {
  const s = parseHHMM(quietStart);
  const e = parseHHMM(quietEnd);
  if (s === null || e === null) return false;
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(new Date(nowMs));
    const hh = Number(parts.find((x) => x.type === "hour")?.value ?? 0) % 24;
    const mm = Number(parts.find((x) => x.type === "minute")?.value ?? 0);
    return isMinuteInQuietRange(hh * 60 + mm, s, e);
  } catch {
    const d = new Date(nowMs);
    return isMinuteInQuietRange(d.getHours() * 60 + d.getMinutes(), s, e);
  }
}
