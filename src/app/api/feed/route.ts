import { NextRequest, NextResponse } from 'next/server';
import { ALL_STREAMERS } from '@/data/streamers';
import { type Streamer, parseEndpointText } from '@/lib/types';

const UPSTREAM_BASE = 'https://bot-soloboom.onrender.com/check';
const FEED_CACHE_TTL_MS = 45_000;
const CONCURRENCY = 4;
const MAX_LIMIT = 24;

export interface FeedItem {
  streamer: Streamer;
  champion?: string;
  rank?: string;
  lobbyCount: number;
  alliesCount: number;
  enemiesCount: number;
}

export interface FeedResponse {
  items: FeedItem[];
  scanned: number;
  total: number;
  nextOffset: number;
  hasMore: boolean;
  fetchedAt: string;
  cached: boolean;
}

interface FeedCacheEntry {
  data: FeedResponse;
  expiresAt: number;
}

const feedCache = new Map<string, FeedCacheEntry>();
const inFlightFeed = new Map<string, Promise<FeedResponse>>();

async function checkStreamerSummary(streamer: Streamer): Promise<FeedItem | null> {
  try {
    const url = `${UPSTREAM_BASE}?player=${encodeURIComponent(streamer.riotId)}`;
    const res = await fetch(url, {
      method: 'GET',
      signal: AbortSignal.timeout(20_000),
      cache: 'no-store',
    });
    if (!res.ok) return null;

    const rawText = await res.text();
    const parsed = parseEndpointText(rawText);
    if (parsed.status !== 'in_game') return null;

    const alliesCount = parsed.lobby.filter((p) => p.team === 'ally').length;
    const enemiesCount = parsed.lobby.filter((p) => p.team === 'enemy').length;

    return {
      streamer,
      champion: parsed.champion,
      rank: parsed.rank,
      lobbyCount: parsed.lobby.length,
      alliesCount,
      enemiesCount,
    };
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const offsetParam = Number(req.nextUrl.searchParams.get('offset') ?? '0');
  const limitParam = Number(req.nextUrl.searchParams.get('limit') ?? '20');

  const offset = Number.isFinite(offsetParam) && offsetParam >= 0 ? Math.floor(offsetParam) : 0;
  const limit =
    Number.isFinite(limitParam) && limitParam > 0
      ? Math.min(Math.floor(limitParam), MAX_LIMIT)
      : 20;

  const cacheKey = `${offset}:${limit}`;
  const now = Date.now();
  const cached = feedCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return NextResponse.json({ ...cached.data, cached: true });
  }

  let pending = inFlightFeed.get(cacheKey);
  if (!pending) {
    pending = (async (): Promise<FeedResponse> => {
      try {
        const slice = ALL_STREAMERS.slice(offset, offset + limit);
        const items: FeedItem[] = [];

        for (let i = 0; i < slice.length; i += CONCURRENCY) {
          const batch = slice.slice(i, i + CONCURRENCY);
          const results = await Promise.all(batch.map(checkStreamerSummary));
          for (const item of results) {
            if (item) items.push(item);
          }
        }

        // Prioritize streamers sharing lobby with other SB6 participants
        items.sort((a, b) => b.lobbyCount - a.lobbyCount);

        const nextOffset = offset + slice.length;
        const response: FeedResponse = {
          items,
          scanned: slice.length,
          total: ALL_STREAMERS.length,
          nextOffset,
          hasMore: nextOffset < ALL_STREAMERS.length,
          fetchedAt: new Date().toISOString(),
          cached: false,
        };

        feedCache.set(cacheKey, {
          data: response,
          expiresAt: Date.now() + FEED_CACHE_TTL_MS,
        });

        return response;
      } finally {
        inFlightFeed.delete(cacheKey);
      }
    })();

    inFlightFeed.set(cacheKey, pending);
  }

  const result = await pending;
  return NextResponse.json(result);
}
