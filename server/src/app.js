import http from 'node:http';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import { createApi } from './api.js';
import { originMatcher } from './config.js';
import { DeckStore } from './decks.js';
import { Rooms } from './rooms.js';
import { attachSockets } from './socket.js';
import { ID_PATTERN } from './util.js';

// Photos are immutable (a new upload gets a new id), so Cloudflare and browsers can cache them forever.
const PHOTO_FILE = /^[a-f0-9]{12}(\.thumb)?\.webp$/;

/** Builds the HTTP + Socket.IO server without listening, so tests can run it on any port. */
export async function createAppServer({ dataDir, adminPassword, allowedOrigins }) {
  const decks = new DeckStore(dataDir);
  await decks.init();

  const isAllowed = originMatcher(allowedOrigins);
  const corsOrigin = (origin, callback) => callback(null, isAllowed(origin));

  const app = express();
  app.disable('x-powered-by');

  app.get('/health', (req, res) => {
    res.json({ ok: true, decks: decks.list().length });
  });

  app.get('/images/:deckId/:file', (req, res) => {
    const { deckId, file } = req.params;
    if (!ID_PATTERN.test(deckId) || !PHOTO_FILE.test(file)) return res.sendStatus(404);
    res.set('Access-Control-Allow-Origin', '*');
    res.sendFile(decks.photoFile(deckId, file), { maxAge: '365d', immutable: true }, (error) => {
      if (error && !res.headersSent) res.sendStatus(404);
    });
  });

  app.use('/api', cors({ origin: corsOrigin }), createApi({ decks, adminPassword }));

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: corsOrigin },
    maxHttpBufferSize: 64 * 1024,
  });
  const stopSockets = attachSockets(io, new Rooms(decks));

  const close = () =>
    new Promise((resolve) => {
      stopSockets();
      io.close();
      server.close(() => resolve());
    });

  return { server, io, decks, close };
}
