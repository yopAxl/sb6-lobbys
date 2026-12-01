import { LobbyFinder } from '@/components/LobbyFinder';
import { getStreamerByLogin } from '@/data/streamers';

interface HomePageProps {
  searchParams: Promise<{ player?: string }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const params = await searchParams;
  const candidate = params.player?.trim();
  const valid = candidate ? getStreamerByLogin(candidate) : undefined;

  return <LobbyFinder initialLogin={valid?.login ?? null} />;
}
