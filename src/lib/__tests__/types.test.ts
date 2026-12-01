import { describe, expect, it } from 'vitest';
import { parseEndpointText } from '../types';

describe('parseEndpointText', () => {
  describe('real samples from docs/endpoint.md', () => {
    it('parses not_in_game response', () => {
      const raw = '⚪ @SazzLG (Rey Muxe#SB6 | Platino III 27 LP) NO está en partida ahora.';
      const res = parseEndpointText(raw);
      expect(res).toEqual({
        status: 'not_in_game',
        botHandle: 'SazzLG',
        riotId: 'Rey Muxe#SB6',
        rank: 'Platino III 27 LP',
        lobby: [],
      });
    });

    it('parses in_game alone response', () => {
      const raw =
        '🟢 @Emarlin_lol (EMARLINLOL#SB6 | Oro I 17 LP) jugando LeBlanc. Sin otros participantes del Soloboom en la sala.';
      const res = parseEndpointText(raw);
      expect(res).toEqual({
        status: 'in_game',
        botHandle: 'Emarlin_lol',
        riotId: 'EMARLINLOL#SB6',
        rank: 'Oro I 17 LP',
        champion: 'LeBlanc',
        lobby: [],
      });
    });

    it('parses in_game with allies', () => {
      const raw =
        '🟢 @ubnu (Bunu#SB6 | Oro I 65 LP) jugando Riven. | Aliados: @nannini [Yunara - Oro II 77 LP]';
      const res = parseEndpointText(raw);
      expect(res).toEqual({
        status: 'in_game',
        botHandle: 'ubnu',
        riotId: 'Bunu#SB6',
        rank: 'Oro I 65 LP',
        champion: 'Riven',
        lobby: [
          {
            handle: 'nannini',
            team: 'ally',
            champion: 'Yunara',
            rank: 'Oro II 77 LP',
          },
        ],
      });
    });

    it('parses in_game with enemies and leading dot handle', () => {
      const raw =
        '🟢 @.falleniv (Fallen iv4#SB6 | Oro II 57 LP) jugando Akshan. | En contra: @Migajita1 [Fizz - Oro III 77 LP]';
      const res = parseEndpointText(raw);
      expect(res).toEqual({
        status: 'in_game',
        botHandle: '.falleniv',
        riotId: 'Fallen iv4#SB6',
        rank: 'Oro II 57 LP',
        champion: 'Akshan',
        lobby: [
          {
            handle: 'Migajita1',
            team: 'enemy',
            champion: 'Fizz',
            rank: 'Oro III 77 LP',
          },
        ],
      });
    });

    it('parses not_found response (❌)', () => {
      const raw = "❌ 'noexisteestejugador999#sb6' no figura en la lista de participantes #SB6.";
      const res = parseEndpointText(raw);
      expect(res.status).toBe('not_found');
      expect(res.lobby).toEqual([]);
      expect(res.message).toContain('noexisteestejugador999#sb6');
    });

    it('parses missing parameter response (Uso:)', () => {
      const raw = 'Uso: escribe el <@Streamer o RiotID> después del comando.';
      const res = parseEndpointText(raw);
      expect(res.status).toBe('error');
      expect(res.lobby).toEqual([]);
      expect(res.message).toBe(raw);
    });
  });

  describe('synthetic edge cases', () => {
    it('parses champion with dot (Dr. Mundo) when alone', () => {
      const raw =
        '🟢 @SazzLG (Rey Muxe#SB6 | Platino III 27 LP) jugando Dr. Mundo. Sin otros participantes del Soloboom en la sala.';
      const res = parseEndpointText(raw);
      expect(res.status).toBe('in_game');
      expect(res.champion).toBe('Dr. Mundo');
      expect(res.lobby).toEqual([]);
    });

    it('parses champion with dot (Dr. Mundo) when followed by allies', () => {
      const raw =
        '🟢 @SazzLG (Rey Muxe#SB6 | Platino III 27 LP) jugando Dr. Mundo. | Aliados: @nannini [Yunara - Oro II 77 LP]';
      const res = parseEndpointText(raw);
      expect(res.status).toBe('in_game');
      expect(res.champion).toBe('Dr. Mundo');
      expect(res.lobby).toHaveLength(1);
    });

    it('parses champions with spaces and special symbols (Nunu & Willump, K\'Sante, Bel\'Veth)', () => {
      const nunu = parseEndpointText(
        '🟢 @a (A#SB6 | Oro I 10 LP) jugando Nunu & Willump. Sin otros participantes del Soloboom en la sala.'
      );
      expect(nunu.champion).toBe('Nunu & Willump');

      const ksante = parseEndpointText(
        "🟢 @a (A#SB6 | Oro I 10 LP) jugando K'Sante. | En contra: @b [Bel'Veth - Diamante IV 0 LP]"
      );
      expect(ksante.champion).toBe("K'Sante");
      expect(ksante.lobby[0]).toEqual({
        handle: 'b',
        team: 'enemy',
        champion: "Bel'Veth",
        rank: 'Diamante IV 0 LP',
      });
    });

    it('parses multiple allies separated by comma', () => {
      const raw =
        '🟢 @SazzLG (Rey Muxe#SB6 | Platino III 27 LP) jugando Jinx. | Aliados: @a [Ahri - Oro I 10 LP], @b [Zed - Plata II 5 LP]';
      const res = parseEndpointText(raw);
      expect(res.lobby).toEqual([
        { handle: 'a', team: 'ally', champion: 'Ahri', rank: 'Oro I 10 LP' },
        { handle: 'b', team: 'ally', champion: 'Zed', rank: 'Plata II 5 LP' },
      ]);
    });

    it('parses allies and enemies together in both orders', () => {
      const raw1 =
        '🟢 @SazzLG (Rey Muxe#SB6 | Platino III 27 LP) jugando Lux. | Aliados: @a [Ahri - Oro I 10 LP] | En contra: @b [Zed - Plata II 5 LP]';
      const res1 = parseEndpointText(raw1);
      expect(res1.lobby).toEqual([
        { handle: 'a', team: 'ally', champion: 'Ahri', rank: 'Oro I 10 LP' },
        { handle: 'b', team: 'enemy', champion: 'Zed', rank: 'Plata II 5 LP' },
      ]);

      const raw2 =
        '🟢 @SazzLG (Rey Muxe#SB6 | Platino III 27 LP) jugando Lux. | En contra: @b [Zed - Plata II 5 LP] | Aliados: @a [Ahri - Oro I 10 LP]';
      const res2 = parseEndpointText(raw2);
      expect(res2.lobby).toEqual([
        { handle: 'b', team: 'enemy', champion: 'Zed', rank: 'Plata II 5 LP' },
        { handle: 'a', team: 'ally', champion: 'Ahri', rank: 'Oro I 10 LP' },
      ]);
    });

    it('parses handles with leading dot and underscores', () => {
      const raw =
        '🟢 @.fallen_iv4 (Fallen iv4#SB6 | Oro II 57 LP) jugando Akshan. | Aliados: @Emarlin_lol [LeBlanc - Oro I 17 LP], @.otro_mas [Thresh - Oro IV 0 LP]';
      const res = parseEndpointText(raw);
      expect(res.botHandle).toBe('.fallen_iv4');
      expect(res.lobby.map((p) => p.handle)).toEqual(['Emarlin_lol', '.otro_mas']);
    });

    it('handles empty text and HTML error pages safely', () => {
      expect(parseEndpointText('').status).toBe('error');
      expect(parseEndpointText('   \n  ').status).toBe('error');

      const html1 = parseEndpointText('<!DOCTYPE html><html><body>502 Bad Gateway</body></html>');
      expect(html1.status).toBe('error');
      expect(html1.message).toBe('El servidor del torneo no respondió bien.');

      const html2 = parseEndpointText('<html><head><title>Error</title></head></html>');
      expect(html2.status).toBe('error');
      expect(html2.message).toBe('El servidor del torneo no respondió bien.');
    });

    it('handles ranks without LP or different rank formats without throwing', () => {
      const raw =
        '🟢 @SazzLG (Rey Muxe#SB6 | Master 450 LP) jugando Ahri. | En contra: @faker_latam [Azir - Challenger]';
      const res = parseEndpointText(raw);
      expect(res.status).toBe('in_game');
      expect(res.rank).toBe('Master 450 LP');
      expect(res.lobby[0]).toEqual({
        handle: 'faker_latam',
        team: 'enemy',
        champion: 'Azir',
        rank: 'Challenger',
      });
    });

    it('degrades gracefully to error on unrecognized text without throwing', () => {
      const raw = 'Unexpected upstream maintenance message';
      const res = parseEndpointText(raw);
      expect(res.status).toBe('error');
      expect(res.lobby).toEqual([]);
      expect(res.message).toContain('Unexpected upstream maintenance message');
    });
  });
});
