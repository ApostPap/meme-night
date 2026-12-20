import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import sharp from 'sharp';
import { io as connect } from 'socket.io-client';
import { createAppServer } from '../src/app.js';

const PASSWORD = 'test-password';
let app;
let base;
let dataDir;
const sockets = [];

before(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'meme-night-'));
  app = await createAppServer({ dataDir, adminPassword: PASSWORD, allowedOrigins: [] });
  await new Promise((resolve) => app.server.listen(0, resolve));
  base = `http://localhost:${app.server.address().port}`;
});

after(async () => {
  for (const socket of sockets) socket.disconnect();
  await app.close();
  await fs.rm(dataDir, { recursive: true, force: true });
});

const auth = { Authorization: `Bearer ${PASSWORD}` };

async function json(route, { method = 'GET', headers = {}, body } = {}) {
  const response = await fetch(`${base}${route}`, {
    method,
    headers: body && !(body instanceof FormData) ? { 'Content-Type': 'application/json', ...headers } : headers,
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  });
  const data = response.status === 204 ? null : await response.json();
  return { status: response.status, data };
}

const image = (color, width = 1200, height = 900) =>
  sharp({ create: { width, height, channels: 3, background: color } }).jpeg().toBuffer();

function client() {
  const socket = connect(base, { transports: ['websocket'], forceNew: true });
  sockets.push(socket);
  return socket;
}

const emit = (socket, event, payload = {}) =>
  new Promise((resolve) => socket.emit(event, payload, resolve));

/** Resolves with the next pushed state that matches. */
const nextState = (socket, predicate) =>
  new Promise((resolve) => {
    const listener = (state) => {
      if (predicate(state)) {
        socket.off('state', listener);
        resolve(state);
      }
    };
    socket.on('state', listener);
  });

let deck;

describe('deck API', () => {
  it('keeps editing behind the password', async () => {
    assert.equal((await json('/api/decks', { method: 'POST', body: { name: 'Nope' } })).status, 401);
    assert.equal(
      (await json('/api/decks', { method: 'POST', headers: { Authorization: 'Bearer wrong' }, body: { name: 'Nope' } })).status,
      401,
    );
  });

  it('creates a deck, converts uploads to WebP and rejects non-images', async () => {
    const created = await json('/api/decks', { method: 'POST', headers: auth, body: { name: '  Ski   trip ' } });
    assert.equal(created.status, 201);
    assert.equal(created.data.name, 'Ski trip');

    const form = new FormData();
    form.append('photos', new Blob([await image('#ff0000', 3000, 2000)], { type: 'image/jpeg' }), 'big.jpg');
    form.append('photos', new Blob([await image('#00ff00')], { type: 'image/jpeg' }), 'two.jpg');
    form.append('photos', new Blob([await image('#0000ff')], { type: 'image/jpeg' }), 'three.jpg');
    form.append('photos', new Blob(['definitely not a picture'], { type: 'text/plain' }), 'notes.txt');
    const uploaded = await json(`/api/decks/${created.data.id}/photos`, { method: 'POST', headers: auth, body: form });
    assert.equal(uploaded.status, 201);
    assert.equal(uploaded.data.added.length, 3);
    assert.deepEqual(uploaded.data.failed.map((f) => f.name), ['notes.txt']);
    assert.deepEqual([uploaded.data.added[0].w, uploaded.data.added[0].h], [1600, 1067], 'downscaled to 1600px');

    const patched = await json(`/api/decks/${created.data.id}`, {
      method: 'PATCH',
      headers: auth,
      body: { captions: ['When the lift stops halfway', 'when the lift stops halfway', '', 'Me after one run'] },
    });
    assert.deepEqual(patched.data.captions, ['When the lift stops halfway', 'Me after one run'], 'deduped and trimmed');
    deck = patched.data;
  });

  it('serves photos with long-lived caching and nothing else from the data folder', async () => {
    const photo = await fetch(`${base}${deck.photos[0].url}`);
    assert.equal(photo.status, 200);
    assert.equal(photo.headers.get('content-type'), 'image/webp');
    assert.match(photo.headers.get('cache-control'), /immutable/);

    assert.equal((await fetch(`${base}/images/${deck.id}/deck.json`)).status, 404);
    assert.equal((await fetch(`${base}/images/${deck.id}/..%2Fdeck.json`)).status, 404);
  });

  it('lists decks publicly without exposing photos or captions', async () => {
    const { data } = await json('/api/decks');
    assert.equal(data.length, 1);
    assert.equal(data[0].photoCount, 3);
    assert.equal(data[0].captions, undefined);
    assert.equal(data[0].photos, undefined);
  });
});

describe('a game over sockets', () => {
  it('plays a full judged round between a TV and three phones', async () => {
    const tv = client();
    const created = await emit(tv, 'tv:create');
    assert.equal(created.ok, true);
    assert.match(created.code, /^[A-HJ-NP-Z]{4}$/);
    assert.equal(created.state.settings.deckId, deck.id, 'defaults to the deck with photos');

    const phones = [client(), client(), client()];
    const seats = [];
    for (const [i, phone] of phones.entries()) {
      const joined = await emit(phone, 'player:join', { code: created.code.toLowerCase(), name: `Phone ${i + 1}` });
      assert.equal(joined.ok, true, joined.error);
      seats.push(joined);
    }

    const duplicate = await emit(client(), 'player:join', { code: created.code, name: 'phone 1' });
    assert.equal(duplicate.ok, false);
    assert.match(duplicate.error, /already here/);

    // The tiny test deck only has two captions, so everyone writes their own.
    assert.equal((await emit(tv, 'action', { type: 'settings', settings: { mode: 'write' } })).ok, true);

    const notHost = await emit(phones[1], 'action', { type: 'start' });
    assert.equal(notHost.ok, false);

    const tvSubmit = nextState(tv, (s) => s.phase === 'submit');
    assert.equal((await emit(phones[0], 'action', { type: 'start' })).ok, true, 'VIP phone can start');
    const submitState = await tvSubmit;
    assert.equal(submitState.round.waitingOn, 2);
    assert.equal(submitState.me, null, 'the TV sees no hand');

    const judgeIndex = seats.findIndex((s) => s.playerId === submitState.round.judgeId);
    const answering = phones.filter((_, i) => i !== judgeIndex);

    const tvJudging = nextState(tv, (s) => s.phase === 'judging');
    for (const [i, phone] of answering.entries()) {
      const result = await emit(phone, 'action', { type: 'submit', text: `Caption number ${i + 1}` });
      assert.equal(result.ok, true, result.error);
    }
    const judging = await tvJudging;
    assert.equal(judging.round.submissions.length, 2);

    const judgePhone = phones[judgeIndex];
    const everyoneSeesResult = Promise.all([tv, ...phones].map((s) => nextState(s, (st) => st.phase === 'result')));
    assert.equal((await emit(judgePhone, 'action', { type: 'pick', submissionId: judging.round.submissions[0].id })).ok, true);
    const [tvResult] = await everyoneSeesResult;
    assert.equal(tvResult.round.winners.length, 1);
    assert.equal(tvResult.players.reduce((sum, p) => sum + p.score, 0), 1);
  });

  it('gives a returning phone its seat back and a refreshed TV its room back', async () => {
    const tv = client();
    const created = await emit(tv, 'tv:create');
    const phone = client();
    const joined = await emit(phone, 'player:join', { code: created.code, name: 'Wanderer' });

    const tvSeesDrop = nextState(tv, (s) => s.players.some((p) => p.name === 'Wanderer' && !p.connected));
    phone.disconnect();
    await tvSeesDrop;

    const back = await emit(client(), 'player:resume', { code: created.code, token: joined.token });
    assert.equal(back.ok, true, back.error);
    assert.equal(back.playerId, joined.playerId);
    assert.equal(back.state.players.find((p) => p.id === joined.playerId).connected, true);

    const badToken = await emit(client(), 'player:resume', { code: created.code, token: 'guess' });
    assert.equal(badToken.ok, false);

    tv.disconnect();
    const tvAgain = await emit(client(), 'tv:resume', { code: created.code, hostToken: created.hostToken });
    assert.equal(tvAgain.ok, true);
    const impostor = await emit(client(), 'tv:resume', { code: created.code, hostToken: 'x'.repeat(32) });
    assert.equal(impostor.ok, false);
  });
});
