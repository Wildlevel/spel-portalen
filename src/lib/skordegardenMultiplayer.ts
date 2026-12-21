import { supabase } from "./supabase";
import type { RealtimeChannel } from "@supabase/supabase-js";

// Skördegården – multiplayer i realtid via Supabase Realtime (presence + broadcast).
// Online-bönder, chatt med pratbubbla över Bonden och byteshandel med material.
// Kräver inga databastabeller och fungerar för både inloggade spelare och gäster.

export type SgMpChat = { key: number; kind: "chat" | "sys"; id?: string; name?: string; color?: string; text: string; at: number };
export type SgMpGoods = [string, number];
export type SgMpTrade = { tradeId: string; from: string; fromName: string; fromColor: string; fromLevel: number; to: string | null; give: SgMpGoods; want: SgMpGoods; at: number };
export type SgMpPeer = { id: string; name: string; color: string; level: number; listings: SgMpTrade[] };
export type SgMpHooks = {
  /** current inventory (read only) */
  inv: () => Record<string, number>;
  /** apply an inventory delta atomically – must return false (and change nothing) if any item would go below zero */
  apply: (delta: Record<string, number>) => boolean;
  toast: (m: string) => void;
  level: () => number;
  label: (k: string) => string;
  valid: (k: string) => boolean;
};
export type SgMpHandle = {
  readonly id: string;
  name: string;
  color: string;
  connected: boolean;
  peers: Map<string, SgMpPeer>;
  chat: SgMpChat[];
  unread: number;
  tradeUnread: number;
  incoming: Map<string, SgMpTrade>;
  outgoing: Map<string, SgMpTrade>;
  board: Map<string, SgMpTrade>;
  waiting: Set<string>;
  bubble: { text: string; until: number } | null;
  version: number;
  onChange: (() => void) | null;
  setName: (n: string) => void;
  sendChat: (text: string) => void;
  offer: (to: string, give: SgMpGoods, want: SgMpGoods) => boolean;
  post: (give: SgMpGoods, want: SgMpGoods) => boolean;
  cancel: (tradeId: string) => void;
  accept: (tradeId: string) => void;
  decline: (tradeId: string) => void;
  dispose: () => void;
};

const NAME_KEY = "skordegarden-mp-namn";
const LYKT_NAME_KEY = "lyktdalen-mp-namn";
const ID_KEY = "skordegarden-mp-id";
const ESCROW_KEY = "skordegarden-mp-escrow";
const ALIVE_PREFIX = "skordegarden-mp-alive-";
const COLORS = ["#b5433a", "#3a6fb5", "#c9a227", "#7a4fb5", "#2f9e8f", "#d2702a", "#b54f8a", "#5a8f2f", "#8a5a3a", "#3f8fb5", "#a03a6a", "#6a7a2a"];
const ADJ = ["Bonde", "Odlare", "Skördare", "Gårdsfolk", "Fårherde", "Trädgårdsmästare"];
const DEFAULT_RE = /^(Bonde|Odlare|Skördare|Gårdsfolk|Fårherde|Trädgårdsmästare|Äventyrare|Resenär|Vandrare|Lyktbärare|Stigfinnare|Upptäckare) \d+$/;
const OFFER_TTL = 90000;
const ACCEPT_TTL = 15000;

export function sgSanitizeName(s: string): string {
  return String(s || "").replace(/[<>&"'`\\\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
}
function hashStr(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function sessionId(): string {
  try { const v = sessionStorage.getItem(ID_KEY); if (v) return v; } catch { /* ignore */ }
  const id = "f" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  try { sessionStorage.setItem(ID_KEY, id); } catch { /* ignore */ }
  return id;
}
function startName(): string {
  try { const v = sgSanitizeName(localStorage.getItem(NAME_KEY) || ""); if (v) return v; } catch { /* ignore */ }
  try { const v = sgSanitizeName(localStorage.getItem(LYKT_NAME_KEY) || ""); if (v && !DEFAULT_RE.test(v)) return v; } catch { /* ignore */ }
  const n = ADJ[Math.floor(Math.random() * ADJ.length)] + " " + (1 + Math.floor(Math.random() * 99));
  try { localStorage.setItem(NAME_KEY, n); } catch { /* ignore */ }
  return n;
}
type Escrow = Record<string, { sid: string; refund: Record<string, number>; at: number }>;
function readEscrow(): Escrow { try { const v = JSON.parse(localStorage.getItem(ESCROW_KEY) || "{}"); return v && typeof v === "object" ? v as Escrow : {}; } catch { return {}; } }
function writeEscrow(e: Escrow) { try { localStorage.setItem(ESCROW_KEY, JSON.stringify(e)); } catch { /* ignore */ } }
const cleanText = (t: unknown, n = 120) => String(t ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);

export function startSkordegardenMultiplayer(hooks: SgMpHooks): SgMpHandle {
  const id = sessionId();
  let name = startName();
  const color = COLORS[hashStr(id) % COLORS.length];
  const peers = new Map<string, SgMpPeer>();
  const incoming = new Map<string, SgMpTrade>();
  const outgoing = new Map<string, SgMpTrade>();
  const board = new Map<string, SgMpTrade>();
  const waiting = new Set<string>();
  const done = new Set<string>();
  const acceptTimers = new Map<string, number>();
  const chat: SgMpChat[] = [];
  let chatKey = 0;
  let ch: RealtimeChannel | null = null;
  let disposed = false, joined = false, syncedOnce = false;
  const known = new Set<string>();

  const bump = () => { h.version++; try { h.onChange?.(); } catch { /* ignore */ } };
  const label = (g: SgMpGoods) => g[1] + " " + hooks.label(g[0]);
  const goodsOk = (g: unknown, allowZero: boolean): g is SgMpGoods => Array.isArray(g) && g.length === 2 && typeof g[0] === "string" && hooks.valid(g[0]) && typeof g[1] === "number" && Number.isInteger(g[1]) && g[1] >= (allowZero ? 0 : 1) && g[1] <= 999;
  const tradeOk = (t: unknown): t is SgMpTrade => {
    if (!t || typeof t !== "object") return false;
    const o = t as Record<string, unknown>;
    return typeof o.tradeId === "string" && o.tradeId.length < 60 && typeof o.from === "string" && (o.to === null || typeof o.to === "string") && goodsOk(o.give, false) && goodsOk(o.want, true);
  };
  const normTrade = (t: SgMpTrade): SgMpTrade => ({
    tradeId: t.tradeId, from: t.from, fromName: sgSanitizeName(t.fromName) || "Bonde", fromColor: /^#[0-9a-fA-F]{6}$/.test(String(t.fromColor)) ? t.fromColor : COLORS[hashStr(t.from) % COLORS.length],
    fromLevel: Math.max(1, Math.min(999, Math.floor(Number(t.fromLevel) || 1))), to: t.to, give: [t.give[0], t.give[1]], want: [t.want[0], t.want[1]], at: Number(t.at) || Date.now(),
  });

  // ---- escrow (reserverade varor medan ett byte pågår) ----
  const escrowAdd = (tid: string, refund: Record<string, number>) => { const e = readEscrow(); e[tid] = { sid: id, refund, at: Date.now() }; writeEscrow(e); };
  const escrowDrop = (tid: string) => { const e = readEscrow(); if (e[tid]) { delete e[tid]; writeEscrow(e); } };
  const escrowRefund = (tid: string): boolean => { const e = readEscrow(), r = e[tid]; if (!r) return false; delete e[tid]; writeEscrow(e); hooks.apply(r.refund); return true; };
  const heartbeat = () => { try { localStorage.setItem(ALIVE_PREFIX + id, String(Date.now())); } catch { /* ignore */ } };
  const sweepStale = (first: boolean) => {
    // refund reservations left behind by a reload (same tab) or a closed tab
    const e = readEscrow(); let n = 0;
    for (const [tid, r] of Object.entries(e)) {
      let alive = 0; try { alive = Number(localStorage.getItem(ALIVE_PREFIX + r.sid) || 0); } catch { /* ignore */ }
      const mine = r.sid === id;
      if ((first && mine) || (!mine && Date.now() - alive > 20000)) { delete e[tid]; if (r.refund && typeof r.refund === "object") { hooks.apply(r.refund); n++; } if (!mine) { try { localStorage.removeItem(ALIVE_PREFIX + r.sid); } catch { /* ignore */ } } }
    }
    if (n) { writeEscrow(e); hooks.toast("Pausade byten avbröts – varorna är tillbaka i ladan"); }
  };

  const send = (event: string, payload: Record<string, unknown>) => { if (ch && joined) ch.send({ type: "broadcast", event, payload }).catch(() => undefined); };
  const myListings = () => [...board.values()].filter((t) => t.from === id).slice(0, 8);
  const presencePayload = () => ({ id, name, color, level: hooks.level(), listings: myListings() });
  const track = () => { if (ch && joined) ch.track(presencePayload()).catch(() => undefined); };

  const pushChat = (m: Omit<SgMpChat, "key">) => { chat.push({ ...m, key: ++chatKey }); if (chat.length > 40) chat.shift(); bump(); };
  const sys = (text: string) => pushChat({ kind: "sys", text, at: Date.now() });
  const newTid = () => "t" + id + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  const makeTrade = (to: string | null, give: SgMpGoods, want: SgMpGoods): SgMpTrade | null => {
    if (!goodsOk(give, false) || !goodsOk(want, true)) { hooks.toast("Välj vad du ger och vad du vill ha"); return null; }
    if (give[0] === want[0] && want[1] > 0) { hooks.toast("Välj två olika varor"); return null; }
    const have = hooks.inv()[give[0]] || 0;
    if (have < give[1]) { hooks.toast("Du har bara " + have + " " + hooks.label(give[0]).toLowerCase()); return null; }
    if (!hooks.apply({ [give[0]]: -give[1] })) { hooks.toast("Du har inte tillräckligt"); return null; }
    const t: SgMpTrade = { tradeId: newTid(), from: id, fromName: name, fromColor: color, fromLevel: hooks.level(), to, give, want, at: Date.now() };
    escrowAdd(t.tradeId, { [give[0]]: give[1] });
    return t;
  };

  const finishAsSender = (t: SgMpTrade, byName: string) => {
    done.add(t.tradeId); escrowDrop(t.tradeId);
    outgoing.delete(t.tradeId); board.delete(t.tradeId);
    if (t.want[1] > 0) hooks.apply({ [t.want[0]]: t.want[1] });
    hooks.toast(t.want[1] > 0 ? "Byte klart! Du fick " + label(t.want) + " av " + byName : "Gåvan till " + byName + " är levererad!");
    sys("Byte klart med " + byName + ": du gav " + label(t.give) + (t.want[1] > 0 ? " och fick " + label(t.want) : ""));
  };

  const h: SgMpHandle = {
    id, name, color, connected: false, peers, chat, unread: 0, tradeUnread: 0, incoming, outgoing, board, waiting, bubble: null, version: 0, onChange: null,
    setName(n: string) {
      const s = sgSanitizeName(n); if (!s) return;
      name = s; h.name = s;
      try { localStorage.setItem(NAME_KEY, s); } catch { /* ignore */ }
      track(); bump();
    },
    sendChat(text: string) {
      const t = cleanText(text); if (!t) return;
      pushChat({ kind: "chat", id, name, color, text: t, at: Date.now() });
      h.bubble = { text: t, until: performance.now() + 5000 };
      send("chat", { id, name, color, text: t });
      bump();
    },
    offer(to, give, want) {
      const p = peers.get(to);
      if (!p) { hooks.toast("Bonden är inte online längre"); return false; }
      const t = makeTrade(to, give, want); if (!t) return false;
      outgoing.set(t.tradeId, t);
      send("trade_offer", t as unknown as Record<string, unknown>);
      hooks.toast("Bytesförslag skickat till " + p.name);
      window.setTimeout(() => { if (outgoing.has(t.tradeId) && !done.has(t.tradeId)) { h.cancel(t.tradeId); hooks.toast(p.name + " svarade inte – bytet avbröts"); } }, OFFER_TTL);
      bump(); return true;
    },
    post(give, want) {
      if (myListings().length >= 6) { hooks.toast("Du kan ha högst 6 annonser ute"); return false; }
      const t = makeTrade(null, give, want); if (!t) return false;
      board.set(t.tradeId, t);
      send("trade_offer", t as unknown as Record<string, unknown>);
      track();
      hooks.toast("Annonsen ligger ute på bytestavlan");
      bump(); return true;
    },
    cancel(tid) {
      const t = outgoing.get(tid) || board.get(tid);
      if (!t || t.from !== id || done.has(tid)) return;
      done.add(tid); outgoing.delete(tid); board.delete(tid);
      escrowRefund(tid);
      send("trade_cancel", { tradeId: tid, from: id });
      track(); bump();
    },
    accept(tid) {
      const t = incoming.get(tid) || board.get(tid);
      if (!t || t.from === id || done.has(tid) || waiting.has(tid)) return;
      if (!peers.has(t.from)) { hooks.toast(t.fromName + " är inte online längre"); incoming.delete(tid); board.delete(tid); bump(); return; }
      if (t.want[1] > 0) {
        const have = hooks.inv()[t.want[0]] || 0;
        if (have < t.want[1]) { hooks.toast("Du behöver " + label(t.want) + " – du har " + have); return; }
        if (!hooks.apply({ [t.want[0]]: -t.want[1] })) { hooks.toast("Du har inte tillräckligt"); return; }
        escrowAdd(tid, { [t.want[0]]: t.want[1] });
      }
      waiting.add(tid);
      send("trade_accept", { tradeId: tid, from: t.from, by: id, byName: name });
      acceptTimers.set(tid, window.setTimeout(() => {
        if (!waiting.has(tid)) return;
        waiting.delete(tid); acceptTimers.delete(tid);
        escrowRefund(tid);
        hooks.toast("Inget svar från " + t.fromName + " – bytet avbröts");
        bump();
      }, ACCEPT_TTL));
      bump();
    },
    decline(tid) {
      const t = incoming.get(tid); if (!t) return;
      incoming.delete(tid);
      send("trade_decline", { tradeId: tid, from: t.from, by: id, byName: name });
      h.tradeUnread = Math.min(h.tradeUnread, incoming.size);
      bump();
    },
    dispose() {
      disposed = true;
      for (const tid of [...outgoing.keys(), ...[...board.values()].filter((t) => t.from === id).map((t) => t.tradeId)]) h.cancel(tid);
      for (const tm of acceptTimers.values()) clearTimeout(tm);
      for (const tid of waiting) escrowRefund(tid);
      waiting.clear();
      window.clearInterval(hb);
      try { localStorage.removeItem(ALIVE_PREFIX + id); } catch { /* ignore */ }
      if (ch) { const c = ch; ch = null; joined = false; try { c.untrack().catch(() => undefined); } catch { /* ignore */ } supabase.removeChannel(c).catch(() => undefined); }
      peers.clear(); h.onChange = null;
    },
  };

  const upsertPeer = (m: Record<string, unknown>) => {
    const pid = typeof m.id === "string" ? m.id : ""; if (!pid || pid === id) return;
    const p: SgMpPeer = peers.get(pid) || { id: pid, name: "Bonde", color: COLORS[hashStr(pid) % COLORS.length], level: 1, listings: [] };
    if (typeof m.name === "string") p.name = sgSanitizeName(m.name) || p.name;
    if (typeof m.color === "string" && /^#[0-9a-fA-F]{6}$/.test(m.color)) p.color = m.color;
    if (typeof m.level === "number" && isFinite(m.level)) p.level = Math.max(1, Math.min(999, Math.floor(m.level)));
    if (Array.isArray(m.listings)) {
      p.listings = m.listings.filter(tradeOk).map(normTrade).filter((t) => t.from === pid && t.to === null).slice(0, 8);
      for (const [tid, t] of board) if (t.from === pid && !p.listings.some((l) => l.tradeId === tid)) board.delete(tid);
      for (const t of p.listings) if (!done.has(t.tradeId)) board.set(t.tradeId, t);
    }
    peers.set(pid, p);
  };

  const syncPresence = () => {
    if (!ch) return;
    const st = ch.presenceState() as Record<string, Array<Record<string, unknown>>>;
    const present = new Set<string>();
    for (const key of Object.keys(st)) {
      const metas = st[key]; const m = metas && metas.length ? metas[metas.length - 1] : null;
      const pid = m && typeof m.id === "string" ? m.id : key;
      if (pid === id) continue;
      present.add(pid);
      if (m) upsertPeer({ ...m, id: pid });
    }
    for (const pid of present) if (!known.has(pid)) { known.add(pid); if (syncedOnce) sys((peers.get(pid)?.name || "En bonde") + " kom till Skördegården"); }
    for (const pid of [...known]) {
      if (present.has(pid)) continue;
      const p = peers.get(pid);
      known.delete(pid); peers.delete(pid);
      for (const [tid, t] of board) if (t.from === pid) board.delete(tid);
      for (const [tid, t] of incoming) if (t.from === pid) incoming.delete(tid);
      for (const [tid, t] of outgoing) if (t.to === pid) { h.cancel(tid); void t; }
      h.tradeUnread = Math.min(h.tradeUnread, incoming.size);
      sys((p ? p.name : "En bonde") + " lämnade Skördegården");
    }
    syncedOnce = true;
    bump();
  };

  const connect = () => {
    if (disposed) return;
    const c = supabase.channel("skordegarden-world-1", { config: { presence: { key: id }, broadcast: { self: false } } });
    ch = c;
    c.on("presence", { event: "sync" }, syncPresence);
    c.on("broadcast", { event: "chat" }, ({ payload: p }) => {
      if (!p || typeof p.id !== "string" || p.id === id) return;
      const text = cleanText(p.text); if (!text) return;
      const nm = sgSanitizeName(String(p.name || "")) || "Bonde";
      const col = typeof p.color === "string" && /^#[0-9a-fA-F]{6}$/.test(p.color) ? p.color : COLORS[hashStr(p.id) % COLORS.length];
      pushChat({ kind: "chat", id: p.id, name: nm, color: col, text, at: Date.now() });
      h.unread++; bump();
    });
    c.on("broadcast", { event: "trade_offer" }, ({ payload: p }) => {
      if (!tradeOk(p)) return;
      const t = normTrade(p);
      if (t.from === id || done.has(t.tradeId)) return;
      if (t.to === null) { board.set(t.tradeId, t); bump(); return; }
      if (t.to !== id) return;
      incoming.set(t.tradeId, t);
      h.tradeUnread++;
      hooks.toast("Nytt bytesförslag från " + t.fromName + "!");
      bump();
    });
    c.on("broadcast", { event: "trade_accept" }, ({ payload: p }) => {
      if (!p || typeof p.tradeId !== "string" || typeof p.by !== "string" || p.from !== id) return;
      const tid = p.tradeId as string, by = p.by as string, byName = sgSanitizeName(String(p.byName || "")) || peers.get(by)?.name || "Bonden";
      const t = outgoing.get(tid) || board.get(tid);
      const valid = !!t && t.from === id && !done.has(tid) && (t.to === null || t.to === by);
      if (!valid || !t) { send("trade_result", { tradeId: tid, from: id, by, ok: false }); return; }
      finishAsSender(t, byName);
      send("trade_result", { tradeId: tid, from: id, by, ok: true });
      track(); bump();
    });
    c.on("broadcast", { event: "trade_result" }, ({ payload: p }) => {
      if (!p || typeof p.tradeId !== "string") return;
      const tid = p.tradeId as string;
      const t = incoming.get(tid) || board.get(tid) || null;
      if (p.ok) { board.delete(tid); if (p.by !== id) incoming.delete(tid); }
      if (p.by !== id || !waiting.has(tid)) { bump(); return; }
      waiting.delete(tid);
      const tm = acceptTimers.get(tid); if (tm) clearTimeout(tm); acceptTimers.delete(tid);
      incoming.delete(tid); board.delete(tid);
      h.tradeUnread = Math.min(h.tradeUnread, incoming.size);
      if (p.ok && !done.has(tid)) {
        done.add(tid); escrowDrop(tid);
        const tr = t || null;
        if (tr) {
          hooks.apply({ [tr.give[0]]: tr.give[1] });
          hooks.toast("Byte klart! Du fick " + label(tr.give) + " av " + tr.fromName);
          sys("Byte klart med " + tr.fromName + ": du fick " + label(tr.give) + (tr.want[1] > 0 ? " och gav " + label(tr.want) : ""));
        }
      } else {
        escrowRefund(tid);
        hooks.toast("Bytet gick inte igenom – någon annan hann före");
      }
      bump();
    });
    c.on("broadcast", { event: "trade_decline" }, ({ payload: p }) => {
      if (!p || typeof p.tradeId !== "string" || p.from !== id) return;
      const t = outgoing.get(p.tradeId as string); if (!t || done.has(t.tradeId) || t.to !== p.by) return;
      done.add(t.tradeId); outgoing.delete(t.tradeId); escrowRefund(t.tradeId);
      hooks.toast((sgSanitizeName(String(p.byName || "")) || "Bonden") + " nekade bytet – varorna är tillbaka");
      bump();
    });
    c.on("broadcast", { event: "trade_cancel" }, ({ payload: p }) => {
      if (!p || typeof p.tradeId !== "string") return;
      const tid = p.tradeId as string;
      const t = incoming.get(tid) || board.get(tid);
      if (t && t.from === p.from) { incoming.delete(tid); board.delete(tid); h.tradeUnread = Math.min(h.tradeUnread, incoming.size); bump(); }
    });
    c.subscribe((status) => {
      if (disposed || ch !== c) return;
      if (status === "SUBSCRIBED") { joined = true; h.connected = true; track(); bump(); }
      else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") { joined = false; h.connected = false; bump(); }
    });
  };

  heartbeat();
  sweepStale(true);
  const hb = window.setInterval(() => { heartbeat(); sweepStale(false); if (joined) track(); }, 5000);

  supabase.auth.getSession().then(({ data }) => {
    if (disposed) return;
    const u = data.session?.user; if (!u) return;
    let custom = ""; try { custom = sgSanitizeName(localStorage.getItem(NAME_KEY) || ""); } catch { /* ignore */ }
    if (custom && !DEFAULT_RE.test(custom)) return; // spelaren har döpt sig själv
    const dn = sgSanitizeName((u.user_metadata?.display_name as string | undefined) || u.email?.split("@")[0] || "");
    if (dn) { name = dn; h.name = dn; track(); bump(); }
  }).catch(() => undefined);

  connect();
  return h;
}
