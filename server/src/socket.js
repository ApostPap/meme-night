import { GameError } from './game.js';
import { safeEqual } from './util.js';

/*
 * Socket protocol. Every client event takes (payload, ack) and acks { ok, error?, ...result }.
 *
 *   tv:create      {}                    -> { code, hostToken, state }   new room, this screen hosts it
 *   tv:resume      { code, hostToken }   -> { code, state }              host screen came back
 *   tv:watch       { code }              -> { code, state }              read-only extra screen
 *   player:join    { code, name }        -> { code, playerId, token, state }
 *   player:resume  { code, token }       -> { code, playerId, state }
 *   action         { type, ...args }     -> {}                           see ACTIONS below
 *
 * The server pushes `state` (a Game view, personalised per player) after every change,
 * and `kicked` to a player who was removed by the host.
 */

const tvRoom = (code) => `tv:${code}`;
const playerRoom = (code, playerId) => `p:${code}:${playerId}`;

const ACTIONS = {
  settings: (game, actor, args) => game.updateSettings(actor, args.settings),
  start: (game, actor) => game.start(actor),
  submit: (game, actor, args) => game.submit(requirePlayer(actor), { card: args.card, text: args.text }),
  skip: (game, actor) => game.skip(actor),
  pick: (game, actor, args) => game.pick(actor, args.submissionId),
  vote: (game, actor, args) => game.vote(requirePlayer(actor), args.submissionId),
  next: (game, actor) => game.next(actor),
  end: (game, actor) => game.end(actor),
  lobby: (game, actor) => game.backToLobby(actor),
  kick: (game, actor, args) => game.kick(actor, args.playerId),
  leave: (game, actor) => game.leave(requirePlayer(actor)),
};

function requirePlayer(actor) {
  if (!actor.playerId) throw new GameError('Join the room on your phone to do that.');
  return actor.playerId;
}

export function attachSockets(io, rooms) {
  const socketCount = (name) => io.sockets.adapter.rooms.get(name)?.size ?? 0;

  const broadcast = (room) => {
    const { game, code } = room;
    io.to(tvRoom(code)).emit('state', game.view());
    for (const playerId of game.players.keys()) {
      io.to(playerRoom(code, playerId)).emit('state', game.view(playerId));
    }
  };

  io.on('connection', (socket) => {
    socket.data = { code: null, role: null, playerId: null };

    const handle = (handler) => (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        reply({ ok: true, ...(handler(payload ?? {}) ?? {}) });
      } catch (error) {
        if (!(error instanceof GameError)) console.error(error);
        reply({ ok: false, error: error instanceof GameError ? error.message : 'The game server hit an error.' });
      }
    };

    const findRoom = (code) => {
      const room = rooms.get(code);
      if (!room) throw new GameError(`There's no room ${String(code ?? '').toUpperCase()} right now. Check the code on the TV.`);
      return room;
    };

    // A socket belongs to at most one room at a time.
    const detach = () => {
      const { code, role, playerId } = socket.data;
      if (!code) return;
      const name = role === 'player' ? playerRoom(code, playerId) : tvRoom(code);
      socket.leave(name);
      socket.data = { code: null, role: null, playerId: null };
      const room = rooms.get(code);
      if (room && role === 'player' && socketCount(name) === 0) {
        room.game.setConnected(playerId, false);
        broadcast(room);
      }
    };

    const attach = (room, role, playerId = null) => {
      detach();
      socket.data = { code: room.code, role, playerId };
      socket.join(role === 'player' ? playerRoom(room.code, playerId) : tvRoom(room.code));
    };

    socket.on('tv:create', handle(() => {
      const room = rooms.create();
      attach(room, 'tv');
      return { code: room.code, hostToken: room.hostToken, state: room.game.view() };
    }));

    socket.on('tv:resume', handle(({ code, hostToken }) => {
      const room = findRoom(code);
      if (!safeEqual(hostToken, room.hostToken)) throw new GameError('This screen is not hosting that room.');
      attach(room, 'tv');
      return { code: room.code, state: room.game.view() };
    }));

    socket.on('tv:watch', handle(({ code }) => {
      const room = findRoom(code);
      attach(room, 'watch');
      return { code: room.code, state: room.game.view() };
    }));

    socket.on('player:join', handle(({ code, name }) => {
      const room = findRoom(code);
      const player = room.game.join(name);
      attach(room, 'player', player.id);
      broadcast(room);
      return { code: room.code, playerId: player.id, token: player.token, state: room.game.view(player.id) };
    }));

    socket.on('player:resume', handle(({ code, token }) => {
      const room = findRoom(code);
      const player = typeof token === 'string' ? room.game.resume(token) : null;
      if (!player) throw new GameError('Your seat in that room is gone. Join again.');
      attach(room, 'player', player.id);
      broadcast(room);
      return { code: room.code, playerId: player.id, state: room.game.view(player.id) };
    }));

    socket.on('action', handle(({ type, ...args }) => {
      const { code, role, playerId } = socket.data;
      const room = code ? rooms.get(code) : null;
      if (!room) throw new GameError('This screen is not in a room. Reload the page.');
      const action = ACTIONS[type];
      if (!action) throw new GameError(`Unknown action: ${type}.`);
      const actor = { tv: role === 'tv', playerId: role === 'player' ? playerId : null };

      action(room.game, actor, args);

      if (type === 'kick') {
        const name = playerRoom(room.code, args.playerId);
        io.to(name).emit('kicked', { message: 'The host removed you from the room.' });
        io.in(name).socketsLeave(name);
      }
      if (type === 'leave') {
        socket.leave(playerRoom(room.code, playerId));
        socket.data = { code: null, role: null, playerId: null };
      }
      broadcast(room);
      return {};
    }));

    socket.on('disconnect', () => {
      const { code, role, playerId } = socket.data;
      if (role !== 'player') return;
      const room = rooms.get(code);
      // Socket.IO has already removed this socket from its rooms; another tab may still be open.
      if (room && socketCount(playerRoom(code, playerId)) === 0) {
        room.game.setConnected(playerId, false);
        broadcast(room);
      }
    });
  });

  // Timed phases (answer and vote countdowns).
  const ticker = setInterval(() => {
    const now = Date.now();
    for (const room of rooms.all()) {
      if (room.game.tick(now)) broadcast(room);
    }
  }, 500);

  const sweeper = setInterval(() => {
    rooms.sweep((room) => {
      if (socketCount(tvRoom(room.code)) > 0) return true;
      return [...room.game.players.values()].some((p) => p.connected);
    });
  }, 60 * 1000);

  ticker.unref();
  sweeper.unref();

  return () => {
    clearInterval(ticker);
    clearInterval(sweeper);
  };
}
