import { describe, expect, it } from 'vitest';
import { getStreamerByLogin, getStreamerByRiotId } from '@/data/streamers';
import { getTwitchLogin } from '@/data/twitch-overrides';
import { resolveHandleLocally } from '../resolve';

describe('streamers & resolve', () => {
  it('falls back to login when nombre is visually empty (tadeoswar)', () => {
    const tadeo = getStreamerByLogin('tadeoswar');
    expect(tadeo).toBeDefined();
    expect(tadeo?.displayName).toBe('tadeoswar');
  });

  it('keeps readable unicode display names (ear, kuzeshizuka)', () => {
    expect(getStreamerByLogin('ear')?.displayName).toBe('ƒëär');
    expect(getStreamerByLogin('kuzeshizuka')?.displayName).toBe('⸸𝕬𝖓𝖎𝖙𝖆𝖑𝖆𝖍𝖚𝖊𝖗𝖋𝖆𝖓𝖆⸸');
  });

  it('finds streamer by riotId ignoring case and accents', () => {
    expect(getStreamerByRiotId('rey muxe#sb6')?.login).toBe('sazzlg');
    expect(getStreamerByRiotId('  perez#sb6 ')?.login).toBe('perez');
    expect(getStreamerByRiotId('Pérez#SB6')?.login).toBe('perez');
  });

  it('encodes # as %23 in riotId query', () => {
    const sazz = getStreamerByLogin('sazzlg')!;
    expect(encodeURIComponent(sazz.riotId)).toBe('Rey%20Muxe%23SB6');
  });

  it('resolves known aliases and local handles', () => {
    expect(resolveHandleLocally('ubnu')?.login).toBe('rbunu');
    expect(resolveHandleLocally('@nannini')?.login).toBe('davidnannini');
    expect(resolveHandleLocally('.falleniv')?.login).toBe('fallen_iv4');
    expect(resolveHandleLocally('Kvothe_RT')?.login).toBe('kvothert');
    expect(resolveHandleLocally('@Emarlin_lol')?.login).toBe('emarlinlol');
    expect(resolveHandleLocally('Migajita1')?.login).toBe('migajita1');
  });

  it('uses getTwitchLogin with default fallback to login', () => {
    const sazz = getStreamerByLogin('sazzlg')!;
    expect(getTwitchLogin(sazz)).toBe('sazzlg');
  });
});
