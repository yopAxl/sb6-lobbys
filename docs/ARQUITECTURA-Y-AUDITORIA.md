# Arquitectura, Lógica de Funcionamiento y Auditoría — SoloBoom 2026 Lobby Finder

Este documento describe de forma técnica y completa cómo funciona la aplicación actualmente (**Next.js App Router + TypeScript**, desplegada en **Vercel Hobby** con **Upstash Redis**) y plantea una batería de preguntas de auditoría pensadas para revisar cuellos de botella, race conditions y oportunidades de mejora.

---

## 1. Contexto y restricciones del sistema

- **Fuente de datos única:** El bot público del torneo (`https://bot-soloboom.onrender.com/check?player=<riotId>`).
  - Solo acepta **1 jugador por petición** y devuelve texto plano con su estado (`in_game`, `not_in_game`, etc.), su `@handle`, campeón, rango y la lista de aliados/enemigos de SoloBoom en la misma partida.
  - Comparte una única **clave de API de Riot**: empieza a devolver `Error 429` alrededor de **~60–70 peticiones cada 2 minutos**.
  - Corre en Render (puede sufrir *cold starts* y timeouts).
- **Infraestructura:**
  - **Vercel Hobby (gratis):** funciones serverless con `maxDuration = 60` (límite de Hobby 300 s), cron jobs limitados a 1/día (por eso el escáner es *traffic-driven* con `after()`).
  - **Upstash Redis (gratis):** presupuesto limitado de comandos (500k/mes o 10k/día según plan).

---

## 2. Buscador y filtrado en el cliente (`StreamerSearch.tsx`)

Ubicación: `src/components/StreamerSearch.tsx` y `src/data/streamers.ts`.

1. **Catálogo estático:** Los ~214 participantes viven en `ALL_STREAMERS` (`login`, `displayName`, `nombre`, `riotId`, plataforma Twitch/Kick).
2. **Normalización (`normalizeText`):** pasa a minúsculas, elimina diacríticos/acentos y espacios sobrantes.
3. **Algoritmo de filtrado y ranking (`filtered`):**
   - Si la búsqueda está vacía, muestra `ALL_STREAMERS` completo.
   - Si hay texto (`q`), evalúa cada streamer contra `login`, `displayName` y `riotId` asignando prioridad:
     - `score = 0`: coincidencia exacta (`=== q`).
     - `score = 1`: prefijo (`startsWith(q)`).
     - `score = 2`: subcadena (`includes(q)`).
   - Ordena por `score` ascendente y luego alfabéticamente por `displayName`.
4. **Renderizado progresivo:** `shouldFilter={false}` en `cmdk` (el filtrado es 100% nuestro) y paginación local por scroll infinito (`visibleCount` inicia en `24` y suma `24` al llegar a 48 px del fondo).
5. **Atajos y recientes:** Atajo `/` para enfocar el input y lista de hasta 6 búsquedas recientes persistidas en `localStorage` (`sb6_recent_streamers`).

---

## 3. Resolución de identidades y handles (`resolve.ts`)

Ubicación: `src/lib/resolve.ts` y `src/data/aliases.ts`.

El bot devuelve handles de chat/Twitch/Kick (ej. `@papisosa`, `@srlalo.`) que no siempre coinciden 1:1 con el `login` o `riotId` del catálogo. La resolución sigue 4 niveles:

1. **Índice local preconstruido (`localHandleIndex`):** al arrancar la instancia, indexa `login`, `nombre` y el `gameName` del `riotId` (normalizados sin `@`, `.`, `_` ni espacios).
2. **Alias manuales (`HANDLE_ALIASES` en `aliases.ts`):** diccionario explícito que tiene **prioridad** sobre el índice local.
3. **Aprendizaje en runtime (`learnHandle`):** cuando se consulta a un streamer `source` y el bot responde con `parsed.botHandle`, se guarda en memoria (`learnedHandles`) esa asociación para futuras salas en la misma instancia. *(Nota: `learnedHandles` se llena en `buildRoom`, pero `resolveHandleLocally` consulta `HANDLE_ALIASES` y `localHandleIndex`; el fallback HTTP usa `handleCache`).*
4. **Fallback HTTP (`resolveLobbyParticipants` en `/api/lobby`):** si un participante del lobby sigue sin resolverse localmente, `/api/lobby` puede consultar `?player=@<handle>` al bot (máximo `3` resoluciones por request, concurrencia `2`, caché en memoria de `24 h` para aciertos y `5 min` para fallos). El escáner automático (`scanner.ts`) **no** hace fallback HTTP: solo usa `resolveHandleLocally` para no gastar cuota del bot.

---

## 4. Modelo de Salas y Perspectiva Invertida (`room.ts`)

Ubicación: `src/lib/room.ts`.

Una sola respuesta `in_game` del bot contiene al jugador consultado, sus aliados y sus enemigos de SoloBoom.

- **Estructura `Room`:** lista de `RoomMember` (`handle`, `side: 'A' | 'B'`, `champion`, `rank`, `streamer?`) y `observedAt`.
  - El jugador consultado queda en el lado `'A'`, sus aliados en `'A'` y sus enemigos en `'B'`.
- **Perspectiva invertida (`lobbyFor` / `lobbyResponseFromRoom`):**
  - Para sintetizar la vista de cualquier otro miembro `me` de esa sala (sin llamar al bot), todo miembro con `m.side === me.side` es `'ally'` y el resto `'enemy'`.
  - `fetchedAt` conserva el `observedAt` original de la sala.
- **Caché local en memoria (`roomByLogin`):**
  - `putRoom(room)` indexa la sala bajo el `login` de cada miembro resuelto.
  - `ROOM_TTL_MS = 60_000` (60 s). `MAX_INDEXED = 400` con poda lazy.
  - `forgetLogin(login)` borra la entrada cuando el bot confirma `not_in_game`.

---

## 5. Escáner global compartido (`scanner.ts` y `/api/live`)

Ubicación: `src/lib/scanner.ts` y `src/app/api/live/route.ts`.

### 5.1 Disparo sin cron (`after()`)
- Cada visitante en la home hace polling a `GET /api/live` cada **20 s** (`LIVE_POLL_MS = 20_000`, pausado si `document.hidden` o si está viendo un lobby).
- `/api/live` lee el estado actual de Redis (`readLive()`) y responde de inmediato con `Cache-Control: public, s-maxage=15, stale-while-revalidate=30`.
- Si `Date.now() - lastTickAt > (TICK_GAP_S - 2) * 1000`, programa `after(() => runTick())` para ejecutar el siguiente lote **después** de enviar la respuesta HTTP.

### 5.2 Ejecución de un tick (`runTick`)
1. **Frenos:** revisa `LIVE_ENABLED` y `LIVE_TICK_ENABLED`.
2. **Candado global:** intenta `kv.setNx('sb6:tick-lock', TICK_GAP_S)` (40 s por defecto). Si otro tick corrió hace menos de 40 s o está corriendo, sale de inmediato.
3. **Cooldown global:** si existe `sb6:cooldown` (TTL 65 s), sale de inmediato.
4. **Presupuesto móvil:** lee `sb6:state`, filtra `callLog` a los últimos `120_000 ms` (2 min) y `rooms` a `< ROOM_MAX_AGE_MS` (`6 min`). Calcula `n = min(CHUNK=12, TICK_BUDGET=36 - callLog.length)`.
5. **Lotes con deadline:** ejecuta consultas de 2 en 2 (`CONCURRENCY = 2`, pausa `450 ms` entre lotes) cortando si supera `TICK_DEADLINE_MS = 22_000` o si aparece un `429` (en cuyo caso activa `sb6:cooldown` por 65 s).
6. **Actualización de estado:**
   - `room`: elimina salas previas que incluyeran a cualquiera de esos logins (`removeRoomsWith`), agrega la nueva sala y marca `checkedAt` y `lastActive` para todos los miembros resueltos. Además agrega sus logins a `coveredThisTick` para no consultarlos en el mismo tick.
   - `idle` (`not_in_game`): elimina cualquier sala donde estuviera ese login (`applyIdle`) y actualiza `checkedAt` de todos los liberados.
   - `fail` (timeout 12 s o error HTTP): no lo cuenta como verificado (`checkedAt` se fija en `t - VERIFY_WINDOW_MS + MIN_RECHECK_MS`, posponiéndolo 60 s).
7. **Persistencia:** en `finally`, actualiza `updatedAt` y guarda todo `LiveState` en `sb6:state`.

### 5.3 Selección de objetivos (`pickTargets`)
1. **Prioridad 1 — Reconfirmar salas vivas:** ordena las salas con `now - r.t >= REVERIFY_MS` (90 s) de más vieja a más nueva y elige **1 solo miembro** por sala (el de `checkedAt` más antiguo).
2. **Prioridad 2 — Descubrimiento:** para los streamers fuera de salas vivas con `age >= MIN_RECHECK_MS` (60 s), ordena descendentemente por `score = age * (hot ? 3 : 1)`, donde `hot` significa `now - lastActive < 3 h`.
   - Quienes nunca fueron consultados (`checkedAt = 0`) tienen `age = now`, saliendo siempre primero hasta completar los 214.

---

## 6. Consulta manual de lobby (`/api/lobby/route.ts`)

Flujo de `GET /api/lobby?player=<login>[&fresh=1]`:

1. **Rate limit por IP (en memoria por instancia):** `30 req / 60 s` por IP.
2. **Capas de caché (si `fresh !== '1'`):**
   - **Memoria local:** `getLobbyFromRoom(streamer.login)` (TTL 60 s).
   - **Redis compartido (`findSharedRoom`):** busca primero `sb6:room:<login>` (TTL 90 s) y luego en `sb6:state.rooms` (si `< 150 s`).
   - **Caché de respuesta (`lobbyCache` en memoria):** TTL `15 s` (cubre también `not_in_game`).
3. **Deduplicación (`inFlightRequests`):** si dos usuarios piden el mismo `riotId` simultáneamente en la misma instancia, comparten la misma promesa.
4. **Guardas globales (antes de llamar al bot):**
   - `isCoolingDown()` → si `sb6:cooldown` existe, devuelve `429` (`Retry-After: 60`).
   - `allowLobbyUpstream()` → ventana fija de 30 s en Redis (`sb6:lobby-rl:<win>`, TTL 60 s) con tope `LOBBY_GLOBAL_MAX = 5`. Si se excede, devuelve `429` (`Retry-After: 30`).
5. **Llamada upstream y publicación:**
   - Timeout `60 s` con 1 reintento (`800 ms` backoff) en 502/503/504 o timeout.
   - Si detecta `Error 429` o `⚠️`, llama `markCooldown()`.
   - Si `in_game`, construye la sala, la guarda en memoria (`putRoom`) y la publica en Redis bajo `sb6:room:<login>` para cada miembro (`shareRoom`, TTL 90 s).

---

## 7. Gestión de Redis (`src/lib/kv.ts`)

- Soporta `KV_REST_API_URL`/`KV_REST_API_TOKEN` o `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN`.
- Si faltan credenciales, cae a `memoryKV()` (solo útil en desarrollo local).
- **Claves usadas en Redis:**
  - `sb6:state` (sin TTL): objeto JSON único con `rooms`, `checkedAt`, `lastActive`, `callLog`, `updatedAt`, `lastTickAt`, `lastRateLimitAt`.
  - `sb6:tick-lock` (TTL `TICK_GAP_S` = 40 s): `SET NX EX` para exclusión mutua entre ticks.
  - `sb6:cooldown` (TTL 65 s): bandera global de enfriamiento tras `429`.
  - `sb6:room:<login>` (TTL 90 s): sala ad-hoc publicada por búsquedas manuales.
  - `sb6:lobby-rl:<win>` (TTL 60 s): contador `INCR` + `EXPIRE` por ventana de 30 s.

---

## 8. Preguntas de auditoría para enviar a Claude

Copia o adjunta este documento junto con los archivos relevantes (`src/lib/kv.ts`, `src/lib/scanner.ts`, `src/lib/room.ts`, `src/lib/resolve.ts`, `src/app/api/live/route.ts`, `src/app/api/lobby/route.ts`, `src/components/LobbyFinder.tsx`) y pídele a Claude que responda lo siguiente:

### A. Concurrencia, Race Conditions y Redis
1. `sb6:state` se lee al inicio de `runTick()`, el tick tarda hasta ~22 s en consultar al bot y luego sobrescribe todo `sb6:state` en `finally`. ¿Qué pasa si el candado `sb6:tick-lock` (TTL 40 s) expira mientras un tick lento aún está corriendo (o si Vercel mata la función a mitad del `finally`), y qué pasaría si dos ticks se solapan?
2. En `kv.incrWindow`, `incr` y `expire` son dos comandos separados (no atómicos en Lua/pipeline). Si la función falla justo después de `incr` cuando `n === 1`, ¿podría quedar una clave `sb6:lobby-rl:<win>` sin TTL para siempre?
3. `shareRoom()` escribe claves `sb6:room:<login>` independientes con TTL 90 s, pero **no** actualiza `sb6:state`, y `applyIdle()` en `scanner.ts` limpia `sb6:state` pero **no** borra `sb6:room:<login>`. ¿Cómo afecta esta desincronización entre ambos caches cuando una partida termina?
4. Cuando `fresh=1` se usa en `/api/lobby` y devuelve `not_in_game`, solo llama `forgetLogin` en memoria local, pero `sb6:room:<login>` en Redis sigue vivo hasta 90 s y `sb6:state` hasta 6 min. ¿Debería propagarse esa invalidación a Redis?

### B. Descubrimiento, Velocidad y Frescura de Salas
5. Con `TICK_BUDGET = 36 / 2 min`, `CHUNK = 12`, `REVERIFY_MS = 90 s` y ~10–15 salas vivas simultáneas en hora pico, ¿qué porcentaje del presupuesto se consume solo en reconfirmar salas vivas vs. descubrir nuevos jugadores? ¿Conviene aumentar `REVERIFY_MS` (ej. a 120–150 s) o escalar el intervalo según cuántas salas vivas haya?
6. Cuando una sala viva se reconfirma y `queryUpstream` devuelve `'fail'` (timeout de 12 s), `room.t` no se actualiza y tras 6 min (`ROOM_MAX_AGE_MS`) la sala desaparece aunque sigan jugando. ¿Cómo mejorar la tolerancia a fallos transitorios en reconfirmaciones sin mostrar partidas fantasma?
7. En `pickTargets`, los jugadores `hot` (`lastActive < 3 h`) multiplican su `age` por `3`. Si hay 40 jugadores `hot` fuera de partida, ¿podrían monopolizar el escáner después de la primera vuelta y retrasar demasiado el descubrimiento de jugadores que recién empiezan a jugar?
8. ¿Tiene sentido que `/api/lobby` cuando encuentra un `in_game` nuevo (o un `not_in_game`) alimente de alguna forma segura (sin race conditions) a `sb6:state` para que el feed global descubra partidas al instante gracias a las búsquedas de los usuarios?

### C. Caché CDN, Polling y Experiencia de Usuario
9. `/api/live` usa `Cache-Control: public, s-maxage=15, stale-while-revalidate=30`, pero también es el endpoint que dispara `after(() => runTick())`. Si el tráfico es bajo (o si `stale-while-revalidate=30` sirve respuestas viejas en varias regiones edge de Vercel), ¿puede retrasarse el disparo de `runTick()` más allá de los 40 s?
10. En `LobbyFinder.tsx`, el botón **"Actualizar"** hace `fetch('/api/live')` sin distinguir de un poll automático, por lo que el CDN puede devolver la misma respuesta cacheada de hace hasta 45 s. ¿Conviene mantenerlo así para proteger Redis o añadir alguna mejora de UX (ej. indicar cuándo fue el último tick real)?
11. ¿Qué pasa en el frontend cuando el usuario busca un streamer en `StreamerSearch`, entra a `/p/[login]` o selecciona una card, y luego vuelve atrás? ¿Hay peticiones redundantes o estados obsoletos entre la URL (`/?player=...`) y el polling?

### D. Presupuesto de Redis, Bot y Resiliencia
12. Si el plan gratis de Upstash fuera de **10,000 comandos/día** en lugar de 500k/mes: hoy cada tick hace 4 comandos (`setNx`, `get`, `get`, `set`) + `set` de cooldown si hay 429, y `readLive` hace 1 `get` cada ~15 s por región edge. ¿Cómo reducir comandos de Redis (por ejemplo, combinando `cooldown` dentro de `sb6:state` o usando pipelines) sin perder el candado global?
13. En `resolve.ts`, `learnHandle` guarda en `learnedHandles`, pero `resolveHandleLocally` no parece leer `learnedHandles` (solo `HANDLE_ALIASES` y `localHandleIndex`). ¿Es código muerto o falta conectarlo? Además, ¿deberían persistirse en Redis los handles resueltos vía HTTP (`handleCache`) para no depender de la memoria efímera de cada instancia?
14. En `/api/lobby/route.ts`, `lobbyCache` y `rateLimitMap` son `Map` en memoria sin límite de tamaño ni poda periódica en `rateLimitMap`. En picos de tráfico o ataques, ¿podría crecer indefinidamente en instancias longevas?
