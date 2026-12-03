import { HANDLE_ALIASES } from '@/data/aliases';
import {
  ALL_STREAMERS,
  STREAMERS,
  getStreamerByRiotId,
  normalizeText,
} from '@/data/streamers';
import {
  type LobbyParticipant,
  type Streamer,
  parseEndpointText,
} from '@/lib/types';

const UPSTREAM_BASE = 'https://bot-soloboom.onrender.com/check';
const POSITIVE_TTL_MS = 24 * 60 * 60 * 1000; // 24h
const NEGATIVE_TTL_MS = 5 * 60 * 1000; // 5m
const MAX_FALLBACK_RESOLUTIONS_PER_REQUEST = 3;
const FALLBACK_CONCURRENCY = 2;

interface HandleCacheEntry {
  streamer: Streamer | null;
  expiresAt: number;
}

const handleCache = new Map<string, HandleCacheEntry>();

// handle normalizado -> streamer, aprendido al consultar a alguien (botHandle)
const learnedHandles = new Map<string, Streamer>();

export function learnHandle(handle: string, streamer: Streamer): void {
  const key = normalizeHandleForMatch(handle);
  if (key) learnedHandles.set(key, streamer);
}

/**
 * Normalizes a bot handle for local matching:
 * lowercase, strip leading `@` and `.`, remove accents, remove `_` and spaces.
 */
export function normalizeHandleForMatch(handle: string): string {
  return normalizeText(handle)
    .replace(/^[@.]+/, '')
    .replace(/[_\s.]+/g, '');
}

/**
 * Normalizes a handle keeping underscores (for alias lookup like `kvothe_rt`).
 */
export function normalizeHandleBasic(handle: string): string {
  return normalizeText(handle).replace(/^[@.]+/, '');
}

// Prebuild local lookup indexes
const localHandleIndex = new Map<string, Streamer>();

function registerIndex(key: string, streamer: Streamer) {
  if (!key) return;
  if (!localHandleIndex.has(key)) {
    localHandleIndex.set(key, streamer);
  }
}

for (const streamer of ALL_STREAMERS) {
  registerIndex(normalizeHandleForMatch(streamer.login), streamer);
  registerIndex(normalizeHandleForMatch(streamer.nombre), streamer);
  const gameName = streamer.riotId.split('#')[0] ?? '';
  registerIndex(normalizeHandleForMatch(gameName), streamer);
}

/**
 * Step 1 & Step 2: synchronous local + manual alias resolution.
 */
export function resolveHandleLocally(handle: string): Streamer | undefined {
  const basic = normalizeHandleBasic(handle);
  const compact = normalizeHandleForMatch(handle);

  // Step 2: Manual aliases first (explicit overrides take precedence)
  const aliasKey = HANDLE_ALIASES[basic] ?? HANDLE_ALIASES[compact];
  if (aliasKey && STREAMERS[aliasKey]) {
    return STREAMERS[aliasKey];
  }

  // Step 1: Local match against key, nombre, and riotId gameName
  return localHandleIndex.get(compact);
}

async function resolveHandleViaEndpoint(handle: string): Promise<Streamer | null> {
  const cleanHandle = handle.replace(/^@+/, '').trim();
  const cacheKey = normalizeHandleBasic(cleanHandle);
  const now = Date.now();

  const cached = handleCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.streamer;
  }

  try {
    const url = `${UPSTREAM_BASE}?player=${encodeURIComponent(`@${cleanHandle}`)}`;
    const res = await fetch(url, {
      method: 'GET',
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });

    if (!res.ok) {
      handleCache.set(cacheKey, { streamer: null, expiresAt: now + NEGATIVE_TTL_MS });
      return null;
    }

    const rawText = await res.text();
    const parsed = parseEndpointText(rawText);
    const matched = parsed.riotId ? getStreamerByRiotId(parsed.riotId) ?? null : null;

    handleCache.set(cacheKey, {
      streamer: matched,
      expiresAt: now + (matched ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS),
    });

    if (process.env.NODE_ENV === 'development') {
      if (matched) {
        console.info(
          `[resolve] Handle "@${cleanHandle}" cayó al paso 3 (endpoint) → "${matched.login}" (${matched.riotId}). Considera agregarlo a src/data/aliases.ts.`
        );
      } else {
        console.info(
          `[resolve] Handle "@${cleanHandle}" cayó al paso 4 (sin stream / no encontrado en STREAMERS).`
        );
      }
    }

    return matched;
  } catch {
    handleCache.set(cacheKey, { streamer: null, expiresAt: now + NEGATIVE_TTL_MS });
    return null;
  }
}

/**
 * Resolves `streamer` for all lobby participants using the 4-step cascade:
 * 1. Local match (login, nombre, riotId gameName)
 * 2. Manual aliases (`src/data/aliases.ts`)
 * 3. Upstream endpoint fallback (`?player=@<handle>`, max 3 per request, concurrency 2)
 * 4. Unresolved ("Jugador sin stream")
 */
export async function resolveLobbyParticipants(
  rawLobby: Omit<LobbyParticipant, 'streamer'>[]
): Promise<LobbyParticipant[]> {
  const results: LobbyParticipant[] = rawLobby.map((entry) => ({
    ...entry,
    streamer: resolveHandleLocally(entry.handle),
  }));

  const unresolvedIndices: number[] = [];
  for (let i = 0; i < results.length; i++) {
    if (!results[i].streamer) {
      unresolvedIndices.push(i);
    }
  }

  if (unresolvedIndices.length === 0) {
    return results;
  }

  const toResolve = unresolvedIndices.slice(0, MAX_FALLBACK_RESOLUTIONS_PER_REQUEST);
  const skipped = unresolvedIndices.slice(MAX_FALLBACK_RESOLUTIONS_PER_REQUEST);

  if (process.env.NODE_ENV === 'development' && skipped.length > 0) {
    console.info(
      `[resolve] ${skipped.length} handle(s) omitidos del fallback por límite de ${MAX_FALLBACK_RESOLUTIONS_PER_REQUEST}/request:`,
      skipped.map((idx) => results[idx].handle)
    );
  }

  // Process in batches of FALLBACK_CONCURRENCY (2)
  for (let i = 0; i < toResolve.length; i += FALLBACK_CONCURRENCY) {
    const batch = toResolve.slice(i, i + FALLBACK_CONCURRENCY);
    await Promise.all(
      batch.map(async (idx) => {
        const matched = await resolveHandleViaEndpoint(results[idx].handle);
        if (matched) {
          results[idx] = { ...results[idx], streamer: matched };
        }
      })
    );
  }

  return results;
}
