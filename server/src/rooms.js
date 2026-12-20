import crypto from 'node:crypto';
import { Game } from './game.js';
import { secretToken } from './util.js';

// No I or O, so codes read cleanly off a TV across the room.
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
// Random letters sometimes spell something you don't want on the living-room TV.
const AWKWARD = /FUC|FUK|FCK|CUNT|CNT|TWAT|SLUT|WANK|ARSE|ANUS|ANAL|RAPE|FAG|KKK|JEW|NGR|NGG|CUM|SEX|XXX|SPAZ|DYKE|NAZ|HAG|WTF|STFU|PUSS|TWT|DCK|PNS|PRN|NUD|ASS|SHT|BTCH|PEDE|PEDA/;

export const isAwkwardCode = (code) => AWKWARD.test(code);
const EMPTY_ROOM_TTL = 30 * 60 * 1000;
const MAX_ROOM_AGE = 12 * 60 * 60 * 1000;

export const normalizeCode = (code) =>
  typeof code === 'string' && /^[A-Za-z]{4}$/.test(code.trim()) ? code.trim().toUpperCase() : null;

export class Rooms {
  constructor(decks) {
    this.decks = decks;
    this.rooms = new Map();
  }

  create() {
    let code;
    do {
      code = Array.from({ length: 4 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');
    } while (this.rooms.has(code) || isAwkwardCode(code));

    // Default to the most recently edited deck that has photos.
    const deck = this.decks.list().find((d) => d.photos.length > 0) ?? this.decks.list()[0];
    const game = new Game(code, { getDeck: (id) => this.decks.get(id), deckId: deck?.id ?? null });
    const room = { code, game, hostToken: secretToken(), createdAt: Date.now(), emptySince: null };
    this.rooms.set(code, room);
    return room;
  }

  get(code) {
    const normalized = normalizeCode(code);
    return normalized ? this.rooms.get(normalized) ?? null : null;
  }

  all() {
    return this.rooms.values();
  }

  /** Drops rooms nobody has been connected to for a while. `isOccupied(room)` checks live sockets. */
  sweep(isOccupied, now = Date.now()) {
    for (const room of this.rooms.values()) {
      if (now - room.createdAt > MAX_ROOM_AGE) {
        this.rooms.delete(room.code);
        continue;
      }
      if (isOccupied(room)) {
        room.emptySince = null;
      } else {
        room.emptySince ??= now;
        if (now - room.emptySince > EMPTY_ROOM_TTL) this.rooms.delete(room.code);
      }
    }
  }
}
