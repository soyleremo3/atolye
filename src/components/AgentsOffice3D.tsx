/**
 * Ajan ofisi ekrani v4: ortada 3B izometrik kopek ofisi (Gunduz/Gece Studyosu);
 * ustte ekip filtresi + canli sayac + saat; sol ustte gunluk selamlama karti;
 * sagda onaylar (en cok 2 + "+N daha") ve gurultuden arindirilmis canli akis;
 * altta departman + Yan Ekip kamera odak cubugu. Tum veriler mevcut snapshot ve olaylardan gelir.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Building2, CircleAlert, Clock, FileText, GitBranch, Info, Maximize2, Moon, PanelRightClose, PanelRightOpen, Play, Sun, Tags, Volume2, VolumeX, X, ZoomIn } from "lucide-react";
import { api, type AgentRole, type AgentRunEvent, type AgentsSnapshot } from "../api";
import { DogOffice } from "../lib/dogOffice";
import { Office } from "../lib/office/Office";
import { renderDogSoundWav, type DogSoundKind } from "../lib/office/actor/dogAudio";
import { DEFAULT_DOG_SOUND_SETTINGS, sanitizeDogSoundSettings } from "../lib/office/soundSettings";
import type { SavedCameraState } from "../lib/office/camera";
import {
  buildOfficeFeed,
  deriveOfficeCounters,
  istanbulClock,
  istanbulGreeting,
  roleDotColor,
  type FeedRunEventInput,
} from "../lib/office/feed";
import type { OfficeAgent, OfficeFilter, OfficeState, OfficeTheme } from "../lib/office/types";
import { toast, useStore } from "../store";
import { waitsForOwner } from "../lib/ownerWait";
import { DEPTS, deptBriefPath, deptInfo, deptOf, provider, tierOf, type DeptId } from "../lib/departments";

type Props = {
  snap: AgentsSnapshot;
  active: boolean;
  onOpen: (title: string, rel: string) => void;
  onRun: () => void;
  onApprovals: () => void;
  onReports?: () => void;
  onChanged: () => void;
  ago: (iso: string | null | undefined) => string;
  modelLabel: (m: string) => string;
  /** Merkez'deki departman kartindan "Ofiste Gor" ile gelindiyse kamera oraya odaklanir. */
  focusDeptReq?: { id: DeptId; nonce: number } | null;
};

/** Gizli ofisin 3B sahnesi bu sureden sonra kapatilir (bellek geri gelir). */
const RELEASE_AFTER_MS = 30_000;
/** Preserves exact camera view across 30s GPU release and Ofis <-> other tab switches. */
let persistedCameraState: SavedCameraState | null = null;
const STATE_TR: Record<OfficeState, string> = { idle: "Hazır", working: "Çalışıyor", done: "Bitirdi", failed: "Hata", blocked: "Takıldı", planned: "Planlı" };
const short = (s: string) => s.replace(/\s*\(.*\)\s*$/, "").split(/\s+/).slice(0, 3).join(" ");
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const baseName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? "";

/** v2 ("**Özet:**") ve v1 ("**Ne isteniyor:**") onay metinlerinden tek satirlik ozeti cikarir. */
function approvalSummary(body: string): string {
  const m = body.match(/\*\*(?:Özet|Ne isteniyor):\*\*\s*(.+)/);
  if (m?.[1]) return m[1].trim();
  const fallback = body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith("#") && !l.startsWith("---") && !l.startsWith("|"));
  return fallback ? fallback.replace(/\*\*/g, "").trim() : "";
}

export function AgentsOffice3D({ snap, active, onOpen, onRun, onApprovals, onReports, onChanged, ago, modelLabel, focusDeptReq }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const office = useRef<Office | DogOffice | null>(null);
  const useV4 = useStore((s) => s.settings?.officeV4 !== false);
  const dogSounds = useStore((s) => s.settings?.dogSounds);
  const [soundMuted, setSoundMuted] = useState(false);
  const soundEnabled = sanitizeDogSoundSettings(dogSounds, DEFAULT_DOG_SOUND_SETTINGS).enabled;
  const effectiveMuted = soundMuted || !soundEnabled;
  const [selected, setSelected] = useState<string | null>(null);
  const [focusedDept, setFocusedDept] = useState<DeptId | null>(null);
  const [filter, setFilter] = useState<OfficeFilter>("all");
  const [running, setRunning] = useState<{ role: string; tool: string } | null>(null);
  const [runEvents, setRunEvents] = useState<FeedRunEventInput[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [winWidth, setWinWidth] = useState(() => (typeof window !== "undefined" ? window.innerWidth : 1440));
  const [nowTick, setNowTick] = useState(() => Date.now());
  const narrow = winWidth < 1200;
  const compact = winWidth < 1340;
  const [helloOpen, setHelloOpen] = useState<boolean | null>(null);
  const [sideOpen, setSideOpen] = useState<boolean | null>(null);
  const [allLabels, setAllLabels] = useState(true);
  const showHello = helloOpen ?? !narrow;
  const showSide = sideOpen ?? !narrow;
  const rootRef = useRef<HTMLDivElement>(null);

  // Atolye temasina otomatik uyum + istege bagli Gece/Gunduz Studyosu gecisi
  const appDark = useStore((s) => s.settings?.theme === "dark" || (s.settings?.theme !== "light" && s.systemDark));
  const [studioOverride, setStudioOverride] = useState<OfficeTheme | null>(() => {
    try {
      const v = localStorage.getItem("atolye.office.studio");
      return v === "dark" || v === "light" ? v : null;
    } catch {
      return null;
    }
  });
  const studioTheme: OfficeTheme = studioOverride ?? (appDark ? "dark" : "light");
  const toggleStudio = () => {
    const next: OfficeTheme = studioTheme === "dark" ? "light" : "dark";
    setStudioOverride(next);
    try {
      localStorage.setItem("atolye.office.studio", next);
    } catch {
      /* yok sayilir */
    }
  };

  // Window width listener for < 1200px overlay/auto-hide behavior
  useEffect(() => {
    const onResize = () => setWinWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Reset manual side override when crossing the 1200px threshold so narrow auto-hide works reliably
  useEffect(() => {
    if (narrow) setSideOpen(null);
  }, [narrow]);

  // Low-frequency 30 s clock tick for Europe/Istanbul clock & greeting (zero per-frame DOM work)
  useEffect(() => {
    if (!active) return;
    setNowTick(Date.now());
    const id = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [active]);

  // Escape closes focused room / selected detail card and returns to overview
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (selected || focusedDept || (narrow && showSide)) {
        e.preventDefault();
        setSelected(null);
        setFocusedDept(null);
        if (narrow && showSide) setSideOpen(false);
        office.current?.focus(null);
      } else {
        office.current?.focus(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active, selected, focusedDept, narrow, showSide]);

  const cb = useRef({ onApprovals });
  cb.current = { onApprovals };

  const roleMap = useMemo(() => new Map(snap.roles.map((r) => [r.id, r])), [snap.roles]);
  const roleName = (id: string) => {
    if (id === "manager") return "Yönetici";
    const r = roleMap.get(id);
    return r ? short(r.ad ?? r.name) : id || "Yönetici";
  };

  // "Hemen calistir" olaylari: calisan kopek + canli akis kaynagi
  useEffect(() => {
    const roleOf = new Map<string, string>();
    void api.agents.runs().then((r) => {
      for (const item of r) roleOf.set(item.id, item.role);
      const live = r.find((x) => !x.ended);
      if (live) {
        const lastTool = [...live.events].reverse().find((e) => e.kind === "tool")?.text ?? "";
        setRunning({ role: live.role, tool: lastTool });
      }
      const seeded: FeedRunEventInput[] = [];
      for (const run of r.slice(0, 4)) {
        for (const ev of run.events ?? []) {
          if (ev.kind === "start" || ev.kind === "tool" || ev.kind === "end") {
            seeded.push({ role: ev.role || run.role, kind: ev.kind, text: ev.text, at: ev.at });
          }
        }
      }
      if (seeded.length) setRunEvents((prev) => (prev.length ? prev : seeded.slice(-40)));
    });
    return api.agents.onEvent((e: AgentRunEvent) => {
      const push = (role: string) => {
        if (e.kind !== "start" && e.kind !== "tool" && e.kind !== "end") return;
        setRunEvents((prev) => [{ role, kind: e.kind, text: e.text, at: e.at }, ...prev].slice(0, 60));
      };
      if (e.role) roleOf.set(e.runId, e.role);
      if (e.kind === "start") {
        if (e.role) {
          setRunning({ role: e.role, tool: "" });
          push(e.role);
        } else {
          void api.agents.runs().then((r) => {
            const role = r.find((x) => x.id === e.runId)?.role ?? "";
            roleOf.set(e.runId, role);
            setRunning({ role, tool: "" });
            push(role);
          });
        }
      } else if (e.kind === "tool") {
        const role = e.role ?? roleOf.get(e.runId) ?? "";
        setRunning((r) => (r ? { ...r, tool: e.text } : { role, tool: e.text }));
        push(role);
      } else if (e.kind === "end") {
        const role = e.role ?? roleOf.get(e.runId) ?? "";
        setRunning(null);
        push(role);
        onChanged();
      }
    });
  }, [onChanged]);

  const agents = useMemo<OfficeAgent[]>(
    () =>
      snap.roles.map((r) => {
        const live = r.live;
        const tier = tierOf(r);
        const state = (r.status === "planned" ? "planned" : running?.role === r.id ? "working" : live?.state ?? "idle") as OfficeState;
        const doneAgeMs = live?.lastRun ? Date.now() - Date.parse(live.lastRun) : Infinity;
        const mainDoneFresh = state === "done" && Number.isFinite(doneAgeMs) && doneAgeMs <= 24 * 60 * 60_000;
        const line =
          state === "planned" ? "yakında"
          : state === "working" ? `çalışıyor: ${clip(running?.role === r.id && running.tool ? running.tool : live?.did || live?.next || "iş yapıyor", 40)}`
          : state === "blocked" ? (waitsForOwner(live) ? `senin kararını bekliyor: ${clip(live?.blockedOn || "—", 34)}` : `takıldı: ${clip(live?.blockedOn || "—", 40)}`)
          : state === "failed" ? `hata · ${ago(live?.lastRun)}`
          : tier === "side" ? "yönetici iş verince"
          : mainDoneFresh ? `bitti · ${ago(live?.lastRun)}`
          : `boşta · ${live?.lastRun ? `son iş ${ago(live.lastRun)}` : "—"}`;
        return {
          id: r.id,
          number: r.number,
          label: short(r.ad ?? r.name),
          team: r.team,
          department: deptOf(r),
          tier,
          agent: r.agent,
          provider: provider(r.model),
          lead: r.id === "manager",
          state,
          line,
          did: live?.did || undefined,
          next: live?.next || undefined,
          blockedOn: live?.blockedOn || undefined,
          lastRun: live?.lastRun ?? null,
        };
      }),
    [snap.roles, running, ago],
  );

  // Ofis 30 sn gizli kalirsa 3B sahne kapatilir (ekran karti bellegi geri gelir); donunce yeniden kurulur.
  const [alive, setAlive] = useState(active);
  useEffect(() => {
    if (active) {
      setAlive(true);
      return;
    }
    const t = window.setTimeout(() => setAlive(false), RELEASE_AFTER_MS);
    return () => window.clearTimeout(t);
  }, [active]);

  const initialThemeRef = useRef(studioTheme);
  initialThemeRef.current = studioTheme;
  const skipNextFilterFlyRef = useRef(false);

  useEffect(() => {
    if (!alive || !host.current) return;
    try {
      const Ctor = useV4 ? Office : DogOffice;
      const inst = new Ctor(host.current, {
        theme: initialThemeRef.current,
        onSelect: (hit) => {
          if (hit?.kind === "approvals") cb.current.onApprovals();
          else setSelected(hit?.kind === "agent" ? hit.id : null);
        },
      });
      if (inst instanceof Office && persistedCameraState) {
        inst.setCameraState(persistedCameraState);
        persistedCameraState = null;
        skipNextFilterFlyRef.current = true;
      }
      office.current = inst;
      (window as unknown as {
        __office?: Office | DogOffice;
        __renderDogSoundWav?: (kind: DogSoundKind, volume?: number) => Promise<{ base64: string; peak: number; durationSec: number }>;
      }).__office = office.current;
      (window as unknown as {
        __renderDogSoundWav?: (kind: DogSoundKind, volume?: number) => Promise<{ base64: string; peak: number; durationSec: number }>;
      }).__renderDogSoundWav = async (kind: DogSoundKind, volume = 0.85) => {
        const res = await renderDogSoundWav(kind, volume);
        let bin = "";
        for (let i = 0; i < res.wav.length; i++) bin += String.fromCharCode(res.wav[i]);
        return { base64: btoa(bin), peak: res.peak, durationSec: res.durationSec };
      };
    } catch (e) {
      setError(`3B ofis açılamadı (${String((e as Error).message || e)}). Kart görünümünü kullan.`);
    }
    return () => {
      if (office.current instanceof Office) {
        persistedCameraState = office.current.getCameraState();
      }
      office.current?.dispose();
      office.current = null;
    };
  }, [alive, useV4]);

  const pending = useMemo(() => snap.approvals.pending.filter((a) => !hidden.includes(a.name)), [snap.approvals.pending, hidden]);
  const visibleApprovals = pending.slice(0, 2);
  const extraApprovals = Math.max(0, pending.length - 2);

  useEffect(() => office.current?.setAgents(agents, snap.approvals.pending.length), [agents, snap.approvals.pending.length, alive, useV4]);
  useEffect(() => office.current?.setTheme(studioTheme), [studioTheme, alive, useV4]);
  useEffect(() => office.current?.setActive(active), [active, alive, useV4]);
  useEffect(() => office.current?.select(selected), [selected, alive, useV4]);
  // Greeting card occupies only the empty top-left sky corner above the diamond diorama (no full-height left inset)
  useEffect(() => {
    const leftInset = 16;
    const rightInset = showSide && !narrow ? (compact ? 286 : 326) : 16;
    office.current?.setInsets(leftInset, rightInset);
  }, [showSide, narrow, compact, alive, useV4]);
  useEffect(() => office.current?.setShowAllLabels(allLabels), [allLabels, alive, useV4]);
  useEffect(() => {
    if (office.current instanceof Office) {
      office.current.setSoundSettings(dogSounds);
    }
  }, [dogSounds, alive, useV4]);
  useEffect(() => {
    if (office.current instanceof Office) {
      office.current.setSoundMuted(soundMuted);
    }
  }, [soundMuted, alive, useV4]);
  useEffect(() => {
    if (office.current instanceof Office) {
      if (skipNextFilterFlyRef.current) {
        skipNextFilterFlyRef.current = false;
        return;
      }
      office.current.setFilter(filter);
    }
  }, [filter, alive, useV4]);

  // Merkez'den "Ofiste Gor" istegi geldiginde kamerayi ilgili departmana odaklar
  useEffect(() => {
    if (!focusDeptReq || !alive) return;
    setFocusedDept(focusDeptReq.id);
    const t = window.setTimeout(() => office.current?.focusDepartment(focusDeptReq.id), 120);
    return () => window.clearTimeout(t);
  }, [focusDeptReq, alive]);

  const focusDept = (id: DeptId | null) => {
    const next = id && focusedDept === id ? null : id;
    setFocusedDept(next);
    office.current?.focusDepartment(next);
  };

  const focusRoleFromFeed = (roleId: string) => {
    setSelected(roleId);
    setFocusedDept(null);
    office.current?.focus(roleId);
    if (narrow) setSideOpen(false);
  };

  // Single source of truth for ALL counters (top badge, greeting card, department & side dock badges)
  const counters = useMemo(
    () => deriveOfficeCounters(agents, pending.length, snap.board.done, nowTick),
    [agents, pending.length, snap.board.done, nowTick],
  );

  const feedItems = useMemo(
    () =>
      buildOfficeFeed({
        roles: snap.roles,
        runEvents,
        approvals: snap.approvals,
        commits: snap.commits,
        maxItems: 20,
      }),
    [snap.roles, runEvents, snap.approvals, snap.commits],
  );

  const deptStats = useMemo(
    () =>
      DEPTS.map((d) => ({
        dept: d,
        total: counters.byDept[d.id].total,
        working: counters.byDept[d.id].working,
      })).filter((x) => x.total > 0),
    [counters],
  );
  const sideWorking = counters.sideWorking;

  const activeAppName = baseName(snap.appPath);
  const clockText = istanbulClock(nowTick);
  const greetingText = istanbulGreeting(nowTick);

  const decide = async (name: string) => {
    setBusy(name);
    try {
      toast(await api.agents.decide(name, "approved", ""));
      onChanged();
    } catch (e) {
      toast(String((e as Error).message || e), "error");
    } finally {
      setBusy(null);
    }
  };

  const role: AgentRole | null = selected ? (roleMap.get(selected) ?? null) : null;
  const roleState = agents.find((a) => a.id === selected)?.state ?? "idle";
  const roleDept = role ? deptInfo(deptOf(role)) : null;
  const focusedInfo = focusedDept ? deptInfo(focusedDept) : null;

  return (
    <div className={`office studio-${studioTheme}${compact ? " compact" : ""}${narrow ? " narrow" : ""}`} ref={rootRef}>
      <div ref={host} className="office-stage" />
      {error && <div className="ag-error office-error" role="alert"><CircleAlert size={14} /> {error}</div>}

      <div className="office-tools" role="toolbar" aria-label="Ofis araçları">
        <button
          type="button"
          className={`office-tool glass${!effectiveMuted ? " on" : ""}`}
          title={effectiveMuted ? "Köpek seslerini aç" : "Köpek seslerini sessize al"}
          aria-label={effectiveMuted ? "Köpek seslerini aç" : "Köpek seslerini sessize al"}
          aria-pressed={effectiveMuted}
          onClick={() => setSoundMuted((m) => !m)}
        >
          {effectiveMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>
        <button
          type="button"
          className="office-tool glass"
          title={studioTheme === "dark" ? "Gündüz Stüdyosu (açık)" : "Gece Stüdyosu (koyu)"}
          aria-label={studioTheme === "dark" ? "Gündüz Stüdyosu açık temaya geç" : "Gece Stüdyosu koyu temaya geç"}
          onClick={toggleStudio}
        >
          {studioTheme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
        </button>
        <button
          type="button"
          className={`office-tool glass${showHello ? " on" : ""}`}
          title="Karşılama kartı"
          aria-label="Karşılama kartını aç veya kapat"
          aria-pressed={showHello}
          onClick={() => setHelloOpen(!showHello)}
        >
          <Info size={15} />
        </button>
        <button
          type="button"
          className="office-tool glass"
          title="Tüm ofisi göster (Esc)"
          aria-label="Kamerayı genel görünüme döndür"
          onClick={() => {
            setSelected(null);
            setFocusedDept(null);
            office.current?.focus(null);
          }}
        >
          <Maximize2 size={15} />
        </button>
        <button
          type="button"
          className={`office-tool glass${allLabels ? " on" : ""}`}
          title={allLabels ? "Uyuyanların etiketlerini gizle" : "Tüm etiketleri göster"}
          aria-label={allLabels ? "Uyuyanların etiketlerini gizle" : "Tüm etiketleri göster"}
          aria-pressed={allLabels}
          onClick={() => setAllLabels(!allLabels)}
        >
          <Tags size={15} />
        </button>
        <button
          type="button"
          className={`office-tool glass${showSide ? " on" : ""}`}
          title="Onaylar ve canlı akış paneli"
          aria-label="Onaylar ve canlı akış panelini aç veya kapat"
          aria-expanded={showSide}
          onClick={() => setSideOpen(!showSide)}
        >
          {showSide ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
        </button>
      </div>

      {showHello && (
        <section className="office-hello glass" aria-label="Günlük ofis özeti">
          <div className="office-hello-top">
            <small>{new Date(nowTick).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", weekday: "long" })}</small>
            {activeAppName && <span className="office-repo-pill" title="Aktif uygulama reposu"><GitBranch size={11} /> {activeAppName}</span>}
          </div>
          <h2>{greetingText}.</h2>
          <p>
            Bugün ana ekip <b>{counters.mainDone}</b>, yan ekip <b>{counters.sideDone}</b> iş bitirdi.
            {" "}Şu an <b>{counters.working}</b> ajan çalışıyor; <b>{counters.pending}</b> onay seni bekliyor.
          </p>
        </section>
      )}

      <div className="office-topbar">
        {useV4 && (
          <div className="office-filter glass" role="tablist" aria-label="Ekip filtresi">
            {([
              ["all", "Hepsi"],
              ["main", "Ana ekip"],
              ["side", "Yan ekip"],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={filter === id}
                className={`office-filter-btn${filter === id ? " on" : ""}`}
                onClick={() => {
                  setFocusedDept(null);
                  setFilter(id);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <div className="office-pill glass" aria-live="polite" aria-label={`${counters.working} ajan çalışıyor`}>
          <i className={`dot${counters.working > 0 ? " live" : ""}`} aria-hidden="true" />
          <span>{counters.working} ajan çalışıyor</span>
        </div>
        <div className="office-clock glass" title="İstanbul saati (Europe/Istanbul)" aria-label={`Saat ${clockText}`}>
          <Clock size={12} aria-hidden="true" />
          <span>{clockText}</span>
        </div>
      </div>

      {/* 4 departman + Yan Ekip hizli kamera odak cubugu */}
      <nav className="office-dock glass" aria-label="Departman odağı">
        <button
          type="button"
          className={`office-dock-btn${focusedDept === null && filter !== "side" ? " on" : ""}`}
          aria-pressed={focusedDept === null && filter !== "side"}
          onClick={() => {
            setFilter("all");
            focusDept(null);
          }}
        >
          Tümü
        </button>
        {deptStats.map(({ dept, total, working }) => (
          <button
            key={dept.id}
            type="button"
            className={`office-dock-btn dept-${dept.id}${focusedDept === dept.id ? " on" : ""}`}
            title={`${dept.title} (${total} rol) — kamerayı odaklar`}
            aria-label={`${dept.title}, ${working} çalışıyor`}
            aria-pressed={focusedDept === dept.id}
            onClick={() => focusDept(dept.id)}
          >
            <i className="office-dock-dot" aria-hidden="true" />
            <span>{dept.short}</span>
            {working > 0 && <b className="office-dock-live" aria-label={`${working} çalışıyor`}>{working}</b>}
          </button>
        ))}
        {useV4 && (
          <button
            type="button"
            className={`office-dock-btn${filter === "side" ? " on" : ""}`}
            title="Yan Ekip Salonu — yönetici iş verince çalışır"
            aria-label={`Yan Ekip Salonu, ${sideWorking} çalışıyor`}
            aria-pressed={filter === "side"}
            onClick={() => {
              setFocusedDept(null);
              setFilter((prev) => (prev === "side" ? "all" : "side"));
            }}
          >
            <i className="office-dock-dot" style={{ background: "#9e815c" }} aria-hidden="true" />
            <span>Yan Ekip</span>
            {sideWorking > 0 && <b className="office-dock-live" style={{ background: "#9e815c" }}>{sideWorking}</b>}
          </button>
        )}
        {focusedInfo && (
          <button
            type="button"
            className="office-dock-btn office-dock-brief"
            title={`${deptBriefPath(focusedInfo.id)} dosyasını aç`}
            onClick={() => onOpen(`${focusedInfo.title} · Departman Özeti`, deptBriefPath(focusedInfo.id))}
          >
            <Building2 size={12} aria-hidden="true" /> Özet
          </button>
        )}
      </nav>

      {showSide && (
        <aside className={`office-side${narrow ? " is-overlay" : ""}`} aria-label="Onaylar ve canlı akış">
          <section className="glass office-box" aria-label="Yönetici soruyor">
            <header>
              <b>Yönetici soruyor</b>
              {pending.length > 0 && <span className="muted">{pending.length} onay</span>}
            </header>
            {pending.length === 0 && <p className="muted small">Şu an sana sorulacak önemli bir iş yok.</p>}
            {visibleApprovals.map((a) => {
              const summary = approvalSummary(a.body);
              const fromId = (a.fm.from ?? "manager").trim().toLowerCase();
              const fromRole = roleMap.get(fromId);
              const dotColor = roleDotColor(fromId, fromRole ? deptOf(fromRole) : "yonetim");
              const title = a.body.match(/^#\s+(.+)$/m)?.[1] ?? a.name;
              return (
                <article key={a.name} className="office-ask">
                  <small className="office-ask-meta">
                    <i className="office-role-dot" style={{ background: dotColor }} aria-hidden="true" />
                    <span className="office-ask-role">{roleName(fromId)}</span>
                    <span className="muted">· {ago(a.fm.created)}</span>
                  </small>
                  <b>{title}</b>
                  {summary && <p>{clip(summary, 110)}</p>}
                  <div className="office-ask-actions">
                    <button type="button" className="btn dark" disabled={busy === a.name} onClick={() => void decide(a.name)}>Onayla</button>
                    <button type="button" className="btn" onClick={() => setHidden([...hidden, a.name])}>Sonra</button>
                    <button type="button" className="link-btn" onClick={onApprovals}>Ayrıntı</button>
                  </div>
                </article>
              );
            })}
            {extraApprovals > 0 && (
              <button
                type="button"
                className="office-more-btn"
                aria-label={`${extraApprovals} bekleyen onay daha, tümünü aç`}
                onClick={onApprovals}
              >
                +{extraApprovals} daha
              </button>
            )}
          </section>

          <section className="glass office-box office-feed" aria-label="Az önce olanlar">
            <header>
              <b>Az önce olanlar</b>
              <div className="office-feed-head-right">
                {running && <span className="live-tag"><i className="dot live" aria-hidden="true" /> Canlı</span>}
                {onReports && (
                  <button type="button" className="link-btn office-see-all" onClick={onReports}>
                    Tümünü gör
                  </button>
                )}
              </div>
            </header>
            <div className="office-feed-list" role="list">
              {feedItems.map((item) => {
                const when = item.at ? ago(new Date(item.at).toISOString()) : "—";
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="listitem"
                    className={`office-feed-row tone-${item.tone}`}
                    aria-label={`${item.roleName}, ${item.headline}${item.detail ? `, ${item.detail}` : ""}, ${when}. Odaya odaklan`}
                    onClick={() => focusRoleFromFeed(item.roleId)}
                  >
                    <i className="office-role-dot" style={{ background: item.dotColor }} aria-hidden="true" />
                    <span className="office-feed-body">
                      <span className="office-feed-top">
                        <b>{item.roleName}</b>
                        <span className="office-feed-head">· {item.headline}</span>
                        <small className="office-feed-time">{when}</small>
                      </span>
                      {item.detail && <span className="office-feed-detail">{item.detail}</span>}
                    </span>
                  </button>
                );
              })}
              {!feedItems.length && <p className="muted small">Henüz hareket yok.</p>}
            </div>
          </section>
        </aside>
      )}

      {role && (
        <section className="office-detail glass" aria-label={`${role.ad ?? role.name} ayrıntıları`}>
          <header>
            <span className="ag-num">{role.number}</span>
            <b>{role.ad ?? role.name}</b>
            <button type="button" className="icon-btn" aria-label="Ayrıntı kartını kapat" onClick={() => setSelected(null)}>
              <X size={15} />
            </button>
          </header>
          <div className="office-detail-tags">
            {(() => {
              const ownerWait = roleState === "blocked" && waitsForOwner(role.live);
              return <span className={`ag-pill st-${ownerWait ? "idle" : roleState}`}>{ownerWait ? "Kararını bekliyor" : STATE_TR[roleState]}</span>;
            })()}
            {roleDept && <span className={`office-dept-chip dept-${roleDept.id}`} title={roleDept.hint}><i /> {roleDept.title}</span>}
          </div>
          <div className="ag-model"><span className={`ag-model-badge pv-${provider(role.model)}`}>{modelLabel(role.model)}</span> {role.zaman ?? role.schedule}</div>
          {role.status === "planned" ? (
            <p className="muted">Henüz kurulmadı.</p>
          ) : (
            <>
              <p><span className="muted">Son iş:</span> {role.live?.did || "—"} <span className="muted">({ago(role.live?.lastRun)})</span></p>
              {role.live?.next && <p><span className="muted">Sıradaki:</span> {role.live.next}</p>}
              {role.live?.blockedOn && <p className="st-blocked"><CircleAlert size={12} /> {role.live.blockedOn}</p>}
            </>
          )}
          <div className="office-detail-actions">
            <button type="button" className="btn" onClick={() => office.current?.focus(role.id)}><ZoomIn size={14} /> Odaya git</button>
            <button type="button" className="btn" onClick={() => onOpen(`${role.number} · ${role.ad ?? role.name}: görev`, `roller/${role.id}/rol.md`)}><FileText size={14} /> Görev</button>
            <button type="button" className="btn" onClick={() => onOpen(`${role.number} · ${role.ad ?? role.name}: defter`, `roller/${role.id}/defter.md`)}><FileText size={14} /> Defter</button>
            {roleDept && <button type="button" className="btn" title={deptBriefPath(roleDept.id)} onClick={() => onOpen(`${roleDept.title} · Departman Özeti`, deptBriefPath(roleDept.id))}><Building2 size={14} /> Departman Özeti</button>}
            {role.status === "active" && role.agent !== false && provider(role.model) === "claude" && (
              <button type="button" className="btn dark" onClick={onRun}><Play size={14} /> Çalıştır</button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
