# Documentación del Endpoint Externo (`/check`)

Fecha de descubrimiento: 2026-12-01  
URL base: `https://bot-soloboom.onrender.com/check?player=<RIOTID>`

## 1. Formato de respuesta real

El endpoint **no devuelve JSON**. Devuelve **texto plano UTF-8** con `Content-Type: text/html; charset=utf-8` (diseñado para bots de chat de Twitch como Nightbot / StreamElements).

Todas las respuestas observadas (incluidos errores de jugador inexistente o parámetro faltante) devuelven **HTTP `200 OK`**.

### Patrones observados

1. **Jugador NO está en partida**
   ```text
   ⚪ @SazzLG (Rey Muxe#SB6 | Platino III 27 LP) NO está en partida ahora.
   ```
   Estructura:
   `⚪ @<handle> (<RiotID> | <Rango>) NO está en partida ahora.`

2. **Jugador EN partida, sin otros participantes de SoloBoom en la sala**
   ```text
   🟢 @Emarlin_lol (EMARLINLOL#SB6 | Oro I 17 LP) jugando LeBlanc. Sin otros participantes del Soloboom en la sala.
   ```
   Estructura:
   `🟢 @<handle> (<RiotID> | <Rango>) jugando <Campeón>. Sin otros participantes del Soloboom en la sala.`

3. **Jugador EN partida, con aliados de SoloBoom**
   ```text
   🟢 @ubnu (Bunu#SB6 | Oro I 65 LP) jugando Riven. | Aliados: @nannini [Yunara - Oro II 77 LP]
   ```
   Estructura:
   `🟢 @<handle> (<RiotID> | <Rango>) jugando <Campeón>. | Aliados: @<handle> [<Campeón> - <Rango>]`

4. **Jugador EN partida, con enemigos de SoloBoom**
   ```text
   🟢 @.falleniv (Fallen iv4#SB6 | Oro II 57 LP) jugando Akshan. | En contra: @Migajita1 [Fizz - Oro III 77 LP]
   ```
   Estructura:
   `🟢 @<handle> (<RiotID> | <Rango>) jugando <Campeón>. | En contra: @<handle> [<Campeón> - <Rango>]`

5. **Jugador no registrado en la lista de participantes `#SB6`**
   ```text
   ❌ 'noexisteestejugador999#sb6' no figura en la lista de participantes #SB6.
   ```

6. **Parámetro `player` faltante o vacío**
   ```text
   Uso: escribe el <@Streamer o RiotID> después del comando.
   ```

> **Nota sobre consultas por `@handle`:** También se comprobó que el endpoint acepta `?player=@Migajita1` o `?player=sazzlg` (sin `#SB6`), devolviendo la misma respuesta que con el Riot ID completo. Sin embargo, para evitar ambigüedades siempre enviaremos el `riotId` completo con `encodeURIComponent`.

---

## 2. Aliados y enemigos

- **Aliados** se introducen con `| Aliados: ...`
- **Enemigos** se introducen con `| En contra: ...`
- Cada participante listado tiene el formato: `@<handle> [<Campeón> - <Rango>]`
- **Importante:** El endpoint devuelve `@<handle>` (que en algunos casos difiere del login de Twitch en `STREAMERS`, por ejemplo `@ubnu` para `rbunu`, `@nannini` para `davidnannini`, `@.falleniv` para `fallen_iv4`, `@Kvothe_RT` para `kvothert`). Además, no incluye el `riotId` en la lista de `Aliados`/`En contra`. En Fase 1 se implementará un resolvedor de `@handle` → `STREAMERS` (normalización + aliases/coincidencias).

---

## 3. Headers HTTP, CORS, tiempos y rate limit

### Headers observados
```http
HTTP/1.1 200 OK
Content-Type: text/html; charset=utf-8
Server: cloudflare
x-render-origin-server: gunicorn
cf-cache-status: DYNAMIC
vary: Accept-Encoding
allow: OPTIONS, HEAD, GET
```

- **CORS:** **No incluye `Access-Control-Allow-Origin`** ni en `GET` ni en `OPTIONS` preflight. Por lo tanto, **no puede llamarse directamente desde el navegador**; es obligatorio el Route Handler proxy (`/api/lobby`).
- **Tiempos de respuesta (instancia caliente):** Entre `0.45 s` y `1.10 s` en las pruebas realizadas.
- **Cold start (Render):** El servidor corre en Render (`x-render-origin-server: gunicorn`). Durante nuestras pruebas la instancia ya estaba despierta, por lo que no se observó cold start; se asume que tras inactividad puede tardar **30–60 s** en responder (se configurará timeout de 60 s y mensaje de UI tras >5 s).
- **Rate limit:** No se observaron headers `X-RateLimit-*` ni bloqueos `429` durante ~18 peticiones seguidas. Aun así, el proxy aplicará caché corta (15 s) y solo consultará bajo demanda para no abusar del bot ni de la API de Riot subyacente.

---

## 4. Suposiciones documentadas (no confirmadas en vivo)

Durante la ventana de prueba solo había partidas con 1 aliado o 1 enemigo de SoloBoom a la vez. Se documentan las siguientes suposiciones razonables para el parser:

1. **Múltiples aliados o múltiples enemigos:** Se asume que si hay más de un participante en `Aliados:` o `En contra:`, vienen separados por coma `, ` (ej. `@a [Champ - Rank], @b [Champ - Rank]`).
2. **Aliados y enemigos simultáneos:** Se asume que ambos bloques pueden aparecer juntos separados por ` | ` (ej. `| Aliados: ... | En contra: ...` en cualquier orden).
3. **Cold start / errores de red de Render:** Si Render está despertando o falla temporalmente, podría devolver HTTP `502`/`503`/`504` o HTML de error de Cloudflare/Render en lugar del texto del bot. El normalizador tratará cualquier estado HTTP distinto de `200` o texto no reconocido como `status: 'error'`.
4. **Jugadores sin stream:** Si el endpoint reporta un `@handle` que no logra emparejarse con ninguna entrada de `STREAMERS`, se mostrará sin enlace a Twitch (estilo atenuado), manteniendo su campeón y rango si están disponibles.
