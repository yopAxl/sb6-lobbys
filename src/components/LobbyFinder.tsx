'use client';

import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ExternalLink,
  Radio,
  RefreshCw,
  Share2,
  ShieldCheck,
  Swords,
  Tv,
  Users,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FeedItem, FeedResponse } from '@/app/api/feed/route';
import { MatchupCard } from '@/components/MatchupCard';
import { StreamerSearch } from '@/components/StreamerSearch';
import { WatchModal } from '@/components/WatchModal';
import { ALL_STREAMERS, getStreamerByLogin } from '@/data/streamers';
import { getTwitchLogin } from '@/data/twitch-overrides';
import type { LobbyParticipant, NormalizedLobbyResponse, Streamer } from '@/lib/types';

const RECENT_STORAGE_KEY = 'sb6_recent_streamers';
const MAX_RECENT = 6;
const QUICK_EXAMPLES = ['sazzlg', 'rbunu', 'empanadiita', 'fallen_iv4'];

function formatMatesList(mates: string[]): string {
  if (mates.length === 0) return '';
  if (mates.length === 1) return mates[0];
  if (mates.length === 2) return `${mates[0]} y ${mates[1]}`;
  return `${mates.slice(0, -1).join(', ')} y ${mates[mates.length - 1]}`;
}

interface LobbyFinderProps {
  initialLogin?: string | null;
}

export function LobbyFinder({ initialLogin = null }: LobbyFinderProps) {
  const router = useRouter();
  const [selectedLogin, setSelectedLogin] = useState<string | null>(initialLogin);
  const [recentLogins, setRecentLogins] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [slowColdStart, setSlowColdStart] = useState(false);
  const [data, setData] = useState<NormalizedLobbyResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [secondsAgo, setSecondsAgo] = useState<number>(0);
  const [watchTarget, setWatchTarget] = useState<LobbyParticipant | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Batched live feed state (12 streamers per batch, abortable on search)
  const [feedItems, setFeedItems] = useState<FeedItem[]>([]);
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedLoadingMore, setFeedLoadingMore] = useState(false);
  const [feedNextOffset, setFeedNextOffset] = useState(0);
  const [feedHasMore, setFeedHasMore] = useState(true);
  const [feedScanned, setFeedScanned] = useState(0);
  const [feedRateLimited, setFeedRateLimited] = useState(false);
  const feedAbortRef = useRef<AbortController | null>(null);

  // Load recent searches from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setRecentLogins(parsed.filter((item): item is string => typeof item === 'string'));
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const pushRecent = useCallback((login: string) => {
    setRecentLogins((prev) => {
      const next = [login, ...prev.filter((l) => l !== login)].slice(0, MAX_RECENT);
      try {
        localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const clearRecent = useCallback(() => {
    setRecentLogins([]);
    try {
      localStorage.removeItem(RECENT_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const fetchLobby = useCallback(async (login: string) => {
    setLoading(true);
    setSlowColdStart(false);
    setErrorMsg(null);
    setWatchTarget(null);

    const coldStartTimer = window.setTimeout(() => {
      setSlowColdStart(true);
    }, 5000);

    try {
      const res = await fetch(`/api/lobby?player=${encodeURIComponent(login)}`, {
        cache: 'no-store',
      });
      const json = await res.json();

      if (!res.ok && !json.status) {
        setData(null);
        setErrorMsg(json.error || 'No se pudo consultar el lobby.');
        return;
      }

      const normalized = json as NormalizedLobbyResponse;
      if (normalized.status === 'error' || normalized.status === 'not_found') {
        setData(normalized);
        setErrorMsg(normalized.message || 'No se pudo obtener la partida.');
        return;
      }

      setData(normalized);
      setSecondsAgo(0);
    } catch {
      setData(null);
      setErrorMsg('Error de red al conectar con el servidor. Reintenta en unos segundos.');
    } finally {
      window.clearTimeout(coldStartTimer);
      setLoading(false);
      setSlowColdStart(false);
    }
  }, []);

  const fetchFeedBatch = useCallback(
    async (offset = 0, append = false, forceRefresh = false) => {
      feedAbortRef.current?.abort();
      const controller = new AbortController();
      feedAbortRef.current = controller;

      if (append) {
        setFeedLoadingMore(true);
      } else {
        setFeedLoading(true);
      }
      setFeedRateLimited(false);

      try {
        const params = new URLSearchParams({
          offset: String(offset),
          limit: '12',
        });
        if (forceRefresh) params.set('refresh', '1');
        if (append && feedItems.length > 0) {
          const tracked = new Set<string>();
          for (const item of feedItems) {
            tracked.add(item.streamer.login);
            for (const m of item.matesLogins ?? []) tracked.add(m);
          }
          if (tracked.size > 0) {
            params.set('skip', Array.from(tracked).join(','));
          }
        }

        const res = await fetch(`/api/feed?${params.toString()}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) return;
        const json = (await res.json()) as FeedResponse;

        setFeedItems((prev) => {
          const merged = append ? [...prev, ...json.items] : json.items;
          const unique = new Map<string, FeedItem>();
          for (const item of merged) {
            unique.set(item.streamer.login, item);
          }
          return Array.from(unique.values()).sort((a, b) => b.lobbyCount - a.lobbyCount);
        });
        setFeedNextOffset(json.nextOffset);
        setFeedHasMore(json.hasMore);
        setFeedScanned((prev) => (append ? prev + json.scanned : json.scanned));
        setFeedRateLimited(json.rateLimited);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
      } finally {
        setFeedLoading(false);
        setFeedLoadingMore(false);
      }
    },
    []
  );

  // Load first batch when on home screen
  useEffect(() => {
    if (!selectedLogin && feedScanned === 0 && !feedLoading) {
      fetchFeedBatch(0, false, false);
    }
  }, [selectedLogin, feedScanned, feedLoading, fetchFeedBatch]);

  // Progressively auto-chain next 12-player batch with rate-limit pacing
  useEffect(() => {
    if (
      selectedLogin ||
      feedScanned === 0 ||
      !feedHasMore ||
      feedLoading ||
      feedLoadingMore
    ) {
      return;
    }

    // If 429 happened, wait 65s for Riot's 2-minute window to reset;
    // every 48 players wait 20s; otherwise wait 5s between batches.
    const delayMs = feedRateLimited
      ? 65_000
      : feedScanned % 48 === 0
        ? 20_000
        : 5_000;

    const timer = window.setTimeout(() => {
      fetchFeedBatch(feedNextOffset, true, false);
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [
    selectedLogin,
    feedScanned,
    feedHasMore,
    feedLoading,
    feedLoadingMore,
    feedRateLimited,
    feedNextOffset,
    fetchFeedBatch,
  ]);

  // Fetch when selectedLogin changes
  useEffect(() => {
    if (selectedLogin) {
      fetchLobby(selectedLogin);
      pushRecent(selectedLogin);
    } else {
      setData(null);
      setErrorMsg(null);
    }
  }, [selectedLogin, fetchLobby, pushRecent]);

  // Live "actualizado hace Xs" ticker
  useEffect(() => {
    if (!data?.fetchedAt) return;
    const updateTicker = () => {
      const diff = Math.max(0, Math.floor((Date.now() - Date.parse(data.fetchedAt)) / 1000));
      setSecondsAgo(diff);
    };
    updateTicker();
    const interval = window.setInterval(updateTicker, 1000);
    return () => window.clearInterval(interval);
  }, [data?.fetchedAt]);

  function handleSelectStreamer(streamer: Streamer) {
    feedAbortRef.current?.abort();
    setSelectedLogin(streamer.login);
    router.replace(`/?player=${encodeURIComponent(streamer.login)}`, { scroll: false });
  }

  function handleGoHome() {
    setSelectedLogin(null);
    setData(null);
    setErrorMsg(null);
    setWatchTarget(null);
    router.replace('/', { scroll: false });
  }

  async function handleCopyShareUrl() {
    if (!selectedLogin) return;
    const shareUrl = `${window.location.origin}/p/${encodeURIComponent(selectedLogin)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard error
    }
  }

  const allies = useMemo(
    () => (data?.lobby ?? []).filter((p) => p.team === 'ally'),
    [data?.lobby]
  );
  const enemies = useMemo(
    () => (data?.lobby ?? []).filter((p) => p.team === 'enemy'),
    [data?.lobby]
  );

  const selectedStreamer = selectedLogin ? getStreamerByLogin(selectedLogin) : undefined;
  const quickStreamers = useMemo(
    () =>
      QUICK_EXAMPLES.map((l) => getStreamerByLogin(l)).filter((s): s is Streamer => Boolean(s)),
    []
  );

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-4 py-6 sm:px-6 sm:py-8">
      {/* Header */}
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-5">
        <button
          type="button"
          onClick={handleGoHome}
          className="flex items-center gap-3 text-left transition-opacity hover:opacity-90"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/10 font-display text-sm font-bold text-[var(--accent-gold)]">
            SB6
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
              SoloBoom 2026 <span className="text-[var(--accent-gold)]">· Lobby Finder</span>
            </h1>
            <p className="text-xs text-[var(--text-secondary)] sm:text-sm">
              {ALL_STREAMERS.length} participantes registrados · Región LA1
            </p>
          </div>
        </button>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1 font-mono text-xs text-[var(--text-secondary)]">
          <Radio className="h-3.5 w-3.5 text-[var(--ally-fg)]" aria-hidden="true" />
          Consulta en vivo
        </span>
      </header>

      {/* Search */}
      <section aria-label="Buscador de streamers" className="mb-6">
        <StreamerSearch
          selectedLogin={selectedLogin}
          recentLogins={recentLogins}
          onSelect={handleSelectStreamer}
          onClearRecent={clearRecent}
        />
      </section>

      {/* Live status region */}
      <main className="flex-1" aria-live="polite">
        {selectedLogin && (
          <div className="mb-4">
            <button
              type="button"
              onClick={handleGoHome}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-gold)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Volver al inicio
            </button>
          </div>
        )}

        {/* Home Screen: Batched Live Feed (when no streamer is selected) */}
        {!selectedLogin && !loading && (
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)] sm:text-xl">
                  Partidas activas ahora
                </h2>
                <p className="text-xs text-[var(--text-secondary)] sm:text-sm">
                  {feedScanned > 0
                    ? `Revisados ${feedScanned} de ${ALL_STREAMERS.length} participantes · Haz clic en una card para ver el lobby`
                    : 'Revisando primer bloque de participantes…'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => fetchFeedBatch(0, false, true)}
                disabled={feedLoading}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent-gold)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${feedLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Actualizar
              </button>
            </div>

            {feedRateLimited && (
              <div className="rounded-lg border border-[var(--enemy-border)] bg-[var(--enemy-bg)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
                El bot alcanzó el límite temporal de peticiones (429). Espera unos segundos antes de cargar el siguiente bloque.
              </div>
            )}

            {feedLoading ? (
              <div className="space-y-4">
                <div className="flex flex-col gap-2 rounded-xl border border-[var(--accent-gold)]/30 bg-[var(--bg-surface)] p-5">
                  <div className="flex items-center gap-3">
                    <RefreshCw
                      className="h-5 w-5 animate-spin text-[var(--accent-gold)]"
                      aria-hidden="true"
                    />
                    <p className="font-display text-base font-bold text-[var(--text-primary)]">
                      Cargando, esto puede tardar un poco…
                    </p>
                  </div>
                  <p className="animate-pulse pl-8 font-mono text-xs text-[var(--accent-gold)]">
                    Evitando denegación de tráfico…
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="h-28 animate-pulse rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70"
                    />
                  ))}
                </div>
              </div>
            ) : feedItems.length === 0 ? (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-6">
                <p className="text-sm text-[var(--text-secondary)]">
                  No se detectaron partidas activas en este bloque. Puedes cargar el siguiente bloque o buscar un streamer arriba.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {feedItems.map((item) => {
                  const hasMates = item.lobbyCount > 0;
                  return (
                    <button
                      key={item.streamer.login}
                      type="button"
                      onClick={() => handleSelectStreamer(item.streamer)}
                      className={`flex flex-col justify-between gap-3 rounded-lg border p-4 text-left transition-colors ${
                        hasMates
                          ? 'border-[var(--accent-gold)]/50 bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 hover:bg-[var(--bg-elevated)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-display text-base font-bold text-[var(--text-primary)]">
                            {item.streamer.displayName}{' '}
                            <span className="font-sans text-sm font-normal text-[var(--text-secondary)]">
                              {hasMates
                                ? `está con ${formatMatesList(item.mates)}`
                                : 'está en partida (sin otros SB6)'}
                            </span>
                          </p>
                          <p className="mt-1 font-mono text-xs text-[var(--text-muted)]">
                            {item.streamer.riotId}
                            {item.champion ? ` · ${item.champion}` : ''}
                            {item.rank ? ` · ${item.rank}` : ''}
                          </p>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                            hasMates
                              ? 'border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                              : 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                          }`}
                        >
                          <Users className="h-3 w-3" aria-hidden="true" />
                          {item.lobbyCount}
                        </span>
                      </div>

                      {hasMates && (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          {item.enemiesCount > 0 && (
                            <span className="inline-flex items-center gap-1 rounded border border-[var(--enemy-border)] bg-[var(--enemy-bg)] px-2 py-0.5 font-medium text-[var(--enemy-fg)]">
                              <Swords className="h-3 w-3" aria-hidden="true" />
                              {item.enemiesCount}{' '}
                              {item.enemiesCount === 1 ? 'enemigo' : 'enemigos'}
                            </span>
                          )}
                          {item.alliesCount > 0 && (
                            <span className="inline-flex items-center gap-1 rounded border border-[var(--ally-border)] bg-[var(--ally-bg)] px-2 py-0.5 font-medium text-[var(--ally-fg)]">
                              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                              {item.alliesCount} {item.alliesCount === 1 ? 'aliado' : 'aliados'}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {feedHasMore && !feedLoading && (
              <div className="flex flex-col items-center gap-2 pt-1">
                {feedLoadingMore ? (
                  <p className="inline-flex items-center gap-2 font-mono text-xs text-[var(--accent-gold)]">
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Cargando siguiente bloque (evitando denegación de tráfico)…
                  </p>
                ) : (
                  <div className="flex flex-col items-center gap-1.5">
                    <p className="font-mono text-[11px] text-[var(--text-muted)]">
                      {feedRateLimited
                        ? 'Enfriamiento de 65s para que se reinicie la ventana de Riot…'
                        : feedScanned % 48 === 0
                          ? 'Pausa de enfriamiento (20s) para no superar el límite de Riot…'
                          : 'Siguiente bloque en 5s…'}
                    </p>
                    <button
                      type="button"
                      onClick={() => fetchFeedBatch(feedNextOffset, true, false)}
                      className="inline-flex items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-gold)]"
                    >
                      {feedRateLimited ? 'Reanudar carga' : 'Cargar ahora (12 más)'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Loading State */}
        {loading && (
          <section className="space-y-4">
            <div className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="flex items-center gap-3">
                <RefreshCw
                  className="h-5 w-5 animate-spin text-[var(--accent-gold)]"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    Consultando partida de {selectedStreamer?.displayName ?? selectedLogin}…
                  </p>
                  {slowColdStart && (
                    <p className="mt-0.5 text-xs text-[var(--accent-gold)]">
                      Despertando el servidor del torneo… puede tardar hasta 30–60 s la primera vez.
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="h-44 animate-pulse rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-4"
                />
              ))}
            </div>
          </section>
        )}

        {/* Error State */}
        {!loading && errorMsg && (
          <section className="rounded-xl border border-[var(--enemy-border)] bg-[var(--enemy-bg)] p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <AlertTriangle
                  className="mt-0.5 h-5 w-5 shrink-0 text-[var(--enemy-fg)]"
                  aria-hidden="true"
                />
                <div>
                  <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                    No pudimos consultar a {selectedStreamer?.displayName ?? selectedLogin}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">{errorMsg}</p>
                </div>
              </div>
              {selectedLogin && (
                <button
                  type="button"
                  onClick={() => fetchLobby(selectedLogin)}
                  className="inline-flex shrink-0 items-center gap-2 rounded-md bg-[var(--accent-gold)] px-4 py-2 text-sm font-semibold text-[var(--accent-gold-fg)] hover:bg-[var(--accent-gold-hover)]"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Reintentar
                </button>
              )}
            </div>
          </section>
        )}

        {/* Results (in_game or not_in_game) */}
        {!loading && !errorMsg && data && (
          <section className="space-y-6">
            {/* Queried Player Banner */}
            <div className="flex flex-col gap-4 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold ${
                      data.status === 'in_game'
                        ? 'border-[var(--ally-border)] bg-[var(--ally-bg)] text-[var(--ally-fg)]'
                        : 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        data.status === 'in_game' ? 'bg-[var(--ally-fg)]' : 'bg-[var(--text-muted)]'
                      }`}
                    />
                    {data.status === 'in_game' ? 'EN PARTIDA' : 'FUERA DE PARTIDA'}
                  </span>
                  {data.player.rank && (
                    <span className="font-mono text-xs text-[var(--text-secondary)]">
                      {data.player.rank}
                    </span>
                  )}
                  {data.player.champion && (
                    <span className="rounded bg-[var(--accent-gold)]/15 px-2 py-0.5 text-xs font-semibold text-[var(--accent-gold)]">
                      {data.player.champion}
                    </span>
                  )}
                </div>

                <h2 className="truncate font-display text-xl font-bold text-[var(--text-primary)] sm:text-2xl">
                  {data.player.streamer.displayName}
                </h2>
                <p className="truncate font-mono text-xs text-[var(--text-muted)]">
                  {data.player.riotId} · @{getTwitchLogin(data.player.streamer)}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={`https://www.twitch.tv/${encodeURIComponent(getTwitchLogin(data.player.streamer))}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--twitch-bg)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--twitch-hover)]"
                >
                  <Tv className="h-3.5 w-3.5" aria-hidden="true" />
                  Ir a Twitch
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>

                <button
                  type="button"
                  onClick={handleCopyShareUrl}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-gold)]"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[var(--ally-fg)]" aria-hidden="true" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Compartir
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => selectedLogin && fetchLobby(selectedLogin)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-base)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Actualizado hace {secondsAgo}s</span>
                </button>
              </div>
            </div>

            {/* Not in game message */}
            {data.status === 'not_in_game' && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-6 text-center">
                <p className="text-sm text-[var(--text-secondary)]">
                  <strong className="text-[var(--text-primary)]">
                    {data.player.streamer.displayName}
                  </strong>{' '}
                  no está en partida ahora mismo. Puedes refrescar en unos segundos cuando entre a sala.
                </p>
              </div>
            )}

            {/* In game, no other SB6 participants */}
            {data.status === 'in_game' && data.lobby.length === 0 && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-6 text-center">
                <p className="text-sm text-[var(--text-secondary)]">
                  <strong className="text-[var(--text-primary)]">
                    {data.player.streamer.displayName}
                  </strong>{' '}
                  está jugando <strong className="text-[var(--text-primary)]">{data.player.champion}</strong>, pero no comparte sala con otros participantes de SoloBoom en este momento.
                </p>
              </div>
            )}

            {/* Enemies Section */}
            {enemies.length > 0 && (
              <section aria-labelledby="enemies-heading" className="space-y-3">
                <div className="flex items-center gap-2">
                  <Swords className="h-4 w-4 text-[var(--enemy-fg)]" aria-hidden="true" />
                  <h3
                    id="enemies-heading"
                    className="font-display text-sm font-bold uppercase tracking-wider text-[var(--enemy-fg)]"
                  >
                    Enemigos en sala ({enemies.length})
                  </h3>
                </div>
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {enemies.map((participant, idx) => (
                    <MatchupCard
                      key={`enemy-${participant.handle}-${idx}`}
                      queriedPlayer={data.player}
                      participant={participant}
                      onWatch={setWatchTarget}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Allies Section */}
            {allies.length > 0 && (
              <section aria-labelledby="allies-heading" className="space-y-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[var(--ally-fg)]" aria-hidden="true" />
                  <h3
                    id="allies-heading"
                    className="font-display text-sm font-bold uppercase tracking-wider text-[var(--ally-fg)]"
                  >
                    Aliados en sala ({allies.length})
                  </h3>
                </div>
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {allies.map((participant, idx) => (
                    <MatchupCard
                      key={`ally-${participant.handle}-${idx}`}
                      queriedPlayer={data.player}
                      participant={participant}
                      onWatch={setWatchTarget}
                    />
                  ))}
                </div>
              </section>
            )}
          </section>
        )}
      </main>

      {/* Footer */}
      <footer className="mt-10 border-t border-[var(--border-subtle)] pt-4 text-center text-xs text-[var(--text-muted)]">
        SoloBoom 2026 · Lobby Finder — Consulta bajo demanda · Datos en vivo del torneo #SB6
      </footer>

      {/* Lazy-mounted Watch Mode Modal */}
      {watchTarget && data && (
        <WatchModal
          queriedPlayer={data.player}
          participant={watchTarget}
          onClose={() => setWatchTarget(null)}
        />
      )}
    </div>
  );
}
