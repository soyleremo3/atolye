/**
 * Ajanlar: basketball-agents reposunu tek ekranda gosterir.
 * Ofis (roller ve durumlari) · Onaylar (sahibin karari) · Pano (isler) · Raporlar · Notlar · Calistir.
 * Veriler ana surecten gelir (agents:*); bu bilesen hicbir dosyaya dogrudan erismez.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Bot, Check, CircleAlert, Gauge, CircleDot, FileText, FolderOpen, KanbanSquare, Loader2, MessageSquarePlus, Moon, Play, RefreshCw,
  ScrollText, ShieldCheck, Square, X,
} from "lucide-react";
import { api, type AgentItem, type AgentRole, type AgentRun, type AgentRunEvent, type AgentsConfig, type AgentsSnapshot, type GhInfo, type ReportItem } from "../api";
import { HubView } from "./HubView";
import { renderMarkdown, type RenderEnv } from "../lib/markdown";
import { toast, useStore } from "../store";
import { waitsForOwner } from "../lib/ownerWait";
import { AgentsOffice3D } from "./AgentsOffice3D";
import { useManagerRun } from "../lib/managerRunState";
import { interrupted } from "../lib/managerSlots";
import { DEPTS, deptBriefPath, deptOf, modelLabel, provider, type DeptId } from "../lib/departments";

type TabId = "hub" | "office" | "approvals" | "board" | "reports" | "notes" | "runs";
const TABS: { id: TabId; label: string; icon: ReactNode }[] = [
  { id: "hub", label: "Merkez", icon: <Gauge size={15} /> },
  { id: "office", label: "Ofis", icon: <Bot size={15} /> },
  { id: "approvals", label: "Onaylar", icon: <ShieldCheck size={15} /> },
  { id: "board", label: "Pano", icon: <KanbanSquare size={15} /> },
  { id: "reports", label: "Raporlar", icon: <ScrollText size={15} /> },
  { id: "notes", label: "Notlar", icon: <MessageSquarePlus size={15} /> },
  { id: "runs", label: "Çalıştır", icon: <Play size={15} /> },
];
const STATE_LABEL: Record<string, string> = { idle: "Hazır", working: "Çalışıyor", done: "Bitti", failed: "Hata", blocked: "Takıldı", planned: "Planlı" };
const REFRESH_EVERY_MS = 20_000;

// Ajan dosyalari kasanin disinda: [[baglanti]] cozulmez, duz metin kalir
const AGENT_ENV: RenderEnv = { notePath: "", depth: 0, resolve: () => null, renderNote: () => "" };
const html = (src: string) => renderMarkdown(src, { ...AGENT_ENV });
const ago = (iso: string | null | undefined) => {
  if (!iso) return "hiç çalışmadı";
  const ms = Date.now() - Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  const m = Math.round(ms / 60_000);
  if (m < 1) return "az önce";
  if (m < 60) return `${m} dk önce`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} sa önce` : `${Math.round(h / 24)} gün önce`;
};

async function act(p: Promise<string>, after: () => void) {
  try {
    toast(await p);
    after();
  } catch (e) {
    toast(String((e as Error).message || e), "error");
  }
}

export function AgentsView({ active }: { active: boolean }) {
  const [tab, setTabState] = useState<TabId>(() => {
    try {
      const v = localStorage.getItem("atolye.agents.tab2");
      return (TABS.some((x) => x.id === v) ? v : "hub") as TabId;
    } catch {
      return "hub";
    }
  });
  const setTab = (v: TabId) => {
    setTabState(v);
    try {
      localStorage.setItem("atolye.agents.tab2", v);
    } catch {
      /* yok sayilir */
    }
  };
  const managerRequest = useManagerRun((s) => s.pending);
  useEffect(() => {
    if (managerRequest) setTab("hub");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [managerRequest]);
  const [snap, setSnap] = useState<AgentsSnapshot | null>(null);
  const [cfg, setCfg] = useState<AgentsConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [doc, setDoc] = useState<{ title: string; text: string } | null>(null);
  const [officeView, setOfficeView] = useState<"3d" | "cards">(() => {
    try {
      return localStorage.getItem("atolye.agents.view") === "cards" ? "cards" : "3d";
    } catch {
      return "3d";
    }
  });
  const [focusDeptReq, setFocusDeptReq] = useState<{ id: DeptId; nonce: number } | null>(null);
  const openDeptInOffice = (id: DeptId) => {
    pickView("3d");
    setTab("office");
    setFocusDeptReq({ id, nonce: Date.now() });
  };
  const pickView = (v: "3d" | "cards") => {
    setOfficeView(v);
    try {
      localStorage.setItem("atolye.agents.view", v);
    } catch {
      /* yok sayilir */
    }
  };
  const lastSync = useRef(0);

  const refresh = useCallback(async () => {
    try {
      const s = await api.agents.snapshot();
      setSnap(s);
      setError(null);
      useStore.setState({ agentsPending: s.approvals.pending.length });
    } catch (e) {
      setError(String((e as Error).message || e));
    }
  }, []);

  const sync = useCallback(async (quiet = false) => {
    setSyncing(true);
    try {
      const msg = await api.agents.sync();
      lastSync.current = Date.now();
      if (!quiet) toast(`Eşitlendi: ${msg}`);
    } catch (e) {
      if (!quiet) toast(String((e as Error).message || e), "error");
    } finally {
      setSyncing(false);
      void refresh();
    }
  }, [refresh]);

  useEffect(() => {
    void api.agents.config().then(setCfg);
    void sync(true);
  }, [sync]);

  // Esitlemeyi ana surec arka planda 3 dakikada bir yapar (Atolye acik oldukca, bu ekran kapali olsa bile);
  // her esitlemeden sonra ekran tazelenir. Ekran acikken yerel dosyalar 20 sn'de bir yeniden okunur.
  useEffect(() => api.hub.onSynced(() => void refresh()), [refresh]);
  useEffect(() => api.agents.onEvent((e) => { if (e.kind === "start" || e.kind === "end") void refresh(); }), [refresh]);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => void refresh(), REFRESH_EVERY_MS);
    return () => clearInterval(t);
  }, [active, refresh]);

  const open = async (title: string, rel: string) => {
    try {
      setDoc({ title, text: await api.agents.read(rel) });
    } catch (e) {
      toast(String((e as Error).message || e), "error");
    }
  };

  const choose = async (which: "repo" | "app") => {
    setCfg(await api.agents.choose(which));
    void refresh();
  };

  /** Merkez → "Aktif yap": yalniz canli.json'daki uygulama repolarindan biri (ana surec dogrular). */
  const setApp = async (id: string) => {
    try {
      const next = await api.agents.setAppPath(id);
      setCfg(next);
      toast(`Aktif uygulama: ${id}`);
      await refresh();
    } catch (e) {
      toast(String((e as Error).message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""), "error");
    }
  };

  return (
    <div className="ag">
      <header className="ag-head">
        <div className="ag-title"><Gauge size={18} /> Kontrol merkezi</div>
        <nav className="ag-tabs">
          {TABS.map((t) => (
            <button key={t.id} className={`ag-tab${tab === t.id ? " on" : ""}`} onClick={() => setTab(t.id)}>
              {t.icon} {t.label}
              {t.id === "approvals" && (snap?.approvals.pending.length ?? 0) > 0 && <span className="ag-count">{snap!.approvals.pending.length}</span>}
            </button>
          ))}
        </nav>
        <div className="ag-head-actions">
          <button className="btn" title="Bu PC ile bulutu şimdi eşitle (normalde 3 dk'da bir kendiliğinden)" onClick={() => void sync()} disabled={syncing}>
            {syncing ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />} Eşitle
          </button>
          <button className="icon-btn" title="Ajan reposunu seç" onClick={() => void choose("repo")}><FolderOpen size={16} /></button>
        </div>
      </header>

      {error && (
        <div className="ag-error">
          <CircleAlert size={16} /> {error}
          <button className="btn" onClick={() => void choose("repo")}>basketball-agents klasörünü seç</button>
        </div>
      )}

      {snap && (
        <div className="ag-body">
          {tab === "hub" && (
            <HubView snap={snap} active={active && tab === "hub"} onOpen={open} onDoc={(title, text) => setDoc({ title, text })} onTab={setTab} onOpenDept={openDeptInOffice} syncing={syncing} onSync={() => void sync()} onSetApp={setApp} />
          )}
          {tab === "office" && (
            <>
              <div className="ag-viewswitch">
                <button className={`ag-tab${officeView === "3d" ? " on" : ""}`} onClick={() => pickView("3d")}>3B ofis</button>
                <button className={`ag-tab${officeView === "cards" ? " on" : ""}`} onClick={() => pickView("cards")}>Kartlar</button>
              </div>
              {officeView === "3d" ? (
                <AgentsOffice3D snap={snap} active={active && tab === "office"} onChanged={refresh}
                  onOpen={open} onRun={() => setTab("runs")} onApprovals={() => setTab("approvals")}
                  onReports={() => setTab("reports")} ago={ago} modelLabel={modelLabel} focusDeptReq={focusDeptReq} />
              ) : (
                <Office snap={snap} onOpen={open} onRun={() => setTab("runs")} />
              )}
            </>
          )}
          {tab === "approvals" && <Approvals snap={snap} onDone={() => void refresh()} />}
          {tab === "board" && <Board snap={snap} onOpen={open} onDone={() => void refresh()} />}
          {tab === "reports" && <Reports snap={snap} onOpen={open} onDoc={(title, text) => setDoc({ title, text })} />}
          {tab === "notes" && <Notes snap={snap} onOpen={open} onDone={() => void refresh()} />}
          {tab === "runs" && <Runs snap={snap} cfg={cfg} onChooseApp={() => void choose("app")} />}
        </div>
      )}

      {doc && (
        <div className="ag-doc-backdrop" onClick={() => setDoc(null)}>
          <div className="ag-doc" onClick={(e) => e.stopPropagation()}>
            <div className="ag-doc-head"><FileText size={15} /> {doc.title}<button className="icon-btn" onClick={() => setDoc(null)}><X size={16} /></button></div>
            <article className="markdown ag-doc-body" dangerouslySetInnerHTML={{ __html: html(doc.text || "_(boş)_") }} />
          </div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Ofis
function Office({ snap, onOpen, onRun }: { snap: AgentsSnapshot; onOpen: (t: string, rel: string) => void; onRun: () => void }) {
  // v2: 4 departman (roster.json "department"; yoksa eski "team" alanindan tahmin)
  const byDept = useMemo(() => {
    const m = new Map<DeptId, AgentRole[]>();
    for (const r of snap.roles) {
      const d = deptOf(r);
      m.set(d, [...(m.get(d) ?? []), r]);
    }
    return DEPTS.filter((d) => m.has(d.id)).map((d) => ({ dept: d, roles: m.get(d.id)! }));
  }, [snap.roles]);
  const counts = useMemo(() => {
    const c = { working: 0, blocked: 0, owner: 0, failed: 0, planned: 0 };
    for (const r of snap.roles) {
      if (r.status === "planned") c.planned++;
      else if (r.live?.state === "working") c.working++;
      else if (waitsForOwner(r.live)) c.owner++;
      else if (r.live?.state === "blocked") c.blocked++;
      else if (r.live?.state === "failed") c.failed++;
    }
    return c;
  }, [snap.roles]);
  return (
    <div className="ag-office">
      <div className="ag-summary">
        <span><b>{snap.roles.length}</b> rol</span>
        <span className="st-working"><b>{counts.working}</b> çalışıyor</span>
        <span className="st-blocked"><b>{counts.blocked}</b> takıldı</span>
        {counts.owner > 0 && <span className="muted"><b>{counts.owner}</b> senin kararını bekliyor</span>}
        <span className="st-failed"><b>{counts.failed}</b> hata</span>
        <span className="muted"><b>{counts.planned}</b> planlı</span>
        <span className="ag-spacer" />
        <button className="btn" onClick={() => onOpen("Anayasa", "ANAYASA.md")}><ScrollText size={14} /> Anayasa</button>
        <button className="btn" onClick={() => onOpen("Genel defter", "defter/genel.md")}><FileText size={14} /> Genel defter</button>
        <button className="btn" onClick={() => onOpen("Yönetici durumu", "state.md")}><FileText size={14} /> Durum</button>
      </div>
      {byDept.map(({ dept, roles }) => (
        <section key={dept.id} className={`ag-team ag-dept dept-${dept.id}`}>
          <header className="ag-dept-head">
            <i className="ag-dept-dot" />
            <h3>{dept.title}</h3>
            <span className="muted small">{roles.length} rol · {roles.filter((r) => r.live?.state === "working").length} çalışıyor</span>
            <button className="btn small ag-dept-brief" title={`${deptBriefPath(dept.id)} dosyasını aç`} onClick={() => onOpen(`${dept.title} · Departman Özeti`, deptBriefPath(dept.id))}>
              <FileText size={13} /> Departman Özeti
            </button>
          </header>
          <div className="ag-grid">
            {roles.map((r) => {
              const st = r.status === "planned" ? "planned" : r.live?.state ?? "idle";
              const ownerWait = st === "blocked" && waitsForOwner(r.live);
              const vis = ownerWait ? "idle" : st;
              return (
                <div key={r.id} className={`ag-card st-${vis} pv-${provider(r.model)}`}>
                  <div className="ag-card-top">
                    <span className="ag-num">{r.number}</span>
                    <span className="ag-name" title={r.name}>{r.ad ?? r.name}</span>
                    {(() => {
                      const cut = st === "done" && interrupted(r.live?.did);
                      return <span className={`ag-pill st-${cut ? "blocked" : vis}`}>{cut ? "Yarıda kaldı" : ownerWait ? "Kararını bekliyor" : STATE_LABEL[st] ?? st}</span>;
                    })()}
                    <span className={`ag-dot st-${vis}`} title={ownerWait ? "Kararını bekliyor" : STATE_LABEL[st] ?? st}>
                      {st === "idle" || st === "planned" || ownerWait ? <Moon size={12} /> : st === "working" ? <Loader2 size={12} className="spin" /> : <CircleDot size={12} />}
                    </span>
                  </div>
                  <div className="ag-model"><span className={`ag-model-badge pv-${provider(r.model)}`}>{modelLabel(r.model)}</span> {r.zaman ?? r.schedule}</div>
                  {r.status === "planned" ? (
                    <div className="ag-line muted">Planlı: henüz kurulmadı</div>
                  ) : (
                    <>
                      <div className="ag-line"><span className="muted">Son:</span> {r.live?.did || "—"} <span className="muted">({ago(r.live?.lastRun)})</span></div>
                      {r.live?.next && <div className="ag-line"><span className="muted">Sıradaki:</span> {r.live.next}</div>}
                      {r.live?.blockedOn && <div className="ag-line st-blocked"><CircleAlert size={12} /> {r.live.blockedOn}</div>}
                    </>
                  )}
                  <div className="ag-card-actions">
                    <button className="link-btn" onClick={() => onOpen(`${r.number} · ${r.name}: görev`, `roller/${r.id}/rol.md`)}>Görev</button>
                    <button className="link-btn" onClick={() => onOpen(`${r.number} · ${r.name}: defter`, `roller/${r.id}/defter.md`)}>Defter</button>
                    {r.id === "tech" && <button className="link-btn" onClick={() => onOpen(`${r.number} · ${r.name}: teknoloji listesi`, `roller/${r.id}/liste.md`)}>Liste</button>}
                    {r.id === "store" && <button className="link-btn" onClick={() => onOpen(`${r.number} · ${r.name}: bölümler`, `roller/${r.id}/liste.md`)}>Bölümler</button>}
                    {r.status === "active" && r.agent !== false && provider(r.model) === "claude" && <button className="link-btn" onClick={onRun}>Çalıştır</button>}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
      {snap.commits.length > 0 && (
        <section className="ag-team">
          <h3>Son hareketler</h3>
          <ul className="ag-commits">
            {snap.commits.map((c) => <li key={c.hash}><code>{c.hash}</code> {c.subject} <span className="muted">· {ago(c.date)}</span></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Onaylar
function Approvals({ snap, onDone }: { snap: AgentsSnapshot; onDone: () => void }) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const decide = async (a: AgentItem, d: "approved" | "rejected" | "revise") => {
    setBusy(a.name);
    await act(api.agents.decide(a.name, d, notes[a.name] ?? ""), onDone);
    setBusy(null);
  };
  const [fix, setFix] = useState<Record<string, { pick: string; note: string }>>({});
  const correct = async (a: AgentItem, pick: string, note: string) => {
    setBusy(a.name);
    await act(api.agents.correctDecision(a.name, a.fm.decision, pick, note), () => {
      const { [a.name]: _x, ...rest } = fix;
      setFix(rest);
      onDone();
    });
    setBusy(null);
  };
  return (
    <div className="ag-list">
      <p className="ag-hint">Ajanlar önemli işleri (build, mail, paylaşım, bağımlılık, silme, para, kural dosyaları) burada sorar. Gerisine yönetici karar verir.</p>
      {snap.approvals.pending.length === 0 && <div className="empty-state">Bekleyen onay yok.</div>}
      {snap.approvals.pending.map((a) => (
        <article key={a.name} className="ag-approval">
          <div className="ag-approval-meta">
            <span className="ag-pill">{({ "video-senaryo": "senaryo", "video-film": "film" } as Record<string, string>)[a.fm.action] ?? (a.fm.action || "istek")}</span> <span className="muted">{/^video-/.test(a.fm.action ?? "") ? "Video ekibi" : a.fm.from} · {ago(a.fm.created)}</span>
          </div>
          <div className="markdown" dangerouslySetInnerHTML={{ __html: html(a.body) }} />
          {a.fm.action === "video-film" && <p><button className="btn" onClick={() => void act(api.agents.openFilm(a.name).then(() => "Film açıldı"), () => undefined)}>▶ Filmi aç</button></p>}
          <div className="ag-approval-actions">
            <input className="text-input" placeholder="Notun (isteğe bağlı)" value={notes[a.name] ?? ""} onChange={(e) => setNotes({ ...notes, [a.name]: e.target.value })} />
            <button className="btn primary" disabled={busy === a.name} onClick={() => void decide(a, "approved")}><Check size={14} /> Onayla</button>
            {/^\d{4}-\d{2}-\d{2}-(design|video)-/.test(a.name) && <button className="btn" title="Önce ne değişsin yaz" disabled={busy === a.name || !(notes[a.name] ?? "").trim()} onClick={() => void decide(a, "revise")}>Düzelt</button>}
            <button className="btn danger" disabled={busy === a.name} onClick={() => void decide(a, "rejected")}><X size={14} /> Reddet</button>
          </div>
        </article>
      ))}
      {snap.approvals.decided.length > 0 && (
        <>
          <h3 className="ag-sub">Karar verilenler</h3>
          {snap.approvals.decided.map((a) => {
            const cur = a.fm.decision;
            const isDesign = /^\d{4}-\d{2}-\d{2}-design-/.test(a.name);
            const opts = (["approved", "rejected", ...(isDesign ? ["revise"] : [])] as string[]);
            const label: Record<string, string> = { approved: "Onayla", rejected: "Reddet", revise: "Düzelt" };
            const draft = fix[a.name];
            const note = draft?.note ?? a.fm.note ?? "";
            const pick = draft?.pick ?? cur;
            const changed = pick !== cur || note.trim() !== (a.fm.note ?? "");
            return (
              <div key={a.name} className="ag-row" style={{ flexWrap: "wrap" }}>
                <span className={`ag-pill ${cur === "approved" ? "ok" : "no"}`}>{cur === "approved" ? "onaylandı" : cur === "revise" ? "düzeltme istendi" : "reddedildi"}</span>
                {a.body.match(/^#\s+(.+)$/m)?.[1] ?? a.name} <span className="muted">· {ago(a.fm.decided)}{a.fm.corrected ? " · düzeltildi" : ""}</span>
                {!a.correct?.block && !draft && <button className="link-btn" onClick={() => setFix({ ...fix, [a.name]: { pick: cur, note: a.fm.note ?? "" } })}>Kararı düzelt</button>}
                {a.correct?.block && !/günden eski/.test(a.correct.block) && <span className="muted" title={a.correct.block}> · {a.correct.block}</span>}
                {draft && (
                  <div className="ag-approval-actions" style={{ flexBasis: "100%" }}>
                    {a.correct?.warn && <span className="muted">{a.correct.warn}</span>}
                    {opts.map((o) => (
                      <button key={o} className={`btn ${pick === o ? "primary" : ""}`} disabled={busy === a.name} onClick={() => setFix({ ...fix, [a.name]: { pick: o, note } })}>{label[o]}{o === cur ? " (şimdiki)" : ""}</button>
                    ))}
                    <input className="text-input" placeholder="Notun (isteğe bağlı)" value={note} onChange={(e) => setFix({ ...fix, [a.name]: { pick, note: e.target.value } })} />
                    <button className="btn primary" disabled={busy === a.name || !changed} onClick={() => void correct(a, pick, note)}>Kaydet</button>
                    <button className="btn" disabled={busy === a.name} onClick={() => { const { [a.name]: _x, ...rest } = fix; setFix(rest); }}>Vazgeç</button>
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Pano
function Board({ snap, onOpen, onDone }: { snap: AgentsSnapshot; onOpen: (t: string, rel: string) => void; onDone: () => void }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [forWho, setForWho] = useState<"claude" | "agy">("claude");
  const titleOf = (i: AgentItem) =>
    i.body.match(/^#\s+(.+)$/m)?.[1] ?? i.name.replace(/\.md$/, "").replace(/^\d{4}-\d{2}-\d{2}-/, "").replace(/-/g, " ");
  const col = (label: string, dir: string, items: AgentItem[]) => (
    <div className="ag-col">
      <h3>{label} <span className="muted">{items.length}</span></h3>
      {items.map((i) => (
        <button key={i.name} className="ag-ticket" onClick={() => onOpen(titleOf(i), `board/${dir}/${i.name}`)}>
          <span className="ag-ticket-title">{titleOf(i)}</span>
          <span className="muted">{i.fm.for === "agy" ? "Google" : "Claude"}{i.fm.score ? ` · puan ${i.fm.score}` : ""}{i.fm.bar ? ` · ${i.fm.bar}` : ""}</span>
        </button>
      ))}
    </div>
  );
  return (
    <div className="ag-board-wrap">
      <form className="ag-new" onSubmit={(e) => { e.preventDefault(); void act(api.agents.newTask(title, body, forWho), () => { setTitle(""); setBody(""); onDone(); }); }}>
        <input className="text-input" placeholder="Yeni görev başlığı (örn. Hakem doğruluğunu ölç)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea className="text-input" rows={2} placeholder="Ayrıntı (isteğe bağlı)" value={body} onChange={(e) => setBody(e.target.value)} />
        <div className="ag-new-row">
          <select className="text-input" value={forWho} onChange={(e) => setForWho(e.target.value as "claude" | "agy")}>
            <option value="claude">Claude ajanları</option>
            <option value="agy">Google (Antigravity)</option>
          </select>
          <button className="btn primary" type="submit" disabled={!title.trim()}><MessageSquarePlus size={14} /> Panoya ekle</button>
        </div>
      </form>
      <div className="ag-board">
        {col("Bekleyen", "inbox", snap.board.inbox)}
        {col("Yapılıyor", "doing", snap.board.doing)}
        {col("Bitti", "done", snap.board.done)}
        <div className="ag-col">
          <h3>Sonuçlar <span className="muted">{snap.board.results.length}</span></h3>
          {snap.board.results.map((n) => <button key={n} className="ag-ticket" onClick={() => onOpen(n, `board/results/${n}`)}><span className="ag-ticket-title">{n.replace(/\.md$/, "")}</span></button>)}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Raporlar
function Reports({ snap, onOpen, onDoc }: { snap: AgentsSnapshot; onOpen: (t: string, rel: string) => void; onDoc: (t: string, text: string) => void }) {
  const [items, setItems] = useState<ReportItem[]>([]);
  const [issues, setIssues] = useState<GhInfo["issues"]>([]);
  const [filter, setFilter] = useState<"all" | "cloud" | "pc">("all");
  const load = useCallback(() => {
    void api.hub.reports().then(setItems).catch(() => undefined);
    void api.hub.github(false).then((g) => setIssues(g.issues)).catch(() => undefined);
  }, []);
  useEffect(() => {
    load();
  }, [load, snap.appPath, snap.reports.length]);
  useEffect(() => api.hub.onSynced(() => load()), [load]);
  const shown = items.filter((r) => filter === "all" || r.origin === filter);
  const day = (iso: string) => (iso ? new Date(iso).toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
  return (
    <div className="ag-list">
      <div className="ag-viewswitch">
        {([["all", "Hepsi"], ["cloud", "Bulut (Claude)"], ["pc", "Bu PC (Antigravity)"]] as const).map(([k, label]) => (
          <button key={k} className={`ag-tab${filter === k ? " on" : ""}`} onClick={() => setFilter(k)}>{label}</button>
        ))}
      </div>
      {filter !== "pc" && issues.length > 0 && (
        <>
          <h3>GitHub</h3>
          {issues.map((i) => (
            <button key={`${i.repo}${i.number}`} className="ag-ticket hub-row" onClick={() => void api.hub.issue(i.repo, i.number).then((x) => onDoc(`#${i.number} · ${i.title}`, x)).catch((e) => toast(String(e), "error"))}>
              <span className="hub-tag cloud">GitHub #{i.number}</span><span className="ag-ticket-title">{i.title}</span><span className="muted small">{day(i.updatedAt)}</span>
            </button>
          ))}
          <h3>Raporlar</h3>
        </>
      )}
      {shown.length === 0 && <div className="muted ag-pad">Henüz yok</div>}
      {shown.map((r) => (
        <button key={r.rel} className="ag-ticket hub-row" onClick={() => onOpen(`${r.kind} · ${r.title}`, r.rel)}>
          <span className={`hub-tag ${r.origin}`}>{r.origin === "cloud" ? "Bulut" : "Bu PC"}</span>
          <span className="hub-kind">{r.kind}</span>
          <span className="ag-ticket-title">{r.title}</span>
          {r.pending && <span className="hub-tag pc">gönderiliyor</span>}
          <span className="muted small">{day(r.date)}</span>
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ Notlar
function Notes({ snap, onOpen, onDone }: { snap: AgentsSnapshot; onOpen: (t: string, rel: string) => void; onDone: () => void }) {
  const [text, setText] = useState("");
  const [who, setWho] = useState<string[]>([]);
  const toggle = (n: string) => setWho(who.includes(n) ? who.filter((x) => x !== n) : [...who, n]);
  return (
    <div className="ag-list">
      <p className="ag-hint">Verdiğin bilgi, seçtiğin ajanların defterine bağlanır (yönetici her çalışmada okur). Kimseyi seçmezsen herkes içindir.</p>
      <form className="ag-new" onSubmit={(e) => { e.preventDefault(); void act(api.agents.note(text, who.length ? who.join(", ") : "hepsi"), () => { setText(""); setWho([]); onDone(); }); }}>
        <textarea className="text-input" rows={3} placeholder="Örn. Bu hafta Kadıköy sahasında çekim yapacağım." value={text} onChange={(e) => setText(e.target.value)} />
        <div className="ag-chips">
          {snap.roles.filter((r) => r.model !== "none").map((r) => (
            <button type="button" key={r.id} className={`ag-chip${who.includes(r.number) ? " on" : ""}`} onClick={() => toggle(r.number)} title={r.ad ?? r.name}>{r.number} {(r.ad ?? r.name).split(" ")[0]}</button>
          ))}
        </div>
        <button className="btn primary" type="submit" disabled={!text.trim()}><MessageSquarePlus size={14} /> Notu kaydet</button>
      </form>
      <button className="btn" onClick={() => onOpen("Sahip notları", "sahip-notlari.md")}><FileText size={14} /> Tüm notlar</button>
    </div>
  );
}

// ------------------------------------------------------------------ Calistir
function Runs({ snap, cfg, onChooseApp }: { snap: AgentsSnapshot; cfg: AgentsConfig | null; onChooseApp: () => void }) {
  const runnable = snap.roles.filter((r) => r.status === "active" && r.agent !== false && provider(r.model) === "claude");
  const [role, setRole] = useState(runnable[0]?.id ?? "");
  const [task, setTask] = useState("");
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const [live, setLive] = useState<AgentRunEvent[]>([]);
  const running = runs.some((r) => !r.ended);

  useEffect(() => {
    void api.agents.runs().then((list) => {
      setRuns(list);
      setLive((prev) => (prev.length ? prev : list[0]?.events ?? []));
    });
    return api.agents.onEvent((e) => {
      setLive((l) => [...l.slice(-300), e]);
      if (e.kind === "start" || e.kind === "end") void api.agents.runs().then(setRuns);
    });
  }, []);

  const start = async () => {
    try {
      setLive([]);
      const started = await api.agents.run(role, task);
      if (started.startsWith("mesaj:")) toast(started.slice(6));
      void api.agents.runs().then(setRuns);
    } catch (e) {
      toast(String((e as Error).message || e), "error");
    }
  };

  return (
    <div className="ag-list">
      <p className="ag-hint">Acil işte bir ajanı şimdi bu PC'de çalıştırır (Claude Pro kotanı kullanır, internet gerekir). Aynı anda tek ajan çalışır; işler sırayla.</p>
      {!cfg?.appPath && <div className="ag-error"><CircleAlert size={14} /> Uygulama reposu seçilmedi. <button className="btn" onClick={onChooseApp}>Aktif uygulama klasörünü seç (örn. version7)</button></div>}
      {cfg?.appPath && <p className="ag-hint">Uygulama reposu: <b>{cfg.appPath.split(/[\\/]/).filter(Boolean).pop()}</b> · değiştirmek için Merkez → Aktif Repolar → <b>Aktif Yap</b>.</p>}
      <div className="ag-new">
        <div className="ag-new-row">
          <select className="text-input" value={role} onChange={(e) => setRole(e.target.value)}>
            {runnable.map((r) => <option key={r.id} value={r.id}>{r.number} · {r.ad ?? r.name} ({modelLabel(r.model)})</option>)}
          </select>
          {running ? (
            <button className="btn danger" onClick={() => void api.agents.stop()}><Square size={14} /> Durdur</button>
          ) : (
            <button className="btn primary" onClick={() => void start()} disabled={!role}><Play size={14} /> Hemen çalıştır</button>
          )}
        </div>
        <textarea className="text-input" rows={2} placeholder="Görev (boş bırakırsan panodaki en önemli işini alır)" value={task} onChange={(e) => setTask(e.target.value)} />
      </div>
      {live.length > 0 && (
        <div className="ag-log">
          {live.map((e, i) => <div key={i} className={`ag-log-line k-${e.kind}`}><span className="muted">{new Date(e.at).toLocaleTimeString("tr-TR")}</span> {e.text}</div>)}
        </div>
      )}
      {runs.length > 0 && (
        <>
          <h3 className="ag-sub">Son çalıştırmalar</h3>
          {runs.map((r) => (
            <div key={r.id} className="ag-row">
              <span className={`ag-pill ${r.ended ? (r.ok ? "ok" : "no") : ""}`}>{r.ended ? (r.ok ? "bitti" : "hata") : "çalışıyor"}</span>
              {r.role} <span className="muted">· {new Date(r.started).toLocaleString("tr-TR")}</span>
              {r.summary && <div className="ag-run-summary">{r.summary}</div>}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
