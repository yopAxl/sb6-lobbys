# Verificación de Logins de Twitch (`STREAMERS` vs Bot)

Durante las pruebas reales contra `https://bot-soloboom.onrender.com/check`, se detectó que el `@handle` devuelto por el bot no siempre coincide con la key de `STREAMERS`.

Por defecto, `getTwitchLogin(streamer)` usa `TWITCH_OVERRIDES[streamer.login] ?? streamer.login` ([twitch-overrides.ts](file:///c:/Users/AxelE/OneDrive/Escritorio/sb6-lobbys/src/data/twitch-overrides.ts)).

## Diferencias detectadas hasta ahora

| Key en `STREAMERS` | Nombre en `STREAMERS` | Riot ID | `@handle` del bot | Estado |
| :--- | :--- | :--- | :--- | :--- |
| `rbunu` | `bunu` | `Bunu#SB6` | `@ubnu` | **Verificar manualmente** en Twitch (`twitch.tv/rbunu` vs `twitch.tv/ubnu`) |
| `davidnannini` | `David Nannini` | `VENECAN AD KING#SB6` | `@nannini` | **Verificar manualmente** en Twitch (`twitch.tv/davidnannini` vs `twitch.tv/nannini`) |
| `fallen_iv4` | `Fallen_IV4` | `Fallen iv4#SB6` | `@.falleniv` | **Verificar manualmente** (`.falleniv` tiene punto inicial, inválido como login de Twitch; probablemente es su handle de X/TikTok/Discord) |
| `kvothert` | `Kvothe RT` | `Kvothe#SB6` | `@Kvothe_RT` | **Verificar manualmente** (`twitch.tv/kvothert` vs `twitch.tv/kvothe_rt`) |
| `emarlinlol` | `Emarlin_lol` | `EMARLINLOL#SB6` | `@Emarlin_lol` | **Verificar manualmente** (`twitch.tv/emarlinlol` vs `twitch.tv/emarlin_lol`) |

## Handles que coincidieron (solo diferencia de mayúsculas)

- `sazzlg` → `@SazzLG`
- `empanadiita` → `@empanadiita`
- `eskuiro` → `@Eskuiro`
- `anzarethlol` → `@anzarethlol`
- `instinctwnl` → `@instinctwnl`
- `grelllol` → `@grelllol`
- `kendalvz` → `@Kendalvz`
- `elblulol` → `@ElBluLol`
- `migajita1` → `@Migajita1`
- `lyonfaker` → `@Lyonfaker`

> Si verificas algún canal real distinto a la key de `STREAMERS`, agrégalo en `TWITCH_OVERRIDES` dentro de `src/data/twitch-overrides.ts`.
