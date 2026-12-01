import { NextRequest, NextResponse } from 'next/server';
import { ALL_STREAMERS } from '@/data/streamers';
import { resolveHandleLocally } from '@/lib/resolve';
import { type Streamer, parseEndpointText } from '@/lib/types';

const UPSTREAM_BASE = 'https://bot-soloboom.onrender.com/check';
const FEED_CACHE_TTL_MS = 60_000; // 60s per batch
const CONCURRENCY = 2;
const BATCH_DELAY_MS = 450;
const MAX_LIMIT = 16;

export interface FeedItem {
  streamer: Streamer;
  champion?: string;
  rank?: string;
  lobbyCount: number;
  alliesCount: number;
  enemiesCount: number;
  mates: string[];
}

export interface FeedResponse {
  items: FeedItem[];
  scanned: number;
  total: number;
  nextOffset: number;
  hasMore: boolean;
  rateLimited: boolean;
  fetchedAt: string;
  cached: boolean;
}

const batchCache = new Map<string, { data: FeedResponse; expiresAt: number }>();
const inFlightBatches = new Map<string, Promise<FeedResponse>>();

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function checkStreamerSummary(
  streamer: Streamer
): Promise<{ item: FeedItem | null; rateLimited: boolean }> {
  const url = `${UPSTREAM_BASE}?player=${encodeURIComponent(streamer.riotId)}`;
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });

    if (res.status === 429) {
      return { item: null, rateLimited: true };
    }
    if (!res.ok) {
      return { item: null, rateLimited: false };
    }

    const rawText = await res.text();
    if (rawText.includes('Error 429') || rawText.startsWith('⚠️')) {
      return { item: null, rateLimited: true };
    }

    const parsed = parseEndpointText(rawText);
    if (parsed.status !== 'in_game') {
      return { item: null, rateLimited: false };
    }

    const mates = parsed.lobby.map((p) => {
      const resolved = resolveHandleLocally(p.handle);
      return resolved ? resolved.displayName : `@${p.handle}`;
    });

    return {
      item: {
        streamer,
        champion: parsed.champion,
        rank: parsed.rank,
        lobbyCount: parsed.lobby.length,
        alliesCount: parsed.lobby.filter((p) => p.team === 'ally').length,
        enemiesCount: parsed.lobby.filter((p) => p.team === 'enemy').length,
        mates,
      },
      rateLimited: false,
    };
  } catch {
    return { item: null, rateLimited: false };
  }
}

export async function GET(req: NextRequest) {
  const offsetParam = Number(req.nextUrl.searchParams.get('offset') ?? '0');
  const limitParam = Number(req.nextUrl.searchParams.get('limit') ?? '12');
  const forceRefresh = req.nextUrl.searchParams.get('refresh') === '1';

  const offset = Number.isFinite(offsetParam) && offsetParam >= 0 ? Math.floor(offsetParam) : 0;
  const limit =
    Number.isFinite(limitParam) && limitParam > 0
      ? Math.min(Math.floor(limitParam), MAX_LIMIT)
      : 12;

  const cacheKey = `${offset}:${limit}`;
  const now = Date.now();

  if (!forceRefresh) {
    const cached = batchCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return NextResponse.json({ ...cached.data, cached: true });
    }
  }

  let pending = inFlightBatches.get(cacheKey);
  if (!pending) {
    pending = (async (): Promise<FeedResponse> => {
      try {
        const slice = ALL_STREAMERS.slice(offset, offset + limit);
        const items: FeedItem[] = [];
        let rateLimited = false;
        let scanned = 0;

        for (let i = 0; i < slice.length; i += CONCURRENCY) {
          const batch = slice.slice(i, i + CONCURRENCY);
          const results = await Promise.all(batch.map(checkStreamerSummary));
          scanned += batch.length;

          for (const r of results) {
            if (r.rateLimited) rateLimited = true;
            if (r.item) items.push(r.item);
          }

          if (rateLimited) break;
          if (i + CONCURRENCY < slice.length) {
            await sleep(BATCH_DELAY_MS);
          }
        }

        items.sort((a, b) => b.lobbyCount - a.lobbyCount);

        const nextOffset = offset + scanned;
        const response: FeedResponse = {
          items,
          scanned,
          total: ALL_STREAMERS.length,
          nextOffset,
          hasMore: nextOffset < ALL_STREAMERS.length,
          rateLimited,
          fetchedAt: new Date().toISOString(),
          cached: false,
        };

        if (!rateLimited) {
          batchCache.set(cacheKey, {
            data: response,
            expiresAt: Date.now() + FEED_CACHE_TTL_MS,
          });
        }

        return response;
      } finally {
        inFlightBatches.delete(cacheKey);
      }
    })();

    inFlightBatches.set(cacheKey, pending);
  }

  const result = await pending;
  return NextResponse.json(result);
}
