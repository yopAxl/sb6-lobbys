# Arquitectura de Búsqueda y Trackeo de Streamers (`SoloBoom 2026`)

Este documento describe exactamente cómo funciona el descubrimiento, consulta, resolución de participantes y trackeo por lotes en el proyecto, con el fin de analizar cuellos de botella y pedir optimizaciones.

---

## 1. Restricciones del upstream externo

- **Endpoint único:** `GET https://bot-soloboom.onrender.com/check?player=<RIOTID>` (con `encodeURIComponent`, `#` → `%23`).
- **Formato de respuesta:** Texto plano UTF-8 (`Content-Type: text/html; charset=utf-8`), siempre HTTP `200 OK` (incluidos errores y rate limits).
  - En partida con compañeros: `🟢 @handle (RiotID | Rank) jugando Champ. | Aliados: @h1 [Champ - Rank] | En contra: @h2 [Champ - Rank]`
  - En partida solo: `🟢 @handle (RiotID | Rank) jugando Champ. Sin otros participantes del Soloboom en la sala.`
  - Fuera de partida: `⚪ @handle (RiotID | Rank) NO está en partida ahora.`
  - Rate limit upstream: `⚠️ No se pudo verificar a @handle (Error 429).`
- **Limitaciones críticas:**
  1. Solo consulta **1 jugador por petición HTTP** (no existe endpoint batch/live).
  2. El bot comparte una API Key de Riot cuya ventana de rate limit ronda **~60–70 peticiones en ~2 minutos** antes de devolver `Error 429`.
  3. Sin headers CORS (`Access-Control-Allow-Origin` ausente) → obligatorio pasar por proxy Next.js.
  4. Corre en Render (posible cold start de 30–60 s).

---

## 2. Flujo A — Búsqueda individual (`GET /api/lobby?player=<login>`)

Archivo: `src/app/api/lobby/route.ts`

1. **Validación y anti-SSRF:** Verifica que `player` exista en el diccionario `STREAMERS` (`src/data/streamers.ts`, ~214 participantes).
2. **Rate limit propio:** 30 req/min por IP en memoria (por instancia serverless).
3. **Caché y deduplicación en vuelo:**
   - Caché en memoria de **15 s** por `riotId`.
   - Mapa `inFlightRequests`: si 2 clientes piden al mismo jugador simultáneamente, comparten la misma promesa upstream.
4. **Resiliencia:** Timeout de 60 s y 1 reintento ante timeout o `502`/`503`/`504`.
5. **Resolución de participantes del lobby (`src/lib/resolve.ts`):**
   El bot solo devuelve `@handle` de los compañeros (sin `riotId`), y algunos handles difieren de la key de `STREAMERS`. Cascada en 4 pasos:
   1. **Match local (`resolveHandleLocally`):** Normaliza handle (minúsculas, sin `@`/`.` iniciales, sin acentos, sin `_`/espacios) y compara contra `login`, `nombre` y `riotId` (gameName).
   2. **Aliases manuales (`src/data/aliases.ts`):** Diccionario explícito (ej. `ubnu → rbunu`, `nannini → davidnannini`).
   3. **Fallback al endpoint:** Consulta `?player=@<handle>` para obtener su `riotId` real (máx. 3 por request, concurrencia 2; caché en memoria 24 h positivo / 5 min negativo).
   4. **Sin stream:** Si nada coincide, se muestra atenuado sin link.

---

## 3. Flujo B — Feed progresivo y trackeo por lotes (`GET /api/feed`)

Archivos: `src/app/api/feed/route.ts` y `src/components/LobbyFinder.tsx`

### Cómo escanea el servidor (`/api/feed`)
- Recibe `offset` (default `0`), `limit` (default `12`, máx. `16`), `refresh=1` y `skip=login1,login2,...`.
- Toma el slice `ALL_STREAMERS.slice(offset, offset + limit)` y lo procesa en sub-lotes de **concurrencia `2`** con pausa de **`450 ms`** entre sub-lotes.
- **Deduplicación / Skip de compañeros ya trackeados:**
  - Mantiene un `Set<string>` (`tracked`) inicializado con `skip`.
  - Antes de consultar cada sub-lote, filtra cualquier streamer cuyo `login` ya esté en `tracked`.
  - Cuando un streamer está `in_game`, resuelve localmente a sus compañeros (`matesLogins`) y los añade inmediatamente a `tracked` (tanto en el mismo lote como devolviendo `matesLogins` al cliente para que los envíe en `?skip=` en los siguientes bloques).
- **Corte ante `429`:** Si cualquier respuesta devuelve HTTP `429` o texto con `Error 429` / `⚠️`, detiene el lote inmediatamente (`rateLimited: true`) y devuelve lo encontrado hasta ese punto sin guardar ese lote incompleto en caché.
- **Caché:** `60 s` por `(offset, limit)` cuando `skip` está vacío y no hubo `rateLimited`.

### Cómo orquesta el cliente (`LobbyFinder.tsx`)
1. Al abrir `/` (sin jugador seleccionado), lanza el primer bloque `offset=0&limit=12`.
2. Al terminar cada bloque, encadena automáticamente el siguiente (`offset = nextOffset`) con **pacing adaptativo**:
   - **5 s** entre bloques normales de 12.
   - **20 s** de enfriamiento cada **48 participantes**.
   - **65 s** de enfriamiento automático si el bloque anterior recibió `rateLimited: true` (para esperar a que reinicie la ventana de 2 min de Riot).
3. En cada llamada `append` envía `&skip=` con todos los `streamer.login` y `matesLogins` ya descubiertos.
4. Si el usuario selecciona o busca un streamer manualmente, dispara `AbortController.abort()` sobre `/api/feed` para liberar de inmediato la prioridad hacia `/api/lobby`.

---

## 4. Limitaciones actuales (puntos clave para optimizar)

1. **Caché efímera por instancia en Vercel:** Tanto `lobbyCache` como `batchCache` viven en memoria del proceso Node (`Map`). En Vercel serverless, distintas invocaciones/regiones no comparten estado, por lo que dos usuarios pueden repetir el escaneo completo contra el bot.
2. **El feed no sintetiza cards espejo para los compañeros omitidos:** Cuando se salta a `QWERMiguel` porque ya apareció dentro del lobby de `Casti`, `QWERMiguel` queda en `skip` (ahorra la petición), pero no se genera automáticamente una card propia para `QWERMiguel` con su perspectiva invertida ni se precarga su caché en `/api/lobby`.
3. **El `skip` solo vive en el cliente durante el escaneo:** Si otro usuario abre `/`, vuelve a empezar desde `offset=0` salvo que caiga en la misma instancia caliente dentro de los 60 s.
4. **Orden de escaneo fijo:** Siempre recorre `ALL_STREAMERS` en orden estático (`0..213`), en lugar de priorizar streamers que estuvieron activos recientemente o que suelen jugar en el horario actual.
5. **Sin persistencia de estado global (Redis / Upstash / Vercel KV):** Con un almacén compartido + lock distribuido o cron/worker único, se podría mantener un snapshot global actualizado cada ~90–120 s para **todos** los usuarios simultáneos con un costo fijo de peticiones al bot.

---

## 5. Prompt sugerido para pedir optimizaciones a otra IA

> "Lee `docs/tracking-architecture.md` y proponme mejoras concretas (con código o arquitectura) para:
> 1. Compartir el estado de trackeo entre usuarios en Vercel sin duplicar peticiones al bot (ej. Upstash Redis / KV).
> 2. Sintetizar automáticamente el estado de todos los compañeros de una sala a partir de una sola consulta (grafo de lobby con perspectiva invertida aliado/enemigo) para poblar tanto el feed como `/api/lobby`.
> 3. Priorizar el orden de escaneo para detectar partidas activas en los primeros segundos sin disparar Error 429."
