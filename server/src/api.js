import express from 'express';
import multer from 'multer';
import { deckDetail, deckSummary } from './decks.js';
import { HttpError, ID_PATTERN, safeEqual } from './util.js';

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_FILES_PER_REQUEST = 20;

/**
 * REST API for deck management. Reading the deck list is public (the TV lobby needs it);
 * everything else requires `Authorization: Bearer <ADMIN_PASSWORD>`.
 */
export function createApi({ decks, adminPassword }) {
  const router = express.Router();
  router.use(express.json({ limit: '1mb' }));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_FILE_BYTES, files: MAX_FILES_PER_REQUEST },
  });

  const admin = (req, res, next) => {
    if (!adminPassword) {
      throw new HttpError(503, 'Deck editing is off. Set ADMIN_PASSWORD on the server and restart it.');
    }
    const header = req.get('authorization') ?? '';
    const given = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!safeEqual(given, adminPassword)) throw new HttpError(401, 'Wrong deck password.');
    next();
  };

  const deckId = (req) => {
    if (!ID_PATTERN.test(req.params.id)) throw new HttpError(404, 'That deck no longer exists.');
    return req.params.id;
  };

  router.get('/decks', (req, res) => {
    res.json(decks.list().map(deckSummary));
  });

  router.get('/admin/check', admin, (req, res) => {
    res.json({ ok: true });
  });

  router.get('/decks/:id', admin, (req, res) => {
    res.json(deckDetail(decks.require(deckId(req))));
  });

  router.post('/decks', admin, async (req, res) => {
    const deck = await decks.create(req.body?.name);
    if (req.body?.captions !== undefined) await decks.update(deck.id, { captions: req.body.captions });
    res.status(201).json(deckDetail(deck));
  });

  router.patch('/decks/:id', admin, async (req, res) => {
    const { name, captions } = req.body ?? {};
    const deck = await decks.update(deckId(req), { name, captions });
    res.json(deckDetail(deck));
  });

  router.delete('/decks/:id', admin, async (req, res) => {
    await decks.remove(deckId(req));
    res.status(204).end();
  });

  router.post('/decks/:id/photos', admin, upload.array('photos', MAX_FILES_PER_REQUEST), async (req, res) => {
    const id = deckId(req);
    decks.require(id);
    const added = [];
    const failed = [];
    // One at a time keeps memory flat on a small machine.
    for (const file of req.files ?? []) {
      try {
        added.push(await decks.addPhoto(id, file.buffer));
      } catch (error) {
        failed.push({ name: file.originalname, error: error.message });
      }
    }
    res.status(added.length ? 201 : 400).json({ added, failed, deck: deckDetail(decks.require(id)) });
  });

  router.delete('/decks/:id/photos/:photoId', admin, async (req, res) => {
    if (!ID_PATTERN.test(req.params.photoId)) throw new HttpError(404, 'That photo is already gone.');
    await decks.removePhoto(deckId(req), req.params.photoId);
    res.status(204).end();
  });

  // eslint-disable-next-line no-unused-vars
  router.use((error, req, res, next) => {
    if (error instanceof multer.MulterError) {
      const message =
        error.code === 'LIMIT_FILE_SIZE'
          ? `Each photo must be under ${MAX_FILE_BYTES / 1024 / 1024} MB.`
          : error.code === 'LIMIT_FILE_COUNT'
            ? `Upload at most ${MAX_FILES_PER_REQUEST} photos at a time.`
            : error.message;
      return res.status(413).json({ error: message });
    }
    if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'That request is too large.' });
    console.error(error);
    res.status(500).json({ error: 'The server hit an error. Check its logs.' });
  });

  return router;
}
