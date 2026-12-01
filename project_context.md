# Project Context — SoloBoom 2026 · Lobby Finder

## 1. Propósito del proyecto
Aplicación web en **Next.js (App Router) + TypeScript + Tailwind CSS v4** para el torneo de League of Legends **SoloBoom 2026 (`#SB6`, región `LA1`)**.

Permite a los espectadores buscar a cualquier streamer participante por Riot ID, nombre o login de Twitch y ver en tiempo real:
1. Si está en partida o no.
2. Con qué otros participantes del torneo comparte sala (diferenciando **Aliados** y **Enemigos**).
3. Cards de matchup (`Buscado vs Enemigo` / `Buscado + Aliado`) con campeón, rango, enlace a Twitch y un modo **Ver partida** con ambos streams de Twitch lado a lado y control de audio.

---

## 2. Flujo de datos de extremo a extremo

1. **Selección de jugador en el frontend** (`src/components/LobbyFinder.tsx`):
   - El usuario busca en `StreamerSearch` (`cmdk`, atajo `/`, tolerante a acentos y mayúsculas) o entra por URL compartible (`/?player=<login>` o `/p/<login>`).
   - El frontend **nunca** llama directamente al bot externo (no tiene headers CORS). Llama a `GET /api/lobby?player=<login>`.

2. **Proxy y normalización en el backend** (`src/app/api/lobby/route.ts`):
   - Valida que `<login>` exista en `STREAMERS` (`400` si falta, `404` si no existe — evita open proxy/SSRF).
   - Aplica rate limit simple por IP (`30 req/min`, responde `429` con `Retry-After`).
   - Revisa caché en memoria (`15 s` por `riotId`) y deduplica peticiones concurrentes en vuelo (`inFlightRequests`).
   - Consulta `https://bot-soloboom.onrender.com/check?player=${encodeURIComponent(riotId)}` (codificando `#` como `%23`), con timeout de `60 s` (cold start de Render) y `1` reintento ante timeout o `502`/`503`/`504`.
   - Parsea la respuesta en texto plano UTF-8 con `parseEndpointText` (`src/lib/types.ts`).

3. **Resolución de participantes del lobby** (`src/lib/resolve.ts`):
   - El bot devuelve a los compañeros solo como `@handle [Campeón - Rango]` (sin Riot ID).
   - `resolveLobbyParticipants` resuelve cada `@handle` hacia `STREAMERS` en cascada:
     1. **Match local:** normaliza el handle (minúsculas, sin `@`/`.` iniciales, sin acentos, sin `_`/espacios) y compara contra `login`, `nombre` y la parte del `riotId` antes de `#`.
     2. **Aliases manuales:** consulta `HANDLE_ALIASES` en `src/data/aliases.ts` (ej. `ubnu → rbunu`, `nannini → davidnannini`, `falleniv → fallen_iv4`, `kvothe_rt → kvothert`).
     3. **Fallback al endpoint:** si falla, consulta `?player=@<handle>` (máx. 3 por request, concurrencia 2) y busca el `riotId` devuelto en `STREAMERS`. Cachea resultados (24 h positivos, 5 min negativos).
     4. **Sin stream:** si no se resuelve, se muestra como `"Jugador sin stream"` (atenuado, sin link ni botón de Ver partida).

4. **Renderizado y modo "Ver partida"** (`MatchupCard.tsx` y `WatchModal.tsx`):
   - Agrupa resultados en **Enemigos** (`VS`) y **Aliados** (`+`).
   - Usa `getTwitchLogin(streamer)` (`src/data/twitch-overrides.ts`) para links y embeds.
   - Al abrir **Ver partida**, `WatchModal` monta de forma diferida dos iframes `https://player.twitch.tv/?channel=<login>&parent=<hostname>&muted=<bool>` usando `window.location.hostname` dinámicamente, ambos iniciando en mute con selector de audio (`Izquierda / Derecha / Mute`), tabs en móvil, pantalla completa y cierre con `Esc`.

---

## 3. Estructura de archivos clave

| Ruta | Responsabilidad |
| :--- | :--- |
| `src/lib/types.ts` | Tipos centrales (`Streamer`, `NormalizedLobbyResponse`, etc.) y `parseEndpointText()`. |
| `src/lib/resolve.ts` | Cascada de resolución `@handle` → `Streamer`. |
| `src/data/streamers.ts` | Diccionario `STREAMERS` (~214 participantes), `normalizeText`, `getSafeDisplayName` (fallback para nombres invisibles como `tadeoswar`), índices por `login` y `riotId`. |
| `src/data/aliases.ts` | Mapeos manuales `handle normalizado → key de STREAMERS`. |
| `src/data/twitch-overrides.ts` | Overrides opcionales `key → login real de Twitch` y helper `getTwitchLogin()`. |
| `src/app/api/lobby/route.ts` | Route Handler proxy `/api/lobby` con caché, deduplicación, retry y rate limit. |
| `src/components/LobbyFinder.tsx` | Orquestador cliente: estados (vacío, cargando + aviso >5 s, fuera de partida, error, en partida), historial en `localStorage` y contador `Actualizado hace Xs`. |
| `src/components/StreamerSearch.tsx` | Buscador accesible con `cmdk` y atajo `/`. |
| `src/components/MatchupCard.tsx` | Card `Buscado vs Enemigo` / `Buscado + Aliado`. |
| `src/components/WatchModal.tsx` | Modal split de Twitch embeds con control de audio y fullscreen. |
| `src/app/page.tsx` y `src/app/p/[login]/page.tsx` | Rutas `/?player=<login>` y `/p/<login>` con metadata dinámica. |
| `src/app/not-found.tsx` y `src/app/icon.svg` | Página 404 personalizada e icono SVG de la app. |
| `src/app/globals.css` y `postcss.config.mjs` | Tokens CSS del tema oscuro y configuración de Tailwind CSS v4. |
| `docs/endpoint.md` y `docs/twitch-check.md` | Documentación del endpoint real y tabla de verificación de logins de Twitch. |
| `DESIGN.md` | Sistema de diseño (tipografía, paleta AA, accesibilidad). |

---

## 4. Comandos útiles

- `npm run dev` — servidor de desarrollo en `http://localhost:3000`
- `npm test` — pruebas unitarias con Vitest (`src/lib/__tests__/types.test.ts` y `resolve.test.ts`)
- `npx tsc --noEmit` — verificación de tipos TypeScript
- `npm run build` — compilación de producción para Vercel
