'use client';

import { Command } from 'cmdk';
import { Clock, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ALL_STREAMERS, getStreamerByLogin, normalizeText } from '@/data/streamers';
import type { Streamer } from '@/lib/types';

interface StreamerSearchProps {
  selectedLogin: string | null;
  recentLogins: string[];
  onSelect: (streamer: Streamer) => void;
  onClearRecent?: () => void;
}

function getInitials(name: string): string {
  const clean = name.replace(/[^a-zA-Z0-9\u00C0-\u024F]/g, '');
  return (clean.slice(0, 2) || name.slice(0, 2) || 'SB').toUpperCase();
}

export function StreamerSearch({
  selectedLogin,
  recentLogins,
  onSelect,
  onClearRecent,
}: StreamerSearchProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(24);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Global `/` shortcut to focus search
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) {
        return;
      }
      e.preventDefault();
      inputRef.current?.focus();
      setOpen(true);
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    function handlePointerDown(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  const filtered = useMemo(() => {
    const q = normalizeText(query);
    if (!q) {
      return ALL_STREAMERS;
    }

    const scored: { streamer: Streamer; score: number }[] = [];
    for (const s of ALL_STREAMERS) {
      const loginN = normalizeText(s.login);
      const nameN = normalizeText(s.displayName);
      const riotN = normalizeText(s.riotId);

      if (loginN === q || riotN === q || nameN === q) {
        scored.push({ streamer: s, score: 0 });
      } else if (loginN.startsWith(q) || nameN.startsWith(q) || riotN.startsWith(q)) {
        scored.push({ streamer: s, score: 1 });
      } else if (loginN.includes(q) || nameN.includes(q) || riotN.includes(q)) {
        scored.push({ streamer: s, score: 2 });
      }
    }

    scored.sort((a, b) => a.score - b.score || a.streamer.displayName.localeCompare(b.streamer.displayName));
    return scored.map((item) => item.streamer);
  }, [query]);

  const visibleStreamers = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount]
  );

  function handleListScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 48) {
      setVisibleCount((prev) => Math.min(prev + 24, filtered.length));
    }
  }

  const recentStreamers = useMemo(
    () =>
      recentLogins
        .map((login) => getStreamerByLogin(login))
        .filter((s): s is Streamer => Boolean(s)),
    [recentLogins]
  );

  function handlePick(streamer: Streamer) {
    setQuery('');
    setOpen(false);
    inputRef.current?.blur();
    onSelect(streamer);
  }

  return (
    <div ref={containerRef} className="relative w-full">
      <Command
        shouldFilter={false}
        className="relative rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-lg transition-colors focus-within:border-[var(--accent-gold)]"
      >
        <div className="flex items-center gap-3 px-3.5 py-2.5 sm:px-4 sm:py-3">
          <Search
            className="h-5 w-5 shrink-0 text-[var(--accent-gold)]"
            aria-hidden="true"
          />
          <Command.Input
            ref={inputRef}
            value={query}
            onValueChange={(val) => {
              setQuery(val);
              setVisibleCount(24);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setOpen(false);
                inputRef.current?.blur();
              }
            }}
            placeholder="Buscar streamer por Riot ID, nombre o canal de Twitch..."
            aria-label="Buscar streamer por Riot ID, nombre o canal de Twitch"
            className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none sm:text-base"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Limpiar búsqueda"
              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <kbd
              aria-hidden="true"
              className="hidden shrink-0 rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-xs text-[var(--text-secondary)] sm:inline-block"
            >
              /
            </kbd>
          )}
        </div>

        {open && (
          <Command.List
            onScroll={handleListScroll}
            aria-label="Resultados de streamers"
            className="absolute left-0 right-0 top-[calc(100%+6px)] z-40 max-h-80 overflow-y-auto rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1.5 shadow-2xl"
          >
            {visibleStreamers.length === 0 ? (
              <div className="px-3 py-6 text-center text-sm text-[var(--text-secondary)]">
                No se encontró ningún participante con &ldquo;{query}&rdquo;.
              </div>
            ) : (
              <>
                {visibleStreamers.map((streamer) => {
                  const isSelected = streamer.login === selectedLogin;
                  return (
                    <Command.Item
                      key={streamer.login}
                      value={`${streamer.login} ${streamer.displayName} ${streamer.riotId}`}
                      onSelect={() => handlePick(streamer)}
                      className="flex cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 text-left transition-colors aria-selected:bg-[var(--bg-elevated)] hover:bg-[var(--bg-elevated)]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          aria-hidden="true"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-base)] font-display text-xs font-bold text-[var(--accent-gold)]"
                        >
                          {getInitials(streamer.displayName)}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-medium text-[var(--text-primary)]">
                              {streamer.displayName}
                            </span>
                            {isSelected && (
                              <span className="rounded bg-[var(--accent-gold)]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-gold)]">
                                ACTIVO
                              </span>
                            )}
                          </div>
                          <p className="truncate font-mono text-xs text-[var(--text-muted)]">
                            @{streamer.login}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded border border-[var(--border-subtle)] bg-[var(--bg-base)] px-2 py-0.5 font-mono text-xs text-[var(--text-secondary)]">
                        {streamer.riotId}
                      </span>
                    </Command.Item>
                  );
                })}
                <div className="border-t border-[var(--border-subtle)]/70 px-3 py-1.5 text-center font-mono text-[11px] text-[var(--text-muted)]">
                  Mostrando {visibleStreamers.length} de {filtered.length} participantes
                  {visibleStreamers.length < filtered.length ? ' · Desliza para ver más' : ''}
                </div>
              </>
            )}
          </Command.List>
        )}
      </Command>

      {recentStreamers.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)]">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            Recientes:
          </span>
          {recentStreamers.map((s) => {
            const active = s.login === selectedLogin;
            return (
              <button
                key={s.login}
                type="button"
                onClick={() => onSelect(s)}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                {s.displayName}
              </button>
            );
          })}
          {onClearRecent && (
            <button
              type="button"
              onClick={onClearRecent}
              className="ml-1 text-xs text-[var(--text-muted)] underline-offset-2 hover:text-[var(--text-secondary)] hover:underline"
            >
              Limpiar
            </button>
          )}
        </div>
      )}
    </div>
  );
}
