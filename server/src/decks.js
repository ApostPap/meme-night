import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { HttpError, ID_PATTERN, cleanText, newId } from './util.js';

export const DECK_NAME_MAX = 40;
export const CAPTION_MAX = 140;
const MAX_CAPTIONS = 2000;
const MAX_PHOTOS = 1000;
const FULL_SIZE = 1600;
const THUMB_SIZE = 480;

export const photoUrl = (deckId, photoId) => `/images/${deckId}/${photoId}.webp`;
export const thumbUrl = (deckId, photoId) => `/images/${deckId}/${photoId}.thumb.webp`;

export function normalizeCaptions(input) {
  const lines = Array.isArray(input) ? input : String(input ?? '').split(/\r?\n/);
  const seen = new Set();
  const captions = [];
  for (const line of lines) {
    const text = cleanText(line, CAPTION_MAX);
    const key = text.toLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    captions.push(text);
    if (captions.length >= MAX_CAPTIONS) break;
  }
  return captions;
}

export function deckSummary(deck) {
  const cover = deck.photos[0];
  return {
    id: deck.id,
    name: deck.name,
    photoCount: deck.photos.length,
    captionCount: deck.captions.length,
    cover: cover ? thumbUrl(deck.id, cover.id) : null,
    updatedAt: deck.updatedAt,
  };
}

export function deckDetail(deck) {
  return {
    ...deckSummary(deck),
    captions: deck.captions,
    photos: deck.photos.map((photo) => ({
      ...photo,
      url: photoUrl(deck.id, photo.id),
      thumb: thumbUrl(deck.id, photo.id),
    })),
  };
}

/**
 * Decks live on disk as data/decks/<deckId>/deck.json plus data/decks/<deckId>/photos/*.webp.
 * Everything is also kept in memory, so games never wait on the disk.
 */
export class DeckStore {
  constructor(dataDir) {
    this.root = path.join(dataDir, 'decks');
    this.decks = new Map();
    this.locks = new Map();
  }

  async init() {
    await fs.mkdir(this.root, { recursive: true });
    for (const entry of await fs.readdir(this.root, { withFileTypes: true })) {
      if (!entry.isDirectory() || !ID_PATTERN.test(entry.name)) continue;
      try {
        const raw = await fs.readFile(path.join(this.root, entry.name, 'deck.json'), 'utf8');
        const deck = JSON.parse(raw);
        this.decks.set(deck.id, deck);
      } catch (error) {
        console.warn(`Skipping deck folder ${entry.name}: ${error.message}`);
      }
    }
  }

  list() {
    return [...this.decks.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  get(id) {
    return this.decks.get(id) ?? null;
  }

  require(id) {
    const deck = this.get(id);
    if (!deck) throw new HttpError(404, 'That deck no longer exists.');
    return deck;
  }

  photoFile(deckId, fileName) {
    return path.join(this.root, deckId, 'photos', fileName);
  }

  async create(rawName) {
    const name = cleanText(rawName, DECK_NAME_MAX);
    if (!name) throw new HttpError(400, 'Give the deck a name.');
    const now = Date.now();
    const deck = { id: newId(), name, captions: [], photos: [], createdAt: now, updatedAt: now };
    await fs.mkdir(path.join(this.root, deck.id, 'photos'), { recursive: true });
    this.decks.set(deck.id, deck);
    await this.#save(deck);
    return deck;
  }

  update(id, { name, captions }) {
    return this.#withLock(id, async () => {
      const deck = this.require(id);
      if (name !== undefined) {
        const clean = cleanText(name, DECK_NAME_MAX);
        if (!clean) throw new HttpError(400, 'Give the deck a name.');
        deck.name = clean;
      }
      if (captions !== undefined) deck.captions = normalizeCaptions(captions);
      await this.#save(deck);
      return deck;
    });
  }

  async remove(id) {
    this.require(id);
    this.decks.delete(id);
    await fs.rm(path.join(this.root, id), { recursive: true, force: true });
  }

  /** Normalizes an uploaded image to WebP (max 1600px) plus a 480px thumbnail. */
  async addPhoto(id, buffer) {
    const deck = this.require(id);
    if (deck.photos.length >= MAX_PHOTOS) {
      throw new HttpError(400, `A deck holds at most ${MAX_PHOTOS} photos.`);
    }

    let full;
    let thumb;
    try {
      const meta = await sharp(buffer).metadata();
      const animated = (meta.pages ?? 1) > 1;
      // Animated GIF/WebP keep their frames. Stills get their EXIF rotation applied.
      const pipeline = () => {
        const image = sharp(buffer, { animated });
        return animated ? image : image.rotate();
      };
      full = await pipeline()
        .resize({ width: FULL_SIZE, height: FULL_SIZE, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
      thumb = await pipeline()
        .resize({ width: THUMB_SIZE, height: THUMB_SIZE, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 70 })
        .toBuffer();
    } catch {
      throw new HttpError(415, 'Not a supported image. Use JPG, PNG, WebP or GIF.');
    }

    const outMeta = await sharp(full).metadata();
    const photo = {
      id: newId(),
      w: outMeta.width,
      h: outMeta.pageHeight ?? outMeta.height,
      addedAt: Date.now(),
    };
    const dir = path.join(this.root, id, 'photos');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, `${photo.id}.webp`), full);
    await fs.writeFile(path.join(dir, `${photo.id}.thumb.webp`), thumb);

    return this.#withLock(id, async () => {
      const current = this.require(id);
      current.photos.push(photo);
      await this.#save(current);
      return photo;
    });
  }

  removePhoto(id, photoId) {
    return this.#withLock(id, async () => {
      const deck = this.require(id);
      const index = deck.photos.findIndex((photo) => photo.id === photoId);
      if (index === -1) throw new HttpError(404, 'That photo is already gone.');
      deck.photos.splice(index, 1);
      await this.#save(deck);
      const dir = path.join(this.root, id, 'photos');
      await fs.rm(path.join(dir, `${photoId}.webp`), { force: true });
      await fs.rm(path.join(dir, `${photoId}.thumb.webp`), { force: true });
    });
  }

  async #save(deck) {
    deck.updatedAt = Date.now();
    const file = path.join(this.root, deck.id, 'deck.json');
    const temp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(temp, JSON.stringify(deck, null, 2));
    await fs.rename(temp, file);
  }

  /** Serializes writes per deck so parallel uploads can't clobber deck.json. */
  #withLock(id, task) {
    const previous = this.locks.get(id) ?? Promise.resolve();
    const next = previous.then(task, task);
    this.locks.set(
      id,
      next.catch(() => {}),
    );
    return next;
  }
}
