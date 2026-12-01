import type { Metadata, Viewport } from 'next';
import { Chakra_Petch, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const chakraPetch = Chakra_Petch({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-chakra-petch',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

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
    <html
      lang="es"
      className={`${plusJakarta.variable} ${chakraPetch.variable} ${jetbrainsMono.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
