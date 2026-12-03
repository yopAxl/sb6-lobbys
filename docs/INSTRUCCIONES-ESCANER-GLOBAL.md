# Instrucciones para el agente: escáner global compartido (Vercel Hobby + Upstash Redis)

Proyecto: Next.js (App Router) + TypeScript, alias `@/` → `src/`, desplegado en **Vercel plan Hobby (gratis)**.

Este documento asume aplicada la **Parte A** de `INSTRUCCIONES-AGENTE.md` (existen `src/lib/room.ts`, el parche de `resolve.ts` con `learnHandle`, y `/api/lobby` con `getLobbyFromRoom`/`putRoom`).

## Problema que resuelve

Hoy cada visitante que abre la home dispara su propio escaneo de los ~214 streamers contra el bot (`https://bot-soloboom.onrender.com/check?player=...`). Las cachés están en memoria por instancia, así que el número de peticiones al bot **crece con el número de visitantes**. El límite real es la **clave de Riot del bot**, compartida por todos: unas ~60–70 peticiones por ~2 minutos antes de `Error 429`, y el bot es un servidor ajeno (el del torneo) que no debemos sobrecargar.

Solución: **un solo escáner global**. El estado vive en Redis (Upstash). Los visitantes solo **leen** el último estado. Cada ~40 s, uno solo (el que gane un candado) ejecuta un pequeño lote de consultas. Así las peticiones al bot dependen del tiempo, no de cuántos visitantes haya.

## Restricciones del plan Hobby (por qué se diseña así)

- Los **cron jobs** de Hobby solo corren **1 vez al día** (y con precisión de ±1 h): no sirven para escanear cada pocos segundos. Por eso el escáner se dispara por **visitas** (los visitantes lo "empujan") con un candado en Redis.
- Duración máxima de una función en Hobby: **300 s**. Cada "tick" del escáner dura ≤ ~35 s, de sobra.
- Los comandos de Redis en el plan gratis son limitados (ver sección de presupuesto de comandos). El diseño minimiza comandos.
- Hobby es de uso personal/no comercial; no cambies eso.

## Reglas

- No cambies el comportamiento de las cards, avatares, vista dual ni plataformas (Twitch/Kick). Solo cambia **de dónde salen los datos del feed**.
- Mantén los textos de UI en español.
- No escribas secrets en el repo. Las credenciales de Redis las pone el dueño en Vercel / `.env.local`.
- Al terminar: `npx tsc --noEmit` y `npm run lint` sin errores nuevos.

## Resumen de archivos

| Archivo | Acción |
|---|---|
| `package.json` | `npm i @upstash/redis` |
| `src/lib/kv.ts` | **Nuevo** |
| `src/lib/live-types.ts` | **Nuevo** |
| `src/lib/scanner.ts` | **Nuevo** |
| `src/app/api/live/route.ts` | **Nuevo** |
| `src/lib/room.ts` | Parche (una función nueva) |
| `src/app/api/lobby/route.ts` | Parche (capa compartida + guardas globales) |
| `src/components/LobbyFinder.tsx` | Parche (polling en vez de escaneo por bloques) |
| `src/app/api/feed/route.ts` | **Eliminar** |

---

## 0. Crear la base de datos (lo hace el dueño, no el agente)

1. En el dashboard de Vercel: pestaña **Storage** (o Marketplace) → **Upstash** → **Redis** → crear una base **gratis**. Elige una región cercana a la de tus funciones de Vercel (por defecto suele ser `iad1`, Washington).
2. Conéctala al proyecto. Vercel inyecta `KV_REST_API_URL` y `KV_REST_API_TOKEN`.
3. **Redeploy** (las variables nuevas no aplican a despliegues ya hechos).
4. Para desarrollo local: `vercel env pull .env.local`, o copiar manualmente de la consola de Upstash `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN`. El código acepta cualquiera de los dos pares.

Sin credenciales, el código cae a una **memoria local** (solo útil en desarrollo; en producción sería por instancia y perdería el beneficio). No pegues los tokens en ningún chat ni commit.

---

## 1. Nuevo: `src/lib/kv.ts`

Capa mínima sobre Redis, con respaldo en memoria para desarrollo.

```ts
import { Redis } from '@upstash/redis';

export interface KV {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, exSeconds?: number): Promise<void>;
  /** SET NX EX: true si este llamador obtuvo el candado. */
  setNx(key: string, exSeconds: number): Promise<boolean>;
  /** Contador con ventana fija: devuelve el valor tras incrementar. */
  incrWindow(key: string, windowSeconds: number): Promise<number>;
}

function upstashFromEnv(): KV | null {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;

  const redis = new Redis({ url, token });
  return {
    async get<T>(key: string): Promise<T | null> {
      return (await redis.get<T>(key)) ?? null;
    },
    async set(key, value, exSeconds) {
      if (exSeconds) await redis.set(key, value, { ex: exSeconds });
      else await redis.set(key, value);
    },
    async setNx(key, exSeconds) {
      const res = await redis.set(key, '1', { nx: true, ex: exSeconds });
      return res === 'OK';
    },
    async incrWindow(key, windowSeconds) {
      const n = await redis.incr(key);
      if (n === 1) await redis.expire(key, windowSeconds);
      return n;
    },
  };
}

function memoryKV(): KV {
  const store = new Map<string, { json: string; exp: number }>();
  const alive = (key: string) => {
    const e = store.get(key);
    if (!e) return undefined;
    if (e.exp && e.exp < Date.now()) {
      store.delete(key);
      return undefined;
    }
    return e;
  };
  return {
    async get<T>(key: string): Promise<T | null> {
      const e = alive(key);
      return e ? (JSON.parse(e.json) as T) : null;
    },
    async set(key, value, exSeconds) {
      store.set(key, {
        json: JSON.stringify(value),
        exp: exSeconds ? Date.now() + exSeconds * 1000 : 0,
      });
    },
    async setNx(key, exSeconds) {
      if (alive(key)) return false;
      store.set(key, { json: '"1"', exp: Date.now() + exSeconds * 1000 });
      return true;
    },
    async incrWindow(key, windowSeconds) {
      const e = alive(key);
      const n = (e ? (JSON.parse(e.json) as number) : 0) + 1;
      store.set(key, { json: String(n), exp: e?.exp || Date.now() + windowSeconds * 1000 });
      return n;
    },
  };
}

let instance: KV | null = null;
let warned = false;

export function getKV(): KV {
  if (instance) return instance;
  const real = upstashFromEnv();
  if (!real && process.env.NODE_ENV === 'production' && !warned) {
    warned = true;
    console.warn('[kv] Sin credenciales de Redis: usando memoria por instancia (degradado).');
  }
  instance = real ?? memoryKV();
  return instance;
}
```

## 2. Nuevo: `src/lib/live-types.ts`

`FeedItem` conserva exactamente la forma que ya consume `LobbyFinder.tsx` (se quita `derived`, que no se usa).

```ts
import type { Streamer } from '@/lib/types';

export interface FeedItem {
  streamer: Streamer;
  champion?: string;
  rank?: string;
  lobbyCount: number;
  alliesCount: number;
  enemiesCount: number;
  mates: string[];
  matesLogins: string[];
}

export interface LiveResponse {
  items: FeedItem[];
  /** Momento (ms epoch) del último tick del escáner que escribió estado. null si aún no hay. */
  updatedAt: number | null;
  /** Hora del servidor (ms epoch), para calcular "hace Xs" sin depender del reloj del cliente. */
  serverNow: number;
  total: number;
  /** Streamers verificados en los últimos 10 min (o cubiertos por una sala viva). */
  verifiedRecently: number;
  /** El bot devolvió 429 hace menos de ~65 s. */
  rateLimited: boolean;
  /** Escáner apagado por variable de entorno (freno de emergencia). */
  disabled: boolean;
}
```

## 3. Nuevo: `src/lib/scanner.ts`

Corazón del sistema: estado compartido, selección de a quién consultar, tick bajo candado, presupuesto global, y utilidades para `/api/lobby`.

```ts
import { ALL_STREAMERS, getStreamerByLogin } from '@/data/streamers';
import { getKV } from '@/lib/kv';
import type { FeedItem, LiveResponse } from '@/lib/live-types';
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

  // 2) Descubrir: streamers fuera de salas, los más "viejos" primero.
  //    Los vistos en partida hace poco pesan x3 (suelen volver a jugar).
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
            state.checkedAt[s.login] = t; // fallo transitorio: no reintentar de inmediato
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
      serverNow: now,
      total: ALL_STREAMERS.length,
      verifiedRecently,
      rateLimited: now - state.lastRateLimitAt < COOLDOWN_S * 1000,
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
```

## 4. Nuevo: `src/app/api/live/route.ts`

> **Antes de escribirlo, revisa la versión de Next en `package.json`.**
> - Next **≥ 15.1**: usa `after` de `next/server` (como abajo).
> - Next **< 15.1**: `npm i @vercel/functions` y reemplaza `after(() => runTick())` por `waitUntil(runTick())` importando `import { waitUntil } from '@vercel/functions'`.

```ts
import { after, NextResponse } from 'next/server';
import type { LiveResponse } from '@/lib/live-types';
import { TICK_GAP_S, readLive, runTick } from '@/lib/scanner';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // el tick dura ≤ ~35 s; Hobby permite hasta 300 s

export async function GET() {
  // Freno de emergencia: apaga todo el escaneo sin borrar código.
  if (process.env.LIVE_ENABLED === 'false') {
    const body: LiveResponse = {
      items: [],
      updatedAt: null,
      serverNow: Date.now(),
      total: 0,
      verifiedRecently: 0,
      rateLimited: false,
      disabled: true,
    };
    return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } });
  }

  try {
    const { response, lastTickAt } = await readLive();

    // Si toca un nuevo tick, se intenta DESPUÉS de responder (el visitante no espera al bot).
    // runTick() se protege solo con el candado global: llamarlo de más es inofensivo.
    if (Date.now() - lastTickAt > (TICK_GAP_S - 2) * 1000) {
      after(() => runTick());
    }

    return NextResponse.json(response, {
      headers: {
        // El CDN de Vercel absorbe la mayoría de los polls: menos invocaciones y menos comandos de Redis.
        'Cache-Control': 'public, s-maxage=15, stale-while-revalidate=30',
      },
    });
  } catch {
    return NextResponse.json({ error: 'No se pudo leer el estado.' }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
```

## 5. Parche: `src/lib/room.ts`

Agrega esta función y haz que `getLobbyFromRoom` la use (así `/api/lobby` puede derivar la respuesta desde una sala que viene de Redis):

```ts
/** Respuesta de /api/lobby para `login`, sintetizada desde una sala (0 peticiones al bot). */
export function lobbyResponseFromRoom(room: Room, login: string): NormalizedLobbyResponse | null {
  const me = room.members.find((m) => m.streamer?.login === login);
  if (!me?.streamer) return null;

  return {
    player: {
      handle: me.handle,
      riotId: me.streamer.riotId,
      rank: me.rank,
      champion: me.champion,
      streamer: me.streamer,
    },
    status: 'in_game',
    lobby: lobbyFor(room, me),
    fetchedAt: new Date(room.observedAt).toISOString(),
    cached: true,
  };
}

export function getLobbyFromRoom(login: string): NormalizedLobbyResponse | null {
  const room = getRoom(login);
  return room ? lobbyResponseFromRoom(room, login) : null;
}
```

(Elimina la versión anterior de `getLobbyFromRoom`.)

## 6. Parche: `src/app/api/lobby/route.ts`

Objetivos: (a) reutilizar salas compartidas entre usuarios, (b) **nunca** tocar al bot si hay enfriamiento global, (c) tope global de consultas manuales, (d) detectar 429 y propagar el enfriamiento, (e) publicar la sala encontrada.

**Imports** (agrega):

```ts
import { lobbyResponseFromRoom } from '@/lib/room';
import {
  allowLobbyUpstream,
  findSharedRoom,
  isCoolingDown,
  markCooldown,
  shareRoom,
} from '@/lib/scanner';
```

**Capa compartida**: justo después del bloque `if (!fresh) { const fromRoom = getLobbyFromRoom(...) ... }` (de la Parte A), dentro del mismo `if (!fresh)`, agrega:

```ts
    const shared = await findSharedRoom(streamer.login);
    if (shared) {
      const sharedResp = lobbyResponseFromRoom(shared, streamer.login);
      if (sharedResp) return NextResponse.json(sharedResp);
    }
```

**Guardas globales**: dentro de `if (!pending) {`, **antes** de `pending = (async () => {`:

```ts
    if (await isCoolingDown()) {
      return NextResponse.json(
        { error: 'El bot de SoloBoom está en enfriamiento por exceso de consultas. Inténtalo en un minuto.' },
        { status: 429, headers: { 'Retry-After': '60' } }
      );
    }
    if (!(await allowLobbyUpstream())) {
      return NextResponse.json(
        { error: 'Hay muchas consultas en curso ahora mismo. Inténtalo en unos segundos.' },
        { status: 429, headers: { 'Retry-After': '30' } }
      );
    }
```

(El cliente actual ya muestra `json.error` cuando la respuesta no trae `status`, así que no requiere cambios.)

**Detectar 429 del bot**: dentro del `try` del `pending`, justo después de `const rawText = await fetchUpstreamText(streamer.riotId);`:

```ts
        if (rawText.includes('Error 429') || rawText.startsWith('⚠️')) {
          await markCooldown();
        }
```

**Publicar la sala**: reemplaza el bloque de la Parte A (`putRoom(...)`/`forgetLogin(...)`) por:

```ts
        if (parsed.status === 'in_game') {
          const room = buildRoom(streamer, parsed, resolvedLobby);
          putRoom(room); // memoria local de la instancia
          await shareRoom(room); // Redis: otros usuarios e instancias la reutilizan 90 s
        } else if (parsed.status === 'not_in_game') {
          forgetLogin(streamer.login);
        }
```

## 7. Parche: `src/components/LobbyFinder.tsx`

El cliente deja de escanear por bloques y pasa a **leer** `/api/live` cada 20 s (pausado si la pestaña está oculta o si el usuario está viendo un lobby).

### 7.1 Imports

Cambia

```ts
import type { FeedItem, FeedResponse } from '@/app/api/feed/route';
```

por

```ts
import type { FeedItem, LiveResponse } from '@/lib/live-types';
```

(Si `FeedItem` ya no se usa como tipo en el archivo, quítalo del import.)

### 7.2 Eliminar todo el escaneo por bloques

Borra:

- Constantes `BLOCK_SIZE`, `RIOT_BUDGET`, `RIOT_WINDOW_MS`, `MIN_GAP_MS`, `RATE_LIMIT_COOLDOWN_MS`, la interfaz `CallLogEntry` y `computeNextDelayMs` (si se añadieron antes), y `formatMatesList` **se queda**.
- Estados/refs: `feedItems`, `feedLoading`, `feedLoadingMore`, `feedNextOffset`, `feedHasMore`, `feedScanned`, `feedRateLimited`, `feedStarted`, `feedDelayMs`, `feedAbortRef`, `feedItemsRef`, `feedCallsRef`.
- La función `fetchFeedBatch` y los dos `useEffect` del feed (primer bloque y encadenado).
- En `handleSelectStreamer`, la línea `feedAbortRef.current?.abort();`.
- En la UI de la home: el bloque inferior "Cargando siguiente bloque…" / "Siguiente bloque en Xs…" / botón "Cargar ahora".

### 7.3 Agregar estado y polling

```ts
const LIVE_POLL_MS = 20_000;

// dentro del componente:
const [live, setLive] = useState<LiveResponse | null>(null);
const [liveLoading, setLiveLoading] = useState(true);
const [liveNonce, setLiveNonce] = useState(0); // "Actualizar" lo incrementa para repetir el poll ya

useEffect(() => {
  if (selectedLogin) return; // sin polling mientras se ve un lobby

  let cancelled = false;
  let timer: number | undefined;
  const controller = new AbortController();

  const schedule = () => {
    timer = window.setTimeout(load, LIVE_POLL_MS);
  };

  async function load() {
    if (document.hidden) {
      schedule(); // pestaña oculta: no se consulta
      return;
    }
    try {
      // OJO: sin `cache: 'no-store'`, para que el CDN de Vercel pueda servir la respuesta cacheada.
      const res = await fetch('/api/live', { signal: controller.signal });
      if (res.ok) {
        const json = (await res.json()) as LiveResponse;
        if (!cancelled) setLive(json);
      }
    } catch {
      // se ignora y se reintenta en el siguiente ciclo
    } finally {
      if (!cancelled) {
        setLiveLoading(false);
        schedule();
      }
    }
  }

  const onVisible = () => {
    if (!document.hidden) {
      window.clearTimeout(timer);
      load();
    }
  };
  document.addEventListener('visibilitychange', onVisible);
  load();

  return () => {
    cancelled = true;
    controller.abort();
    window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisible);
  };
}, [selectedLogin, liveNonce]);

const liveItems = live?.items ?? [];
const liveAgeSec =
  live?.updatedAt != null ? Math.max(0, Math.round((live.serverNow - live.updatedAt) / 1000)) : null;
```

### 7.4 Adaptar la UI de la home

Mantén el JSX de las cards tal cual, pero cambia la fuente y los textos:

- `feedItems.map(...)` → `liveItems.map(...)`.
- Subtítulo de la sección:

```tsx
<p className="text-xs text-[var(--text-secondary)] sm:text-sm">
  {live
    ? `Verificados ${live.verifiedRecently} de ${live.total} participantes${
        liveAgeSec !== null ? ` · actualizado hace ${liveAgeSec}s` : ''
      } · Haz clic en una card para ver el lobby`
    : 'Conectando con el escáner…'}
</p>
```

- Botón "Actualizar": `onClick={() => setLiveNonce((n) => n + 1)}` (solo vuelve a leer el estado compartido; **no** fuerza consultas al bot). Quita el `disabled={feedLoading}` y usa `liveLoading` para el spinner.
- Banner de límite: condición `live?.rateLimited` con el texto: "El bot alcanzó su límite temporal de peticiones. El escáner se pausa unos segundos y se reanuda solo."
- Nuevo banner si `live?.disabled`: "El escaneo en vivo está en pausa temporalmente. Puedes buscar un streamer arriba."
- Estado de carga: usa `liveLoading && !live` (conserva el skeleton actual).
- Estado vacío (`liveItems.length === 0`): si `live && live.verifiedRecently < live.total` → "El escáner sigue revisando participantes ({live.verifiedRecently}/{live.total}). Las partidas activas irán apareciendo solas."; si no → "No se detectaron partidas activas ahora mismo."

El resto del componente (búsqueda, banner del jugador, aliados/enemigos, `WatchModal`, avatares, plataformas) **no cambia**.

## 8. Eliminar `src/app/api/feed/route.ts`

Bórralo. Era un endpoint público al que cualquiera podía llamar con `?refresh=1` y offsets arbitrarios saltándose todo control: dejarlo vivo anularía el presupuesto global. Busca referencias restantes (`grep -r "api/feed"` y `grep -r "FeedResponse"`) y elimínalas.

---

## Frenos de emergencia (variables de entorno en Vercel)

| Variable | Efecto | Por defecto |
|---|---|---|
| `LIVE_ENABLED=false` | `/api/live` devuelve `disabled: true` y no se escanea nada | activo |
| `LIVE_TICK_ENABLED=false` | Se sirve el último estado pero no se hacen consultas nuevas al bot | activo |
| `LIVE_TICK_BUDGET` | Peticiones del escáner por ventana de 2 min | `36` |
| `LIVE_TICK_GAP_SECONDS` | Segundos mínimos entre ticks | `40` |
| `LOBBY_GLOBAL_MAX` | Consultas manuales globales al bot por cada 30 s | `5` |

Los cambios de variables de entorno en Vercel solo aplican tras un **redeploy**. Con los valores por defecto, el máximo teórico hacia el bot es ~36 (escáner) + ~20 (manuales) = **~56 peticiones por 2 min**, por debajo del umbral de ~60–70 observado, **sin importar cuántos visitantes haya**.

## Presupuesto de comandos de Redis (plan gratis)

Estimación con los valores por defecto, si siempre hubiera alguien mirando las 24 h:

- Cada tick: 4 comandos (candado, cooldown, leer estado, escribir estado) cada 40 s → ~8.6 k/día.
- Lecturas de `/api/live`: 1 comando por invocación; con `s-maxage=15` el CDN limita a ~1 invocación cada 15 s por región → hasta ~5.8 k/día.
- Total peor caso continuo: ~14 k/día ≈ **430 k/mes**. En la práctica menos, porque sin visitantes no hay ticks ni lecturas.
- **Verifica los límites vigentes del plan gratis de Upstash en su consola**: fuentes distintas indican 500 000 comandos/mes o 10 000/día. Si el límite real fuese 10 000/día, sube `LIVE_TICK_GAP_SECONDS` a `60` y baja `LIVE_TICK_BUDGET` a `24` para quedar por debajo.

## Comportamiento esperado y límites honestos

- **Primer barrido:** con ~36 consultas por 2 min, recorrer los 214 tarda varios minutos en frío. Las partidas aparecen progresivamente. Las salas agrupan streamers (una consulta cubre varios) y los vistos activos recientemente se revisan primero, lo que acelera el descubrimiento.
- **Frescura:** cada sala viva se reconfirma cada ~90 s; si el consultado ya no está en partida, la sala completa se descarta.
- **Un solo escáner:** con 1 o con 1000 visitantes, el gasto hacia el bot es el mismo.
- **Si Redis cae:** `/api/live` responde 503 y el cliente conserva lo último que tenía; `/api/lobby` degrada a su caché local.
- **Recomendación al dueño:** pedir al responsable del bot un endpoint por lotes o con caché propia; sería la mejora definitiva y evitaría cualquier riesgo para su servidor.

## Verificación

1. `npx tsc --noEmit` y `npm run lint` sin errores nuevos.
2. **Local (sin Redis, memoria):** `npm run dev`, abre `/`. En la terminal debe verse `[scanner] tick: ...` aproximadamente cada 40 s, y **no** un escaneo masivo al cargar.
3. `curl http://localhost:3000/api/live` dos veces con ≥ 40 s de diferencia: `updatedAt` cambia y `verifiedRecently` crece.
4. **Varios visitantes:** abre 3 pestañas. Los logs `[scanner] tick` siguen apareciendo a ritmo constante (no se triplican).
5. **Pestaña oculta:** al cambiar de pestaña, el polling se pausa; al volver, se refresca de inmediato.
6. **Lobby:** hacer clic en una card de una sala conocida responde `cached: true` sin llamar al bot; el botón de refrescar fuerza consulta pero respeta enfriamiento y tope global (verás el mensaje de error en español si se supera).
7. **Producción:** en la consola de Upstash (Data Browser) deben existir `sb6:state` y, tras búsquedas manuales, claves `sb6:room:<login>` con TTL ~90 s. Revisa la pestaña de uso/comandos tras unas horas.

## Informe final que debes entregar

1. Archivos creados, modificados y eliminados.
2. Versión de Next detectada y si usaste `after` o `waitUntil`.
3. Cualquier punto de `LobbyFinder.tsx` que no pudiste adaptar limpiamente y por qué.
4. Referencias residuales a `/api/feed` que encontraste y cómo las resolviste.
