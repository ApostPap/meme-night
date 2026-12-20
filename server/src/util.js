import crypto from 'node:crypto';

/** 12 lowercase hex characters. Used for deck and photo ids, which also become file names. */
export const newId = () => crypto.randomBytes(6).toString('hex');

export const ID_PATTERN = /^[a-f0-9]{12}$/;

export const secretToken = () => crypto.randomBytes(16).toString('hex');

export function safeEqual(given, expected) {
  if (typeof given !== 'string' || typeof expected !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Collapses whitespace and trims; returns '' for anything that isn't a string. */
export function cleanText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

export function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
