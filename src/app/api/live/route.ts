import { after, NextResponse } from 'next/server';
import type { LiveResponse } from '@/lib/live-types';
import { TICK_GAP_S, readLive, runTick } from '@/lib/scanner';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // el tick dura ≤ ~35 s; Hobby permite hasta 300 s
export const preferredRegion = 'iad1';

const LIVE_CACHE_TTL_MS = 4_000;
let liveCache: { data: { response: LiveResponse; lastTickAt: number }; expiresAt: number } | null =
  null;

export async function GET() {
  // Freno de emergencia: apaga todo el escaneo sin borrar código.
  if (process.env.LIVE_ENABLED === 'false') {
    const body: LiveResponse = {
      items: [],
      updatedAt: null,
      serverNow: Date.now(),
      total: 0,
      verifiedRecently: 0,
      rateLimited: false,
      disabled: true,
    };
    return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } });
  }

  try {
    const now = Date.now();
    const result =
      liveCache && liveCache.expiresAt > now
        ? liveCache.data
        : await readLive().then((data) => {
            liveCache = { data, expiresAt: Date.now() + LIVE_CACHE_TTL_MS };
            return data;
          });
    const { response, lastTickAt } = result;

    // Si toca un nuevo tick, se intenta DESPUÉS de responder (el visitante no espera al bot).
    // runTick() se protege solo con el candado global: llamarlo de más es inofensivo.
    if (Date.now() - lastTickAt > (TICK_GAP_S - 2) * 1000) {
      after(() => runTick());
    }

    return NextResponse.json(response, {
      headers: {
        'Cache-Control': 'public, s-maxage=5, stale-while-revalidate=10',
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'No se pudo leer el estado.' },
      {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  }
}
