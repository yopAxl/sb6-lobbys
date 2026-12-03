'use client';

import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ExternalLink,
  Info,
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
import type { LiveResponse } from '@/lib/live-types';
import { MatchupCard } from '@/components/MatchupCard';
import { StreamerAvatar } from '@/components/StreamerAvatar';
import { StreamerSearch } from '@/components/StreamerSearch';
import { WatchModal } from '@/components/WatchModal';
import { ALL_STREAMERS, getStreamerByLogin } from '@/data/streamers';
import {
  getChannelName,
  getChannelUrl,
  getPlatformLabel,
  getStreamPlatform,
} from '@/lib/platform';
import type { LobbyParticipant, NormalizedLobbyResponse, Streamer } from '@/lib/types';

const RECENT_STORAGE_KEY = 'sb6_recent_streamers';
const MAX_RECENT = 6;
const QUICK_EXAMPLES = ['sazzlg', 'rbunu', 'empanadiita', 'fallen_iv4'];

const LIVE_POLL_MS = 20_000;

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
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [showOffline, setShowOffline] = useState(false);

  // Live shared scanner state
  const [live, setLive] = useState<LiveResponse | null>(null);
  const [liveLoading, setLiveLoading] = useState(true);
  const [liveNonce, setLiveNonce] = useState(0);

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

  const fetchLobby = useCallback(async (login: string, fresh = false) => {
    setLoading(true);
    setSlowColdStart(false);
    setErrorMsg(null);
    setWatchTarget(null);

    const coldStartTimer = window.setTimeout(() => {
      setSlowColdStart(true);
    }, 5000);

    try {
      const res = await fetch(
        `/api/lobby?player=${encodeURIComponent(login)}${fresh ? '&fresh=1' : ''}`,
        { cache: 'no-store' }
      );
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

  useEffect(() => {
    if (selectedLogin) return; // sin polling mientras se ve un lobby

    let cancelled = false;
    let timer: number | undefined;
    const controller = new AbortController();

    const schedule = () => {
      timer = window.setTimeout(load, LIVE_POLL_MS);
    };

    async function load() {
      if (document.hidden) {
        schedule(); // pestaña oculta: no se consulta
        return;
      }
      try {
        // OJO: sin `cache: 'no-store'`, para que el CDN de Vercel pueda servir la respuesta cacheada.
        const res = await fetch('/api/live', { signal: controller.signal });
        if (res.ok) {
          const json = (await res.json()) as LiveResponse;
          if (!cancelled) setLive(json);
        }
      } catch {
        // se ignora y se reintenta en el siguiente ciclo
      } finally {
        if (!cancelled) {
          setLiveLoading(false);
          schedule();
        }
      }
    }

    const onVisible = () => {
      if (!document.hidden) {
        window.clearTimeout(timer);
        load();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    load();

    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [selectedLogin, liveNonce]);

  const liveItems = live?.items ?? [];
  const tickRefMs = live?.lastTickAt || live?.updatedAt || null;
  const liveAgeSec =
    tickRefMs != null ? Math.max(0, Math.round((live!.serverNow - tickRefMs) / 1000)) : null;

  const { liveLol, liveOther, offlineList } = useMemo(() => {
    const platformLive = live?.platform?.live;
    if (!platformLive) {
      return { liveLol: [], liveOther: [], offlineList: [] };
    }
    const inGame = new Set(liveItems.map((i) => i.streamer.login));
    const lol: { streamer: Streamer; viewers: number; platform: 'twitch' | 'kick' }[] = [];
    const other: {
      streamer: Streamer;
      viewers: number;
      platform: 'twitch' | 'kick';
      game?: string;
    }[] = [];
    const off: Streamer[] = [];

    for (const s of ALL_STREAMERS) {
      if (inGame.has(s.login)) continue;
      const info = platformLive[s.login];
      if (info?.isLol) {
        lol.push({ streamer: s, viewers: info.viewers ?? 0, platform: info.platform });
      } else if (info) {
        other.push({
          streamer: s,
          viewers: info.viewers ?? 0,
          platform: info.platform,
          game: info.game,
        });
      } else {
        off.push(s);
      }
    }

    lol.sort((a, b) => b.viewers - a.viewers);
    other.sort((a, b) => b.viewers - a.viewers);
    return { liveLol: lol, liveOther: other, offlineList: off };
  }, [live?.platform, liveItems]);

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

      {/* Collapsible Important Notice */}
      <div className="mb-5 rounded-xl border border-[var(--accent-gold)]/30 bg-[var(--bg-surface)]/90">
        <button
          type="button"
          onClick={() => setNoticeOpen((v) => !v)}
          aria-expanded={noticeOpen}
          className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]/60 sm:text-sm"
        >
          <span className="inline-flex items-center gap-2">
            <Info className="h-4 w-4 shrink-0 text-[var(--accent-gold)]" aria-hidden="true" />
            <span>Aviso importante · Se hace lo que se puede con lo que se tiene</span>
          </span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-200 ${
              noticeOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>
        {noticeOpen && (
          <div className="border-t border-[var(--border-subtle)] px-4 py-3 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
            <p className="font-semibold text-[var(--text-primary)]">
              Se hace lo que se puede con lo que se tiene.
            </p>
            <p className="mt-1.5">
              Esta página fue hecha para la comunidad utilizando únicamente los datos públicos que el
              evento ha brindado. Pedimos una disculpa de antemano si en algún momento se satura el
              límite de peticiones hacia Riot: el escáner consulta el estado de los participantes en
              tiempo real y, cuando hay mucho tráfico, puede pausarse unos segundos para no
              sobrecargar el servidor del torneo.
            </p>
          </div>
        )}
      </div>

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
                  {live
                    ? `Verificados ${live.verifiedRecently} de ${live.total} participantes${
                        liveAgeSec !== null ? ` · actualizado hace ${liveAgeSec}s` : ''
                      } · Haz clic en una card para ver el lobby`
                    : 'Conectando con el escáner…'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLiveNonce((n) => n + 1)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent-gold)] hover:text-[var(--text-primary)]"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${liveLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Actualizar
              </button>
            </div>

            {live?.rateLimited && (
              <div className="rounded-lg border border-[var(--enemy-border)] bg-[var(--enemy-bg)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
                El bot alcanzó su límite temporal de peticiones. El escáner se pausa unos segundos y se reanuda solo.
              </div>
            )}

            {live?.disabled && (
              <div className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
                El escaneo en vivo está en pausa temporalmente. Puedes buscar un streamer arriba.
              </div>
            )}

            {liveLoading && !live ? (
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
            ) : liveItems.length === 0 ? (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-6">
                <p className="text-sm text-[var(--text-secondary)]">
                  {live && live.verifiedRecently < live.total
                    ? `El escáner sigue revisando participantes (${live.verifiedRecently}/${live.total}). Las partidas activas irán apareciendo solas.`
                    : 'No se detectaron partidas activas ahora mismo.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {liveItems.map((item) => {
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
                        <div className="flex min-w-0 items-start gap-3">
                          <StreamerAvatar streamer={item.streamer} size={40} />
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
                  onClick={() => fetchLobby(selectedLogin, true)}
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
              <div className="flex min-w-0 items-center gap-4">
                <StreamerAvatar streamer={data.player.streamer} size={56} />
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
                  {data.player.riotId} · @{getChannelName(data.player.streamer)}
                </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={getChannelUrl(data.player.streamer)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold ${
                    getStreamPlatform(data.player.streamer) === 'kick'
                      ? 'bg-[var(--kick-bg)] text-black hover:bg-[var(--kick-hover)]'
                      : 'bg-[var(--twitch-bg)] text-white hover:bg-[var(--twitch-hover)]'
                  }`}
                >
                  <Tv className="h-3.5 w-3.5" aria-hidden="true" />
                  Ir a {getPlatformLabel(data.player.streamer)}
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
                  onClick={() => selectedLogin && fetchLobby(selectedLogin, true)}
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

            {live?.platform && liveLol.length > 0 && (
              <div className="space-y-2.5 pt-2">
                <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[var(--text-primary)]">
                  <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden="true" />
                  En vivo · LoL ({liveLol.length})
                </h3>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {liveLol.map(({ streamer, viewers, platform }) => (
                    <button
                      key={streamer.login}
                      type="button"
                      onClick={() => handleSelectStreamer(streamer)}
                      className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-3 text-left transition-colors hover:border-[var(--accent-gold)]/50 hover:bg-[var(--bg-elevated)]"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <StreamerAvatar streamer={streamer} size={34} />
                        <div className="min-w-0">
                          <p className="truncate font-display text-sm font-bold text-[var(--text-primary)]">
                            {streamer.displayName}
                          </p>
                          <p className="font-mono text-[11px] text-[var(--text-muted)]">
                            {platform === 'kick' ? 'Kick' : 'Twitch'} · {viewers.toLocaleString()} viewers
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded border border-[var(--accent-gold)]/30 bg-[var(--accent-gold)]/10 px-2 py-0.5 font-mono text-[10px] text-[var(--accent-gold)]">
                        Verificando…
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {live?.platform && liveOther.length > 0 && (
              <div className="space-y-2.5 pt-2">
                <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[var(--text-secondary)]">
                  <span className="h-2 w-2 rounded-full bg-amber-400" aria-hidden="true" />
                  En vivo · Otra categoría ({liveOther.length})
                </h3>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {liveOther.map(({ streamer, viewers, platform, game }) => (
                    <button
                      key={streamer.login}
                      type="button"
                      onClick={() => handleSelectStreamer(streamer)}
                      className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-3 text-left transition-colors hover:bg-[var(--bg-elevated)]"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <StreamerAvatar streamer={streamer} size={34} />
                        <div className="min-w-0">
                          <p className="truncate font-display text-sm font-bold text-[var(--text-primary)]">
                            {streamer.displayName}
                          </p>
                          <p className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                            {platform === 'kick' ? 'Kick' : 'Twitch'}
                            {game ? ` · ${game}` : ''} · {viewers.toLocaleString()}
                          </p>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {live?.platform && offlineList.length > 0 && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setShowOffline((v) => !v)}
                  className="inline-flex items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <span>{showOffline ? 'Ocultar' : 'Mostrar'} offline ({offlineList.length})</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${showOffline ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {showOffline && (
                  <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                    {offlineList.map((streamer) => (
                      <button
                        key={streamer.login}
                        type="button"
                        onClick={() => handleSelectStreamer(streamer)}
                        className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 p-2 text-left transition-colors hover:bg-[var(--bg-elevated)]"
                      >
                        <StreamerAvatar streamer={streamer} size={28} />
                        <span className="truncate text-xs font-medium text-[var(--text-secondary)]">
                          {streamer.displayName}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Footer */}
      <footer className="mt-10 border-t border-[var(--border-subtle)] pt-4 text-center text-xs text-[var(--text-muted)]">
        <p>SoloBoom 2026 · Lobby Finder — Consulta bajo demanda · Datos en vivo del torneo #SB6</p>
        <p className="mt-1">
          <a
            href="https://www.twitch.tv/awupyun"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[var(--accent-gold)] underline-offset-2 hover:underline"
          >
            twitch.tv/awupyun
          </a>
        </p>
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
