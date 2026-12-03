import { learnHandle } from '@/lib/resolve';
import type {
    EndpointParseResult,
    LobbyParticipant,
    NormalizedLobbyResponse,
    Streamer,
} from '@/lib/types';

/**
 * Grafo de sala (room).
 *
 * Una sola consulta al bot devuelve TODA la sala de SoloBoom de una partida:
 * el jugador consultado + sus aliados + sus enemigos. Con eso se conoce la
 * partida completa, así que la guardamos como "sala" con dos lados (A/B) y
 * derivamos la vista de CUALQUIER miembro invirtiendo aliado/enemigo.
 *
 *   Consultado: lolcasti (lado A)
 *   Aliados:    kerrizzz (A)
 *   Enemigos:   kid (B), kendalvz (B)
 *
 *   Vista de kid  -> aliado: kendalvz | enemigos: lolcasti, kerrizzz
 */

export type RoomSide = 'A' | 'B';

export interface RoomMember {
    /** Handle del bot sin '@'. */
    handle: string;
    /** 'A' = mismo equipo que el jugador consultado, 'B' = equipo contrario. */
    side: RoomSide;
    champion?: string;
    rank?: string;
    /** Undefined si el handle no se pudo resolver a un streamer. */
    streamer?: Streamer;
}

export interface Room {
    members: RoomMember[];
    /** Momento (ms epoch) en que el bot confirmó esta sala. */
    observedAt: number;
}

/** Una sala confirmada hace menos de esto se considera vigente. */
export const ROOM_TTL_MS = 60_000;
const MAX_INDEXED = 400;

// login -> sala vigente en la que está ese streamer.
// Nota: en Vercel es por instancia (ver sección "Siguiente paso" en CAMBIOS.md).
const roomByLogin = new Map<string, Room>();

function prune(now: number) {
    if (roomByLogin.size < MAX_INDEXED) return;
    for (const [login, room] of roomByLogin) {
        if (now - room.observedAt > ROOM_TTL_MS) roomByLogin.delete(login);
    }
}

/** Construye la sala a partir de UNA respuesta `in_game` del bot. */
export function buildRoom(
    source: Streamer,
    parsed: EndpointParseResult,
    lobby: LobbyParticipant[]
): Room {
    // Aprendemos gratis el handle real del consultado (sirve de alias en otras salas).
    if (parsed.botHandle) learnHandle(parsed.botHandle, source);

    const sourceMember: RoomMember = {
        handle: parsed.botHandle ?? source.login,
        side: 'A',
        champion: parsed.champion,
        rank: parsed.rank,
        streamer: source,
    };

    const mates = lobby.map(
        (p): RoomMember => ({
            handle: p.handle,
            side: p.team === 'ally' ? 'A' : 'B',
            champion: p.champion,
            rank: p.rank,
            streamer: p.streamer,
        })
    );

    return { members: [sourceMember, ...mates], observedAt: Date.now() };
}

/** Indexa la sala bajo el login de cada miembro resuelto. */
export function putRoom(room: Room): void {
    prune(Date.now());
    for (const member of room.members) {
        if (!member.streamer) continue;
        const existing = roomByLogin.get(member.streamer.login);
        if (existing && existing.observedAt > room.observedAt) continue; // ya hay una más nueva
        roomByLogin.set(member.streamer.login, room);
    }
}

export function getRoom(login: string, now = Date.now()): Room | undefined {
    const room = roomByLogin.get(login);
    if (!room) return undefined;
    if (now - room.observedAt > ROOM_TTL_MS) {
        roomByLogin.delete(login);
        return undefined;
    }
    return room;
}

/** Llamar cuando el bot confirma que el streamer NO está en partida. */
export function forgetLogin(login: string): void {
    roomByLogin.delete(login);
}

/** Lobby (aliados/enemigos) desde la perspectiva de `me`. */
export function lobbyFor(room: Room, me: RoomMember): LobbyParticipant[] {
    return room.members
        .filter((m) => m !== me)
        .map(
            (m): LobbyParticipant => ({
                handle: m.handle,
                team: m.side === me.side ? 'ally' : 'enemy',
                champion: m.champion,
                rank: m.rank,
                streamer: m.streamer,
            })
        );
}

/**
 * Respuesta completa de /api/lobby para `login`, sintetizada desde una sala
 * ya conocida (0 peticiones al bot). `fetchedAt` es el momento real en que el
 * bot confirmó la sala, así "Actualizado hace Xs" es honesto.
 */
/** Respuesta de /api/lobby para `login`, sintetizada desde una sala (0 peticiones al bot). */
export function lobbyResponseFromRoom(room: Room, login: string): NormalizedLobbyResponse | null {
    const me = room.members.find((m) => m.streamer?.login === login);
    if (!me?.streamer) return null;

    return {
        player: {
            handle: me.handle,
            riotId: me.streamer.riotId,
            rank: me.rank,
            champion: me.champion,
            streamer: me.streamer,
        },
        status: 'in_game',
        lobby: lobbyFor(room, me),
        fetchedAt: new Date(room.observedAt).toISOString(),
        cached: true,
    };
}

export function getLobbyFromRoom(login: string): NormalizedLobbyResponse | null {
    const room = getRoom(login);
    return room ? lobbyResponseFromRoom(room, login) : null;
}
