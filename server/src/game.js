import crypto from 'node:crypto';
import { deckSummary, photoUrl, CAPTION_MAX } from './decks.js';
import { cleanText, secretToken, shuffle } from './util.js';

/** A rule violation the player should see, e.g. "You're the judge this round." */
export class GameError extends Error {}

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 12;
export const NAME_MAX = 16;
export const HAND_SIZE = 7;
export const PHOTO_HAND_SIZE = 6;
const MIN_HAND = 3;
const VOTE_SECONDS = 45;
// Caption-first deals favour photos nobody has played yet. Each time a photo is played on the TV its chance of being
// dealt again is multiplied by PLAYED_WEIGHT; each time it sits in a hand unplayed, by HELD_WEIGHT.
const PLAYED_WEIGHT = 0.02;
const HELD_WEIGHT = 0.9;

export const SETTING_OPTIONS = {
  // What each round shows: a photo everyone captions, or a caption everyone answers with a photo from their hand.
  prompt: ['photo', 'caption'],
  mode: ['cards', 'write', 'both'],
  judging: ['judge', 'vote'],
  pointsToWin: [3, 5, 7, 10, 0],
  submitSeconds: [0, 30, 45, 60, 90, 120],
};

export const DEFAULT_SETTINGS = {
  deckId: null,
  prompt: 'photo',
  mode: 'both',
  judging: 'judge',
  pointsToWin: 5,
  submitSeconds: 0,
};

const COLORS = [
  '#FFD000', '#FF4FA3', '#38E0A6', '#FF8A3D', '#7FD6FF', '#C59BFF',
  '#FF6B6B', '#B7F35A', '#FFB3D9', '#5CF2E8', '#FFE08A', '#A5B4FF',
];

const shortId = () => crypto.randomBytes(4).toString('hex');

/**
 * One room's game. Pure state: no sockets, no timers. The socket layer calls the
 * action methods, then broadcasts `view()`. `tick(now)` advances timed phases.
 *
 * Phases: lobby -> submit -> judging -> result -> (submit ... ) -> gameover -> lobby
 *
 * Two ways to play, fixed for a game when it starts (`promptKind`):
 *   'photo'    each round shows a photo; players play caption cards (or write their own)
 *   'caption'  each round shows a caption; players play a photo from a hand of photos
 * Either way, `prompts` is the pile the round's prompt comes from, `cards` is what hands are dealt
 * from, and hands, the draw pile and the discard pile hold indexes into `cards`.
 *
 * An `actor` is `{ tv: boolean, playerId: string | null }`: who is asking.
 */
export class Game {
  constructor(code, { getDeck, now = Date.now, deckId = null } = {}) {
    this.code = code;
    this.getDeck = getDeck ?? (() => null);
    this.now = now;
    this.phase = 'lobby';
    this.settings = { ...DEFAULT_SETTINGS, deckId };
    this.players = new Map();
    this.order = [];
    this.vipId = null;
    this.round = null;
    this.roundNumber = 0;
    this.lastJudgeId = null;
    this.handSize = 0;
    this.promptKind = 'photo';
    this.prompts = [];
    this.cards = [];
    this.drawPile = [];
    this.discard = [];
    this.history = [];
    this.endReason = null;
    this.lastActivity = now();
    // Photo id -> { held, played }. Kept for the room's life, so "Play again" also favours photos not seen tonight.
    this.photoStats = new Map();
  }

  // ---------------------------------------------------------------- players

  join(rawName) {
    const name = cleanText(rawName, NAME_MAX);
    if (!name) throw new GameError('Enter a name to join.');
    const taken = [...this.players.values()].some((p) => p.name.toLowerCase() === name.toLowerCase());
    if (taken) throw new GameError(`Someone called ${name} is already here. Pick another name.`);
    if (this.players.size >= MAX_PLAYERS) throw new GameError(`This room is full (${MAX_PLAYERS} players).`);

    const usedColors = new Set([...this.players.values()].map((p) => p.color));
    const player = {
      id: shortId(),
      token: secretToken(),
      name,
      color: COLORS.find((c) => !usedColors.has(c)) ?? COLORS[this.order.length % COLORS.length],
      connected: true,
      score: 0,
      hand: [],
    };
    this.players.set(player.id, player);
    this.order.push(player.id);
    if (!this.players.get(this.vipId)?.connected) this.vipId = player.id;
    if (this.phase !== 'lobby' && this.phase !== 'gameover') this.#refill(player);
    this.#touch();
    return player;
  }

  /** Re-attaches a returning player by their secret token. */
  resume(token) {
    const player = [...this.players.values()].find((p) => p.token === token);
    if (!player) return null;
    player.connected = true;
    if (!this.players.get(this.vipId)?.connected) this.vipId = player.id;
    this.#touch();
    return player;
  }

  setConnected(playerId, connected) {
    const player = this.players.get(playerId);
    if (!player || player.connected === connected) return;
    player.connected = connected;
    if (!connected && this.vipId === playerId) this.#reassignVip();
    if (connected && !this.players.get(this.vipId)?.connected) this.vipId = playerId;
    this.#checkProgress();
  }

  leave(playerId) {
    this.#removePlayer(playerId);
  }

  kick(actor, playerId) {
    this.#requireHost(actor);
    if (!this.players.has(playerId)) throw new GameError('That player already left.');
    this.#removePlayer(playerId);
  }

  // --------------------------------------------------------------- settings

  updateSettings(actor, patch = {}) {
    this.#requireHost(actor);
    if (this.phase !== 'lobby' && this.phase !== 'gameover') {
      throw new GameError('Settings can only change between games.');
    }
    for (const [key, value] of Object.entries(patch)) {
      if (key === 'deckId') {
        if (!this.getDeck(value)) throw new GameError('That deck no longer exists.');
        this.settings.deckId = value;
      } else if (SETTING_OPTIONS[key]?.includes(value)) {
        this.settings[key] = value;
      } else {
        throw new GameError(`Unknown setting: ${key}.`);
      }
    }
    this.#touch();
  }

  // ------------------------------------------------------------------ flow

  start(actor) {
    this.#requireHost(actor);
    const problem = this.startProblem();
    if (problem) throw new GameError(problem);

    const deck = this.getDeck(this.settings.deckId);
    const photos = deck.photos.map((p) => ({ id: p.id, url: photoUrl(deck.id, p.id), w: p.w, h: p.h }));
    this.promptKind = this.settings.prompt;
    this.handSize = this.#handSizeFor(deck);
    if (this.promptKind === 'caption') {
      this.prompts = shuffle([...deck.captions]);
      this.cards = photos;
    } else {
      this.prompts = shuffle(photos);
      this.cards = [...deck.captions];
    }
    this.drawPile = this.handSize > 0 ? shuffle(this.cards.map((_, index) => index)) : [];
    this.discard = [];
    this.history = [];
    this.roundNumber = 0;
    this.lastJudgeId = null;
    this.endReason = null;
    for (const player of this.players.values()) {
      player.score = 0;
      player.hand = [];
    }
    this.#startRound();
  }

  /** Why the game can't start yet, or null when it can. */
  startProblem() {
    if (this.phase !== 'lobby' && this.phase !== 'gameover') return 'The game is already running.';
    const deck = this.settings.deckId ? this.getDeck(this.settings.deckId) : null;
    if (!deck) return 'Choose a deck to play with.';
    if (deck.photos.length === 0) return `${deck.name} has no photos yet. Add some on the decks page.`;
    const captionFirst = this.settings.prompt === 'caption';
    if (captionFirst && deck.captions.length === 0) {
      return `${deck.name} has no captions yet. Add some on the decks page, or start each round with a photo.`;
    }
    const connected = this.#connected().length;
    if (connected < MIN_PLAYERS) {
      const missing = MIN_PLAYERS - connected;
      return `Waiting for ${missing} more player${missing === 1 ? '' : 's'} to join.`;
    }
    const needed = MIN_HAND * this.players.size + this.players.size - 1;
    if (captionFirst && this.#handSizeFor(deck) < MIN_HAND) {
      return `${deck.name} has ${deck.photos.length} photos. ${this.players.size} players need at least ${needed} to each hold a hand of photos.`;
    }
    if (!captionFirst && this.settings.mode === 'cards' && this.#handSizeFor(deck) < MIN_HAND) {
      return `${deck.name} has ${deck.captions.length} captions. ${this.players.size} players need at least ${needed}, or switch captions to "Write your own".`;
    }
    return null;
  }

  submit(playerId, { card = null, text = null } = {}) {
    const player = this.#requirePlayer(playerId);
    const word = this.#cardWord();
    if (this.phase !== 'submit') throw new GameError("Time's up for this round.");
    if (this.round.judgeId === playerId) throw new GameError("You're the judge this round.");
    if (this.round.submissions.some((s) => s.playerId === playerId)) {
      throw new GameError(`You already played a ${word} this round.`);
    }

    let entry;
    if (card !== null && card !== undefined) {
      const index = player.hand.indexOf(Number(card));
      if (index === -1) throw new GameError("That card isn't in your hand any more.");
      const [cardIndex] = player.hand.splice(index, 1);
      entry =
        this.promptKind === 'caption'
          ? { photo: this.cards[cardIndex], text: null, card: cardIndex }
          : { text: this.cards[cardIndex], card: cardIndex };
    } else {
      if (!this.#canWrite()) {
        throw new GameError(this.promptKind === 'caption' ? 'Pick one of your photos.' : 'This game uses caption cards only.');
      }
      const clean = cleanText(text, CAPTION_MAX);
      if (!clean) throw new GameError('Write a caption first.');
      entry = { text: clean, card: null };
    }

    this.round.submissions.push({ id: shortId(), playerId, name: player.name, ...entry });
    this.#touch();
    this.#checkProgress();
  }

  /** Swaps the round's photo (or caption) for a new one. Played cards go back to their owners. */
  skip(actor) {
    if (this.phase !== 'submit') {
      throw new GameError(
        this.promptKind === 'caption'
          ? 'You can only skip a caption before the photos are revealed.'
          : 'You can only skip a photo before the captions are revealed.',
      );
    }
    this.#requireHostOrJudge(actor);
    this.#returnPlayedCards();
    const prompt = this.prompts.pop();
    if (prompt === undefined) return this.#endGame(this.#outOfPrompts());
    Object.assign(this.round, this.#promptFields(prompt));
    this.round.submissions = [];
    this.round.deadline = this.#deadline(this.settings.submitSeconds);
    this.#touch();
  }

  pick(actor, submissionId) {
    if (this.phase !== 'judging' || this.settings.judging !== 'judge') {
      throw new GameError('There is nothing to pick right now.');
    }
    const judge = this.players.get(this.round.judgeId);
    const isJudge = actor.playerId != null && actor.playerId === this.round.judgeId;
    const judgeGone = !judge || !judge.connected;
    if (!isJudge && !(judgeGone && this.#isHost(actor))) {
      throw new GameError('Only the judge can pick the winner.');
    }
    if (!this.round.submissions.some((s) => s.id === submissionId)) {
      throw new GameError(`That ${this.#cardWord()} is no longer in play.`);
    }
    this.#finishRound([submissionId]);
  }

  vote(playerId, submissionId) {
    this.#requirePlayer(playerId);
    if (this.phase !== 'judging' || this.settings.judging !== 'vote') throw new GameError('Voting is closed.');
    const submission = this.round.submissions.find((s) => s.id === submissionId);
    if (!submission) throw new GameError(`That ${this.#cardWord()} is no longer in play.`);
    if (submission.playerId === playerId) throw new GameError(`You can't vote for your own ${this.#cardWord()}.`);
    if (this.round.votes.has(playerId)) throw new GameError('You already voted this round.');
    this.round.votes.set(playerId, submissionId);
    this.#touch();
    this.#checkProgress();
  }

  next(actor) {
    if (this.phase !== 'result') throw new GameError('Finish this round first.');
    this.#requireHostOrJudge(actor);
    const target = this.settings.pointsToWin;
    if (target > 0 && [...this.players.values()].some((p) => p.score >= target)) {
      return this.#endGame('points');
    }
    this.#startRound();
  }

  end(actor) {
    this.#requireHost(actor);
    if (this.phase === 'lobby' || this.phase === 'gameover') throw new GameError('No game is running.');
    if (this.phase === 'submit') this.#returnPlayedCards();
    this.#endGame('ended');
  }

  backToLobby(actor) {
    this.#requireHost(actor);
    if (this.phase !== 'gameover') throw new GameError('Finish the game first.');
    this.phase = 'lobby';
    this.round = null;
    this.#touch();
  }

  /** Advances timed phases. Returns true when something changed. */
  tick(now = this.now()) {
    const deadline = this.round?.deadline;
    if (!deadline || now < deadline) return false;
    if (this.phase === 'submit') {
      if (this.round.submissions.length > 0) this.#toJudging();
      else this.round.deadline = null; // nobody answered: wait for the host to skip or for a caption
      return true;
    }
    if (this.phase === 'judging' && this.settings.judging === 'vote') {
      this.#tally();
      return true;
    }
    this.round.deadline = null;
    return true;
  }

  // ------------------------------------------------------------------ view

  /** What a screen is allowed to see. Pass a player id to include their hand. */
  view(playerId = null) {
    const { phase, round } = this;
    const reveal = round && (phase === 'judging' || phase === 'result');
    const submittedBy = new Set(round ? round.submissions.map((s) => s.playerId) : []);
    const voteCounts = new Map();
    if (round) {
      for (const id of round.votes.values()) voteCounts.set(id, (voteCounts.get(id) ?? 0) + 1);
    }
    const deck = this.settings.deckId ? this.getDeck(this.settings.deckId) : null;

    const view = {
      code: this.code,
      phase,
      serverNow: this.now(),
      settings: { ...this.settings },
      handSize: this.handSize,
      deck: deck ? deckSummary(deck) : null,
      vipId: this.vipId,
      startProblem: phase === 'lobby' || phase === 'gameover' ? this.startProblem() : null,
      players: this.order.map((id) => {
        const p = this.players.get(id);
        return {
          id,
          name: p.name,
          color: p.color,
          score: p.score,
          connected: p.connected,
          submitted: phase === 'submit' && submittedBy.has(id),
          voted: phase === 'judging' && round.votes.has(id),
        };
      }),
      round: round && {
        number: this.roundNumber,
        photo: round.photo,
        caption: round.caption,
        judgeId: round.judgeId,
        deadline: round.deadline,
        submittedCount: round.submissions.length,
        waitingOn:
          phase === 'submit' ? this.#expectedSubmitters().filter((p) => !submittedBy.has(p.id)).length : 0,
        votesIn: round.votes.size,
        votersExpected: phase === 'judging' ? this.#eligibleVoters().length : 0,
        submissions: reveal
          ? round.submissions.map((s) => {
              const card = s.photo ? { id: s.id, photo: s.photo } : { id: s.id, text: s.text };
              return phase === 'result'
                ? { ...card, playerId: s.playerId, name: s.name, votes: voteCounts.get(s.id) ?? 0 }
                : card;
            })
          : [],
        winners: phase === 'result' ? round.winners : [],
      },
      promptsLeft: this.prompts.length,
      history: this.history,
      endReason: this.endReason,
      me: null,
    };

    const me = playerId ? this.players.get(playerId) : null;
    if (me) {
      view.me = {
        id: me.id,
        name: me.name,
        isVip: this.vipId === me.id,
        isJudge: round?.judgeId === me.id,
        hand: me.hand.map((card) =>
          this.promptKind === 'caption' ? { card, photo: this.cards[card] } : { card, text: this.cards[card] },
        ),
        submissionId: round?.submissions.find((s) => s.playerId === me.id)?.id ?? null,
        votedFor: round?.votes.get(me.id) ?? null,
        canWrite: this.#canWrite(),
      };
    }
    return view;
  }

  // -------------------------------------------------------------- internals

  #startRound() {
    const prompt = this.prompts.pop();
    if (prompt === undefined) return this.#endGame(this.#outOfPrompts());
    this.roundNumber += 1;
    if (this.promptKind === 'caption') this.#redealPhotos();
    for (const player of this.players.values()) this.#refill(player);
    const judgeId = this.settings.judging === 'judge' ? this.#nextJudge() : null;
    this.lastJudgeId = judgeId;
    this.round = {
      ...this.#promptFields(prompt),
      judgeId,
      submissions: [],
      votes: new Map(),
      winners: [],
      deadline: this.#deadline(this.settings.submitSeconds),
    };
    this.phase = 'submit';
    this.#touch();
  }

  #toJudging() {
    this.round.submissions = shuffle(this.round.submissions); // reveal order hides who played what
    this.phase = 'judging';
    const voting = this.settings.judging === 'vote';
    this.round.deadline = voting && this.settings.submitSeconds > 0 ? this.#deadline(VOTE_SECONDS) : null;
    if (voting && this.round.submissions.length === 1) this.#finishRound([this.round.submissions[0].id]);
  }

  #tally() {
    const counts = new Map();
    for (const id of this.round.votes.values()) counts.set(id, (counts.get(id) ?? 0) + 1);
    const top = Math.max(0, ...counts.values());
    const winners = top > 0 ? [...counts].filter(([, n]) => n === top).map(([id]) => id) : [];
    this.#finishRound(winners);
  }

  #finishRound(winnerIds) {
    const round = this.round;
    round.winners = winnerIds;
    round.deadline = null;
    const winning = round.submissions.filter((s) => winnerIds.includes(s.id));
    for (const submission of winning) {
      const player = this.players.get(submission.playerId);
      if (player) player.score += 1;
    }
    for (const submission of round.submissions) {
      if (submission.card !== null) this.discard.push(submission.card);
    }
    if (round.caption !== null) {
      for (const s of round.submissions) this.#photoStat(s.photo.id).played += 1;
      // Caption first: every winning photo is its own meme with the round's caption.
      for (const s of winning) {
        this.history.push({ round: this.roundNumber, photo: s.photo, captions: [{ text: round.caption, name: s.name }] });
      }
    } else if (winning.length > 0) {
      this.history.push({
        round: this.roundNumber,
        photo: round.photo,
        captions: winning.map((s) => ({ text: s.text, name: s.name })),
      });
    }
    this.phase = 'result';
    this.#touch();
  }

  #endGame(reason) {
    this.phase = 'gameover';
    this.endReason = reason;
    this.round = null;
    this.#touch();
  }

  #checkProgress() {
    if (this.phase === 'submit') {
      const submitted = new Set(this.round.submissions.map((s) => s.playerId));
      const expected = this.#expectedSubmitters();
      if (submitted.size > 0 && expected.every((p) => submitted.has(p.id))) this.#toJudging();
    } else if (this.phase === 'judging' && this.settings.judging === 'vote') {
      const voters = this.#eligibleVoters();
      if (voters.every((p) => this.round.votes.has(p.id))) this.#tally();
    }
  }

  /** Connected players who still owe a caption: everyone but the judge, if they have a way to answer. */
  #expectedSubmitters() {
    const canWrite = this.#canWrite();
    return this.#connected().filter(
      (p) => p.id !== this.round.judgeId && (canWrite || p.hand.length > 0),
    );
  }

  /** Connected players who have at least one caption that isn't theirs to vote for. */
  #eligibleVoters() {
    return this.#connected().filter((p) => this.round.submissions.some((s) => s.playerId !== p.id));
  }

  #nextJudge() {
    const connected = this.order.filter((id) => this.players.get(id)?.connected);
    if (connected.length === 0) return null;
    if (!this.lastJudgeId) return connected[crypto.randomInt(connected.length)];
    const start = this.order.indexOf(this.lastJudgeId); // -1 if they left: start from the top
    for (let step = 1; step <= this.order.length; step++) {
      const id = this.order[(start + step + this.order.length) % this.order.length];
      if (this.players.get(id)?.connected) return id;
    }
    return connected[0];
  }

  #handSizeFor(deck) {
    const players = Math.max(this.players.size, 1);
    // Room for every hand plus one round of refills before the discard pile is reshuffled.
    const fit = (count, max) => Math.min(max, Math.max(0, Math.floor((count - (players - 1)) / players)));
    if (this.settings.prompt === 'caption') return fit(deck.photos.length, PHOTO_HAND_SIZE);
    if (this.settings.mode === 'write') return 0;
    const size = fit(deck.captions.length, HAND_SIZE);
    if (this.settings.mode === 'both' && size < MIN_HAND) return 0;
    return size;
  }

  #canWrite() {
    return this.promptKind !== 'caption' && this.settings.mode !== 'cards';
  }

  /** What players hold and play: captions, or photos when each round starts with a caption. */
  #cardWord() {
    return this.promptKind === 'caption' ? 'photo' : 'caption';
  }

  #promptFields(prompt) {
    return this.promptKind === 'caption' ? { photo: null, caption: prompt } : { photo: prompt, caption: null };
  }

  #outOfPrompts() {
    return this.promptKind === 'caption' ? 'captions' : 'photos';
  }

  #refill(player) {
    while (player.hand.length < this.handSize) {
      if (this.drawPile.length === 0) {
        if (this.discard.length === 0) return;
        this.drawPile = shuffle(this.discard);
        this.discard = [];
      }
      player.hand.push(this.drawPile.pop());
    }
  }

  /**
   * Caption-first: everyone gets a fresh hand every round, so nobody stares at the same photos all game. Last round's
   * unplayed hands sit this deal out (discard pile); every other photo goes into a weighted shuffle (Efraimidis-Spirakis),
   * so photos nobody has played come up most.
   */
  #redealPhotos() {
    const held = [];
    for (const player of this.players.values()) {
      for (const card of player.hand) {
        this.#photoStat(this.cards[card].id).held += 1;
        held.push(card);
      }
      player.hand = [];
    }
    const resting = new Set(held);
    const keyed = [];
    this.cards.forEach((photo, card) => {
      if (resting.has(card)) return;
      const stat = this.photoStats.get(photo.id);
      const weight = stat ? HELD_WEIGHT ** stat.held * PLAYED_WEIGHT ** stat.played : 1;
      const random = (crypto.randomInt(2 ** 47) + 1) / 2 ** 47; // (0, 1]
      keyed.push([Math.log(random) / weight, card]);
    });
    keyed.sort((a, b) => a[0] - b[0]); // highest key last, where #refill draws from
    this.drawPile = keyed.map(([, card]) => card);
    this.discard = held; // only reshuffled in if the draw pile runs dry
  }

  #photoStat(photoId) {
    let stat = this.photoStats.get(photoId);
    if (!stat) this.photoStats.set(photoId, (stat = { held: 0, played: 0 }));
    return stat;
  }

  #returnPlayedCards() {
    for (const submission of this.round?.submissions ?? []) {
      if (submission.card === null) continue;
      const owner = this.players.get(submission.playerId);
      (owner ? owner.hand : this.discard).push(submission.card);
    }
  }

  #removePlayer(playerId) {
    const player = this.players.get(playerId);
    if (!player) return;
    this.discard.push(...player.hand);
    this.players.delete(playerId);
    this.order = this.order.filter((id) => id !== playerId);
    if (this.round) {
      if (this.phase === 'submit') {
        const index = this.round.submissions.findIndex((s) => s.playerId === playerId);
        if (index !== -1) {
          const [submission] = this.round.submissions.splice(index, 1);
          if (submission.card !== null) this.discard.push(submission.card);
        }
      }
      this.round.votes.delete(playerId);
    }
    if (this.vipId === playerId) this.#reassignVip();
    this.#touch();
    this.#checkProgress();
  }

  #reassignVip() {
    this.vipId = this.order.find((id) => this.players.get(id).connected) ?? this.order[0] ?? null;
  }

  #connected() {
    return this.order.map((id) => this.players.get(id)).filter((p) => p.connected);
  }

  #deadline(seconds) {
    return seconds > 0 ? this.now() + seconds * 1000 : null;
  }

  #isHost(actor) {
    return actor.tv === true || (actor.playerId != null && actor.playerId === this.vipId);
  }

  #requireHost(actor) {
    if (!this.#isHost(actor)) throw new GameError('Only the host can do that.');
  }

  #requireHostOrJudge(actor) {
    const isJudge = actor.playerId != null && actor.playerId === this.round?.judgeId;
    if (!isJudge && !this.#isHost(actor)) throw new GameError('Only the host or the judge can do that.');
  }

  #requirePlayer(playerId) {
    const player = this.players.get(playerId);
    if (!player) throw new GameError("You're not in this room any more. Join again.");
    return player;
  }

  #touch() {
    this.lastActivity = this.now();
  }
}
