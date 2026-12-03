import { KICK_CHANNELS } from '@/data/kick-channels';
import { getTwitchLogin } from '@/data/twitch-overrides';
import type { Streamer } from '@/lib/types';

export type StreamPlatform = 'twitch' | 'kick';

export function getStreamPlatform(streamer: Pick<Streamer, 'login'>): StreamPlatform {
  return KICK_CHANNELS[streamer.login] ? 'kick' : 'twitch';
}

/** Slug/login del canal en SU plataforma. */
export function getChannelName(streamer: Pick<Streamer, 'login'>): string {
  const kick = KICK_CHANNELS[streamer.login];
  return kick ?? getTwitchLogin(streamer);
}

export function getPlatformLabel(streamer: Pick<Streamer, 'login'>): 'Twitch' | 'Kick' {
  return getStreamPlatform(streamer) === 'kick' ? 'Kick' : 'Twitch';
}

export function getChannelUrl(streamer: Pick<Streamer, 'login'>): string {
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
export function getKickEmbedUrl(
  streamer: Pick<Streamer, 'login'>,
  opts?: { muted?: boolean; autoplay?: boolean }
): string {
  const params = new URLSearchParams({
    autoplay: String(opts?.autoplay ?? true),
    muted: String(opts?.muted ?? true),
  });
  return `https://player.kick.com/${encodeURIComponent(getChannelName(streamer))}?${params}`;
}
