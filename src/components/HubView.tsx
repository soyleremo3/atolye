/**
 * Merkez: sahibin her seyi tek yerden gordugu ekran.
 * Robotlar (aktif, siradaki ve son calisma) · Eslitleme (bulut <-> bu PC, otomatik) · Bekleyen onaylar ·
 * Son raporlar (bulut + bu PC) · GitHub (haftalik rapor issue'lari, surum, CI) · Tek tikla Claude Code, Antigravity, Codex.
 */
import { useCallback, useEffect, useState } from "react";
import {
  Bot, Cloud, CloudOff, ExternalLink, FileText, Gauge, GitBranch, Laptop, Loader2, Play, RefreshCw, ShieldCheck, SquareTerminal, TriangleAlert,
} from "lucide-react";
import { api, type AgentsSnapshot, type BridgeStatus, type GhInfo, type LiveTruth, type ReportItem, type RobotView, type SyncStatus } from "../api";
import { requestTerminal } from "../lib/terminalState";
import { ManagerCard } from "./ManagerCard";
import { DayCard } from "./DayCard";
import { NotifyCard } from "./NotifyCard";
import { toast, updateSettings, useStore } from "../store";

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

const errText = (e: unknown) => String((e as Error)?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

type Props = {
  snap: AgentsSnapshot;
  active: boolean;
  onOpen: (title: string, rel: string) => void;
  onDoc: (title: string, text: string) => void;
  onTab: (tab: "approvals" | "reports" | "office" | "board" | "runs") => void;
  syncing: boolean;
  onSync: () => void;
};

export function HubView({ snap, active, onOpen, onDoc, onTab, syncing, onSync }: Props) {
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

  useEffect(() => {
    void load();
  }, [load, snap]);
  useEffect(() => api.hub.onSynced((s) => setStatus(s)), []);
  // ekran acikken saatler ve "x dk once" yazilari tazelensin
  useEffect(() => {
    if (!active) return;
    const busy = robots.some((r) => r.live?.state === "running") || (!!bridge?.request && bridge.result?.id !== bridge.request.id);
    const t = window.setInterval(() => void load(), busy ? 15_000 : 60_000);
    return () => window.clearInterval(t);
  }, [active, load, robots, bridge]);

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
  const working = { length: claudeWorking.length + agyRunning.length + mgrOnly };
  const pending = snap.approvals.pending;
  // GitHub CI ucretsiz planda kapali; kontrol bilgisayarda/bulutta scripts/ci-local.mjs ile yapilir
  const gate = gh?.gate ?? null;
  const gateBad = !!gate && !gate.ok;
  const gateText = !gate ? "Kontrol —" : gate.ok ? `Kontrol yeşil · ${when(gate.at)}` : "Kontrol kırmızı";
  const gateTitle = !gate ? "Uygulamanın kontrolü (node scripts/ci-local.mjs) bu bilgisayarda henüz çalışmadı." : `Son kontrol: ${gate.commit}${gate.behind ? ` · sonra ${gate.behind} değişiklik geldi (yönetici kendi kontrolünü yapar)` : ""}${gate.ok ? "" : `
Kalan adım: ${gate.step}`}`;
  const pendingReports = reports.filter((r) => r.pending).length;
  const activeAppName = truth?.canli?.primaryApp?.id || snap.appPath.split(/[\\/]/).filter(Boolean).pop() || "uygulama";
  const staleItems = truth?.canli?.staleItems ?? [];
  const highStale = staleItems.filter((s) => s.severity === "high").length;
  const liveRepos = (truth?.canli?.repos ?? []).filter((r) => r.isGit);
  const usageSvcs = truth?.usage?.services ?? null;

  return (
    <div className="hub">
      {/* --- ust ozet: tek bakista durum */}
      <section className="hub-strip">
        <div className={`hub-pill ${status && !status.agents.ok ? "warn" : "ok"}`} title={status ? `Ajanlar: ${status.agents.text}${status.app ? `\nUygulama: ${status.app.text}` : ""}` : ""}>
          {status && !status.agents.ok ? <CloudOff size={15} /> : <Cloud size={15} />}
          <span>{!status ? "Eşitleme bekleniyor" : status.agents.ok ? `Eşitlendi ${when(status.at)}` : `Eşitlenemedi (${when(status.at)}) · yeniden denenecek`}</span>
          <button className="btn small" onClick={onSync} disabled={syncing}>{syncing ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />} Şimdi</button>
        </div>
        <button className={`hub-pill ${working.length ? "live" : "ok"}`} onClick={() => onTab("office")}>
          <Bot size={15} /> {working.length ? `${working.length} ajan çalışıyor` : "Sistem aktif · ajanlar hazır"}
        </button>
        <button className={`hub-pill ${pending.length ? "warn" : "ok"}`} onClick={() => onTab("approvals")}>
          <ShieldCheck size={15} /> {pending.length ? `${pending.length} onay bekliyor` : "Bekleyen onay yok"}
        </button>
        <button className={`hub-pill ${gateBad ? "bad" : "ok"}`} onClick={() => gh?.release && run(api.hub.openUrl(gh.release.url))} title={gateTitle}>
          <GitBranch size={15} /> {gateText}
          {gh?.release && <span className="muted"> · {gh.release.tag}</span>}
        </button>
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
                    {when(r.next)}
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
            <div><b>Ajan klasörü:</b> {status?.agents.text ?? "—"}</div>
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
        <section className="hub-card hub-truth">
          <h3>
            <GitBranch size={16} /> Aktif Repolar &amp; Güncellik
            {highStale > 0 && <span className="hub-tag bad">{highStale} kritik</span>}
            <button className="btn small hub-more" onClick={() => onOpen("Canlı Sistem Özeti", "durum/ozet.md")}>Özet</button>
            <button className="btn small" onClick={() => void refreshTruth()} disabled={truthBusy} title="0-token canlı tarama">
              {truthBusy ? <Loader2 size={12} className="spin" /> : <RefreshCw size={12} />} Tara
            </button>
          </h3>
          {liveRepos.length ? (
            <ul className="hub-list">
              {liveRepos.slice(0, 8).map((r) => (
                <li key={r.id}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, width: "100%", padding: "4px 6px" }}>
                    <span className={`hub-tag ${truth?.canli?.primaryApp?.id === r.id ? "live" : r.dormant ? "warn" : "pc"}`}>
                      {truth?.canli?.primaryApp?.id === r.id ? "ANA" : r.kind}
                    </span>
                    <b>{r.id}</b>
                    {r.latestTag && <span className="muted small">{r.latestTag}</span>}
                    {r.dirtyCount > 0 && <span className="hub-tag warn">{r.dirtyCount} kirli</span>}
                    <span className="muted small" style={{ marginLeft: "auto" }}>
                      {r.lastCommit ? `${r.lastCommit.hash} · ${when(r.lastCommit.date)}` : "—"}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">Canlı tarama henüz çalıştırılmadı; "Tara" düğmesine bas.</p>
          )}
          {staleItems.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <div className="muted small" style={{ marginBottom: 4 }}><b>Güncellik uyarıları ({staleItems.length}):</b></div>
              <ul className="hub-list">
                {staleItems.slice(0, 5).map((s, idx) => (
                  <li key={`${s.kind}-${idx}`}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "3px 6px", fontSize: 12 }}>
                      <span className={`hub-tag ${s.severity === "high" ? "bad" : s.severity === "medium" ? "warn" : "pc"}`}>{s.severity}</span>
                      <span>{s.message}</span>
                    </div>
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
            <span className="muted small" style={{ marginLeft: "auto" }}>{truth?.usage?.updatedAt ? when(truth.usage.updatedAt) : "—"}</span>
          </h3>
          {usageSvcs ? (
            <ul className="hub-list">
              {[
                {
                  key: "claudePro",
                  editable: true,
                  title: "Claude Pro",
                  detail: `Sıfırlanma: ${when(usageSvcs.claudePro?.weeklyResetAt ?? null)} · Son 5s: ${usageSvcs.claudePro?.runsLast5h ?? 0} koşu`,
                  pct: usageSvcs.claudePro?.manualRemainingPct,
                },
                {
                  key: "antigravity",
                  editable: true,
                  title: "Antigravity (AI Pro)",
                  detail: `${usageSvcs.antigravity?.sidecarCount ?? 0} otomasyon · Son: ${when(usageSvcs.antigravity?.lastRunAt ?? null)}`,
                  pct: usageSvcs.antigravity?.manualRemainingPct,
                },
                {
                  key: "eas",
                  editable: false,
                  title: "Expo EAS (Android)",
                  detail: `Bu ay: ${usageSvcs.eas?.usedThisMonth ?? "?"}/${usageSvcs.eas?.softCap ?? 8} (limit ${usageSvcs.eas?.monthlyLimit ?? 15}) · Yenileme: ${String(usageSvcs.eas?.resetAt ?? "").slice(0, 10)}`,
                  pct: null,
                },
                {
                  key: "linkedin",
                  editable: false,
                  title: "LinkedIn API",
                  detail: usageSvcs.linkedin?.daysRemaining != null ? `${usageSvcs.linkedin.daysRemaining} gün kaldı (${String(usageSvcs.linkedin.tokenExpiresAt ?? "").slice(0, 10)})` : "Bilinmiyor",
                  pct: null,
                },
                {
                  key: "colab",
                  editable: true,
                  title: "Colab / Drive / Flow",
                  detail: usageSvcs.colab?.manualUpdatedAt ? `Güncellendi: ${when(usageSvcs.colab.manualUpdatedAt)}` : "Elle takip",
                  pct: usageSvcs.colab?.manualRemainingPct,
                },
              ].map((item) => (
                <li key={item.key}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, width: "100%", padding: "4px 6px", flexWrap: "wrap" }}>
                    <b>{item.title}</b>
                    {typeof item.pct === "number" && (
                      <span className={`hub-tag ${item.pct <= 20 ? "bad" : item.pct <= 45 ? "warn" : "live"}`}>%{item.pct} kalan</span>
                    )}
                    <span className="muted small">{item.detail}</span>
                    {item.editable && (
                      editSvc === item.key ? (
                        <span style={{ marginLeft: "auto", display: "flex", gap: 4, alignItems: "center" }}>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={editPct}
                            onChange={(e) => setEditPct(e.target.value)}
                            placeholder="%"
                            style={{ width: 52, padding: "2px 4px", fontSize: 12 }}
                          />
                          <button className="btn small primary" onClick={() => void saveUsagePct(item.key)}>Kaydet</button>
                          <button className="btn small" onClick={() => setEditSvc(null)}>İptal</button>
                        </span>
                      ) : (
                        <button
                          className="btn small"
                          style={{ marginLeft: "auto" }}
                          onClick={() => { setEditSvc(item.key); setEditPct(typeof item.pct === "number" ? String(item.pct) : ""); }}
                        >
                          % Güncelle
                        </button>
                      )
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">Kota verisi yok; "Tara" düğmesine bas.</p>
          )}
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
