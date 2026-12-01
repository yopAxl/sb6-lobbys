# SoloBoom 2026 · Lobby Finder

Buscador en vivo de lobbies y matchups para el torneo **SoloBoom 2026 (`#SB6`)** de League of Legends.

Permite buscar cualquier streamer participante por Riot ID, nombre o canal de Twitch, ver con quién comparte sala en tiempo real (aliados y enemigos), abrir sus canales de Twitch y ver ambas perspectivas lado a lado con control de audio.

## Stack

- **Next.js 15** (App Router) + **TypeScript**
- **Tailwind CSS v4**
- **cmdk** + **lucide-react**
- **Vitest** para pruebas unitarias

## Desarrollo local

```bash
npm install
npm run dev
```

Abre `http://localhost:3000`.

### Scripts disponibles

- `npm run dev` — servidor de desarrollo
- `npm run build` — compilación de producción
- `npm run start` — servidor de producción
- `npm test` — ejecuta la suite de Vitest (`src/lib/__tests__/`)
- `npm run lint` — linter de Next.js

## Arquitectura y endpoints

- `GET /api/lobby?player=<login>` — proxy hacia `https://bot-soloboom.onrender.com/check` que:
  - Valida que `<login>` exista en `STREAMERS` (evita open proxy / SSRF).
  - Codifica correctamente el Riot ID (`encodeURIComponent`, `#` → `%23`).
  - Aplica timeout de 60 s (cold start de Render), 1 reintento ante timeout/502/503/504, caché en memoria de 15 s, deduplicación de peticiones en vuelo y rate limit simple por IP (30 req/min).
  - Resuelve los `@handle` del lobby a entradas de `STREAMERS` mediante match local, `src/data/aliases.ts` y fallback acotado al endpoint.
- `/?player=<login>` y `/p/<login>` — rutas compartibles para abrir directamente un jugador.

## Deploy en Vercel

1. Sube el repositorio a GitHub/GitLab/Bitbucket.
2. Importa el proyecto en [Vercel](https://vercel.com) (framework preset: **Next.js**).
3. No requiere variables de entorno ni base de datos.
4. Haz deploy; el parámetro `parent` de los embeds de Twitch se calcula automáticamente en el cliente usando `window.location.hostname`.
