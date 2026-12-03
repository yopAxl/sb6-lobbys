import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'SoloBoom 2026 · Lobby Finder',
  description:
    'Consulta en vivo con quién comparte partida tu streamer favorito en el torneo SoloBoom 2026 (#SB6), mira si son aliados o enemigos y abre ambos streams lado a lado.',
  openGraph: {
    title: 'SoloBoom 2026 · Lobby Finder',
    description:
      'Encuentra matchups en vivo del torneo SoloBoom 2026 (#SB6) y mira las dos perspectivas de Twitch a la vez.',
    type: 'website',
    locale: 'es_LA',
  },
};

export const viewport: Viewport = {
  themeColor: '#090b10',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@600;700&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
