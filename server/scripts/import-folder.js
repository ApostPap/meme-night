#!/usr/bin/env node
/*
 * Turns a folder of images on this machine into a deck, through the running server's API.
 *
 *   npm run import -- "/path/to/memes"                      new deck named after the folder
 *   npm run import -- "/path/to/memes" --name "Ski trip"    new deck with a custom name
 *   npm run import -- "/path/to/memes" --deck 1a2b3c4d5e6f  add to an existing deck
 *
 * A captions.txt in the folder (one caption per line) is added to the deck's captions.
 * Reads ADMIN_PASSWORD and PORT from server/.env. Set SERVER_URL to target another server.
 */
import { openAsBlob } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

const IMAGE = /\.(jpe?g|png|webp|gif|avif|tiff?)$/i;
const BATCH = 5;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { name: { type: 'string' }, deck: { type: 'string' } },
});

const folder = positionals[0];
if (!folder) {
  console.error('Usage: npm run import -- <folder> [--name "Deck name"] [--deck <deckId>]');
  process.exit(1);
}

const server = (process.env.SERVER_URL || `http://localhost:${process.env.PORT || 3001}`).replace(/\/$/, '');
const password = process.env.ADMIN_PASSWORD;
if (!password) {
  console.error('Set ADMIN_PASSWORD in server/.env first.');
  process.exit(1);
}

async function call(method, route, body) {
  const headers = { Authorization: `Bearer ${password}` };
  if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${server}/api${route}`, {
    method,
    headers,
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  });
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok && !(response.status === 400 && data.failed)) {
    throw new Error(data.error || `${method} ${route} failed with ${response.status}`);
  }
  return data;
}

const root = path.resolve(folder);
let entries;
try {
  entries = await fs.readdir(root, { withFileTypes: true });
} catch {
  console.error(`Can't open the folder ${root}. Check the path (inside Docker it starts with /import/).`);
  process.exit(1);
}
const images = entries.filter((e) => e.isFile() && IMAGE.test(e.name)).map((e) => e.name).sort();

let captions = [];
try {
  captions = (await fs.readFile(path.join(root, 'captions.txt'), 'utf8')).split(/\r?\n/);
} catch {
  // No captions file: players can write their own.
}

if (images.length === 0 && captions.length === 0) {
  console.error(`No images or captions.txt found in ${root}`);
  process.exit(1);
}

let deck;
try {
  deck = values.deck
    ? await call('GET', `/decks/${values.deck}`)
    : await call('POST', '/decks', { name: values.name || path.basename(root) });
} catch (error) {
  console.error(`Couldn't reach the server at ${server}: ${error.message}`);
  process.exit(1);
}
console.log(`${values.deck ? 'Adding to' : 'Created'} deck "${deck.name}" (${deck.id})`);

let added = 0;
const failed = [];
for (let i = 0; i < images.length; i += BATCH) {
  const form = new FormData();
  for (const name of images.slice(i, i + BATCH)) {
    form.append('photos', await openAsBlob(path.join(root, name)), name);
  }
  const result = await call('POST', `/decks/${deck.id}/photos`, form);
  added += result.added.length;
  failed.push(...result.failed);
  process.stdout.write(`\rPhotos: ${added + failed.length} of ${images.length}`);
}
if (images.length) process.stdout.write('\n');

if (captions.length) {
  const merged = [...deck.captions, ...captions];
  const updated = await call('PATCH', `/decks/${deck.id}`, { captions: merged });
  console.log(`Captions: ${updated.captionCount}`);
}

for (const failure of failed) console.warn(`Skipped ${failure.name}: ${failure.error}`);
console.log(`Done: ${added} photos added.`);
