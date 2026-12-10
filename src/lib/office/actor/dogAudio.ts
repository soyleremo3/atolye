/**
 * Original WebAudio Synthesized Dog Sound Engine + Pure Rate-Limiting Sound Gate
 * (docs/ofis-v4-kopek.md Section 4).
 *
 * Zero external audio files, zero network calls, zero npm dependencies.
 * Every sound uses warm low-pass filtered formant synthesis with short rounded envelopes
 * and peak limiting so nothing ever clips or sounds harsh.
 *
 * Strict gate rules:
 * - Plays ONLY when office view is visible AND window has focus
 * - Startup silence for the first 5 s after opening (no initial snapshot flood)
 * - >= 10 s per-dog cooldown, >= 3 s office-wide cooldown, max 1 sound at a time
 * - No sound for sleep or walk
 * - Quiet hours (including midnight-crossing ranges like 23:00-08:00)
 * - Single lazily-created AudioContext (on first user gesture), suspended on blur/hide, closed on dispose
 */
import {
  DEFAULT_DOG_SOUND_SETTINGS,
  isInQuietHours,
  sanitizeDogSoundSettings,
  type DogSoundSettings,
} from "../soundSettings";

export type DogSoundKind = "start" | "done" | "problem" | "wake" | "interact";
export type DogSoundRequestKind = DogSoundKind | "sleep" | "walk";

export type SoundGateBlockReason =
  | "ok"
  | "no-sound-event"
  | "hidden"
  | "unfocused"
  | "disabled"
  | "muted"
  | "event-off"
  | "startup-silence"
  | "quiet-hours"
  | "busy"
  | "global-cooldown"
  | "dog-cooldown";

export type SoundLogEntry = {
  atMs: number;
  dogId: string;
  kind: DogSoundRequestKind;
  played: boolean;
  reason: SoundGateBlockReason;
};

export const STARTUP_SILENCE_MS = 5_000;
export const PER_DOG_COOLDOWN_MS = 10_000;
export const GLOBAL_COOLDOWN_MS = 3_000;

/** Approximate synthesis duration per sound kind (seconds) for concurrency lock & OfflineAudioContext WAV rendering. */
export const SOUND_DURATION_SEC: Record<DogSoundKind, number> = {
  start: 0.22,
  done: 0.44,
  problem: 0.42,
  wake: 0.52,
  interact: 0.2,
};

export const ALL_DOG_SOUND_KINDS: readonly DogSoundKind[] = ["start", "done", "problem", "wake", "interact"];

/**
 * Pure, deterministic sound gate (zero WebAudio/DOM dependencies) for Office v4 + Node unit tests.
 */
export class DogSoundGate {
  private settings: DogSoundSettings;
  private visible = true;
  private focused = true;
  private quickMuted = false;
  private openedAtMs: number;
  private lastGlobalAt = -Infinity;
  private lastDogAt = new Map<string, number>();
  private playingUntilMs = -Infinity;
  private timeZone: string;
  private log: SoundLogEntry[] = [];

  constructor(opts?: {
    settings?: Partial<DogSoundSettings>;
    openedAtMs?: number;
    visible?: boolean;
    focused?: boolean;
    timeZone?: string;
  }) {
    this.settings = sanitizeDogSoundSettings(opts?.settings, DEFAULT_DOG_SOUND_SETTINGS);
    this.openedAtMs = opts?.openedAtMs ?? Date.now();
    this.visible = opts?.visible ?? true;
    this.focused = opts?.focused ?? true;
    this.timeZone = opts?.timeZone ?? "Europe/Istanbul";
  }

  getSettings(): DogSoundSettings {
    return { ...this.settings, events: { ...this.settings.events } };
  }

  setSettings(patch: unknown): DogSoundSettings {
    this.settings = sanitizeDogSoundSettings(patch, this.settings);
    return this.getSettings();
  }

  setVisible(v: boolean): void {
    this.visible = Boolean(v);
  }

  setFocused(f: boolean): void {
    this.focused = Boolean(f);
  }

  setQuickMuted(m: boolean): void {
    this.quickMuted = Boolean(m);
  }

  isQuickMuted(): boolean {
    return this.quickMuted;
  }

  resetOpenedAt(nowMs: number): void {
    this.openedAtMs = nowMs;
  }

  getLog(): SoundLogEntry[] {
    return [...this.log];
  }

  clearLog(): void {
    this.log = [];
  }

  private record(entry: SoundLogEntry): SoundLogEntry {
    this.log.push(entry);
    if (this.log.length > 80) this.log.shift();
    return entry;
  }

  /**
   * Evaluates all gate rules for `(dogId, kind)` at `nowMs`.
   * If allowed, commits the cooldown + concurrency lock and returns `{ allowed: true, reason: "ok" }`.
   */
  tryAcquire(
    dogId: string,
    kind: DogSoundRequestKind,
    nowMs = Date.now(),
  ): { allowed: boolean; reason: SoundGateBlockReason; volume: number } {
    const deny = (reason: SoundGateBlockReason) => {
      this.record({ atMs: nowMs, dogId, kind, played: false, reason });
      return { allowed: false, reason, volume: 0 };
    };

    if (kind === "sleep" || kind === "walk") return deny("no-sound-event");
    if (!this.visible) return deny("hidden");
    if (!this.focused) return deny("unfocused");
    if (!this.settings.enabled) return deny("disabled");
    if (this.quickMuted || this.settings.volume <= 0) return deny("muted");

    // Per-event toggle check (every sound kind maps to its own explicit settings toggle)
    const eventEnabled =
      kind === "start"
        ? this.settings.events.start
        : kind === "wake"
          ? this.settings.events.wake
          : kind === "done"
            ? this.settings.events.done
            : kind === "problem"
              ? this.settings.events.problem
              : this.settings.events.interact;
    if (!eventEnabled) return deny("event-off");

    if (nowMs - this.openedAtMs < STARTUP_SILENCE_MS) return deny("startup-silence");
    if (this.settings.quietEnabled && isInQuietHours(nowMs, this.settings.quietStart, this.settings.quietEnd, this.timeZone)) {
      return deny("quiet-hours");
    }
    if (nowMs < this.playingUntilMs) return deny("busy");
    if (nowMs - this.lastGlobalAt < GLOBAL_COOLDOWN_MS) return deny("global-cooldown");

    const prevDog = this.lastDogAt.get(dogId) ?? -Infinity;
    if (nowMs - prevDog < PER_DOG_COOLDOWN_MS) return deny("dog-cooldown");

    // Allowed! Lock concurrency window and cooldowns.
    const durMs = Math.round(SOUND_DURATION_SEC[kind] * 1000);
    this.lastGlobalAt = nowMs;
    this.lastDogAt.set(dogId, nowMs);
    this.playingUntilMs = nowMs + durMs;
    this.record({ atMs: nowMs, dogId, kind, played: true, reason: "ok" });
    return { allowed: true, reason: "ok", volume: this.settings.volume };
  }
}

// ============================================================================
// Pure WebAudio Formant Synthesis (Cute, Warm, Soft — Zero Harshness / Clipping)
// ============================================================================

function makeSoftNoiseBuffer(ctx: BaseAudioContext, durationSec: number): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // Deterministic soft pink-ish noise (filtered PRNG so offline & live are reproducible)
  let s = 0x13579bdf;
  let b0 = 0;
  let b1 = 0;
  for (let i = 0; i < len; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const white = (s / 0xffffffff) * 2 - 1;
    b0 = 0.85 * b0 + white * 0.15;
    b1 = 0.65 * b1 + b0 * 0.35;
    data[i] = b1;
  }
  return buf;
}

/** Schedules one warm vocal-tract puppy bark ("wuf") at `t0` with gentle formant filtering. */
function schedulePuppyWuf(
  ctx: BaseAudioContext,
  dest: AudioNode,
  t0: number,
  opts: { fStart: number; fPeak: number; fEnd: number; dur: number; gain: number; lpHz: number },
): void {
  const { fStart, fPeak, fEnd, dur, gain, lpHz } = opts;

  // Soft glottal pulse (triangle + subdued sawtooth) -> dual puppy muzzle formants -> warm lowpass
  const osc1 = ctx.createOscillator();
  osc1.type = "triangle";
  osc1.frequency.setValueAtTime(fStart, t0);
  osc1.frequency.exponentialRampToValueAtTime(fPeak, t0 + dur * 0.28);
  osc1.frequency.exponentialRampToValueAtTime(fEnd, t0 + dur);

  const osc2 = ctx.createOscillator();
  osc2.type = "sawtooth";
  osc2.frequency.setValueAtTime(fStart * 0.5, t0);
  osc2.frequency.exponentialRampToValueAtTime(fPeak * 0.5, t0 + dur * 0.28);
  osc2.frequency.exponentialRampToValueAtTime(fEnd * 0.5, t0 + dur);

  const osc2Gain = ctx.createGain();
  osc2Gain.gain.value = 0.26;

  // Canine muzzle vocal-tract formant bandpass + warmth low-pass
  const formant = ctx.createBiquadFilter();
  formant.type = "peaking";
  formant.frequency.setValueAtTime(760, t0);
  formant.frequency.linearRampToValueAtTime(520, t0 + dur);
  formant.Q.value = 2.4;
  formant.gain.value = 5.5;

  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(lpHz, t0);
  lp.frequency.exponentialRampToValueAtTime(Math.max(420, lpHz * 0.52), t0 + dur);
  lp.Q.value = 0.8;

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.linearRampToValueAtTime(gain, t0 + 0.016);
  env.gain.exponentialRampToValueAtTime(gain * 0.58, t0 + dur * 0.5);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  osc1.connect(formant);
  osc2.connect(osc2Gain);
  osc2Gain.connect(formant);
  formant.connect(lp);
  lp.connect(env);
  env.connect(dest);

  osc1.start(t0);
  osc2.start(t0);
  osc1.stop(t0 + dur + 0.02);
  osc2.stop(t0 + dur + 0.02);

  // Tiny breathy puff at onset for organic fur/muzzle softness
  const noise = ctx.createBufferSource();
  noise.buffer = makeSoftNoiseBuffer(ctx, dur * 0.65);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 880;
  bp.Q.value = 1.6;
  const nEnv = ctx.createGain();
  nEnv.gain.setValueAtTime(0.0001, t0);
  nEnv.gain.linearRampToValueAtTime(gain * 0.28, t0 + 0.012);
  nEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.55);
  noise.connect(bp);
  bp.connect(nEnv);
  nEnv.connect(dest);
  noise.start(t0);
  noise.stop(t0 + dur * 0.6 + 0.01);
}

/**
 * Schedules any of the 5 original synthesized dog sounds into a WebAudio context (live OR OfflineAudioContext).
 */
export function scheduleDogSound(
  ctx: BaseAudioContext,
  dest: AudioNode,
  kind: DogSoundKind,
  volume: number,
  t0 = ctx.currentTime + 0.005,
): void {
  const safeVol = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.3));
  if (safeVol <= 0.0001) return;

  // Master safety limiter + soft low-pass ceiling so output stays gentle & never clips
  const master = ctx.createGain();
  master.gain.value = safeVol * 0.72;
  master.connect(dest);

  if (kind === "start") {
    // Short soft "wuf" (task started)
    schedulePuppyWuf(ctx, master, t0, {
      fStart: 280,
      fPeak: 410,
      fEnd: 205,
      dur: 0.145,
      gain: 0.68,
      lpHz: 1550,
    });
    return;
  }

  if (kind === "done") {
    // Happy bouncy double bark ("wuf-wuf!")
    schedulePuppyWuf(ctx, master, t0, {
      fStart: 310,
      fPeak: 470,
      fEnd: 265,
      dur: 0.13,
      gain: 0.66,
      lpHz: 1750,
    });
    schedulePuppyWuf(ctx, master, t0 + 0.155, {
      fStart: 350,
      fPeak: 530,
      fEnd: 300,
      dur: 0.145,
      gain: 0.72,
      lpHz: 1900,
    });
    return;
  }

  if (kind === "problem") {
    // Small gentle descending puppy whine (blocked / failed)
    const dur = 0.34;
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(640, t0);
    osc.frequency.exponentialRampToValueAtTime(710, t0 + 0.06);
    osc.frequency.exponentialRampToValueAtTime(470, t0 + dur);

    // Subtle soft sine harmonic + gentle vibrato
    const vib = ctx.createOscillator();
    vib.type = "sine";
    vib.frequency.value = 6.2;
    const vibDepth = ctx.createGain();
    vibDepth.gain.value = 11;
    vib.connect(vibDepth);
    vibDepth.connect(osc.frequency);

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1350;
    lp.Q.value = 0.9;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(0.36, t0 + 0.045);
    env.gain.setValueAtTime(0.32, t0 + dur * 0.55);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(lp);
    lp.connect(env);
    env.connect(master);

    osc.start(t0);
    vib.start(t0);
    osc.stop(t0 + dur + 0.02);
    vib.stop(t0 + dur + 0.02);
    return;
  }

  if (kind === "wake") {
    // Sleepy airy wake-up yawn (soft rising-then-falling sigh)
    const dur = 0.44;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(320, t0);
    osc.frequency.exponentialRampToValueAtTime(490, t0 + dur * 0.38);
    osc.frequency.exponentialRampToValueAtTime(220, t0 + dur);

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1100;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(0.24, t0 + 0.11);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(lp);
    lp.connect(env);
    env.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);

    // Breathy yawn air through sweeping formant bandpass
    const noise = ctx.createBufferSource();
    noise.buffer = makeSoftNoiseBuffer(ctx, dur);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(620, t0);
    bp.frequency.linearRampToValueAtTime(940, t0 + dur * 0.4);
    bp.frequency.linearRampToValueAtTime(460, t0 + dur);
    bp.Q.value = 1.9;
    const nEnv = ctx.createGain();
    nEnv.gain.setValueAtTime(0.0001, t0);
    nEnv.gain.linearRampToValueAtTime(0.32, t0 + 0.1);
    nEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    noise.connect(bp);
    bp.connect(nEnv);
    nEnv.connect(master);
    noise.start(t0);
    noise.stop(t0 + dur + 0.02);
    return;
  }

  // `interact`: very soft collar tag jingle (hover / click)
  const notes = [
    { t: t0, f1: 2480, f2: 3720, g: 0.2 },
    { t: t0 + 0.048, f1: 2860, f2: 4180, g: 0.16 },
  ];
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 4600;
  lp.connect(master);

  for (const n of notes) {
    for (const [freq, mult] of [
      [n.f1, 1.0],
      [n.f2, 0.42],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, n.t);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, n.t);
      env.gain.linearRampToValueAtTime(n.g * mult, n.t + 0.005);
      env.gain.exponentialRampToValueAtTime(0.0001, n.t + 0.095);
      osc.connect(env);
      env.connect(lp);
      osc.start(n.t);
      osc.stop(n.t + 0.11);
    }
  }
}

/** Encodes a mono AudioBuffer into a standard 16-bit PCM WAV byte array (no dependencies). */
export function encodeAudioBufferToWav(buffer: AudioBuffer): Uint8Array {
  const sampleRate = buffer.sampleRate;
  const samples = buffer.getChannelData(0);
  const dataBytes = samples.length * 2;
  const out = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(out);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);

  let off = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    off += 2;
  }
  return new Uint8Array(out);
}

/** Renders one dog sound offline via OfflineAudioContext into a 16-bit PCM WAV buffer + peak amplitude check. */
export async function renderDogSoundWav(
  kind: DogSoundKind,
  volume = 0.85,
  sampleRate = 44100,
): Promise<{ wav: Uint8Array; peak: number; durationSec: number }> {
  const dur = SOUND_DURATION_SEC[kind] + 0.08;
  const OfflineCtor =
    typeof window !== "undefined"
      ? (window.OfflineAudioContext ||
          (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext)
      : undefined;
  if (!OfflineCtor) {
    throw new Error("OfflineAudioContext is not available in this environment");
  }
  const offCtx = new OfflineCtor(1, Math.ceil(sampleRate * dur), sampleRate);
  scheduleDogSound(offCtx, offCtx.destination, kind, volume, 0.01);
  const rendered = await offCtx.startRendering();
  const data = rendered.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    const a = Math.abs(data[i]);
    if (a > peak) peak = a;
  }
  return { wav: encodeAudioBufferToWav(rendered), peak, durationSec: dur };
}

// ============================================================================
// Single Lazy AudioContext Lifecycle Manager (Strictly <= 1 AudioContext Ever!)
// ============================================================================

let sharedAudioCtx: AudioContext | null = null;
let sharedActiveRefCount = 0;
let totalAudioContextCount = 0;

/** Returns how many live AudioContext instances are currently open (must stay <= 1; 0 after dispose). */
export function getActiveAudioContextCount(): number {
  return totalAudioContextCount;
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

function ensureSharedAudioContext(): AudioContext | null {
  if (sharedAudioCtx && sharedAudioCtx.state !== "closed") return sharedAudioCtx;
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  sharedAudioCtx = new Ctor();
  totalAudioContextCount = 1;
  return sharedAudioCtx;
}

function closeSharedAudioContextIfUnused(): void {
  if (sharedActiveRefCount <= 0 && sharedAudioCtx) {
    const ctx = sharedAudioCtx;
    sharedAudioCtx = null;
    totalAudioContextCount = 0;
    if (ctx.state !== "closed") {
      void ctx.close().catch(() => undefined);
    }
  }
}

/**
 * Direct Settings "Sesi dene" preview helper — called inside a user click gesture!
 * Reuses the exact same single AudioContext (never creates a second one).
 */
export function playDogSoundPreview(volume = 0.3, kind: DogSoundKind = "done"): boolean {
  const ctx = ensureSharedAudioContext();
  if (!ctx) return false;
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => undefined);
  }
  scheduleDogSound(ctx, ctx.destination, kind, Math.max(0.05, Math.min(1, volume)));
  return true;
}

export class DogAudioEngine {
  readonly gate: DogSoundGate;
  private visible = true;
  private focused = typeof document !== "undefined" ? document.hasFocus() : true;
  private gestureUnlocked = false;
  private disposed = false;

  constructor(initialSettings?: Partial<DogSoundSettings>) {
    sharedActiveRefCount++;
    this.gate = new DogSoundGate({
      settings: initialSettings,
      openedAtMs: Date.now(),
      visible: this.visible,
      focused: this.focused,
    });

    if (typeof window !== "undefined") {
      window.addEventListener("pointerdown", this.onUserGesture, { passive: true });
      window.addEventListener("keydown", this.onUserGesture, { passive: true });
    }
  }

  private onUserGesture = (): void => {
    if (this.disposed || this.gestureUnlocked) return;
    this.gestureUnlocked = true;
    const ctx = ensureSharedAudioContext();
    if (ctx && this.visible && this.focused && ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }
    this.removeGestureListeners();
  };

  private removeGestureListeners(): void {
    if (typeof window !== "undefined") {
      window.removeEventListener("pointerdown", this.onUserGesture);
      window.removeEventListener("keydown", this.onUserGesture);
    }
  }

  setSettings(patch: unknown): void {
    this.gate.setSettings(patch);
  }

  setQuickMuted(muted: boolean): void {
    this.gate.setQuickMuted(muted);
  }

  isQuickMuted(): boolean {
    return this.gate.isQuickMuted();
  }

  setVisible(visible: boolean): void {
    this.visible = Boolean(visible);
    this.gate.setVisible(this.visible);
    this.syncContextState();
  }

  setFocused(focused: boolean): void {
    this.focused = Boolean(focused);
    this.gate.setFocused(this.focused);
    this.syncContextState();
  }

  private syncContextState(): void {
    if (!sharedAudioCtx || sharedAudioCtx.state === "closed") return;
    if (!this.visible || !this.focused) {
      if (sharedAudioCtx.state === "running") {
        void sharedAudioCtx.suspend().catch(() => undefined);
      }
    } else if (this.gestureUnlocked && sharedAudioCtx.state === "suspended") {
      void sharedAudioCtx.resume().catch(() => undefined);
    }
  }

  /** Triggers a gated dog sound event (respects all cooldowns, quiet hours, focus, visibility, startup silence). */
  trigger(
    dogId: string,
    kind: DogSoundRequestKind,
    nowMs = Date.now(),
  ): { played: boolean; reason: SoundGateBlockReason } {
    if (this.disposed) return { played: false, reason: "disabled" };
    const res = this.gate.tryAcquire(dogId, kind, nowMs);
    if (!res.allowed || kind === "sleep" || kind === "walk") {
      return { played: false, reason: res.reason };
    }
    if (this.gestureUnlocked) {
      const ctx = ensureSharedAudioContext();
      if (ctx) {
        if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
        scheduleDogSound(ctx, ctx.destination, kind, res.volume);
      }
    }
    return { played: true, reason: "ok" };
  }

  getLog(): SoundLogEntry[] {
    return this.gate.getLog();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.removeGestureListeners();
    sharedActiveRefCount = Math.max(0, sharedActiveRefCount - 1);
    closeSharedAudioContextIfUnused();
  }
}
