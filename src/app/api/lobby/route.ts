import { NextRequest, NextResponse } from 'next/server';
import { getStreamerByLogin } from '@/data/streamers';
import { resolveLobbyParticipants } from '@/lib/resolve';
import { buildRoom, forgetLogin, getLobbyFromRoom, lobbyResponseFromRoom, putRoom } from '@/lib/room';
import {
  allowLobbyUpstream,
  findSharedRoom,
  isCoolingDown,
  markCooldown,
  shareRoom,
} from '@/lib/scanner';
import { type NormalizedLobbyResponse, parseEndpointText } from '@/lib/types';

const UPSTREAM_BASE = 'https://bot-soloboom.onrender.com/check';
const UPSTREAM_TIMEOUT_MS = 60_000;
const RETRY_BACKOFF_MS = 800;
const CACHE_TTL_MS = 15_000;

// Simple per-IP rate limit: 30 requests / 60s
// Note: In Vercel serverless, both cache and rate-limit state are per-instance and best-effort.
const RATE_LIMIT_MAX = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;

interface CacheEntry {
  data: NormalizedLobbyResponse;
  expiresAt: number;
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const lobbyCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<NormalizedLobbyResponse>>();
const rateLimitMap = new Map<string, RateLimitEntry>();

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return req.headers.get('x-real-ip')?.trim() ?? 'unknown';
}

function checkRateLimit(ip: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);

  if (!entry || entry.resetAt <= now) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true };
  }

  if (entry.count >= RATE_LIMIT_MAX) {
    const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    return { allowed: false, retryAfterSec };
  }

  entry.count += 1;
  return { allowed: true };
}

function isRetryableStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

function isTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return err.name === 'TimeoutError' || err.name === 'AbortError';
}

async function fetchUpstreamText(riotId: string): Promise<string> {
  // encodeURIComponent guarantees '#' becomes '%23'
  const url = `${UPSTREAM_BASE}?player=${encodeURIComponent(riotId)}`;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'GET',
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        cache: 'no-store',
      });

      if (!res.ok) {
        if (attempt === 0 && isRetryableStatus(res.status)) {
          await new Promise((r) => setTimeout(r, RETRY_BACKOFF_MS));
          continue;
        }
        throw new Error(`Upstream HTTP ${res.status}`);
      }

      return await res.text();
    } catch (err) {
      if (attempt === 0 && isTimeoutError(err)) {
        await new Promise((r) => setTimeout(r, RETRY_BACKOFF_MS));
        continue;
      }
      throw err;
    }
  }

  throw new Error('Upstream request failed after retry');
}

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const rate = checkRateLimit(ip);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: 'Demasiadas consultas en poco tiempo. Espera unos segundos e inténtalo de nuevo.',
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rate.retryAfterSec ?? 60) },
      }
    );
  }

  const playerParam = req.nextUrl.searchParams.get('player')?.trim();
  if (!playerParam) {
    return NextResponse.json(
      { error: 'Falta el parámetro ?player=<login>.' },
      { status: 400 }
    );
  }

  const streamer = getStreamerByLogin(playerParam);
  if (!streamer) {
    return NextResponse.json(
      { error: `El jugador "${playerParam}" no figura en la lista de streamers de SoloBoom.` },
      { status: 404 }
    );
  }

  const fresh = req.nextUrl.searchParams.get('fresh') === '1';

  // Si ya conocemos su sala (por el feed o por la búsqueda de un compañero),
  // se responde con la perspectiva invertida: 0 peticiones al bot.
  if (!fresh) {
    const fromRoom = getLobbyFromRoom(streamer.login);
    if (fromRoom) return NextResponse.json(fromRoom);

    const shared = await findSharedRoom(streamer.login);
    if (shared) {
      const sharedResp = lobbyResponseFromRoom(shared, streamer.login);
      if (sharedResp) return NextResponse.json(sharedResp);
    }
  }

  const cacheKey = streamer.riotId.toLowerCase();
  const now = Date.now();
  const cached = lobbyCache.get(cacheKey);
  if (!fresh && cached && cached.expiresAt > now) {
    const responseBody: NormalizedLobbyResponse = {
      ...cached.data,
      cached: true,
    };
    const httpStatus =
      responseBody.status === 'not_found'
        ? 404
        : responseBody.status === 'error'
          ? 502
          : 200;
    return NextResponse.json(responseBody, { status: httpStatus });
  }

  // Deduplicate concurrent in-flight requests for the same riotId
  let pending = inFlightRequests.get(cacheKey);
  if (!pending) {
    if (await isCoolingDown()) {
      return NextResponse.json(
        { error: 'El bot de SoloBoom está en enfriamiento por exceso de consultas. Inténtalo en un minuto.' },
        { status: 429, headers: { 'Retry-After': '60' } }
      );
    }
    if (!(await allowLobbyUpstream())) {
      return NextResponse.json(
        { error: 'Hay muchas consultas en curso ahora mismo. Inténtalo en unos segundos.' },
        { status: 429, headers: { 'Retry-After': '30' } }
      );
    }

    pending = (async (): Promise<NormalizedLobbyResponse> => {
      try {
        const rawText = await fetchUpstreamText(streamer.riotId);
        if (rawText.includes('Error 429') || rawText.startsWith('⚠️')) {
          await markCooldown();
        }
        const parsed = parseEndpointText(rawText);
        const resolvedLobby =
          parsed.status === 'in_game'
            ? await resolveLobbyParticipants(parsed.lobby)
            : [];

        if (parsed.status === 'in_game') {
          const room = buildRoom(streamer, parsed, resolvedLobby);
          putRoom(room); // memoria local de la instancia
          await shareRoom(room); // Redis: otros usuarios e instancias la reutilizan 90 s
        } else if (parsed.status === 'not_in_game') {
          forgetLogin(streamer.login);
        }

        const normalized: NormalizedLobbyResponse = {
          player: {
            handle: parsed.botHandle,
            riotId: parsed.riotId ?? streamer.riotId,
            rank: parsed.rank,
            champion: parsed.champion,
            streamer,
          },
          status: parsed.status,
          lobby: resolvedLobby,
          message: parsed.message,
          fetchedAt: new Date().toISOString(),
          cached: false,
        };

        if (normalized.status === 'in_game' || normalized.status === 'not_in_game') {
          lobbyCache.set(cacheKey, {
            data: normalized,
            expiresAt: Date.now() + CACHE_TTL_MS,
          });
        }

        return normalized;
      } catch (err) {
        const isTimeout = isTimeoutError(err);
        return {
          player: {
            riotId: streamer.riotId,
            streamer,
          },
          status: 'error',
          lobby: [],
          message: isTimeout
            ? 'El servidor del torneo tardó demasiado en responder (cold start). Intenta de nuevo.'
            : 'No se pudo consultar el servidor del torneo en este momento.',
          fetchedAt: new Date().toISOString(),
          cached: false,
        };
      } finally {
        inFlightRequests.delete(cacheKey);
      }
    })();

    inFlightRequests.set(cacheKey, pending);
  }

  const result = await pending;
  const httpStatus =
    result.status === 'not_found' ? 404 : result.status === 'error' ? 502 : 200;

  return NextResponse.json(result, { status: httpStatus });
}
