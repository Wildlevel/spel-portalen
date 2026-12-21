import { useState, type CSSProperties, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./lib/supabase";
import type { SyncStatus } from "./lib/cloudSave";

const font = "system-ui, -apple-system, 'Segoe UI', sans-serif";
const btn = (primary: boolean): CSSProperties => ({
  border: primary ? "none" : "1.5px solid rgba(23,50,79,0.25)", borderRadius: 999, padding: "8px 14px", fontWeight: 800, fontSize: 14,
  background: primary ? "#d9741a" : "rgba(255,255,255,0.9)", color: primary ? "#fff" : "#17324f", cursor: "pointer", fontFamily: font, whiteSpace: "nowrap",
});

function pill(sync: SyncStatus | null, loggedIn: boolean) {
  if (!loggedIn) return { text: "Sparat lokalt (gäst)", bg: "#fff4d6", fg: "#7a4b00" };
  switch (sync?.state) {
    case "loading": return { text: "Hämtar från konto…", bg: "#e4efff", fg: "#1d4f91" };
    case "saving": return { text: "Sparar på konto…", bg: "#e4efff", fg: "#1d4f91" };
    case "error": return { text: "Kunde inte spara – försöker igen", bg: "#ffe1de", fg: "#a12a1d" };
    default: return { text: "Sparat på konto ✓", bg: "#dff5e3", fg: "#1f6b34" };
  }
}

export function AccountBar(props: { session: Session | null; sync: SyncStatus | null; onLogin: () => void; onSignup: () => void; onLogout: () => void }) {
  const { session, sync } = props;
  const user = session?.user;
  const name = (user?.user_metadata?.display_name as string | undefined) || user?.email?.split("@")[0] || "";
  const p = pill(sync, !!user);
  return (
    <div data-testid="account-bar" style={{ fontFamily: font, background: "rgba(255,255,255,0.82)", backdropFilter: "blur(6px)", borderRadius: 18, padding: "10px 12px", marginBottom: 14, boxShadow: "0 6px 20px rgba(23,50,79,0.12)", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, justifyContent: "space-between" }}>
      <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 900, color: "#17324f", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 220 }}>
          {user ? "Hej " + name + "!" : "Spela som gäst"}
        </div>
        <span data-testid="sync-pill" style={{ marginTop: 3, alignSelf: "flex-start", fontSize: 12, fontWeight: 800, padding: "3px 9px", borderRadius: 999, background: p.bg, color: p.fg }}>{p.text}</span>
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        {user ? (
          <button type="button" style={btn(false)} onClick={props.onLogout}>Logga ut</button>
        ) : (
          <>
            <button type="button" style={btn(false)} onClick={props.onLogin}>Logga in</button>
            <button type="button" style={btn(true)} onClick={props.onSignup}>Skapa konto</button>
          </>
        )}
      </div>
      {!user && (
        <div style={{ flexBasis: "100%", fontSize: 12, color: "#2a4360", fontWeight: 600 }}>
          Skapa ett konto så sparas alla fyra spel automatiskt och följer med till andra mobiler och datorer.
        </div>
      )}
    </div>
  );
}

function sv(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes("invalid login")) return "Fel e-post eller lösenord.";
  if (m.includes("email not confirmed")) return "Du behöver bekräfta din e-post först. Klicka på länken i mejlet vi skickade och logga sedan in här.";
  if (m.includes("already registered") || m.includes("already been registered")) return "Det finns redan ett konto med den e-postadressen. Logga in i stället.";
  if (m.includes("password") && (m.includes("6") || m.includes("short") || m.includes("weak"))) return "Lösenordet måste vara minst 6 tecken.";
  if (m.includes("rate limit") || m.includes("too many") || m.includes("security purposes")) return "För många försök just nu. Vänta en stund och försök igen.";
  if (m.includes("invalid") && m.includes("email")) return "E-postadressen ser inte giltig ut.";
  if (m.includes("not authorized") || m.includes("sending") || m.includes("confirmation email")) return "Vi kunde inte skicka bekräftelsemejlet just nu. Försök igen senare.";
  if (m.includes("signups not allowed") || m.includes("signup is disabled")) return "Det går inte att skapa nya konton just nu.";
  if (m.includes("fetch") || m.includes("network")) return "Ingen kontakt med servern. Kontrollera din uppkoppling.";
  return "Något gick fel: " + msg;
}

export function AuthModal(props: { mode: "login" | "signup"; setMode: (m: "login" | "signup") => void; onClose: () => void }) {
  const { mode } = props;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null); setInfo(null);
    const em = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { setErr("Skriv en giltig e-postadress."); return; }
    if (password.length < 6) { setErr("Lösenordet måste vara minst 6 tecken."); return; }
    setLoading(true);
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: em, password,
          options: { data: { display_name: name.trim().slice(0, 24) || undefined }, emailRedirectTo: window.location.origin },
        });
        if (error) { setErr(sv(error.message)); return; }
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) { setErr(sv("already registered")); return; }
        if (data.session) { props.onClose(); return; }
        setInfo("Kontot är skapat! Vi har skickat ett bekräftelsemejl till " + em + ". Öppna mejlet och klicka på länken (kolla även skräpposten). Kom sedan tillbaka hit och logga in – då sparas allt på ditt konto.");
        props.setMode("login");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: em, password });
        if (error) { setErr(sv(error.message)); return; }
        props.onClose();
      }
    } catch (x) {
      setErr(sv(String((x as Error)?.message || x)));
    } finally { setLoading(false); }
  };

  const input: CSSProperties = { width: "100%", padding: "11px 12px", borderRadius: 12, border: "1.5px solid #c9d6e6", fontSize: 16, fontFamily: font, outline: "none", background: "#fff", color: "#17324f" };
  const label: CSSProperties = { display: "block", fontSize: 13, fontWeight: 800, color: "#2a4360", margin: "10px 0 4px" };
  return (
    <div role="dialog" aria-modal="true" aria-label={mode === "signup" ? "Skapa konto" : "Logga in"} data-testid="auth-modal"
      onClick={(e) => { if (e.target === e.currentTarget) props.onClose(); }}
      style={{ position: "fixed", inset: 0, zIndex: 100, background: "rgba(10,25,45,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, fontFamily: font }}>
      <div style={{ width: "100%", maxWidth: 380, background: "#fff", borderRadius: 20, padding: "18px 18px 16px", boxShadow: "0 20px 60px rgba(0,0,0,0.3)", position: "relative" }}>
        <button type="button" aria-label="Stäng" onClick={props.onClose} style={{ position: "absolute", top: 10, right: 10, border: "none", background: "#eef2f7", width: 32, height: 32, borderRadius: 999, fontSize: 18, fontWeight: 900, color: "#17324f", cursor: "pointer" }}>×</button>
        <div style={{ display: "flex", gap: 6, background: "#eef2f7", borderRadius: 999, padding: 4, marginRight: 40 }}>
          {(["login", "signup"] as const).map((m) => (
            <button key={m} type="button" onClick={() => { props.setMode(m); setErr(null); }}
              style={{ flex: 1, border: "none", borderRadius: 999, padding: "8px 10px", fontWeight: 800, fontSize: 14, fontFamily: font, cursor: "pointer", background: mode === m ? "#fff" : "transparent", color: "#17324f", boxShadow: mode === m ? "0 2px 6px rgba(0,0,0,0.1)" : "none" }}>
              {m === "login" ? "Logga in" : "Skapa konto"}
            </button>
          ))}
        </div>
        <form onSubmit={submit} noValidate>
          <label style={label} htmlFor="sp-email">E-post</label>
          <input id="sp-email" style={input} type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="du@exempel.se" />
          <label style={label} htmlFor="sp-pass">Lösenord</label>
          <input id="sp-pass" style={input} type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Minst 6 tecken" />
          {mode === "signup" && (
            <>
              <label style={label} htmlFor="sp-name">Spelarnamn (valfritt)</label>
              <input id="sp-name" style={input} type="text" maxLength={24} value={name} onChange={(e) => setName(e.target.value)} placeholder="T.ex. Rävkungen" />
            </>
          )}
          {err && <div role="alert" style={{ marginTop: 12, background: "#ffe1de", color: "#a12a1d", borderRadius: 12, padding: "9px 11px", fontSize: 13.5, fontWeight: 700 }}>{err}</div>}
          {info && <div role="status" style={{ marginTop: 12, background: "#dff5e3", color: "#1f6b34", borderRadius: 12, padding: "9px 11px", fontSize: 13.5, fontWeight: 700 }}>{info}</div>}
          <button type="submit" disabled={loading} style={{ ...btn(true), width: "100%", marginTop: 14, padding: "12px 14px", fontSize: 16, opacity: loading ? 0.7 : 1 }}>
            {loading ? "Vänta…" : mode === "signup" ? "Skapa konto" : "Logga in"}
          </button>
          <div style={{ marginTop: 10, fontSize: 12, color: "#4a5d75", textAlign: "center" }}>
            {mode === "signup" ? "Dina framsteg i alla fyra spel sparas automatiskt på kontot." : "Dina sparningar hämtas automatiskt när du loggar in."}
          </div>
        </form>
      </div>
    </div>
  );
}
