import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import Games, { type Pick } from "./games/games";
import { supabase } from "./lib/supabase";
import { attachUser, detachUser, setAccessToken, snapshotMeta, subscribe, type SyncStatus } from "./lib/cloudSave";
import { AccountBar, AuthModal } from "./Account";

export default function Portal() {
  const [pick, setPick] = useState<Pick>("menu");
  const [gameKey, setGameKey] = useState(1);
  const [busy, setBusy] = useState<string | null>("Startar…");
  const [session, setSession] = useState<Session | null>(null);
  const [sync, setSync] = useState<SyncStatus | null>(null);
  const [modal, setModal] = useState<null | "login" | "signup">(null);
  const userRef = useRef<string | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => subscribe(setSync), []);

  const handleSession = useCallback((s: Session | null) => {
    setSession(s);
    setAccessToken(s?.access_token ?? null);
    const id = s?.user?.id ?? null;
    if (id === userRef.current) { setBusy(null); return; }
    userRef.current = id;
    // Kör byten i ordning; avmontera spelet medan sparningar hämtas.
    queue.current = queue.current.then(async () => {
      const meta = snapshotMeta();
      setBusy(id ? "Hämtar dina sparningar…" : "Loggar ut…");
      await new Promise((r) => setTimeout(r, 80));
      try {
        if (id) await attachUser(id, s?.access_token ?? null, meta);
        else await detachUser();
      } catch (e) { console.warn("Synk misslyckades", e); }
      setGameKey((k) => k + 1);
      setBusy(null);
    });
  }, []);

  useEffect(() => {
    let alive = true;
    const { data } = supabase.auth.onAuthStateChange((_ev, s) => {
      // Skjut upp så att vi inte anropar Supabase inifrån auth-callbacken.
      setTimeout(() => { if (alive) handleSession(s); }, 0);
    });
    const failSafe = setTimeout(() => setBusy((b) => (b === "Startar…" ? null : b)), 4000);
    return () => { alive = false; data.subscription.unsubscribe(); clearTimeout(failSafe); };
  }, [handleSession]);

  const logout = async () => {
    setBusy("Sparar och loggar ut…");
    await detachUser().catch(() => undefined);
    await supabase.auth.signOut().catch(() => undefined);
  };

  const top = (
    <AccountBar session={session} sync={sync} onLogin={() => setModal("login")} onSignup={() => setModal("signup")} onLogout={logout} />
  );

  return (
    <>
      {busy ? (
        <div style={{ position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(180deg,#6fb6ea,#f6d9a8)", fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif", color: "#17324f", fontWeight: 800, fontSize: 18, zIndex: 50 }}>
          <div style={{ background: "rgba(255,255,255,0.85)", padding: "16px 22px", borderRadius: 16, boxShadow: "0 8px 30px rgba(0,0,0,0.15)" }}>{busy}</div>
        </div>
      ) : (
        <Games pick={pick} setPick={setPick} gameKey={gameKey} top={top} />
      )}
      {modal && <AuthModal mode={modal} setMode={setModal} onClose={() => setModal(null)} />}
    </>
  );
}
