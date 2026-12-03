# Instrucciones para el agente: soporte de Kick + vista dual más grande

Proyecto: Next.js (App Router) + TypeScript + Tailwind, alias `@/` → `src/`.

Este documento asume que ya se aplicó el documento anterior (`INSTRUCCIONES-AGENTE.md`, Partes A y B), en particular que existen:

- `src/data/kick-channels.ts` (hoy casi vacío)
- `src/lib/avatars.ts`, que ya usa `KICK_CHANNELS` para elegir de dónde sacar la foto
- `getTwitchLogin(streamer)` en `src/data/twitch-overrides.ts`

Si algo de eso no existe, créalo primero según ese documento.

## Objetivo

1. Construir la lista de streamers que transmiten en **Kick** a partir de los comentarios de `src/data/streamers.ts`.
2. Para esos streamers, en vez del embed de Twitch usar el **embed de Kick**, y que el botón diga **"Ir a Kick"** en vez de "Ir a Twitch" (con el enlace correcto).
3. Hacer que la **vista dual** sea más grande y horizontal, que no se vea tan pequeña.

## Reglas

- No inventes datos. Si un streamer está marcado como Kick pero no puedes determinar su slug con certeza, usa el valor por defecto indicado, márcalo en el informe final y no lo ocultes.
- No cambies la estructura de `streamers.ts` (solo léelo). No toques `.env*` ni secrets.
- No cambies el comportamiento de los streamers de Twitch.
- Mantén los textos de UI en español.
- Al terminar: `npx tsc --noEmit` y `npm run lint` sin errores nuevos.

---

## Paso 1. Lista de streamers de Kick

1. Abre `src/data/streamers.ts` y averigua **cómo** están marcados los de Kick con comentarios (por ejemplo `// kick`, `// Kick: slug`, un bloque de comentario encima de un grupo de entradas, etc.). No asumas el formato: léelo. Revisa también si hay comentarios que indiquen lo contrario (por ejemplo "también en Twitch"), y cómo se aplican los marcadores a las entradas siguientes (solo la línea, o todo un grupo hasta otro comentario).
2. Genera la lista de logins internos (las claves de `RAW_STREAMERS`) marcados como Kick.
3. Rellena `src/data/kick-channels.ts` con `login_interno: 'slug_en_kick'`. Para el slug:
   - Si el comentario trae un slug o URL de Kick, úsalo (en minúsculas, sin `@`, sin `kick.com/`).
   - Si no trae slug, usa el `login` interno como valor por defecto y añade al lado un comentario `// slug sin verificar`.
4. Deja el archivo así de claro:

```ts
/**
 * Streamers que transmiten en Kick: login interno (clave de STREAMERS) -> slug del canal en Kick.
 * Los que NO estén aquí se tratan como Twitch.
 */
export const KICK_CHANNELS: Record<string, string> = {
  // login_interno: 'slug',
};
```

5. Cruza el resultado: cada clave de `KICK_CHANNELS` debe existir en `RAW_STREAMERS`. Si alguna no existe, repórtalo y no la incluyas.

## Paso 2. Helper central de plataforma (nuevo)

Crea `src/lib/platform.ts` para que **todo** el código pregunte por la plataforma en un solo lugar. Ajusta el import de `getTwitchLogin` si la firma real difiere.

```ts
import { KICK_CHANNELS } from '@/data/kick-channels';
import { getTwitchLogin } from '@/data/twitch-overrides';
import type { Streamer } from '@/lib/types';

export type StreamPlatform = 'twitch' | 'kick';

export function getStreamPlatform(streamer: Pick<Streamer, 'login'>): StreamPlatform {
  return KICK_CHANNELS[streamer.login] ? 'kick' : 'twitch';
}

/** Slug/login del canal en SU plataforma. */
export function getChannelName(streamer: Streamer): string {
  const kick = KICK_CHANNELS[streamer.login];
  return kick ?? getTwitchLogin(streamer);
}

export function getPlatformLabel(streamer: Streamer): 'Twitch' | 'Kick' {
  return getStreamPlatform(streamer) === 'kick' ? 'Kick' : 'Twitch';
}

export function getChannelUrl(streamer: Streamer): string {
  const name = encodeURIComponent(getChannelName(streamer));
  return getStreamPlatform(streamer) === 'kick'
    ? `https://kick.com/${name}`
    : `https://www.twitch.tv/${name}`;
}

/**
 * URL del player embebido de Kick (documentado por Kick):
 * https://player.kick.com/<canal>?autoplay=true&muted=true
 * El de Twitch NO se genera aquí: sigue usando el código actual del proyecto
 * (necesita el parámetro `parent`).
 */
export function getKickEmbedUrl(streamer: Streamer, opts?: { muted?: boolean; autoplay?: boolean }): string {
  const params = new URLSearchParams({
    autoplay: String(opts?.autoplay ?? true),
    muted: String(opts?.muted ?? true),
  });
  return `https://player.kick.com/${encodeURIComponent(getChannelName(streamer))}?${params}`;
}
```

## Paso 3. Reemplazar usos de Twitch por la plataforma real

Busca en **todo** `src/` (usa grep) estas cadenas y revisa cada coincidencia:

- `getTwitchLogin`
- `twitch.tv`
- `Ir a Twitch`
- `player.twitch.tv` / `parent=` / embed de Twitch
- `Twitch` en textos de UI

Reglas de reemplazo:

1. **Botón/enlace al canal**: la URL pasa a `getChannelUrl(streamer)` y el texto a `` `Ir a ${getPlatformLabel(streamer)}` ``.
   - Estilo: Twitch conserva sus clases actuales (`--twitch-bg`, `--twitch-hover`). Kick usa un verde de marca: crea `--kick-bg: #53fc18` y `--kick-hover: #3fd90f` en el CSS global (junto a las variables de Twitch) con texto oscuro (`text-black`) para contraste. Aplícalo condicionalmente según `getStreamPlatform(streamer)`.
2. **Texto `@login`** que se muestra bajo el nombre (por ejemplo en el banner de `LobbyFinder.tsx`: `@{getTwitchLogin(data.player.streamer)}`) pasa a `@{getChannelName(streamer)}`.
3. **Embeds** (probablemente en `WatchModal.tsx`): si `getStreamPlatform(streamer) === 'kick'`, renderiza:

```tsx
<iframe
  src={getKickEmbedUrl(streamer)}
  title={`Stream de ${streamer.displayName} en Kick`}
  className="aspect-video w-full rounded-lg border-0"
  allow="autoplay; fullscreen"
  allowFullScreen
/>
```

   Si no, deja el embed de Twitch exactamente como está.
4. **Chat embebido**: si el modal embebe el chat de Twitch, para los de Kick **no** lo muestres (no hay un embed de chat de Kick documentado). En su lugar, un enlace discreto "Abrir chat en Kick" a `getChannelUrl(streamer)`. Si el modal no embebe chat de Twitch, ignora este punto.
5. Cualquier función que reciba solo un `login` string y llame a `getTwitchLogin` debe pasar a recibir/obtener el `Streamer` completo para poder usar los helpers. Si un componente no tiene el `Streamer` a mano, trae uno con `getStreamerByLogin`.

La lógica de plataforma se decide **por streamer**: en la vista dual, cada lado usa su propio tipo de embed (puede haber un jugador de Twitch contra uno de Kick).

## Paso 4. Vista dual más grande y horizontal

Localiza el componente de la vista dual (probablemente `WatchModal.tsx`; busca donde se muestran dos players a la vez). Objetivo: que ocupe casi todo el ancho de la pantalla y que cada player se vea en tamaño grande con relación 16:9.

Cambios a realizar (adapta a las clases y estructura reales):

1. **Contenedor/modal más ancho**: pasar de un ancho tipo `max-w-3xl`/`max-w-4xl` a algo como:

```tsx
className="w-[min(96vw,1800px)] max-h-[95dvh] overflow-y-auto"
```

   Reduce el padding externo del modal (por ejemplo `p-2 sm:p-3`) para ganar espacio útil.
2. **Dos columnas horizontales** desde pantallas medianas, apiladas en móvil:

```tsx
<div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
  {/* player A */}
  {/* player B */}
</div>
```

3. **Cada player en 16:9 y a todo el ancho de su columna**: `aspect-video w-full` en el contenedor del iframe, sin alturas fijas en píxeles (quita `h-[...]`/`height=` pequeños si existen).
4. **No debe desbordar la pantalla en altura**: con dos players lado a lado en 1920×1080 el alto de cada uno (~45vw × 9/16) debe caber; si el modal tiene cabecera/controles, mantenlos compactos (una sola fila, texto pequeño).
5. Si hay un selector de modo (un player / dual), no cambies su comportamiento, solo el tamaño.
6. Si la vista dual no vive en un modal sino en una página, aplica la misma idea: contenedor `max-w-none` con `px-2 sm:px-4` y la grilla de dos columnas.

## Verificación

1. `npx tsc --noEmit` y `npm run lint` sin errores nuevos.
2. Streamer de Twitch: sin cambios (botón "Ir a Twitch" morado, embed de Twitch).
3. Streamer de Kick: botón verde **"Ir a Kick"** que abre `https://kick.com/<slug>`, texto `@slug`, y el embed carga `https://player.kick.com/<slug>`.
4. Vista dual con un streamer de cada plataforma: cada lado muestra su embed correcto.
5. Vista dual a 1280, 1440 y 1920 px de ancho: cada player ocupa aproximadamente la mitad del ancho disponible, en 16:9, sin barras de scroll horizontales. En móvil (≈390 px) los players se apilan.
6. `/api/avatars` sigue funcionando: los de Kick toman la foto de Kick (ya depende de `KICK_CHANNELS`).

## Informe final que debes entregar

Al terminar responde con:

1. **Tabla** de los streamers detectados como Kick: `login | slug usado | origen del slug (comentario / por defecto, sin verificar)`.
2. Lista de archivos modificados y creados.
3. Cualquier punto donde no pudiste integrar Kick limpiamente (por ejemplo, un componente cuyo código no encajaba) y por qué.
4. Cualquier comentario de `streamers.ts` cuyo significado fuera ambiguo.
