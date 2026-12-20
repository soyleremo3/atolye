/**
 * Atolye - Electron ana sureci.
 * Guvenlik: contextIsolation + sandbox, nodeIntegration kapali, tum dosya erisimi kasa ile sinirli,
 * uygulama sadece kendi "atolye://" protokolunden yuklenir, dis baglantilar varsayilan tarayicida acilir.
 */
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, net, protocol, screen, shell, Menu, type IpcMainInvokeEvent } from "electron";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Vault } from "./vault";
import { WELCOME_FILES } from "./welcome";
import { runSmoke } from "./smoke";
import * as agents from "./agents";
import * as terminal from "./terminal";
import * as assistant from "./assistant";
import * as hub from "./hub";
import * as manager from "./manager";
import * as agyBridge from "./agyBridge";
import * as daily from "./daily";
import * as notify from "./notify";
import * as bell from "./bell";
import * as kopru from "./kopru";
import * as auditor from "./auditor";
import * as video from "./video";
import {
  DEFAULT_DOG_SOUND_SETTINGS,
  sanitizeDogSoundSettings,
  type DogSoundSettings,
} from "../src/lib/office/soundSettings";

/** Windows acilisinda baslatildiysa pencere simge durumunda acilir (arka planda esitleme yapar). */
const STARTUP = process.argv.includes("--atolye-startup");

const SCHEME = "atolye";
const RENDERER_DIR = path.join(__dirname, "..", "dist");
const SETTINGS_FILE = () => path.join(app.getPath("userData"), "settings.json");

type Settings = {
  vaultPath: string;
  theme: "system" | "dark" | "light";
  fontSize: number;
  editorFont: "sans" | "mono";
  readableWidth: boolean;
  spellcheck: boolean;
  defaultMode: "edit" | "split" | "read";
  session: {
    tabs: string[];
    active: string | null;
    /** Yan yana bolmeler (yoksa tek bolme: tabs). */
    groups?: { tabs: string[]; active: string | null; size: number }[];
    activeGroup?: number;
    leftOpen: boolean;
    rightOpen: boolean;
    /** Acik klasorler ve panellerde secili bolum (kapanip acilinca ayni gelsin). */
    expanded?: string[];
    leftView?: "files" | "search" | "tags";
    rightView?: "outline" | "links" | "props";
  };
  window: { x?: number; y?: number; width: number; height: number; maximized: boolean };
  agents?: agents.AgentsConfig;
  /** Son izlenen ana uygulama reposu (durum/canli.json primaryApp.id) */
  agentsPrimary?: string;
  /** Bilgisayar acilinca Atolye arka planda baslasin (otomatik esitleme icin). Varsayilan: acik. */
  openAtLogin?: boolean;
  /** Terminal icin elle eklenen proje klasorleri. */
  termProjects?: string[];
  /** Yer imleri: kasa icindeki yollar. */
  bookmarks: string[];
  palette: "kum" | "okyanus" | "orman" | "lavanta" | "klasik";
  accent: string;
  officeV4?: boolean;
  dogSounds?: DogSoundSettings;
};

const DEFAULTS: Settings = {
  vaultPath: "",
  theme: "system",
  fontSize: 16,
  editorFont: "sans",
  readableWidth: true,
  spellcheck: false,
  defaultMode: "edit",
  session: { tabs: [], active: null, leftOpen: true, rightOpen: true },
  window: { width: 1280, height: 820, maximized: false },
  bookmarks: [],
  palette: "kum",
  accent: "",
  officeV4: true,
  dogSounds: DEFAULT_DOG_SOUND_SETTINGS,
};

let settings: Settings = DEFAULTS;
let vault: Vault | null = null;
let win: BrowserWindow | null = null;
let saveTimer: NodeJS.Timeout | null = null;

protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true } },
]);

// Test icin ayri veri klasoru (gercek ayarlara ve notlara dokunmaz)
if (process.env.ATOLYE_USER_DATA) app.setPath("userData", process.env.ATOLYE_USER_DATA);
app.setAppUserModelId("com.soyleremo3.atolye");

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Kisayola tekrar basilinca: pencere varsa one getir, yoksa (kapanmis/gizli kalmis) yeniden ac
  app.on("second-instance", () => {
    if (!app.isReady()) return;
    if (!win || win.isDestroyed()) {
      createWindow();
      return;
    }
    if (win.isMinimized()) win.restore();
    if (!win.isVisible()) win.show();
    win.focus();
  });
  app.whenReady().then(start);
}

// ------------------------------------------------------------------ ayarlar
async function loadSettings(): Promise<void> {
  try {
    const raw = JSON.parse(await fs.readFile(SETTINGS_FILE(), "utf8"));
    settings = { ...DEFAULTS, ...raw, session: { ...DEFAULTS.session, ...raw.session }, window: { ...DEFAULTS.window, ...raw.window } };
  } catch {
    settings = { ...DEFAULTS };
  }
  if (!["system", "dark", "light"].includes(settings.theme)) settings.theme = "system";
  settings.fontSize = Math.min(24, Math.max(12, Number(settings.fontSize) || 16));
  settings.dogSounds = sanitizeDogSoundSettings(settings.dogSounds, DEFAULT_DOG_SOUND_SETTINGS);
}

function saveSettingsSoon(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(saveSettingsNow, 400);
}

async function saveSettingsNow(): Promise<void> {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  const file = SETTINGS_FILE();
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(`${file}.tmp`, JSON.stringify(settings, null, 2), "utf8");
  await fs.rename(`${file}.tmp`, file);
}

// ------------------------------------------------------------------ dosya gecmisi
// Bir not degisince eski hali (en cok 5 dakikada bir) userData/history altina saklanir; dosya basina son 30 surum.
const HISTORY_DIR = () => path.join(app.getPath("userData"), "history");
const HISTORY_EVERY_MS = 5 * 60_000;
const HISTORY_KEEP = 30;
const lastSnapshot = new Map<string, number>();
type Snapshot = { path: string; savedAt: number; content: string };

function historyDir(rel: string): string {
  return path.join(HISTORY_DIR(), createHash("sha1").update(rel).digest("hex"));
}

async function snapshotBefore(rel: string, next: string): Promise<void> {
  if (typeof rel !== "string" || !/\.(md|markdown|txt|http|excalidraw)$/i.test(rel)) return;
  const now = Date.now();
  if (now - (lastSnapshot.get(rel) ?? 0) < HISTORY_EVERY_MS) return;
  let prev: string;
  try {
    prev = await requireVault().readText(rel);
  } catch {
    return; // yeni dosya: saklanacak eski hal yok
  }
  if (prev === next || !prev.trim()) return;
  lastSnapshot.set(rel, now);
  const dir = historyDir(rel);
  await fs.mkdir(dir, { recursive: true });
  const snap: Snapshot = { path: rel, savedAt: now, content: prev };
  await fs.writeFile(path.join(dir, `${now}.json`), JSON.stringify(snap), "utf8");
  const names = (await fs.readdir(dir)).filter((n) => n.endsWith(".json")).sort();
  for (const old of names.slice(0, Math.max(0, names.length - HISTORY_KEEP))) await fs.rm(path.join(dir, old), { force: true });
}

async function listHistory(rel: string): Promise<{ id: string; savedAt: number; size: number }[]> {
  try {
    const dir = historyDir(String(rel));
    const names = (await fs.readdir(dir)).filter((n) => /^\d+\.json$/.test(n)).sort().reverse();
    return Promise.all(names.map(async (n) => ({ id: n.replace(/\.json$/, ""), savedAt: Number(n.replace(/\.json$/, "")), size: (await fs.stat(path.join(dir, n))).size })));
  } catch {
    return [];
  }
}

async function readHistory(rel: string, id: string): Promise<string> {
  if (!/^\d+$/.test(String(id))) throw new Error("Geçersiz sürüm");
  const snap = JSON.parse(await fs.readFile(path.join(historyDir(String(rel)), `${id}.json`), "utf8")) as Snapshot;
  return snap.content;
}

// ------------------------------------------------------------------ taslak yedekleri
// Kasaya yazilamayan (or. Windows "Denetimli klasor erisimi" engeli) notlar burada saklanir;
// kayit basarili olunca silinir, uygulama acilinca geri yuklenir. Yazilanlar hicbir zaman kaybolmaz.
const DRAFTS_DIR = () => path.join(app.getPath("userData"), "drafts");
type Draft = { path: string; content: string; savedAt: number };

function draftFile(rel: string): string {
  return path.join(DRAFTS_DIR(), `${createHash("sha1").update(rel).digest("hex")}.json`);
}

async function saveDraft(rel: string, content: string): Promise<void> {
  if (typeof rel !== "string" || typeof content !== "string") throw new Error("Geçersiz taslak");
  const file = draftFile(rel);
  await fs.mkdir(DRAFTS_DIR(), { recursive: true });
  const draft: Draft = { path: rel, content, savedAt: Date.now() };
  await fs.writeFile(`${file}.tmp`, JSON.stringify(draft), "utf8");
  await fs.rename(`${file}.tmp`, file);
}

async function clearDraft(rel: string): Promise<void> {
  if (typeof rel !== "string") return;
  await fs.rm(draftFile(rel), { force: true });
}

async function listDrafts(): Promise<Draft[]> {
  let names: string[];
  try {
    names = await fs.readdir(DRAFTS_DIR());
  } catch {
    return [];
  }
  const out: Draft[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    try {
      const d = JSON.parse(await fs.readFile(path.join(DRAFTS_DIR(), name), "utf8"));
      if (typeof d?.path === "string" && typeof d?.content === "string") out.push({ path: d.path, content: d.content, savedAt: Number(d.savedAt) || 0 });
    } catch {
      /* bozuk taslak: yoksay */
    }
  }
  return out;
}

/** Yazma hatasini kullanicinin anlayacagi bir mesaja cevirir. */
function friendlyWriteError(e: unknown): Error {
  const code = (e as NodeJS.ErrnoException)?.code;
  if (code === "EPERM" || code === "EACCES") {
    return new Error(
      "Kaydedilemedi: Windows bu klasöre yazmayı engelliyor (Denetimli klasör erişimi). Yazdıkların yedekte güvende; izin verince kendiliğinden kaydedilir.",
    );
  }
  if (code === "ENOSPC") return new Error("Kaydedilemedi: diskte yer kalmadı. Yazdıkların yedekte güvende.");
  if (code === "EBUSY") return new Error("Kaydedilemedi: dosya başka bir programda açık. Birazdan yeniden denenecek.");
  return e instanceof Error ? e : new Error(String(e));
}

// ------------------------------------------------------------------ kasa
async function openVault(dir: string, seed = false): Promise<void> {
  vault?.unwatch();
  await fs.mkdir(dir, { recursive: true });
  vault = new Vault(dir);
  if (seed) {
    for (const [rel, content] of Object.entries(WELCOME_FILES)) {
      if (!(await vault.exists(rel))) await vault.writeText(rel, content);
    }
  }
  vault.watch((paths) => win?.webContents.send("vault:changed", paths));
  settings.vaultPath = vault.root;
  saveSettingsSoon();
}

function requireVault(): Vault {
  if (!vault) throw new Error("Kasa açık değil");
  return vault;
}

// ------------------------------------------------------------------ pencere
function themeColors() {
  const dark = settings.theme === "dark" || (settings.theme === "system" && nativeTheme.shouldUseDarkColors);
  return dark ? { bg: "#1b1d23", fg: "#d4d7de" } : { bg: "#f3f3f5", fg: "#33363d" };
}

/** Kayitli konum hicbir ekranda gorunmuyorsa (ekran degisti vb.) konumu birak, pencere ortada acilsin. */
function visiblePosition(w: Settings["window"]): { x?: number; y?: number } {
  if (typeof w.x !== "number" || typeof w.y !== "number") return {};
  const onScreen = screen.getAllDisplays().some(({ workArea: a }) => {
    const visibleW = Math.min(w.x! + w.width, a.x + a.width) - Math.max(w.x!, a.x);
    const visibleH = Math.min(w.y! + 38, a.y + a.height) - Math.max(w.y!, a.y);
    return visibleW >= 200 && visibleH >= 30;
  });
  return onScreen ? { x: w.x, y: w.y } : {};
}

function createWindow(): void {
  const { bg, fg } = themeColors();
  const w = settings.window;
  win = new BrowserWindow({
    ...visiblePosition(w),
    width: w.width,
    height: w.height,
    minWidth: 720,
    minHeight: 480,
    show: false,
    backgroundColor: bg,
    title: "Atölye",
    icon: path.join(__dirname, "..", "build", "icon.png"),
    titleBarStyle: "hidden",
    titleBarOverlay: { color: bg, symbolColor: fg, height: 38 },
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: settings.spellcheck,
    },
  });
  win.webContents.session.setSpellCheckerLanguages(["tr", "en-US"]);
  if (w.maximized) win.maximize();
  // Pencere hicbir durumda gorunmez kalmasin: ready-to-show gelmezse 4 sn sonra yine de goster
  const current = win;
  const showNow = () => {
    if (current.isDestroyed() || current.isVisible()) return;
    if (STARTUP) {
      current.showInactive();
      current.minimize();
    } else current.show();
  };
  const showFallback = setTimeout(showNow, 4000);
  current.once("ready-to-show", () => {
    clearTimeout(showFallback);
    showNow();
  });
  current.on("closed", () => {
    clearTimeout(showFallback);
    if (win === current) win = null;
  });
  let crashes = 0;
  current.webContents.on("render-process-gone", (_e, details) => {
    if (details.reason === "clean-exit" || current.isDestroyed() || ++crashes > 3) return;
    // Cokme olursa sayfayi yeniden yukle; kaydedilemeyen notlar taslak yedeginden geri gelir
    current.webContents.reload();
  });

  const remember = () => {
    if (!win || win.isMinimized()) return;
    settings.window.maximized = win.isMaximized();
    if (!win.isMaximized()) Object.assign(settings.window, win.getBounds());
    saveSettingsSoon();
  };
  win.on("resize", remember);
  win.on("move", remember);

  // Kapanmadan once renderer'daki kaydedilmemis notlari yazdir (en fazla 3 sn bekle)
  let flushed = false;
  win.on("close", (e) => {
    if (flushed || !win) return;
    e.preventDefault();
    const finish = () => {
      flushed = true;
      win?.close();
    };
    const timeout = setTimeout(finish, 3000);
    ipcMain.once("app:flushed", () => {
      clearTimeout(timeout);
      finish();
    });
    win.webContents.send("app:flush");
  });

  // Uygulama disina gezinme ve yeni pencere yok; http(s) baglantilari tarayicida acilir
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafe(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith(`${SCHEME}://app/`)) {
      e.preventDefault();
      openExternalSafe(url);
    }
  });
  if (process.env.ATOLYE_SMOKE && process.env.ATOLYE_PERF_PROFILE === "start") {
    // olcum icin: acilisin CPU profili (yalniz testte)
    win.webContents.debugger.attach("1.3");
    void win.webContents.debugger.sendCommand("Profiler.enable").then(() =>
      win!.webContents.debugger.sendCommand("Profiler.setSamplingInterval", { interval: 100 })).then(() =>
      win!.webContents.debugger.sendCommand("Profiler.start"));
  }
  win.loadURL(`${SCHEME}://app/index.html`);
  if (process.env.ATOLYE_SMOKE) win.webContents.once("did-finish-load", () => void runSmoke(win!, process.env.ATOLYE_SMOKE!));
}

function openExternalSafe(url: string): void {
  try {
    const u = new URL(url);
    if (["http:", "https:", "mailto:"].includes(u.protocol)) void shell.openExternal(u.toString());
  } catch {
    /* gecersiz URL */
  }
}

function serveFile(base: string, rel: string): Promise<Response> | Response {
  const abs = path.resolve(base, rel);
  const relCheck = path.relative(base, abs);
  if (!relCheck || relCheck.startsWith("..") || path.isAbsolute(relCheck)) return new Response("Bad path", { status: 400 });
  const mime = MIME[path.extname(abs).toLowerCase()];
  if (!mime) return net.fetch(pathToFileURL(abs).toString());
  return net.fetch(pathToFileURL(abs).toString()).then(
    (res) => new Response(res.body, { status: res.status, headers: { "content-type": mime } }),
  );
}

const MIME: Record<string, string> = {
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".svg": "image/svg+xml",
  ".glb": "model/gltf-binary",
};

// ------------------------------------------------------------------ IPC
type Handler = (...args: any[]) => any;
function handle(channel: string, fn: Handler): void {
  ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: any[]) => {
    if (!event.senderFrame || !event.senderFrame.url.startsWith(`${SCHEME}://app/`)) throw new Error("Yetkisiz istek");
    return fn(...args);
  });
}

function registerIpc(): void {
  handle("settings:get", () => ({ ...settings, dark: nativeTheme.shouldUseDarkColors }));
  handle("settings:set", (patch: Partial<Settings>) => {
    if (!patch || typeof patch !== "object") return { ...settings, dark: nativeTheme.shouldUseDarkColors };
    // Strict type validation on settings fields (Section E)
    if (patch.theme === "system" || patch.theme === "dark" || patch.theme === "light") settings.theme = patch.theme;
    if (typeof patch.fontSize === "number" && Number.isFinite(patch.fontSize)) settings.fontSize = Math.min(24, Math.max(12, Math.round(patch.fontSize)));
    if (patch.editorFont === "sans" || patch.editorFont === "mono") settings.editorFont = patch.editorFont;
    if (typeof patch.readableWidth === "boolean") settings.readableWidth = patch.readableWidth;
    if (typeof patch.spellcheck === "boolean") settings.spellcheck = patch.spellcheck;
    if (patch.defaultMode === "edit" || patch.defaultMode === "split" || patch.defaultMode === "read") settings.defaultMode = patch.defaultMode;
    if (patch.palette && ["kum", "okyanus", "orman", "lavanta", "klasik"].includes(patch.palette)) settings.palette = patch.palette;
    if (typeof patch.accent === "string") settings.accent = patch.accent.slice(0, 24);
    if (typeof patch.openAtLogin === "boolean") settings.openAtLogin = patch.openAtLogin;
    if (typeof patch.officeV4 === "boolean") settings.officeV4 = patch.officeV4;
    if ("dogSounds" in patch) {
      settings.dogSounds = sanitizeDogSoundSettings(
        patch.dogSounds,
        settings.dogSounds ?? DEFAULT_DOG_SOUND_SETTINGS,
      );
    }
    if (Array.isArray(patch.bookmarks) && patch.bookmarks.every((x) => typeof x === "string")) settings.bookmarks = patch.bookmarks.slice(0, 500);
    if (patch.session && typeof patch.session === "object" && !Array.isArray(patch.session)) {
      const s = patch.session as Record<string, unknown>;
      const next = { ...settings.session };
      if (Array.isArray(s.tabs) && s.tabs.every((x) => typeof x === "string")) next.tabs = s.tabs.slice(0, 120);
      if (s.active === null || typeof s.active === "string") next.active = s.active ? s.active.slice(0, 300) : null;
      if (typeof s.leftOpen === "boolean") next.leftOpen = s.leftOpen;
      if (typeof s.rightOpen === "boolean") next.rightOpen = s.rightOpen;
      if (typeof s.activeGroup === "number" && Number.isInteger(s.activeGroup) && s.activeGroup >= 0 && s.activeGroup < 12) next.activeGroup = s.activeGroup;
      if (Array.isArray(s.expanded) && s.expanded.every((x) => typeof x === "string")) next.expanded = s.expanded.slice(0, 500);
      if (s.leftView === "files" || s.leftView === "search" || s.leftView === "tags") next.leftView = s.leftView;
      if (s.rightView === "outline" || s.rightView === "links" || s.rightView === "props") next.rightView = s.rightView;
      if (Array.isArray(s.groups)) {
        const cleanGroups: { tabs: string[]; active: string | null; size: number }[] = [];
        for (const g of s.groups.slice(0, 8)) {
          if (!g || typeof g !== "object") continue;
          const gr = g as Record<string, unknown>;
          if (!Array.isArray(gr.tabs) || !gr.tabs.every((x) => typeof x === "string")) continue;
          const active = gr.active === null || typeof gr.active === "string" ? (gr.active ? gr.active.slice(0, 300) : null) : null;
          const size = typeof gr.size === "number" && Number.isFinite(gr.size) && gr.size > 0 && gr.size <= 100 ? gr.size : 1;
          cleanGroups.push({ tabs: gr.tabs.slice(0, 120), active, size });
        }
        next.groups = cleanGroups;
      }
      settings.session = next;
    }
    if (patch.theme) {
      nativeTheme.themeSource = settings.theme;
      const { bg, fg } = themeColors();
      win?.setTitleBarOverlay({ color: bg, symbolColor: fg, height: 38 });
      win?.setBackgroundColor(bg);
    }
    if ("spellcheck" in patch) win?.webContents.session.setSpellCheckerEnabled(!!settings.spellcheck);
    if ("openAtLogin" in patch) applyLoginItem();
    saveSettingsSoon();
    return { ...settings, dark: nativeTheme.shouldUseDarkColors };
  });
  handle("titlebar:set", (bg: string, fg: string) => {
    if (/^#[0-9a-f]{6}$/i.test(bg) && /^#[0-9a-f]{6}$/i.test(fg)) win?.setTitleBarOverlay({ color: bg, symbolColor: fg, height: 38 });
  });

  handle("vault:info", () => ({ path: requireVault().root, name: path.basename(requireVault().root) }));
  handle("vault:choose", async () => {
    const res = await dialog.showOpenDialog(win!, { title: "Kasa klasörü seç", properties: ["openDirectory", "createDirectory"] });
    if (res.canceled || !res.filePaths[0]) return null;
    await openVault(res.filePaths[0]);
    return { path: vault!.root, name: path.basename(vault!.root) };
  });
  handle("vault:list", () => requireVault().list());
  handle("vault:readAll", () => requireVault().readAll());
  handle("vault:read", (rel: string) => requireVault().readText(rel));
  handle("vault:write", async (rel: string, content: string) => {
    try {
      await snapshotBefore(rel, content).catch(() => undefined);
      await requireVault().writeText(rel, content);
    } catch (e) {
      throw friendlyWriteError(e);
    }
  });
  handle("history:list", (rel: string) => listHistory(rel));
  handle("history:read", (rel: string, id: string) => readHistory(rel, id));
  handle("drafts:save", (rel: string, content: string) => saveDraft(rel, content));
  handle("drafts:clear", (rel: string) => clearDraft(rel));
  handle("drafts:list", () => listDrafts());
  handle("vault:writeBinary", (rel: string, data: Uint8Array) => {
    if (!(data instanceof Uint8Array) || data.byteLength > 50 * 1024 * 1024) throw new Error("Geçersiz veri");
    return requireVault().writeBinary(rel, data);
  });
  handle("vault:unique", (rel: string) => requireVault().unique(rel));
  handle("vault:mkdir", (rel: string) => requireVault().mkdir(rel));
  handle("vault:rename", (from: string, to: string) => requireVault().rename(from, to));
  handle("vault:trash", async (rel: string) => {
    const abs = requireVault().resolve(rel);
    if (abs === requireVault().root) throw new Error("Kasa kökü silinemez");
    await shell.trashItem(abs);
  });
  handle("vault:reveal", (rel: string) => shell.showItemInFolder(requireVault().resolve(rel || ".")));
  handle("vault:openFolder", () => shell.openPath(requireVault().root));
  handle("app:openExternal", (url: string) => openExternalSafe(url));
  handle("http:send", sendHttp);
  handle("app:version", () => app.getVersion());
  handle("app:isDev", () => !app.isPackaged);

  // ---------------------------------------------------------------- ajanlar
  const agentsCfg = (): agents.AgentsConfig => {
    if (process.env.ATOLYE_AGENTS) return { repoPath: process.env.ATOLYE_AGENTS, appPath: process.env.ATOLYE_APP ?? "" };
    if (!settings.agents?.repoPath) settings.agents = { ...agents.guessPaths(app.getPath("home")), ...(settings.agents?.appPath ? { appPath: settings.agents.appPath } : {}) };
    return settings.agents;
  };
  handle("agents:config", () => agentsCfg());
  handle("agents:choose", async (which: "repo" | "app") => {
    const res = await dialog.showOpenDialog(win!, { title: which === "app" ? "Aktif uygulama reposu (örn. version7)" : "Ajan reposu (basketball-agents)", properties: ["openDirectory"] });
    if (res.canceled || !res.filePaths[0]) return agentsCfg();
    settings.agents = { ...agentsCfg(), [which === "app" ? "appPath" : "repoPath"]: res.filePaths[0] };
    saveSettingsSoon();
    return settings.agents;
  });
  // Tek tikla aktif uygulama reposu: yalniz durum/canli.json'daki git + kind "app" repolarindan biri (kimlikle)
  handle("agents:setAppPath", (id: string) => {
    const cfg = agentsCfg();
    const appPath = agents.resolveAppRepo(agents.requireRepo(cfg), String(id ?? ""));
    settings.agents = { ...cfg, appPath };
    saveSettingsSoon();
    hub.resetGithubCache();
    return settings.agents;
  });
  handle("agents:snapshot", () => agents.snapshot(agentsCfg()));
  handle("agents:read", (rel: string) => agents.readDoc(agentsCfg(), String(rel)));
  handle("agents:sync", async () => {
    const st = await hub.autoSync(agentsCfg());
    win?.webContents.send("hub:synced", st);
    if (!st.agents.ok) throw new Error(st.agents.text);
    return st.agents.text;
  });

  // ---------------------------------------------------------------- merkez
  // Arka planda 3 dakikada bir: Antigravity sonuclarini kaydet/gonder, bulutu ajan ve uygulama reposuna indir.
  // Testte gercek repolara dokunulmaz (ATOLYE_SMOKE varken yalniz gecici ATOLYE_AGENTS reposu).
  const backgroundOk = !process.env.ATOLYE_SMOKE || !!process.env.ATOLYE_AGENTS;
  let backgroundBusy = 0; // baslangic zamani; 0 = bos. 20 dk'dan uzun "mesgul" takili sayilir
  let backgroundAgain = false;
  // Ana uygulama reposu degisince (durum/canli.json primaryApp) aktif uygulama reposu ona gecer
  const followPrimaryApp = () => {
    try {
      const cfg = agentsCfg();
      const f = agents.followPrimary(agents.requireRepo(cfg), cfg, settings.agentsPrimary);
      if (!f) return;
      const moved = f.appPath !== cfg.appPath;
      settings.agents = { ...cfg, appPath: f.appPath };
      settings.agentsPrimary = f.followed;
      saveSettingsSoon();
      if (moved) hub.resetGithubCache();
    } catch {
      /* ajan reposu secilmemis */
    }
  };
  const background = async () => {
    if (!backgroundOk) return;
    // Bu PC'de ajan/yonetici calisirken git'e dokunulmaz (yarim isini "Antigravity sonucu" diye kaydetmeyelim)
    if (agents.isRunning()) return;
    // Yavas bir esitleme (internet, push) ustune ikinci tur binmesin; istenen tur kaybolmaz, bitince yapilir
    if (backgroundBusy && Date.now() - backgroundBusy < 20 * 60_000) { backgroundAgain = true; return; }
    const mine = (backgroundBusy = Date.now());
    try {
      followPrimaryApp();
      const st = await hub.autoSync(agentsCfg());
      win?.webContents.send("hub:synced", st);
      await notify.deliverNow(agentsCfg(), win).catch(() => undefined);
      await ringBell();
      await auditorTick();
      await videoTick();
    } catch {
      /* ajan reposu secilmemis */
    } finally {
      if (backgroundBusy === mine) backgroundBusy = 0;
      if (backgroundAgain) { backgroundAgain = false; setTimeout(() => void background(), 2_000); }
    }
  };
  // Mektup kutusu zili (board/zil/pc): yeni mesaj/alarm gelince yerel yonetici yalniz posta kipinde baslar.
  // `yerel: evet` mesajlari (Denetci, GitHub bekcisi) zil kipinden bagimsiz: bulut onlari cozemez.
  // Bulutta yonetici calisiyorsa beklenir (zil goruldu sayilmaz, sonraki bakista yeniden denenir).
  const ringBell = async () => {
    if (agents.isRunning()) return;
    const cfg = agentsCfg();
    const seenFile = path.join(app.getPath("userData"), "zil-seen.json");
    const repo = agents.requireRepo(cfg);
    const fresh = bell.pendingBells(repo, seenFile);
    const localSeen = path.join(app.getPath("userData"), "yerel-seen.json");
    const local = bell.pendingLocal(localSeen, auditor.localManagerNeeded(repo));
    // Takilan ajan (sahip 2026-12-13): yonetici "stuck" kipinde baslar ve duzeltir; ayni takilma bir kez, gunde en cok 3.
    const stuckSeen = path.join(app.getPath("userData"), "takilma-seen.json");
    const stuck = bell.stuckAgents(repo).filter((s) => bell.pendingLocal(stuckSeen, [s.key]).length);
    if (!fresh.length && !local.length && !stuck.length) return;
    const st = await manager.status(cfg).catch(() => null);
    if (st && (st.phase === "running" || st.phase === "starting")) return;
    const after = (e: agents.RunEvent) => {
      win?.webContents.send("agents:event", e);
      if (e.kind === "end") setTimeout(() => void background(), 2_000);
    };
    // "Goruldu" yalniz yonetici gercekten basladiktan sonra yazilir: arada baska bir calisma (Telegram, denetci) girerse
    // startManager atar ve zil/takilma kaybolmaz, sonraki bakista yeniden denenir.
    if (fresh.length || local.length) {
      agents.startManager(cfg, after, "mail");
      bell.markBellsSeen(seenFile, fresh);
      bell.markBellsSeen(localSeen, local);
      return; // takilma bir sonraki bakista (yonetici bitince) ele alinir
    }
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });
    if (!bell.takeStuckSlot(path.join(app.getPath("userData"), "takilma-gun.json"), today)) {
      bell.markBellsSeen(stuckSeen, stuck.map((s) => s.key)); // gunluk sinir doldu: ayni takilma her 3 dakikada yeniden sayilmasin
      return;
    }
    agents.startManager(cfg, after, "stuck", { note: stuck.map((s) => s.line).join(" | ") });
    bell.markBellsSeen(stuckSeen, stuck.map((s) => s.key));
  };
  // Denetci (rol 17+21+22, sahip 2026-12-12): Sali 18:30 + Cumartesi 15:00, kacan yuva acilinca bir kez, yonetici bileti hemen.
  // Karar 0 tokenli on kontrolde (scripts/auditor/onkontrol.mjs); is yoksa model acilmaz. Yonetici (yerel ya da bulut) calisirken beklenir.
  let auditorBusy = false;
  const auditorTick = async () => {
    if (auditorBusy || agents.isRunning()) return;
    auditorBusy = true;
    try {
      const cfg = agentsCfg();
      const repo = agents.requireRepo(cfg);
      const st = await manager.status(cfg).catch(() => null);
      if (st && (st.phase === "running" || st.phase === "starting")) return;
      const p = await auditor.preflight(repo);
      if (p.decision !== "run" || !p.job || agents.isRunning()) return;
      const job = p.job;
      // Bitince yeni bir tur: on kontrol durum.json'a bakip isi kapatir ya da (baslayamadiysa) sonra yeniden dener
      agents.startAuditor(cfg, (e) => {
        win?.webContents.send("agents:event", e);
      }, job, () => setTimeout(() => void background(), 2_000));
      await auditor.markStarted(repo, job.anahtar);
    } catch {
      /* ajan reposu secilmemis ya da on kontrol yok */
    } finally {
      auditorBusy = false;
    }
  };
  // Video ekibi (rol 30-32, sahip 2026-12-20): sef program (scripts/video/akis.mjs, 0 token) ne derse o; cuma 17:00 - pazar 08:00.
  // Film cekimi ayri surecte surer. simdi = sahip ofiste "Çalıştır" dedi: pencere 12 saat acilir.
  let videoBusy = false;
  const videoTick = async (simdi = false): Promise<string> => {
    if (videoBusy || agents.isRunning()) return simdi ? "Şu an başka bir ajan çalışıyor; bitince video ekibi sırasını alır." : "";
    videoBusy = true;
    try {
      const cfg = agentsCfg();
      const repo = agents.requireRepo(cfg);
      const st = await manager.status(cfg).catch(() => null);
      if (st && (st.phase === "running" || st.phase === "starting")) return "Yönetici çalışıyor; bitince video ekibi sırasını alır.";
      const s = await video.next(repo, simdi);
      if (s.karar === "program") {
        video.startProgram(repo, s.anahtar?.endsWith(":film-gonder") ? await notify.telegramEnv() : {});
        return "Film programı başladı.";
      }
      if (s.karar !== "model" || !s.anahtar) return video.sebepTr(s.sebep);
      if (agents.isRunning()) return "Şu an başka bir ajan çalışıyor.";
      const anahtar = s.anahtar;
      let begun: Promise<unknown> = Promise.resolve();
      agents.startVideo(cfg, (e) => win?.webContents.send("agents:event", e), s, (ok) => {
        // Kayit "basladi"dan sonra kapanir; sonra yeni tur: esitleme ve siradaki adim
        void begun.then(() => video.finished(repo, anahtar, ok)).finally(() => setTimeout(() => void background(), 2_000));
      });
      begun = video.started(repo, anahtar);
      await begun;
      return "Video ekibi çalışmaya başladı.";
    } catch (e) {
      return simdi ? String((e as Error).message || e) : "";
    } finally {
      videoBusy = false;
    }
  };
  setTimeout(() => void background(), 8_000);
  setInterval(() => void background(), 3 * 60_000);
  // Yonetici Telegram koprusu (sahip 2026-12-13): dakikada bir "PC acik" + bekleyen Telegram / slot isleri.
  let kopruBusy = false;
  const kopruTick = async () => {
    if (kopruBusy) return;
    kopruBusy = true;
    try {
      const cfg = agentsCfg();
      const repo = agents.requireRepo(cfg);
      const tickRes = await kopru.tick(repo, {
        busy: async (job) => {
          // Gemini Antigravity'de calisir: yerelde baska bir ajan (magaza, denetci) calisirken beklemez, yalniz yoneticiyi bekler
          if (job.model === "gemini" ? agents.isRunning("manager") : agents.isRunning()) return true;
          const st = await manager.status(cfg).catch(() => null);
          return !!st && (st.phase === "running" || st.phase === "starting");
        },
        startManager: (mode, effort, note) => {
          agents.startManager(cfg, (e) => {
            win?.webContents.send("agents:event", e);
            if (e.kind === "end") setTimeout(() => void background(), 2_000);
          }, mode, { effort, note });
        },
        startGemini: async () => {
          await agyBridge.requestRun(repo, "manager-gemini");
        },
      });
      // Ofis "Kopru" karti icin: Telegram koprusune en son ne zaman ulasildi ("PC acik" sinyali gitti mi)
      await fs.mkdir(path.join(repo, ".atolye"), { recursive: true }).catch(() => undefined);
      await fs.writeFile(path.join(repo, ".atolye", "kopru-tick.json"), JSON.stringify({ at: new Date().toISOString(), ok: tickRes.ok, started: tickRes.started.length }), "utf8").catch(() => undefined);
    } catch {
      /* ajan reposu secilmemis ya da kopru kapali */
    } finally {
      kopruBusy = false;
    }
  };
  setTimeout(() => void kopruTick(), 15_000);
  setInterval(() => void kopruTick(), 60_000);
  handle("hub:status", () => hub.getSyncStatus());
  handle("hub:robots", () => hub.robots(agentsCfg()));
  handle("hub:reports", () => hub.allReports(agentsCfg()));
  handle("hub:localManagerNeeded", () => auditor.localManagerNeeded(agents.requireRepo(agentsCfg())));
  handle("hub:truth", (refresh: boolean) => hub.liveTruth(agentsCfg(), !!refresh));
  handle("hub:saveUsage", (service: string, pct: number | null, note: string) => hub.saveManualUsage(agentsCfg(), String(service), pct, String(note ?? "")));
  handle("notify:status", () => notify.status());
  handle("notify:save", (patch: notify.NotifyPatch) => notify.saveConfig(patch ?? {}));
  handle("notify:deliver", () => notify.deliverNow(agentsCfg(), win));
  handle("notify:test", (channel: "desktop" | "telegram" | "email") => notify.testChannel(agentsCfg(), channel, win));
  handle("hub:github", (force: boolean) => hub.github(agentsCfg(), !!force));
  handle("hub:issue", (repo: "app" | "agents", n: number) => hub.issueBody(agentsCfg(), repo === "app" ? "app" : "agents", Number(n)));
  handle("hub:openApp", async (which: string) => {
    if (which === "antigravity") {
      const exe = path.join(process.env.LOCALAPPDATA || "", "Programs", "Antigravity", "Antigravity.exe");
      const err = await shell.openPath(exe);
      if (err) throw new Error("Antigravity bulunamadı: " + err);
      return true;
    }
    const urls: Record<string, string> = {
      claudeUsage: "https://claude.ai/settings/usage",
      claudeRoutines: "https://claude.ai/code/routines",
      github: "https://github.com/soyleremo3",
    };
    if (!urls[which]) throw new Error("Bilinmeyen bağlantı");
    openExternalSafe(urls[which]);
    return true;
  });
  // Yonetici tusu: buluttaki yonetici rutinini hemen baslatir (en fazla 5 is). Anahtar arayuze hic donmez.
  handle("manager:status", () => manager.status(agentsCfg()));
  handle("manager:saveToken", (token: string) => manager.saveToken(String(token ?? "")));
  handle("manager:clearToken", () => manager.clearToken());
  handle("manager:run", () => {
    if (agents.isRunning("manager")) throw new Error("Yönetici şu an bu PC'de çalışıyor; bulutta ikinci bir yönetici başlatılmadı.");
    return manager.fire(agentsCfg(), () => background());
  });
  // Asil tus: yonetici bu PC'de (claude -p, Opus) calisir; Claude ajanlarini burada sirayla calistirir.
  handle("manager:runLocal", async () => {
    const cfg = agentsCfg();
    const st = await manager.status(cfg);
    if (st.phase === "running" || st.phase === "starting") throw new Error("Yönetici şu an bulutta çalışıyor; bitince yeniden başlatabilirsin.");
    await background(); // once bu PC'deki Antigravity sonuclari gitsin, bulut insin
    return agents.startManager(cfg, (e) => {
      win?.webContents.send("agents:event", e);
      if (e.kind === "end") setTimeout(() => void background(), 2_000);
    });
  });
  // Gun ozeti: secilen gunde ne yapildi (gercek kayitlardan)
  handle("hub:day", (day: string) => daily.daySummary(agentsCfg(), String(day ?? "")));
  // Antigravity "simdi calistir": Atolye yalniz istek dosyasi yazar; isi Antigravity'nin kendi zamanlayicisi baslatir.
  handle("hub:bridgeStatus", () => agyBridge.bridgeStatus(agents.requireRepo(agentsCfg())));
  handle("hub:bridgeInstall", async () => {
    const repo = agents.requireRepo(agentsCfg());
    await agyBridge.installBridge(repo);
    return agyBridge.bridgeStatus(repo);
  });
  handle("hub:agyNow", (which: string) => agyBridge.requestRun(agents.requireRepo(agentsCfg()), String(which)));
  handle("hub:openUrl", (url: string) => {
    if (!/^https:\/\/(github\.com\/soyleremo3\/|claude\.ai\/code\/[A-Za-z0-9_-]+$)/.test(String(url))) throw new Error("Yalnız GitHub ve Claude oturum bağlantıları");
    openExternalSafe(String(url));
    return true;
  });
  handle("agents:correctDecision", (name: string, from: string, decision: string, note: string) => agents.correctDecision(agentsCfg(), String(name), String(from), String(decision), String(note ?? "")));
  handle("agents:decide", (name: string, decision: "approved" | "rejected" | "revise", note: string) => agents.decide(agentsCfg(), String(name), decision, String(note ?? "")));
  handle("agents:newTask", (title: string, body: string, forWho: "claude" | "agy") => agents.newTask(agentsCfg(), String(title), String(body ?? ""), forWho));
  handle("agents:note", (text: string, roles: string) => agents.ownerNote(agentsCfg(), String(text), String(roles ?? "")));
  handle("agents:run", async (role: string, task: string) => video.isVideoRole(String(role))
    ? `mesaj:${await videoTick(true)}`
    : agents.startRun(agentsCfg(), String(role), String(task ?? ""), (e) => {
      win?.webContents.send("agents:event", e);
      if (e.kind === "end") setTimeout(() => void background(), 2_000);
    }));
  handle("agents:runs", () => agents.listRuns(agentsCfg()));
  handle("agents:stop", () => agents.stopRun());
  handle("video:open", async (name: string) => {
    const f = video.filmOf(agents.requireRepo(agentsCfg()), String(name ?? ""));
    if (!f) throw new Error("Film bu bilgisayarda bulunamadı.");
    const err = await shell.openPath(f);
    if (err) throw new Error("Film açılamadı: " + err);
    return true;
  });

  // ---------------------------------------------------------------- terminal
  handle("term:profiles", () => terminal.profiles());
  // projeler: uygulama reposu en basta (varsayilan), sonra eklenenler, Masaustundeki git repolari, kasa, ev
  const termDirs = () => {
    const c = agentsCfg();
    const list: { id: string; name: string; path: string; group: string; removable?: boolean }[] = [];
    const seen = new Set<string>();
    const add = (id: string, name: string, p: string, group: string, removable = false) => {
      if (!p) return;
      const key = path.resolve(p).toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      list.push({ id, name, path: p, group, ...(removable ? { removable } : {}) });
    };
    if (c.appPath) add("app", `Uygulama (${path.basename(c.appPath)})`, c.appPath, "Projelerim");
    for (const p of settings.termProjects ?? []) add(`p:${p}`, path.basename(p), p, "Projelerim", true);
    if (c.repoPath) add("agents", "Ajan reposu", c.repoPath, "Projelerim");
    for (const p of terminal.findProjects(app.getPath("home"))) {
      const parent = path.dirname(p);
      const onDesk = parent === path.join(app.getPath("home"), "Desktop");
      add(`p:${p}`, onDesk ? path.basename(p) : `${path.basename(p)}  ·  ${path.basename(parent)}`, p, "Masaüstündeki repolar");
    }
    add("vault", `Kasa (${path.basename(requireVault().root)})`, requireVault().root, "Diğer");
    add("home", "Kullanıcı klasörü", app.getPath("home"), "Diğer");
    return list;
  };
  handle("term:dirs", () => termDirs());
  handle("term:addDir", async () => {
    const res = await dialog.showOpenDialog(win!, { title: "Terminal için proje klasörü seç", properties: ["openDirectory"] });
    const p = res.canceled ? "" : (res.filePaths[0] ?? "");
    if (p) {
      settings.termProjects = [p, ...(settings.termProjects ?? []).filter((x) => x !== p)].slice(0, 20);
      saveSettingsSoon();
    }
    return { dirs: termDirs(), added: p ? `p:${p}` : "" };
  });
  handle("term:removeDir", (p: string) => {
    settings.termProjects = (settings.termProjects ?? []).filter((x) => x !== String(p));
    saveSettingsSoon();
    return termDirs();
  });
  handle("term:create", (profile: string, cwd: string, cols: number, rows: number) =>
    terminal.create(String(profile), String(cwd ?? ""), Number(cols), Number(rows),
      (id, data) => win?.webContents.send("term:data", id, data),
      (id, code) => win?.webContents.send("term:exit", id, code)));
  handle("term:write", (id: number, data: string) => terminal.write(Number(id), String(data)));
  handle("term:resize", (id: number, cols: number, rows: number) => terminal.resize(Number(id), Number(cols), Number(rows)));
  handle("term:kill", (id: number) => terminal.kill(Number(id)));

  // ---------------------------------------------------------------- not asistani
  handle("assistant:ask", (question: string, scope: "notes" | "vault", model: string) => {
    const root = requireVault().root;
    const dir = scope === "notes" ? path.join(root, "Notlarım") : root;
    return assistant.ask(String(question), dir, scope === "notes" ? "Notlarım klasörü" : "tüm kasa", String(model), (e) => win?.webContents.send("assistant:event", e));
  });
  handle("assistant:stop", () => assistant.stop());

  handle("export:html", async (html: string, name: string) => {
    const res = await dialog.showSaveDialog(win!, {
      title: "HTML olarak dışa aktar",
      defaultPath: `${safeName(name)}.html`,
      filters: [{ name: "HTML", extensions: ["html"] }],
    });
    if (res.canceled || !res.filePath) return false;
    await fs.writeFile(res.filePath, String(html), "utf8");
    return true;
  });
  handle("export:pdf", async (html: string, name: string) => {
    const res = await dialog.showSaveDialog(win!, {
      title: "PDF olarak dışa aktar",
      defaultPath: `${safeName(name)}.pdf`,
      filters: [{ name: "PDF", extensions: ["pdf"] }],
    });
    if (res.canceled || !res.filePath) return false;
    const printer = new BrowserWindow({
      show: false,
      webPreferences: { sandbox: true, contextIsolation: true, javascript: false },
    });
    try {
      const tmp = path.join(app.getPath("temp"), `atolye-export-${Date.now()}.html`);
      await fs.writeFile(tmp, String(html), "utf8");
      await printer.loadFile(tmp);
      const pdf = await printer.webContents.printToPDF({ printBackground: true, pageSize: "A4", margins: { top: 0.6, bottom: 0.6, left: 0.6, right: 0.6 } });
      await fs.writeFile(res.filePath, pdf);
      await fs.rm(tmp, { force: true });
    } finally {
      printer.destroy();
    }
    return true;
  });
}

// ------------------------------------------------------------------ HTTP istemcisi (sadece kullanici "Gonder"e basinca)
type HttpRequest = { method: string; url: string; headers: Record<string, string>; body?: string; timeoutMs?: number };
const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);
const MAX_RESPONSE = 5 * 1024 * 1024;

async function sendHttp(req: HttpRequest) {
  const started = Date.now();
  const method = String(req?.method || "GET").toUpperCase();
  if (!METHODS.has(method)) return { error: `Desteklenmeyen yöntem: ${method}`, timeMs: 0 };
  let url: URL;
  try {
    url = new URL(String(req.url || "").trim());
  } catch {
    return { error: "Geçersiz adres (URL)", timeMs: 0 };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return { error: "Sadece http ve https adresleri desteklenir", timeMs: 0 };
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(req.headers || {})) {
    if (typeof k === "string" && typeof v === "string" && /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(k)) headers[k] = v;
  }
  const body = typeof req.body === "string" && req.body.length && !["GET", "HEAD"].includes(method) ? req.body : undefined;
  if (body && body.length > 20 * 1024 * 1024) return { error: "Gövde çok büyük (20 MB sınırı)", timeMs: 0 };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.min(120_000, Math.max(1_000, Number(req.timeoutMs) || 30_000)));
  try {
    const res = await net.fetch(url.toString(), { method, headers, body, signal: ctrl.signal, redirect: "follow" });
    const chunks: Uint8Array[] = [];
    let size = 0;
    let truncated = false;
    if (res.body) {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_RESPONSE) {
          truncated = true;
          chunks.push(value.subarray(0, value.byteLength - (size - MAX_RESPONSE)));
          await reader.cancel();
          break;
        }
        chunks.push(value);
      }
    }
    const buf = Buffer.concat(chunks);
    const type = res.headers.get("content-type") || "";
    const textual = !type || /text|json|xml|javascript|html|csv|yaml|x-www-form-urlencoded|graphql/i.test(type);
    return {
      status: res.status,
      statusText: res.statusText,
      headers: [...res.headers.entries()],
      contentType: type,
      size,
      truncated,
      timeMs: Date.now() - started,
      body: textual ? buf.toString("utf8") : `(${buf.length.toLocaleString("tr")} bayt ikili veri — ${type})`,
    };
  } catch (e) {
    const aborted = (e as Error)?.name === "AbortError";
    return { error: aborted ? "Zaman aşımı: sunucu yanıt vermedi" : String((e as Error)?.message || e), timeMs: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

function safeName(name: string): string {
  return String(name || "not").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").slice(0, 120);
}

// ------------------------------------------------------------------ baslangic
async function start(): Promise<void> {
  Menu.setApplicationMenu(null);
  await loadSettings();
  nativeTheme.themeSource = settings.theme;

  protocol.handle(SCHEME, (req) => {
    const url = new URL(req.url);
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
    if (url.host === "app") return serveFile(RENDERER_DIR, rel || "index.html");
    if (url.host === "vault" && vault) {
      try {
        return net.fetch(pathToFileURL(vault.resolve(rel)).toString());
      } catch {
        return new Response("Bad path", { status: 400 });
      }
    }
    return new Response("Not found", { status: 404 });
  });

  const first = !settings.vaultPath;
  const dir = settings.vaultPath || process.env.ATOLYE_VAULT || path.join(app.getPath("documents"), "Atölye");
  try {
    await openVault(dir, first);
  } catch {
    await openVault(path.join(app.getPath("documents"), "Atölye"), true);
  }
  registerIpc();
  createWindow();
  applyLoginItem();

  nativeTheme.on("updated", () => win?.webContents.send("theme:changed", nativeTheme.shouldUseDarkColors));
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", () => {
    terminal.killAll();
    vault?.unwatch();
    void saveSettingsNow();
  });
}

/** Bilgisayar acilinca Atolye arka planda (simge durumunda) baslasin: otomatik esitleme hep calissin. */
function applyLoginItem(): void {
  if (!app.isPackaged || process.env.ATOLYE_SMOKE || process.env.ATOLYE_USER_DATA) return;
  app.setLoginItemSettings({ openAtLogin: settings.openAtLogin !== false, args: ["--atolye-startup"] });
}

// Disaridan gelen tum web iceriklerinde ek koruma
app.on("web-contents-created", (_e, contents) => {
  contents.on("will-attach-webview", (e) => e.preventDefault());
});
