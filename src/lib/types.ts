/**
 * Core types for SoloBoom 2026 Lobby Finder.
 * Isolates the external text-based bot endpoint format from the rest of the app.
 */

export interface Streamer {
  /** Twitch channel login (lowercase key from STREAMERS dictionary). Used for URLs and embeds. */
  login: string;
  /** Display name from STREAMERS (may contain unusual unicode or invisible chars). */
  nombre: string;
  /** Safe display name that falls back to `login` if `nombre` is empty or visually blank. */
  displayName: string;
  /** Full Riot ID including tag (e.g. "Rey Muxe#SB6"). */
  riotId: string;
}

export type LobbyTeam = 'ally' | 'enemy';

export type LobbyStatus = 'in_game' | 'not_in_game' | 'not_found' | 'error';

export interface LobbyParticipant {
  /** Handle returned by the bot without leading '@' (e.g. "Migajita1", "nannini"). */
  handle: string;
  /** Team relative to the queried player. */
  team: LobbyTeam;
  /** Champion name parsed from "[Champion - Rank]". */
  champion?: string;
  /** SoloQ rank parsed from "[Champion - Rank]". */
  rank?: string;
  /** Matched streamer from STREAMERS, if resolved. */
  streamer?: Streamer;
}

export interface QueriedPlayerInfo {
  /** Handle returned by the bot without leading '@'. */
  handle?: string;
  /** Riot ID returned by the bot (or requested Riot ID). */
  riotId: string;
  /** SoloQ rank (e.g. "Platino III 27 LP"). */
  rank?: string;
  /** Current champion if in game (e.g. "Akshan"). */
  champion?: string;
  /** Matched streamer from STREAMERS. */
  streamer: Streamer;
}

export interface NormalizedLobbyResponse {
  player: QueriedPlayerInfo;
  status: LobbyStatus;
  lobby: LobbyParticipant[];
  /** Human-readable message for not_in_game, not_found, or error states. */
  message?: string;
  /** ISO timestamp when this response was fetched from the upstream endpoint. */
  fetchedAt: string;
  /** Whether the response was served from server memory cache. */
  cached?: boolean;
}

export interface EndpointParseResult {
  status: LobbyStatus;
  botHandle?: string;
  riotId?: string;
  rank?: string;
  champion?: string;
  lobby: Omit<LobbyParticipant, 'streamer'>[];
  message?: string;
}

/**
 * Normalizes a raw text response from `https://bot-soloboom.onrender.com/check?player=...`
 * into a structured `EndpointParseResult`.
 *
 * Observed patterns:
 * - Not in game: `⚪ @SazzLG (Rey Muxe#SB6 | Platino III 27 LP) NO está en partida ahora.`
 * - In game (alone): `🟢 @Emarlin_lol (EMARLINLOL#SB6 | Oro I 17 LP) jugando LeBlanc. Sin otros participantes del Soloboom en la sala.`
 * - In game (with mates): `🟢 @.falleniv (Fallen iv4#SB6 | Oro II 57 LP) jugando Akshan. | En contra: @Migajita1 [Fizz - Oro III 77 LP]`
 * - Not in SB6 list: `❌ 'foo#sb6' no figura en la lista de participantes #SB6.`
 * - Missing param: `Uso: escribe el <@Streamer o RiotID> después del comando.`
 */
export function parseEndpointText(rawText: string): EndpointParseResult {
  const text = rawText.trim();

  if (!text) {
    return {
      status: 'error',
      lobby: [],
      message: 'El servidor devolvió una respuesta vacía.',
    };
  }

  if (text.startsWith('<') || /<html|<!doctype/i.test(text)) {
    return {
      status: 'error',
      lobby: [],
      message: 'El servidor del torneo no respondió bien.',
    };
  }

  if (text.startsWith('❌')) {
    return {
      status: 'not_found',
      lobby: [],
      message: text.replace(/^❌\s*/, ''),
    };
  }

  if (text.startsWith('⚠️')) {
    return {
      status: 'error',
      lobby: [],
      message: text.replace(/^⚠️\s*/, ''),
    };
  }

  if (text.startsWith('Uso:')) {
    return {
      status: 'error',
      lobby: [],
      message: text,
    };
  }

  // Not in game: ⚪ @handle (RiotID | Rank) NO está en partida ahora.
  const notInGameMatch = text.match(
    /^⚪\s*@([^\s(]+)\s*\(([^|]+?)\s*\|\s*([^)]+?)\)\s*NO está en partida ahora\.?$/i
  );
  if (notInGameMatch) {
    return {
      status: 'not_in_game',
      botHandle: notInGameMatch[1].trim(),
      riotId: notInGameMatch[2].trim(),
      rank: notInGameMatch[3].trim(),
      lobby: [],
    };
  }

  // In game: 🟢 @handle (RiotID | Rank) jugando Champion. <rest>
  const inGameMatch = text.match(
    /^🟢\s*@([^\s(]+)\s*\(([^|]+?)\s*\|\s*([^)]+?)\)\s*jugando\s+(.+?)\.\s*(?=\||Sin otros|$)(.*)$/i
  );
  if (inGameMatch) {
    const botHandle = inGameMatch[1].trim();
    const riotId = inGameMatch[2].trim();
    const rank = inGameMatch[3].trim();
    const champion = inGameMatch[4].trim();
    const rest = inGameMatch[5].trim();

    const lobby: Omit<LobbyParticipant, 'streamer'>[] = [];

    if (rest && !/Sin otros participantes del Soloboom/i.test(rest)) {
      // Split by '|' into segments like "Aliados: ..." or "En contra: ..."
      const segments = rest
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);

      for (const segment of segments) {
        let team: LobbyTeam | null = null;
        let listText = '';

        const allyMatch = segment.match(/^Aliados?\s*:\s*(.+)$/i);
        const enemyMatch = segment.match(/^En contra\s*:\s*(.+)$/i);

        if (allyMatch) {
          team = 'ally';
          listText = allyMatch[1];
        } else if (enemyMatch) {
          team = 'enemy';
          listText = enemyMatch[1];
        }

        if (team && listText) {
          // Match each "@handle [Champion - Rank]" entry (handles comma-separated entries)
          const entryRegex = /@([^\s\[]+)\s*\[([^\]]+)\]/g;
          let entry: RegExpExecArray | null;
          while ((entry = entryRegex.exec(listText)) !== null) {
            const handle = entry[1].trim();
            const bracketContent = entry[2].trim();
            const dashIdx = bracketContent.lastIndexOf(' - ');
            const mateChampion =
              dashIdx !== -1 ? bracketContent.slice(0, dashIdx).trim() : bracketContent;
            const mateRank =
              dashIdx !== -1 ? bracketContent.slice(dashIdx + 3).trim() : undefined;

            lobby.push({
              handle,
              team,
              champion: mateChampion || undefined,
              rank: mateRank || undefined,
            });
          }
        }
      }
    }

    return {
      status: 'in_game',
      botHandle,
      riotId,
      rank,
      champion,
      lobby,
    };
  }

  return {
    status: 'error',
    lobby: [],
    message: `Formato de respuesta no reconocido: ${text.slice(0, 140)}`,
  };
}
