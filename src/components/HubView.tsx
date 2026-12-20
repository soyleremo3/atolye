/**
 * Merkez: sahibin her seyi tek yerden gordugu ekran.
 * Ust serit (esitleme, ana repo + surum + kontrol, guncellik uyarilari) · 4 departman canli seridi ·
 * Robotlar (aktif, siradaki ve son calisma) · Bekleyen onaylar · Son raporlar (bulut + bu PC) ·
 * GitHub · Aktif repolar (tek tikla "Aktif Yap") · Kullanim & kotalar · Tek tikla Claude Code, Antigravity, Codex.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bot, Building2, Cloud, CloudOff, ExternalLink, FileText, Gauge, GitBranch, Laptop, Loader2, Play, RefreshCw, ShieldCheck, SquareTerminal, TriangleAlert,
} from "lucide-react";
import { api, type AgentsSnapshot, type BridgeStatus, type GhInfo, type LiveRepoInfo, type LiveTruth, type ReportItem, type RobotView, type SyncStatus } from "../api";
import { DEPTS, deptBriefPath, deptOf, type DeptId } from "../lib/departments";
import { requestTerminal } from "../lib/terminalState";
import { ManagerCard } from "./ManagerCard";
import { DayCard } from "./DayCard";
import { NotifyCard } from "./NotifyCard";
import { toast, updateSettings, useStore } from "../store";
import { waitsForOwner } from "../lib/ownerWait";

const when = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  const now = new Date();
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diff = Math.round((day - today) / 86_400_000);
  const hm = d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
  if (diff === 0) return `bugün ${hm}`;
  if (diff === 1) return `yarın ${hm}`;
  if (diff === -1) return `dün ${hm}`;
  return `${d.toLocaleDateString("tr-TR", { weekday: "short", day: "numeric", month: "short" })} ${hm}`;
};

const ago = (iso: string | null | undefined) => {
  if (!iso) return "hiç";
  const ms = Date.now() - Date.parse(iso);
  if (Number.isNaN(ms)) return "—";
  const m = Math.round(ms / 60_000);
  if (m < 1) return "az önce";
  if (m < 60) return `${m} dk önce`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} sa önce` : `${Math.round(h / 24)} gün önce`;
};

/** Yerel kontrol (ci-local) durumu: yesil · eski (+N degisiklik) · kirmizi · yok. */
type GateLike = { ok: boolean; behind?: number } | null | undefined;
function gateView(g: GateLike): { cls: "ok" | "warn" | "bad" | "none"; text: string; title: string } {
  if (!g) return { cls: "none", text: "gate: —", title: "Yerel kontrol (test + tür + lint) bu repoda henüz çalışmadı." };
  if (!g.ok) return { cls: "bad", text: "gate: kırmızı", title: "Son yerel kontrol geçmedi." };
  if (g.behind) return { cls: "warn", text: `gate: eski (+${g.behind})`, title: `Son kontrol geçti ama sonra ${g.behind} değişiklik geldi.` };
  return { cls: "ok", text: "gate: yeşil", title: "Son değişiklikte yerel kontrol geçti." };
}

const KIND_TR: Record<string, string> = { app: "Uygulama", agents: "Ajanlar", social: "Sosyal", assets: "Varlık", tool: "Araç" };
const SEVERITY_TR: Record<string, string> = { high: "kritik", medium: "orta", low: "düşük" };
const baseName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? "";

/** Kalan yuzde cubugu (yoksa kesikli bos cubuk). */
function Meter({ pct, tone, label }: { pct: number | null; tone: "ok" | "warn" | "bad"; label: string }) {
  if (pct === null) return <div className="hub-meter-empty" aria-label={`${label}: bilinmiyor`} />;
  return <progress className={`hub-meter ${tone}`} max={100} value={Math.max(0, Math.min(100, pct))} aria-label={`${label}: %${Math.round(pct)}`} />;
}
const remainTone = (pct: number | null): "ok" | "warn" | "bad" => (pct === null ? "ok" : pct <= 20 ? "bad" : pct <= 45 ? "warn" : "ok");

const errText = (e: unknown) => String((e as Error)?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

type Props = {
  snap: AgentsSnapshot;
  active: boolean;
  onOpen: (title: string, rel: string) => void;
  onDoc: (title: string, text: string) => void;
  onTab: (tab: "approvals" | "reports" | "office" | "board" | "runs") => void;
  /** Departman kartindan dogrudan 3B Ofis'te o departmana odaklanmak icin. */
  onOpenDept?: (id: DeptId) => void;
  syncing: boolean;
  onSync: () => void;
  /** "Aktif Yap": uygulama reposunu degistirir (canli.json'daki kimlikle). */
  onSetApp: (id: string) => Promise<void>;
};

export function HubView({ snap, active, onOpen, onDoc, onTab, onOpenDept, syncing, onSync, onSetApp }: Props) {
  const [robots, setRobots] = useState<RobotView[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [gh, setGh] = useState<GhInfo | null>(null);
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const openAtLogin = useStore((s) => s.settings?.openAtLogin !== false);

  const [bridge, setBridge] = useState<BridgeStatus | null>(null);
  const [truth, setTruth] = useState<LiveTruth | null>(null);
  const [truthBusy, setTruthBusy] = useState(false);
  const [editSvc, setEditSvc] = useState<string | null>(null);
  const [editPct, setEditPct] = useState("");
  const [ask, setAsk] = useState<string | null>(null);
  const [switching, setSwitching] = useState<string | null>(null);
  const reposRef = useRef<HTMLElement>(null);

  const load = useCallback(async (forceGh = false) => {
    const [r, rep, st, br, tr] = await Promise.all([
      api.hub.robots().catch(() => []),
      api.hub.reports().catch(() => []),
      api.hub.status().catch(() => null),
      api.hub.bridgeStatus().catch(() => null),
      api.hub.truth(false).catch(() => null),
    ]);
    setRobots(r);
    setBridge(br);
    setReports(rep);
    if (st) setStatus(st);
    if (tr) setTruth(tr);
    setGh(await api.hub.github(forceGh).catch((e) => ({ ok: false, error: errText(e), issues: [], release: null, gate: null })));
  }, []);

  const refreshTruth = async () => {
    setTruthBusy(true);
    try {
      setTruth(await api.hub.truth(true));
      toast("Canlı durum ve kotalar tarandı.");
    } catch (e) {
      toast(errText(e), "error");
    } finally {
      setTruthBusy(false);
    }
  };

  const saveUsagePct = async (svc: string) => {
    const raw = editPct.trim();
    const num = raw === "" ? null : Number(raw);
    if (num !== null && (Number.isNaN(num) || num < 0 || num > 100)) {
      toast("0 ile 100 arasında bir yüzde gir.", "error");
      return;
    }
    try {
      setTruth(await api.hub.saveUsage(svc, num, ""));
      setEditSvc(null);
      setEditPct("");
      toast("Kota bilgisi kaydedildi.");
    } catch (e) {
      toast(errText(e), "error");
    }
  };

  // Ilk acilista ve aktif uygulama reposu degisince yukle (20 sn'lik snap dongusuyle gereksiz 6 IPC tetikleme)
  useEffect(() => {
    void load();
  }, [load, snap.appPath]);
  useEffect(() => api.hub.onSynced((s) => {
    setStatus(s);
    void load();
  }), [load]);
  // ekran acikken saatler ve canli robot durumu tazelensin
  const hasLiveJob = robots.some((r) => r.live?.state === "running") || (!!bridge?.request && bridge.result?.id !== bridge.request.id);
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => void load(), hasLiveJob ? 15_000 : 60_000);
    return () => window.clearInterval(t);
  }, [active, load, hasLiveJob]);

  const run = (p: Promise<unknown>) => void p.catch((e) => toast(errText(e), "error"));
  // Antigravity "simdi": Atolye yalniz istek birakir, Antigravity'nin kendi zamanlayicisi en gec 1 dk icinde baslatir
  const agyNow = async (which: string) => {
    setAsk(null);
    try {
      setBridge(await api.hub.agyNow(which));
      toast("Antigravity'ye iletildi; 1–2 dakika içinde kendisi başlatır.");
    } catch (e) {
      toast(errText(e), "error");
    }
  };
  const waiting = (sc?: string) => !!sc && bridge?.request?.which === sc && bridge.result?.id !== bridge.request.id && Date.now() - new Date(bridge.request.at).getTime() < 10 * 60_000;
  const bridgeError = (sc?: string) => (sc && bridge?.result && !bridge.result.ok && bridge.result.which === sc && Date.now() - new Date(bridge.result.at).getTime() < 60 * 60_000 ? bridge.result.error : null);
  // ajan sayisi: Claude rolleri + calisan Antigravity otomasyonlari (rol eslemesi cift sayilmasin)
  const agyRunning = robots.filter((r) => r.id !== "manager" && r.where === "pc" && r.live?.state === "running");
  const claudeWorking = snap.roles.filter((r) => r.live?.state === "working" && r.live.source !== "antigravity");
  // yonetici calisiyor ama durum dosyasini henuz yazmadiysa da say
  const mgrOnly = robots.some((r) => r.id === "manager" && r.live?.state === "running") && !claudeWorking.some((r) => r.id === "manager") ? 1 : 0;
  // video ekibi hem rol hem robot olarak gorunur: bir kez say
  const videoTwice = agyRunning.some((r) => r.id === "video") && claudeWorking.some((r) => ["video", "senarist", "video-denetci"].includes(r.id)) ? 1 : 0;
  const working = { length: claudeWorking.length + agyRunning.length + mgrOnly - videoTwice };
  const pending = snap.approvals.pending;
  // GitHub CI ucretsiz planda kapali; kontrol bilgisayarda/bulutta scripts/ci-local.mjs ile yapilir
  const gate = gh?.gate ?? null;
  const gateBad = !!gate && !gate.ok;
  const gateTitle = !gate ? "Uygulamanın kontrolü (node scripts/ci-local.mjs) bu bilgisayarda henüz çalışmadı." : `Son kontrol: ${gate.commit}${gate.behind ? ` · sonra ${gate.behind} değişiklik geldi (yönetici kendi kontrolünü yapar)` : ""}${gate.ok ? "" : `
Kalan adım: ${gate.step}`}`;
  // Eşitleme: arka planda 3 dk'da bir; 12 dk'dır yenilenmediyse takılmış demektir. "N yabancı dosya kayıt dışı" uyarısı
  // (başka bir oturum ajan klasöründe dosya düzenliyor) başarılı eşitlemede de görünsün.
  const foreign = /(\d+) yabancı dosya kayıt dışı/.exec(status?.agents.text ?? "")?.[0] ?? "";
  const syncStale = !!status && Date.now() - Date.parse(status.at) > 12 * 60_000;
  const syncWarn = !!status && (!status.agents.ok || syncStale || !!foreign);
  const pendingReports = reports.filter((r) => r.pending).length;
  const staleItems = truth?.canli?.staleItems ?? [];
  const highStale = staleItems.filter((s) => s.severity === "high").length;
  const liveRepos = (truth?.canli?.repos ?? []).filter((r) => r.isGit);
  const usageSvcs = truth?.usage?.services ?? null;
  // secili (aktif) uygulama reposu: Atolye ayarindaki klasor; ANA = canli taramanin onerdigi
  const primaryId = truth?.canli?.primaryApp?.id ?? null;
  const activeDir = baseName(snap.appPath);
  const isActiveRepo = (r: LiveRepoInfo) => !!activeDir && baseName(r.relPath).toLowerCase() === activeDir.toLowerCase();
  const activeRepo = liveRepos.find(isActiveRepo) ?? null;
  const activeAppName = activeRepo?.id || activeDir || primaryId || "uygulama";
  const activeTag = gh?.release?.tag || activeRepo?.latestTag || "";
  // yerel kontrol: GitHub kartindaki (aktif repo, guncel) yoksa canli taramadaki
  const activeGate = gateView(gate ?? activeRepo?.gate ?? null);
  const notOnPrimary = !!primaryId && !!activeRepo && activeRepo.id !== primaryId;

  // 4 departman canli seridi: rol sayisi, su an calisan, son 24 saatte calisan, en son is
  const depts = useMemo(() => {
    const now = Date.now();
    return DEPTS.map((d) => {
      const roles = snap.roles.filter((r) => deptOf(r) === d.id);
      const working = roles.filter((r) => r.live?.state === "working");
      const recent = roles.filter((r) => r.live?.lastRun && now - (Date.parse(r.live.lastRun) || 0) < 24 * 60 * 60_000);
      const last = [...roles].filter((r) => r.live?.lastRun).sort((a, b) => (Date.parse(b.live!.lastRun!) || 0) - (Date.parse(a.live!.lastRun!) || 0))[0] ?? null;
      const blocked = roles.filter((r) => (r.live?.state === "blocked" && !waitsForOwner(r.live)) || r.live?.state === "failed").length;
      return { dept: d, total: roles.length, working, recent: recent.length, last, blocked };
    });
  }, [snap.roles]);

  const makeActive = async (id: string) => {
    setSwitching(id);
    try {
      await onSetApp(id);
      await load(true);
    } finally {
      setSwitching(null);
    }
  };

  return (
    <div className="hub">
      {/* --- ust ozet: tek bakista durum */}
      <section className="hub-strip">
        <div className={`hub-pill ${syncWarn ? "warn" : "ok"}`} title={status ? `Ajanlar: ${status.agents.text}${status.app ? `\nUygulama: ${status.app.text}` : ""}` : ""}>
          {syncWarn ? <CloudOff size={15} /> : <Cloud size={15} />}
          <span>{!status ? "Eşitleme bekleniyor" : !status.agents.ok ? `Eşitlenemedi (${when(status.at)}) · yeniden denenecek` : syncStale ? `Eşitleme gecikti (son: ${when(status.at)})` : foreign ? `Eşitlendi ${when(status.at)} · ${foreign}` : `Eşitlendi ${when(status.at)}`}</span>
          <button className="btn small" onClick={onSync} disabled={syncing}>{syncing ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />} Şimdi</button>
        </div>
        <button className={`hub-pill ${working.length ? "live" : "ok"}`} onClick={() => onTab("office")}>
          <Bot size={15} /> {working.length ? `${working.length} ajan çalışıyor` : "Sistem aktif · ajanlar hazır"}
        </button>
        <button className={`hub-pill ${pending.length ? "warn" : "ok"}`} onClick={() => onTab("approvals")}>
          <ShieldCheck size={15} /> {pending.length ? `${pending.length} onay bekliyor` : "Bekleyen onay yok"}
        </button>
        <button
          className={`hub-pill hub-pill-repo ${activeGate.cls === "bad" ? "bad" : activeGate.cls === "warn" || notOnPrimary ? "warn" : "ok"}`}
          onClick={() => (gh?.release ? run(api.hub.openUrl(gh.release.url)) : reposRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }))}
          title={`${gateTitle}${notOnPrimary ? `\nCanlı taramaya göre ana repo: ${primaryId}` : ""}`}
        >
          <GitBranch size={15} />
          {activeRepo?.id === primaryId && primaryId ? <span className="hub-badge-ana">ANA</span> : null}
          <b>{activeAppName}</b>
          {activeTag && <span className="muted">{activeTag}</span>}
          <span className={`hub-gate ${activeGate.cls}`} title={activeGate.title}>{activeGate.text}</span>
          {notOnPrimary && <span className="hub-tag warn">ana: {primaryId}</span>}
        </button>
        <button
          className={`hub-pill ${highStale ? "bad" : staleItems.length ? "warn" : "ok"}`}
          onClick={() => reposRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
          title={staleItems.map((s) => `• ${s.message}`).join("\n") || "Güncellik uyarısı yok"}
        >
          <TriangleAlert size={15} /> {staleItems.length ? `${staleItems.length} güncellik uyarısı${highStale ? ` · ${highStale} kritik` : ""}` : "Her şey güncel"}
        </button>
      </section>

      {/* --- 4 departman canli seridi */}
      <section className="hub-depts" aria-label="Departmanlar">
        {depts.map(({ dept, total, working, recent, last, blocked }) => (
          <article key={dept.id} className={`hub-dept dept-${dept.id}${working.length ? " is-live" : ""}`}>
            <header>
              <i className="hub-dept-dot" />
              <b>{dept.short}</b>
              <span className="muted small">{total} rol</span>
            </header>
            <div className="hub-dept-stats">
              <span className={working.length ? "live" : undefined}><b>{working.length}</b> çalışıyor</span>
              <span><b>{recent}</b> son 24 saatte</span>
              {blocked > 0 && <span className="bad"><b>{blocked}</b> takıldı</span>}
            </div>
            <div className="hub-dept-last muted small" title={last?.live?.did ?? ""}>
              {working.length ? `Şu an: ${working.map((r) => r.ad ?? r.name).slice(0, 2).join(", ")}` : last ? `Son: ${last.ad ?? last.name} · ${ago(last.live?.lastRun)}` : "Henüz iş kaydı yok"}
            </div>
            <div className="hub-dept-actions">
              <button className="btn small hub-dept-brief" onClick={() => onOpen(`${dept.title} · Departman Özeti`, deptBriefPath(dept.id as DeptId))}>
                <Building2 size={12} /> Özet
              </button>
              {onOpenDept && (
                <button className="btn small hub-dept-go" title={`${dept.short} departmanını 3B Ofis'te göster`} onClick={() => onOpenDept(dept.id as DeptId)}>
                  <Bot size={12} /> Ofiste Gör
                </button>
              )}
            </div>
          </article>
        ))}
      </section>

      <ManagerCard active={active} onAfterRun={() => void load()} onWatch={() => onTab("runs")} />

      <DayCard active={active} onOpen={onOpen} />

      <NotifyCard active={active} />

      <div className="hub-grid">
        {/* --- robotlar */}
        <section className="hub-card hub-robots">
          <h3><Bot size={16} /> Robotlar <span className="muted">hepsi aktif</span></h3>
          <table>
            <thead>
              <tr><th>Robot</th><th>Nerede</th><th>Sıradaki</th><th>Son çalışma</th></tr>
            </thead>
            <tbody>
              {robots.map((r) => (
                <tr key={r.id} className={r.live?.state === "running" ? "hub-running" : undefined} title={`${r.what}\nModel: ${r.model}${r.live?.model ? `\nSon çalışmada kullanılan model: ${r.live.model}` : ""}`}>
                  <td>
                    <i className={`hub-dot ${r.live?.state === "running" ? "live" : r.live?.state === "failed" ? "bad" : "on"}`} /> <b>{r.ad}</b>
                    {r.live?.state === "running" && <span className="hub-tag live">Şu an çalışıyor · {r.live.note}</span>}
                    {r.live?.state === "failed" && <span className="hub-tag bad" title={`Başladı: ${when(r.live.started)}`}>Son çalışma: {r.live.note}</span>}
                    {r.live?.state !== "running" && waiting(r.sidecar) && <span className="hub-tag live">Antigravity'ye iletildi · 1–2 dk içinde başlar</span>}
                    {r.live?.state !== "running" && !waiting(r.sidecar) && bridgeError(r.sidecar) && <span className="hub-tag bad">{bridgeError(r.sidecar)}</span>}
                    <div className="muted small">{r.what}</div>
                  </td>
                  <td>{r.where === "cloud" ? <span className="hub-tag cloud"><Cloud size={12} /> Bulut</span> : <span className="hub-tag pc"><Laptop size={12} /> Bu PC</span>}</td>
                  <td>
                    {r.cron === "0 4 1 1 *" ? <span className="muted small">iş gelince</span> : when(r.next)}
                    {r.sidecar && bridge?.installed && bridge.enabled && r.live?.state !== "running" && !waiting(r.sidecar) && (
                      ask === r.sidecar ? (
                        <span className="hub-now-ask"> Şimdi başlasın mı? <button className="btn small primary" onClick={() => void agyNow(r.sidecar!)}>Evet</button> <button className="btn small" onClick={() => setAsk(null)}>Hayır</button></span>
                      ) : (
                        <button className="btn small hub-now" title="Antigravity bu işi şimdi kendisi başlatır (kendi kotası)" onClick={() => setAsk(r.sidecar!)}><Play size={12} /> Şimdi</button>
                      )
                    )}
                  </td>
                  <td className="muted">{when(r.last)}</td>
                </tr>
              ))}
              <tr title="Atölye açıkken 3 dakikada bir">
                <td><i className="hub-dot on" /> <b>Atölye otomatik eşitleme</b><div className="muted small">Antigravity sonuçlarını buluta gönderir, buluttakini bu PC'ye indirir</div></td>
                <td><span className="hub-tag pc"><Laptop size={12} /> Bu PC</span></td>
                <td>3 dk'da bir</td>
                <td className="muted">{when(status?.at ?? null)}</td>
              </tr>
            </tbody>
          </table>
          <div className="hub-sync">
            <div className={status && (!status.agents.ok || foreign) ? "hub-sync-warn" : undefined}><b>Ajan klasörü:</b> {status?.agents.text ?? "—"}</div>
            <div><b>Uygulama ({activeAppName}):</b> {status?.app?.text ?? "—"}</div>
            <div className="hub-bridge">
              <b>Antigravity'yi buradan başlatma:</b>{" "}
              {!bridge ? "—" : !bridge.installed ? (
                <>kurulu değil · <button className="btn small" onClick={() => run(api.hub.bridgeInstall().then((b) => { setBridge(b); toast("Köprü kuruldu. Şimdi Antigravity → Automations → Paused → 'Atölye: şimdi çalıştır' → aç."); }))}>Köprüyü kur</button></>
              ) : !bridge.enabled ? (
                <>kuruldu, Antigravity'de açılmayı bekliyor: Antigravity → <b>Automations</b> → <b>Paused</b> → <b>Atölye: şimdi çalıştır</b> → aç · <button className="btn small" onClick={() => run(api.hub.openApp("antigravity"))}>Antigravity'yi aç</button></>
              ) : (
                <>açık · Antigravity işlerinin yanındaki <b>Şimdi</b> düğmesi (Antigravity açık olmalı). Ya da Antigravity'de <b>Run Now</b>.</>
              )}
            </div>
            <label className="hub-check">
              <input type="checkbox" checked={openAtLogin} onChange={(e) => void updateSettings({ openAtLogin: e.target.checked })} />
              Bilgisayar açılınca Atölye arka planda başlasın (eşitleme hep çalışsın)
            </label>
          </div>
        </section>

        {/* --- tek tikla araclar */}
        <section className="hub-card hub-launch">
          <h3><SquareTerminal size={16} /> Çalış</h3>
          <p className="muted small">Uygulama projesinde ({activeAppName}) açılır; terminal Atölye'nin altında.</p>
          <div className="hub-buttons">
            <button className="btn" onClick={() => requestTerminal("claude", "app")}><Bot size={14} /> Claude Code</button>
            <button className="btn" onClick={() => requestTerminal("codex", "app")}><SquareTerminal size={14} /> Codex</button>
            <button className="btn" onClick={() => requestTerminal("agy", "app")}><SquareTerminal size={14} /> Antigravity (terminal)</button>
            <button className="btn" onClick={() => run(api.hub.openApp("antigravity"))}><ExternalLink size={14} /> Antigravity uygulaması</button>
            <button className="btn" onClick={() => requestTerminal("claude", "agents")}><Bot size={14} /> Claude Code · ajan klasörü</button>
            <button className="btn" onClick={() => requestTerminal("powershell", "app")}><SquareTerminal size={14} /> PowerShell</button>
          </div>
          <h4><Gauge size={14} /> Limitler</h4>
          <div className="hub-buttons">
            <button className="btn" onClick={() => run(api.hub.openApp("claudeUsage"))}><ExternalLink size={14} /> Claude kullanımı</button>
            <button className="btn" onClick={() => run(api.hub.openApp("claudeRoutines"))}><ExternalLink size={14} /> Claude bulut robotları</button>
            <button className="btn" onClick={() => run(api.hub.openApp("antigravity"))} title="Antigravity'de model menüsü → View Usage"><ExternalLink size={14} /> Antigravity kullanımı</button>
          </div>
          <p className="muted small">Antigravity'de Gemini ile Claude/GPT'nin limiti ayrıdır (model menüsü → View Usage). Ücretli kredi kapalı kalmalı: Ayarlar → Models → AI Credit Overages: Never.</p>
        </section>

        {/* --- raporlar */}
        <section className="hub-card hub-reports">
          <h3>
            <FileText size={16} /> Son raporlar
            {pendingReports > 0 && <span className="hub-tag pc">{pendingReports} buluta gönderiliyor</span>}
            <button className="btn small hub-more" onClick={() => onTab("reports")}>Tümü</button>
          </h3>
          <ul className="hub-list">
            {reports.slice(0, 8).map((r) => (
              <li key={r.rel}>
                <button onClick={() => onOpen(`${r.kind} · ${r.title}`, r.rel)}>
                  {r.origin === "cloud" ? <span className="hub-tag cloud"><Cloud size={11} /> Bulut</span> : <span className="hub-tag pc"><Laptop size={11} /> Bu PC</span>}
                  <span className="hub-kind">{r.kind}</span>
                  <span className="hub-name">{r.title}</span>
                  <span className="muted small">{when(r.date)}</span>
                </button>
              </li>
            ))}
            {!reports.length && <li className="muted">Henüz rapor yok.</li>}
          </ul>
        </section>

        {/* --- github */}
        <section className="hub-card hub-gh">
          <h3>
            <GitBranch size={16} /> GitHub
            <button className="btn small hub-more" onClick={() => void load(true)} title="Yenile"><RefreshCw size={13} /></button>
          </h3>
          {!gh && <p className="muted"><Loader2 size={13} className="spin" /> GitHub okunuyor…</p>}
          {gh && !gh.ok && <div className="ag-error"><TriangleAlert size={14} /> {gh.error}</div>}
          {gh?.issues.length ? (
            <ul className="hub-list">
              {gh.issues.map((i) => (
                <li key={`${i.repo}${i.number}`}>
                  <button onClick={() => run(api.hub.issue(i.repo, i.number).then((t) => onDoc(`${i.repo === "app" ? "Uygulama" : "Ajanlar"} #${i.number}`, t)))}>
                    <span className="hub-tag cloud">#{i.number}</span>
                    <span className="hub-name">{i.title}</span>
                    <span className="muted small">{when(i.updatedAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            gh?.ok && <p className="muted">Açık issue yok.</p>
          )}
          {gate && (
            <p className={`small${gateBad ? " ag-error" : ""}`}>
              <i className={`hub-dot ${gate.ok ? "on" : "bad"}`} /> Son kontrol {gate.ok ? "yeşil" : `kırmızı (${gate.step})`} · {when(gate.at)} · {gate.commit}
              {gate.behind ? <span className="muted"> · sonra {gate.behind} değişiklik</span> : null}
            </p>
          )}
          {gh?.release && (
            <p className="small">
              Son sürüm <button className="link" onClick={() => run(api.hub.openUrl(gh.release!.url))}>{gh.release.tag}</button> · {when(gh.release.date)}
            </p>
          )}
        </section>

        {/* --- canli repolar & guncellik */}
        <section className="hub-card hub-truth" ref={reposRef}>
          <h3>
            <GitBranch size={16} /> Aktif Repolar &amp; Güncellik
            {highStale > 0 && <span className="hub-tag bad">{highStale} kritik</span>}
            <button className="btn small hub-more" onClick={() => onOpen("Canlı Sistem Özeti", "durum/ozet.md")}>Özet</button>
            <button className="btn small" onClick={() => void refreshTruth()} disabled={truthBusy} title="Repoları ve kotaları şimdi tara (yapay zekâ kotası harcamaz)">
              {truthBusy ? <Loader2 size={12} className="spin" /> : <RefreshCw size={12} />} Tara
            </button>
          </h3>
          {liveRepos.length ? (
            <ul className="hub-repos">
              {liveRepos.slice(0, 10).map((r) => {
                const isPrimary = primaryId === r.id;
                const isActive = isActiveRepo(r);
                const g = r.kind === "app" ? gateView(r.id === activeRepo?.id && gate ? gate : r.gate) : null;
                return (
                  <li key={r.id} className={`hub-repo${isActive ? " is-active" : ""}`}>
                    <div className="hub-repo-main">
                      {isPrimary ? <span className="hub-badge-ana" title="Canlı taramaya göre ana uygulama">ANA</span> : <span className="hub-repo-kind">{KIND_TR[r.kind] ?? r.kind}</span>}
                      <b className="hub-repo-name" title={r.label}>{r.id}</b>
                      {r.latestTag && <span className="muted small">{r.latestTag}</span>}
                      {g && <span className={`hub-gate ${g.cls}`} title={g.title}>{g.text}</span>}
                      {r.dirtyCount > 0 && <span className="hub-tag warn" title="Kaydedilmemiş (commit edilmemiş) dosya sayısı">{r.dirtyCount} kaydedilmemiş</span>}
                      {r.dormant && <span className="hub-tag">uykuda</span>}
                    </div>
                    <div className="hub-repo-side">
                      <span className="muted small hub-repo-commit" title={r.lastCommit?.subject ?? ""}>
                        {r.lastCommit ? `${r.lastCommit.hash} · ${when(r.lastCommit.date)}` : "—"}
                      </span>
                      {r.kind === "app" && (isActive ? (
                        <span className="hub-tag live hub-repo-active">Aktif</span>
                      ) : (
                        <button className="btn small" disabled={!!switching} onClick={() => void makeActive(r.id)} title="Atölye'nin çalıştığı uygulama reposunu bununla değiştir">
                          {switching === r.id ? <Loader2 size={12} className="spin" /> : null} Aktif Yap
                        </button>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="muted small">Canlı tarama henüz çalıştırılmadı; "Tara" düğmesine bas.</p>
          )}
          {staleItems.length > 0 && (
            <div className="hub-stale">
              <div className="hub-stale-title">Güncellik uyarıları ({staleItems.length})</div>
              <ul className="hub-stale-list">
                {staleItems.slice(0, 6).map((s, idx) => (
                  <li key={`${s.kind}-${idx}`}>
                    <span className={`hub-tag ${s.severity === "high" ? "bad" : s.severity === "medium" ? "warn" : "pc"}`}>{SEVERITY_TR[s.severity] ?? s.severity}</span>
                    <span>{s.message}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* --- kullanim & kotalar */}
        <section className="hub-card hub-usage">
          <h3>
            <Gauge size={16} /> Kullanım &amp; Kotalar
            <span className="muted small hub-more">{truth?.usage?.updatedAt ? `taranan: ${when(truth.usage.updatedAt)}` : "—"}</span>
          </h3>
          {usageSvcs ? (
            <ul className="hub-quotas">
              {(() => {
                const pctOf = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
                const eas = usageSvcs.eas ?? {};
                const easUsed = pctOf(eas.usedThisMonth);
                const easCap = Number(eas.softCap) || 8;
                const easLeft = easUsed === null ? null : Math.max(0, Math.round(((easCap - easUsed) / easCap) * 100));
                const li = usageSvcs.linkedin ?? {};
                const liDays = pctOf(li.daysRemaining);
                const liTone: "ok" | "warn" | "bad" = liDays === null ? "warn" : liDays <= 5 ? "bad" : liDays <= 14 ? "warn" : "ok";
                const items: { key: string; editable: boolean; title: string; pct: number | null; badge?: { text: string; tone: "ok" | "warn" | "bad" }; reset: string; detail: string; meterTone?: "ok" | "warn" | "bad" }[] = [
                  {
                    key: "claudePro",
                    editable: true,
                    title: "Claude Pro",
                    pct: pctOf(usageSvcs.claudePro?.manualRemainingPct),
                    reset: `Haftalık sıfırlanma: ${when(usageSvcs.claudePro?.weeklyResetAt ?? null)}`,
                    detail: `Son 5 saatte ${usageSvcs.claudePro?.runsLast5h ?? 0} çalışma${usageSvcs.claudePro?.lastLimitHit ? ` · son sınır: ${when(usageSvcs.claudePro.lastLimitHit)}` : ""}`,
                  },
                  {
                    key: "antigravity",
                    editable: true,
                    title: "Antigravity (AI Pro)",
                    pct: pctOf(usageSvcs.antigravity?.manualRemainingPct),
                    reset: "Sıfırlanma: 5 saatlik + haftalık pencere (Gemini ve Claude ayrı)",
                    detail: `${usageSvcs.antigravity?.sidecarCount ?? 0} otomasyon · son çalışma ${when(usageSvcs.antigravity?.lastRunAt ?? null)}`,
                  },
                  {
                    key: "eas",
                    editable: false,
                    title: "Expo EAS (Android)",
                    pct: easLeft,
                    badge: easUsed === null ? undefined : { text: `${easUsed}/${easCap} build`, tone: easUsed >= easCap ? "bad" : easUsed >= easCap - 2 ? "warn" : "ok" },
                    reset: `Yenileme: ${eas.resetAt ? when(eas.resetAt) : "—"}`,
                    detail: easUsed === null ? `Bu ay kullanım bilinmiyor · hedef en fazla ${easCap} (limit ${eas.monthlyLimit ?? 15})` : `Bu ay ${easUsed} build · hedef en fazla ${easCap} (limit ${eas.monthlyLimit ?? 15})`,
                  },
                  {
                    key: "linkedin",
                    editable: false,
                    title: "LinkedIn API",
                    pct: liDays === null ? null : Math.round((Math.min(60, liDays) / 60) * 100),
                    meterTone: liTone,
                    badge: { text: liDays === null ? "bilinmiyor" : `${liDays} gün kaldı`, tone: liTone },
                    reset: `Anahtar bitişi: ${li.tokenExpiresAt ? when(li.tokenExpiresAt) : "—"}`,
                    detail: liDays !== null && liDays <= 14 ? "Yakında yenilenmeli (social-post-studio → anahtar yenile)" : "Paylaşım anahtarı geçerli",
                  },
                  {
                    key: "colab",
                    editable: true,
                    title: "Colab / Drive / Flow",
                    pct: pctOf(usageSvcs.colab?.manualRemainingPct),
                    reset: "Sıfırlanma: Google'ın kendi penceresi",
                    detail: usageSvcs.colab?.manualUpdatedAt ? `Elle güncellendi: ${when(usageSvcs.colab.manualUpdatedAt)}` : "Elle takip",
                  },
                ];
                return items.map((item) => (
                  <li key={item.key} className="hub-quota">
                    <div className="hub-quota-head">
                      <b>{item.title}</b>
                      {item.badge ? (
                        <span className={`hub-quota-badge ${item.badge.tone}`}>{item.badge.text}</span>
                      ) : item.pct !== null ? (
                        <span className={`hub-quota-badge ${remainTone(item.pct)}`}>%{item.pct} kalan</span>
                      ) : (
                        <span className="hub-quota-badge none">% bilinmiyor</span>
                      )}
                      {item.editable && (
                        editSvc === item.key ? (
                          <span className="hub-pct-edit">
                            <input
                              className="hub-pct-input"
                              type="number"
                              min={0}
                              max={100}
                              value={editPct}
                              onChange={(e) => setEditPct(e.target.value)}
                              onKeyDown={(e) => { if (e.key === "Enter") void saveUsagePct(item.key); if (e.key === "Escape") setEditSvc(null); }}
                              placeholder="%"
                              aria-label={`${item.title} kalan yüzde`}
                              autoFocus
                            />
                            <button className="btn small primary" onClick={() => void saveUsagePct(item.key)}>Kaydet</button>
                            <button className="btn small" onClick={() => setEditSvc(null)}>İptal</button>
                          </span>
                        ) : (
                          <button className="btn small hub-pct-btn" onClick={() => { setEditSvc(item.key); setEditPct(item.pct !== null ? String(item.pct) : ""); }}>
                            % Güncelle
                          </button>
                        )
                      )}
                    </div>
                    <Meter pct={item.pct} tone={item.meterTone ?? remainTone(item.pct)} label={item.title} />
                    <div className="hub-quota-foot muted small">
                      <span>{item.detail}</span>
                      <span>{item.reset}</span>
                    </div>
                  </li>
                ));
              })()}
            </ul>
          ) : (
            <p className="muted small">Kota verisi yok; "Tara" düğmesine bas.</p>
          )}
          {truth?.usage?.zeroSpendPolicy && <p className="muted small hub-quota-note">Sıfır harcama kuralı açık: ücretli kredi ve fazla kullanım kapalı.</p>}
        </section>
      </div>

      {pending.length > 0 && (
        <section className="hub-card hub-approvals">
          <h3><ShieldCheck size={16} /> Onayını bekleyenler</h3>
          <ul className="hub-list">
            {pending.map((a) => (
              <li key={a.name}>
                <button onClick={() => onTab("approvals")}>
                  <span className="hub-tag warn">onay</span>
                  <span className="hub-name">{a.body.match(/^#\s+(.+)$/m)?.[1] ?? a.name}</span>
                  <Play size={12} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
