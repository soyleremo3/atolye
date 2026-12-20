/**
 * Rapor & Bildirim Hatti:
 *  - Windows masustu bildirimi (Electron Notification)
 *  - Telegram Bot + Gmail SMTP + yerel GitHub Issue (`basketball-agents/scripts/deliver-report.mjs`)
 * Guvenlik: Telegram bot tokeni ve Gmail uygulama sifresi Windows DPAPI (safeStorage) ile sifreli
 * userData/notify-secrets.bin dosyasinda durur; arayuze ya da git reposuna asla yazilmaz.
 */
import { app, BrowserWindow, Notification, safeStorage } from "electron";
import { spawn } from "node:child_process";
import { existsSync, promises as fs } from "node:fs";
import path from "node:path";
import { readJson, requireRepo, type AgentsConfig } from "./agents";

type StoredConfig = {
  desktopEnabled: boolean;
  telegramEnabled: boolean;
  telegramChatId: string;
  emailEnabled: boolean;
  gmailUser: string;
  gmailTo: string;
  githubIssueEnabled: boolean;
};

type StoredSecrets = {
  telegramToken?: string;
  gmailAppPassword?: string;
};

type DeliveryError = { key: string; channel: string; error: string };

type DeliveryState = {
  lastRunAt: string | null;
  lastDeliveredCount: number;
  lastErrors: DeliveryError[];
};

export type NotifyStatus = StoredConfig & DeliveryState & {
  canEncrypt: boolean;
  desktopSupported: boolean;
  hasTelegramToken: boolean;
  hasGmailPassword: boolean;
};

export type NotifyPatch = Partial<StoredConfig> & {
  telegramToken?: string;
  gmailAppPassword?: string;
  clearTelegramToken?: boolean;
  clearGmailPassword?: boolean;
};

const DEFAULT_CFG: StoredConfig = {
  desktopEnabled: true,
  telegramEnabled: false,
  telegramChatId: "",
  emailEnabled: false,
  gmailUser: "",
  gmailTo: "",
  githubIssueEnabled: true,
};

const dir = () => app.getPath("userData");
const cfgFile = () => path.join(dir(), "notify-config.json");
const secFile = () => path.join(dir(), "notify-secrets.bin");
const stateFile = () => path.join(dir(), "notify-state.json");

function canEncrypt(): boolean {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
}

async function readCfg(): Promise<StoredConfig> {
  const saved = await readJson<Partial<StoredConfig>>(cfgFile(), {});
  return { ...DEFAULT_CFG, ...saved };
}

async function readSecrets(): Promise<StoredSecrets> {
  if (!existsSync(secFile()) || !canEncrypt()) return {};
  try {
    const raw = safeStorage.decryptString(await fs.readFile(secFile()));
    return JSON.parse(raw) as StoredSecrets;
  } catch {
    return {};
  }
}

async function writeSecrets(sec: StoredSecrets): Promise<void> {
  if (!canEncrypt()) throw new Error("Windows şifreli depo (DPAPI) kullanılamıyor; şifre kaydedilmedi.");
  await fs.writeFile(secFile(), safeStorage.encryptString(JSON.stringify(sec)));
}

async function readState(): Promise<DeliveryState> {
  return readJson<DeliveryState>(stateFile(), { lastRunAt: null, lastDeliveredCount: 0, lastErrors: [] });
}

export async function status(): Promise<NotifyStatus> {
  const [cfg, sec, st] = await Promise.all([readCfg(), readSecrets(), readState()]);
  return {
    ...cfg,
    ...st,
    canEncrypt: canEncrypt(),
    desktopSupported: Notification.isSupported(),
    hasTelegramToken: !!sec.telegramToken,
    hasGmailPassword: !!sec.gmailAppPassword,
  };
}

export async function saveConfig(patch: NotifyPatch): Promise<NotifyStatus> {
  const cur = await readCfg();
  const next: StoredConfig = {
    desktopEnabled: patch.desktopEnabled ?? cur.desktopEnabled,
    telegramEnabled: patch.telegramEnabled ?? cur.telegramEnabled,
    telegramChatId: patch.telegramChatId !== undefined ? String(patch.telegramChatId).trim() : cur.telegramChatId,
    emailEnabled: patch.emailEnabled ?? cur.emailEnabled,
    gmailUser: patch.gmailUser !== undefined ? String(patch.gmailUser).trim() : cur.gmailUser,
    gmailTo: patch.gmailTo !== undefined ? String(patch.gmailTo).trim() : cur.gmailTo,
    githubIssueEnabled: patch.githubIssueEnabled ?? cur.githubIssueEnabled,
  };
  await fs.writeFile(cfgFile(), JSON.stringify(next, null, 2) + "\n", "utf8");

  if (patch.telegramToken || patch.gmailAppPassword || patch.clearTelegramToken || patch.clearGmailPassword) {
    const sec = await readSecrets();
    if (patch.clearTelegramToken) delete sec.telegramToken;
    else if (patch.telegramToken?.trim()) sec.telegramToken = patch.telegramToken.trim();
    if (patch.clearGmailPassword) delete sec.gmailAppPassword;
    else if (patch.gmailAppPassword?.trim()) sec.gmailAppPassword = patch.gmailAppPassword.trim();
    await writeSecrets(sec);
  }
  return status();
}

function runScript(root: string, args: string[], extraEnv: Record<string, string>, timeoutMs = 45_000): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    const child = spawn("node", args, {
      cwd: root,
      windowsHide: true,
      env: { ...process.env, ...extraEnv },
    });
    let out = "";
    const add = (d: Buffer) => {
      out += d.toString();
      if (out.length > 256_000) out = out.slice(-256_000);
    };
    child.stdout.on("data", add);
    child.stderr.on("data", add);
    const t = setTimeout(() => child.kill(), timeoutMs);
    child.on("error", (e) => { clearTimeout(t); resolve({ code: -1, out: String(e.message) }); });
    child.on("close", (code) => { clearTimeout(t); resolve({ code: code ?? -1, out }); });
  });
}

function buildEnv(cfg: StoredConfig, sec: StoredSecrets): Record<string, string> {
  return {
    BA_DESKTOP_ENABLED: cfg.desktopEnabled ? "1" : "0",
    BA_TELEGRAM_ENABLED: cfg.telegramEnabled ? "1" : "0",
    BA_TELEGRAM_TOKEN: sec.telegramToken || "",
    BA_TELEGRAM_CHAT_ID: cfg.telegramChatId || "",
    BA_EMAIL_ENABLED: cfg.emailEnabled ? "1" : "0",
    BA_GMAIL_USER: cfg.gmailUser || "",
    BA_GMAIL_APP_PASSWORD: sec.gmailAppPassword || "",
    BA_GMAIL_TO: cfg.gmailTo || cfg.gmailUser || "",
    BA_GITHUB_ISSUE_ENABLED: cfg.githubIssueEnabled ? "1" : "0",
  };
}

function showWindowsNotification(title: string, body: string, win: BrowserWindow | null) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, silent: false });
  n.on("click", () => {
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });
  n.show();
}

/** Video ekibinin programi filmi sahibin Telegram'ina gonderir: yalniz Telegram anahtari, yalniz acikken. */
export async function telegramEnv(): Promise<Record<string, string>> {
  const [cfg, sec] = await Promise.all([readCfg(), readSecrets()]);
  return cfg.telegramEnabled && sec.telegramToken ? { BA_TELEGRAM_TOKEN: sec.telegramToken, BA_TELEGRAM_CHAT_ID: cfg.telegramChatId } : {};
}

let deliverBusy = false;

export async function deliverNow(agentsCfg: AgentsConfig, win: BrowserWindow | null): Promise<NotifyStatus> {
  if (deliverBusy) return status();
  deliverBusy = true;
  try {
    const root = requireRepo(agentsCfg);
    const script = path.join(root, "scripts", "deliver-report.mjs");
    if (!existsSync(script)) return status();
    const [cfg, sec] = await Promise.all([readCfg(), readSecrets()]);
    const r = await runScript(root, [script, "--json"], buildEnv(cfg, sec));
    let parsed: {
      at?: string;
      delivered?: unknown[];
      desktopQueue?: { title: string; body: string }[];
      errors?: DeliveryError[];
      error?: string;
    } = {};
    try {
      const jsonLine = r.out.trim().split(/\r?\n/).reverse().find((l) => l.trim().startsWith("{"));
      if (jsonLine) parsed = JSON.parse(jsonLine);
    } catch {
      parsed = { errors: [{ key: "deliver", channel: "system", error: r.out.slice(-200) || "Teslimat çıktısı okunamadı" }] };
    }

    const queue = Array.isArray(parsed.desktopQueue) ? parsed.desktopQueue : [];
    if (cfg.desktopEnabled && queue.length > 0 && !process.env.ATOLYE_SMOKE) {
      if (queue.length <= 3) {
        for (const q of queue) showWindowsNotification(`Atölye · ${q.title}`, q.body, win);
      } else {
        showWindowsNotification(
          `Atölye · ${queue.length} yeni rapor/uyarı`,
          queue.slice(0, 3).map((q) => `• ${q.title}`).join("\n"),
          win
        );
      }
    }

    const nextState: DeliveryState = {
      lastRunAt: parsed.at || new Date().toISOString(),
      lastDeliveredCount: Array.isArray(parsed.delivered) ? parsed.delivered.length : 0,
      lastErrors: Array.isArray(parsed.errors) ? parsed.errors : parsed.error ? [{ key: "deliver", channel: "system", error: parsed.error }] : [],
    };
    await fs.writeFile(stateFile(), JSON.stringify(nextState, null, 2) + "\n", "utf8");
    return status();
  } finally {
    deliverBusy = false;
  }
}

export async function testChannel(agentsCfg: AgentsConfig, channel: "desktop" | "telegram" | "email", win: BrowserWindow | null): Promise<string> {
  if (channel === "desktop") {
    if (!Notification.isSupported()) throw new Error("Bu sistemde Windows masaüstü bildirimi desteklenmiyor.");
    showWindowsNotification("Atölye · Bildirim Testi", "Windows masaüstü bildirimleri sorunsuz çalışıyor!", win);
    return "Windows bildirimi gönderildi.";
  }
  const root = requireRepo(agentsCfg);
  const script = path.join(root, "scripts", "deliver-report.mjs");
  if (!existsSync(script)) throw new Error("deliver-report.mjs bulunamadı.");
  const [cfg, sec] = await Promise.all([readCfg(), readSecrets()]);
  if (channel === "telegram" && (!sec.telegramToken || !cfg.telegramChatId)) {
    throw new Error("Önce Telegram Bot Token ve Chat ID girip Kaydet'e bas.");
  }
  if (channel === "email" && (!cfg.gmailUser || !sec.gmailAppPassword)) {
    throw new Error("Önce Gmail adresi ve 16 haneli Uygulama Şifresi girip Kaydet'e bas.");
  }
  const r = await runScript(root, [script, "--json", `--test-channel=${channel}`], buildEnv(cfg, sec), 30_000);
  if (r.code !== 0) {
    let msg = r.out.trim();
    try {
      const parsed = JSON.parse(msg.split(/\r?\n/).reverse().find((l) => l.trim().startsWith("{")) || "{}");
      if (parsed.error) msg = parsed.error;
    } catch { /* keep raw */ }
    throw new Error(msg || "Test gönderimi başarısız.");
  }
  return channel === "telegram" ? "Telegram test mesajı gönderildi!" : "Gmail test e-postası gönderildi!";
}
