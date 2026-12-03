import { NextResponse } from 'next/server';
import { getAllAvatars } from '@/lib/avatars';

export async function GET() {
  const data = await getAllAvatars();
  const ok = Object.keys(data).length > 0;

  return NextResponse.json(data, {
    headers: {
      // El CDN de Vercel la comparte entre TODOS los usuarios (1 sola consulta a Twitch/Kick por día).
      'Cache-Control': ok
        ? 'public, s-maxage=86400, stale-while-revalidate=604800'
        : 'no-store',
    },
  });
}
