import { SERVER_CONFIGURED, SERVER_URL } from './config';

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function request(path, { method = 'GET', body, password } = {}) {
  const headers = {};
  if (password) headers.Authorization = `Bearer ${password}`;
  let payload = body;
  if (body && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  if (!SERVER_CONFIGURED) {
    throw new ApiError('This site has no game server set yet. Add VITE_SERVER_URL in Vercel and redeploy.', 0);
  }
  let response;
  try {
    response = await fetch(`${SERVER_URL}/api${path}`, { method, headers, body: payload });
  } catch {
    throw new ApiError(`Can't reach the game server at ${SERVER_URL}. Is the mini PC on?`, 0);
  }
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok && !(response.status === 400 && data.failed)) {
    throw new ApiError(data.error || `The server answered ${response.status}.`, response.status);
  }
  return data;
}

export const listDecks = () => request('/decks');
export const checkPassword = (password) => request('/admin/check', { password });
export const getDeck = (id, password) => request(`/decks/${id}`, { password });
export const createDeck = (name, password) => request('/decks', { method: 'POST', body: { name }, password });
export const updateDeck = (id, changes, password) => request(`/decks/${id}`, { method: 'PATCH', body: changes, password });
export const deleteDeck = (id, password) => request(`/decks/${id}`, { method: 'DELETE', password });
export const deletePhoto = (deckId, photoId, password) =>
  request(`/decks/${deckId}/photos/${photoId}`, { method: 'DELETE', password });

export function uploadPhotos(deckId, files, password) {
  const form = new FormData();
  for (const file of files) form.append('photos', file, file.name);
  return request(`/decks/${deckId}/photos`, { method: 'POST', body: form, password });
}

const MAX_EDGE = 2000;

/**
 * Shrinks a still photo in the browser before upload, so a phone's 5 MB shots don't crawl
 * up a home connection. Browsers that can decode HEIC (Safari) also convert it here.
 * GIFs, and anything the browser can't decode, are sent untouched for the server to handle.
 */
export async function shrinkForUpload(file) {
  if (file.type === 'image/gif' || typeof createImageBitmap !== 'function') return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 1.5 * 1024 * 1024 && /jpe?g|png|webp/.test(file.type)) {
      bitmap.close();
      return file;
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return file;
  }
}
