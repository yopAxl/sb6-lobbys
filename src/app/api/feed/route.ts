import { NextRequest, NextResponse } from 'next/server';
import { ALL_STREAMERS } from '@/data/streamers';
import { type Streamer, parseEndpointText } from '@/lib/types';

const UPSTREAM_BASE = 'https://bot-soloboom.onrender.com/check';
const FEED_CACHE_TTL_MS = 120_000; // 2 minutes
const CONCURRENCY = 2;
const BATCH_DELAY_MS = 250;
const RATE_LIMIT_RETRY_DELAY_MS = 2_000;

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
  fetchedAt: string;
  cached: boolean;
}

let cachedFeed: { data: FeedResponse; expiresAt: number } | null = null;
let inFlightFeed: Promise<FeedResponse> | null = null;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function checkStreamerSummary(streamer: Streamer): Promise<FeedItem | null> {
  const url = `${UPSTREAM_BASE}?player=${encodeURIComponent(streamer.riotId)}`;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'GET',
        signal: AbortSignal.timeout(20_000),
        cache: 'no-store',
      });

      if (!res.ok) {
        if (attempt === 0 && (res.status === 429 || res.status >= 500)) {
          await sleep(RATE_LIMIT_RETRY_DELAY_MS);
          continue;
        }
        return null;
      }

      const rawText = await res.text();
      if (attempt === 0 && (rawText.includes('Error 429') || rawText.startsWith('⚠️'))) {
        await sleep(RATE_LIMIT_RETRY_DELAY_MS);
        continue;
      }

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
      if (attempt === 0) {
        await sleep(500);
        continue;
      }
      return null;
    }
  }

  return null;
}

export async function GET(req: NextRequest) {
  const forceRefresh = req.nextUrl.searchParams.get('refresh') === '1';
  const now = Date.now();

  if (!forceRefresh && cachedFeed && cachedFeed.expiresAt > now) {
    return NextResponse.json({ ...cachedFeed.data, cached: true });
  }

  if (!inFlightFeed) {
    inFlightFeed = (async (): Promise<FeedResponse> => {
      try {
        const items: FeedItem[] = [];

        for (let i = 0; i < ALL_STREAMERS.length; i += CONCURRENCY) {
          const batch = ALL_STREAMERS.slice(i, i + CONCURRENCY);
          const results = await Promise.all(batch.map(checkStreamerSummary));
          for (const item of results) {
            if (item) items.push(item);
          }
          if (i + CONCURRENCY < ALL_STREAMERS.length) {
            await sleep(BATCH_DELAY_MS);
          }
        }

        // Prioritize streamers sharing lobby with other SB6 participants
        items.sort((a, b) => b.lobbyCount - a.lobbyCount);

        const response: FeedResponse = {
          items,
          scanned: ALL_STREAMERS.length,
          total: ALL_STREAMERS.length,
          fetchedAt: new Date().toISOString(),
          cached: false,
        };

        cachedFeed = {
          data: response,
          expiresAt: Date.now() + FEED_CACHE_TTL_MS,
        };

        return response;
      } finally {
        inFlightFeed = null;
      }
    })();
  }

  const result = await inFlightFeed;
  return NextResponse.json(result);
}
