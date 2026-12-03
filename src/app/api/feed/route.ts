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
  matesLogins: string[];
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

    const resolvedMates = parsed.lobby.map((p) => ({
      ...p,
      resolved: resolveHandleLocally(p.handle),
    }));

    const mates = resolvedMates.map((p) =>
      p.resolved ? p.resolved.displayName : `@${p.handle}`
    );
    const matesLogins = resolvedMates
      .map((p) => p.resolved?.login)
      .filter((login): login is string => Boolean(login));

    return {
      item: {
        streamer,
        champion: parsed.champion,
        rank: parsed.rank,
        lobbyCount: parsed.lobby.length,
        alliesCount: parsed.lobby.filter((p) => p.team === 'ally').length,
        enemiesCount: parsed.lobby.filter((p) => p.team === 'enemy').length,
        mates,
        matesLogins,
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
  const skipParam = req.nextUrl.searchParams.get('skip') ?? '';
  const skipSet = new Set(
    skipParam
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );

  const offset = Number.isFinite(offsetParam) && offsetParam >= 0 ? Math.floor(offsetParam) : 0;
  const limit =
    Number.isFinite(limitParam) && limitParam > 0
      ? Math.min(Math.floor(limitParam), MAX_LIMIT)
      : 12;

  const cacheKey = `${offset}:${limit}`;
  const now = Date.now();

  if (!forceRefresh && skipSet.size === 0) {
    const cached = batchCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return NextResponse.json({ ...cached.data, cached: true });
    }
  }

  let pending = skipSet.size === 0 ? inFlightBatches.get(cacheKey) : undefined;
  if (!pending) {
    pending = (async (): Promise<FeedResponse> => {
      try {
        const slice = ALL_STREAMERS.slice(offset, offset + limit);
        const items: FeedItem[] = [];
        const tracked = new Set<string>(skipSet);
        let rateLimited = false;
        let scanned = 0;

        for (let i = 0; i < slice.length; i += CONCURRENCY) {
          const rawBatch = slice.slice(i, i + CONCURRENCY);
          scanned += rawBatch.length;

          // Skip streamers already tracked as teammates/opponents in earlier results
          const batch = rawBatch.filter((s) => !tracked.has(s.login));
          if (batch.length === 0) continue;

          const results = await Promise.all(batch.map(checkStreamerSummary));

          for (const r of results) {
            if (r.rateLimited) rateLimited = true;
            if (r.item) {
              items.push(r.item);
              tracked.add(r.item.streamer.login);
              for (const mateLogin of r.item.matesLogins) {
                tracked.add(mateLogin);
              }
            }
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
