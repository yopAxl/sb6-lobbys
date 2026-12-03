import { ALL_STREAMERS, getStreamerByLogin } from '@/data/streamers';
import { getKV } from '@/lib/kv';
import type { FeedItem, LiveResponse } from '@/lib/live-types';
import { type PlatformSnapshot, fetchPlatformLive } from '@/lib/platformLive';
import { resolveHandleLocally } from '@/lib/resolve';
import { type Room, type RoomMember, buildRoom } from '@/lib/room';
import { type Streamer, parseEndpointText } from '@/lib/types';

const UPSTREAM_BASE = 'https://bot-soloboom.onrender.com/check';

const STATE_KEY = 'sb6:state';
const LOCK_KEY = 'sb6:tick-lock';
const COOLDOWN_KEY = 'sb6:cooldown';
const roomKey = (login: string) => `sb6:room:${login}`;

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : d;
};

/** Segundos mínimos entre ticks (también es el TTL del candado). */
export const TICK_GAP_S = num(process.env.LIVE_TICK_GAP_SECONDS, 40);
/** Peticiones al bot permitidas al escáner por ventana de 2 min. */
const TICK_BUDGET = num(process.env.LIVE_TICK_BUDGET, 36);
/** Tope global de consultas manuales (/api/lobby) que van al bot por cada 30 s. */
const LOBBY_GLOBAL_MAX = num(process.env.LOBBY_GLOBAL_MAX, 5);

const CHUNK = 12; // máx. consultas por tick
const CONCURRENCY = 2;
const BATCH_DELAY_MS = 450;
const TICK_DEADLINE_MS = 22_000; // no se lanzan lotes nuevos pasado este tiempo
const REQUEST_TIMEOUT_MS = 12_000;
const WINDOW_MS = 120_000;
const COOLDOWN_S = 65;
const REVERIFY_MS = 90_000; // una sala viva se reconfirma cada ~90 s
const ROOM_MAX_AGE_MS = 6 * 60_000; // sin reconfirmar → se descarta
const MIN_RECHECK_MS = 60_000;
const HOT_WINDOW_MS = 3 * 60 * 60_000; // "activo hace poco" → se revisa más seguido
const VERIFY_WINDOW_MS = 10 * 60_000;
const SHARED_ROOM_TTL_S = 90;
const SHARED_STATE_MAX_AGE_MS = 150_000;
const PLATFORM_REFRESH_MS = 60_000;
const PLATFORM_LIVE_ENABLED = process.env.PLATFORM_LIVE_ENABLED !== 'false';
const LOL_MIN_RECHECK_MS = 45_000;
const LIVE_OTHER_MIN_RECHECK_MS = 3 * 60_000;
const OFFLINE_MIN_RECHECK_MS = 10 * 60_000;
const OFFLINE_HOT_MIN_RECHECK_MS = 3 * 60_000;
const OFFLINE_HOT_WINDOW_MS = 60 * 60_000;
const OFFLINE_MAX_PER_TICK = 2;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/* ───────────────────────── Estado compartido ───────────────────────── */

interface StoredMember {
  h: string; // handle del bot
  s: 0 | 1; // lado: 0 = A, 1 = B
  c?: string; // campeón
  r?: string; // rango
  l?: string; // login del streamer (si se resolvió)
}

interface StoredRoom {
  t: number; // observedAt
  m: StoredMember[];
}

interface LiveState {
  updatedAt: number;
  lastTickAt: number;
  lastRateLimitAt: number;
  rooms: StoredRoom[];
  /** login -> última vez que se verificó (ms epoch) */
  checkedAt: Record<string, number>;
  /** login -> última vez que se vio en partida */
  lastActive: Record<string, number>;
  /** timestamps de peticiones al bot hechas por el escáner (últimos 2 min) */
  callLog: number[];
  /** snapshot de quién está en vivo en Twitch/Kick */
  platform?: PlatformSnapshot;
}

function emptyState(): LiveState {
  return {
    updatedAt: 0,
    lastTickAt: 0,
    lastRateLimitAt: 0,
    rooms: [],
    checkedAt: {},
    lastActive: {},
    callLog: [],
  };
}

function toStored(room: Room): StoredRoom {
  return {
    t: room.observedAt,
    m: room.members.map((m) => ({
      h: m.handle,
      s: m.side === 'A' ? 0 : 1,
      c: m.champion,
      r: m.rank,
      l: m.streamer?.login,
    })),
  };
}

function fromStored(sr: StoredRoom): Room {
  return {
    observedAt: sr.t,
    members: sr.m.map(
      (m): RoomMember => ({
        handle: m.h,
        side: m.s === 0 ? 'A' : 'B',
        champion: m.c,
        rank: m.r,
        streamer: m.l ? getStreamerByLogin(m.l) : undefined,
      })
    ),
  };
}

/** Una sala → una card por cada miembro con streamer (perspectiva invertida). */
function roomToFeedItems(room: Room): FeedItem[] {
  const items: FeedItem[] = [];
  for (const me of room.members) {
    if (!me.streamer) continue;
    const others = room.members.filter((m) => m !== me);
    items.push({
      streamer: me.streamer,
      champion: me.champion,
      rank: me.rank,
      lobbyCount: others.length,
      alliesCount: others.filter((m) => m.side === me.side).length,
      enemiesCount: others.filter((m) => m.side !== me.side).length,
      mates: others.map((m) => (m.streamer ? m.streamer.displayName : `@${m.handle}`)),
      matesLogins: others.flatMap((m) => (m.streamer ? [m.streamer.login] : [])),
    });
  }
  return items;
}

/* ───────────────────────── Consulta al bot ───────────────────────── */

type Outcome =
  | { kind: 'room'; room: Room }
  | { kind: 'idle' }
  | { kind: 'rate' }
  | { kind: 'fail' };

async function queryUpstream(streamer: Streamer): Promise<Outcome> {
  const url = `${UPSTREAM_BASE}?player=${encodeURIComponent(streamer.riotId)}`;
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: 'no-store',
    });
    if (res.status === 429) return { kind: 'rate' };
    if (!res.ok) return { kind: 'fail' };

    const raw = await res.text();
    if (raw.includes('Error 429') || raw.startsWith('⚠️')) return { kind: 'rate' };

    const parsed = parseEndpointText(raw);
    if (parsed.status === 'not_in_game') return { kind: 'idle' };
    if (parsed.status !== 'in_game') return { kind: 'fail' };

    const lobby = parsed.lobby.map((p) => ({
      ...p,
      streamer: resolveHandleLocally(p.handle),
    }));
    return { kind: 'room', room: buildRoom(streamer, parsed, lobby) };
  } catch {
    return { kind: 'fail' };
  }
}

/* ───────────────────────── Mutaciones del estado ───────────────────────── */

function removeRoomsWith(state: LiveState, logins: string[]): string[] {
  const set = new Set(logins);
  const freed: string[] = [];
  state.rooms = state.rooms.filter((r) => {
    const hit = r.m.some((m) => m.l && set.has(m.l));
    if (hit) for (const m of r.m) if (m.l) freed.push(m.l);
    return !hit;
  });
  return freed;
}

function applyRoom(state: LiveState, room: Room, now: number) {
  const logins = room.members.flatMap((m) => (m.streamer ? [m.streamer.login] : []));
  removeRoomsWith(state, logins); // reemplaza versiones anteriores de la misma partida
  state.rooms.push(toStored(room));
  for (const l of logins) {
    state.checkedAt[l] = now;
    state.lastActive[l] = now;
  }
}

function applyIdle(state: LiveState, login: string, now: number) {
  // Todos los miembros de una sala comparten partida: si uno ya no está, terminó para todos.
  const freed = removeRoomsWith(state, [login]);
  for (const l of [login, ...freed]) state.checkedAt[l] = now;
}

/* ───────────────────────── A quién consultar ───────────────────────── */

function pickTargets(state: LiveState, now: number, n: number): Streamer[] {
  const picks: Streamer[] = [];
  const chosen = new Set<string>();
  const covered = new Set<string>();
  for (const r of state.rooms) for (const m of r.m) if (m.l) covered.add(m.l);

  // 1) Reconfirmar salas vivas: UNA consulta por sala (al miembro revisado hace más tiempo).
  const stale = state.rooms.filter((r) => now - r.t >= REVERIFY_MS).sort((a, b) => a.t - b.t);
  for (const room of stale) {
    if (picks.length >= n) break;
    const logins = room.m.flatMap((m) => (m.l ? [m.l] : []));
    logins.sort((a, b) => (state.checkedAt[a] ?? 0) - (state.checkedAt[b] ?? 0));
    const s = logins.length > 0 ? getStreamerByLogin(logins[0]) : undefined;
    if (s && !chosen.has(s.login)) {
      picks.push(s);
      chosen.add(s.login);
    }
  }

  // 2) Descubrir: si no hay snapshot o el flag está apagado, usar lógica clásica.
  if (!PLATFORM_LIVE_ENABLED || !state.platform) {
    if (picks.length < n) {
      const scored = ALL_STREAMERS.filter((s) => !covered.has(s.login) && !chosen.has(s.login))
        .map((s) => {
          const age = now - (state.checkedAt[s.login] ?? 0);
          const hot = now - (state.lastActive[s.login] ?? 0) < HOT_WINDOW_MS;
          return { s, age, score: age * (hot ? 3 : 1) };
        })
        .filter((x) => x.age >= MIN_RECHECK_MS)
        .sort((a, b) => b.score - a.score);
      for (const x of scored) {
        if (picks.length >= n) break;
        picks.push(x.s);
      }
    }
    return picks;
  }

  const p1Count = picks.length;
  const liveMap = state.platform.live;
  const p2: { s: Streamer; never: boolean; score: number }[] = [];
  const p3: { s: Streamer; never: boolean; score: number }[] = [];
  const p4: { s: Streamer; never: boolean; score: number }[] = [];

  for (const s of ALL_STREAMERS) {
    if (covered.has(s.login) || chosen.has(s.login)) continue;
    const checked = state.checkedAt[s.login] ?? 0;
    const never = checked === 0;
    const age = now - checked;
    const info = liveMap[s.login];

    if (info?.isLol) {
      if (age >= LOL_MIN_RECHECK_MS) {
        p2.push({ s, never, score: age * (1 + Math.log10((info.viewers ?? 0) + 1)) });
      }
    } else if (info) {
      if (age >= LIVE_OTHER_MIN_RECHECK_MS) {
        p3.push({ s, never, score: age * 0.5 });
      }
    } else {
      const hot = now - (state.lastActive[s.login] ?? 0) < OFFLINE_HOT_WINDOW_MS;
      const minRecheck = hot ? OFFLINE_HOT_MIN_RECHECK_MS : OFFLINE_MIN_RECHECK_MS;
      if (age >= minRecheck) {
        p4.push({ s, never, score: age * (hot ? 3 : 1) });
      }
    }
  }

  const byPriority = (
    a: { never: boolean; score: number },
    b: { never: boolean; score: number }
  ) => (a.never !== b.never ? (a.never ? -1 : 1) : b.score - a.score);

  p2.sort(byPriority);
  p3.sort(byPriority);
  p4.sort(byPriority);

  let p2Count = 0;
  let p3Count = 0;
  let p4Count = 0;

  for (const x of p2) {
    if (picks.length >= n) break;
    picks.push(x.s);
    p2Count++;
  }
  for (const x of p3) {
    if (picks.length >= n) break;
    picks.push(x.s);
    p3Count++;
  }
  for (const x of p4) {
    if (picks.length >= n || p4Count >= OFFLINE_MAX_PER_TICK) break;
    picks.push(x.s);
    p4Count++;
  }

  if (process.env.NODE_ENV === 'development' || process.env.DEBUG_SCANNER === '1') {
    console.info('[scanner] pickTargets:', { p1: p1Count, p2: p2Count, p3: p3Count, p4: p4Count });
  }
  return picks;
}

/* ───────────────────────── Tick del escáner ───────────────────────── */

/**
 * Un lote pequeño de consultas bajo candado global.
 * Se invoca desde /api/live (después de responder). Seguro de llamar muchas veces:
 * solo uno obtiene el candado y hay un mínimo de TICK_GAP_S segundos entre ticks.
 */
export async function runTick(): Promise<void> {
  if (process.env.LIVE_ENABLED === 'false' || process.env.LIVE_TICK_ENABLED === 'false') return;

  const kv = getKV();
  if (!(await kv.setNx(LOCK_KEY, TICK_GAP_S))) return; // otro tick reciente o en curso
  if (await kv.get(COOLDOWN_KEY)) return; // el bot nos limitó hace poco

  const started = Date.now();
  const state = (await kv.get<LiveState>(STATE_KEY)) ?? emptyState();

  state.callLog = state.callLog.filter((t) => started - t < WINDOW_MS);
  state.rooms = state.rooms.filter((r) => started - r.t < ROOM_MAX_AGE_MS);
  state.lastTickAt = started;

  if (
    PLATFORM_LIVE_ENABLED &&
    (!state.platform || started - state.platform.fetchedAt > PLATFORM_REFRESH_MS)
  ) {
    const snap = await fetchPlatformLive(ALL_STREAMERS);
    if (snap) state.platform = snap;
  }

  const n = Math.min(CHUNK, TICK_BUDGET - state.callLog.length);
  let checked = 0;

  try {
    if (n > 0) {
      const picks = pickTargets(state, started, n);
      const coveredThisTick = new Set<string>();

      for (let i = 0; i < picks.length; i += CONCURRENCY) {
        if (Date.now() - started > TICK_DEADLINE_MS) break;

        const batch = picks
          .slice(i, i + CONCURRENCY)
          .filter((s) => !coveredThisTick.has(s.login));
        if (batch.length === 0) continue;

        const outcomes = await Promise.all(
          batch.map(async (s) => ({ s, o: await queryUpstream(s) }))
        );
        const t = Date.now();
        let rateLimited = false;

        for (const { s, o } of outcomes) {
          state.callLog.push(t);
          checked++;
          if (o.kind === 'rate') {
            rateLimited = true;
          } else if (o.kind === 'room') {
            applyRoom(state, o.room, t);
            for (const m of o.room.members) {
              if (m.streamer) coveredThisTick.add(m.streamer.login);
            }
          } else if (o.kind === 'idle') {
            applyIdle(state, s.login, t);
          } else {
            // Fallo transitorio: espera al menos MIN_RECHECK_MS antes de reintentar, sin contarlo como verificado
            state.checkedAt[s.login] = Math.max(
              state.checkedAt[s.login] ?? 0,
              t - VERIFY_WINDOW_MS + MIN_RECHECK_MS
            );
          }
        }

        if (rateLimited) {
          state.lastRateLimitAt = t;
          await kv.set(COOLDOWN_KEY, '1', COOLDOWN_S);
          break;
        }
        await sleep(BATCH_DELAY_MS);
      }
    }
  } finally {
    state.updatedAt = Date.now();
    await kv.set(STATE_KEY, state);
    if (process.env.NODE_ENV === 'development') {
      console.info(
        `[scanner] tick: ${checked} consultas, ${state.rooms.length} salas vivas, ` +
          `${state.callLog.length}/${TICK_BUDGET} del presupuesto de 2 min`
      );
    }
  }
}

/* ───────────────────────── Lectura para /api/live ───────────────────────── */

export async function readLive(): Promise<{ response: LiveResponse; lastTickAt: number }> {
  const state = (await getKV().get<LiveState>(STATE_KEY)) ?? emptyState();
  const now = Date.now();

  const byLogin = new Map<string, FeedItem>();
  for (const sr of state.rooms) {
    if (now - sr.t >= ROOM_MAX_AGE_MS) continue;
    for (const item of roomToFeedItems(fromStored(sr))) {
      byLogin.set(item.streamer.login, item);
    }
  }
  const items = Array.from(byLogin.values()).sort((a, b) => b.lobbyCount - a.lobbyCount);

  const verifiedRecently = ALL_STREAMERS.filter(
    (s) => byLogin.has(s.login) || now - (state.checkedAt[s.login] ?? 0) < VERIFY_WINDOW_MS
  ).length;

  return {
    lastTickAt: state.lastTickAt,
    response: {
      items,
      updatedAt: state.updatedAt || null,
      lastTickAt: state.lastTickAt,
      serverNow: now,
      total: ALL_STREAMERS.length,
      verifiedRecently,
      rateLimited: now - state.lastRateLimitAt < COOLDOWN_S * 1000,
      platform: PLATFORM_LIVE_ENABLED ? state.platform : undefined,
      disabled: false,
    },
  };
}

/* ───────────────────────── Utilidades para /api/lobby ───────────────────────── */

/** Sala compartida (encontrada por el escáner o por una búsqueda manual de cualquier usuario). */
export async function findSharedRoom(login: string): Promise<Room | null> {
  const kv = getKV();
  try {
    const adhoc = await kv.get<StoredRoom>(roomKey(login));
    if (adhoc) return fromStored(adhoc);

    const state = await kv.get<LiveState>(STATE_KEY);
    if (!state) return null;
    const now = Date.now();
    const sr = state.rooms.find(
      (r) => now - r.t < SHARED_STATE_MAX_AGE_MS && r.m.some((m) => m.l === login)
    );
    return sr ? fromStored(sr) : null;
  } catch {
    return null;
  }
}

/** Publica la sala bajo el login de cada miembro (TTL corto) para que otros usuarios la reutilicen. */
export async function shareRoom(room: Room): Promise<void> {
  const kv = getKV();
  const stored = toStored(room);
  try {
    await Promise.all(
      room.members.flatMap((m) =>
        m.streamer ? [kv.set(roomKey(m.streamer.login), stored, SHARED_ROOM_TTL_S)] : []
      )
    );
  } catch {
    // compartir es best-effort
  }
}

export async function isCoolingDown(): Promise<boolean> {
  try {
    return Boolean(await getKV().get(COOLDOWN_KEY));
  } catch {
    return false;
  }
}

export async function markCooldown(): Promise<void> {
  try {
    await getKV().set(COOLDOWN_KEY, '1', COOLDOWN_S);
  } catch {
    // best-effort
  }
}

/** Tope GLOBAL (todos los usuarios) de consultas manuales que llegan al bot. */
export async function allowLobbyUpstream(): Promise<boolean> {
  try {
    const win = Math.floor(Date.now() / 30_000);
    const n = await getKV().incrWindow(`sb6:lobby-rl:${win}`, 60);
    return n <= LOBBY_GLOBAL_MAX;
  } catch {
    return true;
  }
}
