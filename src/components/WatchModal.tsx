'use client';

import {
  ExternalLink,
  Maximize2,
  Minimize2,
  ShieldCheck,
  Swords,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  getChannelName,
  getChannelUrl,
  getKickEmbedUrl,
  getPlatformLabel,
  getStreamPlatform,
} from '@/lib/platform';
import type { LobbyParticipant, QueriedPlayerInfo } from '@/lib/types';

type AudioTarget = 'mute' | 'left' | 'right';
type MobileTab = 'left' | 'right' | 'both';

interface WatchModalProps {
  queriedPlayer: QueriedPlayerInfo;
  participant: LobbyParticipant;
  onClose: () => void;
}

export function WatchModal({
  queriedPlayer,
  participant,
  onClose,
}: WatchModalProps) {
  const [audioTarget, setAudioTarget] = useState<AudioTarget>('mute');
  const [mobileTab, setMobileTab] = useState<MobileTab>('both');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hostname, setHostname] = useState<string>('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setHostname(window.location.hostname || 'localhost');
  }, []);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          onClose();
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    function handleFsChange() {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  if (!participant.streamer) return null;

  const leftPlatform = getStreamPlatform(queriedPlayer.streamer);
  const rightPlatform = getStreamPlatform(participant.streamer);
  const leftChannel = getChannelName(queriedPlayer.streamer);
  const rightChannel = getChannelName(participant.streamer);
  const leftLabel = getPlatformLabel(queriedPlayer.streamer);
  const rightLabel = getPlatformLabel(participant.streamer);
  const isAlly = participant.team === 'ally';

  function buildTwitchEmbedUrl(channel: string, muted: boolean): string {
    const parent = hostname || 'localhost';
    const params = new URLSearchParams({
      channel,
      parent,
      muted: muted ? 'true' : 'false',
      autoplay: 'true',
    });
    return `https://player.twitch.tv/?${params.toString()}`;
  }

  async function toggleFullscreen() {
    if (!containerRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await containerRef.current.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen not supported or blocked
    }
  }

  const leftMuted = audioTarget !== 'left';
  const rightMuted = audioTarget !== 'right';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Ver partida: ${queriedPlayer.streamer.displayName} ${isAlly ? '+' : 'vs'} ${participant.streamer.displayName}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-1 backdrop-blur-sm sm:p-3"
    >
      <div
        ref={containerRef}
        className="flex max-h-[95dvh] w-[min(96vw,1800px)] flex-col overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-[var(--bg-base)] shadow-2xl"
      >
        {/* Modal Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-display text-xs font-bold uppercase ${
                isAlly
                  ? 'border-[var(--ally-border)] bg-[var(--ally-bg)] text-[var(--ally-fg)]'
                  : 'border-[var(--enemy-border)] bg-[var(--enemy-bg)] text-[var(--enemy-fg)]'
              }`}
            >
              {isAlly ? (
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Swords className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {isAlly ? 'Aliados' : 'Enemigos'}
            </span>
            <h2 className="truncate font-display text-sm font-bold text-[var(--text-primary)] sm:text-base">
              {queriedPlayer.streamer.displayName}{' '}
              <span className="text-[var(--text-muted)]">{isAlly ? '+' : 'vs'}</span>{' '}
              {participant.streamer.displayName}
            </h2>
          </div>

          {/* Audio switcher + Fullscreen + Close */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Control de audio de streams"
              className="inline-flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-base)] p-0.5 text-xs"
            >
              <button
                type="button"
                onClick={() => setAudioTarget('left')}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors ${
                  audioTarget === 'left'
                    ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                Izquierda
              </button>
              <button
                type="button"
                onClick={() => setAudioTarget('right')}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors ${
                  audioTarget === 'right'
                    ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                Derecha
              </button>
              <button
                type="button"
                onClick={() => setAudioTarget('mute')}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors ${
                  audioTarget === 'mute'
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                Mute
              </button>
            </div>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-base)] p-2 text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar modo ver partida"
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-base)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Esc</span>
            </button>
          </div>
        </header>

        {/* Mobile view switcher */}
        <div className="flex items-center justify-center gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 px-3 py-2 md:hidden">
          {(['both', 'left', 'right'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setMobileTab(tab)}
              className={`rounded-md px-3 py-1 text-xs font-semibold ${
                mobileTab === tab
                  ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab === 'both'
                ? 'Ambos'
                : tab === 'left'
                  ? queriedPlayer.streamer.displayName
                  : participant.streamer?.displayName}
            </button>
          ))}
        </div>

        {/* Split Stream Grid */}
        <div className="grid grid-cols-1 gap-3 p-2 lg:grid-cols-2 lg:p-3">
          {/* Left Player */}
          <section
            aria-label={`Stream de ${queriedPlayer.streamer.displayName}`}
            className={`flex flex-col overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] ${
              mobileTab === 'right' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-2">
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-bold text-[var(--text-primary)]">
                  {queriedPlayer.streamer.displayName}
                </p>
                <p className="truncate font-mono text-xs text-[var(--text-muted)]">
                  {queriedPlayer.champion ?? 'En partida'} · {queriedPlayer.riotId}
                </p>
              </div>
              <a
                href={getChannelUrl(queriedPlayer.streamer)}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-xs font-semibold ${
                  leftPlatform === 'kick'
                    ? 'bg-[var(--kick-bg)] text-black hover:bg-[var(--kick-hover)]'
                    : 'bg-[var(--twitch-bg)]/20 text-[#c49bff] hover:bg-[var(--twitch-bg)]/35'
                }`}
              >
                Ir a {leftLabel}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
            <div className="aspect-video w-full bg-black">
              {leftPlatform === 'kick' ? (
                <iframe
                  key={`left-kick-${leftChannel}-${leftMuted}`}
                  src={getKickEmbedUrl(queriedPlayer.streamer, {
                    muted: leftMuted,
                    autoplay: true,
                  })}
                  title={`Stream de ${queriedPlayer.streamer.displayName} en Kick`}
                  allowFullScreen
                  allow="autoplay; fullscreen"
                  className="aspect-video w-full border-0"
                />
              ) : (
                hostname && (
                  <iframe
                    key={`left-twitch-${leftChannel}-${leftMuted}`}
                    src={buildTwitchEmbedUrl(leftChannel, leftMuted)}
                    title={`Twitch stream de ${queriedPlayer.streamer.displayName}`}
                    allowFullScreen
                    allow="autoplay; fullscreen"
                    className="aspect-video w-full border-0"
                  />
                )
              )}
            </div>
          </section>

          {/* Right Player */}
          <section
            aria-label={`Stream de ${participant.streamer.displayName}`}
            className={`flex flex-col overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] ${
              mobileTab === 'left' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-2">
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-bold text-[var(--text-primary)]">
                  {participant.streamer.displayName}
                </p>
                <p className="truncate font-mono text-xs text-[var(--text-muted)]">
                  {participant.champion ?? 'En partida'} · {participant.streamer.riotId}
                </p>
              </div>
              <a
                href={getChannelUrl(participant.streamer)}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-xs font-semibold ${
                  rightPlatform === 'kick'
                    ? 'bg-[var(--kick-bg)] text-black hover:bg-[var(--kick-hover)]'
                    : 'bg-[var(--twitch-bg)]/20 text-[#c49bff] hover:bg-[var(--twitch-bg)]/35'
                }`}
              >
                Ir a {rightLabel}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
            <div className="aspect-video w-full bg-black">
              {rightPlatform === 'kick' ? (
                <iframe
                  key={`right-kick-${rightChannel}-${rightMuted}`}
                  src={getKickEmbedUrl(participant.streamer, {
                    muted: rightMuted,
                    autoplay: true,
                  })}
                  title={`Stream de ${participant.streamer.displayName} en Kick`}
                  allowFullScreen
                  allow="autoplay; fullscreen"
                  className="aspect-video w-full border-0"
                />
              ) : (
                hostname && (
                  <iframe
                    key={`right-twitch-${rightChannel}-${rightMuted}`}
                    src={buildTwitchEmbedUrl(rightChannel, rightMuted)}
                    title={`Twitch stream de ${participant.streamer.displayName}`}
                    allowFullScreen
                    allow="autoplay; fullscreen"
                    className="aspect-video w-full border-0"
                  />
                )
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
