'use client';

import { useEffect, useState } from 'react';
import type { Streamer } from '@/lib/types';

let avatarPromise: Promise<Record<string, string>> | null = null;

/** Una sola petición a /api/avatars compartida por todos los componentes. */
export function useAvatars(): Record<string, string> {
  const [avatars, setAvatars] = useState<Record<string, string>>({});

  useEffect(() => {
    let alive = true;
    if (!avatarPromise) {
      avatarPromise = fetch('/api/avatars')
        .then((r) => (r.ok ? (r.json() as Promise<Record<string, string>>) : {}))
        .catch(() => ({}));
    }
    avatarPromise.then((data) => {
      if (alive) setAvatars(data);
    });
    return () => {
      alive = false;
    };
  }, []);

  return avatars;
}

interface StreamerAvatarProps {
  streamer: Pick<Streamer, 'login' | 'displayName'>;
  size?: number;
  className?: string;
}

export function StreamerAvatar({ streamer, size = 40, className = '' }: StreamerAvatarProps) {
  const avatars = useAvatars();
  const [failed, setFailed] = useState(false);
  const url = avatars[streamer.login];
  const initials = (streamer.displayName || streamer.login).slice(0, 2).toUpperCase();

  if (!url || failed) {
    return (
      <span
        aria-hidden="true"
        style={{ width: size, height: size }}
        className={`inline-flex shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] font-display text-xs font-bold text-[var(--text-secondary)] ${className}`}
      >
        {initials}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-full border border-[var(--border-strong)] object-cover ${className}`}
    />
  );
}
