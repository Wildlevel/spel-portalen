/*
 * cloudSave – en brygga mellan spelens localStorage och tabellen public.game_saves.
 *
 * - Gäst: allt sparas bara i localStorage (som tidigare).
 * - Inloggad: varje skrivning till ett spels nycklar speglas automatiskt till kontot
 *   (debounce ~1,5 s + direkt när sidan göms/stängs).
 * - Vid inloggning hämtas kontots sparningar till localStorage innan spelet (om)monteras.
 */
import { supabase, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./supabase";

export type GameId = "fjaderflykt" | "ravstigen" | "lyktdalen" | "skordegarden";

export const GAME_KEYS: Record<GameId, string[]> = {
  fjaderflykt: ["fjaderflykt-rekord-v1"],
  ravstigen: ["ravstigen-upplast-v2", "ravstigen-rekord-v1"],
  lyktdalen: ["lyktdalen-v1"],
  skordegarden: ["skordegarden-v1"],
};
export const GAME_IDS = Object.keys(GAME_KEYS) as GameId[];
// Siffervärden där det högsta alltid vinner vid sammanslagning (rekord, upplåsta nivåer).
const MAX_KEYS = new Set(["fjaderflykt-rekord-v1", "ravstigen-upplast-v2", "ravstigen-rekord-v1"]);
const META_KEY = "spelportal-meta-v1";
const DEBOUNCE_MS = 1500;

const KEY_TO_GAME = new Map<string, GameId>();
for (const g of GAME_IDS) for (const k of GAME_KEYS[g]) KEY_TO_GAME.set(k, g);

export type SyncState = "guest" | "loading" | "saving" | "saved" | "error";
export type SyncStatus = { state: SyncState; userId: string | null; lastSaved: number | null; message?: string };

type SavePayload = { v: 1; t: number; keys: Record<string, string | null> };

const proto = Storage.prototype;
const rawGet = proto.getItem;
const rawSet = proto.setItem;
const rawRemove = proto.removeItem;
const ls = () => window.localStorage;
const lget = (k: string) => { try { return rawGet.call(ls(), k); } catch { return null; } };
const lset = (k: string, v: string) => { try { rawSet.call(ls(), k, v); } catch { /* fullt/blockerat */ } };
const ldel = (k: string) => { try { rawRemove.call(ls(), k); } catch { /* ignore */ } };

let userId: string | null = null;
let accessToken: string | null = null;
let suspended = false;
const dirty = new Set<GameId>();
let timer: number | undefined;
let status: SyncStatus = { state: "guest", userId: null, lastSaved: null };
const listeners = new Set<(s: SyncStatus) => void>();

function setStatus(p: Partial<SyncStatus>) {
  status = { ...status, ...p };
  listeners.forEach((l) => l(status));
}
export function getStatus() { return status; }
export function subscribe(fn: (s: SyncStatus) => void) { listeners.add(fn); fn(status); return () => { listeners.delete(fn); }; }

function readMeta(): Record<string, number> {
  try { const o = JSON.parse(lget(META_KEY) || "{}"); return o && typeof o === "object" ? o : {}; } catch { return {}; }
}
function writeMeta(m: Record<string, number>) { lset(META_KEY, JSON.stringify(m)); }
function touch(game: GameId, t = Date.now()) { const m = readMeta(); m[game] = t; writeMeta(m); }

function localHas(game: GameId) { return GAME_KEYS[game].some((k) => lget(k) !== null); }
function payloadFor(game: GameId): SavePayload {
  const keys: Record<string, string | null> = {};
  for (const k of GAME_KEYS[game]) keys[k] = lget(k);
  return { v: 1, t: readMeta()[game] || Date.now(), keys };
}

function onLocalWrite(key: string) {
  const game = KEY_TO_GAME.get(key);
  if (!game || suspended) return;
  touch(game);
  if (userId) { dirty.add(game); schedule(); }
}

let installed = false;
/** Kopplar in bryggan. Anropas en gång innan spelen laddas. */
export function installCloudSave() {
  if (installed) return;
  installed = true;
  proto.setItem = function (this: Storage, k: string, v: string) {
    rawSet.call(this, k, v);
    if (this === ls()) onLocalWrite(String(k));
  };
  proto.removeItem = function (this: Storage, k: string) {
    rawRemove.call(this, k);
    if (this === ls()) onLocalWrite(String(k));
  };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushKeepalive(); });
  window.addEventListener("pagehide", () => flushKeepalive());
}

function schedule() {
  if (timer) window.clearTimeout(timer);
  timer = window.setTimeout(() => { void flushNow(); }, DEBOUNCE_MS);
}

function rowsFor(games: GameId[]) {
  return games.map((g) => { const p = payloadFor(g); return { user_id: userId as string, game_id: g, save_data: p, updated_at: new Date(p.t).toISOString() }; });
}

/** Skickar alla osparade ändringar till kontot direkt. */
export async function flushNow(): Promise<boolean> {
  if (timer) { window.clearTimeout(timer); timer = undefined; }
  if (!userId || dirty.size === 0) return true;
  const games = [...dirty];
  dirty.clear();
  setStatus({ state: "saving" });
  const { error } = await supabase.from("game_saves").upsert(rowsFor(games), { onConflict: "user_id,game_id" });
  if (error) {
    games.forEach((g) => dirty.add(g));
    setStatus({ state: "error", message: error.message });
    timer = window.setTimeout(() => { void flushNow(); }, 8000);
    return false;
  }
  setStatus({ state: "saved", lastSaved: Date.now(), message: undefined });
  return true;
}

/** När sidan göms/stängs: skicka med keepalive så att det hinner fram. */
function flushKeepalive() {
  if (!userId || !accessToken || dirty.size === 0) return;
  if (timer) { window.clearTimeout(timer); timer = undefined; }
  const games = [...dirty];
  dirty.clear();
  try {
    void fetch(SUPABASE_URL + "/rest/v1/game_saves?on_conflict=user_id,game_id", {
      method: "POST",
      keepalive: true,
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: "Bearer " + accessToken,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(rowsFor(games)),
    }).then((r) => { if (!r.ok) { games.forEach((g) => dirty.add(g)); } else setStatus({ state: "saved", lastSaved: Date.now() }); })
      .catch(() => { games.forEach((g) => dirty.add(g)); });
  } catch { games.forEach((g) => dirty.add(g)); }
}

export function setAccessToken(t: string | null) { accessToken = t; }

/**
 * Kopplar bryggan till en inloggad spelare: hämtar kontots sparningar, slår ihop med
 * det som finns lokalt (nyaste vinner, rekord/upplåsta nivåer = högsta värdet) och
 * laddar upp det som är nyare lokalt. Spelet ska vara avmonterat medan detta körs.
 */
export async function attachUser(id: string, token: string | null, metaSnapshot?: Record<string, number>) {
  accessToken = token;
  if (userId === id) return;
  userId = id;
  dirty.clear();
  setStatus({ state: "loading", userId: id, message: undefined });
  const { data, error } = await supabase.from("game_saves").select("game_id, save_data, updated_at");
  if (error) {
    setStatus({ state: "error", message: error.message });
    // Försök ändå spara det lokala senare.
    GAME_IDS.forEach((g) => { if (localHas(g)) dirty.add(g); });
    schedule();
    return;
  }
  const meta = metaSnapshot || readMeta();
  const newMeta = readMeta();
  suspended = true;
  try {
    for (const g of GAME_IDS) {
      const row = (data || []).find((r) => r.game_id === g);
      const remote = row && row.save_data && typeof row.save_data === "object" ? (row.save_data as SavePayload) : null;
      const remoteT = remote ? Number(remote.t) || Date.parse(row!.updated_at) || 0 : 0;
      const localT = meta[g] || 0;
      const hasLocal = localHas(g);
      if (remote && remote.keys && (!hasLocal || remoteT >= localT)) {
        let changedFromRemote = false;
        for (const k of GAME_KEYS[g]) {
          const rv = remote.keys[k] ?? null;
          if (MAX_KEYS.has(k)) {
            const best = Math.max(Number(rv || 0) || 0, Number(lget(k) || 0) || 0);
            if (best > 0) { lset(k, String(best)); if (String(best) !== rv) changedFromRemote = true; }
          } else if (rv === null) ldel(k);
          else lset(k, rv);
        }
        newMeta[g] = remoteT || Date.now();
        if (changedFromRemote) dirty.add(g);
      } else if (hasLocal) {
        if (remote && remote.keys) {
          for (const k of GAME_KEYS[g]) if (MAX_KEYS.has(k)) {
            const best = Math.max(Number(remote.keys[k] || 0) || 0, Number(lget(k) || 0) || 0);
            if (best > 0) lset(k, String(best));
          }
        }
        newMeta[g] = localT || Date.now();
        dirty.add(g);
      }
    }
    writeMeta(newMeta);
  } finally {
    suspended = false;
  }
  if (dirty.size) await flushNow();
  else setStatus({ state: "saved", lastSaved: Date.now() });
}

/** Loggar ut bryggan (efter att osparat skickats). Lokala sparningar ligger kvar på enheten. */
export async function detachUser() {
  await flushNow();
  userId = null;
  accessToken = null;
  dirty.clear();
  setStatus({ state: "guest", userId: null, lastSaved: null, message: undefined });
}

export function snapshotMeta() { return readMeta(); }
export function currentUserId() { return userId; }
