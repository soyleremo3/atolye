/**
 * Ajan ofisi ekrani v3: ortada 3B kopek ofisi (Gece/Gunduz Studyosu); solda ozet karti, sagda onaylar ve canli akis,
 * altta 4 departman hizli kamera odak cubugu. Tum veriler ajan reposundan ve "Hemen calistir" olaylarindan gelir.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Building2, CircleAlert, FileText, GitBranch, Info, Maximize2, Moon, PanelRightClose, PanelRightOpen, Play, Sun, Tags, X, ZoomIn } from "lucide-react";
import { api, type AgentRole, type AgentRunEvent, type AgentsSnapshot } from "../api";
import { DogOffice } from "../lib/dogOffice";
import { Office } from "../lib/office/Office";
import type { OfficeAgent, OfficeFilter, OfficeState, OfficeTheme } from "../lib/office/types";
import { toast, useStore } from "../store";
import { DEPTS, deptBriefPath, deptInfo, deptOf, provider, tierOf, type DeptId } from "../lib/departments";

type Props = {
  snap: AgentsSnapshot;
  active: boolean;
  onOpen: (title: string, rel: string) => void;
  onRun: () => void;
  onApprovals: () => void;
  onChanged: () => void;
  ago: (iso: string | null | undefined) => string;
  modelLabel: (m: string) => string;
  /** Merkez'deki departman kartindan "Ofiste Gor" ile gelindiyse kamera oraya odaklanir. */
  focusDeptReq?: { id: DeptId; nonce: number } | null;
};

/** Gizli ofisin 3B sahnesi bu sureden sonra kapatilir (bellek geri gelir). */
const RELEASE_AFTER_MS = 30_000;
const STATE_TR: Record<OfficeState, string> = { idle: "Hazır", working: "Çalışıyor", done: "Bitirdi", failed: "Hata", blocked: "Takıldı", planned: "Planlı" };
const short = (s: string) => s.replace(/\s*\(.*\)\s*$/, "").split(/\s+/).slice(0, 3).join(" ");
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const baseName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? "";

function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 6 ? "İyi geceler." : h < 12 ? "Günaydın." : h < 18 ? "İyi günler." : "İyi akşamlar.";
}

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

export function AgentsOffice3D({ snap, active, onOpen, onRun, onApprovals, onChanged, ago, modelLabel, focusDeptReq }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const office = useRef<Office | DogOffice | null>(null);
  const useV4 = useStore((s) => s.settings?.officeV4 !== false);
  const [selected, setSelected] = useState<string | null>(null);
  const [focusedDept, setFocusedDept] = useState<DeptId | null>(null);
  const [filter, setFilter] = useState<OfficeFilter>("all");
  const [running, setRunning] = useState<{ role: string; tool: string } | null>(null);
  const [feed, setFeed] = useState<{ at: number; who: string; text: string; tone?: "ok" | "bad" }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [width, setWidth] = useState(1400);
  const compact = width < 1350;
  const [helloOpen, setHelloOpen] = useState<boolean | null>(null);
  const [sideOpen, setSideOpen] = useState<boolean | null>(null);
  const [allLabels, setAllLabels] = useState(true);
  const showHello = helloOpen ?? !compact;
  const showSide = sideOpen ?? width > 1050;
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

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const cb = useRef({ onApprovals });
  cb.current = { onApprovals };

  const roleMap = useMemo(() => new Map(snap.roles.map((r) => [r.id, r])), [snap.roles]);
  const roleName = (id: string) => roleMap.get(id)?.ad ?? roleMap.get(id)?.name ?? id;

  // "Hemen calistir" olaylari: calisan kopek + canli akis
  useEffect(() => {
    const roleOf = new Map<string, string>();
    void api.agents.runs().then((r) => {
      for (const item of r) roleOf.set(item.id, item.role);
      const live = r.find((x) => !x.ended);
      if (live) {
        const lastTool = [...live.events].reverse().find((e) => e.kind === "tool")?.text ?? "";
        setRunning({ role: live.role, tool: lastTool });
      }
      if (r[0]?.events?.length) {
        const seeded = [...r[0].events]
          .filter((e) => e.kind === "start" || e.kind === "tool" || e.kind === "end")
          .slice(-20)
          .reverse()
          .map((e) => ({
            at: e.at,
            who: e.role || r[0].role,
            text: e.kind === "start" ? "işe başladı" : e.kind === "end" ? (e.text === "bitti" ? "işi bitirdi" : e.text) : e.text,
            tone: e.kind === "end" ? ((e.text === "bitti" ? "ok" : "bad") as "ok" | "bad") : undefined,
          }));
        setFeed((prev) => (prev.length ? prev : seeded));
      }
    });
    return api.agents.onEvent((e: AgentRunEvent) => {
      const push = (role: string, text: string, tone?: "ok" | "bad") => setFeed((f) => [{ at: e.at, who: role, text, tone }, ...f].slice(0, 40));
      if (e.role) roleOf.set(e.runId, e.role);
      if (e.kind === "start") {
        if (e.role) {
          setRunning({ role: e.role, tool: "" });
          push(e.role, "işe başladı");
        } else {
          void api.agents.runs().then((r) => {
            const role = r.find((x) => x.id === e.runId)?.role ?? "";
            roleOf.set(e.runId, role);
            setRunning({ role, tool: "" });
            push(role, "işe başladı");
          });
        }
      } else if (e.kind === "tool") {
        const role = e.role ?? roleOf.get(e.runId) ?? "";
        setRunning((r) => (r ? { ...r, tool: e.text } : { role, tool: e.text }));
        push(role, e.text);
      } else if (e.kind === "end") {
        const role = e.role ?? roleOf.get(e.runId) ?? "";
        setRunning(null);
        push(role, e.text === "bitti" ? "işi bitirdi" : e.text, e.text === "bitti" ? "ok" : "bad");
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
          : state === "blocked" ? `takıldı: ${clip(live?.blockedOn || "—", 40)}`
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

  useEffect(() => {
    if (!alive || !host.current) return;
    try {
      const Ctor = useV4 ? Office : DogOffice;
      office.current = new Ctor(host.current, {
        theme: initialThemeRef.current,
        onSelect: (hit) => {
          if (hit?.kind === "approvals") cb.current.onApprovals();
          else setSelected(hit?.kind === "agent" ? hit.id : null);
        },
      });
      (window as unknown as { __office?: Office | DogOffice }).__office = office.current;
    } catch (e) {
      setError(`3B ofis açılamadı (${String((e as Error).message || e)}). Kart görünümünü kullan.`);
    }
    return () => {
      office.current?.dispose();
      office.current = null;
    };
  }, [alive, useV4]);

  const pending = snap.approvals.pending.filter((a) => !hidden.includes(a.name));
  useEffect(() => office.current?.setAgents(agents, snap.approvals.pending.length), [agents, snap.approvals.pending.length, alive, useV4]);
  useEffect(() => office.current?.setTheme(studioTheme), [studioTheme, alive, useV4]);
  useEffect(() => office.current?.setActive(active), [active, alive, useV4]);
  useEffect(() => office.current?.select(selected), [selected, alive, useV4]);
  useEffect(() => office.current?.setInsets(showHello ? 296 : 16, showSide ? (compact ? 280 : 326) : 16), [showHello, showSide, compact, alive, useV4]);
  useEffect(() => office.current?.setShowAllLabels(allLabels), [allLabels, alive, useV4]);
  useEffect(() => {
    if (office.current instanceof Office) office.current.setFilter(filter);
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

  const counts = useMemo(() => {
    const c = { working: 0, idle: 0, planned: 0, done: 0, blocked: 0 };
    for (const a of agents) if (a.state in c) c[a.state as keyof typeof c]++;
    return c;
  }, [agents]);

  const deptStats = useMemo(
    () =>
      DEPTS.map((d) => {
        const list = agents.filter((a) => a.department === d.id);
        return { dept: d, total: list.length, working: list.filter((a) => a.state === "working").length };
      }).filter((x) => x.total > 0),
    [agents],
  );

  const lastCloud = roleMap.get("manager")?.live;
  const activeAppName = baseName(snap.appPath);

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
  const commits = snap.commits.slice(0, 8);

  return (
    <div className={`office studio-${studioTheme}${compact ? " compact" : ""}`} ref={rootRef}>
      <div ref={host} className="office-stage" />
      {error && <div className="ag-error office-error"><CircleAlert size={14} /> {error}</div>}

      <div className="office-tools">
        <button className="office-tool glass" title={studioTheme === "dark" ? "Gündüz Stüdyosu (açık)" : "Gece Stüdyosu (koyu)"} onClick={toggleStudio}>
          {studioTheme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
        </button>
        <button className={`office-tool glass${showHello ? " on" : ""}`} title="Özet" onClick={() => setHelloOpen(!showHello)}><Info size={15} /></button>
        <button className="office-tool glass" title="Tüm ofisi göster" onClick={() => { setFocusedDept(null); office.current?.focus(null); }}><Maximize2 size={15} /></button>
        <button className={`office-tool glass${allLabels ? " on" : ""}`} title={allLabels ? "Uyuyanların etiketlerini gizle" : "Tüm etiketleri göster"} onClick={() => setAllLabels(!allLabels)}><Tags size={15} /></button>
        <button className={`office-tool glass${showSide ? " on" : ""}`} title="Onaylar ve akış paneli" onClick={() => setSideOpen(!showSide)}>{showSide ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}</button>
      </div>

      {showHello && <section className="office-hello glass">
        <div className="office-hello-top">
          <small>{new Date().toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" })}</small>
          {activeAppName && <span className="office-repo-pill" title="Aktif uygulama reposu"><GitBranch size={11} /> {activeAppName}</span>}
        </div>
        <h2>{greeting()}</h2>
        <p>
          Ofiste <b>{counts.working} ajan</b> çalışıyor, <b>{counts.idle} ajan</b> hazır bekliyor
          {counts.planned ? <>, {counts.planned} planlı</> : null}. Boştayken harcama: <b>0</b>.
        </p>
        {lastCloud?.lastRun && <p>Yönetici en son <b>{ago(lastCloud.lastRun)}</b> çalıştı: {clip(lastCloud.did || "—", 90)}</p>}
        <p>{snap.approvals.pending.length ? <>Senden <b>{snap.approvals.pending.length} onay</b> bekleniyor.</> : "Bekleyen onay yok."}</p>
      </section>}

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
        <div className="office-pill glass"><i className={`dot${counts.working ? " live" : ""}`} /> {counts.working} ajan çalışıyor</div>
      </div>

      {/* 4 departman hizli kamera odak cubugu */}
      <nav className="office-dock glass" aria-label="Departman odağı">
        <button className={`office-dock-btn${focusedDept === null && filter !== "side" ? " on" : ""}`} onClick={() => { setFilter("all"); focusDept(null); }}>Tümü</button>
        {deptStats.map(({ dept, total, working }) => (
          <button
            key={dept.id}
            className={`office-dock-btn dept-${dept.id}${focusedDept === dept.id ? " on" : ""}`}
            title={`${dept.title} (${total} rol) — kamerayı odaklar`}
            onClick={() => focusDept(dept.id)}
          >
            <i className="office-dock-dot" />
            <span>{dept.short}</span>
            {working > 0 && <b className="office-dock-live">{working}</b>}
          </button>
        ))}
        {useV4 && (
          <button
            className={`office-dock-btn${filter === "side" ? " on" : ""}`}
            title="Yan Ekip Salonu — yönetici iş verince çalışır"
            onClick={() => {
              setFocusedDept(null);
              setFilter((prev) => (prev === "side" ? "all" : "side"));
            }}
          >
            <i className="office-dock-dot" style={{ background: "#a68a64" }} />
            <span>Yan Ekip</span>
          </button>
        )}
        {focusedInfo && (
          <button
            className="office-dock-btn office-dock-brief"
            title={`${deptBriefPath(focusedInfo.id)} dosyasını aç`}
            onClick={() => onOpen(`${focusedInfo.title} · Departman Özeti`, deptBriefPath(focusedInfo.id))}
          >
            <Building2 size={12} /> Özet
          </button>
        )}
      </nav>

      {showSide && <aside className="office-side">
        <section className="glass office-box">
          <header><b>Yönetici soruyor</b>{pending.length > 0 && <span className="muted">{pending.length} onay bekliyor</span>}</header>
          {pending.length === 0 && <p className="muted small">Şu an sana sorulacak önemli bir iş yok.</p>}
          {pending.slice(0, 3).map((a) => {
            const summary = approvalSummary(a.body);
            return (
              <article key={a.name} className="office-ask">
                <small className="muted">{roleName(a.fm.from ?? "")} · {ago(a.fm.created)}</small>
                <b>{a.body.match(/^#\s+(.+)$/m)?.[1] ?? a.name}</b>
                {summary && <p>{clip(summary, 120)}</p>}
                <div className="office-ask-actions">
                  <button className="btn dark" disabled={busy === a.name} onClick={() => void decide(a.name)}>Onayla</button>
                  <button className="btn" onClick={() => setHidden([...hidden, a.name])}>Sonra</button>
                  <button className="link-btn" onClick={onApprovals}>Ayrıntı</button>
                </div>
              </article>
            );
          })}
        </section>
        <section className="glass office-box office-feed">
          <header><b>Az önce olanlar</b>{running && <span className="live-tag"><i className="dot live" /> Canlı</span>}</header>
          {feed.map((f, i) => (
            <div key={`f${i}`} className={`office-feed-row${f.tone ? ` ${f.tone}` : ""}`}>
              <span className={`avatar pv-${provider(roleMap.get(f.who)?.model ?? "")}`} />
              <div><b>{roleName(f.who)}</b> {f.text}<small className="muted"> · {new Date(f.at).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}</small></div>
            </div>
          ))}
          {commits.map((c) => (
            <div key={c.hash} className="office-feed-row">
              <span className="avatar git" />
              <div>{clip(c.subject, 70)}<small className="muted"> · {ago(c.date)}</small></div>
            </div>
          ))}
          {!feed.length && !commits.length && <p className="muted small">Henüz hareket yok.</p>}
        </section>
      </aside>}

      {role && (
        <section className="office-detail glass">
          <header>
            <span className="ag-num">{role.number}</span>
            <b>{role.ad ?? role.name}</b>
            <button className="icon-btn" onClick={() => setSelected(null)}><X size={15} /></button>
          </header>
          <div className="office-detail-tags">
            <span className={`ag-pill st-${roleState}`}>{STATE_TR[roleState]}</span>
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
            <button className="btn" onClick={() => office.current?.focus(role.id)}><ZoomIn size={14} /> Odaya git</button>
            <button className="btn" onClick={() => onOpen(`${role.number} · ${role.ad ?? role.name}: görev`, `roller/${role.id}/rol.md`)}><FileText size={14} /> Görev</button>
            <button className="btn" onClick={() => onOpen(`${role.number} · ${role.ad ?? role.name}: defter`, `roller/${role.id}/defter.md`)}><FileText size={14} /> Defter</button>
            {roleDept && <button className="btn" title={deptBriefPath(roleDept.id)} onClick={() => onOpen(`${roleDept.title} · Departman Özeti`, deptBriefPath(roleDept.id))}><Building2 size={14} /> Departman Özeti</button>}
            {role.status === "active" && role.agent !== false && provider(role.model) === "claude" && (
              <button className="btn dark" onClick={onRun}><Play size={14} /> Çalıştır</button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
