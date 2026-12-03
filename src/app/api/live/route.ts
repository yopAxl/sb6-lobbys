import { after, NextResponse } from 'next/server';
import type { LiveResponse } from '@/lib/live-types';
import { TICK_GAP_S, readLive, runTick } from '@/lib/scanner';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // el tick dura ≤ ~35 s; Hobby permite hasta 300 s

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
    const { response, lastTickAt } = await readLive();

    // Si toca un nuevo tick, se intenta DESPUÉS de responder (el visitante no espera al bot).
    // runTick() se protege solo con el candado global: llamarlo de más es inofensivo.
    if (Date.now() - lastTickAt > (TICK_GAP_S - 2) * 1000) {
      after(() => runTick());
    }

    return NextResponse.json(response, {
      headers: {
        // El CDN de Vercel absorbe la mayoría de los polls: menos invocaciones y menos comandos de Redis.
        'Cache-Control': 'public, s-maxage=15, stale-while-revalidate=30',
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
