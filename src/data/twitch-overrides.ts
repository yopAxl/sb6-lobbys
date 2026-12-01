import type { Streamer } from '@/lib/types';

/**
 * Optional overrides mapping a `STREAMERS` key to a verified real Twitch channel login.
 * Only populate after manual verification (see `docs/twitch-check.md`).
 */
export const TWITCH_OVERRIDES: Record<string, string> = {};

/**
 * Returns the Twitch channel login to use for links and embeds.
 */
export function getTwitchLogin(streamer: Pick<Streamer, 'login'>): string {
  return TWITCH_OVERRIDES[streamer.login] ?? streamer.login;
}
