import { KICK_CHANNELS } from '@/data/kick-channels';
import { ALL_STREAMERS } from '@/data/streamers';
import { getTwitchLogin } from '@/data/twitch-overrides';

/** login interno del streamer -> URL de su foto de perfil */
export type AvatarMap = Record<string, string>;

const AVATAR_TTL_MS = 24 * 60 * 60 * 1000;
const TWITCH_BATCH = 100; // máx. de `login` por petición a Helix
const KICK_BATCH = 50; // máx. de ids/slugs por petición a Kick

interface Token {
  value: string;
  expiresAt: number;
}

let twitchToken: Token | null = null;
let kickToken: Token | null = null;
let avatarCache: { data: AvatarMap; expiresAt: number } | null = null;
let inFlight: Promise<AvatarMap> | null = null;

async function requestAppToken(url: string, id: string, secret: string): Promise<Token | null> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: id,
        client_secret: secret,
        grant_type: 'client_credentials',
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!json.access_token) return null;
    const ttl = Math.max(60, (json.expires_in ?? 3600) - 3600);
    return { value: json.access_token, expiresAt: Date.now() + ttl * 1000 };
  } catch {
    return null;
  }
}

/* ───────────────────────────── Twitch ───────────────────────────── */

export async function getTwitchToken(): Promise<string | null> {
  const id = process.env.TWITCH_CLIENT_ID;
  const secret = process.env.TWITCH_CLIENT_SECRET;
  if (!id || !secret) return null;
  if (twitchToken && twitchToken.expiresAt > Date.now()) return twitchToken.value;
  twitchToken = await requestAppToken('https://id.twitch.tv/oauth2/token', id, secret);
  return twitchToken?.value ?? null;
}

export function invalidateTwitchToken(): void {
  twitchToken = null;
}

async function fetchTwitchAvatars(byTwitchLogin: Map<string, string>): Promise<AvatarMap> {
  const token = await getTwitchToken();
  const clientId = process.env.TWITCH_CLIENT_ID;
  if (!token || !clientId) return {};

  const out: AvatarMap = {};
  const logins = Array.from(byTwitchLogin.keys());

  for (let i = 0; i < logins.length; i += TWITCH_BATCH) {
    const q = new URLSearchParams();
    for (const l of logins.slice(i, i + TWITCH_BATCH)) q.append('login', l);

    try {
      const res = await fetch(`https://api.twitch.tv/helix/users?${q}`, {
        headers: { Authorization: `Bearer ${token}`, 'Client-Id': clientId },
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      });
      if (res.status === 401) {
        twitchToken = null;
        break;
      }
      if (!res.ok) continue;
      // Los logins inexistentes simplemente no vienen en la respuesta (no hay error).
      const json = (await res.json()) as { data: { login: string; profile_image_url: string }[] };
      for (const u of json.data) {
        const key = byTwitchLogin.get(u.login.toLowerCase());
        if (key && u.profile_image_url) out[key] = u.profile_image_url;
      }
    } catch {
      // seguimos con el siguiente lote
    }
  }
  return out;
}

/* ───────────────────────────── Kick ───────────────────────────── */

export async function getKickToken(): Promise<string | null> {
  const id = process.env.KICK_CLIENT_ID;
  const secret = process.env.KICK_CLIENT_SECRET;
  if (!id || !secret) return null;
  if (kickToken && kickToken.expiresAt > Date.now()) return kickToken.value;
  kickToken = await requestAppToken('https://id.kick.com/oauth/token', id, secret);
  return kickToken?.value ?? null;
}

export function invalidateKickToken(): void {
  kickToken = null;
}

async function kickGet<T>(path: string, token: string): Promise<T | null> {
  try {
    const res = await fetch(`https://api.kick.com/public/v1${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 401) {
      kickToken = null;
      return null;
    }
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

interface KickChannel {
  slug: string;
  broadcaster_user_id?: number;
  profile_picture?: string;
}

async function fetchKickChannels(token: string, slugs: string[]): Promise<KickChannel[]> {
  const q = new URLSearchParams();
  for (const s of slugs) q.append('slug', s);
  const json = await kickGet<{ data?: KickChannel[] }>(`/channels?${q}`, token);
  return json?.data ?? [];
}

async function fetchKickAvatars(bySlug: Map<string, string>): Promise<AvatarMap> {
  const token = await getKickToken();
  if (!token) return {};

  const out: AvatarMap = {};
  const slugs = Array.from(bySlug.keys());
  const needUserLookup = new Map<number, string>(); // user_id -> login interno

  for (let i = 0; i < slugs.length; i += KICK_BATCH) {
    const chunk = slugs.slice(i, i + KICK_BATCH);
    let channels = await fetchKickChannels(token, chunk);

    // Un slug inexistente hace fallar TODO el lote con 400 → reintento uno por uno.
    if (channels.length === 0 && chunk.length > 1) {
      channels = [];
      for (const slug of chunk) channels.push(...(await fetchKickChannels(token, [slug])));
    }

    for (const c of channels) {
      const login = bySlug.get(c.slug.toLowerCase());
      if (!login) continue;
      if (c.profile_picture) out[login] = c.profile_picture;
      else if (c.broadcaster_user_id) needUserLookup.set(c.broadcaster_user_id, login);
    }
  }

  // Si /channels no trae la foto, se pide a /users por id de usuario.
  const ids = Array.from(needUserLookup.keys());
  for (let i = 0; i < ids.length; i += KICK_BATCH) {
    const q = new URLSearchParams();
    for (const id of ids.slice(i, i + KICK_BATCH)) q.append('id', String(id));
    const json = await kickGet<{ data?: { user_id: number; profile_picture?: string }[] }>(
      `/users?${q}`,
      token
    );
    for (const u of json?.data ?? []) {
      const login = needUserLookup.get(u.user_id);
      if (login && u.profile_picture) out[login] = u.profile_picture;
    }
  }

  return out;
}

/* ───────────────────────────── Público ───────────────────────────── */

async function buildAvatars(): Promise<AvatarMap> {
  const byTwitchLogin = new Map<string, string>();
  const byKickSlug = new Map<string, string>();

  for (const s of ALL_STREAMERS) {
    const kickSlug = KICK_CHANNELS[s.login];
    if (kickSlug) byKickSlug.set(kickSlug.toLowerCase(), s.login);
    else byTwitchLogin.set(getTwitchLogin(s).toLowerCase(), s.login);
  }

  const [twitch, kick] = await Promise.all([
    fetchTwitchAvatars(byTwitchLogin),
    fetchKickAvatars(byKickSlug),
  ]);
  return { ...twitch, ...kick };
}

export async function getAllAvatars(): Promise<AvatarMap> {
  if (avatarCache && avatarCache.expiresAt > Date.now()) return avatarCache.data;
  if (!inFlight) {
    inFlight = buildAvatars()
      .then((data) => {
        // Si salió vacío (credenciales faltantes o error) no se cachea.
        if (Object.keys(data).length > 0) {
          avatarCache = { data, expiresAt: Date.now() + AVATAR_TTL_MS };
        }
        return data;
      })
      .finally(() => {
        inFlight = null;
      });
  }
  return inFlight;
}
