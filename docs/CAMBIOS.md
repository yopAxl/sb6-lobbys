# Cambios: trackeo por salas (1 consulta → todas las cards de la sala)

Archivos completos listos para copiar:

- `src/lib/room.ts` (nuevo)
- `src/app/api/feed/route.ts` (reemplaza el actual)

Parches para los demás archivos:

---

## 1. `src/lib/resolve.ts` — aliases aprendidos en runtime

Agrega junto a `handleCache`:

```ts
// handle normalizado -> streamer, aprendido al consultar a alguien (botHandle)
const learnedHandles = new Map<string, Streamer>();

export function learnHandle(handle: string, streamer: Streamer): void {
  const key = normalizeHandleForMatch(handle);
  if (key) learnedHandles.set(key, streamer);
}
```

Cambia el `return` final de `resolveHandleLocally`:

```ts
  // Step 1: Local match against key, nombre, and riotId gameName
  return localHandleIndex.get(compact) ?? learnedHandles.get(compact);
```

En `resolveHandleViaEndpoint`, justo después de calcular `matched`:

```ts
    if (matched) learnHandle(cleanHandle, matched);
```

---

## 2. `src/app/api/lobby/route.ts`

Import:

```ts
import { buildRoom, forgetLogin, getLobbyFromRoom, putRoom } from '@/lib/room';
```

Justo después de validar `streamer` (antes de la caché):

```ts
  const fresh = req.nextUrl.searchParams.get('fresh') === '1';

  // Si ya conocemos su sala (por el feed o por la búsqueda de un compañero),
  // se responde con la perspectiva invertida: 0 peticiones al bot.
  if (!fresh) {
    const fromRoom = getLobbyFromRoom(streamer.login);
    if (fromRoom) return NextResponse.json(fromRoom);
  }
```

La caché de 15 s debe respetar `fresh`:

```ts
  if (!fresh && cached && cached.expiresAt > now) {
```

Dentro del `try` del `pending`, después de calcular `resolvedLobby`:

```ts
        if (parsed.status === 'in_game') {
          putRoom(buildRoom(streamer, parsed, resolvedLobby)); // precarga a todos los compañeros
        } else if (parsed.status === 'not_in_game') {
          forgetLogin(streamer.login);
        }
```

---

## 3. `src/components/LobbyFinder.tsx`

### 3.1 Constantes y pacing (arriba del archivo)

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

### 3.2 Estado nuevo (junto a los demás `feed*`)

```ts
  const [feedStarted, setFeedStarted] = useState(false);
  const [feedDelayMs, setFeedDelayMs] = useState(MIN_GAP_MS);
  const feedItemsRef = useRef<FeedItem[]>([]);
  const feedCallsRef = useRef<CallLogEntry[]>([]);
```

### 3.3 `fetchLobby` con parámetro `fresh`

```ts
  const fetchLobby = useCallback(async (login: string, fresh = false) => {
    // ...igual que antes...
      const res = await fetch(
        `/api/lobby?player=${encodeURIComponent(login)}${fresh ? '&fresh=1' : ''}`,
        { cache: 'no-store' }
      );
```

Y en los botones "Reintentar" y "Actualizado hace Xs" usa `fetchLobby(selectedLogin, true)`.
La carga automática al seleccionar (`useEffect`) se queda sin `fresh`, para aprovechar la sala ya conocida.

### 3.4 `fetchFeedBatch` (reemplazo completo)

> Bug que corrige: el `useCallback(..., [])` leía `feedItems` desde una closure vieja
> (siempre `[]`), así que `?skip=` **nunca se enviaba** al servidor. Ahora lee de `feedItemsRef`.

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

### 3.5 Efectos del feed (reemplazan a los dos actuales)

> Bug que corrige: la condición `feedScanned === 0` hacía que, si el primer bloque
> terminaba en 429 (scanned = 0), se relanzara `fetchFeedBatch(0)` en bucle.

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

### 3.6 Texto del pacing en la UI

Reemplaza el ternario con `feedScanned % 48`:

```tsx
<p className="font-mono text-[11px] text-[var(--text-muted)]">
  {feedRateLimited
    ? 'Enfriamiento de 65s para que se reinicie la ventana de Riot…'
    : `Siguiente bloque en ${Math.ceil(feedDelayMs / 1000)}s…`}
</p>
```

Y en el botón: `Cargar ahora ({BLOCK_SIZE} más)`.

---

## Siguiente paso (no incluido): estado compartido entre usuarios

`roomByLogin`, `batchCache` y `lobbyCache` siguen siendo por instancia. Como `Room` ya es un
objeto JSON serializable, migrar a Upstash/Vercel KV es directo: `putRoom` hace
`SET room:<login> <json> EX 60` por cada miembro, y `getRoom` hace `GET`. Con un cron/worker único
que recorra el listado cada ~90 s, todos los usuarios leen el mismo snapshot sin gastar peticiones del bot.
