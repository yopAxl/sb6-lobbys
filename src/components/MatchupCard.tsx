'use client';

import { ExternalLink, MonitorPlay, ShieldCheck, Swords, UserX } from 'lucide-react';
import { StreamerAvatar } from '@/components/StreamerAvatar';
import {
  getChannelUrl,
  getPlatformLabel,
  getStreamPlatform,
} from '@/lib/platform';
import type { LobbyParticipant, QueriedPlayerInfo } from '@/lib/types';

interface MatchupCardProps {
  queriedPlayer: QueriedPlayerInfo;
  participant: LobbyParticipant;
  onWatch: (participant: LobbyParticipant) => void;
}

export function MatchupCard({
  queriedPlayer,
  participant,
  onWatch,
}: MatchupCardProps) {
  const isAlly = participant.team === 'ally';
  const streamer = participant.streamer;
  const queriedPlatform = getStreamPlatform(queriedPlayer.streamer);
  const queriedLabel = getPlatformLabel(queriedPlayer.streamer);
  const matePlatform = streamer ? getStreamPlatform(streamer) : null;
  const mateLabel = streamer ? getPlatformLabel(streamer) : null;

  return (
    <article
      className={`group relative flex flex-col justify-between gap-4 rounded-lg border bg-[var(--bg-surface)] p-4 transition-colors ${
        isAlly
          ? 'border-[var(--ally-border)] hover:bg-[var(--bg-elevated)]/80'
          : 'border-[var(--enemy-border)] hover:bg-[var(--bg-elevated)]/80'
      }`}
    >
      {/* Top bar: Team badge + matchup label */}
      <div className="flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-display text-xs font-bold uppercase tracking-wider ${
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
          {isAlly ? 'Aliado' : 'Enemigo'}
        </span>

        <span className="font-display text-xs font-semibold tracking-wide text-[var(--text-muted)]">
          {queriedPlayer.streamer.displayName} {isAlly ? '+' : 'vs'}{' '}
          {streamer ? streamer.displayName : `@${participant.handle}`}
        </span>
      </div>

      {/* Matchup grid: Queried Player vs/+ Other Participant */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
        {/* Left: Queried player */}
        <div className="min-w-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-base)]/70 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <StreamerAvatar streamer={queriedPlayer.streamer} size={32} />
              <p className="truncate font-display text-sm font-bold text-[var(--text-primary)]">
                {queriedPlayer.streamer.displayName}
              </p>
            </div>
            <a
              href={getChannelUrl(queriedPlayer.streamer)}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                queriedPlatform === 'kick'
                  ? 'bg-[var(--kick-bg)]/20 text-[var(--kick-bg)] hover:bg-[var(--kick-bg)]/35'
                  : 'bg-[var(--twitch-bg)]/15 text-[#c49bff] hover:bg-[var(--twitch-bg)]/30'
              }`}
              aria-label={`Abrir ${queriedLabel} de ${queriedPlayer.streamer.displayName} en nueva pestaña`}
            >
              {queriedLabel}
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
          <p className="mt-0.5 truncate font-mono text-xs text-[var(--text-muted)]">
            {queriedPlayer.riotId}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            {queriedPlayer.champion && (
              <span className="rounded bg-[var(--bg-elevated)] px-2 py-0.5 font-medium text-[var(--text-primary)]">
                {queriedPlayer.champion}
              </span>
            )}
            {queriedPlayer.rank && (
              <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                {queriedPlayer.rank}
              </span>
            )}
          </div>
        </div>

        {/* Center divider: + or VS */}
        <div className="flex items-center justify-center">
          <span
            className={`flex h-8 w-8 items-center justify-center rounded-full border font-display text-xs font-bold ${
              isAlly
                ? 'border-[var(--ally-border)] bg-[var(--ally-bg)] text-[var(--ally-fg)]'
                : 'border-[var(--enemy-border)] bg-[var(--enemy-bg)] text-[var(--enemy-fg)]'
            }`}
            aria-hidden="true"
          >
            {isAlly ? '+' : 'VS'}
          </span>
        </div>

        {/* Right: Lobby participant */}
        <div
          className={`min-w-0 rounded-md border p-3 ${
            streamer
              ? 'border-[var(--border-subtle)] bg-[var(--bg-base)]/70'
              : 'border-dashed border-[var(--border-subtle)] bg-[var(--bg-base)]/40 opacity-80'
          }`}
        >
          {streamer && mateLabel ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <StreamerAvatar streamer={streamer} size={32} />
                  <p className="truncate font-display text-sm font-bold text-[var(--text-primary)]">
                    {streamer.displayName}
                  </p>
                </div>
                <a
                  href={getChannelUrl(streamer)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                    matePlatform === 'kick'
                      ? 'bg-[var(--kick-bg)]/20 text-[var(--kick-bg)] hover:bg-[var(--kick-bg)]/35'
                      : 'bg-[var(--twitch-bg)]/15 text-[#c49bff] hover:bg-[var(--twitch-bg)]/30'
                  }`}
                  aria-label={`Abrir ${mateLabel} de ${streamer.displayName} en nueva pestaña`}
                >
                  {mateLabel}
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
              <p className="mt-0.5 truncate font-mono text-xs text-[var(--text-muted)]">
                {streamer.riotId}
              </p>
            </>
          ) : (
            <>
              <div className="flex items-center gap-1.5 text-[var(--text-muted)]">
                <UserX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <p className="truncate text-sm font-medium">Jugador sin stream</p>
              </div>
              <p className="mt-0.5 truncate font-mono text-xs text-[var(--text-muted)]">
                @{participant.handle}
              </p>
            </>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            {participant.champion && (
              <span className="rounded bg-[var(--bg-elevated)] px-2 py-0.5 font-medium text-[var(--text-primary)]">
                {participant.champion}
              </span>
            )}
            {participant.rank && (
              <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                {participant.rank}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Action footer */}
      <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)]/70 pt-3">
        <button
          type="button"
          onClick={() => streamer && onWatch(participant)}
          disabled={!streamer}
          title={
            streamer
              ? 'Ver ambos streams lado a lado'
              : 'Este jugador no tiene canal vinculado'
          }
          className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors sm:text-sm ${
            streamer
              ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] hover:bg-[var(--accent-gold-hover)]'
              : 'cursor-not-allowed border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 text-[var(--text-muted)]'
          }`}
        >
          <MonitorPlay className="h-4 w-4" aria-hidden="true" />
          Ver partida
        </button>
      </div>
    </article>
  );
}
