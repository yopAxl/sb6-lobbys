# Plan de implementación — Detección "En vivo" (Twitch/Kick) para acelerar el escáner

> **Para el agente de código:** lee este documento completo antes de escribir código. Donde diga **[VERIFICAR]**, abre el archivo real y confirma nombres/firmas antes de asumir. No cambies comportamiento fuera de lo descrito. Trabaja por fases y haz commit al terminar cada una.

---

## 0. Problema y diagnóstico

**Síntoma:** la app se siente lenta; solo cargan ~20 de los ~214 streamers, aunque hay entre 50 y 100 online.

**Causa raíz (según `ARQUITECTURA-Y-AUDITORIA.md`):** el cuello de botella no es Redis, es el presupuesto de la API de Riot compartida por el bot:

- `TICK_BUDGET = 36` llamadas / 2 min, `CHUNK = 12` por tick, un tick cada ~40 s.
- Descubrimiento a ciegas: el escáner consulta a los 214 streamers sin saber quién está transmitiendo.
- Primera vuelta: 214 / 12 ≈ **18 ticks ≈ 12 minutos**. Cualquier `429` agrega 65 s de cooldown. Por eso el feed va apareciendo de a poco.
- Gran parte del presupuesto se gasta en gente offline o que no está jugando LoL.

**Solución:** preguntarle a Twitch (y Kick) quién está en vivo y en qué categoría, **gratis y en 2–3 peticiones**, y gastar el presupuesto de Riot/bot solo en quienes tienen alta probabilidad de estar en partida.

**Objetivo medible:** que la primera pantalla muestre todos los streamers en vivo en menos de ~10 s, y que las partidas activas se descubran en 1–3 ticks (≈ 2 min) en vez de ~12 min.

---

## 1. Reglas generales

1. **Feature flag:** `PLATFORM_LIVE_ENABLED` (env, default `true`). Si es `false` o si Twitch/Kick fallan, el escáner debe comportarse **exactamente como hoy** (degradación segura).
2. **Cero comandos extra de Redis por tick** donde sea posible: guardar el estado de plataformas **dentro de `sb6:state`** (que ya se lee y escribe en cada tick), no en una clave nueva.
3. **No tocar** el límite de llamadas al bot (`TICK_BUDGET`, `CHUNK`, `CONCURRENCY`, cooldown). Esto cambia *a quién* se consulta, no *cuánto*.
4. Todo `fetch` externo con timeout (5 s) y `try/catch`. Un fallo de Twitch/Kick nunca debe romper un tick.
5. Tipado estricto (TypeScript), sin `any`.

---

## 2. Fase 1 — Módulo de estado en vivo por plataforma

### 2.1 Archivo nuevo: `src/lib/platformLive.ts`

```ts
export type PlatformLiveInfo = {
  platform: 'twitch' | 'kick';
  isLol: boolean;          // categoría == League of Legends
  game?: string;           // game_name / category name
  viewers?: number;
  startedAt?: string;      // ISO
  title?: string;
};

export type PlatformLiveMap = Record<string, PlatformLiveInfo>; // clave = login del catálogo (normalizado)

export type PlatformSnapshot = {
  fetchedAt: number;       // epoch ms
  live: PlatformLiveMap;   // SOLO los que están en vivo
};

export async function fetchPlatformLive(streamers: Streamer[]): Promise<PlatformSnapshot>;
```

### 2.2 Twitch (Helix)

- **[VERIFICAR]** `src/lib/avatars.ts` ya tiene `getTwitchToken()` (App Access Token con `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET`). **Expórtalo y reutilízalo**; no dupliques la lógica de token. Si el token ya se cachea ahí, respeta ese caché.
- Endpoint: `GET https://api.twitch.tv/helix/streams?user_login=a&user_login=b&...&first=100`
  - Máx **100 `user_login` por petición** → partir los streamers de Twitch en chunks de 100 (≈ 2–3 peticiones para ~214).
  - Headers: `Authorization: Bearer <token>`, `Client-Id: <TWITCH_CLIENT_ID>`.
  - La respuesta solo incluye a los que están **en vivo**: `user_login`, `game_id`, `game_name`, `title`, `viewer_count`, `started_at`, `type`.
- Detección de LoL: `game_id === '21779'` (League of Legends). Aceptar también `game_name` que normalizado sea `league of legends`. Dejar el id en una constante.
- Ejecutar los chunks en paralelo (`Promise.all`).
- Manejo de errores:
  - `401` → invalidar token, pedir uno nuevo y **reintentar una sola vez**.
  - `429` / `5xx` / timeout → devolver lo que se tenga; marcar el snapshot como parcial o devolver `null` para que el llamador conserve el snapshot anterior.
- Mapear siempre por `user_login` en minúsculas contra el `login` del catálogo.

### 2.3 Kick

- Credenciales: `KICK_CLIENT_ID` / `KICK_CLIENT_SECRET` (OAuth `client_credentials`, token en `https://id.kick.com/oauth/token`). Si faltan, omitir Kick sin error.
- **[VERIFICAR en la documentación oficial de Kick Public API antes de implementar]**: endpoint de canales (`GET https://api.kick.com/public/v1/channels?slug=...`, con límite de slugs por petición — se cree que 50), forma exacta del objeto `stream` (`is_live`, `viewer_count`, categoría) y cómo comparar la categoría con League of Legends (por nombre o por id).
- Mismo contrato de salida que Twitch (`PlatformLiveInfo` con `platform: 'kick'`).
- Caché del token de Kick en memoria con su `expires_in`.

### 2.4 Integración con el estado

- **[VERIFICAR]** el tipo `LiveState` en `scanner.ts` y agregar un campo opcional (compatible hacia atrás con el JSON ya guardado en Redis):

```ts
type LiveState = {
  // ...campos existentes
  platform?: PlatformSnapshot;
};
```

- En `runTick()`, **después** de leer `sb6:state` y **antes** de `pickTargets`:
  - Si `PLATFORM_LIVE_ENABLED` y (`!state.platform` o `now - state.platform.fetchedAt > PLATFORM_REFRESH_MS`) → llamar `fetchPlatformLive()` y asignar `state.platform`.
  - `PLATFORM_REFRESH_MS = 60_000` (constante configurable).
  - Si falla, **conservar el snapshot anterior** y no abortar el tick.
- Esto se persiste solo con el `set` que ya existe en el `finally`. **Cero comandos de Redis adicionales.**

### Criterios de aceptación Fase 1
- [ ] Un script/test manual imprime cuántos streamers de Twitch/Kick están en vivo y cuántos en LoL.
- [ ] Con credenciales inválidas o sin red, `runTick()` sigue funcionando como antes.
- [ ] No se agregó ninguna clave nueva de Redis.

---

## 3. Fase 2 — Escáner inteligente (`pickTargets`)

Reemplazar la Prioridad 2 (descubrimiento) por niveles basados en `state.platform`. **La Prioridad 1 (reconfirmar salas vivas) no cambia.**

Nuevo orden de selección, llenando hasta `n` objetivos del tick:

| Nivel | Quiénes | Re-chequeo mínimo | Score sugerido |
|---|---|---|---|
| P1 | Reconfirmar salas vivas (igual que hoy) | `REVERIFY_MS` | igual que hoy |
| P2 | **En vivo en LoL**, fuera de sala viva | 45 s | `age * (1 + log10(viewers+1))` |
| P3 | **En vivo en otra categoría** (o categoría desconocida) | 3 min | `age * 0.5` |
| P4 | **Offline** | 10 min (y `hot` < 1 h: 3 min) | `age * (hot ? 3 : 1)`; **tope de 2 por tick** |

Detalles:

- **Nunca dejar a nadie sin chequear:** reservar un mínimo (≈ 1–2 slots por tick) para P4. Un streamer puede estar jugando en una cuenta sin transmitir o haber cambiado la categoría a "Just Chatting" mientras juega.
- **Sin snapshot** (`state.platform` ausente o `PLATFORM_LIVE_ENABLED=false`) → usar la lógica actual sin cambios.
- Streamer sin plataforma o sin match en el snapshot → tratarlo como offline (P4).
- **Primera vuelta:** como `checkedAt = 0` sigue siendo "nunca consultado", ordenar dentro de cada nivel dando prioridad a los nunca consultados. Así los LoL en vivo salen primero y la primera pasada pasa de ~12 min a ~1–3 ticks.
- Mantener `coveredThisTick` para no repetir logins en un mismo tick.
- Extraer los umbrales a constantes con nombre al inicio de `scanner.ts` (`LOL_MIN_RECHECK_MS`, `LIVE_OTHER_MIN_RECHECK_MS`, `OFFLINE_MIN_RECHECK_MS`, `OFFLINE_MAX_PER_TICK`).

### Criterios de aceptación Fase 2
- [ ] Con 20 streamers en vivo en LoL, todos se consultan en ≤ 2 ticks (24 consultas).
- [ ] Un streamer offline no consume más de `OFFLINE_MAX_PER_TICK` slots por tick.
- [ ] Log (solo en dev / `DEBUG_SCANNER=1`) con la composición de cada tick: `{p1, p2, p3, p4}`.
- [ ] Si se desactiva el flag, el comportamiento es idéntico al anterior.

---

## 4. Fase 3 — API y UI: mostrar a todos desde el primer segundo

**Problema de UX:** hoy solo aparecen los streamers con sala descubierta. Debe mostrarse el catálogo completo con su estado, aunque el escáner todavía no haya llegado a ellos.

### 4.1 `/api/live`

- **[VERIFICAR]** forma actual de la respuesta. Agregar (sin romper a los clientes existentes):

```ts
{
  // ...campos existentes (rooms, updatedAt, etc.)
  platform?: {
    fetchedAt: number;
    live: PlatformLiveMap;
  };
  lastTickAt: number;       // para mostrar "actualizado hace Xs"
}
```

- El snapshot ya viene dentro de `sb6:state`, así que no hay lecturas extra.

### 4.2 Frontend (`LobbyFinder.tsx`, componentes de cards/lista)

- Estados por streamer, en este orden de visualización:
  1. 🎮 **En partida** (hay sala viva) — con campeón/rank como hoy.
  2. 🔴 **En vivo · LoL** (Twitch/Kick) — badge con viewers; aún sin sala confirmada.
  3. 🔴 **En vivo** (otra categoría).
  4. ⚪ **Offline**.
- Los de nivel 1–3 arriba; el resto, plegado o más abajo.
- Badge con el logo de la plataforma (Twitch/Kick) y el conteo de viewers.
- Indicador "Actualizado hace Xs" usando `lastTickAt` (resuelve la duda sobre el botón **Actualizar**).
- Mientras el escáner no haya verificado a un "En vivo · LoL", mostrar el estado "Verificando…" en lugar de ocultarlo.
- Reutilizar el helper de avatares existente; no hacer peticiones nuevas por streamer.

### Criterios de aceptación Fase 3
- [ ] Al abrir la home aparecen todos los streamers en vivo en la primera respuesta de `/api/live`, sin esperar al escáner del bot.
- [ ] Los "En vivo · LoL" pasan a "En partida" cuando el escáner confirma la sala.
- [ ] Sin `platform` en la respuesta (flag apagado), la UI se ve como antes.

---

## 5. Fase 4 — Reducir la latencia de Redis y del trigger

Estos cambios son independientes de las fases anteriores y de bajo riesgo.

1. **Región:** confirmar que la región de la base de Upstash está en la misma región/continente que las funciones de Vercel (ej. `iad1`). Una región distinta suma 100–200 ms **por comando**. Fijar `regions` / `preferredRegion` en las rutas si hace falta.
2. **Micro-caché en memoria en `/api/live`:** guardar el resultado de `readLive()` en una variable de módulo durante 3–5 s. Evita un `GET` a Redis por cada visitante concurrente en la misma instancia.
3. **Revisar el trigger `after(() => runTick())`:** con `s-maxage=15, stale-while-revalidate=30`, el CDN puede servir respuestas viejas y **retrasar el disparo del tick**. Opciones:
   - bajar a `s-maxage=5, stale-while-revalidate=10`, o
   - quitar el caché CDN en `/api/live` y apoyarse en el micro-caché de memoria del punto 2.
   Medir antes y después con `lastTickAt`.
4. **Pipeline:** si el cliente de Upstash lo permite (`@upstash/redis` → `pipeline()`), agrupar lecturas relacionadas (ej. `get state` + `exists cooldown`) en una sola ida y vuelta HTTP.
5. **`incrWindow` atómico:** reemplazar `incr` + `expire` por un script Lua (`EVAL`) o por pipeline/transacción, para evitar claves sin TTL si la función se corta entre ambos comandos.
6. **Medición:** agregar `console.time` / logs de duración para `readLive`, `runTick` completo y cada llamada upstream. Reportar los resultados antes/después.

### Criterios de aceptación Fase 4
- [ ] Reporte con latencia p50/p95 de `/api/live` antes y después.
- [ ] `/api/live` ya no hace un `GET` a Redis en cada request cuando hay carga concurrente.

---

## 6. Variables de entorno

| Variable | Obligatoria | Nota |
|---|---|---|
| `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET` | Sí (ya existen) | Reutilizar `getTwitchToken()` |
| `KICK_CLIENT_ID` / `KICK_CLIENT_SECRET` | Opcional | Si faltan, se omite Kick |
| `PLATFORM_LIVE_ENABLED` | Opcional (default `true`) | Freno de emergencia |
| `DEBUG_SCANNER` | Opcional | Logs de composición de ticks |

Documentar todas en `.env.example` y en el README.

---

## 7. Riesgos y casos borde

- **Streamer juega LoL sin transmitir / categoría distinta:** cubierto por los slots reservados de P3/P4. No eliminar el sondeo de offline.
- **Cambio de login entre catálogo y plataforma:** comparar siempre en minúsculas; si un streamer del catálogo no tiene `login` de Twitch/Kick válido, caer a P4.
- **Rate limits de Twitch** (~800 req/min con app token): con 3 peticiones por minuto no hay riesgo. No poner el fetch dentro de un loop por streamer.
- **Tamaño de `sb6:state`:** el snapshot guarda solo los que están en vivo (≤ 214 entradas pequeñas). Evitar guardar `title` largos si el JSON crece demasiado.
- **Tick solapado:** el snapshot se asigna en memoria dentro del tick y se persiste en el `set` final; no introduce nuevas condiciones de carrera respecto a las ya existentes.
- **Tokens expirados:** nunca cachear un token sin controlar su expiración.

---

## 8. Orden de entrega sugerido (un commit por fase)

1. Fase 1 — `platformLive.ts` + integración en `runTick` (sin cambiar aún el orden de escaneo).
2. Fase 2 — nuevo `pickTargets`.
3. Fase 3 — API + UI.
4. Fase 4 — optimizaciones de Redis/CDN y medición.

**Al terminar cada fase:** resumir qué archivos cambió, qué constantes agregó y cómo probarlo manualmente.

---

## 9. Fuera de alcance (por ahora)

- Chat integrado (queda planeado para una iteración posterior; esta mejora no lo bloquea).
- Cambiar el proveedor de datos del bot o la clave de Riot.
- Migrar de Upstash a otra base.
