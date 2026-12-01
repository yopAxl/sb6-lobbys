import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LobbyFinder } from '@/components/LobbyFinder';
import { getStreamerByLogin } from '@/data/streamers';

interface PlayerPageProps {
  params: Promise<{ login: string }>;
}

export async function generateMetadata({ params }: PlayerPageProps): Promise<Metadata> {
  const { login } = await params;
  const streamer = getStreamerByLogin(login);
  if (!streamer) {
    return { title: 'Jugador no encontrado · SoloBoom 2026' };
  }
  return {
    title: `${streamer.displayName} (${streamer.riotId}) · SoloBoom 2026`,
    description: `Mira en vivo con quién comparte lobby ${streamer.displayName} (${streamer.riotId}) en SoloBoom 2026.`,
  };
}

export default async function PlayerPage({ params }: PlayerPageProps) {
  const { login } = await params;
  const streamer = getStreamerByLogin(login);

  if (!streamer) {
    notFound();
  }

  return <LobbyFinder initialLogin={streamer.login} />;
}
