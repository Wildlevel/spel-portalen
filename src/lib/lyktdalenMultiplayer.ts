import { supabase } from "./supabase";
import type { RealtimeChannel } from "@supabase/supabase-js";

// Lyktdalen – multiplayer i realtid via Supabase Realtime (presence + broadcast).
// Kräver inga databastabeller och fungerar för både inloggade spelare och gäster.

export type MpMove = { id: string; name: string; color: string; level: number; x: number; z: number; rotY: number; moving: boolean; action: string; animT: number; weapon: string; ts: number };
export type MpRemote = {
  id: string; name: string; color: string; level: number;
  x: number; z: number; rotY: number;           // utjämnad (visad) position
  tx: number; tz: number; trot: number;          // senast mottagna målposition
  moving: boolean; action: string; animT: number; weapon: string;
  walk: number; mov: number; seen: number; placed: boolean;
};
export type MpChat = { key: number; kind: "chat" | "sys"; id?: string; name?: string; color?: string; text: string; at: number };
export type MpLocal = { x: number; z: number; rotY: number; moving: boolean; action: string; animT: number; weapon: string; level: number };

export type MpHandle = {
  readonly id: string;
  name: string;
  color: string;
  connected: boolean;
  remotes: Map<string, MpRemote>;
  chat: MpChat[];
  bubbles: Map<string, { text: string; until: number }>;
  unread: number;
  version: number;
  setName: (n: string) => void;
  sendChat: (text: string) => void;
  update: (dt: number, local: MpLocal | null) => void;
  dispose: () => void;
};

const NAME_KEY = "lyktdalen-mp-namn";
const ID_KEY = "lyktdalen-mp-id";
const COLORS = ["#b5433a", "#3a6fb5", "#c9a227", "#7a4fb5", "#2f9e8f", "#d2702a", "#b54f8a", "#5a8f2f", "#8a5a3a", "#3f8fb5", "#a03a6a", "#6a7a2a"];
const ADJ = ["Äventyrare", "Resenär", "Vandrare", "Lyktbärare", "Stigfinnare", "Upptäckare"];

export function sanitizeName(s: string): string {
  return String(s || "").replace(/[<>&"'`\\\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
}

function hashStr(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

function sessionId(): string {
  try {
    const v = sessionStorage.getItem(ID_KEY);
    if (v) return v;
  } catch { /* ignore */ }
  const id = "p" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  try { sessionStorage.setItem(ID_KEY, id); } catch { /* ignore */ }
  return id;
}

function guestName(): string {
  try { const v = sanitizeName(localStorage.getItem(NAME_KEY) || ""); if (v) return v; } catch { /* ignore */ }
  const n = ADJ[Math.floor(Math.random() * ADJ.length)] + " " + (1 + Math.floor(Math.random() * 99));
  try { localStorage.setItem(NAME_KEY, n); } catch { /* ignore */ }
  return n;
}

export function startLyktdalenMultiplayer(): MpHandle {
  const id = sessionId();
  let name = guestName();
  const color = COLORS[hashStr(id) % COLORS.length];
  const remotes = new Map<string, MpRemote>();
  const bubbles = new Map<string, { text: string; until: number }>();
  const chat: MpChat[] = [];
  let chatKey = 0;
  let ch: RealtimeChannel | null = null;
  let disposed = false;
  let joined = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectAttempts = 0;
  let lastSent = 0, lastTrack = 0;
  let prev: MpLocal | null = null;
  let sendAcc = 0;
  const known = new Set<string>();
  let syncedOnce = false;

  const h: MpHandle = {
    id, name, color, connected: false, remotes, chat, bubbles, unread: 0, version: 0,
    setName(n: string) {
      const s = sanitizeName(n);
      if (!s) return;
      name = s; h.name = s;
      try { localStorage.setItem(NAME_KEY, s); } catch { /* ignore */ }
      h.version++;
      track(true);
      sendMove(true);
    },
    sendChat(text: string) {
      const t = String(text || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 120);
      if (!t) return;
      pushChat({ kind: "chat", id, name, color, text: t, at: Date.now() });
      bubbles.set(id, { text: t, until: performance.now() + 5000 });
      if (ch && joined) ch.send({ type: "broadcast", event: "chat", payload: { id, name, color, text: t } }).catch(() => undefined);
    },
    update(dt: number, local: MpLocal | null) {
      const now = performance.now();
      // smooth remote players toward their latest target
      for (const r of remotes.values()) {
        if (!r.placed) { r.x = r.tx; r.z = r.tz; r.rotY = r.trot; r.placed = true; }
        const k = 1 - Math.exp(-dt * 9);
        const dx = r.tx - r.x, dz = r.tz - r.z;
        if (Math.hypot(dx, dz) > 12) { r.x = r.tx; r.z = r.tz; } else { r.x += dx * k; r.z += dz * k; }
        let dr = r.trot - r.rotY; while (dr > Math.PI) dr -= Math.PI * 2; while (dr < -Math.PI) dr += Math.PI * 2;
        r.rotY += dr * k;
        const walking = r.moving || Math.hypot(dx, dz) > 0.08;
        r.mov += ((walking ? 1 : 0) - r.mov) * Math.min(1, dt * 8);
        r.walk += dt * 9 * Math.max(0.2, r.mov);
        if (r.action) r.animT = (r.animT + dt * (r.action === "slash" ? 1.25 : 1.2)) % 1;
        if (now - r.seen > 20000) { remotes.delete(r.id); known.delete(r.id); h.version++; }
      }
      for (const [k2, b] of bubbles) if (now > b.until) bubbles.delete(k2);
      // Keep the latest local position while disconnected so a reconnect never announces 0,0.
      if (local) lastLocal = { ...local };
      if (!local || !ch || !joined) return;
      sendAcc += dt;
      if (sendAcc < 1 / 12) return;
      sendAcc = 0;
      const changed = !prev || Math.hypot(prev.x - local.x, prev.z - local.z) > 0.01 || Math.abs(prev.rotY - local.rotY) > 0.02 || prev.action !== local.action || prev.moving !== local.moving || prev.weapon !== local.weapon || prev.level !== local.level;
      if (changed || now - lastSent > 2000) { prev = { ...local }; sendMove(false, local); }
      if (now - lastTrack > 5000) track(false, local);
    },
    dispose() {
      disposed = true;
      if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
      if (ch) { const c = ch; ch = null; joined = false; try { c.untrack().catch(() => undefined); } catch { /* ignore */ } supabase.removeChannel(c).catch(() => undefined); }
      remotes.clear();
    },
  };

  const pushChat = (m: Omit<MpChat, "key">) => { chat.push({ ...m, key: ++chatKey }); if (chat.length > 30) chat.shift(); h.version++; };
  const sys = (text: string) => pushChat({ kind: "sys", text, at: Date.now() });

  const payload = (l: MpLocal | null) => ({
    id, name, color, level: l ? l.level : 1,
    x: l ? Math.round(l.x * 100) / 100 : 0, z: l ? Math.round(l.z * 100) / 100 : 0, rotY: l ? Math.round(l.rotY * 100) / 100 : 0,
    moving: l ? l.moving : false, action: l ? l.action : "", animT: l ? Math.round(l.animT * 100) / 100 : 0, weapon: l ? l.weapon : "", ts: Date.now(),
  });
  let lastLocal: MpLocal | null = null;
  const sendMove = (force: boolean, l?: MpLocal | null) => {
    if (l) lastLocal = l;
    if (!ch || !joined) return;
    lastSent = performance.now();
    ch.send({ type: "broadcast", event: "move", payload: payload(lastLocal) }).catch(() => undefined);
    void force;
  };
  const track = (force: boolean, l?: MpLocal | null) => {
    if (l) lastLocal = l;
    if (!ch || !joined) return;
    lastTrack = performance.now();
    ch.track(payload(lastLocal)).catch(() => undefined);
    void force;
  };

  const upsert = (p: Partial<MpMove> & { id?: string }) => {
    if (!p || typeof p.id !== "string" || p.id === id) return;
    const now = performance.now();
    let r = remotes.get(p.id);
    if (!r) {
      r = { id: p.id, name: "Äventyrare", color: COLORS[hashStr(p.id) % COLORS.length], level: 1, x: 0, z: 0, rotY: 0, tx: 0, tz: 0, trot: 0, moving: false, action: "", animT: 0, weapon: "", walk: 0, mov: 0, seen: now, placed: false };
      remotes.set(p.id, r);
      h.version++;
    }
    if (typeof p.name === "string") r.name = sanitizeName(p.name) || r.name;
    if (typeof p.color === "string" && /^#[0-9a-fA-F]{6}$/.test(p.color)) r.color = p.color;
    if (typeof p.level === "number" && isFinite(p.level)) r.level = Math.max(1, Math.min(99, Math.floor(p.level)));
    if (typeof p.x === "number" && isFinite(p.x) && typeof p.z === "number" && isFinite(p.z)) {
      // presence payloads sent before the player started may carry 0,0 – ignore those
      if (!(p.x === 0 && p.z === 0)) { r.tx = p.x; r.tz = p.z; }
    }
    if (typeof p.rotY === "number" && isFinite(p.rotY)) r.trot = p.rotY;
    if (typeof p.moving === "boolean") r.moving = p.moving;
    if (typeof p.action === "string") { if (p.action !== r.action && typeof p.animT !== "number") r.animT = 0; r.action = p.action.slice(0, 12); }
    if (typeof p.animT === "number" && isFinite(p.animT)) r.animT = p.animT;
    if (typeof p.weapon === "string") r.weapon = p.weapon.slice(0, 12);
    r.seen = now;
  };

  const syncPresence = () => {
    if (!ch) return;
    const st = ch.presenceState() as Record<string, Array<Record<string, unknown>>>;
    const present = new Set<string>();
    for (const key of Object.keys(st)) {
      const metas = st[key];
      const m = metas && metas.length ? metas[metas.length - 1] : null;
      const pid = (m && typeof m.id === "string" ? m.id : key);
      if (pid === id) continue;
      present.add(pid);
      if (m) upsert(m as Partial<MpMove> & { id?: string });
    }
    for (const pid of present) {
      if (!known.has(pid)) {
        known.add(pid);
        if (syncedOnce) { const r = remotes.get(pid); sys((r ? r.name : "En äventyrare") + " kom till Lyktdalen"); }
      }
    }
    for (const pid of [...known]) {
      if (!present.has(pid)) {
        const r = remotes.get(pid);
        known.delete(pid);
        remotes.delete(pid);
        sys((r ? r.name : "En äventyrare") + " lämnade Lyktdalen");
        h.version++;
      }
    }
    syncedOnce = true;
    h.version++;
  };

  const scheduleReconnect = () => {
    if (disposed || reconnectTimer) return;
    joined = false;
    h.connected = false;
    h.version++;
    const delay = Math.min(15000, 1000 * Math.pow(2, Math.min(reconnectAttempts, 4)));
    reconnectAttempts++;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (!disposed && !ch) connect();
    }, delay);
  };

  const connect = () => {
    if (disposed || ch) return;
    const c = supabase.channel("lyktdalen-world-1", { config: { presence: { key: id }, broadcast: { self: false } } });
    ch = c;
    c.on("presence", { event: "sync" }, syncPresence);
    c.on("broadcast", { event: "move" }, ({ payload: p }) => { if (p && typeof p === "object") upsert(p as MpMove); });
    c.on("broadcast", { event: "chat" }, ({ payload: p }) => {
      if (!p || typeof p.id !== "string" || p.id === id) return;
      const text = String(p.text || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 120);
      if (!text) return;
      const nm = sanitizeName(String(p.name || "")) || "Äventyrare";
      const col = typeof p.color === "string" && /^#[0-9a-fA-F]{6}$/.test(p.color) ? p.color : COLORS[hashStr(p.id) % COLORS.length];
      pushChat({ kind: "chat", id: p.id, name: nm, color: col, text, at: Date.now() });
      bubbles.set(p.id, { text, until: performance.now() + 5000 });
      h.unread++;
      const r = remotes.get(p.id); if (r) r.seen = performance.now();
    });
    c.on("broadcast", { event: "hello" }, ({ payload: p }) => {
      // a newcomer asks everyone to announce themselves
      if (p && p.id !== id) { sendMove(true); }
    });
    c.subscribe((status) => {
      if (disposed || ch !== c) return;
      if (status === "SUBSCRIBED") {
        reconnectAttempts = 0;
        joined = true; h.connected = true; h.version++;
        track(true);
        c.send({ type: "broadcast", event: "hello", payload: { id } }).catch(() => undefined);
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        if (ch === c) {
          ch = null;
          scheduleReconnect();
          supabase.removeChannel(c).catch(() => undefined);
        }
      }
    });
  };

  // Logged-in players use their display name (or email prefix); guests keep their saved adventurer name.
  supabase.auth.getSession().then(({ data }) => {
    if (disposed) return;
    const u = data.session?.user;
    if (!u) return;
    let custom = "";
    try { custom = sanitizeName(localStorage.getItem(NAME_KEY) || ""); } catch { /* ignore */ }
    if (custom && !/^(Äventyrare|Resenär|Vandrare|Lyktbärare|Stigfinnare|Upptäckare) \d+$/.test(custom)) return; // player renamed themselves
    const dn = sanitizeName((u.user_metadata?.display_name as string | undefined) || u.email?.split("@")[0] || "");
    if (dn) { name = dn; h.name = dn; h.version++; track(true); sendMove(true); }
  }).catch(() => undefined);

  connect();
  return h;
}
