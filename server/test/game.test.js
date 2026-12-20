import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Game, GameError } from '../src/game.js';

const TV = { tv: true, playerId: null };
const as = (player) => ({ tv: false, playerId: player.id });

function makeDeck({ photos = 10, captions = 60 } = {}) {
  return {
    id: 'aaaaaaaaaaaa',
    name: 'Test deck',
    photos: Array.from({ length: photos }, (_, i) => ({ id: `p${String(i).padStart(11, '0')}`, w: 800, h: 600 })),
    captions: Array.from({ length: captions }, (_, i) => `Caption ${i}`),
    updatedAt: 0,
  };
}

function setup({ players = 3, deck = makeDeck(), settings = {}, clock } = {}) {
  const now = clock ?? (() => 1_000_000);
  const game = new Game('ABCD', { getDeck: (id) => (id === deck.id ? deck : null), deckId: deck.id, now });
  const people = Array.from({ length: players }, (_, i) => game.join(`Player ${i + 1}`));
  if (Object.keys(settings).length) game.updateSettings(TV, settings);
  return { game, deck, people };
}

const judgeOf = (game, people) => people.find((p) => p.id === game.round.judgeId);
const nonJudges = (game, people) => people.filter((p) => p.id !== game.round.judgeId);

describe('lobby', () => {
  it('makes the first player the VIP and rejects duplicate names', () => {
    const { game, people } = setup();
    assert.equal(game.vipId, people[0].id);
    assert.throws(() => game.join('player 1'), GameError);
  });

  it('needs three connected players to start', () => {
    const { game, people } = setup({ players: 2 });
    assert.match(game.startProblem(), /1 more player/);
    assert.throws(() => game.start(TV), GameError);
    game.join('Third');
    assert.equal(game.startProblem(), null);
    assert.throws(() => game.start(as(people[1])), /Only the host/);
    game.start(as(people[0]));
    assert.equal(game.phase, 'submit');
  });

  it('refuses card-only mode when the deck has too few captions', () => {
    const { game } = setup({ deck: makeDeck({ captions: 5 }), settings: { mode: 'cards' } });
    assert.match(game.startProblem(), /captions/);
  });

  it('falls back to writing when "both" has too few captions for hands', () => {
    const { game } = setup({ deck: makeDeck({ captions: 5 }), settings: { mode: 'both' } });
    game.start(TV);
    assert.equal(game.handSize, 0);
    assert.ok(game.view(game.order[0]).me.canWrite);
  });
});

describe('judge rounds', () => {
  it('deals hands, collects captions, lets the judge pick, and scores', () => {
    const { game, people } = setup({ players: 4, settings: { mode: 'cards' } });
    game.start(TV);
    for (const p of people) assert.equal(game.players.get(p.id).hand.length, 7);

    const judge = judgeOf(game, people);
    assert.throws(() => game.submit(judge.id, { card: judge.hand[0] }), /judge/);

    const [first, ...rest] = nonJudges(game, people);
    game.submit(first.id, { card: game.players.get(first.id).hand[0] });
    assert.equal(game.players.get(first.id).hand.length, 6);
    assert.throws(() => game.submit(first.id, { card: game.players.get(first.id).hand[0] }), /already/);
    assert.throws(() => game.submit(rest[0].id, { text: 'free text' }), /cards only/);

    for (const p of rest) game.submit(p.id, { card: game.players.get(p.id).hand[0] });
    assert.equal(game.phase, 'judging');

    // Owners stay hidden until the result.
    const judging = game.view();
    assert.equal(judging.round.submissions.length, 3);
    assert.equal(judging.round.submissions[0].name, undefined);

    assert.throws(() => game.pick(as(first), judging.round.submissions[0].id), /Only the judge/);
    const winner = game.round.submissions[1];
    game.pick(as(judge), winner.id);
    assert.equal(game.phase, 'result');
    assert.equal(game.players.get(winner.playerId).score, 1);
    assert.equal(game.history.length, 1);
    assert.equal(game.view().round.submissions.find((s) => s.id === winner.id).name, winner.name);

    game.next(as(judge));
    assert.equal(game.phase, 'submit');
    assert.notEqual(game.round.judgeId, judge.id, 'judge rotates');
    for (const p of people) assert.equal(game.players.get(p.id).hand.length, 7, 'hands refill');
  });

  it('lets the host pick when the judge has disconnected', () => {
    const { game, people } = setup({ players: 3, settings: { mode: 'write' } });
    game.start(TV);
    const judge = judgeOf(game, people);
    for (const p of nonJudges(game, people)) game.submit(p.id, { text: `From ${p.name}` });
    assert.throws(() => game.pick(TV, game.round.submissions[0].id), /Only the judge/);
    game.setConnected(judge.id, false);
    game.pick(TV, game.round.submissions[0].id);
    assert.equal(game.phase, 'result');
  });

  it('moves on when the last missing player disconnects', () => {
    const { game, people } = setup({ players: 4, settings: { mode: 'write' } });
    game.start(TV);
    const [a, b, c] = nonJudges(game, people);
    game.submit(a.id, { text: 'one' });
    game.submit(b.id, { text: 'two' });
    assert.equal(game.phase, 'submit');
    game.setConnected(c.id, false);
    assert.equal(game.phase, 'judging');
  });

  it('skipping a photo returns played cards', () => {
    const { game, people } = setup({ players: 3, settings: { mode: 'cards' } });
    game.start(TV);
    const [a] = nonJudges(game, people);
    const card = game.players.get(a.id).hand[0];
    const photoBefore = game.round.photo.id;
    game.submit(a.id, { card });
    game.skip(as(judgeOf(game, people)));
    assert.notEqual(game.round.photo.id, photoBefore);
    assert.ok(game.players.get(a.id).hand.includes(card));
    assert.equal(game.round.submissions.length, 0);
  });

  it('ends the game when someone reaches the target score', () => {
    const { game, people } = setup({ players: 3, settings: { mode: 'write', pointsToWin: 3 } });
    game.start(TV);
    for (let round = 0; round < 10 && game.phase !== 'gameover'; round++) {
      for (const p of nonJudges(game, people)) game.submit(p.id, { text: `${p.name} round ${round}` });
      // The judge always picks Player 1 when possible, so someone hits 3 quickly.
      const pick = game.round.submissions.find((s) => s.name === 'Player 1') ?? game.round.submissions[0];
      game.pick(as(judgeOf(game, people)), pick.id);
      game.next(TV);
    }
    assert.equal(game.phase, 'gameover');
    assert.equal(game.endReason, 'points');
    assert.ok([...game.players.values()].some((p) => p.score >= 3));
  });

  it('ends the game when photos run out', () => {
    const { game, people } = setup({ players: 3, deck: makeDeck({ photos: 2 }), settings: { mode: 'write', pointsToWin: 0 } });
    game.start(TV);
    for (let round = 0; round < 2; round++) {
      for (const p of nonJudges(game, people)) game.submit(p.id, { text: `r${round} ${p.name}` });
      game.pick(as(judgeOf(game, people)), game.round.submissions[0].id);
      game.next(TV);
    }
    assert.equal(game.phase, 'gameover');
    assert.equal(game.endReason, 'photos');
  });
});

describe('caption-first rounds', () => {
  it('shows a caption, deals photo hands, and scores the picked photo', () => {
    const { game, deck, people } = setup({ players: 4, deck: makeDeck({ photos: 40, captions: 5 }), settings: { prompt: 'caption' } });
    assert.equal(game.startProblem(), null);
    game.start(TV);
    assert.equal(game.round.photo, null);
    assert.ok(deck.captions.includes(game.round.caption));
    assert.equal(game.handSize, 6);

    const view = game.view(people[0].id);
    assert.equal(view.round.caption, game.round.caption);
    assert.equal(view.me.canWrite, false);
    assert.equal(view.me.hand.length, 6);
    assert.match(view.me.hand[0].photo.url, /^\/images\/aaaaaaaaaaaa\/p\d+\.webp$/);
    assert.equal(view.me.hand[0].text, undefined);

    const judge = judgeOf(game, people);
    const [first, ...rest] = nonJudges(game, people);
    assert.throws(() => game.submit(first.id, { text: 'words' }), /Pick one of your photos/);
    const played = game.players.get(first.id).hand[0];
    game.submit(first.id, { card: played });
    assert.throws(() => game.submit(first.id, { card: game.players.get(first.id).hand[0] }), /already played a photo/);
    for (const p of rest) game.submit(p.id, { card: game.players.get(p.id).hand[0] });
    assert.equal(game.phase, 'judging');

    const judging = game.view();
    assert.equal(judging.round.submissions.length, 3);
    assert.ok(judging.round.submissions.every((s) => s.photo && s.text === undefined && s.name === undefined));

    const winner = game.round.submissions.find((s) => s.playerId === first.id);
    game.pick(as(judge), winner.id);
    assert.equal(game.players.get(first.id).score, 1);
    assert.deepEqual(game.history[0], {
      round: 1,
      photo: game.cards[played],
      captions: [{ text: game.round.caption, name: first.name }],
    });
    assert.equal(game.view().round.submissions.find((s) => s.id === winner.id).photo.id, game.cards[played].id);

    game.next(TV);
    for (const p of people) assert.equal(game.players.get(p.id).hand.length, 6, 'photo hands refill');
  });

  it('deals everyone a fresh hand of photos every round', () => {
    const { game, people } = setup({ players: 4, deck: makeDeck({ photos: 100, captions: 10 }), settings: { prompt: 'caption' } });
    game.start(TV);
    const before = new Map(people.map((p) => [p.id, [...game.players.get(p.id).hand]]));
    for (const p of nonJudges(game, people)) game.submit(p.id, { card: game.players.get(p.id).hand[0] });
    game.pick(as(judgeOf(game, people)), game.round.submissions[0].id);
    game.next(TV);
    const seen = new Set([...before.values()].flat());
    for (const p of people) {
      const hand = game.players.get(p.id).hand;
      assert.equal(hand.length, 6);
      assert.ok(hand.every((card) => !seen.has(card)), `${p.name} got only new photos`);
    }
    assert.equal(new Set(people.flatMap((p) => game.players.get(p.id).hand)).size, 24, 'no photo dealt twice');
  });

  it('deals played photos again far less often than fresh ones', () => {
    const { game, people } = setup({ players: 3, deck: makeDeck({ photos: 60, captions: 40 }), settings: { prompt: 'caption', pointsToWin: 0, judging: 'vote' } });
    game.start(TV);
    const played = new Set();
    let dealtPlayed = 0;
    let dealtFresh = 0;
    let playedPool = 0;
    for (let round = 0; round < 12; round++) {
      if (round > 0) {
        playedPool += played.size;
        game.next(TV);
        const all = [...game.drawPile, ...game.discard, ...people.flatMap((p) => game.players.get(p.id).hand)];
        assert.equal(new Set(all).size, 60, 'every photo is in exactly one place');
        assert.equal(all.length, 60);
        for (const p of people) {
          for (const card of game.players.get(p.id).hand) {
            if (played.has(card)) dealtPlayed += 1;
            else dealtFresh += 1;
          }
        }
      }
      for (const p of people) game.submit(p.id, { card: game.players.get(p.id).hand[0] });
      for (const p of people) game.vote(p.id, game.round.submissions.find((s) => s.playerId !== p.id).id);
      for (const s of game.round.submissions) played.add(s.card);
    }
    const freshPool = 11 * 60 - playedPool;
    // 18 of 60 photos are dealt a round: a uniform deal gives every photo a 30% chance.
    assert.ok(dealtPlayed / playedPool < 0.1, `played photos dealt ${(dealtPlayed / playedPool).toFixed(2)} of the time`);
    assert.ok(dealtFresh / freshPool > 0.3, `fresh photos dealt ${(dealtFresh / freshPool).toFixed(2)} of the time`);
  });

  it('needs captions and enough photos for everyone', () => {
    const noCaptions = setup({ deck: makeDeck({ photos: 40, captions: 0 }), settings: { prompt: 'caption' } });
    assert.match(noCaptions.game.startProblem(), /no captions/);
    const fewPhotos = setup({ players: 4, deck: makeDeck({ photos: 10, captions: 5 }), settings: { prompt: 'caption' } });
    assert.match(fewPhotos.game.startProblem(), /10 photos\. 4 players need at least 15/);
  });

  it('skips to another caption and ends when captions run out', () => {
    const { game, people } = setup({ players: 3, deck: makeDeck({ photos: 30, captions: 2 }), settings: { prompt: 'caption', pointsToWin: 0 } });
    game.start(TV);
    const [a] = nonJudges(game, people);
    const card = game.players.get(a.id).hand[0];
    const before = game.round.caption;
    game.submit(a.id, { card });
    game.skip(TV);
    assert.notEqual(game.round.caption, before);
    assert.ok(game.players.get(a.id).hand.includes(card), 'played photo goes back to its owner');
    game.skip(TV);
    assert.equal(game.phase, 'gameover');
    assert.equal(game.endReason, 'captions');
  });

  it('voting on photos keeps one history entry per tied photo', () => {
    const { game, people } = setup({ players: 4, deck: makeDeck({ photos: 40, captions: 5 }), settings: { prompt: 'caption', judging: 'vote' } });
    game.start(TV);
    for (const p of people) game.submit(p.id, { card: game.players.get(p.id).hand[0] });
    const byOwner = (p) => game.round.submissions.find((s) => s.playerId === p.id).id;
    const [a, b, c, d] = people;
    assert.throws(() => game.vote(a.id, byOwner(a)), /your own photo/);
    game.vote(a.id, byOwner(b));
    game.vote(b.id, byOwner(a));
    game.vote(c.id, byOwner(a));
    game.vote(d.id, byOwner(b));
    assert.equal(game.phase, 'result');
    assert.equal(game.history.length, 2);
    assert.notEqual(game.history[0].photo.id, game.history[1].photo.id);
  });

  it('settings changed after a caption game do not reshape the old hands', () => {
    const { game, people } = setup({ players: 3, deck: makeDeck({ photos: 40, captions: 60 }), settings: { prompt: 'caption' } });
    game.start(TV);
    game.end(TV);
    game.updateSettings(TV, { prompt: 'photo' });
    assert.ok(game.view(people[0].id).me.hand.every((card) => card.photo));
    game.backToLobby(TV);
    game.start(TV);
    assert.ok(game.round.photo && game.round.caption === null);
    assert.ok(game.view(people[0].id).me.hand.every((card) => typeof card.text === 'string'));
  });
});

describe('vote rounds', () => {
  it('everyone answers, nobody votes for themselves, ties share the point', () => {
    const { game, people } = setup({ players: 4, settings: { mode: 'write', judging: 'vote' } });
    game.start(TV);
    assert.equal(game.round.judgeId, null);
    for (const p of people) game.submit(p.id, { text: `by ${p.name}` });
    assert.equal(game.phase, 'judging');

    const byOwner = (p) => game.round.submissions.find((s) => s.playerId === p.id).id;
    const [a, b, c, d] = people;
    assert.throws(() => game.vote(a.id, byOwner(a)), /your own/);
    game.vote(a.id, byOwner(b));
    game.vote(b.id, byOwner(a));
    game.vote(c.id, byOwner(a));
    game.vote(d.id, byOwner(b));
    assert.equal(game.phase, 'result');
    assert.equal(game.players.get(a.id).score, 1);
    assert.equal(game.players.get(b.id).score, 1);
    assert.equal(game.round.winners.length, 2);
  });

  it('tallies whatever votes are in when the timer runs out', () => {
    let now = 1_000_000;
    const { game, people } = setup({
      players: 3,
      settings: { mode: 'write', judging: 'vote', submitSeconds: 45 },
      clock: () => now,
    });
    game.start(TV);
    game.submit(people[0].id, { text: 'only one so far' });
    game.submit(people[1].id, { text: 'second' });
    now += 46_000;
    assert.equal(game.tick(now), true);
    assert.equal(game.phase, 'judging', 'answer timer moved to voting with what was in');
    const target = game.round.submissions.find((s) => s.playerId === people[0].id);
    game.vote(people[2].id, target.id);
    now += 46_000;
    game.tick(now);
    assert.equal(game.phase, 'result');
    assert.equal(game.players.get(people[0].id).score, 1);
  });
});

describe('players coming and going', () => {
  it('resumes by token and passes VIP on when the VIP drops', () => {
    const { game, people } = setup();
    game.setConnected(people[0].id, false);
    assert.equal(game.vipId, people[1].id);
    assert.equal(game.resume(people[0].token).id, people[0].id);
    assert.equal(game.vipId, people[1].id, 'VIP stays with whoever has it');
    assert.equal(game.resume('nope'), null);
  });

  it('deals a hand to someone who joins mid-game', () => {
    const { game } = setup({ settings: { mode: 'cards' } });
    game.start(TV);
    const late = game.join('Late');
    assert.equal(game.players.get(late.id).hand.length, game.handSize);
  });

  it('kicking removes the player and their unrevealed caption', () => {
    const { game, people } = setup({ players: 4, settings: { mode: 'write' } });
    game.start(TV);
    const [a] = nonJudges(game, people);
    game.submit(a.id, { text: 'bye' });
    game.kick(TV, a.id);
    assert.equal(game.players.has(a.id), false);
    assert.equal(game.round.submissions.length, 0);
  });

  it('never shows other players their hands', () => {
    const { game, people } = setup({ settings: { mode: 'cards' } });
    game.start(TV);
    const view = game.view(people[0].id);
    assert.equal(view.me.hand.length, 7);
    assert.equal(JSON.stringify(game.view()).includes('"hand"'), false);
    assert.equal(JSON.stringify(view).includes(people[1].token), false);
  });
});

describe('room codes', () => {
  it('never deals a code that spells something awkward', async () => {
    const { Rooms, isAwkwardCode } = await import('../src/rooms.js');
    const rooms = new Rooms({ list: () => [], get: () => null });
    for (let i = 0; i < 3000; i++) {
      const { code } = rooms.create();
      assert.match(code, /^[A-HJ-NP-Z]{4}$/);
      assert.equal(isAwkwardCode(code), false, code);
    }
    assert.equal(isAwkwardCode('JEWH'), true);
    assert.equal(isAwkwardCode('KXPD'), false);
  });
});
