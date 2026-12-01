# DESIGN.md — SoloBoom 2026 · Lobby Finder

## 1. Contexto de diseño
- **Audiencia:** Fans hispanohablantes de League of Legends (Latinoamérica y España), uso en vivo mientras ven streams de Twitch; alto tráfico en móvil (`360px–430px`) y desktop (`1280px+`).
- **Tono:** Consola táctica / broadcast esports competitivo. Denso en información útil (campeón, rango, aliado/enemigo, acceso directo a Twitch y modo "Ver partida"), sin relleno decorativo ni estética genérica de plantilla SaaS.

## 2. Tipografía
- **Display (`--font-display`):** `Chakra Petch` (600, 700) — títulos, encabezados de sección, `VS` / `+`, nombres destacados.
- **UI / Body (`--font-sans`):** `Plus Jakarta Sans` (400, 500, 600, 700) — controles, descripciones, mensajes de estado.
- **Mono (`--font-mono`):** `JetBrains Mono` (400, 500, 600) — Riot IDs (`#SB6`), rangos/LP, atajo `/` y contadores de actualización.

## 3. Tokens de color (Dark-first, Contraste AA)
- `--bg-base`: `#090b10`
- `--bg-surface`: `#111520`
- `--bg-elevated`: `#181e2e`
- `--border-subtle`: `#252d42`
- `--border-strong`: `#364261`
- `--text-primary`: `#f3f5fa`
- `--text-secondary`: `#a4b0c8`
- `--text-muted`: `#7886a4`
- `--accent-gold`: `#e8b954` (identidad SoloBoom 2026)
- `--ally-fg`: `#2dd4bf`, `--ally-bg`: `rgba(45, 212, 191, 0.10)`, `--ally-border`: `rgba(45, 212, 191, 0.35)`
- `--enemy-fg`: `#fb7185`, `--enemy-bg`: `rgba(251, 113, 133, 0.10)`, `--enemy-border`: `rgba(251, 113, 133, 0.35)`
- `--twitch`: `#9146ff`

## 4. Reglas de accesibilidad e interacción
- Nunca depender solo del color para distinguir Aliado vs Enemigo: usar icono + texto explícito (`ALIADO` / `ENEMIGO` y `+` / `VS`).
- Todas las cards, tabs y modales navegables por teclado; foco visible (`outline: 2px solid var(--accent-gold)`).
- `aria-live="polite"` para estados de carga, cold start (>5 s), error y resultados.
- `prefers-reduced-motion: reduce` desactiva animaciones y transiciones no esenciales.
