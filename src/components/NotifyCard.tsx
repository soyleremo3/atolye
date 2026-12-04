/**
 * Rapor & Bildirim Kanallari karti (Merkez):
 *  - Windows masustu bildirimi · Telegram Bot (gunluk + acil) · Gmail (haftalik/aylik arsiv) · GitHub Issue
 *  - Token ve sifreler Windows DPAPI ile sifreli saklanir, bu ekrana acik halde hic donmez.
 */
import { useCallback, useEffect, useState } from "react";
import { Bell, Loader2, Mail, Send, Settings2, TriangleAlert } from "lucide-react";
import { api, type NotifyStatus } from "../api";
import { toast } from "../store";

const errText = (e: unknown) => String((e as Error)?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

export function NotifyCard({ active }: { active: boolean }) {
  const [st, setSt] = useState<NotifyStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const [desktopEnabled, setDesktopEnabled] = useState(true);
  const [telegramEnabled, setTelegramEnabled] = useState(false);
  const [telegramChatId, setTelegramChatId] = useState("");
  const [telegramToken, setTelegramToken] = useState("");
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [gmailUser, setGmailUser] = useState("");
  const [gmailTo, setGmailTo] = useState("");
  const [gmailAppPassword, setGmailAppPassword] = useState("");
  const [githubIssueEnabled, setGithubIssueEnabled] = useState(true);

  const syncForm = (n: NotifyStatus) => {
    setSt(n);
    setDesktopEnabled(n.desktopEnabled);
    setTelegramEnabled(n.telegramEnabled);
    setTelegramChatId(n.telegramChatId);
    setEmailEnabled(n.emailEnabled);
    setGmailUser(n.gmailUser);
    setGmailTo(n.gmailTo);
    setGithubIssueEnabled(n.githubIssueEnabled);
  };

  const load = useCallback(async () => {
    const n = await api.notify.status().catch(() => null);
    if (n) syncForm(n);
  }, []);

  useEffect(() => {
    if (active) void load();
  }, [active, load]);

  const save = async () => {
    setBusy(true);
    try {
      const next = await api.notify.save({
        desktopEnabled,
        telegramEnabled,
        telegramChatId,
        ...(telegramToken.trim() ? { telegramToken: telegramToken.trim() } : {}),
        emailEnabled,
        gmailUser,
        gmailTo: gmailTo.trim() || gmailUser.trim(),
        ...(gmailAppPassword.trim() ? { gmailAppPassword: gmailAppPassword.trim() } : {}),
        githubIssueEnabled,
      });
      syncForm(next);
      setTelegramToken("");
      setGmailAppPassword("");
      toast("Bildirim ayarları şifreli olarak kaydedildi.");
    } catch (e) {
      toast(errText(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const deliverNow = async () => {
    setBusy(true);
    try {
      const next = await api.notify.deliver();
      syncForm(next);
      toast(
        next.lastErrors.length
          ? `Dağıtım tamamlandı ama ${next.lastErrors.length} kanal hatası var.`
          : next.lastDeliveredCount > 0
            ? `${next.lastDeliveredCount} yeni rapor/uyarı iletildi.`
            : "Yeni bekleyen rapor yok; tüm kanallar güncel.",
        next.lastErrors.length ? "error" : undefined
      );
    } catch (e) {
      toast(errText(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const runTest = async (ch: "desktop" | "telegram" | "email") => {
    setBusy(true);
    try {
      if (ch !== "desktop") {
        const next = await api.notify.save({
          desktopEnabled,
          telegramEnabled,
          telegramChatId,
          ...(telegramToken.trim() ? { telegramToken: telegramToken.trim() } : {}),
          emailEnabled,
          gmailUser,
          gmailTo: gmailTo.trim() || gmailUser.trim(),
          ...(gmailAppPassword.trim() ? { gmailAppPassword: gmailAppPassword.trim() } : {}),
          githubIssueEnabled,
        });
        syncForm(next);
        setTelegramToken("");
        setGmailAppPassword("");
      }
      const msg = await api.notify.test(ch);
      toast(msg);
    } catch (e) {
      toast(errText(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const tgReady = !!st && st.telegramEnabled && st.hasTelegramToken && !!st.telegramChatId;
  const mailReady = !!st && st.emailEnabled && st.hasGmailPassword && !!st.gmailUser;

  return (
    <section className="hub-card hub-notify">
      <h3>
        <Bell size={16} /> Rapor &amp; Bildirim Kanalları
        <button className="btn small hub-more" onClick={() => void deliverNow()} disabled={busy} title="Bekleyen raporları tüm kanallara gönder">
          {busy ? <Loader2 size={12} className="spin" /> : <Send size={12} />} Şimdi Dağıt
        </button>
        <button className="btn small" onClick={() => setOpen((v) => !v)}>
          <Settings2 size={12} /> {open ? "Kapat" : "Ayarlar"}
        </button>
      </h3>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 6 }}>
        <span className={`hub-tag ${st?.desktopEnabled ? "live" : "pc"}`}>Windows: {st?.desktopEnabled ? "açık" : "kapalı"}</span>
        <span className={`hub-tag ${tgReady ? "live" : "warn"}`}>Telegram: {tgReady ? "hazır" : "kurulum bekliyor"}</span>
        <span className={`hub-tag ${mailReady ? "live" : "warn"}`}>Gmail: {mailReady ? "hazır" : "kurulum bekliyor"}</span>
        <span className={`hub-tag ${st?.githubIssueEnabled ? "live" : "pc"}`}>GitHub Issue: {st?.githubIssueEnabled ? "açık" : "kapalı"}</span>
        <button className="btn small" style={{ marginLeft: "auto" }} onClick={() => void runTest("desktop")} disabled={busy}>
          Windows Test
        </button>
      </div>

      {st && st.lastErrors.length > 0 && (
        <div className="ag-error" style={{ marginBottom: 6 }}>
          <TriangleAlert size={14} /> Son dağıtımda {st.lastErrors.length} hata:{" "}
          {st.lastErrors.slice(0, 2).map((e) => `[${e.channel}] ${e.error}`).join(" · ")}
        </div>
      )}

      {!open && (
        <p className="muted small">
          Günlük özet &amp; acil onaylar → Atölye + Windows + Telegram · Haftalık/aylık rapor → + Gmail + GitHub Issue.
          {st?.lastRunAt ? ` Son kontrol: ${new Date(st.lastRunAt).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}` : ""}
        </p>
      )}

      {open && (
        <div style={{ display: "grid", gap: 8, marginTop: 8, fontSize: 12 }}>
          <label className="hub-check">
            <input type="checkbox" checked={desktopEnabled} onChange={(e) => setDesktopEnabled(e.target.checked)} />
            Windows masaüstü bildirimleri (tıklayınca Atölye açılır)
          </label>
          <label className="hub-check">
            <input type="checkbox" checked={githubIssueEnabled} onChange={(e) => setGithubIssueEnabled(e.target.checked)} />
            Haftalık raporu yerel GitHub CLI (`gh`) ile Issue olarak aç
          </label>

          <div style={{ borderTop: "1px solid var(--border)", paddingTop: 8 }}>
            <label className="hub-check">
              <input type="checkbox" checked={telegramEnabled} onChange={(e) => setTelegramEnabled(e.target.checked)} />
              <b>Telegram Bot</b> (günlük kısa özet, onaylar, kritik uyarılar)
            </label>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
              <input
                type="password"
                value={telegramToken}
                onChange={(e) => setTelegramToken(e.target.value)}
                placeholder={st?.hasTelegramToken ? "Token kayıtlı (değiştirmek için yaz)" : "Bot Token (@BotFather)"}
                style={{ flex: 1, minWidth: 180, padding: "4px 6px" }}
              />
              <input
                type="text"
                value={telegramChatId}
                onChange={(e) => setTelegramChatId(e.target.value)}
                placeholder="Chat ID (örn. 123456789)"
                style={{ width: 150, padding: "4px 6px" }}
              />
              <button className="btn small" onClick={() => void runTest("telegram")} disabled={busy}>
                <Send size={11} /> Telegram Test
              </button>
            </div>
            <div className="muted small" style={{ marginTop: 2 }}>
              Kurulum: Telegram&apos;da <code>@BotFather</code> → <code>/newbot</code> ile token al; yeni botuna bir mesaj atıp Chat ID&apos;ni gir.
            </div>
          </div>

          <div style={{ borderTop: "1px solid var(--border)", paddingTop: 8 }}>
            <label className="hub-check">
              <input type="checkbox" checked={emailEnabled} onChange={(e) => setEmailEnabled(e.target.checked)} />
              <b>Gmail Arşiv</b> (haftalık &amp; aylık kapsamlı raporlar)
            </label>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
              <input
                type="email"
                value={gmailUser}
                onChange={(e) => setGmailUser(e.target.value)}
                placeholder="Gmail adresin"
                style={{ flex: 1, minWidth: 160, padding: "4px 6px" }}
              />
              <input
                type="email"
                value={gmailTo}
                onChange={(e) => setGmailTo(e.target.value)}
                placeholder="Alıcı (boş = aynı adres)"
                style={{ flex: 1, minWidth: 150, padding: "4px 6px" }}
              />
              <input
                type="password"
                value={gmailAppPassword}
                onChange={(e) => setGmailAppPassword(e.target.value)}
                placeholder={st?.hasGmailPassword ? "Şifre kayıtlı (değiştirmek için yaz)" : "16 haneli Uygulama Şifresi"}
                style={{ flex: 1, minWidth: 170, padding: "4px 6px" }}
              />
              <button className="btn small" onClick={() => void runTest("email")} disabled={busy}>
                <Mail size={11} /> Gmail Test
              </button>
            </div>
            <div className="muted small" style={{ marginTop: 2 }}>
              Kurulum: Google Hesabı → Güvenlik → 2 Adımlı Doğrulama → Uygulama Şifreleri (16 haneli kod; Windows DPAPI ile şifreli saklanır).
            </div>
          </div>

          <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
            <button className="btn small primary" onClick={() => void save()} disabled={busy}>
              Kaydet
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
