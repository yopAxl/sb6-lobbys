import { KICK_CHANNELS } from '@/data/kick-channels';
import { getTwitchLogin } from '@/data/twitch-overrides';
import {
  getKickToken,
  getTwitchToken,
  invalidateKickToken,
  invalidateTwitchToken,
} from '@/lib/avatars';
import type { Streamer } from '@/lib/types';

export type PlatformLiveInfo = {
  platform: 'twitch' | 'kick';
  isLol: boolean;
  game?: string;
  viewers?: number;
  startedAt?: string;
};

export type PlatformLiveMap = Record<string, PlatformLiveInfo>;

export type PlatformSnapshot = {
  fetchedAt: number;
  live: PlatformLiveMap;
};

const TWITCH_LOL_GAME_ID = '21779';
const TWITCH_BATCH = 100;
const KICK_BATCH = 50;
const FETCH_TIMEOUT_MS = 5_000;

function isLolGame(gameId?: string, gameName?: string): boolean {
  if (gameId === TWITCH_LOL_GAME_ID) return true;
  if (!gameName) return false;
  return gameName.trim().toLowerCase() === 'league of legends';
}

/* ───────────────────────────── Twitch (Helix) ───────────────────────────── */

interface HelixStream {
  user_login: string;
  game_id?: string;
  game_name?: string;
  viewer_count?: number;
  started_at?: string;
  type?: string;
}

async function fetchTwitchChunk(
  logins: string[],
  clientId: string,
  token: string,
  retried = false
): Promise<{ streams: HelixStream[]; ok: boolean }> {
  const q = new URLSearchParams({ first: '100' });
  for (const l of logins) q.append('user_login', l);

  try {
    const res = await fetch(`https://api.twitch.tv/helix/streams?${q}`, {
      headers: { Authorization: `Bearer ${token}`, 'Client-Id': clientId },
      cache: 'no-store',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (res.status === 401 && !retried) {
      invalidateTwitchToken();
      const fresh = await getTwitchToken();
      if (!fresh) return { streams: [], ok: false };
      return fetchTwitchChunk(logins, clientId, fresh, true);
    }

    if (!res.ok) return { streams: [], ok: false };
    const json = (await res.json()) as { data?: HelixStream[] };
    return { streams: json.data ?? [], ok: true };
  } catch {
    return { streams: [], ok: false };
  }
}

async function fetchTwitchLive(byTwitchLogin: Map<string, string>): Promise<PlatformLiveMap> {
  const clientId = process.env.TWITCH_CLIENT_ID;
  const token = await getTwitchToken();
  if (!clientId || !token || byTwitchLogin.size === 0) return {};

  const twitchLogins = Array.from(byTwitchLogin.keys());
  const chunks: string[][] = [];
  for (let i = 0; i < twitchLogins.length; i += TWITCH_BATCH) {
    chunks.push(twitchLogins.slice(i, i + TWITCH_BATCH));
  }

  const results = await Promise.all(chunks.map((c) => fetchTwitchChunk(c, clientId, token)));
  const out: PlatformLiveMap = {};
  for (const { streams } of results) {
    for (const s of streams) {
      const catalogLogin = byTwitchLogin.get(s.user_login.toLowerCase());
      if (!catalogLogin) continue;
      out[catalogLogin] = {
        platform: 'twitch',
        isLol: isLolGame(s.game_id, s.game_name),
        game: s.game_name || undefined,
        viewers: s.viewer_count,
        startedAt: s.started_at,
      };
    }
  }
  return out;
}

/* ───────────────────────────── Kick (Public v1) ───────────────────────────── */

interface KickChannelResponse {
  slug: string;
  category?: { id?: number; name?: string };
  stream?: {
    is_live?: boolean;
    viewer_count?: number;
    start_time?: string;
  };
}

async function fetchKickChunk(
  slugs: string[],
  token: string,
  retried = false
): Promise<KickChannelResponse[]> {
  const q = new URLSearchParams();
  for (const s of slugs) q.append('slug', s);

  try {
    const res = await fetch(`https://api.kick.com/public/v1/channels?${q}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (res.status === 401 && !retried) {
      invalidateKickToken();
      const fresh = await getKickToken();
      if (!fresh) return [];
      return fetchKickChunk(slugs, fresh, true);
    }

    if (!res.ok) return [];
    const json = (await res.json()) as { data?: KickChannelResponse[] };
    return json.data ?? [];
  } catch {
    return [];
  }
}

async function fetchKickLive(byKickSlug: Map<string, string>): Promise<PlatformLiveMap> {
  const token = await getKickToken();
  if (!token || byKickSlug.size === 0) return {};

  const slugs = Array.from(byKickSlug.keys());
  const chunks: string[][] = [];
  for (let i = 0; i < slugs.length; i += KICK_BATCH) {
    chunks.push(slugs.slice(i, i + KICK_BATCH));
  }

  const results = await Promise.all(chunks.map((c) => fetchKickChunk(c, token)));
  const out: PlatformLiveMap = {};
  for (const channels of results) {
    for (const c of channels) {
      if (!c.stream?.is_live) continue;
      const catalogLogin = byKickSlug.get(c.slug.toLowerCase());
      if (!catalogLogin) continue;
      const gameName = c.category?.name;
      out[catalogLogin] = {
        platform: 'kick',
        isLol: isLolGame(undefined, gameName),
        game: gameName || undefined,
        viewers: c.stream.viewer_count,
        startedAt: c.stream.start_time,
      };
    }
  }
  return out;
}

/* ───────────────────────────── Punto de entrada ───────────────────────────── */

export async function fetchPlatformLive(streamers: Streamer[]): Promise<PlatformSnapshot | null> {
  const byTwitch = new Map<string, string>();
  const byKick = new Map<string, string>();

  for (const s of streamers) {
    const kickSlug = KICK_CHANNELS[s.login];
    if (kickSlug) {
      byKick.set(kickSlug.toLowerCase(), s.login);
    } else {
      byTwitch.set(getTwitchLogin(s).toLowerCase(), s.login);
    }
  }

  try {
    const [twitchMap, kickMap] = await Promise.all([
      fetchTwitchLive(byTwitch),
      fetchKickLive(byKick),
    ]);
    return {
      fetchedAt: Date.now(),
      live: { ...twitchMap, ...kickMap },
    };
  } catch {
    return null;
  }
}
