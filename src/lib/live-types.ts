import type { PlatformLiveMap } from '@/lib/platformLive';
import type { Streamer } from '@/lib/types';

export interface FeedItem {
  streamer: Streamer;
  champion?: string;
  rank?: string;
  lobbyCount: number;
  alliesCount: number;
  enemiesCount: number;
  mates: string[];
  matesLogins: string[];
}

export interface LiveResponse {
  items: FeedItem[];
  /** Momento (ms epoch) del último tick del escáner que escribió estado. null si aún no hay. */
  updatedAt: number | null;
  /** Hora del servidor (ms epoch), para calcular "hace Xs" sin depender del reloj del cliente. */
  serverNow: number;
  total: number;
  /** Streamers verificados en los últimos 10 min (o cubiertos por una sala viva). */
  verifiedRecently: number;
  /** El bot devolvió 429 hace menos de ~65 s. */
  rateLimited: boolean;
  /** Hora del último tick del escáner (ms epoch). */
  lastTickAt?: number;
  /** Snapshot de quién está en vivo en Twitch/Kick. */
  platform?: {
    fetchedAt: number;
    live: PlatformLiveMap;
  };
  /** Escáner apagado por variable de entorno (freno de emergencia). */
  disabled: boolean;
}
