# Instrucciones para el agente: SoloBoom 2026 Lobby Finder

Proyecto: Next.js (App Router) + TypeScript, alias `@/` → `src/`.
Este documento contiene **todos** los cambios a aplicar. Hazlos en el orden indicado.

Hay dos bloques de trabajo independientes:

- **Parte A**: trackeo por "salas" (una consulta al bot genera las cards de todos los compañeros de la partida y evita consultarlos). Incluye correcciones de bugs.
- **Parte B**: fotos de perfil de Twitch y Kick.

## Reglas generales

- No cambies nada fuera de lo descrito. Si un archivo difiere de lo esperado (nombres, imports), adáptate sin cambiar la lógica.
- Archivos **nuevos**: créalos con el contenido exacto.
- Archivos **existentes** marcados como "reemplazo completo": sustituye todo el contenido.
- Archivos **existentes** con "parche": aplica solo los cambios indicados.
- Al terminar ejecuta `npx tsc --noEmit` y `npm run lint` y corrige errores que hayas introducido.
- Los textos de UI están en español; mantenlos así.

## Resumen de archivos

| Archivo | Acción |
|---|---|
| `src/lib/room.ts` | **Nuevo** (Parte A) |
| `src/app/api/feed/route.ts` | **Reemplazo completo** (Parte A) |
| `src/lib/resolve.ts` | Parche (Parte A) |
| `src/app/api/lobby/route.ts` | Parche (Parte A) |
| `src/components/LobbyFinder.tsx` | Parche (Partes A y B) |
| `src/data/kick-channels.ts` | **Nuevo** (Parte B) |
| `src/lib/avatars.ts` | **Nuevo** (Parte B) |
| `src/app/api/avatars/route.ts` | **Nuevo** (Parte B) |
| `src/components/StreamerAvatar.tsx` | **Nuevo** (Parte B) |
| `.env.local` y Vercel | Variables de entorno (Parte B) |

---

# PARTE A — Trackeo por salas

## Objetivo

Hoy el feed consulta al bot de a un streamer (`GET https://bot-soloboom.onrender.com/check?player=<RIOTID>`). Una sola respuesta `in_game` ya trae **toda** la sala de SoloBoom de esa partida (el consultado + aliados + enemigos). Si lolcasti aparece con kerrizzz, kid y kendalvz, hay que:

1. Generar las 4 cards (perspectiva invertida aliado/enemigo para cada uno).
2. No consultar al bot por kerrizzz, kid ni kendalvz.
3. Precargar esa sala para que `/api/lobby?player=kid` responda sin tocar el bot.

Restricciones del upstream: 1 jugador por petición, ~60–70 peticiones por ~2 min antes de `Error 429`, siempre responde HTTP 200 (los errores vienen en el texto, por ejemplo `⚠️ ... (Error 429)`).

Bugs que esta parte también corrige:

1. El `?skip=` nunca se enviaba: `fetchFeedBatch` usaba `useCallback(..., [])` y leía `feedItems` desde una closure vieja (siempre `[]`).
2. Un sub-lote con 429 contaba como escaneado y esos streamers nunca se reintentaban.
3. Con 429 en el primer bloque (`feedScanned === 0`) se relanzaba el bloque 0 en bucle, sin pausa.
4. `inFlightBatches` compartía promesas entre peticiones con y sin `skip`, y el `finally` borraba entradas ajenas.

## A1. Nuevo: `src/lib/room.ts`

```ts
import { learnHandle } from '@/lib/resolve';
import type {
  EndpointParseResult,
  LobbyParticipant,
  NormalizedLobbyResponse,
  Streamer,
} from '@/lib/types';

/**
 * Grafo de sala (room).
 *
 * Una sola consulta al bot devuelve TODA la sala de SoloBoom de una partida:
 * el jugador consultado + sus aliados + sus enemigos. Con eso se conoce la
 * partida completa, así que la guardamos como "sala" con dos lados (A/B) y
 * derivamos la vista de CUALQUIER miembro invirtiendo aliado/enemigo.
 *
 *   Consultado: lolcasti (lado A)
 *   Aliados:    kerrizzz (A)
 *   Enemigos:   kid (B), kendalvz (B)
 *
 *   Vista de kid  -> aliado: kendalvz | enemigos: lolcasti, kerrizzz
 */

export type RoomSide = 'A' | 'B';

export interface RoomMember {
  /** Handle del bot sin '@'. */
  handle: string;
  /** 'A' = mismo equipo que el jugador consultado, 'B' = equipo contrario. */
  side: RoomSide;
  champion?: string;
  rank?: string;
  /** Undefined si el handle no se pudo resolver a un streamer. */
  streamer?: Streamer;
}

export interface Room {
  members: RoomMember[];
  /** Momento (ms epoch) en que el bot confirmó esta sala. */
  observedAt: number;
}

/** Una sala confirmada hace menos de esto se considera vigente. */
export const ROOM_TTL_MS = 60_000;
const MAX_INDEXED = 400;

// login -> sala vigente en la que está ese streamer.
// Nota: en Vercel es por instancia (ver "Siguiente paso" al final de la Parte A).
const roomByLogin = new Map<string, Room>();

function prune(now: number) {
  if (roomByLogin.size < MAX_INDEXED) return;
  for (const [login, room] of roomByLogin) {
    if (now - room.observedAt > ROOM_TTL_MS) roomByLogin.delete(login);
  }
}

/** Construye la sala a partir de UNA respuesta `in_game` del bot. */
export function buildRoom(
  source: Streamer,
  parsed: EndpointParseResult,
  lobby: LobbyParticipant[]
): Room {
  // Aprendemos gratis el handle real del consultado (sirve de alias en otras salas).
  if (parsed.botHandle) learnHandle(parsed.botHandle, source);

  const sourceMember: RoomMember = {
    handle: parsed.botHandle ?? source.login,
    side: 'A',
    champion: parsed.champion,
    rank: parsed.rank,
    streamer: source,
  };

  const mates = lobby.map(
    (p): RoomMember => ({
      handle: p.handle,
      side: p.team === 'ally' ? 'A' : 'B',
      champion: p.champion,
      rank: p.rank,
      streamer: p.streamer,
    })
  );

  return { members: [sourceMember, ...mates], observedAt: Date.now() };
}

/** Indexa la sala bajo el login de cada miembro resuelto. */
export function putRoom(room: Room): void {
  prune(Date.now());
  for (const member of room.members) {
    if (!member.streamer) continue;
    const existing = roomByLogin.get(member.streamer.login);
    if (existing && existing.observedAt > room.observedAt) continue; // ya hay una más nueva
    roomByLogin.set(member.streamer.login, room);
  }
}

export function getRoom(login: string, now = Date.now()): Room | undefined {
  const room = roomByLogin.get(login);
  if (!room) return undefined;
  if (now - room.observedAt > ROOM_TTL_MS) {
    roomByLogin.delete(login);
    return undefined;
  }
  return room;
}

/** Llamar cuando el bot confirma que el streamer NO está en partida. */
export function forgetLogin(login: string): void {
  roomByLogin.delete(login);
}

/** Lobby (aliados/enemigos) desde la perspectiva de `me`. */
export function lobbyFor(room: Room, me: RoomMember): LobbyParticipant[] {
  return room.members
    .filter((m) => m !== me)
    .map(
      (m): LobbyParticipant => ({
        handle: m.handle,
        team: m.side === me.side ? 'ally' : 'enemy',
        champion: m.champion,
        rank: m.rank,
        streamer: m.streamer,
      })
    );
}

/**
 * Respuesta completa de /api/lobby para `login`, sintetizada desde una sala
 * ya conocida (0 peticiones al bot). `fetchedAt` es el momento real en que el
 * bot confirmó la sala, así "Actualizado hace Xs" es honesto.
 */
export function getLobbyFromRoom(login: string): NormalizedLobbyResponse | null {
  const room = getRoom(login);
  if (!room) return null;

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
```

## A2. Reemplazo completo: `src/app/api/feed/route.ts`

```ts
import { NextRequest, NextResponse } from 'next/server';
import { ALL_STREAMERS } from '@/data/streamers';
import { resolveHandleLocally } from '@/lib/resolve';
import { type Room, buildRoom, forgetLogin, getRoom, putRoom } from '@/lib/room';
import { type Streamer, parseEndpointText } from '@/lib/types';

const UPSTREAM_BASE = 'https://bot-soloboom.onrender.com/check';
const FEED_CACHE_TTL_MS = 60_000; // 60s per batch
const CONCURRENCY = 2;
const BATCH_DELAY_MS = 450;
const MAX_LIMIT = 16;

export interface FeedItem {
  streamer: Streamer;
  champion?: string;
  rank?: string;
  lobbyCount: number;
  alliesCount: number;
  enemiesCount: number;
  mates: string[];
  matesLogins: string[];
  /** true si la card se sintetizó desde la sala de otro streamer (0 peticiones). */
  derived: boolean;
}

export interface FeedResponse {
  items: FeedItem[];
  scanned: number;
  total: number;
  nextOffset: number;
  hasMore: boolean;
  rateLimited: boolean;
  /** Peticiones reales hechas al bot en este bloque (para el pacing del cliente). */
  upstreamCalls: number;
  fetchedAt: string;
  cached: boolean;
}

const batchCache = new Map<string, { data: FeedResponse; expiresAt: number }>();
const inFlightBatches = new Map<string, Promise<FeedResponse>>();

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface QueryResult {
  room: Room | null;
  rateLimited: boolean;
}

async function queryStreamer(streamer: Streamer): Promise<QueryResult> {
  const url = `${UPSTREAM_BASE}?player=${encodeURIComponent(streamer.riotId)}`;
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });

    if (res.status === 429) return { room: null, rateLimited: true };
    if (!res.ok) return { room: null, rateLimited: false };

    const rawText = await res.text();
    if (rawText.includes('Error 429') || rawText.startsWith('⚠️')) {
      return { room: null, rateLimited: true };
    }

    const parsed = parseEndpointText(rawText);

    if (parsed.status === 'not_in_game') {
      forgetLogin(streamer.login);
      return { room: null, rateLimited: false };
    }
    if (parsed.status !== 'in_game') {
      return { room: null, rateLimited: false };
    }

    const lobby = parsed.lobby.map((p) => ({
      ...p,
      streamer: resolveHandleLocally(p.handle),
    }));

    if (process.env.NODE_ENV === 'development') {
      const unresolved = lobby.filter((p) => !p.streamer).map((p) => p.handle);
      if (unresolved.length > 0) {
        console.info(
          `[feed] Handles sin resolver en la sala de "${streamer.login}" (no se pueden espejar ni saltar):`,
          unresolved,
          '→ agrégalos a src/data/aliases.ts'
        );
      }
    }

    return { room: buildRoom(streamer, parsed, lobby), rateLimited: false };
  } catch {
    return { room: null, rateLimited: false };
  }
}

/** Una sala → una card por cada miembro con streamer (perspectiva invertida). */
function roomToFeedItems(room: Room, sourceLogin: string): FeedItem[] {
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
      derived: me.streamer.login !== sourceLogin,
    });
  }
  return items;
}

export async function GET(req: NextRequest) {
  const offsetParam = Number(req.nextUrl.searchParams.get('offset') ?? '0');
  const limitParam = Number(req.nextUrl.searchParams.get('limit') ?? '12');
  const forceRefresh = req.nextUrl.searchParams.get('refresh') === '1';
  const skipParam = req.nextUrl.searchParams.get('skip') ?? '';
  const skipSet = new Set(
    skipParam
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );

  const offset = Number.isFinite(offsetParam) && offsetParam >= 0 ? Math.floor(offsetParam) : 0;
  const limit =
    Number.isFinite(limitParam) && limitParam > 0
      ? Math.min(Math.floor(limitParam), MAX_LIMIT)
      : 12;

  const cacheKey = `${offset}:${limit}`;
  const now = Date.now();

  if (!forceRefresh && skipSet.size === 0) {
    const cached = batchCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return NextResponse.json({ ...cached.data, cached: true });
    }
  }

  let pending = skipSet.size === 0 ? inFlightBatches.get(cacheKey) : undefined;
  if (!pending) {
    pending = (async (): Promise<FeedResponse> => {
      try {
        const slice = ALL_STREAMERS.slice(offset, offset + limit);
        const found = new Map<string, FeedItem>();
        // Logins que ya tienen card (o están cubiertos por una sala): no se consultan.
        const covered = new Set<string>(skipSet);
        let rateLimited = false;
        let scanned = 0;
        let upstreamCalls = 0;

        const ingest = (room: Room, sourceLogin: string) => {
          putRoom(room);
          for (const item of roomToFeedItems(room, sourceLogin)) {
            if (!found.has(item.streamer.login)) found.set(item.streamer.login, item);
            covered.add(item.streamer.login);
          }
        };

        for (let i = 0; i < slice.length; i += CONCURRENCY) {
          const rawBatch = slice.slice(i, i + CONCURRENCY);
          const toQuery: Streamer[] = [];

          for (const s of rawBatch) {
            if (covered.has(s.login)) continue;
            // Sala vigente en memoria (por otro usuario o por una búsqueda): 0 peticiones.
            const cachedRoom = forceRefresh ? undefined : getRoom(s.login);
            if (cachedRoom) {
              ingest(cachedRoom, s.login);
              continue;
            }
            toQuery.push(s);
          }

          if (toQuery.length > 0) {
            upstreamCalls += toQuery.length;
            const results = await Promise.all(toQuery.map(queryStreamer));

            for (let k = 0; k < results.length; k++) {
              const r = results[k];
              if (r.rateLimited) rateLimited = true;
              if (r.room) ingest(r.room, toQuery[k].login);
            }

            if (rateLimited) break; // este sub-lote NO cuenta como escaneado → se reintenta
          }

          scanned += rawBatch.length;

          if (toQuery.length > 0 && i + CONCURRENCY < slice.length) {
            await sleep(BATCH_DELAY_MS);
          }
        }

        const items = Array.from(found.values()).sort((a, b) => b.lobbyCount - a.lobbyCount);

        const nextOffset = offset + scanned;
        const response: FeedResponse = {
          items,
          scanned,
          total: ALL_STREAMERS.length,
          nextOffset,
          hasMore: nextOffset < ALL_STREAMERS.length,
          rateLimited,
          upstreamCalls,
          fetchedAt: new Date().toISOString(),
          cached: false,
        };

        if (!rateLimited) {
          batchCache.set(cacheKey, {
            data: response,
            expiresAt: Date.now() + FEED_CACHE_TTL_MS,
          });
        }

        return response;
      } finally {
        inFlightBatches.delete(cacheKey);
      }
    })();

    if (skipSet.size === 0) inFlightBatches.set(cacheKey, pending);
  }

  const result = await pending;
  return NextResponse.json(result);
}
```

> Nota: en el `finally` solo conviene borrar `inFlightBatches` cuando `skipSet.size === 0`. Si al compilar ves que el `finally` borra la entrada de otra petición, cámbialo a `if (skipSet.size === 0) inFlightBatches.delete(cacheKey);`.

## A3. Parche: `src/lib/resolve.ts` (alias aprendidos)

`room.ts` importa `learnHandle` desde aquí, así que este parche es **obligatorio**. Tres ediciones:

**1.** Debajo de `const handleCache = new Map<string, HandleCacheEntry>();` agrega:

```ts
// handle normalizado -> streamer, aprendido al consultar a alguien (botHandle)
const learnedHandles = new Map<string, Streamer>();

export function learnHandle(handle: string, streamer: Streamer): void {
  const key = normalizeHandleForMatch(handle);
  if (key) learnedHandles.set(key, streamer);
}
```

**2.** En `resolveHandleLocally`, cambia el `return` final:

```ts
  // Step 1: Local match against key, nombre, and riotId gameName
  return localHandleIndex.get(compact) ?? learnedHandles.get(compact);
```

**3.** En `resolveHandleViaEndpoint`, justo después de `const matched = ...;`:

```ts
    if (matched) learnHandle(cleanHandle, matched);
```

## A4. Parche: `src/app/api/lobby/route.ts`

**Import** (agregar):

```ts
import { buildRoom, forgetLogin, getLobbyFromRoom, putRoom } from '@/lib/room';
```

**Justo después de validar `streamer`** (antes de calcular `cacheKey` y la caché):

```ts
  const fresh = req.nextUrl.searchParams.get('fresh') === '1';

  // Si ya conocemos su sala (por el feed o por la búsqueda de un compañero),
  // se responde con la perspectiva invertida: 0 peticiones al bot.
  if (!fresh) {
    const fromRoom = getLobbyFromRoom(streamer.login);
    if (fromRoom) return NextResponse.json(fromRoom);
  }
```

**La caché de 15 s debe respetar `fresh`**: cambia

```ts
  if (cached && cached.expiresAt > now) {
```

por

```ts
  if (!fresh && cached && cached.expiresAt > now) {
```

**Dentro del `try` del `pending`**, justo después de calcular `resolvedLobby` (y antes de armar `normalized`):

```ts
        if (parsed.status === 'in_game') {
          putRoom(buildRoom(streamer, parsed, resolvedLobby)); // precarga a todos los compañeros
        } else if (parsed.status === 'not_in_game') {
          forgetLogin(streamer.login);
        }
```

## A5. Parche: `src/components/LobbyFinder.tsx` (feed, pacing y refresco)

### A5.1 Constantes y pacing

Agrega arriba, junto a `RECENT_STORAGE_KEY`:

```ts
const BLOCK_SIZE = 12;
const RIOT_BUDGET = 55; // peticiones por ventana (el bot aguanta ~60–70 / 2 min)
const RIOT_WINDOW_MS = 120_000;
const MIN_GAP_MS = 3_000;
const RATE_LIMIT_COOLDOWN_MS = 65_000;

interface CallLogEntry {
  at: number;
  n: number;
}

/** Espera lo justo para no pasar el presupuesto de peticiones de la ventana móvil. */
function computeNextDelayMs(log: CallLogEntry[], rateLimited: boolean, now: number): number {
  if (rateLimited) return RATE_LIMIT_COOLDOWN_MS;

  const recent = log.filter((e) => now - e.at < RIOT_WINDOW_MS);
  const used = recent.reduce((sum, e) => sum + e.n, 0);
  if (used + BLOCK_SIZE <= RIOT_BUDGET) return MIN_GAP_MS;

  let toFree = used + BLOCK_SIZE - RIOT_BUDGET;
  for (const e of recent) {
    toFree -= e.n;
    if (toFree <= 0) return Math.max(MIN_GAP_MS, e.at + RIOT_WINDOW_MS - now);
  }
  return RIOT_WINDOW_MS;
}
```

### A5.2 Estado nuevo

Junto a los demás `useState`/`useRef` del feed:

```ts
  const [feedStarted, setFeedStarted] = useState(false);
  const [feedDelayMs, setFeedDelayMs] = useState(MIN_GAP_MS);
  const feedItemsRef = useRef<FeedItem[]>([]);
  const feedCallsRef = useRef<CallLogEntry[]>([]);
```

### A5.3 `fetchLobby` con parámetro `fresh`

Cambia la firma y la URL (el resto queda igual):

```ts
  const fetchLobby = useCallback(async (login: string, fresh = false) => {
    // ...igual que antes...
      const res = await fetch(
        `/api/lobby?player=${encodeURIComponent(login)}${fresh ? '&fresh=1' : ''}`,
        { cache: 'no-store' }
      );
```

En el botón **"Reintentar"** y en el botón **"Actualizado hace Xs"** usa `fetchLobby(selectedLogin, true)`.
El `useEffect` que dispara `fetchLobby(selectedLogin)` al seleccionar un streamer se queda **sin** `fresh` (así aprovecha la sala ya conocida).

### A5.4 `fetchFeedBatch`: reemplazo completo

```ts
  const fetchFeedBatch = useCallback(
    async (offset = 0, append = false, forceRefresh = false) => {
      feedAbortRef.current?.abort();
      const controller = new AbortController();
      feedAbortRef.current = controller;

      if (append) {
        setFeedLoadingMore(true);
      } else {
        setFeedLoading(true);
      }
      setFeedRateLimited(false);

      try {
        const params = new URLSearchParams({
          offset: String(offset),
          limit: String(BLOCK_SIZE),
        });
        if (forceRefresh) params.set('refresh', '1');

        if (append && feedItemsRef.current.length > 0) {
          const skip = new Set<string>();
          for (const item of feedItemsRef.current) {
            skip.add(item.streamer.login);
            for (const m of item.matesLogins) skip.add(m);
          }
          params.set('skip', Array.from(skip).join(','));
        }

        const res = await fetch(`/api/feed?${params.toString()}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) return;
        const json = (await res.json()) as FeedResponse;

        const now = Date.now();
        feedCallsRef.current = feedCallsRef.current
          .filter((e) => now - e.at < RIOT_WINDOW_MS)
          .concat({ at: now, n: json.upstreamCalls });

        const merged = append ? [...feedItemsRef.current, ...json.items] : json.items;
        const unique = new Map<string, FeedItem>();
        for (const item of merged) unique.set(item.streamer.login, item);
        const next = Array.from(unique.values()).sort((a, b) => b.lobbyCount - a.lobbyCount);

        feedItemsRef.current = next;
        setFeedItems(next);
        setFeedNextOffset(json.nextOffset);
        setFeedHasMore(json.hasMore);
        setFeedScanned((prev) => (append ? prev + json.scanned : json.scanned));
        setFeedRateLimited(json.rateLimited);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      } finally {
        setFeedStarted(true);
        setFeedLoading(false);
        setFeedLoadingMore(false);
      }
    },
    []
  );
```

### A5.5 Efectos del feed: reemplazan a los dos actuales

Elimina el `useEffect` "Load first batch when on home screen" y el "Progressively auto-chain next 12-player batch", y pon estos:

```ts
  // Primer bloque al abrir la home
  useEffect(() => {
    if (!selectedLogin && !feedStarted && !feedLoading) {
      fetchFeedBatch(0, false, false);
    }
  }, [selectedLogin, feedStarted, feedLoading, fetchFeedBatch]);

  // Encadenado con pacing por presupuesto de peticiones reales
  useEffect(() => {
    if (selectedLogin || !feedStarted || !feedHasMore || feedLoading || feedLoadingMore) {
      return;
    }

    const delayMs = computeNextDelayMs(feedCallsRef.current, feedRateLimited, Date.now());
    setFeedDelayMs(delayMs);

    const timer = window.setTimeout(() => {
      fetchFeedBatch(feedNextOffset, true, false);
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [
    selectedLogin,
    feedStarted,
    feedHasMore,
    feedLoading,
    feedLoadingMore,
    feedRateLimited,
    feedNextOffset,
    fetchFeedBatch,
  ]);
```

### A5.6 Texto de pacing en la UI

Donde hoy hay un ternario con `feedScanned % 48 === 0`, deja:

```tsx
<p className="font-mono text-[11px] text-[var(--text-muted)]">
  {feedRateLimited
    ? 'Enfriamiento de 65s para que se reinicie la ventana de Riot…'
    : `Siguiente bloque en ${Math.ceil(feedDelayMs / 1000)}s…`}
</p>
```

Y el texto del botón pasa a `Cargar ahora ({BLOCK_SIZE} más)` (con `{}` de JSX).

## A6. Verificación de la Parte A

1. `npx tsc --noEmit` sin errores.
2. Con el servidor en dev: abre `/`. En la terminal no debe haber bucles de peticiones con 429.
3. Cuando un streamer aparezca "está con X, Y", deben existir también cards propias para X e Y con la perspectiva invertida (si estaban de aliados, siguen siendo aliados entre sí; el resto, enemigos).
4. Haz clic en una card espejo: `/api/lobby?player=<login>` debe responder con `cached: true` y `fetchedAt` igual al de la sala original, sin llamar al bot. El botón "Actualizado hace Xs" debe forzar consulta nueva (`fresh=1`).

## A7. Siguiente paso (no implementar ahora)

`roomByLogin`, `batchCache` y `lobbyCache` son por instancia en Vercel. `Room` es JSON serializable: migrar a Upstash/Vercel KV sería `SET room:<login> <json> EX 60` por miembro en `putRoom`, y `GET` en `getRoom`. Además, un cron/worker único que recorra el listado cada ~90 s permitiría que todos los usuarios lean el mismo snapshot sin gastar peticiones del bot.

---

# PARTE B — Fotos de perfil de Twitch y Kick

## Objetivo

Mostrar la foto de perfil de cada streamer (Twitch o Kick). Todo se consulta en el **servidor** (los secrets no deben llegar al cliente), una vez para los ~214 streamers, y se cachea 24 h en el CDN de Vercel.

## B0. Credenciales (lo hace el dueño del proyecto, no el agente)

**Twitch**: https://dev.twitch.tv/console → *Register Your Application*: Name único, OAuth Redirect URL `http://localhost`, Category `Website Integration`, Client Type `Confidential` → *Manage* → copiar Client ID y *New Secret*.

**Kick**: en la cuenta de Kick, Ajustes → pestaña *Developer* → crear app → Client ID y Secret. Documentación: https://docs.kick.com

Variables de entorno (en `.env.local` y en Vercel):

```
TWITCH_CLIENT_ID=
TWITCH_CLIENT_SECRET=
KICK_CLIENT_ID=
KICK_CLIENT_SECRET=
```

Si no hay streamers en Kick, las dos últimas pueden omitirse. El agente **no debe** inventar valores ni escribir secrets en el repo.

## B1. Nuevo: `src/data/kick-channels.ts`

```ts
/**
 * Streamers que transmiten en Kick: login interno (clave de STREAMERS) -> slug del canal en Kick.
 * Los que NO estén aquí se tratan como Twitch.
 */
export const KICK_CHANNELS: Record<string, string> = {
  // ejemplo: sazzlg: 'sazzlg',
};
```

El dueño debe completarlo; el agente lo deja con el comentario de ejemplo.

## B2. Nuevo: `src/lib/avatars.ts`

Requiere que existan `getTwitchLogin` en `@/data/twitch-overrides` (ya existe en el proyecto) y `ALL_STREAMERS` en `@/data/streamers`.

```ts
import { KICK_CHANNELS } from '@/data/kick-channels';
import { ALL_STREAMERS } from '@/data/streamers';
import { getTwitchLogin } from '@/data/twitch-overrides';

/** login interno del streamer -> URL de su foto de perfil */
export type AvatarMap = Record<string, string>;

const AVATAR_TTL_MS = 24 * 60 * 60 * 1000;
const TWITCH_BATCH = 100; // máx. de `login` por petición a Helix
const KICK_BATCH = 50; // máx. de ids/slugs por petición a Kick

interface Token {
  value: string;
  expiresAt: number;
}

let twitchToken: Token | null = null;
let kickToken: Token | null = null;
let avatarCache: { data: AvatarMap; expiresAt: number } | null = null;
let inFlight: Promise<AvatarMap> | null = null;

async function requestAppToken(url: string, id: string, secret: string): Promise<Token | null> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: id,
        client_secret: secret,
        grant_type: 'client_credentials',
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!json.access_token) return null;
    const ttl = Math.max(60, (json.expires_in ?? 3600) - 3600);
    return { value: json.access_token, expiresAt: Date.now() + ttl * 1000 };
  } catch {
    return null;
  }
}

/* ───────────────────────────── Twitch ───────────────────────────── */

async function getTwitchToken(): Promise<string | null> {
  const id = process.env.TWITCH_CLIENT_ID;
  const secret = process.env.TWITCH_CLIENT_SECRET;
  if (!id || !secret) return null;
  if (twitchToken && twitchToken.expiresAt > Date.now()) return twitchToken.value;
  twitchToken = await requestAppToken('https://id.twitch.tv/oauth2/token', id, secret);
  return twitchToken?.value ?? null;
}

async function fetchTwitchAvatars(byTwitchLogin: Map<string, string>): Promise<AvatarMap> {
  const token = await getTwitchToken();
  const clientId = process.env.TWITCH_CLIENT_ID;
  if (!token || !clientId) return {};

  const out: AvatarMap = {};
  const logins = Array.from(byTwitchLogin.keys());

  for (let i = 0; i < logins.length; i += TWITCH_BATCH) {
    const q = new URLSearchParams();
    for (const l of logins.slice(i, i + TWITCH_BATCH)) q.append('login', l);

    try {
      const res = await fetch(`https://api.twitch.tv/helix/users?${q}`, {
        headers: { Authorization: `Bearer ${token}`, 'Client-Id': clientId },
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      });
      if (res.status === 401) {
        twitchToken = null;
        break;
      }
      if (!res.ok) continue;
      // Los logins inexistentes simplemente no vienen en la respuesta (no hay error).
      const json = (await res.json()) as { data: { login: string; profile_image_url: string }[] };
      for (const u of json.data) {
        const key = byTwitchLogin.get(u.login.toLowerCase());
        if (key && u.profile_image_url) out[key] = u.profile_image_url;
      }
    } catch {
      // seguimos con el siguiente lote
    }
  }
  return out;
}

/* ───────────────────────────── Kick ───────────────────────────── */

async function getKickToken(): Promise<string | null> {
  const id = process.env.KICK_CLIENT_ID;
  const secret = process.env.KICK_CLIENT_SECRET;
  if (!id || !secret) return null;
  if (kickToken && kickToken.expiresAt > Date.now()) return kickToken.value;
  kickToken = await requestAppToken('https://id.kick.com/oauth/token', id, secret);
  return kickToken?.value ?? null;
}

async function kickGet<T>(path: string, token: string): Promise<T | null> {
  try {
    const res = await fetch(`https://api.kick.com/public/v1${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 401) {
      kickToken = null;
      return null;
    }
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

interface KickChannel {
  slug: string;
  broadcaster_user_id?: number;
  profile_picture?: string;
}

async function fetchKickChannels(token: string, slugs: string[]): Promise<KickChannel[]> {
  const q = new URLSearchParams();
  for (const s of slugs) q.append('slug', s);
  const json = await kickGet<{ data?: KickChannel[] }>(`/channels?${q}`, token);
  return json?.data ?? [];
}

async function fetchKickAvatars(bySlug: Map<string, string>): Promise<AvatarMap> {
  const token = await getKickToken();
  if (!token) return {};

  const out: AvatarMap = {};
  const slugs = Array.from(bySlug.keys());
  const needUserLookup = new Map<number, string>(); // user_id -> login interno

  for (let i = 0; i < slugs.length; i += KICK_BATCH) {
    const chunk = slugs.slice(i, i + KICK_BATCH);
    let channels = await fetchKickChannels(token, chunk);

    // Un slug inexistente hace fallar TODO el lote con 400 → reintento uno por uno.
    if (channels.length === 0 && chunk.length > 1) {
      channels = [];
      for (const slug of chunk) channels.push(...(await fetchKickChannels(token, [slug])));
    }

    for (const c of channels) {
      const login = bySlug.get(c.slug.toLowerCase());
      if (!login) continue;
      if (c.profile_picture) out[login] = c.profile_picture;
      else if (c.broadcaster_user_id) needUserLookup.set(c.broadcaster_user_id, login);
    }
  }

  // Si /channels no trae la foto, se pide a /users por id de usuario.
  const ids = Array.from(needUserLookup.keys());
  for (let i = 0; i < ids.length; i += KICK_BATCH) {
    const q = new URLSearchParams();
    for (const id of ids.slice(i, i + KICK_BATCH)) q.append('id', String(id));
    const json = await kickGet<{ data?: { user_id: number; profile_picture?: string }[] }>(
      `/users?${q}`,
      token
    );
    for (const u of json?.data ?? []) {
      const login = needUserLookup.get(u.user_id);
      if (login && u.profile_picture) out[login] = u.profile_picture;
    }
  }

  return out;
}

/* ───────────────────────────── Público ───────────────────────────── */

async function buildAvatars(): Promise<AvatarMap> {
  const byTwitchLogin = new Map<string, string>();
  const byKickSlug = new Map<string, string>();

  for (const s of ALL_STREAMERS) {
    const kickSlug = KICK_CHANNELS[s.login];
    if (kickSlug) byKickSlug.set(kickSlug.toLowerCase(), s.login);
    else byTwitchLogin.set(getTwitchLogin(s).toLowerCase(), s.login);
  }

  const [twitch, kick] = await Promise.all([
    fetchTwitchAvatars(byTwitchLogin),
    fetchKickAvatars(byKickSlug),
  ]);
  return { ...twitch, ...kick };
}

export async function getAllAvatars(): Promise<AvatarMap> {
  if (avatarCache && avatarCache.expiresAt > Date.now()) return avatarCache.data;
  if (!inFlight) {
    inFlight = buildAvatars()
      .then((data) => {
        // Si salió vacío (credenciales faltantes o error) no se cachea.
        if (Object.keys(data).length > 0) {
          avatarCache = { data, expiresAt: Date.now() + AVATAR_TTL_MS };
        }
        return data;
      })
      .finally(() => {
        inFlight = null;
      });
  }
  return inFlight;
}
```

**Importante (Kick)**: la URL del token (`https://id.kick.com/oauth/token`) y el campo `profile_picture` en `/channels` y `/users` están tomados de librerías de terceros, no de la documentación oficial. Verifícalos contra https://docs.kick.com y ajusta nombres de campos o rutas si difieren. Si hay discrepancias, no cambies la estructura: solo ajusta URLs y campos.

## B3. Nuevo: `src/app/api/avatars/route.ts`

```ts
import { NextResponse } from 'next/server';
import { getAllAvatars } from '@/lib/avatars';

export async function GET() {
  const data = await getAllAvatars();
  const ok = Object.keys(data).length > 0;

  return NextResponse.json(data, {
    headers: {
      // El CDN de Vercel la comparte entre TODOS los usuarios (1 sola consulta a Twitch/Kick por día).
      'Cache-Control': ok
        ? 'public, s-maxage=86400, stale-while-revalidate=604800'
        : 'no-store',
    },
  });
}
```

## B4. Nuevo: `src/components/StreamerAvatar.tsx`

```tsx
'use client';

import { useEffect, useState } from 'react';
import type { Streamer } from '@/lib/types';

let avatarPromise: Promise<Record<string, string>> | null = null;

/** Una sola petición a /api/avatars compartida por todos los componentes. */
export function useAvatars(): Record<string, string> {
  const [avatars, setAvatars] = useState<Record<string, string>>({});

  useEffect(() => {
    let alive = true;
    if (!avatarPromise) {
      avatarPromise = fetch('/api/avatars')
        .then((r) => (r.ok ? (r.json() as Promise<Record<string, string>>) : {}))
        .catch(() => ({}));
    }
    avatarPromise.then((data) => {
      if (alive) setAvatars(data);
    });
    return () => {
      alive = false;
    };
  }, []);

  return avatars;
}

interface StreamerAvatarProps {
  streamer: Pick<Streamer, 'login' | 'displayName'>;
  size?: number;
  className?: string;
}

export function StreamerAvatar({ streamer, size = 40, className = '' }: StreamerAvatarProps) {
  const avatars = useAvatars();
  const [failed, setFailed] = useState(false);
  const url = avatars[streamer.login];
  const initials = (streamer.displayName || streamer.login).slice(0, 2).toUpperCase();

  if (!url || failed) {
    return (
      <span
        aria-hidden="true"
        style={{ width: size, height: size }}
        className={`inline-flex shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] font-display text-xs font-bold text-[var(--text-secondary)] ${className}`}
      >
        {initials}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-full border border-[var(--border-strong)] object-cover ${className}`}
    />
  );
}
```

## B5. Usar el componente en la UI

En `src/components/LobbyFinder.tsx`:

```tsx
import { StreamerAvatar } from '@/components/StreamerAvatar';
```

1. **Cards del feed**: en el botón de cada card, dentro de `<div className="flex items-start justify-between gap-2">`, envuelve el bloque izquierdo para que la foto vaya al lado del texto:

```tsx
<div className="flex min-w-0 items-start gap-3">
  <StreamerAvatar streamer={item.streamer} size={40} />
  <div className="min-w-0">
    {/* ...los dos <p> existentes (nombre + riotId/campeón/rank)... */}
  </div>
</div>
```

2. **Banner del jugador consultado** (bloque `Queried Player Banner`): coloca `<StreamerAvatar streamer={data.player.streamer} size={56} />` a la izquierda del bloque `min-w-0 space-y-1`, dentro de un contenedor `flex items-center gap-4`.

3. **`MatchupCard` y `WatchModal`** (archivos no incluidos en este documento): si renderizan al participante, agrega `{participant.streamer && <StreamerAvatar streamer={participant.streamer} size={32} />}`. `participant.streamer` puede ser `undefined` (jugador sin stream). Si la estructura de esos componentes no permite integrarlo limpiamente, omítelo y repórtalo.

## B6. Verificación de la Parte B

1. `npx tsc --noEmit` sin errores y sin `any` nuevos.
2. Con credenciales configuradas: `GET /api/avatars` devuelve un objeto `{ "<login>": "https://static-cdn.jtvnw.net/..." }` (y `files.kick.com` para los de Kick).
3. Sin credenciales: `/api/avatars` devuelve `{}` con `Cache-Control: no-store`, y la UI muestra los círculos con iniciales sin errores en consola.
4. Las fotos se ven en las cards del feed y en el banner; si una URL falla, cae al círculo de iniciales.

## Pendiente para el dueño (fuera del alcance del agente)

- Completar `src/data/kick-channels.ts` con los streamers que están en Kick.
- Opcional: el botón "Ir a Twitch" siempre apunta a Twitch; para los de Kick habría que usar `https://kick.com/<slug>`. El `WatchModal` probablemente embebe el player de Twitch y requeriría una variante para Kick.
